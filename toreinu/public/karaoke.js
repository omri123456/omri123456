// תצוגת מילים מסונכרנות. big = מסך מלא אצל המארח (או על המסך של האוטובוס).
function Karaoke(el, { big = false } = {}) {
  let lyrics = null, songId = null, offset = 0, shown = -2;
  let anchor = null; // { t, at, playing }: הזמן האחרון שדווח, ומתי הגיע

  const esc = T.esc;
  const time = () => (anchor ? anchor.t + (anchor.playing ? (performance.now() - anchor.at) / 1000 : 0) + offset : null);

  function index(t) {
    const L = lyrics.lines;
    let i = -1;
    for (let k = 0; k < L.length; k++) { if (L[k].t <= t) i = k; else break; }
    return i;
  }

  function draw() {
    if (!lyrics) { el.innerHTML = `<p class="kmsg">${songId ? 'מחפש מילים…' : ''}</p>`; shown = -2; return; }
    if (lyrics.missing || (!lyrics.synced && !lyrics.plain)) {
      el.innerHTML = `<p class="kmsg">${lyrics.instrumental ? 'שיר בלי מילים 🎶' : 'לא נמצאו מילים לשיר הזה'}</p>`; shown = -2; return;
    }
    if (!lyrics.synced) {
      if (shown !== -3) el.innerHTML = `<p class="kmsg small">מילים בלי סנכרון</p><div class="kplain">${esc(lyrics.plain)}</div>`;
      shown = -3; return;
    }
    const t = time();
    if (t === null) { if (shown !== -4) el.innerHTML = '<p class="kmsg">מסתנכרן עם השיר…</p>'; shown = -4; return; }
    const i = index(t);
    if (i === shown) return;
    shown = i;
    const L = lyrics.lines;
    if (big) {
      const line = (k, cls) => `<div class="${cls}">${k >= 0 && k < L.length ? esc(L[k].text) || '♪' : '&nbsp;'}</div>`;
      el.innerHTML = line(i - 1, 'kprev') + line(i, 'kcur') + line(i + 1, 'knext') + line(i + 2, 'knext');
    } else {
      if (!el.querySelector('.klist')) {
        el.innerHTML = `<div class="klist">${L.map((l, k) => `<div data-k="${k}">${esc(l.text) || '♪'}</div>`).join('')}</div>`;
      }
      const box = el.querySelector('.klist');
      box.querySelectorAll('.on').forEach((x) => x.classList.remove('on'));
      const cur = box.querySelector(`[data-k="${i}"]`);
      if (cur) {
        cur.classList.add('on');
        box.scrollTo({ top: cur.offsetTop - box.clientHeight / 2 + cur.clientHeight / 2, behavior: 'smooth' });
      }
    }
  }

  setInterval(draw, 200);

  return {
    // now = השיר מהמצב של החדר
    setNow(now, off) {
      offset = off || 0;
      if ((now?.id || null) !== songId) { songId = now?.id || null; anchor = null; lyrics = null; el.innerHTML = ''; }
      const next = now?.lyrics || null;
      if (next !== null && JSON.stringify(next) !== JSON.stringify(lyrics)) { lyrics = next; el.innerHTML = ''; }
      shown = -2; draw();
    },
    pos(id, t, playing = true) {
      if (id !== songId) return;
      anchor = t === null ? null : { t, at: performance.now(), playing };
      if (t === null && lyrics?.synced) { lyrics = { ...lyrics, synced: false, plain: lyrics.lines.map((l) => l.text).join('\n') }; el.innerHTML = ''; }
    },
  };
}
