/* format.js: the same words and tones for a state in every mode. */
(function () {
  'use strict';
  const m = (v) => v.toFixed(2) + ' m';
  const HEAD = { closer: 'Moving closer', away: 'Moving away' };
  const Fmt = {
    m,
    // A target right at the phone is closer than the sonar can measure: say so, never a number.
    dist: (T) => (T.near ? 'Under 0.4 m' : m(T.range)),
    // tone: 'info' | 'good' | 'warn' | 'bad' | 'off'
    status(s) {
      const T = s.target;
      switch (s.status) {
        case 'idle': return ['Ready', 'Tap Start sensing to begin', 'off'];
        case 'starting': return ['Starting', 'Waiting for the microphone', 'info'];
        case 'acquiring': return ['Acquiring signal', 'Learning the room', 'info'];
        case 'scanning': return ['Scanning', 'No one detected', 'info'];
        case 'detecting': return ['Contact', 'Confirming target', 'warn'];
        case 'phone': return ['Phone is moving', 'Put it down to measure', 'warn'];
        case 'locked': if (T.motion === 'machine') return ['Steady motion', 'May be a fan or a machine', 'warn', T]; return ['Target locked', Fmt.motion(s), 'good', T];
        case 'lost': return ['Signal lost', s.last ? `Last seen ${s.last.near ? 'right by the phone' : 'at ' + m(s.last.range)}` : 'Target gone', 'bad'];
        case 'nosignal': return ['No sonar signal', 'Uncover the bottom speaker or raise the volume', 'bad'];
        case 'stalled': return ['Microphone stalled', 'No audio is arriving. Stop, then start again', 'bad'];
      }
      return ['', '', 'off'];
    },
    motion(s) {
      const T = s.target;
      if (!T) return '—';
      if (T.state === 'breathing') return `Still, breathing ${s.breath ? s.breath.rate.toFixed(0) : '—'}/min`;
      if (T.motion === 'machine') return 'Constant motion in one place';
      if (T.near) return 'Too close to measure';
      if (s.movers > 1) return `Movement at ${s.movers} distances`;
      if (T.state === 'still') return 'Nearly still';
      if (!T.heading && T.motion === 'inplace') return 'Moving on the spot';
      return T.heading ? `${HEAD[T.heading]} · ${Math.abs(T.speed).toFixed(1)} m/s` : 'Moving';
    },
    signal(s) {
      const g = s.signal.grade;
      if (s.signal.snrDb == null) return ['—', 'Not measuring', 'off'];
      return [s.signal.snrDb.toFixed(0) + ' dB', g === 'none' ? 'No sonar signal' : g === 'weak' ? 'Weak' : 'Good', g === 'none' ? 'bad' : g === 'weak' ? 'warn' : 'good'];
    },
    conf(s) {
      const T = s.target; if (!T) return ['—', 'No target', 'off'];
      return [Math.round(T.conf * 100) + '%', T.conf > 0.66 ? 'High' : T.conf > 0.4 ? 'Medium' : 'Low', T.conf > 0.66 ? 'good' : T.conf > 0.4 ? 'warn' : 'bad'];
    },
    breath(s) {
      if (s.breath) return [s.breath.rate.toFixed(1), `per min at ${m(s.breath.range)}`, 'good'];
      if (s.run === 'idle') return ['—', 'Not measuring', 'off'];
      return ['—', s.t < 12 ? 'Needs 12 s' : 'Not detected', 'off'];
    },
    clock(t) { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), mm = Math.floor(t / 60) % 60, ss = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`; },
  };
  // Write only what changed, so idle frames cost no layout.
  Fmt.set = (el, v) => { if (el.__v !== v) { el.__v = v; el.textContent = v; } };
  Fmt.tone = (el, t) => { if (el.dataset.tone !== t) el.dataset.tone = t; };
  Fmt.stat = (el, [v, sub, tone]) => { Fmt.set(el.querySelector('b'), v); Fmt.set(el.querySelector('small'), sub); Fmt.tone(el, tone); };
  window.Fmt = Fmt;
})();
