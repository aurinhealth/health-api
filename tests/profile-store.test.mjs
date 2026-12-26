// Two saves of the profile at once: neither may undo what the other changed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { grantAiConsent } from "./helpers/consent.mjs";
import { ensureTenancy, signInEmailUser, scopedDb } from "../src/tenancy.js";
import { userSessionCookie } from "../src/dashboard-auth.js";
import { updateProfile } from "../src/profile-store.js";
import { completeOnboarding } from "../src/onboarding.js";
import { saveSportChoice } from "../src/sport-choice.js";
import worker from "../src/entrypoint.js";

globalThis.fetch = async () => new Response("{}", { status: 503 });
const env = { DB: createD1(), OWNER_EMAIL: "owner@example.com", SESSION_SECRET: "s".repeat(40), CONNECTION_KEY: "k".repeat(40) };
await ensureTenancy(env.DB, env);
env.DB.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
const user = await signInEmailUser(env.DB, env, "owner@example.com");
grantAiConsent(env.DB, user.id);
const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(";")[0];
const set = profile => env.DB.sqlite.prepare("INSERT OR REPLACE INTO dashboard_profile VALUES(?,1,?)").run(user.id, JSON.stringify(profile));
const get = () => JSON.parse(env.DB.sqlite.prepare("SELECT profile_json FROM dashboard_profile WHERE user_id=? AND id=1").get(user.id).profile_json);
const post = body => worker.fetch(new Request("https://staging.example/app/api/profile", { method: "POST", headers: { Cookie: cookie, Origin: "https://staging.example", "Content-Type": "application/json", "X-App-Build": "9999" }, body: JSON.stringify(body) }), env, { waitUntil() {} });

// Runs other() right before the first whole-profile write, as a second phone would.
async function during(other, save) {
  const prepare = env.DB.prepare; let done = false;
  env.DB.prepare = function (sql) {
    if (!done && /^INSERT INTO dashboard_profile/.test(sql)) { done = true; other(); }
    return prepare.call(this, sql);
  };
  try { const result = await save(); assert.ok(done, "the other save ran in between"); return result; } finally { env.DB.prepare = prepare; }
}

test("a food added while an older save is on its way stays on the list", async () => {
  set({ goal: "maintain", height: 180, dietAvoid: ["milk"] });
  const response = await during(() => set({ goal: "maintain", height: 180, dietAvoid: ["milk", "peanuts"] }), () => post({ goal: "maintain", height: 181, dietAvoid: ["milk"] }));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).profile.dietAvoid, ["milk", "peanuts"]);
  assert.deepEqual([get().dietAvoid, get().height], [["milk", "peanuts"], 181]);
});

test("a pause in the middle of a save keeps the question about the list", async () => {
  set({ goal: "maintain", dietAvoid: ["milk"] });
  await during(() => set({ goal: "maintain", avoidAsk: true }), () => post({ goal: "maintain", dietAvoid: ["milk"] }));
  assert.deepEqual([get().dietAvoid, get().avoidAsk], [[], true]);
});

test("the profile route: an old copy takes nothing off the list, the list's own screen does", async () => {
  set({ goal: "maintain", dietAvoid: ["milk", "eggs"] });
  assert.equal((await post({ goal: "maintain", dietAvoid: [] })).status, 200);
  assert.deepEqual(get().dietAvoid, ["milk", "eggs"]);
  await post({ goal: "maintain", dietAvoid: ["eggs"], avoidChecked: true });
  assert.deepEqual(get().dietAvoid, ["eggs"]);
});

test("the setup and a sport turned off keep a food added meanwhile", async () => {
  const own = { ...env, DB: scopedDb(env.DB, user.id), USER_ID: user.id };
  set({ goal: "maintain", dietAvoid: ["milk"] });
  await during(() => set({ goal: "maintain", dietAvoid: ["milk", "peanuts"] }), () => completeOnboarding(own, { profile: { sex: "male", age: 30, height: 180, goal: "maintain" }, weightKg: 80, training: {} }));
  assert.deepEqual([get().dietAvoid, get().height], [["milk", "peanuts"], 180]);
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE user_id=? AND data_type='weight'").get(user.id).n, 1);
  await during(() => set({ ...get(), dietAvoid: ["milk", "peanuts", "soy"] }), () => saveSportChoice(own.DB, user.id, "swim", false));
  assert.deepEqual(get().dietAvoid, ["milk", "peanuts", "soy"]);
  assert.ok(!get().sports.includes("swim"));
});

test("a setup whose profile can't be saved isn't marked as done", async () => {
  const own = { ...env, DB: scopedDb(env.DB, user.id), USER_ID: user.id }, prepare = env.DB.prepare;
  env.DB.sqlite.prepare("UPDATE user_setup SET completed_at=NULL WHERE user_id=?").run(user.id);
  env.DB.prepare = function (sql) { if (/^INSERT INTO dashboard_profile/.test(sql)) throw new Error("D1 is down"); return prepare.call(this, sql); };
  await assert.rejects(completeOnboarding(own, { profile: { sex: "male", age: 30, height: 180, goal: "maintain" }, weightKg: 80, training: {} }));
  env.DB.prepare = prepare;
  assert.equal(env.DB.sqlite.prepare("SELECT completed_at c FROM user_setup WHERE user_id=?").get(user.id).c, null);
});

test("a new user's first save and a change that is not needed", async () => {
  env.DB.sqlite.prepare("DELETE FROM dashboard_profile WHERE user_id=? AND id=1").run(user.id);
  assert.equal(await updateProfile(env.DB, user.id, () => null), null);
  assert.deepEqual(await updateProfile(env.DB, user.id, saved => ({ first: saved === null })), { first: true });
  assert.deepEqual(get(), { first: true });
});

test("a row that changes at every try ends with an error, never with an overwrite", async () => {
  let n = 0;
  await assert.rejects(updateProfile(env.DB, user.id, saved => { set({ n: ++n }); return { ...saved, mine: true }; }), /nepodařilo uložit|couldn't be saved/);
  assert.deepEqual(get(), { n: 5 });
});

test("a short food question without a screen tells the coach that the list is missing", async () => {
  set({ goal: "maintain", avoidAsk: true });
  const own = { ...env, OPENAI_API_KEY: "test" }, bodies = [], fetchBefore = globalThis.fetch;
  globalThis.fetch = async (url, init) => { if (String(url).includes("openai")) bodies.push(String(init?.body || "")); return new Response("{}", { status: 503 }); };
  try {
    const response = await worker.fetch(new Request("https://staging.example/app/api/assistant", { method: "POST", headers: { Cookie: cookie, Origin: "https://staging.example", "Content-Type": "application/json", "X-App-Build": "9999" }, body: JSON.stringify({ message: "Tip na svačinu" }) }), own, { waitUntil() {} });
    await response.text();
  } finally { globalThis.fetch = fetchBefore; }
  assert.ok(bodies.some(b => b.replace(/\\/g, "").includes('"avoidUnknown":true')), "sent to the model: " + bodies.length);
});
