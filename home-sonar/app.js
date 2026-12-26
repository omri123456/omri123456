/*
 * app.js: the shell. Wires engine → model → the visible mode, and owns the mode
 * switcher, dock, settings and messages. Switching modes never touches the engine.
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const App = window.App = {
    load(k) { try { return localStorage.getItem('home-sonar:' + k); } catch (_) { return null; } },
    save(k, v) { try { localStorage.setItem('home-sonar:' + k, v); } catch (_) {} },
    // Segmented control: buttons with data-v
    seg(el, value, on) {
      const set = (v) => { for (const b of el.children) b.setAttribute('aria-pressed', b.dataset.v === v); };
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { set(b.dataset.v); on(b.dataset.v); } });
      set(value); return set;
    },
  };
  const MODES = ['radar', 'signal', 'dashboard', 'hologram'];
  const model = new SonarModel.SensorModel(SonarDSP.median);
  let mode = null, views, snrLog = [], fallbackAsked = false;

  const engine = new AcousticEngine({
    run(r) {
      if (r === 'idle') model.stop(); else model.reset(r, performance.now());
      if (r === 'live' || r === 'demo') { snrLog = []; fallbackAsked = false; hide('fallback'); if (views) views.signal.clear(); }
      paintRun(); Anim.wake();
    },
    init(info) { model.setInfo(info); },
    frame(f, stats, latency, lab) {
      model.pushFrame(f, stats, performance.now(), latency);
      views.signal.feed(f, lab); checkSignal(f); Anim.wake();
    },
    error(msg, soft) { say(msg, soft); },
    rec(left) { $('recBtn').textContent = left == null ? 'Record 10 s of raw audio' : `Recording, ${left} s left`; $('recBtn').disabled = left != null || engine.run !== 'live'; },
  });

  // ---------------------------------------------------------------- messages
  const hide = (id) => { $(id).hidden = true; };
  function say(msg, soft) { $('noteText').textContent = msg; $('note').dataset.tone = soft ? 'warn' : 'bad'; $('note').hidden = false; }
  function checkSignal(f) {
    if (fallbackAsked || engine.run !== 'live') return;
    snrLog.push(f.snrDb); if (f.t < 5) return;
    fallbackAsked = true;
    if (SonarDSP.median(Float32Array.from(snrLog)) < 15 && engine.settings.f0 >= 18000) $('fallback').hidden = false;
  }

  // ---------------------------------------------------------------- run state
  function paintRun() {
    const r = engine.run, on = r === 'live' || r === 'demo', b = $('startBtn');
    document.body.dataset.run = r;
    b.textContent = on ? 'Stop' : r === 'starting' ? 'Cancel' : 'Start sensing';
    $('active').hidden = r === 'idle';
    $('activeText').textContent = r === 'demo' ? 'Demo: synthetic data, microphone off' : r === 'starting' ? 'Starting' : 'Sensing active: microphone and ultrasound on';
    document.title = r === 'live' ? '● Sensing · Home Sonar' : 'Home Sonar';
    $('recBtn').disabled = r !== 'live'; $('bgBtn').disabled = !on; $('demoBtn2').textContent = r === 'demo' ? 'Stop demo' : 'Run demo';
    $('csvBtn').disabled = !on && !engine.rows.length;
    if (on) hide('note');
  }
  const toggleDemo = () => { if (engine.run === 'demo') engine.stop(); else { hide('note'); engine.startDemo(); } $('sheet').close(); };
  $('startBtn').onclick = () => { if (engine.run === 'idle') { hide('note'); engine.start(); } else engine.stop(); };
  $('demoBtn').onclick = toggleDemo; $('demoBtn2').onclick = toggleDemo;
  $('noteX').onclick = () => hide('note'); $('fbNo').onclick = () => hide('fallback');
  $('fbYes').onclick = () => { hide('fallback'); $('band').value = '16000-18000'; applyBand(); };

  // ---------------------------------------------------------------- modes
  function setMode(m, instant) {
    if (!MODES.includes(m)) m = 'radar';
    if (m === mode) return;
    if (mode) views[mode].leave();
    const from = MODES.indexOf(mode), to = MODES.indexOf(m); mode = m;
    document.body.classList.toggle('instant', !!instant);
    MODES.forEach((k, i) => { const el = $('m-' + k); el.classList.toggle('on', k === m); el.dataset.side = i < to ? 'left' : i > to ? 'right' : ''; el.inert = k !== m; const t = $('t-' + k); t.setAttribute('aria-selected', k === m); t.tabIndex = k === m ? 0 : -1; });
    $('tabs').style.setProperty('--i', to); document.body.dataset.mode = m;
    App.save('mode', m); views[m].enter(from); Anim.show(views[m]);
  }
  $('tabs').addEventListener('click', (e) => { const t = e.target.closest('[role=tab]'); if (t) setMode(t.id.slice(2)); });
  $('tabs').addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return; const n = MODES[(MODES.indexOf(mode) + d + 4) % 4]; setMode(n); $('t-' + n).focus(); });

  // ---------------------------------------------------------------- settings
  const volOut = () => { $('volVal').textContent = $('vol').value + '%'; };
  $('vol').value = App.load('vol') || 15; volOut();
  const gainOf = () => Math.pow($('vol').value / 100, 2);
  engine.settings.volume = gainOf();
  $('vol').oninput = () => { volOut(); engine.setVolume(gainOf()); App.save('vol', $('vol').value); };
  function applyBand() {
    const v = $('band').value; $('custom').hidden = v !== 'custom';
    const [a, b] = v === 'custom' ? [+$('f0').value, +$('f1').value] : v.split('-').map(Number);
    if (!(a >= 1000 && b <= 23900 && b - a >= 500)) return say('Choose a band of at least 500 Hz, between 1,000 and 23,900 Hz.', true);
    try { engine.setBand(a, b); App.save('band', v === 'custom' ? `c${a}-${b}` : v); hide('note'); } catch (e) { say(e.message, true); }
  }
  const savedBand = App.load('band');
  if (savedBand) { if (savedBand[0] === 'c') { $('band').value = 'custom'; [$('f0').value, $('f1').value] = savedBand.slice(1).split('-'); } else $('band').value = savedBand; if (!$('band').value) $('band').value = '18000-20000'; applyBand(); }
  $('band').onchange = applyBand; $('f0').onchange = applyBand; $('f1').onchange = applyBand;
  $('recBtn').onclick = () => engine.record(); $('csvBtn').onclick = () => engine.exportCsv();
  $('bgBtn').onclick = () => { engine.resetBackground(); $('sheet').close(); };

  const sheet = $('sheet'); let diagTimer = 0;
  const diag = () => { const d = $('diag'); if (!$('diagBox').open) return; d.replaceChildren(...engine.diagnostics().flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; return [a, b]; })); };
  $('settingsBtn').onclick = () => { sheet.showModal(); diag(); diagTimer = setInterval(diag, 1000); };
  $('sheetX').onclick = () => sheet.close();
  sheet.addEventListener('close', () => clearInterval(diagTimer));
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  $('diagBox').addEventListener('toggle', diag);

  const dark = matchMedia('(prefers-color-scheme: light)');
  let theme = App.load('theme') || 'dark';
  function applyTheme() {
    document.documentElement.dataset.theme = theme === 'auto' ? (dark.matches ? 'light' : 'dark') : theme; Anim.readTheme();
    document.querySelector('meta[name=theme-color]').content = Anim.theme.bg;
    if (views) for (const k of MODES) views[k].resize();
  }
  App.seg($('theme'), theme, (v) => { theme = v; App.save('theme', v); applyTheme(); });
  dark.addEventListener('change', applyTheme);
  Anim.lowPower = App.load('low') === '1'; $('low').checked = Anim.lowPower;
  $('low').onchange = () => { Anim.lowPower = $('low').checked; App.save('low', Anim.lowPower ? '1' : '0'); for (const k of MODES) views[k].resize(); };

  // ---------------------------------------------------------------- boot
  applyTheme();
  views = { radar: new RadarView($('m-radar'), model), signal: new SignalView($('m-signal'), model, engine), dashboard: new DashboardView($('m-dashboard'), model), hologram: new HologramView($('m-hologram'), model) };
  model.subscribe((kind, s) => { if (kind === 'status') { const [a, b] = Fmt.status(s); $('sr').textContent = a + '. ' + b; Anim.wake(); } });
  setInterval(() => { if (engine.run !== 'idle') { model.tick(performance.now()); Anim.wake(); } }, 500);
  paintRun(); setMode(App.load('mode') || 'radar', true);
  App.engine = engine; App.model = model; App.views = views; App.setMode = setMode; // for tests and the console
})();
