import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, FOCUS_GROUPS, goalReps } from "../src/strength-generator.js";
import { EXERCISE_INTELLIGENCE, estimateStartingLoad } from "../src/strength-intelligence.js";
import { hasKnownStations } from "../src/gym-equipment.js";
import { gymExerciseCatalog, findGymExercises } from "../src/gym-catalog.js";
import { normalizeExerciseName } from "../src/strength-normalization.js";
import { TECHNIQUE } from "../src/exercise-technique-data.js";
import { TECHNIQUE_EN } from "../src/exercise-technique-data-en.js";
import { FEEL } from "../src/exercise-feel.js";
import { FEEL_EN } from "../src/exercise-feel-en.js";
import { exercisePhotos } from "../src/exercise-photos.js";
import { exerciseMuscles } from "../src/fitness-insights.js";

// Biceps 21s with an EZ bar (Petr 2026-12-17): 7 bottom half, 7 top half, 7 full in one set.
const NAME = "EZ bar 21s";

test("EZ bar 21s is in the gym picker with its own technique, photos and muscles", () => {
  const def = EXERCISES[NAME];
  assert.equal(def.muscle, "biceps");
  assert.equal(def.reps, "21");
  assert.ok(EXERCISE_INTELLIGENCE[NAME] && hasKnownStations(NAME));
  assert.ok(gymExerciseCatalog().some(e => e.name === NAME));
  for (const q of ["21s", "jednadvacitky", "ez biceps"]) assert.ok(findGymExercises(q).some(e => e.name === NAME), q);
  const cs = TECHNIQUE[NAME], en = TECHNIQUE_EN[NAME];
  for (const part of ["setup", "steps", "mistakes"]) assert.equal(en[part].length, cs[part].length, part);
  assert.equal(FEEL[NAME].length, 2); assert.equal(FEEL_EN[NAME].length, 2);
  assert.equal(exercisePhotos(NAME).length, 2);
  assert.deepEqual(Object.keys(exerciseMuscles(NAME)), ["biceps"]);
});

test("a set of 21s stays 21 whatever the gym goal; a generated plan never picks it by itself", () => {
  for (const goal of ["strength", "strength_muscle", "muscle", "muscle_fitness", "fitness"]) assert.equal(goalReps(EXERCISES[NAME], goal, "regular"), "21", goal);
  // A finisher the athlete adds on purpose (picker, swap, coach); in a muscle
  // group it would come before the EZ bar curl in a home gym (2026-12-17).
  assert.ok(!Object.values(FOCUS_GROUPS).some(g => g.exercises.includes(NAME)));
  for (const alias of ["21s", "Biceps 21s", "EZ-bar 21s"]) assert.equal(normalizeExerciseName(alias), NAME);
  // Its own history drives the weight, never the heavier EZ bar curl's 1:1.
  const history = [1, 2, 3].map(set_no => ({ exercise: NAME, type: "WORK", completed: 1, set_no, workout_date: "2026-12-10", actual_kg: 17.5, actual_reps: 21, rpe: 8 }));
  const next = estimateStartingLoad({ exercise: NAME, history, targetReps: "21", today: "2026-12-17" });
  assert.ok(next.kg >= 17.5 && next.kg <= 20, String(next.kg));
});
