// GET /app/api/food/week through the whole Worker: which days the week may take food off.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { grantAiConsent } from "./helpers/consent.mjs";
import { ensureTenancy, signInEmailUser } from "../src/tenancy.js";
import { userSessionCookie } from "../src/dashboard-auth.js";
import worker from "../src/entrypoint.js";

const iso = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
// Next week from Monday: every day is ahead, whatever day the test runs on.
const today = new Date().toISOString().slice(0, 10);
const monday = iso(today, 14 - (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7);

async function account() {
  // Recipes off, as for everyone but the testers.
  const env = { DB: createD1(), OWNER_EMAIL: "owner@example.com", SESSION_SECRET: "s".repeat(40), CONNECTION_KEY: "k".repeat(40) };
  await ensureTenancy(env.DB, env);
  env.DB.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  const user = await signInEmailUser(env.DB, env, "owner@example.com");
  grantAiConsent(env.DB, user.id);
  const run = (sql, ...values) => env.DB.sqlite.prepare(sql).run(...values);
  run("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,value_numeric,value_unit,payload_json) VALUES(?,?,?,?,?,?,?,?)",
    user.id, "manual", "weight", "w1", today + "T00:00:00", 72, "kg", "{}");
  run("INSERT INTO dashboard_profile VALUES(?,1,?)", user.id, JSON.stringify({ age: 34, sex: "male", height: 180, weight: 72, goal: "maintain", activity: "moderate", sportHours: 5 }));
  run("INSERT INTO athlete_state VALUES(?,?)", user.id, JSON.stringify({ status: "active", memories: [] }));
  const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(";")[0];
  const week = async () => {
    const response = await worker.fetch(new Request("https://staging.example/app/api/food/week?date=" + monday, { headers: { Cookie: cookie, "X-App-Build": "9999" } }), env, { waitUntil() {} });
    assert.equal(response.status, 200);
    return response.json();
  };
  return { env, user, run, week };
}
globalThis.fetch = async () => new Response("{}", { status: 503 });
// One account for the file: the Worker sets a database up once.
const { env, user, run, week } = await account();
const cut = week => week.days.map(d => d.minimum != null);

test("A hard session and the days next to it have no minimum, also without the recipes", async () => {
  assert.deepEqual(cut(await week()), Array(7).fill(true), "a week without training");
  const thursday = iso(monday, 3);
  run("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,?,?,?,?,?,?)", user.id, "intervals", "planned-workout", "planned:1",
    thursday + "T09:00:00", thursday + "T10:15:00", JSON.stringify({ name: "VO2max 5x4", type: "Ride", category: "WORKOUT", start_date_local: thursday + "T09:00:00", moving_time: 4500, icu_training_load: 110 }));
  const after = await week();
  assert.deepEqual(cut(after), [true, true, false, false, false, true, true]);
  // What app 1.1 reads is still there.
  for (const day of after.days) for (const key of ["date", "target", "eaten", "ahead"]) assert.ok(key in day, key);
});

test("What could not be read is no permission to take food off", async () => {
  run("DELETE FROM health_datapoints WHERE data_type='planned-workout'");
  assert.deepEqual(cut(await week()), Array(7).fill(true));
  const prepare = env.DB.prepare;
  for (const [name, failing] of [["the food log", /SUM\(kcal\) AS k FROM food_logs/], ["the weight", /data_type='weight' AND \(sample_time >= \? OR start_time/], ["the coach's memory", /SELECT state_json FROM athlete_state/]]) {
    let hit = 0;
    env.DB.prepare = function (sql) { if (failing.test(sql)) { hit++; throw new Error("D1 is down"); } return prepare.call(this, sql); };
    const days = cut(await week());
    env.DB.prepare = prepare;
    assert.ok(hit, name + " was asked for");
    assert.deepEqual(days, Array(7).fill(false), name);
  }
});
