// What every AI answer cost, per user and day, and a monthly limit per user.
// Every model call goes through callOpenAI (coach-assistant.js), which holds
// a slot with the call's most possible cost while it runs, checks the limit
// and records the real cost after. The monthly limit is the
// user's AI budget, one for every account that bought Pro and a small one for the rest
// (aiMonthlyLimitUsd), with a weekly part of it (aiWeeklyLimitUsd) so a heavy
// week does not lock the rest of the month. AI_DAILY_LIMIT_USD
// guards the AI around the coach (food, plans, reviews) against abuse (a script,
// a loop); the coach chat is not in it, its messages get their own allowance.
// 0 in either turns AI off for everyone. The owner has a paying account's
// limits on the live server whatever it bought (aiPlan) and none on the test server, where the coach
// evaluation runs as the owner (the day's brake caps it there). The App Review
// account (APP_REVIEW_EMAIL) never gets more than REVIEW_AI_MONTHLY_LIMIT_USD.
// The messages name no amount: the user is told when it resets, not what it costs.
// Days and months are the account's own (limitToday, user-time.js), not the
// zone a single request names.
import { L } from './lang.js';
import { limitDayStartUtc, limitToday } from "./user-time.js";
import { isReviewAccount, REVIEW_AI_MONTHLY_LIMIT_USD } from "./app-review.js";
import { aiLimitShare, aiPlan } from "./ai-limit-share.js";
import { mondayOfDate } from "./dashboard-shared.js";
import { addAiSpend } from "./ai-total.js";
import { ownerUnlimited } from "./staging.js";
import { packMessagesLeft } from "./coach-packs.js";
import { COACH_CHAT_FEATURE, COACH_CHECK_FEATURE } from "./ai-features.js";

const n = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// Prices in USD per 1M tokens (input, cached input, output). Input the model
// has seen in the last few minutes with the same beginning is cached by OpenAI
// and billed at the cached price (usage.input_tokens_details.cached_tokens).
// Writing input into that cache costs more than plain input on the gpt-6
// models (usage.input_tokens_details.cache_write_tokens, not part of
// cached_tokens): CACHE_WRITE_FACTOR times the input price for the default
// 30-minute cache (no ttl is set; the coach chat marks its own breakpoints,
// callOpenAI cacheBreakpoints).
// The model of the coach and every complex task (complexModel, coach-assistant.js),
// and the price an unknown model is counted at.
export const DEFAULT_MODEL = "gpt-6.2-sol";
export const MODEL_PRICES = { "gpt-6-luna": [0.10, 0.01, 0.50], "gpt-6-sol": [2, 0.20, 10], "gpt-6.1-sol": [2, 0.10, 10], "gpt-6.2-sol": [2, 0.10, 10], "gpt-6-astra": [10, 1, 50], "claude-haiku-5-5": [0.10, 0.01, 0.50], "claude-sonnet-5-5": [2, 0.10, 10] };
export const CACHE_WRITE_FACTOR = 1.25;
// Each web search the model runs is billed on top of the tokens (10 USD per 1,000 calls).
export const WEB_SEARCH_USD = 0.01;
export const cachedTokens = usage => Math.min(n(usage?.input_tokens_details?.cached_tokens) || 0, n(usage?.input_tokens) || 0);
export const cacheWriteTokens = usage => Math.max(0, Math.min(n(usage?.input_tokens_details?.cache_write_tokens) || 0, (n(usage?.input_tokens) || 0) - cachedTokens(usage)));
export function usageCost(model, usage, webSearches = 0) {
  const key = Object.keys(MODEL_PRICES).sort((a, b) => b.length - a.length).find(k => String(model || "").startsWith(k));
  if (!key || !usage) return null;
  const [i, c, o] = MODEL_PRICES[key], cached = cachedTokens(usage), written = cacheWriteTokens(usage);
  return Math.round((((n(usage.input_tokens) || 0) - cached - written) * i + written * i * CACHE_WRITE_FACTOR + cached * c + (n(usage.output_tokens) || 0) * o + (n(webSearches) || 0) * WEB_SEARCH_USD * 1e6) / 1e6 * 1e5) / 1e5;
}

export { ownerUnlimited };

// share: the part of the limits the account gets (aiLimitShare, ai-limit-share.js).
export function aiDailyLimitUsd(env, share = 1) {
  if (ownerUnlimited(env)) return null;
  const limit = n(env.AI_DAILY_LIMIT_USD);
  return limit != null && limit >= 0 ? limit * share : null;
}

// The monthly brake by plan (aiPlan, ai-limit-share.js): AI_MONTHLY_LIMIT_USD
// every account that bought Pro, whatever the plan (Petr 2026-11-16: the same
// for all who pay; the morning report weighs spending against what Pro brings
// in), AI_UNPAID_LIMIT_USD
// an account that has not bought Pro, the free week as one period (1.25).
// Unset, the unpaid one is the monthly one times share.
export const DEFAULT_AI_MONTHLY_LIMIT_USD = 5;
export function aiMonthlyLimitUsd(env, share = 1, plan = null) {
  if (ownerUnlimited(env)) return null;
  const limit = n(env.AI_MONTHLY_LIMIT_USD), full = limit != null && limit >= 0 ? limit : DEFAULT_AI_MONTHLY_LIMIT_USD;
  const own = plan === "unpaid" ? n(env.AI_UNPAID_LIMIT_USD) : null;
  const base = own != null && own >= 0 ? Math.min(own, full) : full * share;
  // The App Review demo account gets a small fixed budget (app-review.js).
  return isReviewAccount(env) ? Math.min(base, REVIEW_AI_MONTHLY_LIMIT_USD) : base;
}

// A paid plan's week (Monday to Sunday, the account's days) may use
// AI_WEEK_SHARE of its month: a little over a quarter, so an uneven month
// fits, while one heavy week waits until Monday, not the 1st. The free week
// and the other unpaid accounts have no weekly part (their brake is small).
export const AI_WEEK_SHARE = 0.3;
export function aiWeeklyLimitUsd(monthLimit, plan) {
  return monthLimit != null && plan === "paid" ? Math.round(monthLimit * AI_WEEK_SHARE * 1e5) / 1e5 : null;
}

const tracked = env => Boolean(env?.DB && Number(env.USER_ID) > 0);

const withCachedColumn = new WeakSet();
export async function ensureAiUsage(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS ai_usage (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, day TEXT NOT NULL, feature TEXT, model TEXT, input_tokens INTEGER, output_tokens INTEGER, cost_usd REAL, cached_tokens INTEGER, cache_write_tokens INTEGER)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS ai_usage_user_day ON ai_usage(user_id, day)").run();
  if (!withCachedColumn.has(db)) {
    await db.prepare("ALTER TABLE ai_usage ADD COLUMN cached_tokens INTEGER").run().catch(() => { /* already there */ });
    await db.prepare("ALTER TABLE ai_usage ADD COLUMN cache_write_tokens INTEGER").run().catch(() => { /* already there */ });
    withCachedColumn.add(db);
  }
}

// The coach chat, which the daily guard does not cover.
export { COACH_CHAT_FEATURE };
// What a new account took over from a deleted one of the same person
// (ai-limit-memory.js): rows of this model; the rest of the month's spending
// sits on the 1st under CARRIED_MONTH_FEATURE, which the daily guard leaves out.
export const CARRIED_MODEL = "carried-over";
export const CARRIED_MONTH_FEATURE = "carried-over-month";

// Today's spending under the daily guard: everything but the coach chat (and a
// carried-over month).
// A running call counts at its reservation (claimAiSlot); exceptId leaves one
// row out, the call that is asking.
export async function aiSpentToday(env, { exceptId = 0 } = {}) {
  if (!tracked(env)) return 0;
  await ensureAiUsage(env.DB);
  const row = await env.DB.prepare("SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM ai_usage WHERE user_id = ? AND day = ? AND COALESCE(feature, '') NOT IN (?, ?, ?) AND id != ?").bind(env.USER_ID, await limitToday(env), COACH_CHAT_FEATURE, COACH_CHECK_FEATURE, CARRIED_MONTH_FEATURE, Number(exceptId) || 0).first();
  return Math.round(Number(row?.spent || 0) * 1e5) / 1e5;
}

// Everything the account's AI cost in a UTC day (YYYY-MM-DD, by the rows'
// created_at, the days of the group brakes), the coach chat included and
// running calls at their reservation, but nothing carried over from a deleted
// account: its share of its group (ai-total.js). exceptId as above.
export async function aiSpentUtcDay(env, day, { exceptId = 0 } = {}) {
  if (!tracked(env)) return 0;
  await ensureAiUsage(env.DB);
  const shift = days => new Date(Date.parse(`${day}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
  // The account's own days lie within a day of UTC; they keep the index in use.
  const row = await env.DB.prepare("SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM ai_usage WHERE user_id = ? AND day >= ? AND day <= ? AND created_at >= ? AND created_at < ? AND COALESCE(model, '') != ? AND COALESCE(feature, '') != ? AND id != ?")
    .bind(env.USER_ID, shift(-1), shift(1), day, shift(1), CARRIED_MODEL, CARRIED_MONTH_FEATURE, Number(exceptId) || 0).first();
  return Math.round(Number(row?.spent || 0) * 1e5) / 1e5;
}

// The first day the monthly cap counts. since: an earlier first day (the free
// week that began last month, aiPlan).
const monthFrom = (today, since) => { const first = today.slice(0, 7) + "-01"; return since && since < first ? since : first; };
// The first day the weekly cap counts. since: a later first day than Monday
// (the plan's newest paid record, aiPlan).
const weekFrom = (today, since) => { const monday = mondayOfDate(today); return since && since > monday ? since : monday; };

export async function aiSpentThisMonth(env, { exceptId = 0, since = null } = {}) {
  if (!tracked(env)) return 0;
  await ensureAiUsage(env.DB);
  const today = await limitToday(env), from = monthFrom(today, since);
  const row = await env.DB.prepare("SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM ai_usage WHERE user_id = ? AND day >= ? AND day <= ? AND id != ?").bind(env.USER_ID, from, today.slice(0, 7) + "-31", Number(exceptId) || 0).first();
  return Math.round(Number(row?.spent || 0) * 1e5) / 1e5;
}

// Everything the account's AI cost since Monday (its own days), the coach chat
// included; since as in weekFrom.
export async function aiSpentThisWeek(env, { exceptId = 0, since = null } = {}) {
  if (!tracked(env)) return 0;
  await ensureAiUsage(env.DB);
  const today = await limitToday(env), from = weekFrom(today, since);
  const row = await env.DB.prepare("SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM ai_usage WHERE user_id = ? AND day >= ? AND day <= ? AND id != ?").bind(env.USER_ID, from, today, Number(exceptId) || 0).first();
  return Math.round(Number(row?.spent || 0) * 1e5) / 1e5;
}

export async function aiAllowance(env) {
  // Today's spending doesn't wait for the plan; the month's does (since).
  const [share, plan, spentUsd, monthSpentUsd] = await Promise.all([aiLimitShare(env), aiPlan(env), aiSpentToday(env),
    aiPlan(env).then(({ since }) => aiSpentThisMonth(env, { since }))]);
  return { spentUsd, limitUsd: aiDailyLimitUsd(env, share), monthSpentUsd, monthLimitUsd: aiMonthlyLimitUsd(env, share, plan.plan) };
}

// Throws before a model call once this month's, this week's or today's
// spending reached its limit; the daily one does not stop the coach chat. exceptId: the asking
// call's own slot, whose reservation does not count against itself.
export async function assertAiAllowance(env, feature = null, { exceptId = 0 } = {}) {
  // The check of a coach answer (coach-checker.js) is safety: the athlete's own limits never
  // stop it, or the answer that just reached the limit would go out unchecked. The group brake still holds.
  if (!tracked(env) || feature === COACH_CHECK_FEATURE) return;
  const [share, plan] = await Promise.all([aiLimitShare(env), aiPlan(env)]);
  const monthLimit = aiMonthlyLimitUsd(env, share, plan.plan), weekLimit = aiWeeklyLimitUsd(monthLimit, plan.plan), dayLimit = feature === COACH_CHAT_FEATURE ? null : aiDailyLimitUsd(env, share);
  if (monthLimit == null && dayLimit == null) return;
  if (monthLimit === 0 || dayLimit === 0) throw limitError(L("AI funkce nejsou pro tento účet zapnuté.", "AI features aren't enabled for this account."));
  // A failed read of the log does not cost the user the answer.
  const failed = error => { console.error("AI usage read failed", error?.message || error); return 0; };
  const [monthSpent, weekSpent, daySpent] = await Promise.all([monthLimit == null ? 0 : aiSpentThisMonth(env, { exceptId, since: plan.since }).catch(failed), weekLimit == null ? 0 : aiSpentThisWeek(env, { exceptId, since: plan.paidSince }).catch(failed), dayLimit == null ? 0 : aiSpentToday(env, { exceptId }).catch(failed)]);
  // The App Review account keeps its small fixed budget: bought packs (a Sandbox pack counts for it) never raise its cap (B4).
  const today = await limitToday(env), month = monthFrom(today, plan.since), week = weekFrom(today, plan.paidSince), raise = from => isReviewAccount(env) ? 0 : packRaise(env, from);
  if (monthLimit != null && monthSpent >= monthLimit && monthSpent >= monthLimit + await raise(month)) throw limitError(await monthLimitMessage(env));
  if (weekLimit != null && weekSpent >= weekLimit && weekSpent >= weekLimit + await raise(week < month ? week : month)) throw limitError(L("Tento týden jsi vyčerpal týdenní limit AI. Kouč a AI funkce budou zase k dispozici v pondělí.", "You've used this week's AI allowance. The coach and AI features are back on Monday."));
  if (dayLimit != null && daySpent >= dayLimit) throw limitError(L("Pro dnešek toho bylo s AI hodně. Pokračovat můžeš zítra.", "That's a lot of AI for today. You can carry on tomorrow."));
}

// Bought coach messages (coach-packs.js) never stop at the monthly or weekly cap: each
// rises by PACK_NET_USD_PER_MESSAGE for every bought message still left and
// every one used since from (coach_messages kind 'pack'), so it does not
// shrink as they are used: the month's first day, for the weekly cap its Monday
// when the week began in the month before. 0.05 USD keeps a margin under what the 100 pack
// nets (0.064 USD after Apple's 15 % and 21 % VAT) for a higher VAT, Apple's
// 30 % or a weaker koruna. Read only once the plain cap is reached; a failed
// read raises nothing.
export const PACK_NET_USD_PER_MESSAGE = 0.05;
async function packRaise(env, from) {
  const start = await limitDayStartUtc(env, from);
  const failed = error => { console.error("Coach packs read failed", error?.message || error); return 0; };
  const [left, used] = await Promise.all([
    packMessagesLeft(env).catch(failed),
    env.DB.prepare("SELECT COUNT(*) AS n FROM coach_messages WHERE user_id = ? AND kind = 'pack' AND created_at >= ?").bind(env.USER_ID, start).first().then(r => Number(r?.n) || 0).catch(failed)
  ]);
  return (left + used) * PACK_NET_USD_PER_MESSAGE;
}

// Why and until when: the month's AI allowance is used up, back on 1 December
// (the cap ends with the account's month). No amount.
async function monthLimitMessage(env) {
  const [y, m] = (await limitToday(env)).slice(0, 7).split("-").map(Number);
  const next = new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1));
  const en = next.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  return L(`Tento měsíc jsi vyčerpal limit AI. Kouč a AI funkce budou zase k dispozici od 1. ${next.getUTCMonth() + 1}.`, `You've used this month's AI allowance. The coach and AI features are back on ${en}.`);
}

// A call's cost is known only after it, so parallel requests would all pass
// the limit before the first cost lands. Each limited user therefore has at
// most AI_PARALLEL_CALLS calls running at once: a running call is a 'pending'
// row in ai_usage, claimed in one statement (D1 runs them one at a time), and
// the row holds what the call can cost at most (estimateAiCostUsd), so the
// limit sees the calls still running. The answer's real cost replaces it
// (recordAiUsage with the slot's id); a call that ends without one removes it.
// A row left by a Worker that died keeps its slot for AI_PENDING_MINUTES and
// its reservation for good: the call may well have been billed. A call over
// the parallel limit waits in line for a free slot (five food photos in a row,
// the coach's texts beside them) and is refused only after AI_SLOT_WAIT_MS.
// The returned release function carries the row's id.
export const AI_PARALLEL_CALLS = 5;
export const AI_SLOT_WAIT_MS = 90000;
const AI_PENDING_MINUTES = 5;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function claimAiSlot(env, { waitMs = AI_SLOT_WAIT_MS, pollMs = 800, feature = null, reserveUsd = 0 } = {}) {
  if (!tracked(env) || (aiMonthlyLimitUsd(env) == null && aiDailyLimitUsd(env) == null)) return async () => {};
  await ensureAiUsage(env.DB);
  const reserve = Math.max(0, n(reserveUsd) || 0), today = await limitToday(env);
  // A running call is from today or, just after midnight, yesterday: the index
  // (user_id, day) then reads two days of the user's calls, not all of them.
  const yesterday = new Date(Date.parse(today + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
  const claim = () => env.DB.prepare(`INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) SELECT ?, ?, ?, 'pending', ?
    WHERE (SELECT COUNT(*) FROM ai_usage WHERE user_id = ? AND day >= ? AND model = 'pending' AND created_at > datetime('now', '-${AI_PENDING_MINUTES} minutes')) < ? RETURNING id`)
    .bind(env.USER_ID, today, feature || 'pending', reserve, env.USER_ID, yesterday, AI_PARALLEL_CALLS).first();
  const deadline = Date.now() + Math.max(0, waitMs);
  let claimed = await claim();
  while (!claimed && Date.now() < deadline) {
    await pause(Math.min(pollMs, Math.max(0, deadline - Date.now())));
    claimed = await claim();
  }
  if (!claimed) throw Object.assign(limitError(L("Ještě běží jiné dotazy na AI. Zkus to za chvíli.", "Other AI requests are still running. Try again in a moment.")), { busy: true });
  const release = () => env.DB.prepare("DELETE FROM ai_usage WHERE id = ? AND user_id = ? AND model = 'pending'").bind(claimed.id, env.USER_ID).run().catch(error => console.error("AI slot not released", error?.message || error));
  release.id = claimed.id;
  return release;
}

// The most a call can cost: its input (about 3 characters a token, an image
// as IMAGE_TOKENS), all of max_output_tokens and a few web searches, at the
// model's price (an unknown model at DEFAULT_MODEL's). Held while the call runs.
const IMAGE_TOKENS = 1600, RESERVED_WEB_SEARCHES = 3;
export function estimateAiCostUsd(model, { instructions = "", input = "", maxOutputTokens = 0, tools = null } = {}) {
  let chars = 0, images = 0;
  const walk = value => {
    if (typeof value === "string") { if (value.startsWith("data:")) images++; else chars += value.length; }
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(instructions); walk(input);
  const usage = { input_tokens: Math.ceil(chars / 3) + images * IMAGE_TOKENS, output_tokens: Math.max(0, n(maxOutputTokens) || 0) };
  const searches = Array.isArray(tools) && tools.some(tool => String(tool?.type || "").startsWith("web_search")) ? RESERVED_WEB_SEARCHES : 0;
  return usageCost(model, usage, searches) ?? usageCost(DEFAULT_MODEL, usage, searches) ?? 0;
}

function limitError(message) {
  const error = new Error(message);
  error.ai = true;
  error.limit = true;
  error.status = 429;
  return error;
}

// A call that broke off after it was sent (a stream cut short, a timeout, a
// lost connection) leaves no usage, yet the model may have worked on it:
// its reservation stays as its cost, in the account and in the day's and the
// group's totals (`hold`, ai-total.js). Best effort, as recordAiUsage.
export async function keepAiReservation(env, slotId, { feature = null, model = null, hold = null } = {}) {
  if (hold) hold.done = true;
  if (!tracked(env) || !slotId) return;
  await env.DB.prepare("UPDATE ai_usage SET feature = ?, model = ? WHERE id = ? AND user_id = ? AND model = 'pending'")
    .bind(feature, model || "unknown", slotId, env.USER_ID).run().catch(error => console.error("AI reservation not kept", error?.message || error));
}

// Best effort: a failed write never costs the user the answer. slotId: the
// call's pending row (claimAiSlot), which becomes the record; hold: what the
// call held in the day's and the group's totals (assertAiTotal).
export async function recordAiUsage(env, { feature = null, model = null, usage = null, webSearches = 0, slotId = null, hold = null } = {}) {
  if (!tracked(env) || !usage) return;
  try {
    await ensureAiUsage(env.DB);
    // An unknown model counts at the default model's price, so it cannot slip past the limit.
    const cost = usageCost(model, usage, webSearches) ?? usageCost(DEFAULT_MODEL, usage, webSearches) ?? 0;
    const values = [feature, model, n(usage.input_tokens) || 0, n(usage.output_tokens) || 0, cost, cachedTokens(usage), cacheWriteTokens(usage)];
    // All users' total of the day (ai-total.js), the owner's included.
    await addAiSpend(env, cost, hold);
    if (slotId) {
      const settled = await env.DB.prepare("UPDATE ai_usage SET feature = ?, model = ?, input_tokens = ?, output_tokens = ?, cost_usd = ?, cached_tokens = ?, cache_write_tokens = ? WHERE id = ? AND user_id = ? AND model = 'pending'")
        .bind(...values, slotId, env.USER_ID).run();
      if (Number(settled?.meta?.changes) > 0) return;
    }
    await env.DB.prepare("INSERT INTO ai_usage (user_id, day, feature, model, input_tokens, output_tokens, cost_usd, cached_tokens, cache_write_tokens) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(env.USER_ID, await limitToday(env), ...values).run();
  } catch (error) {
    console.error("AI usage not recorded", error?.message || error);
  }
}
