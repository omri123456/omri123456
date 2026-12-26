/*
 * pdf.js: reports made on the phone. Pages are drawn on a canvas and wrapped as
 * a PDF, so any language works in room names. No library, no upload.
 */
(function (root) {
  'use strict';
  const W = 1240, H = 1754, M = 96, FONT = '-apple-system, "SF Pro Text", system-ui, "Segoe UI", sans-serif';
  // images: [{ bytes: Uint8Array (JPEG), w, h }] → PDF bytes, one A4 page each
  function wrap(images) {
    const enc = new TextEncoder(), parts = [], at = []; let n = 0; const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); n += b.length; }, obj = (i, x) => { at[i] = n; put(`${i} 0 obj\n`); for (const y of [].concat(x)) put(y); put('\nendobj\n'); };
    put('%PDF-1.4\n'); obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
    images.forEach((im, i) => { const k = 3 + i * 3, c = 'q 595 0 0 842 0 0 cm /I Do Q'; obj(k, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /I ${k + 1} 0 R >> >> /Contents ${k + 2} 0 R >>`); obj(k + 1, [`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`, im.bytes, '\nendstream']); obj(k + 2, `<< /Length ${c.length} >>\nstream\n${c}\nendstream`); });
    const x = n, N = 3 + images.length * 3; put(`xref\n0 ${N}\n0000000000 65535 f \n`); for (let i = 1; i < N; i++) put(String(at[i]).padStart(10, '0') + ' 00000 n \n'); put(`trailer\n<< /Size ${N} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`);
    const out = new Uint8Array(n); let p = 0; for (const b of parts) { out.set(b, p); p += b.length; } return out;
  }
  class Report {
    constructor(title, sub, simulated) { this.pages = []; this.sim = simulated; this.page(); this.text(title, 46, 700, '#0b1a2e'); this.y += 6; this.text(sub, 24, 400, '#49607d'); if (simulated) { this.y += 8; this.text('SIMULATED DATA: made by the demo, not measured by a microphone.', 26, 700, '#945700'); } this.rule(); }
    page() { const c = document.createElement('canvas'); c.width = W; c.height = H; this.g = c.getContext('2d'); this.g.fillStyle = '#fff'; this.g.fillRect(0, 0, W, H); this.pages.push(c); this.y = M; }
    need(h) { if (this.y + h > H - M) this.page(); }
    text(s, size, weight, color, x) { const g = this.g; g.font = `${weight || 400} ${size || 24}px ${FONT}`; const max = W - 2 * M - (x || 0), L = []; let l = ''; for (const w of String(s).split(' ')) { const q = l ? l + ' ' + w : w; if (g.measureText(q).width > max && l) { L.push(l); l = w; } else l = q; } L.push(l); for (const t of L) { this.need(size * 1.4); this.g.font = `${weight || 400} ${size || 24}px ${FONT}`; this.g.fillStyle = color || '#0b1a2e'; this.g.textBaseline = 'top'; this.g.fillText(t, M + (x || 0), this.y); this.y += size * 1.4; } }
    rule() { this.y += 18; this.g.fillStyle = '#cddaea'; this.g.fillRect(M, this.y, W - 2 * M, 2); this.y += 26; }
    head(s) { this.need(120); this.y += 16; this.text(s, 30, 700); this.y += 8; }
    rows(R) { for (const r of R) { this.need(46); const g = this.g, cw = (W - 2 * M) / r.length; r.forEach((v, i) => { g.font = `${i ? 600 : 400} 24px ${FONT}`; g.fillStyle = i ? '#0b1a2e' : '#49607d'; g.textBaseline = 'top'; g.fillText(String(v), M + i * cw, this.y, cw - 16); }); this.y += 38; g.fillStyle = '#e6edf5'; g.fillRect(M, this.y, W - 2 * M, 1); this.y += 10; } }
    chart(title, t, v, unit, y0, y1) {
      this.need(330); this.text(title, 24, 600); const g = this.g, x = M + 70, w = W - 2 * M - 70, h = 220, y = this.y + 10, X = (a) => x + (a / Math.max(1, t[t.length - 1])) * w, Y = (a) => y + h - ((Math.max(y0, Math.min(y1, a)) - y0) / (y1 - y0)) * h;
      g.font = `20px ${FONT}`; g.textBaseline = 'middle'; for (let i = 0; i <= 3; i++) { const a = y0 + ((y1 - y0) * i) / 3; g.fillStyle = '#e0e8f2'; g.fillRect(x, Y(a), w, 1); g.fillStyle = '#49607d'; g.textAlign = 'right'; g.fillText(+a.toFixed(1) + (i === 3 ? ' ' + unit : ''), x - 10, Y(a)); } g.textAlign = 'left';
      g.strokeStyle = '#1763b8'; g.lineWidth = 3; let on = false; g.beginPath(); for (let i = 0; i < t.length; i++) { if (v[i] == null) { on = false; continue; } on ? g.lineTo(X(t[i]), Y(v[i])) : g.moveTo(X(t[i]), Y(v[i])); on = true; } g.stroke(); if (!v.some((a) => a != null)) { g.fillStyle = '#49607d'; g.fillText('Not measured in this session', x + 20, y + h / 2); }
      g.fillStyle = '#49607d'; g.fillText('0:00', x, y + h + 20); const e = `${Math.floor(t[t.length - 1] / 60)}:${String(Math.floor(t[t.length - 1] % 60)).padStart(2, '0')}`; g.textAlign = 'right'; g.fillText(e, x + w, y + h + 20); g.textAlign = 'left'; this.y = y + h + 48;
    }
    async file(name) {
      this.pages.forEach((c, i) => { const g = c.getContext('2d'); g.font = `18px ${FONT}`; g.fillStyle = '#6d82a0'; g.textBaseline = 'top'; g.fillText(`Home Sonar · made on this device · not a medical or safety report${this.sim ? ' · SIMULATED' : ''} · ${i + 1}/${this.pages.length}`, M, H - 60); });
      const im = await Promise.all(this.pages.map(async (c) => ({ w: W, h: H, bytes: new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9))).arrayBuffer()) }))); return new File([wrap(im)], name, { type: 'application/pdf' });
    }
  }
  const api = { Report, wrap }; if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SonarPdf = api;
})(typeof self !== 'undefined' ? self : this);
