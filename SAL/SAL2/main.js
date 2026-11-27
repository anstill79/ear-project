const ctx = document.getElementById("salChart").getContext("2d");

// todo: put help modal text
// todo: add module to add custom norms
// todo: send this to J Hall and get feedback and see if adding the ability to enter unmasked BC would be helpful and how it should be handled.

// Clinical Visual Parameters
const BC_OFFSET = 12;
const AC_OFFSET = 20;
const PATH_OFFSET = 35;
// Fixed axis box sizes so CSS can compute the plot area exactly
const AXIS_W = 40; // y-axis labels
const AXIS_H = 34; // x-axis labels
const PAD_RIGHT = 18;
let hoveredData = null;
let showUnmaskedToBCLink = true;
// Latest calculated results by ear and frequency, read by embed-sal.js
let salResults = { r: {}, l: {} };

const salPlugin = {
  id: "salPlugin",
  afterDatasetsDraw(chart) {
    const {
      ctx,
      scales: { x, y },
    } = chart;
    ctx.save();
    ctx.lineWidth = 2;

    // On narrow charts, pull the symbols in toward their frequency line so
    // one frequency's left-ear marks don't run into the next one's right-ear marks
    const octavePx = x.getPixelForValue("1kHz") - x.getPixelForValue("500Hz");
    const k = Math.min(1, octavePx / 90);
    const bcOffset = BC_OFFSET * k;
    const acOffset = AC_OFFSET * k;
    const pathOffset = PATH_OFFSET * k;

    chart.data.datasets.forEach((dataset) => {
      const isRight = dataset.label.includes("Right");
      const sign = isRight ? -1 : 1;

      dataset.data.forEach((point) => {
        const xCenter = x.getPixelForValue(point.x);
        const yPos = y.getPixelForValue(point.y);
        ctx.strokeStyle = dataset.borderColor;

        if (dataset.isAC) {
          const xSym = xCenter + acOffset * sign;
          const xPath = xCenter + pathOffset * sign;

          ctx.beginPath();
          if (isRight) {
            ctx.arc(xSym, yPos, 5, 0, Math.PI * 2);
          } else {
            const s = 6;
            ctx.moveTo(xSym - s, yPos - s);
            ctx.lineTo(xSym + s, yPos + s);
            ctx.moveTo(xSym + s, yPos - s);
            ctx.lineTo(xSym - s, yPos + s);
          }
          ctx.stroke();

          if (point.pairedY !== null) {
            const yPaired = y.getPixelForValue(point.pairedY);
            const radius = 8; // Adjust this value to make the curve sharper or smoother

            ctx.beginPath();
            ctx.moveTo(xSym, yPos);

            // First corner: Curve from horizontal to vertical
            ctx.arcTo(xPath, yPos, xPath, yPaired, radius);

            // Second corner: Curve from vertical back to horizontal
            ctx.arcTo(xPath, yPaired, xSym, yPaired, radius);

            // Final line to the destination symbol
            ctx.lineTo(xSym, yPaired);

            ctx.stroke();
          }

          if (showUnmaskedToBCLink && point.pairedBCY != null && !isNaN(point.pairedBCY)) {
            const xBC = xCenter + bcOffset * sign;
            const yBC = y.getPixelForValue(point.pairedBCY);

            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.globalAlpha = 0.55;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(xSym, yPos);
            ctx.lineTo(xBC, yBC);
            ctx.stroke();
            ctx.restore();
          }
        }

        if (dataset.isBC) {
          const xBC = xCenter + bcOffset * sign;
          const s = 8;
          const w = s * k; // bracket arm length
          ctx.beginPath();
          if (isRight) {
            ctx.moveTo(xBC + w, yPos - s);
            ctx.lineTo(xBC, yPos - s);
            ctx.lineTo(xBC, yPos + s);
            ctx.lineTo(xBC + w, yPos + s);
          } else {
            ctx.moveTo(xBC - w, yPos - s);
            ctx.lineTo(xBC, yPos - s);
            ctx.lineTo(xBC, yPos + s);
            ctx.lineTo(xBC - w, yPos + s);
          }
          ctx.stroke();
        }
      });
    });
    ctx.restore();
  },
};

const hoverHighlightPlugin = {
  id: "hoverHighlight",
  afterDraw(chart) {
    if (!hoveredData) return;
    const {
      ctx,
      scales: { x, y },
      chartArea: { left, right },
    } = chart;
    const snappedY = Math.round(hoveredData.y / 5) * 5;
    const yPixel = y.getPixelForValue(snappedY);

    ctx.save();
    const color = hoveredData.color;
    ctx.fillStyle = color.replace("rgb", "rgba").replace(")", ", 0.08)");
    ctx.fillRect(left, yPixel - 8, right - left, 16);
    ctx.strokeStyle = color;
    ctx.setLineDash([6, 3]);
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.moveTo(left, yPixel);
    ctx.lineTo(right, yPixel);
    ctx.stroke();
    ctx.restore();
  },
};

const chart = new Chart(ctx, {
  type: "scatter",
  data: {
    datasets: [
      {
        label: "Right AC",
        data: [],
        borderColor: "rgb(231, 76, 60)",
        isAC: true,
        pointRadius: 0,
        pointHitRadius: 15,
        pointHoverRadius: 0,
        showLine: false,
      },
      {
        label: "Right BC",
        data: [],
        borderColor: "rgb(231, 76, 60)",
        isBC: true,
        pointRadius: 0,
        pointHitRadius: 15,
        pointHoverRadius: 0,
        showLine: false,
      },
      {
        label: "Left AC",
        data: [],
        borderColor: "rgb(52, 152, 219)",
        isAC: true,
        pointRadius: 0,
        pointHitRadius: 15,
        pointHoverRadius: 0,
        showLine: false,
      },
      {
        label: "Left BC",
        data: [],
        borderColor: "rgb(52, 152, 219)",
        isBC: true,
        pointRadius: 0,
        pointHitRadius: 15,
        pointHoverRadius: 0,
        showLine: false,
      },
    ],
  },
  options: {
    responsive: true,
    // Size comes from .chart-box in styles.css, which holds the plot area at
    // the audiogram convention of 20 dB per octave. The fixed axis sizes
    // (AXIS_W, AXIS_H, PAD_RIGHT) feed --axis-w / --axis-h there.
    maintainAspectRatio: false,
    // Room for the left-ear symbols drawn to the right of the 4 kHz line
    layout: { padding: { top: 0, right: PAD_RIGHT } },
    interaction: { mode: "nearest", intersect: false },
    onHover: (event, elements) => {
      if (elements.length > 0) {
        const el = elements[0];
        const ds = chart.data.datasets[el.datasetIndex];
        if (ds.isBC) {
          hoveredData = { y: ds.data[el.index].y, color: ds.borderColor };
          chart.render();
          return;
        }
      }
      if (hoveredData) {
        hoveredData = null;
        chart.render();
      }
    },
    scales: {
      x: {
        type: "category",
        labels: ["500Hz", "750", "1kHz", "1500", "2kHz", "3000", "4kHz"],
        grid: {
          color: (c) =>
            ["500Hz", "1kHz", "2kHz", "4kHz"].includes(c.tick.label)
              ? "#350909"
              : "#f2f2f2",
        },
        ticks: {
          callback: function (v) {
            const lbl = this.getLabelForValue(v);
            const active = ["500Hz", "1kHz", "2kHz", "4kHz"];
            return active.includes(lbl) ? lbl : null;
          },
          padding: 10,
        },
        offset: true,
        afterFit: (axis) => {
          axis.height = AXIS_H;
        },
      },
      y: {
        afterFit: (axis) => {
          axis.width = AXIS_W;
        },
        reverse: true,
        min: -10,
        max: 120,
        ticks: { stepSize: 10, autoSkip: false },
        grid: { color: (c) => (c.tick.value === 0 ? "#000" : "#e9ecef") },
      },
    },
    plugins: {
      // ... inside your Chart options ...
      legend: { display: false },
      tooltip: {
        enabled: true,
        // Only show the tooltip if warnings exist for the hovered point
        filter: function (tooltipItem) {
          const warnings = tooltipItem.raw.warnings;
          return warnings && warnings.length > 0;
        },
        displayColors: false, // Removes the little color square
        callbacks: {
          // Label which field the hovered point refers to
          title: function (context) {
            const item = context[0];
            if (!item) return null;
            const ds = item.dataset;
            const side = ds.label.startsWith("Right") ? "Right" : "Left";
            let field = "Est. BC";
            if (ds.isAC) {
              // AC points alternate: initial AC, then masked AC
              field = item.dataIndex % 2 === 0 ? "Initial AC" : "Masked AC";
            }
            return `${side} ${field} @ ${item.raw.x}`;
          },

          // Remove the standard "Dataset Label: Value" line
          label: () => null,

          // Inject the errors into the body of the tooltip
          beforeBody: function (context) {
            // context[0] is the hovered point
            if (context[0]) {
              const warnings = context[0].raw.warnings;
              return warnings.join("\n");
            }
          },
        },
        // Optional styling to make it look like a warning box
        backgroundColor: "#fff3e0", // Opaque light orange background
        titleColor: "#7a3a00",
        titleFont: { weight: "bold", size: 11 },
        titleMarginBottom: 6,
        bodyColor: "#d35400", // Burnt orange text
        bodyFont: {
          weight: "bold",
          size: 13,
        },
        borderColor: "#ff9800",
        borderWidth: 1,
        padding: 10,
        cornerRadius: 6,
        caretSize: 6,
      },
    },
  },
  plugins: [salPlugin, hoverHighlightPlugin],
});

// ==================   Main function

// Valid entry range (matches the chart's y axis)
const DB_MIN = -10;
const DB_MAX = 120;
const inRange = (v) => v >= DB_MIN && v <= DB_MAX;
const onStep = (v) => v % 5 === 0;

function updateChart() {
  const ears = ["r", "l"];
  const freqs = ["500Hz", "1kHz", "2kHz", "4kHz"];
  let d = { rAC: [], rBC: [], lAC: [], lBC: [] };
  const notes = { r: [], l: [] };
  salResults = { r: {}, l: {} };

  ears.forEach((ear) => {
    freqs.forEach((f) => {
      const acIn = document.getElementById(`ac${ear}${f}`);
      const macIn = document.getElementById(`mac${ear}${f}`);
      const res = document.getElementById(`res${ear}${f}`);
      const ac = parseFloat(acIn.value);
      const mac = parseFloat(macIn.value);
      const normIn = document.getElementById(`n${ear}${f}`);
      const norm = parseFloat(normIn.value) || 0;

      // Anything outside what an audiometer can produce is a typo: flag it
      // and leave it out of the calculation and the chart.
      // Thresholds must also be in 5 dB steps. Norm shifts are exempt: they
      // are averages across subjects and need not land on a 5.
      const acBad = !isNaN(ac) && !(inRange(ac) && onStep(ac));
      const macBad = !isNaN(mac) && !(inRange(mac) && onStep(mac));
      const normBad = !inRange(norm);
      acIn.classList.toggle("input-error", acBad);
      normIn.classList.toggle("input-error", normBad);

      if (acBad || macBad || normBad) {
        res.innerText = "-";
        res.dataset.warnings = "[]";
        res.classList.remove("input-error");
        macIn.classList.toggle("input-error", macBad);
        notes[ear].push({
          freq: f,
          warnings: [
            normBad || [ac, mac].some((v) => !isNaN(v) && !inRange(v))
              ? `⚠️ Not calculated: values must be between ${DB_MIN} and ${DB_MAX} dB.`
              : "⚠️ Not calculated: thresholds must be in 5 dB steps.",
          ],
        });
      } else if (!isNaN(ac) && !isNaN(mac)) {
        const estBC = norm - (mac - ac);
        const warnings = [];

        // 1. Populate Warnings
        if (mac < ac) warnings.push("⚠️ Masked AC is better than Initial AC.");
        if (estBC < -10)
          warnings.push("⚠️ Est. BC is outside clinical norms (<-10dB).");
        if (ac < 60)
          warnings.push(
            "ℹ️ Initial AC is below 60dB; Traditional masking may \n be  more  appropriate, unless contra ear is too poor.",
          );
        if (mac - ac > norm)
          warnings.push("⚠️ Measured shift exceeds normative shift.");
        if (ac > 90)
          warnings.push(
            "⚠️ Initial AC is very high; limits of equipment may not allow enough room to measure.",
          );
        salResults[ear][f] = {
          estBC,
          ac,
          mac,
          norm,
          warnings,
        };
        res.innerText = estBC + " dB";
        res.dataset.warnings = JSON.stringify(warnings);
        if (warnings[0]) {
          res.classList.add("input-error");
        } else {
          res.classList.remove("input-error");
        }
        // 2. Attach warnings to the data points
        const acPoints = [
          { x: f, y: ac, pairedY: mac, pairedBCY: estBC, warnings: warnings },
          { x: f, y: mac, pairedY: null, pairedBCY: null, warnings: warnings },
        ];

        const bcPoint = { x: f, y: estBC, warnings: warnings };

        if (ear === "r") {
          d.rAC.push(...acPoints);
          d.rBC.push(bcPoint);
        } else {
          d.lAC.push(...acPoints);
          d.lBC.push(bcPoint);
        }

        // Apply visual error state to input
        macIn.classList.toggle("input-error", mac < ac);
        notes[ear].push({ freq: f, warnings });
      } else {
        // Incomplete pair: no result for this frequency
        res.innerText = "-";
        res.dataset.warnings = "[]";
        res.classList.remove("input-error");
        macIn.classList.remove("input-error");
      }
    });
  });
  scheduleEarNotes(notes);
  chart.data.datasets[0].data = d.rAC;
  chart.data.datasets[1].data = d.rBC;
  chart.data.datasets[2].data = d.lAC;
  chart.data.datasets[3].data = d.lBC;
  chart.update();
  document.dispatchEvent(new CustomEvent("sal:updated"));
}

// The notes appear and disappear under the tables, which moves the page, so
// they wait until typing pauses: the first digit of "45" isn't flagged as
// out of range while the second is on its way. Results and the chart still
// update on every keystroke.
const EAR_NOTES_DELAY = 600;
let earNotesTimer;
function scheduleEarNotes(notes) {
  clearTimeout(earNotesTimer);
  earNotesTimer = setTimeout(() => renderEarNotes(notes), EAR_NOTES_DELAY);
}

// List each ear's warnings under its table, one line per message with the
// frequencies it applies to (hover is not available on touch screens)
function renderEarNotes(notes) {
  for (const ear of ["r", "l"]) {
    const list = document.querySelector(`[data-ear-notes="${ear}"]`);
    const byMessage = new Map();
    notes[ear].forEach(({ freq, warnings }) => {
      warnings.forEach((w) => {
        const text = w.replace(/\s+/g, " ");
        if (!byMessage.has(text)) byMessage.set(text, []);
        byMessage.get(text).push(freq);
      });
    });
    list.replaceChildren(
      ...[...byMessage].map(([text, freqs]) => {
        const li = document.createElement("li");
        const where = document.createElement("span");
        where.className = "ear-notes-freqs";
        where.textContent = freqs.join(", ");
        li.append(text + " ", where);
        return li;
      }),
    );
    list.hidden = byMessage.size === 0;
  }
}

// Start over for the next patient: thresholds only, norms are kept
function clearEntries() {
  document
    .querySelectorAll('input[id^="ac"], input[id^="mac"]')
    .forEach((input) => {
      input.value = "";
      input.classList.remove("auto-filled", "user-edited", "input-error");
    });
  updateChart();
  document.getElementById("acr500Hz").focus();
}
document.getElementById("clearButton").addEventListener("click", clearEntries);

// Screen-reader names for the grid inputs
const ROW_NAMES = { ac: "Initial AC", mac: "Masked AC", n: "Norm shift" };
document.querySelectorAll(".ear-card input").forEach((input) => {
  const m = input.id.match(/^(ac|mac|n)([rl])(.+)$/);
  if (!m) return;
  const ear = m[2] === "r" ? "Right ear" : "Left ear";
  input.setAttribute("aria-label", `${ear} ${ROW_NAMES[m[1]]} ${m[3]}`);
});

// Remember whether the quick steps were collapsed
const quickSteps = document.getElementById("quickSteps");
try {
  if (localStorage.getItem("salQuickStepsClosed") === "1") quickSteps.open = false;
} catch {}
quickSteps.addEventListener("toggle", () => {
  try {
    localStorage.setItem("salQuickStepsClosed", quickSteps.open ? "0" : "1");
  } catch {}
});

// Desktop: keep the chart as tall as the two ear cards (see --chart-cap)
const earCards = document.querySelector(".main-layout");
new ResizeObserver(() => {
  earCards.parentElement.style.setProperty(
    "--cards-h",
    `${Math.round(earCards.getBoundingClientRect().height)}px`,
  );
}).observe(earCards);

function toggleUnmaskedToBCLink(checked) {
  showUnmaskedToBCLink = checked;
  chart.update();
}

function syncValues(ear, freq) {
  const acIn = document.getElementById(`ac${ear}${freq}`);
  const macIn = document.getElementById(`mac${ear}${freq}`);

  // Only auto-fill if AC has a value and MAC is currently empty
  if (acIn.value !== "" && macIn.value === "") {
    macIn.value = acIn.value;
    macIn.classList.add("auto-filled");
    // Manually trigger updateChart since changing .value via JS
    // doesn't always fire the 'oninput' event automatically
    updateChart();
  }
}

// Once the user edits a masked AC value, it is no longer auto-filled
document.querySelectorAll('input[id^="mac"]').forEach((input) => {
  input.addEventListener("input", () => {
    input.classList.remove("auto-filled");
    input.classList.toggle("user-edited", input.value !== "");
  });
});

// Select all text-based inputs
const allInputs = document.querySelectorAll('input[type="number"]');

// Entering a field selects its whole value, so typing replaces it rather than
// adding digits to what is already there. The click or tap that gives focus
// would otherwise drop a cursor and undo the selection, so that one is
// swallowed; a second click in the focused field places the cursor as normal.
allInputs.forEach((input) => {
  let justFocused = false;
  input.addEventListener("focus", () => {
    justFocused = true;
    input.select();
    // iOS Safari applies its own cursor after the focus event
    setTimeout(() => {
      if (document.activeElement === input) input.select();
    }, 0);
  });
  input.addEventListener("mouseup", (e) => {
    if (justFocused) e.preventDefault();
    justFocused = false;
  });
  ["blur", "keydown"].forEach((type) =>
    input.addEventListener(type, () => {
      justFocused = false;
    }),
  );
});

// Warnings popover on hover for Est. SAL BC result cells
const warningsPopover = document.getElementById("warnings_popover");
document.querySelectorAll('[id^="res"]').forEach((el) => {
  el.addEventListener("mouseenter", () => {
    const warnings = JSON.parse(el.dataset.warnings || "[]");
    if (!warnings.length) return;
    warningsPopover.innerHTML = warnings
      .map((w) => `<div>${w}</div>`)
      .join("");
    const rect = el.getBoundingClientRect();
    warningsPopover.style.left = rect.left + window.scrollX + "px";
    warningsPopover.style.top =
      rect.bottom + window.scrollY + 8 + "px";
    warningsPopover.showPopover();
  });
  el.addEventListener("mouseleave", () => {
    warningsPopover.hidePopover();
  });
});
