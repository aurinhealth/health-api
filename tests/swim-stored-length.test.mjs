import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { swimMinutesAt } from "../src/workout-model.js";

test("a swim is saved to the calendar as long as its detail shows at the athlete's CSS", () => {
  const src = readFileSync(new URL("../src/workout-library.js", import.meta.url), "utf8");
  const part = src.slice(src.indexOf("export async function scheduleWorkoutInIntervals"));
  assert.match(part, /if\(sportOf\(workout\.sport\)==='swim'&&Number\(thresholds\?\.swimCss\)>0\)\{try\{minutes=swimMinutesAt\(JSON\.parse\(rendered\.structure_json\|\|'\[\]'\),thresholds\.swimCss\)/);
  assert.match(part, /event\.moving_time=Math\.round\(minutes\*60\);/);
});

test("at 2:30/100 m the lengths take a quarter longer, the rests stay", () => {
  const structure = [{ meters: 1000, durationMinutes: 20 }, { rest: true, durationMinutes: 2 }];
  assert.equal(swimMinutesAt(structure, 150), 27);
  assert.equal(swimMinutesAt(structure, null), 22);
});
