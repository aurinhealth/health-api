import test from "node:test";
import assert from "node:assert/strict";
import {
  CYCLING_WORKOUTS, SYSTEMS, rankWorkoutCandidates, defaultCapabilities, calculateCapabilityUpdate, buildIntervalsEvent,
  parseWorkoutSearchFilters, scheduleWorkoutInIntervals,
  searchWorkoutLibrary, generateWorkout, recordWorkoutFeedback, getCapabilities, getScheduledWorkouts
} from "../src/workout-library.js";
import { renderForEnvironment, intervalsText, step, rep, sec } from "../src/workout-model.js";
import { carbsPerHour } from "../src/workout-explanation.js";
import { rideCarbsPerHour, buildNutritionPlan } from "../src/nutrition-intelligence.js";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";

const byId = id => CYCLING_WORKOUTS.find(w => w.id === id);

test("the catalog is large and genuinely varied across every energy system", () => {
  assert.ok(CYCLING_WORKOUTS.length >= 600, String(CYCLING_WORKOUTS.length));
  assert.equal(new Set(CYCLING_WORKOUTS.map(w => w.id)).size, CYCLING_WORKOUTS.length);
  const templates = new Set(CYCLING_WORKOUTS.map(w => w.family + ":" + w.level));
  assert.ok(templates.size >= 120, String(templates.size));
  for (const system of SYSTEMS.filter(s => s !== "recovery")) {
    const families = new Set(CYCLING_WORKOUTS.filter(w => w.primary_system === system).map(w => w.family));
    assert.ok(families.size >= 3, system + " " + families.size);
  }
  for (const w of CYCLING_WORKOUTS) {
    assert.ok(w.difficulty >= 1 && w.difficulty <= 10, w.id);
    assert.ok(w.target_load > 0 && w.target_load < 450, w.id);
    assert.match(w.intervals_description, /\d+%/, w.id);
  }
});

test("research protocols carry their citation and public references their source", () => {
  const research = CYCLING_WORKOUTS.filter(w => w.source_kind === "research");
  assert.ok(research.length >= 5);
  assert.ok(research.every(w => /\d{4}/.test(w.citation || "")));
  assert.ok(CYCLING_WORKOUTS.filter(w => w.source_kind === "public_reference").every(w => /^https:\/\//.test(w.source_url)));
  assert.equal(CYCLING_WORKOUTS.some(w => /trainerroad|xert|zwift/i.test(w.source_name + " " + (w.source_url || ""))), false);
});

test("difficulty rises along each progression ladder", () => {
  for (const family of ["thr", "ss", "vo2", "tempo", "ana-1min", "sprint-10"]) {
    const at90 = CYCLING_WORKOUTS.filter(w => w.family === family && w.duration_minutes === 90).sort((a, b) => a.level - b.level);
    assert.ok(at90.length >= 3, family);
    assert.ok(at90.at(-1).difficulty > at90[0].difficulty + 1, family);
  }
});

test("90 minute VO2 search ranks a close duration and capability match first", () => {
  const caps = defaultCapabilities(); caps.vo2max.level = 5.8;
  const rows = rankWorkoutCandidates(CYCLING_WORKOUTS, { system: "vo2max", durationMinutes: 90, durationTolerance: 15 }, { readiness: "green", hardBikeDaysRolling7d: 0, phase: "build" }, caps);
  assert.ok(rows.length > 10);
  assert.equal(rows[0].primary_system, "vo2max");
  assert.ok(Math.abs(rows[0].duration_minutes - 90) <= 15);
  assert.ok(Math.abs(rows[0].difficulty - 6.5) <= 1.5);
});

test("long searches include structured rides", () => {
  for (const [system, minutes] of [["endurance", 240], ["tempo", 240], ["sweet_spot", 240], ["threshold", 180], ["vo2max", 180]]) {
    const rows = rankWorkoutCandidates(CYCLING_WORKOUTS, { system, durationMinutes: minutes, durationTolerance: 15 });
    assert.ok(rows.length > 0, system);
    assert.equal(rows[0].duration_minutes, minutes, system);
    assert.ok(JSON.parse(rows[0].structure_json).length >= 3, system);
  }
});

test("red readiness strongly penalizes hard sessions", () => {
  const caps = defaultCapabilities(); caps.vo2max.level = 7;
  const green = rankWorkoutCandidates(CYCLING_WORKOUTS, { system: "vo2max", durationMinutes: 90 }, { readiness: "green" }, caps)[0];
  const red = rankWorkoutCandidates(CYCLING_WORKOUTS, { system: "vo2max", durationMinutes: 90 }, { readiness: "red" }, caps)[0];
  assert.ok(green.suitability > red.suitability);
});

test("duration tolerance and maximum difficulty are hard filters", () => {
  const rows = rankWorkoutCandidates(CYCLING_WORKOUTS, { system: "vo2max", durationMinutes: 90, durationTolerance: 5, maxDifficulty: 6 }, { readiness: "green" });
  assert.ok(rows.length > 0);
  assert.ok(rows.every(w => Math.abs(w.duration_minutes - 90) <= 5 && w.difficulty <= 6));
});

test("empty optional search fields do not become zero", () => {
  const filters = parseWorkoutSearchFilters(new URLSearchParams("system=vo2max&load=&maxDifficulty=&duration=&environment=outdoor"));
  assert.equal(filters.targetLoad, undefined);
  assert.equal(filters.maxDifficulty, undefined);
  assert.equal(filters.durationMinutes, undefined);
  assert.equal(filters.environment, "outdoor");
  assert.equal(filters.sport, "ride");
});

test("successful feedback progresses capability and failed execution reduces it", () => {
  const w = CYCLING_WORKOUTS.find(x => x.primary_system === "threshold" && x.difficulty > 5);
  const current = { level: 5, confidence: .4, attempts: 4, successes: 3 };
  const success = calculateCapabilityUpdate(current, w, { completedPercent: 100, rpe: 7.5, survey: "completed" });
  const failed = calculateCapabilityUpdate(current, w, { completedPercent: 60, rpe: 10, survey: "failed" });
  assert.ok(success.level > current.level);
  assert.ok(failed.level < current.level);
  assert.equal(success.attempts, 5);
});

test("automatic activity matching does not claim interval completion", () => {
  const current = { level: 5, confidence: .4, attempts: 4, successes: 3 };
  const result = calculateCapabilityUpdate(current, { difficulty: 6 }, { completedPercent: 100, survey: "auto_completed" });
  assert.equal(result.level, 5);
  assert.equal(result.attempts, 4);
});

test("indoor keeps prescribed targets; genuine sprints are free indoors and outdoors", () => {
  const sprint = byId("pfd-sprint-10-8-75");
  const indoor = renderForEnvironment(sprint, "indoor"), outdoor = renderForEnvironment(sprint, "outdoor");
  assert.equal(indoor.intervals_type, "VirtualRide");
  assert.equal(outdoor.intervals_type, "Ride");
  assert.match(indoor.intervals_description, /- 10s freeride 110-125rpm/);
  assert.match(outdoor.intervals_description, /- 10s freeride 110-125rpm/);
  const threshold = renderForEnvironment(byId("pfd-thr-3x12-90"), "outdoor");
  assert.match(threshold.intervals_description, /12m 95-101%/);
  assert.equal(JSON.parse(threshold.structure_json)[0].durationMinutes, 15);
  assert.ok(outdoor.environment_notes.length > 0);
  // Trainer-only protocols stay indoor.
  assert.equal(renderForEnvironment(byId("research-tabata"), "outdoor").environment, "indoor");
  assert.equal(rankWorkoutCandidates(CYCLING_WORKOUTS, { environment: "outdoor" }).some(w => w.id === "research-tabata"), false);
});

test("Intervals text expresses repeats, short steps and cadence", () => {
  const text = intervalsText([step(10, 55, "90"), rep(3, [step(sec(30), 120, "100-110"), step(sec(15), 55)]), step(10, 50)], { sport: "ride" });
  assert.match(text, /^Warmup\n- 10m 55% 90rpm intensity=warmup/);
  assert.match(text, /Main Set 3x\n- 30s 120% 100-110rpm intensity=interval\n- 15s 55% intensity=recovery/);
  assert.match(text, /Cooldown\n- 10m 50% intensity=cooldown$/);
  // A steady block between warm-up and cool-down is active riding, not a recovery.
  assert.match(intervalsText([step(10, 55), step(60, 68), step(10, 50)]), /- 60m 68% intensity=active/);
  // Running uses its own bands: 85 % of threshold speed is still easy.
  assert.match(intervalsText([step(10, 75), rep(5, [step(3, 105), step(2, 70)]), step(8, 72)], { sport: "run" }), /Main Set 5x\n- 3m 105% Pace intensity=interval\n- 2m 70% Pace intensity=recovery/);
});

test("the planned event reads like IcuSync: kinds, one focus line with watts, carbs and the start time given", () => {
  const w = byId("pfd-vo2-5x4x112-90");
  const event = buildIntervalsEvent(w, "2026-10-19", "indoor", { thresholds: { ftp: 260, indoorFtp: 260 }, startTime: "20:00" });
  assert.equal(event.start_date_local, "2026-10-19T20:00:00");
  assert.equal(event.carbs_per_hour, 60);
  const [focus, , steps] = event.description.split("\n");
  assert.match(focus, /^Zaměření: VO2max na trenažéru, 90 min\. Hlavní část: 5× 4 min na 112 % FTP \(≈ 291 W\)/);
  assert.match(focus, /Sacharidy cca 60 g\/h\.$/);
  assert.equal(steps, "Warmup");
  assert.doesNotMatch(event.description, /ERG|ventilátor/);
  assert.match(event.description, /Main Set 5x\n- 4m 112% .*intensity=interval/);
  // Without a time it has none (midnight, as the gym); an easy short ride needs no carbs.
  const easy = buildIntervalsEvent(CYCLING_WORKOUTS.find(x => x.primary_system === "recovery" && x.duration_minutes <= 60), "2026-10-19");
  assert.equal(easy.start_date_local, "2026-10-19T00:00:00");
  assert.equal(easy.carbs_per_hour, undefined);
});

test("carbs per hour grow with the kind of session and its length", () => {
  // Up to 45 min nothing is needed during the session (IOC 2011, ACSM 2016).
  for (const system of ["recovery", "endurance", "tempo", "sweet_spot", "threshold", "vo2max", "anaerobic", "sprint"]) {
    assert.equal(carbsPerHour(30, system), null, system);
    assert.equal(carbsPerHour(45, system), null, system);
  }
  // Lengths 60 / 90 / 150 min (Petr 2026-11-26).
  assert.equal(carbsPerHour(60, "endurance"), 30);
  assert.equal(carbsPerHour(60, "threshold"), 40);
  assert.equal(carbsPerHour(90, "sweet_spot"), 60);
  assert.equal(carbsPerHour(120, "endurance"), 60);
  assert.equal(carbsPerHour(170, "endurance"), 75);
  assert.equal(carbsPerHour(240, "endurance"), 75);
  assert.equal(carbsPerHour(45, "recovery"), null);
  assert.equal(carbsPerHour(60, "endurance", "run"), null);
  assert.equal(carbsPerHour(75, "endurance", "run"), 30);
  assert.equal(carbsPerHour(150, "endurance", "run"), 45);
  // A gym session or a swim needs no carbs per hour, never the ride table.
  assert.equal(carbsPerHour(90, "endurance", "gym"), null);
  assert.equal(carbsPerHour(90, "endurance", "swim"), null);
});

test("the day's ride fuelling gives the same g/h as the workout card", () => {
  assert.equal(rideCarbsPerHour({ durationHours: 0.75, intensity: true }), 0);
  assert.equal(rideCarbsPerHour({ durationHours: 1, intensity: true }), carbsPerHour(60, "threshold"));
  assert.equal(rideCarbsPerHour({ durationHours: 2.5, intensity: false }), carbsPerHour(150, "endurance"));
  const ride = buildNutritionPlan({ cycling: { nextRide: { name: "VO2", durationHours: 0.5, intensity: true } } }).fueling.plannedRide;
  assert.equal(ride.carbsPerHourGrams, 0);
  assert.equal(ride.carbsDuringRideGrams, 0);
  const long = buildNutritionPlan({ cycling: { nextRide: { name: "Long", durationHours: 3, intensity: false } } }).fueling.plannedRide;
  assert.equal(long.carbsPerHourGrams, carbsPerHour(180, "endurance"));
  assert.equal(long.carbsDuringRideGrams, 3 * carbsPerHour(180, "endurance"));
});

test("Intervals event is deterministic per environment", () => {
  const w = byId("pfd-vo2-5x4x112-90");
  const indoor = buildIntervalsEvent(w, "2026-10-03"), outdoor = buildIntervalsEvent(w, "2026-10-03", "outdoor");
  assert.equal(indoor.external_id, "pfd-library:pfd-vo2-5x4x112-90:2026-10-03");
  assert.equal(outdoor.external_id, "pfd-library:pfd-vo2-5x4x112-90:2026-10-03:outdoor");
  assert.equal(indoor.category, "WORKOUT");
  assert.equal(indoor.type, "VirtualRide");
  assert.equal(outdoor.type, "Ride");
  assert.match(indoor.description, /5x/);
  assert.ok(indoor.load_target > 0);
  // Only the key tags go out: Intervals prints them after the name.
  assert.deepEqual(indoor.tags, ["indoor", "vo2max"]);
  assert.deepEqual(outdoor.tags, ["outdoor", "vo2max"]);
});

// Real SQL through the user-scoped facade.
function users() { const raw = createD1(); raw.sqlite.exec("CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY,user_id INTEGER,source_family TEXT,data_type TEXT,external_id TEXT,sample_time TEXT,start_time TEXT,end_time TEXT,payload_json TEXT,updated_at TEXT,UNIQUE(user_id,source_family,data_type,external_id))"); return { raw, alice: scopedDb(raw, 1), bob: scopedDb(raw, 2) }; }
async function withIntervals(fn) {
  const original = globalThis.fetch; let calls = 0;
  // Counts writes; reading the athlete's FTP is a GET.
  globalThis.fetch = async (_, opts = {}) => { if ((opts.method || "GET") !== "GET") calls++; return new Response(JSON.stringify([{ id: 100 + calls, category: "WORKOUT" }]), { status: 200, headers: { "Content-Type": "application/json" } }); };
  try { await fn(() => calls); } finally { globalThis.fetch = original; }
}

test("scheduling is idempotent per user and separate between users", async () => {
  const { alice, bob } = users(), args = { workoutId: "pfd-vo2-5x4x112-90", date: "2026-10-03", confirm: true };
  await withIntervals(async calls => {
    assert.equal((await scheduleWorkoutInIntervals({ INTERVALS_API_KEY: "a" }, alice, args)).status, "ok");
    assert.equal((await scheduleWorkoutInIntervals({ INTERVALS_API_KEY: "a" }, alice, args)).status, "already_scheduled");
    assert.equal((await scheduleWorkoutInIntervals({ INTERVALS_API_KEY: "a" }, alice, { ...args, environment: "outdoor" })).status, "ok");
    assert.equal((await scheduleWorkoutInIntervals({ INTERVALS_API_KEY: "b" }, bob, args)).status, "ok");
    assert.equal(calls(), 3);
  });
  assert.equal((await getScheduledWorkouts(alice)).length, 2);
  assert.equal((await getScheduledWorkouts(bob)).length, 1);
  assert.equal((await scheduleWorkoutInIntervals({}, alice, {...args,date:'2026-10-04'})).sync.status,'not_connected');
});

test("the week plan's time goes with the workout into the calendar", async () => {
  const { raw, alice } = users();
  const r = await scheduleWorkoutInIntervals({}, alice, { workoutId: "pfd-vo2-5x4x112-90", date: "2026-10-05", confirm: true, startTime: "18:00" });
  assert.equal(r.status, "ok");
  assert.equal(JSON.parse(raw.sqlite.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=1 AND data_type='planned-workout'").get().payload_json).start_date_local, "2026-10-05T18:00:00");
  const anytime = await scheduleWorkoutInIntervals({}, alice, { workoutId: "pfd-vo2-5x4x112-90", date: "2026-10-06", confirm: true, startTime: "25:99" });
  assert.equal(anytime.status, "ok");
  assert.match(raw.sqlite.prepare("SELECT start_time FROM health_datapoints WHERE user_id=1 AND start_time LIKE '2026-10-06%'").get().start_time, /T00:00:00$/);
});

test("feedback changes only the reviewer's capability", async () => {
  const { alice, bob } = users();
  const result = await recordWorkoutFeedback(alice, { workoutId: "pfd-thr-3x12-90", scheduledDate: "2026-10-01", completedPercent: 100, rpe: 6 });
  assert.ok(result.after > result.before);
  assert.equal((await getCapabilities(alice)).threshold.level, result.after);
  assert.equal((await getCapabilities(bob)).threshold.level, 1);
  await assert.rejects(recordWorkoutFeedback(alice, { workoutId: "pfd-thr-3x12-90", scheduledDate: "2026-10-01", rpe: 6 }), /už má uložené/);
});

test("search renders the chosen environment and reports the catalog size", async () => {
  const { alice } = users();
  const result = await searchWorkoutLibrary(alice, { system: "threshold", durationMinutes: 90, environment: "outdoor", limit: 5 }, { readiness: "green" });
  assert.equal(result.environment, "outdoor");
  assert.ok(result.catalogSize >= 600);
  assert.ok(result.workouts.every(w => w.intervals_type === "Ride" && w.primary_system === "threshold" || w.secondary_system === "threshold"));
});

const coach = (kind, readiness = "green", extra = {}) => ({ readiness: { status: readiness }, load: { hardBikeDaysRolling7d: 0 }, constraints: { phase: "build" }, recommendation: { session: { kind, durationMinutes: 90 }, progression: { targetDifficulty: 6 }, adaptations: [] }, ...extra });

test("generate picks the coach's system near the target difficulty and varies on request", async () => {
  const { alice } = users();
  const first = await generateWorkout(alice, { date: "2026-10-05", coach: coach("threshold") });
  assert.equal(first.status, "ok");
  assert.ok([first.workout.primary_system, first.workout.secondary_system].includes("threshold"));
  assert.ok(Math.abs(first.workout.duration_minutes - 90) <= 15);
  assert.ok(Math.abs(first.workout.difficulty - 6) <= 1.5);
  const second = await generateWorkout(alice, { date: "2026-10-05", coach: coach("threshold"), variant: 1 });
  assert.notEqual(second.workout.family, first.workout.family);
  assert.ok(first.alternatives.length >= 2);
  const easy = await generateWorkout(alice, { date: "2026-10-05", coach: coach("recovery", "red"), availabilityMinutes: 45, environment: "outdoor" });
  assert.equal(easy.workout.primary_system, "recovery");
  assert.equal(easy.environment, "outdoor");
  assert.equal(easy.workout.intervals_type, "Ride");
});

test("a system filter ranks workouts of that primary system first", () => {
  for (const system of ["vo2max", "threshold", "anaerobic"]) {
    const top = rankWorkoutCandidates(CYCLING_WORKOUTS, { system, durationMinutes: 90 }, { readiness: "green" }).slice(0, 5);
    assert.ok(top.every(w => w.primary_system === system), system + ": " + top.map(w => w.id).join(","));
  }
});

test("the library filters by a difficulty band", () => {
  const rows = rankWorkoutCandidates(CYCLING_WORKOUTS, { minDifficulty: 4, maxDifficulty: 6.5 });
  assert.ok(rows.length > 0);
  assert.ok(rows.every(w => w.difficulty >= 4 && w.difficulty <= 6.5));
});

test("a step between two whole-number zone bands belongs to the lower one, not to sprint", async () => {
  const { zoneOf, CYCLING_ZONES, RUNNING_ZONES } = await import("../src/workout-model.js");
  assert.equal(zoneOf(75.5), "endurance");
  assert.equal(zoneOf(75.5, CYCLING_ZONES), "endurance");
  assert.equal(zoneOf(77.5, RUNNING_ZONES), "recovery");
  assert.equal(zoneOf(150.5), "anaerobic");
  // Whole numbers keep their band, in both sports.
  for (const zones of [CYCLING_ZONES, RUNNING_ZONES]) for (const [name, lo, hi] of zones) for (let v = lo; v <= hi; v++) assert.equal(zoneOf(v, zones), name, String(v));
  assert.equal(zoneOf(500), "sprint");
});

test("saving again with a time of day moves the workout already in the calendar", async () => {
  const { alice } = users(), args = { workoutId: "pfd-vo2-5x4x112-90", date: "2026-10-03", confirm: true };
  await withIntervals(async () => {
    const first = await scheduleWorkoutInIntervals({ INTERVALS_API_KEY: "a" }, alice, args);
    const again = await scheduleWorkoutInIntervals({ INTERVALS_API_KEY: "a" }, alice, { ...args, startTime: "18:00" });
    assert.equal(again.status, "already_scheduled");
    assert.equal(again.eventId, first.eventId);
    const row = await alice.prepare("SELECT start_time FROM health_datapoints WHERE user_id=? AND external_id=?").bind(alice.userId, first.eventId).first();
    assert.equal(String(row.start_time).slice(0, 16), "2026-10-03T18:00");
  });
});

test("a plan's race leg is saved marked as a race, and an older one gets the mark when saved again", async () => {
  const { raw, alice } = users(), args = { workoutId: "race-run-5-24-p102-leg", date: "2026-11-08", confirm: true, environment: "outdoor" };
  const r = await scheduleWorkoutInIntervals({}, alice, args);
  assert.equal(r.status, "ok");
  const id = r.eventId.replace(/^planned:/, "");
  const event = () => JSON.parse(raw.sqlite.prepare("SELECT event_json FROM local_workouts WHERE id=?").get(id).event_json);
  assert.equal(event().race, true);
  assert.equal(event().moving_time, 24 * 60, "only the race: the next leg starts when it ends");
  // Saved before the mark existed: the same save adds it.
  raw.sqlite.prepare("UPDATE local_workouts SET event_json=? WHERE id=?").run(JSON.stringify({ ...event(), race: undefined }), id);
  assert.equal(event().race, undefined);
  assert.equal((await scheduleWorkoutInIntervals({}, alice, args)).status, "already_scheduled");
  assert.equal(event().race, true);
  const easy = await scheduleWorkoutInIntervals({}, alice, { workoutId: "pfd-vo2-5x4x112-90", date: "2026-11-08", confirm: true });
  assert.equal(JSON.parse(raw.sqlite.prepare("SELECT event_json FROM local_workouts WHERE id=?").get(easy.eventId.replace(/^planned:/, "")).event_json).race, undefined);
});

// Training › Levels (adaptive plans point 4).
test("levels: the types a sport trains, today's change and the days since the last one", async () => {
  const { levelRows, LEVEL_TYPES } = await import("../src/workout-library.js");
  const caps = { threshold: { level: 4.62, updated_at: "2026-12-09T17:00:00.000Z" }, anaerobic: { level: 3.2, updated_at: "2026-11-04 08:00:00" }, endurance: { level: 3 } };
  const rows = levelRows("ride", caps, [{ sport: "ride", system: "threshold", delta: .18 }, { sport: "ride", system: "threshold", delta: .22 }, { sport: "run", system: "threshold", delta: .3 }], "2026-12-09");
  assert.deepEqual(rows.map(r => r.system), LEVEL_TYPES.ride);
  assert.deepEqual(rows.find(r => r.system === "threshold"), { system: "threshold", level: 4.6, today: .4, lastDays: 0 });
  assert.deepEqual(rows.find(r => r.system === "anaerobic"), { system: "anaerobic", level: 3.2, today: null, lastDays: 35 });
  assert.deepEqual(rows.find(r => r.system === "endurance"), { system: "endurance", level: 3, today: null, lastDays: null });
  assert.ok(!LEVEL_TYPES.run.includes("sweet_spot") && LEVEL_TYPES.swim.length === 3);
});

test("levels: a rated workout shows as today's change, for its own athlete only", async () => {
  const { trainingLevels } = await import("../src/workout-library.js");
  const { alice, bob } = users();
  const r = await recordWorkoutFeedback(alice, { workoutId: "pfd-vo2-5x4x112-90", scheduledDate: "2026-10-03", rpe: 6 });
  const row = (await trainingLevels(alice, "2026-10-03")).find(s => s.sport === "ride").types.find(t => t.system === "vo2max");
  assert.equal(row.level, Math.round(r.after * 10) / 10);
  assert.equal(row.today, Math.round((r.after - r.before) * 10) / 10);
  assert.equal((await trainingLevels(bob, "2026-10-03")).find(s => s.sport === "ride").types.find(t => t.system === "vo2max").today, null);
  assert.equal((await trainingLevels(alice, "2026-10-04")).find(s => s.sport === "ride").types.find(t => t.system === "vo2max").today, null);
});

test("levels: the day's rise with how many of the type's workouts rose in a row", async () => {
  const { levelRise } = await import("../src/workout-library.js");
  const { alice, bob } = users();
  assert.equal(await levelRise(alice, "2026-10-03"), null);
  const a = await recordWorkoutFeedback(alice, { workoutId: "pfd-thr-3x12-90", scheduledDate: "2026-10-01", rpe: 6 });
  const b = await recordWorkoutFeedback(alice, { workoutId: "pfd-thr-3x12-90", scheduledDate: "2026-10-03", rpe: 6 });
  assert.deepEqual(await levelRise(alice, "2026-10-03"), { sport: "ride", system: "threshold", before: a.after, after: b.after, streak: 2 });
  assert.equal(await levelRise(alice, "2026-10-04"), null);
  assert.equal(await levelRise(bob, "2026-10-03"), null);
  // The automatic rating and the athlete's own are one workout, and an older workout rated late does not break the row.
  const { bob: carl } = users();
  const auto = await recordWorkoutFeedback(carl, { workoutId: "pfd-thr-3x12-90", scheduledDate: "2026-10-03", survey: "auto_completed", intensityRatio: 1.05 });
  const own = await recordWorkoutFeedback(carl, { workoutId: "pfd-thr-3x12-90", scheduledDate: "2026-10-03", rpe: 6 });
  await recordWorkoutFeedback(carl, { workoutId: "pfd-thr-3x12-90", scheduledDate: "2026-09-20", completedPercent: 50, survey: "failed" });
  const rise = await levelRise(carl, "2026-10-03");
  assert.deepEqual([rise.before, rise.streak], [auto.before, 1]);
  assert.ok(rise.after > auto.after || rise.after === own.after);
});
