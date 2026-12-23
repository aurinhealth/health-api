// The long ride grows step by step and a race too far for the preparation is said so
// (Petr 2026-12-23, point 1 of the simulated athletes).
import test from "node:test";
import assert from "node:assert/strict";
import { capRideLength, rideLimit, weeklyRideCap } from "../src/week-planner.js";
import { planChoice, planTrend, planUndo, planWeek, proposalView, raceProposal } from "../src/training-plans.js";
import { buildCyclingCoachV2 } from "../src/cycling-coach-v2.js";

const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const ride = (date, minutes, type = "Ride") => ({ date, daily: { training: { completed: [{ type, durationHours: minutes / 60 }] } } });
const monday = "2026-11-02";

test("a ride grows by 30 % or 30 min, a beginner's by 10 % with an hour always allowed", () => {
  assert.equal(rideLimit(60), 90);
  assert.equal(rideLimit(90), 120);
  assert.equal(rideLimit(200), 260);
  assert.equal(rideLimit(40, true), 60);
  assert.equal(rideLimit(100, true), 110);
});

test("the week's ride limit counts the longest ride of the last 30 days", () => {
  const history = [ride(shift(monday, -40), 240), ride(shift(monday, -20), 90), ride(shift(monday, -6), 60), ride(shift(monday, -5), 150, "Run")];
  assert.deepEqual(weeklyRideCap(history, monday, { ctl: 40 }), { longest: 90, single: 120, novice: false });
  assert.deepEqual(weeklyRideCap(history, monday, { ctl: 8 }), { longest: 90, single: 100, novice: true });
  assert.equal(weeklyRideCap(history.slice(0, 1), monday, { ctl: 40 }).single, 120, "a month off: half of the longest ride before");
  assert.equal(weeklyRideCap([], monday, { ctl: 40 }), null, "nothing known of an athlete who is no beginner");
  assert.equal(weeklyRideCap([], monday, { ctl: 5 }).single, 60);
});

test("a ride over the limit is shortened with its load; a race, a run and a short ride stay", () => {
  const items = [{ sport: "ride", role: "long", minutes: 300, tss: 200 }, { sport: "ride", role: "race", minutes: 300, tss: 200 }, { sport: "run", role: "long", minutes: 150, tss: 100 }, { sport: "ride", role: "endurance", minutes: 60, tss: 40 }];
  const out = capRideLength({ items }, { longest: 90, single: 120 }).items;
  assert.deepEqual([out[0].minutes, out[0].tss, out[0].cappedFrom], [120, 80, 300]);
  assert.deepEqual(out.slice(1), items.slice(1));
});

test("the day gives a long ride the same limit as the week, an asked length wins", () => {
  const date = "2026-11-07", days = [shift(date, -12), shift(date, -9), shift(date, -6), shift(date, -3)].map(d => ride(d, 90));
  const wellness = Array.from({ length: 14 }, (_, i) => ({ id: shift(date, -i), ctl: 45, atl: 45, hrv: 60, restingHR: 50, sleepSecs: 28800 }));
  const coach = extra => buildCyclingCoachV2({ date, week: { days }, fitness: { wellness }, manualReadiness: 80, availabilityMinutes: 300, returns: { rides: days.map(d => ({ day: d.date, minutes: 90 })) }, ...extra });
  const single = weeklyRideCap(days, "2026-11-02", { ctl: 45 }).single;
  assert.equal(coach({}).constraints.availableMinutes, single);
});

const plan = { templateId: "ride-granfondo", sport: "ride", startDate: monday, raceDate: shift(monday, 82), raceKm: 160 };
const data = { longest: 60, freeMinutes: 300, ftp: 180, weight: 80, novice: true };

test("a race too far for the weeks left offers a shorter one, once a month", () => {
  assert.ok(planWeek(plan, monday), "the plan covers this week");
  const offer = raceProposal(plan, monday, data);
  assert.equal(offer.to, 100);
  assert.ok(offer.longest < offer.minutes * .55);
  assert.equal(raceProposal(plan, monday, { ...data, longest: 240, novice: false }), null, "enough long rides already");
  assert.equal(raceProposal(plan, monday, { ...data, longest: null }), null, "nothing known, nothing said");
  const asked = planTrend(plan, monday, data);
  assert.equal(asked.proposal.type, "race");
  const kept = planChoice(asked, asked.proposal, "keep", { today: monday });
  assert.equal(kept.raceKm, 160);
  assert.equal(raceProposal(kept, shift(monday, 7), data), null);
  assert.ok(raceProposal(kept, shift(monday, 28), data));
});

test("Apply takes the shorter race on the same day, Undo gives the old one back", () => {
  const asked = planTrend(plan, monday, data), view = proposalView(asked.proposal, asked, monday);
  assert.match(view.text, /100 km.*160 km/);
  const taken = planChoice(asked, asked.proposal, "ok", { today: monday });
  assert.deepEqual([taken.raceKm, taken.raceDate], [100, plan.raceDate]);
  assert.equal(raceProposal(taken, shift(monday, 28), data), null, "not asked about the race it proposed");
  assert.equal(planUndo(taken).raceKm, 160);
});

test("with nothing shorter it only says so, once", () => {
  const short = { ...plan, raceKm: 100 }, told = planTrend(short, monday, { ...data, longest: 40 });
  assert.equal(told.proposal?.to ?? null, null);
  const closed = planChoice(told, told.proposal, "ok", { today: monday });
  assert.equal(closed.undo, undefined, "nothing changed, nothing to undo");
  assert.equal(raceProposal(closed, shift(monday, 28), data), null);
});
