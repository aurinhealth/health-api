import test from "node:test";
import assert from "node:assert/strict";
import { kindOf, effortOf, personalRates, plannedKcalPerHour, sessionOfRow, BASELINE } from "../src/workout-kcal.js";

const ride = (kcal, minutes, intensity, extra = {}) => ({ type: "Ride", name: "Road", kcal, hours: minutes / 60, intensity, ...extra });

test("kind: indoor rides apart from outdoor, gym, run, swim", () => {
  assert.equal(kindOf({ type: "Ride" }), "ride");
  assert.equal(kindOf({ type: "VirtualRide" }), "ride_indoor");
  assert.equal(kindOf({ type: "Ride", trainer: true }), "ride_indoor");
  assert.equal(kindOf({ type: "Ride", tags: ["indoor"] }), "ride_indoor");
  assert.equal(kindOf({ type: "TrailRun" }), "run");
  assert.equal(kindOf({ type: "Swim" }), "swim");
  assert.equal(kindOf({ type: "WeightTraining" }), "gym");
  assert.equal(kindOf({ type: "Yoga" }), "other");
});

test("effort from the intensity factor, the load, else the name", () => {
  assert.equal(effortOf({ intensity: 51 }), "easy");
  assert.equal(effortOf({ intensity: 0.78 }), "moderate");
  assert.equal(effortOf({ intensity: 92 }), "hard");
  // 45 TSS in an hour: IF 0.67.
  assert.equal(effortOf({ tss: 45, hours: 1 }), "easy");
  assert.equal(effortOf({ tss: 100, hours: 1 }), "hard");
  assert.equal(effortOf({ name: "Recovery · 60 min" }), "easy");
  assert.equal(effortOf({ name: "Threshold 3×15" }), "hard");
  assert.equal(effortOf({ name: "Ride" }), "moderate");
});

test("own medians by kind and effort need three sessions", () => {
  const rates = personalRates([
    ride(650, 60, 78), ride(1300, 120, 80), ride(2040, 180, 79),
    ride(740, 60, 95), ride(730, 60, 92),
    ride(480, 60, 51, { type: "VirtualRide" }), ride(470, 60, 50, { type: "VirtualRide" }), ride(500, 60, 52, { type: "VirtualRide" }),
    { type: "Run", kcal: 50, hours: 1 } // under 100 kcal/h: not believed
  ]);
  assert.deepEqual(rates.ride.moderate, { kcalPerHour: 650, n: 3 });
  assert.equal(rates.ride.hard, undefined);
  assert.deepEqual(rates.ride.all, { kcalPerHour: 680, n: 5 });
  assert.deepEqual(rates.ride_indoor.easy, { kcalPerHour: 480, n: 3 });
  assert.equal(rates.run, undefined);
});

test("older rides count at the latest FTP, and only the newest 20 of a kind count", () => {
  const at = d => `2026-${String(d).padStart(2, "0")}-01`;
  const rates = personalRates([
    { ...ride(600, 60, 78), at: at(12), ftp: 250 },
    { ...ride(600, 60, 78), at: at(11), ftp: 250 },
    // Ridden at FTP 300: 720 kcal/h is 600 at today's 250.
    { ...ride(720, 60, 78), at: at(1), ftp: 300 }
  ]);
  assert.equal(rates.ride.moderate.kcalPerHour, 600);
  const many = [...Array.from({ length: 20 }, (_, i) => ({ ...ride(500, 60, 60), at: `2026-11-${String(i + 1).padStart(2, "0")}` })),
    ...Array.from({ length: 10 }, (_, i) => ({ ...ride(900, 60, 60), at: `2024-01-${String(i + 1).padStart(2, "0")}` }))];
  assert.deepEqual(personalRates(many).ride.easy, { kcalPerHour: 500, n: 20 });
});

test("a planned workout takes the own effort median, then the own kind median shifted, then body weight", () => {
  const rates = { ride: { moderate: { kcalPerHour: 667, n: 3 }, all: { kcalPerHour: 667, n: 5 } } };
  assert.equal(plannedKcalPerHour({ type: "Ride", name: "Endurance", tss: 70, durationHours: 1.2 }, rates, 88), 667);
  // No own hard rides: the own median by the baseline's hard to moderate share.
  assert.equal(plannedKcalPerHour({ type: "Ride", name: "VO2max 5×4" }, rates, 88), Math.round(667 * 8.8 / 6.8));
  // An indoor ride borrows the outdoor rates when it has none of its own.
  assert.equal(plannedKcalPerHour({ type: "VirtualRide", name: "Endurance", tss: 70, durationHours: 1.2 }, rates, 88), 667);
  // No history: the body-weight estimate at the low end.
  assert.equal(plannedKcalPerHour({ type: "WeightTraining", name: "Legs" }, null, 80), Math.round(BASELINE.gym.moderate * 80));
  assert.equal(plannedKcalPerHour({ type: "Ride", name: "Recovery" }, null, 60), Math.round(5.5 * 60));
  assert.equal(plannedKcalPerHour({ type: "Run", name: "Run" }, null, null), Math.round(8.3 * 75));
});

test("stored rows become sessions", () => {
  const intervals = sessionOfRow({ data_type: "activity", payload_json: JSON.stringify({ type: "VirtualRide", name: "Endurance", calories: 574, moving_time: 3480, icu_intensity: 64.6, trainer: true }) });
  assert.deepEqual(intervals, { at: undefined, type: "VirtualRide", name: "Endurance", trainer: true, tags: undefined, kcal: 574, hours: 3480 / 3600, intensity: 64.6, tss: null, ftp: null });
  const watch = sessionOfRow({ data_type: "exercise", start_time: "2026-12-01T10:00:00Z", end_time: "2026-12-01T11:00:00Z", payload_json: JSON.stringify({ exercise: { exerciseType: "RUNNING", displayName: "Běh", activeDuration: "2700s", metricsSummary: { caloriesKcal: 520 } } }) });
  assert.equal(watch.type, "Run");
  assert.equal(watch.kcal, 520);
  assert.equal(watch.hours, 0.75);
  assert.equal(sessionOfRow({ data_type: "activity", payload_json: "{" }), null);
});
