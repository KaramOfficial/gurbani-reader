"""The sentence model, two ways:
  Encoder         runs the fp32 ONNX model (onnxruntime) to embed the panktis at build time
  export_model    writes its weights for js/meaningmodel.js: every matrix int8 with one
                  float32 scale per output row, everything else float32.
The app's int8 copy gives the same vector as the ONNX model to cosine 0.999
(checked by evaluate.py --js)."""
import json
import numpy as np


class Encoder:
    def __init__(self, onnx_path, tokenizer_path, pool="cls", threads=4):
        import onnxruntime as ort
        from tokenizers import Tokenizer
        so = ort.SessionOptions(); so.intra_op_num_threads = threads
        self.sess = ort.InferenceSession(onnx_path, so, providers=["CPUExecutionProvider"])
        self.tok = Tokenizer.from_file(tokenizer_path); self.tok.enable_truncation(128); self.tok.enable_padding()
        self.inputs = [i.name for i in self.sess.get_inputs()]
        self.pool = pool

    def __call__(self, texts, bs=64):
        if not texts: return np.zeros((0, 384), np.float32)
        out, idx = [], np.argsort([len(x) for x in texts])
        for b in range(0, len(texts), bs):
            e = self.tok.encode_batch([texts[i] for i in idx[b:b + bs]])
            ids = np.array([x.ids for x in e], dtype=np.int64); am = np.array([x.attention_mask for x in e], dtype=np.int64)
            feed = {"input_ids": ids, "attention_mask": am}
            if "token_type_ids" in self.inputs: feed["token_type_ids"] = np.zeros_like(ids)
            h = self.sess.run(None, feed)[0]
            out.append(h[:, 0] if self.pool == "cls" else (h * am[..., None]).sum(1) / am.sum(1, keepdims=True))
        V = np.concatenate(out); R = np.empty_like(V); R[idx] = V
        return (R / np.linalg.norm(R, axis=1, keepdims=True)).astype(np.float32)


def load_weights(onnx_path):
    """BERT weights by name; the MatMul matrices (exported unnamed) in graph order q,k,v,attn-out,ffn-in,ffn-out per layer"""
    import onnx
    from onnx import numpy_helper
    m = onnx.load(onnx_path)
    init = {i.name: numpy_helper.to_array(i) for i in m.graph.initializer}
    mm = [n for n in m.graph.node if n.op_type == "MatMul" and any(x in init for x in n.input)]
    W = {k: v for k, v in init.items() if not k.startswith("onnx::")}
    names = ["q", "k", "v", "ao", "i", "o"]
    for j, n in enumerate(mm):
        W[f"l{j // 6}.{names[j % 6]}"] = [init[x] for x in n.input if x in init][0]   # (in, out)
    return W, len(mm) // 6


def export_model(onnx_path, tokenizer_path, pool="cls", max_len=128):
    W, L = load_weights(onnx_path)
    tokj = json.load(open(tokenizer_path))
    vocab = sorted(tokj["model"]["vocab"].items(), key=lambda kv: kv[1])
    assert [i for _, i in vocab] == list(range(len(vocab)))
    buf, tensors = bytearray(), {}

    def put(key, arr, dtype):
        while len(buf) % 4: buf.append(0)
        x = np.ascontiguousarray(arr.astype(dtype))
        tensors[key] = [len(buf), list(x.shape), "i8" if dtype == np.int8 else "f32"]; buf.extend(x.tobytes())

    def q8rows(key, w):          # (rows = outputs, cols = inputs)
        s = np.abs(w).max(1) / 127; s[s == 0] = 1
        put(key, np.round(w / s[:, None]).clip(-127, 127), np.int8); put(key + ".s", s, np.float32)

    E = "embeddings."
    q8rows("wemb", W[E + "word_embeddings.weight"])
    put("pemb", W[E + "position_embeddings.weight"][:max_len] + W[E + "token_type_embeddings.weight"][0], np.float32)
    put("eln.g", W[E + "LayerNorm.weight"], np.float32); put("eln.b", W[E + "LayerNorm.bias"], np.float32)
    for l in range(L):
        p = f"encoder.layer.{l}."
        q8rows(f"{l}.qkv", np.concatenate([W[f"l{l}.q"].T, W[f"l{l}.k"].T, W[f"l{l}.v"].T]))
        put(f"{l}.qkv.b", np.concatenate([W[p + "attention.self.query.bias"], W[p + "attention.self.key.bias"], W[p + "attention.self.value.bias"]]), np.float32)
        q8rows(f"{l}.ao", W[f"l{l}.ao"].T); put(f"{l}.ao.b", W[p + "attention.output.dense.bias"], np.float32)
        put(f"{l}.ln1.g", W[p + "attention.output.LayerNorm.weight"], np.float32); put(f"{l}.ln1.b", W[p + "attention.output.LayerNorm.bias"], np.float32)
        q8rows(f"{l}.i", W[f"l{l}.i"].T); put(f"{l}.i.b", W[p + "intermediate.dense.bias"], np.float32)
        q8rows(f"{l}.o", W[f"l{l}.o"].T); put(f"{l}.o.b", W[p + "output.dense.bias"], np.float32)
        put(f"{l}.ln2.g", W[p + "output.LayerNorm.weight"], np.float32); put(f"{l}.ln2.b", W[p + "output.LayerNorm.bias"], np.float32)
    dim = W[E + "word_embeddings.weight"].shape[1]
    meta = {"layers": L, "dim": dim, "heads": dim // 32, "ffn": int(W["l0.i"].shape[1]), "maxLen": max_len, "pool": pool, "tensors": tensors}
    return bytes(buf), ("\n".join(t for t, _ in vocab) + "\n").encode(), meta
