// תמונות אמנים: חיפוש אמן ב-Deezer (בלי מפתח), ואם אין, עיגול צבעוני עם ראשי תיבות.
const cache = new Map();
const COLORS = ['#ff5a7a', '#7b5cff', '#ffb02e', '#2ec4b6', '#e84393', '#3d8bfd', '#f06543', '#20bf6b'];

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function avatar(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const initials = name.split(/[\s&]+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('');
  const esc = (s) => s.replace(/[&<>"']/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="${COLORS[h % COLORS.length]}"/><text x="60" y="60" dy=".35em" text-anchor="middle" font-family="Rubik,Arial,sans-serif" font-weight="700" font-size="46" fill="#fff">${esc(initials)}</text></svg>`;
}

async function artistImage(name, en) {
  const key = name;
  if (cache.has(key)) return cache.get(key);
  let url = null;
  if (process.env.DEMO !== '1') {
    for (const q of [en, name].filter(Boolean)) {
      try {
        const res = await fetch(`https://api.deezer.com/search/artist?limit=5&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(4000) });
        const data = await res.json();
        const list = data.data || [];
        // עדיף אמן ששמו תואם בדיוק, אחרת הראשון (Deezer ממיין לפי פופולריות)
        const hit = list.find((a) => [norm(en), norm(name)].includes(norm(a.name))) || list[0];
        if (hit?.picture_medium && !/\/artist\/\/|images\/artist\/\//.test(hit.picture_medium)) { url = hit.picture_medium; break; }
      } catch { /* אין רשת */ }
    }
  }
  const out = url ? { url } : { svg: avatar(name) };
  if (url || process.env.DEMO === '1') cache.set(key, out); // כישלון רשת לא נשמר
  return out;
}

module.exports = { artistImage };
