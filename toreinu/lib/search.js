// חיפוש שירים. האפליקציה לא מארחת מוזיקה: היא מוצאת את השיר ואת הנתונים שלו
// (שנה, ז'אנר, תוכן בוטה, אורך) כדי לבדוק אותו מול כללי החדר, ומשאירה את הניגון
// לשירות שהמארח כבר משתמש בו.
//   1. קישור יוטיוב: שם השיר מ-oEmbed של יוטיוב (בלי מפתח), ניגון מלא אצל המארח.
//   2. חיפוש חופשי: iTunes Search API (בלי מפתח) נותן שנה, ז'אנר, תוכן בוטה ואורך.
//      עם YOUTUBE_API_KEY המארח מנגן את השיר המלא מיוטיוב; בלעדיו, קטע של 30 שניות.
//   3. אין אינטרנט: קטלוג הדגמה מקומי (בלי ניגון, רק טיימר).
const { normalizeGenre } = require('./rules');
const DEMO = require('./demo-catalog');

const cache = new Map(); // key -> song: השרת סומך רק על נתונים שהוא עצמו מצא

function remember(song) {
  cache.set(song.key, song);
  if (cache.size > 5000) cache.delete(cache.keys().next().value);
  return song;
}

function getSong(key) {
  return cache.get(key) || null;
}

async function fetchJson(url, ms = 5000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function youtubeId(text) {
  const m = String(text).match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  return m ? m[1] : null;
}

async function fromYoutubeLink(id) {
  let title = 'סרטון יוטיוב';
  let artist = '';
  try {
    const o = await fetchJson(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`);
    title = o.title || title;
    artist = o.author_name || '';
  } catch { /* נשאר עם השם הכללי */ }
  return remember({
    key: `yt:${id}`, source: 'youtube', title, artist, year: null, genre: null, explicit: null,
    durationSec: null, artwork: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, videoId: id, previewUrl: null,
  });
}

async function fromItunes(q) {
  const url = `https://itunes.apple.com/search?media=music&entity=song&limit=15&country=IL&term=${encodeURIComponent(q)}`;
  const data = await fetchJson(url);
  return (data.results || []).map((r) =>
    remember({
      key: `it:${r.trackId}`,
      source: 'itunes',
      title: r.trackName,
      artist: r.artistName,
      year: r.releaseDate ? new Date(r.releaseDate).getFullYear() : null,
      genre: normalizeGenre(r.primaryGenreName),
      genreRaw: r.primaryGenreName || null,
      explicit: r.trackExplicitness ? r.trackExplicitness === 'explicit' : null,
      durationSec: r.trackTimeMillis ? Math.round(r.trackTimeMillis / 1000) : null,
      artwork: r.artworkUrl100 || null,
      previewUrl: r.previewUrl || null,
      videoId: null,
    }),
  );
}

function fromDemo(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = DEMO.filter((s) => {
    const hay = `${s.title} ${s.artist} ${s.year} ${s.genre}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  return (words.length ? hits : DEMO).slice(0, 20).map((s) => remember({ ...s }));
}

async function search(q) {
  q = String(q || '').trim().slice(0, 120);
  const id = youtubeId(q);
  if (id) return { source: 'youtube', results: [await fromYoutubeLink(id)] };
  if (!q || process.env.DEMO === '1') return { source: 'demo', results: fromDemo(q) };
  try {
    const results = await fromItunes(q);
    if (results.length) return { source: 'itunes', results };
  } catch { /* אין רשת: עוברים לקטלוג ההדגמה */ }
  return { source: 'demo', results: fromDemo(q) };
}

// מוצא סרטון יוטיוב לשיר מ-iTunes, רק אם יש מפתח API (100 יחידות מכסה לחיפוש).
async function resolveVideo(song) {
  if (song.videoId || !process.env.YOUTUBE_API_KEY || song.source !== 'itunes') return song;
  try {
    const q = encodeURIComponent(`${song.artist} ${song.title}`);
    const data = await fetchJson(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=1&q=${q}&key=${process.env.YOUTUBE_API_KEY}`,
    );
    const vid = data.items?.[0]?.id?.videoId;
    if (vid) song.videoId = vid;
  } catch { /* נשארים עם הקטע של 30 שניות */ }
  return song;
}

module.exports = { search, getSong, resolveVideo, youtubeId };
