/* worker.js — runs all DSP off the main thread. Nothing is sent anywhere. */
'use strict';
importScripts('dsp.js');
importScripts('lab.js');
importScripts('tracker.js');
const { SonarProcessor, BlockAssembler, SimScene } = self.SonarDSP;

let labOn = false; // SIGNAL mode asks for scope data only while it is on screen
let tracker = null, floor = null; // tracks, and the learned empty-room motion
let proc = null, asm = null, demo = null, procMs = 0, lastBlockStats = null;

function emit(block) {
  // mic level for diagnostics (clipping / AGC checks)
  let s = 0, pk = 0;
  for (let i = 0; i < block.length; i++) { const v = block[i]; s += v * v; const a = v < 0 ? -v : v; if (a > pk) pk = a; }
  lastBlockStats = { rmsDb: 10 * Math.log10(s / block.length + 1e-20), peak: pk };
  const t0 = performance.now();
  const f = proc.process(block);
  f.tracks = tracker.update(f);
  f.base = f.target; // the detector's own single target, kept for comparison
  f.target = f.tracks.find((k) => k.motion !== 'machine') || f.tracks[0] || null;
  procMs = procMs ? 0.95 * procMs + 0.05 * (performance.now() - t0) : performance.now() - t0;
  const transfer = [f.mag.buffer, f.motion.buffer, f.change.buffer];
  if (f.breath && f.breath.wave) {
    f.breath = Object.assign({}, f.breath);
    f.breath.wave = f.breath.wave.slice();
    transfer.push(f.breath.wave.buffer);
  }
  let lab = null;
  if (labOn) {
    lab = self.SonarLab.analyze(block, f, proc);
    transfer.push(lab.raw.buffer, lab.filtered.buffer, lab.spectrum.buffer, lab.flat.buffer);
  }
  postMessage({
    type: 'frame', frame: f, lab, endSample: asm.next,
    stats: {
      droppedSamples: asm.droppedSamples, gaps: asm.gaps, relocks: proc.relocks,
      procMs, micRmsDb: lastBlockStats.rmsDb, micPeak: lastBlockStats.peak,
    },
  }, transfer);
}

function configure(opts) {
  proc = new SonarProcessor(opts);
  tracker = new self.SonarTracker.Tracker({ binRange: proc.binRange, minRange: proc.o.minRange, maxRange: proc.o.maxRange, frameRate: proc.frameRate });
  if (floor && floor.length === proc.nBins) tracker.setFloor(floor);
  asm = new BlockAssembler(proc.o.N, emit, () => proc.notifyDiscontinuity());
  postMessage({
    type: 'init',
    info: {
      fs: proc.o.fs, N: proc.o.N, f0: proc.o.f0, f1: proc.o.f1,
      nBins: proc.nBins, binRange: Array.from(proc.binRange), frameRate: proc.frameRate,
      rangeResolution: proc.rangeResolution, maxRange: proc.o.maxRange, minRange: proc.o.minRange,
      lagStep: 343 / (2 * proc.o.fs),
    },
  });
}

// Demo. "tour": someone walks back and forth for 20 s, then sits at 1.4 m
// breathing 14 bpm for 30 s, then leaves the room for 10 s. Repeats. The other
// scenes give each guided scan something fitting to measure. All of it is synthetic
// sound that runs through the same detector as the microphone would.
let sceneName = 'tour', sceneT0 = null, demoGain = 0.0225;
const ease = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const SCENES = { // t → [distance or null, breathing only?]
  tour: (t) => { const u = t % 60; return u < 20 ? [1.9 + Math.sin((2 * Math.PI * t) / 10)] : u < 50 ? [1.4, true] : [null]; },
  empty: () => [null],
  at1: (t) => [1.0 + 0.04 * Math.sin(t * 2.1) + 0.02 * Math.sin(t * 5.3)],
  at2: (t) => [2.0 + 0.04 * Math.sin(t * 2.1) + 0.02 * Math.sin(t * 5.3)],
  walk: (t) => [1.0 + 1.9 * (ease((t - 5) / 7) - ease((t - 14) / 7)) + 0.03 * Math.sin(t * 2.1)],
  breathe: () => [1.1, true],
};
function startDemo(opts) {
  stopDemo();
  configure(opts);
  let now = 0;
  const who = () => { if (sceneT0 == null) sceneT0 = now; return SCENES[sceneName](now - sceneT0); };
  const body = (d, g) => ({
    range: (t) => { now = t; const [r, calm] = who(); return r == null ? 1 : r + d + (calm ? 0.004 * Math.sin(2 * Math.PI * (14 / 60) * t) : d * 0.6 * Math.sin(t * 5.6 + d * 40)); },
    gain: (t) => { const [r] = who(); return r == null ? 0 : (g * level()) / Math.max(0.6, r); },
  });
  const level = () => Math.min(1.6, Math.sqrt(demoGain / 0.0225)); // louder speaker, louder echoes
  const fixed = (r, g) => ({ range: r, gain: () => g * level() });
  const scene = new SimScene(Object.assign({}, opts, {
    directGain: 0.3, noise: 0.004, directDelay: 41.7, startOffset: 517, seed: 42,
    reflectors: [fixed(2.7, 0.07), fixed(0.7, 0.05), fixed(3.6, 0.04), body(0, 0.025), body(0.08, 0.012)], // wall, table edge, cupboard, person
  }));
  scene.o.directGainFn = level;
  let produced = 0;
  const t0 = performance.now();
  demo = setInterval(() => {
    const want = Math.floor(((performance.now() - t0) / 1000) * opts.fs);
    let guard = 0;
    while (produced + 1024 <= want && guard++ < 64) {
      asm.push(scene.read(1024), produced);
      produced += 1024;
    }
  }, 25);
}
function stopDemo() { if (demo) { clearInterval(demo); demo = null; } }

onmessage = (e) => {
  const m = e.data;
  switch (m.type) {
    case 'config': stopDemo(); configure(m.opts); break;
    case 'audio': if (asm) asm.push(m.data, m.start); break;
    case 'lock': if (proc) proc.setLockRange(m.range); break;
    case 'resetBackground': if (proc) { const lr = proc.o.lockRange; proc.reset(); proc.o.lockRange = lr; tracker.reset(); } break;
    case 'floor': floor = m.floor; if (tracker) tracker.setFloor(floor && floor.length === proc.nBins ? floor : null); break;
    case 'scene': sceneName = m.name; sceneT0 = null; break;
    case 'gain': demoGain = m.gain; break;
    case 'lab': labOn = !!m.on; break;
    case 'demo': startDemo(m.opts); break;
    case 'stop': stopDemo(); proc = null; asm = null; break;
  }
};
