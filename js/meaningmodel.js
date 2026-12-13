/* §7.14 Search by meaning: the sentence model (BAAI bge-small-en-v1.5, int8
   weights written by tools/meaning/bertjs.py) run in plain JavaScript, no
   libraries. It turns an English sentence into a 384-number meaning vector;
   the worker compares that with every pankti's precomputed vector. Pure
   computation: nothing here touches the page or the network. */

/* ---- WordPiece tokenizer (BERT uncased) ---- */
const PUNCT = /[\p{P}\p{S}]/u;
export function makeTokenizer(vocabText) {
  const list = vocabText.split("\n"); if (list[list.length - 1] === "") list.pop();
  const ids = new Map(); list.forEach((t, i) => ids.set(t, i));
  const UNK = ids.get("[UNK]"), CLS = ids.get("[CLS]"), SEP = ids.get("[SEP]");
  function words(text) {
    text = text.toLowerCase().normalize("NFD").replace(/\p{Mn}/gu, "");
    const out = []; let cur = "";
    for (const ch of text) {
      const c = ch.codePointAt(0);
      if (c === 0 || c === 0xfffd || (c < 32 && !/\s/.test(ch))) continue;
      if (/\s/.test(ch)) { if (cur) out.push(cur); cur = ""; }
      else if (PUNCT.test(ch) || (c >= 0x4e00 && c <= 0x9fff)) { if (cur) out.push(cur); out.push(ch); cur = ""; }
      else cur += ch;
    }
    if (cur) out.push(cur);
    return out;
  }
  function piece(w, out) {
    if (w.length > 100) { out.push(UNK); return; }
    const start = out.length; let s = 0;
    while (s < w.length) {
      let e = w.length, id = -1;
      while (e > s) { const sub = (s ? "##" : "") + w.slice(s, e); if (ids.has(sub)) { id = ids.get(sub); break; } e--; }
      if (id < 0) { out.length = start; out.push(UNK); return; }
      out.push(id); s = e;
    }
  }
  return function encode(text, maxLen) {
    const out = [CLS];
    for (const w of words(text)) piece(w, out);
    if (out.length > maxLen - 1) out.length = maxLen - 1;
    out.push(SEP);
    return out;
  };
}

/* ---- the model ---- */
export function makeModel(meta, buffer, vocabText) {
  const T = {};
  for (const [k, [off, shape, dt]] of Object.entries(meta.tensors)) {
    const n = shape.reduce((a, b) => a * b, 1);
    T[k] = dt === "i8" ? new Int8Array(buffer, off, n) : new Float32Array(buffer, off, n);
  }
  const D = meta.dim, H = meta.heads, HD = D / H, F = meta.ffn, L = meta.layers;
  const encode = makeTokenizer(vocabText);

  // y[t][o] = b[o] + s[o] * sum_i x[t][i] * W[o][i]   (W int8, rows = outputs)
  function linear(x, n, inD, key, outD) {
    const W = T[key], S = T[key + ".s"], B = T[key + ".b"], y = new Float32Array(n * outD);
    for (let t = 0; t < n; t++) {
      const xr = x.subarray(t * inD, t * inD + inD), yo = t * outD;
      for (let o = 0; o < outD; o += 2) {
        let a0 = 0, a1 = 0, b0 = 0, b1 = 0;
        const w0 = o * inD, w1 = w0 + inD;
        for (let i = 0; i < inD; i += 2) {
          const x0 = xr[i], x1 = xr[i + 1];
          a0 += x0 * W[w0 + i]; a1 += x1 * W[w0 + i + 1];
          b0 += x0 * W[w1 + i]; b1 += x1 * W[w1 + i + 1];
        }
        y[yo + o] = (a0 + a1) * S[o] + B[o];
        y[yo + o + 1] = (b0 + b1) * S[o + 1] + B[o + 1];
      }
    }
    return y;
  }
  function layerNorm(x, n, g, b) {   // in place
    for (let t = 0; t < n; t++) {
      const o = t * D; let mu = 0, v = 0;
      for (let i = 0; i < D; i++) mu += x[o + i];
      mu /= D;
      for (let i = 0; i < D; i++) { const d = x[o + i] - mu; v += d * d; }
      const r = 1 / Math.sqrt(v / D + 1e-12);
      for (let i = 0; i < D; i++) x[o + i] = (x[o + i] - mu) * r * g[i] + b[i];
    }
  }
  function gelu(x) {   // erf form, Abramowitz–Stegun 7.1.26
    for (let i = 0; i < x.length; i++) {
      const v = x[i], z = Math.abs(v) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
      const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
      x[i] = 0.5 * v * (1 + (v < 0 ? -y : y));
    }
  }
  function embed(text) {
    const ids = encode(text, meta.maxLen), n = ids.length;
    const x = new Float32Array(n * D), WE = T.wemb, WS = T["wemb.s"], PE = T.pemb;
    for (let t = 0; t < n; t++) {
      const r = ids[t] * D, s = WS[ids[t]];
      for (let i = 0; i < D; i++) x[t * D + i] = WE[r + i] * s + PE[t * D + i];
    }
    layerNorm(x, n, T["eln.g"], T["eln.b"]);
    const sc = 1 / Math.sqrt(HD), att = new Float32Array(n);
    for (let l = 0; l < L; l++) {
      const qkv = linear(x, n, D, l + ".qkv", 3 * D), ctx = new Float32Array(n * D);
      for (let h = 0; h < H; h++) {
        const qo = h * HD, ko = D + h * HD, vo = 2 * D + h * HD;
        for (let a = 0; a < n; a++) {
          let mx = -Infinity;
          for (let b = 0; b < n; b++) {
            let s = 0;
            for (let i = 0; i < HD; i++) s += qkv[a * 3 * D + qo + i] * qkv[b * 3 * D + ko + i];
            s *= sc; att[b] = s; if (s > mx) mx = s;
          }
          let sum = 0;
          for (let b = 0; b < n; b++) { att[b] = Math.exp(att[b] - mx); sum += att[b]; }
          for (let b = 0; b < n; b++) {
            const p = att[b] / sum;
            for (let i = 0; i < HD; i++) ctx[a * D + h * HD + i] += p * qkv[b * 3 * D + vo + i];
          }
        }
      }
      const ao = linear(ctx, n, D, l + ".ao", D);
      for (let i = 0; i < x.length; i++) x[i] += ao[i];
      layerNorm(x, n, T[l + ".ln1.g"], T[l + ".ln1.b"]);
      const hdn = linear(x, n, D, l + ".i", F); gelu(hdn);
      const o = linear(hdn, n, F, l + ".o", D);
      for (let i = 0; i < x.length; i++) x[i] += o[i];
      layerNorm(x, n, T[l + ".ln2.g"], T[l + ".ln2.b"]);
    }
    const v = new Float32Array(D);
    if (meta.pool === "cls") v.set(x.subarray(0, D));
    else { for (let t = 0; t < n; t++) for (let i = 0; i < D; i++) v[i] += x[t * D + i]; }
    let nr = 0; for (let i = 0; i < D; i++) nr += v[i] * v[i];
    nr = 1 / Math.sqrt(nr); for (let i = 0; i < D; i++) v[i] *= nr;
    return v;
  }
  return { embed, encode: t => encode(t, meta.maxLen), dim: D };
}
