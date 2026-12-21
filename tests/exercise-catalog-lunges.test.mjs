import test from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, variantsOf, variantFor } from "../src/strength-generator.js";
import { EXERCISE_INTELLIGENCE } from "../src/strength-intelligence.js";
import { EXERCISE_STATIONS, hasKnownStations } from "../src/gym-equipment.js";
import { TECHNIQUE } from "../src/exercise-technique-data.js";
import { TECHNIQUE_EN } from "../src/exercise-technique-data-en.js";
import { FEEL } from "../src/exercise-feel.js";
import { FEEL_EN } from "../src/exercise-feel-en.js";
import { normalizeExerciseName } from "../src/strength-normalization.js";

// Common variants missing for equipment we list (Petr 2026-12-11: no Smith machine lunges).
const ADDED = { "Smith Machine Reverse Lunge": "Dumbbell Reverse Lunge", "Smith Machine Romanian Deadlift": "Barbell Romanian Deadlift",
  "Barbell Reverse Lunge": "Dumbbell Reverse Lunge", "Landmine Squat": "Goblet Squat", "Landmine Reverse Lunge": "Dumbbell Reverse Lunge",
  "Landmine Rotation": "Cable Woodchop", "Trap Bar Shrug": "Barbell Shrug", "Trap Bar Romanian Deadlift": "Barbell Romanian Deadlift",
  "Kettlebell Goblet Squat": "Goblet Squat" };

test("the added variants are complete and take turns with their main exercise", () => {
  const lower = Object.keys(EXERCISES).map(n => n.toLowerCase());
  assert.equal(new Set(lower).size, lower.length, "no two exercises with the same name");
  for (const [name, parent] of Object.entries(ADDED)) {
    const def = EXERCISES[name];
    assert.ok(def && def.sets > 0 && /^\d+–\d+$/.test(def.reps) && Number.isFinite(def.fatigue), name);
    assert.equal(def.variantOf, parent, name);
    assert.equal(def.muscle, EXERCISES[parent].muscle, name + " works the parent's muscle");
    assert.ok(variantsOf(parent).includes(name), name);
    assert.equal(EXERCISE_INTELLIGENCE[name]?.variantOf, parent, name + " load model");
    assert.ok(EXERCISE_STATIONS[name]?.length && hasKnownStations(name), name + " station");
    const cs = TECHNIQUE[name], en = TECHNIQUE_EN[name];
    assert.ok(cs?.setup?.length && cs.steps.length >= 3 && cs.mistakes.length && cs.breathing && cs.query, name + " technique");
    for (const part of ["setup", "steps", "mistakes"]) assert.equal(en?.[part]?.length, cs[part].length, name + " " + part + " in English");
    assert.ok(en.breathing, name);
    assert.equal(FEEL[name]?.length, 2, name); assert.equal(FEEL_EN[name]?.length, 2, name);
  }
});

test("a Smith-only gym gets the Smith lunge in the reverse lunge's turn", () => {
  const smith = n => (EXERCISE_STATIONS[n] || []).every(s => s === "smith_machine");
  const days = Array.from({ length: 40 }, (_, w) => new Date(Date.UTC(2027, 0, 4 + w * 7)).toISOString().slice(0, 10));
  assert.ok(days.some(d => variantFor("Dumbbell Reverse Lunge", d, smith) === "Smith Machine Reverse Lunge"));
});

test("names from other apps find the new exercises", () => {
  assert.equal(normalizeExerciseName("Smith Machine Lunges"), "Smith Machine Reverse Lunge");
  assert.equal(normalizeExerciseName("Hex bar shrug"), "Trap Bar Shrug");
  assert.equal(normalizeExerciseName("Smith RDL"), "Smith Machine Romanian Deadlift");
  assert.equal(normalizeExerciseName("Landmine rainbow"), "Landmine Rotation");
});
