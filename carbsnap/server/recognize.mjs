import { readFileSync } from 'node:fs';
import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { fromTzameret, searchFoods } from '../src/domain/foodSearch.ts';
import { recognizeWith } from '../src/domain/recognition.ts';
import { MAX_TEXT, talkWith } from '../src/domain/talk.ts';

/** Asks the Claude API. What is asked, and what is accepted, is in src/domain/recognition.ts and talk.ts. */
const foods = JSON.parse(readFileSync(new URL('../src/data/tzameret.json', import.meta.url), 'utf8')).map(fromTzameret);
export const findFoods = (q) => searchFoods(foods, q, 10);

export class RecognitionError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const asker = (client, model, photo) => async (q) => {
  const res = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaJSONSchemaOutputFormat(q.schema) },
    system: q.system,
    messages: [{ role: 'user', content: q.image ? [photo, { type: 'text', text: q.text }] : q.text }],
  });
  if (res.stop_reason !== 'end_turn' || !res.parsed_output) throw new RecognitionError('no_answer', 502);
  return res.parsed_output;
};
const noAnswer = (e) => {
  throw e instanceof Error && e.message === 'no_answer' && !(e instanceof RecognitionError) ? new RecognitionError('no_answer', 502) : e;
};

export async function recognize(client, model, image, note = '') {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image ?? '');
  if (!m) throw new RecognitionError('bad_image', 400);
  const photo = { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
  return recognizeWith(asker(client, model, photo), findFoods, String(note ?? '').slice(0, MAX_TEXT)).catch(noAnswer);
}

/** One message about the meal. Only the names and weights on the plate come with it, never the diary. */
export async function talk(client, model, body) {
  const plate = Array.isArray(body?.plate) ? body.plate : [];
  if (typeof body?.text !== 'string' || !body.text.trim() || body.text.length > MAX_TEXT || plate.some((p) => typeof p?.name !== 'string' || typeof p.grams !== 'number')) throw new RecognitionError('bad_request', 400);
  const input = { text: body.text, asked: String(body.asked ?? '').slice(0, 200), plate: plate.map((p) => ({ name: p.name.slice(0, 120), grams: p.grams })) };
  return talkWith(asker(client, model), findFoods, input).catch(noAnswer);
}
