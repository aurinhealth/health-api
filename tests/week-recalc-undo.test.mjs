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
  assert.match(route, /await settleWeekRecalcUndo\(env\.DB,\{weekStart:start,read:stored,left\}\);\s*if\(left\.length\)throw/);
});

test("apply saves the new session before the gym goes, and keeps the backups when a day fails", () => {
  const swap = route.slice(route.indexOf("The new session is saved first"));
  assert.ok(swap.indexOf("scheduleWorkoutInIntervals(") < swap.indexOf("deletePlannedEvent(env,{eventId:row.external_id})"));
  // A replaced session is kept in the backups from the moment the new one is in, before the old one is deleted.
  assert.match(route, /replacePlannedSession\(env,\{[^}]*\},s=>\{[\s\S]*?backups\.push\(backup\)/);
  // An unread gym plan stops the day instead of counting as none.
  assert.doesNotMatch(route, /readGymPlan\(env\.DB,dp\.date,\{includeCancelled:true\}\)\.catch/);
  // A second Apply keeps the first one's backups.

  assert.ok(swap.indexOf("scheduleWorkoutInIntervals(") < swap.indexOf("cancelGymPlan(env.DB,dp.date)"));
  // New sessions are kept by their local id (planned:local-…), not by Intervals.icu's id.
  assert.doesNotMatch(route, /'planned:'\+(scheduled|s)\.intervalsEventId/);
  assert.match(route, /catch\(error\)\{failed=error;[^}]*break;\}(\s*\/\/[^\n]*\n)*\s*if\(backups\.length\)\{\s*await appendWeekRecalcApplied/);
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
  assert.match(route, /backup=\{date:dp\.date,newEventId:s\.status==='already_scheduled'\?null:s\.eventId\};/);
  assert.match(route, /if\(!scheduled\)\{skipped\+\+;continue;\}\s*if\(backup\)Object\.assign\(backup,old,/);
  // Calendar-only gym: a failed deletion is counted and not put in the backups.
  assert.match(route, /try\{await deletePlannedEvent\(env,\{eventId:row\.external_id\}\);\}catch\{skipped\+\+;if\(!\(olds\[i\]\?\.oldLocalEventId&&await localGone\(olds\[i\]\.oldLocalEventId\)\)\)continue;\}\s*if\(olds\[i\]\)backups\.push/);
  // A local workout deleted whose sync then failed is gone: it joins the backup.
  assert.match(route, /if\(backup&&old\.oldLocalEventId&&await localGone\(old\.oldLocalEventId\)\)Object\.assign\(backup,old,\{oldEventDeleted:true\}\);\s*throw error;/);
  // The backups are appended in one statement, so a double tap keeps both Applies'.
  assert.match(route, /appendWeekRecalcApplied\(env\.DB,\{weekStart:start,signature:recalc\.signature,mode,applied,backups\}\)/);
  // Undo: a replacement already deleted in the app on an earlier tap counts as done.
  assert.match(route, /deletePlannedEvent\(env,c\)\.catch\(async error=>\{if\(String\(c\.eventId\)\.includes\('local-'\)&&await localWorkoutGone\(env,c\.eventId\)\)return;throw error;\}\)/);

});

test("two Applies of one week keep both's backups, in order; a state put back is replaced", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const { appendWeekRecalcApplied, readWeekRecalcState, saveWeekRecalcState } = await import("../src/week-recalc.js");
  const db = scopedDb(createD1(), 1);
  await appendWeekRecalcApplied(db, { weekStart: "2026-12-14", signature: "a", mode: "volume", applied: [{ date: "2026-12-16" }], backups: [{ date: "2026-12-16", newEventId: "planned:local-a" }] });
  await appendWeekRecalcApplied(db, { weekStart: "2026-12-14", signature: "b", mode: "rethink", applied: [{ date: "2026-12-17" }], backups: [{ date: "2026-12-17", newEventId: "planned:local-b" }] });
  let state = await readWeekRecalcState(db, "2026-12-14");
  assert.equal(state.status, "applied");
  assert.deepEqual(state.payload.backups.map(b => b.newEventId), ["planned:local-a", "planned:local-b"]);
  assert.deepEqual(state.payload.applied.map(a => a.date), ["2026-12-16", "2026-12-17"]);
  await saveWeekRecalcState(db, { weekStart: "2026-12-14", signature: "b", status: "kept" });
  await appendWeekRecalcApplied(db, { weekStart: "2026-12-14", signature: "c", mode: "volume", applied: [], backups: [{ date: "2026-12-18" }] });
  state = await readWeekRecalcState(db, "2026-12-14");
  assert.deepEqual(state.payload.backups, [{ date: "2026-12-18" }]);
});

test("an Apply during Undo keeps its own backups", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const { appendWeekRecalcApplied, readWeekRecalcState, settleWeekRecalcUndo } = await import("../src/week-recalc.js");
  const db = scopedDb(createD1(), 1), week = "2026-12-14";
  await appendWeekRecalcApplied(db, { weekStart: week, signature: "a", mode: "volume", applied: [{ date: "2026-12-16" }], backups: [{ date: "2026-12-16", newEventId: "planned:local-a" }] });
  const read = await readWeekRecalcState(db, week);
  // Undo is under way; another Apply appends Tuesday's.
  await appendWeekRecalcApplied(db, { weekStart: week, signature: "b", mode: "volume", applied: [{ date: "2026-12-17" }], backups: [{ date: "2026-12-17", newEventId: "planned:local-b" }] });
  await settleWeekRecalcUndo(db, { weekStart: week, read, left: [] });
  const state = await readWeekRecalcState(db, week);
  assert.equal(state?.status, "applied");
  assert.deepEqual(state.payload.backups.map(b => b.newEventId), ["planned:local-b"]);
  // Nothing added meanwhile: the week's state goes.
  await settleWeekRecalcUndo(db, { weekStart: week, read: state, left: [] });
  assert.equal(await readWeekRecalcState(db, week), null);
});

test("Undo counts a workout already put back on an earlier tap as done", () => {
  const route = src.slice(src.lastIndexOf("body.decision==='undo'"), src.lastIndexOf("body.decision==='undo'") + 3000);
  assert.match(route, /restoreLocalWorkout\(env,id,link\)\.catch\(async error=>\{if\(await localWorkoutBack\(env,id\)\)return;throw error;\}\)/);
  assert.match(route, /settleWeekRecalcUndo\(env\.DB,\{weekStart:start,read:stored,left\}\)/);
});

test("two Undos of one Apply, and an Apply between them: the new Apply's backups stay", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const { appendWeekRecalcApplied, readWeekRecalcState, settleWeekRecalcUndo } = await import("../src/week-recalc.js");
  const db = scopedDb(createD1(), 1), week = "2026-12-14";
  await appendWeekRecalcApplied(db, { weekStart: week, signature: "a", mode: "volume", applied: [{ date: "2026-12-16" }], backups: [{ date: "2026-12-16", newEventId: "planned:local-a" }] });
  const first = await readWeekRecalcState(db, week), second = await readWeekRecalcState(db, week);
  await settleWeekRecalcUndo(db, { weekStart: week, read: first, left: [] });
  await appendWeekRecalcApplied(db, { weekStart: week, signature: "b", mode: "volume", applied: [{ date: "2026-12-17" }], backups: [{ date: "2026-12-17", newEventId: "planned:local-b" }] });
  await settleWeekRecalcUndo(db, { weekStart: week, read: second, left: [] });
  const state = await readWeekRecalcState(db, week);
  assert.deepEqual(state?.payload?.backups?.map(b => b.newEventId), ["planned:local-b"]);
});

test("Undo never deletes a session that was on the day before the Apply", () => {
  // The scheduler finds the same workout already there: its id is no new session.
  assert.match(route, /newEventId:s\.status==='already_scheduled'\?null:s\.eventId/);
  assert.match(route, /newEventId:scheduled\?\.status==='already_scheduled'\?null:scheduled\?\.eventId\|\|null/);
});

test("a gym day with a stored plan keeps its other strength events for Undo", () => {
  const swap = route.slice(route.indexOf("The new session is saved first"));
  // Only the stored plan's own event is left to the plan; an imported strength workout is kept as that event.
  // A stored gym moved here from another day keeps its own key, so any of the day's own strength entries counts as the plan's.
  assert.match(route, /const localIds=oldGymValues\?gymRows\.map\(/);
  assert.match(route, /SELECT id,event_key FROM local_workouts WHERE user_id=\? AND event_key LIKE 'health-strength-%' AND id IN \(/);
  // Two gyms of the app's plans on one day: only one is the plan's, the other is kept as that event.
  assert.match(route, /const planRow=planRows\.find\(r=>r\.event_key==='health-strength-'\+dp\.date\)\|\|planRows\[0\];/);
  assert.match(route, /const ownPlan=r=>Boolean\(planRow\)&&r\.external_id==='planned:'\+planRow\.id;/);
  assert.match(swap, /gymRows\.map\(r=>ownPlan\(r\)\?null:oldSession\(r\.external_id\)\)/);
  assert.doesNotMatch(swap, /const olds=oldGymValues\?\[\]/);
});

test("a new gym day whose send to Intervals.icu failed is still deleted by Undo", () => {
  // The local calendar entry is found by its key when the send threw.
  assert.match(route, /if\(!oldGymValues\)\{const local=iv\?\.eventId\?\{id:iv\.eventId\}:await env\.DB\.prepare\('SELECT id FROM local_workouts WHERE user_id=\? AND event_key=\?'\)\.bind\(env\.USER_ID,'health-strength-'\+dp\.date\)/);
  assert.match(route, /if\(local\?\.id\)backup\.newEventId='planned:'\+local\.id;/);
});

test("Undo puts the stored gym back at its own time, not an imported workout's", () => {
  assert.match(route, /const oldGymTime=timeOf\(gymRows\.find\(ownPlan\)\|\|gymRows\[0\]\);/);
  assert.ok(route.indexOf("const ownPlan=") < route.indexOf("const oldGymTime="));
});
