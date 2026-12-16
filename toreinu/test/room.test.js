const test = require('node:test');
const assert = require('node:assert');
const { Room } = require('../lib/room');
const { checkSong, rulesFor, sanitizeRules, normalizeGenre } = require('../lib/rules');
const { vibesOf } = require('../lib/vibes');
const { parseLrc } = require('../lib/lyrics');

const song = (n, extra = {}) => ({ key: `s${n}`, title: `שיר ${n}`, artist: 'x', year: 2020, genre: 'pop', explicit: false, durationSec: 200, ...extra });

function room(mode = 'party') {
  const r = new Room('ABCD', mode);
  ['a', 'b', 'c'].forEach((u) => r.join(u, u));
  return r;
}

test('בר: שיר מחוץ לאווירה נחסם עם סיבה ברורה', () => {
  const c = checkSong(rulesFor('bar'), song(1, { title: 'Bohemian Rhapsody', artist: 'Queen', year: 1975, genre: 'rock' }));
  assert.equal(c.ok, false);
  assert.match(c.reason, /האווירה כאן/);
});

test('טיול: מילים בוטות נחסמות, שיר בלי נתונים הולך לאישור', () => {
  const rules = rulesFor('trip');
  assert.equal(checkSong(rules, song(1, { explicit: true })).ok, false);
  const c = checkSong(rules, song(2, { explicit: null }));
  assert.equal(c.ok, true);
  assert.equal(c.needsApproval, true);
});

test('אווירה לפי אמן: בוחרים את אושר כהן, ועומר אדם נכנס ומשינה לא', () => {
  const rules = sanitizeRules({ pickedArtists: ['אושר כהן'] });
  assert.deepEqual(rules.vibes, ['mizrahi_now']);
  assert.equal(checkSong(rules, song(1, { artist: 'עומר אדם', genre: 'israeli' })).ok, true);
  assert.equal(checkSong(rules, song(2, { artist: 'Omer Adam & Arisa', genre: 'israeli' })).ok, true);
  assert.equal(checkSong(rules, song(3, { artist: 'משינה', genre: 'rock' })).ok, false);
  const unknown = checkSong(rules, song(4, { artist: 'זמר חדש', genre: 'israeli' }));
  assert.equal(unknown.needsApproval, true);
});

test('שיתוף פעולה עם ו\' החיבור, ובלי התאמות חלקיות', () => {
  assert.deepEqual(vibesOf(song(1, { artist: 'סטטיק ובן אל תבורי', genre: 'israeli' })), ['israeli_pop_now']);
  assert.deepEqual(vibesOf(song(2, { artist: 'פורטונה', genre: 'israeli' })), []); // לא "טונה"
});

test('אמן מחו"ל לפי ז\'אנר ושנה', () => {
  assert.ok(vibesOf(song(1, { title: 'New Song', artist: 'Someone New', genre: 'pop', year: 2023 })).includes('intl_pop_now'));
  assert.ok(vibesOf(song(2, { title: 'Old Song', artist: 'Someone Old', genre: 'pop', year: 1984 })).includes('throwback'));
});

test('אישור של אמן לא מוכר מלמד את החדר', () => {
  const r = room();
  r.setRules({ pickedArtists: ['אושר כהן'] });
  const first = r.add('a', song(1, { artist: 'זמר חדש', genre: 'israeli' }));
  assert.equal(first.needsApproval, true);
  r.approve(first.item.id);
  assert.equal(r.add('b', song(2, { artist: 'זמר חדש', genre: 'israeli' })).needsApproval, false);
});

test('חסימת אמן מוציאה את השירים שלו ולא נותנת להכניס עוד', () => {
  const r = room();
  const a = r.add('a', song(1, { artist: 'אייל גולן' }));
  r.add('b', song(2, { artist: 'אייל גולן ומשה פרץ' }));
  r.add('c', song(3, { artist: 'נועה קירל' }));
  assert.equal(r.blockArtist(a.item.id), 'אייל גולן');
  assert.deepEqual(r.ordered().map((i) => i.song.key), ['s3']);
  assert.equal(r.add('a', song(4, { artist: 'Eyal Golan' })).ok, false);
});

test('פענוח מילים מסונכרנות', () => {
  const lines = parseLrc('[00:12.50] שורה ראשונה\n[ti:x]\n[00:05.00][01:00.00] פזמון');
  assert.deepEqual(lines.map((l) => l.t), [5, 12.5, 60]);
  assert.equal(lines[1].text, 'שורה ראשונה');
});

test('התור הוגן: כל אחד מקבל שיר לפני שמישהו מקבל שני', () => {
  const r = room();
  r.add('a', song(1)); r.add('a', song(2)); r.add('b', song(3)); r.add('c', song(4));
  assert.deepEqual(r.ordered().map((i) => i.song.key), ['s1', 's3', 's4', 's2']);
});

test('מי שהשיר שלו מתנגן עכשיו מחכה לסבב הבא', () => {
  const r = room();
  r.add('a', song(1)); r.next();
  r.add('a', song(2)); r.add('b', song(3));
  assert.deepEqual(r.ordered().map((i) => i.song.key), ['s3', 's2']);
});

test('הצבעות מקדמות שיר בתוך הסבב', () => {
  const r = room();
  r.add('a', song(1)); r.add('b', song(2));
  const id = r.ordered()[1].id;
  r.vote('c', id, 1);
  assert.equal(r.ordered()[0].song.key, 's2');
});

test('מגבלת שירים לאדם', () => {
  const r = room('car');
  assert.equal(r.add('a', song(1)).ok, true);
  assert.equal(r.add('a', song(2)).ok, false);
  assert.equal(r.add('a', song(3), true).ok, true); // מארח לא מוגבל
});

test('אותו שיר לא נכנס פעמיים', () => {
  const r = room();
  r.add('a', song(1));
  assert.equal(r.add('b', song(1)).ok, false);
});

test('מספיק "לא" מוציא שיר מהתור, ומספיק "דלג" מדלג', () => {
  const r = room();
  r.add('a', song(1)); r.add('a', song(2));
  r.next();
  const id = r.ordered()[0].id;
  r.vote('b', id, -1);
  assert.equal(r.ordered().length, 1);
  assert.equal(r.vote('c', id, -1).removed?.id, id);
  assert.equal(r.skipVote('b').skipped, undefined);
  assert.equal(r.skipVote('c').skipped, true);
});

test('שיר שהושמע עכשיו לא חוזר מיד', () => {
  const r = room();
  r.add('a', song(1)); r.next(); r.next();
  assert.equal(r.add('b', song(1)).ok, false);
});

test('מיפוי ז\'אנרים', () => {
  assert.equal(normalizeGenre('Hip-Hop/Rap'), 'hiphop');
  assert.equal(normalizeGenre('Mediterranean'), 'mizrahi');
  assert.equal(normalizeGenre('K-Pop'), 'pop');
  assert.equal(normalizeGenre(null), null);
});
