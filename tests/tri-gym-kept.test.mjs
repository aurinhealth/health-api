import test from 'node:test';
import assert from 'node:assert/strict';
import { proposeEmptyDays } from '../src/adaptive-week.js';
import { sanitizeWeekPlan } from '../src/week-planner.js';
import { triathlonSplit } from '../src/triathlon-split.js';

// Training review 2026-12-18, point 18 (B14): a triathlete without a plan who does
// gym and trains 7 times a week got 6 days (the brick's run shares a ride day) and
// no gym, so the 7th activity was lost.
const history = Array.from({ length: 21 }, (_, i) => new Date(Date.parse('2026-11-30T12:00:00Z') + i * 864e5).toISOString().slice(0, 10))
  .map((date, i) => ({ date, daily: { training: { completed: [i % 4 === 0 ? { type: 'WeightTraining', sport: 'strength' } : { type: 'Ride', sport: 'ride' }] } } }));
const focus = { sport: 'triathlon', mains: ['ride', 'run', 'swim'], sports: ['ride', 'run', 'swim', 'strength'] };
const week = count => {
  const prefs = sanitizeWeekPlan({ weeklyActivities: count, availability: Array(7).fill({ minutes: 90 }) });
  const split = triathlonSplit({ sessions: count, minutes: 630 });
  return proposeEmptyDays({ prefs, start: '2026-12-21', today: '2026-12-21', week: { days: history }, focus, history, split }).days;
};

test('a triathlete who does gym keeps it at 7 activities a week', () => {
  const days = week(7);
  assert.ok(days.flat().includes('gym'), days.map(d => d.join('+')).join(' | '));
  assert.equal(days.filter(d => d.length).length, 7);
});

test('the gym never pushes out an endurance session', () => {
  for (const count of [6, 7, 8]) {
    const days = week(count), split = triathlonSplit({ sessions: count, minutes: 630 });
    for (const s of ['ride', 'run', 'swim']) assert.ok(days.flat().filter(x => x === s).length >= split.sessions[s] - (s === 'run' && split.brick ? 1 : 0), `${count}: ${s} ` + days.map(d => d.join('+')).join(' | '));
  }
});
