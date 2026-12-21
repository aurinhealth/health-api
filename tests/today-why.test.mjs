import test from "node:test";
import assert from "node:assert/strict";
import { withLang } from "../src/lang.js";
import { todayWhy } from "../src/today-why.js";
import { dayVerdict } from "../src/day-verdict.js";
import { buildToday } from "../src/app-today.js";

const DATE = "2026-10-08";
const day = offset => new Date(Date.parse(DATE + "T12:00:00Z") + offset * 86400000).toISOString().slice(0, 10);
const why = input => withLang("en", () => todayWhy(input));
const verdict = (over = {}) => withLang("en", () => dayVerdict({ score: 78, zone: "green", date: DATE, context: {}, sleep: { minutes: 450 }, ...over }));
const numbers = { sleep: { minutes: 432, need: 485 }, hrv: { value: 55 }, restingHR: { value: 58 } };

test("a day nothing holds back says so, no verdict says nothing", () => {
  assert.equal(why({ verdict: verdict(), ...numbers }), "Nothing in your numbers holds you back today.");
  assert.equal(why({ verdict: null, ...numbers }), null);
});

test("the reason is the one the advice weighs, a short night with its numbers", () => {
  const night = { minutes: 340, need: 485 };
  assert.equal(why({ verdict: verdict({ sleep: night }), ...numbers, sleep: night, off: ["sleep"] }), "A short night: 5 h 40 min of the 8 h 5 min you need.");
  assert.equal(why({ verdict: verdict({ context: { feeling: "tired" } }), ...numbers }), "You feel tired this morning.");
  assert.equal(why({ verdict: verdict({ sleep: night, context: { legs: "fatigued" } }), ...numbers, sleep: night }), "A short night and tired legs.");
});

test("a low readiness names the number that is off", () => {
  const low = verdict({ score: 45, zone: "yellow" });
  assert.equal(why({ verdict: low, ...numbers, off: ["hrv", "restingHR"] }), "Your HRV is below your usual range: 55 ms.");
  assert.equal(why({ verdict: low, ...numbers, off: ["restingHR"] }), "Your resting heart rate is above your usual range: 58.");
  assert.equal(why({ verdict: low, ...numbers }), "Your readiness is below your usual range.");
});

test("a number that is off on a good day is said, and that it changes nothing", () => {
  assert.equal(why({ verdict: verdict(), ...numbers, off: ["sleep"] }), "You slept 7 h 12 min of the 8 h 5 min you need. It doesn't hold you back today.");
});

test("illness, a pause and an injury come without their words", () => {
  assert.equal(why({ verdict: verdict({ checkin: "sick" }), sick: true, ...numbers }), "You marked Sick in your Journal.");
  assert.equal(why({ verdict: verdict({ athleteState: "injured" }), ...numbers }), "Training is paused because of your status.");
  assert.equal(why({ verdict: verdict(), back: true, ...numbers }), "You're coming back from being sick, so a few easy days first.");
  const hurt = why({ verdict: verdict({ context: { memories: ["Left knee pain on stairs"] } }), ...numbers });
  assert.equal(hurt, "You told your coach about a pain or an injury.");
});

test("never 'nothing holds you back' when the day's decision does", () => {
  assert.equal(why({ verdict: verdict(), decision: { recovering: true }, ...numbers }), "Your body is still recovering from recent training.");
  assert.equal(why({ verdict: verdict(), decision: { done: true }, ...numbers }), "Today's training is done, so the rest of the day is for recovery.");
  assert.equal(why({ verdict: verdict(), tired: ["Hamstrings", "Glutes"], ...numbers }), "Still recovering: hamstrings and glutes.");
  assert.equal(why({ verdict: verdict(), eased: true, ...numbers }), "Today's session is lighter because of your cycle.");
  assert.equal(why({ verdict: verdict({ tomorrow: [{ title: "Threshold 4×8", sport: "ride" }] }), ...numbers }), "A hard session is planned for tomorrow: Threshold 4×8.");
});

test("Today sends the reason for today only", () => {
  const wellness = Array.from({ length: 40 }, (_, i) => ({ id: day(i - 39), hrv: i === 39 ? 66 : 56 + (i % 5), restingHR: i === 39 ? 47 : 50 + (i % 3), steps: 8000 }));
  const sessions = Array.from({ length: 20 }, (_, i) => ({ date: day(i - 19), startTime: day(i - 20) + "T21:48:00Z", endTime: day(i - 19) + "T05:02:00Z", durationMin: i === 19 ? 330 : 450, timeInBedMin: 434, stages: { DEEP: 80, REM: 90, LIGHT: 230, AWAKE: 12 } }));
  const input = { date: DATE, health: { wellness }, sleep: { sessions }, profile: { age: 38 }, morning: { athleteState: "active", context: {}, tomorrow: [] } };
  const today = withLang("en", () => buildToday({ ...input, hour: 8 }));
  assert.match(today.why, /^A short night: 5 h 30 min of the .+ you need\.$/);
  assert.equal(withLang("en", () => buildToday({ ...input, hour: null })).why, null);
  const back = withLang("en", () => buildToday({ ...input, hour: 8, morning: { ...input.morning, stateRow: { status: "active", recoveredAt: DATE } } }));
  assert.equal(back.why, "You're coming back from being sick, so a few easy days first.");
});
