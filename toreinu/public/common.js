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

T.meta = fetch('/api/meta').then((r) => r.json());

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

// אותה בדיקה כמו בשרת, כדי להראות לאורח מראש אם השיר יעבור. השרת הוא שמחליט.
T.check = (rules, song, genres) => {
  if (!rules) return { ok: true };
  if (rules.noExplicit && song.explicit) return { ok: false, reason: 'מילים בוטות' };
  if (rules.maxMinutes && song.durationSec > rules.maxMinutes * 60) return { ok: false, reason: `ארוך מ-${rules.maxMinutes} דק'` };
  if (song.year && rules.minYear && song.year < rules.minYear) return { ok: false, reason: `כאן רק מ-${rules.minYear}` };
  if (song.year && rules.maxYear && song.year > rules.maxYear) return { ok: false, reason: `כאן רק עד ${rules.maxYear}` };
  if (song.genre && rules.genres.length && !rules.genres.includes(song.genre)) {
    return { ok: false, reason: `${genres?.[song.genre] || song.genre} לא כאן` };
  }
  const unknown = (!song.year && (rules.minYear || rules.maxYear)) || (!song.genre && rules.genres.length) || (rules.noExplicit && song.explicit == null);
  if (rules.approval === 'all' || (unknown && rules.approval === 'unknown')) return { ok: true, approval: true };
  return { ok: true };
};

T.art = (song) => song.artwork
  ? `<div class="art"><img alt="" src="${T.esc(song.artwork)}" loading="lazy"></div>`
  : `<div class="art" aria-hidden="true">${T.esc((song.title || '?').trim()[0])}</div>`;

T.chips = (song, genres) => [
  song.year ? `<span class="chip">${song.year}</span>` : '',
  song.genre ? `<span class="chip">${T.esc(genres?.[song.genre] || song.genre)}</span>` : '',
  song.explicit ? '<span class="chip bad">בוטה</span>' : '',
  song.durationSec ? `<span class="chip">${T.fmt(song.durationSec)}</span>` : '',
  song.source === 'youtube' ? '<span class="chip">יוטיוב</span>' : '',
].join('');

T.rulesText = (r, genres) => {
  if (!r) return [];
  const out = [];
  if (r.minYear && r.maxYear) out.push(`שירים מ-${r.minYear} עד ${r.maxYear}`);
  else if (r.minYear) out.push(`שירים מ-${r.minYear} והלאה`);
  else if (r.maxYear) out.push(`שירים עד ${r.maxYear}`);
  if (r.genres.length) out.push(r.genres.map((g) => genres?.[g] || g).join(' · '));
  if (r.noExplicit) out.push('בלי מילים בוטות');
  if (r.maxMinutes) out.push(`עד ${r.maxMinutes} דקות לשיר`);
  out.push(`עד ${r.maxPerUser} שירים בתור לכל אחד`);
  if (r.approval === 'all') out.push('המארח מאשר כל שיר');
  return out;
};

// רשימת תוצאות חיפוש עם כפתור הוספה.
T.searchBox = ({ form, input, results, getRules, onAdd }) => {
  let last = [];
  const draw = (genres) => {
    if (!last.length) { results.innerHTML = '<li class="empty">לא נמצאו שירים</li>'; return; }
    results.innerHTML = last.map((s, i) => {
      const c = T.check(getRules(), s, genres);
      return `<li class="song">${T.art(s)}<div><div class="t">${T.esc(s.title)}</div><div class="a">${T.esc(s.artist)}</div>
        <div class="meta">${T.chips(s, genres)}${c.ok ? (c.approval ? '<span class="chip warn">באישור המארח</span>' : '') : `<span class="chip bad">✕ ${T.esc(c.reason)}</span>`}</div></div>
        <button class="${c.ok ? 'primary' : 'ghost'}" data-i="${i}" aria-label="הוספה לתור: ${T.esc(s.title)}">+ לתור</button></li>`;
    }).join('');
  };
  let genresCache = {};
  T.meta.then((m) => { genresCache = m.genres; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    results.innerHTML = '<li class="empty">מחפש…</li>';
    try {
      const data = await fetch(`/api/search?q=${encodeURIComponent(input.value)}`).then((r) => r.json());
      last = data.results || [];
      draw(genresCache);
      if (data.source === 'demo') T.toast('אין חיבור לחיפוש אמיתי: מוצג קטלוג הדגמה');
    } catch {
      results.innerHTML = '<li class="empty">החיפוש נכשל. נסו שוב</li>';
    }
  });
  results.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) onAdd(last[+b.dataset.i], b);
  });
  return { redraw: () => last.length && draw(genresCache) };
};
