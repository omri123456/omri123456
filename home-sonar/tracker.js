/*
 * tracker.js: turns the detector's motion profile into tracks. Runs in the
 * Worker after dsp.js and never changes it. Candidates are compared by
 * tools/bench.js; docs/TRACKING.md holds the results behind the default.
 */
(function (root) {
  'use strict';
  const D = typeof module !== 'undefined' && module.exports ? require('./dsp.js') : root.SonarDSP;
  const mid = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Shared front end: smoothed motion amplitude over an adaptive noise level.
  // `floor` is the learned empty-room motion per bin (see room.js). It only ever
  // raises the bar, and only comes from a calibration with nobody in the room:
  // learning it silently would slowly erase a person who sits still.
  class Front {
    constructor(info, o) {
      this.R = info.binRange; this.n = this.R.length; this.fr = info.frameRate;
      this.min = 0; while (this.min < this.n && this.R[this.min] < info.minRange) this.min++;
      this.dr = this.R[1] - this.R[0]; this.o = o; this.floor = null;
      this.p = new Float64Array(this.n); this.z = new Float64Array(this.n); this.y = new Float64Array(this.n); this.frames = 0; this.snr = null; this.last = [];
    }
    step(f) {
      const p = this.p, z = this.z, y = this.y, n = this.n;
      const s = f.snrDb; this.frames++;
      if (f.noisy) { this.calm = 0; return false; } // dsp.js found a click or bang in this block
      this.calm = (this.calm || 0) + 1;
      this.snr = this.snr == null ? s : this.snr + 0.1 * (s - this.snr);
      // Median of three blocks: one bang can look like an echo at one distance, but
      // only for one block. A person is there in all three.
      const m0 = Float32Array.from(f.motion), [m1, m2] = this.last.length ? this.last : [m0, m0]; this.last = [m0, m1]; // a copy: the Worker hands the original to the page
      const w = 0.4 * Math.min(1, Math.pow(10, (s - this.snr) / 5)), a = new Float64Array(n - this.min); // noisier block, less weight
      for (let b = 0; b < n; b++) { p[b] += w * (mid(m0[b], m1[b], m2[b]) ** 2 - p[b]); if (b >= this.min) a[b - this.min] = Math.sqrt(p[b]); }
      this.ch = f.change; const noise = this.noise = this.level(D.median(a) || 1e-30, s, f.relocked), cn = D.median(f.change.subarray(this.min)) || 1e-30;
      const cm = this.common(f.still);
      for (let b = this.min; b < n; b++) { const fl = Math.max(this.floor ? this.floor[b] : 0, cm ? this.o.shimmer * cm * f.still.avg[b] : 0); z[b] = Math.sqrt(p[b]) / Math.max(noise, fl); y[b] = f.change[b] / Math.max(cn, fl); }
      return true;
    }
    // A hand on the phone, or a body right at it, makes every echo shimmer by the same
    // share, walls included. The steadiest strong echo shows how much: no echo counts
    // as movement until it changes clearly more than that. Only when the walls agree,
    // though: people stir the echoes near them, each by a different amount.
    common(still) {
      if (!still || still.at.length < 3) return 0;
      const r = still.at.map((b) => Math.sqrt(this.p[b]) / still.avg[b]).sort((x, y) => x - y), d = Math.log((r[2] + 1e-9) / (r[0] + 1e-9));
      this.spread = this.spread == null ? d : this.spread + 0.06 * (d - this.spread);
      return this.spread < this.o.agree ? Math.min(1, r[0]) : 0;
    }
    // Several people stir echoes at every distance, and the median motion is then
    // no longer noise: judged by it, a full room looks quieter than one person. So
    // remember the calmest this room has been and let the level rise only so far
    // above it. Levels are relative to the signal quality, so volume cancels out.
    level(med, snrDb, relocked) {
      const sys = Math.pow(10, -snrDb / 20), q = med / sys;
      if (!this.o.rise || this.frames < this.fr) return med;
      this.quiet = this.quiet == null || relocked ? q : q < this.quiet ? this.quiet + 0.2 * (q - this.quiet) : this.quiet * (1 + 1 / (60 * this.fr));
      return Math.max(Math.min(med, this.o.rise * this.quiet * sys), med / 3);
    }
    // Is anything at this range changing right now? What someone leaves behind in
    // the learned background is strong but frozen; a person never is for long.
    alive(r) { const c = Math.round((r - this.R[0]) / this.dr); let m = 0; for (let j = Math.max(this.min, c - 7); j <= Math.min(this.n - 1, c + 7); j++) if (this.y[j] > m) m = this.y[j]; return m; }
    // How fast the echo itself changes, 0..~1.4. Breathing moves a few mm, a fraction
    // of a wavelength per block; an arm or a step scrambles the echo completely.
    churn(r) { const c = Math.round((r - this.R[0]) / this.dr); let k = -1; for (let j = Math.max(this.min, c - 7); j <= Math.min(this.n - 1, c + 7); j++) if (k < 0 || this.p[j] > this.p[k]) k = j; return k < 0 || !this.ch ? 0 : this.ch[k] / (Math.sqrt(this.p[k]) + 1e-30); }
    // Echo clustering: runs of bins above `lo` holding a peak above `hi`; close runs merge.
    clusters(hi, lo, gap) {
      const z = this.z, out = []; let c = null;
      for (let b = this.min; b <= this.n; b++) {
        const v = b < this.n ? z[b] : 0;
        if (v > lo) {
          if (!c) c = { a: b, b, peak: 0, at: b, w: 0, s: 0 };
          c.b = b; const w = v * v; c.w += w; c.s += w * this.R[b];
          if (v > c.peak) { c.peak = v; c.at = b; }
        } else if (c) { out.push(c); c = null; }
      }
      const m = [];
      for (const k of out) {
        const q = m[m.length - 1];
        if (q && this.R[k.a] - this.R[q.b] < gap) { q.b = k.b; q.w += k.w; q.s += k.s; if (k.peak > q.peak) { q.peak = k.peak; q.at = k.at; } } else m.push(Object.assign({}, k));
      }
      // In a crowd one run can span metres: take its separate peaks instead.
      const parts = m.flatMap((k) => {
        if (this.R[k.b] - this.R[k.a] < this.o.split) return [k];
        const w = Math.round(0.25 / this.dr), at = [];
        for (let b = k.a; b <= k.b; b++) { if (z[b] < 0.4 * k.peak) continue; let top = true; for (let j = Math.max(k.a, b - w); top && j <= Math.min(k.b, b + w); j++) if (z[j] > z[b] || (z[j] === z[b] && j < b)) top = false; if (top) at.push(b); }
        return at.map((b) => { const q = { a: Math.max(k.a, b - w), b: Math.min(k.b, b + w), at: b, peak: z[b], w: 0, s: 0 }; for (let j = q.a; j <= q.b; j++) { q.w += z[j] ** 2; q.s += z[j] ** 2 * this.R[j]; } return q; });
      });
      return parts.filter((k) => k.peak > hi).map((k) => ({ range: this.refine(k.at), centre: k.s / k.w, width: this.R[k.b] - this.R[k.a], strength: k.peak }));
    }
    refine(b) {
      let r = this.R[b];
      if (b > this.min && b < this.n - 1) { const y0 = this.z[b - 1], y1 = this.z[b], y2 = this.z[b + 1], d = y0 - 2 * y1 + y2; if (d < 0) r += clamp((0.5 * (y0 - y2)) / d, -0.5, 0.5) * this.dr; }
      return r;
    }
  }

  // ---------------------------------------------------------------- candidate A
  // Clusters → constant-velocity Kalman tracks, confirmed by M hits in N frames.
  class ClusterTracker {
    constructor(info, opts) {
      this.o = Object.assign({ hi: 3.6, lo: 2.4, keep: 2.5, merge: 0.3, gate: 0.45, m: 5, n: 8, hand: 2, coast: 1.5, lead: 0.08, ya: 0.25, live: 2.2, dead: 0.2, calm: 4, minSep: 0.5, q: 20, max: 4, rise: 2.5, split: 1.5, shimmer: 1.5, agree: 0.7 }, opts);
      this.f = new Front(info, this.o); this.fr = info.frameRate; this.dt = 1 / this.fr; this.tracks = []; this.id = 0; this.info = info;
    }
    setFloor(fl) { this.f.floor = fl; }
    reset() { this.tracks = []; }
    update(fr) {
      const o = this.o, dt = this.dt, ok = this.f.step(fr);
      if (fr.signalOk === false) { this.tracks = []; return []; }
      if (this.f.frames < this.fr) return [];
      for (const T of this.tracks) { // predict
        T.r += T.v * dt; const q = o.q; T.P[0] += dt * (2 * T.P[1] + dt * T.P[2]) + (q * dt ** 4) / 4; T.P[1] += dt * T.P[2] + (q * dt ** 3) / 2; T.P[2] += q * dt * dt;
      }
      const C = ok ? this.f.clusters(o.keep, o.lo, o.merge) : [], used = new Set(), pairs = [];
      for (const T of this.tracks) C.forEach((c, i) => { const d = Math.abs(c.range - T.r); if (d < o.gate) pairs.push([d / (0.1 + Math.sqrt(T.P[0])) - 0.15 * Math.min(8, c.strength / 3), T, i]); });
      pairs.sort((a, b) => a[0] - b[0]); const hit = new Set();
      for (const [, T, i] of pairs) if (!hit.has(T) && !used.has(i)) { hit.add(T); used.add(i); this.correct(T, C[i]); }
      for (const T of this.tracks) { T.age++; T.hist = ((T.hist << 1) | (hit.has(T) ? 1 : 0)) & ((1 << o.n) - 1); if (!hit.has(T)) { T.miss += ok ? 1 : 0.5; T.v *= 0.9; } }
      C.forEach((c, i) => { // births
        if (used.has(i) || c.strength < o.hi || this.f.calm < o.calm || this.f.alive(c.range) < o.live || this.tracks.length >= o.max + 2) return;
        if (this.tracks.some((T) => T.ok && Math.abs(T.r - c.range) < o.minSep)) return;
        this.tracks.push({ id: 0, r: c.range, v: 0, P: [0.01, 0, 0.5], s: c.strength, w: c.width, hist: 1, miss: 0, age: 1, ok: false });
      });
      // Handover: when a confirmed track goes quiet just as something livelier
      // starts nearby, the person walked off fast. Move the track, keep its id.
      for (const N of this.tracks) {
        if (N.ok || !ok || bits(N.hist) < o.hand) continue;
        const y = this.f.alive(N.r), T = this.tracks.find((q) => q.ok && !q.gone && Math.abs(q.r - N.r) < 1.6 && Math.abs(q.r - N.r) > 0.3 && this.f.alive(q.r) < 0.6 * y);
        if (T && !this.tracks.some((q) => q.ok && q !== T && Math.abs(q.r - N.r) < 0.5)) { Object.assign(N, { ok: true, id: T.id }); T.gone = true; }
      }
      this.tracks = this.tracks.filter((T) => !T.gone);
      for (const T of this.tracks) if (!T.ok && bits(T.hist) >= o.m) { T.ok = true; T.id = ++this.id; }
      this.tracks = this.tracks.filter((T) => (T.ok ? T.miss * dt < o.coast : bits(T.hist) > 0 && T.age < 24) && T.r > 0.2 && T.r < this.info.maxRange + 0.2);
      // A frozen echo is not a second person: drop it once somebody else is moving.
      for (const T of this.tracks) if (ok) { const y = this.f.alive(T.r); T.live = y > 1.7 ? 0 : (T.live || 0) + dt; T.y = T.y == null ? y : T.y + o.ya * (y - T.y); }
      const mover = this.tracks.some((T) => T.ok && !T.live && !T.miss);
      if (mover) this.tracks = this.tracks.filter((T) => !(T.live > o.dead));
      // two tracks on one body: keep the older
      this.tracks.sort((a, b) => b.ok - a.ok || (a.id || 1e9) - (b.id || 1e9));
      this.tracks = this.tracks.filter((T, i) => !this.tracks.slice(0, i).some((U) => U.ok && Math.abs(U.r - T.r) < 0.3));
      return this.tracks.filter((T) => T.ok).sort((a, b) => b.y - a.y).slice(0, o.max).map((T) => ({ id: T.id, range: clamp(T.r + T.v * o.lead, 0.1, this.info.maxRange), vel: T.v, strength: T.s, width: T.w, held: T.miss > 0, age: T.age * dt, live: T.y, err: Math.sqrt(T.P[0]) }));
    }
    correct(T, c) {
      const R = 0.0036 + 0.02 / (c.strength * c.strength), S = T.P[0] + R, k0 = T.P[0] / S, k1 = T.P[1] / S, e = c.range - T.r;
      T.r += k0 * e; T.v = clamp(T.v + k1 * e, -2.2, 2.2); const [a, b, d] = T.P; T.P = [(1 - k0) * a, (1 - k0) * b, d - k1 * b];
      T.s += 0.3 * (c.strength - T.s); T.w = c.width; T.miss = 0;
    }
  }
  const bits = (x) => { let n = 0; while (x) { n += x & 1; x >>= 1; } return n; };

  // ---------------------------------------------------------------- candidate B
  // Track-before-detect: score every range by the best path that leads to it, so
  // evidence adds up over ~1 s before anything is declared. Single or multi target.
  class PathTracker {
    constructor(info, opts) {
      this.o = Object.assign({ decay: 0.94, bias: 1.55, cap: 2.2, on: 8, off: 3, step: 4, stepCost: 0.05, minSep: 0.5, max: 4, coast: 0.6, rel: 0.3 }, opts);
      this.f = new Front(info, this.o); this.fr = info.frameRate; this.dt = 1 / this.fr; this.info = info;
      this.s = new Float64Array(this.f.n); this.v = new Float64Array(this.f.n); this.tracks = []; this.id = 0;
    }
    setFloor(fl) { this.f.floor = fl; }
    reset() { this.s.fill(0); this.tracks = []; }
    update(fr) {
      const o = this.o, F = this.f, n = F.n, ok = F.step(fr);
      if (fr.signalOk === false) { this.reset(); return []; }
      if (F.frames < this.fr) return [];
      if (ok) {
        const S = this.s, N = new Float64Array(n);
        for (let b = F.min; b < n; b++) {
          let m = -1; const a = Math.max(F.min, b - o.step), e = Math.min(n - 1, b + o.step);
          for (let j = a; j <= e; j++) { const v = S[j] - o.stepCost * Math.abs(j - b); if (v > m) m = v; }
          N[b] = clamp(o.decay * m + clamp(Math.log(F.z[b] + 1e-9) - Math.log(o.bias), -1.2, o.cap), 0, 60);
        }
        this.s = N;
      }
      const S = this.s, P = []; let top = 0;
      for (let b = F.min + 1; b < n - 1; b++) { if (S[b] > top) top = S[b]; if (S[b] > o.off && F.z[b] >= F.z[b - 1] && F.z[b] > F.z[b + 1] && F.z[b] > 1.8) P.push({ b, y: F.alive(F.R[b]), z: F.z[b], s: S[b], range: F.refine(b) }); }
      P.sort((a, b) => b.z - a.z);
      const zt = P.length ? P[0].z : 0, C = [];
      for (const p of P) if (p.z > o.rel * zt && C.every((q) => Math.abs(q.range - p.range) > 0.3)) C.push(p);
      const used = new Set();
      for (const T of this.tracks) {
        T.r += T.v * this.dt; T.age++;
        let bi = -1, bd = -1e9; if (ok) C.forEach((c, i) => { const d = Math.abs(c.range - T.r); if (used.has(i) || d > 0.4) return; const g = Math.log(c.z) - 6 * d; if (g > bd) { bd = g; bi = i; } });
        if (bi >= 0) { used.add(bi); const e = C[bi].range - T.r; T.r += 0.4 * e; T.v = clamp(T.v + (0.1 * e) / this.dt, -2.2, 2.2); T.s += 0.3 * (C[bi].z - T.s); T.miss = 0; } else if (ok) { T.miss++; T.v *= 0.9; }
      }
      C.forEach((c, i) => { if (!used.has(i) && c.s > o.on && F.calm > 3 && c.y > 2.2 && this.tracks.length < o.max && this.tracks.every((T) => Math.abs(T.r - c.range) > o.minSep)) this.tracks.push({ id: ++this.id, r: c.range, v: 0, s: c.z, miss: 0, age: 1 }); });
      this.tracks = this.tracks.filter((T, i) => { const b = clamp(Math.round((T.r - F.R[0]) / F.dr), F.min, n - 1); let m = 0; for (let j = Math.max(F.min, b - 6); j <= Math.min(n - 1, b + 6); j++) m = Math.max(m, S[j]); return (m > o.off || T.miss * this.dt < o.coast) && T.miss * this.dt < 1.5 && !this.tracks.slice(0, i).some((U) => Math.abs(U.r - T.r) < 0.3); });
      for (const T of this.tracks) if (ok) T.live = F.alive(T.r) > 1.7 ? 0 : (T.live || 0) + this.dt;
      if (this.tracks.some((T) => !T.live && !T.miss)) this.tracks = this.tracks.filter((T) => !(T.live > 0.35));
      this.tracks.sort((a, b) => b.s - a.s);
      return this.tracks.map((T) => ({ id: T.id, range: T.r, vel: T.v, strength: T.s, width: 0, held: T.miss > 0, age: T.age * this.dt, err: 0.06 }));
    }
  }

  // ---------------------------------------------------------------- motion classes
  // walking: distance really changes · inplace: moving without going anywhere ·
  // still: hardly any change · machine: constant churn at one spot for 12 s or
  // more, like a fan. A guess from range and activity alone, scored by the bench.
  class MotionClassifier {
    constructor(frameRate) { this.fr = frameRate; this.t = new Map(); }
    reset() { this.t.clear(); }
    update(tracks, alive, churn) {
      const seen = new Set();
      for (const T of tracks) {
        seen.add(T.id); let h = this.t.get(T.id); if (!h) this.t.set(T.id, (h = { r: [], y: [], c: [], out: 'inplace', want: null, n: 0 }));
        h.r.push(T.range); h.y.push(Math.log(1 + alive(T.range))); h.c.push(churn(T.range)); const L = Math.round(12 * this.fr); if (h.r.length > L) { h.r.shift(); h.y.shift(); h.c.shift(); }
        const q = classify(h, this.fr); // hold a class for 0.4 s before switching
        if (q !== h.out) { h.n = q === h.want ? h.n + 1 : 1; h.want = q; if (h.n > 0.4 * this.fr) h.out = q; } else h.n = 0;
        T.motion = h.out;
      }
      for (const k of this.t.keys()) if (!seen.has(k)) this.t.delete(k);
      return tracks;
    }
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  function classify(h, fr) {
    const n = h.r.length, w = Math.min(n, Math.round(1.6 * fr)), r = h.r.slice(-w), k = Math.max(1, w >> 2);
    if (Math.abs(mean(r.slice(-k)) - mean(r.slice(0, k))) > 0.28) return 'walking';
    if (n >= 12 * fr - 2) { const m = mean(h.y), sd = Math.sqrt(mean(h.y.map((v) => (v - m) ** 2))), mr = mean(h.r), sr = Math.sqrt(mean(h.r.map((v) => (v - mr) ** 2))); if (m > Math.log(4) && sd < 0.22 && sr < 0.09) return 'machine'; }
    return D.median(h.c.slice(-Math.round(3 * fr))) < 0.5 && D.median(h.c.slice(-Math.round(0.5 * fr))) < 0.7 ? 'still' : 'inplace';
  }

  // ---------------------------------------------------------------- phone in the hand
  // Walls and furniture stand still. When even the calmest of the strong echoes
  // keeps changing for over a second, it is the phone that moves, and no distance
  // means anything. People moving leave at least one strong echo calm.
  class ShakeDetector {
    constructor(info, opts) { this.o = Object.assign({ on: 0.35, off: 0.22, window: 1.5 }, opts); this.R = info.binRange; this.len = Math.round(this.o.window * info.frameRate); this.reset(); }
    reset() { this.avg = null; this.at = []; this.q = []; this.on = false; this.score = 0; }
    update(f) {
      if (f.relocked) this.reset();
      if (f.signalOk === false) { this.reset(); return false; }
      if (f.noisy) return this.on;
      const a = this.avg || (this.avg = Float32Array.from(f.mag)), n = a.length, R = this.R;
      for (let b = 0; b < n; b++) a[b] += 0.04 * (f.mag[b] - a[b]);
      const floor = Math.max(3 * D.median(a), 10 * Math.pow(10, -f.snrDb / 20)), pk = [], k = [];
      for (let b = 2; b < n - 2; b++) if (R[b] > 0.45 && a[b] > floor && a[b] >= a[b - 1] && a[b] > a[b + 1] && a[b] >= a[b - 2] && a[b] > a[b + 2]) pk.push(b);
      pk.sort((x, y) => a[y] - a[x]);
      for (const b of pk) if (k.length < 8 && k.every((c) => Math.abs(R[c] - R[b]) > 0.25)) k.push(b);
      this.at = k;
      this.q.push(k.length < 3 ? 0 : Math.min(...k.map((b) => f.change[b] / a[b]))); // fewer than 3 echoes: cannot tell
      if (this.q.length > this.len) this.q.shift();
      this.score = this.q.length < this.len ? 0 : D.median(Float64Array.from(this.q));
      return (this.on = this.score > (this.on ? this.o.off : this.o.on));
    }
  }

  // Which track the figure shows. Stay with one person while they are there; move
  // to another only if that one is far livelier for a second. Anything right at
  // the phone has no distance, so it never hides somebody who does.
  class Picker {
    constructor(info) { this.hold = Math.round(info.frameRate); this.near = nearLimit(info.minRange); this.reset(); }
    reset() { this.id = null; this.n = 0; }
    pick(tracks) {
      // A body right at the phone briefly lights up the walls, so then wait a second.
      const close = tracks.some((k) => k.range <= this.near);
      const a = tracks.filter((k) => k.motion !== 'machine' && k.range > this.near && (!close || k.age > 1 || k.id === this.id)), cur = a.find((k) => k.id === this.id);
      if (cur) { this.n = a[0] !== cur && a[0].live > 2.5 * cur.live ? this.n + 1 : 0; if (this.n < this.hold) return cur; }
      const t = a[0] || tracks.find((k) => k.motion !== 'machine') || tracks[0] || null;
      this.id = t ? t.id : null; this.n = 0; return t;
    }
  }
  // Echoes from closer than minRange pile up at the first bin that is measured.
  const nearLimit = (minRange) => minRange + 0.1;

  // What the app runs: the winner, with classes.
  class Tracker {
    constructor(info, opts) { this.k = new ClusterTracker(info, opts); this.c = new MotionClassifier(info.frameRate); }
    setFloor(f) { this.k.setFloor(f); }
    reset() { this.k.reset(); this.c.reset(); }
    update(f) { return this.c.update(this.k.update(f), (r) => this.k.f.alive(r), (r) => this.k.f.churn(r)); }
  }

  // Everything that happens to a frame after the detector: the Worker and the tests
  // both run exactly this.
  class Sensing {
    constructor(info, opts) { this.tracker = new Tracker(info, opts); this.shake = new ShakeDetector(info); this.picker = new Picker(info); }
    setFloor(f) { this.tracker.setFloor(f); }
    update(f) {
      f.base = f.target; // the detector's own single target, kept for comparison
      f.shaking = this.shake.update(f);
      f.still = this.shake.avg ? { avg: this.shake.avg, at: this.shake.at } : null;
      if (f.shaking) { this.tracker.reset(); this.picker.reset(); }
      f.tracks = f.shaking ? [] : this.tracker.update(f);
      f.target = this.picker.pick(f.tracks);
      return f;
    }
  }

  const api = { Tracker, Sensing, ShakeDetector, Picker, nearLimit, MotionClassifier, Front, ClusterTracker, PathTracker };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarTracker = api;
})(typeof self !== 'undefined' ? self : this);
