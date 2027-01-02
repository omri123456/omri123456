/*
 * RADAR mode. The phone is the centre and radius is measured distance. One
 * speaker and one mic give no bearing, so the target is a full ring; the figure
 * always stands at 12 o'clock on that ring and only moves in and out.
 */
(function () {
  'use strict';
  const STOPS = 40;
  class RadarView {
    constructor(el, model) {
      this.el = el; this.m = model; this.vis = new Anim.TargetVisual();
      const q = (s) => el.querySelector(s);
      this.scope = q('.scope'); this.base = q('.base'); this.live = q('.live');
      this.ui = { title: q('.st-title'), sub: q('.st-sub'), dist: q('.st-dist'), hud: q('.hud'), sig: q('[data-k=signal]'), conf: q('[data-k=conf]'), breath: q('[data-k=breath]') };
      this.lev = new Float32Array(STOPS);
      new ResizeObserver(() => this.resize()).observe(q('.scope-wrap'));
    }
    enter() { this.resize(); }
    leave() {}
    resize() {
      const wrap = this.scope.parentElement, S = Math.floor(Math.min(wrap.clientWidth, wrap.clientHeight, 620));
      if (S < 80) return;
      this.S = S; this.scope.style.width = this.scope.style.height = S + 'px';
      const r = Anim.dpr;
      for (const c of [this.base, this.live]) { c.width = c.height = Math.round(S * r); }
      this.drawBase(); Anim.wake();
    }
    px(r) { return (r / this.maxR) * (this.S / 2 - 10) * 0.9; }
    get maxR() { return this.m.s.info ? this.m.s.info.maxRange : 5; }

    drawBase() {
      const g = this.base.getContext('2d'), T = Anim.theme, S = this.S, c = S / 2, R = c - 10, k = this.base.width / S;
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, S, S);
      const bg = g.createRadialGradient(c, c, 0, c, c, R);
      bg.addColorStop(0, Anim.rgba(T.blue, 0.2)); bg.addColorStop(0.55, Anim.rgba(T.blue, 0.08)); bg.addColorStop(1, Anim.rgba(T.cyan, 0.05));
      g.fillStyle = T.well; g.beginPath(); g.arc(c, c, R, 0, 7); g.fill(); g.fillStyle = bg; g.fill();
      g.strokeStyle = Anim.rgba(T.cyan, 0.1); g.lineWidth = 1;
      for (let a = 0; a < 12; a++) { const x = Math.cos((a * Math.PI) / 6), y = Math.sin((a * Math.PI) / 6); g.beginPath(); g.moveTo(c + x * this.px(0.3), c + y * this.px(0.3)); g.lineTo(c + x * this.px(this.maxR), c + y * this.px(this.maxR)); g.stroke(); }
      for (let r = 0.5; r <= this.maxR; r += 0.5) { const major = r % 1 === 0; g.strokeStyle = Anim.rgba(T.cyan, major ? 0.36 : 0.1); g.beginPath(); g.arc(c, c, this.px(r), 0, 7); g.stroke(); }
      for (let a = 0; a < 120; a++) { const th = (a * Math.PI) / 60, l = a % 10 ? 4 : 9, x = Math.cos(th), y = Math.sin(th); g.strokeStyle = Anim.rgba(T.cyan, a % 10 ? 0.28 : 0.7); g.beginPath(); g.moveTo(c + x * (R - l), c + y * (R - l)); g.lineTo(c + x * R, c + y * R); g.stroke(); }
      g.strokeStyle = Anim.rgba(T.cyan, 0.65); g.lineWidth = 1.5; g.beginPath(); g.arc(c, c, R, 0, 7); g.stroke();
      // range labels down the 6 o'clock line, clear of the figure
      g.font = '600 12px -apple-system, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let r = 1; r <= this.maxR; r++) { const y = c + this.px(r), s = r + ' m', w = g.measureText(s).width + 8; g.fillStyle = T.well; g.fillRect(c - w / 2, y - 8, w, 16); g.fillStyle = T.muted; g.fillText(s, c, y); }
    }

    draw(t, dt) {
      const s = this.m.s, run = s.run === 'live' || s.run === 'demo';
      this.hud(s);
      if (!this.S) return run;
      const on = run && s.signal.ok;
      this.scope.classList.toggle('on', on);
      const g = this.live.getContext('2d'), T = Anim.theme, S = this.S, c = S / 2, k = this.live.width / S;
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, S, S);
      if (on) { this.echoes(g, s, c, T, dt); if (!Anim.reduced) this.pulse(g, t, c, T); }
      const v = this.vis.update(s, dt);
      if (v.alpha > 0.01 && v.r != null) this.target(g, s, v, c, T, t);
      // the phone
      g.fillStyle = on ? T.cyan : T.muted; g.shadowColor = T.cyan; g.shadowBlur = on ? 10 : 0;
      g.beginPath(); g.roundRect ? g.roundRect(c - 4, c - 8, 8, 16, 2.5) : g.rect(c - 4, c - 8, 8, 16); g.fill(); g.shadowBlur = 0;
      return run || v.alpha > 0.01;
    }

    // Measured motion at every distance, as rings of light.
    echoes(g, s, c, T, dt) {
      const p = this.m.power, i = s.info, n = p.length, rad = this.px(this.maxR), gr = g.createRadialGradient(c, c, 0, c, c, rad);
      for (let q = 0; q < STOPS; q++) {
        const a = Math.floor((q / STOPS) * n), b = Math.max(a + 1, Math.floor(((q + 1) / STOPS) * n));
        let mx = 0; for (let j = a; j < b; j++) if (i.binRange[j] >= i.minRange && p[j] > mx) mx = p[j];
        const lv = Math.max(0, Math.min(1, (10 * Math.log10(mx / s.motionFloor + 1e-9) - 7) / 22));
        this.lev[q] = Anim.damp(this.lev[q], lv, 10, dt);
        gr.addColorStop((q + 0.5) / STOPS, Anim.rgba(T.cyan, (this.lev[q] * 0.3).toFixed(3)));
      }
      g.fillStyle = gr; g.beginPath(); g.arc(c, c, rad, 0, 7); g.fill();
    }
    pulse(g, t, c, T) {
      const u = (t / 2.4) % 1; g.strokeStyle = Anim.rgba(T.cyan, 0.28 * (1 - u)); g.lineWidth = 1.5;
      g.beginPath(); g.arc(c, c, this.px(this.maxR) * u, 0, 7); g.stroke();
    }
    target(g, s, v, c, T, t) {
      const col = s.status === 'locked' ? T.green : s.status === 'detecting' ? T.amber : T.red, r = this.px(v.r), y = c - r, conf = s.target ? s.target.conf : 0.3;
      g.save(); g.globalAlpha = v.alpha;
      // where they have just been (measured)
      for (const p of this.m.trail) { const age = s.t - p.t; if (age > 0.25 && Math.round(p.t * 6) !== this.lastTrail) { this.lastTrail = Math.round(p.t * 6); g.strokeStyle = Anim.rgba(col, 0.16 * (1 - age / 4)); g.lineWidth = 1.5; g.beginPath(); g.arc(c, c, this.px(p.r), 0, 7); g.stroke(); } }
      g.strokeStyle = Anim.rgba(col, 0.14 + 0.2 * conf); g.lineWidth = Math.max(5, this.px(0.17)); g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke();
      g.strokeStyle = Anim.rgba(col, 0.9); g.lineWidth = 1.5; g.beginPath(); g.arc(c, c, r, 0, 7); g.stroke();
      // other movements: thinner rings, no figure
      g.font = '600 12px -apple-system, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const o of s.others || []) { if (!s.target || Math.abs(o.range - s.target.range) < 0.4) continue; const q = this.px(o.range); g.strokeStyle = Anim.rgba(T.blue, 0.9); g.lineWidth = 1.5; g.setLineDash([5, 5]); g.beginPath(); g.arc(c, c, q, 0, 7); g.stroke(); g.setLineDash([]); const t2 = o.near ? '<0.4 m' : o.range.toFixed(1) + ' m', x2 = c - q * 0.707, y2 = c + q * 0.707; g.fillStyle = T.well; g.fillRect(x2 - 17, y2 - 8, 34, 16); g.fillStyle = T.ink; g.fillText(t2, x2, y2); }
      // figure
      const h = Math.max(54, S_(this.S)), cy = Math.max(h / 2 + 4, y - h / 2 + 4); // feet on the measured ring
      g.shadowColor = col; g.shadowBlur = 18 * (g.getTransform ? g.getTransform().a : 1);
      // Constant motion that looks like a machine gets a marker, not a person.
      if (s.target && s.target.motion === 'machine') { g.strokeStyle = T.amber; g.lineWidth = 3; g.save(); g.translate(c, cy); g.rotate(Math.PI / 4); g.strokeRect(-11, -11, 22, 22); g.restore(); }
      else Body.draw2D(g, c, cy + h / 2, h, Anim.theme.figure || T.ink); g.shadowBlur = 0;
      // breathing halo beats at the measured rate
      if (s.breath && s.target && s.target.state === 'breathing' && !Anim.reduced) {
        const u = 0.5 + 0.5 * Math.sin((t * s.breath.rate * 2 * Math.PI) / 60);
        g.strokeStyle = Anim.rgba(T.cyan, 0.25 + 0.45 * u); g.lineWidth = 2; g.beginPath(); g.arc(c, cy - h * 0.2, h * (0.2 + 0.06 * u), 0, 7); g.stroke();
      }
      // lock brackets close in when a target is confirmed
      const e = Anim.reduced ? 1 : Anim.easeOut(v.lock), q = (h * 0.62) * (s.status === 'locked' ? 1 + 1.1 * (1 - e) : 1.25), l = 11;
      g.strokeStyle = Anim.rgba(col, s.status === 'locked' ? e : 0.7); g.lineWidth = 2.5; g.lineCap = 'round';
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(c + a * q * 0.72, cy + b * q - b * l); g.lineTo(c + a * q * 0.72, cy + b * q); g.lineTo(c + a * q * 0.72 - a * l, cy + b * q); g.stroke(); }
      if (this.S < 270) { g.restore(); return; } // too small for a tag; the readout has it
      const txt = s.status === 'phone' ? 'Phone is moving' : s.status === 'lost' || s.status === 'nosignal' ? 'Signal lost' : s.target ? Fmt.dist(s.target) : Fmt.m(v.r), sub = s.target ? `${Math.round(conf * 100)}% confidence` : s.last ? 'last seen ' + Fmt.dist(s.last).replace('U', 'u') : '';
      g.font = '700 15px -apple-system, system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
      const w1 = g.measureText(txt).width; g.font = '12px -apple-system, system-ui, sans-serif'; const w = Math.max(w1, g.measureText(sub).width) + 18, x = Math.min(c + q * 0.72 + 9, this.S - w - 2), ty = Math.max(24, cy);
      g.fillStyle = Anim.rgba(T.bg, 0.82); g.strokeStyle = Anim.rgba(col, 0.6); g.lineWidth = 1; g.beginPath(); g.roundRect ? g.roundRect(x, ty - 21, w, 42, 10) : g.rect(x, ty - 21, w, 42); g.fill(); g.stroke();
      g.fillStyle = T.muted; g.fillText(sub, x + 9, ty + 10); g.fillStyle = T.ink; g.font = '700 15px -apple-system, system-ui, sans-serif'; g.fillText(txt, x + 9, ty - 8);
      g.restore();
    }
    hud(s) {
      const u = this.ui, [a, b, tone] = Fmt.status(s);
      Fmt.set(u.title, a); Fmt.set(u.sub, b); Fmt.tone(u.hud, tone);
      Fmt.set(u.dist, s.target ? (s.target.near ? '<0.4' : s.target.range.toFixed(2)) : '—');
      Fmt.stat(u.sig, Fmt.signal(s)); Fmt.stat(u.conf, Fmt.conf(s)); Fmt.stat(u.breath, Fmt.breath(s));
    }
  }
  const S_ = (S) => S * 0.17;
  window.RadarView = RadarView;
})();
