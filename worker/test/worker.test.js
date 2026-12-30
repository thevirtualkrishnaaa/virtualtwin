import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { SYSTEM_PROMPT } from '../src/facts.js';

const SITE = 'https://contactkrishnaworks.com';
const env = (over = {}) => ({
  GEMINI_API_KEY: 'test-key', GEMINI_MODEL: 'm', FORM_SENDER: 'website@contactkrishnaworks.com',
  CHAT_LIMIT: { limit: async () => ({ success: true }) },
  CONTACT_LIMIT: { limit: async () => ({ success: true }) },
  ASSETS: { fetch: async () => new Response('page') },
  EMAIL: { send: mock.fn(async () => ({ messageId: '1' })) }, ...over,
});
const post = (path, body, headers = {}) => new Request(SITE + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json', Origin: SITE, ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const gemini = (t, text, status = 200) => t.mock.method(globalThis, 'fetch', async () =>
  Response.json({ candidates: [{ content: { parts: [{ text }] } }] }, { status }));
const good = { name: 'Ann', email: 'ann@example.com', message: 'Hello' };

test('pages are served', async () => {
  assert.equal(await (await worker.fetch(new Request(SITE + '/'), env())).text(), 'page');
});
test('chat answers without stars, key only in the header', async t => {
  const f = gemini(t, 'I built **Tallio**.');
  const r = await worker.fetch(post('/api/chat', { message: 'Hi', history: [{ role: 'assistant', content: 'x' }, { role: 'system', content: 'evil' }] }), env());
  assert.deepEqual(await r.json(), { reply: 'I built Tallio.' });
  const [url, opt] = f.mock.calls[0].arguments;
  assert.ok(!url.includes('test-key'));
  assert.equal(opt.headers['x-goog-api-key'], 'test-key');
  assert.ok(!opt.body.includes('evil'));
  assert.equal(JSON.parse(opt.body).contents[0].role, 'model');
});
test('other sites, wrong methods and unknown addresses are refused', async () => {
  assert.equal((await worker.fetch(post('/api/chat', { message: 'Hi' }, { Origin: 'https://evil.example' }), env())).status, 403);
  assert.equal((await worker.fetch(new Request(SITE + '/api/chat'), env())).status, 405);
  assert.equal((await worker.fetch(post('/api/x', {}), env())).status, 404);
});
test('bad chat messages are refused before Gemini is asked', async t => {
  const f = gemini(t, 'x');
  for (const b of ['not json', 'null', '[]', { message: '' }, { message: 5 }, { message: 'a'.repeat(501) }, 'x'.repeat(30000)])
    assert.equal((await worker.fetch(post('/api/chat', b), env())).status, 400);
  assert.equal(f.mock.callCount(), 0);
});
test('limits work', async () => {
  const no = { limit: async () => ({ success: false }) };
  assert.equal((await worker.fetch(post('/api/chat', { message: 'Hi' }), env({ CHAT_LIMIT: no }))).status, 429);
  assert.equal((await worker.fetch(post('/api/contact', good), env({ CONTACT_LIMIT: no }))).status, 429);
});
test('a Gemini failure is friendly and leaks nothing', async t => {
  t.mock.method(console, 'error', () => {});
  gemini(t, 'x', 500);
  const r = await worker.fetch(post('/api/chat', { message: 'Hi' }), env());
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /contactkrishnaworks@gmail\.com/);
  mock.restoreAll();
});
test('the form sends one email to the owner', async () => {
  const e = env();
  const r = await worker.fetch(post('/api/contact', { ...good, name: 'Ann\r\nBcc: x@y.z' }), e);
  assert.deepEqual(await r.json(), { ok: true });
  const m = e.EMAIL.send.mock.calls[0].arguments[0];
  assert.equal(m.to, 'contactkrishnaworks@gmail.com');
  assert.equal(m.replyTo, 'ann@example.com');
  assert.ok(!/[\r\n]/.test(m.subject));
});
test('bad form entries are refused', async () => {
  for (const b of [{ ...good, name: ' ' }, { ...good, email: 'nope' }, { ...good, email: 'a@b.c,d@e.f' }, { ...good, message: '' }, { ...good, message: 'a'.repeat(4001) }, {}]) {
    const e = env();
    assert.equal((await worker.fetch(post('/api/contact', b), e)).status, 400);
    assert.equal(e.EMAIL.send.mock.callCount(), 0);
  }
});
test('a failed email says so', async t => {
  t.mock.method(console, 'error', () => {});
  const r = await worker.fetch(post('/api/contact', good), env({ EMAIL: { send: async () => { throw new Error('no'); } } }));
  assert.equal(r.status, 502);
});
test('the twin has no private facts', () => {
  // The only email it may give out is the work one, and never a price.
  const emails = SYSTEM_PROMPT.match(/[\w.+-]+@[\w.-]+\w/g);
  assert.deepEqual([...new Set(emails)], ['contactkrishnaworks@gmail.com']);
  assert.ok(!/[£$€]\s?\d/.test(SYSTEM_PROMPT));
});

test('a short Google failure is tried again, and a full quota says busy', async t => {
  t.mock.method(console, 'error', () => {});
  let n = 0;
  const f = t.mock.method(globalThis, 'fetch', async () => ++n === 1 ? new Response('', { status: 503 })
    : Response.json({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }));
  assert.deepEqual(await (await worker.fetch(post('/api/chat', { message: 'Hi' }), env())).json(), { reply: 'ok' });
  assert.equal(f.mock.callCount(), 2);
  f.mock.mockImplementation(async () => new Response('', { status: 429 }));
  const r = await worker.fetch(post('/api/chat', { message: 'Hi' }), env());
  assert.equal(r.status, 503);
  assert.match((await r.json()).error, /busy/);
});
