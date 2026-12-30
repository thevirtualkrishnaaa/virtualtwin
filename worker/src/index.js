// contactkrishnaworks.com: serves the pages, and answers /api/chat and /api/contact.
import { SYSTEM_PROMPT } from './facts.js';

const OWNER_EMAIL = 'contactkrishnaworks@gmail.com';
const MAX_BODY = 20_000;

class BadRequest extends Error {}

const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

async function readJson(request) {
  if (!(request.headers.get('Content-Type') || '').startsWith('application/json')) throw new BadRequest();
  if (Number(request.headers.get('Content-Length') || 0) > MAX_BODY) throw new BadRequest();
  const text = await request.text();
  if (text.length > MAX_BODY) throw new BadRequest();
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch {
    throw new BadRequest();
  }
}

async function tooMany(limiter, request) {
  const { success } = await limiter.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
  return !success;
}

async function chat(request, env) {
  if (await tooMany(env.CHAT_LIMIT, request)) {
    return json({ error: "You've hit the chat limit. Please try again in a minute." }, 429);
  }
  const { message, history } = await readJson(request);
  if (typeof message !== 'string' || !message.trim() || message.length > 500) throw new BadRequest();

  const turns = (Array.isArray(history) ? history : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-6)
    .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content.slice(0, 500) }] }));

  const ask = () => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    // The key goes in a header, never in the address, so it can't end up in logs.
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [...turns, { role: 'user', parts: [{ text: message.trim() }] }],
      generationConfig: { maxOutputTokens: 400, temperature: 0.6 },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  let res = await ask();
  if (res.status >= 500) { // Google is briefly overloaded: try once more.
    await new Promise(r => setTimeout(r, 800));
    res = await ask();
  }
  if (res.status === 429) {
    console.error('/api/chat Gemini answered 429');
    return json({ error: 'My AI twin is busy right now. Please try again in a minute.' }, 503);
  }
  if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
  const data = await res.json();
  const reply = (data.candidates?.[0]?.content?.parts || [])
    .filter(p => !p.thought).map(p => p.text || '').join('').replaceAll('**', '').trim();
  if (!reply) throw new Error('Gemini sent an empty answer');
  return json({ reply });
}

const oneLine = s => s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();

async function contact(request, env) {
  if (await tooMany(env.CONTACT_LIMIT, request)) {
    return json({ error: 'Too many messages just now. Please try again in a minute, or email me.' }, 429);
  }
  const body = await readJson(request);
  if (![body.name, body.email, body.message].every(v => typeof v === 'string')) throw new BadRequest();
  const name = oneLine(body.name);
  const email = body.email.trim();
  const message = body.message.trim();
  if (!name || name.length > 100) return json({ error: 'Please add your name.' }, 400);
  if (email.length > 254 || !/^[^\s@<>",;:]+@[^\s@<>",;:]+\.[^\s@<>",;:]+$/.test(email)) {
    return json({ error: 'Please check your email address.' }, 400);
  }
  if (!message || message.length > 4000) return json({ error: 'Please write a message of up to 4,000 characters.' }, 400);

  // Nothing is stored: the message is only sent to Saikrishna's inbox.
  await env.EMAIL.send({
    to: OWNER_EMAIL,
    from: { email: env.FORM_SENDER, name: 'Website form' },
    replyTo: email,
    subject: `Website message from ${name}`,
    text: `From: ${name}\nEmail: ${email}\n\n${message}\n`,
  });
  return json({ ok: true });
}

const ROUTES = { '/api/chat': chat, '/api/contact': contact };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    const handler = ROUTES[url.pathname];
    if (!handler) return json({ error: 'Not found.' }, 404);
    if (request.method !== 'POST') return json({ error: 'Not allowed.' }, 405);
    // Only this website's own pages may use these.
    if (request.headers.get('Origin') !== url.origin) return json({ error: 'Not allowed.' }, 403);

    try {
      return await handler(request, env);
    } catch (err) {
      if (err instanceof BadRequest) return json({ error: 'Invalid message.' }, 400);
      // The reason only: never what a visitor wrote.
      console.error(url.pathname, err.name, err.code || '', err.message?.startsWith('Gemini') ? err.message : '');
      return json({ error: `Something went wrong. Please email me: ${OWNER_EMAIL}` }, 502);
    }
  },
};
