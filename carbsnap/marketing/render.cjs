/**
 * Makes the ads.
 *   cd marketing && npm install
 *   node render.cjs film            both shapes, 30 seconds, with sound (needs ffmpeg, and python3 with numpy)
 *   node render.cjs film v          only the vertical one
 *   node render.cjs look v 9.5 12   single frames, into out/look/
 *   node render.cjs stills          the still ads and the covers
 *   node render.cjs doc             the campaign document as a PDF, with frames from the film
 * A voice recording in marketing/vo.wav is mixed in by itself. Playwright and its Chromium must be on the machine.
 */
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');

const FPS = 30, SECONDS = 30, WORKERS = 4;
const SHAPES = { v: { width: 1080, height: 1920, name: 'carbsnap-30s-9x16' }, h: { width: 1920, height: 1080, name: 'carbsnap-30s-16x9' } };
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'out');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };

const serve = () => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream' });
    fs.createReadStream(f).pipe(r);
  }).listen(0, '127.0.0.1', () => ok(s));
});

(async () => {
  const [, , what = 'film', ...rest] = process.argv;
  fs.mkdirSync(out, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async (url, { width, height }) => {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => { console.error(e.message); process.exit(1); });
    page.on('console', (m) => m.type() === 'error' && console.error(m.text()));
    await page.goto(`http://127.0.0.1:${server.address().port}/marketing/${url}`);
    return page;
  };
  const film = async (shape) => {
    const page = await open(`film.html?shape=${shape}`, SHAPES[shape]);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(() => window.ready);
    return page;
  };
  const shot = async (page, t, file, quality = 94) => {
    await page.evaluate((s) => window.frame(s), t);
    await page.screenshot({ path: file, type: 'jpeg', quality });
  };

  if (what === 'look') {
    const [shape, ...times] = rest;
    fs.mkdirSync(path.join(out, 'look'), { recursive: true });
    const page = await film(shape);
    for (const t of times) await shot(page, Number(t), path.join(out, 'look', `${shape}-${Number(t).toFixed(2).padStart(5, '0')}.jpg`), 85);
  } else if (what === 'doc') {
    const frames = path.join(out, 'frames');
    fs.mkdirSync(frames, { recursive: true });
    const want = [...fs.readFileSync(path.join(__dirname, 'campaign.html'), 'utf8').matchAll(/out\/frames\/(\w)-([\d.]+)\.jpg/g)];
    for (const shape of ['v', 'h']) {
      const page = await film(shape);
      for (const [, s, t] of want) if (s === shape) await shot(page, Number(t), path.join(frames, `${s}-${t}.jpg`), 80);
      await page.close();
    }
    const page = await open('campaign.html', { width: 900, height: 1200 });
    await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
    await page.pdf({ path: path.join(out, 'carbsnap-campaign.pdf'), preferCSSPageSize: true, printBackground: true });
  } else if (what === 'film') {
    const sound = path.join(out, 'sound.wav');
    execFileSync('python3', [path.join(__dirname, 'sound.py'), sound], { stdio: 'inherit' });
    for (const shape of rest.length ? rest : ['v', 'h']) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'film-'));
      const total = FPS * SECONDS;
      await Promise.all(Array.from({ length: WORKERS }, async (_, w) => {
        const page = await film(shape);
        for (let f = w; f < total; f += WORKERS) await shot(page, f / FPS, path.join(dir, `${String(f).padStart(4, '0')}.jpg`));
        await page.close();
      }));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'), '-i', sound, '-t', String(SECONDS),
        '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', path.join(out, `${SHAPES[shape].name}.mp4`)]);
      fs.rmSync(dir, { recursive: true });
      console.log(SHAPES[shape].name);
    }
  } else {
    const page = await film('v');
    const photo = 'old stretch';
    const POSTERS = {
      'ad-number': { t: 10.7, lines: ['כמה פחמימות', 'יש בצלחת?'], photo },
      'ad-talk': { t: 14.65, lines: ['לא מדויק?', 'פשוט כותבים.'], photo },
      'ad-family': { t: 18.6, lines: ['הילד מצלם.', 'ההורה מאשר.'], dark: true, photo },
      'ad-diary': { t: 24.4, lines: ['השבוע שלפני', 'הביקורת כבר כתוב.'], size: 118, photo: 'old stretch, thebittenword.com, Nan Palmero' },
    };
    for (const [name, poster] of Object.entries(POSTERS)) {
      await page.evaluate((p) => window.poster(p), poster);
      await page.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 90 });
    }
    for (const shape of ['v', 'h']) await shot(await film(shape), 10.6, path.join(out, `cover-${shape === 'v' ? '9x16' : '16x9'}.jpg`), 90);
  }
  await browser.close();
  server.close();
})();
