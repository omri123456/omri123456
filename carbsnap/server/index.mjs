import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { recognize, RecognitionError } from './recognize.mjs';

/**
 * Serves the built site and the recognition endpoint. The API key stays in this process and never reaches the browser.
 * Listens on this computer only. HOST=0.0.0.0 opens it to the home network (there are no accounts, so don't expose it further).
 * Photos are passed on for recognition and are not stored or logged here.
 */
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT ?? 8080);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_BODY = 6 * 1024 * 1024;
const MAX_PER_HOUR = 60;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf' };

let recent = [];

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

export function createApp(client, model) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/api/health') return json(res, 200, { recognition: !!client });
    if (url.pathname === '/api/recognize') {
      if (req.method !== 'POST') return json(res, 405, { error: 'method' });
      // Same-origin JSON only, so another website can't spend the key.
      const origin = req.headers.origin;
      if (!String(req.headers['content-type']).startsWith('application/json') || (origin && new URL(origin).host !== req.headers.host)) return json(res, 403, { error: 'forbidden' });
      if (!client) return json(res, 503, { error: 'no_key' });
      const hourAgo = Date.now() - 3600_000;
      recent = recent.filter((t) => t > hourAgo);
      if (recent.length >= MAX_PER_HOUR) return json(res, 429, { error: 'busy' });
      recent.push(Date.now());
      try {
        const { image } = await readBody(req);
        return json(res, 200, await recognize(client, model, image));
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
    createReadStream(file).pipe(res);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const model = process.env.RECOGNITION_MODEL;
  const client = process.env.ANTHROPIC_API_KEY && model ? new Anthropic({ timeout: 120_000 }) : null;
  createApp(client, model).listen(PORT, HOST, () => {
    console.log(`CarbSnap: http://localhost:${PORT}`);
    console.log(client ? 'Photo recognition is on.' : 'Photo recognition is off: set ANTHROPIC_API_KEY and RECOGNITION_MODEL to turn it on.');
  });
}
