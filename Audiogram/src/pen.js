// Pen and highlighter: freehand marks over the audiograms and change charts.
// Each chart canvas gets a transparent canvas on top. While a tool is on,
// that layer takes the pointer, so drawing never reaches the chart (nothing
// is plotted and the change charts don't switch view). Marks print with the
// report.

const TOOLS = {
  pen: { width: 2, alpha: 1 },
  highlighter: { width: 14, alpha: 0.4 },
};
const PEN_COLOR = "#222";
const SURFACE_IDS = ["audiogram_R", "audiogram_L", "audiogram_overlay", "change_R", "change_L"];

const surfaces = [];
const history = []; // the surface each stroke went on, oldest first, for Undo
let tool = null; // "pen" | "highlighter" | null
let highlightColor = "#ffe600";

// Pointer over the drawing layer: a pencil, or a marker in the highlight
// color, with the hotspot at the tip
function svgCursor(svg, x, y) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, crosshair`;
}
const PEN_CURSOR = svgCursor(
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
    <path d="M2.5 21.5l1.6-5.6L16.3 3.7l4 4L8.1 19.9z" fill="#fff" stroke="${PEN_COLOR}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M14 6l4 4" stroke="${PEN_COLOR}" stroke-width="1.4"/>
    <path d="M2.5 21.5l1.1-3.9 2.8 2.8z" fill="${PEN_COLOR}"/>
  </svg>`,
  2,
  21
);
function highlighterCursor(color) {
  return svgCursor(
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">
      <g transform="rotate(45 12 12)" stroke="#222" stroke-linejoin="round">
        <rect x="8.5" y="0.5" width="7" height="12" rx="1.2" fill="#fff" stroke-width="1.2"/>
        <rect x="8.5" y="0.5" width="7" height="3" rx="1.2" fill="${color}" stroke-width="1.2"/>
        <path d="M9 12.5h6l-1 3.5h-4z" fill="#fff" stroke-width="1"/>
        <path d="M10 16h4l-0.6 5.2l-3.4-1.6z" fill="${color}" stroke-width="1"/>
      </g>
    </svg>`,
    6,
    18
  );
}

function setCursor() {
  const grid = document.querySelector(".grid-container");
  if (tool === "pen") grid.style.setProperty("--pen-cursor", PEN_CURSOR);
  else if (tool === "highlighter") grid.style.setProperty("--pen-cursor", highlighterCursor(highlightColor));
  else grid.style.removeProperty("--pen-cursor");
}

function drawStroke(ctx, { points, color, width, alpha }) {
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (points.length === 1) ctx.lineTo(points[0][0] + 0.1, points[0][1]);
  ctx.stroke();
}

function redraw(surface) {
  const { canvas, strokes } = surface;
  const ctx = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // Highlights go under the ink so pen marks stay crisp
  strokes.filter((s) => s.tool === "highlighter").forEach((s) => drawStroke(ctx, s));
  strokes.filter((s) => s.tool === "pen").forEach((s) => drawStroke(ctx, s));
  ctx.globalAlpha = 1;
}

// Match the chart's size. A hidden chart (e.g. the overlay in split view)
// measures 0 and is sized when it appears.
function resize(surface) {
  const { width, height } = surface.target.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = window.devicePixelRatio || 1;
  surface.canvas.width = Math.round(width * ratio);
  surface.canvas.height = Math.round(height * ratio);
  surface.canvas.style.width = `${width}px`;
  surface.canvas.style.height = `${height}px`;
  redraw(surface);
}

function addSurface(target) {
  const wrap = document.createElement("span");
  wrap.className = "pen-wrap";
  target.replaceWith(wrap);
  const canvas = document.createElement("canvas");
  canvas.className = "pen-layer";
  wrap.append(target, canvas);

  const surface = { target, canvas, strokes: [] };
  surfaces.push(surface);
  new ResizeObserver(() => resize(surface)).observe(target);

  let stroke = null;
  let anchor = null; // index of the point a Shift-held straight segment starts from
  const pointAt = (event) => {
    const rect = canvas.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  };
  canvas.addEventListener("pointerdown", (event) => {
    if (!tool) return;
    canvas.setPointerCapture(event.pointerId);
    stroke = {
      tool,
      color: tool === "highlighter" ? highlightColor : PEN_COLOR,
      ...TOOLS[tool],
      points: [pointAt(event)],
    };
    surface.strokes.push(stroke);
    history.push(surface);
    redraw(surface);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!stroke) return;
    const point = pointAt(event);
    if (event.shiftKey) {
      // Shift: a straight line from where Shift was first held, along
      // whichever axis the drag has moved further in
      if (anchor === null) anchor = stroke.points.length - 1;
      const [x0, y0] = stroke.points[anchor];
      const [x, y] = point;
      stroke.points.length = anchor + 1;
      stroke.points.push(Math.abs(x - x0) >= Math.abs(y - y0) ? [x, y0] : [x0, y]);
    } else {
      anchor = null;
      stroke.points.push(point);
    }
    redraw(surface);
  });
  const end = () => {
    stroke = null;
    anchor = null;
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
}

// "pen", "highlighter" or null (back to plotting)
export function setTool(next) {
  tool = next;
  const grid = document.querySelector(".grid-container");
  grid.classList.toggle("pen-on", !!tool);
  grid.classList.toggle("highlighter-on", tool === "highlighter");
  document.getElementById("pen_button").setAttribute("aria-pressed", String(tool === "pen"));
  document
    .getElementById("highlighter_button")
    .setAttribute("aria-pressed", String(tool === "highlighter"));
  setCursor();
}

// Kept for callers that only turn drawing off
export function setPen(on) {
  setTool(on ? "pen" : null);
}

function setHighlightColor(color) {
  highlightColor = color;
  document.getElementById("highlighter_button").style.setProperty("--highlight", color);
  document.querySelectorAll(".highlight-swatch").forEach((swatch) => {
    swatch.setAttribute("aria-pressed", String(swatch.dataset.color === color));
  });
  const picker = document.getElementById("highlight_custom");
  picker.value = color;
  setCursor();
  // The picker shows as chosen when its color is none of the swatches
  picker.classList.toggle(
    "is-selected",
    ![...document.querySelectorAll(".highlight-swatch")].some((s) => s.dataset.color === color)
  );
}

function undo() {
  const surface = history.pop();
  if (!surface) return;
  surface.strokes.pop();
  redraw(surface);
}

function clearAll() {
  history.length = 0;
  surfaces.forEach((surface) => {
    surface.strokes.length = 0;
    redraw(surface);
  });
}

// Call before the charts are created: it wraps each chart canvas.
export function initPen() {
  SURFACE_IDS.forEach((id) => addSurface(document.getElementById(id)));
  document
    .getElementById("pen_button")
    .addEventListener("click", () => setTool(tool === "pen" ? null : "pen"));
  document
    .getElementById("highlighter_button")
    .addEventListener("click", () => setTool(tool === "highlighter" ? null : "highlighter"));
  document.getElementById("pen_undo").addEventListener("click", undo);
  document.getElementById("pen_clear").addEventListener("click", clearAll);
  document.querySelectorAll(".highlight-swatch").forEach((swatch) => {
    swatch.style.setProperty("--swatch", swatch.dataset.color);
    swatch.addEventListener("click", () => setHighlightColor(swatch.dataset.color));
  });
  document
    .getElementById("highlight_custom")
    .addEventListener("input", (event) => setHighlightColor(event.target.value));
  setHighlightColor(highlightColor);
}
