// The day's workouts on the Food screen (food version; Petr 2026-11-29): each
// session at its time between the meals. A planned session without a time
// (Intervals.icu's "any time") goes where that sport usually starts on that
// weekday over the last 8 weeks, else at 17:00, marked as a guess the app
// lets the user move.
import { daySessions } from "./app-training.js";
import { clockOf } from "./app-today.js";
import { groupOfType, watchType } from "./activity-type.js";
import { carbsPerHour } from "./workout-explanation.js";
import { isHardSession } from "./session-intensity.js";

export const HISTORY_DAYS = 56, FALLBACK_TIME = "17:00";
// The ride and run cell (nutritionist 2026-11-26, Petr: "Eat kcal"): what to
// eat on the way, the same carbs per hour as the workout card (carbsPerHour),
// and from an hour on what to drink per hour.
// Ride 600 ml/h, run 500 (ACSM, Sawka 2007: about 400–800 ml/h; approved plan 6.4).
export const DRINK_ML_PER_HOUR = { ride: 600, run: 500 }, DRINK_FROM_MIN = 61;
export function workoutFuel(s, levels = {}) {
  const sport = s.sport === "ride" || s.sport === "run" ? s.sport : null, m = Number(s.minutes) || 0;
  if (!sport || !m) return null;
  // A recovery ride or run takes the recovery row of the CARBS table (30 g/h from 90 min), not endurance.
  const system = isHardSession({ name: s.title, tss: s.tss, durationHours: m / 60 }, sport) ? "threshold"
    : /recovery|regenera/i.test(String(s.title || "")) ? "recovery" : "endurance";
  const perHour = carbsPerHour(m, system, sport, levels[sport]?.level ?? null) || 0;
  const eat = perHour ? Math.round(perHour * m / 60 * 4 / 10) * 10 : 0;
  const eatPerHour = perHour ? Math.round(perHour * 4 / 10) * 10 : 0;
  const fuel = {
    ...(eat ? { eatKcal: eat } : {}),
    ...(perHour ? { carbsPerHour: perHour, eatKcalPerHour: eatPerHour } : {}),
    ...(m >= DRINK_FROM_MIN ? { drinkMlPerHour: DRINK_ML_PER_HOUR[sport] } : {})
  };
  return Object.keys(fuel).length ? fuel : null;
}
const weekday = date => new Date(date + "T12:00:00Z").getUTCDay();
const sportOf = type => groupOfType(type) || "other";
const minutes = clock => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const clock = m => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// The median start of that sport on that weekday, to 15 minutes; null without one.
export function usualTime(history, sport, date) {
  const day = weekday(date);
  const starts = history
    .filter(h => h.sport === sport && h.time && weekday(h.date) === day)
    .map(h => minutes(h.time)).sort((a, b) => a - b);
  if (!starts.length) return null;
  const mid = starts[Math.floor((starts.length - 1) / 2)];
  // A start late in the evening stays that evening: 23:53 is 23:45, not 00:00 (app audit F13).
  return clock(Math.min(Math.round(mid / 15) * 15, 24 * 60 - 15));
}

// history(): [{ date, time, sport }] of done activities before the day, read
// only when a session has no time.
// levels: the athlete's experience by sport (Profile → Experience), which caps the carbs per hour.
export async function foodWorkouts(date, training, history = async () => [], levels = {}) {
  const sessions = daySessions(date, date, training || {}, null).sessions.filter(s => s.status !== "missed");
  const past = sessions.some(s => !s.time) ? await history().catch(() => []) : [];
  return sessions
    .map(s => {
      const time = s.time || usualTime(past, s.sport, date);
      const fuel = workoutFuel(s, levels);
      return { id: s.id, title: s.title, sport: s.sport, status: s.status, minutes: s.minutes || null, time: time || FALLBACK_TIME, guessed: !s.time, ...(fuel ? { fuel } : {}) };
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

// The done activities of the 8 weeks before the day, start and type only.
export async function workoutHistory(db, userId, date) {
  const from = new Date(Date.parse(date + "T00:00:00Z") - HISTORY_DAYS * 86400000).toISOString().slice(0, 10);
  // Watch workouts from Apple Health and Google count too (app audit F4); a
  // copy of a workout already in Intervals.icu is marked duplicate.
  const rows = await db.prepare(`SELECT start_time, json_extract(payload_json, '$.type') AS type, json_extract(payload_json, '$.exercise.exerciseType') AS exercise FROM health_datapoints
    WHERE user_id = ? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise')
      AND ((source_family IN ('intervals','local','wahoo') AND data_type = 'activity') OR (source_family IN ('google-wearables','apple-health') AND data_type = 'exercise'))
      AND start_time >= ? AND start_time < ? AND (record_role IS NULL OR record_role != 'duplicate')`).bind(userId, from, date).all();
  return (rows.results || []).map(r => ({ date: String(r.start_time || "").slice(0, 10), time: clockOf(r.start_time), sport: sportOf(r.type || watchType(r.exercise)) }));
}
