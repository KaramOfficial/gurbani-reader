/* §7.14 Search by meaning, off the page's thread: loads the model and the
   pankti vectors (kept in IndexedDB after the first download, so they come
   down once per build of the index), embeds the query, scores every pankti.
   Messages in:  {type:"load", base}  {type:"search", id, q, k}
   Messages out: {type:"progress", got, total}  {type:"ready"}  {type:"error", msg}
                 {type:"result", id, docs:[[doc, score], ...], ms} */

import { makeModel } from "./meaningmodel.js?v=t48.4";

const DB = "gurbani-meaning", STORE = "files";
let base = "", index = null, model = null, V = null, loading = null;

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
function idbDo(mode, fn) {
  return idb().then(db => new Promise((res, rej) => {
    const tx = db.transaction(STORE, mode), st = tx.objectStore(STORE); let out;
    const q = fn(st); if (q) q.onsuccess = () => { out = q.result; };
    tx.oncomplete = () => { db.close(); res(out); }; tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
  }));
}
const idbGet = k => idbDo("readonly", st => st.get(k)).catch(() => null);
const idbKeys = () => idbDo("readonly", st => st.getAllKeys()).catch(() => []);
const idbPut = (k, v) => idbDo("readwrite", st => st.put(v, k)).catch(() => null);   // a full disk only costs the next download
const idbDel = k => idbDo("readwrite", st => st.delete(k)).catch(() => null);

/* the file from IndexedDB, else downloaded (reporting progress across all files) and stored */
let got = 0, total = 0;
async function file(name, size, binary) {
  const kept = await idbGet(name);
  if (kept) { got += size; post({ type: "progress", got, total }); return kept; }
  const r = await fetch(base + name);
  if (!r.ok) throw new Error("HTTP " + r.status + " " + name);
  const parts = []; let n = 0;
  const reader = r.body && r.body.getReader ? r.body.getReader() : null;
  if (reader) {
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; got += value.length; post({ type: "progress", got, total }); }
  } else { const b = new Uint8Array(await r.arrayBuffer()); parts.push(b); n = b.length; got += n; }
  const all = new Uint8Array(n); let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  const val = binary ? all.buffer : new TextDecoder().decode(all);
  await idbPut(name, val);
  return val;
}
function post(m) { self.postMessage(m); }

async function load() {
  const r = await fetch(base + "index.json", { cache: "no-cache" });
  if (!r.ok) throw new Error("HTTP " + r.status + " index.json");
  index = await r.json();
  const m = index.model, v = index.vectors;
  total = m.bytes + v.bytes; got = 0;
  const [mbuf, vocab, vbuf] = await Promise.all([file(m.file, m.bytes, true), file(m.vocab, 0, false), file(v.file, v.bytes, true)]);
  const keep = new Set([m.file, m.vocab, v.file]);
  for (const k of await idbKeys()) if (!keep.has(k)) idbDel(k);   // an older build's files
  model = makeModel(m, mbuf, vocab);
  const R = v.rows, d = v.dim, S = v.src;
  let o = 0;
  const q8 = new Int8Array(vbuf, o, R * d); o += R * d; o = (o + 3) & ~3;
  const scale = new Float32Array(vbuf, o, R); o += 4 * R;
  const mu = new Float32Array(vbuf, o, S); o += 4 * S;
  const P = new Float32Array(vbuf, o, d * S);
  const bias = new Float32Array(R);
  for (const j of v.single) bias[j] = v.singleBias;
  const rowDoc = new Uint32Array(R);
  for (let j = 0; j < R; j++) rowDoc[j] = j < index.docs.n ? j : v.extra[j];
  V = { R, d, S, q8, scale, mu, P, bias, rowDoc };
}

function search(q, k) {
  const t0 = Date.now();
  const e = model.embed(index.model.prefix + q);
  const { R, d, S, q8, scale, mu, P, bias, rowDoc } = V;
  const z = new Float32Array(d); let nr = 0;
  for (let i = 0; i < d; i++) { let s = 0; const po = i * S; for (let j = 0; j < S; j++) s += P[po + j] * (e[j] - mu[j]); z[i] = s; nr += s * s; }
  nr = 1 / Math.sqrt(nr); for (let i = 0; i < d; i++) z[i] *= nr;
  const best = new Map();       // doc -> score (a doc's best row)
  const top = []; let floor = -Infinity;
  for (let r = 0; r < R; r++) {
    const o = r * d; let s = 0;
    for (let i = 0; i < d; i++) s += z[i] * q8[o + i];
    s = s * scale[r] + bias[r];
    if (s <= floor) continue;
    const doc = rowDoc[r];
    if (!(best.get(doc) >= s)) best.set(doc, s);
    if (best.size > 4 * k) {   // keep the map small: drop everything under the k-th best
      const vals = [...best.values()].sort((a, b) => b - a); floor = vals[k - 1];
      for (const [dd, ss] of best) if (ss < floor) best.delete(dd);
    }
  }
  const docs = [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, k);
  return { docs, ms: Date.now() - t0 };
}

self.onmessage = async ev => {
  const m = ev.data || {};
  try {
    if (m.type === "load") {
      base = m.base;
      if (!loading) loading = load().catch(e => { loading = null; throw e; });
      await loading; post({ type: "ready", docs: index.docs, english: index.english });
    } else if (m.type === "search") {
      if (!loading) throw new Error("not loaded");
      await loading;
      post(Object.assign({ type: "result", id: m.id }, search(m.q, m.k || 40)));
    }
  } catch (e) { post({ type: "error", id: m.id, msg: String(e && e.message || e) }); }
};
