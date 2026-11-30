import test from 'node:test';
import assert from 'node:assert/strict';
import { proposeEmptyDays } from '../src/adaptive-week.js';
import { sanitizeWeekPlan } from '../src/week-planner.js';
import { generateStrengthPlan } from '../src/strength-generator.js';

// 636 check (staging, 2026-11-30): a new account with Ride as the main sport and
// only gym sessions in its Health history got a week of gym days and no ride.
test('the main sport gets its days even when the history has only another sport', () => {
  const prefs = sanitizeWeekPlan({ weeklyActivities: 5, availability: Array(7).fill({ minutes: 60 }) });
  const days = Array.from({ length: 21 }, (_, i) => new Date(Date.parse('2026-11-09T12:00:00Z') + i * 864e5).toISOString().slice(0, 10))
    .filter((_, i) => i % 3 !== 2)
    .map(date => ({ date, daily: { training: { completed: [{ type: 'WeightTraining', sport: 'strength' }] } } }));
  const focus = { sport: 'cycling', mains: ['ride'], sports: ['ride', 'strength'] };
  const out = proposeEmptyDays({ prefs, start: '2026-11-30', today: '2026-11-30', week: { days }, focus, history: days });
  const sports = out.days.flat();
  assert.ok(sports.filter(s => s === 'ride').length >= 2, 'rides: ' + sports.join(','));
  assert.ok(sports.includes('gym'), 'the gym the athlete does stays');
  // A side sport never done stays out: only the main one is added.
  const run = proposeEmptyDays({ prefs, start: '2026-11-30', today: '2026-11-30', week: { days }, focus: { ...focus, sports: ['ride', 'strength', 'run'] }, history: days });
  assert.ok(!run.days.flat().includes('run'));
});

// 636 check: without gym equipment a Pull day had only Bird Dog, so the next day
// did not count as pulled and Pull came back three days in a row.
test('a split never picks a part it cannot build, and does not repeat it', () => {
  const context = { date: '2026-12-05', trainingSetup: { equipment: [], stations: [] }, strength: { recentCompletedSets: [], plannedSessions: [] }, profile: { mainSport: 'cycling' } };
  const plans = [];
  for (const date of ['2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']) {
    const plan = generateStrengthPlan({ ...context, date, strength: { recentCompletedSets: [], plannedSessions: plans.map(p => ({ date: p.date, exercises: p.exercises })) } }, { durationMinutes: 60, weeklyGymDays: 5, blockDates: [] });
    plans.push({ date, name: plan.planName, exercises: [...new Set(plan.rows.filter(r => r[0] === 'WORK').map(r => r[1]))] });
  }
  for (const p of plans) assert.ok(p.exercises.length >= 3, p.date + ' ' + p.name + ': ' + p.exercises.join(', '));
  for (let i = 1; i < plans.length; i++) assert.notEqual(plans[i].name, plans[i - 1].name, plans.map(p => p.name).join(' / '));
});
