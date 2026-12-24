// Generate saves the new week as one step: when anything of it cannot be saved,
// the whole old plan is there as before; a repeated request adds nothing twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saveWeek } from '../src/week-save.js';
import { confirmableGym } from '../src/routes-gym.js';
import { ensureCoachInboxTable } from '../src/coach-inbox.js';
import { storeLocalEvent, editLocalWorkout } from '../src/local-workouts.js';
import { scheduleWorkoutInIntervals, CYCLING_WORKOUTS } from '../src/workout-library.js';
import { RUNNING_WORKOUTS } from '../src/running-workouts.js';
import { writeStrengthPlanToDb, readGymPlan, saveGymPlan } from '../src/gym-plan-store.js';
import { writeStrengthPlanToIntervals } from '../src/intervals-strength.js';
import { linkPlanned } from '../src/planned-links.js';
import { shiftDate } from '../src/dashboard-shared.js';
import { localToday } from '../src/user-time.js';
import { withIdempotency, requestIdOf, keepAnswer } from '../src/idempotency.js';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';

const today = localToday(), D = [1, 2, 3, 4].map(n => shiftDate(today, n));
const [rideA, rideB, rideC] = CYCLING_WORKOUTS.filter(w => w.duration_minutes === 60), runA = RUNNING_WORKOUTS[0];
const plan = (date, planName) => ({ date, planName, rows: [['WORK', 'Bench Press', 1, 60, 8, '', '', '', '', '']] });

async function setup() {
  const raw = createD1();
  raw.sqlite.exec(`CREATE TABLE IF NOT EXISTS health_datapoints (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, source_family TEXT, data_type TEXT, external_id TEXT, sample_time TEXT, start_time TEXT, end_time TEXT, value REAL, unit TEXT, payload_json TEXT, created_at TEXT, updated_at TEXT, UNIQUE(user_id, source_family, data_type, external_id));`);
  const env = { DB: scopedDb(raw, 1), USER_ID: 1 }, db = env.DB;
  await ensureCoachInboxTable(db);
  const schedule = (w, date, extra = {}) => scheduleWorkoutInIntervals(env, db, { workoutId: w.id, date, confirm: true, ...extra });
  const old = await schedule(rideA, D[0]);
  await writeStrengthPlanToDb(db, plan(D[1], 'Old gym'));
  const gym = await writeStrengthPlanToIntervals(env, plan(D[1], 'Old gym'), { durationMinutes: 45 });
  const draft = date => raw.sqlite.prepare("INSERT INTO coach_inbox(user_id,channel,message,draft_json,status) VALUES(1,'app','',?,'draft') RETURNING id").get(JSON.stringify({ kind: 'gym_preview', minutes: 60, plan: plan(date, 'New gym') })).id;
  const save = body => saveWeek(env, body, { today, gymDraft: x => confirmableGym(env, x, {}) });
  const all = () => JSON.stringify(['local_workouts', 'workout_schedule_links', 'gym_plans', 'gym_plan_cancellations', 'coach_inbox', 'health_datapoints', 'workout_exports'].map(t => raw.sqlite.prepare('SELECT * FROM ' + t).all()));
  const events = () => raw.sqlite.prepare("SELECT id,event_json FROM local_workouts WHERE status!='deleted'").all().map(r => ({ id: r.id, ...JSON.parse(r.event_json) }));
  const live = () => events().map(e => e.start_date_local.slice(0, 10) + ' ' + e.name).sort();
  const gymOn = async date => { const p = await readGymPlan(db, date); return p.stored ? p.values[2][3] : null; };
  return { raw, env, db, schedule, draft, save, all, events, live, gymOn, old, gym,
    remove: [{ eventId: old.eventId, date: D[0] }, { eventId: 'planned:' + gym.eventId, date: D[1], gym: true }] };
}
const ride = (w, date, extra = {}) => ({ sport: 'ride', workoutId: w.id, date, environment: 'indoor', ...extra });

test('the new week replaces the old one', async () => {
  const s = await setup(), id = s.draft(D[1]);
  const r = await s.save({ add: [ride(rideB, D[0]), { sport: 'gym', date: D[1], draftId: id }, ride(rideC, D[2], { startTime: '17:30' })], remove: s.remove });
  assert.deepEqual(r, { status: 'ok', saved: 3, left: 0 });
  assert.deepEqual(s.live(), [D[0] + ' ' + rideB.name, D[1] + ' Strength — New gym', D[2] + ' ' + rideC.name].sort());
  assert.equal(await s.gymOn(D[1]), 'New gym');
  assert.ok(s.events().some(e => e.start_date_local === D[2] + 'T17:30:00'));
  assert.equal(s.raw.sqlite.prepare('SELECT status FROM coach_inbox WHERE id=?').get(id).status, 'confirmed');
  const links = s.raw.sqlite.prepare('SELECT workout_id,intervals_event_id FROM workout_schedule_links').all();
  assert.deepEqual(links.map(l => l.workout_id).sort(), [rideB.id, rideC.id].sort());
  assert.ok(links.every(l => s.events().some(e => e.id === l.intervals_event_id)));
});

test('a saved ride is the very event the library saves', async () => {
  const one = await setup(), two = await setup();
  await one.schedule(rideC, D[2], { startTime: '08:00' });
  await two.save({ add: [ride(rideC, D[2], { startTime: '08:00' })], remove: [] });
  const of = s => s.raw.sqlite.prepare("SELECT event_key,event_json,status,revision FROM local_workouts WHERE event_json LIKE ?").all('%' + D[2] + '%');
  assert.deepEqual(of(two), of(one));
});

for (const [what, bad] of [['an unknown ride', () => ride({ id: 'none' }, D[2])], ['an unknown gym', () => ({ sport: 'gym', date: D[2], draftId: 999 })], ['a gym of another day', s => ({ sport: 'gym', date: D[2], draftId: s.draft(D[3]) })]])
  test('with ' + what + ' the whole old plan stays', async () => {
    const s = await setup(), add = [ride(rideB, D[0]), { sport: 'gym', date: D[1], draftId: s.draft(D[1]) }, bad(s)], before = s.all();
    await assert.rejects(s.save({ add, remove: s.remove }));
    assert.equal(s.all(), before);
  });

test('a database failure halfway leaves the whole old plan', async () => {
  const s = await setup(), id = s.draft(D[1]), before = s.all();
  s.raw.sqlite.exec("CREATE TRIGGER broken BEFORE UPDATE ON coach_inbox BEGIN SELECT RAISE(ABORT,'disk'); END");
  await assert.rejects(s.save({ add: [ride(rideB, D[0]), { sport: 'gym', date: D[1], draftId: id }], remove: s.remove }));
  assert.equal(s.all(), before);
});

test('a workout moved or a set logged while the week is saving wins over it', async () => {
  for (const change of [
    s => editLocalWorkout(s.env, s.old.eventId, { start_date_local: D[3] + 'T00:00:00' }),
    async s => saveGymPlan(s.db, D[1], (await readGymPlan(s.db, D[1])).values.map((r, i) => i === 7 ? Object.assign([...r], { 8: 'TRUE' }) : r))
  ]) {
    const s = await setup(), id = s.draft(D[1]);
    let after;
    const batch = s.db.batch.bind(s.db);
    s.db.batch = async list => { s.db.batch = batch; await change(s); after = s.all(); return batch(list); };
    await assert.rejects(s.save({ add: [ride(rideB, D[0]), { sport: 'gym', date: D[1], draftId: id }], remove: s.remove }), /mezitím|meanwhile/);
    assert.ok(after);
    assert.equal(s.all(), after);
  }
});

test('the same workout on the same day again comes with the new time', async () => {
  const s = await setup();
  await s.save({ add: [ride(rideA, D[0], { startTime: '18:00' })], remove: s.remove.slice(0, 1) });
  assert.deepEqual(s.events().filter(e => e.type !== 'WeightTraining').map(e => e.start_date_local), [D[0] + 'T18:00:00']);
});

test('a workout that stays on the plan is not doubled', async () => {
  const s = await setup();
  await s.save({ add: [ride(rideA, D[0]), ride(rideB, D[2]), ride(rideB, D[2])], remove: [] });
  assert.equal(s.live().length, 3);
});

test('the same workout moved to another day before stays there', async () => {
  const s = await setup();
  await editLocalWorkout(s.env, s.old.eventId, { start_date_local: D[3] + 'T00:00:00' });
  await s.save({ add: [ride(rideA, D[0])], remove: [] });
  assert.deepEqual(s.live().filter(x => x.endsWith(rideA.name)), [D[0] + ' ' + rideA.name, D[3] + ' ' + rideA.name]);
});

test("a gym at a new length takes the day's place and keeps its time", async () => {
  const s = await setup();
  await s.save({ add: [{ sport: 'gym', date: D[1], draftId: s.draft(D[1]), startTime: '17:30' }], remove: s.remove.slice(1) });
  assert.equal(await s.gymOn(D[1]), 'New gym');
  const gyms = () => s.events().filter(e => e.type === 'WeightTraining').map(e => e.start_date_local);
  assert.deepEqual(gyms(), [D[1] + 'T17:30:00']);
  // Without a time, or with one that is none, the gym is at any time of the day.
  await s.save({ add: [{ sport: 'gym', date: D[1], draftId: s.draft(D[1]), startTime: 'soon' }], remove: [{ date: D[1], gym: true }] });
  assert.deepEqual(gyms(), [D[1] + 'T00:00:00']);
});

test('a started gym stays and its new one is left out', async () => {
  const s = await setup(), id = s.draft(D[1]);
  await saveGymPlan(s.db, D[1], (await readGymPlan(s.db, D[1])).values.map((r, i) => i === 7 ? Object.assign([...r], { 8: 'TRUE' }) : r));
  const r = await s.save({ add: [ride(rideB, D[0]), { sport: 'gym', date: D[1], draftId: id }], remove: s.remove });
  assert.equal(r.status, 'ok');
  assert.equal(await s.gymOn(D[1]), 'Old gym');
  assert.deepEqual(s.live(), [D[0] + ' ' + rideB.name, D[1] + ' Strength — Old gym'].sort());
});

test('a gym the calendar shows without its event goes with the event', async () => {
  const s = await setup();
  await s.save({ add: [], remove: [{ date: D[1], gym: true }] });
  assert.deepEqual(s.live(), [D[0] + ' ' + rideA.name]);
  assert.equal(await s.gymOn(D[1]), null);
  assert.ok((await readGymPlan(s.db, D[1], { includeCancelled: true })).cancelledEvent);
});

test('a gym plan nobody asked to replace is not written over', async () => {
  const s = await setup(), add = [{ sport: 'gym', date: D[1], draftId: s.draft(D[1]) }], before = s.all();
  await assert.rejects(s.save({ add, remove: [] }));
  assert.equal(s.all(), before);
});

test('a brick run starts when the ride ends and both know of each other', async () => {
  const s = await setup();
  await s.save({ add: [ride(rideB, D[2], { startTime: '08:00' }), { sport: 'run', workoutId: runA.id, date: D[2], environment: 'outdoor', after: 0 }], remove: [] });
  const [a, b] = ['Ride', 'Run'].map(t => s.events().find(e => e.type.includes(t) && e.start_date_local.startsWith(D[2])));
  assert.equal(a.next, b.id);
  assert.equal(b.after, a.id);
  assert.equal(b.start_date_local, D[2] + 'T09:05:00');
});

test('the half of a pair that stays is on its own again', async () => {
  const s = await setup(), run = await s.schedule(runA, D[0], { environment: 'outdoor' });
  await linkPlanned(s.env, { eventId: run.eventId, after: s.old.eventId });
  await s.save({ add: [], remove: s.remove.slice(0, 1) });
  const left = s.events().find(e => 'planned:' + e.id === run.eventId);
  assert.equal(left.after, undefined);
  assert.equal(JSON.parse(s.raw.sqlite.prepare('SELECT payload_json FROM health_datapoints WHERE external_id=?').get(run.eventId).payload_json).after, undefined);
});

test('what changed goes out afterwards: the old workout first', async () => {
  const s = await setup(), jobs = [], sent = [];
  await saveWeek(s.env, { add: [ride(rideB, D[0])], remove: s.remove.slice(0, 1) }, { today, gymDraft: null, later: p => jobs.push(p), sync: async (_env, id) => sent.push(id) });
  await Promise.all(jobs);
  assert.equal('planned:' + sent[0], s.old.eventId);
  assert.equal(sent.length, 2);
});

test('an old workout only Intervals.icu holds goes there, a failure is told', async () => {
  const s = await setup();
  s.raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,payload_json) VALUES(1,'intervals','planned-workout','planned:123',?,'{\"type\":\"Ride\"}')").run(D[0] + 'T00:00:00');
  const r = await saveWeek(s.env, { add: [ride(rideB, D[0])], remove: [{ eventId: 'planned:123', date: D[0] }] }, { today, gymDraft: null, removeImported: async () => { throw new Error('down'); } });
  assert.deepEqual(r, { status: 'ok', saved: 1, left: 1 });
});

test('only days from today and a sane size are taken', async () => {
  const s = await setup();
  await assert.rejects(s.save({ add: [ride(rideB, shiftDate(today, -1))], remove: [] }));
  await assert.rejects(s.save({ add: Array(40).fill(ride(rideB, D[0])), remove: [] }));
  await assert.rejects(s.save({ add: [{ sport: 'chess', date: D[0] }], remove: [] }));
});

const ticked = async (s, date) => (await readGymPlan(s.db, date)).values.map((r, i) => i === 7 ? Object.assign([...r], { 8: 'TRUE' }) : r);

test('a set logged between any two reads of the save is never lost', async () => {
  for (let at = 1; at < 60; at++) {
    const s = await setup(), id = s.draft(D[1]), values = JSON.stringify(await ticked(s, D[1]));
    let n = 0;
    const prepare = s.db.prepare.bind(s.db);
    s.db.prepare = sql => { if (++n === at) s.raw.sqlite.prepare('UPDATE gym_plans SET values_json=? WHERE workout_date=?').run(values, D[1]); return prepare(sql); };
    await s.save({ add: [{ sport: 'gym', date: D[1], draftId: id }], remove: s.remove }).catch(() => {});
    s.db.prepare = prepare;
    // Logged only after the week was already in: the new plan had won before.
    if (await s.gymOn(D[1]) !== 'Old gym') assert.equal(s.raw.sqlite.prepare('SELECT status FROM coach_inbox WHERE id=?').get(id).status, 'confirmed');
    const kept = s.raw.sqlite.prepare('SELECT values_json FROM gym_plans WHERE workout_date=?').get(D[1]).values_json;
    if (n >= at) assert.equal(kept, values, 'at read ' + at);
  }
});

test('a gym event sent without its mark is a gym all the same', async () => {
  const s = await setup(), remove = [{ eventId: 'planned:' + s.gym.eventId, date: D[1] }];
  await saveGymPlan(s.db, D[1], await ticked(s, D[1]));
  await s.save({ add: [], remove });
  assert.equal(s.live().length, 2);
  const t = await setup();
  await t.save({ add: [], remove: [{ eventId: 'planned:' + t.gym.eventId, date: D[1] }] });
  assert.equal(await t.gymOn(D[1]), null);
});

test('a workout moved since the app read the calendar stays', async () => {
  const s = await setup();
  await editLocalWorkout(s.env, s.old.eventId, { start_date_local: D[3] + 'T00:00:00' });
  const before = s.all();
  await assert.rejects(s.save({ add: [ride(rideB, D[0])], remove: s.remove.slice(0, 1) }), /mezitím|meanwhile/);
  assert.equal(s.all(), before);
});

test('a workout done already is not planned again', async () => {
  const s = await setup();
  s.raw.sqlite.exec("UPDATE local_workouts SET status='completed' WHERE event_key LIKE 'pfd-library%'");
  assert.equal((await s.save({ add: [ride(rideA, D[0])], remove: [] })).saved, 0);
  assert.equal(s.live().length, 2);
});

test('a cancelled gym whose event stayed makes way for the new one', async () => {
  const s = await setup();
  s.raw.sqlite.prepare('INSERT INTO gym_plan_cancellations(user_id,workout_date) VALUES(1,?)').run(D[1]);
  assert.equal((await s.save({ add: [{ sport: 'gym', date: D[1], draftId: s.draft(D[1]) }], remove: [] })).saved, 1);
  assert.equal(await s.gymOn(D[1]), 'New gym');
  assert.deepEqual(s.live(), [D[0] + ' ' + rideA.name, D[1] + ' Strength — New gym'].sort());
});

test('a repeated request gets the first answer, also when that one got lost after the save', async () => {
  const s = await setup(), url = new URL('https://x/app/api/coach/week-save');
  const body = { requestId: 'week-save-0001', add: [ride(rideB, D[0]), { sport: 'gym', date: D[1], draftId: s.draft(D[1]) }], remove: s.remove };
  const send = lost => withIdempotency(new Request(url, { method: 'POST', body: JSON.stringify(body) }), s.env, url, async r => {
    const b = await r.json(), answer = await saveWeek(s.env, b, { today, gymDraft: x => confirmableGym(s.env, x, {}), done: a => keepAnswer(s.db, url.pathname, requestIdOf(b), a) });
    return lost ? Response.json({ message: 'lost' }, { status: 409 }) : Response.json(answer);
  });
  const first = await send(true);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { status: 'ok', saved: 2, left: 0 });
  const after = s.all(), again = await send(false);
  assert.deepEqual(await again.json(), { status: 'ok', saved: 2, left: 0 });
  assert.equal(s.all(), after);
});

test('a gym day saved as the rules built it waits for the coach\'s morning suggestion, one with other exercises does not', async () => {
  const s = await setup();
  s.env.COACH_FIRST_GYM = 'true';
  const other = [['WORK', 'Leg Press', 1, 60, 8, '', '', '', '', '']];
  await s.save({ add: [{ sport: 'gym', date: D[1], draftId: s.draft(D[1]), rows: plan(D[1]).rows }, { sport: 'gym', date: D[2], draftId: s.draft(D[2]), rows: other }], remove: s.remove });
  const marks = s.raw.sqlite.prepare('SELECT workout_date,source_json FROM gym_coach_pending').all();
  assert.deepEqual(marks.map(m => m.workout_date), [D[1]]);
  assert.deepEqual(JSON.parse(marks[0].source_json), (await readGymPlan(s.db, D[1])).values);
});

test('a morning mark that cannot be written does not fail the saved week', async () => {
  const s = await setup();
  s.env.COACH_FIRST_GYM = 'true';
  s.raw.sqlite.exec('CREATE TABLE gym_coach_pending (broken TEXT)');
  assert.equal((await s.save({ add: [{ sport: 'gym', date: D[1], draftId: s.draft(D[1]) }], remove: s.remove })).saved, 1);
  assert.equal(await s.gymOn(D[1]), 'New gym');
});
