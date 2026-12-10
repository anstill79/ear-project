import {
  audiogramData,
  oldAudiogramData,
  BC_R,
  BC_L,
  BC_R_M,
  BC_L_M,
  AidedSymbol_R,
  AidedSymbol_L,
  AidedNR_Symbol_R,
  AidedNR_Symbol_L,
  N_STANDARD,
  N_FREQ,
} from "./dataAndImages.js";

import {
  adjustAllACpointSizes,
  adjustAllBCpointSizes,
  adjustAllAidedPointSizes,
  acPointSize,
  bcPointSize,
  aidedPointSize,
} from "./adjustPointSizes.js";

import {
  createOptionsR,
  createOptionsL,
  createOptionsOverlay,
  bigHz,
  hzWithEHF,
  setStickyStrength,
  STICKY_STRENGTHS,
} from "./chartConfig_audiogram.js";

import { initSpeech, updateSpeechPTA, getSpeechSummary } from "./speech.js";

import { initWrChart } from "./wrChart.js";
import { initPatient, getPatientInfo } from "./patient.js";

import { initPen, setPen } from "./pen.js";
import { refreshPlotCursor } from "./plotCursor.js";

import { countAudibleDots } from "./speechDots.js";

import { initSal, refreshSalLegend, salLabel } from "./sal.js";

import { initSpeechTests } from "./speechTests.js";

import {
  initMaskingAssistant,
  refreshMaskingAssistant,
} from "./maskingAssistant.js";

import {
  options_bar_R,
  options_bar_L,
  barColors_R,
  barColors_L,
  lilHz,
} from "./chartConfig_bar.js";

// Chart.register(annotationPlugin);

const CrosshairRemover = {
  id: "crosshair-remover",
  afterEvent: (chart, args, options) => {
    if (args.event.type == "mouseout") {
      chart.update("none");
    }
  },
};
Chart.register(CrosshairRemover);

// Change charts under the audiograms (see refreshBarCharts). Both ears share
// one comparison (current vs. previous, or unaided vs. aided) and one
// breakdown (each frequency, low/mid/high, or PTA).
// aidedAvailable: whether the aided comparison was possible at the last
// refresh, so the charts switch to it once, when it first becomes possible
const barState = { compare: null, chosenCompare: null, resolution: "full", aidedAvailable: false };
const aidedBenefit = {
  R: { full: Array(12).fill(null), lowMidHigh: [null, null, null], PTA: [null] },
  L: { full: Array(12).fill(null), lowMidHigh: [null, null, null], PTA: [null] },
};
const BAR_LABELS = { full: lilHz, lowMidHigh: ["Low", "Mid", "High"], PTA: ["PTA"] };
const BAR_Y_LIMIT = 60; // change charts' default y range, +/- dB
const BAR_SUFFIX = { full: "", lowMidHigh: " (L/M/H)", PTA: " (PTA)" };

copy_data.addEventListener("click", copyData);
function copyData() {
  const pta = (value) =>
    !value ? "Not available" : Math.floor(value) + " dB";
  const speech = (ear) => {
    const { thresholds, wordRec } = getSpeechSummary(ear);
    const lines = [
      ...thresholds.map((t) => `${t.type}: ${t.score} dB HL`),
      ...wordRec.map(
        (w) => `Word Recognition: ${w.score} %${w.level ? ` at ${w.level} dB HL` : ""}`
      ),
    ];
    return lines.length ? lines.join("\n      ") : "Word Recognition: Not available";
  };
  const sal = (ear) => (salLabel(ear) ? `\n      BC estimated by SAL: ${salLabel(ear)}` : "");

  // Band averages go in only while they're shown
  const bands = (ear) => {
    if (!bandAveragesShown) return "";
    const [low, mid, high] = audiogramData[`bandAverages_${ear}`].map(pta);
    return `\n      Low avg (250-750 Hz): ${low}\n      Mid avg (1k-2k Hz): ${mid}\n      High avg (3k-8k Hz): ${high}`;
  };
  const ptaTitle = `PTA (${PTA_CHOICES[ptaChoice].label})`;

  const resultt = `Right Ear:
      ${ptaTitle}: ${pta(audiogramData.PTA_R)}${bands("R")}${sal("R")}
      ${speech("R")}

Left Ear:
      ${ptaTitle}: ${pta(audiogramData.PTA_L)}${bands("L")}${sal("L")}
      ${speech("L")}`;
  copyToClipboard(copy_data, resultt);
}

// Copies text and briefly shows the result on the button that asked for it
async function copyToClipboard(button, text) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copy failed";
  }
  setTimeout(() => (button.textContent = label), 1500);
}

// Copy JSON: the raw data for pasting into another system. Index i of every
// per-frequency array is frequencies[i]; index 2 only joins the 250 and 500
// points, and 10000 to 16000 are the extended high frequencies.
// Image symbols are written as their names (e.g. "BC_R_M").
const FREQUENCIES = [125, 250, null, 500, 750, 1000, 1500, 2000, 3000, 4000, 6000, 8000, 10000, 12500, 16000];
const SYMBOL_NAMES = new Map(
  Object.entries({
    BC_R, BC_L, BC_R_M, BC_L_M,
    AidedSymbol_R, AidedSymbol_L, AidedNR_Symbol_R, AidedNR_Symbol_L,
  }).map(([name, symbol]) => [symbol, name])
);

// Pure-tone average frequencies: a fixed set of choices, by x slot index
// (500 = 3, 1k = 5, 2k = 7, 3k = 8, 4k = 9). Any choice but the default is
// flagged with an asterisk wherever the PTA shows.
const PTA_CHOICES = {
  standard: { indices: [3, 5, 7], label: "500, 1k, 2k Hz" },
  with4k: { indices: [3, 5, 7, 9], label: "500, 1k, 2k, 4k Hz" },
  with3k: { indices: [3, 5, 7, 8], label: "500, 1k, 2k, 3k Hz" },
};
const PTA_DEFAULT = "standard";
// The last choice is kept for the next visit
const PTA_CHOICE_KEY = "audiogramPtaChoice";
let ptaChoice = PTA_DEFAULT;
try {
  const saved = localStorage.getItem(PTA_CHOICE_KEY);
  if (saved in PTA_CHOICES) ptaChoice = saved;
} catch {}
pta_choice.value = ptaChoice;

function ptaMark() {
  return ptaChoice === PTA_DEFAULT ? "" : "*";
}

// tested (an interOctTested array) leaves out inter-octaves that were only
// drawn between their neighbors, so 3k counts only when it was tested
function calcPTA(array, tested) {
  const { indices } = PTA_CHOICES[ptaChoice];
  const values = indices.map((i) => (tested?.[i] === 0 ? null : array[i]));
  if (values.some((value) => value === null || value === undefined)) return;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function refreshPTA() {
  audiogramData.PTA_frequencies = PTA_CHOICES[ptaChoice].indices.map((i) => FREQUENCIES[i]);
  audiogramData.PTA_R = calcPTA(audiogramData.thresh_AC_R, audiogramData.interOctTested_AC_R);
  audiogramData.PTA_L = calcPTA(audiogramData.thresh_AC_L, audiogramData.interOctTested_AC_L);
}

pta_choice.addEventListener("change", () => {
  ptaChoice = pta_choice.value in PTA_CHOICES ? pta_choice.value : PTA_DEFAULT;
  try {
    localStorage.setItem(PTA_CHOICE_KEY, ptaChoice);
  } catch {}
  refreshPTA();
  oldAudiogramData.PTA_R = calcPTA(oldAudiogramData.thresh_AC_R, oldAudiogramData.interOctTested_AC_R);
  oldAudiogramData.PTA_L = calcPTA(oldAudiogramData.thresh_AC_L, oldAudiogramData.interOctTested_AC_L);
  // The change and aided-benefit PTA bars use the same frequencies
  calcChangeOnLoad();
  annotatePTA();
});

// The legend row names the PTA frequencies, so the printout records them.
// It shows with the PTA labels.
function showPTALegend(show) {
  ptaLegend.style.display = show ? "table-row" : "none";
  pta_freqs_legend.textContent = `${ptaMark() ? "* " : ""}${PTA_CHOICES[ptaChoice].label}`;
}

// Band averages: low (250 to 750), mid (1k to 2k) and high (3k to 8k). Each
// needs its octave frequencies and takes in any tested inter-octaves.
const BANDS = [
  { required: [1, 3], optional: [4] },
  { required: [5, 7], optional: [6] },
  { required: [9, 11], optional: [8, 10] },
];
function calcBandAverages(ear) {
  const thresh = audiogramData[`thresh_AC_${ear}`];
  const tested = audiogramData[`interOctTested_AC_${ear}`];
  const has = (i) => thresh[i] !== null && thresh[i] !== undefined && tested[i] !== 0;
  return BANDS.map(({ required, optional }) => {
    if (!required.every(has)) return null;
    const values = [...required, ...optional.filter(has)].map((i) => thresh[i]);
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  });
}

let bandAveragesShown = false;
const bandAvgCells = {
  R: [band_low_R, band_mid_R, band_high_R],
  L: [band_low_L, band_mid_L, band_high_L],
};
function fillInBandAverages() {
  ["R", "L"].forEach((ear) => {
    const averages = calcBandAverages(ear);
    audiogramData[`bandAverages_${ear}`] = averages;
    averages.forEach((value, i) => {
      bandAvgCells[ear][i].textContent = value === null ? "--" : `${Math.round(value)} dB`;
    });
  });
  document.querySelectorAll(".band-avg-row").forEach((row) => {
    row.style.display = bandAveragesShown ? "table-row" : "none";
  });
}

function setBandAverages(on) {
  bandAveragesShown = on;
  bandAvgOn.className = on ? "toggle-button-enabled" : "toggle-button-disabled";
  bandAvgOff.className = on ? "toggle-button-disabled" : "toggle-button-enabled";
  document.querySelectorAll("[data-band-avg]").forEach((button) => {
    button.setAttribute("aria-pressed", String((button.dataset.bandAvg === "on") === on));
  });
  try {
    localStorage.setItem("audiogramBandAverages", on ? "on" : "off");
  } catch {}
  updateCharts();
}
bandAvgOn.addEventListener("click", () => setBandAverages(true));
bandAvgOff.addEventListener("click", () => setBandAverages(false));
document.querySelectorAll("[data-band-avg]").forEach((button) => {
  button.addEventListener("click", () => setBandAverages(button.dataset.bandAvg === "on"));
});

copy_json.addEventListener("click", copyJSON);
function copyJSON() {
  const data = {
    exportedAt: new Date().toISOString(),
    ...getPatientInfo(),
    frequencies: FREQUENCIES,
    audiogramData,
    previous: oldAudiogramData,
    speech: {
      R: getSpeechSummary("R"),
      L: getSpeechSummary("L"),
      binaural: getSpeechSummary("B"),
    },
  };
  const json = JSON.stringify(data, (key, value) => SYMBOL_NAMES.get(value) ?? value, 2);
  copyToClipboard(copy_json, json);
}

initSpeech();
initWrChart();
initPatient();
initPen();
initSal(setBCThresholds);
initSpeechTests();

// Save PDF is the print dialog: browsers offer Save as PDF as a destination
document.getElementById("print").addEventListener("click", () => window.print());
document.getElementById("save_pdf").addEventListener("click", () => window.print());

// Browsers change a focused number input's value on mouse wheel / trackpad
// scroll. Keep arrow keys working but let the wheel scroll the page instead.
document.addEventListener(
  "wheel",
  (event) => {
    const input = event.target;
    if (input.matches?.('input[type="number"]') && input === document.activeElement) {
      event.preventDefault();
      window.scrollBy(event.deltaX, event.deltaY);
    }
  },
  { passive: false }
);

const NRbtns = document.querySelectorAll(".NR");
NRbtns.forEach((btn) => {
  btn.addEventListener("click", setNR);
});

function setNR() {
  const index = parseInt(this.dataset.index);
  const earNR = this.dataset.ear;
  // Extended high frequencies are air conduction only
  if (transducer === "BC" && index >= N_STANDARD) return;

  if (transducer === "Aided") {
    const IO = earNR === "R" ? audiogramData.interOctTested_Aided_R : audiogramData.interOctTested_Aided_L;
    if (IO[index] === 0) return;

    const thresh = earNR === "R" ? audiogramData.thresh_Aided_R : audiogramData.thresh_Aided_L;
    const NR = earNR === "R" ? audiogramData.thresh_NR_Aided_R : audiogramData.thresh_NR_Aided_L;
    const size = earNR === "R" ? audiogramData.pointSize_NR_Aided_R : audiogramData.pointSize_NR_Aided_L;
    const old_dB = thresh[index];
    if (old_dB !== null) {
      NR.splice(index, 1, old_dB);
      size.splice(index, 1, 10);
      thresh.splice(index, 1, null);
      if (thresh[1] !== undefined && thresh[3] !== undefined) {
        const nonFreqValue = nonFreq(thresh[1], thresh[3], earNR);
        if (nonFreqValue !== undefined) thresh.splice(2, 1, nonFreqValue);
      }
    }
    if ([4, 6, 8, 10].includes(index)) {
      calcInterOct(index, 1, earNR);
    } else {
      calcInterOct(index, null, earNR);
    }
    updateCharts();
    return;
  }

  let thresh =
    earNR === "R" ? audiogramData.thresh_AC_R : audiogramData.thresh_AC_L;
  let thresh_BC =
    earNR === "R" ? audiogramData.thresh_BC_R : audiogramData.thresh_BC_L;
  let old_dB =
    earNR === "R"
      ? audiogramData.thresh_AC_R[index]
      : audiogramData.thresh_AC_L[index];
  let NR =
    earNR === "R" ? audiogramData.thresh_NR_R : audiogramData.thresh_NR_L;
  let size =
    earNR === "R" ? audiogramData.pointSize_NR_R : audiogramData.pointSize_NR_L;
  let size_BC =
    earNR === "R"
      ? audiogramData.pointSize_NR_BC_R
      : audiogramData.pointSize_NR_BC_L;
  let changeNR =
    earNR === "R"
      ? audiogramData.changeDetails.change_R
      : audiogramData.changeDetails.change_L;
  let IO =
    earNR === "R"
      ? audiogramData.interOctTested_AC_R
      : audiogramData.interOctTested_AC_L;

  // Early return if conditions aren't met
  if (IO[index] === 0 && transducer !== "BC") {
    return;
  }

  // Handle AC transducer case
  if (old_dB !== null && transducer === "AC") {
    // Make sure we have valid arrays before splicing
    if (
      Array.isArray(NR) &&
      Array.isArray(size) &&
      Array.isArray(thresh) &&
      Array.isArray(changeNR)
    ) {
      NR.splice(index, 1, old_dB);
      size.splice(index, 1, 10);
      thresh.splice(index, 1, null);

      // Only update index 2 if we have valid surrounding values
      if (thresh[1] !== undefined && thresh[3] !== undefined) {
        const nonFreqValue = nonFreq(thresh[1], thresh[3], earNR);
        if (nonFreqValue !== undefined) {
          thresh.splice(2, 1, nonFreqValue);
        }
      }

      changeNR.splice(index, 1, null);
    }
  }
  // Handle BC transducer case
  else if (transducer === "BC" && Array.isArray(size_BC)) {
    size_BC.splice(index, 1, 10);
  }

  // Early return for BC transducer
  if (transducer === "BC") {
    updateCharts();
    return;
  }
  // Handle interOct calculations
  if ([4, 6, 8, 10].includes(index)) {
    calcInterOct(index, 1, earNR);
  } else {
    calcInterOct(index, null, earNR);
  }
  refreshPTA();
  annotatePTA();
  updateCharts();
}

function prepareMovement(index, dB, ear) {
  if (index === 2 || index < 0 || index >= N_FREQ || dB < -10 || dB > 120) {
    return;
  }
  // Extended high frequencies are air conduction only
  if (transducer === "BC" && index >= N_STANDARD) return;
  let olddB;
  if (ear === "R") {
    olddB =
      transducer === "AC"
        ? audiogramData.thresh_AC_R[index]
        : transducer === "BC"
        ? audiogramData.thresh_BC_R[index]
        : audiogramData.thresh_Aided_R[index];
  }
  if (ear === "L") {
    olddB =
      transducer === "AC"
        ? audiogramData.thresh_AC_L[index]
        : transducer === "BC"
        ? audiogramData.thresh_BC_L[index]
        : audiogramData.thresh_Aided_L[index];
  }
  if (
    ear === "R" &&
    dB === olddB &&
    transducer === "AC" &&
    ((index === 4 && audiogramData.interOctTested_AC_R[3] === 0) ||
      (index === 6 && audiogramData.interOctTested_AC_R[5] === 0) ||
      (index === 8 && audiogramData.interOctTested_AC_R[7] === 0) ||
      (index === 10 && audiogramData.interOctTested_AC_R[9] === 0))
  ) {
    return;
  }

  if (
    ear === "L" &&
    dB === olddB &&
    transducer === "AC" &&
    ((index === 4 && audiogramData.interOctTested_AC_L[3] === 0) ||
      (index === 6 && audiogramData.interOctTested_AC_L[5] === 0) ||
      (index === 8 && audiogramData.interOctTested_AC_L[7] === 0) ||
      (index === 10 && audiogramData.interOctTested_AC_L[9] === 0))
  ) {
    return;
  }
  if (
    ear === "R" &&
    dB === olddB &&
    transducer === "Aided" &&
    ((index === 4 && audiogramData.interOctTested_Aided_R[3] === 0) ||
      (index === 6 && audiogramData.interOctTested_Aided_R[5] === 0) ||
      (index === 8 && audiogramData.interOctTested_Aided_R[7] === 0) ||
      (index === 10 && audiogramData.interOctTested_Aided_R[9] === 0))
  ) {
    return;
  }
  if (
    ear === "L" &&
    dB === olddB &&
    transducer === "Aided" &&
    ((index === 4 && audiogramData.interOctTested_Aided_L[3] === 0) ||
      (index === 6 && audiogramData.interOctTested_Aided_L[5] === 0) ||
      (index === 8 && audiogramData.interOctTested_Aided_L[7] === 0) ||
      (index === 10 && audiogramData.interOctTested_Aided_L[9] === 0))
  ) {
    return;
  }
  if (dB === undefined || dB === -15 || dB === 125) {
    return;
  }
  if (dB === olddB) {
    if (transducer === "AC") {
      if (
        (ear === "R" && audiogramData.interOctTested_AC_R[index] === 0) ||
        (ear === "L" && audiogramData.interOctTested_AC_L[index] === 0)
      ) {
        // don't reassign dB, let the dB through
      } else {
        dB = null;
      }
    } else if (transducer === "Aided") {
      if (
        (ear === "R" && audiogramData.interOctTested_Aided_R[index] === 0) ||
        (ear === "L" && audiogramData.interOctTested_Aided_L[index] === 0)
      ) {
        // don't reassign dB, let the dB through
      } else {
        dB = null;
      }
    } else {
      dB = null;
    }
  }
  const category = transducer === "AC" ? "AC" : transducer === "BC" ? "BC" : "Aided";
  if (legendHidden[category]) toggleLegendCategory(category);
  moveIt(index, dB, ear);
}

function calcInterOct(index, dB, ear) {
  let interOct;
  const tested = dB === null ? 0 : 1;
  const isAided = transducer === "Aided";

  //check for interoct
  if (index === 4 || index === 6 || index === 8 || index === 10) {
    if (ear === "R") {
      if (isAided) {
        audiogramData.interOctTested_Aided_R.splice(index, 1, tested);
      } else {
        audiogramData.interOctTested_AC_R.splice(index, 1, tested);
      }
    } else if (ear === "L") {
      if (isAided) {
        audiogramData.interOctTested_Aided_L.splice(index, 1, tested);
      } else {
        audiogramData.interOctTested_AC_L.splice(index, 1, tested);
      }
    }
    interOct = 1;
  }

  if (ear === "R") {
    const ioTested = isAided ? audiogramData.interOctTested_Aided_R : audiogramData.interOctTested_AC_R;
    const thresh = isAided ? audiogramData.thresh_Aided_R : audiogramData.thresh_AC_R;
    const pSize = isAided ? audiogramData.pointSize_Aided_R : audiogramData.pointSize_AC_R;

    //-----start of loop
    for (let i = 0; i < N_FREQ; i++) {
      //sets point size to show if tested is true
      if (ioTested[i] === 1) {
        pSize.splice(i, 1, isAided ? aidedPointSize : acPointSize);
        if (!isAided) audiogramData.pointSize_hover_AC_R.splice(i, 1, acPointSize);
      }
      //calcs the interoct
      if (ioTested[i] === 0) {
        let a = thresh[i - 1];
        let b = thresh[i + 1];
        if (a === null || b === null) {
        } else {
          thresh.splice(i, 1, (a + b) / 2);
          pSize.splice(i, 1, 0);
        }
      }
    } //-----end of loop
    if (!interOct && dB === null) {
      //look left and right of the index in thresh and in io tested
      //if io tested left = 0 and index left thresh <> null, set index left thresh = null
      let leftSideIO = ioTested[index - 1];
      let rightSideIO = ioTested[index + 1];
      let leftSideThresh = thresh[index - 1];
      let rightSideThresh = thresh[index + 1];

      if (leftSideIO === 0 && leftSideThresh !== null) {
        thresh.splice(index - 1, 1, null);
      }
      if (rightSideIO === 0 && rightSideThresh !== null) {
        thresh.splice(index + 1, 1, null);
      }
    }
  }
  if (ear === "L") {
    const ioTested = isAided ? audiogramData.interOctTested_Aided_L : audiogramData.interOctTested_AC_L;
    const thresh = isAided ? audiogramData.thresh_Aided_L : audiogramData.thresh_AC_L;
    const pSize = isAided ? audiogramData.pointSize_Aided_L : audiogramData.pointSize_AC_L;

    for (let i = 0; i < N_FREQ; i++) {
      if (ioTested[i] === 1) {
        pSize.splice(i, 1, isAided ? aidedPointSize : acPointSize);
        if (!isAided) audiogramData.pointSize_hover_AC_L.splice(i, 1, acPointSize);
      }
      if (ioTested[i] === 0) {
        let a = thresh[i - 1];
        let b = thresh[i + 1];
        if (a === null || b === null) {
        } else {
          thresh.splice(i, 1, (a + b) / 2);
          pSize.splice(i, 1, 0);
        }
      }
    }
    if (!interOct && dB === null) {
      let leftSideIO = ioTested[index - 1];
      let rightSideIO = ioTested[index + 1];
      let leftSideThresh = thresh[index - 1];
      let rightSideThresh = thresh[index + 1];
      if (leftSideIO === 0 && leftSideThresh !== null) {
        thresh.splice(index - 1, 1, null);
      }
      if (rightSideIO === 0 && rightSideThresh !== null) {
        thresh.splice(index + 1, 1, null);
      }
    }
  }
  if (!isAided) calcChange(index, ear);
}

//-----------------------------------this is the main function
//-----------------------------------this is the main function
//-----------------------------------this is the main function
function moveIt(freqIndex, dB, ear) {
  if (ear === "R" && transducer === "AC") {
    audiogramData.thresh_NR_R.splice(freqIndex, 1, null);
    audiogramData.pointSize_NR_R.splice(freqIndex, 1, 0);
    audiogramData.thresh_AC_R.splice(freqIndex, 1, dB);
    audiogramData.thresh_AC_R.splice(
      2,
      1,
      nonFreq(audiogramData.thresh_AC_R[1], audiogramData.thresh_AC_R[3], "R")
    );

    calcInterOct(freqIndex, dB, "R");
    calcChange(freqIndex, "R");
  }
  if (ear === "R" && transducer === "BC") {
    audiogramData.thresh_NR_BC_R.splice(freqIndex, 1, null);
    audiogramData.pointSize_NR_BC_R.splice(freqIndex, 1, null);
    audiogramData.thresh_BC_R.splice(freqIndex, 1, dB);
  }
  if (ear === "L" && transducer === "AC") {
    audiogramData.thresh_NR_L.splice(freqIndex, 1, null);
    audiogramData.pointSize_NR_L.splice(freqIndex, 1, null);
    audiogramData.thresh_AC_L.splice(freqIndex, 1, dB);
    audiogramData.thresh_AC_L.splice(
      2,
      1,
      nonFreq(audiogramData.thresh_AC_L[1], audiogramData.thresh_AC_L[3], "L")
    );
    calcInterOct(freqIndex, dB, "L");
    calcChange(freqIndex, "L");
  }
  if (ear === "L" && transducer === "BC") {
    audiogramData.thresh_NR_BC_L.splice(freqIndex, 1, null);
    audiogramData.pointSize_NR_BC_L.splice(freqIndex, 1, null);
    audiogramData.thresh_BC_L.splice(freqIndex, 1, dB);
  }
  if (ear === "R" && transducer === "Aided") {
    audiogramData.thresh_NR_Aided_R.splice(freqIndex, 1, null);
    audiogramData.pointSize_NR_Aided_R.splice(freqIndex, 1, 0);
    audiogramData.thresh_Aided_R.splice(freqIndex, 1, dB);
    audiogramData.thresh_Aided_R.splice(
      2,
      1,
      nonFreq(audiogramData.thresh_Aided_R[1], audiogramData.thresh_Aided_R[3], "R")
    );
    calcInterOct(freqIndex, dB, "R");
  }
  if (ear === "L" && transducer === "Aided") {
    audiogramData.thresh_NR_Aided_L.splice(freqIndex, 1, null);
    audiogramData.pointSize_NR_Aided_L.splice(freqIndex, 1, 0);
    audiogramData.thresh_Aided_L.splice(freqIndex, 1, dB);
    audiogramData.thresh_Aided_L.splice(
      2,
      1,
      nonFreq(audiogramData.thresh_Aided_L[1], audiogramData.thresh_Aided_L[3], "L")
    );
    calcInterOct(freqIndex, dB, "L");
  }
  refreshPTA();
  updateCharts();
  annotatePTA();
}
// Write BC thresholds from another tool (SAL) in one go, without the
// transducer toggle: points are [{ ear: "R" | "L", hz, dB, masked }].
// Like a click on the chart, a threshold replaces a no response there.
function setBCThresholds(points) {
  if (legendHidden.BC) toggleLegendCategory("BC");
  for (const { ear, hz, dB, masked } of points) {
    const i = FREQUENCIES.indexOf(hz);
    // Extended high frequencies are air conduction only
    if (i < 0 || i >= N_STANDARD) continue;
    audiogramData[`thresh_NR_BC_${ear}`].splice(i, 1, null);
    audiogramData[`pointSize_NR_BC_${ear}`].splice(i, 1, null);
    audiogramData[`thresh_BC_${ear}`].splice(i, 1, dB);
    const symbol = { R: masked ? BC_R_M : BC_R, L: masked ? BC_L_M : BC_L }[ear];
    audiogramData[`symbols_BC_${ear}`].splice(i, 1, symbol);
  }
  refreshPTA();
  updateCharts();
  annotatePTA();
}

export function updateCharts() {
  syncEHF();
  syncAutoShading();
  refreshBarCharts();
  fillInSpeechDots();
  fillInBandAverages();
  refreshMaskingAssistant();
  refreshSalLegend();
  myChart.update();
  myChart2.update();
  overlayChart.update();
  myChart3.update();
  myChart4.update();
  fillInLegend();
  // Symbol sizes may have changed
  refreshPlotCursor();
}

// Crosshair style used until the user picks one (see CROSSHAIR_STYLES)
const CROSSHAIR_DEFAULT = "subtle";

const userPrefs = {
  crosshairStyle: CROSSHAIR_DEFAULT,
  normShadeFlag: "off",
  lossShadeFlag: "on",
};


const barColors_LMH_R = [
  "rgba(255, 0, 0, 0.2)",
  "rgba(255, 0, 0, 0.2)",
  "rgba(255, 0, 0, 0.2)",
];
const barColors_LMH_L = [
  "rgba(0, 0, 255, 0.2)",
  "rgba(0, 0, 255, 0.2)",
  "rgba(0, 0, 255, 0.2)",
];

const barColors_PTA_R = ["rgba(255, 0, 0, 0.2)"];
const barColors_PTA_L = ["rgba(0, 0, 255, 0.2)"];

const shaders = {
  loss_fill_on: {
    above: "rgba(0,0,0,0)",
    below: "rgba(0,0,0,0.1)",
    target: {
      value: 25,
    },
  },
  loss_fill_off: {
    above: "rgba(0,0,0,0)",
    below: "rgba(0,0,0,0)",
    target: {
      value: 25,
    },
  },
};
function setToggle(onButton, offButton, on) {
  onButton.className = on ? "toggle-button-enabled" : "toggle-button-disabled";
  offButton.className = on ? "toggle-button-disabled" : "toggle-button-enabled";
}

// Shade Loss: fills AC thresholds below the normal cutoff
let lossShadeOn = true;
function setLossShade(on, { update = true } = {}) {
  lossShadeOn = on;
  const fill = on ? shaders.loss_fill_on : shaders.loss_fill_off;
  myChart.config.data.datasets[0].fill = fill;
  myChart2.config.data.datasets[0].fill = fill;
  setToggle(shadeLossOn, shadeLossOff, on);
  userPrefs.lossShadeFlag = on ? "on" : "off";
  if (update) updateCharts();
}
shadeLossOn.addEventListener("click", () => setLossShade(true));
shadeLossOff.addEventListener("click", () => setLossShade(false));

// Shade Benefit: fills between the unaided AC and aided lines where aided is
// better (above on the chart), in the ear's color. The aided dataset (7)
// fills to AC (0) by relative index, so it works on the overlay too, where
// the left ear's datasets come after the right's.
const AIDED_DATASET = 7;
const benefitFill = (color) => ({ target: `-${AIDED_DATASET}`, above: color, below: "rgba(0,0,0,0)" });
const BENEFIT_FILLS = {
  R: benefitFill("rgba(255,0,0,0.13)"),
  L: benefitFill("rgba(0,0,255,0.13)"),
};
let benefitShadeOn = false;
function setBenefitShade(on, { update = true } = {}) {
  benefitShadeOn = on;
  myChart.config.data.datasets[AIDED_DATASET].fill = on ? BENEFIT_FILLS.R : false;
  myChart2.config.data.datasets[AIDED_DATASET].fill = on ? BENEFIT_FILLS.L : false;
  setToggle(shadeBenefitOn, shadeBenefitOff, on);
  if (update) updateCharts();
}
shadeBenefitOn.addEventListener("click", () => setBenefitShade(true));
shadeBenefitOff.addEventListener("click", () => setBenefitShade(false));

// Like the change charts: once an ear has both unaided and aided thresholds,
// shading switches to the benefit (loss off); when that's no longer so, it
// goes back to how it was. Either can still be changed by hand in between.
const autoShade = { aidedAvailable: false, before: null };
function syncAutoShading() {
  const available = compareAvailable("aided");
  if (available === autoShade.aidedAvailable) return;
  autoShade.aidedAvailable = available;
  if (available) {
    autoShade.before = { loss: lossShadeOn, benefit: benefitShadeOn };
    setLossShade(false, { update: false });
    setBenefitShade(true, { update: false });
  } else if (autoShade.before) {
    setLossShade(autoShade.before.loss, { update: false });
    setBenefitShade(autoShade.before.benefit, { update: false });
    autoShade.before = null;
  }
}

// Crosshair styles (Controls). Subtle is faint and dashed, so the symbol
// cursor leads; the lines go solid while the sticky cursor holds a point.
// Bold is the original look.
const CROSSHAIR_STYLES = {
  subtle: {
    R: {
      color: "rgba(255,0,0,0.35)",
      width: 1,
      dash: [4, 3],
      held: { color: "rgba(255,0,0,0.8)", width: 1.5 },
    },
    L: {
      color: "rgba(0,0,255,0.35)",
      width: 1,
      dash: [4, 3],
      held: { color: "rgba(0,0,255,0.8)", width: 1.5 },
    },
    barWidth: 1,
    barColors: { R: "rgba(255,0,0,0.35)", L: "rgba(0,0,255,0.35)" },
    barDash: [4, 3],
  },
  bold: {
    R: { color: "red", width: 1.5 },
    L: { color: "blue", width: 1.5 },
    barWidth: 3,
    barColors: { R: "red", L: "blue" },
    barDash: [],
  },
};

function barCrosshair(style, ear) {
  return {
    sync: { enabled: false },
    line: {
      width: style.barWidth,
      color: style.barColors[ear],
      dashPattern: style.barDash,
    },
    zoom: { enabled: false },
    snap: { enabled: false },
  };
}

const crosshairOptions = {};
function setCrosshairOptions(name) {
  const style = CROSSHAIR_STYLES[name] ?? CROSSHAIR_STYLES[CROSSHAIR_DEFAULT];
  crosshairOptions.audioRight = style.R;
  crosshairOptions.audioLeft = style.L;
  crosshairOptions.barRight = barCrosshair(style, "R");
  crosshairOptions.barLeft = barCrosshair(style, "L");
}
setCrosshairOptions(CROSSHAIR_DEFAULT);
shade_norm_on.addEventListener("click", toggleNormShade);
shade_norm_off.addEventListener("click", toggleNormShade);
function toggleNormShade() {
  shade_norm_on.removeAttribute("class");
  shade_norm_off.removeAttribute("class");
  normShadeOn = this.id === "shade_norm_on";
  shade_norm_on.classList.add(normShadeOn ? "toggle-button-enabled" : "toggle-button-disabled");
  shade_norm_off.classList.add(normShadeOn ? "toggle-button-disabled" : "toggle-button-enabled");
  applyNormalRange();
}

// Normal cutoff (Controls): where normal hearing ends. It sets the Normal
// line, the bottom of the norm shading and the top of the loss shading.
// The cutoff and the line are kept for the next visit.
const NORMAL_CUTOFF_DEFAULT = 25;
let normShadeOn = true;
let normLineOn = false;
let normalCutoff = NORMAL_CUTOFF_DEFAULT;
try {
  const saved = Number(localStorage.getItem("audiogramNormalCutoff"));
  if (localStorage.getItem("audiogramNormalCutoff") !== null && validCutoff(saved)) normalCutoff = saved;
  normLineOn = localStorage.getItem("audiogramNormalLine") === "on";
} catch {}

function validCutoff(value) {
  return Number.isFinite(value) && value >= 0 && value <= 60 && value % 5 === 0;
}

function applyNormalRange() {
  [myChart, myChart2, overlayChart].forEach((chart) => {
    const { normAdult, normLine } = chart.options.plugins.annotation.annotations;
    normAdult.yMax = normShadeOn ? normalCutoff : 0;
    normLine.yMin = normLine.yMax = normalCutoff;
    normLine.display = normLineOn;
  });
  // Loss shading fills AC thresholds below the cutoff; the overlay shares
  // these datasets
  shaders.loss_fill_on.target.value = normalCutoff;
  shaders.loss_fill_off.target.value = normalCutoff;
  [myChart, myChart2].forEach((chart) => (chart.config.data.datasets[0].fill.target.value = normalCutoff));
  normal_cutoff.value = normalCutoff;
  normLineOn_button.className = normLineOn ? "toggle-button-enabled" : "toggle-button-disabled";
  normLineOff.className = normLineOn ? "toggle-button-disabled" : "toggle-button-enabled";
  updateCharts();
}

const normLineOn_button = document.getElementById("normLineOn");
function setNormLine(on) {
  normLineOn = on;
  try {
    localStorage.setItem("audiogramNormalLine", on ? "on" : "off");
  } catch {}
  applyNormalRange();
}
normLineOn_button.addEventListener("click", () => setNormLine(true));
normLineOff.addEventListener("click", () => setNormLine(false));

normal_cutoff.addEventListener("change", () => {
  // Typed values snap to the 5 dB grid and stay in range
  const value = Math.min(60, Math.max(0, Math.round(Number(normal_cutoff.value) / 5) * 5));
  normalCutoff = Number.isFinite(value) ? value : NORMAL_CUTOFF_DEFAULT;
  try {
    localStorage.setItem("audiogramNormalCutoff", String(normalCutoff));
  } catch {}
  applyNormalRange();
});

// Sticky cursor strength (Controls), kept for the next visit. It works
// through the crosshair, so it's unavailable while the crosshair is off.
function setSticky(name) {
  const strength = name in STICKY_STRENGTHS ? name : "off";
  setStickyStrength(strength);
  sticky_cursor.value = strength;
  try {
    localStorage.setItem("audiogramStickyCursor", strength);
  } catch {}
}
sticky_cursor.addEventListener("change", () => setSticky(sticky_cursor.value));
try {
  setSticky(localStorage.getItem("audiogramStickyCursor") ?? "off");
} catch {
  setSticky("off");
}

// Crosshair style (Controls): off, subtle or bold, kept for the next visit.
// Sticky cursor works through the crosshair, so it's unavailable while off.
function setCrosshairStyle(name, { remember = true } = {}) {
  const style = name in CROSSHAIR_STYLES || name === "off" ? name : CROSSHAIR_DEFAULT;
  crosshair_style.value = style;
  userPrefs.crosshairStyle = style;
  if (remember) {
    try {
      localStorage.setItem("audiogramCrosshair", style);
    } catch {}
  }
  const on = style !== "off";
  if (on) setCrosshairOptions(style);
  myChart.config.options.plugins.audiogramCrosshair = on && crosshairOptions.audioRight;
  myChart2.config.options.plugins.audiogramCrosshair = on && crosshairOptions.audioLeft;
  overlayChart.config.options.plugins.audiogramCrosshair = on && overlayCrosshair();
  myChart3.config.options.plugins.crosshair = on && crosshairOptions.barRight;
  myChart4.config.options.plugins.crosshair = on && crosshairOptions.barLeft;
  sticky_cursor.disabled = !on;
  updateCharts();
}
crosshair_style.addEventListener("change", () => setCrosshairStyle(crosshair_style.value));

// Count-the-dots speech audibility overlay (see speechDots.js). The charts
// redraw the dots against the current AC thresholds on every update, so
// plotting a threshold immediately changes which dots are audible.
const speechDotsOnButton = document.getElementById("speechDotsOn");
let speechDotsShown = false;
function setSpeechDots(on) {
  speechDotsShown = on;
  myChart.config.options.plugins.speechDots = on ? { ears: ["R"] } : false;
  myChart2.config.options.plugins.speechDots = on ? { ears: ["L"] } : false;
  overlayChart.config.options.plugins.speechDots = on ? { ears: ["R", "L"] } : false;
  speechDotsOnButton.className = on ? "toggle-button-enabled" : "toggle-button-disabled";
  speechDotsOff.className = on ? "toggle-button-disabled" : "toggle-button-enabled";
  speech_dots_button.setAttribute("aria-pressed", String(on));
  try {
    localStorage.setItem("audiogramSpeechDots", on ? "on" : "off");
  } catch {}
  updateCharts();
}
speechDotsOnButton.addEventListener("click", () => setSpeechDots(true));
speechDotsOff.addEventListener("click", () => setSpeechDots(false));
speech_dots_button.addEventListener("click", () => setSpeechDots(!speechDotsShown));

// Audible dot counts (AI %) in the legend, for the report
function fillInSpeechDots() {
  speechDotsLegend.style.display = speechDotsShown ? "table-row" : "none";
  if (!speechDotsShown) return;
  [
    ["R", speech_dots_R],
    ["L", speech_dots_L],
  ].forEach(([ear, cell]) => {
    const count = countAudibleDots(ear);
    cell.textContent = count === null ? "--" : `${count}%`;
  });
}

//**
function calcChange(index, ear) {
  if (ear === "R") {
    if (
      oldAudiogramData.thresh_AC_R[index] === null ||
      audiogramData.thresh_AC_R[index] === null ||
      audiogramData.interOctTested_AC_R[index] === 0
    )
      audiogramData.changeDetails.change_R.splice(index, 1, null);
  }
  if (ear === "L") {
    if (
      oldAudiogramData.thresh_AC_L[index] === null ||
      audiogramData.thresh_AC_L[index] === null ||
      audiogramData.interOctTested_AC_L[index] === 0
    )
      audiogramData.changeDetails.change_L.splice(index, 1, null);
  }

  let threshOld =
    ear === "R" ? oldAudiogramData.thresh_AC_R : oldAudiogramData.thresh_AC_L;
  let threshNew =
    ear === "R" ? audiogramData.thresh_AC_R : audiogramData.thresh_AC_L;
  let change =
    ear === "R"
      ? audiogramData.changeDetails.change_R
      : audiogramData.changeDetails.change_L;
  let newNR =
    ear === "R" ? audiogramData.thresh_NR_R : audiogramData.thresh_NR_L;
  let oldNR =
    ear === "R" ? oldAudiogramData.thresh_NR_R : oldAudiogramData.thresh_NR_L;
  let ioTestNew =
    ear === "R"
      ? audiogramData.interOctTested_AC_R
      : audiogramData.interOctTested_AC_L;
  let ioTestOld =
    ear === "R"
      ? oldAudiogramData.interOctTested_AC_R
      : oldAudiogramData.interOctTested_AC_L;
  let barColors = ear === "R" ? barColors_R : barColors_L;
  let color1 = ear === "R" ? "rgba(255, 0, 0, 0.05)" : "rgba(0, 0, 255, 0.05)";
  let color2 = ear === "R" ? "rgba(255, 0, 0, 0.10)" : "rgba(0, 0, 255, 0.10)";
  let color3 = ear === "R" ? "rgba(255, 0, 0, 0.20)" : "rgba(0, 0, 255, 0.20)";
  let color4 = ear === "R" ? "rgba(255, 0, 0, 0.30)" : "rgba(0, 0, 255, 0.30)";

  if (
    [4, 6, 8, 10].includes(index) &&
    (ioTestOld[index] === 0 || ioTestNew[index] === 0)
  ) {
    change.splice(index, 1, null);
    return;
  }
  if (
    threshNew[index] === null ||
    threshOld[index] === null ||
    newNR[index] !== null ||
    oldNR[index] !== null
  ) {
    change.splice(index, 1, null);
    return;
  } else {
    change.splice(index, 1, threshOld[index] - threshNew[index]);
    change.splice(2, 1, null);
    if (ioTestNew[3] === 0 || ioTestOld[3] === 0) {
      change.splice(4, 1, null);
    }
    if (ioTestNew[5] === 0 || ioTestOld[5] === 0) {
      change.splice(6, 1, null);
    }
    if (ioTestNew[7] === 0 || ioTestOld[7] === 0) {
      change.splice(8, 1, null);
    }
    if (ioTestNew[9] === 0 || ioTestOld[9] === 0) {
      change.splice(10, 1, null);
    }
    if (audiogramData.changeDetails.changeResolution_R === "full") {
      if (Math.abs(threshOld[index] - threshNew[index]) < 10) {
        barColors.splice(index, 1, color1);
      } else if (
        Math.abs(threshOld[index] - threshNew[index]) > 9 &&
        Math.abs(threshOld[index] - threshNew[index]) < 20
      ) {
        barColors.splice(index, 1, color2);
      } else if (
        Math.abs(threshOld[index] - threshNew[index]) > 19 &&
        Math.abs(threshOld[index] - threshNew[index]) < 30
      ) {
        barColors.splice(index, 1, color3);
      } else if (Math.abs(threshOld[index] - threshNew[index]) > 29) {
        barColors.splice(index, 1, color4);
      }
    }
    if (ear === "R") {
      LMH(audiogramData.changeDetails.change_R, "R");
      audiogramData.changeDetails.changePTA_R.splice(
        0,
        1,
        Math.floor(calcPTA(audiogramData.changeDetails.change_R))
      );

      if (audiogramData.changeDetails.changeResolution_R === "lowMidHigh") {
        barColors = barColors_LMH_R;
        const colorThresholds = [10, 20, 30];
        const colors = [color1, color2, color3, color4];

        for (let i = 0; i < audiogramData.changeDetails.LMH_R.length; i++) {
          const value = audiogramData.changeDetails.LMH_R[i];
          let color = color4;

          for (let j = 0; j < colorThresholds.length; j++) {
            if (value < colorThresholds[j]) {
              color = colors[j];
              break;
            }
          }
          barColors.splice(i, 1, color);
          myChart3.config.data.datasets[0].backgroundColor = barColors;
        }
      }
      if (audiogramData.changeDetails.changeResolution_R === "PTA") {
        barColors = barColors_PTA_R;
        const colorThresholds = [10, 20, 30];
        const colors = [color1, color2, color3, color4];

        for (let i = 0; i < colorThresholds.length; i++) {
          if (audiogramData.changeDetails.changePTA_R[0] < colorThresholds[i]) {
            barColors.splice(0, 1, colors[i]);
            break;
          }
        }
        myChart3.config.data.datasets[0].backgroundColor = barColors;
      }
    }
    if (ear === "L") {
      LMH(audiogramData.changeDetails.change_L, "L");
      audiogramData.changeDetails.changePTA_L.splice(
        0,
        1,
        Math.floor(calcPTA(audiogramData.changeDetails.change_L))
      );

      if (audiogramData.changeDetails.changeResolution_L === "lowMidHigh") {
        barColors = barColors_LMH_L;
        const colorThresholds = [10, 20, 30];
        const colors = [color1, color2, color3, color4];

        for (let i = 0; i < audiogramData.changeDetails.LMH_L.length; i++) {
          const value = audiogramData.changeDetails.LMH_L[i];
          let color = color4;

          for (let j = 0; j < colorThresholds.length; j++) {
            if (value < colorThresholds[j]) {
              color = colors[j];
              break;
            }
          }
          barColors.splice(i, 1, color);
          myChart4.config.data.datasets[0].backgroundColor = barColors;
        }
      }
      if (audiogramData.changeDetails.changeResolution_L === "PTA") {
        barColors = barColors_PTA_L;
        const colorThresholds = [10, 20, 30];
        const colors = [color1, color2, color3, color4];

        for (let i = 0; i < colorThresholds.length; i++) {
          if (audiogramData.changeDetails.changePTA_L[0] < colorThresholds[i]) {
            barColors.splice(0, 1, colors[i]);
            break;
          }
        }
        myChart4.config.data.datasets[0].backgroundColor = barColors;
      }
    }
    updateCharts();
  }
}

let transducer = "AC";
//----sets AC BC toggle to AC when load.

export const options_R = createOptionsR(prepareMovement);
export const options_L = createOptionsL(prepareMovement);

// With the EHF slots showing, the split charts' slots are narrower than the
// masking and NR buttons' fixed spacing, so each ear's buttons are placed
// from its chart's x scale instead (as on the overlay chart).
[["R", options_R], ["L", options_L]].forEach(([ear, config]) => {
  config.plugins.push({
    id: "split-button-rows",
    afterLayout(chart) {
      document
        .querySelectorAll(`.button-row-container [data-ear="${ear}"][data-index]`)
        .forEach((button) => {
          const x = chart.scales.x.getPixelForValue(Number(button.dataset.index));
          button.style.setProperty("--x-split", `${x}px`);
        });
    },
  });
});

const ctx = document.getElementById("audiogram_R").getContext("2d");
const myChart = new Chart(ctx, options_R);

const ctx2 = document.getElementById("audiogram_L").getContext("2d");
const myChart2 = new Chart(ctx2, options_L);

// Overlay view: both ears on one chart, plotting into the selected ear
let overlayEar = "R";
const OVERLAY_L_OFFSET = options_R.data.datasets.length;
const GHOST_DATASET = 5;
const overlayCanvas = document.getElementById("audiogram_overlay");
const overlayConfig = createOptionsOverlay(
  prepareMovement,
  () => overlayEar,
  options_R,
  options_L
);
overlayConfig.plugins.push({
  id: "overlay-button-rows",
  afterLayout: placeOverlayButtons,
});
const overlayChart = new Chart(overlayCanvas.getContext("2d"), overlayConfig);

// The overlay chart is bigger than the split charts, so its masking and NR
// buttons are placed from its x scale rather than by fixed spacing.
function placeOverlayButtons(chart) {
  document
    .querySelectorAll(".button-row-container [data-index]")
    .forEach((button) => {
      const x = chart.scales.x.getPixelForValue(Number(button.dataset.index));
      button.style.setProperty("--x", `${x}px`);
    });
}
// The other-ear ghost is redundant when both ears are on the chart
overlayChart.hide(GHOST_DATASET);
overlayChart.hide(GHOST_DATASET + OVERLAY_L_OFFSET);

function overlayCrosshair() {
  return overlayEar === "R"
    ? crosshairOptions.audioRight
    : crosshairOptions.audioLeft;
}

// Shows or hides one dataset (indexed as on a single ear's chart) on every
// audiogram. The overlay holds the right ear's datasets, then the left's.
function setDatasetVisible(index, visible) {
  [myChart, myChart2].forEach((chart) =>
    visible ? chart.show(index) : chart.hide(index)
  );
  const showOnOverlay = visible && index !== GHOST_DATASET;
  [index, index + OVERLAY_L_OFFSET].forEach((i) =>
    showOnOverlay ? overlayChart.show(i) : overlayChart.hide(i)
  );
}

function selectOverlayEar(ear) {
  overlayEar = ear;
  ear_R_button.className = ear === "R" ? "button_U" : "button_T";
  ear_L_button.className = ear === "L" ? "button_U" : "button_T";
  if (userPrefs.crosshairStyle !== "off") {
    overlayChart.config.options.plugins.audiogramCrosshair = overlayCrosshair();
  }
  overlayChart.update("none");
  refreshPlotCursor({ overlayEar: ear });
}
ear_R_button.addEventListener("click", () => selectOverlayEar("R"));
ear_L_button.addEventListener("click", () => selectOverlayEar("L"));

function setOverlayView(on) {
  document.querySelector(".grid-container").classList.toggle("overlay", on);
  document.querySelectorAll("[data-view]").forEach((button) => {
    const pressed = (button.dataset.view === "overlay") === on;
    button.setAttribute("aria-pressed", String(pressed));
  });
  try {
    localStorage.setItem("audiogramView", on ? "overlay" : "split");
  } catch {}
}
document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () =>
    setOverlayView(button.dataset.view === "overlay")
  );
});

// Extended high frequencies (10k to 16k Hz): three more slots right of 8000.
// They show while the EHF toggle is on or any EHF result exists, so plotted
// results can't be hidden by accident. The charts widen by those slots, as
// far as the page allows (the split pair must still fit side by side).
let ehfChosen = false;
let ehfShown = false;
const ehfCharts = [myChart, myChart2, overlayChart];
const ehfBaseSizes = new Map();

function hasEHF() {
  const current = ["R", "L"].flatMap((ear) =>
    ["thresh_AC", "thresh_NR", "thresh_Aided", "thresh_NR_Aided"].map(
      (key) => audiogramData[`${key}_${ear}`]
    )
  );
  const previous = ["thresh_AC_R", "thresh_AC_L", "thresh_NR_R", "thresh_NR_L"].map(
    (key) => oldAudiogramData[key]
  );
  return [...current, ...previous].some((array) =>
    array.slice(N_STANDARD).some((value) => value !== null && value !== undefined)
  );
}

// Called from updateCharts, so the zone appears as soon as EHF data exists
function syncEHF() {
  const locked = hasEHF();
  if (locked) ehfChosen = true;
  document.querySelectorAll("[data-ehf]").forEach((button) => {
    const on = button.dataset.ehf === "on";
    button.setAttribute("aria-pressed", String(on === ehfChosen));
    button.disabled = !on && locked;
    if (!on) button.title = locked ? "Clear the 10k to 16k results to hide them" : "";
  });
  if (ehfChosen === ehfShown) return;
  ehfShown = ehfChosen;

  const grid = document.querySelector(".grid-container");
  grid.classList.toggle("ehf", ehfShown);
  ehfCharts.forEach((chart) => {
    if (!ehfBaseSizes.has(chart)) {
      const { x } = chart.scales;
      ehfBaseSizes.set(chart, {
        width: parseFloat(chart.canvas.style.width),
        height: parseFloat(chart.canvas.style.height),
        slot: x.getPixelForValue(1) - x.getPixelForValue(0),
        rightRoom: chart.width - chart.chartArea.right,
      });
    }
    const { width, height, slot, rightRoom } = ehfBaseSizes.get(chart);
    chart.data.labels = ehfShown ? hzWithEHF : bigHz;
    const { annotations } = chart.options.plugins.annotation;
    annotations.ehfZone.display = ehfShown;
    annotations.ehfLabel.display = ehfShown;
    // PTA labels sit just past the last slot
    Object.keys(annotations)
      .filter((key) => key.startsWith("labelPTA"))
      .forEach((key) => (annotations[key].xValue = chart.data.labels.length - 1));
    // Widen by the new slots, but the split charts must still fit side by
    // side in the card; they trim the gap beside the dB labels to make room.
    const split = chart !== overlayChart;
    const cardWidth = chart.canvas.closest(".report-section").clientWidth;
    const maxWidth = split ? Math.floor(cardWidth / 2) : cardWidth;
    const extra = (N_FREQ - N_STANDARD) * slot;
    const newWidth = ehfShown ? Math.min(Math.round(width + extra), maxWidth) : width;
    if (split) chart.options.scales.y.ticks.padding = ehfShown ? 12 : 20;
    // Chart.js leaves room right of the plot for half the last x label, and
    // "16k" is narrower than "8000", so keep the room the PTA label needs
    chart.options.layout.padding = ehfShown ? { right: rightRoom } : 0;
    chart.canvas.style.width = `${newWidth}px`;
    chart.resize(newWidth, height);
  });
  grid.style.setProperty("--overlay-width", overlayChart.canvas.style.width);
  grid.style.setProperty("--split-width", myChart.canvas.style.width);
}
document.querySelectorAll("[data-ehf]").forEach((button) => {
  button.addEventListener("click", () => {
    ehfChosen = button.dataset.ehf === "on";
    updateCharts();
  });
});

// Masking assistant: highlights AC thresholds at risk of cross-hearing for
// the selected transducer's interaural attenuation (see maskingAssistant.js)
initMaskingAssistant([myChart, myChart2, overlayChart], updateCharts);

const ctx3 = document.getElementById("change_R").getContext("2d");
const myChart3 = new Chart(ctx3, options_bar_R);

const ctx4 = document.getElementById("change_L").getContext("2d");
const myChart4 = new Chart(ctx4, options_bar_L);

change_R.addEventListener("click", function (evt) {
  changeResolution();
});

const legendHidden = { AC: false, BC: false, NR: false, previous: false, Aided: false };

function toggleLegendCategory(category) {
  legendHidden[category] = !legendHidden[category];
  const hidden = legendHidden[category];

  const setVisibility = (datasets) => {
    datasets.forEach((i) => setDatasetVisible(i, !hidden));
  };

  if (category === "AC") {
    setVisibility([0]);
    ACnormal.classList.toggle("legend-row-hidden", hidden);
    ACmasked.classList.toggle("legend-row-hidden", hidden);
  } else if (category === "BC") {
    setVisibility([1]);
    BCnormal.classList.toggle("legend-row-hidden", hidden);
    BCmasked.classList.toggle("legend-row-hidden", hidden);
  } else if (category === "NR") {
    setVisibility([2, 3, 4]);
    NR.classList.toggle("legend-row-hidden", hidden);
  } else if (category === "previous") {
    setVisibility([6]);
    previousLegend.classList.toggle("legend-row-hidden", hidden);
  } else if (category === "Aided") {
    setVisibility([7, 8, 9]);
    AidedLegend.classList.toggle("legend-row-hidden", hidden);
  }
}

document.querySelectorAll(".legend-label[data-category]").forEach((td) => {
  td.addEventListener("click", () =>
    toggleLegendCategory(td.dataset.category)
  );
});
change_L.addEventListener("click", function (evt) {
  changeResolution();
});

function download_image() {
  const canvas = document.getElementById("audiogram_R");
  const image = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  const fileName = "Audiogram " + new Date().toLocaleTimeString();
  link.download = fileName + ".png";
  link.href = image;
  link.click();
}
mask_right.addEventListener("click", maskAll);
mask_left.addEventListener("click", maskAll);
function maskAll() {
  const ear = this.id === "mask_right" ? "R" : "L";
  const rightSymbol =
    audiogramData.maskAll_AC_R_L_BC_R_L[0] === 0
      ? ["triangle", 1]
      : ["circle", 0];
  const leftSymbol =
    audiogramData.maskAll_AC_R_L_BC_R_L[1] === 0
      ? ["rect", 1]
      : ["crossRot", 0];
  const rightBC =
    audiogramData.maskAll_AC_R_L_BC_R_L[2] === 0 ? [BC_R_M, 1] : [BC_R, 0];
  const leftBC =
    audiogramData.maskAll_AC_R_L_BC_R_L[3] === 0 ? [BC_L_M, 1] : [BC_L, 0];

  //flip the maskAll flag before mutating the symbols array
  if (transducer === "AC" && ear === "R") {
    audiogramData.maskAll_AC_R_L_BC_R_L.splice(0, 1, rightSymbol[1]);
  } else if (transducer === "AC" && ear === "L") {
    audiogramData.maskAll_AC_R_L_BC_R_L.splice(1, 1, leftSymbol[1]);
  } else if (transducer === "BC" && ear === "R") {
    audiogramData.maskAll_AC_R_L_BC_R_L.splice(2, 1, rightBC[1]);
  } else if (transducer === "BC" && ear === "L") {
    audiogramData.maskAll_AC_R_L_BC_R_L.splice(3, 1, leftBC[1]);
  }
  //mutate the array
  if (transducer === "AC" && ear === "R") {
    audiogramData.symbols_R.forEach(function (part, index, theArray) {
      audiogramData.symbols_R[index] = rightSymbol[0];
    });
  } else if (transducer === "AC" && ear === "L") {
    audiogramData.symbols_L.forEach(function (part, index, theArray) {
      audiogramData.symbols_L[index] = leftSymbol[0];
    });
  } else if (transducer === "BC" && ear === "R") {
    audiogramData.symbols_BC_R.forEach(function (part, index, theArray) {
      audiogramData.symbols_BC_R[index] = rightBC[0];
    });
  } else if (transducer === "BC" && ear === "L") {
    audiogramData.symbols_BC_L.forEach(function (part, index, theArray) {
      audiogramData.symbols_BC_L[index] = leftBC[0];
    });
  }
  updateCharts();
}

// NR All: if the ear has any regular responses on the current transducer,
// mark every tested point NR; otherwise turn every NR point back into a
// regular threshold at the same level.
NR_all_right.addEventListener("click", nrAll);
NR_all_left.addEventListener("click", nrAll);
function nrAll() {
  const ear = this.id === "NR_all_right" ? "R" : "L";
  const data = {
    AC: {
      thresh: audiogramData[`thresh_AC_${ear}`],
      NR: audiogramData[`thresh_NR_${ear}`],
      IO: audiogramData[`interOctTested_AC_${ear}`],
    },
    Aided: {
      thresh: audiogramData[`thresh_Aided_${ear}`],
      NR: audiogramData[`thresh_NR_Aided_${ear}`],
      IO: audiogramData[`interOctTested_Aided_${ear}`],
    },
  };
  const indices = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

  if (transducer === "BC") {
    const thresh = audiogramData[`thresh_BC_${ear}`];
    const sizeNR = audiogramData[`pointSize_NR_BC_${ear}`];
    const tested = indices.filter((i) => thresh[i] !== null && thresh[i] !== undefined);
    const anyRegular = tested.some((i) => sizeNR[i] !== 10);
    tested.forEach((i) => {
      if (anyRegular) sizeNR.splice(i, 1, 10);
      else moveIt(i, thresh[i], ear);
    });
    updateCharts();
    return;
  }

  const { thresh, NR, IO } = data[transducer];
  const regular = indices.filter((i) => thresh[i] !== null && IO[i] !== 0);
  if (regular.length > 0) {
    regular.forEach((i) => setNR.call({ dataset: { index: String(i), ear } }));
  } else {
    indices
      .filter((i) => NR[i] !== null && NR[i] !== undefined)
      .forEach((i) => moveIt(i, NR[i], ear));
  }
}

// Masking / NR toolbar pills open their <details> panel
document.querySelectorAll("[data-toggle-panel]").forEach((button) => {
  const panel = document.getElementById(button.dataset.togglePanel);
  button.addEventListener("click", () => {
    panel.open = !panel.open;
  });
  panel.addEventListener("toggle", () => {
    button.setAttribute("aria-expanded", String(panel.open));
  });
});

copy_ear_right.addEventListener("click", copyEar);
copy_ear_left.addEventListener("click", copyEar);
function copyEar() {
  // Back to plotting first, so the transducer being copied shows as selected
  // while the confirm dialog is up
  setPen(false);
  let ear;
  if (this.id === "copy_ear_right") {
    ear = "R";
  } else {
    ear = "L";
  }
  const copyAlertMessage = `Are you sure you want to copy ${
    ear === "R" ? "right" : "left"
  } ${transducer} to ${ear === "R" ? "left" : "right"} ${transducer}?`;
  if (!confirm(copyAlertMessage)) return;

  const from = ear;
  const to = ear === "R" ? "L" : "R";
  // Arrays that make up one ear's data for each transducer
  const keysByTransducer = {
    AC: (e) => [
      `thresh_AC_${e}`,
      `pointSize_AC_${e}`,
      `pointSize_hover_AC_${e}`,
      `pointSize_NR_${e}`,
      `thresh_NR_${e}`,
      `interOctTested_AC_${e}`,
    ],
    BC: (e) => [`thresh_BC_${e}`, `pointSize_NR_BC_${e}`, `thresh_NR_BC_${e}`],
    Aided: (e) => [
      `thresh_Aided_${e}`,
      `pointSize_Aided_${e}`,
      `pointSize_NR_Aided_${e}`,
      `thresh_NR_Aided_${e}`,
      `interOctTested_Aided_${e}`,
    ],
  };
  const sourceKeys = keysByTransducer[transducer](from);
  const targetKeys = keysByTransducer[transducer](to);
  sourceKeys.forEach((key, i) => {
    const target = audiogramData[targetKeys[i]];
    target.splice(0, target.length, ...audiogramData[key]);
  });

  if (ear === "R" && transducer === "AC") {
    audiogramData.symbols_L.forEach(function (part, index, theArray) {
      if (audiogramData.symbols_R[index] === "triangle") {
        audiogramData.symbols_L[index] = "rect";
      } else {
        audiogramData.symbols_L[index] = "crossRot";
      }
    });
  }
  if (ear === "L" && transducer === "AC") {
    audiogramData.symbols_R.forEach(function (part, index, theArray) {
      if (audiogramData.symbols_L[index] === "rect") {
        audiogramData.symbols_R[index] = "triangle";
      } else {
        audiogramData.symbols_R[index] = "circle";
      }
    });
  }
  if (ear === "R" && transducer === "BC") {
    audiogramData.symbols_BC_L.forEach(function (part, index, theArray) {
      if (audiogramData.symbols_BC_R[index] === BC_R_M) {
        audiogramData.symbols_BC_L[index] = BC_L_M;
      } else {
        audiogramData.symbols_BC_L[index] = BC_L;
      }
    });
  }
  if (ear === "L" && transducer === "BC") {
    audiogramData.symbols_BC_R.forEach(function (part, index, theArray) {
      if (audiogramData.symbols_BC_L[index] === BC_L_M) {
        audiogramData.symbols_BC_R[index] = BC_R_M;
      } else {
        audiogramData.symbols_BC_R[index] = BC_R;
      }
    });
  }
  if (transducer === "AC") {
    for (let i = 0; i < N_FREQ; i++) calcChange(i, to);
    refreshPTA();
    annotatePTA();
  }
  updateCharts();
}

//fx used to handle freq between 250 and 500. Takes input and returns 375 interpolation if valid. The calling script does the splice.
function nonFreq(a, b, ear) {
  if (transducer === "AC" || transducer === "Aided") {
    if (ear === "R") {
      if (a === null || b === null) {
        return null;
      } else return (a + b) / 2;
    } else if (ear === "L") {
      if (a === null || b === null) {
        return null;
      } else return (a + b) / 2;
    }
  }
}
AC_button.addEventListener("click", toggleTransducer);
BC_button.addEventListener("click", toggleTransducer);
aided_button.addEventListener("click", toggleTransducer);
// Picking a transducer goes back to plotting
[AC_button, BC_button, aided_button].forEach((button) =>
  button.addEventListener("click", () => setPen(false))
);
function toggleTransducer(initialState) {
  document.getElementById("AC_button").className = "button_T";
  document.getElementById("BC_button").className = "button_T";
  document.getElementById("aided_button").className = "button_T";
  if (initialState === "AC" || this.id === "AC_button") {
    transducer = "AC";
    document.getElementById("AC_button").className = "button_U";
  } else if (this.id === "BC_button") {
    transducer = "BC";
    document.getElementById("BC_button").className = "button_U";
  } else if (this.id === "aided_button") {
    transducer = "Aided";
    document.getElementById("aided_button").className = "button_U";
  }
  refreshPlotCursor({ transducer });
}

const maskingBtns = document.querySelectorAll("[data-masking]");
maskingBtns.forEach((btn) => {
  btn.addEventListener("click", setMask);
});

function setMask() {
  const ear = this.dataset.ear;
  const index = this.dataset.index;
  if (ear === "R" && transducer === "AC") {
    if (audiogramData.symbols_R[index] === "circle") {
      audiogramData.symbols_R.splice(index, 1, "triangle");
    } else {
      audiogramData.symbols_R.splice(index, 1, "circle");
    }
  } else if (ear === "L" && transducer === "AC") {
    if (audiogramData.symbols_L[index] === "crossRot") {
      audiogramData.symbols_L.splice(index, 1, "rect");
    } else {
      audiogramData.symbols_L.splice(index, 1, "crossRot");
    }
  } else if (ear === "R" && transducer === "BC") {
    if (audiogramData.symbols_BC_R[index] === BC_R) {
      audiogramData.symbols_BC_R.splice(index, 1, BC_R_M);
    } else {
      audiogramData.symbols_BC_R.splice(index, 1, BC_R);
    }
  } else if (ear === "L" && transducer === "BC") {
    if (audiogramData.symbols_BC_L[index] === BC_L) {
      audiogramData.symbols_BC_L.splice(index, 1, BC_L_M);
    } else {
      audiogramData.symbols_BC_L.splice(index, 1, BC_L);
    }
  }
  updateCharts();
}
secondary_data.addEventListener("change", toggleData);
//used for toggling old threshold curve and or for ghost ears
function toggleData() {
  const selectedValue = secondary_data.value;
  if (selectedValue === "None") {
    setDatasetVisible(5, false);
    setDatasetVisible(6, false);
    previousLegend.style.display = "none";
    return;
  }
  if (selectedValue === "Prev. Results") {
    //previous is visible
    setDatasetVisible(5, false);
    setDatasetVisible(6, true);
    previousLegend.style.display = "table-row";
  }
  if (selectedValue === "Other Ear") {
    setDatasetVisible(6, false);
    setDatasetVisible(5, true);
    previousLegend.style.display = "none";
  }
}

function calcChangeOnLoad() {
  for (let i = 0; i < audiogramData.thresh_AC_R.length; i++) {
    calcChange(i, "R");
  }
  for (let i = 0; i < audiogramData.thresh_AC_L.length; i++) {
    calcChange(i, "L");
  }
}

calcChangeOnLoad();

function reduceOldPointSizes() {
  for (let i = 0; i < oldAudiogramData.pointSize_AC_R.length; i++) {
    if (oldAudiogramData.pointSize_AC_R[i] === null) {
    } else {
      oldAudiogramData.pointSize_AC_R.splice(i, 1, 2);
    }
  }
  for (let i = 0; i < oldAudiogramData.pointSize_AC_L.length; i++) {
    if (oldAudiogramData.pointSize_AC_L[i] === null) {
    } else {
      oldAudiogramData.pointSize_AC_L.splice(i, 1, 2);
    }
  }
}
reduceOldPointSizes();

let annotatePTApref = "on";
annotatePTAon.addEventListener("click", annotatePTA);
annotatePTAoff.addEventListener("click", annotatePTA);
function annotatePTA() {
  updateSpeechPTA(audiogramData.PTA_R, audiogramData.PTA_L, ptaMark());
  if (this == annotatePTAon) {
    annotatePTApref = "on";
  }
  if (this == annotatePTAoff) {
    annotatePTApref = "off";
  }
  if (this) {
    annotatePTAon.removeAttribute("class");
    annotatePTAoff.removeAttribute("class");
    if (annotatePTApref === "off") {
      annotatePTAon.classList.add("toggle-button-disabled");
      annotatePTAoff.classList.add("toggle-button-enabled");
    } else {
      annotatePTAon.classList.add("toggle-button-enabled");
      annotatePTAoff.classList.add("toggle-button-disabled");
    }
  }

  if (annotatePTApref === "off") {
    myChart.options.plugins.annotation.annotations.labelPTA.display = false;
    myChart2.options.plugins.annotation.annotations.labelPTA.display = false;
    overlayChart.options.plugins.annotation.annotations.labelPTA_R.display = false;
    overlayChart.options.plugins.annotation.annotations.labelPTA_L.display = false;
    aidedPTALabels().forEach(({ label }) => (label.display = false));
    showPTALegend(false);
    updateCharts();
    return;
  }

  const labelR = myChart.options.plugins.annotation.annotations.labelPTA;
  const labelL = myChart2.options.plugins.annotation.annotations.labelPTA;
  const title = "PTA" + ptaMark();

  if (audiogramData.PTA_R === undefined) {
    labelR.display = false;
  } else {
    labelR.yValue = audiogramData.PTA_R;
    labelR.content = [title, String(Math.round(audiogramData.PTA_R))];
    labelR.display = true;
  }
  if (audiogramData.PTA_L === undefined) {
    labelL.display = false;
  } else {
    labelL.yValue = audiogramData.PTA_L;
    labelL.content = [title, String(Math.round(audiogramData.PTA_L))];
    labelL.display = true;
  }
  showPTALegend(labelR.display || labelL.display);

  // Overlay: the same labels on one chart, nudged apart when the PTAs are close
  const overlayLabels = overlayChart.options.plugins.annotation.annotations;
  const gap = audiogramData.PTA_L - audiogramData.PTA_R;
  const nudge = Math.abs(gap) < 12 ? (gap >= 0 ? 13 : -13) : 0;
  [
    [overlayLabels.labelPTA_R, labelR, -nudge],
    [overlayLabels.labelPTA_L, labelL, nudge],
  ].forEach(([label, source, yAdjust]) => {
    label.display = source.display;
    label.yValue = source.yValue;
    label.content = source.content;
    label.yAdjust = yAdjust;
  });

  // Aided PTA: each chart places its aided labels after the PTA labels, and
  // hides one while it would overlap a label already there
  const aidedPTA = {
    R: calcPTA(audiogramData.thresh_Aided_R, audiogramData.interOctTested_Aided_R),
    L: calcPTA(audiogramData.thresh_Aided_L, audiogramData.interOctTested_Aided_L),
  };
  const placed = new Map([
    [myChart, [labelR]],
    [myChart2, [labelL]],
    [overlayChart, [overlayLabels.labelPTA_R, overlayLabels.labelPTA_L]],
  ]);
  aidedPTALabels().forEach(({ chart, ear, label }) => {
    const pta = aidedPTA[ear];
    label.yAdjust = 0;
    if (pta === undefined) {
      label.display = false;
      return;
    }
    label.yValue = pta;
    // The mark goes on the number: "Aided*" wouldn't fit beside the plot
    label.content = ["Aided", Math.round(pta) + ptaMark()];
    const others = placed.get(chart).filter((other) => other.display);
    label.display = others.every((other) => labelGap(chart, label, other) >= PTA_LABEL_HEIGHT);
    if (label.display) others.push(label);
    placed.set(chart, others);
  });
  updateCharts();
}

// Room each two-line PTA label needs, in screen pixels, to read cleanly
const PTA_LABEL_HEIGHT = 26;

function aidedPTALabels() {
  const split = (chart, ear) => ({ chart, ear, label: chart.options.plugins.annotation.annotations.labelPTA_Aided });
  const overlay = (ear) => ({
    chart: overlayChart,
    ear,
    label: overlayChart.options.plugins.annotation.annotations[`labelPTA_Aided_${ear}`],
  });
  return [split(myChart, "R"), split(myChart2, "L"), overlay("R"), overlay("L")];
}

// Vertical distance between two labels on screen, on the chart they're on
function labelGap(chart, a, b) {
  const { y } = chart.scales;
  const pxPerDb = Math.abs(y.getPixelForValue(1) - y.getPixelForValue(0)) || 350 / 130;
  return Math.abs((a.yValue - b.yValue) * pxPerDb + (a.yAdjust ?? 0) - (b.yAdjust ?? 0));
}

function LMH(array, ear) {
  const targetLMH =
    ear === "R"
      ? audiogramData.changeDetails.LMH_R
      : audiogramData.changeDetails.LMH_L;

  if (array[1] === null || array[3] === null) {
    targetLMH.splice(0, 1, null);
  } else {
    targetLMH.splice(0, 1, Math.floor((array[1] + array[3]) / 2));
  }
  if (array[5] === null || array[7] === null) {
    targetLMH.splice(1, 1, null);
  } else {
    targetLMH.splice(1, 1, Math.floor((array[5] + array[7]) / 2));
  }
  if (array[9] === null || array[11] === null) {
    targetLMH.splice(2, 1, null);
  } else {
    targetLMH.splice(2, 1, Math.floor((array[9] + array[11]) / 2));
  }
}

function barTint(ear, value) {
  const rgb = ear === "R" ? "255, 0, 0" : "0, 0, 255";
  const size = Math.abs(value);
  const alpha = size < 10 ? 0.05 : size < 20 ? 0.1 : size < 30 ? 0.2 : 0.3;
  return `rgba(${rgb}, ${alpha})`;
}

function hasAnyThreshold(...arrays) {
  return arrays.some((array) => array.some((value) => value !== null && value !== undefined));
}

function compareAvailable(compare) {
  if (compare === "previous") {
    return hasAnyThreshold(
      oldAudiogramData.thresh_AC_R,
      oldAudiogramData.thresh_AC_L,
      oldAudiogramData.thresh_NR_R,
      oldAudiogramData.thresh_NR_L
    );
  }
  // aided: either ear has both unaided and aided thresholds
  return ["R", "L"].some(
    (ear) =>
      hasAnyThreshold(audiogramData[`thresh_AC_${ear}`], audiogramData[`thresh_NR_${ear}`]) &&
      hasAnyThreshold(audiogramData[`thresh_Aided_${ear}`], audiogramData[`thresh_NR_Aided_${ear}`])
  );
}

// Aided benefit = unaided AC minus aided, so positive means aided is better.
// Frequencies missing either threshold, or an untested inter-octave, are skipped.
function calcAidedBenefit(ear) {
  const unaided = audiogramData[`thresh_AC_${ear}`];
  const aided = audiogramData[`thresh_Aided_${ear}`];
  const ioUnaided = audiogramData[`interOctTested_AC_${ear}`];
  const ioAided = audiogramData[`interOctTested_Aided_${ear}`];
  const benefit = aidedBenefit[ear];
  for (let i = 0; i < 12; i++) {
    const comparable =
      i !== 2 && unaided[i] !== null && aided[i] !== null && ioUnaided[i] !== 0 && ioAided[i] !== 0;
    benefit.full.splice(i, 1, comparable ? unaided[i] - aided[i] : null);
  }
  const average = (a, b) => (a === null || b === null ? null : Math.floor((a + b) / 2));
  const f = benefit.full;
  benefit.lowMidHigh.splice(0, 3, average(f[1], f[3]), average(f[5], f[7]), average(f[9], f[11]));
  const pta = calcPTA(f);
  benefit.PTA.splice(0, 1, pta === undefined ? null : Math.floor(pta));
}

function barTitle() {
  if (barState.compare === "previous") {
    const date = oldAudiogramData.DateOfTest;
    return `Change vs. ${date ? date : "previous"}${BAR_SUFFIX[barState.resolution]}`;
  }
  if (barState.compare === "aided") return `Aided benefit${BAR_SUFFIX[barState.resolution]}`;
  return "No comparison available";
}

function barSeries(ear) {
  const res = barState.resolution;
  const details = audiogramData.changeDetails;
  if (barState.compare === "previous") {
    const data = { full: details[`change_${ear}`].slice(0, N_STANDARD), lowMidHigh: details[`LMH_${ear}`], PTA: details[`changePTA_${ear}`] }[res];
    const colors = {
      full: ear === "R" ? barColors_R : barColors_L,
      lowMidHigh: ear === "R" ? barColors_LMH_R : barColors_LMH_L,
      PTA: ear === "R" ? barColors_PTA_R : barColors_PTA_L,
    }[res];
    return [data, colors];
  }
  if (barState.compare === "aided") {
    const data = aidedBenefit[ear][res];
    return [data, data.map((value) => (value === null ? null : barTint(ear, value)))];
  }
  return [[], []];
}

// Picks the comparison (the user's choice if still available, otherwise
// previous, then aided) and points both charts at the right series.
// Called from updateCharts, so it stays current as thresholds change.
function refreshBarCharts() {
  calcAidedBenefit("R");
  calcAidedBenefit("L");
  // Once both unaided and aided thresholds are on the chart, show the aided
  // benefit; the user can still pick Previous afterwards
  const aidedAvailable = compareAvailable("aided");
  if (aidedAvailable && !barState.aidedAvailable) barState.chosenCompare = "aided";
  barState.aidedAvailable = aidedAvailable;
  const order = [barState.chosenCompare, "previous", "aided"].filter(Boolean);
  barState.compare = order.find(compareAvailable) ?? null;

  // calcChange colors L/M/H and PTA bars only when it sees those modes
  const changeMode = barState.compare === "previous" ? barState.resolution : "full";
  audiogramData.changeDetails.changeResolution_R = changeMode;
  audiogramData.changeDetails.changeResolution_L = changeMode;

  [["R", myChart3], ["L", myChart4]].forEach(([ear, chart]) => {
    const [data, colors] = barSeries(ear);
    chart.config.data.datasets[0].data = data;
    chart.config.data.datasets[0].backgroundColor = colors;
    chart.config.data.labels = BAR_LABELS[barState.resolution];
    document.getElementById(`bar_title_${ear}`).textContent = barTitle();
  });

  // Both charts share one symmetric y range: the usual +/-60 dB, widened in
  // 10 dB steps only when a bar on either chart would run past it
  const largest = Math.max(
    0,
    ...[myChart3, myChart4].flatMap((chart) =>
      chart.config.data.datasets[0].data.filter((v) => v !== null).map(Math.abs)
    )
  );
  const limit = Math.max(BAR_Y_LIMIT, Math.ceil(largest / 10) * 10);
  [myChart3, myChart4].forEach((chart) => {
    chart.options.scales.y.min = -limit;
    chart.options.scales.y.max = limit;
  });

  document.querySelectorAll("[data-bar-compare]").forEach((button) => {
    const value = button.dataset.barCompare;
    button.disabled = !compareAvailable(value);
    button.setAttribute("aria-pressed", String(value === barState.compare));
  });
  document.querySelectorAll("[data-bar-resolution]").forEach((button) => {
    button.disabled = barState.compare === null;
    button.setAttribute("aria-pressed", String(button.dataset.barResolution === barState.resolution));
  });
}

function setBarView({ compare, resolution }) {
  if (compare) barState.chosenCompare = compare;
  if (resolution) barState.resolution = resolution;
  // calcChange fills the L/M/H and PTA bar colors for the previous comparison
  if (resolution) calcChangeOnLoad();
  updateCharts();
}

function changeResolution() {
  const order = ["full", "lowMidHigh", "PTA"];
  setBarView({ resolution: order[(order.indexOf(barState.resolution) + 1) % order.length] });
}

document.querySelectorAll("[data-bar-compare]").forEach((button) => {
  button.addEventListener("click", () => setBarView({ compare: button.dataset.barCompare }));
});
document.querySelectorAll("[data-bar-resolution]").forEach((button) => {
  button.addEventListener("click", () => setBarView({ resolution: button.dataset.barResolution }));
});
refreshBarCharts();

refreshPTA();
updateSpeechPTA(audiogramData.PTA_R, audiogramData.PTA_L, ptaMark());

oldAudiogramData.PTA_R = calcPTA(oldAudiogramData.thresh_AC_R, oldAudiogramData.interOctTested_AC_R);
oldAudiogramData.PTA_L = calcPTA(oldAudiogramData.thresh_AC_L, oldAudiogramData.interOctTested_AC_L);

function fillInLegendPrevDate() {
  if (
    oldAudiogramData.DateOfTest === null ||
    oldAudiogramData.DateOfTest === ""
  ) {
    return;
  }
  // The row shows only while the previous results are on the chart
  if (secondary_data.value === "Prev. Results") previousLegend.style.display = "table-row";
  previous_dateContent.innerText = "Previous " + oldAudiogramData.DateOfTest;
}

function fillInLegend() {
  //stops function if legend is full.
  if (
    audiogramData.legend.ACunmasked === "show" &&
    audiogramData.legend.ACmasked === "show" &&
    audiogramData.legend.BCunmasked === "show" &&
    audiogramData.legend.BCmasked === "show" &&
    audiogramData.legend.NR === "show" &&
    audiogramData.legend.Aided === "show"
  ) {
    return;
  }

  if (audiogramData.legend.ACunmasked !== "show") {
    //set legend table rows to show if the category has been tested.
    const any_R_AC = audiogramData.thresh_AC_R.filter(
      (thresh) => thresh !== null
    );
    const any_L_AC = audiogramData.thresh_AC_L.filter(
      (thresh) => thresh !== null
    );

    if (any_R_AC.length > 0 || any_L_AC.length > 0) {
      audiogramData.legend.ACunmasked = "show";
      ACnormal.style.display = "table-row";
    }
  }
  if (audiogramData.legend.ACmasked !== "show") {
    const any_RmaskedAC = audiogramData.symbols_R.filter(
      (symbol) => symbol === "triangle"
    );
    const any_LmaskedAC = audiogramData.symbols_L.filter(
      (symbol) => symbol === "rect"
    );

    if (any_RmaskedAC.length > 0 || any_LmaskedAC.length > 0) {
      audiogramData.legend.ACmasked = "show";
      ACmasked.style.display = "table-row";
    }
  }
  if (audiogramData.legend.BCunmasked !== "show") {
    const any_R_BC = audiogramData.thresh_BC_R.filter(
      (thresh) => thresh !== null
    );
    const any_L_BC = audiogramData.thresh_BC_L.filter(
      (thresh) => thresh !== null
    );

    if (any_L_BC.length > 0 || any_R_BC.length > 0) {
      audiogramData.legend.BCunmasked = "show";
      BCnormal.style.display = "table-row";
    }
  }
  if (audiogramData.legend.BCmasked !== "show") {
    const any_RmaskedBC = audiogramData.symbols_BC_R.filter(
      (symbol) => symbol === BC_R_M
    );
    const any_LmaskedBC = audiogramData.symbols_BC_L.filter(
      (symbol) => symbol === BC_L_M
    );

    if (any_RmaskedBC.length > 0 || any_LmaskedBC.length > 0) {
      audiogramData.legend.BCmasked = "show";
      BCmasked.style.display = "table-row";
    }
  }
  if (audiogramData.legend.NR !== "show") {
    const any_R_NR = audiogramData.thresh_NR_R.filter(
      (thresh) => thresh !== null
    );
    const any_L_NR = audiogramData.thresh_NR_L.filter(
      (thresh) => thresh !== null
    );

    if (any_L_NR.length > 0 || any_R_NR.length > 0) {
      audiogramData.legend.NR = "show";
      NR.style.display = "table-row";
    }

    const any_R_BC_NR = audiogramData.pointSize_NR_BC_R.filter(
      (thresh) => thresh === 10
    );
    const any_L_BC_NR = audiogramData.pointSize_NR_BC_L.filter(
      (thresh) => thresh === 10
    );

    if (any_R_BC_NR.length > 0 || any_L_BC_NR.length > 0) {
      audiogramData.legend.NR = "show";
      NR.style.display = "table-row";
    }
  }
  if (audiogramData.legend.Aided !== "show") {
    const any_R_Aided = audiogramData.thresh_Aided_R.filter((thresh) => thresh !== null);
    const any_L_Aided = audiogramData.thresh_Aided_L.filter((thresh) => thresh !== null);
    const any_R_Aided_NR = audiogramData.thresh_NR_Aided_R.filter((thresh) => thresh !== null);
    const any_L_Aided_NR = audiogramData.thresh_NR_Aided_L.filter((thresh) => thresh !== null);

    if (any_R_Aided.length > 0 || any_L_Aided.length > 0 || any_R_Aided_NR.length > 0 || any_L_Aided_NR.length > 0) {
      audiogramData.legend.Aided = "show";
      AidedLegend.style.display = "table-row";
    }
  }
}

// index.html imports this module once Inter has loaded, which can be after
// the page's load event, so run now if that has already happened
function onPageLoad() {
  toggleTransducer("AC");
  selectOverlayEar("R");
  try {
    setCrosshairStyle(localStorage.getItem("audiogramCrosshair") ?? CROSSHAIR_DEFAULT, { remember: false });
  } catch {
    setCrosshairStyle(CROSSHAIR_DEFAULT, { remember: false });
  }
  try {
    setOverlayView(localStorage.getItem("audiogramView") === "overlay");
  } catch {}
  try {
    if (localStorage.getItem("audiogramSpeechDots") === "on") setSpeechDots(true);
  } catch {}
  try {
    if (localStorage.getItem("audiogramBandAverages") === "on") setBandAverages(true);
  } catch {}
  refreshMaskingAssistant();
  applyNormalRange();
  toggleData(5);
  toggleData(6);
  fillInLegendPrevDate();
}
if (document.readyState === "complete") onPageLoad();
else window.addEventListener("load", onPageLoad);

// Keep the crosshair off the printout, then put the user's setting back
let crosshairBeforePrint = null;
window.onbeforeprint = () => {
  crosshairBeforePrint = userPrefs.crosshairStyle;
  setCrosshairStyle("off", { remember: false });
};

window.onafterprint = () => {
  if (crosshairBeforePrint) setCrosshairStyle(crosshairBeforePrint, { remember: false });
  crosshairBeforePrint = null;
};

ac_point_size_slider.addEventListener("change", adjustAllACpointSizes);
bc_point_size_slider.addEventListener("change", adjustAllBCpointSizes);
aided_point_size_slider.addEventListener("change", adjustAllAidedPointSizes);
