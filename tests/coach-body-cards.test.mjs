import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { checkWeight, checkJournal, applyWeight, undoWeight, applyJournal, journalItemsForCoach, journalSummary } from "../src/coach-body-cards.js";
import { listJournalEntries, saveJournalEntry, getJournalSettings } from "../src/journal-store.js";
import { undoActivityChange } from "../src/activity-chat-edits.js";
import { validateCoachActions, actionSummary } from "../src/coach-actions.js";
import { UNDO_KINDS } from "../src/coach-chat-confirm.js";

const DAY = "2026-11-28", YESTERDAY = "2026-11-27";
const meta = { chatId: 7, messageId: 70, draftId: 12, proposal: "p" };
const items = [{ key: "alcohol", name: "Alkohol", type: "amount", unit: "nápojů" }, { key: "sauna", name: "Sauna", type: "yesno" }, { key: "mood", name: "Nálada", type: "scale" }, { key: "late_meal", name: "Pozdní jídlo", type: "time" }];
const context = { date: DAY, lastWeight: { kg: 74.8, date: "2026-11-26" }, journalItems: items };

function setup() {
  const raw = createD1();
  raw.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  return { raw, env: { DB: scopedDb(raw, 1), USER_ID: 1 } };
}
// Tělo → Váha's write as the test's stand-in: the manual point of the day.
const poster = env => async ({ kg, date }) => {
  await env.DB.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,value_numeric,value_unit,payload_json) VALUES(1,'manual','weight',?,?,?,'kg','{}') ON CONFLICT(user_id,source_family,data_type,external_id) DO UPDATE SET value_numeric=excluded.value_numeric").bind("manual-weight:" + date, date + "T07:00:00Z", kg).run();
  return { status: "ok", date, kg, google: { name: "operations/abc", done: true, response: { name: "users/me/dataTypes/weight/dataPoints/p1" } }, intervals: "ok" };
};
const dayWeight = async (env, date) => (await env.DB.prepare("SELECT value_numeric FROM health_datapoints WHERE user_id = ? AND external_id = ?").bind(1, "manual-weight:" + date).first())?.value_numeric ?? null;

test("the weight card shows the last weight; only a real body weight", () => {
  const a = checkWeight({ kg: 74.24 }, context, "Píšeš 74,2.", DAY)[0];
  assert.deepEqual([a.kg, a.lastKg, a.date], [74.2, 74.8, DAY]);
  assert.equal(actionSummary(a), "Zapsat váhu 74,2 kg (minule 74,8 kg)");
  assert.equal(checkWeight({ kg: 7.42 }, context, "r", DAY).length, 0);
  assert.equal(checkWeight({ kg: 74 }, {}, "r", DAY)[0].lastKg, undefined);
});

test("a journal card only for the athlete's own items, today or yesterday", () => {
  const a = checkJournal({ journalKey: "alcohol", amount: 2, time: "21:40" }, context, "r", DAY)[0];
  assert.deepEqual([a.amount, a.time, a.date], [2, "21:40", DAY]);
  assert.equal(actionSummary(a), "Do deníku: Alkohol 2, do 21:40");
  assert.equal(journalSummary({ ...a, date: YESTERDAY }, DAY), "Do deníku: Alkohol 2, do 21:40 (včera)");
  assert.equal(checkJournal({ journalKey: "stress", amount: 4 }, context, "r", DAY).length, 0, "not in the journal");
  assert.equal(checkJournal({ journalKey: "mood", amount: 6 }, context, "r", DAY).length, 0);
  assert.equal(checkJournal({ journalKey: "sauna", amount: 2 }, context, "r", DAY).length, 0);
  assert.equal(checkJournal({ journalKey: "late_meal", amount: 0 }, context, "r", DAY).length, 0, "a time item needs its time");
  assert.equal(checkJournal({ journalKey: "sauna", amount: 1, date: "2026-11-20" }, context, "r", DAY)[0].date, DAY);
  const action = { type: "journal", journalKey: "sauna", amount: 1, reason: "r" };
  assert.equal(validateCoachActions([action], context, DAY, { userInitiated: true }).length, 1);
  assert.equal(validateCoachActions([action], context, DAY).length, 0);
  assert.equal(validateCoachActions([action], { ...context, bodyCards: false }, DAY, { userInitiated: true }).length, 0);
});

test("Vrátit takes the card's weight away everywhere when the day had none", async () => {
  const { env } = setup();
  env.INTERVALS_API_KEY = "k";
  const calls = [];
  const fetchImpl = async (url, init = {}) => { calls.push([url, init.method || "GET", init.body]); return new Response("{}", { status: 200 }); };
  const done = await applyWeight(env, { kg: 74.2, date: DAY }, meta, poster(env));
  assert.equal(await dayWeight(env, DAY), 74.2);
  const stored = JSON.parse((await env.DB.prepare("SELECT change_json FROM activity_undo WHERE user_id = ? AND token = ?").bind(1, done.undo).first()).change_json);
  const back = await undoWeight(env, stored, m => new Error(m), { post: poster(env), fetchImpl, token: async () => "t" });
  assert.equal(back.kg, null);
  assert.equal(await dayWeight(env, DAY), null);
  assert.deepEqual(calls.map(c => c[1] + " " + c[0].replace(/^https:\/\/[^/]+/, "")), ["POST /v4/users/me/dataTypes/weight/dataPoints:batchDelete", "PUT /api/v1/athlete/0/wellness/" + DAY]);
  assert.match(calls[0][2], /dataPoints\/p1/);
  assert.equal(JSON.parse(calls[1][2]).weight, -1);
  assert.ok(UNDO_KINDS.includes("weight") && UNDO_KINDS.includes("journal"));
});

test("Vrátit writes the day's earlier weight again, not after it changed", async () => {
  const { env } = setup();
  const post = poster(env), fetchImpl = async () => new Response("{}");
  await post({ kg: 75, date: DAY });
  const done = await applyWeight(env, { kg: 74.2, date: DAY }, meta, post);
  const stored = JSON.parse((await env.DB.prepare("SELECT change_json FROM activity_undo WHERE user_id = ? AND token = ?").bind(1, done.undo).first()).change_json);
  assert.equal((await undoWeight(env, stored, m => new Error(m), { post, fetchImpl, token: async () => "t" })).kg, 75);
  assert.equal(await dayWeight(env, DAY), 75);
  await assert.rejects(undoWeight(env, stored, m => new Error(m), { post, fetchImpl, token: async () => "t" }), /upravila/);
});

test("the journal answer goes in, and Vrátit puts the day's answer back", async () => {
  const { env } = setup();
  const settings = await getJournalSettings(env.DB);
  assert.ok((await journalItemsForCoach(env.DB)).some(i => i.key === "alcohol" && i.type === "amount"));
  await saveJournalEntry(env.DB, settings, { date: DAY, key: "alcohol", answer: 1, amount: 1 });
  const done = await applyJournal(env, { journalKey: "alcohol", itemType: "amount", amount: 2, time: "21:40", date: DAY }, meta);
  assert.deepEqual((await listJournalEntries(env.DB, DAY, DAY)).map(e => [e.key, e.amount, e.time]), [["alcohol", 2, "21:40"]]);
  const back = await undoActivityChange(env, done.undo);
  assert.equal(back.kind, "journal");
  assert.deepEqual((await listJournalEntries(env.DB, DAY, DAY)).map(e => [e.key, e.amount]), [["alcohol", 1]]);
  await assert.rejects(undoActivityChange(env, done.undo));
  const sauna = await applyJournal(env, { journalKey: "sauna", itemType: "yesno", amount: 1, date: DAY }, meta);
  await saveJournalEntry(env.DB, settings, { date: DAY, key: "sauna", answer: 0 });
  await assert.rejects(undoActivityChange(env, sauna.undo), /upravil/);
  const fresh = await applyJournal(env, { journalKey: "mood", itemType: "scale", amount: 4, date: YESTERDAY }, meta);
  await undoActivityChange(env, fresh.undo);
  assert.equal((await listJournalEntries(env.DB, YESTERDAY, YESTERDAY)).length, 0, "unanswered before: unanswered after");
});
