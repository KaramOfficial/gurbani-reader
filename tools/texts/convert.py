"""Build the reader's text-only works (SPEC §2.5) from the Shabad OS database.

Input: master.sqlite from the npm package @shabados/database (MIT), version
5.0.0-next.0. Output: data/texts/<work>/<n>.json (one unit each) and
js/texts.js (the catalog). Run: python3 -I tools/texts/convert.py <master.sqlite> <repo>

Rules (§2.4: one source per text, never two):
- Only texts Gursevak does not have come from here. Sri Guru Granth Sahib Ji
  stays Gursevak; SGGS Banis that Gursevak has no file for are listed as places
  in the Gursevak Angs (sggsBanis), never as Shabad OS text.
- Inside Dasam Granth, a run of lines that is Jaap Sahib, Tav Prasad Savaiye
  (Sravag Sudh) or Chaupai Sahib becomes one link line to the Gursevak Bani.
"""
import sqlite3, json, os, re, sys, collections

db, repo = sys.argv[1], sys.argv[2]
c = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
CHK = os.environ.get("CHK", "/home/claude/karamofficial/gurbani-checker/reader")

def latn(js): return json.loads(js).get("Latn", "")
rows = c.execute("""select s.source_id, s.id, s.name, g.id, l.id, a.data, a.additional
 from asset_lines a join lines l on l.id=a.line_id join line_groups g on g.id=l.line_group_id
 join sections s on s.id=g.section_id where a.type='primary'
 order by s.source_id, s.source_order, g.section_order, l.line_group_order""").fetchall()
by = collections.defaultdict(list)
for src, sid, sname, gid, lid, text, add in rows:
    add = json.loads(add or "{}")
    by[src].append(dict(sec=sid, secname=latn(sname), g=gid, id=lid, t=re.sub(r"\s+", " ", text).strip(), page=add.get("page")))

norm = lambda t: re.sub(r"[^ਅ-ਹਾ-੍ਖ਼-ਫ਼ੰ-ੵ]", "", t)

# Ardas: Shabad OS's section begins after its opening, which it holds only where that opening is from, the first pauri of
# Vaar Sri Bhagauti Ji Ki in Dasam Granth (its four headings and six panktis). They are taken from there letter for letter;
# only the pauri's number goes, as Ardas is printed without it. 28 Dec 2026, SPEC 2.5
opening = [x for x in by["SDGR"] if x["secname"] == "Vaar Sri Bhagauti Ji Ki"][:10]
assert norm(opening[4]["t"]).startswith("ਪ੍ਰਿਥਮ") and opening[9]["t"].endswith("॥੧॥") and by["ARDS"][0]["t"].startswith("ਦਸਵਾਂ"), "Ardas's opening is not where it was"
by["ARDS"] = [{**by["ARDS"][0], "id": x["id"], "g": x["g"], "t": re.sub(r"॥੧॥$", "॥", x["t"])} for x in opening] + by["ARDS"]

bani_lines = collections.defaultdict(set)
for b, l in c.execute("select bani_id, line_id from bani_lines"): bani_lines[b].add(l)

def gursevak(bid):
    j = json.load(open(f"{CHK}/bani/{bid}.json"))
    return {norm(r[2]) for _, ls in j["g"] for r in ls}
LINKS = {"JAAP": "jaap", "TPSS": "tav", "BNCP": "chaupai"}
GS = {v: gursevak(v) for v in LINKS.values()}

out_dir = os.path.join(repo, "data", "texts")
written = 0
def write(work, n, lines, heads):
    global written
    d = os.path.join(out_dir, work); os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, f"{n}.json"), "w", encoding="utf-8") as f:
        json.dump({"l": lines, "g": heads}, f, ensure_ascii=False, separators=(",", ":"))
    written += 1

import difflib
def near(nt, b):
    """a spelling variant of a line of Gursevak Bani b"""
    if nt in GS[b]: return True
    if len(nt) < 12: return False                    # short headings (ਚੌਪਈ ॥) only by exact text
    return any(abs(len(g) - len(nt)) < 8 and difflib.SequenceMatcher(None, nt, g).ratio() >= 0.8 for g in GS[b])
def link_marks(L):
    """index -> bani id for the lines of each Gursevak Bani inside Dasam Granth.
    A line counts when Shabad OS lists it in that Bani, or its text (12+ letters)
    is in the Gursevak Bani. Then, around and between those, up to 6 lines that
    are spelling variants of the Gursevak text count too. Only runs of 5+ go."""
    N = [norm(x["t"]) for x in L]
    tag = []
    for i, x in enumerate(L):
        b = next((v for k, v in LINKS.items() if x["id"] in bani_lines[k]), None)
        if not b and len(N[i]) >= 12: b = next((v for v, s in GS.items() if N[i] in s), None)
        tag.append(b)
    base = list(tag)
    for i, b in enumerate(base):
        if not b: continue
        for d in (-1, 1):
            k, n = i + d, 0
            while 0 <= k < len(L) and n < 6 and not base[k] and near(N[k], b):
                tag[k] = b; k += d; n += 1
    marks, i = {}, 0
    while i < len(tag):
        if not tag[i]: i += 1; continue
        j = i
        while j < len(tag) and tag[j] == tag[i]: j += 1
        if j - i >= 5:
            for k in range(i, j): marks[k] = tag[i]
        i = j
    return marks

catalog = {"works": [], "sggsBanis": []}

# ---- Dasam Granth: by page ----
L = by["SDGR"]
marks = link_marks(L)
pages = collections.OrderedDict()
for i, x in enumerate(L): pages.setdefault(x["page"], []).append(i)
toc, seen_sec, linked = [], set(), collections.Counter()
for p, idxs in pages.items():
    lines, heads, prev = [], [], None
    for i in idxs:
        x = L[i]
        if x["sec"] not in seen_sec:
            seen_sec.add(x["sec"]); heads.append([len(lines), x["secname"]])
        m = marks.get(i)
        if m:
            if prev != m: lines.append({"link": m}); linked[m] += 1
            prev = m; continue
        prev = None
        lines.append(x["t"])
    # a short heading alone between two links to one Bani (ਅੜਿਲ / ਅੜਿੱਲ) is part of it
    k = 1
    while k < len(lines) - 1:
        a, b, z = lines[k - 1], lines[k], lines[k + 1]
        if isinstance(a, dict) and isinstance(z, dict) and a == z and isinstance(b, str) and len(norm(b)) < 12:
            del lines[k:k + 2]; heads = [[h - 2 if h > k else h, t] for h, t in heads]
        else: k += 1
    toc += [[t, p, h] for h, t in heads]
    write("dg", p, lines, heads)
assert list(pages) == list(range(1, len(pages) + 1)), "pages not 1..N"
# Dasam Banis that Gursevak has not: places inside the pages
def place(bid):
    inb = [x["id"] in bani_lines[bid] for x in L]
    best, i, k = 0, 0, 0                       # the start of its longest run, not a borrowed heading
    while k < len(L):
        if not inb[k]: k += 1; continue
        j = k
        while j < len(L) and inb[j]: j += 1
        if j - k > best: best, i = j - k, k
        k = j
    p = L[i]["page"]
    # index of that line within its page file, counting link lines as one
    lines, prev = [], None
    for k in pages[p]:
        m = marks.get(k)
        if k == i: return p, len(lines) if not m else len(lines)
        if m:
            if prev != m: lines.append(1)
            prev = m; continue
        prev = None; lines.append(1)
dg_banis = []
for bid in ["AKUS", "TPDK", "SHPD", "CDDV"]:
    name = json.loads(c.execute("select name from banis where id=?", (bid,)).fetchone()[0])
    p, idx = place(bid)
    dg_banis.append({"pa": name["Guru"], "en": name["Latn"], "unit": p, "idx": idx})
catalog["works"].append({"id": "dg", "pa": "ਦਸਮ ਗ੍ਰੰਥ", "en": "Dasam Granth", "by": "ਗੁਰੂ ਗੋਬਿੰਦ ਸਿੰਘ", "n": len(pages),
                         "unitPa": "ਪੰਨਾ", "unitEn": "Page", "toc": toc, "banis": dg_banis,
                         "links": [["jaap", "ਜਾਪੁ ਸਾਹਿਬ"], ["tav", "ਤ੍ਵਪ੍ਰਸਾਦਿ ਸ੍ਵਯੇ"], ["chaupai", "ਚੌਪਈ ਸਾਹਿਬ"]]})

# ---- the rest: by section, long sections in parts at a line-group boundary ----
MAX = 150
def chunked(src, work, pa, en, byname, unitPa, unitEn, part_titles=True):
    L = by[src]; secs = collections.OrderedDict()
    for x in L: secs.setdefault(x["sec"], []).append(x)
    units = []
    for sid, xs in secs.items():
        groups = []
        for x in xs:
            if not groups or groups[-1][0]["g"] != x["g"]: groups.append([])
            groups[-1].append(x)
        def verse_end(t): return bool(re.search(r"[੦-੯]+\s*[।॥]\s*$", t))
        split = []
        for g in groups:
            while len(g) > MAX:
                cut = max((k for k in range(MAX // 2, MAX) if verse_end(g[k - 1]["t"])), default=MAX)
                split.append(g[:cut]); g = g[cut:]
            split.append(g)
        groups = split
        parts, cur = [], []
        for g in groups:
            if cur and len(cur) + len(g) > MAX: parts.append(cur); cur = []
            cur += g
        if cur: parts.append(cur)
        if len(parts) > 1 and len(parts[-1]) < 40: last = parts.pop(); parts[-1] += last
        for k, part in enumerate(parts):
            title = xs[0]["secname"] + (f" · {k + 1}" if len(parts) > 1 else "")
            units.append((title, part, k == 0))
    titles = []
    for n, (title, part, first) in enumerate(units, 1):
        write(work, n, [x["t"] for x in part], [[0, title]])
        titles.append(title)
    catalog["works"].append({"id": work, "pa": pa, "en": en, "by": byname, "n": len(units), "unitPa": unitPa, "unitEn": unitEn, "units": titles})

chunked("VBGJ", "vbg", "ਵਾਰਾਂ ਭਾਈ ਗੁਰਦਾਸ", "Vaaran Bhai Gurdas", "ਭਾਈ ਗੁਰਦਾਸ", "ਵਾਰ", "Vaar")
chunked("KSBG", "ks", "ਕਬਿੱਤ ਸਵੱਯੇ ਭਾਈ ਗੁਰਦਾਸ", "Kabitt Savaiye Bhai Gurdas", "ਭਾਈ ਗੁਰਦਾਸ", "ਭਾਗ", "Part")
chunked("GJNL", "gn", "ਗੰਜ ਨਾਮਾ", "Ganj Nama", "ਭਾਈ ਨੰਦ ਲਾਲ", "ਭਾਗ", "Part")
chunked("GZNL", "dv", "ਦੀਵਾਨਿ-ਗੋਯਾ", "Divan-i-Goya", "ਭਾਈ ਨੰਦ ਲਾਲ", "ਭਾਗ", "Part")
chunked("JBNL", "jb", "ਜੋਤ ਬਿਗਾਸ (ਫ਼ਾਰਸੀ)", "Jot Bigas (Farsi)", "ਭਾਈ ਨੰਦ ਲਾਲ", "ਭਾਗ", "Part")
chunked("ZNNL", "zn", "ਜ਼ਿੰਦਗੀ ਨਾਮਾ", "Zindagi Nama", "ਭਾਈ ਨੰਦ ਲਾਲ", "ਭਾਗ", "Part")
chunked("ARDS", "ardas", "ਅਰਦਾਸ", "Ardas", "", "ਭਾਗ", "Part")

# ---- SGGS Banis Gursevak has no file for: where they begin in the Gursevak Angs ----
S = by["SGGS"]
pos = {x["id"]: k for k, x in enumerate(S)}
for bid in ["SHZR", "BRMH", "BVAK", "SGST", "OANK", "RKSD", "ALHN", "LAVA", "SLK9"]:
    ids = [l for l in bani_lines[bid] if l in pos]
    if len(ids) < len(bani_lines[bid]): print(bid, "lines outside SGGS:", len(bani_lines[bid]) - len(ids))
    first = S[min(pos[l] for l in ids)]
    ang = first["page"]
    j = json.load(open(f"{CHK}/ang/{ang}.json"))
    nt = norm(first["t"])
    idx = next((k for k, r in enumerate(j["l"]) if norm(r[2]) == nt), None)
    if idx is None: idx = next((k for k, r in enumerate(j["l"]) if nt[:12] and norm(r[2]).startswith(nt[:12])), None)
    name = json.loads(c.execute("select name from banis where id=?", (bid,)).fetchone()[0])
    catalog["sggsBanis"].append({"pa": name["Guru"], "en": name["Latn"], "ang": ang, "idx": idx, "first": first["t"]})

json.dump(catalog, open("/tmp/texts-catalog.json", "w"), ensure_ascii=False, indent=1)
js = open(os.path.join(repo, "tools", "texts", "texts.head.js"), encoding="utf-8").read()
js = js.replace("/*WORKS*/[]", json.dumps(catalog["works"], ensure_ascii=False, separators=(",", ":")))
js = js.replace("/*SGGS_BANIS*/[]", json.dumps([{k: b[k] for k in ("pa", "en", "ang", "idx")} for b in catalog["sggsBanis"]], ensure_ascii=False, separators=(",", ":")))
open(os.path.join(repo, "js", "texts.js"), "w", encoding="utf-8").write(js)
print("units written", written, "linked runs", dict(linked))
for w in catalog["works"]: print(w["id"], w["n"])
for b in catalog["sggsBanis"]: print(b)
for b in catalog["works"][0]["banis"]: print(b)
