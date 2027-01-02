/*
 * SIGNAL mode: the raw material behind the detection. Everything plotted here
 * comes from the live microphone block or the detector's own echo profile.
 */
(function () {
  'use strict';
  const { Plot, HeatRing, fit, FONT } = Charts, SPEC_ROWS = 160, HIST_S = 60;
  const DEFS = [
    ['live', 'Live waveform', 'Microphone level, newest on the right', 'plot'],
    ['raw', 'Raw signal', 'One chirp period, aligned to the direct sound', 'plot'],
    ['filtered', 'Filtered signal', 'Same period, chirp band only', 'plot'],
    ['spectrum', 'Frequency spectrum', 'Shaded area is the chirp band', 'plot'],
    ['spectrogram', 'Spectrogram', 'Frequency over time, brighter is louder', 'heat'],
    ['echo', 'Echo detection', 'Echo strength by distance, with detected peaks', 'plot'],
    ['map', 'Range map', 'Distance over time. Tap to pin breathing to a distance', 'heat'],
  ];
  class SignalView {
    constructor(el, model, engine) {
      this.el = el; this.m = model; this.e = engine; this.cards = {}; this.seen = new Set(); this.frozen = false; this.dirty = true;
      this.pref = JSON.parse(App.load('signal') || '{}'); this.pref.hide = this.pref.hide || []; this.win = this.pref.win || 43; this.hist = this.pref.hist || 30;
      const list = el.querySelector('.plots'), chips = el.querySelector('.chips');
      const io = new IntersectionObserver((es) => { for (const x of es) x.isIntersecting ? this.seen.add(x.target.dataset.k) : this.seen.delete(x.target.dataset.k); this.dirty = true; Anim.wake(); }, { root: el });
      for (const [k, name, about, kind] of DEFS) {
        const card = document.createElement('article'); card.className = 'glass plot'; card.dataset.k = k;
        card.innerHTML = `<header><div><h3>${name}</h3><p>${about}</p></div><div class="tools">${k === 'map' ? '<button data-a="mode">Motion</button>' : ''}${k === 'spectrogram' ? '<button data-a="band">Full band</button>' : ''}${kind === 'plot' && k !== 'live' ? '<button data-a="out" aria-label="Zoom out">−</button><button data-a="in" aria-label="Zoom in">+</button>' : ''}</div></header><canvas></canvas>`;
        if (k === 'echo') card.insertAdjacentHTML('beforeend', '<table class="echo"><thead><tr><th>Distance</th><th>Time of flight</th><th>Level</th></tr></thead><tbody></tbody></table>');
        if (k === 'map') card.insertAdjacentHTML('beforeend', '<p class="pin"><span></span><button data-a="unpin" hidden>Back to automatic</button></p>');
        list.append(card);
        const chip = document.createElement('button'); chip.textContent = name; chip.setAttribute('aria-pressed', !this.pref.hide.includes(k)); chips.append(chip);
        card.hidden = this.pref.hide.includes(k);
        chip.onclick = () => { card.hidden = !card.hidden; chip.setAttribute('aria-pressed', !card.hidden); this.pref.hide = DEFS.map((d) => d[0]).filter((x) => this.cards[x].card.hidden); this.save(); };
        const c = { card, canvas: card.querySelector('canvas') }; this.cards[k] = c; io.observe(card);
        if (kind === 'plot') c.plot = new Plot(c.canvas, this.plotOpts(k, name));
        card.addEventListener('click', (ev) => { const b = ev.target.closest('[data-a]'); if (b) this.action(k, b.dataset.a, b); });
      }
      this.cards.map.canvas.addEventListener('click', (ev) => this.pin(ev));
      App.seg(el.querySelector('[data-seg=win]'), String(this.win), (v) => { this.win = +v; for (const k of ['raw', 'filtered']) this.cards[k].plot.view = null; this.save(); });
      App.seg(el.querySelector('[data-seg=hist]'), String(this.hist), (v) => { this.hist = +v; this.save(); });
      const fz = el.querySelector('.freeze'); fz.onclick = () => { this.frozen = !this.frozen; fz.setAttribute('aria-pressed', this.frozen); fz.textContent = this.frozen ? 'Resume' : 'Freeze'; if (!this.frozen) this.clear(); };
      this.stats = el.querySelector('.strip'); this.clear();
    }
    save() { this.pref.win = this.win; this.pref.hist = this.hist; App.save('signal', JSON.stringify(this.pref)); this.dirty = true; Anim.wake(); }
    plotOpts(k, label) {
      const ms = (v, f) => (f ? v.toFixed(2) + ' ms' : +v.toFixed(2) + ' ms'), amp = (v, f) => (f ? v.toFixed(4) : +v.toPrecision(2)), khz = (v, f) => (f ? v.toFixed(2) + ' kHz' : +v.toFixed(1) + ' k'), db = (v, f) => (f ? v.toFixed(0) + ' dB' : v);
      const o = {
        live: { yFmt: amp, xFmt: (v) => +v.toFixed(1) + ' s' },
        raw: { yFmt: amp, xFmt: ms, zoom: true, minSpan: 0.4 },
        filtered: { yFmt: amp, xFmt: ms, zoom: true, minSpan: 0.4, color: 'blue' },
        spectrum: { yFmt: db, xFmt: khz, zoom: true, minSpan: 0.5 },
        echo: { yFmt: db, xFmt: (v, f) => (f ? v.toFixed(2) : +v.toFixed(2)) + ' m', zoom: true, minSpan: 0.5, color: 'blue', fill: true },
      }[k];
      return Object.assign({ label, pad: 46 }, o);
    }
    action(k, a, b) {
      const p = this.cards[k].plot;
      if (a === 'in') p.zoom(2); else if (a === 'out') p.zoom(0.5);
      else if (a === 'mode') { this.echoMap = !this.echoMap; b.textContent = this.echoMap ? 'Echo' : 'Motion'; }
      else if (a === 'band') { this.bandOnly = !this.bandOnly; b.textContent = this.bandOnly ? 'Chirp band' : 'Full band'; }
      else if (a === 'unpin') this.setPin(null);
      this.dirty = true; Anim.wake();
    }
    pin(ev) {
      const i = this.m.s.info; if (!i || !this.mapBox) return;
      const [x, y, w, h] = this.mapBox, r = this.cards.map.canvas.getBoundingClientRect(), py = ev.clientY - r.top;
      if (ev.clientX - r.left < x || py > y + h) return;
      this.setPin(Math.max(i.minRange, Math.min(i.maxRange, i.maxRange * (1 - (py - y) / h))));
    }
    setPin(r) { this.e.setLock(r); this.dirty = true; Anim.wake(); }

    clear() {
      this.lab = null; this.env = { lo: [], hi: [] }; this.peak = { raw: 0.01, filtered: 0.01 }; this.mapTop = null; this.mapFloor = null; this.specFloor = null;
      this.clearSpec(); if (this.mMap) { this.mMap.clear(); this.eMap.clear(); }
      this.dirty = true;
    }
    enter() { this.e.setLab(true); this.clearSpec(); this.env = { lo: [], hi: [] }; this.dirty = true; }
    clearSpec() { if (this.spec) { this.spec.clear(); this.specBand.clear(); } }
    leave() { this.e.setLab(false); }
    resize() { this.dirty = true; Anim.wake(); }

    // Every frame, in any mode: keep the range map continuous (one column each).
    feed(f, lab) {
      const i = this.m.s.info; if (!i || this.frozen) return;
      const cols = Math.ceil(HIST_S * i.frameRate);
      if (!this.mMap || this.mMap.rows !== i.nBins || this.mMap.cols !== cols) { this.mMap = new HeatRing(cols, i.nBins); this.eMap = new HeatRing(cols, i.nBins); this.spec = new HeatRing(cols, SPEC_ROWS); this.specBand = new HeatRing(cols, SPEC_ROWS); }
      const dbs = (a) => Float32Array.from(a, (v) => 20 * Math.log10(v + 1e-9)), mo = dbs(f.motion), ec = dbs(f.mag), from = i.binRange.findIndex((r) => r >= i.minRange);
      let mx = -200; for (let b = from; b < mo.length; b++) if (mo[b] > mx) mx = mo[b];
      const fl = SonarDSP.median(mo, from) + 4;
      this.mapFloor = this.mapFloor == null ? fl : this.mapFloor + 0.05 * (fl - this.mapFloor);
      this.mapTop = Math.max(mx, (this.mapTop == null ? -200 : this.mapTop) - 0.05, this.mapFloor + 15);
      const span = this.mapTop - this.mapFloor;
      this.mMap.push((r) => (r < from ? 0 : (mo[r] - this.mapFloor) / span)); this.eMap.push((r) => (ec[r] + 70) / 70);
      if (lab) {
        this.lab = lab; this.frame = f; const x = lab.raw, q = x.length / 4;
        for (let k = 0; k < 4; k++) { let lo = 1, hi = -1; for (let j = k * q; j < (k + 1) * q; j++) { if (x[j] < lo) lo = x[j]; if (x[j] > hi) hi = x[j]; } this.env.lo.push(lo); this.env.hi.push(hi); }
        if (this.env.lo.length > cols * 4) { this.env.lo.splice(0, 400); this.env.hi.splice(0, 400); }
        const s = lab.spectrum, n = s.length, md = SonarDSP.median(s) + 5; this.specFloor = this.specFloor == null ? md : this.specFloor + 0.05 * (md - this.specFloor); const pick = (a, b) => (r) => { let m = -200; const i0 = Math.floor(a + (r / SPEC_ROWS) * (b - a)), i1 = Math.max(i0 + 1, Math.floor(a + ((r + 1) / SPEC_ROWS) * (b - a))); for (let j = i0; j < i1 && j < n; j++) if (s[j] > m) m = s[j]; return (m - this.specFloor) / 50; };
        const kHz = (i.fs / 2) / n; this.bandLo = Math.max(0, i.f0 - 1500); this.bandHi = Math.min(i.fs / 2, i.f1 + 1500);
        this.spec.push(pick(0, n)); this.specBand.push(pick(this.bandLo / kHz, this.bandHi / kHz));
      }
      this.dirty = true;
    }

    draw() {
      const s = this.m.s, run = s.run !== 'idle'; this.strip(s);
      if (!this.dirty) return run;
      this.dirty = false;
      const L = this.lab, i = s.info, none = run ? 'Waiting for the microphone' : 'Start sensing to see this', on = (k) => this.seen.has(k) && !this.cards[k].card.hidden;
      if (on('live')) { const n = this.env.lo.length, dt = i ? 1 / (i.frameRate * 4) : 1, a = Math.max(0, n - Math.round(this.hist / dt)); let p = 0.002; for (let j = a; j < n; j++) p = Math.max(p, this.env.hi[j], -this.env.lo[j]);
        this.cards.live.plot.set({ n, x: (j) => (j - n) * dt, y: (j) => this.env.hi[j], lo: (j) => this.env.lo[j], hi: (j) => this.env.hi[j], full: [-n * dt || -1, 0], y0: -p * 1.1, y1: p * 1.1, dense: true, empty: n ? null : none });
        if (n) { const pl = this.cards.live.plot; const v = [-this.hist, 0]; if (n * dt > this.hist) { if (!pl.view || pl.view[0] !== v[0]) { pl.view = v; pl.draw(); } } else pl.view = null; } }
      for (const k of ['raw', 'filtered']) if (on(k)) {
        const x = L && L[k], ms = i ? 1000 / i.fs : 1; let p = 0.0005; if (x) for (let j = 0; j < x.length; j++) { const v = Math.abs(x[j]); if (v > p) p = v; }
        this.peak[k] = Math.max(p, this.peak[k] * 0.97);
        const full = [-2, Math.min(this.win, x ? x.length * ms : 43) - 2];
        this.cards[k].plot.set({ n: x ? Math.round((full[1] + 2) / ms) : 0, x: (j) => j * ms - 2, y: (j) => x[j], full, y0: -this.peak[k] * 1.1, y1: this.peak[k] * 1.1, dense: true, empty: x ? null : none });
      }
      if (on('spectrum')) { const x = L && L.spectrum, df = i ? i.fs / 2 / 1024 / 1000 : 1; this.cards.spectrum.plot.set({ n: x ? x.length : 0, x: (j) => j * df, y: (j) => Math.max(-120, x[j]), full: [0, i ? i.fs / 2000 : 24], y0: -120, y1: 0, yt: [-120, -80, -40, 0], band: i && [i.f0 / 1000, i.f1 / 1000], dense: true, empty: x ? null : none }); }
      if (on('echo')) {
        const x = L && this.frame.mag, n = x ? x.length : 0, y = (j) => 20 * Math.log10(x[j] + 1e-9);
        this.cards.echo.plot.set({ n, x: (j) => i.binRange[j], y, full: [0, 5], y0: -90, y1: 0, yt: [-90, -60, -30, 0], noDot: true, empty: x ? null : none, marks: L ? L.echoes.map((e) => ({ x: e.range, y: e.db, label: Fmt.m(e.range) })) : [] });
        const tb = this.cards.echo.card.querySelector('tbody'), key = L ? L.echoes.map((e) => e.range.toFixed(2) + e.db.toFixed(0)).join() : '';
        if (tb.__k !== key) { tb.__k = key; const rows = (L ? L.echoes : []).map((e) => `<tr><td>${Fmt.m(e.range)}</td><td>${(e.tof * 1000).toFixed(2)} ms</td><td>${e.db.toFixed(0)} dB</td></tr>`);
          if (!rows.length) rows.push(`<tr><td colspan="3">${L ? 'No echo stands out from the noise' : none}</td></tr>`);
          while (rows.length < 6) rows.push('<tr><td colspan="3">&nbsp;</td></tr>'); // fixed height, so the graphs below never jump under a finger
          tb.innerHTML = rows.join(''); }
      }
      if (on('spectrogram')) { const b = this.bandOnly; this.heat('spectrogram', b ? this.specBand : this.spec, L ? null : none, b ? this.bandLo / 1000 || 16.5 : 0, b ? this.bandHi / 1000 || 21.5 : i ? i.fs / 2000 : 24, ' k'); }
      if (on('map')) this.mapBox = this.heat('map', this.echoMap ? this.eMap : this.mMap, this.mMap && this.mMap.n ? null : none, 0, i ? i.maxRange : 5, ' m', true);
      return run;
    }
    heat(k, ring, empty, v0, v1, unit, overlay) {
      const f = fit(this.cards[k].canvas, () => { this.dirty = true; Anim.wake(); }); if (!f) return;
      const { g, w, h } = f, T = Anim.theme, L = 46, B = 20, tp = 6, R = 10, W = w - L - R, H = h - tp - B, i = this.m.s.info, Y = (v) => tp + H * (1 - (v - v0) / (v1 - v0));
      g.clearRect(0, 0, w, h); g.fillStyle = '#040914'; g.fillRect(L, tp, W, H); g.font = FONT; g.textBaseline = 'middle';
      if (!empty && ring) { g.save(); g.beginPath(); g.rect(L, tp, W, H); g.clip(); ring.draw(g, L, tp, W, H, Math.round(this.hist * i.frameRate), 0, 1);
        if (overlay) this.overlay(g, L, W, Y); g.restore(); }
      g.fillStyle = T.muted; g.textAlign = 'right'; for (const v of Charts.ticks(v0, v1, 5)) g.fillText(+v.toFixed(1) + unit, L - 6, Math.max(tp + 6, Y(v)));
      g.textAlign = 'left'; g.fillText(`−${this.hist} s`, L, h - 8); g.textAlign = 'right'; g.fillText('now', w - R, h - 8);
      if (empty) { g.fillStyle = '#8fa6c4'; g.textAlign = 'center'; g.fillText(empty, L + W / 2, tp + H / 2); }
      return [L, tp, W, H];
    }
    overlay(g, L, W, Y) {
      const h = this.m.hist, s = this.m.s; g.strokeStyle = '#ffffff'; g.lineWidth = 2; g.beginPath(); let open = false;
      for (let i = 0; i < h.t.length; i++) { const age = s.t - h.t[i], v = h.range[i]; if (age > this.hist || v !== v) { open = false; continue; } const x = L + W * (1 - age / this.hist); open ? g.lineTo(x, Y(v)) : g.moveTo(x, Y(v)); open = true; }
      g.stroke();
      const pin = this.e.lockRange; if (pin != null) { g.setLineDash([5, 4]); g.beginPath(); g.moveTo(L, Y(pin)); g.lineTo(L + W, Y(pin)); g.stroke(); g.setLineDash([]); }
    }
    strip(s) {
      const el = this.stats.children, st = s.stats, i = s.info, live = s.run !== 'idle', T = s.target;
      const v = [[s.signal.snrDb != null ? s.signal.snrDb.toFixed(0) + ' dB' : '—'], [live && i ? i.fs / 1000 + ' kHz' : '—'], [T && !T.near ? ((2 * T.range) / 343 * 1000).toFixed(2) + ' ms' : '—'], [s.latencyMs != null ? s.latencyMs.toFixed(0) + ' ms' : '—'], [live && st ? st.procMs.toFixed(1) + ' ms' : '—']];
      v.forEach(([x], k) => Fmt.set(el[k].firstElementChild, x));
      const pin = this.e.lockRange, p = this.cards.map.card.querySelector('.pin'); Fmt.set(p.firstElementChild, pin == null ? 'Breathing distance: automatic' : `Breathing pinned to ${Fmt.m(pin)}`); p.lastElementChild.hidden = pin == null;
    }
  }
  window.SignalView = SignalView;
})();
