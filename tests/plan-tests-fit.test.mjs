// The threshold and strength tests of a training plan: they get their whole length and compare with
// each other (hundred simulated athletes, 2026-12-23).
import test from "node:test";
import assert from "node:assert/strict";
import { activePlan, applyPlan, gymPhaseFor, inPlanWeek, startPlan, savePlanState, planLoad, planMovedDate, planQuality, planSports, planTest, planWeek } from "../src/training-plans.js";
import { capRideLength, planRoleOptions, planWeekRoles, saveWeekPlan, weekTargets } from "../src/week-planner.js";
import { generateStrengthPlan } from "../src/strength-generator.js";
import { capWeekTargets } from "../src/adaptive-week.js";
import { weekRoleOptions } from "../src/plan-context.js";
import { getChecks, saveCheck } from "../src/threshold-check.js";
import { thresholdCheckState } from "../src/threshold-check-state.js";
import { createD1 } from "./helpers/d1.mjs";
import { reviewDay } from "../src/coach-review.js";

const start = "2027-01-04", plan = { templateId: "ride-ftp", sport: "ride", startDate: start, status: "active" };
const days = [[], ["ride"], [], ["ride"], [], ["ride"], ["ride"]], dow = d => (new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7, at = i => "2027-01-" + String(4 + i).padStart(2, "0");
// covered: weekdays whose ride is already done or in the calendar. today: the week from that day on, as weekProposal has it.
const week = (free, { covered = [], today = start, on = days, ...more } = {}) => {
  const p = { ...plan, ...more }, pw = planWeek(p, start), kind = p.sport;
  const roles = planWeekRoles(on, { ...planRoleOptions(p, planQuality(pw), planSports(p), planTest(pw, p)), minutes: free });
  const targets = weekTargets({ roles, ctl: 40, days: covered.map(i => ({ date: at(i), done: 0, planned: 0, sports: [kind] })), today, weekStart: start, plan: planLoad(pw) });
  return applyPlan(targets, p, start, { hasPower: true, swimCss: 120, freeOn: free && (d => free[dow(d)]) }).items.filter(x => x.sport === kind);
};
const kinds = items => Object.fromEntries(items.map(x => [dow(x.date), x.plan.kind])), testsOf = items => items.filter(x => x.plan.kind === "test").map(x => dow(x.date));
const short = [30, 30, 30, 30, 30, 60, 60];

test("the FTP test stays on its day with the time for it and moves to a day that has it", () => {
  assert.deepEqual(kinds(week(null)), { 1: "test", 3: "quality", 5: "easy", 6: "easy" });
  assert.deepEqual(testsOf(week([90, 90, 90, 90, 90, 90, 90])), [1]);
  assert.deepEqual(kinds(week(short)), { 1: "easy", 3: "quality", 5: "test", 6: "easy" });
  assert.deepEqual(kinds(week([30, 30, 30, 60, 30, 30, 30])), { 1: "easy", 3: "test", 5: "quality", 6: "recovery" }, "the long day has the only hour");
});

test("the week screen, the day coach and the gym get the test's minutes and the plan from the same place", async () => {
  const pw = planWeek(plan, start);
  assert.deepEqual((await weekRoleOptions({}, null, plan, pw)).test, { minutes: 60, from: 0 });
  assert.equal((await weekRoleOptions({}, null, plan, planWeek(plan, "2027-01-11"))).test, undefined, "a week without a test");
  const db = createD1(); db.userId = 7;
  assert.equal(await inPlanWeek(db, start), false);
  await startPlan(db, { templateId: "ride-ftp", startDate: start }, "2027-01-02");
  assert.equal(await inPlanWeek(db, "2027-01-20"), true);
  assert.equal(await inPlanWeek(db, "2027-06-01"), false, "after its end");
  assert.equal(await inPlanWeek(db, "2027-01-20"), true, "asking about a later day does not end it");
});

test("no day with an hour, or only one next to the other key session: no FTP test that week", () => {
  assert.deepEqual(testsOf(week([30, 30, 30, 30, 30, 45, 45])), []);
  assert.equal(week([30, 30, 30, 30, 30, 45, 45]).length, 4);
  const items = week([30, 30, 30, 30, 60, 30, 30], { on: [[], ["ride"], [], ["ride"], ["ride"], ["ride"], ["ride"]] });
  const hard = items.filter(x => ["test", "quality"].includes(x.plan.kind)).map(x => dow(x.date));
  assert.ok(hard.every((d, i) => !i || d - hard[i - 1] >= 2), JSON.stringify(hard));
});

test("a test done or in the calendar does not come back on another day, nor midweek", () => {
  assert.deepEqual(kinds(week(short, { covered: [5] })), { 1: "easy", 3: "quality", 6: "easy" });
  assert.deepEqual(kinds(week(null, { covered: [1] })), { 3: "quality", 5: "easy", 6: "easy" });
  assert.deepEqual(kinds(week(short, { today: at(2) })), { 3: "quality", 5: "test", 6: "easy" });
});

test("the athlete still moves the test where they want it; an easy session moved leaves it alone", () => {
  assert.deepEqual(testsOf(week(short, { edits: { [at(5)]: { to: at(1) } } })), [1]);
  assert.deepEqual(testsOf(week([30, 30, 90, 30, 30, 60, 60], { edits: { [at(1)]: { to: at(2) } } })), [5]);
  const swim = { templateId: "swim-css", sport: "swim", on: [[], ["swim"], [], ["swim"], [], ["swim"], []] };
  assert.deepEqual(testsOf(week([30, 30, 90, 30, 30, 60, 60], { ...swim, edits: { [at(1)]: { to: at(2) } } })), testsOf(week([30, 30, 90, 30, 30, 60, 60], swim)));
});

test("a plan started midweek has its test on a day left, the same in the week and in the proposal", () => {
  const three = [[], ["ride"], [], ["ride"], [], [], ["ride"]];
  assert.deepEqual(kinds(week(null, { on: three, firstDay: at(2) })), { 3: "test", 6: "easy" });
  for (const today of [start, at(2)]) assert.deepEqual(kinds(week(null, { firstDay: at(2), today })), { 3: "test", 5: "quality", 6: "easy" }, today);
  assert.deepEqual(kinds(week([30, 45, 90, 120, 90, 45, 30], { on: [["ride"], ["ride"], ["ride"], ["ride"], [], ["ride"], ["ride"]], firstDay: at(3) })), { 3: "test", 5: "quality", 6: "recovery" });
  for (const today of [start, at(2)]) assert.deepEqual(kinds(week(short, { firstDay: at(2), today })), { 3: "quality", 5: "test", 6: "easy" }, today);
});

test("the test leaves room for the day's other sessions when another day can take it", () => {
  const gym = [[], ["ride", "gym"], [], ["ride"], [], ["ride"], ["ride"]];
  assert.deepEqual(testsOf(week([60, 60, 60, 60, 60, 60, 60], { on: gym })), [3]);
  assert.deepEqual(testsOf(week([30, 60, 30, 30, 30, 30, 30], { on: gym })), [1], "no other day: with the gym");
  // An hour of gym already in the calendar fills the day: no test on top of it.
  const targets = { items: week([60, 60, 60, 60, 60, 60, 60]) }, prefs = { days, availability: Array.from({ length: 7 }, () => ({ minutes: 60 })) };
  const booked = capWeekTargets(targets, prefs, [{ date: at(1), daily: { training: { planned: [{ type: "WeightTraining", name: "Gym", durationHours: 1 }] } } }]);
  assert.deepEqual([testsOf(booked.items), booked.skipped.map(x => dow(x.date))], [[], [1]]);
});

test("no test the day before the athlete's own long day", () => {
  const pw = planWeek(plan, start), roles = planWeekRoles([[], ["ride"], [], ["ride"], ["ride"], ["ride"], ["ride"]], { ...planRoleOptions(plan, 1, planSports(plan), planTest(pw, plan)), minutes: [30, 30, 30, 30, 60, 120, 60], longDay: 5 });
  assert.equal(roles.findIndex(d => d.items.some(x => x.test?.on)), 6);
});

test("the scheduled threshold check is on the plan's test day and follows the athlete's move", async () => {
  const db = createD1(); db.userId = 7;
  const env = { DB: db, USER_ID: 7 }, today = "2027-01-02", saved = async () => (await getChecks(db)).ride?.testDate;
  await saveWeekPlan(db, { days, availability: short.map(minutes => ({ minutes })) }, start);
  await startPlan(db, { templateId: "ride-ftp", startDate: start }, today);
  await thresholdCheckState(env, { waitUntil() {} }, today);
  assert.equal(await saved(), at(5));
  const edit = async (edits, day = today) => { await savePlanState(db, { ...await activePlan(db, today), edits }); await thresholdCheckState(env, { waitUntil() {} }, day); return saved(); };
  assert.equal(await edit({ [at(5)]: { to: at(6) } }), at(6));
  assert.equal(await edit({ [at(5)]: { to: at(4) } }), at(4), "moved again");
  assert.equal(await edit({}), at(5), "taken back");
  assert.equal(await edit({ [at(5)]: { to: at(3) } }, at(3)), at(3), "to today");
  assert.equal(await edit({ [at(5)]: { skip: true } }), null);
  assert.equal((await getChecks(db)).ride.status, "dismissed");
  assert.equal(await edit({}), at(5), "back in the plan");
  // A day the athlete chose for the test stays.
  await saveCheck(db, "ride", { status: "scheduled", testId: "test-ride-ftp20", testDate: at(2) });
  assert.equal(await edit({ [at(5)]: { to: at(6) } }), at(2));
  assert.equal(planMovedDate({ edits: { [at(1)]: { to: at(5) } } }, at(5)), at(1), "swapped by the other one's move");
  assert.equal(planMovedDate({ edits: { [at(1)]: { skip: true } } }, at(1)), null);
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
