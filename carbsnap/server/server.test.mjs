import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { connect } from 'node:net';
import { createApp, securityHeaders } from './index.mjs';
import { candidatesFor, cleanItems } from '../src/domain/recognition.ts';
import { findFoods, recognize, talk } from './recognize.mjs';

const IMG = 'data:image/jpeg;base64,AAAA';
/** Answers with fixed replies, in order, and records the requests. */
const stub = (...replies) => {
  const calls = [];
  return { calls, beta: { messages: { parse: async (r) => (calls.push(r), replies.shift()) } } };
};
const ok = (parsed_output) => ({ stop_reason: 'end_turn', parsed_output });
const rice = { name_he: 'אורז לבן', name_en: 'white rice', search_he: ['אורז לבן מבושל'], grams: 150, grams_low: 145, grams_high: 200, confidence: 0.8 };

test('takes the food from the offered candidates', async () => {
  const id = candidatesFor(cleanItems([rice])[0], findFoods).find((f) => f.nameHe.includes('מבושל')).id;
  const c = stub(ok({ title_he: 'אורז', items: [rice], question_he: '' }), ok({ picks: [{ item: 0, food_id: id }] }));
  const r = await recognize(c, 'test-model', IMG);
  assert.equal(r.items[0].foodId, id);
  assert.equal(r.items[0].gramsLow, 120);
  assert.equal(r.items[0].gramsHigh, 200);
  assert.equal(c.calls.length, 2);
  assert.equal(c.calls[0].model, 'test-model');
});

test('an invented or missing match stays unmatched', async () => {
  for (const food_id of ['tz:999999999', 'none']) {
    const r = await recognize(stub(ok({ title_he: '', items: [rice], question_he: '' }), ok({ picks: [{ item: 0, food_id }] })), 'test-model', IMG);
    assert.equal(r.items[0].foodId, null);
  }
});

test('no food means one request and no items', async () => {
  const c = stub(ok({ title_he: '', items: [], question_he: '' }));
  assert.deepEqual((await recognize(c, 'test-model', IMG)).items, []);
  assert.equal(c.calls.length, 1);
});

test('refusals and schema failures are errors, not empty plates', async () => {
  for (const stop_reason of ['refusal', 'schema_enforcement_failed', 'max_tokens'])
    await assert.rejects(recognize(stub({ stop_reason, parsed_output: { items: [] } }), 'test-model', IMG), { code: 'no_answer' });
});

test('drops impossible weights', () => {
  assert.equal(cleanItems([{ ...rice, grams: 0 }, { ...rice, grams: 9000 }, { ...rice, grams: NaN }, null]).length, 0);
  assert.equal(cleanItems([{ ...rice, confidence: undefined }])[0].confidence, 0);
});

const said = { intent: 'edit', changes: [], add: [], diary: 'today', title_he: '', question_he: '' };
test('a message becomes a command, and only names and weights are sent with it', async () => {
  const c = stub(ok({ ...said, changes: [{ item: 0, action: 'set_grams', grams: 230, weighed: true }, { item: 9, action: 'remove', grams: 0, weighed: false }] }));
  const r = await talk(c, 'test-model', { text: 'הסטייק 230 גרם', plate: [{ name: 'סטייק', grams: 180, bg: 62 }], diary: ['secret'] });
  assert.deepEqual(r.changes, [{ item: 0, grams: 230, weighed: true }]);
  assert.equal(c.calls.length, 1);
  assert.deepEqual(JSON.parse(c.calls[0].messages[0].content), { plate: [{ item: 0, food: 'סטייק', grams: 180 }], asked: '', message: 'הסטייק 230 גרם' });
});

test('broken messages are refused before the model is asked', async () => {
  for (const body of [{}, { text: '  ' }, { text: 'א'.repeat(401) }, { text: 'פיתה', plate: [{ name: 5 }] }, null]) {
    const c = stub();
    await assert.rejects(talk(c, 'test-model', body), { code: 'bad_request' });
    assert.equal(c.calls.length, 0);
  }
});

let server, base;
before(async () => {
  server = createApp(null);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('endpoint guards', async () => {
  assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { recognition: false });
  const post = (headers) => fetch(`${base}/api/recognize`, { method: 'POST', headers, body: '{}' });
  assert.equal((await post({ 'content-type': 'text/plain' })).status, 403);
  assert.equal((await post({ 'content-type': 'application/json', origin: 'https://evil.example' })).status, 403);
  assert.equal((await post({ 'content-type': 'application/json' })).status, 503);
});

/** Sends bytes as they are: fetch() would tidy up exactly what this checks. */
const raw = (path, headers = '', method = 'GET') => new Promise((resolve, reject) => {
  const s = connect(server.address().port, '127.0.0.1', () => s.write(`${method} ${path} HTTP/1.1\r\nHost: x\r\n${headers}Connection: close\r\n\r\n`));
  let all = '';
  s.on('data', (d) => (all += d)).on('end', () => resolve(Number(/^HTTP\/1\.1 (\d+)/.exec(all)?.[1]))).on('error', reject);
});
test('a malformed request gets an answer and the server stays up', async () => {
  for (const path of ['//', '///', '//api/recognize', '/%', '/%2e%2e/%2e%2e/package.json', '/a?b=%', '*', 'http://', '/\\'])
    assert.ok((await raw(path)) < 500, path);
  for (const origin of ['null', 'x', 'http://', '::'])
    assert.equal(await raw('/api/recognize', `Origin: ${origin}\r\nContent-Type: application/json\r\n`, 'POST'), 403, origin);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});

test('every answer carries the security headers, and only our own accounts server may be reached', async () => {
  for (const path of ['/', '/api/health']) {
    const h = (await fetch(base + path)).headers;
    assert.match(h.get('content-security-policy'), /script-src 'self';.*frame-ancestors 'none'/);
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.equal(h.get('referrer-policy'), 'no-referrer');
  }
  assert.match(securityHeaders('https://abc.supabase.co')['content-security-policy'], /connect-src 'self' data: blob: https:\/\/abc\.supabase\.co wss:\/\/abc\.supabase\.co;/);
});

test('with accounts, only signed-in phones get recognition, each within its limit', async () => {
  const none = () => ok({ title_he: '', items: [], question_he: '' });
  const app = createApp({ beta: { messages: { parse: async () => none() } } }, 'test-model', async (t) => ({ a: 'user-a', b: 'user-b' })[t] ?? null);
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const post = (token) => fetch(`http://127.0.0.1:${app.address().port}/api/recognize`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ image: IMG }),
  }).then((r) => r.status);
  after(() => app.close());
  assert.equal(await post(), 401);
  assert.equal(await post('forged'), 401);
  for (let i = 0; i < 60; i++) assert.equal(await post('a'), 200);
  assert.equal(await post('a'), 429);
  assert.equal(await post('b'), 200);
});
