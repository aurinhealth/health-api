import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { withLang } from "../src/lang.js";
import {
  buildWeekRecalc,
  recalcDecided,
  fitRecalcGymDays,
  ensureWeekRecalcTable,
  readWeekRecalcState,
  saveWeekRecalcState,
  clearWeekRecalcState
} from "../src/week-recalc.js";

const WEEK = "2026-11-30"; // Monday
const d = n => {
  const dt = new Date(Date.parse(WEEK + "T12:00:00Z") + n * 864e5);
  return dt.toISOString().slice(0, 10);
};

const dayEntry = (date, { planned = [], completed = [], matched = [] } = {}) => ({
  date,
  daily: { training: { planned, completed, matched } }
});

test("buildWeekRecalc returns null without missed workouts or when trigger threshold is unmet", () => {
  const today = d(3); // Thursday
  const allGood = [
    dayEntry(d(0), { planned: [{ id: "planned:1", type: "WeightTraining", name: "Push", minutes: 60 }], completed: [{ id: "a1", type: "WeightTraining", name: "Push", minutes: 60 }], matched: [{ planned: { id: "planned:1" }, actualId: "a1" }] }),
    dayEntry(d(4), { planned: [{ id: "planned:2", type: "WeightTraining", name: "Pull", minutes: 60 }] })
  ];
  assert.equal(buildWeekRecalc({ weekStart: WEEK, today, days: allGood }), null);

  // Only one short (45 min) gym session missed out of 2 -> split didn't cross 4->3 threshold and < 60 min
  const tinyMiss = [
    dayEntry(d(0), { planned: [{ id: "planned:1", type: "WeightTraining", name: "Full Body", minutes: 45 }] }),
    dayEntry(d(4), { planned: [{ id: "planned:2", type: "WeightTraining", name: "Full Body", minutes: 60 }] })
  ];
  assert.equal(buildWeekRecalc({ weekStart: WEEK, today, days: tinyMiss }), null);

  // Missed sessions exist, but nothing upcoming remains in the week -> nothing to recalculate
  const noUpcoming = [
    dayEntry(d(0), { planned: [{ id: "planned:1", type: "Ride", name: "Ride", minutes: 90 }] }),
    dayEntry(d(1), { planned: [{ id: "planned:2", type: "WeightTraining", name: "Push", minutes: 60 }] })
  ];
  assert.equal(buildWeekRecalc({ weekStart: WEEK, today: d(6), days: noUpcoming }), null);
});

test("5 gym + 1 ride with Wed ride and Thu+Fri gym missed triggers volume and rethink modes", () => {
  const today = d(5); // Saturday morning
  const days = [
    dayEntry(d(0), { // Mon gym done
      planned: [{ id: "planned:mon", type: "WeightTraining", name: "Upper", minutes: 60 }],
      completed: [{ id: "act:mon", type: "WeightTraining", name: "Upper", minutes: 60 }],
      matched: [{ planned: { id: "planned:mon" }, actualId: "act:mon" }]
    }),
    dayEntry(d(1)), // Tue rest
    dayEntry(d(2), { // Wed ride missed
      planned: [{ id: "planned:wed", type: "Ride", name: "Vytrvalostní kolo", minutes: 75 }]
    }),
    dayEntry(d(3), { // Thu gym missed (Push)
      planned: [{ id: "planned:thu", type: "WeightTraining", name: "Push: hrudník a ramena", minutes: 60 }]
    }),
    dayEntry(d(4), { // Fri gym missed (Pull)
      planned: [{ id: "planned:fri", type: "WeightTraining", name: "Pull: záda a biceps", minutes: 60 }]
    }),
    dayEntry(d(5), { // Sat upcoming gym (Legs)
      planned: [{ id: "planned:sat", type: "WeightTraining", name: "Nohy a střed těla", minutes: 60 }]
    }),
    dayEntry(d(6), { // Sun upcoming gym (Push)
      planned: [{ id: "planned:sun", type: "WeightTraining", name: "Push: hrudník a ramena", minutes: 60 }]
    })
  ];

  const recalc = withLang("cs", () => buildWeekRecalc({
    weekStart: WEEK,
    today,
    days,
    prefs: { availability: [null, null, null, null, null, { minutes: 70 }, { minutes: 90 }] },
    readiness: { zone: "green" }
  }));

  assert.ok(recalc);
  assert.equal(recalc.missedCount, 3);
  assert.ok(recalc.signature.startsWith(WEEK));
  assert.match(recalc.summary, /místo 5 posiloven a kola zbývají v týdnu jen 3 posilovny|3 posilovny/i);

  // Volume mode preserves focus/title, bumps duration (+15 min capped by Sat availability = 70 min, Sun = 75 min)
  const volDays = recalc.modes.volume.days;
  assert.equal(volDays.length, 2);
  assert.equal(volDays[0].to.title, "Nohy a střed těla");
  assert.equal(volDays[0].to.minutes, 70);
  assert.equal(volDays[1].to.title, "Push: hrudník a ramena");
  assert.equal(volDays[1].to.minutes, 75);

  // Rethink mode sees consecutive Sat+Sun remaining gyms after missed Upper & Legs -> adapts split and adds ride alt on last gym day
  const reDays = recalc.modes.rethink.days;
  assert.equal(reDays.length, 2);
  assert.equal(reDays[0].to.gymFocus, "upper");
  assert.equal(reDays[1].to.gymFocus, "lower");
  assert.equal(reDays[0].alt, undefined);
  assert.ok(reDays[1].alt);
  assert.equal(reDays[1].alt.sport, "ride");
  assert.equal(reDays[1].alt.kind, "endurance");
});

test("non-consecutive 3-gym rethink chooses Full Body and red readiness keeps durations + omits endurance alt", () => {
  const today = d(2); // Wednesday
  const days = [
    dayEntry(d(0), { planned: [{ id: "p1", type: "Ride", name: "Tempo ride", minutes: 75 }] }), // missed hard ride
    dayEntry(d(1), { planned: [{ id: "p2", type: "WeightTraining", name: "Push", minutes: 60 }] }), // missed gym
    dayEntry(d(2), { planned: [{ id: "p3", type: "WeightTraining", name: "Pull", minutes: 60 }] }), // missed -> done? Wait: if today is Wed and not done, it's upcoming
    dayEntry(d(3), { planned: [{ id: "p4", type: "WeightTraining", name: "Push", minutes: 60 }] }),
    dayEntry(d(5), { planned: [{ id: "p5", type: "WeightTraining", name: "Legs", minutes: 60 }] }),
    dayEntry(d(6), { planned: [{ id: "p6", type: "WeightTraining", name: "Pull", minutes: 60 }] })
  ];
  // Drop Wed & Thu to make Thu missed -> actually shift today to Thu (d(3)) with d(0..2) missed
  const recalc = buildWeekRecalc({
    weekStart: WEEK,
    today: d(3),
    days: [
      dayEntry(d(0), { planned: [{ id: "p1", type: "Ride", name: "Tempo ride", minutes: 75 }] }), // missed ride
      dayEntry(d(1), { planned: [{ id: "p2", type: "WeightTraining", name: "Push", minutes: 60 }] }), // missed gym
      dayEntry(d(2), { planned: [{ id: "p3", type: "WeightTraining", name: "Pull", minutes: 60 }] }), // missed gym
      dayEntry(d(3), { planned: [{ id: "p4", type: "WeightTraining", name: "Legs", minutes: 60 }] }), // upcoming gym 1 (Thu)
      dayEntry(d(5), { planned: [{ id: "p5", type: "WeightTraining", name: "Upper", minutes: 60 }] }), // upcoming gym 2 (Sat, non-consecutive)
      dayEntry(d(6), { planned: [{ id: "p6", type: "Ride", name: "Endurance ride", minutes: 90 }] }) // upcoming ride (Sun)
    ],
    readiness: { zone: "red" }
  });

  assert.ok(recalc);
  for (const day of recalc.modes.volume.days) assert.equal(day.to.minutes, day.from.minutes);
  const gyms = recalc.modes.rethink.days.filter(x => x.sport === "gym");
  assert.equal(gyms.length, 2);
  for (const g of gyms) assert.equal(g.to.gymFocus, null); // Full Body
  assert.equal(gyms.at(-1).alt, undefined); // Red readiness + ride already upcoming -> no alt
});

test("week_recalc_state stores, scopes per user, and clears kept/applied state", async () => {
  const raw = createD1();
  const db1 = scopedDb(raw, 1);
  const db2 = scopedDb(raw, 2);
  await ensureWeekRecalcTable(db1);

  await saveWeekRecalcState(db1, {
    weekStart: WEEK,
    signature: `${WEEK}|m:a|u:b`,
    status: "kept"
  });
  assert.equal((await readWeekRecalcState(db1, WEEK)).status, "kept");
  assert.equal(await readWeekRecalcState(db2, WEEK), null);

  await saveWeekRecalcState(db1, {
    weekStart: WEEK,
    signature: `${WEEK}|m:a|u:b`,
    status: "applied",
    payload: { mode: "rethink", backups: [{ date: d(5), newEventId: "planned:1" }] }
  });
  const saved = await readWeekRecalcState(db1, WEEK);
  assert.equal(saved.status, "applied");
  assert.deepEqual(saved.payload.backups, [{ date: d(5), newEventId: "planned:1" }]);

  await clearWeekRecalcState(db1, WEEK);
  assert.equal(await readWeekRecalcState(db1, WEEK), null);
});

test("an answered offer stays answered after Recalculate changes the upcoming workouts", () => {
  const today = d(3);
  const week = minutes => [
    dayEntry(d(1), { planned: [{ id: "planned:r", type: "Ride", name: "Endurance ride", minutes: 90 }] }),
    dayEntry(d(4), { planned: [{ id: "planned:g", type: "WeightTraining", name: "Upper Body", minutes }] })
  ];
  const before = buildWeekRecalc({ weekStart: WEEK, today, days: week(60) });
  const after = buildWeekRecalc({ weekStart: WEEK, today, days: week(75) });
  assert.notEqual(before.signature, after.signature);
  assert.equal(recalcDecided({ status: "applied", signature: before.signature }, after), true);
  assert.equal(recalcDecided({ status: "kept", signature: before.signature }, after), true);
  assert.equal(recalcDecided({ status: "pending", signature: before.signature }, after), false);
  assert.equal(recalcDecided(null, after), false);
  // Another missed workout asks again.
  const more = buildWeekRecalc({ weekStart: WEEK, today, days: [...week(75), dayEntry(d(2), { planned: [{ id: "planned:r2", type: "Run", name: "Easy run", minutes: 40 }] })] });
  assert.equal(recalcDecided({ status: "applied", signature: before.signature }, more), false);
});

test("a missed ride with every gym day in place does not compare the gym count with itself", () => {
  const today = d(3);
  const days = [
    dayEntry(d(0), { planned: [{ id: "planned:1", type: "WeightTraining", name: "Push", minutes: 60 }], completed: [{ id: "a1", type: "WeightTraining", name: "Push", minutes: 60 }], matched: [{ planned: { id: "planned:1" }, actualId: "a1" }] }),
    dayEntry(d(1), { planned: [{ id: "planned:r", type: "Ride", name: "Endurance ride", minutes: 90 }] }),
    dayEntry(d(4), { planned: [{ id: "planned:g", type: "WeightTraining", name: "Upper Body", minutes: 60 }] })
  ];
  const recalc = withLang("en", () => buildWeekRecalc({ weekStart: WEEK, today, days }));
  assert.equal(recalc.summary, "You can recalculate the rest of the week around the missed sessions.");
  assert.deepEqual(recalc.chips, ["1 missed", "−1 ride"]);
});

test("an offered gym day that recovery makes shorter shows its real length and says why", () => {
  const today = d(3);
  const days = [
    dayEntry(d(1), { planned: [{ id: "planned:r", type: "Ride", name: "Endurance ride", minutes: 90 }] }),
    dayEntry(d(3), { planned: [{ id: "planned:g", type: "WeightTraining", name: "Upper Body", minutes: 60 }] }),
    dayEntry(d(5), { planned: [{ id: "planned:g2", type: "WeightTraining", name: "Lower Body", minutes: 60 }] })
  ];
  const recalc = withLang("en", () => fitRecalcGymDays(buildWeekRecalc({ weekStart: WEEK, today, days }), day => day.date === today ? 38 : 74));
  const [short, full] = recalc.modes.volume.days;
  assert.equal(short.to.minutes, 40);
  assert.equal(short.to.asked, 75);
  assert.equal(short.to.note, "Shorter because of your recovery: about 40 min.");
  // Within 10 min of the offer, or no estimate: the offer stands.
  assert.equal(full.to.minutes, 75);
  assert.equal(full.to.asked, undefined);
  const kept = fitRecalcGymDays(buildWeekRecalc({ weekStart: WEEK, today, days }), () => 0);
  assert.equal(kept.modes.volume.days[0].to.minutes, 75);
  // Shorter for another reason (a narrow focus, little equipment): no word about recovery.
  const other = withLang("en", () => fitRecalcGymDays(buildWeekRecalc({ weekStart: WEEK, today, days }), () => 38, false));
  assert.equal(other.modes.volume.days[0].to.note, "This session comes out shorter: about 40 min.");
});

test("a stored gym day shows its real length when the plan is much shorter than the chosen time", async () => {
  const { gymLiftMinutes, planValues } = await import("../src/gym-plan-store.js");
  const { gymPlanMinutes } = await import("../src/plan-context.js");
  const { generateStrengthPlan } = await import("../src/strength-generator.js");
  const context = extra => ({ date: d(3), strength: { recentCompletedSets: [] }, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 100, recentRideHours: 2, nextRide: null }, recovery: {}, trainingSetup: { warmup: false, stretching: false, cardio: "none" }, ...extra });
  // A very poor recovery: four upper-body exercises, whatever time was asked.
  const short = generateStrengthPlan(context({ adaptive: { recovery: { score: 40 } } }), { durationMinutes: 75 });
  assert.ok(short.timing.estimatedMinutes < 45, String(short.timing.estimatedMinutes));
  const shortValues = planValues(short);
  assert.equal(shortValues[4][1], 75);
  assert.equal(gymLiftMinutes(shortValues), Math.ceil(short.timing.estimatedMinutes / 5) * 5);
  assert.equal(gymPlanMinutes(shortValues), gymLiftMinutes(shortValues));
  // A plan that fills its time keeps the chosen time.
  const full = planValues(generateStrengthPlan(context(), { durationMinutes: 75 }));
  assert.equal(gymLiftMinutes(full), 75);
  assert.equal(gymLiftMinutes([[], [], [], [], []]), 0);
});

test("a planned gym with sets logged counts as done, also without an activity of its own", () => {
  // Today's gym took 4 minutes, so the calendar holds no gym activity, only the logged sets.
  const days = today => [
    dayEntry(d(0), { planned: [{ id: "planned:mon", type: "WeightTraining", name: "Lower", minutes: 60 }] }),
    dayEntry(today, { planned: [{ id: "planned:gym", type: "WeightTraining", name: "Upper", minutes: 60 }] }),
    dayEntry(d(6), { planned: [{ id: "planned:run", type: "Run", name: "Easy run", minutes: 40 }] })
  ];
  const gymPlans = { [d(3)]: { logged: 1, minutes: 60, title: "Upper" } };
  const sameDay = buildWeekRecalc({ weekStart: WEEK, today: d(3), days: days(d(3)), gymPlans });
  assert.match(sameDay.summary, /^Místo 2 posiloven máš v týdnu 1 posilovna/);
  // The next day the same workout is not a missed one.
  const nextDay = buildWeekRecalc({ weekStart: WEEK, today: d(4), days: days(d(3)), gymPlans });
  assert.match(nextDay.summary, /^Místo 2 posiloven máš v týdnu 1 posilovna/);
  // Without logged sets it stays planned today and missed tomorrow.
  const notDone = buildWeekRecalc({ weekStart: WEEK, today: d(4), days: days(d(3)) });
  assert.match(notDone.summary, /^Místo 2 posiloven máš v týdnu 0/);
});
