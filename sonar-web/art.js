/* art.js: the small instruction animations. Drawings, not measurements. */
(function () {
  'use strict';
  const TAU = Math.PI * 2, ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  // Side view: the phone lies at the left, distance grows to the right.
  function draw(c, kind, t, at) {
    const f = Charts.fit(c); if (!f) return; const { g, w, h } = f, T = Anim.theme, still = Anim.reduced; if (still) t = 1.2;
    g.clearRect(0, 0, w, h); const base = h - 30, x0 = 34, X = (r) => x0 + 20 + (r / 4) * (w - x0 - 54), H = Math.min(h - 66, 120);
    g.fillStyle = Anim.rgba(T.blue, 0.1); g.fillRect(0, base, w, h - base); g.strokeStyle = Anim.rgba(T.cyan, 0.5); g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, base); g.lineTo(w, base); g.stroke();
    g.font = '12px -apple-system, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = T.muted; if (kind !== 'place' && kind !== 'levels') for (let r = 1; r <= 4; r++) { g.fillRect(X(r), base, 1, 6); g.fillText(r + ' m', X(r), base + 17); }
    const waves = (gain, reach) => { for (let i = 0; i < 3; i++) { const u = still ? (i + 1) / 4 : (t * 0.55 + i / 3) % 1; g.strokeStyle = Anim.rgba(T.cyan, (1 - u) * gain); g.lineWidth = 2; g.beginPath(); g.arc(x0 + 12, base - 6, 12 + u * reach, -0.95, 0.12); g.stroke(); } };
    const phone = (x, s) => { g.fillStyle = T.ink; g.beginPath(); g.roundRect ? g.roundRect(x - 26 * s, base - 9 * s, 42 * s, 7 * s, 3 * s) : g.rect(x - 26 * s, base - 9 * s, 42 * s, 7 * s); g.fill(); g.fillStyle = T.cyan; g.fillRect(x + 12 * s, base - 8 * s, 4 * s, 5 * s); };
    const man = (r, o) => { o = o || {}; g.globalAlpha = o.a == null ? 1 : o.a; Body.draw2D(g, X(r) + (o.dx || 0), base, H * (o.s || 1), Anim.theme.figure || T.ink); g.globalAlpha = 1; }, arrow = (r, d) => { const x = X(r) + d * 26, y = base - H * 0.5; g.strokeStyle = T.cyan; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + d * 24, y); g.moveTo(x + d * 15, y - 8); g.lineTo(x + d * 24, y); g.lineTo(x + d * 15, y + 8); g.stroke(); };
    if (kind === 'place') { waves(0.8, w * 0.5); phone(w * 0.24, 2); g.fillStyle = T.muted; g.textAlign = 'left'; g.fillText('Bottom edge toward the room', w * 0.24 + 44, base - 10); g.textAlign = 'center'; Body.draw2D(g, w * 0.8, base, H, Anim.theme.figure || T.ink); return; }
    if (kind === 'levels') { const n = 5; for (let i = 0; i < n; i++) { const lit = i / (n - 1) <= (at || 0) + 0.01, bh = 18 + i * ((H - 24) / n), x = w / 2 + (i - 2) * 30; g.fillStyle = lit ? T.cyan : T.line; g.beginPath(); g.roundRect ? g.roundRect(x - 9, base - 8 - bh, 18, bh, 5) : g.rect(x - 9, base - 8 - bh, 18, bh); g.fill(); } waves(0.3 + 0.6 * (at || 0), w * 0.35); phone(x0, 1); return; }
    waves(0.75, w * 0.72); phone(x0, 1); const u = ease((t % 4) / 3);
    if (kind === 'walk') { man(still ? at : 0.4 + (at - 0.4) * u); g.strokeStyle = T.green; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(X(at), base); g.lineTo(X(at), base - H - 12); g.stroke(); g.setLineDash([]); }
    else if (kind === 'sway') man(at, { dx: still ? 0 : 6 * Math.sin(t * 3) }); else if (kind === 'away') { man(1 + 1.9 * u); arrow(1 + 1.9 * u, 1); } else if (kind === 'closer') { man(2.9 - 1.9 * u); arrow(2.9 - 1.9 * u, -1); }
    else if (kind === 'leave') man(2 + 2.4 * u, { a: 1 - ease(u * 1.1) }); else if (kind === 'sit' || kind === 'breathe') { g.strokeStyle = T.muted; g.lineWidth = 4; const x = X(1) + 14; g.beginPath(); g.moveTo(x, base); g.lineTo(x, base - H * 0.62); g.moveTo(x - 26, base); g.lineTo(x - 26, base - H * 0.3); g.lineTo(x, base - H * 0.3); g.stroke(); g.save(); g.beginPath(); g.rect(0, 0, w, base - H * 0.28); g.clip(); Body.draw2D(g, X(1), base + H * 0.12, H, Anim.theme.figure || T.ink); g.restore(); if (kind === 'breathe') { const b = 0.5 + 0.5 * Math.sin(t * 1.5); g.strokeStyle = Anim.rgba(T.green, 0.35 + 0.5 * b); g.lineWidth = 2; g.beginPath(); g.arc(X(1), base - H * 0.6, 20 + 7 * b, 0, TAU); g.stroke(); } }
  }
  window.Art = { draw };
})();
