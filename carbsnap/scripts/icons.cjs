// Draws the app's icons from the ring of the logo. Run: node scripts/icons.cjs (needs Playwright, not part of the app).
const path = require('path');
const { chromium } = require('playwright');

const R = 38, W = 17, LEN = 2 * Math.PI * R;
const ring = (colors) => {
  let from = 0;
  return [0.56, 0.26, 0.18].map((share, i) => {
    const start = from;
    from += share * LEN;
    return `<circle cx="50" cy="50" r="${R}" fill="none" stroke="${colors[i]}" stroke-width="${W}" stroke-linecap="round" stroke-dasharray="${share * LEN - W - 5} ${LEN}" stroke-dashoffset="${-(start + (W + 5) / 2)}" transform="rotate(-90 50 50)"/>`;
  }).join('');
};
const BRAND = ['#FFBE2E', '#2347F0', '#5CE0B4'];
// On ink the cobalt of the page is too dark to see, so the icon uses its lighter step.
const ON_INK = ['#FFBE2E', '#4C6BFF', '#5CE0B4'];
const ink = '<radialGradient id="g" cx="30%" cy="15%" r="110%"><stop offset="0" stop-color="#1D2F7A"/><stop offset="0.6" stop-color="#0B1433"/></radialGradient>';
const svg = (size, k, colors, back = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100"><defs>${ink}</defs>${back}<g transform="translate(${50 - 50 * k} ${50 - 50 * k}) scale(${k})">${colors ? ring(colors) : ''}</g></svg>`;
const full = '<rect width="100" height="100" fill="url(#g)"/>';

const FILES = {
  'icon.png': svg(1024, 0.66, ON_INK, full),
  'favicon.png': svg(96, 0.96, BRAND),
  'splash-icon.png': svg(1024, 0.6, BRAND),
  // Android crops the layers to its own shape, so the ring stays inside the middle two thirds.
  'android-icon-background.png': svg(512, 1, null, full),
  'android-icon-foreground.png': svg(512, 0.5, ON_INK),
  'android-icon-monochrome.png': svg(432, 0.5, ['#fff', '#fff', '#fff']),
};
(async () => {
  const browser = await chromium.launch();
  for (const [name, art] of Object.entries(FILES)) {
    const size = Number(/width="(\d+)"/.exec(art)[1]);
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>*{margin:0}svg{display:block}</style>${art}`);
    await page.screenshot({ path: path.join(__dirname, '..', 'assets', name), omitBackground: name !== 'icon.png' });
    await page.close();
  }
  await browser.close();
})();
