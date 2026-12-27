// The whole way of a missed gym session: Today's card, its button and its Undo, through the server's routes.
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { grantAiConsent } from "./helpers/consent.mjs";
import { ensureTenancy, scopedDb, signInEmailUser } from "../src/tenancy.js";
import { userSessionCookie } from "../src/dashboard-auth.js";
import { planValues, saveGymPlan } from "../src/gym-plan-store.js";
import { updateAthleteState } from "../src/athlete-state.js";
import worker from "../src/entrypoint.js";

const SAT = "2026-11-21", LEGS = ["Back Squat", "Barbell Romanian Deadlift", "Leg Press"], BACK = ["Lat Pulldown", "Seated Cable Row", "Pull-Up"], CHEST = ["Barbell Bench Press", "Incline Dumbbell Press", "Cable Fly"];

test("Saturday: back again, legs missed on Wednesday; the button trades them, Undo gives them back", async () => {
  mock.timers.enable({ apis: ["Date"], now: new Date(SAT + "T09:00:00Z") });
  try {
    globalThis.fetch = async () => new Response("{}", { status: 503 });
    const env = { DB: createD1(), OWNER_EMAIL: "owner@example.com", SESSION_SECRET: "s".repeat(40), CONNECTION_KEY: "k".repeat(40) };
    await ensureTenancy(env.DB, env);
    env.DB.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
    const user = await signInEmailUser(env.DB, env, "owner@example.com"), db = scopedDb(env.DB, user.id);
    grantAiConsent(env.DB, user.id);
    const plan = (date, planName, exercises, done = false) => saveGymPlan(db, date, planValues({ date, planName, rows: exercises.flatMap(e => [1, 2, 3].map(n => ["WORK", e, n, "40", "8", done ? "40" : "", done ? "8" : "", "", done ? "TRUE" : "FALSE", "", ""])) }));
    await plan("2026-11-16", "Chest", CHEST, true);
    await plan("2026-11-17", "Back", BACK, true);
    await plan("2026-11-18", "Legs", LEGS);
    await plan(SAT, "Back", BACK);
    await plan("2026-11-22", "Chest", CHEST);
    const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(";")[0], waiting = [];
    const call = async (path, body) => {
      const response = await worker.fetch(new Request("https://staging.example" + path, { method: body ? "POST" : "GET", headers: { Cookie: cookie, Origin: "https://staging.example", "Content-Type": "application/json", "X-App-Build": "9999", "X-Interface-Language": "en" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil: p => waiting.push(p) });
      const json = await response.json();
      assert.equal(response.status, 200, path + " " + JSON.stringify(json).slice(0, 200));
      await Promise.allSettled(waiting);
      return json;
    };
    const card = async () => (await call("/app/api/today")).missedWorkout;
    const m = await card();
    assert.equal(m?.text, "You had a workout for back on Tuesday and you have another today. Nothing for legs yet this week, and nothing planned.");
    assert.equal(m.advice, "Swap back for legs today?");
    assert.deepEqual([m.gymDate, m.suggest, m.eventId, m.replaces], ["2026-11-18", SAT, null, []]);

    // What the app's button sends (MissedWorkoutBlock.move), and its Undo.
    await call("/app/api/gym", { date: m.gymDate, action: "move", to: m.suggest });
    const title = async date => (await call("/app/api/gym?lite=1&date=" + date)).values[2][3];
    assert.equal(await title(SAT), "Legs");
    assert.equal(await card(), undefined);
    await call("/app/api/gym", { date: SAT, action: "move", to: m.gymDate, back: true });
    assert.equal(await title(SAT), "Back");
    assert.equal((await card())?.key, m.key);

    // Injured: nothing to catch up on.
    await updateAthleteState(db, { status: "injured" });
    assert.equal(await card(), undefined);
  } finally { mock.timers.reset(); }
});
