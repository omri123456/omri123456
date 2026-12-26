/* app.js — audio I/O and UI. All DSP happens in worker.js; nothing leaves the device. */
'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const N = 2048, CHIRP_S = 0.010;

  const S = {
    running: false, demo: false, ctx: null, stream: null, track: null, src: null, gain: null,
    mic: null, tap: null, sink: null, worker: null, wakeLock: null, inputPath: '',
    info: null, rows: [], mode: 'motion', lockRange: null, lastBreath: null,
    snrHist: [], startedAt: 0, lastStats: null, lastFrame: null, pending: [], frames: 0,
    audioChunks: 0, colMax: -40, fallbackShown: false, applied: null, stopReason: '',
  };

  // ------------------------------------------------------------------ settings
  function band() {
    const v = $('band').value;
    let f0, f1;
    if (v === 'custom') { f0 = +$('f0').value; f1 = +$('f1').value; }
    else [f0, f1] = v.split('-').map(Number);
    return { f0, f1 };
  }
  function volume() { return (+$('vol').value / 100) ** 2; } // perceptual taper

  // ------------------------------------------------------------------ worklet (inline)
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

  // ------------------------------------------------------------------ start / stop
  async function start() {
    if (S.running) return;
    hideError();
    S.stopReason = '';
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return showError('This browser lacks Web Audio or microphone access. Use Safari on iOS 16+ over HTTPS.');
    }
    // Create + resume the context inside the tap (iOS requirement).
    let ctx;
    try { ctx = new AC({ sampleRate: 48000, latencyHint: 'interactive' }); } catch (_) { ctx = new AC(); }
    S.ctx = ctx;
    ctx.resume().catch(() => {});
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (_) {}
    setStatus('starting…');
    try {
      S.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
        video: false,
      });
    } catch (e) {
      cleanup();
      setStatus('idle');
      return showError('Microphone permission was denied or unavailable: ' + e.message);
    }
    try {
      await ctx.resume();
      S.track = S.stream.getAudioTracks()[0];
      S.applied = S.track.getSettings ? S.track.getSettings() : {};
      const fs = ctx.sampleRate;
      let { f0, f1 } = band();
      f1 = Math.min(f1, fs / 2 - 100);
      if (f1 - f0 < 500) throw new Error(`Band ${f0}–${f1} Hz doesn't fit under Nyquist at ${fs} Hz.`);

      startWorker({ fs, N, f0, f1, chirpDur: CHIRP_S, lockRange: S.lockRange });
      startTx(f0, f1);
      await startRx();
      S.running = true; S.demo = false; S.startedAt = performance.now();
      S.track.onended = () => stop('Microphone was taken by another app or call.');
      await acquireWakeLock();
      setRunningUI(true);
    } catch (e) {
      cleanup();
      setStatus('idle');
      showError('Could not start audio: ' + (e && e.message || e));
    }
  }

  function startTx(f0, f1) {
    const ctx = S.ctx, fs = ctx.sampleRate;
    const chirp = SonarDSP.makeChirp(fs, N, f0, f1, CHIRP_S);
    const buf = ctx.createBuffer(1, N, fs);
    buf.getChannelData(0).set(chirp);
    if (S.src) { try { S.src.stop(); } catch (_) {} S.src.disconnect(); }
    if (!S.gain) { S.gain = ctx.createGain(); S.gain.connect(ctx.destination); }
    S.gain.gain.value = volume();
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.connect(S.gain);
    src.start();
    S.src = src;
  }

  async function startRx() {
    const ctx = S.ctx;
    S.mic = ctx.createMediaStreamSource(S.stream);
    S.sink = ctx.createGain(); S.sink.gain.value = 0; S.sink.connect(ctx.destination);
    const forward = (data, start) => {
      S.audioChunks++;
      if (S.rec) recordChunk(data);
      if (S.worker) S.worker.postMessage({ type: 'audio', data, start }, [data.buffer]);
    };
    if (ctx.audioWorklet && window.AudioWorkletNode) {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        const tap = new AudioWorkletNode(ctx, 'sonar-tap', {
          numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1],
          channelCount: 1, channelCountMode: 'explicit',
        });
        tap.port.onmessage = (e) => forward(e.data.data, e.data.start);
        S.mic.connect(tap); tap.connect(S.sink);
        S.tap = tap; S.inputPath = 'AudioWorklet';
        return;
      } catch (e) { console.warn('AudioWorklet failed, falling back', e); }
    }
    const sp = ctx.createScriptProcessor(N, 1, 1);
    sp.onaudioprocess = (e) => {
      const d = e.inputBuffer.getChannelData(0).slice();
      forward(d, Math.round(e.playbackTime * ctx.sampleRate));
    };
    S.mic.connect(sp); sp.connect(S.sink);
    S.tap = sp; S.inputPath = 'ScriptProcessorNode (fallback)';
  }

  function startWorker(opts) {
    if (!S.worker) {
      S.worker = new Worker('worker.js?v=bf41521');
      S.worker.onmessage = onWorker;
      S.worker.onerror = (e) => showError('DSP worker error: ' + e.message);
    }
    resetSession();
    S.worker.postMessage({ type: 'config', opts });
  }

  function startDemo() {
    if (S.running) stop();
    hideError();
    const { f0, f1 } = band();
    S.demo = true; S.running = true; S.startedAt = performance.now();
    if (!S.worker) { S.worker = new Worker('worker.js?v=bf41521'); S.worker.onmessage = onWorker; }
    resetSession();
    S.worker.postMessage({ type: 'demo', opts: { fs: 48000, N, f0, f1: Math.min(f1, 23900), chirpDur: CHIRP_S, lockRange: S.lockRange } });
    S.inputPath = 'synthetic demo (mic off)'; S.applied = null;
    setRunningUI(true);
  }

  function resetSession() {
    S.rows = []; S.snrHist = []; S.frames = 0; S.audioChunks = 0; S.lastBreath = null;
    S.fallbackShown = false; $('fallbackBanner').hidden = true; S.colMax = -40; S.floorDb = null;
    clearCanvas($('heat')); clearCanvas($('wave')); R.trail = []; R.shown = null;
  }

  function cleanup() {
    try { if (S.src) S.src.stop(); } catch (_) {}
    [S.src, S.gain, S.mic, S.tap, S.sink].forEach((n) => { try { n && n.disconnect(); } catch (_) {} });
    if (S.tap && S.tap.port) S.tap.port.onmessage = null;
    if (S.stream) S.stream.getTracks().forEach((t) => t.stop());
    if (S.ctx) S.ctx.close().catch(() => {});
    if (S.worker) { S.worker.terminate(); S.worker = null; }
    S.src = S.gain = S.mic = S.tap = S.sink = S.stream = S.track = S.ctx = null;
    releaseWakeLock();
  }

  function stop(reason) {
    if (!S.running && !S.ctx) return;
    cleanup();
    S.running = false; S.demo = false;
    S.stopReason = reason || '';
    setRunningUI(false);
    if (reason) showError(reason, true);
  }

  async function reconfigureBand() {
    if (!S.running) return;
    if (S.demo) return startDemo();
    const fs = S.ctx.sampleRate;
    let { f0, f1 } = band();
    f1 = Math.min(f1, fs / 2 - 100);
    if (f1 - f0 < 500) return showError(`Band doesn't fit at ${fs} Hz`);
    resetSession();
    S.worker.postMessage({ type: 'config', opts: { fs, N, f0, f1, chirpDur: CHIRP_S, lockRange: S.lockRange } });
    startTx(f0, f1);
    S.startedAt = performance.now();
  }

  // ------------------------------------------------------------------ wake lock & visibility
  async function acquireWakeLock() {
    try { if ('wakeLock' in navigator) S.wakeLock = await navigator.wakeLock.request('screen'); }
    catch (e) { S.wakeLock = null; }
  }
  function releaseWakeLock() { if (S.wakeLock) { S.wakeLock.release().catch(() => {}); S.wakeLock = null; } }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && S.running) stop('Stopped because the page was hidden. Tap Start to resume.');
  });
  window.addEventListener('pagehide', () => { if (S.running) stop(); });

  // ------------------------------------------------------------------ worker messages
  function onWorker(e) {
    const m = e.data;
    if (m.type === 'init') { S.info = m.info; drawAxis(); return; }
    if (m.type !== 'frame') return;
    const f = m.frame; S.lastStats = m.stats; S.lastFrame = f; S.frames++;
    if (f.breath) S.lastBreath = f.breath;
    S.snrHist.push(f.snrDb); if (S.snrHist.length > 70) S.snrHist.shift();
    const b = S.lastBreath;
    S.rows.push([
      f.t.toFixed(3), new Date().toISOString(), f.snrDb.toFixed(1), m.stats.micRmsDb.toFixed(1),
      f.target ? f.target.range.toFixed(3) : '', f.target ? f.target.strength.toFixed(1) : '',
      b ? b.range.toFixed(3) : '', b && b.rate != null ? b.rate.toFixed(2) : '',
      b ? b.quality.toFixed(3) : '', b ? b.snrDb.toFixed(1) : '',
    ]);
    if (S.rows.length > 200000) S.rows.splice(0, 50000);
    updateRadarState(f);
    S.pending.push(f);
    if (S.pending.length === 1) requestAnimationFrame(render);
    checkFallback();
  }

  function checkFallback() {
    if (S.demo || S.fallbackShown) return;
    const el = (performance.now() - S.startedAt) / 1000;
    if (el < 5 || S.snrHist.length < 40) return;
    const med = SonarDSP.median(S.snrHist);
    if (med < 15 && band().f0 >= 17000) { S.fallbackShown = true; $('fallbackBanner').hidden = false; }
  }

  // ------------------------------------------------------------------ rendering
  const LUT = (() => {
    const stops = [[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]];
    const lut = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * (stops.length - 1), k = Math.min(stops.length - 2, Math.floor(x)), t = x - k;
      for (let c = 0; c < 3; c++) lut[i * 3 + c] = stops[k][c] + t * (stops[k + 1][c] - stops[k][c]);
    }
    return lut;
  })();

  // Resize a canvas to its CSS size, keeping (rescaling) what was drawn.
  function fitCanvas(c) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h || (c.width === w && c.height === h)) return false;
    let old = null;
    if (c.width && c.height && c._drawn) {
      old = document.createElement('canvas'); old.width = c.width; old.height = c.height;
      old.getContext('2d').drawImage(c, 0, 0);
    }
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    if (old) g.drawImage(old, 0, 0, w, h);
    return true;
  }
  function clearCanvas(c) { fitCanvas(c); c._drawn = false; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); }

  function render() {
    const frames = S.pending; S.pending = [];
    for (const f of frames) drawColumn(f);
    const f = frames[frames.length - 1];
    if (!f) return;
    // readouts
    if (f.target) {
      $('targetVal').textContent = f.target.range.toFixed(2) + ' m';
      $('targetSub').textContent = 'strength ×' + f.target.strength.toFixed(0);
    } else { $('targetVal').textContent = '—'; $('targetSub').textContent = f.signalOk === false ? 'no sonar signal' : 'no motion'; }
    const snr = f.snrDb;
    $('snrVal').textContent = snr.toFixed(0) + ' dB';
    const bar = $('snrBar');
    bar.style.width = Math.max(2, Math.min(100, (snr / 80) * 100)) + '%';
    bar.style.background = snr < 15 ? 'var(--bad)' : snr < 55 ? 'var(--mid)' : 'var(--good)';
    $('snrSub').textContent = snr < 15 ? 'no sonar signal' : snr < 55 ? 'weak: raise volume' : 'good';
    if (frames.some((x) => x.breath)) drawBreath(S.lastBreath);
    updateDiag();
    $('rowCount').textContent = S.rows.length ? `(${S.rows.length})` : '';
    $('exportBtn').disabled = !S.rows.length;
  }

  function drawColumn(f) {
    const c = $('heat');
    fitCanvas(c);
    if (!S.info) return;
    c._drawn = true;
    const g = c.getContext('2d'), W = c.width, H = c.height;
    const col = Math.max(2, Math.round(W / 240));
    g.drawImage(c, -col, 0);
    const vals = S.mode === 'motion' ? f.motion : f.mag;
    const nb = vals.length, maxR = S.info.maxRange;
    // dB scale anchored on the noise floor (median) so empty space stays dark
    let mx = -200;
    const db = new Float32Array(nb), lo0 = S.mode === 'motion' ? S.info.minRange : 0.15, inRange = [];
    for (let b = 0; b < nb; b++) {
      db[b] = 20 * Math.log10(vals[b] + 1e-9);
      if (S.info.binRange[b] >= lo0) { inRange.push(db[b]); if (db[b] > mx) mx = db[b]; }
    }
    const floor = SonarDSP.median(inRange) + 3;
    S.floorDb = S.floorDb == null ? floor : S.floorDb + 0.05 * (floor - S.floorDb);
    S.colMax = Math.max(mx, S.colMax - 0.05, S.floorDb + 15);
    const top = S.colMax, span = Math.max(15, top - S.floorDb);
    const img = g.createImageData(col, H);
    for (let y = 0; y < H; y++) {
      const r = maxR * (1 - y / H);
      const b = Math.min(nb - 1, Math.max(0, Math.round((r / maxR) * nb - 0.5)));
      let v = (db[b] - (top - span)) / span;
      if (S.mode === 'motion' && S.info.binRange[b] < S.info.minRange) v *= 0.3;
      const i = Math.max(0, Math.min(255, Math.round(v * 255)));
      for (let x = 0; x < col; x++) {
        const p = (y * col + x) * 4;
        img.data[p] = LUT[i * 3]; img.data[p + 1] = LUT[i * 3 + 1]; img.data[p + 2] = LUT[i * 3 + 2]; img.data[p + 3] = 255;
      }
    }
    g.putImageData(img, W - col, 0);
    const yOf = (r) => H * (1 - r / maxR);
    if (f.target) { g.fillStyle = '#fff'; g.fillRect(W - col, yOf(f.target.range) - 2, col, 4); }
    const br = S.lockRange != null ? S.lockRange : (S.lastBreath && S.lastBreath.rate != null ? S.lastBreath.range : null);
    if (br != null) { g.fillStyle = '#39c5cf'; g.fillRect(W - col, yOf(br) - 1, col, 2); }
    if (S.info.minRange) { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(W - col, yOf(S.info.minRange), col, 1); }
  }

  function drawAxis() {
    const ax = $('axis'); ax.innerHTML = '';
    const maxR = S.info.maxRange;
    for (let r = 0; r <= maxR; r++) {
      const s = document.createElement('span');
      s.textContent = r + ' m';
      s.style.top = (100 * (1 - r / maxR)) + '%';
      if (r === 0) s.style.transform = 'translateY(-100%)';
      if (r === maxR) s.style.transform = 'translateY(0)';
      ax.appendChild(s);
    }
  }

  function drawBreath(b) {
    const c = $('wave'); fitCanvas(c);
    const g = c.getContext('2d'), W = c.width, H = c.height;
    g.fillStyle = '#0d1117'; g.fillRect(0, 0, W, H);
    if (!b) return;
    const w = b.wave, n = w.length;
    let mx = 1e-9; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(w[i]));
    g.strokeStyle = '#30363d'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, H / 2); g.lineTo(W, H / 2); g.stroke();
    g.strokeStyle = b.rate != null ? '#39c5cf' : '#6e7681'; g.lineWidth = 2 * (window.devicePixelRatio || 1);
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * W, y = H / 2 - (w[i] / mx) * (H * 0.42);
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    g.fillStyle = '#8b949e'; g.font = `${11 * (window.devicePixelRatio || 1)}px -apple-system, sans-serif`;
    g.fillText(`±${mx.toFixed(1)} ${b.units}  ·  last ${b.windowSec.toFixed(0)} s`, 6, 14 * (window.devicePixelRatio || 1));
    if (b.rate != null) {
      $('breathVal').textContent = b.rate.toFixed(1);
      $('breathSub').textContent = `breaths/min @ ${b.range.toFixed(2)} m`;
    } else {
      $('breathVal').textContent = '—';
      $('breathSub').textContent = b.quality > 0.1 ? 'signal too weak or unsteady' : 'no breathing pattern';
    }
    $('breathMeta').textContent = `${b.range.toFixed(2)} m · SNR ${b.snrDb.toFixed(0)} dB`;
    const q = Math.max(0, Math.min(1, b.quality / 0.5));
    $('qBar').style.width = q * 100 + '%';
    $('qBar').style.background = b.rate != null ? 'var(--good)' : 'var(--mid)';
    $('qVal').textContent = b.quality.toFixed(2);
  }

  function updateDiag() {
    if (!$('diagCard').open) return;
    const d = [];
    const add = (k, v) => d.push(`<dt>${k}</dt><dd>${v}</dd>`);
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    if (S.ctx) {
      add('AudioContext sampleRate', S.ctx.sampleRate + ' Hz');
      add('baseLatency / outputLatency', `${((S.ctx.baseLatency || 0) * 1000).toFixed(1)} / ${((S.ctx.outputLatency || 0) * 1000).toFixed(1)} ms`);
      add('context state', S.ctx.state);
    }
    add('input path', S.inputPath || '—');
    if (S.applied) {
      add('applied mic settings', esc(JSON.stringify(S.applied)));
      if (S.applied.echoCancellation !== false) add('⚠ echo cancellation', 'not confirmed off: iOS may be cancelling the sonar signal itself');
    }
    if (S.track) add('mic label', esc(S.track.label || '(none)'));
    if (S.info) {
      add('band', `${S.info.f0}–${S.info.f1} Hz, N=${S.info.N}, chirp ${CHIRP_S * 1000} ms`);
      add('frame rate', S.info.frameRate.toFixed(2) + ' profiles/s');
      add('range resolution', `${(S.info.rangeResolution * 100).toFixed(1)} cm theoretical (~${(S.info.rangeResolution * 140).toFixed(0)} cm with window); lag step ${(S.info.lagStep * 1000).toFixed(1)} mm`);
      add('max unambiguous range', (S.info.N / S.info.fs * 343 / 2).toFixed(2) + ' m');
    }
    add('frames processed', S.frames);
    add('audio chunks received', S.audioChunks);
    if (S.lastStats) {
      const st = S.lastStats;
      add('dropped samples / gaps', `${st.droppedSamples} / ${st.gaps}`);
      add('direct-path re-locks', st.relocks);
      add('DSP time per frame', st.procMs.toFixed(2) + ' ms');
      add('mic RMS / peak', `${st.micRmsDb.toFixed(1)} dBFS / ${st.micPeak.toFixed(3)}${st.micPeak > 0.98 ? ' ⚠ clipping, lower volume' : ''}`);
    }
    if (S.lastFrame) add('direct-path lag (block offset)', S.lastFrame.lag0);
    add('wake lock', S.wakeLock ? 'held' : ('wakeLock' in navigator ? 'not held' : 'unsupported'));
    add('user agent', esc(navigator.userAgent));
    $('diag').innerHTML = d.join('');
  }


  // ------------------------------------------------------------------ radar view
  // Range-only: the person is drawn on an arc at the measured distance.
  const R = { state: 'none', range: null, conf: 0, trail: [], shown: null, label: '' };
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function updateRadarState(f) {
    const b = S.lastBreath, now = f.t;
    const breathing = b && b.rate != null;
    if (f.signalOk === false) { setR('nosignal', null, 0); R.trail = []; return; }
    if (f.target) R.trail.push({ t: now, r: f.target.range });
    // stationary = the tracked range has stayed within 15 cm for the last 3 s
    const recent = R.trail.filter((p) => now - p.t <= 3);
    const span = recent.length ? Math.max(...recent.map((p) => p.r)) - Math.min(...recent.map((p) => p.r)) : 1;
    const stationary = recent.length > 2 * (S.info ? S.info.frameRate : 20) && span < 0.15;
    const bConf = b ? Math.min(1, b.quality / 0.5) : 0;
    if (f.target) {
      const conf = Math.max(0, Math.min(1, (f.target.strength - 2.8) / 15));
      if (stationary && breathing && Math.abs(f.target.range - b.range) < 0.4) setR('breathing', b.range, Math.max(conf, bConf));
      else if (stationary) setR('still', f.target.range, conf);
      else setR('moving', f.target.range, conf);
    } else if (breathing) setR('breathing', b.range, bConf);
    else setR('none', null, 0);
    while (R.trail.length && now - R.trail[0].t > 4) R.trail.shift();
    if (R.trail.length && now < R.trail[R.trail.length - 1].t) R.trail = [];
  }
  function setR(state, range, conf) {
    R.state = state; R.range = range; R.conf = conf;
    const b = S.lastBreath;
    R.label = state === 'moving' ? `Moving · ${range.toFixed(2)} m`
      : state === 'breathing' ? `Still, breathing ${b.rate.toFixed(0)}/min · ${range.toFixed(2)} m`
      : state === 'still' ? `Present, still · ${range.toFixed(2)} m`
      : state === 'nosignal' ? 'No sonar signal: uncover the bottom speaker, raise the volume'
      : 'No one detected';
  }

  function drawPerson(g, x, y, s, walking, phase, color) {
    g.save(); g.translate(x, y); g.strokeStyle = color; g.fillStyle = color;
    g.lineWidth = s * 0.13; g.lineCap = 'round';
    g.beginPath(); g.arc(0, -s * 0.85, s * 0.15, 0, Math.PI * 2); g.fill();      // head
    g.beginPath(); g.moveTo(0, -s * 0.68); g.lineTo(0, -s * 0.3); g.stroke();      // body
    const sw = walking ? Math.sin(phase) * 0.35 : 0.12;
    const limb = (ax, ay, ang, len) => { g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + Math.sin(ang) * len, ay + Math.cos(ang) * len); g.stroke(); };
    const arm = walking ? sw : 0.35;
    limb(0, -s * 0.62, arm, s * 0.3); limb(0, -s * 0.62, -arm, s * 0.3);            // arms
    limb(0, -s * 0.3, -sw, s * 0.32); limb(0, -s * 0.3, sw, s * 0.32);               // legs
    g.restore();
  }

  function drawRadar(ts) {
    const c = $('radar'); fitCanvas(c);
    const g = c.getContext('2d'), W = c.width, H = c.height, dpr = W / c.clientWidth;
    const maxR = S.info ? S.info.maxRange : 5;
    const cx = W / 2, cy = H - 18 * dpr, rad = Math.min(W / 2 - 12 * dpr, H - 34 * dpr);
    const px = (r) => (r / maxR) * rad;
    const a0 = Math.PI * 1.08, a1 = Math.PI * 1.92; // upper fan
    g.fillStyle = '#0a0f14'; g.fillRect(0, 0, W, H);
    // rings + labels
    g.font = `${11 * dpr}px -apple-system, sans-serif`; g.textAlign = 'center';
    for (let r = 1; r <= maxR; r++) {
      g.strokeStyle = 'rgba(57,197,207,.18)'; g.lineWidth = dpr;
      g.beginPath(); g.arc(cx, cy, px(r), a0, a1); g.stroke();
      g.fillStyle = 'rgba(139,148,158,.8)'; g.fillText(r + ' m', cx + px(r) * Math.cos(a0), cy + px(r) * Math.sin(a0) + 14 * dpr);
    }
    // blind zone (direct path)
    if (S.info) { g.fillStyle = 'rgba(255,255,255,.05)'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, px(S.info.minRange), a0, a1); g.fill(); }
    // sweep (decorative, only while running)
    if (S.running && !reduceMotion) {
      const ang = a0 + ((ts / 2500) % 1) * (a1 - a0);
      const grd = g.createLinearGradient(cx, cy, cx + rad * Math.cos(ang), cy + rad * Math.sin(ang));
      grd.addColorStop(0, 'rgba(57,197,207,.0)'); grd.addColorStop(1, 'rgba(57,197,207,.35)');
      g.strokeStyle = grd; g.lineWidth = 2 * dpr;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)); g.stroke();
    }
    // trail of recent distances
    const tNow = R.trail.length ? R.trail[R.trail.length - 1].t : 0;
    for (let i = 0; i < R.trail.length; i += 4) {
      const p = R.trail[i], age = (tNow - p.t) / 4;
      g.strokeStyle = `rgba(245,125,21,${0.18 * (1 - age)})`; g.lineWidth = 1.5 * dpr;
      g.beginPath(); g.arc(cx, cy, px(p.r), a0, a1); g.stroke();
    }
    // the person: arc band at the distance + icon
    if (R.range != null) {
      R.shown = R.shown == null ? R.range : R.shown + 0.25 * (R.range - R.shown);
      const col = R.state === 'moving' ? '#f57d15' : '#39c5cf';
      let pr = px(R.shown);
      if (R.state === 'breathing' && !reduceMotion && S.lastBreath && S.lastBreath.rate != null) pr += Math.sin((ts / 1000) * 2 * Math.PI * S.lastBreath.rate / 60) * 2 * dpr;
      const band = Math.max(4 * dpr, px(0.12));
      g.strokeStyle = col; g.globalAlpha = 0.25 + 0.5 * R.conf; g.lineWidth = band;
      g.beginPath(); g.arc(cx, cy, pr, a0, a1); g.stroke(); g.globalAlpha = 1;
      const s = 46 * dpr, iy = cy - pr - band / 2 - 2 * dpr;
      drawPerson(g, cx, iy + s * 0.32, s, R.state === 'moving', ts / 180, '#fff');
    } else R.shown = null;
    // phone
    g.fillStyle = '#e6edf3'; g.fillRect(cx - 9 * dpr, cy - 2 * dpr, 18 * dpr, 12 * dpr);
    g.fillStyle = '#8b949e'; g.fillText('phone', cx, cy - 6 * dpr);
    // labels
    const st = $('radarState');
    st.textContent = S.running ? R.label || 'warming up…' : 'idle';
    $('cBar').style.width = (R.conf * 100) + '%';
    $('cBar').style.background = R.state !== 'moving' ? 'var(--cyan)' : R.conf > 0.5 ? 'var(--good)' : 'var(--mid)';
    $('cVal').textContent = R.range != null ? Math.round(R.conf * 100) + '%' : '';
    if (S.running) kickRadar();
  }
  function kickRadar() {
    if (R.loop) return;
    R.loop = true;
    requestAnimationFrame((t) => { R.loop = false; drawRadar(t); });
  }

  // ------------------------------------------------------------------ UI state
  function setStatus(t, cls) { const s = $('status'); s.textContent = t; s.className = 'pill' + (cls ? ' ' + cls : ''); }
  function setRunningUI(on) {
    $('recBtn').hidden = !(on && !S.demo);
    if (!on) { S.rec = null; $('recBtn').disabled = false; $('recBtn').textContent = 'Record 10 s for analysis'; }
    if (!on) { setR('none', null, 0); R.trail = []; }
    kickRadar();
    const btn = $('startBtn');
    btn.textContent = on ? 'Stop' : 'Start sensing';
    btn.classList.toggle('stop', on);
    $('activeBar').hidden = !on;
    $('activeBar').classList.toggle('demo', on && S.demo);
    $('activeText').textContent = S.demo ? 'DEMO: synthetic data, microphone off' : 'SENSING ACTIVE: microphone + ultrasound on';
    $('demoBtn').textContent = on && S.demo ? 'Stop demo' : 'Demo (no mic)';
    $('demoBtn').disabled = on && !S.demo;
    setStatus(on ? (S.demo ? 'demo' : 'sensing') : 'idle', on ? (S.demo ? 'demo' : 'on') : '');
    document.title = (on ? '● ' : '') + 'Home Sonar';
    if (!on) { $('targetVal').textContent = '—'; $('targetSub').textContent = 'stopped'; }
    updateDiag();
  }
  function showError(msg, soft) { const e = $('errorBox'); e.textContent = msg; e.hidden = false; e.style.borderColor = soft ? 'var(--mid)' : ''; }
  function hideError() { $('errorBox').hidden = true; }


  // ------------------------------------------------------------------ raw recording for offline analysis
  const REC_S = 10;
  function startRecording() {
    if (!S.running || S.demo || S.rec) return;
    const fs = S.ctx.sampleRate;
    S.rec = { buf: new Float32Array(Math.round(fs * REC_S)), n: 0, fs, startedAt: new Date() };
    $('recBtn').disabled = true;
    $('recBtn').textContent = `Recording… ${REC_S} s (keep doing what you're testing)`;
  }
  function recordChunk(data) {
    const r = S.rec, k = Math.min(data.length, r.buf.length - r.n);
    r.buf.set(data.subarray(0, k), r.n); r.n += k;
    const left = Math.ceil((r.buf.length - r.n) / r.fs);
    $('recBtn').textContent = `Recording… ${left} s (keep doing what you're testing)`;
    if (r.n >= r.buf.length) { S.rec = null; finishRecording(r); }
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
  async function finishRecording(r) {
    const stamp = r.startedAt.toISOString().replace(/[:.]/g, '-');
    const meta = {
      app: 'home-sonar', recordedAt: r.startedAt.toISOString(), seconds: REC_S, sampleRate: r.fs,
      band: S.info ? [S.info.f0, S.info.f1] : null, N, chirpMs: CHIRP_S * 1000, volume: +$('vol').value,
      inputPath: S.inputPath, appliedMicSettings: S.applied, micLabel: S.track && S.track.label,
      baseLatency: S.ctx && S.ctx.baseLatency, outputLatency: S.ctx && S.ctx.outputLatency,
      lastSnrDb: S.lastFrame && S.lastFrame.snrDb, stats: S.lastStats, userAgent: navigator.userAgent,
    };
    const files = [
      new File([wavFloat32(r.buf, r.fs)], `home-sonar-${stamp}.wav`, { type: 'audio/wav' }),
      new File([JSON.stringify(meta, null, 2)], `home-sonar-${stamp}.json`, { type: 'application/json' }),
    ];
    $('recBtn').disabled = false; $('recBtn').textContent = 'Record 10 s for analysis';
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files, title: 'Home Sonar recording' }); return; }
      catch (e) { if (e.name === 'AbortError') return; }
    }
    for (const f of files) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f); a.download = f.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  }

  // ------------------------------------------------------------------ CSV export
  async function exportCsv() {
    const head = 't_s,wall_time_iso,direct_snr_db,mic_rms_dbfs,target_m,target_strength,breath_range_m,breath_bpm,breath_quality,breath_snr_db';
    const meta = S.info ? `# home-sonar fs=${S.info.fs} band=${S.info.f0}-${S.info.f1}Hz N=${S.info.N} source=${S.inputPath}\n` : '';
    const csv = meta + head + '\n' + S.rows.map((r) => r.join(',')).join('\n') + '\n';
    const name = `home-sonar-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    const file = new File([csv], name, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ------------------------------------------------------------------ events
  $('startBtn').addEventListener('click', () => (S.running ? stop() : start()));
  $('demoBtn').addEventListener('click', () => (S.running && S.demo ? stop() : startDemo()));
  $('exportBtn').addEventListener('click', exportCsv);
  $('recBtn').addEventListener('click', startRecording);
  $('vol').addEventListener('input', () => {
    $('volVal').textContent = $('vol').value + '%';
    if (S.gain && S.ctx) S.gain.gain.setTargetAtTime(volume(), S.ctx.currentTime, 0.02);
  });
  $('band').addEventListener('change', () => { $('customBand').hidden = $('band').value !== 'custom'; reconfigureBand(); });
  ['f0', 'f1'].forEach((id) => $(id).addEventListener('change', reconfigureBand));
  $('fallbackBtn').addEventListener('click', () => { $('band').value = '16000-18000'; $('fallbackBanner').hidden = true; reconfigureBand(); S.fallbackShown = true; });
  $('modeMotion').addEventListener('click', () => setMode('motion'));
  $('modeEcho').addEventListener('click', () => setMode('echo'));
  function setMode(m) { S.mode = m; $('modeMotion').classList.toggle('on', m === 'motion'); $('modeEcho').classList.toggle('on', m === 'echo'); S.colMax = -40; S.floorDb = null; }
  $('heat').addEventListener('click', (e) => {
    if (!S.info) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const r = S.info.maxRange * (1 - (e.clientY - rect.top) / rect.height);
    setLock(Math.max(S.info.minRange, Math.min(S.info.maxRange, r)));
  });
  $('unlockBtn').addEventListener('click', () => setLock(null));
  $('resetBgBtn').addEventListener('click', () => { if (S.worker) S.worker.postMessage({ type: 'resetBackground' }); });
  function setLock(r) {
    S.lockRange = r;
    if (S.worker) S.worker.postMessage({ type: 'lock', range: r });
    $('unlockBtn').hidden = r == null;
    $('lockInfo').textContent = r == null ? 'Tap the map to pick a distance for breathing (auto otherwise)' : `Breathing locked at ${r.toFixed(2)} m`;
  }
  $('diagCard').addEventListener('toggle', updateDiag);
  window.addEventListener('resize', () => { fitCanvas($('heat')); drawBreath(S.lastBreath); });

  clearCanvas($('heat')); clearCanvas($('wave'));
  kickRadar();
  if (!window.isSecureContext) showError('This page must be served over HTTPS for microphone access.');
  updateDiag();
})();
