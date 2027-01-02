/*
 * model.js: the one data model every mode reads. No DOM, no audio.
 * Turns detector frames into presence, motion state, confidence and history.
 */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const C = {
    LOCK_FRAMES: 5,      // fresh detections in a row before "locked" (~0.2 s)
    LOST_S: 5,           // how long "signal lost" stays before going back to scanning
    BREATH_FRESH_S: 2.5, // the detector refreshes breathing once a second
    STALL_MS: 1200,      // no frames for this long = microphone stalled
    HIST_DT: 0.25, HIST_MAX: 2400, // 10 min at 4 Hz
    SNR_WEAK: 15, SNR_GOOD: 55,
  };

  // ---------------------------------------------------------------- confidence
  // A 0..1 score, not a probability: echo strength above the motion noise,
  // direct-path quality, and how steadily the detector has been hitting.
  function confidence({ strength, snrDb, steadiness, breathQuality }) {
    const sig = clamp((snrDb - C.SNR_WEAK) / (C.SNR_GOOD - C.SNR_WEAK), 0, 1);
    const str = strength ? clamp((strength - 2.8) / 9, 0, 1) : 0;
    const br = breathQuality ? clamp(breathQuality / 0.5, 0, 1) : 0;
    return clamp(0.5 * Math.max(str, br) + 0.2 * sig + 0.3 * Math.max(steadiness || 0, br), 0, 1);
  }

  // Movers that stand apart in range. Two people at the same distance cannot be
  // told apart, and a wall reflection of one person can look like a second one.
  function countMovers(power, binRange, minRange, median) {
    const from = binRange.findIndex((r) => r >= minRange);
    const amp = Array.from(power.subarray(from), Math.sqrt);
    const noise = median(amp) || 1e-30;
    let mx = 0;
    for (const v of amp) if (v > mx) mx = v;
    const thr = Math.max(4 * noise, 0.3 * mx), kept = [];
    const peaks = [];
    for (let i = 1; i < amp.length - 1; i++) if (amp[i] > thr && amp[i] >= amp[i - 1] && amp[i] > amp[i + 1]) peaks.push(i);
    peaks.sort((a, b) => amp[b] - amp[a]);
    for (const p of peaks) if (kept.every((q) => Math.abs(binRange[from + q] - binRange[from + p]) > 0.5)) kept.push(p);
    return kept.length;
  }

  // Echoes from closer than minRange pile up at the first measured bin (see tracker.js nearLimit).
  const isNear = (r, info) => r <= info.minRange + 0.1;

  class SensorModel {
    constructor(median) { this.median = median; this.subs = new Set(); this.reset('idle'); }
    subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
    notify(kind) { for (const fn of this.subs) fn(kind, this.s); }

    // run: 'idle' | 'starting' | 'live' | 'demo'
    reset(run, now) {
      this.s = {
        run, status: run === 'idle' ? 'idle' : run === 'starting' ? 'starting' : 'acquiring',
        t: 0, frames: 0, startedAt: now || 0, info: this.s && run !== 'idle' ? this.s.info : null,
        signal: { snrDb: null, ok: false, grade: 'none', level: 0 },
        target: null, others: [], last: null, breath: null, activity: null, movers: null,
        latencyMs: null, stats: null, lockedAt: null, lostAt: null,
      };
      this.hist = { t: [], range: [], snr: [], activity: [], breath: [], conf: [] };
      this.events = []; this.open = null;
      this.trail = []; this.snrAvg = null; this.good = false; this.steady = 0; this.hits = 0; this.counts = [];
      this.lastHist = -1; this.power = this.s.info ? new Float32Array(this.s.info.nBins) : null; this.breathAt = -99; this.lastFrameAt = now || 0;
      this.notify('reset');
    }
    stop() {
      this.closeEvent();
      const s = this.s;
      s.run = 'idle'; s.status = 'idle'; s.target = null; s.breath = null; s.movers = null; s.activity = null;
      s.signal = { snrDb: null, ok: false, grade: 'none', level: 0 }; s.last = null; s.latencyMs = null;
      this.notify('status');
    }
    setInfo(info) { this.s.info = info; this.power = new Float32Array(info.nBins); this.notify('info'); }

    pushFrame(f, stats, now, latencyMs, phoneMoving) {
      phoneMoving = !!(phoneMoving || f.shaking);
      if (phoneMoving) f = Object.assign({}, f, { target: null, tracks: [], breath: null });
      const s = this.s, before = s.status;
      if (s.run === 'idle' || !s.info || !this.power) return;
      this.lastFrameAt = now;
      s.t = f.t; s.frames++; s.stats = stats; s.frame = f;
      if (latencyMs != null) s.latencyMs = s.latencyMs == null ? latencyMs : 0.9 * s.latencyMs + 0.1 * latencyMs;

      // signal quality
      const snr = f.snrDb;
      this.snrAvg = this.snrAvg == null ? snr : this.snrAvg + 0.06 * (snr - this.snrAvg);
      this.good = this.snrAvg >= C.SNR_GOOD - (this.good ? 4 : 0); // no flicker at the limit
      s.signal = { snrDb: snr, ok: f.signalOk !== false, level: clamp(snr / 80, 0, 1),
        grade: f.signalOk === false ? 'none' : this.good ? 'good' : 'weak' };

      // breathing (drops out when the detector stops refreshing it)
      if (f.breath) { s.breathRaw = f.breath; this.breathAt = f.t; }
      const b = f.t - this.breathAt <= C.BREATH_FRESH_S && s.signal.ok ? s.breathRaw : null;
      s.breath = b && b.rate != null ? { rate: b.rate, range: b.range, quality: b.quality } : null;

      // motion activity: strongest motion above the median motion, in dB
      const p = this.power, m = f.motion;
      for (let i = 0; i < p.length; i++) p[i] = 0.6 * p[i] + 0.4 * m[i] * m[i];
      let mx = 0; const from = s.info.binRange.findIndex((r) => r >= s.info.minRange);
      for (let i = from; i < p.length; i++) if (p[i] > mx) mx = p[i];
      const med = this.median(p, from) || 1e-30;
      s.motionFloor = med;
      s.activity = s.signal.ok && s.frames > 2 ? 10 * Math.log10(mx / med) : null;

      // presence
      const fresh = !!(f.target && !f.target.held);
      this.steady += 0.12 * ((fresh ? 1 : 0) - this.steady);
      this.hits = fresh ? this.hits + 1 : f.target ? this.hits : 0;
      if (f.target && f.target.id !== this.trailId) { this.trailId = f.target.id; this.trail = []; } // another person: no speed across the two
      if (f.target) this.trail.push({ t: f.t, r: f.target.range });
      while (this.trail.length && f.t - this.trail[0].t > 4) this.trail.shift();

      const wasLocked = s.status === 'locked';
      if (phoneMoving && s.signal.ok) { if (wasLocked) this.markLost(f.t); s.target = null; s.breath = null; this.breathAt = -99; s.status = 'phone'; this.hits = 0; }
      else if (!s.signal.ok) {
        if (wasLocked) this.markLost(f.t);
        s.target = null; s.status = 'nosignal'; this.hits = 0;
      } else if (f.target || s.breath) {
        s.target = this.describe(f, s);
        if (wasLocked || s.breath || this.hits >= C.LOCK_FRAMES) {
          if (!wasLocked) { s.lockedAt = f.t; this.openEvent(f.t); }
          s.status = 'locked';
        } else s.status = 'detecting';
        s.last = { range: s.target.range, near: s.target.near, t: f.t };
      } else {
        s.target = null;
        if (wasLocked) { this.markLost(f.t); s.status = 'lost'; }
        else if (s.status === 'lost' && f.t - s.lostAt < C.LOST_S) { /* keep fading */ }
        else s.status = f.t < 1.5 ? 'acquiring' : 'scanning';
      }

      // movers, steadied over about a second
      if (s.signal.ok && f.target && s.target.state === 'moving') {
        this.counts.push(f.tracks ? f.tracks.filter((k) => k.age > 1 && k.motion !== 'machine').length : countMovers(p, s.info.binRange, s.info.minRange, this.median));
        if (this.counts.length > 24) this.counts.shift();
        s.movers = Math.max(1, Math.round(this.median(this.counts)));
        s.others = f.tracks ? f.tracks.filter((k) => k.age > 1).map((k) => Object.assign({}, k, { near: isNear(k.range, s.info) })) : [];
      } else { this.counts = []; s.others = []; s.movers = s.target ? 1 : null; }

      if (this.open && s.target) {
        const e = this.open; e.end = f.t; e.near = s.target.near && (e.near || e.near == null);
        e.min = Math.min(e.min, s.target.range); e.max = Math.max(e.max, s.target.range);
        e.conf = Math.max(e.conf, s.target.conf); e.state = s.target.state; e.motion = s.target.motion;
        if (s.breath) e.breath = s.breath.rate;
      }
      if (f.t - this.lastHist >= C.HIST_DT - 1e-3) this.sample(f.t);
      this.notify('frame');
      if (before !== s.status) this.notify('status');
    }

    describe(f, s) {
      const T = f.target, b = s.breath;
      const recent = this.trail.filter((p) => f.t - p.t <= 3), rs = recent.map((p) => p.r);
      const span = rs.length ? Math.max(...rs) - Math.min(...rs) : 0;
      // Classes from tracker.js when present; otherwise the plain 15 cm rule.
      const settled = T && T.motion ? T.motion === 'still' : recent.length > 2 * s.info.frameRate && span < 0.15;
      const breathing = !!b && (!T || (settled && Math.abs(T.range - b.range) < 0.4));
      const state = breathing ? 'breathing' : settled ? 'still' : 'moving';
      // speed along the line to the phone, from the last 0.8 s of tracked range
      let speed = 0;
      const old = this.trail.find((p) => f.t - p.t <= 0.8);
      if (T && old && f.t - old.t > 0.4) speed = (T.range - old.r) / (f.t - old.t);
      return {
        near: !!T && !breathing && isNear(T.range, s.info), // closer than can be measured: no number
        range: T && !breathing ? T.range : b ? b.range : T.range,
        state, held: !!(T && T.held), motion: breathing ? 'still' : T && T.motion ? T.motion : state === 'moving' ? 'inplace' : 'still',
        speed: state === 'moving' ? speed : 0,
        heading: state !== 'moving' || Math.abs(speed) < 0.12 ? null : speed < 0 ? 'closer' : 'away',
        strength: T ? T.strength : null,
        conf: confidence({ strength: T && T.strength, snrDb: f.snrDb, steadiness: this.steady,
          breathQuality: breathing ? b.quality : 0 }),
      };
    }

    // Called a few times a second while running, so a dead microphone shows.
    tick(now) {
      const s = this.s;
      if (s.run !== 'live' && s.run !== 'demo') return;
      if (now - this.lastFrameAt > C.STALL_MS && s.status !== 'stalled') {
        if (s.status === 'locked') this.markLost(s.t);
        s.status = 'stalled'; s.target = null; s.breath = null; s.movers = null; s.activity = null;
        s.signal = { snrDb: null, ok: false, grade: 'none', level: 0 };
        this.notify('status');
      }
    }

    markLost(t) { this.s.lostAt = t; this.steady = 0; this.trail = []; this.closeEvent(); }
    openEvent(t) {
      const T = this.s.target;
      this.open = { start: t, end: t, at: Date.now(), min: T.range, max: T.range, conf: T.conf, state: T.state, breath: null };
      this.events.unshift(this.open);
      if (this.events.length > 50) this.events.pop();
    }
    closeEvent() { this.open = null; }

    sample(t) {
      const h = this.hist, s = this.s;
      this.lastHist = t;
      h.t.push(t); h.range.push(s.target && s.status === 'locked' && !s.target.near ? s.target.range : NaN);
      h.snr.push(s.signal.snrDb); h.activity.push(s.activity == null ? NaN : s.activity);
      h.breath.push(s.breath ? s.breath.rate : NaN); h.conf.push(s.target ? s.target.conf : NaN);
      if (h.t.length > C.HIST_MAX) for (const k in h) h[k].splice(0, 240);
    }
  }

  const api = { SensorModel, confidence, countMovers, CONST: C };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SonarModel = api;
})(typeof self !== 'undefined' ? self : this);
