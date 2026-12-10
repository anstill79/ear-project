// The pointer over each audiogram shows the symbol a click would plot: the
// chart's ear (the selected ear on the overlay) and the selected transducer,
// unmasked (masking is set afterwards with the masking buttons). AC and BC
// follow their size settings in Controls. The hotspot is the symbol's center,
// where the point lands.

import { BC_R, BC_L, AidedSymbol_R, AidedSymbol_L } from "./dataAndImages.js";
import { acPointSize } from "./adjustPointSizes.js";

const COLORS = { R: "rgba(255,0,0,0.7)", L: "rgba(0,0,255,0.7)" };
const AC_LINE_WIDTH = 2; // pointBorderWidth of the AC datasets
const MAX_CURSOR = 128; // browsers ignore cursor images larger than this

// Draws the symbol onto a canvas at `scale` device pixels per CSS pixel.
// Returns the canvas and its CSS-pixel size.
function drawSymbol(ear, transducer, scale) {
  let width;
  let height;
  let paint;
  if (transducer === "BC") {
    const img = ear === "R" ? BC_R : BC_L;
    if (!img.complete || !img.naturalWidth) return null;
    width = img.width;
    height = img.height;
    paint = (ctx) => ctx.drawImage(img, 0, 0, width, height);
  } else if (transducer === "Aided") {
    const symbol = ear === "R" ? AidedSymbol_R : AidedSymbol_L;
    width = symbol.width;
    height = symbol.height;
    paint = (ctx) => ctx.drawImage(symbol, 0, 0, width, height);
  } else {
    // AC: right "circle", left "crossRot" (an X), drawn as Chart.js draws them
    const r = acPointSize;
    width = height = Math.ceil(2 * r + AC_LINE_WIDTH + 2);
    paint = (ctx) => {
      const c = width / 2;
      ctx.strokeStyle = COLORS[ear];
      ctx.lineWidth = AC_LINE_WIDTH;
      ctx.beginPath();
      if (ear === "R") {
        ctx.arc(c, c, r, 0, 2 * Math.PI);
      } else {
        const d = r * Math.SQRT1_2;
        ctx.moveTo(c - d, c - d);
        ctx.lineTo(c + d, c + d);
        ctx.moveTo(c - d, c + d);
        ctx.lineTo(c + d, c - d);
      }
      ctx.stroke();
    };
  }
  // Keep the device-pixel image within the browser's cursor limit
  scale = Math.min(scale, MAX_CURSOR / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  paint(ctx);
  return { canvas, width, height, scale };
}

const cache = new Map();

function cursorFor(ear, transducer) {
  const key = [ear, transducer, acPointSize, BC_R.width, BC_R.height, AidedSymbol_R.width].join();
  if (cache.has(key)) return cache.get(key);
  const one = drawSymbol(ear, transducer, 1);
  if (!one) return null;
  const two = drawSymbol(ear, transducer, 2);
  const x = Math.round(one.width / 2);
  const y = Math.round(one.height / 2);
  const cursor = {
    plain: `url(${one.canvas.toDataURL()}) ${x} ${y}, crosshair`,
    // Sharp on high-density screens where image-set is supported
    sharp: `image-set(url(${one.canvas.toDataURL()}) 1x, url(${two.canvas.toDataURL()}) ${two.scale}x) ${x} ${y}, crosshair`,
  };
  cache.set(key, cursor);
  return cursor;
}

function apply(canvas, ear, transducer) {
  const cursor = cursorFor(ear, transducer);
  if (!cursor) {
    canvas.style.cursor = "";
    return;
  }
  canvas.style.cursor = cursor.plain;
  // Ignored by browsers that don't take image-set here, leaving the plain one
  canvas.style.cursor = cursor.sharp;
}

let state = { transducer: "AC", overlayEar: "R" };

// Call when the transducer, the overlay's ear or a symbol size changes
export function refreshPlotCursor(next = {}) {
  state = { ...state, ...next };
  const { transducer, overlayEar } = state;
  apply(document.getElementById("audiogram_R"), "R", transducer);
  apply(document.getElementById("audiogram_L"), "L", transducer);
  apply(document.getElementById("audiogram_overlay"), overlayEar, transducer);
}

// The BC images may still be loading on the first refresh
[BC_R, BC_L].forEach((img) => img.addEventListener("load", () => refreshPlotCursor()));
