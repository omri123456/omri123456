// חדר: התור, המשתתפים, ההצבעות והשיר שמתנגן.
const crypto = require('crypto');
const { rulesFor, sanitizeRules, checkSong, PRESETS } = require('./rules');
const { vibesOf, artistsIn, matchesList } = require('./vibes');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RECENT = 15; // שיר שהושמע ב-15 השירים האחרונים לא נכנס שוב

function makeCode(taken) {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!taken.has(c)) return c;
  }
}

class Room {
  constructor(code, mode, name) {
    this.code = code;
    this.hostKey = crypto.randomBytes(12).toString('hex');
    this.name = String(name || PRESETS[mode]?.label || 'חדר').slice(0, 40);
    this.mode = PRESETS[mode] ? mode : 'party';
    this.rules = rulesFor(this.mode);
    this.users = new Map(); // userId -> { name, online }
    this.items = [];        // כל השירים: queued | pending
    this.now = null;        // { ...item, startedAt, skips:Set }
    this.history = [];
    this.seq = 0;
    this.lyricsOffset = 0; // שניות: המארח מזיז את המילים כשהקליפ לא מתאים לגרסת האלבום
    this.createdAt = Date.now();
    this.touched = Date.now();
  }

  join(userId, name) {
    const u = this.users.get(userId) || { name: '', online: 0 };
    if (name) u.name = String(name).trim().slice(0, 24);
    if (!u.name) u.name = 'אורח';
    u.online++;
    this.users.set(userId, u);
    this.touched = Date.now();
    return u;
  }

  leave(userId) {
    const u = this.users.get(userId);
    if (u) u.online = Math.max(0, u.online - 1);
  }

  onlineCount() {
    let n = 0;
    for (const u of this.users.values()) if (u.online > 0) n++;
    return Math.max(n, 1);
  }

  setMode(mode) {
    if (!PRESETS[mode]) return;
    this.mode = mode;
    this.rules = rulesFor(mode);
  }

  setRules(r) {
    this.rules = sanitizeRules(r);
  }

  // הוספת שיר לתור, אחרי כל הבדיקות.
  add(userId, song, isHost = false) {
    this.touched = Date.now();
    if (!this.users.has(userId)) return { ok: false, reason: 'צריך להצטרף לחדר קודם' };
    const all = [...this.items, ...(this.now ? [this.now] : [])];
    if (all.some((i) => i.song.key === song.key)) return { ok: false, reason: 'השיר כבר בתור' };
    if (this.history.slice(-RECENT).some((h) => h.song.key === song.key)) {
      return { ok: false, reason: 'השיר הושמע ממש עכשיו, נסו משהו אחר' };
    }
    let check = { ok: true };
    if (!isHost) {
      const mine = this.items.filter((i) => i.userId === userId).length;
      if (mine >= this.rules.maxPerUser) {
        return { ok: false, reason: `כבר יש לך ${mine} שירים בתור (המקסימום ${this.rules.maxPerUser}). חכו שאחד יתנגן` };
      }
      check = checkSong(this.rules, song);
      if (!check.ok) return check;
    }
    const item = {
      id: `i${++this.seq}`,
      song,
      userId,
      addedAt: Date.now() + this.seq / 1000,
      status: check.needsApproval ? 'pending' : 'queued',
      votes: new Map(),
    };
    this.items.push(item);
    return { ok: true, item, needsApproval: !!check.needsApproval, reason: check.reason };
  }

  score(item) {
    let s = 0;
    for (const v of item.votes.values()) s += v;
    return s;
  }

  // סדר התור: הוגנות קודם (סבבים לפי משתמש), אחר כך הצבעות, אחר כך זמן הוספה.
  ordered() {
    const queued = this.items.filter((i) => i.status === 'queued').sort((a, b) => a.addedAt - b.addedAt);
    const round = new Map();
    // מי שהשיר שלו מתנגן עכשיו כבר קיבל את הסבב הנוכחי
    const seen = new Map(this.now ? [[this.now.userId, 1]] : []);
    for (const i of queued) {
      const n = seen.get(i.userId) || 0;
      round.set(i.id, n);
      seen.set(i.userId, n + 1);
    }
    return queued.sort(
      (a, b) => round.get(a.id) - round.get(b.id) || this.score(b) - this.score(a) || a.addedAt - b.addedAt,
    );
  }

  // סף להוצאת שיר מהתור או לדילוג: אחוז מהנוכחים, לפחות 2.
  threshold() {
    return Math.max(2, Math.ceil((this.onlineCount() * this.rules.skipPercent) / 100));
  }

  vote(userId, itemId, v) {
    const item = this.items.find((i) => i.id === itemId && i.status === 'queued');
    if (!item || !this.users.has(userId)) return { ok: false };
    v = v > 0 ? 1 : v < 0 ? -1 : 0;
    if (v === 0 || item.votes.get(userId) === v) item.votes.delete(userId);
    else item.votes.set(userId, v);
    // יותר "לא" מ"כן" בהפרש של הסף: השיר יוצא מהתור
    if (-this.score(item) >= this.threshold()) {
      this.items = this.items.filter((i) => i !== item);
      return { ok: true, removed: item };
    }
    return { ok: true };
  }

  skipVote(userId) {
    if (!this.now || !this.users.has(userId)) return { ok: false };
    if (this.now.skips.has(userId)) this.now.skips.delete(userId);
    else this.now.skips.add(userId);
    // הקורא מעביר לשיר הבא (השרת צריך גם להכין את הניגון שלו)
    if (this.now.skips.size >= this.threshold()) return { ok: true, skipped: true };
    return { ok: true };
  }

  // אישור שיר. אם האמן לא היה מוכר, המארח בעצם אמר "האמן הזה מתאים לכאן": זוכרים את זה,
  // והשירים הבאים שלו נכנסים בלי אישור.
  approve(itemId) {
    const item = this.items.find((i) => i.id === itemId && i.status === 'pending');
    if (!item) return false;
    item.status = 'queued';
    const artist = item.song.artist && String(item.song.artist).trim();
    if (artist && this.rules.vibes.length && !vibesOf(item.song).length && !matchesList(artist, this.rules.allowArtists)) {
      this.rules.allowArtists.push(artist.slice(0, 60));
    }
    return true;
  }

  // חסימת אמן: יוצא מהתור עכשיו ולא נכנס שוב.
  blockArtist(itemId) {
    const item = this.items.find((i) => i.id === itemId) || (this.now?.id === itemId ? this.now : null);
    if (!item?.song.artist) return false;
    const known = artistsIn(item.song.artist)[0];
    const name = known ? known.name : String(item.song.artist).trim().slice(0, 60);
    if (!this.rules.blockArtists.includes(name)) this.rules.blockArtists.push(name);
    this.rules.allowArtists = this.rules.allowArtists.filter((a) => a !== name);
    this.items = this.items.filter((i) => !matchesList(i.song.artist, [name]));
    return name;
  }

  remove(itemId) {
    const before = this.items.length;
    this.items = this.items.filter((i) => i.id !== itemId);
    return this.items.length !== before;
  }

  next() {
    if (this.now) {
      this.history.push({ song: this.now.song, userId: this.now.userId, at: Date.now() });
      if (this.history.length > 100) this.history.shift();
    }
    const [first] = this.ordered();
    if (!first) {
      this.now = null;
      return null;
    }
    this.items = this.items.filter((i) => i !== first);
    this.now = { ...first, startedAt: Date.now(), skips: new Set(), lyrics: null };
    return this.now;
  }

  // מה שכל משתתף רואה; המארח רואה גם שירים שממתינים לאישור.
  view(userId, isHost) {
    const nameOf = (id) => this.users.get(id)?.name || 'אורח';
    const pub = (i) => ({
      id: i.id,
      song: i.song,
      vibes: vibesOf(i.song),
      by: nameOf(i.userId),
      mine: i.userId === userId,
      score: this.score(i),
      myVote: i.votes.get(userId) || 0,
    });
    return {
      code: this.code,
      name: this.name,
      mode: this.mode,
      rules: this.rules,
      online: this.onlineCount(),
      threshold: this.threshold(),
      now: this.now && {
        id: this.now.id,
        song: this.now.song,
        by: nameOf(this.now.userId),
        startedAt: this.now.startedAt,
        skips: this.now.skips.size,
        mySkip: this.now.skips.has(userId),
        lyrics: this.now.lyrics,
      },
      lyricsOffset: this.lyricsOffset,
      queue: this.ordered().map(pub),
      pending: isHost
        ? this.items.filter((i) => i.status === 'pending').map(pub)
        : this.items.filter((i) => i.status === 'pending' && i.userId === userId).map(pub),
      history: this.history.slice(-10).reverse().map((h) => ({ song: h.song, by: nameOf(h.userId) })),
    };
  }
}

module.exports = { Room, makeCode };
