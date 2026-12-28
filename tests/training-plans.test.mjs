import test from "node:test";
import assert from "node:assert/strict";
import { planTemplates, getTemplate, planWorkoutId, planStart, planDays, planWeek, planQuality, planTest, planLoad, applyPlan, raceWorkout, raceId, templateSummary, levelShift, gymPhaseFor, leftAtStart, withLeft, planPreview, planChoice, planUndo, planCompletion } from "../src/training-plans.js";
import { planWeekRoles, planRoleOptions, weekTargets } from "../src/week-planner.js";
import { CYCLING_WORKOUTS, RUNNING_WORKOUTS, getWorkout } from "../src/workout-library.js";
import { SWIMMING_WORKOUTS } from "../src/swimming-workouts.js";

const CATALOGUE = { ride: CYCLING_WORKOUTS, run: RUNNING_WORKOUTS, swim: SWIMMING_WORKOUTS };
const monday = "2026-10-12";
const week = k => new Date(Date.parse(monday + "T12:00:00Z") + k * 7 * 86400000).toISOString().slice(0, 10);

test("every session of every plan is in the catalogue", () => {
  for (const t of planTemplates()) {
    for (const w of t.weeks) {
      for (const k of w.q) {
        if (k.test) continue;
        // A triathlon plan's key sessions say their sport.
        const levels = CATALOGUE[k.sport || t.sport].filter(x => x.family === k.family).map(x => x.level);
        assert.ok(levels.includes(k.level), `${t.id} ${k.family} level ${k.level}`);
      }
      for (const f of [w.long?.family, w.easy?.family].filter(Boolean)) assert.ok(CATALOGUE[t.sport].some(x => x.family === f), `${t.id} ${f}`);
      for (const [sport, sub] of Object.entries(w.sports || {})) if (sub.long?.family) assert.ok(CATALOGUE[sport].some(x => x.family === sub.long.family && (sub.long.level == null || x.level === sub.long.level)), `${t.id} ${sport} ${sub.long.family}`);
      assert.ok(w.load > 0 && w.load <= 1.1, t.id);
    }
    // A lighter week at least every fourth week, and race plans end with the race.
    const light = t.weeks.map((w, i) => w.load < .8 ? i : -1).filter(i => i >= 0);
    assert.ok(light.length >= 1, t.id);
    if (t.race) assert.equal(t.weeks.at(-1).race, true, t.id);
    assert.equal(templateSummary(t).weeks.length, t.weeks.length);
  }
});

test("the key session's workout: never harder than planned, shortened when time is short", () => {
  const id = planWorkoutId("run", { family: "run-cruise", level: 1 }, 45);
  assert.equal(id, "run-cruise-4x5-45");
  // Too little time for the level: the shortest of it, shortened; never a harder level.
  assert.match(planWorkoutId("ride", { family: "thr", level: 8 }, 40), /^pfd-thr-2x20-\d+~40$/);
  // A beginner one or two levels easier, an experienced athlete one harder.
  assert.equal(levelShift({ level: 1 }), -2);
  assert.equal(levelShift({ level: 4.4 }), 1);
  // A strong rider up to three levels harder: the same plan, a bigger session.
  assert.equal(levelShift({ level: 6 }), 3);
  assert.equal(levelShift({ level: 9 }), 3);
  assert.ok(planWorkoutId("ride", { family: "thr", level: 4 }, 90, 3) !== planWorkoutId("ride", { family: "thr", level: 4 }, 90, 0));
  assert.equal(planWorkoutId("run", { family: "run-cruise", level: 3 }, 60, -2), "run-cruise-4x5-60");
});

test("a race plan ends on race day; a near race starts it later", () => {
  const t = getTemplate("run-10k");
  const far = planStart(t, { today: "2026-10-11", raceDate: "2026-12-20" });
  assert.deepEqual([far.startDate, far.firstWeek], ["2026-10-12", 1]);
  const near = planStart(t, { today: "2026-10-28", raceDate: "2026-12-20" });
  assert.deepEqual([near.startDate, near.firstWeek], ["2026-10-12", 3]);
  assert.throws(() => planStart(t, { today: "2026-11-20", raceDate: "2026-12-20" }));
  // Without a race: this Monday until Tuesday, then the next one.
  assert.equal(planStart(getTemplate("ride-ftp"), { today: "2026-10-13" }).startDate, "2026-10-12");
  assert.equal(planStart(getTemplate("ride-ftp"), { today: "2026-10-15" }).startDate, "2026-10-19");
});

test("a plan started on a Tuesday without a chosen day has nothing on the Monday gone by, its test neither", () => {
  // Friday is the long day, so the week's first key day, Monday, takes the test.
  const minutes = [60, 45, 60, 45, 120, 45, 45], days = Array.from({ length: 7 }, () => []);
  for (const [id, sport] of [["ride-ftp", "ride"], ["swim-css", "swim"]]) {
    const template = getTemplate(id), week = days.map((_, i) => [0, 2, 4].includes(i) ? [sport] : []);
    const testOn = today => {
      const plan = { templateId: id, sport, ...planStart(template, { today }) }, pw = planWeek(plan, "2026-10-12");
      return planWeekRoles(week, { ...planRoleOptions(plan, planQuality(pw), null, planTest(pw, plan)), minutes }).findIndex(d => d.items.some(x => x.test?.on));
    };
    assert.equal(testOn("2026-10-12"), 0, id);
    assert.equal(testOn("2026-10-13"), 2, id);
  }
  assert.equal(planStart(getTemplate("ride-ftp"), { today: "2026-10-12" }).firstDay, undefined);
  assert.equal(planStart(getTemplate("ride-ftp"), { today: "2026-10-13" }).firstDay, "2026-10-13");
  assert.equal(planStart(getTemplate("ride-ftp"), { today: "2026-10-15" }).firstDay, undefined);
});

test("a gym plan started mid-week has its strength test and its sessions on the days left", () => {
  const days = Array.from({ length: 7 }, (_, i) => [0, 2, 4].includes(i) ? ["gym"] : []), on = i => new Date(Date.parse("2026-10-12T12:00:00Z") + i * 86400000).toISOString().slice(0, 10);
  for (const [today, tested, sessions] of [["2026-10-12", 0, 3], ["2026-10-13", 2, 2]]) {
    const when = planStart(getTemplate("gym-strength"), { today }), left = leftAtStart(when, today), plan = { templateId: "gym-strength", sport: "gym", ...when, left };
    const phases = days.map((_, i) => gymPhaseFor(plan, on(i), days));
    assert.equal(phases.findIndex(p => p?.test), tested, today);
    assert.equal(phases.filter(Boolean).length, sessions, today);
    assert.equal(planPreview(getTemplate("gym-strength"), { days: [0, 2, 4], firstDay: when.firstDay, left, startDate: when.startDate }).weeks[0].sessions, sessions, today);
    // More gym days than sessions: the day off between them stays, with fewer sessions.
    if (when.firstDay) for (const [gym, start, want] of [[[0, 1, 2, 3, 4], 2, [2, 4]], [[0, 1, 2, 3, 4, 5, 6], 4, [4, 6]], [[0, 2, 4, 5], 1, [2, 4]], [[4, 5], 5, [5]]]) {
      const list = Array.from({ length: 7 }, (_, i) => gym.includes(i) ? ["gym"] : []);
      assert.deepEqual(list.map((_, i) => i).filter(i => gymPhaseFor({ ...plan, firstDay: on(start), left: { [on(0)]: { from: on(start) } } }, on(i), list)), want);
      assert.equal(planPreview(getTemplate("gym-strength"), { days: gym, firstDay: on(start), left: { [on(0)]: { from: on(start) } }, startDate: when.startDate }).weeks[0].sessions, want.length);
      // All of them done is a whole week done.
      assert.equal(planCompletion({ ...plan, firstDay: on(start), left: { [on(0)]: { from: on(start) } } }, { days: gym, doneDates: want.map(on), today: on(7) })[1], 100);
    }
    // The next week is a whole one.
    assert.equal(days.filter((_, i) => gymPhaseFor(plan, on(7 + i), days)).length, 3);
  }
});

test("a running gym plan with only its first day (no `left`) keeps the week it has", () => {
  const days = Array.from({ length: 7 }, (_, i) => [0, 2, 4].includes(i) ? ["gym"] : []), on = i => new Date(Date.parse("2026-10-12T12:00:00Z") + i * 86400000).toISOString().slice(0, 10);
  const plan = { templateId: "gym-strength", sport: "gym", startDate: on(0) }, week = p => days.map((_, i) => gymPhaseFor(p, on(i), days)?.name ?? null);
  assert.deepEqual(week({ ...plan, firstDay: on(1) }), week(plan));
});

test("gym sessions already done count, and the strength test is not asked for twice", () => {
  const days = Array.from({ length: 7 }, (_, i) => [0, 1, 3, 5].includes(i) ? ["gym"] : []), on = i => new Date(Date.parse("2026-10-12T12:00:00Z") + i * 86400000).toISOString().slice(0, 10);
  const plan = { templateId: "gym-strength", sport: "gym", startDate: on(0) }, week = left => days.map((_, i) => gymPhaseFor({ ...plan, left: { [on(0)]: { from: on(2), ...left } } }, on(i), days));
  assert.deepEqual(week({ gym: 1, tested: true }).map(p => p ? Boolean(p.test) : null), [null, null, null, false, null, false, null]);
  // The missed test comes on the first day left.
  assert.equal(week({ gym: 0 }).findIndex(p => p?.test), 3);
  // Four a week, two of them done: the two next to each other both stay.
  const four = [0, 1, 3, 4].reduce((all, i) => { all[i] = ["gym"]; return all; }, Array.from({ length: 7 }, () => []));
  assert.deepEqual([3, 4].map(i => Boolean(gymPhaseFor({ ...plan, perWeek: 4, left: { [on(0)]: { from: on(2), gym: 2, tested: true } } }, on(i), four))), [true, true]);
});

test("a week laid out again: a long session done is not placed again, a missed one goes to a day left", () => {
  const list = Array.from({ length: 7 }, (_, i) => [1, 3, 5, 6].includes(i) ? ["ride"] : []), roles = left => planWeekRoles(list, { quality: 1, prefer: "ride", mainSport: "ride", minutes: Array(7).fill(120), longDay: 1, ...left }).flatMap((d, i) => d.items.some(x => x.role === "long") ? [i] : []);
  assert.deepEqual(roles({}), [1]);
  assert.deepEqual(roles({ from: 2 }), [6]);
  assert.deepEqual(roles({ from: 2, longDone: true }), []);
});

test("a week laid out again: no hard session on the day after a hard one done, that day is a recovery one", () => {
  const list = Array.from({ length: 7 }, (_, i) => [0, 2, 3, 5].includes(i) ? ["ride"] : []), roles = done => planWeekRoles(list, { quality: 1, prefer: "ride", mainSport: "ride", minutes: Array(7).fill(90), from: 3, done }).map(d => d.items[0]?.role ?? null);
  assert.equal(roles([])[3], "quality");
  assert.equal(roles([2])[3], "recovery");
});

test("a later change keeps the first week's own completion, and a session skipped before it is not counted twice", () => {
  const plan = { templateId: "run-10k", sport: "run", startDate: "2026-10-12", raceDate: "2026-12-20", raceKm: 10, left: { "2026-10-12": { from: "2026-10-15" } } }, days = [0, 2, 4, 6], doneDates = ["2026-10-16", "2026-10-18"];
  const later = withLeft(plan, { "2026-10-26": { from: "2026-10-28", done: [] } });
  assert.equal(planCompletion(later, { days, doneDates, today: "2026-10-27" })[1], 100);
  // The plan's chart too: two sessions in the week it started in, also when that week's days change again.
  const sessions = left => planPreview(getTemplate("run-10k"), { days, startDate: plan.startDate, left }).weeks[0].sessions;
  assert.equal(sessions(leftAtStart({ startDate: plan.startDate }, "2026-10-15")), 2);
  assert.equal(sessions({ "2026-10-12": { from: "2026-10-16", start: "2026-10-15", done: [] } }), 2);
  const skipped = { ...plan, left: { "2026-10-12": { from: "2026-10-14", done: [] } }, edits: { "2026-10-12": { skip: true } } };
  assert.equal(planCompletion(skipped, { days, doneDates, today: "2026-10-19" })[1], 67);});

test("a week laid out again places only the key sessions not done", () => {
  const plan = { templateId: "run-10k", startDate: "2026-10-12", raceDate: "2026-12-20", raceKm: 10 }, families = p => planWeek(p, "2026-10-26").spec.q.map(k => k.family);
  const all = families(plan);
  assert.ok(all.length > 1);
  const level = planWeek(plan, "2026-10-26").spec.q[0].level ?? null;
  assert.deepEqual(families({ ...plan, left: { "2026-10-26": { from: "2026-10-28", done: [{ kind: "quality", sport: "run", family: all[0], level }] } } }), all.slice(1));
  // Any other week is whole.
  assert.deepEqual(families({ ...plan, left: { "2026-10-19": { from: "2026-10-21", done: [{ kind: "quality", sport: "run", family: all[0], level }] } } }), all);
});

test("a plan moved by whole weeks loses its mid-week first day, and Undo brings it back", () => {
  const plan = { templateId: "ride-ftp", sport: "ride", startDate: "2026-10-12", firstDay: "2026-10-13" };
  for (const [proposal, choice, start] of [[{ type: "week" }, "repeat", "2026-10-19"], [{ type: "week" }, "light", "2026-10-26"], [{ type: "return", weeks: 1 }, "shift", "2026-10-19"]]) {
    const moved = planChoice(plan, proposal, choice, { today: "2026-10-19" });
    assert.deepEqual([moved.startDate, moved.firstDay], [start, null], choice);
    assert.deepEqual([planUndo(moved).startDate, planUndo(moved).firstDay], ["2026-10-12", "2026-10-13"], choice);
  }
});

test("too few days of the sport: the freest days are added, spread out", () => {
  const prefs = { days: [[], ["run"], [], [], [], [], []], availability: [0, 60, 60, 45, 60, 90, 120].map(minutes => ({ minutes })) };
  const r = planDays(getTemplate("run-half"), prefs);
  assert.equal(r.days.filter(d => d.includes("run")).length, 4);
  assert.ok(!r.added.includes(0), "no time on Monday");
  assert.ok(r.added.every(i => !r.added.includes(i + 1)), JSON.stringify(r.added));
});

const days = [["gym"], ["ride", "run"], ["run"], ["ride"], ["gym", "run"], ["ride", "gym"], ["run", "gym"]];
const targetsFor = (plan, k, extra = {}) => {
  const start = week(k), pw = planWeek(plan, start);
  return applyPlan(weekTargets({ roles: planWeekRoles(days, { quality: planQuality(pw), prefer: plan.sport ?? getTemplate(plan.templateId).sport }), ctl: 50, days: [], today: start, weekStart: start, plan: planLoad(pw), ...extra }), plan, start, { thresholdPace: 280 });
};

test("the plan sets the week: quality days, the long run, a lighter week", () => {
  const plan = { templateId: "run-10k", startDate: monday, raceDate: week(9).replace(/12$/, "20"), raceKm: 10 };
  const w3 = targetsFor(plan, 2), runs = w3.items.filter(x => x.sport === "run");
  assert.deepEqual(runs.filter(x => x.role === "quality").map(x => x.plan.family), ["run-vo2-short", "run-tempo"]);
  assert.equal(runs.find(x => x.role === "long").minutes, 60);
  assert.equal(w3.plan.week, 3);
  const w4 = targetsFor(plan, 3);
  assert.equal(w4.recovery, true);
  assert.equal(w4.target, Math.round(50 * 7 * .7));
  // A heavy last week the data calls a recovery week stays one in a build week.
  assert.equal(targetsFor(plan, 2, { weekLoads: [600] }).target, Math.round(350 * .7));
});

test("three run days keep one key session, so one run stays easy", () => {
  const plan = { templateId: "run-10k", startDate: monday, raceDate: week(9).replace(/12$/, "20"), raceKm: 10 };
  const three = [["gym"], ["run"], [], ["run"], ["gym"], [], ["run"]], start = week(2), pw = planWeek(plan, start);
  const runs = applyPlan(weekTargets({ roles: planWeekRoles(three, { quality: planQuality(pw), prefer: "run" }), ctl: 50, days: [], today: start, weekStart: start, plan: planLoad(pw) }), plan, start, { thresholdPace: 280 }).items.filter(x => x.sport === "run");
  assert.equal(runs.length, 3);
  assert.deepEqual(runs.filter(x => x.role === "quality").map(x => x.plan.family), ["run-vo2-short"]);
  assert.equal(runs.filter(x => x.role === "long").length, 1);
  assert.equal(runs.filter(x => x.role === "endurance").length, 1, JSON.stringify(runs.map(x => x.role)));
  // Four run days, of which only three this week: one key session too.
  const fourDays = { ...plan, weekDays: { [start]: 3 } };
  const left = targetsFor(fourDays, 2).items.filter(x => x.sport === "run");
  assert.equal(left.filter(x => x.role === "quality").length, 1, JSON.stringify(left.map(x => x.role)));
});

test("race week: the race on its day, nothing of the sport after it", () => {
  const plan = { templateId: "run-10k", startDate: monday, raceDate: "2026-12-19", raceKm: 10 };
  const items = targetsFor(plan, 9).items.filter(x => x.sport === "run");
  const race = items.find(x => x.role === "race");
  assert.equal(race.date, "2026-12-19");
  assert.equal(race.plan.workoutId, raceId(10, 47));
  assert.ok(items.every(x => x.date <= "2026-12-19"));
  assert.equal(items.find(x => x.date === "2026-12-18")?.plan.family ?? "run-easy-strides", "run-easy-strides");
});

test("the FTP plan starts and ends with a test", () => {
  const plan = { templateId: "ride-ftp", startDate: monday };
  const first = targetsFor(plan, 0).items.filter(x => x.sport === "ride");
  assert.equal(first.find(x => x.role === "quality").plan.workoutId, "test-ride-ftp20");
  assert.equal(targetsFor(plan, 7).items.find(x => x.sport === "ride" && x.plan?.kind === "test")?.plan.workoutId, "test-ride-ftp20");
  assert.equal(planWeek(plan, week(8)), null);
});

test("race day is a workout the library can plan", async () => {
  const w = raceWorkout(raceId(21.1, 103));
  assert.equal(w.sport, "run");
  assert.ok(Math.abs(w.duration_minutes - 123) <= 1, String(w.duration_minutes));
  assert.equal((await getWorkout({}, raceId(5, 30))).family, "race");
});

test("the plan's quality count goes to the plan's sport first", () => {
  const roles = planWeekRoles(days, { quality: 1, prefer: "ride" });
  const q = roles.flatMap(d => d.items.filter(x => x.role === "quality").map(x => x.sport));
  assert.deepEqual(q, ["ride"]);
  assert.equal(planWeekRoles(days, { quality: 0 }).flatMap(d => d.items).filter(x => x.role === "quality").length, 0);
  // Readiness still caps it.
  assert.equal(planWeekRoles(days, { quality: 2, readiness: "red" }).flatMap(d => d.items).filter(x => x.role === "quality").length, 0);
});

test("the gym plan: its phase on the first gym days of the week, a day apart", async () => {
  const { gymPhaseFor } = await import("../src/training-plans.js");
  const plan = { templateId: "gym-cycling", startDate: monday };
  const gymDays = [["gym"], ["gym"], [], ["ride", "gym"], [], ["gym"], []];
  assert.equal(gymPhaseFor(plan, "2026-10-12", gymDays).phaseName, "Základ");
  assert.equal(gymPhaseFor(plan, "2026-10-13", gymDays), null, "not two days in a row");
  assert.ok(gymPhaseFor(plan, "2026-10-15", gymDays));
  assert.equal(gymPhaseFor(plan, "2026-10-17", gymDays), null, "two sessions a week");
  // The transition week has one session; the strength phases few heavy repetitions.
  assert.equal(gymPhaseFor(plan, week(11), gymDays).sets, 2);
  assert.equal(gymPhaseFor(plan, shiftDays(week(11), 3), gymDays), null);
  assert.equal(gymPhaseFor(plan, week(15), gymDays).reps, "3–5");
  assert.equal(getTemplate("gym-cycling").weeks.length, 18);
});
const shiftDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

test("the strength generator follows the plan's phase: its exercises, sets and repetitions", async () => {
  const { generateStrengthPlan, EXERCISES } = await import("../src/strength-generator.js");
  const { gymPhaseFor } = await import("../src/training-plans.js");
  const phase = gymPhaseFor({ templateId: "gym-cycling", startDate: monday }, week(15), [["gym"], [], [], ["gym"], [], [], []]);
  const context = { date: week(15), profile: { sex: "male" }, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 200 }, strength: { recentCompletedSets: [], plannedSessions: [] } };
  const plan = generateStrengthPlan(context, { planPhase: phase, durationMinutes: 75 });
  const work = plan.rows.filter(r => r[0] === "WORK");
  // The first slot's first alternative the default gym has, or a variant it takes turns with.
  const { variantsOf } = await import("../src/strength-generator.js");
  const first = ["Trap Bar Deadlift", "Barbell Romanian Deadlift", "Dumbbell Romanian Deadlift"];
  assert.ok(work.some(r => [...first, ...first.flatMap(variantsOf)].includes(r[1])));
  for (const r of work) if (!["core", "anti_rotation", "trunk_flexion"].includes(EXERCISES[r[1]].pattern)) assert.equal(r[4], "3–5", r[1]);
  assert.ok(Math.max(...[...new Set(work.map(r => r[1]))].map(ex => work.filter(r => r[1] === ex).length)) <= 3);
  assert.match(plan.planName, /Síla 2/);
  assert.match(work[0][9], /RPE 7–9/);
  // A focus the athlete chose wins over the plan.
  assert.doesNotMatch(generateStrengthPlan(context, { planPhase: phase, focusMuscles: ["chest"], durationMinutes: 60 }).planName, /Síla/);
});

test("a missed key session: the app proposes a day, the athlete's choice moves it", async () => {
  const { missedSession, planChoice, proposalView } = await import("../src/training-plans.js");
  const plan = { templateId: "run-10k", startDate: monday, raceDate: week(9).replace(/12$/, "20"), raceKm: 10 };
  const start = week(2), pw = planWeek(plan, start);
  const targets = p => applyPlan(weekTargets({ roles: planWeekRoles(days, { quality: planQuality(pw), prefer: "run" }), ctl: 50, days: [], today: start, weekStart: start, plan: planLoad(pw) }), p, start, { thresholdPace: 280 });
  const base = targets(plan), firstKey = base.items.find(x => x.sport === "run" && x.role === "quality");
  const today = shiftDays(firstKey.date, 1);
  const missed = missedSession(base, plan, start, today, []);
  assert.equal(missed.date, firstKey.date);
  assert.ok(missed.days.every(d => d >= today));
  // Done that day: nothing to ask.
  assert.equal(missedSession(base, plan, start, today, [firstKey.date]), null);
  // Today's plan line: the run sessions from today to Sunday, today's only while no run is done today.
  const { planSessionsLeft } = await import("../src/training-plans.js");
  const ahead = base.items.filter(x => x.sport === "run" && x.plan?.workoutId && (x.slot || 0) === 0 && x.date >= today);
  assert.ok(ahead.length > 0);
  assert.equal(planSessionsLeft(base, plan, today, []), ahead.length);
  const todays = ahead.filter(x => x.date === today).length;
  assert.equal(planSessionsLeft(base, plan, today, [today]), ahead.length - todays);
  assert.equal(planSessionsLeft(null, plan, today, []), null);
  const view = proposalView(missed, plan, today);
  assert.match(view.text, /Včera/);
  // Moved to Saturday: Saturday gets the session, the question is answered.
  const sat = shiftDays(start, 5), moved = planChoice(plan, missed, "move", { today, date: sat });
  const after = targets(moved), item = after.items.find(x => x.sport === "run" && x.date === sat);
  assert.equal(item.plan.family, firstKey.plan.family);
  assert.equal(item.plan.movedFrom, firstKey.date);
  assert.equal(missedSession(after, moved, start, today, []), null);
  assert.throws(() => planChoice(plan, missed, "move", { today, date: shiftDays(start, 9) }));
  // Skipped: not asked again either.
  assert.equal(missedSession(base, planChoice(plan, missed, "skip", { today }), start, today, []), null);
});

test("illness pauses the plan; back, it proposes what next", async () => {
  const { planPause } = await import("../src/training-plans.js");
  const plan = { templateId: "ride-ftp", startDate: monday };
  const sick = planPause(plan, { status: "sick", statusUntil: null }, "2026-10-21").plan;
  assert.equal(sick.pauseFrom, "2026-10-21");
  assert.equal(planPause(sick, { status: "sick" }, "2026-10-23").changed, false);
  // Ten days away: nothing changes until the athlete answers.
  const back = planPause(sick, { status: "active" }, "2026-10-31").plan;
  assert.deepEqual([back.startDate, back.pauseFrom, back.proposal.type, back.proposal.weeks], [monday, null, "return", 2]);
  assert.deepEqual(back.proposal.options, ["light", "shift", "continue"]);
  const shifted = planChoice(back, back.proposal, "shift", { today: "2026-10-31" });
  assert.deepEqual([shifted.startDate, shifted.shiftedWeeks, shifted.proposal], ["2026-10-26", 2, null]);
  assert.equal(planUndo(shifted).startDate, monday);
  assert.equal(planUndo(shifted).proposal.type, "return");
  // Three days: no question.
  assert.equal(planPause(planPause(plan, { status: "sick" }, "2026-10-21").plan, { status: "active" }, "2026-10-24").plan.proposal, undefined);
  // A race plan keeps its race day: no moving it, a lighter week back.
  const race = { templateId: "run-10k", startDate: monday, raceDate: "2026-12-20", raceKm: 10 };
  const r = planPause(planPause(race, { status: "on_break" }, "2026-10-26").plan, { status: "active" }, "2026-11-02").plan;
  assert.deepEqual(r.proposal.options, ["light", "continue"]);
  const light = planChoice(r, r.proposal, "light", { today: "2026-11-02" });
  assert.equal(light.startDate, monday);
  const w = planWeek(light, "2026-11-02");
  assert.ok(w.spec.returning && w.spec.load <= .8 && w.spec.q.length <= 1);
  assert.ok(!planWeek(light, "2026-11-09").spec.returning);
});

test("a week with key sessions missed: repeat it, go on, or a lighter week first", async () => {
  const { planReview, planChoice } = await import("../src/training-plans.js");
  const plan = { templateId: "ride-ftp", startDate: monday };
  const keyDates = ["2026-10-13", "2026-10-16"];
  const r = planReview(plan, "2026-10-19", { keyDates, doneDates: ["2026-10-13"] });
  assert.deepEqual([r.proposed, r.plan.startDate, r.plan.reviewed, r.plan.proposal.week, r.plan.proposal.done, r.plan.proposal.total], [true, monday, "2026-10-19", 1, 1, 2]);
  assert.equal(planReview(r.plan, "2026-10-19", { keyDates, doneDates: [] }).changed, false, "once a week");
  assert.equal(planChoice(r.plan, r.plan.proposal, "repeat", { today: "2026-10-19" }).startDate, "2026-10-19");
  const light = planChoice(r.plan, r.plan.proposal, "light", { today: "2026-10-19" });
  assert.equal(planWeek(light, "2026-10-19").spec.light, true);
  assert.equal(planWeek(light, "2026-10-19").spec.q.length, 0);
  assert.equal(planWeek(light, "2026-10-26").week, 1);
  assert.equal(planChoice(r.plan, r.plan.proposal, "continue", { today: "2026-10-19" }).startDate, monday);
  // Made up later that week on an easy day: no question.
  assert.equal(planReview(plan, "2026-10-19", { keyDates, doneDates: ["2026-10-13", "2026-10-17"] }).proposed, false);
  assert.equal(planReview({ templateId: "run-10k", startDate: monday, raceDate: "2026-12-20" }, "2026-10-19", { keyDates, doneDates: [] }).proposed, false);
});

test("every changed session says why and what it was", async () => {
  const { planChanges, planOriginal, planEdit } = await import("../src/training-plans.js");
  const { capWeekTargets } = await import("../src/adaptive-week.js");
  const plan = { templateId: "run-10k", startDate: monday, raceDate: "2026-12-20", raceKm: 10 };
  const start = week(2);
  const targets = p => { const pw = planWeek(p, start); return applyPlan(weekTargets({ roles: planWeekRoles(days, { quality: planQuality(pw), prefer: "run" }), ctl: 50, days: [], today: start, weekStart: start, plan: planLoad(pw) }), p, start, { thresholdPace: 280 }); };
  const base = targets(plan), runs = base.items.filter(x => x.sport === "run" && x.plan);
  // Nothing changed: nothing to explain.
  assert.ok(planChanges(base.items, targets(planOriginal(plan)).items, plan, start).every(x => !x.plan?.change));
  // The athlete moved a key session: it says from which day and keeps the original.
  const key = runs.find(x => x.plan.kind === "quality"), free = Array.from({ length: 7 }, (_, i) => shiftDays(start, i)).find(d => !runs.some(x => x.date === d));
  const moved = planEdit(plan, { date: key.date, op: "move", to: free }, start);
  const m = planChanges(targets(moved).items, targets(planOriginal(moved)).items, moved, start).find(x => x.date === free && x.sport === "run");
  assert.equal(m.plan.change.kind, "moved");
  assert.equal(m.plan.change.original.label, key.label);
  assert.match(m.plan.change.line, /^Přesunuto z /);
  // Shortened by the athlete: from what to what.
  const easy = runs.find(x => x.plan.kind === "long"), short = planEdit(plan, { date: easy.date, op: "minutes", minutes: easy.minutes - 15 }, start);
  const s = planChanges(targets(short).items, targets(planOriginal(short)).items, short, start).find(x => x.date === easy.date && x.sport === "run");
  assert.equal(s.plan.change.kind, "shorter");
  assert.equal(s.plan.change.original.minutes, easy.minutes);
  // A lighter week the athlete chose: its key sessions were what they were.
  const light = { ...plan, lightWeeks: [start] };
  const l = planChanges(targets(light).items, targets(planOriginal(light)).items, light, start).filter(x => x.plan?.change);
  assert.ok(l.length >= 1);
  assert.ok(l.every(x => x.plan.change.kind === "easier" && x.plan.change.original.label));
  // Less free time that day than the plan wanted: shorter, with the free minutes.
  const prefs = { availability: Array.from({ length: 7 }, (_, i) => ({ minutes: shiftDays(start, i) === easy.date ? 60 : null, preferredSports: [] })) };
  const capped = capWeekTargets(base, prefs).items, c = planChanges(capped, capped, plan, start).find(x => x.date === easy.date && x.sport === "run");
  assert.equal(c.plan.change.kind, "shorter");
  assert.match(c.plan.change.line, /30 min/);
});

test("the plan follows the trend: a lighter week sooner, a level up, a red morning", async () => {
  const { planTrend, planChoice, planUndo, planChanges, planOriginal, planEase, proposalView, planEdit } = await import("../src/training-plans.js");
  const plan = { templateId: "run-10k", startDate: monday, raceDate: "2026-12-20", raceKm: 10 };
  const targets = (p, start) => { const pw = planWeek(p, start); return applyPlan(weekTargets({ roles: planWeekRoles(days, { quality: planQuality(pw), prefer: "run" }), ctl: 50, days: [], today: start, weekStart: start, plan: planLoad(pw) }), p, start, { thresholdPace: 280 }); };
  const template = getTemplate("run-10k"), recovery = template.weeks.findIndex((w, i) => i > 0 && w.phase === "recovery");
  const now = week(recovery - 1), build = planWeek(plan, now);
  assert.ok(!["recovery", "taper", "race"].includes(build.spec.phase));
  // HRV below normal: the recovery week a week ahead is proposed for now; "Apply" makes it.
  const hrv = { below: 5, values: Array(14).fill(50), low: 52, high: 64, sleep: 370 };
  const offered = planTrend(plan, now, { hrvDown: true, hrv });
  assert.equal(offered.proposal.type, "lighter");
  assert.equal(offered.proposal.applied, false);
  assert.equal(planWeek(offered, now).spec.phase, build.spec.phase, "nothing changes before the answer");
  assert.equal(proposalView(offered.proposal, offered, now).button, "Použít");
  const lighter = { ...planChoice(offered, offered.proposal, "ok", { today: now }), proposal: offered.proposal };
  assert.equal(planWeek(lighter, now).spec.phase, "recovery");
  assert.equal(planWeek(lighter, now).week, recovery);
  assert.equal(planWeek(lighter, week(recovery)).spec.phase, build.spec.phase);
  // The race day stays.
  assert.equal(lighter.raceDate, plan.raceDate);
  const view = proposalView(lighter.proposal, lighter, now);
  assert.match(view.text, /5 dní z posledních 7/);
  assert.match(view.text, /6 h 10 min/);
  assert.equal(view.chart.low, 52);
  // Its sessions say what they were.
  const changed = planChanges(targets(lighter, now).items, targets(planOriginal(lighter), now).items, lighter, now).filter(x => x.plan?.change);
  assert.ok(changed.length >= 1 && changed.every(x => x.plan.change.kind === "easier" && /^Bylo: /.test(x.plan.change.line)));
  // "Keep" leaves the plan as it is, checked for this week so not asked again.
  const kept = planChoice(offered, offered.proposal, "keep", { today: now });
  assert.equal(kept.pulled ?? null, null);
  assert.equal(kept.proposal, null);
  assert.equal(kept.trendChecked, now);
  assert.equal(planChoice(offered, offered.proposal, "ok", { today: now }).pulled.at, now);
  // Nothing in a recovery week, without a recovery week ahead, or already asked.
  assert.equal(planTrend(plan, week(recovery), { hrvDown: true, hrv }).proposal, undefined);
  // Every key session done and easy, HRV steady: next week one level up.
  const offeredUp = planTrend(plan, week(1), { keysDone: true, rpe: [6, 5, 6.5] });
  assert.equal(offeredUp.proposal?.type, "harder");
  assert.equal(offeredUp.stepUp ?? null, null, "nothing changes before the answer");
  const steady = planChoice(offeredUp, offeredUp.proposal, "ok", { today: week(1) });
  assert.equal(steady.stepUp.from, week(2));
  assert.equal(planTrend(plan, week(1), { keysDone: true, rpe: [8, 7, 7] }).proposal, undefined);
  assert.equal(planTrend(plan, week(1), { keysDone: false, rpe: [5, 5, 5] }).proposal, undefined);
  const up = planChanges(targets(steady, week(2)).items, targets(planOriginal(steady), week(2)).items, steady, week(2)).filter(x => x.plan?.change);
  assert.ok(up.some(x => x.plan.change.kind === "harder"));
  // A red or yellow morning: the plan offers to swap today's key session with an easy day ahead; nothing changes until the answer.
  const runDays = [["run"], [], ["run"], ["run"], [], ["run"], []];
  const t2 = (p, start) => { const pw = planWeek(p, start); return applyPlan(weekTargets({ roles: planWeekRoles(runDays, { quality: planQuality(pw), prefer: "run" }), ctl: 50, days: [], today: start, weekStart: start, plan: planLoad(pw) }), p, start, { thresholdPace: 280 }); };
  const start = week(2), key = t2(plan, start).items.filter(x => x.sport === "run" && x.plan?.kind === "quality")[1];
  assert.equal(planEase(plan, t2(plan, start), key.date, "green"), null);
  const offer = planEase(plan, t2(plan, start), key.date, "red", { hrv: 38, low: 52, high: 64, sleep: 320 });
  assert.equal(offer.type, "ease");
  assert.equal(offer.option, "swap");
  const easeView = proposalView(offer, plan, key.date);
  assert.equal(easeView.options.length, 1);
  assert.match(easeView.text, /HRV 38 ms/);
  // Today changed by hand since the offer: the offer no longer applies.
  assert.throws(() => planChoice({ ...plan, ease: offer, edits: { [key.date]: { minutes: 30 } } }, offer, "swap", { today: key.date }));
  // Keep: the plan as it was, the offer gone.
  const keptEase = planChoice({ ...plan, ease: offer }, offer, "keep", { today: key.date });
  assert.equal(keptEase.ease, null);
  assert.equal(keptEase.edits?.[key.date], undefined);
  assert.throws(() => planChoice(plan, offer, "swap", { today: week(3) }));
  // Apply: the swap, with the reason on both days; undo puts the plan and the offer back.
  const red = planChoice({ ...plan, ease: offer }, offer, "swap", { today: key.date });
  assert.equal(red.edits[key.date].auto, "red");
  assert.equal(red.edits[key.date].to, offer.to);
  const after = planChanges(t2(red, start).items, t2(planOriginal(red), start).items, red, start);
  const today = after.find(x => x.sport === "run" && x.date === key.date), moved = after.find(x => x.sport === "run" && x.date === red.edits[key.date].to);
  assert.equal(today.plan.change.kind, "easier");
  assert.match(today.plan.change.text, /HRV 38 ms/);
  assert.equal(moved.plan.change.kind, "moved");
  assert.equal(moved.label, key.label);
  const undone = planUndo(red);
  assert.equal(undone.edits?.[key.date], undefined);
  assert.equal(undone.ease.date, key.date);
  // Already changed that day: nothing more.
  assert.equal(planEase(red, t2(red, start), key.date, "red"), null);
  // A yellow morning offers the same swap, in yellow words.
  const yellow = planEase(plan, t2(plan, start), key.date, "yellow");
  assert.equal(yellow.option, "swap");
  const y = planChoice(plan, yellow, "swap", { today: key.date });
  assert.match(planChanges(t2(y, start).items, t2(planOriginal(y), start).items, y, start).find(x => x.date === key.date).plan.change.line, /lower readiness|nižší připravenost/);
  // No easy day ahead to swap with: an easy session instead on yellow, the day off on red.
  const last = t2(plan, start).items.filter(x => x.sport === "run" && x.plan).at(-1), lone = { items: t2(plan, start).items.filter(x => x.date <= key.date).map(x => x.date === key.date ? x : x) };
  const easy = planEase(plan, lone, key.date, "yellow");
  assert.equal(easy.option, "easy");
  assert.equal(planEase(plan, lone, key.date, "red").option, "skip");
  const eased = planChoice(plan, easy, "easy", { today: key.date });
  const easedDay = t2(eased, start).items.find(x => x.sport === "run" && x.date === key.date);
  assert.equal(easedDay.plan.kind, "easy");
  assert.ok(easedDay.minutes <= 60);
  assert.ok(last);
});
