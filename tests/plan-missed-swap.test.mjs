// Prověrka tréninků 2026-12-18, body 3 a 4: the plan is laid out over the
// whole week, so a key session missed on a past day is offered, and a session
// swapped from a past day stays swapped the next morning.
import test from "node:test";
import assert from "node:assert/strict";
import { planWeek, planQuality, planLoad, applyPlan, missedSession, planWholeWeek } from "../src/training-plans.js";
import { planWeekRoles, weekTargets } from "../src/week-planner.js";

const monday = "2026-10-12";
const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const days = [["run"], ["run"], [], ["run"], [], ["run"], ["run"]];
const plan = { templateId: "run-10k", startDate: monday, raceDate: "2026-12-20", raceKm: 10 };
const start = shift(monday, 7), pw = planWeek(plan, start);
// The week as the app builds it on a given morning: only today and later get chips.
const make = today => asOf => weekTargets({ roles: planWeekRoles(days, { quality: planQuality(pw), prefer: "run" }), ctl: 50, days: [], today: asOf, weekStart: start, plan: planLoad(pw) });
const on = (p, today) => planWholeWeek(make(today), t => applyPlan(t, p, start, { thresholdPace: 280 }), start, today);

test("a key session missed on a past day is offered, for a day after today", () => {
  const firstKey = on(plan, start).targets.items.find(x => x.sport === "run" && x.role === "quality");
  const today = shift(firstKey.date, 1), week = on(plan, today);
  assert.ok(week.targets.items.every(x => x.date >= today), "no chip on a past day");
  const missed = missedSession({ ...week.targets, past: week.past }, plan, start, today, []);
  assert.equal(missed?.date, firstKey.date);
  if (missed.suggest) assert.ok(missed.suggest > today, "never today: the morning decides that");
});

test("a session swapped from a past day stays swapped the next morning", () => {
  const items = on(plan, start).targets.items.filter(x => x.sport === "run" && (x.slot || 0) === 0);
  const key = items.find(x => x.role === "quality"), easy = items.find(x => x.date > key.date && x.role !== "quality" && x.plan?.kind === "easy");
  const swapped = { ...plan, edits: { [key.date]: { to: easy.date, auto: "yellow" } } };
  // The morning of the swap and the next morning: the key session is on the easy day.
  for (const today of [key.date, shift(key.date, 1)]) {
    const moved = on(swapped, today).targets.items.find(x => x.sport === "run" && x.date === easy.date);
    assert.equal(moved?.plan?.movedFrom, key.date, today);
    assert.equal(moved.plan.kind, key.plan.kind, today);
  }
});

test("a missed key session still in the calendar on its past day is offered all the same", async () => {
  const firstKey = on(plan, start).targets.items.find(x => x.sport === "run" && x.role === "quality");
  const today = shift(firstKey.date, 1);
  // The calendar still has the run on that day (not done): the week as entrypoint builds it.
  const cal = Array.from({ length: 7 }, (_, i) => ({ date: shift(start, i), done: 0, planned: 0, sports: shift(start, i) === firstKey.date ? ["run"] : [] }));
  const roles = planWeekRoles(days, { quality: planQuality(pw), prefer: "run" });
  const make2 = asOf => weekTargets({ roles, ctl: 50, days: asOf < today ? cal.map(d => d.date < today ? { ...d, sports: [] } : d) : cal, today: asOf, weekStart: start, plan: planLoad(pw) });
  const week = planWholeWeek(make2, t => applyPlan(t, plan, start, { thresholdPace: 280 }), start, today);
  assert.equal(missedSession({ ...week.targets, past: week.past }, plan, start, today, [])?.date, firstKey.date);
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /const of=asOf<today\?days\.map\(d=>d\.date<today\?\{\.\.\.d,sports:\[\]\}:d\):days;/);
});

test("a session the plan puts on a past day is past, never a chip", () => {
  const today = shift(start, 3);
  const week = planWholeWeek(() => ({ status: "ok", items: [{ date: shift(start, 4), sport: "run" }] }), t => ({ ...t, items: [...t.items, { date: shift(start, 1), sport: "run", plan: { movedFrom: shift(start, 0) } }] }), start, today);
  assert.deepEqual(week.targets.items.map(x => x.date), [shift(start, 4)]);
  assert.deepEqual(week.past.map(x => x.date), [shift(start, 1)]);
});

test("a session moved from a past day onto a day ahead is a chip, not past", () => {
  const today = shift(start, 3);
  const week = planWholeWeek(() => ({ status: "ok", items: [] }), t => ({ ...t, items: [...t.items, { date: shift(start, 4), sport: "run", past: true, plan: { movedFrom: shift(start, 1) } }] }), start, today);
  assert.deepEqual(week.targets.items.map(x => x.date), [shift(start, 4)]);
  assert.deepEqual(week.past, []);
});
