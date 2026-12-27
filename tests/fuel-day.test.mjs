import test from 'node:test';
import assert from 'node:assert/strict';
import { fuelDay, keepsFood, sessionType, dayBefore, twoDaysBefore, dayAfter, eveningsKept, mealSplit, profileRaceSession, carbLoadPlan, CARBS_PER_KG } from '../src/fuel-day.js';
import { withLang, L } from '../src/lang.js';
import { dayMacros } from '../src/diet.js';

const ride = (min, o = {}) => ({ type: 'Ride', name: 'Endurance', durationHours: min / 60, cycling: true, ...o });
const run = (min, o = {}) => ({ type: 'Run', name: 'Easy run', durationHours: min / 60, ...o });

test('the day type follows the longest or hardest session', () => {
  assert.equal(fuelDay([]).type, 'rest');
  assert.equal(sessionType({ type: 'WeightTraining', name: 'Gym', durationHours: 1 }), 'easy');
  assert.equal(sessionType(ride(45)), 'easy');
  assert.equal(sessionType(ride(90)), 'moderate');
  assert.equal(sessionType(ride(75, { name: '3x12 min threshold' })), 'hard');
  assert.equal(sessionType(ride(90, { tss: 110 })), 'hard');
  assert.equal(sessionType(ride(180)), 'long');
  assert.equal(sessionType(run(95)), 'long');
  assert.equal(sessionType({ type: 'Swim', name: 'Swim', durationHours: 1 }), 'moderate');
  const day = fuelDay([run(40), ride(180)]);
  assert.deepEqual([day.type, day.carbsPerKg, day.noDeficit], ['long', 7, true]);
  assert.equal(fuelDay([ride(90)]).noDeficit, false);
});

test('two sessions within 8 hours add 1 g/kg, never above 8', () => {
  const am = ride(90, { start: '2026-12-01T07:00:00' }), pm = run(50, { start: '2026-12-01T13:00:00' });
  assert.equal(fuelDay([am, pm]).carbsPerKg, 6);
  assert.equal(fuelDay([ride(200, { start: '2026-12-01T07:00:00' }), run(100, { start: '2026-12-01T12:00:00' })]).carbsPerKg, 8);
  assert.equal(fuelDay([am, run(50, { start: '2026-12-01T19:00:00' })]).carbsPerKg, 5);
});

test('the day before a long or hard session gets more; short, gym and short swims never ask', () => {
  assert.equal(fuelDay([], [ride(200)]).carbsPerKg, 8);
  assert.equal(fuelDay([], [ride(200)]).noDeficit, true);
  assert.equal(fuelDay([], [ride(75, { name: 'VO2max 5x4' })]).carbsPerKg, 6);
  assert.equal(fuelDay([], [ride(75, { name: 'VO2max 5x4' })]).noDeficit, false);
  assert.equal(dayBefore([ride(45, { name: 'VO2max' })]), null);
  assert.equal(dayBefore([{ type: 'WeightTraining', durationHours: 1.5 }]), null);
  assert.equal(dayBefore([{ type: 'Swim', durationHours: 1 }]), null);
  assert.equal(dayBefore([run(40, { name: 'Parkrun race' })]), 'race');
  assert.equal(fuelDay([], [run(40, { name: 'Parkrun race' })]).carbsPerKg, 7);
  // An Intervals race by its category; openers and race pace are not a race.
  assert.equal(dayBefore([ride(60, { name: 'GP Brno', category: 'RACE_A' })]), 'race');
  assert.equal(dayBefore([ride(40, { name: 'Pre-race openers' })]), null);
  assert.equal(dayBefore([ride(40, { name: 'Předzávodní rozjetí' })]), null);
  assert.equal(dayBefore([run(40, { name: 'Race pace 3x10' })]), null);
});

test('the day\'s carbs are a minimum for balanced, while keto keeps its own limit', () => {
  const kg = 70, kcal = 3200;
  const balanced = dayMacros(kg, kcal, { training: true, carbsPerKg: 8 }, { dietStyle: 'balanced' });
  assert.equal(balanced.carbs_min_g, 560);
  assert.ok(balanced.carbs_g >= 480, String(balanced.carbs_g));
  const keto = dayMacros(kg, kcal, { training: true, carbsPerKg: 8 }, { dietStyle: 'keto' });
  assert.ok(keto.carbs_g <= 50, String(keto.carbs_g));
  // Without the food version: 3 g/kg on a training day, as before.
  assert.equal(dayMacros(kg, kcal, { training: true }, { dietStyle: 'balanced' }).carbs_min_g, 210);
});

test('a race loads by its length: under 90 min the day before, longer ones over two days', () => {
  assert.equal(dayBefore([run(100, { name: 'Half marathon race' })]), 'race_mid');
  assert.equal(fuelDay([], [run(100, { name: 'Half marathon race' })]).carbsPerKg, 8);
  assert.equal(fuelDay([], [ride(240, { name: 'Gran fondo', category: 'RACE_A' })]).carbsPerKg, 10);
  assert.equal(twoDaysBefore([run(100, { name: 'Half marathon race' })]), 'race_mid');
  assert.equal(fuelDay([], [], { later: [run(100, { name: 'Half marathon race' })] }).carbsPerKg, 7);
  const two = fuelDay([], [], { later: [ride(240, { category: 'RACE_A', name: 'Fondo' })] });
  assert.deepEqual([two.carbsPerKg, two.noDeficit, two.minimum], [8, true, true]);
  // Two days before a long ride from 3 h or a long run from 2 h: 6 g/kg.
  assert.equal(fuelDay([], [], { later: [ride(200)] }).carbsPerKg, 6);
  assert.equal(fuelDay([], [], { later: [ride(170)] }).carbsPerKg, 3);
  assert.equal(fuelDay([], [], { later: [run(130)] }).carbsPerKg, 6);
  // A short race and a long ride tomorrow: the long ride's 8 g/kg.
  assert.equal(dayBefore([run(30, { name: 'Parkrun race' }), ride(200)]), 'long');
  // A race of 30 minutes has no two-day load.
  assert.equal(twoDaysBefore([run(25, { name: 'Parkrun race' })]), null);
});

test('the day after a long session refills with 6 g/kg, after a hard one with 5', () => {
  assert.equal(dayAfter([ride(200)]), 'long');
  const after = fuelDay([], [], { yesterday: [ride(200)] });
  assert.deepEqual([after.carbsPerKg, after.after, after.noDeficit, after.minimum], [6, 'long', true, true]);
  const hard = fuelDay([], [], { yesterday: [ride(75, { name: 'VO2max 5x4' })] });
  assert.deepEqual([hard.carbsPerKg, hard.noDeficit], [5, false]);
  assert.equal(fuelDay([ride(200)], [], { yesterday: [ride(75, { name: 'VO2max 5x4' })] }).carbsPerKg, 7);
  assert.equal(fuelDay([], [], { yesterday: [ride(40)] }).after, null);
});

test('at most 2 evenings a week get extra carbs under 6 h of training, 3 from 6 h; races always', () => {
  const asks = [
    { date: '2026-11-30', ask: 'hard' }, { date: '2026-12-01', ask: null }, { date: '2026-12-02', ask: 'hard' },
    { date: '2026-12-04', ask: 'hard' }, { date: '2026-12-05', ask: 'long' }
  ];
  assert.deepEqual([...eveningsKept(asks, 300)].sort(), ['2026-11-30', '2026-12-05']);
  assert.deepEqual([...eveningsKept(asks, 400)].sort(), ['2026-11-30', '2026-12-02', '2026-12-05']);
  // A race always keeps its evening and counts in the cap.
  assert.deepEqual([...eveningsKept([...asks, { date: '2026-12-03', ask: 'race' }], 300)].sort(), ['2026-12-03', '2026-12-05']);
  // An evening past the cap keeps the day's own carbs; a race keeps its evening.
  const cut = fuelDay([], [ride(75, { name: 'VO2max 5x4' })], { eveningKept: false });
  assert.deepEqual([cut.carbsPerKg, cut.before, cut.minimum], [3, null, false]);
  assert.equal(fuelDay([], [run(40, { name: 'Parkrun race' })], { eveningKept: false }).carbsPerKg, 7);
});

test('the evening\'s extra: 50 % dinner, 30 % late snack, 20 % lunch; no late snack gives its part to dinner', () => {
  assert.deepEqual(mealSplit(['breakfast', 'lunch', 'dinner', 'snack_late']), { lunch: 0.2, dinner: 0.5, snack_late: 0.3 });
  assert.deepEqual(mealSplit(['breakfast', 'lunch', 'snack_pm', 'dinner']), { lunch: 0.2, dinner: 0.8 });
  assert.deepEqual(mealSplit(['breakfast', 'dinner']), { dinner: 1 });
  assert.deepEqual(mealSplit(['breakfast']), {});
  const day = fuelDay([ride(45)], [ride(200)]);
  assert.deepEqual([day.basePerKg, day.carbsPerKg], [4, 8]);
});

test('profileRaceSession turns profile goal race into a fuelDay session', () => {
  assert.equal(profileRaceSession({ eventDate: '2026-12-10' }, '2026-12-09'), null);
  const marathon = profileRaceSession({ eventDate: '2026-12-10', eventName: 'Pražský maraton', eventSport: 'run', eventKm: 42.2 }, '2026-12-10');
  assert.equal(dayBefore([marathon]), 'race_long');
  assert.equal(twoDaysBefore([marathon]), 'race_long');
  const half = profileRaceSession({ eventDate: '2026-12-10', eventSport: 'run', eventKm: 21.1 }, '2026-12-10');
  assert.equal(dayBefore([half]), 'race_mid');
  const tenK = profileRaceSession({ eventDate: '2026-12-10', eventSport: 'run', eventKm: 10 }, '2026-12-10');
  assert.equal(dayBefore([tenK]), 'race');
  const fondo = profileRaceSession({ eventDate: '2026-12-10', eventSport: 'ride', eventKm: 120 }, '2026-12-10');
  assert.equal(dayBefore([fondo]), 'race_long');
  const dateOnly = profileRaceSession({ eventDate: '2026-12-10' }, '2026-12-10');
  assert.equal(dayBefore([dateOnly]), 'race_mid');
});

test('carbLoadPlan triggers 1-2 days before races and long sessions, localized CS/EN and keto-aware', () => {
  const marathon = { name: 'Prague Marathon', type: 'Run', sport: 'run', category: 'RACE_A', minutes: 240 };
  const twoBeforeFuel = fuelDay([], [], { later: [marathon] });
  const twoCs = withLang('cs', () => carbLoadPlan({ date: '2026-12-08', fuel: twoBeforeFuel, later: [marathon], proteinKg: 70, carbsTargetG: 560, L }));
  assert.equal(twoCs.phase, 'two_before');
  assert.equal(twoCs.dayNumber, 1);
  assert.equal(twoCs.totalDays, 2);
  assert.equal(twoCs.wholeDay, true);
  assert.equal(twoCs.targetPerKg, 8);
  assert.equal(twoCs.targetGrams, 560);
  assert.equal(twoCs.tips.length, 3);
  assert.match(twoCs.title, /den 1 ze 2/);

  const dayBeforeFuel = fuelDay([], [marathon]);
  const oneEn = withLang('en', () => carbLoadPlan({ date: '2026-12-09', fuel: dayBeforeFuel, tomorrow: [marathon], proteinKg: 70, carbsTargetG: 700, L }));
  assert.equal(oneEn.phase, 'day_before');
  assert.equal(oneEn.dayNumber, 2);
  assert.equal(oneEn.totalDays, 2);
  assert.equal(oneEn.targetPerKg, 10);
  assert.doesNotMatch(JSON.stringify(oneEn), /[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/);

  // 3h ride: 2-day protocol; 2.5h ride: 1-day evening protocol
  const ride3h = ride(180);
  const f3h = fuelDay([], [ride3h]);
  const c3h = withLang('cs', () => carbLoadPlan({ date: '2026-12-09', fuel: f3h, tomorrow: [ride3h], proteinKg: 70, carbsTargetG: 560, eveningCarbsG: 210, L }));
  assert.equal(c3h.totalDays, 2);
  assert.equal(c3h.dayNumber, 2);
  const ride25h = ride(150);
  const f25h = fuelDay([], [ride25h]);
  const c25h = withLang('cs', () => carbLoadPlan({ date: '2026-12-09', fuel: f25h, tomorrow: [ride25h], proteinKg: 70, carbsTargetG: 560, eveningCarbsG: 210, L }));
  assert.equal(c25h.totalDays, 1);
  assert.equal(c25h.wholeDay, false);
  assert.equal(c25h.eveningExtraGrams, 210);

  // Ordinary hard workout: no full carb loading
  const hardOnly = fuelDay([], [ride(75, { name: 'VO2max 5x4' })]);
  assert.equal(withLang('cs', () => carbLoadPlan({ date: '2026-12-09', fuel: hardOnly, tomorrow: [ride(75)], L })), null);

  // Keto / lower-carb: suppressedByDiet
  const ketoPlan = withLang('en', () => carbLoadPlan({ date: '2026-12-09', fuel: dayBeforeFuel, tomorrow: [marathon], proteinKg: 70, carbsTargetG: 30, eveningCarbsG: 200, dietStyle: 'keto', L }));
  assert.equal(ketoPlan.suppressedByDiet, true);
  assert.equal(ketoPlan.eveningExtraGrams, 0);
  assert.deepEqual(ketoPlan.tips, []);
  assert.match(ketoPlan.summary, /Balanced/);
});

test("the day before openers keeps a rest day's carbohydrate and no raised minimum", () => {
  const openers = { type: "VirtualRide", name: "Předzávodní aktivace (60 min)", durationHours: 1, cycling: true, tags: ["indoor", "endurance"], icu_training_load: 45 };
  const day = fuelDay([], [openers]);
  assert.equal(day.before, null);
  assert.equal(day.carbsPerKg, CARBS_PER_KG.rest);
  assert.equal(day.minimum, false);
});

test("Food → Week keeps the food of a hard or long day and of the days next to it", () => {
  const hard = ride(75, { name: "VO2max 5x4" }), short = run(45, { name: "VO2max 5x3" }), long = ride(180), easy = ride(45);
  for (const w of [hard, short]) assert.equal(fuelDay([w]).type, "hard");
  for (const w of [hard, short, long]) {
    assert.equal(keepsFood([w]), true);
    assert.equal(keepsFood([], [w]), true, "the day before");
    assert.equal(keepsFood([], [], { yesterday: [w] }), true, "the day after");
  }
  assert.equal(keepsFood([easy], [easy], { yesterday: [easy] }), false);
});

test('a triathlon saved in the profile as "tri" is not a run of its whole distance', () => {
  const race = profileRaceSession({ eventDate: '2026-12-10', eventSport: 'tri', eventKm: 51.5 }, '2026-12-10');
  assert.deepEqual([race.sport, race.minutes], ['ride', 206]);
});

test("a run with strides counts as a run: long from 2 h, not from 3 h", () => {
  const run = { type: "Run", name: "Long run with strides", minutes: 130, durationHours: 130 / 60 };
  assert.equal(sessionType(run), sessionType({ ...run, name: "Long run" }));
});
