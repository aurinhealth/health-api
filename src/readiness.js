// One readiness for every place that shows or uses it: Today and Health in the
// app (app-today.js, app-health.js), the ride and run coach
// (cycling-coach-v2.js), the gym coach (adaptive-engine.js) and the day review
// (coach-review.js). Each used to call the recovery model with its own inputs
// (no sleep goal, no strain of the day before, a shorter wellness history), so
// the coach could quote another number than Today. They all come here now
// with the same inputs:
// - the wellness rows: Google Health / Apple Health days merged with 90 days of
//   Intervals.icu wellness (mergeWellnessRows), up to the day;
// - the sleep sessions (Google Health, Apple Health, Intervals.icu nights) and
//   the main night of the day (primaryNights);
// - the sleep need from the profile's age and sleep goal, the strain of the
//   day before and the sleep history (sleepNeedFor);
// - Sick from the Journal on top (applyCheckin); the morning answer never;
// - with cycle tracking on (profile.cycle, dashboard-shared.js), the phase of
//   each day, so the luteal rise is the athlete's normal (cycle-model.js).
// Pure: the callers load the inputs.
import { mergeWellnessRows, recoveryReadiness, applyCheckin, sleepNeedFor, sleepIndexScore, heartRateLoad, strainScore } from "./recovery-model.js";
import { sleepSettings, sleepGoalOn } from "./energy-profile.js";
import { markCyclePhases } from "./cycle-model.js";
import { localDateTime } from "./user-time.js";

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const nightDate = s => s?.date || String(s?.endTime || "").slice(0, 10);

// Days of Intervals.icu wellness every caller loads: the 60-day baseline and
// the 30-day settling of its spread need the two months before the day.
export const READINESS_WELLNESS_DAYS = 90;

// The main night of each day (naps and short fragments left out).
export function primaryNights(sessions) {
  const byDay = new Map();
  for (const s of sessions || []) {
    if (!s || s.nap || !(num(s.durationMin) >= 180)) continue;
    const d = nightDate(s), best = byDay.get(d);
    if (d && (!best || num(s.durationMin) > num(best.durationMin))) byDay.set(d, s);
  }
  return byDay;
}

// Shift work (Petr 2026-12-23): a main sleep begun between 5:00 and 18:00 is
// the sleep after a night shift. It counts as any night, but no bedtime is
// planned from it (app-today.js, app-health.js) nor on its day (noBedtime).
export function isDaySleep(night) {
  const hour = night?.startTime ? localDateTime(night.startTime).slice(11, 13) : "";
  return hour >= "05" && hour < "18";
}

// No bedtime on the evening of `evening`: a night shift in the Journal for it
// or, until a sleep begun at night follows, for the night before (`signs`,
// morning-checkin.js bedtimeSigns), or the last sleep (of `date` or the day
// before) began in the day. The user's own choice for that one night
// (energy-profile.js sleepSettings.tonight) wins.
export function noBedtime({ nights, date, evening, signs, tonight }) {
  if (tonight?.date === evening) return false;
  const before = d => new Date(Date.parse(d + "T12:00:00Z") - 864e5).toISOString().slice(0, 10);
  const shifts = signs?.shifts || [], night = nights.get(date), day = n => !signs?.moved && isDaySleep(n);
  return shifts.includes(evening) || (shifts.includes(before(evening)) && (!night || day(night))) || day(night || nights.get(before(date)));
}

// A night under 3 hours (primaryNights leaves it out): the day's longest sleep
// of 30 minutes or more that is not a nap and ended before 13:00 local time
// (or has no times, an Intervals.icu copy). It counts, so a sleepless night
// never raises the score by leaving the sleep out (Today audit point 5).
export const SHORT_NIGHT_MIN = 30, FULL_NIGHT_MIN = 180;
export function shortNight(sessions, date) {
  let best = null;
  for (const s of sessions || []) {
    const minutes = num(s?.durationMin);
    if (!s || s.nap || !(minutes >= SHORT_NIGHT_MIN && minutes < FULL_NIGHT_MIN) || nightDate(s) !== date) continue;
    if (s.endTime && localDateTime(s.endTime).slice(11, 16) >= "13:00") continue;
    if (!best || minutes > num(best.durationMin)) best = s;
  }
  return best;
}

// The wellness rows the readiness reads: Google and Apple days first,
// Intervals.icu filling the rest, nothing after the day.
export function readinessRows(google, intervals, date) {
  const upTo = list => (Array.isArray(list) ? list : []).filter(r => r && r.id && (!date || r.id <= date));
  return mergeWellnessRows(upTo(google), upTo(intervals));
}

// The day's strain on the 0–21 scale from its heart-rate zones, null without.
export function strainOn(rows, date) {
  const load = heartRateLoad((rows || []).find(r => r && r.id === date)?.hrZoneMinutes);
  return load == null ? null : strainScore(load);
}

// Readiness for `date`. `rows` are merged wellness rows when the caller has
// them already, otherwise `google` (Google/Apple days) and `intervals`
// (Intervals.icu wellness) are merged here. `profile` gives the age and the
// sleep goal, `checkin` Sick from the Journal (only "sick" acts, recovery-model.js applyCheckin).
// Returns the readiness after the check-in (score, zone, components, flags,
// missing, provisional, checkin) with the body's own number (`body`), the
// sleep need (`need`: need, base, hrv, debt, naps), the night and the rows.
export function readinessFor({ date, rows = null, google = [], intervals = [], sessions = [], profile = null, checkin = null } = {}) {
  const list = Array.isArray(sessions) ? sessions : [];
  const nights = primaryNights(list);
  const live = nights.get(date) || shortNight(list, date);
  const locked = profile?.readinessLocks?.[date] || null;
  const raw = Array.isArray(rows) ? rows.filter(r => r && r.id && r.id <= date) : readinessRows(google, intervals, date);
  const own = sleepHRV(raw, nights, list);
  // The day's HRV was left out as measured awake: the number it gave is what the missing night takes away.
  const awake = num(raw.find(r => r.id === date)?.hrv) > 0 && !(num(own.find(r => r.id === date)?.hrv) > 0);
  // The rest of a night locked at a wake-up brings its own night signals
  // too (HRV, resting HR, breathing, temperature), and so does the main
  // device's night arriving after another watch's: the lock is set anew.
  // A lock from the Intervals.icu copy (a night without times) gives way to
  // the night from the main source (Google, Apple) once it arrives.
  const lock = locked && ((locked.night && (continues(live, locked.night) || fromCopy(locked.night, live))) || otherDevice(locked, own.find(r => r.id === date))) ? null : locked;
  const plain = withLock(own, date, lock);
  const merged = profile?.cycle ? markCyclePhases(plain, profile.cycle) : plain;
  const sleepSet = sleepSettings(profile || {});
  const need = sleepNeedFor({ date, age: num(profile?.age), goal: sleepGoalOn(sleepSet, date), goalOn: d => sleepGoalOn(sleepSet, d), strain: strainOn(merged, shift(date, -1)), rows: merged, sessions: list });
  const night = lock?.night || live;
  const body = withoutNight(recoveryReadiness({ rows: merged, date, night, sleepNeed: need.need }), night, tracksSleep(nights, date), awake);
  return { ...applyCheckin(body, checkin), body, need, night, rows: merged };
}

// Nights are usually recorded: one in the 14 days before the day.
const tracksSleep = (nights, date) => [...nights.keys()].some(d => d < date && d >= shift(date, -14));

// HRV is a measure of the night: the baseline and the usual range come from
// sleep. Without a night the iPhone falls back to readings taken awake that
// day (AppleHealth.swift dailyHRV), lower and not comparable with the nights
// (a tester, 2026-11-25: watch left off at night, 33 ms shown against the
// usual 33 to 60). So while nights are usually recorded, a day without its
// night has no HRV: not on Today and not in the baseline. Resting heart rate
// stays, the watch works it out from the whole day.
function sleepHRV(rows, nights, sessions) {
  return rows.map(r => {
    if (!(num(r.hrv) > 0) || nights.has(r.id) || shortNight(sessions, r.id) || !tracksSleep(nights, r.id)) return r;
    const { hrv, hrvSource, hrvBySource, ...rest } = r;
    return rest;
  });
}

// The night decides how far the number goes (Today audit point 5, Craven 2022:
// acute sleep loss costs ~7.5 % performance):
// - a short night (under 3 h) caps it at the top of yellow, flagged "short_night";
// - no night while the athlete's nights are usually recorded gives no number,
//   flagged "no_night": a sleepless night and a watch left on the table look
//   the same, so resting heart rate shows without a score (HRV needs the
//   night, sleepHRV).
// Without any recorded nights (no sleep tracking) the score stays as it is.
const YELLOW_TOP = 66;
function withoutNight(body, night, tracks, awake = false) {
  if (body.score == null && !(awake && !night && tracks)) return body;
  if (!night) return tracks ? { ...body, score: null, zone: null, flags: [...body.flags, "no_night"] } : body;
  if (!(num(night.durationMin) < FULL_NIGHT_MIN)) return body;
  return { ...body, score: Math.min(body.score, YELLOW_TOP), zone: body.zone === "green" ? "yellow" : body.zone, flags: [...body.flags, "short_night"] };
}

// The morning readiness stays all day (Petr, 2026-10-14): Fitbit, Google and
// Apple recompute the day's resting heart rate during the day and HRV,
// breathing or temperature can arrive late, so the number used to drift (60
// in the morning, over 70 in the evening). The first readiness of the day
// with its night is locked (readiness-lock.js): the night and these signals
// of the day then come from the lock; a signal the lock lacks still fills in.
// Each group is taken from the lock whole (a value with its source).
const LOCK_GROUPS = [["hrv", "hrvSource"], ["restingHR", "restingHRSource"], ["respiration", "respirationSource"], ["skinTempDeviation", "skinTempSd"], ["wristTemp"]];
const present = v => v !== null && v !== undefined && v !== "";

// What to lock for `date` from a readiness (readinessFor's result): the day's
// signals and its night, or null while the night or the number is missing.
export function readinessLockOf(readiness, date) {
  if (readiness?.body?.score == null || !readiness.night) return null;
  const today = (readiness.rows || []).find(r => r && r.id === date);
  if (!today) return null;
  const row = {};
  for (const group of LOCK_GROUPS) if (present(today[group[0]])) for (const key of group) if (present(today[key])) row[key] = today[key];
  return { row, night: readiness.night };
}

// A night locked at a wake-up (up at 6:17, asleep again until 9:00) is not
// the whole night: the live one that runs on past its end replaces it.
function continues(live, locked) {
  const t = v => Date.parse(v || "");
  return Boolean(live) && t(live.startTime) <= t(locked.endTime) && t(live.endTime) > t(locked.endTime) && num(live.durationMin) > num(locked.durationMin);
}

// The locked night is the Intervals.icu wellness copy (intervals-sleep.js: no
// time in bed) and the main source's night with its times is there now.
function fromCopy(locked, live) {
  return !locked.startTime && Boolean(live?.startTime);
}

// The day's HRV or resting heart rate now comes from another device than the
// locked one (source-priority.js: the Apple Watch synced first, the Fitbit
// worn most nights came later and replaced it). The lock would keep the first
// device's value while every chart and the coach show the main one's.
// Intervals.icu only fills a gap, so it never moves the lock.
function otherDevice(lock, row) {
  const device = v => String(v || "").split(":")[0];
  return ["hrvSource", "restingHRSource"].some(key => {
    const was = device(lock?.row?.[key]), now = device(row?.[key]);
    return was && now && was !== "intervals" && now !== "intervals" && was !== now;
  });
}

function withLock(rows, date, lock) {
  if (!lock?.row) return rows;
  const at = rows.findIndex(r => r.id === date);
  const live = at >= 0 ? rows[at] : { id: date };
  const row = { ...live };
  for (const group of LOCK_GROUPS) {
    if (!present(lock.row[group[0]])) continue;
    for (const key of group) { if (present(lock.row[key])) row[key] = lock.row[key]; else delete row[key]; }
  }
  const out = rows.slice();
  if (at >= 0) out[at] = row; else out.push(row);
  return out;
}

// The sleep index of a night: the model's own (sleepIndexScore) when the night
// has its time in bed, else the score the device gave it (Intervals.icu
// sleepScore, 0–100) when there is one.
export function sleepIndexFor(night, need) {
  if (!night) return null;
  const own = sleepIndexScore(night, need);
  if (own != null) return own;
  const score = num(night.score);
  return score > 0 && score <= 100 ? Math.round(score) : null;
}
