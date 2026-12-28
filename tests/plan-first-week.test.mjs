// The plan before its start (GET /app/api/plans/preview): a gym plan's sets a
// week and the sessions of the first week, and the profile's steps goal.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { getTemplate, planSports } from "../src/training-plans.js";
import { gymPlanSets } from "../src/gym-plan-sets.js";
import { normalizeProfile } from "../src/energy-profile.js";

const monday = "2027-01-04", hour = Array.from({ length: 7 }, () => ({ minutes: 60 }));
const on = (...list) => Array.from({ length: 7 }, (_, i) => list.includes(i) ? ["gym"] : []);
const gym = (templateId, { days = on(0, 2, 5), availability = hour, first = null, from = monday, perWeek = 3, chipOn, ...week } = {}) => {
  const usual = { days, availability, ...week };
  return gymPlanSets({ templateId, startDate: monday, perWeek }, { usual, first: first || usual, chipOn, from, setup: { experience: "regular" }, profile: { sex: "male" } });
};
const total = list => list.reduce((sum, x) => sum + x.sets, 0);

test("a gym plan says its sets a week and the first week's sessions", () => {
  const p = gym("gym-muscle");
  assert.deepEqual(p.first.map(x => [x.date, x.minutes]), [["2027-01-04", 60], ["2027-01-06", 60], ["2027-01-09", 60]]);
  assert.equal(p.weeks.length, getTemplate("gym-muscle").weeks.length);
  assert.equal(total(p.first), p.weeks[0]);
  // What fits into an hour with the rests, not the phase's sets of six exercises.
  assert.ok(p.first.every(x => x.sets >= 6 && x.sets <= 14), JSON.stringify(p.first));
  assert.ok(total(gym("gym-muscle", { availability: hour.map(() => ({ minutes: 30 })) }).first) < p.weeks[0]);
});

test("the week planner's length of a session goes before the day's free time", () => {
  const free = hour.map(() => ({ minutes: 90 })), chipOn = date => ({ minutes: date === monday ? 30 : 70, role: "gym" }), p = gym("gym-muscle", { availability: free, chipOn });
  assert.deepEqual(p.first.map(x => x.minutes), [30, 70, 70]);
  assert.ok(p.first[0].sets < p.first[1].sets);
  // The later weeks have the same days and time, so the same lengths.
  assert.equal(p.weeks[1], p.weeks[0]);
});

test("under 30 minutes no gym session is made, as after the start", () => {
  for (const minutes of [5, 15, 25]) {
    const p = gym("gym-muscle", { availability: hour.map((x, i) => ({ minutes: i === 2 ? minutes : 60 })) });
    assert.deepEqual(p.first.map(x => x.sets > 0), [true, false, true]);
  }
});

test("a gym day without time has no sets, and sessions before the first day are left out", () => {
  assert.equal(gym("gym-muscle", { availability: hour.map((x, i) => ({ minutes: i === 2 ? 0 : 60 })) }).first[1].sets, 0);
  assert.deepEqual(gym("gym-muscle", { from: "2027-01-06" }).first.map(x => x.date), ["2027-01-06", "2027-01-09"]);
});

test("the first gym week follows that week's own days and time, the later ones the usual week", () => {
  const first = { days: on(1, 4), availability: hour.map(() => ({ minutes: 30 })) }, p = gym("gym-muscle", { first });
  assert.deepEqual(p.first.map(x => [x.date, x.minutes]), [["2027-01-05", 30], ["2027-01-08", 30]]);
  assert.equal(p.weeks[0], total(p.first));
  assert.deepEqual(p.weeks.slice(1), gym("gym-muscle").weeks.slice(1));
});

test("shift work: the weeks with less time have fewer sets", () => {
  const p = gym("gym-muscle", { alternate: monday, availabilityB: hour.map(() => ({ minutes: 30 })) });
  assert.ok(p.weeks[1] < p.weeks[0]);
});

test("a strength plan's first session is its strength test", () => {
  assert.match(gym("gym-strength").first[0].label, /test/i);
  assert.doesNotMatch(gym("gym-strength").first[1].label, /test/i);
});

test("every gym plan has sets in every week", () => {
  for (const id of ["gym-muscle", "gym-strength", "gym-home", "gym-cycling", "gym-running", "gym-swimming"]) assert.ok(gym(id, { days: on(0, 1, 2, 3, 4, 5, 6), perWeek: 7 }).weeks.every(n => n > 0), id);
});

test("the first week of a plan not started yet: its own sessions, from its first day, nothing saved", async () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const from = source.indexOf("async function planFirstWeek("), to = source.indexOf("// The week of `monday` once the start has saved");
  const seen = {};
  const context = vm.createContext({
    getTemplate, planSports, planName: x => x,
    shiftDate: (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); },
    weekOnceStarted: async (env, prefs, usual, week) => ({ ...prefs, days: usual.days, week }),
    computeWeekTargets: async (env, ctx, start, prefs, options) => {
      Object.assign(seen, { start, prefs, options });
      const item = (date, sport, role, more = {}) => ({ date, sport, slot: 0, role, minutes: 59.6, label: role, plan: { workoutId: "x" }, ...more });
      return { items: [item("2027-01-12", "ride", "easy"), item("2027-01-14", "ride", "quality", { plan: { workoutId: "x", kind: "quality" } }), item("2027-01-14", "gym", "gym"), item("2027-01-16", "ride", "easy", { slot: 1 }), item("2027-01-17", "ride", "rest", { minutes: 0 })] };
    }
  });
  vm.runInContext(source.slice(from, to), context);
  const plan = { templateId: "ride-ftp", sport: "ride", startDate: monday, firstDay: "2027-01-13" };
  const { first } = await context.planFirstWeek({}, {}, plan, { usual: { days: [] }, prefs: { days: [], location: "Praha" }, firstWeek: 2 });
  assert.deepEqual(JSON.parse(JSON.stringify(first)), [{ date: "2027-01-14", sport: "ride", label: "quality", minutes: 60, key: true }]);
  assert.equal(seen.start, "2027-01-11");
  assert.equal(seen.options.preview, plan);
  assert.equal(seen.options.calendar, true);
  assert.equal(seen.prefs.location, "Praha");
});

test("steps goal: whole, within limits, and none for the usual 10,000", () => {
  assert.equal(normalizeProfile({ stepsGoal: 8000 }).stepsGoal, 8000);
  assert.equal("stepsGoal" in normalizeProfile({ stepsGoal: 12 }), false);
  assert.equal("stepsGoal" in normalizeProfile({}), false);
});
