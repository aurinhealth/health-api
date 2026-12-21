// Audit pestrosti a progrese tréninků 2026-11-30 (body 1–8).
import test from "node:test";
import assert from "node:assert/strict";

import { progressionDecision } from "../src/strength-intelligence.js";

const set = (date, kg, reps, rpe, extra = {}) => ({ workout_date: date, actual_kg: kg, actual_reps: reps, rpe, ...extra });

test("1: a hold keeps the very weight logged on a pound machine", () => {
  // 85 lb = 38.56 kg: rounded to 2.5 kg it was 37.5 kg = 82.7 lb.
  const rows = [1, 2, 3].map(i => set("2026-11-28", 38.56, 12, 8, { set_no: i }));
  const out = progressionDecision(rows, "Reverse Pec Deck", "12–15", 1, "2026-11-30");
  assert.equal(out.decision, "hold");
  assert.equal(out.kg, 38.56);
});

test("2: on a 5 kg stack one set at RPE 9 holds the load", () => {
  const rows = [
    ...[1, 2, 3].map(i => set("2026-11-20", 55, 12, i === 3 ? 9 : 7.5, { set_no: i, planned_kg: 55 })),
    ...[1, 2, 3].map(i => set("2026-11-14", 55, 10, 8, { set_no: i, planned_kg: 52.5 })),
    ...[1, 2, 3].map(i => set("2026-11-08", 50, 12, 8, { set_no: i, planned_kg: 50 }))
  ];
  const out = progressionDecision(rows, "Lat Pulldown", "8–12", 1, "2026-11-22");
  assert.equal(out.step, 5);
  assert.equal(out.decision, "hold");
  assert.equal(out.kg, 55);
  // Every set at RPE 8 or easier still steps up.
  const easy = rows.map(r => r.workout_date === "2026-11-20" ? { ...r, rpe: 8 } : r);
  assert.equal(progressionDecision(easy, "Lat Pulldown", "8–12", 1, "2026-11-22").kg, 60);
  // A set the plan sent to failure does not hold it.
  const failure = easy.map(r => r.workout_date === "2026-11-20" && r.set_no === 3 ? { ...r, rpe: 10, toFailure: true } : r);
  assert.equal(progressionDecision(failure, "Lat Pulldown", "8–12", 1, "2026-11-22").kg, 60);
  // A 2.5 kg dumbbell keeps the two-set brake: one RPE 9 set still steps up.
  const db = [1, 2, 3].map(i => set("2026-11-20", 20, 12, i === 3 ? 9 : 7.5, { set_no: i }));
  assert.equal(progressionDecision(db, "Single-Arm Dumbbell Row", "8–12", 1, "2026-11-22").decision, "increase");
});

test("3: a swap writes the new exercise's note, a deload instruction carries over", async () => {
  const { planValues } = await import("../src/gym-plan-store.js");
  const { prepareGymSwap } = await import("../src/coach-gym-adjustment.js");
  const { EXERCISES } = await import("../src/strength-generator.js");
  const row = (n, note) => ["WORK", "Dumbbell Curl", String(n), "10", "8–15", "", "", "", "FALSE", note, "", "FALSE", ""];
  const gym = { values: planValues({ date: "2026-11-30", rows: [row(1, "Biceps; kg = 1 jednoručka; = minule 12 op. @ 10 kg; odlehčený týden: stejná váha, 3 opakování v rezervě"), row(2, "Biceps; kg = 1 jednoručka")] }), history: [] };
  const action = prepareGymSwap(gym, "Dumbbell Curl", "Cable Curl", "Kladka");
  const notes = action.replacementRows.filter(r => r[0] === "WORK").map(r => r[9]);
  assert.ok(notes.every(n => n.startsWith(EXERCISES["Cable Curl"].note)), notes.join(" | "));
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
  const hips = legs.filter(names => names.some(n => n === "Hip Adduction Machine" || n === "Hip Abduction Machine"));
  assert.ok(hips.length >= 2 && hips.length < legs.length, hips.length + " of " + legs.length);
  for (const names of legs) assert.ok(!(names.includes("Hip Adduction Machine") && names.includes("Hip Abduction Machine")), names.join(", "));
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
  const main = [1, 2, 3].map(i => set("2026-11-20", 60, 10, 8, { exercise: "Lat Pulldown", set_no: i, type: "WORK", completed: 1 }));
  const wide = estimateStartingLoad({ exercise: "Wide-Grip Lat Pulldown", history: main, targetReps: "8–12", fallbackKg: 32, today: "2026-11-27" });
  assert.equal(wide.kg, 55);
  assert.equal(wide.referenceExercise, "Lat Pulldown");
  assert.equal(estimateStartingLoad({ exercise: "Neutral-Grip Lat Pulldown", history: main, targetReps: "8–12", fallbackKg: 36, today: "2026-11-27" }).kg, 60);
  // Its own sets decide from then on, and they never move the main grip's plan.
  const own = [1, 2, 3].map(i => set("2026-11-27", 50, 12, 7, { exercise: "Wide-Grip Lat Pulldown", set_no: i, type: "WORK", completed: 1 }));
  assert.equal(estimateStartingLoad({ exercise: "Wide-Grip Lat Pulldown", history: [...main, ...own], targetReps: "8–12", today: "2026-12-04" }).source, "own-history");
  assert.deepEqual(historyFamily("Lat Pulldown"), ["Lat Pulldown"]);
  assert.deepEqual(historyFamily("Wide-Grip Seated Cable Row"), ["Wide-Grip Seated Cable Row"]);
});

test("8: grips take turns in the plan, never two of one machine in a session, each with warm-up sets", async () => {
  const { all } = await legDays(13);
  const pulls = all.filter(s => /^Pull/.test(s.split));
  const family = ["Lat Pulldown", "Close-Grip Lat Pulldown", "Neutral-Grip Lat Pulldown", "Wide-Grip Lat Pulldown"];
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
  const family = ["Lat Pulldown", "Close-Grip Lat Pulldown", "Neutral-Grip Lat Pulldown", "Wide-Grip Lat Pulldown"];
  for (const date of ["2026-10-06", "2026-10-27", "2026-11-17", "2026-12-08"]) {
    const plan = generateStrengthPlan({ date, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: [], plannedSessions: [] } }, { focusMuscles: ["lats"], durationMinutes: 60 });
    const names = [...new Set(plan.rows.filter(r => r[0] === "WORK").map(r => r[1]))];
    assert.ok(names.filter(n => family.includes(n)).length <= 1, date + ": " + names.join(", "));
  }
});

test("15: a heavier set that missed the range or sets done lighter than planned give no step up", () => {
  const a = [set("2026-11-14", 60, 6, 9, { set_no: 1 }), set("2026-11-14", 50, 12, 8, { set_no: 2 }), set("2026-11-14", 50, 12, 8, { set_no: 3 })];
  assert.equal(progressionDecision(a, "Lat Pulldown", "8–12", 1, "2026-11-20").decision, "hold");
  const b = [set("2026-11-14", 60, 12, 9, { set_no: 1, planned_kg: 60 }), set("2026-11-14", 50, 8, 9, { set_no: 2, planned_kg: 60 }), set("2026-11-14", 50, 8, 9, { set_no: 3, planned_kg: 60 })];
  assert.notEqual(progressionDecision(b, "Lat Pulldown", "8–12", 1, "2026-11-20").decision, "increase");
  // A planned top set with lighter back-off sets still steps up.
  const c = [set("2026-11-14", 60, 12, 8, { set_no: 1, planned_kg: 60 }), set("2026-11-14", 50, 12, 8, { set_no: 2, planned_kg: 50 })];
  assert.equal(progressionDecision(c, "Lat Pulldown", "8–12", 1, "2026-11-20").decision, "increase");
});

test("17: an accessory under its range at RPE 10 goes down", () => {
  const rows = [1, 2, 3].map(i => set("2026-11-14", 10, 11, 10, { set_no: i }));
  assert.equal(progressionDecision(rows, "Dumbbell Lateral Raise", "12–15", 1, "2026-11-20").decision, "decrease");
  assert.equal(progressionDecision(rows.map(r => ({ ...r, actual_reps: 12 })), "Dumbbell Lateral Raise", "12–15", 1, "2026-11-20").decision, "hold");
});

test("18: on an assisted machine the working load is the least help", () => {
  const rows = [set("2026-11-14", 30, 10, 8, { set_no: 1 }), set("2026-11-14", 20, 10, 8, { set_no: 2 })];
  assert.equal(progressionDecision(rows, "Assisted Pull-Up", "6–10", 1, "2026-11-20").topKg, 20);
});

test("21: a one-sided exercise counts its sets once, not left and right", () => {
  const rows = [1, 2, 3].flatMap(i => ["L", "P"].map(side => set("2026-11-14", 20, 10, 8, { set_no: i, side })));
  assert.equal(progressionDecision(rows, "Single-Arm Dumbbell Row", "8–12", 1, "2026-11-20").sets, 3);
});

test("16: a stalled variant frees its main exercise, judged on the goal's reps", async () => {
  const { stalledExercises, EXERCISES } = await import("../src/strength-generator.js");
  const variant = Object.keys(EXERCISES).find(n => EXERCISES[n].variantOf && !EXERCISES[n].grip && EXERCISES[EXERCISES[n].variantOf].warmup);
  const rows = ["2026-11-02", "2026-11-09", "2026-11-16"].flatMap(d => [1, 2, 3].map(i => ({ workout_date: d, exercise: variant, type: "WORK", set_no: i, actual_kg: 40, actual_reps: 8, rpe: 8 })));
  const stalled = stalledExercises(rows, "2026-11-20", () => "8–12");
  assert.ok(stalled.has(variant) && stalled.has(EXERCISES[variant].variantOf), variant);
});

test("a deload week goes about 10 % under last session's top, one rep fewer after RPE 9", async () => {
  const { generateStrengthPlan, EXERCISES } = await import("../src/strength-generator.js");
  const others = Object.keys(EXERCISES).filter(n => EXERCISES[n].muscle === EXERCISES["Lat Pulldown"].muscle && n !== "Lat Pulldown");
  const session = date => [1, 2, 3].map(n => ({ workout_date: date, exercise: "Lat Pulldown", type: "WORK", completed: 1, set_no: n, planned_kg: 60, actual_kg: 60, actual_reps: 8, rpe: n === 3 ? 9 : 7.5 }));
  const context = { date: "2026-10-05", cycling: { recentRideHours: 0, recentRideTss: 0, recentActivities: [], plannedWorkouts: [], nextRide: null }, recovery: {}, strength: { recentCompletedSets: [...session("2026-10-01"), ...session("2026-09-28")] }, recoveryWeek: { recovery: true, reason: "three_weeks", known: true } };
  const plan = generateStrengthPlan(context, { focusMuscles: ["lats"], durationMinutes: 45, excludeExercises: others });
  const work = plan.rows.filter(r => r[0] === "WORK" && r[1] === "Lat Pulldown");
  assert.ok(work.length > 0);
  // A best of 60 kg × 8 at RPE 9 is never easy: the deload is 55 kg, one rep
  // fewer but not under the range (8–12 here: 8), and the note says it is lighter.
  for (const r of work) { assert.equal(r[3], "55"); assert.equal(r[4], "8"); assert.match(r[9], /↓ minule 3× 8 op\. @ 60 kg, RPE 9 → -5 kg/); assert.doesNotMatch(r[9], /= minule|o opakování víc/); assert.equal(r[14], "E"); assert.match(r[9], /odlehčený týden: lehčí váha/); }
});

test("a deload starts from the last session, not an older heavier one", async () => {
  const { generateStrengthPlan, EXERCISES } = await import("../src/strength-generator.js");
  const others = Object.keys(EXERCISES).filter(n => EXERCISES[n].muscle === EXERCISES["Seated Cable Row"].muscle && n !== "Seated Cable Row");
  const s = (date, n, planned, kg, rpe) => ({ workout_date: date, exercise: "Seated Cable Row", type: "WORK", completed: 1, set_no: n, planned_kg: planned, actual_kg: kg, actual_reps: 8, rpe });
  // Petr's Seated Cable Row: 4 × 55 kg, then 3 × 50 kg with 60 planned.
  const history = [...[1, 2, 3, 4].map(n => s("2026-09-28", n, 52.5, 55, n === 4 ? 9 : 7.5)), ...[1, 2, 3].map(n => s("2026-10-01", n, 60, 50, n === 3 ? 9 : 7.5))];
  const context = { date: "2026-10-05", cycling: { recentRideHours: 0, recentRideTss: 0, recentActivities: [], plannedWorkouts: [], nextRide: null }, recovery: {}, strength: { recentCompletedSets: history }, recoveryWeek: { recovery: true, reason: "three_weeks", known: true } };
  const plan = generateStrengthPlan(context, { focusMuscles: ["upper_back"], durationMinutes: 45, excludeExercises: others });
  const work = plan.rows.filter(r => r[0] === "WORK" && r[1] === "Seated Cable Row");
  assert.ok(work.length > 0);
  for (const r of work) { assert.equal(r[3], "45"); assert.equal(r[4], "7"); assert.equal(r[14], "E"); }
});

test("a deload with own dumbbells takes a lighter one, or says nothing of a lighter weight", async () => {
  const { generateStrengthPlan, EXERCISES } = await import("../src/strength-generator.js");
  const others = Object.keys(EXERCISES).filter(n => EXERCISES[n].muscle === EXERCISES["Dumbbell Curl"].muscle && n !== "Dumbbell Curl");
  const s = (date, n) => ({ workout_date: date, exercise: "Dumbbell Curl", type: "WORK", completed: 1, set_no: n, planned_kg: 10, actual_kg: 10, actual_reps: 10, rpe: 8 });
  const plan = weights => generateStrengthPlan({ date: "2026-10-05", cycling: { recentRideHours: 0, recentRideTss: 0, recentActivities: [], plannedWorkouts: [], nextRide: null }, recovery: {}, trainingSetup: { dumbbellWeights: weights }, strength: { recentCompletedSets: [1, 2, 3].flatMap(n => [s("2026-10-01", n), s("2026-09-28", n)]) }, recoveryWeek: { recovery: true, reason: "three_weeks", known: true } }, { focusMuscles: ["biceps"], durationMinutes: 45, excludeExercises: others }).rows.filter(r => r[0] === "WORK" && r[1] === "Dumbbell Curl");
  const some = plan([6, 8, 10, 12]);
  assert.ok(some.length > 0);
  for (const r of some) { assert.equal(r[3], "8"); assert.match(r[9], /lehčí váha/); }
  // Only 10 and 12 kg at home: 10 kg stays, the note doesn't promise a lighter weight.
  // At the same weight the reps make the reserve: 10 at RPE 8 → 9.
  for (const r of plan([10, 12])) { assert.equal(r[3], "10"); assert.equal(r[4], "9"); assert.doesNotMatch(r[9], /lehčí váha/); assert.match(r[9], /odlehčený týden: 3 opakování v rezervě/); }
});

test("the week after a deload goes on from the work before it", () => {
  const before = [1, 2, 3].map(i => set("2026-11-20", 60, 8, 8, { set_no: i, planned_kg: 60 }));
  const deload = [1, 2].map(i => set("2026-11-27", 55, 7, 6.5, { set_no: i, planned_kg: 55, note: "Lats; ↓ last time 3× 8 reps @ 60 kg → -5 kg; deload week: lighter weight, 3 reps in reserve" }));
  const out = progressionDecision([...before, ...deload], "Lat Pulldown", "5–8", 1, "2026-12-04");
  assert.equal(out.topKg, 60);
  assert.equal(out.date, "2026-11-20");
});

test("a variant left behind for its main lift no longer stalls the family", async () => {
  const { stalledExercises } = await import("../src/strength-generator.js");
  const session = (date, exercise, kg) => [1, 2, 3].map(n => ({ workout_date: date, exercise, type: "WORK", completed: 1, actual_kg: kg, actual_reps: 8, rpe: 8, set_no: n }));
  const stuck = ["2026-11-02", "2026-11-06", "2026-11-10"].flatMap(d => session(d, "Close-Grip Lat Pulldown", 60));
  assert.ok(stalledExercises(stuck, "2026-11-13").has("Lat Pulldown"));
  // Then the main lift moved on: the old grip's stall is history.
  const later = [...stuck, ...session("2026-11-17", "Lat Pulldown", 62.5)];
  assert.equal(stalledExercises(later, "2026-11-20").size, 0);
});

test("a deload week counts as training for the break, not as a gap", () => {
  const before = [1, 2, 3].map(i => set("2026-11-13", 60, 12, 8, { set_no: i }));
  const deload = [1, 2, 3].map(i => set("2026-11-20", 55, 12, 6, { set_no: i, note: "odlehčený týden: lehčí váha, 3 opakování v rezervě" }));
  const out = progressionDecision([...before, ...deload], "Lat Pulldown", "8–12", 1, "2026-11-27");
  assert.equal(out.decision, "increase");
  assert.equal(out.kg, 62.5);
});

test("gripForSession rotates grips after 2 consecutive sessions and generateStrengthPlan exposes grip siblings in swaps", async () => {
  const { gripForSession, generateStrengthPlan, EXERCISES } = await import("../src/strength-generator.js");
  const s = (date, exercise) => [1, 2, 3].map(set_no => ({ workout_date: date, exercise, type: "WORK", completed: 1, actual_kg: 60, actual_reps: 10, rpe: 8, set_no }));

  // 1 session on Lat Pulldown -> stays on Lat Pulldown
  const h1 = s("2026-11-01", "Lat Pulldown");
  assert.equal(gripForSession("Lat Pulldown", "2026-11-08", h1), "Lat Pulldown");

  // 2 consecutive sessions on Lat Pulldown -> rotates to Close-Grip Lat Pulldown
  const h2 = [...h1, ...s("2026-11-08", "Lat Pulldown")];
  const next1 = gripForSession("Lat Pulldown", "2026-11-15", h2);
  assert.equal(next1, "Close-Grip Lat Pulldown");

  // 1 session on Close-grip -> stays; 2 consecutive -> rotates again to Neutral-Grip Lat Pulldown
  const h3 = [...h2, ...s("2026-11-15", "Close-Grip Lat Pulldown")];
  assert.equal(gripForSession("Lat Pulldown", "2026-11-22", h3), "Close-Grip Lat Pulldown");
  const h4 = [...h3, ...s("2026-11-22", "Close-Grip Lat Pulldown")];
  assert.equal(gripForSession("Lat Pulldown", "2026-11-29", h4), "Neutral-Grip Lat Pulldown");

  // Upper session picks up Neutral-Grip Lat Pulldown after 2x Close-grip and exposes grip siblings in swaps.back
  const plan = generateStrengthPlan({
    date: "2026-11-29",
    cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 },
    strength: { recentCompletedSets: h4, plannedSessions: [] }
  }, { focus: "upper", durationMinutes: 60 });
  const picked = [...new Set(plan.rows.filter(r => r[0] === "WORK").map(r => r[1]))];
  assert.ok(picked.includes("Neutral-Grip Lat Pulldown"), picked.join(", "));
  const backSwaps = plan.swaps.back || [];
  assert.ok(backSwaps.includes("Lat Pulldown") && backSwaps.includes("Wide-Grip Lat Pulldown"), backSwaps.join(", "));
  assert.ok(!EXERCISES[backSwaps[0]]?.grip, "regular non-grip swap stays first");
});

test("multi-week 5-day split rotates Push and Pull accessories instead of repeating identically", async () => {
  const { all } = await legDays(4);
  const { EXERCISES } = await import("../src/strength-generator.js");
  const pullBiceps = all.filter(s => /^Pull/.test(s.split)).flatMap(s => s.names.filter(n => EXERCISES[n]?.muscle === "biceps"));
  const pushTriceps = all.filter(s => /^Push/.test(s.split)).flatMap(s => s.names.filter(n => EXERCISES[n]?.muscle === "triceps"));
  assert.ok(new Set(pullBiceps).size >= 2, "biceps accessories varied: " + pullBiceps.join(", "));
  assert.ok(new Set(pushTriceps).size >= 2, "triceps accessories varied: " + pushTriceps.join(", "));
});

test("gymComposeFaults permits same-machine main-lift grip swaps and rejects two grips of the same machine", async () => {
  const { gymComposeFaults, sessionOf } = await import("../src/gym-compose.js");
  const { EXERCISES } = await import("../src/strength-generator.js");
  const plan = {
    rows: [
      ["WORK", "Lat Pulldown", "1"], ["WORK", "Lat Pulldown", "2"], ["WORK", "Lat Pulldown", "3"],
      ["WORK", "Seated Cable Row", "1"], ["WORK", "Seated Cable Row", "2"], ["WORK", "Seated Cable Row", "3"],
      ["WORK", "Cable Curl", "1"], ["WORK", "Cable Curl", "2"], ["WORK", "Cable Curl", "3"]
    ],
    swaps: {
      back: ["Wide-Grip Lat Pulldown", "Neutral-Grip Lat Pulldown"],
      biceps: ["Dumbbell Curl"]
    }
  };
  const rules = sessionOf(plan);
  // Swap main lift Lat Pulldown -> Wide-Grip Lat Pulldown (same machine, fatigue 0.85 <= 1.0)
  const swappedGrip = rules.map(e => e.name === "Lat Pulldown" ? { name: "Wide-Grip Lat Pulldown", sets: e.sets } : e);
  assert.deepEqual(gymComposeFaults({ session: { exercises: swappedGrip }, plan, history: [{ exercise: "Wide-Grip Lat Pulldown" }] }), []);

  // Pairing two grips of Lat Pulldown (Lat Pulldown + Wide-Grip Lat Pulldown) is rejected as duplicate
  const twoGrips = rules.map(e => e.name === "Seated Cable Row" ? { name: "Wide-Grip Lat Pulldown", sets: e.sets } : e);
  assert.ok(gymComposeFaults({ session: { exercises: twoGrips }, plan, history: [{ exercise: "Wide-Grip Lat Pulldown" }] }).includes("duplicate"));

  // Dropping the main lift without another grip of its machine is still rejected as main
  const droppedMain = rules.map(e => e.name === "Lat Pulldown" ? { name: "Dumbbell Curl", sets: e.sets } : e);
  assert.ok(EXERCISES["Lat Pulldown"].warmup);
  assert.ok(gymComposeFaults({ session: { exercises: droppedMain }, plan, history: [{ exercise: "Dumbbell Curl" }] }).includes("main"));
});
