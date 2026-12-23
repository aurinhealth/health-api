// The week proposal follows the daily coach's rules for coming back after being
// ill and for a beginner (training review 2026-12-18, point 13).
import test from "node:test";
import assert from "node:assert/strict";
import { weekProposal } from "../src/adaptive-week.js";
import { weekTargets, planWeekRoles } from "../src/week-planner.js";

const prefs = { days: [["ride"], ["run"], [], ["ride"], ["run"], ["ride"], ["run"]], availability: Array.from({ length: 7 }, () => ({ minutes: 120 })), weeklyActivities: 6 };
const fit = (date, ctl) => ({ wellness: [{ id: date, ctl, atl: ctl - 3, tsb: 3 }] });
const ill3w = { status: "active", sickFrom: "2026-11-22", recoveredAt: "2026-12-13" };
const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const key = p => p.items.filter(x => ["quality", "long"].includes(x.role));

test("the easy week back after three weeks ill has no key session and capped lengths", () => {
  const p = weekProposal({ prefs, start: "2026-12-14", today: "2026-12-14", fitness: fit("2026-12-13", 50), state: ill3w, focus: { sport: "cycling" } });
  const easy = p.items.filter(x => x.date <= "2026-12-19");
  assert.ok(easy.length >= 4);
  assert.ok(easy.every(x => !["quality", "long"].includes(x.role)), JSON.stringify(easy.map(x => x.role)));
  assert.equal(p.items.find(x => x.date === "2026-12-14").role, "recovery");
  assert.ok(p.items.find(x => x.date === "2026-12-14").minutes <= 45);
  assert.ok(easy.every(x => x.minutes <= 75));
  assert.ok(p.warnings.some(w => /Návrat po nemoci|Back after being ill/.test(w.text)));
});

test("the week after a long illness's easy days has at most one key session", () => {
  const p = weekProposal({ prefs, start: "2026-12-21", today: "2026-12-21", fitness: fit("2026-12-20", 45), state: ill3w, focus: { sport: "cycling" } });
  assert.ok(p.items.filter(x => x.role === "quality").length <= 1);
});

test("a short illness is back to normal once its three easy days are over", () => {
  const short = { status: "active", sickFrom: "2026-12-08", recoveredAt: "2026-12-10" };
  const p = weekProposal({ prefs, start: "2026-12-14", today: "2026-12-14", fitness: fit("2026-12-13", 50), state: short, focus: { sport: "cycling" } });
  assert.ok(p.items.some(x => x.role === "quality"));
});

test("a beginner gets no intervals in the week, and the load rule makes no recovery week of it", () => {
  const p = weekProposal({ prefs, start: "2026-12-14", today: "2026-12-14", fitness: fit("2026-12-13", 10), state: { status: "active" }, focus: { sport: "cycling" } });
  assert.equal(p.items.filter(x => x.role === "quality").length, 0);
  const fresh = weekProposal({ prefs, start: "2026-12-14", today: "2026-12-14", state: { status: "active" }, focus: { sport: "cycling" } });
  assert.equal(fresh.items.filter(x => x.role === "quality").length, 0);
  const roles = planWeekRoles(prefs.days, {});
  const heavy = weekTargets({ roles, ctl: 10, weekLoads: [200, 200, 200], today: "2026-12-14", weekStart: "2026-12-14" });
  assert.ok(!heavy.recovery && !/recovery/i.test(String(heavy.phase || "")), JSON.stringify({ recovery: heavy.recovery, phase: heavy.phase }));
  const fitAthlete = weekTargets({ roles, ctl: 50, weekLoads: [500, 400, 400], today: "2026-12-14", weekStart: "2026-12-14" });
  assert.ok(fitAthlete.recovery || /recovery/i.test(String(fitAthlete.phase || "")), "a fit athlete still gets the recovery week");
});

test("a plan's second week back has a long session at 85 %, not the full length", async () => {
  const { planWeek } = await import("../src/training-plans.js");
  const plan = { templateId: "run-half", startDate: "2026-05-11", returnFrom: "2026-06-15", returnWeeks: 2 };
  const full = planWeek({ templateId: "run-half", startDate: "2026-05-11" }, "2026-06-22").spec.long.minutes;
  const second = planWeek(plan, "2026-06-22").spec.long.minutes;
  assert.ok(second < full && second >= Math.round(full * .8), `${second} of ${full}`);
});

test("a plan's own sessions follow too: no key session for a beginner, no long ride on an easy day back", async () => {
  const { getTemplate, planDays, applyPlan, planStart } = await import("../src/training-plans.js");
  const { sanitizeWeekPlan } = await import("../src/week-planner.js");
  const AVAILABLE = [60, 60, 90, 60, 60, 180, 120].map(minutes => ({ minutes }));
  const planned = (id, sport) => {
    const t = getTemplate(id), base = sanitizeWeekPlan({ weeklyActivities: 8, availability: AVAILABLE });
    const prefs = sanitizeWeekPlan({ ...base, days: planDays(t, base).days });
    const when = planStart(t, { today: "2026-12-14", raceDate: "2027-04-25" }), plan = { templateId: t.id, sport, ...when };
    return { prefs, start: when.startDate, wrap: { plan, apply: x => applyPlan(x, plan, when.startDate, { thresholdPace: 280, ftp: 250, swimCss: 110 }) } };
  };
  const tri = planned("tri-sprint", "triathlon");
  const novice = weekProposal({ prefs: tri.prefs, start: tri.start, today: tri.start, fitness: fit(tri.start, 10), state: { status: "active" }, focus: { sport: "triathlon" }, triathlon: { year: null, levels: {} }, plan: tri.wrap });
  assert.ok(novice.items.length > 0);
  assert.ok(novice.items.every(x => x.plan?.family === "swim-technique" || !["quality", "test"].includes(x.plan?.kind) && x.role !== "quality"), JSON.stringify(novice.items.map(x => [x.role, x.plan?.kind])));
  const back = { status: "active", sickFrom: shift(tri.start, -12), recoveredAt: shift(tri.start, -1) };
  const ill = weekProposal({ prefs: tri.prefs, start: tri.start, today: tri.start, fitness: fit(tri.start, 50), state: back, focus: { sport: "triathlon" }, triathlon: { year: null, levels: {} }, plan: tri.wrap });
  const easy = ill.items.filter(x => x.date <= shift(tri.start, 2) && !x.brick && x.sport !== "gym");
  assert.ok(easy.length > 0);
  assert.ok(easy.every(x => !["long", "quality", "test"].includes(x.plan?.kind) && !["long", "quality"].includes(x.role) && x.minutes <= 75), JSON.stringify(easy.map(x => [x.date, x.role, x.plan?.kind, x.minutes])));
  // A capped length takes its load down with it.
  assert.ok(easy.every(x => x.tss <= Math.round(75 / 60 * 100)));
  // The week after a long illness's easy days: one key session at most, a plan's too.
  const long = { status: "active", sickFrom: shift(tri.start, -20), recoveredAt: shift(tri.start, -8) };
  const after = weekProposal({ prefs: tri.prefs, start: tri.start, today: tri.start, fitness: fit(tri.start, 50), state: long, focus: { sport: "triathlon" }, triathlon: { year: null, levels: {} }, plan: tri.wrap });
  assert.ok(after.items.filter(x => ["quality", "test"].includes(x.plan?.kind) || x.role === "quality").length <= 1, JSON.stringify(after.items.map(x => [x.date, x.sport, x.role, x.plan?.kind])));
});

test("the first day back: a gym session keeps its role and the day's length, a long one loses its label", () => {
  const gymPrefs = { ...prefs, days: [["gym"], ["run"], [], ["ride"], ["run"], ["ride"], ["run"]], availability: Array.from({ length: 7 }, () => ({ minutes: 120 })) };
  const p = weekProposal({ prefs: gymPrefs, start: "2026-12-14", today: "2026-12-14", fitness: fit("2026-12-13", 50), state: { ...ill3w, recoveredAt: "2026-12-14" }, focus: { sport: "cycling" } });
  const gym = p.items.find(x => x.date === "2026-12-14" && x.sport === "gym");
  assert.ok(gym && /^gym/.test(gym.role) && gym.minutes <= 45, JSON.stringify(gym));
  // Its load is cut with its length (70 min was 35).
  assert.ok(!(gym.tss > 25), JSON.stringify(gym));
  assert.ok(p.items.filter(x => x.date <= "2026-12-19").every(x => !/long/i.test(String(x.label || ""))), JSON.stringify(p.items.map(x => x.label)));
});

test("a falling HRV still makes a beginner's recovery week, a heavy load does not", () => {
  const roles = planWeekRoles(prefs.days, {});
  const hrv = weekTargets({ roles, ctl: 10, weekLoads: [50], hrvDown: true, today: "2026-12-14", weekStart: "2026-12-14" });
  assert.equal(hrv.recovery, true);
  assert.equal(hrv.recoveryReason, "hrv_trend");
  const heavy = weekTargets({ roles, ctl: 10, weekLoads: [200, 200, 200], today: "2026-12-14", weekStart: "2026-12-14" });
  assert.equal(heavy.recoveryReason, null);
  assert.equal(heavy.target, Math.round(70 * 1.05));
});
