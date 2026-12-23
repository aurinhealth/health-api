// The long ride grows step by step and a race too far for the preparation is said so
// (Petr 2026-12-23, point 1 of the simulated athletes).
import test from "node:test";
import assert from "node:assert/strict";
import { capRideLength, rideLimit, weeklyRideCap } from "../src/week-planner.js";
import { planChoice, planTrend, planUndo, planWeek, proposalView, raceProposal } from "../src/training-plans.js";
import { runRaceSeconds } from "../src/race-estimate.js";
import { sportReturns } from "../src/coach-pick.js";
import { longestFree, ownLength } from "../src/training-availability.js";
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

const date = "2026-11-07";
const day = (days, extra = {}) => buildCyclingCoachV2({ date, today: date, week: { days: days.filter(d => d.date >= shift(date, -8)) }, fitness: { wellness: Array.from({ length: 14 }, (_, i) => ({ id: shift(date, -i), ctl: extra.ctl === undefined ? 55 : extra.ctl, atl: extra.ctl === undefined ? 45 : extra.ctl, hrv: 60, restingHR: 50, sleepSecs: 28800 })) }, manualReadiness: 80, availabilityMinutes: 300, returns: { rides: days.map(d => ({ day: d.date, minutes: d.daily.training.completed[0].durationHours * 60 })) }, ...extra }).constraints.availableMinutes;

test("the day gives a long ride the same limit as the week", () => {
  const steady = [-12, -9, -6].map(n => ride(shift(date, n), 90));
  assert.equal(day(steady), weeklyRideCap(steady, monday, { ctl: 55 }).single);
  // A long ride 28 days before Monday is over 30 days before Saturday: the week counts it, so the day does too.
  const old = [ride(shift(monday, -28), 180), ...[-14, -10, -7].map(n => ride(shift(monday, n), 60))];
  assert.equal(weeklyRideCap(old, monday, { ctl: 55 }).single, 230);
  assert.equal(day(old), 230);
  const off = [ride(shift(monday, -50), 240)];
  assert.equal(weeklyRideCap(off, monday, { ctl: 55 }).single, 120);
});

test("without fitness data both count the rides of 28 days, not the gym", () => {
  const five = [-25, -20, -15, -10, -5].map(n => ride(shift(monday, n), 90));
  assert.equal(weeklyRideCap(five, monday).single, 120);
  assert.equal(day(five, { ctl: null }), 120);
  const gym = [...[-20, -15, -10, -5].map(n => ride(shift(monday, n), 60, "WeightTraining")), ride(shift(monday, -3), 90)];
  assert.equal(weeklyRideCap(gym, monday).single, 100);
});

test("a length the athlete set in the week plan stands, a beginner's limit holds", () => {
  const steady = [-12, -9, -6].map(n => ride(shift(date, n), 90));
  assert.equal(day(steady, { availabilityMinutes: 240, ownLength: true }), 240);
  assert.equal(day(steady, { availabilityMinutes: 240 }), 120);
  assert.equal(day(steady, { availabilityMinutes: 240, ownLength: true, ctl: 8 }), 100);
  const prefs = { sessions: { "5|ride|0": { minutes: 240 }, "4|ride|0": { environment: "indoor" } } };
  assert.equal(ownLength(prefs, date, "ride"), true);
  assert.equal(ownLength(prefs, shift(date, -1), "ride"), false);
  assert.equal(ownLength(prefs, date, "run"), false);
});

test("a week still ahead grows on from today, it does not shrink for want of rides", () => {
  const rides = [-12, -8, -4].map(n => ride(shift(monday, n), 90)), at = k => weeklyRideCap(rides, shift(monday, 7 * k), { ctl: 45, today: shift(monday, 2) }).single;
  assert.deepEqual([0, 1, 2, 3].map(at), [120, 155, 200, 260]);
  assert.ok(at(6) > 260);
});

test("a day without a limit means no limit on the long ride", () => {
  assert.equal(longestFree({ availability: [{ minutes: 60 }, { minutes: null }] }), null);
  assert.equal(longestFree({ availability: [{ minutes: 60 }, { minutes: 180 }] }), 180);
  assert.equal(longestFree({}), null);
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

test("a marathon out of reach becomes the half marathon's own plan, and Undo brings the marathon back", () => {
  const start = "2026-11-02", race = shift(start, 14 * 7 + 6), marathon = { templateId: "run-marathon", sport: "run", startDate: start, raceDate: race, raceKm: 42.2, start: { ftp: 200, ctl: 40, estimate: 15303, sessions: 60, minutes: 4000 }, estimates: { [start]: 15303 } };
  const unfit = { longest: 40, freeMinutes: 120, thresholdPace: 330 };
  assert.equal(raceProposal(marathon, start, unfit), null, "the half's 12 weeks do not start yet");
  const from = shift(start, 21), asked = planTrend(marathon, from, unfit);
  assert.equal(asked.proposal.to, 21.1);
  const half = planChoice(asked, asked.proposal, "ok", { today: from });
  assert.deepEqual([half.templateId, half.raceKm, half.raceDate, planWeek(half, from).week], ["run-half", 21.1, race, 1]);
  assert.ok(planWeek(half, race).spec.race, "race day stays in the race week");
  assert.deepEqual(half.start, { ftp: 200, ctl: 40, estimate: runRaceSeconds(21.1, 330) }, "the half compares with its own estimate");
  assert.equal(half.estimates, null);
  assert.equal(planUndo(half).start.estimate, 15303);
  const back = planUndo(half);
  assert.deepEqual([back.templateId, back.startDate, back.raceKm], ["run-marathon", start, 42.2]);
});

test("the day reads rides as the week does: moving time, also without an end, one record of a session", async () => {
  const row = (d, payload, end = null) => ({ start_time: d + "T09:00:00", end_time: end, source_family: "intervals", payload_json: JSON.stringify({ type: "Ride", start_date_local: d + "T09:00:00", ...payload }) });
  const rows = [row("2026-10-20", { moving_time: 5400 }), row("2026-10-25", { moving_time: 9000, elapsed_time: 14400 }, "2026-10-25T13:00:00"), row("2026-10-25", { moving_time: 8900 })];
  const db = { prepare: () => ({ bind: () => ({ all: async () => ({ results: rows }), first: async () => null }) }) };
  assert.deepEqual((await sportReturns(db, 1, "2026-11-07")).rides, [{ day: "2026-10-20", minutes: 90 }, { day: "2026-10-25", minutes: 150 }]);
});
