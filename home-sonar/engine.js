/*
 * engine.js: acoustic I/O. Speaker chirp out, microphone in, Worker for DSP,
 * wake lock, raw recording and CSV. No drawing here, and no drawing code can
 * slow it down: samples are captured on the audio thread and processed in the
 * Worker. Nothing leaves the device.
 */
(function () {
  'use strict';
  const N = 2048, CHIRP_S = 0.010, REC_S = 10;

  const WORKLET_SRC = `
  class SonarTap extends AudioWorkletProcessor {
    constructor() { super(); this.size = 2048; this.buf = new Float32Array(this.size); this.n = 0; this.start = 0; this.expect = -1; }
    flush() { if (!this.n) return; const out = this.buf.slice(0, this.n); this.port.postMessage({ start: this.start, data: out }, [out.buffer]); this.n = 0; }
    process(inputs) {
      const inp = inputs[0];
      if (!inp || !inp[0]) return true;
      const ch = inp[0], f = currentFrame;
      if (this.n > 0 && f !== this.expect) this.flush();
      if (this.n === 0) this.start = f;
      let i = 0;
      while (i < ch.length) {
        const k = Math.min(this.size - this.n, ch.length - i);
        this.buf.set(ch.subarray(i, i + k), this.n);
        this.n += k; i += k;
        if (this.n === this.size) { this.flush(); this.start = f + i; }
      }
      this.expect = f + ch.length;
      return true;
    }
  }
  registerProcessor('sonar-tap', SonarTap);`;

  class AcousticEngine {
    // on: { run(run), init(info), frame(frame, stats, latencyMs, lab), error(msg, soft), rec(secondsLeft|null) }
    constructor(on) {
      this.on = on; this.run = 'idle'; this.token = 0;
      this.settings = { f0: 18000, f1: 20000, volume: 0.0225 };
      this.lockRange = null; this.labOn = false; this.rows = []; this.info = null;
      this.applied = null; this.inputPath = ''; this.audioChunks = 0; this.lastStats = null;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && this.run !== 'idle' && this.run !== 'starting') this.stop('Stopped because the page was hidden. Tap Start to resume.');
      });
      window.addEventListener('pagehide', () => this.stop());
    }
    setRun(r) { this.run = r; this.on.run(r); }

    async start() {
      if (this.run !== 'idle') return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        return this.on.error('This browser lacks Web Audio or microphone access. Use Safari on iOS 16+ over HTTPS.');
      }
      const token = ++this.token;
      // Create + resume the context inside the tap (iOS requirement).
      let ctx;
      try { ctx = new AC({ sampleRate: 48000, latencyHint: 'interactive' }); } catch (_) { ctx = new AC(); }
      this.ctx = ctx;
      ctx.resume().catch(() => {});
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (_) {}
      this.setRun('starting');
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 }, video: false,
        });
      } catch (e) {
        if (token !== this.token) return;
        this.cleanup(); this.setRun('idle');
        return this.on.error('Microphone permission was denied or unavailable: ' + e.message);
      }
      if (token !== this.token) { stream.getTracks().forEach((t) => t.stop()); return; } // stopped meanwhile
      this.stream = stream;
      try {
        await ctx.resume();
        this.track = stream.getAudioTracks()[0];
        this.applied = this.track.getSettings ? this.track.getSettings() : {};
        const { f0, f1 } = this.fitBand(ctx.sampleRate);
        this.config({ fs: ctx.sampleRate, f0, f1 }, 'config');
        this.startTx(f0, f1);
        await this.startRx();
        if (token !== this.token) return;
        this.track.onended = () => this.stop('Microphone was taken by another app or call.');
        try { if ('wakeLock' in navigator) this.wakeLock = await navigator.wakeLock.request('screen'); } catch (_) { this.wakeLock = null; }
        if (token !== this.token) return this.releaseWakeLock();
        this.setRun('live');
      } catch (e) {
        if (token !== this.token) return;
        this.cleanup(); this.setRun('idle');
        this.on.error('Could not start audio: ' + ((e && e.message) || e));
      }
    }

    startDemo() {
      if (this.run !== 'idle') this.stop();
      this.applied = null; this.inputPath = 'synthetic demo (mic off)';
      const { f0, f1 } = this.fitBand(48000);
      this.config({ fs: 48000, f0, f1 }, 'demo');
      this.setRun('demo');
    }

    fitBand(fs) {
      const f0 = this.settings.f0, f1 = Math.min(this.settings.f1, fs / 2 - 100);
      if (!(f1 - f0 >= 500)) throw new Error(`Band ${f0}–${this.settings.f1} Hz doesn't fit under Nyquist at ${fs} Hz.`);
      return { f0, f1 };
    }

    config(o, type) {
      if (!this.worker) {
        const w = this.worker = new Worker('worker.js?v=e3bbbf9');
        w.onmessage = (e) => { if (w === this.worker) this.onWorker(e.data); };
        w.onerror = (e) => this.on.error('DSP worker error: ' + e.message);
      }
      this.rows = []; this.audioChunks = 0; this.lastStats = null; this.lastBreath = null; this.lastFrame = null;
      this.worker.postMessage({ type: 'lab', on: this.labOn }); this.worker.postMessage({ type: 'floor', floor: this.floor || null });
      if (type === 'demo') { this.worker.postMessage({ type: 'gain', gain: this.settings.volume }); this.worker.postMessage({ type: 'scene', name: this.scene || 'tour' }); }
      this.worker.postMessage({ type, opts: { fs: o.fs, N, f0: o.f0, f1: o.f1, chirpDur: CHIRP_S, lockRange: this.lockRange } });
    }

    startTx(f0, f1) {
      const ctx = this.ctx, buf = ctx.createBuffer(1, N, ctx.sampleRate);
      buf.getChannelData(0).set(SonarDSP.makeChirp(ctx.sampleRate, N, f0, f1, CHIRP_S));
      if (this.src) { try { this.src.stop(); } catch (_) {} this.src.disconnect(); }
      if (!this.gain) { this.gain = ctx.createGain(); this.gain.connect(ctx.destination); }
      this.gain.gain.value = this.settings.volume;
      const src = this.src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true; src.connect(this.gain); src.start();
    }

    async startRx() {
      const ctx = this.ctx;
      this.mic = ctx.createMediaStreamSource(this.stream);
      this.sink = ctx.createGain(); this.sink.gain.value = 0; this.sink.connect(ctx.destination);
      const forward = (data, start) => {
        this.audioChunks++;
        if (this.rec) this.recordChunk(data);
        if (this.worker) this.worker.postMessage({ type: 'audio', data, start }, [data.buffer]);
      };
      if (ctx.audioWorklet && window.AudioWorkletNode) {
        try {
          const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
          await ctx.audioWorklet.addModule(url);
          URL.revokeObjectURL(url);
          const tap = new AudioWorkletNode(ctx, 'sonar-tap', {
            numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit',
          });
          tap.port.onmessage = (e) => forward(e.data.data, e.data.start);
          this.mic.connect(tap); tap.connect(this.sink);
          this.tap = tap; this.inputPath = 'AudioWorklet';
          return;
        } catch (e) { if (this.ctx !== ctx) return; console.warn('AudioWorklet failed, falling back', e); }
      }
      const sp = ctx.createScriptProcessor(N, 1, 1);
      sp.onaudioprocess = (e) => forward(e.inputBuffer.getChannelData(0).slice(), Math.round(e.playbackTime * ctx.sampleRate));
      this.mic.connect(sp); sp.connect(this.sink);
      this.tap = sp; this.inputPath = 'ScriptProcessorNode (fallback)';
    }

    cleanup() {
      try { if (this.src) this.src.stop(); } catch (_) {}
      [this.src, this.gain, this.mic, this.tap, this.sink].forEach((n) => { try { n && n.disconnect(); } catch (_) {} });
      if (this.tap && this.tap.port) this.tap.port.onmessage = null;
      if (this.track) this.track.onended = null;
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      if (this.ctx) this.ctx.close().catch(() => {});
      if (this.worker) { this.worker.terminate(); this.worker = null; }
      this.src = this.gain = this.mic = this.tap = this.sink = this.stream = this.track = this.ctx = null;
      if (this.rec) { this.rec = null; this.on.rec(null); }
      this.releaseWakeLock();
    }
    releaseWakeLock() { if (this.wakeLock) { this.wakeLock.release().catch(() => {}); this.wakeLock = null; } }

    stop(reason) {
      if (this.run === 'idle') return;
      this.token++;
      this.cleanup(); this.setRun('idle');
      if (reason) this.on.error(reason, true);
    }

    // ---- live controls: none of these restart the microphone
    setVolume(v) {
      this.settings.volume = v;
      if (this.run === 'demo' && this.worker) this.worker.postMessage({ type: 'gain', gain: v });
      if (this.gain && this.ctx) this.gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }
    setBand(f0, f1) {
      Object.assign(this.settings, { f0, f1 });
      if (this.run === 'demo') return this.startDemo();
      if (this.run !== 'live') return;
      const b = this.fitBand(this.ctx.sampleRate);
      this.on.run('live'); // new session in the model
      this.config({ fs: this.ctx.sampleRate, ...b }, 'config');
      this.startTx(b.f0, b.f1);
    }
    setLock(r) { this.lockRange = r; if (this.worker) this.worker.postMessage({ type: 'lock', range: r }); }
    // Learned empty-room motion, or null. Only the tracker's thresholds use it.
    setFloor(fl) { this.floor = fl; if (this.worker) this.worker.postMessage({ type: 'floor', floor: fl }); }
    setScene(name) { this.scene = name; if (this.run === 'demo') this.worker.postMessage({ type: 'scene', name }); }
    resetBackground() { if (this.worker) this.worker.postMessage({ type: 'resetBackground' }); }
    setLab(on) { this.labOn = on; if (this.worker) this.worker.postMessage({ type: 'lab', on }); }

    onWorker(m) {
      if (m.type === 'init') { this.info = m.info; this.on.init(m.info); return; }
      if (m.type !== 'frame') return;
      this.lastStats = m.stats; this.lastFrame = m.frame;
      if (m.frame.breath) this.lastBreath = m.frame.breath;
      // Time from the last sample of the block reaching the context to its result.
      const latency = this.ctx && m.endSample != null ? (this.ctx.currentTime - m.endSample / this.ctx.sampleRate) * 1000 : null;
      this.log(m.frame, m.stats);
      this.on.frame(m.frame, m.stats, latency, m.lab);
    }

    // ---- CSV
    log(f, stats) {
      const b = f.breath || (this.rows.length ? this.lastBreath : null), near = f.target && this.info && f.target.range <= this.info.minRange + 0.1;
      this.rows.push([
        f.t.toFixed(3), new Date().toISOString(), f.snrDb.toFixed(1), stats.micRmsDb.toFixed(1),
        f.target && !near ? f.target.range.toFixed(3) : '', f.target ? f.target.strength.toFixed(1) : '', f.shaking ? 'phone_moving' : near ? 'too_close' : f.target && f.target.motion ? f.target.motion : '',
        b ? b.range.toFixed(3) : '', b && b.rate != null ? b.rate.toFixed(2) : '',
        b ? b.quality.toFixed(3) : '', b ? b.snrDb.toFixed(1) : '',
      ].join(','));
      if (this.rows.length > 200000) this.rows.splice(0, 50000);
    }
    exportCsv() {
      if (!this.rows.length) return;
      const i = this.info, head = 't_s,wall_time_iso,direct_snr_db,mic_rms_dbfs,target_m,target_strength,motion_class,breath_range_m,breath_bpm,breath_quality,breath_snr_db';
      const meta = i ? `# home-sonar fs=${i.fs} band=${i.f0}-${i.f1}Hz N=${i.N} source=${this.inputPath}\n` : '';
      const name = `home-sonar-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
      return this.share([new File([meta + head + '\n' + this.rows.join('\n') + '\n'], name, { type: 'text/csv' })]);
    }
    async share(files) {
      if (navigator.canShare && navigator.canShare({ files })) {
        try { await navigator.share({ files, title: 'Home Sonar' }); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      for (const f of files) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(f); a.download = f.name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
    }

    // ---- raw recording for tools/analyze.js
    record() {
      if (this.run !== 'live' || this.rec) return;
      this.rec = { buf: new Float32Array(Math.round(this.ctx.sampleRate * REC_S)), n: 0, fs: this.ctx.sampleRate, at: new Date() };
      this.on.rec(REC_S);
    }
    recordChunk(data) {
      const r = this.rec, k = Math.min(data.length, r.buf.length - r.n);
      r.buf.set(data.subarray(0, k), r.n); r.n += k;
      this.on.rec(Math.ceil((r.buf.length - r.n) / r.fs));
      if (r.n >= r.buf.length) { this.rec = null; this.on.rec(null); this.finishRecording(r); }
    }
    finishRecording(r) {
      const stamp = r.at.toISOString().replace(/[:.]/g, '-'), i = this.info;
      const meta = {
        app: 'home-sonar', recordedAt: r.at.toISOString(), seconds: REC_S, sampleRate: r.fs,
        band: i ? [i.f0, i.f1] : null, N, chirpMs: CHIRP_S * 1000, gain: this.settings.volume,
        inputPath: this.inputPath, appliedMicSettings: this.applied, micLabel: this.track && this.track.label,
        baseLatency: this.ctx && this.ctx.baseLatency, outputLatency: this.ctx && this.ctx.outputLatency,
        lastSnrDb: this.lastFrame && this.lastFrame.snrDb, stats: this.lastStats, userAgent: navigator.userAgent,
      };
      return this.share([
        new File([wavFloat32(r.buf, r.fs)], `home-sonar-${stamp}.wav`, { type: 'audio/wav' }),
        new File([JSON.stringify(meta, null, 2)], `home-sonar-${stamp}.json`, { type: 'application/json' }),
      ]);
    }

    diagnostics() {
      const d = [], add = (k, v) => d.push([k, String(v)]), c = this.ctx, i = this.info, st = this.lastStats;
      if (c) {
        add('AudioContext sample rate', c.sampleRate + ' Hz');
        add('Base / output latency', `${((c.baseLatency || 0) * 1000).toFixed(1)} / ${((c.outputLatency || 0) * 1000).toFixed(1)} ms`);
        add('Context state', c.state);
      }
      add('Input path', this.inputPath || '—');
      if (this.applied) {
        add('Applied mic settings', JSON.stringify(this.applied));
        if (this.applied.echoCancellation !== false) add('⚠ Echo cancellation', 'not confirmed off: iOS may be cancelling the sonar signal itself');
      }
      if (this.track) add('Mic label', this.track.label || '(none)');
      if (i) {
        add('Band', `${i.f0}–${i.f1} Hz, N=${i.N}, chirp ${CHIRP_S * 1000} ms`);
        add('Profile rate', i.frameRate.toFixed(2) + ' per second');
        add('Range resolution', `${(i.rangeResolution * 100).toFixed(1)} cm theoretical, about ${(i.rangeResolution * 140).toFixed(0)} cm with window`);
        add('Unambiguous range', ((i.N / i.fs) * 343 / 2).toFixed(2) + ' m');
      }
      add('Audio chunks received', this.audioChunks);
      if (st) {
        add('Dropped samples / gaps', `${st.droppedSamples} / ${st.gaps}`);
        add('Direct-path re-locks', st.relocks);
        add('DSP time per profile', st.procMs.toFixed(2) + ' ms');
        add('Mic RMS / peak', `${st.micRmsDb.toFixed(1)} dBFS / ${st.micPeak.toFixed(3)}${st.micPeak > 0.98 ? ' ⚠ clipping, lower the volume' : ''}`);
      }
      add('Wake lock', this.wakeLock ? 'held' : 'wakeLock' in navigator ? 'not held' : 'unsupported');
      add('User agent', navigator.userAgent);
      return d;
    }
  }

  function wavFloat32(x, fs) {
    const b = new ArrayBuffer(58 + x.length * 4), v = new DataView(b);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 50 + x.length * 4, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 18, true); v.setUint16(20, 3, true); v.setUint16(22, 1, true);
    v.setUint32(24, fs, true); v.setUint32(28, fs * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 32, true); v.setUint16(36, 0, true);
    str(38, 'fact'); v.setUint32(42, 4, true); v.setUint32(46, x.length, true);
    str(50, 'data'); v.setUint32(54, x.length * 4, true);
    for (let i = 0; i < x.length; i++) v.setFloat32(58 + i * 4, x[i], true);
    return b;
  }

  window.AcousticEngine = AcousticEngine;
})();
