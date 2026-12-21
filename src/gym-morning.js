// The coach's morning edit of today's gym session, offered on Today's coach
// card with Apply changes, Keep plan and Undo (mockup approved 2026-12-19,
// version 1.1.4). The week plan builds its gym days days ahead, by the rules,
// without that morning's readiness. When the app asks for the card on the day,
// the session as the week saved it is rebuilt by the rules with today's
// context (sets, weights) and the coach edits it within the same bounds as any
// other day (gym-compose.js). The plan itself changes only when the athlete
// applies it, and only while its sets are still the ones the week saved: an
// edit, a swap or a logged set always wins. One try per day. Only the app that
// shows the card asks, so an older one never costs a model call.
import { L } from "./lang.js";
import { coachFirstGymOn, coachGymSession, sessionOf } from "./gym-compose.js";
import { EXERCISES, generateStrengthPlan } from "./strength-generator.js";
import { readGymPlan, storedPlanValues } from "./gym-plan-store.js";
import { planStarted } from "./coach-gym-adjustment.js";
import { parseStrengthPlan } from "./strength-history.js";
import { assertTrainingAllowed, getAthleteState } from "./athlete-state.js";
import { localToday } from "./user-time.js";
import { routineMinutes } from "./stretching.js";

const ensure = db => db.prepare("CREATE TABLE IF NOT EXISTS gym_coach_pending (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, source_json TEXT NOT NULL, PRIMARY KEY (user_id, workout_date))").run();
const ensureChanges = db => db.prepare("CREATE TABLE IF NOT EXISTS gym_morning_changes (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, status TEXT NOT NULL, source_json TEXT, plan_json TEXT, view_json TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, workout_date))").run();
// A try the server lost (a restart) is given up after this long.
const WRITING_MS = 2 * 60000;

// After the week plan saved a gym day for a later date, as the rules built it.
export async function markGymForMorning(env, date) {
  if (!coachFirstGymOn(env) || !(date > localToday())) return false;
  const plan = await readGymPlan(env.DB, date);
  if (!plan.stored) return false;
  await ensure(env.DB);
  await env.DB.prepare("INSERT INTO gym_coach_pending(user_id,workout_date,source_json) VALUES(?,?,?) ON CONFLICT(user_id,workout_date) DO UPDATE SET source_json=excluded.source_json").bind(env.USER_ID, date, JSON.stringify(plan.values)).run();
  return true;
}

// The planned sets alone: opening the workout may add its times to the header, which is no edit.
const plannedSets = values => JSON.stringify((values || []).slice(7).filter(r => r?.[1]).map(r => [0, 1, 2, 3, 4, 11, 12, 13, 14, 15].map(i => String(r[i] ?? ""))));
const sameSets = (a, b) => plannedSets(a) === plannedSets(b);

// Each exercise's work sets in the plan's order, a left and right side as one set.
function workSets(values) {
  const out = new Map();
  for (const r of parseStrengthPlan(values).rows) {
    if (r.type !== "WORK" || r.side === "P") continue;
    if (!out.has(r.exercise)) out.set(r.exercise, []);
    out.get(r.exercise).push({ kg: r.plannedKg, reps: String(r.plannedReps ?? "") });
  }
  return out;
}
const topKg = sets => Math.max(0, ...sets.map(s => Number(s.kg) || 0));
const repsOf = sets => sets.find(s => (Number(s.kg) || 0) === topKg(sets))?.reps || "";

// What differs between two stored plans, one entry per row of the card. The
// numbers go as they are (kg); the app writes them in the athlete's units.
export function gymChanges(before, after) {
  const was = workSets(before), now = workSets(after), changes = [];
  const gone = [...was.keys()].filter(name => !now.has(name));
  for (const [name, sets] of now) {
    const old = was.get(name);
    if (!old) {
      const at = gone.findIndex(g => EXERCISES[g] && EXERCISES[g].muscle === EXERCISES[name]?.muscle);
      const instead = at < 0 ? null : gone.splice(at, 1)[0];
      changes.push({ kind: instead ? "swap" : "added", exercise: name, ...(instead ? { instead } : {}), sets: sets.length, reps: repsOf(sets), kg: topKg(sets) || null });
      continue;
    }
    if (topKg(old) !== topKg(sets)) changes.push({ kind: "weight", exercise: name, from: topKg(old), to: topKg(sets) });
    if (old.length !== sets.length) changes.push({ kind: "sets", exercise: name, from: old.length, to: sets.length });
    if (repsOf(old) !== repsOf(sets)) changes.push({ kind: "reps", exercise: name, fromReps: repsOf(old), toReps: repsOf(sets) });
  }
  for (const name of gone) changes.push({ kind: "removed", exercise: name });
  // The order alone is no reason to ask; with other changes it is said too.
  const kept = map => [...map.keys()].filter(name => was.has(name) && now.has(name)).join("|");
  if (changes.length && kept(was) !== kept(now)) changes.push({ kind: "order" });
  return changes;
}

// One or two sentences why: the coach's own (gym-compose.js keeps pain and
// health out of it) when it changed the session, the rules' about the weights.
export function changesReason(changes, why) {
  const weights = changes.some(c => c.kind === "weight"), session = changes.some(c => ["swap", "added", "removed", "sets", "order"].includes(c.kind));
  const own = session && why ? String(why).match(/^.*?[.!?](?=\s|$)/s)?.[0] || String(why).replace(/[.!?]?$/, ".") : null;
  const rule = weights ? L("Váhy se řídí tvými posledními sériemi.", "The weights follow your latest sets.") : null;
  return [own, rule].filter(Boolean).join(" ") || L("Trénink je přepočítaný podle dneška.", "The session is rebuilt for today.");
}

const setRow = (env, date, status, { source = null, plan = null, view = null } = {}) =>
  env.DB.prepare("INSERT INTO gym_morning_changes(user_id,workout_date,status,source_json,plan_json,view_json,updated_at) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,workout_date) DO UPDATE SET status=excluded.status,source_json=excluded.source_json,plan_json=excluded.plan_json,view_json=excluded.view_json,updated_at=CURRENT_TIMESTAMP").bind(env.USER_ID, date, status, source, plan, view).run();

// Today's marked session, edited by the coach and kept as a suggestion.
// `build` makes the strength context (strength-context.js), `ask` the model call.
async function compose(env, { build, ask, date, source }) {
  const context = await build(env, date);
  if (context?.status !== "ok") return "context";
  const name = String(source[2]?.[3] || "").trim() || null, exercises = sessionOf({ rows: source.slice(7) });
  if (!exercises.length) return "empty";
  // The week's session rebuilt for this morning: the brief the coach edits.
  const options = { durationMinutes: (Number(source[4]?.[1]) || 60) + routineMinutes(source) };
  const plan = generateStrengthPlan(context, { ...options, coachSession: { exercises, name, why: null } });
  const own = await coachGymSession(env, { context, options, plan, ...(ask ? { ask } : {}) });
  // Without the coach the rebuilt session is still offered: its weights follow
  // the sets done since the week saved it (Petr 2026-11-30).
  const out = own.coach?.composed ? own : plan;
  delete out.swaps;
  // The workout keeps its name: a new one would be a change the card does not show.
  const values = await storedPlanValues(env.DB, { ...out, planName: name || out.planName });
  const changes = gymChanges(source, values);
  if (!changes.length) return "same";
  await setRow(env, date, "offered", { source: JSON.stringify(source), plan: JSON.stringify(values), view: JSON.stringify({ reason: changesReason(changes, own.coach?.why), changes }) });
  return own.coach?.composed ? "composed" : "rules";
}

// What the card shows now: { state: "offered", reason, changes }, "applied"
// (with Undo), "edited", "writing", or "none". Never once the workout has started.
async function shown(env, row, date) {
  const none = { state: "none" };
  if (!row || !["writing", "offered", "applied"].includes(row.status)) return none;
  if (row.status === "writing") return Date.now() - Date.parse(row.updated_at.replace(" ", "T") + "Z") < WRITING_MS ? { state: "writing" } : none;
  const plan = await readGymPlan(env.DB, date);
  if (!plan.stored || planStarted(plan.values)) return none;
  const view = JSON.parse(row.view_json);
  if (row.status === "applied") return sameSets(plan.values, JSON.parse(row.plan_json)) ? { state: "applied", count: view.changes.length } : none;
  return sameSets(plan.values, JSON.parse(row.source_json)) ? { state: "offered", ...view } : { state: "edited" };
}

const readRow = (env, date) => env.DB.prepare("SELECT status,source_json,plan_json,view_json,updated_at FROM gym_morning_changes WHERE user_id=? AND workout_date=?").bind(env.USER_ID, date).first().catch(() => null);

export async function morningGym(env, { build, ask, date = localToday(), later = null } = {}) {
  if (!coachFirstGymOn(env)) return { state: "none" };
  const row = await readRow(env, date);
  if (row) return shown(env, row, date);
  // Ill, injured or on a break: nothing is offered, and the mark waits.
  const state = await getAthleteState(env.DB).catch(() => null);
  if (state?.status && state.status !== "active") return { state: "none" };
  // No table yet: nobody has saved a week day since this came out (made at marking).
  // The mark is taken and removed in one statement, so two requests at once run the coach once.
  const mark = await env.DB.prepare("DELETE FROM gym_coach_pending WHERE user_id=? AND workout_date=? RETURNING source_json").bind(env.USER_ID, date).first().catch(() => null);
  if (!mark) return { state: "none" };
  await ensureChanges(env.DB);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM gym_coach_pending WHERE user_id=? AND workout_date<?").bind(env.USER_ID, date),
    env.DB.prepare("DELETE FROM gym_morning_changes WHERE user_id=? AND workout_date<?").bind(env.USER_ID, date)
  ]);
  const source = JSON.parse(mark.source_json), current = await readGymPlan(env.DB, date);
  if (!current.stored || planStarted(current.values) || !sameSets(current.values, source)) return { state: "none" };
  await setRow(env, date, "writing");
  // Finished even when the app stops waiting: the next ask finds it.
  const work = compose(env, { build, ask, date, source }).catch(error => { console.error("Gym morning failed", error.message); return "error"; })
    .then(async result => { console.log(JSON.stringify({ gym_morning: result })); if (["error", "context", "empty", "same"].includes(result)) await setRow(env, date, "none"); });
  later?.(work);
  await work;
  return shown(env, await readRow(env, date), date);
}

// Apply changes, Keep plan and Undo. Every write of the plan is conditional on
// the values just read, so a set logged at the same moment is never lost.
// `sync` puts the changed session into the calendar's event (routes-gym.js).
export async function decideMorningGym(env, action, { date = localToday(), sync = null } = {}) {
  const row = await readRow(env, date), gone = () => new Error(L("Úprava už není k dispozici.", "These changes are no longer available."));
  const setStatus = async (from, to) => (await env.DB.prepare("UPDATE gym_morning_changes SET status=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND status=?").bind(to, env.USER_ID, date, from).run()).meta?.changes === 1;
  if (action === "keep") {
    if (row?.status !== "kept" && !await setStatus("offered", "kept")) throw gone();
    return { state: "none" };
  }
  if (action !== "apply" && action !== "undo") throw new Error(L("Neplatná akce.", "Invalid action."));
  const [from, to] = action === "apply" ? ["offered", "applied"] : ["applied", "offered"];
  // Sent twice (a lost answer): the first one already did it.
  if (row?.status === to) return shown(env, row, date);
  if (row?.status !== from) throw gone();
  if (action === "apply") assertTrainingAllowed(await getAthleteState(env.DB));
  const [old, next] = action === "apply" ? [row.source_json, row.plan_json] : [row.plan_json, row.source_json];
  const plan = await readGymPlan(env.DB, date);
  if (!plan.stored || planStarted(plan.values)) throw new Error(L("Trénink už začal, plán zůstal beze změny.", "The workout has already started, so the plan stays as it is."));
  if (!sameSets(plan.values, JSON.parse(old))) return shown(env, row, date);
  const saved = await env.DB.prepare("UPDATE gym_plans SET values_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND values_json=?").bind(next, env.USER_ID, date, JSON.stringify(plan.values)).run();
  if (saved.meta?.changes === 1) {
    await setStatus(from, to);
    await sync?.(JSON.parse(next)).catch(error => console.error("Gym morning calendar failed", error.message));
  }
  return shown(env, await readRow(env, date), date);
}
