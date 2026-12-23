// The Health screen of the native iPhone app (ios-native/) in one response:
// readiness with what makes it up, the night and the sleep need and debt,
// heart (HRV, resting heart rate), breathing, skin temperature, oxygen and
// weight. The same recovery model as Today and the web (recovery-model.js).
// Pure: GET /app/api/health loads the inputs.
import { sleepNeedFor, sleepNeedMinutes, weekSleepDebt, bedtimePlan, hrvMetric, wristTempDeviation, sleepIndexParts } from "./recovery-model.js";
import { clockOf, minutesOf, dayStrain, dayStrainNow } from "./app-today.js";
import { readinessFor, readinessRows, primaryNights, sleepIndexFor, isDaySleep, noBedtime } from "./readiness.js";
import { sleepSettings, sleepGoalOn, tonightChoice } from "./energy-profile.js";
import { localDate } from "./user-time.js";
import { latestState, latestBand } from "./health-series.js";
import { weightPoints, weightPace } from "./weight-trend.js";

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const nightDate = s => s?.date || String(s?.endTime || "").slice(0, 10);
// Rounded first: 1379.6 min is 23:00, not 22:00.
const clock = minutes => {
  if (minutes == null) return null;
  const m = Math.round(minutes);
  return String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// Readiness = 70 (the personal normal) + each signal's weighted distance from
// its normal; a raised breathing rate or skin temperature costs 10 each, a
// raised Apple Watch wrist temperature 5 or 10 (recoveryReadiness). These are the "+12 HRV, −5 …" parts of the number.
const WEIGHTS = { hrv: 0.5, restingHR: 0.25, sleep: 0.25 };
// The row lists them in the app's one order: sleep on the left, HRV on the right (as on Today).
const ORDER = ["sleep", "restingHR", "hrv"];
// Today's value and the athlete's usual range for the readiness row: HRV and
// resting heart rate ±1 SD around their own baseline, sleep from 90 % of the
// need (where it starts to cost points) to 105 %.
const r1 = x => Math.round(x * 10) / 10;
function normalRange(key, c) {
  if (key === "sleep") return { value: c.minutes, low: Math.round(c.need * 0.9), high: Math.round(c.need * 1.05) };
  if (c.low == null || c.high == null) return {};
  return { value: r1(c.value), low: r1(c.low), high: r1(c.high) };
}
export function readinessParts(readiness) {
  const c = readiness?.components || {};
  const used = ORDER.filter(k => c[k]);
  const total = used.reduce((s, k) => s + WEIGHTS[k], 0);
  if (readiness?.score == null || !total) return [];
  // cycle: compared with the athlete's luteal normal (cycle tracking).
  const parts = used.map(k => ({ key: k, points: Math.round(WEIGHTS[k] * (c[k].score - 70) / total), ...normalRange(k, c[k]), ...(c[k].cycle ? { cycle: true } : {}) }));
  if (c.respiration?.elevated) parts.push({ key: "respiration", points: -10 });
  if (c.skinTemp?.elevated) parts.push({ key: "skinTemp", points: -10 });
  if (c.wristTemp?.points < 0) parts.push({ key: "wristTemp", points: c.wristTemp.points });
  return parts;
}

// The sleep index's three parts as the night's own values, each with how full
// it is (0–1) for its bar: no points, since they do not always add up (a night
// without stages is rescaled, a device's own score has no parts).
function indexParts(night, need) {
  const p = sleepIndexParts(night, need);
  if (!p) return null;
  const fill = part => round(part.points / part.max, 2);
  return {
    length: { minutes: p.length.minutes, need: p.length.need, fill: fill(p.length) },
    quality: { efficiency: p.quality.efficiency, latency: p.quality.latency, waso: p.quality.waso, fill: fill(p.quality) },
    stages: p.stages ? { share: p.stages.share, fill: fill(p.stages) } : null
  };
}

// The middle half of a list (25th to 75th percentile, nearest rank): "usually".
function middleHalf(values) {
  const v = [...values].sort((a, b) => a - b), at = q => v[Math.round(q * (v.length - 1))];
  return { low: at(0.25), high: at(0.75) };
}

// The user's usual share of deep and REM sleep: the nights with stages from
// the same source as last night (devices stage sleep differently) in the 30
// days before it, from 7 of them.
export const USUAL_NIGHTS = 7;
function usualStages(nights, night, date) {
  if (!night?.stages) return null;
  const share = (n, key) => num(n.stages?.[key]) != null && num(n.durationMin) > 0 ? num(n.stages[key]) / num(n.durationMin) * 100 : null;
  const same = [...nights.entries()]
    .filter(([d, n]) => d < date && d >= shift(date, -30) && (n.source || null) === (night.source || null))
    .map(([, n]) => ({ deep: share(n, "DEEP"), rem: share(n, "REM") }))
    .filter(n => n.deep != null && n.rem != null && n.deep + n.rem > 0);
  if (same.length < USUAL_NIGHTS) return null;
  const range = key => { const r = middleHalf(same.map(n => n[key])); return { low: Math.round(r.low), high: Math.round(r.high) }; };
  return { deep: range("deep"), rem: range("rem"), nights: same.length };
}

// Tonight's sleep need line by line, from sleepNeedFor only (SCI-1): the base
// (8 h, 7.5 h from 65; or the user's own goal), the day's load (0–30 min), low
// HRV (+15), the week's debt (at most +30) and naps (−), and what the limits
// cut off (7–9 h, or 6–10 h with an own goal), so the lines add up to the need.
export function sleepNeedParts(n, { age, goal } = {}) {
  if (!n || n.need == null) return [];
  const base = sleepNeedMinutes({ age, goal });
  const parts = [{ key: goal != null ? "goal" : "base", minutes: base }, { key: "load", minutes: n.base - base }, { key: "hrv", minutes: n.hrv }, { key: "debt", minutes: n.debt }, { key: "naps", minutes: -n.naps }];
  const sum = parts.reduce((t, p) => t + p.minutes, 0);
  if (n.need !== sum) parts.push({ key: "limit", minutes: n.need - sum });
  return parts.filter((p, i) => i === 0 || p.minutes);
}

// daily and gym: the day's analysis and gym plan (as /today reads them), for tonight's need; null in older callers.
export function buildHealth({ date, hour = null, health = {}, fitness = {}, sleep = {}, weight = {}, profile = {}, checkin = null, muscle = [], daily = null, gym = null, nightSigns = null }) {
  const google = Array.isArray(health.wellness) ? health.wellness : [];
  const intervals = (Array.isArray(fitness.wellness) ? fitness.wellness : []).filter(r => r.id <= date);
  const rows = readinessRows(google, intervals, date);
  const sessions = Array.isArray(sleep.sessions) ? sleep.sessions : [];
  const nights = primaryNights(sessions);
  const age = num(profile.age);
  const sleepSet = sleepSettings(profile);
  const goalOn = d => sleepGoalOn(sleepSet, d);
  const needOn = d => sleepNeedFor({ date: d, age, goal: goalOn(d), goalOn, strain: dayStrain(google, shift(d, -1)), rows, sessions });

  // Readiness today and for the last 14 days, the same as Today and the
  // coaches (readiness.js). The morning check-in lowers today's number as on
  // Today (applyCheckin); what it took off is its own part.
  const readinessOn = d => readinessFor({ date: d, rows, sessions, profile });
  const readiness = readinessFor({ date, rows, sessions, profile, checkin }), body = readiness.body;
  const pastDays = Array.from({ length: 14 }, (_, i) => shift(date, i - 13)).map(d => ({ date: d, r: d === date ? readiness : readinessOn(d) }));
  const history = pastDays
    .map(({ date: d, r }) => ({ date: d, value: r.score }))
    .filter(p => p.value != null);

  // Last night, the week of nights and the coming night.
  // The same night as Today's sleep (app-today.js): a short night too.
  const night = nights.get(date) || readiness.night || null;
  const needToday = needOn(date);
  const stages = night?.stages || {};
  const stageMin = key => round(num(stages[key]));
  const sleepDay = hour != null && hour < 6 && !night ? shift(date, -1) : date;
  // Tonight's need from today's strain as Today counts it (done sessions too),
  // with the day's analysis and gym plan the route reads; else the zones alone.
  const strainToday = sleepDay === date && daily ? dayStrainNow({ date, hour, daily, google, profile, gym }).strainParts.score : null;
  const tonightGoal = goalOn(shift(sleepDay, 1));
  const tonight = strainToday != null ? sleepNeedFor({ date: shift(sleepDay, 1), age, goal: tonightGoal, goalOn, strain: strainToday, rows, sessions }) : needOn(shift(sleepDay, 1));
  const choice = tonightChoice(sleepSet, sleepDay, tonight.need);
  const offBed = noBedtime({ nights, date, evening: sleepDay, signs: nightSigns, tonight: sleepSet.tonight });
  const plan = offBed ? null : bedtimePlan({
    date: sleepDay,
    wake: choice.wake,
    usual: sleepSet.usual,
    need: choice.need,
    nights: [...nights.values()].filter(n => nightSigns?.moved || !isDaySleep(n)).map(n => ({ date: nightDate(n), wakeMin: minutesOf(n.endTime), durationMin: num(n.durationMin), timeInBedMin: num(n.timeInBedMin) }))
  });
  // The week's debt as Today counts it (naps too), up to last night.
  const debt = weekSleepDebt(sessions, date, { age, goal: sleepSet.goal, goalOn });
  // Each night with its own need (weekday and weekend goals differ): the widget counts reached nights by it (Astra check of 677).
  const week = Array.from({ length: 7 }, (_, i) => shift(date, i - 6)).map(d => ({ date: d, value: round(num(nights.get(d)?.durationMin)) })).filter(p => p.value != null).map(p => ({ ...p, need: p.date === date ? needToday.need : needOn(p.date).need }));
  // The sleep index of the last 14 nights with its average and the user's
  // usual range (the middle half of them, from 7 nights). No database reads:
  // the 30 days of nights are loaded already. A past night's need is the one
  // its own readiness used, as Today showed its index that morning.
  const indexNights = pastDays
    .map(({ date: d, r }) => ({ date: d, value: nights.get(d) ? sleepIndexFor(nights.get(d), d === date ? needToday.need : r.need.need) : null }))
    .filter(p => p.value != null);
  // The range leaves the newest night out: the night being rated is not part
  // of its own usual (as oxygen's, audit 16.3), from 7 nights before it.
  const indexBefore = indexNights.slice(0, -1);
  const indexUsual = indexBefore.length >= USUAL_NIGHTS ? middleHalf(indexBefore.map(p => p.value)) : null;

  // Regularity: bedtimes of the last 14 nights (minutes after 18:00 so that
  // 23:30 and 00:30 are an hour apart, not 23).
  const beds = Array.from({ length: 14 }, (_, i) => shift(date, i - 13))
    .map(d => ({ date: d, start: minutesOf(nights.get(d)?.startTime) }))
    .filter(p => p.start != null)
    .map(p => ({ date: p.date, value: (p.start - 18 * 60 + 1440) % 1440 }));
  const bedAvg = mean(beds.map(b => b.value));
  const bedSd = beds.length >= 3 ? Math.sqrt(beds.reduce((s, b) => s + (b.value - bedAvg) ** 2, 0) / (beds.length - 1)) : null;

  // Series for the widgets, from the readiness's own rows: today's point is
  // the value Today and the detail's big number show (the morning lock,
  // readiness.js), not a later reading of the same day.
  const series = (key, n, d = 0, from = readiness.rows) => from.filter(r => r.id <= date && r.id > shift(date, -n) && num(r[key]) != null && (key === "skinTempDeviation" || num(r[key]) > 0)).map(r => ({ date: r.id, value: round(num(r[key]), d) }));
  const c = readiness.components || {};
  // HRV and resting heart rate for 90 days: Health's detail charts pick 7, 30
  // or 90 of them.
  // HRV from one source only, the one of the newest morning, as its usual
  // range (recoveryReadiness, hrvStatusLow): WHOOP's RMSSD before a switch and
  // Apple Watch's SDNN after it are two scales, so a mixed line and average
  // would mislead. A day of another source counts by its value in hrvBySource.
  const hrvNewest = readiness.rows.filter(r => r.id <= date && num(r.hrv) > 0).reduce((a, r) => !a || r.id > a.id ? r : a, null);
  const hrvSource = hrvNewest?.hrvSource || "";
  const hrvRows = readiness.rows.map(r => ({ id: r.id, hrv: (r.hrvSource || "") === hrvSource ? r.hrv : r.hrvBySource?.[hrvSource] ?? null }));
  const hrvSeries = series("hrv", 90, 0, hrvRows), rhrSeries = series("restingHR", 90);
  const lastWeek = hrvSeries.filter(p => p.date > shift(date, -7)).map(p => p.value);
  const today = readiness.rows.find(r => r.id === date) || {};
  const respiration = series("respiration", 14, 1);
  const skin = series("skinTempDeviation", 14, 2);
  // Oxygen from the watch (Apple Health, Google) first, Intervals.icu filling the rest (mergeWellnessRows).
  const spo2 = series("spO2", 14, 1);
  const walkingHR = series("walkingHR", 90), hrRecovery = series("hrRecovery", 90);
  // Apple Watch's wrist temperature in sleep (°C) for the last 30 nights; the
  // deviation is the last night against the median of the 28 nights before
  // it (recovery-model.js wristTempDeviation), null under 7 of them.
  // `deviations` is each of the last 14 nights against its own 28 nights
  // before (the Health card's bars), nights without a baseline left out.
  const wrist = series("wristTemp", 30, 2), wristLast = wrist.length ? wristTempDeviation(readiness.rows, date) : null;
  const wristDeviations = wristLast ? wrist.filter(p => p.date > shift(date, -14)).map(p => ({ date: p.date, value: wristTempDeviation(readiness.rows, p.date)?.deviation ?? null })).filter(p => p.value != null) : [];

  // Weight: 90 days of weighings, the 30-day change of the trend and body fat
  // from Intervals.icu wellness (Google Health body fat synced there).
  // The trend (weight-trend.js) is worked out over all of them first.
  const weighings = weightPoints(weight.records, date), weights = weighings.filter(p => p.date > shift(date, -90));
  const avg = (from, to) => mean(weights.filter(p => p.date > from && p.date <= to).map(p => p.value));
  const nowAvg = avg(shift(date, -7), date), monthAgo = avg(shift(date, -37), shift(date, -30));
  const fat = series("bodyFat", 60, 1, intervals);
  // Lean body mass (kg, everything but fat, not muscle alone) from a scale, the last reading of each day.
  const leanByDay = new Map();
  for (const r of Array.isArray(muscle) ? muscle : []) {
    const t = new Date(r.sample_time), d = Number.isFinite(+t) ? localDate(t) : null, v = num(r.value_numeric);
    if (d && d <= date && d > shift(date, -60) && v > 0) leanByDay.set(d, round(v, 1));
  }
  const lean = [...leanByDay].sort((a, b) => a[0].localeCompare(b[0])).map(([d, value]) => ({ date: d, value }));

  // within / slightly / far from the usual band for the newest value, as the
  // detail charts judge each point (health-series.js), so every screen agrees.
  const state = metric => latestState(readiness.rows, date, metric);
  const states = Object.fromEntries(["hrv", "restingHR", "respiration", "oxygen", "walkingHR", "hrRecovery"].map(k => [k, state(k)]).filter(([, v]) => v));

  return {
    status: "ok",
    date,
    // Keyed as the series metrics; a metric without 14 days of baseline has no state.
    states,
    readiness: {
      score: readiness.score,
      zone: readiness.zone,
      missing: readiness.missing || [],
      flags: readiness.flags || [],
      // A baseline carried over from another source until the new one has 14 days.
      provisional: !!readiness.provisional,
      // Days of baseline so far while a new athlete has under 14 (recovery-model.js).
      learningDays: readiness.learningDays ?? null,
      parts: [...readinessParts(body), ...(body.score != null && readiness.score < body.score ? [{ key: "checkin", points: readiness.score - body.score }] : [])],
      // The check-in question is gone; the only answer left is Nemoc from Deník
      // (morning-checkin.js), shown as its own part, so no answer card.
      checkin: null,
      hrv: c.hrv ? round(c.hrv.value) : null,
      restingHR: c.restingHR ? round(c.restingHR.value) : null,
      sleepMinutes: c.sleep ? c.sleep.minutes : null,
      strainYesterday: dayStrain(google, shift(date, -1)),
      history
    },
    sleep: {
      night: night ? {
        date,
        minutes: num(night.durationMin),
        inBedMinutes: num(night.timeInBedMin),
        index: sleepIndexFor(night, needToday.need),
        start: clockOf(night.startTime),
        end: clockOf(night.endTime),
        latencyMinutes: round(num(night.latencyMin ?? night.minutesToFallAsleep)),
        efficiency: num(night.timeInBedMin) > 0 && num(night.durationMin) ? Math.round(num(night.durationMin) / num(night.timeInBedMin) * 100) : null,
        stages: stageMin("DEEP") != null || stageMin("REM") != null ? { deep: stageMin("DEEP") ?? 0, light: stageMin("LIGHT") ?? 0, rem: stageMin("REM") ?? 0, awake: stageMin("AWAKE") ?? 0 } : null,
        // What makes up the index (sleep detail); null when the index is the device's own score.
        parts: indexParts(night, needToday.need),
        // "usually 15–20 %" under deep and REM sleep, from 7 nights of the same source.
        usual: usualStages(nights, night, date)
      } : null,
      week,
      // Last 14 nights: the index of each, its average and the usual range.
      index: indexNights.length >= 2 ? { nights: indexNights, average: Math.round(mean(indexNights.map(p => p.value))), low: indexUsual?.low ?? null, high: indexUsual?.high ?? null } : null,
      need: needToday.need,
      tonight: { need: tonight.need, parts: sleepNeedParts(tonight, { age, goal: tonightGoal }), base: sleepNeedMinutes({ age, goal: tonightGoal }), autoNeed: sleepNeedMinutes({ age, goal: sleepSet.goal }), strain: tonight.base - sleepNeedMinutes({ age, goal: tonightGoal }), goalSet: tonightGoal != null, wakeSet: plan?.wakeSource === "setting", hrv: tonight.hrv, debt: tonight.debt, naps: tonight.naps, bedtime: plan ? clock(plan.bed) : null, wake: plan ? clock(plan.wake) : null, ...(offBed ? { nightShift: true } : {}),
        // The planned night (Spánek): its evening, the sleep it plans (the need or
        // the user's own length), the time in bed and the user's choices.
        date: sleepDay, sleep: choice.need, inBed: plan ? plan.inBed : null, chosen: choice.chosen, wakeOnce: choice.wakeOnce,
        // The usual wake time to keep from now on (the route saves it and leaves it out).
        ...(plan?.pin ? { wakePin: plan.pin } : {}) },
      debt: debt ? { minutes: debt.minutes, nights: debt.nights } : null,
      regularity: beds.length >= 3 ? { bedtime: clock(bedAvg + 18 * 60), spread: Math.round(bedSd), nights: beds.map(b => ({ date: b.date, value: b.value })) } : null
    },
    // metric: "rmssd" or "sdnn" when the source said how it measures (Apple Health), else null.
    hrv: c.hrv ? { value: round(c.hrv.value), baseline: round(c.hrv.baseline), low: round(c.hrv.low), high: round(c.hrv.high), trend: c.hrv.trend, week: round(mean(lastWeek)), metric: hrvMetric(today), series: hrvSeries } : hrvSeries.length ? { value: null, baseline: null, low: null, high: null, trend: null, week: round(mean(lastWeek)), metric: hrvMetric(today), series: hrvSeries } : null,
    // low and high: the usual range readiness weighs it against (recovery-model.js), the same on Today and the detail.
    restingHR: rhrSeries.length ? { value: c.restingHR ? round(c.restingHR.value) : round(num(today.restingHR)), baseline: c.restingHR ? round(c.restingHR.baseline, 1) : null, low: c.restingHR ? round(c.restingHR.low, 1) : null, high: c.restingHR ? round(c.restingHR.high, 1) : null, series: rhrSeries } : null,
    respiration: respiration.length ? { value: c.respiration ? round(c.respiration.value, 1) : respiration.at(-1).value, baseline: c.respiration ? round(c.respiration.baseline, 1) : null, ...(latestBand(readiness.rows, date, "respiration") || { low: null, high: null }), elevated: !!c.respiration?.elevated, series: respiration } : null,
    skinTemp: skin.length ? { deviation: c.skinTemp ? round(c.skinTemp.deviation, 2) : skin.at(-1).value, elevated: !!c.skinTemp?.elevated, series: skin } : null,
    // The usual range the chart draws (health-series.js); without one low = high = the value, which the app shows without a range.
    oxygen: spo2.length ? { value: spo2.at(-1).value, ...(latestBand(readiness.rows, date, "oxygen") || { low: spo2.at(-1).value, high: spo2.at(-1).value }), series: spo2 } : null,
    walkingHR: walkingHR.length ? { value: walkingHR.at(-1).value, series: walkingHR } : null,
    hrRecovery: hrRecovery.length ? { value: hrRecovery.at(-1).value, series: hrRecovery } : null,
    wristTemp: wristLast ? { value: round(wristLast.value, 2), deviation: wristLast.deviation, series: wrist, deviations: wristDeviations } : null,
    weight: weights.length ? {
      latest: weights.at(-1).value,
      date: weights.at(-1).date,
      average: round(nowAvg, 1),
      change: nowAvg != null && monthAgo != null ? round(nowAvg - monthAgo, 1) : null,
      goal: num(profile.targetWeight),
      trend: weights.at(-1).trend,
      pace: weightPace(weighings, date),
      series: weights,
      bodyFat: fat.length ? { value: fat.at(-1).value, change: fat.length > 1 ? round(fat.at(-1).value - fat[0].value, 1) : null, series: fat } : null,
      muscle: lean.length ? { value: lean.at(-1).value, change: lean.length > 1 ? round(lean.at(-1).value - lean[0].value, 1) : null, series: lean } : null
    } : null
  };
}
