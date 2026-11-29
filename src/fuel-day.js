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
export const BEFORE = { hard: 6, race: 7, long: 8 };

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
  const hard = isHardSession(w, s === "swim" ? undefined : s) || (s === "ride" && num(w.tss) >= 100) || (s === "run" && num(w.tss) >= 90);
  if (hard && s !== "swim") return "hard";
  return m >= MODERATE_MIN[s] ? "moderate" : "easy";
}

const highest = types => types.reduce((a, t) => (ORDER.indexOf(t) > ORDER.indexOf(a) ? t : a), "rest");

// What tomorrow asks of today: "long", "race" (a race under 90 minutes),
// "hard" or null. A session under 60 minutes never does (a race does), the gym
// never, a swim only from 90 minutes. Only what is still planned counts: a
// cancelled session asks nothing.
export function dayBefore(tomorrow = []) {
  const asks = tomorrow.map(w => {
    const s = sport(w), m = minutes(w);
    if (race(w) && s !== "gym") return m >= LONG_MIN[s] ? "long" : m < 90 ? "race" : "hard";
    if (s === "gym" || s === "rest" || s === "other" || m < 60) return null;
    if (s === "swim" && m < 90) return null;
    const t = sessionType(w);
    return t === "long" || t === "hard" ? t : null;
  }).filter(Boolean);
  return asks.includes("long") ? "long" : asks.includes("race") ? "race" : asks.includes("hard") ? "hard" : null;
}

// The day: its type, its carbohydrate per kg and whether the deficit rests.
// today: the day's sessions (planned and done, with start times when known).
export function fuelDay(today = [], tomorrow = []) {
  const types = today.map(sessionType);
  const type = highest(types);
  let perKg = CARBS_PER_KG[type];
  // Two sessions less than 8 hours apart: one more g/kg.
  const starts = today.filter(w => sessionType(w) !== "rest").map(w => Date.parse(w.start || "")).filter(Number.isFinite).sort((a, b) => a - b);
  if (starts.length >= 2 && starts[starts.length - 1] - starts[0] < 8 * 3600 * 1000) perKg = Math.min(MAX_DAY, perKg + DOUBLE_EXTRA);
  const before = dayBefore(tomorrow);
  if (before) perKg = Math.max(perKg, BEFORE[before]);
  return { type, carbsPerKg: perKg, before, noDeficit: type === "hard" || type === "long" || before === "long" };
}
