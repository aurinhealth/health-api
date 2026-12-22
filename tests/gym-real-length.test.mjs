// "Tohle je na 65 minut?" (Petr 2026-12-22): Build workout with chosen muscles gave 5 exercises and 10 sets
// for 65 minutes. The lighter day is meant; it must say its real length and why at the start of the text
// (the app folds it to two lines), and must not leave out a muscle group the athlete chose.
import test from "node:test";
import assert from "node:assert/strict";
import { generateStrengthPlan, EXERCISES, FOCUS_GROUPS } from "../src/strength-generator.js";
import { withLang } from "../src/lang.js";

const day = n => new Date(Date.parse("2026-12-22T12:00:00Z") - n * 86400000).toISOString().slice(0, 10);
const done = (exercise, ago) => [1, 2, 3].map(set_no => ({ workout_date: day(ago), exercise, type: "WORK", completed: 1, actual_kg: 40, actual_reps: 10, rpe: 8, set_no }));
const inARow = [...done("Leg Press", 1), ...done("Dumbbell Bench Press", 2)];
const plan = ({ history = [], score = 85, volume = 1, focus = ["upper_back", "lats", "rear_delts", "biceps"], minutes = 65, setup = {}, options = {}, context = {} } = {}) => withLang("en", () => generateStrengthPlan({
  date: day(0), strength: { recentCompletedSets: history, plannedSessions: [] }, cycling: { recentActivities: [], plannedWorkouts: [] }, recovery: {},
  adaptive: { recovery: { score }, strengthVolumeModifier: volume }, athleteState: { status: "active", memories: [] },
  trainingSetup: { equipment: "gym", goal: "strength_muscle", experience: "regular", ...setup }, ...context
}, { durationMinutes: minutes, focusMuscles: focus, ...options }));
const hard = { cycling: { recentActivities: [], plannedWorkouts: [{ date: day(-1), name: "VO2 5x4", intensity: true }], nextRide: { date: day(-1), name: "VO2 5x4", intensity: true, durationHours: 1 } } };
const names = p => [...new Set(p.rows.filter(r => r[0] === "WORK").map(r => r[1]))];
const trains = (p, group) => names(p).some(n => FOCUS_GROUPS[group].exercises.includes(n) || FOCUS_GROUPS[group].exercises.includes(EXERCISES[n].variantOf));

test("a lighter day keeps an exercise for every chosen muscle group", () => {
  for (const focus of [["upper_back", "lats", "rear_delts", "biceps"], ["upper_back", "lats", "side_delts", "biceps"], ["side_delts", "rear_delts", "chest"]])
    for (const cardio of ["start", "none"]) for (const day of [{ history: inARow }, { score: 50, volume: .75 }]) {
      const p = plan({ ...day, focus, setup: { cardio } });
      for (const group of focus) assert.ok(trains(p, group), `${group} missing: ${names(p).join(", ")}`);
    }
});

test("a lighter day still leaves out an exercise of a group that has two", () => {
  const p = plan({ history: inARow, setup: { cardio: "none" } });
  assert.equal(names(p).length, 5);
  assert.equal(p.rows.filter(r => r[0] === "WORK").length, 10);
});

test("a session well under the chosen time says its real length and the reason first", () => {
  const tired = plan({ score: 50, volume: .75 });
  assert.ok(tired.timing.sessionMinutes < 55);
  assert.ok(tired.rationale.startsWith(`This workout takes about ${tired.timing.sessionMinutes} min instead of 65: your recovery is lower today, so it has fewer sets. Goal`), tired.rationale);
  const row = plan({ history: inARow });
  assert.ok(row.rationale.startsWith(`This workout takes about ${row.timing.sessionMinutes} min instead of 65: you have several gym days in a row, so it has fewer sets. `), row.rationale);
  const small = plan({ focus: ["biceps"] });
  assert.match(small.rationale, /^This workout takes about \d+ min instead of 65; add another muscle group for a longer one\. /);
});

test("a normal day fills the chosen time and says nothing about it", () => {
  for (const minutes of [45, 65, 90]) {
    const p = plan({ minutes });
    assert.ok(p.timing.sessionMinutes >= minutes - 10 && p.timing.sessionMinutes <= minutes, `${minutes}: ${p.timing.sessionMinutes}`);
    assert.doesNotMatch(p.rationale, /This workout takes/);
  }
});

test("no length sentence when no length was asked for", () => {
  assert.doesNotMatch(plan({ options: { durationMinutes: undefined }, score: 50, volume: .75 }).rationale, /This workout takes/);
});

test("two shoulder parts picked next to three other groups both get an exercise", () => {
  for (const first of ["upper_back", "chest"]) {
    const focus = [first, "lats", "side_delts", "rear_delts", "biceps"], p = plan({ focus });
    for (const group of focus) assert.ok(trains(p, group), `${group} missing: ${names(p).join(", ")}`);
  }
});

test("the reason is the real one: a hard ride tomorrow or tired muscles, never \"add another group\"", () => {
  assert.match(plan({ focus: ["quads", "hamstrings"], context: hard }).rationale, /^This workout takes about \d+ min instead of 65: I'm sparing your legs for a hard session\. /);
  assert.match(plan({ focus: ["biceps"], history: Array.from({ length: 3 }, () => done("Barbell Curl", 1)).flat() }).rationale, /^This workout takes about \d+ min instead of 65: muscles tired from recent training get fewer sets\. /);
  assert.doesNotMatch(plan({ focus: ["biceps", "triceps", "forearms", "calves", "abs"], minutes: 120 }).rationale, /add another/);
});
