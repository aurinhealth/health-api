import test from 'node:test';
import assert from 'node:assert/strict';
import { weekProposal } from '../src/adaptive-week.js';
import { sanitizeWeekPlan } from '../src/week-planner.js';

// Training review 2026-12-18, point 18 (B14): a triathlete without a plan who does
// gym and trains 7 times a week got no gym (it needed 8 activities).
const history = Array.from({ length: 21 }, (_, i) => new Date(Date.parse('2026-11-30T12:00:00Z') + i * 864e5).toISOString().slice(0, 10))
  .map((date, i) => ({ date, daily: { training: { completed: [i % 4 === 0 ? { type: 'WeightTraining', sport: 'strength' } : { type: 'Ride', sport: 'ride' }] } } }));
const focus = { sport: 'triathlon', mains: ['ride', 'run', 'swim'], sports: ['ride', 'run', 'swim', 'strength'] };
const proposal = (count, past = history) => {
  const prefs = sanitizeWeekPlan({ weeklyActivities: count, availability: Array(7).fill({ minutes: 90 }) });
  const p = weekProposal({ prefs, start: '2026-12-21', today: '2026-12-21', state: { status: 'active' }, focus, history: past, week: { days: past } });
  return { p };
};
const sports = p => p.prefs.days.flat();

test('a triathlete who does gym keeps it at 7 activities and the week stays at 7', () => {
  const { p } = proposal(7);
  assert.ok(sports(p).includes('gym'), p.prefs.days.map(d => d.join('+')).join(' | '));
  const endurance = Object.values(p.split.sessions).reduce((a, b) => a + b, 0);
  assert.equal(endurance + 1, 7, 'the split gives one session to the gym');
});

test('without gym in the history, all 7 stay endurance', () => {
  const rides = history.map(d => ({ ...d, daily: { training: { completed: [{ type: 'Ride', sport: 'ride' }] } } }));
  const { p } = proposal(7, rides);
  assert.ok(!sports(p).includes('gym'));
  assert.equal(Object.values(p.split.sessions).reduce((a, b) => a + b, 0), 7);
});

test('6 activities stay endurance only, the gym does not push a session out', () => {
  const { p } = proposal(6);
  assert.ok(!sports(p).includes('gym'));
  assert.equal(Object.values(p.split.sessions).reduce((a, b) => a + b, 0), 6);
});

test('own days without gym keep all 7 endurance sessions', () => {
  const prefs = sanitizeWeekPlan({ weeklyActivities: 7, availability: Array(7).fill({ minutes: 90 }), days: [['swim'], ['ride'], ['run'], ['swim'], ['ride'], ['ride', 'run'], ['run']] });
  const p = weekProposal({ prefs, start: '2026-12-21', today: '2026-12-21', state: { status: 'active' }, focus, history, week: { days: history } });
  assert.equal(Object.values(p.split.sessions).reduce((a, b) => a + b, 0), 7);
});
