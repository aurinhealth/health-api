// "Save to Training" under the Sunday message and its Undo (coach-sunday-week.js):
// neither takes away a workout the athlete has done or started.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openWeekDays, clearDraftWeek, undoDraftWeek } from '../src/coach-sunday-week.js';
import { scheduleWorkoutInIntervals, ensureTrainingTables, CYCLING_WORKOUTS } from '../src/workout-library.js';
import { writeStrengthPlanToDb, readGymPlan, saveGymPlan, cancelGymPlan } from '../src/gym-plan-store.js';
import { writeStrengthPlanToIntervals } from '../src/intervals-strength.js';
import { completeLocalWorkout, editLocalWorkout, localWorkout, storeLocalEvent } from '../src/local-workouts.js';
import { gymRunning } from '../src/plan-context.js';
import { shiftDate } from '../src/dashboard-shared.js';
import { localToday } from '../src/user-time.js';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';

// The week began yesterday: one day of it is over.
const today = localToday(), yesterday = shiftDate(today, -1), D = [1, 2, 3].map(n => shiftDate(today, n));
const draft = { weekStart: yesterday };
const [rideA, rideB] = CYCLING_WORKOUTS.filter(w => w.duration_minutes === 60);
const plan = (date, planName) => ({ date, planName, rows: [['WORK', 'Bench Press', 1, 60, 8, '', '', '', '', '']] });

async function setup() {
  const raw = createD1();
  raw.sqlite.exec(`CREATE TABLE IF NOT EXISTS health_datapoints (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, source_family TEXT, data_type TEXT, external_id TEXT, sample_time TEXT, start_time TEXT, end_time TEXT, value REAL, unit TEXT, payload_json TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, record_role TEXT, matched_activity_id TEXT, match_confidence REAL, UNIQUE(user_id,source_family,data_type,external_id))`);
  const env = { DB: scopedDb(raw, 1), USER_ID: 1 }, db = env.DB;
  await ensureTrainingTables(db);
  const ride = async (w, date) => (await scheduleWorkoutInIntervals(env, db, { workoutId: w.id, date, confirm: true })).eventId;
  const gym = async (date, name, startTime = '18:00') => {
    await writeStrengthPlanToDb(db, plan(date, name));
    return 'planned:' + (await writeStrengthPlanToIntervals(env, plan(date, name), { durationMinutes: 45, startTime })).eventId;
  };
  const log = async date => { const { values } = await readGymPlan(db, date); values[7][9] = 'TRUE'; values[7][5] = '60'; await saveGymPlan(db, date, values); };
  const gymOn = async date => { const p = await readGymPlan(db, date); return p.stored && !p.cancelled ? p.values[2][3] : null; };
  const status = async id => (await localWorkout(db, id.replace('planned:', ''))).status;
  const clear = async () => { const backups = [], open = await openWeekDays(db, draft, today); await clearDraftWeek(env, open, backups); return { backups, open }; };
  const undo = backups => undoDraftWeek(env, backups, today);
  const live = () => raw.sqlite.prepare("SELECT event_json FROM local_workouts WHERE status!='deleted'").all().map(r => JSON.parse(r.event_json)).map(e => e.start_date_local.slice(0, 16) + ' ' + e.name).sort();
  return { raw, env, db, ride, gym, log, gymOn, status, clear, undo, live };
}

test('a gym with a set logged and the days gone by stay when the week is saved', async () => {
  const s = await setup();
  const past = await s.ride(rideA, yesterday), pastGym = await s.gym(yesterday, 'Past gym');
  const done = await s.gym(today, 'Started gym'), next = await s.gym(D[0], 'Old gym'), ride = await s.ride(rideA, D[1]);
  await s.log(today);
  const { backups, open } = await s.clear();
  assert.deepEqual([...open.started], [today]);
  assert.equal(open.dates.includes(yesterday), false);
  assert.equal(await s.gymOn(yesterday), 'Past gym');
  assert.equal(await s.gymOn(today), 'Started gym');
  for (const id of [past, pastGym, done]) assert.equal(await s.status(id), 'scheduled');
  assert.equal(await s.gymOn(D[0]), null);
  for (const id of [next, ride]) assert.equal(await s.status(id), 'deleted');
  assert.deepEqual([...new Set(backups.map(b => b.date))], [D[0], D[1]]);
});

test('a set logged after the week was read is not lost', async () => {
  const s = await setup(), id = await s.gym(today, 'Gym');
  const open = await openWeekDays(s.db, draft, today), backups = [];
  assert.equal(open.started.size, 0);
  await s.log(today);
  await clearDraftWeek(s.env, open, backups);
  assert.equal(await s.gymOn(today), 'Gym');
  assert.equal(await s.status(id), 'scheduled');
  assert.ok(open.started.has(today));
  assert.deepEqual(backups, []);
});

test('Undo puts the old week back with its times', async () => {
  const s = await setup();
  await s.gym(D[0], 'Old gym', '17:30');
  const before = s.live(), ride = await s.ride(rideA, D[1]);
  const { backups } = await s.clear();
  backups.push({ date: D[0], newEventId: await s.ride(rideB, D[0]) }, { date: D[1], gymDate: D[1], newEventId: await s.gym(D[1], 'New gym') });
  assert.deepEqual(await s.undo(backups), []);
  assert.equal(await s.gymOn(D[0]), 'Old gym');
  assert.equal(await s.gymOn(D[1]), null);
  assert.deepEqual(s.live().filter(x => x.includes('Strength')), before);
  assert.equal(await s.status(ride), 'scheduled');
  assert.equal(await s.status(backups.at(-2).newEventId), 'deleted');
});

test('Undo leaves what was trained since the save', async () => {
  const s = await setup();
  await s.gym(today, 'Old gym');
  const { backups } = await s.clear();
  const gym = await s.gym(today, 'New gym'), ride = await s.ride(rideB, D[1]), moved = await s.gym(D[0], 'Moved gym');
  backups.push({ date: today, gymDate: today, newEventId: gym }, { date: D[1], newEventId: ride }, { date: D[0], gymDate: D[0], newEventId: moved });
  await s.log(today);
  await completeLocalWorkout(s.db, ride.replace('planned:', ''), { minutes: 60, rpe: 5 });
  // Moved to another day and started there.
  await editLocalWorkout(s.env, moved.replace('planned:', ''), { start_date_local: D[2] + 'T18:00:00' });
  await writeStrengthPlanToDb(s.db, plan(D[2], 'Moved gym'));
  await s.log(D[2]);
  assert.deepEqual(await s.undo(backups), []);
  assert.equal(await s.gymOn(today), 'New gym');
  assert.equal(await s.status(gym), 'scheduled');
  assert.equal(await s.status(ride), 'completed');
  assert.equal(await s.status(moved), 'scheduled');
  assert.equal(await s.gymOn(D[2]), 'Moved gym');
});

test('what Undo could not put back waits for the next tap', async () => {
  const s = await setup();
  await s.gym(D[0], 'Old gym');
  const { backups } = await s.clear();
  const prepare = s.db.prepare.bind(s.db);
  s.db.prepare = sql => { if (/INSERT INTO local_workouts/.test(sql)) throw new Error('offline'); return prepare(sql); };
  const left = await s.undo(backups);
  s.db.prepare = prepare;
  assert.equal(left.length, 1);
  // The draft keeps its backups as JSON between the taps.
  assert.deepEqual(await s.undo(JSON.parse(JSON.stringify(left))), []);
  assert.equal(await s.gymOn(D[0]), 'Old gym');
});

test('a week that is over is neither saved nor undone', async () => {
  const s = await setup();
  await assert.rejects(openWeekDays(s.db, { weekStart: shiftDate(today, -7) }, today));
  await assert.rejects(s.undo([{ date: yesterday, newEventId: await s.ride(rideA, yesterday) }]));
});

test('a gym open in the app without a set yet stays through a save and an Undo', async () => {
  const s = await setup(), open = async date => { const { values } = await readGymPlan(s.db, date); values[5] = [values[5]?.[0] || '', new Date().toISOString()]; await saveGymPlan(s.db, date, values); return values; };
  const id = await s.gym(today, 'Open gym');
  const values = await open(today);
  assert.equal(gymRunning(values), true);
  const { backups } = await s.clear();
  assert.deepEqual(backups, []);
  await s.undo([{ date: today, gymDate: today, newEventId: id }]);
  assert.equal(await s.gymOn(today), 'Open gym');
  assert.equal(await s.status(id), 'scheduled');
});

test('a ride done from the watch stays: only its link says it is done', async () => {
  const s = await setup(), id = await s.ride(rideA, today);
  s.raw.sqlite.prepare("UPDATE workout_schedule_links SET status='completed'").run();
  assert.deepEqual((await s.clear()).backups, []);
  await s.undo([{ date: today, newEventId: id }]);
  assert.equal(await s.status(id), 'scheduled');
});

test('sets kept under a cancelled gym are not written over', async () => {
  const s = await setup();
  await s.gym(today, 'Kept sets');
  await s.log(today);
  await cancelGymPlan(s.db, today);
  assert.ok((await s.clear()).open.started.has(today));
});

test('a new gym moved and started on a day gone by or another day stays', async () => {
  const s = await setup(), id = await s.gym(D[0], 'New gym');
  await editLocalWorkout(s.env, id.replace('planned:', ''), { start_date_local: yesterday + 'T18:00:00' });
  await writeStrengthPlanToDb(s.db, plan(yesterday, 'New gym'));
  await s.log(yesterday);
  await s.undo([{ date: D[0], gymDate: D[0], newEventId: id }]);
  assert.equal(await s.gymOn(yesterday), 'New gym');
  assert.equal(await s.status(id), 'scheduled');
});

test('a new gym moved but not started goes, and both old gyms are back once', async () => {
  const s = await setup();
  await s.gym(D[0], 'Old one', '07:00'); await s.gym(D[1], 'Old two', '08:00');
  const before = s.live(), { backups } = await s.clear();
  const id = await s.gym(D[0], 'New gym');
  backups.push({ date: D[0], gymDate: D[0], newEventId: id });
  await editLocalWorkout(s.env, id.replace('planned:', ''), { start_date_local: D[1] + 'T18:00:00' });
  assert.deepEqual(await s.undo(backups), []);
  assert.deepEqual(s.live(), before);
  assert.equal(await s.gymOn(D[0]), 'Old one');
  assert.equal(await s.gymOn(D[1]), 'Old two');
});

test('a gym with sets that an older save took comes back, also on a day gone by', async () => {
  const s = await setup();
  await s.gym(yesterday, 'Trained gym');
  await s.log(yesterday);
  const { values } = await readGymPlan(s.db, yesterday);
  await cancelGymPlan(s.db, yesterday);
  const backups = [{ date: yesterday, oldGymValues: values }];
  assert.deepEqual(await s.undo(backups), []);
  assert.equal(await s.gymOn(yesterday), 'Trained gym');
  // Written over by a new gym nobody started.
  const id = await s.gym(yesterday, 'New gym');
  assert.deepEqual(await s.undo([...backups, { date: yesterday, gymDate: yesterday, newEventId: id }]), []);
  assert.equal(await s.gymOn(yesterday), 'Trained gym');
});

test('a gym finished in the app without a set ticked stays', async () => {
  const s = await setup();
  await s.gym(today, 'Finished gym');
  const { values } = await readGymPlan(s.db, today), end = Date.now() - 60000;
  values[5] = ['', new Date(end - 30 * 60000).toISOString(), new Date(end).toISOString(), '30'];
  await saveGymPlan(s.db, today, values);
  assert.deepEqual((await s.clear()).backups, []);
  assert.equal(await s.gymOn(today), 'Finished gym');
});

test('a second Undo never takes the old gym the first one put back', async () => {
  const s = await setup();
  await s.gym(D[0], 'Old one', '07:00'); await s.gym(D[1], 'Old two', '08:00');
  const before = s.live(), { backups } = await s.clear();
  const id = await s.gym(D[0], 'New gym');
  backups.push({ date: D[0], gymDate: D[0], newEventId: id });
  await editLocalWorkout(s.env, id.replace('planned:', ''), { start_date_local: D[1] + 'T18:00:00' });
  const batch = s.db.batch.bind(s.db);
  let failed = false;
  s.db.batch = list => { if (!failed) { failed = true; throw new Error('offline'); } return batch(list); };
  const left = await s.undo(backups);
  assert.equal(failed, true);
  assert.deepEqual([...new Set(left.map(b => b.date))].sort(), [D[0], D[1]]);
  assert.deepEqual(await s.undo(JSON.parse(JSON.stringify(left))), []);
  assert.deepEqual(s.live(), before);
  assert.equal(await s.gymOn(D[1]), 'Old two');
});

test('a new ride moved ahead from a day gone by goes with the Undo', async () => {
  const s = await setup(), id = await s.ride(rideB, yesterday);
  await editLocalWorkout(s.env, id.replace('planned:', ''), { start_date_local: D[0] + 'T00:00:00' });
  assert.deepEqual(await s.undo([{ date: yesterday, newEventId: id }]), []);
  assert.equal(await s.status(id), 'deleted');
});

test('the same ride saved again and moved comes back on its old day and time', async () => {
  const s = await setup(), old = await s.ride(rideA, D[0]);
  await editLocalWorkout(s.env, old.replace('planned:', ''), { start_date_local: D[0] + 'T17:30:00' });
  const before = s.live(), { backups } = await s.clear(), id = await s.ride(rideA, D[0]);
  backups.push({ date: D[0], newEventId: id });
  await editLocalWorkout(s.env, id.replace('planned:', ''), { start_date_local: D[2] + 'T00:00:00' });
  assert.deepEqual(await s.undo(backups), []);
  assert.deepEqual(s.live(), before);
});

test('the same ride saved again and moved to a day gone by stays there', async () => {
  const s = await setup();
  await s.ride(rideA, D[0]);
  const { backups } = await s.clear(), id = await s.ride(rideA, D[0]);
  backups.push({ date: D[0], newEventId: id });
  await editLocalWorkout(s.env, id.replace('planned:', ''), { start_date_local: yesterday + 'T00:00:00' });
  const before = s.live();
  await s.undo(backups);
  assert.deepEqual(s.live(), before);
});

test('a repeated Undo leaves a gym logged since the first tap', async () => {
  const s = await setup();
  await s.gym(today, 'Own gym');
  await s.log(today);
  await s.undo([{ date: today, gymDate: today, newEventId: null, newGym: true }]);
  assert.equal(await s.gymOn(today), 'Own gym');
});

const bodyPump = (s, date, time = '12:00') => storeLocalEvent(s.db, { name: 'BodyPump', type: 'WeightTraining', moving_time: 3600, start_date_local: `${date}T${time}:00` }, { key: 'manual:' + date });

for (const older of [false, true]) test('a class planned by hand next to the gym comes back too' + (older ? ', from an older backup' : ''), async () => {
  const s = await setup();
  await s.gym(D[0], 'Old gym', '18:00');
  await bodyPump(s, D[0]);
  const before = s.live(), { backups } = await s.clear();
  assert.deepEqual(s.live(), []);
  if (older) backups.forEach(b => { delete b.oldGymEventId; delete b.start; });
  backups.push({ date: D[0], gymDate: D[0], newEventId: await s.gym(D[0], 'New gym', '07:00') });
  assert.deepEqual(await s.undo(backups), []);
  assert.deepEqual(s.live(), before);
  assert.equal(await s.gymOn(D[0]), 'Old gym');
});

test('the class comes back also when the new gym of that day was trained', async () => {
  const s = await setup();
  await s.gym(today, 'Old gym');
  await bodyPump(s, today);
  const { backups } = await s.clear();
  backups.push({ date: today, gymDate: today, newEventId: await s.gym(today, 'New gym') });
  await s.log(today);
  await s.undo(backups);
  assert.equal(await s.gymOn(today), 'New gym');
  assert.deepEqual(s.live().map(x => x.slice(17)), ['BodyPump', 'Strength — New gym']);
});

test('a gym moved to a day with its own comes back next to it', async () => {
  const s = await setup();
  await s.gym(D[1], 'Own gym', '18:00');
  const moved = await s.gym(D[0], 'Moved gym', '07:00');
  await editLocalWorkout(s.env, moved.replace('planned:', ''), { start_date_local: D[1] + 'T07:00:00' });
  const before = s.live(), { backups } = await s.clear();
  assert.equal(before.length, 2);
  await s.undo(backups);
  assert.deepEqual(s.live(), before);
});
