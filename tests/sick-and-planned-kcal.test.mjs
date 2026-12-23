// Calories while ill, and what a planned ride or run burns (points 6 and 7 of the simulated
// athletes, approved by Petr 2026-12-23).
import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import legacy from "../src/index.js";
import { applyEnergyBudget } from "../src/energy-budget.js";
import { planNote } from "../src/deficit-guard.js";
import { chosenThresholds } from "../src/intervals-athlete.js";
import { plannedKcalPerHour } from "../src/workout-kcal.js";

const date = "2099-01-05", man = { sex: "male", age: 30, height: 180, activity: "light", goal: "lose_0.5", sportHours: "0" };
async function day({ state = null, goal = "lose_0.5", planned = [], done = [], own = null, env = {}, on = date } = {}) {
  const d = createD1();
  d.sqlite.exec(`CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY, user_id INTEGER, source_family TEXT, data_type TEXT, external_id TEXT, start_time TEXT, end_time TEXT, sample_time TEXT, value_numeric REAL, value_unit TEXT, payload_json TEXT, record_role TEXT);
    CREATE TABLE food_logs (id INTEGER PRIMARY KEY, user_id INTEGER, consumed_date TEXT, consumed_at TEXT, kcal REAL, protein_g REAL, carbs_g REAL, fat_g REAL, status TEXT);
    CREATE TABLE dashboard_profile (user_id INTEGER NOT NULL, id INTEGER NOT NULL, profile_json TEXT NOT NULL, PRIMARY KEY (user_id, id));
    CREATE TABLE athlete_state (user_id INTEGER PRIMARY KEY, state_json TEXT NOT NULL);
    CREATE TABLE training_profile (user_id INTEGER PRIMARY KEY, profile_json TEXT NOT NULL, updated_at TEXT);`);
  const put = (family, type, id, start, sample, value, payload) => d.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, start_time, sample_time, value_numeric, payload_json) VALUES (7,?,?,?,?,?,?,?)").run(family, type, id, start, sample, value, JSON.stringify(payload));
  d.sqlite.prepare("INSERT INTO dashboard_profile VALUES (7,1,?)").run(JSON.stringify({ ...man, goal }));
  put("manual", "weight", "w", null, "2098-12-30T07:00:00Z", 80, {});
  planned.forEach((p, i) => put("intervals", "planned-workout", "p" + i, on + "T08:00:00", null, null, { start_date_local: on + "T08:00:00", ...p }));
  done.forEach((p, i) => put("intervals", "activity", "a" + i, on + "T07:00:00", null, null, p));
  if (state) d.sqlite.prepare("INSERT INTO athlete_state VALUES (7,?)").run(JSON.stringify(state));
  if (own) d.sqlite.prepare("INSERT INTO training_profile (user_id, profile_json) VALUES (7,?)").run(JSON.stringify(own));
  d.userId = 7;
  return (await legacy.fetch(new Request("https://internal/analysis/daily?date=" + on), { DB: d, USER_ID: 7, CONNECTED_PROVIDERS: ["google", "intervals"], ...env }, { waitUntil() {} })).json();
}
const ride = { type: "Ride", name: "Threshold 3×12", moving_time: 3600, icu_training_load: 64 }, sick = { status: "sick", changedAt: "2099-01-04T08:00:00Z" };

test("ill: maintenance whatever the goal, without the planned training but with the training done", async () => {
  const rest = (await day({ goal: "maintain" })).nutrition, ill = (await day({ state: sick, planned: [ride] })).nutrition;
  assert.equal(ill.calorieTarget, rest.calorieTarget);
  assert.equal(ill.calorieBreakdown.deficitStop, "sick");
  assert.equal(ill.calorieBreakdown.weightLossDeficit, 0);
  assert.equal((await day({ state: sick, goal: "gain_0.5" })).nutrition.calorieTarget, rest.calorieTarget, "no surplus either");
  const walked = { type: "Walk", name: "Walk", calories: 200, moving_time: 2400 };
  assert.ok((await day({ state: sick, done: [walked] })).nutrition.calorieTarget > rest.calorieTarget);
});

test("the goal is back with Active, after the last day of the illness, and before it began", async () => {
  const losing = (await day()).nutrition.calorieTarget;
  assert.equal((await day({ state: { status: "active" } })).nutrition.calorieTarget, losing);
  assert.equal((await day({ state: { ...sick, statusUntil: date } })).nutrition.calorieTarget, losing);
  assert.equal((await day({ state: { ...sick, changedAt: "2099-01-07T08:00:00Z" } })).nutrition.calorieTarget, losing);
  assert.equal((await day({ state: { ...sick, status: "injured" } })).nutrition.calorieTarget, losing, "an injury is a decision of its own");
});

test("an own goal under maintenance waits too, one above stays; the Food screen says why", () => {
  const made = own => applyEnergyBudget({ nutrition: { calorieTarget: 2500, calorieBreakdown: { deficitStop: "sick" } } }, { kcalGoal: own }, {}).nutrition.calorieTarget;
  assert.equal(made(1900), 2500);
  assert.equal(made(2900), 2900);
  assert.match(planNote("sick", false, (cs, en) => en), /No calorie deficit while you're sick/);
});

test("a planned ride burns its planned power at the FTP the athlete set", async () => {
  const kcal = async more => (await day({ planned: [ride], ...more })).nutrition.calorieBreakdown.workouts.find(w => w.kind === "planned").kcal;
  assert.equal(await kcal({ own: { ftp: 250 } }), Math.round(.8 * 250 * 3.6), "64 TSS in an hour is IF 0.8");
  assert.equal(await kcal(), Math.round(6.8 * 80), "without an FTP the body weight");
  assert.equal(plannedKcalPerHour({ type: "Ride", name: "Endurance" }, null, 80, { ftp: 200 }), Math.round(.65 * 200 * 3.6));
  // Without a planned intensity the athlete's own rides know better.
  assert.equal(plannedKcalPerHour({ type: "Ride", name: "Endurance" }, { ride: { easy: { kcalPerHour: 510 } } }, 80, { ftp: 200 }), 510);
});

test("a planned run burns a kcal per kg and km, by its distance or its pace", () => {
  assert.equal(plannedKcalPerHour({ type: "Run", name: "Easy", durationHours: 1, distanceKm: 10 }, null, 70, {}), 700);
  assert.equal(plannedKcalPerHour({ type: "Run", name: "Easy run" }, null, 70, { runPace: 300 }), Math.round(70 * 12 * .78));
  assert.equal(plannedKcalPerHour({ type: "Run", name: "Easy run" }, null, 70, {}), Math.round(7 * 70), "no pace: the body weight");
  assert.equal(plannedKcalPerHour({ type: "WeightTraining", name: "Legs" }, null, 80, { ftp: 250, runPace: 300 }), 280);
});

test("only the athlete's own value or the Intervals.icu settings count, never the last ride's FTP", async () => {
  const d = createD1(); d.userId = 7;
  d.sqlite.exec("CREATE TABLE training_profile (user_id INTEGER PRIMARY KEY, profile_json TEXT NOT NULL, updated_at TEXT)");
  const settings = [{ types: ["Ride"], ftp: 260 }, { types: ["Run"], threshold_pace: 4 }], store = { match: async () => new Response(JSON.stringify(settings)) };
  assert.deepEqual(await chosenThresholds({ DB: d, USER_ID: 7, INTERVALS_API_KEY: "x" }, { store }), { ftp: 260, runPace: 250 });
  assert.deepEqual(await chosenThresholds({ DB: d, USER_ID: 7 }, { store }), { ftp: null, runPace: null });
});
