import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gymDoneMinutes, gymPlanMinutes, gymPlanSummary } from "../src/plan-context.js";
import { adherenceOf, buildTraining, daySessions, eventPlan, formZone, isoWeek, plannedStrain, proposalStrain, weekStart } from "../src/app-training.js";

const DATE = "2026-10-08"; // Thursday, week 41
const day = n => new Date(Date.parse(DATE + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

const google = [
  { id: day(-3), hrZoneMinutes: { light: 60, moderate: 30, vigorous: 10, peak: 0 }, activeCalories: 500, vo2max: 48 },
  { id: day(-2), hrZoneMinutes: { light: 40, moderate: 10, vigorous: 0, peak: 0 }, activeCalories: 300 },
  { id: day(-1), hrZoneMinutes: { light: 50, moderate: 20, vigorous: 5, peak: 2 }, activeCalories: 400, vo2max: 49.2 },
  { id: DATE, hrZoneMinutes: { light: 30, moderate: 5, vigorous: 0, peak: 0 }, activeCalories: 180 }
];
const intervals = Array.from({ length: 100 }, (_, i) => ({ id: day(i - 99), ctl: 40 + i * 0.2, atl: 45 + i * 0.25, ctlLoad: i % 2 ? 60 : 0 }));
const ride = { name: "Sweet spot 3×12", type: "VirtualRide", start: DATE + "T15:30:00Z", durationHours: 1.25, tss: 85, description: "Rozjetí 15 min\n3×12 min 90 %\nVyjetí" };
const days = Array.from({ length: 11 }, (_, i) => {
  const d = day(i - 3);
  const training = d === day(-3) ? { planned: [{ name: "Běh", tss: 50 }], completed: [{ type: "Run", durationHours: 0.8, tss: 52 }], matched: [] }
    : d === day(-1) ? { planned: [], completed: [{ type: "Ride", durationHours: 1, tss: 60 }] }
    : d === DATE ? { planned: [ride], completed: [], matched: [] }
    : d === day(2) ? { planned: [{ name: "Dlouhý běh", type: "Run", tss: 110, durationHours: 1.6 }], completed: [] }
    : {};
  return { date: d, daily: { training } };
});
const input = {
  date: DATE,
  days,
  health: { wellness: google },
  fitness: { wellness: intervals },
  insights: { cardioFocus: { points: 900, percent: { low: 68, high: 26, anaerobic: 6 }, weeks: [{ low: 100, high: 40, anaerobic: 5 }, { low: 120, high: 30, anaerobic: 10 }, { low: 90, high: 50, anaerobic: 0 }, { low: 60, high: 20, anaerobic: 5 }] } },
  coaches: { coaches: [{ id: "cycling", actions: ["Drž předepsané pracovní bloky a mezi nimi lehce regeneruj."] }] },
  profile: { eventName: "Pražský půlmaraton", eventDate: "2026-11-01" },
  gym: { [day(4)]: { name: "Celé tělo", exercises: ["Dřep", "Tlak na lavici"] } }
};

test("Week numbers and Mondays", () => {
  assert.equal(isoWeek(DATE), 41);
  assert.equal(isoWeek("2026-01-01"), 1);
  assert.equal(isoWeek("2027-01-01"), 53, "2026 has 53 weeks");
  assert.equal(weekStart(DATE), "2026-10-05");
  assert.equal(weekStart("2026-10-05"), "2026-10-05");
  assert.equal(weekStart("2026-10-11"), "2026-10-05");
});

test("The Training screen: today's strain, the week and the next session", () => {
  const t = buildTraining(input);
  assert.equal(t.week, 41);
  assert.equal(t.days.length, 7);
  assert.equal(t.days[0].date, "2026-10-05");
  assert.ok(t.days[0].strain > 0, "Monday from heart rate");
  assert.equal(t.days[3].today, true);
  assert.equal(t.days[5].strain, null, "Saturday is still ahead");
  assert.equal(t.days[5].planned, plannedStrain(110));
  assert.ok(t.strain.score > 0);
  assert.ok(t.strain.target > t.strain.score, "the ride still to do raises it");
  assert.equal(t.next.date, DATE);
  assert.equal(t.next.time, "17:30");
  assert.equal(t.next.minutes, 75);
  assert.equal(t.next.title, "Sweet spot 3×12");
  assert.equal(t.next.strain, plannedStrain(85));
  assert.match(t.next.description, /^Rozjetí 15 min 3×12/);
  assert.match(t.next.advice, /pracovní bloky/);
  assert.deepEqual(t.thisWeek, { done: 2, planned: 4, doneLoad: 112, plannedLoad: 307 });
});

test("After today's ride the next session is the one planned for Saturday", () => {
  const done = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [ride], completed: [{ type: "VirtualRide", durationHours: 1.2, tss: 84 }], matched: [{ planned: ride }] } } } : d);
  const t = buildTraining({ ...input, days: done });
  assert.equal(t.next.date, day(2));
  assert.equal(t.next.advice, null);
  assert.equal(t.strain.target, t.days[3].planned);
});

test("A gym plan's rows: work sets per exercise, reps, the heaviest weight and the main muscles", () => {
  const rows = [
    ["WARMUP", "Standing Dumbbell Shoulder Press", "1", "8", "8"],
    ["WORK", "Standing Dumbbell Shoulder Press", "1", "14", "8–10"], ["WORK", "Standing Dumbbell Shoulder Press", "2", "16", "8–10"],
    ["DROP", "Standing Dumbbell Shoulder Press", "3", "10", "12"],
    ["WORK", "Close-Grip Lat Pulldown", "1", "", "10"],
    ["WORK", "Dumbbell lunge", "1", "12", "10", "", "", "", "", "", "", "", "", "L"], ["WORK", "Dumbbell lunge", "1", "12", "10", "", "", "", "", "", "", "", "", "P"]
  ];
  const { lines, muscles } = gymPlanSummary(rows);
  assert.deepEqual(lines, [
    { name: "Standing Dumbbell Shoulder Press", sets: 2, done: 0, reps: "8–10", kg: 16 },
    { name: "Close-Grip Lat Pulldown", sets: 1, done: 0, reps: "10", kg: null },
    { name: "Dumbbell lunge", sets: 1, done: 0, reps: "10", kg: 12 }
  ]);
  // A pyramid shows the heaviest set with its own reps; sets done count once per set (L and P together).
  const pyramid = gymPlanSummary([
    ["WORK", "Squat", "1", "60", "12", "60", "12", "", "TRUE"], ["WORK", "Squat", "2", "70", "10"], ["WORK", "Squat", "3", "80", "8"],
    ["WORK", "Dumbbell lunge", "1", "12", "10", "", "10", "", "", "", "", "", "", "L"], ["WORK", "Dumbbell lunge", "1", "12", "10", "", "10", "", "", "", "", "", "", "P"]
  ]).lines;
  assert.deepEqual(pyramid, [
    { name: "Squat", sets: 3, done: 1, reps: "8", kg: 80 },
    { name: "Dumbbell lunge", sets: 1, done: 1, reps: "10", kg: 12 }
  ]);
  assert.equal(muscles[0], "Ramena");
  const gym = { [day(4)]: { name: "Celé tělo", exercises: ["Dřep"], lines: [{ name: "Dřep", sets: 3, reps: "8", kg: 80 }], muscles: ["Přední stehna"] } };
  const t = buildTraining({ ...input, gym, days: days.filter(d => d.date !== DATE && d.date !== day(2)) });
  assert.deepEqual(t.next.lines, [{ name: "Dřep", sets: 3, reps: "8", kg: 80 }]);
  assert.deepEqual(t.next.muscles, ["Přední stehna"]);
});

test("A saved gym plan is a session with its exercises", () => {
  const t = buildTraining({ ...input, days: days.filter(d => d.date !== DATE && d.date !== day(2)) });
  assert.equal(t.next.date, day(4));
  assert.equal(t.next.sport, "strength");
  assert.deepEqual(t.next.exercises, ["Dřep", "Tlak na lavici"]);
});

test("A gym plan alone has its length and a strain estimate (606: the card had neither)", () => {
  const rideOnly = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [], completed: [], matched: [] } } } : d);
  const s = buildTraining({ ...input, days: rideOnly, gym: { [DATE]: { name: "Legs", exercises: ["Dřep"], minutes: 66 } } }).todaySessions[0];
  assert.equal(s.minutes, 66);
  assert.equal(s.tss, 40);
  assert.equal(s.strain, plannedStrain(40));
  // Row 4 is the lifting's limit, row 5 the warm-up and stretching; one turned off is not counted.
  const head = [[], [], [], [], ["Časový limit (min)", 60, "Odhad (min)", 55], ["Rozcvička a protažení", JSON.stringify({ warmup: { minutes: 6, items: ["a"] }, stretching: { minutes: 5, items: ["b"] }, off: ["stretching"] })]];
  assert.equal(gymPlanMinutes(head), 66);
  assert.equal(gymPlanMinutes([[], [], [], [], []]), null);
});

test("A gym workout finished in the app shows its own length, not the plan's (636)", () => {
  const parts = JSON.stringify({ warmup: { minutes: 6 } });
  const row = (...t) => [[], [], [], [], ["Časový limit (min)", 75], ["Rozcvička a protažení", parts, "Odcvičeno", ...t]];
  // Without its pauses when Dokončit saved them, else from the start to the end.
  assert.equal(gymDoneMinutes(row("2026-11-30T21:24:00Z", "2026-11-30T21:26:10Z", "2")), 2);
  assert.equal(gymDoneMinutes(row("2026-11-30T21:24:00Z", "2026-11-30T21:26:10Z")), 2);
  // Not finished yet: the plan's length stays (gymPlanMinutes).
  assert.equal(gymDoneMinutes(row("2026-11-30T21:24:00Z")), null);
  assert.equal(gymDoneMinutes([[], [], [], [], [], ["Odcvičeno", "2026-11-30T20:00:00Z", "2026-11-30T20:45:00Z"]]), 45);
  assert.equal(gymDoneMinutes(row()), null);
});

test("Every workout left today is listed: the gym plan and a ride, each with its own coach", () => {
  const strength = { name: "Strength — Full Body", type: "WeightTraining", start: DATE + "T00:00:00", durationHours: 70 / 60 };
  const later = { ...ride, start: DATE + "T14:00:00Z" };
  const both = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [strength, later], completed: [], matched: [] } } } : d);
  const coaches = { coaches: [{ id: "cycling", actions: ["Drž vytrvalostní tempo."] }, { id: "gym", actions: ["Třetí den posilovny: méně sérií."] }] };
  const t = buildTraining({ ...input, days: both, coaches, gym: { [DATE]: { name: "Celé tělo", exercises: ["Dřep", "Přítahy"] } } });
  assert.deepEqual(t.todaySessions.map(s => s.sport), ["strength", "ride"]);
  assert.deepEqual(t.todaySessions[0].exercises, ["Dřep", "Přítahy"]);
  assert.equal(t.todaySessions[0].advice, "Třetí den posilovny: méně sérií.");
  assert.equal(t.todaySessions[1].advice, "Drž vytrvalostní tempo.");
  assert.equal(t.next.sport, "strength");
  // The gym coach's list of today's exercises is the card's own rows: its other advice instead, or none.
  const listed = { coaches: [{ id: "gym", actions: ["Dnes: Dřep (3 série), Přítahy (3 série).", "Třetí den posilovny: méně sérií."] }] };
  assert.equal(buildTraining({ ...input, days: both, coaches: listed, gym: { [DATE]: { name: "Celé tělo", exercises: ["Dřep"] } } }).todaySessions[0].advice, "Třetí den posilovny: méně sérií.");
  const onlyList = { coaches: [{ id: "gym", actions: ["Today: Squat (3 sets)."] }] };
  assert.equal(buildTraining({ ...input, days: both, coaches: onlyList, gym: { [DATE]: { name: "Celé tělo", exercises: ["Dřep"] } } }).todaySessions[0].advice, null);
  // A gym plan without a strength event on the calendar is a card of its own, before the ride.
  const rideOnly = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [later], completed: [], matched: [] } } } : d);
  const r = buildTraining({ ...input, days: rideOnly, coaches, gym: { [DATE]: { name: "Celé tělo", exercises: ["Dřep"] } } });
  assert.deepEqual(r.todaySessions.map(s => [s.sport, s.title]), [["strength", "Celé tělo"], ["ride", "Sweet spot 3×12"]]);
  // A run has no coach of its own: no cycling advice under it.
  const run = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [{ name: "Běh", type: "Run", durationHours: 1 }], completed: [], matched: [] } } } : d);
  assert.equal(buildTraining({ ...input, days: run, coaches }).next.advice, null);
});

test("Form, load per week, zones and VO2max", () => {
  const t = buildTraining(input);
  assert.equal(t.form.form, Math.round(t.form.fitness - t.form.fatigue));
  assert.equal(t.form.zone, "grey");
  assert.equal(t.form.series.length, 100, "every day of the half year that has one");
  assert.equal(t.load.weeks.length, 8);
  assert.equal(t.load.weeks[7].start, "2026-10-05");
  assert.equal(t.load.weeks[7].planned, 307);
  assert.ok(t.load.weeks[0].load > 0);
  assert.equal(t.load.intensity.low, 68);
  assert.equal(t.zones.minutes, 262);
  assert.equal(t.zones.light, 180);
  assert.equal(t.vo2max.value, 49.2);
  assert.equal(t.vo2max.source, "watch", "the estimate names where it comes from (audit 16.5)");
  assert.equal(t.activeCalories.today, 180);
  assert.equal(t.activeCalories.usual, 400);
});

test("Zone minutes per week and active energy for the last 28 days", () => {
  const older = [
    { id: day(-10), hrZoneMinutes: { light: 100, moderate: 40, vigorous: 20, peak: 5 }, activeCalories: 650 },
    { id: day(-24), hrZoneMinutes: { light: 10, moderate: 15, vigorous: 0, peak: 0 }, activeCalories: 220 },
    { id: day(-27), hrZoneMinutes: { light: 10, moderate: 99, vigorous: 0, peak: 0 }, activeCalories: 210 },
    { id: day(-28), activeCalories: 999 }
  ];
  const t = buildTraining({ ...input, health: { wellness: [...older, ...google] } });
  assert.equal(t.zones.weeks.length, 4);
  assert.deepEqual(t.zones.weeks.map(w => w.start), ["2026-09-14", "2026-09-21", "2026-09-28", "2026-10-05"]);
  assert.deepEqual(t.zones.weeks[3], { start: "2026-10-05", week: 41, light: 180, moderate: 65, vigorous: 15, peak: 2 });
  assert.deepEqual(t.zones.weeks[2], { start: "2026-09-28", week: 40, light: 100, moderate: 40, vigorous: 20, peak: 5 });
  assert.equal(t.zones.weeks[0].moderate, 15, "day -24 is Monday of the first week, day -27 is before it");
  assert.equal(t.zones.light, 300, "the 4-week totals stay for older apps");
  assert.equal(t.activeCalories.days.length, 7);
  assert.deepEqual(t.activeCalories.days[0], { date: day(-27), value: 210 });
  assert.deepEqual(t.activeCalories.days.at(-1), { date: DATE, value: 180 });
  assert.equal(t.activeCalories.week.length, 4, "the week stays 7 days");
  assert.equal(t.activeCalories.usual, 400);
});

test("Form zones follow Intervals.icu", () => {
  assert.equal(formZone(30).key, "transition");
  assert.equal(formZone(10).key, "fresh");
  assert.equal(formZone(0).key, "grey");
  assert.equal(formZone(-20).key, "optimal");
  assert.equal(formZone(-40).key, "risk");
  assert.equal(formZone(null), null);
});

test("The event: base, build in the last 12 weeks, taper in the final week", () => {
  const e = eventPlan({ name: "Půlmaraton", date: "2026-11-01" }, DATE);
  assert.equal(e.daysLeft, 24);
  assert.equal(e.phase, "build");
  assert.deepEqual(e.phases.map(p => p.state), ["done", "now", "next"]);
  assert.equal(e.phases[1].week, 9);
  assert.equal(e.phases[1].weeks, 11);
  assert.equal(e.phases[2].from, "2026-10-25");
  assert.equal(eventPlan({ name: "Závod", date: "2026-10-12" }, DATE).phase, "taper");
  assert.equal(eventPlan({ name: "Závod", date: "2027-06-01" }, DATE).phase, "base");
  assert.equal(eventPlan(null, DATE), null);
  assert.equal(buildTraining(input).event.name, "Pražský půlmaraton");
});

test("Training stays usable without data", () => {
  const t = buildTraining({ date: DATE });
  assert.equal(t.days.length, 7);
  assert.equal(t.strain.score, null);
  assert.equal(t.next, null);
  assert.equal(t.event, null);
  assert.equal(t.form, null);
  assert.equal(t.zones, null);
  assert.equal(t.vo2max, null);
  assert.equal(t.activeCalories, null);
  assert.equal(t.load.intensity, null);
  assert.deepEqual(t.thisWeek, { done: 0, planned: 0, doneLoad: 0, plannedLoad: 0 });
});

test("The server answers GET /app/api/training with buildTraining", () => {
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /url\.pathname==='\/app\/api\/training'&&request\.method==='GET'/);
  assert.match(src, /buildTraining\(\{date,days,gym,health,fitness,insights,coaches,profile/);
});

test("The week's sessions: done with the activity id, planned with the event id", () => {
  const withIds = days.map(d => d.date === day(-1)
    ? { ...d, daily: { training: { planned: [], completed: [{ id: "activity:i123", source: "intervals", payload: { id: "i123" }, type: "Ride", name: "Odpolední jízda", start: day(-1) + "T15:00:00Z", durationHours: 1, tss: 60 }] } } }
    : d.date === DATE ? { ...d, daily: { training: { planned: [{ ...ride, id: "planned:77" }], completed: [], matched: [] } } } : d);
  const t = buildTraining({ ...input, days: withIds });
  const done = t.sessions.find(s => s.date === day(-1));
  assert.deepEqual([done.kind, done.status, done.activityId, done.sport, done.minutes, done.time], ["activity", "done", "i123", "ride", 60, "17:00"]);
  const today = t.sessions.find(s => s.date === DATE);
  assert.deepEqual([today.kind, today.status, today.eventId, today.sport], ["planned", "planned", "planned:77", "ride"]);
  assert.ok(!t.sessions.some(s => s.date === day(-3) && s.status === "missed"), "a past plan with a session done is not missed");
  assert.equal(t.sessions.find(s => s.date === day(2)).sport, "run");
});

test("A saved gym plan is listed next to another sport that day, unless strength is already there", () => {
  const sunday = day(3);
  const withGym = (training, plan = { name: "Celé tělo", exercises: ["Dřep"] }) => buildTraining({
    ...input,
    days: days.map(d => d.date === sunday ? { ...d, daily: { training } } : d),
    gym: { [sunday]: plan }
  }).sessions.filter(s => s.date === sunday);
  const rideDay = withGym({ planned: [{ id: "planned:5", name: "Vyjížďka", type: "Ride", tss: 80 }], completed: [], matched: [] });
  assert.deepEqual(rideDay.map(s => [s.kind, s.sport, s.status]), [["planned", "ride", "planned"], ["gym", "strength", "planned"]]);
  const strengthEvent = withGym({ planned: [{ id: "planned:6", name: "Posilovna", type: "WeightTraining" }], completed: [], matched: [] });
  assert.deepEqual(strengthEvent.map(s => [s.kind, s.eventId]), [["planned", "planned:6"]]);
  const done = withGym({ planned: [], completed: [{ id: "g1", type: "WeightTraining", durationHours: 1 }], matched: [] });
  assert.deepEqual(done.map(s => s.kind), ["activity"]);
  const logged = withGym({ planned: [], completed: [], matched: [] }, { name: "Celé tělo", exercises: ["Dřep"], logged: 3 });
  assert.deepEqual(logged.map(s => [s.kind, s.status]), [["gym", "done"]]);
  // The app's own copy of the gym plan for Intervals.icu is the same session.
  const copy = { id: "planned:local-ae66", name: "Strength — Celé tělo", type: "WeightTraining" };
  const copied = withGym({ planned: [copy], completed: [], matched: [] }, { name: "Celé tělo", exercises: ["Dřep"], logged: 3 });
  assert.deepEqual(copied.map(s => [s.kind, s.status]), [["gym", "done"]]);
  const open = withGym({ planned: [copy], completed: [], matched: [] });
  assert.deepEqual(open.map(s => [s.kind, s.status]), [["gym", "planned"]]);
});

test("A missed gym plan stays on a past day where a ride was done", () => {
  const t = buildTraining({ ...input, gym: { [day(-1)]: { name: "Horní tělo", exercises: ["Shyby"] } } });
  const rows = t.sessions.filter(s => s.date === day(-1));
  assert.deepEqual(rows.map(s => [s.kind, s.status]), [["activity", "done"], ["gym", "missed"]]);
});

test("A Strava stub paired with the plan is listed as the planned ride, done", () => {
  const stub = { id: "activity:s1", source: "intervals", type: "Unknown", name: "Aktivita z Intervals", durationHours: 0, payload: { id: "s1", _note: "STRAVA" } };
  const plan = { id: "planned:8", name: "Sobotní vyjížďka", type: "Ride", tss: 120 };
  const t = buildTraining({ ...input, days: days.map(d => d.date === day(-1) ? { ...d, daily: { training: { planned: [], completed: [stub], matched: [{ planned: plan, actualId: "activity:s1" }] } } } : d) });
  const rows = t.sessions.filter(s => s.date === day(-1));
  assert.deepEqual(rows.map(s => [s.kind, s.status, s.title, s.sport]), [["activity", "done", "Sobotní vyjížďka", "ride"]]);
});

test("a done session carries its calories and, when implausible, the realistic estimate", async () => {
  const { daySessions } = await import("../src/app-training.js");
  const gym = { id: "g1", source: "google-health", type: "WeightTraining", name: "WeightTraining", durationHours: 1.55, calories: 318, reportedCalories: 711,
    caloriesForPlanning: 318, energyCheck: { status: "review", reported: 711, estimated: 318, low: 191, high: 636, reason: "x" } };
  const walk = { id: "w1", source: "google-health", type: "Walk", durationHours: 1, calories: 250 };
  const { sessions } = daySessions(DATE, DATE, { completed: [gym, walk] });
  assert.equal(sessions[0].kcal, 711);
  assert.deepEqual(sessions[0].kcalEstimate, { value: 318, low: 191, high: 636, reason: "x" });
  assert.equal(sessions[1].kcal, 250);
  assert.equal(sessions[1].kcalEstimate, undefined);
});

test("the Training screen says while the athlete has no focus and goal yet", async () => {
  const { profileIncomplete } = await import("../src/app-training.js");
  assert.equal(profileIncomplete(null), true);
  assert.equal(profileIncomplete({}), true);
  assert.equal(profileIncomplete({ mainSport: "cycling" }), true, "a sport without a goal");
  assert.equal(profileIncomplete({ sportGoal: "zhubnout" }), true, "a goal without a sport");
  assert.equal(profileIncomplete({ mainSport: "auto", sportGoal: "zlepšit kondici" }), false, "'auto' is a choice too");
  assert.equal(profileIncomplete({ mainSport: "running", sportGoal: "  " }), true);
  // The saved profile decides, not the effective one (suggestions fill the sport in).
  const fresh = buildTraining({ ...input, profile: { mainSport: "general", sportGoal: "" }, savedProfile: null });
  assert.equal(fresh.profileIncomplete, true);
  const set = buildTraining({ ...input, profile: { mainSport: "cycling", sportGoal: "závod" }, savedProfile: { mainSport: "cycling", sportGoal: "závod" } });
  assert.equal(set.profileIncomplete, false);
  // Without a saved profile given, the profile itself is judged.
  assert.equal(buildTraining({ ...input, profile: { mainSport: "cycling", sportGoal: "závod" } }).profileIncomplete, false);
  assert.equal(buildTraining(input).profileIncomplete, true);
});

test("A missed ride stays on a past day where only a walk was done; a ride done without pairing still counts", () => {
  const walk = { id: "w1", type: "Walk", name: "Procházka", durationHours: 0.5, start: day(-2) + "T09:00:00Z" };
  const rideDone = { id: "r1", type: "Ride", name: "Jízda", durationHours: 1, start: day(-2) + "T16:00:00Z" };
  const plan = { id: "planned:9", name: "Tempo", type: "Ride", tss: 70 };
  const on = completed => daySessions(day(-2), DATE, { planned: [plan], completed, matched: [] }).sessions.map(s => [s.kind, s.status]);
  assert.deepEqual(on([walk]), [["activity", "done"], ["planned", "missed"]]);
  assert.deepEqual(on([walk, rideDone]), [["activity", "done"], ["activity", "done"]]);
});

test("A gym plan done in the app leaves today's sessions, with the app's own copy of it", () => {
  const copy = { id: "planned:local-7", name: "Strength — Lower Body", type: "WeightTraining", start: DATE + "T00:00:00", durationHours: 1.25 };
  const today = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [copy], completed: [], matched: [] } } } : d);
  const gym = { [DATE]: { name: "Lower Body", exercises: ["Pendulum Squat"], sets: 12, logged: 0 } };
  assert.equal(buildTraining({ ...input, days: today, gym }).todaySessions[0].title, "Lower Body", "ahead while nothing is logged, named by the gym plan");
  // Its length is the plan's, as the week's list shows it, not the copy's 1 h 15 min (TF 671).
  assert.equal(buildTraining({ ...input, days: today, gym: { [DATE]: { ...gym[DATE], minutes: 55 } } }).todaySessions[0].minutes, 55);
  const done = buildTraining({ ...input, days: today, gym: { [DATE]: { ...gym[DATE], logged: 13 } } });
  assert.deepEqual(done.todaySessions, []);
  assert.notEqual(done.next?.date, DATE);
});

test("A gym session done today does the day's strength plan when the gym plan was cancelled", () => {
  const copy = { id: "planned:local-a4", name: "Strength — Upper Body", type: "WeightTraining", start: DATE + "T00:00:00", durationHours: 1.25 };
  const aurin = { id: "aurin-gym:" + DATE, source: "local", type: "WeightTraining", name: "Upper Body", durationHours: 1.24, start: DATE + "T11:06:41" };
  const walk = { id: "w1", type: "Walk", name: "Walk", durationHours: 0.8, start: DATE + "T12:25:00" };
  // Cancelled: no gym plan for the day reaches daySessions.
  const { sessions } = daySessions(DATE, DATE, { planned: [copy], completed: [aurin, walk], matched: [] });
  assert.deepEqual(sessions.map(s => [s.kind, s.status, s.sport]), [["activity", "done", "strength"], ["activity", "done", "walk"]]);
  assert.equal(sessions[0].adherence !== "offplan", true, "it kept to the plan");
  assert.equal(sessions[0].plannedId, undefined, "no pairing on record to undo");
  // A walk alone does not do it.
  assert.deepEqual(daySessions(DATE, DATE, { planned: [copy], completed: [walk], matched: [] }).sessions.map(s => [s.kind, s.status]), [["activity", "done"], ["planned", "planned"]]);
  // Unpaired by the user: the two stay apart.
  assert.deepEqual(daySessions(DATE, DATE, { planned: [copy], completed: [aurin], matched: [] }, { unpaired: true }).sessions.map(s => s.status), ["done", "planned"]);
  // The Training card: nothing left for today.
  const today = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [copy], completed: [aurin], matched: [] } } } : d);
  assert.deepEqual(buildTraining({ ...input, days: today, gym: {} }).todaySessions, []);
});

test("a training plan's race leg tells the watch it is a race", () => {
  const plan = { id: "planned:local-a1", source: "local", type: "Run", name: "Race 5 km", start: DATE + "T09:00:00", durationHours: 0.4, payload: { race: true, next: "local-b2" } };
  const easy = { id: "planned:local-c3", source: "local", type: "Run", name: "Easy run", start: DATE + "T18:00:00", durationHours: 0.5, payload: {} };
  const { sessions } = daySessions(DATE, DATE, { planned: [plan, easy], completed: [], matched: [] });
  assert.equal(sessions.find(s => s.eventId === "planned:local-a1").race, true);
  assert.equal(sessions.find(s => s.eventId === "planned:local-a1").next, "planned:local-b2");
  assert.equal(sessions.find(s => s.eventId === "planned:local-c3").race, undefined);
});

test("today's gym card takes the gym plan's name, not an older calendar event's (602 test: Push card opened Legs)", () => {
  const stale = { id: "planned:local-p1", name: "Strength — Push: chest, shoulders, triceps", type: "WeightTraining", start: DATE + "T00:00:00", durationHours: 1 };
  const withEvent = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [stale], completed: [], matched: [] } } } : d);
  const gym = { [DATE]: { name: "Legs", exercises: ["Barbell Back Squat"], sets: 12, logged: 0 } };
  const out = buildTraining({ ...input, days: withEvent, gym });
  assert.equal(out.todaySessions[0].title, "Legs");
  assert.equal(out.todaySessions[0].sport, "strength");
});

test("a strength plan paired with today's gym session leaves today's cards, also when it is not the app's own copy", () => {
  const plan = { id: "planned:991", name: "Strength — Push: chest, shoulders, triceps", type: "WeightTraining", start: DATE + "T00:00:00", durationHours: 1 };
  const aurin = { id: "aurin-gym:" + DATE, source: "local", type: "WeightTraining", name: "Upper Body", durationHours: 1, start: DATE + "T11:00:00" };
  const today = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [plan], completed: [aurin], matched: [] } } } : d);
  const gym = { [DATE]: { name: "Upper Body", exercises: ["Dumbbell Bench Press"], sets: 12, logged: 12 } };
  const out = buildTraining({ ...input, days: today, gym });
  assert.deepEqual(out.todaySessions, []);
});

test("a walk the watch found counts toward neither number of the week (602: 10 of 12 beside five workouts)", () => {
  const walk = { id: "gw:1", type: "Walk", name: "Walk", durationHours: 0.5, tss: 5 };
  const base = buildTraining(input).thisWeek;
  const withWalk = days.map(d => d.date === DATE ? { ...d, daily: { training: { ...(d.daily?.training || {}), completed: [...(d.daily?.training?.completed || []), walk] } } } : d);
  const t = buildTraining({ ...input, days: withWalk }).thisWeek;
  assert.equal(t.done, base.done);
  assert.equal(t.planned, base.planned);
});

test("a planned walk that was done, and a hike, still count toward the week", () => {
  const plan = { id: "planned:77", type: "Walk", name: "Walk", start: DATE + "T08:00:00", durationHours: 0.5 };
  const walk = { id: "gw:2", type: "Walk", name: "Walk", durationHours: 0.5 };
  const hike = { id: "gw:3", type: "Hike", name: "Hike", durationHours: 3 };
  const week = completed => buildTraining({ ...input, days: days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [plan], completed, matched: completed.length ? [{ planned: plan, actualId: "gw:2" }] : [] } } } : d) }).thisWeek;
  assert.equal(week([walk, hike]).done - week([]).done, 2);
});

test("a session done today under another name or start does today's plan, so it is not the next workout (1.1.1 check)", () => {
  const plan = { id: "planned:local-r1", source: "local", type: "Ride", name: "Endurance ride", start: DATE + "T17:00:00", durationHours: 1, tss: 50 };
  const done = { id: "i9", source: "intervals", type: "Ride", name: "Morning Ride", durationHours: 1.1, tss: 55, start: DATE + "T07:10:00" };
  const { sessions } = daySessions(DATE, DATE, { planned: [plan], completed: [done], matched: [] });
  assert.deepEqual(sessions.map(s => s.status), ["done"]);
  const today = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [plan], completed: [done], matched: [] } } } : d);
  const t = buildTraining({ ...input, days: today, gym: {} });
  assert.deepEqual(t.todaySessions, []);
  assert.notEqual(t.next?.date, DATE);
  // A run does not do the ride.
  const run = { ...done, id: "i10", type: "Run", name: "Run" };
  assert.deepEqual(daySessions(DATE, DATE, { planned: [plan], completed: [run], matched: [] }).sessions.map(s => s.status), ["done", "planned"]);
  // Paired on record with an older copy of the plan (renamed since): matched by id.
  const paired = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [plan], completed: [done], matched: [{ planned: { ...plan, name: "Old name", start: DATE + "T08:00:00" }, actualId: "i9" }] } } } : d);
  assert.deepEqual(buildTraining({ ...input, days: paired, gym: {} }).todaySessions, []);
});

test("a short extra session today does not do a longer plan of its sport", () => {
  const plan = { id: "planned:local-r2", source: "local", type: "Run", name: "Long run", start: DATE + "T17:00:00", durationHours: 1.5 };
  const shake = { id: "i11", source: "intervals", type: "Run", name: "Shakeout", durationHours: 0.33, start: DATE + "T07:00:00" };
  assert.deepEqual(daySessions(DATE, DATE, { planned: [plan], completed: [shake], matched: [] }).sessions.map(s => s.status), ["done", "planned"]);
});

test("a gym workout still running counts no logged sets; finished or left for hours it does", async () => {
  const { gymSheetLogged } = await import("../src/plan-context.js");
  const now = Date.parse("2026-12-09T18:45:00Z"), row = (type, done) => [type, "Seated Dumbbell Shoulder Press", 2, 10, 20, "", "", "", done ? "TRUE" : ""];
  const sheet = (times, rows) => [[], [], [], [], [], times, [], ...rows];
  const rows = [row("WARMUP", true), row("WORK", false), row("WORK", false)];
  // Started a minute ago, not finished: the day is not done.
  assert.equal(gymSheetLogged(sheet(["Odcvičeno", "2026-12-09T18:43:35Z", ""], rows), now), 0);
  // The same with the warm-up cells before the times.
  assert.equal(gymSheetLogged(sheet(["Rozcvička a protažení", "{}", "Odcvičeno", "2026-12-09T18:43:35Z", ""], rows), now), 0);
  // Finished, never started in the app (sets written by hand), or left unfinished for hours: the sets count.
  assert.equal(gymSheetLogged(sheet(["Odcvičeno", "2026-12-09T18:43:35Z", "2026-12-09T18:45:00Z"], rows), now), 1);
  assert.equal(gymSheetLogged(sheet([], rows), now), 1);
  assert.equal(gymSheetLogged(sheet(["Odcvičeno", "2026-12-09T13:00:00Z", ""], rows), now), 1);
});

test("Training: a gym workout still running keeps today's gym card, although the app already keeps an activity for it", () => {
  const own = { id: "aurin-gym:" + DATE, source: "local", type: "WeightTraining", name: "Legs", durationHours: 0.8, start: DATE + "T17:00:00", payload: { aurinGym: DATE } };
  const today = days.map(d => d.date === DATE ? { ...d, daily: { training: { planned: [], completed: [own], matched: [] } } } : d);
  const plan = { name: "Legs", exercises: ["Dřep"], minutes: 66, sets: 3, logged: 0 };
  const t = buildTraining({ ...input, days: today, gym: { [DATE]: { ...plan, running: true } } });
  assert.deepEqual(t.todaySessions.map(s => s.title), ["Legs"]);
  assert.deepEqual(t.sessions.filter(s => s.date === DATE).map(s => s.status), ["planned"]);
  // Finished (or left for hours): the activity does the day.
  assert.deepEqual(buildTraining({ ...input, days: today, gym: { [DATE]: { ...plan, logged: 2 } } }).todaySessions, []);
});

test("a stored gym day's name follows the app's language now, whatever language it was written in", async () => {
  const { planNameIn } = await import("../src/gym-language.js");
  assert.equal(planNameIn("Push: chest, shoulders, triceps", "cs"), "Push: prsa, ramena, triceps");
  assert.equal(planNameIn("Push: prsa, ramena, triceps, odlehčený týden", "en"), "Push: chest, shoulders, triceps, deload week");
});

test("a proposed workout has the strain the Training card gives it once planned", () => {
  assert.equal(proposalStrain({ sport: "ride", minutes: 60 }, { target_load: 62 }), plannedStrain(62));
  assert.equal(proposalStrain({ sport: "ride", minutes: 60 }, undefined), null, "no load, no number");
  const short = proposalStrain({ sport: "gym", minutes: 30 }), long = proposalStrain({ sport: "gym", minutes: 75 });
  assert.ok(short > 0 && long > short, `${short} < ${long}`);
});
