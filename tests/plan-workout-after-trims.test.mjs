// Prověrka tréninků 2026-12-18, bod 16: the week said 75 min and the workout
// took 90, because the workout was picked before the free time cut the
// session. The plan's workout is picked again after every cut.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planWorkoutsFit, planWorkoutId } from "../src/training-plans.js";
import { CYCLING_WORKOUTS } from "../src/cycling-workouts.js";

test("a plan session cut to 75 min gets the plan's workout of that length", () => {
  const family = CYCLING_WORKOUTS.find(w => w.family && CYCLING_WORKOUTS.filter(v => v.family === w.family).length > 2).family;
  const long = planWorkoutId("ride", { family }, 120), item = { date: "2026-12-21", sport: "ride", minutes: 75, planMinutes: 120, plan: { family, workoutId: long } };
  const out = planWorkoutsFit({ status: "ok", items: [item, { ...item, sport: "swim" }, { date: "2026-12-22", sport: "gym", minutes: 60 }] });
  assert.equal(out.items[0].plan.workoutId, planWorkoutId("ride", { family }, 75));
  assert.notEqual(out.items[0].plan.workoutId, long);
  assert.equal(out.items[1].plan.workoutId, long, "a swim keeps its workout");
  assert.deepEqual(out.items[2], { date: "2026-12-22", sport: "gym", minutes: 60 });
});

test("the week targets pick the workouts after all cuts", () => {
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /const capped=capWeekTargets\(capRideLength\(capRunVolume\(/);
  assert.match(src, /const out=planWorkoutsFit\([^\n]*holdWeek\(capped,prefs\)\?\.targets\|\|capped:capped\)/);
});

test("a ride made shorter indoors, or by a few minutes, also gets a workout of its length", () => {
  const family = CYCLING_WORKOUTS.find(w => w.family && CYCLING_WORKOUTS.filter(v => v.family === w.family).length > 2).family;
  const long = planWorkoutId("ride", { family }, 120), len = Number(/~(\d+)$/.exec(long)?.[1]) || CYCLING_WORKOUTS.find(w => w.id === long).duration_minutes;
  // Indoors: no planMinutes, no cappedFrom.
  const indoor = planWorkoutsFit({ items: [{ date: "2026-12-21", sport: "ride", minutes: 85, environment: "indoor", plan: { family, workoutId: long } }] });
  assert.equal(indoor.items[0].plan.workoutId, planWorkoutId("ride", { family }, 85));
  // A session as long as its workout keeps it.
  const same = planWorkoutsFit({ items: [{ date: "2026-12-21", sport: "ride", minutes: len, plan: { family, workoutId: long } }] });
  assert.equal(same.items[0].plan.workoutId, long);
});

test("a run capped by five minutes gets its shorter workout too", () => {
  const family = "run-easy", id = planWorkoutId("run", { family }, 60);
  const out = planWorkoutsFit({ items: [{ date: "2026-12-21", sport: "run", minutes: 55, cappedFrom: 60, plan: { family, workoutId: id } }] });
  assert.equal(out.items[0].plan.workoutId, planWorkoutId("run", { family }, 55));
  assert.notEqual(out.items[0].plan.workoutId, id);
});

test("a ride five minutes shorter, with no mark, gets its workout of that length", () => {
  const family = CYCLING_WORKOUTS.find(w => w.family && CYCLING_WORKOUTS.filter(v => v.family === w.family).length > 2).family;
  const long = planWorkoutId("ride", { family }, 120);
  const out = planWorkoutsFit({ items: [{ date: "2026-12-21", sport: "ride", minutes: 115, plan: { family, workoutId: long } }] });
  assert.equal(out.items[0].plan.workoutId, planWorkoutId("ride", { family }, 115));
});
