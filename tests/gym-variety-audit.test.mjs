// Audit pestrosti a progrese tréninků 2026-11-30 (body 1–8).
import test from "node:test";
import assert from "node:assert/strict";

import { progressionDecision } from "../src/strength-intelligence.js";

const set = (date, kg, reps, rpe, extra = {}) => ({ workout_date: date, actual_kg: kg, actual_reps: reps, rpe, ...extra });

test("1: a hold keeps the very weight logged on a pound machine", () => {
  // 85 lb = 38.56 kg: rounded to 2.5 kg it was 37.5 kg = 82.7 lb.
  const rows = [1, 2, 3].map(i => set("2026-11-28", 38.56, 12, 8, { set_no: i }));
  const out = progressionDecision(rows, "Rear delt pec deck", "12–15", 1, "2026-11-30");
  assert.equal(out.decision, "hold");
  assert.equal(out.kg, 38.56);
});

test("2: on a 5 kg stack one set at RPE 9 holds the load", () => {
  const rows = [
    ...[1, 2, 3].map(i => set("2026-11-20", 55, 12, i === 3 ? 9 : 7.5, { set_no: i, planned_kg: 55 })),
    ...[1, 2, 3].map(i => set("2026-11-14", 55, 10, 8, { set_no: i, planned_kg: 52.5 })),
    ...[1, 2, 3].map(i => set("2026-11-08", 50, 12, 8, { set_no: i, planned_kg: 50 }))
  ];
  const out = progressionDecision(rows, "Lat pulldown", "8–12", 1, "2026-11-22");
  assert.equal(out.step, 5);
  assert.equal(out.decision, "hold");
  assert.equal(out.kg, 55);
  // Every set at RPE 8 or easier still steps up.
  const easy = rows.map(r => r.workout_date === "2026-11-20" ? { ...r, rpe: 8 } : r);
  assert.equal(progressionDecision(easy, "Lat pulldown", "8–12", 1, "2026-11-22").kg, 60);
  // A set the plan sent to failure does not hold it.
  const failure = easy.map(r => r.workout_date === "2026-11-20" && r.set_no === 3 ? { ...r, rpe: 10, toFailure: true } : r);
  assert.equal(progressionDecision(failure, "Lat pulldown", "8–12", 1, "2026-11-22").kg, 60);
  // A 2.5 kg dumbbell keeps the two-set brake: one RPE 9 set still steps up.
  const db = [1, 2, 3].map(i => set("2026-11-20", 20, 12, i === 3 ? 9 : 7.5, { set_no: i }));
  assert.equal(progressionDecision(db, "One-arm DB row", "8–12", 1, "2026-11-22").decision, "increase");
});

test("3: a swap writes the new exercise's note, a deload instruction carries over", async () => {
  const { planValues } = await import("../src/gym-plan-store.js");
  const { prepareGymSwap } = await import("../src/coach-gym-adjustment.js");
  const { EXERCISES } = await import("../src/strength-generator.js");
  const row = (n, note) => ["WORK", "DB curl", String(n), "10", "8–15", "", "", "", "FALSE", note, "", "FALSE", ""];
  const gym = { values: planValues({ date: "2026-11-30", rows: [row(1, "Biceps; kg = 1 jednoručka; = minule 12 op. @ 10 kg; odlehčený týden: stejná váha, 3 opakování v rezervě"), row(2, "Biceps; kg = 1 jednoručka")] }), history: [] };
  const action = prepareGymSwap(gym, "DB curl", "Cable curl", "Kladka");
  const notes = action.replacementRows.filter(r => r[0] === "WORK").map(r => r[9]);
  assert.ok(notes.every(n => n.startsWith(EXERCISES["Cable curl"].note)), notes.join(" | "));
  assert.ok(notes.every(n => !/jednoručka/.test(n)));
  assert.match(notes[0], /; odlehčený týden: stejná váha, 3 opakování v rezervě$/);
});

// Leg days of a five-day split over some weeks, each built on the ones before.
async function legDays(weeks = 4) {
  const { generateStrengthPlan } = await import("../src/strength-generator.js");
  const start = "2026-10-05", hist = [], out = [];
  const at = n => new Date(Date.parse(start + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
  const all = [];
  for (let n = 0; n < weeks * 7; n++) {
    const d = at(n), dow = new Date(d + "T12:00:00Z").getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const plan = generateStrengthPlan({ date: d, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: hist.filter(r => r.workout_date < d), plannedSessions: [] }, athleteState: { status: "active", memories: [] }, trainingSetup: { experience: "regular" }, recovery: {}, checkin: null }, { durationMinutes: 75, weeklyGymDays: 5 });
    const names = [...new Set(plan.rows.filter(r => r[0] === "WORK").map(r => r[1]))];
    all.push({ date: d, split: plan.planName, names, rows: plan.rows });
    if (/^(Nohy|Legs)/.test(plan.planName)) out.push(names);
    for (const r of plan.rows.filter(r => r[0] === "WORK")) hist.push({ workout_date: d, exercise: r[1], actual_kg: Number(String(r[3]).replace(",", ".")) || 0, actual_reps: parseInt(r[4], 10) || 8, set_no: Number(r[2]), rpe: 8, type: "WORK" });
  }
  return { legs: out, all };
}

test("5: adduction and abduction take turns with the calves on leg days", async () => {
  const { legs } = await legDays(4);
  const hips = legs.filter(names => names.some(n => n === "Adduction machine" || n === "Abduction machine"));
  assert.ok(hips.length >= 2 && hips.length < legs.length, hips.length + " of " + legs.length);
  for (const names of legs) assert.ok(!(names.includes("Adduction machine") && names.includes("Abduction machine")), names.join(", "));
});

test("6: an open-water swim is offered only outdoors", async () => {
  const { searchWorkoutLibrary } = await import("../src/workout-library.js");
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const raw = createD1();
  raw.sqlite.exec("CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY,user_id INTEGER,source_family TEXT,data_type TEXT,external_id TEXT,sample_time TEXT,start_time TEXT,end_time TEXT,payload_json TEXT,updated_at TEXT,UNIQUE(user_id,source_family,data_type,external_id))");
  const db = scopedDb(raw, 1), families = async environment => (await searchWorkoutLibrary(db, { sport: "swim", system: "endurance", environment, limit: 100 }, { readiness: "green" })).workouts.map(w => w.family);
  const pool = await families("indoor");
  assert.ok(pool.length && !pool.includes("swim-open-water"));
  assert.ok(pool.includes("swim-sighting"), "sighting stays in the pool");
  assert.ok((await families("outdoor")).includes("swim-open-water"));
});

test("7: swim drills change from workout to workout, the same in both languages", async () => {
  const { SWIMMING_WORKOUTS, SWIMMING_WORKOUTS_EN } = await import("../src/swimming-workouts.js");
  const drillsOf = w => JSON.parse(w.structure_json).flatMap(s => s.steps || [s]).filter(s => s.drill).map(s => s.note);
  const pairs = new Set(SWIMMING_WORKOUTS.filter(w => /css|endurance|speed/.test(w.family)).map(w => drillsOf(w).join("|")));
  assert.ok(pairs.size >= 3, [...pairs].join("\n"));
  for (const [i, w] of SWIMMING_WORKOUTS.entries()) assert.equal(drillsOf(w).length, drillsOf(SWIMMING_WORKOUTS_EN[i]).length, w.id);
});

test("8: a grip starts from the main grip's weight, a wide grip at 90 %, then keeps its own history", async () => {
  const { estimateStartingLoad, historyFamily } = await import("../src/strength-intelligence.js");
  const main = [1, 2, 3].map(i => set("2026-11-20", 60, 10, 8, { exercise: "Lat pulldown", set_no: i, type: "WORK", completed: 1 }));
  const wide = estimateStartingLoad({ exercise: "Wide-Grip Lat Pulldown", history: main, targetReps: "8–12", fallbackKg: 32, today: "2026-11-27" });
  assert.equal(wide.kg, 55);
  assert.equal(wide.referenceExercise, "Lat pulldown");
  assert.equal(estimateStartingLoad({ exercise: "Neutral-Grip Lat Pulldown", history: main, targetReps: "8–12", fallbackKg: 36, today: "2026-11-27" }).kg, 60);
  // Its own sets decide from then on, and they never move the main grip's plan.
  const own = [1, 2, 3].map(i => set("2026-11-27", 50, 12, 7, { exercise: "Wide-Grip Lat Pulldown", set_no: i, type: "WORK", completed: 1 }));
  assert.equal(estimateStartingLoad({ exercise: "Wide-Grip Lat Pulldown", history: [...main, ...own], targetReps: "8–12", today: "2026-12-04" }).source, "own-history");
  assert.deepEqual(historyFamily("Lat pulldown"), ["Lat pulldown"]);
  assert.deepEqual(historyFamily("Wide-grip low row"), ["Wide-grip low row"]);
});

test("8: grips take turns in the plan, never two of one machine in a session, each with warm-up sets", async () => {
  const { all } = await legDays(13);
  const pulls = all.filter(s => /^Pull/.test(s.split));
  const family = ["Lat pulldown", "Close-grip lat pulldown", "Neutral-Grip Lat Pulldown", "Wide-Grip Lat Pulldown"];
  const seen = new Set();
  for (const s of pulls) {
    const grips = s.names.filter(n => family.includes(n));
    assert.ok(grips.length <= 1, s.date + ": " + s.names.join(", "));
    for (const g of grips) { seen.add(g); assert.ok(s.rows.some(r => r[0] === "WARMUP" && r[1] === g), s.date + " " + g + " warm-up"); }
  }
  assert.ok(seen.size >= 3, [...seen].join(", "));
});

test("8: two grips of one machine never meet, even when two slots pull vertically", async () => {
  const { generateStrengthPlan } = await import("../src/strength-generator.js");
  const family = ["Lat pulldown", "Close-grip lat pulldown", "Neutral-Grip Lat Pulldown", "Wide-Grip Lat Pulldown"];
  for (const date of ["2026-10-06", "2026-10-27", "2026-11-17", "2026-12-08"]) {
    const plan = generateStrengthPlan({ date, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: [], plannedSessions: [] } }, { focusMuscles: ["lats"], durationMinutes: 60 });
    const names = [...new Set(plan.rows.filter(r => r[0] === "WORK").map(r => r[1]))];
    assert.ok(names.filter(n => family.includes(n)).length <= 1, date + ": " + names.join(", "));
  }
});
