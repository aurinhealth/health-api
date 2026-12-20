import test from "node:test";
import assert from "node:assert/strict";
import { planWeekRoles } from "../src/week-planner.js";

// Training review 2026-12-18, point 18 (B15): a leg gym the day before the long
// ride or run was not protected, only the day before intervals was.
const gymRole = (roles, day) => roles[day].items.find(x => x.sport === "gym")?.role;

test("the gym the day before the long session spares the legs", () => {
  const roles = planWeekRoles([["ride"], [], ["ride"], [], [], ["gym"], ["run"]], { longDay: 6 });
  assert.equal(roles[6].items[0].role, "long");
  assert.equal(gymRole(roles, 5), "gym_upper");
});

test("a gym two days before the long session may still train legs", () => {
  const roles = planWeekRoles([["ride"], [], ["ride"], [], ["gym"], [], ["ride"]], { longDay: 6 });
  assert.equal(roles[6].items[0].role, "long");
  assert.equal(gymRole(roles, 4), "gym_full");
});

test("a swim long day does not take the legs", () => {
  const roles = planWeekRoles([["ride"], [], ["ride"], [], [], ["gym"], ["swim"]], { longDay: 6 });
  assert.equal(gymRole(roles, 5), "gym_full");
});
