import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import legacy from "../src/index.js";
import { proteinReferenceKg, trendAdjustment, weeklyGoalKg } from "../src/energy-profile.js";
import { withAppTarget } from "../src/nutrition-intelligence.js";
import { localToday } from "../src/user-time.js";

const ctx = { waitUntil() {} };

function db() {
  const d = createD1();
  d.sqlite.exec(`CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY, user_id INTEGER, source_family TEXT, data_type TEXT, external_id TEXT, start_time TEXT, end_time TEXT, sample_time TEXT, value_numeric REAL, value_unit TEXT, payload_json TEXT, record_role TEXT);
    CREATE TABLE food_logs (id INTEGER PRIMARY KEY, user_id INTEGER, consumed_date TEXT, consumed_at TEXT, kcal REAL, protein_g REAL, carbs_g REAL, fat_g REAL, status TEXT);
    CREATE TABLE dashboard_profile (user_id INTEGER NOT NULL, id INTEGER NOT NULL, profile_json TEXT NOT NULL, PRIMARY KEY (user_id, id));`);
  return d;
}
const point = (d, family, type, id, { start = null, sample = null, value = null, payload = {} }) =>
  d.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, start_time, sample_time, value_numeric, payload_json) VALUES (7, ?, ?, ?, ?, ?, ?, ?)").run(family, type, id, start, sample, value, JSON.stringify(payload));
const profile = (d, p) => d.sqlite.prepare("INSERT INTO dashboard_profile VALUES (7, 1, ?)").run(JSON.stringify(p));
const daily = async (d, date = "2099-01-05") => (await legacy.fetch(new Request("https://internal/analysis/daily?date=" + date), { DB: d, USER_ID: 7, CONNECTED_PROVIDERS: ["google", "intervals"] }, ctx)).json();
const man = { sex: "male", age: 30, height: 180, activity: "light", goal: "lose_0.5", sportHours: "0" };

test("every Intervals.icu sport counts once, and a Google copy of the same run is dropped", async () => {
  const d = db();
  profile(d, man);
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 80 });
  point(d, "intervals", "activity", "run", { start: "2099-01-05T07:00:00", payload: { type: "Run", name: "Ranní běh", calories: 500, moving_time: 3600 } });
  point(d, "intervals", "activity", "gym", { start: "2099-01-05T17:00:00", payload: { type: "WeightTraining", name: "Posilovna", calories: 200, moving_time: 2700 } });
  // The watch's copy of the morning run, in UTC (07:05 in Prague).
  point(d, "google-wearables", "exercise", "g-run", { start: "2099-01-05T06:05:00Z", payload: { exercise: { exerciseType: "RUNNING", displayName: "Běh", activeDuration: "3500s", metricsSummary: { caloriesKcal: 480 } } } });
  const day = await daily(d);
  assert.deepEqual(day.training.completed.map(a => [a.type, a.source]), [["Run", "intervals"], ["WeightTraining", "intervals"]]);
  assert.ok(day.nutrition.calorieBreakdown.activityAdjustment >= 700);
});

test("a weight gain goal adds a surplus to the day's target", async () => {
  const target = async goal => {
    const d = db();
    profile(d, { ...man, goal });
    point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 80 });
    return (await daily(d)).nutrition;
  };
  const keep = await target("maintain"), gain = await target("gain_0.5");
  assert.equal(gain.calorieBreakdown.weightLossDeficit, -550);
  assert.equal(gain.calorieTarget - keep.calorieTarget, 550);
});

test("running without measured calories is costed by body weight", async () => {
  const at = async kg => {
    const d = db();
    profile(d, man);
    point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: kg });
    point(d, "intervals", "activity", "run", { start: "2099-01-05T07:00:00", payload: { type: "Run", name: "Běh", moving_time: 3600 } });
    return (await daily(d)).nutrition.calorieBreakdown.activityAdjustment;
  };
  // 8.3 kcal per kg an hour without own runs (workout-kcal.js BASELINE).
  assert.equal(await at(88), Math.round(8.3 * 88));
  assert.equal(await at(66), Math.round(8.3 * 66));
});

test("protein above BMI 30 uses the weight at BMI 27", async () => {
  assert.equal(proteinReferenceKg(80, 180), 80);
  assert.equal(proteinReferenceKg(107, 175), 82.7);
  assert.equal(proteinReferenceKg(107, null), 107);
  const d = db();
  profile(d, { ...man, height: 175 });
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 107 });
  const day = await daily(d);
  assert.equal(day.nutrition.macros.protein_g, Math.round(82.7 * 2));
  assert.equal(day.nutrition.protein, Math.round(82.7 * 2));
});

test("when the safety floor holds the target up, the reason says the pace will be slower", async () => {
  const d = db();
  profile(d, { sex: "female", age: 30, height: 160, activity: "sedentary", goal: "lose_1", sportHours: "0" });
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 55 });
  const day = await daily(d);
  const floor = Math.round(10 * 55 + 6.25 * 160 - 5 * 30 - 161);
  assert.equal(day.nutrition.calorieTarget, floor);
  assert.equal(day.nutrition.calorieBreakdown.floorApplied, true);
  assert.match(day.nutrition.reason, new RegExp(`bezpečné minimum ${floor} kcal`));
  // Maintaining stays above the floor: no message.
  const kept = db();
  profile(kept, { sex: "female", age: 30, height: 160, activity: "sedentary", goal: "maintain", sportHours: "0" });
  point(kept, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 55 });
  const maintain = await daily(kept);
  assert.equal(maintain.nutrition.calorieBreakdown.floorApplied, false);
  assert.doesNotMatch(maintain.nutrition.reason, /bezpečné minimum/);
});

test("the weight trend corrects the target by energy balance against the chosen goal", async () => {
  const trend = (rate, extra = {}) => ({ samples: 5, weeklyRateKg: rate, spanDays: 28, ...extra });
  assert.equal(trendAdjustment("lose_0.5", trend(0.1)).adjustment, -250);
  assert.equal(trendAdjustment("lose_0.5", trend(-0.4)).adjustment, 0);
  assert.equal(trendAdjustment("lose_0.5", trend(-0.9)).adjustment, 225);
  assert.equal(trendAdjustment("lose_0.25", trend(-0.2)).adjustment, 0);
  assert.equal(trendAdjustment("maintain", trend(0.3)).adjustment, -175);
  assert.equal(trendAdjustment("maintain", trend(-0.3)).adjustment, 175);
  assert.equal(trendAdjustment("maintain", trend(0.1)).adjustment, 0);
  // Gaining: too slow adds energy, too fast takes some away.
  assert.equal(trendAdjustment("gain_0.25", trend(0)).adjustment, 150);
  assert.equal(trendAdjustment("gain_0.25", trend(0.25)).adjustment, 0);
  assert.equal(trendAdjustment("gain_0.5", trend(1)).adjustment, -250);
  assert.equal(trendAdjustment("lose_0.5", trend(0.1, { samples: 3 })).adjustment, 0);
  assert.equal(trendAdjustment("lose_0.5", trend(0.1, { spanDays: 14 })).adjustment, 0);
  // Slightly off the goal: a small step, proportional to the gap.
  assert.equal(trendAdjustment("lose_0.5", trend(-0.2)).adjustment, -175);

  // Five weigh-ins over four weeks, slightly up while trying to lose: 250 kcal less today.
  const today = localToday(), back = days => new Date(Date.parse(today + "T07:00:00Z") - days * 86400000).toISOString();
  const run = async weights => {
    const d = db();
    profile(d, man);
    weights.forEach((kg, i) => point(d, "manual", "weight", "w" + i, { sample: back(28 - i * 7), value: kg }));
    return (await daily(d, today)).nutrition;
  };
  const flat = await run([80]), rising = await run([80, 80.1, 80.2, 80.3, 80.4]);
  assert.equal(rising.calorieBreakdown.trendAdjustment, -250);
  assert.match(rising.reason, /Podle vývoje váhy/);
  assert.equal(flat.calorieBreakdown.trendAdjustment, 0);
  // The app's correction is what the ChatGPT plan reports.
  assert.equal(withAppTarget({ calorieTarget: 2250, macros: {} }, { nutrition: rising }).adaptiveCalorieAdjustment, -250);
});

test("the weekly weight rate is a least-squares slope, not two end points", async () => {
  const { d1WeightTrend } = await import("../src/strength-context.js");
  const today = localToday(), back = days => new Date(Date.parse(today + "T07:00:00Z") - days * 86400000).toISOString();
  const d = db();
  // A steady 0.5 kg/week loss with a water-heavy last morning (+1 kg).
  const kgs = [82, 81.5, 81, 80.5, 81];
  kgs.forEach((kg, i) => point(d, "manual", "weight", "s" + i, { sample: back(28 - i * 7), value: kg }));
  const trend = await d1WeightTrend({ DB: d, USER_ID: 7 }, today);
  // The end points alone would say −0.25 kg/week.
  assert.equal(trend.weeklyRateKg, -0.3);
});

// Audit 2026-11-06, points 1.1–1.4.
const run = (d, kcal, type = "Run", hours = 1) => point(d, "intervals", "activity", type + kcal, { start: "2099-01-05T07:00:00", payload: { type, name: type, calories: kcal, moving_time: hours * 3600 } });

test("losing goes at most 1 % of the weight a week, the trend is judged against that pace", async () => {
  const d = db();
  profile(d, { sex: "female", age: 30, height: 160, activity: "sedentary", goal: "lose_1", sportHours: "0" });
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 55 });
  assert.equal((await daily(d)).nutrition.calorieBreakdown.weightLossDeficit, Math.round(0.55 * 7700 / 7));
  // 0.4 kg a week at 60 kg is within the capped 0.6 kg goal, not "slower than the goal".
  const trend = { samples: 5, weeklyRateKg: -0.4, spanDays: 28 };
  assert.equal(trendAdjustment("lose_1", trend, 60).adjustment, 0);
  assert.equal(trendAdjustment("lose_1", trend).reason, "loss_below_target");
});

test("below BMI 18.5 a losing goal plans maintenance, no deficit", async () => {
  const d = db();
  profile(d, { sex: "female", age: 30, height: 160, activity: "sedentary", goal: "lose_0.5", sportHours: "0" });
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 46 });
  assert.equal((await daily(d)).nutrition.calorieBreakdown.weightLossDeficit, 0);
  assert.equal(weeklyGoalKg("lose_0.5", 46, 160), 0);
  assert.equal(weeklyGoalKg("lose_0.5", 48, 160), -0.48, "BMI 18.75: still losing, capped at 1 %");
  assert.equal(weeklyGoalKg("lose_0.5", 46), -0.46, "without the height only the 1 % cap applies");
  // No goal set: maintain, never a deficit nobody asked for.
  assert.equal(weeklyGoalKg(undefined, 80, 180), 0);
  assert.equal(weeklyGoalKg("", 80, 180), 0);
  // Still losing while the goal says lose: the trend is judged against maintaining.
  assert.equal(trendAdjustment("lose_0.5", { samples: 5, weeklyRateKg: -0.4, spanDays: 28 }, 46, 160).reason, "losing_while_maintaining");
  assert.equal(trendAdjustment("lose_0.5", { samples: 5, weeklyRateKg: 0.4, spanDays: 28 }, 46, 160).adjustment, 0, "gaining is not cut back below BMI 18.5");
});

test("on a training day the target never falls below resting metabolism plus the training", async () => {
  const d = db();
  profile(d, { sex: "female", age: 30, height: 160, activity: "sedentary", goal: "lose_0.5", sportHours: "0" });
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 55 });
  run(d, 550);
  const day = await daily(d), b = day.nutrition.calorieBreakdown;
  const rmr = Math.round(10 * 55 + 6.25 * 160 - 5 * 30 - 161);
  assert.equal(day.nutrition.calorieTarget, rmr + 550);
  assert.equal(b.floorTarget, rmr + 550);
  assert.equal(b.floorApplied, true);
  // The floor carries the whole run, so the Food screen says 100 %.
  assert.equal(b.trainingCoverage, 1);
  assert.match(day.nutrition.reason, new RegExp(`bezpečné minimum ${rmr + 550} kcal`));
  // Carbs at least 3 g/kg on a training day.
  assert.ok(day.nutrition.macros.carbs_g >= 3 * 55);
});

test("training counts in full when maintaining or gaining, 70 % when losing", async () => {
  const at = async (goal, activity = "light") => {
    const d = db();
    profile(d, { ...man, goal, activity });
    point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 80 });
    run(d, 500);
    return (await daily(d)).nutrition;
  };
  const tdee = Math.round(1780 * 1.3);
  const keep = await at("maintain");
  assert.equal(keep.calorieTarget, tdee + 500);
  assert.equal(keep.calorieBreakdown.trainingCoverage, 1);
  assert.equal((await at("gain_0.25")).calorieBreakdown.trainingCoverage, 1);
  const lose = await at("lose_0.5", "heavy");
  assert.equal(lose.calorieTarget, Math.round(1780 * 1.6) - 550 + 350);
  assert.equal(lose.calorieBreakdown.trainingCoverage, 0.7);
});

test("a 4 h ride day is not cut at 4000 kcal and its macros stay eatable", async () => {
  const d = db();
  profile(d, { ...man, goal: "maintain", activity: "active" });
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 90 });
  run(d, 3000, "Ride", 4);
  const n = (await daily(d)).nutrition, target = Math.round(1880 * 1.45) + 3000;
  assert.equal(n.calorieTarget, target);
  assert.ok(n.macros.fat_g * 9 >= target * 0.2 - 9, "fat at least 20 % of the energy");
  assert.ok(n.macros.carbs_g <= 12 * 90, "carbs at most 12 g/kg");
});

test("the food version keeps a deficit on a training day: its floor counts the training at 70 % too", async () => {
  const d = db();
  profile(d, man);
  point(d, "manual", "weight", "w", { sample: "2098-12-30T07:00:00Z", value: 88 });
  point(d, "intervals", "activity", "run", { start: "2099-01-05T07:00:00", payload: { type: "Run", name: "Lehký běh", calories: 600, moving_time: 3600 } });
  const env = { DB: d, USER_ID: 7, CONNECTED_PROVIDERS: ["google", "intervals"], RECIPES_ENABLED: "true" };
  const b = (await (await legacy.fetch(new Request("https://internal/analysis/daily?date=2099-01-05"), env, ctx)).json()).nutrition.calorieBreakdown;
  // Lean mass 67.5 kg (88 kg, 180 cm, 30 years): floor 2025, plus 70 % of 600.
  assert.equal(b.floorTarget, 2025 + 420);
  assert.equal(b.weightLossDeficit, 550);
});
