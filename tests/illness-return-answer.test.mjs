import test from 'node:test';
import assert from 'node:assert/strict';
import { illnessReturn, returnAnswer, returnDay } from '../src/illness-return.js';
import { withLang } from '../src/lang.js';

const back = { status: 'active', recoveredAt: '2026-12-01', sickFrom: '2026-11-28' };

test('Easing back in asks how a session felt, once a day', () => withLang('en', () => {
  assert.equal(illnessReturn(back, '2026-12-01').ask, undefined);
  const asked = illnessReturn(back, '2026-12-01', { trained: true });
  assert.equal(asked.ask, 'How did it feel?');
  assert.deepEqual(asked.options, ['fine', 'hard', 'symptoms']);
  const answered = { ...back, returnFeel: [returnAnswer(back, '2026-12-01', 'fine')] };
  const card = illnessReturn(answered, '2026-12-01', { trained: true });
  assert.equal(card.ask, undefined);
  assert.equal(card.answerText, 'Good. The next step as planned.');
}));

test('Felt hard repeats the step, Symptoms came back goes a step back, twice pauses', () => {
  assert.equal(returnDay(back, '2026-12-02'), 1);
  const hard = { ...back, returnFeel: [returnAnswer(back, '2026-12-02', 'hard')] };
  // The same day stays day 2; the next day is day 2 again and the easy days last a day longer.
  assert.equal(returnDay(hard, '2026-12-02'), 1);
  assert.equal(returnDay(hard, '2026-12-03'), 1);
  assert.equal(illnessReturn(hard, '2026-12-03').until, '2026-12-04');
  const symptoms = returnAnswer(back, '2026-12-02', 'symptoms');
  assert.equal(symptoms.shift, 2);
  assert.equal(symptoms.paused, undefined);
  assert.equal(returnDay({ ...back, returnFeel: [symptoms] }, '2026-12-03'), 0);
  // Day 1: back to day 1, never before it.
  assert.equal(returnAnswer(back, '2026-12-01', 'symptoms').shift, 1);
  const again = returnAnswer({ ...back, returnFeel: [symptoms] }, '2026-12-03', 'symptoms');
  assert.equal(again.paused, true);
  // An answer from an earlier illness does not count.
  assert.equal(returnDay({ ...back, returnFeel: [{ date: '2026-11-20', shift: 2 }] }, '2026-12-02'), 1);
  assert.equal(returnAnswer(back, '2026-12-10', 'fine'), null);
});
