import os, re, sys

# test_rules.py -- static proof for DESIGN-FINAL row 98 / SS2, as
# amended by the 2026-11-30 presence placement: the committed
# firestore.rules grants EXACTLY the designed posture -- per-uid
# read/write on progress/{uid} and on presence/{uid} (the design's
# separate presence document, SS2.3), and nothing else anywhere.
# No browser, no network: the rules text is the artifact under
# test (the deployed copy was read back verbatim from the Firebase
# console on 2026-11-30 after the presence grant was published;
# this suite is the regression net that keeps the committed copy
# at the posture).

READER_DIR = os.environ.get("READER_DIR", os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RULES = os.path.join(READER_DIR, "firestore.rules")

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + ((" | " + str(extra)) if extra else ""))
    if not cond: fails.append(name)

def main():
    check("R-rules firestore.rules exists at the repo root", os.path.isfile(RULES), RULES)
    if fails: return 1
    text = open(RULES).read()
    # strip comments so prose can never masquerade as a grant
    body = re.sub(r"//[^\n]*", "", text)

    check("R-rules rules_version is '2'", re.search(r"rules_version\s*=\s*'2'\s*;", body) is not None)
    check("R-rules the firestore service block is present", "service cloud.firestore" in body)

    allows = re.findall(r"allow\s+([^:;]+):\s*if\s+([^;]+);", body)
    check("R-rules exactly two allow statements exist (progress + presence)", len(allows) == 2, allows)
    for verbs_raw, cond in allows:
        verbs = {v.strip() for v in verbs_raw.split(",")}
        check("R-rules each grant is read + write", verbs == {"read", "write"}, verbs)
        cond_n = re.sub(r"\s+", " ", cond).strip()
        check("R-rules each grant is conditioned on the caller's own uid",
              cond_n == "request.auth != null && request.auth.uid == uid", cond_n)

    matches = re.findall(r"match\s+(\S+)\s*\{", body)
    check("R-rules match paths are exactly the database root, /progress/{uid} and /presence/{uid}",
          matches == ["/databases/{database}/documents", "/progress/{uid}", "/presence/{uid}"], matches)
    check("R-rules no wildcard document grant anywhere", "{document=**}" not in body and "**" not in body)
    check("R-rules no unconditional allow (every grant carries its condition)",
          re.search(r"allow\s+[^:;]+:\s*if\s+true", body) is None and "allow read, write;" not in body)

    print("\nRESULT:", "ALL PASS" if not fails else "FAILURES: " + ", ".join(fails))
    return 1 if fails else 0

sys.exit(main())
