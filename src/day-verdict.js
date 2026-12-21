// One verdict of the day (Today audit points 7, 26, 27 and D1, 2026-11-04):
// what to do today, as one key from a fixed list, for the line under the
// readiness on Today (ios-native ReadinessHero), the morning push's title
// (push.js readinessMessage), Today's coach card (app-today.js
// readinessSummary) and the facts the AI writes from (screen-texts.js). The
// apps translate the key; the server's own texts come from verdictText.
// The readiness number itself only describes the body ("within your usual
// range"); this line says what to do. Yellow and red never say to keep the
// plan; a sick check-in, signs of illness or a paused athlete rest (IOC 2022:
// rest first). The AI may only soften it (screen-texts.js).
import { L } from "./lang.js";
import { adviceSignals, injuryNote, isHardSession } from "./morning-advice.js";

// hard: green, nothing holding back. steady: yellow, or green with one reason
// to hold back or an injury. easy: red, or green saving the legs for
// tomorrow's hard session. legs: yellow with tired legs. no_intensity:
// breathing or temperature up (easy allowed). rest: a sick check-in or a paused athlete.
export const VERDICT_KEYS = ["hard", "steady", "easy", "legs", "no_intensity", "rest"];

export function verdictText(key) {
  return {
    hard: L("Dobrý den na tvrdý trénink", "Good day for a hard workout"),
    steady: L("Dnes s mírou", "Keep it steady today"),
    easy: L("Dnes v klidu", "Take it easy today"),
    legs: L("Dej nohám pauzu", "Give your legs a break"),
    no_intensity: L("Dnes bez intenzity", "No intensity today"),
    rest: L("Dnes odpočinek", "Rest today")
  }[key] || null;
}

// Breathing or temperature in sleep above the usual range, alone: no
// intensity, easy training allowed. Only red, illness or pain block (Petr's
// answer to O22, 2026-11-06). The ordinary causes come with it, so the text
// hints at no illness (MDR); the morning push and Today's coach card say the same.
export function signsAdvice() {
  return L("Teplota nebo dech ve spánku jsou nad tvým obvyklým rozmezím. Může za tím být horko, alkohol, pozdní jídlo, stres nebo tvrdý trénink. Dnes bez intenzity, jen lehce.",
    "Your temperature or breathing in sleep is above your usual range. Heat, alcohol, a late meal, stress or hard training can do this. No intensity today, easy training only.");
}

// A planned session that works the legs: anything but a swim or an
// upper-body gym day (strength-generator.js names them "Push: …", "Pull: …",
// "Upper Body…").
const UPPER_GYM = /^\s*(push|pull|upper body)\b/i;
export const loadsLegs = s => Boolean(s) && s.sport !== "swim" && !(s.sport === "strength" && UPPER_GYM.test(String(s.title || "")));

// The verdict from the readiness and what the morning weighs beside it
// (morning-advice.js): `planned` are today's sessions still to do, from the
// same list Today shows (app-today.js todayWorkouts). Null without a score.
export function dayVerdict({ score = null, zone = null, flags = [], missing = [], checkin = null, athleteState = null, sleep = null, planned = [], tomorrow = [], context = null, date = null } = {}) {
  if (score == null || !Number.isFinite(Number(score))) return null;
  const sick = checkin === "sick" || (flags || []).includes("checkin_sick");
  const signs = (flags || []).some(f => /^(respiration|skin_temp|wrist_temp)_elevated$/.test(f));
  const rest = Boolean(sick || (athleteState && athleteState !== "active"));
  const noSleep = (missing || []).includes("sleep");
  const sessions = (planned || []).filter(s => s && s.title).slice(0, 2);
  const weighed = Boolean(!rest && !signs && !noSleep && date && context);
  const signals = weighed ? adviceSignals({ date, sleepMinutes: sleep?.minutes, context }) : [];
  const injury = weighed ? injuryNote(context.memories) : null;
  // Two reasons to hold back turn green into yellow. Yellow stays yellow
  // however many there are: it warns once and still lets the athlete train,
  // red comes only from the body (audit 2026-11-06, 4.3, Petr's answer to O4).
  const level = zone === "green" && signals.length >= 2 ? "yellow" : zone;
  // Tired legs only change the advice when today's plan works them: on a push,
  // pull or upper-body gym day or a swim "Give your legs a break" says nothing
  // the plan doesn't already do (Petr's push 2026-12-21: legs on a Push day).
  const legs = level === "yellow" && signals.some(s => s.legs) && (!sessions.length || sessions.some(loadsLegs));
  const saveFor = weighed && level === "green" && !signals.length && !sessions.some(isHardSession) ? (tomorrow || []).filter(s => s && s.title).find(isHardSession) || null : null;
  const key = rest ? "rest" : signs ? "no_intensity" : legs ? "legs" : saveFor ? "easy"
    : level === "green" ? (signals.length || injury ? "steady" : "hard")
    : level === "yellow" ? "steady" : level === "red" ? "easy" : null;
  // The ring's colour is the readiness colour Today and the Watch show, not
  // the advice (audit 2026-11-06, 4.3); only rest is red and signs of illness
  // never green.
  const shown = rest ? "red" : signs && zone === "green" ? "yellow" : zone;
  return { key, level, shown: shown || null, rest, signs, noSleep, sessions, signals, injury, legs, saveFor, weighed };
}

// The line under the readiness in the redesign (D-DNES-2, AI-2, 2026-11-16):
// what the numbers say, from the numbers only: the body's zone, breathing or
// temperature up and a missing night. Advice (tired legs, saving the legs for
// tomorrow, the morning answer) stays in the coach card. Never "hard workout"
// with breathing or temperature up, without last night or on a rest day (Sick
// in the Journal, Sick, Injured or Rest: the status pill says why).
// hard: green. steady: yellow. easy: red. signs: breathing or temperature
// above the usual range. usual: green without last night. paused: a rest day.
export const NUMBERS_LINE_KEYS = ["hard", "steady", "easy", "signs", "usual", "paused"];

// hold: the day's decision (day-decision.js) is not a hard day, or the
// training is done: a green morning then only says the usual range.
export function numbersLine({ zone = null, flags = [], missing = [], rest = false, hold = false } = {}) {
  if (!zone) return null;
  if (rest) return "paused";
  if ((flags || []).some(f => /^(respiration|skin_temp|wrist_temp)_elevated$/.test(f))) return "signs";
  if (zone === "green") return hold || (missing || []).includes("sleep") ? "usual" : "hard";
  return zone === "yellow" ? "steady" : zone === "red" ? "easy" : null;
}

export function numbersLineText(key) {
  return {
    hard: L("Tvoje čísla jsou v obvyklém rozmezí nebo lepší", "Your numbers are in your usual range or better"),
    steady: L("Některá tvoje čísla jsou pod obvyklým rozmezím", "Some of your numbers are below your usual range"),
    easy: L("Tvoje čísla jsou pod obvyklým rozmezím", "Your numbers are below your usual range"),
    signs: L("Teplota nebo dech ve spánku jsou nad tvým obvyklým rozmezím", "Your temperature or breathing in sleep is above your usual range"),
    usual: L("Tvoje čísla jsou v obvyklém rozmezí", "Your numbers are within your usual range"),
    paused: L("Trénink je dnes pozastavený", "Training is paused today")
  }[key] || null;
}

// What is off in a green, yellow or red line (p7, Petr 2026-11-23; green since
// the review of 2026-11-25, "in your usual range or better" was false with a
// short night): "Short sleep and a
// high resting heart rate." instead of "Some of your numbers are below your
// usual range". From the body's components (recovery-model.js): the night under
// 90 % of its need (or a short_night flag), HRV under its usual range, the
// resting heart rate over it. Empty for the other lines; the app then keeps
// the general line.
export const NUMBERS_OFF_KEYS = ["sleep", "hrv", "restingHR"];

// The night under its usual range as Readiness shows it (app-health.js
// readinessParts: from 90 % of the need, where it starts to cost points). At
// 85 % a night of 87 % sat below the range in the row while the line said
// "in your usual range or better" (Astra review 2026-12-12).
function sleepBelowUsual(sleep) {
  if (!sleep) return false;
  const minutes = Number(sleep.minutes), need = Number(sleep.need);
  if (minutes > 0 && need > 0) return minutes < Math.round(need * 0.9);
  return Number(sleep.performance) < 90;
}

export function numbersOff(line, components = {}, flags = []) {
  if (line !== "hard" && line !== "steady" && line !== "easy") return [];
  const c = components || {};
  const off = [];
  if ((flags || []).includes("short_night") || sleepBelowUsual(c.sleep)) off.push("sleep");
  if (c.hrv && Number(c.hrv.value) < Number(c.hrv.low)) off.push("hrv");
  if (c.restingHR && Number(c.restingHR.value) > Number(c.restingHR.high)) off.push("restingHR");
  return off;
}
