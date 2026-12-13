import test from "node:test";
import assert from "node:assert/strict";
import { buildFound } from "../src/setup-found.js";

const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const today = "2026-12-10";
const nights = n => Array.from({ length: n }, (_, i) => ({ date: shift(today, -i), durationMin: 420 + i % 3 * 10 }));
const wellness = n => Array.from({ length: n }, (_, i) => ({ id: shift(today, -1 - i), hrv: 60, restingHR: 50 + i % 6 }));

test("with history: nights, workouts, usual sleep, training days, resting HR, score ready", () => {
  // Tuesdays and Saturdays, 4 each; one walk does not count.
  const days = ["2026-12-08", "2026-12-01", "2026-11-24", "2026-11-17", "2026-12-05", "2026-11-28", "2026-11-21", "2026-11-14", "2026-12-03"];
  const activities = [...days.map(date => ({ date, kind: "run" })), { date: "2026-12-02", kind: "walk" }];
  const f = buildFound({ today, sessions: nights(62), wellness: wellness(40), activities });
  assert.equal(f.nights, 62);
  assert.equal(f.workouts, 9);
  assert.equal(f.sleepMinutes, 430);
  assert.deepEqual(f.trainingDays, [1, 5]);
  assert.deepEqual(f.restingHR, { low: 51, high: 54 });
  assert.deepEqual(f.readiness, { ready: true, nights: 40, readyOn: null });
  assert.equal(f.wearable, true);
});

test("a new watch with 4 nights: the score's date when the 14th night lands", () => {
  const f = buildFound({ today, sessions: nights(4), wellness: wellness(4), activities: [] });
  assert.deepEqual(f.readiness, { ready: false, nights: 4, readyOn: "2026-12-20" });
  assert.equal(f.restingHR, null);
  assert.deepEqual(f.trainingDays, []);
});

test("no watch or ring: no nights, no score date", () => {
  const f = buildFound({ today, activities: [{ date: "2026-12-01", kind: "ride" }] });
  assert.equal(f.wearable, false);
  assert.equal(f.nights, 0);
  assert.equal(f.sleepMinutes, null);
  assert.deepEqual(f.readiness, { ready: false, nights: 0, readyOn: null });
});

test("sleep alone (no HRV or resting HR) brings no score date; HRV and resting HR need 14 days each", () => {
  assert.deepEqual(buildFound({ today, sessions: nights(20) }).readiness, { ready: false, nights: 0, readyOn: null });
  const split = [...Array.from({ length: 8 }, (_, i) => ({ id: shift(today, -1 - i), hrv: 60 })), ...Array.from({ length: 8 }, (_, i) => ({ id: shift(today, -20 - i), restingHR: 52 }))];
  assert.equal(buildFound({ today, wellness: split }).readiness.ready, false);
});

test("training days only when they stand out", () => {
  const sixDays = Array.from({ length: 78 }, (_, i) => shift(today, -1 - i)).filter(d => new Date(d + "T12:00:00Z").getUTCDay() !== 0).map(date => ({ date, kind: "run" }));
  assert.deepEqual(buildFound({ today, activities: sixDays }).trainingDays, []);
});
