import test from "node:test";
import assert from "node:assert/strict";
import { weightPoints, weightPace, buildWeightSeries } from "../src/weight-trend.js";
import { buildHealth } from "../src/app-health.js";

const DATE = "2026-11-16";
const day = offset => new Date(Date.parse(DATE + "T12:00:00Z") + offset * 86400000).toISOString().slice(0, 10);
const rec = (offset, value) => ({ sample_time: day(offset) + "T06:00:00Z", value_numeric: value });

test("one heavy morning barely moves the trend", () => {
  const records = [...Array.from({ length: 30 }, (_, i) => rec(i - 30, 80)), rec(0, 82)];
  const last = weightPoints(records, DATE).at(-1);
  assert.equal(last.value, 82);
  assert.ok(last.trend > 80 && last.trend < 80.3, String(last.trend));
});

test("the trend is the same line for daily and weekly weighings of a steady loss", () => {
  const at = o => 84 + o * (-0.05), daily = Array.from({ length: 120 }, (_, i) => rec(i - 119, at(i - 119)));
  const weekly = daily.filter((_, i) => i % 7 === 0);
  const a = weightPoints(daily, DATE).at(-1).trend, b = weightPoints(weekly, DATE).at(-1).trend;
  assert.ok(Math.abs(a - b) < 0.35, a + " " + b);
  assert.equal(weightPace(weightPoints(daily, DATE), DATE), -0.35);
});

test("two weighings of one morning are one day", () => {
  const once = weightPoints([rec(-1, 80), rec(0, 81)], DATE).at(-1).trend;
  const twice = weightPoints([rec(-1, 80), rec(0, 81), { sample_time: day(0) + "T06:05:00Z", value_numeric: 81 }], DATE).at(-1).trend;
  assert.equal(once, twice);
});

test("no pace from a few weighings, a few days or an old scale", () => {
  const pace = list => weightPace(weightPoints(list, DATE), DATE);
  assert.equal(pace([rec(-20, 82), rec(-10, 81.5), rec(0, 81)]), null);
  assert.equal(pace(Array.from({ length: 10 }, (_, i) => rec(-i, 80 + i))), null);
  assert.equal(pace(Array.from({ length: 20 }, (_, i) => rec(-40 + i, 80))), null);
  assert.equal(pace([]), null);
  assert.equal(pace(Array.from({ length: 28 }, (_, i) => rec(-i, 80))), 0);
});

test("the chart gets every weighing of the period with the trend warmed up before it", () => {
  const records = Array.from({ length: 400 }, (_, i) => rec(i - 399, 90 - i * 0.02));
  const year = buildWeightSeries({ records, range: "1y", days: 365, date: DATE });
  assert.equal(year.points.length, 365);
  assert.equal(year.weekly, false);
  assert.notEqual(year.points[0].trend, year.points[0].value);
  assert.equal(buildWeightSeries({ records, range: "30d", days: 30, date: DATE }).points.length, 30);
  assert.equal(buildWeightSeries({ records, range: "30d", days: 30, date: DATE }).trend, year.trend);
  assert.deepEqual(buildWeightSeries({ records: null, range: "6m", days: 182, date: DATE }).points, []);
});

test("Health says the same trend and pace as the chart", () => {
  const records = Array.from({ length: 200 }, (_, i) => rec(i - 199, 84 - i * 0.03));
  const w = buildHealth({ date: DATE, weight: { records } }).weight, chart = buildWeightSeries({ records, range: "3m", days: 91, date: DATE });
  assert.deepEqual([w.trend, w.pace], [chart.trend, chart.pace]);
  assert.equal(w.series.at(-1).trend, chart.points.at(-1).trend);
  assert.equal(w.series.length, 90);
});
