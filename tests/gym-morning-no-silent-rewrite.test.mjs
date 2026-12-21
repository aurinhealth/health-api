// Training audit 2026-12-18 point 6: a plan changes only when the athlete applies it.
// The coach's morning edit of today's gym session came back as a suggestion card
// (Apply changes, Keep plan, Undo): Today must not run it on its own, and making
// the suggestion must not write the plan (gym-morning.test.mjs checks the data).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');

test('Today does not run the morning gym rewrite', () => {
  assert.doesNotMatch(source('entrypoint.js'), /coachMorningGym|morningGym\(|decideMorningGym/);
});

test('only the athlete\'s decision writes the plan', () => {
  const text = source('gym-morning.js'), decide = text.indexOf('export async function decideMorningGym');
  assert.ok(decide > 0);
  assert.doesNotMatch(text.slice(0, decide), /UPDATE gym_plans|INSERT INTO gym_plans|replaceStrengthPlanInDb|writeStrengthPlanToDb|saveGymPlan/);
});
