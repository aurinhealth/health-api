import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyEnergyBudget } from "../src/energy-budget.js";
import { energyBudget } from "../src/energy-budget.js";

const profile = { age: 30, height: 180, sex: "male" };
const day = () => ({
  weight: { current: 89 },
  calories: { target: 2600 },
  nutrition: { calorieTarget: 2600, calorieBreakdown: { weightLossDeficit: 300 }, macros: { protein_g: 178, fat_g: 71 } }
});

test("the energy budget replaces the calorie target and recomputes carbs", () => {
  const daily = applyEnergyBudget(day(), profile, { today: { activeCalories: 2000 } });
  assert.equal(daily.nutrition.calorieTarget, 4000);
  assert.equal(daily.calories.target, 4000);
  assert.equal(daily.nutrition.energyBudget.source, "google-health");
  assert.equal(daily.nutrition.macros.carbs_g, Math.round((4000 - 178 * 4 - 71 * 9) / 4));
});

test("without a profile or the day's active calories the legacy target stays", () => {
  assert.equal(applyEnergyBudget(day(), null, { today: { activeCalories: 2000 } }).nutrition.calorieTarget, 2600);
  assert.equal(applyEnergyBudget(day(), profile, { today: {} }).nutrition.calorieTarget, 2600);
  assert.equal(applyEnergyBudget(day(), profile, null).nutrition.calorieTarget, 2600);
  assert.deepEqual(applyEnergyBudget({}, profile, { today: { activeCalories: 2000 } }), {});
});

test("day view, week view and coaches all apply the same energy budget", () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  // Day view, each day of the week view, the coach inputs, the app's Today, Food, Týdenní kalorie and /app/api/food/week-plan.
  assert.equal(source.match(/applyEnergyBudget\(/g).length, 7);
  assert.match(source, /applyEnergyBudget\(daily,profile,health\);\n\s*(return Response\.json\(|const body=)(withRecoveryTime\()?buildToday/);
  assert.match(source, /applyEnergyBudget\(daily,profile,health\);\n\s*const built=buildFood/);
  assert.match(source, /daily: applyEnergyBudget\(daily, profile,/);
  assert.match(source, /applyEnergyBudget\(daily,profile,date===today\?healthToday:.*\n\s*const \{kcal,target,trainingBonus,everyday,meals\}=buildFood/);
});

test("early in the day the expected day from the profile is the floor of the target", () => {
  // Morning: 150 kcal of active energy so far gives a running budget far below
  // a normal day; the profile's expected day (2600 here) holds.
  const morning = applyEnergyBudget(day(), profile, { today: { activeCalories: 150 } });
  assert.equal(morning.nutrition.calorieTarget, 2600);
  assert.equal(morning.nutrition.energyBudget.basis, "profile");
  assert.equal(morning.nutrition.energyBudget.expectedTarget, 2600);
  // A very active day: the measured energy takes over.
  const busy = applyEnergyBudget(day(), profile, { today: { activeCalories: 2000 } });
  assert.equal(busy.nutrition.calorieTarget, 4000);
  assert.equal(busy.nutrition.energyBudget.basis, "google-health");
});

test("watch calories the user chose not to count do not raise the food target", () => {
  const daily = day();
  daily.training = { completed: [{ energyChoice: "estimate", energyCheck: { reported: 1200 }, caloriesForPlanning: 500 }] };
  const counted = applyEnergyBudget(daily, profile, { today: { activeCalories: 2000 } });
  assert.equal(counted.nutrition.energyBudget.active, 1300);
  assert.equal(counted.nutrition.calorieTarget, applyEnergyBudget(day(), profile, { today: { activeCalories: 1300 } }).nutrition.calorieTarget);
});

test("the evening budget uses the morning's rules: the same training share, weight trend and ceiling", () => {
  // Losing: the 1000 kcal workout inside the watch's active energy counts 70 %,
  // and the weight trend takes 100 kcal off as in the morning target.
  const losing = day();
  Object.assign(losing.nutrition.calorieBreakdown, { trainingCoverage: 0.7, trendAdjustment: -100, workouts: [{ kind: "done", kcal: 1000 }, { kind: "planned", kcal: 400 }] });
  const evening = applyEnergyBudget(losing, profile, { today: { activeCalories: 2000 } });
  assert.equal(evening.nutrition.calorieTarget, Math.round((1870 + 2000 - 300) / 0.9 - 300 - 100));
  assert.equal(evening.nutrition.energyBudget.trend, -100);
  // Maintaining counts it in full.
  const keep = day();
  Object.assign(keep.nutrition.calorieBreakdown, { trainingCoverage: 1, workouts: [{ kind: "done", kcal: 1000 }] });
  assert.equal(applyEnergyBudget(keep, profile, { today: { activeCalories: 2000 } }).nutrition.calorieTarget, 4000);
  // One ceiling morning and evening.
  assert.equal(applyEnergyBudget(day(), profile, { today: { activeCalories: 9000 } }).nutrition.calorieTarget, 6000);
});

// Audit F21: the running budget starts at 16 like the morning target (energy-profile.js ageFrom), not 18.
test('a 17-year-old gets the running energy budget too', () => {
  const daily = { weight: { current: 65 }, nutrition: { calorieBreakdown: {} } };
  assert.notEqual(energyBudget(daily, { age: 17, height: 175, sex: 'male' }, { today: { activeCalories: 600 } }), null);
  assert.equal(energyBudget(daily, { age: 15, height: 175, sex: 'male' }, { today: { activeCalories: 600 } }), null);
});
