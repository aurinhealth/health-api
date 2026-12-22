// Strength workouts live in D1 (gym_plans): one editable plan per user and
// day, stored in the layout the dashboard uses (title rows 1–7, the column
// header on row 7, sets from row 8). Completed sets go to strength_sets.
import { L, lang, textLang } from './lang.js';
import { parseStrengthPlan, importStrengthHistory, getStrengthHistory } from "./strength-history.js";
import { strengthSetOptions } from './gym-set-options.js';
import { intensityOf } from './gym-intensity.js';
import { splitSides, sideBalance, lastSideChoice } from './gym-sides.js';
import { routinesRow, freeTimeTook, FREE_ROUTINE } from './stretching.js';
import { estimateStrengthTiming } from './strength-timing.js';
import { EXERCISES } from './strength-generator.js';
import { renamedPlan } from './strength-normalization.js';

export const GYM_PLAN_COLUMNS = ["Typ", "Cvik", "Série", "Plán kg", "Plán reps", "Skutečně kg", "Skutečně reps", "RPE", "Hotovo", "Poznámka", "Video", "Do selhání", "Supersérie", "Strana", "Intenzita", "Kladka"];
const MAX_ROWS = 100;
const DONE = new Set(["TRUE", "true", "1", "ANO", "ano", "✓", "☑"]);

export async function ensureGymPlans(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS gym_plans (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, values_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, workout_date))").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS gym_plan_cancellations (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, event_json TEXT, cancelled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, workout_date))").run();
}

export function emptyPlanValues(date) {
  return [["ADAPTIVNÍ SILOVÝ TRÉNINK"], [""], ["Datum", date], [], [], [], GYM_PLAN_COLUMNS];
}

export async function readGymPlan(db, date, { includeCancelled = false } = {}) {
  await ensureGymPlans(db);
  // Both in one database trip.
  const [row, cancellation] = await Promise.all([db.prepare("SELECT values_json FROM gym_plans WHERE user_id=? AND workout_date=?").bind(db.userId, date).first(),
    db.prepare("SELECT event_json FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?").bind(db.userId, date).first()]);
  let values = null;
  try { values = row?.values_json ? JSON.parse(row.values_json) : null; } catch { values = null; }
  // A plan saved before the exercises were renamed gets the new names once, in
  // the row too: later edits write only while the stored plan is what they read.
  const renamed = renamedPlan(values);
  if (renamed !== values) {
    const json = JSON.stringify(renamed);
    await db.prepare("UPDATE gym_plans SET values_json=? WHERE user_id=? AND workout_date=? AND values_json=?").bind(json, db.userId, date, row.values_json).run().catch(error => console.error("Gym plan rename failed", error.message));
    // The morning coach's mark follows the plan (gym-morning.js); the table may not be there yet.
    await db.prepare("UPDATE gym_coach_pending SET source_json=? WHERE user_id=? AND workout_date=? AND source_json=?").bind(json, db.userId, date, row.values_json).run().catch(() => {});
    values = renamed;
  }
  const visible = !cancellation || includeCancelled;
  return { date, values: visible && Array.isArray(values) && values.length ? values : emptyPlanValues(date), stored: visible && Boolean(values), cancelled: Boolean(cancellation), recoverable: Boolean(cancellation && values), cancelledEvent: includeCancelled && cancellation?.event_json ? JSON.parse(cancellation.event_json) : null };
}

// Keep the original plan and every completed set; cancellation only hides the
// outstanding workout from the dashboard, coach and automatic generation.
export async function cancelGymPlan(db, date, event = null) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw new Error(L("Neplatné datum.", "Invalid date."));
  await ensureGymPlans(db);
  await db.prepare("INSERT INTO gym_plan_cancellations(user_id,workout_date,event_json) VALUES(?,?,?) ON CONFLICT(user_id,workout_date) DO UPDATE SET event_json=COALESCE(excluded.event_json,gym_plan_cancellations.event_json),cancelled_at=CURRENT_TIMESTAMP").bind(db.userId, date, event ? JSON.stringify(event) : null).run();
}

// Zahodit trénink: the day's plan goes with its cancellation and its
// completed sets, so the day is as if the workout was never planned.
export async function discardGymPlan(db, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw new Error(L("Neplatné datum.", "Invalid date."));
  await ensureGymPlans(db);
  await db.prepare("DELETE FROM gym_plans WHERE user_id=? AND workout_date=?").bind(db.userId, date).run();
  await db.prepare("DELETE FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?").bind(db.userId, date).run();
}

export async function restoreGymPlan(db, date) {
  await ensureGymPlans(db);
  await db.prepare("DELETE FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?").bind(db.userId, date).run();
}

// A strength event moved in the calendar takes its plan along, so the
// exercises are on the day the workout now is. A plan with logged sets, or a
// target day that already has its own plan, stays where it is (reason says
// which). A cancelled plan on the target day without logged sets is only
// hidden, so the moved one takes its place. Logged as the week list counts it
// (plan-context.js): ticked off or reps written in, not a weight left behind.
const loggedRows = values => values.slice(7).filter(r => r?.[1] && (DONE.has(String(r?.[8] ?? "")) || Number(r?.[6]) > 0)).length;

export async function moveGymPlan(db, from, to, { overwrite = false } = {}) {
  const valid = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
  if (!valid(from) || !valid(to) || from === to) return { moved: false, reason: "invalid" };
  const source = await readGymPlan(db, from), target = await readGymPlan(db, to, { includeCancelled: true });
  if (!source.stored) return { moved: false, reason: "missing" };
  if (target.stored && loggedRows(target.values)) return { moved: false, reason: "target_logged" };
  if (target.stored && !overwrite && !target.cancelled) return { moved: false, reason: "target" };
  if (loggedRows(source.values)) return { moved: false, reason: "logged" };
  await saveGymPlan(db, to, redated(source.values, from, to));
  await restoreGymPlan(db, to);
  await db.prepare("DELETE FROM gym_plans WHERE user_id=? AND workout_date=?").bind(db.userId, from).run();
  return { moved: true };
}

// The plan's own date (title and Datum row) set to the day it now is on.
function redated(stored, from, to) {
  const label = d => d.split("-").reverse().join(". ");
  const values = stored.map(r => Array.isArray(r) ? [...r] : r);
  if (typeof values[1]?.[0] === "string") values[1][0] = values[1][0].replace(label(from), label(to));
  if (values[2]?.[0] === "Datum") values[2][1] = to;
  return values;
}

// Two gym days trade their plans (a session moved onto a day that already
// has one). Neither may have logged sets; when only one day has a live plan
// it moves, and with none there is nothing to trade (reason "none").
export async function swapGymPlans(db, a, b) {
  const valid = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
  if (!valid(a) || !valid(b) || a === b) return { swapped: false, reason: "invalid" };
  const first = await readGymPlan(db, a), second = await readGymPlan(db, b, { includeCancelled: true });
  const live = second.stored && !second.cancelled;
  // One side without a plan (a strength event alone): the plan there is moves.
  if (!first.stored || !live) {
    if (!first.stored && !live) return { swapped: false, moved: false, reason: "none" };
    const moved = first.stored ? await moveGymPlan(db, a, b) : await moveGymPlan(db, b, a);
    return { swapped: false, moved: moved.moved, reason: moved.reason };
  }
  if (loggedRows(first.values)) return { swapped: false, reason: "logged" };
  if (loggedRows(second.values)) return { swapped: false, reason: "target_logged" };
  // One batch: a failed second write must not leave both days with the same plan.
  const save = (date, values) => db.prepare("INSERT INTO gym_plans(user_id,workout_date,values_json,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,workout_date) DO UPDATE SET values_json=excluded.values_json,updated_at=CURRENT_TIMESTAMP").bind(db.userId, date, JSON.stringify(values));
  await db.batch([save(b, redated(first.values, a, b)), save(a, redated(second.values, b, a))]);
  return { swapped: true };
}

export async function saveGymPlan(db, date, values) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw new Error("Invalid date; expected YYYY-MM-DD");
  if (!Array.isArray(values)) throw new Error("values must be a 2D array");
  await ensureGymPlans(db);
  await db.prepare("INSERT INTO gym_plans(user_id,workout_date,values_json,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,workout_date) DO UPDATE SET values_json=excluded.values_json,updated_at=CURRENT_TIMESTAMP").bind(db.userId, date, JSON.stringify(values)).run();
}

const videoUrl = exercise => "https://www.youtube.com/results?search_query=" + encodeURIComponent(String(exercise || "").trim() + " exercise technique");

// The stored time limit is the lifting's share of the chosen time (timing.liftMinutes):
// the app and gymPlanMinutes add the warm-up, the stretching and the cardio to it.
// A generated plan ({date, rows, planName, rationale, protectedLegs, loadFactor, warmup, stretching}) in the stored layout.
export function planValues(body = {}) {
  const date = String(body.date || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid date; expected YYYY-MM-DD");
  const rows = Array.isArray(body.rows) ? body.rows : [];
  if (!rows.length) throw new Error("rows must be a non-empty 2D array");
  if (rows.length > MAX_ROWS) throw new Error(`Too many workout rows; maximum is ${MAX_ROWS}`);
  const planName = String(body.planName || L("Dnešní trénink", "Today's workout")).trim();
  const load = Number(body.loadFactor);
  const header = [
    // The language it is written in (gym-language.js).
    ["ADAPTIVNÍ SILOVÝ TRÉNINK", textLang()],
    [planName + "  •  " + date.split("-").reverse().join(". ")],
    ["Datum", date, "Plán", planName, "Nohy", body.protectedLegs === true ? "CHRÁNĚNO" : "NORMÁLNĚ", "Load", Number.isFinite(load) ? load.toFixed(2).replace(".", ",") : "—"],
    ["Poznámka", String(body.rationale || "").trim()],
    body.timing ? ['Časový limit (min)', body.timing.liftMinutes ?? body.timing.requestedMinutes, 'Odhad (min)', body.timing.estimatedMinutes] : [], routinesRow(body),
    GYM_PLAN_COLUMNS
  ];
  const sets = rows.map(row => {
    const r = Array.from({ length: GYM_PLAN_COLUMNS.length }, (_, i) => row?.[i] == null ? "" : row[i]);
    const options=strengthSetOptions({toFailure:r[11],superset:r[12],side:r[13]});
    r[11]=options.toFailure?'TRUE':'FALSE';r[12]=options.superset;r[13]=options.side;r[14]=intensityOf(r[14]);r[15]=['1','2'].includes(String(r[15]))?String(r[15]):'';
    if (String(r[0]).toUpperCase() === 'DROP') r[0] = 'DROP';
    // Sheet-era hyperlink formulas and placeholders become a plain link; only
    // http(s), so a javascript: link never reaches the Video button.
    if (!/^https?:\/\//i.test(String(r[10])) && r[1]) {
      const link = String(r[10]).match(/HYPERLINK\(\s*"([^"]+)"/i)?.[1] || "";
      r[10] = /^https?:\/\//i.test(link) ? link : videoUrl(r[1]);
    }
    return r;
  });
  return [...header, ...sets];
}

export async function storedPlanValues(db, body) {
  // One-sided exercises go L and P, the lagging side one set more (gym-sides.js).
  const history = await getStrengthHistory(db, 500).catch(() => []);
  const weaker = Object.fromEntries(sideBalance(history).filter(b => b.weaker).map(b => [b.exercise, b.weaker]));
  const all = Array.isArray(body.rows) ? splitSides(body.rows, { columns: GYM_PLAN_COLUMNS.length, weaker, choice: lastSideChoice(history), catalog: EXERCISES }) : null;
  // Cut at MAX_ROWS without leaving a left side whose right side fell off.
  const split = all ? all.slice(0, MAX_ROWS) : body.rows;
  const cut = all?.[MAX_ROWS], pairOf = r => r?.[13] === 'L' && cut?.[13] === 'P' && r[1] === cut[1] && String(r[2]) === String(cut[2]);
  while (all && split.length && pairOf(split.at(-1))) split.pop();
  // Kladka: the cable ratio the planned kg are in, the exercise's newest
  // known one (strength-history.js cableUnits gave the weights in it).
  const units = new Map(history.filter(r => r.cable_units).map(r => [r.exercise, r.cable_units]));
  const rows = Array.isArray(split) ? split.map(row => Array.isArray(row) && !row[15] && units.has(row[1]) ? Object.assign([...row], { 15: String(units.get(row[1])) }) : row) : split;
  return planValues({ ...body, rows });
}

// A new plan in place of the day's stored one (Chat v1, another focus): only
// while the stored plan is still exactly `source`, in one conditional write, so
// a set logged meanwhile is never overwritten. False when it changed.
export async function replaceStrengthPlanInDb(db, body, source) {
  const values = await storedPlanValues(db, body);
  const saved = await db.prepare("UPDATE gym_plans SET values_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND values_json=?").bind(JSON.stringify(values), db.userId, body.date, JSON.stringify(source)).run();
  return saved.meta?.changes === 1;
}

export async function writeStrengthPlanToDb(db, body) {
  const values = await storedPlanValues(db, body);
  await saveGymPlan(db, body.date, values);
  await restoreGymPlan(db, body.date);
  return { status: "ok", storage: "d1", workoutDate: body.date, rowsWritten: values.length - 7, previousWorkoutSynced: false };
}

// Completed sets of a stored plan into the history, with the same keys the
// dashboard uses when it saves (manual:<date>:<n>), so nothing is counted twice.
export async function syncGymPlanHistory(db, values) {
  const parsed = parseStrengthPlan(values);
  if (!parsed.date) return { status: "ok", completedRows: 0, parsed };
  const sets = parsed.rows.filter(r => r.completed || DONE.has(String(r.completed))).map(r => ({ type: r.type, exercise: r.exercise, setNo: r.setNo, plannedKg: r.plannedKg, plannedReps: r.plannedReps, actualKg: r.actualKg, actualReps: r.actualReps, rpe: r.rpe, completed: true, note: r.note,toFailure:r.toFailure,superset:r.superset,side:r.side,intensity:r.intensity,cableRatio:r.cableRatio }));
  if (sets.length) await importStrengthHistory(db, { date: parsed.date, sets });
  return { status: "ok", completedRows: sets.length, parsed };
}

// How long the stored day's lifting is, for the calendar and the cards: the
// chosen time, or the plan's stored estimate (to 5 min) when the generator made
// it more than 10 min shorter (a very short night gives four exercises, not
// the 1 h 15 min that was asked; Petr 2026-12-10).
export function gymLiftMinutes(values) {
  const limit = values?.[4]?.[0] === 'Časový limit (min)' ? Number(values[4][1]) || 0 : 0;
  if (!(limit > 0)) return 0;
  // The estimate the plan was written with (the generator's, kept up by the
  // edits that change the length); stored rows count a one-sided set twice.
  const real = values[4][2] === 'Odhad (min)' ? Number(values[4][3]) || 0 : 0;
  return real > 0 && real < limit - 10 ? Math.ceil(real / 5) * 5 : limit;
}

// The day's gym plan as a planned workout for the energy target (index.js
// energyForDate): its exercises' estimated length (strength-timing.js), as
// the workout shows it. Null without a stored plan or when it is cancelled.
export async function appGymPlanWorkout(db, userId, date) {
  const [row, cancellation] = await Promise.all([db.prepare("SELECT values_json FROM gym_plans WHERE user_id=? AND workout_date=?").bind(userId, date).first(),
    db.prepare("SELECT 1 AS x FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?").bind(userId, date).first()]);
  if (!row?.values_json || cancellation) return null;
  let values = null;
  try { values = renamedPlan(JSON.parse(row.values_json)); } catch { return null; }
  const rows = Array.isArray(values) ? values.slice(7).filter(r => r?.[1]) : [];
  if (!rows.length) return null;
  const minutes = estimateStrengthTiming(rows, EXERCISES, 90).estimatedMinutes;
  if (!(minutes > 0)) return null;
  return { id: "gym:" + date, type: "WeightTraining", name: String(values[2]?.[3] || "").slice(0, 120) || "Gym", start: date, durationHours: minutes / 60, tss: null, cycling: false };
}

// The setup with `freeTook` (minutes per part) when a part is set to Free time,
// read from the last 15 plans before `date` (15 rows read, only for Free time).
export async function withFreeTook(db, setup, date) {
  if (!setup || (setup.warmupRoutine !== FREE_ROUTINE && setup.stretchingRoutine !== FREE_ROUTINE)) return setup;
  try {
    const rows = (await db.prepare(`SELECT values_json FROM gym_plans WHERE user_id=? AND workout_date<? ORDER BY workout_date DESC LIMIT 15`).bind(db.userId, String(date || '9999-12-31')).all()).results || [];
    const took = freeTimeTook(rows.map(r => { try { return JSON.parse(r.values_json); } catch { return null; } }));
    const kinds = Object.entries(took || {}).filter(([kind]) => setup[kind + 'Routine'] === FREE_ROUTINE);
    return kinds.length ? { ...setup, freeTook: Object.fromEntries(kinds) } : setup;
  } catch { return setup; }
}
