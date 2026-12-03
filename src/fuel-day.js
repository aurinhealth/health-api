// The food version's carbohydrate day (pravidla-72h/PR3b-spec.md, Fuel for
// the Work Required, Impey et al. 2018; ACSM, Thomas et al. 2016): the day's
// type from its sessions sets the carbohydrate in g per kg of the reference
// weight, the day before a hard or long session gets more, and hard and long
// days (and the day before a long one) keep no weight-loss deficit. Pure: the
// energy target (index.js) passes the day's and tomorrow's sessions.
import { isHardSession } from "./session-intensity.js";

const fold = v => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);

export const CARBS_PER_KG = { rest: 3, easy: 4, moderate: 5, hard: 6, long: 7 };
const ORDER = ["rest", "easy", "moderate", "hard", "long"];
// From how many minutes a session is moderate and long, per sport.
const MODERATE_MIN = { ride: 60, run: 45, swim: 60 }, LONG_MIN = { ride: 150, run: 90, swim: 90 };
export const DOUBLE_EXTRA = 1, MAX_DAY = 8;
export const BEFORE = { hard: 6, race: 7, long: 8, race_mid: 8, race_long: 10 };
// Two days before: a race of 90 minutes or more loads over two days, a long
// ride from 3 h or a long run from 2 h gets 6 g/kg the day before the day before.
export const TWO_BEFORE = { race_mid: 7, race_long: 8, long: 6 };
// The day after: a long session refills with 6 g/kg, a hard one with 5.
export const AFTER = { long: 6, hard: 5 };
// Evenings a week with more carbohydrate for a hard or long session (the
// coaches' cap): 2 under 6 h of training a week, 3 from 6 h. A race always gets one.
export const EVENINGS = { few: 2, many: 3, hours: 6 };

function sport(w) {
  const t = fold(`${w.sport ?? ""} ${w.type ?? ""} ${w.name ?? ""}`);
  if (w.cycling || /ride|cycl|bike|kolo|gravel/.test(t)) return "ride";
  if (/run|beh|jog|treadmill/.test(t)) return "run";
  if (/swim|plav/.test(t)) return "swim";
  if (/weight|strength|gym|posil|crossfit/.test(t)) return "gym";
  if (/yoga|stretch|mobil|joga/.test(t)) return "rest";
  return "other";
}

const minutes = w => Math.round(num(w.durationHours) * 60 || num(w.minutes));
// A race by its Intervals category or name; openers and race pace are not one.
const race = w => /\brace\b|\bzavod|race_[abc]/.test(fold(`${w.name ?? ""} ${w.type ?? ""} ${w.category ?? ""}`)
  .replace(/pre-?race|race[ -]?pace|zavodni tempo|predzavod\w*/g, ""));

// One session's type.
export function sessionType(w) {
  const s = sport(w), m = minutes(w);
  if (s === "rest") return "rest";
  if (s === "gym" || s === "other") return m > 0 || s === "gym" ? "easy" : "rest";
  if (m >= LONG_MIN[s]) return "long";
  const hard = isHardSession(w, s === "swim" ? undefined : s) || (s === "ride" && num(w.tss) >= 100) || (s === "run" && num(w.tss) >= 90) || (s === "swim" && num(w.tss) >= 85);
  if (hard) return "hard";
  return m >= MODERATE_MIN[s] ? "moderate" : "easy";
}

const highest = types => types.reduce((a, t) => (ORDER.indexOf(t) > ORDER.indexOf(a) ? t : a), "rest");

// A race by its length: under 90 minutes, 90–149, from 150.
const raceKind = m => m >= 150 ? "race_long" : m >= 90 ? "race_mid" : "race";
// By the carbohydrate they ask for.
const RANK = ["hard", "race", "long", "race_mid", "race_long"];
const top = asks => asks.reduce((a, t) => (RANK.indexOf(t) > RANK.indexOf(a) ? t : a), null);

// What tomorrow asks of today: "race_long", "race_mid", "race" (a race by its
// length), "long", "hard" or null. A session under 60 minutes never does (a race does), the gym
// never, an easy/long swim only from 90 minutes. Only what is still planned counts: a
// cancelled session asks nothing.
export function dayBefore(tomorrow = []) {
  const asks = tomorrow.map(w => {
    const s = sport(w), m = minutes(w);
    if (race(w) && s !== "gym") return raceKind(m);
    if (s === "gym" || s === "rest" || s === "other" || m < 60) return null;
    const t = sessionType(w);
    if (s === "swim" && t !== "hard" && m < 90) return null;
    return t === "long" || t === "hard" ? t : null;
  }).filter(Boolean);
  return top(asks);
}

// What the day after tomorrow asks of today: a race from 90 minutes, a ride
// from 3 h or a run from 2 h; null otherwise.
export function twoDaysBefore(sessions = []) {
  return top(sessions.map(w => {
    const s = sport(w), m = minutes(w);
    if (race(w) && s !== "gym" && m >= 90) return raceKind(m);
    return (s === "ride" && m >= 180) || (s === "run" && m >= 120) ? "long" : null;
  }).filter(Boolean));
}

// What yesterday's sessions leave for today: "long", "hard" or null.
export function dayAfter(yesterday = []) {
  const t = highest(yesterday.map(sessionType));
  return t === "long" || t === "hard" ? t : null;
}

// Which evenings of a week keep their extra carbohydrate for a hard or long
// session: asks [{ date, ask }] (dayBefore of each next day), the week's
// training in minutes. Races always; then long before hard, earlier first.
export function eveningsKept(asks = [], weekMinutes = 0) {
  const room = weekMinutes >= EVENINGS.hours * 60 ? EVENINGS.many : EVENINGS.few;
  const kept = new Set(asks.filter(a => a.ask?.startsWith("race")).map(a => a.date));
  const rest = asks.filter(a => a.ask === "long" || a.ask === "hard")
    .sort((a, b) => (b.ask === "long") - (a.ask === "long") || a.date.localeCompare(b.date));
  for (const a of rest) if (kept.size < room) kept.add(a.date);
  return kept;
}

// The day: its type, its carbohydrate per kg and whether the deficit rests.
// today: the day's sessions (planned and done, with start times when known);
// tomorrow and later: what is still planned; yesterday: what was done.
// eveningKept false: the week's cap took this evening's extra for a hard or
// long session (eveningsKept).
export function fuelDay(today = [], tomorrow = [], { later = [], yesterday = [], eveningKept = true } = {}) {
  const types = today.map(sessionType);
  const type = highest(types);
  let perKg = CARBS_PER_KG[type];
  // Two sessions less than 8 hours apart: one more g/kg.
  const starts = today.filter(w => sessionType(w) !== "rest").map(w => Date.parse(w.start || "")).filter(Number.isFinite).sort((a, b) => a - b);
  if (starts.length >= 2 && starts[starts.length - 1] - starts[0] < 8 * 3600 * 1000) perKg = Math.min(MAX_DAY, perKg + DOUBLE_EXTRA);
  const after = dayAfter(yesterday);
  if (after) perKg = Math.max(perKg, AFTER[after]);
  const twoBefore = twoDaysBefore(later);
  if (twoBefore) perKg = Math.max(perKg, TWO_BEFORE[twoBefore]);
  // The day without tomorrow's extra: the extra goes to the evening (mealSplit).
  const basePerKg = perKg;
  let before = dayBefore(tomorrow);
  if (before && !before.startsWith("race") && !eveningKept) before = null;
  if (before) perKg = Math.max(perKg, BEFORE[before]);
  const racing = today.some(w => race(w) && sport(w) !== "gym") || Boolean(before?.startsWith("race")) || Boolean(twoBefore?.startsWith("race"));
  return {
    type, carbsPerKg: perKg, basePerKg, before, twoBefore, after,
    // The day's carbohydrate is a minimum the energy target makes room for.
    minimum: type === "hard" || type === "long" || Boolean(before || twoBefore || after),
    noDeficit: type === "hard" || type === "long" || before === "long" || after === "long" || racing
  };
}

// The share of the evening's extra carbohydrate by meal (the coaches: 50 %
// dinner, 30 % a late snack, 20 % lunch). Only the meals the user has; a
// missing late snack's part goes to dinner. {} when none of them is there.
export const EVENING_SPLIT = { lunch: 0.2, dinner: 0.5, snack_late: 0.3 };
export function mealSplit(types = []) {
  const has = new Set(types), out = {};
  for (const [meal, share] of Object.entries(EVENING_SPLIT)) if (has.has(meal)) out[meal] = share;
  if (!has.has("snack_late") && out.dinner) out.dinner += EVENING_SPLIT.snack_late;
  const sum = Object.values(out).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] / sum * 100) / 100;
  return out;
}
