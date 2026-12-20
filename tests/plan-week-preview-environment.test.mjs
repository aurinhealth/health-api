// Prověrka tréninků 2026-12-18, bod 30.1: the plan's week preview shows each
// session as it is saved, a pool swim with its metres, not as open water.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { renderForEnvironment } from "../src/workout-model.js";

test("the plan week preview renders each session for its own environment", () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const route = source.slice(source.indexOf("if(url.pathname==='/app/api/plans/week'&&request.method==='GET')"));
  const call = route.slice(0, route.indexOf("athleteSteps("));
  assert.doesNotMatch(call, /renderForEnvironment\(library,'outdoor'\)/);
  assert.match(call, /renderForEnvironment\(library,x\.environment==='indoor'\|\|x\.environment==='outdoor'\?x\.environment:x\.sport==='swim'\?'indoor':'outdoor',\{poolLength:thresholds\?\.poolLength\}\)/);
});

test("a swim rendered indoors stays a pool swim", () => {
  const swim = { sport: "swim", name: "CSS 8x100", structure_json: JSON.stringify([{ type: "interval", distance_m: 100, repeat: 8, rest_seconds: 20 }]) };
  assert.equal(renderForEnvironment(swim, "indoor", { poolLength: 25 }).environment, "indoor");
  assert.equal(renderForEnvironment(swim, "outdoor").environment, "outdoor");
});
