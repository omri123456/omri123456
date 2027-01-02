/*
 * dsp.js — acoustic FMCW-style sonar DSP.
 * Pure JavaScript, no DOM. Loaded by the Web Worker (importScripts) and by
 * the Node unit tests (require). Everything stays on the device.
 */
(function (root) {
  'use strict';

  const C_SOUND = 343; // m/s at ~20 °C

  // ---------------------------------------------------------------------
  // Radix-2 complex FFT (in place, Float64Array re/im)
  // ---------------------------------------------------------------------
  class FFT {
    constructor(n) {
      if (n & (n - 1)) throw new Error('FFT size must be a power of two');
      this.n = n;
      this.rev = new Uint32Array(n);
      let bits = 0;
      while ((1 << bits) < n) bits++;
      for (let i = 0; i < n; i++) {
        let r = 0;
        for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
        this.rev[i] = r;
      }
      this.cos = new Float64Array(n / 2);
      this.sin = new Float64Array(n / 2);
      for (let i = 0; i < n / 2; i++) {
        this.cos[i] = Math.cos((2 * Math.PI * i) / n);
        this.sin[i] = Math.sin((2 * Math.PI * i) / n);
      }
    }

    // inverse=true computes the unnormalised inverse; caller divides by n.
    transform(re, im, inverse) {
      const n = this.n, rev = this.rev;
      for (let i = 0; i < n; i++) {
        const j = rev[i];
        if (j > i) {
          let t = re[i]; re[i] = re[j]; re[j] = t;
          t = im[i]; im[i] = im[j]; im[j] = t;
        }
      }
      const sgn = inverse ? 1 : -1;
      for (let size = 2; size <= n; size <<= 1) {
        const half = size >> 1, step = n / size;
        for (let start = 0; start < n; start += size) {
          for (let k = 0; k < half; k++) {
            const wr = this.cos[k * step], wi = sgn * this.sin[k * step];
            const a = start + k, b = a + half;
            const xr = re[b] * wr - im[b] * wi;
            const xi = re[b] * wi + im[b] * wr;
            re[b] = re[a] - xr; im[b] = im[a] - xi;
            re[a] += xr; im[a] += xi;
          }
        }
      }
    }
  }

  const fftCache = new Map();
  function getFFT(n) {
    let f = fftCache.get(n);
    if (!f) { f = new FFT(n); fftCache.set(n, f); }
    return f;
  }

  function nextPow2(n) { let p = 1; while (p < n) p <<= 1; return p; }

  function median(arr, from, to) {
    const a = Array.prototype.slice.call(arr, from || 0, to == null ? arr.length : to);
    if (!a.length) return 0;
    a.sort((x, y) => x - y);
    const m = a.length >> 1;
    return a.length & 1 ? a[m] : 0.5 * (a[m - 1] + a[m]);
  }

  // ---------------------------------------------------------------------
  // Chirp: linear sweep f0→f1 over `dur` seconds, Tukey taper, then silence
  // ---------------------------------------------------------------------
  function makeChirp(fs, N, f0, f1, dur, taper) {
    if (taper == null) taper = 0.15; // fraction of the chirp tapered at each end
    const L = Math.min(N, Math.round(dur * fs));
    const x = new Float32Array(N);
    const k = (f1 - f0) / (L / fs);
    const tl = Math.max(1, Math.floor(taper * L));
    for (let i = 0; i < L; i++) {
      const t = i / fs;
      let w = 1;
      if (i < tl) w = 0.5 - 0.5 * Math.cos((Math.PI * i) / tl);
      else if (i >= L - tl) w = 0.5 - 0.5 * Math.cos((Math.PI * (L - 1 - i)) / tl);
      x[i] = w * Math.sin(2 * Math.PI * (f0 * t + 0.5 * k * t * t));
    }
    return x;
  }

  // ---------------------------------------------------------------------
  // Real-signal helpers for breathing analysis
  // ---------------------------------------------------------------------
  function detrend(x) {
    const n = x.length;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += i; sy += x[i]; sxx += i * i; sxy += i * x[i]; }
    const den = n * sxx - sx * sx || 1;
    const b = (n * sxy - sx * sy) / den, a = (sy - b * sx) / n;
    const y = new Float64Array(n);
    for (let i = 0; i < n; i++) y[i] = x[i] - (a + b * i);
    return y;
  }

  // Power spectrum of a real signal (Hann window, zero-padded to M).
  function powerSpectrum(x, M) {
    const fft = getFFT(M);
    const re = new Float64Array(M), im = new Float64Array(M);
    const n = x.length;
    for (let i = 0; i < n; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1 || 1)));
    fft.transform(re, im, false);
    const P = new Float64Array(M / 2);
    for (let k = 0; k < M / 2; k++) P[k] = re[k] * re[k] + im[k] * im[k];
    return P;
  }

  // Breathing-likeness of a real signal sampled at fr Hz.
  function breathScore(x, fr, M, fLo, fHi) {
    const P = powerSpectrum(detrend(x), M);
    const df = fr / M;
    const k0 = Math.max(1, Math.round(0.05 / df)), k3 = Math.min(P.length - 1, Math.round(3.0 / df));
    const kLo = Math.max(1, Math.round(fLo / df)), kHi = Math.min(P.length - 2, Math.round(fHi / df));
    let tot = 0, band = 0, pk = kLo;
    for (let k = k0; k <= k3; k++) tot += P[k];
    for (let k = kLo; k <= kHi; k++) { band += P[k]; if (P[k] > P[pk]) pk = k; }
    const peakP = P[pk - 1] + P[pk] + P[pk + 1];
    const frac = tot > 0 ? band / tot : 0;
    const conc = band > 0 ? Math.min(1, peakP / band) : 0;
    // parabolic interpolation of the peak
    const a = P[pk - 1], b = P[pk], c = P[pk + 1];
    const den = a - 2 * b + c;
    const delta = den !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
    const h0 = Math.round(1.0 / df), h1 = Math.min(P.length - 1, Math.round(3.0 / df));
    let hf = 0;
    for (let k = h0; k <= h1; k++) hf += P[k];
    return { frac, conc, score: frac * conc, freq: (pk + delta) * df, power: band,
      bandDensity: band / (kHi - kLo + 1), hfDensity: hf / Math.max(1, h1 - h0 + 1) };
  }

  // Zero-phase FFT band-pass of a real signal.
  function fftBandpass(x, fr, fLo, fHi) {
    const n = x.length, M = nextPow2(n * 2);
    const fft = getFFT(M);
    const re = new Float64Array(M), im = new Float64Array(M);
    const y = detrend(x);
    for (let i = 0; i < n; i++) re[i] = y[i];
    // mirror-pad to reduce edge artefacts
    for (let i = 0; i < Math.min(n, M - n); i++) re[n + i] = y[n - 1 - i];
    fft.transform(re, im, false);
    const df = fr / M;
    for (let k = 0; k <= M / 2; k++) {
      const f = k * df;
      let g;
      if (f < fLo * 0.7 || f > fHi * 1.4) g = 0;
      else if (f < fLo) g = 0.5 - 0.5 * Math.cos(Math.PI * (f - fLo * 0.7) / (fLo * 0.3));
      else if (f > fHi) g = 0.5 + 0.5 * Math.cos(Math.PI * (f - fHi) / (fHi * 0.4));
      else g = 1;
      re[k] *= g; im[k] *= g;
      if (k > 0 && k < M / 2) { re[M - k] *= g; im[M - k] *= g; }
    }
    fft.transform(re, im, true);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = re[i] / M;
    return out;
  }

  // Algebraic (Kåsa) circle fit to I/Q points. Returns {cx, cy, r} or null.
  function circleFit(I, Q) {
    const n = I.length;
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) { mx += I[i]; my += Q[i]; }
    mx /= n; my /= n;
    let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
    for (let i = 0; i < n; i++) {
      const u = I[i] - mx, v = Q[i] - my;
      suu += u * u; svv += v * v; suv += u * v;
      suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u;
    }
    const det = suu * svv - suv * suv;
    if (!(Math.abs(det) > 1e-30)) return null;
    const b1 = 0.5 * (suuu + suvv), b2 = 0.5 * (svvv + svuu);
    const uc = (b1 * svv - b2 * suv) / det;
    const vc = (suu * b2 - suv * b1) / det;
    const r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
    return { cx: uc + mx, cy: vc + my, r };
  }

  // ---------------------------------------------------------------------
  // Sonar processor: one N-sample RX block in → one frame out
  // ---------------------------------------------------------------------
  class SonarProcessor {
    constructor(opts) {
      const o = Object.assign({
        fs: 48000, N: 2048, f0: 18000, f1: 20000, chirpDur: 0.010,
        maxRange: 5, minRange: 0.3, binSize: 0.02, bgTime: 4,
        breathWindow: 30, breathMinWindow: 12, breathLo: 0.1, breathHi: 0.5,
        breathQuality: 0.2, breathMinSnrDb: 12, motionThresh: 3.5, trackThresh: 2.8, minSignalDb: 15, lockRange: null, noiseGate: 2.5,
      }, opts || {});
      this.o = o;
      const fs = o.fs, N = o.N;
      if (o.f1 >= fs / 2) throw new Error('f1 must be below Nyquist');
      this.fft = getFFT(N);
      this.chirp = makeChirp(fs, N, o.f0, o.f1, o.chirpDur);
      // Matched filter H = 2·conj(C)·bandmask on positive frequencies → analytic output
      const cr = new Float64Array(N), ci = new Float64Array(N);
      for (let i = 0; i < N; i++) cr[i] = this.chirp[i];
      this.fft.transform(cr, ci, false);
      this.Hr = new Float64Array(N); this.Hi = new Float64Array(N);
      // Hann-weighted inverse filter across [f0, f1]: much lower
      // range sidelobes than a plain matched filter (the direct path is ~30 dB
      // stronger than room echoes), at the cost of ~1.4x wider main lobe.
      const df = fs / N, ext = 0;
      const lo = Math.max(0, o.f0 - ext), hi = Math.min(fs / 2, o.f1 + ext);
      let cmax = 0;
      for (let k = 1; k < N / 2; k++) cmax = Math.max(cmax, Math.hypot(cr[k], ci[k]));
      for (let k = 1; k < N / 2; k++) {
        const f = k * df;
        if (f > lo && f < hi) {
          const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * (f - lo)) / (hi - lo));
          // output spectrum = H·C = w·|C|²/m² ≈ w (flat in band, ripple removed)
          const m = Math.max(Math.hypot(cr[k], ci[k]), 0.1 * cmax);
          this.Hr[k] = (2 * w * cr[k]) / (m * m); this.Hi[k] = (-2 * w * ci[k]) / (m * m);
        }
      }
      // normalise so a unit-gain direct path gives |peak| = 1
      let e = 0;
      for (let k = 1; k < N / 2; k++) e += 2 * (this.Hr[k] * cr[k] - this.Hi[k] * ci[k]);
      const g = N / (e / 2 || 1);
      for (let k = 0; k < N; k++) { this.Hr[k] *= g; this.Hi[k] *= g; }

      this.fc = 0.5 * (o.f0 + o.f1);
      this.lambda = C_SOUND / this.fc;
      this.lagPerM = (2 * fs) / C_SOUND;
      this.D = Math.max(1, Math.round(o.binSize * this.lagPerM));
      const maxLag = Math.min(Math.floor(N * 0.8), Math.ceil(o.maxRange * this.lagPerM));
      this.nBins = Math.floor(maxLag / this.D);
      this.maxLag = this.nBins * this.D;
      this.binRange = new Float32Array(this.nBins);
      for (let b = 0; b < this.nBins; b++) this.binRange[b] = (b * this.D + (this.D - 1) / 2) / this.lagPerM;
      this.minBin = 0;
      while (this.minBin < this.nBins && this.binRange[this.minBin] < o.minRange) this.minBin++;
      this.rotR = new Float64Array(this.maxLag); this.rotI = new Float64Array(this.maxLag);
      for (let k = 0; k < this.maxLag; k++) {
        const ph = (-2 * Math.PI * this.fc * k) / fs;
        this.rotR[k] = Math.cos(ph); this.rotI[k] = Math.sin(ph);
      }
      this.frameRate = fs / N;
      this.rangeResolution = C_SOUND / (2 * (o.f1 - o.f0));
      this.histLen = Math.round(o.breathWindow * this.frameRate);
      this.histR = new Float32Array(this.nBins * this.histLen);
      this.histI = new Float32Array(this.nBins * this.histLen);
      this.bgAlpha = 1 / (o.bgTime * this.frameRate);
      this.reset();
      // work buffers
      this.re = new Float64Array(N); this.im = new Float64Array(N); this.mag2 = new Float64Array(N);
    }

    reset() {
      this.frames = 0;
      this.lag0 = null; this.lockMiss = 0; this.relocks = 0;
      this.bgR = new Float64Array(this.nBins); this.bgI = new Float64Array(this.nBins);
      this.prevR = new Float64Array(this.nBins); this.prevI = new Float64Array(this.nBins);
      this.activity = new Float64Array(this.nBins);
      this.target = null; this.targetHold = 0; this.motionPow = new Float64Array(this.nBins);
      this.breath = null; this.snrAvg = null; this.noisy = 0; this.breathBin = null; this.breathNoise = null; this.histCount = 0; this.histPos = 0;
    }

    setLockRange(r) { this.o.lockRange = r; this.breathBin = null; this.breathNoise = null; }

    // Force immediate re-alignment (e.g. after dropped samples).
    notifyDiscontinuity() { this.lockMiss = 99; }

    process(block) {
      const N = this.o.N, re = this.re, im = this.im, mag2 = this.mag2;
      for (let i = 0; i < N; i++) { re[i] = block[i]; im[i] = 0; }
      this.fft.transform(re, im, false);
      for (let k = 0; k < N; k++) {
        const a = re[k], b = im[k];
        re[k] = a * this.Hr[k] - b * this.Hi[k];
        im[k] = a * this.Hi[k] + b * this.Hr[k];
      }
      this.fft.transform(re, im, true);
      let pk = 0;
      for (let i = 0; i < N; i++) {
        re[i] /= N; im[i] /= N;
        mag2[i] = re[i] * re[i] + im[i] * im[i];
        if (mag2[i] > mag2[pk]) pk = i;
      }

      // --- alignment on the direct speaker→mic path --------------------
      let relocked = false;
      if (this.lag0 == null) { this.lag0 = pk; relocked = true; }
      else {
        let d = pk - this.lag0;
        if (d > N / 2) d -= N; else if (d < -N / 2) d += N;
        if (Math.abs(d) <= 2) this.lockMiss = 0;
        else if (++this.lockMiss >= 5 || this.lockMiss >= 99) {
          this.lag0 = pk; this.lockMiss = 0; this.relocks++; relocked = true;
        }
      }
      const l0 = this.lag0;
      const refR = re[l0], refI = im[l0], ref2 = refR * refR + refI * refI || 1e-30;

      // noise floor: lags well beyond maxRange (before wrapping into the direct path)
      const nf = [];
      for (let k = this.maxLag + 8; k < N - 32; k += 2) nf.push(mag2[(l0 + k) % N]);
      const noise = median(nf) || 1e-30;
      let snrDb = 10 * Math.log10(mag2[l0] / noise);
      if (!isFinite(snrDb)) snrDb = 0;
      // Without a clear direct path there is no sonar: never report targets from noise.
      this.signalOk = this.signalOk == null ? snrDb >= this.o.minSignalDb
        : this.signalOk ? snrDb >= this.o.minSignalDb - 3 : snrDb >= this.o.minSignalDb;

      // A click or bang adds noise at every lag, so the SNR dips for that block.
      // Learning from it would leave false echoes in the background for seconds.
      // A lasting rise in noise is accepted after 6 blocks.
      const dip = this.snrAvg == null ? 0 : this.snrAvg - snrDb;
      // People also stir echoes from beyond maxRange, where the noise is measured, so
      // the SNR of a busy room swings all the time: the bar follows the usual swing.
      const bar = Math.max(this.o.noiseGate, 3.5 * (this.swing || 0)), was = this.noisy || 0;
      this.noisy = this.o.noiseGate && !relocked && dip > bar && was < 6 ? was + 1 : 0;
      if (!relocked) this.swing = (this.swing || 0) + 0.08 * (Math.min(4, Math.abs(dip)) - (this.swing || 0));
      if (!this.noisy) this.snrAvg = this.snrAvg == null || relocked || was >= 6 ? snrDb : this.snrAvg + 0.1 * (snrDb - this.snrAvg);

      // --- range profile: baseband, binned, normalised by direct path ---
      const nb = this.nBins, D = this.D;
      const pR = new Float64Array(nb), pI = new Float64Array(nb);
      const mag = new Float32Array(nb), motion = new Float32Array(nb);
      for (let b = 0; b < nb; b++) {
        let sr = 0, si = 0;
        for (let j = 0; j < D; j++) {
          const k = b * D + j, idx = (l0 + k) % N;
          const xr = re[idx], xi = im[idx];
          sr += xr * this.rotR[k] - xi * this.rotI[k];
          si += xr * this.rotI[k] + xi * this.rotR[k];
        }
        sr /= D; si /= D;
        // multiply by conj(ref)/|ref|²
        const r = (sr * refR + si * refI) / ref2, i = (si * refR - sr * refI) / ref2;
        pR[b] = r; pI[b] = i;
        mag[b] = Math.hypot(r, i);
      }

      // --- static background subtraction --------------------------------
      // Slow EMA, except for "ghosts": when someone who was absorbed into the
      // background leaves, their old bins differ from the background but no longer
      // change from frame to frame. Those bins re-learn quickly, otherwise the
      // ghost outshines the person who walked away and the target stays stuck.
      for (let b = 0; b < nb; b++) {
        const dR = pR[b] - this.bgR[b], dI = pI[b] - this.bgI[b], d2 = dR * dR + dI * dI;
        const cR = pR[b] - this.prevR[b], cI = pI[b] - this.prevI[b];
        motion[b] = this.frames === 0 ? 0 : Math.sqrt(d2);
        if (this.noisy) continue; // measured, but not learned from
        if (this.frames > 0) this.activity[b] += 0.3 * (cR * cR + cI * cI - this.activity[b]);
        const ghost = this.frames > 5 && this.activity[b] < 0.15 * d2;
        const a = this.frames === 0 ? 1 : ghost ? 0.25 : this.bgAlpha;
        this.bgR[b] += a * dR;
        this.bgI[b] += a * dI;
        this.prevR[b] = pR[b]; this.prevI[b] = pI[b];
      }

      // --- strongest moving target --------------------------------------
      // short average of motion power (~3 frames) for a steadier detector
      const ms = this.motionPow;
      const w = new Float64Array(nb - this.minBin);
      let best = -1, bestV = 0;
      for (let b = 0; b < nb; b++) {
        if (!this.noisy) ms[b] = 0.6 * ms[b] + 0.4 * motion[b] * motion[b];
        if (b < this.minBin) continue;
        const v = Math.sqrt(ms[b]);
        w[b - this.minBin] = v;
        if (v > bestV) { bestV = v; best = b; }
      }
      const mNoise = median(w) || 1e-30;
      const warm = this.frames > this.frameRate * 1.0;
      const dt = 1 / this.frameRate, T = this.target;
      if (T) T.range += T.vel * dt; // predict
      if (!this.signalOk) { this.target = null; this.targetHold = 0; }
      else if (T && bestV <= this.o.motionThresh * mNoise) {
        // Weak frame while tracking: accept a lower bar, but only near the prediction.
        let nb2 = -1, v2 = 0;
        for (let b = this.minBin; b < nb; b++) {
          if (Math.abs(this.binRange[b] - T.range) > 0.3) continue;
          const v = w[b - this.minBin];
          if (v > v2) { v2 = v; nb2 = b; }
        }
        best = v2 > this.o.trackThresh * mNoise ? nb2 : -1;
        bestV = best >= 0 ? v2 : 0;
      }
      if (this.signalOk && warm && best >= 0 && bestV > (T ? this.o.trackThresh : this.o.motionThresh) * mNoise) {
        // sub-bin refinement (parabolic)
        let rr = this.binRange[best];
        if (best > this.minBin && best < nb - 1) {
          const y0 = Math.sqrt(ms[best - 1]), y1 = bestV, y2 = Math.sqrt(ms[best + 1]);
          const den = y0 - 2 * y1 + y2;
          if (den < 0) rr += Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / den)) * D / this.lagPerM;
        }
        const strength = bestV / mNoise;
        if (!T) this.target = { range: rr, vel: 0, strength, miss: 0 };
        else if (Math.abs(rr - T.range) > 0.5) {
          // outside the gate: jump only if it persists (another, stronger mover)
          if (++T.miss >= 4) this.target = { range: rr, vel: 0, strength, miss: 0 };
        } else {
          const e = rr - T.range;
          T.range += 0.4 * e; T.vel += (0.1 * e) / dt;
          T.vel = Math.max(-2, Math.min(2, T.vel));
          T.strength = strength; T.miss = 0;
        }
        this.targetHold = Math.round(1.5 * this.frameRate);
      } else if (this.target) {
        T.vel *= 0.9;
        if (--this.targetHold <= 0) this.target = null;
      }

      // --- history for breathing ----------------------------------------
      const H = this.histLen, pos = this.histPos;
      for (let b = 0; b < nb; b++) { this.histR[b * H + pos] = pR[b]; this.histI[b * H + pos] = pI[b]; }
      this.histPos = (pos + 1) % H;
      if (this.histCount < H) this.histCount++;
      if (relocked && this.frames > 0) { this.histCount = 0; this.histPos = 0; this.breath = null; }

      this.frames++;
      let breathUpdated = false;
      if (this.frames % Math.max(1, Math.round(this.frameRate)) === 0 &&
          this.histCount >= this.o.breathMinWindow * this.frameRate) {
        this.breath = this.analyzeBreathing();
        if (!this.signalOk) this.breath.rate = null;
        breathUpdated = true;
      }

      return {
        index: this.frames - 1,
        t: (this.frames - 1) / this.frameRate,
        snrDb, directDb: 10 * Math.log10(mag2[l0] + 1e-30), noisy: this.noisy > 0, signalOk: this.signalOk, lag0: l0, relocked,
        mag, motion, change: Float32Array.from(this.activity, Math.sqrt), // frame-to-frame change, for tracker.js
        target: this.target ? { range: this.target.range, strength: this.target.strength,
          held: this.targetHold < Math.round(1.5 * this.frameRate) } : null,
        breath: breathUpdated ? this.breath : null,
      };
    }

    // Copy a bin's history in chronological order.
    binSeries(b) {
      const H = this.histLen, n = this.histCount;
      const start = n < H ? 0 : this.histPos;
      const I = new Float64Array(n), Q = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const j = b * H + ((start + i) % H);
        I[i] = this.histR[j]; Q[i] = this.histI[j];
      }
      return { I, Q };
    }

    static pcaProject(I, Q) {
      const n = I.length;
      let mi = 0, mq = 0;
      for (let k = 0; k < n; k++) { mi += I[k]; mq += Q[k]; }
      mi /= n; mq /= n;
      let cxx = 0, cyy = 0, cxy = 0;
      for (let k = 0; k < n; k++) {
        const u = I[k] - mi, v = Q[k] - mq;
        cxx += u * u; cyy += v * v; cxy += u * v;
      }
      const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      const c = Math.cos(th), s = Math.sin(th);
      const out = new Float64Array(n);
      for (let k = 0; k < n; k++) out[k] = (I[k] - mi) * c + (Q[k] - mq) * s;
      return out;
    }

    analyzeBreathing() {
      const o = this.o, fr = this.frameRate, n = this.histCount;
      const M = nextPow2(n) * 2;
      let cands = [];
      if (o.lockRange != null) {
        let b = 0;
        while (b < this.nBins - 1 && this.binRange[b] < o.lockRange) b++;
        cands = [Math.max(this.minBin, b - 1), b, Math.min(this.nBins - 1, b + 1)];
      } else {
        for (let b = this.minBin; b < this.nBins; b++) cands.push(b);
      }
      const scores = new Map(), hfs = [];
      let maxScore = 0;
      for (const b of cands) {
        const { I, Q } = this.binSeries(b);
        const s = breathScore(SonarProcessor.pcaProject(I, Q), fr, M, o.breathLo, o.breathHi);
        scores.set(b, s); hfs.push(s.hfDensity);
        maxScore = Math.max(maxScore, s.score);
      }
      // Noise density: median 1–3 Hz density over all bins (breathing has none there).
      let noiseDensity = this.breathNoise;
      if (o.lockRange == null || noiseDensity == null) {
        if (o.lockRange == null) noiseDensity = median(hfs);
        else { // locked: estimate from a sample of all bins
          const tmp = [];
          for (let b = this.minBin; b < this.nBins; b += 4) {
            const { I, Q } = this.binSeries(b);
            tmp.push(breathScore(SonarProcessor.pcaProject(I, Q), fr, M, o.breathLo, o.breathHi).hfDensity);
          }
          noiseDensity = median(tmp);
        }
        this.breathNoise = noiseDensity;
      }
      // Among breathing-like bins, choose the one with the strongest modulation
      // (sidelobes of the chest echo carry the same rhythm but weaker).
      let best = null;
      for (const [b, s] of scores) {
        if (s.score < 0.5 * maxScore) continue;
        if (!best || s.power > best.s.power) best = { b, s };
      }
      // hysteresis: keep the current bin unless clearly beaten
      if (this.breathBin != null && scores.has(this.breathBin) && best.b !== this.breathBin) {
        const cur = scores.get(this.breathBin);
        if (cur.score >= 0.5 * maxScore && best.s.power < 1.5 * cur.power) best = { b: this.breathBin, s: cur };
      }
      this.breathBin = best.b;
      const snrDb = 10 * Math.log10((best.s.bandDensity + 1e-30) / (noiseDensity + 1e-30));

      // displacement via circle fit (phase about the arc centre), PCA fallback
      const { I, Q } = this.binSeries(best.b);
      let disp, units = 'mm';
      const fit = circleFit(I, Q);
      let spread = 0;
      { let mi = 0, mq = 0; for (let k = 0; k < n; k++) { mi += I[k]; mq += Q[k]; } mi /= n; mq /= n;
        for (let k = 0; k < n; k++) spread += (I[k] - mi) ** 2 + (Q[k] - mq) ** 2; spread = Math.sqrt(spread / n); }
      if (fit && isFinite(fit.r) && fit.r < 8 * spread && fit.r > 0) {
        disp = new Float64Array(n);
        let prev = 0, acc = 0;
        for (let k = 0; k < n; k++) {
          const ph = Math.atan2(Q[k] - fit.cy, I[k] - fit.cx);
          if (k > 0) { let d = ph - prev; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); acc += d; }
          prev = ph;
          disp[k] = (acc * this.lambda) / (4 * Math.PI) * 1000; // mm, one-way
        }
      } else {
        disp = SonarProcessor.pcaProject(I, Q);
        // scale: small-motion approximation, displacement ≈ projection/|static|·λ/4π
        let amp = 0; for (let k = 0; k < n; k++) amp += Math.hypot(I[k], Q[k]); amp /= n;
        const sc = amp > 0 ? (this.lambda / (4 * Math.PI) * 1000) / amp : 1;
        for (let k = 0; k < n; k++) disp[k] *= sc;
        units = 'mm (approx.)';
      }
      const fs = breathScore(disp, fr, M, o.breathLo, o.breathHi);
      // quality: spectral shape (0..1) scaled down when modulation is near the noise
      const quality = best.s.score * Math.max(0, Math.min(1, (snrDb - 6) / 9));
      const wave = fftBandpass(disp, fr, o.breathLo, o.breathHi);
      // a peak pinned to the band edge is usually drift, not breathing
      const edge = fr / M * 1.5;
      const inside = fs.freq > o.breathLo + edge && fs.freq < o.breathHi - edge;
      const ok = quality >= o.breathQuality && snrDb >= o.breathMinSnrDb && inside;
      return {
        bin: best.b,
        range: this.binRange[best.b],
        rate: ok ? fs.freq * 60 : null,
        rawRate: fs.freq * 60,
        quality, snrDb,
        windowSec: n / fr,
        wave, waveRate: fr, units,
      };
    }
  }

  // ---------------------------------------------------------------------
  // Block assembler: arbitrary chunks (with absolute start index) → N blocks
  // ---------------------------------------------------------------------
  class BlockAssembler {
    constructor(N, onBlock, onGap) {
      this.N = N; this.onBlock = onBlock; this.onGap = onGap || (() => {});
      this.buf = new Float32Array(N); this.fill = 0; this.next = null;
      this.droppedSamples = 0; this.gaps = 0;
    }
    push(chunk, start) {
      if (this.next != null && start !== this.next) {
        const lost = start - this.next;
        if (lost > 0) this.droppedSamples += lost;
        this.gaps++;
        this.fill = 0;
        this.onGap(lost);
      }
      this.next = start + chunk.length;
      let i = 0;
      while (i < chunk.length) {
        const n = Math.min(this.N - this.fill, chunk.length - i);
        this.buf.set(chunk.subarray(i, i + n), this.fill);
        this.fill += n; i += n;
        if (this.fill === this.N) { this.onBlock(this.buf); this.buf = new Float32Array(this.N); this.fill = 0; }
      }
    }
  }

  // ---------------------------------------------------------------------
  // Synthetic scene for tests and demo mode
  // ---------------------------------------------------------------------
  function gaussRand(rng) {
    let u = 0, v = 0;
    while (u === 0) u = rng();
    v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class SimScene {
    // reflectors: [{ range: number | (t)=>number, gain }]
    constructor(opts) {
      const o = Object.assign({
        fs: 48000, N: 2048, f0: 18000, f1: 20000, chirpDur: 0.010,
        directGain: 1, directDelay: 37.3, noise: 0.01, reflectors: [], seed: 1, startOffset: 0,
      }, opts || {});
      this.o = o;
      const N = o.N;
      this.fft = getFFT(N);
      const x = makeChirp(o.fs, N, o.f0, o.f1, o.chirpDur);
      this.Cr = new Float64Array(N); this.Ci = new Float64Array(N);
      for (let i = 0; i < N; i++) this.Cr[i] = x[i];
      this.fft.transform(this.Cr, this.Ci, false);
      this.rng = mulberry32(o.seed);
      this.period = 0;
      this.pending = new Float32Array(0);
      this.sample = 0; // absolute index of next sample emitted
      this.skip = o.startOffset;
    }

    nextPeriod() {
      const o = this.o, N = o.N, t = (this.period * N) / o.fs;
      this.period++;
      const Yr = new Float64Array(N), Yi = new Float64Array(N);
      const paths = [{ d: o.directDelay, g: o.directGain * (o.directGainFn ? o.directGainFn() : 1) }];
      for (const r of o.reflectors) {
        const rng = typeof r.range === 'function' ? r.range(t) : r.range;
        const g = typeof r.gain === 'function' ? r.gain(t) : r.gain;
        if (g) paths.push({ d: o.directDelay + (rng * 2 * o.fs) / C_SOUND, g });
      }
      for (let k = 1; k < N / 2; k++) {
        let sr = 0, si = 0;
        for (const p of paths) {
          const ph = (-2 * Math.PI * k * p.d) / N;
          sr += p.g * Math.cos(ph); si += p.g * Math.sin(ph);
        }
        const a = this.Cr[k], b = this.Ci[k];
        Yr[k] = a * sr - b * si; Yi[k] = a * si + b * sr;
        Yr[N - k] = Yr[k]; Yi[N - k] = -Yi[k];
      }
      this.fft.transform(Yr, Yi, true);
      const out = new Float32Array(N);
      for (let i = 0; i < N; i++) out[i] = Yr[i] / N + o.noise * gaussRand(this.rng);
      return out;
    }

    // Returns the next `len` RX samples (a continuous stream).
    read(len) {
      const out = new Float32Array(len);
      let filled = 0;
      while (filled < len) {
        if (this.pending.length === 0) {
          let p = this.nextPeriod();
          if (this.skip > 0) { const s = Math.min(this.skip, p.length); p = p.subarray(s); this.skip -= s; }
          this.pending = p;
          continue;
        }
        const n = Math.min(len - filled, this.pending.length);
        out.set(this.pending.subarray(0, n), filled);
        this.pending = this.pending.subarray(n);
        filled += n;
      }
      this.sample += len;
      return out;
    }
  }

  const api = { C_SOUND, FFT, getFFT, nextPow2, median, makeChirp, detrend, powerSpectrum,
    breathScore, fftBandpass, circleFit, SonarProcessor, BlockAssembler, SimScene, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarDSP = api;
})(typeof self !== 'undefined' ? self : this);
