import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deficitStop, planFloor, planNote, leanMassKg, mondayOf } from "../src/deficit-guard.js";
import { applyEnergyBudget } from "../src/energy-budget.js";
import { normalizeProfile } from "../src/energy-profile.js";

const L = (cs, en) => en;
const base = { date: "2026-12-02", age: 30, weightKg: 80, floor: 2040 };

test("the floor is 30 kcal per kg of lean mass, never below the profile's own", () => {
  assert.equal(leanMassKg(80, "male"), 68);
  assert.equal(leanMassKg(60, "female"), 45);
  assert.equal(leanMassKg(80, ""), null);
  assert.equal(planFloor(1800, 80, "male"), 2040);
  assert.equal(planFloor(1350, 55, "female"), 1350);
  assert.equal(planFloor(1500, null, "male"), 1500);
});

test("with height and age, lean mass comes from the BMI body fat estimate (Deurenberg 1991)", () => {
  // 87.7 kg, 180 cm, 32 years: BMI 27.1, 23.6 % fat, 67.0 kg lean.
  assert.equal(Math.round(leanMassKg(87.7, "male", 180, 32) * 10) / 10, 67);
  assert.equal(planFloor(1847, 87.7, "male", 180, 32), 2009);
  // 60 kg, 165 cm, 30 years: 28 % fat.
  assert.equal(planFloor(1200, 60, "female", 165, 30), 1297);
  assert.equal(Math.round(leanMassKg(60, "female", 165, 30) * 10) / 10, 43.2);
  // Very lean: body fat is kept at 8 % or more.
  assert.equal(Math.round(leanMassKg(55, "male", 190, 18) * 10) / 10, 50.6);
  // A height or age out of range falls back to the share of the weight.
  assert.equal(leanMassKg(80, "male", 50, 30), 68);
  assert.equal(leanMassKg(80, "male", 180, null), 68);
});

test("a losing goal stops for each reason", () => {
  assert.equal(deficitStop(base), null);
  assert.equal(deficitStop({ ...base, age: 17 }), "young");
  assert.equal(deficitStop({ ...base, memories: ["Jsem těhotná, 12. týden"] }), "pregnant");
  assert.equal(deficitStop({ ...base, skipWeek: "2026-11-30" }), "skip");
  assert.equal(deficitStop({ ...base, skipWeek: "2026-11-23" }), null);
  assert.equal(deficitStop({ ...base, eventDate: "2026-12-16" }), "race");
  assert.equal(deficitStop({ ...base, eventDate: "2026-12-17" }), null);
  assert.equal(deficitStop({ ...base, eventDate: "2026-11-25" }), "race");
  assert.equal(deficitStop({ ...base, eventDate: "2026-11-24" }), null);
  assert.equal(deficitStop({ ...base, weeklyRateKg: -0.9, samples: 5 }), "fast");
  assert.equal(deficitStop({ ...base, weeklyRateKg: -0.9, samples: 3 }), null);
  assert.equal(deficitStop({ ...base, weeklyRateKg: -0.8, samples: 5 }), null);
  // Under half of the floor (1020) on 3 logged days; a day with nothing logged does not count.
  assert.equal(deficitStop({ ...base, loggedKcal: [900, 1000, 600, 2400] }), "low");
  assert.equal(deficitStop({ ...base, loggedKcal: [900, 1000, 0, 2400] }), null);
  assert.equal(mondayOf("2026-12-06"), "2026-11-30");
});

test("the plan's notes are W1, W2 and W3", () => {
  assert.match(planNote("low", false, L), /may not cover your training/);
  assert.match(planNote("fast", false, L), /faster than your chosen pace/);
  assert.match(planNote(null, true, L), /won't go lower/);
  assert.equal(planNote("skip", false, L), null);
  assert.equal(planNote(null, false, L), null);
});

test("an own calorie goal keeps the food version's floor", () => {
  const day = floor => ({ nutrition: { calorieTarget: 2600, calorieBreakdown: { planFloor: floor }, macros: { protein_g: 160, fat_g: 70 } }, calories: { target: 2600 } });
  const held = applyEnergyBudget(day(2300), { kcalGoal: 1800 }, null);
  assert.equal(held.nutrition.calorieTarget, 2300);
  assert.equal(held.nutrition.ownBelowFloor, true);
  const own = applyEnergyBudget(day(null), { kcalGoal: 1800 }, null);
  assert.equal(own.nutrition.calorieTarget, 1800);
  assert.equal(own.nutrition.ownBelowFloor, false);
});

test("Skip this week has its own route and survives a profile save", () => {
  assert.equal(normalizeProfile({ deficitSkipWeek: "2026-11-30" }).deficitSkipWeek, "2026-11-30");
  assert.equal(normalizeProfile({ deficitSkipWeek: "next" }).deficitSkipWeek, "");
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /url\.pathname==='\/app\/api\/food-skip-week'&&request\.method==='POST'/);
  assert.match(src, /if\(!Object\.hasOwn\(sent\|\|\{\},'deficitSkipWeek'\)\)profile\.deficitSkipWeek=normalizeProfile\(before\)\.deficitSkipWeek/);
});

test("Food → Week takes nothing off for whom a deficit is wrong, whatever the goal", async () => {
  const { weekKeepsTargets } = await import("../src/deficit-guard.js");
  const fine = { date: "2026-10-10", state: { status: "active", memories: ["I like rice"] }, goal: "maintain", age: 34, loggedKcal: [2100, 2000], floor: 1600 };
  assert.equal(weekKeepsTargets(fine), null);
  assert.equal(weekKeepsTargets({ ...fine, age: 16 }), "young");
  assert.equal(weekKeepsTargets({ ...fine, goal: "gain_0.25" }), "gain");
  assert.equal(weekKeepsTargets({ ...fine, state: { memories: ["Jsem těhotná"] } }), "pregnant");
  for (const memory of ["Kojím dceru", "Kojim dceru", "Jsem kojici matka", "I am breastfeeding", "I am nursing my baby"]) assert.equal(weekKeepsTargets({ ...fine, state: { memories: [memory] } }), "breastfeeding");
  assert.equal(weekKeepsTargets({ ...fine, state: { memories: ["Saw a kojot on my ride"] } }), null);
  assert.equal(weekKeepsTargets({ ...fine, state: { status: "sick", memories: [] } }), "sick");
  assert.equal(weekKeepsTargets({ ...fine, eventDate: "2026-10-18" }), "race");
  assert.equal(weekKeepsTargets({ ...fine, loggedKcal: [500, 600, 700, 2000] }), "low");
  assert.equal(weekKeepsTargets({ ...fine, state: null }), "unknown", "an unread memory is no permission");
  assert.equal(weekKeepsTargets({ ...fine, known: false }), "unknown", "nor an unread profile, weight or log");
  assert.equal(weekKeepsTargets({ ...fine, training: true }), "training");
  assert.equal(weekKeepsTargets({ ...fine, state: { memories: ["Works in a nursing home"] } }), null);
});
