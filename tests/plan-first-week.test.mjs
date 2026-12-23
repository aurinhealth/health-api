// The plan before its start (GET /app/api/plans/preview): a gym plan's sets a
// week and the sessions of the first week, and the profile's steps goal.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { getTemplate, planPreview, planSports } from "../src/training-plans.js";
import { exerciseCountFor } from "../src/strength-generator.js";
import { normalizeProfile } from "../src/energy-profile.js";

const monday = "2027-01-04", hour = Array.from({ length: 7 }, () => ({ minutes: 60 }));
const gym = (id, options = {}) => planPreview(getTemplate(id), { days: [0, 2, 5], startDate: monday, availability: hour, exercisesIn: exerciseCountFor, ...options });

test("a gym plan says its sets a week and the first week's sessions", () => {
  const p = gym("gym-muscle", { perWeek: 3 }), week = getTemplate("gym-muscle").weeks[0].gym;
  assert.deepEqual(p.first.map(x => [x.date, x.minutes]), [["2027-01-04", 60], ["2027-01-06", 60], ["2027-01-09", 60]]);
  // Three full-body hours: the phase's sets of six exercises each.
  assert.equal(p.weeks[0].sets, 3 * week.sets * 6);
  assert.equal(p.first.reduce((sum, x) => sum + x.sets, 0), p.weeks[0].sets);
  // Less time, fewer exercises.
  assert.ok(gym("gym-muscle", { perWeek: 3, availability: hour.map(() => ({ minutes: 30 })) }).weeks[0].sets < p.weeks[0].sets);
});

test("a gym day without time has no sets, and sessions before the first day are left out", () => {
  const none = gym("gym-muscle", { perWeek: 3, availability: hour.map((x, i) => ({ minutes: i === 2 ? 0 : 60 })) });
  assert.equal(none.first[1].sets, 0);
  assert.deepEqual(gym("gym-muscle", { perWeek: 3, firstDay: "2027-01-06" }).first.map(x => x.date), ["2027-01-06", "2027-01-09"]);
});

test("every gym plan has sets in every week", () => {
  for (const id of ["gym-muscle", "gym-strength", "gym-home", "gym-cycling", "gym-running", "gym-swimming"]) {
    const p = gym(id, { days: [0, 1, 2, 3, 4, 5, 6] });
    assert.ok(p.weeks.every(w => w.sets > 0), id);
  }
});

test("without exercisesIn (the coach's plan card) the preview stays as it was", () => {
  const p = planPreview(getTemplate("gym-muscle"), { days: [0, 2, 5], startDate: monday });
  assert.ok(!("first" in p) && p.weeks.every(w => !("sets" in w)));
});

test("the first week of a plan not started yet: its own sessions, from its first day, nothing saved", async () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const from = source.indexOf("async function planFirstWeek("), to = source.indexOf("// Fitness now (CTL), for the plan's estimate");
  const seen = {};
  const context = vm.createContext({
    getTemplate, planSports, planName: x => x,
    shiftDate: (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); },
    planOnDays: (prefs, template, plan, days) => ({ days: Array.from({ length: 7 }, (_, i) => days.includes(i) ? ["ride"] : []) }),
    computeWeekTargets: async (env, ctx, start, prefs, options) => {
      Object.assign(seen, { start, prefs, options });
      const item = (date, sport, role, more = {}) => ({ date, sport, slot: 0, role, minutes: 59.6, label: role, plan: { workoutId: "x" }, ...more });
      return { items: [item("2027-01-12", "ride", "easy"), item("2027-01-14", "ride", "quality", { plan: { workoutId: "x", kind: "quality" } }), item("2027-01-14", "gym", "gym"), item("2027-01-16", "ride", "easy", { slot: 1 }), item("2027-01-17", "ride", "rest", { minutes: 0 })] };
    }
  });
  vm.runInContext(source.slice(from, to), context);
  const plan = { templateId: "ride-ftp", sport: "ride", startDate: monday, firstDay: "2027-01-13" };
  const first = await context.planFirstWeek({}, {}, plan, { days: [1, 3], prefs: { days: [], location: "Praha" }, firstWeek: 2 });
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
