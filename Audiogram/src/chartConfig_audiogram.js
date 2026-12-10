import {
  audiogramData,
  oldAudiogramData,
  BC_R_M,
  BC_L_M,
  AidedNR_Symbol_R,
  N_STANDARD,
} from "./dataAndImages.js";
import { SpeechDotsPlugin } from "./speechDots.js";
import { MaskingRiskPlugin } from "./maskingAssistant.js";
import { BenefitShadePlugin } from "./benefitShade.js";

// Crosshair for the audiograms: a vertical and a horizontal line through the
// pointer, kept inside the plot area. Set plugins.audiogramCrosshair to
// { color, width, dash? , held? }, or false to turn it off. `held`
// ({ color, width }) styles the lines while the sticky cursor holds a point,
// so a faint crosshair still shows clearly where a click will plot.
//
// Sticky cursor: with a strength set, the crosshair grabs the nearest point a
// click would plot (a frequency slot at a 5 dB step) once the pointer comes
// within `grab` px of it, and holds it until the pointer is `release` px
// away or clearly nearer another point (by SWITCH_MARGIN px), so even the
// strong settings step through every 5 dB. A click plots where the
// crosshair is held. Noah, the strongest,
// reaches far enough that the crosshair is always on a point, except across
// the wide blank slot between 250 and 500.
export const STICKY_STRENGTHS = {
  off: null,
  light: { label: "Light", grab: 4, release: 7 },
  medium: { label: "Medium", grab: 7, release: 11 },
  strong: { label: "Strong", grab: 10, release: 15 },
  noah: { label: "Noah", grab: 16, release: 22 },
};
let sticky = null;
// How much nearer (px) another point must be before the crosshair leaves the
// one it holds: enough to stop it flickering between two points
const SWITCH_MARGIN = 2;
export function setStickyStrength(name) {
  sticky = STICKY_STRENGTHS[name] ?? null;
}

// The nearest plottable point: index 2 only joins 250 and 500, so it isn't one
function nearestPlotPoint(chart, x, y) {
  const { x: xScale, y: yScale } = chart.scales;
  const last = chart.data.labels.length - 1;
  let index = Math.min(last, Math.max(0, Math.round(xScale.getValueForPixel(x))));
  if (index === 2) {
    index = Math.abs(x - xScale.getPixelForValue(1)) <= Math.abs(x - xScale.getPixelForValue(3)) ? 1 : 3;
  }
  const db = Math.min(yScale.max, Math.max(yScale.min, Math.round(yScale.getValueForPixel(y) / 5) * 5));
  return { index, db };
}

function pixelsOf(chart, { index, db }) {
  return { x: chart.scales.x.getPixelForValue(index), y: chart.scales.y.getPixelForValue(db) };
}

// Updates and returns the point the crosshair holds for a pointer at x, y
// ({ index, db }), or null when it isn't holding one
function stickTo(chart, x, y) {
  if (!sticky) return (chart.$crosshairHold = null);
  const distance = (target) => {
    const p = pixelsOf(chart, target);
    return Math.hypot(p.x - x, p.y - y);
  };
  const held = chart.$crosshairHold;
  const nearest = nearestPlotPoint(chart, x, y);
  if (held && held.index < chart.data.labels.length) {
    const heldDistance = distance(held);
    // With a release wider than the 5 dB spacing, holding until `release`
    // would skip steps: move on once another point is clearly nearer
    const nearerElsewhere =
      (nearest.index !== held.index || nearest.db !== held.db) &&
      distance(nearest) + SWITCH_MARGIN < heldDistance;
    if (heldDistance <= sticky.release && !nearerElsewhere) return held;
  }
  return (chart.$crosshairHold = distance(nearest) <= sticky.grab ? nearest : null);
}

// [index, dB] a click on an audiogram plots at: the held point if the
// crosshair is holding one, else the pointer's nearest slot and 5 dB step
export function clickTarget(chart, e) {
  const held = chart.options.plugins.audiogramCrosshair ? stickTo(chart, e.x, e.y) : null;
  if (held) return [held.index, held.db];
  return [chart.scales.x.getValueForPixel(e.x), Math.round(chart.scales.y.getValueForPixel(e.y) / 5) * 5];
}

const AudiogramCrosshair = {
  id: "audiogramCrosshair",
  afterEvent(chart, args) {
    const { event, inChartArea } = args;
    let point = event.type !== "mouseout" && inChartArea ? { x: event.x, y: event.y } : null;
    if (point) {
      const held = stickTo(chart, point.x, point.y);
      if (held) point = pixelsOf(chart, held);
    } else {
      chart.$crosshairHold = null;
    }
    if (point?.x !== chart.$crosshair?.x || point?.y !== chart.$crosshair?.y) {
      chart.$crosshair = point;
      args.changed = true;
    }
  },
  afterDraw(chart, args, options) {
    const point = chart.$crosshair;
    if (!point) return;
    const { ctx, chartArea } = chart;
    const style = (chart.$crosshairHold && options.held) || options;
    ctx.save();
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.setLineDash(style.dash ?? []);
    ctx.beginPath();
    ctx.moveTo(point.x, chartArea.top);
    ctx.lineTo(point.x, chartArea.bottom);
    ctx.moveTo(chartArea.left, point.y);
    ctx.lineTo(chartArea.right, point.y);
    ctx.stroke();
    ctx.restore();
  },
};

// No-response arrows in the usual audiogram style: a short arrow leaving the
// symbol's lower outer corner at 45°, pointing down and away from the chart
// center (right ear down-left, left ear down-right), faded like the NR symbol.
// Datasets marked with nrArrow: { ear, kind, alpha } only supply positions;
// the arrows are drawn here so they stay sharp and sit on the edge of the
// symbol at every point size.

// Stands in for a BC symbol while the faded copy is drawn below.
const BLANK_SYMBOL = document.createElement("canvas");
BLANK_SYMBOL.width = 1;
BLANK_SYMBOL.height = 1;

// BC symbols are hidden at NR points so NoResponseArrows can draw them faded.
function bcSymbol(ear) {
  return (context) =>
    audiogramData[`pointSize_NR_BC_${ear}`][context.dataIndex] > 0
      ? BLANK_SYMBOL
      : audiogramData[`symbols_BC_${ear}`][context.dataIndex];
}

const NR_SHOWN = {
  AC: (ear, i) => audiogramData[`pointSize_NR_${ear}`][i] > 0,
  BC: (ear, i) => audiogramData[`pointSize_NR_BC_${ear}`][i] > 0,
  Aided: (ear, i) => audiogramData[`pointSize_NR_Aided_${ear}`][i] > 0,
};

// The symbol's lower outer corner as an offset from the point (dx outward,
// dy down), plus s, the symbol's half-size, which scales the arrow.
const NR_CORNER = {
  AC(ear, i) {
    const r = audiogramData[`pointSize_NR_${ear}`][i];
    // Chart.js puts the triangle's base corners 30° below the horizontal;
    // circle, X and square all reach their corner on the 45° diagonal.
    return audiogramData[`symbols_${ear}`][i] === "triangle"
      ? { dx: 0.866 * r, dy: 0.5 * r, s: r }
      : { dx: Math.SQRT1_2 * r, dy: Math.SQRT1_2 * r, s: r };
  },
  BC(ear, i) {
    const img = audiogramData[`symbols_BC_${ear}`][i];
    const masked = img === BC_R_M || img === BC_L_M;
    // Measured from the PNGs: the foot of < or > and the bottom corner of [ or ].
    return {
      dx: (masked ? 0.37 : 0.18) * img.width,
      dy: (masked ? 0.38 : 0.36) * img.height,
      s: img.height / 2,
    };
  },
  Aided() {
    // Foot of the "A", measured when it was drawn (see drawAidedSymbol);
    // s scales the arrow with the font as before (font = 1.4 × s)
    const { fontSize, halfWidth, halfHeight } = AidedNR_Symbol_R.aidedGlyph;
    return { dx: 0.9 * halfWidth, dy: halfHeight, s: fontSize / 1.4 };
  },
};

function drawNRArrow(ctx, x, y, dir, { dx, dy, s }) {
  const lineWidth = Math.min(2, Math.max(1.5, s * 0.2));
  const gap = lineWidth * Math.SQRT1_2;
  const shaft = s * 1.3 * Math.SQRT1_2;
  const head = s * 0.55;
  const x0 = x + dir * (dx + gap);
  const y0 = y + dy + gap;
  const x1 = x0 + dir * shaft;
  const y1 = y0 + shaft;

  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  // Barbs run straight up and straight back, 45° either side of the shaft.
  ctx.moveTo(x1, y1 - head);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x1 - dir * head, y1);
  ctx.stroke();
}

const NoResponseArrows = {
  id: "noResponseArrows",
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    chart.data.datasets.forEach((dataset, index) => {
      const nr = dataset.nrArrow;
      if (!nr || !chart.isDatasetVisible(index)) return;
      const { ear, kind, alpha } = nr;
      const color = ear === "R" ? "255, 0, 0" : "0, 0, 255";
      const dir = ear === "R" ? -1 : 1;

      ctx.save();
      ctx.strokeStyle = `rgba(${color}, ${alpha})`;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      chart.getDatasetMeta(index).data.forEach((point, i) => {
        if (point.skip || !NR_SHOWN[kind](ear, i)) return;
        if (kind === "BC") {
          const img = audiogramData[`symbols_BC_${ear}`][i];
          if (img.complete) {
            ctx.globalAlpha = alpha;
            ctx.drawImage(img, point.x - img.width / 2, point.y - img.height / 2, img.width, img.height);
            ctx.globalAlpha = 1;
          }
        }
        drawNRArrow(ctx, point.x, point.y, dir, NR_CORNER[kind](ear, i));
      });
      ctx.restore();
    });
  },
};

export const bigHz = [
  125,
  250,
  "",
  500,
  "",
  1000,
  "",
  2000,
  "",
  4000,
  "",
  8000,
];

// Extended high frequencies, shown to the right of 8000 when turned on (see
// syncEHF in audiogram.js). The slots are narrower then, so every label
// above 500 switches to kHz to keep them clear of each other.
export const hzWithEHF = [125, 250, "", 500, "", "1k", "", "2k", "", "4k", "", "8k", "10k", "12.5k", "16k"];

// The EHF slots are a different test on a third-octave spacing, so the
// threshold line is dashed from 8000 onwards.
const ehfSegment = {
  borderDash: (context) => (context.p0DataIndex >= N_STANDARD - 1 ? [4, 3] : undefined),
};

// Smaller frequency labels while the EHF slots narrow the columns
function ehfTickFont(context) {
  if (context.chart.data.labels.length <= N_STANDARD) return { size: 12 };
  return { size: context.index >= N_STANDARD ? 9 : 11 };
}

// Faint band behind the EHF slots, with a small caption; hidden until shown
function ehfAnnotations() {
  return {
    ehfZone: {
      type: "box",
      xMin: N_STANDARD - 0.5,
      backgroundColor: "rgba(0, 0, 0, 0.04)",
      borderWidth: 0,
      drawTime: "beforeDatasetsDraw",
      display: false,
    },
    ehfLabel: {
      type: "label",
      xValue: N_STANDARD + 1,
      yValue: -10,
      yAdjust: 8,
      content: "EHF",
      color: "rgba(0, 0, 0, 0.4)",
      font: { size: 9, family: "Inter, sans-serif", weight: "500" },
      display: false,
    },
  };
}

export function createOptionsR(prepareMovement) {
  return {
    type: "line",
    plugins: [AudiogramCrosshair, NoResponseArrows, SpeechDotsPlugin, MaskingRiskPlugin, BenefitShadePlugin],
    data: {
      labels: bigHz,
      datasets: [
        {
          label: "AC_R",
          data: audiogramData.thresh_AC_R,
          maskingRisk: { ear: "R" },
          borderWidth: 1,
          pointStyle: audiogramData.symbols_R,
          pointRadius: audiogramData.pointSize_AC_R,
          pointHoverRadius: audiogramData.pointSize_AC_R,
          pointBorderWidth: 2,
          pointBackgroundColor: "rgba(0, 0, 0, 0)",
          lineTension: 0,
          spanGaps: false,
          segment: ehfSegment,
          borderColor: "rgba(255,0,0,0.7)",
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
          fill: {
            above: "rgba(0,0,0,0)",
            below: "rgba(0,0,0,0.1)",
            target: {
              value: 25,
            },
          },
        },
        {
          label: "BC_R",
          data: audiogramData.thresh_BC_R,
          borderWidth: 0,
          pointStyle: bcSymbol("R"),
          pointBackgroundColor: "rgba(0, 0, 0, 0)",
          pointRadius: [10, 10, 0, 10, 10, 10, 10, 10, 10, 10, 10, 10, 0, 0, 0],
          lineTension: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "AC NR arrow",
          data: audiogramData.thresh_NR_R,
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          nrArrow: { ear: "R", kind: "AC", alpha: 0.3 },
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "AC NR thresh",
          data: audiogramData.thresh_NR_R,
          pointRadius: audiogramData.pointSize_NR_R,
          pointStyle: audiogramData.symbols_R,
          borderWidth: 0,
          pointBorderWidth: 2,
          pointBackgroundColor: "rgba(0, 0, 0, 0)",
          borderColor: "rgba(255,0,0,0.3)",
          spanGaps: false,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "BC NR arrow",
          data: audiogramData.thresh_BC_R,
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          nrArrow: { ear: "R", kind: "BC", alpha: 0.3 },
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "ghost",
          data: audiogramData.thresh_AC_L,
          pointRadius: audiogramData.pointSize_AC_L,
          borderColor: "rgba(0,0,255,0.1)",
          pointStyle: audiogramData.symbols_L,
          spanGaps: true,
          pointHoverRadius: 0,
          borderWidth: 2,
          borderDash: [5, 5],
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "old",
          data: oldAudiogramData.thresh_AC_R,
          pointRadius: oldAudiogramData.pointSize_AC_R,
          borderColor: "rgba(255,0,0,0.1)",
          pointStyle: "circle",
          spanGaps: true,
          pointHoverRadius: 0,
          borderWidth: 2,
          borderDash: [5, 5],
        },
        {
          label: "Aided_R",
          data: audiogramData.thresh_Aided_R,
          borderWidth: 1,
          pointStyle: audiogramData.symbols_Aided_R,
          pointRadius: audiogramData.pointSize_Aided_R,
          pointHoverRadius: audiogramData.pointSize_Aided_R,
          pointBorderWidth: 0,
          lineTension: 0,
          spanGaps: false,
          segment: ehfSegment,
          borderColor: "rgba(255,0,0,0.7)",
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "Aided NR arrow",
          data: audiogramData.thresh_NR_Aided_R,
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          nrArrow: { ear: "R", kind: "Aided", alpha: 0.35 },
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "Aided NR symbol",
          data: audiogramData.thresh_NR_Aided_R,
          pointRadius: audiogramData.pointSize_NR_Aided_R,
          pointStyle: audiogramData.symbols_NR_Aided_R,
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
      ],
    },
    options: {
      layout: {
        padding: 0,
      },

      transitions: {
        show: {
          animations: {
            x: {
              from: 300,
            },
            y: {
              from: -100,
            },
          },
        },
        hide: {
          animations: {
            x: {
              to: 60,
            },
            y: {
              to: 1000,
            },
          },
        },
      },
      elements: {
        point: {
          hitRadius: 3,
          hoverRadius: 15,
        },
      },

      // Points and lines move straight to their new place
      animation: {
        duration: 0,
      },
      interaction: {
        mode: "index",
      },
      responsive: false,
      // The width changes when the EHF slots show; the height stays put
      maintainAspectRatio: false,
      plugins: {
        autocolors: false,
        annotation: {
          clip: false,
          annotations: {
            normAdult: {
              type: "box",
              yMin: 0,
              yMax: 25,
              xMin: 1,
              xMax: N_STANDARD - 1,
              backgroundColor: "rgba(230, 255, 110, 0.1)",
              borderColor: "gray",
              borderWidth: 0,
              drawTime: "beforeDatasetsDraw",
            },
            // Normal Line: the normal cutoff, across the same frequencies as
            // the norm shading (Controls: Normal line, Normal cutoff)
            normLine: {
              type: "line",
              yMin: 25,
              yMax: 25,
              xMin: 1,
              xMax: N_STANDARD - 1,
              borderColor: "rgba(0, 0, 0, 0.45)",
              borderWidth: 1.5,
              borderDash: [6, 4],
              drawTime: "beforeDatasetsDraw",
              display: false,
            },
            labelPTA: {
              type: "label",
              yValue: 0,
              xValue: 11,
              xAdjust: 12,
              content: "",
              color: "rgba(255,0,0,0.9)",
              font: { size: 10, family: "Inter, sans-serif", weight: "600" },
              display: false,
            },
            // Aided PTA: beside the PTA label, lighter and a size smaller so
            // "Aided" fits the room right of the plot; hidden while the two
            // would overlap (annotatePTA)
            labelPTA_Aided: {
              type: "label",
              yValue: 0,
              xValue: 11,
              xAdjust: 12,
              content: "",
              color: "rgba(255,0,0,0.6)",
              font: { size: 9, family: "Inter, sans-serif", weight: "500" },
              display: false,
            },
            ...ehfAnnotations(),
          },
        },
        legend: {
          display: false,
          labels: {
            padding: 0,
            boxWidth: 5,
          },
        },
        tooltip: {
          enabled: false,
        },
        title: {
          display: true,
          align: "center",
          text: "Right",
          color: "rgba(255,0,0,0.8)",
          font: { size: 16, family: "Inter, sans-serif", weight: "500" },
          padding: { top: 6, bottom: 4 },
        },
        // The library crosshair is vertical only; audiograms use their own
        crosshair: false,
        audiogramCrosshair: { color: "red", width: 1.5 },
        // Aided benefit shading (see benefitShade.js), off until Shade Benefit
        benefitShade: { on: false, pairs: [{ ac: 0, aided: 7, rgb: "255,0,0" }] },
        // Count-the-dots overlay, off until turned on in Controls
        speechDots: false,
      },
      scales: {
        y: {
          grid: {
            drawTicks: false,
            color: "grey",
            lineWidth: 0.5,
          },
          min: -10,
          max: 120,
          ticks: {
            stepSize: 10,
            padding: 20,
            color: "red",
            font: {
              size: 12,
            },
          },
          reverse: true,
          beginAtZero: false,
        },
        x: {
          grid: {
            display: true,
            drawTicks: false,
            lineWidth: [0, 0.5, 0, 0.5, 0.2, 0.5, 0.2, 0.5, 0.2, 0.5, 0.2, 0.5, 0.2, 0.2, 0.5],
            color: "grey",
          },
          ticks: {
            //space between Hz and border
            padding: 10,
            color: "red",
            maxRotation: 0,
            autoSkip: false,
            font: ehfTickFont,
          },
        },
      },
      onClick: function (e) {
        prepareMovement(...clickTarget(this, e), "R");
      },
    },
  };
}

// Both ears on one chart. It reuses the split charts' dataset objects (right
// ear first, then left) so any change to a dataset shows on both views.
// getEar says which ear a click plots.
export function createOptionsOverlay(prepareMovement, getEar, optionsR, optionsL) {
  const config = createOptionsR(prepareMovement);
  const { options } = config;
  config.data.datasets = [...optionsR.data.datasets, ...optionsL.data.datasets];

  options.plugins.title.display = false;
  options.scales.y.ticks.color = "rgba(0,0,0,0.7)";
  options.scales.x.ticks.color = "rgba(0,0,0,0.7)";

  const { normAdult, normLine, labelPTA, labelPTA_Aided, ehfZone, ehfLabel } =
    options.plugins.annotation.annotations;
  options.plugins.annotation.annotations = {
    normAdult,
    normLine,
    ehfZone,
    ehfLabel,
    labelPTA_R: labelPTA,
    labelPTA_L: { ...labelPTA, color: "rgba(0,0,255,0.9)" },
    labelPTA_Aided_R: labelPTA_Aided,
    labelPTA_Aided_L: { ...labelPTA_Aided, color: "rgba(0,0,255,0.6)" },
  };

  options.onClick = function (e) {
    prepareMovement(...clickTarget(this, e), getEar());
  };
  return config;
}

export function createOptionsL(prepareMovement) {
  return {
    type: "line",
    plugins: [AudiogramCrosshair, NoResponseArrows, SpeechDotsPlugin, MaskingRiskPlugin, BenefitShadePlugin],
    data: {
      labels: bigHz,
      datasets: [
        {
          label: "AC_L",
          data: audiogramData.thresh_AC_L,
          maskingRisk: { ear: "L" },
          borderWidth: 1,
          pointStyle: audiogramData.symbols_L,
          pointRadius: audiogramData.pointSize_AC_L,
          pointHoverRadius: audiogramData.pointSize_AC_L,
          pointBorderWidth: 2,
          pointBackgroundColor: "rgba(0, 0, 0, 0)",
          lineTension: 0,
          spanGaps: false,
          segment: ehfSegment,
          borderColor: "rgba(0,0,255,0.7)",
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
          fill: {
            above: "rgba(0,0,0,0)",
            below: "rgba(0,0,0,0.1)",
            target: {
              value: 25,
            },
          },
        },
        {
          label: "BC_L",
          data: audiogramData.thresh_BC_L,
          borderWidth: 0,
          pointStyle: bcSymbol("L"),
          pointBackgroundColor: "rgba(0, 0, 0, 0)",
          pointRadius: [10, 10, 0, 10, 10, 10, 10, 10, 10, 10, 10, 10, 0, 0, 0],
          lineTension: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "AC NR arrow",
          data: audiogramData.thresh_NR_L,
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          nrArrow: { ear: "L", kind: "AC", alpha: 0.3 },
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "AC NR thresh",
          data: audiogramData.thresh_NR_L,
          pointRadius: audiogramData.pointSize_NR_L,
          pointStyle: audiogramData.symbols_L,
          borderWidth: 0,
          pointBorderWidth: 2,
          pointBackgroundColor: "rgba(0, 0, 0, 0)",
          borderColor: "rgba(0,0,255,0.3)",
          spanGaps: false,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "BC NR arrow",
          data: audiogramData.thresh_BC_L,
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          nrArrow: { ear: "L", kind: "BC", alpha: 0.3 },
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "ghost",
          data: audiogramData.thresh_AC_R,
          pointRadius: audiogramData.pointSize_AC_R,
          borderColor: "rgba(255,0,0,0.1)",
          pointBackgroundColor: "rgba(0, 0, 0, 0)",
          pointStyle: audiogramData.symbols_R,
          spanGaps: true,
          pointHoverRadius: 0,
          borderWidth: 2,
          borderDash: [5, 5],
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "old",
          data: oldAudiogramData.thresh_AC_L,
          pointRadius: oldAudiogramData.pointSize_AC_L,
          borderColor: "rgba(0,0,255,0.1)",
          pointStyle: "circle",
          spanGaps: true,
          pointHoverRadius: 0,
          borderWidth: 2,
          borderDash: [5, 5],
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "Aided_L",
          data: audiogramData.thresh_Aided_L,
          borderWidth: 1,
          pointStyle: audiogramData.symbols_Aided_L,
          pointRadius: audiogramData.pointSize_Aided_L,
          pointHoverRadius: audiogramData.pointSize_Aided_L,
          pointBorderWidth: 0,
          lineTension: 0,
          spanGaps: false,
          segment: ehfSegment,
          borderColor: "rgba(0,0,255,0.7)",
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "Aided NR arrow",
          data: audiogramData.thresh_NR_Aided_L,
          pointRadius: 0,
          pointHoverRadius: 0,
          pointHitRadius: 0,
          nrArrow: { ear: "L", kind: "Aided", alpha: 0.35 },
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
        {
          label: "Aided NR symbol",
          data: audiogramData.thresh_NR_Aided_L,
          pointRadius: audiogramData.pointSize_NR_Aided_L,
          pointStyle: audiogramData.symbols_NR_Aided_L,
          borderWidth: 0,
          clip: {
            left: false,
            top: false,
            right: false,
            bottom: false,
          },
        },
      ],
    },
    options: {
      transitions: {
        show: {
          animations: {
            x: {
              from: 300,
            },
            y: {
              from: -100,
            },
          },
        },
        hide: {
          animations: {
            x: {
              to: 60,
            },
            y: {
              to: 1000,
            },
          },
        },
      },
      elements: {
        point: {
          hitRadius: 15,
          hoverRadius: 15,
        },
      },

      // Points and lines move straight to their new place
      animation: {
        duration: 0,
      },
      interaction: {
        mode: "index",
      },
      responsive: false,
      // The width changes when the EHF slots show; the height stays put
      maintainAspectRatio: false,
      plugins: {
        annotation: {
          clip: false,
          annotations: {
            normAdult: {
              type: "box",
              yMin: 0,
              yMax: 25,
              xMin: 1,
              xMax: N_STANDARD - 1,
              backgroundColor: "rgba(230, 255, 110, 0.1)",
              borderColor: "gray",
              borderWidth: 0,
              drawTime: "beforeDatasetsDraw",
            },
            // Normal Line: the normal cutoff, across the same frequencies as
            // the norm shading (Controls: Normal line, Normal cutoff)
            normLine: {
              type: "line",
              yMin: 25,
              yMax: 25,
              xMin: 1,
              xMax: N_STANDARD - 1,
              borderColor: "rgba(0, 0, 0, 0.45)",
              borderWidth: 1.5,
              borderDash: [6, 4],
              drawTime: "beforeDatasetsDraw",
              display: false,
            },
            labelPTA: {
              type: "label",
              yValue: 0,
              xValue: 11,
              xAdjust: 12,
              content: "",
              color: "rgba(0,0,255,0.9)",
              font: { size: 10, family: "Inter, sans-serif", weight: "600" },
              display: false,
            },
            // Aided PTA: beside the PTA label, lighter and a size smaller so
            // "Aided" fits the room right of the plot; hidden while the two
            // would overlap (annotatePTA)
            labelPTA_Aided: {
              type: "label",
              yValue: 0,
              xValue: 11,
              xAdjust: 12,
              content: "",
              color: "rgba(0,0,255,0.6)",
              font: { size: 9, family: "Inter, sans-serif", weight: "500" },
              display: false,
            },
            ...ehfAnnotations(),
          },
        },
        legend: {
          display: false,
          labels: {
            padding: 0,
            boxWidth: 5,
          },
        },
        tooltip: {
          enabled: false,
        },
        title: {
          display: true,
          align: "center",
          text: "Left",
          color: "rgba(0,0,255,0.8)",
          font: { size: 16, family: "Inter, sans-serif", weight: "500" },
          padding: { top: 6, bottom: 4 },
        },
        // The library crosshair is vertical only; audiograms use their own
        crosshair: false,
        audiogramCrosshair: { color: "blue", width: 1.5 },
        // Aided benefit shading (see benefitShade.js), off until Shade Benefit
        benefitShade: { on: false, pairs: [{ ac: 0, aided: 7, rgb: "0,0,255" }] },
        // Count-the-dots overlay, off until turned on in Controls
        speechDots: false,
      },
      scales: {
        y: {
          grid: {
            drawTicks: false,
            color: "grey",
            lineWidth: 0.5,
          },
          min: -10,
          max: 120,
          ticks: {
            stepSize: 10,
            padding: 20,
            color: "blue",
            font: {
              size: 12,
            },
          },
          reverse: true,
          beginAtZero: false,
        },
        x: {
          grid: {
            display: true,
            drawTicks: false,
            lineWidth: [0, 0.5, 0, 0.5, 0.2, 0.5, 0.2, 0.5, 0.2, 0.5, 0.2, 0.5, 0.2, 0.2, 0.5],
            color: "grey",
          },
          ticks: {
            //space between Hz and border
            padding: 10,
            color: "blue",
            maxRotation: 0,
            autoSkip: false,
            font: ehfTickFont,
          },
        },
      },
      onClick: function (e) {
        prepareMovement(...clickTarget(this, e), "L");
      },
    },
  };
}
