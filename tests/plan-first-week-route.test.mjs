// GET /app/api/plans/preview?first=1 through the whole Worker: the first week of a plan not started yet.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { ensureTenancy, signInEmailUser } from "../src/tenancy.js";
import { userSessionCookie } from "../src/dashboard-auth.js";
import { getWeekPlan, planWeekRoles, saveWeekPlan, testRoom } from "../src/week-planner.js";
import { clearCalendarFree, saveCalendarFree } from "../src/calendar-free.js";
import { planKeyDates } from "../src/plan-context.js";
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

// The FTP test needs an hour: with none of the plan's days that long the week has no test, and the page offers where to put it.
const minutesOn = list => ({ ...usual, availability: list.map(minutes => ({ minutes })) });
const hasTest = p => p.first.some(x => /test/i.test(x.label));
test("an FTP test with no hour free: the day, its minutes and the days it could go to, and each of them brings it", async () => {
  await saveWeekPlan(db, minutesOn([0, 45, 0, 30, 75, 45, 45]));
  const p = await preview(rideQuery), room = p.testRoom;
  assert.ok(!hasTest(p));
  assert.deepEqual([room.minutes, room.needed, room.room], [45, 60, true]);
  assert.ok(room.days.length && room.days.every(x => x.day !== room.day));
  assert.equal(room.days.find(x => x.day === 0)?.minutes, 0);
  for (const { day, plan = [1, 3, 5, 6] } of [{ day: room.day }, ...room.days]) {
    await saveWeekPlan(db, minutesOn([0, 45, 0, 30, 75, 45, 45].map((m, i) => i === day ? Math.max(60, m) : m)));
    const next = await preview(`templateId=ride-ftp&startDate=${monday}&days=${plan}`);
    assert.ok(hasTest(next) && !next.testRoom, `day ${day}`);
  }
  await saveWeekPlan(db, usual);
});

test("an FTP test: a full calendar on every day of the plan leaves only the other days", async () => {
  await saveWeekPlan(db, minutesOn([60, 45, 60, 45, 60, 45, 45]));
  // The phone sends two weeks of its calendar: next week.
  const next = iso(monday, -7);
  await saveCalendarFree(db, [1, 3, 5, 6].map(d => ({ date: iso(next, d), minutes: 40 })), today);
  const { testRoom } = await preview(rideQuery.replace(monday, next));
  assert.equal(testRoom.room, false);
  assert.equal(testRoom.minutes, 40);
  assert.ok(testRoom.days.length && testRoom.days.every(x => [0, 2, 4].includes(x.day) && x.plan.includes(x.day)));
  await clearCalendarFree(db);
  await saveWeekPlan(db, usual);
});

test("an FTP test is offered only where the week would really keep it", async () => {
  const short = minutesOn(Array(7).fill(45)), days = async (query = rideQuery) => { const r = (await preview(query)).testRoom; return r ? [r.day, ...r.days.map(x => x.day)].sort() : null; };
  // The week keeps its own days: no day outside them.
  await saveWeekPlan(db, short);
  await saveWeekPlan(db, { ...await getWeekPlan(db, monday, { calendar: false }), days: rides.map((d, i) => i === 6 ? [] : d) }, monday);
  assert.deepEqual(await days(), [1, 3, 5]);
  env.DB.sqlite.exec("DELETE FROM week_plan_overrides");
  // A ride with its own shorter length would cut the test.
  await saveWeekPlan(db, { ...short, sessions: { "1|ride|0": { minutes: 45 } } });
  assert.ok(!(await days()).includes(1));
  // The easy days after a race on the bike (150 km the day before: three).
  await saveWeekPlan(db, short);
  const profile = env.DB.sqlite.prepare("SELECT profile_json p FROM dashboard_profile WHERE user_id=?").get(user.id).p;
  const save = p => env.DB.sqlite.prepare("UPDATE dashboard_profile SET profile_json=? WHERE user_id=?").run(p, user.id);
  save(JSON.stringify({ ...JSON.parse(profile), eventName: "Fondo", eventSport: "ride", eventKm: 150, eventDate: iso(monday, -1) }));
  const after = await days();
  save(profile);
  assert.ok(after.length && after.every(d => d >= 3), String(after));
  // Six days is the plan's most: a seventh is not offered.
  assert.ok(!(await days(`templateId=ride-ftp&startDate=${monday}&days=0,1,2,3,4,5`)).includes(6));
  await saveWeekPlan(db, usual);
});

test("a day gone by is not offered, and a test on one is not a test", () => {
  const test = { minutes: 60, from: 0 }, days = [0, 2, 4, 6].reduce((all, i) => { all[i] = ["ride"]; return all; }, Array.from({ length: 7 }, () => []));
  const rolesOf = (list, minutes) => planWeekRoles(list, { quality: 2, prefer: "ride", mainSport: "ride", minutes, test });
  const room = testRoom(days, Array(7).fill(45), 60, { rolesOf, sport: "ride", from: 1 });
  assert.ok(room.day > 0 && room.days.every(x => x.day > 0));
  assert.equal(testRoom(days, Array(7).fill(60), 60, { rolesOf, sport: "ride" }), null);
});

test("no FTP test card with an hour free, for a plan without a test or in an older app", async () => {
  assert.ok(!("testRoom" in await preview(rideQuery)));
  await saveWeekPlan(db, minutesOn(Array(7).fill(45)));
  assert.ok(!("testRoom" in await preview(rideQuery.replace("ride-ftp", "ride-base"))));
  assert.ok(!("testRoom" in await (await worker.fetch(new Request("https://staging.example/app/api/plans/preview?" + rideQuery, { headers }), env, { waitUntil() {} })).json()));
  await saveWeekPlan(db, usual);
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

test("a plan offered on a Tuesday without a chosen day: neither its preview nor the started plan trains on the Monday gone by", async () => {
  await saveWeekPlan(db, { ...usual, days: Array.from({ length: 7 }, (_, i) => [0, 2, 4].includes(i) ? ["ride"] : []) });
  const tuesday = iso(monday, 1);
  mock.timers.enable({ apis: ["Date"], now: new Date(tuesday + "T09:00:00Z") });
  try {
    const p = await preview("templateId=ride-ftp&days=0,2,4");
    assert.deepEqual([p.startDate, p.firstDay], [monday, tuesday]);
    assert.ok(p.first.some(x => /test/i.test(x.label)) && p.first.every(x => x.date > monday), JSON.stringify(p.first));
    assert.equal((await post({ action: "start", templateId: "ride-ftp", days: [0, 2, 4] })).status, 200);
    const plan = env.DB.sqlite.prepare("SELECT start_date, state_json FROM training_plans WHERE user_id=? AND template_id='ride-ftp' AND status='active'").get(user.id);
    assert.deepEqual([plan.start_date, JSON.parse(plan.state_json).firstDay], [monday, tuesday]);
    // The Monday review asks only about key sessions from the first day on.
    const vo2 = { templateId: "ride-vo2", sport: "ride", startDate: monday };
    assert.ok((await planKeyDates({ ...env, DB: db }, vo2, monday)).includes(monday));
    assert.ok((await planKeyDates({ ...env, DB: db }, { ...vo2, firstDay: tuesday }, monday)).every(d => d > monday));
    // A key session moved from Monday to Wednesday is asked for there.
    const base = { templateId: "ride-base", sport: "ride", startDate: monday };
    assert.deepEqual(await planKeyDates({ ...env, DB: db }, { ...base, firstDay: tuesday }, monday), [iso(monday, 2), iso(monday, 4)]);
    // Three runs left have one key session next to the long run.
    await saveWeekPlan(db, { ...usual, days: Array.from({ length: 7 }, (_, i) => [0, 2, 4, 5].includes(i) ? ["run"] : []) });
    assert.deepEqual(await planKeyDates({ ...env, DB: db }, { templateId: "run-maintain", sport: "run", startDate: monday, firstDay: tuesday }, monday), [iso(monday, 2), iso(monday, 5)]);
  } finally {
    await post({ action: "stop", sport: "ride" });
    mock.timers.reset();
    await saveWeekPlan(db, usual);
  }
});

const at = async (date, run) => {
  mock.timers.enable({ apis: ["Date"], now: new Date(date + "T09:00:00Z") });
  try { return await run(); } finally { mock.timers.reset(); }
};
const weekNow = async (n = 1) => (await (await worker.fetch(new Request("https://staging.example/app/api/plans/week?week=" + n, { headers }), env, { waitUntil() {} })).json());
const active = () => JSON.parse(env.DB.sqlite.prepare("SELECT state_json s FROM training_plans WHERE user_id=? AND status='active'").get(user.id).s);
const addPlan = (id, sport, start, state = {}, race = {}) => env.DB.sqlite.prepare("INSERT INTO training_plans(user_id,template_id,sport,start_date,race_date,race_km,status,state_json) VALUES(?,?,?,?,?,?,'active',?)").run(user.id, id, sport, start, race.date ?? null, race.km ?? null, JSON.stringify(state));
const rode = date => env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,?,?,?,?,?,?)")
  .run(user.id, "intervals", "activity", "done" + date, date + "T07:00:00", date + "T08:00:00", JSON.stringify({ name: "Ride", type: "Ride", start_date_local: date + "T07:00:00", moving_time: 3600, icu_training_load: 60, average_watts: 200 }));
const clean = async () => { env.DB.sqlite.exec("DELETE FROM training_plans; DELETE FROM week_plan_overrides; DELETE FROM health_datapoints WHERE external_id LIKE 'done%'"); await saveWeekPlan(db, usual); };
const on = (sport, ...list) => Array.from({ length: 7 }, (_, i) => list.includes(i) ? [sport] : []);

test("a race plan made on a Thursday has nothing before it, and starts as its preview said", async () => {
  const thursday = iso(monday, 3);
  await saveWeekPlan(db, { ...usual, days: on("run", 0, 2, 4, 6) });
  try {
    await at(thursday, async () => {
      for (const weeks of [10, 7]) {
        const race = `${iso(monday, 7 * weeks - 1)}`, p = await preview(`templateId=run-10k&days=0,2,4,6&raceDate=${race}`);
        assert.ok(p.first.length && p.first.every(x => x.date >= thursday), JSON.stringify(p.first));
        assert.equal((await post({ action: "start", templateId: "run-10k", days: [0, 2, 4, 6], raceDate: race })).status, 200);
        assert.equal(active().left[monday].from, thursday);
        const plan = { ...active(), templateId: "run-10k", sport: "run", startDate: env.DB.sqlite.prepare("SELECT start_date d FROM training_plans").get().d, raceDate: race, raceKm: 10 };
        assert.ok((await planKeyDates({ ...env, DB: db }, plan, monday)).every(d => d >= thursday));
        assert.deepEqual((await weekNow(p.firstWeek || 1)).sessions.map(x => [x.date, x.label, x.minutes]), p.first.map(x => [x.date, x.label, x.minutes]));
        env.DB.sqlite.exec("DELETE FROM training_plans");
      }
    });
  } finally { await clean(); }
});

test("days changed on a Wednesday: a missed test goes to a day ahead, a done one is not asked for again", async () => {
  const wednesday = iso(monday, 2);
  try {
    for (const done of [false, true]) {
      await saveWeekPlan(db, { ...usual, days: on("ride", 0, 2, 4) });
      addPlan("ride-ftp", "ride", monday);
      if (done) rode(monday);
      await at(wednesday, async () => {
        assert.equal((await post({ action: "days", days: [0, 3, 5] })).status, 200);
        const left = active().left[monday];
        assert.equal(left.from, wednesday);
        assert.equal(left.done.some(d => d.kind === "test"), done, JSON.stringify(left));
        const ahead = (await weekNow()).sessions.filter(x => x.date >= wednesday);
        assert.deepEqual(ahead.map(x => x.date), [iso(monday, 3), iso(monday, 5)]);
        assert.equal(ahead.filter(x => /test/i.test(x.label)).length, done ? 0 : 1, JSON.stringify(ahead));
      });
      await clean();
    }
  } finally { await clean(); }
});

test("the same days saved again, or new ones from next week, leave the running week alone", async () => {
  try {
    await saveWeekPlan(db, { ...usual, days: on("ride", 0, 2, 4) });
    addPlan("ride-ftp", "ride", monday);
    await at(iso(monday, 2), async () => {
      const before = (await weekNow()).sessions;
      for (const body of [{ days: [0, 2, 4] }, { days: [1, 3, 5], from: "next" }]) {
        assert.equal((await post({ action: "days", ...body })).status, 200);
        assert.equal(active().left, undefined);
        assert.deepEqual((await weekNow()).sessions, before);
      }
    });
  } finally { await clean(); }
});

test("a week repeated on a Thursday starts from that day, and Undo brings the plan back", async () => {
  const thursday = iso(monday, 3);
  try {
    await saveWeekPlan(db, { ...usual, days: on("ride", 0, 2, 4, 6) });
    const start = iso(monday, -7), missed = [monday, iso(monday, 2)].map(d => iso(d, -7));
    addPlan("ride-ftp", "ride", start, { reviewed: monday, proposal: { type: "week", weekStart: monday, options: ["repeat", "continue"], missed, count: 2 } });
    await at(thursday, async () => {
      const r = await post({ action: "proposal", type: "week", choice: "repeat" }), body = await r.json();
      assert.equal(r.status, 200, JSON.stringify(body));
      assert.equal(active().left[monday].from, thursday);
      const ahead = (await weekNow()).sessions;
      assert.ok(ahead.some(x => x.date >= thursday && /test/i.test(x.label)), JSON.stringify(ahead));
      assert.ok(!ahead.some(x => x.date < thursday && /test/i.test(x.label)));
      assert.equal((await post({ action: "undo" })).status, 200);
      assert.equal(active().left, undefined);
      assert.equal(env.DB.sqlite.prepare("SELECT start_date d FROM training_plans").get().d, start);
    });
  } finally { await clean(); }
});

test("days changed before the plan's first day: nothing of it comes earlier", async () => {
  try {
    await saveWeekPlan(db, { ...usual, days: on("ride", 0, 3, 5) });
    await at(iso(monday, 1), async () => {
      const thursday = iso(monday, 3);
      assert.equal((await post({ action: "start", templateId: "ride-ftp", startDate: thursday, days: [0, 3, 5] })).status, 200);
      assert.equal((await post({ action: "days", days: [2, 4, 6] })).status, 200);
      const { sessions } = await weekNow();
      assert.ok(sessions.length && sessions.every(x => x.date >= thursday), JSON.stringify(sessions.map(x => x.date)));
    });
  } finally { await clean(); }
});

test("a multisport day with one sport done keeps the other, and a long day already done is not placed again", async () => {
  const friday = iso(monday, 4), swam = env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,?,?,?,?,?,?)");
  try {
    await saveWeekPlan(db, { ...usual, days: [["run"], ["ride"], [], ["run"], ["ride", "swim"], [], ["ride"]] });
    addPlan("multi-base", "triathlon", monday, { sports: ["ride", "run", "swim"] });
    swam.run(user.id, "intervals", "activity", "doneswim", friday + "T07:00:00", friday + "T08:00:00", JSON.stringify({ name: "Swim", type: "Swim", start_date_local: friday + "T07:00:00", moving_time: 3000, icu_training_load: 40 }));
    await at(friday, async () => {
      assert.equal((await post({ action: "sports", sports: ["ride", "run", "swim"] })).status, 200);
      const left = active().left[monday];
      assert.equal(left.from, friday);
      assert.ok(left.done.every(d => d.sport === "swim"), JSON.stringify(left));
    });
  } finally { await clean(); }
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

test("an athlete who is sick sees no first week: the plan would wait", async () => {
  env.DB.sqlite.prepare("INSERT INTO athlete_state(user_id,state_json) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET state_json=excluded.state_json").run(user.id, JSON.stringify({ status: "sick" }));
  const p = await preview(rideQuery), gym = await preview(`templateId=gym-muscle&startDate=${monday}&days=0,2,5&perWeek=3`);
  env.DB.sqlite.exec("DELETE FROM athlete_state");
  for (const x of [p, gym]) assert.ok(x.weeks.length && !("first" in x) && x.paused === "sick");
  // The chart of a gym plan stays in sets.
  assert.ok(gym.weeks.every(w => w.sets > 0));
  assert.ok(!("paused" in await preview(rideQuery)));
});

test("looking at a gym plan leaves the running ride plan as it is", async () => {
  env.DB.sqlite.prepare("INSERT INTO training_plans(user_id,template_id,sport,start_date,status,state_json) VALUES(?,?,?,?,'active','{}')").run(user.id, "ride-ftp", "ride", iso(monday, -35));
  const rows = () => JSON.stringify(env.DB.sqlite.prepare("SELECT * FROM training_plans").all()), before = rows();
  assert.equal((await preview(`templateId=gym-muscle&startDate=${today}&days=0,1,2,3,4,5,6&perWeek=7`)).weeks[0].sets > 0, true);
  assert.equal(rows(), before);
  env.DB.sqlite.exec("DELETE FROM training_plans");
});

// The length comes from the week planner, not from the test: 90 free minutes make a session of 70, and less beside a ride.
for (const [name, free, days] of [["an hour a day", 60, null], ["90 minutes a day", 90, null], ["a ride on the same days", 90, [["ride", "gym"], [], ["ride", "gym"], [], [], ["ride", "gym"], []]]]) test("the gym sessions made after the start have the length and sets the preview said: " + name, async () => {
  // The preview counts with fresh muscles: rides of the days before would take sets from the legs.
  env.DB.sqlite.exec("DELETE FROM health_datapoints");
  await saveWeekPlan(db, { ...usual, days: days || Array(7).fill([]), availability: time(free) });
  const first = (await preview(`templateId=gym-muscle&startDate=${monday}&days=0,2,5&perWeek=3`)).first;
  assert.equal((await post({ action: "start", templateId: "gym-muscle", startDate: monday, days: [0, 2, 5], perWeek: 3 })).status, 200);
  const made = [];
  for (const { date } of first) {
    const { plan } = await (await send("/app/api/gym/generate", { date, preview: true, weekSessions: made })).json();
    made.push({ date, rows: plan.rows, minutes: plan.timing.requestedMinutes });
  }
  assert.equal((await post({ action: "stop", sport: "gym" })).status, 200);
  assert.deepEqual(first.map(x => [x.date, x.sets]), made.map(x => [x.date, x.rows.filter(r => r[0] === "WORK").length]));
});
