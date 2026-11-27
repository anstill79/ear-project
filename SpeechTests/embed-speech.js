// SpeechTests inside another page (opened with ?embed, see /Components/embed.js).
//
// Prefill:  { name, date: "YYYY-MM-DD", target: "Right aided",
//             focus: { test: "AzBio" | "CNC", listSet, list, condition } }
//           All optional, and sent again each time the host reopens this
//           page (it stays loaded, scores and all). target names where the
//           scores go, for the send button; focus opens that test's tab and
//           scrolls to the list, and presets an AzBio list's condition.
// Result:   { lists: [{ test: "AzBio" | "CNC", list: "List 3", listSet,
//             condition, percent, correct, possible, tested, total,
//             wholePercent, wholeCorrect, wholeTotal }] }
//           AzBio: percent is words correct; condition is "quiet", "+10"
//           or "+5"; listSet is "mstb" or "full".
//           CNC: wholePercent is words correct; percent is phonemes.
//
// Reads the totals updateListTotal() leaves on each .list element, and uses
// azbioConfig, azbioDataSets and setAzbioListSet (classic script globals)
// for the AzBio list set.

import { isEmbedded, onPrefill, sendResult } from "/Components/embed.js";

const TESTS = [
  { test: "AzBio", container: "azbio-lists" },
  { test: "CNC", container: "cnc-lists" },
];
const CONDITIONS = [
  ["", "Condition…"],
  ["quiet", "Quiet"],
  ["+10", "+10 SNR"],
  ["+5", "+5 SNR"],
];

// What the user picked per list survives re-rendering the bar
const choices = new Map();

function scoredLists() {
  return TESTS.flatMap(({ test, container }) =>
    [...document.querySelectorAll(`#${container} .list`)]
      .filter((listEl) => listEl.dataset.scored)
      .map((listEl) => {
        const d = listEl.dataset;
        const listSet = test === "AzBio" ? azbioConfig.activeListSet : null;
        const key = `${test}|${listSet}|${d.listName}`;
        if (!choices.has(key)) choices.set(key, { include: true, condition: "" });
        return {
          key,
          test,
          list: d.listName,
          listSet,
          ...Object.fromEntries(
            ["percent", "correct", "possible", "tested", "total", "wholePercent", "wholeCorrect", "wholeTotal"]
              .map((field) => [field, Number(d[field])]),
          ),
        };
      }),
  );
}

function describe(r) {
  const set = r.listSet === "full" ? " (full set)" : "";
  const partial = r.tested < r.total ? `, ${r.tested}/${r.total} tested` : "";
  return r.test === "AzBio"
    ? `AzBio ${r.list}${set}: ${r.percent}%${partial}`
    : `CNC ${r.list}: ${r.wholePercent}% words, ${r.percent}% phonemes${partial}`;
}

if (isEmbedded) {
  const bar = document.getElementById("send-bar");
  const listEl = bar.querySelector(".send-bar-lists");
  const empty = bar.querySelector(".send-bar-empty");
  const send = document.getElementById("send-btn");
  let target = "audiogram";
  bar.hidden = false;

  const toSend = () =>
    scoredLists().filter((r) => choices.get(r.key).include);

  const refreshButton = () => {
    const lists = toSend();
    const missing = lists.some(
      (r) => r.test === "AzBio" && !choices.get(r.key).condition,
    );
    send.disabled = lists.length === 0 || missing;
    send.textContent = missing
      ? "Pick a condition for each AzBio list"
      : lists.length
        ? `Send ${lists.length} list${lists.length === 1 ? "" : "s"} to ${target}`
        : `Send to ${target}`;
  };

  const render = () => {
    const lists = scoredLists();
    empty.hidden = lists.length > 0;
    listEl.replaceChildren(
      ...lists.map((r) => {
        const choice = choices.get(r.key);
        const li = document.createElement("li");
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = choice.include;
        box.addEventListener("change", () => {
          choice.include = box.checked;
          refreshButton();
        });
        label.append(box, " ", describe(r));
        li.append(label);
        if (r.test === "AzBio") {
          const select = document.createElement("select");
          select.setAttribute("aria-label", `${r.list} condition`);
          for (const [value, text] of CONDITIONS) {
            select.append(new Option(text, value, false, value === choice.condition));
          }
          select.addEventListener("change", () => {
            choice.condition = select.value;
            refreshButton();
          });
          li.append(select);
        }
        return li;
      }),
    );
    refreshButton();
  };

  document.addEventListener("speech:updated", render);

  send.addEventListener("click", () => {
    sendResult({
      lists: toSend().map(({ key, ...r }) => ({
        ...r,
        condition: r.test === "AzBio" ? choices.get(key).condition : null,
      })),
    });
  });

  onPrefill(({ name, date, target: where, focus }) => {
    if (name) document.getElementById("name").value = name;
    if (date) {
      const dateInput = document.getElementById("date");
      dateInput.value = date;
      dateInput.classList.add("has-value");
    }
    if (where) target = where.toLowerCase();
    if (focus) showFocus(focus);
    render();
  });

  // Open at the test (and list) the audiogram row names
  const showFocus = ({ test, listSet, list, condition }) => {
    const entry = TESTS.find((t) => t.test === test);
    if (!entry) return;
    document.querySelector(`.test-tab[data-test="${test.toLowerCase()}"]`)?.click();
    if (test === "AzBio" && listSet && listSet !== azbioConfig.activeListSet) {
      const select = document.getElementById("azbio-list-set");
      select.value = listSet;
      // Asks first if it would clear scores; on No the set stays as it was
      setAzbioListSet(azbioConfig, azbioDataSets, listSet, select);
    }
    if (!list) return;
    if (test === "AzBio" && condition && listSet === azbioConfig.activeListSet) {
      const key = `AzBio|${listSet}|${list}`;
      // The row's condition wins: it's what the audiogram will show
      choices.set(key, { ...(choices.get(key) ?? { include: true }), condition });
    }
    const listEl = [...document.querySelectorAll(`#${entry.container} .list`)].find(
      (el) => el.dataset.listName === list,
    );
    requestAnimationFrame(() => listEl?.scrollIntoView({ block: "start" }));
  };
  render();
}
