/*
 * lab.js: signal views for SIGNAL mode. Runs in the Worker, on demand only.
 * Reads the same mic block and the same echo profile the detector used; it
 * never feeds anything back into the detector.
 */
(function (root) {
  'use strict';
  const D = typeof module !== 'undefined' && module.exports ? require('./dsp.js') : root.SonarDSP;
  const PRE_S = 0.002; // scope pre-roll before the direct path

  function rotate(x, start) {
    const n = x.length, out = new Float32Array(n), s = ((start % n) + n) % n;
    out.set(x.subarray(s)); out.set(x.subarray(0, s), n - s);
    return out;
  }

  // Brick-wall band-pass with the detector's own band. One block = one chirp
  // period, so circular filtering has no edge effects.
  function bandpass(block, fs, f0, f1) {
    const n = block.length, fft = D.getFFT(n), re = Float64Array.from(block), im = new Float64Array(n);
    fft.transform(re, im, false);
    for (let k = 0; k <= n / 2; k++) {
      const f = (k * fs) / n;
      if (f >= f0 && f <= f1) continue;
      re[k] = im[k] = 0;
      if (k > 0 && k < n / 2) re[n - k] = im[n - k] = 0;
    }
    fft.transform(re, im, true);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = re[i] / n;
    return out;
  }

  // One-sided amplitude spectrum in dBFS (a full-scale sine reads 0 dB).
  function spectrumDb(block) {
    const n = block.length, P = D.powerSpectrum(block, n), out = new Float32Array(P.length);
    const ref = (n - 1) / 4; // Hann sum / 2
    for (let k = 0; k < P.length; k++) out[k] = 20 * Math.log10(Math.sqrt(P[k]) / ref + 1e-7);
    return out;
  }

  // The matched filter's own side lobes around the direct path, in dB with a few
  // dB of margin, by distance in range-resolution cells. Not echoes: mask them.
  const LOBES = [[0, 0], [3.5, -42], [5.2, -52], [7.6, -58], [10, -64], [13, -72], [16, -80]];
  function lobeDb(cells) {
    for (let i = 1; i < LOBES.length; i++) {
      const [x1, y1] = LOBES[i], [x0, y0] = LOBES[i - 1];
      if (cells <= x1) return y0 + ((y1 - y0) * (cells - x0)) / (x1 - x0);
    }
    return -80;
  }

  // Exact spectrum of one chirp period, no window: every sweep frequency counts the
  // same. For the phone check. (A window would favour whatever plays mid-block.)
  function flatDb(block) {
    const n = block.length, re = Float64Array.from(block), im = new Float64Array(n), out = new Float32Array(n / 2 + 1); D.getFFT(n).transform(re, im, false);
    for (let k = 0; k <= n / 2; k++) out[k] = 20 * Math.log10((2 * Math.hypot(re[k], im[k])) / n + 1e-9);
    return out;
  }

  // Peaks of the echo profile (level relative to the direct path).
  function findEchoes(mag, binRange, minRange, snrDb, max, resolution) {
    const res = resolution || 0.08575, out = [];
    for (let b = 1; b < mag.length - 1; b++) {
      if (binRange[b] < minRange || mag[b] < mag[b - 1] || mag[b] <= mag[b + 1]) continue;
      const db = 20 * Math.log10(mag[b] + 1e-9);
      if (db > Math.max(-snrDb + 10, lobeDb(binRange[b] / res))) out.push({ range: binRange[b], tof: (2 * binRange[b]) / D.C_SOUND, db });
    }
    out.sort((a, b) => b.db - a.db);
    const kept = [];
    for (const p of out) {
      if (kept.length >= (max || 6)) break;
      const ok = kept.every((q) => {
        const cells = Math.abs(q.range - p.range) / res;
        return cells > 1.4 && (cells > 4 || p.db > q.db - 24);
      });
      if (ok) kept.push(p);
    }
    return kept.sort((a, b) => a.range - b.range);
  }

  function analyze(block, frame, proc) {
    const o = proc.o, start = frame.lag0 - Math.round(PRE_S * o.fs);
    return {
      raw: rotate(block, start),
      filtered: rotate(bandpass(block, o.fs, o.f0, o.f1), start),
      spectrum: spectrumDb(block), flat: flatDb(block),
      echoes: frame.signalOk ? findEchoes(frame.mag, proc.binRange, o.minRange, frame.snrDb, 6, proc.rangeResolution) : [],
      preMs: PRE_S * 1000,
    };
  }

  const api = { analyze, bandpass, spectrumDb, flatDb, findEchoes, rotate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarLab = api;
})(typeof self !== 'undefined' ? self : this);
