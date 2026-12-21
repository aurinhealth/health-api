import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { saveAppleHealth } from "../src/apple-health.js";
import { resolveSources, saveSourcePriority, readSourcePriority, priorityChoices } from "../src/source-priority.js";
import { connectionStatus } from "../src/connections.js";

const schema = readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8");
function setup() {
  const raw = createD1();
  raw.sqlite.exec(schema);
  return { raw, db: scopedDb(raw, 1) };
}
const NOW = Date.parse("2026-10-12T12:00:00Z");
const day = n => new Date(Date.parse("2026-10-12T12:00:00Z") - n * 86400000).toISOString().slice(0, 10);
const insert = (raw, family, type, id, { sample = null, start = null, end = null, value = null, payload = {} } = {}) =>
  raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,start_time,end_time,value_numeric,payload_json) VALUES(1,?,?,?,?,?,?,?,?)")
    .run(family, type, id, sample, start, end, value, JSON.stringify(payload));
const role = (raw, family, id) => raw.sqlite.prepare("SELECT record_role FROM health_datapoints WHERE source_family=? AND external_id=?").get(family, id).record_role;
// The Fitbit worn every night and all day; the watch only on some days.
function fitbitEveryDay(raw, days = 10) {
  for (let i = 0; i < days; i++) {
    const d = day(i), prev = day(i + 1);
    insert(raw, "google-wearables", "sleep", "gs" + d, { start: prev + "T22:00:00Z", end: d + "T06:00:00Z" });
    insert(raw, "google-wearables", "daily-resting-heart-rate", "grhr" + d, { sample: d, value: 50 });
    insert(raw, "google-wearables", "time-in-heart-rate-zone", "gz" + d, { start: d + "T00:00:00Z", end: d + "T23:00:00Z", value: 1380 });
  }
}

test("the night stays with the device worn most nights; the watch fills only nights it missed", async () => {
  const { raw, db } = setup();
  fitbitEveryDay(raw);
  // The watch worn in the day: a resting heart rate on two days, one of them a day the Fitbit lacks.
  insert(raw, "apple-health", "daily-resting-heart-rate", "arhr" + day(0), { sample: day(0), value: 58 });
  insert(raw, "apple-health", "daily-resting-heart-rate", "arhr" + day(20), { sample: day(20), value: 57 });
  await resolveSources(db, 1, { since: day(30), now: NOW });
  assert.equal(role(raw, "apple-health", "arhr" + day(0)), "duplicate", "Fitbit is the home source of the night");
  assert.equal(role(raw, "google-wearables", "grhr" + day(0)), "primary");
  assert.equal(role(raw, "apple-health", "arhr" + day(20)), "primary", "a day only the watch has is kept");
  // Running again changes nothing.
  assert.equal(await resolveSources(db, 1, { since: day(30), now: NOW }), 0);
});

test("steps are merged hour by hour: the home device's hours, the other one's where it has none", async () => {
  const { raw, db } = setup();
  fitbitEveryDay(raw);
  insert(raw, "google-wearables", "steps", "g08", { start: day(0) + "T08:00:00Z", end: day(0) + "T08:01:00Z", value: 900 });
  // The phone (and the watch for two hours a day) send hourly steps and the hours worn.
  await saveAppleHealth(db, 1, { records: [
    { type: "steps", id: "a08", start: day(0) + "T08:00:00Z", end: day(0) + "T09:00:00Z", value: 700 },
    { type: "steps", id: "a14", start: day(0) + "T14:00:00Z", end: day(0) + "T15:00:00Z", value: 400 },
    { type: "daily-wear-hours", id: "wear:" + day(0), date: day(0), value: 2 }
  ] }, { now: NOW });
  assert.equal(role(raw, "apple-health", "apple:a08"), "duplicate", "both measured 8 o'clock: the Fitbit, worn longer, counts");
  assert.equal(role(raw, "google-wearables", "g08"), "primary");
  assert.equal(role(raw, "apple-health", "apple:a14"), "primary", "the hour without the Fitbit comes from the phone");
});

test("the hour a device was swapped goes to the one that counted most of it; energy follows the steps", async () => {
  const { raw, db } = setup();
  fitbitEveryDay(raw);
  // 17:01 the Fitbit (home) comes off and the watch goes on: 30 Fitbit steps, 1,200 on the watch.
  insert(raw, "google-wearables", "steps", "g17", { start: day(0) + "T17:00:00Z", end: day(0) + "T17:01:00Z", value: 30 });
  insert(raw, "google-wearables", "active-energy-burned", "ge17", { start: day(0) + "T17:00:00Z", end: day(0) + "T17:01:00Z", value: 40 });
  // Both worn all of 9 o'clock: close counts, the home device keeps the hour.
  insert(raw, "google-wearables", "steps", "g09", { start: day(0) + "T09:00:00Z", end: day(0) + "T09:30:00Z", value: 1000 });
  await saveAppleHealth(db, 1, { records: [
    { type: "steps", id: "a17", start: day(0) + "T17:00:00Z", end: day(0) + "T18:00:00Z", value: 1200 },
    { type: "active-energy-burned", id: "e17", start: day(0) + "T17:00:00Z", end: day(0) + "T18:00:00Z", value: 20 },
    { type: "steps", id: "a09", start: day(0) + "T09:00:00Z", end: day(0) + "T10:00:00Z", value: 1150 },
    { type: "daily-wear-hours", id: "wear:" + day(0), date: day(0), value: 2 }
  ] }, { now: NOW });
  assert.equal(role(raw, "apple-health", "apple:a17"), "primary", "the watch counted most of 17 o'clock");
  assert.equal(role(raw, "google-wearables", "g17"), "duplicate");
  assert.equal(role(raw, "apple-health", "apple:e17"), "primary", "the hour's energy comes from the same device as its steps");
  assert.equal(role(raw, "google-wearables", "ge17"), "duplicate");
  assert.equal(role(raw, "google-wearables", "g09"), "primary", "worn side by side, the home device keeps the hour");
  assert.equal(role(raw, "apple-health", "apple:a09"), "duplicate");
  assert.equal(await resolveSources(db, 1, { since: day(30), now: NOW }), 0, "running again changes nothing");
  assert.equal(await resolveSources(db, 1, { types: ["active-energy-burned"], since: day(30), now: NOW }), 0, "a sync of energy alone keeps the steps' choice");
  assert.equal(role(raw, "apple-health", "apple:e17"), "primary");
});

test("a chosen source wins where it has data and the choice can go back to automatic", async () => {
  const { raw, db } = setup();
  fitbitEveryDay(raw);
  insert(raw, "apple-health", "daily-resting-heart-rate", "arhr" + day(0), { sample: day(0), value: 58 });
  await resolveSources(db, 1, { since: day(30), now: NOW });
  assert.equal(role(raw, "apple-health", "arhr" + day(0)), "duplicate");
  const saved = await saveSourcePriority(db, 1, { night: "apple" }, { now: NOW });
  assert.deepEqual(saved.priority, { night: "apple", day: "auto" });
  assert.equal(role(raw, "apple-health", "arhr" + day(0)), "primary");
  assert.equal(role(raw, "google-wearables", "grhr" + day(0)), "duplicate");
  assert.equal(role(raw, "google-wearables", "grhr" + day(1)), "primary", "a night the watch did not measure keeps the Fitbit");
  await saveSourcePriority(db, 1, { night: "auto" }, { now: NOW });
  assert.equal(role(raw, "apple-health", "arhr" + day(0)), "duplicate");
  assert.equal((await saveSourcePriority(db, 1, { day: "ultrahuman" })).code, 400, "the ring has no day data");
  assert.deepEqual(await readSourcePriority(db, 1), { night: "auto", day: "auto" });
  assert.deepEqual((await connectionStatus({ DB: db, USER_ID: 1 })).priority, { night: "auto", day: "auto" });
});

test("the choices offered follow the connected sources", () => {
  assert.deepEqual(priorityChoices(["google", "apple", "intervals"]), { night: ["google", "apple"], day: ["google", "apple"] });
  assert.deepEqual(priorityChoices(["ultrahuman", "apple"]), { night: ["ultrahuman", "apple"], day: ["apple"] });
});

test("an evening nap from the band stays when the watch's night wins the day", async () => {
  const { raw, db } = setup();
  const sleep = (family, id, start, end, nap) => raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(1,?,'sleep',?,?,?,?)")
    .run(family, id, start, end, JSON.stringify({ sleep: { interval: { startTime: start, endTime: end }, metadata: { nap } } }));
  // The watch every night, the band only some: the watch is home.
  for (let i = 0; i < 10; i++) sleep("apple-health", "an" + i, day(i + 1) + "T22:00:00Z", day(i) + "T05:00:00Z", false);
  sleep("google-wearables", "gn", day(1) + "T22:00:00Z", day(0) + "T05:00:00Z", false);
  sleep("google-wearables", "gnap", day(0) + "T17:26:00Z", day(0) + "T18:53:00Z", true);
  await resolveSources(db, 1, { since: day(30), now: NOW });
  assert.equal(role(raw, "google-wearables", "gn"), "duplicate", "the night is the watch's");
  assert.equal(role(raw, "apple-health", "an0"), "primary");
  assert.equal(role(raw, "google-wearables", "gnap"), "primary", "the nap only the band measured is kept");
  // Both measured the nap: the home device's copy counts, once.
  sleep("apple-health", "anap", day(0) + "T17:30:00Z", day(0) + "T18:50:00Z", true);
  await resolveSources(db, 1, { since: day(30), now: NOW });
  assert.equal(role(raw, "apple-health", "anap"), "primary");
  assert.equal(role(raw, "google-wearables", "gnap"), "duplicate");
  assert.equal(await resolveSources(db, 1, { since: day(30), now: NOW }), 0);
});

// D1 rows read (2026-10-30): the 30-day history read ~60 k zone-minute rows on
// every Google sync. It is read only when a key has two sources, and the sync
// keeps it an hour.
test("the history behind the home source is read only when two sources meet, and kept an hour for the sync", async () => {
  const { raw } = setup();
  fitbitEveryDay(raw);
  let reads = 0;
  const counted = scopedDb({ ...raw, prepare: sql => { if (/\/ 60\.0 h FROM health_datapoints/.test(sql)) reads++; return raw.prepare(sql); } }, 1);
  await resolveSources(counted, 1, { types: ["time-in-heart-rate-zone"], since: day(2), now: NOW, cacheHistory: true });
  assert.equal(reads, 0, "Google alone: nothing to choose between");
  insert(raw, "apple-health", "time-in-heart-rate-zone", "az" + day(1), { start: day(1) + "T00:00:00Z", end: day(1) + "T02:00:00Z", value: 120 });
  await resolveSources(counted, 1, { types: ["time-in-heart-rate-zone"], since: day(2), now: NOW, cacheHistory: true });
  assert.equal(reads, 1);
  assert.equal(role(raw, "apple-health", "az" + day(1)), "duplicate", "the Fitbit is the home source of the day");
  await resolveSources(counted, 1, { types: ["time-in-heart-rate-zone"], since: day(2), now: NOW + 60000, cacheHistory: true });
  assert.equal(reads, 1, "the next sync within the hour reuses it");
  await resolveSources(counted, 1, { types: ["time-in-heart-rate-zone"], since: day(2), now: NOW + 2 * 3600000, cacheHistory: true });
  assert.equal(reads, 2);
  await resolveSources(counted, 1, { types: ["time-in-heart-rate-zone"], since: day(2), now: NOW + 2 * 3600000 });
  assert.equal(reads, 3, "other callers read it fresh");
});

test("a fragment from the home device gives way to another device's full night; its HRV stays home", async () => {
  const { raw, db } = setup();
  // The Fitbit holds the nights; this morning it caught only 50 minutes.
  for (let i = 1; i < 10; i++) insert(raw, "google-wearables", "sleep", "gs" + day(i), { start: day(i + 1) + "T22:00:00Z", end: day(i) + "T06:00:00Z" });
  insert(raw, "google-wearables", "sleep", "gs" + day(0), { start: day(0) + "T05:10:00Z", end: day(0) + "T06:00:00Z" });
  insert(raw, "google-wearables", "daily-resting-heart-rate", "grhr" + day(0), { sample: day(0), value: 50 });
  // The watch recorded the whole night.
  insert(raw, "apple-health", "sleep", "as" + day(0), { start: day(1) + "T22:30:00Z", end: day(0) + "T06:05:00Z" });
  insert(raw, "apple-health", "daily-resting-heart-rate", "arhr" + day(0), { sample: day(0), value: 56 });
  await resolveSources(db, 1, { since: day(30), now: NOW });
  assert.equal(role(raw, "apple-health", "as" + day(0)), "primary", "the longest night counts");
  assert.equal(role(raw, "google-wearables", "gs" + day(0)), "duplicate");
  assert.equal(role(raw, "google-wearables", "grhr" + day(0)), "primary", "the night's resting HR stays with the home device");
  // A chosen source still wins with its fragment.
  await saveSourcePriority(db, 1, { night: "google" });
  await resolveSources(db, 1, { since: day(30), now: NOW });
  assert.equal(role(raw, "google-wearables", "gs" + day(0)), "primary");
});

test("a night counts by its minutes asleep: 3:10 in bed with 40 minutes awake is short", async () => {
  const { raw, db } = setup();
  for (let i = 1; i < 10; i++) insert(raw, "google-wearables", "sleep", "gs" + day(i), { start: day(i + 1) + "T22:00:00Z", end: day(i) + "T06:00:00Z" });
  insert(raw, "google-wearables", "sleep", "gs" + day(0), { start: day(0) + "T02:50:00Z", end: day(0) + "T06:00:00Z", payload: { sleep: { summary: { minutesAwake: 40 } } } });
  insert(raw, "apple-health", "sleep", "as" + day(0), { start: day(1) + "T22:30:00Z", end: day(0) + "T06:05:00Z" });
  await resolveSources(db, 1, { since: day(30), now: NOW });
  assert.equal(role(raw, "apple-health", "as" + day(0)), "primary");
  assert.equal(role(raw, "google-wearables", "gs" + day(0)), "duplicate");
});

test("two copies of one night on both sides of UTC midnight are one night of the user's day", async () => {
  const { withTimeZone } = await import("../src/user-time.js");
  const { raw, db } = setup();
  // Tokyo: UTC midnight is 9:00. The band ends the sleep at 8:50, the watch at 9:10.
  for (let i = 1; i < 10; i++) insert(raw, "google-wearables", "sleep", "gs" + i, { start: day(i + 1) + "T15:00:00Z", end: day(i + 1) + "T22:00:00Z" });
  insert(raw, "google-wearables", "sleep", "g", { start: day(1) + "T16:00:00Z", end: day(1) + "T23:50:00Z" });
  insert(raw, "apple-health", "sleep", "a", { start: day(1) + "T16:00:00Z", end: day(0) + "T00:10:00Z" });
  await withTimeZone("Asia/Tokyo", () => resolveSources(db, 1, { since: day(30), now: NOW }));
  assert.equal(role(raw, "google-wearables", "g"), "primary");
  assert.equal(role(raw, "apple-health", "a"), "duplicate");
  // A later upload that reaches back only to the watch's UTC day still sees both.
  await withTimeZone("Asia/Tokyo", () => resolveSources(db, 1, { since: day(0), now: NOW }));
  assert.equal(role(raw, "apple-health", "a"), "duplicate");
});

test("disconnecting Apple Health gives the stored days to the other source, connecting again takes them back", async () => {
  const { connectAppleHealth, disconnectAppleHealth } = await import("../src/apple-health.js");
  const { raw, db } = setup();
  await connectAppleHealth(db, 1, { now: NOW });
  await saveSourcePriority(db, 1, { night: "apple" }, { now: NOW });
  for (const [family, id, value] of [["google-wearables", "g", 50], ["apple-health", "a", 58]]) insert(raw, family, "daily-resting-heart-rate", id, { sample: day(60), value });
  insert(raw, "apple-health", "daily-resting-heart-rate", "only", { sample: day(61), value: 57 });
  await resolveSources(db, 1, { since: day(90), now: NOW });
  assert.equal(role(raw, "apple-health", "a"), "primary");
  await disconnectAppleHealth(db, 1, { now: NOW });
  assert.deepEqual([role(raw, "google-wearables", "g"), role(raw, "apple-health", "a"), role(raw, "apple-health", "only")], ["primary", "duplicate", "primary"]);
  await connectAppleHealth(db, 1, { now: NOW });
  assert.deepEqual([role(raw, "google-wearables", "g"), role(raw, "apple-health", "a")], ["duplicate", "primary"]);
});

test("the value a source rule set aside only serves the comparison of two devices", async () => {
  const { googleDashboard } = await import("../src/google-dashboard.js");
  const { seriesRows } = await import("../src/health-series-store.js");
  const { raw, db } = setup();
  for (const [family, value] of [["google-wearables", 50], ["apple-health", 58]]) for (const n of [0, 1]) insert(raw, family, "daily-resting-heart-rate", family + n, { sample: day(n), value });
  raw.sqlite.prepare("DELETE FROM health_datapoints WHERE external_id='google-wearables1'").run();
  raw.sqlite.prepare("UPDATE health_datapoints SET record_role='duplicate', matched_activity_id='source-priority' WHERE source_family='apple-health'").run();
  const check = rows => {
    const row = rows.find(r => r.id === day(0));
    assert.equal(row.restingHR, 50);
    assert.equal(row.restingHRSource, "google-wearables");
    assert.deepEqual(row.restingHRBySource, { "google-wearables": 50, "apple-health": 58 });
    assert.equal(rows.find(r => r.id === day(1))?.restingHR, undefined, "a day with only a set-aside value stays empty");
  };
  check((await googleDashboard(db, day(0))).wellness);
  check(await seriesRows(db, 1, { metric: "restingHR", range: "30d", date: day(0) }));
});
