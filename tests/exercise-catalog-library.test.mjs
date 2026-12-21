import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, FOCUS_GROUPS, variantFor, variantsOf, painfulExercises, generateStrengthPlan } from "../src/strength-generator.js";
import { EXERCISE_INTELLIGENCE, estimateStartingLoad, historyFamily } from "../src/strength-intelligence.js";
import { EXERCISE_STATIONS, OTHER_STATIONS, STATION_PICKER, hasKnownStations } from "../src/gym-equipment.js";
import { TECHNIQUE } from "../src/exercise-technique-data.js";
import { TECHNIQUE_EN } from "../src/exercise-technique-data-en.js";
import { FEEL } from "../src/exercise-feel.js";
import { FEEL_EN } from "../src/exercise-feel-en.js";
import { PHOTO_IDS, REPDB_IDS, FRAME_CREDITS } from "../src/exercise-photos.js";
import { techniqueFor } from "../src/exercise-technique.js";
import { exerciseMuscles } from "../src/fitness-insights.js";

// Free weights, bands and bodyweight from the MoveKit audit (2026-10-17), part 2.
const ADDED = [
  "Dumbbell Chest Fly", "Incline Dumbbell Chest Fly", "Neutral-Grip High-Incline Dumbbell Press", "Neutral-Grip Dumbbell Bench Press", "Single-Arm Dumbbell Bench Press", "Chest-Supported Dumbbell Row", "Dumbbell Back Extension", "Dumbbell Pullover",
  "Cuban Press", "Dumbbell Front Raise", "Incline Dumbbell Front Raise", "Dumbbell Push Press", "Seated Dumbbell Lateral Raise", "Seated Dumbbell Rear Delt Fly", "Dumbbell Upright Row", "Side Plank Lateral Raise",
  "Single-Arm Dumbbell Overhead Press", "Standing Dumbbell Shoulder Press", "Bayesian Cable Curl", "Close-Grip Push-Up on a Dumbbell", "Cross-Body Hammer Curl", "Dumbbell Concentration Curl", "Dumbbell Preacher Curl", "Dumbbell Skull Crusher",
  "Dumbbell Triceps Kickback", "Zottman Curl", "Dumbbell Cossack Squat", "Cross-Body Dumbbell Romanian Deadlift", "Dumbbell Deadlift", "Feet-Elevated Dumbbell Glute Bridge", "Dumbbell Front Squat", "Alternating Goblet Curtsy Lunge",
  "Goblet Bulgarian Split Squat", "Goblet Split Squat", "Dumbbell Lateral Lunge", "Dumbbell Overhead Squat", "Single-Leg Dumbbell Hip Thrust", "Dumbbell Squat", "Dumbbell Thruster", "Dumbbell Tibialis Raise",
  "Dumbbell Walking Lunge", "Heels-Elevated Dumbbell Front Squat", "Dumbbell Russian Twist", "Dumbbell Side Bend", "Single-Arm Dumbbell Clean and Press", "Dumbbell Superman", "Dumbbell Windmill", "Bench Dip",
  "Barbell Floor Press", "Barbell Deadlift", "Barbell Pullover", "Rack Pull", "Pendlay Row", "Seal Row", "Barbell Rear Delt Row", "Barbell Upright Row",
  "Seated Barbell Overhead Press", "Barbell Curl", "Barbell Drag Curl", "Barbell Skull Crusher", "Reverse-Grip Barbell Curl", "Spider Curl", "Banded Barbell Back Squat", "Barbell Glute Bridge",
  "Barbell Split Squat", "Barbell Thruster", "Deficit Deadlift", "Pause Squat", "Sumo Deadlift", "Kettlebell Gorilla Row", "Kettlebell Renegade Row", "Single-Arm Kettlebell Row",
  "Double Kettlebell Clean and Press", "Kettlebell Push Press", "Single-Arm Kettlebell Overhead Press", "Double Kettlebell Overhead Press", "Kettlebell Goblet Curl", "Kettlebell Romanian Deadlift", "Kettlebell Sumo Deadlift", "Kettlebell Thruster",
  "Kettlebell Windmill", "Turkish Get-Up", "Kneeling Band Pulldown", "Band Pullover", "Band Row", "Seated Band Pulldown", "Straight-Arm Band Pulldown", "Band External Rotation",
  "Band High Face Pull", "Band Lateral Raise", "Band Overhead Press", "Single-Arm Band Lateral Raise", "Band Curl", "Band Triceps Kickback", "Band Glute Bridge", "Band Good Morning",
  "Band Leg Curl", "Band Pull-Through", "Band Romanian Deadlift", "Band Squat", "Banded Eccentric Tibialis Raise", "Band Hip Abduction", "Banded Clamshell", "Plate Front Raise",
  "Wrist Roller", "Plate Forward Lunge", "EZ Bar Reverse Preacher Curl", "Barbell Landmine Row", "Meadows Row", "TRX Squat", "Kneeling Push-Up", "Decline Push-Up",
  "Incline Push-Up", "B-Stance Back Extension", "Prone Y-T Raise", "Diamond Push-Up", "Bent-Knee Calf Raise", "Alternating Lateral Lunge", "Bodyweight Box Squat", "Side-Lying Hip Abduction",
  "Bulgarian Split Squat", "Cossack Squat", "Eccentric Heel Drop", "Fire Hydrant", "Forward Lunge", "Frog Pump", "Front-Foot-Elevated Split Squat", "Nordic Hamstring Curl",
  "Single-Leg Glute Bridge", "Single-Leg Step-Down", "Tibialis Raise", "Walking Lunge", "Bicycle Crunch", "Bird Dog", "Crunch", "Decline Sit-Up",
  "Reverse Crunch", "Superman", "V-Up", "Stability Ball Leg Curl", "Slider Leg Curl", "Close-Grip Barbell Bench Press", "Reverse-Grip Barbell Bench Press", "Wide-Grip Barbell Bench Press",
  "High-Incline Barbell Bench Press", "Decline Barbell Bench Press", "Decline Dumbbell Bench Press", "Band Assisted Pull-Up", "Neutral-Grip Pull-Up", "Weighted Pull-Up", "Wide-Grip Pull-Up"];
const NEW_STATIONS = ["mini_band", "weight_plates", "gym_ball", "sliders", "decline_bench"];
// "dorsiflexion": the tibialis raises lift the toes, never a stand-in for a calf raise (strength-intelligence.js).
const PATTERNS = new Set([...Object.entries(EXERCISES).filter(([n]) => !ADDED.includes(n)).map(([, d]) => d.pattern), "dorsiflexion"]);
const MUSCLES = new Set(Object.entries(EXERCISES).filter(([n]) => !ADDED.includes(n)).map(([, d]) => d.muscle));

test("every new free-weight, band and bodyweight exercise is complete", () => {
  assert.equal(ADDED.length, 151);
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
    assert.equal(FEEL[name]?.length, 2, name); assert.equal(FEEL_EN[name]?.length, 2, name);
    if (!def.variantOf) assert.ok(Object.values(FOCUS_GROUPS).some(g => g.exercises.includes(name)), name + " muscle group");
    assert.ok(Object.keys(exerciseMuscles(name)).length, name + " loads a muscle");
  }
  for (const name of Object.keys(PHOTO_IDS)) assert.ok(EXERCISES[name], name + " photo of a catalog exercise");
});

test("library variants point to an existing main exercise and stay out of the pick lists", () => {
  const variants = ADDED.filter(n => EXERCISES[n].variantOf);
  assert.equal(variants.length, 79);
  for (const name of variants) {
    const parent = EXERCISES[name].variantOf;
    assert.ok(EXERCISES[parent] && !EXERCISES[parent].variantOf, name + " → " + parent);
    assert.equal(EXERCISE_INTELLIGENCE[name].variantOf, parent);
    assert.equal(EXERCISES[name].muscle, EXERCISES[parent].muscle, name + " works the parent's muscle");
    assert.ok(variantsOf(parent).includes(name));
    assert.ok(!Object.values(FOCUS_GROUPS).some(g => g.exercises.includes(name)), name + " is reached through its parent");
  }
});

test("new stations have a label, sections and a description", () => {
  for (const id of NEW_STATIONS) {
    assert.ok(OTHER_STATIONS[id]?.label && OTHER_STATIONS[id].en, id);
    const [sections, cs, en] = STATION_PICKER[id];
    assert.ok(sections.length && cs && en, id);
    assert.ok(Object.values(EXERCISE_STATIONS).some(s => s.includes(id)), id + " is used");
  }
});

test("a variant shares weight history only with the same kind of load", () => {
  const row = (exercise, kg) => [1, 2, 3].map(n => ({ exercise, workout_date: "2026-10-10", type: "WORK", completed: 1, actual_kg: kg, actual_reps: 10, rpe: 7, set_no: n }));
  assert.ok(historyFamily("Neutral-Grip Dumbbell Bench Press").includes("Dumbbell Bench Press"));
  const fromParent = estimateStartingLoad({ exercise: "Neutral-Grip Dumbbell Bench Press", history: row("Dumbbell Bench Press", 20), targetReps: "8–12", fallbackKg: 16, today: "2026-10-18" });
  assert.equal(fromParent.source, "own-history");
  // A kettlebell row is not a dumbbell row, and a plate is not a dumbbell.
  assert.ok(!historyFamily("Single-Arm Kettlebell Row").includes("Single-Arm Dumbbell Row"));
  assert.ok(!historyFamily("Plate Front Raise").includes("Dumbbell Front Raise"));
});

test("the generator keeps one push-up variant for five weeks and never plans two of a family", () => {
  const family = ["Push-Up", ...variantsOf("Push-Up")];
  assert.ok(family.length >= 4);
  const weeks = Array.from({ length: 30 }, (_, i) => new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10));
  const runs = [];
  for (const p of weeks.map(d => variantFor("Push-Up", d))) if (runs.length && runs.at(-1).p === p) runs.at(-1).n++; else runs.push({ p, n: 1 });
  for (const r of runs.slice(1, -1)) assert.equal(r.n, 5);
  const plan = generateStrengthPlan({ date: "2026-10-18", cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: [], plannedSessions: [] } }, { focusMuscles: ["chest"], durationMinutes: 60 });
  const names = new Set(plan.rows.filter(r => r[0] === "WORK").map(r => r[1]));
  for (const parent of ["Dumbbell Bench Press", "Barbell Bench Press", "Push-Up"]) assert.ok([...names].filter(n => n === parent || EXERCISES[n].variantOf === parent).length <= 1, [...names].join());
});

test("a sore shoulder leaves out the new overhead and bench presses", () => {
  const avoid = painfulExercises(["Bolí mě rameno"]).avoid;
  for (const name of ["Dumbbell Push Press", "Standing Dumbbell Shoulder Press", "Seated Barbell Overhead Press", "Double Kettlebell Overhead Press", "Double Kettlebell Clean and Press", "Barbell Floor Press", "Decline Barbell Bench Press", "Dumbbell Thruster", "Bench Dip", "Cuban Press"]) assert.ok(avoid.has(name), name);
});

test("every new exercise has a video; photos only from the Free Exercise DB, RepDB or its own video", () => {
  let photos = 0;
  for (const name of ADDED) {
    assert.match(TECHNIQUE[name]?.video?.id || "", /^[A-Za-z0-9_-]{11}$/, name + " video");
    assert.ok(TECHNIQUE[name].video.title, name + " video title");
    const t = techniqueFor(name);
    assert.equal(t.video.id, TECHNIQUE[name].video.id, name);
    assert.equal(t.photos.length, PHOTO_IDS[name] || REPDB_IDS[name] || FRAME_CREDITS[name] ? 2 : 0, name + " photos");
    if (PHOTO_IDS[name]) photos++;
    for (const url of t.photos) { assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/(yuhonas\/free-exercise-db|RepDB\/exercise-dataset)\/|^\/exercise-frames\//, name); assert.doesNotMatch(url, /ytimg/, name); }
  }
  assert.ok(photos >= 90, String(photos));
});

test("near-variant videos are marked as a similar exercise", () => {
  const SIMILAR = ["Neutral-Grip High-Incline Dumbbell Press", "Single-Arm Kettlebell Overhead Press", "Banded Eccentric Tibialis Raise", "B-Stance Back Extension", "Prone Y-T Raise"];
  for (const name of ADDED) assert.equal(techniqueFor(name).video.similar, SIMILAR.includes(name), name);
});
