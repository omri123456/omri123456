/*
 * device.js: what this phone can do, as measured. A web app cannot read the
 * speaker or the microphone response separately, the temperature, or iOS's audio
 * session settings; those are reported as not available rather than guessed.
 */
(function (root) {
  'use strict';
  const med = (a) => { const s = Array.from(a).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

  // Speaker → air → microphone, chirp on versus chirp off. Spectra in dB.
  function response(on, off, fs, f0, f1) {
    const n = on[0].length, df = fs / 2 / (n - 1), step = 250, out = [];
    const pow = (rec, a, b) => { let s = 0, k = 0; for (const x of rec) for (let j = a; j < b; j++) { s += Math.pow(10, x[j] / 10); k++; } return s / k; };
    for (let f = f0; f + step <= f1; f += step) { const a = Math.round(f / df), b = Math.max(a + 1, Math.round((f + step) / df)), p = pow(on, a, b), q = pow(off, a, b); out.push({ f: f + step / 2, snr: 10 * Math.log10(Math.max(p, q * 1.0001) / q), level: 10 * Math.log10(p) }); }
    return out;
  }
  // Best 2 kHz band. The weakest part of the band counts most. Quieter-sounding
  // bands win ties: 18 kHz and up is inaudible to most adults.
  function bestBand(resp) {
    const c = [[18000, 20000], [19000, 21000], [17000, 19000], [16000, 18000]].map(([a, b]) => { const v = resp.filter((x) => x.f > a && x.f < b).map((x) => x.snr); return v.length < 7 ? null : { band: [a, b], score: 0.6 * Math.min(...v) + 0.4 * (v.reduce((p, q) => p + q, 0) / v.length) }; }).filter(Boolean);
    if (!c.length) return null; const top = Math.max(...c.map((x) => x.score));
    return Object.assign({}, c.find((x) => x.score > top - 4), { all: c });
  }
  // Levels at several volumes. A clean chain gains 1 dB per dB; automatic gain
  // control or a limiter gains less.
  function gainLaw(points) {
    const p = points.filter((q) => isFinite(q.directDb) && q.snrDb > 15); if (p.length < 3) return { slope: null, text: 'Not enough signal to tell' };
    const x = p.map((q) => 20 * Math.log10(q.gain)), y = p.map((q) => q.directDb), mx = x.reduce((a, b) => a + b) / x.length, my = y.reduce((a, b) => a + b) / y.length;
    let a = 0, b = 0; for (let i = 0; i < x.length; i++) { a += (x[i] - mx) * (y[i] - my); b += (x[i] - mx) ** 2; } const slope = a / b;
    return { slope, text: slope > 0.85 && slope < 1.15 ? 'Levels follow the volume: no automatic gain seen' : slope <= 0.85 ? 'Levels rise less than the volume: automatic gain or a limiter is active' : 'Levels rise faster than the volume' };
  }

  // Accelerometer and gyroscope: is the phone being moved?
  class PhoneMotion {
    constructor(on) { this.on = on; this.state = { moving: false, level: 0, spin: 0, movedAt: null }; this.grav = null; this.calm = 0; this.h = (e) => this.sample(e.accelerationIncludingGravity, e.rotationRate, (e.interval > 1 ? e.interval / 1000 : e.interval) || 0.016); this.active = false; }
    static get supported() { return typeof DeviceMotionEvent !== 'undefined'; }
    static get asks() { return PhoneMotion.supported && typeof DeviceMotionEvent.requestPermission === 'function'; }
    async start() { // iOS shows its own prompt, and only after a tap
      if (!PhoneMotion.supported) return false;
      if (PhoneMotion.asks) { try { if ((await DeviceMotionEvent.requestPermission()) !== 'granted') return false; } catch (_) { return false; } }
      if (!this.active) { window.addEventListener('devicemotion', this.h); this.active = true; } return true;
    }
    stop() { if (this.active) window.removeEventListener('devicemotion', this.h); this.active = false; this.state.moving = false; }
    sample(a, rot, dt) {
      if (!a || a.x == null) return; this.seen = true; const g = this.grav || (this.grav = [a.x, a.y, a.z]), k = Math.min(1, dt / 0.6), v = [a.x, a.y, a.z]; let e = 0;
      for (let i = 0; i < 3; i++) { g[i] += k * (v[i] - g[i]); e += (v[i] - g[i]) ** 2; }
      const s = this.state, spin = rot && rot.alpha != null ? Math.hypot(rot.alpha, rot.beta, rot.gamma) : 0; s.level = Math.max(Math.sqrt(e), s.level * Math.exp(-dt / 0.3)); s.spin = spin;
      const mv = s.level > 0.35 || spin > 12;
      if (mv) { this.calm = 0; if (!s.moving) { s.moving = true; this.on('moved'); } } else if (s.moving && (this.calm += dt) > 1) { s.moving = false; this.on('settled'); }
    }
  }
  // iOS offers no temperature. A rising cost for the same work is the visible sign.
  class LoadWatch {
    constructor() { this.reset(); } reset() { this.first = []; this.now = []; }
    push(ms, t) { if (t > 5 && this.first.length < 200) this.first.push(ms); this.now.push(ms); if (this.now.length > 200) this.now.shift(); }
    get ratio() { return this.first.length < 200 || this.now.length < 200 ? null : med(this.now) / Math.max(0.05, med(this.first)); }
  }
  const api = { response, bestBand, gainLaw, PhoneMotion, LoadWatch };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarDevice = api;
})(typeof self !== 'undefined' ? self : this);
