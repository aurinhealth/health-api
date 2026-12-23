// GET /app/api/plans/preview?first=1 through the whole Worker: the first week of a plan not started yet.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { ensureTenancy, signInEmailUser } from "../src/tenancy.js";
import { userSessionCookie } from "../src/dashboard-auth.js";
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

test("the plan once started has the same first week", async () => {
  const other = `templateId=ride-ftp&startDate=${monday}&days=1,3,5,6`, before = (await preview(other)).first;
  const post = body => worker.fetch(new Request("https://staging.example/app/api/plans", { method: "POST", headers: { ...headers, "Content-Type": "application/json", Origin: "https://staging.example" }, body: JSON.stringify(body) }), env, { waitUntil() {} });
  assert.equal((await post({ action: "start", templateId: "ride-ftp", startDate: monday, days: [1, 3, 5, 6] })).status, 200);
  const week = await (await worker.fetch(new Request("https://staging.example/app/api/plans/week?week=1", { headers }), env, { waitUntil() {} })).json();
  assert.deepEqual(week.sessions.map(x => [x.date, x.label, x.minutes]), before.map(x => [x.date, x.label, x.minutes]));
  assert.equal((await post({ action: "stop", sport: "ride" })).status, 200);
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
