import test from 'node:test';
import assert from 'node:assert/strict';
import { capRunVolume } from '../src/week-planner.js';

// Training review point 18 (N4): the weekly run cap shortened a 70.3's 156 min run leg to 20 min, or left it out.
const week = items => ({ status: 'ok', items });
const race = { date: '2026-06-14', sport: 'run', role: 'race', minutes: 156, tss: 200 };
const easy = { date: '2026-06-10', sport: 'run', role: 'easy', minutes: 40, tss: 30 };

test("a race's run keeps its length under the weekly run cap", () => {
  for (const committed of [100, 110]) {
    const out = capRunVolume(week([easy, race]), { cap: 120 }, committed);
    assert.equal(out.items.find(x => x.role === 'race')?.minutes, 156);
  }
});

test('the other runs share what the race leaves, or go', () => {
  const out = capRunVolume(week([easy, race]), { cap: 300 }, 100);
  assert.equal(out.items.find(x => x.role === 'race').minutes, 156);
  assert.equal(out.items.find(x => x.role === 'easy').minutes, 40);
  const tight = capRunVolume(week([easy, race]), { cap: 260 }, 100);
  assert.equal(tight.items.find(x => x.role === 'race').minutes, 156);
  assert.equal(tight.items.find(x => x.role === 'easy'), undefined);
});

test('a week of only the race is not reported as limited', () => {
  const out = capRunVolume(week([race]), { cap: 120 }, 0);
  assert.equal(out.items[0].minutes, 156);
  assert.equal(out.runCap.limited, false);
});
