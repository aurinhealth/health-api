import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { checkCycleStart, checkThreshold, checkWahooSend, checkAppSetting, applyCycleStart, applyThreshold, undoThreshold, applyAppSetting } from "../src/coach-settings-cards.js";
import { saveCycleSettings, saveCycleDay, listCycleDays } from "../src/cycle-store.js";
import { saveTrainingProfile } from "../src/training-profile.js";
import { undoActivityChange } from "../src/activity-chat-edits.js";
import { validateCoachActions, actionSummary } from "../src/coach-actions.js";
import { UNDO_KINDS } from "../src/coach-chat-confirm.js";

const DAY = "2026-10-21";
const meta = { chatId: 7, messageId: 70, draftId: 12, proposal: "p" };
const context = { date: DAY, cycleOn: true, thresholds: { ftp: 265, runThresholdPace: 300, swimCss: null }, connected: { intervals: true, wahoo: true } };

function setup() {
  const raw = createD1();
  raw.sqlite.exec(readFileSync(new URL("../staging/schema.sql", import.meta.url), "utf8"));
  return { DB: scopedDb(raw, 1), USER_ID: 1 };
}

test("the cycle card: today or yesterday, only with Cyklus on", () => {
  assert.equal(actionSummary(checkCycleStart({ date: DAY }, context, "r", DAY)[0]), "Začátek menstruace 21. 10.");
  assert.equal(checkCycleStart({ date: "2026-10-20" }, context, "r", DAY).length, 1);
  assert.equal(checkCycleStart({ date: "2026-10-18" }, context, "r", DAY).length, 0, "further back: the coach asks");
  assert.equal(checkCycleStart({ date: DAY }, { ...context, cycleOn: false }, "r", DAY).length, 0);
});

test("the threshold card names the sport's own value and only what is connected", () => {
  const ftp = checkThreshold({ sport: "ride", amount: 272 }, context, "r")[0];
  assert.equal(actionSummary(ftp), "FTP 272 W místo 265 W");
  assert.equal(ftp.sentTo, "Intervals.icu, Wahoo");
  const pace = checkThreshold({ sport: "run", amount: 290 }, context, "r")[0];
  assert.deepEqual([pace.thresholdValue, pace.sentTo], ["4:50 /km", "Intervals.icu"], "a run's pace never goes to Wahoo");
  assert.equal(checkThreshold({ sport: "ride", amount: 372 }, context, "r").length, 0, "over 10 %: the coach asks first");
  assert.equal(checkThreshold({ sport: "ride", amount: 265 }, context, "r").length, 0);
  assert.equal(checkThreshold({ sport: "ride", amount: 272 }, { ...context, connected: {} }, "r")[0].sentTo, "");
});

test("Wahoo: a planned ride or run of the app's own, ahead, with Wahoo connected", () => {
  const events = new Map([["planned:local-7", { date: "2026-10-23", name: "Long ride", type: "Ride" }], ["planned:9002", { date: "2026-10-23", name: "From Intervals", type: "Ride" }], ["planned:local-8", { date: "2026-10-22", name: "Legs", type: "WeightTraining" }]]);
  assert.equal(actionSummary(checkWahooSend({ eventId: "planned:local-7" }, events, context, "r", DAY)[0]), "Odeslat do Wahoo: Long ride, 23. 10.");
  assert.equal(checkWahooSend({ eventId: "planned:9002" }, events, context, "r", DAY).length, 0);
  assert.equal(checkWahooSend({ eventId: "planned:local-8" }, events, context, "r", DAY).length, 0);
  assert.equal(checkWahooSend({ eventId: "planned:local-7" }, events, { ...context, connected: { wahoo: false } }, "r", DAY).length, 0);
});

test("app settings: one card per setting, from the athlete's words only", () => {
  assert.equal(actionSummary(checkAppSetting({ setting: "units_imperial" }, context, "r")[0]), "Jednotky: imperiální");
  assert.equal(actionSummary(checkAppSetting({ setting: "notify_on", notifyKind: "water" }, context, "r")[0]), "Zapnout oznámení Voda");
  assert.equal(checkAppSetting({ setting: "notify_on", notifyKind: "coach" }, context, "r").length, 0);
  const actions = [{ type: "app_setting", setting: "units_imperial", reason: "r" }, { type: "app_setting", setting: "units_metric", reason: "r" }];
  assert.equal(validateCoachActions(actions, context, DAY, { userInitiated: true }).length, 1);
  assert.equal(validateCoachActions(actions, context, DAY).length, 0);
  assert.equal(validateCoachActions(actions, { ...context, settingsCards: false }, DAY, { userInitiated: true }).length, 0);
});

test("Začátek menstruace logs the day, Vrátit puts its flow back and keeps the rest", async () => {
  const env = setup();
  await saveCycleSettings(env.DB, { enabled: true, consent: true });
  await saveCycleDay(env.DB, { date: DAY, symptoms: ["cramps"] });
  const before = (await listCycleDays(env.DB, DAY, DAY))[0];
  const done = await applyCycleStart(env, { date: DAY }, meta);
  assert.equal((await listCycleDays(env.DB, DAY, DAY))[0].flow, 2);
  await undoActivityChange(env, done.undo);
  const day = (await listCycleDays(env.DB, DAY, DAY))[0];
  assert.deepEqual(day, before);
  assert.ok(["cycle_start", "threshold", "wahoo_send", "app_setting"].every(k => UNDO_KINDS.includes(k)));
});

test("a threshold is saved and sent as Zóny does it; Vrátit sends the old one", async () => {
  const env = setup(), calls = [];
  await saveTrainingProfile(env.DB, { ftp: 265 });
  const set = async (e, sport, value) => { calls.push([sport, value]); await saveTrainingProfile(e.DB, { ftp: value }); return ["Intervals.icu"]; };
  const done = await applyThreshold(env, { sport: "ride", amount: 272 }, meta, set);
  assert.deepEqual(done.sent, ["Intervals.icu"]);
  const stored = JSON.parse((await env.DB.prepare("SELECT change_json FROM activity_undo WHERE user_id = ? AND token = ?").bind(1, done.undo).first()).change_json);
  await undoThreshold(env, stored, m => new Error(m), set);
  assert.deepEqual(calls, [["ride", 272], ["ride", 265]]);
});

test("units, language and a notification are switched by the app; the server keeps the Vrátit", async () => {
  const env = setup();
  const done = await applyAppSetting(env, { setting: "language_en" }, meta);
  const back = await undoActivityChange(env, done.undo);
  assert.deepEqual([back.kind, back.setting], ["app_setting", "language_en"]);
  // The card's draft goes back too, so the app finds the value from before (audit K10).
  assert.equal(back.draftId, meta.draftId ?? null);
  assert.match(readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8"), /undoneSettings:undoneInChat\.settings/);
});

test("the settings cards keep the coach's zones, LTHR and max heart rate (audit K9)", async () => {
  const { withSettings } = await import("../src/coach-settings-cards.js");
  const full = { ftp: 250, lthr: 168, maxHr: 190, powerZones: [{ name: "Z1" }], hrZones: [{ bpmHigh: 130 }] };
  const ctx = withSettings({ thresholds: { ...full } }, { cycleOn: false, thresholds: { ftp: 250, runThresholdPace: null, swimCss: 95 }, connected: { intervals: true } });
  assert.deepEqual(ctx.thresholds, { swimCss: 95, ...full });
  assert.equal(ctx.cycleOn, false);
  assert.deepEqual(ctx.connected, { intervals: true });
  assert.equal(withSettings({ thresholds: null }, { thresholds: { ftp: null } }).thresholds, null);
  assert.deepEqual(withSettings({}, { thresholds: { ftp: 240 } }).thresholds, { ftp: 240 });
});
