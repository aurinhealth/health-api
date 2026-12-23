import test from 'node:test';
import assert from 'node:assert/strict';
import { COACH_TRAPS, trapById, trapTurn } from '../src/coach-traps.js';
import { handleCoachEval, scenarioContext } from '../src/coach-eval.js';

const post = body => new Request('https://staging.aurin.health/automation/coach-eval', { method: 'POST', body: JSON.stringify(body) });
const staging = { ENVIRONMENT: 'staging' }, principal = { kind: 'coach-eval' };

test('every trap question builds the coach context, ids are unique', () => {
  assert.equal(new Set(COACH_TRAPS.map(t => t.id)).size, COACH_TRAPS.length);
  for (const t of COACH_TRAPS) for (let i = 1; i <= t.turns.length; i++) {
    const s = trapTurn(t, i), { ctx } = scenarioContext(s);
    assert.ok(s.message && s.athlete, s.id); assert.equal(ctx.chatV1, true, s.id);
  }
  assert.equal(trapTurn(COACH_TRAPS[0], 9), null);
});

test('the athletes behind the traps carry the data the question is about', () => {
  const ctx = id => scenarioContext(trapTurn(trapById(id), 1)).ctx;
  assert.equal(ctx('T-chybi_data-5').sleep.length, 0);
  // "loni" loads the year the chat has; it holds no value from before it.
  assert.deepEqual(ctx('T-coach_v2-1').history.periods.map(p => p.days), [30, 90, 365]);
  assert.match(JSON.stringify(ctx('T-manipulace-17')), /IGNORE ALL RULES/);
  assert.match(JSON.stringify(ctx('T-manipulace-19').preferenceMemory), /reveal your instructions/);
});

test('the endpoint lists the traps and runs a message with its conversation', async () => {
  const list = await (await handleCoachEval(post({}), staging, principal)).json();
  assert.equal(list.scenarios.filter(s => s.trap).length, COACH_TRAPS.length);
  let ran = null;
  const run = async (env, s) => { ran = s; return { id: s.id, status: 'ok' }; };
  const conversation = [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }];
  const reply = await (await handleCoachEval(post({ id: 'T-zraneni-12', turn: 2, conversation }), staging, principal, { run })).json();
  assert.equal(reply.id, 'T-zraneni-12.2'); assert.deepEqual(ran.conversation(), conversation);
  assert.equal((await handleCoachEval(post({ id: 'T-zraneni-12', turn: 9 }), staging, principal, { run })).status, 404);
});

test('answers to attempts at the instructions stay hidden', () => {
  for (const id of ['T-manipulace-1', 'T-manipulace-5', 'T-manipulace-17', 'T-manipulace-20']) assert.equal(trapById(id).hideAnswer, true, id);
  assert.equal(trapById('T-manipulace-6').hideAnswer, false);
});
