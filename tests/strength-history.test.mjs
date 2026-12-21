import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { ensureStrengthTable, importStrengthHistory, resolveStrengthPerformance } from "../src/strength-history.js";
import { serverSource } from "./helpers/server-source.mjs";

const date = "2026-10-02";
const columns = ["Typ", "Cvik", "Série", "Plán kg", "Plán reps", "Skutečně kg", "Skutečně reps", "RPE", "Hotovo", "Poznámka", "Video"];
const sets = [
  { exercise: "Dumbbell Curl", setNo: 1, plannedKg: "12,5", plannedReps: " 10 ", actualKg: null, actualReps: null },
  { exercise: "Dumbbell Curl", setNo: 2, plannedKg: 12.5, plannedReps: "8–12", actualKg: "", actualReps: "" },
  { exercise: "Dumbbell Curl", setNo: 3, plannedKg: 12.5, plannedReps: "10", actualKg: 15, actualReps: 9 },
  { exercise: "Dumbbell Curl", setNo: 4, plannedKg: 12.5, plannedReps: "10", actualKg: 0, actualReps: 0 },
  { exercise: "Dumbbell Curl", setNo: 5, plannedKg: 0, plannedReps: "12", actualKg: " ", actualReps: " " }
];

test("only a single positive integer target supplies missing actual reps", () => {
  for (const plannedReps of ["8–12", "8-12", "AMRAP", "30 s", "10.5", "10.0", "1e1", "", null, "0", "-5"])
    assert.equal(resolveStrengthPerformance({ plannedReps }).actualReps, null);
  assert.deepEqual(resolveStrengthPerformance({ plannedKg: null, plannedReps: "10" }), { actualKg: null, actualReps: 10 });
});

test("manual imports persist planned performance and preserve explicit actuals on repeated saves", async () => {
  const raw = createD1(), db = scopedDb(raw, 1);
  try {
    for (let i = 0; i < 2; i++) await importStrengthHistory(db, { date, sets });
    const rows = (await db.prepare("SELECT actual_kg, actual_reps FROM strength_sets WHERE user_id=? ORDER BY plan_row").bind(1).all()).results;
    assert.deepEqual(rows, [
      { actual_kg: 12.5, actual_reps: 10 }, { actual_kg: 12.5, actual_reps: null },
      { actual_kg: 15, actual_reps: 9 }, { actual_kg: 0, actual_reps: 0 }, { actual_kg: 0, actual_reps: 12 }
    ]);
  } finally { raw.sqlite.close(); }
});

test("one-time repair is limited to the owner's completed workout and preserves explicit performance", async () => {
  const raw = createD1(), db = scopedDb(raw, 1);
  try {
    await ensureStrengthTable(db);
    raw.sqlite.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT); INSERT INTO users VALUES (1, 'owner@example.com'), (2, 'other@example.com')");
    const insert = raw.sqlite.prepare("INSERT INTO strength_sets(user_id,workout_date,plan_row,type,exercise,planned_kg,planned_reps,actual_kg,actual_reps,completed,source_key) VALUES (?,?,?,?, 'Dumbbell Curl', 12.5,?,?,?,?,?)");
    for (const [i, args] of [
      [1, date, "WORK", "10", null, null, 1],
      [1, date, "WARMUP", "12", null, null, 1],
      [1, date, "WORK", "8–12", null, null, 1],
      [1, date, "WORK", "10", 15, 9, 1],
      [1, date, "WORK", "10", 0, 0, 1],
      [1, date, "WORK", "10", null, null, 0],
      [1, "2026-10-01", "WORK", "10", null, null, 1],
      [2, date, "WORK", "10", null, null, 1],
      [1, date, "WORK", "30 s", null, null, 1]
    ].entries()) {
      const [user, day, type, reps, kg, actualReps, done] = args;
      insert.run(user, day, i + 1, type, reps, kg, actualReps, done, `test:${i}`);
    }
    const sql = fs.readFileSync(new URL("../migrations/0004_backfill_completed_strength_20261002.sql", import.meta.url), "utf8");
    raw.sqlite.exec(sql);
    assert.equal(raw.sqlite.prepare("SELECT changes() AS count").get().count, 4);
    const rows = raw.sqlite.prepare("SELECT actual_kg, actual_reps FROM strength_sets ORDER BY id").all().map(r => ({ ...r }));
    assert.deepEqual(rows, [
      { actual_kg: 12.5, actual_reps: 10 }, { actual_kg: 12.5, actual_reps: 12 }, { actual_kg: 12.5, actual_reps: null },
      { actual_kg: 15, actual_reps: 9 }, { actual_kg: 0, actual_reps: 0 },
      { actual_kg: null, actual_reps: null }, { actual_kg: null, actual_reps: null }, { actual_kg: null, actual_reps: null },
      { actual_kg: 12.5, actual_reps: null }
    ]);
    raw.sqlite.exec(sql);
    assert.equal(raw.sqlite.prepare("SELECT changes() AS count").get().count, 0);
  } finally { raw.sqlite.close(); }
});

test('a saved set taken out of the day leaves the history too', async () => {
  const { getStrengthHistory, removeManualSets } = await import('../src/strength-history.js');
  const db = scopedDb(createD1(), 1);
  const set = (exercise, kg) => ({ type: 'WORK', exercise, actualKg: kg, actualReps: 8, completed: true });
  await importStrengthHistory(db, { date: '2026-10-04', sets: [set('Lat Pulldown', 50), set('Lat Pulldown', 50), set('Seated Cable Row', 40)] });
  await importStrengthHistory(db, { date: '2026-10-03', sets: [set('Lat Pulldown', 47.5)] });
  // The day saved again without the second pulldown set.
  await importStrengthHistory(db, { date: '2026-10-04', sets: [set('Lat Pulldown', 50), set('Seated Cable Row', 40)] });
  assert.equal(await removeManualSets(db, '2026-10-04', 2, 3), 1);
  const rows = await getStrengthHistory(db);
  assert.deepEqual(rows.filter(r => r.workout_date === '2026-10-04').map(r => r.exercise + ':' + r.actual_kg), ['Lat Pulldown:50', 'Seated Cable Row:40']);
  assert.equal(rows.filter(r => r.workout_date === '2026-10-03').length, 1);
  const entry = serverSource();
  assert.match(entry, /const before = storedPlan\.stored \? completedSets\(storedPlan\.values\.slice\(7\)\)\.length : 0;\s*if\(before>sets\.length\) await removeManualSets\(env\.DB,date,sets\.length,before\);/);
});

test("saving the day after every set writes only the sets that are new or changed, in one trip", async () => {
  const raw = createD1(), db = scopedDb(raw, 1), date = "2026-11-02";
  let batches = 0, writes = 0;
  const counted = { ...db, userId: db.userId, prepare: sql => db.prepare(sql), batch: statements => { batches++; writes += statements.length; return db.batch(statements); } };
  const set = (exercise, kg, reps) => ({ exercise, type: "WORK", setNo: 1, plannedKg: kg, plannedReps: "8", actualKg: kg, actualReps: reps, completed: true });
  const first = await importStrengthHistory(counted, { date, sets: [set("Bench press", 60, 8)] });
  assert.equal(first.setsWritten, 1);
  const day = [set("Bench press", 60, 8), set("Bench press", 62.5, 8), set("Squat", 80, 6)];
  const second = await importStrengthHistory(counted, { date, sets: day });
  assert.deepEqual([second.setsImported, second.setsWritten, batches, writes], [3, 2, 2, 3]);
  // The same day again: nothing to write.
  assert.equal((await importStrengthHistory(counted, { date, sets: day })).setsWritten, 0);
  assert.equal(batches, 2);
  // A corrected weight is written; the stored rows match what was sent.
  day[2] = set("Squat", 82.5, 6);
  assert.equal((await importStrengthHistory(counted, { date, sets: day })).setsWritten, 1);
  const rows = raw.sqlite.prepare("SELECT source_key, exercise, actual_kg, actual_reps, completed FROM strength_sets ORDER BY source_key").all().map(r => ({ ...r }));
  assert.deepEqual(rows.map(r => [r.source_key, r.actual_kg, r.completed]), [[`manual:${date}:1`, 60, 1], [`manual:${date}:2`, 62.5, 1], [`manual:${date}:3`, 82.5, 1]]);
});
