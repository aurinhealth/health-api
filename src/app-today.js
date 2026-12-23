// The Today screen of the native iPhone app (ios-native/) in one response.
// The web dashboard assembles the same numbers in the browser from about ten
// requests; the app gets them here, computed with the shared recovery model
// (recovery-model.js), so both show the same readiness, sleep and strain.
// Pure: GET /app/api/today loads the inputs and passes them in.
import { doctorHold } from './athlete-state.js';
import { environmentFor, weatherReason } from "./adaptive-week.js";
import { sleepNeedFor, bedtimePlan, heartRateLoad, strainScore, dayStrainParts, hrvMetric, weekSleepDebt } from "./recovery-model.js";
import { readinessFor, primaryNights, sleepIndexFor, isDaySleep, noBedtime } from "./readiness.js";
import { localDate, localDateTime } from "./user-time.js";
import { sleepSettings, sleepGoalOn, tonightChoice } from "./energy-profile.js";
import { L } from "./lang.js";
import { dayCalories, entryTime, mealOf } from "./app-food.js";
import { readinessMessage } from "./push.js";
import { dayVerdict, verdictText, signsAdvice, numbersLine, numbersOff } from "./day-verdict.js";
import { activityKindOf } from "./activity-match.js";
import { daySessions, deviceEnergyExtra, withHeartRateLoad } from "./app-training.js";
export { withHeartRateLoad };
import { recoveryToday } from "./recovery-today.js";
import { saunaSigns } from "./coach-pick.js";
import { cycleState, askPeriodToday, cycleTrainingCaution } from "./cycle-model.js";
import { isHardSession } from "./session-intensity.js";
import { heatAdvice, indoorText } from "./heat-advice.js";
import { dayDecision, recoveringText } from "./day-decision.js";
import { todayWhy } from "./today-why.js";
import { returnDay } from "./illness-return.js";
import { withWeekChange } from "./food-week-change.js";

const STEP_GOAL = 10000;

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const activeKcal = (v, extra) => (v == null ? null : Math.max(0, Math.round(v) - (extra || 0)));
const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const nightDate = s => s?.date || String(s?.endTime || "").slice(0, 10);
const clock = minutes => (minutes == null ? null : String(Math.floor(minutes / 60) % 24).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0"));
export const clockOf = iso => {
  const local = iso ? localDateTime(iso) : "";
  return /T\d{2}:\d{2}/.test(local) ? local.slice(11, 16) : null;
};
export const minutesOf = iso => {
  const c = clockOf(iso);
  return c ? Number(c.slice(0, 2)) * 60 + Number(c.slice(3, 5)) : null;
};

// The main night of each day (readiness.js, where the readiness picks it too).
export { primaryNights };

// Minutes at moderate heart rate or above, the way WHO counts them (a vigorous
// or peak minute counts twice): today and since Monday.
export function activeMinutes(rows, date) {
  const counted = r => { const z = r?.hrZoneMinutes; return z ? (num(z.moderate) || 0) + 2 * ((num(z.vigorous) || 0) + (num(z.peak) || 0)) : 0; };
  const weekday = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7, monday = shift(date, -weekday);
  const week = rows.filter(r => r.id >= monday && r.id <= date);
  if (!week.some(r => r.hrZoneMinutes)) return null;
  return { today: Math.round(counted(rows.find(r => r.id === date))), week: Math.round(week.reduce((s, r) => s + counted(r), 0)), target: 150 };
}

export function dayStrain(rows, date) {
  const row = rows.find(r => r.id === date);
  const load = heartRateLoad(row?.hrZoneMinutes);
  return load == null ? null : strainScore(load);
}

// The day's strain to aim for, a range on the 0–21 scale: the readiness sets
// its middle (50 → 10, 72 → 12.6, 90 → 14.8; without a number 10), the day's
// plan pulls it halfway to the plan's strain, the week's sleep debt takes off
// 0.5 per half hour (at most 2), and a yellow morning caps it at 12, a red one
// at 6, as WHOOP's strain target follows recovery, and a day to rest (a sick
// check-in, signs of illness, a paused athlete) at 3. ±1.5 around the middle.
// The week strip above Dnes (Mon–Sun of the day's week): each day up to the
// shown one with its readiness zone ("green", "yellow", "red", null without
// a number); later days have no zone.
export function readinessWeek({ date, readiness, sessions = [], profile = null }) {
  const weekday = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
  const monday = shift(date, -weekday);
  return Array.from({ length: 7 }, (_, i) => {
    const day = shift(monday, i);
    if (day > date) return { date: day, zone: null };
    const r = day === date ? readiness : readinessFor({ date: day, rows: readiness.rows, sessions, profile });
    return { date: day, zone: r.score == null ? null : r.zone || null };
  });
}

// Without a plan (Today audit D3) the readiness sets it, never above the
// usual day: the high end at most the 80th percentile of the last 28 days'
// strain (usualStrain, never below a rest day's 8), or 12 until 14 of those
// days have a strain (8 without a watch or ring: steps alone reach about 4
// for 7,000 steps, audit 14.7). Only with a plan is a day with nothing planned or done
// a rest day. The high end never falls under the low one.
export function strainTarget({ readiness = null, zone = null, planned = null, debt = 0, rest = false, noPlan = false, usual = null, recover = false } = {}) {
  let mid = readiness != null ? 4 + 0.12 * readiness : 10;
  if (planned > 0) mid = (mid + planned) / 2;
  // A day with nothing planned or done is a rest day: walking, light movement.
  else if (rest) mid = Math.min(mid, 6.5);
  else if (noPlan) mid = Math.min(mid, Math.max(usual ?? 12, 8) - 1.5);
  mid -= Math.min(2, (Number(debt) || 0) / 30 * 0.5);
  if (zone === "red") mid = Math.min(mid, 6); else if (zone === "yellow") mid = Math.min(mid, 12);
  // A sick check-in, signs of illness or a paused athlete (day-verdict.js
  // "rest", "no_intensity"): rest first (IOC 2022), whatever the plan says.
  if (recover) mid = Math.min(mid, 3);
  const r1 = v => Math.round(v * 10) / 10;
  const low = r1(Math.max(1, mid - 1.5)), high = Math.max(low, r1(Math.min(20, mid + 1.5)));
  // mid: the middle of the shown range, the one number the coach's sentence
  // says ("strain to about 12.6"), so the AI never picks it (S3/S4).
  return { low, high, mid: r1((low + high) / 2) };
}

// The usual day's strain: the 80th percentile of the last 28 days, each day
// counted as Today counts it (dayStrainParts: the heart-rate zones, or the
// day's TSS from Intervals.icu plus the steps), null with fewer than 14 days.
export function usualStrain(rows, date, intervals = []) {
  const load = new Map((intervals || []).map(r => [r?.id, num(r?.ctlLoad ?? r?.atlLoad ?? r?.load)]));
  const strainOn = d => {
    const row = rows.find(r => r.id === d), tss = load.get(d);
    return dayStrainParts({ zoneMinutes: row?.hrZoneMinutes, steps: num(row?.steps), sessions: tss > 0 ? [{ tss }] : [] }).score;
  };
  const days = Array.from({ length: 28 }, (_, i) => strainOn(shift(date, -(i + 1)))).filter(v => v != null).sort((a, b) => a - b);
  if (days.length < 14) return null;
  return Math.round(days[Math.floor(0.8 * (days.length - 1))] * 10) / 10;
}

// The day's strain so far as Today shows it: the heart-rate zones or the done
// sessions' TSS plus the steps (dayStrainParts). Health's bedtime reads it
// too (app-health.js), so tonight's need and bedtime are one number on both
// screens (617 #3: Health counted the zones only, so a gym hour moved the bedtime on Today alone).
export function dayStrainNow({ date, hour = null, daily = {}, google = [], profile = {}, gym = null }) {
  const training = withHeartRateLoad(daily?.training || {}, google, profile, date);
  const daySession = daySessions(date, hour == null ? shift(date, 1) : date, training, gym).sessions;
  const done = daySession.filter(s => s.status === "done");
  const todayRow = google.find(r => r.id === date) || {};
  return { training, daySession, done, strainParts: dayStrainParts({ zoneMinutes: todayRow.hrZoneMinutes, steps: num(todayRow.steps), sessions: done }) };
}

// Planned training on the same 0–21 scale, from TSS (as the web dashboard).
const plannedStrain = tss => (tss > 0 ? Math.round(21 * (1 - Math.exp(-tss / 90)) * 10) / 10 : null);

// Today's weather at the place chosen for the week plan (week-planner.js
// location) with the advice whether a ride or a run belongs outdoors
// (adaptive-week.js environmentFor, the same rule as the coach). Null without a
// place; without a forecast only the place and the season's advice.
const hourSpan = w => (w && Number.isInteger(w.start) && Number.isInteger(w.end) ? { start: w.start, end: w.end } : null);

export function todayWeather(location, forecast, date) {
  if (!location || !Number.isFinite(Number(location.latitude)) || !Number.isFinite(Number(location.longitude))) return null;
  const w = forecast && typeof forecast === "object" && Object.keys(forecast).length ? forecast : null;
  const advice = sport => { const e = environmentFor(date, sport, w); return { environment: e.environment, reason: e.reason || null }; };
  return {
    place: String(location.name || "").slice(0, 80) || null,
    code: round(num(w?.code)),
    max: round(num(w?.max)),
    min: round(num(w?.min)),
    wind: round(num(w?.wind)),
    rain: round(num(w?.rain), 1),
    rainProb: round(num(w?.rainProb)),
    hours: Array.isArray(w?.hours) && w.hours.length ? w.hours : null,
    // "apple": the forecast is Apple Weather's, which the app credits (weatherkit.js).
    source: w?.source === "apple" ? "apple" : null,
    // The detail (weatherkit.js detailFromWeatherKit): the temperature now, the
    // hours from now, and seven days with their hours and where to train.
    now: Number.isFinite(Number(w?.now?.temp)) ? {
      temp: round(num(w.now.temp)), code: round(num(w.now.code)), wind: round(num(w.now.wind)),
      windDirection: round(num(w.now.windDirection)), daylight: typeof w.now.daylight === "boolean" ? w.now.daylight : null,
      feelsLike: round(num(w.now.feelsLike)), asOf: typeof w.now.asOf === "string" ? w.now.asOf : null
    } : null,
    next: Array.isArray(w?.next) && w.next.length ? w.next : null,
    week: Array.isArray(w?.week) && w.week.length ? w.week.map(d => ({
      date: d.date, code: round(num(d.code)), max: round(num(d.max)), min: round(num(d.min)), rainProb: round(num(d.rainProb)),
      hours: Array.isArray(d.hours) ? d.hours : [],
      // The best hours outside (weatherkit.js outdoorWindow): {start, end} local hours, or null.
      outdoors: { ride: hourSpan(d.outdoors?.ride), run: hourSpan(d.outdoors?.run) },
      ride: { environment: environmentFor(d.date, "ride", d).environment, reason: weatherReason(d.date, "ride", d) },
      run: { environment: environmentFor(d.date, "run", d).environment, reason: weatherReason(d.date, "run", d) }
    })) : null,
    outdoor: advice("ride"),
    outdoorRun: advice("run")
  };
}

// The coach's morning summary obeys the day's verdict (day-verdict.js): on a
// yellow or red morning, a sick check-in or signs of illness (breathing or
// temperature up) it never says to keep the plan; its headline is the
// verdict's words, the advice an easier session or rest. Its facts stay.
// trained: today's workouts are done and nothing is left: the advice is rest for the rest of the day.
// morning: the morning push's advice when the days before, the journal, an
// injury or tomorrow changed it (push.js readinessMessage `changed`), so the
// card and the notification say the same; not once today's training is done.
export function readinessSummary(summary, readiness = {}, checkin = null, hasPlan = false, trained = false, morning = null, verdict = null, offBed = false) {
  const flags = readiness?.flags || [];
  const sick = checkin === "sick" || flags.includes("checkin_sick");
  const signs = flags.some(f => /^(respiration|skin_temp|wrist_temp)_elevated$/.test(f));
  // Yellow only for today (an earlier day keeps the coach's own card).
  const yellow = readiness?.zone === "yellow" && verdict != null;
  // A paused athlete: the coach's own pause guidance (training-status.js) under the verdict's words.
  if (verdict === "rest" && !sick) return { ...(summary || { text: null }), headline: verdictText(verdict) };
  if (!(readiness?.zone === "red" || sick || signs || (yellow && !trained))) return morning && !trained ? { ...(summary || { text: null }), ...morning } : summary;
  if (yellow && !sick && !signs && morning) return { ...(summary || { text: null }), ...morning };
  const recommendation = sick ? L("Když je ti špatně, trénink dnes vynech a odpočívej. Vrať se, až budeš zase fit.", "If you feel unwell, skip training today and rest. Come back when you're well again.")
    : signs ? signsAdvice()
    : trained && offBed ? L("Připravenost je dnes nízká a trénink máš za sebou: zbytek dne odpočívej a pořádně se najez.", "Readiness is low today and your training is done: rest for the rest of the day and eat well.")
    : trained ? L("Připravenost je dnes nízká a trénink máš za sebou: zbytek dne odpočívej, najez se a jdi dřív spát.", "Readiness is low today and your training is done: rest for the rest of the day, eat well and get to bed earlier.")
    : yellow ? (hasPlan ? L("Dnes raději lehčeji: plánovaný trénink odjeď v klidném tempu a intenzitu nech na jiný den.", "Take today easier: do the planned session at an easy pace and save the intensity for another day.")
      : L("Dnes raději lehčeji: když budeš trénovat, tak v klidném tempu.", "Take today easier: if you train, keep the pace easy."))
    : hasPlan ? L("Připravenost je dnes nízká: náročný trénink vynech a dej volno nebo jen lehký pohyb do 45 minut.", "Readiness is low today: skip the hard session and take a rest day or just easy movement up to 45 minutes.")
    : offBed ? L("Připravenost je dnes nízká: dej si volno nebo jen procházku.", "Readiness is low today: take a rest day or just go for a walk.")
    : L("Připravenost je dnes nízká: dej si volno, procházku a jdi dřív spát.", "Readiness is low today: take a rest day, go for a walk and get to bed earlier.");
  const headline = verdictText(verdict) || (sick || readiness?.zone === "red" ? L("Den na odpočinek", "A day to recover") : yellow ? verdictText("steady") : L("Dnes opatrně", "Take care today"));
  return { ...(summary || { text: null }), headline, recommendation };
}

// The coach card's headline is the day's decision (day-decision.js), so it
// never reads "A day to recover" under "hard" or the other way round: done
// training is "Time to recover", a green morning the recovery time holds back
// says so and when hard training is fine again. On a hard day the coach's own
// low-day advice (coach-engine.js: short sleep or low form alone) gives way
// to the decision, which weighed the same morning.
const LOW_HEADLINES = () => [L("Den na odpočinek", "A day to recover"), L("Dnes s větší rezervou", "Take it easier today")];
export function decisionSummary(summary, decision, hasPlan = false) {
  if (!decision || !summary) return summary;
  if (decision.done && decision.key !== "rest") return { ...summary, headline: L("Teď regenerace", "Time to recover") };
  if (decision.recovering) return { ...summary, headline: verdictText("steady"), recommendation: recoveringText(decision) };
  if (decision.key === "hard" && LOW_HEADLINES().includes(summary.headline)) return { ...summary, headline: verdictText("hard"),
    recommendation: hasPlan ? L("Dnešní plán sedí: při rozcvičení ověř, že se cítíš dobře.", "Today's plan fits: check during the warm-up that you feel good.")
      : L("Nic tě dnes nebrzdí: vyber si trénink nejvýš v obvyklém objemu.", "Nothing holds you back today: pick a session up to your usual volume.") };
  return { ...summary, headline: verdictText(decision.key) || summary.headline };
}

// The sessions still to do today in Today's plan, as the morning push names them.
export function todayWorkouts(plan) {
  // The start time and length for the morning push held down (push.js layout).
  return (plan || []).filter(i => i && i.kind === "workout" && i.status === "planned" && i.title)
    .map(i => ({ title: i.title, sport: i.sport, ...(i.session?.time ? { time: i.session.time } : {}), ...(Number(i.session?.minutes) > 0 ? { minutes: Number(i.session.minutes) } : {}) }));
}

// Sleep that began on `date` other than the night, in the order of the day.
export function napsOn(sessions, date, night) {
  return (sessions || [])
    .filter(s => s && s !== night && s.startTime && s.endTime && localDateTime(s.startTime).slice(0, 10) === date && num(s.durationMin) >= 10
      && (!night?.endTime || Date.parse(s.startTime) >= Date.parse(night.endTime)))
    .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))
    .map(s => ({ start: clockOf(s.startTime), end: clockOf(s.endTime), minutes: Math.round(num(s.durationMin)) }));
}

// The parts of Today that failed (their paths), by the card they feed: the
// nights (Spánek), the drinks (Voda in Jídlo a pití), the watch's day and the
// fitness rows (health: readiness, HRV, resting HR, strain), the day's
// analysis (training and food), the gym plans (training), the weight, the
// coaches' morning summary (coach) and "Regenerace na dnes" (recovery).
const TODAY_PARTS = {
  "/health/sleep": ["sleep"], "/app/api/fluids": ["fluids"], "google-health": ["health"], "/app/api/fitness": ["health"],
  "/analysis/daily": ["training", "food"], "gym-plans": ["training"], "/health/weight": ["weight"], "/app/api/coaches": ["coach"], recovery: ["recovery"]
};
export function todayUnavailable(failed) {
  return [...new Set([...failed].flatMap(path => TODAY_PARTS[path] || []))];
}

// The source of the latest night up to `date`, null without one or without a source.
export function latestNightSource(nights, date) {
  const last = [...nights.keys()].filter(d => d <= date).sort().at(-1);
  return (last && nights.get(last).source) || null;
}

// training: recovery-time.js todayRecovery (the last week's sets and
// activities), only for today: Recovery and the day's decision
// (day-decision.js) come from it. now: ms, for tests.
export function buildToday({ date, hour = null, nightSigns = null, morning = null, training: trained = null, now = Date.now(), daily = {}, health = {}, fitness = {}, sleep = {}, fluids = {}, weight = {}, coaches = {}, profile = {}, connectionProblems = [], dataSources = [], location = null, forecast = null, gym = null, recovery = null, checkin = null, feeling = null, trainingPlan = null, unavailable = [] }) {
  // The same calorie target as on Food → Week and Food.
  daily = withWeekChange(daily, date);
  const google = Array.isArray(health.wellness) ? health.wellness : [];
  const sessions = Array.isArray(sleep.sessions) ? sleep.sessions : [];
  const nights = primaryNights(sessions);
  const age = num(profile.age);
  const sleepSet = sleepSettings(profile);

  // Sleep and readiness for the night that ended this morning. Until it has
  // synced they stay empty: an earlier day is a tap away (?date=). The same
  // readiness the coaches use (readiness.js); the morning check-in can lower it.
  const readiness = readinessFor({ date, google, intervals: fitness.wellness, sessions, profile, checkin });
  const rows = readiness.rows, night = readiness.night, need = readiness.need.need;
  // Last night as Today shows it: the night as recorded now, the same as the
  // Health sleep detail (app-health.js). Readiness may keep the night locked
  // at the first wake-up; shown, it gave two wake times (TestFlight 606:
  // 9:46 on Today, 10:13 in the sleep detail).
  const shown = nights.get(date) || night;
  const week = readinessWeek({ date, readiness, sessions, profile });
  const hrv = readiness.components?.hrv || null;

  // The coming night: the need from the strain of the day before it and the
  // usual wake time. Between midnight and 6:00 without today's night yet the
  // coming night is the one that ends this morning.
  const sleepDay = hour != null && hour < 6 && !nights.get(date) ? shift(date, -1) : date;
  // Training: planned and completed sessions of the day, and the day's strain
  // from the heart-rate zones, the done sessions and the steps (dayStrainParts).
  const { training, daySession, done, strainParts } = dayStrainNow({ date, hour, daily, google, profile, gym });
  const todayRow = google.find(r => r.id === date) || {};
  const open = daySession.filter(s => s.status !== "done");
  const strainNow = strainParts.score;
  // The user's own length or wake time for tonight (Spánek) moves the bedtime.
  const choice = tonightChoice(sleepSet, sleepDay, sleepNeedFor({ date: shift(sleepDay, 1), age, goal: sleepGoalOn(sleepSet, shift(sleepDay, 1)), goalOn: d => sleepGoalOn(sleepSet, d), strain: sleepDay === date ? strainNow : dayStrain(google, sleepDay), rows, sessions }).need);
  const tonightNeed = choice.need;
  const offBed = noBedtime({ nights, date, evening: sleepDay, signs: nightSigns, tonight: sleepSet.tonight });
  const plan = offBed ? null : bedtimePlan({
    date: sleepDay,
    wake: choice.wake,
    usual: sleepSet.usual,
    need: tonightNeed,
    nights: [...nights.values()].filter(n => nightSigns?.moved || !isDaySleep(n)).map(n => ({ date: nightDate(n), wakeMin: minutesOf(n.endTime), durationMin: num(n.durationMin), timeInBedMin: num(n.timeInBedMin) }))
  });

  // The week's sleep debt up to last night, for the strain target.
  const debtNow = weekSleepDebt(sessions, date, { age, goal: sleepSet.goal, goalOn: d => sleepGoalOn(sleepSet, d) });

  const planned = Array.isArray(training.planned) ? training.planned : [];
  // A plan exists (Today audit D3): a running Aurin training plan, a gym plan
  // from yesterday to tomorrow, or sessions planned (done or not) yesterday,
  // today or tomorrow; then an empty today is a rest day. A past day has no
  // days around it on /app/api/today, so there only its own plan counts.
  const gymAround = Object.values({ ...(recovery?.gym || {}), ...(gym ? { [date]: gym } : {}) }).some(g => Array.isArray(g?.exercises) && g.exercises.length > 0);
  const hasPlan = !!(trainingPlan && !trainingPlan.paused) || gymAround || planned.length > 0
    || [recovery?.yesterday, recovery?.tomorrow].some(d => (Array.isArray(d?.planned) && d.planned.length > 0) || (Array.isArray(d?.matched) && d.matched.length > 0));
  const usualDay = usualStrain(google, date, fitness.wellness);
  // No watch or ring (audit 14.2): no HRV or resting heart rate in the 30
  // days up to today. The app adds its own check for a paired Apple Watch.
  const noWearable = !rows.some(r => r.id <= date && r.id > shift(date, -30) && (num(r.hrv) > 0 || num(r.restingHR) > 0));
  const plannedTss = planned.reduce((s, w) => s + (num(w.tss) || 0), 0);

  // Food and drink.
  const nutrition = daily.nutrition || {};
  const totals = nutrition.foodLog?.totals || {};
  const macros = nutrition.macros || {};
  const breakdown = nutrition.calorieBreakdown || {};
  const { bonus } = dayCalories(nutrition);
  // The day's food log in three facts for the coach's topic (today-topic.js):
  // how many entries, the last one's time and whether dinner is logged.
  const entries = (Array.isArray(nutrition.foodLog?.entries) ? nutrition.foodLog.entries : []).filter(e => e && (e.status == null || e.status === "eaten"));
  const mealNote = e => { try { const n = JSON.parse(e.note || "{}"); return n && typeof n === "object" ? n : {}; } catch { return {}; } };
  const times = entries.map(e => entryTime(e.consumed_at)).filter(Boolean).sort();
  const log = { entries: entries.length, lastAt: times.at(-1) || null, dinner: entries.some(e => mealOf(mealNote(e), entryTime(e.consumed_at)) === "dinner"), minimum: num(breakdown.floorTarget ?? breakdown.minTarget) };

  // Trends for the widgets.
  const last = (n, key) => rows.filter(r => r.id <= date && r.id > shift(date, -n)).map(r => ({ date: r.id, value: num(r[key]) })).filter(p => p.value > 0);
  const restingHR = readiness.components?.restingHR || null;
  const weights = (Array.isArray(weight.records) ? weight.records : [])
    .map(r => ({ date: localDate(r.sample_time || r.start_time), value: num(r.value_numeric) }))
    .filter(p => p.date && p.date <= date && p.date > shift(date, -30) && p.value > 0);
  // Steps through the day, and the usual climb: the average running total per
  // hour of the earlier days with steps (up to 14).
  const byHour = health.stepsByHour || {};
  const cumulative = hours => hours.reduce((out, v) => [...out, (out.at(-1) || 0) + (num(v) || 0)], []);
  const earlier = Object.keys(byHour).filter(d => d < date && byHour[d].some(v => v > 0)).sort().slice(-14).map(d => cumulative(byHour[d]));
  const usual = earlier.length ? Array.from({ length: 24 }, (_, h) => Math.round(earlier.reduce((s, c) => s + c[h], 0) / earlier.length)) : null;

  // The day's plan: what was done at its time, then what is still planned in
  // the order of the plan (no clock: it comes after the last record, whenever
  // that is), then bedtime. The same sessions as Training → Tréninky týdne,
  // so a gym session or a watch workout outside the plan shows here too.
  // The watch's calories above the estimate the user chose to count (Plán dne → Kalorie k ověření).
  const watchExtra = deviceEnergyExtra(training.completed);
  const detailOf = s => [num(s.minutes) ? Math.round(num(s.minutes)) + " min" : null, num(s.tss) ? Math.round(num(s.tss)) + " TSS" : null].filter(Boolean).join(", ") || null;

  // Recovery (recovery-today.js): the suggestions after a training day, only
  // for today; the stretching and sauna saved for the day join the plan.
  const rec = recovery || {};
  const savedRecovery = (Array.isArray(rec.saved) ? rec.saved : []).filter(r => r && r.date === date);
  const gymByDate = { ...(rec.gym || {}), ...(gym ? { [date]: gym } : {}) };
  const tomorrowSessions = rec.tomorrow ? daySessions(shift(date, 1), date, rec.tomorrow, gymByDate[shift(date, 1)] || null).sessions : null;
  const recoveryCard = hour != null && recovery ? recoveryToday({
    date,
    today: daySession,
    yesterday: daySessions(shift(date, -1), date, rec.yesterday || {}, gymByDate[shift(date, -1)] || null).sessions,
    tomorrow: tomorrowSessions,
    gym: gymByDate,
    saved: savedRecovery,
    mobility: profile?.mobility, skipped: profile?.mobilitySkip === date, zone: readiness.zone, tired: checkin === "tired" || Boolean(morning?.tired),
    blocked: checkin === "sick" || Boolean(rec.risks?.injury || rec.risks?.sick) || ["sick", "injured"].includes(morning?.athleteState),
    less: Array.isArray(rec.less) ? rec.less : [],
    // No sauna with a warning sign, alcohol, Nemoc or an injury in the journal (coach-pick.js saunaSigns).
    noSauna: saunaSigns(readiness) || !!rec.risks?.alcohol || !!rec.risks?.injury || !!rec.risks?.sick || ["sick", "injured"].includes(morning?.athleteState) || doctorHold(morning?.stateRow)
  }) : null;
  const stretchName = recoveryCard?.items?.find(i => i.kind === "stretch")?.title;
  const recoveryItems = savedRecovery.map(r => ({
    kind: "recovery",
    recovery: r.kind,
    // The saved row, so Plán dne can delete it (DELETE /app/api/recovery).
    recoveryId: r.id ?? null,
    time: r.done ? clockOf(r.doneAt) : null,
    title: r.kind === "stretch" && stretchName ? stretchName : r.title,
    detail: r.minutes + " min" + (r.kind !== "stretch" ? "" : ", " + r.items.length + " " + L("cviků", "moves")) + (r.done ? L(", hotovo", ", done") : ""),
    done: r.done,
    status: r.done ? "done" : "planned"
  }));
  if (recoveryCard?.suggestion?.automatic) {
    recoveryItems.push({ kind: "recovery", recovery: "mobility", recoveryId: null, time: null,
      title: recoveryCard.title, detail: recoveryCard.suggestion.minutes + " min", done: false, status: "planned" });
  }
  // Cycle tracking (cycle-model.js, profile.cycle from dashboard-shared.js):
  // on a bleeding day with cramps or fatigue a hard ride, run or swim
  // shows as an easy one ("eased", the original kept for "vrátit") and a
  // gym session stays with a line to lift lighter, unless the athlete kept
  // the plan that day; the pill of the pack joins the plan.
  const cycleIn = profile?.cycle || null;
  const cyc = cycleIn ? cycleState({ settings: cycleIn.settings, days: cycleIn.days, date }) : null;
  const keepPlan = !!cycleIn?.days?.find(d => d.date === date)?.keepPlan;
  const caution = cyc ? cycleTrainingCaution(cyc) : null;
  let eased = false;
  const easy = (s, item) => {
    if (!caution || keepPlan || s.status !== "planned") return item;
    if (s.sport === "strength") return { ...item, steady: L("Dnes lehčeji: nech si 3 opakování v rezervě a vynech poslední sérii každého cviku.", "Lighter today: keep 3 reps in reserve and skip the last set of each exercise.") };
    if (!["ride", "run", "swim"].includes(s.sport) || !isHardSession(s.title, s.sport)) return item;
    eased = true;
    const title = s.sport === "run" ? L("Lehký běh 30 min", "Easy run 30 min") : s.sport === "swim" ? L("Lehké plavání 30 min", "Easy swim 30 min") : L("Lehká jízda 45 min", "Easy ride 45 min");
    return { ...item, title, detail: null, eased: { title: s.title } };
  };
  const pill = cyc?.pill && !cyc.pill.pause ? cyc.pill : null;
  const pillItems = pill ? [{
    kind: "pill",
    time: /^\d\d:\d\d$/.test(String(pill.taken || "")) ? pill.taken : null,
    title: L(`Prášek ${pill.number} z ${pill.of}`, `Pill ${pill.number} of ${pill.of}`),
    detail: null,
    done: !!pill.taken,
    status: pill.taken ? "done" : "planned"
  }] : [];
  const byTime = (a, b) => String(a.time || "99").localeCompare(String(b.time || "99"));
  // Horko (heat-advice.js): a ride or run still ahead, outdoors, on a hot day,
  // judged over its whole length; the interval clauses only for a hard session.
  const heatOf = s => s.status !== "planned" ? null : heatAdvice({ sport: s.sport, weather: forecast, time: s.time, minutes: s.minutes, intervals: isHardSession(s.title, s.sport), indoor: indoorText(s.title + " " + (s.type || "")) })?.short || null;
  const planItems = [
    ...[...done, ...open].map(s => easy(s, {
      kind: "workout",
      // ride, run, swim or strength: the app opens the gym session for strength.
      sport: s.sport === "strength" ? "strength" : ["run", "ride", "swim"].includes(s.sport) ? s.sport : "other",
      time: s.status === "done" ? s.time : null,
      title: s.title,
      detail: detailOf(s),
      done: s.status === "done",
      // "done", "planned" or "missed" (a past day's plan nothing was done for).
      status: s.status,
      session: s,
      ...(heatOf(s) ? { heat: heatOf(s) } : {}),
      // What a done session added to the day's strain (Den: "+5,1 tréninkem"),
      // from its TSS the same way the plan's strain is estimated.
      ...(s.status === "done" && plannedStrain(num(s.tss)) != null ? { strain: plannedStrain(num(s.tss)) } : {})
    })),
    ...recoveryItems,
    ...pillItems
  ];
  // The day's verdict (day-verdict.js), the same as the morning push's: from
  // the same signals (entrypoint.js morningContext) and the sessions still
  // planned in this plan (todayWorkouts), so both name the same workouts.
  // Only for today: an earlier day has nothing left to decide.
  const weighed = hour != null && readiness.score != null ? { score: readiness.score, zone: readiness.zone, flags: readiness.flags || [], missing: readiness.missing || [], checkin, athleteState: morning?.athleteState || null,
    sleep: night ? { minutes: num(night.durationMin) } : null, planned: todayWorkouts(planItems), tomorrow: morning?.tomorrow || [], context: morning?.context || null, date } : null;
  const message = weighed ? readinessMessage(weighed) : null;
  const readinessVerdict = message?.verdict || null;
  // Regenerace (recovery-time.js) from the last days' training and last night,
  // for an active athlete only (Today audit 15), and the muscles of Trénink → Svaly.
  const active = !morning?.athleteState || morning.athleteState === "active";
  const rt = trained && hour != null && active ? trained.time({ sleep: night ? { minutes: num(night.durationMin), need } : null,
    hrv: hrv ? { value: round(hrv.value), low: round(hrv.low), high: round(hrv.high) } : null,
    restingHR: restingHR ? { value: round(restingHR.value), high: round(restingHR.high, 1) } : null }) : null;
  const muscles = trained && hour != null ? trained.muscles : [];
  // The one decision of the day (day-decision.js): every part below says what it says.
  const tomorrowOpen = recovery?.tomorrow ? daySessions(shift(date, 1), date, recovery.tomorrow, gymByDate[shift(date, 1)] || null).sessions.filter(s => s.status === "planned") : [];
  const decision = hour != null && (readinessVerdict || muscles.length) ? dayDecision({ date, verdict: readinessVerdict, zone: readiness.zone, recoveryTime: rt, muscles,
    open: planItems.filter(i => i.kind === "workout" && i.status === "planned" && i.title).map(i => ({ ...(i.session || {}), title: i.title, sport: i.session?.sport ?? i.sport })),
    tomorrow: tomorrowOpen, trained: done.length > 0 && !open.length, gym: trained?.gymMuscles || {}, now }) : null;
  const verdict = decision?.key || readinessVerdict;
  // A sick check-in, signs of illness or a paused athlete: rest, also on a morning without a score.
  const recover = (checkin === "sick" || (readiness.flags || []).some(f => f === "checkin_sick" || /^(respiration|skin_temp|wrist_temp)_elevated$/.test(f)))
    || Boolean(morning?.athleteState && morning.athleteState !== "active");
  const summary = decisionSummary(readinessSummary(coaches.morningSummary || null, readiness, checkin, planned.length > 0, done.length > 0 && !open.length, morning ? message?.changed || null : null, verdict, offBed), decision, hasPlan);
  // A yellow morning that keeps it steady: under a hard ride, run or swim
  // still ahead, how to do it (wave 4, 28.2). Nothing is blocked; the
  // hero's verdict is the warning, this line says how.
  // A green morning the recovery time holds back is a steady day too (day-decision.js).
  const steadyOf = item => verdict !== "steady" || item.kind !== "workout" || item.done || item.status !== "planned" || item.eased
    || !["ride", "run", "swim"].includes(item.sport) || !isHardSession(item.session?.title || item.title, item.sport) ? null
    : item.sport === "run" ? L("Den s mírou: běž v klidném tempu a intenzitu si nech na jiný den.", "Steady day: run it easy and save the intensity for another day.")
    : item.sport === "swim" ? L("Den s mírou: plav v klidném tempu a intenzitu si nech na jiný den.", "Steady day: swim it easy and save the intensity for another day.")
    : L("Den s mírou: jeď v klidném tempu a intenzitu si nech na jiný den.", "Steady day: ride it easy and save the intensity for another day.");
  // A session on muscles not rested yet: "Hamstrings still recovering, lighter version?" (day-decision.js).
  const lighterOf = item => item.kind === "workout" && !item.done && item.status === "planned" ? decision?.sessions.find(s => !s.fits && s.title === item.title && s.sport === (item.session?.sport ?? item.sport))?.lighter || null : null;
  const withSteady = item => ({ ...item, ...(steadyOf(item) ? { steady: steadyOf(item) } : {}), ...(lighterOf(item) ? { lighter: lighterOf(item) } : {}) });
  // Done first in the order of the day, then what is still open, then bedtime
  // with the planned wake time (Den draws the night ahead dashed to it).
  const ordered = [...planItems.filter(i => i.done).sort(byTime), ...planItems.filter(i => !i.done).map(withSteady),
    ...(plan ? [{ kind: "bedtime", time: clock(plan.bed), end: clock(plan.wake), title: L("Do postele", "Bedtime"), detail: (choice.chosen != null ? L("spánek ", "sleep ") : L("potřeba spánku ", "sleep need ")) + Math.floor(tonightNeed / 60) + " h " + String(tonightNeed % 60).padStart(2, "0") + " min", done: false }] : [])
  ];

  // Never the "hard" line when the day's decision says otherwise or the training is done.
  const line = verdict ? numbersLine({ zone: readiness.body?.zone ?? readiness.zone, flags: readiness.flags || [], missing: readiness.missing || [], rest: verdict === "rest", hold: Boolean(decision && (decision.key !== "hard" || decision.done)) }) : null;
  const off = numbersOff(line, readiness.body?.components || readiness.components, readiness.body?.flags || readiness.flags);
  // "Why?" on the coach card (today-why.js), null on an earlier day or without a score.
  const tiredIds = new Set((decision?.sessions || []).flatMap(s => s.muscles || []));
  const why = weighed ? todayWhy({ verdict: dayVerdict(weighed), decision, sick: checkin === "sick" || (readiness.flags || []).includes("checkin_sick"), off, sleep: night ? { minutes: num(night.durationMin), need } : null, hrv, restingHR,
    tired: muscles.filter(m => tiredIds.has(m.id)).map(m => m.label || m.id), eased, back: returnDay(morning?.stateRow, date) != null }) : null;
  return {
    status: "ok",
    date,
    // Parts that could not be read this time (entrypoint.js todayUnavailable): their card says so.
    unavailable: Array.isArray(unavailable) ? unavailable : [],
    // Connected services that need the user (connection-health.js), shown at the top.
    connectionProblems: Array.isArray(connectionProblems) ? connectionProblems : [],
    // The services days and nights come from and when each was last reached (connection-health.js dataSources).
    dataSources: Array.isArray(dataSources) ? dataSources : [],
    // provisional: the baseline is carried over from another source until the
    // new one has 14 days of its own (recovery-model.js sourceBaseline).
    readiness: { score: readiness.score, zone: readiness.zone, missing: readiness.missing || [], flags: readiness.flags || [], provisional: !!readiness.provisional, provisionalDays: readiness.provisional ? readiness.provisionalDays ?? null : null,
      // Days of baseline so far while a new athlete has under 14 (recovery-model.js).
      learningDays: readiness.learningDays ?? null,
      // What to do today, a key of day-verdict.js VERDICT_KEYS (the app says it under the number); null on an earlier day.
      // Kept for older builds and the morning push.
      // Once the day's training is done the watch and older builds say an easy rest of the day, not "hard".
      verdict: decision?.done && verdict && verdict !== "rest" ? "easy" : verdict,
      // The redesign's line under the number (AI-2): what the numbers say, a
      // key of day-verdict.js NUMBERS_LINE_KEYS, never advice; null with the verdict.
      numbersLine: line,
      // Which numbers make a yellow or red line (day-verdict.js NUMBERS_OFF_KEYS), so the app names them (p7).
      numbersOff: off,
      // Nights with HRV or resting heart rate in the 30 days before today: an
      // account with the watch's history skips "Wear your watch tonight" (FirstDaysCard).
      pastNights: rows.filter(r => r.id < date && r.id > shift(date, -30) && (num(r.hrv) > 0 || num(r.restingHR) > 0)).length,
      // Without a watch or ring Today explains where readiness comes from instead of waiting for a night.
      noWearable },
    week,
    // The morning check-in: sick from the Journal first (Today's texts hold back on it),
    // else fresh, normal or tired as answered (morning_checkins), else null (the app asks).
    checkin: checkin || feeling || null,
    trainingPlan: trainingPlan || null,
    sleep: shown ? {
      minutes: num(shown.durationMin),
      inBedMinutes: num(shown.timeInBedMin),
      index: sleepIndexFor(shown, need),
      need,
      start: clockOf(shown.startTime),
      end: clockOf(shown.endTime)
    } : null,
    // The day's naps for Dnes → Den: each sleep that began today after the night.
    naps: napsOn(sessions, date, shown),
    strain: { score: strainNow, training: strainParts.training, movement: strainParts.movement, planned: plannedStrain(plannedTss), target: { ...strainTarget({ readiness: readiness.score, zone: readiness.zone, planned: plannedStrain(plannedTss), debt: debtNow?.minutes || 0, rest: hasPlan && !daySession.length, noPlan: !hasPlan && !daySession.length, usual: usualDay ?? (noWearable ? 8 : null), recover }), rest: hasPlan && !daySession.length, readiness: readiness.score ?? null, debt: debtNow?.minutes ?? null, feeling: checkin || null, plan: planned.map(w => String(w.name || "").trim()).filter(Boolean).join(", ").slice(0, 80) || (hasPlan || daySession.length ? null : usualDay != null ? L("bez plánu, ne nad obvyklý objem", "no plan, not above your usual volume") : L("bez plánu", "no plan")) } },
    // metric: "rmssd" or "sdnn" when the source said how it measures (Apple Health), else null.
    // Today's HRV shows even before its source has the 14 days a baseline needs.
    hrv: hrv ? { value: round(hrv.value), baseline: round(hrv.baseline), low: round(hrv.low), high: round(hrv.high), trend: hrv.trend, metric: hrvMetric(rows.find(r => r.id === date)), series: last(30, "hrv") }
      : num(rows.find(r => r.id === date)?.hrv) > 0 ? { value: round(num(rows.find(r => r.id === date).hrv)), baseline: null, low: null, high: null, trend: null, metric: hrvMetric(rows.find(r => r.id === date)), series: last(30, "hrv") } : null,
    restingHR: restingHR ? { value: round(restingHR.value), baseline: round(restingHR.baseline, 1), low: round(restingHR.low, 1), high: round(restingHR.high, 1), series: last(14, "restingHR") } : null,
    why,
    // remember: the injury sentence inside the recommendation (push.js), which the coach's AI text leaves out (screen-texts.js).
    summary: summary ? { headline: summary.headline || null, text: summary.text || null, recommendation: summary.recommendation || null, ...(summary.remember && String(summary.recommendation || "").includes(summary.remember) ? { remember: summary.remember } : {}) } : null,
    nutrition: {
      kcal: round(num(totals.kcal)),
      target: num(nutrition.calorieTarget),
      autoTarget: num("autoCalorieTarget" in nutrition ? nutrition.autoCalorieTarget : nutrition.calorieTarget),
      trainingBonus: bonus,
      ...(nutrition.weekChange ? { weekChange: nutrition.weekChange } : {}),
      protein: { eaten: round(num(totals.protein_g)), target: num(macros.protein_g) },
      carbs: { eaten: round(num(totals.carbs_g)), target: num(macros.carbs_g), ...(macros.carbs_max ? { limit: true } : {}), ...(macros.net_carbs ? { net: true } : {}) },
      fat: { eaten: round(num(totals.fat_g)), target: num(macros.fat_g) },
      log,
      water: { ml: num(fluids.hydrationMl ?? fluids.totalMl), target: num(fluids.target?.ml), autoTarget: num(fluids.target?.autoMl ?? fluids.target?.ml),
        mode: fluids.target?.mode || "auto", ...(fluids.target?.build ? { build: fluids.target.build } : {}) }
    },
    plan: ordered,
    // Cycle tracking, null when off: the morning question, the day's log, the
    // pill and whether the coach eased the day.
    cycle: cyc ? {
      ask: askPeriodToday(cyc),
      hormonal: !!cyc.hormonal,
      // "regular", "perimenopause" or "menopause" (cycle-model.js).
      lifeStage: cyc.lifeStage || "regular",
      cycleDay: cyc.cycleDay ?? null,
      phase: cyc.phase ?? null,
      flow: cyc.today?.flow || 0,
      symptoms: cyc.today?.symptoms || [],
      pill,
      eased,
      keptPlan: keepPlan && !!caution,
      note: eased ? L("Dnes jen lehce, náročný trénink počká na lepší den.", "Easy today; the hard session can wait for a better day.") : null
    } : null,
    recovery: recoveryCard,
    // Tomorrow's planned sessions in short, for the coach's evening topic (today-topic.js).
    tomorrow: (tomorrowSessions || []).filter(s => s.status === "planned").map(s => ({ title: s.title, sport: s.sport, minutes: s.minutes, tss: s.tss, hard: isHardSession(s.title, s.sport) })),
    // Regenerace (recovery-time.js), only for today.
    recoveryTime: rt,
    // The day's decision (day-decision.js), only for today: Training, Food and Health read it from here too.
    day: decision,
    // source: the device of the latest night up to today (source_family, e.g.
    // apple-health): the bedtime reminder asks for a charged watch only when
    // Apple Watch measures sleep (Reminders.swift).
    tonight: plan ? { date: sleepDay, bedtime: clock(plan.bed), wake: clock(plan.wake), need: tonightNeed, wakeSet: plan.wakeSource === "setting", source: latestNightSource(nights, date), ...(plan.pin ? { wakePin: plan.pin } : {}) }
      // A night shift: the need and the source without a bedtime, not "no plan yet".
      : offBed ? { date: sleepDay, bedtime: null, wake: null, need: tonightNeed, nightShift: true, source: latestNightSource(nights, date) } : null,
    steps: { today: num(todayRow.steps), goal: STEP_GOAL, week: last(7, "steps"), month: last(30, "steps"), hourly: byHour[date] ? byHour[date].map(v => Math.round(v)) : null, usual, hour, activeKcal: activeKcal(num(todayRow.activeCalories), watchExtra), activeKcalExcluded: watchExtra || null, activeMinutes: activeMinutes(google, date) },
    weight: weights.length ? { latest: weights.at(-1).value, goal: num(profile.targetWeight), series: weights } : null,
    weather: todayWeather(location, forecast, date)
  };
}
