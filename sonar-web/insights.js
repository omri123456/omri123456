/*
 * insights.js: rules that turn measurements into sentences, on the phone. There
 * is no language model and no network. Every insight carries the numbers it rests
 * on, a confidence score, and whether it is measured or an estimate.
 */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), m = (v) => v.toFixed(2) + ' m', at = (T) => (T.near ? 'under 0.4 m' : m(T.range)), db = (v) => v.toFixed(0) + ' dB', pc = (v) => Math.round(v * 100) + '%';
  // basis: 'measured' = read directly from the signal; 'estimate' = an interpretation that can be wrong
  class InsightEngine {
    constructor() { this.reset(); }
    reset() { this.active = new Map(); this.log = []; this.snr = []; this.r = []; this.lastLock = null; }

    // s: model state · room: RoomMonitor.state · phone: { moving, movedAt }
    update(s, room, phone) {
      const t = s.t, T = s.target, sig = s.signal, on = [];
      if (s.run === 'idle' || s.status === 'starting') return this.commit([], t);
      if (sig.snrDb != null) { this.snr.push([t, sig.snrDb]); while (this.snr.length && t - this.snr[0][0] > 20) this.snr.shift(); }
      if (T && !T.held) this.r.push([t, T.range]); while (this.r.length && t - this.r[0][0] > 4) this.r.shift();
      const add = (id, o) => on.push(Object.assign({ id }, o));
      const sigEv = ['Signal', sig.snrDb == null ? 'none' : db(sig.snrDb)], reliab = clamp((sig.snrDb - 15) / 40, 0.05, 1);

      // ---- can the measurement be trusted at all?
      if (s.status === 'stalled') add('unreliable', { tone: 'bad', basis: 'measured', conf: 1, title: 'No sound is arriving', text: 'The microphone stopped delivering audio, so nothing is being measured.', ev: [['Microphone', 'no audio for over 1 s']] });
      else if (sig.grade === 'none') add('unreliable', { tone: 'bad', basis: 'measured', conf: 1, title: 'The measurement can’t be trusted', text: 'The chirp isn’t reaching the microphone. Detection is off until it does.', ev: [sigEv, ['Needed', '15 dB or more']], action: 'signal' });
      else if (sig.grade === 'weak' && t > 3) add('unreliable', { tone: 'warn', basis: 'measured', conf: clamp((55 - sig.snrDb) / 25, 0.3, 1), title: 'The measurement may be unreliable', text: 'The signal is weak, so people farther away can be missed.', ev: [sigEv, ['Reliable from', '55 dB']], action: 'signal' });

      if (phone && phone.moving) add('phone', { tone: 'warn', basis: 'measured', conf: 0.95, title: 'The phone is moving', text: 'Distances are meaningless while the phone moves. The room is learned again once it rests.', ev: [['Accelerometer', phone.level.toFixed(2) + ' m/s²']] });

      // ---- the signal and the surroundings
      if (this.snr.length > 60 && sig.snrDb != null) {
        const old = this.snr.slice(0, this.snr.length >> 1).map((x) => x[1]).sort((a, b) => a - b), now = this.snr.slice(-12).map((x) => x[1]).sort((a, b) => a - b), a = old[old.length >> 1], b = now[now.length >> 1];
        if (a - b > 6) add('drop', { tone: 'warn', basis: 'measured', conf: clamp((a - b) / 15, 0.4, 1), title: 'Signal quality dropped', text: 'Something may be covering the speaker or microphone, or the room got louder.', ev: [['Before', db(a)], ['Now', db(b)]] });
      }
      if (room && room.bangsPerMin >= 8) add('noise', { tone: 'warn', basis: 'measured', conf: clamp(room.bangsPerMin / 30, 0.4, 1), title: 'Short noises are interfering', text: 'Clicks or bangs overlap the chirp. Those moments are skipped.', ev: [['Skipped blocks', room.bangsPerMin.toFixed(0) + ' per minute']] });
      else if (room && room.noiseRise > 6) add('noise', { tone: 'warn', basis: 'measured', conf: clamp(room.noiseRise / 15, 0.4, 1), title: 'The room got noisier', text: 'There is more sound in the chirp’s own band than earlier in this session.', ev: [['Noise', '+' + db(room.noiseRise)]] });
      if (room && room.match != null && !room.applied) add('room', { tone: 'warn', basis: 'estimate', conf: clamp((0.75 - room.match) * 2 + 0.4, 0, 0.95), title: 'This doesn’t sound like the saved room', text: 'The phone or the furniture probably moved. The room profile is not being used.', ev: [['Match', pc(room.match)], ['Needed', '75%']], action: 'room' });

      // ---- what is out there. Never claims a person, only what was sensed.
      if (T && s.status === 'locked') {
        const ev = [['Distance', at(T)], ['Echo over noise', T.strength ? '×' + T.strength.toFixed(0) : 'from breathing'], sigEv], c = T.conf * reliab;
        if (T.motion === 'machine') add('machine', { about: 'target', tone: 'warn', basis: 'estimate', conf: 0.6 * reliab, title: 'Constant motion in one place', text: `Something at ${at(T)} has moved without pause for over 12 seconds. It may be a fan or another machine.`, ev, action: 'room' });
        else if (s.breath && T.state === 'breathing') add('breath', { about: 'target', tone: 'good', basis: 'estimate', conf: clamp(s.breath.quality / 0.6, 0, 1) * reliab, title: 'A steady rhythm that may be breathing', text: `A movement repeats ${s.breath.rate.toFixed(0)} times a minute at ${m(s.breath.range)}. Breathing fits, but a swaying object can look the same.`, ev: [['Rate', s.breath.rate.toFixed(1) + ' per min'], ['Regularity', pc(s.breath.quality)], sigEv] });
        else if (T.motion === 'still' || T.state === 'still') add('still', { about: 'target', tone: 'info', basis: 'estimate', conf: 0.8 * c, title: 'Something is there and nearly still', text: `Only tiny movements at ${at(T)}. That fits a person sitting quietly.`, ev });
        else add('motion', { about: 'target', tone: 'good', basis: 'measured', conf: c, title: 'Movement detected', text: `Something is moving ${at(T)} from the phone${T.heading === 'closer' ? ', coming closer' : T.heading === 'away' ? ', moving away' : ''}.`, ev });
        const w = this.r; if (w.length > 20) { const d = w[w.length - 1][1] - w[0][1]; if (Math.abs(d) > 0.5) add('range', { tone: 'info', basis: 'measured', conf: c, title: d < 0 ? 'The distance got shorter' : 'The distance grew', text: `It changed by ${m(Math.abs(d))} in ${(t - w[0][0]).toFixed(0)} seconds.`, ev: [['From', m(w[0][1])], ['To', m(w[w.length - 1][1])]] }); }
        if (s.movers > 1) add('many', { tone: 'info', basis: 'estimate', conf: 0.55 * reliab, title: `${s.movers} separate movements`, text: 'They are at different distances. One may be a reflection of the other.', ev: s.others.map((o, i) => [`Movement ${i + 1}`, m(o.range)]) });
      } else if (s.status === 'lost') add('lost', { about: 'target', tone: 'warn', basis: 'measured', conf: 0.9 * reliab, title: 'The target disappeared', text: 'It left, or it became too still to sense.', ev: [['Last distance', s.last ? at(s.last) : 'unknown'], sigEv] });
      else if (s.status === 'scanning' && t > 5) add('quiet', { about: 'target', tone: 'info', basis: 'measured', conf: 0.7 * reliab, title: 'No movement sensed', text: 'This doesn’t prove the room is empty: someone sitting very still can be missed.', ev: [sigEv, ['Motion', s.activity == null ? 'none' : s.activity.toFixed(0) + ' dB over noise']] });
      return this.commit(on, t);
    }
    // Keep each insight for at least 1.5 s so the text can be read, and log new ones.
    commit(on, t) {
      let fresh = null; const now = new Map(on.map((i) => [i.id, i]));
      const said = on.some((i) => i.about === 'target'); // never two stories about the same target
      for (const [id, a] of this.active) if (!now.has(id) && t - a.seen < 1.5 && t >= a.seen && !(a.about && said)) now.set(id, a);
      for (const i of on) { const a = this.active.get(i.id); i.since = a ? a.since : t; i.seen = t; if (!a) { const L = this.log[0]; if (!(L && L.id === i.id && t - L.t < 6)) { fresh = i; this.log.unshift({ id: i.id, t, title: i.title, basis: i.basis, conf: i.conf, tone: i.tone, ev: i.ev }); if (this.log.length > 60) this.log.pop(); } } }
      this.active = now; const rank = { bad: 0, warn: 1, good: 2, info: 3 };
      this.list = [...now.values()].sort((a, b) => rank[a.tone] - rank[b.tone] || b.conf - a.conf);
      return { list: this.list, fresh };
    }
  }
  const api = { InsightEngine };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarInsights = api;
})(typeof self !== 'undefined' ? self : this);
