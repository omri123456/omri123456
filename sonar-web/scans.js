/*
 * scans.js: the guided scans. Each one is a list of timed steps and a function
 * that turns the collected frames into a result. No drawing, no audio: `io` asks
 * the engine for things, so the same code runs in tests, in the demo and for real.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, Room = node ? require('./room.js') : root.SonarRoom, Dev = node ? require('./device.js') : root.SonarDevice;
  const med = Room.median, m = (v) => v.toFixed(2) + ' m', pc = (v) => Math.round(v * 100) + '%';
  const has = (f) => !!f.target && !f.target.held, share = (a, f) => (a.length ? a.filter(f).length / a.length : 0);
  // steps: { id, title, text, secs, art, prep? (nothing collected), scene (demo), do?(io) }
  const TASKS = {
    distance: {
      name: 'Distance test', goal: 'See how close the reading is to a tape measure.', need: 'A tape measure and about 2 m of free floor', mins: 1,
      inputs: [{ id: 'a', label: 'First spot', value: 1, min: 0.5, max: 4, step: 0.1, unit: 'm' }, { id: 'b', label: 'Second spot', value: 2, min: 0.5, max: 4, step: 0.1, unit: 'm' }],
      steps: (v) => ['a', 'b'].flatMap((k, i) => [{ id: 'go' + k, prep: true, secs: 8, art: 'walk', at: v[k], scene: 'at' + (i + 1), title: `Go to ${m(v[k])}`, text: 'Measure from the bottom edge of the phone to your chest. Face the phone.' }, { id: k, secs: 7, art: 'sway', at: v[k], title: 'Sway a little on the spot', text: 'Small movements only. Keep your feet where they are.' }]),
      result(c, v) {
        const P = ['a', 'b'].map((k) => { const r = c[k].filter(has).map((f) => f.target.range); return { true: v[k], n: share(c[k], has), got: r.length > 20 ? med(r) : null, spread: r.length > 20 ? med(r.map((x) => Math.abs(x - med(r)))) : null }; });
        const E = P.filter((p) => p.got != null).map((p) => p.got - p.true), all = E.length === 2, mx = E.length ? Math.max(...E.map(Math.abs)) : null, ok = all && mx <= 0.15;
        return { ok, data: { points: P, maxErr: mx }, title: !E.length ? 'You weren’t detected' : ok ? `Accurate to ${Math.round(mx * 100)} cm` : !all ? 'One spot wasn’t detected' : `Off by up to ${Math.round(mx * 100)} cm`, text: !all ? 'Run the signal test, then try closer to the phone.' : ok ? 'The distance reading is trustworthy here.' : Math.abs(E[0] - E[1]) < 0.08 ? 'Both spots are off by the same amount, so the tape probably started from another point.' : 'A wall or furniture echo may be stronger than yours. Turn the phone and try again.',
          rows: P.flatMap((p) => [[`Tape ${m(p.true)}`, p.got == null ? 'not detected' : `${m(p.got)} (${p.got >= p.true ? '+' : '−'}${Math.round(Math.abs(p.got - p.true) * 100)} cm)`]]).concat([['Seen', P.map((p) => pc(p.n)).join(' and ') + ' of the time']]) };
      },
    },
    motion: {
      name: 'Motion test', goal: 'Check that the figure follows you out and back.', need: 'About 3 m of free floor in front of the phone', mins: 1,
      steps: () => [{ id: 'go', prep: true, secs: 6, art: 'walk', at: 1, scene: 'walk', title: 'Stand about 1 m away', text: 'Face the phone.' }, { id: 'out', secs: 8, art: 'away', title: 'Walk slowly away', text: 'About 2 steps every 3 seconds, straight back.' }, { id: 'back', secs: 8, art: 'closer', title: 'Now walk back', text: 'Same pace, straight toward the phone.' }],
      result(c) {
        const all = [...c.out, ...c.back], seen = share(all, has), R = (a) => a.filter(has).map((f) => f.target.range), o = R(c.out), b = R(c.back), k = 10;
        const d = (a) => (a.length > 40 ? med(a.slice(-k)) - med(a.slice(0, k)) : 0), out = d(o), back = d(b), r = [...o, ...b], span = r.length ? Math.max(...r) - Math.min(...r) : 0, walk = share(all.filter(has), (f) => f.target.motion === 'walking');
        const ok = seen > 0.7 && out > 0.4 && back < -0.4;
        return { ok, data: { seen, out, back, span, walk }, title: ok ? 'It followed you' : seen < 0.7 ? `You were lost ${pc(1 - seen)} of the time` : 'It saw you, but not the direction', text: ok ? 'Going away and coming back were both measured.' : seen < 0.7 ? 'Raise the volume with the signal test, or stay within 3 m.' : 'Walk straight toward and away from the phone, not across the room.', rows: [['Followed', pc(seen) + ' of the walk'], ['Going away', (out >= 0 ? '+' : '−') + m(Math.abs(out))], ['Coming back', (back >= 0 ? '+' : '−') + m(Math.abs(back))], ['Classed as walking', pc(walk)]] };
      },
    },
    room: {
      name: 'Room calibration', goal: 'Learn how the empty room sounds, so fans and curtains aren’t mistaken for people.', need: 'An empty room: people and pets out for 15 seconds', mins: 1,
      inputs: [{ id: 'name', label: 'Room name', value: 'My room', type: 'text' }],
      steps: () => [{ id: 'go', prep: true, secs: 10, art: 'leave', scene: 'empty', title: 'Leave the room', text: 'Put the phone where it will stay. Leave fans and air conditioning as they usually are.', do: (io) => io.floor(null) }, { id: 'rest', secs: 12, art: 'listen', title: 'Listening to the room', text: 'Stay out until this finishes.' }],
      result(c, v, info) {
        const a = c.rest, T = a.filter(has).map((f) => f.target), roam = T.length > 20 ? Math.max(...T.map((t) => t.range)) - Math.min(...T.map((t) => t.range)) : 0, walked = T.filter((t) => t.motion === 'walking').length;
        const snr = a.length ? med(a.map((f) => f.snrDb)) : 0, bad = snr < 15 ? 'The chirp isn’t reaching the microphone. Run the signal test first.' : walked > 6 || roam > 0.8 ? 'Something moved around during the calibration. Make sure nobody is in the room.' : null;
        if (bad || a.length < 100) return { ok: false, data: { snr, roam }, title: 'Not saved', text: bad || 'Too little sound was recorded.', rows: [['Signal', snr.toFixed(0) + ' dB'], ['Movement seen', roam ? 'over ' + m(roam) : 'none']] };
        const p = Room.buildProfile(a, info, { name: String(v.name || 'My room').slice(0, 40) }), z = p.zones;
        return { ok: true, data: { snr, zones: z.length }, profile: p, title: `“${p.name}” is learned`, text: z.length ? `Something keeps moving at ${z.map((q) => m((q.from + q.to) / 2)).join(' and ')}, like a fan. Weaker movement there will be ignored. If that was a person, calibrate again.` : 'The room was quiet. Nothing needs to be ignored.', rows: [['Signal', snr.toFixed(0) + ' dB'], ['Constant movement', z.length ? z.length + (z.length > 1 ? ' places' : ' place') : 'none'], ['Bangs skipped', String(p.bangs)]] };
      },
    },
    signal: {
      name: 'Signal quality test', goal: 'Find the lowest volume that works in this room.', need: 'Pets out of the room: the chirp gets louder', mins: 1, levels: [10, 20, 30, 45, 60],
      steps() { return this.levels.map((v, i) => ({ id: 'v' + v, secs: 3, art: 'levels', at: i / 4, scene: 'empty', title: `Volume ${v}%`, text: 'Keep the phone still and its bottom edge uncovered.', do: (io) => io.volume(v) })); },
      after: (io) => io.volume(null),
      result(c) {
        const L = this.levels.map((v) => { const a = c['v' + v].slice(-40); return { v, gain: (v / 100) ** 2, snrDb: med(a.map((f) => f.snrDb)), directDb: med(a.map((f) => f.directDb)), peak: Math.max(0, ...a.map((f) => f.peak || 0)) }; }).filter((p) => isFinite(p.snrDb)), good = L.find((p) => p.snrDb >= 55 && p.peak < 0.98), best = L.filter((p) => p.peak < 0.98).sort((a, b) => b.snrDb - a.snrDb)[0], law = Dev.gainLaw(L), use = good || (best && best.snrDb >= 15 ? best : null);
        return { ok: !!good, data: { levels: L, slope: law.slope, volume: use ? use.v : null }, apply: use ? { volume: use.v, label: `Use ${use.v}% volume` } : null, title: good ? `${good.v}% volume is enough` : use ? `Best found: ${use.snrDb.toFixed(0)} dB at ${use.v}%` : 'The chirp isn’t getting through', text: good ? 'Louder won’t help much and is more noticeable to pets.' : use ? 'That is below the 55 dB that works reliably. Move the phone closer to where people are, or try another band with the phone check.' : 'Check that the speaker isn’t covered and that no headphones are connected.', rows: L.map((p) => [`${p.v}%`, `${p.snrDb.toFixed(0)} dB${p.peak >= 0.98 ? ', clipping' : ''}`]).concat([['Gain behaviour', law.text]]) };
      },
    },
    breathing: {
      name: 'Breathing experiment', goal: 'Compare the measured rhythm with your own count.', need: 'A chair about 1 m away. Not a medical test', mins: 1.5,
      steps: () => [{ id: 'go', prep: true, secs: 10, art: 'sit', scene: 'breathe', title: 'Sit facing the phone', text: 'About 1 m away, chest toward the phone. Rest your arms.' }, { id: 'settle', secs: 14, art: 'breathe', title: 'Settle', text: 'Breathe normally and stay still.' }, { id: 'rest', secs: 30, art: 'breathe', title: 'Count your breaths', text: 'In and out is one. Count until the timer ends.' }],
      ask: { id: 'count', label: 'How many breaths did you count in 30 seconds?', value: 7, min: 2, max: 20, step: 1, demo: 7 },
      result(c, v) {
        const a = c.rest.filter((f) => f.breath), g = a.filter((f) => f.breath.rate != null), seen = share(a, (f) => f.breath.rate != null), rate = g.length >= 8 ? med(g.map((f) => f.breath.rate)) : null, own = v.count ? v.count * 2 : null, diff = rate != null && own ? rate - own : null, ok = diff != null && Math.abs(diff) <= 2.5;
        return { ok, data: { rate, own, diff, seen, quality: g.length ? med(g.map((f) => f.breath.quality)) : null }, title: rate == null ? 'No reliable rhythm found' : ok ? 'The rhythm matches your count' : `${Math.abs(diff).toFixed(0)} per minute apart`, text: rate == null ? 'Sit closer, keep still, and turn off fans. Loose clothes also hide the movement.' : ok ? 'The repeating movement it found is very likely your breathing.' : 'It may have locked onto something else that sways, or the count slipped.', rows: [['Measured estimate', rate == null ? 'none' : rate.toFixed(1) + ' per min'], ['Your count', own ? own + ' per min' : 'not given'], ['Rhythm present', pc(seen) + ' of the time']] };
      },
    },
    device: {
      name: 'Phone check', goal: 'Measure what this phone’s speaker and microphone can really do.', need: 'A quiet room. You will hear a faint hiss or chirping for 4 seconds', mins: 0.5,
      steps: () => [{ id: 'quiet', secs: 4, art: 'listen', scene: 'empty', title: 'Listening to the silence', text: 'The speaker is off for this step.', do: (io) => { io.probe(true); io.volume(0); } }, { id: 'sweep', secs: 5, art: 'levels', at: 0.5, title: 'Playing 15–22 kHz', text: 'Keep the phone still.', do: (io) => io.volume(30) }],
      after: (io) => { io.volume(null); io.probe(false); }, lab: true,
      result(c, v, info, facts) {
        const S = (a) => a.filter((f) => f.spectrum).slice(15).map((f) => f.spectrum), on = S(c.sweep), off = S(c.quiet); if (on.length < 20 || off.length < 20) return { ok: false, data: {}, title: 'The check didn’t finish', text: 'Too little sound was recorded.', rows: [] };
        const resp = Dev.response(on, off, info.fs, 15000, Math.min(22000, info.fs / 2 - 500)), best = Dev.bestBand(resp), ok = best && best.score > 6, k = (b) => `${b[0] / 1000}–${b[1] / 1000} kHz`;
        return { ok: !!ok, data: { response: resp.map((r) => ({ f: r.f, snr: Math.round(r.snr * 10) / 10 })), best: ok ? best.band : null, facts }, apply: ok ? { band: best.band, label: `Use ${k(best.band)}` } : null, chart: 'response', title: ok ? `Best band: ${k(best.band)}` : 'No band stands out from the noise', text: ok ? 'Chosen where the speaker and microphone together are strongest. They can’t be measured separately from a web page.' : 'Raise the phone’s volume buttons and try again.', rows: (best ? best.all : []).map((b) => [k(b.band), b.score.toFixed(0) + ' dB over noise']).concat(facts || []) };
      },
    },
  };

  // Runs one task. feed() every frame, tick() a few times a second.
  class ScanRun {
    constructor(id, values, io, now) { this.id = id; this.task = TASKS[id]; this.v = values; this.io = io; this.steps = this.task.steps(values); this.total = this.steps.reduce((s, x) => s + x.secs, 0); this.c = Object.fromEntries(this.steps.map((s) => [s.id, []])); this.i = -1; this.done = false; this.next(now); }
    get step() { return this.steps[this.i]; }
    next(now) { this.i++; this.t0 = now; if (this.i >= this.steps.length) { this.finish(); return; } const s = this.step; if (s.scene) this.io.scene(s.scene); if (s.do) s.do(this.io); }
    finish() { if (!this.done) { this.done = true; if (this.task.after) this.task.after(this.io); this.io.scene('tour'); } }
    feed(f) { if (!this.done && !this.step.prep) this.c[this.step.id].push(f); }
    tick(now) { if (!this.done && now - this.t0 >= this.step.secs * 1000) this.next(now); return !this.done; }
    progress(now) { if (this.done) return { all: 1, step: 1, left: 0 }; const e = Math.min(this.step.secs, (now - this.t0) / 1000), b = this.steps.slice(0, this.i).reduce((s, x) => s + x.secs, 0); return { all: (b + e) / this.total, step: e / this.step.secs, left: Math.ceil(this.step.secs - e) }; }
    result(info, facts) { return Object.assign({ task: this.id }, this.task.result(this.c, this.v, info, facts)); }
  }
  const api = { TASKS, ScanRun };
  if (node) module.exports = api; else root.SonarScans = api;
})(typeof self !== 'undefined' ? self : this);
