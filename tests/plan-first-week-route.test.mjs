// GET /app/api/plans/preview?first=1 through the whole Worker: the first week of a plan not started yet.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { ensureTenancy, signInEmailUser } from "../src/tenancy.js";
import { userSessionCookie } from "../src/dashboard-auth.js";
import { getWeekPlan, saveWeekPlan } from "../src/week-planner.js";
import worker from "../src/entrypoint.js";
import { localToday } from '../src/user-time.js';

const iso = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const today = localToday();
const monday = iso(today, 14 - (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7);

globalThis.fetch = async () => new Response("{}", { status: 503 });
const env = { DB: createD1(), OWNER_EMAIL: "owner@example.com", SESSION_SECRET: "s".repeat(40), CONNECTION_KEY: "k".repeat(40) };
await ensureTenancy(env.DB, env);
env.DB.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
const user = await signInEmailUser(env.DB, env, "owner@example.com");
env.DB.sqlite.prepare("INSERT INTO dashboard_profile VALUES(?,1,?)").run(user.id, JSON.stringify({ age: 34, sex: "male", height: 180, weight: 72, goal: "maintain" }));
// Two months of rides: without any the planner keeps a beginner's first weeks easy.
for (let i = 1; i < 60; i++) if (i % 7 !== 1 && i % 7 !== 4) env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,?,?,?,?,?,?)")
  .run(user.id, "intervals", "activity", "ride" + i, iso(today, -i) + "T09:00:00", iso(today, -i) + "T10:30:00", JSON.stringify({ name: "Ride", type: "Ride", start_date_local: iso(today, -i) + "T09:00:00", moving_time: 5400, icu_training_load: 80, average_watts: 180 }));
const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(";")[0];
const headers = { Cookie: cookie, "X-App-Build": "9999" };
const preview = async query => {
  const response = await worker.fetch(new Request("https://staging.example/app/api/plans/preview?first=1&" + query, { headers }), env, { waitUntil() {} });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
};
const counts = () => env.DB.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%plan%'").all().map(t => [t.name, env.DB.sqlite.prepare(`SELECT COUNT(*) n FROM "${t.name}"`).get().n]);

test("a ride plan: its sessions on the chosen days, the key ones marked", async () => {
  const p = await preview(`templateId=ride-ftp&startDate=${monday}&days=1,3,5,6`);
  assert.deepEqual(p.first.map(x => x.date), [1, 3, 5, 6].map(d => iso(monday, d)));
  assert.ok(p.first.every(x => x.sport === "ride" && x.minutes > 0 && x.label));
  assert.ok(p.first.some(x => x.key));
});

const send = (path, body) => worker.fetch(new Request("https://staging.example" + path, { method: "POST", headers: { ...headers, "Content-Type": "application/json", Origin: "https://staging.example" }, body: JSON.stringify(body) }), env, { waitUntil() {} });
const post = body => send("/app/api/plans", body);
const db = new Proxy(env.DB, { get: (t, k) => k === "userId" ? user.id : t[k] });
const time = minutes => Array.from({ length: 7 }, () => ({ minutes })), rides = Array.from({ length: 7 }, (_, i) => [1, 3, 5, 6].includes(i) ? ["ride"] : []);
const usual = { days: rides, availability: time(120), availabilityMode: "manual" }, ride = { templateId: "ride-ftp", startDate: monday, days: [1, 3, 5, 6] };
const rideQuery = `templateId=ride-ftp&startDate=${monday}&days=1,3,5,6`;
// What the preview said is what the started plan makes, whatever the athlete's weeks hold.
const cases = {
  "a usual week": {},
  "the first week is week B of shift work": { prefs: { alternate: iso(monday, -7), availabilityB: time(45) } },
  "an earlier plan's own long day": { prefs: { longDay: 3 } },
  "that week alone has less time": { week: { availability: time(40) } },
  "that week alone has other days": { week: { days: [["ride"], [], ["ride"], [], ["ride"], [], ["ride"]] } },
  "a multisport plan keeps the days its sports already have": { prefs: { days: [["swim"], ["ride"], ["run"], ["ride"], ["swim"], ["ride", "run"], []] }, query: `templateId=multi-base&startDate=${monday}&sports=ride,run,swim`, start: { templateId: "multi-base", startDate: monday, sports: ["ride", "run", "swim"] } }
};
for (const [name, { prefs = {}, week = null, query = rideQuery, start = ride }] of Object.entries(cases)) test("the plan once started has the same first week: " + name, async () => {
  await saveWeekPlan(db, { ...usual, ...prefs });
  if (week) await saveWeekPlan(db, { ...await getWeekPlan(db, monday, { calendar: false }), ...week }, monday);
  const before = (await preview(query)).first;
  assert.ok(before.length > 1);
  assert.equal((await post({ action: "start", ...start })).status, 200);
  const made = await (await worker.fetch(new Request("https://staging.example/app/api/plans/week?week=1", { headers }), env, { waitUntil() {} })).json();
  assert.equal((await post({ action: "stop", sport: "ride" })).status, 200);
  env.DB.sqlite.exec("DELETE FROM week_plan_overrides");
  await saveWeekPlan(db, usual);
  assert.deepEqual(before.map(x => [x.date, x.label, x.minutes]), made.sessions.map(x => [x.date, x.label, x.minutes]));
});

test("a race ahead of the running plan goes with it: the new plan's first week is not eased for it", async () => {
  const query = `templateId=run-maintain&startDate=${iso(monday, -7)}&days=1,3,6`, plain = (await preview(query)).first;
  env.DB.sqlite.prepare("INSERT INTO training_plans(user_id,template_id,sport,start_date,race_date,race_km,status,state_json) VALUES(?,?,?,?,?,?,'active','{}')").run(user.id, "run-marathon", "run", iso(monday, -7 * 16), iso(monday, -7), 42.195);
  const next = (await preview(query)).first;
  env.DB.sqlite.exec("DELETE FROM training_plans");
  assert.deepEqual(next, plain);
});

test("runs, swims and a multisport week have theirs too", async () => {
  const run = await preview(`templateId=run-maintain&startDate=${monday}&days=1,3,6`);
  assert.deepEqual(run.first.map(x => x.sport), ["run", "run", "run"]);
  assert.ok((await preview(`templateId=swim-1500&startDate=${monday}&days=0,2,4`)).first.every(x => x.sport === "swim"));
  const multi = await preview(`templateId=multi-base&startDate=${monday}&sports=ride,swim`);
  assert.deepEqual([...new Set(multi.first.map(x => x.sport))].sort(), ["ride", "swim"]);
});

test("a start in the middle of the week has nothing before it", async () => {
  const from = iso(monday, 3), p = await preview(`templateId=ride-ftp&startDate=${from}&days=1,3,5,6`);
  assert.ok(p.first.length > 0 && p.first.every(x => x.date >= from));
});

test("a race with less time: the week the plan really starts with", async () => {
  const thisMonday = iso(monday, -14), p = await preview(`templateId=run-marathon&days=1,3,5,6&raceDate=${iso(thisMonday, 7 * 12 + 6)}`);
  assert.ok(p.firstWeek > 1);
  assert.ok(p.first.every(x => x.date >= thisMonday && x.date < iso(thisMonday, 7)));
});

test("a gym plan's first week comes with its sets; nothing is saved by looking", async () => {
  const before = counts(), p = await preview(`templateId=gym-muscle&startDate=${monday}&days=0,2,5&perWeek=3`);
  assert.equal(p.first.length, 3);
  assert.ok(p.first.every(x => x.sport === "gym" && x.sets > 0));
  assert.equal(p.weeks[0].sets, p.first.reduce((sum, x) => sum + x.sets, 0));
  assert.deepEqual(counts(), before);
  assert.equal((await (await worker.fetch(new Request("https://staging.example/app/api/plans", { headers }), env, { waitUntil() {} })).json()).active, null);
});

test("without first=1 (older versions of the app) the answer has neither sessions nor sets", async () => {
  for (const id of ["gym-muscle", "ride-ftp"]) {
    const body = await (await worker.fetch(new Request(`https://staging.example/app/api/plans/preview?templateId=${id}&startDate=${monday}`, { headers }), env, { waitUntil() {} })).json();
    assert.ok(body.weeks.length && !("first" in body) && body.weeks.every(w => !("sets" in w)));
  }
});

test("a gym plan started today shows no session of a day gone by", async () => {
  assert.ok((await preview("templateId=gym-muscle&days=0,1,2,3,4,5,6&perWeek=7")).first.every(x => x.date >= today));
});

test("the gym session made after the start has the sets the preview said", async () => {
  // The preview counts with fresh muscles: rides of the days before would take sets from the legs.
  env.DB.sqlite.exec("DELETE FROM health_datapoints");
  const first = (await preview(`templateId=gym-muscle&startDate=${monday}&days=0,2,5&perWeek=3`)).first[0];
  assert.equal((await post({ action: "start", templateId: "gym-muscle", startDate: monday, days: [0, 2, 5], perWeek: 3 })).status, 200);
  const made = await (await send("/app/api/gym/generate", { date: first.date, durationMinutes: first.minutes, preview: true })).json();
  assert.equal(made.plan.rows.filter(r => r[0] === "WORK").length, first.sets);
  assert.equal((await post({ action: "stop", sport: "gym" })).status, 200);
});
