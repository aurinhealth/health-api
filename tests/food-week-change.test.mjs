// The week's change of a day's target (Food → Week) on Food, Today and in the coach's numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { grantAiConsent } from "./helpers/consent.mjs";
import { ensureTenancy, signInEmailUser } from "../src/tenancy.js";
import { userSessionCookie } from "../src/dashboard-auth.js";
import { weekChanges, withWeekChange, withWeekChanges } from "../src/food-week-change.js";
import { buildFood } from "../src/app-food.js";
import { buildFoodWeek } from "../src/app-food-week.js";
import { nutritionDayOf } from "../src/nutrition-days.js";
import { nutritionContext } from "../src/coach-assistant.js";
import { localToday } from "../src/user-time.js";
import worker from "../src/entrypoint.js";

const today = localToday(), shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const day = (nutrition = {}, breakdown = {}) => ({ nutrition: { calorieTarget: 2100, macros: { protein_g: 150, carbs_g: 240, fat_g: 60 },
  calorieBreakdown: { minTarget: 1600, restIntakeTarget: 2100, baselineRestTDEE: 2300, ...breakdown }, ...nutrition } });
const changed = (kcal, daily, date = today) => withWeekChanges(`${date}:${kcal}`, () => withWeekChange(daily, date));
const food = daily => buildFood({ date: today, daily });

test("Only dates with a whole number within the limit are read from the header", () => {
  assert.deepEqual(weekChanges("2026-12-22:180, 2026-12-23:-60"), { "2026-12-22": 180, "2026-12-23": -60 });
  assert.deepEqual(weekChanges("2026-12-22:500,2026-12-23:abc,x,2026-12-24:0,2026-12-25:1.5,__proto__:20"), {});
  assert.deepEqual(weekChanges(null), {});
});

test("What the week adds is in the target, its carbs and the meals, and the parts still add up", () => {
  const own = day(), before = JSON.stringify(own), base = food(own), built = food(changed(180, own));
  assert.equal(built.target, 2280);
  assert.equal(built.macros.protein.target, 150);
  assert.equal(built.macros.carbs.target, 285);
  assert.ok(built.meals[0].target.kcal > base.meals[0].target.kcal);
  assert.equal(built.targetParts.base + built.targetParts.workouts + built.targetParts.planned + built.weekChange.kcal, built.target);
  assert.deepEqual([built.everyday, built.trainingBonus, built.targetParts], [base.everyday, base.trainingBonus, base.targetParts]);
  assert.equal(JSON.stringify(own), before, "the day it came from, maybe a cached one, stays as it was");
});

test("It never reads as training", () => {
  const ride = day({ calorieTarget: 2400 }, { activityAdjustment: 1000, trainingCoverage: 0.7, workouts: [{ kind: "done", type: "Ride", kcal: 1000 }] });
  assert.equal(food(changed(180, ride)).trainingBonus, food(ride).trainingBonus);
  assert.equal(food(changed(180, ride)).target, 2580);
});

test("A cut gives way to a workout, the minimum, what is eaten and an own goal", () => {
  const target = (kcal, daily) => changed(kcal, daily).nutrition.calorieTarget;
  assert.equal(target(-210, day()), 1890);
  assert.equal(target(-210, day({}, { minTarget: 2000 })), 2000);
  assert.equal(target(-210, day({}, { floorTarget: 2095 })), 2100);
  assert.equal(target(-210, day({}, { minTarget: null })), 2100);
  assert.equal(target(-210, day({ foodLog: { totals: { kcal: 2050 } } })), 2050);
  assert.equal(target(-210, day({ foodLog: { totals: { kcal: 2500 } } })), 2100);
  assert.equal(target(-210, day({ calorieTarget: 1800 }, { minTarget: 1200 })), 1620, "at most a tenth");
  assert.equal(target(-210, day({}, { workouts: [{ kind: "planned", kcal: 300 }] })), 2100);
  assert.equal(target(-210, day({ ownTarget: true })), 2100);
  assert.equal(target(180, day({ ownTarget: true })), 2280);
});

test("A day gone by, another day and a day without a target keep their own", () => {
  assert.equal(changed(180, day(), shift(today, -1)).nutrition.calorieTarget, 2100);
  assert.equal(changed(180, day(), shift(today, 1)).nutrition.calorieTarget, 2280);
  assert.equal(withWeekChanges(shift(today, 1) + ":180", () => withWeekChange(day(), today)).nutrition.calorieTarget, 2100);
  assert.equal(withWeekChange(day(), today).nutrition.calorieTarget, 2100);
  assert.equal(changed(180, day({ calorieTarget: null })).nutrition.calorieTarget, null);
  const once = changed(180, day());
  assert.equal(changed(180, once), once, "never twice");
});

test("The history keeps the day's own target; the coach knows why today's differs", () => {
  const daily = changed(180, day()), row = nutritionDayOf(food(daily));
  assert.deepEqual([row.target, row.proteinTarget, row.carbsTarget, row.fatTarget], [2100, 150, 240, 60]);
  assert.equal(daily.nutrition.autoCalorieTarget, 2100);
  const said = nutritionContext(daily.nutrition);
  assert.equal(said.calorieTarget, 2280);
  assert.match(said.weekBalance, /^\+180 kcal/);
  assert.equal(nutritionContext(day().nutrition).weekBalance, undefined);
});

test("A week with a part that could not be read says so", () => {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-10-0${i + 1}`, target: 2100, everyday: 2100, kcal: 2000, logged: true }));
  assert.equal(buildFoodWeek({ today: "2026-10-03", days }).incomplete, undefined);
  assert.equal(buildFoodWeek({ today: "2026-10-03", days: days.map((d, i) => i ? d : { ...d, degraded: true }) }).incomplete, true);
});

test("Food, Today and the day show the same target; Food → Week keeps the day's own", async () => {
  globalThis.fetch = async () => new Response("{}", { status: 503 });
  const env = { DB: createD1(), OWNER_EMAIL: "owner@example.com", SESSION_SECRET: "s".repeat(40), CONNECTION_KEY: "k".repeat(40) };
  await ensureTenancy(env.DB, env);
  env.DB.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  const user = await signInEmailUser(env.DB, env, "owner@example.com");
  grantAiConsent(env.DB, user.id);
  const run = (sql, ...values) => env.DB.sqlite.prepare(sql).run(...values);
  run("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,value_numeric,value_unit,payload_json) VALUES(?,?,?,?,?,?,?,?)",
    user.id, "manual", "weight", "w1", today + "T00:00:00", 72, "kg", "{}");
  run("INSERT INTO dashboard_profile VALUES(?,1,?)", user.id, JSON.stringify({ age: 34, sex: "male", height: 180, weight: 72, goal: "maintain", activity: "moderate", sportHours: 5 }));
  const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(";")[0], waiting = [];
  const get = async (path, change) => {
    const response = await worker.fetch(new Request("https://staging.example" + path, { headers: { Cookie: cookie, "X-App-Build": "9999", ...(change ? { "X-Food-Week": `${today}:${change}` } : {}) } }), env, { waitUntil: p => waiting.push(p) });
    assert.equal(response.status, 200, path);
    return response.json();
  };
  const own = (await get("/app/api/food-today?date=" + today)).target;
  assert.ok(own > 1500);
  for (const change of [180, -100]) {
    assert.equal((await get("/app/api/food-today?date=" + today, change)).target, own + change);
    const { nutrition } = await get("/app/api/today", change);
    assert.deepEqual([nutrition.target, nutrition.autoTarget, nutrition.weekChange.kcal], [own + change, own, change]);
    assert.equal((await get("/app/api/daily?date=" + today, change)).nutrition.calorieTarget, own + change);
    assert.equal((await get("/app/api/food/week?date=" + today, change)).days.find(d => d.date === today).target, own);
  }
  assert.equal((await get("/app/api/food-today?date=" + today)).target, own, "nothing is kept between requests");
  await Promise.allSettled(waiting);
  const last = async change => (await get("/app/api/food/history?days=30", change)).list.at(-1);
  const shown = await get("/app/api/food-today?date=" + today, 180), kept = await last(), now = await last(180);
  assert.deepEqual([kept.target, now.target, now.carbsTarget], [own, own + 180, shown.macros.carbs.target]);
  const fibre = async change => (await get("/app/api/food/nutrients?date=" + today, change)).items.find(i => i.key === "fiber").target;
  assert.ok(await fibre(210) > await fibre(-210));
  await Promise.allSettled(waiting);
  assert.equal(env.DB.sqlite.prepare("SELECT target_kcal FROM nutrition_days WHERE date=?").get(today).target_kcal, own);
});
