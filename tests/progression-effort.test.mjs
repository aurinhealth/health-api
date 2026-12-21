// The next weight respects how hard the sets were (Petr 2026-11-28: "the app
// adds 2.5 kg every session, even when I rate the sets hard").
import test from "node:test";
import assert from "node:assert/strict";
import { progressionDecision } from "../src/strength-intelligence.js";

const day = (date, sets, exercise = "Machine Shoulder Press") => sets.map(([kg, reps, rpe, planned = kg, extra = {}], i) => ({
  workout_date: date, set_no: extra.set ?? i + 1, planned_kg: planned, actual_kg: kg, actual_reps: reps, rpe, type: "WORK", completed: 1, exercise, note: extra.note || ""
}));

test("top reps at the planned effort (M, M, H) step up", () => {
  const d = progressionDecision(day("2026-11-22", [[27.5, 8, 7.5], [27.5, 8, 7.5], [27.5, 8, 9]]), "Machine Shoulder Press", "5–8", 1, "2026-11-27");
  assert.equal(d.decision, "increase");
  assert.equal(d.kg, 30);
});

test("every set rated H, harder than the planned M, holds the weight", () => {
  const d = progressionDecision(day("2026-11-27", [[30, 8, 9], [30, 8, 9], [30, 8, 9]]), "Machine Shoulder Press", "5–8", 1, "2026-11-29");
  assert.equal(d.decision, "hold");
  assert.equal(d.kg, 30);
});

test("two sets rated to failure hold the weight", () => {
  const f = { note: "[Do selhání]" };
  const d = progressionDecision(day("2026-11-27", [[30, 8, 7.5], [30, 8, 10, 30, f], [30, 8, 10, 30, f]]), "Machine Shoulder Press", "5–8", 1, "2026-11-29");
  assert.equal(d.decision, "hold");
});

test("both sides of the last one-side set at H count as one hard set", () => {
  const rows = day("2026-11-12", [[20, 10, 7.5, 20, { set: 1 }], [20, 10, 7.5, 20, { set: 1 }], [20, 10, 9, 20, { set: 2 }], [20, 10, 9, 20, { set: 2 }]], "Single-Arm Dumbbell Row");
  assert.equal(progressionDecision(rows, "Single-Arm Dumbbell Row", "6–10", 1, "2026-11-20").decision, "increase");
});

test("in a plan phase at RPE 9 sets at H are as planned", () => {
  const rows = day("2026-11-27", [[30, 8, 9], [30, 8, 9], [30, 8, 9]]);
  assert.equal(progressionDecision(rows, "Machine Shoulder Press", "5–8", 1, "2026-11-29", null, 9).decision, "increase");
});

test("fewer reps than the top of the range hold the weight", () => {
  const d = progressionDecision(day("2026-11-27", [[60, 8, 7.5], [60, 7, 7.5], [60, 6, 9]], "Barbell Bench Press"), "Barbell Bench Press", "5–8", 1, "2026-11-29");
  assert.equal(d.decision, "hold");
  assert.equal(d.kg, 60);
});

test("a heavier weight tried on two of six sets is held, not stepped up from", () => {
  const rows = day("2026-11-12", [[20, 10, 7.5], [20, 10, 7.5], [20, 10, 7.5], [20, 10, 7.5], [22.5, 10, 9, 20], [22.5, 10, 9, 20]], "Single-Arm Dumbbell Row");
  const d = progressionDecision(rows, "Single-Arm Dumbbell Row", "6–10", 1, "2026-11-20");
  assert.equal(d.decision, "hold");
  assert.equal(d.kg, 22.5);
});

test("a single rep number progresses like a range of one", () => {
  const rows = day("2026-11-20", [[60, 8, 7.5], [60, 8, 7.5], [60, 8, 9]], "Barbell Bench Press");
  assert.equal(progressionDecision(rows, "Barbell Bench Press", "8", 1, "2026-11-27").decision, "increase");
  assert.equal(progressionDecision(rows, "Barbell Bench Press", "30 s", 1, "2026-11-27").decision, "hold");
});

test("the app's history carries the server's next weight", async () => {
  const { groupStrengthSessions } = await import("../src/strength-history.js");
  const rows = (rpe) => [1, 2, 3].map(set_no => ({ workout_date: "2026-11-27", plan_row: set_no, exercise: "Machine Shoulder Press", set_no, planned_kg: 30, actual_kg: 30, actual_reps: 8, planned_reps: "5–8", rpe }));
  assert.deepEqual(groupStrengthSessions(rows(9), "2026-11-29")[0].next, { kg: 30, decision: "hold", reps: "5–8" });
  assert.equal(groupStrengthSessions(rows(7.5), "2026-11-29")[0].next.kg, 32.5);
});

test("without set numbers every hard set counts", () => {
  const rows = day("2026-11-27", [[30, 8, 9], [30, 8, 9], [30, 8, 9]]).map(r => ({ ...r, set_no: null }));
  assert.equal(progressionDecision(rows, "Machine Shoulder Press", "5–8", 1, "2026-11-29").decision, "hold");
});
