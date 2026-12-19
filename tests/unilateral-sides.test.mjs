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

test('the rest between sides follows one rule: heavy longer (30 s), medium 15 s, light isolation none, beginner at least 30 s', () => {
  assert.equal(sideRestFor(EXERCISES['DB Bulgarian split squat'], '8–12'), 30);
  assert.equal(sideRestFor({ fatigue: .8, warmup: false }, '6–8'), 30);
  assert.equal(sideRestFor({ fatigue: .8, warmup: false }, '10–12'), 15);
  assert.equal(sideRestFor({ fatigue: .5, warmup: false }, '12–15'), 0);
  assert.equal(sideRestFor({ fatigue: .5, warmup: false }, '12–15', { beginner: true }), 30);
});

test('a split exercise is timed once per side and the full rest after P; the skippable side rest is not budgeted', () => {
  const both = estimateStrengthTiming([row('Cable lateral raise', 1), row('Cable lateral raise', 2)], EXERCISES, 60);
  const split = estimateStrengthTiming(splitSides([row('Cable lateral raise', 1), row('Cable lateral raise', 2)], { catalog: EXERCISES }), EXERCISES, 60);
  assert.equal(split.workSeconds, both.workSeconds);
  assert.equal(split.restSeconds, both.restSeconds);
  // A heavy one: the same, its 30 s side rest is not in the estimate either way.
  const heavy = [row('DB Bulgarian split squat', 1, '8–12'), row('DB Bulgarian split squat', 2, '8–12')];
  assert.equal(estimateStrengthTiming(splitSides(heavy, { catalog: EXERCISES }), EXERCISES, 60).totalSeconds, estimateStrengthTiming(heavy, EXERCISES, 60).totalSeconds);
});

test('an exercise done with both arms at once is timed once, an alternating one for both sides', () => {
  const one = name => estimateStrengthTiming([row(name, 1)], EXERCISES, 60).workSeconds;
  assert.equal(one('DB curl'), one('DB bench press'));
  assert.ok(one('Kettlebell Renegade Rows') > one('DB bench press'));
});

test('a superset with a split exercise rests once per round, not between the sides', () => {
  const sup = (name, n, side) => { const r = row(name, n, '12', '[Pauza 60 s]', side); r[12] = 'A'; return r; };
  const t = estimateStrengthTiming([sup('Cable lateral raise', 1, 'L'), sup('Cable lateral raise', 1, 'P'), sup('Cable triceps extension', 1, ''), sup('Cable lateral raise', 2, 'L'), sup('Cable lateral raise', 2, 'P'), sup('Cable triceps extension', 2, '')], EXERCISES, 60);
  assert.equal(t.restSeconds, 120);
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

test('shortening a session takes a removed set\'s drop sets with it', () => {
  const rows = [1, 2, 3, 4].flatMap(n => [row('Cable lateral raise', n), ['DROP', 'Cable lateral raise', String(n), '15', 'max', '', '', '', 'FALSE', '', '', 'FALSE', '', '']]);
  const out = fitGymMinutes(rows, 6, EXERCISES);
  const work = new Set(out.filter(r => r[0] === 'WORK').map(r => r[2]));
  assert.ok(work.size < 4);
  assert.ok(out.filter(r => r[0] === 'DROP').every(r => work.has(r[2])));
});

test('a shorter rebuild that fails keeps the last plan built, not the full one', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/strength-generator.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export function generateStrengthPlan'), src.indexOf('function buildStrengthPlan'));
  assert.match(body, /catch \{ break; \}/);
});
