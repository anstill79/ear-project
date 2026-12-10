// Aided benefit shading: fills between the unaided AC line and the aided
// line where aided is better (above on the chart), in the ear's color. The
// shade deepens with the benefit at each frequency and blends linearly to
// the next, so neighboring frequencies fade into each other.
//
// Set plugins.benefitShade to { on, pairs: [{ ac, aided, rgb }] }: dataset
// indexes of an ear's unaided AC and aided lines, and its color as "r,g,b".

const MIN_ALPHA = 0.05; // a few dB of benefit: barely tinted
const MAX_ALPHA = 0.42; // FULL_BENEFIT dB or more
const FULL_BENEFIT = 40;

function alphaFor(benefitDb) {
  if (!(benefitDb > 0)) return 0;
  const t = Math.min(benefitDb, FULL_BENEFIT) / FULL_BENEFIT;
  return MIN_ALPHA + t * (MAX_ALPHA - MIN_ALPHA);
}

// Runs of consecutive slots where both lines have a point
function runs(acMeta, aidedMeta, acData, aidedData) {
  const out = [];
  let run = [];
  const n = Math.min(acMeta.data.length, aidedMeta.data.length);
  for (let i = 0; i < n; i++) {
    const both =
      acData[i] != null && aidedData[i] != null && !acMeta.data[i].skip && !aidedMeta.data[i].skip;
    if (both) run.push(i);
    if (!both || i === n - 1) {
      if (run.length > 1) out.push(run);
      run = [];
    }
  }
  return out;
}

function shadePair(chart, { ac, aided, rgb }) {
  if (!chart.isDatasetVisible(ac) || !chart.isDatasetVisible(aided)) return;
  const acMeta = chart.getDatasetMeta(ac);
  const aidedMeta = chart.getDatasetMeta(aided);
  const acData = chart.data.datasets[ac].data;
  const aidedData = chart.data.datasets[aided].data;
  const { ctx, chartArea } = chart;

  runs(acMeta, aidedMeta, acData, aidedData).forEach((run) => {
    const acPts = run.map((i) => acMeta.data[i]);
    const aidedPts = run.map((i) => aidedMeta.data[i]);
    const x0 = acPts[0].x;
    const x1 = acPts[acPts.length - 1].x;
    if (x1 <= x0) return;

    // Shade by the benefit (unaided minus aided, in dB) at each frequency
    const gradient = ctx.createLinearGradient(x0, 0, x1, 0);
    run.forEach((i, k) => {
      const stop = (acPts[k].x - x0) / (x1 - x0);
      gradient.addColorStop(Math.min(1, Math.max(0, stop)), `rgba(${rgb},${alphaFor(acData[i] - aidedData[i])})`);
    });

    ctx.save();
    // Only where aided is better: the part above the unaided line
    ctx.beginPath();
    acPts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.lineTo(x1, chartArea.top);
    ctx.lineTo(x0, chartArea.top);
    ctx.closePath();
    ctx.clip();

    // The band between the two lines
    ctx.beginPath();
    aidedPts.forEach((p, k) => (k ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    for (let k = acPts.length - 1; k >= 0; k--) ctx.lineTo(acPts[k].x, acPts[k].y);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.restore();
  });
}

export const BenefitShadePlugin = {
  id: "benefitShade",
  // Under the lines and symbols
  beforeDatasetsDraw(chart, args, options) {
    if (!options?.on) return;
    const { ctx, chartArea } = chart;
    ctx.save();
    ctx.beginPath();
    ctx.rect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, chartArea.bottom - chartArea.top);
    ctx.clip();
    (options.pairs ?? []).forEach((pair) => shadePair(chart, pair));
    ctx.restore();
  },
};
