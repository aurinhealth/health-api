import test from "node:test";
import assert from "node:assert/strict";
import { withLang } from "../src/lang.js";
import { readFileSync } from "node:fs";
import { buildToday, activeMinutes, withHeartRateLoad } from "../src/app-today.js";
import { googleHealthSummary } from "../src/google-dashboard.js";
import { serverSource } from "./helpers/server-source.mjs";

const DATE = "2026-10-08";
const day = offset => new Date(Date.parse(DATE + "T12:00:00Z") + offset * 86400000).toISOString().slice(0, 10);

// 40 days of Google Health wellness with a stable baseline, today a little better.
const wellness = Array.from({ length: 40 }, (_, i) => {
  const offset = i - 39, today = offset === 0;
  return {
    id: day(offset),
    hrv: today ? 66 : 56 + (i % 5),
    restingHR: today ? 47 : 50 + (i % 3),
    steps: 8000 + i * 10,
    hrZoneMinutes: { light: 40, moderate: today ? 10 : 20, vigorous: 5, peak: 0 }
  };
});
// Nights from 23:48 to 07:02 Prague time (UTC+2 in October).
const sessions = Array.from({ length: 20 }, (_, i) => {
  const date = day(i - 19);
  return { date, startTime: day(i - 20) + "T21:48:00Z", endTime: date + "T05:02:00Z", durationMin: 412, timeInBedMin: 434, stages: { DEEP: 80, REM: 90, LIGHT: 230, AWAKE: 12 }, latencyMin: 9, wasoMin: 13 };
});

const input = {
  date: DATE,
  health: { wellness },
  sleep: { sessions },
  daily: {
    training: { planned: [{ start: DATE + "T17:30:00", durationHours: 0.75, tss: 45, name: "Silový trénink" }], matched: [] },
    nutrition: {
      calorieTarget: 2650,
      macros: { protein_g: 150, carbs_g: 330, fat_g: 80 },
      calorieBreakdown: { activityAdjustment: 500, trainingCoverage: 0.7 },
      foodLog: { totals: { kcal: 1380.4, protein_g: 112, carbs_g: 205, fat_g: 37 } }
    }
  },
  fluids: { totalMl: 1800, target: { ml: 2500 } },
  weight: { records: [{ sample_time: day(-20) + "T06:00:00Z", value_numeric: 83 }, { sample_time: day(-1) + "T06:00:00Z", value_numeric: 82.4 }, { sample_time: day(-60) + "T06:00:00Z", value_numeric: 85 }] },
  coaches: { morningSummary: { headline: "Jak dnes začít", text: "Spánek 6 h 52 min.", recommendation: "Trénink dej naplno." } },
  profile: { age: 38, targetWeight: 80 }
};

test("Today combines readiness, sleep, strain, food and plan for the app", () => {
  const t = buildToday(input);
  assert.equal(t.status, "ok");
  assert.equal(t.date, DATE);
  assert.ok(t.readiness.score >= 0 && t.readiness.score <= 100, "readiness on the 0–100 scale");
  assert.equal(t.readiness.zone, t.readiness.score >= 67 ? "green" : t.readiness.score >= 34 ? "yellow" : "red");
  assert.equal(t.sleep.minutes, 412);
  assert.equal(t.sleep.start, "23:48");
  assert.equal(t.sleep.end, "07:02");
  assert.ok(t.sleep.index > 0 && t.sleep.index <= 100);
  assert.equal(t.hrv.value, 66);
  assert.ok(t.hrv.series.length >= 28 && t.hrv.series.at(-1).value === 66);
  assert.equal(t.restingHR.value, 47);
  assert.equal(t.restingHR.series.length, 14);
  assert.ok(t.strain.score > 0 && t.strain.score <= 21);
  assert.ok(t.strain.planned > 0 && t.strain.planned <= 21);
  assert.deepEqual(t.summary, { headline: "Jak dnes začít", text: "Spánek 6 h 52 min.", recommendation: "Trénink dej naplno." });
  assert.deepEqual(t.nutrition, {
    kcal: 1380, target: 2650, autoTarget: 2650, trainingBonus: 350,
    protein: { eaten: 112, target: 150 }, carbs: { eaten: 205, target: 330 }, fat: { eaten: 37, target: 80 },
    log: { entries: 0, lastAt: null, dinner: false, minimum: null },
    water: { ml: 1800, target: 2500, autoTarget: 2500, mode: "auto" }
  });
  assert.equal(t.steps.goal, 10000);
  assert.equal(t.steps.week.length, 7);
  assert.equal(t.steps.today, wellness.at(-1).steps);
  assert.deepEqual(t.weight.series.map(p => p.value), [83, 82.4], "only the last 30 days");
  assert.equal(t.weight.goal, 80);
});

test("Today's plan lists workouts and tonight's bedtime in time order", () => {
  const t = buildToday({ ...input, hour: 12 });
  assert.deepEqual(t.plan.map(p => p.kind), ["workout", "bedtime"]);
  assert.equal(t.plan[0].time, null, "a planned session has no clock: it comes after the last record");
  assert.equal(t.plan[0].status, "planned");
  assert.equal(t.plan[0].detail, "45 min, 45 TSS");
  assert.equal(t.plan[0].done, false);
  assert.match(t.plan[1].time, /^\d{2}:\d{2}$/);
  assert.equal(t.tonight.wake, "07:00", "the usual wake time (07:02) to 5 minutes");
  assert.equal(t.tonight.bedtime, t.plan[1].time);
  assert.equal(t.plan[1].end, t.tonight.wake, "the night ahead ends at the planned wake time");
});

test("Tonight's own length and wake time from Spánek move the bedtime row on Today", () => {
  const plain = buildToday({ ...input, hour: 12 });
  const t = buildToday({ ...input, hour: 12, profile: { ...(input.profile || {}), sleepTonight: { date: DATE, minutes: 420, wake: "06:00" } } });
  const row = t.plan.find(p => p.kind === "bedtime");
  assert.equal(t.tonight.wake, "06:00");
  assert.equal(t.tonight.need, 420);
  assert.equal(row.time, t.tonight.bedtime);
  assert.notEqual(row.time, plain.tonight.bedtime);
  assert.equal(row.detail, "spánek 7 h 00 min");
  assert.equal(row.end, "06:00", "the dashed night ends at the chosen wake time");
});

test("Today's plan shows what was done at its time, then the plan, a gym session outside the plan too", () => {
  const training = {
    planned: [{ id: "planned:1", start: DATE + "T17:30:00", durationHours: 1, tss: 60, name: "Endurance", type: "Ride" }],
    completed: [{ id: "activity:i1", source: "intervals", start: DATE + "T07:10:00", durationHours: 0, name: null, type: null }],
    matched: []
  };
  const t = buildToday({ ...input, hour: 12, daily: { ...input.daily, training }, gym: { name: "Push", exercises: ["Bench"], logged: 3 } });
  const workouts = t.plan.filter(p => p.kind === "workout");
  assert.deepEqual(workouts.map(p => [p.status, p.time]), [["done", "07:10"], ["done", null], ["planned", null]]);
  assert.equal(workouts[0].session.kind, "activity");
  assert.ok(workouts.some(p => p.session.kind === "gym" && p.done), "the gym session saved in the app");
  assert.equal(workouts.find(p => p.status === "planned").title, "Endurance");
  // Viewing a past day: what was not done is missed.
  const past = buildToday({ ...input, date: DATE, hour: null, daily: { ...input.daily, training: { planned: training.planned, completed: [], matched: [] } } });
  assert.equal(past.plan.find(p => p.kind === "workout").status, "missed");
});

test("Den: a done ride carries its distance, power and what it added to the strain", () => {
  const training = {
    planned: [],
    completed: [
      { id: "activity:i2", source: "intervals", start: DATE + "T17:30:00", durationHours: 1.2, tss: 85, name: "Kolo, tempo", type: "Ride", payload: { distance: 34600, icu_average_watts: 198.4 } },
      { id: "watch:1", family: "apple-health", start: DATE + "T07:00:00", durationHours: 0.5, name: "Běh", type: "Run", payload: { exercise: { metricsSummary: { distanceMillimeters: 5200000, averagePowerWatts: 0 } } } }
    ],
    matched: []
  };
  const t = buildToday({ ...input, hour: 20, daily: { ...input.daily, training } });
  const [run, ride] = t.plan.filter(p => p.kind === "workout");
  assert.equal(ride.session.distanceKm, 34.6);
  assert.equal(ride.session.watts, 198);
  assert.ok(ride.strain > 0 && ride.strain < 21);
  assert.equal(run.session.distanceKm, 5.2);
  assert.equal(run.session.watts, undefined, "no power from the watch");
  assert.equal(run.strain, undefined, "no TSS, no estimate");
});

test("Today stays usable without data", () => {
  const t = buildToday({ date: DATE });
  assert.equal(t.readiness.score, null);
  assert.equal(t.sleep, null);
  assert.equal(t.hrv, null);
  assert.equal(t.weight, null);
  assert.deepEqual(t.plan, []);
  assert.equal(t.nutrition.kcal, null);
});

test("The server answers GET /app/api/today with buildToday", () => {
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /url\.pathname==='\/app\/api\/today'&&request\.method==='GET'/);
  assert.match(src, /buildToday\(\{date,hour:date===localToday\(\)\?localHour\(\):null,training:todayRecovery\(training,\{today:date,gym\}\),daily,health,fitness,sleep,fluids,weight,coaches,profile/);
});

test("Steps through the day: today's hours and the usual climb of the earlier days", () => {
  const hours = (morning, evening) => Array.from({ length: 24 }, (_, h) => (h === 8 ? morning : h === 18 ? evening : 0));
  const t = buildToday({ ...input, hour: 15, health: { wellness, stepsByHour: { [day(-2)]: hours(1000, 3000), [day(-1)]: hours(3000, 5000), [DATE]: hours(2500.4, 0) } } });
  assert.equal(t.steps.hour, 15);
  assert.equal(t.steps.hourly.length, 24);
  assert.equal(t.steps.hourly[8], 2500);
  assert.equal(t.steps.usual[7], 0);
  assert.equal(t.steps.usual[8], 2000, "average running total at 8:00");
  assert.equal(t.steps.usual[23], 6000, "average day total");
  const none = buildToday({ ...input, health: { wellness } });
  assert.equal(none.steps.hourly, null);
  assert.equal(none.steps.usual, null);
});

test("Google Health steps are counted per local hour", () => {
  const row = (start, count) => ({ data_type: "steps", start_time: start, end_time: start, value_numeric: count, payload_json: "{}" });
  // 06:30 UTC is 08:30 in Prague (summer time), 16:10 UTC is 18:10.
  const s = googleHealthSummary([row(DATE + "T06:30:00Z", 400), row(DATE + "T06:45:00Z", 100), row(DATE + "T16:10:00Z", 900), row(day(-20) + "T06:30:00Z", 50)], DATE);
  assert.equal(s.stepsByHour[DATE][8], 500);
  assert.equal(s.stepsByHour[DATE][18], 900);
  assert.equal(s.wellness.find(r => r.id === DATE).steps, 1400);
  assert.equal(s.stepsByHour[day(-20)], undefined, "only the last 15 days");
});

test("An hourly bucket that ends at midnight counts on the day it started", async () => {
  const { appleRow } = await import("../src/apple-health.js");
  // Apple Health's 23:00–24:00 steps bucket on 10 October (Prague, UTC+2) ends exactly at midnight.
  const r = appleRow({ type: "steps", id: "s1", value: 500, start: "2026-10-10T23:00:00+02:00", end: "2026-10-11T00:00:00+02:00" });
  const s = googleHealthSummary([{ ...r, source_family: "apple-health", payload_json: JSON.stringify(r.payload) }], "2026-10-11");
  assert.equal(s.wellness.find(x => x.id === "2026-10-10").steps, 500);
  assert.equal(s.today.steps, undefined, "nothing on 11 October");
  assert.equal(s.stepsByHour["2026-10-10"][23], 500);
  assert.equal(s.coverage.steps, "2026-10-10");
});

test("Google's light zone (every minute below moderate) does not count towards strain", () => {
  // Google Health sends one row per minute; LIGHT covers sleep and sitting too.
  const minute = (source_family, zone, i) => { const t = Date.parse(DATE + "T00:00:00Z") + i * 60000; return { source_family, zone, start_time: new Date(t).toISOString(), end_time: new Date(t + 60000).toISOString() }; };
  const rows = [...Array.from({ length: 222 }, (_, i) => minute("google-wearables", "LIGHT", i)), ...Array.from({ length: 10 }, (_, i) => minute("google-wearables", "MODERATE", 600 + i)), minute("apple-health", "LIGHT", 900)];
  const s = googleHealthSummary([], DATE, rows);
  assert.deepEqual(s.wellness.find(r => r.id === DATE).hrZoneMinutes, { light: 1, moderate: 10, vigorous: 0, peak: 0 });
});

test("Today says how the HRV was measured when the source does", () => {
  const sdnn = wellness.map(r => ({ ...r, hrvSource: "apple-health:sdnn" }));
  assert.equal(buildToday({ ...input, health: { wellness: sdnn } }).hrv.metric, "sdnn");
  assert.equal(buildToday(input).hrv.metric, null);
});

test("Before tonight's sleep has synced, Today stays empty and the coming night is the current one", () => {
  // 00:54: the night that ends this morning is not over yet, Google has no HRV for today.
  const early = {
    ...input,
    hour: 0,
    sleep: { sessions: sessions.filter(s => s.date < DATE) },
    health: { wellness: wellness.map(r => (r.id === DATE ? { id: DATE, steps: 37 } : r)) }
  };
  const t = buildToday(early);
  assert.equal(t.readiness.score, null);
  assert.equal(t.sleep, null);
  assert.equal(t.hrv, null);
  // The coming night is the one that ends this morning.
  assert.equal(t.tonight.wake, "07:00", "07:02 to 5 minutes");
  // The day before is still there with ?date=.
  const before = buildToday({ ...early, date: day(-1), hour: null });
  assert.ok(before.readiness.score > 0);
  assert.equal(before.sleep.minutes, 412);
});

test("Today's weather at the week plan's place with the indoor/outdoor advice", () => {
  const location = { name: "Brno", latitude: 49.1951, longitude: 16.6068, source: "search" };
  const sunny = buildToday({ ...input, location, forecast: { code: 1, max: 18.4, min: 7.2, wind: 12, rain: 0, rainProb: 10 } });
  assert.deepEqual(sunny.weather, {
    place: "Brno", code: 1, max: 18, min: 7, wind: 12, rain: 0, rainProb: 10, hours: null, source: null, now: null, next: null, week: null,
    outdoor: { environment: "outdoor", reason: "Podle dostupné předpovědi." },
    outdoorRun: { environment: "outdoor", reason: "Podle dostupné předpovědi." }
  });
  const wet = buildToday({ ...input, location, forecast: { code: 63, max: 11, min: 6, wind: 20, rain: 6.4, rainProb: 90 } });
  assert.equal(wet.weather.outdoor.environment, "indoor");
  assert.match(wet.weather.outdoor.reason, /nepřeje/);
  assert.equal(wet.weather.rain, 6.4);
  const hourly = buildToday({ ...input, location, forecast: { code: 1, max: 18, min: 7, hours: [{ hour: 8, temp: 9, code: 3 }] } });
  assert.deepEqual(hourly.weather.hours, [{ hour: 8, temp: 9, code: 3 }]);
  // Apple Weather's detail: the temperature now, the hours from now and the week with where to train.
  const detail = buildToday({ ...input, location, forecast: { code: 1, max: 18, min: 7, source: "apple", now: { temp: 15.4, code: 2, wind: 21.2, windDirection: 300, daylight: false, feelsLike: 13.6, asOf: "2026-10-28T13:41:00Z" }, next: [{ hour: 15, temp: 15, code: 2, rainProb: 10 }],
    week: [{ date: "2026-10-28", code: 3, max: 6, min: 1, wind: 10, rain: 0, rainProb: 10, hours: [{ hour: 6, temp: 1, code: 3, rainProb: 0 }], outdoors: { ride: null, run: { start: 10, end: 15 } } }] } }).weather;
  assert.deepEqual(detail.now, { temp: 15, code: 2, wind: 21, windDirection: 300, daylight: false, feelsLike: 14, asOf: "2026-10-28T13:41:00Z" });
  // The best hours outside per sport, from the forecast's hours.
  assert.deepEqual(detail.week[0].outdoors, { ride: null, run: { start: 10, end: 15 } });
  assert.equal(detail.next.length, 1);
  assert.equal(detail.week[0].ride.environment, "indoor");
  assert.match(detail.week[0].ride.reason, /Nejvýš 6°/);
  assert.equal(detail.week[0].run.environment, "outdoor");
  assert.match(detail.week[0].run.reason, /Sucho, nejvýš 6°/);
  assert.equal(detail.week[0].hours.length, 1);
  // Apple Weather's forecast is marked, so the app credits it.
  assert.equal(buildToday({ ...input, location, forecast: { code: 1, max: 18, min: 7, source: "apple" } }).weather.source, "apple");
  // A place without a forecast: the season decides, the numbers stay empty.
  const offline = buildToday({ ...input, location, forecast: null });
  assert.equal(offline.weather.place, "Brno");
  assert.equal(offline.weather.max, null);
  assert.match(offline.weather.outdoor.reason, /není dostupná/);
  // No place chosen: no weather, the app offers to set it.
  assert.equal(buildToday(input).weather, null);
  const src = serverSource();
  assert.match(src, /location:place\.location,forecast:place\.forecast/);
  assert.match(src, /cached\(env,ctx,'weather:'/);
});

test('active minutes count vigorous minutes twice, today and since Monday', () => {
  const rows = [
    { id: '2026-10-05', hrZoneMinutes: { light: 90, moderate: 20, vigorous: 10, peak: 0 } },
    { id: '2026-10-04', hrZoneMinutes: { light: 0, moderate: 60, vigorous: 0, peak: 0 } },
    { id: '2026-10-07', hrZoneMinutes: { light: 10, moderate: 15, vigorous: 2, peak: 1 } }
  ];
  assert.deepEqual(activeMinutes(rows, '2026-10-07'), { today: 21, week: 61, target: 150 });
  assert.equal(activeMinutes([{ id: '2026-10-07', steps: 100 }], '2026-10-07'), null);
});

test("Today shows today's HRV even when its source has no baseline yet", () => {
  // Today's value from a new source (Apple Health), every earlier day from Google.
  const fresh = wellness.map(r => r.id === DATE ? { ...r, hrvSource: "apple-health" } : { ...r, hrvSource: "google-wearables" });
  const t = buildToday({ ...input, health: { wellness: fresh } });
  assert.equal(t.hrv.value, 66);
  assert.equal(t.hrv.baseline, null);
});

test("a day's Apple Health HRV wins over Google's copy of it", () => {
  const hrvRow = (source, ms) => ({ data_type: "daily-heart-rate-variability", source_family: source, sample_time: DATE + "T06:00:00Z", value_numeric: ms, payload_json: "{}" });
  const s = googleHealthSummary([hrvRow("apple-health", 48), hrvRow("google-wearables", 61)], DATE);
  assert.equal(s.today.hrv, 48);
  assert.equal(s.today.hrvSource, "apple-health");
});

test("the day's strain target follows readiness, the plan, sleep debt and the zone", async () => {
  const { strainTarget } = await import("../src/app-today.js");
  assert.deepEqual(strainTarget({ readiness: 72, zone: "green" }), { low: 11.1, high: 14.1, mid: 12.6 });
  assert.deepEqual(strainTarget({ readiness: 72, zone: "green", debt: 30 }), { low: 10.6, high: 13.6, mid: 12.1 });
  assert.deepEqual(strainTarget({ readiness: 72, zone: "green", planned: 8.6 }), { low: 9.1, high: 12.1, mid: 10.6 });
  assert.ok(strainTarget({ readiness: 50, zone: "yellow", planned: 18 }).high <= 13.5);
  assert.ok(strainTarget({ readiness: 25, zone: "red" }).high <= 7.5);
  assert.deepEqual(strainTarget({ readiness: 72, zone: "green", rest: true }), { low: 5, high: 8, mid: 6.5 });
  const t = buildToday(input);
  assert.ok(t.strain.target.low < t.strain.target.high);
  assert.equal(t.strain.target.readiness, t.readiness.score);
  assert.equal(t.strain.target.plan, "Silový trénink");
});

test("without a plan the strain target follows readiness under the usual day, never a rest day (D3)", async () => {
  const { strainTarget, usualStrain } = await import("../src/app-today.js");
  // Without a plan and nothing today: no rest-day cap, the usual day caps the high end.
  assert.deepEqual(strainTarget({ readiness: 72, zone: "green", noPlan: true, usual: 13 }), { low: 10, high: 13, mid: 11.5 });
  assert.deepEqual(strainTarget({ readiness: 72, zone: "green", noPlan: true, usual: 16 }), { low: 11.1, high: 14.1, mid: 12.6 });
  // A new athlete without 14 days: at most 12.
  assert.deepEqual(strainTarget({ readiness: 90, zone: "green", noPlan: true }), { low: 9, high: 12, mid: 10.5 });
  assert.ok(strainTarget({ readiness: 25, zone: "red", noPlan: true, usual: 15 }).high <= 7.5);
  // A very quiet usual day never caps below a rest day, and the range never turns over.
  assert.deepEqual(strainTarget({ readiness: 80, zone: "green", noPlan: true, usual: 1.8 }), { low: 5, high: 8, mid: 6.5 });
  for (const debt of [60, 120, 600]) {
    const t = strainTarget({ readiness: 80, zone: "red", noPlan: true, usual: 1.8, debt });
    assert.ok(t.high >= t.low && t.low >= 1, JSON.stringify(t));
  }
  // The usual day: the 80th percentile of the last 28 days, null under 14.
  const day = (i, light, extra = {}) => ({ id: new Date(Date.parse("2026-10-14T12:00:00Z") - i * 86400000).toISOString().slice(0, 10), hrZoneMinutes: { light, moderate: 0 }, ...extra });
  assert.equal(usualStrain(Array.from({ length: 10 }, (_, i) => day(i + 1, 60)), "2026-10-14"), null);
  // 28 days of 10..280 light minutes: the 80th percentile is the 22nd lowest, 220 min = load 440.
  const rows = Array.from({ length: 28 }, (_, i) => day(i + 1, 10 * (i + 1)));
  assert.equal(usualStrain(rows, "2026-10-14"), 18);
  // Today's own row never counts.
  assert.equal(usualStrain([...rows, day(0, 600)], "2026-10-14"), 18);
  // Counted as Today counts a day: the day's TSS and the steps, not only the zones.
  const quiet = Array.from({ length: 28 }, (_, i) => day(i + 1, 20, { steps: 11000 }));
  const intervals = quiet.map(r => ({ id: r.id, ctlLoad: 60 }));
  assert.ok(usualStrain(quiet, "2026-10-14", intervals) > usualStrain(quiet, "2026-10-14") + 4);
  // On Today: no plan anywhere is no rest day, and the plan row says why the target stops.
  const empty = { ...input.daily, training: { planned: [], matched: [], completed: [] } };
  const today = extra => buildToday({ ...input, gym: null, trainingPlan: null, daily: empty, ...extra });
  const free = today({ recovery: { yesterday: {}, tomorrow: {}, gym: {} } });
  assert.equal(free.strain.target.rest, false);
  assert.match(free.strain.target.plan, /^bez plánu/);
  assert.equal(withLang("en", () => today({ recovery: null })).strain.target.plan.replace(", not above your usual volume", ""), "no plan");
  // A plan around today: planned or done yesterday or tomorrow, a gym plan, a running Aurin plan.
  for (const recovery of [{ tomorrow: { planned: [{ name: "Intervaly" }] } }, { yesterday: { matched: [{ name: "Tempo" }] } }, { gym: { "2026-10-15": { exercises: ["Dřep"] } } }]) {
    const t = today({ recovery });
    assert.equal(t.strain.target.rest, true, JSON.stringify(recovery));
    assert.equal(t.strain.target.plan, null);
  }
  assert.equal(today({ trainingPlan: { name: "Maraton" } }).strain.target.rest, true);
  assert.equal(today({ trainingPlan: { name: "Maraton", paused: true } }).strain.target.rest, false);
});

test("the week strip: Monday to Sunday of the day's week, the day's own zone, no zone after it", async () => {
  const { readinessWeek } = await import("../src/app-today.js");
  const week = readinessWeek({ date: "2026-10-14", readiness: { score: 72, zone: "green", rows: [] } });
  assert.deepEqual(week.map(d => d.date), ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"]);
  assert.equal(week[2].zone, "green");
  assert.equal(week[0].zone, null, "no readiness without data");
  assert.ok(week.slice(3).every(d => d.zone === null));
  assert.equal(readinessWeek({ date: "2026-10-18", readiness: { score: null, zone: null, rows: [] } })[0].date, "2026-10-12", "Sunday belongs to its Monday");
});

test("a gym session without TSS gets one from its heart rate or its length, so the strain detail can split the day", () => {
  const wellness = Array.from({ length: 20 }, (_, i) => ({ id: `2026-10-${String(i + 1).padStart(2, "0")}`, restingHR: 56 }));
  const training = { completed: [
    { id: "gym", type: "WeightTraining", averageHeartRate: 115, durationHours: 1.1 },
    { id: "ride", type: "Ride", tss: 40 },
    { id: "nohr", type: "WeightTraining", durationHours: 1 }
  ] };
  const out = withHeartRateLoad(training, wellness, { age: 35 }, "2026-10-17").completed;
  assert.ok(out[0].tss > 0 && out[0].tssFromHeartRate);
  assert.equal(out[1].tss, 40);
  // A gym session without heart rate (logged set by set in Aurin) counts by its length, RPE 6.
  assert.equal(out[2].tss, 36);
  assert.ok(out[2].tssFromLength);
  // Without a resting or max heart rate only the gym's length counts; other sports get nothing guessed.
  const bare = withHeartRateLoad(training, [], {}, "2026-10-17").completed;
  assert.equal(bare[0].tss, 40, "the gym with heart rate counts by its length too");
  assert.equal(bare[1].tss, 40);
  const walk = { completed: [{ id: "walk", type: "Walk", durationHours: 0.5 }] };
  assert.equal(withHeartRateLoad(walk, [], {}, "2026-10-17"), walk);
  // The profile's own max and resting heart rate (Tep a aktivita) are enough, without a birth date.
  const own = withHeartRateLoad(training, [], { hrmax: 188, rhr: 52 }, "2026-10-17").completed;
  assert.ok(own[0].tss > 0 && own[0].tssFromHeartRate);
  const lower = withHeartRateLoad(training, wellness, { age: 35, hrmax: 200 }, "2026-10-17").completed;
  assert.ok(lower[0].tss < out[0].tss, "a higher max heart rate from the profile wins over the age estimate");
});

test("the day's strain counts the training and the steps when the zones saw little (Petr, 2026-10-18)", async () => {
  const { dayStrainParts } = await import("../src/recovery-model.js");
  // 21 light minutes from the watch, a gym hour (17 TSS), a 25 min run (8 TSS), 11,616 steps.
  const parts = dayStrainParts({ zoneMinutes: { light: 21 }, steps: 11616, sessions: [{ tss: 17, sport: "strength", minutes: 63 }, { tss: 8, sport: "run", minutes: 25 }] });
  assert.ok(parts.score > 6 && parts.score < 9, String(parts.score));
  assert.ok(parts.movement > 2, String(parts.movement));
  assert.equal(Math.round((parts.training + parts.movement) * 10) / 10, parts.score);
  // A hard day the zones measured keeps its zone strain.
  const hard = dayStrainParts({ zoneMinutes: { moderate: 60, vigorous: 30 }, steps: 6000, sessions: [{ tss: 40, sport: "ride", minutes: 90 }] });
  assert.equal(hard.score, 15.5);
  // Nothing measured: no score.
  assert.equal(dayStrainParts({}).score, null);
});

test("an iPhone without a watch or ring: noWearable and a strain target steps can reach (audit 14.2, 14.7)", () => {
  // Ten days of steps only: no HRV, no resting heart rate, no nights, no plan.
  const steps = Array.from({ length: 10 }, (_, i) => ({ id: day(i - 9), steps: 7000 }));
  const t = buildToday({ date: DATE, hour: 12, health: { wellness: steps }, sleep: { sessions: [] }, daily: {} });
  assert.equal(t.readiness.score, null);
  assert.equal(t.readiness.noWearable, true);
  assert.deepEqual([t.strain.target.low, t.strain.target.high], [5, 8]);
  // With the watch's data it is not set, and the target stays as before.
  const watch = buildToday({ ...input, hour: 12 });
  assert.equal(watch.readiness.noWearable, false);
  // One resting heart rate in the last 30 days is enough to count as a wearable.
  const one = buildToday({ date: DATE, hour: 12, health: { wellness: [...steps.slice(0, 9), { id: DATE, steps: 7000, restingHR: 52 }] }, sleep: { sessions: [] }, daily: {} });
  assert.equal(one.readiness.noWearable, false);
  assert.deepEqual([one.strain.target.low, one.strain.target.high], [8.5, 11.5]);
});

test("Today returns the morning answer so the question stays answered after a restart (audit T1)", () => {
  assert.equal(buildToday({ ...input, feeling: "tired" }).checkin, "tired");
  assert.equal(buildToday({ ...input, checkin: "sick" }).checkin, "sick", "Sick from the Journal without an answer");
  assert.equal(buildToday({ ...input, checkin: "sick", feeling: "tired" }).checkin, "sick", "Sick from the Journal wins, so Today's texts still hold back");
  assert.equal(buildToday({ ...input, feeling: "fresh" }).readiness.score, buildToday(input).readiness.score, "the answer never moves the number");
  assert.equal(buildToday(input).checkin, null);
  const entry = serverSource();
  assert.match(entry, /isToday\?feelingOf\(env\.DB,date\)/);
  assert.match(entry, /checkin,feeling,trainingPlan/);
});

// Point 10 (Petr 2026-12-23): no bedtime before a night shift or after sleeping in the day.
const daySleep = offset => ({ ...sessions.at(-1), date: day(offset), startTime: day(offset) + "T06:00:00Z", endTime: day(offset) + "T13:00:00Z", durationMin: 400, timeInBedMin: 420 });
const bedRow = t => t.plan.find(p => p.kind === "bedtime");

test("A night shift ticked in the Journal takes tonight's bedtime away, the need stays", () => {
  const plain = buildToday({ ...input, hour: 15 }), t = buildToday({ ...input, hour: 15, nightSigns: { shifts: [DATE] } });
  assert.ok(bedRow(plain));
  assert.equal(bedRow(t), undefined);
  assert.deepEqual([t.tonight.bedtime, t.tonight.wake, t.tonight.nightShift, t.tonight.need], [null, null, true, plain.tonight.need]);
  assert.equal(t.readiness.score, plain.readiness.score, "the readiness does not change");
  assert.ok(bedRow(buildToday({ ...input, hour: 15, nightSigns: { shifts: [day(-1)] } })), "yesterday's shift with a normal night after it");
  const own = { ...input.profile, sleepTonight: { date: DATE, minutes: null, wake: "06:00" } };
  assert.equal(buildToday({ ...input, hour: 15, nightSigns: { shifts: [DATE] }, profile: own }).tonight.wake, "06:00", "the user's own choice for tonight wins");
});

test("After a sleep begun in the day there is no bedtime, after a normal night it is back", () => {
  const before = sessions.filter(s => s.date < DATE);
  const t = buildToday({ ...input, hour: 16, sleep: { sessions: [...before, daySleep(0)] } });
  assert.equal(t.tonight.nightShift, true);
  assert.equal(t.sleep.minutes, 400, "the day's sleep counts as the night");
  const waiting = buildToday({ ...input, hour: 9, sleep: { sessions: [...before.filter(s => s.date !== day(-1)), daySleep(-1)] } });
  assert.equal(waiting.tonight.nightShift, true, "home from the next shift, not asleep yet");
  const off = buildToday({ ...input, hour: 15, sleep: { sessions: [...before.filter(s => s.date < day(-4)), ...[-4, -3, -2, -1].map(daySleep), sessions.at(-1)] } });
  assert.equal(off.tonight.nightShift, undefined);
  assert.equal(off.tonight.wake, "07:00", "the days slept do not move the usual wake time");
});

test("A late night (asleep at 1:30) keeps its bedtime", () => {
  const late = { ...sessions.at(-1), startTime: day(-1) + "T23:30:00Z", endTime: DATE + "T07:00:00Z" };
  assert.ok(bedRow(buildToday({ ...input, hour: 15, sleep: { sessions: [...sessions.slice(0, -1), late] } })));
});

test("A shift ticked in the morning for yesterday holds until a sleep at night; a flight does not look like a shift", () => {
  const before = sessions.filter(s => s.date < DATE), nightSigns = { shifts: [day(-1)] };
  assert.equal(buildToday({ ...input, hour: 8, nightSigns, sleep: { sessions: before } }).tonight.nightShift, true);
  assert.equal(buildToday({ ...input, hour: 8, sleep: { sessions: before } }).tonight.nightShift, undefined);
  // 23:30 to 7:00 in New York is 5:30 to 13:00 in Prague.
  const flown = { ...sessions.at(-1), startTime: DATE + "T03:30:00Z", endTime: DATE + "T11:00:00Z" }, sleep = { sessions: [...before, flown] };
  assert.equal(buildToday({ ...input, hour: 15, sleep }).tonight.nightShift, true);
  assert.equal(buildToday({ ...input, hour: 15, sleep, nightSigns: { shifts: [], moved: true } }).tonight.nightShift, undefined);
});

test("A red day before a night shift says nothing about going to bed", () => {
  const red = { ...input, hour: 15, daily: {}, checkin: null, health: { wellness: wellness.map(r => (r.id === DATE ? { ...r, hrv: 30, restingHR: 66 } : r)) } };
  assert.match(buildToday(red).summary.recommendation, /spát|bed/);
  assert.doesNotMatch(buildToday({ ...red, nightSigns: { shifts: [DATE] } }).summary.recommendation, /spát|bed/);
});
