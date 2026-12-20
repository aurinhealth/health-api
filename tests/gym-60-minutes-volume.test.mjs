// A 60-minute gym session is the whole session (warm-up, cardio and stretching
// included), but its sets follow those 60 minutes, not the lifting left after
// them: it gave 2 sets of every exercise and no arms on an upper day
// (training review 2026-12-18, point 22).
import test from "node:test";
import assert from "node:assert/strict";
import { generateStrengthPlan, plannedSessionFromRows } from "../src/strength-generator.js";

const week = (setup = {}) => {
  const planned = [], plans = [];
  for (const date of ["2026-12-14", "2026-12-15", "2026-12-17", "2026-12-18"]) {
    const ctx = { date, strength: { recentCompletedSets: [], plannedSessions: [...planned] }, cycling: { recentActivities: [], plannedWorkouts: [] }, recovery: {}, athleteState: { status: "active", memories: [] }, trainingSetup: { equipment: "gym", goal: "muscle", experience: "regular", ...setup } };
    const plan = generateStrengthPlan(ctx, { durationMinutes: 60, weeklyGymDays: 4 });
    plans.push(plan); planned.push(plannedSessionFromRows(date, plan.rows));
  }
  return plans;
};
const work = plan => plan.rows.filter(r => r[0] === "WORK");

test("60 minutes with the default bike warm-up: main lifts get 3 sets, every session at least 12", () => {
  for (const plan of week()) {
    const sets = work(plan);
    assert.ok(sets.length >= 12, `${plan.planName}: ${sets.length} sets`);
    assert.equal(sets.filter(r => r[1] === sets[0][1]).length, 3, `${plan.planName}: first lift`);
    assert.ok(plan.timing.sessionMinutes <= 60);
  }
});

test("each upper day of a 60-minute split has an arm exercise", () => {
  const upper = week().filter(p => /Upper|Horní/.test(p.planName));
  assert.equal(upper.length, 2);
  for (const plan of upper) assert.ok(work(plan).some(r => /curl|triceps/i.test(r[1])), work(plan).map(r => r[1]).join(", "));
});
