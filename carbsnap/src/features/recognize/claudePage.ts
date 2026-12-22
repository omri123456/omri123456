import { loadTzameret } from '../../data/catalog';
import { searchFoods } from '../../domain/foodSearch';
import { recognizeWith, type Recognition } from '../../domain/recognition';

/**
 * The build that runs as a private page on claude.ai (scripts/claude_page.mjs). There is no server there: the page asks
 * Claude through the account of the person viewing it, after they allow it, so no API key is involved.
 */
export const CLAUDE_PAGE = process.env.EXPO_PUBLIC_CLAUDE_PAGE === '1';

interface Sample {
  json(input: string, options: { images?: Blob[]; modelTier?: 'default' | 'complex'; signal?: AbortSignal; cache?: false }): Promise<unknown>;
  limits(): Promise<{ images?: { maxCount: number } }>;
}
interface Downloads {
  save(file: { filename: string; data: Blob }): Promise<unknown>;
}
interface ClaudePage {
  use(name: 'sample'): Promise<Sample | null>;
  use(name: 'downloads'): Promise<Downloads | null>;
}
const page = () => (globalThis as { claude?: ClaudePage }).claude;

let sample: Promise<Sample | null> | undefined;
/** Null where the page cannot send photos to Claude. */
export function pageSample(): Promise<Sample | null> {
  sample ??= (async () => {
    const s = (await page()?.use('sample')) ?? null;
    return s && (await s.limits()).images ? s : null;
  })().catch(() => null);
  return sample;
}

/** The page's own rules block fetch() on data: addresses, so the photo is decoded here. */
export function photoBlob(image: string): Blob {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image);
  if (!m) throw new Error('bad_image');
  return new Blob([Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0))], { type: m[1] });
}

const CODES: Record<string, string> = {
  not_granted: 'not_allowed', sampling_disabled: 'not_allowed', rate_limited: 'busy', session_expired: 'session', image_rejected: 'bad_image',
  refused: 'no_answer', empty_completion: 'no_answer', invalid_json: 'no_answer', upstream_error: 'offline', cancelled: 'cancelled',
};
/** The app's own code for a failed call. A failure that did not come from Claude keeps its own message. */
export function pageErrorCode(e: unknown): string {
  if (e instanceof Error) return e.message;
  const { code, reason } = (e ?? {}) as { code?: string; reason?: string };
  return reason === 'usage_limit' ? 'usage_limit' : (CODES[code ?? ''] ?? 'failed');
}

export async function recognizeOnPage(image: string, signal?: AbortSignal): Promise<Recognition> {
  const s = await pageSample();
  if (!s) throw new Error('not_allowed');
  const foods = await loadTzameret();
  const photo = photoBlob(image);
  try {
    return await recognizeWith(
      (q) =>
        s.json(`${q.system}\n\nReply with only one JSON value that fits this JSON Schema:\n${JSON.stringify(q.schema)}\n\n${q.text}`, {
          // Weighing food by eye is the hard part. Matching names is not.
          modelTier: q.image ? 'complex' : 'default',
          ...(q.image ? { images: [photo] } : {}),
          signal,
          cache: false,
        }),
      (query) => searchFoods(foods, query, 10),
    );
  } catch (e) {
    throw new Error(pageErrorCode(e));
  }
}

/** Offers a file through the viewer, which asks first. False when declined or unavailable. */
export async function saveFromPage(filename: string, data: Blob): Promise<boolean> {
  try {
    const d = await page()?.use('downloads');
    if (!d) return false;
    await d.save({ filename, data });
    return true;
  } catch {
    return false;
  }
}
