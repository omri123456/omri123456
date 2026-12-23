import { brand, palette, sky } from '../src/ui/tokens';

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const poor = (pairs: [string, string, string][], least: number) => pairs.filter(([, a, b]) => contrast(a, b) < least).map(([n, a, b]) => `${n} ${contrast(a, b).toFixed(2)}`);

describe.each(['light', 'dark'] as const)('%s colours can be read', (mode) => {
  const c = palette[mode];
  it('words on every surface', () => {
    const words = ['text', 'textSecondary', 'actionText', 'inRangeText', 'highText', 'lowText'] as const;
    const on = ['bg', 'surface', 'surfaceAlt'] as const;
    expect(poor(words.flatMap((w) => on.map((s): [string, string, string] => [`${w} on ${s}`, c[w], c[s]])), 4.5)).toEqual([]);
    expect(poor([['button', c.onAction, c.action], ['low', c.lowText, c.lowSurface], ['words on low', c.text, c.lowSurface]], 4.5)).toEqual([]);
  });
  it('words straight on the sky, at every hour', () => {
    expect(poor(Object.entries<readonly string[]>(sky[mode]).flatMap(([part, tones]) => tones.map((t): [string, string, string] => [part + t, (mode === 'dark' || part === 'night' ? palette.dark : palette.light).text, t])), 4.5)).toEqual([]);
  });
});

test('words on the brand colours', () => {
  expect(poor([['yolk', brand.ink, brand.yolk], ['cobalt', brand.paper, brand.cobalt]], 4.5)).toEqual([]);
});
