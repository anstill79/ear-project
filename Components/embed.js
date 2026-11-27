// Run a tool page (SAL2, SpeechTests, ...) inside another page and pass data
// both ways. The host calls openTool(), or createToolSession() for a tool
// that keeps its state between openings; the tool page, loaded with ?embed,
// uses onPrefill() / sendResult() / cancel(). Tools still work standalone.
//
// Messages are { channel: "ear-embed", type, data } and only accepted from
// this origin and from the other side's window:
//   tool -> host  "ready"            tool has loaded and is listening
//   host -> tool  "prefill"  data    values to start from (sent on every open)
//   tool -> host  "result"   data    the tool's scores; host closes the tool
//   tool -> host  "cancel"           close without a result

const CHANNEL = "ear-embed";

function post(target, type, data) {
  target.postMessage({ channel: CHANNEL, type, data }, location.origin);
}

function isOurs(event, fromWindow) {
  return (
    event.origin === location.origin &&
    event.source === fromWindow &&
    event.data?.channel === CHANNEL
  );
}

// ── Tool side ────────────────────────────────────────────────────────────────

export const isEmbedded =
  window.parent !== window && new URLSearchParams(location.search).has("embed");

if (isEmbedded) document.documentElement.classList.add("embedded");

/** Call once; cb(data) runs when the host sends its starting values. */
export function onPrefill(cb) {
  if (!isEmbedded) return;
  window.addEventListener("message", (event) => {
    if (isOurs(event, window.parent) && event.data.type === "prefill") {
      cb(event.data.data ?? {});
    }
  });
  post(window.parent, "ready");
}

export function sendResult(data) {
  if (isEmbedded) post(window.parent, "result", data);
}

export function cancel() {
  if (isEmbedded) post(window.parent, "cancel");
}

// ── Host side ────────────────────────────────────────────────────────────────

const STYLE = `
.embed-dialog {
  width: min(1100px, 96vw);
  height: min(900px, 94vh);
  padding: 0;
  border: none;
  border-radius: 12px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
  overflow: hidden;
}
.embed-dialog[open] { display: flex; flex-direction: column; }
.embed-dialog::backdrop { background: rgba(15, 23, 42, 0.45); }
.embed-dialog-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px 6px 14px;
  border-bottom: 1px solid #e2e8f0;
  font: 600 14px system-ui, sans-serif;
}
.embed-dialog-close {
  font: inherit;
  font-weight: 400;
  padding: 4px 10px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
}
.embed-dialog iframe { flex: 1; width: 100%; border: none; }
`;

function addStyleOnce() {
  if (document.getElementById("embed-dialog-style")) return;
  const style = document.createElement("style");
  style.id = "embed-dialog-style";
  style.textContent = STYLE;
  document.head.append(style);
}

/**
 * A tool that stays loaded between openings, so work in it (scored lists,
 * entries) is still there when it's opened again. Each open(prefill) shows
 * it, sends it `prefill`, and resolves with the result it sends, or null if
 * the user closes it without sending one.
 */
export function createToolSession(url, { title = "" } = {}) {
  addStyleOnce();
  const src = new URL(url, location.href);
  src.searchParams.set("embed", "1");

  const dialog = document.createElement("dialog");
  dialog.className = "embed-dialog";
  const bar = document.createElement("div");
  bar.className = "embed-dialog-bar";
  const heading = document.createElement("span");
  heading.textContent = title;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "embed-dialog-close";
  close.textContent = "Close";
  bar.append(heading, close);
  const iframe = document.createElement("iframe");
  iframe.title = title;
  dialog.append(bar, iframe);

  let ready = false;
  let pendingPrefill = null;
  let result = null;
  let resolveOpen = null;

  const onMessage = (event) => {
    if (!isOurs(event, iframe.contentWindow)) return;
    const { type, data } = event.data;
    if (type === "ready") {
      ready = true;
      if (pendingPrefill) post(iframe.contentWindow, "prefill", pendingPrefill);
      pendingPrefill = null;
    }
    if (type === "result") {
      result = data;
      dialog.close();
    }
    if (type === "cancel") dialog.close();
  };
  window.addEventListener("message", onMessage);
  close.addEventListener("click", () => dialog.close());
  // Close button, Escape, a result and a cancel all end up here
  dialog.addEventListener("close", () => {
    resolveOpen?.(result);
    resolveOpen = null;
  });

  return {
    open(prefill = {}) {
      // Loaded on first open; the dialog is never moved, which would reload it
      if (!dialog.isConnected) {
        document.body.append(dialog);
        iframe.src = src.href;
      }
      if (ready) post(iframe.contentWindow, "prefill", prefill);
      else pendingPrefill = prefill;
      result = null;
      return new Promise((resolve) => {
        resolveOpen = resolve;
        dialog.showModal();
      });
    },
    dispose() {
      window.removeEventListener("message", onMessage);
      dialog.remove();
    },
  };
}

/**
 * Open `url` once in a modal and send it `prefill`; the tool is discarded
 * when it closes. Resolves with its result, or null.
 */
export async function openTool(url, { title = "", prefill = {} } = {}) {
  const session = createToolSession(url, { title });
  const result = await session.open(prefill);
  session.dispose();
  return result;
}
