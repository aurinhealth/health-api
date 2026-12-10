// Setup → "What Aurin found" (A1, approved 2026-11-26): after the import, what
// came in from the last 90 days, in plain numbers, and when the readiness
// score comes. Readiness needs 14 nights with HRV or resting heart rate in the
// last 60 days (recovery-model.js personalBaseline), so with that history the
// score is ready when setup ends; otherwise readyOn is the day the 14th night
// lands if one comes each night. No HRV or resting HR at all: wearable false.
// trainingDays: weekdays that stand out (3+ workouts and 1.5x the average day).
import { primaryNights } from "./readiness.js";

const DAYS = 90, BASELINE_DAYS = 60, BASELINE_MIN = 14;
const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const median = xs => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
const weekday = date => (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;

// today: the user's local date; sessions: sleep sessions (as Today reads them);
// wellness: daily rows {id, hrv, restingHR}; activities: done workouts
// (activityFromRow, duplicates once) with kind and date.
export function buildFound({ today, sessions = [], wellness = [], activities = [] }) {
  const from = shift(today, -DAYS);
  const nights = [...primaryNights(sessions).entries()].filter(([d]) => d > from && d <= today).map(([, s]) => s);
  const sleepMinutes = median(nights.map(s => num(s.durationMin)).filter(Boolean));

  const workouts = activities.filter(a => a && a.kind !== "walk" && a.date > from && a.date <= today);
  // The two weekdays with the most workouts (Monday 0), only when they stand out.
  const byDay = Array(7).fill(0);
  for (const a of workouts) byDay[weekday(a.date)]++;
  const mean = workouts.length / 7;
  const trainingDays = byDay.map((n, i) => ({ i, n })).filter(d => d.n >= 3 && d.n >= 1.5 * mean).sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 2).map(d => d.i).sort((a, b) => a - b);

  const recent = wellness.filter(r => r?.id > from && r.id <= today);
  const rhr = recent.map(r => num(r.restingHR)).filter(Boolean).sort((a, b) => a - b);
  const pct = p => rhr[Math.min(rhr.length - 1, Math.floor(p * (rhr.length - 1)))];
  const restingHR = rhr.length >= 7 ? { low: Math.round(pct(0.25)), high: Math.round(pct(0.75)) } : null;

  // Each measure needs its own 14 days (personalBaseline): HRV and resting HR are counted apart.
  const window = recent.filter(r => r.id < today && r.id >= shift(today, -BASELINE_DAYS));
  const base = Math.max(window.filter(r => num(r.hrv)).length, window.filter(r => num(r.restingHR)).length);
  // A watch or ring that gives HRV or resting HR; sleep alone never brings a score.
  const wearable = recent.some(r => num(r.hrv) || num(r.restingHR));
  const ready = base >= BASELINE_MIN;
  return {
    days: DAYS,
    nights: nights.length,
    workouts: workouts.length,
    sleepMinutes: sleepMinutes == null ? null : Math.round(sleepMinutes),
    trainingDays,
    restingHR,
    readiness: { ready, nights: base, readyOn: ready || !wearable ? null : shift(today, BASELINE_MIN - base) },
    wearable
  };
}
