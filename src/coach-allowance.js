// The weekly allowance of messages to the coach (audit/aurin-pro-ai-limity-plan-2026-10-18.md).
// Every answered message the user writes to the coach counts; food sentences,
// generated plans, buttons and failed answers do not. The week is Monday to
// Sunday in the user's time and a new one starts on Monday at midnight (in the
// account's zone for limits, limitToday in user-time.js).
// - A conversation started within WORKOUT_CHAT_HOURS after the end of a
//   workout counts as one message up to COACH_WORKOUT_CHAT_MESSAGES messages;
//   any further one counts as usual.
// - Once the allowance is used up, a conversation still going on gets
//   COACH_EXTRA_MESSAGES more, so it does not stop mid-thought.
// - A new account of someone who deleted their account this week starts with
//   the messages the deleted one used (coach_carryover, ai-limit-memory.js).
// - Then messages bought in the app (coach-packs.js), which never run out with the week.
// The owner has one on the live server, none on the test server (ownerUnlimited,
// ai-usage.js). The numbers are Worker settings (wrangler.jsonc).
import { L } from './lang.js';
import { limitToday } from './user-time.js';
import { aiLimitShare } from './ai-limit-share.js';
import { mondayOfDate, shiftDate } from './dashboard-shared.js';
import { sessionOf } from './activity-match.js';
import { ownerUnlimited } from './ai-usage.js';
import { packMessagesLeft, takePackMessage, returnPackMessage } from './coach-packs.js';

const n = (value, fallback) => { const v = Number(value); return value !== undefined && value !== null && value !== '' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback; };
export const coachWeeklyMessages = env => n(env.COACH_WEEKLY_MESSAGES, 30);
// The week's messages of this account: half until it pays for Pro (ai-limit-share.js).
const weeklyLimit = async env => Math.floor(coachWeeklyMessages(env) * await aiLimitShare(env));
export const coachExtraMessages = env => n(env.COACH_EXTRA_MESSAGES, 2);
export const coachWorkoutChatMessages = env => n(env.COACH_WORKOUT_CHAT_MESSAGES, 5);
const WORKOUT_CHAT_HOURS = 3;
const WORKOUT_CHATS_A_DAY = 2;
// A conversation counts as still going on while its last message is this recent.
const RUNNING_MINUTES = 30;
// Free replies (AI-4, 2026-11-16): a typed confirmation of a card
// (coach-chat-confirm.js confirmationOnly) and a tap on a chip the server put
// under a coach question (coach-questions.js) do not count as messages. They
// still go through the account's USD brake (ai-usage.js), and at most half
// the week's messages are free (15 of 30, 7 of 15), so a script of yeses
// cannot replace the limit (monetization review 2026-11-16); past that they count.
export const freeRepliesOf = limit => Math.floor(limit / 2);
// The app says how many are left from 75 % on: 7 of 30, 4 of 15.
export const nearAt = limit => Math.floor(limit / 4 + 0.25);

const tracked = env => Boolean(env?.DB && Number(env.USER_ID) > 0) && !ownerUnlimited(env);
const sqlTime = text => Date.parse(String(text || '').replace(' ', 'T') + 'Z');

// kind: 'message' (counts), 'workout' (a conversation after a workout: its
// first message counts, the next ones up to the cap do not), 'extra' or 'pack'
// (a bought message, taken from coach_pack_balance), 'confirm' or 'chip' (a
// free reply, freeRepliesOf).
async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS coach_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, week TEXT NOT NULL, chat_id INTEGER, kind TEXT NOT NULL, counted INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS coach_messages_user_week ON coach_messages(user_id, week)').run();
}

// Kept with the accounts (central database), as it is written when an account is created.
export async function ensureCoachCarryover(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS coach_carryover (user_id INTEGER PRIMARY KEY, week TEXT NOT NULL, used INTEGER NOT NULL)').run();
}

// The messages this week that a deleted account of the same person used.
async function carriedOver(env, week) {
  await ensureCoachCarryover(env.DB);
  const row = await env.DB.prepare('SELECT used FROM coach_carryover WHERE user_id = ? AND week = ?').bind(env.USER_ID, week).first();
  return Number(row?.used) || 0;
}

// { limit, used, left, weekLeft, extra, resetsOn, near } for this week; null
// when there is none. left counts the bought messages too (extra), so the app
// warns only when the week's and the bought ones together run low.
export async function coachAllowance(env, today) {
  if (!tracked(env)) return null;
  today ??= await limitToday(env);
  await ensure(env.DB);
  const week = mondayOfDate(today), limit = await weeklyLimit(env);
  const [row, carried, extra] = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS used FROM coach_messages WHERE user_id = ? AND week = ? AND counted = 1').bind(env.USER_ID, week).first(),
    carriedOver(env, week),
    packMessagesLeft(env).catch(error => { console.error('Coach packs read failed', error?.message || error); return 0; })
  ]);
  const used = (Number(row?.used) || 0) + carried, weekLeft = Math.max(0, limit - used), left = weekLeft + extra;
  return { limit, used, left, weekLeft, extra, resetsOn: shiftDate(week, 7), near: left <= nearAt(limit) };
}

// This week's messages of one conversation: how many, what kind it started as
// and when the last one was. Free replies (a chip,
// a bare yes) are left out: they neither use the conversation's follow-ups nor keep it running.
async function chatState(env, chatId, today) {
  if (!(Number(chatId) > 0)) return null;
  const rows = (await env.DB.prepare("SELECT kind, created_at FROM coach_messages WHERE user_id = ? AND week = ? AND chat_id = ? AND kind NOT IN ('confirm', 'chip') ORDER BY id")
    .bind(env.USER_ID, mondayOfDate(today), Number(chatId)).all()).results || [];
  if (!rows.length) return null;
  return { count: rows.length, workout: rows[0].kind === 'workout', last: sqlTime(rows.at(-1).created_at) };
}

// The end of the last workout from the watches and services (health_datapoints), in ms.
export async function lastWorkoutEnd(env, now = Date.now()) {
  const from = new Date(now - 36 * 3600000).toISOString().slice(0, 10);
  const rows = (await env.DB.prepare("SELECT data_type, source_family, start_time, end_time, payload_json FROM health_datapoints WHERE user_id = ? AND data_type IN ('activity','exercise') AND start_time >= ? AND (record_role IS NULL OR record_role != 'duplicate')")
    .bind(env.USER_ID, from).all().catch(() => ({ results: [] }))).results || [];
  let last = null;
  for (const row of rows) {
    const s = sessionOf(row);
    const end = s && Number.isFinite(s.at) ? s.at + (Number(s.minutes) || 0) * 60000 : NaN;
    if (Number.isFinite(end) && end <= now && (last === null || end > last)) last = end;
  }
  return last;
}

// How the next message of this conversation would count.
async function nextKind(env, chatId, today, now) {
  const chat = await chatState(env, chatId, today);
  if (chat) return { chat, kind: chat.workout && chat.count < coachWorkoutChatMessages(env) ? 'workout-free' : 'message' };
  const end = await lastWorkoutEnd(env, now).catch(() => null);
  if (end === null || now - end > WORKOUT_CHAT_HOURS * 3600000) return { chat: null, kind: 'message' };
  return { chat: null, kind: await workoutChatLeft(env, end, now, today) ? 'workout' : 'message', end };
}

// One conversation after a workout, and two a day at most: more workouts
// logged by hand never multiply the week's messages (launch check, point 32).
async function workoutChatLeft(env, end, now, today) {
  const [condition, ...values] = workoutChatsLeft(env, end, now, today);
  const row = await env.DB.prepare(`SELECT ${condition} AS ok`).bind(...values).first().catch(() => null);
  return Boolean(row?.ok);
}

// The same rule as an SQL condition, also inside the claim's INSERT, so new
// conversations sent at once cannot all pass a count none of them is in yet
// (pentest 2026-12-08). Each conversation counts by when it started (its free
// follow-ups later don't), from last week's Monday on, so the index on
// (user_id, week) keeps the rows read small.
function workoutChatsLeft(env, end, now, today) {
  const time = ms => new Date(ms).toISOString().slice(0, 19).replace('T', ' ');
  const week = mondayOfDate(shiftDate(today, -7));
  const started = "(SELECT COUNT(*) FROM (SELECT MIN(created_at) AS started FROM coach_messages WHERE user_id = ? AND week >= ? AND kind = 'workout' GROUP BY chat_id) WHERE started >= ?)";
  return [`${started} < ${WORKOUT_CHATS_A_DAY} AND ${started} = 0`, env.USER_ID, week, time(now - 24 * 3600000), env.USER_ID, week, time(end)];
}

// The week's extra messages, in all conversations together: spreading the last
// messages over new conversations does not multiply them (pentest 2026-12-08).
async function weekExtras(env, today) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM coach_messages WHERE user_id = ? AND week = ? AND kind = 'extra'").bind(env.USER_ID, mondayOfDate(today)).first();
  return Number(row?.n) || 0;
}

// Whether the next message may go and how it will count, without taking it.
// Throws (status 429, coachAllowance) when the week's messages are used up.
export async function checkCoachMessage(env, chatId, { today, now = Date.now() } = {}) {
  today ??= await limitToday(env);
  const allowance = await coachAllowance(env, today);
  if (!allowance) return null;
  const { chat, kind, end } = await nextKind(env, chatId, today, now);
  if (kind === 'workout-free' || allowance.weekLeft > 0) return { kind, before: allowance, end };
  if (chat && chat.last > now - RUNNING_MINUTES * 60000 && await weekExtras(env, today) < coachExtraMessages(env)) return { kind: 'extra', before: allowance };
  if (allowance.extra > 0) return { kind: 'pack', before: allowance };
  const error = new Error(L('Zprávy koučovi na tento týden jsou vyčerpané.', 'Your coach messages for this week are used up.'));
  Object.assign(error, { limit: true, status: 429, coachAllowance: { ...allowance, exhausted: true } });
  throw error;
}

// A free reply ('confirm' or 'chip'), taken in one statement whose condition
// is the week's free cap; past the cap, or without a row, it is a message as
// any other (claimCoachMessage). A free reply goes even when the week's
// messages are used up: it only says yes to the coach's own card or question.
export async function claimFreeReply(env, chatId, kind, { today, now = Date.now() } = {}) {
  if (!['confirm', 'chip'].includes(kind)) return claimCoachMessage(env, chatId, { today, now });
  today ??= await limitToday(env);
  const before = await coachAllowance(env, today);
  if (!before) return null;
  const week = mondayOfDate(today), chat = Number(chatId) > 0 ? Number(chatId) : null;
  const row = await env.DB.prepare("INSERT INTO coach_messages (user_id, week, chat_id, kind, counted) SELECT ?, ?, ?, ?, 0 WHERE (SELECT COUNT(*) FROM coach_messages WHERE user_id = ? AND week = ? AND kind IN ('confirm','chip')) < ? RETURNING id")
    .bind(env.USER_ID, week, chat, kind, env.USER_ID, week, freeRepliesOf(before.limit)).first();
  if (row?.id) return { kind, id: row.id, before, free: true };
  return claimCoachMessage(env, chatId, { today, now });
}

const storedKind = kind => kind === 'workout-free' ? 'workout' : kind;
const countedKind = kind => kind === 'message' || kind === 'workout' ? 1 : 0;

// Before the coach is asked: the message is taken from the allowance in one
// statement whose condition is the limit itself, so messages sent at once
// cannot all pass a count none of them is in yet. A row whose answer failed is
// given back (releaseCoachMessage); one left by a Worker that died stays.
export async function claimCoachMessage(env, chatId, { today, now = Date.now() } = {}) {
  today ??= await limitToday(env);
  const week = mondayOfDate(today), chat = Number(chatId) > 0 ? Number(chatId) : null;
  for (let attempt = 0; ; attempt++) {
    const claim = await checkCoachMessage(env, chatId, { today, now });
    if (!claim) return null;
    const kind = storedKind(claim.kind), counted = countedKind(claim.kind);
    if (claim.kind === 'pack') {
      // Another message took the last bought one in between: ask again.
      if (!await takePackMessage(env)) { if (attempt >= 2) throw usedUp(await coachAllowance(env, today)); continue; }
      try {
        const row = await env.DB.prepare('INSERT INTO coach_messages (user_id, week, chat_id, kind, counted) VALUES (?, ?, ?, ?, 0) RETURNING id').bind(env.USER_ID, week, chat, kind).first();
        return { ...claim, id: row?.id };
      } catch (error) { await returnPackMessage(env); throw error; }
    }
    const [condition, ...values] = counted
      ? ['SELECT COUNT(*) FROM coach_messages WHERE user_id = ? AND week = ? AND counted = 1', env.USER_ID, week, await weeklyLimit(env) - await carriedOver(env, week)]
      : claim.kind === 'extra'
        ? ["SELECT COUNT(*) FROM coach_messages WHERE user_id = ? AND week = ? AND kind = 'extra'", env.USER_ID, week, coachExtraMessages(env)]
        : ['SELECT COUNT(*) FROM coach_messages WHERE user_id = ? AND week = ? AND chat_id = ?', env.USER_ID, week, chat, coachWorkoutChatMessages(env)];
    // A new conversation after a workout: the day's and the workout's rule in the same statement.
    const [workout, ...workoutValues] = claim.kind === 'workout' ? workoutChatsLeft(env, claim.end, now, today) : ['1'];
    const row = await env.DB.prepare(`INSERT INTO coach_messages (user_id, week, chat_id, kind, counted) SELECT ?, ?, ?, ?, ? WHERE (${condition}) < ? AND ${workout} RETURNING id`)
      .bind(env.USER_ID, week, chat, kind, counted, ...values, ...workoutValues).first();
    if (row?.id) return { ...claim, id: row.id };
    // Another message took the last one in between: ask again how this one counts.
    if (attempt >= 2) throw usedUp(await coachAllowance(env, today));
  }
}
const usedUp = allowance => Object.assign(new Error(L('Zprávy koučovi na tento týden jsou vyčerpané.', 'Your coach messages for this week are used up.')), { limit: true, status: 429, coachAllowance: { ...allowance, exhausted: true } });

// The answer failed before it was logged: the message is not counted.
export async function releaseCoachMessage(env, claim) {
  if (!tracked(env) || claim?.recorded || !(claim?.id || claim?.kind === 'pack')) return;
  if (claim.kind === 'pack') await returnPackMessage(env);
  if (claim.id) await env.DB.prepare('DELETE FROM coach_messages WHERE id = ? AND user_id = ?').bind(claim.id, env.USER_ID).run();
}

// After the coach answered: the message is logged under its chat. Returns the
// allowance to show, with `notice` on the message that crossed into the last
// quarter and `more: false` once not even this conversation can go on (the
// app then shows the used-up card instead of waiting for a refused message).
export async function recordCoachMessage(env, chatId, claim, { today, now = Date.now() } = {}) {
  if (!tracked(env) || !claim) return null;
  today ??= await limitToday(env);
  const before = claim.before || await coachAllowance(env, today), chat = Number(chatId) > 0 ? Number(chatId) : null;
  // A claim without a row (its read failed) is logged here, as before.
  if (claim.id) await env.DB.prepare('UPDATE coach_messages SET chat_id = ?, created_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?').bind(chat, claim.id, env.USER_ID).run();
  else await env.DB.prepare('INSERT INTO coach_messages (user_id, week, chat_id, kind, counted) VALUES (?, ?, ?, ?, ?)')
    .bind(env.USER_ID, mondayOfDate(today), chat, storedKind(claim.kind), countedKind(claim.kind)).run();
  claim.recorded = true;
  const after = await coachAllowance(env, today);
  const more = await checkCoachMessage(env, chatId, { today, now }).then(() => true, () => false);
  return { ...after, notice: !before.near && after.near, more };
}
