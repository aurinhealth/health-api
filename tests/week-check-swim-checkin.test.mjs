// Training review 2026-12-18, point 8: an easier swim had NaN minutes, and the
// morning check didn't know the athlete had checked in ill.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkWeek } from "../src/week-check.js";

const today = "2026-10-21";
const S = (id, date, sport, minutes, name) => ({ id, date, sport, minutes, name });

test("an easier swim has a length", () => {
  const sessions = [S("1", today, "swim", 60, "Threshold 6x200"), S("2", "2026-10-22", "swim", 50, "VO2max 10x100"), S("3", "2026-10-23", "swim", 45, "Threshold 5x200")];
  const r = checkWeek({ today, from: today, to: "2026-10-27", sessions, start: { date: "2026-10-20", ctl: 40, atl: 70 }, strain: { level: 3, chips: [] }, readiness: { score: 30, zone: "red" } });
  for (const c of r.changes) if (c.to && "minutes" in c.to) assert.ok(Number.isFinite(c.to.minutes) && c.to.minutes >= 20, JSON.stringify(c));
});

test("the morning check reads today's check-in", () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const state = source.slice(source.indexOf("async function weekCheckState"), source.indexOf("async function weekCheckState") + 600);
  assert.match(state, /checkin:date===today\?inputs\.checkin/);
});

// Point 19: the run limit after a break read 30 days of history in the week
// proposal, so a break over 30 days found no earlier running and had no ladder.
test("every run limit reads the same 84 days", () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /planningHistory\(env,[^)]*,30\)/);
});

test("the morning check and the coach's week check see swims", async () => {
  const { weekCheckForCoach } = await import("../src/week-check.js");
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(source, /upcomingSessions\(env,days,\['ride','run','swim'\]\)/);
  const week = { days: [{ date: today, daily: { training: { planned: [{ id: "planned:1", type: "Swim", name: "Threshold 6x200", durationHours: 1 }] } } }] };
  const out = weekCheckForCoach({ date: today, week, fitness: { wellness: [{ id: "2026-10-20", ctl: 40, atl: 75 }] }, health: {}, readiness: { score: 30, zone: "red" } });
  if (out) assert.ok(JSON.stringify(out).includes("swim"), JSON.stringify(out));
});

test("a swim marked as a race stays fixed for the coach, and a cancelled swim reads as one", async () => {
  const src = readFileSync(new URL("../src/week-check.js", import.meta.url), "utf8");
  assert.match(src, /fixed: a\.race === true \|\| \/\^RACE\/i\.test/);
  assert.match(src, /swim: L\("jen gym", "only the gym"\)/);
  assert.match(src, /swim: L\("plavání", "the swim"\)/);
});
