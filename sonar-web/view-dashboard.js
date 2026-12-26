/* DASHBOARD mode: measured values as cards, their history as four plain charts. */
(function () {
  'use strict';
  const CARDS = [
    ['detection', 'Current detection'], ['distance', 'Estimated distance'], ['targets', 'Detected targets'], ['signal', 'Signal quality'],
    ['conf', 'Detection confidence'], ['motion', 'Motion status'], ['breath', 'Breathing estimate'], ['session', 'Session duration'],
  ];
  const age = (v) => (v === 0 ? 'now' : `${v < 0 ? '−' : ''}${Fmt.clock(Math.abs(v))}`);
  const CHARTS = [
    ['range', 'Distance over time', 'cyan', (v, f) => (f ? v.toFixed(2) : +v.toFixed(1)) + ' m'],
    ['snr', 'Signal quality over time', 'blue', (v, f) => v.toFixed(0) + (f ? ' dB' : '')],
    ['activity', 'Motion activity', 'cyan', (v, f) => v.toFixed(0) + (f ? ' dB over noise' : '')],
    ['breath', 'Breathing rate over time', 'blue', (v, f) => v.toFixed(f ? 1 : 0) + (f ? ' per min' : '')],
  ];
  class DashboardView {
    constructor(el, model) {
      this.el = el; this.m = model; this.win = +(App.load('dashWin') || 60); this.cards = {}; this.plots = {}; this.last = -9; this.force = true;
      const box = el.querySelector('.cards'), charts = el.querySelector('.charts');
      for (const [k, name] of CARDS) {
        const c = document.createElement('article'); c.className = 'glass card'; c.dataset.k = k;
        c.innerHTML = `<h3>${name}</h3><b>—</b><small></small>${k === 'signal' || k === 'conf' ? '<i class="meter"><i></i></i>' : ''}`;
        box.append(c); this.cards[k] = c;
      }
      const chart = (k, name, opts) => {
        const c = document.createElement('article'); c.className = 'glass plot'; c.innerHTML = `<header><h3>${name}</h3><output></output></header><canvas></canvas>`;
        charts.append(c); this.plots[k] = new Charts.Plot(c.querySelector('canvas'), Object.assign({ label: name, pad: 42 }, opts)); this.plots[k].out = c.querySelector('output');
      };
      for (const [k, name, color, yFmt] of CHARTS) chart(k, name, { color, yFmt, xFmt: age, fill: k === 'activity' });
      chart('wave', 'Breathing waveform', { color: 'cyan', yFmt: (v, f) => v.toFixed(1) + (f ? ' mm' : ''), xFmt: (v) => +v.toFixed(1) + ' s' });
      App.seg(el.querySelector('[data-seg=dash]'), String(this.win), (v) => { this.win = +v; App.save('dashWin', v); this.force = true; Anim.wake(); });
      this.list = el.querySelector('.events'); this.tip = el.querySelector('.insight-row'); this.tip.onclick = () => App.hub.open('insights');
    }
    enter() { this.force = true; }
    leave() {}
    resize() { this.force = true; Anim.wake(); }
    draw(now) {
      const s = this.m.s, run = s.run !== 'idle';
      if (!this.force && now - this.last < 0.24) return run; // history arrives at 4 Hz
      this.last = now; this.force = false;
      const st = Fmt.status(s), T = s.target, c = this.cards, off = run ? 'No target' : 'Not measuring';
      Fmt.stat(c.detection, st);
      Fmt.stat(c.distance, T ? [Fmt.m(T.range), T.held ? 'Holding last echo' : 'From the phone', 'good'] : ['—', s.last && run ? `Last ${Fmt.m(s.last.range)}` : off, 'off']);
      Fmt.stat(c.targets, s.movers == null ? [run && s.signal.ok ? '0' : '—', off, 'off'] : [String(s.movers), s.movers > 1 ? 'Apart in range; may be a reflection' : 'People side by side count as one', 'good']);
      Fmt.stat(c.signal, Fmt.signal(s)); Fmt.stat(c.conf, Fmt.conf(s));
      Fmt.stat(c.motion, T ? [{ moving: 'Moving', still: 'Still', breathing: 'Still' }[T.state], T.heading ? `${T.heading === 'closer' ? 'Closer' : 'Away'} at ${Math.abs(T.speed).toFixed(1)} m/s` : T.state === 'breathing' ? 'Breathing seen' : T.state === 'still' ? 'Holding position' : 'No clear direction', T.state === 'moving' ? 'warn' : 'good'] : ['—', off, 'off']);
      Fmt.stat(c.breath, Fmt.breath(s));
      Fmt.stat(c.session, [Fmt.clock(s.t), run ? (s.run === 'demo' ? 'Demo data' : 'Sensing') : s.t ? 'Last session' : 'Not started', run ? 'info' : 'off']);
      c.signal.querySelector('.meter i').style.transform = `scaleX(${s.signal.level})`; c.conf.querySelector('.meter i').style.transform = `scaleX(${T ? T.conf : 0})`;
      const top = run && App.insights && App.insights.list && App.insights.list[0]; Fmt.tone(this.tip, top ? top.tone : 'off'); Fmt.set(this.tip.children[0], top ? top.title : 'Insights'); Fmt.set(this.tip.children[1], top ? `${top.basis === 'measured' ? 'Measured' : 'Estimate'} · ${Math.round(top.conf * 100)}% confidence` : 'Explanations appear here while sensing');
      this.charts(s, run); this.events(s);
      return run;
    }
    charts(s, run) {
      const h = this.m.hist, n = h.t.length, a = Math.max(0, h.t.findIndex((t) => t >= s.t - this.win)), N = n - a, none = run ? 'Collecting data' : 'Start sensing to see this';
      for (const [k] of CHARTS) {
        const v = h[k]; let mx = -Infinity, any = 0, last = NaN;
        for (let i = a; i < n; i++) if (v[i] === v[i]) { any++; if (v[i] > mx) mx = v[i]; }
        if (n) last = v[n - 1];
        const y1 = { range: s.info ? s.info.maxRange : 5, snr: Math.max(80, Math.ceil(mx / 20) * 20), activity: Math.max(30, Math.ceil(mx / 10) * 10), breath: 30 }[k];
        this.plots[k].set({ n: N, x: (i) => h.t[a + i] - s.t, y: (i) => v[a + i], full: [-this.win, 0], y0: 0, y1, empty: any ? null : N ? { range: 'No target in this window', breath: 'No reliable breathing signal in this window' }[k] || none : none });
        Fmt.set(this.plots[k].out, last === last && run ? CHARTS.find((c) => c[0] === k)[3](last, true) : '');
      }
      const b = s.breath && s.breathRaw, w = b && b.wave, ok = w && w.length > 1; let p = 0.5; if (ok) for (const v of w) p = Math.max(p, Math.abs(v));
      this.plots.wave.set({ n: ok ? w.length : 0, x: (i) => (i - w.length + 1) / b.waveRate, y: (i) => w[i], full: [ok ? -(w.length - 1) / b.waveRate : -20, 0], y0: -p * 1.15, y1: p * 1.15, noDot: true, empty: ok ? null : run ? 'No reliable breathing signal' : none });
      Fmt.set(this.plots.wave.out, ok ? `quality ${Math.round(b.quality * 100)}%` : '');
    }
    events(s) {
      const E = this.m.events, key = E.length + ':' + (this.m.open ? Math.floor(s.t) : 'x') + (E[0] ? E[0].at : '');
      if (this.list.__k === key) return; this.list.__k = key;
      this.list.innerHTML = E.length ? '' : `<li class="none">${s.run === 'idle' && !s.t ? 'Detections will be listed here.' : 'No detections yet.'}</li>`;
      for (const e of E) {
        const li = document.createElement('li'), live = e === this.m.open; li.dataset.tone = live ? 'good' : 'off';
        const rg = e.max - e.min < 0.1 ? Fmt.m((e.min + e.max) / 2) : `${e.min.toFixed(2)}–${Fmt.m(e.max)}`;
        for (const [tag, x] of [['time', new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })], ['b', rg], ['span', live ? 'Now · ' + Fmt.clock(e.end - e.start) : Fmt.clock(Math.max(1, e.end - e.start))], ['small', `${Math.round(e.conf * 100)}% peak confidence${e.motion === 'machine' ? ' · machine-like' : ''}${e.breath ? ` · breathing ${e.breath.toFixed(0)}/min` : ''}`]]) { const n = document.createElement(tag); n.textContent = x; li.append(n); }
        this.list.append(li);
      }
    }
  }
  window.DashboardView = DashboardView;
})();
