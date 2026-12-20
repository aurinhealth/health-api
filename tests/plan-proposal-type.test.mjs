// Training review 2026-12-18, point 10: an answer to one plan card was applied
// to whatever proposal was pending ("lighter" from "Ease off today" moved a
// new week's start).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the plan's answer is checked against the card it was given on", () => {
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const route = src.slice(src.indexOf("body.action==='proposal'||body.action==='undo'"), src.indexOf("body.action==='proposal'||body.action==='undo'") + 2500);
  assert.match(route, /const shown=proposalView\(proposal,plan,today\)/);
  assert.match(route, /body\.type!=null&&String\(body\.type\)!==shown\?\.type/);
  assert.ok(route.indexOf("status:409") < route.indexOf("planChoice("));
});

test('pick, or the picker\'s move, is taken only where the card offered pick', () => {
  const src = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
  assert.match(src, /!\['keep',\.\.\.offered,\.\.\.\(offered\.includes\('pick'\)\?\['move'\]:\[\]\)\]\.includes\(choice\)/);
});
