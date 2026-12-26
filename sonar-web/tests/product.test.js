'use strict';
// Room learning, tracking, insights, guided scans, sessions. All on synthetic sound.
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../dsp.js'), T = require('../tracker.js'), R = require('../room.js'), M = require('../model.js'), I = require('../insights.js'), S = require('../session.js'), Sc = require('../scans.js'), Dev = require('../device.js'), L = require('../lab.js'), X = require('../tools/scenarios.js');
const N = 2048;
const roomA = [{ range: 0.7, gain: 0.05 }, { range: 2.7, gain: 0.07 }, { range: 3.6, gain: 0.04 }], roomB = [{ range: 1.1, gain: 0.06 }, { range: 1.9, gain: 0.05 }, { range: 4.2, gain: 0.05 }];

function rig(opts = {}) {
  const o = Object.assign({ f0: 18000, f1: 20000 }, opts), scene = new D.SimScene({ directGain: 0.3, noise: o.noise || 0.004, seed: o.seed || 5, f0: o.f0, f1: o.f1, reflectors: o.refl, }), proc = new D.SonarProcessor({ f0: o.f0, f1: o.f1 });
  const info = { fs: 48000, f0: o.f0, f1: o.f1, nBins: proc.nBins, binRange: Array.from(proc.binRange), minRange: 0.3, maxRange: 5, frameRate: proc.frameRate }, tr = new T.Tracker(info), model = new M.SensorModel(D.median);
  if (o.floor) tr.setFloor(o.floor); model.reset('live', 0); model.setInfo(info);
  return { scene, proc, info, model, step() { let x = scene.read(N); if (o.touch) x = o.touch(x, proc.frames / proc.frameRate); const f = proc.process(x); f.tracks = tr.update(f); f.target = f.tracks.find((k) => k.motion !== 'machine') || f.tracks[0] || null; model.pushFrame(f, {}, f.t * 1000); f.block = x; return f; }, each(secs, fn) { for (let i = 0; i < secs * proc.frameRate; i++) fn(this.step()); }, run(secs) { const a = []; this.each(secs, (f) => a.push(f)); return a; } };
}

test('tracker: a fan in a calibrated room is ignored, a walker beside it is followed', () => {
  const e = X.run('fanEmpty', 31), fl = R.motionFloor(e.calib.map((f) => f.motion), e.info), count = (rec, floor) => { const a = new T.Tracker(rec.info); if (floor) a.setFloor(floor); return rec.frames.map((f) => a.update(f)); };
  assert.equal(count(e, fl).slice(60).filter((o) => o.length).length, 0);
  assert.equal(count(e, null).at(-1)[0].motion, 'machine'); // not calibrated: at least named for what it looks like
  const w = X.run('fanWalk', 31, 14), out = count(w, R.motionFloor(w.calib.map((f) => f.motion), w.info)), ok = out.filter((o, i) => w.frames[i].t > 2.5 && o[0] && Math.abs(o[0].range - w.truth[0](w.frames[i].t)) < 0.3).length;
  assert.ok(ok / w.frames.filter((f) => f.t > 2.5).length > 0.9);
});
test('tracker: bangs in an empty room almost never create a target', () => {
  // Seed 32 has two bangs at the same delay within three blocks, the one case that still fools it for a moment.
  let bad = 0, n = 0; for (const s of [32, 33]) { const r = X.run('emptyBangs', s), a = new T.Tracker(r.info), o = r.frames.map((f) => a.update(f)); n += o.length; bad += o.filter((k) => k.length).length; assert.ok(r.frames.some((f) => f.noisy)); }
  assert.ok(bad / n < 0.05, `${bad} of ${n}`);
});
test('tracker: one id is kept while someone walks', () => {
  const r = X.run('walk', 33, 14), a = new T.Tracker(r.info), ids = new Set(r.frames.map((f) => a.update(f)).filter((o) => o[0]).map((o) => o[0].id)); assert.equal(ids.size, 1);
});

test('room: the same room matches, another room does not, a quiet room raises no threshold', () => {
  const a = rig({ refl: roomA }), fa = a.run(6).slice(30), p = R.buildProfile(fa, a.info, { name: 'A', createdAt: 0 });
  const again = rig({ refl: roomA, seed: 77, noise: 0.006 }).run(4).slice(30), other = rig({ refl: roomB, seed: 8 }).run(4).slice(30), sim = (f) => R.similarity(R.echoMap(f.map((x) => x.mag)), p.echo, a.info, 55);
  assert.ok(sim(again) > 0.9, `same ${sim(again)}`); assert.ok(sim(other) < 0.5, `other ${sim(other)}`);
  assert.equal(p.floor.filter((v) => v > 0).length, 0); assert.equal(p.zones.length, 0); assert.ok(!R.usable(p, Object.assign({}, a.info, { f0: 16000 })));
});
test('room: a person added to the room keeps the match, so the profile stays in use', () => {
  const a = rig({ refl: roomA }), p = R.buildProfile(a.run(6).slice(30), a.info, { name: 'A', createdAt: 0 }), mon = new R.RoomMonitor(); mon.setProfile(p);
  const b = rig({ refl: [...roomA, ...X.person((t) => 1.5 + 0.4 * Math.sin(t), 0.03, 3)], seed: 9 }); b.run(6).forEach((f) => mon.push(f, b.info)); assert.ok(mon.state.applied, `match ${mon.state.match}`);
});
test('room: recommendations carry their reason', () => {
  const r = R.recommend({ signal: { grade: 'weak', snrDb: 40 }, profile: null, volume: 15, now: 0 }); assert.deepEqual(r.map((x) => x.id), ['signal', 'room', 'device']); assert.match(r[0].why, /40 dB at 15%/);
  assert.equal(R.recommend({ signal: { grade: 'good', snrDb: 60 }, profile: { createdAt: 0, bins: 3, band: [1, 2] }, info: { nBins: 3, f0: 1, f1: 2 }, room: { match: 0.9 }, now: 1, device: {} }).length, 0);
});

test('insights: an empty room is never called empty, and nothing claims a person', () => {
  const g = rig({ refl: roomA }), e = new I.InsightEngine(), seen = new Set(); g.each(9, () => e.update(g.model.s, null, null).list.forEach((i) => seen.add(i.id)));
  assert.ok(seen.has('quiet')); assert.ok(!seen.has('motion')); assert.match(e.list.find((i) => i.id === 'quiet').text, /doesn’t prove/);
});
test('insights: walking gives movement and distance change with evidence', () => {
  const g = rig({ refl: [...roomA, ...X.person((t) => 1.2 + 0.35 * Math.max(0, Math.min(5, t - 2)), 0.03, 3)] }), e = new I.InsightEngine(), all = []; g.each(7, () => all.push(...e.update(g.model.s, null, null).list));
  const mv = all.find((i) => i.id === 'motion'), rg = all.find((i) => i.id === 'range'); assert.ok(mv && rg); assert.match(rg.title, /grew/); assert.ok(all.every((i) => i.ev.length && i.conf >= 0 && i.conf <= 1 && /measured|estimate/.test(i.basis)));
});
test('insights: breathing is an estimate, worded as a possibility; no chirp disables claims', () => {
  const g = rig({ refl: [...roomA, { range: (t) => 1.2 + 0.004 * Math.sin(2 * Math.PI * 0.25 * t), gain: 0.02 }] }), e = new I.InsightEngine(); let b = null; g.each(24, () => { b = e.update(g.model.s, null, null).list.find((i) => i.id === 'breath') || b; });
  assert.ok(b); assert.equal(b.basis, 'estimate'); assert.match(b.title, /may be/);
  const q = rig({ refl: roomA, touch: (x) => x.map((_, i) => 0.01 * Math.sin(i * i)) }), e2 = new I.InsightEngine(), ids = new Set(); q.each(5, () => e2.update(q.model.s, null, null).list.forEach((i) => ids.add(i.id))); assert.deepEqual([...ids], ['unreliable']);
});

// ---- guided scans, driven like the app drives them, with somebody who follows the instructions
function doScan(id, person, values = {}, o = {}) {
  let t = 0, vol = 0.0225, step = '', since = 0; const act = person ? X.person((x) => person(step, x - since), 0.03, 4) : [], io = { scene() {}, floor() {}, probe() {}, volume(v) { vol = v == null ? 0.0225 : (v / 100) ** 2; } };
  const wide = id === 'device', g = rig(Object.assign({ refl: [...roomA, ...act] }, wide ? { f0: 15000, f1: 22000 } : {}, o)); g.scene.o.directGainFn = () => Math.sqrt(vol / 0.0225); if (id === 'breathing') g.scene.o.reflectors = [...roomA, { range: (x) => 1.1 + 0.004 * Math.sin((2 * Math.PI * 14 * x) / 60), gain: 0.022 }];
  const run = new Sc.ScanRun(id, values, io, 0); while (!run.done) { if (run.step.id !== step) { step = run.step.id; since = t; } const f = g.step(); t = (g.proc.frames * N) / 48000; f.peak = Math.max(...f.block.map(Math.abs)); if (wide) f.spectrum = L.flatDb(f.block); run.feed(f); run.tick(t * 1000); }
  return run.result(g.info, [['Sample rate', '48 kHz']]);
}
test('scan: distance test passes for someone at the right spots and fails when the tape is wrong', () => {
  const at = (s, t) => (/b/.test(s) ? 2 : 1) + 0.04 * Math.sin(t * 2.2), r = doScan('distance', at, { a: 1, b: 2 }); assert.ok(r.ok, JSON.stringify(r)); assert.ok(r.data.maxErr < 0.12);
  assert.equal(doScan('distance', at, { a: 1.5, b: 2 }).ok, false); assert.equal(doScan('distance', null, { a: 1, b: 2 }).title, 'You weren’t detected');
});
test('scan: motion test needs both directions', () => {
  assert.ok(doScan('motion', (s, t) => (s === 'out' ? 1 + 0.2 * t : s === 'back' ? 2.6 - 0.2 * t : 1)).ok); assert.equal(doScan('motion', (s, t) => 1.5 + 0.05 * Math.sin(t * 2)).ok, false);
});
test('scan: calibration is refused while someone walks around, and saved when empty', () => {
  const r = doScan('room', null, { name: 'Den' }); assert.ok(r.ok, r.text); assert.equal(r.profile.name, 'Den'); assert.equal(doScan('room', (s, t) => 1.6 + 0.8 * Math.sin(t)).ok, false);
});
test('scan: signal test picks the lowest good volume and reads the gain law', () => {
  const r = doScan('signal', null); assert.ok(r.ok); assert.ok(r.apply.volume <= 30); assert.ok(Math.abs(r.data.slope - 0.5) < 0.1); // this rig follows the square root of the volume, i.e. compressed
  assert.match(r.rows.at(-1)[1], /limiter/);
});
test('scan: breathing experiment compares with the count and never invents a rate', () => {
  const r = doScan('breathing', null, { count: 7 }); assert.ok(r.ok, JSON.stringify(r.data)); assert.ok(Math.abs(r.data.rate - 14) < 1);
  const none = new Sc.ScanRun('breathing', { count: 7 }, { scene() {} }, 0).result({}); assert.equal(none.ok, false); assert.equal(none.data.rate, null);
});
test('scan: phone check finds a band, and prefers the inaudible one on a tie', () => {
  const r = doScan('device', null); assert.ok(r.ok, r.text); assert.deepEqual(r.data.best, [18000, 20000]);
  const drop = Array.from({ length: 28 }, (_, i) => ({ f: 15125 + i * 250, snr: 15125 + i * 250 > 18200 ? 5 : 40 })); assert.deepEqual(Dev.bestBand(drop).band, [16000, 18000]);
});

test('phone motion: a bump is noticed and settles', () => {
  const ev = [], p = new Dev.PhoneMotion((e) => ev.push(e)), rot = { alpha: 0, beta: 0, gamma: 0 }; for (let i = 0; i < 200; i++) p.sample({ x: 0, y: 0, z: 9.8 + 0.02 * Math.sin(i) }, rot, 0.016); assert.deepEqual(ev, []);
  for (let i = 0; i < 20; i++) p.sample({ x: 2 * Math.sin(i), y: 0, z: 9.8 }, rot, 0.016); assert.deepEqual(ev, ['moved']); for (let i = 0; i < 400; i++) p.sample({ x: 0, y: 0, z: 9.8 }, rot, 0.016); assert.deepEqual(ev, ['moved', 'settled']);
});
test('sessions: recording, limits, totals; simulated data earns nothing', () => {
  const g = rig({ refl: [...roomA, ...X.person((t) => 1.5 + 0.6 * Math.sin(t * 0.8), 0.03, 3)] }), rec = new S.SessionRecorder(12); rec.begin({ id: 'a', source: 'live', startedAt: 1, band: [18000, 20000] }); g.each(10, () => rec.frame(g.model.s)); const s = rec.end({ events: g.model.events });
  assert.ok(s.series.t.length <= 12); assert.ok(s.sum.present > 0.7); assert.ok(s.sum.nearest < 1.2 && s.sum.farthest > 1.8); assert.equal(s.sum.breath, null); assert.match(S.toCsv(s), /source=measured/);
  const fake = Object.assign({}, s, { id: 'b', source: 'demo' }); assert.equal(S.analytics([s, fake]).count, 1); assert.equal(S.achievements([fake], [{ source: 'demo' }], [{ source: 'demo', task: 'device', ok: true }]).filter((x) => x.done).length, 0); assert.ok(S.achievements([s], [], []).find((x) => x.id === 'first').done);
  assert.equal(S.compare(s, s)[0].delta, 'same'); assert.match(S.toCsv(fake), /SIMULATED/); rec.begin({}); assert.equal(rec.end(), null);
});
