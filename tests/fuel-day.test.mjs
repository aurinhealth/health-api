import test from 'node:test';
import assert from 'node:assert/strict';
import { fuelDay, sessionType, dayBefore } from '../src/fuel-day.js';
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
