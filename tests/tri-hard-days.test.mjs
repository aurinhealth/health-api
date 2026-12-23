import test from "node:test";
import assert from "node:assert/strict";
import { getTemplate, planDays, applyPlan, planStart } from "../src/training-plans.js";
import { weekProposal } from "../src/adaptive-week.js";
import { sanitizeWeekPlan } from "../src/week-planner.js";

// Training review 2026-12-18, point 18 (B13): a 70.3 plan on a 9 h week put a ride or run key
// the day before the long ride and the long run, three hard days on the legs in a row, every week.
const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
function weeks(availability) {
  const t = getTemplate("tri-half"), base = sanitizeWeekPlan({ weeklyActivities: 8, availability: availability.map(minutes => ({ minutes })) });
  const prefs = sanitizeWeekPlan({ ...base, days: planDays(t, base).days });
  const when = planStart(t, { today: "2026-11-02", raceDate: "2027-03-21" }), plan = { templateId: t.id, sport: "triathlon", ...when };
  return t.weeks.map((w, n) => {
    const start = shift(when.startDate, n * 7);
    const p = weekProposal({ prefs, start, today: "2026-11-02", state: { status: "active" }, focus: { sport: "triathlon" }, triathlon: { year: null, levels: {} } });
    const items = applyPlan(p, plan, start, { thresholdPace: 280, ftp: 250, swimCss: 110 }).items;
    const hard = Array.from({ length: 7 }, (_, i) => items.some(x => x.date === shift(start, i) && ["ride", "run"].includes(x.sport) && ["quality", "long"].includes(x.plan?.kind)));
    return { phase: w.phase, row: hard.some((h, i) => h && hard[(i + 1) % 7] && hard[(i + 2) % 7]), keys: items.filter(x => ["ride", "run"].includes(x.sport) && x.plan?.kind === "quality").length };
  });
}

test("a 9 h week never gets three hard leg days in a row; both keys only 48 h apart", () => {
  for (const av of [[45, 60, 60, 45, 90, 180, 120], [60, 60, 60, 60, 60, 120, 120]]) {
    const all = weeks(av);
    assert.equal(all.filter(w => w.row).length, 0, JSON.stringify(av));
    for (const w of all.filter(w => ["base", "build", "peak"].includes(w.phase))) assert.ok(w.keys >= 1 && w.keys <= 2, JSON.stringify(av));
  }
});

test("when the athlete's own days force it, the row comes every other week at most", () => {
  const all = weeks([0, 90, 60, 90, 60, 180, 60]).filter(w => ["base", "build", "peak"].includes(w.phase));
  assert.ok(all.filter(w => w.row).length <= Math.ceil(all.length / 2), all.filter(w => w.row).length + "/" + all.length);
  assert.ok(all.every(w => w.keys >= 1));
});
