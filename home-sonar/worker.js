/* worker.js — runs all DSP off the main thread. Nothing is sent anywhere. */
'use strict';
importScripts('dsp.js?v=251f017');
importScripts('lab.js?v=251f017');
const { SonarProcessor, BlockAssembler, SimScene } = self.SonarDSP;

let labOn = false; // SIGNAL mode asks for scope data only while it is on screen
let proc = null, asm = null, demo = null, procMs = 0, lastBlockStats = null;

function emit(block) {
  // mic level for diagnostics (clipping / AGC checks)
  let s = 0, pk = 0;
  for (let i = 0; i < block.length; i++) { const v = block[i]; s += v * v; const a = v < 0 ? -v : v; if (a > pk) pk = a; }
  lastBlockStats = { rmsDb: 10 * Math.log10(s / block.length + 1e-20), peak: pk };
  const t0 = performance.now();
  const f = proc.process(block);
  procMs = procMs ? 0.95 * procMs + 0.05 * (performance.now() - t0) : performance.now() - t0;
  const transfer = [f.mag.buffer, f.motion.buffer];
  if (f.breath && f.breath.wave) {
    f.breath = Object.assign({}, f.breath);
    f.breath.wave = f.breath.wave.slice();
    transfer.push(f.breath.wave.buffer);
  }
  let lab = null;
  if (labOn) {
    lab = self.SonarLab.analyze(block, f, proc);
    transfer.push(lab.raw.buffer, lab.filtered.buffer, lab.spectrum.buffer);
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

// Demo: someone walks back and forth for 20 s, then sits at 1.4 m
// breathing 14 bpm for 30 s, then leaves the room for 10 s. Repeats.
function startDemo(opts) {
  stopDemo();
  configure(opts);
  const cyc = 60;
  const walk = (t) => 1.9 + 1.0 * Math.sin((2 * Math.PI * t) / 10);
  const scene = new SimScene(Object.assign({}, opts, {
    directGain: 0.3, noise: 0.004, directDelay: 41.7, startOffset: 517, seed: 42,
    reflectors: [
      { range: 2.7, gain: 0.07 },  // wall
      { range: 0.7, gain: 0.05 },  // table edge
      { range: 3.6, gain: 0.04 },  // cupboard
      { range: (t) => { const u = t % cyc; return u < 20 ? walk(u) : 1.4 + 0.004 * Math.sin(2 * Math.PI * (14 / 60) * u); },
        gain: (t) => { const u = t % cyc; const r = u < 20 ? walk(u) : 1.4; return u > 50 ? 0 : 0.025 / Math.max(0.6, r); } },
    ],
  }));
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
    case 'resetBackground': if (proc) { const lr = proc.o.lockRange; proc.reset(); proc.o.lockRange = lr; } break;
    case 'lab': labOn = !!m.on; break;
    case 'demo': startDemo(m.opts); break;
    case 'stop': stopDemo(); proc = null; asm = null; break;
  }
};
