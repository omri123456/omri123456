// node test-direction.js <esc-50 dir> : direction error on simulated microphones, real horn clips
const fs = require('fs'), { execFileSync } = require('child_process'), H = require('./horn-core.js');
const esc = process.argv[2], sr = 16000, mics = [[-0.9, 2.2], [0.9, 2.2], [-0.9, -2.2], [0.9, -2.2]];
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const src = fs.readFileSync(esc + '/meta/esc50.csv', 'utf8').split('\n').filter(l => l.includes(',car_horn,')).map(l => {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', `${esc}/audio/${l.split(',')[0]}`, '-ac', '1', '-ar', sr, '-f', 'f32le', '-']);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
});
const run = (name, list, snr, echo, n) => {
  const err = [];
  for (let i = 0; i < n; i++) {
    const s = list[i % list.length]; let from = 0, top = -1;
    for (let k = 0; k + 12288 < s.length; k += 2048) { let e = 0; for (let j = 4096; j < 12288; j += 3) e += s[k + j] ** 2; if (e > top) { top = e; from = k; } }
    const deg = rnd() * 360, dist = 5 + rnd() * 20;
    const r = H.direction(H.simulate(s, mics, sr, { deg, dist, snr, echo, from, rnd }), mics, sr);
    err.push(Math.abs((r.deg - deg + 540) % 360 - 180));
  }
  err.sort((a, b) => a - b);
  console.log(name, `snr ${snr} echo ${echo}: median ${err[n >> 1].toFixed(1)} deg, within 22.5 deg: ${(100 * err.filter(e => e <= 22.5).length / n).toFixed(0)}%`);
};
for (const [snr, echo] of [[20, 0], [10, 0.4], [0, 0.4], [-5, 0.4], [10, 0.8]]) run('real', src, snr, echo, 80);
run('synth', [H.synth(sr, 2)], 10, 0.4, 60);
