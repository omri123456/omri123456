// כללי האווירה: מה מותר להכניס לתור בחדר מסוים.
const { BY_ID, vibesOf, vibesFromArtists, matchesList } = require('./vibes');

const GENRES = {
  pop: 'פופ',
  hiphop: 'היפ הופ / ראפ',
  rock: 'רוק',
  electronic: 'אלקטרוני / דאנס',
  mizrahi: 'מזרחית / ים תיכוני',
  israeli: 'ישראלי',
  rnb: 'R&B / סול',
  latin: 'לטיני',
  other: 'אחר',
};

// ממפה ז'אנר גולמי (למשל מ-iTunes) לקבוצה אחת שלנו.
function normalizeGenre(raw) {
  if (!raw) return null;
  const g = String(raw).toLowerCase();
  const map = [
    [/hip.?hop|rap|trap/, 'hiphop'],
    [/mizrahi|mediterr|מזרח|ים תיכונ|oriental|arabic/, 'mizrahi'],
    [/israel|ישראל|hebrew/, 'israeli'],
    [/electr|dance|house|techno|edm|trance/, 'electronic'],
    [/r&b|rnb|soul|funk/, 'rnb'],
    [/latin|reggaeton|urbano/, 'latin'],
    [/rock|metal|punk|grunge|alternative|indie/, 'rock'],
    [/pop/, 'pop'],
  ];
  for (const [re, key] of map) if (re.test(g)) return key;
  return 'other';
}

const DEFAULT_RULES = {
  minYear: null,
  maxYear: null,
  vibes: [],           // ריק = כל האווירות מותרות
  pickedArtists: [],   // האמנים שהמארח בחר במסך (מהם נגזרות האווירות)
  allowArtists: [],    // אמנים שהמארח אישר, גם מחוץ לאווירה
  blockArtists: [],    // אמנים שלא נכנסים בכלל
  noExplicit: false,
  maxPerUser: 2,
  maxMinutes: null,
  approval: 'unknown', // off | unknown (רק שירים בלי נתונים) | all
  skipPercent: 50,     // כמה אחוז מהנוכחים צריכים להצביע "דלג"
};

const PRESETS = {
  trip: { label: 'טיול / אוטובוס', rules: { pickedArtists: ['עומר אדם', 'נועה קירל', 'טונה', 'נעמי שמר', 'Dua Lipa'], noExplicit: true, maxPerUser: 2, maxMinutes: 6, approval: 'unknown' } },
  bar: { label: 'בר / מסעדה', rules: { pickedArtists: ['נועה קירל', 'עומר אדם', 'טונה', 'Dua Lipa', 'Drake', 'Avicii'], maxPerUser: 2, maxMinutes: 6, approval: 'unknown' } },
  party: { label: 'מסיבה', rules: { maxPerUser: 3, approval: 'off' } },
  car: { label: 'רכב', rules: { maxPerUser: 1, approval: 'off' } },
};

function rulesFor(mode) {
  const p = PRESETS[mode] || PRESETS.party;
  return sanitizeRules({ ...DEFAULT_RULES, ...p.rules });
}

// מנקה כללים שהגיעו מהלקוח.
function sanitizeRules(input) {
  const r = { ...DEFAULT_RULES };
  const year = (v) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n >= 1900 && n <= 2100 ? n : null;
  };
  const pos = (v, max) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, max) : null;
  };
  if (!input || typeof input !== 'object') return r;
  r.minYear = year(input.minYear);
  r.maxYear = year(input.maxYear);
  const names = (v) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim().slice(0, 60)).filter(Boolean))].slice(0, 200) : []);
  r.pickedArtists = names(input.pickedArtists);
  r.allowArtists = names(input.allowArtists);
  r.blockArtists = names(input.blockArtists);
  // האווירות נגזרות מהאמנים שנבחרו, ואפשר גם לסמן אווירה ישירות
  r.vibes = [...new Set([
    ...vibesFromArtists(r.pickedArtists),
    ...(Array.isArray(input.vibes) ? input.vibes.filter((v) => BY_ID[v]) : []),
  ])];
  r.noExplicit = !!input.noExplicit;
  r.maxPerUser = pos(input.maxPerUser, 20) || DEFAULT_RULES.maxPerUser;
  r.maxMinutes = pos(input.maxMinutes, 60);
  r.approval = ['off', 'unknown', 'all'].includes(input.approval) ? input.approval : 'unknown';
  r.skipPercent = pos(input.skipPercent, 100) || DEFAULT_RULES.skipPercent;
  return r;
}

// בודק שיר מול הכללים. מחזיר { ok, reason } או { ok, needsApproval, reason }.
function checkSong(rules, song) {
  const blocked = matchesList(song.artist, rules.blockArtists);
  if (blocked) return { ok: false, reason: `${blocked} לא מתנגן/ת כאן` };
  const allowed = matchesList(song.artist, rules.allowArtists);
  if (rules.noExplicit && song.explicit) {
    return { ok: false, reason: 'שירים עם מילים בוטות חסומים כאן' };
  }
  if (rules.maxMinutes && song.durationSec && song.durationSec > rules.maxMinutes * 60) {
    return { ok: false, reason: `ארוך מדי: עד ${rules.maxMinutes} דקות לשיר` };
  }
  const unknown = [];
  if (rules.minYear || rules.maxYear) {
    if (!song.year) unknown.push('שנה');
    else if (rules.minYear && song.year < rules.minYear) {
      return { ok: false, reason: `כאן שומעים שירים מ-${rules.minYear} והלאה (השיר מ-${song.year})` };
    } else if (rules.maxYear && song.year > rules.maxYear) {
      return { ok: false, reason: `כאן שומעים שירים עד ${rules.maxYear} (השיר מ-${song.year})` };
    }
  }
  if (rules.vibes.length && !allowed) {
    const sv = vibesOf(song);
    if (!sv.length) unknown.push('אווירה');
    else if (!sv.some((v) => rules.vibes.includes(v))) {
      return { ok: false, reason: `זה ${BY_ID[sv[0]].label}, והאווירה כאן: ${rules.vibes.map((v) => BY_ID[v].label).join(', ')}` };
    }
  }
  if (rules.noExplicit && song.explicit == null) unknown.push('תוכן בוטה');

  if (allowed && !unknown.length && rules.approval !== 'all') return { ok: true };
  if (rules.approval === 'all') return { ok: true, needsApproval: true, reason: 'המארח מאשר כל שיר' };
  if (unknown.length && rules.approval === 'unknown') {
    return { ok: true, needsApproval: true, reason: `חסר מידע (${unknown.join(', ')}), ממתין לאישור המארח` };
  }
  return { ok: true };
}

module.exports = { GENRES, PRESETS, DEFAULT_RULES, normalizeGenre, rulesFor, sanitizeRules, checkSong };
