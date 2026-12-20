// Prověrka tréninků 2026-12-18, bod 2: the week's recalculation never offers
// to replace a race marked as one, offers a run only within the week's running
// cap and the longest single run, and Apply saves only what the offer showed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildWeekRecalc } from "../src/week-recalc.js";

const WEEK = "2026-11-30";
const d = n => new Date(Date.parse(WEEK + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const day = (date, planned = []) => ({ date, daily: { training: { planned, completed: [], matched: [] } } });
const missedTwo = [day(d(0), [{ id: "planned:m1", type: "Run", name: "Easy run", minutes: 50 }]), day(d(1), [{ id: "planned:m2", type: "WeightTraining", name: "Legs", minutes: 60 }])];

test("a race marked as one stays, whatever its name", () => {
  for (const race of [{ race: true }, { category: "RACE_A" }]) {
    const days = [...missedTwo, day(d(4), [{ id: "planned:r", type: "Run", name: "Prague half", minutes: 100, ...race }]), day(d(5), [{ id: "planned:g", type: "WeightTraining", name: "Upper", minutes: 60 }])];
    const recalc = buildWeekRecalc({ weekStart: WEEK, today: d(3), days });
    assert.ok(recalc, JSON.stringify(race));
    for (const mode of Object.values(recalc.modes)) assert.ok(mode.days.every(x => x.date !== d(4)), JSON.stringify(race));
  }
});

test("a run offered in place of gym keeps to the running cap and the single run", () => {
  const days = [...missedTwo, day(d(5), [{ id: "planned:g", type: "WeightTraining", name: "Upper", minutes: 60 }])];
  const alt = cap => buildWeekRecalc({ weekStart: WEEK, today: d(3), days, runCap: cap })?.modes.rethink.days.find(x => x.date === d(5))?.alt;
  assert.equal(alt(null)?.sport, "run");
  assert.ok(alt({ cap: 200, committed: 0, single: 40 }).minutes <= 40);
  assert.ok(alt({ cap: 120, committed: 85, single: 90 }).minutes <= 35);
  assert.equal(alt({ cap: 120, committed: 100, single: 90 }), undefined, "no room for a run of 30 min");
});

test("the signature changes with what the offer shows, its missed part stays", () => {
  const days = [...missedTwo, day(d(5), [{ id: "planned:g", type: "WeightTraining", name: "Upper", minutes: 60 }])];
  const a = buildWeekRecalc({ weekStart: WEEK, today: d(3), days }).signature;
  const b = buildWeekRecalc({ weekStart: WEEK, today: d(3), days, runCap: { cap: 200, committed: 0, single: 40 } }).signature;
  assert.notEqual(a, b);
  assert.equal(a.split("|u:")[0], b.split("|u:")[0]);
});

test("Apply goes on only when the week still shows the offer the app showed", () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const route = source.slice(source.indexOf("if(url.pathname==='/app/api/coach/week-recalc'"), source.indexOf("{const r=await handleAccountApi("));
  const check = route.indexOf("String(body.signature)!==recalc.signature");
  assert.ok(check > route.indexOf("body.decision!=='apply'") && check < route.indexOf("for(const dp of dayPlans)"));
  assert.match(route, /status:409/);
});

test("a longer gym session offered makes a new signature", () => {
  const days = [...missedTwo, day(d(5), [{ id: "planned:g", type: "WeightTraining", name: "Upper", minutes: 60 }])];
  const prefs = minutes => ({ availability: Array.from({ length: 7 }, () => ({ minutes, window: "", preferredSports: [] })) });
  const a = buildWeekRecalc({ weekStart: WEEK, today: d(3), days, prefs: prefs(65) });
  const b = buildWeekRecalc({ weekStart: WEEK, today: d(3), days, prefs: prefs(110) });
  const gym = r => r.modes.volume.days.find(x => x.date === d(5)).to.minutes;
  assert.notEqual(gym(a), gym(b));
  assert.notEqual(a.signature, b.signature);
});

test("Apply fits the gym lengths only when the offer did (a day that is not green)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /if\(recovery&&strengthContext\?\.status==='ok'\)fitRecalcGymDays\(recalc,/);
  assert.match(src, /if\(readiness\?\.zone&&readiness\.zone!=='green'\)await fitGyms\(recalc,today,true\);/);
  assert.match(src, /await fitGyms\(recalc,today,Boolean\(readiness\?\.zone&&readiness\.zone!=='green'\)\)/);
});

test("a gym length fitted differently than the offer showed changes the signature", async () => {
  const { fitRecalcGymDays } = await import("../src/week-recalc.js");
  const make = () => ({ signature: "base|v:x", modes: { volume: { days: [{ date: "2026-12-22", to: { sport: "gym", minutes: 60 } }] } } });
  const shown = fitRecalcGymDays(make(), () => 45), applied = fitRecalcGymDays(make(), () => 40);
  assert.notEqual(shown.signature, applied.signature);
  assert.equal(fitRecalcGymDays(make(), () => 45).signature, shown.signature);
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  // Apply compares after fitting.
  assert.ok(src.indexOf("const {strengthContext,taste}=await fitGyms(recalc,today,") < src.indexOf("if(body.signature!=null&&String(body.signature)!==recalc.signature)"));
});
