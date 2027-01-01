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
import { gymRunning } from "./plan-context.js";
import { exercisePreferences } from "./exercise-feedback.js";
import { parseStrengthPlan } from "./strength-history.js";
import { renamedPlan } from "./strength-normalization.js";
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
  await env.DB.batch([
    env.DB.prepare("DELETE FROM gym_coach_pending WHERE user_id=? AND workout_date<?").bind(env.USER_ID, localToday()),
    env.DB.prepare("INSERT INTO gym_coach_pending(user_id,workout_date,source_json) VALUES(?,?,?) ON CONFLICT(user_id,workout_date) DO UPDATE SET source_json=excluded.source_json").bind(env.USER_ID, date, JSON.stringify(plan.values))
  ]);
  return true;
}

// The planned sets alone: opening the workout may add its times to the header, which is no edit.
const plannedSets = values => JSON.stringify((renamedPlan(values) || []).slice(7).filter(r => r?.[1]).map(r => [0, 1, 2, 3, 4, 11, 12, 13, 14, 15].map(i => String(r[i] ?? ""))));
const sameSets = (a, b) => plannedSets(a) === plannedSets(b);

// Logged sets, or the workout open in the app with none logged yet.
const started = values => planStarted(values) || gymRunning(values);
// The day's own warm-up, cardio and stretching choices and times (row 5) stay
// as they are now, whichever sets the plan gets.
const keepParts = (values, now) => values.map((row, i) => i === 5 ? now[5] : row);

// Each exercise's work sets in the plan's order. A left and right side are one
// set; a weaker side's extra set is only a detail (gym-sides.js).
function workSets(values) {
  const out = new Map();
  for (const r of parseStrengthPlan(values).rows) {
    if (r.type === "WARMUP") continue;
    if (!out.has(r.exercise)) out.set(r.exercise, { sets: [], sides: new Map(), details: [], ratio: null });
    const e = out.get(r.exercise);
    e.ratio ||= r.cableRatio;
    e.details.push([r.type, r.side || "", r.toFailure || false, r.superset || "", r.intensity || ""].join(":"));
    if (r.type !== "WORK") continue;
    const set = { kg: Number(r.plannedKg) || 0, reps: String(r.plannedReps ?? "") };
    if (!r.side) { e.sets.push(set); continue; }
    const other = e.sides.get(r.setNo);
    if (other && other !== r.side) e.sets.push(set);
    e.sides.set(r.setNo, r.side);
  }
  return out;
}
const topKg = sets => Math.max(0, ...sets.map(s => s.kg));
const repsOf = sets => sets.find(s => s.kg === topKg(sets))?.reps || "";

// What differs between two stored plans, one entry per row of the card. The
// numbers go as they are (kg); the app writes them in the athlete's units.
export function gymChanges(before, after) {
  const was = workSets(before), now = workSets(after), changes = [];
  const gone = [...was.keys()].filter(name => !now.has(name));
  let details = false;
  for (const [name, { sets, ratio, details: how }] of now) {
    const old = was.get(name);
    if (!old) {
      const at = gone.findIndex(g => EXERCISES[g] && EXERCISES[g].muscle === EXERCISES[name]?.muscle);
      const instead = at < 0 ? null : gone.splice(at, 1)[0];
      changes.push({ kind: instead ? "swap" : "added", exercise: name, ...(instead ? { instead } : {}), sets: sets.length, reps: repsOf(sets), kg: topKg(sets) || null });
      continue;
    }
    // The same resistance on another pulley is no change of the weight.
    const scale = ratio && old.ratio ? ratio / old.ratio : 1, from = Math.round(topKg(old.sets) * scale * 100) / 100, to = topKg(sets);
    if (Math.abs(from - to) > 0.01) changes.push({ kind: "weight", exercise: name, from: from || null, to: to || null });
    if (old.sets.length !== sets.length) changes.push({ kind: "sets", exercise: name, from: old.sets.length, to: sets.length });
    if (repsOf(old.sets) !== repsOf(sets)) changes.push({ kind: "reps", exercise: name, fromReps: repsOf(old.sets), toReps: repsOf(sets) });
    if (old.sets.length === sets.length && old.details.join() !== how.join()) details = true;
  }
  for (const name of gone) changes.push({ kind: "removed", exercise: name });
  // The order, or a set's details (superset, drop set, to failure, one more for
  // a side), alone is no reason to ask; with other changes it is said too.
  const kept = map => [...map.keys()].filter(name => was.has(name) && now.has(name)).join("|");
  if (changes.length && kept(was) !== kept(now)) changes.push({ kind: "order" });
  if (changes.length && details) changes.push({ kind: "details" });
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

// The explanation under the workout: why the week chose this session stays, as
// the morning changes its weights and sets, not the choice. The coach's reason
// or today's lighter day goes first, and the time is the new one.
const TIME = / (?:Časový plán|Time plan): /;
export function keepReason(source, values, { coach, deload } = {}) {
  const was = String(source[3]?.[1] || "").split(TIME)[0].trim(), now = String(values[3]?.[1] || ""), at = now.search(TIME);
  if (!was || source[0]?.[1] !== values[0]?.[1]) return values;
  const first = [deload?.reason, coach?.why].filter(t => t && !was.includes(t));
  return values.map((row, i) => i === 3 ? [row[0], [...first, was].join(" ") + (at < 0 ? "" : now.slice(at))] : row);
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
  const taste = await exercisePreferences(env.DB);
  const options = { durationMinutes: (Number(source[4]?.[1]) || 60) + routineMinutes(source), likedExercises: taste.liked, dislikedExercises: taste.disliked };
  const plan = generateStrengthPlan(context, { ...options, coachSession: { exercises, name, why: null } });
  const own = await coachGymSession(env, { context, options, plan, ...(ask ? { ask } : {}) });
  // Without the coach the rebuilt session is still offered: its weights follow
  // the sets done since the week saved it (Petr 2026-11-30).
  const out = own.coach?.composed ? own : plan;
  delete out.swaps;
  // The workout keeps its name: a new one would be a change the card does not show.
  const values = keepReason(source, await storedPlanValues(env.DB, { ...out, planName: name || out.planName }), out);
  const changes = gymChanges(source, values);
  if (!changes.length) return "same";
  await setRow(env, date, "offered", { source: JSON.stringify(source), plan: JSON.stringify(values), view: JSON.stringify({ reason: changesReason(changes, own.coach?.why), changes }) });
  return own.coach?.composed ? "composed" : "rules";
}

// Ill, injured or on a break: nothing is offered.
async function onBreak(env) {
  const state = await getAthleteState(env.DB).catch(() => null);
  return Boolean(state?.status && state.status !== "active");
}

// What the card shows now: { state: "offered", reason, changes }, "applied"
// (with Undo), "edited", "writing", or "none". Never once the workout has started.
async function shown(env, row, date) {
  const none = { state: "none" };
  if (!row || !["writing", "offered", "applied"].includes(row.status)) return none;
  if (row.status === "writing") return Date.now() - Date.parse(row.updated_at.replace(" ", "T") + "Z") < WRITING_MS ? { state: "writing" } : none;
  const plan = await readGymPlan(env.DB, date);
  if (!plan.stored || started(plan.values)) return none;
  const view = JSON.parse(row.view_json);
  if (row.status === "applied") return sameSets(plan.values, JSON.parse(row.plan_json)) ? { state: "applied", count: view.changes.length } : none;
  if (await onBreak(env)) return none;
  return sameSets(plan.values, JSON.parse(row.source_json)) ? { state: "offered", ...view } : { state: "edited" };
}

const readRow = (env, date) => env.DB.prepare("SELECT status,source_json,plan_json,view_json,updated_at FROM gym_morning_changes WHERE user_id=? AND workout_date=?").bind(env.USER_ID, date).first().catch(() => null);

export async function morningGym(env, { build, ask, date = localToday() } = {}) {
  if (!coachFirstGymOn(env)) return { state: "none" };
  const row = await readRow(env, date);
  if (row) return shown(env, row, date);
  // The mark waits until the break is over.
  if (await onBreak(env)) return { state: "none" };
  // No table yet: nobody has saved a week day since this came out (made at marking).
  // The mark is taken and removed in one statement, so two requests at once run the coach once.
  const mark = await env.DB.prepare("DELETE FROM gym_coach_pending WHERE user_id=? AND workout_date=? RETURNING source_json").bind(env.USER_ID, date).first().catch(() => null);
  if (!mark) return { state: "none" };
  await ensureChanges(env.DB);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM gym_coach_pending WHERE user_id=? AND workout_date<?").bind(env.USER_ID, date),
    env.DB.prepare("DELETE FROM gym_morning_changes WHERE user_id=? AND workout_date<?").bind(env.USER_ID, date)
  ]);
  const source = renamedPlan(JSON.parse(mark.source_json)), current = await readGymPlan(env.DB, date);
  if (!current.stored || started(current.values) || !sameSets(current.values, source)) return { state: "none" };
  await setRow(env, date, "writing");
  const result = await compose(env, { build, ask, date, source }).catch(error => { console.error("Gym morning failed", error.message); return "error"; });
  console.log(JSON.stringify({ gym_morning: result }));
  if (["error", "context", "empty", "same"].includes(result)) await setRow(env, date, "none");
  return shown(env, await readRow(env, date), date);
}

// Apply changes, Keep plan and Undo. Every write of the plan is conditional on
// the values just read, so a set logged at the same moment is never lost.
// `sync` puts the changed session into the calendar's event (routes-gym.js).
export async function decideMorningGym(env, action, { date = localToday(), sync = null } = {}) {
  const row = await readRow(env, date), gone = () => new Error(L("Úprava už není k dispozici.", "These changes are no longer available."));
  if (action === "keep") {
    if (row?.status !== "kept" && (await env.DB.prepare("UPDATE gym_morning_changes SET status='kept',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND status='offered'").bind(env.USER_ID, date).run()).meta?.changes !== 1) throw gone();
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
  if (!plan.stored || started(plan.values)) throw new Error(L("Trénink už začal, plán zůstal beze změny.", "The workout has already started, so the plan stays as it is."));
  if (!sameSets(plan.values, JSON.parse(old))) return shown(env, row, date);
  const values = keepParts(renamedPlan(JSON.parse(next)), plan.values), now = JSON.stringify(plan.values), then = JSON.stringify(values);
  // The plan and the card's state in one transaction, each only when the other fits.
  const [saved] = await env.DB.batch([
    env.DB.prepare("UPDATE gym_plans SET values_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND values_json=? AND EXISTS (SELECT 1 FROM gym_morning_changes c WHERE c.user_id=? AND c.workout_date=? AND c.status=?)").bind(then, env.USER_ID, date, now, env.USER_ID, date, from),
    env.DB.prepare("UPDATE gym_morning_changes SET status=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND status=? AND EXISTS (SELECT 1 FROM gym_plans p WHERE p.user_id=? AND p.workout_date=? AND p.values_json=?)").bind(to, env.USER_ID, date, from, env.USER_ID, date, then)
  ]);
  if (saved.meta?.changes === 1) await sync?.(values).catch(error => console.error("Gym morning calendar failed", error.message));
  return shown(env, await readRow(env, date), date);
}
