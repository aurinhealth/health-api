import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createD1 } from "./helpers/d1.mjs";
import { grantAiConsent } from "./helpers/consent.mjs";
import { scopedDb } from "../src/tenancy.js";
import { reflectionSignals, rulesReflection, createReflection, listReflections, activityFromRow, dedupeActivities, reflectionInput, reflectionInstructions } from "../src/coach-reflection.js";
import { localDateTime } from "../src/user-time.js";

const DATE = "2026-10-03";
const day = i => new Date(Date.parse(DATE + "T12:00:00Z") - i * 86400000).toISOString().slice(0, 10);
const ride = (i, tss, time = "09:00") => ({ date: day(i), start: day(i) + "T" + time, kind: "ride", name: "Jízda", minutes: 120, tss, source: "intervals" });

// Rides most mornings for five weeks, a lighter last week, today a dog walk before a Z2 ride.
function scenario() {
  const activities = [];
  for (let i = 1; i <= 35; i++) if (i % 7 !== 0) activities.push(ride(i, i <= 7 ? 45 : 90));
  activities.push({ date: DATE, start: DATE + "T08:10", kind: "walk", name: "Procházka", minutes: 50, tss: null, source: "google" });
  activities.push(ride(0, 180, "09:30"));
  const wellness = Array.from({ length: 28 }, (_, i) => ({ id: day(i), ctl: 70, atl: 90, tsb: -20, hrv: 80, restingHR: 48 }));
  const sleep = Array.from({ length: 15 }, (_, i) => ({ date: day(i), durationMin: 450 }));
  return { date: DATE, feedback: { rpe: 7, notes: "těžké nohy" }, workout: { system: "endurance", sport: "ride", name: "Endurance, 240 min" }, activities, wellness, sleep, recentFeedback: [] };
}

test("Z2 ride with heavy legs: RPE, the unusual walk before it and long-term low form", () => {
  const signals = reflectionSignals(scenario()), ids = signals.map(s => s.id);
  assert.equal(ids[0], "rpe_high");
  assert.ok(ids.includes("unusual_before"));
  assert.match(signals.find(s => s.id === "unusual_before").text, /chůze 50 min v 08:10/);
  const form = signals.find(s => s.id === "tsb_chronic");
  assert.ok(form);
  assert.match(form.text, /lehčí poslední týden/);
  assert.ok(!ids.includes("sleep_short") && !ids.includes("hrv_low"));
});

test("a walk before rides that is part of the routine is not flagged", () => {
  const s = scenario();
  for (let i = 1; i <= 10; i++) s.activities.push({ date: day(i), start: day(i) + "T07:30", kind: "walk", name: "Pes", minutes: 30, tss: null, source: "google" });
  const signals = reflectionSignals(s);
  assert.ok(!signals.some(x => x.id === "unusual_before"));
  assert.ok(signals.some(x => x.id === "usual_before"));
});

test("short sleep, low HRV and a load spike are named against the athlete's own normal", () => {
  const s = scenario();
  s.sleep[0] = { date: DATE, durationMin: 330 };
  s.wellness[0] = { ...s.wellness[0], hrv: 60 };
  s.activities.push(ride(1, 250, "17:00"), ride(2, 250, "17:00"));
  const ids = reflectionSignals(s).map(x => x.id);
  for (const id of ["sleep_short", "hrv_low", "load_spike"]) assert.ok(ids.includes(id), id);
});

test("without AI the note quotes the athlete and lists the strongest reasons", () => {
  const s = scenario(), text = rulesReflection({ feedback: s.feedback, workout: s.workout, signals: reflectionSignals(s) });
  assert.match(text, /„těžké nohy“ \(RPE 7\)/);
  assert.match(text, /Před tréninkem: chůze/);
});

test("activities from Intervals.icu and Google Health become one Prague timeline", () => {
  const google = activityFromRow({ start_time: "2026-10-03T06:10:00Z", end_time: "2026-10-03T07:00:00Z", payload_json: JSON.stringify({ exercise: { exerciseType: "WALKING", displayName: "Chůze", activeDuration: "3000s" } }) });
  assert.deepEqual([google.start, google.kind, google.minutes], ["2026-10-03T08:10", "walk", 50]);
  const intervals = activityFromRow({ start_time: "2026-10-03T09:30:00", payload_json: JSON.stringify({ type: "Ride", name: "Z2", moving_time: 14400, icu_training_load: 180 }) });
  const echo = { ...intervals, source: "google", tss: null, start: "2026-10-03T09:35" };
  assert.equal(dedupeActivities([echo, intervals, google]).length, 2);
  assert.equal(localDateTime("2026-01-10T06:00:00Z"), "2026-01-10T07:00");
});

function env(key) {
  const db = grantAiConsent(createD1(), 7);
  return { DB: scopedDb(db, 7), USER_ID: 7, OPENAI_API_KEY: key };
}

test("the note is stored per user; AI writes it when a key is set", async () => {
  const s = scenario(), load = async () => ({ ...s, food: [] });
  const original = globalThis.fetch;
  let request = null;
  globalThis.fetch = async (url, init) => { request = { url, body: JSON.parse(init.body) }; return new Response(JSON.stringify({ model: "test-model", output: [{ content: [{ type: "output_text", text: "Dnešní těžké nohy nejspíš způsobila procházka se psy." }] }] }), { status: 200 }); };
  try {
    const e = env("sk-test");
    const r = await createReflection(e, { date: DATE, workoutId: "w1", rpe: 7, notes: "těžké nohy" }, load);
    assert.equal(r.source, "ai");
    assert.equal(r.aiGenerated, true, "AI Act art. 50(2)");
    assert.match(request.url, /openai\.com/);
    assert.match(request.body.input, /unusual_before/);
    assert.match(request.body.input, /těžké nohy/);
    const stored = await listReflections(e.DB, { date: DATE });
    assert.equal(stored[0].text, "Dnešní těžké nohy nejspíš způsobila procházka se psy.");
    assert.equal(stored[0].workoutId, "w1");
  } finally { globalThis.fetch = original; }
});

test("an AI failure or a missing key falls back to the rule-based note", async () => {
  const s = scenario(), load = async () => ({ ...s, food: [] });
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: "down" } }), { status: 500 });
  try {
    assert.equal((await createReflection(env("sk-test"), { date: DATE, rpe: 7 }, load)).source, "rules");
    assert.equal((await createReflection(env(undefined), { date: DATE, rpe: 7 }, load)).source, "rules");
    assert.equal((await createReflection(env(undefined), { date: DATE, rpe: 7 }, load)).aiGenerated, undefined, "rule note is not marked as AI");
  } finally { globalThis.fetch = original; }
});

test("the AI input is compact and keeps notes as data", () => {
  const s = scenario(), input = reflectionInput({ ...s, signals: reflectionSignals(s), food: [{ consumed_at: DATE + "T07:00:00", recipe_title: "Ovesná kaše", kcal: 450, carbs_g: 70 }], previous: [] });
  assert.equal(input.todayTimeline.map(a => a.kind).join(","), "walk,ride");
  assert.equal(input.todayFood[0].time, "07:00");
  assert.ok(input.last14Days.every(a => a.date < DATE));
});

test("the coach sees the next two days' plan and suggests recovery that fits", () => {
  const s = scenario(), nextDays = [{ date: "x1", planned: [], restDay: true }, { date: "x2", planned: [{ name: "Sweet Spot", type: "Ride", minutes: 90, tss: 95 }], restDay: false }, { date: "x3", planned: [], restDay: true }];
  const input = reflectionInput({ ...s, signals: reflectionSignals(s), food: [], previous: [], nextDays });
  assert.deepEqual(input.nextDays.map(d => d.restDay), [true, false]);
  // No sauna today: a flag for the coach, without the reason.
  assert.equal("saunaOff" in input, false);
  assert.equal(reflectionInput({ ...s, signals: reflectionSignals(s), food: [], previous: [], nextDays, saunaOff: true }).saunaOff, true);
  assert.match(reflectionInstructions, /zítra restDay, napiš, že má zítra volný den/);
  assert.match(reflectionInstructions, /Nevymýšlej trénink, který v plánu není/);
  assert.match(reflectionInstructions, /protažení nebo mobilita .*3–4 cviky/);
  assert.match(reflectionInstructions, /Vybírej volně z celé škály/);
  assert.match(reflectionInstructions, /masáž.*ledová lázeň, kompresní návleky/);
  assert.match(reflectionInstructions, /Sauna, vířivka a ledová lázeň ne při nemoci/);
});

test("RPE feedback starts the coach's note in the background", () => {
  const entry = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(entry, /if\(reflect\)ctx\.waitUntil\(createReflection\(/);
  assert.match(entry, /url\.pathname==='\/app\/api\/coach\/reflections'/);
  assert.match(entry, /coachContext\(\{\.\.\.inputs,availabilityMinutes,manualReadiness,goal,preferences,capabilities,experience,experienceLevels,athleteFeedback,coachNotes,athleteState,/);
});

test("the note after a workout sees HRV and resting HR from the watch, the readiness and the gym sets", async () => {
  const { fillWellness, reflectionSignals, reflectionInput } = await import("../src/coach-reflection.js");
  const days = Array.from({ length: 15 }, (_, i) => new Date(Date.parse("2026-10-14T12:00:00Z") - i * 86400000).toISOString().slice(0, 10));
  const watch = days.map((id, i) => ({ id, hrv: i === 0 ? 40 : 60, restingHR: 50 }));
  const wellness = fillWellness([{ id: "2026-10-14", ctl: 50, atl: 60 }], watch);
  assert.equal(wellness.find(r => r.id === "2026-10-14").ctl, 50);
  assert.equal(wellness.find(r => r.id === "2026-10-14").hrv, 40);
  const signals = reflectionSignals({ date: "2026-10-14", wellness, activities: [], sleep: [] });
  assert.ok(signals.some(s => s.id === "hrv_low"));
  const input = reflectionInput({ date: "2026-10-14", feedback: {}, workout: {}, signals, activities: [], wellness, sleep: [], food: [], recentFeedback: [], previous: [], readiness: { score: 40, zone: "yellow", parts: [], flags: [] }, gym: [{ exercise: "Leg press", set: 1, kg: 100, reps: 10, rpe: 8 }] });
  assert.equal(input.readiness.zone, "yellow");
  assert.equal(input.gymSets[0].exercise, "Leg press");
});

test("with Today's usual range the HRV note follows it (636: dial in range, note below)", () => {
  const body = { hrv: { value: 71, usual: 81, low: 66, high: 99 }, restingHR: { value: 58, usual: 55.6, low: 52, high: 59 } };
  const inRange = reflectionSignals({ date: "2026-11-30", body }).map(s => s.id);
  assert.ok(!inRange.includes("hrv_low") && !inRange.includes("rhr_high"));
  const low = reflectionSignals({ date: "2026-11-30", body: { ...body, hrv: { ...body.hrv, value: 60 } } }).find(s => s.id === "hrv_low");
  assert.match(low.text, /66–99 ms/);
});
