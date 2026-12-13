"""Match every line the app shows (the Checker's reader/ files: ang/N.json and
bani/<id>.json) to its line(s) in the Shabad OS database, and attach their
English translations. Matching is by consonant skeleton, so spelling and
vowel differences between the two texts don't matter.

    python3 -I align.py <gurbani-checker>/reader <database.sqlite> lines.json

Output: one row per reader line, in reader order:
  {"k": "ang:N" | "bani:<id>", "li": line index in the app, "t": the app's text,
   "os": [Shabad OS line ids], "src": 1 SGGS | 2 Dasam (Banis), "en": {ssk, mms | kohli}}
"""
import json, sqlite3, sys, re, difflib, collections, os
READER = sys.argv[1]
DB = sys.argv[2]
OUT = sys.argv[3]

# Unicode consonants -> the ASCII letters Shabad OS uses (GurbaniAkhar layout)
UMAP = {"ੳ":"a","ਅ":"A","ੲ":"e","ਸ":"s","ਹ":"h","ਕ":"k","ਖ":"K","ਗ":"g","ਘ":"G","ਙ":"|","ਚ":"c","ਛ":"C","ਜ":"j","ਝ":"J",
 "ਞ":"\\","ਟ":"t","ਠ":"T","ਡ":"f","ਢ":"F","ਣ":"x","ਤ":"q","ਥ":"Q","ਦ":"d","ਧ":"D","ਨ":"n","ਪ":"p","ਫ":"P","ਬ":"b",
 "ਭ":"B","ਮ":"m","ਯ":"X","ਰ":"r","ਲ":"l","ਵ":"v","ੜ":"V","ਸ਼":"s","ਜ਼":"j","ਖ਼":"K","ਫ਼":"P","ਗ਼":"g","ਲ਼":"l",
 "ਸ਼":"s","ਜ਼":"j","ਖ਼":"K","ਫ਼":"P","ਗ਼":"g","ਲ਼":"l","ਆ":"A","ਇ":"e","ਈ":"e","ਉ":"a","ਊ":"a","ਏ":"e","ਐ":"A","ਓ":"a","ਔ":"A","ੴ":"<"}
# subjoined letters count as their base letter
SUB = {"R":"r","H":"h","Í":"v","ç":"c","†":"t","œ":"q","˜":"n","Î":"X","î":"X","ï":"X"}
ASCII_CONS = set(UMAP.values()) | set("SzZ^&L")
FOLD = {"S":"s","z":"j","Z":"g","^":"K","&":"P","L":"l","E":"a","I":"e","O":"a","W":"A","Y":"e","<":"<"}
def skel_u(t):
    o = []
    for ch in t:
        if ch in UMAP: o.append(UMAP[ch])
        elif ch == "੍": pass
    return "".join(o)
def skel_a(t):
    t = t.replace("<>", "<")
    o = []
    for ch in t:
        if ch in SUB: o.append(SUB[ch])
        elif ch in ("E",): o.append("a")       # ਓ in ASCII
        elif ch in ("O",): o.append("a")       # ਓ variant
        elif ch == "<": o.append("<")
        elif ch in ASCII_CONS: o.append(FOLD.get(ch, ch))
    return "".join(o)

db = sqlite3.connect(DB)
tr = collections.defaultdict(dict)
for lid, src, text in db.execute("select line_id, translation_source_id, translation from translations where translation_source_id in (1,2,7)"):
    tr[lid][{1: "ssk", 2: "mms", 7: "kohli"}[src]] = (text or "").strip()
sg = collections.defaultdict(list)   # SGGS lines by page
allrows = {}
for lid, page, order, g, typ, srcid in db.execute("select l.id, l.source_page, l.order_id, l.gurmukhi, l.type_id, s.source_id from lines l join shabads s on s.id=l.shabad_id where s.source_id in (1,2) order by l.order_id"):
    row = (lid, skel_a(g), g, srcid, page)
    allrows[lid] = row
    if srcid == 1: sg[page].append(row)

def align(reader_skels, os_rows):
    """character-level alignment of consonant skeletons; returns per reader line a list of (os_lid, share)"""
    A, aown = [], []
    for i, s in enumerate(reader_skels):
        A.extend(s); aown.extend([i] * len(s))
    B, bown = [], []
    for j, r in enumerate(os_rows):
        B.extend(r[1]); bown.extend([j] * len(r[1]))
    sm = difflib.SequenceMatcher(None, A, B, autojunk=False)
    cnt = collections.defaultdict(collections.Counter)
    for a, b, n in sm.get_matching_blocks():
        for k in range(n): cnt[aown[a + k]][bown[b + k]] += 1
    res = []
    for i, s in enumerate(reader_skels):
        c = cnt.get(i, {})
        L = max(1, len(s))
        picks = [(os_rows[j][0], n / L) for j, n in sorted(c.items()) if n / L >= 0.25 or n / max(1, len(os_rows[j][1])) >= 0.5]
        res.append(picks)
    return res

out = []
stats = collections.Counter()
for ang in range(1, 1431):
    j = json.load(open(f"{READER}/ang/{ang}.json"))
    texts = [r[2] for r in j["l"]]
    sk = [skel_u(t) for t in texts]
    os_rows = sg[ang - 1] + sg[ang] + sg[ang + 1]   # neighbours catch a line Gursevak puts on the next Ang
    al = align(sk, os_rows)
    for li, (t, picks) in enumerate(zip(texts, al)):
        ids = [p[0] for p in picks]
        stats["ang_lines"] += 1
        if ids: stats["ang_matched"] += 1
        out.append({"k": f"ang:{ang}", "li": li, "t": t, "os": ids})

# Banis: anchor each line by exact skeleton match anywhere (SGGS or Dasam), then fuzzy near the last anchor
by_skel = collections.defaultdict(list)
order_ids = list(allrows)
pos = {lid: i for i, lid in enumerate(order_ids)}
for lid, row in allrows.items(): by_skel[row[1]].append(lid)
# Banis: a pool of every SGGS reader line (with its Shabad OS ids) then every Dasam line, in order.
pool = []   # (skel, os_ids)
for r in out: pool.append((skel_u(r["t"]), r["os"]))
dasam = [allrows[lid] for lid in order_ids if allrows[lid][3] == 2]
for row in dasam: pool.append((row[1], [row[0]]))
pidx = collections.defaultdict(list)
for p, (sk_, _) in enumerate(pool): pidx[sk_].append(p)

def align_pool(sks, lo, hi):
    rows_ = [(f"P{p}", pool[p][0]) for p in range(lo, hi)]
    al = align(sks, [(rid, s_) for rid, s_ in rows_])
    res = []
    for picks in al:
        ids = []
        for rid, _ in picks:
            for x in pool[int(rid[1:])][1]:
                if x not in ids: ids.append(x)
        res.append(ids)
    return res

BANI_IDS = sorted(f[:-5] for f in os.listdir(f"{READER}/bani") if f.endswith(".json"))
for b in BANI_IDS:
    j = json.load(open(f"{READER}/bani/{b}.json"))
    lines = [r for _, ls in j["g"] for r in ls]
    sk = [skel_u(r[2]) for r in lines]
    anc = [None] * len(lines)
    prev = None
    for i, s_ in enumerate(sk):
        c = pidx.get(s_, []) if len(s_) >= 4 else []
        if not c: continue
        def support(p):
            n = 0
            for k in range(i + 1, min(len(sk), i + 6)):
                if any(p < q <= p + 20 for q in pidx.get(sk[k], [])): n += 1
            for k in range(max(0, i - 5), i):
                if any(p - 20 <= q < p for q in pidx.get(sk[k], [])): n += 1
            return n
        scored = sorted(c, key=lambda p: (-(support(p) + (3 if prev is not None and 0 < p - prev <= 20 else 0)), abs(p - prev) if prev is not None else 0))
        p = scored[0]
        if support(p) >= 1 or (prev is not None and 0 < p - prev <= 20) or len(c) == 1:
            anc[i] = p; prev = p
    ids = [list(pool[p][1]) if p is not None else [] for p in anc]
    i = 0
    while i < len(lines):
        if anc[i] is not None: i += 1; continue
        a = i
        while i < len(lines) and anc[i] is None: i += 1
        pp = next((anc[k] for k in range(a - 1, -1, -1) if anc[k] is not None), None)
        np_ = next((anc[k] for k in range(i, len(lines)) if anc[k] is not None), None)
        n = i - a
        if pp is not None and np_ is not None and 0 < np_ - pp <= 4 * n + 20:
            got = align_pool(sk[a:i], pp + 1, np_)
        else:
            got = [[] for _ in range(n)]
            if pp is not None:
                g1 = align_pool(sk[a:i], pp + 1, min(len(pool), pp + 1 + 3 * n + 10))
                got = [x or y for x, y in zip(g1, got)]
            if np_ is not None:
                g2 = align_pool(sk[a:i], max(0, np_ - 3 * n - 10), np_)
                got = [x or y for x, y in zip(got, g2)]
        for k in range(n): ids[a + k] = got[k]
    for li, r in enumerate(lines):
        stats["bani_lines"] += 1
        if ids[li]: stats["bani_matched"] += 1
        out.append({"k": f"bani:{b}", "li": li, "t": r[2], "os": ids[li], "src": allrows[ids[li][0]][3] if ids[li] else None})

for row in out:
    en = collections.defaultdict(list)
    for lid in row["os"]:
        for k, v in tr.get(lid, {}).items():
            if v and v not in en[k]: en[k].append(v)
    row["en"] = {k: " ".join(v) for k, v in en.items()}
    if row["en"]: stats["with_en_" + row["k"].split(":")[0]] += 1
json.dump(out, open(OUT, "w"), ensure_ascii=False)
print(dict(stats))
