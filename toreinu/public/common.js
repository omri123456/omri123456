// עזרים משותפים למסך המארח ולמסך האורח.
const T = {};

T.esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

T.store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* אין אחסון */ } },
};

T.userId = () => {
  let id = T.store.get('toreinu:uid');
  if (!id) {
    id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    T.store.set('toreinu:uid', id);
  }
  return id;
};

T.meta = fetch('/api/meta').then((r) => r.json()).then((m) => {
  m.vibeLabel = Object.fromEntries(m.vibes.map((v) => [v.id, v.label]));
  return m;
});
T.face = (name) => `/api/artist-image?name=${encodeURIComponent(name)}`;

T.fmt = (sec) => {
  if (!sec && sec !== 0) return '';
  sec = Math.max(0, Math.round(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

let toastTimer;
T.toast = (msg, bad) => {
  let el = document.querySelector('.toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.toggle('bad', !!bad);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3800);
};

T.art = (song) => song.artwork
  ? `<div class="art"><img alt="" src="${T.esc(song.artwork)}" loading="lazy"></div>`
  : `<div class="art" aria-hidden="true">${T.esc((song.title || '?').trim()[0])}</div>`;

T.chips = (song, meta, vibes) => [
  song.year ? `<span class="chip">${song.year}</span>` : '',
  vibes?.length ? `<span class="chip">${T.esc(meta?.vibeLabel?.[vibes[0]] || '')}</span>`
    : song.genre ? `<span class="chip">${T.esc(meta?.genres?.[song.genre] || song.genre)}</span>` : '',
  song.explicit ? '<span class="chip bad">בוטה</span>' : '',
  song.durationSec ? `<span class="chip">${T.fmt(song.durationSec)}</span>` : '',
  song.source === 'youtube' ? '<span class="chip">יוטיוב</span>' : '',
].join('');

T.rulesText = (r, meta) => {
  if (!r) return [];
  const out = [];
  if (r.minYear && r.maxYear) out.push(`שירים מ-${r.minYear} עד ${r.maxYear}`);
  else if (r.minYear) out.push(`שירים מ-${r.minYear} והלאה`);
  else if (r.maxYear) out.push(`שירים עד ${r.maxYear}`);
  if (r.vibes.length) out.push(`אווירה: ${r.vibes.map((v) => meta?.vibeLabel?.[v] || v).join(' · ')}`);
  if (r.blockArtists.length) out.push(`לא מתנגנים כאן: ${r.blockArtists.join(', ')}`);
  if (r.noExplicit) out.push('בלי מילים בוטות');
  if (r.maxMinutes) out.push(`עד ${r.maxMinutes} דקות לשיר`);
  out.push(`עד ${r.maxPerUser} שירים בתור לכל אחד`);
  if (r.approval === 'all') out.push('המארח מאשר כל שיר');
  return out;
};

// רשימת תוצאות חיפוש עם כפתור הוספה.
T.searchBox = ({ form, input, results, room, onAdd }) => {
  let last = [];
  const draw = (meta) => {
    if (!last.length) { results.innerHTML = '<li class="empty">לא נמצאו שירים</li>'; return; }
    results.innerHTML = last.map((s, i) => {
      const v = s.verdict || { ok: true };
      const c = { ok: v.ok, approval: v.needsApproval, reason: v.reason };
      return `<li class="song">${T.art(s)}<div><div class="t">${T.esc(s.title)}</div><div class="a">${T.esc(s.artist)}</div>
        <div class="meta">${T.chips(s, meta, s.vibes)}${c.ok ? (c.approval ? '<span class="chip warn">באישור המארח</span>' : '') : ''}</div>${c.ok ? '' : `<div class="why">✕ ${T.esc(c.reason)}</div>`}</div>
        <button class="${c.ok ? 'primary' : 'ghost'}" data-i="${i}" aria-label="הוספה לתור: ${T.esc(s.title)}">+ לתור</button></li>`;
    }).join('');
  };
  let metaCache = {};
  T.meta.then((m) => { metaCache = m; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    results.innerHTML = '<li class="empty">מחפש…</li>';
    try {
      const data = await fetch(`/api/search?q=${encodeURIComponent(input.value)}${room ? `&room=${room}` : ''}`).then((r) => r.json());
      last = data.results || [];
      draw(metaCache);
      if (data.source === 'demo') T.toast('אין חיבור לחיפוש אמיתי: מוצג קטלוג הדגמה');
    } catch {
      results.innerHTML = '<li class="empty">החיפוש נכשל. נסו שוב</li>';
    }
  });
  results.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) onAdd(last[+b.dataset.i], b);
  });
  return { redraw: () => last.length && draw(metaCache) };
};
