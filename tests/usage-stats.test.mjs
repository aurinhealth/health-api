import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { noteRequest, usageReport, usageStatements, forgetOldUsage, forgetSeen, NAMES } from "../src/usage-stats.js";

function setup() {
  forgetSeen();
  const db = createD1();
  db.sqlite.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
  db.sqlite.exec("CREATE TABLE user_consents (user_id INTEGER NOT NULL, kind TEXT NOT NULL, version TEXT NOT NULL, granted_at TEXT NOT NULL, withdrawn_at TEXT, PRIMARY KEY (user_id, kind))");
  db.sqlite.exec(readFileSync(new URL("../migrations/0041_usage_stats.sql", import.meta.url), "utf8"));
  db.sqlite.exec("INSERT INTO users (id, email, created_at) VALUES (1, 'a@x', '2026-11-02 10:00:00'), (2, 'b@x', '2026-11-04 10:00:00')");
  return db;
}
const counts = db => db.sqlite.prepare("SELECT day, name, users FROM usage_counts ORDER BY day, name").all().map(r => ({ ...r }));
const retention = db => db.sqlite.prepare("SELECT cohort_week, day_n, users FROM usage_retention ORDER BY cohort_week, day_n").all().map(r => ({ ...r }));
const share = (db, id, on) => db.batch(usageStatements(db, id, on, "2026-11-01T00:00:00Z"));
const user = id => ({ id, email: `${id}@x` });
const day = iso => new Date(`${iso}T12:00:00Z`);

test("each told account adds one per name and day, however many requests", async () => {
  const db = setup();
  await share(db, 1, true); await share(db, 2, true);
  for (let i = 0; i < 3; i++) await noteRequest(db, null, user(1), "GET", "/app/api/today", day("2026-11-03"));
  await noteRequest(db, null, user(2), "GET", "/app/api/today", day("2026-11-04"));
  await noteRequest(db, null, user(1), "POST", "/app/api/assistant", day("2026-11-03"));
  // A restarted server (empty memory) still counts the account once.
  forgetSeen();
  await noteRequest(db, null, user(1), "GET", "/app/api/today", day("2026-11-03"));
  // A cycle page counts only as an active day, never by its name.
  await noteRequest(db, null, user(1), "GET", "/app/api/cycle", day("2026-11-09"));
  assert.deepEqual(counts(db), [
    { day: "2026-11-03", name: "active", users: 1 }, { day: "2026-11-03", name: "coach", users: 1 }, { day: "2026-11-03", name: "today", users: 1 },
    { day: "2026-11-04", name: "active", users: 1 }, { day: "2026-11-04", name: "today", users: 1 },
    { day: "2026-11-09", name: "active", users: 1 }
  ]);
  // Returns: days since sign-up per sign-up week (Monday 2026-11-02).
  assert.deepEqual(retention(db), [
    { cohort_week: "2026-11-02", day_n: 0, users: 1 }, { cohort_week: "2026-11-02", day_n: 1, users: 1 }, { cohort_week: "2026-11-02", day_n: 7, users: 1 }
  ]);
  assert.equal(db.sqlite.prepare("SELECT last_day FROM usage_users WHERE user_id = 1").get().last_day, "2026-11-09");
});

test("an account the app has not told yet (older app) is not counted", async () => {
  const db = setup();
  await noteRequest(db, null, user(1), "GET", "/app/api/today", day("2026-11-05"));
  assert.deepEqual(counts(db), []);
});

test("Share usage data off: nothing more is counted and the day is forgotten; the owner and App Review never are", async () => {
  const db = setup();
  await share(db, 1, true);
  await noteRequest(db, null, user(1), "GET", "/app/api/today", day("2026-11-05"));
  await share(db, 1, false);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS n FROM usage_users").get().n, 0);
  await noteRequest(db, null, user(1), "GET", "/app/api/training", day("2026-11-06"));
  await share(db, 2, true);
  await noteRequest(db, null, { ...user(2), isOwner: true }, "GET", "/app/api/today", day("2026-11-05"));
  await noteRequest(db, null, { ...user(2), isReview: true }, "GET", "/app/api/today", day("2026-11-05"));
  assert.deepEqual(counts(db).map(r => `${r.day} ${r.name} ${r.users}`), ["2026-11-05 active 1", "2026-11-05 today 1"]);
});

test("names fit the day mask and say nothing about health", () => {
  assert.ok(NAMES.length <= 31);
  for (const name of NAMES) assert.doesNotMatch(name, /cycle|journal|pause|sleep|weight|metric|illness|injury|sex/);
});

test("the owner's report hides cells under 10 accounts; cleanup after 180 days", async () => {
  const db = setup();
  db.sqlite.exec("INSERT INTO usage_counts VALUES ('2026-11-10', 'active', 12), ('2026-11-10', 'today', 3)");
  db.sqlite.exec("INSERT INTO usage_retention VALUES ('2026-11-02', 0, 11), ('2026-11-02', 1, 4)");
  await share(db, 2, false);
  const report = await usageReport(db, { days: 30, now: day("2026-11-13") });
  assert.deepEqual(report.counts, [{ day: "2026-11-10", name: "active", users: 12 }, { day: "2026-11-10", name: "today", users: null }]);
  assert.deepEqual(report.retention, [{ cohort: "2026-11-02", size: 11, d1: null, d7: null, d30: null }]);
  assert.equal(report.sharingOff, null);
  await forgetOldUsage(db, day("2027-05-10"));
  assert.deepEqual(counts(db), []);
  assert.deepEqual(retention(db), []);
});
