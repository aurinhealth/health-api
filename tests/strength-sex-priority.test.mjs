import assert from "node:assert/strict";
import test from "node:test";
import { generateStrengthPlan, EXERCISES, FOCUS_GROUPS, startingLoadScale, FIRST_SESSION_LOAD } from "../src/strength-generator.js";
import { availableAt } from "../src/gym-equipment.js";
import { findGymExercises } from "../src/gym-catalog.js";
import { normalizeExerciseName } from "../src/strength-normalization.js";

const context = sex => ({ date: "2026-10-03", profile: { sex }, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 200 }, strength: { recentCompletedSets: [], plannedSessions: [] } });
const work = plan => plan.rows.filter(r => r[0] === "WORK" && r[2] === "1").map(r => r[1]);
const muscles = plan => work(plan).map(ex => EXERCISES[ex].muscle);

test("METAGYM variations: glute work on cables, dumbbells and machines", () => {
  for (const name of ["Cable Glute Kickback", "Cable Pull-Through", "Barbell Hip Thrust", "High-Foot Leg Press", "Forward-Leaning Hip Abduction Machine", "Cable Fly", "Dumbbell Lateral Raise", "Cable Triceps Kickback"]) {
    assert.ok(EXERCISES[name] && availableAt(name), name);
  }
  assert.ok(FOCUS_GROUPS.hips.exercises.length >= 10);
  assert.ok(findGymExercises("kickback").some(x => x.name === "Cable Glute Kickback"));
  assert.equal(normalizeExerciseName("cable kickback"), "Cable Glute Kickback");
  assert.equal(normalizeExerciseName("back squat"), "Barbell Back Squat");
});

test("sex does not reorder muscle groups: the same session structure for everyone", () => {
  for (const focus of [undefined, "upper", "lower"]) {
    const male = generateStrengthPlan(context("male"), { focus, durationMinutes: 75 });
    const female = generateStrengthPlan(context("female"), { focus, durationMinutes: 75 });
    assert.equal(work(female).length, work(male).length, String(focus));
    assert.ok(muscles(female).includes(focus === "lower" ? "quads" : "chest"), String(focus));
  }
  assert.ok(muscles(generateStrengthPlan(context("female"), { durationMinutes: 75 })).includes("chest"));
});

test("for a woman a close call between variants leans to the glute-biased one", () => {
  const male = work(generateStrengthPlan(context("male"), { durationMinutes: 75 }));
  const female = work(generateStrengthPlan(context("female"), { durationMinutes: 75 }));
  assert.ok(male.includes("Dumbbell Romanian Deadlift") && female.includes("Hip Thrust Machine"));
  assert.match(generateStrengthPlan(context("female"), {}).rationale, /zohledňují profil \(žena\)/);
  assert.doesNotMatch(generateStrengthPlan(context("male"), {}).rationale, /profil/);
});

test("one session does not repeat the same movement on two stations", () => {
  for (const sex of ["male", "female"]) {
    const lower = generateStrengthPlan(context(sex), { focus: "lower", durationMinutes: 90 });
    assert.ok(work(lower).filter(ex => EXERCISES[ex].pattern === "hip_extension").length <= 1, sex);
  }
});

test("without history a woman starts lighter than the catalogue default", () => {
  assert.equal(startingLoadScale("chest", "male"), 1);
  assert.ok(startingLoadScale("chest", "female") < startingLoadScale("quads", "female"));
  const kg = sex => {
    const plan = generateStrengthPlan(context(sex), { focus: "upper", durationMinutes: 60 });
    // Seated Cable Row or the grip of its three weeks (variantFor).
    return Number(plan.rows.find(r => r[0] === "WORK" && (r[1] === "Seated Cable Row" || EXERCISES[r[1]]?.variantOf === "Seated Cable Row"))[3].replace(",", "."));
  };
  assert.ok(kg("female") < kg("male"));
});

test("a first session without any strength history starts carefully and never to failure", () => {
  const first = generateStrengthPlan(context("female"), { durationMinutes: 60 });
  const rows = first.rows.filter(r => r[0] === "WORK");
  assert.match(first.rationale, /^První trénink v aplikaci/);
  assert.ok(rows.every(r => r[11] !== "TRUE"), "no set to technical failure");
  assert.ok(rows.every(r => /první trénink: váha je opatrný odhad/.test(r[9])));
  const name = rows.find(r => EXERCISES[r[1]].baseKg >= 20)[1], kg = Number(rows.find(r => r[1] === name)[3].replace(",", "."));
  assert.ok(kg <= EXERCISES[name].baseKg * startingLoadScale(EXERCISES[name].muscle, "female") * FIRST_SESSION_LOAD + 2.5, name + " " + kg);
  // Once there is any history, the plan follows it and drops the first-session caution.
  const later = context("female");
  later.strength.recentCompletedSets = [{ workout_date: "2026-09-30", exercise: "Seated Cable Row", set_no: 1, actual_kg: 30, actual_reps: 10, rpe: 7 }];
  const next = generateStrengthPlan(later, { durationMinutes: 60 });
  assert.doesNotMatch(next.rationale, /První trénink/);
  assert.ok(next.rows.every(r => !/první trénink/.test(r[9])));
});
