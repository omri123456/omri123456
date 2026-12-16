// אווירות: המארח בוחר אמנים שהוא רוצה לשמוע, והאווירות שלהם קובעות מה נכנס לתור.
// iTunes מסמן כמעט כל שיר ישראלי "Israeli" או "World", ולכן הסיווג הישראלי הולך לפי האמן.
// לאמנים מחו"ל יש גם התאמה כללית לפי ז'אנר ושנה, כי אי אפשר לרשום את כולם.
// השיוך הוא נקודת התחלה: המארח מתקן אותו כשהוא מאשר או חוסם אמן.

const VIBES = [
  {
    id: 'israeli_classic', label: 'רוק ופופ ישראלי קלאסי',
    artists: [
      ['משינה', 'Mashina'], ['כוורת', 'Kaveret'], ['תיסלם', 'Tislam'], ['גזוז', 'Gazoz'],
      ['אריק איינשטיין', 'Arik Einstein'], ['שלום חנוך', 'Shalom Hanoch'], ['שלמה ארצי', 'Shlomo Artzi'],
      ['טיפקס', 'Teapacks'], ['אתניקס', 'Ethnix'], ['יהודית רביץ', 'Yehudit Ravitz'], ['מתי כספי', 'Matti Caspi'],
      ['אהוד בנאי', 'Ehud Banai'], ['ברי סחרוף', 'Berry Sakharof'], ['החברים של נטשה', 'Hachaverim Shel Natasha'],
      ['ריטה', 'Rita'], ['שלמה גרוניך', 'Shlomo Gronich'],
    ],
  },
  {
    id: 'singalong', label: 'שירה בציבור',
    artists: [
      ['נעמי שמר', 'Naomi Shemer'], ['חוה אלברשטיין', 'Chava Alberstein'], ['יהורם גאון', 'Yehoram Gaon'],
      ['הגשש החיוור', 'HaGashash HaHiver'], ['להקת הנח"ל', 'Lehakat HaNahal'], ['אילנית', 'Ilanit'],
      ['שושנה דמארי', 'Shoshana Damari'],
    ],
  },
  {
    id: 'mizrahi_classic', label: 'מזרחית קלאסית',
    artists: [
      ['זוהר ארגוב', 'Zohar Argov'], ['חיים משה', 'Haim Moshe'], ['אבנר גדסי', 'Avner Gadassi'],
      ['אהובה עוזרי', 'Ahuva Ozeri'], ['מרגלית צנעני', 'Margalit Tzanani'], ['ישי לוי', 'Ishay Levi'],
      ['אביהו מדינה', 'Avihu Medina'], ['דקלון', 'Daklon'], ['עפרה חזה', 'Ofra Haza'],
    ],
  },
  {
    id: 'mizrahi_now', label: 'ים תיכוני עכשווי',
    artists: [
      ['עומר אדם', 'Omer Adam'], ['אושר כהן', 'Osher Cohen'], ['אודיה', 'Odeya'], ['אייל גולן', 'Eyal Golan'],
      ['עדן בן זקן', 'Eden Ben Zaken'], ['משה פרץ', 'Moshe Peretz'], ['שרית חדד', 'Sarit Hadad'],
      ['דודו אהרון', 'Dudu Aharon'], ['פאר טסי', 'Peer Tasi'], ['עדן חסון', 'Eden Hason'], ['מרגי', 'Margi'],
      ['ליאור נרקיס', 'Lior Narkis'], ['קובי פרץ', 'Kobi Peretz'], ['איתי לוי', 'Itay Levi'],
    ],
  },
  {
    id: 'israeli_pop_now', label: 'פופ ישראלי עכשווי',
    artists: [
      ['נועה קירל', 'Noa Kirel'], ['סטטיק ובן אל', 'Static & Ben El'], ['נטע', 'Netta'], ['אגם בוחבוט', 'Agam Buhbut'],
      ['אנה זק', 'Anna Zak'], ['יובל דיין', 'Yuval Dayan'], ['עידן עמדי', 'Idan Amedi'],
    ],
  },
  {
    id: 'israeli_hiphop', label: 'היפ הופ ישראלי',
    artists: [
      ['טונה', 'Tuna'], ['רביד פלוטניק', 'Ravid Plotnik'], ['הדג נחש', 'Hadag Nahash'], ['סאבלימינל', 'Subliminal'],
      ['שאנן סטריט', 'Shaanan Streett'], ['ג\'ימבו ג\'יי', 'Jimbo J'],
    ],
  },
  {
    id: 'intl_pop_now', label: 'פופ בינלאומי עכשווי', foreign: { genres: ['pop', 'rnb', 'latin'], minYear: 2010 },
    artists: [['Dua Lipa'], ['The Weeknd'], ['Billie Eilish'], ['Harry Styles'], ['Sabrina Carpenter'], ['Ed Sheeran'], ['Bad Bunny']],
  },
  {
    id: 'intl_hiphop', label: 'היפ הופ בינלאומי', foreign: { genres: ['hiphop'] },
    artists: [['Drake'], ['Kendrick Lamar'], ['Eminem'], ['Travis Scott']],
  },
  {
    id: 'dance', label: 'דאנס / אלקטרוני', foreign: { genres: ['electronic'] },
    artists: [['Avicii'], ['Calvin Harris'], ['David Guetta'], ['Daft Punk']],
  },
  {
    id: 'throwback', label: 'להיטים בינלאומיים 70–90', foreign: { genres: ['pop', 'rock', 'rnb'], maxYear: 1999 },
    artists: [['Queen'], ['Michael Jackson'], ['ABBA'], ['Whitney Houston'], ['Bon Jovi']],
  },
  {
    id: 'intl_rock', label: 'רוק בינלאומי', foreign: { genres: ['rock'], minYear: 1990 },
    artists: [['Coldplay'], ['Nirvana'], ['Imagine Dragons'], ['Arctic Monkeys']],
  },
];

const BY_ID = Object.fromEntries(VIBES.map((v) => [v.id, v]));
const HEBREW = /[֐-׿]/;

const norm = (s) => String(s || '')
  .normalize('NFKD').replace(/[֑-ׇ]/g, '') // ניקוד וטעמים
  .toLowerCase().replace(/[׳'`"״]/g, '').replace(/\s+/g, ' ').trim();

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// גבול מילה, כולל ו' החיבור בעברית ("סטטיק ובן אל").
function hasName(text, name) {
  const n = norm(name);
  if (!n) return false;
  return new RegExp(`(^|[^\\p{L}]|[^\\p{L}]ו)${escRe(n)}($|[^\\p{L}])`, 'u').test(` ${text} `);
}

const ARTISTS = VIBES.flatMap((v) => v.artists.map(([he, en]) => ({ name: he, en: en || he, vibe: v.id })));

// כל האמנים שמוזכרים בשם האמן של השיר (שיתופי פעולה מחזירים כמה).
function artistsIn(artistText) {
  const t = norm(artistText);
  return ARTISTS.filter((a) => hasName(t, a.name) || hasName(t, a.en));
}

// האווירות של שיר. ריק = לא יודעים.
function vibesOf(song) {
  const found = new Set(artistsIn(song.artist).map((a) => a.vibe));
  const israeli = found.size > 0 || HEBREW.test(`${song.artist} ${song.title}`) || /israel/i.test(song.genreRaw || '');
  if (!israeli && song.genre) {
    for (const v of VIBES) {
      const f = v.foreign;
      if (!f || !f.genres.includes(song.genre)) continue;
      if (song.year && f.minYear && song.year < f.minYear) continue;
      if (song.year && f.maxYear && song.year > f.maxYear) continue;
      if (!song.year && (f.minYear || f.maxYear)) continue;
      found.add(v.id);
    }
  }
  return [...found];
}

// המארח בחר אמנים: אילו אווירות זה פותח.
function vibesFromArtists(names) {
  const set = new Set();
  for (const n of names || []) for (const a of artistsIn(n)) set.add(a.vibe);
  return [...set];
}

// האם האמן של השיר נמצא ברשימה (מכיר גם את השם השני: "אייל גולן" = "Eyal Golan").
function matchesList(artistText, list) {
  if (!list?.length) return null;
  const t = norm(artistText);
  const direct = list.find((n) => hasName(t, n));
  if (direct) return direct;
  for (const a of artistsIn(artistText)) {
    const hit = list.find((n) => norm(n) === norm(a.name) || norm(n) === norm(a.en));
    if (hit) return hit;
  }
  return null;
}

module.exports = { VIBES, BY_ID, ARTISTS, vibesOf, vibesFromArtists, artistsIn, matchesList, norm };
