import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, FOCUS_GROUPS, variantFor, variantsOf, generateStrengthPlan } from "../src/strength-generator.js";
import { EXERCISE_INTELLIGENCE, estimateStartingLoad, historyFamily } from "../src/strength-intelligence.js";
import { EXERCISE_STATIONS, OTHER_STATIONS, STATION_PICKER, hasKnownStations } from "../src/gym-equipment.js";
import { TECHNIQUE } from "../src/exercise-technique-data.js";
import { TECHNIQUE_EN } from "../src/exercise-technique-data-en.js";
import { FEEL } from "../src/exercise-feel.js";
import { FEEL_EN } from "../src/exercise-feel-en.js";
import { PHOTO_IDS, REPDB_IDS, FRAME_CREDITS } from "../src/exercise-photos.js";
import { techniqueFor } from "../src/exercise-technique.js";

// Machines and cables from the MoveKit audit (2026-10-17), part 1.
const ADDED = ["Smith Machine Bench Press", "Decline Smith Machine Bench Press", "Inverted Row", "Smith Machine Bent-Over Row", "Smith Machine Overhead Press", "Seated Smith Machine Overhead Press", "Close-Grip Smith Machine Bench Press", "Smith Machine Front Squat", "Smith Machine Sumo Romanian Deadlift", "Smith Machine Calf Raise",
  "Flat-Bench Cable Fly", "Cable Bench Press", "Standing Cable Chest Press", "Decline Cable Bench Press", "High-to-Low Cable Fly", "Incline Cable Bench Press", "Standing Single-Arm Cable Chest Press", "Single-Arm Cable Fly",
  "Standing Straight-Bar Cable Row", "Supinating Cable Row", "Straight-Arm Lat Pulldown", "Straight-Arm Rope Pulldown", "Cable External Rotation", "Cable Front Raise", "Cable Overhead Press", "Single-Arm Cable Rear Delt Row", "Leaning Cable Lateral Raise",
  "Straight-Bar Triceps Pushdown", "Overhead Straight-Bar Cable Triceps Extension", "Cross-Body Cable Triceps Extension", "Reverse-Grip Triceps Pushdown", "Single-Arm Overhead Cable Triceps Extension", "Cable Side Bend",
  "Single-Arm Rope Triceps Pushdown", "V-Bar Triceps Pushdown", "Low-to-High Cable Woodchop", "Bench-Supported Straight-Leg Cable Kickback", "30-Degree Cable Shrug", "Cable Wrist Curl", "Straight-Bar Cable Face Pull", "Kneeling Rope Face Pull", "Seated Rope Face Pull", "Single-Leg Lying Cable Leg Curl", "Single-Arm Underhand Cable Row", "Seated Straight-Bar Cable Row",
  "Decline Machine Chest Press", "Incline Machine Chest Press", "Neutral-Grip Lat Pulldown", "Single-Arm Lat Pulldown", "Wide-Grip Lat Pulldown", "Leg Press Calf Raise", "Single-Leg Press", "Reverse Hack Squat",
  "Underhand Machine Row", "Machine High Row", "Iso-Lateral Machine Row", "Machine Lat Pullover", "Machine Back Extension", "Reverse Hyperextension", "Machine Preacher Curl", "Machine Triceps Extension", "Belt Squat", "Machine Crunch", "Captain's Chair Knee Raise", "Torso Rotation Machine"];
const NEW_STATIONS = ["plate_loaded_row", "pullover_machine", "back_extension_machine", "reverse_hyper", "biceps_curl_machine", "triceps_machine", "belt_squat", "ab_crunch_machine", "captains_chair", "torso_rotation_machine", "incline_chest_press_machine", "decline_chest_press_machine"];
// The catalog before these were added: names stay, so stored history keeps its exercise.
const EXISTING = ["Dead Bug", "Push-Up", "Dumbbell Bench Press", "Seated Cable Row", "Leg Press", "Lat Pulldown", "Rope Triceps Pushdown", "Face Pull", "Single-Arm Cable Row", "Standing Calf Raise", "Dumbbell Shrug", "Lying Leg Curl", "Cable Woodchop", "Cable Glute Kickback", "Dumbbell Wrist Curl", "Box Step-Up"];
const PATTERNS = new Set(Object.entries(EXERCISES).filter(([n]) => !ADDED.includes(n)).map(([, d]) => d.pattern));
const MUSCLES = new Set(Object.entries(EXERCISES).filter(([n]) => !ADDED.includes(n)).map(([, d]) => d.muscle));

test("every new machine and cable exercise is complete", () => {
  assert.equal(new Set(ADDED).size, ADDED.length);
  const lower = Object.keys(EXERCISES).map(n => n.toLowerCase());
  assert.equal(new Set(lower).size, lower.length, "no two exercises with the same name");
  for (const name of ADDED) {
    const def = EXERCISES[name];
    assert.ok(def, name);
    assert.ok(PATTERNS.has(def.pattern), name + " pattern " + def.pattern);
    assert.ok(MUSCLES.has(def.muscle), name + " muscle " + def.muscle);
    assert.ok(def.sets > 0 && /^\d+–\d+$/.test(def.reps) && Number.isFinite(def.fatigue) && (def.baseKg == null || def.baseKg >= 0), name);
    assert.ok(EXERCISE_INTELLIGENCE[name], name + " load model");
    assert.ok(EXERCISE_STATIONS[name]?.length && hasKnownStations(name), name + " station");
    const cs = TECHNIQUE[name], en = TECHNIQUE_EN[name];
    assert.ok(cs?.setup?.length && cs.steps.length >= 3 && cs.mistakes.length && cs.breathing && cs.query, name + " technique");
    for (const part of ["setup", "steps", "mistakes"]) assert.equal(en?.[part]?.length, cs[part].length, name + " " + part + " in English");
    assert.ok(en.breathing, name + " breathing in English");
    if (cs.video) assert.match(cs.video.id, /^[A-Za-z0-9_-]{11}$/);
    assert.equal(FEEL[name]?.length, 2, name); assert.equal(FEEL_EN[name]?.length, 2, name);
    if (!def.variantOf) assert.ok(Object.values(FOCUS_GROUPS).some(g => g.exercises.includes(name)), name + " muscle group");
  }
  for (const name of Object.keys(PHOTO_IDS)) assert.ok(EXERCISES[name], name + " photo of a catalog exercise");
});

test("variants point to an existing main exercise and stay out of the pick lists", () => {
  const variants = ADDED.filter(n => EXERCISES[n].variantOf);
  assert.equal(variants.length, 19);
  for (const name of variants) {
    const parent = EXERCISES[name].variantOf;
    assert.ok(EXERCISES[parent] && !EXERCISES[parent].variantOf, name + " → " + parent);
    // A grip of the same machine takes turns with it but keeps its own weights (audit pestrosti 2026-11-30, bod 8).
    if (EXERCISES[name].grip) { assert.equal(EXERCISE_INTELLIGENCE[name].variantOf, undefined, name); assert.equal(EXERCISE_INTELLIGENCE[name].gripOf, parent, name); assert.ok(variantsOf(parent).includes(name)); continue; }
    assert.equal(EXERCISE_INTELLIGENCE[name].variantOf, parent);
    assert.equal(EXERCISES[name].muscle, EXERCISES[parent].muscle, name + " works the parent's muscle");
    assert.ok(variantsOf(parent).includes(name));
    assert.ok(!Object.values(FOCUS_GROUPS).some(g => g.exercises.includes(name)), name + " is reached through its parent");
  }
});

test("existing exercises and station ids are unchanged", () => {
  for (const name of EXISTING) { assert.ok(EXERCISES[name], name); assert.equal(EXERCISES[name].variantOf, undefined, name); }
  for (const name of ["Incline Machine Chest Press", "Decline Machine Chest Press"]) assert.ok(!EXERCISE_STATIONS[name].includes("chest_press"), name + " is not on the flat chest press");
  for (const id of NEW_STATIONS) { assert.ok(OTHER_STATIONS[id]?.label && OTHER_STATIONS[id].en, id); assert.ok(STATION_PICKER[id], id); }
});

test("a variant shares the weight history of its main exercise", () => {
  const row = (exercise, kg) => [1, 2, 3].map(n => ({ exercise, workout_date: "2026-10-10", type: "WORK", completed: 1, actual_kg: kg, actual_reps: 12, rpe: 7, set_no: n }));
  assert.deepEqual(historyFamily("Straight-Bar Cable Face Pull").sort(), ["Straight-Bar Cable Face Pull", "Kneeling Rope Face Pull", "Seated Rope Face Pull", "Face Pull"].sort());
  const fromParent = estimateStartingLoad({ exercise: "Straight-Bar Cable Face Pull", history: row("Face Pull", 20), targetReps: "12–15", fallbackKg: 20, today: "2026-10-17" });
  assert.equal(fromParent.source, "own-history");
  const fromVariant = estimateStartingLoad({ exercise: "Face Pull", history: row("Kneeling Rope Face Pull", 15), targetReps: "12–15", fallbackKg: 20, today: "2026-10-17" });
  assert.equal(fromVariant.source, "own-history");
  // Another way of measuring the load is not one history (a cable shrug is no dumbbell shrug).
  assert.deepEqual(historyFamily("30-Degree Cable Shrug"), ["30-Degree Cable Shrug"]);
});

test("the generator keeps one variant for five weeks, then moves on", () => {
  const family = ["Face Pull", ...variantsOf("Face Pull")];
  const weeks = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10));
  const picks = weeks.map(d => variantFor("Face Pull", d));
  for (const p of picks) assert.ok(family.includes(p));
  const runs = [];
  for (const p of picks) if (runs.length && runs.at(-1).p === p) runs.at(-1).n++; else runs.push({ p, n: 1 });
  for (const r of runs.slice(1, -1)) assert.equal(r.n, 5, "a variant stays five weeks");
  assert.ok(new Set(picks).size > 1, "variants take turns");
  assert.equal(variantFor("Face Pull", "2026-10-18", () => false), "Face Pull", "a variant that does not fit is skipped");
  // Grips of one machine take turns every three weeks.
  const grips = weeks.map(d => variantFor("Lat Pulldown", d)), gripRuns = [];
  for (const p of grips) if (gripRuns.length && gripRuns.at(-1).p === p) gripRuns.at(-1).n++; else gripRuns.push({ p, n: 1 });
  for (const r of gripRuns.slice(1, -1)) assert.equal(r.n, 3, "a grip stays three weeks");
  assert.equal(new Set(grips).size, 5);
  // In a plan the variant replaces its main exercise; never both.
  const plan = generateStrengthPlan({ date: "2026-10-18", cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: [], plannedSessions: [] } }, { focusMuscles: ["rear_delts"], durationMinutes: 60 });
  const names = new Set(plan.rows.filter(r => r[0] === "WORK").map(r => r[1]));
  assert.ok([...names].filter(n => family.includes(n)).length <= 1, [...names].join());
});

test("every new machine and cable exercise has a video; photos only from the Free Exercise DB, RepDB or its own video", () => {
  for (const name of ADDED) {
    assert.match(TECHNIQUE[name]?.video?.id || "", /^[A-Za-z0-9_-]{11}$/, name + " video");
    assert.ok(TECHNIQUE[name].video.title, name + " video title");
    const t = techniqueFor(name);
    assert.equal(t.video.id, TECHNIQUE[name].video.id, name);
    assert.equal(t.photos.length, PHOTO_IDS[name] || REPDB_IDS[name] || FRAME_CREDITS[name] ? 2 : 0, name + " photos");
    for (const url of t.photos) { assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/(yuhonas\/free-exercise-db|RepDB\/exercise-dataset)\/|^\/exercise-frames\//, name); assert.doesNotMatch(url, /ytimg/, name); }
  }
});

test("near-variant videos are marked as a similar exercise", () => {
  const SIMILAR = ["30-Degree Cable Shrug", "Smith Machine Sumo Romanian Deadlift", "Seated Straight-Bar Cable Row", "Underhand Machine Row", "Single-Leg Lying Cable Leg Curl", "Supinating Cable Row"];
  for (const name of ADDED) assert.equal(techniqueFor(name).video.similar, SIMILAR.includes(name), name);
});
