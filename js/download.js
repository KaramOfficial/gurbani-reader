/* §12.7 Downloads: one saved entry, or a whole folder as one file.

   A folder is clips of the dataset's mp3s end to end (§12.2), so a download
   is the same clips cut out of the same files: whole mp3 frames, chosen on
   the frame grid the player uses (§4.1), joined into one mp3. Nothing is
   decoded or re-encoded — it is fast, small, and the sound is the file's
   own. Only when the files disagree in format (a fallback source with
   another sample rate) are they decoded once and joined as one WAV.

   Loaded only when a download is asked for: none of this is on the boot path. */

import { gridOf, decodeBuffer, wavFromFloat } from "./audio.js?v=t150";
import { getItem, itemPlace } from "./data.js?v=t150";
import { favById } from "./store.js?v=t150";
import { rlog } from "./util.js?v=t150";

const V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/* every audio frame of an mp3 (Layer III): [offset, length]; the Xing/Info
   tag frame is not audio and is left out */
export function mp3Frames(ab) {
  const b = new Uint8Array(ab);
  let p = 0;
  if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) p = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) + (b[5] & 0x10 ? 10 : 0);
  const frames = []; let fmt = null;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff || (b[p + 1] & 0xe0) !== 0xe0) { p++; continue; }
    const ver = (b[p + 1] >> 3) & 3, layer = (b[p + 1] >> 1) & 3, bri = b[p + 2] >> 4, sri = (b[p + 2] >> 2) & 3, pad = (b[p + 2] >> 1) & 1, ch = b[p + 3] >> 6;
    if (ver === 1 || layer !== 1 || bri === 0 || bri === 15 || sri === 3) { p++; continue; }
    const sr = [44100, 48000, 32000][sri] / (ver === 3 ? 1 : ver === 2 ? 2 : 4);
    const len = Math.floor((ver === 3 ? 144 : 72) * (ver === 3 ? V1 : V2)[bri] * 1000 / sr) + pad;
    if (len < 4 || p + len > b.length) break;
    if (!fmt) fmt = { ver, sr, mono: ch === 3 };
    frames.push([p, len]); p += len;
  }
  if (frames.length) {
    const [q, l] = frames[0];
    const head = String.fromCharCode.apply(null, b.subarray(q, q + Math.min(l, 64)));
    if (/Xing|Info/.test(head)) frames.shift();
  }
  return { frames, fmt };
}

/* the frames that carry [from, from + dur) of the file, plus one frame of
   pre-roll before (an mp3 frame may lean on the one before it) */
export function clipFrames(parsed, grid, from, dur) {
  const n = parsed.frames.length;
  const a = Math.max(0, Math.floor((from + grid.lead) / grid.frame) - 1);
  const z = Math.min(n, Math.ceil((from + dur + grid.lead) / grid.frame));
  return parsed.frames.slice(a, Math.max(a, z));
}

async function fetchFirst(urls) {
  for (const u of urls) {
    try { const r = await fetch(u); if (r.ok) return await r.arrayBuffer(); } catch {}
  }
  throw new Error("fetch");
}

/* clips → one Blob (mp3 when the files agree, else wav) */
export async function buildAudio(segs, onStep) {
  const files = new Map();                       // url → { ab, parsed, grid }
  const urlsOf = s => s.urls.join("|");
  let done = 0;
  const uniq = [...new Map(segs.map(s => [urlsOf(s), s.urls])).values()];
  for (const urls of uniq) {
    const ab = await fetchFirst(urls);
    files.set(urls.join("|"), { ab, parsed: mp3Frames(ab), grid: gridOf(ab) });
    onStep && onStep(++done, uniq.length);
  }
  const fmts = new Set([...files.values()].map(f => f.parsed.fmt ? `${f.parsed.fmt.ver}:${f.parsed.fmt.sr}:${f.parsed.fmt.mono}` : "?"));
  if (fmts.size === 1 && !fmts.has("?")) {
    const parts = [];
    segs.forEach(s => {
      const f = files.get(urlsOf(s));
      clipFrames(f.parsed, f.grid, s.from || 0, s.dur).forEach(([o, l]) => parts.push(new Uint8Array(f.ab, o, l)));
    });
    return { blob: new Blob(parts, { type: "audio/mpeg" }), ext: "mp3" };
  }
  // the files disagree: decode each once (one rate for all) and join as wav
  const SR = 22050, pcm = new Map(), chunks = [];
  for (const [k, f] of files) {
    const buf = await decodeBuffer(f.ab.slice(0));
    const c0 = buf.getChannelData(0), c1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
    pcm.set(k, { c0, c1, sr: buf.sampleRate });
  }
  let total = 0;
  segs.forEach(s => {
    const d = pcm.get(urlsOf(s));
    const a = Math.max(0, Math.round((s.from || 0) * d.sr)), z = Math.min(d.c0.length, Math.round(((s.from || 0) + s.dur) * d.sr));
    chunks.push({ d, a, z }); total += Math.max(0, z - a);
  });
  const out0 = new Float32Array(total), out1 = chunks.some(c => c.d.c1) ? new Float32Array(total) : null;
  let p = 0;
  chunks.forEach(({ d, a, z }) => {
    out0.set(d.c0.subarray(a, z), p);
    if (out1) out1.set((d.c1 || d.c0).subarray(a, z), p);
    p += z - a;
  });
  return { blob: wavFromFloat(out0, out1, chunks[0] ? chunks[0].d.sr : SR), ext: "wav" };
}

const safe = s => String(s).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Gurbani";
function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.rel = "noopener"; a.style.display = "none";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

let busy = false;
/* entryId omitted → the whole folder; several (a list, from t143) → those, in the folder's order, as one file. ui: { progress(text), done(text), fail(text) } */
export async function downloadFav(folderId, entryId, ui) {
  if (busy) { ui.fail("A download is already being prepared."); return; }
  const f = favById(folderId); if (!f) return;
  busy = true;
  try {
    ui.progress("Preparing the download…");
    const item = await getItem("f:" + folderId);
    const some = Array.isArray(entryId) ? entryId : entryId ? [entryId] : null, segs = some ? item.segs.filter(s => some.includes(s.eid)) : item.segs;
    if (!segs.length) { ui.fail("Nothing to download here yet."); return; }
    const { blob, ext } = await buildAudio(segs, (i, n) => { if (n > 1) ui.progress(`Preparing the download… ${i} of ${n}`); });
    let name = f.name;
    if (some && some.length > 1) name += ` · ${some.length} panktis`;
    else if (some) {
      const e = f.items.find(x => x.id === some[0]);
      const places = e ? [...new Set(e.parts.map(p => itemPlace(p.key)))] : [];
      if (places.length) name += " · " + places.join(", ");
    }
    save(blob, safe(name) + "." + ext);
    ui.done("Downloaded · " + (blob.size < 1048576 ? Math.max(1, Math.round(blob.size / 1024)) + " KB" : (blob.size / 1048576).toFixed(1) + " MB"));
  } catch (e) {
    rlog("warn", "fav.download.fail", String(e && e.message || e));
    ui.fail("Couldn't prepare the download — check your connection and try again.");
  } finally { busy = false; }
}
