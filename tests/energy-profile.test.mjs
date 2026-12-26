import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import { energyBaseline, normalizeProfile, restingMetabolicRate, OWNER_CALIBRATION, sleepSettings } from "../src/energy-profile.js";
import legacy from "../src/index.js";
import { serverSource } from "./helpers/server-source.mjs";

const woman = { sex: "female", age: 30, height: 165, activity: "sedentary", goal: "lose_0.5" };

test("resting metabolism follows Mifflin-St Jeor", () => {
  assert.equal(restingMetabolicRate({ sex: "male", age: 30, height: 180 }, 80), 1780);
  assert.equal(restingMetabolicRate({ sex: "female", age: 30, height: 165 }, 60), 1320.25);
});

test("the baseline comes from sex, age, height, weight and everyday activity", () => {
  const b = energyBaseline(woman, 60);
  assert.equal(b.ready, true);
  assert.equal(b.source, "profile");
  assert.equal(b.bmr, 1320);
  assert.equal(b.baselineRestTDEE, Math.round(1320.25 * 1.2));
  assert.equal(b.deficit, 550);
  assert.equal(b.sportDaily, 0);
  // Never below resting metabolism.
  assert.equal(b.floor, 1320);
  const active = energyBaseline({ ...woman, activity: "heavy", goal: "maintain" }, 60);
  assert.equal(active.baselineRestTDEE, Math.round(1320.25 * 1.6));
  assert.equal(active.deficit, 0);
  assert.equal(energyBaseline({ ...woman, goal: "lose_0.25" }, 60).deficit, 275);
  // Losing goes at most 1 % of the weight a week: 0.6 kg at 60 kg.
  assert.equal(energyBaseline({ ...woman, goal: "lose_0.5" }, 60).deficit, 550);
  assert.equal(energyBaseline({ ...woman, goal: "lose_0.75" }, 60).deficit, 660);
  assert.equal(energyBaseline({ ...woman, goal: "lose_1" }, 60).deficit, 660);
  assert.equal(energyBaseline({ ...woman, goal: "lose_0.75" }, 80).deficit, 825);
  assert.equal(energyBaseline({ ...woman, goal: "lose_1" }, 100).deficit, 1100);
});

test("weight is required for a calorie target, for everyone", () => {
  assert.deepEqual(energyBaseline(woman, null).missing, ["weight"]);
  assert.equal(energyBaseline(woman, null).ready, false);
  assert.equal(energyBaseline(woman, null, { isOwner: true }).ready, false);
});

test("an incomplete profile lists what is missing; the owner keeps the calibration", () => {
  const b = energyBaseline({ sex: "male" }, 85);
  assert.equal(b.ready, false);
  assert.deepEqual(b.missing, ["age", "height", "goal"]);
  const owner = energyBaseline({}, 85, { isOwner: true });
  assert.equal(owner.ready, true);
  assert.equal(owner.source, "owner-calibration");
  assert.equal(owner.baselineRestTDEE, OWNER_CALIBRATION.baselineRestTDEE);
  assert.equal(owner.deficit, 550);
  assert.equal(energyBaseline({ goal: "maintain" }, 85, { isOwner: true }).deficit, 0);
});

test("without a connected source, weekly sport is part of the estimate", () => {
  assert.deepEqual(energyBaseline(woman, 60, { activityTracked: false }).missing, []);
  assert.equal(energyBaseline(woman, 60, { activityTracked: false }).sportDaily, 0);
  const b = energyBaseline({ ...woman, sportHours: "3-6" }, 60, { activityTracked: false });
  assert.equal(b.sportDaily, Math.round(4.5 * 60 * 6 / 7));
  // With a connected source, tracked activities count instead.
  assert.equal(energyBaseline({ ...woman, sportHours: "3-6" }, 60).sportDaily, 0);
});

test("sleep settings: a goal of 6–10 h and alarm clock times", () => {
  const p = normalizeProfile({ sleepGoal: "450", wakeTime: "6:30", wakeTimeWeekend: "25:00" });
  assert.equal(p.sleepGoal, 450);
  assert.equal(p.wakeTime, "06:30");
  assert.equal(p.wakeTimeWeekend, "", "an impossible time is dropped");
  assert.equal(normalizeProfile({ sleepGoal: 200 }).sleepGoal, null);
  assert.deepEqual(sleepSettings(p), { goal: 450, goals: { workday: null, weekend: null }, wake: { workday: 390, weekend: null, workdayDays: [1, 2, 3, 4, 5], weekendDays: [0, 6], extra: [] }, usual: { workday: null, weekend: null }, tonight: null });
  // Own days: a free Friday, repeated and impossible days dropped.
  const days = normalizeProfile({ wakeDays: [4, 1, 2, 3, 3, 9, "x"], wakeDaysWeekend: [6, 0] });
  assert.deepEqual([days.wakeDays, days.wakeDaysWeekend], [[1, 2, 3, 4], [0, 6]]);
  assert.deepEqual(normalizeProfile({ wakeDays: [] }).wakeDays, [], "no day is kept as none");
  assert.deepEqual(sleepSettings(days).wake.workdayDays, [1, 2, 3, 4]);
  assert.deepEqual(sleepSettings({ wakeUsual: { workday: "06:00" } }).usual, { workday: 360, weekend: null }, "the kept usual wake time");
});

test("sleep settings: tonight's own length and wake time", () => {
  const p = normalizeProfile({ sleepTonight: { date: "2026-10-15", minutes: 452, wake: "6:45" } });
  assert.deepEqual(p.sleepTonight, { date: "2026-10-15", minutes: 450, wake: "06:45" });
  assert.equal(normalizeProfile({ sleepTonight: { date: "x", minutes: 450 } }).sleepTonight, null);
  assert.equal(normalizeProfile({ sleepTonight: { date: "2026-10-15", minutes: 100, wake: "" } }).sleepTonight, null);
  assert.deepEqual(sleepSettings(p).tonight, { date: "2026-10-15", minutes: 450, wake: 405 });
});

test("the profile endpoint keeps only known values", () => {
  assert.deepEqual(normalizeProfile({ displayName: "  Petr   Bouma ", sex: "x", age: 12, height: 180, activity: "couch", sportHours: "3-6", goal: "lose_0.5", targetWeight: "72.5", extra: 1 }),
    { displayName: "Petr Bouma", sex: "", birthDate: "", age: null, height: 180, hrmax: null, rhr: null, activity: "", sportHours: "3-6", goal: "lose_0.5", targetWeight: 72.5,
      sleepGoal: null, fitnessNorm: "", wakeTime: "", wakeTimeWeekend: "", wakeDays: [1, 2, 3, 4, 5], wakeDaysWeekend: [0, 6], wakeGoal: null, wakeGoalWeekend: null, wakeAlarms: [], sleepTonight: null, meals: [], recipeMeals: null, cookDays: null, cookMoves: {}, cookOften: "", household: null, foodRegion: "", kcalGoal: null, waterMode: "", waterGoal: null, waterStart: null, waterFrom: "", deficitSkipWeek: "", otherSports: [],
      dietEating: "everything", dietStyle: "balanced", proteinPerKg: null, netCarbLimit: null, customSet: "fat", customCarbs: null, customFatPerKg: null, nutrientTargets: {}, dietAvoid: [],
      mainSport: "general", sportGoal: "", eventName: "", eventDate: "", weeklyHours: null });
});

async function dailyFor({ profile, weight, isOwner = false, providers = ["google", "intervals"] }) {
  const db = createD1();
  db.sqlite.exec(`CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY, user_id INTEGER, source_family TEXT, data_type TEXT, external_id TEXT, start_time TEXT, end_time TEXT, sample_time TEXT, value_numeric REAL, payload_json TEXT, record_role TEXT);
    CREATE TABLE food_logs (id INTEGER PRIMARY KEY, user_id INTEGER, consumed_date TEXT, consumed_at TEXT, kcal REAL, protein_g REAL, carbs_g REAL, fat_g REAL, status TEXT);
    CREATE TABLE dashboard_profile (user_id INTEGER NOT NULL, id INTEGER NOT NULL, profile_json TEXT NOT NULL, PRIMARY KEY (user_id, id));`);
  if (weight) db.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, sample_time, value_numeric, payload_json) VALUES (7, 'manual', 'weight', 'w1', '2026-09-01T07:00:00Z', ?, '{}')").run(weight);
  if (profile) db.sqlite.prepare("INSERT INTO dashboard_profile VALUES (7, 1, ?)").run(JSON.stringify(profile));
  if(providers.length)db.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,start_time,payload_json) VALUES(7,'intervals','activity',?,'{}')").run(new Date().toISOString());
  const env = { DB: db, USER_ID: 7, USER_IS_OWNER: isOwner, CONNECTED_PROVIDERS: providers };
  const response = await legacy.fetch(new Request("https://internal/analysis/daily?date=2099-01-05"), env, { waitUntil() {} });
  return response.json();
}

test("the daily analysis uses the personal baseline on a rest day", async () => {
  const daily = await dailyFor({ profile: { sex: "male", age: 30, height: 180, activity: "active", goal: "lose_0.5" }, weight: 80 });
  const rest = Math.round(1780 * 1.45);
  assert.equal(daily.nutrition.calorieBreakdown.baselineRestTDEE, rest);
  assert.equal(daily.nutrition.calorieTarget, rest - 550);
  assert.equal(daily.nutrition.macros.protein_g, 160);
  assert.deepEqual(daily.nutrition.missing, []);
  // A deficit never takes the target below resting metabolism. Without
  // training the lean-mass floor (30 kcal/kg, deficit-guard.js) does not apply:
  // it would sit near maintenance and cancel the deficit.
  const sedentary = await dailyFor({ profile: { sex: "male", age: 30, height: 180, activity: "sedentary", goal: "lose_0.5" }, weight: 80 });
  assert.equal(sedentary.nutrition.calorieTarget, 1780);
});

test("the losing guards hold without the recipes too: a race in a week plans no deficit (audit F5)", async () => {
  const daily = await dailyFor({ profile: { sex: "male", age: 30, height: 180, activity: "active", goal: "lose_0.5", eventDate: "2099-01-12" }, weight: 80 });
  assert.equal(daily.nutrition.calorieTarget, Math.round(1780 * 1.45));
});

test("without weight the daily analysis has no target and says why", async () => {
  const daily = await dailyFor({ profile: { sex: "male", age: 30, height: 180, activity: "light", goal: "maintain" } });
  assert.equal(daily.status, "ok");
  assert.equal(daily.nutrition.calorieTarget, null);
  assert.equal(daily.nutrition.macros, null);
  assert.deepEqual(daily.nutrition.missing, ["weight"]);
  assert.match(daily.nutrition.reason, /váha/);
});

test("the owner without a complete profile keeps the calibrated 2000 kcal rest day", async () => {
  const daily = await dailyFor({ weight: 85, isOwner: true });
  assert.equal(daily.nutrition.calorieTarget, 2000);
  assert.equal(daily.nutrition.energySource, "owner-calibration");
});

test("without Google Health a manual weight is stored here and feeds the target", async () => {
  const db = createD1();
  db.sqlite.exec(`CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY, user_id INTEGER, source_family TEXT, data_type TEXT, external_id TEXT, start_time TEXT, end_time TEXT, sample_time TEXT, value_numeric REAL, value_unit TEXT, payload_json TEXT, record_role TEXT, updated_at TEXT, UNIQUE (user_id, source_family, data_type, external_id));
    CREATE TABLE food_logs (id INTEGER PRIMARY KEY, user_id INTEGER, consumed_date TEXT, consumed_at TEXT, kcal REAL, protein_g REAL, carbs_g REAL, fat_g REAL, status TEXT);
    CREATE TABLE dashboard_profile (user_id INTEGER NOT NULL, id INTEGER NOT NULL, profile_json TEXT NOT NULL, PRIMARY KEY (user_id, id));`);
  db.sqlite.prepare("INSERT INTO dashboard_profile VALUES (7, 1, ?)").run(JSON.stringify({ sex: "female", age: 30, height: 165, activity: "light", sportHours: "3-6", goal: "lose_0.25" }));
  const env = { DB: db, USER_ID: 7, CONNECTED_PROVIDERS: [] };
  const saved = await legacy.fetch(new Request("https://internal/app/api/weight", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kg: 60 }) }), env, { waitUntil() {} });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).google, null);
  const daily = await (await legacy.fetch(new Request("https://internal/analysis/daily?date=2099-01-05"), env, { waitUntil() {} })).json();
  // Rest baseline × light activity, plus 4.5 h of sport a week, minus 0.25 kg a week.
  const rest = Math.round(1320.25 * 1.3), sport = Math.round(4.5 * 60 * 6 / 7);
  assert.equal(daily.nutrition.calorieTarget, rest + sport - 275);
});

test("the server works without connections", () => {
  const entry = serverSource();
  assert.doesNotMatch(entry, /status:"onboarding"/);
  assert.match(entry, /source:"aurin",connected:false/);
});

test("the daily analysis splits the target by the athlete's diet", async () => {
  const daily = await dailyFor({ profile: { sex: "male", age: 30, height: 180, activity: "active", goal: "lose_0.5", dietStyle: "keto", dietEating: "vegan" }, weight: 80 });
  const m = daily.nutrition.macros;
  assert.equal(m.carbs_g, 30);
  assert.equal(m.fill, "fat");
  assert.equal(daily.nutrition.protein, m.protein_g);
  assert.equal(m.protein_g, Math.round(80 * 2.2));
  assert.ok(Math.abs(m.protein_g * 4 + m.carbs_g * 4 + m.fat_g * 9 - daily.nutrition.calorieTarget) <= 9);
  assert.deepEqual([daily.nutrition.diet.style, daily.nutrition.diet.eating, daily.nutrition.diet.carbsLimitG, daily.nutrition.diet.netCarbs], ["keto", "vegan", 30, false]);
});

test("the app's setup (no everyday activity yet) still gets a calorie goal, as lightly active", () => {
  const profile = { sex: "male", age: 35, height: 180, goal: "maintain" };
  const b = energyBaseline(profile, 75);
  assert.equal(b.ready, true);
  assert.deepEqual(b.missing, []);
  assert.equal(b.baselineRestTDEE, energyBaseline({ ...profile, activity: "light" }, 75).baselineRestTDEE);
});

test("other sports: kept as given, at most five, and kept from the saved profile when an older app sends none", async () => {
  const { keptOtherSports } = await import("../src/energy-profile.js");
  assert.deepEqual(normalizeProfile({ otherSports: ["Soccer", "Soccer", "Boxing", "x", "<b>", 3] }).otherSports, ["Soccer", "Boxing"]);
  assert.equal(normalizeProfile({ otherSports: ["Soccer", "Boxing", "Tennis", "Hockey", "Squash", "Rugby"] }).otherSports.length, 5);
  assert.deepEqual(normalizeProfile({}).otherSports, []);
  assert.deepEqual(keptOtherSports({ sex: "male" }, { otherSports: ["Hockey"] }), ["Hockey"]);
  assert.deepEqual(keptOtherSports({ otherSports: [] }, { otherSports: ["Hockey"] }), []);
});

test("each alarm has its own sleep goal and alarms for other days keep their days", async () => {
  const { sleepGoalOn } = await import("../src/energy-profile.js");
  const p = normalizeProfile({ wakeTime: "06:00", wakeDays: [1, 2, 3, 4], wakeGoal: 420, wakeTimeWeekend: "08:30", wakeGoalWeekend: null,
    wakeAlarms: [{ time: "07:00", days: [5], goal: 450 }, { time: "05:00", days: [5, 3], goal: 900 }, { time: "x", days: [2] }] });
  assert.equal(p.wakeGoal, 420);
  assert.equal(p.wakeGoalWeekend, null);
  // Friday belongs to the first alarm; the second keeps Wednesday and drops the 15 h goal.
  assert.deepEqual(p.wakeAlarms, [{ time: "07:00", days: [5], goal: 450 }, { time: "05:00", days: [3], goal: null }]);
  const set = sleepSettings({ ...p, sleepGoal: 480 });
  assert.equal(sleepGoalOn(set, "2026-12-07"), 420); // Monday: work day alarm
  assert.equal(sleepGoalOn(set, "2026-12-11"), 450); // Friday: alarm for other days
  assert.equal(sleepGoalOn(set, "2026-12-09"), 480); // Wednesday: other alarm without a goal, the profile's
  assert.equal(sleepGoalOn(set, "2026-12-13"), 480); // Sunday: weekend alarm, Auto falls back to the profile's goal
  assert.equal(sleepGoalOn(sleepSettings({}), "2026-12-13"), null);
});

test("age counts from 16, and under 18 a losing goal plans no deficit", () => {
  assert.equal(normalizeProfile({ age: 16 }).age, 16);
  assert.equal(normalizeProfile({ age: 15 }).age ?? null, null);
  const teen = energyBaseline({ ...woman, age: 16 }, 60);
  assert.equal(teen.ready, true);
  assert.equal(teen.young, true);
  assert.equal(teen.deficit, 0);
  assert.equal(energyBaseline({ ...woman, age: 16, goal: "gain_0.25" }, 60).deficit < 0, true);
  assert.equal(energyBaseline(woman, 60).deficit > 0, true);
});

// Audit F21: a water Build-up start under 1,000 ml is stored as the 1,000 it runs from, not silently raised later.
test('a water Build-up start is saved within the range it runs in', () => {
  assert.equal(normalizeProfile({ waterStart: 600 }).waterStart, 1000);
  assert.equal(normalizeProfile({ waterStart: 1500 }).waterStart, 1500);
  assert.equal(normalizeProfile({ waterStart: 200 }).waterStart, null);
});

test("an age without a birth date is kept as a year of birth and grows with the years", async () => {
  const { withBirthYear, withCurrentAge, effectiveProfile } = await import("../src/energy-profile.js");
  const at = year => new Date(year + "-06-01T12:00:00Z");
  const saved = withBirthYear(normalizeProfile({ age: 38 }), {}, at(2026));
  assert.equal(saved.birthYear, 1988);
  assert.equal(withCurrentAge(saved, at(2028)).age, 40);
  // An app that posts back the age it was shown, old or current, keeps the year; a changed age replaces it.
  for (const age of [38, 40]) assert.deepEqual([withBirthYear(normalizeProfile({ age }), saved, at(2028))].map(p => [p.birthYear, p.age]), [[1988, 40]]);
  assert.equal(withBirthYear(normalizeProfile({ age: 35 }), saved, at(2028)).birthYear, 1993);
  // A birth date wins, and an age taken away takes the year with it.
  assert.equal(withBirthYear(normalizeProfile({ birthDate: "1990-03-02", age: 38 }), saved, at(2028)).birthYear, undefined);
  const none = withBirthYear(normalizeProfile({ birthYear: 1988 }), saved, at(2028));
  assert.deepEqual([none.birthYear, none.age], [undefined, null]);
  assert.equal(normalizeProfile(saved).birthYear, 1988, "a saved profile cleaned again keeps it");
  const year = new Date().getUTCFullYear();
  assert.equal(effectiveProfile({ age: 30, birthYear: year - 33 }, {}).age, 33);
});
