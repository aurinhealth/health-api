import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { checkSleepWake, checkActivityType, applySleepWake, applyActivityType, undoActivityType, loadText } from "../src/coach-sleep-type-cards.js";
import { undoActivityChange } from "../src/activity-chat-edits.js";
import { validateCoachActions, actionSummary } from "../src/coach-actions.js";
import { UNDO_KINDS } from "../src/coach-chat-confirm.js";

const DAY = "2026-11-28";
const meta = { chatId: 7, messageId: 70, draftId: 12, proposal: "p" };
const tonight = { date: DAY, bedtime: "22:40", wake: "06:30", wakeSet: true };
const run = { id: "apple-health:w91", name: "Ranní běh", type: "Run", start: "07:10" };
const context = { date: DAY, tonight, today: { training: { completed: [run] } } };

function setup(profile) {
  const raw = createD1();
  raw.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  raw.sqlite.exec("CREATE TABLE IF NOT EXISTS dashboard_profile (user_id INTEGER NOT NULL,id INTEGER NOT NULL,profile_json TEXT NOT NULL,PRIMARY KEY (user_id,id))");
  const env = { DB: scopedDb(raw, 1), USER_ID: 1 };
  if (profile) raw.sqlite.prepare("INSERT INTO dashboard_profile(user_id,id,profile_json) VALUES(1,1,?)").run(JSON.stringify(profile));
  return env;
}
const profileOf = async env => JSON.parse((await env.DB.prepare("SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1").bind(1).first()).profile_json);

test("the wake-time card moves the bedtime by the same time in bed", () => {
  const a = checkSleepWake({ time: "05:00" }, context, "r")[0];
  assert.deepEqual([a.date, a.time, a.bedtime, a.fromWake], [DAY, "05:00", "21:10", "06:30"]);
  assert.equal(actionSummary(a), "Zítra vstávání v 5:00, do postele 21:10");
  assert.equal(checkSleepWake({ time: "06:30" }, context, "r").length, 0, "the same wake time");
  assert.equal(checkSleepWake({ time: "5" }, context, "r").length, 0);
  assert.equal(checkSleepWake({ time: "05:00" }, {}, "r").length, 0, "no plan for tonight");
  const action = { type: "sleep_wake", time: "05:00", reason: "r" };
  assert.equal(validateCoachActions([action], context, DAY, { userInitiated: true }).length, 1);
  assert.equal(validateCoachActions([action], context, DAY).length, 0);
  assert.equal(validateCoachActions([action], { ...context, sleepCards: false }, DAY, { userInitiated: true }).length, 0);
});

test("Nastavit keeps tonight's own length, Vrátit puts the night's choice back", async () => {
  const env = setup({ wakeTime: "06:30", sleepTonight: { date: DAY, minutes: 450, wake: "" } });
  const done = await applySleepWake(env, { date: DAY, time: "05:00" }, meta);
  assert.deepEqual((await profileOf(env)).sleepTonight, { date: DAY, minutes: 450, wake: "05:00" });
  assert.equal((await profileOf(env)).wakeTime, "06:30");
  const back = await undoActivityChange(env, done.undo);
  assert.equal(back.kind, "sleep_wake");
  assert.deepEqual((await profileOf(env)).sleepTonight, { date: DAY, minutes: 450, wake: "" });
  const fresh = setup({ wakeTime: "06:30" });
  const other = await applySleepWake(fresh, { date: DAY, time: "05:00" }, meta);
  assert.deepEqual((await profileOf(fresh)).sleepTonight, { date: DAY, minutes: null, wake: "05:00" });
  const changed = await profileOf(fresh);
  changed.sleepTonight.wake = "05:15";
  await fresh.DB.prepare("UPDATE dashboard_profile SET profile_json = ? WHERE user_id = ? AND id = 1").bind(JSON.stringify(changed), 1).run();
  await assert.rejects(undoActivityChange(fresh, other.undo), /upravilo/);
  assert.ok(UNDO_KINDS.includes("sleep_wake") && UNDO_KINDS.includes("activity_type"));
});

test("the type card names both types and what happens to the load", () => {
  const a = checkActivityType({ activityId: run.id, otherType: "Walk" }, context, "r")[0];
  assert.deepEqual([a.otherType, a.typeName, a.fromType, a.fromTypeName], ["Walk", "Chůze", "Run", "Běh"]);
  assert.equal(a.loadText, "Už se nepočítá do běhu");
  assert.equal(actionSummary(a), "Typ Chůze místo Běh (Ranní běh 07:10)");
  assert.equal(loadText("Run", "Ride"), "Už se nepočítá do běhu, nově do kola");
  assert.equal(loadText("Run", "TrailRun"), "Zátěž zůstává stejná");
  assert.equal(loadText("Yoga", "WeightTraining"), "Nově se počítá do posilovny");
  assert.equal(checkActivityType({ activityId: run.id, otherType: "Run" }, context, "r").length, 0, "the same type");
  assert.equal(checkActivityType({ activityId: run.id, otherType: "Dogwalk" }, context, "r").length, 0);
  assert.equal(checkActivityType({ activityId: "nope", otherType: "Walk" }, context, "r").length, 0);
});

test("Změnit sets the type as the detail does, Vrátit sets the old one", async () => {
  const env = setup(null), calls = [];
  const set = async (e, id, type) => { calls.push([id, type]); return { status: "ok", type, sent: [], kept: ["apple"] }; };
  const done = await applyActivityType(env, { activityId: run.id, otherType: "Walk", fromType: "Run" }, meta, set);
  assert.equal(done.type, "Walk");
  const stored = JSON.parse((await env.DB.prepare("SELECT change_json FROM activity_undo WHERE user_id = ? AND token = ?").bind(1, done.undo).first()).change_json);
  assert.deepEqual(await undoActivityType(env, stored, set), { id: run.id, type: "Run" });
  assert.deepEqual(calls, [[run.id, "Walk"], [run.id, "Run"]]);
});
