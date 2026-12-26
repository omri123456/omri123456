/*
 * room.js: what an empty room sounds like, and how it compares. Pure functions.
 *   profile  = static echo map + leftover motion per distance + noise + direct sound
 */
(function (root) {
  'use strict';
  const median = (a) => { const s = Array.from(a).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

  // Leftover motion of an empty room, per bin: 90th percentile over time, but only
  // where it clearly exceeds the noise (a fan, a curtain). Elsewhere it is 0, so a
  // calibration can never make the quiet parts of the room less sensitive.
  function motionFloor(frames, info) {
    const n = info.binRange.length, out = new Float32Array(n), from = info.binRange.findIndex((r) => r >= info.minRange);
    const p = new Float32Array(n);
    for (let b = 0; b < n; b++) { const v = frames.map((f) => f[b]).sort((x, y) => x - y); p[b] = v[Math.floor(v.length * 0.9)] || 0; }
    const med = median(p.subarray(from));
    for (let b = from; b < n; b++) if (p[b] > 2.2 * med) for (let j = Math.max(from, b - 6); j <= Math.min(n - 1, b + 6); j++) out[j] = Math.max(out[j], p[b]);
    return out;
  }

  // Static echo map in dB below the direct sound, smoothed over about one range
  // cell so a few millimetres of drift don't matter.
  function echoMap(frames) {
    const n = frames[0].length, out = new Float32Array(n), st = Math.max(1, Math.floor(frames.length / 60)), use = frames.filter((_, i) => i % st === 0);
    for (let b = 0; b < n; b++) { let e = 0, k = 0; for (let j = Math.max(0, b - 2); j <= Math.min(n - 1, b + 2); j++) { const m = median(use.map((f) => f[j])); e += m * m; k++; } out[b] = 10 * Math.log10(e / k + 1e-12); }
    return out;
  }

  // 0..1. Correlation of two echo maps where at least one has a real echo.
  function similarity(a, b, info, snrDb) {
    const lo = Math.max(-65, -(snrDb || 60) + 8), x = [], y = [];
    for (let i = 0; i < a.length; i++) { if (info.binRange[i] < 0.45 || info.binRange[i] > 4.6) continue; const u = Math.max(lo, a[i]), v = Math.max(lo, b[i]); if (u > lo || v > lo) { x.push(u); y.push(v); } }
    if (x.length < 12) return null; // nothing to compare
    const m = (q) => q.reduce((s, v) => s + v, 0) / q.length, mx = m(x), my = m(y); let sxy = 0, sx = 0, sy = 0;
    for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sx += (x[i] - mx) ** 2; sy += (y[i] - my) ** 2; }
    return Math.max(0, sxy / Math.sqrt(sx * sy + 1e-9));
  }
  const MATCH = 0.75; // below this the saved profile is not applied

  // Build a profile from frames of a calibration run.
  function buildProfile(frames, info, meta) {
    const floor = motionFloor(frames.map((f) => f.motion), info), echo = echoMap(frames.map((f) => f.mag)), zones = [];
    let z = null; for (let b = 0; b <= floor.length; b++) { if (b < floor.length && floor[b] > 0) { z = z || { from: info.binRange[b] }; z.to = info.binRange[b]; } else if (z) { zones.push(z); z = null; } }
    const snr = median(frames.map((f) => f.snrDb)), direct = median(frames.map((f) => f.directDb));
    return Object.assign({ v: 1, band: [info.f0, info.f1], bins: info.nBins, binSize: info.binRange[1] - info.binRange[0], echo: Array.from(echo, (v) => Math.round(v * 10) / 10), floor: Array.from(floor, (v) => +v.toPrecision(3)), zones, snrDb: snr, directDb: direct, noiseDb: direct - snr, bangs: frames.filter((f) => f.noisy).length }, meta);
  }
  const usable = (p, info) => !!(p && info && p.bins === info.nBins && p.band[0] === info.f0 && p.band[1] === info.f1);

  // Watches the live room: how it matches the saved profile, and how noisy it is.
  class RoomMonitor {
    constructor() { this.profile = null; this.reset(); }
    reset() { this.buf = []; this.match = null; this.bangs = []; this.noise = null; this.base = null; this.t = 0; }
    setProfile(p) { this.profile = p; this.match = null; this.on = false; }
    push(f, info) {
      this.t = f.t; if (f.noisy) this.bangs.push(f.t); while (this.bangs.length && f.t - this.bangs[0] > 30) this.bangs.shift();
      const n = f.directDb - f.snrDb; if (!f.noisy && isFinite(n)) { this.noise = this.noise == null ? n : this.noise + 0.03 * (n - this.noise); if (f.t > 3 && (this.base == null || this.noise < this.base)) this.base = this.noise; }
      if (f.signalOk && this.buf.push(f.mag) >= Math.round(2.5 * info.frameRate)) {
        this.echo = echoMap(this.buf); this.buf = [];
        this.match = usable(this.profile, info) ? similarity(this.echo, this.profile.echo, info, Math.min(f.snrDb, this.profile.snrDb)) : null;
        return true; // a fresh comparison is ready
      }
      return false;
    }
    // Once in use, the profile stays in use down to 65%, so it doesn't flip at the limit.
    get state() { this.on = this.match != null && this.match >= (this.on ? MATCH - 0.1 : MATCH); return { match: this.match, applied: this.on, bangsPerMin: this.t > 5 ? (this.bangs.length * 60) / Math.min(30, this.t) : 0, noiseRise: this.noise != null && this.base != null ? this.noise - this.base : 0 }; }
  }

  // What to do next, each with the number behind it.
  function recommend({ signal, room, profile, info, now, volume, device }) {
    const out = [], add = (id, text, why, action) => out.push({ id, text, why, action });
    if (signal && signal.snrDb != null) {
      if (signal.grade === 'none') add('signal', 'Run the signal test', `The chirp reaches the microphone at ${signal.snrDb.toFixed(0)} dB; it needs at least 15 dB.`, 'signal');
      else if (signal.grade === 'weak') add('signal', 'Run the signal test to find a better volume', `Signal is ${signal.snrDb.toFixed(0)} dB at ${volume}% volume; 55 dB or more is reliable.`, 'signal');
    }
    if (!profile) add('room', 'Calibrate this room', 'No room profile is in use, so a fan or a curtain can look like a person.', 'room');
    else if (info && !usable(profile, info)) add('room', 'Calibrate this room again', `“${profile.name}” was made on ${profile.band[0] / 1000}–${profile.band[1] / 1000} kHz and does not fit the current band.`, 'room');
    else if (room && room.match != null && room.match < MATCH) add('room', 'Calibrate this room again', `The room sounds ${Math.round(room.match * 100)}% like “${profile.name}”; ${MATCH * 100}% is needed to use it. The phone or the furniture probably moved.`, 'room');
    else if (now - profile.createdAt > 30 * 864e5) add('room', 'Refresh the room calibration', `“${profile.name}” is ${Math.round((now - profile.createdAt) / 864e5)} days old.`, 'room');
    if (!device) add('device', 'Check this phone', 'The best frequency band has not been measured on this phone yet.', 'device');
    return out;
  }

  const api = { median, motionFloor, echoMap, similarity, buildProfile, usable, RoomMonitor, recommend, MATCH };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarRoom = api;
})(typeof self !== 'undefined' ? self : this);
