// Apple Health (HealthKit) from the native iPhone app. Apple Health has no web
// API: the app reads HealthKit on the phone, sums it up (steps and energy per
// hour, one value a day for resting heart rate, HRV, breathing, VO2max,
// oxygen and wrist temperature in sleep, minutes in heart-rate zones per day,
// nights with stages, workouts) and sends it to POST /app/api/health/apple.
//
// The rows are stored in health_datapoints as source_family 'apple-health'
// with the same data types and the same payload shape as Google Health, so the
// recovery model, sleep, strain, activities and the profile suggestions read
// them without knowing the source (WEARABLE_FAMILIES).
//
// The same data often reaches Aurin twice: Google Health on an iPhone
// imports Apple Health. Where Apple Health sent a data type for a day, the
// Google Health rows of that type and day become record_role 'duplicate'
// (marked matched_activity_id 'apple-health', which keeps them out of the
// activity matching). Workouts go by their time instead (resolveWorkoutCopies).
import { KEEP_TYPE_SQL } from "./activity-type.js";
import { healthPointJson } from "./health-point-json.js";
import { saveAppleFood } from "./apple-food.js";
import { resolveSources, MANAGED_TYPES } from "./source-priority.js";
import { rebuildHourSummary, SUMMARY_TYPES } from "./hour-summary.js";
import { fromGoogleApp } from "./activity-origin.js";
import { overlapShare, sessionGap } from "./activity-match.js";
import { localDate, localToday } from "./user-time.js";

export const SOURCE = "apple-health";

// A workout Aurin itself recorded and saved to Apple Health: its active time
// (HKWorkout.duration) leaves out the pauses for real, so a long pause or a
// workout finished and resumed is never read as Google's short-active mistake
// (617 C3: 6 min worked showed as 1 h 02 with the pause).
export const ownActiveTime = payload => payload?.source === SOURCE && /^aurin\b/i.test(String(payload?.sourceName || ""));
export const WEARABLE_FAMILIES = "('google-wearables','apple-health')";
const STATUS = "apple_health";
const REPLACED = "apple-health";
// An Apple Health copy of a Google Health workout (resolveWorkoutCopies).
const GOOGLE_KEPT = "google-wearables";
const MAX_RECORDS = 5000;
// One request: at most this many bytes (Content-Length), records, heart-rate
// points per workout and stages per night. Days and instants have to lie
// within the last 400 days (what the app reads back) up to tomorrow.
export const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_HEART_RATE_POINTS = 720;
const MAX_SLEEP_STAGES = 400;
// More rows than this a window would delete, and more than half of what it
// holds, are kept: a sync that read only part of Apple Health (saveAppleHealth).
const MAX_WINDOW_DELETES = 5;
const PAST_MS = 400 * 86400000, FUTURE_MS = 86400000;

const DAILY = {
  "daily-resting-heart-rate": ["dailyRestingHeartRate", "beatsPerMinute", "bpm", 25, 140],
  "daily-heart-rate-variability": ["dailyHeartRateVariability", "averageHeartRateVariabilityMilliseconds", "ms", 1, 400],
  "daily-respiratory-rate": ["dailyRespiratoryRate", "breathsPerMinute", "breaths/min", 4, 60],
  "daily-vo2-max": ["dailyVo2Max", "vo2Max", "ml/kg/min", 10, 95],
  "daily-oxygen-saturation": ["dailyOxygenSaturation", "percentage", "%", 50, 100],
  "daily-walking-heart-rate": ["dailyWalkingHeartRate", "beatsPerMinute", "bpm", 40, 200],
  "daily-heart-rate-recovery": ["dailyHeartRateRecovery", "beatsPerMinute", "bpm", 1, 120],
  // Apple Watch's wrist temperature in sleep, one value a night on the day of waking up.
  "daily-wrist-temperature": ["dailyWristTemperature", "temperatureCelsius", "°C", 30, 42],
  // Hours of the day Apple Watch measured heart rate in, i.e. was worn (source-priority.js).
  "daily-wear-hours": ["dailyWearHours", "hours", "h", 0, 24]
};
// One value a day for Deník (journal-store.js autoDays); the night's noise
// on the day of waking up, the time-zone change in hours (+ east, − west).
export const SEXUAL_ACTIVITY = "daily-sexual-activity";
export const JOURNAL = {
  "daily-mindful-minutes": ["dailyMindfulMinutes", "minutes", "min", 0, 1440],
  "daily-daylight-minutes": ["dailyDaylightMinutes", "minutes", "min", 0, 1440],
  "daily-morning-daylight-minutes": ["dailyMorningDaylightMinutes", "minutes", "min", 0, 1440],
  "daily-night-noise": ["dailyNightNoise", "decibels", "dBA", 0, 140],
  "daily-symptom-headache": ["dailySymptom", "count", "count", 0, 100],
  "daily-symptom-runny-nose": ["dailySymptom", "count", "count", 0, 100],
  "daily-symptom-body-ache": ["dailySymptom", "count", "count", 0, 100],
  "daily-symptom-stomach": ["dailySymptom", "count", "count", 0, 100],
  "daily-sexual-activity": ["dailySexualActivity", "count", "count", 0, 100],
  "daily-yoga-minutes": ["dailyYogaMinutes", "minutes", "min", 0, 1440],
  "daily-stretching-minutes": ["dailyStretchingMinutes", "minutes", "min", 0, 1440],
  "daily-time-zone-change": ["dailyTimeZoneChange", "hours", "h", -26, 26]
};
const INTERVAL = {
  steps: ["steps", "count", "count", 0, 100000],
  "active-energy-burned": ["activeEnergyBurned", "kcal", "kcal", 0, 20000],
  distance: ["distance", "meters", "m", 0, 500000]
};
const SAMPLE = {
  weight: ["weight", "weightGrams", "kg", 20, 400],
  "body-fat": ["bodyFat", "percentage", "%", 2, 75],
  "lean-body-mass": ["leanBodyMass", "massKilograms", "kg", 10, 200]
};
const ZONES = ["LIGHT", "MODERATE", "VIGOROUS", "PEAK"];
const STAGES = { DEEP: "DEEP", REM: "REM", LIGHT: "LIGHT", CORE: "LIGHT", ASLEEP: "LIGHT", AWAKE: "AWAKE" };
// HKWorkoutActivityType names the app sends, as Google's exerciseType.
const EXERCISE = {
  running: "RUNNING", cycling: "BIKING", indoorRunning: "TREADMILL_RUNNING", indoorCycling: "INDOOR_BIKING", walking: "WALKING", hiking: "HIKING", swimming: "SWIMMING",
  traditionalStrengthTraining: "WEIGHTLIFTING", functionalStrengthTraining: "STRENGTH_TRAINING",
  highIntensityIntervalTraining: "HIIT", yoga: "YOGA", rowing: "ROWING", elliptical: "ELLIPTICAL",
  crossTraining: "CROSS_TRAINING", coreTraining: "CORE_TRAINING", pilates: "PILATES", soccer: "SOCCER",
  tennis: "TENNIS", crossCountrySkiing: "CROSS_COUNTRY_SKIING", downhillSkiing: "SKIING",
  stairClimbing: "STAIR_CLIMBING", mixedCardio: "AEROBIC_WORKOUT", other: "EXERCISE",
  openWaterSwimming: "OPEN_WATER_SWIMMING", badminton: "BADMINTON", squash: "SQUASH", tableTennis: "TABLE_TENNIS",
  pickleball: "PICKLEBALL", golf: "GOLF", hockey: "HOCKEY", rugby: "RUGBY", climbing: "ROCK_CLIMBING",
  skatingSports: "ICE_SKATING", snowboarding: "SNOWBOARDING", surfingSports: "SURFING", sailing: "SAILING",
  stairs: "STAIR_CLIMBING"
};

const num = (v, lo, hi) => { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const inRange = (t, now) => Number.isFinite(t) && t >= now - PAST_MS && t <= now + FUTURE_MS;
// A calendar day that exists (2026-02-30 does not) and touches the range.
const day = (v, now) => { const s = String(v || ""); if (!DAY.test(s)) return null; const t = Date.parse(s + "T00:00:00Z"); return Number.isFinite(t) && t + 86400000 > now - PAST_MS && t <= now + FUTURE_MS && new Date(t).toISOString().slice(0, 10) === s ? s : null; };
// An instant with its zone, normalised to UTC like Google's timestamps, within the range.
const instant = (v, now) => { const s = String(v || ""); if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(s)) return null; const t = Date.parse(s); return inRange(t, now) ? new Date(t).toISOString().replace(".000Z", "Z") : null; };
const cleanId = v => { const s = String(v ?? "").trim(); return s && s.length <= 120 && /^[A-Za-z0-9:._+-]+$/.test(s) ? s : null; };
const dateParts = d => ({ year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)), day: Number(d.slice(8, 10)) });
const span = (start, end, maxHours) => start && end && Date.parse(end) > Date.parse(start) && Date.parse(end) - Date.parse(start) <= maxHours * 3600000;

// One record from the app as a health_datapoints row, or null when invalid.
export function appleRow(r, now = Date.now()) {
  if (!r || typeof r !== "object") return null;
  const type = String(r.type || ""), id = cleanId(r.id);
  if (!id) return null;
  const row = { data_type: type, external_id: "apple:" + id, sample_time: null, start_time: null, end_time: null, value_numeric: null, value_unit: null, payload: null };
  if (DAILY[type] || JOURNAL[type]) {
    const [key, field, unit, lo, hi] = DAILY[type] || JOURNAL[type], value = num(r.value, lo, hi), date = day(r.date, now);
    if (value == null || !date) return null;
    const body = { date: dateParts(date), [field]: value };
    if (type === "daily-heart-rate-variability" && ["rmssd", "sdnn"].includes(r.metric)) body.metric = r.metric;
    return { ...row, sample_time: date, value_numeric: value, value_unit: unit, payload: { [key]: body, source: SOURCE } };
  }
  if (INTERVAL[type]) {
    const [key, field, unit, lo, hi] = INTERVAL[type], value = num(r.value, lo, hi), start = instant(r.start, now), end = instant(r.end, now);
    if (value == null || !span(start, end, 25)) return null;
    return { ...row, start_time: start, end_time: end, value_numeric: value, value_unit: unit, payload: { [key]: { interval: { startTime: start, endTime: end }, [field]: value }, source: SOURCE } };
  }
  if (SAMPLE[type]) {
    const [key, field, unit, lo, hi] = SAMPLE[type], value = num(r.value, lo, hi), time = instant(r.time, now);
    if (value == null || !time) return null;
    return { ...row, sample_time: time, value_numeric: value, value_unit: unit, payload: { [key]: { sampleTime: { physicalTime: time }, [field]: type === "weight" ? Math.round(value * 1000) : value }, source: SOURCE } };
  }
  if (type === "time-in-heart-rate-zone") {
    // Minutes in one zone on one day, stored as an interval of that length
    // from the start of the day (what google-dashboard.js sums per day).
    const zone = String(r.zone || "").toUpperCase(), minutes = num(r.minutes, 0, 1440), start = instant(r.start, now);
    if (!ZONES.includes(zone) || !minutes || !start) return null;
    const end = new Date(Date.parse(start) + minutes * 60000).toISOString().replace(".000Z", "Z");
    return { ...row, start_time: start, end_time: end, value_numeric: minutes, value_unit: "min", payload: { timeInHeartRateZone: { interval: { startTime: start, endTime: end }, heartRateZoneType: zone, durationMinutes: minutes }, source: SOURCE } };
  }
  if (type === "sleep") {
    const start = instant(r.start, now), end = instant(r.end, now);
    if (!span(start, end, 24)) return null;
    const stages = (Array.isArray(r.stages) ? r.stages : []).slice(0, MAX_SLEEP_STAGES).map(s => ({ type: STAGES[String(s?.type || "").toUpperCase()], startTime: instant(s?.start, now), endTime: instant(s?.end, now) }))
      .filter(s => s.type && span(s.startTime, s.endTime, 24));
    const awake = stages.filter(s => s.type === "AWAKE").reduce((m, s) => m + (Date.parse(s.endTime) - Date.parse(s.startTime)) / 60000, 0);
    let summary = { minutesAwake: Math.round(awake) };
    // The app sends the night from getting into bed to getting up when Apple
    // Health has "in bed" samples (inBed): the time before the first sleep is
    // falling asleep, the time after the last one lying awake in the morning,
    // and the awake stages between them wake after sleep onset, as Google's
    // summary has them (sleep-sessions.js latencyMin, wasoMin).
    const asleep = stages.filter(s => s.type !== "AWAKE");
    if (r.inBed === true && asleep.length) {
      const first = Math.min(...asleep.map(s => Date.parse(s.startTime))), last = Math.max(...asleep.map(s => Date.parse(s.endTime)));
      const latency = Math.max(0, (first - Date.parse(start)) / 60000), after = Math.max(0, (Date.parse(end) - last) / 60000);
      const inside = stages.filter(s => s.type === "AWAKE").reduce((m, s) => m + Math.max(0, Math.min(last, Date.parse(s.endTime)) - Math.max(first, Date.parse(s.startTime))) / 60000, 0);
      summary = { minutesAwake: Math.round(latency + inside + after), minutesToFallAsleep: Math.round(latency), minutesAfterWakeUp: Math.round(after) };
    }
    const sleep = { interval: { startTime: start, endTime: end }, stages, type: stages.some(s => s.type === "DEEP" || s.type === "REM") ? "STAGES" : "CLASSIC", metadata: { nap: r.nap === true }, summary };
    return { ...row, start_time: start, end_time: end, payload: { sleep, source: SOURCE } };
  }
  if (type === "exercise") {
    const start = instant(r.start, now), end = instant(r.end, now);
    if (!span(start, end, 48)) return null;
    // Any other HealthKit name as Google writes it (americanFootball → AMERICAN_FOOTBALL).
    const activity = String(r.activity || "");
    const exerciseType = EXERCISE[activity] || (/^[a-z][A-Za-z]{1,40}$/.test(activity) ? activity.replace(/[A-Z]/g, c => "_" + c).toUpperCase() : "EXERCISE");
    const metrics = {};
    const put = (key, v, lo, hi, round = true) => { const n = num(v, lo, hi); if (n != null) metrics[key] = round ? Math.round(n) : n; };
    put("caloriesKcal", r.kcal, 0, 20000);
    put("distanceMeters", r.distanceMeters, 0, 1000000);
    put("averageHeartRateBeatsPerMinute", r.avgHr, 25, 250);
    put("maxHeartRateBeatsPerMinute", r.maxHr, 25, 250);
    put("elevationGainMeters", r.elevationGain, 0, 20000);
    put("averagePowerWatts", r.avgPower, 0, 3000);
    put("averageCadence", r.avgCadence, 0, 300);
    put("steps", r.steps, 0, 200000);
    const active = num(r.activeSeconds, 0, 48 * 3600);
    const exercise = { interval: { startTime: start, endTime: end }, exerciseType, displayName: String(r.name || "").slice(0, 80) || undefined, metricsSummary: metrics, exerciseMetadata: { hasGps: r.route === true } };
    if (active) exercise.activeDuration = Math.round(active) + "s";
    // Heart rate over the workout for the detail's chart: [seconds from the start, bpm].
    const heartRate = (Array.isArray(r.heartRate) ? r.heartRate : []).slice(0, MAX_HEART_RATE_POINTS)
      .map(p => Array.isArray(p) ? [num(p[0], 0, 48 * 3600), num(p[1], 25, 250)] : [null, null]).filter(p => p[0] != null && p[1] != null).map(p => [Math.round(p[0]), Math.round(p[1])]);
    const payload = { exercise, source: SOURCE, sourceName: String(r.sourceName || "").slice(0, 60) || undefined };
    if (heartRate.length) payload.samples = { heartRate };
    return { ...row, start_time: start, end_time: end, value_numeric: metrics.caloriesKcal ?? null, value_unit: metrics.caloriesKcal != null ? "kcal" : null, payload };
  }
  return null;
}

const upsert = (db, userId, row) => db.prepare(
  `INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, sample_time, start_time, end_time, value_numeric, value_unit, payload_json, record_role)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'primary')
   ON CONFLICT (user_id, source_family, data_type, external_id) DO UPDATE SET
     sample_time = excluded.sample_time, start_time = excluded.start_time, end_time = excluded.end_time,
     value_numeric = excluded.value_numeric, value_unit = excluded.value_unit, ${KEEP_TYPE_SQL}, updated_at = CURRENT_TIMESTAMP
   WHERE health_datapoints.sample_time IS NOT excluded.sample_time
     OR health_datapoints.start_time IS NOT excluded.start_time
     OR health_datapoints.end_time IS NOT excluded.end_time
     OR health_datapoints.value_numeric IS NOT excluded.value_numeric
     OR health_datapoints.value_unit IS NOT excluded.value_unit
     OR health_datapoints.payload_json IS NOT excluded.payload_json`
).bind(userId, SOURCE, row.data_type, row.external_id, row.sample_time, row.start_time, row.end_time, row.value_numeric, row.value_unit, healthPointJson(row.payload));

// The day a row counts for, the same expression for both sources.
const DAY_OF = "substr(COALESCE(sample_time,end_time,start_time),1,10)";

// Google Health rows of the types and days Apple Health has become duplicates.
export async function replaceGoogleWithApple(db, userId, types, since) {
  let changed = 0;
  for (const type of types) {
    if (type === "exercise") { changed += await resolveWorkoutCopies(db, userId, since); continue; }
    // Apple Health never sent this type (heart-rate samples): nothing to replace.
    // The update below reads every Google row of the type (930,000 heart-rate
    // rows on a Fitbit account, on each page the nightly sync saves).
    if (!(await db.prepare(`SELECT 1 AS found FROM health_datapoints WHERE user_id = ? AND source_family = '${SOURCE}' AND data_type = ? LIMIT 1`).bind(userId, type).first())) continue;
    // Weighings and body fat come from Google's other sources (scales, apps).
    const family = SAMPLE[type] ? "'google-sources','all-sources'" : "'google-wearables'";
    const result = await db.prepare(
      `UPDATE health_datapoints SET record_role = 'duplicate', matched_activity_id = '${REPLACED}', match_confidence = 0, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND source_family IN (${family}) AND data_type = ?
         AND COALESCE(sample_time,end_time,start_time) >= ?
         AND NOT (COALESCE(record_role,'') = 'duplicate' AND COALESCE(matched_activity_id,'') = '${REPLACED}')
         AND ${DAY_OF} IN (SELECT DISTINCT ${DAY_OF} FROM health_datapoints WHERE user_id = ? AND source_family = '${SOURCE}' AND data_type = ? AND COALESCE(sample_time,end_time,start_time) >= ?)`
    ).bind(userId, type, since, userId, type, since).run();
    changed += Number(result?.meta?.changes || 0);
  }
  return changed;
}

// One workout in both: Google Health's iPhone app copies the Fitbit's workouts
// into Apple Health, and Google Health on an iPhone imports the Apple Watch's.
// A Fitbit workout counts as Google Health has it, since that record follows
// a change made in Google Health (a run that was a walk) and the Apple copy
// stays as first written; any other workout counts as Apple Health has it.
// The two are matched by their time, so another workout that day stays.
// Only the marks set here are changed back; a workout deleted in Aurin keeps
// its copy hidden too.
const parseJson = json => { try { return JSON.parse(json || "{}") || {}; } catch { return {}; } };
export async function resolveWorkoutCopies(db, userId, since) {
  const from = new Date(Date.parse(String(since).slice(0, 10) + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  const rows = (await db.prepare(
    `SELECT id, source_family, data_type, start_time, end_time, payload_json, record_role, matched_activity_id FROM health_datapoints
     WHERE user_id = ? AND data_type = 'exercise' AND source_family IN ('google-wearables', '${SOURCE}') AND start_time IS NOT NULL AND start_time >= ?`
  ).bind(userId, from).all()).results || [];
  const google = rows.filter(r => r.source_family === "google-wearables");
  const apple = rows.filter(r => r.source_family === SOURCE).map(r => ({ row: r, copy: fromGoogleApp(parseJson(r.payload_json).sourceName) }));
  const same = (a, b) => overlapShare(a, b) >= 0.6 || sessionGap(a, b) != null;
  const free = r => !r.record_role || r.record_role === "primary";
  const updates = [];
  const set = (row, role, matched) => updates.push(db.prepare(
    "UPDATE health_datapoints SET record_role = ?, matched_activity_id = ?, match_confidence = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?"
  ).bind(role, matched, matched ? 0 : null, row.id, userId));
  for (const g of google) {
    const marked = g.record_role === "duplicate" && g.matched_activity_id === REPLACED;
    const hide = apple.some(({ row, copy }) => (!copy || row.matched_activity_id === "deleted") && same(row, g));
    if (hide && !marked && g.matched_activity_id !== "deleted") set(g, "duplicate", REPLACED);
    else if (!hide && marked) set(g, "primary", null);
  }
  for (const { row, copy } of apple) {
    const marked = row.record_role === "duplicate" && row.matched_activity_id === GOOGLE_KEPT;
    const hide = copy && row.matched_activity_id !== "deleted" && google.some(g => same(row, g));
    if (hide && !marked && free(row)) set(row, "duplicate", GOOGLE_KEPT);
    else if (!hide && marked) set(row, "primary", null);
  }
  for (let i = 0; i < updates.length; i += 50) await db.batch(updates.slice(i, i + 50));
  return updates.length;
}

// After a Google Health sync: which copy of the new rows counts. Measurements
// several devices take follow source-priority.js; the rest (workouts, weight)
// keep Apple Health's on the days it has them.
const appleUsers = new WeakMap();
export async function afterGoogleSync(env, type, points, { since: changedFrom = null } = {}) {
  if (!points?.length || !env?.DB) return 0;
  try {
    // From the oldest day a row changed (the recent sync: today and yesterday),
    // else the last 35 days. Reading 35 days of every type after each 5-minute
    // sync was most of the D1 rows read.
    const floor = new Date(Date.now() - 35 * 86400000).toISOString().slice(0, 10);
    const since = changedFrom && changedFrom > floor ? changedFrom : floor;
    // Measurements several devices take: marked here, chosen once after the
    // whole sync (flushGoogleSync) instead of after every page of every type.
    if (MANAGED_TYPES.includes(type)) { await markPending(env.DB, env.USER_ID, type, since); return 0; }
    let on = appleUsers.get(env);
    if (on === undefined) { on = Boolean(await env.DB.prepare("SELECT 1 FROM sync_status WHERE user_id = ? AND sync_name = ? AND status != 'disconnected'").bind(env.USER_ID, STATUS).first()); appleUsers.set(env, on); }
    if (!on) return 0;
    // Workouts: the days the sync read and the activity matching after it covers (index.js).
    return await replaceGoogleWithApple(env.DB, env.USER_ID, [type], new Date(Date.now() - (type === "exercise" ? 14 : 400) * 86400000).toISOString().slice(0, 10));
  } catch (error) { console.error("Apple Health dedupe failed", error.message); return 0; }
}

const pendingTable = db => db.prepare("CREATE TABLE IF NOT EXISTS health_pending (user_id INTEGER NOT NULL, data_type TEXT NOT NULL, since TEXT NOT NULL, marks INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (user_id, data_type))").run();
async function markPending(db, userId, type, since) {
  await pendingTable(db);
  await db.prepare("INSERT INTO health_pending (user_id, data_type, since, marks) VALUES (?, ?, ?, 1) ON CONFLICT (user_id, data_type) DO UPDATE SET since = MIN(since, excluded.since), marks = marks + 1")
    .bind(userId, type, since).run();
}

// After a Google sync (index.js): the source chosen for the types it changed,
// once, from the oldest hour a row changed, and the hourly summary rebuilt from
// there (hour-summary.js). It ran after each page before: ~1,300 times a day.
// A type marked again meanwhile (another sync) stays for the next run.
export async function flushGoogleSync(env) {
  if (!env?.DB || !env.USER_ID) return 0;
  try {
    await pendingTable(env.DB);
    const rows = (await env.DB.prepare("SELECT data_type, since, marks FROM health_pending WHERE user_id = ?").bind(env.USER_ID).all()).results || [];
    if (!rows.length) return 0;
    const since = rows.map(r => String(r.since)).sort()[0], types = rows.map(r => r.data_type);
    const changed = await resolveSources(env.DB, env.USER_ID, { types, since: since.slice(0, 10), cacheHistory: true });
    // A changed choice moves rows of whole days; else only the hours written.
    if (types.some(t => SUMMARY_TYPES.includes(t))) await rebuildHourSummary(env.DB, env.USER_ID, changed ? since.slice(0, 10) : since);
    await env.DB.batch(rows.map(r => env.DB.prepare("DELETE FROM health_pending WHERE user_id = ? AND data_type = ? AND marks = ?").bind(env.USER_ID, r.data_type, r.marks)));
    return changed;
  } catch (error) { console.error("Source choice after the sync failed", error.message); return 0; }
}

async function writeStatus(db, userId, status, details) {
  await db.prepare("CREATE TABLE IF NOT EXISTS sync_status (user_id INTEGER NOT NULL,sync_name TEXT NOT NULL,status TEXT,started_at TEXT,finished_at TEXT,details_json TEXT,updated_at TEXT,PRIMARY KEY(user_id,sync_name))").run();
  await db.prepare("INSERT INTO sync_status(user_id,sync_name,status,finished_at,details_json,updated_at) VALUES(?,?,?,datetime('now'),?,datetime('now')) ON CONFLICT(user_id,sync_name) DO UPDATE SET status=excluded.status,finished_at=excluded.finished_at,details_json=excluded.details_json,updated_at=excluded.updated_at")
    .bind(userId, STATUS, status, JSON.stringify(details)).run();
}

export async function appleHealthStatus(db, userId) {
  const row = await db.prepare("SELECT status, finished_at, details_json FROM sync_status WHERE user_id = ? AND sync_name = ?").bind(userId, STATUS).first().catch(() => null);
  if (!row || row.status === "disconnected") return { connected: false, lastSuccessAt: null, categories: [] };
  let details = {};
  try { details = JSON.parse(row.details_json || "{}"); } catch {}
  return { connected: true, lastSuccessAt: row.finished_at ? row.finished_at.replace(" ", "T") + "Z" : null, categories: Array.isArray(details.categories) ? details.categories : [], saved: details.saved ?? null };
}

// A request whose declared size is over the limit is refused before it is read.
export const appleBodyTooLarge = request => Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES;

// POST body: { records: [...], windows: { exercise: {from, to}, sleep: {from, to} }, categories: [...] }.
// A window says the app sent every workout (or night) starting in it: the
// Apple rows of that type in the window it did not send were deleted on the phone.
// A window with none of its type sent, or one that would delete most of what
// it holds, deletes nothing.
// Settings → Journal → Sexual activity (journal-store.js setJournalOptions):
// one row by key. No journal yet means no consent.
async function appleSexConsent(db, userId) {
  try {
    const row = await db.prepare("SELECT json_extract(settings_json, '$.appleSex') AS consent FROM journal_settings WHERE user_id = ?").bind(userId).first();
    return row?.consent === 1 || row?.consent === true;
  } catch {
    return false;
  }
}

// What must reach the cached screens and the coach at once (the route bumps
// the cache version for it): a workout, a night, the morning's first value
// of resting heart rate, HRV, breathing, SpO2 or wrist temperature, a body
// measurement, Deník's symptoms, noise and travel, and any change to an
// earlier day. The iPhone sends the day's running totals again on every sync
// (steps, energy, zone minutes, wear hours, walking heart rate, a daily
// average that moves): today's reach the screens within the cache's
// 10 minutes, as Google's do (index.js), instead of recomputing the coach's
// three weeks 50 times a day on the user's single-threaded database.
const MORNING = new Set(["daily-resting-heart-rate", "daily-heart-rate-variability", "daily-oxygen-saturation"]);
// Breathing and wrist temperature feed the readiness flags that hold the coach back: every change counts.
const ALWAYS = new Set(["exercise", "sleep", ...Object.keys(SAMPLE), "daily-night-noise", "daily-time-zone-change", "daily-respiratory-rate", "daily-wrist-temperature", SEXUAL_ACTIVITY]);
// The user's day of a stored row: a daily value carries its date, a time is
// converted to the user's zone (a day's zone minutes start at local midnight).
export const appleRowDay = row => /^\d{4}-\d{2}-\d{2}$/.test(String(row.sample_time || "")) ? row.sample_time : localDate(row.sample_time || row.start_time || row.end_time);
export function meaningfulChange(written, today) {
  return written.some(row => {
    const date = appleRowDay(row);
    if (!date || date < today) return true;
    if (ALWAYS.has(row.data_type) || row.data_type.startsWith("daily-symptom-")) return true;
    return MORNING.has(row.data_type) && row.inserted === true;
  });
}

// The rows the upsert would change: new ones, and those with a value it
// compares (its WHERE) not as stored. One read per type, side by side (one or
// two trips, d1-batch.js); when a read fails, every row is sent as before.
const COMPARED = ["sample_time", "start_time", "end_time", "value_numeric", "value_unit"];
async function changedRows(db, userId, rows) {
  const byType = new Map();
  for (const row of rows) { if (!byType.has(row.data_type)) byType.set(row.data_type, []); byType.get(row.data_type).push(row.external_id); }
  try {
    const stored = new Map();
    await Promise.all([...byType].map(async ([type, ids]) => {
      const found = await db.prepare(`SELECT external_id, sample_time, start_time, end_time, value_numeric, value_unit, payload_json FROM health_datapoints
        WHERE user_id = ? AND source_family = '${SOURCE}' AND data_type = ? AND external_id IN (SELECT value FROM json_each(?))`).bind(userId, type, JSON.stringify(ids)).all();
      for (const r of found.results || []) stored.set(type + "\u0000" + r.external_id, r);
    }));
    // A key sent twice: the later record is compared with the earlier one, as the upserts would run.
    return rows.filter(row => {
      const key = row.data_type + "\u0000" + row.external_id, was = stored.get(key), json = healthPointJson(row.payload);
      const write = !was || COMPARED.some(k => (was[k] ?? null) !== (row[k] ?? null)) || was.payload_json !== json;
      stored.set(key, { ...row, payload_json: json });
      return write;
    });
  } catch (error) {
    console.error("Apple Health: stored rows not read", error?.message || error);
    return rows;
  }
}

// Deletes the sexual activity stored from Apple Health (consent withdrawn).
export const deleteSexualActivity = (db, userId) =>
  db.prepare(`DELETE FROM health_datapoints WHERE user_id = ? AND source_family = '${SOURCE}' AND data_type = ?`).bind(userId, SEXUAL_ACTIVITY);

export async function saveAppleHealth(db, userId, body = {}, { now = Date.now() } = {}) {
  const input = Array.isArray(body.records) ? body.records : [];
  if (input.length > MAX_RECORDS) return { status: "error", code: 413, message: "Too many records in one request." };
  // The app sends connectedOnly since the 617 review: its uploads are kept only for an
  // account that connected Apple Health itself (PUT), so a first upload never connects
  // it. Older builds do not send it and are kept as before, until the first App Store
  // build with connectedOnly is the oldest one allowed (MIN_APP_API, src/app-version.js):
  // then every upload needs the PUT.
  if (body.connectedOnly === true && !(await appleHealthStatus(db, userId)).connected) return { status: "apple_health_not_connected", code: 409, message: "Apple Health is not connected for this account." };
  // Sexual activity only with its own consent in Nastavení → Deník, as the
  // server stored it (not what the app says); otherwise it is not kept and
  // what came before goes.
  const keepSex = await appleSexConsent(db, userId);
  const sent = input.map(r => appleRow(r, now)).filter(row => row && (keepSex || row.data_type !== SEXUAL_ACTIVITY));
  // The iPhone sends the last days again on every sync (some 1 300 records),
  // and each upsert is a write on the account's database even when it changes
  // nothing (2026-11-16: 8 s a sync, 1 312 statements in batches). The stored
  // rows are read first and only what the upsert would change is sent.
  const rows = await changedRows(db, userId, sent);
  const statements = rows.map(row => upsert(db, userId, row));
  if (!keepSex) statements.push(deleteSexualActivity(db, userId));
  // Rows really written: the upsert leaves a row that did not change alone.
  let changed = 0, unlisted = 0;
  const written = [];
  // The morning values of today already stored (a few rows by their key):
  // only a first one is news for the readiness, a moving average is not.
  const today = localToday(), mornings = rows.filter(r => MORNING.has(r.data_type) && r.sample_time === today).map(r => r.external_id);
  const stored = new Set(mornings.length ? ((await db.prepare(`SELECT external_id FROM health_datapoints WHERE user_id = ? AND source_family = '${SOURCE}' AND data_type IN (SELECT value FROM json_each(?)) AND external_id IN (SELECT value FROM json_each(?))`).bind(userId, JSON.stringify([...MORNING]), JSON.stringify(mornings)).all()).results || []).map(r => r.external_id) : []);
  // 200 statements a round trip: a first sync of 1500 records is 8 batches, not 30.
  for (let i = 0; i < statements.length; i += 200) {
    const results = await db.batch(statements.slice(i, i + 200)) || [];
    results.forEach((result, j) => {
      const n = Number(result?.meta?.changes || 0);
      changed += n;
      // The last statement may be the sexual-activity delete, which has no row.
      if (n && rows[i + j]) written.push({ ...rows[i + j], inserted: !stored.has(rows[i + j].external_id) });
      else if (n) unlisted += n;
    });
  }

  let removed = 0;
  const deleted = [];
  // A window reaching further back than the range starts at the range: rows
  // older than that are kept, the app no longer sends them.
  const floor = new Date(now - PAST_MS).toISOString().replace(".000Z", "Z");
  for (const type of ["exercise", "sleep"]) {
    const w = body.windows?.[type], to = instant(w?.to, now);
    const from = instant(w?.from, now) || (Date.parse(String(w?.from || "")) < now - PAST_MS ? floor : null);
    if (!from || !to || to <= from) continue;
    const keep = sent.filter(r => r.data_type === type).map(r => r.external_id);
    // None of the type sent: HealthKit answers a type the user denied (or Health
    // still restoring from iCloud) with nothing, not an error, so the window
    // says nothing about what was deleted on the phone.
    if (!keep.length) continue;
    const ids = JSON.stringify(keep);
    // A few nights or workouts go when deleted on the phone; most of the window
    // at once is a partial read (a restore in progress), not a deletion.
    const count = await db.prepare(
      `SELECT COUNT(*) AS stored, COALESCE(SUM(CASE WHEN external_id NOT IN (SELECT value FROM json_each(?)) THEN 1 ELSE 0 END), 0) AS gone
       FROM health_datapoints WHERE user_id = ? AND source_family = '${SOURCE}' AND data_type = ? AND start_time >= ? AND start_time < ?`
    ).bind(ids, userId, type, from, to).first();
    const gone = Number(count?.gone || 0);
    if (!gone) continue;
    if (gone > MAX_WINDOW_DELETES && gone * 2 > Number(count?.stored || 0)) {
      console.warn("Apple Health: kept " + type + " rows a window would have deleted", { gone, stored: Number(count?.stored || 0), sent: keep.length });
      continue;
    }
    const result = await db.prepare(
      `DELETE FROM health_datapoints WHERE user_id = ? AND source_family = '${SOURCE}' AND data_type = ? AND start_time >= ? AND start_time < ?
       AND external_id NOT IN (SELECT value FROM json_each(?))`
    ).bind(userId, type, from, to, ids).run();
    const gonePart = Number(result?.meta?.changes || 0);
    removed += gonePart;
    if (gonePart) deleted.push({ data_type: type, start_time: from });
  }

  // Only the rows written or deleted above set what is replaced and chosen
  // again, and from when: the usual sync sends the same hours again, and
  // choosing every source again for them read the whole history (25 round
  // trips for nothing new).
  const touched = [...written, ...deleted];
  const types = [...new Set(touched.map(r => r.data_type))];
  const oldest = touched.map(r => String(r.sample_time || r.end_time || r.start_time || "").slice(0, 10)).filter(Boolean).sort()[0];
  // Deník's values come only from Apple Health: nothing of Google's to replace.
  const other = types.filter(t => !MANAGED_TYPES.includes(t) && !JOURNAL[t]);
  let replaced = other.length && oldest ? await replaceGoogleWithApple(db, userId, other, oldest) : 0;
  // Nights, steps and energy several devices measure (and the hours worn that
  // decide between them) go by source-priority.js; a night ends a day later in UTC.
  if (oldest && types.some(t => MANAGED_TYPES.includes(t) || t === "daily-wear-hours")) {
    const since = new Date(Date.parse(oldest + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
    // The 30-day history behind the home source is kept an hour (as the Google
    // sync does): the phone uploads many times a day. New hours worn read it fresh.
    replaced += await resolveSources(db, userId, { types: types.includes("daily-wear-hours") ? [...types, "steps", "active-energy-burned", "distance", "time-in-heart-rate-zone"] : types, since, cacheHistory: !types.includes("daily-wear-hours") });
  }
  // Steps, energy and zones Today adds up per hour (hour-summary.js).
  if (oldest && types.some(t => SUMMARY_TYPES.includes(t) || t === "daily-wear-hours")) {
    await rebuildHourSummary(db, userId, new Date(Date.parse(oldest + "T12:00:00Z") - 86400000).toISOString().slice(0, 10)).catch(error => console.error("Hour summary rebuild failed", error.message));
  }
  // Food and drinks other apps logged (apple-food.js), with their own window.
  const food = body.food && typeof body.food === "object" ? await saveAppleFood(db, userId, body.food) : { saved: 0, removed: 0 };
  const categories = (Array.isArray(body.categories) ? body.categories : []).map(String).filter(c => /^[a-z]{2,20}$/.test(c)).slice(0, 12);
  const saved = sent.length + food.saved;
  removed += food.removed;
  // Nothing new (the usual sync that sends the same hours again): the cached
  // screens and the coach's texts stay valid (entrypoint.js).
  changed += removed + replaced + Number(food.changed || 0);
  await writeStatus(db, userId, "ok", { saved, skipped: input.length - sent.length, removed, replaced, categories });
  const meaningful = Boolean(deleted.length || unlisted) || meaningfulChange(written, today);
  return {
    status: "ok", saved, changed, skipped: input.length - sent.length, removed, replaced, ...(body.food ? { food: food.saved } : {}),
    meaningful, foodChanged: Number(food.changed || 0) > 0, workouts: [...written, ...deleted].some(r => r.data_type === "exercise")
  };
}

// The stored nights chosen again (source-priority.js): a disconnected source
// only fills the nights no other one has, a connected one counts again. The
// days' steps stay as they were counted.
async function resolveNights(db, userId, now) {
  await resolveSources(db, userId, { part: "night", since: new Date(now - 400 * 86400000).toISOString().slice(0, 10), now })
    .catch(error => console.error("Apple Health night choice failed", error.message));
}

// Connecting (the user's Connect in the app): the account's record that it reads
// Apple Health, before the first upload. One already connected stays as it is.
export async function connectAppleHealth(db, userId, { now = Date.now() } = {}) {
  await db.prepare("CREATE TABLE IF NOT EXISTS sync_status (user_id INTEGER NOT NULL,sync_name TEXT NOT NULL,status TEXT,started_at TEXT,finished_at TEXT,details_json TEXT,updated_at TEXT,PRIMARY KEY(user_id,sync_name))").run();
  const result = await db.prepare("INSERT INTO sync_status(user_id,sync_name,status,details_json,updated_at) VALUES(?,?,'connected','{}',datetime('now')) ON CONFLICT(user_id,sync_name) DO UPDATE SET status='connected',finished_at=NULL,details_json='{}',updated_at=excluded.updated_at WHERE sync_status.status='disconnected'")
    .bind(userId, STATUS).run();
  if (Number(result?.meta?.changes) > 0) await resolveNights(db, userId, now);
  return { status: "ok" };
}

// Disconnecting: like the other services, the data Aurin already has stays
// (and its steps keep replacing the Google copies of those days); nothing new comes.
export async function disconnectAppleHealth(db, userId, { now = Date.now() } = {}) {
  await writeStatus(db, userId, "disconnected", {});
  await resolveNights(db, userId, now);
  return { status: "ok" };
}
