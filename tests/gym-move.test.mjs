import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { handleGymPlanApi } from "../src/routes-gym.js";
import { readGymPlan, planValues, saveGymPlan, cancelGymPlan } from "../src/gym-plan-store.js";
import { localToday } from "../src/user-time.js";
import { shiftDate } from "../src/dashboard-shared.js";

const ORIGIN = "https://aurin.health";
function setup() {
  const raw = createD1();
  return { raw, env: { DB: scopedDb(raw, 1), USER_ID: 1 } };
}
async function move(env, date, to) {
  const url = new URL(ORIGIN + "/app/api/gym");
  const request = new Request(url, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ date, action: "move", to }) });
  const response = await handleGymPlanApi(request, env, {}, url, { signedIn: true }, {});
  return { status: response.status, body: await response.json() };
}
const plan = (date, name = "Upper Body") => planValues({ date, planName: name, rows: [
  ["WORK", "Bench press", "1", "60", "8", "", "", "", "FALSE", "", ""],
  ["WORK", "Bench press", "2", "60", "8", "", "", "", "FALSE", "", ""]
] });

test("a gym plan moves onto a day whose own plan was cancelled", async () => {
  const { env } = setup(), today = localToday(), friday = shiftDate(today, 1);
  await saveGymPlan(env.DB, today, plan(today));
  await saveGymPlan(env.DB, friday, plan(friday, "Legs"));
  await cancelGymPlan(env.DB, friday);
  const r = await move(env, today, friday);
  assert.equal(r.status, 200);
  const moved = await readGymPlan(env.DB, friday);
  assert.equal(moved.stored, true);
  assert.equal(moved.cancelled, false);
  assert.equal(moved.values[2][3], "Upper Body");
  assert.equal((await readGymPlan(env.DB, today)).stored, false);
});

test("a weight left in a set that was not done does not hold the plan back", async () => {
  const { env } = setup(), today = localToday(), friday = shiftDate(today, 1);
  const values = plan(today);
  values[7][5] = "60";
  await saveGymPlan(env.DB, today, values);
  assert.equal((await move(env, today, friday)).status, 200);
});

test("a plan with a done set, or a day with its own plan, says why it stays", async () => {
  const { env } = setup(), today = localToday(), friday = shiftDate(today, 1), saturday = shiftDate(today, 2);
  const done = plan(today);
  done[7][5] = "60"; done[7][6] = "8"; done[7][8] = "TRUE";
  await saveGymPlan(env.DB, today, done);
  const logged = await move(env, today, friday);
  assert.equal(logged.status, 409);
  assert.match(logged.body.message, /logged sets|zapsané série/);

  await saveGymPlan(env.DB, friday, plan(friday, "Legs"));
  await saveGymPlan(env.DB, saturday, plan(saturday, "Pull"));
  const taken = await move(env, friday, saturday);
  assert.equal(taken.status, 409);
  assert.match(taken.body.message, /own gym plan|vlastní gym plán/);

  // A cancelled plan with logged sets keeps its results: the day is not free.
  const sunday = shiftDate(today, 3), kept = plan(sunday, "Push");
  kept[7][5] = "60"; kept[7][6] = "8"; kept[7][8] = "TRUE";
  await saveGymPlan(env.DB, sunday, kept);
  await cancelGymPlan(env.DB, sunday);
  assert.equal((await move(env, friday, sunday)).status, 409);
});

test("the day's strength event moves with the gym plan, so nothing stays behind as missed", async () => {
  const { storeLocalEvent } = await import("../src/local-workouts.js");
  const { raw, env } = setup(), today = localToday(), friday = shiftDate(today, 1);
  raw.sqlite.exec((await import("node:fs")).readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  await saveGymPlan(env.DB, today, plan(today));
  await storeLocalEvent(env.DB, { external_id: "health-strength-" + today, category: "WORKOUT", type: "WeightTraining", name: "Strength — Upper Body", start_date_local: today + "T00:00:00" });
  assert.equal((await move(env, today, friday)).status, 200);
  const rows = (await env.DB.prepare("SELECT start_time FROM health_datapoints WHERE user_id=? AND data_type='planned-workout'").bind(1).all()).results;
  assert.equal(rows.length, 1);
  assert.equal(String(rows[0].start_time).slice(0, 10), friday);
});

test("the undo of a missed gym session's move puts it back on its past day, only with back", async () => {
  const { env } = setup(), today = localToday(), yesterday = shiftDate(today, -1);
  await saveGymPlan(env.DB, today, plan(today));
  const url = new URL(ORIGIN + "/app/api/gym");
  const post = async body => (await handleGymPlanApi(new Request(url, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, {}, url, { signedIn: true }, {})).status;
  assert.equal(await post({ date: today, action: "move", to: yesterday }), 400);
  assert.equal(await post({ date: today, action: "move", to: yesterday, back: true }), 200);
  assert.equal((await readGymPlan(env.DB, yesterday)).stored, true);
  assert.equal(await post({ date: yesterday, action: "move", to: shiftDate(today, -9), back: true }), 400);
});

test("move with overwrite replaces an unlogged target gym plan and its strength event, while protecting logged sets", async () => {
  const { storeLocalEvent } = await import("../src/local-workouts.js");
  const { raw, env } = setup(), today = localToday(), friday = shiftDate(today, 1), sunday = shiftDate(today, 3);
  raw.sqlite.exec((await import("node:fs")).readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));

  await saveGymPlan(env.DB, friday, plan(friday, "Pull: záda"));
  await storeLocalEvent(env.DB, { external_id: "health-strength-" + friday, category: "WORKOUT", type: "WeightTraining", name: "Pull: záda", start_date_local: friday + "T00:00:00" });
  await saveGymPlan(env.DB, sunday, plan(sunday, "Push: prsa"));
  await storeLocalEvent(env.DB, { external_id: "health-strength-" + sunday, category: "WORKOUT", type: "WeightTraining", name: "Push: prsa", start_date_local: sunday + "T00:00:00" });

  const url = new URL(ORIGIN + "/app/api/gym");
  const post = async body => {
    const res = await handleGymPlanApi(new Request(url, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, {}, url, { signedIn: true }, {});
    return { status: res.status, body: await res.json() };
  };

  // Without overwrite -> 409
  assert.equal((await post({ date: friday, action: "move", to: sunday })).status, 409);

  // With overwrite -> 200, target plan replaced, uncancelled, old target event removed
  const res = await post({ date: friday, action: "move", to: sunday, overwrite: true });
  assert.equal(res.status, 200);
  const moved = await readGymPlan(env.DB, sunday);
  assert.equal(moved.stored, true);
  assert.equal(moved.cancelled, false);
  assert.equal(moved.values[2][3], "Pull: záda");
  assert.equal((await readGymPlan(env.DB, friday)).stored, false);
  const events = (await env.DB.prepare("SELECT external_id, start_time, payload_json FROM health_datapoints WHERE user_id=? AND data_type='planned-workout'").bind(1).all()).results;
  assert.equal(events.length, 1);
  assert.equal(JSON.parse(events[0].payload_json).name, "Pull: záda");
  assert.equal(String(events[0].start_time).slice(0, 10), sunday);

  // Overwriting onto a target with logged sets is still rejected (409)
  const loggedDay = shiftDate(today, 4);
  const loggedPlan = plan(loggedDay, "Legs");
  loggedPlan[7][5] = "80"; loggedPlan[7][6] = "6"; loggedPlan[7][8] = "TRUE";
  await saveGymPlan(env.DB, loggedDay, loggedPlan);
  const blocked = await post({ date: sunday, action: "move", to: loggedDay, overwrite: true });
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /logged|zapsan/i);
});

async function swap(env, date, to) {
  const url = new URL(ORIGIN + "/app/api/gym");
  const request = new Request(url, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ date, action: "swap", to }) });
  const response = await handleGymPlanApi(request, env, {}, url, { signedIn: true }, {});
  return { status: response.status, body: await response.json() };
}

test("two gym days trade their plans, each dated for its new day", async () => {
  const { env } = setup(), today = localToday(), next = shiftDate(today, 2);
  await saveGymPlan(env.DB, today, plan(today, "Upper Body"));
  await saveGymPlan(env.DB, next, plan(next, "Legs"));
  const r = await swap(env, today, next);
  assert.equal(r.status, 200);
  assert.equal(r.body.swapped, true);
  const a = await readGymPlan(env.DB, today), b = await readGymPlan(env.DB, next);
  assert.equal(a.values[2][3], "Legs");
  assert.equal(a.values[2][1], today);
  assert.equal(b.values[2][3], "Upper Body");
  assert.equal(b.values[2][1], next);
});

test("a swap onto a day without a plan is a plain move", async () => {
  const { env } = setup(), today = localToday(), next = shiftDate(today, 1);
  await saveGymPlan(env.DB, today, plan(today));
  const r = await swap(env, today, next);
  assert.equal(r.status, 200);
  assert.equal((await readGymPlan(env.DB, next)).values[2][3], "Upper Body");
  assert.equal((await readGymPlan(env.DB, today)).stored, false);
});

test("a swap keeps both plans when one has logged sets", async () => {
  const { env } = setup(), today = localToday(), next = shiftDate(today, 1);
  const done = plan(next, "Legs"); done[7][8] = "TRUE"; done[7][6] = "8";
  await saveGymPlan(env.DB, today, plan(today));
  await saveGymPlan(env.DB, next, done);
  const r = await swap(env, today, next);
  assert.equal(r.status, 409);
  assert.equal((await readGymPlan(env.DB, today)).values[2][3], "Upper Body");
  assert.equal((await readGymPlan(env.DB, next)).values[2][3], "Legs");
});

test("a past day cannot be swapped", async () => {
  const { env } = setup(), today = localToday(), past = shiftDate(today, -1);
  await saveGymPlan(env.DB, past, plan(past));
  await saveGymPlan(env.DB, today, plan(today, "Legs"));
  assert.equal((await swap(env, past, today)).status, 400);
});

test("a swap with the plan only on the other day brings it to this day", async () => {
  const { env } = setup(), today = localToday(), next = shiftDate(today, 1);
  await saveGymPlan(env.DB, next, plan(next, "Legs"));
  const r = await swap(env, today, next);
  assert.equal(r.status, 200);
  assert.equal((await readGymPlan(env.DB, today)).values[2][3], "Legs");
  assert.equal((await readGymPlan(env.DB, next)).stored, false);
});

test("a swap of two strength events with one plan leaves the plan on its workout's new day", async () => {
  const { storeLocalEvent } = await import("../src/local-workouts.js");
  const { raw, env } = setup(), today = localToday(), next = shiftDate(today, 1);
  raw.sqlite.exec((await import("node:fs")).readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  await saveGymPlan(env.DB, today, plan(today, "Upper Body"));
  await storeLocalEvent(env.DB, { external_id: "health-strength-" + today, category: "WORKOUT", type: "WeightTraining", name: "Strength — Upper Body", start_date_local: today + "T00:00:00" });
  await storeLocalEvent(env.DB, { external_id: "health-strength-" + next, category: "WORKOUT", type: "WeightTraining", name: "Strength — Legs", start_date_local: next + "T00:00:00" });
  assert.equal((await swap(env, today, next)).status, 200);
  // The Upper Body workout now sits on next, and so do its exercises.
  assert.equal((await readGymPlan(env.DB, next)).values[2][3], "Upper Body");
  assert.equal((await readGymPlan(env.DB, today)).stored, false);
});
