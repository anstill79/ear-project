// Browser-side test helpers. tests/run.mjs injects this into index.html (which defines AG).
//  - drawAudiogram(spec): draws a synthetic audiogram whose correct answer is known.
//  - T.runSynthetic(spec) / T.runImage(dataUrl, expected): run the reader, score it, build a report image.
// Classic script: no modules, no imports.
(function () {
  'use strict';

  // ---------- Synthetic audiogram generator ----------
  // spec: { right: {ac, bc}, left: {ac, bc} } with entries { "<freq>": { db, masked } }
  // style options (all optional): W, H, f0 (125|250), dbTop, dbBot, r (symbol half-size), lw (line width),
  //   mono (all black ink), dashLeft (dashed left-ear line), blur (px), scale (resize factor), labels (axis text).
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
    const col = { right: spec.mono ? '#000' : '#d00', left: spec.mono ? '#000' : '#0040e0' };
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
      if (spec.dashLeft && ear === 'left') x.setLineDash([6, 4]);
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
    const out = AG.extract(imageData(canvas), settings || {});
    const ms = Math.round(performance.now() - t0);
    const cmp = AG.compare(out.result, expected);
    const bad = cmp.rows.filter((r) => r.status !== 'ok');
    // Expected marks go where the true geometry says (synthetic) or, for real images, where the reader's grid says.
    const g = geom || (out.ok ? { xForFreq: out.grid.xForFreq, yForDb: out.grid.yForDb, r: out.grid.rowPx * 0.25 } : null);
    return {
      ok: out.ok, ms, summary: cmp.summary,
      errors: bad.map((r) => `${r.ear} ${r.kind.toUpperCase()} ${r.freq}: ${r.status} (expected ${fmt(r.exp)}, got ${fmt(r.got)})`),
      warnings: (out.diag.stages.grid || {}).warnings || [],
      diag: out.diag.stages,
      png: report(canvas, out, cmp, g).toDataURL('image/png'),
    };
  }
  const fmt = (v) => (v ? `${v.db}${v.masked ? 'm' : ''}` : '-');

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
