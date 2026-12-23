// The gym, a triathlon's two keys, beginners and a yellow morning (points 2, 4, 5 and 8 of the
// simulated athletes, approved by Petr 2026-12-23).
import test from "node:test";
import assert from "node:assert/strict";
import { hardLegSets, intervalStart, noviceIn, noviceSports, planWeekRoles } from "../src/week-planner.js";
import { applyPlan, easeNovice, noviceLine, planChanges, planChoice, planEase, proposalView } from "../src/training-plans.js";
import { buildCyclingCoachV2 } from "../src/cycling-coach-v2.js";
import { weekProposal } from "../src/adaptive-week.js";
import { keepBackLimits } from "../src/week-ai.js";

const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const monday = "2026-11-02", gymRoles = days => planWeekRoles(days).flatMap((d, i) => d.items.filter(x => x.sport === "gym").map(x => [i, x.role]));
const legs = (date, n, extra = {}) => Array.from({ length: n }, () => ({ date, exercise: "Leg Press", ...extra }));

test("heavy legs go after a key ride, not in the two days before one", () => {
  // Ride Tue (key), Thu (key), Sat (long); gym Mon, Wed, Fri, Sun.
  const days = [["gym"], ["ride"], ["gym"], ["ride"], ["gym"], ["ride"], ["gym"]], roles = planWeekRoles(days);
  const keys = roles.filter(d => d.items.some(x => x.sport === "ride" && ["quality", "long"].includes(x.role))).map(d => d.weekday);
  for (const [i, role] of gymRoles(days)) if (role === "gym_full") assert.ok(!keys.includes((i + 1) % 7), i + " is before a key day " + keys);
  assert.deepEqual(gymRoles(days).filter(([, r]) => r === "gym_full").map(([i]) => i), [2], "Wednesday, the easy day after Tuesday's key ride");
  assert.deepEqual(gymRoles([["gym"], [], ["gym"], [], ["gym"], [], []]).map(x => x[1]), ["gym_full", "gym_full", "gym_full"], "without rides and runs every gym day is full");
});

test("hard leg sets: the big exercises, not calves, not an easy set", () => {
  assert.equal(hardLegSets([...legs("2026-11-05", 4), ...legs("2026-11-05", 2, { rpe: 5 }), { exercise: "Standing Calf Raise" }, { exercise: "Bench Press" }, { exercise: "Romanian Deadlift", rpe: 8 }]), 5);
});

const date = "2026-11-05";
const coach = (gym, goal = { focus: "threshold", plan: true }, { sleep = 28800, hrv = 60, rides = [] } = {}) => buildCyclingCoachV2({ date, today: date, week: { days: [...[-4, -7, -9].map(n => ({ date: shift(date, n), daily: { training: { completed: [{ type: "Ride", name: "Easy", date: shift(date, n), durationHours: 1.2, tss: 50, intensity: .6 }] } } })), ...rides] }, fitness: { wellness: Array.from({ length: 20 }, (_, i) => ({ id: shift(date, -i), ctl: 50, atl: 48, hrv: i ? 60 : hrv, restingHR: 50, sleepSecs: i ? 28800 : sleep })) }, gym: { history: gym }, manualReadiness: 85, availabilityMinutes: 75, goal });

test("light leg work cancels no key session; heavy legs do it only without a plan", () => {
  assert.equal(coach(legs(shift(date, -1), 4)).recommendation.session.kind, "threshold");
  assert.equal(coach(legs(shift(date, -1), 8)).recommendation.session.kind, "threshold", "in a plan the athlete decides on the card");
  assert.equal(coach(legs(shift(date, -1), 8), { focus: "threshold" }).recommendation.session.kind, "endurance");
  assert.equal(coach(legs(shift(date, -1), 4), undefined, { sleep: 455 * 60 }).recommendation.session.kind, "threshold", "a slightly short night changes nothing about light legs");
});

const ftp = { templateId: "ride-ftp", sport: "ride", startDate: monday }, quality = { items: [{ date, sport: "ride", slot: 0, minutes: 60, label: "Threshold", plan: { kind: "quality", family: "thr" } }] };

test("six hard leg sets in two days offer a lighter key session on a green morning: Apply or Keep", () => {
  assert.equal(planEase(ftp, quality, date, "green", { legSets: 5 }), null);
  const ease = planEase(ftp, quality, date, "green", { legSets: 8 });
  assert.deepEqual([ease.option, ease.legs], ["easy", 8]);
  const view = proposalView(ease, ftp, date);
  assert.match(view.text, /8/);
  assert.deepEqual(planChoice({ ...ftp, ease }, ease, ease.option, { today: date }).edits[date], { easy: true, sport: "ride", legs: 8 });
  const free = { items: [...quality.items, { date: shift(date, 3), sport: "ride", slot: 0, minutes: 60, plan: { kind: "easy", family: "z2" } }] };
  assert.equal(planEase(ftp, free, date, "green", { legSets: 8 }).option, "easy", "a lighter version of the day, not another day");
  const swimFirst = { items: [{ ...quality.items[0], sport: "swim" }, quality.items[0]] };
  assert.equal(planEase({ templateId: "tri-olympic", sport: "triathlon", startDate: monday }, swimFirst, date, "green", { legSets: 8 })?.sport, "ride");
  assert.equal(planEase({ templateId: "tri-olympic", sport: "triathlon", startDate: monday }, swimFirst, date, "yellow", { legSets: 8 })?.sport, "ride");
  assert.equal(planChoice({ ...ftp, ease }, ease, "keep", { today: date }).edits, undefined);
  assert.equal(planEase({ ...ftp, sport: "swim", templateId: "swim-1500" }, { items: [{ ...quality.items[0], sport: "swim" }] }, date, "green", { legSets: 8 }), null, "legs say nothing about a swim");
});

test("a yellow morning offers a long session with tempo as long, without the tempo", () => {
  const plan = { templateId: "ride-granfondo", sport: "ride", startDate: monday }, items = [[1, "quality"], [3, "endurance"], [5, "long"]].map(([d, role]) => ({ date: shift(monday, d), sport: "ride", slot: 0, role, minutes: 120, tss: 80, intensity: .7 }));
  const options = { hasPower: true, ftp: 220 }, weeks = Array.from({ length: 12 }, (_, k) => k).map(k => ({ start: shift(monday, 7 * k), items: items.map(x => ({ ...x, date: shift(x.date, 7 * k) })) }));
  const found = weeks.map(w => ({ ...w, week: applyPlan({ items: w.items }, plan, w.start, options) })).find(w => ["z2-durability", "z2-progressive"].includes(w.week.items.find(x => x.plan?.kind === "long")?.plan.family));
  const long = found.week.items.find(x => x.plan.kind === "long"), ease = planEase(plan, found.week, long.date, "yellow", {});
  assert.deepEqual([ease.option, ease.minutes], ["steady", long.minutes]);
  assert.notEqual(planEase(plan, found.week, long.date, "red", {})?.option, "steady");
  const eased = applyPlan({ items: found.items }, planChoice({ ...plan, ease }, ease, "steady", { today: long.date }), found.start, options).items.find(x => x.date === long.date);
  assert.deepEqual([eased.minutes, eased.plan.kind, eased.plan.family], [long.minutes, "long", "z2"]);
});

test("intervals start after three weeks with at least two sessions of the sport", () => {
  const at = list => list.flatMap(k => [shift(monday, -7 * k), shift(monday, -7 * k + 3)]);
  assert.deepEqual(intervalStart(at([1, 2, 3]), monday), { ready: true, from: monday });
  assert.deepEqual(intervalStart(at([1, 2, 4]), monday).ready, true, "one weaker week among the last four");
  assert.deepEqual(intervalStart(at([1]), monday), { ready: false, from: shift(monday, 14) });
  assert.deepEqual(intervalStart([shift(monday, -1), shift(monday, -8), shift(monday, -15)], monday).ready, false, "one session a week does not count");
  // A week two weeks ahead, when the athlete keeps going.
  assert.equal(intervalStart(at([1]), shift(monday, 14), monday).ready, true);
  assert.equal(noviceIn("ride", { ctl: 40, days: [], monday }), null, "a fit rider is no beginner");
  assert.ok(noviceIn("run", { ctl: 40, beginner: true, days: [], monday }));
  assert.ok(noviceIn("swim", { ctl: 60, days: [], monday }));
});

const history = weeks => weeks.flatMap(k => [0, 3].map(d => ({ date: shift(monday, -7 * k + d), daily: { training: { completed: [{ type: "Ride", durationHours: .75, date: shift(monday, -7 * k + d) }] } } }))).sort((a, b) => a.date.localeCompare(b.date));
const week = weeks => weekProposal({ prefs: { days: [[], ["ride"], [], ["ride"], [], ["ride"], []], availability: Array.from({ length: 7 }, () => ({ minutes: 90 })), weeklyActivities: 3 }, start: monday, today: monday, fitness: { wellness: [{ id: monday, ctl: 10, atl: 9, tsb: 1 }] }, history: history(weeks), week: { days: history(weeks) }, state: { status: "active" }, focus: { sport: "cycling" } });
const novDay = weeks => buildCyclingCoachV2({ date: shift(monday, 1), today: monday, week: { days: history(weeks) }, fitness: { wellness: Array.from({ length: 20 }, (_, i) => ({ id: shift(monday, -i), ctl: 10, atl: 9, hrv: 60, restingHR: 50, sleepSecs: 28800 })) }, manualReadiness: 85, availabilityMinutes: 60, goal: { focus: "threshold", plan: true }, returns: { rides: [], sportDays: { ride: history(weeks).map(d => d.date) } } });

test("the week and the day hold a beginner's intervals by one rule, and the week says when they start", () => {
  const early = week([1]);
  assert.equal(early.items.filter(x => x.role === "quality").length, 0);
  assert.ok(early.warnings.some(w => w.text.includes("16. 11.") || w.text.includes("Nov 16")), JSON.stringify(early.warnings));
  assert.equal(novDay([1]).constraints.novice, true);
  assert.equal(novDay([1]).recommendation.session.kind, "endurance");
  const ready = week([1, 2, 3]);
  assert.equal(ready.items.filter(x => x.role === "quality").length, 1);
  assert.equal(novDay([1, 2, 3]).constraints.novice, false);
  assert.equal(novDay([1, 2, 3]).recommendation.session.kind, "threshold");
});

test("a plan's key session shows as an easy one with the reason; the pool's technique stays", () => {
  const novice = noviceSports(history([1]), monday, { ctl: 10 });
  const items = [{ ...quality.items[0], role: "quality", tss: 60 }, { date, sport: "swim", role: "quality", minutes: 40, plan: { kind: "quality", family: "swim-technique" } }];
  const [ride, swim] = easeNovice({ items }, { ...novice, swim: { from: monday } }).items;
  assert.deepEqual([ride.role, ride.plan.kind, ride.plan.family], ["endurance", "easy", "z2"]);
  assert.equal(swim.plan.kind, "quality");
  const change = planChanges([ride], [ride], ftp, monday)[0].plan.change;
  assert.equal(change.original.label, "Threshold");
  assert.equal(change.text, noviceLine({ ride: novice.ride }));
});

test("the AI's week keeps to it too", () => {
  const [ride, run] = keepBackLimits([{ date: monday, sport: "ride", role: "threshold", minutes: 60 }, { date: monday, sport: "run", role: "threshold", minutes: 40 }], { dates: [monday], caps: [null], first: [false], keys: Infinity, novice: ["ride"] });
  assert.deepEqual([ride.role, run.role], ["endurance", "threshold"]);
});

test("a triathlon's key ride and key run are 48 hours apart, or take turns", () => {
  const plan = { templateId: "tri-olympic", sport: "triathlon", startDate: monday };
  const keys = (days, k) => applyPlan({ items: days.map(([d, sport]) => ({ date: shift(monday, 7 * k + d), sport, slot: 0, role: "endurance", minutes: 60, tss: 40, intensity: .7 })) }, plan, shift(monday, 7 * k), {}).items.filter(x => x.plan?.kind === "quality" && x.sport !== "swim");
  const room = [[1, "ride"], [3, "run"], [5, "ride"], [6, "run"], [0, "swim"]], tight = [[1, "ride"], [2, "run"], [5, "ride"], [6, "run"]];
  for (const days of [room, tight]) for (const k of [0, 1, 2, 4]) {
    const list = keys(days, k), gap = list.length === 2 ? Math.abs(Date.parse(list[0].date) - Date.parse(list[1].date)) / 86400000 : 7;
    assert.ok(Math.min(gap, 7 - gap) >= 2 || list.length < 2, JSON.stringify(list.map(x => [x.date, x.sport])));
  }
  assert.deepEqual([...new Set([0, 1].flatMap(k => keys(tight, k).map(x => x.sport)))].sort(), ["ride", "run"], "by turns");
});

test("one side of a one-sided exercise is half a set", () => {
  const sides = Array.from({ length: 3 }, () => ["L", "P"]).flat().map(side => ({ exercise: "Bulgarian Split Squat", note: `[Strana ${side}]` }));
  assert.equal(hardLegSets(sides), 3);
});

test("a beginner's long session stays as long, only without the tempo", () => {
  const long = { date, sport: "ride", role: "long", minutes: 225, label: "Long", plan: { kind: "long", family: "z2" } }, novice = { ride: { from: shift(monday, 14) } };
  assert.deepEqual(easeNovice({ items: [long] }, novice).items[0], long);
  const eased = easeNovice({ items: [{ ...long, label: "Progressive ride", plan: { kind: "long", family: "z2-progressive" } }] }, novice).items[0];
  assert.notEqual(eased.label, "Progressive ride");
  assert.deepEqual([eased.minutes, eased.plan.kind, eased.plan.family], [225, "long", "z2"]);
});

test("missing fitness data make nobody a beginner", () => {
  const rows = [1, 2, 3, 4, 5].flatMap(k => [1, 3, 5].map(d => shift(monday, -7 * k + d))).sort().map(day => ({ date: day, daily: { training: { completed: [{ type: "Ride", durationHours: 1, date: day }] } } }));
  const make = wellness => weekProposal({ prefs: { days: [[], ["ride"], [], ["ride"], [], ["ride"], []], availability: Array.from({ length: 7 }, () => ({ minutes: 90 })), weeklyActivities: 3 }, start: monday, today: monday, fitness: { wellness }, history: rows, week: { days: rows } });
  assert.equal(make([]).warnings.filter(w => /Začínáš|starting out/.test(w.text)).length, 0);
});

test("a triathlete still without run intervals keeps the key ride every week", () => {
  const plan = { templateId: "tri-olympic", sport: "triathlon", startDate: monday }, tight = [[1, "ride"], [2, "run"], [5, "ride"], [6, "run"]];
  for (const k of [0, 1]) {
    const start = shift(monday, 7 * k), items = tight.map(([d, sport]) => ({ date: shift(start, d), sport, slot: 0, role: "endurance", minutes: 60, tss: 40, intensity: .7 }));
    const week = applyPlan({ items }, plan, start, { novice: { run: { from: shift(monday, 21) } } });
    assert.ok(week.items.some(x => x.sport === "ride" && x.plan?.kind === "quality"), "week " + (k + 1));
  }
});
