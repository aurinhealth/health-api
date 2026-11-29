import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import legacy from "../src/index.js";
import { handleWahooOAuth, handleWahooWebhook, wahooActivityRow, wahooPlan, wahooPowerZones, writeWahooZones, syncWahoo, syncWahooWorkout, retryWahooExports, removeWahooWorkout, disconnectWahoo, wahooRideExpected } from "../src/wahoo.js";
import { storeLocalEvent, syncLocalWorkout, editLocalWorkout } from "../src/local-workouts.js";
import { saveSyncPrefs, syncOverview, readSyncPrefs } from "../src/sync-destinations.js";
import { connectionStatus } from "../src/connections.js";
import { readConnectionHealth } from "../src/connection-health.js";
import { withTimeZone } from "../src/user-time.js";
import { powerZones } from "../src/training-zones.js";
import { changeActivityType } from "../src/activity-type.js";
import { setActivityKcal } from "../src/activity-edits.js";

const schema = readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8");
function setup() {
  const raw = createD1();
  raw.sqlite.exec(schema);
  return { raw, db: scopedDb(raw, 1) };
}
const rows = (raw, where = "1=1") => raw.sqlite.prepare(`SELECT * FROM health_datapoints WHERE ${where} ORDER BY id`).all().map(r => ({ ...r }));
const env = (db, tokens = { access_token: "a", refresh_token: "r", expires_at: 0, user_id: "55" }, extra = {}) => ({
  DB: db, USER_ID: 1, WAHOO_CLIENT_ID: "cid", WAHOO_CLIENT_SECRET: "s", WAHOO_TOKEN: tokens ? JSON.stringify(tokens) : undefined, CONNECTION_KEY: "x".repeat(32), ...extra
});
const NOW = Date.parse("2026-10-14T12:00:00Z");

// The shape of a /v1/workouts record (and of the webhook's workout_summary.workout).
const summary = extra => ({ id: 900, ascent_accum: "312.0", cadence_avg: "88.0", calories_accum: "812.0", distance_accum: "40123.5", duration_active_accum: "4980.0", duration_paused_accum: "120.0", duration_total_accum: "5100.0", heart_rate_avg: "141.0", power_bike_np_last: "231.0", power_bike_tss_last: "78.4", power_avg: "212.0", speed_avg: "8.06", work_accum: "1055000.0", time_zone: "Europe/Prague", ...extra });
const workout = (id, starts, extra = {}) => ({ id, starts, minutes: 85, name: "Sweet spot", workout_type_id: 61, plan_id: null, workout_token: null, workout_summary: summary(), ...extra });

function api(handlers = {}) {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    const u = new URL(url), method = opts.method || "GET";
    const body = opts.body ? Object.fromEntries(new URLSearchParams(String(opts.body))) : null;
    calls.push({ path: u.pathname + u.search, method, body, auth: opts.headers?.Authorization });
    const key = method + " " + u.pathname;
    if (handlers[key]) return handlers[key](u, body);
    if (u.pathname === "/oauth/token") return Response.json({ access_token: "a2", refresh_token: "r2", expires_in: 7200 });
    if (u.pathname === "/v1/user") return Response.json({ id: 55 });
    if (key === "POST /v1/plans") return Response.json({ id: 7001 });
    if (key === "POST /v1/workouts") return Response.json({ id: 8001 });
    if (method === "PUT") return Response.json({ id: 1 });
    if (method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({ workouts: [], total: 0 });
  };
  return { calls, fetchImpl };
}

test("a done Wahoo workout becomes an activity in the Intervals.icu shape, at its local time", () => {
  const row = wahooActivityRow(workout(900, "2026-10-13T16:05:00.000Z"));
  assert.equal(row.external_id, "wahoo:900");
  assert.equal(row.start_time, "2026-10-13T18:05:00");
  assert.equal(row.end_time, "2026-10-13T19:30:00");
  assert.deepEqual({ type: row.payload.type, moving: row.payload.moving_time, tss: row.payload.icu_training_load, np: row.payload.icu_weighted_avg_watts, hr: row.payload.average_heartrate, kcal: row.payload.calories, km: row.payload.distance },
    { type: "VirtualRide", moving: 4980, tss: 78, np: 231, hr: 141, kcal: 812, km: 40124 });
  // A planned workout (no summary yet) is not an activity.
  assert.equal(wahooActivityRow(workout(901, "2026-10-15T06:00:00Z", { workout_summary: null })), null);
  assert.equal(wahooActivityRow(workout(902, "2026-10-13T06:00:00Z", { workout_type_id: 1 })).payload.type, "Run");
});

test("the plan file: FTP targets with a range outside, repeats, cadence; effort without an FTP", () => {
  const description = "Sweet spot ve dvou blocích.\n\nWarmup\n- 10m ramp 50-75% 90rpm\n\n3x\n- 8m 90% 90rpm\n- 4m 55%\n\n- 10m 50%";
  const indoor = wahooPlan({ type: "VirtualRide", name: "Sweet spot 3×8", description, moving_time: 3600 }, { ftp: 250 });
  assert.deepEqual(indoor.header, { name: "Sweet spot 3×8", version: "1.0.0", description: "Sweet spot ve dvou blocích.", workout_type_family: 0, workout_type_location: 0, ftp: 250 });
  // The ramp as steps of a few minutes, rising.
  const ramp = indoor.intervals.filter(i => i.intensity_type === "wu");
  assert.equal(ramp.length, 6);
  assert.deepEqual(ramp.map(i => i.targets[0].low), [0.52, 0.56, 0.6, 0.65, 0.69, 0.73]);
  const block = indoor.intervals.find(i => i.exit_trigger_type === "repeat");
  assert.equal(block.exit_trigger_value, 2);
  assert.deepEqual(block.intervals[0], { exit_trigger_type: "time", exit_trigger_value: 480, intensity_type: "lt", targets: [{ type: "ftp", low: 0.9, high: 0.9 }, { type: "rpm", low: 90, high: 90 }] });
  assert.equal(block.intervals[1].intensity_type, "rest");
  assert.equal(indoor.intervals.at(-1).intensity_type, "cd");
  const outdoor = wahooPlan({ type: "Ride", name: "Venku", description }, { ftp: 250 });
  assert.equal(outdoor.header.workout_type_location, 1);
  assert.deepEqual(outdoor.intervals.find(i => i.exit_trigger_type === "repeat").intervals[0].targets[0], { type: "ftp", low: 0.87, high: 0.93 });
  const unknown = wahooPlan({ type: "VirtualRide", name: "x", description });
  assert.equal(unknown.header.ftp, undefined);
  assert.deepEqual(unknown.intervals.find(i => i.exit_trigger_type === "repeat").intervals[0].targets[0], { type: "rpe", low: 6, high: 6 });
  const run = wahooPlan({ type: "Run", name: "Tempo", description: "- 20m 92% Pace" }, { thresholdPace: 250 });
  assert.equal(run.header.threshold_speed, 4);
  assert.equal(run.intervals[0].targets[0].type, "threshold_speed");
  // Typed in by hand, without steps: its length.
  assert.deepEqual(wahooPlan({ type: "Ride", name: "Vyjížďka", moving_time: 5400 }).intervals, [{ exit_trigger_type: "time", exit_trigger_value: 5400, intensity_type: "active", targets: [] }]);
});

test("connecting stores the tokens with the Wahoo user id; the import refreshes and keeps the new pair", async () => {
  const { db, raw } = setup();
  const e = env(db, null);
  const start = await handleWahooOAuth(new Request("https://aurin.health/oauth/wahoo"), e, "/oauth/wahoo");
  const to = new URL(start.headers.get("Location"));
  assert.equal(to.origin + to.pathname, "https://api.wahooligan.com/oauth/authorize");
  assert.match(to.searchParams.get("scope"), /workouts_read .*plans_write .*power_zones_write .*offline_data/);
  const state = to.searchParams.get("state"), cookie = start.headers.get("Set-Cookie").split(";")[0];
  const { fetchImpl, calls } = api({
    "GET /v1/workouts": u => Response.json({ workouts: u.searchParams.get("page") === "1" ? [workout(1, "2026-10-13T16:00:00Z"), workout(2, "2026-10-14T05:00:00Z", { workout_summary: null })] : [] })
  });
  const done = await handleWahooOAuth(new Request("https://aurin.health/oauth/wahoo/callback?code=c&state=" + state, { headers: { Cookie: cookie } }), e, "/oauth/wahoo/callback", fetchImpl);
  assert.match(done.headers.get("Location"), /wahoo/);
  assert.deepEqual(JSON.parse(e.WAHOO_TOKEN).user_id, "55");

  const later = env(db, { access_token: "old", refresh_token: "r2", expires_at: 1, user_id: "55" });
  const result = await syncWahoo(later, { days: 5, fetchImpl, now: NOW });
  assert.deepEqual(result, { status: "ok", saved: 1 });
  assert.equal(JSON.parse(later.WAHOO_TOKEN).access_token, "a2");
  assert.equal(JSON.parse(later.WAHOO_TOKEN).user_id, "55");
  assert.equal(calls.filter(c => c.path.startsWith("/v1/workouts")).at(-1).auth, "Bearer a2");
  assert.equal(rows(raw, "source_family='wahoo' AND data_type='activity'").length, 1);
  // Stahovat → Hotové aktivity off: nothing is fetched.
  await saveSyncPrefs(db, 1, "wahoo", { pullActivities: false });
  assert.equal((await syncWahoo(later, { fetchImpl, now: NOW })).status, "off");
});

test("the webhook needs our token and saves the workout for whoever has that Wahoo account", async () => {
  const { db, raw } = setup();
  const user = env(db);
  const forUser = async (id, fn) => id === "55" ? fn(user) : null;
  // What Wahoo itself has for this user: the workout is read with the user's token.
  const { calls, fetchImpl } = api({
    "GET /v1/workouts/300": () => Response.json(workout(300, "2026-10-14T05:30:00Z", { name: "Ráno", workout_type_id: 0 })),
    "GET /v1/workouts/301": () => new Response("{}", { status: 404 }),
    "GET /v1/workouts/302": () => new Response("{}", { status: 403 })
  });
  const post = body => handleWahooWebhook(new Request("https://aurin.health/webhooks/wahoo", { method: "POST", body: JSON.stringify(body) }), { WAHOO_WEBHOOK_TOKEN: "tok" }, forUser, { fetchImpl, now: NOW });
  const { id, ...rest } = summary(); void id;
  const event = (token, workoutId = 300, extra = {}) => ({ event_type: "workout_summary", webhook_token: token, user: { id: 55 }, workout_summary: { id: 4, ...rest, ...extra, workout: { id: workoutId, starts: "2026-10-14T05:30:00Z", minutes: 85, name: "Ráno", workout_type_id: 0 } } });
  assert.equal((await post(event("bad"))).status, 401);
  assert.equal(rows(raw).length, 0);
  assert.equal(calls.length, 0, "nothing is read for a refused message");
  // The message's own numbers are not trusted (SEC-011): what is saved comes from Wahoo.
  assert.equal((await post(event("tok", 300, { calories_accum: "99999.0", power_avg: "2400.0" }))).status, 200);
  assert.equal(calls.filter(c => c.path === "/v1/workouts/300").at(-1).auth, "Bearer a");
  const saved = rows(raw, "source_family='wahoo'");
  assert.equal(saved.length, 1);
  assert.equal(saved[0].start_time, "2026-10-14T07:30:00");
  const payload = JSON.parse(saved[0].payload_json);
  assert.equal(payload.type, "Ride");
  assert.equal(payload.calories, 812);
  assert.equal(payload.icu_average_watts, 212);
  // A workout Wahoo does not have for this user (made up, or someone else's): nothing saved.
  assert.equal((await post(event("tok", 301))).status, 200);
  assert.equal((await post(event("tok", 302))).status, 200);
  assert.equal(rows(raw, "source_family='wahoo'").length, 1);
  assert.equal((await readConnectionHealth(user)).wahoo?.needsReconnect, false, "someone else's workout does not break this connection");
  // Not a workout id: ignored without asking Wahoo.
  const before = calls.length;
  assert.deepEqual(await (await post(event("tok", "../users"))).json(), { status: "ignored" });
  assert.equal(calls.length, before);
  // Someone we do not know: acknowledged, nothing saved.
  assert.equal((await post({ ...event("tok"), user: { id: 99 } })).status, 200);
  assert.equal(rows(raw).length, 1);
});

test("the webhook saves nothing when Wahoo does not answer; the summary is read when the workout lacks it", async () => {
  const { db, raw } = setup();
  const user = env(db);
  const forUser = async (id, fn) => id === "55" ? fn(user) : null;
  const down = api({ "GET /v1/workouts/300": () => { throw new Error("timeout"); } });
  const message = { event_type: "workout_summary", webhook_token: "tok", user: { id: 55 }, workout_summary: { workout: { id: 300 } } };
  const post = fetchImpl => handleWahooWebhook(new Request("https://aurin.health/webhooks/wahoo", { method: "POST", body: JSON.stringify(message) }), { WAHOO_WEBHOOK_TOKEN: "tok" }, forUser, { fetchImpl, now: NOW });
  assert.equal((await post(down.fetchImpl)).status, 200);
  assert.equal(rows(raw, "source_family='wahoo'").length, 0);
  const { workout_summary: s, ...bare } = workout(300, "2026-10-14T05:30:00Z"); void s;
  const split = api({ "GET /v1/workouts/300": () => Response.json(bare), "GET /v1/workouts/300/workout_summary": () => Response.json(summary()) });
  assert.equal((await post(split.fetchImpl)).status, 200);
  assert.equal(rows(raw, "source_family='wahoo'").length, 1);
});

test("a planned ride goes to Wahoo as a plan and a workout, follows edits and goes on deletion", async () => {
  const { db } = setup();
  const e = env(db, { access_token: "a", refresh_token: "r", expires_at: 0, user_id: "55" });
  const local = await storeLocalEvent(db, { external_id: "pfd-library:ss:2026-10-16", category: "WORKOUT", name: "Sweet spot", type: "VirtualRide", start_date_local: "2026-10-16T00:00:00", moving_time: 3600, description: "3x\n- 8m 90%\n- 4m 55%" });
  const { calls, fetchImpl } = api();
  const thresholds = { ftp: 260, indoorFtp: 250 };
  const first = await withTimeZone("Europe/Prague", () => syncWahooWorkout(e, local.id, { fetchImpl, now: NOW, thresholds }));
  assert.deepEqual(first, { status: "synced", eventId: "7001:8001" });
  const [plan, made] = calls.filter(c => c.method === "POST");
  assert.equal(plan.path, "/v1/plans");
  assert.equal(plan.body["plan[external_id]"], local.id);
  const file = JSON.parse(Buffer.from(plan.body["plan[file]"].replace("data:application/json;base64,", ""), "base64").toString());
  assert.equal(file.header.ftp, 250);
  assert.deepEqual({ ...made.body }, { "workout[name]": "Sweet spot", "workout[workout_type_id]": "61", "workout[starts]": "2026-10-16T04:00:00.000Z", "workout[minutes]": "60", "workout[workout_token]": local.id, "workout[plan_id]": "7001" });
  // Nothing changed: nothing is sent again.
  assert.equal((await syncWahooWorkout(e, local.id, { fetchImpl, now: NOW })).status, "synced");
  assert.equal(calls.length, 2);
  // Moved to another day: the plan and the workout are changed in place.
  await editLocalWorkout({ DB: db, USER_ID: 1 }, local.id, { start_date_local: "2026-10-17T00:00:00" }, fetchImpl);
  await syncWahooWorkout(e, local.id, { fetchImpl, now: NOW });
  assert.deepEqual(calls.slice(2).map(c => c.method + " " + c.path), ["PUT /v1/plans/7001", "PUT /v1/workouts/8001"]);
  await editLocalWorkout({ DB: db, USER_ID: 1 }, local.id, { deleted: true }, fetchImpl);
  await syncWahooWorkout(e, local.id, { fetchImpl, now: NOW });
  assert.deepEqual(calls.slice(4).map(c => c.method + " " + c.path), ["DELETE /v1/workouts/8001", "DELETE /v1/plans/7001"]);
});

test("only rides and runs still ahead go out, and Plánované tréninky off keeps them in the app", async () => {
  const { db } = setup();
  const e = env(db);
  const { calls, fetchImpl } = api();
  const gym = await storeLocalEvent(db, { external_id: "manual:gym1234567", category: "WORKOUT", name: "Posilovna", type: "WeightTraining", start_date_local: "2026-10-16T17:00:00", moving_time: 3600 });
  const past = await storeLocalEvent(db, { external_id: "manual:old1234567", category: "WORKOUT", name: "Včera", type: "Ride", start_date_local: "2026-10-13T17:00:00", moving_time: 3600 });
  assert.equal((await syncWahooWorkout(e, gym.id, { fetchImpl, now: NOW })).status, "skipped");
  assert.equal((await syncWahooWorkout(e, past.id, { fetchImpl, now: NOW })).status, "off");
  await saveSyncPrefs(db, 1, "wahoo", { pushPlanned: false });
  const ride = await storeLocalEvent(db, { external_id: "manual:new1234567", category: "WORKOUT", name: "Zítra", type: "Ride", start_date_local: "2026-10-15T17:00:00", moving_time: 3600 });
  assert.equal((await syncWahooWorkout(e, ride.id, { fetchImpl, now: NOW })).status, "off");
  assert.equal(calls.length, 0);
  // Turned on again: the retry sends what is ahead, nothing else.
  await saveSyncPrefs(db, 1, "wahoo", { pushPlanned: true });
  const sent = await retryWahooExports(e, { fetchImpl, now: NOW, thresholds: {} });
  assert.ok(sent.some(r => r.status === "synced"));
  assert.deepEqual(calls.filter(c => c.method === "POST").map(c => c.path), ["/v1/plans", "/v1/workouts"]);
});

test("without Intervals.icu the app hears Wahoo's answer; a full Sandbox waits for the retry", async () => {
  const { db, raw } = setup();
  const local = await storeLocalEvent(db, { external_id: "manual:abc1234567", category: "WORKOUT", name: "Tempo", type: "Ride", start_date_local: "2099-01-01T12:00:00", moving_time: 3600 });
  const busy = api({ "POST /v1/plans": () => new Response("{}", { status: 429 }) });
  const result = await syncLocalWorkout(env(db), local.id, busy.fetchImpl);
  assert.equal(result.status, "error");
  assert.equal(result.destination, "wahoo");
  assert.deepEqual({ ...raw.sqlite.prepare("SELECT status, attempts FROM workout_exports WHERE provider='wahoo'").get() }, { status: "error", attempts: 1 });
  // The plan went in, the workout did not: the next try makes only the workout.
  const half = api({ "POST /v1/workouts": () => new Response("{}", { status: 500 }) });
  assert.equal((await syncLocalWorkout(env(db), local.id, half.fetchImpl)).status, "error");
  const ok = api();
  const done = await syncLocalWorkout(env(db), local.id, ok.fetchImpl);
  assert.deepEqual([done.status, done.destination, done.eventId], ["synced", "wahoo", "7001:8001"]);
  assert.deepEqual(ok.calls.filter(c => c.path.startsWith("/v1/")).map(c => c.method + " " + c.path), ["PUT /v1/plans/7001", "POST /v1/workouts"]);
});

test("a type and calories changed in Aurin stay after the next Wahoo sync", async () => {
  const { db, raw } = setup();
  const e = env(db, { access_token: "a", refresh_token: "r", expires_at: NOW + 3600000, user_id: "55" });
  let name = "Sweet spot";
  const { fetchImpl } = api({ "GET /v1/workouts": u => Response.json({ workouts: u.searchParams.get("page") === "1" ? [workout(1, "2026-10-13T16:00:00Z", { name, workout_type_id: 1 })] : [] }) });
  assert.equal((await syncWahoo(e, { days: 5, fetchImpl, now: NOW })).saved, 1);
  await changeActivityType(e, { id: "wahoo:1", type: "Walk" });
  await setActivityKcal(e, { id: "wahoo:1", kcal: 250 });
  name = "Evening";
  await syncWahoo(e, { days: 5, fetchImpl, now: NOW });
  const p = JSON.parse(rows(raw, "source_family='wahoo'")[0].payload_json);
  assert.deepEqual([p.type, p.aurinType, p.calories, p.aurinKcal, p.aurinKcalDevice, p.name], ["Walk", "Walk", 250, 250, 812, "Evening"]);
});

test("the same ride from Wahoo and Intervals.icu counts once; Wahoo's ride stands over the watch's", async () => {
  const { db, raw } = setup();
  const e = { DB: db, USER_ID: 1, CONNECTED_PROVIDERS: [] };
  const insert = (family, type, id, start, end, payload) => raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(1,?,?,?,?,?,?)").run(family, type, id, start, end, JSON.stringify(payload));
  const w = wahooActivityRow(workout(1, "2026-10-13T16:05:00Z")), w2 = wahooActivityRow(workout(2, "2026-10-12T15:00:00Z", { workout_type_id: 0 }));
  for (const r of [w, w2]) insert("wahoo", "activity", r.external_id, r.start_time, r.end_time, r.payload);
  insert("intervals", "activity", "activity:i1", "2026-10-13T18:05:30", null, { id: "i1", type: "VirtualRide", start_date: "2026-10-13T16:05:30Z", start_date_local: "2026-10-13T18:05:30", moving_time: 4980, elapsed_time: 5100, source: "WAHOO" });
  insert("google-wearables", "exercise", "g1", "2026-10-13T16:03:00Z", "2026-10-13T17:31:00Z", { exercise: { exerciseType: "BIKING", activeDuration: "5280s" } });
  insert("google-wearables", "exercise", "g2", "2026-10-12T15:01:00Z", "2026-10-12T16:24:00Z", { exercise: { exerciseType: "BIKING", activeDuration: "4980s" } });
  await legacy.fetch(new Request("https://internal/sync/match", { method: "POST" }), e, { waitUntil() {} });
  const role = id => raw.sqlite.prepare("SELECT record_role FROM health_datapoints WHERE external_id=?").get(id).record_role;
  assert.deepEqual(["activity:i1", "wahoo:1", "g1", "wahoo:2", "g2"].map(role), ["primary", "duplicate", "duplicate", "primary", "duplicate"]);
  // A ride passed on to Intervals.icu, with the switch on.
  await saveSyncPrefs(db, 1, "intervals", { forward: ["wahoo"] });
  raw.sqlite.prepare("INSERT INTO sync_sends (user_id, activity_key, destination, status, remote_id, payload_json) VALUES (1, 'wahoo:1', 'intervals', 'sent', 'i77', '{\"name\":\"Evening ride\"}')").run();
  // Disconnecting deletes the Wahoo rides; the watch's ride counts again.
  await disconnectWahoo(env(db), { fetchImpl: api().fetchImpl });
  // Aurin's record of the sent ride goes (Wahoo counts its ids as personal data); the switch is off.
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) AS n FROM sync_sends WHERE activity_key = 'wahoo:1'").get().n, 0);
  assert.deepEqual((await readSyncPrefs(db, 1, "intervals")).forward, []);
  assert.equal(rows(raw, "source_family='wahoo'").length, 0);
  assert.equal(role("g2"), "primary");
});

test("Wahoo is offered in Zdroje dat and Synchronizace once its app is registered", async () => {
  const { db } = setup();
  const off = await connectionStatus({ DB: db, USER_ID: 1 });
  assert.equal(off.providers.some(p => p.id === "wahoo"), false);
  const on = await connectionStatus(env(db));
  assert.deepEqual((({ connected, connectUrl }) => ({ connected, connectUrl }))(on.providers.find(p => p.id === "wahoo")), { connected: true, connectUrl: "/oauth/wahoo" });
  const sync = (await syncOverview(env(db))).destinations.find(d => d.id === "wahoo");
  assert.deepEqual([sync.connected, sync.prefs, sync.supports], [true, { pushPlanned: true, pushActivities: false, pullActivities: true, health: [] }, { pushPlanned: true, pushActivities: false, pullActivities: true, health: false }]);
});

test("a failing export waits longer after each try and stops after eight", async () => {
  const { db, raw } = setup();
  const local = await storeLocalEvent(db, { external_id: "manual:retry12345", category: "WORKOUT", name: "Tempo", type: "Ride", start_date_local: "2099-01-01T12:00:00", moving_time: 3600 });
  const broken = api({ "POST /v1/plans": () => new Response("{}", { status: 500 }) });
  await syncLocalWorkout(env(db), local.id, broken.fetchImpl);
  // Just failed: not due yet.
  assert.equal((await retryWahooExports(env(db), { fetchImpl: broken.fetchImpl })).length, 0);
  for (let i = 0; i < 8; i++) {
    raw.sqlite.prepare("UPDATE workout_exports SET updated_at=datetime('now','-7 hours') WHERE provider='wahoo'").run();
    await retryWahooExports(env(db), { fetchImpl: broken.fetchImpl });
  }
  assert.deepEqual({ ...raw.sqlite.prepare("SELECT status, attempts FROM workout_exports WHERE provider='wahoo'").get() }, { status: "failed", attempts: 8 });
  raw.sqlite.prepare("UPDATE workout_exports SET updated_at=datetime('now','-7 hours') WHERE provider='wahoo'").run();
  assert.equal((await retryWahooExports(env(db), { fetchImpl: broken.fetchImpl })).length, 0);
});

test("the plan's step kinds (intensity=) decide Wahoo's warm-up, rests and cool-down", () => {
  const description = "Zaměření: VO2max na trenažéru, 30 min.\n\nWarmup\n- 6m 55% intensity=warmup\n\nMain Set 4x\n- 3m 110% intensity=interval\n- 2m 50% intensity=recovery\n\nCooldown\n- 4m 50% intensity=cooldown";
  const plan = wahooPlan({ type: "VirtualRide", name: "VO2max 4×3", description }, { ftp: 260 });
  assert.equal(plan.header.description, "Zaměření: VO2max na trenažéru, 30 min.");
  assert.deepEqual(plan.intervals.map(i => i.intensity_type || i.intervals.map(x => x.intensity_type).join("/")), ["wu", "map/rest", "cd"]);
  assert.equal(plan.intervals[1].exit_trigger_value, 3);
});

test("a gym session ahead never makes the export retry ask Intervals.icu for the thresholds", async () => {
  const { db } = setup();
  let asked = 0;
  const intervals = async url => { if (String(url).includes("intervals.icu")) asked++; return Response.json({}); };
  const wahoo = api(), fetchImpl = (url, opts) => String(url).includes("intervals.icu") ? intervals(url) : wahoo.fetchImpl(url, opts);
  const e = env(db, undefined, { INTERVALS_API_KEY: "k" });
  await storeLocalEvent(db, { external_id: "manual:gym7654321", category: "WORKOUT", name: "Posilovna", type: "WeightTraining", start_date_local: "2026-10-16T17:00:00", moving_time: 3600 });
  const realFetch = globalThis.fetch;
  globalThis.fetch = intervals;
  try {
    for (let i = 0; i < 3; i++) assert.deepEqual(await retryWahooExports(e, { fetchImpl, now: NOW }), []);
    // Plánované tréninky off: the ride stays in the app, and nothing is asked either.
    await saveSyncPrefs(db, 1, "wahoo", { pushPlanned: false });
    await storeLocalEvent(db, { external_id: "manual:ride7654321", category: "WORKOUT", name: "Zítra", type: "Ride", start_date_local: "2026-10-15T17:00:00", moving_time: 3600 });
    for (let i = 0; i < 2; i++) await retryWahooExports(e, { fetchImpl, now: NOW });
  } finally { globalThis.fetch = realFetch; }
  assert.equal(asked, 0);
});

test("two sends of the same new plan at once make it on Wahoo only once", async () => {
  const { db } = setup();
  const e = env(db);
  const local = await storeLocalEvent(db, { external_id: "manual:twice12345", category: "WORKOUT", name: "Tempo", type: "Ride", start_date_local: "2099-01-01T12:00:00", moving_time: 3600 });
  const { calls, fetchImpl } = api();
  const results = await Promise.all([syncWahooWorkout(e, local.id, { fetchImpl, now: NOW, thresholds: {} }), syncWahooWorkout(e, local.id, { fetchImpl, now: NOW, thresholds: {} })]);
  assert.deepEqual(results.map(r => r.status).sort(), ["pending", "synced"]);
  assert.deepEqual(calls.filter(c => c.method === "POST").map(c => c.path), ["/v1/plans", "/v1/workouts"]);
});

test("the hourly look for a Wahoo ride runs only on a day with a ride planned and nothing from Wahoo yet", async () => {
  const { raw, db } = setup();
  const e = env(db), now = Date.parse("2026-10-26T18:35:00Z");
  const add = (family, type, id, start, payload) => raw.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, start_time, payload_json, record_role) VALUES (1, ?, ?, ?, ?, ?, 'primary')").run(family, type, id, start, JSON.stringify(payload));
  const expected = () => withTimeZone("Europe/Prague", () => wahooRideExpected(e, { now }));
  assert.equal(await expected(), false, "nothing planned");
  add("local", "planned-workout", "planned:local-gym", "2026-10-26T00:00:00", { type: "WeightTraining", name: "Upper body" });
  assert.equal(await expected(), false, "a gym plan does not need Wahoo");
  add("local", "planned-workout", "planned:local-ride", "2026-10-26T00:00:00", { type: "Ride", name: "Recovery with spin-ups" });
  assert.equal(await expected(), true);
  add("wahoo", "activity", "wahoo:1", "2026-10-26T18:16:00", { type: "VirtualRide" });
  assert.equal(await expected(), false, "the ride has come");
});

const z = (ftp, profile = {}) => ({ ftp, profile, powerZones: powerZones(profile, ftp) });
test("the FTP and power zones go to Wahoo as watt tops: Aurin's set is made once, then changed", async () => {
  const { db } = setup();
  const coggan = wahooPowerZones(z(250));
  assert.deepEqual(coggan, {
    "power_zone[ftp]": "250", "power_zone[zone_count]": "7", "power_zone[workout_type_family_id]": "0",
    "power_zone[zone_1]": "138", "power_zone[zone_2]": "188", "power_zone[zone_3]": "225", "power_zone[zone_4]": "263",
    "power_zone[zone_5]": "300", "power_zone[zone_6]": "375", "power_zone[zone_7]": "1250"
  });
  // Fewer zones send fewer fields; more than Wahoo's 7 fold into the top zone.
  const seiler = wahooPowerZones(z(200, { powerZoneModel: "seiler3" }));
  assert.equal(seiler["power_zone[zone_count]"], "3");
  assert.equal(seiler["power_zone[zone_3]"], "1000");
  assert.equal(seiler["power_zone[zone_4]"], undefined);
  const nine = wahooPowerZones(z(200, { powerZoneModel: "custom", powerZoneBounds: [50, 60, 70, 80, 90, 100, 110, 120, 130] }));
  assert.equal(nine["power_zone[zone_count]"], "7");
  assert.equal(nine["power_zone[zone_6]"], "200");
  assert.equal(wahooPowerZones(z(null)), null);

  const first = api({ "GET /v1/power_zones": () => Response.json([]), "POST /v1/power_zones": () => Response.json({ id: 31 }) });
  assert.deepEqual(await writeWahooZones(env(db), z(250), { fetchImpl: first.fetchImpl, now: NOW }), { status: "ok" });
  const made = first.calls.find(c => c.method === "POST" && c.path === "/v1/power_zones");
  assert.equal(made.body["power_zone[zone_4]"], "263");

  const again = api({ "GET /v1/power_zones": () => Response.json([{ id: 31, workout_type_family_id: 0 }]) });
  assert.deepEqual(await writeWahooZones(env(db), z(260), { fetchImpl: again.fetchImpl, now: NOW }), { status: "ok" });
  assert.deepEqual(again.calls.filter(c => c.path.startsWith("/v1/power_zones")).map(c => c.method + " " + c.path), ["GET /v1/power_zones", "PUT /v1/power_zones/31"]);
  assert.equal(again.calls.at(-1).body["power_zone[ftp]"], "260");
  // A set without the cycling family is not Aurin's: left alone, Aurin's own is made.
  const other = api({ "GET /v1/power_zones": () => Response.json([{ id: 32, workout_type_family_id: null }]), "POST /v1/power_zones": () => Response.json({ id: 33 }) });
  await writeWahooZones(env(db), z(260), { fetchImpl: other.fetchImpl, now: NOW });
  assert.equal(other.calls.at(-1).method + " " + other.calls.at(-1).path, "POST /v1/power_zones");

  // Without an FTP nothing goes out; not connected says so.
  const none = api();
  assert.deepEqual(await writeWahooZones(env(db), z(null), { fetchImpl: none.fetchImpl, now: NOW }), { status: "skipped" });
  assert.equal(none.calls.length, 0);
  assert.deepEqual(await writeWahooZones(env(db, null), z(250)), { status: "not-connected" });
});

test("a connection made before power_zones_write is asked to connect again, and stays working", async () => {
  const { db, raw } = setup();
  const e = env(db);
  const health = () => raw.sqlite.prepare("SELECT status FROM sync_status WHERE sync_name='connection_wahoo'").get()?.status ?? null;
  const denied = api({ "GET /v1/power_zones": () => Response.json([]), "POST /v1/power_zones": () => new Response("{}", { status: 403 }) });
  assert.deepEqual(await writeWahooZones(e, z(250), { fetchImpl: denied.fetchImpl, now: NOW }), { status: "needs-permission" });
  assert.notEqual(health(), "broken", "a missing scope does not mark Wahoo broken");
  // A 403 on reading the sets (power_zones_read, granted from the start) is a broken connection.
  const { db: db2, raw: raw2 } = setup();
  const readDenied = api({ "GET /v1/power_zones": () => new Response("{}", { status: 403 }) });
  await writeWahooZones(env(db2), z(250), { fetchImpl: readDenied.fetchImpl, now: NOW });
  assert.equal(raw2.sqlite.prepare("SELECT status FROM sync_status WHERE sync_name='connection_wahoo'").get()?.status, "broken");
  // A refused token (401) still does.
  const expired = api({ "GET /v1/power_zones": () => new Response("{}", { status: 401 }) });
  assert.equal((await writeWahooZones(e, z(250), { fetchImpl: expired.fetchImpl, now: NOW })).status, "error");
  assert.equal(health(), "broken");
});

test("saving zones writes Wahoo only when the FTP or the power zones change and Write to Wahoo is on", async () => {
  const { db } = setup();
  const { handleThresholdApi } = await import("../src/routes-training.js");
  const seen = [], real = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    if (u.hostname === "api.wahooligan.com") { seen.push((opts.method || "GET") + " " + u.pathname); return u.pathname === "/oauth/token" ? Response.json({ access_token: "a2", refresh_token: "r2", expires_in: 7200 }) : Response.json(opts.method ? { id: 5 } : []); }
    return new Response("{}", { status: 404 });
  };
  try {
    const save = async body => {
      const waits = [];
      const url = new URL("https://aurin.health/app/api/training-profile");
      const response = await handleThresholdApi(new Request(url, { method: "POST", headers: { Origin: url.origin }, body: JSON.stringify({ writeIntervals: false, ...body }) }), env(db), { waitUntil: p => waits.push(p) }, url, { signedIn: true }, false);
      assert.equal(response.status, 200);
      await Promise.all(waits);
      return response.json();
    };
    await save({ ftp: 250 });
    assert.ok(seen.includes("POST /v1/power_zones"), seen.join(", "));
    seen.length = 0;
    await save({ ftp: 250, runThresholdPace: 270 });
    assert.deepEqual(seen, [], "a saved pace sends nothing to Wahoo");
    const changed = await save({ ftp: 250, runThresholdPace: 270, powerZoneModel: "five" });
    assert.ok(seen.includes("POST /v1/power_zones"));
    assert.deepEqual([changed.wahoo, changed.wahooConnected], [{ status: "ok" }, true]);
    // "Write to Wahoo" off: a changed FTP stays in Aurin.
    seen.length = 0;
    const off = await save({ ftp: 260, powerZoneModel: "five", writeWahoo: false });
    assert.deepEqual([seen, off.wahoo], [[], null]);
    // Saved again after Wahoo refused: written without a change.
    const again = await save({ ftp: 260, powerZoneModel: "five", wahooAgain: true });
    assert.ok(seen.includes("POST /v1/power_zones"));
    assert.equal(again.wahoo.status, "ok");
  } finally { globalThis.fetch = real; }
});

test("a Wahoo FTP test ride without laps is measured from its FIT curve; Save respects both switches", async () => {
  const { db, raw } = setup();
  const { thresholdCheckState } = await import("../src/threshold-check-state.js");
  const { saveCheck } = await import("../src/threshold-check.js");
  const { handleThresholdApi } = await import("../src/routes-training.js");
  const { localToday } = await import("../src/user-time.js");
  const today = localToday();
  const e = env(db);
  // A short ride before the test is not the test: asked for, and the check waits for the test ride.
  raw.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, sample_time, start_time, end_time, payload_json) VALUES (1,'wahoo','activity','wahoo:76',?,?,?,?)").run(today + "T06:00:00", today + "T06:00:00", today + "T06:30:00", JSON.stringify({ id: "wahoo:76", type: "Ride", moving_time: 1800, start_date_local: today + "T06:00:00" }));
  await saveCheck(db, "ride", { status: "scheduled", testId: "test-ride-ftp20", testDate: today });
  const before = await thresholdCheckState(e, { waitUntil() {} }, today);
  assert.deepEqual([before.results.length, before.manual.map(m => m.sport)], [0, ["ride"]]);
  const payload = { id: "wahoo:77", type: "Ride", name: "FTP test", moving_time: 3600, icu_average_watts: 220, start_date_local: today + "T07:00:00" };
  raw.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, sample_time, start_time, end_time, payload_json) VALUES (1,'wahoo','activity','wahoo:77',?,?,?,?)").run(today + "T07:00:00", today + "T07:00:00", today + "T08:00:00", JSON.stringify(payload));
  const time = [], watts = [];
  for (let t = 0; t <= 3600; t += 2) { time.push(t); watts.push(t >= 1200 && t < 2400 ? 280 : 140); }
  raw.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, start_time, end_time, payload_json) VALUES (1,'wahoo','activity-streams','wahoo:77',?,?,?)").run(today + "T07:00:00", today + "T08:00:00", JSON.stringify({ streams: [{ type: "time", data: time }, { type: "watts", data: watts }] }));
  const state = await thresholdCheckState(e, { waitUntil() {} }, today);
  assert.deepEqual(state.results.map(r => [r.sport, r.result.ftp, r.result.power20, r.result.fromCurve]), [["ride", 266, 280, true]]);
  assert.deepEqual(state.connected, { intervals: false, wahoo: true });

  // Save with both switches off: Wahoo gets nothing (Intervals.icu is not connected here).
  const seen = [], real = globalThis.fetch;
  globalThis.fetch = async (url, opts = {}) => { const u = new URL(url); seen.push(u.hostname + " " + (opts.method || "GET") + " " + u.pathname); return Response.json([]); };
  try {
    const url = new URL("https://aurin.health/app/api/threshold-check"), waits = [];
    const response = await handleThresholdApi(new Request(url, { method: "POST", headers: { Origin: url.origin }, body: JSON.stringify({ action: "apply", sport: "ride", values: { ftp: 266 }, writeIntervals: false, writeWahoo: false }) }), e, { waitUntil: p => waits.push(p) }, url, { signedIn: true }, false);
    assert.equal(response.status, 200);
    await Promise.all(waits);
    assert.deepEqual(seen.filter(x => x.includes("power_zones")), []);
    // With Intervals.icu connected, "Write to Intervals.icu" decides as in Nastavení → Zóny.
    globalThis.fetch = async (url, opts = {}) => {
      const u = new URL(url); seen.push(u.hostname + " " + (opts.method || "GET") + " " + u.pathname);
      return u.pathname === "/api/v1/athlete/0" ? Response.json({ id: "i1", sportSettings: [{ id: 5, types: ["Ride"] }] }) : Response.json({});
    };
    const withIcu = { ...e, INTERVALS_API_KEY: "k" };
    const apply = async writeIntervals => {
      seen.length = 0;
      const response = await handleThresholdApi(new Request(url, { method: "POST", headers: { Origin: url.origin }, body: JSON.stringify({ action: "apply", sport: "ride", values: { ftp: 266 }, writeIntervals, writeWahoo: false }) }), withIcu, { waitUntil: p => waits.push(p) }, url, { signedIn: true }, false);
      assert.equal(response.status, 200);
      return seen.filter(x => x.startsWith("intervals.icu PUT"));
    };
    assert.deepEqual(await apply(false), []);
    assert.equal((await apply(true)).length, 1);
  } finally { globalThis.fetch = real; }
});

test("a refresh Wahoo refuses (a Sandbox connection after the switch to Production) shows Reconnect; no answer does not", async () => {
  const health = raw => raw.sqlite.prepare("SELECT status FROM sync_status WHERE sync_name='connection_wahoo'").get()?.status ?? null;
  const due = { access_token: "old", refresh_token: "r", expires_at: 1, user_id: "55" };
  const { db, raw } = setup();
  const refused = api({ "POST /oauth/token": () => Response.json({ error: "invalid_grant" }, { status: 400 }) });
  assert.equal((await syncWahoo(env(db, due), { days: 5, fetchImpl: refused.fetchImpl, now: NOW })).status, "error");
  assert.equal(health(raw), "broken");
  // Wahoo not answering is an outage, not a broken connection.
  const { db: db2, raw: raw2 } = setup();
  const offline = async () => { throw new TypeError("fetch failed"); };
  assert.equal((await syncWahoo(env(db2, due), { days: 5, fetchImpl: offline, now: NOW })).status, "error");
  assert.notEqual(health(raw2), "broken");
});

test("the coach's Vrátit takes a sent plan off Wahoo, keeps it in the app and no retry sends it again", async () => {
  const { db, raw } = setup();
  const e = env(db);
  const local = await storeLocalEvent(db, { external_id: "pfd-library:ss:2026-10-16", category: "WORKOUT", name: "Sweet spot", type: "Ride", start_date_local: "2026-10-16T00:00:00", moving_time: 3600, description: "- 60m 70%" });
  const { calls, fetchImpl } = api();
  await syncWahooWorkout(e, local.id, { fetchImpl, now: NOW, thresholds: { ftp: 260 } });
  assert.deepEqual(await removeWahooWorkout(e, local.id, { fetchImpl, now: NOW }), { status: "removed" });
  assert.deepEqual(calls.slice(2).map(c => c.method + " " + c.path), ["DELETE /v1/workouts/8001", "DELETE /v1/plans/7001"]);
  assert.equal(raw.sqlite.prepare("SELECT status FROM local_workouts WHERE id=?").get(local.id).status, "scheduled");
  await retryWahooExports(e, { fetchImpl, now: NOW, thresholds: { ftp: 260 } });
  assert.equal((await syncWahooWorkout(e, local.id, { fetchImpl, now: NOW })).status, "off");
  assert.equal(calls.length, 4, "nothing went out again");
  assert.equal((await syncWahooWorkout(e, local.id, { fetchImpl, now: NOW, force: true, thresholds: { ftp: 260 } })).status, "synced", "Send again puts it back");
});
