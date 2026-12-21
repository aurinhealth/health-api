// What the coach remembers, in the app's language (Petr 2026-12-07): a memory
// keeps the words it was saved in; the first time the memory screen opens in
// another language, the lines without a translation go to the light model in
// one call and the translations are kept with them (athlete-state.js tr).
import { callOpenAI, lightModel } from './coach-assistant.js';
import { updateAthleteState, untranslatedMemories } from './athlete-state.js';
import { textLang } from './lang.js';
import { memoryTranslateInstructions } from './private/memory-translate.js';

export const MEMORY_TRANSLATE_SCHEMA = {
  type: 'json_schema', name: 'memory_translation', strict: true,
  schema: { type: 'object', additionalProperties: false, required: ['items'], properties: { items: { type: 'array', items: { type: 'string' } } } }
};

// The state with the translations added, or as it was when there is nothing to
// translate, no AI access or the call fails (the list then shows the saved words).
export async function translateMemories(env, db, state, { ask = callOpenAI } = {}) {
  const lng = textLang(), texts = untranslatedMemories(state, lng);
  if (!texts.length || !env.OPENAI_API_KEY) return state;
  try {
    const r = await ask(env, { feature: 'memory-translate', model: lightModel(env), instructions: memoryTranslateInstructions(), input: JSON.stringify({ items: texts }),
      format: MEMORY_TRANSLATE_SCHEMA, maxOutputTokens: 4000, timeoutMs: 15000, slotWaitMs: 3000 });
    const items = JSON.parse(r.text)?.items;
    // An answer that doesn't fit the lines (or leaves one empty) is not asked again
    // on every opening of the screen: those lines keep their saved words in this
    // language. A failed call (no signal, timeout) is tried at the next opening.
    const fits = Array.isArray(items) && items.length === texts.length;
    const pairs = texts.map((text, i) => [text, (fits && String(items[i] || '').trim().slice(0, 200)) || text]);
    return await updateAthleteState(db, { translations: { lang: lng, pairs } });
  } catch {
    return state;
  }
}
