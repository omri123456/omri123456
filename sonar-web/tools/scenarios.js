'use strict';
// Synthetic scenes with known truth, for tools/bench.js and the tests. A person
// is several scatterers with changing strength, not one clean point.
const D = require('../dsp.js');
const TAU = 2 * Math.PI;

function person(range, gain, seed) {
  const rnd = D.mulberry32(seed + 99), ph = [rnd(), rnd(), rnd(), rnd()].map((x) => x * TAU);
  const fade = (i, f) => (t) => 0.65 + 0.35 * Math.sin(TAU * f * t + ph[i]), g = (t) => (typeof gain === 'function' ? gain(t) : gain) / Math.max(0.7, range(t));
  return [
    { range: (t) => range(t) + 0.004 * Math.sin(TAU * 0.25 * t + ph[3]), gain: (t) => g(t) * fade(0, 0.7)(t) },
    { range: (t) => range(t) + 0.07 + 0.05 * Math.sin(TAU * 0.9 * t + ph[1]) * moving(range, t), gain: (t) => 0.55 * g(t) * fade(1, 1.3)(t) },
    { range: (t) => range(t) + 0.16 + 0.08 * Math.sin(TAU * 0.9 * t + ph[2]) * moving(range, t), gain: (t) => 0.35 * g(t) * fade(2, 1.1)(t) },
  ];
}
const moving = (r, t) => Math.min(1, Math.abs(r(t + 0.05) - r(t - 0.05)) * 25);
const fan = (r, g) => [0, 1, 2].map((i) => ({ range: (t) => r + 0.12 * Math.sin(TAU * 3.7 * t + (i * TAU) / 3), gain: g }));
const room = (s) => { const q = D.mulberry32(s * 7 + 1); return [{ range: 0.6 + 0.3 * q(), gain: 0.05 }, { range: 2.4 + 0.6 * q(), gain: 0.07 }, { range: 3.5 + 0.6 * q(), gain: 0.04 }]; };
const seg = (pts) => (t) => { for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i], u = (t - a) / (b - a); return x + (y - x) * (u * u * (3 - 2 * u)); } return pts[pts.length - 1][1]; };

// each: (seed) → { noise, truth: [r(t)|null...], refl, secs, floor?: refl of the empty room, burst? }
const S = {
  walk(s) { const q = D.mulberry32(s), c = 1.7 + 0.3 * q(), T = 8 + 4 * q(), r = (t) => c + 0.95 * Math.sin((TAU * t) / T + q.p0), g = 0.03; q.p0 = 0; return { noise: 0.0025, truth: [r], refl: person(r, g, s) }; },
  walkMedium(s) { return Object.assign(S.walk(s), { noise: 0.006 }); },
  walkWeak(s) { return Object.assign(S.walk(s), { noise: 0.011 }); },
  fastWalk(s) { const r = seg([[0, 1], [3, 1], [5.2, 3.6], [8, 3.6], [10.4, 0.8], [14, 0.8], [16.4, 3.2], [20, 3.2]]); return { noise: 0.004, truth: [r], refl: person(r, 0.03, s), when: (t) => (t > 3.3 && t < 5) || (t > 8.3 && t < 10.2) || (t > 14.3 && t < 16.2) }; },
  leaveSpot(s) { const r = seg([[0, 0.7], [9, 0.7], [14, 2.8], [20, 1.4]]); return { noise: 0.004, truth: [r], refl: person(r, 0.03, s), when: (t) => t > 9.8 }; },
  twoApart(s) { const a = (t) => 1.1 + 0.3 * Math.sin(t * 1.3 + s), b = (t) => 2.9 + 0.35 * Math.sin(t * 1.1 + 2 * s); return { noise: 0.0025, truth: [a, b], refl: [...person(a, 0.026, s), ...person(b, 0.045, s + 5)] }; },
  empty(s) { return { noise: 0.004, truth: [], refl: [] }; },
  emptyWeak(s) { return { noise: 0.013, truth: [], refl: [] }; },
  emptyBangs(s) { return { noise: 0.004, truth: [], refl: [], burst: s }; },
  walkBangs(s) { return Object.assign(S.walk(s), { noise: 0.004, burst: s }); },
  fanEmpty(s) { const f = fan(2.2 + 0.1 * (s % 5), 0.012); return { noise: 0.004, truth: [], refl: f, fixed: f }; },
  fanWalk(s) { const f = fan(3.1, 0.012), w = S.walk(s); return { noise: 0.004, truth: w.truth, refl: [...f, ...w.refl], fixed: f }; },
};

function run(name, seed, secs) {
  const sc = S[name](seed), o = { directGain: 0.3, noise: sc.noise, seed: seed * 31 + 7 }, fixed = room(seed);
  const play = (refl, n, warm, sd, gate) => {
    const scene = new D.SimScene(Object.assign({}, o, { seed: sd, reflectors: [...fixed, ...refl] })), proc = new D.SonarProcessor({ noiseGate: gate }), out = [], q = D.mulberry32(seed + 3);
    for (let i = 0; i < n * proc.frameRate; i++) {
      const x = scene.read(2048);
      if (sc.burst && q() < 0.03) { const a = 0.05 + 0.3 * q(), at = Math.floor(q() * 1500); for (let j = at; j < 2048; j++) x[j] += a * Math.exp(-(j - at) / 300) * (q() * 2 - 1); }
      const f = proc.process(x); if (i / proc.frameRate >= warm) out.push(f);
    }
    return { frames: out, proc };
  };
  const main = play(sc.refl, secs || 20, 0, o.seed, 2.5), before = play(sc.refl, secs || 20, 0, o.seed, 0).frames.map((f) => f.target), info = { binRange: Array.from(main.proc.binRange), minRange: 0.3, maxRange: 5, frameRate: main.proc.frameRate };
  const calib = sc.fixed ? play(sc.fixed, 8, 2, o.seed + 1, 2.5).frames : null; // the same room, empty
  return { name, seed, info, frames: main.frames.map((f, i) => Object.assign(f, { before: before[i] })), truth: sc.truth, when: sc.when || (() => true), label: sc.label, calib };
}
const names = Object.keys(S);
// scenes for the motion classes: label(t) → class or null (transition, not scored)
Object.assign(S, {
  cWalk(s) { const w = S.walk(s), r = w.truth[0]; return Object.assign(w, { noise: 0.004, label: (t) => (Math.abs(r(t) - r(t - 1.2)) > 0.45 ? 'walking' : null) }); },
  cInplace(s) { const c = 1.2 + 0.25 * (s % 5), q = 0.7 + 0.1 * (s % 3), r = (t) => c + 0.05 * Math.sin(TAU * 0.31 * t + s), p = person(r, 0.03, s).map((x, i) => ({ range: (t) => x.range(t) + (0.04 + 0.05 * i) * Math.sin(TAU * q * t + i) * (0.55 + 0.45 * Math.sin(TAU * 0.13 * t + s)), gain: x.gain })); return { noise: 0.004, truth: [r], refl: p, label: () => 'inplace' }; },
  cStill(s) { const c = 1.0 + 0.2 * (s % 5), r = (t) => c, a = 0.003 + 0.001 * (s % 3); return { noise: 0.004, truth: [r], refl: [0, 0.08, 0.15].map((d, i) => ({ range: (t) => c + d + a * Math.sin(TAU * (0.2 + 0.02 * (s % 4)) * t), gain: 0.03 / Math.max(0.7, c) * [1, 0.5, 0.3][i] })), label: () => 'still' }; },
  cMachine(s) { return { noise: 0.004, truth: [() => 1.4 + 0.3 * (s % 5)], refl: fan(1.4 + 0.3 * (s % 5), 0.012 + 0.003 * (s % 3)), label: (t) => (t > 15 ? 'machine' : null) }; },
});
// First report from a real phone: held in the hand, and several people around it.
// A held phone moves against the whole room, so every distance changes together.
const held = (refl, k, s) => { const h = (t) => k * (0.010 * Math.sin(TAU * 0.45 * t + s) + 0.004 * Math.sin(TAU * 1.7 * t + 2 * s) + 0.0006 * Math.sin(TAU * 8.5 * t)); return refl.map((r, i) => ({ range: (t) => (typeof r.range === 'function' ? r.range(t) : r.range) + h(t) * (i % 2 ? 1 : 0.6), gain: r.gain })); };
const gesture = (c, s) => (t) => c + 0.05 * Math.sin(TAU * 0.33 * t + s) + 0.03 * Math.sin(TAU * 0.9 * t + 2 * s);
// A person plus the later echoes their movement stirs off the walls.
const stir = (r, g, s, level) => { const q = D.mulberry32(s * 13 + 5), c = r(0); return Array.from({ length: 14 }, () => { const d = 0.35 + 3.8 * q(), a = 0.4 + 1.2 * q(); return { range: (t) => c + d + a * (r(t) - c), gain: level * g * Math.exp(-d / 2.2) * (0.6 + 0.8 * q()) }; }); };
const group = (at, s, level, from = 0) => at.flatMap((c, i) => { const r = gesture(c, s + i * 1.7); return [...person(r, 0.03, s * 10 + i), ...stir(r, 0.03, s * 10 + i, level)]; }).map((p) => ({ range: p.range, gain: (t) => (t < from ? 0 : typeof p.gain === 'function' ? p.gain(t) : p.gain) }));
module.exports = { held, gesture, group, run, names, classes: ['cWalk', 'cInplace', 'cStill', 'cMachine'], person, fan, seg, S };
