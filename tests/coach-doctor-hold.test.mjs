// After warning signs from the chest or heart the coach waits for a doctor's yes:
// the memory that says so must hold on the following days, whatever else runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { waitsForDoctor, checkDays } from '../src/pain-words.js';
import { doctorHold, statusCheck, memoryCheck, updateAthleteState, getAthleteState, memoryList } from '../src/athlete-state.js';
import { nightChanges } from '../src/coach-notes.js';
import { validateCoachActions } from '../src/coach-actions.js';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';

const CS = 'Čeká na souhlas lékaře s tréninkem: píchání na hrudi při sweet spotu', EN = "Waiting for a doctor's OK to train: fainted on a run";
const date = '2026-10-14';

test('only a memory that starts with the words waits; an older chest memory does not', () => {
  for (const t of [CS, EN, EN.replace("'", '’')]) assert.ok(waitsForDoctor(t), t);
  for (const t of ['Píchání na hrudi při sweet spotu', 'Lékař mi dovolil trénovat', 'Chest pain on intervals', '']) assert.equal(waitsForDoctor(t), false, t);
  assert.equal(checkDays(EN), null);
  assert.ok(doctorHold({ memories: ['Kolo ráno', CS] }));
  assert.equal(doctorHold({ memories: ['Píchání na hrudi při sweet spotu'] }), false);
  assert.equal(doctorHold({ memories: [CS], memoryOff: true }), false);
});

test('saved as Health, nobody asks whether it is better and the way back is not offered', async () => {
  const db = scopedDb(createD1(), 1);
  await updateAthleteState(db, { memory: EN }, { date });
  const state = await getAthleteState(db, { date });
  assert.equal(memoryList(state)[0].group, 'health');
  assert.equal(memoryCheck(state, '2026-11-30'), null);
  const sick = { status: 'sick', statusUntil: null, changedAt: date + 'T08:00:00.000Z', dismissed: [] };
  assert.ok(statusCheck({ ...sick, memories: ['Kolo ráno'] }, '2026-10-17'));
  assert.equal(statusCheck({ ...sick, memories: [CS] }, '2026-10-17'), null);
});

test('the night does not rewrite, retire or forget it', () => {
  assert.deepEqual(nightChanges({ save: [], update: [{ from: CS, to: 'Píchání na hrudi', group: 'health' }], past: [CS, 'A'], forget: [CS] }, [CS, 'A']), { save: [], update: [], past: ['A'], forget: [] });
});

test('no training card until the athlete speaks of the doctor; rest and status cards pass', () => {
  const day = '2026-10-15', week = [{ date, planned: [{ id: 'planned:1', name: 'VO2max 5×4', type: 'Ride', durationHours: 1 }], completed: [] }, { date: day, planned: [], completed: [] }];
  const cards = (userMessage, preferenceMemory) => validateCoachActions([
    { type: 'workout', date: day, sport: 'ride', kind: 'recovery', minutes: 45, reason: 'Lehce.' },
    { type: 'rest', eventId: 'planned:1', date, reason: 'Volno.' },
    { type: 'status', status: 'on_break', reason: 'Plán počká.' }], { userMessage, preferenceMemory, week, conversation: [], athleteState: 'active' }, date, { userInitiated: true }).map(a => a.type);
  const ask = 'Už je to dobrý, dej mi na zítra lehké kolo.';
  assert.ok(cards(ask, []).includes('workout'), 'without the memory the ride passes');
  const held = cards(ask, [CS]);
  assert.ok(!held.includes('workout'));
  assert.ok(held.includes('rest') && held.includes('status'));
  assert.ok(cards('Lékař mě vyšetřil a můžu trénovat, dej mi na zítra lehké kolo.', [CS]).includes('workout'));
});
