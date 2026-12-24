// node extract.js <esc-50 dir> <out dir> <fold 1-5> : ESC-50 clips -> feature rows for train.py
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const H = require('./horn-core.js');
const [, , esc, out, fold] = process.argv;
const rows = fs.readFileSync(path.join(esc, 'meta/esc50.csv'), 'utf8').trim().split('\n').slice(1).map(l => l.split(','));
const feats = [], meta = [];
rows.forEach((r, c) => {
  if (r[1] !== fold) return;
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(esc, 'audio', r[0]), '-ac', '1', '-ar', '16000', '-f', 'f32le', '-']);
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  for (const w of H.analyse(x, null, r[3] === 'car_horn' ? 1 : 4)) {
    if (w.db < -60) continue; // padding silence
    feats.push(Buffer.from(w.f.buffer)); meta.push([c, r[1], r[3], w.t.toFixed(3), w.db.toFixed(1)].join(','));
  }
});
fs.writeFileSync(path.join(out, `feats${fold}.f32`), Buffer.concat(feats));
fs.writeFileSync(path.join(out, `meta${fold}.csv`), meta.join('\n'));
console.log(meta.length, 'windows');
