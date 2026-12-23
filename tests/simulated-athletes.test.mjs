// Faults found by scripts/simulate-athletes.mjs (100 invented athletes, twelve weeks of plans, 2026-12-23).
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { applyPlan, planChoice, planRacesNear, planSessionFor, planWeek, startPlan, stopPlan } from "../src/training-plans.js";
import { buildCyclingCoachV2 } from "../src/cycling-coach-v2.js";
import { planWeekRoles, recoveryWeek, rolesAfterRace } from "../src/week-planner.js";
import { generateStrengthPlan } from "../src/strength-generator.js";
import { SWIMMING_WORKOUTS } from "../src/swimming-workouts.js";
import { easyDaysAfterRace, pastRaces, withPlanRaces } from "../src/athlete-focus.js";
import { deficitStop } from "../src/deficit-guard.js";
import { weekProposal } from "../src/adaptive-week.js";
import { cohort, situations } from "../scripts/athlete-sim/cohort.mjs";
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

// D1 as the code uses it, over node:sqlite.
function planDb() {
  const sql = new DatabaseSync(":memory:");
  const statement = (text, args = []) => ({ bind: (...values) => statement(text, values), first: async () => sql.prepare(text).get(...args) ?? null, all: async () => ({ results: sql.prepare(text).all(...args) }), run: async () => sql.prepare(text).run(...args) });
  return { userId: 7, sql, prepare: text => statement(text), batch: async list => { for (const x of list) await x.run(); } };
}

test("the races of the plans are known around them, also after a new plan; not when the plan ended before the race", async () => {
  const db = planDb(), half = daysAgo => ({ date: "2027-03-28", daysAgo, sport: "run", km: 21.1 });
  await startPlan(db, { templateId: "run-half", startDate: "2027-01-04", raceDate: "2027-03-28" });
  assert.deepEqual(await planRacesNear(db, "2027-03-30"), [half(2)]);
  assert.deepEqual(await planRacesNear(db, "2027-03-14"), [half(-14)]);
  assert.deepEqual(await planRacesNear(db, "2027-03-13"), []);
  assert.deepEqual(await planRacesNear(db, "2027-04-19"), []);
  assert.deepEqual(await planRacesNear({ ...db, userId: 8 }, "2027-03-30"), [], "another user's plan");
  await startPlan(db, { templateId: "run-10k", startDate: "2027-03-29", raceDate: "2027-04-11" });
  db.sql.exec("UPDATE training_plans SET updated_at='2027-03-29 08:00:00' WHERE status='stopped'");
  assert.deepEqual((await planRacesNear(db, "2027-04-05")).map(r => [r.date, r.daysAgo]), [["2027-03-28", 8], ["2027-04-11", -6]], "the one behind and the one ahead");
  db.sql.exec("UPDATE training_plans SET updated_at='2027-03-20 08:00:00' WHERE status='stopped'");
  assert.deepEqual((await planRacesNear(db, "2027-04-05")).map(r => r.date), ["2027-04-11"], "stopped before the race");
});

test("the plan's race stands next to the main one; each distance has its easy days", () => {
  const main = { date: "2027-03-20", daysAgo: 10, sport: "run", km: 42.2 }, ten = { date: "2027-03-28", daysAgo: 2, sport: "run", km: 10 };
  assert.deepEqual(pastRaces(withPlanRaces({ pastRace: main }, [ten, { ...ten, daysAgo: -5 }])), [main, ten]);
  assert.deepEqual(pastRaces(withPlanRaces({}, [])), []);
  assert.deepEqual([10, 21.1, 42.2, 50].map(km => easyDaysAfterRace({ sport: "run", km })), [0, 5, 14, 21]);
});

test("the week after a half marathon has no hard run until the easy days end", () => {
  const roles = planWeekRoles([[], ["run"], [], ["run"], [], [], ["run"]]);
  const week = focus => rolesAfterRace(roles, "2027-03-29", focus).map(d => d.items?.[0]?.role);
  const half = { date: "2027-03-28", sport: "run", km: 21.1 }, plain = week({});
  assert.ok([plain[1], plain[3]].includes("quality"));
  for (const focus of [{ pastRace: half }, { planRaces: [half] }, { event: half }, { pastRace: { ...half, km: 10 }, planRaces: [half] }]) assert.deepEqual([week(focus)[1], week(focus)[3], week(focus)[6]], ["endurance", "endurance", plain[6]]);
  assert.deepEqual(week({ pastRace: { ...half, km: 10 } }), plain);
  const tested = rolesAfterRace(planWeekRoles([[], ["run"], [], ["run"], [], [], ["run"]]).map(d => ({ ...d, items: d.items.map(x => x.role === "quality" ? { ...x, test: { on: true } } : x) })), "2027-03-29", { planRaces: [half] });
  assert.ok(!tested.some(d => d.items.some(x => x.test)), "no test in the easy days");
  assert.deepEqual(week({ pastRace: { ...half, sport: "ride", km: 40 } }), plain);
});

test("the day coach keeps the run easy two days after a plan's marathon", () => {
  const day = (date, h = .8) => ({ date, daily: { training: { planned: [], completed: [{ type: "Run", name: "Run", date, durationHours: h, tss: h * 60 }] } } });
  const kind = focus => buildCyclingCoachV2({ date: "2027-03-30", today: "2027-03-30", daily: {}, week: { days: ["2027-03-16", "2027-03-18", "2027-03-21", "2027-03-23"].map(d => day(d)).concat(day("2027-03-28", 3.8)) }, fitness: { wellness: Array.from({ length: 28 }, (_, i) => ({ id: "2027-03-" + String(i + 1).padStart(2, "0"), ctl: 55, atl: 45, hrv: 60, restingHR: 50, sleepSecs: 28000 })) }, health: {}, availabilityMinutes: 75, experience: "experienced", sport: "run", goal: { focus: "threshold" }, focus }).recommendation;
  const marathon = { date: "2027-03-28", daysAgo: 2, sport: "run", km: 42.2 };
  assert.equal(kind({ sport: "running" }).session.kind, "threshold");
  const ten = { ...marathon, date: "2027-03-29", daysAgo: 1, km: 10 };
  for (const focus of [withPlanRaces({}, [marathon]), withPlanRaces({ pastRace: marathon }, [ten]), withPlanRaces({ pastRace: ten }, [marathon])]) assert.equal(kind(focus).session.kind, "endurance");
  assert.equal(kind(withPlanRaces({}, [ten])).session.kind, "threshold");
});

test("a weight-loss deficit stops around a plan's race as around the main one", () => {
  const stop = (date, extra) => deficitStop({ date, age: 35, ...extra });
  assert.equal(stop("2027-03-14", { planRaceDates: ["2027-03-28"] }), "race");
  assert.equal(stop("2027-04-04", { planRaceDates: ["2027-03-28"] }), "race");
  assert.equal(stop("2027-04-06", { planRaceDates: ["2027-03-28", "2027-04-15"] }), "race", "the next one is near");
  assert.equal(stop("2027-03-13", { planRaceDates: ["2027-03-28"] }), stop("2027-03-13"));
  assert.equal(stop("2027-04-01", { eventDate: "2027-09-01", planRaceDates: ["2027-03-28"] }), "race");
});

test("an athlete with days of their own is not told the week holds three activities at most", () => {
  const short = days => weekProposal({ prefs: { days, availability: Array.from({ length: 7 }, () => ({ minutes: 60, preferredSports: [] })), weeklyActivities: null }, start: "2027-03-29", today: "2027-03-29", focus: { sport: "running", mains: ["run"] }, history: [] }).warnings.some(w => /3 (activities|aktivity)/.test(w.text));
  assert.equal(short([[], ["run"], [], ["run"], [], ["run"], ["run"]]), false);
  assert.equal(short([[], [], [], [], [], [], []]), true);
});

test("illness, injury and two races in a row go through without an error", async () => {
  const real = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("no network"); };
  try {
    const all = situations(1), pick = [/^half, then a marathon/, /^injury 10 days, half/].map(r => all.find(a => r.test(a.situation || a.label)));
    const [races, injury] = await Promise.all(pick.map((a, i) => simulate(a, { weeks: [10, 8][i] })));
    for (const sim of [races, injury]) assert.deepEqual(sim.errors, []);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = real; }
});
