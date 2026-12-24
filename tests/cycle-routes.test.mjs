import test from "node:test";
import assert from "node:assert/strict";
import { buildToday } from "../src/app-today.js";
import { readinessParts } from "../src/app-health.js";
import { cycleView } from "../src/routes-cycle.js";
import { saveCycleSettings, saveCycleDay } from "../src/cycle-store.js";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";

const cycle = (days, extra = {}) => ({ settings: { enabled: true, ...extra }, days });
const ride = name => ({ planned: [{ id: "p1", type: "Ride", name, durationHours: 1, tss: 70, date: "2026-10-30" }], completed: [] });
const today = (profile, training = ride("Intervaly 5×4 min")) => buildToday({ date: "2026-10-30", hour: 7, daily: { training }, health: {}, fitness: {}, sleep: {}, fluids: {}, weight: {}, coaches: {}, profile });

test("Today eases a hard ride on a heavy cycle day and shows the morning question", () => {
  const days = [{ date: "2026-10-03", flow: 2 }, { date: "2026-10-04", flow: 2 }, { date: "2026-10-30", flow: 2, symptoms: ["cramps"] }];
  const t = today({ sex: "female", cycle: cycle(days) });
  const item = t.plan.find(i => i.kind === "workout");
  assert.equal(item.title, "Lehká jízda 45 min");
  assert.deepEqual(item.eased, { title: "Intervaly 5×4 min" });
  assert.equal(t.cycle.eased, true);
  assert.equal(t.cycle.cycleDay, 1);
  // Kept plan: the original stays.
  const kept = today({ sex: "female", cycle: cycle(days.map(d => d.date === "2026-10-30" ? { ...d, keepPlan: true } : d)) });
  assert.equal(kept.plan.find(i => i.kind === "workout").title, "Intervaly 5×4 min");
  assert.equal(kept.cycle.keptPlan, true);
  // An easy ride is left alone.
  assert.equal(today({ sex: "female", cycle: cycle(days) }, ride("Endurance Z2")).plan.find(i => i.kind === "workout").eased, undefined);
  // The question before anything is logged on the expected day.
  const asking = today({ sex: "female", cycle: cycle(days.slice(0, 2)) });
  assert.equal(asking.cycle.ask, true);
  assert.equal(asking.plan.find(i => i.kind === "workout").eased, undefined);
  // Off: nothing.
  assert.equal(today({ sex: "female" }).cycle, null);
});

test("the cycle eases a hard swim too and lightens a gym session", () => {
  const days = [{ date: "2026-10-30", flow: 2, symptoms: ["fatigue"] }];
  const one = (type, name) => ({ planned: [{ id: "p1", type, name, durationHours: 1, date: "2026-10-30" }], completed: [] });
  const swim = today({ sex: "female", cycle: cycle(days) }, one("Swim", "CSS 8×100 m")).plan.find(i => i.kind === "workout");
  assert.equal(swim.title, "Lehké plavání 30 min");
  assert.deepEqual(swim.eased, { title: "CSS 8×100 m" });
  const gym = today({ sex: "female", cycle: cycle(days) }, one("WeightTraining", "Síla celé tělo")).plan.find(i => i.kind === "workout");
  assert.equal(gym.sport, "strength");
  assert.equal(gym.title, "Síla celé tělo");
  assert.equal(gym.eased, undefined);
  assert.match(gym.steady, /3 opakování v rezervě/);
  // Kept plan: no line.
  const kept = today({ sex: "female", cycle: cycle([{ ...days[0], keepPlan: true }]) }, one("WeightTraining", "Síla celé tělo")).plan.find(i => i.kind === "workout");
  assert.equal(kept.steady, undefined);
});

test("the pill joins the day's plan, not on pause days", () => {
  const settings = { contraception: "pill", packStart: "2026-10-24" };
  const t = today({ sex: "female", cycle: cycle([], settings) });
  const pill = t.plan.find(i => i.kind === "pill");
  assert.equal(pill.title, "Prášek 7 z 21");
  assert.equal(pill.done, false);
  const taken = today({ sex: "female", cycle: cycle([{ date: "2026-10-30", pill: "21:04" }], settings) });
  assert.deepEqual([taken.plan.find(i => i.kind === "pill").done, taken.plan.find(i => i.kind === "pill").time], [true, "21:04"]);
  assert.equal(taken.cycle.hormonal, true);
  assert.equal(taken.cycle.ask, false);
  const pause = today({ sex: "female", cycle: cycle([], { contraception: "pill", packStart: "2026-10-05" }) });
  assert.equal(pause.plan.some(i => i.kind === "pill"), false);
});

test("a readiness part compared with the luteal normal says so", () => {
  const parts = readinessParts({ score: 74, components: { hrv: { score: 72 }, restingHR: { score: 70, cycle: 1 } } });
  assert.deepEqual(parts.find(p => p.key === "restingHR"), { key: "restingHR", points: 0, cycle: true });
  assert.equal(parts.find(p => p.key === "hrv").cycle, undefined);
});

test("the store keeps the app's log over Apple Health's and merges partial writes", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { saveCycleSettings, getCycleSettings, saveCycleDay, importAppleCycle, listCycleDays, cycleInputs } = await import("../src/cycle-store.js");
  const db = createD1(); db.userId = 7;
  assert.equal(await cycleInputs(db, "2026-10-12"), null);
  const s = await saveCycleSettings(db, { enabled: true, consent: true, cycleLength: 31, contraception: "bogus" });
  assert.deepEqual([s.enabled, s.cycleLength, s.contraception], [true, 31, "none"]);
  assert.equal((await saveCycleSettings(db, { lastPeriod: "2026-10-03" })).cycleLength, 31);
  assert.equal((await getCycleSettings(db)).lastPeriod, "2026-10-03");
  const sent = [{ date: "2026-10-03", flow: 3 }, { date: "2026-10-04", flow: 1 }, { date: "2026-10-16", ovulationTest: true }];
  assert.deepEqual(await importAppleCycle(db, sent), { saved: 3, changed: 3 });
  // The same days on the next app launch: nothing written, nothing outdated.
  assert.deepEqual(await importAppleCycle(db, sent), { saved: 3, changed: 0 });
  assert.deepEqual(await importAppleCycle(db, []), { saved: 0, changed: 0 });
  await saveCycleDay(db, { date: "2026-10-04", flow: 2 });
  await saveCycleDay(db, { date: "2026-10-04", symptoms: ["cramps", "nope"] });
  assert.deepEqual(await importAppleCycle(db, [{ date: "2026-10-04", flow: 3 }]), { saved: 1, changed: 1 });
  const days = await listCycleDays(db, "2026-10-01", "2026-10-31");
  assert.deepEqual(days.map(d => [d.date, d.flow, d.symptoms, d.ovulationTest]), [["2026-10-03", 3, [], false], ["2026-10-04", 2, ["cramps"], false], ["2026-10-16", 0, [], true]]);
  const kept = await saveCycleDay(db, { date: "2026-10-12", pill: "21:04", keepPlan: true });
  assert.deepEqual([kept.pill, kept.keepPlan], ["21:04", true]);
  assert.equal((await cycleInputs(db, "2026-10-12")).days.length, 4);
});

test("Apple Health's hot flashes and night sweats fill days the athlete did not log", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { saveCycleSettings, saveCycleDay, importAppleCycle, listCycleDays } = await import("../src/cycle-store.js");
  const db = createD1(); db.userId = 8;
  await saveCycleSettings(db, { enabled: true, consent: true, lifeStage: "menopause" });
  await importAppleCycle(db, [{ date: "2026-10-10", symptoms: ["hot_flashes", "night_sweats", "x"] }, { date: "2026-10-11", symptoms: ["hot_flashes"] }]);
  await saveCycleDay(db, { date: "2026-10-11", symptoms: ["joint_pain"] });
  const days = await listCycleDays(db, "2026-10-01", "2026-10-31");
  assert.deepEqual(days.map(d => [d.date, d.symptoms]), [["2026-10-10", ["hot_flashes", "night_sweats"]], ["2026-10-11", ["joint_pain"]]]);
});

test("turning on 'Coach knows my cycle' records when, and turning it off clears it", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const { saveCycleSettings } = await import("../src/cycle-store.js");
  const db = scopedDb(createD1(), 1);
  assert.equal((await saveCycleSettings(db, { enabled: true, consent: true })).shareWithCoachAt, null);
  const on = await saveCycleSettings(db, { shareWithCoach: true, shareWithCoachAt: "2000-01-01T00:00:00Z" });
  assert.ok(on.shareWithCoachAt > "2026-");
  assert.equal((await saveCycleSettings(db, { adaptTraining: false })).shareWithCoachAt, on.shareWithCoachAt);
  assert.equal((await saveCycleSettings(db, { shareWithCoach: false })).shareWithCoachAt, null);
});

test("turning cycle tracking on records the consent's time, and turning it off clears it", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const { saveCycleSettings } = await import("../src/cycle-store.js");
  const db = scopedDb(createD1(), 1);
  assert.equal((await saveCycleSettings(db, { cycleLength: 30 })).enabledAt, null);
  const on = await saveCycleSettings(db, { enabled: true, consent: true, enabledAt: "2000-01-01T00:00:00Z" });
  assert.ok(on.enabledAt > "2026-");
  assert.equal((await saveCycleSettings(db, { adaptTraining: false })).enabledAt, on.enabledAt);
  assert.equal((await saveCycleSettings(db, { enabled: false })).enabledAt, null);
});

test("tracking turned on before its consent existed processes nothing until the consent is given", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const { getCycleSettings, saveCycleSettings, cycleInputs } = await import("../src/cycle-store.js");
  const { handleCycleApi } = await import("../src/routes-cycle.js");
  const db = scopedDb(createD1(), 1), env = { DB: db, USER_ID: 1 };
  // An older app turned it on with no consent sheet.
  await saveCycleSettings(db, { enabled: true, shareWithCoach: true });
  const waiting = await getCycleSettings(db);
  assert.deepEqual([waiting.enabled, waiting.consentNeeded, waiting.enabledAt], [false, true, null]);
  assert.equal(await cycleInputs(db, "2026-11-06"), null);
  const url = new URL("https://aurin.health/app/api/cycle/apple");
  const apple = new Request(url, { method: "POST", headers: { Origin: url.origin }, body: JSON.stringify({ days: [{ date: "2026-11-05", flow: 2 }] }) });
  assert.deepEqual((await (await handleCycleApi(apple, env, null, url, { signedIn: true })).json()).saved, 0);
  // Another setting keeps it waiting; the consent turns it on.
  assert.equal((await saveCycleSettings(db, { cycleLength: 30 })).consentNeeded, true);
  const on = await saveCycleSettings(db, { enabled: true, consent: true });
  assert.deepEqual([on.enabled, on.consentNeeded, on.enabledAt > "2026-"], [true, undefined, true]);
  assert.ok(await cycleInputs(db, "2026-11-06"));
});

test("cycle tracking is open whatever the profile's sex", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { scopedDb } = await import("../src/tenancy.js");
  const { handleCycleApi } = await import("../src/routes-cycle.js");
  const env = { DB: scopedDb(createD1(), 1), USER_ID: 1 };
  const url = new URL("https://aurin.health/app/api/cycle/settings");
  const post = new Request(url, { method: "POST", headers: { Origin: url.origin }, body: JSON.stringify({ enabled: true, consent: true }) });
  const saved = await (await handleCycleApi(post, env, null, url, { signedIn: true })).json();
  assert.equal(saved.settings.enabled, true);
  const getUrl = new URL("https://aurin.health/app/api/cycle");
  const view = await (await handleCycleApi(new Request(getUrl), env, null, getUrl, { signedIn: true })).json();
  assert.equal(view.available, true);
});

test("a pill marked as taken stays taken when the day is read back, and clearing it still works", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { saveCycleSettings, saveCycleDay, listCycleDays, cycleInputs } = await import("../src/cycle-store.js");
  const { normalizeCycleDay, cycleMonth } = await import("../src/cycle-model.js");
  const db = createD1(); db.userId = 9;
  await saveCycleSettings(db, { enabled: true, consent: true, contraception: "pill", packStart: "2026-10-05" });
  assert.equal((await saveCycleDay(db, { date: "2026-10-12", pill: true })).pill, "taken");
  assert.equal((await listCycleDays(db, "2026-10-01", "2026-10-31"))[0].pill, "taken");
  const inputs = await cycleInputs(db, "2026-10-12");
  assert.equal(cycleMonth(inputs, "2026-10").find(d => d.date === "2026-10-12").pill, "taken");
  assert.equal((await saveCycleDay(db, { date: "2026-10-12", pill: null })).pill, null);
  assert.equal(normalizeCycleDay({ pill: "taken" }).pill, "taken");
  assert.equal(normalizeCycleDay({ pill: "bogus" }).pill, null);
});

test("the same Apple Health cycle days again answer unchanged, so nothing cached is dropped", async () => {
  const { createD1 } = await import("./helpers/d1.mjs");
  const { handleCycleApi } = await import("../src/routes-cycle.js");
  const { saveCycleSettings } = await import("../src/cycle-store.js");
  const { UNCHANGED_HEADER } = await import("../src/api-cache.js");
  const db = createD1(); db.userId = 7;
  await saveCycleSettings(db, { enabled: true, consent: true });
  const url = new URL("https://aurin.health/app/api/cycle/apple");
  const send = () => handleCycleApi(new Request(url, { method: "POST", headers: { Origin: url.origin }, body: JSON.stringify({ days: [{ date: "2026-10-03", flow: 2 }] }) }), { DB: db }, null, url, { signedIn: true });
  const first = await send();
  assert.equal(first.headers.get(UNCHANGED_HEADER), null);
  assert.deepEqual(await first.json(), { status: "ok", saved: 1, changed: 1 });
  const again = await send();
  assert.equal(again.headers.get(UNCHANGED_HEADER), "1");
  assert.equal((await again.json()).changed, 0);
});

test("the calendar shows what was logged in a month older than 200 days, without changing today's state", async () => {
  const db = scopedDb(createD1(), 3);
  await saveCycleSettings(db, { enabled: true, consent: true });
  for (const date of ["2026-02-10", "2026-02-11", "2026-10-03", "2026-10-04"]) await saveCycleDay(db, { date, flow: 2, symptoms: ["cramps"] });
  const now = await cycleView(db, "2026-10-30", "2026-10"), old = await cycleView(db, "2026-10-30", "2026-02");
  assert.deepEqual(old.days.filter(d => d.flow > 0).map(d => d.date), ["2026-02-10", "2026-02-11"]);
  assert.deepEqual(old.days.find(d => d.date === "2026-02-10").symptoms, ["cramps"]);
  assert.deepEqual(old.state, now.state);
  assert.equal(old.days.some(d => d.ovulation || d.forecast), false);
  // A month the 200 days begin in: each day once, with its own data.
  await saveCycleDay(db, { date: "2026-04-12", flow: 1 });
  await saveCycleDay(db, { date: "2026-04-14", flow: 2 });
  assert.deepEqual((await cycleView(db, "2026-10-30", "2026-04")).days.filter(d => d.flow > 0).map(d => d.date), ["2026-04-12", "2026-04-14"]);
});
