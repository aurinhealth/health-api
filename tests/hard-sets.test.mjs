import test from "node:test";
import assert from "node:assert/strict";
import { hardSets, HARD_SET_GROUPS } from "../src/hard-sets.js";
import { withLang } from "../src/lang.js";

const today = "2026-10-08";
const day = n => new Date(Date.parse(today + "T12:00:00Z") - n * 86400000).toISOString().slice(0, 10);
const sets = (exercise, n, daysAgo, rpe = 8) => Array.from({ length: n }, () => ({ workout_date: day(daysAgo), exercise, rpe }));
// Four usual weeks: 3 squats, 3 bench presses and 3 rows a week.
const usualWeeks = [7, 14, 21, 28].flatMap(d => [...sets("Barbell Back Squat", 3, d), ...sets("Dumbbell Bench Press", 3, d), ...sets("Seated Cable Row", 3, d)]);
const group = (r, id) => r.groups.find(g => g.id === id);
const en = fn => withLang("en", fn);

test("no gym set on record: no card", () => {
  assert.equal(hardSets([], today, null), null);
});

test("a set counts once for its muscle at RPE 8, scaled by effort, helpers their share", () => {
  const r = en(() => hardSets([...usualWeeks, ...sets("Barbell Back Squat", 2, 0, 8), ...sets("Barbell Back Squat", 2, 1, 10)], today, day(30)));
  // 2 × 1 + 2 × 1.5 = 5 for the quads; the glutes get half.
  assert.equal(group(r, "quads").week, 5);
  assert.equal(group(r, "glutes").week, 3);
  assert.deepEqual(r.groups.map(g => g.id), HARD_SET_GROUPS.map(g => g.id));
});

test("the usual range is the 4 weeks before, 0.9 to 1.15 of the average week, edges included", () => {
  const week = [...sets("Barbell Back Squat", 3, 0), ...sets("Dumbbell Bench Press", 3, 2), ...sets("Seated Cable Row", 1, 3)];
  const r = en(() => hardSets([...usualWeeks, ...week], today, day(30)));
  assert.equal(r.state, "ready");
  const quads = group(r, "quads");
  assert.deepEqual([quads.low, quads.high, quads.level], [2, 4, "usual"]);
  assert.equal(group(r, "upper_back").level, "below");
  assert.equal(group(r, "core").level, "none");
  assert.equal(r.text, "Upper back is below your usual.");
  assert.equal(r.advice, "One upper back set brings it back to your usual.");
  assert.equal(withLang("cs", () => hardSets([...usualWeeks, ...week], today, day(30))).advice, "Do obvyklého rozsahu chybí 1 série na horní záda.");
});

test("two groups below: both named, the advice says how many sets", () => {
  const week = sets("Barbell Back Squat", 3, 0);
  const r = en(() => hardSets([...usualWeeks, ...week], today, day(30)));
  assert.equal(r.text, "4 muscle groups are below your usual.");
  assert.equal(r.advice, null);
  const two = en(() => hardSets([...usualWeeks, ...week, ...sets("Seated Cable Row", 3, 1)], today, day(30)));
  assert.equal(two.text, "Chest and shoulders are below your usual.");
  assert.match(two.advice, /^Two chest sets and one shoulder set bring both back to your usual\.$/);
});

test("all in range, and a week without gym sets", () => {
  const week = [...sets("Barbell Back Squat", 3, 0), ...sets("Dumbbell Bench Press", 3, 1), ...sets("Seated Cable Row", 3, 2)];
  assert.equal(en(() => hardSets([...usualWeeks, ...week], today, day(30))).text, "All muscles in your usual range.");
  const empty = en(() => hardSets(usualWeeks, today, day(30)));
  assert.equal(empty.state, "empty");
  assert.equal(empty.text, "No gym sets in the last 7 days.");
  assert.equal(empty.advice, null);
});

test("under 4 weeks of history: bars only, how many weeks so far", () => {
  const r = en(() => hardSets([...sets("Barbell Back Squat", 3, 0), ...sets("Barbell Back Squat", 3, 13)], today, day(13)));
  assert.equal(r.state, "learning");
  assert.equal(r.text, "Your usual range appears after 4 weeks. So far: 2 weeks.");
  assert.equal(group(r, "quads").week, 3);
  assert.equal(group(r, "quads").low, null);
  assert.equal(group(r, "quads").level, null);
});
