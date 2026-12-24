// Horn detection and direction finding. No dependencies; runs in the browser and in Node.
(function (root) {
  const SR = 16000, N = 1024, HOP = 512, MELS = 40, WIN = 16; // WIN frames = about 0.5 s
  const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));

  function fft(re, im) { // in place, power-of-two length
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let b = n >> 1;
      for (; j & b; b >>= 1) j ^= b;
      j ^= b;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, h = len >> 1;
      for (let k = 0; k < h; k++) {
        const c = Math.cos(a * k), s = Math.sin(a * k);
        for (let i = k; i < n; i += len) {
          const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c;
          re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y;
        }
      }
    }
  }

  const mel = f => 2595 * Math.log10(1 + f / 700), unmel = m => 700 * (10 ** (m / 2595) - 1);
  const edges = Array.from({ length: MELS + 2 }, (_, i) =>
    unmel(mel(150) + (mel(7600) - mel(150)) * i / (MELS + 1)) * N / SR);

  // One frame of audio -> 40 log band energies, 40 "peakiness" values, and total level in dB.
  function frame(x, at) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = x[at + i] * hann[i];
    fft(re, im);
    const p = new Float64Array(N / 2);
    let sum = 0;
    for (let i = 0; i < N / 2; i++) { p[i] = re[i] * re[i] + im[i] * im[i]; if (i > 9) sum += p[i]; }
    const e = new Float32Array(MELS), t = new Float32Array(MELS);
    for (let b = 0; b < MELS; b++) {
      const [lo, mid, hi] = [edges[b], edges[b + 1], edges[b + 2]];
      let s = 0, w = 0;
      for (let i = Math.ceil(lo); i < hi; i++) {
        const k = i < mid ? (i - lo) / (mid - lo) : (hi - i) / (hi - mid);
        s += k * p[i]; w += k;
      }
      e[b] = Math.log(s / (w || 1) + 1e-7);
      // peak inside the band against its wider surroundings: high for a steady tone
      let mx = 0, lg = 0, n = 0;
      for (let i = Math.floor(lo); i <= hi; i++) if (p[i] > mx) mx = p[i];
      for (let i = Math.max(1, Math.floor(lo) - 12); i <= Math.min(N / 2 - 1, hi + 12); i++) { lg += Math.log(p[i] + 1e-9); n++; }
      t[b] = Math.log(mx + 1e-9) - lg / n;
    }
    return { e, t, db: 10 * Math.log10(sum / (N * N / 5) + 1e-12) };
  }

  // WIN consecutive frames -> feature vector that does not depend on loudness.
  function features(fr) {
    const out = new Float32Array(MELS * 4);
    let mean = 0;
    for (const f of fr) for (const v of f.e) mean += v;
    mean /= fr.length * MELS;
    for (let b = 0; b < MELS; b++) {
      let s = 0, s2 = 0, t = 0, d = 0;
      fr.forEach((f, i) => { s += f.e[b]; s2 += f.e[b] ** 2; t += f.t[b]; if (i) d += Math.abs(f.e[b] - fr[i - 1].e[b]); });
      const n = fr.length;
      out[b] = s / n - mean; out[MELS + b] = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
      out[2 * MELS + b] = t / n; out[3 * MELS + b] = d / (n - 1);
    }
    return out;
  }

  // Small network, averaged over the members in model.nets.
  function predict(model, f) {
    let sum = 0;
    for (const net of model.nets) {
      let o = net.b2;
      for (let h = 0; h < net.b1.length; h++) {
        let a = net.b1[h];
        for (let i = 0; i < f.length; i++) a += net.w1[h][i] * (f[i] - model.mean[i]) / model.std[i];
        if (a > 0) o += a * net.w2[h];
      }
      sum += o;
    }
    return 1 / (1 + Math.exp(-sum / model.nets.length));
  }

  // All windows of a 16 kHz mono signal.
  function analyse(x, model, step = 4) {
    const fr = [], res = [];
    for (let i = 0; i + N <= x.length; i += HOP) fr.push(frame(x, i));
    for (let i = 0; i + WIN <= fr.length; i += step) {
      const w = fr.slice(i, i + WIN), f = features(w);
      res.push({ t: i * HOP / SR, db: Math.max(...w.map(q => q.db)), f, p: model ? predict(model, f) : null });
    }
    return res;
  }

  // Direction from four microphones on the car corners. mics: [[x,y]..] metres,
  // x right, y forward. sig: one array per mic. Returns degrees clockwise from straight ahead.
  function direction(sig, mics, sr) {
    const C = 343, L = sig[0].length;
    let n = 1; while (n < 2 * L) n <<= 1;
    const F = sig.map(s => {
      const re = new Float64Array(n), im = new Float64Array(n);
      s.forEach((v, i) => { re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / L)); });
      fft(re, im); return { re, im };
    });
    const pairs = [];
    for (let a = 0; a < mics.length; a++) for (let b = a + 1; b < mics.length; b++) {
      const re = new Float64Array(n), im = new Float64Array(n);
      const lo = Math.round(250 * n / sr), hi = Math.round(6000 * n / sr);
      for (let k = lo; k < hi; k++) for (const i of [k, n - k]) {
        const r = F[a].re[i] * F[b].re[i] + F[a].im[i] * F[b].im[i];
        const m = F[a].im[i] * F[b].re[i] - F[a].re[i] * F[b].im[i];
        const g = Math.sqrt(Math.hypot(r, m)) + 1e-12; // partial whitening
        re[i] = r / g; im[i] = -m / g;                 // conjugate: forward FFT acts as inverse
      }
      fft(re, im);
      pairs.push({ a, b, c: re });
    }
    // Search positions, not only angles: a horn 5 m away is not a plane wave.
    let best = { s: -Infinity }, total = 0, count = 0;
    for (let deg = 0; deg < 360; deg += 2) for (const r of [4, 6, 9, 14, 25, 60]) {
      const x = r * Math.sin(deg * Math.PI / 180), y = r * Math.cos(deg * Math.PI / 180);
      const d = mics.map(m => Math.hypot(x - m[0], y - m[1]));
      let s = 0;
      for (const p of pairs) {
        const lag = (d[p.a] - d[p.b]) / C * sr, i0 = Math.floor(lag), w = lag - i0;
        s += p.c[(i0 + n) % n] * (1 - w) + p.c[(i0 + 1 + n) % n] * w;
      }
      total += s; count++;
      if (s > best.s) best = { s, deg, r };
    }
    return { deg: best.deg, sharp: best.s / (Math.abs(total / count) + 1e-9) };
  }

  // What each microphone would hear: a source at (deg, dist), one wall echo per side, and noise.
  // echo = echo strength 0..1, snr in dB. Ignores the shadow of the car body.
  function simulate(src, mics, sr, { deg, dist, snr = 10, echo = 0.4, wall = 9, len = 8192, from = 0, rnd = Math.random }) {
    const x = dist * Math.sin(deg * Math.PI / 180), y = dist * Math.cos(deg * Math.PI / 180);
    const from3 = [[x, y, 1], [2 * wall - x, y, echo], [-2 * wall - x, y, echo]];
    let pow = 0;
    const out = mics.map(m => {
      const s = new Float64Array(len);
      for (const [sx, sy, g] of from3) {
        const d = Math.hypot(sx - m[0], sy - m[1]), lag = d / 343 * sr;
        for (let i = 0; i < len; i++) {
          const q = from + 4096 + i - lag, k = Math.floor(q), w = q - k;
          s[i] += g * dist / d * ((src[k] || 0) * (1 - w) + (src[k + 1] || 0) * w);
        }
      }
      for (const v of s) pow += v * v;
      return s;
    });
    const a = Math.sqrt(pow / (len * mics.length)) * 10 ** (-snr / 20);
    for (const s of out) for (let i = 0; i < len; i++)
      s[i] += a * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    return out;
  }

  // Synthetic two-tone car horn, used by the page's simulation.
  function synth(sr, sec) {
    return Float32Array.from({ length: sr * sec | 0 }, (_, i) => {
      const t = i / sr; let v = 0;
      for (const f of [415, 502]) for (let k = 1; k * f < 5000; k++) v += Math.sin(2 * Math.PI * k * f * t + k * k) / k ** 0.6;
      return 0.09 * v * Math.min(1, t / 0.02, (sec - t) / 0.03);
    });
  }

  const api = { simulate, synth, SR, N, HOP, WIN, MELS, fft, frame, features, predict, analyse, direction };
  if (typeof module !== 'undefined') module.exports = api; else root.Horn = api;
})(globalThis);
