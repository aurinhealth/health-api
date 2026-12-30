import { L } from './lang.js';
import app from "./index.js";
import { isInternalCall } from "./internal-auth.js";
import { buildStrengthContext, plannedGymSessions } from "./strength-context.js";
import { parseStrengthPlan } from "./strength-history.js";
import { generateStrengthPlan, plannedSessionFromRows, refusal, splitParts, trainsLegs, weeklyGymDays } from "./strength-generator.js";
import { readGymPlan, writeStrengthPlanToDb, syncGymPlanHistory } from "./gym-plan-store.js";
import { buildNutritionPlan, withAppTarget } from "./nutrition-intelligence.js";
import { applyEnergyBudget } from "./energy-budget.js";
import { withWeekChange } from "./food-week-change.js";
import { googleDashboard } from "./google-dashboard.js";
import { loadEffectiveProfile } from "./profile-suggestions.js";
import { writeStrengthPlanToIntervals } from "./intervals-strength.js";
import { getAthleteState, assertTrainingAllowed } from './athlete-state.js';
import { getWeekPlan } from './week-planner.js';
import { availabilityOn, trainingBudget, parseTimeWindow } from './training-availability.js';
import { localToday } from "./user-time.js";
import { exercisePreferences } from "./exercise-feedback.js";
import { activePlan, gymPhaseFor } from "./training-plans.js";
import { coachGymSession } from "./gym-compose.js";


export default {
  async scheduled(controller, env, ctx) { return app.scheduled(controller, env, ctx); },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/strength/")) {
      const auth = authorizeStrength(request);
      if (auth) return auth;
    }
    if (url.pathname === "/strength/write-plan" && request.method === "POST") return writeStrengthPlanRoute(env, request);
    if (url.pathname === "/strength/generate-plan" && request.method === "POST") return generateStrengthPlanRoute(env, request, url, ctx);
    return app.fetch(request, env, ctx);
  }
};

// The day's calorie target exactly as the app shows it: /analysis/daily plus
// the Google Health energy budget, the same steps as /app/api/daily. Without
// it (no profile or weight yet) the nutrition plan keeps its own estimate.
async function appDailyTarget(env, ctx, date) {
  try {
    const day = date || localToday();
    const response = await app.fetch(new Request("https://internal/analysis/daily?date=" + encodeURIComponent(day)), env, ctx);
    if (!response.ok) return null;
    const daily = await response.json();
    const profile = await loadEffectiveProfile(env.DB, env.USER_ID);
    if (profile) applyEnergyBudget(daily, profile, await googleDashboard(env.DB, day).catch(() => null));
    return withWeekChange(daily, day);
  } catch (error) {
    console.error("App calorie target unavailable", error.message);
    return null;
  }
}
async function nutritionFor(env, ctx, context, options) {
  return withAppTarget(buildNutritionPlan(context, options), await appDailyTarget(env, ctx, context?.date));
}

// Only the app's own layers call, with the internal token.
function authorizeStrength(request) {
  if (isInternalCall(request)) return null;
  return Response.json({ status: "error", step: "strength_auth", message: "Unauthorized" }, { status: 401 });
}


// The strength plan of a day from D1 (gym_plans).
async function fetchTodayValues(env, date = null) {
  const plan = await readGymPlan(env.DB, date || localToday());
  return { range: "d1:gym_plans/" + plan.date, values: plan.values, videoLinks: [], stored: plan.stored };
}

// Before a plan for a day is replaced, its completed sets are saved to the
// history, so nothing that was trained is lost.
async function ensureCurrentWorkoutSafeToReplace(env, date = null) {
  const data = await fetchTodayValues(env, date);
  const sync = await syncGymPlanHistory(env.DB, data.values);
  return { status: "ok", workoutDate: sync.parsed?.date || date, completedRows: sync.completedRows, synced: true };
}

async function writeStrengthPlanRoute(env, request) {
  try {
    const body = await request.json();
    const guard = await ensureCurrentWorkoutSafeToReplace(env, body?.date);
    if (guard.status !== "ok") return Response.json(guard, { status: 409 });
    return Response.json(await writeStrengthPlanToDb(env.DB, body));
  } catch (error) { return Response.json({ status: "error", step: "strength_write_plan", message: error.message }, { status: 500 }); }
}

async function generateStrengthPlanRoute(env, request, url, ctx) {
  try {
    const body = await request.json().catch(() => ({}));
    const date = String(body?.date || url.searchParams.get("date") || "").trim() || null;
    const context = await buildStrengthContext(env, date);
    if (context.status !== "ok") throw new Error("Strength context is not ready");
    // Diagnostic previews remain available to deployment checks; actual
    // generation through MCP/automation observes the same personal limits.
    const prefs = await getWeekPlan(env.DB, context.date);
    if (body?.preview !== true) {
      const state = await getAthleteState(env.DB);
      try { assertTrainingAllowed(state); } catch (error) { throw refusal(error.message); }
    }
    const duration = body?.preview === true ? body?.durationMinutes : trainingBudget(prefs, context.date, body?.durationMinutes == null ? 60 : Number(body.durationMinutes), { userInitiated: body?.userInitiated === true });
    if (body?.preview !== true && duration < 30) throw refusal(L('Na posilovnu nezbývá alespoň 30 minut.', 'There aren\'t at least 30 minutes left for the gym.'));
    const options = {
      // Only the deployment check (routes-admin.js) skips the athlete's status
      // and the red-morning check; the app's previews (the gym builder, the
      // coach's card, the week) obey them (Revize 2026-10-16, S20).
      diagnosticPreview: body?.preview === true && body?.diagnostic === true,
      // The athlete asked for this workout in the app: a red morning makes it lighter instead of
      // refusing it. The coach's own cards and the automation still leave a red day out.
      askedOnRed: body?.userInitiated === true && body?.fromCoach !== true,
      focus: body?.focus ? String(body.focus) : undefined,
      focusSource: body?.focusSource === "week" ? "week" : undefined,
      forceProtectLegs: body?.forceProtectLegs === true,
      durationMinutes: duration == null ? undefined : Number(duration),
      maxExercises: body?.maxExercises == null ? undefined : Number(body.maxExercises),
      focusMuscles: body?.focusMuscles,
      excludeExercises: Array.isArray(body?.excludeExercises) ? body.excludeExercises.map(String) : [],
      // "Another suggestion": what the builder has shown, picked last where there is a choice.
      avoidExercises: Array.isArray(body?.avoidExercises) ? body.avoidExercises.slice(0, 60).map(x => String(x).slice(0, 80)) : []
    };
    // The week plan builds its gym days one by one before saving any: the ones
    // built so far (their rows) and the dates still to come, so the days
    // follow on from each other instead of repeating one full body.
    const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) && d !== context.date;
    for (const s of (Array.isArray(body?.weekSessions) ? body.weekSessions : []).slice(0, 7)) {
      if (!isDay(s?.date) || !Array.isArray(s?.rows)) continue;
      const session = plannedSessionFromRows(s.date, s.rows.slice(0, 120));
      if (!session.exercises.length) continue;
      context.strength.plannedSessions = [...(context.strength.plannedSessions || []).filter(x => x.date !== s.date), session];
    }
    options.blockDates = (Array.isArray(body?.gymDays) ? body.gymDays : []).filter(isDay).slice(0, 7);
    const today = localToday(), day = k => new Date(Date.parse(context.date + "T12:00:00Z") + k * 86400000).toISOString().slice(0, 10);
    const weekday = (new Date(context.date + "T12:00:00Z").getUTCDay() + 6) % 7, week = Array.from({ length: 7 }, (_, i) => day(i - weekday));
    const built = new Set((Array.isArray(body?.weekSessions) ? body.weekSessions : []).map(s => s?.date)), weekBuild = body?.fromCoach !== true && (options.blockDates.length > 0 || built.size > 0);
    // A week planned again by the app (the coach's cards only add gyms to the week): the old plan of a day it no longer has is deleted only once the new days are built, so it does not count.
    if (weekBuild) context.strength.plannedSessions = (context.strength.plannedSessions || []).filter(x => !week.includes(x.date) || x.date < today || built.has(x.date) || options.blockDates.includes(x.date));
    const doneDates = (context.strength?.recentCompletedSets || []).map(r => String(r.workout_date || "").slice(0, 10));
    options.weeklyGymDays = weeklyGymDays(context.date, prefs?.days, [...options.blockDates, ...(context.strength.plannedSessions || []).map(x => x.date), ...doneDates]);
    // Next to rides, runs and matches some gyms of the week may be upper body only (planWeekRoles gym_upper). Without sports
    // chosen in the week plan the role asked for or the athlete's own rides and runs tell.
    const near = sport => [...(sport?.plannedWorkouts || []), ...(sport?.recentActivities || [])].some(x => x.date >= day(-14) && x.date <= day(7));
    const chosen = (prefs?.days || []).some(list => list?.length);
    const otherSports = options.focusSource === "week" || (prefs?.events || []).some(list => list?.length) || (chosen ? prefs.days.some(list => list.includes("ride") || list.includes("run")) : near(context.cycling) || near(context.running));
    if (otherSports && splitParts(options.weeklyGymDays)) {
      // The context has the plans of four days around; a gym alone needs its whole week.
      const saved = weekBuild ? context.strength.plannedSessions : await plannedGymSessions(env, context.date, 6).catch(() => context.strength.plannedSessions || []);
      // Leg work this week: done, or still ahead. A planned gym that was missed trained nothing.
      const legDays = [...(context.strength?.recentCompletedSets || []).filter(r => String(r.type || "WORK").toUpperCase() === "WORK").map(r => ({ date: String(r.workout_date || "").slice(0, 10), exercises: [r.exercise] })), ...saved.filter(x => x.date >= today)].filter(x => trainsLegs(x.exercises)).map(x => x.date);
      options.legsDue = !legDays.some(date => week.includes(date));
      options.legsNear = legDays.some(date => date === day(-1) || date === context.date || date === day(1));
      // A gym later this week that can still take the legs: one of this build not built yet (its saved plan may be the old one), or a planned day without a workout.
      options.laterGym = week.some((date, i) => date > context.date && !built.has(date) && (options.blockDates.includes(date) || !weekBuild && !saved.some(x => x.date === date) && Boolean(prefs?.days?.[i]?.includes("gym"))));
    }
    // A gym plan (training-plans.js) sets the session on its days, unless the
    // athlete chose what to train.
    if (!options.focusMuscles && !(options.focus && options.focusSource !== "week")) {
      const gymPlan = await activePlan(env.DB, null, { gym: true }).catch(() => null);
      const phase = gymPlan ? gymPhaseFor(gymPlan, context.date, prefs?.days) : null;
      if (phase) options.planPhase = phase;
      // A plan day without a length asked for takes the day's free time, up to 90 minutes;
      // a day without a set time keeps the usual length.
      const free = phase && body?.preview !== true && body?.durationMinutes == null && body?.userInitiated !== true ? trainingBudget(prefs, context.date) : null;
      if (free != null) options.durationMinutes = Math.min(90, free);
      // A body-weight plan ignores the equipment chosen (Doma bez vybavení).
      if (phase?.equipment) context.trainingSetup = { ...(context.trainingSetup || {}), equipment: phase.equipment, stations: [] };
    }
    // The athlete's thumbs up and down on exercises.
    const taste = await exercisePreferences(env.DB);
    options.likedExercises = taste.liked;
    options.dislikedExercises = taste.disliked;

    // "regenerate" means create a genuinely different workout, not write the
    // same deterministic plan again. Read today's current plan and exclude
    // its exercises from the regenerated candidate pool.
    if (String(body?.action || "").toLowerCase() === "regenerate") {
      try {
        const today = await fetchTodayValues(env, context.date);
        const parsedToday = parseStrengthPlan(today.values);
        const currentExercises = [...new Set((parsedToday.rows || [])
          .filter(r => r.type === "WORK" && r.exercise)
          .map(r => String(r.exercise)))];
        options.excludeExercises = [...new Set([...options.excludeExercises, ...currentExercises])];
      } catch (_) {
        // Regeneration can still proceed from context if today's plan cannot
        // be read; the normal generation path will handle the result.
      }
    }

    // The coach writes the day's session first when the athlete asks for today's (gym-compose.js).
    let plan = generateStrengthPlan(context, options);
    if (body?.userInitiated === true && context.date === localToday()) plan = await coachGymSession(env, { context, options, plan, body });
    delete plan.swaps;
    if (body?.preview === true) return Response.json({ status: "ok", preview: true, context, plan });
    const guard = await ensureCurrentWorkoutSafeToReplace(env, plan.date);
    if (guard.status !== "ok") return Response.json(guard, { status: 409 });
    const result = await writeStrengthPlanToDb(env.DB, {
      date: plan.date,
      rows: plan.rows,
      planName: plan.planName,
      rationale: plan.rationale,
      timing: plan.timing,
      warmup: plan.warmup,
      stretching: plan.stretching,
      cardio: plan.cardio,
      spare: plan.spare,
      protectedLegs: plan.protectedLegs,
      loadFactor: plan.loadFactor
    });

    let intervals = { status: "skipped", reason: "INTERVALS_API_KEY is not configured" };
    try {
      intervals = await writeStrengthPlanToIntervals(env, plan, {
        startTime: parseTimeWindow(availabilityOn(prefs, context.date).window)?.start || body?.startTime || "00:00",
        durationMinutes: options.durationMinutes || 60
      });
    } catch (error) {
      intervals = { status: "error", message: error.message };
    }

    const nutrition = await nutritionFor(env, ctx, context, { ...body, strengthPlan: plan });
    return Response.json({
      ...result,
      planName: plan.planName,
      rationale: plan.rationale,
      loadFactor: plan.loadFactor,
      loadEstimates: plan.loadEstimates,
      intervals,
      nutrition
    });
  } catch (error) {
    // A failed read of the athlete's data stays in the log; the app gets a sentence.
    if (/^strength_context\./.test(String(error?.message))) { console.error("Strength context failed", error.message); return Response.json({ status: "error", step: "strength_generate_plan", message: L("Trénink se nepodařilo sestavit. Zkus to znovu.", "Couldn't build the workout. Try again.") }, { status: 500 }); }
    return Response.json({ status: "error", step: "strength_generate_plan", message: error.message }, { status: error?.refused ? 400 : 500 });
  }
}


