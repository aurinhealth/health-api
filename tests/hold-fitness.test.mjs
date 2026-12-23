// A week that keeps the fitness (point 3 of the simulated athletes, approved by Petr 2026-12-23).
import test from "node:test";
import assert from "node:assert/strict";
import { recoveryWeek, weekLoadsBefore } from "../src/week-planner.js";
import { holdWeek, recentlyIll, weekProposal, withHeld } from "../src/adaptive-week.js";
import { holdProposal, planChoice, planTrend, planUndo, proposalView } from "../src/training-plans.js";

const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const monday = "2026-11-09";

test("a lighter week comes after three weeks 10 % above maintenance, or after five without a lighter one", () => {
  const rule = weekLoads => recoveryWeek({ base: 200, weekLoads }).reason;
  assert.equal(rule([225, 220, 221]), "three_weeks");
  assert.equal(rule([210, 205, 200]), null, "weeks that only hold the fitness");
  assert.equal(rule([210, 205, 200, 190, 200]), "five_weeks");
  assert.equal(rule([210, 205, 140, 190, 200]), null, "one of them was lighter");
  const wellness = Array.from({ length: 41 }, (_, i) => ({ id: shift(monday, i - 41), ctlLoad: 30 }));
  assert.deepEqual(weekLoadsBefore(wellness, monday), [210, 210, 210, 210, 210]);
});

test("the lighter week after five does not come again the next week, and a plan with its own needs none", () => {
  const rule = (weekLoads, more) => recoveryWeek({ base: 200, weekLoads, ...more }).reason;
  // The lighter week kept most sessions at their shortest: 180 of 200, a fifth under the week before it.
  assert.equal(rule([180, 215, 210, 205, 200]), null);
  assert.equal(rule([210, 205, 180, 215, 200]), null);
  assert.equal(rule([200, 238, 200, 200, 200]), "five_weeks", "a usual week after a bigger one is no lighter week");
  assert.equal(rule([205, 210, 205, 210, 180]), "five_weeks", "four full weeks after it and one more");
  assert.equal(rule([210, 205, 200, 190, 200], { plan: true }), null);
  assert.equal(rule([225, 220, 221], { plan: true }), "three_weeks", "three heavy weeks still call one");
  assert.equal(rule([260, 200, 200, 200, 200], { plan: true }), "heavy_last_week");
});

const free = Array.from({ length: 7 }, () => ({ minutes: 120 })), prefs = { days: [], availability: free };
const item = (d, role, minutes, more = {}) => ({ date: shift(monday, d), sport: "ride", slot: 0, role, minutes, tss: Math.round(minutes * .75), environment: "indoor", ...more });
const targets = (items, more = {}) => ({ status: "ok", base: 260, committed: 0, recovery: false, items, rideCap: { single: 150 }, ...more });

test("the easy and the long rides get longer, the key session stays", () => {
  const week = [item(1, "quality", 60), item(3, "endurance", 45), item(5, "long", 75)], hold = holdWeek(targets(week), prefs);
  assert.deepEqual(hold.targets.items.map(x => x.minutes), [60, 90, 90], "indoors at most 90 min");
  assert.ok(hold.to > hold.from);
  assert.equal(week[1].minutes, 45, "the week given stays as it was");
  assert.equal(holdWeek(targets(week, { recovery: true }), prefs), null);
  assert.equal(holdWeek(targets(week, { base: 120 }), prefs), null, "it holds already");
  assert.equal(holdWeek(targets(week.map(x => ({ ...x, chosenMinutes: true }))), prefs), null, "lengths chosen by hand stay");
  assert.equal(holdWeek(targets(week), { ...prefs, availability: free.map(() => ({ minutes: 50 })) }), null, "no time");
});

test("running grows by a tenth at most", () => {
  const runs = [item(1, "endurance", 40, { sport: "run", environment: "outdoor" }), item(4, "long", 60, { sport: "run", environment: "outdoor" })];
  const hold = holdWeek(targets(runs, { runCap: { cap: null, base: 110, single: 90, committed: 0 } }), prefs);
  assert.ok(hold.targets.items.reduce((n, x) => n + x.minutes, 0) <= 121);
});

const plan = { templateId: "ride-ftp", sport: "ride", startDate: shift(monday, -7) }, offer = { from: 180, to: 255, goal: 260, minutes: 60, sessions: { [monday + "|ride|0"]: 90 } };

test("the plan offers it on Monday: Apply holds for this week, Keep asks no sooner than in three weeks", () => {
  const next = planTrend(plan, monday, { hold: offer }), view = proposalView(next.proposal, plan, monday);
  assert.equal(next.proposal.type, "hold");
  assert.equal(view.headline, "Udržet kondici?");
  assert.match(view.text, /69 %.*60 min/);
  const applied = planChoice(next, next.proposal, "ok", { today: monday });
  assert.deepEqual(applied.holds, { [monday]: offer.sessions });
  assert.equal(planUndo(applied).holds ?? null, null);
  const kept = planChoice(next, next.proposal, "keep", { today: monday });
  assert.equal(kept.holds, undefined);
  assert.equal(holdProposal(kept, shift(monday, 14), offer), null);
  assert.equal(holdProposal({ ...plan, startDate: shift(monday, -21) }, monday, offer), null, "the plan's recovery week stays light");
  assert.equal(holdProposal(plan, monday, null), null);
});

test("without a plan the week proposal is the offer, and only when rested", () => {
  const history = Array.from({ length: 40 }, (_, i) => shift(monday, i - 40)).filter((_, i) => i % 2).map(date => ({ date, daily: { training: { completed: [{ type: "Ride", durationHours: 1.2, date }] } } }));
  const make = tsb => weekProposal({ prefs: { days: [[], ["ride"], [], ["ride"], [], ["ride"], []], availability: free, weeklyActivities: 3 }, start: monday, today: monday, week: { days: history.slice(-4) }, history,
    weather: {}, fitness: { wellness: Array.from({ length: 42 }, (_, i) => ({ id: shift(monday, i - 41), ctl: 45, atl: 45 - tsb, tsb, ctlLoad: 30 })) } });
  const rested = make(5), tired = make(-10), sum = p => p.items.reduce((n, x) => n + x.minutes, 0);
  assert.ok(sum(rested) > sum(tired), sum(rested) + " > " + sum(tired));
  assert.ok(rested.warnings.some(w => /kondici udržíš/.test(w.text)));
  assert.ok(!tired.warnings.some(w => /kondici udržíš/.test(w.text)));
});

test("a paused state is named in words", () => {
  const text = status => weekProposal({ prefs: { days: [["ride"], [], [], [], [], [], []], availability: free }, start: monday, today: monday, state: { status } }).warnings.at(-1).text;
  for (const s of ["sick", "injured", "on_break"]) assert.doesNotMatch(text(s), new RegExp(s));
  assert.match(text("sick"), /nemoc/);
});

test("the lengths taken on Monday last the whole week; the athlete's own changes and the key session stay", () => {
  const week = [item(1, "quality", 60), item(3, "endurance", 45), item(5, "long", 75)], { sessions } = holdWeek(targets(week), prefs), at = (list, d) => list.items.find(x => x.date === shift(monday, d)).minutes;
  // Friday: the rest of the week worked out again, with most of the load done.
  const friday = withHeld(targets([item(5, "long", 70)], { committed: 200 }), sessions, prefs);
  assert.equal(at(friday, 5), 90);
  assert.equal(at(withHeld(targets(week), sessions, prefs, { [shift(monday, 3)]: { minutes: 45 } }), 3), 45);
  assert.equal(at(withHeld(targets([item(3, "quality", 60)]), sessions, prefs), 3), 60, "a key session moved onto that day");
  assert.equal(at(withHeld(targets(week), sessions, { ...prefs, availability: free.map(() => ({ minutes: 80 })) }), 3), 80, "less time now");
});

test("no offer over a proposal still waiting, nor right after an illness; planned sessions take their time", () => {
  assert.equal(holdProposal({ ...plan, proposal: { type: "return" } }, monday, offer), null);
  assert.equal(recentlyIll({ recoveredAt: shift(monday, -1) }, monday), true);
  assert.equal(recentlyIll({ recoveredAt: shift(monday, -20) }, monday), false);
  const swim = [{ date: shift(monday, 3), daily: { training: { planned: [{ type: "Swim", durationHours: .75 }], completed: [] } } }];
  const hold = holdWeek(targets([item(1, "quality", 60), item(3, "endurance", 45), item(5, "long", 75)]), prefs, swim);
  assert.ok(hold.targets.items[1].minutes <= 75);
});

test("the taken lengths follow a moved session, the trainer's limit and the running cap", () => {
  const sessions = { [shift(monday, 3) + "|ride|0"]: 110, [shift(monday, 5) + "|ride|0"]: 150 }, out = { environment: "outdoor" };
  const swapped = [item(5, "endurance", 60, { ...out, plan: { kind: "easy", movedFrom: shift(monday, 3) } }), item(3, "long", 90, { ...out, plan: { kind: "long", movedFrom: shift(monday, 5) } })];
  const wide = { ...prefs, availability: free.map(() => ({ minutes: 240 })) };
  assert.deepEqual(withHeld(targets(swapped), sessions, wide).items.map(x => x.minutes), [110, 150]);
  assert.deepEqual(withHeld(targets([item(3, "endurance", 40), item(5, "long", 65)]), sessions, wide).items.map(x => x.minutes), [90, 90], "rain moved them inside");
  const run = item(4, "long", 30, { sport: "run", ...out });
  assert.equal(withHeld(targets([run], { runCap: { cap: 180, committed: 130 } }), { [shift(monday, 4) + "|run|0"]: 110 }, wide).items[0].minutes, 50);
});
