import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { recognize, RecognitionError, talk } from './recognize.mjs';

/**
 * Serves the built site and the recognition endpoint. The API key stays in this process and never reaches the browser.
 * With SUPABASE_URL set, only signed-in phones can use recognition, each with its own hourly limit. Without it there is
 * no such check, so keep the default HOST, which listens on this computer only.
 * Photos are passed on for recognition and are not stored or logged here.
 */
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_BODY = 6 * 1024 * 1024;
const MAX_PER_USER = 60;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };

/**
 * What the browser may load: this site, and the accounts server when there is one. Styles are inline because
 * react-native-web writes them while it runs. HSTS counts only where the site is served over HTTPS.
 */
export function securityHeaders(accounts) {
  const db = accounts ? new URL(accounts).origin : null;
  return {
    'content-security-policy': [
      "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:", "font-src 'self' data:",
      `connect-src 'self' data: blob:${db ? ` ${db} ${db.replace(/^http/, 'ws')}` : ''}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
    ].join('; '),
    'strict-transport-security': 'max-age=31536000',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'permissions-policy': 'camera=(self), microphone=(self), geolocation=(), payment=()',
  };
}

const hostOf = (origin) => (URL.canParse(origin) ? new URL(origin).host : null);

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new RecognitionError('too_large', 413);
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RecognitionError('bad_request', 400);
  }
}

function errorOf(e) {
  if (e instanceof RecognitionError) return [e.status, e.code];
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return [502, 'bad_key'];
  if (e instanceof Anthropic.RateLimitError) return [503, 'busy'];
  if (e instanceof Anthropic.APIConnectionError) return [502, 'offline'];
  if (e instanceof Anthropic.APIError) return [502, 'service'];
  return [500, 'failed'];
}

/** Asks the accounts server who a token belongs to. Null means nobody. */
export function supabaseUsers(url, key) {
  const known = new Map();
  return async (token) => {
    const hit = known.get(token);
    if (hit && hit.until > Date.now()) return hit.id;
    const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (!r || r.status >= 500) throw new RecognitionError('offline', 502);
    const id = r.ok ? (await r.json()).id : null;
    if (id) {
      if (known.size > 5000) known.clear();
      known.set(token, { id, until: Date.now() + 5 * 60_000 });
    }
    return id ?? null;
  };
}

/** `userOf` turns a token into a user id. Without it everyone shares one limit. */
export function createApp(client, model, userOf, { perHour = Number(process.env.MAX_RECOGNITIONS_PER_HOUR ?? 120), accounts } = {}) {
  const headers = Object.entries(securityHeaders(accounts));
  let recent = [];
  const allow = (user) => {
    const hourAgo = Date.now() - 3600_000;
    recent = recent.filter((r) => r.at > hourAgo);
    if (recent.length >= perHour || (user && recent.filter((r) => r.user === user).length >= MAX_PER_USER)) return false;
    recent.push({ at: Date.now(), user });
    return true;
  };
  const handle = async (req, res) => {
    for (const [k, v] of headers) res.setHeader(k, v);
    // Built by hand and not from req.url as a whole: a path that starts with // would be read as a host name.
    const url = new URL('http://x');
    url.pathname = req.url.split('?')[0];
    if (url.pathname === '/api/health') return json(res, 200, { recognition: !!client });
    if (url.pathname === '/api/recognize' || url.pathname === '/api/talk') {
      if (req.method !== 'POST') return json(res, 405, { error: 'method' });
      // Same-origin JSON only, so another website can't spend the key.
      const origin = req.headers.origin;
      if (!String(req.headers['content-type']).startsWith('application/json') || (origin && hostOf(origin) !== req.headers.host)) return json(res, 403, { error: 'forbidden' });
      if (!client) return json(res, 503, { error: 'no_key' });
      try {
        let user = null;
        if (userOf) {
          const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
          user = token ? await userOf(token) : null;
          if (!user) return json(res, 401, { error: 'signed_out' });
        }
        if (!allow(user)) return json(res, 429, { error: 'busy' });
        const body = await readBody(req);
        return json(res, 200, url.pathname === '/api/talk' ? await talk(client, model, body) : await recognize(client, model, body.image, body.note));
      } catch (e) {
        const [status, code] = errorOf(e);
        console.error(`recognition failed: ${code}`);
        return json(res, status, { error: code });
      }
    }
    let file;
    try {
      file = path.join(root, path.normalize(decodeURIComponent(url.pathname)));
    } catch {
      return json(res, 400, { error: 'bad_request' });
    }
    if (!file.startsWith(root + path.sep) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html');
    if (!existsSync(file)) return json(res, 404, { error: 'build the site first: npm run build:web' });
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
  // One bad request must never take the server down for everyone else.
  return createServer((req, res) => {
    handle(req, res).catch((e) => {
      console.error(`request failed: ${e?.code ?? e?.name}`);
      if (res.headersSent) res.destroy();
      else json(res, 500, { error: 'failed' });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const model = process.env.RECOGNITION_MODEL;
  const client = process.env.ANTHROPIC_API_KEY && model ? new Anthropic({ timeout: 120_000 }) : null;
  const { SUPABASE_URL, SUPABASE_KEY } = process.env;
  if (SUPABASE_URL && !SUPABASE_KEY) throw new Error('SUPABASE_URL is set but SUPABASE_KEY is missing');
  createApp(client, model, SUPABASE_URL ? supabaseUsers(SUPABASE_URL, SUPABASE_KEY) : undefined, { accounts: SUPABASE_URL }).listen(PORT, HOST, () => {
    console.log(`CarbSnap: http://localhost:${PORT}`);
    console.log(SUPABASE_URL ? 'Recognition needs a signed-in phone.' : 'Recognition is open to anyone who can reach this address.');
    console.log(client ? 'Photo recognition is on.' : 'Photo recognition is off: set ANTHROPIC_API_KEY and RECOGNITION_MODEL to turn it on.');
  });
}
