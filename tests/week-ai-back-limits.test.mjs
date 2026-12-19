import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keepBackLimits } from "../src/week-ai.js";

const limits = { dates: ["2026-12-21", "2026-12-22", "2026-12-23"], caps: [45, 75, null], first: [true, false, false], keys: 0 };

test("day 2 back after illness: the AI's 100-min threshold ride becomes a 75-min easy one", () => {
  const [x] = keepBackLimits([{ date: "2026-12-22", sport: "ride", minutes: 100, role: "threshold", kind: "threshold", focus: "threshold", label: "Threshold" }], limits);
  assert.equal(x.minutes, 75);
  assert.equal(x.role, "endurance");
  assert.equal(x.focus, "endurance");
});

test("the first day back is recovery, a long run is cut, gym is only shortened", () => {
  const out = keepBackLimits([
    { date: "2026-12-21", sport: "run", minutes: 90, role: "long" },
    { date: "2026-12-22", sport: "gym", minutes: 90, role: "endurance" },
    { date: "2026-12-23", sport: "ride", minutes: 60, role: "vo2max" }
  ], limits);
  assert.deepEqual(out.map(x => [x.minutes, x.role]), [[45, "recovery"], [75, "endurance"], [60, "endurance"]]);
});

test("the week after a long illness keeps its first key session; a normal week is untouched", () => {
  const items = [{ date: "2026-12-23", sport: "ride", minutes: 60, role: "threshold" }, { date: "2026-12-24", sport: "run", minutes: 50, role: "tempo" }];
  assert.deepEqual(keepBackLimits(items, { ...limits, keys: 1 }).map(x => x.role), ["threshold", "endurance"]);
  assert.equal(keepBackLimits(items, null), items);
});

test("the AI week answer goes through the same limits as the rules' week", () => {
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /items:keepBackLimits\(r\.items,rules\.limits\)/);
});

test("an endurance session on the first day back becomes recovery", () => {
  const [x] = keepBackLimits([{ date: "2026-12-21", sport: "ride", minutes: 40, role: "endurance" }], limits);
  assert.deepEqual([x.minutes, x.role], [40, "recovery"]);
});

test("a brick gets no exception from the limits", () => {
  const [x] = keepBackLimits([{ date: "2026-12-21", sport: "run", minutes: 20, role: "threshold", brick: true }], limits);
  assert.deepEqual([x.minutes, x.role, x.brick], [20, "recovery", true]);
});
