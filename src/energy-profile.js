// Personal energy baseline: resting expenditure from sex, age, height and
// weight (Mifflin-St Jeor) times everyday activity, the weekly goal, and a
// sport estimate for users whose training is not tracked by a connected source.
import { cleanCookDays, cleanCookMoves } from "./cook-days.js";
import { mobilityPreferences } from "./mobility-preferences.js";
import { bilingual } from "./lang.js";
import { normalizeFocus, sportFromText, mainKindsOf, mainSportOfKinds } from "./athlete-focus.js";
import { localToday } from "./user-time.js";
import { normalizeDiet } from "./diet.js";

// Everyday movement outside sport. Sport itself comes from tracked activities
// (Intervals.icu, Google Health) or, without them, from SPORT_HOURS.
export const ACTIVITY_LEVELS = {
  sedentary: { factor: 1.2, label: "Sedavá práce, málo chůze" },
  light: { factor: 1.3, label: "Lehce aktivní: hodně chůze, práce vestoje" },
  active: { factor: 1.45, label: "Aktivní: většinu dne v pohybu" },
  heavy: { factor: 1.6, label: "Fyzicky náročná práce" }
};

// Hours of sport per week, used when no recent activity data is available.
export const SPORT_HOURS = { "0": 0, "1-3": 2, "3-6": 4.5, "6-10": 8, "10+": 12 };

// Weekly weight change; 7700 kcal per kg.
export const GOALS = {
  "lose_0.25": { kgPerWeek: -0.25, label: "Hubnout 0,25 kg týdně" },
  "lose_0.5": { kgPerWeek: -0.5, label: "Hubnout 0,5 kg týdně" },
  "lose_0.75": { kgPerWeek: -0.75, label: "Hubnout 0,75 kg týdně" },
  "lose_1": { kgPerWeek: -1, label: "Hubnout 1 kg týdně" },
  maintain: { kgPerWeek: 0, label: "Udržovat váhu" },
  "gain_0.25": { kgPerWeek: 0.25, label: "Nabrat 0,25 kg týdně" },
  "gain_0.5": { kgPerWeek: 0.5, label: "Nabrat 0,5 kg týdně" }
};

// Losing weight goes at most 1 % of body weight a week, whatever the goal
// says: in athletes 0.7 %/week kept lean mass and performance better than
// 1–1.4 % (Garthe 2011), 0.5–1 % is advised to keep muscle (Helms 2014).
// 1 kg a week would be 1.8 % for a 55 kg runner. Settings offers no faster pace.
export const MAX_LOSS_SHARE = 0.01;
// Below BMI 18.5 (WHO's underweight line) a losing goal plans maintenance
// instead: no deficit for someone already light (onboarding review point 11).
export const MIN_LOSS_BMI = 18.5;
// Heavy training (T-NUT-2, 2026-11-16): from 10 hours of sport a week (the
// "10+" choice of SPORT_HOURS) losing goes at most 0.5 % a week, the low end
// of Helms 2014, so a deficit on top of a big training load keeps energy for
// recovery (low energy availability, Mountjoy 2018).
export const HEAVY_TRAINING_HOURS = 10;
export const HEAVY_MAX_LOSS_SHARE = 0.005;
const lossShare = weeklyHours => num(weeklyHours) >= HEAVY_TRAINING_HOURS ? HEAVY_MAX_LOSS_SHARE : MAX_LOSS_SHARE;
// No goal (or an unknown one) plans maintenance: no deficit nobody asked for.
export function weeklyGoalKg(goalKey, weightKg, heightCm = null, weeklyHours = null) {
  const goal = (GOALS[goalKey] || GOALS.maintain).kgPerWeek, kg = num(weightKg), m = num(heightCm) / 100;
  if (goal < 0 && kg > 0 && m >= 1 && kg / (m * m) < MIN_LOSS_BMI) return 0;
  return goal < 0 && kg > 0 ? Math.max(goal, -kg * lossShare(weeklyHours)) : goal;
}
// Whether heavy training slowed the chosen loss (the coach card says why).
export function heavyTrainingCap(goalKey, weightKg, heightCm = null, weeklyHours = null) {
  return num(weeklyHours) >= HEAVY_TRAINING_HOURS && weeklyGoalKg(goalKey, weightKg, heightCm, weeklyHours) > weeklyGoalKg(goalKey, weightKg, heightCm);
}

// The highest calorie target of a day, morning and evening alike: a sanity
// limit against wrong data that still leaves room for a long training day
// (a 90 kg rider's 4 h ride day is about 5 800 kcal). Own goals go to 6000 too.
export const MAX_CALORIE_TARGET = 6000;

// Extra energy of an hour of sport above rest, per kg of body weight.
const SPORT_KCAL_PER_KG_HOUR = 6;

// The owner's calibrated values, used for the owner while their profile has no
// activity level yet, so their numbers do not change until they fill it in.
export const OWNER_CALIBRATION = { baselineRestTDEE: 2550, deficit: 550, floor: 2000, targetWeightKg: 80 };

const num = v => (v === null || v === undefined || v === "" ? NaN : Number(v));

// Age in whole years on a day; with a birth date the age keeps itself current.
export function ageFrom(birthDate, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthDate || ""));
  if (!m) return null;
  const today = new Date(now);
  let age = today.getUTCFullYear() - Number(m[1]);
  if (today.getUTCMonth() + 1 < Number(m[2]) || (today.getUTCMonth() + 1 === Number(m[2]) && today.getUTCDate() < Number(m[3]))) age--;
  return age >= 16 && age <= 100 ? age : null;
}

// An age without a birth date is kept as a year of birth too, so it grows with
// the years instead of staying at the day of the setup (audit H1). `before` is
// the saved profile: an app that posts back the age it was given keeps the year.
const yearAge = (p, now) => { const age = new Date(now).getUTCFullYear() - Number(p?.birthYear); return p?.birthYear && age >= 16 && age <= 100 ? age : null; };
export function withBirthYear(profile, before = {}, now = new Date()) {
  const { birthYear: _sent, ...p } = profile;
  if (ageFrom(p.birthDate, now) != null || !(num(p.age) > 0)) return p;
  const known = yearAge(before, now), same = known != null && (Number(p.age) === known || Number(p.age) === Number(before.age));
  const birthYear = same ? Number(before.birthYear) : new Date(now).getUTCFullYear() - Math.round(Number(p.age));
  return { ...p, birthYear, age: same ? known : p.age };
}
// The age today of a saved profile.
export const withCurrentAge = (p, now = new Date()) => { const age = p ? ageFrom(p.birthDate, now) ?? (num(p.age) > 0 ? yearAge(p, now) : null) : null; return age == null ? p : { ...p, age }; };

// Cleans a profile posted from the dashboard; unknown values become null.
const clockText = v => { const m = String(v ?? "").trim().match(/^(\d{1,2}):(\d{2})$/); return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? m[1].padStart(2, "0") + ":" + m[2] : ""; };
// The days an alarm rings, 0 = Sunday … 6 = Saturday (getUTCDay); without a
// choice Monday to Friday for the work day alarm, Saturday and Sunday at the weekend.
export const WORK_DAYS = [1, 2, 3, 4, 5], WEEKEND_DAYS = [0, 6];
const weekdays = (v, fallback) => Array.isArray(v) ? [...new Set(v.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b) : [...fallback];

// Alarms for other days (Wake up → Add alarm): up to three, each with its
// time, its days and its own sleep goal (6–10 h in minutes, null = Auto).
// A day belongs to one alarm: an earlier alarm keeps a day a later one also names.
export const MAX_EXTRA_ALARMS = 3;
function extraAlarms(v) {
  const taken = new Set(), out = [];
  for (const a of Array.isArray(v) ? v : []) {
    const time = clockText(a?.time), days = weekdays(a?.days, []).filter(d => !taken.has(d)), g = num(a?.goal);
    if (!time || !days.length || out.length >= MAX_EXTRA_ALARMS) continue;
    days.forEach(d => taken.add(d));
    out.push({ time, days, goal: g >= 360 && g <= 600 ? Math.round(g) : null });
  }
  return out;
}

// One night's own choice from the Spánek screen: the evening's date, how long
// to sleep (5–12 h in minutes, null = the whole need) and a wake time for
// that morning only ("HH:MM", empty = the alarm). Null when nothing is chosen.
function sleepTonight(v) {
  if (!v || typeof v !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(String(v.date || ""))) return null;
  const m = num(v.minutes), minutes = Number.isFinite(m) && m >= 300 && m <= 720 ? Math.round(m / 5) * 5 : null, wake = clockText(v.wake);
  return minutes == null && !wake ? null : { date: v.date, minutes, wake };
}

// The profile's sleep settings for the recovery model: the goal in minutes,
// the wake times in minutes after midnight and tonight's own choice.
export function sleepSettings(profile = {}) {
  const minutes = t => { const m = String(t || "").match(/^(\d{2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const goalOf = v => { const g = num(v); return g >= 360 && g <= 600 ? g : null; }, once = sleepTonight(profile.sleepTonight);
  return {
    goal: goalOf(profile.sleepGoal),
    // Each alarm's own sleep goal (null = the goal above, else Auto).
    goals: { workday: goalOf(profile.wakeGoal), weekend: goalOf(profile.wakeGoalWeekend) },
    wake: { workday: minutes(profile.wakeTime), weekend: minutes(profile.wakeTimeWeekend),
      workdayDays: weekdays(profile.wakeDays, WORK_DAYS), weekendDays: weekdays(profile.wakeDaysWeekend, WEEKEND_DAYS),
      extra: extraAlarms(profile.wakeAlarms).map(a => ({ wake: minutes(a.time), days: a.days, goal: a.goal })) },
    // The usual wake times kept once worked out (profile-suggestions.js pinUsualWake).
    usual: { workday: minutes(profile.wakeUsual?.workday), weekend: minutes(profile.wakeUsual?.weekend) },
    tonight: once ? { date: once.date, minutes: once.minutes, wake: minutes(once.wake) } : null
  };
}

// The sleep goal of the night that ends on the morning `morning`
// ("2026-12-10"): the goal of the alarm that rings that morning (an alarm for
// other days first, then the weekend, then the work day one), else the
// profile's goal, null = Auto. Today, Health, readiness and the coach count it the same.
export function sleepGoalOn(sleepSet, morning) {
  const day = new Date(Date.parse(morning + "T12:00:00Z")).getUTCDay(), w = sleepSet?.wake || {}, g = sleepSet?.goals || {};
  const extra = (w.extra || []).find(a => a.days.includes(day) && a.wake != null);
  const own = extra ? extra.goal
    : (w.weekendDays || WEEKEND_DAYS).includes(day) && w.weekend != null ? g.weekend
    : (w.workdayDays || WORK_DAYS).includes(day) && w.workday != null ? g.workday : null;
  return own ?? sleepSet?.goal ?? null;
}

// The night that starts on the evening of sleepDay as planned: the user's own
// length and wake time for this night when chosen, else the need and the alarm.
// Today's "Do postele" and the Spánek screen both plan from it.
export function tonightChoice(sleepSet, sleepDay, need) {
  const once = sleepSet?.tonight?.date === sleepDay ? sleepSet.tonight : null;
  return {
    need: once?.minutes ?? need,
    wake: once?.wake != null ? { workday: once.wake, weekend: once.wake } : sleepSet?.wake || {},
    chosen: once?.minutes ?? null,
    wakeOnce: once?.wake != null
  };
}

export const MEAL_SLOTS = ["breakfast", "snack_am", "lunch", "snack_pm", "dinner", "snack_late"];
const mealSlots = v => { const chosen = new Set(Array.isArray(v) ? v.map(String) : []); return MEAL_SLOTS.filter(m => chosen.has(m)); };

export const MAX_OTHER_SPORTS = 5;
// An app that does not send other sports (builds before them) keeps the saved ones.
export const keptOtherSports = (sent, saved) => normalizeProfile({ otherSports: sent?.otherSports === undefined ? saved?.otherSports : sent.otherSports }).otherSports;
export function normalizeProfile(p = {}) {
  const inRange = (v, lo, hi) => { const x = num(v); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const birthDate = ageFrom(p.birthDate) != null ? p.birthDate : "";
  return {
    // The name the user typed in the app's Profil (the account name stays as signed in).
    displayName: String(p.displayName ?? "").replace(/\s+/g, " ").trim().slice(0, 60),
    sex: ["male", "female"].includes(p.sex) ? p.sex : "",
    birthDate,
    age: birthDate ? ageFrom(birthDate) : inRange(p.age, 16, 100),
    ...(!birthDate && inRange(p.birthYear, 1900, 2100) ? { birthYear: Number(p.birthYear) } : {}),
    height: inRange(p.height, 100, 230),
    hrmax: inRange(p.hrmax, 100, 230),
    rhr: inRange(p.rhr, 25, 120),
    activity: Object.hasOwn(ACTIVITY_LEVELS, p.activity) ? p.activity : "",
    sportHours: p.sportHours==='auto'||Object.hasOwn(SPORT_HOURS, p.sportHours) ? p.sportHours : "",
    goal: Object.hasOwn(GOALS, p.goal) ? p.goal : "",
    targetWeight: inRange(p.targetWeight, 35, 250),
    // Sleep: an own goal (6–10 h, in minutes) and the alarm on work days and
    // at the weekend ("HH:MM"); empty means the usual from recorded nights.
    sleepGoal: inRange(p.sleepGoal, 360, 600),
    // The norm fitness age and Aurin age compare VO2max with: empty is FRIEND
    // (the default), "hunt" the Norwegian HUNT 3 (own-vo2max.js).
    fitnessNorm: p.fitnessNorm === "hunt" ? "hunt" : "",
    wakeTime: clockText(p.wakeTime),
    wakeTimeWeekend: clockText(p.wakeTimeWeekend),
    // The days each alarm rings (Friday off: no work day alarm that morning).
    wakeDays: weekdays(p.wakeDays, WORK_DAYS),
    wakeDaysWeekend: weekdays(p.wakeDaysWeekend, WEEKEND_DAYS),
    // Each alarm's own sleep goal (6–10 h in minutes, null = Auto) and the alarms for other days.
    wakeGoal: inRange(p.wakeGoal, 360, 600),
    wakeGoalWeekend: inRange(p.wakeGoalWeekend, 360, 600),
    wakeAlarms: extraAlarms(p.wakeAlarms),
    sleepTonight: sleepTonight(p.sleepTonight),
    // The meals of the day the app plans (app-food.js MEALS); empty is the usual five.
    meals: mealSlots(p.meals),
    // The meals that get a recipe (food version, meal-plan.js); null is the
    // default, breakfast, lunch and dinner (Petr 2026-11-29).
    recipeMeals: Array.isArray(p.recipeMeals) ? mealSlots(p.recipeMeals) : null,
    // How often the user cooks (meal-plan.js COOK_OFTEN): "" is the default,
    // twice a week (batch cooking, Petr 2026-11-18).
    cookOften: ['daily', 'twice', 'weekly'].includes(p.cookOften) ? p.cookOften : "",
    // The weekdays the user cooks a batch, Monday 0 to Sunday 6 (cook-days.js); null is
    // not chosen yet, [] is never. cookMoves: this week's moved days, { from: to }.
    cookDays: cleanCookDays(p.cookDays),
    cookMoves: cleanCookMoves(p.cookMoves),
    // How many people the user cooks for, 1 to 8 (null = 1).
    household: inRange(p.household, 1, 8) == null ? null : Math.round(p.household),
    // Settings → Nutrition → Food region (world-foods.js MARKETS): recipes follow it; "" = by language.
    foodRegion: ["cz", "intl"].includes(p.foodRegion) ? p.foodRegion : "",
    // Own daily goals (Cíle): calories instead of the computed target; water as
    // Custom (waterGoal) or Build-up from waterStart since waterFrom (water-goal.js).
    kcalGoal: inRange(p.kcalGoal, 1000, 6000),
    // Steps a day to reach (app-today.js); not set: 10,000.
    ...(inRange(p.stepsGoal, 1000, 100000) == null ? {} : { stepsGoal: Math.round(p.stepsGoal) }),
    waterMode: ["custom", "build"].includes(p.waterMode) ? p.waterMode : "",
    waterGoal: inRange(p.waterGoal, 500, 6000),
    // Build-up runs from at least 1,000 ml (water-goal.js MIN_ML): saved as used (audit F21).
    waterStart: inRange(p.waterStart, 500, 6000) && Math.max(1000, inRange(p.waterStart, 500, 6000)),
    waterFrom: /^\d{4}-\d{2}-\d{2}$/.test(String(p.waterFrom || "")) ? String(p.waterFrom) : "",
    // Food version: "Skip this week" (deficit-guard.js), the Monday of the week planned at maintenance.
    ...(p.mobility ? { mobility: mobilityPreferences(p.mobility) } : {}),
    deficitSkipWeek: /^\d{4}-\d{2}-\d{2}$/.test(String(p.deficitSkipWeek || "")) ? String(p.deficitSkipWeek) : "",
    // Settings → Sports → Your other sports: Log workout types (football, boxing…)
    // the week plan can hold; the app's server keeps only real ones (activity-type.js isOtherSport).
    otherSports: [...new Set(Array.isArray(p.otherSports) ? p.otherSports.map(String).filter(t => /^[A-Za-z]{2,40}$/.test(t)) : [])].slice(0, MAX_OTHER_SPORTS),
    // Settings → Nutrition → Diet (diet.js).
    ...normalizeDiet(p),
    ...normalizeFocus(p)
  };
}

export function restingMetabolicRate({ sex, age, height }, weightKg) {
  return 10 * weightKg + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161);
}

// What the calorie target can rest on. ready=false lists what is missing;
// then there is no target, because it would not describe this person.
export function energyBaseline(profile, weightKg, { isOwner = false, activityTracked = true } = {}) {
  const p = normalizeProfile(profile || {});
  const weight = num(weightKg);
  const missing = [];
  if (!(weight > 0)) missing.push("weight");
  for (const key of ["sex", "age", "height", "goal"]) if (!p[key]) missing.push(key);
  // Everyday activity comes from the steps (profile-suggestions.js) or Settings;
  // a new account has neither yet, and the app's setup does not ask, so it
  // counts as lightly active until it does (no calorie goal at all otherwise).
  const activity = p.activity || "light";
  const sportHours = Object.hasOwn(SPORT_HOURS, p.sportHours) ? SPORT_HOURS[p.sportHours] : p.weeklyHours ?? 0;
  // Under 18 a losing goal plans maintenance: no deficit while still growing
  // (deficit-guard.js names the reason "young"); a surplus stays.
  const young = p.age != null && p.age < 18;
  const deficitOf = key => { const d = Math.round(-weeklyGoalKg(key, weight, p.height, sportHours) * 7700 / 7) || 0; return young && d > 0 ? 0 : d; };
  // The owner's calibration stays until the activity is chosen too.
  if (missing.length || (isOwner && !p.activity)) {
    // The owner keeps the calibrated baseline until the profile is complete;
    // weight stays required for everyone.
    if (isOwner && weight > 0) return { ready: true, source: "owner-calibration", missing, weightKg: weight, bmr: null, sportDaily: 0, targetWeightKg: p.targetWeight ?? OWNER_CALIBRATION.targetWeightKg, ...OWNER_CALIBRATION, deficit: p.goal ? deficitOf(p.goal) : OWNER_CALIBRATION.deficit };
    return { ready: false, source: null, missing, weightKg: weight > 0 ? weight : null };
  }
  const bmr = restingMetabolicRate(p, weight);
  const sportDaily = activityTracked ? 0 : sportHours * weight * SPORT_KCAL_PER_KG_HOUR / 7;
  return {
    ready: true,
    source: "profile",
    missing: [],
    weightKg: weight,
    bmr: Math.round(bmr),
    baselineRestTDEE: Math.round(bmr * ACTIVITY_LEVELS[activity].factor),
    sportDaily: Math.round(sportDaily),
    // Calories below expenditure per day; 0 when maintaining.
    deficit: deficitOf(p.goal),
    // Sport hours a week the deficit was planned with, and whether they slowed the loss.
    weeklyHours: num(sportHours) || 0,
    heavyTraining: heavyTrainingCap(p.goal, weight, p.height, sportHours),
    // Never plan below resting metabolism, nor below common safe minimums.
    // On a training day the training comes on top (index.js energyForDate).
    floor: Math.round(Math.max(bmr, p.sex === "male" ? 1500 : 1200)),
    targetWeightKg: p.targetWeight,
    young
  };
}

// Protein follows lean mass more than total weight: above BMI 30 the weight
// at BMI 27 is the reference, so a heavy beginner is not told to eat 250 g.
export function proteinReferenceKg(weightKg, heightCm) {
  const kg = Number(weightKg), m = Number(heightCm) / 100;
  if (!(kg > 0)) return null;
  if (!(m >= 1 && m <= 2.3) || kg / (m * m) <= 30) return kg;
  return Math.round(27 * m * m * 10) / 10;
}

// A correction from the weight trend by energy balance: intake = expenditure
// + change in body stores (Racette 2012). The gap between the measured weekly
// rate (a least-squares slope of the weigh-ins, see d1WeightTrend) and the
// goal, at 7700 kcal per kg, is how much the day's intake is off. Half of it is
// applied, at most ±250 kcal, rounded to 25: early weight change is partly
// water and glycogen, worth less energy than tissue (Hall 2011), and a
// smaller step keeps the target from chasing noise. Needs 4 weigh-ins over 3
// weeks. No change while the rate is within the goal's range: losing between
// half and 1.5× the goal, maintaining within ±0.25 kg a week.
// The loop also corrects a systematic error of the wearable's energy figures.
// With the weight, losing is measured against the pace capped at 1 % a week;
// with the height too, below BMI 18.5 against maintaining.
export function trendAdjustment(goalKey, trend, weightKg = null, heightCm = null, weeklyHours = null) {
  const rate = Number(trend?.weeklyRateKg), samples = Number(trend?.samples || 0), span = trend?.spanDays;
  if (trend?.weeklyRateKg == null || !Number.isFinite(rate) || samples < 4 || (span != null && Number(span) < 21)) return { adjustment: 0, reason: "insufficient_weight_history" };
  const goal = weeklyGoalKg(goalKey, weightKg, heightCm, weeklyHours);
  const step = gap => { const kcal = Math.max(-250, Math.min(250, -gap * 7700 / 7 * 0.5)); return Math.round(kcal / 25) * 25 || 0; };
  if (goal < 0) {
    if (rate > goal / 2) return { adjustment: step(rate - goal), reason: "loss_below_target" };
    if (rate < goal * 1.5) return { adjustment: step(rate - goal), reason: "loss_above_target" };
    return { adjustment: 0, reason: "within_target_range" };
  }
  if (goal > 0) {
    if (rate < goal / 2) return { adjustment: step(rate - goal), reason: "gain_below_target" };
    if (rate > goal * 1.5) return { adjustment: step(rate - goal), reason: "gain_above_target" };
    return { adjustment: 0, reason: "within_target_range" };
  }
  // Below BMI 18.5 a losing goal plans maintenance: gaining is never cut back there.
  if (rate > 0.25) return (GOALS[goalKey]?.kgPerWeek ?? 0) < 0 ? { adjustment: 0, reason: "within_target_range" } : { adjustment: step(rate), reason: "gaining_while_maintaining" };
  if (rate < -0.25) return { adjustment: step(rate), reason: "losing_while_maintaining" };
  return { adjustment: 0, reason: "within_target_range" };
}
export const TREND_REASONS = bilingual({
  loss_below_target: "váha klesá pomaleji, než je cíl",
  loss_above_target: "váha klesá rychleji, než je cíl",
  gaining_while_maintaining: "váha při udržování roste",
  losing_while_maintaining: "váha při udržování klesá",
  gain_below_target: "váha roste pomaleji, než je cíl",
  gain_above_target: "váha roste rychleji, než je cíl"
}, {
  loss_below_target: "weight is falling slower than the goal",
  loss_above_target: "weight is falling faster than the goal",
  gaining_while_maintaining: "weight is rising while maintaining",
  losing_while_maintaining: "weight is falling while maintaining",
  gain_below_target: "weight is rising slower than the goal",
  gain_above_target: "weight is rising faster than the goal"
});

export const MISSING_LABELS = bilingual({ weight: "váha", sex: "pohlaví", age: "datum narození", height: "výška", activity: "denní aktivita", goal: "cíl", sportHours: "sport za týden" }, { weight: "weight", sex: "sex", age: "date of birth", height: "height", activity: "daily activity", goal: "goal", sportHours: "sport per week" });

// The user's own values, with what the app worked out itself (height,
// activity, resting and maximum heart rate, birth date) filling only the
// empty fields. A birth date sets the age.
export const SUGGESTED_FIELDS = ["height", "activity", "rhr", "hrmax", "birthDate"];
export function effectiveProfile(saved, suggested) {
  const profile = { ...(saved || {}) };
  for (const key of SUGGESTED_FIELDS) if ((profile[key] == null || profile[key] === "") && suggested?.[key]) profile[key] = suggested[key];
  // A sport set to "auto" comes from the main race or the goal, else from the
  // last year of training; empty weekly hours from the recent activities.
  const history = suggested?.trainingHistory;
  // The athlete's own kcal per hour by sport and effort (workout-kcal.js).
  if (suggested?.workoutRates) profile.workoutRates = suggested.workoutRates;
  if (suggested?.setThresholds) profile.setThresholds = suggested.setThresholds;
  // The sports done regularly in the last year (training-history.js), so a
  // week without recent sessions keeps to them (adaptive-week.js fallbackSports).
  if (Array.isArray(history?.regularSports) && history.regularSports.length) profile.regularSports = history.regularSports.slice(0, 4);
  // A race that is over no longer decides (athleteFocus drops it too).
  const raceAhead = !profile.eventDate || profile.eventDate >= localToday();
  const raceSport = { run: "running", ride: "cycling", swim: "swimming", tri: "triathlon" }[normalizeFocus(profile).eventSport];
  if (profile.mainSport === "auto") profile.mainSport = (raceAhead ? raceSport ?? sportFromText(profile.eventName) : null) ?? sportFromText(profile.sportGoal)
    ?? (history?.recentCount || history?.yearCount ? suggested.mainSport ?? history.mainSport : "general");
  // "auto" never lands on a sport the athlete turned off (Sports to suggest).
  if (saved?.mainSport === "auto" && Array.isArray(profile.sports) && !mainKindsOf({ mainSport: profile.mainSport }).every(k => profile.sports.includes(k))) profile.mainSport = "general";
  // Sports ticked but none of them main, and a race ahead: the race's sport
  // (its distance, else its name) is the main one when the athlete ticked it.
  if ((profile.eventName || profile.eventDate) && raceAhead && Array.isArray(profile.mainSports) && !profile.mainSports.length && Array.isArray(profile.sports)) {
    const kinds = mainKindsOf({ mainSport: raceSport ?? sportFromText(profile.eventName) });
    if (kinds.length && kinds.every(k => profile.sports.includes(k))) Object.assign(profile, { mainSports: kinds, mainSport: mainSportOfKinds(kinds) });
  }
  const hours = Number(history?.weeklyHours);
  if ((profile.weeklyHours == null || profile.weeklyHours === "") && hours >= 1) profile.weeklyHours = Math.round(hours * 2) / 2;
  profile.mainSport = normalizeFocus(profile).mainSport;
  return withCurrentAge(profile);
}
