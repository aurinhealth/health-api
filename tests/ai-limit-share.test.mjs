import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { aiLimitShare, aiGroup, inFreeWeek } from "../src/ai-limit-share.js";
import { aiAllowance, assertAiAllowance, ensureAiUsage } from "../src/ai-usage.js";
import { COACH_CHAT_FEATURE } from "../src/ai-usage.js";
import { coachAllowance } from "../src/coach-allowance.js";
import { ensureStoreColumns } from "../src/app-store.js";
import { localToday } from "../src/user-time.js";
import { batchingD1 } from "../src/d1-batch.js";
import { ensureCoachPacks } from "../src/coach-packs.js";
import { timed } from "../src/request-timing.js";

const LIMITS = { AI_MONTHLY_LIMIT_USD: "6", AI_DAILY_LIMIT_USD: "1", COACH_WEEKLY_MESSAGES: "30", AI_UNPAID_LIMIT_SHARE: "0.5" };
const future = new Date(Date.now() + 30 * 86400000).toISOString();

async function account({ plan = null, environment = "Production", trial = 0, until = future, ...extra } = {}) {
  const raw = createD1();
  await ensureStoreColumns(raw);
  if (plan) raw.sqlite.prepare("INSERT INTO subscriptions (user_id, plan, valid_until, store_environment, free_trial) VALUES (7, ?, ?, ?, ?)").run(plan, until, environment, trial);
  return { ...LIMITS, DB: scopedDb(raw, 7), USER_ID: 7, ...extra };
}

test("without a purchase (the pilot) every limit is half: 15 messages, 0.5 USD a day, 3 USD a month", async () => {
  const env = await account();
  assert.equal(await aiLimitShare(env), 0.5);
  assert.equal((await coachAllowance(env)).limit, 15);
  const allowance = await aiAllowance(env);
  assert.deepEqual([allowance.limitUsd, allowance.monthLimitUsd], [0.5, 3]);
});

test("a paid Production subscription gets the whole limits", async () => {
  const env = await account({ plan: "ai" });
  assert.equal(await aiGroup(env), "paid");
  assert.equal((await coachAllowance(env)).limit, 30);
  const allowance = await aiAllowance(env);
  assert.deepEqual([allowance.limitUsd, allowance.monthLimitUsd], [1, 6]);
});

test("the free week, a TestFlight (Sandbox) purchase and an expired one stay at half", async () => {
  for (const options of [{ plan: "ai", trial: 1 }, { plan: "ai", environment: "Sandbox" }, { plan: "ai", until: new Date(Date.now() - 1000).toISOString() }, { plan: "free" }]) {
    assert.equal(await aiLimitShare(await account(options)), 0.5, JSON.stringify(options));
  }
});

test("unset share: everyone has the whole limits; the owner has a paying account's whatever it bought, none on the test server", async () => {
  assert.equal(await aiLimitShare(await account({ AI_UNPAID_LIMIT_SHARE: "" })), 1);
  assert.equal(await aiLimitShare(await account({ AI_UNPAID_LIMIT_SHARE: "nonsense" })), 1);
  const owner = await account({ USER_IS_OWNER: true });
  assert.equal(await aiLimitShare(owner), 1, "the owner without a purchase: whole (Petr 2026-11-25)");
  assert.equal((await coachAllowance(owner)).limit, 30);
  assert.equal((await coachAllowance(await account({ plan: "ai", environment: "Sandbox", USER_IS_OWNER: true }))).limit, 30, "a TestFlight purchase: whole too");
  assert.equal((await coachAllowance(await account({ plan: "ai", USER_IS_OWNER: true }))).limit, 30, "a paid Pro: whole");
  assert.equal(await coachAllowance(await account({ USER_IS_OWNER: true, ENVIRONMENT: "staging" })), null);
});

test("the owner's spending is a group of its own and the coach evaluation a job of the server; the limits are a paying account's", async () => {
  const owner = await account({ plan: "ai", environment: "Sandbox", USER_IS_OWNER: true });
  assert.equal(await aiGroup(owner), "owner");
  assert.equal(await aiLimitShare(owner), 1, "a TestFlight purchase: whole, unlike the testers");
  assert.equal(await aiGroup(await account({ plan: "ai", USER_IS_OWNER: true, COACH_EVAL: true })), "system");
  assert.equal(await aiGroup(await account({ plan: "ai", environment: "Sandbox" })), "testflight");
});

test("the halved month stops AI at 3 USD", async () => {
  const env = await account();
  await ensureAiUsage(env.DB);
  env.DB.prepare("INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) VALUES (7, ?, 'assistant', 'gpt-6-sol', 3)").bind(localToday()).run();
  await assert.rejects(assertAiAllowance(env, "assistant"), error => error.status === 429);
  await assert.doesNotReject(assertAiAllowance(await account({ plan: "ai" }), "assistant"));
  // The check of the answer that reached the limit still runs (coach-checker.js).
  await assert.doesNotReject(assertAiAllowance(env, "coach-check"));
});

test("coach message packs are not offered in the free week: the chat locks when it ends unpaid", async () => {
  assert.equal(await inFreeWeek(await account({ plan: "ai", trial: 1 })), true);
  assert.equal(await inFreeWeek(await account({ plan: "ai" })), false);
  assert.equal(await inFreeWeek(await account()), false);
  assert.equal(await inFreeWeek(await account({ plan: "ai", trial: 1, USER_IS_OWNER: true })), true, "the owner too");
});

test("the profile's AI allowance of an account without a purchase takes two trips to the central database", async () => {
  const raw = createD1();
  await ensureStoreColumns(raw);
  await ensureAiUsage(raw);
  await ensureCoachPacks(raw);
  raw.sqlite.exec("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT, created_at TEXT); INSERT OR REPLACE INTO users(id, email, created_at) VALUES (7, 'a@example.com', '2026-01-01 00:00:00')");
  const db = batchingD1(raw);
  const opened = () => timed(async store => { await aiAllowance({ ...LIMITS, DB: scopedDb(db, 7), RAW_DB: db, USER_ID: 7 }); return store; });
  await opened(); // the first one of a Worker copy also checks the tables
  const work = await opened();
  assert.ok(work.trips <= 2, `trips: ${work.trips}`);
});

test("the App Review account keeps its fixed 2 USD cap; a bought pack never raises it (B4)", async () => {
  const raw = createD1();
  await ensureStoreColumns(raw);
  await ensureCoachPacks(raw);
  await ensureAiUsage(raw);
  raw.sqlite.prepare("INSERT INTO subscriptions (user_id, plan, valid_until, store_environment, free_trial) VALUES (7, 'ai', ?, 'Production', 0)").run(future);
  // A counted pack: without the fix its raise would lift even the review cap well past 2 USD.
  raw.sqlite.prepare("INSERT INTO coach_pack_purchases (transaction_id, user_id, product_id, messages, counted, store_environment, price, currency, purchased_at) VALUES ('t1', 7, 'p', 100, 1, 'Production', 1, 'CZK', ?)").run(new Date().toISOString());
  raw.sqlite.prepare("INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) VALUES (7, ?, 'assistant', 'gpt-6-sol', 4)").run(localToday());
  const base = { ...LIMITS, DB: scopedDb(raw, 7), USER_ID: 7 };
  const review = { ...base, APP_REVIEW_EMAIL: "review@example.com", USER_EMAIL: "review@example.com" };
  await assert.rejects(assertAiAllowance(review, COACH_CHAT_FEATURE), e => e.status === 429, "the pack does not lift the review account past its 2 USD cap");
  await assert.doesNotReject(assertAiAllowance(base, COACH_CHAT_FEATURE), "a normal account's pack still raises its cap");
});
