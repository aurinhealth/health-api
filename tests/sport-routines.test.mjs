// The short warm-up before and stretching after a ride, run or swim
// (sport-routines.js): approved design v5, 1.1.5.
import test from "node:test";
import assert from "node:assert/strict";
import { routineSports, sportRoutines, todayRoutines } from "../src/sport-routines.js";
import { normalizeTraining, trainingSetup, updateTrainingSetup } from "../src/onboarding.js";
import { handleGymToolsApi } from "../src/routes-gym.js";
import { withLang } from "../src/lang.js";
import { createD1 } from "./helpers/d1.mjs";

const planned = sport => ({ kind: "workout", sport, status: "planned", done: false });
const done = sport => ({ kind: "workout", sport, status: "done", done: true });
const all = { warmup: { ride: true, run: true, swim: true }, stretching: { ride: true, run: true, swim: true } };
const every = ["ride", "run", "swim"].flatMap(s => [planned(s), done(s)]);
const en = fn => withLang("en", fn);

test("by default on for Ride and Run, off for Swim", () => {
  const byDefault = { warmup: { ride: true, run: true, swim: false }, stretching: { ride: true, run: true, swim: false } };
  assert.deepEqual(routineSports(undefined), byDefault);
  assert.deepEqual(routineSports({ warmup: { ride: "no" }, stretching: null }), byDefault);
  assert.equal(routineSports({ warmup: { swim: true } }).warmup.swim, true);
  assert.equal(routineSports({ warmup: { swim: true } }).stretching.swim, false);
});

test("the moves, their order and the length are the approved ones", () => en(() => {
  const r = sportRoutines({ plan: every, sports: all, pain: [] });
  const ids = (sport, kind) => r[sport][kind].items.map(i => i.id);
  assert.deepEqual(ids("ride", "warmup"), ["bridge", "worlds_greatest", "squat", "leg_swings", "hip_circles", "walking_knee_hugs"]);
  assert.deepEqual(ids("run", "warmup"), ["squat", "leg_swings", "hip_circles", "walking_knee_hugs", "single_leg_balance"]);
  assert.deepEqual(ids("swim", "warmup"), ["arm_circles", "chest_openers", "squat", "hip_circles", "walking_knee_hugs", "leg_swings"]);
  assert.deepEqual(ids("ride", "stretching"), ["hamstring", "figure_four", "cat", "hip_flexor", "chest"]);
  assert.deepEqual(ids("run", "stretching"), ["hamstring", "figure_four", "hip_flexor", "calf", "quad"]);
  assert.deepEqual(ids("swim", "stretching"), ["lat", "cross_body", "chest", "triceps", "wall_shoulder_opener"]);
  const minutes = kind => ["ride", "run", "swim"].map(s => r[s][kind].minutes);
  assert.deepEqual(minutes("warmup"), [5, 5, 5]);
  assert.deepEqual(minutes("stretching"), [5, 6, 6]);
  assert.ok(r.ride.warmup.items.every(i => i.name && i.seconds > 0 && i.rounds === 1 && i.steps.length));
}));

test("a warm-up only for a workout still planned, stretching only for a done one", () => en(() => {
  assert.deepEqual(Object.keys(sportRoutines({ plan: [planned("ride")], sports: all, pain: [] }).ride), ["warmup"]);
  assert.deepEqual(Object.keys(sportRoutines({ plan: [done("run")], sports: all, pain: [] }).run), ["stretching"]);
  assert.deepEqual(sportRoutines({ plan: [planned("strength"), done("other"), { ...planned("ride"), status: "missed" }, { kind: "bedtime" }], sports: all, pain: [] }), {});
  assert.deepEqual(Object.keys(sportRoutines({ plan: every, sports: routineSports(), pain: [] })), ["ride", "run"]);
}));

test("a move a remembered pain rules out is left out, a routine with almost none is not offered", () => en(() => {
  const knee = sportRoutines({ plan: every, sports: all, pain: ["knee"] });
  assert.ok(!knee.ride.warmup.items.some(i => ["squat", "worlds_greatest"].includes(i.id)));
  assert.ok(!knee.run.stretching.items.some(i => i.id === "quad"));
  assert.ok(knee.ride.warmup.minutes < 5);
  for (const pain of ["knee", "back", "arm", "neck", "ankle", "hamstring", "thigh", "glute", "ribs", "shoulder", "hip"]) {
    for (const kinds of Object.values(sportRoutines({ plan: every, sports: all, pain: [pain] }))) for (const r of Object.values(kinds)) assert.ok(r.items.length >= 3, pain);
  }
  assert.equal(sportRoutines({ plan: [done("swim")], sports: all, pain: ["shoulder", "arm", "ribs"] }).swim, undefined);
}));

test("the choice is stored per sport and a change of one keeps the others", async () => {
  assert.deepEqual(normalizeTraining({}).routineSports, routineSports());
  const db = createD1(); db.userId = 1;
  await updateTrainingSetup(db, { routineSports: { warmup: { swim: true } } });
  await updateTrainingSetup(db, { routineSports: { stretching: { ride: false } } });
  await updateTrainingSetup(db, { goal: "strength" });
  assert.deepEqual((await trainingSetup(db)).routineSports, { warmup: { ride: true, run: true, swim: true }, stretching: { ride: false, run: true, swim: false } });
});

test("Today has them only for a healthy, active athlete whose pains are known", () => en(async () => {
  const db = createD1(); db.userId = 1;
  const state = (more = {}) => ({ status: "active", memories: [], ...more });
  const today = (options = {}) => todayRoutines(db, { plan: every, state: state(), checkin: null, ...options });
  // Not read is not the same as turned off.
  assert.equal(await today(), null);
  assert.equal(await today({ state: null }), null);
  await updateTrainingSetup(db, { goal: "strength" });
  assert.deepEqual(Object.keys(await today()), ["ride", "run"]);
  await updateTrainingSetup(db, { routineSports: { warmup: { ride: false, run: false }, stretching: { run: false, swim: true } } });
  const chosen = await today();
  assert.deepEqual([Object.keys(chosen.ride), Object.keys(chosen.swim), chosen.run], [["stretching"], ["stretching"], undefined]);
  for (const options of [{ checkin: "sick" }, { state: null, plan: [planned("strength")] }, { state: state({ status: "injured" }) }, { state: state({ status: "sick" }) }, { plan: [planned("strength")] }]) assert.deepEqual(await today(options), {});
  const sore = await today({ state: state({ memories: ["Bolí mě koleno"] }) });
  assert.ok(sore.ride.stretching.items.length >= 3);
}));

test("the gym preferences answer and save the choice", () => en(async () => {
  const db = createD1(); db.userId = 1;
  const url = new URL("https://aurin.health/app/api/gym/preferences");
  const call = async body => (await handleGymToolsApi(new Request(url, body ? { method: "POST", headers: { Origin: url.origin, "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}), { DB: db, USER_ID: 1 }, {}, url, { signedIn: true })).json();
  assert.deepEqual((await call()).routineSports, routineSports());
  const saved = await call({ routineSports: { warmup: { swim: true }, stretching: { run: "x" } }, warmup: false });
  assert.deepEqual([saved.routineSports.warmup.swim, saved.routineSports.stretching.run, saved.warmup], [true, true, false]);
  assert.equal((await call({ warmup: true })).routineSports.warmup.swim, true);
}));
