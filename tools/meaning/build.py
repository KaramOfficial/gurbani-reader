"""Build the Search-by-meaning files (SPEC 7.14) from lines.json (align.py).

    python3 -I build.py lines.json <database.sqlite> <model.onnx> <tokenizer.json> <out dir> [--cache DIR]

<model.onnx>/<tokenizer.json>: BAAI bge-small-en-v1.5, fp32 ONNX export
(Xenova/bge-small-en-v1.5 on Hugging Face: onnx/model.onnx, tokenizer.json).
Needs Python 3 with numpy, onnx, onnxruntime, tokenizers.

Writes into <out dir> (the repo's meaning/ folder):
  index.json              what the app reads first: file names, sizes, settings
  model-<hash>.bin        the sentence model's weights, int8 (bertjs.py layout)
  vocab-<hash>.txt        its WordPiece vocabulary
  vec-<hash>.bin          one row per pankti: int8 meaning vector (PCA_DIM),
                          then float32 row scales, then float32 PCA mean +
                          matrix (to project a query the same way)
  docs/<n>.json           the panktis themselves, DOCS_PER_SHARD per file:
                          [[locs, gurmukhi, english], ...]; locs = [["a:N"|"b:id", line], ...]
Old hashed files are removed, so a rebuild leaves exactly one set.
"""
import json, sqlite3, sys, os, re, hashlib, glob, argparse
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bertjs import export_model, Encoder

PREFIX = "Represent this sentence for searching relevant passages: "   # bge's query instruction
PCA_DIM = 192            # measured: same hit rate as all 384 numbers, half the size
SINGLE_BIAS = 0.03       # a pankti with one translation scores ~0.026 lower than one with two (measured); evens it out
DOCS_PER_SHARD = 500

ap = argparse.ArgumentParser()
ap.add_argument("lines"); ap.add_argument("db"); ap.add_argument("onnx"); ap.add_argument("tokenizer"); ap.add_argument("out")
ap.add_argument("--cache", default=None, help="keep document vectors here between runs")
a = ap.parse_args()

lines = json.load(open(a.lines))
db = sqlite3.connect(a.db)
typ = dict(db.execute("select id, type_id from lines"))   # 1 manglacharan, 2 sirlekh (headings), 3 rahao, 4 pankti
KEY = lambda k: ("a:" if k.startswith("ang:") else "b:") + k.split(":", 1)[1]

# ---- documents: one per Shabad OS line (or pair), the first place the app shows it ----
docs, order, by_os = {}, [], {}
for r in lines:
    en, ids = r.get("en") or {}, tuple(r["os"])
    if not en or not ids: continue
    sggs_bani = r["k"].startswith("bani:") and r.get("src") != 2
    tys = {typ.get(i) for i in ids}
    txt = " ".join(en.values())
    if tys <= {2} or (tys <= {1, 2} and len(txt) < 120): continue      # headings and short invocations
    if ids in docs:
        docs[ids]["locs"].append([KEY(r["k"]), r["li"]]); continue
    if sggs_bani: continue        # an SGGS Bani line joins its Ang's document below
    docs[ids] = {"locs": [[KEY(r["k"]), r["li"]]], "t": r["t"], "en": en}; order.append(ids)
for r in lines:                   # "also in": SGGS Banis (Japji, Sukhmani...) point at the Ang's pankti
    ids = tuple(r["os"])
    if r["k"].startswith("bani:") and r.get("src") != 2 and ids in docs:
        loc = [KEY(r["k"]), r["li"]]
        if loc not in docs[ids]["locs"]: docs[ids]["locs"].append(loc)
D = [docs[i] for i in order]
print("documents", len(D))

def show_en(d):   # the one English shown (2.4: one source per text)
    return d["en"].get("ssk") or d["en"].get("kohli") or ""

# ---- vectors ----
enc = Encoder(a.onnx, a.tokenizer)
def embed(texts, tag):
    """vectors for texts; with --cache, texts embedded before are not embedded again"""
    known = {}
    if a.cache and os.path.exists(os.path.join(a.cache, "texts.json")):
        kt = json.load(open(os.path.join(a.cache, "texts.json"))); kv = np.load(os.path.join(a.cache, "vecs.npy"))
        known = {t: kv[i] for i, t in enumerate(kt)}
    todo = sorted({t for t in texts if t not in known})
    if todo:
        for t, v in zip(todo, enc(todo)): known[t] = v
        if a.cache:
            os.makedirs(a.cache, exist_ok=True); kt = list(known)
            json.dump(kt, open(os.path.join(a.cache, "texts.json"), "w")); np.save(os.path.join(a.cache, "vecs.npy"), np.stack([known[t] for t in kt]))
    print(tag, len(texts), "texts,", len(todo), "embedded")
    return np.stack([known[t] for t in texts]) if texts else np.zeros((0, 384), np.float32)
A = embed([d["en"].get("ssk") or d["en"].get("kohli") for d in D], "A")
two = np.array(["mms" in d["en"] for d in D])
B = embed([d["en"]["mms"] for d in D if "mms" in d["en"]], "B")
M = A.copy(); M[two] += B
M /= np.linalg.norm(M, axis=1, keepdims=True)

# a pankti with one long translation also gets a row per clause (score = its best row)
def clauses(t):
    t = re.sub(r"\|\|.*$", "", t); t = re.sub(r"\s*\d+(\.\d+)*\.?\s*$", "", t)
    parts = [p.strip() for p in re.split(r"[;:]", t) if len(p.split()) >= 4]
    return parts if len(parts) >= 2 else []
extra_doc, extra_txt = [], []
for i, d in enumerate(D):
    if not two[i]:
        for c in clauses(show_en(d)): extra_doc.append(i); extra_txt.append(c)
X = np.concatenate([M, embed(extra_txt, "C")]) if extra_txt else M
row_doc = np.concatenate([np.arange(len(D)), np.array(extra_doc, dtype=np.int64)]).astype(np.uint32)
single = np.concatenate([~two, np.ones(len(extra_doc), bool)])

mu = M.mean(0)
_, _, Vt = np.linalg.svd(M - mu, full_matrices=False)
P = Vt[:PCA_DIM].astype(np.float32)
Z = (X - mu) @ P.T
Z /= np.linalg.norm(Z, axis=1, keepdims=True)
scale = np.abs(Z).max(1) / 127
Q8 = np.round(Z / scale[:, None]).clip(-127, 127).astype(np.int8)

# ---- write ----
os.makedirs(a.out, exist_ok=True)
for f in glob.glob(os.path.join(a.out, "model-*.bin")) + glob.glob(os.path.join(a.out, "vocab-*.txt")) + glob.glob(os.path.join(a.out, "vec-*.bin")):
    os.remove(f)
def hashed(stem, ext, data):
    name = f"{stem}-{hashlib.sha1(data).hexdigest()[:10]}.{ext}"
    open(os.path.join(a.out, name), "wb").write(data); return name
mbin, mvocab, mmeta = export_model(a.onnx, a.tokenizer)
model_file = hashed("model", "bin", mbin)
vocab_file = hashed("vocab", "txt", mvocab)
qb = Q8.tobytes(); qb += b"\0" * (-len(qb) % 4)
vec = qb + scale.astype(np.float32).tobytes() + mu.astype(np.float32).tobytes() + P.tobytes()
vec_file = hashed("vec", "bin", vec)

sd = os.path.join(a.out, "docs")
os.makedirs(sd, exist_ok=True)
for f in glob.glob(os.path.join(sd, "*.json")): os.remove(f)
for s in range(0, len(D), DOCS_PER_SHARD):
    rows = [[d["locs"], d["t"], show_en(d)] for d in D[s:s + DOCS_PER_SHARD]]
    json.dump(rows, open(os.path.join(sd, f"{s // DOCS_PER_SHARD}.json"), "w"), ensure_ascii=False, separators=(",", ":"))

extra = {int(j): int(row_doc[j]) for j in range(len(D), len(row_doc))}
index = {
    "v": 1,
    "model": dict(mmeta, file=model_file, vocab=vocab_file, bytes=len(mbin), prefix=PREFIX, name="bge-small-en-v1.5"),
    "vectors": {"file": vec_file, "bytes": len(vec), "rows": int(len(row_doc)), "dim": PCA_DIM, "src": int(M.shape[1]),
                "extra": extra, "singleBias": SINGLE_BIAS, "single": [int(j) for j in np.nonzero(single)[0]]},
    "docs": {"n": len(D), "perShard": DOCS_PER_SHARD},
    "english": {"sggs": "Dr. Sant Singh Khalsa", "dasam": "Dr. Surinder Singh Kohli", "also": "Bhai Manmohan Singh (helps the search find matches; not shown)",
                "via": "Shabad OS database", "url": "https://www.shabados.com/"},
}
json.dump(index, open(os.path.join(a.out, "index.json"), "w"), ensure_ascii=False, separators=(",", ":"))
print("rows", len(row_doc), "model", len(mbin) // 1000, "KB", "vectors", len(vec) // 1000, "KB")
