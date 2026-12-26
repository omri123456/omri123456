/*
 * session.js: what a session leaves behind, and what many sessions add up to.
 * Pure functions. Simulated sessions never count toward totals or achievements.
 */
(function (root) {
  'use strict';
  const med = (a) => { const s = a.filter((v) => v === v && v != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const r2 = (v) => (v == null || v !== v ? null : Math.round(v * 100) / 100);

  class SessionRecorder {
    constructor(max) { this.max = max || 900; this.s = null; }
    begin(meta) { this.s = Object.assign({ v: 1, series: { t: [], range: [], snr: [], activity: [], breath: [] }, locked: 0, frames: 0, path: 0 }, meta); this.step = 0.5; this.next = 0; this.prev = null; this.lockT = null; }
    frame(m) { // model state
      const s = this.s; if (!s) return; s.frames++; s.duration = m.t;
      const T = m.status === 'locked' && m.target; if (T) { s.locked++; if (this.prev != null && T.motion === 'walking') s.path += Math.min(0.15, Math.abs(T.range - this.prev)); this.prev = T.range; if (!T.held && m.t - this.lockT > 0.5) { s.lo = Math.min(s.lo == null ? 99 : s.lo, T.range); s.hi = Math.max(s.hi || 0, T.range); } if (this.lockT == null) this.lockT = m.t; } else { this.prev = null; this.lockT = null; }
      if (m.t < this.next) return; this.next = m.t + this.step; const q = s.series;
      q.t.push(r2(m.t)); q.range.push(T ? r2(T.range) : null); q.snr.push(r2(m.signal.snrDb)); q.activity.push(r2(m.activity)); q.breath.push(m.breath ? r2(m.breath.rate) : null);
      if (q.t.length > this.max) { for (const k in q) q[k] = q[k].filter((_, i) => i % 2 === 0); this.step *= 2; } // long sessions get coarser, never bigger
    }
    end(extra) {
      const s = this.s; this.s = null; if (!s || !(s.duration >= 5)) return null;
      const q = s.series, br = q.breath.filter((v) => v != null);
      s.sum = { snr: med(q.snr), nearest: r2(s.lo), farthest: r2(s.hi), present: s.frames ? s.locked / s.frames : 0, breath: br.length * this.step >= 5 ? med(br) : null, breathSecs: br.length * this.step, path: r2(s.path) };
      return Object.assign(s, extra);
    }
  }

  const ROWS = [
    ['Duration', (s) => s.duration, (v) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`], ['Median signal', (s) => s.sum.snr, (v) => v.toFixed(0) + ' dB'],
    ['Time with a target', (s) => s.sum.present, (v) => Math.round(v * 100) + '%'], ['Detections', (s) => s.events.length, (v) => String(v)],
    ['Nearest', (s) => s.sum.nearest, (v) => v.toFixed(2) + ' m'], ['Farthest', (s) => s.sum.farthest, (v) => v.toFixed(2) + ' m'], ['Breathing estimate', (s) => s.sum.breath, (v) => v.toFixed(1) + ' per min'],
  ];
  const rows = (s) => ROWS.map(([k, g, f]) => [k, g(s) == null ? 'Not measured' : f(g(s))]);
  // Side by side. A difference is only given when both sides have a value.
  const compare = (a, b) => ROWS.map(([k, g, f]) => { const x = g(a), y = g(b), d = x == null || y == null ? null : y - x; return { name: k, a: x == null ? '—' : f(x), b: y == null ? '—' : f(y), delta: d == null ? '' : Math.abs(d) < 1e-3 ? 'same' : (d > 0 ? '+' : '−') + f(Math.abs(d)) }; });

  const real = (a) => a.filter((x) => x.source === 'live');
  function analytics(sessions) {
    const L = real(sessions), days = new Map(); let secs = 0;
    for (const s of L) { secs += s.duration; const d = new Date(s.startedAt); d.setHours(0, 0, 0, 0); days.set(+d, (days.get(+d) || 0) + s.duration); }
    return { count: L.length, secs, snr: med(L.map((s) => s.sum.snr)), breath: med(L.map((s) => s.sum.breath)), breathN: L.filter((s) => s.sum.breath != null).length, path: L.reduce((a, s) => a + (s.sum.path || 0), 0), days };
  }
  // Each one is earned by a measurement on this phone, never by a demo.
  const GOALS = [
    ['first', 'First echo', 'Finish a session', (d) => [d.s.length, 1]], ['room', 'Room learned', 'Calibrate a room', (d) => [d.rooms.length, 1]],
    ['device', 'Knows its phone', 'Finish the phone check', (d) => [d.ok('device'), 1]], ['ruler', 'Sharp ruler', 'Distance test within 10 cm', (d) => [d.r.filter((x) => x.task === 'distance' && x.ok && x.data.maxErr <= 0.1).length, 1]],
    ['rhythm', 'In rhythm', 'Breathing within 1 per minute of your count', (d) => [d.r.filter((x) => x.task === 'breathing' && x.ok && x.data.diff != null && Math.abs(x.data.diff) <= 1).length, 1]],
    ['clear', 'Crystal clear', 'A session at 60 dB or more', (d) => [d.s.filter((x) => x.sum.snr >= 60).length, 1]], ['long', 'Night watch', 'Sense for 10 minutes in one go', (d) => [Math.floor(Math.max(0, ...d.s.map((x) => x.duration)) / 60), 10]],
    ['ten', 'Regular', 'Finish 10 sessions', (d) => [d.s.length, 10]],
  ];
  function achievements(sessions, rooms, results) {
    const d = { s: real(sessions), rooms: real(rooms), r: real(results) }; d.ok = (t) => d.r.filter((x) => x.task === t && x.ok).length;
    return GOALS.map(([id, name, how, f]) => { const [v, of] = f(d); return { id, name, how, value: Math.min(v, of), of, done: v >= of }; });
  }
  function toCsv(s) {
    const q = s.series, L = [`# home-sonar session, source=${s.source === 'live' ? 'measured' : 'SIMULATED'}, started=${new Date(s.startedAt).toISOString()}, band=${s.band.join('-')}Hz`, 't_s,target_m,signal_db,motion_db,breathing_per_min_estimate'];
    for (let i = 0; i < q.t.length; i++) L.push([q.t[i], q.range[i], q.snr[i], q.activity[i], q.breath[i]].map((v) => (v == null ? '' : v)).join(','));
    return L.join('\n') + '\n';
  }
  const api = { SessionRecorder, rows, compare, analytics, achievements, toCsv, med };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarSession = api;
})(typeof self !== 'undefined' ? self : this);
