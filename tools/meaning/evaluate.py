"""How well the built index finds panktis: hit rates for queries.py, scored the
way the app scores them (the int8 vectors and projection in meaning/).

    python3 -I evaluate.py <repo>/meaning <model.onnx> <tokenizer.json> ["a query" ...]

With queries on the command line it prints their top 10 instead.
A hit is the target pankti or the other half of its tuk."""
import json, sys, os, re, glob
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bertjs import Encoder
from queries import TESTS, TESTS2

out_dir, onnx, tok = sys.argv[1:4]
ix = json.load(open(os.path.join(out_dir, "index.json")))
v = ix["vectors"]; R, d, S = v["rows"], v["dim"], v["src"]
buf = open(os.path.join(out_dir, v["file"]), "rb").read()
o = R * d; o += -o % 4
q8 = np.frombuffer(buf, np.int8, R * d).reshape(R, d).astype(np.float32)
scale = np.frombuffer(buf, np.float32, R, o); o += 4 * R
mu = np.frombuffer(buf, np.float32, S, o); o += 4 * S
P = np.frombuffer(buf, np.float32, d * S, o).reshape(d, S)
bias = np.zeros(R, np.float32); bias[v["single"]] = v["singleBias"]
row_doc = np.arange(R); row_doc[ix["docs"]["n"]:] = [v["extra"][str(j)] for j in range(ix["docs"]["n"], R)]
docs = []
for n in range(len(glob.glob(os.path.join(out_dir, "docs", "*.json")))):
    docs += json.load(open(os.path.join(out_dir, "docs", f"{n}.json")))
enc = Encoder(onnx, tok)

def scores(queries):
    Q = enc([ix["model"]["prefix"] + q for q in queries])
    Z = (Q - mu) @ P.T; Z /= np.linalg.norm(Z, axis=1, keepdims=True)
    Srow = Z @ (q8 * scale[:, None]).T + bias
    Sdoc = np.full((len(queries), len(docs)), -9.0, np.float32)
    for j in range(R): Sdoc[:, row_doc[j]] = np.maximum(Sdoc[:, row_doc[j]], Srow[:, j])
    return Sdoc

if len(sys.argv) > 4:
    for q, s in zip(sys.argv[4:], scores(sys.argv[4:])):
        print("Q:", q)
        for i in np.argsort(-s)[:10]: print(f"  {s[i]:.3f} {docs[i][0][0][0]}:{docs[i][0][0][1]}  {docs[i][2][:110]}")
    sys.exit()

at = {}
for i, (locs, _, _) in enumerate(docs):
    for k, li in locs: at.setdefault((k, li), i)
def resolve(t):
    out = set()
    for x in t:
        if isinstance(x, tuple):
            _, k, rx = x
            out |= {i for i, (locs, _, en) in enumerate(docs) if (not k or any(l[0] == k for l in locs)) and re.search(rx, en)}
        else:
            k, li = x.split("|"); li = int(li)
            for dl in (0, -1, 1, -2, 2, -1, 1):
                if (k, li + dl) in at: out.add(at[(k, li + dl)]); li += dl; break
            for dl in (-1, 1):
                if (k, li + dl) in at: out.add(at[(k, li + dl)])
    return out
for name, T in (("paraphrases", TESTS), ("teachings", TESTS2)):
    targets = [resolve(t) for _, t in T]
    S = scores([q for q, _ in T])
    ranks = np.array([int((s > max(s[i] for i in t)).sum()) + 1 if t else 10 ** 6 for s, t in zip(S, targets)])
    f = lambda k: round(100 * (ranks <= k).mean())
    print(f"{name:12s} {len(T)} queries: top 1 {f(1)}%, top 5 {f(5)}%, top 10 {f(10)}%, top 20 {f(20)}%"
          + (f"  ({sum(not t for t in targets)} unresolved)" if any(not t for t in targets) else ""))
