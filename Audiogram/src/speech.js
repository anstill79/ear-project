// Speech audiometry table: thresholds (SRT/SDT/SAT), word recognition, and
// aided MSTB testing. The DOM is the source of truth; rows are added and
// removed in place and read back by getSpeechSummary().

const range = (n) => Array.from({ length: n }, (_, i) => i + 1);

export const WR_LISTS = [
  ["NU-6", ["1A", "2A", "3A", "4A", "1B", "2B", "3B", "4B"].map((l) => `NU-6 ${l}`)],
  ["NU-6 OBD", ["1A", "2A", "3A", "4A"].map((l) => `NU-6 OBD ${l}`)],
  ["CID W-22", range(4).map((n) => `W-22 List ${n}`)],
  ["Pediatric", [
    ...range(3).map((n) => `PBK-50 List ${n}`),
    ...range(4).map((n) => `WIPI List ${n}`),
    ...range(4).map((n) => `NU-CHIPS List ${n}`),
  ]],
];

// MSTB materials. `unit` is what the score is reported in.
export const MSTB_TESTS = {
  CNC: { label: "CNC", lists: range(10).map((n) => `List ${n}`), unit: "%" },
  AzBioQ: { label: "AzBio quiet", lists: range(8).map((n) => `List ${n}`), unit: "%" },
  AzBio10: { label: "AzBio +10", lists: range(8).map((n) => `List ${n}`), unit: "%" },
  AzBio5: { label: "AzBio +5", lists: range(8).map((n) => `List ${n}`), unit: "%" },
  BKB: { label: "BKB-SIN", lists: range(8).map((n) => `Pair ${n}`), unit: "dB SNR" },
};

const EAR_CLASS = { R: "sp-right", L: "sp-left", B: "sp-bin" };

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

function option(value, text = value) {
  return el("option", { value, text });
}

function blankOption() {
  return option("", "--");
}

function score(ear, unit, field, attrs = {}) {
  return el("label", { class: `sp-score ${EAR_CLASS[ear]}` }, [
    el("input", { type: "number", class: "sp-score-input", "data-field": field, ...attrs }),
    el("span", { class: "sp-unit", text: unit }),
  ]);
}

function meta(field, attrs = {}) {
  return el("input", {
    type: "number",
    class: "sp-meta",
    "data-field": field,
    step: "5",
    min: "-10",
    max: "120",
    ...attrs,
  });
}

function modeSelect() {
  return el("select", { class: "sp-meta sp-mode", "data-field": "mode", "aria-label": "Mode" }, [
    blankOption(),
    option("Recorded"),
    option("MLV"),
  ]);
}

function removeButton() {
  return el("button", {
    type: "button",
    class: "sp-remove no-print",
    title: "Remove row",
    "aria-label": "Remove row",
    text: "×",
  });
}

function threshRow(ear) {
  const type = el("select", { class: "sp-meta sp-type", "data-field": "type" }, [
    option("SRT"),
    option("SDT"),
    option("SAT"),
  ]);
  return el("div", { class: "sp-row sp-row-thresh" }, [
    type,
    score(ear, "dB", "score", { step: "5", min: "-10", max: "120" }),
    el("span"),
    meta("mask"),
    modeSelect(),
    removeButton(),
  ]);
}

function wrListSelect() {
  const select = el("select", { class: "sp-meta sp-list", "data-field": "list" }, [blankOption()]);
  for (const [group, lists] of WR_LISTS) {
    select.append(el("optgroup", { label: group }, lists.map((l) => option(l))));
  }
  return select;
}

function wrRow(ear) {
  return el("div", { class: "sp-row sp-row-wr" }, [
    wrListSelect(),
    score(ear, "%", "score", { step: "4", min: "0", max: "100" }),
    meta("level"),
    ear === "B" ? el("span") : meta("mask"),
    modeSelect(),
    removeButton(),
  ]);
}

function aidedRow(ear) {
  const test = el("select", { class: "sp-meta sp-test", "data-field": "test" }, [
    blankOption(),
    ...Object.entries(MSTB_TESTS).map(([key, t]) => option(key, t.label)),
  ]);
  const list = el("select", { class: "sp-meta", "data-field": "list" }, [blankOption()]);
  const scoreBox = score(ear, "%", "score", { min: "-10", max: "100" });
  // Opens Speech Tests at this row's test and list (see speechTests.js)
  const launch = el("button", {
    type: "button",
    class: "sp-row-launch no-print",
    title: "Score or edit this list in Speech Tests",
    "aria-label": "Score or edit in Speech Tests",
    text: "\u2197",
  });
  test.addEventListener("change", () => {
    const t = MSTB_TESTS[test.value];
    list.replaceChildren(blankOption(), ...(t ? t.lists.map((l) => option(l)) : []));
    scoreBox.querySelector(".sp-unit").textContent = t ? t.unit : "%";
    // Speech Tests scores AzBio and CNC, not BKB-SIN
    launch.hidden = test.value === "BKB";
  });
  return el("div", { class: "sp-row sp-row-aided" }, [
    test,
    list,
    scoreBox,
    meta("level", { min: "0", max: "100" }),
    launch,
    removeButton(),
  ]);
}

// A row with anything entered takes two clicks to remove: the first arms it
// (row tints red, button turns solid), the second removes it. Clicking
// elsewhere or waiting a few seconds disarms it.
function rowHasData(row) {
  return [...row.querySelectorAll("input")].some((input) => input.value !== "") ||
    [...row.querySelectorAll('select:not([data-field="type"]):not([data-field="mode"])')]
      .some((select) => select.value !== "");
}

function armRemove(row) {
  const button = row.querySelector(".sp-remove");
  row.classList.add("sp-armed");
  button.title = "Click again to remove";
  const disarm = () => {
    row.classList.remove("sp-armed");
    button.title = "Remove row";
    clearTimeout(timer);
    document.removeEventListener("pointerdown", onOutside, true);
  };
  const onOutside = (event) => {
    if (event.target !== button) disarm();
  };
  const timer = setTimeout(disarm, 4000);
  document.addEventListener("pointerdown", onOutside, true);
}

const ROW_BUILDERS = { thresh: threshRow, wr: wrRow, aided: aidedRow };

function addRow(block) {
  const row = ROW_BUILDERS[block.dataset.kind](block.dataset.ear);
  block.querySelector(".sp-rows").append(row);
  applyModeDefault(row);
  syncEmpty(block);
  return row;
}

// Mode follows the test: setting it on one SRT row fills every other SRT row
// (either ear, and rows added later); word rec likewise across R, L and
// binaural. A row whose mode was picked by hand keeps it, and a binaural
// pick stays on its own row.
const modeDefaults = {};

function modeKey(row) {
  return row.classList.contains("sp-row-wr")
    ? "WR"
    : row.querySelector('[data-field="type"]').value;
}

function applyModeDefault(row) {
  const mode = row.querySelector('[data-field="mode"]');
  if (mode && !row.dataset.modeSet) mode.value = modeDefaults[modeKey(row)] ?? "";
}

function setModeDefault(row) {
  const key = modeKey(row);
  modeDefaults[key] = row.querySelector('[data-field="mode"]').value;
  document.querySelectorAll(".sp-row-thresh, .sp-row-wr").forEach((other) => {
    if (modeKey(other) === key) applyModeDefault(other);
  });
}

// Blocks with no rows collapse on screen to their heading + add button
// and are left off the printed report.
function syncEmpty(block) {
  block.classList.toggle("sp-empty", !block.querySelector(".sp-row"));
}

function blocks(kind, ear) {
  return document.querySelector(`.sp-block[data-kind="${kind}"][data-ear="${ear}"]`);
}

// Non-test-ear masking for the row at the same position in each ear:
// presentation level - 35, at least 5 dB above the other ear's level,
// and none needed at 40 dB or below.
function calcMasking(kind) {
  if (!document.getElementById("speech_calc_masking").checked) return;
  const levelField = kind === "thresh" ? "score" : "level";
  const rowsR = blocks(kind, "R").querySelectorAll(".sp-row");
  const rowsL = blocks(kind, "L").querySelectorAll(".sp-row");
  const pairs = [
    [rowsR, rowsL],
    [rowsL, rowsR],
  ];
  for (const [testRows, otherRows] of pairs) {
    testRows.forEach((row, i) => {
      const level = parseFloat(row.querySelector(`[data-field="${levelField}"]`).value);
      if (Number.isNaN(level)) return;
      const other = parseFloat(
        otherRows[i]?.querySelector(`[data-field="${levelField}"]`).value
      );
      let mask = level - 35;
      if (!Number.isNaN(other) && mask <= other) mask = other + 5;
      row.querySelector('[data-field="mask"]').value = level <= 40 ? "" : mask;
    });
  }
}

// ---- Table view -----------------------------------------------------------
// The alternative to side by side: one table, ear in the first column. The
// side-by-side rows stay the source of truth (readRows, masking, mode
// defaults and Speech Tests all use them); the table holds linked copies of
// their fields. An edit in the table is written to the original field and
// replayed there as the same event, and the table re-reads the originals
// after every change so values set by code (masking, mode defaults, Speech
// Tests) show up in it too.

const VIEW_KEY = "speechView";
const EAR_NAMES = { R: "Right", L: "Left", B: "Binaural" };
const TABLE_GROUPS = [
  { kind: "thresh", title: "Threshold", ears: ["R", "L"] },
  { kind: "wr", title: "Word recognition", ears: ["R", "L", "B"] },
  { kind: "aided", title: "Aided (MSTB)", ears: ["R", "L", "B"] },
];
const COLUMNS = ["Ear", "Test", "List", "Score", "Level", "Mask", "Mode", ""];

let tableOn = false;
let tableBody = null; // the <table>, rebuilt from the original rows
const originalOf = new WeakMap(); // table copy -> original field / button
let rowLinks = []; // [table row, original row]

function td(className, children = []) {
  return el("td", { class: className }, children);
}

// A linked copy of the original row's element matching selector
function linked(orig, selector) {
  const source = orig.querySelector(selector);
  if (!source) return null;
  const copy = source.cloneNode(true);
  const pairs = [[copy, source]];
  // A copied score box holds the input and unit the originals hold
  if (!source.matches("[data-field]")) {
    copy.querySelectorAll("[data-field], .sp-unit").forEach((part, i) => {
      pairs.push([part, source.querySelectorAll("[data-field], .sp-unit")[i]]);
    });
  }
  pairs.forEach(([c, o]) => {
    originalOf.set(c, o);
    if ("value" in o && o.tagName !== "BUTTON" && o.tagName !== "LABEL") c.value = o.value;
  });
  return copy;
}

function tableRow(orig, kind, ear) {
  const part = (selector) => linked(orig, selector) ?? "";
  const levelUnit = kind === "aided" ? "dB SPL" : "dB HL";
  const level = kind === "thresh" ? "" : part('[data-field="level"]');
  const cells = [
    td(`sp-table-ear ${EAR_CLASS[ear]}`, [EAR_NAMES[ear]]),
    td("sp-table-test", [
      kind === "thresh" ? part('[data-field="type"]') : kind === "aided" ? part('[data-field="test"]') : "WR",
    ]),
    td("sp-table-list", [kind === "thresh" ? "" : part('[data-field="list"]')]),
    td("sp-table-score", [part(".sp-score")]),
    td("sp-table-level", level ? [level, el("span", { class: "sp-table-unit", text: levelUnit })] : []),
    td("sp-table-mask", [part('[data-field="mask"]')]),
    td("sp-table-mode", [part('[data-field="mode"]')]),
    td("sp-table-actions", [part(".sp-row-launch"), part(".sp-remove")]),
  ];
  const tr = el("tr", { class: "sp-table-row", "data-ear": ear, "data-kind": kind }, cells);
  rowLinks.push([tr, orig]);
  return tr;
}

function buildTable() {
  rowLinks = [];
  const head = el("thead", {}, [el("tr", {}, COLUMNS.map((c) => el("th", { text: c })))]);
  const groups = TABLE_GROUPS.map(({ kind, title, ears }) => {
    const add = el("span", { class: "sp-table-add no-print" }, [
      el("span", { class: "sp-table-add-label", text: "Add" }),
      ...ears.map((ear) =>
        el("button", {
          type: "button",
          class: `sp-table-add-btn ${EAR_CLASS[ear]}`,
          "data-add-kind": kind,
          "data-add-ear": ear,
          title: `Add a ${EAR_NAMES[ear].toLowerCase()} ${title.toLowerCase()} row`,
          text: `+ ${EAR_NAMES[ear]}`,
        })
      ),
    ]);
    const header = el("tr", { class: "sp-table-group" }, [
      el("th", { colspan: String(COLUMNS.length) }, [
        el("span", { class: "sp-table-group-title", text: title }),
        add,
      ]),
    ]);
    const rows = ears.flatMap((ear) =>
      [...blocks(kind, ear).querySelectorAll(".sp-row")].map((orig) => tableRow(orig, kind, ear))
    );
    return el("tbody", { "data-kind": kind }, [header, ...rows]);
  });
  return el("table", { class: "sp-table" }, [head, ...groups]);
}

// Copy anything the originals changed into the table
function syncTable() {
  if (!tableOn || !tableBody) return;
  tableBody.querySelectorAll("*").forEach((copy) => {
    const orig = originalOf.get(copy);
    if (!orig) return;
    if (copy.tagName === "SELECT" && copy.innerHTML !== orig.innerHTML) copy.innerHTML = orig.innerHTML;
    if (copy.matches(".sp-unit")) copy.textContent = orig.textContent;
    else if ("value" in orig && copy.value !== orig.value && orig.tagName !== "BUTTON") copy.value = orig.value;
    copy.hidden = orig.hidden;
  });
  rowLinks.forEach(([tr, orig]) => tr.classList.toggle("sp-table-empty", !rowHasData(orig)));
  tableBody.querySelectorAll("tbody").forEach((group) =>
    group.classList.toggle("sp-table-group-empty", !group.querySelector(".sp-table-row:not(.sp-table-empty)"))
  );
}

// Rebuilds the table from the original rows, keeping focus on the same field
function renderTable() {
  if (!tableOn) return;
  const container = document.getElementById("speech_table_view");
  const focused = originalOf.get(document.activeElement);
  tableBody = buildTable();
  container.querySelector(".sp-table")?.remove();
  container.append(tableBody);
  syncTable();
  if (focused) focusCopyOf(focused);
}

function focusCopyOf(orig) {
  [...tableBody.querySelectorAll("*")].find((copy) => originalOf.get(copy) === orig)?.focus();
}

function initTableView() {
  const section = document.querySelector(".speech-section");
  const container = document.getElementById("speech_table_view");

  // Edits: write to the original and replay the event there, where the
  // section's own listeners (masking, mode defaults, the WR chart) see it
  ["input", "change"].forEach((type) =>
    container.addEventListener(type, (event) => {
      const orig = originalOf.get(event.target);
      if (!orig) return;
      event.stopPropagation();
      orig.value = event.target.value;
      // Speech Tests unties a row from its scored list when its test or list
      // is changed by hand; the replayed event isn't trusted, so do it here
      const field = orig.dataset.field;
      if (event.isTrusted && (field === "test" || field === "list")) {
        delete orig.closest(".sp-row").dataset.speechKey;
      }
      orig.dispatchEvent(new Event(type, { bubbles: true }));
      queueMicrotask(syncTable);
    })
  );

  container.addEventListener("click", (event) => {
    const add = event.target.closest("[data-add-kind]");
    if (add) {
      const row = addRow(blocks(add.dataset.addKind, add.dataset.addEar));
      renderTable();
      focusCopyOf(row.querySelector("input, select"));
      return;
    }
    const launch = event.target.closest(".sp-row-launch");
    if (launch) {
      originalOf.get(launch)?.click();
      return;
    }
    const remove = event.target.closest(".sp-remove");
    if (remove) {
      const tr = remove.closest(".sp-table-row");
      const orig = rowLinks.find(([row]) => row === tr)?.[1];
      if (!orig) return;
      if (rowHasData(orig) && !tr.classList.contains("sp-armed")) {
        armRemove(tr);
        return;
      }
      const block = orig.closest(".sp-block");
      orig.remove();
      syncEmpty(block);
      renderTable();
    }
  });

  // Rows added or removed anywhere (e.g. by Speech Tests) rebuild the table;
  // other changes (the masking checkbox, say) re-read the values
  let pending = false;
  const observer = new MutationObserver(() => {
    if (pending) return;
    pending = true;
    queueMicrotask(() => {
      pending = false;
      renderTable();
    });
  });
  section.querySelectorAll(".sp-block .sp-rows").forEach((rows) => observer.observe(rows, { childList: true }));
  section.addEventListener("change", () => queueMicrotask(syncTable));

  const buttons = section.querySelectorAll("[data-speech-view]");
  const setView = (view) => {
    tableOn = view === "table";
    section.classList.toggle("sp-table-mode", tableOn);
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.speechView === view)));
    if (tableOn) renderTable();
    else {
      container.querySelector(".sp-table")?.remove();
      tableBody = null;
    }
  };
  buttons.forEach((button) =>
    button.addEventListener("click", () => {
      setView(button.dataset.speechView);
      try {
        localStorage.setItem(VIEW_KEY, button.dataset.speechView);
      } catch {}
    })
  );
  let saved = null;
  try {
    saved = localStorage.getItem(VIEW_KEY);
  } catch {}
  setView(saved === "table" ? "table" : "ears");
}

export function initSpeech() {
  document.querySelectorAll(".sp-block").forEach((block) => {
    const defaults = Number(block.dataset.defaultRows || 0);
    for (let i = 0; i < defaults; i++) addRow(block);
    syncEmpty(block);

    block.querySelector(".sp-add").addEventListener("click", () => {
      addRow(block).querySelector("input, select").focus();
    });
    block.addEventListener("click", (event) => {
      if (!event.target.matches(".sp-remove")) return;
      const row = event.target.closest(".sp-row");
      if (rowHasData(row) && !row.classList.contains("sp-armed")) {
        armRemove(row);
        return;
      }
      row.remove();
      syncEmpty(block);
    });
    if (block.dataset.kind !== "aided" && block.dataset.ear !== "B") {
      block.addEventListener("change", (event) => {
        if (event.target.dataset.field === "score" || event.target.dataset.field === "level") {
          calcMasking(block.dataset.kind);
        }
      });
    }
  });

  document.querySelector(".speech-section").addEventListener("change", (event) => {
    const row = event.target.closest(".sp-row");
    if (event.target.dataset.field === "mode") {
      row.dataset.modeSet = "true";
      // Binaural follows the ears but doesn't lead them
      if (row.closest(".sp-block").dataset.ear !== "B") setModeDefault(row);
    } else if (event.target.dataset.field === "type") {
      applyModeDefault(row);
    }
  });

  document.getElementById("speech_calc_masking").addEventListener("change", () => {
    calcMasking("thresh");
    calcMasking("wr");
  });

  initTableView();
}

// mark is "*" when the PTA uses other than the default frequencies
export function updateSpeechPTA(ptaR, ptaL, mark = "") {
  const format = (pta) => (pta === undefined ? "–" : `${Math.round(pta)} dB${mark}`);
  document.getElementById("PTA_R_speech").textContent = format(ptaR);
  document.getElementById("PTA_L_speech").textContent = format(ptaL);
  // The table view's PTA line
  document.getElementById("PTA_R_table").textContent = format(ptaR);
  document.getElementById("PTA_L_table").textContent = format(ptaL);
}

// Binaural has no threshold block, so a missing block reads as no rows
function readRows(kind, ear) {
  const block = blocks(kind, ear);
  if (!block) return [];
  return [...block.querySelectorAll(".sp-row")].map((row) =>
    Object.fromEntries(
      [...row.querySelectorAll("[data-field]")].map((f) => [f.dataset.field, f.value])
    )
  );
}

/**
 * Fill an aided (MSTB) row from another tool (SpeechTests): test is an
 * MSTB_TESTS key. Fills `row` if given, else the block's first empty row,
 * else a new one; the level is left as it was. A list the test's menu
 * doesn't have (e.g. from the full AzBio set) is added to it.
 */
export function addAidedRow(ear, { test, list = "", score }, row = null) {
  const block = blocks("aided", ear);
  row ??=
    [...block.querySelectorAll(".sp-row")].find((r) => !rowHasData(r)) ?? addRow(block);
  const testSelect = row.querySelector('[data-field="test"]');
  testSelect.value = test;
  testSelect.dispatchEvent(new Event("change"));
  const listSelect = row.querySelector('[data-field="list"]');
  if (list && ![...listSelect.options].some((o) => o.value === list)) {
    listSelect.append(option(list));
  }
  listSelect.value = list;
  row.querySelector('[data-field="score"]').value = score;
  queueMicrotask(syncTable);
  return row;
}

export function getSpeechSummary(ear) {
  return {
    thresholds: readRows("thresh", ear).filter((r) => r.score !== ""),
    wordRec: readRows("wr", ear).filter((r) => r.score !== ""),
    aided: readRows("aided", ear).filter((r) => r.score !== ""),
  };
}
