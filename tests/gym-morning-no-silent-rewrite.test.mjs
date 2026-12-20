// Training audit 2026-12-18 point 6: a plan changes only when the athlete applies it.
// The coach's morning edit of today's gym session must not run on its own from Today
// or be queued when a week day is saved, until it comes back as a suggestion card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8');

test('Today does not run the morning gym rewrite', () => {
  assert.doesNotMatch(source('entrypoint.js'), /coachMorningGym/);
});

test('saving a week gym day does not queue it for the morning rewrite', () => {
  assert.doesNotMatch(source('routes-gym.js'), /markGymForMorning/);
});
