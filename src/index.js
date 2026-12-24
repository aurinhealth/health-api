import { L } from './lang.js';
import { KEEP_TYPE_SQL, watchType, mark } from "./activity-type.js";
import { upsertHealthRows } from "./health-upsert.js";
import { healthPointJson } from './health-point-json.js';
import {localExportIndex} from './local-workouts.js';
import {hasRecentActivityData} from './onboarding.js';
import { reconcileCancelledGymPlans } from './planned-events.js';
import { appGymPlanWorkout } from './gym-plan-store.js';
import {walkingEnergyCheck,activityTelemetryEnergy,strengthEnergyCheck,settleEnergyCheck} from './activity-energy-check.js';
import {energyChoices,applyEnergyChoice} from './activity-energy-choices.js';
import { sleepSessionFromRow, joinSplitNights } from "./sleep-sessions.js";
import { energyBaseline, weeklyGoalKg, MISSING_LABELS, MAX_CALORIE_TARGET, proteinReferenceKg, ageFrom, trendAdjustment, TREND_REASONS } from "./energy-profile.js";
import { dayMacros, dietSummary } from "./diet.js";
import { recipesOn } from "./recipes.js";
import { fuelDay, keepsFood, dayBefore, eveningsKept, profileRaceSession, carbLoadPlan } from "./fuel-day.js";
import { deficitStop, planFloor } from "./deficit-guard.js";
import { plannedKcalPerHour, otherSport } from "./workout-kcal.js";
import { chosenThresholds } from "./intervals-athlete.js";
import { effectiveAthleteState } from "./athlete-state.js";
import { rideCarbsPerHour as rideCarbsPerHourFor, preRideCarbsGrams } from "./nutrition-intelligence.js";
import { d1WeightTrend } from "./strength-context.js";
import { loadEffectiveProfile } from "./profile-suggestions.js";
import { writeIntervalsWeight, importIntervalsWeights } from "./weight-sync.js";
import { latestStoredWeight } from './athlete-weight.js';
import { healthScopes, hasGoogleScope, HEALTH_PERMISSIONS, googleTypeAllowed, skippedForPermission } from "./google-scopes.js";
import { readReadOff } from "./source-reading.js";
import { importGoogleFood } from "./google-food.js";
import { pairSessions } from "./activity-match.js";
import { heldMerges, mergedSpan, sourcesOf } from "./workout-merge.js";
import { afterGoogleSync, flushGoogleSync, ownActiveTime } from "./apple-health.js";
import { HOURLY_TYPES, hourlyFrom, hourlySlots, hourlyId, hourlyRow, minuteRows } from "./google-hourly.js";
import { pickBuckets, BUCKET_SECONDS, HEART_RATE_BUCKET_TYPE, HEART_RATE_HOUR_TYPE, HEART_RATE_BUNDLE_TYPE, BUNDLE_QUERY, bundleFrom, bundleBuckets, WORKOUT_HEART_RATE_TYPE, WORKOUT_HEART_RATE_STEP } from "./heart-rate-compaction.js";
import { localToday, zonedIso, localNoon, dayStartUtc, localDate } from "./user-time.js";
import { bumpCacheVersion, closedDay } from "./api-cache.js";
import { intervalsAuthorization } from "./intervals-auth.js";
import { markConnectionBroken, markConnectionOk, isGoogleAuthFailure, isIntervalsAuthFailure } from "./connection-health.js";
import { againAfterOutage } from "./outage-retry.js";
import { manualPairs } from "./manual-pairs.js";
import { readDay } from "./day-reads.js";
import { planRacesNear } from "./training-plans.js";
import { matchPlannedWorkouts } from "./plan-match.js";
export { matchPlannedWorkouts };
import { readSyncPrefs, healthAllowed, sentIntervalsIds, sentByAurin, countedStatement } from "./sync-destinations.js";
import { intervalsFetch } from "./intervals-backoff.js";

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === "* * * * *") {
      if(new Date().getUTCMinutes()%5===0&&(!env.CONNECTED_PROVIDERS||env.CONNECTED_PROVIDERS.includes('google')))await syncGoogleRecent(env);
      await processGoogleSyncBatch(env);
      return;
    }

    // Keep the existing daily non-Google maintenance at 01:05 UTC.
    if (event.cron === "5 1 * * *") {
      ctx.waitUntil(
        (async () => {
          try {
            await startGoogleSync(env);
            await syncIntervals(env);
            await matchActivities(env);
          } catch (error) {
            console.error("Scheduled maintenance failed:", error);
          }
        })()
      );
    }
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    try {
      if (url.pathname === "/") {
        return Response.json({
          status: "ok",
          service: "health-api",
          version: "final-5-v3.3.0-queued-google-sync"
        });
      }

      if (url.pathname === "/sync/google/status") {
        return await googleSyncStatus(env);
      }
      if(url.pathname==='/sync/google/recent'&&request.method==='POST')return Response.json(await syncGoogleRecent(env));
      if(url.pathname==='/sync/intervals/recent'&&request.method==='POST')return syncIntervals(env,{activityDays:3,parts:url.searchParams.get('parts'),deleted:url.searchParams.get('deleted')});
      if(url.pathname==='/sync/intervals/history'&&request.method==='POST')return Response.json(await syncIntervalsHistory(env));
      if(url.pathname==='/sync/match'&&request.method==='POST')return Response.json(await matchActivities(env));

      // Starting a sync changes data, so it takes POST only: a link or an image
      // on another page (a GET that carries the session cookie) must not start one.
      if (["/sync/google", "/sync/intervals"].includes(url.pathname) && request.method !== "POST") {
        return Response.json({ status: "error", message: "Method not allowed" }, { status: 405, headers: { Allow: "POST" } });
      }

      if (url.pathname === "/sync/google") {
        const start = await startGoogleSync(env, { initial: true });

        if (start.started && ctx?.waitUntil) {
          ctx.waitUntil(
            processGoogleSyncBatch(env).catch(error => {
              console.error("Google sync batch failed:", error);
            })
          );
        }

        const status = start.started ? "started" : "already_running";
        return Response.json({
          status,
          source: "google",
          message: start.started
            ? "Google Health sync queued. Data is processed in small background batches."
            : "A Google Health sync is already running.",
          status_url: "/sync/google/status"
        }, {
          status: start.started ? 202 : 200,
          headers: { "Cache-Control": "no-store" }
        });
      }

      if (url.pathname === "/sync/intervals") {
        return await syncIntervals(env);
      }

      if (url.pathname === "/analysis/daily") {
        return await analysisDaily(env, url);
      }

      if (url.pathname === "/analysis/energy") {
        return await analysisEnergy(env, url);
      }

      if (url.pathname === "/food/log") {
        if (request.method === "DELETE") return await deleteFoodLog(env, url);
        return await foodLog(env, request, url);
      }

      if (url.pathname === "/food/today") {
        return await foodLog(env, request, url);
      }

      if (url.pathname === "/app/api/weight" && request.method === "POST") {
        return await appWeight(env, request);
      }

      if (url.pathname === "/health/weight") {
        return await healthWeight(env);
      }

      if (url.pathname === "/health/activities") {
        return await healthActivities(env);
      }

      if (url.pathname === "/health/sleep") {
        return await healthSleep(env, url);
      }

      if (url.pathname === "/health/nutrition") {
        return await healthNutrition(env, url);
      }

      return Response.json(
        {
          status: "error",
          message: "Not found"
        },
        { status: 404 }
      );

    } catch (error) {
      return Response.json(
        {
          status: "error",
          message: error.message
        },
        { status: 500 }
      );
    }
  }
};


async function appWeight(env, request) {
  const body = await request.json();
  const value = Number(body?.kg);
  if (!Number.isFinite(value) || value < 30 || value > 300) return Response.json({status:"error",message:L("Neplatná hmotnost.", "Invalid weight.")},{status:400});
  const today = localToday(), date = body?.date || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return Response.json({status:"error",message:L("Neplatné datum vážení.", "Invalid weigh-in date.")},{status:400});
  // Today's weigh-in keeps its real time (for the day timeline); an earlier day gets noon.
  const now = date === today ? zonedIso() : localNoon(date), at = now.at;
  // With Google Health connected the weight goes there too; without it, only
  // here. A refused Google write (no write permission) does not lose the entry.
  let google = null;
  // Settings → Synchronizace can leave weight out of Google Health.
  if (env.GOOGLE_REFRESH_TOKEN && healthAllowed(await readSyncPrefs(env.DB, env.USER_ID, "google"), "weight")) {
    try {
      const token = await googleToken(env);
      const response = await fetch("https://health.googleapis.com/v4/users/me/dataTypes/weight/dataPoints", {
        method:"POST",
        headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify({weight:{sampleTime:{physicalTime:at,utcOffset:now.offsetSeconds+"s"},weightGrams:value*1000,notes:"Aurin"}})
      });
      google = await response.json().catch(()=>({}));
      if (!response.ok) { console.error("Google Health weight write failed", response.status); google = { error: response.status }; }
    } catch (error) { console.error("Google Health weight write failed", error.message); google = { error: error.message }; }
  }
  await savePoint(env,"manual","weight",{value_kg:value,source:"manual",google_operation:google},value,"kg",at,at,at,"manual-weight:"+date);
  // Intervals.icu gets it right away too (unless weight is left out in
  // Synchronizace); the hourly weight sync retries a failure.
  let intervals = null;
  if (env.INTERVALS_API_KEY && healthAllowed(await readSyncPrefs(env.DB, env.USER_ID, "intervals"), "weight")) {
    try { await writeIntervalsWeight(env, date, value); intervals = "ok"; }
    catch (error) { console.error("Intervals weight write failed", error.message); intervals = "error"; }
  }
  return Response.json({status:"ok",date,kg:value,google,intervals});
}

// ======================================================
// CONFIGURATION
// ======================================================

const CONFIG = {
  weightDays: 30,
  activityDays: 365,
  plannedDaysAhead: 7,

  // The rest-day baseline, weekly goal and target weight are personal: see
  // energyBaseline in energy-profile.js.
  preRideWindowHours: 2,
  fluidMlPerHour: 700,

  maxCalorieTarget: 3800,

  // Daily macro targets are derived from the calorie target rather than
  // using a hard-coded carbohydrate number. This keeps carbs responsive
  // to training load and the current calorie target.
  fatGramsPerKg: 0.8,
  defaultDailyCarbGramsPerKg: 3.0,
  trainingDailyCarbGramsPerKg: 4.0,
  enduranceDailyCarbGramsPerKg: 5.0,
  postRideCarbPriority: 1.35,
  postRideFatPenalty: 0.65,
  recipeOvershootTolerance: 1.25
};


// ======================================================
// DATE HELPERS
// ======================================================

function dateDaysAgo(days) {
  const p = localToday().split("-");

  const d = new Date(
    Date.UTC(
      Number(p[0]),
      Number(p[1]) - 1,
      Number(p[2]) - days
    )
  );

  return d.toISOString().slice(0, 10);
}


function dateDaysFromNow(days) {
  const p = localToday().split("-");

  const d = new Date(
    Date.UTC(
      Number(p[0]),
      Number(p[1]) - 1,
      Number(p[2]) + days
    )
  );

  return d.toISOString().slice(0, 10);
}

function dateDaysFromDate(date, days) {
  const p = String(date).slice(0, 10).split("-");
  const d = new Date(Date.UTC(
    Number(p[0]),
    Number(p[1]) - 1,
    Number(p[2]) + Number(days)
  ));
  return d.toISOString().slice(0, 10);
}



function dateOnly(value) {
  if (!value) {
    return null;
  }

  return String(value).slice(0, 10);
}


function hoursBetween(start, end) {
  if (!start || !end) {
    return null;
  }

  const a = new Date(start).getTime();
  const b = new Date(end).getTime();

  if (
    Number.isNaN(a) ||
    Number.isNaN(b)
  ) {
    return null;
  }

  return Math.max(
    0,
    (b - a) / 3600000
  );
}


// ======================================================
// GOOGLE AUTH
// ======================================================

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error?.name === "AbortError") throw new Error(`Request timeout after ${timeoutMs} ms`);
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

// Google's 5xx (the data's 503, the token's "internal_failure") is asked once more (outage-retry.js).
const googleFetch = (url, options, timeoutMs) => againAfterOutage(() => fetchWithTimeout(url, options, timeoutMs));

// An access token for the given scopes (Google Health by default, with weight
// writing when the user granted it).
export async function googleToken(env, scopes = healthScopes(env)) {
  // Without a connection Google would only answer "missing refresh_token".
  if (!env.GOOGLE_REFRESH_TOKEN) throw new Error(L("Google Health není připojené.", "Google Health isn't connected."));
  if (!scopes.length) throw new Error(L("Aurin nemá od Googlu povolená žádná data. Povol je v Nastavení → Zdroje dat → Google Health.", "Aurin has no access to your Google Health data. Allow it in Settings → Data sources → Google Health."));
  const response = await googleFetch(
    "https://oauth2.googleapis.com/token",

    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        refresh_token: env.GOOGLE_REFRESH_TOKEN,
        grant_type: "refresh_token",
        // Health rejects unrelated scopes on a shared refresh token.
        // Request only previously consented scopes for one API at a time.
        scope: scopes.join(" ")
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    // A revoked or expired grant asks the user to connect Google again (connection-health.js).
    if (isGoogleAuthFailure(data)) await markConnectionBroken(env, "google", data.error_description || data.error);
    if (data?.error === "invalid_grant") {
      // The user's own grant (the owner's legacy secret only without one): only connecting again helps.
      throw new Error(L("Přístup ke Google Health vypršel nebo byl odebrán. Připoj Google Health znovu v Aurinu: Nastavení → Zdroje dat.", "Google Health access expired or was revoked. Connect Google Health again in Aurin: Settings → Data sources."));
    }
    throw new Error("Google OAuth error: " + JSON.stringify(data));
  }

  await markConnectionOk(env, "google");
  return data.access_token;
}


// ======================================================
// INTERVALS AUTH
// ======================================================

function intervalsAuth(env) {
  if (!env.INTERVALS_API_KEY) {
    throw new Error(
      "INTERVALS_API_KEY is not configured"
    );
  }

  return intervalsAuthorization(env.INTERVALS_API_KEY);
}


async function intervalsGet(
  env,
  path
) {
  const response = await againAfterOutage(() => intervalsFetch(env)(
    "https://intervals.icu/api/v1" +
    path,
    {
      signal: AbortSignal.timeout(15000),
      headers: {
        "Authorization":
          intervalsAuth(env),

        "Accept":
          "application/json"
      }
    }
  ));

  const text =
    await response.text();

  let data;

  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }

  if (!response.ok) {
    // A refused key or token asks the user to connect Intervals.icu again (connection-health.js).
    if (isIntervalsAuthFailure(response.status)) await markConnectionBroken(env, "intervals", "Intervals.icu HTTP " + response.status);
    throw new Error(
      "Intervals.icu HTTP " +
      response.status +
      " (import)"
    );
  }

  await markConnectionOk(env, "intervals");
  return data;
}


// ======================================================
// GOOGLE SYNC STATUS
// ======================================================
async function ensureSyncStatusTable(env) {
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS sync_status (user_id INTEGER NOT NULL, sync_name TEXT NOT NULL, status TEXT NOT NULL, started_at TEXT, finished_at TEXT, details_json TEXT, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, sync_name))').run();
}

async function setGoogleSyncStatus(env, status, details = null) {
  await ensureSyncStatusTable(env);
  await env.DB.prepare('INSERT INTO sync_status (user_id, sync_name, status, started_at, finished_at, details_json, updated_at) VALUES (?, \'google\', ?, ?, ?, ?, CURRENT_TIMESTAMP) ON CONFLICT(user_id, sync_name) DO UPDATE SET status = excluded.status, started_at = COALESCE(excluded.started_at, sync_status.started_at), finished_at = excluded.finished_at, details_json = excluded.details_json, updated_at = CURRENT_TIMESTAMP')
    .bind(env.USER_ID, status, details?.started_at || null, details?.finished_at || null, details ? JSON.stringify(details) : null).run();
  // Only the import a connection or "Sync everything" started (startGoogleSync
  // initial) answers for initial_google: a nightly run that one Google outage
  // left partial made every "Sync everything" the next day read the whole
  // history again (~25 min of "syncing", 2026-11-06).
  if(details?.initial&&['completed','partial','error'].includes(status))await env.DB.prepare("UPDATE sync_status SET status=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND sync_name='initial_google'").bind(status==='completed'?'done':status,env.USER_ID).run();
}

async function googleSyncStatus(env) {
  await ensureSyncStatusTable(env);
  const row = await env.DB.prepare('SELECT sync_name, status, started_at, finished_at, details_json, updated_at FROM sync_status WHERE user_id = ? AND sync_name = \'google\'').bind(env.USER_ID).first();
  if (!row) return Response.json({ status: 'idle', source: 'google' }, { headers: { 'Cache-Control': 'no-store' } });
  let details = null;
  try { details = row.details_json ? JSON.parse(row.details_json) : null; } catch {}
  return Response.json({ status: row.status, source: 'google', started_at: row.started_at, finished_at: row.finished_at, updated_at: row.updated_at, details }, { headers: { 'Cache-Control': 'no-store' } });
}

// ======================================================
// DATABASE
// ======================================================

async function savePoint(
  env,
  source,
  type,
  payload,
  value = null,
  unit = null,
  sampleTime = null,
  startTime = null,
  endTime = null,
  externalId = null
) {
  const id = externalId || payload.name || `${type}:${sampleTime || startTime || crypto.randomUUID()}`;
  await pointStatement(env, source, type, payload, value, unit, sampleTime, startTime, endTime, id).run();
  return id;
}

function pointStatement(env, source, type, payload, value = null, unit = null, sampleTime = null, startTime = null, endTime = null, externalId = null) {
  const id =
    externalId ||
    payload.name ||
    `${type}:${sampleTime || startTime || crypto.randomUUID()}`;

  return env.DB
    .prepare(
      `INSERT INTO health_datapoints (
        user_id,
        source_family,
        data_type,
        external_id,
        sample_time,
        start_time,
        end_time,
        value_numeric,
        value_unit,
        payload_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (
        user_id,
        source_family,
        data_type,
        external_id
      )
      DO UPDATE SET
        sample_time = excluded.sample_time,
        start_time = excluded.start_time,
        end_time = excluded.end_time,
        value_numeric = excluded.value_numeric,
        value_unit = excluded.value_unit,
        ${KEEP_TYPE_SQL},
        updated_at = CURRENT_TIMESTAMP
      WHERE health_datapoints.sample_time IS NOT excluded.sample_time
        OR health_datapoints.start_time IS NOT excluded.start_time
        OR health_datapoints.end_time IS NOT excluded.end_time
        OR health_datapoints.value_numeric IS NOT excluded.value_numeric
        OR health_datapoints.value_unit IS NOT excluded.value_unit
        OR health_datapoints.payload_json IS NOT excluded.payload_json`
    )
    .bind(
      env.USER_ID,
      source,
      type,
      id,
      sampleTime,
      startTime,
      endTime,
      value,
      unit,
      healthPointJson(payload)
    );
}


// ======================================================
// GOOGLE NUTRITION API
// ======================================================

async function googleNutritionList(token, startDate, endDate) {
  const cutoffStart = new Date(startDate + "T00:00:00Z").getTime();
  const cutoffEnd = new Date(endDate + "T00:00:00Z").getTime();
  const all = [];
  let pageToken = null;

  for (let page = 0; page < 50; page++) {
    const params = new URLSearchParams();
    params.set("pageSize", "1000");
    if (pageToken) params.set("pageToken", pageToken);

    const response = await fetch(
      `https://health.googleapis.com/v4/users/me/dataTypes/nutrition-log/dataPoints?${params.toString()}`,
      {
        headers: {
          Authorization: "Bearer " + token,
          Accept: "application/json"
        }
      }
    );

    const data = await response.json();
    if (!response.ok) {
      throw new Error(
        `nutrition-log HTTP ${response.status}: ` + JSON.stringify(data)
      );
    }

    const points = data.dataPoints || [];
    for (const point of points) {
      const start = point?.nutritionLog?.interval?.startTime;
      const time = start ? new Date(start).getTime() : NaN;
      if (Number.isFinite(time) && time >= cutoffStart && time < cutoffEnd) {
        all.push(point);
      }
    }

    const times = points
      .map(point => point?.nutritionLog?.interval?.startTime)
      .map(value => value ? new Date(value).getTime() : NaN)
      .filter(Number.isFinite);

    if (times.length && Math.max(...times) < cutoffStart) break;

    pageToken = data.nextPageToken || null;
    if (!pageToken) break;
  }

  return all;
}

async function healthNutrition(env, url) {
  const end = url.searchParams.get("end") || dateDaysFromNow(1);
  const start = url.searchParams.get("start") || dateDaysAgo(30);
  // Food logged in Google Health is an extra: without Google Health, or
  // without the permission to read food, there is simply nothing from there.
  if (!env.GOOGLE_REFRESH_TOKEN || !hasGoogleScope(env, HEALTH_PERMISSIONS.nutritionRead)) {
    return Response.json({ status: "ok", source: "google-health", data_type: "nutrition-log", connected: Boolean(env.GOOGLE_REFRESH_TOKEN), permission: false, start, end, count: 0, records: [] });
  }
  try {
    const token = await googleToken(env);
    const points = await googleNutritionList(token, start, end);
    const records = points.map(point => {
      const log = point?.nutritionLog || {};
      const nutrients = Object.fromEntries(
        (log.nutrients || []).map(item => [
          String(item?.nutrient || "").toLowerCase(),
          Number(item?.quantity?.grams ?? 0)
        ])
      );
      return {
        id: point?.name || null,
        startTime: log?.interval?.startTime || log?.interval?.civilStartTime || null,
        endTime: log?.interval?.endTime || log?.interval?.civilEndTime || null,
        foodDisplayName: log?.foodDisplayName || null,
        mealType: log?.mealType || null,
        kcal: Number(log?.energy?.kcal ?? 0),
        protein_g: Number(nutrients.protein ?? 0),
        carbs_g: Number(log?.totalCarbohydrate?.grams ?? 0),
        fat_g: Number(log?.totalFat?.grams ?? 0),
        serving: Number(log?.serving?.amount ?? 0)
      };
    });

    return Response.json({
      status: "ok",
      source: "google-health",
      data_type: "nutrition-log",
      start,
      end,
      count: records.length,
      records
    });
  } catch (error) {
    return Response.json(
      {
        status: "error",
        source: "google-health",
        data_type: "nutrition-log",
        message: error.message
      },
      { status: 500 }
    );
  }
}

// ======================================================
// GOOGLE VALUE EXTRACTION
// ======================================================

function googleInfo(type, p) {
  let value = null;
  let unit = null;
  let sample = null;
  let start = null;
  let end = null;

  const nestedSession = p[type.replace(/-([a-z])/g, (_, c) => c.toUpperCase())] || null;
  const interval = p.interval || nestedSession?.interval || null;
  if (interval) {
    start = interval.startTime || interval.civilStartTime || null;
    end = interval.endTime || interval.civilEndTime || null;
  }

  const sampleTime=p.sampleTime||nestedSession?.sampleTime;
  if (sampleTime) {
    sample = sampleTime.physicalTime || sampleTime.civilTime || null;
  }

  const daily = [
    "dailyRestingHeartRate",
    "dailyHeartRateVariability",
    "dailyOxygenSaturation",
    "dailyRespiratoryRate",
    "dailyVo2Max",
    "dailyHeartRateZones",
    "dailySleepTemperatureDerivations"
  ];

  for (const name of daily) {
    if (p[name] && p[name].date) {
      const d = p[name].date;
      sample = `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
    }
  }

  const direct = {
    activeEnergyBurned: ["kcal", ["kcal"]],
    steps: ["count", ["count"]],
    distance: ["m", ["meters"]],
    floors: ["count", ["floors"]],
    heartRate: ["bpm", ["bpm"]],
    heartRateVariability: ["ms", ["rmssd"]],
    oxygenSaturation: ["%", ["percentage"]],
    weight: ["kg", ["weightGrams"]],
    bodyFat: ["%", ["percentage"]]
  };

  const camel = type.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const obj = p[camel];
  if (obj) {
    for (const [key, u] of Object.entries(direct)) {
      if (key === camel) {
        const prop = u[1].find(k => obj[k] !== undefined && obj[k] !== null);
        if (prop) {
          value = Number(obj[prop]);
          unit = u[0];
          if (key === "weight") value = value / 1000;
        }
      }
    }
  }

  if (p.activeMinutes?.activeMinutesByActivityLevel) {
    value = p.activeMinutes.activeMinutesByActivityLevel.reduce((sum, x) => sum + Number(x.minutes || 0), 0);
    unit = "min";
  }
  if (p.activeZoneMinutes?.activeZoneMinutes !== undefined) {
    value = Number(p.activeZoneMinutes.activeZoneMinutes);
    unit = "min";
  }
  if (p.sedentaryPeriod?.durationMinutes !== undefined) {
    value = Number(p.sedentaryPeriod.durationMinutes);
    unit = "min";
  }
  if (p.timeInHeartRateZone?.durationMinutes !== undefined) {
    value = Number(p.timeInHeartRateZone.durationMinutes);
    unit = "min";
  }
  if (p.respiratoryRateSleepSummary?.fullSleepStats?.breathsPerMinute !== undefined) {
    value = Number(p.respiratoryRateSleepSummary.fullSleepStats.breathsPerMinute);
    unit = "breaths/min";
  }
  if (p.dailyRestingHeartRate?.beatsPerMinute !== undefined) {
    value = Number(p.dailyRestingHeartRate.beatsPerMinute); unit = "bpm";
  }
  if (p.dailyHeartRateVariability?.averageHeartRateVariabilityMilliseconds !== undefined || p.dailyHeartRateVariability?.rmssd !== undefined) {
    value = Number(p.dailyHeartRateVariability.averageHeartRateVariabilityMilliseconds ?? p.dailyHeartRateVariability.rmssd); unit = "ms";
  }
  if (p.dailyOxygenSaturation?.percentage !== undefined) {
    value = Number(p.dailyOxygenSaturation.percentage); unit = "%";
  }
  if (p.dailySleepTemperatureDerivations?.nightlyTemperatureCelsius !== undefined) {
    value = Number(p.dailySleepTemperatureDerivations.nightlyTemperatureCelsius); unit = "°C";
  }
  if (p.dailyRespiratoryRate?.breathsPerMinute !== undefined) {
    value = Number(p.dailyRespiratoryRate.breathsPerMinute); unit = "breaths/min";
  }
  if (p.dailyVo2Max?.vo2Max !== undefined) {
    value = Number(p.dailyVo2Max.vo2Max); unit = "ml/kg/min";
  }

  return { value, unit, sample, start, end };
}

// ======================================================
// GOOGLE SYNC QUEUE
// ======================================================

// Only the types something reads. Google's minute rows of distance (no value
// read), floors, active minutes, active zone minutes, sedentary periods, the
// oxygen samples and the sleep breathing summary had no reader (the daily oxygen
// and breathing values do) and cost ~8,500 D1 row writes a day per user
// (2026-11-26). Google keeps them: a type comes back here when a feature needs it.
const GOOGLE_SYNC_CONFIGS = [
  ["active-energy-burned", "active_energy_burned", "interval", "google-wearables", 7],
  ["steps", "steps", "interval", "google-wearables", 7],
  // Heart rate is ~36k samples a day, stored as 5-minute rows; the nightly run
  // re-reads only the last 3 days (late watch syncs included) instead of a week:
  // fewer Google pages and D1 reads every night.
  ["heart-rate", "heart_rate", "sample", "google-wearables", 3],
  ["heart-rate-variability", "heart_rate_variability", "sample", "google-wearables", 7],
  ["daily-resting-heart-rate", "daily_resting_heart_rate", "daily", "google-wearables", 30],
  ["daily-heart-rate-variability", "daily_heart_rate_variability", "daily", "google-wearables", 30],
  ["daily-oxygen-saturation", "daily_oxygen_saturation", "daily", "google-wearables", 30],
  ["daily-respiratory-rate", "daily_respiratory_rate", "daily", "google-wearables", 30],
  ["daily-vo2-max", "daily_vo2_max", "daily", "google-wearables", 30],
  ["daily-heart-rate-zones", "daily_heart_rate_zones", "daily", "google-wearables", 30],
  ["daily-sleep-temperature-derivations", "daily_sleep_temperature_derivations", "daily", "google-wearables", 30],
  ["time-in-heart-rate-zone", "time_in_heart_rate_zone", "interval", "google-wearables", 7],
  // Normal app sync only needs the recent sleep history requested by the app.
  // Older sleep history can be backfilled separately without blocking daily sync.
  ["sleep", "sleep", "sleep", "google-wearables", 30],
  ["exercise", "exercise", "exercise", "google-wearables", 90],
  ["weight", "weight", "sample", "google-sources", 365],
  ["body-fat", "body_fat", "sample", "google-sources", 30]
];

// Workouts are read from every Google source, not only the wearables: a walk
// started in the Google Health phone app (with the phone's GPS) is not a
// wearable's. They are stored with the watch's (source_family google-wearables).
const googleSourceFamily = (type, family) => "users/me/dataSourceFamilies/" + (type === "exercise" ? "google-sources" : family);

async function googleReconcilePage(
  token,
  type,
  filterName,
  filterType,
  startDate,
  sourceFamily,
  endDate,
  pageToken = null
) {
  const params = new URLSearchParams();
  params.set("dataSourceFamily", sourceFamily);

  const end = endDate || dateDaysFromNow(1);
  let filter;

  if (filterType === "interval") {
    filter = `${filterName}.interval.start_time >= "${startDate}T00:00:00Z" AND ${filterName}.interval.start_time < "${end}T00:00:00Z"`;
  } else if (filterType === "sample") {
    filter = `${filterName}.sample_time.physical_time >= "${startDate}T00:00:00Z" AND ${filterName}.sample_time.physical_time < "${end}T00:00:00Z"`;
  } else if (filterType === "daily") {
    filter = `${filterName}.date >= "${startDate}" AND ${filterName}.date < "${end}"`;
  } else if (filterType === "exercise") {
    filter = `${filterName}.interval.civil_start_time >= "${startDate}T00:00:00" AND ${filterName}.interval.civil_start_time < "${end}T00:00:00"`;
  } else if (filterType === "sleep") {
    filter = `sleep.interval.civil_end_time >= "${startDate}" AND sleep.interval.civil_end_time < "${end}"`;
  } else {
    throw new Error(`Unsupported Google filter type: ${filterType}`);
  }

  params.set("filter", filter);
  if (pageToken) params.set("pageToken", pageToken);
  params.set('pageSize',filterType==='sleep'||filterType==='exercise'?'25':'500');

  const response = await googleFetch(
    `https://health.googleapis.com/v4/users/me/dataTypes/${type}/dataPoints:reconcile?${params.toString()}`,
    {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json"
      }
    },
    12000
  );

  const data = await response.json();
  if (!response.ok) {
    throw new Error(`${type} HTTP ${response.status}: ` + JSON.stringify(data));
  }

  return {
    dataPoints: data.dataPoints || [],
    nextPageToken: data.nextPageToken || null
  };
}

async function saveGooglePointsBatch(env, family, type, points, { raw = false } = {}) {
  if (!points.length) return 0;
  if (type === "heart-rate" && family === "google-wearables" && !raw) return saveGoogleHeartRateBuckets(env, points);
  // Settings → Synchronizace → Google Health → Stahovat hotové aktivity off.
  if (type === "exercise" && !(await readSyncPrefs(env.DB, env.USER_ID, "google")).pullActivities) return 0;
  // Workouts Aurin itself wrote to Google Health (sync-destinations.js) are already in Aurin.
  if (type === "exercise" && env.GOOGLE_CLIENT_ID) points = points.filter(p => p?.dataSource?.application?.googleWebClientId !== env.GOOGLE_CLIENT_ID);
  if (!points.length) return 0;

  // The recent sync reads the same two days every 5 minutes. D1 bills an upsert
  // that changes nothing as a row written (~250k a day per user, measured on
  // 2026-10-31 with ~140 rows really changed an hour), so the stored rows are
  // read first, ~90 ids a query on the unique index, and only new or changed
  // points are written.
  // Steps, active energy and zone minutes: one row an hour (google-hourly.js).
  let hourly = null, minutePoints = points;
  if (family === "google-wearables" && HOURLY_TYPES[type]) {
    const split = hourlySlots(type, points, point => googleInfo(type, point), await hourlyFrom(env.DB, env.USER_ID));
    hourly = split.hours;
    minutePoints = split.rest;
  }
  const rows = minutePoints.map(point => {
    const i = googleInfo(type, point);
    return { point, i, id: point?.name || `${type}:${i.sample || i.start || crypto.randomUUID()}`, payload: healthPointJson(point) };
  });
  const stored = new Map();
  const ids = [...new Set([...rows.map(r => r.id), ...[...(hourly?.values() || [])].map(entry => hourlyId(type, entry))])];
  const reads = [];
  for (let k = 0; k < ids.length; k += 90) reads.push(env.DB.prepare(`SELECT external_id, sample_time, start_time, end_time, value_numeric, value_unit, payload_json FROM health_datapoints
    WHERE user_id = ? AND source_family = ? AND data_type = ? AND external_id IN (${ids.slice(k, k + 90).map(() => '?').join(',')})`).bind(env.USER_ID, family, type, ...ids.slice(k, k + 90)));
  for (let k = 0; k < reads.length; k += 50) for (const result of await env.DB.batch(reads.slice(k, k + 50))) for (const row of result?.results || []) stored.set(row.external_id, row);
  for (const entry of hourly?.values() || []) rows.push(hourlyRow(type, entry, stored.get(hourlyId(type, entry))?.payload_json));
  if (!rows.length) return 0;
  // As the upsert's own check (IS NOT): a number stored from a numeric string is equal.
  const same = (a, b) => (a ?? null) === (b ?? null) || (typeof a === 'number' && b !== '' && b != null && Number(b) === a);
  const changedRows = rows.filter(({ id, i, payload }) => {
    const old = stored.get(id);
    return !old || !(same(old.sample_time, i.sample) && same(old.start_time, i.start) && same(old.end_time, i.end)
      && same(old.value_numeric, i.value) && same(old.value_unit, i.unit) && old.payload_json === payload);
  });
  if (!changedRows.length) return points.length;

  const { written } = await upsertHealthRows(env.DB, env.USER_ID, family, changedRows.map(({ i, id, payload }) => (
    { data_type: type, external_id: id, sample_time: i.sample, start_time: i.start, end_time: i.end, value_numeric: i.value, value_unit: i.unit, payload_json: payload })));

  // The oldest hour a changed row has: the source choice after it starts there.
  let oldest=null;
  const changed=written.length;
  for(const row of written){
    // The hour, so the summary after the sync rebuilds only the hours written.
    const day=String(row.sample_time||row.start_time||row.end_time||'').slice(0,13);
    if(/^\d{4}-\d{2}-\d{2}(T\d{2})?$/.test(day)&&(!oldest||day<oldest))oldest=day;
  }
  // Days Apple Health already covers keep the Apple rows (apple-health.js).
  // Only when a row changed: the recent sync reads the same two days every
  // 5 minutes, and choosing the source again read ~1 B rows a day for nothing.
  if(changed)await afterGoogleSync(env, type, points, {since:oldest});
  // A changed row on a closed day (a late upload, the nightly look back): the
  // days kept in the cache (api-cache.js closedDay) are read again.
  // A workout of any day too: the day's activity marks it done (entrypoint.js pickBase), as after an Apple Health one.
  if(changed&&(['exercise','activity'].includes(type)||oldest&&closedDay(/T\d{2}$/.test(oldest)?localDate(oldest+':00:00Z'):oldest,localToday())))await bumpCacheVersion(env.DB);
  return points.length;
}
// Google heart rate arrives as a sample every few seconds (~36k a day). Written
// one by one and deleted a week later, that was ~360k rows written a day per user
// with the indexes. The sync stores it as the 5-minute rows the charts read
// (heart-rate-compaction.js); only a workout's own minutes keep every sample
// (workoutHeartRate). A bucket written again (the nightly run re-reads 3 days) is
// joined when a page boundary split it (the sample times do not overlap), and
// replaced only by one that spans all its samples and has more of them (late
// samples) or another min or max: a part of the bucket from another page cut
// never replaces the whole. Unchanged buckets are not written.
const HR_BUCKET_MS=BUCKET_SECONDS*1000;
async function saveGoogleHeartRateBuckets(env, points) {
  const buckets=new Map();
  for(const point of points){
    const t=Date.parse(googleInfo('heart-rate',point).sample||''),v=Number(point?.heartRate?.beatsPerMinute??point?.heartRate?.bpm);
    if(!Number.isFinite(t)||!(v>=20&&v<=250))continue;
    const b=Math.floor(t/HR_BUCKET_MS)*HR_BUCKET_MS,x=buckets.get(b)||{sum:0,n:0,min:v,max:v,first:t,last:t};
    x.sum+=v;x.n++;x.min=Math.min(x.min,v);x.max=Math.max(x.max,v);x.first=Math.min(x.first,t);x.last=Math.max(x.last,t);buckets.set(b,x);
  }
  if(!buckets.size)return 0;
  const iso=ms=>new Date(ms).toISOString().replace('.000Z','Z');
  // From the switch hour on, the 5 minutes go into the hour's row (heart-rate-compaction.js).
  const from=Date.parse(await hourlyFrom(env.DB,env.USER_ID,Date.now(),'google_hr_hourly'));
  const hourly=new Map();
  for(const [b,x] of buckets){if(b<from)continue;buckets.delete(b);const h=Math.floor(b/3600e3)*3600e3;if(!hourly.has(h))hourly.set(h,new Map());hourly.get(h).set((b-h)/HR_BUCKET_MS,x);}
  const bundled=hourly.size?await saveGoogleHeartRateHours(env,hourly):0;
  if(!buckets.size)return bundled;
  const old=k=>`json_extract(health_datapoints.payload_json,'$.${k}')`,neu=k=>`json_extract(excluded.payload_json,'$.${k}')`;
  const apart=`(${neu('first')}>${old('last')} OR ${neu('last')}<${old('first')})`,more=`(${neu('first')}<=${old('first')} AND ${neu('last')}>=${old('last')} AND (${neu('n')}>${old('n')} OR (${neu('n')}=${old('n')} AND (${neu('min')} IS NOT ${old('min')} OR ${neu('max')} IS NOT ${old('max')}))))`;
  const avg=`ROUND((health_datapoints.value_numeric*${old('n')}+excluded.value_numeric*${neu('n')})/(${old('n')}+${neu('n')}),1)`;
  const statements=[...buckets].map(([b,x])=>env.DB.prepare(`INSERT INTO health_datapoints (user_id,source_family,data_type,external_id,sample_time,start_time,end_time,value_numeric,value_unit,payload_json)
    VALUES (?,'google-wearables','${HEART_RATE_BUCKET_TYPE}',?,?,?,?,?,'bpm',?)
    ON CONFLICT (user_id,source_family,data_type,external_id) DO UPDATE SET
      value_numeric=CASE WHEN ${apart} THEN ${avg} ELSE excluded.value_numeric END,
      payload_json=CASE WHEN ${apart} THEN json_object('avg',${avg},'min',MIN(${old('min')},${neu('min')}),'max',MAX(${old('max')},${neu('max')}),'n',${old('n')}+${neu('n')},'first',MIN(${old('first')},${neu('first')}),'last',MAX(${old('last')},${neu('last')})) ELSE excluded.payload_json END,
      updated_at=CURRENT_TIMESTAMP
    WHERE ${apart} OR ${more}`)
    .bind(env.USER_ID,'hr5:'+b/1000,iso(b),iso(b),iso(b+HR_BUCKET_MS),Math.round(x.sum/x.n*10)/10,JSON.stringify({avg:Math.round(x.sum/x.n*10)/10,min:x.min,max:x.max,n:x.n,first:x.first,last:x.last})));
  let changed=bundled;
  for(let i=0;i<statements.length;i+=50)for(const r of await env.DB.batch(statements.slice(i,i+50)))changed+=Number(r?.meta?.changes||0);
  return changed;
}
// The hours' rows: each stored 5 minutes merged with the new one as the 5-minute
// rows are above (joined when a page cut split it, replaced by one that spans it
// with more samples or another min or max), written only when one changed.
async function saveGoogleHeartRateHours(env, hours) {
  const iso=ms=>new Date(ms).toISOString().replace('.000Z','Z'),id=h=>'hr5h:'+h/1000,ids=[...hours.keys()].map(id),stored=new Map();
  for(let i=0;i<ids.length;i+=90){
    const chunk=ids.slice(i,i+90);
    const rows=(await env.DB.prepare(`SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family='google-wearables' AND data_type='${HEART_RATE_BUNDLE_TYPE}' AND external_id IN (${chunk.map(()=>'?').join(',')})`).bind(env.USER_ID,...chunk).all()).results||[];
    for(const r of rows)stored.set(r.external_id,r.payload_json);
  }
  const statements=[];
  for(const [h,slots] of hours){
    const text=stored.get(id(h));
    let had=null;try{had=JSON.parse(text||'{}').b;}catch{/* written again */}
    const b=Array.isArray(had)&&had.length===12?[...had]:Array(12).fill(null);
    let changed=false;
    for(const [k,x] of slots){
      const o=b[k],avg=Math.round(x.sum/x.n*10)/10,neu={avg,min:x.min,max:x.max,n:x.n,first:x.first,last:x.last};
      if(!o){b[k]=neu;changed=true;continue;}
      if(neu.first>o.last||neu.last<o.first){const n=o.n+neu.n;b[k]={avg:Math.round((o.avg*o.n+avg*neu.n)/n*10)/10,min:Math.min(o.min,neu.min),max:Math.max(o.max,neu.max),n,first:Math.min(o.first,neu.first),last:Math.max(o.last,neu.last)};changed=true;}
      else if(neu.first<=o.first&&neu.last>=o.last&&(neu.n>o.n||(neu.n===o.n&&(neu.min!==o.min||neu.max!==o.max)))){b[k]=neu;changed=true;}
    }
    if(!changed)continue;
    const n=b.reduce((s,x)=>s+(x?x.n:0),0),value=Math.round(b.reduce((s,x)=>s+(x?x.avg*x.n:0),0)/n*10)/10;
    // Only over the row as it was read: a sync writing the same hour at once is
    // not overwritten, and the hour is merged again on the next sync that reads it.
    statements.push(text==null
      ?env.DB.prepare(`INSERT INTO health_datapoints (user_id,source_family,data_type,external_id,sample_time,start_time,end_time,value_numeric,value_unit,payload_json)
        VALUES (?,'google-wearables','${HEART_RATE_BUNDLE_TYPE}',?,?,?,?,?,'bpm',?) ON CONFLICT (user_id,source_family,data_type,external_id) DO NOTHING`)
        .bind(env.USER_ID,id(h),iso(h),iso(h),iso(h+3600e3),value,JSON.stringify({b}))
      :env.DB.prepare(`UPDATE health_datapoints SET value_numeric=?,payload_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND source_family='google-wearables' AND data_type='${HEART_RATE_BUNDLE_TYPE}' AND external_id=? AND payload_json=?`)
        .bind(value,JSON.stringify({b}),env.USER_ID,id(h),text));
  }
  let changed=0;
  for(let i=0;i<statements.length;i+=50)for(const r of await env.DB.batch(statements.slice(i,i+50)))changed+=Number(r?.meta?.changes||0);
  return changed;
}

// A workout changed in Google Health a few days later (a run that was a walk)
// comes through: workouts are read a week back, the rest two days. The minutes
// in heart-rate zones come with them, so today's active zone minutes and the
// day's strain do not wait for the nightly run (Monday's week stayed at 0).
const RECENT_EXERCISE_DAYS=7;
async function syncGoogleRecent(env){
  env.READ_OFF=await readReadOff(env.DB,env.USER_ID);
  const token=await googleToken(env),wanted=['sleep','daily-heart-rate-variability','daily-resting-heart-rate','steps','active-energy-burned','time-in-heart-rate-zone','exercise','weight'],configs=GOOGLE_SYNC_CONFIGS.filter(c=>wanted.includes(c[0])).map(c=>c[0]==='weight'?['weight','weight','sample','all-sources',2]:c);
  const results=await Promise.all(configs.map(async([type,filter,typeFilter,family])=>{let pageToken=null,saved=0;if(!googleTypeAllowed(env,type))return{type,saved,status:'skipped'};try{for(let i=0;i<8;i++){const page=await googleReconcilePage(token,type,filter,typeFilter,dateDaysAgo(type==='exercise'?RECENT_EXERCISE_DAYS:2),googleSourceFamily(type,family),dateDaysFromNow(1),pageToken);saved+=await saveGooglePointsBatch(env,family,type,page.dataPoints);pageToken=page.nextPageToken;if(!pageToken)break;}return{type,saved,status:pageToken?'partial':'ok'};}catch(error){return{type,saved,status:skippedForPermission(env,error)?'skipped':'error',message:error.message};}}));
  // Food and drinks other apps logged in Google Health (google-food.js).
  if(googleTypeAllowed(env,'food'))results.push(await importGoogleFood(env,{token}).then(r=>({type:'food',...r}),error=>({type:'food',status:skippedForPermission(env,error)?'skipped':'error',message:error.message})));
  // A fresh workout's heart rate now, not with the nightly run (workoutHeartRate).
  if(googleTypeAllowed(env,'heart-rate'))results.push(await workoutHeartRate(env,token).then(saved=>({type:'workout-heart-rate',saved,status:'ok'}),error=>({type:'workout-heart-rate',status:skippedForPermission(env,error)?'skipped':'error',message:error.message})));
  // Data the user did not give permission for is not a failure.
  const result={status:results.some(r=>r.status!=='ok'&&r.status!=='skipped')?'partial':'ok',results};
  // Which device counts, for every type the pages above changed, once (flushGoogleSync).
  await flushGoogleSync(env);
  if(results.some(r=>r.type==='exercise'&&r.saved>0))await matchActivities(env,{days:14}).catch(error=>console.error('Activity matching failed',error.message));
  await ensureSyncStatusTable(env);
  await env.DB.prepare("INSERT INTO sync_status(user_id,sync_name,status,details_json,updated_at) VALUES(?,'google_recent',?,?,datetime('now')) ON CONFLICT(user_id,sync_name) DO UPDATE SET status=excluded.status,details_json=excluded.details_json,updated_at=excluded.updated_at").bind(env.USER_ID,result.status,JSON.stringify(result)).run();
  return result;
}

// The nightly run stores heart rate as 5-minute rows only (saveGoogleHeartRateBuckets).
// A workout's own minutes keep 5-second averages, for its curve, zones and
// recovery: one row a workout (WORKOUT_HEART_RATE_TYPE), kept as long as the
// workout. Every sample as its own row, deleted after a week, was ~14,000 D1 row
// writes a day per Google user, and the zones of a workout older than a week were
// then counted from 5-minute averages (2026-11-26). For workouts that ended in the
// last 6 hours without enough of them they are read here; the watch's samples may
// reach Google later, so it is tried again each run. A workout that reaches Google
// later than that keeps the 5-minute rows only.
const WORKOUT_HR_HOURS=6,WORKOUT_HR_MAX=3;
export async function workoutHeartRate(env,token,fetchImpl=fetch){
  const since=new Date(Date.now()-WORKOUT_HR_HOURS*3600e3).toISOString().replace(/\.\d{3}Z$/,'Z');
  // The start bounds the index read (workouts over 6 hours are skipped below):
  // by the end alone every Google workout of the user was read, every 5 minutes.
  const from=new Date(Date.now()-2*WORKOUT_HR_HOURS*3600e3).toISOString().replace(/\.\d{3}Z$/,'Z');
  const rows=(await env.DB.prepare("SELECT start_time,end_time FROM health_datapoints WHERE user_id=? AND source_family='google-wearables' AND data_type='exercise' AND start_time>=? AND end_time>=? AND COALESCE(record_role,'')!='duplicate' ORDER BY end_time DESC LIMIT ?").bind(env.USER_ID,from,since,WORKOUT_HR_MAX).all()).results||[];
  const step=WORKOUT_HEART_RATE_STEP;
  let saved=0;
  for(const r of rows){
    const start=Date.parse(r.start_time),end=Date.parse(r.end_time);
    if(!(end>start)||end-start>6*3600e3)continue;
    const iso=ms=>new Date(ms).toISOString().replace(/\.\d{3}Z$/,'Z'),id='hrw:'+iso(start);
    const stored=await env.DB.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=? AND source_family='google-wearables' AND data_type=? AND external_id=?").bind(env.USER_ID,WORKOUT_HEART_RATE_TYPE,id).first();
    const points=p=>{try{return(JSON.parse(p||'{}').bpm||[]).filter(v=>v!=null).length;}catch{return 0;}};
    // About one value a minute is enough for the chart and the zones.
    if(points(stored?.payload_json)>=(end-start)/60e3)continue;
    const t0=Math.floor(start/1000),bins=Array.from({length:Math.ceil((end-start)/1000/step)},()=>[0,0]);
    // A 6-hour workout at a sample a second is ~22 pages of 1,000.
    let pageToken=null;
    for(let i=0;i<25;i++){
      const params=new URLSearchParams({dataSourceFamily:'users/me/dataSourceFamilies/google-wearables',filter:`heart_rate.sample_time.physical_time >= "${iso(start)}" AND heart_rate.sample_time.physical_time < "${iso(end)}"`,pageSize:'1000'});
      if(pageToken)params.set('pageToken',pageToken);
      const response=await fetchImpl('https://health.googleapis.com/v4/users/me/dataTypes/heart-rate/dataPoints:reconcile?'+params,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(12000)});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error('heart-rate HTTP '+response.status+': '+JSON.stringify(data).slice(0,200));
      for(const point of data.dataPoints||[]){
        const t=Date.parse(googleInfo('heart-rate',point).sample||''),v=Number(point?.heartRate?.beatsPerMinute??point?.heartRate?.bpm),k=Math.floor((t/1000-t0)/step);
        if(!(v>=20&&v<=250)||!(k>=0&&k<bins.length))continue;
        bins[k][0]+=v;bins[k][1]++;
      }
      pageToken=data.nextPageToken||null;
      if(!pageToken)break;
    }
    const bpm=bins.map(([sum,n])=>n?Math.round(sum/n):null),payload=JSON.stringify({t0,step,bpm}),count=bpm.filter(v=>v!=null).length;
    if(count<=points(stored?.payload_json))continue;
    await env.DB.prepare(`INSERT INTO health_datapoints (user_id,source_family,data_type,external_id,sample_time,start_time,end_time,value_numeric,value_unit,payload_json)
      VALUES (?,'google-wearables',?,?,NULL,?,?,?,'bpm',?) ON CONFLICT (user_id,source_family,data_type,external_id) DO UPDATE SET value_numeric=excluded.value_numeric,payload_json=excluded.payload_json,updated_at=CURRENT_TIMESTAMP`)
      .bind(env.USER_ID,WORKOUT_HEART_RATE_TYPE,id,iso(start),iso(end),Math.round(bpm.reduce((s,v)=>s+(v||0),0)/count),payload).run();
    saved+=count;
  }
  return saved;
}

async function readGoogleSyncState(env) {
  await ensureSyncStatusTable(env);
  const row = await env.DB.prepare(
    "SELECT status, started_at, finished_at, details_json, updated_at FROM sync_status WHERE user_id = ? AND sync_name = 'google'"
  ).bind(env.USER_ID).first();

  if (!row) return null;

  let details = {};
  try {
    details = row.details_json ? JSON.parse(row.details_json) : {};
  } catch {}

  return { ...row, details };
}

async function startGoogleSync(env, { initial = false } = {}) {
  const current = await readGoogleSyncState(env);
  const now = new Date().toISOString();

  // Do not start a second job on top of a healthy running job.
  if (current?.status === "running") {
    const updated = current.updated_at ? new Date(current.updated_at + "Z").getTime() : 0;
    if (updated && Date.now() - updated < 10 * 60 * 1000) {
      return { started: false, details: current.details };
    }
  }

  const details = {
    started_at: now,
    finished_at: null,
    config_index: 0,
    page_token: null,
    completed_configs: 0,
    total_configs: GOOGLE_SYNC_CONFIGS.length,
    current: GOOGLE_SYNC_CONFIGS[0]?.[0] || null,
    results: [],
    ...(initial ? { initial: true } : {})
  };

  await setGoogleSyncStatus(env, "running", details);
  return { started: true, details };
}

// The source choice for what the pages changed runs once at the end (flushGoogleSync).
async function processGoogleSyncBatch(env) {
  try { return await processGoogleSyncPages(env); } finally { await flushGoogleSync(env); }
}
async function processGoogleSyncPages(env) {
  let processed = 0;

  while (processed < 5) {
    const state = await readGoogleSyncState(env);
    if (!state || state.status !== "running") return { status: processed ? "running" : "idle" };
    // Types switched off in Zdroje dat are skipped (googleTypeAllowed); read only while a sync runs.
    env.READ_OFF ??= await readReadOff(env.DB, env.USER_ID);

    const details = state.details || {};
    let configIndex = Number(details.config_index || 0);
    let pageToken = details.page_token || null;
    const results = Array.isArray(details.results) ? details.results : [];

    if (configIndex >= GOOGLE_SYNC_CONFIGS.length) {
      const finishedAt = new Date().toISOString();
      const finalStatus = results.some(x => x.status === "error") ? "partial" : "completed";
      await setGoogleSyncStatus(env, finalStatus, {
        ...details,
        finished_at: finishedAt,
        current: null,
        page_token: null,
        completed_configs: GOOGLE_SYNC_CONFIGS.length
      });
      return { status: finalStatus, details };
    }

    const [type, filterName, filterType, family, days] = GOOGLE_SYNC_CONFIGS[configIndex];

    try {
      // A data type the user did not give permission for is skipped, not failed.
      const allowed = googleTypeAllowed(env, type);
      const page = allowed ? await googleReconcilePage(
        await googleToken(env),
        type,
        filterName,
        filterType,
        dateDaysAgo(days),
        googleSourceFamily(type, family),
        dateDaysFromNow(1),
        pageToken
      ) : { dataPoints: [], nextPageToken: null };

      const saved = allowed ? await saveGooglePointsBatch(env, family, type, page.dataPoints) : 0;
      const existing = results.find(x => x.data_type === type);
      const status = !allowed ? "skipped" : page.nextPageToken ? "partial" : "ok";

      if (existing) {
        existing.records_found = Number(existing.records_found || 0) + page.dataPoints.length;
        existing.records_saved = Number(existing.records_saved || 0) + saved;
        existing.pages = Number(existing.pages || 0) + 1;
        existing.status = status;
      } else {
        results.push({
          data_type: type,
          records_found: page.dataPoints.length,
          records_saved: saved,
          pages: allowed ? 1 : 0,
          status
        });
      }

      if (page.nextPageToken) {
        details.page_token = page.nextPageToken;
        details.config_index = configIndex;
        details.completed_configs = configIndex;
        details.current = type;
      } else {
        configIndex += 1;
        details.config_index = configIndex;
        details.page_token = null;
        details.completed_configs = configIndex;
        details.current = GOOGLE_SYNC_CONFIGS[configIndex]?.[0] || null;
      }

      details.results = results;
      details.updated_at = new Date().toISOString();

      if (configIndex >= GOOGLE_SYNC_CONFIGS.length && !page.nextPageToken) {
        const finishedAt = new Date().toISOString();
        const finalStatus = results.some(x => x.status === "error") ? "partial" : "completed";
        await setGoogleSyncStatus(env, finalStatus, {
          ...details,
          finished_at: finishedAt,
          current: null,
          page_token: null
        });
        return { status: finalStatus, details };
      }

      await setGoogleSyncStatus(env, "running", details);
      processed += 1;
      if (processed >= 5) return { status: "running", details };
    } catch (error) {
      const message = error?.message || String(error);
      results.push({
        data_type: type,
        records_found: 0,
        records_saved: 0,
        pages: 0,
        status: skippedForPermission(env, error) ? "skipped" : "error",
        message
      });

      configIndex += 1;
      details.config_index = configIndex;
      details.page_token = null;
      details.completed_configs = configIndex;
      details.current = GOOGLE_SYNC_CONFIGS[configIndex]?.[0] || null;
      details.results = results;
      details.last_error = { data_type: type, message, at: new Date().toISOString() };

      await setGoogleSyncStatus(env, "running", details);
      processed += 1;
      if (processed >= 2) return { status: "running", details };
    }
  }
}

// ======================================================
// INTERVALS COMPLETED ACTIVITIES
// ======================================================

function activityNumber(
  a,
  names
) {
  for (const n of names) {
    if (
      a[n] !== undefined &&
      a[n] !== null &&
      !Number.isNaN(Number(a[n]))
    ) {
      return Number(a[n]);
    }
  }

  return null;
}


function activityStart(a) {
  return (
    a.start_date_local ||
    a.start_date ||
    null
  );
}


function activityEnd(a) {
  return (
    a.end_date_local ||
    a.end_date ||
    null
  );
}


// Activities deleted in Intervals.icu: their rows go, and a watch's copy
// paired with one (matchActivities) counts on its own again.
async function removeIntervalsActivities(env, externalIds) {
  const statements = [];
  for (let i = 0; i < externalIds.length; i += 50) {
    const ids = externalIds.slice(i, i + 50), marks = ids.map(() => "?").join(",");
    statements.push(
      env.DB.prepare(`DELETE FROM health_datapoints WHERE user_id = ? AND source_family = 'intervals' AND data_type = 'activity' AND external_id IN (${marks})`).bind(env.USER_ID, ...ids),
      // Only workouts pair with an activity (matchActivities), so the copies are
      // looked for among them: by source and type the index finds them, where
      // matched_activity_id alone went through every row the user has (1.37 M
      // rows read for one removal on 2026-10-30).
      env.DB.prepare(`UPDATE health_datapoints SET record_role = 'primary', matched_activity_id = NULL, match_confidence = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise')
          AND matched_activity_id IN (${marks})`).bind(env.USER_ID, ...ids.map(id => "intervals:" + id))
    );
  }
  if (statements.length) await env.DB.batch(statements);
  return externalIds.length;
}

// deleted: the ids an ACTIVITY_DELETED webhook named (intervals-webhook.js).
// window: {oldest, newest} instead of the last activityDays (syncIntervalsHistory).
async function syncIntervalsActivities(env,{activityDays=CONFIG.activityDays,deleted='',window=null}={}) {
  const named = String(deleted || '').split(',').filter(id => /^[a-zA-Z0-9_-]{1,80}$/.test(id)).map(id => 'activity:' + id);
  let removed = named.length ? await removeIntervalsActivities(env, named) : 0;
  const oldest =
    window?.oldest || dateDaysAgo(
      activityDays
    );

  const newest =
    window?.newest || dateDaysFromNow(1);

  const activities =
    await intervalsGet(
      env,
      `/athlete/0/activities?oldest=${oldest}&newest=${newest}`
    );

  if (!Array.isArray(activities)) throw new Error('Invalid Intervals activity response');
  const statements = [];
  // What the window already has: a note-only answer keeps the stored name and
  // type, and "Synchronizovat znovu" says how many are new (activities_new).
  // By id (the unique index), 90 a query: a stored start may be UTC or local.
  const notes = activities.some(a => a?._note && !a.name && !a.type);
  const ids = [...new Set(activities.filter(a => a?.id != null && a.id !== '').map(a => 'activity:' + String(a.id)))];
  const previous = [];
  for (let i = 0; i < ids.length; i += 90) {
    const part = ids.slice(i, i + 90);
    previous.push(...((await env.DB.prepare(`SELECT external_id${notes ? ",payload_json" : ""} FROM health_datapoints WHERE user_id=? AND source_family='intervals' AND data_type='activity' AND external_id IN (${part.map(() => "?").join(",")})`).bind(env.USER_ID, ...part).all()).results || []));
  }
  const existingById = new Map(previous.map(row => [row.external_id, row]));
  // Activities the app logged and sent there (Synchronizace): the app keeps
  // its own copy, a second one from Intervals.icu would count them twice.
  const sentHere = await sentIntervalsIds(env.DB, env.USER_ID);
  // Settings → Synchronizace → Intervals.icu → Stahovat hotové aktivity off.
  if (!(await readSyncPrefs(env.DB, env.USER_ID, "intervals")).pullActivities) return { activities_found: activities.length, activities_saved: 0, skipped: "off" };

  let saved = 0, added = 0;

  for (const sourceActivity of activities) {
    const id = String(sourceActivity.id);
    if (sentByAurin(sourceActivity) || sentHere.has(id)) {
      const counted = countedStatement(env.DB, env.USER_ID, sentHere.get(id), sourceActivity);
      if (counted) statements.push(counted);
      continue;
    }
    if (!existingById.has("activity:" + id)) added++;
    let a = sourceActivity;
    if (sourceActivity?._note && !sourceActivity.name && !sourceActivity.type) {
      const existing = existingById.get("activity:"+id);
      if (existing?.payload_json) {
        try {
          const previous=JSON.parse(existing.payload_json);
          a={...sourceActivity,name:previous.name||sourceActivity.name,type:previous.type||sourceActivity.type,category:previous.category||sourceActivity.category};
        } catch {}
      }
    }

    statements.push(pointStatement(
      env,
      "intervals",
      "activity",
      a,
      activityNumber(
        a,
        [
          "calories",
          "calories_kcal",
          "icu_calories"
        ]
      ),
      "kcal",
      activityStart(a),
      activityStart(a),
      activityEnd(a),
      `activity:${id}`
    ));

    saved++;
  }

  // A year of activities must not turn into hundreds of sequential D1 calls
  // inside a background request with a limited lifetime.
  for (let i = 0; i < statements.length; i += 50) await env.DB.batch(statements.slice(i, i + 50));

  // Deleted in Intervals.icu: an activity stored for the window that a whole,
  // valid answer no longer has. The window's first day is left out (its
  // start may be stored in UTC), and so are the activities the app sent there.
  // An empty answer deletes nothing: one named by the webhook still goes above.
  if (activities.length && activities.every(a => a && typeof a === 'object' && a.id != null && a.id !== '')) {
    const returned = new Set(activities.map(a => 'activity:' + String(a.id)));
    const stored = (await env.DB.prepare("SELECT external_id FROM health_datapoints WHERE user_id=? AND source_family='intervals' AND data_type='activity' AND start_time>=? AND start_time<?").bind(env.USER_ID, dateDaysFromDate(oldest, 1), newest).all()).results || [];
    const gone = stored.map(row => row.external_id).filter(id => !returned.has(id) && !named.includes(id) && !sentHere.has(String(id).replace(/^activity:/, '')));
    if (gone.length) removed += await removeIntervalsActivities(env, gone);
  }

  // Counts only: the activities themselves are health data, and this result
  // ends up in the public GitHub Actions log of the periodic sync.
  return {
    activities_found:
      activities.length,

    activities_saved:
      saved,

    activities_new:
      added,

    ...(removed ? { activities_removed: removed } : {})
  };
}


// ======================================================
// INTERVALS ACTIVITY HISTORY
// ======================================================
// The sync above keeps the last year. Older activities come one year a run,
// back from where the last run stopped, until three years in a row bring
// nothing: Rekordy → Vše then reaches rides from earlier years
// (fitness-insights.js). The step is kept in sync_status; a reconnect starts
// it again.
export const INTERVALS_HISTORY = 'intervals_history';
const HISTORY_FLOOR = '2000-01-01', HISTORY_EMPTY_YEARS = 3;
async function syncIntervalsHistory(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS sync_status (user_id INTEGER NOT NULL,sync_name TEXT NOT NULL,status TEXT,started_at TEXT,finished_at TEXT,details_json TEXT,updated_at TEXT,PRIMARY KEY(user_id,sync_name))").run();
  const row = await env.DB.prepare("SELECT status,details_json FROM sync_status WHERE user_id=? AND sync_name=?").bind(env.USER_ID, INTERVALS_HISTORY).first();
  let state = {}; try { state = JSON.parse(row?.details_json || '{}') || {}; } catch {}
  if (row?.status === 'done') return { status: 'done', ...state };
  const newest = state.before || dateDaysAgo(CONFIG.activityDays), oldest = dateDaysFromDate(newest, -365);
  const result = await syncIntervalsActivities(env, { window: { oldest, newest } });
  if (result.skipped) return { status: 'skipped', ...result };
  const empty = result.activities_found ? 0 : (state.empty || 0) + 1;
  const done = empty >= HISTORY_EMPTY_YEARS || oldest <= HISTORY_FLOOR;
  const next = { before: oldest, empty, saved: (state.saved || 0) + result.activities_saved };
  await env.DB.prepare("INSERT INTO sync_status(user_id,sync_name,status,finished_at,details_json,updated_at) VALUES(?,?,?,datetime('now'),?,datetime('now')) ON CONFLICT(user_id,sync_name) DO UPDATE SET status=excluded.status,finished_at=excluded.finished_at,details_json=excluded.details_json,updated_at=excluded.updated_at")
    .bind(env.USER_ID, INTERVALS_HISTORY, done ? 'done' : 'running', JSON.stringify(next)).run();
  // The year's activities against the watch's exercises from then.
  if (result.activities_saved) await matchActivities(env).catch(error => console.error('Activity matching failed', error.message));
  return { status: done ? 'done' : 'running', from: oldest, activities_saved: result.activities_saved };
}


// ======================================================
// INTERVALS PLANNED EVENTS
// ======================================================

async function syncIntervalsEvents(env) {
  // Reconcile a small history window as well as upcoming sessions. Intervals is
  // the source of truth: a deleted/rescheduled event must not remain as a
  // phantom plan in the dashboard.
  const oldest = dateDaysAgo(7);
  const newest = dateDaysFromNow(CONFIG.plannedDaysAhead);
  const rangeEnd = dateDaysFromDate(newest, 1);

  const events =
    await intervalsGet(
      env,
      `/athlete/0/events?oldest=${oldest}&newest=${newest}`
    );

  if (!Array.isArray(events)) throw new Error('Invalid Intervals event response');
  const previous=(await env.DB.prepare("SELECT external_id,start_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family='intervals' AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(env.USER_ID,oldest,rangeEnd).all()).results||[];

  const replace = env.DB.prepare(
    `DELETE FROM health_datapoints
     WHERE user_id = ? AND source_family = 'intervals' AND data_type = 'planned-workout'
       AND start_time >= ? AND start_time < ?`
  ).bind(env.USER_ID, oldest, rangeEnd);
  const statements = [];

  let saved = 0, added = 0;
  const known = new Set(previous.map(row => row.external_id));

  const appEvents=await localExportIndex(env.DB,env.USER_ID);
  for (const e of events) {
    if(appEvents.remote.has(String(e.id??e.event_id??''))||appEvents.external.has(e.external_id))continue;
    const id =
      String(
        e.id ||
        e.event_id ||
        crypto.randomUUID()
      );

    const start =
      e.start_date_local ||
      e.start_date ||
      e.date ||
      null;

    const end =
      e.end_date_local ||
      e.end_date ||
      null;

    statements.push(pointStatement(
      env,
      "intervals",
      "planned-workout",
      e,
      null,
      null,
      start,
      start,
      end,
      `planned:${id}`
    ));

    saved++;
    if (!known.has(`planned:${id}`)) added++;
  }

  // Replace atomically so a storage failure preserves the previous calendar.
  await env.DB.batch([replace, ...statements]);

  await reconcileCancelledGymPlans(env.DB, previous, events, dateDaysAgo(0));
  return {
    events_found:
      events.length,

    events_saved:
      saved,

    events_new:
      added,

    reconciled_from:
      oldest
  };
}


// ======================================================
// INTERVALS SYNC
// ======================================================
// options.parts ("activities,planned"): only those, for an Intervals.icu
// webhook that says what changed (intervals-webhook.js).
async function syncIntervals(env,options={}) {
  const jobs = {
    activities: () => syncIntervalsActivities(env,options), planned: () => syncIntervalsEvents(env),
    weight: () => importIntervalsWeights(env,{days:options.activityDays ? CONFIG.weightDays : CONFIG.activityDays})
  };
  const wanted = String(options.parts || '').split(',').filter(name => jobs[name]);
  const names = wanted.length ? wanted : Object.keys(jobs);
  const settled = await Promise.allSettled(names.map(name => jobs[name]()));
  const parts = Object.fromEntries(settled.map((result,i) => [names[i], result.status === 'fulfilled'
    ? result.value : {status:'error',message:result.reason?.message || 'Import failed'}]));
  const failures = settled.filter(r => r.status === 'rejected').length;
  // The new activities against the watch's Google exercises (and back).
  if (names.includes('activities') && settled[names.indexOf('activities')].status === 'fulfilled') await matchActivities(env, { days: 14 }).catch(error => console.error('Activity matching failed', error.message));
  return Response.json({status:failures === names.length ? 'error' : failures ? 'partial' : 'ok',source:'intervals.icu',...parts});
}


// ======================================================
// ACTIVITY MATCHING
// ======================================================

// The same workout from Intervals.icu (or the app) and from the watch in
// Google Health: the copy becomes record_role 'duplicate' (the queries skip
// it) and points to the kept record. See activity-match.js. `days` limits it
// to recent activities (after each sync); without it all are checked again.
export async function matchActivities(env, { days = null } = {}) {
  const since = days ? dateDaysAgo(days + 1) : "0000";
  const rows = (await env.DB.prepare(
    `SELECT source_family, data_type, external_id, start_time, end_time, payload_json, record_role, matched_activity_id
     FROM health_datapoints
     WHERE user_id = ?
     AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise') AND ((source_family IN ('intervals','local','wahoo') AND data_type = 'activity') OR (source_family IN ('google-wearables','apple-health') AND data_type = 'exercise'))
     -- Google copies of Apple Health workouts stay out (apple-health.js).
     AND NOT (source_family = 'google-wearables' AND COALESCE(matched_activity_id,'') = 'apple-health')
     -- Apple Health copies of Google Health workouts too (apple-health.js resolveWorkoutCopies).
     AND NOT (source_family = 'apple-health' AND COALESCE(matched_activity_id,'') = 'google-wearables')
     -- Deleted in Aurin (activity-edits.js): stays hidden, pairs with nothing.
     AND COALESCE(matched_activity_id,'') != 'deleted'
     AND start_time IS NOT NULL AND start_time >= ?
     ORDER BY start_time`
  ).bind(env.USER_ID, since).all()).results || [];
  const key = row => row.source_family + ":" + row.external_id;
  const wanted = new Map();
  // Paired by hand in Zapsat trénink (local-workouts.js): kept as they are,
  // whatever the times or sports say.
  const byKey = new Map(rows.map(row => [key(row), row]));
  const held = new Set();
  for (const row of rows) {
    if (row.source_family !== "local") continue;
    let watch = null;
    try { watch = JSON.parse(row.payload_json || "{}").pairedWith || null; } catch {}
    const copy = watch && byKey.get(watch);
    if (!copy || held.has(copy)) continue;
    held.add(row); held.add(copy);
    wanted.set(copy, { role: "duplicate", matched: key(row) });
    wanted.set(row, { role: "primary", matched: watch });
  }
  // Two watch records merged in the app (workout-merge.js): the one dropped
  // stays a copy of the kept one, which pairs on like any other.
  const merges = heldMerges(rows);
  for (const [dropped, kept] of merges) {
    const copy = byKey.get(dropped);
    if (!copy || held.has(copy) || !byKey.has(kept)) continue;
    held.add(copy);
    wanted.set(copy, { role: "duplicate", matched: kept });
  }
  const pairs = pairSessions(rows.filter(row => !held.has(row)));
  for (const { keep, drop, inside } of pairs) {
    wanted.set(drop, { role: "duplicate", matched: key(keep) });
    if (!inside) wanted.set(keep, { role: "primary", matched: key(drop) });
  }
  const updates = [];
  for (const row of rows) {
    // A pair that no longer holds (a source changed or deleted it) is undone.
    const want = wanted.get(row) || (row.matched_activity_id ? { role: "primary", matched: null } : null);
    if (!want || (row.record_role === want.role && (row.matched_activity_id ?? null) === want.matched)) continue;
    updates.push(env.DB.prepare(
      `UPDATE health_datapoints SET record_role = ?, matched_activity_id = ?, match_confidence = ?, updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND source_family = ? AND data_type = ? AND external_id = ?`
    ).bind(want.role, want.matched, want.matched ? 1 : null, env.USER_ID, row.source_family, row.data_type, row.external_id));
  }
  // A merged copy written again under a new id (workout-merge.js heldMerges):
  // the kept record points to the new one, so deleting it takes both.
  for (const { row, with: copy } of merges.moved) updates.push(env.DB.prepare(
    // A mark still under the old name (activity-type.js mark) moves over whole.
    `UPDATE health_datapoints SET payload_json = json_remove(json_set(payload_json, '$.aurinMerge', json_set(COALESCE(json_extract(payload_json, '$.aurinMerge'), json_extract(payload_json, '$.loadwiseMerge'), '{}'), '$.with', ?)), '$.loadwiseMerge'), updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ? AND source_family = ? AND data_type = ? AND external_id = ?`
  ).bind(copy, env.USER_ID, row.source_family, row.data_type, row.external_id));
  for (let i = 0; i < updates.length; i += 50) await env.DB.batch(updates.slice(i, i + 50));
  return { matched: pairs.length, updated: updates.length };
}


// ======================================================
// WEIGHT
// ======================================================

async function weightHistory(env, days = null) {
  if (Number.isFinite(Number(days)) && Number(days) > 0) {
    const cutoff = dateDaysAgo(Number(days));
    const rows = await env.DB.prepare(`
      SELECT COALESCE(sample_time, start_time, end_time) AS sample_time, value_numeric
      FROM health_datapoints
      WHERE user_id = ?
        AND data_type = 'weight'
        AND value_numeric IS NOT NULL
        AND (record_role IS NULL OR record_role != 'duplicate')
        AND COALESCE(sample_time, start_time, end_time) >= ?
      ORDER BY 1 ASC
    `).bind(env.USER_ID, cutoff).all();
    return rows.results;
  }

  // Some imports keep the time in start_time only; a weight without any time is left out.
  const rows = await env.DB.prepare(`
    SELECT COALESCE(sample_time, start_time, end_time) AS sample_time, value_numeric
    FROM health_datapoints
    WHERE user_id = ?
      AND data_type = 'weight'
      AND value_numeric IS NOT NULL
      AND (record_role IS NULL OR record_role != 'duplicate')
      AND COALESCE(sample_time, start_time, end_time) IS NOT NULL
    ORDER BY 1 ASC
  `).bind(env.USER_ID).all();

  return rows.results;
}


function average(values) {
  if (!values.length) {
    return null;
  }

  return values.reduce(
    (a, b) => a + b,
    0
  ) / values.length;
}


function weightTrend(
  rows,
  days
) {
  const cutoff =
    dateDaysAgo(days);

  const values =
    rows
      .filter(
        r =>
          dateOnly(
            r.sample_time
          ) >= cutoff
      )
      .map(
        r =>
          Number(
            r.value_numeric
          )
      )
      .filter(
        x =>
          !Number.isNaN(x)
      );

  return average(values);
}


// ======================================================
// PLANNED WORKOUT
// ======================================================

function plannedWorkoutInfo(
  payload
) {
  const start =
    payload.start_date_local ||
    payload.start_date ||
    payload.date ||
    null;

  const end =
    payload.end_date_local ||
    payload.end_date ||
    null;

  let duration =
    activityNumber(
      payload,
      [
        "duration",
        "duration_seconds",
        "moving_time",
        "elapsed_time"
      ]
    );

  if (
    duration &&
    duration > 1000
  ) {
    duration =
      duration / 3600;
  }

  if (
    !duration &&
    start &&
    end
  ) {
    duration =
      hoursBetween(
        start,
        end
      );
  }

  if (
    duration &&
    duration > 12
  ) {
    duration =
      duration / 3600;
  }

  const tss =
    activityNumber(
      payload,
      [
        "tss",
        "icu_training_load",
        "planned_tss"
      ]
    );

  const type =
    payload.type ||
    payload.activity_type ||
    payload.category ||
    "";

  const name =
    payload.name ||
    payload.title ||
    payload.description ||
    "";

  const text =
    `${type} ${name}`.toLowerCase();

  const cycling = !otherSport(type) && (
    text.includes("ride") ||
    text.includes("bike") ||
    text.includes("cycling") ||
    text.includes("cycle") ||
    text.includes("gravel") ||
    text.includes("mountain bike"));

  return {
    start,
    end,
    durationHours:
      duration || null,
    tss: tss || null,
    type,
    name,
    // Intervals.icu RACE_A/B/C: the day before a race (fuel-day.js).
    category: payload.category || null,
    // Intervals.icu workout text (steps), used to classify the session.
    description: typeof payload.description === "string" ? payload.description.slice(0, 4000) : null,
    // Indoor or outdoor, and the planned intensity factor, for its kcal (workout-kcal.js).
    tags: Array.isArray(payload.tags) ? payload.tags : null,
    trainer: payload.trainer ?? null,
    intensityFactor: payload.icu_intensity ?? null,
    distanceKm: Number(payload.distance) > 0 ? Number(payload.distance) / 1000 : null,
    cycling
  };
}


// ======================================================
// DAILY ENERGY
// ======================================================

function cyclingKcalPerHour(item) {
  const text = `${item?.type || ""} ${item?.name || ""} ${item?.payload?.type || ""} ${item?.payload?.name || ""}`.toLowerCase();
  // Our agreed planning model: Endurance/Z2 rides = 500 kcal/h;
  // harder/intensity rides = 600 kcal/h.
  return /endurance|z2|recovery|easy/.test(text) ? 500 : 600;
}

function activityIsCycling(activity) {
  const text = `${activity?.type || ""} ${activity?.name || ""} ${activity?.payload?.type || ""} ${activity?.payload?.name || ""}`.toLowerCase();
  return ["ride", "bike", "cycling", "cycle", "gravel", "mountain bike", "mtb", "road cycling", "indoor cycling"].some(x => text.includes(x));
}

// Average heart rate from the exercise summary (also auto-detected walks).
// Google names it averageHeartRateBeatsPerMinute; other spellings are accepted.
export function googleExerciseHeartRate(metrics = {}) {
  const valid = v => Number.isFinite(Number(v)) && Number(v) >= 30 && Number(v) <= 240 ? Math.round(Number(v)) : null;
  for (const key of ["averageHeartRateBeatsPerMinute", "averageHeartRateBpm", "averageHeartRate", "heartRateAverageBpm"]) {
    const v = metrics?.[key]; const value = valid(v && typeof v === "object" ? v.bpm ?? v.value : v);
    if (value != null) return value;
  }
  const key = Object.keys(metrics || {}).find(k => /heart/i.test(k) && /av(era)?g/i.test(k) && !/variab/i.test(k));
  return key ? valid(metrics[key]) : null;
}

// Mean of the stored heart-rate samples inside the activity, when the summary has none.
export function heartRateFromSamples(activity, samples) {
  const start = Date.parse(activity.start), end = Date.parse(activity.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const bpm = r => { if (r.value_numeric != null) return Number(r.value_numeric); try { const h = JSON.parse(r.payload_json || "{}").heartRate || {}; return Number(h.beatsPerMinute ?? h.bpm); } catch { return NaN; } };
  const values = samples.filter(r => { const t = Date.parse(r.sample_time); return t >= start && t <= end; }).map(bpm).filter(v => v >= 30 && v <= 240);
  return values.length >= 3 ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
}

// The same mean computed by the database, one window ({start, end}) each: Google
// stores ~50,000 samples a day, so a capped read of the day's rows would keep only
// the newest hours. The bpm comes from value_numeric or the payload, as above.
const SAMPLE_BPM = `COALESCE(value_numeric, CASE WHEN json_valid(payload_json) THEN CAST(COALESCE(json_extract(payload_json, '$.heartRate.beatsPerMinute'), json_extract(payload_json, '$.heartRate.bpm')) AS REAL) END)`;
const utcSecond = ms => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
export async function heartRateInWindows(db, userId, windows) {
  const spans = windows.map(w => [Date.parse(w.start), Date.parse(w.end)]);
  const asked = spans.map((s, i) => [s, i]).filter(([[start, end]]) => Number.isFinite(start) && Number.isFinite(end) && end > start);
  const out = windows.map(() => null);
  if (!asked.length) return out;
  // Per 5 minutes the samples (a workout's own) or the stored row made of more
  // samples (pickBuckets), weighted by the samples each holds.
  const one = `SELECT ? AS i, raw, (CAST(strftime('%s', sample_time) AS INTEGER) / ${BUCKET_SECONDS}) * ${BUCKET_SECONDS} AS bucket, SUM(bpm * w) / SUM(w) AS avg, SUM(w) AS n
    FROM (SELECT sample_time, ${SAMPLE_BPM} AS bpm, data_type IN ('heart-rate', 'heart_rate') AS raw,
        CASE WHEN data_type IN ('heart-rate', 'heart_rate') THEN 1 ELSE COALESCE(CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.n') END, 1) END AS w
      FROM health_datapoints WHERE user_id = ? AND data_type IN ('heart-rate', 'heart_rate', '${HEART_RATE_BUCKET_TYPE}', '${HEART_RATE_HOUR_TYPE}') AND sample_time >= ? AND sample_time <= ?)
    WHERE bpm BETWEEN 30 AND 240 GROUP BY raw, bucket`;
  // Stored times are RFC 3339 UTC without milliseconds; they compare as text.
  // One statement a window, all in one batch: D1 refuses a UNION ALL of more
  // than a few SELECTs ("too many terms in compound SELECT"), which stopped the
  // nights of two weeks from going to Intervals.icu.
  // With each window the hour rows of its 5 minutes (heart-rate-compaction.js).
  const results = await db.batch(asked.flatMap(([[start, end], i]) => [db.prepare(one).bind(i, userId, utcSecond(start), utcSecond(end)), db.prepare(BUNDLE_QUERY).bind(userId, bundleFrom(utcSecond(start)), utcSecond(end))]));
  asked.forEach(([[start, end], i], k) => {
    const rows = results?.[2 * k]?.results || [];
    // The window's end counts, as above.
    const hours = bundleBuckets(results?.[2 * k + 1]?.results, start, end + 1).filter(r => r.avg >= 30 && r.avg <= 240);
    const parts = pickBuckets(rows.filter(r => Number(r.raw)), [...rows.filter(r => !Number(r.raw)), ...hours]);
    const count = parts.reduce((s, r) => s + Number(r.n), 0);
    if (count >= 3) out[i] = Math.round(parts.reduce((s, r) => s + Number(r.avg) * Number(r.n), 0) / count);
  });
  return out;
}

export function googleExerciseActivity(row) {
  const payload = JSON.parse(row.payload_json || "{}");
  const exercise = payload.exercise || {};
  const metrics = exercise.metricsSummary || {};
  const exerciseType = String(exercise.exerciseType || "EXERCISE");
  // Every watch sport as its Intervals.icu type (activity-type.js), so the row
  // is named "Tenis", not "TENNIS"; one without a sport is a "Workout".
  const type = watchType(exerciseType) || "Workout";
  const name = exercise.displayName || type;
  // Merged with another device's record (workout-merge.js): the time chosen then.
  const span = mergedSpan(payload);
  const activeSeconds = span ? null : String(exercise.activeDuration || "").match(/^([0-9.]+)s$/i);
  const spanHours = hoursBetween(span?.start || row.start_time, span?.end || row.end_time);
  // Google Health sometimes counts only seconds of a phone-tracked walk as
  // active (15 s of a 20 min loop, Petr 2026-10-23): under half the session's
  // span the active time is not believed, and the span stands.
  const activeHours = activeSeconds ? Number(activeSeconds[1]) / 3600 : null;
  const durationHours = activeHours && (ownActiveTime(payload) || !(spanHours > 0 && activeHours < spanHours / 2)) ? activeHours : spanHours;
  // Apple Health workouts written by another app (Google Health) carry the
  // heart rate only as samples ([seconds, bpm]): their mean, so the workout
  // gets a TSS (app-training.js withHeartRateLoad).
  const own = Array.isArray(payload.samples?.heartRate) ? payload.samples.heartRate.map(x => Number(Array.isArray(x) ? x[1] : NaN)).filter(v => v >= 30 && v <= 240) : [];
  const averageHeartRate = googleExerciseHeartRate(metrics) ?? (own.length >= 5 ? Math.round(own.reduce((a, b) => a + b, 0) / own.length) : null);
  // The dashboard reads the Intervals field name for every activity.
  if (averageHeartRate != null && payload.average_heartrate == null) payload.average_heartrate = averageHeartRate;
  return {
    id: row.external_id,
    source: "google-health",
    // google-wearables or apple-health: where the app opens its detail.
    family: row.source_family,
    averageHeartRate,
    type,
    calories: Number(metrics.caloriesKcal || 0),
    start: span?.start || row.start_time,
    end: span?.end || row.end_time,
    durationHours: durationHours || 0,
    pairedEventId: null,
    name,
    // Who recorded it (Aurin, Apple Watch), for the row and the gym detail.
    sources: sourcesOf(row, payload),
    payload
  };
}

function activityIsEndurance(activity) {
  const text = `${activity?.type || ""} ${activity?.name || ""} ${activity?.payload?.type || ""} ${activity?.payload?.name || ""}`.toLowerCase();
  // One-word types too: AlpineSki, BackcountrySki, VirtualRow, VirtualRun.
  return /(run|running|swim|swimming|row|rowing)\b|nordic|ski(ing)?\b|běh|plav/.test(text);
}

function activityIsStrength(activity) {
  const text = `${activity?.type || ""} ${activity?.name || ""} ${activity?.payload?.type || ""} ${activity?.payload?.name || ""}`.toLowerCase();
  return ["weight", "strength", "gym", "lifting", "bodybuilding"].some(x => text.includes(x));
}

// What fuel-day.js needs beside the day's own sessions: what is still planned
// tomorrow and the day after, yesterday's done sessions, and whether the
// week's cap keeps this evening's extra (eveningsKept). One read of the
// planned week (Monday to the Wednesday after) and yesterday's two.
// A workout done, from Intervals.icu, as fuel-day.js takes it.
function intervalsSession(row) {
  try { const p = JSON.parse(row.payload_json || "{}"); return { type: p.type || p.category || "", name: p.name || "", durationHours: (activityNumber(p, ["moving_time", "elapsed_time", "duration_seconds", "duration"]) || 0) / 3600 || hoursBetween(row.start_time, row.end_time), tss: activityNumber(p, ["icu_training_load", "training_load", "tss"]) }; } catch { return null; }
}
async function fuelInputs(env, date, profile = null) {
  const monday = dateDaysFromDate(date, -((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7));
  const yesterday = dateDaysFromDate(date, -1);
  const [planned, done, exercises] = await Promise.all([
    readDay(env.DB, env.USER_ID, "planned", monday, dateDaysFromDate(monday, 9)),
    readDay(env.DB, env.USER_ID, "activities", yesterday, date),
    readDay(env.DB, env.USER_ID, "exercises", dayStartUtc(yesterday), dayStartUtc(date))
  ]);
  const byDate = {};
  for (const row of planned.results || []) {
    let w; try { w = plannedWorkoutInfo(JSON.parse(row.payload_json || "{}")); } catch { continue; }
    const day = String(w.start || row.start_time || "").slice(0, 10);
    (byDate[day] ||= []).push(w);
  }
  if (profile?.eventDate && profile.eventDate >= monday && profile.eventDate <= dateDaysFromDate(monday, 8)) {
    const existing = byDate[profile.eventDate] || [];
    if (!existing.some(w => /\brace\b|\bzavod|race_[abc]/i.test(`${w.name || ""} ${w.type || ""} ${w.category || ""}`))) {
      const race = profileRaceSession(profile, profile.eventDate);
      if (race) (byDate[profile.eventDate] ||= []).push(race);
    }
  }
  const on = d => byDate[d] || [];
  const week = Array.from({ length: 7 }, (_, i) => dateDaysFromDate(monday, i));
  const weekMinutes = week.reduce((sum, d) => sum + on(d).reduce((a, w) => a + Math.round(Number(w.durationHours || 0) * 60), 0), 0);
  const kept = eveningsKept(week.map(d => ({ date: d, ask: dayBefore(on(dateDaysFromDate(d, 1))) })), weekMinutes);
  const intervals = (done.results || []).map(intervalsSession).filter(Boolean);
  const start = dateDaysFromDate(date, 1);
  const nextRide = [...on(start), ...on(dateDaysFromDate(date, 2))].find(workout => workout?.cycling && Number(workout.durationHours || 0) >= 1);
  return {
    tomorrow: on(start), later: on(dateDaysFromDate(date, 2)),
    yesterday: [...intervals, ...(exercises.results || []).map(googleExerciseActivity)],
    eveningKept: kept.has(date),
    nearbyRide: {
      preRide: Boolean(nextRide && String(nextRide.start || '').slice(0, 10) === start),
      nextRideName: nextRide?.name || nextRide?.type || null,
      nextRideDate: nextRide?.start ? String(nextRide.start).slice(0, 10) : null
    }
  };
}

// The days of a week Food → Week takes nothing off for their training
// (fuel-day.js keepsFood), for everyone, not only with the recipes. What was
// planned counts on days gone by too: a watch's record of a hard session often
// does not say it was hard. Three reads for the whole week; a failed one
// throws, the caller then cuts nothing.
export async function daysKeepingFood(env, dates, profile = null) {
  const from = dateDaysFromDate(dates[0], -1), to = dateDaysFromDate(dates[dates.length - 1], 3);
  const [planned, done, exercises] = await Promise.all([
    readDay(env.DB, env.USER_ID, "planned", from, to),
    readDay(env.DB, env.USER_ID, "activities", from, to),
    readDay(env.DB, env.USER_ID, "exercises", dayStartUtc(from), dayStartUtc(to))
  ]);
  const byDate = {}, add = (date, workout) => { if (date) (byDate[date] ||= []).push(workout); };
  for (const row of planned.results || []) {
    let w; try { w = plannedWorkoutInfo(JSON.parse(row.payload_json || "{}")); } catch { continue; }
    add(String(w.start || row.start_time || "").slice(0, 10), w);
  }
  for (const row of done.results || []) {
    const w = intervalsSession(row);
    if (w) add(localDate(row.start_time), w);
  }
  for (const row of exercises.results || []) {
    let w; try { w = googleExerciseActivity(row); } catch { continue; }
    add(localDate(w.start), w);
  }
  const race = profileRaceSession(profile, profile?.eventDate);
  if (race) add(profile.eventDate, race);
  const on = (date, days) => byDate[dateDaysFromDate(date, days)] || [];
  return new Set(dates.filter(date => keepsFood(on(date, 0), on(date, 1), { later: on(date, 2), yesterday: on(date, -1) })));
}

// The athlete's state as saved, for the day's target: ill or not, and the coach's memories; {} when unread.
async function savedState(env) {
  try {
    const row = await env.DB.prepare("SELECT state_json FROM athlete_state WHERE user_id=?").bind(env.USER_ID).first();
    return JSON.parse(row?.state_json || "{}") || {};
  } catch (error) { console.error("Athlete state read failed", error.message); return {}; }
}
// Ill (status Nemoc) on the date: from the day it was set until the day it ends.
// The last illness counts for its days after the return too, so a past day keeps the target it had.
const sickOn = (state, date) => state.status === "sick" && !(state.changedAt && date < localDate(state.changedAt)) && effectiveAthleteState(state, date).status === "sick"
  || Boolean(state.sickFrom && state.recoveredAt) && state.sickFrom <= date && date < state.recoveredAt;
// The kcal eaten on each of the n days before the date that has food logged;
// a day with nothing logged is left out (deficit-guard.js counts logged days only).
// null when they could not be read.
export async function loggedKcalRead(env, date, n) {
  const rows = await env.DB.prepare("SELECT consumed_date AS d, SUM(kcal) AS k FROM food_logs WHERE user_id=? AND consumed_date>=? AND consumed_date<? AND (status IS NULL OR status='eaten') GROUP BY consumed_date")
    .bind(env.USER_ID, dateDaysFromDate(date, -n), date).all().catch(() => null);
  return rows && (rows.results || []).map(r => Number(r.k) || 0);
}
const loggedKcalBefore = async (env, date, n) => await loggedKcalRead(env, date, n) || [];

// The two reads the deficit stops need, side by side.
async function stopInputs(env, date, stateLoading) {
  const [state, loggedKcal, races] = await Promise.all([stateLoading, loggedKcalBefore(env, date, 7), planRacesNear(env.DB, date).catch(() => [])]);
  // A pregnancy in the coach's memories stops the deficit (deficit-guard.js).
  return { memories: Array.isArray(state.memories) ? state.memories : [], loggedKcal, planRaceDates: races.map(r => r.date) };
}

async function nearbyRideContext(env, date) {
  const start = dateDaysFromDate(date, 1);
  const end = dateDaysFromDate(date, 3);
  const rows = await readDay(env.DB, env.USER_ID, "planned", start, end);
  const nextRide = rows.results.map(row => {
    try { return plannedWorkoutInfo(JSON.parse(row.payload_json || '{}')); } catch { return null; }
  }).find(workout => workout?.cycling && Number(workout.durationHours || 0) >= 1);
  return {
    // Only the day immediately before a ride gets the glycogen top-up.
    // A ride two days away should not turn an ordinary rest day into a
    // high-carbohydrate day yet.
    preRide: Boolean(nextRide && String(nextRide.start || '').slice(0, 10) === start),
    nextRideName: nextRide?.name || nextRide?.type || null,
    nextRideDate: nextRide?.start ? String(nextRide.start).slice(0, 10) : null
  };
}

function nutritionContext(energy) {
  const actual = energy.completedActivities || [];
  const planned = energy.unmatchedPlannedWorkouts || [];
  const cycling = actual.find(activityIsCycling) || planned.find(x => x.cycling);
  const strength = actual.some(activityIsStrength) || planned.some(activityIsStrength);
  // Runs, swims and rows are endurance days as much as rides are.
  const enduring = x => activityIsCycling(x) || x.cycling || activityIsEndurance(x);
  const totalEnduranceHours = actual.filter(enduring).reduce((sum, a) => sum + Number(a.durationHours || 0), 0) +
    planned.filter(enduring).reduce((sum, x) => sum + Number(x.durationHours || 0), 0);

  const cyclingActivities = actual.filter(activityIsCycling);
  const latestRide = cyclingActivities.filter(a => a.end).sort((a,b) => new Date(b.end).getTime() - new Date(a.end).getTime())[0];
  const hoursSinceRide = latestRide?.end ? hoursBetween(latestRide.end, new Date().toISOString()) : null;

  return {
    cycling: Boolean(cycling),
    strength,
    endurance: Boolean(cycling) || totalEnduranceHours >= 1,
    training: actual.length > 0 || planned.length > 0,
    totalEnduranceHours,
    postRide: Boolean(latestRide && hoursSinceRide != null && hoursSinceRide >= 0 && hoursSinceRide <= 2.5),
    latestRideEnd: latestRide?.end || null,
    hoursSinceRide: hoursSinceRide != null ? Math.round(hoursSinceRide * 100) / 100 : null
  };
}

async function energyForDate(env, date) {
  const nextDate = dateDaysFromDate(date, 1);

  // Google Health stores UTC: the user's day runs from local midnight to midnight.
  const dayStart = dayStartUtc(date), dayEnd = dayStartUtc(nextDate);
  // The day's reads don't depend on each other, so they run together.
  // While a week is analysed, each read comes from one read of the whole week
  // (day-reads.js), in the same order; otherwise the day asks for its own.
  const [google, planned, activities, googleExercises, weight, profile, activityTracked] = await Promise.all([
  readDay(env.DB, env.USER_ID, "calories", date, nextDate).then(r => r.results?.[0] ?? null),
  readDay(env.DB, env.USER_ID, "planned", date, nextDate),
  readDay(env.DB, env.USER_ID, "activities", date, nextDate),
  readDay(env.DB, env.USER_ID, "exercises", dayStart, dayEnd),
  latestStoredWeight(env.DB, env.USER_ID),
  loadEffectiveProfile(env.DB, env.USER_ID),
  // Sport is estimated from the profile only when no source tracks activities.
  hasRecentActivityData(env.DB,env.USER_ID)]);
  const baseline = energyBaseline(profile, weight ? Number(weight.value_numeric) : null, {
    isOwner: env.USER_IS_OWNER === true,
    activityTracked
  });
  // What the target needs besides the day's own rows starts now, next to the
  // pairs and choices below: asked one after another, each was a database trip
  // of its own for every day of the coach's three weeks. Awaited further down;
  // only the ride ahead can fail, and not before it is awaited.
  const ahead = date >= localToday(), recipes = recipesOn(env);
  const weightTrendLoading = baseline.ready && ahead ? d1WeightTrend(env, date) : null;
  const stateLoading = baseline.ready ? savedState(env) : null;
  const stopLoading = baseline.ready && baseline.deficit > 0 && !(baseline.young && weeklyGoalKg(profile?.goal) < 0) ? stopInputs(env, date, stateLoading) : null;
  const gymLoading = ahead ? appGymPlanWorkout(env.DB, env.USER_ID, date).catch(error => { console.error("Gym plan read failed", error.message); return null; }) : null;
  const nearbyLoading = recipes ? null : nearbyRideContext(env, date);
  nearbyLoading?.catch(() => {});

  const plannedRaw = planned.results.map(r => ({
    id: r.external_id,
    ...plannedWorkoutInfo(JSON.parse(r.payload_json))
  })).filter(w => {
    const name=String(w.name||"").trim();
    const type=String(w.type||"").trim();
    return !((/^weekly$/i.test(name)||/^weekly$/i.test(type))&&!w.durationHours&&!w.tss);
  });
  const plannedWorkouts=[];
  const plannedKeys=new Set();
  for(const w of plannedRaw){
    const genericWeekly=/^weekly$/i.test(String(w.name||"").trim()) || /^weekly$/i.test(String(w.type||"").trim());
    if(genericWeekly) continue;
    const key=String(w.start||"").slice(0,10)+"|"+String(w.name||"").toLowerCase()+"|"+Math.round(Number(w.durationHours||0)*100);
    if(plannedKeys.has(key)) continue;
    plannedKeys.add(key); plannedWorkouts.push(w);
  }

  // Every sport from Intervals.icu counts: rides, runs, strength, walks, swims.
  const intervalsRows = activities.results.filter(row => { try { JSON.parse(row.payload_json || "{}"); return true; } catch { return false; } });
  const intervalsCompleted = intervalsRows.map(row => {
    const payload = JSON.parse(row.payload_json || "{}");
    const actualCalories =
      Number(payload.calories_kcal ?? payload.calories ?? payload.icu_calories ?? row.value_numeric ?? 0);
    return {
      id: row.external_id,
      source: "intervals",
      type: payload.type || payload.category || "Unknown",
      calories: actualCalories,
      start: row.start_time,
      end: row.end_time,
      durationHours: (activityNumber(payload, ["moving_time", "elapsed_time", "duration_seconds", "duration"]) || 0) / 3600 || hoursBetween(row.start_time, row.end_time),
      pairedEventId: payload.paired_event_id || payload.pairedEventId || payload.event_id || payload.eventId || null,
      tss: activityNumber(payload, ["icu_training_load", "training_load", "tss"]),
      name: payload.name || payload.title || payload.description || (payload._note ? "Aktivita z Intervals" : ""),
      payload
    };
  });

  // One workout from both sources counts once (the sync has usually marked the copy already).
  const googleAll = googleExercises.results.map(googleExerciseActivity);
  const copies = new Set(pairSessions([...intervalsCompleted, ...googleAll]).map(pair => pair.drop));
  const googleCompleted = googleAll.filter(activity => !copies.has(activity));
  // Each workout's mean from the samples in its own window (one query for all).
  const withoutHr = googleCompleted.filter(a => a.averageHeartRate == null);
  if (withoutHr.length) {
    try {
      const bpms = await heartRateInWindows(env.DB, env.USER_ID, withoutHr);
      withoutHr.forEach((a, i) => { const bpm = bpms[i]; if (bpm != null) { a.averageHeartRate = bpm; a.payload.average_heartrate = bpm; a.heartRateSource = "samples"; } });
    } catch (error) { console.error("Heart-rate samples read failed", error.message); }
  }

  const completed = [...intervalsCompleted.filter(activity => !copies.has(activity)), ...googleCompleted]
    .filter(a => {
      const name=String(a.name||"").trim().toLowerCase();
      const type=String(a.type||"").trim().toLowerCase();
      return (name && name!=="unknown") || (type && type!=="unknown") || Number(a.durationHours||0)>0 || Number(a.calories||0)>0;
    })
    .sort((a, b) => new Date(a.start || 0).getTime() - new Date(b.start || 0).getTime());
  // Calories the user set in Aurin (activity-edits.js) are not checked again.
  const edited=a=>mark(a.payload,'Kcal')!=null;
  const walking=completed.filter(a=>/^(Walk|Walking)$/i.test(a.type||'')&&!edited(a));
  if(walking.length){
    const telemetry=minuteRows((await env.DB.prepare("SELECT start_time,end_time,value_numeric,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('google-wearables','apple-health') AND data_type='active-energy-burned' AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate') ORDER BY start_time").bind(env.USER_ID,new Date(Date.parse(dayStart)-3600000).toISOString(),dayEnd).all().catch(()=>({results:[]}))).results||[]);
    for(const activity of walking){
      const checked=walkingEnergyCheck(activity,weight?.value_numeric),measured=activityTelemetryEnergy(activity,telemetry);
      activity.reportedCalories=activity.calories;
      if(measured){activity.calories=measured.kcal;activity.calorieSource=measured.source;activity.energyCoverage=measured.coverage;}
      const check=walkingEnergyCheck(activity,weight?.value_numeric);
      if(check){const counted=measured?measured.kcal:check.status==='review'?check.estimated:activity.calories;activity.energyCheck={...settleEnergyCheck(check,counted),summaryCalories:activity.reportedCalories,summaryMismatch:checked?.status==='review',telemetry:measured};activity.caloriesForPlanning=counted;}
    }
  }
  // A lifting session's device calories are checked the same way; the energy
  // budget then plans with the estimate instead of an inflated number.
  for(const activity of completed){
    if(activity.energyCheck||edited(activity))continue;
    const check=strengthEnergyCheck(activity,weight?.value_numeric);
    if(check?.status==='review'||check?.status==='consistent'){activity.energyCheck=check;activity.caloriesForPlanning=check.status==='review'?check.estimated:activity.calories;}
  }
  // The user's own choice for a flagged session (count the estimate or keep
  // the watch's number) comes before the automatic one.
  const flagged=completed.filter(a=>a.energyCheck?.status==='review'&&a.id!=null);
  if(flagged.length){
    const choices=await energyChoices(env.DB,env.USER_ID,flagged.map(a=>a.id));
    for(const activity of flagged)applyEnergyChoice(activity,choices.get(String(activity.id)));
  }

  // One planned session is paired with at most one real activity.  The pairing
  // becomes part of the API response so the UI can render one combined card
  // instead of a misleading “plan + completed activity” duplicate.
  // An app-owned plan (planned:local-…) has another id in Intervals.icu, the
  // one an activity's paired_event_id names.
  const remoteIds = new Map();
  const localIds = plannedWorkouts.map(w => String(w.id || "").replace(/^planned:/, "")).filter(id => id.startsWith("local-"));
  if (localIds.length && completed.some(a => a.pairedEventId != null)) {
    try {
      const rows = (await env.DB.prepare(`SELECT local_id, remote_id FROM workout_exports WHERE user_id = ? AND provider = 'intervals' AND remote_id IS NOT NULL AND local_id IN (${localIds.map(() => "?").join(",")})`)
        .bind(env.USER_ID, ...localIds).all()).results || [];
      for (const r of rows) remoteIds.set(String(r.local_id), String(r.remote_id));
    } catch (error) { console.error("Workout export ids read failed", error.message); }
  }
  const manual = await manualPairs(env.DB, env.USER_ID, plannedWorkouts.map(w => w.id));
  const pairs = matchPlannedWorkouts(plannedWorkouts, completed, remoteIds, manual);
  const matchedPlannedWorkouts = [];
  const unmatchedPlanned = [];
  for (const workout of plannedWorkouts) {
    const actual = pairs.get(workout);
    if (actual) {
      matchedPlannedWorkouts.push({ planned: workout, actualId: actual.id, source: actual.source });
    } else {
      unmatchedPlanned.push(workout);
    }
  }
  // The gym plan saved in the app (gym_plans) counts toward the target as the
  // day's strength session when nothing from Intervals.icu stands for it with
  // a length (its own planned:local-… copy has none, or there is no copy).
  // Its length is the plan's own estimate. Today and ahead only, while no
  // strength session of the day is done or its plan paired. Only for energy: the day's planned
  // list (training.planned) stays as it is, the app shows the gym plan itself.
  let energyPlanned = unmatchedPlanned;
  if (ahead && !completed.some(activityIsStrength) && !matchedPlannedWorkouts.some(m => activityIsStrength(m.planned)) && !unmatchedPlanned.some(w => activityIsStrength(w) && w.durationHours)) {
    const gym = await gymLoading;
    if (gym) energyPlanned = [...unmatchedPlanned.filter(w => !activityIsStrength(w)), gym];
  }

  // Historical complete days: Fitbit/Google total-calories is authoritative.
  // Today/future: total calories may be incomplete, so project from rest-day
  // baseline plus the incremental cost of completed/planned activity.
  const nowDate = localToday();
  const isCompleteDay = date < nowDate;
  const observed = google?.value_numeric != null ? Number(google.value_numeric) : null;

  // Ill: no training is planned for, only what was really done counts (the plan itself is paused).
  const sick = stateLoading ? sickOn(await stateLoading, date) : false;
  if (sick) energyPlanned = [];
  // Sport no source follows is a daily average; an ill athlete does none of it.
  const sportDaily = sick ? 0 : baseline.sportDaily;
  const thresholds = energyPlanned.some(w => w.durationHours && (w.cycling || /ride|run/i.test(w.type || ""))) ? await chosenThresholds(env, profile).catch(() => null) : null;

  // What each workout of the day burns: a completed one by its own number (or
  // its length), a plan still ahead by its length.  The Food screen shows them
  // as the parts of the target (targetParts in app-food.js).
  const workoutCalories = [];
  let activityAdjustment = 0;
  for (const a of completed) {
    const rate = plannedKcalPerHour({ ...a, trainer: a.payload?.trainer, tags: a.payload?.tags, intensityFactor: a.payload?.icu_intensity }, profile?.workoutRates, weight?.value_numeric);
    const actual = Number(a.caloriesForPlanning??a.calories), kcal = actual > 0 ? actual : (a.durationHours || 0) * rate;
    activityAdjustment += kcal;
    workoutCalories.push({ kind: "done", id: a.id ?? null, type: a.type || null, name: a.name || null, minutes: Math.round((a.durationHours || 0) * 60), kcal: Math.round(kcal) });
  }
  for (const w of energyPlanned) {
    if (!w.durationHours) continue;
    const type = w.type === "Ride" || w.cycling ? "Ride" : w.type;
    // The athlete's own kcal per hour for this kind and effort (workout-kcal.js).
    const rate = plannedKcalPerHour(w, profile?.workoutRates, weight?.value_numeric, thresholds);
    activityAdjustment += w.durationHours * rate;
    workoutCalories.push({ kind: "planned", id: w.id ?? null, type: type || null, name: w.name || null, minutes: Math.round(w.durationHours * 60), kcal: Math.round(w.durationHours * rate) });
  }

  let estimatedTDEE = null;
  if (isCompleteDay && observed != null && observed > 1000) {
    estimatedTDEE = Math.round(observed);
  } else if (baseline.ready) {
    estimatedTDEE = Math.round(baseline.baselineRestTDEE + sportDaily + activityAdjustment);
  }

  // Rest-day intake is the personal resting expenditure minus the weekly goal;
  // tracked training adds its cost, untracked sport its daily average.
  // The food version (Close testers, RECIPES_ENABLED): the day's carbohydrate
  // by its training and tomorrow's (fuel-day.js); hard and long days, and the
  // day before a long one, keep no deficit, so training counts in full.
  const around = recipes ? await fuelInputs(env, date, profile) : null;
  const todaySessions = [...completed, ...energyPlanned];
  if (around && !sick && profile?.eventDate === date && !todaySessions.some(w => /\brace\b|\bzavod|race_[abc]/i.test(`${w.name || ""} ${w.type || ""} ${w.category || ""}`))) {
    const race = profileRaceSession(profile, date);
    if (race) todaySessions.push(race);
  }
  // No carbohydrate stocked up for a workout an ill athlete will not do.
  if (around && sick) Object.assign(around, { tomorrow: [], later: [], eveningKept: false, nearbyRide: { preRide: false, nextRideName: null, nextRideDate: null } });
  const fuel = around ? fuelDay(todaySessions, around.tomorrow, around) : null;
  const weightTrend = await weightTrendLoading;
  const proteinKg = proteinReferenceKg(weight ? Number(weight.value_numeric) : null, profile?.height);
  // The floor follows lean mass (deficit-guard.js), and a losing goal stops
  // for a reason it names (young, pregnant, skipped week, race, fast loss,
  // little logged). These guards hold for everyone, not only with the recipes
  // (app audit 2026-12-18 F5); the carbohydrate by training above stays with them.
  // Lean mass x 30 kcal is energy availability for someone who trains; a
  // sedentary or heavy person keeps the resting floor, or the floor would sit
  // near maintenance and cancel the deficit (sports-nutritionist review).
  const leanFloor = fuel || (Number(baseline.weeklyHours) >= 1 && !(weight && profile?.height && Number(weight.value_numeric) / (profile.height / 100) ** 2 >= 30));
  const restFloor = baseline.ready && leanFloor ? planFloor(baseline.floor, weight ? Number(weight.value_numeric) : null, profile?.sex, profile?.height, ageFrom(profile?.birthDate) ?? profile?.age) : baseline.floor;
  // Ill: maintenance, neither a deficit nor a surplus nor the weight correction, whatever the goal; it returns with Active.
  const deficitStopped = sick ? "sick" : baseline.ready && baseline.young && weeklyGoalKg(profile?.goal) < 0 ? 'young' : baseline.ready && baseline.deficit > 0 ? deficitStop({
    date, age: profile?.age, ...await stopLoading, skipWeek: profile?.deficitSkipWeek, eventDate: profile?.eventDate,
    weeklyRateKg: weightTrend?.weeklyRateKg, samples: weightTrend?.samples, weightKg: weight?.value_numeric, floor: restFloor
  }) : null;
  const deficit = baseline.ready && !fuel?.noDeficit && !deficitStopped ? baseline.deficit : 0;
  // Today and ahead, the weight trend corrects the estimate by energy balance
  // (up to ±250 kcal) when the weight moves clearly off the chosen goal
  // (trendAdjustment). A stopped deficit plans plain maintenance.
  const trend = baseline.ready && !isCompleteDay && !deficitStopped ? trendAdjustment(profile?.goal, weightTrend, weight?.value_numeric, profile?.height, baseline.weeklyHours) : { adjustment: 0, reason: null };
  const restIntakeTarget = baseline.ready ? baseline.baselineRestTDEE - deficit + trend.adjustment : null;
  const plannedTrainingCalories = baseline.ready && estimatedTDEE != null ? Math.max(0, estimatedTDEE - baseline.baselineRestTDEE - sportDaily) : 0;
  // Maintaining or gaining, training counts in full; losing, 70 % of it, a
  // margin for the watch, which can be 20–30 % off (Shcherbina 2017). The
  // evening budget from the watch's active energy uses the same share.
  const ruleCoverage = deficit > 0 ? 0.70 : 1;
  const computedTarget = baseline.ready ? Math.min(MAX_CALORIE_TARGET, Math.round(restIntakeTarget + sportDaily + plannedTrainingCalories * ruleCoverage)) : null;
  // Never below resting metabolism, and on a training day not below resting
  // metabolism plus what the training burns: what is left after training then
  // stays near 30 kcal per kg of lean mass, where low energy availability
  // begins (IOC REDs 2023). Lean mass is not measured, resting metabolism
  // stands in for it. The food version's floor is lean mass itself
  // (deficit-guard.js); losing, the training counts there with the same 70 %:
  // energy availability takes the training's net cost (without the resting
  // part) and the watch's number can be 20-30 % high, so a training day keeps
  // a deficit too (Petr 2026-12-09) instead of planning maintenance.
  const floorTarget = baseline.ready ? Math.round(restFloor + plannedTrainingCalories * (fuel ? ruleCoverage : 1)) : null;
  let target = baseline.ready ? Math.max(floorTarget, computedTarget) : null;
  const context = {
    ...nutritionContext({ completedActivities: completed, unmatchedPlannedWorkouts: energyPlanned }),
    ...(around ? around.nearbyRide : sick ? { preRide: false, nextRideName: null, nextRideDate: null } : await nearbyLoading)
  };
  // Raised before the coverage below, so the breakdown describes the raised target.
  let fuelRaiseKcal = 0;
  if (fuel) {
    context.carbsPerKg = fuel.carbsPerKg;
    // On hard and long days and the day before, the day's carbohydrate is a
    // minimum the target makes room for (balanced and high protein only:
    // keto, lower carb and custom keep their own carbohydrate).
    const first = target != null && fuel.minimum ? dayMacros(proteinKg, target, context, profile) : null;
    const need = first?.carbs_min_g != null ? Math.max(first.protein_g * 4 + first.fat_floor_g * 9 + first.carbs_min_g * 4, Math.ceil((first.protein_g * 4 + first.carbs_min_g * 4) / 0.8)) : 0;
    if (need > target) { fuelRaiseKcal = Math.min(MAX_CALORIE_TARGET, Math.round(need)) - target; target += fuelRaiseKcal; }
  }
  // The safety floor holds the target up: the chosen pace is not reachable.
  const floorGapKcal = baseline.ready && computedTarget < floorTarget ? floorTarget - computedTarget : 0;
  // The share of the training the target really carries: more than the rule
  // when the floor holds the day up (100 % when the floor alone decides), so
  // the Food screen's parts and "Tréninky se počítají ze …" stay true.
  const everydayTarget = baseline.ready ? Math.max(restFloor, restIntakeTarget + sportDaily) : null;
  const trainingCoverage = plannedTrainingCalories > 0 && target != null
    ? Math.round(Math.min(1, Math.max(ruleCoverage, (target - everydayTarget) / plannedTrainingCalories)) * 100) / 100
    : ruleCoverage;
  // Protein, carbs and fat by the athlete's diet (diet.js); the same split
  // for the Food screen, Today, the coach and the meal ideas.
  const macroTargets = dayMacros(proteinKg, target, context, profile);
  const eveningCarbsG = fuel?.before && !["race_mid", "race_long"].includes(fuel.before) && macroTargets?.carbs_min_g != null
    ? Math.max(0, Math.min(Number(macroTargets.carbs_g) || 0, Math.round(proteinKg * (fuel.carbsPerKg - fuel.basePerKg))))
    : 0;
  const carbLoad = fuel ? carbLoadPlan({
    date, fuel, tomorrow: around.tomorrow, later: around.later,
    proteinKg, carbsTargetG: macroTargets?.carbs_g, eveningCarbsG,
    dietStyle: profile?.dietStyle || "balanced", L
  }) : null;

  return {
    date,
    currentWeight: weight ? Number(weight.value_numeric) : null,
    googleTotalCalories: observed,
    completedActivities: completed,
    plannedWorkouts,
    unmatchedPlannedWorkouts: unmatchedPlanned,
    matchedPlannedWorkouts,
    estimatedPlannedActivityCalories: Math.round((sick ? [] : unmatchedPlanned).reduce((sum, w) => {
      if (!w.durationHours) return sum;
      return sum + w.durationHours * plannedKcalPerHour(w, profile?.workoutRates, weight?.value_numeric, thresholds);
    }, 0)),
    actualActivityCalories: Math.round(completed.reduce((sum, a) => sum + Number(a.calories || 0), 0)),
    suppressedPlannedWorkouts: plannedWorkouts.length - unmatchedPlanned.length,
    calorieBreakdown: {
      source: baseline.source,
      restingMetabolicRate: baseline.bmr ?? null,
      baselineRestTDEE: baseline.baselineRestTDEE ?? null,
      sportDailyAverage: sportDaily ?? 0,
      activityAdjustment: Math.max(0, plannedTrainingCalories),
      trainingCoverage,
      restIntakeTarget,
      weightLossDeficit: Math.round(deficit),
      uncappedTarget: estimatedTDEE != null && baseline.ready ? Math.round(estimatedTDEE - deficit) : null,
      minTarget: restFloor ?? null,
      // Food version: why a losing goal plans no deficit today (deficit-guard.js),
      // whether the week is skipped can be undone, and the floor an own goal keeps.
      deficitStop: deficitStopped,
      goalDeficit: fuel && baseline.ready ? baseline.deficit : 0,
      planFloor: fuel && floorTarget != null ? floorTarget : null,
      // The day's own minimum: resting metabolism plus the day's training.
      floorTarget,
      maxTarget: MAX_CALORIE_TARGET,
      floorApplied: floorGapKcal > 0,
      floorGapKcal,
      fuelRaiseKcal,
      // The food version's portions (meal-plan.js portion): a hard or long day
      // (or the day before a long one) never gets a smaller portion.
      hardDay: Boolean(fuel?.noDeficit),
      // Tomorrow's extra carbohydrate in grams, eaten in the evening
      // (fuel-day.js mealSplit; balanced and high protein only). A race from
      // 90 minutes loads over the whole day instead (too much for one dinner).
      eveningCarbsG,
      ...(carbLoad ? { carbLoad } : {}),
      trendAdjustment: trend.adjustment,
      trendReason: trend.reason,
      // From 10 h of sport a week losing goes at most 0.5 % a week (energy-profile.js).
      heavyTraining: Boolean(baseline.heavyTraining),
      workouts: workoutCalories
    },
    proteinReferenceKg: proteinKg,
    energyProfile: { ready: baseline.ready, source: baseline.source, missing: baseline.missing, targetWeightKg: baseline.targetWeightKg ?? null, floor: baseline.floor ?? null },
    estimatedTDEE,
    calorieTarget: target,
    macroTargets,
    diet: dietSummary(profile, macroTargets),
    nutritionContext: context
  };
}

// ======================================================
// DAILY ANALYSIS
// ======================================================

// How the day's target relates to the weekly weight goal, in Czech.
function goalPhrase(energy) {
  const deficit = Number(energy.calorieBreakdown?.weightLossDeficit) || 0;
  const target = energy.energyProfile?.targetWeightKg;
  if (deficit > 0) return target ? L(`cílové tempo úbytku hmotnosti směrem k ${target} kg`, `your target rate of weight loss towards ${target} kg`) : L("cílové tempo úbytku hmotnosti", "your target rate of weight loss");
  if (deficit < 0) return target ? L(`cílové tempo nabírání hmotnosti směrem k ${target} kg`, `your target rate of weight gain towards ${target} kg`) : L("cílové tempo nabírání hmotnosti", "your target rate of weight gain");
  return L("udržení hmotnosti", "maintaining your weight");
}

async function analysisDaily(
  env,
  url
) {
  const date =
    url.searchParams.get(
      "date"
    ) ||
    localToday();

  const [energy, weights, foodLog] = await Promise.all([
    energyForDate(env, date),
    weightHistory(env, CONFIG.weightDays),
    foodLogForDate(env, date)
  ]);

  const weight7 =
    weightTrend(
      weights,
      7
    );

  const weight30 =
    weightTrend(
      weights,
      30
    );

  // The day's protein target as the macros have it (diet.js).
  const protein = energy.macroTargets?.protein_g ?? null;

  const actualRide = energy.completedActivities.find(activityIsCycling);
  const plannedRide =
    energy.unmatchedPlannedWorkouts.find(
      x => x.cycling
    );

  let fueling = null;

  if (actualRide) {
    fueling = calculateFueling(
      energy.currentWeight,
      actualRide
    );
    fueling.source = "actual";
  } else if (plannedRide) {
    fueling = calculateFueling(
      energy.currentWeight,
      plannedRide
    );
    fueling.source = "planned";
  }

  return Response.json({
    status: "ok",

    date,

    calories: {
      target:
        energy.calorieTarget,

      estimatedTDEE:
        energy.estimatedTDEE,

      googleObserved:
        energy.googleTotalCalories
    },

    weight: {
      current:
        energy.currentWeight,

      average7d:
        weight7,

      average30d:
        weight30,

      records:
        weights
    },

    nutrition: {
      protein: protein,
      calorieBreakdown: energy.calorieBreakdown,
      macros: energy.macroTargets,
      diet: energy.diet,
      calorieTarget: energy.calorieTarget,
      targetWeightKg: energy.energyProfile.targetWeightKg,
      missing: energy.energyProfile.missing,
      energySource: energy.energyProfile.source,
      reason: !energy.energyProfile.ready
        ? L("Kalorický cíl zatím nepočítám, chybí: ", "I can't calculate a calorie goal yet; missing: ") + energy.energyProfile.missing.map(k => MISSING_LABELS[k] || k).join(", ") + "."
        : (energy.nutritionContext?.endurance
        ? L("Dnešní cíl zohledňuje vytrvalostní zátěž a ", "Today's goal accounts for your endurance load and ") + goalPhrase(energy) + "."
        : energy.nutritionContext?.preRide
          ? L("Zítřejší kolo je zohledněné už dnes: mírně více sacharidů pro doplnění glykogenu, méně tuku, protein zůstává stabilní.", "Tomorrow's ride is already accounted for today: slightly more carbs to top up glycogen, less fat, protein stays the same.")
        : energy.nutritionContext?.training
          ? L("Dnešní cíl zohledňuje plánovaný/dokončený trénink a ", "Today's goal accounts for your planned/completed training and ") + goalPhrase(energy) + "."
          : L("Dnešní cíl vychází z klidového energetického základu a ", "Today's goal is based on your resting energy baseline and ") + goalPhrase(energy) + ".")
        + (energy.calorieBreakdown?.trendAdjustment ? L(" Podle vývoje váhy: ", " Based on your weight trend: ") + TREND_REASONS[energy.calorieBreakdown.trendReason] + L(", o ", ", ") + Math.abs(energy.calorieBreakdown.trendAdjustment) + " kcal " + (energy.calorieBreakdown.trendAdjustment < 0 ? L("méně", "less") : L("víc", "more")) + "." : "")
        + (energy.calorieBreakdown?.floorApplied ? L(` Cíl drží bezpečné minimum ${energy.calorieBreakdown.floorTarget ?? energy.calorieBreakdown.minTarget} kcal, takže hubnutí půjde pomaleji než zvolené tempo.`, ` The goal stays at the safe minimum of ${energy.calorieBreakdown.floorTarget ?? energy.calorieBreakdown.minTarget} kcal, so weight loss will be slower than the chosen rate.`) : ""),
      foodLog
    },

    training: {
      completed: energy.completedActivities,
      // Only plans with no matching completed activity stay in this list.
      planned: energy.unmatchedPlannedWorkouts,
      matched: energy.matchedPlannedWorkouts
    },

    burned: {
      total: energy.estimatedTDEE,
      observedTotal: energy.googleTotalCalories,
      activity: energy.actualActivityCalories,
      source: energy.googleTotalCalories != null && date < localToday() ? "observed" : "estimated"
    },

    fueling
  });
}


// ======================================================
// ENERGY ENDPOINT
// ======================================================

async function analysisEnergy(
  env,
  url
) {
  const date =
    url.searchParams.get(
      "date"
    ) ||
    localToday();

  const energy =
    await energyForDate(
      env,
      date
    );

  return Response.json({
    status: "ok",
    date,

    final: {
      estimatedTDEE:
        energy.estimatedTDEE,

      calorieTarget:
        energy.calorieTarget,

      actualActivityCalories:
        energy.actualActivityCalories,

      estimatedPlannedActivityCalories:
        energy.estimatedPlannedActivityCalories,

      suppressedPlannedWorkouts:
        energy.suppressedPlannedWorkouts,

      // The day's macros by the athlete's diet (diet.js), for the meal ideas.
      macroTargets: energy.macroTargets,
      diet: energy.diet
    },

    energyProfile:
      energy.energyProfile,

    completedActivities:
      energy.completedActivities,

    plannedWorkouts:
      energy.plannedWorkouts
  });
}


// ======================================================
// FUELING ENGINE
// ======================================================

function calculateFueling(
  weight,
  workout
) {
  const kg =
    Number(weight) || null;

  const duration =
    workout.durationHours ||
    0;

  // The same g/h as the workout card (CARBS table via rideCarbsPerHour);
  // hard = the 600 kcal/h rides of cyclingKcalPerHour.
  const rideCarbsPerHour =
    rideCarbsPerHourFor({
      durationHours: duration,
      intensity: workout.intensity ?? cyclingKcalPerHour(workout) > 500
    });

  const rideCarbs =
    Math.round(
      duration *
      rideCarbsPerHour
    );

  // The food plan's rule: per kg, only before a ride that needs carbs on
  // the bike; without a weight it is not estimated.
  const preRideCarbs = preRideCarbsGrams(kg, rideCarbs);

  const fluid =
    Math.round(
      duration *
      CONFIG.fluidMlPerHour
    );

  return {
    durationHours:
      Math.round(
        duration * 100
      ) / 100,

    carbsPerHour:
      rideCarbsPerHour,

    carbsDuringRide:
      rideCarbs,

    carbsBeforeRide:
      preRideCarbs,

    recommendedFluidMl:
      fluid,

    recommendation:
      (preRideCarbs != null ? `Before the ride: approximately ${preRideCarbs} g carbohydrate. ` : "") +
      (rideCarbsPerHour
        ? `During the ride: approximately ${rideCarbsPerHour} g carbohydrate/hour (${rideCarbs} g total). `
        : "During the ride: no carbohydrate needed, water is enough. ") +
      `Estimated fluid need: approximately ${fluid} ml.`
  };
}



// ======================================================
// FOOD LOG
// ======================================================

async function foodLogForDate(env, date) {
  // Planned or cancelled food (ChatGPT can plan a meal) is not eaten.
  const rows = await readDay(env.DB, env.USER_ID, "food", date);

  const entries = rows.results || [];
  const totals = entries.reduce((sum, row) => {
    sum.kcal += Number(row.kcal || 0);
    sum.protein_g += Number(row.protein_g || 0);
    sum.carbs_g += Number(row.carbs_g || 0);
    sum.fat_g += Number(row.fat_g || 0);
    sum.fiber_g += Number(row.fiber_g || 0);
    return sum;
  }, { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0 });

  for (const key of Object.keys(totals)) {
    totals[key] = Math.round(totals[key] * 10) / 10;
  }

  return { entries, totals };
}

function fiberUnknownNote(note) {
  if (note == null || note === "") return JSON.stringify({ fiber_unknown: true });
  try {
    const parsed = JSON.parse(note);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return JSON.stringify({ ...parsed, fiber_unknown: true });
  } catch {}
  return note;
}

async function foodLog(env, request, url) {
  if (request.method === "GET") {
    const date = url.searchParams.get("date") || localToday();
    const log = await foodLogForDate(env, date);
    return Response.json({ status: "ok", date, ...log });
  }

  if (request.method !== "POST") {
    return Response.json({ status: "error", message: "Method not allowed" }, { status: 405 });
  }

  const body = await request.json();
  const date = body.date || body.consumed_date || localToday();
  const consumedAt = body.consumed_at || new Date().toISOString();
  const servings = Number(body.servings || 1);

  const scaled = {
    kcal: Number(body.kcal || 0),
    protein_g: Number(body.protein_g || 0),
    carbs_g: Number(body.carbs_g || 0),
    fat_g: Number(body.fat_g || 0),
    fiber_g: Number(body.fiber_g || 0)
  };

  const name = body.name || "Manual entry";
  const source = body.source || "manual";
  // fiber_g cannot be empty in D1: a meal without a fibre value (voluntary on
  // EU labels) keeps 0 there and says so in its note (micronutrients.js).
  const note = body.fiber_g == null || body.fiber_g === "" ? fiberUnknownNote(body.note) : body.note || null;

  if (!name || !Number.isFinite(scaled.kcal)) {
    return Response.json({ status: "error", message: "name and kcal are required" }, { status: 400 });
  }

  const result = await env.DB.prepare(`
    INSERT INTO food_logs (user_id, 
      consumed_date, consumed_at, cookbook_page, recipe_title,
      servings, kcal, protein_g, carbs_g, fat_g, fiber_g, source, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(env.USER_ID, 
    date,
    consumedAt,
    null,
    name,
    servings,
    scaled.kcal,
    scaled.protein_g,
    scaled.carbs_g,
    scaled.fat_g,
    scaled.fiber_g,
    source,
    note
  ).run();

  return Response.json({
    status: "ok",
    id: result.meta.last_row_id,
    date,
    entry: {
      name,
      servings,
      source,
      ...scaled
    }
  });
}

// ======================================================
// FOOD LOG MANAGEMENT
// ======================================================

async function deleteFoodLog(env, url) {
  const id = Number(url.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return Response.json({ status: "error", message: "Valid id is required" }, { status: 400 });
  }
  const result = await env.DB.prepare(`DELETE FROM food_logs WHERE user_id = ? AND id = ?`).bind(env.USER_ID, id).run();
  return Response.json({ status: "ok", id, deleted: Number(result.meta.changes || 0) > 0 });
}


// ======================================================
// WEIGHT ENDPOINT
// ======================================================

async function healthWeight(env) {
  const rows =
    await weightHistory(
      env
    );

  return Response.json({
    status: "ok",

    latest:
      rows.length
        ? rows[rows.length - 1]
        : null,

    average7d:
      weightTrend(rows, 7),

    average30d:
      weightTrend(rows, 30),

    records:
      rows
  });
}


// ======================================================
// ACTIVITIES ENDPOINT
// ======================================================

async function healthActivities(env) {
  const rows =
    await env.DB
      .prepare(
        `SELECT *
         FROM health_datapoints
         WHERE user_id = ? AND (
           data_type = 'activity'
           OR data_type = 'exercise'
           OR data_type = 'planned-workout'
         )
         ORDER BY start_time DESC
         LIMIT 500`
      )
      .bind(env.USER_ID)
      .all();

  const activities = (rows.results || []).map(row => {
    if(row.start_time && row.end_time) return row;
    let p = {};
    try { p = JSON.parse(row.payload_json || "{}"); } catch {}
    const nested = p.exercise || p.sleep || p;
    const interval = nested.interval || {};
    return {
      ...row,
      start_time: row.start_time || interval.startTime || interval.civilStartTime || null,
      end_time: row.end_time || interval.endTime || interval.civilEndTime || null
    };
  });
  return Response.json({
    status: "ok",
    count: activities.length,
    activities
  });
}

// Two days before a YYYY-MM-DD start; anything else reads every night.
function sleepSince(start) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return "";
  const d = new Date(start + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCDate(d.getUTCDate() - 2);
  return d.toISOString().slice(0, 10);
}

async function healthSleep(env, url) {
  const start = url.searchParams.get("start") || dateDaysAgo(30);
  const end = url.searchParams.get("end") || dateDaysFromNow(1);
  // Older Google Health imports may have null DB timestamps because the
  // session interval is nested inside payload_json. Only nights that started
  // two days before the range or later (a night counts for the day it ends)
  // and those rows come from the database; the nested interval filters them.
  const rows = await env.DB.prepare(`
    SELECT external_id, source_family, start_time, end_time, payload_json
    FROM health_datapoints
    WHERE user_id = ? AND data_type = 'sleep'
      AND source_family IN ('google-wearables','apple-health','ultrahuman','whoop')
      AND (record_role IS NULL OR record_role != 'duplicate')
      AND (start_time >= ? OR start_time IS NULL)
    ORDER BY COALESCE(start_time, end_time) DESC, id DESC
    LIMIT 5000
  `).bind(env.USER_ID, sleepSince(start)).all();

  const sessions = (rows.results || []).map(sleepSessionFromRow);

  const filteredSessions = sessions.filter(s => {
    const sStart = localDate(s.startTime) || "";
    const sEnd = s.date || "";
    return (sStart && sStart < end && (!sEnd || sEnd >= start)) || (sEnd && sEnd >= start && sEnd < end);
  });
  // Google can expose the same nightly session more than once through different
  // imported records. The dashboard should show one night, not duplicate rows.
  let uniqueSessions = [];
  const seenSessions = new Set();
  for (const session of filteredSessions.sort((a,b)=>new Date(b.endTime||b.startTime||0)-new Date(a.endTime||a.startTime||0))) {
    const key = String(session.startTime||"")+"|"+String(session.endTime||"");
    if (!key || seenSessions.has(key)) continue;
    seenSessions.add(key);
    uniqueSessions.push(session);
  }
  // A night with a wake-up in the morning and more sleep after it is one night.
  uniqueSessions = joinSplitNights(uniqueSessions).sort((a,b)=>new Date(b.endTime||b.startTime||0)-new Date(a.endTime||a.startTime||0));

  const totals = uniqueSessions.reduce((a,s)=>{
    a.durationMin += Number(s.durationMin||0);
    for(const [k,v] of Object.entries(s.stages||{})) a.stages[k]=(a.stages[k]||0)+Number(v||0);
    return a;
  },{durationMin:0,stages:{}});
  const avg = uniqueSessions.length ? totals.durationMin/uniqueSessions.length : 0;
  return Response.json({status:"ok",source:"google-health",start,end,count:uniqueSessions.length,averageDurationMin:Math.round(avg),totals,sessions:uniqueSessions});
}




// ======================================================
// COMPLETE SYNC
// ======================================================

