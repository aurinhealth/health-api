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

// The independent review of #1882 (2026-12-22).
test("two shoulder parts next to four other groups both get an exercise when the time allows it", () => {
  for (const [focus, minutes, setup, day] of [
    [["chest", "side_delts", "rear_delts", "biceps", "abs", "lower_back"], 65, {}, { score: 60, volume: .85 }],
    [["chest", "side_delts", "rear_delts", "biceps", "abs", "lower_back"], 65, {}, {}],
    [["side_delts", "rear_delts", "biceps", "quads", "calves", "lower_back"], 65, { cardio: "both" }, { score: 50, volume: .75 }],
    [["lats", "front_delts", "rear_delts", "biceps", "abs", "calves"], 75, { cardio: "both" }, { score: 50, volume: .75 }],
    [["front_delts", "side_delts", "triceps", "traps"], 45, {}, {}],
    [["side_delts", "rear_delts", "triceps", "quads"], 50, { cardio: "both" }, {}]
  ]) {
    const p = plan({ focus, minutes, setup, ...day });
    for (const group of focus) assert.ok(trains(p, group), `${group} missing at ${minutes}: ${names(p).join(", ")}`);
    assert.ok(p.timing.sessionMinutes <= minutes, `${p.timing.sessionMinutes} of ${minutes}`);
  }
});

test("a lighter day keeps an exercise that two chosen groups share", () => {
  const history = [...["Hip Thrust Machine", "Trap Bar Deadlift"].flatMap(e => done(e, 1))], focus = ["quads", "hips", "lower_back"];
  const p = plan({ focus, history, score: 45, volume: .75, setup: { equipment: "dumbbells" }, context: { profile: { mainSport: "triathlon" } } });
  for (const group of focus) assert.ok(trains(p, group), `${group} missing: ${names(p).join(", ")}`);
});

test("a session over the chosen time says so first", () => {
  const p = plan({ focus: ["chest", "triceps", "obliques", "hips", "forearms"], minutes: 35, score: 50, volume: .75 });
  assert.ok(p.timing.sessionMinutes > 40);
  assert.ok(p.rationale.startsWith(`This workout takes about ${p.timing.sessionMinutes} min instead of 35; pick fewer muscle groups for a shorter one. `), p.rationale);
});

test("a long own warm-up is not blamed on the muscle groups", () => {
  const p = plan({ focus: ["biceps"], minutes: 60, setup: { warmupRoutine: "free", stretchingRoutine: "free", warmupLength: 25, stretchingLength: 25 } });
  assert.match(p.rationale, /^This workout takes about \d+ min instead of 60\. /);
});

test("few chosen groups and tired legs are not blamed on recovery or a session ahead", () => {
  assert.match(plan({ focus: ["biceps"], minutes: 90, score: 60, volume: .85 }).rationale, /^This workout takes about \d+ min instead of 90: that is enough for the chosen muscle groups today\. /);
  // A fresh day would fill the time with the same group, so here the lighter day is the reason.
  assert.match(plan({ focus: ["chest"], minutes: 60, history: inARow }).rationale, /instead of 60: you have several gym days in a row/);
  assert.match(plan({ focus: ["chest"], minutes: 60, score: 60, volume: .85 }).rationale, /instead of 60: your recovery is lower today/);
  const rode = { cycling: { recentActivities: [], plannedWorkouts: [], lastRide: { date: day(3), ctl: 50, atl: 80 } } };
  assert.match(plan({ focus: ["quads", "hamstrings"], context: rode }).rationale, /^This workout takes about \d+ min instead of 65: muscles tired from recent training get fewer sets\. /);
});

test("the real length comes before the coach's own words", () => {
  const coachSession = { name: "Upper", why: "You rowed on Sunday.", exercises: ["Dumbbell Bench Press", "Lat Pulldown", "Barbell Curl"].map(name => ({ name, sets: 2 })) };
  assert.match(plan({ focus: undefined, options: { focusMuscles: undefined, coachSession } }).rationale, /^This workout takes about \d+ min instead of 65.*You rowed on Sunday\./);
});

test("a second shoulder part that fits into 35 minutes is there", () => {
  const history = [...done("Leg Press", 4), ...done("Dumbbell Bench Press", 4)], focus = ["front_delts", "rear_delts", "quads", "forearms", "lower_back"];
  const p = plan({ focus, minutes: 35, history, setup: { cardio: "start" } });
  for (const group of focus) assert.ok(trains(p, group), `${group} missing: ${names(p).join(", ")}`);
  assert.ok(p.timing.sessionMinutes <= 35);
});

test("recovery is not the reason when a fresh day would have the same sets", () => {
  for (const focus of [["triceps", "biceps"], ["calves", "abs"]]) {
    const day = { focus, minutes: 40, setup: { cardio: "none" } }, sets = p => p.rows.filter(r => r[0] === "WORK").length;
    const low = plan({ ...day, score: 60, volume: .85 });
    assert.equal(sets(low), sets(plan(day)));
    assert.match(low.rationale, /^This workout takes about \d+ min instead of 40: that is enough for the chosen muscle groups today\. /);
  }
});

test("legs on a day of poor recovery are not spared for a hard session nobody planned", () => {
  const history = ["Leg Press", "Dumbbell Bench Press", "Lat Pulldown"].flatMap(e => done(e, 8));
  for (const [focus, minutes] of [[["quads"], 65], [["quads", "hamstrings"], 65], [["quads", "hips", "calves"], 75]])
    for (const score of [50, 38]) assert.match(plan({ focus, minutes, history, score, volume: .75 }).rationale, /^This workout takes about \d+ min instead of \d+: (your recovery is lower today|that is enough for the chosen)/);
});
