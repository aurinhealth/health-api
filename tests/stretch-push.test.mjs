import test from "node:test";
import assert from "node:assert/strict";
import { freshActivity, stretchNudge, stretchPush } from "../src/stretch-push.js";
import { updateAthleteState } from "../src/athlete-state.js";
import { privateAlert } from "../src/push.js";
import { createD1 } from "./helpers/d1.mjs";
import { withLang, withUnits } from "../src/lang.js";
import { withTimeZone } from "../src/user-time.js";

const DATE = "2026-12-21";
const at = time => Date.parse(DATE + "T" + time + ":00Z");
const iso = ms => new Date(ms).toISOString().slice(0, 19);
const ride = ({ id = "activity:1", type = "Run", start = "10:00", minutes = 52, distance = 10200 } = {}) => ({
  source_family: "intervals", data_type: "activity", external_id: id, start_time: DATE + "T" + start + ":00", end_time: iso(at(start) + minutes * 60000),
  payload_json: JSON.stringify({ type, start_date: DATE + "T" + start + ":00Z", start_date_local: DATE + "T" + start + ":00", moving_time: minutes * 60, elapsed_time: minutes * 60, ...(distance ? { distance } : {}) })
});
const todayWith = (sport = "run", plan = [], minutes = 6) => ({ plan: [{ kind: "workout", sport, status: "done" }, ...plan], sportRoutines: { [sport]: { stretching: { minutes, items: [] } } } });
const run = { key: "intervals:activity:1", sport: "run", minutes: 52, meters: 10200 };
const en = fn => withLang("en", () => withUnits("metric", () => withTimeZone("UTC", fn)));

test("a ride, run or swim of 30 minutes counts for two hours after its end", () => en(() => {
  assert.deepEqual(freshActivity([ride()], at("11:00")), run);
  assert.equal(freshActivity([ride()], at("12:51"))?.sport, "run");
  assert.equal(freshActivity([ride()], at("12:53")), null);
  assert.equal(freshActivity([ride({ minutes: 29 })], at("10:40")), null);
  assert.equal(freshActivity([ride({ type: "WeightTraining" })], at("11:00")), null);
  assert.equal(freshActivity([ride({ type: "Walk" })], at("11:00")), null);
  // Still going, or a clock ahead: not over yet.
  assert.equal(freshActivity([ride()], at("10:30")), null);
  // A brick: the last one.
  assert.equal(freshActivity([ride({ id: "activity:2", type: "Ride", start: "08:50", minutes: 60 }), ride()], at("11:00")).sport, "run");
}));

test("a watch's exercise gives the same", () => en(() => {
  const row = { source_family: "apple-health", data_type: "exercise", external_id: "apple:1", start_time: DATE + "T10:00:00Z", end_time: DATE + "T10:45:00Z",
    payload_json: JSON.stringify({ exercise: { exerciseType: "SWIMMING_POOL", activeDuration: "2700s", metricsSummary: { distanceMillimeters: 1550000 } } }) };
  assert.deepEqual(freshActivity([row], at("11:00")), { key: "apple-health:apple:1", sport: "swim", minutes: 45, meters: 1550 });
}));

test("the text names what was done and how long the stretch takes", () => {
  en(() => {
    assert.deepEqual(stretchNudge(run, todayWith()), { sport: "run", title: "Stretch after the run", body: "10.2 km in 52 min. Ready for a 6 min stretch?" });
    assert.equal(stretchNudge({ ...run, sport: "swim", meters: 1550 }, todayWith("swim")).body, "1550 m in 52 min. Ready for a 6 min stretch?");
    assert.equal(stretchNudge({ ...run, sport: "ride", minutes: 95, meters: null }, todayWith("ride")).body, "Done in 1 h 35 min. Ready for a 6 min stretch?");
  });
  withLang("en", () => withUnits("imperial", () => assert.match(stretchNudge(run, todayWith()).body, /^6\.3 mi in 52 min\./)));
  withLang("cs", () => assert.equal(stretchNudge(run, todayWith()).body, "10,2 km za 52 min. Dáš si 6 min protažení?"));
});

test("the stretch is the one after the workout that synced, as Today's row has it", () => en(() => {
  const both = { plan: [], sportRoutines: { ride: { stretching: { minutes: 5 } }, run: { stretching: { minutes: 6 } } } };
  assert.deepEqual(stretchNudge(run, both), { sport: "run", title: "Stretch after the run", body: "10.2 km in 52 min. Ready for a 6 min stretch?" });
  assert.match(stretchNudge({ ...run, sport: "ride" }, both).body, /Ready for a 5 min stretch/);
}));

test("a plan ticked off before its planned time sends nothing at that time", () => en(() => {
  const local = created_at => ({ ...ride(), source_family: "local", created_at });
  assert.equal(freshActivity([local(DATE + " 08:00:00")], at("11:00")), null);
  assert.equal(freshActivity([local(DATE + " 10:53:00")], at("11:00"))?.sport, "run");
}));

test("nothing when the sport's stretching is off or more training is ahead", () => en(() => {
  assert.equal(stretchNudge(run, todayWith("ride")), null);
  assert.equal(stretchNudge(run, { plan: [], sportRoutines: { run: { warmup: { minutes: 5 } } } }), null);
  assert.equal(stretchNudge(run, { plan: [] }), null);
  assert.equal(stretchNudge(run, todayWith("run", [{ kind: "workout", status: "planned" }])), null);
}));

async function setup(rows = [ride()]) {
  const db = createD1(); db.userId = 1;
  db.sqlite.exec(`CREATE TABLE push_log (user_id INTEGER NOT NULL, kind TEXT NOT NULL, local_date TEXT NOT NULL, PRIMARY KEY(user_id,kind,local_date));
    CREATE TABLE health_datapoints (user_id INTEGER, source_family TEXT, data_type TEXT, external_id TEXT, sample_time TEXT, start_time TEXT, end_time TEXT, payload_json TEXT, record_role TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  for (const r of rows) await db.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json,record_role) VALUES(?,?,?,?,?,?,?,?)").bind(r.user || 1, r.source_family, r.data_type, r.external_id, r.start_time, r.end_time, r.payload_json, r.role || null).run();
  const sent = [], reads = [];
  const go = (options = {}) => en(() => stretchPush(db, { state: { status: "active", notify: { stretch: true } }, date: DATE, now: at("11:00"), allowed: async () => true,
    today: async () => { reads.push(1); return todayWith(); }, send: async nudge => { sent.push(nudge); return 1; }, ...options }));
  return { db, sent, reads, go };
}

test("sent once a day, and Today is read once per activity", async () => {
  const { sent, reads, go } = await setup();
  assert.equal((await go()).sent, 1);
  assert.equal((await go()).reason, "already-sent");
  assert.equal(sent.length, 1); assert.equal(reads.length, 1);
  assert.equal(sent[0].sport, "run");
});

test("an activity with nothing to offer leaves the day open for the next one", async () => {
  const { sent, reads, go } = await setup();
  const later = { today: async () => { reads.push(1); return todayWith("run", [{ kind: "workout", status: "planned" }]); } };
  assert.equal((await go(later)).reason, "nothing-to-offer");
  assert.equal((await go(later)).reason, "seen");
  assert.equal(reads.length, 1); assert.equal(sent.length, 0);
});

test("off: no switch from the app, turned off, paused, no Pro, another user's or a duplicate activity", async () => {
  const { go } = await setup();
  assert.equal((await go({ state: { status: "active", notify: { coach: true } } })).reason, "off");
  assert.equal((await go({ state: { status: "active", notify: { stretch: false } } })).reason, "off");
  assert.equal((await go({ state: { status: "active", notify: { stretch: true, coach: false } } })).reason, "off");
  assert.equal((await go({ state: { status: "sick", notify: { stretch: true } } })).reason, "off");
  assert.equal((await go({ allowed: async () => false })).reason, "no-pro");
  assert.equal((await (await setup([{ ...ride(), user: 2 }])).go()).reason, "no-activity");
  assert.equal((await (await setup([{ ...ride(), role: "duplicate" }])).go()).reason, "no-activity");
});

test("not delivered or Today not read: a later run tries again", async () => {
  const { sent, go } = await setup();
  assert.equal((await go({ today: async () => { throw new Error("down"); } })).reason, "no-today");
  assert.equal((await go({ today: async () => ({ plan: [], unavailable: ["training"] }) })).reason, "no-today");
  assert.equal((await go({ today: async () => ({ plan: [], routinesUnread: true }) })).reason, "no-today");
  assert.equal((await go({ send: async () => 0 })).sent, 0);
  assert.equal((await go()).sent, 1);
  assert.equal(sent.length, 1);
});

test("the switch is stored, and hidden values say nothing about the workout", async () => {
  const db = createD1(); db.userId = 1;
  assert.equal((await updateAthleteState(db, { notify: { stretch: true } })).notify.stretch, true);
  en(() => assert.deepEqual(privateAlert("stretch"), { title: "Stretching", body: "Time for a short stretch." }));
});
