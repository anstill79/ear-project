// Browser-side test helpers. tests/run.mjs injects this into index.html (which defines AG).
//  - drawAudiogram(spec): draws a synthetic audiogram whose correct answer is known.
//  - T.runSynthetic(spec) / T.runImage(dataUrl, expected): run the reader, score it, build a report image.
// Classic script: no modules, no imports.
(function () {
  'use strict';

  // ---------- Synthetic audiogram generator ----------
  // spec: { right: {ac, bc}, left: {ac, bc} } with entries { "<freq>": { db, masked } }
  // style options (all optional): W, H, f0 (125|250), dbTop, dbBot, r (symbol half-size), lw (line width),
  //   mono (all black ink), rightColor/leftColor/gridColor (CSS colours), dashLeft/dashRight (dashed ear line),
  //   blur (px), scale (resize factor), labels (axis text). A real case's style summary gives a ready-made set.
  function drawAudiogram(spec) {
    const W = spec.W || 700, H = spec.H || 600;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const f0 = spec.f0 || 250, nOct = f0 === 125 ? 7 : 6;
    const L = 80, R = W - 40, T = 50, B = H - 50;
    const dbTop = spec.dbTop ?? -10, dbBot = spec.dbBot ?? 120;
    const X = (f) => L + (Math.log2(f / f0) / (nOct - 1)) * (R - L);
    const Y = (d) => T + ((d - dbTop) / (dbBot - dbTop)) * (B - T);

    x.strokeStyle = spec.gridColor || '#888'; x.lineWidth = 1;
    for (let d = dbTop; d <= dbBot; d += 10) { const yy = Math.round(Y(d)) + 0.5; x.beginPath(); x.moveTo(L, yy); x.lineTo(R, yy); x.stroke(); }
    for (let k = 0; k < nOct; k++) { const xx = Math.round(X(f0 * 2 ** k)) + 0.5; x.beginPath(); x.moveTo(xx, T); x.lineTo(xx, B); x.stroke(); }
    x.setLineDash([3, 3]);
    for (const f of [750, 1500, 3000, 6000]) { const xx = Math.round(X(f)) + 0.5; x.beginPath(); x.moveTo(xx, T); x.lineTo(xx, B); x.stroke(); }
    x.setLineDash([]);
    if (spec.labels !== false) {
      x.fillStyle = '#000'; x.font = '12px sans-serif';
      for (let d = dbTop; d <= dbBot; d += 10) x.fillText(String(d), L - 30, Y(d) + 4);
      for (let k = 0; k < nOct; k++) x.fillText(String(f0 * 2 ** k), X(f0 * 2 ** k) - 10, T - 8);
    }

    const r = spec.r || 7, lw = spec.lw || 2;
    const col = { right: spec.rightColor || (spec.mono ? '#000' : '#d00'), left: spec.leftColor || (spec.mono ? '#000' : '#0040e0') };
    const sym = (ear, masked, cx, cy) => {
      x.strokeStyle = col[ear]; x.lineWidth = lw; x.beginPath();
      if (ear === 'right' && !masked) x.arc(cx, cy, r, 0, Math.PI * 2);
      else if (ear === 'right') { x.moveTo(cx, cy - r); x.lineTo(cx + r, cy + r * 0.8); x.lineTo(cx - r, cy + r * 0.8); x.closePath(); }
      else if (!masked) { x.moveTo(cx - r, cy - r); x.lineTo(cx + r, cy + r); x.moveTo(cx + r, cy - r); x.lineTo(cx - r, cy + r); }
      else x.rect(cx - r, cy - r, 2 * r, 2 * r);
      x.stroke();
    };
    for (const ear of ['right', 'left']) {
      const pts = Object.entries(spec[ear].ac || {}).map(([f, v]) => [X(+f), Y(v.db), v.masked]).sort((a, b) => a[0] - b[0]);
      x.strokeStyle = col[ear]; x.lineWidth = lw * 0.75;
      if ((spec.dashLeft && ear === 'left') || (spec.dashRight && ear === 'right')) x.setLineDash([6, 4]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i], d = Math.hypot(bx - ax, by - ay);
        x.beginPath(); x.moveTo(ax + ((bx - ax) / d) * r, ay + ((by - ay) / d) * r); x.lineTo(bx - ((bx - ax) / d) * r, by - ((by - ay) / d) * r); x.stroke();
      }
      x.setLineDash([]);
      for (const [px, py, m] of pts) sym(ear, m, px, py);
      for (const [f, v] of Object.entries(spec[ear].bc || {})) {
        // Bone conduction: right "<" / "[" left of the column, left ">" / "]" right of it.
        const s = ear === 'right' ? 1 : -1, cx = X(+f) - s * r * 2, cy = Y(v.db);
        x.strokeStyle = col[ear]; x.lineWidth = lw; x.beginPath();
        if (v.masked) { x.moveTo(cx + s * r * 0.5, cy - r); x.lineTo(cx - s * r * 0.5, cy - r); x.lineTo(cx - s * r * 0.5, cy + r); x.lineTo(cx + s * r * 0.5, cy + r); }
        else { x.moveTo(cx + s * r * 0.5, cy - r); x.lineTo(cx - s * r * 0.5, cy); x.lineTo(cx + s * r * 0.5, cy + r); }
        x.stroke();
      }
    }

    let out = c, k = 1;
    if (spec.blur) { const c2 = document.createElement('canvas'); c2.width = W; c2.height = H; const y = c2.getContext('2d'); y.filter = `blur(${spec.blur}px)`; y.drawImage(c, 0, 0); out = c2; }
    if (spec.scale) {
      k = spec.scale;
      const c2 = document.createElement('canvas'); c2.width = Math.round(W * k); c2.height = Math.round(H * k);
      const y = c2.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(out, 0, 0, c2.width, c2.height); out = c2;
    }
    // True geometry, in output-image pixels, for drawing the expected marks.
    return { canvas: out, xForFreq: (f) => X(f) * k, yForDb: (d) => Y(d) * k, r: r * k };
  }

  // ---------- Running and scoring ----------
  function imageData(canvas) { return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height); }

  function score(canvas, expected, settings, geom) {
    const t0 = performance.now();
    const img = imageData(canvas);
    const out = AG.extract(img, settings || {});
    const ms = Math.round(performance.now() - t0);
    const cmp = AG.compare(out.result, expected);
    const bad = cmp.rows.filter((r) => r.status !== 'ok');
    // Expected marks go where the true geometry says (synthetic) or, for real images, where the reader's grid says.
    const g = geom || (out.ok ? { xForFreq: out.grid.xForFreq, yForDb: out.grid.yForDb, r: out.grid.rowPx * 0.25 } : null);
    return {
      ok: out.ok, ms, summary: cmp.summary, found: out.result,
      errors: bad.map((r) => `${r.ear} ${r.kind.toUpperCase()} ${r.freq}: ${r.status} (expected ${fmt(r.exp)}, got ${fmt(r.got)})`),
      warnings: (out.diag.stages.grid || {}).warnings || [],
      diag: out.diag.stages,
      style: styleSummary(img, out, settings || {}),
      png: report(canvas, out, cmp, g).toDataURL('image/png'),
    };
  }
  const fmt = (v) => (v ? `${v.db}${v.masked ? 'm' : ''}` : '-');

  // ---------- Style summary: how an image looks, with no pixels and no values ----------
  // Lets a failing real case be copied as a synthetic look-alike without sharing the image.
  // `synthStyle` is ready to paste into tests/cases.mjs styles (drawAudiogram options).
  function styleSummary(img, out, settings) {
    const { width: w, height: h, data } = img;
    const ink = AG.ink.classify(img, settings.ink || { mode: settings.mode });
    const nonBg = Math.max(1, w * h - ink.counts.bg);
    const pct = (n) => +((100 * n) / nonBg).toFixed(1);
    const s = {
      image: { width: w, height: h },
      ink: { mode: ink.mode, percentOfInk: { blackGray: pct(ink.counts.neutral), red: pct(ink.counts.red), blue: pct(ink.counts.blue), otherColor: pct(ink.counts.other) } },
    };
    if (!out.ok) { s.note = 'Grid not found, so only image size and ink are known.'; return s; }

    const G = out.grid, gd = out.diag.stages.grid, P = G.plot, L = ink.labels, M = G.gridMask;
    // Colour of each kind of ink: average of its darker half, so edge pixels blended with white don't wash it out.
    const kindOf = (i, x, y) => {
      const l = L[i];
      if (l === AG.ink.RED) return 'red';
      if (l === AG.ink.BLUE) return 'blue';
      if (l !== AG.ink.NEUTRAL) return null;
      const inPlot = x >= P.x0 && x <= P.x1 && y >= P.y0 && y <= P.y1; // outside it, label text shares the gridline rows
      if (M[i]) return inPlot ? 'grid' : null;
      return ink.mode !== 'color' && inPlot ? 'blackMarks' : null;
    };
    const lumSum = {}, lumN = {};
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = kindOf(i, x, y);
      if (k) { lumSum[k] = (lumSum[k] || 0) + ink.lum[i]; lumN[k] = (lumN[k] || 0) + 1; }
    }
    const sums = {};
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, k = kindOf(i, x, y);
      if (!k || ink.lum[i] > lumSum[k] / lumN[k]) continue;
      const a = (sums[k] ||= [0, 0, 0, 0]); a[0] += data[i * 4]; a[1] += data[i * 4 + 1]; a[2] += data[i * 4 + 2]; a[3]++;
    }
    const hex = (a) => (!a || a[3] < 20 ? null : '#' + a.slice(0, 3).map((v) => Math.round(v / a[3]).toString(16).padStart(2, '0')).join(''));
    s.colors = Object.fromEntries(['red', 'blue', 'grid', 'blackMarks'].map((k) => [k, hex(sums[k])]));

    // Gridline thickness: run of grid pixels through each horizontal line, measured between octave columns.
    const probeX = Math.round(G.columns[0].x + G.octPx * 0.3), th = [];
    for (const yLine of gd.hLines) {
      let y0 = Math.round(yLine), y1 = y0;
      if (!M[y0 * w + probeX]) continue;
      while (y0 > 0 && M[(y0 - 1) * w + probeX]) y0--;
      while (y1 < h - 1 && M[(y1 + 1) * w + probeX]) y1++;
      th.push(y1 - y0 + 1);
    }
    s.grid = {
      plotWidth: P.x1 - P.x0, plotHeight: P.y1 - P.y0,
      pxPer10dB: +gd.db.pxPer10dB.toFixed(1), pxPerOctave: +gd.freq.octavePx.toFixed(1),
      dbRange: [gd.db.dbTop, gd.db.dbBottom], freqRange: [gd.freq.freqStart, gd.freq.fEnd],
      horizontalLines: gd.hLines.length, verticalLines: gd.vLines.length, octaveLines: gd.freq.octaveLines,
      lineThickness: AG.util.median(th),
      warnings: gd.warnings,
    };

    // Symbols and lines, per ear, measured around the points the reader chose.
    const earInk = (ear) => (i) => (ink.mode === 'color' ? L[i] === (ear === 'right' ? AG.ink.RED : AG.ink.BLUE) : L[i] === AG.ink.NEUTRAL && !M[i]);
    s.ears = {};
    for (const ear of ['right', 'left']) {
      const tr = out.diag.stages.trace[ear], isInk = earInk(ear), sizes = [];
      const pts = tr.path.map((n) => ({ x: G.columns.find((c) => c.freq === n.freq).x, y: G.yForDb(n.dbExact), shared: n.shared }));
      for (const p of pts) if (!p.shared) sizes.push(markSize(isInk, w, h, p.x, p.y, G.rowPx * 0.6));
      const inkHex = ink.mode === 'color' ? s.colors[ear === 'right' ? 'red' : 'blue'] : s.colors.blackMarks;
      const inkLum = inkHex ? lumOf(inkHex) : 0;
      const darkness = (i) => (M[i] ? NaN : Math.max(0, Math.min(1, (255 - ink.lum[i]) / Math.max(1, 255 - inkLum))));
      let gaps = 0, len = 0; const thick = [];
      for (let k = 1; k < pts.length; k++) { const g = lineGaps(isInk, w, pts[k - 1], pts[k], G.rowPx * 0.45, darkness); gaps += g.gaps; len += g.length; thick.push(...g.thickness); }
      const kinds = {};
      for (const n of tr.path) if (n.kind) kinds[n.kind] = (kinds[n.kind] || 0) + 1;
      s.ears[ear] = {
        pointsFound: tr.path.length,
        symbolSizePx: sizes.length ? AG.util.median(sizes.filter((v) => v > 0)) : null,
        strokePx: tr.stroke,
        lineThicknessPx: thick.length ? +AG.util.median(thick).toFixed(2) : null, // from how dark a cross-section of the line is
        lineGapsPer100px: len > 20 ? +((100 * gaps) / len).toFixed(1) : null, // ~0 solid; several = dashed or dotted
        symbolsSeen: kinds,
      };
    }
    s.boneMarksFound = out.diag.stages.bone.length;

    const ears = Object.values(s.ears), sz = ears.map((e) => e.symbolSizePx).filter(Boolean);
    const lt = ears.map((e) => e.lineThicknessPx).filter(Boolean);
    // drawAudiogram draws lines at 0.75 x the symbol stroke, and a symbol's height is 2r plus one stroke.
    const lw = lt.length ? +(AG.util.median(lt) / 0.75).toFixed(2) : Math.max(1, AG.util.median(ears.map((e) => e.strokePx)));
    s.synthStyle = {
      W: s.grid.plotWidth + 120, H: s.grid.plotHeight + 100, f0: gd.freq.freqStart === 125 ? 125 : 250,
      dbTop: gd.db.dbTop, dbBot: gd.db.dbBottom,
      r: sz.length ? Math.max(3, +((AG.util.median(sz) - lw) / 2).toFixed(1)) : 7, lw,
      mono: ink.mode !== 'color',
      ...(ink.mode === 'color' ? { rightColor: s.colors.red, leftColor: s.colors.blue } : { rightColor: s.colors.blackMarks, leftColor: s.colors.blackMarks }),
      gridColor: s.colors.grid,
      dashRight: (s.ears.right.lineGapsPer100px ?? 0) >= 2, dashLeft: (s.ears.left.lineGapsPer100px ?? 0) >= 2,
    };
    return s;
  }

  const lumOf = (hex) => { const v = parseInt(hex.slice(1), 16); return 0.299 * (v >> 16) + 0.587 * ((v >> 8) & 255) + 0.114 * (v & 255); };

  // Size of the mark at (cx, cy): height of the ink connected to the centre, inside a window.
  // Connection may jump gaps up to 3 px: in black-ink charts the reader erases gridline pixels, cutting marks apart.
  function markSize(isInk, w, h, cx, cy, R) {
    const x0 = Math.max(0, Math.round(cx - R)), x1 = Math.min(w - 1, Math.round(cx + R));
    const y0 = Math.max(0, Math.round(cy - R)), y1 = Math.min(h - 1, Math.round(cy + R));
    let start = -1, best = Infinity;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < best && isInk(y * w + x)) { best = d; start = y * w + x; }
    }
    if (start < 0) return 0;
    const seen = new Set([start]), stack = [start];
    const band = R * 0.8; // only ink this close to the centre column counts towards height, so lines add little
    let by0 = h, by1 = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      if (Math.abs(x - cx) <= band) { if (y < by0) by0 = y; if (y > by1) by1 = y; }
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * w + nx;
        if (nx < x0 || nx > x1 || ny < y0 || ny > y1 || seen.has(j) || !isInk(j)) continue;
        seen.add(j); stack.push(j);
      }
    }
    return by1 >= by0 ? by1 - by0 + 1 : 0;
  }

  // Gaps in the drawn line between two points (ends trimmed by `skip` to leave the symbols out).
  // A gap is 2+ consecutive samples with no ink within 1 px of the straight path.
  // Also samples line thickness: summed darkness (0..1 per pixel) across the line, skipping cross-sections that touch the grid.
  function lineGaps(isInk, w, a, b, skip, darkness) {
    const L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
    let gaps = 0, miss = 0, n = 0; const thickness = [];
    for (let t = skip; t <= L - skip; t += 1) {
      const px = Math.round(a.x + ux * t), py = Math.round(a.y + uy * t);
      let hit = false;
      for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) if (isInk((py + dy) * w + px + dx)) hit = true;
      if (hit) { if (miss >= 2) gaps++; miss = 0; } else miss++;
      if (hit && darkness) {
        let sum = 0;
        for (let d = -4; d <= 4; d += 0.5) sum += 0.5 * darkness(Math.round(a.y + uy * t + ux * d) * w + Math.round(a.x + ux * t - uy * d));
        if (!Number.isNaN(sum)) thickness.push(sum);
      }
      n++;
    }
    return { gaps, length: n, thickness };
  }

  // ---------- Report image: [expected | reader found], with every mistake circled in orange on both sides ----------
  const COL = { red: '#e00', blue: '#0046ff', green: '#00a03c', lightgreen: '#78d28c', gray: '#999', right: '#e00', left: '#0046ff' };

  function report(src, out, cmp, g) {
    const w = src.width, h = src.height, head = 22, gap = 12;
    const c = document.createElement('canvas'); c.width = w * 2 + gap; c.height = h + head;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.font = 'bold 13px sans-serif'; x.fillStyle = '#000';
    x.fillText('EXPECTED', 6, 15); x.fillText(out.ok ? 'READER FOUND' : 'READER FOUND (grid not found)', w + gap + 6, 15);
    for (const ox of [0, w + gap]) {
      x.drawImage(src, ox, head);
      x.fillStyle = 'rgba(255,255,255,0.6)'; x.fillRect(ox, head, w, h);
    }
    x.font = '11px sans-serif';
    const r = g ? Math.max(4, g.r) : 6;
    const mark = (ox, cx, cy, color, label, kind) => {
      x.strokeStyle = x.fillStyle = color; x.lineWidth = 2; x.beginPath();
      if (kind === 'bc') x.strokeRect(ox + cx - r * 0.6, head + cy - r, r * 1.2, r * 2);
      else { x.arc(ox + cx, head + cy, r, 0, Math.PI * 2); x.stroke(); }
      x.fillText(label, ox + cx + r + 2, head + cy - r);
    };
    // Left panel: expected values.
    if (g) for (const row of cmp.rows) if (row.exp) {
      const bx = row.kind === 'bc' ? (row.ear === 'right' ? -2 : 2) * r : 0;
      mark(0, g.xForFreq(row.freq) + bx, g.yForDb(row.exp.db), COL[row.ear], fmt(row.exp), row.kind);
    }
    // Right panel: the reader's own overlay.
    const ox = w + gap;
    for (const s of out.overlay) {
      if (s.t === 'box') continue;
      x.strokeStyle = x.fillStyle = COL[s.c] || '#999'; x.lineWidth = s.w || (s.t === 'mark' ? 2 : 1); x.beginPath();
      if (s.t === 'line') { x.moveTo(ox + s.x0, head + s.y0); x.lineTo(ox + s.x1, head + s.y1); x.stroke(); }
      else if (s.t === 'rect') { x.strokeRect(ox + s.x0, head + s.y0, s.x1 - s.x0, s.y1 - s.y0); if (s.label) x.fillText(s.label, ox + s.x1 + 2, head + s.y0 + 8); }
      else if (s.t === 'mark') { x.arc(ox + s.x, head + s.y, s.r, 0, Math.PI * 2); x.stroke(); if (s.label) x.fillText(s.label, ox + s.x + s.r + 2, head + s.y - s.r); }
    }
    // Mistakes: orange ring at the expected spot (or at the reader's spot for an extra value), on both panels.
    const stacked = new Map(); // labels at the same spot stack downwards instead of overlapping
    if (g) for (const row of cmp.rows) if (row.status !== 'ok') {
      const v = row.exp || row.got, cx = g.xForFreq(row.freq), cy = g.yForDb(v.db);
      for (const px of [0, ox]) {
        x.strokeStyle = '#ff8c00'; x.lineWidth = 3; x.beginPath(); x.arc(px + cx, head + cy, r * 2, 0, Math.PI * 2); x.stroke();
      }
      const key = `${Math.round(cx / 10)},${Math.round(cy / 10)}`, n = stacked.get(key) || 0; stacked.set(key, n + 1);
      const what = `${row.ear === 'right' ? 'R' : 'L'} ${row.kind.toUpperCase()}`;
      const text = row.status === 'missing' ? `${what} missed` : row.status === 'extra' ? `${what} extra ${fmt(row.got)}` : `${what} got ${fmt(row.got)}`;
      x.font = 'bold 11px sans-serif'; const tw = x.measureText(text).width;
      const tx = Math.min(ox + cx - r * 2, c.width - tw - 2), ty = head + cy + r * 2 + 12 + n * 13;
      x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(tx - 1, ty - 10, tw + 2, 13);
      x.fillStyle = '#c05a00'; x.fillText(text, tx, ty);
      x.font = '11px sans-serif';
    }
    return c;
  }

  window.T = {
    drawAudiogram,
    runSynthetic(spec) { const g = drawAudiogram(spec); return score(g.canvas, spec, spec.settings, g); },
    async runImage(dataUrl, expected) {
      const im = new Image(); im.src = dataUrl; await im.decode();
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0);
      return score(c, expected, expected.settings);
    },
  };
})();
