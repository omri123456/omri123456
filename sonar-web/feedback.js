/*
 * feedback.js: haptics, short sounds and spoken guidance. Sounds stay under
 * 1.2 kHz, far from the chirp. Speech uses only voices stored on the device.
 */
(function () {
  'use strict';
  const Fx = window.Fx = {
    sounds: false, haptics: true, ctx: null, // ctx: the engine's audio context while it runs
    tap() { this.buzz(8); },
    buzz(p) {
      if (!this.haptics) return;
      if (navigator.vibrate) { try { navigator.vibrate(p); } catch (_) {} return; }
      // iOS has no vibration API. Toggling a native switch gives a light tick on
      // recent versions and does nothing on others.
      if (!this.sw) { this.sw = document.createElement('label'); this.sw.setAttribute('aria-hidden', 'true'); this.sw.style.cssText = 'position:fixed;left:-99px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'; const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; this.sw.append(i); document.body.append(this.sw); }
      try { this.sw.click(); } catch (_) {}
    },
    play(name, force) {
      if (!this.sounds && !force) return;
      const notes = { lock: [[587, 0], [880, 0.08]], lost: [[587, 0], [392, 0.1]], step: [[660, 0]], go: [[660, 0], [990, 0.12]], done: [[523, 0], [659, 0.11], [784, 0.22]], bad: [[330, 0], [262, 0.16]] }[name]; if (!notes) return;
      let c = this.ctx; if (!c || c.state !== 'running') { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; c = this.own = this.own || new AC(); if (c.state !== 'running') c.resume().catch(() => {}); }
      for (const [f, at] of notes) { const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + 0.02 + at; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.setTargetAtTime(0, t + 0.06, 0.06); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.5); }
    },
    say(text) {
      const s = window.speechSynthesis; if (!s) return; const v = s.getVoices().filter((x) => x.localService && /^en/i.test(x.lang)); if (!v.length) return; // never a network voice
      s.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = v.find((x) => x.default) || v[0]; u.lang = u.voice.lang; s.speak(u);
    },
    hush() { if (window.speechSynthesis) window.speechSynthesis.cancel(); },
  };
})();
