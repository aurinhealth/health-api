import { trainingSetup } from './onboarding.js';
import { ownLibraryWorkout } from "./endurance-templates.js";
import { getAiWorkout } from "./ai-workout-compose.js";
import { storeLocalEvent, syncLocalWorkout, ensureLocalWorkouts } from './local-workouts.js';
import { read as readPlanned, setFields as setPlannedFields } from './planned-links.js';
// Adaptive workout library: the shared catalog (built-in workouts plus any
// rows in workout_library), per-user capability progression, ranking, "generate a
// workout for this day" and scheduling to the user's Intervals.icu calendar.
// Every query on personal tables filters by db.userId (see tenancy.js).
import { renderForEnvironment, buildWorkout, totalMinutes, step, n, clamp, zoneOf, zonesFor, MAX_MINUTES, swimMinutesAt } from "./workout-model.js";
import { CYCLING_WORKOUTS } from "./cycling-workouts.js";
import { RUNNING_WORKOUTS } from "./running-workouts.js";
import { SWIMMING_WORKOUTS, SWIMMING_WORKOUTS_EN } from "./swimming-workouts.js";
import { getTestWorkout } from "./threshold-check.js";
import { raceWorkout } from "./training-plans.js";
import { explainWorkout, stepRows, focusLine, carbsPerHour } from "./workout-explanation.js";
import { athleteThresholds } from "./intervals-athlete.js";
import { getAthleteState, assertTrainingAllowed } from './athlete-state.js';
import { workoutEn } from "./workout-i18n.js";
import { L, lang } from "./lang.js";
import { isHardKind, intensityClass } from "./session-intensity.js";

export const SYSTEMS = ["recovery", "endurance", "tempo", "sweet_spot", "threshold", "vo2max", "anaerobic", "sprint"];
export { CYCLING_WORKOUTS, RUNNING_WORKOUTS, stepRows };
// The catalog in the user's language; the English one is made on first use.
const CATALOG_CS = { ride: CYCLING_WORKOUTS, run: RUNNING_WORKOUTS, swim: SWIMMING_WORKOUTS };
let catalogEn = null;
const builtIn = () => L(CATALOG_CS, catalogEn ??= { ride: CYCLING_WORKOUTS.map(workoutEn), run: RUNNING_WORKOUTS.map(workoutEn), swim: SWIMMING_WORKOUTS_EN });
const BY_ID = new Map();
const builtInById = () => { const key = lang(); if (!BY_ID.has(key)) BY_ID.set(key, new Map(Object.values(builtIn()).flat().map(w => [w.id, w]))); return BY_ID.get(key); };
const now = () => new Date().toISOString();
const sportOf = value => value === "run" || value === "swim" ? value : "ride";
const environmentOf = value => value === "outdoor" ? "outdoor" : "indoor";

export function defaultCapabilities(sport = "ride") {
  return Object.fromEntries(SYSTEMS.map(system => [system, { sport, system, level: 3, confidence: .2, attempts: 0, successes: 0 }]));
}

// Shared catalog table for imported workouts; per-user tables for progression.
export async function ensureTrainingTables(db) {
  for (const sql of [
    `CREATE TABLE IF NOT EXISTS workout_library (id TEXT PRIMARY KEY, sport TEXT NOT NULL DEFAULT 'ride', name TEXT NOT NULL, family TEXT, level INTEGER, source_name TEXT NOT NULL, source_kind TEXT NOT NULL, source_url TEXT, license_note TEXT, attribution TEXT, citation TEXT, external_id TEXT, primary_system TEXT NOT NULL, secondary_system TEXT, duration_minutes INTEGER NOT NULL, work_minutes REAL NOT NULL DEFAULT 0, difficulty REAL NOT NULL DEFAULT 1, intensity_factor REAL, target_load REAL, cadence TEXT, description TEXT, indoor_only INTEGER NOT NULL DEFAULT 0, intervals_description TEXT NOT NULL, tags_json TEXT NOT NULL DEFAULT '[]', structure_json TEXT NOT NULL DEFAULT '[]', zone_minutes_json TEXT NOT NULL DEFAULT '{}', verified INTEGER NOT NULL DEFAULT 0, popularity REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE TABLE IF NOT EXISTS training_capabilities (user_id INTEGER NOT NULL, sport TEXT NOT NULL, system TEXT NOT NULL, level REAL NOT NULL DEFAULT 3.0, confidence REAL NOT NULL DEFAULT 0.20, attempts INTEGER NOT NULL DEFAULT 0, successes INTEGER NOT NULL DEFAULT 0, last_workout_id TEXT, last_rpe REAL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, sport, system))`,
    `CREATE TABLE IF NOT EXISTS workout_feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, sport TEXT NOT NULL DEFAULT 'ride', workout_id TEXT NOT NULL, family TEXT, scheduled_date TEXT, completed_percent REAL, rpe REAL, survey TEXT, notes TEXT, capability_before REAL, capability_after REAL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_workout_feedback_manual_once ON workout_feedback(user_id, workout_id, scheduled_date) WHERE scheduled_date IS NOT NULL AND survey <> 'auto_completed'`,
    `CREATE TABLE IF NOT EXISTS workout_schedule_links (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, sport TEXT NOT NULL DEFAULT 'ride', workout_id TEXT NOT NULL, family TEXT, scheduled_date TEXT NOT NULL, environment TEXT NOT NULL DEFAULT 'indoor', intervals_external_id TEXT NOT NULL, intervals_event_id TEXT, status TEXT NOT NULL DEFAULT 'scheduled', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (user_id, intervals_external_id))`,
    `CREATE INDEX IF NOT EXISTS idx_workout_schedule_user_date ON workout_schedule_links(user_id, scheduled_date DESC)`
  ]) await db.prepare(sql).run();
}

async function importedWorkouts(db, sport) {
  const rows = await db.prepare("SELECT * FROM workout_library WHERE sport=?").bind(sport).all();
  return rows.results || [];
}
export async function catalog(db, sport = "ride") {
  await ensureTrainingTables(db);
  return [...(builtIn()[sport] || []), ...(await importedWorkouts(db, sport)).map(w => L(w, workoutEn(w)))];
}
export async function getWorkout(db, id) {
  if (builtInById().has(id)) return builtInById().get(id);
  // The threshold tests (threshold-check.js) are planned by id, never picked by the generator.
  if (/^test-/.test(String(id))) return getTestWorkout(id);
  // Race day of a running, cycling or triathlon plan (training-plans.js): "race-run-<km>-<minutes>",
  // "race-ride-<race>-<km>-<minutes>", "race-swim-<metres>-<minutes>".
  if (/^race-(run|ride|swim)-/.test(String(id))) return raceWorkout(id);
  // "own-<id>": a ride or run from the athlete's Moje tréninky as it was planned
  // that time (planned_own_workouts, workout-templates.js, its minutes at the
  // athlete's pace); days planned before those copies read the saved workout.
  const own = String(id).match(/^own-([A-Za-z0-9]{10})$/);
  if (own) {
    if (!db.userId) return null;
    const row = await db.prepare("SELECT id,sport,name,structure_json FROM planned_own_workouts WHERE user_id=? AND id=?").bind(db.userId, own[1]).first().catch(() => null)
      || await db.prepare("SELECT id,sport,name,structure_json FROM saved_workouts WHERE user_id=? AND id=?").bind(db.userId, own[1]).first().catch(() => null);
    return row ? ownLibraryWorkout(row) : null;
  }
  // "ai-<id>": the AI's own workout for a day (ai-workout-compose.js).
  const ai = String(id).match(/^ai-([A-Za-z0-9]{10})$/);
  if (ai) return getAiWorkout(db, ai[1]);
  // "<id>~<minutes>": a workout resized to another length (see resizeWorkout).
  const resized = String(id).match(/^(.+)~(\d{2,3})$/);
  if (resized) { const base = await getWorkout(db, resized[1]); return base ? resizeWorkout(base, Number(resized[2])) : null; }
  await ensureTrainingTables(db);
  return db.prepare("SELECT * FROM workout_library WHERE id=?").bind(String(id)).first();
}

export async function getCapabilities(db, sport = "ride") {
  return (await capabilitiesWithLevel(db, sport)).capabilities;
}
// The capabilities and the athlete's own level in the sport from the same
// reads, for the coach engine's "new to this sport": the level chosen by hand
// (Profile → Experience), else Auto without the lift from the other sports.
// The sport's own level: chosen by hand, else by Auto without the lift from the other sports.
export const ownLevel = (training, kind) => { const chosen = training?.experienceBySport?.[kind]; return chosen?.mode === 'manual' ? chosen.level : training?.history?.sportExperienceOwn?.[kind] || chosen?.level || null; };
export async function capabilitiesWithLevel(db, sport = "ride") {
  await ensureTrainingTables(db);
  const rows = await db.prepare("SELECT * FROM training_capabilities WHERE user_id=? AND sport=?").bind(db.userId, sport).all();
  const training=await trainingSetup(db),defaults=defaultCapabilities(sport);
  // Cycling level for rides, running level for runs (Profile → Experience).
  const experience=training.experienceBySport?.[sport==='run'||sport==='swim'?sport:'ride']?.level||training.experience;
  if(experience)for(const value of Object.values(defaults))value.level=experience==='beginner'?1:experience==='experienced'?4:3;
  const own = ownLevel(training, sport === 'run' || sport === 'swim' ? sport : 'ride');
  // `levels`: every sport's level as Profile shows it, for the coach's way of explaining.
  const levels = Object.fromEntries(['ride', 'run', 'swim', 'strength'].map(s => [s === 'strength' ? 'gym' : s, training.experienceBySport?.[s]?.level || null]).filter(([, l]) => l));
  return { capabilities: { ...defaults, ...Object.fromEntries((rows.results || []).map(x => [x.system, x])) }, level: own, levels, runBase: training.history?.runBase || null };
}

export function parseWorkoutSearchFilters(params) {
  const get = key => { const value = params.get(key); return value == null || value === "" ? undefined : value; };
  const num = key => { const value = get(key); return value == null ? undefined : n(value); };
  return {
    sport: sportOf(get("sport")),
    environment: environmentOf(get("environment")),
    system: get("system"),
    durationMinutes: num("duration") ?? num("durationMinutes"),
    durationTolerance: num("durationTolerance"),
    targetLoad: num("load") ?? num("targetLoad"),
    loadTolerance: num("loadTolerance"),
    maxDifficulty: num("maxDifficulty"),
    minDifficulty: num("minDifficulty"),
    sort: get("sort"),
    source: get("source"),
    limit: num("limit")
  };
}

// Ranks by energy-system match, duration and load fit, the gap between the
// workout's difficulty and the athlete's capability (adjusted for readiness
// and phase), recent hard days and variety versus recently done families.
export function rankWorkoutCandidates(workouts, filters = {}, context = {}, capabilities = defaultCapabilities()) {
  const system = String(filters.system || "").toLowerCase(), duration = n(filters.durationMinutes), durationTolerance = n(filters.durationTolerance, 15);
  // A soft length (the coach's suggestion) only ranks; nothing is filtered out by length.
  const softDuration = filters.durationSoft === true && duration != null, durationScale = softDuration ? Math.max(30, duration * .6) : durationTolerance;
  // The day's time in the week plan caps a soft (coach's) length: nothing longer is offered.
  const maxDuration = n(filters.maxDurationMinutes);
  const targetLoad = n(filters.targetLoad), loadTolerance = n(filters.loadTolerance, 35), maxDifficulty = n(filters.maxDifficulty), minDifficulty = n(filters.minDifficulty);
  const readiness = String(context.readiness || "green").toLowerCase(), hardDays = n(context.hardBikeDaysRolling7d, 0), phase = String(context.phase || "").toLowerCase();
  // Family → days since it was last done or planned (a plain list counts as recent).
  const recentFamilies = new Map((context.recentFamilies || []).map(f => typeof f === "string" ? [f, 0] : [f.family, n(f.days, 0)]));
  const source = filters.source ? String(filters.source) : null;
  const preferred = !system && filters.preferredSystem ? String(filters.preferredSystem) : null;
  // Within an explicit window, all lengths are legitimate choices. A coach's
  // soft duration still carries more weight when generating the daily plan.
  const durationWeight = softDuration ? 20 : 8;
  const reachable = 25 + (system ? 25 : preferred ? 15 : 0) + (duration != null ? durationWeight : 0) + (targetLoad != null ? 12 : 0) + 18;
  const ranked = workouts.filter(w => (!system || w.primary_system === system || w.secondary_system === system)
    && (duration == null || softDuration || Math.abs(n(w.duration_minutes, 0) - duration) <= durationTolerance)
    && (maxDuration == null || n(w.duration_minutes, 0) <= maxDuration)
    && (maxDifficulty == null || n(w.difficulty, 99) <= maxDifficulty)
    && (minDifficulty == null || n(w.difficulty, 0) >= minDifficulty)
    && (filters.environment !== "outdoor" || !n(w.indoor_only, 0))
    && (!filters.family || w.family === filters.family)
    && (!source || w.source_kind === source)).map(w => {
    let score = 25; const reasons = [];
    if (system) {
      if (w.primary_system === system) { score += 25; reasons.push(L("přesný tréninkový systém", "exact training system")); }
      else { score += 4; reasons.push(L("sekundární zásah cílového systému", "also targets the chosen system")); }
    }
    if (preferred && w.primary_system === preferred) { score += 15; reasons.push(L("typ, který trenér na dnešek doporučuje", "the type the coach recommends for today")); }
    if (duration != null) {
      const diff = Math.abs(n(w.duration_minutes, 0) - duration), fit = clamp(1 - diff / Math.max(durationScale, 1), 0, 1);
      score += durationWeight * fit; if (diff <= 5) reasons.push(softDuration ? L("délka, kterou trenér pro dnešek doporučuje", "the duration the coach recommends for today") : L("téměř přesná délka", "almost exact duration")); else if (!softDuration) reasons.push(L("délka v toleranci", "duration within tolerance"));
    }
    if (targetLoad != null) {
      const diff = Math.abs(n(w.target_load, 0) - targetLoad), fit = clamp(1 - diff / Math.max(loadTolerance, 1), 0, 1); score += 12 * fit; if (diff <= 10) reasons.push(L("zátěž blízko cíli", "load close to target"));
    }
    const capability = capabilities[w.primary_system] || { level: 3, confidence: .1 };
    const readinessOffset = readiness === "green" ? .45 : readiness === "yellow" ? -.25 : -1;
    const phaseOffset = phase === "build" ? .25 : phase === "recovery" ? -.8 : phase === "taper" ? -.3 : 0;
    const ideal = clamp(n(context.targetDifficulty, n(capability.level, 3) + readinessOffset + phaseOffset), 1, 10);
    const gap = Math.abs(n(w.difficulty, 5) - ideal);
    score += clamp(18 - gap * 4, 0, 18);
    if (gap <= .75) reasons.push(L("obtížnost odpovídá tvé aktuální úrovni", "difficulty matches your current level"));
    if (readiness === "red" && isHardKind(w.primary_system)) { score -= 30; reasons.push(L("penalizace kvůli nízké připravenosti", "penalized for low readiness")); }
    if (readiness === "yellow" && intensityClass(w.primary_system) === "high") score -= 12;
    if (hardDays >= 2 && isHardKind(w.primary_system)) { score -= 24; reasons.push(L("penalizace po dvou kvalitních dnech", "penalized after two quality days")); }
    if (phase === "taper" && /\b(torque|low-cadence|late-quality)\b/.test(String(w.tags_json || "") + " " + String(w.family || ""))) score -= 20;
    // The more recent the family, the bigger the penalty, so among equally good
    // easy rides and runs the one not done for longest comes (audit pestrosti, bod 12).
    if (w.family && recentFamilies.has(w.family)) { score -= 6 * clamp(1 - recentFamilies.get(w.family) / 15, .2, 1); reasons.push(L("podobný trénink byl nedávno", "a similar workout was recent")); }
    if (w.source_kind === "research") { score += 2; reasons.push(L("ověřený vědecký protokol", "proven research protocol")); }
    if (n(w.verified, 0)) score += 2;
    score += Math.min(3, Math.log10(1 + n(w.popularity, 0)) * 1.5);
    // The points available depend on the filters in use (no type or load
    // filter = fewer points), so the score is a share of the reachable maximum.
    return { ...w, suitability: Math.round(clamp(score / reachable * 100, 0, 100)), score_points: Math.round(score * 10) / 10, capability_level: n(capability.level, 3), capability_confidence: n(capability.confidence, .2), capability_attempts: n(capability.attempts, 0), challenge_gap: Math.round((n(w.difficulty, 5) - n(capability.level, 3)) * 10) / 10, reasons };
  });
  const durationGap = w => Math.abs((duration ?? w.duration_minutes) - w.duration_minutes);
  return ranked.sort((a, b) => (filters.sort === "difficulty" ? b.difficulty - a.difficulty : filters.sort === "duration" ? durationGap(a) - durationGap(b) : 0)
    || b.score_points - a.score_points || durationGap(a) - durationGap(b) || a.id.localeCompare(b.id));
}

// Present alternatives, rather than a ladder of almost identical workouts.
// Variety only breaks ties among candidates within 12 points of the best
// remaining match. Readiness and capability remain part of that score.
export function diversifyWorkoutCandidates(ranked, filters = {}, limit = 30) {
  if (filters.sort === "difficulty" || filters.sort === "duration") return ranked.slice(0, limit);
  const remaining = [...ranked], chosen = [], families = new Map(), durations = new Map(), placements = new Map();
  const placement = w => {
    let tags = []; try { tags = JSON.parse(w.tags_json || "[]"); } catch {}
    return tags.includes("late-quality") ? "late" : tags.includes("split-quality") ? "split" : "standard";
  };
  while (remaining.length && chosen.length < limit) {
    const primary = filters.system && remaining.some(w => w.primary_system === filters.system);
    const eligible = remaining.filter(w => !primary || w.primary_system === filters.system);
    const best = Math.max(...eligible.map(w => w.score_points));
    let winner = null, bestAdjusted = -Infinity;
    for (const w of eligible) {
      if (w.score_points < best - 12) continue;
      const adjusted = w.score_points - 14 * (families.get(w.family || w.id) || 0)
        - (filters.durationMinutes != null && !filters.durationSoft ? 4 * (durations.get(w.duration_minutes) || 0) : 0)
        - 4 * (placements.get(placement(w)) || 0);
      if (adjusted > bestAdjusted) { winner = w; bestAdjusted = adjusted; }
    }
    chosen.push(winner);
    for (const [map, key] of [[families, winner.family || winner.id], [durations, winner.duration_minutes], [placements, placement(winner)]]) map.set(key, (map.get(key) || 0) + 1);
    remaining.splice(remaining.indexOf(winner), 1);
  }
  return chosen;
}

// The families done or planned in the 14 days before the day the workout is
// for (not that day itself or later; audit pestrosti 2026-11-30, chyba 22).
async function recentFamilies(db, sport, date, days = 14) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) ? String(date) : new Date().toISOString().slice(0, 10);
  const since = new Date(Date.parse(day + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  const rows = await db.prepare("SELECT family, MAX(scheduled_date) AS last FROM workout_schedule_links WHERE user_id=? AND sport=? AND scheduled_date>=? AND scheduled_date<? AND family IS NOT NULL GROUP BY family").bind(db.userId, sport, since, day).all();
  return (rows.results || []).map(r => ({ family: r.family, days: Math.round((Date.parse(day + "T00:00:00Z") - Date.parse(String(r.last).slice(0, 10) + "T00:00:00Z")) / 86400000) }));
}

export async function searchWorkoutLibrary(db, filters = {}, context = {}) {
  const sport = sportOf(filters.sport), environment = environmentOf(filters.environment);
  const [workouts, capabilities, families] = await Promise.all([catalog(db, sport), getCapabilities(db, sport), recentFamilies(db, sport, context.date || filters.date).catch(() => [])]);
  // The outdoor warm-up and rounded steps can change the actual duration.
  // Apply the hard duration window to the workout the athlete will receive.
  // A pool swim in the athlete's pool (context.poolLength, workout-model.js fitToPool).
  // An open-water swim only outdoors, where the athlete chose open water
  // (withOpenWater); a pool swim never gets one (audit pestrosti 2026-11-30, chyba 6).
  const candidates = workouts.filter(w => w.family !== "swim-open-water" || environment === "outdoor").map(w => renderForEnvironment(w, environment, { poolLength: context.poolLength }));
  const ranked = rankWorkoutCandidates(candidates, { ...filters, environment }, { ...context, recentFamilies: context.recentFamilies || families }, capabilities);
  const limit = clamp(n(filters.limit, 30), 1, 100);
  const selected = diversifyWorkoutCandidates(ranked, filters, limit);
  return { status: "ok", sport, environment, count: selected.length, total: ranked.length, catalogSize: workouts.length, filters, capabilities, sort: ["difficulty", "duration"].includes(filters.sort) ? filters.sort : "recommended", workouts: selected };
}

// "Generate a workout": the coach decides the energy system, duration and the
// right challenge for the day; the library picks the best match. `variant`
// walks through the top candidates for a different but equally fitting option.
export async function generateWorkout(db, { sport = "ride", environment = "indoor", date, coach = {}, availabilityMinutes = null, variant = 0, thresholds = {}, workoutId = null, resizeTo = null } = {}) {
  if (workoutId && resizeTo) return resizeGenerated(db, { sport, environment, date, coach, thresholds, workoutId, resizeTo });
  sport = sportOf(sport);
  const rec = coach.recommendation?.session || {};
  const wanted = rec.kind || "";
  let kind = wanted === "long_endurance" ? "endurance" : wanted === "vo2" ? "vo2max" : wanted === "openers" ? "endurance" : wanted === "race" ? (sport === "ride" ? "endurance" : "recovery") : wanted || "endurance";
  // Running has no sweet-spot band; the nearest is sub-threshold work.
  if (sport === "run" && kind === "sweet_spot") kind = "threshold";
  // The swim catalog has endurance, threshold (CSS), speed and sprints.
  if (sport === "swim") kind = { tempo: "threshold", sweet_spot: "threshold", anaerobic: "vo2max" }[kind] || kind;
  const minRide = wanted === "race" ? 20 : 30;
  const minutes = sport === "swim" ? clamp(n(availabilityMinutes, n(rec.durationMinutes, 40)), 15, 90) : sport === "run" ? clamp(n(availabilityMinutes, n(rec.durationMinutes, 60)), 20, MAX_MINUTES.run) : clamp(n(availabilityMinutes, n(rec.durationMinutes, 90)), minRide, MAX_MINUTES.ride);
  const context = { readiness: coach.readiness?.status || "green", hardBikeDaysRolling7d: coach.load?.hardBikeDaysRolling7d ?? 0, phase: coach.constraints?.phase === "auto" ? "" : coach.constraints?.phase, targetDifficulty: coach.recommendation?.progression?.targetDifficulty, poolLength: sport === "swim" ? thresholds?.poolLength : null, date };
  // The swim catalogue's minutes are at 2:00/100 m: a slower swimmer's 45 min holds fewer metres.
  const css = sport === "swim" && Number(thresholds?.swimCss) >= 60 && Number(thresholds?.swimCss) <= 240 ? Number(thresholds.swimCss) : null;
  const searchMinutes = css ? Math.round(minutes * 120 / css) : minutes;
  const familyFilter = sport === "ride" && wanted === "openers" ? "openers" : sport === "ride" && wanted === "race" ? "race-warmup" : null;
  // Pre-race openers (efforts over FTP) and race warm-ups only the day before or of a race, never as an easy
  // ride (prověrka tréninků 2026-12-18, bod 12).
  const fits = r => ({ ...r, workouts: r.workouts.filter(w => familyFilter ? true : !["openers", "race-warmup"].includes(w.family)) });
  let result = fits(await searchWorkoutLibrary(db, { sport, environment, system: kind, ...(familyFilter ? { family: familyFilter } : {}), durationMinutes: searchMinutes, durationTolerance: 15, limit: 12 }, context));
  if (!result.workouts.length) result = fits(await searchWorkoutLibrary(db, { sport, environment, system: kind, durationMinutes: searchMinutes, durationTolerance: 45, limit: 12 }, context));
  // A beginning swimmer's easy or recovery swim is first lengths, however long the slot: they take about
  // 20 min and are endurance in the catalogue (bod 12).
  if (sport === "swim" && coach.constraints?.novice && ["endurance", "recovery"].includes(kind)) {
    const first = await searchWorkoutLibrary(db, { sport, environment, system: "endurance", family: "swim-first", durationMinutes: 20, durationTolerance: 20, limit: 12 }, context);
    if (first.workouts.length) result = { ...result, workouts: [...first.workouts, ...result.workouts.filter(w => w.family !== "swim-first")] };
  }
  if (!result.workouts.length) return { status: "empty", message: L("Pro tento den jsem nenašel vhodný workout. Zkus jinou délku.", "I couldn't find a suitable workout for this day. Try a different duration."), system: kind, durationMinutes: minutes };
  // Prefer distinct families among the alternatives so "another option" is really different.
  const seen = new Set(), distinct = [];
  for (const w of result.workouts) if (!seen.has(w.family || w.id)) { seen.add(w.family || w.id); distinct.push(w); }
  // Pre-race openers on foot prefer an easy run with strides.
  if (sport === "run" && wanted === "openers") distinct.sort((a, b) => (b.family === "run-easy-strides") - (a.family === "run-easy-strides"));
  // A beginning runner starts with run/walk when the session is easy, a
  // beginning swimmer with first lengths and technique.
  if (sport === "run" && coach.constraints?.novice && ["endurance", "recovery"].includes(kind)) distinct.sort((a, b) => (b.family === "run-walk") - (a.family === "run-walk"));
  // First lengths before technique: a beginner's first swims are short (bod 12).
  const firstSwim = w => w.family === "swim-first" ? 2 : w.family === "swim-technique" ? 1 : 0;
  if (sport === "swim" && coach.constraints?.novice && ["endurance", "recovery"].includes(kind)) distinct.sort((a, b) => firstSwim(b) - firstSwim(a));
  const pool = distinct.slice(0, 5), pick = pool[Math.abs(Math.trunc(n(variant, 0))) % pool.length];
  const plannedToday = coach.constraints?.plannedToday;
  const planned = plannedToday?.system ? { name: plannedToday.name, minutes: plannedToday.minutes, system: plannedToday.system, intensityFactor: plannedToday.intensityFactor, structure: plannedToday.structure } : null;
  return {
    status: "ok", sport, environment, date, system: kind, durationMinutes: minutes,
    readiness: coach.readiness || null, progression: coach.recommendation?.progression || null, adaptations: coach.recommendation?.adaptations || [],
    workout: pick, alternatives: pool.filter(w => w.id !== pick.id).slice(0, 3), variantCount: pool.length,
    explanation: explainWorkout(pick, { coach, environment: pick.environment || environment, thresholds, planned, sport })
  };
}

// ---- Changing the length of a workout --------------------------------------
// The main set stays; the aerobic part around it grows or shrinks. Only when
// that is not enough are warm-up and cool-down trimmed, then repetitions
// removed and, last, the efforts shortened (see MIN_EFFORT).
const EASY_BELOW = { ride: 76, run: 89 };
// The shortest continuous effort, in minutes, that still trains its zone; in an
// easy ride or run the Z2 parts can shrink too. VO₂max and harder efforts keep
// their length (fewer of them instead), as do the parts of over-unders and surges.
const MIN_EFFORT = { ride: { tempo: 10, sweet_spot: 8, threshold: 5 }, run: { tempo: 8, threshold: 5 } };
export function resizeStructure(structure = [], target, { sport = "ride", system = "endurance" } = {}) {
  const run = sport === "run", s = JSON.parse(JSON.stringify(structure)), notes = [];
  // The main set's repeats when they changed: { from, to } (the name counts them).
  let mainRepeats = null;
  const easy = b => !b.steps && n(b.power, 0) < EASY_BELOW[run ? "run" : "ride"] && !b.free;
  const aerobic = run ? 82 : 65, wholeEasy = ["recovery", "endurance"].includes(system);
  const fillers = () => s.map((b, i) => i > 0 && i < s.length - 1 && easy(b) ? i : -1).filter(i => i >= 0);
  const round1 = x => Math.round(x * 10) / 10;
  // Run/walk changes length by its run/walk cycles: a beginner does not get continuous jogging.
  const cycle = run && wholeEasy ? s.find(b => b.steps && b.steps.some(x => n(x.power, 100) < 60)) : null;
  if (cycle) {
    const per = totalMinutes([{ ...cycle, repeats: 1 }]), before = n(cycle.repeats, 1);
    cycle.repeats = Math.max(1, before + Math.round((target - totalMinutes(s)) / per));
    if (cycle.repeats !== before) notes.push(L("úseků běhu s chůzí ", "run-walk repeats ") + before + " → " + cycle.repeats);
    return { structure: s, notes };
  }
  let delta = target - totalMinutes(s);
  if (delta > 0) {
    const f = fillers();
    if (f.length && (wholeEasy || delta < 30)) {
      const sum = f.reduce((x, i) => x + n(s[i].durationMinutes, 0), 0) || 1;
      f.forEach(i => { s[i].durationMinutes = round1(n(s[i].durationMinutes, 0) + delta * n(s[i].durationMinutes, 0) / sum); });
      notes.push(wholeEasy ? L("prodloužená aerobní část", "longer aerobic part") : L("delší aerobní část kolem hlavní série", "longer aerobic part around the main set"));
    } else {
      // Long sessions put the quality after a first aerobic block, like a real ride.
      const firstSet = s.findIndex((b, i) => i > 0 && !easy(b));
      const before = delta >= 30 && firstSet > 0 ? Math.round(delta / 2) : 0;
      if (before) s.splice(firstSet, 0, step(before, aerobic, null, run ? L("lehce", "easy") : L("aerobní blok", "aerobic block")));
      s.splice(s.length - 1, 0, step(round1(delta - before), aerobic, null, run ? L("volný klus", "easy jog") : L("aerobní dojezd", "aerobic finish")));
      notes.push(before ? L("aerobní blok před hlavní sérií a dojezd po ní", "aerobic block before the main set and a finish after it") : L("aerobní dojezd po hlavní sérii", "aerobic finish after the main set"));
    }
  } else if (delta < 0) {
    let cut = -delta;
    for (const i of fillers().sort((a, b) => n(s[b].durationMinutes, 0) - n(s[a].durationMinutes, 0))) {
      const take = Math.min(cut, n(s[i].durationMinutes, 0));
      s[i].durationMinutes = round1(n(s[i].durationMinutes, 0) - take); cut -= take;
      if (cut <= 0) break;
    }
    if (-delta - cut > 0) notes.push(L("kratší aerobní část", "shorter aerobic part"));
    for (let i = s.length - 1; i >= 0; i--) if (!s[i].steps && n(s[i].durationMinutes, 0) < (wholeEasy ? 1 : 3) && i > 0 && i < s.length - 1 && easy(s[i])) s.splice(i, 1);
    // Trim warm-up and cool-down down to a minimum, then the repetitions.
    for (const [i, min] of [[0, run ? 8 : 10], [s.length - 1, 5]]) {
      if (cut <= .5 || !s[i] || s[i].steps) continue;
      const take = Math.min(cut, Math.max(0, n(s[i].durationMinutes, 0) - min));
      if (take > 0) { s[i].durationMinutes = round1(n(s[i].durationMinutes, 0) - take); cut -= take; notes.push(i === 0 ? (run ? L("kratší rozklus", "shorter warm-up") : L("kratší rozjetí", "shorter warm-up")) : (run ? L("kratší výklus", "shorter cool-down") : L("kratší vyjetí", "shorter cool-down"))); }
    }
    // Fewer repetitions of the biggest set, never below one.
    let repsFrom = null, repsTo = null;
    const main = s.filter(b => b.steps && n(b.repeats, 1) > 1).reduce((a, b) => !a || totalMinutes([b]) > totalMinutes([a]) ? b : a, null), mainBefore = main?.repeats;
    while (cut > .5) {
      const blocks = s.filter(b => b.steps && n(b.repeats, 1) > 1);
      if (!blocks.length) break;
      const b = blocks.reduce((a, x) => n(x.repeats, 1) > n(a.repeats, 1) ? x : a);
      const per = totalMinutes([{ ...b, repeats: 1 }]);
      if (per > cut + per / 2 && n(b.repeats, 1) <= 2) break;
      repsFrom ??= b.repeats; b.repeats -= 1; repsTo = b.repeats; cut -= per;
    }
    if (main && main.repeats !== mainBefore) mainRepeats = { from: mainBefore, to: main.repeats };
    if (repsFrom != null) notes.push(L("méně opakování (", "fewer repeats (") + (mainRepeats ? mainRepeats.from + " → " + mainRepeats.to : repsFrom + " → " + repsTo) + ")");
    // One long block, or no repetition left to drop: the efforts themselves get
    // shorter at the same intensity, never below a sensible length for their zone;
    // last, the recoveries inside the sets, to half and at least 2 min.
    const shorten = (pick, note) => {
      if (cut <= .5) return;
      const parts = [];
      s.forEach((b, i) => {
        for (const x of b.steps || (i > 0 && i < s.length - 1 ? [b] : [])) {
          const d = n(x.durationMinutes, 0), min = x.free ? null : pick(x, d, Boolean(b.steps));
          if (min != null && d > min) parts.push({ x, d, min, times: n(b.repeats, 1) || 1 });
        }
      });
      const room = parts.reduce((a, w) => a + (w.d - w.min) * w.times, 0);
      if (!room) return;
      const share = Math.min(1, cut / room), roundPart = x => x >= 5 ? Math.round(x) : Math.round(x * 2) / 2;
      for (const w of parts) w.x.durationMinutes = Math.max(w.min, roundPart(w.d - (w.d - w.min) * share));
      const longest = parts.reduce((a, w) => w.d > a.d ? w : a);
      const num = x => L(String(round1(x)).replace(".", ","), String(round1(x)));
      if (longest.x.durationMinutes < longest.d) notes.push(note + num(longest.d) + " → " + num(longest.x.durationMinutes) + " min)");
      cut = totalMinutes(s) - target;
    };
    const mins = { ...MIN_EFFORT[sport], ...(wholeEasy ? { endurance: 5 } : {}) }, zones = zonesFor(sport);
    shorten(x => mins[zoneOf(n(x.power, 0), zones)] ?? null, L("kratší úseky (", "shorter efforts ("));
    shorten((x, d, inSet) => inSet && easy(x) ? Math.max(2, d / 2) : null, L("kratší pauzy (", "shorter recoveries ("));
    // Removing a repetition can overshoot: give the rest back as easy riding.
    if (cut < -.5) s.splice(s.length - 1, 0, step(round1(-cut), aerobic, null, run ? L("volný klus", "easy jog") : L("aerobní dojezd", "aerobic finish")));
  }
  return { structure: s, notes: [...new Set(notes)], mainRepeats };
}

// The same workout at another length. A library sibling (same family and
// main set) is used when it has the length already; otherwise the structure
// is resized and the workout gets the id "<id>~<minutes>". When even the
// shortest sensible main set does not fit, a shorter level of the same family
// from the library is resized instead.
//
// A longer hard session can take more work instead of only easy riding: on a
// green day the level of the same family with the most work whose difficulty
// stays within `maxDifficulty` (the coach's target for the day) and whose work
// stays under MAX_WORK. A yellow or red day (`easyOnly`) adds easy riding only.
// Anaerobic and sprint sessions never grow their work.
// Threshold stays within the 45 hard minutes ai-workout-pick.js allows on a green day.
const MAX_WORK = { ride: { tempo: 90, sweet_spot: 60, threshold: 45, vo2max: 25 }, run: { tempo: 50, threshold: 40, vo2max: 20 } };
export function resizeWorkout(base, minutes, { maxDifficulty = null, easyOnly = false, swimCss = null } = {}) {
  const sport = sportOf(base.sport), run = sport === "run";
  // A swim is sets in metres: another length is the same family's level
  // closest to it at the athlete's CSS, not a stretched set.
  if (sport === "swim") {
    const target = Math.round(clamp(n(minutes, n(base.duration_minutes, 40)), 15, 120));
    const lengths = new Map(), at = w => { if (!(Number(swimCss) > 0)) return n(w.duration_minutes, 0); if (!lengths.has(w)) { let m; try { m = swimMinutesAt(JSON.parse(w.structure_json || "[]"), swimCss); } catch { m = n(w.duration_minutes, 0); } lengths.set(w, m); } return lengths.get(w); };
    // Its own length (a first swim takes 14 min, under the 15 above): the same swim.
    if (Math.abs(at(base) - n(minutes, target)) < 1) return base;
    const off = w => Math.abs(at(w) - target);
    const best = (builtIn().swim || []).filter(w => w.family === base.family && (!Number.isFinite(Number(maxDifficulty)) || n(w.difficulty, 0) <= Number(maxDifficulty) || w.id === base.id)).sort((a, b) => off(a) - off(b))[0];
    return !best || best.id === base.id ? base : { ...best, resized_from: base.id, resize_notes: [L("stejný typ plavání v délce ", "the same kind of swim at ") + Math.round(at(best)) + L(" min z knihovny", " min from the library")] };
  }
  const target = Math.round(clamp(n(minutes, n(base.duration_minutes, 60)), run ? 20 : 30, MAX_MINUTES[sport]));
  if (Math.abs(target - n(base.duration_minutes, 0)) <= 1) return base;
  const fits = w => Math.abs(n(w.duration_minutes, 0) - target) <= 2;
  const library = builtIn()[sport] || [];
  // Durability needs >=120 min of Z2 before its late tempo; below that, swap to pure Z2.
  if (base.family === "z2-durability" && target < 120) {
    const z2 = library.find(w => w.family === "z2" && fits(w)) || resizeOwn(library.find(w => w.family === "z2" && w.duration_minutes === 60) || base, target);
    return { ...z2, resized_from: base.id, resize_notes: [L("kratší jízda: čistá Z2 bez tempa v závěru", "shorter ride: pure Z2 without the late tempo")] };
  }
  const longer = target > n(base.duration_minutes, 0), cap = MAX_WORK[sport][base.primary_system];
  if (longer && cap && base.family && !easyOnly && Number.isFinite(Number(maxDifficulty))) {
    const more = moreWork(base, target, { library, fits, cap, maxDifficulty: Number(maxDifficulty) });
    if (more) return more;
  }
  const kept = resizeLength(base, target, { library, fits });
  return longer && cap && easyOnly && n(kept.duration_minutes, 0) > n(base.duration_minutes, 0)
    ? { ...kept, resize_notes: [...(kept.resize_notes || []), run ? L("střední připravenost: navíc jen lehký běh, úseky zůstávají", "moderate readiness: the extra time is easy running only, the efforts stay") : L("střední připravenost: navíc jen lehká jízda, úseky zůstávají", "moderate readiness: the extra time is easy riding only, the efforts stay")] }
    : kept;
}

// The same family's level with the most work at the new length, within the
// difficulty and the work cap; null when none gives more work than the base.
function moreWork(base, target, { library, fits, cap, maxDifficulty }) {
  const prefix = id => String(id).replace(/-\d+$/, "");
  const levels = new Map();
  for (const w of library) {
    if (w.family !== base.family || prefix(w.id) === prefix(base.id) || n(w.work_minutes, 0) <= n(base.work_minutes, 0) || n(w.work_minutes, 0) > cap) continue;
    const at = fits(w) ? w : null, key = prefix(w.id);
    if (at) levels.set(key, at);
    else if (!levels.has(key) && n(w.duration_minutes, 0) < target) levels.set(key, null);
  }
  let best = null;
  for (const [key, at] of levels) {
    const w = at || library.filter(x => prefix(x.id) === key && n(x.duration_minutes, 0) < target).sort((a, b) => n(b.duration_minutes, 0) - n(a.duration_minutes, 0))[0];
    if (!w) continue;
    const r = at || resizeOwn(w, target);
    if (!fits(r) || n(r.difficulty, 10) > maxDifficulty) continue;
    if (!best || n(r.work_minutes, 0) > n(best.work_minutes, 0) || n(r.work_minutes, 0) === n(best.work_minutes, 0) && n(r.difficulty, 0) < n(best.difficulty, 0)) best = r;
  }
  if (!best) return null;
  const name = String(best.name).replace(/(?: · |, )\d+ min$/, "");
  return { ...best, resized_from: base.id, resize_notes: [L("delší hlavní série v rámci dnešní obtížnosti: ", "a longer main set within today's difficulty: ") + name + L(" místo ", " instead of ") + String(base.name).replace(/(?: · |, )\d+ min$/, "")] };
}

function resizeLength(base, target, { library, fits }) {
  const run = sportOf(base.sport) === "run";
  const prefix = String(base.id).replace(/-\d+$/, "");
  const sibling = library.find(w => w.family === base.family && w.id !== base.id && String(w.id).replace(/-\d+$/, "") === prefix && fits(w));
  if (sibling) return { ...sibling, resize_notes: [(["recovery", "endurance"].includes(base.primary_system) ? (run ? L("stejný typ běhu", "same type of run") : L("stejný typ jízdy", "same type of ride")) : L("stejná hlavní série", "same main set")) + L(" v délce ", " at ") + sibling.duration_minutes + L(" min z knihovny", " min from the library")] };
  const resized = resizeOwn(base, target);
  if (fits(resized) || !base.family || n(resized.duration_minutes, 0) < target) return resized;
  // The most work that fits, from the same family's other levels; when none
  // fits, the one closest to the length.
  const off = w => Math.abs(n(w.duration_minutes, 0) - target);
  let best = null, closest = resized;
  for (const w of library) {
    if (w.family !== base.family || w.id === base.id || n(w.work_minutes, 0) > n(base.work_minutes, 0)) continue;
    const r = fits(w) ? w : resizeOwn(w, target);
    if (fits(r) && (!best || n(r.work_minutes, 0) > n(best.work_minutes, 0) || n(r.work_minutes, 0) === n(best.work_minutes, 0) && off(r) < off(best))) best = r;
    if (off(r) < off(closest)) closest = r;
  }
  best ??= closest;
  if (best === resized) return resized;
  const name = String(best.name).replace(/(?: · |, )\d+ min$/, "");
  return { ...best, resized_from: base.id, resize_notes: [...(best.resize_notes || []), L("kratší varianta z knihovny: ", "shorter variant from the library: ") + name] };
}
function resizeOwn(base, target) {
  const sport = sportOf(base.sport);
  let structure = [];
  try { structure = JSON.parse(base.structure_json || "[]"); } catch {}
  const resized = resizeStructure(structure, target, { sport, system: base.primary_system });
  // "VO₂ 40/20 3×12" with one set fewer is "2×12" (coach eval W01).
  const r = resized.mainRepeats, name = String(base.name).replace(/(?: · |, )\d+ min$/, "");
  const counted = r ? name.replace(new RegExp("(^|[^\\d])" + r.from + "×"), "$1" + r.to + "×") : name;
  let tags = [];
  try { tags = JSON.parse(base.tags_json || "[]"); } catch {}
  const built = buildWorkout({
    id: base.id + "~" + target, sport, name: counted + ", " + target + " min",
    system: base.primary_system, secondarySystem: base.secondary_system, structure: resized.structure, family: base.family, level: base.level,
    sourceName: base.source_name, sourceKind: base.source_kind, sourceUrl: base.source_url, licenseNote: base.license_note, attribution: base.attribution, citation: base.citation,
    description: base.description, tags: tags.filter(t => !/^\d+min$/.test(t)).concat(target + "min"), cadence: base.cadence, indoorOnly: Boolean(n(base.indoor_only, 0))
  });
  return { ...built, verified: base.verified, resized_from: base.id, resize_notes: resized.notes };
}

// "Změnit délku": the proposal stays, only its length changes.
async function resizeGenerated(db, { sport, environment, date, coach, thresholds, workoutId, resizeTo }) {
  sport = sportOf(sport);
  const base = await getWorkout(db, String(workoutId).replace(/~\d+$/, ""));
  if (!base) return { status: "empty", message: L("Původní trénink jsem nenašel – vygeneruj nový.", "I couldn't find the original workout – generate a new one.") };
  const context = { readiness: coach.readiness?.status || "green", hardBikeDaysRolling7d: coach.load?.hardBikeDaysRolling7d ?? 0, targetDifficulty: coach.recommendation?.progression?.targetDifficulty };
  const capabilities = await getCapabilities(db, sport);
  // A longer hard session takes more work only on a green day, up to the day's target difficulty.
  const green = context.readiness === "green", level = n(context.targetDifficulty, n(capabilities?.[base.primary_system]?.level, null));
  const how = { easyOnly: !green, maxDifficulty: green ? level : null, swimCss: thresholds?.swimCss || null };
  let resized = resizeWorkout(base, resizeTo, how);
  // Outdoor rendering can lengthen the warm-up; correct once so the ridden length
  // matches, unless the correction lands further away.
  const poolLength = sport === "swim" ? thresholds?.poolLength : null;
  const ridden = w => renderForEnvironment(w, environmentOf(environment), { poolLength }).duration_minutes, drift = ridden(resized) - Math.round(resizeTo);
  // A swim's length at the athlete's CSS is not the catalogue's: no correction from it.
  if (Math.abs(drift) >= 2 && !(sport === "swim" && how.swimCss)) { const corrected = resizeWorkout(base, Math.round(resizeTo) - drift, how); if (Math.abs(ridden(corrected) - Math.round(resizeTo)) < Math.abs(drift)) resized = corrected; }
  const [ranked] = rankWorkoutCandidates([resized], { environment: environmentOf(environment) }, context, capabilities);
  const pick = renderForEnvironment({ ...resized, ...ranked, resize_notes: resized.resize_notes }, environmentOf(environment), { poolLength });
  const plannedToday = coach.constraints?.plannedToday;
  const planned = plannedToday?.system ? { name: plannedToday.name, minutes: plannedToday.minutes, system: plannedToday.system, intensityFactor: plannedToday.intensityFactor, structure: plannedToday.structure } : null;
  const explanation = explainWorkout(pick, { coach, environment: pick.environment, thresholds, planned, sport });
  if (resized.id !== base.id) explanation.why = [L("Délku jsem změnil z " + base.duration_minutes + " na " + pick.duration_minutes + " min – princip tréninku zůstává", "I changed the duration from " + base.duration_minutes + " to " + pick.duration_minutes + " min – the principle of the workout stays the same") + (resized.resize_notes?.length ? ": " + resized.resize_notes.join(", ") : "") + ".", ...explanation.why.filter(x => !/^(?:Délka|Duration) \d+ min:/.test(x))];
  return {
    status: "ok", sport, environment: pick.environment, date, system: pick.primary_system, durationMinutes: pick.duration_minutes, resizedFrom: base.id,
    readiness: coach.readiness || null, progression: coach.recommendation?.progression || null, adaptations: coach.recommendation?.adaptations || [],
    workout: pick, alternatives: [], variantCount: 1, explanation
  };
}

// Training › Levels (adaptive plans point 4, Petr 2026-12-09): the level of
// each workout type a sport really trains, today's change and the days since
// the type was last trained (the app says "Last: 5 weeks ago" past 3 weeks).
// An estimate from the workouts, not a test.
export const LEVEL_TYPES = { ride: ["endurance", "tempo", "sweet_spot", "threshold", "vo2max", "anaerobic"], run: ["endurance", "tempo", "threshold", "vo2max", "anaerobic"], swim: ["endurance", "threshold", "vo2max"] };
export function levelRows(sport, capabilities, changes, today) {
  const day = Date.parse(today + "T00:00:00Z");
  return LEVEL_TYPES[sport].map(system => {
    const c = capabilities?.[system] || {}, at = c.updated_at ? Date.parse(String(c.updated_at).slice(0, 10) + "T00:00:00Z") : NaN;
    const change = Math.round(changes.filter(x => x.sport === sport && x.system === system).reduce((sum, x) => sum + x.delta, 0) * 10) / 10;
    return { system, level: Math.round(n(c.level, 3) * 10) / 10, today: change || null, lastDays: Number.isFinite(at) ? Math.max(0, Math.round((day - at) / 864e5)) : null };
  });
}
export async function trainingLevels(db, today) {
  await ensureTrainingTables(db);
  const sports = Object.keys(LEVEL_TYPES);
  const [capabilities, feedback] = await Promise.all([
    Promise.all(sports.map(s => getCapabilities(db, s))),
    db.prepare("SELECT sport,workout_id,capability_before,capability_after FROM workout_feedback WHERE user_id=? AND (scheduled_date=? OR (scheduled_date IS NULL AND substr(created_at,1,10)=?)) LIMIT 20").bind(db.userId, today, today).all()
  ]);
  const changes = [];
  for (const f of feedback.results || []) {
    const w = await getWorkout(db, f.workout_id);
    if (w) changes.push({ sport: sportOf(f.sport), system: w.primary_system, delta: n(f.capability_after, 0) - n(f.capability_before, 0) });
  }
  return sports.map((sport, i) => ({ sport, types: levelRows(sport, capabilities[i], changes, today) }));
}

// The latest workout of `date` that raised its type's level, for the workout
// review's "a step harder" (week-revision.js levelStep): { sport, system,
// before, after, streak } with how many of the type's latest workouts in a
// row rose, or null.
export async function levelRise(db, date) {
  await ensureTrainingTables(db);
  const rows = (await db.prepare("SELECT sport,workout_id,COALESCE(scheduled_date,substr(created_at,1,10)) AS day,capability_before,capability_after FROM workout_feedback WHERE user_id=? ORDER BY day DESC,id DESC LIMIT 16").bind(db.userId).all()).results || [];
  const workouts = await Promise.all(rows.map(r => getWorkout(db, r.workout_id).catch(() => null)));
  // One entry per workout of a day and type, newest first, with its net change:
  // the automatic rating and the athlete's own are one workout.
  const sessions = [];
  rows.forEach((r, i) => {
    const system = workouts[i]?.primary_system; if (!system) return;
    const sport = sportOf(r.sport), s = sessions.find(x => x.day === r.day && x.sport === sport && x.system === system);
    if (s) s.before = n(r.capability_before, 0);
    else sessions.push({ day: r.day, sport, system, before: n(r.capability_before, 0), after: n(r.capability_after, 0) });
  });
  const rose = x => x.after > x.before, top = sessions.find(x => x.day === date && rose(x));
  if (!top) return null;
  const same = sessions.filter(x => x.sport === top.sport && x.system === top.system && x.day <= date);
  let streak = 0;
  while (streak < same.length && rose(same[streak])) streak++;
  return { sport: top.sport, system: top.system, before: top.before, after: top.after, streak };
}

export function calculateCapabilityUpdate(current,workout,feedback={}){
  const level=n(current?.level,3),difficulty=n(workout?.difficulty,level),completed=clamp(n(feedback.completedPercent,100)/100,0,1),rpe=n(feedback.rpe),survey=String(feedback.survey||"").toLowerCase();
  let delta=0;let success=false;
  if(survey==="auto_completed"){
    // A paired activity and its duration do not prove that the work intervals
    // were completed, but its measured intensity against the plan's does: a
    // ride or run done whole at (or above) the planned intensity moves the
    // level up a little, one clearly easier moves it down. Smaller steps than
    // the athlete's own rating, which may still follow.
    const ratio=n(feedback.intensityRatio);
    if(ratio!=null&&completed>=.9){
      if(ratio>=1.03)delta=.12;else if(ratio>=.97)delta=.06;else if(ratio<.9)delta=-.06;
      if(delta>0){success=true;delta*=clamp(.7+(difficulty-level)*.25,.5,1.35);}
    }
    // Cut short and clearly below the planned intensity: half the step of the
    // athlete's own rating (cycling coach 2026-11-28). A shorter session at
    // the planned intensity, or one without a measured intensity (a wrong
    // pairing), changes nothing.
    else if(ratio!=null&&ratio<.9)delta=completed>=.75?-.04:-.11;
  } else if(completed>=.9&&survey!=="failed"){
    success=true;
    if(rpe!=null&&rpe<=6.5)delta=.30;
    else if(rpe!=null&&rpe<=8.5)delta=.18;
    else delta=.08;
    delta*=clamp(.7+(difficulty-level)*.25,.5,1.35);
    // Done whole but at the limit: no step up. RPE 9 is the norm for VO2max
    // and anaerobic work, so there only 9.5 or more (cycling and running
    // coach 2026-11-28; Petr 2026-11-28: the load went up whatever he felt).
    const hardWork=["vo2max","anaerobic","sprint","neuromuscular"].includes(String(workout?.primary_system||"").toLowerCase());
    if(rpe!=null&&rpe>=(hardWork?9.5:9)){delta=0;success=false;}
  } else if(completed>=.75){delta=-.08}
  else delta=-.22;
  if(rpe!=null&&rpe>=9.5&&completed<.95)delta-=.08;
  const next=clamp(level+delta,1,10),attempts=n(current?.attempts,0)+(survey==="auto_completed"?0:1),successes=n(current?.successes,0)+(success?1:0),confidence=clamp(n(current?.confidence,.2)+(survey==="auto_completed"?0:.04),0,1);
  return {level:Math.round(next*100)/100,confidence:Math.round(confidence*100)/100,attempts,successes,delta:Math.round(delta*100)/100,success};
}

export async function recordWorkoutFeedback(db, { workoutId, scheduledDate = null, completedPercent = 100, rpe = null, survey = "completed", notes = null, intensityRatio = null }) {
  if (!Number.isFinite(Number(completedPercent)) || Number(completedPercent) < 0 || Number(completedPercent) > 150) throw new Error(L("Dokončení musí být 0–150 %.", "Completion must be 0–150 %."));
  if (rpe != null && (!Number.isFinite(Number(rpe)) || Number(rpe) < 1 || Number(rpe) > 10)) throw new Error(L("RPE musí být 1–10.", "RPE must be 1–10."));
  if (scheduledDate && !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) throw new Error(L("Neplatné datum tréninku.", "Invalid workout date."));
  await ensureTrainingTables(db);
  const w = await getWorkout(db, workoutId); if (!w) throw new Error(L("Workout nebyl nalezen.", "Workout not found."));
  const sport = sportOf(w.sport);
  if (scheduledDate && survey !== "auto_completed") {
    const previous = await db.prepare("SELECT id FROM workout_feedback WHERE user_id=? AND workout_id=? AND scheduled_date=? AND survey<>'auto_completed' LIMIT 1").bind(db.userId, workoutId, scheduledDate).first();
    if (previous) throw new Error(L("Tento workout už má uložené hodnocení.", "This workout already has a saved rating."));
  }
  const capabilities = await getCapabilities(db, sport), current = capabilities[w.primary_system];
  const next = calculateCapabilityUpdate(current, w, { completedPercent, rpe, survey, intensityRatio });
  await db.batch([
    db.prepare(`INSERT INTO training_capabilities(user_id,sport,system,level,confidence,attempts,successes,last_workout_id,last_rpe,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(user_id,sport,system) DO UPDATE SET level=excluded.level,confidence=excluded.confidence,attempts=excluded.attempts,successes=excluded.successes,last_workout_id=excluded.last_workout_id,last_rpe=excluded.last_rpe,updated_at=excluded.updated_at`)
      .bind(db.userId, sport, w.primary_system, next.level, next.confidence, next.attempts, next.successes, w.id, rpe, now()),
    db.prepare("INSERT INTO workout_feedback(user_id,sport,workout_id,family,scheduled_date,completed_percent,rpe,survey,notes,capability_before,capability_after) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
      .bind(db.userId, sport, w.id, w.family || null, scheduledDate, n(completedPercent, 100), rpe, survey, notes, n(current.level, 3), next.level),
    ...(scheduledDate ? [db.prepare("UPDATE workout_schedule_links SET status='completed' WHERE user_id=? AND workout_id=? AND scheduled_date=?").bind(db.userId, w.id, scheduledDate)] : [])
  ]);
  return { status: "ok", sport, system: w.primary_system, before: n(current.level, 3), after: next.level, delta: next.delta, confidence: next.confidence };
}

export async function getScheduledWorkouts(db, limit = 20) {
  await ensureTrainingTables(db);
  const rows = await db.prepare(`SELECT l.workout_id,l.sport,l.scheduled_date,l.environment,l.intervals_event_id,l.status,
    (SELECT f.id FROM workout_feedback f WHERE f.user_id=l.user_id AND f.workout_id=l.workout_id AND f.scheduled_date=l.scheduled_date AND f.survey<>'auto_completed' ORDER BY f.id DESC LIMIT 1) AS feedback_id,
    (SELECT f.rpe FROM workout_feedback f WHERE f.user_id=l.user_id AND f.workout_id=l.workout_id AND f.scheduled_date=l.scheduled_date AND f.survey<>'auto_completed' ORDER BY f.id DESC LIMIT 1) AS feedback_rpe,
    (SELECT f.completed_percent FROM workout_feedback f WHERE f.user_id=l.user_id AND f.workout_id=l.workout_id AND f.scheduled_date=l.scheduled_date ORDER BY f.id DESC LIMIT 1) AS completed_percent
    FROM workout_schedule_links l WHERE l.user_id=? ORDER BY l.scheduled_date DESC LIMIT ?`).bind(db.userId, clamp(n(limit, 20), 1, 50)).all();
  const out = [];
  for (const row of rows.results || []) {
    const w = await getWorkout(db, row.workout_id);
    out.push({ ...row, name: w?.name || row.workout_id, primary_system: w?.primary_system || null, duration_minutes: w?.duration_minutes || null });
  }
  return out;
}

// Scheduled but not yet reviewed workouts on or before `date`, for matching
// against completed activities.
export async function pendingScheduledWorkouts(db, date) {
  await ensureTrainingTables(db);
  const rows = await db.prepare("SELECT id,workout_id,scheduled_date,intervals_event_id FROM workout_schedule_links WHERE user_id=? AND status='scheduled' AND scheduled_date<=? ORDER BY scheduled_date DESC LIMIT 20").bind(db.userId, date).all();
  const out = [];
  for (const row of rows.results || []) { const w = await getWorkout(db, row.workout_id); if (w) out.push({ ...row, name: w.name, duration_minutes: w.duration_minutes }); }
  return out;
}
// One scheduled workout with its library name and length.
export async function scheduledLink(db, workoutId, date) {
  await ensureTrainingTables(db);
  const row = await db.prepare("SELECT id,workout_id,scheduled_date,intervals_event_id FROM workout_schedule_links WHERE user_id=? AND workout_id=? AND scheduled_date=? LIMIT 1").bind(db.userId, String(workoutId || ""), String(date || "")).first();
  const w = row ? await getWorkout(db, row.workout_id) : null;
  return row && w ? { ...row, name: w.name, duration_minutes: w.duration_minutes } : null;
}
export async function markScheduleCompleted(db, id) {
  await db.prepare("UPDATE workout_schedule_links SET status='completed' WHERE user_id=? AND id=?").bind(db.userId, id).run();
}
export async function hasFeedback(db, workoutId, date) {
  return Boolean(await db.prepare("SELECT id FROM workout_feedback WHERE user_id=? AND workout_id=? AND scheduled_date=? LIMIT 1").bind(db.userId, workoutId, date).first());
}

// The planned workout as every calendar gets it (Intervals.icu; Wahoo and the
// app read the same event): the step text with each step's kind, one line
// about this session on top and carbs per hour. It has no time of day (midnight,
// as the gym's) unless one is given: the athlete sets one in the app if they want.
export function buildIntervalsEvent(workout, date, environment = "indoor", { thresholds = null, startTime = null, experience = null } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw new Error(L("Neplatné datum.", "Invalid date."));
  const rendered = renderForEnvironment(workout, environment, { poolLength: thresholds?.poolLength });
  const externalId = "pfd-library:" + workout.id + ":" + date + (rendered.environment === "outdoor" ? ":outdoor" : "");
  // Intervals shows event tags as #hashtags after the name, so it gets only
  // where (indoor/outdoor) and the training type. The type is what the coaches
  // read back to tell a hard planned session from an easy one; library tags
  // (source, family, length, placement) stay internal in tags_json.
  const tags = [rendered.environment, workout.primary_system].filter(Boolean);
  // The athlete's own workout and the AI's workout for the day keep their own
  // words; a library workout's generic text stays in the app.
  const own = /^(own|ai)-/.test(String(workout.id || "")) && workout.description ? String(workout.description).trim() + "\n" : "";
  const sport = sportOf(workout.sport), carbs = carbsPerHour(rendered.duration_minutes, workout.primary_system, sport, experience);
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(startTime || "")) ? startTime : "00:00";
  return {
    external_id: externalId, category: "WORKOUT", start_date_local: date + "T" + time + ":00", type: rendered.intervals_type, name: rendered.name,
    description: own + focusLine(rendered, { thresholds }) + "\n\n" + rendered.intervals_description,
    load_target: Math.round(n(workout.target_load, 0)), tags: [...new Set(tags)],
    ...(carbs ? { carbs_per_hour: carbs } : {})
  };
}

// startTime: "HH:MM" chosen in the week plan, or none for the day without a time.
export async function scheduleWorkoutInIntervals(env, db, { workoutId, date, confirm = false, environment = "indoor", startTime = null }) {
  if (confirm !== true) throw new Error(L("Uložení tréninku vyžaduje potvrzení.", "Saving the workout requires confirmation."));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) || new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date) throw new Error(L("Neplatné datum.", "Invalid date."));
  const workout = await getWorkout(db, workoutId); if (!workout) throw new Error(L("Workout nebyl nalezen.", "Workout not found."));
  assertTrainingAllowed(await getAthleteState(db));
  // Confirmation saves the athlete's choice, including replacements and chat
  // proposals. Availability limits belong to generation, never to this write.
  await ensureTrainingTables(db);
  await ensureLocalWorkouts(db);
  // The carbs of the calendar event follow the athlete's level, as the app's card does.
  const experience = await capabilitiesWithLevel(db, sportOf(workout.sport) === "run" ? "run" : sportOf(workout.sport) === "swim" ? "swim" : "ride").then(c => c.level, () => null);
  let event = buildIntervalsEvent(workout, date, environmentOf(environment), { startTime, experience });
  const existing = await db.prepare("SELECT intervals_event_id,status FROM workout_schedule_links WHERE user_id=? AND intervals_external_id=?").bind(db.userId, event.external_id).first();
  if (existing) {
    // A race leg saved before the race mark existed gets it now (the watch's race card).
    if (workout.family === "race" && existing.intervals_event_id) {
      const item = await readPlanned(db, existing.intervals_event_id);
      if (item && item.event.race !== true) await setPlannedFields(db, item, { race: true });
    }
    // Saved before (a retry, or added from the library): the time picked now still applies.
    if (startTime && existing.intervals_event_id) {
      const row = await db.prepare("SELECT start_time FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(db.userId, 'planned:' + existing.intervals_event_id).first();
      if (String(row?.start_time || '').slice(0, 16) !== date + 'T' + startTime) { const { movePlannedEvent } = await import('./planned-events.js'); await movePlannedEvent({ ...env, DB: db }, { eventId: existing.intervals_event_id, date, time: startTime }); }
    }
    return { sync: await syncLocalWorkout({...env,DB:db},existing.intervals_event_id), status: "already_scheduled", workout: { id: workout.id, name: workout.name }, date, externalId: event.external_id, intervalsEventId: existing.intervals_event_id || null, ...(existing.intervals_event_id ? { eventId: 'planned:' + existing.intervals_event_id } : {}) };
  }
  let rendered;
  ({ event, rendered } = plannedWorkoutEvent(workout, { date, environment, startTime, experience, thresholds: await athleteThresholds(env).catch(() => null) }));
  const local=await storeLocalEvent(db,event);
  await scheduleLink(db,{workout,date,environment:rendered.environment,key:event.external_id,eventId:local.id}).run();
  const sync=await syncLocalWorkout({...env,DB:db},local.id);
  return {status:'ok',workout:{id:workout.id,name:workout.name},date,environment:rendered.environment,externalId:event.external_id,intervalsEventId:sync.eventId||null,eventId:'planned:'+local.id,sync};
}

// A new calendar event of a library workout, with the athlete's watts in the description.
export function plannedWorkoutEvent(workout, { date, environment, startTime = null, thresholds = null, experience = null }) {
  const event = buildIntervalsEvent(workout, date, environmentOf(environment), { thresholds, startTime, experience });
  const rendered=renderForEnvironment(workout,environmentOf(environment),{poolLength:thresholds?.poolLength});
  // A swim lasts as long at the athlete's CSS as its detail shows (the catalogue's minutes are at 2:00/100 m).
  let minutes=rendered.duration_minutes;
  if(sportOf(workout.sport)==='swim'&&Number(thresholds?.swimCss)>0){try{minutes=swimMinutesAt(JSON.parse(rendered.structure_json||'[]'),thresholds.swimCss)||minutes;}catch{}}
  event.moving_time=Math.round(minutes*60);event.icu_training_load=event.load_target;
  // A plan's race leg: the watch shows the race day as one card (stays in the app, local-workouts.js).
  if(workout.family==='race')event.race=true;
  return { event, rendered };
}

// Which library workout a calendar event is.
export const scheduleLink = (db, { workout, date, environment, key, eventId }) => db.prepare(`INSERT INTO workout_schedule_links(user_id,sport,workout_id,family,scheduled_date,environment,intervals_external_id,intervals_event_id,status) VALUES(?,?,?,?,?,?,?,?,?)
    ON CONFLICT(user_id,intervals_external_id) DO NOTHING`)
  .bind(db.userId,sportOf(workout.sport),workout.id,workout.family||null,date,environment,key,eventId,'scheduled');
