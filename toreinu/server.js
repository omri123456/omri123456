// תורנו: שרת אחד שמגיש את המסכים ומחזיק את החדרים בזיכרון.
const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { Room, makeCode } = require('./lib/room');
const { GENRES, PRESETS, checkSong } = require('./lib/rules');
const { search, getSong, resolveVideo } = require('./lib/search');
const { VIBES, ARTISTS, vibesOf } = require('./lib/vibes');
const { lyricsFor } = require('./lib/lyrics');
const { artistImage } = require('./lib/images');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server);
const rooms = new Map();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.get('/r/:code', (req, res) => res.sendFile(path.join(__dirname, 'public', 'guest.html')));

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return 'localhost';
}

// הכתובת שתופיע בקוד ה-QR: לא localhost, כי הטלפונים של האורחים לא יגיעו אליה.
function publicBase(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  const host = req.get('host') || `localhost:${PORT}`;
  const fixed = host.replace(/^(localhost|127\.0\.0\.1)/, lanAddress());
  const proto = req.get('x-forwarded-proto') || req.protocol;
  return `${proto}://${fixed}`;
}

app.get('/api/meta', (req, res) => res.json({
  genres: GENRES,
  presets: PRESETS,
  youtubeKey: !!process.env.YOUTUBE_API_KEY,
  vibes: VIBES.map((v) => ({ id: v.id, label: v.label, artists: v.artists.map(([name, en]) => ({ name, en: en || name })) })),
}));

// תמונת אמן: מ-Deezer אם אפשר, אחרת עיגול עם ראשי תיבות.
app.get('/api/artist-image', async (req, res) => {
  const name = String(req.query.name || '').slice(0, 60);
  const known = ARTISTS.find((a) => a.name === name || a.en === name);
  const img = await artistImage(name, known?.en);
  if (img.url) return res.redirect(302, img.url);
  res.set('Cache-Control', 'public, max-age=3600').type('image/svg+xml').send(img.svg);
});

app.post('/api/rooms', (req, res) => {
  const code = makeCode(new Set(rooms.keys()));
  const room = new Room(code, req.body?.mode, req.body?.name);
  rooms.set(code, room);
  res.json({ code, hostKey: room.hostKey });
});

app.get('/api/rooms/:code/qr', async (req, res) => {
  const room = rooms.get(String(req.params.code).toUpperCase());
  if (!room) return res.status(404).json({ error: 'אין חדר כזה' });
  const url = `${publicBase(req)}/r/${room.code}`;
  res.json({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 480 }) });
});

app.get('/api/search', async (req, res) => {
  const out = await search(req.query.q);
  const room = rooms.get(String(req.query.room || '').toUpperCase());
  // כל תוצאה מגיעה עם האווירה שלה ועם התשובה "ייכנס / לא ייכנס ולמה" לפי כללי החדר
  res.json({
    ...out,
    results: out.results.map((song) => ({ ...song, vibes: vibesOf(song), verdict: room ? checkSong(room.rules, song) : { ok: true } })),
  });
});

// כל משתתף מקבל תצוגה משלו (ההצבעות שלו, השירים שלו).
function broadcast(room) {
  for (const id of io.sockets.adapter.rooms.get(room.code) || []) {
    const s = io.sockets.sockets.get(id);
    if (s) s.emit('state', room.view(s.data.userId, s.data.isHost));
  }
}

async function startNext(room) {
  const now = room.next();
  if (now) await resolveVideo(now.song);
  broadcast(room);
  if (!now) return;
  const lyrics = await lyricsFor(now.song);
  if (room.now === now) {
    now.lyrics = lyrics || { synced: false, lines: [], plain: '', missing: true };
    broadcast(room);
  }
}

io.on('connection', (socket) => {
  const reply = (cb, payload) => typeof cb === 'function' && cb(payload);
  const ctx = () => {
    const room = rooms.get(socket.data.code);
    return room ? { room, userId: socket.data.userId, isHost: socket.data.isHost } : null;
  };

  socket.on('join', ({ code, userId, name, hostKey } = {}, cb) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return reply(cb, { ok: false, reason: 'החדר לא נמצא. בדקו את הקוד' });
    if (!userId || typeof userId !== 'string') return reply(cb, { ok: false, reason: 'חסר מזהה' });
    socket.data = { code: room.code, userId: userId.slice(0, 64), isHost: hostKey === room.hostKey };
    room.join(socket.data.userId, socket.data.isHost ? name || 'המארח' : name);
    socket.join(room.code);
    reply(cb, { ok: true, isHost: socket.data.isHost });
    broadcast(room);
  });

  socket.on('add', async ({ key } = {}, cb) => {
    const c = ctx();
    const song = getSong(key);
    if (!c) return reply(cb, { ok: false, reason: 'לא מחובר לחדר' });
    if (!song) return reply(cb, { ok: false, reason: 'השיר לא נמצא, חפשו שוב' });
    const r = c.room.add(c.userId, song, c.isHost);
    reply(cb, { ok: r.ok, reason: r.reason, needsApproval: r.needsApproval });
    if (r.ok && !c.room.now && !r.needsApproval) return startNext(c.room);
    if (r.ok) broadcast(c.room);
  });

  socket.on('vote', ({ id, v } = {}) => {
    const c = ctx();
    if (c && c.room.vote(c.userId, id, v).ok) broadcast(c.room);
  });

  socket.on('skip', () => {
    const c = ctx();
    if (!c) return;
    const r = c.room.skipVote(c.userId);
    if (r.skipped) return startNext(c.room);
    if (r.ok) broadcast(c.room);
  });

  // פעולות מארח בלבד
  const host = (fn) => (data, cb) => {
    const c = ctx();
    if (!c || !c.isHost) return reply(cb, { ok: false, reason: 'רק המארח יכול' });
    fn(c.room, data || {});
    reply(cb, { ok: true });
  };
  socket.on('host:next', host((room) => startNext(room)));
  socket.on('host:ended', host((room, { id }) => {
    if (room.now && room.now.id === id) startNext(room); // רק אם זה עדיין אותו שיר
  }));
  socket.on('host:approve', host((room, { id }) => {
    room.approve(id);
    if (!room.now) startNext(room); else broadcast(room);
  }));
  socket.on('host:remove', host((room, { id }) => { room.remove(id); broadcast(room); }));
  socket.on('host:block', host((room, { id }) => {
    const wasNow = room.now?.id === id;
    if (room.blockArtist(id) && wasNow) startNext(room); else broadcast(room);
  }));
  socket.on('host:offset', host((room, { delta }) => {
    const d = Number(delta);
    if (Number.isFinite(d)) room.lyricsOffset = Math.max(-30, Math.min(30, Math.round((room.lyricsOffset + d) * 10) / 10));
    broadcast(room);
  }));
  // המארח מדווח איפה השיר נמצא (שניות), והאורחים מסנכרנים אליו את המילים.
  // null = אין זמן אמין (קטע של 30 שניות), אז המילים מוצגות בלי סנכרון.
  socket.on('host:pos', host((room, { id, t, playing }) => {
    if (room.now?.id !== id) return;
    socket.to(room.code).emit('pos', { id, t: Number.isFinite(t) ? t : null, playing: playing !== false });
  }));
  socket.on('host:mode', host((room, { mode }) => { room.setMode(mode); broadcast(room); }));
  socket.on('host:rules', host((room, { rules }) => { room.setRules(rules); broadcast(room); }));

  socket.on('disconnect', () => {
    const c = ctx();
    if (c) {
      c.room.leave(c.userId);
      broadcast(c.room);
    }
  });
});

// חדר בלי פעילות 12 שעות נמחק.
setInterval(() => {
  const cutoff = Date.now() - 12 * 3600 * 1000;
  for (const [code, room] of rooms) if (room.touched < cutoff && room.onlineCount() <= 1) rooms.delete(code);
}, 600000).unref();

server.listen(PORT, () => {
  console.log(`תורנו רץ:  http://localhost:${PORT}`);
  console.log(`מהטלפון באותה רשת:  http://${lanAddress()}:${PORT}`);
});
