# Search by meaning: rebuilding the index (SPEC 7.14)

Everything the app reads for Search by meaning is in `meaning/`, made by these
scripts. Rebuild whenever the reader text changes (new Banis, a new source),
then commit `meaning/` with the change.

## Inputs

1. The Checker repo's slim reader files: a checkout of
   `KaramOfficial/gurbani-checker` (only `reader/` is needed).
2. The Shabad OS database (English translations): `build/database.sqlite`
   from the npm package `@shabados/database` (4.8.7 used for the first build):
   `npm pack @shabados/database && tar xzf shabados-database-*.tgz`.
3. The sentence model, BAAI **bge-small-en-v1.5** (MIT licence), as the fp32
   ONNX export `Xenova/bge-small-en-v1.5`: `onnx/model.onnx` and `tokenizer.json`.
4. Python 3 with `numpy onnx onnxruntime tokenizers`.

## Steps

```sh
python3 -I tools/meaning/align.py <checker>/reader <database.sqlite> /tmp/lines.json
python3 -I tools/meaning/build.py /tmp/lines.json <database.sqlite> <model.onnx> <tokenizer.json> meaning --cache /tmp/meaning-cache
python3 -I tools/meaning/evaluate.py meaning <model.onnx> <tokenizer.json>
```

`align.py` matches every line the app shows (each Ang, each Bani in
`reader/bani/`) to its Shabad OS line by consonant skeleton and prints how
many matched (first build: 60,608 of 60,610 Ang lines, the two left are
headings; all 4,488 Bani lines). `build.py` (about 8 minutes on 4 cores the
first time; `--cache` keeps the vectors, so a rebuild only embeds new text)
writes the model, the vectors and the pankti files, and removes the old
ones. `evaluate.py` prints hit rates for the queries in `queries.py`; give it
queries on the command line to see their top 10.

## What is in the index

- One entry per pankti (Shabad OS line). An SGGS line inside a Bani
  (Japji, Sukhmani…) is one entry with its Ang and its Bani places; Dasam
  Bani lines (Jaap, Tav Prasad Savaiye, Chaupai, Rehras) are their own.
  Headings and short invocations are left out.
- Its meaning vector: the bge vector of Sant Singh Khalsa's translation plus
  Manmohan Singh's, averaged (Dasam: Kohli's alone, scored +0.03 to make up
  for having one translation), projected to 192 numbers (PCA) and stored as
  int8. Measured on the test queries this keeps the full model's hit rate.
- The English shown with a result is one translation: Sant Singh Khalsa
  (SGGS) or Kohli (Dasam). Manmohan Singh's only helps the search.

## Licences

The Shabad OS database package is GPL-3.0; Shabad OS publishes Gurbani as
public domain. The English translations are modern works (Dr. Sant Singh
Khalsa; Bhai Manmohan Singh, published by the SGPC; Dr. Surinder Singh Kohli)
redistributed freely by Shabad OS and most Gurbani apps. Fine for this
personal reader; check before any wider or commercial distribution.
