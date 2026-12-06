// Cable ratio (Petr 2026-11-29: cable crunch 65 kg on a double pulley, 2:1;
// in another gym on a single pulley 35 kg felt harder than 65). Weights are
// compared as the real resistance, kg ÷ ratio.
import test from "node:test";
import assert from "node:assert/strict";
import { cableUnits, groupStrengthSessions, importStrengthHistory, getStrengthHistory, parseStrengthPlan } from "../src/strength-history.js";
import { normalizePlaces } from "../src/onboarding.js";
import { planValues } from "../src/gym-plan-store.js";
import { createD1 } from "./helpers/d1.mjs";

const set = (date, kg, ratio, extra = {}) => ({ exercise: "Cable crunch", workout_date: date, actual_kg: kg, planned_kg: kg, actual_reps: 12, planned_reps: "10–12", rpe: 7.5, type: "WORK", completed: 1, set_no: 1, ...(ratio ? { cable_ratio: ratio } : {}), ...extra });

test("sets on another ratio are in the numbers of the newest known one", () => {
  const rows = cableUnits([set("2026-11-20", 65, 2), set("2026-11-29", 35, 1)]);
  assert.equal(rows[0].actual_kg, 32.5, "65 kg on 2:1 is 32,5 kg on 1:1");
  assert.equal(rows[0].planned_kg, 32.5);
  assert.equal(rows[1].actual_kg, 35);
  assert.ok(rows.every(r => r.cable_units === 1));
  assert.deepEqual(cableUnits(rows), rows, "a second pass changes nothing");
});

test("sets with no known ratio count as the nearest older known one, else the oldest", () => {
  const rows = cableUnits([set("2026-11-01", 65), set("2026-11-20", 65, 2), set("2026-11-29", 35, 1)]);
  assert.equal(rows[0].actual_kg, 32.5, "the old unlabelled history was on the 2:1 cable of the first labelled session");
  const later = cableUnits([set("2026-11-20", 65, 2), set("2026-11-25", 70), set("2026-11-29", 35, 1)]);
  assert.equal(later[1].actual_kg, 35, "a Not sure session after a 2:1 one counts as 2:1");
});

test("exercises with no known ratio and other exercises stay as they are", () => {
  const rows = [set("2026-11-20", 65), { ...set("2026-11-20", 100, 2), exercise: "Leg press" }, set("2026-11-21", 60)];
  const out = cableUnits(rows);
  assert.equal(out[0].actual_kg, 65);
  assert.equal(out[2].actual_kg, 60);
  assert.equal(out[1].actual_kg, 100, "Leg press has its own ratio, the same as its newest");
});

test("next weight is progressed on the real resistance and says its ratio", () => {
  const [ex] = groupStrengthSessions([set("2026-11-20", 65, 2), set("2026-11-27", 32.5, 1)], "2026-11-30");
  assert.equal(ex.next.ratio, 1);
  assert.ok(ex.next.kg >= 30 && ex.next.kg <= 37.5, `next in 1:1 numbers, got ${ex.next.kg}`);
  assert.equal(ex.sessions[0].sets[0].ratio, 1);
  assert.equal(ex.sessions[1].sets[0].kg, 65, "the history shows what was on the stack");
  assert.equal(ex.sessions[1].sets[0].ratio, 2);
  const [plain] = groupStrengthSessions([set("2026-11-20", 65)], "2026-11-30");
  assert.equal(plain.next?.ratio, undefined, "no ratio known, no ratio sent");
});

test("a saved set keeps its ratio and place; the history converts it", async () => {
  const db = createD1(); db.userId = 1;
  const sets = kg => [{ type: "WORK", exercise: "Cable crunch", setNo: 1, plannedKg: kg, plannedReps: "10-12", actualKg: kg, actualReps: 12, completed: true }];
  await importStrengthHistory(db, { date: "2026-11-20", sets: sets(65).map(s => ({ ...s, cableRatio: 2 })), placeId: "metagym" });
  await importStrengthHistory(db, { date: "2026-11-29", sets: sets(35).map(s => ({ ...s, cableRatio: "1" })), placeId: "BAD ID" });
  const stored = db.sqlite.prepare("SELECT workout_date, cable_ratio, place_id FROM strength_sets ORDER BY workout_date").all();
  assert.deepEqual(stored.map(r => [r.workout_date, r.cable_ratio, r.place_id]), [["2026-11-20", 2, "metagym"], ["2026-11-29", 1, null]]);
  const history = await getStrengthHistory(db, 100);
  assert.deepEqual(history.map(r => [r.workout_date, r.actual_kg]), [["2026-11-29", 35], ["2026-11-20", 32.5]]);
});

test("places keep the cable ratio and the exercises switched on their own", () => {
  const [p] = normalizePlaces([{ id: "jina", cableRatio: 1, cableOwn: { "Cable crunch": 2, "Face pull": 0, "Bad": 4 } }]);
  assert.equal(p.cableRatio, 1);
  assert.deepEqual(p.cableOwn, { "Cable crunch": 2, "Face pull": 0 });
  const [none] = normalizePlaces([{ id: "x", cableRatio: 3 }]);
  assert.equal(none.cableRatio, undefined);
  assert.equal(none.cableOwn, undefined);
});

test("the plan's Kladka column carries the ratio of the planned kg", () => {
  const values = planValues({ date: "2026-11-30", rows: [["WORK", "Cable crunch", 1, 32.5, "10–12", "", "", "", "FALSE", "", "", "", "", "", "", "2"], ["WORK", "Leg press", 1, 100, "8"], ["WORK", "Cable crunch", 2, 32.5, "10–12", "", "", "", "", "", "", "", "", "", "", "x"]] });
  assert.equal(values[6].at(-1), "Kladka");
  assert.equal(values[7][15], "2");
  assert.equal(values[8][15], "");
  assert.equal(values[9][15], "", "only 1 or 2");
  const parsed = parseStrengthPlan(values.map((r, i) => i === 7 ? Object.assign([...r], { 8: "TRUE" }) : r));
  assert.equal(parsed.rows[0].cableRatio, 2);
  assert.equal(parsed.rows[1].cableRatio, null);
});

test("a second pass with older sets added starts from the logged kg", () => {
  const recent = cableUnits([set("2026-11-20", 65, 2), set("2026-11-29", 35, 1)]);
  const merged = cableUnits([...recent, set("2026-10-01", 60)]);
  assert.equal(merged[0].actual_kg, 32.5);
  assert.equal(merged[2].actual_kg, 30, "the older unlabelled 60 counts as 2:1, the oldest known");
  assert.deepEqual(cableUnits(merged), merged);
});

test("an empty own choice is not kept as Not sure", () => {
  const [p] = normalizePlaces([{ id: "x", cableOwn: { "Cable crunch": null, "Face pull": "" } }]);
  assert.equal(p.cableOwn, undefined);
});
