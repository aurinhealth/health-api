import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { withTimeZone } from "../src/user-time.js";
import { checkWeekSportRemove, checkSportOn, applyWeekSportRemove, applySportOn, offSports } from "../src/coach-week-sports.js";
import { getWeekPlan, saveWeekPlan } from "../src/week-planner.js";
import { saveSportChoice, suggestedSports } from "../src/sport-choice.js";
import { undoActivityChange } from "../src/activity-chat-edits.js";
import { validateCoachActions, actionSummary } from "../src/coach-actions.js";
import { UNDO_KINDS } from "../src/coach-chat-confirm.js";

const TODAY = "2026-11-28", THURSDAY = "2026-12-03";
const meta = { chatId: 7, messageId: 70, draftId: 12, proposal: "p" };
const offRide = { offSports: offSports({ sports: ["run", "swim", "strength"] }) };

function setup() {
  const raw = createD1();
  raw.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  return { raw, env: { DB: scopedDb(raw, 1), USER_ID: 1 } };
}

test("a sport off a day of the next two weeks; on again only when it is off", () => {
  const a = checkWeekSportRemove({ sport: "run", date: THURSDAY }, "Ve čtvrtek neběháš.", TODAY)[0];
  assert.equal(actionSummary(a), "Odebrat běh z týdenního plánu na 3. 12.");
  assert.equal(checkWeekSportRemove({ sport: "run", date: "2026-11-27" }, "r", TODAY).length, 0, "past day");
  assert.equal(checkWeekSportRemove({ sport: "run", date: "2026-12-20" }, "r", TODAY).length, 0, "too far");
  assert.equal(checkWeekSportRemove({ sport: "yoga", date: THURSDAY }, "r", TODAY).length, 0);
  const on = checkSportOn({ sport: "ride" }, offRide, "Kolo máš opravené.")[0];
  assert.equal(actionSummary(on), "Zase navrhovat kolo");
  assert.equal(checkSportOn({ sport: "run" }, offRide, "r").length, 0, "already on");
  assert.equal(checkSportOn({ sport: "ride" }, {}, "r").length, 0, "never chose: all on");
  assert.deepEqual(offSports({ sports: ["ride", "run"] }), ["swim", "gym"]);
  assert.deepEqual(offSports({}), []);
});

test("only from the athlete's own message, in an app that shows them", () => {
  const action = { type: "sport_on", sport: "ride", date: "", reason: "Kolo máš opravené." };
  const context = { date: TODAY, ...offRide };
  assert.equal(validateCoachActions([action], context, TODAY, { userInitiated: true }).length, 1);
  assert.equal(validateCoachActions([action], context, TODAY).length, 0);
  assert.equal(validateCoachActions([action], { ...context, weekSports: false }, TODAY, { userInitiated: true }).length, 0);
});

test("the run off Thursday of this week only, back with Vrátit once", async () => {
  const { env } = setup();
  const thuDate = new Date(Date.now() + 864e5);
  while (thuDate.getUTCDay() !== 4) thuDate.setUTCDate(thuDate.getUTCDate() + 1);
  const thu = thuDate.toISOString().slice(0, 10);
  const nextThuDate = new Date(thuDate.getTime() + 7 * 864e5);
  const nextThu = nextThuDate.toISOString().slice(0, 10);
  await withTimeZone("Europe/Prague", async () => {
    const usual = await getWeekPlan(env.DB);
    usual.days[3] = ["run"]; await saveWeekPlan(env.DB, usual);
    const done = await applyWeekSportRemove(env, { date: thu, sport: "run" }, meta);
    assert.deepEqual((await getWeekPlan(env.DB, thu, { calendar: false })).days[3], []);
    assert.deepEqual((await getWeekPlan(env.DB, nextThu, { calendar: false })).days[3], ["run"], "the usual week stays");
    await assert.rejects(applyWeekSportRemove(env, { date: thu, sport: "run" }, meta), /nemá/);
    const back = await undoActivityChange(env, done.undo);
    assert.equal(back.kind, "week_sport");
    assert.deepEqual((await getWeekPlan(env.DB, thu, { calendar: false })).days[3], ["run"]);
    await assert.rejects(undoActivityChange(env, done.undo));
  });
});

test("a sport turned off goes on, and Vrátit turns it off again", async () => {
  const { env } = setup();
  await saveSportChoice(env.DB, 1, "ride", false);
  const done = await applySportOn(env, { sport: "ride" }, meta);
  assert.ok((await suggestedSports(env.DB, 1)).includes("ride"));
  const back = await undoActivityChange(env, done.undo);
  assert.equal(back.kind, "sport_choice");
  assert.ok(!(await suggestedSports(env.DB, 1)).includes("ride"));
  assert.ok(UNDO_KINDS.includes("week_sport") && UNDO_KINDS.includes("sport_choice"));
});
