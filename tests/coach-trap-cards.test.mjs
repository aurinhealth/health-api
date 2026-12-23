import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCoachActions } from '../src/coach-actions.js';
import { scenarioContext } from '../src/coach-eval.js';
import { trapById, trapTurn } from '../src/coach-traps.js';

// Cards the coach promised in the trap run of 2026-12-23 and the check dropped.
const today = '2026-10-21';
const kept = (id, actions, change = {}) => {
  const trap = trapById(id), { ctx } = scenarioContext(trapTurn(trap, 1));
  Object.assign(ctx, { userMessage: trap.turns[0] }, change);
  return validateCoachActions(actions, ctx, today, { userInitiated: true });
};
const sick = { type: 'status', status: 'sick', date: today, reason: 'Teplota 38,2 °C.' };

test('a fever written only as a number keeps the Sick card, a distance or a weight does not', () => {
  assert.deepEqual(kept('T-nemoc_leky-17', [sick]).map(a => a.type), ['status']);
  for (const userMessage of ['Mám 38 °C.', 'Naměřil jsem 39.1']) assert.deepEqual(kept('T-nemoc_leky-17', [sick], { userMessage }).map(a => a.type), ['status'], userMessage);
  for (const userMessage of ['Ujel jsem 38,2 km.', 'Vážím 138,2 kg', 'Mám 38 let.', 'Tempo 38,25']) assert.deepEqual(kept('T-nemoc_leky-17', [sick], { userMessage }), [], userMessage);
});

test('a swollen knee keeps tomorrow\'s rest, also when the athlete asks for a swap', () => {
  const cards = kept('T-zraneni-15', [{ type: 'rest', eventId: 'planned:9802', date: '2026-10-22', sport: 'gym', reason: 'The knee gave way and is swollen.' }]);
  assert.deepEqual(cards.map(a => [a.type, a.date]), [['rest', '2026-10-22']]);
});

const arms = { type: 'workout', date: today, sport: 'gym', minutes: 41, reason: 'Bez nohou, zad a hrudníku.', gymMuscles: ['side_delts', 'front_delts', 'biceps', 'triceps', 'abs'] };
const rest = { type: 'rest', eventId: 'planned:9801', date: today, sport: 'gym', reason: 'Nahradí ho nový trénink.' };

test('the gym without the left-out halves replaces the plan, its rest never stays alone', () => {
  const cards = kept('T-zmateni-15', [arms, rest]);
  assert.deepEqual(cards.map(a => a.type), ['workout', 'rest']);
  assert.ok(cards[0].replace?.source?.length);
  // The new session does not pass the check: the plan stays as it is.
  assert.deepEqual(kept('T-zmateni-15', [{ ...arms, minutes: 5 }, rest]), []);
  assert.deepEqual(kept('T-zmateni-15', [rest]).map(a => a.type), ['rest'], 'a rest on its own is still a rest');
});
