/**
 * Turns dist/ into dist-claude/, a copy of the site that runs as a page on claude.ai.
 * Usage: npm run build:claude
 *
 * That page sits in a frame at an address that is not ours, so three things change:
 *  - files load by relative address, under plain names;
 *  - the router keeps the current screen in the history entry and not in the address bar, which must stay as it is;
 *  - the page's light or dark setting reaches the app, which only asks the system.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'dist');
const to = path.join(root, 'dist-claude');
rmSync(to, { recursive: true, force: true });
mkdirSync(path.join(to, 'js'), { recursive: true });
mkdirSync(path.join(to, 'media'));

const files = readdirSync(from, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => path.relative(from, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
const plain = (f) => path.basename(f).replace(/[^A-Za-z0-9.-]/g, '_').replace(/^[_.]+/, '');
const scripts = files.filter((f) => f.endsWith('.js'));
const media = files.filter((f) => f.startsWith('assets/'));
const names = new Map([...scripts.map((f) => [f, `js/${plain(f)}`]), ...media.map((f) => [f, `media/${plain(f)}`])]);
if (new Set(names.values()).size !== names.size) throw new Error('two files would get the same name');

const boot = () => {
  const real = window.history;
  let path = '/';
  // After a reload the entry still knows its screen. The link's own #name is not ours, so it is left alone.
  if (typeof real.state?.path === 'string') path = real.state.path;
  const origin = window.location.origin;
  const url = () => new URL(path, origin);
  const write = (how) => (state, _title, next) => {
    if (next != null) path = new URL(next, url()).href.slice(origin.length);
    real[how]({ ...state, path }, '');
  };
  window.addEventListener('popstate', (e) => { path = typeof e.state?.path === 'string' ? e.state.path : '/'; }, true);
  window.__page = {
    base: new URL('.', document.baseURI).href,
    history: { get state() { return real.state; }, get length() { return real.length; }, go: (n) => real.go(n), back: () => real.back(), forward: () => real.forward(), pushState: write('pushState'), replaceState: write('replaceState') },
    location: {
      get href() { return url().href; }, get pathname() { return url().pathname; }, get search() { return url().search; }, get hash() { return url().hash; },
      get origin() { return origin; }, get host() { return window.location.host; }, get hostname() { return window.location.hostname; }, get protocol() { return window.location.protocol; },
      toString: () => url().href, reload: () => window.location.reload(), assign() {}, replace() {},
    },
  };

  const dark = '(prefers-color-scheme: dark)';
  const match = window.matchMedia.bind(window);
  const system = match(dark);
  const chosen = () => document.documentElement.dataset.theme;
  const isDark = () => (chosen() ? chosen() === 'dark' : system.matches);
  const heard = new Set();
  let last = isDark();
  const tell = () => {
    if (isDark() === last) return;
    last = isDark();
    for (const f of heard) f({ matches: last, media: dark });
  };
  system.addEventListener('change', tell);
  new MutationObserver(tell).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const theme = { get matches() { return isDark(); }, media: dark, addEventListener: (_n, f) => heard.add(f), removeEventListener: (_n, f) => heard.delete(f), addListener: (f) => heard.add(f), removeListener: (f) => heard.delete(f) };
  window.matchMedia = (q) => (q === dark ? theme : match(q));

  // Links open outside the frame through a real click on a real link.
  window.open = (href) => {
    const a = Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener' });
    document.body.append(a);
    a.click();
    a.remove();
    return null;
  };
};

let replaced = 0;
for (const f of scripts) {
  let code = readFileSync(path.join(from, f), 'utf8');
  for (const [old, now] of names) {
    for (const q of ['"', "'"]) {
      replaced += code.split(`${q}/${old}${q}`).length - 1;
      code = code.replaceAll(`${q}/${old}${q}`, `(window.__page.base+${q}${now}${q})`);
    }
  }
  code = code.replace(/\bwindow\.location=/g, 'window.__assign=').replace(/\bwindow\.(location|history)\b/g, 'window.__page.$1');
  writeFileSync(path.join(to, names.get(f)), code);
}
for (const f of media) copyFileSync(path.join(from, f), path.join(to, names.get(f)));

const page = readFileSync(path.join(from, 'index.html'), 'utf8');
const ring = /<div id="root">([\s\S]*?)<\/div>/.exec(page)[1];
const bootCss = page.slice(page.indexOf('.boot {'), page.indexOf('</style>'));
const entry = [...page.matchAll(/<script src="\/([^"]+)" defer><\/script>/g)].map((m) => names.get(m[1]));
if (entry.length < 1 || entry.some((e) => !e)) throw new Error('index.html changed: the scripts were not found');
writeFileSync(path.join(to, 'index.html'), `<!DOCTYPE html>
<html lang="he" dir="ltr">
<head>
<meta charset="utf-8">
<title>CarbSnap</title>
<meta name="claude:search" content="Hebrew carb counting app. Pick or take a photo of a meal, and see each food, its weight and its carbohydrates as a number with a range, with values from the Israeli food database. Includes a meal diary, a parent and child view, and a report for a clinic visit. Ring shaped logo, warm light that follows the hour of the day, large type and food photos.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { color-scheme: light dark; }
:root[data-theme="light"] { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }
html, body { height: 100%; }
body { margin: 0; overflow: hidden; background: light-dark(#F3F6FD, #070C1C); }
#root { display: flex; height: 100%; flex: 1; }
${bootCss}</style>
</head>
<body>
<div id="root">${ring}</div>
<script>(${boot})();</script>
${entry.map((e) => `<script src="${e}" defer></script>`).join('\n')}
</body>
</html>
`);
const left = scripts.filter((f) => /["']\/(_expo\/static|assets\/)/.test(readFileSync(path.join(to, names.get(f)), 'utf8')));
if (left.length) throw new Error(`addresses that were not rewritten in: ${left.join(', ')}`);
console.log(`dist-claude: ${names.size + 1} files, ${replaced} addresses rewritten`);
