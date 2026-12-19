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
  // Newest first, each day's new session out before its old one comes back.
  assert.deepEqual(calls, [
    ["delete", { eventId: "planned:local-run" }], ["restoreEvent", { name: "Tempo" }, "planned:991"],
    ["delete", { eventId: "planned:local-gym" }], ["cancelGym", "2026-12-18"],
    ["delete", { eventId: "planned:local-ride" }], ["restoreGym", "2026-12-17", [["gym"]], null],
    ["delete", { eventId: "planned:local-new" }], ["restoreLocal", "local-old", { workout_id: "w" }]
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

test("two Applies on one day go back through the middle one to the first state", async () => {
  const { calls, ops } = recorder();
  await undoRecalcBackups([
    { date: "2026-12-16", newEventId: "planned:local-a", oldLocalEventId: "local-old", oldEventDeleted: true },
    { date: "2026-12-16", newEventId: "planned:local-b", oldLocalEventId: "local-a", oldEventDeleted: true }
  ], ops);
  assert.deepEqual(calls.map(c => c[0] + ":" + (c[1]?.eventId || c[1])), ["delete:planned:local-b", "restoreLocal:local-a", "delete:planned:local-a", "restoreLocal:local-old"]);
});

const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
const route = src.slice(src.indexOf("if(url.pathname==='/app/api/coach/week-recalc'"), src.indexOf("handleAccountApi(request,env,ctx,url,session,internalAuth)"));

test("the route restores with the env, says when part could not go back, and keeps the rest", () => {
  assert.match(route, /restoreLocalWorkout:\(id,link\)=>restoreLocalWorkout\(env,id,link\)/);
  assert.doesNotMatch(route, /restoreLocalWorkout\(env\.DB/);
  // A gym whose calendar entry could not be saved again stays for the next tap.
  assert.doesNotMatch(route, /startTime:time\}:\{\}\)\}\)\.catch/);
  assert.match(route, /if\(left\.length\)\{\s*await saveWeekRecalcState\([^;]*backups:left/);
});

test("apply saves the new session before the gym goes, and keeps the backups when a day fails", () => {
  const swap = route.slice(route.indexOf("The new session is saved first"));
  assert.ok(swap.indexOf("scheduleWorkoutInIntervals(") < swap.indexOf("deletePlannedEvent(env,{eventId:row.external_id})"));
  // A replaced session is kept in the backups from the moment the new one is in, before the old one is deleted.
  assert.match(route, /replacePlannedSession\(env,\{[^}]*\},s=>\{[\s\S]*?backups\.push\(backup\)/);
  // An unread gym plan stops the day instead of counting as none.
  assert.doesNotMatch(route, /readGymPlan\(env\.DB,dp\.date,\{includeCancelled:true\}\)\.catch/);
  // A second Apply keeps the first one's backups.
  assert.match(route, /backups:\[\.\.\.kept,\.\.\.backups\]/);
  assert.ok(swap.indexOf("scheduleWorkoutInIntervals(") < swap.indexOf("cancelGymPlan(env.DB,dp.date)"));
  // New sessions are kept by their local id (planned:local-…), not by Intervals.icu's id.
  assert.doesNotMatch(route, /'planned:'\+(scheduled|s)\.intervalsEventId/);
  assert.match(route, /catch\(error\)\{failed=error;[^}]*break;\}(\s*\/\/[^\n]*\n)*\s*if\(backups\.length\)\{[^}]*await saveWeekRecalcState/);
  // The old gym plan is kept before the new one is written over it.
  const gym = route.slice(route.indexOf("if(target.sport==='gym')"));
  assert.ok(gym.indexOf("backups.push(backup)") < gym.indexOf("writeStrengthPlanToDb(env.DB,plan)"));
});

test("when a day's newer item fails, its older items wait, other days go on", async () => {
  const { calls, ops } = recorder("restoreGym");
  const left = await undoRecalcBackups([
    { date: "2026-12-16", oldGymValues: [["A"]] },
    { date: "2026-12-16", oldGymValues: [["B"]] },
    { date: "2026-12-17", newEventId: "planned:local-ride" }
  ], ops);
  assert.deepEqual(left.map(b => b.oldGymValues), [[["A"]], [["B"]]]);
  assert.deepEqual(calls.map(c => c[0]), ["delete", "restoreGym"]);
});

test("an old session joins the backup only after its deletion went through", () => {
  // Replaced session: the callback keeps only the new one; the old one is added once replace returned.
  assert.match(route, /backup=\{date:dp\.date,newEventId:s\.eventId\};/);
  assert.match(route, /if\(!scheduled\)\{skipped\+\+;continue;\}\s*if\(backup\)Object\.assign\(backup,old,/);
  // Calendar-only gym: a failed deletion is counted and not put in the backups.
  assert.match(route, /try\{await deletePlannedEvent\(env,\{eventId:row\.external_id\}\);\}catch\{skipped\+\+;if\(!\(olds\[i\]\?\.oldLocalEventId&&await localGone\(olds\[i\]\.oldLocalEventId\)\)\)continue;\}\s*if\(olds\[i\]\)backups\.push/);
  // A local workout deleted whose sync then failed is gone: it joins the backup.
  assert.match(route, /if\(backup&&old\.oldLocalEventId&&await localGone\(old\.oldLocalEventId\)\)Object\.assign\(backup,old,\{oldEventDeleted:true\}\);\s*throw error;/);
  // The state is read again right before the save, so a double tap keeps both Applies' backups.
  assert.match(route, /const now=await readWeekRecalcState\(env\.DB,start\)[^;]*;\s*const kept=now\?\.status==='applied'/);
  // The earlier state is read before anything changes, and a failed read is not swallowed.
  assert.ok(route.indexOf("const before=await readWeekRecalcState(env.DB,start);") < route.indexOf("for(const dp of dayPlans)"));
  assert.doesNotMatch(route.slice(route.indexOf("const before=await readWeekRecalcState")), /readWeekRecalcState\(env\.DB,start\)\.catch\(\(\)=>null\)/);
});
