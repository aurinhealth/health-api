import { intensityRpe } from './gym-intensity.js';
import { normalizeExerciseName, placeholders, storedNames } from "./strength-normalization.js";
import { strengthSetOptions, strengthOptionNote } from './gym-set-options.js';
import { progressionDecision } from './strength-intelligence.js';

const PLAN_TITLE = "Dnešní trénink";
const VISIBLE_HEADER_ROW = ["Typ", "Cvik", "Série", "Plán kg", "Plán reps", "Skutečně kg", "Skutečně reps", "RPE", "Hotovo", "Poznámka", "Video"];
const LEGACY_HEADER_ROW = [...VISIBLE_HEADER_ROW, "Náhrada cviku", "Provedení"];

function text(v) {
  return v == null ? "" : String(v).trim();
}

function numberOrNull(v) {
  if (v == null || text(v) === "") return null;
  const normalized = text(v).replace(/\s/g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

// A blank entry on a completed set means the prescribed performance.
// Rep ranges and timed/AMRAP targets cannot tell us how many reps were done.
export function resolveStrengthPerformance(set) {
  const fixedReps = text(set.plannedReps);
  return {
    actualKg: numberOrNull(set.actualKg) ?? numberOrNull(set.plannedKg),
    actualReps: numberOrNull(set.actualReps) ??
      (/^[0-9]+$/.test(fixedReps) && Number(fixedReps) > 0 ? Number(fixedReps) : null)
  };
}

function bool(v) {
  const s = text(v).toLowerCase();
  return s === "true" || s === "1" || s === "ano" || s === "yes" || s === "✓" || s === "☑";
}

function isoDate(v) {
  const s = text(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[.]\s*(\d{1,2})[.]\s*(\d{4})$/);
  if (m) return `${m[3]}-${String(m[2]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
  return null;
}

function getSheetDate(values) {
  for (const row of values.slice(0, 8)) {
    if (text(row?.[0]).toLowerCase() === "datum") return isoDate(row?.[1]);
  }
  return null;
}

function getHeader(values) {
  const visible = VISIBLE_HEADER_ROW.map(x => x.toLowerCase());
  const legacy = LEGACY_HEADER_ROW.map(x => x.toLowerCase());
  for (let i = 0; i < values.length; i++) {
    const row = (values[i] || []).map(x => text(x).toLowerCase());
    if (legacy.every((name, idx) => row[idx] === name)) return { index: i, legacy: true };
    if (visible.every((name, idx) => row[idx] === name)) return { index: i, legacy: false };
  }
  return { index: -1, legacy: false };
}

export function parseStrengthPlan(values) {
  if (!Array.isArray(values)) throw new Error("Sheet values must be a 2D array");
  const header = getHeader(values);
  if (header.index < 0) throw new Error(`Strength header row not found in ${PLAN_TITLE}`);

  const date = getSheetDate(values);
  const rows = [];

  for (let i = header.index + 1; i < values.length; i++) {
    const r = values[i] || [];
    const type = text(r[0]);
    const exercise = normalizeExerciseName(text(r[1]));
    if (!type && !exercise) continue;
    if (!exercise) continue;
    // DROP: a drop set, lighter right after the set above it (gym-intensity.js).
    if (!/^(WARMUP|WORK|DROP)$/i.test(type)) continue;

    rows.push({
      planRow: i + 1,
      date,
      type: type.toUpperCase(),
      exercise,
      setNo: numberOrNull(r[2]),
      plannedKg: numberOrNull(r[3]),
      plannedReps: text(r[4]),
      actualKg: numberOrNull(r[5]),
      actualReps: numberOrNull(r[6]),
      rpe: numberOrNull(r[7]),
      completed: bool(r[8]),
      note: text(r[9]),
      video: text(r[10]),
      ...strengthSetOptions({toFailure:!header.legacy&&bool(r[11]),superset:header.legacy?'':r[12],side:header.legacy?'':r[13],intensity:header.legacy?'':r[14]}),
      cableRatio: header.legacy ? null : cableRatio(r[15]),
      replacement: header.legacy ? text(r[11]) : "",
      execution: header.legacy ? text(r[12]) : ""
    });
  }

  return {
    title: PLAN_TITLE,
    date,
    headerRow: header.index + 1,
    legacyLayout: header.legacy,
    rows,
    completedRows: rows.filter(r => r.completed),
    completedCount: rows.filter(r => r.completed).length
  };
}

const cableRatio = v => [1, 2].includes(Number(v)) ? Number(v) : null;
const placeOf = v => /^[a-z0-9-]{1,40}$/.test(String(v || "")) ? String(v) : null;

// Sets done on cables with another ratio (1 full stack, 2 half: a double
// pulley) in the numbers of the exercise's newest known ratio, so progression
// compares the real resistance: 65 kg on a 2:1 cable is 32,5 kg on 1:1. A set
// with no known ratio counts as the nearest older known one (else the oldest),
// because the app asks for the ratio of the session right before the first
// known one and the sets before it were on the same machine. Exercises with no
// known ratio stay as they are. cable_units: the ratio the kg now are in;
// cable_raw: the kg as logged, so a second pass (withHistoryOf adding older
// sets) starts from them again.
// The newest of the date-sorted list on or before the date, else the first (binary search).
function nearestOlder(list, date) {
  let lo = 0, hi = list.length - 1, found = 0;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].date <= date) { found = mid; lo = mid + 1; } else hi = mid - 1; }
  return list[found];
}
export function cableUnits(rows) {
  const known = new Map();
  for (const r of rows || []) {
    const ratio = cableRatio(r.cable_ratio), name = normalizeExerciseName(text(r.exercise));
    if (ratio && name) (known.get(name) || known.set(name, []).get(name)).push({ date: text(r.workout_date), ratio });
  }
  if (!known.size) return rows;
  for (const list of known.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return rows.map(r => {
    const list = known.get(normalizeExerciseName(text(r.exercise)));
    if (!list) return r;
    const units = list[list.length - 1].ratio, date = text(r.workout_date), raw = r.cable_raw || r;
    const ratio = cableRatio(r.cable_ratio) || nearestOlder(list, date).ratio;
    const scale = kg => kg == null || kg === "" || !Number.isFinite(Number(kg)) ? kg : Number(kg) * units / ratio;
    return { ...r, actual_kg: scale(raw.actual_kg), planned_kg: scale(raw.planned_kg), cable_units: units, cable_raw: { actual_kg: raw.actual_kg, planned_kg: raw.planned_kg } };
  });
}

export async function ensureStrengthTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS strength_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      workout_date TEXT NOT NULL,
      plan_row INTEGER NOT NULL,
      type TEXT NOT NULL,
      exercise TEXT NOT NULL,
      set_no REAL,
      planned_kg REAL,
      planned_reps TEXT,
      actual_kg REAL,
      actual_reps REAL,
      rpe REAL,
      completed INTEGER NOT NULL DEFAULT 0,
      note TEXT,
      video TEXT,
      replacement TEXT,
      execution TEXT,
      source TEXT NOT NULL DEFAULT 'plan',
      source_key TEXT NOT NULL,
      cable_ratio REAL,
      place_id TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (user_id, source_key)
    )
  `).run();

  // Tables made before the cable ratio (migration 0040); tenancy.js runs a
  // schema statement once per release and database.
  for (const column of ["cable_ratio REAL", "place_id TEXT"]) await db.prepare("ALTER TABLE strength_sets ADD COLUMN " + column).run().catch(() => { /* already there */ });
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_strength_sets_user_exercise_date ON strength_sets(user_id, exercise, workout_date DESC)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_strength_sets_user_date ON strength_sets(user_id, workout_date DESC)`).run();
}

// The columns a saved set is compared on before it is written again.
const SET_FIELDS = ["source_key", "workout_date", "plan_row", "type", "exercise", "set_no", "planned_kg", "planned_reps", "actual_kg", "actual_reps", "rpe", "note", "cable_ratio", "place_id"];
// 60 and 60.0, null and "" read back from D1 as the value that was written.
function sameValue(a, b) {
  const blank = v => v === null || v === undefined || v === "";
  if (blank(a) || blank(b)) return blank(a) && blank(b);
  if (typeof a === "number" || typeof b === "number") return Number(a) === Number(b);
  return String(a) === String(b);
}

export async function importStrengthHistory(db, workout) {
  await ensureStrengthTable(db);
  const date = text(workout?.date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Invalid workout date; expected YYYY-MM-DD");
  const sets = Array.isArray(workout?.sets) ? workout.sets : [];
  if (!sets.length) throw new Error("Workout sets must be a non-empty array");

  const rows = [];
  for (let i = 0; i < sets.length; i++) {
    const s = sets[i] || {};
    const type = text(s.type || "WORK").toUpperCase();
    const exercise = normalizeExerciseName(text(s.exercise));
    if (!exercise || !/^(WARMUP|WORK|DROP)$/.test(type)) continue;
    const plannedKg = numberOrNull(s.plannedKg ?? s.actualKg);
    const plannedReps = text(s.plannedReps ?? s.actualReps);
    const { actualKg, actualReps } = resolveStrengthPerformance({ ...s, plannedKg, plannedReps });
    const setNo = numberOrNull(s.setNo);
    const options = strengthSetOptions(s);
    const rpe = options.toFailure ? 10 : numberOrNull(s.rpe) ?? intensityRpe(options.intensity);
    const note = strengthOptionNote(s);
    rows.push({ workout_date: date, plan_row: 1000000 + i + 1, type, exercise, set_no: setNo, planned_kg: plannedKg, planned_reps: plannedReps, actual_kg: actualKg, actual_reps: actualReps, rpe, note, cable_ratio: cableRatio(s.cableRatio), place_id: placeOf(workout?.placeId), source_key: `manual:${date}:${i + 1}` });
  }
  // The app saves the whole day after every set: only the sets that are new
  // or changed are written, in one trip (before: every done set again, one
  // query each, and D1 counts an unchanged upsert as a written row).
  const stored = new Map();
  for (let i = 0; i < rows.length; i += 90) {
    const keys = rows.slice(i, i + 90).map(r => r.source_key);
    const found = await db.prepare(`SELECT ${SET_FIELDS.join(", ")}, completed, source FROM strength_sets WHERE user_id = ? AND source_key IN (${keys.map(() => "?").join(",")})`).bind(db.userId, ...keys).all();
    for (const row of found.results || []) stored.set(row.source_key, row);
  }
  const changed = rows.filter(r => { const old = stored.get(r.source_key); return !old || Number(old.completed) !== 1 || old.source !== "manual" || SET_FIELDS.some(f => !sameValue(old[f], r[f])); });
  const statements = changed.map(r => db.prepare(`
      INSERT INTO strength_sets (user_id, 
        workout_date, plan_row, type, exercise, set_no, planned_kg, planned_reps,
        actual_kg, actual_reps, rpe, completed, note, video, replacement, execution,
        source, source_key, cable_ratio, place_id, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, '', '', '', 'manual', ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(user_id, source_key) DO UPDATE SET
        workout_date=excluded.workout_date,
        plan_row=excluded.plan_row,
        type=excluded.type,
        exercise=excluded.exercise,
        set_no=excluded.set_no,
        planned_kg=excluded.planned_kg,
        planned_reps=excluded.planned_reps,
        actual_kg=excluded.actual_kg,
        actual_reps=excluded.actual_reps,
        rpe=excluded.rpe,
        completed=1,
        note=excluded.note,
        cable_ratio=excluded.cable_ratio,
        place_id=excluded.place_id,
        updated_at=CURRENT_TIMESTAMP
    `).bind(db.userId,
      r.workout_date, r.plan_row, r.type, r.exercise, r.set_no, r.planned_kg, r.planned_reps,
      r.actual_kg, r.actual_reps, r.rpe, r.note, r.source_key, r.cable_ratio, r.place_id
    ));
  for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
  const imported = rows.length;

  return { status: "ok", workoutDate: date, setsImported: imported, setsWritten: changed.length, source: "manual" };
}

// A day saved from the dashboard keeps its completed sets as manual:<date>:1…n.
// When saved sets are taken out of the day, the keys after the new count go
// too, so the history keeps no set the athlete removed.
export async function removeManualSets(db, date, keep, upTo) {
  await ensureStrengthTable(db);
  let removed = 0;
  for (let i = Math.max(0, Number(keep) || 0) + 1; i <= Number(upTo); i++) {
    const result = await db.prepare("DELETE FROM strength_sets WHERE user_id = ? AND workout_date = ? AND source_key = ?").bind(db.userId, date, `manual:${date}:${i}`).run();
    removed += result.meta?.changes || 0;
  }
  return removed;
}

// drops: the drop sets too (type DROP), for the coach; progression reads work sets only.
export async function getStrengthHistory(db, limit = 100, { drops = false } = {}) {
  await ensureStrengthTable(db);
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const result = await db.prepare(`
    SELECT workout_date, plan_row, type, exercise, set_no, planned_kg, planned_reps,
           actual_kg, actual_reps, rpe, completed, note, replacement, execution,
           source, updated_at, cable_ratio
    FROM strength_sets
    WHERE user_id = ? AND completed = 1 AND type ${drops ? "IN ('WORK', 'DROP')" : "= 'WORK'"}
    ORDER BY workout_date DESC, plan_row ASC
    LIMIT ?
  `).bind(db.userId, safeLimit).all();
  return cableUnits((result.results || []).map(row => ({ ...row,...strengthSetOptions(row), exercise: normalizeExerciseName(row.exercise) })));
}

// The recent window (getStrengthHistory, 500 sets: about two months) plus the
// last sets of the named exercises however old: a swap to an exercise done
// months ago still starts from its own weight (Petr 2026-11-12, floor press
// to bench press). Read through the (user_id, exercise, workout_date) index,
// only when the window was full and only the days before it.
export async function withHistoryOf(db, history, names, limit = 200) {
  const list = [...new Set((names || []).filter(Boolean).map(String))].slice(0, 80).flatMap(storedNames);
  if (!list.length || history.length < 500) return history;
  const oldest = history.reduce((a, r) => String(r.workout_date) < a ? String(r.workout_date) : a, String(history[0].workout_date));
  // D1 takes 100 bound values: a long list with the old names goes in more reads.
  const parts = Array.from({ length: Math.ceil(list.length / 90) }, (_, i) => list.slice(i * 90, i * 90 + 90));
  const found = (await Promise.all(parts.map(part => db.prepare(`
    SELECT workout_date, plan_row, type, exercise, set_no, planned_kg, planned_reps,
           actual_kg, actual_reps, rpe, completed, note, replacement, execution,
           source, updated_at, cable_ratio
    FROM strength_sets
    WHERE user_id = ? AND completed = 1 AND type = 'WORK' AND exercise IN (${placeholders(part)}) AND workout_date <= ?
    ORDER BY workout_date DESC, plan_row ASC
    LIMIT ?
  `).bind(db.userId, ...part, oldest, limit).all().catch(() => ({ results: [] }))))).flatMap(r => r.results || []);
  const key = r => [r.workout_date, r.plan_row, normalizeExerciseName(r.exercise), r.set_no].join("|");
  const seen = new Set(history.map(key));
  const older = found.filter(r => !seen.has(key(r)))
    .map(row => ({ ...row, ...strengthSetOptions(row), exercise: normalizeExerciseName(row.exercise) }));
  return older.length ? cableUnits([...history, ...older]) : history;
}

// The last `sessions` sessions of every exercise from before `before` (at most
// 24 months back): an exercise not done within the newest 500 sets (back after
// weeks away) starts its plan from its own weights, not the catalogue's
// (Petr 2026-12-11: Pivot leg press 115 kg after 230 × 8).
export async function lastSessionsBefore(db, before, sessions = 3) {
  const result = await db.prepare(`
    SELECT workout_date, plan_row, type, exercise, set_no, planned_kg, planned_reps,
           actual_kg, actual_reps, rpe, completed, note, replacement, execution, source, updated_at, cable_ratio
    FROM (SELECT *, DENSE_RANK() OVER (PARTITION BY exercise ORDER BY workout_date DESC) AS session
          FROM strength_sets
          WHERE user_id = ? AND completed = 1 AND type = 'WORK' AND workout_date < ? AND workout_date >= date(?, '-24 months'))
    WHERE session <= ?
    ORDER BY workout_date DESC, plan_row ASC
  `).bind(db.userId, before, before, sessions).all().catch(() => ({ results: [] }));
  return cableUnits((result.results || []).map(row => ({ ...row, ...strengthSetOptions(row), exercise: normalizeExerciseName(row.exercise) })));
}

// The work sets of the last `days` days grouped by exercise and day, newest
// day first (GET /app/api/gym/history): what the app shows as "minule 82,5 kg
// × 6", the exercise's history, and the base of the next suggestion.
// target: the lower end of the planned reps ("8-10" → 8), when there was a plan.
export async function strengthSessions(db, { days = 180, today = new Date().toISOString().slice(0, 10) } = {}) {
  await ensureStrengthTable(db);
  const span = Math.min(Math.max(Number(days) || 180, 7), 730);
  const since = new Date(Date.parse(today + "T12:00:00Z") - span * 86400000).toISOString().slice(0, 10);
  const result = await db.prepare(`
    SELECT workout_date, plan_row, exercise, set_no, planned_kg, actual_kg, actual_reps, planned_reps, rpe, note, cable_ratio
    FROM strength_sets
    WHERE user_id = ? AND completed = 1 AND type = 'WORK' AND workout_date >= ?
    ORDER BY workout_date DESC, plan_row ASC
    LIMIT 4000
  `).bind(db.userId, since).all();
  return groupStrengthSessions(result.results || [], today);
}

// next: the weight the server's progression (progressionDecision) gives the
// next session, so the app's "Příště" and an exercise added on the way say
// the same as the plan (the phone's own rule used to add 2,5 kg as soon as
// every set reached the bottom of the range, whatever the effort).
export function groupStrengthSessions(rows, today = null) {
  const byExercise = new Map(), rowsOf = new Map();
  for (const row of rows || []) {
    const name = normalizeExerciseName(text(row.exercise));
    const date = text(row.workout_date).slice(0, 10);
    if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!byExercise.has(name)) byExercise.set(name, new Map());
    const days = byExercise.get(name);
    if (!days.has(date)) days.set(date, []);
    (rowsOf.get(name) || rowsOf.set(name, []).get(name)).push(row);
    const target = Number(String(row.planned_reps ?? "").match(/^\s*(\d+)/)?.[1]) || null;
    // top: the upper end of the planned reps ("8-10" → 10), what the app's
    // own rule needs to reach before it steps up (GymCoach.progressed).
    const top = Number(String(row.planned_reps ?? "").match(/(\d+)\s*$/)?.[1]) || null;
    const ratio = cableRatio(row.cable_ratio);
    days.get(date).push({ kg: numberOrNull(row.actual_kg), reps: numberOrNull(row.actual_reps), target, rpe: numberOrNull(row.rpe), top, ...(ratio ? { ratio } : {}) });
  }
  return [...byExercise.entries()].map(([name, days]) => {
    const sessions = [...days.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, sets]) => ({ date, sets }));
    const last = rowsOf.get(name).filter(r => text(r.workout_date).slice(0, 10) === sessions[0].date);
    const reps = text(last.find(r => text(r.planned_reps))?.planned_reps);
    let decision = null;
    const own = cableUnits(rowsOf.get(name)), units = own.find(r => r.cable_units)?.cable_units || null;
    try { decision = reps ? progressionDecision(own, name, reps, 1, today) : null; } catch { decision = null; }
    // next.ratio: the cable ratio next.kg is in (the newest known one), so the
    // app shows it in the numbers of today's machine.
    return decision?.kg != null ? { name, sessions, next: { kg: decision.kg, decision: decision.decision, reps, ...(units ? { ratio: units } : {}) } } : { name, sessions };
  }).sort((a, b) => b.sessions[0].date.localeCompare(a.sessions[0].date));
}
