import { readFileSync } from 'node:fs';
import { betaJSONSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { fromTzameret, searchFoods } from '../src/domain/foodSearch.ts';
import { recognizeWith } from '../src/domain/recognition.ts';

/** Asks the Claude API. What is asked, and what is accepted, is in src/domain/recognition.ts. */
const foods = JSON.parse(readFileSync(new URL('../src/data/tzameret.json', import.meta.url), 'utf8')).map(fromTzameret);
export const findFoods = (q) => searchFoods(foods, q, 10);

export class RecognitionError extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export async function recognize(client, model, image) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image ?? '');
  if (!m) throw new RecognitionError('bad_image', 400);
  const photo = { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } };
  const ask = async (q) => {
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
  try {
    return await recognizeWith(ask, findFoods);
  } catch (e) {
    throw e instanceof Error && e.message === 'no_answer' && !(e instanceof RecognitionError) ? new RecognitionError('no_answer', 502) : e;
  }
}
