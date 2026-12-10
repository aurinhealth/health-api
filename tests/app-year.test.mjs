import test from "node:test";
import assert from "node:assert/strict";
import { buildCalendar } from "../src/app-calendar.js";
import { buildYear, hasHistory, yearDays, yearRange, yearSport } from "../src/app-year.js";

const row = (data_type, source_family, external_id, start_time, end_time, payload) =>
  ({ data_type, source_family, external_id, start_time, end_time, value_numeric: null, payload_json: JSON.stringify(payload) });

const ride = row("activity", "intervals", "activity:i1", "2026-03-04T07:00:00", "2026-03-04T08:30:00",
  { id: "i1", type: "Ride", name: "Ride", moving_time: 5400, start_date: "2026-03-04T06:00:00Z", start_date_local: "2026-03-04T07:00:00" });
// The same ride from the watch: one session.
const rideCopy = row("exercise", "google-wearables", "g1", "2026-03-04T06:01:00Z", "2026-03-04T07:29:00Z",
  { exercise: { exerciseType: "BIKING", displayName: "Ride", activeDuration: "5280s" } });
const run = row("activity", "intervals", "activity:i2", "2026-03-04T18:00:00", "2026-03-04T18:40:00",
  { id: "i2", type: "Run", name: "Run", moving_time: 2400, start_date: "2026-03-04T17:00:00Z", start_date_local: "2026-03-04T18:00:00" });
const walk = row("exercise", "google-wearables", "g2", "2026-03-06T15:00:00Z", "2026-03-06T15:35:00Z",
  { exercise: { exerciseType: "WALKING", displayName: "Walk", activeDuration: "2100s" } });
const yoga = row("activity", "intervals", "activity:i3", "2026-03-07T08:00:00", "2026-03-07T08:30:00",
  { id: "i3", type: "Yoga", name: "Yoga", moving_time: 1800, start_date: "2026-03-07T07:00:00Z", start_date_local: "2026-03-07T08:00:00" });

const gymPlan = (logged) => ({ name: "Gym", minutes: 50, exercises: ["Squat"], sets: 3, logged, setsBy: { Squat: 3 }, done: { Squat: logged } });

test("sport groups: strength is gym, walks and hikes do not count, the rest is other", () => {
  assert.equal(yearSport("strength"), "gym");
  assert.equal(yearSport("ride"), "ride");
  assert.equal(yearSport("walk"), null);
  assert.equal(yearSport("Hike"), null);
  assert.equal(yearSport("yoga"), "other");
});

test("the year's days: minutes per sport, a ride from two sources once, no walks", () => {
  const calendar = buildCalendar({ start: "2026-03-01", end: "2026-03-10", today: "2026-03-10",
    activities: [ride, run, yoga], google: [rideCopy, walk], gym: { "2026-03-05": gymPlan(3) } });
  const days = yearDays(calendar);
  assert.deepEqual(days.map(d => d.date), ["2026-03-04", "2026-03-05", "2026-03-07"]);
  assert.deepEqual(days[0].sports, { ride: 90, run: 40 });
  assert.equal(days[1].sports.gym > 0, true);
  assert.deepEqual(Object.keys(days[2].sports), ["other"]);
});

test("a new user's months before the first workout are not drawn; with older history the whole year is", () => {
  const calendar = buildCalendar({ start: "2026-01-01", end: "2026-03-10", today: "2026-03-10", activities: [ride], google: [] });
  assert.equal(buildYear({ year: 2026, today: "2026-03-10", calendar }).drawFrom, "2026-03-01");
  assert.equal(buildYear({ year: 2026, today: "2026-03-10", calendar, earlier: true }).drawFrom, "2026-01-01");
  assert.equal(buildYear({ year: 2026, today: "2026-03-10", calendar: { days: [] } }).days.length, 0);
});

test("the range ends today in the current year and on 31 December before", () => {
  assert.deepEqual(yearRange(2026, "2026-03-10"), { start: "2026-01-01", end: "2026-03-10" });
  assert.deepEqual(yearRange(2025, "2026-03-10"), { start: "2025-01-01", end: "2025-12-31" });
});

test("older history: walks alone do not count, a ride does", () => {
  assert.equal(hasHistory([walk]), false);
  assert.equal(hasHistory([walk, ride]), true);
  assert.equal(hasHistory([]), false);
});
