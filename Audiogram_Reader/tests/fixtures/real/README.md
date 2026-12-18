# Real test cases (kept out of git)

This folder holds real audiogram screenshots saved with the reader's **Save as test case** button:
a `case-<time>.png` (the graph area only) and a matching `case-<time>.expected.json` (the corrected values).

**Nothing in this folder except this README is committed.** The ear-project repository is public, and even
a cropped graph is patient health information. `.gitignore` keeps these files on your computer only, so
back them up somewhere private if you want to keep them.

`npm run test:reader` picks up every `.png` here that has a matching `.expected.json`.
