import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { withLang, withUnits } from "../src/lang.js";
import { DATA_INTENTS, dataAnswer, dataAnswerText, dataQuestion, dataRange, hm, sleepAverageAnswer, hrvRhrAnswer, trainingWeekAnswer, planComplianceAnswer, weightAnswer, nextWorkoutAnswer } from "../src/coach-data-answers.js";

const DAY = "2026-11-29";
const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const en = fn => withLang("en", fn);
const night = (date, minutes, source = "apple-health") => ({ date, durationMin: minutes, source });

test("durations as the app writes them", () => {
  assert.equal(hm(432), "7 h 12 min");
  assert.equal(hm(45), "45 min");
  assert.equal(hm(120), "2 h");
});

test("sleep average: the period's main nights, the period before and how many were measured", () => en(() => {
  const sessions = [];
  for (let i = 0; i < 30; i++) if (i !== 3) sessions.push(night(shift(DAY, -i), 420));
  for (let i = 30; i < 60; i++) sessions.push(night(shift(DAY, -i), 450));
  sessions.push({ date: DAY, durationMin: 90, nap: true, source: "apple-health" });
  const a = sleepAverageAnswer({ sessions, date: DAY, range: "30d" });
  assert.equal(a.value, "7 h");
  assert.equal(a.sentence, "Average sleep over the last 30 days, 30 min less than the 30 days before. 29 of 30 nights measured.");
  assert.equal(a.source, "From Apple Health, as of today");
  assert.deepEqual(a.open, { route: "sleep" });
  assert.ok(a.why);
}));

test("sleep average: too few nights is not enough data, a thin period before gives no comparison", () => en(() => {
  const few = [night(DAY, 400), night(shift(DAY, -1), 400)];
  const a = sleepAverageAnswer({ sessions: few, date: DAY, range: "30d" });
  assert.equal(a.empty, true);
  assert.equal(a.sentence, "Not enough data yet.");
  const recent = Array.from({ length: 20 }, (_, i) => night(shift(DAY, -i), 400));
  const b = sleepAverageAnswer({ sessions: recent, date: DAY, range: "30d" });
  assert.equal(b.sentence, "Average sleep over the last 30 days. 20 of 30 nights measured.");
}));

test("sleep average in Czech", () => withLang("cs", () => {
  const sessions = Array.from({ length: 182 }, (_, i) => night(shift(DAY, -i), 432, "whoop"));
  const a = sleepAverageAnswer({ sessions, date: DAY, range: "6m" });
  assert.equal(a.value, "7 h 12 min");
  assert.equal(a.sentence, "Průměrný spánek za posledních 6 měsíců. Změřeno 182 z 182 nocí.");
  assert.equal(a.source, "Z WHOOP, k dnešku");
}));

test("HRV and resting heart rate: the chart's average and the band words, never a verdict", () => en(() => {
  const points = (v, n) => Array.from({ length: n }, (_, i) => ({ date: shift(DAY, -i), value: v }));
  const hrv = { weekly: false, points: points(48, 28), latest: { date: DAY, value: 50, state: "within" }, sources: [{ source: "apple-health", from: shift(DAY, -27), to: DAY }] };
  const restingHR = { weekly: false, points: points(52, 27), latest: { date: DAY, value: 47, state: "slightly", side: "below" } };
  const a = hrvRhrAnswer({ hrv, restingHR, date: DAY, range: "30d" });
  assert.equal(a.value, "48 ms");
  assert.equal(a.sentence, "Average HRV over the last 30 days, resting heart rate 52 bpm. Latest morning HRV in your usual range, resting heart rate below your usual range. 28 of 30 mornings measured.");
  assert.equal(a.source, "From Apple Health, as of today");
  assert.deepEqual(a.open, { metric: "hrv", period: "30d" });
  assert.doesNotMatch(a.sentence, /\b(normal|good|bad|low|high)\b/i);
  assert.equal(hrvRhrAnswer({ hrv: { points: [] }, restingHR: {}, date: DAY }).empty, true);
}));

const training = {
  sessions: [
    { date: "2026-11-23", status: "done", sport: "ride", minutes: 90, adherence: "good" },
    { date: "2026-11-24", status: "done", sport: "run", minutes: 45, adherence: "off" },
    { date: "2026-11-25", status: "missed", sport: "swim", minutes: 40 },
    { date: "2026-11-26", status: "done", sport: "walk", minutes: 60, adherence: "offplan" },
    { date: "2026-11-27", status: "done", sport: "ride", minutes: 60, adherence: "offplan" },
    { date: DAY, status: "planned", sport: "run", minutes: 50 }
  ],
  next: { date: "2026-11-30", time: "07:00", title: "Threshold intervals", sport: "ride", minutes: 75 }
};

test("training this week: done workouts by sport, walks left out as Training counts them", () => en(() => {
  const a = trainingWeekAnswer({ training, date: DAY });
  assert.equal(a.value, "3 h 15 min");
  assert.equal(a.sentence, "3 workouts since Monday: ride 2 h 30 min, run 45 min.");
  assert.equal(trainingWeekAnswer({ training: { sessions: [] }, date: DAY }).sentence, "No workouts this week yet.");
}));

test("plan compliance: as planned, differently, missed and still ahead", () => en(() => {
  const a = planComplianceAnswer({ training, date: DAY });
  assert.equal(a.value, "2 of 4");
  assert.equal(a.sentence, "Planned workouts this week: 1 as planned, 1 done differently, 1 missed, 1 still ahead.");
  assert.equal(planComplianceAnswer({ training: { sessions: [] }, date: DAY }).empty, true);
}));

test("weight: latest, the 7-day average and the month's change, in the reader's units", () => {
  const weight = { latest: 78.4, date: "2026-11-27", average: 78.6, change: -0.8 };
  en(() => {
    const a = weightAnswer({ weight, date: DAY });
    assert.equal(a.value, "78.4 kg");
    assert.equal(a.sentence, "7-day average 78.6 kg, 0.8 kg less than a month ago. Last weigh-in Nov 27.");
    assert.equal(a.source, "From your data, as of Nov 27");
    withUnits("imperial", () => assert.equal(weightAnswer({ weight, date: DAY }).value, "172.8 lb"));
  });
  withLang("cs", () => assert.equal(weightAnswer({ weight, date: DAY }).sentence, "Průměr za 7 dní 78,6 kg, o 0,8 kg méně než před měsícem. Poslední vážení 27. 11."));
  assert.equal(weightAnswer({ weight: null, date: DAY }).empty, true);
});

test("next workout: the day in words, its name and length", () => en(() => {
  const a = nextWorkoutAnswer({ training, date: DAY });
  assert.equal(a.value, "Tomorrow at 07:00");
  assert.equal(a.sentence, "Threshold intervals, 1 h 15 min.");
  assert.equal(nextWorkoutAnswer({ training: {}, date: DAY }).empty, true);
  withLang("cs", () => assert.equal(nextWorkoutAnswer({ training: { next: { date: "2026-12-02", sport: "swim", minutes: 40 } }, date: DAY }).value, "Ve středu"));
}));

test("every intent has its question and reads only what it needs", async () => {
  const calls = [];
  const load = {
    sleep: async (s, e) => { calls.push(["sleep", s, e]); return { sessions: [] }; },
    series: async (m, r) => { calls.push(["series", m, r]); return {}; },
    training: async () => { calls.push(["training"]); return training; },
    health: async () => { calls.push(["health"]); return {}; }
  };
  for (const intent of DATA_INTENTS) {
    assert.ok(dataQuestion(intent, "30d"));
    const card = await en(() => dataAnswer({ intent, range: "6m", date: DAY, load }));
    assert.equal(card.intent, intent);
    assert.ok(en(() => dataAnswerText(card)).startsWith("From your data"));
  }
  assert.deepEqual(calls[0], ["sleep", shift(DAY, -364), shift(DAY, 1)]);
  assert.deepEqual(calls.slice(1, 3), [["series", "hrv", "6m"], ["series", "restingHR", "6m"]]);
  assert.equal(await dataAnswer({ intent: "why", date: DAY, load }), null);
  assert.equal(dataRange("weight", "6m"), "30d");
  assert.equal(dataRange("sleep_avg", "2y"), "30d");
});

test("the route answers before the coach's allowance and never calls the AI", () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const at = source.indexOf("url.pathname==='/app/api/assistant/data-answer'");
  assert.ok(at > 0);
  const route = source.slice(at, source.indexOf("\n  }\n", at));
  assert.doesNotMatch(route, /claimCoachMessage|claimFreeReply|callOpenAI|assertAIAccess/);
  assert.match(route, /chatV1On\(env\)/);
  const answers = readFileSync(new URL("../src/coach-data-answers.js", import.meta.url), "utf8");
  assert.doesNotMatch(answers, /openai|callOpenAI/i);
});

test("an answer without data offers no question for the coach (AI)", () => {
  for (const a of [sleepAverageAnswer({ sessions: [], date: DAY }), hrvRhrAnswer({ hrv: {}, restingHR: {}, date: DAY }), trainingWeekAnswer({ training: {}, date: DAY }),
    planComplianceAnswer({ training: {}, date: DAY }), weightAnswer({ weight: null, date: DAY }), nextWorkoutAnswer({ training: {}, date: DAY })]) {
    assert.equal(a.empty, true, a.intent);
    assert.equal(a.why, null, a.intent);
  }
});

test("data that failed to load is never answered as no workouts", async () => {
  const fail = async () => { throw new Error("500"); };
  const load = { sleep: fail, series: fail, training: fail, health: fail };
  for (const intent of DATA_INTENTS) await assert.rejects(dataAnswer({ intent, date: DAY, load }), /500/);
  for (const intent of ["training_week", "plan_compliance", "next_workout"])
    await assert.rejects(dataAnswer({ intent, date: DAY, load: { training: async () => ({ sessions: [], degraded: true }) } }), /in part/);
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const at = source.indexOf("url.pathname==='/app/api/assistant/data-answer'"), route = source.slice(at, source.indexOf("\n  }\n", at));
  assert.match(route, /if\(!r\.ok\)throw/);
  assert.match(route, /status:'failed'/);
});

test("HRV and resting heart rate of different mornings and devices are not one sentence", () => en(() => {
  const hrv = { points: [{ date: shift(DAY, -3), value: 48 }, { date: shift(DAY, -2), value: 50 }], latest: { date: shift(DAY, -2), value: 50, state: "within" }, sources: [{ source: "whoop" }] };
  const restingHR = { points: [{ date: shift(DAY, -1), value: 51 }, { date: DAY, value: 47 }], latest: { date: DAY, value: 47, state: "slightly", side: "below" }, source: "apple-health" };
  const a = hrvRhrAnswer({ hrv, restingHR, date: DAY });
  assert.doesNotMatch(a.sentence, /Latest morning/);
  assert.match(a.sentence, /Latest: HRV \(\w+ \d+\) in your usual range, resting heart rate \(\w+ \d+\) below your usual range\. 4 of 30 mornings measured\./);
  assert.equal(a.source, "From WHOOP (HRV) and Apple Health (resting heart rate), as of today");
}));
