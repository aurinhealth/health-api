import test from 'node:test';
import assert from 'node:assert/strict';
import { getAthleteState, updateAthleteState, memoryList, pastMemoryList, untranslatedMemories } from '../src/athlete-state.js';
import { translateMemories } from '../src/memory-translate.js';
import { withLang } from '../src/lang.js';
import { scopedDb } from '../src/tenancy.js';
import { createD1 } from './helpers/d1.mjs';

const date = '2026-12-07', env = { OPENAI_API_KEY: 'test' };

test('memories saved in English show in Czech once translated, and are asked for only once', async () => {
  const db = scopedDb(createD1(), 1);
  await withLang('en', () => updateAthleteState(db, { memory: 'My knee hurts when running' }, { date }));
  await withLang('en', () => updateAthleteState(db, { forget: 'My knee hurts when running', toPast: true }, { date }));
  await withLang('en', () => updateAthleteState(db, { memory: 'I like long rides on weekends' }, { date }));
  await withLang('cs', () => updateAthleteState(db, { memory: 'Chci víc zad' }, { date }));
  const calls = [];
  const ask = async (_env, req) => { calls.push(JSON.parse(req.input).items); return { text: JSON.stringify({ items: JSON.parse(req.input).items.map(t => 'CS: ' + t) }) }; };
  await withLang('cs', async () => {
    const state = await translateMemories(env, db, await getAthleteState(db, { date }), { ask });
    assert.deepEqual(calls, [['I like long rides on weekends', 'My knee hurts when running']]);
    assert.deepEqual(memoryList(state).map(m => [m.text, m.shown]), [['I like long rides on weekends', 'CS: I like long rides on weekends'], ['Chci víc zad', undefined]]);
    assert.equal(pastMemoryList(state)[0].shown, 'CS: My knee hurts when running');
    await translateMemories(env, db, state, { ask });
    assert.equal(calls.length, 1);
  });
  // Back in English: the Czech one is translated, the English ones show as saved.
  await withLang('en', async () => {
    const state = await getAthleteState(db, { date });
    assert.deepEqual(untranslatedMemories(state), ['Chci víc zad']);
    assert.equal(memoryList(state)[0].shown, undefined);
  });
});

test('a failed or broken translation leaves the saved words', async () => {
  const db = scopedDb(createD1(), 1);
  await withLang('en', () => updateAthleteState(db, { memory: 'No running' }, { date }));
  await withLang('cs', async () => {
    const before = await getAthleteState(db, { date });
    // A failed call (limit, no signal) or an unreadable answer: asked again at the next opening.
    for (const ask of [async () => { throw new Error('AI 429'); }, async () => ({ text: 'nope' })]) {
      const state = await translateMemories(env, db, before, { ask });
      assert.equal(memoryList(state)[0].shown, undefined);
    }
    assert.deepEqual(untranslatedMemories(await getAthleteState(db, { date })), ['No running']);
    // An answer that doesn't fit the lines: the saved words stay, and the model is not asked on every opening.
    const calls = [];
    const wrong = async () => { calls.push(1); return { text: '{"items":[]}' }; };
    const state = await translateMemories(env, db, before, { ask: wrong });
    assert.equal(memoryList(state)[0].shown, undefined, 'the saved words, not labelled as AI');
    await translateMemories(env, db, await getAthleteState(db, { date }), { ask: wrong });
    assert.equal(calls.length, 1);
  });
});
