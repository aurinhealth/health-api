import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';
import { partsTook, freeTimeTook, routinesFor, ROUTINES_ROW, ROUTINES_LABEL } from '../src/stretching.js';
import { withFreeTook, saveGymPlan } from '../src/gym-plan-store.js';

// A stored plan whose row 5 says how long warm-up and stretching took (seconds).
const plan = (took, free = { warmup: true, stretching: true }) => {
  const values = Array.from({ length: 8 }, () => []);
  const part = kind => ({ items: [{ id: free[kind] ? 'free' : 'hip-circles' }] });
  values[ROUTINES_ROW] = [ROUTINES_LABEL, JSON.stringify({ warmup: part('warmup'), stretching: part('stretching'), took })];
  return values;
};

test('partsTook reads the seconds per part and whether the part was Free time', () => {
  assert.deepEqual(partsTook(plan({ warmup: 420, stretching: 300 }, { warmup: true, stretching: false })),
    { warmup: { seconds: 420, free: true }, stretching: { seconds: 300, free: false } });
  assert.equal(partsTook(plan(undefined)), null);
  assert.equal(partsTook([]), null);
  // Free time chosen in the day's setup also counts.
  const values = Array.from({ length: 8 }, () => []);
  values[ROUTINES_ROW] = [ROUTINES_LABEL, JSON.stringify({ day: { routines: { warmup: { routine: 'free' } } }, took: { warmup: 600 } })];
  assert.deepEqual(partsTook(values), { warmup: { seconds: 600, free: true } });
  // A ready-made routine chosen for the day is not Free time, even with Free time in the setup.
  const swapped = plan({ warmup: 300 });
  swapped[ROUTINES_ROW][1] = JSON.stringify({ ...JSON.parse(swapped[ROUTINES_ROW][1]), day: { routines: { warmup: { moves: { items: [{ id: 'hip-circles' }] } } } } });
  assert.equal(partsTook(swapped).warmup.free, false);
});

test('freeTimeTook is the median of the last five free runs between 1 and 60 min', () => {
  const plans = [600, 480, 30, 720, 4000, 540, 900, 1200].map(s => plan({ warmup: s, stretching: s }));
  // Skips 30 s and 4000 s; last five valid: 10, 8, 12, 9, 15 min -> median 10.
  assert.deepEqual(freeTimeTook(plans), { warmup: 10, stretching: 10 });
  // Ready-made routines don't count.
  assert.equal(freeTimeTook([plan({ warmup: 600 }, { warmup: false })]), null);
  assert.equal(freeTimeTook([]), null);
  // An even count takes the middle of the two middle runs.
  assert.deepEqual(freeTimeTook([300, 360, 480, 540].map(s => plan({ warmup: s }, { warmup: true, stretching: false }))), { warmup: 7 });
});

test('Free time counts as long as it usually took, else as before', () => {
  const setup = { warmupRoutine: 'free', stretchingRoutine: 'free', freeTook: { warmup: 9, stretching: 6 } };
  const r = routinesFor([], () => 'chest', setup, 60);
  assert.equal(r.warmup.minutes, 9);
  assert.equal(r.stretching.minutes, 6);
  // A chosen length still wins.
  assert.equal(routinesFor([], () => 'chest', { ...setup, warmupLength: 15 }, 60).warmup.minutes, 15);
  const before = routinesFor([], () => 'chest', { warmupRoutine: 'free', stretchingRoutine: 'free' }, 60);
  assert.equal(before.warmup.items[0].id, 'free');
  assert.notEqual(before.warmup.minutes, 9);
});

test('withFreeTook reads past plans only when a part is Free time', async () => {
  const raw = createD1(), db = scopedDb(raw, 1);
  await saveGymPlan(db, '2026-12-01', plan({ warmup: 480, stretching: 360 }));
  await saveGymPlan(db, '2026-12-03', plan({ warmup: 600, stretching: 240 }));
  await saveGymPlan(db, '2026-12-05', plan({ warmup: 720, stretching: 300 }));
  await saveGymPlan(db, '2026-12-09', plan({ warmup: 3000, stretching: 3000 }));
  const setup = await withFreeTook(db, { warmupRoutine: 'free' }, '2026-12-09');
  assert.deepEqual((await withFreeTook(db, { warmupRoutine: 'free', stretchingRoutine: 'free' }, '2026-12-09')).freeTook, { warmup: 10, stretching: 5 });
  // Only the parts set to Free time.
  assert.deepEqual(setup.freeTook, { warmup: 10 });
  const auto = { warmupRoutine: 'auto', stretchingRoutine: 'auto' };
  assert.equal(await withFreeTook(db, auto, '2026-12-09'), auto);
  // Another user's history is not read.
  assert.equal((await withFreeTook(scopedDb(raw, 2), { warmupRoutine: 'free' }, '2026-12-09')).freeTook, undefined);
});
