'use strict';
// Run with:  node --test sonar-web/tests
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../dsp.js');

const FS = 48000, N = 2048;

// Feed `seconds` of a scene through the processor via the BlockAssembler,
// optionally dropping samples at `dropAt` seconds. Returns all frames.
function run(scene, proc, seconds, { chunk = 1000, dropAt = null, dropLen = 0 } = {}) {
  const FS = scene.o.fs;
  const frames = [];
  const asm = new D.BlockAssembler(N, (b) => frames.push(proc.process(b)), () => proc.notifyDiscontinuity());
  let idx = 0;
  const total = Math.round(seconds * FS);
  let dropped = false;
  while (idx < total) {
    if (dropAt != null && !dropped && idx >= dropAt * FS) { idx += dropLen; scene.read(dropLen); dropped = true; }
    asm.push(scene.read(chunk), idx);
    idx += chunk;
  }
  return { frames, asm };
}

function argmaxFrom(arr, from) {
  let b = from;
  for (let i = from; i < arr.length; i++) if (arr[i] > arr[b]) b = i;
  return b;
}

test('FFT matches a direct DFT and round-trips', () => {
  const n = 64, f = new D.FFT(n), rng = D.mulberry32(3);
  const x = Array.from({ length: n }, () => rng() - 0.5);
  const re = Float64Array.from(x), im = new Float64Array(n);
  f.transform(re, im, false);
  for (const k of [0, 1, 5, 31]) {
    let sr = 0, si = 0;
    for (let t = 0; t < n; t++) { sr += x[t] * Math.cos(-2 * Math.PI * k * t / n); si += x[t] * Math.sin(-2 * Math.PI * k * t / n); }
    assert.ok(Math.abs(sr - re[k]) < 1e-9 && Math.abs(si - im[k]) < 1e-9);
  }
  f.transform(re, im, true);
  for (let t = 0; t < n; t++) assert.ok(Math.abs(re[t] / n - x[t]) < 1e-12);
});

test('chirp has its energy inside the 18–20 kHz band', () => {
  const x = D.makeChirp(FS, N, 18000, 20000, 0.010);
  const P = D.powerSpectrum(x, N);
  let inBand = 0, tot = 0;
  P.forEach((p, k) => { const f = k * FS / N; tot += p; if (f > 17500 && f < 20500) inBand += p; });
  assert.ok(inBand / tot > 0.99, `in-band fraction ${inBand / tot}`);
});

test('static echo at 1.50 m is measured within resolution, with arbitrary block offset', () => {
  for (const [offset, dd] of [[0, 20], [777, 37.3], [1500, 101.6]]) {
    const scene = new D.SimScene({ startOffset: offset, directDelay: dd, noise: 0.01,
      reflectors: [{ range: 1.5, gain: 0.03 }] });
    const proc = new D.SonarProcessor({});
    const { frames } = run(scene, proc, 1.0);
    const last = frames[frames.length - 1];
    const b = argmaxFrom(last.mag, proc.minBin);
    const r = proc.binRange[b];
    assert.ok(Math.abs(r - 1.5) <= 0.03, `offset ${offset}: measured ${r.toFixed(3)} m`);
    assert.ok(last.snrDb > 30, `snr ${last.snrDb}`);
    // relative echo amplitude ≈ 0.03 (normalised to the direct path)
    assert.ok(Math.abs(last.mag[b] - 0.03) < 0.01, `amp ${last.mag[b]}`);
  }
});

test('range resolution and frame rate are as designed', () => {
  const p = new D.SonarProcessor({});
  assert.ok(Math.abs(p.rangeResolution - 0.08575) < 1e-4);
  assert.ok(Math.abs(p.frameRate - 23.4375) < 1e-9);
  assert.ok(Math.abs(p.binRange[p.nBins - 1] - 5) < 0.05);
});

test('moving reflector is tracked; static wall is removed by background subtraction', () => {
  const v = 0.25; // m/s, walking slowly away from 1.0 m
  const truth = (t) => 1.0 + v * Math.min(t, 8);
  const scene = new D.SimScene({ noise: 0.01, startOffset: 333, reflectors: [
    { range: 2.6, gain: 0.08 }, // wall, stronger than the person
    { range: 0.9, gain: 0.05 }, // furniture
    { range: truth, gain: 0.02 },
  ] });
  const proc = new D.SonarProcessor({});
  const { frames } = run(scene, proc, 8);
  let ok = 0, n = 0;
  for (const f of frames) {
    if (f.t < 1.5) continue;
    n++;
    if (f.target && Math.abs(f.target.range - truth(f.t)) < 0.15) ok++;
  }
  assert.ok(ok / n > 0.85, `tracked ${ok}/${n}`);
});

test('no false target in a static room', () => {
  const scene = new D.SimScene({ noise: 0.01, reflectors: [{ range: 2.6, gain: 0.08 }, { range: 1.1, gain: 0.04 }] });
  const proc = new D.SonarProcessor({});
  const { frames } = run(scene, proc, 6);
  const hits = frames.filter((f) => f.t > 2 && f.target).length;
  assert.ok(hits < frames.length * 0.05, `false targets: ${hits}`);
});

test('15 bpm breathing at 1.2 m is detected (rate, range) amid clutter and noise', () => {
  const f = 15 / 60, amp = 0.004; // 4 mm chest excursion
  const scene = new D.SimScene({ noise: 0.02, seed: 7, startOffset: 1234, reflectors: [
    { range: 2.6, gain: 0.08 },
    { range: 0.8, gain: 0.05 },
    { range: (t) => 1.2 + amp * Math.sin(2 * Math.PI * f * t), gain: 0.02 },
  ] });
  const proc = new D.SonarProcessor({});
  const { frames } = run(scene, proc, 32);
  const br = frames.filter((x) => x.breath).pop().breath;
  assert.ok(br.rate != null, `no rate, quality ${br.quality}`);
  assert.ok(Math.abs(br.rate - 15) < 1, `rate ${br.rate}`);
  assert.ok(Math.abs(br.range - 1.2) < 0.1, `range ${br.range}`);
  assert.equal(br.units, 'mm');
  // waveform amplitude should be ≈ ±4 mm
  const w = Array.from(br.wave.slice(50, -50));
  const pp = Math.max(...w) - Math.min(...w);
  assert.ok(pp > 4 && pp < 12, `peak-to-peak ${pp} mm`);
});

test('breathing at 10 and 22 bpm with a locked range', () => {
  for (const bpm of [10, 22]) {
    const scene = new D.SimScene({ noise: 0.02, seed: bpm, reflectors: [
      { range: 2.0, gain: 0.06 },
      { range: (t) => 1.6 + 0.003 * Math.sin(2 * Math.PI * bpm / 60 * t), gain: 0.015 },
    ] });
    const proc = new D.SonarProcessor({ lockRange: 1.6 });
    const { frames } = run(scene, proc, 31);
    const br = frames.filter((x) => x.breath).pop().breath;
    assert.ok(br.rate != null && Math.abs(br.rate - bpm) < 1, `${bpm}: got ${br.rate}`);
  }
});

test('no breathing reported in an empty static room', () => {
  const scene = new D.SimScene({ noise: 0.02, seed: 11, reflectors: [{ range: 2.6, gain: 0.08 }] });
  const proc = new D.SonarProcessor({});
  const { frames } = run(scene, proc, 31);
  const reports = frames.filter((x) => x.breath).map((x) => x.breath);
  assert.ok(reports.length > 0);
  for (const r of reports) assert.equal(r.rate, null, `false rate ${r.rate} q=${r.quality}`);
});

test('dropped samples are counted and the direct path re-locks', () => {
  const scene = new D.SimScene({ noise: 0.01, reflectors: [{ range: 1.5, gain: 0.03 }] });
  const proc = new D.SonarProcessor({});
  const { frames, asm } = run(scene, proc, 3, { dropAt: 1.0, dropLen: 517 });
  assert.equal(asm.droppedSamples, 517);
  assert.equal(proc.relocks, 1);
  const last = frames[frames.length - 1];
  const r = proc.binRange[argmaxFrom(last.mag, proc.minBin)];
  assert.ok(Math.abs(r - 1.5) <= 0.03, `after drop ${r}`);
});

test('works at 44.1 kHz and with a 16–18 kHz fallback band', () => {
  const opts = { fs: 44100, f0: 16000, f1: 18000 };
  const scene = new D.SimScene(Object.assign({ noise: 0.01, startOffset: 99, reflectors: [{ range: 2.2, gain: 0.03 }] }, opts));
  const proc = new D.SonarProcessor(opts);
  const { frames } = run(scene, proc, 1);
  const last = frames[frames.length - 1];
  const r = proc.binRange[argmaxFrom(last.mag, proc.minBin)];
  assert.ok(Math.abs(r - 2.2) <= 0.03, `measured ${r}`);
});

test('a flickering near-field echo (phone/table) does not capture the tracker from a real walker', () => {
  // Leakage tails near the phone fluctuate a little from chirp to chirp; that
  // shows up as "motion" in the same bins forever. The walker must still win.
  const rng = D.mulberry32(5);
  const truth = (t) => 2.0 + 0.8 * Math.sin((2 * Math.PI * t) / 8);
  const scene = new D.SimScene({ noise: 0.01, seed: 9, reflectors: [
    { range: 0.42, gain: () => 0.06 * (1 + 0.25 * (rng() - 0.5)) }, // flicker
    { range: 2.7, gain: 0.07 },
    { range: truth, gain: (t) => 0.02 / truth(t) },
  ] });
  const proc = new D.SonarProcessor({});
  const { frames } = run(scene, proc, 16);
  let ok = 0, n = 0;
  for (const f of frames) {
    if (f.t < 4) continue;
    n++;
    if (f.target && Math.abs(f.target.range - truth(f.t)) < 0.2) ok++;
  }
  assert.ok(ok / n > 0.7, `tracked walker ${ok}/${n}`);
});

test('no sonar signal (chirp not arriving) never produces targets or breathing', () => {
  // e.g. speaker covered, volume muted or iOS cancelling the chirp: mic hears only room noise + a hum
  const rng = D.mulberry32(21);
  const proc = new D.SonarProcessor({});
  let targets = 0, rates = 0, frames = 0;
  for (let i = 0; i < 23 * 20; i++) {
    const x = new Float32Array(N);
    for (let k = 0; k < N; k++) x[k] = 0.05 * (rng() - 0.5) + 0.2 * Math.sin(2 * Math.PI * 440 * (i * N + k) / FS);
    const f = proc.process(x);
    frames++;
    if (f.target) targets++;
    if (f.breath && f.breath.rate != null) rates++;
    assert.equal(f.signalOk, false);
  }
  assert.equal(targets, 0);
  assert.equal(rates, 0);
});

test('target follows a person who stood near the phone and then walks away (no ghost)', () => {
  // Regression: the 4 s background had absorbed the standing person, so leaving
  // left a strong ghost at 0.6 m that outshone the walker (echo ~ 1/r^2).
  const T0 = 10;
  const truth = (t) => (t < T0 ? 0.6 : Math.min(3, 0.6 + 0.5 * (t - T0))) + 0.003 * Math.sin(2 * Math.PI * 0.25 * t);
  for (const noise of [0.002, 0.01]) {
    const scene = new D.SimScene({ noise, seed: 4, reflectors: [
      { range: 3.6, gain: 0.03 }, { range: 1.4, gain: 0.02 },
      { range: truth, gain: (t) => 0.02 / truth(t) ** 2 },
    ] });
    const { frames } = run(scene, new D.SonarProcessor({}), 15);
    const walk = frames.filter((f) => f.t > T0 + 0.5 && f.t < T0 + 4.8);
    const ok = walk.filter((f) => f.target && Math.abs(f.target.range - truth(f.t)) < 0.25).length;
    assert.ok(ok / walk.length > 0.85, `noise ${noise}: followed ${ok}/${walk.length}`);
  }
});
