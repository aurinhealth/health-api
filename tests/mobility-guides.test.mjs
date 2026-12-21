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
      const row = describeRecovery(recoveryRoutine({ sport, focus: 'Push-Up' }));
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
  // Without a token (older apps) two finished stretches are two, never one lost.
  for (let i=0;i<2;i++) await addRecovery(db, { date, sport: 'gym', done: true });
  assert.equal((await list(db)).length, 5);
  assert.deepEqual(await list(other), []);
});

import { mobilityChoice } from '../src/recovery-today.js';
import { buildToday } from '../src/app-today.js';
import { strengthDay } from '../src/coach-assistant.js';
import { normalizeProfile } from '../src/energy-profile.js';

const mobility = { mode: 'auto', days: [3], minutes: 20 };
const base = { date, mobility, today: [{ status: 'done', sport: 'gym', date, title: 'Legs' }],
  gym: { [date]: { done: { 'Push-Up': 5, 'Bodyweight Squat': 2 }, exercises: ['Bodyweight Squat'] } } };

test('actual sets override the planned body part, fatigue and all upcoming sessions cap the duration', () => {
  assert.equal(mobilityChoice(base).area, 'upper');
  assert.equal(mobilityChoice(base).minutes, 20);
  assert.equal(mobilityChoice({ ...base, tired: true }).minutes, 5);
  assert.equal(mobilityChoice({ ...base, zone: 'red' }).minutes, 5);
  assert.equal(mobilityChoice({ ...base, tomorrow: [{sport:'ride',title:'Easy'}, {sport:'run',title:'Intervals 5x4'}] }).minutes, 10);
  for (const [sport, area] of [['ride','lower'],['run','lower'],['swim','upper']]) {
    const pick = mobilityChoice({ date, yesterday: [{ sport, minutes: 95, status:'done' }] });
    assert.equal(pick.area, area);
    assert.equal(pick.automatic, false);
  }
  assert.equal(strengthDay({ readiness: { status: 'red' } }).recommendation.session.focus, null);
  assert.equal(strengthDay({ readiness: { status: 'red' } }).recommendation.session.durationMinutes, 5);
});

test('weekly planning is opt-in and yields to existing sessions, illness, injury and skipping', () => {
  assert.deepEqual(normalizeProfile({ mobility }).mobility, mobility);
  for (const input of [{}, {mode:'auto', days:[]}, {mode:'auto', days:[8]}, {mode:'auto', days:[4]}, {mode:'manual'}]) {
    assert.equal(recoveryToday({ date, mobility: input }), null);
  }
  for (const override of [{blocked:true}, {skipped:true}, {saved:[{kind:'stretch',done:true}]},
    {saved:[{kind:'mobility',done:true}]}, {mobility:{mode:'manual'}}]) {
    assert.equal(mobilityChoice({...base,...override}), null);
  }
  const plan = opts => buildToday({ date, hour: 10, recovery:{}, profile:{mobility}, ...opts }).plan.filter(r=>r.recovery==='mobility');
  assert.equal(plan({}).length,1);
  assert.equal(plan({checkin:'tired'})[0].detail,'5 min');
  assert.equal(plan({morning:{athleteState:'injured'}}).length,0);
  assert.equal(plan({checkin:'sick'}).length,0);
  assert.equal(plan({profile:{mobility,mobilitySkip:date}}).length,0);
  assert.equal(plan({recovery:{saved:[{kind:'mobility',date,done:true,title:'Mobility',items:[],minutes:5}]}}).length,1);
});
