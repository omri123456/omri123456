#!/usr/bin/env node
'use strict';
// Compares tracking algorithms on synthetic scenes with known truth.
//   node tools/bench.js [tune|test] [--json out.json]
// "tune" seeds were used to set thresholds. "test" seeds were run once, at the end.
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const X = require('./scenarios.js'), T = require('../tracker.js'), Room = require('../room.js');
const SEEDS = { tune: [1, 2, 3], test: [21, 22, 23, 24, 25, 26] };
const ALGOS = {
  original: () => ({ update: (f) => (f.before ? [{ range: f.before.range, held: f.before.held }] : []) }), // as shipped before the noise gate
  classic: () => ({ update: (f) => (f.target ? [{ range: f.target.range, held: f.target.held }] : []) }),
  cluster: (i) => new T.ClusterTracker(i),
  path: (i) => new T.PathTracker(i),
  live: (i) => { const x = new T.Sensing(i); return { setFloor: (f) => x.setFloor(f), update: (f) => x.update(Object.assign({}, f)).tracks }; }, // exactly what the app runs
};
function score(rec, algo, useRoom) {
  const a = ALGOS[algo](rec.info); if (useRoom && rec.calib && a.setFloor) a.setFloor(Room.motionFloor(rec.calib.map((f) => f.motion), rec.info));
  let n = 0, hit = 0, err = [], ghost = 0, none = 0, cnt = 0, ids = new Set(), t0 = process.hrtime.bigint();
  const outs = rec.frames.map((f) => a.update(f)), ms = Number(process.hrtime.bigint() - t0) / 1e6 / rec.frames.length;
  rec.frames.forEach((f, i) => {
    if (f.t < 2.5) return; const o = outs[i], tr = rec.truth.map((r) => r(f.t) + 0.03);
    if (!tr.length) { n++; if (o.length) ghost++; return; }
    if (!rec.when(f.t)) return; n++;
    const near = tr.map((r) => o.reduce((m, q) => Math.min(m, Math.abs(q.range - r)), 9));
    if (Math.abs((o[0] ? o[0].range : 99) - tr[0]) < 0.3 || (tr.length > 1 && near.every((d) => d < 0.3))) { hit++; err.push(Math.min(...near)); }
    if (o.some((q) => tr.every((r) => Math.abs(q.range - r) > 0.5))) ghost++;
    if (o.length === tr.length) cnt++; o.forEach((q) => q.id && ids.add(q.id));
  });
  err.sort((x, y) => x - y);
  return { cover: rec.truth.length ? hit / n : null, ghost: ghost / n, count: rec.truth.length ? cnt / n : null, err: err.length ? err[err.length >> 1] : null, ids: ids.size, ms };
}
if (!isMainThread) {
  const out = []; for (const [name, seed] of workerData) { if (X.classes.includes(name)) { out.push([name, 'motion', motion(name, seed)]); continue; } const rec = X.run(name, seed); for (const [k, r] of [['original'], ['classic'], ['cluster'], ['path'], ['live'], ['cluster', 1], ['live', 1]]) out.push([name, k + (r ? '+room' : ''), score(rec, k, r)]); }
  parentPort.postMessage(out);
  function motion(name, seed) { const r = X.run(name, seed), a = new T.Tracker(r.info), c = {}; r.frames.forEach((f) => { const o = a.update(f), l = r.label(f.t); if (f.t < 4 || !l) return; const k = o[0] ? o[0].motion : 'none'; c[l] = c[l] || {}; c[l][k] = (c[l][k] || 0) + 1; }); return c; }
} else {
  const set = process.argv[2] === 'tune' ? 'tune' : 'test', jobs = [...X.names, ...X.classes].flatMap((n) => SEEDS[set].map((s) => [n, s])), W = Math.min(3, require('os').cpus().length);
  Promise.all(Array.from({ length: W }, (_, i) => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: jobs.filter((_, j) => j % W === i) }); w.on('message', ok); w.on('error', no); }))).then((r) => {
    const mo = r.flat().filter((x) => x[1] === 'motion').map((x) => x[2]), all = r.flat().filter((x) => x[1] !== 'motion'), algos = ['original', 'classic', 'cluster', 'path', 'live', 'cluster+room', 'live+room'], mean = (v) => { v = v.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }, pc = (v) => (v == null ? '   –' : String(Math.round(v * 100)).padStart(3) + '%');
    const res = {}; console.log(`set: ${set}, seeds ${SEEDS[set].join(' ')}\n\nfollowed (target within 0.3 m) / phantom (a target where nobody is)\n`); console.log('scene'.padEnd(13) + algos.map((a) => a.padStart(15)).join(''));
    for (const n of X.names) console.log(n.padEnd(13) + algos.map((a) => { const m = all.filter((x) => x[0] === n && x[1] === a).map((x) => x[2]), o = (res[n] = res[n] || {}); o[a] = { cover: mean(m.map((x) => x.cover)), ghost: mean(m.map((x) => x.ghost)), count: mean(m.map((x) => x.count)), err: mean(m.map((x) => x.err)), ids: mean(m.map((x) => x.ids)) }; return `${pc(o[a].cover)} /${pc(o[a].ghost)}`.padStart(15); }).join(''));
    console.log('\nmedian error cm'.padEnd(14) + algos.map((a) => (100 * mean(all.filter((x) => x[1] === a).map((x) => x[2].err))).toFixed(1).padStart(15)).join('')); console.log('count right'.padEnd(13) + algos.map((a) => pc(mean(all.filter((x) => x[1] === a).map((x) => x[2].count))).padStart(15)).join('')); console.log('ms per frame'.padEnd(13) + algos.map((a) => mean(all.filter((x) => x[1] === a).map((x) => x[2].ms)).toFixed(3).padStart(15)).join(''));
    const K = ['walking', 'inplace', 'still', 'machine'], conf = {}; console.log('\nmotion classes: truth down, reported across\n' + ''.padEnd(10) + [...K, 'none'].map((k) => k.padStart(9)).join(''));
    for (const l of K) { const row = {}; mo.forEach((c) => c[l] && Object.entries(c[l]).forEach(([k, v]) => { row[k] = (row[k] || 0) + v; })); const t = Object.values(row).reduce((x, y) => x + y, 0); conf[l] = {}; console.log(l.padEnd(10) + [...K, 'none'].map((k) => { conf[l][k] = (row[k] || 0) / t; return pc(conf[l][k]).padStart(9); }).join('')); }
    const j = process.argv.indexOf('--json'); if (j > 0) require('fs').writeFileSync(process.argv[j + 1], JSON.stringify({ set, seeds: SEEDS[set], res, motion: conf }, null, 1));
  });
}
