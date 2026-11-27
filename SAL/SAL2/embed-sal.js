// SAL2 inside another page (opened with ?embed, see /Components/embed.js).
//
// Prefill:  { ac: { R: { 500: 45, 1000: 50, ... }, L: { ... } } }
//           Initial (unmasked) AC in dB HL, keyed by frequency in Hz.
// Result:   { R: { 500: { estBC, ac, mac, norm, warnings }, ... }, L: { ... } }
//           Only frequencies with a masked AC the user entered; one still
//           auto-filled from the initial AC (a shift of 0) is left out.
//
// Reads salResults / updateChart / syncValues from main.js (classic script
// globals).

import { isEmbedded, onPrefill, sendResult } from "/Components/embed.js";

const FREQS = { "500Hz": 500, "1kHz": 1000, "2kHz": 2000, "4kHz": 4000 };
const EARS = { r: "R", l: "L" };

function collectResults() {
  const out = { R: {}, L: {} };
  let count = 0;
  for (const [ear, EAR] of Object.entries(EARS)) {
    for (const [f, hz] of Object.entries(FREQS)) {
      const r = salResults[ear][f];
      const macIn = document.getElementById(`mac${ear}${f}`);
      if (!r || macIn.classList.contains("auto-filled")) continue;
      out[EAR][hz] = r;
      count++;
    }
  }
  return { out, count };
}

function applyPrefill({ ac = {} }) {
  for (const [ear, EAR] of Object.entries(EARS)) {
    for (const [f, hz] of Object.entries(FREQS)) {
      const value = ac[EAR]?.[hz];
      if (value == null) continue;
      document.getElementById(`ac${ear}${f}`).value = value;
      // Start masked AC at the same level, as typing the AC by hand does
      // (marked auto-filled, so it isn't sent until it's changed)
      syncValues(ear, f);
    }
  }
  updateChart();
}

if (isEmbedded) {
  const send = document.getElementById("sendToAudiogram");
  send.hidden = false;

  const refresh = () => {
    const { count } = collectResults();
    send.disabled = count === 0;
    send.textContent = count
      ? `Send ${count} result${count === 1 ? "" : "s"} to audiogram`
      : "Send to audiogram";
  };
  document.addEventListener("sal:updated", refresh);
  // Editing a masked AC clears its auto-filled mark after updateChart runs;
  // this document-level listener runs after both
  document.addEventListener("input", refresh);

  send.addEventListener("click", () => sendResult(collectResults().out));

  onPrefill(applyPrefill);
  refresh();
}
