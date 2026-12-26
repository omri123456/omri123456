/*
 * charts.js: canvas plots shared by SIGNAL and DASHBOARD. One series per plot,
 * recessive grid, scrub crosshair with a readout, pinch/drag/button zoom.
 */
(function () {
  'use strict';
  const FONT = '12px -apple-system, "SF Pro Text", system-ui, sans-serif';
  const sizes = new WeakMap(), pending = new WeakMap();
  const ro = new ResizeObserver((es) => { for (const e of es) { sizes.set(e.target, [e.contentRect.width, e.contentRect.height]); const f = pending.get(e.target); if (f) f(); } });

  // Crisp canvas in CSS pixels. Size comes from a ResizeObserver, so drawing never forces layout.
  function fit(c, onResize) {
    if (!sizes.has(c)) { sizes.set(c, [c.clientWidth, c.clientHeight]); ro.observe(c); }
    if (onResize) pending.set(c, onResize);
    const [w, h] = sizes.get(c), r = Anim.dpr, W = Math.round(w * r), H = Math.round(h * r);
    if (!W || !H) return null;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    g.setTransform(r, 0, 0, r, 0, 0);
    return { g, w, h };
  }

  function ticks(a, b, n) {
    const raw = (b - a) / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p, out = [];
    for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + 1e-9; v += step) out.push(Math.abs(v) < 1e-9 ? 0 : v);
    return out;
  }

  /*
   * Plot. set({ n, x(i), y(i), full:[x0,x1], y0, y1, marks:[{x,label}], band:[a,b], empty })
   * opts: { color, yFmt, xFmt, fill, height, label, zoom, minSpan }
   */
  class Plot {
    constructor(canvas, opts) {
      this.c = canvas; this.o = Object.assign({ color: 'cyan', yFmt: (v) => v, xFmt: (v) => v, minSpan: 1, pad: 38 }, opts);
      this.view = null; this.scrub = null; this.d = null;
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', this.o.label || '');
      gestures(canvas, this);
    }
    set(d) { this.d = d; this.draw(); }
    get x() { const f = this.d.full; if (!this.view) return f; return this.view; }
    zoom(k, at) {
      if (!this.d || !this.o.zoom) return;
      const f = this.d.full, v = this.x, span = Math.min(f[1] - f[0], Math.max(this.o.minSpan, (v[1] - v[0]) / k));
      const c = at == null ? 0.5 : at, a = v[0] + c * (v[1] - v[0]) - c * span;
      this.setView(a, a + span);
    }
    pan(dx) { if (this.view) { const s = this.view[1] - this.view[0]; this.setView(this.view[0] - dx * s, this.view[1] - dx * s); } }
    setView(a, b) {
      const f = this.d.full, s = b - a;
      if (s >= f[1] - f[0] - 1e-9) this.view = null;
      else { a = Math.max(f[0], Math.min(f[1] - s, a)); this.view = [a, a + s]; }
      if (this.o.onView) this.o.onView(this.view);
      this.draw();
    }
    reset() { this.view = null; if (this.o.onView) this.o.onView(null); this.draw(); }

    draw() {
      const d = this.d; if (!d) return;
      const f = fit(this.c, () => this.draw()); if (!f) return;
      const { g, w, h } = f, T = Anim.theme, L = this.o.pad, B = 20, top = 8, R = 10;
      const [x0, x1] = this.x, X = (v) => L + ((v - x0) / (x1 - x0)) * (w - L - R), Y = (v) => top + (1 - (v - d.y0) / (d.y1 - d.y0)) * (h - top - B);
      g.clearRect(0, 0, w, h); g.font = FONT; g.lineWidth = 1; g.textBaseline = 'middle';
      this.map = { X, Y, L, R, w, x0, x1 };
      if (d.band) { g.fillStyle = Anim.rgba(T.blue, 0.16); const a = Math.max(L, X(d.band[0])), b = Math.min(w - R, X(d.band[1])); if (b > a) g.fillRect(a, top, b - a, h - top - B); }
      g.strokeStyle = T.line; g.fillStyle = T.muted; g.textAlign = 'right';
      for (const v of d.yt || ticks(d.y0, d.y1, 3)) { const y = Math.round(Y(v)) + 0.5; g.beginPath(); g.moveTo(L, y); g.lineTo(w - R, y); g.stroke(); g.fillText(this.o.yFmt(v), L - 6, y); }
      g.textAlign = 'center';
      let lastX = -99; for (const v of ticks(x0, x1, w < 420 ? 3 : 6)) { const s = this.o.xFmt(v), hw = g.measureText(s).width / 2; const cx = Math.max(L + hw, Math.min(w - hw - 2, X(v))); if (cx - hw < lastX + 8) continue; lastX = cx + hw; g.fillText(s, cx, h - 8); }
      if (d.empty) { g.fillStyle = T.muted; g.fillText(d.empty, (L + w - R) / 2, (top + h - B) / 2); return; }
      g.save(); g.beginPath(); g.rect(L, top - 4, w - L - R + 4, h - top - B + 8); g.clip();
      const col = T[this.o.color];
      g.strokeStyle = col; g.lineWidth = d.dense ? 1 : 2; g.lineJoin = 'round';
      if (d.dense) this.drawDense(g, d, X, Y, L, w - R, x0, x1); else this.drawLine(g, d, X, Y, col, h - B);
      for (const m of d.marks || []) {
        g.strokeStyle = T.ink; g.lineWidth = 1; g.beginPath(); g.arc(X(m.x), Y(m.y), 4.5, 0, 7); g.fillStyle = T.well; g.fill(); g.stroke();
        g.fillStyle = T.ink; g.textAlign = X(m.x) > w - 60 ? 'right' : 'left'; g.fillText(m.label, X(m.x) + (X(m.x) > w - 60 ? -8 : 8), Math.max(top + 6, Y(m.y) - 8));
      }
      g.restore();
      if (this.scrub != null) this.drawScrub(g, d, X, Y, top, h - B, w, L, R);
    }
    // Many samples per pixel: draw each column's min–max so no peak is lost.
    drawDense(g, d, X, Y, xa, xb, x0, x1) {
      const per = (d.full[1] - d.full[0]) / d.n, i0 = Math.max(0, Math.floor((x0 - d.full[0]) / per)), i1 = Math.min(d.n - 1, Math.ceil((x1 - d.full[0]) / per));
      g.beginPath();
      if (!d.lo && (i1 - i0) < (xb - xa) * 1.5) { for (let i = i0; i <= i1; i++) { const x = X(d.x(i)), y = Y(d.y(i)); i === i0 ? g.moveTo(x, y) : g.lineTo(x, y); } }
      else for (let px = xa; px < xb; px++) {
        const a = i0 + Math.floor(((px - xa) / (xb - xa)) * (i1 - i0)), b = Math.max(a + 1, i0 + Math.floor(((px + 1 - xa) / (xb - xa)) * (i1 - i0)));
        let lo = Infinity, hi = -Infinity;
        for (let i = a; i < b; i++) { const v = d.lo ? d.lo(i) : d.y(i), u = d.hi ? d.hi(i) : v; if (v < lo) lo = v; if (u > hi) hi = u; }
        if (!(hi >= lo)) continue;
        g.moveTo(px + 0.5, Y(hi)); g.lineTo(px + 0.5, Math.max(Y(lo), Y(hi) + 1));
      }
      g.stroke();
    }
    drawLine(g, d, X, Y, col, base) {
      let open = false, sx = 0, lx = 0, last = null; const T = Anim.theme;
      const close = () => {
        if (this.o.fill) { g.lineTo(lx, base); g.lineTo(sx, base); g.closePath(); const gr = g.createLinearGradient(0, 0, 0, base); gr.addColorStop(0, Anim.rgba(col, 0.28)); gr.addColorStop(1, Anim.rgba(col, 0)); g.fillStyle = gr; g.fill(); }
      };
      for (const pass of this.o.fill ? ['fill', 'line'] : ['line']) {
        open = false;
        for (let i = 0; i <= d.n; i++) {
          const v = i < d.n ? d.y(i) : NaN;
          if (!(v === v)) { if (open) { if (pass === 'fill') close(); else g.stroke(); open = false; } continue; }
          const x = X(d.x(i)), y = Y(Math.max(d.y0, Math.min(d.y1, v)));
          if (!open) { g.beginPath(); g.moveTo(x, y); sx = x; open = true; } else g.lineTo(x, y);
          lx = x; last = [x, y, i];
        }
      }
      if (last && last[2] === d.n - 1 && !d.noDot) { g.beginPath(); g.arc(last[0], last[1], 4, 0, 7); g.fillStyle = col; g.fill(); g.strokeStyle = T.well; g.lineWidth = 2; g.stroke(); }
    }
    drawScrub(g, d, X, Y, top, bot, w, L, R) {
      const T = Anim.theme, xv = this.map.x0 + ((this.scrub - L) / (w - L - R)) * (this.map.x1 - this.map.x0);
      let bi = -1, bd = Infinity;
      for (let i = 0; i < d.n; i++) { const e = Math.abs(d.x(i) - xv); if (e < bd) { bd = e; bi = i; } }
      if (bi < 0) return;
      const x = X(d.x(bi)), v = d.y(bi), txt = v === v ? this.o.yFmt(v, true) : 'no data', sub = this.o.xFmt(d.x(bi), true);
      g.strokeStyle = T.muted; g.lineWidth = 1; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke();
      g.font = '600 ' + FONT; const tw = Math.max(g.measureText(txt).width, g.measureText(sub).width) + 18, bx = x + 10 + tw > w ? x - 10 - tw : x + 10;
      g.fillStyle = T.bg; g.strokeStyle = T.line; g.beginPath(); g.roundRect ? g.roundRect(bx, top, tw, 38, 8) : g.rect(bx, top, tw, 38); g.fill(); g.stroke();
      g.textAlign = 'left'; g.fillStyle = T.ink; g.fillText(txt, bx + 9, top + 12); g.font = FONT; g.fillStyle = T.muted; g.fillText(sub, bx + 9, top + 28);
    }
  }

  // Two fingers zoom, one finger scrubs, or pans when zoomed in. Double tap resets.
  function gestures(c, p) {
    const pts = new Map(); let dist = 0, lastTap = 0;
    const rx = (e) => e.clientX - c.getBoundingClientRect().left;
    c.style.touchAction = 'pan-y';
    c.addEventListener('pointerdown', (e) => {
      pts.set(e.pointerId, rx(e)); dist = 0;
      if (pts.size === 1) { const now = e.timeStamp; if (now - lastTap < 300) p.reset(); lastTap = now; if (!p.view) { p.scrub = rx(e); p.draw(); } }
      else { p.scrub = null; try { c.setPointerCapture(e.pointerId); } catch (_) {} }
    });
    c.addEventListener('pointermove', (e) => {
      const x = rx(e);
      if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') { p.scrub = x; p.draw(); } return; }
      const prev = pts.get(e.pointerId); pts.set(e.pointerId, x);
      if (pts.size === 2 && p.map) {
        const [a, b] = [...pts.values()], dd = Math.abs(a - b);
        if (dist > 10 && dd > 10) p.zoom(dd / dist, ((a + b) / 2 - p.map.L) / (p.map.w - p.map.L - p.map.R));
        dist = dd;
      } else if (p.view && p.map) p.pan((x - prev) / (p.map.w - p.map.L - p.map.R));
      else { p.scrub = x; p.draw(); }
    });
    const end = (e) => { pts.delete(e.pointerId); dist = 0; if (e.pointerType !== 'mouse' || e.type === 'pointerleave') { p.scrub = null; p.draw(); } };
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) c.addEventListener(t, end);
  }

  // Scrolling heat map: a ring of pre-coloured columns, so each new profile
  // costs one column no matter how long the time window is.
  class HeatRing {
    constructor(cols, rows) {
      this.cols = cols; this.rows = rows; this.n = 0;
      this.c = document.createElement('canvas'); this.c.width = cols; this.c.height = rows;
      this.g = this.c.getContext('2d'); this.img = this.g.createImageData(1, rows);
    }
    clear() { this.n = 0; this.g.clearRect(0, 0, this.cols, this.rows); }
    // level(row) → 0..1, row 0 at the bottom
    push(level) {
      const d = this.img.data;
      for (let r = 0; r < this.rows; r++) {
        const i = Math.max(0, Math.min(255, Math.round(level(r) * 255))) * 3, o = (this.rows - 1 - r) * 4;
        d[o] = LUT[i]; d[o + 1] = LUT[i + 1]; d[o + 2] = LUT[i + 2]; d[o + 3] = 255;
      }
      this.g.putImageData(this.img, this.n % this.cols, 0); this.n++;
    }
    // newest column at the right edge; `win` columns wide; rows a..b (0..1 from bottom)
    draw(g, x, y, w, h, win, a, b) {
      const have = Math.min(this.n, win, this.cols), sy = (1 - b) * this.rows, sh = (b - a) * this.rows;
      let end = this.n % this.cols || (this.n ? this.cols : 0), left = have, px = x + w;
      g.imageSmoothingEnabled = true;
      while (left > 0) {
        const k = Math.min(left, end), dw = (k / win) * w;
        g.drawImage(this.c, end - k, sy, k, sh, px - dw, y, dw + 0.5, h);
        px -= dw; left -= k; end = this.cols;
      }
    }
  }
  // One hue, dark to light: magnitude only.
  const LUT = (() => {
    const s = [[4, 9, 20], [8, 32, 68], [14, 74, 132], [18, 132, 190], [34, 211, 238], [214, 250, 255]], l = new Uint8Array(768);
    for (let i = 0; i < 256; i++) { const x = (i / 255) * 5, k = Math.min(4, x | 0); for (let c = 0; c < 3; c++) l[i * 3 + c] = s[k][c] + (x - k) * (s[k + 1][c] - s[k][c]); }
    return l;
  })();

  window.Charts = { fit, ticks, Plot, HeatRing, LUT, FONT };
})();
