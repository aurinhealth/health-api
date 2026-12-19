// Vrátit of the week recalculation (prověrka tréninků 2026-12-18, bod 1): the
// old sessions come back, the new ones go, and a step that fails stays for
// the next tap instead of being lost.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { undoRecalcBackups } from "../src/week-recalc-undo.js";

const recorder = (failOn = null) => {
  const calls = [];
  const op = name => async (...args) => { calls.push([name, ...args]); if (failOn === name) throw new Error("down"); };
  return { calls, ops: { deletePlannedEvent: op("delete"), cancelGymPlan: op("cancelGym"), restoreLocalWorkout: op("restoreLocal"), restoreEvent: op("restoreEvent"), restoreGym: op("restoreGym") } };
};

test("undo deletes the new session and brings each old one back", async () => {
  const { calls, ops } = recorder();
  const left = await undoRecalcBackups([
    { date: "2026-12-16", newEventId: "planned:local-new", oldLocalEventId: "local-old", oldEventDeleted: true, link: { workout_id: "w" } },
    { date: "2026-12-17", newEventId: "planned:local-ride", oldGymValues: [["gym"]] },
    { date: "2026-12-18", newEventId: "planned:local-gym", newGym: true, oldGymValues: null },
    { date: "2026-12-19", newEventId: "planned:local-run", oldEvent: { name: "Tempo" }, oldEventId: "planned:991" }
  ], ops);
  assert.deepEqual(left, []);
  assert.deepEqual(calls, [
    ["delete", { eventId: "planned:local-new" }], ["restoreLocal", "local-old", { workout_id: "w" }],
    ["delete", { eventId: "planned:local-ride" }], ["restoreGym", "2026-12-17", [["gym"]]],
    ["delete", { eventId: "planned:local-gym" }], ["cancelGym", "2026-12-18"],
    ["delete", { eventId: "planned:local-run" }], ["restoreEvent", { name: "Tempo" }, "planned:991"]
  ]);
});

test("a failed step is kept with only what is left, and the next tap finishes it", async () => {
  const backups = [{ date: "2026-12-16", newEventId: "planned:local-new", oldLocalEventId: "local-old", oldEventDeleted: true }];
  const first = recorder("restoreLocal");
  const left = await undoRecalcBackups(backups, first.ops);
  assert.equal(left.length, 1);
  assert.equal(left[0].newEventId, null);
  const second = recorder();
  assert.deepEqual(await undoRecalcBackups(left, second.ops), []);
  assert.deepEqual(second.calls, [["restoreLocal", "local-old", null]]);
});

const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
const route = src.slice(src.indexOf("if(url.pathname==='/app/api/coach/week-recalc'"), src.indexOf("handleAccountApi(request,env,ctx,url,session,internalAuth)"));

test("the route restores with the env, says when part could not go back, and keeps the rest", () => {
  assert.match(route, /restoreLocalWorkout:\(id,link\)=>restoreLocalWorkout\(env,id,link\)/);
  assert.doesNotMatch(route, /restoreLocalWorkout\(env\.DB/);
  assert.match(route, /if\(left\.length\)\{\s*await saveWeekRecalcState\([^;]*backups:left/);
});

test("apply saves the new session before the gym goes, and keeps the backups when a day fails", () => {
  const swap = route.slice(route.indexOf("The new session is saved first"));
  assert.ok(swap.indexOf("scheduleWorkoutInIntervals(") < swap.indexOf("deletePlannedEvent(env,{eventId:row.external_id})"));
  assert.ok(swap.indexOf("scheduleWorkoutInIntervals(") < swap.indexOf("cancelGymPlan(env.DB,dp.date)"));
  // New sessions are kept by their local id (planned:local-…), not by Intervals.icu's id.
  assert.doesNotMatch(route, /'planned:'\+scheduled\.intervalsEventId/);
  assert.match(route, /catch\(error\)\{failed=error;[^}]*break;\}\s*\/\/[^\n]*\n\s*if\(backups\.length\)\{\s*await saveWeekRecalcState/);
  // The old gym plan is kept before the new one is written over it.
  const gym = route.slice(route.indexOf("if(target.sport==='gym')"));
  assert.ok(gym.indexOf("backups.push(backup)") < gym.indexOf("writeStrengthPlanToDb(env.DB,plan)"));
});
