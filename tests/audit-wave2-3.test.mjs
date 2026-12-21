import test from "node:test";
import assert from "node:assert/strict";
import { fitSteps } from "../src/fit-workout.js";
import { CYCLING_WORKOUTS } from "../src/cycling-workouts.js";
import { RUNNING_WORKOUTS } from "../src/running-workouts.js";
import { SWIMMING_WORKOUTS } from "../src/swimming-workouts.js";
import { weekTargets, raceDayRole, planWeekRoles } from "../src/week-planner.js";
import { capWeekTargets } from "../src/adaptive-week.js";
import { applyPlan, planEase } from "../src/training-plans.js";
import { checkWeek } from "../src/week-check.js";
import { resizeWorkout, rankWorkoutCandidates } from "../src/workout-library.js";
import { generateStrengthPlan, fitsEquipment } from "../src/strength-generator.js";
import { getTestWorkout } from "../src/threshold-check.js";

test("BEH-8 & TRI-8 & CYK-7: FIT export marks run/swim warmup & cooldown, hides % CSS on drills, and keeps free sprints open", () => {
  const runSteps = fitSteps({
    sport: "run",
    blocks: [
      { repeats: 1, steps: [{ seconds: 600, low: 78, high: 78 }] },
      { repeats: 4, steps: [{ seconds: 240, low: 106, high: 106 }, { seconds: 180, low: 72, high: 72 }] },
      { repeats: 1, steps: [{ seconds: 480, low: 76, high: 76 }] }
    ]
  }, { thresholdPace: 270 });
  assert.equal(runSteps[0].intensity, 2, "Run warmup should be INTENSITY.warmup (2)");
  assert.equal(runSteps.at(-1).intensity, 3, "Run cooldown should be INTENSITY.cooldown (3)");

  const swimSteps = fitSteps({
    sport: "swim",
    blocks: [
      { repeats: 1, steps: [{ meters: 200, low: 86, high: 86, label: "rozplavání" }] },
      { repeats: 1, steps: [{ meters: 50, low: 88, high: 88, label: "prsty po hladině", drill: true }] },
      { repeats: 1, steps: [{ meters: 100, low: 84, high: 84, label: "vyplavání" }] }
    ]
  });
  assert.equal(swimSteps[0].intensity, 2, "Swim warmup should be INTENSITY.warmup (2)");
  assert.equal(swimSteps.at(-1).intensity, 3, "Swim cooldown should be INTENSITY.cooldown (3)");
  assert.ok(!/% CSS/.test(swimSteps[1].name), `Drill should not show % CSS, got: ${swimSteps[1].name}`);

  const sprintSteps = fitSteps({
    sport: "ride",
    blocks: [{ repeats: 1, steps: [{ seconds: 10, low: 200, high: 200, free: true, label: "Sprint" }] }]
  });
  assert.equal(sprintSteps[0].targetType, 2, "Free sprint should use TARGET.open (2)");
});

test("CYK-4 & BEH-5: weekTargets caps recovery duration and raceDayRole eases quality within 3 days of race", () => {
  const roles = planWeekRoles([[], ["ride"], ["ride"], ["ride"], [], ["ride"], ["ride"]], { mainSport: "ride" });
  const wt = weekTargets({ roles, ctl: 120, today: "2026-06-15", weekStart: "2026-06-15" });
  const rec = wt.items.filter(x => x.role === "recovery");
  for (const r of rec) assert.ok(r.minutes <= 60, `Cycling recovery at CTL 120 should be <=60m, got ${r.minutes}`);

  const q3 = raceDayRole({ sport: "run", role: "quality", share: 1 }, "2026-06-18", "2026-06-21");
  assert.equal(q3.role, "endurance", "Quality 3 days before race should ease to endurance");
});

test("CYK-5: taper penalizes torque/low-cadence workouts in rankWorkoutCandidates", () => {
  const vo2s = CYCLING_WORKOUTS.filter(w => w.primary_system === "vo2max" && w.duration_minutes >= 60 && w.duration_minutes <= 95);
  const ranked = rankWorkoutCandidates(vo2s, { system: "vo2max", durationMinutes: 90 }, { phase: "taper", readiness: "green", targetDifficulty: 4 });
  assert.notEqual(ranked[0].id, "public-uae-torque-bursts");
});

test("CYK-6: yellow morning in week-check eases hard session to endurance (matching daily coach)", () => {
  const res = checkWeek({
    today: "2026-06-16", from: "2026-06-16", to: "2026-06-21",
    sessions: [{ id: "1", date: "2026-06-16", sport: "ride", kind: "vo2max", minutes: 90, name: "VO2 5x4" }],
    readiness: { zone: "yellow", score: 52 }, strain: { level: 1, chips: [] }, morning: true
  });
  assert.equal(res.changes[0]?.to?.kind, "endurance");
});

test("CYK-3 & BEH-3 & BEH-4: cycling recovery uses Z1, ultra backToBack fires on Saturday, marathon caps to 1 extra quality on MP long week", () => {
  const rideRoles = planWeekRoles([[], ["ride"], ["ride"], ["ride"], [], ["ride"], ["ride"]], { mainSport: "ride" });
  const rideTargets = weekTargets({ roles: rideRoles, ctl: 65, today: "2026-03-16", weekStart: "2026-03-16" });
  const ridePlan = applyPlan(rideTargets, { templateId: "ride-granfondo", startDate: "2026-03-02" }, "2026-03-16");
  const rideRec = ridePlan.items.find(x => x.role === "recovery");
  if (rideRec) assert.equal(rideRec.plan.family, "recovery");

  const runRoles = planWeekRoles([[], ["run"], ["run"], ["run"], [], ["run"], ["run"]], { mainSport: "run" });
  const ultraTargets = weekTargets({ roles: runRoles, ctl: 65, today: "2026-06-29", weekStart: "2026-06-29" });
  const ultra = applyPlan(ultraTargets, { templateId: "run-ultra", startDate: "2026-05-11" }, "2026-06-29");
  const longs = ultra.items.filter(x => x.role === "long");
  assert.equal(longs.length, 2, "Ultra W08 should have both Saturday backToBack and Sunday long run");

  const maraRoles = planWeekRoles([["run"], ["run"], ["run"], ["run"], [], ["run"], ["run"]], { mainSport: "run" });
  const maraTargets = weekTargets({ roles: maraRoles, ctl: 80, today: "2026-06-22", weekStart: "2026-06-22" });
  const mara = applyPlan(maraTargets, { templateId: "run-marathon", startDate: "2026-05-11" }, "2026-06-22");
  const qual = mara.items.filter(x => x.role === "quality");
  assert.ok(qual.length <= 1, `Marathon MP long week should have <=1 other quality session, got ${qual.length}`);
  const maraLong = mara.items.find(x => x.role === "long");
  for (const e of mara.items.filter(x => x.role === "endurance")) {
    assert.ok(e.minutes < maraLong.minutes, `Easy run (${e.minutes}m) must be shorter than long run (${maraLong.minutes}m)`);
  }
});

test("TRI-5 & TRI-6 & TRI-7 & TRI-9 & TRI-12: triathlon red morning, double-day priority, advanced swim catalog, swim-continuous difficulty, and swim+gym", () => {
  // TRI-5: a triathlon plan moves no sessions, so a red morning offers the day off and a yellow one nothing
  const triTargets = {
    items: [
      { date: "2026-06-16", sport: "run", slot: 0, role: "quality", plan: { templateId: "tri-olympic", kind: "quality", family: "run-cruise" } },
      { date: "2026-06-18", sport: "run", slot: 0, role: "endurance", plan: { templateId: "tri-olympic", kind: "easy", family: "run-easy" } }
    ]
  };
  const triPlan = { templateId: "tri-olympic", startDate: "2026-05-04" };
  assert.equal(planEase(triPlan, triTargets, "2026-06-16", "red", { hrv: 40 })?.option, "skip");
  assert.equal(planEase(triPlan, triTargets, "2026-06-16", "yellow"), null);

  // TRI-6: double day prioritizes quality over recovery
  const capped = capWeekTargets({
    items: [
      { date: "2026-06-19", sport: "ride", role: "recovery", minutes: 45, tss: 20 },
      { date: "2026-06-19", sport: "run", role: "quality", minutes: 60, tss: 70 }
    ]
  }, { availability: { 4: { minutes: 90 } } }, [], {});
  const qItem = capped.items.find(x => x.role === "quality");
  assert.equal(qItem.minutes, 60, "Key run quality should keep full 60m on 90m double day");

  // TRI-7 & TRI-9: advanced swim catalog & continuous difficulty > 1
  const maxCss = Math.max(...SWIMMING_WORKOUTS.filter(w => w.family === "swim-css").map(w => w.distance_meters));
  assert.ok(maxCss >= 2400, `Expected swim-css up to >=2400m, got ${maxCss}`);
  const cont4k = SWIMMING_WORKOUTS.find(w => w.id === "swim-continuous-4000");
  assert.ok(cont4k.difficulty > 3, `swim-continuous-4000 difficulty should be >3, got ${cont4k.difficulty}`);

  // TRI-12: swim quality day does not force gym_upper
  const swimGymRoles = planWeekRoles([["swim", "gym"], [], ["swim"], [], ["swim"], [], []], { mainSport: "swim" });
  const monGym = swimGymRoles[0].items.find(x => x.sport === "gym");
  assert.equal(monGym.role, "gym_full");
});

test("GYM-4 & GYM-5 & GYM-7: home back pulls, yellow readiness volume drop, and compound->isolation->core ordering", () => {
  assert.equal(fitsEquipment("Single-Arm Dumbbell Row", { stations: ["dumbbells", "floor_mats"] }), true);
  assert.equal(fitsEquipment("Prone Y-T Raise", { stations: ["floor_mats"] }), true);

  const baseCtx = (score, volMod) => ({
    date: "2026-06-15",
    profile: { mainSport: "cycling" },
    trainingSetup: { daysPerWeek: 3, experience: "intermediate", stations: ["barbell", "dumbbells", "cables", "machines", "adjustable_bench", "floor_mats"], warmup: false, stretching: false, cardio: "none" },
    adaptive: { recovery: { score, zone: score >= 70 ? "green" : "yellow" }, strengthVolumeModifier: volMod },
    athleteState: { status: "active", memories: [] },
    running: { recentActivities: [], plannedWorkouts: [] },
    cycling: { recentActivities: [], plannedWorkouts: [] },
    strength: { history: [], plannedSessions: [] }
  });
  const green = generateStrengthPlan(baseCtx(85, 1), { durationMinutes: 60 });
  const yellow = generateStrengthPlan(baseCtx(62, 0.85), { durationMinutes: 60 });
  const acute = generateStrengthPlan(baseCtx(50, 0.85), { durationMinutes: 60 });
  const workSets = p => p.rows.filter(r => r[0] === "WORK").length;
  assert.ok(workSets(yellow) < workSets(green), `Yellow sets (${workSets(yellow)}) should be < green (${workSets(green)})`);
  assert.ok(workSets(acute) < workSets(green), `Acute sets (${workSets(acute)}) should be < green (${workSets(green)})`);

  // GYM-7: core comes last in Full Body
  const exOrder = [...new Set(green.rows.filter(r => r[0] === "WORK").map(r => r[1]))];
  const coreIdx = exOrder.findIndex(n => /crunch|pallof|bird dog|dead bug|plank/i.test(n));
  if (coreIdx >= 0) assert.equal(coreIdx, exOrder.length - 1, `Core should be last, got order: ${exOrder.join(" -> ")}`);
});

test("CYK-9 & CYK-10 & BEH-11 & BEH-12 & TRI-14: duration accuracy, durability resize, 45m run-vo2, running notes, CSS test wall rest", () => {
  const z2f180 = CYCLING_WORKOUTS.find(w => w.id === "pfd-z2-force-180");
  assert.equal(z2f180.duration_minutes, 180);
  const spin45 = CYCLING_WORKOUTS.find(w => w.id === "pfd-recovery-spinups-45");
  assert.equal(spin45.duration_minutes, 45);

  const dur60 = resizeWorkout(CYCLING_WORKOUTS.find(w => w.id === "pfd-z2-durability-120"), 60);
  assert.equal(dur60.family, "z2");

  assert.ok(RUNNING_WORKOUTS.some(w => w.family === "run-vo2" && w.duration_minutes === 45), "Native 45m run-vo2 should exist");
  const resizedRun = resizeWorkout(RUNNING_WORKOUTS.find(w => w.id === "run-vo2-5x4-60"), 40);
  assert.ok(!/rozjetí|vyjetí|jízdy/i.test((resizedRun.resize_notes || []).join(" ")), `Running resize notes shouldn't use cycling terms: ${resizedRun.resize_notes}`);

  const cssTest = getTestWorkout("test-swim-css");
  const steps = JSON.parse(cssTest.structure_json);
  assert.ok(steps.some(s => s.rest && s.durationMinutes === 5), "CSS test should include 5 min wall rest between 400m and 200m");
});
