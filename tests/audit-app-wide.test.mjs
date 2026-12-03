import test from "node:test";
import assert from "node:assert/strict";
import { sleepDebtMinutes, recoveryReadiness } from "../src/recovery-model.js";
import { sessionRecoveryHours } from "../src/recovery-hours.js";
import { dayMacros } from "../src/diet.js";
import { sessionType, dayBefore } from "../src/fuel-day.js";
import { drinkFromFoodEntry } from "../src/fluids.js";
import { energyBudget } from "../src/energy-budget.js";
import { SECURITY_HEADERS } from "../src/web-security.js";

test("SLP-1: sleepDebtMinutes deduplicates multi-source sleep sessions for the same day", () => {
  const nights = [
    { date: "2026-06-15", durationMin: 360, source: "apple-health" },
    { date: "2026-06-15", durationMin: 360, source: "whoop" },
    { date: "2026-06-15", durationMin: 360, source: "intervals" }
  ];
  const debt = sleepDebtMinutes(nights, "2026-06-15", 480);
  assert.equal(debt.minutes, 120, `Duplicate sources must not erase sleep debt, got ${debt.minutes}`);
  assert.equal(debt.average, 360);
});

test("SLP-2: sessionRecoveryHours gates 36h/48h intensity floors on volume", () => {
  const shortRun = sessionRecoveryHours({ kind: "run", tss: 15, minutes: 10, intensity: 0.96 });
  assert.ok(shortRun.hours < 24, `10min run (15 TSS) should not get 48h recovery, got ${shortRun.hours}`);

  const fullIntervals = sessionRecoveryHours({ kind: "run", tss: 75, minutes: 50, intensity: 0.96 });
  assert.equal(fullIntervals.hours, 48);
});

test("SLP-3: elevated wrist temperature (+1.3 C) caps readiness at yellow (<=66)", () => {
  const rows = [];
  for (let i = 1; i <= 20; i++) {
    const d = `2026-05-${String(i).padStart(2, "0")}`;
    rows.push({ id: d, hrv: 60, restingHR: 50, wristTemp: 36.2 });
  }
  rows.push({ id: "2026-05-21", hrv: 68, restingHR: 49, wristTemp: 37.5 });
  const r = recoveryReadiness({
    rows, date: "2026-05-21",
    night: { date: "2026-05-21", durationMin: 480 },
    need: 480
  });
  assert.ok(r.flags.includes("wrist_temp_elevated"));
  assert.ok(r.score <= 66, `Elevated wrist temp must cap readiness <=66, got ${r.score}`);
  assert.notEqual(r.zone, "green");
});

test("NUT-1: race carb-loading (10 g/kg) delivers full carbs_min_g with AMDR-aware calorie need", () => {
  const first = dayMacros(55, 1926, { carbsPerKg: 10 }, { diet: { style: "balanced" } });
  const need = Math.max(first.protein_g * 4 + first.fat_floor_g * 9 + first.carbs_min_g * 4, Math.ceil((first.protein_g * 4 + first.carbs_min_g * 4) / 0.8));
  const raised = dayMacros(55, need, { carbsPerKg: 10 }, { diet: { style: "balanced" } });
  assert.ok(raised.carbs_g >= 550, `Expected >=550g carbs for 55kg @ 10g/kg, got ${raised.carbs_g}g`);
});

test("NUT-3: hard swimming classifies as hard and triggers dayBefore fueling from 60 min", () => {
  const hardSwim = { type: "Swim", minutes: 75, name: "Threshold intervals", intensity: 0.95, tss: 100 };
  assert.equal(sessionType(hardSwim), "hard");
  assert.equal(dayBefore([hardSwim]), "hard");
});

test("NUT-4: non-alcoholic beer (Birell) counts as hydrating fluid, not alcohol", () => {
  const birell = drinkFromFoodEntry({ id: 2, recipe_title: "Nealkoholické pivo Birell", note: { unit: "ml", amount: 500 } });
  assert.equal(birell.alcohol, false);
  assert.equal(birell.hydrationMl, 500);

  const beer = drinkFromFoodEntry({ id: 3, recipe_title: "Pilsner Urquell pivo", note: { unit: "ml", amount: 500 } });
  assert.equal(beer.alcohol, true);
  assert.equal(beer.hydrationMl, 0);
});

test("NUT-5: energyBudget respects REDs floor above MAX_CALORIE_TARGET on ultra days", () => {
  const res = energyBudget(
    { weight: { current: 78 }, nutrition: { calorieBreakdown: { source: "profile", minTarget: 6200 } }, training: { completed: [] } },
    { age: 35, height: 182, sex: "male" },
    { today: { activeCalories: 4500 } }
  );
  assert.ok(res.target >= 6200, `Expected target >= 6200 REDs floor, got ${res.target}`);
});

test("SEC-3: CSP header includes form-action 'self'", () => {
  assert.match(SECURITY_HEADERS["Content-Security-Policy"], /form-action 'self'/);
});
