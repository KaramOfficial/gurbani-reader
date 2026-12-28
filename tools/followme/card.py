"""Adds up card.mjs's lines: python3 card.py name=file[,file…] …   One row a kind and way."""
import json, sys
def q(a, p): a = sorted(a); return a[min(len(a) - 1, int(p * len(a)))] if a else float("nan")
W = {}
for arg in sys.argv[1:]:
    name, files = arg.split("=")
    for f in files.split(","):
        for l in open(f):
            if not l.startswith("{"): continue
            r = json.loads(l); t = W.setdefault(r["kind"], {}).setdefault(name, {})
            for k, v in r.items():
                if k not in ("kind", "by"): t[k] = t.get(k, [] if isinstance(v, list) else 0) + v
f = lambda x, d=1: "    -" if x != x else f"{x:.{d}f}"
print(f"{'kind':22}{'way':6}  n | 1 line  lag half/9 in 10  still | 2 past half/9  stands h/9  right again h/9 | 3 back/min away  turn followed h/9 | 5 page back, on /min | 6 leaps, wrong, wrong by 2+ /min  offers")
for k in sorted(W):
    for n, r in W[k].items():
        m = r["min"]
        print(f"{k:22}{n:6}{r['n']:4} | {100*r['right']/r['looks']:5.1f}%  {f(q(r['lags'],.5),2)} {f(q(r['lags'],.9),2)}  {100*r['still']/max(1,r['said']):4.1f}% | {f(q(r['past'],.5),0)} {f(q(r['past'],.9),0)}  {f(q(r['stands'],.5))} {f(q(r['stands'],.9))}  {f(q(r['again'],.5))} {f(q(r['again'],.9))} | {r['back']/m:5.2f} {r['away']:3}  {f(q(r['turns'],.5))} {f(q(r['turns'],.9))} | {r['pageBack']/m:.2f} {r['pageOn']/m:.2f} | {r['leaps']/m:.2f} {r['badLeaps']/m:.2f} {r['badMoves']/m:.2f}  {r['offers']}")
