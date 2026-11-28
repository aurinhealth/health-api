import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { checkPlanStop, checkRaceMove, checkEquipmentAdd, checkNotifyOff, checkEnvironment, applyPlanStop, applyRaceMove, applyEquipmentAdd, applyEnvironment, undoEnvironment, setupContext } from "../src/coach-setup-cards.js";
import { startPlan, activePlan } from "../src/training-plans.js";
import { trainingSetup, updateTrainingSetup } from "../src/onboarding.js";
import { undoActivityChange } from "../src/activity-chat-edits.js";
import { validateCoachActions, actionSummary } from "../src/coach-actions.js";
import { UNDO_KINDS } from "../src/coach-chat-confirm.js";

const DAY = "2026-10-21";
const meta = { chatId: 7, messageId: 70, draftId: 12, proposal: "p" };
const plans = [{ gym: false, name: "Půlmaraton", week: 4, weeks: 12, raceDate: "2026-12-20", templateId: "run-half" }];
const context = { date: DAY, plans, race: { name: "Půlmaraton", date: "2026-12-20" }, equipment: { place: "Domov", stations: ["floor_mats"] } };

function setup() {
  const raw = createD1();
  raw.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  raw.sqlite.exec("CREATE TABLE IF NOT EXISTS dashboard_profile (user_id INTEGER NOT NULL,id INTEGER NOT NULL,profile_json TEXT NOT NULL,PRIMARY KEY (user_id,id))");
  raw.sqlite.prepare("INSERT INTO dashboard_profile(user_id,id,profile_json) VALUES(1,1,?)").run(JSON.stringify({ eventName: "Půlmaraton", eventDate: "2026-12-20" }));
  return { DB: scopedDb(raw, 1), USER_ID: 1 };
}
const eventDate = async env => JSON.parse((await env.DB.prepare("SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1").bind(1).first()).profile_json).eventDate;

test("the plan, race, equipment and notification cards, only from the athlete's words", () => {
  assert.equal(actionSummary(checkPlanStop({ sport: "" }, context, "r")[0]), "Ukončit plán Půlmaraton");
  assert.equal(checkPlanStop({ sport: "gym" }, context, "r").length, 0, "no gym plan runs");
  const race = checkRaceMove({ date: "2027-01-03" }, context, "r", DAY)[0];
  assert.equal(actionSummary(race), "Závod 3. 1. místo 20. 12., plán se posune o 2 týdny později");
  assert.equal(checkRaceMove({ date: "2026-10-25" }, context, "r", DAY).length, 0, "too close for the plan");
  assert.equal(checkRaceMove({ date: "2026-12-20" }, context, "r", DAY).length, 0);
  assert.equal(actionSummary(checkEquipmentAdd({ stationId: "dumbbells" }, context, "r")[0]), "Přidat do vybavení: Činkárna – sada jednoruček (Domov)");
  assert.equal(checkEquipmentAdd({ stationId: "floor_mats" }, context, "r").length, 0, "already there");
  assert.equal(checkEquipmentAdd({ stationId: "jetpack" }, context, "r").length, 0);
  assert.equal(actionSummary(checkNotifyOff({ notifyKind: "food" }, context, "r")[0]), "Vypnout oznámení Zapsat den");
  assert.equal(checkNotifyOff({ notifyKind: "coach" }, context, "r").length, 0);
  const action = { type: "notify_off", notifyKind: "water", reason: "r" };
  assert.equal(validateCoachActions([action], context, DAY, { userInitiated: true }).length, 1);
  assert.equal(validateCoachActions([action], context, DAY).length, 0);
  assert.equal(validateCoachActions([action], { ...context, setupCards: false }, DAY, { userInitiated: true }).length, 0);
});

test("a workout's place: only a ride, run or swim ahead, and only a change", () => {
  const events = new Map([["planned:9002", { date: "2026-10-23", name: "Long ride", type: "Ride" }], ["planned:9003", { date: "2026-10-22", name: "Legs", type: "WeightTraining" }]]);
  const a = checkEnvironment({ eventId: "planned:9002", environment: "indoor" }, events, "r", DAY)[0];
  assert.deepEqual([a.date, a.environment, a.fromEnvironment], ["2026-10-23", "indoor", "outdoor"]);
  assert.equal(actionSummary(a), "Long ride uvnitř místo venku (23. 10.)");
  assert.equal(checkEnvironment({ eventId: "planned:9002", environment: "outdoor" }, events, "r", DAY).length, 0);
  assert.equal(checkEnvironment({ eventId: "planned:9003", environment: "indoor" }, events, "r", DAY).length, 0);
});

test("Ukončit plán ends it, Vrátit turns the same plan back on", async () => {
  const env = setup();
  await startPlan(env.DB, { templateId: "run-half", startDate: "2026-09-28", raceDate: "2026-12-20" });
  const seen = await setupContext(env, DAY);
  assert.equal(seen.plans[0].week, 4);
  assert.equal(seen.race.earliest, "2026-12-07", "the first race date the plan still fits");
  const done = await applyPlanStop(env, { sport: "" }, meta);
  assert.equal(await activePlan(env.DB, DAY), null);
  assert.equal((await undoActivityChange(env, done.undo)).kind, "plan_stop");
  assert.equal((await activePlan(env.DB, DAY)).templateId, "run-half");
  assert.ok(["plan_stop", "race_move", "equipment_add", "notify_off", "environment"].every(k => UNDO_KINDS.includes(k)));
});

test("Posunout závod moves the goal and counts the race plan again; Vrátit puts both back", async () => {
  const env = setup();
  await startPlan(env.DB, { templateId: "run-half", startDate: "2026-09-28", raceDate: "2026-12-20" });
  const done = await applyRaceMove(env, { date: "2027-01-03" }, meta, DAY);
  const moved = await activePlan(env.DB, DAY);
  assert.deepEqual([moved.startDate, moved.raceDate, await eventDate(env)], ["2026-10-12", "2027-01-03", "2027-01-03"]);
  await undoActivityChange(env, done.undo);
  const back = await activePlan(env.DB, DAY);
  assert.deepEqual([back.startDate, back.raceDate, await eventDate(env)], ["2026-09-28", "2026-12-20", "2026-12-20"]);
});

test("Přidat do vybavení adds to the active place, Vrátit takes it off", async () => {
  const env = setup();
  await updateTrainingSetup(env.DB, { places: [{ id: "home", kind: "home", name: "Domov", stations: ["floor_mats"] }], activePlace: "home" });
  const done = await applyEquipmentAdd(env, { stationId: "dumbbells" }, meta);
  assert.deepEqual((await trainingSetup(env.DB)).stations, ["floor_mats", "dumbbells"]);
  await undoActivityChange(env, done.undo);
  assert.deepEqual((await trainingSetup(env.DB)).stations, ["floor_mats"]);
});

test("Venku or uvnitř as the detail sets it, Vrátit sets the old place", async () => {
  const env = setup(), calls = [];
  const set = async (e, b) => { calls.push([b.eventId, b.environment]); return { status: "ok", environment: b.environment }; };
  const done = await applyEnvironment(env, { eventId: "planned:9002", environment: "indoor", fromEnvironment: "outdoor" }, meta, set);
  const stored = JSON.parse((await env.DB.prepare("SELECT change_json FROM activity_undo WHERE user_id = ? AND token = ?").bind(1, done.undo).first()).change_json);
  await undoEnvironment(env, stored, set);
  assert.deepEqual(calls, [["planned:9002", "indoor"], ["planned:9002", "outdoor"]]);
});
