// מילים לקריוקי, מ-LRCLIB (lrclib.net): מאגר פתוח, בלי מפתח, עם מילים מסונכרנות בפורמט LRC.
// המילים נאספות על ידי משתמשים. לגרסה מסחרית צריך מקור עם רישיון (למשל Musixmatch).
const cache = new Map();

// "[01:02.50] שורה" -> { t: 62.5, text: 'שורה' }
function parseLrc(lrc) {
  const lines = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) lines.push({ t: +m[1] * 60 + +m[2], text });
  }
  return lines.sort((a, b) => a.t - b.t);
}

function shape(rec, source) {
  if (!rec) return null;
  if (rec.instrumental) return { synced: false, lines: [], plain: '', instrumental: true, source };
  const lines = parseLrc(rec.syncedLyrics);
  if (lines.length) return { synced: true, lines, source };
  if (rec.plainLyrics) return { synced: false, lines: [], plain: rec.plainLyrics, source };
  return null;
}

async function get(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Toreinu prototype (shared music queue)' },
    signal: AbortSignal.timeout(6000),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// מילות הדגמה כלליות (לא מילים אמיתיות של אף שיר), כדי לראות את הקריוקי עובד בלי אינטרנט.
function demoLyrics(song) {
  const total = song.durationSec || 180;
  const words = ['זו שורת הדגמה', 'כאן יופיעו המילים', 'השורה הנוכחית מודגשת', 'וכולם שרים ביחד', 'עוד שורה לדוגמה', 'והפזמון חוזר'];
  const lines = [];
  for (let t = 4, i = 0; t < total - 2; t += 4, i++) lines.push({ t, text: `${words[i % words.length]} (${i + 1})` });
  return { synced: true, lines, source: 'demo' };
}

async function lyricsFor(song) {
  if (!song?.title) return null;
  if (cache.has(song.key)) return cache.get(song.key);
  let out = null;
  if (song.source === 'demo') out = demoLyrics(song);
  else {
    try {
      const q = new URLSearchParams({ track_name: song.title, artist_name: song.artist || '' });
      if (song.durationSec) q.set('duration', song.durationSec); // מוצא את הגרסה באורך הנכון
      out = shape(await get(`https://lrclib.net/api/get?${q}`), 'lrclib');
      if (!out) {
        // קישור יוטיוב: אין שם זמר נפרד, אז מחפשים לפי הכותרת כולה
        const list = await get(`https://lrclib.net/api/search?${new URLSearchParams({ q: `${song.artist || ''} ${song.title}`.trim() })}`);
        const best = (list || []).find((r) => r.syncedLyrics) || (list || [])[0];
        out = shape(best, 'lrclib');
      }
    } catch {
      return null; // לא שומרים במטמון: אולי הרשת תחזור
    }
  }
  cache.set(song.key, out);
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return out;
}

module.exports = { lyricsFor, parseLrc };
