import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFood, entryTime, mealOf, targetParts } from "../src/app-food.js";

const DATE = "2026-10-08";
const entry = (id, title, at, kcal, note = {}) => ({ id, recipe_title: title, consumed_at: at, kcal, protein_g: kcal / 20, carbs_g: kcal / 8, fat_g: kcal / 40, note: JSON.stringify(note) });
const input = {
  date: DATE,
  hour: 15,
  daily: { nutrition: { calorieTarget: 2650, macros: { protein_g: 150, carbs_g: 330, fat_g: 80 }, calorieBreakdown: { activityAdjustment: 500, trainingCoverage: 0.7 } } },
  food: {
    entries: [
      entry(1, "Ovesná kaše s jogurtem", DATE + "T07:30:00", 430, { mealType: "breakfast", enteredQuantity: 1, enteredUnit: "portion" }),
      entry(2, "Rýže s kuřecím masem", DATE + "T10:30:00Z", 640, { mealType: "lunch" }),
      entry(3, "Banán", DATE + "T08:10:00", 105),
      { ...entry(4, "Plánovaná večeře", DATE + "T19:00:00", 800, { mealType: "dinner" }), status: "planned" }
    ],
    totals: { kcal: 1175, protein_g: 58.8, carbs_g: 146.9, fat_g: 29.4 }
  },
  fluids: { totalMl: 1800, target: { ml: 2500 }, entries: [{ id: 1, ml: 500, kind: "water" }, { id: "food:2", ml: 200, kind: "food" }] }
};

test("Entry times and meal slots", () => {
  assert.equal(entryTime(DATE + "T07:30:00"), "07:30", "local time as typed");
  assert.equal(entryTime(DATE + "T10:30:00Z"), "12:30", "UTC to Prague summer time");
  assert.equal(entryTime(null), null);
  assert.equal(mealOf({ mealType: "snack" }, "09:00"), "snack_am");
  assert.equal(mealOf({ mealType: "snack" }, "15:00"), "snack_pm");
  assert.equal(mealOf({}, "08:10"), "breakfast");
  assert.equal(mealOf({}, "13:00"), "lunch");
  assert.equal(mealOf({}, "20:00"), "dinner");
});

test("Food: eaten against the target, macros and meals in their slots", () => {
  const f = buildFood(input);
  assert.equal(f.kcal, 1175);
  assert.equal(f.target, 2650);
  assert.equal(f.trainingBonus, 350);
  assert.match(f.sentence, /^Tréninkový den: o 350 kcal víc\. Zbývá 1\u00a0475 kcal na 2 jídla, odpolední svačina kolem 270 kcal\./);
  assert.deepEqual(f.macros.protein, { eaten: 59, target: 150 });
  const types = f.meals.map(m => m.type);
  assert.deepEqual(types, ["breakfast", "snack_am", "lunch", "snack_pm", "dinner"], "every slot stays, breakfast included");
  assert.equal(f.meals[1].suggestion, null, "the morning snack slot is past and empty: no suggestion");
  const breakfast = f.meals[0];
  assert.equal(breakfast.entries.length, 2, "the banana at 8:10 is breakfast");
  assert.equal(breakfast.kcal, 535);
  assert.equal(breakfast.entries[0].amount, "1 porce");
  assert.equal(f.meals[2].time, "12:30");
  assert.ok(!f.meals.some(m => m.entries.some(e => e.name === "Plánovaná večeře")), "planned food is not eaten");
  const snack = f.meals[3], dinner = f.meals[4];
  // 617 #7: never more than the meal's own share of the day, as its row says.
  assert.equal(snack.suggestion.kcal, Math.min(Math.round(1475 * 0.1 / 0.35 / 10) * 10, snack.target.kcal));
  assert.equal(dinner.suggestion.kcal, dinner.target.kcal);
  // The macros catch up too, but never past the meal's own share (Petr 2026-11-29: 440 g carbs on 810 kcal).
  assert.equal(dinner.suggestion.protein, Math.min(Math.round((150 - 58.8) * 0.25 / 0.35 / 5) * 5, dinner.target.protein), "the protein still to eat");
  assert.equal(dinner.suggestion.carbs, Math.min(Math.round((330 - 146.9) * 0.25 / 0.35 / 5) * 5, dinner.target.carbs));
  assert.equal(dinner.suggestion.fat, Math.min(Math.round((80 - 29.4) * 0.25 / 0.35 / 5) * 5, dinner.target.fat));
  // Nothing logged all day, 5 PM: dinner's macros match its kcal, not the whole day.
  const late = buildFood({ ...input, hour: 17, food: { entries: [], totals: {} } }).meals.find(m => m.type === "dinner").suggestion;
  // Nothing logged, 9:30 PM: only dinner is left and it can't hold the whole rest (phone test 667).
  const night = buildFood({ ...input, hour: 21, food: { entries: [], totals: {} } });
  const nightDinner = night.meals.find(m => m.type === "dinner").suggestion.kcal;
  assert.match(night.sentence, new RegExp("kcal, večeře kolem " + String(nightDinner).replace(/\B(?=(\d{3})+$)/g, "\u00a0") + " kcal\\.$"), night.sentence);
  assert.ok(late.carbs * 4 + late.protein * 4 + late.fat * 9 <= late.kcal * 1.1, JSON.stringify(late));
  assert.deepEqual(f.macros.fiber, { eaten: 0, target: 37 }, "14 g fibre per 1000 kcal");
  assert.equal(f.water.ml, 1800);
  assert.equal(f.water.entries, 1);
  assert.deepEqual(f.water.drinks.map(d => d.kind), ["water"]);
});

test("A past day has no suggestions for the empty slots it still has", () => {
  const f = buildFood({ ...input, hour: null, food: { entries: [], totals: {} }, daily: { nutrition: { calorieTarget: 2000 } } });
  assert.equal(f.meals.length, 5, "without the hour every empty slot gets a share");
  assert.equal(f.meals[0].suggestion.kcal, 500);
});

test("Food stays usable without data", () => {
  const f = buildFood({ date: DATE });
  assert.equal(f.target, null);
  assert.equal(f.sentence, null);
  assert.equal(f.meals.length, 5, "the slots are there to add the first food");
  assert.ok(f.meals.every(m => m.suggestion === null && m.entries.length === 0));
  assert.equal(f.water.ml, null);
});

test("The server answers GET /app/api/food-today with buildFood", () => {
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /url\.pathname==='\/app\/api\/food-today'&&request\.method==='GET'/);
  assert.match(src, /buildFood\(\{date,hour:date===localToday\(\)\?localHour\(\):null,daily,food,fluids,slots:profile\?\.meals,forecast:place\.forecast\}\)/);
  // Today's forecast for the Pití card's heat hint, only for today.
  assert.match(src, /date===localToday\(\)\?todayPlace\(env,ctx,date\):\{forecast:null\}/);
  // Meals copied or planned into the coming days can be opened there.
  assert.match(src, /requested<=shiftDate\(localToday\(\),14\)\?requested:localToday\(\)/);
});

test("Every meal has its part of the day's target, in the slots the athlete chose", () => {
  const f = buildFood(input);
  const lunch = f.meals.find(m => m.type === "lunch");
  assert.deepEqual(lunch.target, { kcal: Math.round(2650 * 0.3 / 10) * 10, protein: Math.round(150 * 0.3 / 5) * 5, carbs: Math.round(330 * 0.3 / 5) * 5, fat: Math.round(80 * 0.3) });
  assert.deepEqual(f.mealSlots, ["breakfast", "snack_am", "lunch", "snack_pm", "dinner"]);

  const three = buildFood({ ...input, hour: null, food: { entries: [], totals: {} }, slots: ["breakfast", "lunch", "dinner", "snack_late"] });
  assert.deepEqual(three.meals.map(m => m.type), ["breakfast", "lunch", "dinner", "snack_late"]);
  const shares = 0.25 + 0.3 + 0.25 + 0.08;
  assert.equal(three.meals[1].target.kcal, Math.round(2650 * 0.3 / shares / 10) * 10, "shares renormalised over the chosen meals");
  assert.equal(three.meals.reduce((s, m) => s + m.suggestion.kcal, 0) >= 2600, true, "the whole day is shared out");

  const kept = buildFood({ ...input, slots: ["breakfast", "lunch", "dinner"] });
  assert.ok(kept.meals.some(m => m.type === "lunch" && m.entries.length), "a meal logged to a slot stays");
  assert.equal(mealOf({}, "21:30", ["breakfast", "lunch", "dinner", "snack_late"]), "snack_late");
  assert.equal(mealOf({}, "21:30"), "dinner", "without the second dinner late food is dinner");
});

test("Sugar from the entries against a tenth of the energy", () => {
  const withSugar = { ...input, food: { ...input.food, entries: [entry(9, "Jogurt", DATE + "T07:40:00", 150, { mealType: "breakfast", sugar_g: 12.5 }), ...input.food.entries] } };
  const f = buildFood(withSugar);
  assert.deepEqual(f.macros.sugar, { eaten: 12.5, target: Math.round(2650 * 0.1 / 4) });
  assert.equal(f.meals[0].entries.find(e => e.name === "Jogurt").sugar, 12.5);
});

test("Food tells the coach's text the hour, the safe minimum and the weight goal", async () => {
  const f = buildFood({ ...input, daily: { ...input.daily, weight: { current: 86, average7d: 86.4, average30d: 87.2 }, nutrition: { ...input.daily.nutrition, targetWeightKg: 80, calorieBreakdown: { ...input.daily.nutrition.calorieBreakdown, minTarget: 1900, weightLossDeficit: 400 } } } });
  assert.equal(f.hour, 15);
  assert.equal(f.minimumKcal, 1900);
  assert.deepEqual(f.goal, { weightKg: 86, average7dKg: 86.4, average30dKg: 87.2, targetWeightKg: 80, deficitKcal: 400 });
  const { screenFacts } = await import("../src/screen-texts.js");
  const facts = screenFacts("food", f);
  assert.equal(facts.facts.minimumKcal, 1900);
  assert.equal(facts.facts.weight.targetWeightKg, 80);
  assert.notEqual(screenFacts("food", { ...f, hour: 19 }).fingerprint, facts.fingerprint);
});

test("Food: the target in its parts (base, workouts done, planned)", () => {
  const n = { calorieTarget: 2719, calorieBreakdown: { baselineRestTDEE: 2060, sportDailyAverage: 370, restIntakeTarget: 1810, trainingCoverage: 0.7, activityAdjustment: 770, minTarget: 1600,
    workouts: [{ kind: "done", type: "Ride", name: "Morning ride", minutes: 70, kcal: 457 }, { kind: "planned", type: "WeightTraining", name: "Upper body", minutes: 45, kcal: 313 }] } };
  const p = targetParts(n);
  assert.deepEqual([p.base, p.workouts, p.planned], [2180, 320, 219]);
  assert.equal(p.base + p.workouts + p.planned, 2719, "the parts add up to the target");
  assert.deepEqual(p.lines, { restingBurn: 2060, movement: 370, goal: -250, minimum: 0, moreActive: 0 });
  assert.deepEqual(p.items.map(i => [i.kind, i.counted]), [["done", 320], ["planned", 219]]);

  // A day gone by: a plan not done is no part; what the day measured stays in the base.
  const past = targetParts(n, { past: true });
  assert.equal(past.planned, 0);
  assert.equal(past.base + past.workouts, 2719);
  assert.equal(past.lines.moreActive, 219);

  // The watch measured a busier day (energy budget): the extra is in the base.
  const busy = targetParts({ ...n, calorieTarget: 3000 });
  assert.equal(busy.lines.moreActive, 281);
  assert.equal(busy.base + busy.workouts + busy.planned, 3000);

  // Held at the safe minimum: training that does not lift the target adds nothing.
  const low = targetParts({ calorieTarget: 1800, calorieBreakdown: { baselineRestTDEE: 1700, sportDailyAverage: 0, restIntakeTarget: 1300, minTarget: 1800, activityAdjustment: 300,
    workouts: [{ kind: "done", type: "Run", minutes: 30, kcal: 300 }] } });
  assert.deepEqual([low.base, low.workouts, low.planned], [1800, 0, 0]);
  assert.equal(low.lines.minimum, 500);
  assert.equal(low.lines.restingBurn + low.lines.movement + low.lines.goal + low.lines.minimum + low.lines.moreActive, low.base);

  // Two workouts share the part; the last one takes the rounding.
  const two = targetParts({ calorieTarget: 2500, calorieBreakdown: { baselineRestTDEE: 2000, sportDailyAverage: 0, restIntakeTarget: 2000, activityAdjustment: 715,
    workouts: [{ kind: "done", kcal: 333 }, { kind: "done", kcal: 382 }] } });
  assert.equal(two.items.reduce((s, i) => s + i.counted, 0), two.workouts);

  // A watch workout named only by its type reads as the type in words (retest 618 R6).
  const watch = targetParts({ ...n, calorieBreakdown: { ...n.calorieBreakdown, workouts: [{ kind: "done", type: "WeightTraining", name: "WeightTraining", kcal: 300 }, { kind: "done", type: "Workout", kcal: 100 }] } });
  assert.deepEqual(watch.items.map(i => i.name), ["Posilovna", null]);
  assert.equal(p.items[0].name, "Morning ride", "an own name stays");

  assert.equal(targetParts({ ...n, ownTarget: true }), null, "an own goal has no parts");
  assert.equal(targetParts({}), null);
});

test("The day before a long ride: the extra carbs go to dinner and lunch, the other meals keep their part", () => {
  const nutrition = { calorieTarget: 3000, macros: { protein_g: 140, carbs_g: 500, fat_g: 70 } };
  const plain = buildFood({ date: DATE, hour: 6, daily: { nutrition } });
  const raised = buildFood({ date: DATE, hour: 6, daily: { nutrition: { ...nutrition, calorieBreakdown: { eveningCarbsG: 200 } } } });
  const meal = (f, t) => f.meals.find(m => m.type === t);
  // 300 g over the day by the shares, then 80 % of 200 g at dinner, 20 % at lunch.
  assert.equal(meal(raised, "dinner").target.carbs, 235);
  assert.equal(meal(raised, "lunch").target.carbs, 130);
  assert.equal(meal(raised, "breakfast").target.carbs, 75);
  assert.ok(meal(raised, "breakfast").target.carbs < meal(plain, "breakfast").target.carbs);
  assert.ok(meal(raised, "dinner").suggestion.carbs > meal(plain, "dinner").suggestion.carbs);
  const sum = key => raised.meals.reduce((s, m) => s + m.target[key], 0);
  assert.ok(Math.abs(sum("carbs") - 500) <= 10, String(sum("carbs")));
  assert.ok(Math.abs(sum("kcal") - 3000) <= 30, String(sum("kcal")));
});

test("the evening carbs come out of what is left, never on top of a reached target (audit F7)", () => {
  const nutrition = { calorieTarget: 3000, macros: { protein_g: 140, carbs_g: 500, fat_g: 70 }, calorieBreakdown: { eveningCarbsG: 200 } };
  const full = { entries: [entry(1, "Oběd", DATE + "T12:30:00", 3000, { mealType: "lunch" })], totals: { kcal: 3000, protein_g: 140, carbs_g: 500, fat_g: 70 } };
  const dinner = buildFood({ date: DATE, hour: 18, food: full, daily: { nutrition } }).meals.find(m => m.type === "dinner");
  assert.equal(dinner.suggestion.kcal, 0);
  assert.equal(dinner.suggestion.carbs, 0);
  // Half the reserve left: dinner gets no more than that.
  const half = { entries: [entry(1, "Oběd", DATE + "T12:30:00", 2600, { mealType: "lunch" })], totals: { kcal: 2600, protein_g: 140, carbs_g: 400, fat_g: 70 } };
  const some = buildFood({ date: DATE, hour: 18, food: half, daily: { nutrition } }).meals.find(m => m.type === "dinner");
  assert.ok(some.suggestion.kcal <= 400, String(some.suggestion.kcal));
  assert.ok(some.suggestion.carbs <= 100, String(some.suggestion.carbs));
  // Over the target: nothing below zero (Gemini review).
  const over = { entries: [entry(1, "Oběd", DATE + "T12:30:00", 3400, { mealType: "lunch" })], totals: { kcal: 3400, protein_g: 140, carbs_g: 560, fat_g: 70 } };
  const past = buildFood({ date: DATE, hour: 18, food: over, daily: { nutrition } }).meals.find(m => m.type === "dinner");
  assert.ok(past.suggestion.kcal >= 0 && past.suggestion.carbs >= 0, JSON.stringify(past.suggestion));
});

test("an unlogged dinner stays open until 22:00, after an evening workout too", () => {
  const empty = { ...input, food: { entries: [], totals: {} } };
  const dinner = hour => buildFood({ ...empty, hour }).meals.find(m => m.type === "dinner")?.suggestion;
  assert.ok(dinner(20)?.kcal > 0);
  assert.ok(dinner(21)?.kcal > 0);
  assert.equal(dinner(22) ?? null, null);
});

test("the food coach text is written again when the target or a portion moves by 50 kcal", async () => {
  const { screenFacts } = await import("../src/screen-texts.js");
  const f = buildFood(input), base = screenFacts("food", f).fingerprint;
  assert.notEqual(screenFacts("food", { ...f, target: f.target + 300 }).fingerprint, base, "a synced workout raises the target");
  assert.notEqual(screenFacts("food", { ...f, kcal: f.kcal + 200 }).fingerprint, base, "a bigger portion");
  assert.equal(screenFacts("food", { ...f, kcal: f.kcal + 10 }).fingerprint, base, "a few kcal change nothing");
});

test("without a target the Food screen gets what is missing", () => {
  const reason = "Kalorický cíl zatím nepočítám, chybí: váha.";
  const f = buildFood({ date: "2026-12-09", daily: { nutrition: { missing: ["weight"], reason } } });
  assert.equal(f.target, null);
  assert.equal(f.missingText, reason);
  assert.equal(buildFood({ date: "2026-12-09", daily: { nutrition: { calorieTarget: 2000 } } }).missingText, null);
});
