import test from "node:test";
import assert from "node:assert/strict";
import { estimateStartingLoad, progressionDecision } from "../src/strength-intelligence.js";

// Reps logged with no weight say nothing about the weight: they were read as
// 0 kg, so a machine was planned at its lightest step (2.5 kg).
const sets = (exercise, actual_kg, reps = 8) => [1, 2, 3].map(set_no => ({ workout_date: "2026-12-20", type: "WORK", completed: 1, exercise, set_no, actual_kg, actual_reps: reps, rpe: null }));
const load = (exercise, history) => estimateStartingLoad({ exercise, history, targetReps: "8–12", fallbackKg: 30, today: "2026-12-25" });

test("sets logged without a weight do not lower the weight of a similar exercise", () => {
  for (const empty of [null, undefined, ""]) assert.deepEqual(load("Standing Machine Row", sets("T-Bar Row", empty)), load("Standing Machine Row", []));
});

test("nor the weight of the same exercise", () => {
  assert.deepEqual(load("T-Bar Row", sets("T-Bar Row", null)), load("T-Bar Row", []));
  assert.equal(progressionDecision(sets("T-Bar Row", null), "T-Bar Row", "8–12"), null);
});

test("a session without weights leaves the last one with them in charge", () => {
  const older = sets("T-Bar Row", 40, 10).map(r => ({ ...r, workout_date: "2026-12-18" }));
  assert.equal(load("T-Bar Row", [...sets("T-Bar Row", null), ...older]).kg, 40);
});

test("a bodyweight exercise needs no weight", () => {
  const own = load("Pull-Up", sets("Pull-Up", null));
  assert.equal(own.source, "own-history");
  assert.equal(own.kg, 0);
});

test("they still count as doing the exercise: no step back for a break", () => {
  const history = [...sets("T-Bar Row", null), ...sets("T-Bar Row", 40, 10).map(r => ({ ...r, workout_date: "2026-11-20" }))];
  const own = load("T-Bar Row", history);
  assert.equal(own.kg, 40);
  assert.equal(own.progression, "hold");
  const near = (rows, today) => estimateStartingLoad({ exercise: "Standing Machine Row", history: rows, targetReps: "8–12", fallbackKg: 30, today }).kg;
  assert.equal(near(history, "2026-12-25"), near(history.filter(r => r.actual_kg), "2026-11-25"));
});
