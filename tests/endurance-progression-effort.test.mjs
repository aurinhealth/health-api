// Ride, run and swim plans move on only from key sessions done well (Petr
// 2026-11-28: the load went up whatever he felt; cycling and running coach).
import test from "node:test";
import assert from "node:assert/strict";
import { calculateCapabilityUpdate } from "../src/workout-library.js";
import { planTrend, planChoice } from "../src/training-plans.js";
import { planSportDates } from "../src/plan-context.js";

const level = { level: 3 };

test("done whole at RPE 9 or more: no step up (VO2max work only from 9.5)", () => {
  assert.equal(calculateCapabilityUpdate(level, { difficulty: 3, primary_system: "threshold" }, { completedPercent: 100, rpe: 9, survey: "completed" }).delta, 0);
  assert.equal(calculateCapabilityUpdate(level, { difficulty: 3, primary_system: "threshold" }, { completedPercent: 100, rpe: 10, survey: "completed" }).delta, 0);
  assert.ok(calculateCapabilityUpdate(level, { difficulty: 3, primary_system: "vo2max" }, { completedPercent: 100, rpe: 9, survey: "completed" }).delta > 0);
  assert.equal(calculateCapabilityUpdate(level, { difficulty: 3, primary_system: "vo2max" }, { completedPercent: 100, rpe: 9.5, survey: "completed" }).delta, 0);
  assert.ok(calculateCapabilityUpdate(level, { difficulty: 3, primary_system: "threshold" }, { completedPercent: 100, rpe: 7, survey: "completed" }).delta > 0);
});

test("a paired session cut short below the planned intensity lowers the level a little", () => {
  const auto = (completedPercent, intensityRatio) => calculateCapabilityUpdate(level, { difficulty: 3 }, { completedPercent, intensityRatio, survey: "auto_completed" }).delta;
  assert.equal(auto(80, 0.85), -0.04);
  assert.equal(auto(50, 0.8), -0.11);
  // Shorter at the planned intensity, or no measured intensity: no change.
  assert.equal(auto(60, 1), 0);
  assert.equal(auto(60, null), 0);
});

test("the trend reads the key sessions' median and offers a step up back when they feel very hard", () => {
  const monday = "2026-10-19", plan = { templateId: "run-10k", startDate: "2026-10-12", raceDate: "2026-12-20", raceKm: 10 };
  // Two easy key ratings are enough; one easy among hard ones is not.
  assert.equal(planTrend(plan, monday, { keysDone: true, rpe: [6, 6] }).proposal?.type, "harder");
  assert.equal(planTrend(plan, monday, { keysDone: true, rpe: [9, 9, 3] }).proposal, undefined);
  const stepped = { ...plan, stepUp: { from: "2026-10-12", by: 1 } };
  const back = planTrend(stepped, monday, { keysDone: true, rpe: [9, 9] });
  assert.equal(back.proposal?.type, "back");
  assert.deepEqual(back.stepUp, stepped.stepUp, "nothing changes before the answer");
  assert.equal(planChoice(back, back.proposal, "ok", { today: monday }).stepUp, null);
  assert.deepEqual(planTrend(stepped, monday, { keysDone: true, rpe: [8, 9] }).stepUp, stepped.stepUp);
});

test("a key day rated failed or under 85 % is not done", async () => {
  const env = { USER_ID: 1, DB: { prepare: sql => ({ bind: () => ({ all: async () => /workout_feedback/.test(sql)
    ? { results: [{ d: "2026-10-14", survey: "completed", p: 60 }] }
    : { results: ["2026-10-13", "2026-10-14"].map(d => ({ data_type: "activity", source_family: "intervals", start_time: d + "T07:00:00Z", end_time: d + "T08:00:00Z", payload_json: JSON.stringify({ type: "Run", moving_time: 3600, start_date_local: d + "T08:00:00" }) })) } }) }) } };
  const plan = { templateId: "run-10k", startDate: "2026-10-12" };
  const all = await planSportDates(env, plan, "2026-10-12", "2026-10-19");
  const done = await planSportDates(env, plan, "2026-10-12", "2026-10-19", { completedOnly: true });
  assert.ok(all.includes("2026-10-14"));
  assert.ok(!done.includes("2026-10-14") && done.includes("2026-10-13"));
});

test("the athlete's own full rating beats a short Intervals pairing of the same day", async () => {
  const feedback = [{ d: "2026-10-14", survey: "auto_completed", p: 83 }, { d: "2026-10-14", survey: "completed", p: 100 }, { d: "2026-10-13", survey: "failed", p: 100 }];
  const env = { USER_ID: 1, DB: { prepare: sql => ({ bind: () => ({ all: async () => /workout_feedback/.test(sql)
    ? { results: feedback }
    : { results: ["2026-10-13", "2026-10-14"].map(d => ({ data_type: "activity", source_family: "intervals", start_time: d + "T07:00:00Z", end_time: d + "T08:00:00Z", payload_json: JSON.stringify({ type: "Run", moving_time: 3600, start_date_local: d + "T08:00:00" }) })) } }) }) } };
  const done = await planSportDates(env, { templateId: "run-10k", startDate: "2026-10-12" }, "2026-10-12", "2026-10-19", { completedOnly: true });
  assert.deepEqual(done, ["2026-10-14"]);
});

test("a step up goes back on the true median of two hard ratings, and an unanswered trend proposal ends with its week", async () => {
  const monday = "2026-10-19", plan = { templateId: "run-10k", startDate: "2026-10-12", raceDate: "2026-12-20", raceKm: 10 };
  const stepped = { ...plan, stepUp: { from: "2026-10-12", by: 1 } };
  assert.equal(planTrend(stepped, monday, { keysDone: true, rpe: [8, 10] }).proposal?.type, "back");
  const offered = planTrend(plan, monday, { keysDone: true, rpe: [6, 6] });
  assert.equal(planChoice(offered, offered.proposal, "keep", { today: monday }).stepUp ?? null, null);
  const nextWeek = planTrend(offered, "2026-10-26", {});
  assert.equal(nextWeek.proposal ?? null, null);
  // A step up starting this Monday is not offered back on the weeks before it.
  assert.equal(planTrend({ ...plan, stepUp: { from: monday, by: 1 } }, monday, { keysDone: true, rpe: [9, 10] }).proposal ?? null, null);
});
