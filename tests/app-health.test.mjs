import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildHealth, readinessParts } from "../src/app-health.js";
import { buildToday } from "../src/app-today.js";
import { withTimeZone } from "../src/user-time.js";
import { buildCyclingCoachV2 } from "../src/cycling-coach-v2.js";
import { partsForAI } from "../src/cycle-model.js";

const DATE = "2026-10-08";
const day = offset => new Date(Date.parse(DATE + "T12:00:00Z") + offset * 86400000).toISOString().slice(0, 10);

const wellness = Array.from({ length: 40 }, (_, i) => {
  const offset = i - 39, today = offset === 0;
  return {
    id: day(offset),
    hrv: today ? 66 : 56 + (i % 5),
    restingHR: today ? 47 : 50 + (i % 3),
    respiration: 14 + (i % 3) * 0.2,
    skinTempDeviation: (i % 4 - 2) * 0.1,
    hrZoneMinutes: { light: 40, moderate: today ? 10 : 20, vigorous: 5, peak: 0 }
  };
});
const sessions = Array.from({ length: 20 }, (_, i) => {
  const date = day(i - 19);
  return { date, startTime: day(i - 20) + "T21:48:00Z", endTime: date + "T05:02:00Z", durationMin: 412, timeInBedMin: 434, stages: { DEEP: 80, REM: 90, LIGHT: 230, AWAKE: 12 }, latencyMin: 9, wasoMin: 13 };
});
const weight = { records: Array.from({ length: 60 }, (_, i) => ({ sample_time: day(i - 59) + "T06:00:00Z", value_numeric: 84 - i * 0.03 })) };
const intervals = Array.from({ length: 20 }, (_, i) => ({ id: day(i - 19), spO2: 95 + (i % 3), bodyFat: 18.4 - i * 0.02 }));
const input = { date: DATE, health: { wellness }, fitness: { wellness: intervals }, sleep: { sessions }, weight, profile: { age: 38, targetWeight: 80 } };

test("Health: readiness with its parts and 14 days of history", () => {
  const h = buildHealth(input);
  assert.ok(h.readiness.score > 70);
  assert.equal(h.readiness.zone, "green");
  const keys = h.readiness.parts.map(p => p.key);
  assert.deepEqual(keys, ["sleep", "restingHR", "hrv"]);
  assert.ok(Math.abs(70 + h.readiness.parts.reduce((s, p) => s + p.points, 0) - h.readiness.score) <= 2, "parts add up to the score");
  const hrv = h.readiness.parts.find(p => p.key === "hrv");
  assert.ok(hrv.points > 0, "HRV above normal raises it");
  // Today's value and the usual range for the row under the number.
  for (const p of h.readiness.parts) assert.ok(p.value != null && p.low < p.high, p.key);
  assert.equal(hrv.value, 66);
  assert.ok(hrv.value > hrv.high, "66 ms is above the usual range");
  assert.equal(h.readiness.history.length, 14);
  assert.equal(h.readiness.history.at(-1).value, h.readiness.score);
  assert.equal(h.readiness.hrv, 66);
});

test("Health: the night, its stages, the week and the coming night", () => {
  const h = buildHealth({ ...input, hour: 15 });
  const n = h.sleep.night;
  assert.equal(n.minutes, 412);
  assert.equal(n.start, "23:48");
  assert.equal(n.end, "07:02");
  assert.equal(n.efficiency, 95);
  assert.equal(n.latencyMinutes, 9);
  assert.deepEqual(n.stages, { deep: 80, light: 230, rem: 90, awake: 12 });
  assert.ok(n.index > 0);
  assert.equal(h.sleep.week.length, 7);
  assert.equal(h.sleep.tonight.base, 480);
  assert.ok(h.sleep.tonight.need >= 480);
  assert.equal(h.sleep.tonight.bedtime != null, true);
  assert.equal(h.sleep.debt.minutes, 7 * (480 - 412));
  assert.equal(h.sleep.regularity.bedtime, "23:48");
  assert.equal(h.sleep.regularity.spread, 0);
});

test("Health: tonight's own length and wake time move the bedtime, the need stays", () => {
  const plain = buildHealth({ ...input, hour: 15 }).sleep.tonight;
  assert.equal(plain.date, DATE);
  assert.equal(plain.sleep, plain.need);
  assert.equal(plain.chosen, null);
  assert.equal(plain.wakeOnce, false);
  assert.ok(plain.inBed > plain.need);
  const profile = { ...input.profile, sleepTonight: { date: DATE, minutes: 420, wake: "06:00" } };
  const t = buildHealth({ ...input, hour: 15, profile }).sleep.tonight;
  assert.equal(t.need, plain.need, "the need itself does not change");
  assert.equal(t.sleep, 420);
  assert.equal(t.chosen, 420);
  assert.equal(t.wakeOnce, true);
  assert.equal(t.wake, "06:00");
  const bed = Number(t.bedtime.slice(0, 2)) * 60 + Number(t.bedtime.slice(3));
  assert.equal((360 - bed + 1440) % 1440, t.inBed, "bedtime = wake − time in bed");
  // A choice for another evening is ignored.
  const old = buildHealth({ ...input, hour: 15, profile: { ...input.profile, sleepTonight: { date: day(-1), minutes: 420, wake: "06:00" } } }).sleep.tonight;
  assert.equal(old.bedtime, plain.bedtime);
});

test("Health: heart, breathing, temperature, oxygen and weight", () => {
  const h = buildHealth(input);
  assert.equal(h.hrv.value, 66);
  assert.equal(h.hrv.series.length, 40, "every day of the 40, up to 90");
  assert.equal(h.restingHR.series.length, 40);
  assert.ok(h.hrv.low < h.hrv.baseline && h.hrv.baseline < h.hrv.high);
  assert.equal(h.restingHR.value, 47);
  // One usual range for resting heart rate: the one readiness weighs it against (audit 16.2).
  const rhrPart = h.readiness.parts.find(p => p.key === "restingHR");
  assert.deepEqual([h.restingHR.low, h.restingHR.high], [rhrPart.low, rhrPart.high]);
  assert.equal(h.respiration.series.length, 14);
  assert.equal(h.skinTemp.series.length, 14);
  assert.ok(h.oxygen.low < h.oxygen.high && h.oxygen.high <= 97);
  assert.equal(h.weight.goal, 80);
  assert.ok(h.weight.change < 0);
  assert.equal(h.weight.series.length, 60);
  assert.ok(h.weight.bodyFat.change < 0);
});

test("Readiness parts: penalties for breathing and temperature", () => {
  const parts = readinessParts({ score: 50, components: { hrv: { score: 70 }, respiration: { elevated: true }, skinTemp: { elevated: true } } });
  assert.deepEqual(parts, [{ key: "hrv", points: 0 }, { key: "respiration", points: -10 }, { key: "skinTemp", points: -10 }]);
  assert.deepEqual(readinessParts({ score: null, components: {} }), []);
});

// "Tep −8" on Health is readiness points; the coach gets the same row so it
// doesn't read it as beats per minute (TestFlight feedback 2026-10-14).
test("the coach gets the readiness parts Health shows", () => {
  const h = buildHealth(input);
  const coach = buildCyclingCoachV2({ date: DATE, health: { wellness, sleep: sessions }, fitness: { wellness: intervals }, profile: input.profile });
  assert.equal(coach.readiness.todayScore, h.readiness.score);
  // The same parts, sleep's minutes as "7 h 39 min" for the AI.
  assert.deepEqual(coach.readiness.todayParts, partsForAI(h.readiness.parts, true));
});

test("Health stays usable without data", () => {
  const h = buildHealth({ date: DATE });
  assert.equal(h.readiness.score, null);
  assert.deepEqual(h.readiness.parts, []);
  assert.equal(h.sleep.night, null);
  assert.equal(h.sleep.debt, null);
  assert.equal(h.sleep.regularity, null);
  for (const key of ["hrv", "restingHR", "respiration", "skinTemp", "oxygen", "weight"]) assert.equal(h[key], null, key);
});

test("The server answers GET /app/api/health with buildHealth", () => {
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /url\.pathname==='\/app\/api\/health'&&request\.method==='GET'/);
  assert.match(src, /buildHealth\(\{date,hour:isToday\?localHour\(\):null,health,fitness,sleep,weight,profile.*daily,gym\}\)/);
});

test("Health: oxygen from the watch first, Intervals.icu filling the rest; the HRV measure when known", () => {
  const google = wellness.map(r => (r.id === DATE ? { ...r, spO2: 98.2, hrvSource: "apple-health:rmssd" } : r));
  const h = buildHealth({ ...input, health: { wellness: google } });
  assert.equal(h.oxygen.value, 98.2, "today's Apple value wins over Intervals");
  assert.equal(h.oxygen.series.length, 14, "the earlier days come from Intervals");
  assert.ok(h.oxygen.high <= 97, "the usual range leaves the shown night out, so it can be above it (audit 16.3)");
  const few = buildHealth({ ...input, health: { wellness: google }, fitness: { wellness: intervals.slice(-6) } }).oxygen;
  assert.deepEqual([few.low, few.high], [98.2, 98.2], "under 7 earlier nights: no range");
  assert.equal(h.hrv.metric, "rmssd");
  assert.equal(buildHealth(input).hrv.metric, null);
  assert.equal(buildHealth({ ...input, fitness: { wellness: [] } }).oxygen, null, "no oxygen anywhere");
});

test("Health: Nemoc in Deník lowers readiness as on Today and shows as its own part", () => {
  const body = buildHealth(input).readiness;
  const tired = buildHealth({ ...input, checkin: "sick" }).readiness;
  assert.equal(tired.score, Math.min(body.score, 25));
  assert.equal(tired.zone, "red");
  // No answer card: the check-in question is gone (morning-checkin.js).
  assert.equal(tired.checkin, null);
  assert.deepEqual(tired.parts.at(-1), { key: "checkin", points: tired.score - body.score });
  assert.ok(Math.abs(70 + tired.parts.reduce((s, p) => s + p.points, 0) - tired.score) <= 2, "parts still add up");
  assert.equal(buildHealth({ ...input, checkin: "fresh" }).readiness.score, body.score, "a good answer never raises it");
});

test("Health: muscle mass from a scale through Apple Health, nothing without one", () => {
  assert.equal(buildHealth(input).weight.muscle, null);
  const muscle = [{ sample_time: day(-30) + "T06:00:00Z", value_numeric: 64.2 }, { sample_time: day(0) + "T06:00:00Z", value_numeric: 64.9 }];
  assert.deepEqual(buildHealth({ ...input, muscle }).weight.muscle, { value: 64.9, change: 0.7, series: [{ date: day(-30), value: 64.2 }, { date: day(0), value: 64.9 }] });
});

test("Health: walking heart rate and heart rate recovery from Apple Health", () => {
  const rows = wellness.map((r, i) => i > 35 ? { ...r, walkingHR: 98 + i % 2, hrRecovery: 24 + i % 3 } : r);
  const h = buildHealth({ ...input, health: { wellness: rows } });
  assert.equal(h.walkingHR.value, 98 + 39 % 2);
  assert.equal(h.walkingHR.series.length, 4);
  assert.equal(h.hrRecovery.value, 24 + 39 % 3);
  const none = buildHealth(input);
  assert.equal(none.walkingHR, null);
  assert.equal(none.hrRecovery, null);
});

test("Health: HRV and resting heart rate for the detail charts reach 90 days back", () => {
  const long = Array.from({ length: 120 }, (_, i) => ({ id: day(i - 119), hrv: 56 + (i % 5), restingHR: 50 + (i % 3) }));
  const h = buildHealth({ ...input, health: { wellness: long } });
  assert.equal(h.hrv.series.length, 90);
  assert.equal(h.hrv.series[0].date, day(-89));
  assert.equal(h.hrv.series.at(-1).date, DATE);
  assert.equal(h.restingHR.series.length, 90);
});

test("Health: the HRV chart shows the newest morning's source only (chart review 3)", () => {
  // WHOOP (RMSSD, untagged) for 30 days, then Apple Watch (SDNN) for 10: the
  // chart and its 7-day average carry Apple's values only.
  const rows = Array.from({ length: 40 }, (_, i) => {
    const offset = i - 39, apple = offset > -10;
    return { id: day(offset), hrv: apple ? 40 : 90, hrvSource: apple ? "apple-health:sdnn" : "", restingHR: 50 };
  });
  const h = buildHealth({ ...input, health: { wellness: rows } });
  assert.equal(h.hrv.series.length, 10);
  assert.ok(h.hrv.series.every(p => p.value === 40));
  assert.equal(h.hrv.week, 40);
  // A day that has the current source's value beside another's counts by it.
  const both = rows.map(r => (r.id === day(-15) ? { ...r, hrvBySource: { "": 90, "apple-health:sdnn": 42 } } : r));
  const b = buildHealth({ ...input, health: { wellness: both } });
  assert.deepEqual(b.hrv.series[0], { date: day(-15), value: 42 });
});

test("Health: the sleep index's usual range leaves the rated night out (chart review 1)", () => {
  // 13 nights of 412 minutes and a short last night: its low index is not part of its range.
  const short = sessions.map(s => (s.date === DATE ? { ...s, durationMin: 200, timeInBedMin: 220, stages: { DEEP: 40, REM: 40, LIGHT: 110, AWAKE: 10 } } : s));
  const h = buildHealth({ ...input, sleep: { sessions: short } });
  const last = h.sleep.index.nights.at(-1).value;
  assert.ok(last < h.sleep.index.low, `last night ${last} below the range ${h.sleep.index.low}`);
  // Seven nights before the rated one are needed: 7 shown nights are not enough.
  const seven = buildHealth({ ...input, sleep: { sessions: sessions.slice(-7) } });
  assert.equal(seven.sleep.index.nights.length, 7);
  assert.equal(seven.sleep.index.low, null);
});

// A 7-hour night and an hour's nap against 8 hours: no debt on Today, and the
// same on Health (it used to count the nights only).
test("Health and Today count the same sleep debt, naps included", () => {
  const night = { date: DATE, startTime: day(-1) + "T23:00:00Z", endTime: DATE + "T06:00:00Z", durationMin: 420, timeInBedMin: 430 };
  const nap = { date: DATE, startTime: DATE + "T13:00:00Z", endTime: DATE + "T14:00:00Z", durationMin: 60, nap: true };
  const both = { date: DATE, hour: 20, health: { wellness }, sleep: { sessions: [night, nap] }, profile: { age: 38 } };
  const h = buildHealth(both), t = buildToday(both);
  assert.equal(t.strain.target.debt, 0);
  assert.equal(h.sleep.debt.minutes, t.strain.target.debt);
  const short = { ...both, sleep: { sessions: [night] } };
  assert.equal(buildHealth(short).sleep.debt.minutes, 60);
  assert.equal(buildToday(short).strain.target.debt, 60);
});

// 01:00 UTC on 9 October is 21:00 on 8 October in New York: the weighing is
// the 8th's, not a day in the future.
test("a weighing counts on the user's own day, on Health and Today", () => withTimeZone("America/New_York", () => {
  const weight = { records: [{ sample_time: day(-3) + "T12:00:00Z", value_numeric: 81 }, { sample_time: day(1) + "T01:00:00Z", value_numeric: 80 }] };
  const h = buildHealth({ date: DATE, weight }), t = buildToday({ date: DATE, weight });
  assert.deepEqual([h.weight.latest, h.weight.date], [80, DATE]);
  assert.equal(t.weight.latest, 80);
  assert.deepEqual(t.weight.series.map(p => p.date), [day(-3), DATE]);
}));

test("Health: the HRV chart ends on the number above it, the morning's locked one", () => {
  // Locked at 66 in the morning; the watch later says 50 for the same day.
  const morning = buildHealth(input);
  const lock = { row: { hrv: 66, restingHR: 47 }, night: sessions.find(s => s.date === DATE) };
  const later = wellness.map(r => (r.id === DATE ? { ...r, hrv: 50 } : r));
  const h = buildHealth({ ...input, health: { wellness: later }, profile: { ...input.profile, readinessLocks: { [DATE]: lock } } });
  assert.equal(h.hrv.value, 66);
  assert.deepEqual(h.hrv.series.at(-1), { date: DATE, value: 66 });
  assert.equal(h.hrv.value, morning.hrv.value);
  const t = buildToday({ ...input, health: { wellness: later }, profile: { ...input.profile, readinessLocks: { [DATE]: lock } } });
  assert.equal(t.hrv.value, h.hrv.value);
});

test("one wake time: Today shows the night as recorded now, as the sleep detail does", () => {
  // Locked at a first wake-up; the night goes on in bed 27 minutes more
  // without more sleep, so the lock stays (TestFlight 606: 9:46 vs 10:13).
  const live = sessions.find(s => s.date === DATE);
  const early = { ...live, endTime: new Date(Date.parse(live.endTime) - 27 * 60000).toISOString(), timeInBedMin: (live.timeInBedMin || 0) - 27 };
  const lock = { row: { hrv: 66, restingHR: 47 }, night: early };
  const both = { ...input, profile: { ...input.profile, readinessLocks: { [DATE]: lock } } };
  const t = buildToday(both), h = buildHealth(both);
  assert.equal(t.sleep.end, h.sleep.night.end);
  assert.equal(t.sleep.minutes, h.sleep.night.minutes);
});

test("Health: what makes up the sleep index, as values without points", () => {
  const h = buildHealth(input);
  const p = h.sleep.night.parts;
  assert.equal(p.length.minutes, 412);
  assert.equal(p.length.need, h.sleep.need);
  assert.deepEqual({ efficiency: p.quality.efficiency, latency: p.quality.latency, waso: p.quality.waso }, { efficiency: 95, latency: 9, waso: 13 });
  assert.equal(p.stages.share, Math.round(170 / 412 * 100));
  for (const part of [p.length, p.quality, p.stages]) assert.ok(part.fill >= 0 && part.fill <= 1);
  assert.ok(!JSON.stringify(p).includes("points"), "no points go to the app");
  // A night without stages has no stages part; a device's own score has no parts.
  const bare = buildHealth({ ...input, sleep: { sessions: sessions.map(s => ({ ...s, stages: {} })) } });
  assert.equal(bare.sleep.night.parts.stages, null);
  const device = buildHealth({ ...input, sleep: { sessions: sessions.map(s => ({ ...s, timeInBedMin: null, score: 77 })) } });
  assert.equal(device.sleep.night.index, 77);
  assert.equal(device.sleep.night.parts, null);
});

test("Health: the last 14 nights of the index and the usual deep and REM share", () => {
  const h = buildHealth(input);
  assert.equal(h.sleep.index.nights.length, 14);
  assert.equal(h.sleep.index.nights.at(-1).value, h.sleep.night.index);
  assert.ok(h.sleep.index.low <= h.sleep.index.average && h.sleep.index.average <= h.sleep.index.high);
  // Every night 80 deep and 90 REM of 412 minutes: usually 19 % and 22 %.
  assert.deepEqual(h.sleep.night.usual, { deep: { low: 19, high: 19 }, rem: { low: 22, high: 22 }, nights: 19 });
  // Only nights of the same source count, and 7 of them are needed.
  const mixed = sessions.map((s, i) => ({ ...s, source: i === 19 || i < 6 ? "apple-health" : "whoop" }));
  assert.equal(buildHealth({ ...input, sleep: { sessions: mixed } }).sleep.night.usual, null);
  const few = buildHealth({ ...input, sleep: { sessions: sessions.slice(-3) } });
  assert.equal(few.sleep.night.usual, null);
  assert.equal(few.sleep.index.nights.length, 3);
  assert.equal(few.sleep.index.low, null);
});

test("Today: the device of the latest night for the bedtime reminder", () => {
  const withSource = sessions.map(s => ({ ...s, source: "apple-health" }));
  assert.equal(buildToday({ ...input, sleep: { sessions: withSource } }).tonight.source, "apple-health");
  assert.equal(buildToday({ ...input, sleep: { sessions: [] } }).tonight?.source ?? null, null);
});

// 617 #3: a done workout counts toward tonight's need on Health as on Today, so the bedtime is one.
test("Health and Today give tonight the same need and bedtime after a done workout", () => {
  const daily = { training: { completed: [{ id: "a1", type: "Ride", sport: "ride", tss: 160, durationHours: 2.5, start_date_local: DATE + "T08:00:00" }] } };
  const today = buildToday({ ...input, hour: 15, daily });
  const health = buildHealth({ ...input, hour: 15, daily }).sleep.tonight;
  const zonesOnly = buildHealth({ ...input, hour: 15 }).sleep.tonight;
  assert.equal(health.bedtime, today.tonight.bedtime);
  assert.equal(health.sleep, today.tonight.need);
  assert.ok(health.need > zonesOnly.need, "the ride raises tonight's need");
});

test("Health and Today leave tonight's bedtime out before a night shift", () => {
  const h = buildHealth({ ...input, hour: 15, nightSigns: { shifts: [DATE] } }), plain = buildHealth({ ...input, hour: 15 });
  assert.deepEqual([h.sleep.tonight.bedtime, h.sleep.tonight.wake, h.sleep.tonight.nightShift], [null, null, true]);
  assert.equal(h.sleep.tonight.need, plain.sleep.tonight.need);
  assert.equal(h.readiness.score, plain.readiness.score);
  assert.equal(plain.sleep.tonight.nightShift, undefined);
  assert.equal(buildToday({ ...input, hour: 15, nightSigns: { shifts: [DATE] } }).tonight.nightShift, true);
});
