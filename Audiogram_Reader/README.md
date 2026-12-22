# Audiogram Reader

Turns a screenshot of an audiogram into a table of thresholds (air and bone conduction, both ears, masked or not).
Everything runs in the browser; the image never leaves the computer.

**Use it:** open `index.html`, paste a screenshot (Ctrl+V) or drop an image file, check the table, fix any cell, copy.

The finished tool is the single file `index.html`. Everything else exists only to make it better.

## Test page: checking real audiograms (no npm needed)

Open `tests.html` in a browser. It is one self-contained file and blocks all network access, so nothing you
paste can leave the computer.

1. Paste a screenshot (Ctrl+V), or open or drop image files. Each becomes a case.
2. The table starts with the reader's values. Fix any that are wrong; grey under each cell is what the reader
   found, red means it disagrees with you. The pictures show expected (left) and found (right).
3. Tick **I've checked every value in the table**.
4. **Copy for Claude** copies the checked cases: correct values, the reader's errors, a style summary and
   diagnostics. No images and no file names; it does contain threshold values. Paste it into the conversation.
5. Optional: **Download checked cases** saves each as a graph-area crop (no header) plus its values. Keep them
   private. Opening the `.png` and `.expected.json` together later re-checks them against a newer reader.

`tests.html` is generated: edit `tests/test-page.template.html`, not `tests.html`. `npm run test:reader`
rebuilds it from the reader's core (between `CORE:START` and `CORE:END` in `index.html`) and `tests/synth.js`.

## How the reader works

`index.html` holds the extractor core (the `AG` object) and the page around it. The core runs in five stages:

1. **Ink**: label each pixel as background, black/gray, red, blue or other.
2. **Grid**: find the gridlines; work out pixels per dB and per octave. (No text reading: the top of the dB scale
   is assumed to be −10 and the first frequency is guessed. Both can be set under *Settings for this image*.)
3. **Trace**: find candidate marks at each frequency, then pick the best path for each ear along its drawn line.
4. **Symbols**: decide O / triangle / X / square at each point (gives ear and masking), and `<` vs `[` for bone.
5. **Assemble**: build the result, the diagnostics and the overlay drawing.

Keep the core free of page (DOM) code, so the tests can call `AG.extract` directly.

## Development loop (Claude's side, needs npm)

One-time setup on a new computer (from the ear-project folder):

```bash
npm install
```

```bash
npx playwright install chromium
```

Then, after every change to `index.html`:

```bash
npm run test:reader
```

This draws every synthetic case (6 hearing patterns × 7 drawing styles), adds any real cases in
`tests/fixtures/real/`, runs the reader on each, and prints the score next to the saved baseline.
For each imperfect case it writes to `tests/out/`:

- `<case>.png`: **EXPECTED** on the left, **READER FOUND** on the right, with each mistake circled in orange.
- `<case>.diag.json`: the reader's diagnostics for that case.

When asking Claude to fix something, point it at those images: it can look at them directly.

Options: `--only <text>` runs matching cases only, `--all-images` writes images for passing cases too,
`--save-baseline` accepts the current scores. Save a new baseline only after a change that made things better;
the run exits with an error if any case got worse than its baseline.

## Adding real test cases

1. Paste a real audiogram into the page and correct every wrong cell in the table.
2. Click **Save as test case**. Two files download: a crop of just the graph and an `.expected.json`.
3. Move both into `tests/fixtures/real/`.

That folder is **kept out of git** because this repository is public (see its README).
Aim for 20+ real cases from the sources you actually use; they matter more than the synthetic ones.

## Sharing real-case results with Claude (without the images)

Whenever real cases exist, `npm run test:reader` also writes `tests/out/share-with-claude.md`. Paste or attach that
file. It holds **no images**, but it does contain the threshold values (expected and found).

For each real case it has:

- **Errors**: which values were missed, wrong, or extra.
- **Style summary**: how the image looks, measured from the pixels: size, ink colours, grid spacing and line
  thickness, symbol size, line thickness, and whether each ear's line is dashed.
- **`synthStyle`**: the same thing as drawing options. Added to `styles` in `tests/cases.mjs`, it makes the generator
  draw look-alikes in that style, so a real failure can be reproduced and fixed without the real image.
  The look-alike is close, not exact: in testing it reproduced most, but not all, of the original's mistakes.
- **Diagnostics** (collapsed): the reader's internal numbers for that case.

The routine: paste the share file → Claude adds a matching synthetic style and fixes against it → you re-run
the tests locally to confirm your real cases improved.

Don't share the report images in `tests/out/`: they show the audiogram.

## Known weaknesses (starting point, Dec 2026)

Baseline: 484 of 581 synthetic values correct (83%); started at 298 (51%).

- Small images fail badly: axis label text is taken for a missing top gridline, which shifts every value by 10 dB.
- A bone mark at the same level as its ear's air mark touches it and gets erased with it (missed).
- In black ink, frequency labels above the plot become (unused) mark candidates at the top of the scale.
- No confidence per value: the page shows a doubtful value just like a sure one.
- Not handled yet: no-response arrows, soundfield/aided symbols, photos of paper (tilted or unevenly lit).

Fixed:

- v0.3.0: black-ink charts (55% → 98%). Two symbols 5 dB apart merged into one mark between them. The search box
  is now fitted to the measured symbol size, and symbols are also found as separate ink shapes along each frequency
  line. Gridline pixels are put back where a stroke crosses the line. Also fixed on the way: a too-large centre test
  read small or blurred triangles as X; two peaks rounding to the same dB kept the first rather than the stronger;
  the other ear's ink was scored with this ear's stroke width, so hidden symbols were missed when the two inks
  differed in thickness.
- v0.2.0: points at the ends of a line (first and last frequency) were missed, then reported as made-up bone values.
  End marks now pass a lower bar (they only have a line on one side), but only as the first or last point of a path.
  The bone search now reaches past the left and right plot edges.
