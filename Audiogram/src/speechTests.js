// Score MSTB lists in SpeechTests from the audiogram. Each aided block (R, L,
// binaural) has its own SpeechTests session that stays loaded, so lists
// scored there are still there when it's reopened to edit them.
//
//   Block's "Score" button:  opens the session as it was left
//   A row's arrow button:    opens it at that row's test and list
//
// Lists sent back fill rows by list: a row filled from a list (or opened from
// that row) is updated when the list is sent again, rather than duplicated.

import { createToolSession } from "/Components/embed.js";
import { addAidedRow } from "./speech.js";
import { getPatientInfo } from "./patient.js";

const BLOCK_NAMES = { R: "Right aided", L: "Left aided", B: "Binaural aided" };
// SpeechTests' AzBio conditions <-> MSTB_TESTS keys in speech.js
const AZBIO_TESTS = { quiet: "AzBioQ", "+10": "AzBio10", "+5": "AzBio5" };
const AZBIO_CONDITIONS = Object.fromEntries(
  Object.entries(AZBIO_TESTS).map(([condition, key]) => [key, condition]),
);
// Full-set list numbers aren't the MSTB subset's, so they're labeled
const FULL_SET = " (full set)";

// The same key SpeechTests uses for a list: test|listSet|list
const listKey = ({ test, listSet, list }) => `${test}|${listSet}|${list}`;

function basePrefill(ear) {
  const { patient, test } = getPatientInfo();
  const name = [patient.lastName, patient.firstName].filter(Boolean).join(", ");
  // The audiogram's MM/DD/YYYY -> the date input's YYYY-MM-DD
  const m = test.date?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return {
    name: name || undefined,
    date: m ? `${m[3]}-${m[1]}-${m[2]}` : undefined,
    target: BLOCK_NAMES[ear],
  };
}

/** The SpeechTests test/list a row names, or null if it names no test */
function rowFocus(row) {
  const test = row.querySelector('[data-field="test"]').value;
  const rawList = row.querySelector('[data-field="list"]').value;
  const full = rawList.endsWith(FULL_SET);
  const list = full ? rawList.slice(0, -FULL_SET.length) : rawList || null;
  if (test === "CNC") return { test: "CNC", listSet: null, list };
  if (test in AZBIO_CONDITIONS) {
    return {
      test: "AzBio",
      listSet: full ? "full" : "mstb",
      list,
      condition: AZBIO_CONDITIONS[test],
    };
  }
  return null;
}

function toRowValues(r) {
  if (r.test === "CNC") return { test: "CNC", list: r.list, score: r.wholePercent };
  const test = AZBIO_TESTS[r.condition];
  if (r.test !== "AzBio" || !test) return null;
  return { test, list: r.listSet === "full" ? r.list + FULL_SET : r.list, score: r.percent };
}

function applyResult(block, ear, lists, openedFrom) {
  const rows = () => [...block.querySelectorAll(".sp-row")];
  for (const r of lists) {
    const values = toRowValues(r);
    if (!values) continue;
    const key = listKey(r);
    let row = rows().find((x) => x.dataset.speechKey === key);
    // The row it was opened from takes the first list of its test (any
    // test if the row had none picked), unless it's already tied to a list
    if (!row && openedFrom?.isConnected && !openedFrom.dataset.speechKey) {
      const focus = rowFocus(openedFrom);
      if (!focus || focus.test === r.test) row = openedFrom;
    }
    row = addAidedRow(ear, values, row);
    row.dataset.speechKey = key;
  }
}

export function initSpeechTests() {
  document.querySelectorAll('.sp-block[data-kind="aided"]').forEach((block) => {
    const ear = block.dataset.ear;
    let session = null;

    const open = async (focus, openedFrom = null) => {
      session ??= createToolSession("/SpeechTests/", {
        title: `Speech tests · ${BLOCK_NAMES[ear]}`,
      });
      const result = await session.open({ ...basePrefill(ear), focus });
      if (result?.lists) applyResult(block, ear, result.lists, openedFrom);
    };

    const button = document.createElement("button");
    button.type = "button";
    button.className = "sp-launch no-print";
    button.textContent = "Score";
    button.title = `Score AzBio or CNC lists in Speech Tests for ${BLOCK_NAMES[ear]}; lists already scored here are kept for editing`;
    block.querySelector(".sp-add").before(button);
    button.addEventListener("click", () => open(null));

    block.addEventListener("click", (event) => {
      const launch = event.target.closest(".sp-row-launch");
      if (!launch) return;
      const row = launch.closest(".sp-row");
      // A row named by hand ties to its list, so sending it updates this row
      const focus = rowFocus(row);
      if (focus?.list && !row.dataset.speechKey) row.dataset.speechKey = listKey(focus);
      open(focus, row);
    });

    // Picking a different test or list by hand unties the row from its list
    block.addEventListener("change", (event) => {
      const field = event.target.dataset.field;
      if (event.isTrusted && (field === "test" || field === "list")) {
        delete event.target.closest(".sp-row").dataset.speechKey;
      }
    });
  });
}
