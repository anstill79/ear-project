// Synthetic test cases: hearing patterns x drawing styles. Each pattern is drawn in every style.
// Values: a number = unmasked threshold; a string ending in "m" = masked (e.g. "45m").

const vals = (o) => Object.fromEntries(Object.entries(o).map(([f, v]) => [f, { db: parseInt(v, 10), masked: /m$/.test(String(v)) }]));
const ears = (rAC, lAC, rBC = {}, lBC = {}) => ({ right: { ac: vals(rAC), bc: vals(rBC) }, left: { ac: vals(lAC), bc: vals(lBC) } });

export const patterns = {
  'mild-sloping': ears(
    { 250: 15, 500: 20, 1000: 25, 2000: 40, 4000: 55, 8000: 65 },
    { 250: 10, 500: 15, 1000: 30, 2000: 45, 4000: 60, 8000: 70 }),
  'identical-ears': ears(
    { 250: 20, 500: 20, 1000: 25, 2000: 35, 4000: 50, 8000: 60 },
    { 250: 20, 500: 20, 1000: 25, 2000: 35, 4000: 50, 8000: 60 }),
  'masked-with-bone': ears(
    { 250: '50m', 500: '55m', 1000: 60, 2000: '65m', 4000: 70, 8000: 80 },
    { 250: 10, 500: 10, 1000: 15, 2000: 20, 4000: 25, 8000: 30 },
    { 500: '20m', 1000: '25m', 2000: 30 },
    { 500: 10, 1000: 15 }),
  'with-125-and-mid-octaves': Object.assign(ears(
    { 125: 10, 250: 15, 500: 20, 1000: 25, 2000: 30, 3000: 40, 4000: 50, 6000: 60, 8000: 70 },
    { 125: 20, 250: 20, 500: 25, 1000: 30, 2000: 30, 3000: 35, 4000: 45, 6000: 55, 8000: 65 }), { f0: 125 }),
  'crossing-ears': ears(
    { 250: 30, 500: 40, 1000: 50, 2000: 40, 4000: 30, 8000: 40 },
    { 250: 50, 500: 40, 1000: 30, 2000: 40, 4000: 50, 8000: 40 }),
  'ski-slope': ears(
    { 250: 10, 500: 10, 1000: 20, 2000: 60, 4000: 90, 8000: 110 },
    { 250: 5, 500: 15, 1000: 30, 2000: 70, 4000: 95, 8000: 110 }),
};

export const styles = {
  'color': {},
  'black-ink': { mono: true },
  'large-symbols': { r: 10, lw: 2.5 },
  'blurred': { blur: 0.8 },
  'resized-1.37x': { scale: 1.37 },
  'dashed-left-line': { dashLeft: true },
  'small-450x400': { W: 450, H: 400, r: 5, lw: 1.5 },
};

// One flat list: { name, spec }.
export function syntheticCases() {
  const out = [];
  for (const [p, pat] of Object.entries(patterns)) for (const [s, style] of Object.entries(styles)) {
    out.push({ name: `${p} / ${s}`, spec: { ...pat, ...style } });
  }
  return out;
}
