'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../dsp.js'), L = require('../lab.js'), M = require('../model.js');
const N = 2048, FS = 48000;

function drive(reflectors, seconds, { noise = 0.002, mute = null, seed = 3 } = {}) {
  const scene = new D.SimScene({ noise, seed, reflectors });
  const proc = new D.SonarProcessor({});
  const model = new M.SensorModel(D.median), log = [], marks = [];
  model.reset('live', 0);
  model.setInfo({ nBins: proc.nBins, binRange: Array.from(proc.binRange), minRange: 0.3, maxRange: 5, frameRate: proc.frameRate });
  model.subscribe((k, s) => { if (k === 'status') marks.push([+s.t.toFixed(1), s.status]); });
  for (let i = 0; i < seconds * proc.frameRate; i++) {
    let x = scene.read(N);
    if (mute && i / proc.frameRate > mute) { const rng = D.mulberry32(i); x = x.map(() => 0.01 * (rng() - 0.5)); }
    const f = proc.process(x);
    model.pushFrame(f, {}, f.t * 1000);
    log.push({ t: f.t, status: model.s.status, target: model.s.target && { ...model.s.target }, movers: model.s.movers, breath: model.s.breath });
  }
  return { model, log, marks };
}
const wall = { range: 3.6, gain: 0.03 };
const walk = (t) => 1.2 + 0.4 * Math.min(4, Math.max(0, t - 2)); // away from 2 s to 6 s

test('walker: locks, moves with the measurement and reads "away"', () => {
  const { log, model } = drive([wall, { range: walk, gain: 0.015 }], 6);
  const w = log.filter((l) => l.t > 3 && l.t < 5.8);
  assert.ok(w.filter((l) => l.status === 'locked' && Math.abs(l.target.range - walk(l.t)) < 0.25).length / w.length > 0.85);
  assert.ok(w.filter((l) => l.target && l.target.heading === 'away').length / w.length > 0.7);
  assert.equal(w.some((l) => l.target && l.target.heading === 'closer'), false);
  assert.ok(model.events.length >= 1 && model.hist.t.length > 15);
});

test('empty room: never a target, only scanning', () => {
  const { log, model } = drive([wall, { range: 1.4, gain: 0.02 }], 8);
  assert.equal(log.filter((l) => l.target).length, 0);
  assert.equal(log.at(-1).status, 'scanning');
  assert.equal(model.events.length, 0);
});

test('losing the chirp after a lock clears the target at once and says so', () => {
  const { log, marks } = drive([wall, { range: walk, gain: 0.015 }], 6, { mute: 4 });
  assert.ok(marks.some(([, s]) => s === 'locked'));
  const after = log.filter((l) => l.t > 4.2);
  assert.ok(after.every((l) => l.status === 'nosignal' && l.target === null));
});

test('a person who disappears goes locked → lost → scanning', () => {
  const { marks } = drive([wall, { range: walk, gain: (t) => (t < 5 ? 0.015 : 0) }], 14);
  const seq = marks.map((m) => m[1]).join(' ');
  assert.match(seq, /locked.*lost.*scanning/);
});

test('sitting still with breathing is reported as breathing, with a rate', () => {
  const { log } = drive([wall, { range: (t) => 1.4 + 0.004 * Math.sin(2 * Math.PI * 0.25 * t), gain: 0.015 }], 24);
  const last = log.at(-1);
  assert.equal(last.target.state, 'breathing');
  assert.ok(Math.abs(last.breath.rate - 15) < 1.5, `rate ${last.breath.rate}`);
});

test('two separated walkers count as 2, one as 1', () => {
  const near = { range: (t) => 1.0 + 0.25 * Math.sin(1.6 * t), gain: 0.012 };
  const far = { range: (t) => 3.0 + 0.3 * Math.sin(1.4 * t + 1), gain: 0.012 };
  const share = (r, n) => { const w = drive(r, 7).log.filter((l) => l.t > 2.5 && l.movers); return w.filter((l) => l.movers === n).length / w.length; };
  const two = share([wall, near, far], 2), one = share([wall, near], 1);
  assert.ok(two > 0.6, `two ${two}`); assert.ok(one > 0.9, `one ${one}`);
});

test('a stalled microphone is reported, not shown as live', () => {
  const { model } = drive([wall, { range: walk, gain: 0.015 }], 4);
  model.tick(4000 + 5000);
  assert.equal(model.s.status, 'stalled');
  assert.equal(model.s.target, null);
});

test('confidence rises with strength, signal and steadiness, and stays in 0..1', () => {
  const c = (strength, snrDb, steadiness) => M.confidence({ strength, snrDb, steadiness });
  assert.ok(c(12, 60, 1) > c(5, 60, 1) && c(12, 60, 1) > c(12, 25, 1) && c(12, 60, 1) > c(12, 60, 0.2));
  assert.ok(c(100, 200, 1) <= 1 && c(0, 0, 0) >= 0);
});

test('lab: spectrum level, band-pass and echo time of flight are correct', () => {
  const x = new Float32Array(N), k = 811, kLow = 40;
  for (let i = 0; i < N; i++) x[i] = 0.5 * Math.sin(2 * Math.PI * k * i / N) + 0.25 * Math.sin(2 * Math.PI * kLow * i / N);
  const sp = L.spectrumDb(x);
  assert.ok(Math.abs(sp[k] + 6.02) < 0.2, `tone ${sp[k]}`);
  const y = L.bandpass(x, FS, 18000, 20000);
  assert.ok(Math.abs(Math.hypot(...y) / Math.sqrt(N / 2) - 0.5) < 0.01);
  const scene = new D.SimScene({ noise: 0.002, reflectors: [{ range: 1.5, gain: 0.03 }, { range: 3, gain: 0.02 }] });
  const p = new D.SonarProcessor({}); let f, b;
  for (let i = 0; i < 5; i++) { b = scene.read(N); f = p.process(b); }
  const e = L.analyze(b, f, p).echoes;
  assert.equal(e.length, 2);
  assert.ok(Math.abs(e[0].range - 1.5) < 0.03 && Math.abs(e[0].tof * 1000 - 8.75) < 0.2);
});
