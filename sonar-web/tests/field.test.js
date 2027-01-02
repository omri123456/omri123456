'use strict';
// What the first test on a real phone showed: "0.3 m" while holding it, and
// several people around it not seen. Synthetic sound through the live pipeline.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../dsp.js'), T = require('../tracker.js'), M = require('../model.js'), X = require('../tools/scenarios.js');
const room = [{ range: 0.7, gain: 0.05 }, { range: 2.6, gain: 0.07 }, { range: 3.7, gain: 0.04 }];

function play(refl, secs, { seed = 41, noise = 0.004 } = {}, each) {
  const scene = new D.SimScene({ directGain: 0.3, noise, seed, reflectors: refl }), proc = new D.SonarProcessor({}), model = new M.SensorModel(D.median);
  const info = { nBins: proc.nBins, binRange: Array.from(proc.binRange), minRange: 0.3, maxRange: 5, frameRate: proc.frameRate }, sense = new T.Sensing(info);
  model.reset('live', 0); model.setInfo(info);
  for (let i = 0; i < secs * proc.frameRate; i++) { const f = sense.update(proc.process(scene.read(2048))); model.pushFrame(f, {}, 0, 0); each(model.s, f, i / proc.frameRate); }
}
const body = (d, s = 1) => X.person((t) => d + 0.02 * Math.sin(t * 2.2 + s), 0.05, s);

test('someone right at the phone gets no number, someone at 0.6 m does', () => {
  for (const d of [0.12, 0.2, 0.28]) { let n = 0, near = 0; play([...room, ...body(d)], 6, {}, (s, f, t) => { if (t > 3 && s.target) { n++; near += s.target.near; } }); assert.ok(n > 40 && near / n > 0.95, `${d}: ${near} of ${n}`); }
  let ok = 0, n = 0; play([...room, ...body(0.6)], 6, {}, (s, f, t) => { if (t > 3) { n++; ok += !!s.target && !s.target.near && Math.abs(s.target.range - 0.63) < 0.15; } }); assert.ok(ok / n > 0.9, `${ok} of ${n}`);
});
test('someone at the phone does not hide a person further away', () => {
  let n = 0, far = 0; play([...room, ...body(0.2), ...X.person(X.gesture(1.6, 1), 0.03, 7)], 8, {}, (s, f, t) => { if (t > 4) { n++; far += !!s.target && Math.abs(s.target.range - 1.65) < 0.3; } });
  assert.ok(far / n > 0.85, `${far} of ${n}`);
});
test('a phone in the hand says so and shows no distance, then recovers on the table', () => {
  for (const seed of [41, 42, 43]) { let n = 0, said = 0, shown = 0; play(X.held([...room, ...body(0.38, seed), ...X.group([1.3, 2.1], seed, 0.4)], 1, seed), 7, { seed }, (s, f, t) => { if (t > 3) { n++; said += s.status === 'phone'; shown += !!s.target; } }); assert.ok(said / n > 0.97 && shown / n < 0.03, `seed ${seed}: said ${said}, shown ${shown} of ${n}`); }
  const still = [...room, ...X.person(X.gesture(1.5, 2), 0.03, 5)], h = X.held(still, 1, 2), mix = still.map((r, i) => ({ range: (t) => (t < 5 ? h[i].range(t) : typeof r.range === 'function' ? r.range(t) : r.range), gain: r.gain })); let said = 0, n = 0, ok = 0;
  play(mix, 12, {}, (s, f, t) => { if (t > 3 && t < 5) said += s.status === 'phone'; if (t > 8.5) { n++; ok += s.status === 'locked' && Math.abs(s.target.range - 1.55) < 0.3; } }); assert.ok(said > 40); assert.ok(ok / n > 0.9, `${ok} of ${n}`);
});
test('people moving are never mistaken for a moving phone', () => {
  let worst = 0; const check = (s, f) => { worst = Math.max(worst, f.shaking ? 1 : 0); };
  for (const seed of [51, 52]) for (const at of [[1.4], [0.8, 1.4, 2.2], [0.7, 1, 1.35, 1.8, 2.4]]) for (const level of [0.4, 1.2]) play([...room, ...X.group(at, seed, level)], 5, { seed }, check);
  play(room, 5, { noise: 0.013 }, check); assert.equal(worst, 0);
});
test('three people at different distances are all tracked, and somebody is always shown', () => {
  for (const seed of [61, 62]) {
    let n = 0, some = 0; const each = [0, 0, 0]; play([...room, ...X.group([0.8, 1.6, 2.6], seed, 0.2, 2)], 12, { seed }, (s, f, t) => { if (t > 6) { n++; some += !!s.target; [0.85, 1.65, 2.65].forEach((r, i) => { each[i] += s.others.some((o) => Math.abs(o.range - r) < 0.3); }); } });
    assert.ok(some === n, `shown ${some} of ${n}`); assert.ok(each.every((v) => v / n > 0.75), `seed ${seed}: each ${each} of ${n}`);
  }
});
test('a crowd walking in is still detected in an echoey room', () => {
  for (const seed of [71, 72]) { let n = 0, some = 0, fresh = 0; play([...room, ...X.group([0.7, 1, 1.35, 1.8, 2.4], seed, 1.2, 4)], 11, { seed }, (s, f, t) => { if (t > 6.5) { n++; some += !!s.target; fresh += !!s.target && !s.target.held; } }); assert.ok(some / n > 0.95 && fresh / n > 0.7, `seed ${seed}: shown ${some}, fresh ${fresh} of ${n}`); }
});
test('the figure stays with one person while they are there', () => {
  let jumps = 0, last = null; play([...room, ...X.group([1, 2.2], 81, 0.2)], 12, { seed: 81 }, (s, f, t) => { if (t > 4 && s.target) { if (last != null && Math.abs(s.target.range - last) > 0.5) jumps++; last = s.target.range; } });
  assert.ok(jumps <= 2, `${jumps} jumps in 8 s`);
});
test('a phone resting on a lap does not turn the walls into people', () => {
  for (const seed of [91, 92]) { let n = 0, ghost = 0; play(X.held([...room, ...body(0.38, seed)], 0.15, seed), 9, { seed }, (s, f, t) => { if (t > 3.5) { n++; ghost += f.tracks.some((k) => k.range > 0.75); } }); assert.ok(ghost / n < 0.05, `seed ${seed}: ${ghost} of ${n}`); }
});
test('the real worker.js keeps tracking although every frame is handed to the page', () => {
  // In a browser the arrays of a posted frame are gone from the Worker afterwards.
  const fs = require('fs'), path = require('path'), vm = require('vm'), at = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), out = [];
  const g = { performance, console, setInterval: () => 1, clearInterval() {}, postMessage(m, list) { const c = structuredClone(m, { transfer: list || [] }); if (c.type === 'frame') out.push(c.frame); } };
  g.self = g; vm.createContext(g); g.importScripts = (f) => vm.runInContext(at(f), g); vm.runInContext(at('worker.js'), g);
  g.onmessage({ data: { type: 'config', opts: { fs: 48000, f0: 18000, f1: 20000 } } });
  const where = (t) => 1.6 + 0.5 * Math.sin(t), scene = new D.SimScene({ directGain: 0.3, noise: 0.004, seed: 3, reflectors: [...room, ...X.person(where, 0.03, 2)] });
  for (let i = 0; i < 8 * 23.4; i++) g.onmessage({ data: { type: 'audio', data: scene.read(2048), start: i * 2048 } });
  const late = out.filter((f) => f.t > 3); assert.ok(late.length > 90);
  const ok = late.filter((f) => f.target && Math.abs(f.target.range - where(f.t)) < 0.3).length; assert.ok(ok / late.length > 0.9, `${ok} of ${late.length}`);
});
