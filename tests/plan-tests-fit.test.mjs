// The threshold and strength tests of a training plan: they get their whole length and compare with
// each other (hundred simulated athletes, 2026-12-23).
import test from "node:test";
import assert from "node:assert/strict";
import { applyPlan, gymPhaseFor, planLoad, planQuality, planWeek } from "../src/training-plans.js";
import { capRideLength, planWeekRoles, weekTargets } from "../src/week-planner.js";
import { generateStrengthPlan } from "../src/strength-generator.js";
import { capWeekTargets } from "../src/adaptive-week.js";
import { reviewDay } from "../src/coach-review.js";

const start = "2027-01-04", plan = { templateId: "ride-ftp", sport: "ride", startDate: start, status: "active" };
const days = [[], ["ride"], [], ["ride"], [], ["ride"], ["ride"]], dow = d => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7;
const week = (free, more = {}) => {
  const p = { ...plan, ...more }, pw = planWeek(p, start);
  const targets = weekTargets({ roles: planWeekRoles(days, { quality: planQuality(pw), prefer: "ride" }), ctl: 40, days: [], today: start, weekStart: start, plan: planLoad(pw) });
  return applyPlan(targets, p, start, { hasPower: true, freeOn: free && (d => free[dow(d)]) }).items.filter(x => x.sport === "ride");
};
const testsOf = items => items.filter(x => x.plan.kind === "test").map(x => dow(x.date));

test("the FTP test stays on its day with the time for it and moves to a day that has it", () => {
  const usual = testsOf(week(null));
  assert.equal(usual.length, 1);
  assert.deepEqual(testsOf(week([90, 90, 90, 90, 90, 90, 90])), usual);
  const short = week([30, 30, 30, 30, 30, 60, 60]), [day] = testsOf(short);
  assert.ok(day >= 5, "a weekend day has the hour");
  const left = short.find(x => dow(x.date) === usual[0]);
  assert.equal(left.plan.kind, "easy");
  assert.ok(left.minutes <= 30);
  assert.equal(short.filter(x => x.plan.kind === "quality").length, week(null).filter(x => x.plan.kind === "quality").length, "the other key session stays");
});

test("no day with an hour: no FTP test that week", () => {
  const items = week([30, 30, 30, 30, 30, 45, 45]);
  assert.deepEqual(testsOf(items), []);
  assert.equal(items.length, week(null).length);
});

test("the athlete still moves the test where they want it", () => {
  const free = [30, 30, 30, 30, 30, 60, 60], from = start.slice(0, 8) + String(4 + testsOf(week(free))[0]).padStart(2, "0"), to = "2027-01-05";
  assert.deepEqual(testsOf(week(free, { edits: { [from]: { to } } })), [1]);
});

test("the strength test lifts the same exercises at the start and at the end of the plan", () => {
  const gym = { templateId: "gym-strength", sport: "gym", startDate: start, status: "active" }, on = [["gym"], [], ["gym"], [], ["gym"], [], []];
  const names = date => {
    const phase = gymPhaseFor(gym, date, on);
    assert.ok(phase?.test, date);
    const p = generateStrengthPlan({ date, trainingSetup: { equipment: "gym" }, strength: { recentCompletedSets: [] }, adaptive: {}, training: {} }, { planPhase: phase, durationMinutes: 60 });
    return [...new Set(p.rows.filter(r => r[0] === "WORK").map(r => r[1]))].sort();
  };
  assert.deepEqual(names("2027-01-04"), names("2027-03-22"));
  assert.deepEqual(names("2027-01-04"), ["Barbell Back Squat", "Barbell Bench Press", "Barbell Deadlift"]);
});

test("the week shows the test's real length: neither the trainer nor a new rider's longest ride cuts it", () => {
  const free = [30, 30, 30, 30, 30, 60, 60], items = capRideLength({ items: week(free) }, { single: 40 }).items;
  const shown = capWeekTargets({ items }, { days, availability: free.map(minutes => ({ minutes })) }, [], {}).items.filter(x => x.plan?.kind === "test");
  assert.deepEqual(shown.map(x => x.minutes), [60]);
});

test("the day's review names the status in words", async () => {
  const text = (await reviewDay({}, { athleteState: "on_break" })).review.reasons.join(" ");
  assert.doesNotMatch(text, /on_break/);
  assert.match(text, /Pauza|Rest/);
});
