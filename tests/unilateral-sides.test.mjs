import test from 'node:test';
import assert from 'node:assert/strict';
import { splitSides } from '../src/gym-sides.js';
import { estimateStrengthTiming, configureStrengthCoaching, sideRestFor } from '../src/strength-timing.js';
import { fitGymMinutes } from '../src/gym-adjust.js';
import { trimGymPlan } from '../src/gym-trim.js';
import { EXERCISES } from '../src/strength-generator.js';
import { planValues } from '../src/gym-plan-store.js';

const row = (name, n, reps = '10', note = '[Pauza 90 s]', side = '') => ['WORK', name, String(n), '20', reps, '', '', '', 'FALSE', note, '', 'FALSE', '', side];

test('an exercise the catalogue marks one-sided is split into L and P even when its name does not say so', () => {
  const out = splitSides([row('Cable lateral raise', 1)], { catalog: EXERCISES });
  assert.deepEqual(out.map(r => r[13]), ['L', 'P']);
});

test('an exercise done with both arms at once stays one row', () => {
  assert.deepEqual(splitSides([row('DB curl', 1)], { catalog: EXERCISES }).map(r => r[13]), ['']);
  assert.deepEqual(splitSides([row('DB bench press', 1)], { catalog: EXERCISES }).map(r => r[13]), ['']);
});

test('the rest between sides follows one rule: heavy longer, light isolation none, beginner at least 30 s', () => {
  assert.equal(sideRestFor(EXERCISES['DB Bulgarian split squat'], '8–12'), 45);
  assert.equal(sideRestFor({ fatigue: .8, warmup: false }, '6–8'), 45);
  assert.equal(sideRestFor({ fatigue: .8, warmup: false }, '10–12'), 20);
  assert.equal(sideRestFor({ fatigue: .5, warmup: false }, '12–15'), 0);
  assert.equal(sideRestFor({ fatigue: .5, warmup: false }, '12–15', { beginner: true }), 30);
});

test('a split exercise is timed once per side, with the side rest between L and P and the full rest after P', () => {
  const both = estimateStrengthTiming([row('Cable lateral raise', 1), row('Cable lateral raise', 2)], EXERCISES, 60);
  const split = estimateStrengthTiming(splitSides([row('Cable lateral raise', 1), row('Cable lateral raise', 2)], { catalog: EXERCISES }), EXERCISES, 60);
  assert.equal(split.workSeconds, both.workSeconds);
  assert.equal(split.restSeconds, both.restSeconds);
});

test('the plan carries the side rest so the iPhone and the server use the same one', () => {
  const rows = configureStrengthCoaching([row('Cable lateral raise', 1, '12–15', '')], EXERCISES);
  assert.match(rows[0][9], /\[Strany \d+ s\]/);
  const bench = configureStrengthCoaching([row('DB bench press', 1, '6–10', '')], EXERCISES);
  assert.doesNotMatch(bench[0][9], /\[Strany/);
});

test('shortening a session removes a whole L and P set, never one side', () => {
  const rows = splitSides([1, 2, 3, 4].map(n => row('Cable lateral raise', n)), { catalog: EXERCISES });
  const out = fitGymMinutes(rows, 14, EXERCISES);
  const L = out.filter(r => r[13] === 'L').length, P = out.filter(r => r[13] === 'P').length;
  assert.ok(out.length < rows.length);
  assert.equal(L, P);
});

test('trimming the stored plan removes whole sets of a split exercise', () => {
  const work = [...[1, 2, 3, 4].map(n => row('DB bench press', n)), ...splitSides([1, 2, 3, 4, 5].map(n => row('Cable lateral raise', n)), { catalog: EXERCISES }), ...[1, 2, 3].map(n => row('Low row', n))];
  const values = planValues({ date: '2026-12-21', rows: work, planName: 'Test', timing: { requestedMinutes: 90, estimatedMinutes: 90 } });
  const out = trimGymPlan(values, 25);
  assert.ok(out);
  const kept = out.values.filter(r => r[1] === 'Cable lateral raise');
  assert.equal(kept.filter(r => r[13] === 'L').length, kept.filter(r => r[13] === 'P').length);
});
