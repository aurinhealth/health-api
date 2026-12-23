// Faults found by scripts/simulate-athletes.mjs (100 invented athletes, twelve weeks of plans, 2026-12-23).
import test from "node:test";
import assert from "node:assert/strict";
import { applyPlan, planChoice, planSessionFor, planWeek } from "../src/training-plans.js";
import { buildCyclingCoachV2 } from "../src/cycling-coach-v2.js";
import { recoveryWeek } from "../src/week-planner.js";
import { generateStrengthPlan } from "../src/strength-generator.js";
import { SWIMMING_WORKOUTS } from "../src/swimming-workouts.js";
import { cohort } from "../scripts/athlete-sim/cohort.mjs";
import { simulate } from "../scripts/athlete-sim/simulate.mjs";

test("a swim plan's technique day comes as planned on an easy day, its threshold day needs a hard one", () => {
  const technique = { kind: "quality", family: "swim-technique", level: 1 }, css = { kind: "quality", family: "swim-css", level: 1 };
  assert.match(planSessionFor("swim", technique, { coachKind: "endurance", minutes: 45 }).id, /technique/);
  assert.equal(planSessionFor("swim", technique, { coachKind: "recovery", minutes: 45 }), null);
  assert.equal(planSessionFor("swim", css, { coachKind: "endurance", minutes: 45 }), null);
  assert.ok(planSessionFor("swim", css, { coachKind: "threshold", minutes: 45 }));
});

test("a plan's swim keeps its metres in a longer slot; a short slot or an asked length changes it", () => {
  const items = [["2026-11-03", "endurance"], ["2026-11-05", "endurance"], ["2026-11-07", "long"]].map(([date, role]) => ({ date, sport: "swim", slot: 0, role, minutes: 60, tss: 50, intensity: .7 }));
  const week = applyPlan({ items }, { templateId: "swim-1500", startDate: "2026-11-02" }, "2026-11-02", { swimCss: 120 }).items;
  const long = week.find(x => x.plan.kind === "long"), workout = SWIMMING_WORKOUTS.find(w => w.id === long.plan.workoutId);
  assert.equal(long.minutes, workout.duration_minutes, "the week shows the swim's own length, not the free hour");
  assert.deepEqual(planSessionFor("swim", long.plan, { coachKind: "endurance", minutes: 60, swimCss: 120 }), { id: workout.id, minutes: null });
  assert.equal(planSessionFor("swim", long.plan, { coachKind: "endurance", minutes: 60, swimCss: 120, asked: true }).minutes, 60);
});

test("a swim plan's level does not shrink with the day's minutes; the easy swim grows up to the long one", () => {
  const plan = { templateId: "swim-1500", startDate: "2026-11-02" };
  const week = minutes => applyPlan({ items: [["2026-12-15", "quality"], ["2026-12-17", "endurance"], ["2026-12-19", "long"]].map(([date, role]) => ({ date, sport: "swim", slot: 0, role, minutes, tss: 20, intensity: .7 })) }, plan, "2026-12-14", { swimCss: 120, freeOn: () => 60 }).items;
  const small = week(20), big = week(75), long = w => w.find(x => x.plan.kind === "long"), easy = w => w.find(x => x.plan.kind === "easy");
  assert.equal(long(small).plan.workoutId, long(big).plan.workoutId);
  assert.ok(easy(big).minutes > easy(small).minutes && easy(big).minutes <= long(big).minutes);
});

test("a lighter week shortens the plan's long swim, whatever time is free", () => {
  const at = (from, extra = {}, plan = {}, recovery = {}) => applyPlan({ ...recovery, items: [[1, "endurance"], [3, "endurance"], [5, "long"]].map(([d, role]) => ({ date: "2026-12-" + (14 + d), sport: "swim", slot: 0, role, minutes: from, tss: 20, intensity: .7 })) }, { templateId: "swim-open-water", startDate: "2026-11-09", ...plan }, "2026-12-14", { swimCss: 120, freeOn: () => 90, ...extra }).items.find(x => x.plan.kind === "long").minutes;
  const full = at(20);
  assert.ok(full >= 35, "a usual week keeps the plan's metres");
  assert.ok(at(20, {}, {}, { recovery: true, recoveryReason: "hrv_trend" }) <= 25);
  assert.ok(at(20, {}, { returnFrom: "2026-12-14" }) <= 25);
  assert.equal(at(20, {}, {}, { recovery: true, recoveryReason: "plan" }), full, "the plan's own easier week has easier swims already");
});

test("two sessions on one day share its time, so the week shows the swim that opens", () => {
  const swim = { date: "2026-12-19", sport: "swim", slot: 0, role: "long", minutes: 20, tss: 20, intensity: .7 }, ride = { ...swim, sport: "ride", role: "endurance", minutes: 40 };
  const long = applyPlan({ items: [{ ...swim, date: "2026-12-15", role: "endurance" }, swim, ride] }, { templateId: "swim-open-water", startDate: "2026-11-09" }, "2026-12-14", { swimCss: 120, freeOn: () => 60 }).items.find(x => x.plan?.kind === "long");
  assert.ok(long.minutes <= 35);
  assert.equal(planSessionFor("swim", long.plan, { coachKind: "endurance", minutes: 30, swimCss: 120 }).id, long.plan.workoutId);
});

test("too little time for a long session gives a short easy one, not intervals", () => {
  for (const [sport, availabilityMinutes] of [["ride", 45], ["run", 35], ["swim", 30]]) {
    const wellness = Array.from({ length: 30 }, (_, i) => ({ id: "2026-11-" + String(i + 1).padStart(2, "0"), ctl: 40, atl: 38, hrv: 60, restingHR: 50, sleepSecs: 28000 }));
    const type = { ride: "Ride", run: "Run", swim: "Swim" }[sport], day = date => ({ date, daily: { training: { planned: [], completed: [{ type, name: "Easy", date, durationHours: .75, tss: 35 }] } } });
    const coach = buildCyclingCoachV2({ date: "2026-12-01", today: "2026-12-01", daily: {}, week: { days: ["2026-11-20", "2026-11-22", "2026-11-24", "2026-11-26", "2026-11-28"].map(day) }, fitness: { wellness }, health: {}, availabilityMinutes, experience: "regular", sport, goal: { focus: "long_endurance" } });
    assert.equal(coach.recommendation.session.kind, "endurance", sport);
  }
});

test("a beginner's load makes no recovery week, a falling HRV still does", () => {
  assert.equal(recoveryWeek({ base: 90, weekLoads: [140, 130, 120] }).recovery, false);
  assert.equal(recoveryWeek({ base: 90, weekLoads: [140], hrvDown: true }).reason, "hrv_trend");
  assert.equal(recoveryWeek({ base: 200, weekLoads: [230, 225, 220] }).reason, "three_weeks");
});

const gym = (over = {}) => ({ date: "2026-12-14", cycling: { recentActivities: [], plannedWorkouts: [] }, running: { recentActivities: [], plannedWorkouts: [] }, recovery: {}, strength: { recentCompletedSets: [] }, trainingSetup: { experience: "beginner", equipment: "gym", warmup: false, stretching: false }, ...over });
const shared = { recovery: true, reason: "three_weeks", known: true };
const squats = (date, reps, note) => [1, 2].map(set_no => ({ workout_date: date, type: "WORK", exercise: "Bodyweight Squat", actual_kg: 0, actual_reps: reps, planned_reps: String(reps), set_no, rpe: 8, completed: 1, note }));

test("the gym week after a lighter one is a full week again, unless the HRV is down; three weeks later it may be lighter", () => {
  const strength = { recentCompletedSets: squats("2026-12-09", 12, "odlehčený týden: 3 opakování v rezervě") };
  assert.ok(generateStrengthPlan(gym({ recoveryWeek: shared }), { durationMinutes: 60 }).deload);
  assert.ok(!generateStrengthPlan(gym({ recoveryWeek: shared, strength }), { durationMinutes: 60 }).deload);
  assert.ok(generateStrengthPlan(gym({ recoveryWeek: { ...shared, reason: "hrv_trend" }, strength }), { durationMinutes: 60 }).deload);
  assert.ok(generateStrengthPlan(gym({ recoveryWeek: { ...shared, reason: "heavy_last_week" }, strength }), { durationMinutes: 60 }).deload, "a sudden heavy week still lightens it");
  assert.ok(generateStrengthPlan(gym({ date: "2027-01-04", recoveryWeek: shared, strength }), { durationMinutes: 60 }).deload);
});

test("lighter sessions in a row do not count the repetitions down", () => {
  const note = "deload week: 3 reps in reserve", strength = { recentCompletedSets: [...squats("2026-12-09", 11, note), ...squats("2026-12-07", 12, note)] };
  const plan = generateStrengthPlan(gym({ recoveryWeek: { ...shared, reason: "hrv_trend" }, strength }), { durationMinutes: 45, planPhase: { name: "Home", phaseName: "Base", sets: 3, reps: "12–15", rpe: "6", exercises: ["Bodyweight Squat"], rationale: "" } });
  assert.equal(plan.rows.find(r => r[0] === "WORK" && r[1] === "Bodyweight Squat")[4], "11");
});

test("a hard set logged in a lighter week still goes down in the next one", () => {
  const sets = rpe => [1, 2].map(set_no => ({ workout_date: "2026-12-09", type: "WORK", exercise: "Barbell Back Squat", actual_kg: 100, actual_reps: 8, planned_reps: "8", set_no, rpe, completed: 1, note: "deload week" }));
  const kg = rpe => parseFloat(generateStrengthPlan(gym({ recoveryWeek: { ...shared, reason: "hrv_trend" }, strength: { recentCompletedSets: sets(rpe) } }), { durationMinutes: 45, planPhase: { name: "Gym", phaseName: "Base", sets: 3, reps: "6–8", rpe: "7", exercises: ["Barbell Back Squat"], rationale: "" } }).rows.find(r => r[0] === "WORK" && r[1] === "Barbell Back Squat")[3]);
  assert.ok(kg(9) < 100);
  assert.equal(kg(7), 100);
});

test("an easy run today does not hide tomorrow's long run from the gym", () => {
  const run = (date, hours) => ({ date, start: date, type: "Run", name: "Run", durationHours: hours });
  const planned = [run("2026-12-14", .5), run("2026-12-15", 2)];
  assert.ok(generateStrengthPlan(gym({ running: { recentActivities: [], plannedWorkouts: planned, nextRun: planned[0] } }), { durationMinutes: 60 }).protectedLegs);
  assert.ok(!generateStrengthPlan(gym({ running: { recentActivities: [], plannedWorkouts: [planned[0]], nextRun: planned[0] } }), { durationMinutes: 60 }).protectedLegs);
});

test("back from an illness at the weekend, the next week is the easy one", () => {
  const proposal = { type: "return", days: 5, weeks: 1, options: ["light", "continue"] }, plan = { templateId: "run-marathon", startDate: "2026-09-07", raceDate: "2027-01-10", proposal };
  const back = (today, answered = today) => planChoice(plan, { ...proposal, back: today }, "light", { today: answered });
  const sunday = back("2026-11-15"), tuesday = back("2026-11-10");
  assert.equal(planWeek(sunday, "2026-11-16").spec.returning, true);
  assert.deepEqual(planWeek(sunday, "2026-11-16").spec.q, []);
  assert.equal(planWeek(sunday, "2026-11-23").spec.returning, undefined);
  assert.equal(planWeek(tuesday, "2026-11-09").spec.returning, true);
  assert.equal(planWeek(tuesday, "2026-11-16").spec.returning, undefined);
  assert.equal(planWeek(back("2026-11-10", "2026-11-13"), "2026-11-16").spec.returning, undefined, "the day of the return counts, not of the answer");
});

test("simulated athletes go through four weeks without an error or a network call", async () => {
  const real = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("no network"); };
  try {
    for (const i of [6, 20, 33, 57]) {
      const sim = await simulate(cohort(100, 1)[i - 1], { weeks: 4 });
      assert.deepEqual(sim.errors, []);
      assert.ok(sim.days.some(d => d.sessions.length));
    }
    assert.equal(calls, 0);
  } finally { globalThis.fetch = real; }
});
