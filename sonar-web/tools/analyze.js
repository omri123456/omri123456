#!/usr/bin/env node
'use strict';
// Offline analysis of a recording made with "Record 10 s for analysis".
//   node tools/analyze.js recording.wav [recording.json] [--png out.png]
// Prints direct-path stats, per-second target and breathing, and the
// strongest static echoes; optionally writes a range–time motion image (PGM→PNG
// via ImageMagick if present, else .pgm).
const fs = require('fs');
const path = require('path');
const D = require('../dsp.js');

function readWav(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let p = 12, fmt = null, data = null;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4), len = b.readUInt32LE(p + 4);
    if (id === 'fmt ') fmt = { tag: b.readUInt16LE(p + 8), ch: b.readUInt16LE(p + 10), fs: b.readUInt32LE(p + 12), bits: b.readUInt16LE(p + 22) };
    if (id === 'data') data = b.subarray(p + 8, p + 8 + len);
    p += 8 + len + (len & 1);
  }
  if (!fmt || !data) throw new Error('missing fmt/data chunk');
  const n = data.length / (fmt.bits / 8) / fmt.ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * fmt.ch * (fmt.bits / 8);
    x[i] = fmt.tag === 3 ? data.readFloatLE(o) : fmt.bits === 16 ? data.readInt16LE(o) / 32768 : data.readInt32LE(o) / 2147483648;
  }
  return { fs: fmt.fs, x };
}

const args = process.argv.slice(2);
const wav = args.find((a) => a.endsWith('.wav'));
if (!wav) { console.error('usage: node tools/analyze.js rec.wav [rec.json] [--png out.png]'); process.exit(1); }
const jsonPath = args.find((a) => a.endsWith('.json')) || wav.replace(/\.wav$/, '.json');
const meta = fs.existsSync(jsonPath) ? JSON.parse(fs.readFileSync(jsonPath, 'utf8')) : {};
const pngIdx = args.indexOf('--png');
const { fs: sr, x } = readWav(wav);
const [f0, f1] = meta.band || [18000, 20000];
const N = meta.N || 2048;

const db = (v) => 20 * Math.log10(Math.abs(v) + 1e-12);
let pk = 0, ss = 0;
for (const v of x) { ss += v * v; pk = Math.max(pk, Math.abs(v)); }
console.log(`file ${path.basename(wav)}: ${(x.length / sr).toFixed(2)} s @ ${sr} Hz, band ${f0}-${f1}, N=${N}`);
console.log(`mic level: RMS ${db(Math.sqrt(ss / x.length)).toFixed(1)} dBFS, peak ${pk.toFixed(3)}${pk > 0.98 ? '  (CLIPPING)' : ''}`);
if (meta.appliedMicSettings) console.log('applied mic settings:', JSON.stringify(meta.appliedMicSettings));

// in-band vs out-of-band energy (is the chirp even arriving?)
{
  const M = 8192, P = new Float64Array(M / 2);
  for (let s = 0; s + M <= x.length; s += M) {
    const sp = D.powerSpectrum(x.subarray(s, s + M), M);
    for (let k = 0; k < M / 2; k++) P[k] += sp[k];
  }
  const band = (a, b) => { let e = 0; for (let k = Math.round(a / sr * M); k < Math.round(b / sr * M); k++) e += P[k]; return e; };
  const inb = band(f0, f1), ref = band(f0 - 3000, f0 - 1000) + band(Math.min(f1 + 1000, sr / 2 - 2000), Math.min(f1 + 3000, sr / 2 - 1));
  console.log(`chirp band power vs neighbouring bands: ${(10 * Math.log10(inb / (ref || 1e-30))).toFixed(1)} dB`);
}

const proc = new D.SonarProcessor({ fs: sr, N, f0, f1, chirpDur: (meta.chirpMs || 10) / 1000 });
const frames = [];
for (let s = 0; s + N <= x.length; s += N) frames.push(proc.process(x.subarray(s, s + N)));
const snr = frames.map((f) => f.snrDb), lags = new Set(frames.map((f) => f.lag0));
console.log(`frames ${frames.length}, direct-path SNR median ${D.median(snr).toFixed(1)} dB (min ${Math.min(...snr).toFixed(1)}), lag0 values ${[...lags].slice(0, 6).join(',')}, relocks ${proc.relocks}`);

// static echoes (average |profile|, after the first second)
const avg = new Float64Array(proc.nBins);
const late = frames.filter((f) => f.t > 1);
for (const f of late) for (let b = 0; b < proc.nBins; b++) avg[b] += f.mag[b] / late.length;
const peaks = [];
for (let b = Math.max(1, proc.minBin); b < proc.nBins - 1; b++) if (avg[b] > avg[b - 1] && avg[b] >= avg[b + 1]) peaks.push(b);
peaks.sort((a, b) => avg[b] - avg[a]);
console.log('strongest static echoes (rel. direct path):', peaks.slice(0, 6).map((b) => `${proc.binRange[b].toFixed(2)} m ${db(avg[b]).toFixed(0)} dB`).join(', '));

// motion energy per range zone
const zones = [[0.3, 0.6], [0.6, 1], [1, 2], [2, 3], [3, 5]];
const zoneE = zones.map(([a, b]) => {
  let e = 0, n = 0;
  for (const f of late) for (let k = 0; k < proc.nBins; k++) if (proc.binRange[k] >= a && proc.binRange[k] < b) { e += f.motion[k] ** 2; n++; }
  return db(Math.sqrt(e / (n || 1)));
});
console.log('motion level by zone:', zones.map(([a, b], i) => `${a}-${b} m ${zoneE[i].toFixed(0)} dB`).join(', '));

// per second
console.log('t(s)  target(m)  strength  breath');
const fr = proc.frameRate;
for (let s = 0; s < Math.floor(frames.length / fr); s++) {
  const fs_ = frames.slice(Math.round(s * fr), Math.round((s + 1) * fr));
  const tg = fs_.filter((f) => f.target);
  const br = fs_.map((f) => f.breath).filter(Boolean).pop();
  console.log(`${String(s).padStart(4)}  ${tg.length ? D.median(tg.map((f) => f.target.range)).toFixed(2).padStart(9) : '        —'}  ${tg.length ? D.median(tg.map((f) => f.target.strength)).toFixed(1).padStart(8) : '       —'}  ${br ? (br.rate != null ? br.rate.toFixed(1) + ' bpm' : '—') + ` @${br.range.toFixed(2)}m q${br.quality.toFixed(2)} snr${br.snrDb.toFixed(0)}` : ''}`);
}

if (pngIdx >= 0) {
  const out = args[pngIdx + 1] || wav.replace(/\.wav$/, '.png');
  const W = frames.length, H = proc.nBins, scale = 3;
  const vals = frames.map((f) => Array.from(f.motion, (v) => db(v)));
  const all = vals.flat().filter(Number.isFinite).sort((a, b) => a - b);
  const lo = all[Math.floor(all.length * 0.5)], hi = all[Math.floor(all.length * 0.999)];
  const rows = [];
  for (let y = H - 1; y >= 0; y--) for (let r = 0; r < scale; r++) {
    const row = Buffer.alloc(W);
    for (let t = 0; t < W; t++) row[t] = Math.max(0, Math.min(255, Math.round(((vals[t][y] - lo) / (hi - lo || 1)) * 255)));
    rows.push(row);
  }
  const pgm = out.replace(/\.png$/, '.pgm');
  fs.writeFileSync(pgm, Buffer.concat([Buffer.from(`P5 ${W} ${H * scale} 255\n`), ...rows]));
  try { require('child_process').execFileSync('convert', [pgm, '-resize', '300%x100%', out]); fs.unlinkSync(pgm); console.log('wrote', out); }
  catch (_) { console.log('wrote', pgm, '(install ImageMagick for PNG)'); }
}
