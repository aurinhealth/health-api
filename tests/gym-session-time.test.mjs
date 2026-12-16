import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStrengthPlan } from '../src/strength-generator.js';
import { planValues } from '../src/gym-plan-store.js';
import { routineMinutes } from '../src/stretching.js';
import { gymPlanMinutes } from '../src/plan-context.js';

// Petr 2026-12-10: the time chosen for a gym workout is the whole session. The
// warm-up, the stretching and the cardio that are on take their minutes out of
// it and the plan is built for the rest.
const context = (trainingSetup = {}) => ({ date: '2026-10-04', strength: { recentCompletedSets: [] }, cycling: { recentActivities: [], plannedWorkouts: [] }, recovery: {}, trainingSetup });
const parts = plan => (plan.warmup?.minutes || 0) + (plan.stretching?.minutes || 0) + (plan.cardio?.start || 0) + (plan.cardio?.end || 0);

test('the chosen time holds the lifting, the warm-up, the stretching and the cardio', () => {
  for (const setup of [{}, { cardio: 'both' }, { cardio: 'none' }, { stretching: false }]) for (const minutes of [30, 45, 60, 75, 90]) {
    const plan = generateStrengthPlan(context(setup), { durationMinutes: minutes }), label = JSON.stringify(setup) + ' ' + minutes;
    assert.equal(plan.timing.requestedMinutes, minutes, label);
    assert.equal(plan.timing.liftMinutes + parts(plan), minutes, label);
    assert.ok(plan.timing.sessionMinutes <= minutes, label + ': ' + plan.timing.sessionMinutes);
    // The lifting keeps two thirds of the time: the cardio gives way first.
    assert.ok(plan.timing.liftMinutes >= Math.floor(minutes * 2 / 3) - 1, label + ': ' + plan.timing.liftMinutes);
    assert.ok(plan.rows.some(r => r[0] === 'WORK'), label);
    // The stored limit is the lifting's share, so the day's card adds up to the chosen time.
    const values = planValues(plan);
    assert.equal(values[4][1], plan.timing.liftMinutes, label);
    assert.equal(values[4][1] + routineMinutes(values), minutes, label);
    if (plan.timing.estimatedMinutes >= plan.timing.liftMinutes - 10) assert.equal(gymPlanMinutes(values), minutes, label);
  }
});

test('with every routine off the lifting has the whole time, and a plan without a chosen time is as before', () => {
  const plan = generateStrengthPlan(context({ warmup: false, stretching: false, cardio: 'none' }), { durationMinutes: 60 });
  assert.equal(plan.timing.liftMinutes, 60);
  assert.equal(plan.timing.sessionMinutes, plan.timing.estimatedMinutes);
  const free = generateStrengthPlan(context(), {});
  assert.equal(free.timing.liftMinutes, free.timing.requestedMinutes);
});

test('a 30 minute session has no cardio, and a short session with chosen muscles still builds', () => {
  const short = generateStrengthPlan(context({ cardio: 'both' }), { durationMinutes: 30 });
  assert.equal(short.cardio, null);
  assert.ok(new Set(short.rows.filter(r => r[0] === 'WORK').map(r => r[1])).size >= 2);
  for (const focusMuscles of [['chest', 'lats', 'quads'], ['chest', 'front_delts', 'side_delts', 'triceps', 'abs']]) for (const minutes of [25, 30, 35])
    assert.ok(generateStrengthPlan(context(), { durationMinutes: minutes, focusMuscles }).rows.some(r => r[0] === 'WORK'), focusMuscles + ' ' + minutes);
});
