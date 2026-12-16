import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';
import { withLang } from '../src/lang.js';
import { mobilityPlan, movementGuide, routineMoves } from '../src/stretching.js';
import { recoveryRoutine, describeRecovery, addRecovery, listRecovery, updateRecovery } from '../src/recovery-plan.js';
import { recoveryToday } from '../src/recovery-today.js';
import { savePick } from '../src/coach-pick.js';

const date = '2026-12-16';
const list = db => listRecovery(db, { from: date, to: date });
function guide(item) {
  assert.ok(item.steps?.length >= 2 && item.steps.every(s => s.trim()), item.name);
  assert.ok(item.photos?.length === 2 || /^[\w-]{11}$/.test(item.video || ''), item.name);
  assert.ok(item.seconds > 0 && (!item.sides || item.seconds % 2 === 0), item.name);
}

test('recovery and mobility have instructions, a demo and exact time for both sides', () => {
  for (const lang of ['cs', 'en']) withLang(lang, () => {
    const seen = new Set();
    for (const sport of ['ride','run','swim','gym',null]) {
      const row = describeRecovery(recoveryRoutine({ sport, focus: 'Push-up' }));
      for (const item of row.items) {
        guide(item);
        seen.add(item.key);
      }
    }
    assert.equal(seen.size, 12);
    for (const area of ['full','upper','lower','back']) for (const minutes of [5,10,15,20,30]) {
      const r = describeRecovery(mobilityPlan(area, minutes));
      assert.equal(r.minutes, minutes);
      assert.equal(new Set(r.items.map(i => i.key)).size, r.items.length);
      r.items.forEach(guide);
    }
  });
  assert.throws(() => mobilityPlan('unknown', 5));
  assert.throws(() => mobilityPlan('full', 0));
  for (const m of Object.values(routineMoves()).flat()) {
    const local = lang => withLang(lang, () => movementGuide(m.id).steps);
    assert.ok(local('cs').length >= 2 && local('en').length >= 2, m.id);
    assert.notDeepEqual(local('cs'), local('en'), m.id);
  }
});

test('changing a coach choice keeps a manual routine and removes only its own pending items', async () => {
  const db = scopedDb(createD1(), 8);
  const own = await addRecovery(db, { date, sport: 'swim' });
  await savePick(db, 8, { date, kind: 'rest' });
  assert.equal((await list(db)).length, 2);
  await savePick(db, 8, { date, kind: 'skip' });
  assert.deepEqual((await list(db)).map(r => r.id), [own.id]);
  await updateRecovery(db, own.id, { remove: true });
  for (const [evening, count] of [[null, 2], ['wind-down', 1], ['bed', 0]]) {
    await savePick(db, 8, { date, kind: 'rest', evening });
    assert.equal((await list(db)).length, count);
  }
});

test('scheduled mobility works without prior training, completion and retries respect user and session', async () => {
  const raw = createD1(), db = scopedDb(raw, 1), other = scopedDb(raw, 2);
  const mobility = mobilityPlan('back', 5);
  const r = await addRecovery(db, { date, mobility, source: 'schedule', token: 'planned1' });
  await addRecovery(db, { date, mobility: mobilityPlan('full', 20), source: 'schedule', token: 'planned2' });
  assert.equal(recoveryToday({ date, saved: await list(db) }).items[0].routine.minutes, 5);
  await updateRecovery(other, r.id, { done: true });
  assert.equal((await list(db))[0].done, false);
  await updateRecovery(db, r.id, { done: true });
  assert.equal(recoveryToday({ date, saved: await list(db) }), null);
  for (const token of ['session1', 'session1', 'session2']) await addRecovery(db, { date, mobility, done: true, token });
  for (let i=0;i<2;i++) await addRecovery(db, { date, sport: 'gym', done: true });
  assert.equal((await list(db)).length, 4);
  assert.deepEqual(await list(other), []);
});
