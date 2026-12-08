import test from "node:test";
import assert from "node:assert/strict";
import { CYCLING_WORKOUTS } from "../src/cycling-workouts.js";
import { RUNNING_WORKOUTS } from "../src/running-workouts.js";
import { SWIMMING_WORKOUTS } from "../src/swimming-workouts.js";
import { generateWorkout } from "../src/workout-library.js";
import { hrZones } from "../src/training-zones.js";
import { explainWorkout } from "../src/workout-explanation.js";
import { planWeek, getTemplate } from "../src/training-plans.js";
import { capWeekTargets, withOpenWater } from "../src/adaptive-week.js";
import { adaptStructure } from "../src/workout-model.js";
import { painfulExercises, generateStrengthPlan } from "../src/strength-generator.js";
import { warmupFor, stretchingFor } from "../src/stretching.js";

function memoryDb() {
  const rows = [];
  return {
    userId: 1,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async run() { return { success: true }; },
            async first() { return null; },
            async all() {
              if (/FROM workout_library/i.test(sql)) return { results: rows };
              return { results: [] };
            }
          };
        },
        async run() { return { success: true }; },
        async first() { return null; },
        async all() { return { results: [] }; }
      };
    }
  };
}

test("CYK-1: generateWorkout returns openers on T-1 and race-warmup on T-0 (never empty)", async () => {
  const db = memoryDb();
  const openers = await generateWorkout(db, {
    sport: "ride", environment: "indoor", date: "2026-06-20",
    coach: { readiness: { status: "green" }, recommendation: { session: { kind: "openers", durationMinutes: 45 } } }
  });
  assert.equal(openers.status, "ok");
  assert.equal(openers.workout.family, "openers");

  const race = await generateWorkout(db, {
    sport: "ride", environment: "indoor", date: "2026-06-21",
    coach: { readiness: { status: "green" }, recommendation: { session: { kind: "race", durationMinutes: 30 } } }
  });
  assert.equal(race.status, "ok");
  assert.equal(race.workout.family, "race-warmup");
});

test("CYK-2: maxHr without lthr falls back to 5-zone %HRmax so easy steps never get 170–190 bpm", () => {
  const zones = hrZones({ maxHr: 190 });
  assert.equal(zones.length, 5);
  assert.ok(zones[0].bpmHigh < 130, `Z1 high should be <130, got ${zones[0].bpmHigh}`);
  const thr = CYCLING_WORKOUTS.find(w => w.id === "pfd-thr-3x10-75");
  const exp = explainWorkout(thr, { thresholds: { maxHr: 190, hrZones: zones }, sport: "ride" });
  const warmup = exp.steps[0].steps[0];
  const recovery = exp.steps[1].steps[1];
  assert.ok(warmup.hrHigh < 140, `Warmup HR should be easy, got ${warmup.hrLow}-${warmup.hrHigh}`);
  assert.ok(recovery.hrHigh < 130, `Recovery HR should be Z1, got ${recovery.hrLow}-${recovery.hrHigh}`);
});

test("CYK-11: PUBLIC_REFERENCES contain no real team, athlete, or competitor names", () => {
  const forbidden = /\b(UAE|Poga[cč]ar|Pidcock|Langvad|JOIN|TrainingPeaks|Cycling Weekly)\b/i;
  for (const w of CYCLING_WORKOUTS) {
    const text = [w.name, w.source_name, w.source_url, w.license_note, w.attribution, w.description].filter(Boolean).join(" ");
    assert.ok(!forbidden.test(text), `Forbidden name found in ${w.id}: ${text}`);
  }
});

test("BEH-1: planWeek returning week 1 drops quality and MP/progressive long finish", () => {
  const plan = { templateId: "run-half", startDate: "2026-05-11", returnFrom: "2026-06-15", returnWeeks: 2 };
  const w1 = planWeek(plan, "2026-06-15");
  assert.equal(w1.spec.returning, true);
  assert.equal(w1.spec.q.length, 0);
  assert.equal(w1.spec.long.family, "run-long");
  assert.ok(w1.spec.long.minutes <= 70, `Expected reduced long run, got ${w1.spec.long.minutes}`);

  const w2 = planWeek(plan, "2026-06-22");
  assert.equal(w2.spec.returning, true);
  assert.ok(w2.spec.q.length <= 1);
  assert.ok(!["run-long-progressive", "run-long-mp"].includes(w2.spec.long.family));
});

test("BEH-2: run-easy and run-long stay in aerobic Z2 (<=80% threshold speed)", () => {
  const easy = RUNNING_WORKOUTS.find(w => w.id === "run-easy-45");
  const long = RUNNING_WORKOUTS.find(w => w.id === "run-long-90");
  const easySteps = JSON.parse(easy.structure_json);
  const longSteps = JSON.parse(long.structure_json);
  assert.ok(easySteps[1].power <= 80, `run-easy power should be <=80, got ${easySteps[1].power}`);
  assert.ok(longSteps[1].power <= 80, `run-long power should be <=80, got ${longSteps[1].power}`);
});

test("TRI-1: capWeekTargets never trims race-day legs on Ironman / 70.3", () => {
  const targets = {
    items: [
      { date: "2026-06-21", sport: "swim", role: "race", minutes: 77, tss: 90 },
      { date: "2026-06-21", sport: "ride", role: "race", minutes: 307, tss: 260 },
      { date: "2026-06-21", sport: "run", role: "race", minutes: 229, tss: 240 }
    ]
  };
  const prefs = { availability: { 6: { minutes: 240 } } };
  const capped = capWeekTargets(targets, prefs, [], {});
  assert.deepEqual(capped.items.map(x => x.minutes), [77, 307, 229]);
});

test("TRI-2: Full Ironman and 70.3 build continuous swims past 1500m", () => {
  const half = getTemplate("tri-half");
  const full = getTemplate("tri-full");
  const maxHalf = Math.max(...half.weeks.map(w => w.sports?.swim?.long?.level || 0));
  const maxFull = Math.max(...full.weeks.map(w => w.sports?.swim?.long?.level || 0));
  assert.ok(maxHalf >= 8, `tri-half max swim level should be >=8 (2000m), got ${maxHalf}`);
  assert.ok(maxFull >= 10, `tri-full max swim level should be >=10 (3000m), got ${maxFull}`);
});

test("TRI-3: withOpenWater skips pool CSS intervals and outdoor adaptStructure preserves rests", () => {
  const items = [
    { date: "2026-05-11", sport: "swim", role: "long", minutes: 39, plan: { family: "swim-continuous" } },
    { date: "2026-05-14", sport: "swim", role: "quality", minutes: 40, plan: { family: "swim-css" } }
  ];
  const out = withOpenWater(items, { start: "2026-05-11", openWater: "season" });
  assert.equal(out[0].openWater, true);
  assert.equal(out[1].openWater, undefined);

  const css = SWIMMING_WORKOUTS.find(w => w.id === "swim-css-3x400");
  const adapted = adaptStructure(JSON.parse(css.structure_json), "outdoor", "swim");
  const mainBlock = adapted.find(b => Array.isArray(b.steps) && b.repeats === 3);
  assert.equal(mainBlock.steps.length, 2, "Rest step should be preserved as active recovery");
  assert.ok(mainBlock.steps[1].power <= 82);
  const allNotes = adapted.flatMap(b => Array.isArray(b.steps) ? b.steps.map(s => s.note || "") : [b.note || ""]).join(" ");
  assert.ok(!/piškot/i.test(allNotes), `Pull buoy note should be stripped outdoors: ${allNotes}`);
});

test("GYM-1: back and shoulder pain exclude lumbar flexion/axial and shoulder impingement exercises", () => {
  const back = painfulExercises(["Bolí mě spodní záda / bedra"]);
  for (const ex of ["Barbell back squat", "Hyperextension", "Abs bench crunch", "Dumbbell Russian Twist", "Kettlebell swing", "Barbell overhead press"]) {
    assert.ok(back.avoid.has(ex), `${ex} should be excluded for back pain`);
  }
  const shoulder = painfulExercises(["Bolí mě levé rameno při tlacích"]);
  for (const ex of ["Pec deck", "Cable upright row", "Dumbbell Front Raise", "Push-up", "Pull-up", "Lat pulldown"]) {
    assert.ok(shoulder.avoid.has(ex), `${ex} should be excluded for shoulder pain`);
  }
});

test("GYM-2: warmupFor and stretchingFor filter contraindicated moves for knee, back, and shoulder pain", () => {
  const rows = [["WORK", "quads"], ["WORK", "hamstrings"], ["WORK", "chest"], ["WORK", "core"], ["WORK", "shoulders"]];
  const kneeWarmup = warmupFor(rows, x => x, { pain: ["knee"] });
  const kneeStretch = stretchingFor(rows, x => x, { pain: ["knee"] });
  assert.ok(!kneeWarmup.items.some(i => ["squat", "squat_to_stand", "goblet_prying", "worlds_greatest"].includes(i.id)));
  assert.ok(!kneeStretch.items.some(i => ["child", "quad"].includes(i.id)));

  const backWarmup = warmupFor(rows, x => x, { pain: ["back"] });
  const backStretch = stretchingFor(rows, x => x, { pain: ["back"] });
  assert.ok(!backWarmup.items.some(i => ["jefferson_curl", "inchworm", "hip_hinge_drill"].includes(i.id)));
  assert.ok(!backStretch.items.some(i => ["abs_stretch", "hamstring"].includes(i.id)));

  const shoulderWarmup = warmupFor(rows, x => x, { pain: ["shoulder"] });
  const shoulderStretch = stretchingFor(rows, x => x, { pain: ["shoulder"] });
  assert.ok(!shoulderWarmup.items.some(i => ["dumbbell_halo", "chest_openers", "band_dislocates"].includes(i.id)));
  assert.ok(!shoulderStretch.items.some(i => ["wall_shoulder_opener", "dead_hang"].includes(i.id)));
});

test("GYM-3: recent long trail run triggers legProtection and blocks Squat Jump plyometrics", () => {
  const context = {
    date: "2026-06-15",
    profile: { mainSport: "running" },
    trainingSetup: { daysPerWeek: 3, experience: "intermediate", stations: ["barbell", "dumbbells", "cables", "machines", "adjustable_bench", "floor_mats"] },
    adaptive: { recovery: { score: 85, zone: "green" }, strengthVolumeModifier: 1 },
    athleteState: { status: "active", memories: [] },
    running: { recentActivities: [{ date: "2026-06-14", name: "Long trail run", durationHours: 2.5, tss: 180, type: "Run" }], plannedWorkouts: [] },
    cycling: { recentActivities: [], plannedWorkouts: [] },
    strength: { history: [], plannedSessions: [] }
  };
  const plan = generateStrengthPlan(context, { durationMinutes: 60 });
  assert.equal(plan.protectedLegs, true, "Legs should be protected after 2.5h trail run");
  const names = plan.rows.filter(r => r[0] === "WORK").map(r => r[1]);
  assert.ok(!names.some(n => /Jump|Pogo/i.test(n)), `No plyometrics after long run, got: ${names.join(", ")}`);
});
