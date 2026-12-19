// Prověrka tréninků 2026-12-18, bod 25: signs of illness are never dropped
// when the readiness has no score, and a saved workout gets the same return,
// Nemoc and deload treatment as a generated one.
import test from "node:test";
import assert from "node:assert/strict";
import { buildAdaptiveDecision } from "../src/adaptive-engine.js";
import { templateStrengthPlan, gymDayWarning } from "../src/strength-generator.js";

const legs = { sport: "gym", name: "Nohy", minutes: 60, exercises: [{ name: "Pivot leg press", sets: 4, reps: "8–12" }, { name: "Prone leg curl Prime", sets: 3, reps: "10" }] };
const work = plan => plan.rows.filter(r => r[0] === "WORK");

test("raised breathing in sleep stops the gym even when the readiness has no score", () => {
  // Nights are usually recorded but today's is missing: no score, the breathing flag stays.
  const days = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 11, 18 - 19 + i)).toISOString().slice(0, 10));
  const rows = days.map((id, i) => ({ id, restingHR: 50, respiration: i === 19 ? 19 : 14, hrv: i === 19 ? undefined : 60 }));
  const sessions = days.slice(0, 19).map(d => ({ date: d, startTime: d + "T22:00:00Z", endTime: d + "T23:59:00Z", durationMin: 480, isMainSleep: true }));
  const context = { date: "2026-12-18", wellnessSeries: rows, sleepSessions: sessions, profile: {}, checkin: null };
  const recovery = buildAdaptiveDecision(context, null).recovery;
  assert.ok((recovery.flags || []).includes("respiration_elevated"), JSON.stringify(recovery.flags));
  assert.match(gymDayWarning({ adaptive: { recovery } }), /Breathing|Dech/);
});

test("a saved workout after a break has a set less, reps in reserve and no set to failure", () => {
  const recentCompletedSets = [{ workout_date: "2026-11-01", exercise: "Pivot leg press", weight_kg: 100, reps: 10 }];
  const plan = templateStrengthPlan({ date: "2026-12-18", athleteState: {}, strength: { recentCompletedSets } }, legs);
  assert.ok(plan.deload?.gapReturn);
  assert.equal(work(plan).filter(r => r[1] === "Pivot leg press").length, 3);
  assert.ok(work(plan).every(r => /3 (?:reps in reserve|opakování v rezervě)/.test(r[9])));
  assert.ok(work(plan).every(r => r[11] !== "TRUE"));
});

test("a saved workout in the shared recovery week has fewer sets", () => {
  const plan = templateStrengthPlan({ date: "2026-12-18", athleteState: {}, recoveryWeek: { recovery: true, reason: "hard_week", known: true }, strength: { recentCompletedSets: [{ workout_date: "2026-12-15", exercise: "Pivot leg press", weight_kg: 100, reps: 10 }] } }, legs);
  assert.ok(plan.deload?.shared);
  assert.equal(work(plan).filter(r => r[1] === "Pivot leg press").length, 2);
});

test("a beginner's saved workout has no set to failure", () => {
  const plan = templateStrengthPlan({ date: "2026-12-18", athleteState: {}, trainingSetup: { experience: "beginner" }, strength: { recentCompletedSets: [{ workout_date: "2026-12-15", exercise: "Prone leg curl Prime", weight_kg: 30, reps: 10 }] } }, legs);
  assert.ok(work(plan).every(r => r[11] !== "TRUE"));
});
