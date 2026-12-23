import test from "node:test";
import assert from "node:assert/strict";
import { todayTopic, restingTopics, fullyLogged } from "../src/today-topic.js";
import { screenFacts } from "../src/screen-texts.js";

const day = (kcal, target = 2600, entries = 4, dinner = true) => ({ kcal, target, entries, dinner });
const gym = { time: "17:30", done: false, hard: false };
const topic = (f, history) => { const t = todayTopic(f, history); return t.phase ? t.key + "." + t.phase : t.key; };

test("status and body come before any other topic", () => {
  assert.equal(topic({ now: "15:00", athleteState: "sick", sessions: [gym] }), "status");
  assert.equal(topic({ now: "15:00", injuryNoted: true }), "status");
  assert.equal(topic({ now: "15:00", checkin: "sick" }), "status");
  assert.equal(topic({ now: "15:00", readinessZone: "yellow" }), "body");
  assert.equal(topic({ now: "15:00", trends: { nightsUnderNeed: { nights: 3 } } }), "body");
  assert.equal(topic({ now: "15:00", trends: { acwr: { level: "wellAbove" } } }), "body");
  assert.equal(topic({ readinessZone: "green" }), "day");
});

test("late evening only sleep, also past midnight", () => {
  const food = { entries: 2, lastAt: "12:00" };
  assert.equal(topic({ now: "21:00", bedtimeTonight: "22:30", sessions: [{ time: "22:00", done: false }], food }), "sleep");
  assert.equal(topic({ now: "00:30", bedtimeTonight: "23:00" }), "sleep");
  assert.equal(topic({ now: "20:59", bedtimeTonight: "22:30" }), "day");
});

test("fuel: a session 45 min to 3 h away, food logged today, last meal over 3 h ago", () => {
  const f = { now: "15:00", sessions: [gym], food: { entries: 2, lastAt: "11:45" } };
  assert.equal(topic(f), "fuel");
  // A snack logged ends it.
  assert.equal(topic({ ...f, food: { entries: 3, lastAt: "14:50" } }), "day");
  // Nothing logged today: we don't know when they ate.
  assert.equal(topic({ ...f, food: { entries: 0, lastAt: null } }), "day");
  // Too close or too far.
  assert.equal(topic({ ...f, now: "16:50", food: { entries: 2, lastAt: "12:00" } }), "day");
  assert.equal(topic({ ...f, now: "14:00", food: { entries: 1, lastAt: "08:00" } }), "day");
  // A morning session before anything is logged never triggers it.
  assert.equal(topic({ now: "06:00", sessions: [{ time: "07:00", done: false }], food: { entries: 0 } }), "day");
});

test("lowIntake: 3 of the last 4 fully logged days far under the plan while training", () => {
  const short = [day(1500), day(1600), day(2500), day(1700)];
  const f = { now: "10:00", sessions: [gym], foodDays: short, kcalEaten: 400, kcalTarget: 2600 };
  assert.equal(topic(f), "lowIntake");
  // A day without Dinner or with few entries is not fully logged and does not count.
  assert.equal(topic({ ...f, foodDays: [day(1500), day(1600, 2600, 2), day(2500), day(1700, 2600, 4, false)] }), "day");
  // Under the safe minimum counts even above 75 %.
  assert.equal(topic({ ...f, foodDays: [day(2000, 2600), day(2000, 2600), day(2000, 2600)], food: { minimum: 2100 } }), "lowIntake");
  // Not training: no topic.
  assert.equal(topic({ ...f, sessions: [], trends: { acwr: { level: "wellBelow" } } }), "day");
  // Today's plan eaten to 90 % ends it.
  assert.equal(topic({ ...f, kcalEaten: 2340 }), "day");
  // Two days in a row, then three days of rest.
  assert.equal(topic(f, [["lowIntake"], ["lowIntake"]]), "day");
  assert.equal(topic(f, [[], ["lowIntake"], ["lowIntake"]]), "day");
  assert.equal(topic(f, [[], [], ["lowIntake"], ["lowIntake"]]), "day");
  assert.equal(topic(f, [["lowIntake"]]), "lowIntake");
  assert.equal(fullyLogged(day(1500, 2600, 3, true)), true);
});

test("recover: a hard session done, Dinner logged, protein under 60 %", () => {
  const f = { now: "19:30", sessions: [{ time: "17:00", done: true, hard: true }], food: { entries: 4, lastAt: "19:00", dinner: true }, protein: { eaten: 70, target: 140 } };
  assert.equal(topic(f), "recover");
  assert.equal(topic({ ...f, protein: { eaten: 90, target: 140 } }), "day");
  assert.equal(topic({ ...f, food: { entries: 3, lastAt: "13:00", dinner: false } }), "day");
});

test("tomorrow: from 17:00 after today's last session, dinner then bedtime phase", () => {
  const f = { now: "18:00", tomorrow: [{ minutes: 120, hard: false }], food: { entries: 2, lastAt: "12:30" } };
  assert.equal(topic(f), "tomorrow.dinner");
  assert.equal(topic({ ...f, food: { entries: 3, lastAt: "18:30", dinner: true } }), "tomorrow.bedtime");
  assert.equal(topic({ ...f, now: "20:00" }), "tomorrow.bedtime");
  assert.equal(topic({ ...f, now: "16:30" }), "day");
  // An evening session still ahead keeps it back.
  assert.equal(topic({ ...f, sessions: [{ time: "19:00", done: false }], food: { entries: 3, lastAt: "17:15" } }), "day");
  // Works without any food log.
  assert.equal(topic({ now: "18:00", race: { daysLeft: 1 } }), "tomorrow.dinner");
  assert.equal(topic({ ...f, tomorrow: [{ minutes: 45, hard: false }] }), "day");
});

test("race: 2 to 14 days out, mornings only", () => {
  assert.equal(topic({ now: "08:00", race: { daysLeft: 10 } }), "race");
  assert.equal(topic({ now: "13:00", race: { daysLeft: 10 } }), "day");
  assert.equal(topic({ now: "08:00", race: { daysLeft: 20 } }), "day");
  assert.equal(topic({ now: "08:00", race: { daysLeft: 10 } }, [["race"], ["race"]]), "day");
});

test("restingTopics: two days in a row rest a topic", () => {
  assert.deepEqual([...restingTopics([["recover"], ["recover", "day"]])], ["recover"]);
  assert.deepEqual([...restingTopics([["recover"], []])], []);
});

const todayData = extra => ({
  sleep: { minutes: 450, need: 480 }, readiness: { score: 70, zone: "green", flags: [] },
  plan: [{ kind: "workout", title: "Gym", sport: "strength", done: false, session: { title: "Gym", time: "17:30", minutes: 60 } }],
  nutrition: { kcal: 900, target: 2600, protein: { eaten: 50, target: 140 }, log: { entries: 2, lastAt: "11:30", dinner: false, minimum: null } },
  tonight: { bedtime: "22:30" }, ...extra
});

test("screenFacts: the topic goes to the AI and to the end of the fingerprint, the usual day adds nothing", () => {
  const fuel = screenFacts("today", todayData({ clock: "15:00" }));
  assert.equal(fuel.facts.topic, "fuel");
  assert.equal(fuel.topic, "fuel");
  assert.match(fuel.fingerprint, /:topic-fuel$/);
  assert.ok(fuel.basis.some(b => b.label === "Energy" || b.label === "Energie"));
  assert.equal(fuel.facts.plan[0].time, "17:30");
  const plain = screenFacts("today", todayData({ clock: "10:00" }));
  assert.equal(plain.facts.topic, "day");
  assert.doesNotMatch(plain.fingerprint, /topic-/);
  assert.ok(!plain.basis.some(b => b.label === "Energy" || b.label === "Energie"));
});

test("recover counts a done gym session", () => {
  const f = { now: "19:30", sessions: [{ time: "17:00", done: true, hard: false, sport: "strength" }], food: { entries: 4, lastAt: "19:00", dinner: true }, protein: { eaten: 60, target: 140 } };
  assert.equal(topic(f), "recover");
  assert.equal(topic({ ...f, sessions: [{ time: "17:00", done: true, hard: false, sport: "ride" }] }), "day");
});

test("lowIntake text with health words is not kept", async () => {
  const { checkedText } = await import("../src/screen-texts.js");
  const facts = { topic: "lowIntake" };
  assert.throws(() => checkedText(facts, JSON.stringify({ text: "Your log is low, see a doctor.", advice: "Eat your plan." })), /health/);
  assert.equal(checkedText(facts, JSON.stringify({ text: "Your food log has been well below your eating plan for a few days.", advice: "Try to eat your full plan today." })).advice, "Try to eat your full plan today.");
});

test("lowIntake and recover: the AI gets no kcal or grams, Proč? keeps them; a number in a lowIntake text is not kept", async () => {
  const { checkedText } = await import("../src/screen-texts.js");
  const info = screenFacts("today", todayData({ clock: "10:00", coachFoodDays: [day(1500), day(1600), day(2500), day(1700)] }));
  assert.equal(info.facts.topic, "lowIntake");
  for (const k of ["kcalEaten", "kcalTarget", "protein", "carbs"]) assert.ok(!(k in info.facts), k);
  assert.ok(info.basis.some(b => b.label === "Energy" || b.label === "Energie"));
  assert.throws(() => checkedText({ topic: "lowIntake" }, JSON.stringify({ text: "You've logged 400 kcal so far.", advice: "Eat your plan." })), /health/);
});

test("fuel: the AI gets no clock time of the last meal; recover: protein is low without grams", () => {
  const fuel = screenFacts("today", todayData({ clock: "15:00" }));
  assert.equal(fuel.facts.topic, "fuel");
  assert.equal(fuel.facts.foodLog.lastAt, null);
  assert.equal(fuel.facts.foodLog.lastMealOver3h, true);
  const rec = screenFacts("today", todayData({ clock: "19:30", plan: [{ kind: "workout", title: "Gym", sport: "strength", done: true, session: { title: "Gym", time: "16:00", minutes: 60 } }],
    nutrition: { kcal: 2200, target: 2600, protein: { eaten: 50, target: 140 }, log: { entries: 4, lastAt: "19:00", dinner: true, minimum: null } } }));
  assert.equal(rec.facts.topic, "recover");
  assert.equal(rec.facts.proteinLow, true);
  assert.ok(!("protein" in rec.facts));
});

test("Before a night shift the topic is never bed, and the evening has no bed phase", () => {
  const f = { now: "20:30", tomorrow: [{ hard: true, minutes: 60 }], sessions: [], food: { dinner: true } };
  assert.equal(todayTopic(f).phase, "bedtime");
  assert.notEqual(todayTopic({ ...f, nightShift: true }).key, "tomorrow");
  const late = screenFacts("today", todayData({ clock: "23:30", tonight: { bedtime: null, wake: null, need: 480, nightShift: true } }));
  assert.equal(late.facts.evening, undefined);
});
