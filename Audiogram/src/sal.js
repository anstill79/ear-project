// SAL (sensorineural acuity level) from the audiogram: opens SAL2 in a
// dialog with this audiogram's unmasked AC, and plots the estimated BC it
// sends back as masked BC. The legend lists, per ear, which BC points came
// from SAL so the printout records it.

import { openTool } from "/Components/embed.js";
import { audiogramData, BC_R_M, BC_L_M } from "./dataAndImages.js";

// SAL2's frequencies and their x slots on the audiogram
const SAL_SLOTS = { 500: 3, 1000: 5, 2000: 7, 4000: 9 };
const UNMASKED_AC = { R: "circle", L: "crossRot" };
const MASKED_BC = { R: BC_R_M, L: BC_L_M };
const hzLabel = (hz) => (hz >= 1000 ? `${hz / 1000}k` : `${hz}`);

// Unmasked AC only: a masked AC threshold isn't SAL's "initial AC"
function prefill() {
  const ac = { R: {}, L: {} };
  for (const ear of ["R", "L"]) {
    for (const [hz, i] of Object.entries(SAL_SLOTS)) {
      const value = audiogramData[`thresh_AC_${ear}`][i];
      if (value != null && audiogramData[`symbols_${ear}`][i] === UNMASKED_AC[ear]) {
        ac[ear][hz] = value;
      }
    }
  }
  return { ac };
}

/**
 * Frequencies (Hz) whose BC is still SAL's estimate: the value SAL wrote,
 * still masked. Editing or unmasking the point there drops it from the list.
 */
export function salFrequencies(ear) {
  return Object.entries(SAL_SLOTS)
    .filter(([, i]) => {
      const sal = audiogramData[`salBC_${ear}`][i];
      return (
        sal != null &&
        audiogramData[`thresh_BC_${ear}`][i] === sal &&
        audiogramData[`symbols_BC_${ear}`][i] === MASKED_BC[ear]
      );
    })
    .map(([hz]) => Number(hz));
}

/** "500, 1k Hz", or "" when no BC on that ear came from SAL */
export function salLabel(ear) {
  const freqs = salFrequencies(ear);
  return freqs.length ? `${freqs.map(hzLabel).join(", ")} Hz` : "";
}

export function refreshSalLegend() {
  const R = salLabel("R");
  const L = salLabel("L");
  salLegend.style.display = R || L ? "table-row" : "none";
  sal_R.textContent = R || "--";
  sal_L.textContent = L || "--";
}

/**
 * setBC(points) writes [{ ear, hz, dB, masked }] to the audiogram and
 * redraws it (see setBCThresholds in audiogram.js).
 */
export function initSal(setBC) {
  const button = document.getElementById("sal_button");
  const label = button.textContent;

  button.addEventListener("click", async () => {
    const result = await openTool("/SAL/SAL2/", {
      title: "SAL · Sensorineural Acuity Level",
      prefill: prefill(),
    });
    if (!result) return;

    const points = [];
    const replaced = [];
    for (const ear of ["R", "L"]) {
      for (const [hz, { estBC }] of Object.entries(result[ear] ?? {})) {
        const i = SAL_SLOTS[hz];
        // The audiogram's BC range; SAL2 already warns about these
        if (i === undefined || estBC < -10 || estBC > 120) continue;
        const old = audiogramData[`thresh_BC_${ear}`][i];
        const oldNR = audiogramData[`thresh_NR_BC_${ear}`][i];
        if ((old != null && old !== estBC) || oldNR != null) {
          replaced.push(`${ear} ${hzLabel(hz)}`);
        }
        points.push({ ear, hz: Number(hz), dB: estBC, masked: true });
      }
    }
    if (!points.length) return;
    if (
      replaced.length &&
      !confirm(`Replace the BC already entered at ${replaced.join(", ")} with SAL's estimate?`)
    ) {
      return;
    }

    for (const { ear, hz, dB } of points) {
      audiogramData[`salBC_${ear}`][SAL_SLOTS[hz]] = dB;
    }
    setBC(points);
    button.textContent = `Added ${points.length} BC`;
    setTimeout(() => (button.textContent = label), 1500);
  });
}
