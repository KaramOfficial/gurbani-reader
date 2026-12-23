/* On-device speech to text for localsr.js: OpenAI Whisper (base, multilingual,
   which knows Punjabi) through Transformers.js, on the GPU where WebGPU is
   there and in WebAssembly otherwise. The model (~290 MB at full precision) comes down once from
   Hugging Face and stays in the browser's cache.
   Messages in:  {type:"load"}  {type:"run", id, audio: Float32Array 16 kHz, lang}
   Messages out: {type:"progress", pct}  {type:"ready"}  {type:"loaderror", msg}
                 {type:"text", id, text}  {type:"error", id, msg} */

const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1";
let MODEL = "onnx-community/whisper-base";
let asr = null, loading = null, queue = Promise.resolve();

async function load() {
  const T = await import(LIB);
  T.env.allowLocalModels = false;
  const gpu = !!(self.navigator && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  /* already downloaded once? then this is only a warm-up, not a download */
  const cached = await caches.open("transformers-cache").then(c => c.keys()).then(ks => ks.some(r => r.url.includes(MODEL))).catch(() => false);
  postMessage({ type: "progress", pct: cached ? 100 : 0, cached });
  const files = new Map();
  const progress_callback = p => {
    if (p.status !== "progress" || !p.total) return;
    files.set(p.file, [p.loaded, p.total]);
    let got = 0, all = 0; files.forEach(([g, t]) => { got += g; all += t; });
    postMessage({ type: "progress", pct: Math.round(100 * got / all), cached });
  };
  asr = await T.pipeline("automatic-speech-recognition", MODEL, gpu
    ? { device: "webgpu", dtype: { encoder_model: "fp32", decoder_model_merged: "fp32" }, progress_callback }
    : { device: "wasm", dtype: "q8", progress_callback });
  postMessage({ type: "ready" });
}

self.onmessage = ({ data: m }) => {
  if (m.type === "load") {
    if (m.model) MODEL = m.model;
    if (!loading) loading = load().catch(e => { loading = null; postMessage({ type: "loaderror", msg: String(e && e.message || e) }); throw e; });
    return;
  }
  if (m.type !== "run") return;
  queue = queue.then(async () => {      // one phrase at a time, in order
    try {
      if (!loading) loading = load();
      await loading;
      const lang = (m.lang || "pa").slice(0, 2) === "pa" ? "punjabi" : "english";
      /* a phrase is a few seconds: a cap and no repeats keep Whisper from
         looping on noise (it can otherwise spin out "ای ای ای …" for 30 s) */
      const out = await asr(m.audio, { language: lang, task: "transcribe", max_new_tokens: 48, no_repeat_ngram_size: 3 });
      postMessage({ type: "text", id: m.id, text: out.text || "" });
    } catch (e) {
      postMessage({ type: "error", id: m.id, msg: String(e && e.message || e) });
    }
  });
};
