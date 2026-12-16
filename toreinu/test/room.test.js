const test = require('node:test');
const assert = require('node:assert');
const { Room } = require('../lib/room');
const { checkSong, rulesFor, normalizeGenre } = require('../lib/rules');

const song = (n, extra = {}) => ({ key: `s${n}`, title: `שיר ${n}`, artist: 'x', year: 2020, genre: 'pop', explicit: false, durationSec: 200, ...extra });

function room(mode = 'party') {
  const r = new Room('ABCD', mode);
  ['a', 'b', 'c'].forEach((u) => r.join(u, u));
  return r;
}

test('בר: שיר ישן נחסם עם סיבה ברורה', () => {
  const c = checkSong(rulesFor('bar'), song(1, { year: 1982 }));
  assert.equal(c.ok, false);
  assert.match(c.reason, /2012/);
});

test('טיול: מילים בוטות נחסמות, שיר בלי נתונים הולך לאישור', () => {
  const rules = rulesFor('trip');
  assert.equal(checkSong(rules, song(1, { explicit: true })).ok, false);
  const c = checkSong(rules, song(2, { explicit: null }));
  assert.equal(c.ok, true);
  assert.equal(c.needsApproval, true);
});

test('ז\'אנר מחוץ לרשימה נחסם', () => {
  const c = checkSong(rulesFor('bar'), song(1, { genre: 'rock' }));
  assert.equal(c.ok, false);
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
