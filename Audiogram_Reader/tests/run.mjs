// Scores the reader on every test case and compares with the saved baseline.
//
//   npm run test:reader                    run everything
//   npm run test:reader -- --only ski      only cases whose name contains "ski"
//   npm run test:reader -- --save-baseline accept the current scores as the new baseline
//   npm run test:reader -- --all-images    write a report image for every case, not just failing ones
//
// Report images (expected | reader found, mistakes circled in orange) go to tests/out/.
// When real cases exist, tests/out/share-with-claude.md collects their errors, style summaries and
// diagnostics with no images, ready to paste into a conversation.
// Exit code 1 when any case scores lower than its baseline.

import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { syntheticCases } from './cases.mjs';
import { buildTestPage } from './build-test-page.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const page_ = path.join(here, '..', 'index.html');
const outDir = path.join(here, 'out');
const realDir = path.join(here, 'fixtures', 'real');
const baselineFile = path.join(here, 'baseline.json');

const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const saveBaseline = args.includes('--save-baseline');
const allImages = args.includes('--all-images');

const slug = (s) => s.replace(/[^a-z0-9.]+/gi, '_').replace(/^_|_$/g, '');

function realCases() {
  if (!fs.existsSync(realDir)) return [];
  return fs.readdirSync(realDir).filter((f) => f.endsWith('.png')).sort().flatMap((f) => {
    const exp = path.join(realDir, f.replace(/\.png$/, '.expected.json'));
    if (!fs.existsSync(exp)) { console.warn(`skipping ${f}: no ${path.basename(exp)}`); return []; }
    return [{ name: `real / ${f.replace(/\.png$/, '')}`, png: path.join(realDir, f), expected: JSON.parse(fs.readFileSync(exp, 'utf8')) }];
  });
}

// Keep the single-file test page in step with the reader.
if (buildTestPage().changed) console.log('Rebuilt tests.html from the reader.');

const cases = [...syntheticCases(), ...realCases()].filter((c) => !only || c.name.includes(only));
if (!cases.length) { console.log('No cases match.'); process.exit(0); }

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const baseline = fs.existsSync(baselineFile) ? JSON.parse(fs.readFileSync(baselineFile, 'utf8')) : {};

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
await page.goto(pathToFileURL(page_).href);
await page.addScriptTag({ path: path.join(here, 'synth.js') });

const results = {};
const share = [];
const lines = [];
let regressed = 0, improved = 0;
for (const c of cases) {
  const res = c.png
    ? await page.evaluate(([u, e]) => T.runImage(u, e), [`data:image/png;base64,${fs.readFileSync(c.png).toString('base64')}`, c.expected])
    : await page.evaluate((s) => T.runSynthetic(s), c.spec);
  const s = res.summary;
  results[c.name] = { ok: s.ok, expected: s.expected, off5: s.off5, wrong: s.wrong, missing: s.missing, extra: s.extra, maskflag: s.maskflag };
  const prev = baseline[c.name];
  // A case is better when it gets more right, or the same number right with fewer extra values.
  const delta = prev ? (s.ok - prev.ok) || (prev.extra - s.extra) : 0;
  if (delta < 0) regressed++; if (delta > 0) improved++;
  const tag = !prev ? ' NEW' : delta < 0 ? ` WORSE (was ${prev.ok})` : delta > 0 ? ` BETTER (was ${prev.ok})` : '';
  const perfect = s.ok === s.expected && !s.extra;
  lines.push({ name: c.name, text: `${perfect ? '  ' : '✗ '}${c.name.padEnd(44)} ${String(s.ok).padStart(2)}/${String(s.expected).padEnd(2)} ${res.ok ? '' : 'GRID NOT FOUND '}${tag}`, errors: res.errors, warnings: res.warnings });
  if (c.png) share.push({ name: c.name, perfect, score: `${s.ok}/${s.expected}`, extra: s.extra, errors: res.errors, style: res.style, diag: res.diag, settings: c.expected.settings || {} });
  if (allImages || !perfect) fs.writeFileSync(path.join(outDir, `${slug(c.name)}.png`), Buffer.from(res.png.split(',')[1], 'base64'));
  if (!perfect) fs.writeFileSync(path.join(outDir, `${slug(c.name)}.diag.json`), JSON.stringify({ errors: res.errors, diag: res.diag }, null, 1));
}
const version = await page.evaluate(() => AG.VERSION);
await browser.close();

for (const l of lines) {
  console.log(l.text);
  for (const w of l.warnings) console.log(`      warning: ${w}`);
  for (const e of l.errors) console.log(`      ${e}`);
}

const tot = (r) => Object.values(r).reduce((a, x) => ({ ok: a.ok + x.ok, expected: a.expected + x.expected }), { ok: 0, expected: 0 });
const T = tot(results);
const groups = {};
for (const [n, r] of Object.entries(results)) {
  const [first, second] = n.split(' / ');
  for (const g of first === 'real' ? ['real'] : [first, 'style: ' + second]) (groups[g] ||= {})[n] = r;
}
console.log('\nBy pattern and style:');
for (const [g, r] of Object.entries(groups).sort()) { const t = tot(r); console.log(`  ${g.padEnd(36)} ${String(Math.round((100 * t.ok) / t.expected)).padStart(3)}%  (${t.ok}/${t.expected})`); }
console.log(`\nTOTAL ${T.ok}/${T.expected} values correct (${Math.round((100 * T.ok) / T.expected)}%)` +
  (Object.keys(baseline).length ? ` · ${improved} case(s) better, ${regressed} worse than baseline` : ' · no baseline yet'));
console.log(`Report images for imperfect cases: ${path.relative(process.cwd(), outDir)}/`);

if (share.length) {
  const file = path.join(outDir, 'share-with-claude.md');
  fs.writeFileSync(file, shareFile(share, version));
  console.log(`Share file (no images; does contain threshold values): ${path.relative(process.cwd(), file)}`);
}

if (saveBaseline) {
  // Keep baseline entries for cases that were filtered out of this run.
  const merged = { ...baseline, ...results };
  const sorted = Object.fromEntries(Object.keys(merged).sort().map((k) => [k, merged[k]]));
  fs.writeFileSync(baselineFile, JSON.stringify(sorted, null, 1) + '\n');
  console.log(`Baseline saved (${Object.keys(results).length} case(s) updated).`);
} else if (regressed) {
  process.exitCode = 1;
}

// Markdown summary of the real cases for pasting into a conversation. No pixels: errors, style and diagnostics only.
function shareFile(cases, version) {
  const bad = cases.filter((c) => !c.perfect);
  const st = (c) => c.style || {};
  const md = [
    '# Audiogram Reader: real-case results',
    '',
    'No images are included. This file does contain threshold values (expected and found) for each case.',
    `Reader v${version} · ${cases.length} real case(s), ${bad.length} with errors · ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    '',
    '## Overview',
    '',
    '| Case | Correct | Extra | Image | Ink | Symbol px (R/L) | px per 10 dB | Grid warnings |',
    '|---|---|---|---|---|---|---|---|',
    ...cases.map((c) => {
      const s = st(c), e = s.ears || {};
      return `| ${c.name.replace('real / ', '')} | ${c.score} | ${c.extra} | ${s.image ? s.image.width + '×' + s.image.height : ''} | ${s.ink ? s.ink.mode : ''} | ${e.right ? `${e.right.symbolSizePx}/${e.left.symbolSizePx}` : ''} | ${s.grid ? s.grid.pxPer10dB : 'grid not found'} | ${s.grid ? s.grid.warnings.join('; ') : ''} |`;
    }),
    '',
  ];
  for (const c of bad) {
    md.push(`## ${c.name.replace('real / ', '')}: ${c.score} correct, ${c.extra} extra`, '');
    if (Object.keys(c.settings).length) md.push(`Settings used: \`${JSON.stringify(c.settings)}\``, '');
    md.push('Errors:', '', ...c.errors.map((e) => `- ${e}`), '');
    md.push('Style summary (`synthStyle` draws a look-alike in tests/cases.mjs):', '', '```json', JSON.stringify(c.style, null, 1), '```', '');
    md.push('<details><summary>Reader diagnostics</summary>', '', '```json', JSON.stringify(c.diag, null, 1), '```', '', '</details>', '');
  }
  return md.join('\n');
}
