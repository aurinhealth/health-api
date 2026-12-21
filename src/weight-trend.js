// Weight's trend and weekly pace, the one place that works them out: Health's
// weight (app-health.js) and its chart (GET /app/api/health/series?metric=weight).
// Pure: the caller loads the weighings.
//
// The scale moves 1 to 2 kg with water and food, so the trend follows it slowly:
// an exponential average that gives a weighing the weight of the days since the
// last one, so weekly and daily weighings make the same line. The pace is the
// straight line through the weighings of the last 28 days, not the difference
// of two of them. No goal date is worked out from it.
import { localDate } from "./user-time.js";

const DAY = 86400000;
// Days in which the trend takes in about two thirds of a lasting change.
export const TREND_DAYS = 10;
export const PACE_DAYS = 28, PACE_MIN_SPAN = 14, PACE_MIN_COUNT = 5;

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
const at = date => Date.parse(date + "T12:00:00Z") / DAY;

// Every weighing up to `date` with the trend after it, oldest first.
export function weightPoints(records, date) {
  const list = (Array.isArray(records) ? records : [])
    .map(r => ({ date: localDate(r.sample_time || r.start_time), value: num(r.value_numeric) }))
    .filter(p => p.date && p.date <= date && p.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  // One step a day, by the day's mean: two weighings of one morning are not two days.
  const days = new Map();
  for (const p of list) (days.get(p.date) || days.set(p.date, []).get(p.date)).push(p.value);
  let trend = null, last = null;
  const trends = new Map();
  for (const [d, values] of days) {
    const value = values.reduce((a, b) => a + b, 0) / values.length, t = at(d);
    trend = trend == null ? value : trend + (1 - Math.exp(-(t - last) / TREND_DAYS)) * (value - trend);
    last = t;
    trends.set(d, round(trend, 2));
  }
  return list.map(p => ({ ...p, trend: trends.get(p.date) }));
}

// kg a week over the last 28 days (minus is down), or null: under 5 days with
// a weighing, less than two weeks between the first and the last, or none in
// the last two weeks says nothing about now.
export function weightPace(points, date) {
  const days = new Map();
  for (const p of points) if (at(p.date) > at(date) - PACE_DAYS) (days.get(p.date) || days.set(p.date, []).get(p.date)).push(p.value);
  const xs = [...days.keys()].map(at), ys = [...days.values()].map(v => v.reduce((a, b) => a + b, 0) / v.length);
  if (xs.length < PACE_MIN_COUNT || xs.at(-1) - xs[0] < PACE_MIN_SPAN || at(date) - xs.at(-1) > PACE_MIN_SPAN) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  return round(slope * 7, 2) || 0;
}

// The chart's answer for one period: every weighing, never weekly averages.
export function buildWeightSeries({ records, range, days, date }) {
  const all = weightPoints(records, date), from = at(date) - days;
  return {
    status: "ok", metric: "weight", range, date, weekly: false,
    points: all.filter(p => at(p.date) > from),
    trend: all.at(-1)?.trend ?? null, pace: weightPace(all, date)
  };
}
