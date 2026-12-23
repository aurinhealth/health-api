import { HEART_RATE_BUCKET_TYPE, HEART_RATE_HOUR_TYPE, HEART_RATE_BUNDLE_TYPE, bundleBuckets } from "./heart-rate-compaction.js";
import {trainingSetup} from './onboarding.js';
import { getAthleteState, usedMemories, brokenStations, focusGroups } from './athlete-state.js';
import { isHardSession } from './session-intensity.js';
import { dateFormat } from "./date-format.js";
import { intervalsAuthorization } from "./intervals-auth.js";
import { intervalsReads } from "./intervals-reads.js";
import { timeZone, localDateTime } from "./user-time.js";
import { activityKindOf, sameSession } from "./activity-match.js";
const DEFAULT_ACTIVITY_DAYS = 14;
const DEFAULT_PLANNED_DAYS = 7;

function localDate(offsetDays = 0) {
  const now = new Date();
  const parts = dateFormat("en-CA", { timeZone: timeZone(), year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const y = Number(parts.find(x => x.type === "year").value);
  const m = Number(parts.find(x => x.type === "month").value);
  const d = Number(parts.find(x => x.type === "day").value);
  return new Date(Date.UTC(y, m - 1, d + offsetDays)).toISOString().slice(0, 10);
}
function n(v, fallback = 0) { const x = Number(v); return Number.isFinite(x) ? x : fallback; }
export async function d1WeightTrend(env, endDate) {
  try {
    const end = String(endDate || localDate()).slice(0,10);
    const start = localDate(-35);
    const rows = await env.DB.prepare(`SELECT data_type, sample_time, start_time, value_numeric, value_unit, payload_json FROM health_datapoints WHERE user_id = ? AND data_type='weight' AND (sample_time >= ? OR start_time >= ?) AND (sample_time <= ? OR start_time <= ?) ORDER BY julianday(COALESCE(sample_time,start_time)), id`)
      .bind(env.USER_ID, `${start}T00:00:00`,`${start}T00:00:00`,`${end}T23:59:59`,`${end}T23:59:59`).all();
    const points=[];
    for(const row of rows.results||[]){
      let value=n(row.value_numeric,NaN);
      const unit=String(row.value_unit||"").toLowerCase();
      if(!Number.isFinite(value)) continue;
      if(unit.includes("lb")||unit.includes("pound")) value=value*0.45359237;
      if(value<35||value>250) continue;
      points.push({date:String(row.sample_time||row.start_time||"").slice(0,10),kg:value});
    }
    const byDate=new Map();
    for(const p of points) if(p.date) byDate.set(p.date,p.kg);
    const daily=[...byDate.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,kg])=>({date,kg}));
    if(!daily.length) return {samples:0,latestKg:null,weeklyRateKg:null,average7Kg:null,average28Kg:null};
    const last=daily.slice(-7), last28=daily.slice(-28);
    const mean=a=>a.length?a.reduce((s,x)=>s+x.kg,0)/a.length:null;
    const first=daily[0], latest=daily[daily.length-1];
    const days=Math.max(1,(new Date(latest.date)-new Date(first.date))/86400000);
    // Least-squares slope of all weigh-ins: day-to-day water swings average
    // out, unlike the first and last point alone (Racette 2012).
    const xs=daily.map(p=>(new Date(p.date)-new Date(first.date))/86400000),mx=xs.reduce((s,x)=>s+x,0)/xs.length,my=mean(daily);
    const sxx=xs.reduce((s,x)=>s+(x-mx)**2,0),slope=sxx>0?xs.reduce((s,x,i)=>s+(x-mx)*(daily[i].kg-my),0)/sxx:0;
    const weeklyRateKg=Math.round(slope*7*100)/100;
    return {samples:daily.length,spanDays:Math.round(days),latestKg:Math.round(latest.kg*10)/10,average7Kg:mean(last)==null?null:Math.round(mean(last)*10)/10,average28Kg:mean(last28)==null?null:Math.round(mean(last28)*10)/10,weeklyRateKg,points:daily.slice(-14)};
  } catch (_) { return {samples:0,latestKg:null,weeklyRateKg:null,average7Kg:null,average28Kg:null,failed:true}; }
}
function durationHours(a) {
  for (const key of ["duration", "duration_seconds", "moving_time", "elapsed_time"]) {
    const x = n(a?.[key], NaN);
    if (Number.isFinite(x) && x > 0) return x > 1000 ? x / 3600 : x > 12 ? x / 60 : x;
  }
  const start = a?.start_date_local || a?.start_date, end = a?.end_date_local || a?.end_date;
  if (start && end) { const h = (new Date(end) - new Date(start)) / 3600000; if (Number.isFinite(h) && h >= 0) return h; }
  return null;
}
function textOf(a) { return `${a?.type || ""} ${a?.activity_type || ""} ${a?.category || ""} ${a?.name || a?.title || ""}`.toLowerCase(); }
export function isRide(a) { return /\b(ride|bike|cycling|cycle|gravel|mountain bike|mtb|road cycling|indoor cycling)\b/.test(textOf(a)); }
export function isRun(a) { return !isRide(a) && /\b(run|running|trail run|treadmill|virtualrun)\b/.test(textOf(a)); }
export const isIntensity = a => isHardSession(a, isRun(a) ? "run" : isRide(a) ? "ride" : null);
function activityInfo(a) { return { id: String(a?.id ?? ""), date: String(a?.start_date_local || a?.start_date || "").slice(0, 10), start: a?.start_date_local || a?.start_date || null, end: a?.end_date_local || a?.end_date || null, type: a?.type || a?.activity_type || a?.category || "Unknown", name: a?.name || a?.title || "", durationHours: durationHours(a), calories: n(a?.calories ?? a?.calories_kcal ?? a?.icu_calories), tss: n(a?.icu_training_load ?? a?.training_load ?? a?.tss), ctl: n(a?.icu_ctl ?? a?.ctl), atl: n(a?.icu_atl ?? a?.atl), tsb: n(a?.icu_form ?? a?.tsb), normalizedPower: n(a?.icu_weighted_average_watts ?? a?.weighted_average_watts ?? a?.normalized_power), averagePower: n(a?.average_watts ?? a?.average_power), cycling: isRide(a), running: isRun(a), intensity: isIntensity(a) }; }
function eventInfo(e) { return { id: String(e?.id ?? e?.event_id ?? ""), date: String(e?.start_date_local || e?.start_date || e?.date || "").slice(0, 10), start: e?.start_date_local || e?.start_date || e?.date || null, end: e?.end_date_local || e?.end_date || null, type: e?.type || e?.activity_type || e?.category || "", name: e?.name || e?.title || "", durationHours: durationHours(e), tss: n(e?.icu_training_load ?? e?.training_load ?? e?.tss), cycling: isRide(e), running: isRun(e), intensity: isIntensity(e), payload: e }; }
// A watch workout (payload.exercise) in the shape of an Intervals.icu activity.
const WATCH_TYPE = { ride: "Ride", run: "Run", walk: "Walk", strength: "WeightTraining", swim: "Swim" };
export function watchActivity(row) {
  let p = {}; try { p = JSON.parse(row.payload_json || "{}"); } catch { return null; }
  const ex = p.exercise; if (!ex || !row.start_time) return null;
  const active = Number(String(ex.activeDuration || "").replace(/s$/i, "")), span = row.end_time ? (Date.parse(row.end_time) - Date.parse(row.start_time)) / 1000 : NaN;
  const seconds = active > 0 ? active : span > 0 ? span : null, m = ex.metricsSummary || {};
  return { id: "watch:" + row.start_time, start_date_local: localDateTime(row.start_time), type: WATCH_TYPE[activityKindOf(ex.exerciseType)] || String(ex.exerciseType || "Workout"), name: ex.displayName || "", duration: seconds ? seconds / 3600 : null, calories: m.caloriesKcal ?? null, average_watts: m.averagePowerWatts ?? null, source: row.source_family };
}
function intervalsAuth(env) { if (!env.INTERVALS_API_KEY) throw new Error("INTERVALS_API_KEY is not configured"); return intervalsAuthorization(env.INTERVALS_API_KEY); }
async function intervalsGet(env, path) {
  if(/\/(activities|events)\?/.test(path)){
    const query=new URL('https://internal'+path).searchParams,type=path.includes('/events?')?'planned-workout':'activity';
    const rows=(await env.DB.prepare("SELECT source_family,start_time,end_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','apple-health','google-wearables') AND data_type IN ('planned-workout','activity','exercise') AND (source_family IN ('intervals','local','wahoo') AND data_type=? OR ?='activity' AND source_family IN ('apple-health','google-wearables') AND data_type='exercise') AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate') ORDER BY start_time").bind(env.USER_ID,type,type,query.get('oldest'),query.get('newest')+'T23:59:59').all()).results||[];
    // Workouts from the watch (Apple Health, Google Health) count like the
    // ones from Intervals.icu; one recorded by both is kept from Intervals.
    const own=rows.filter(r=>r.source_family==='intervals'||r.source_family==='local');
    return rows.map(r=>{
      if(r.source_family==='intervals'||r.source_family==='local'){try{return JSON.parse(r.payload_json);}catch{return null;}}
      return own.some(o=>sameSession(r,o))?null:watchActivity(r);
    }).filter(Boolean);
  }
  if(!env.INTERVALS_API_KEY)return [];
  // Through the read cache (intervals-reads.js): the wellness window is the
  // one Today and the coach already read, not one more request to Intervals.icu.
  const response = await intervalsReads(env)("https://intervals.icu/api/v1" + path, { headers: { Authorization: intervalsAuth(env), Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
  const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  if (!response.ok) throw new Error(`Intervals.icu HTTP ${response.status}: ${JSON.stringify(data)}`);
  return data;
}
// Latest sleep, HRV and heart-rate values from Google Health. Only the newest
// row of each data type is read: the consumers (adaptive engine, strength
// generator) use just that, and minute-level heart-rate samples over a week
// are far too many to load and parse (it exceeded the Worker's limits).
// Same types the old `lower(data_type) LIKE '%heart_rate%'` filter matched
// (in LIKE "_" is any character, so heart-rate and heart_rate both count).
const RECOVERY_TYPE = /sleep|hrv|heart.rate|resting/i;
// Minutes and calories in heart-rate zones match it too but are not recovery:
// a day has hundreds of zone rows, and reading the newest of them read them all.
const NOT_RECOVERY = /heart.rate.zone/i;
// Every query below narrows by (user_id, data_type, sample_time), the index on
// health_datapoints. A filter on COALESCE(sample_time, start_time) cannot use
// it and read all ~1M heart-rate rows (tens of seconds), so a time is matched
// as "sample_time in range, or no sample_time and start_time in range", each
// half its own indexed read (an OR of the two read every row of the type).
export async function d1Recovery(env, startDate, endDate) {
  const from = `${startDate}T00:00:00`, to = `${endDate}T23:59:59`;
  // The user's data types by skipping through the index one type at a time
  // (~30 rows read); SELECT DISTINCT read every row, heart rate included (1.3M).
  let types = ((await env.DB.prepare(`WITH RECURSIVE t(data_type) AS (SELECT MIN(data_type) FROM health_datapoints WHERE user_id = ?
      UNION ALL SELECT (SELECT MIN(data_type) FROM health_datapoints WHERE user_id = ? AND data_type > t.data_type) FROM t WHERE t.data_type IS NOT NULL)
    SELECT data_type FROM t WHERE data_type IS NOT NULL`).bind(env.USER_ID, env.USER_ID).all()).results || [])
    .map(r => r.data_type).filter(t => RECOVERY_TYPE.test(String(t || "")) && !NOT_RECOVERY.test(String(t)) && t !== HEART_RATE_HOUR_TYPE);
  // Google heart rate is stored as 5-minute rows; the raw samples left are a
  // workout's own, so the newest of them is not the heart rate of the moment.
  // The 5-minute row is read instead, under the same name (or its row an hour).
  if (types.includes(HEART_RATE_BUCKET_TYPE) || types.includes(HEART_RATE_BUNDLE_TYPE)) types = types.filter(t => t !== "heart-rate" && t !== "heart_rate");
  if (!types.length) return {};
  // The Google families by name: a LIKE cannot use the (user_id, source_family,
  // data_type, start_time) index, and MAX(start_time) then read every row of the type.
  const google = "data_type = ? AND source_family IN ('google-wearables', 'google-sources')";
  const latest = await env.DB.batch(types.flatMap(type => [
    env.DB.prepare(`SELECT MAX(sample_time) AS t FROM health_datapoints WHERE user_id = ? AND ${google} AND sample_time >= ? AND sample_time <= ?`).bind(env.USER_ID, type, from, to),
    env.DB.prepare(`SELECT MAX(start_time) AS t FROM health_datapoints WHERE user_id = ? AND ${google} AND sample_time IS NULL AND start_time >= ? AND start_time <= ?`).bind(env.USER_ID, type, from, to)
  ]));
  // The newest row of each type, and for HRV and resting heart rate the
  // athlete's own average over the 4 weeks before it (the value only means
  // something against that baseline). One batch: a single round trip.
  const found = types.map((type, i) => {
    const sampled = latest[2 * i]?.results?.[0]?.t, started = latest[2 * i + 1]?.results?.[0]?.t;
    const t = sampled && (!started || sampled >= started) ? sampled : started;
    return t && { type, t, bySample: t === sampled, baseline: /hrv|variability|resting/i.test(type) };
  }).filter(Boolean);
  if (!found.length) return {};
  const reads = await env.DB.batch(found.flatMap(({ type, t, bySample, baseline }) => {
    const row = env.DB.prepare(`SELECT data_type, sample_time, start_time, end_time, value_numeric, value_unit, payload_json FROM health_datapoints WHERE user_id = ? AND ${google} AND ${bySample ? "sample_time = ?" : "sample_time IS NULL AND start_time = ?"} LIMIT 1`).bind(env.USER_ID, type, t);
    if (!baseline) return [row];
    const from28 = new Date(Date.parse(String(t).slice(0, 10) + "T12:00:00Z") - 28 * 86400000).toISOString().slice(0, 10) + "T00:00:00", until = String(t).slice(0, 10) + "T00:00:00";
    return [row, env.DB.prepare(`SELECT AVG(v) AS v, COUNT(v) AS c FROM (SELECT value_numeric AS v FROM health_datapoints WHERE user_id = ? AND ${google} AND sample_time >= ? AND sample_time < ?
      UNION ALL SELECT value_numeric FROM health_datapoints WHERE user_id = ? AND ${google} AND sample_time IS NULL AND start_time >= ? AND start_time < ?)`).bind(env.USER_ID, type, from28, until, env.USER_ID, type, from28, until)];
  }));
  const out = {};
  let k = 0;
  for (const { type, baseline } of found) {
    const r = reads[k++]?.results?.[0], avg = baseline ? reads[k++]?.results?.[0] : null;
    if (!r) continue;
    let payload = null; try { payload = JSON.parse(r.payload_json || "null"); } catch {}
    const key = type === HEART_RATE_BUCKET_TYPE || type === HEART_RATE_BUNDLE_TYPE ? "heart-rate" : type;
    let row = { sampleTime: r.sample_time, startTime: r.start_time, endTime: r.end_time, value: r.value_numeric, unit: r.value_unit, payload };
    if (type === HEART_RATE_BUNDLE_TYPE) {
      // The hour's last 5 minutes, as the 5-minute row would be.
      const last = bundleBuckets([r]).at(-1);
      if (!last) continue;
      const at = new Date(last.bucket * 1000).toISOString().replace(".000Z", "Z");
      row = { ...row, sampleTime: at, startTime: at, endTime: new Date(last.bucket * 1000 + 300e3).toISOString().replace(".000Z", "Z"), value: last.avg, payload: { avg: last.avg, min: last.min, max: last.max, n: last.n } };
    }
    if (out[key] && String(out[key][0].sampleTime || "") > String(row.sampleTime || "")) continue;
    out[key] = [row];
    if (avg?.c >= 5 && Number(avg.v) > 0) out[key][0].baseline = Math.round(Number(avg.v) * 10) / 10;
  }
  return out;
}
// The day's strength plan from D1 (gym_plans).
async function readStrengthPlan(env, date) {
  const { readGymPlan } = await import("./gym-plan-store.js");
  const { parseStrengthPlan } = await import("./strength-history.js");
  const plan = await readGymPlan(env.DB, date);
  return { status: "ok", source: "d1", stored: plan.stored, parsed: parseStrengthPlan(plan.values) };
}
// Gym plans for the days around the date (not the date itself): the exercises
// not yet done there, so two sessions in one week get different exercises.
export async function plannedGymSessions(env, date, span = 4) {
  const { ensureGymPlans } = await import("./gym-plan-store.js");
  const { parseStrengthPlan } = await import("./strength-history.js");
  await ensureGymPlans(env.DB);
  const shift = d => new Date(Date.parse(date + "T12:00:00Z") + d * 86400000).toISOString().slice(0, 10);
  const rows = (await env.DB.prepare("SELECT workout_date, values_json FROM gym_plans WHERE user_id = ? AND workout_date >= ? AND workout_date <= ? AND workout_date != ?").bind(env.USER_ID, shift(-span), shift(span), date).all()).results || [];
  const sessions = [];
  for (const r of rows) {
    let parsed; try { parsed = parseStrengthPlan(JSON.parse(r.values_json)); } catch { continue; }
    const open = (parsed.rows || []).filter(x => x.type === "WORK" && !x.completed);
    const exercises = [...new Set(open.map(x => x.exercise))], sets = {}, loads = {};
    for (const x of open) { sets[x.exercise] = (sets[x.exercise] || 0) + 1; loads[x.exercise] ??= { kg: x.plannedKg ?? null, reps: String(x.plannedReps ?? "") }; }
    if (exercises.length && !(await env.DB.prepare('SELECT workout_date FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?').bind(env.USER_ID, r.workout_date).first())) sessions.push({ date: r.workout_date, exercises, sets, loads });
  }
  return sessions.sort((a, b) => a.date.localeCompare(b.date));
}
export async function buildStrengthContext(env, requestedDate = null) {
  const date = requestedDate || localDate();
  const oldest = localDate(-DEFAULT_ACTIVITY_DAYS + 1), newest = localDate(DEFAULT_PLANNED_DAYS);
  let planRead;
  try { planRead = await readStrengthPlan(env, date); } catch (e) { throw new Error(`strength_context.plan_d1: ${e.message}`); }
  let activitiesRaw, eventsRaw;
  try { [activitiesRaw, eventsRaw] = await Promise.all([intervalsGet(env, `/athlete/0/activities?oldest=${oldest}&newest=${newest}`), intervalsGet(env, `/athlete/0/events?oldest=${date}&newest=${newest}`)]); }
  catch (e) { throw new Error(`strength_context.intervals: ${e.message}`); }
  let recovery;
  try { recovery = await d1Recovery(env, localDate(-7), localDate(1)); } catch (e) { throw new Error(`strength_context.recovery_d1: ${e.message}`); }
  let strengthHistory;
  try { const { getStrengthHistory } = await import("./strength-history.js"); strengthHistory = await getStrengthHistory(env.DB, 500); } catch (e) { throw new Error(`strength_context.strength_d1: ${e.message}`); }
  // The newest 500 sets end weeks back for a busy athlete: the exercises not in
  // them keep their last sessions for the load estimate only (lastSessionsBefore).
  let olderSets = [];
  if (strengthHistory.length >= 500) { const { lastSessionsBefore } = await import("./strength-history.js"); olderSets = await lastSessionsBefore(env.DB, String(strengthHistory[strengthHistory.length - 1].workout_date)); }
  const activities = (Array.isArray(activitiesRaw) ? activitiesRaw : []).map(activityInfo), events = (Array.isArray(eventsRaw) ? eventsRaw : []).map(eventInfo);
  const rides = activities.filter(x => x.cycling), plannedRides = events.filter(x => x.cycling && n(x.durationHours) > 0 && n(x.durationHours) <= 8);
  const recent = rides.filter(x => x.date <= date).sort((a,b) => String(b.start).localeCompare(String(a.start))), planned = plannedRides.filter(x => x.date >= date).sort((a,b) => String(a.start).localeCompare(String(b.start)));
  const { buildNutritionPlan } = await import("./nutrition-intelligence.js");
  const plannedStrengthRows = planRead?.parsed?.date === date
    ? (planRead.parsed.rows || []).filter(row => String(row.type || "").toUpperCase() === "WORK")
    : [];
  const plannedStrengthWorkout = plannedStrengthRows.length
    ? { date, rows: plannedStrengthRows.map(row => [row.type, row.exercise, row.setNo, row.plannedKg, row.plannedReps]) }
    : null;
  const context = { status: "ok", source: "stored", date, cycling: { recentActivities: recent, plannedWorkouts: planned, recentRideHours: Math.round(recent.reduce((s,x)=>s+n(x.durationHours),0)*100)/100, recentRideTss: Math.round(recent.reduce((s,x)=>s+n(x.tss),0)), plannedRideHours: Math.round(planned.reduce((s,x)=>s+n(x.durationHours),0)*100)/100, plannedRideTss: Math.round(planned.reduce((s,x)=>s+n(x.tss),0)), nextRide: planned[0] || null, lastRide: recent[0] || null }, recovery, strength: { source: "d1", historyReady: true, completedSetCount: strengthHistory.length, recentCompletedSets: strengthHistory, olderSets, plannedWorkout: plannedStrengthWorkout, planRead } , weightTrend: await d1WeightTrend(env,date) };
  // Runs load the legs too: the gym spares them before a hard or long run.
  const runs = activities.filter(x => x.running && x.date <= date).sort((a,b) => String(b.start).localeCompare(String(a.start))), plannedRuns = events.filter(x => x.running && x.date >= date && n(x.durationHours) > 0 && n(x.durationHours) <= 6).sort((a,b) => String(a.start).localeCompare(String(b.start)));
  context.running = { recentActivities: runs, plannedWorkouts: plannedRuns, nextRun: plannedRuns[0] || null, lastRun: runs[0] || null };
  // Swims for the day's food (nutrition-intelligence.js classifyDay).
  context.swimming = { plannedWorkouts: events.filter(x => !x.cycling && !x.running && /\bswim/i.test(`${x.type} ${x.name}`) && x.date >= date && n(x.durationHours) > 0 && n(x.durationHours) <= 6) };
  context.sports={recentActivities:activities.filter(x=>x.date<=date).sort((a,b)=>String(b.start).localeCompare(String(a.start)))};
  // One recovery week for everything: the gym deloads in the week the plan
  // and the ride/run coach treat as a recovery week (src/week-planner.js).
  try {
    const { NOVICE_CTL, recoveryWeek, weekLoadsBefore, hrvWeekTrendDown, hrvSourceRows } = await import("./week-planner.js"), { googleDashboard } = await import("./google-dashboard.js"), { inPlanWeek } = await import("./training-plans.js");
    const monday = new Date(Date.parse(date + "T12:00:00Z") - ((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
    // 90 days, as Today and the ride coach load them: one readiness
    // (readiness.js) from the same wellness everywhere.
    const oldestWellness = new Date(Math.min(Date.parse(monday + "T12:00:00Z") - 22 * 86400000, Date.parse(date + "T12:00:00Z") - 90 * 86400000)).toISOString().slice(0, 10);
    // Without Intervals.icu the watch's HRV (Apple, Google, Ultrahuman) still calls a recovery week.
    const [wellness, google, plan] = await Promise.all([intervalsGet(env, `/athlete/0/wellness?oldest=${oldestWellness}&newest=${date}`).catch(() => []), googleDashboard(env.DB, date).catch(() => ({ wellness: [] })), inPlanWeek(env.DB, date).catch(() => false)]);
    const rows = Array.isArray(wellness) ? wellness : [], ctl = Number([...rows].reverse().find(r => Number(r.ctl) > 0)?.ctl) || null;
    const weekLoads = weekLoadsBefore(rows, monday);
    context.recoveryWeek = { ...recoveryWeek({ base: ctl ? ctl * 7 : null, weekLoads, hrvDown: hrvWeekTrendDown(hrvSourceRows(rows, google.wellness, monday), monday), plan }), weekLoads, ctl, known: Boolean(ctl >= NOVICE_CTL && weekLoads.length) };
    context.intervalsWellness = rows;
    context.googleWellness = google.wellness || [];
  } catch { context.recoveryWeek = { recovery: false, reason: null, known: false }; }
  // The day's HRV, resting HR and breathing with their history, as the dashboard
  // reads them: Google Health first, Intervals.icu filling the gaps.
  try {
    const { googleDashboard } = await import("./google-dashboard.js"), { mergeWellnessRows } = await import("./recovery-model.js");
    const google = context.googleWellness ? { wellness: context.googleWellness } : await googleDashboard(env.DB, date).catch(() => ({ wellness: [] }));
    context.wellnessSeries = mergeWellnessRows(google.wellness, context.intervalsWellness);
  } catch { context.wellnessSeries = []; }
  const intervalsWellness = Array.isArray(context.intervalsWellness) ? context.intervalsWellness : [];
  delete context.intervalsWellness;
  delete context.googleWellness;
  try { context.strength.plannedSessions = await plannedGymSessions(env, date); } catch { context.strength.plannedSessions = []; }
  // Sex sets the muscle priorities and the starting loads without history.
  // The morning check-in lowers the readiness (morning-checkin.js).
  try { const { readinessCheckin } = await import("./morning-checkin.js"); context.checkin = await readinessCheckin(env.DB, date); } catch { context.checkin = null; }
  // The sleep goal sets the sleep need, as on Today (readiness.js).
  try { const { loadEffectiveProfile } = await import("./profile-suggestions.js"); const profile = await loadEffectiveProfile(env.DB, env.USER_ID); const { readinessLocks } = await import("./readiness-lock.js"); const locks = await readinessLocks(env.DB, date).catch(() => ({})); context.goal = profile?.goal || ""; context.profile = { sex: profile?.sex || "", age: profile?.age ?? null, sleepGoal: profile?.sleepGoal ?? null, mainSport: profile?.mainSport && profile.mainSport !== "auto" ? profile.mainSport : "", ...(Object.keys(locks).length ? { readinessLocks: locks } : {}) }; } catch { context.profile = { sex: "" }; }
  // The last 30 days of Google Health and Apple Health sleep (nights and
  // naps) with the Intervals.icu nights they miss, as Today has them: the
  // recovery score's sleep part and the sleep need.
  try {
    const { sleepSessionFromRow, joinSplitNights } = await import("./sleep-sessions.js"), { mergeIntervalsSleep } = await import("./intervals-sleep.js");
    const since = new Date(Date.parse(date + "T12:00:00Z") - 30 * 86400000).toISOString().slice(0, 10), until = new Date(Date.parse(date + "T12:00:00Z") + 86400000).toISOString().slice(0, 10);
    const rows = (await env.DB.prepare("SELECT external_id,source_family,start_time,end_time,payload_json FROM health_datapoints WHERE user_id = ? AND data_type = 'sleep' AND source_family IN ('google-wearables','apple-health','ultrahuman','whoop') AND (record_role IS NULL OR record_role != 'duplicate') AND COALESCE(end_time,start_time) >= ? ORDER BY COALESCE(end_time,start_time) DESC LIMIT 200").bind(env.USER_ID, since).all()).results || [];
    const seen = new Set();
    const own = rows.map(sleepSessionFromRow).filter(s => { const k = s.startTime + "|" + s.endTime; if (seen.has(k)) return false; seen.add(k); return s.durationMin > 0; });
    context.sleepSessions = mergeIntervalsSleep(joinSplitNights(own), intervalsWellness, { start: since, end: until });
  } catch { context.sleepSessions = []; }
  const athleteState=await getAthleteState(env.DB);
  // Memories too: a remembered pain leaves out exercises (Revize 2026-10-16, nález 24).
  context.athleteState={status:athleteState.status,note:athleteState.note,memories:usedMemories(athleteState),brokenStations:brokenStations(athleteState,date),focusGroups:focusGroups(athleteState,date),recoveredAt:athleteState.recoveredAt||null};
  // The weight goal from the profile (lose/maintain/gain) steers the trend correction.
  context.nutrition = buildNutritionPlan(context, { weightTrend: context.weightTrend });
  const { buildAdaptiveDecision } = await import("./adaptive-engine.js");
  context.adaptive = buildAdaptiveDecision(context, null);
  // Free time counts as long as it usually took (withFreeTook, 1.1.4).
  const { withFreeTook } = await import("./gym-plan-store.js");
  context.trainingSetup=await withFreeTook(env.DB,await trainingSetup(env.DB),date);
  return context;
}
