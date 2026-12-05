#!/usr/bin/env python3
"""Stamp a new build token everywhere, before each deploy.

GitHub Pages caches files for ~10 minutes. Every module import carries
?v=<build>, so a deploy is always loaded as one consistent set — never
a mix of old and new modules. The same token feeds the in-app
"newer version" banner.

    python3 stamp.py            # token = current UTC time
    python3 stamp.py my-token
"""
import re, sys, pathlib, datetime

root = pathlib.Path(__file__).resolve().parent
token = sys.argv[1] if len(sys.argv) > 1 else datetime.datetime.utcnow().strftime("%Y%m%d-%H%M")

def sub(path, pattern, repl):
    p = root / path
    s = p.read_text(encoding="utf-8")
    s2 = re.sub(pattern, repl, s)
    p.write_text(s2, encoding="utf-8")

# every relative module import (static and dynamic) carries the token
for js in (root / "js").glob("*.js"):
    sub(js.relative_to(root), r'(["\']\./[\w-]+\.js)(\?v=[\w.-]+)?(["\'])', r"\1?v=" + token + r"\3")
sub("js/config.js", r'export const BUILD = "[^"]*"', f'export const BUILD = "{token}"')
sub("index.html", r"reader-build:[\w.-]+", "reader-build:" + token)
sub("index.html", r'(src|href)="((?:js|vendor)/[\w./-]+\.js|styles\.css)(\?v=[\w.-]+)?"', r'\1="\2?v=' + token + '"')
print("stamped", token)
