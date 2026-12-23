/**
 * Makes the ad stills and the 15-second film from ad.html.
 *   node marketing/render.cjs stills
 *   node marketing/render.cjs film      (needs ffmpeg)
 * Playwright and its Chromium must be installed on the machine; they are not a dependency of the app.
 */
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const FPS = 30, SECONDS = 15.5, WORKERS = 4;
const out = path.join(__dirname, 'out');
const open = async (browser) => {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  await page.goto('file://' + path.join(__dirname, 'ad.html'));
  await page.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]));
  return page;
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
  if (process.argv[2] === 'film') {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ad-'));
    const total = Math.round(FPS * SECONDS);
    await Promise.all(Array.from({ length: WORKERS }, async (_, w) => {
      const page = await open(browser);
      for (let f = w; f < total; f += WORKERS) {
        await page.evaluate((t) => window.frame(t), f / FPS);
        await page.screenshot({ path: path.join(dir, `${String(f).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 92 });
      }
    }));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(dir, '%04d.jpg'), '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(out, 'carbsnap-15s.mp4')]);
    fs.rmSync(dir, { recursive: true });
  } else {
    const page = await open(browser);
    for (const id of ['morning', 'loop', 'evening', 'night']) {
      await page.evaluate((s) => window.still(s), id);
      await page.screenshot({ path: path.join(out, `${id}.jpg`), type: 'jpeg', quality: 90 });
    }
  }
  await browser.close();
})();
