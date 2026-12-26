/*
 * anim.js: one animation clock for every mode. Only the visible mode draws,
 * at a capped rate, and only while something is changing. It reads the data
 * model and never talks to the audio engine.
 */
(function () {
  'use strict';
  const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const Anim = {
    reduced: mq.matches, lowPower: false, view: null, raf: 0, last: 0, cost: 0, quality: 1, drawn: 0,
    get fps() { return this.lowPower ? 15 : 30; },
    // Pixel ratio for canvases: capped, and lowered if frames get expensive.
    get dpr() { return Math.min(this.lowPower ? 1.5 : 2, window.devicePixelRatio || 1) * this.quality; },
    show(view) { this.view = view; this.wake(); },
    wake() { if (!this.raf && this.view && !document.hidden) this.raf = requestAnimationFrame(this.step); },
    step: null,
  };
  Anim.step = (now) => {
    Anim.raf = 0;
    const gap = now - Anim.last, view = Anim.view;
    if (!view) return;
    if (gap < 1000 / Anim.fps - 4) { Anim.wake(); return; }
    const dt = Math.min(0.1, gap / 1000), t0 = performance.now();
    Anim.last = now;
    const more = view.draw(now / 1000, dt);
    Anim.drawn++;
    Anim.cost += 0.05 * (performance.now() - t0 - Anim.cost);
    if (Anim.cost > 14 && Anim.quality > 0.6) { Anim.quality -= 0.2; Anim.cost = 6; view.resize(); }
    if (more) Anim.wake();
  };
  // Frame-rate independent easing toward a target.
  Anim.damp = (cur, to, rate, dt) => (Anim.reduced ? to : cur + (to - cur) * (1 - Math.exp(-rate * dt)));
  Anim.easeOut = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  if (mq.addEventListener) mq.addEventListener('change', () => { Anim.reduced = mq.matches; Anim.wake(); });
  document.addEventListener('visibilitychange', () => Anim.wake());

  // Theme colours for canvases, read once per theme change.
  Anim.theme = {};
  Anim.readTheme = () => {
    const cs = getComputedStyle(document.documentElement), t = Anim.theme = {};
    for (const k of ['bg', 'ink', 'muted', 'faint', 'line', 'cyan', 'blue', 'green', 'amber', 'red', 'well']) t[k] = cs.getPropertyValue('--' + k).trim();
    return t;
  };
  // 'rgb' triple string of a #rrggbb token, for alpha variants
  Anim.rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
  // How the measured target is shown: eased position and fade. It always eases
  // toward the measured distance and never invents a position of its own.
  Anim.TargetVisual = class {
    constructor() { this.r = null; this.alpha = 0; this.lock = 0; this.locked = false; }
    update(s, dt) {
      const T = s.target, fade = { lost: 4, scanning: 1.5, acquiring: 1.5 }[s.status] || 1.2;
      if (T) {
        this.r = this.r == null || this.alpha < 0.05 ? T.range : Anim.damp(this.r, T.range, 9, dt);
        this.alpha = Anim.damp(this.alpha, s.status === 'locked' ? 1 : 0.45, 6, dt);
      } else this.alpha = s.run === 'idle' ? 0 : Math.max(0, this.alpha - dt / fade);
      const locked = s.status === 'locked';
      if (locked && !this.locked) this.lock = 0;
      this.locked = locked;
      this.lock = Math.min(1, this.lock + dt / 0.55);
      return this;
    }
  };
  window.Anim = Anim;
})();
