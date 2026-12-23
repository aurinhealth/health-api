// One athlete's twelve weeks through the app's own planners: the week proposal on Monday, the coach's workout
// and the gym session every morning, the day's calories in the evening. The same functions the server calls
// (entrypoint.js coach/week and workouts/generate, strength-gateway.js, index.js analysis/daily), without the network.
import { createD1 } from "../../tests/helpers/d1.mjs";
import legacy from "../../src/index.js";
import { availabilityOn } from "../../src/training-availability.js";
import { sportReturns } from "../../src/coach-pick.js";
import { injuryTrial } from "../../src/coach-gap-checkin.js";
import { weekProposal, holdWeek, recentlyIll, RESTED_TSB } from "../../src/adaptive-week.js";
import { NOVICE_CTL, usualFor, hardLegSets, weeklyRideCap, weeklyRunCap, planWeekRoles, roleTime, planRoleOptions, recoveryWeek, weekLoadsBefore, hrvWeekTrendDown } from "../../src/week-planner.js";
import { getTemplate, holdProposal, planStart, planDays, planWeek, planQuality, planTest, planLoad, planSports, applyPlan, planPause, planReview, planChoice, planWorkoutsFit, planSessionFor, gymPhaseFor, systemOf, levelShift, planEase, raceProposal, planRacesNear, startPlan } from "../../src/training-plans.js";
import { buildCyclingCoachV2 } from "../../src/cycling-coach-v2.js";
import { generateWorkout, getWorkout, defaultCapabilities, calculateCapabilityUpdate } from "../../src/workout-library.js";
import { generateStrengthPlan, weeklyGymDays, EXERCISES } from "../../src/strength-generator.js";
import { buildAdaptiveDecision } from "../../src/adaptive-engine.js";
import { isHardKind } from "../../src/session-intensity.js";
import { athleteFocus, withPlanRaces } from "../../src/athlete-focus.js";
import { athleteMinutes } from "../../src/workout-explanation.js";
import { summarizeWeeks, experienceFromWeeks } from "../../src/training-history.js";
import { random } from "./cohort.mjs";

let FIRST_DAY = "2027-01-04";
export const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const kgOf = v => Number(String(v ?? "").replace(",", ".")) || 0;
const TYPE = { ride: "Ride", run: "Run", swim: "Swim", gym: "WeightTraining" };
const MAIN = { ride: "cycling", run: "running", swim: "swimming", gym: "strength", triathlon: "triathlon" };
const FOCUS = { ride: "ride", run: "run", swim: "swim" };
const HARD = new Set(["tempo", "sweet_spot", "threshold", "vo2max", "anaerobic", "sprint"]);

let shared;
async function database() {
  if (shared) return shared;
  shared = createD1();
  shared.sqlite.exec(`CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY, user_id INTEGER, source_family TEXT, data_type TEXT, external_id TEXT, start_time TEXT, end_time TEXT, sample_time TEXT, value_numeric REAL, value_unit TEXT, payload_json TEXT, record_role TEXT);
    CREATE INDEX hd ON health_datapoints(user_id, data_type, start_time);
    CREATE TABLE food_logs (id INTEGER PRIMARY KEY, user_id INTEGER, consumed_date TEXT, consumed_at TEXT, kcal REAL, protein_g REAL, carbs_g REAL, fat_g REAL, status TEXT);
    CREATE TABLE dashboard_profile (user_id INTEGER NOT NULL, id INTEGER NOT NULL, profile_json TEXT NOT NULL, PRIMARY KEY (user_id, id));
    CREATE TABLE athlete_state (user_id INTEGER PRIMARY KEY, state_json TEXT NOT NULL);
    CREATE TABLE gym_plans (user_id INTEGER NOT NULL, workout_date TEXT, values_json TEXT NOT NULL, updated_at TEXT, PRIMARY KEY (user_id, workout_date));
    CREATE TABLE gym_plan_cancellations (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, event_json TEXT, PRIMARY KEY (user_id, workout_date));`);
  return shared;
}

export async function simulate(a, { weeks = 12, calories = true, start: first = FIRST_DAY } = {}) {
  FIRST_DAY = first;
  const base = await database(), db = Object.assign(Object.create(base), { userId: a.id }), rnd = random(a.seed), noise = s => (rnd() + rnd() + rnd() - 1.5) * s;
  const errors = [], days = [], weekRows = [];
  const attempt = async (where, date, f) => { try { return await f(); } catch (e) { if (process.env.SIM_STACK) console.error(e.stack); errors.push({ where, date, message: String(e?.message || e) }); return null; } };
  let main = a.who.includes("+") ? (a.plan ? getTemplate(a.plan).sport : a.kinds[0]) : a.who;
  let profile = { sex: a.sex, age: a.age, height: a.height, activity: "light", goal: a.goal, sportHours: a.level === "beginner" ? "1-3" : a.level === "regular" ? "3-6" : "6-10", mainSport: MAIN[main], ...(a.who.includes("+") ? { mainSports: a.who.split("+").map(k => MAIN[k]) } : {}) };
  await db.prepare("INSERT INTO dashboard_profile VALUES (?,1,?)").bind(a.id, JSON.stringify(profile)).run();
  await db.prepare("INSERT INTO health_datapoints (user_id,source_family,data_type,external_id,sample_time,value_numeric,payload_json) VALUES (?,'manual','weight','w',?,?,'{}')").bind(a.id, shift(FIRST_DAY, -3) + "T07:00:00Z", a.weight).run();
  const thresholds = { ftp: Math.round(a.ftpPerKg * a.weight), runThresholdPace: a.pace, swimCss: a.css, poolLength: 25 };

  // The days of the week: the athlete's sports in turn, then the plan's own choice of days.
  const spread = n => [[], [5], [1, 5], [1, 3, 5], [1, 3, 5, 6], [0, 1, 3, 5, 6], [0, 1, 2, 3, 5, 6], [0, 1, 2, 3, 4, 5, 6]][Math.min(7, n)];
  let sportDays = Array.from({ length: 7 }, () => []);
  if (a.kinds.length) spread(a.sportDays).forEach((d, i) => sportDays[d].push(a.kinds[i % a.kinds.length]));
  const availability = a.minutes.map(minutes => ({ minutes }));
  const template = a.plan ? getTemplate(a.plan) : null, gymTemplate = a.gymPlan ? getTemplate(a.gymPlan) : null;
  if (template) sportDays = planDays(template, { days: sportDays, availability }, a.sportDays, template.choose ? ["ride", "run"] : null).days;
  if (a.gymDays) {
    if (gymTemplate) sportDays = planDays(gymTemplate, { days: sportDays, availability }, a.gymDays).days;
    else [[0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 4, 5]][a.gymDays - 2].forEach(d => sportDays[d].push("gym"));
  }
  // Shift work: week B has other free time, every second week from the second one (week-planner.js availabilityB).
  const prefs = { days: sportDays, availability, weeklyActivities: null, ...(a.minutesB ? { alternate: FIRST_DAY, availabilityB: a.minutesB.map(minutes => ({ minutes })) } : {}) };
  const prefsOn = date => usualFor(prefs, date), freeOn = date => availabilityOn(prefsOn(date), date).minutes;
  // A race plan is taken so that race day falls into the twelve weeks (its end when the plan is longer).
  const make = (t, extra = {}) => {
    if (!t) return null;
    // The athlete's own start: a day in the middle of the week, or a race so near that the plan is joined late.
    if (a.starts) { const s = planStart(t, { today: FIRST_DAY, startDate: a.starts.day == null ? null : shift(FIRST_DAY, a.starts.day), raceDate: a.starts.raceIn ? shift(FIRST_DAY, 7 * a.starts.raceIn - 1) : null }); return { templateId: t.id, sport: t.sport, startDate: s.startDate, raceDate: s.raceDate || null, raceKm: t.race?.km ?? null, firstDay: s.firstDay || null, status: "active", ...extra }; }
    const race = t.race ? shift(FIRST_DAY, 7 * Math.min(weeks, t.weeks.length) - 1) : null;
    const s = t.race && t.weeks.length <= weeks ? planStart(t, { today: FIRST_DAY, raceDate: race }) : t.race ? { startDate: shift(FIRST_DAY, -7 * Math.max(0, Math.min(t.weeks.length - weeks, Math.floor(t.weeks.length * .4)))), raceDate: shift(FIRST_DAY, 7 * (t.weeks.length - Math.max(0, Math.min(t.weeks.length - weeks, Math.floor(t.weeks.length * .4)))) - 1) } : planStart(t, { today: FIRST_DAY });
    return { templateId: t.id, sport: t.sport, startDate: s.startDate, raceDate: s.raceDate || null, raceKm: t.race?.km ?? null, status: "active", ...extra };
  };
  let plan = make(template, template?.choose ? { sports: ["ride", "run"] } : {}), gymPlan = make(gymTemplate, { perWeek: a.gymDays });

  // The plans' races as the server reads them (planRacesNear): the easy days after a race, no deficit around it.
  const savePlan = async (p, on = FIRST_DAY) => { if (p?.raceDate) { await startPlan(db, p); await db.prepare("UPDATE training_plans SET updated_at=? WHERE user_id=? AND status='stopped'").bind(on, a.id).run(); } else if (p) await db.prepare("UPDATE training_plans SET status='done' WHERE user_id=?").bind(a.id).run().catch(() => null); };
  const focusOn = async date => withPlanRaces(athleteFocus(profile, date), await planRacesNear(db, date));
  await savePlan(plan);

  // Eight weeks before the start, at the athlete's fitness.
  const history = [], wellness = [], sets = [], capabilities = {};
  const activity = (date, time, type, name, minutes, tss) => db.prepare("INSERT INTO health_datapoints (user_id,source_family,data_type,external_id,start_time,payload_json) VALUES (?,'intervals','activity',?,?,?)").bind(a.id, `${date}-${type}-${time}`, `${date}T${time}`, JSON.stringify({ type, name, moving_time: Math.round(minutes * 60), ...(tss == null ? {} : { icu_training_load: tss }), start_date_local: `${date}T${time}` })).run();
  // The usual week the athlete comes with: the free time their fitness fills, at most 90 % of it. Fitness starts level with it.
  const usual = sportDays.map((list, i) => [...new Set(list)].filter(s => s !== "gym").map(sport => ({ sport, minutes: Math.min(.9 * a.minutes[i], Math.max(20, a.ctl * 7 / Math.max(1, sportDays.flat().filter(s => s !== "gym").length) / 48 * 60 * (i >= 5 ? 1.3 : .85))) })));
  const usualLoad = usual.flat().reduce((n, x) => n + Math.round(x.minutes / 60 * 48), 0);
  let ctl = a.level === "beginner" ? Math.min(a.ctl, usualLoad / 7 || a.ctl) : usualLoad / 7 || a.ctl, atl = ctl;
  const hrvBase = 45 + rnd() * 40, rhrBase = { beginner: 66, regular: 56, experienced: 48 }[a.level];
  const record = (date, activities, { low = 0 } = {}) => {
    const load = activities.reduce((n, x) => n + (x.tss || 0), 0);
    ctl += (load - ctl) / 42; atl += (load - atl) / 7;
    if (a.data) wellness.push({ id: date, ctl: +ctl.toFixed(1), atl: +atl.toFixed(1), tsb: +(ctl - atl).toFixed(1), rampRate: +(ctl - (wellness.at(-7)?.ctl ?? ctl)).toFixed(1), ctlLoad: Math.round(load), atlLoad: Math.round(load),
      hrv: Math.round(hrvBase * (1 + noise(.12) - low * .32)), restingHR: Math.round(rhrBase * (1 + noise(.05) + low * .13)), sleepSecs: Math.round(3600 * (7.4 + noise(1.2) - low * 1.3)) });
  };
  for (let k = 56; k >= 1; k--) {
    const date = shift(FIRST_DAY, -k), weekday = (7 - (k % 7)) % 7, completed = [];
    if (!a.zero && (a.level !== "beginner" || k <= 21)) for (const { sport, minutes } of usual[weekday]) completed.push({ type: TYPE[sport], name: "Easy", date, durationHours: minutes / 60, tss: Math.round(minutes / 60 * 48) });
    history.push({ date, daily: { training: { completed, planned: [] } } });
    for (const x of completed) await activity(date, "07:00:00", x.type, x.name, x.durationHours * 60, x.tss);
    record(date, completed.length || a.kinds.length || a.zero ? completed : [{ tss: a.ctl }]);
  }
  const startCtl = +ctl.toFixed(1);
  const caps = sport => capabilities[sport] ||= Object.fromEntries(Object.entries(defaultCapabilities(sport)).map(([k, v]) => [k, { ...v, level: { beginner: 1, regular: 3, experienced: 4 }[a.level] }]));

  const gymContext = (date, state, planned, plannedSessions) => {
    const last = k => history.filter(d => d.date >= shift(date, -14) && d.date < date).flatMap(d => d.daily.training.completed).filter(x => x.type === TYPE[k]).map(x => ({ ...x, start: x.date, cycling: k === "ride" })).reverse();
    const ahead = k => planned.filter(p => p.sport === k).map(p => ({ date: p.date, start: p.date, type: TYPE[k], name: p.label || "", durationHours: p.minutes / 60, tss: p.tss, intensity: ["quality", "race"].includes(p.role) }));
    const monday = shift(date, -((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7)), loads = weekLoadsBefore(wellness, monday), ctlNow = wellness.at(-1)?.ctl || null;
    const ctx = { status: "ok", date, cycling: { recentActivities: last("ride"), plannedWorkouts: ahead("ride"), nextRide: ahead("ride")[0] || null, recentRideTss: last("ride").reduce((n, x) => n + x.tss, 0) },
      running: { recentActivities: last("run"), plannedWorkouts: ahead("run"), nextRun: ahead("run")[0] || null }, sports: { recentActivities: history.filter(d => d.date >= shift(date, -14) && d.date < date).flatMap(d => d.daily.training.completed) },
      strength: { recentCompletedSets: sets.filter(r => r.workout_date < date && r.workout_date >= shift(date, -70)), plannedSessions },
      athleteState: { memories: [], ...state }, trainingSetup: { experience: levels.gym, equipment: a.equipment, goal: "auto", warmup: true, stretching: false, cardio: "none" }, recovery: {}, checkin: null, wellnessSeries: wellness.slice(-90),
      profile: { ...profile, mainSport: MAIN[main] },
      recoveryWeek: { ...recoveryWeek({ base: ctlNow ? ctlNow * 7 : null, weekLoads: loads, hrvDown: hrvWeekTrendDown(wellness, monday), plan: Boolean(plan && !plan.pauseFrom && planWeek(plan, monday)) }), weekLoads: loads, ctl: ctlNow, known: Boolean(ctlNow >= NOVICE_CTL && loads.length) } };
    ctx.adaptive = buildAdaptiveDecision(ctx);
    return ctx;
  };
  // What the athlete can really lift: the exercise's usual load by level and sex, a little stronger each week.
  const lifted = (name, week) => (EXERCISES[name]?.baseKg || 0) * { beginner: .8, regular: 1.35, experienced: 1.9 }[a.level] * (a.sex === "female" ? .65 : 1) * (1 + .008 * week);

  // Everything that happens to the athlete, in order: [event, week, days]; one at a time.
  const events = (a.events || (a.event ? [a.event] : [])).map(([event, week, length]) => ({ event, from: shift(FIRST_DAY, week * 7 + 1), to: shift(FIRST_DAY, week * 7 + 1 + length) }));
  const STATUS = { ill: "sick", injured: "injured", break: "on_break" }, during = date => events.find(e => date >= e.from && date < e.to);
  let state = { status: "active" };
  // Profile → Experience on Auto: a level the last weeks of the sport earn, never below the one the athlete started with.
  const ORDER = ["beginner", "regular", "experienced"], levels = { ride: a.level, run: a.level, swim: a.level, gym: a.level };
  const raiseLevels = start => {
    const activities = history.flatMap(d => d.daily.training.completed.map(x => ({ kind: { Ride: "ride", Run: "run", Swim: "swim", WeightTraining: "strength" }[x.type], date: d.date, minutes: Math.round(x.durationHours * 60) })));
    const strengthSets = sets.map(r => ({ workout_date: r.workout_date, exercise: r.exercise, actual_kg: r.actual_kg, actual_reps: r.actual_reps }));
    const own = experienceFromWeeks(summarizeWeeks({ activities, strengthSets }, Array.from({ length: Math.round(history.length / 7) }, (_, i) => shift(start, -7 * (i + 1))).reverse()), { weightKg: a.weight, crossOver: false }) || {};
    for (const [key, kind] of [["ride", "ride"], ["run", "run"], ["swim", "swim"], ["gym", "strength"]]) { const now = own[kind]?.level || own[kind]; if (ORDER.indexOf(now) > ORDER.indexOf(levels[key])) levels[key] = now; }
  };
  const offers = [], holds = [], reviews = [];
  for (let w = 0; w < weeks; w++) {
    const start = shift(FIRST_DAY, 7 * w);
    // A new plan, race or goal from this Monday (the app's Start plan, Change goal).
    for (const c of (a.changes || []).filter(c => c.week === w)) {
      if (c.goal) { profile = { ...profile, goal: c.goal }; await db.prepare("UPDATE dashboard_profile SET profile_json=? WHERE user_id=? AND id=1").bind(JSON.stringify(profile), a.id).run(); }
      if (c.minutes) prefs.availability = c.minutes.map(minutes => ({ minutes }));
      if (c.plan !== undefined) await attempt("change", start, async () => {
        const t = c.plan && getTemplate(c.plan); plan = null; if (!t) return;
        const at = planStart(t, { today: start, raceDate: c.raceIn ? shift(start, 7 * c.raceIn - 1) : null });
        const sports = planSports({ template: t }); if (t.sport !== main) { for (const d of sportDays) for (const s of ["ride", "run", "swim"]) if (d.includes(s) && !sports.includes(s)) d.splice(d.indexOf(s), 1); main = t.sport; profile = { ...profile, mainSport: MAIN[main] }; }
        const days = planDays(t, { days: sportDays, availability: prefs.availability }, c.sportDays || a.sportDays).days; sportDays.forEach((_, i) => { sportDays[i] = days[i]; });
        plan = { templateId: t.id, sport: t.sport, startDate: at.startDate, raceDate: at.raceDate || null, raceKm: t.race?.km ?? null, status: "active" };
        await savePlan(plan, start);
      });
    }
    let week = null, items = [];
    raiseLevels(start);
    const propose = async today => {
      // Monday: last week's key sessions not done (plan-context.js planForWeek reviewPlan), the athlete's usual answer.
      if (plan && !plan.pauseFrom && today === start) {
        const last = shift(start, -7), pw = planWeek(plan, last), roles = pw ? planWeekRoles(prefs.days, { ...planRoleOptions(plan, planQuality(pw), planSports(plan), planTest(pw, plan)), ...roleTime(prefsOn(last), last) }) : [];
        const keyDates = roles.map((d, i) => d.items.some(x => planSports(plan).includes(x.sport) && ["quality", "long"].includes(x.role)) ? shift(last, i) : null).filter(Boolean);
        const doneDates = history.filter(d => d.date >= last && d.date < start && d.daily.training.completed.some(x => planSports(plan).some(s => TYPE[s] === x.type))).map(d => d.date);
        const seen = planReview(plan, start, { keyDates, doneDates }); plan = seen.plan;
        if (seen.proposed) { const choice = a.review || "continue"; reviews.push({ date: start, done: plan.proposal.done, total: plan.proposal.total, choice }); plan = planChoice(plan, plan.proposal, choice, { today }); }
      }
      for (const which of ["plan", "gym"]) {
        const current = which === "gym" ? gymPlan : plan; if (!current) continue;
        let next = planPause(current, state, today).plan;
        if (next.proposal) next = planChoice(next, next.proposal, next.proposal.options.includes(a.returns) ? a.returns : next.proposal.options.includes("light") ? "light" : "continue", { today });
        if (which === "gym") gymPlan = next; else plan = next;
      }
      // Monday: a race too far for the preparation, the athlete takes the shorter one (planTrendCheck).
      if (plan && !plan.pauseFrom && today === start) {
        const seen = history.slice(-84), ride = weeklyRideCap(seen, start, { ctl }), offer = raceProposal(plan, start, { longest: plan.sport === "run" ? weeklyRunCap(seen, start).longest || weeklyRunCap(seen, start).single : ride?.longest || ride?.single, novice: ride?.novice, freeMinutes: Math.max(...[0, 1, 2, 3, 4, 5, 6].map(k => freeOn(shift(start, k)))), thresholdPace: a.pace, ftp: thresholds.ftp, weight: a.weight });
        if (offer) { offers.push({ date: start, km: offer.km, to: offer.to, longest: offer.longest, minutes: offer.minutes }); plan = planChoice({ ...plan, raceAsked: { km: offer.km, at: start, once: !offer.to } }, offer, "ok", { today }); }
      }
      const pw = plan && !plan.pauseFrom ? planWeek(plan, start) : null, tri = plan?.sport === "triathlon";
      const shifts = tri ? Object.fromEntries(planSports(plan).map(s => [s, caps(s)])) : plan ? caps(plan.sport) : {};
      const planFor = pw ? { plan, pw, thresholdPace: a.pace, roles: planRoleOptions(plan, planQuality(pw), planSports(plan), planTest(pw, plan)), load: planLoad(pw), apply: (t, extra) => applyPlan(t, plan, start, { ...extra, thresholdPace: a.pace, hasPower: true, shifts, ftp: thresholds.ftp, weight: a.weight, swimCss: a.css, freeOn }) }
        : { plan: null, pw: null, roles: a.who.includes("+") ? { mainSport: a.who.split("+") } : FOCUS[main] || main === "gym" ? { mainSport: main } : {}, load: null, apply: t => t };
      const p = weekProposal({ prefs: prefsOn(start), start, today, week: { days: history.filter(d => d.date >= shift(start, -7)) }, fitness: { wellness: a.data ? wellness : [] }, health: {}, state, focus: await focusOn(today), history: history.slice(-84), plan: { ...planFor, beginner: { run: levels.run === "beginner", swim: levels.swim === "beginner" } } });
      // Monday: the plan offers a week that keeps the fitness, the athlete takes it (planTrendCheck).
      if (plan && !plan.pauseFrom && today === start && !plan.holds?.[start] && !recentlyIll(state, start) && ctl - atl >= RESTED_TSB) {
        const hold = holdProposal(plan, start, holdWeek(p.targets, p.prefs));
        if (hold) { plan = planChoice(plan, hold, "ok", { today }); holds.push({ date: start, minutes: hold.minutes, share: hold.share }); return propose(today); }
      }
      return { pw, proposal: p, items: planWorkoutsFit({ items: p.items }).items };
    };
    week = await attempt("week", start, () => propose(start));
    items = week?.items || [];
    const row = { week: w + 1, start, phase: week?.pw?.spec.phase || null, items: items.map(x => ({ date: x.date, sport: x.sport, role: x.role, minutes: x.minutes, tss: x.tss, kind: x.plan?.kind || null, label: x.label || null })), levels: { ...levels }, warnings: (week?.proposal.warnings || []).map(x => x.text) };
    weekRows.push(row);
    for (let i = 0; i < 7; i++) {
      const date = shift(start, i), completed = [], out = { date, weekday: i, free: freeOn(date), sessions: [] };
      const begins = events.find(e => STATUS[e.event] && e.from === date), ends = events.find(e => STATUS[e.event] && e.to === date), now = during(date), event = now?.event;
      if (begins) state = { ...state, status: STATUS[begins.event], sickFrom: begins.event === "ill" ? date : null, statusUntil: null, injuryBack: null, trial: null };
      if (ends) { state = { status: "active", ...(ends.event === "ill" ? { sickFrom: ends.from, recoveredAt: date } : ends.event === "injured" ? { injuryBack: date, trial: null } : {}) }; const again = await attempt("week", date, () => propose(date)); if (again) { items = [...items.filter(x => x.date < date), ...again.items.filter(x => x.date >= date)]; row.replanned = date; row.again = again.items.filter(x => x.date >= date).map(x => ({ date: x.date, sport: x.sport, role: x.role, minutes: x.minutes })); } }
      if (begins || ends) await db.prepare("INSERT INTO athlete_state VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET state_json=excluded.state_json").bind(a.id, JSON.stringify({ ...state, changedAt: date + "T06:00:00Z" })).run();
      if (state.status !== "active") { if (plan) plan = planPause(plan, state, date).plan; if (gymPlan) gymPlan = planPause(gymPlan, state, date).plan; }
      const away = state.status !== "active", low = ["ill", "tired"].includes(event) ? 1 : 0;
      out.state = away ? state.status : event || null;
      const todays = away ? [] : items.filter(x => x.date === date), ahead = items.filter(x => x.date > date).map(x => ({ ...x }));
      const daysSeen = [...history.slice(-21), { date, daily: { training: { completed: [], planned: [] } } }, ...[1, 2, 3, 4, 5, 6].map(k => ({ date: shift(date, k), daily: { training: { completed: [], planned: ahead.filter(x => x.date === shift(date, k)).map(x => ({ type: TYPE[x.sport], name: x.label || "", date: x.date, durationHours: x.minutes / 60, tss: x.tss })) } } }))];
      // Heavy legs before a key session: the plan's card offers a lighter one (counted; the athlete keeps the plan).
      if (plan && !away) { const legSets = hardLegSets(sets.filter(x => x.workout_date >= shift(date, -2) && x.workout_date < date)), ease = planEase(plan, { items: todays }, date, "green", { legSets }); if (ease) out.ease = { option: ease.option, legSets }; }
      // The card after the trial session (coach-gap-checkin.js trialQuestion): Build up slowly, unless the athlete never answers it.
      if (!a.noAnswer && injuryTrial(state, [...new Set(history.filter(d => d.daily.training.completed.some(x => x.type !== TYPE.gym)).map(d => d.date))], date)?.mode === "ask") state = { ...state, trial: { choice: "slow", on: date } };
      const back = await sportReturns(db, a.id, date, date), focus = await focusOn(date);
      for (const item of todays.filter(x => x.sport !== "gym")) {
        const sport = item.sport, planned = item.plan || null, environment = sport === "swim" ? "indoor" : "outdoor";
        const got = await attempt("workout", date, async () => {
          const planFocus = planned ? ({ quality: systemOf(sport, planned.family), test: "threshold", long: "long_endurance", easy: "endurance", recovery: "recovery" })[planned.kind] || null : null;
          const focus = planFocus || ({ quality: "threshold", long: "long_endurance", easy: "endurance", endurance: "endurance", recovery: "recovery" })[item.role] || null;
          const coach = buildCyclingCoachV2({ date, today: date, daily: {}, week: { days: daysSeen }, fitness: { wellness: a.data ? wellness : [] }, health: {}, gym: { history: sets.slice(-120) }, focus, profile, athleteState: state, availabilityMinutes: item.minutes, capabilities: caps(sport), experience: levels[sport], sport, inPlan: Boolean(plan && !plan.pauseFrom && planWeek(plan, start)), goal: focus ? { focus, ...(planned ? { plan: true } : {}) } : null, returns: back, injuryTrial: injuryTrial(state, back.days, date) });
          const session = coach.recommendation?.session || {}, minutes = Math.min(item.minutes, Number(session.durationMinutes) || item.minutes);
          const kept = planSessionFor(sport, planned, { coachKind: session.kind, minutes, shiftBy: planned ? levelShift(caps(sport)[systemOf(sport, planned.family)]) : 0, swimCss: a.css });
          let workout = null, own = false;
          if (kept) {
            const found = await getWorkout(db, kept.id.replace(/~\d+$/, ""));
            if (found) { own = true; workout = (await generateWorkout(db, { sport, environment, date, coach, thresholds, workoutId: found.id, resizeTo: kept.minutes ?? athleteMinutes(found, JSON.parse(found.structure_json || "[]"), sport, thresholds) })).workout; }
          }
          if (!workout) {
            let g = await generateWorkout(db, { sport, environment, date, coach, thresholds, availabilityMinutes: minutes });
            if (g.workout?.duration_minutes > minutes) g = await generateWorkout(db, { sport, environment, date, coach, thresholds, workoutId: g.workout.id, resizeTo: minutes });
            workout = g.workout || null;
          }
          return { coach, session, workout, own };
        });
        const wk = got?.workout, kind = item.role === "race" ? "race" : wk?.primary_system || got?.session?.kind || null;
        const s = { sport, role: item.role, planKind: planned?.kind || null, chip: item.minutes, minutes: wk ? Math.round(athleteMinutes(wk, JSON.parse(wk.structure_json || "[]"), sport, thresholds)) : 0, kind, name: wk?.name || null, family: wk?.family || null, difficulty: wk?.difficulty ?? null, tss: Math.round(wk?.target_load || item.tss || 0), why: [...(got?.coach?.recommendation?.adaptations || got?.coach?.adaptations || []), ...(got?.coach?.rationale || [])].join(" | ").slice(0, 700), coachKind: got?.session?.kind || null, zone: got?.coach?.readiness?.status || null, own: got?.own || false, hard: HARD.has(kind) || kind === "race" };
        const skip = event === "missed" || event === "skips" && rnd() < .3 || rnd() < .04;
        s.done = Boolean(wk) && !skip;
        if (s.done) {
          const minutes = s.minutes * (1 + noise(.06)), rpe = Math.round(Math.max(2, Math.min(10, (s.hard ? 7.5 : s.role === "long" ? 5.5 : 3) + noise(1.5) + low * 1.5)));
          completed.push({ type: TYPE[sport], name: wk.name, date, durationHours: minutes / 60, tss: s.tss, rpe });
          if (s.hard && caps(sport)[wk.primary_system]) caps(sport)[wk.primary_system] = { ...caps(sport)[wk.primary_system], ...calculateCapabilityUpdate(caps(sport)[wk.primary_system], wk, { completedPercent: 100, rpe, survey: "completed" }) };
          await activity(date, `0${Math.min(9, 6 + completed.length)}:00:00`, TYPE[sport], wk.name, minutes, s.tss);
        }
        // What the calendar keeps of a planned workout: the choice of the next one looks at the families of the last two weeks.
        if (wk) await db.prepare("INSERT OR IGNORE INTO workout_schedule_links (user_id,sport,workout_id,family,scheduled_date,environment,intervals_external_id) VALUES (?,?,?,?,?,?,?)").bind(a.id, sport, wk.id, wk.family || null, date, environment, `sim-${a.id}-${date}-${sport}-${out.sessions.length}`).run();
        out.sessions.push(s);
      }
      if (sportDays[i].includes("gym") && !away) {
        const chip = items.find(x => x.date === date && x.sport === "gym"), others = out.sessions.reduce((n, s) => n + s.minutes, 0), free = Math.max(0, freeOn(date) - others);
        const phase = gymPlan && !gymPlan.pauseFrom ? gymPhaseFor(gymPlan, date, sportDays) : null, duration = Math.min(90, free, phase ? 90 : 60);
        if (duration >= 30) {
          const blockDates = [0, 1, 2, 3, 4, 5, 6].filter(k => k > i && sportDays[k].includes("gym")).map(k => shift(start, k));
          const context = gymContext(date, state, items.filter(x => x.date >= date && x.sport !== "gym"), []);
          if (phase?.equipment) context.trainingSetup = { ...context.trainingSetup, equipment: phase.equipment, stations: [] };
          const g = await attempt("gym", date, () => generateStrengthPlan(context, { durationMinutes: duration, planPhase: phase || undefined, ...(chip?.role === "gym_upper" ? { focus: "upper", focusSource: "week" } : {}), blockDates, weeklyGymDays: weeklyGymDays(date, sportDays, [...blockDates, ...sets.map(r => r.workout_date)]) }));
          if (g) {
            const work = g.rows.filter(r => r[0] === "WORK"), names = [...new Set(work.map(r => r[1]))];
            const s = { sport: "gym", role: "gym", chip: chip?.minutes ?? null, asked: duration, minutes: g.timing.sessionMinutes, name: g.planName, deload: Boolean(g.deload), equipment: context.trainingSetup.equipment, zone: context.adaptive.recovery?.zone || null,
              phase: phase ? { name: phase.phaseName, sets: phase.sets, wanted: phase.exercises.length, slots: phase.exercises.map(x => [].concat(x)), test: Boolean(phase.test) } : null,
              exercises: names.map(n => { const r = work.filter(x => x[1] === n); return { name: n, muscle: EXERCISES[n]?.muscle || null, sets: r.length, reps: r[0][4], kg: kgOf(r[0][3]), first: /první trénink|first session|first workout/i.test(String(r[0][9])) }; }) };
            s.done = !(event === "missed" || event === "skips" && rnd() < .3 || rnd() < .04);
            if (s.done) {
              for (const r of work) {
                // A first session's load is a careful estimate the app asks to adjust: the athlete takes what feels like RPE 7.
                const can = lifted(r[1], w), first = s.exercises.find(e => e.name === r[1]).first && can > 0, kg = first ? Math.round(can * .85 / 2.5) * 2.5 : kgOf(r[3]), range = String(r[4]).match(/\d+/g)?.map(Number) || [8], top = range.at(-1), reps = can && kg > can * 1.15 ? Math.max(1, range[0] - 2) : top;
                sets.push({ workout_date: date, type: "WORK", exercise: r[1], actual_kg: kg, actual_reps: reps, planned_reps: String(r[4]), set_no: Number(r[2]) || 1, rpe: can && kg > can * 1.15 ? 10 : Math.max(6, Math.min(9, Math.round(7.5 + noise(1.5) + low))), completed: 1, note: String(r[9] || "") });
              }
              completed.push({ type: TYPE.gym, name: "Gym", date, durationHours: s.minutes / 60, tss: 35 });
              await activity(date, "17:00:00", TYPE.gym, "Gym", s.minutes, null);
            }
            out.sessions.push(s);
          }
        } else out.sessions.push({ sport: "gym", role: "gym", chip: chip?.minutes ?? null, asked: duration, minutes: 0, none: true, exercises: [] });
      }
      history.push({ date, daily: { training: { completed, planned: [] } } });
      record(date, completed, { low });
      if (calories) {
        const daily = await attempt("calories", date, async () => (await legacy.fetch(new Request("https://internal/analysis/daily?date=" + date), { DB: db, USER_ID: a.id, CONNECTED_PROVIDERS: ["google", "intervals"] }, { waitUntil() {} })).json());
        const n = daily?.nutrition;
        out.kcal = n ? { target: n.calorieTarget, breakdown: n.calorieBreakdown, macros: n.macros } : null;
        if (!n && daily) errors.push({ where: "calories", date, message: String(daily.message || "no nutrition").slice(0, 200) });
      }
      out.ctl = +ctl.toFixed(1); out.tsb = +(ctl - atl).toFixed(1);
      days.push(out);
    }
  }
  return { athlete: a, prefs, startCtl, weeks: weekRows, days, errors, offers, holds, reviews, before: history.slice(0, 56).map(d => ({ date: d.date, sports: d.daily.training.completed.map(x => String(x.type).toLowerCase()), run: d.daily.training.completed.filter(x => x.type === "Run").reduce((n, x) => n + x.durationHours * 60, 0) })) };
}
