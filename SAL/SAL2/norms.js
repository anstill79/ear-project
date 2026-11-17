const FREQS = ["five", "one", "two", "four"];
const FREQ_IDS = { five: "500Hz", one: "1kHz", two: "2kHz", four: "4kHz" };
const DEFAULTS = { five: 55, one: 60, two: 60, four: 60 };
const LS_KEY = "customNorms";
const LS_CHOICE_KEY = "normsChoice"; // "custom" | "default": the set last loaded

// ── localStorage helpers ──────────────────────────────────────────────────────

/** Persist a norms object to localStorage. */
function saveNormsToLocalStorage(norms) {
  localStorage.setItem(LS_KEY, JSON.stringify(norms));
}

/** Retrieve saved norms from localStorage, or null if none exist. */
function loadNormsFromLocalStorage() {
  const raw = localStorage.getItem(LS_KEY);
  return raw ? JSON.parse(raw) : null;
}

/** Remember which set the user last chose to load. */
function saveNormsChoice(choice) {
  localStorage.setItem(LS_CHOICE_KEY, choice);
}

// ── UI helpers ────────────────────────────────────────────────────────────────

/** Write norm values into every Norm Shift input row and re-run the chart. */
function setNormInputs(norms) {
  FREQS.forEach((f) => {
    const freqId = FREQ_IDS[f];
    document.getElementById(`nr${freqId}`).value = norms[f];
    document.getElementById(`nl${freqId}`).value = norms[f];
  });
  updateChart(); // defined in main.js
}

/** Refresh the "Custom Norms" display row inside the modal. */
function updateCustomNormDisplay(norms) {
  FREQS.forEach((f) => {
    const el = document.getElementById(`custom_norm_${f}`);
    if (el) el.innerText = norms ? norms[f] : "-";
  });
}

/** Reset both action buttons to their default "Load" label. */
function resetButtonLabels() {
  document.getElementById("load_custom").innerText = "Load";
  document.getElementById("load_default").innerText = "Load";
}

/** Show a message inside the norms modal (replaces alert()). */
function setNormsStatus(message, isError = false) {
  const el = document.getElementById("norms_status");
  el.textContent = message;
  el.classList.toggle("is-error", isError);
}

/** Mark the Custom Norms button while saved custom norms are in use. */
function setCustomActive(active) {
  const btn = document.getElementById("normsButton");
  btn.classList.toggle("custom-active", active);
  btn.title = active ? "Custom norms in use" : "";
}

// ── Public functions ──────────────────────────────────────────────────────────

/**
 * Read the four input fields in the modal, validate them, save to
 * localStorage, and refresh the display row.
 */
function saveNewNorms() {
  const inputs = [
    document.getElementById("newNorm500"),
    document.getElementById("newNorm1k"),
    document.getElementById("newNorm2k"),
    document.getElementById("newNorm4k"),
  ];

  const isValid = inputs.every(
    (i) => i.value.trim() !== "" && Number.isInteger(Number(i.value))
  );

  if (!isValid)
    return setNormsStatus("Enter whole-number values for all four frequencies.", true);

  const newNorms = {
    five: Number(inputs[0].value),
    one:  Number(inputs[1].value),
    two:  Number(inputs[2].value),
    four: Number(inputs[3].value),
  };

  saveNormsToLocalStorage(newNorms);
  updateCustomNormDisplay(newNorms);
  inputs.forEach((i) => (i.value = ""));
  setNormsStatus("Saved on this device. Click Load to use them now.");
}

/**
 * Load previously saved custom norms from localStorage into the norm
 * input fields and close the modal.
 */
function loadCustomNorms() {
  const saved = loadNormsFromLocalStorage();
  if (!saved)
    return setNormsStatus("No custom norms saved yet. Enter values and click Save first.", true);

  setNormInputs(saved);
  saveNormsChoice("custom");
  setCustomActive(true);
  setNormsStatus("");
  resetButtonLabels();
  document.getElementById("load_custom").innerText = "✅";
  document.getElementById("custom_norms_modal").hidePopover();
}

/**
 * Reset the norm input fields to the application default values and
 * close the modal.
 */
function loadDefaultNorms() {
  setNormInputs(DEFAULTS);
  saveNormsChoice("default");
  setCustomActive(false);
  setNormsStatus("");
  resetButtonLabels();
  document.getElementById("load_default").innerText = "✅";
  document.getElementById("custom_norms_modal").hidePopover();
}

// ── Initialisation ────────────────────────────────────────────────────────────

// Populate the display row with any previously saved norms on page load, and
// start from whichever set was loaded last time. Saved custom norms are used
// unless the user went back to the app defaults.
const savedNorms = loadNormsFromLocalStorage();
updateCustomNormDisplay(savedNorms);
const useCustom =
  Boolean(savedNorms) && localStorage.getItem(LS_CHOICE_KEY) !== "default";
setNormInputs(useCustom ? savedNorms : DEFAULTS);
setCustomActive(useCustom);

// Hand-editing a Norm Shift value means the saved set is no longer what's shown.
document.querySelectorAll("input.norm-input").forEach((input) => {
  input.addEventListener("input", () => setCustomActive(false));
});

["500 Hz", "1 kHz", "2 kHz", "4 kHz"].forEach((f, i) => {
  const id = ["newNorm500", "newNorm1k", "newNorm2k", "newNorm4k"][i];
  document.getElementById(id).setAttribute("aria-label", `New norm ${f}`);
});

// Wire up modal buttons.
document.getElementById("saveNormsButton").addEventListener("click", saveNewNorms);
document.getElementById("load_custom").addEventListener("click", loadCustomNorms);
document.getElementById("load_default").addEventListener("click", loadDefaultNorms);
