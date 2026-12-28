import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { createReflection, listReflections, sessionNote } from "../src/coach-reflection.js";
import { ownFitness } from "../src/own-fitness.js";

const DATE = "2026-10-20";
function setup() {
  const raw = createD1();
  raw.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  return { DB: scopedDb(raw, 1), USER_ID: 1, CONNECTED_PROVIDERS: [], raw };
}
const load = async () => ({ activities: [], wellness: [], sleep: [], recentFeedback: [], food: [] });

test("two sessions of one day keep their own notes", async () => {
  const env = setup();
  await createReflection(env, { date: DATE, workoutId: sessionNote("strava-1"), rpe: 8, notes: "ride" }, load);
  await createReflection(env, { date: DATE, workoutId: sessionNote("gym:" + DATE), notes: "gym" }, load);
  const notes = await listReflections(env.DB, { date: DATE });
  assert.deepEqual(notes.map(r => [r.workoutId, r.rpe, r.notes]), [["session:gym:" + DATE, null, "gym"], ["session:strava-1", 8, "ride"]]);
});

test("without a usable session the note belongs to the day, as from an older app", () => {
  for (const value of [undefined, null, "", "  ", 5, {}, "x".repeat(201)]) assert.equal(sessionNote(value), null);
});

test("the gym's load takes the effort of a note kept for its session", async () => {
  const loads = [];
  for (const workoutId of [null, sessionNote("gym:" + DATE)]) for (const rpe of [2, 10]) {
    const env = setup();
    env.raw.sqlite.prepare("INSERT INTO strength_sets (user_id, workout_date, type, plan_row, source_key, exercise, set_no, actual_kg, actual_reps) VALUES (1, ?, 'WORK', 9, 'k', 'Squat', 1, 100, 5)").run(DATE);
    await createReflection(env, { date: DATE, workoutId, rpe }, load);
    loads.push((await ownFitness(env, DATE, DATE)).at(-1).load);
  }
  assert.ok(loads[1] > loads[0], String(loads));
  assert.deepEqual(loads.slice(2), loads.slice(0, 2));
});

test("the route keeps the session the app sends", () => {
  const entry = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(entry, /createReflection\(ruleEnv,\{date,workoutId:sessionNote\(body\.sessionId\),rpe,notes\}/);
});
