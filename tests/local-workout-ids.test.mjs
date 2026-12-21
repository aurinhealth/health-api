// A planned workout added again keeps the others: one moved to another day is not
// overwritten by the same workout on its first day, and one deleted and added again
// reaches Intervals.icu as a new event (the old one is gone there).
import test from 'node:test';
import assert from 'node:assert/strict';
import { storeLocalEvent, editLocalWorkout, syncIntervalsWorkout, gymEventOn } from '../src/local-workouts.js';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';

const D = ['2027-02-01', '2027-02-02'];
const ride = date => ({ external_id: 'pfd-library:a:' + date, type: 'VirtualRide', name: 'A', start_date_local: date + 'T00:00:00', moving_time: 3600 });
const gym = (date, name) => ({ external_id: 'health-strength-' + date, type: 'WeightTraining', name, start_date_local: date + 'T00:00:00', moving_time: 3600 });

function setup({ connected = false } = {}) {
  const raw = createD1();
  raw.sqlite.exec(`CREATE TABLE IF NOT EXISTS health_datapoints (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, source_family TEXT, data_type TEXT, external_id TEXT, sample_time TEXT, start_time TEXT, end_time TEXT, value REAL, unit TEXT, payload_json TEXT, created_at TEXT, updated_at TEXT, UNIQUE(user_id, source_family, data_type, external_id));
    CREATE TABLE IF NOT EXISTS workout_schedule_links (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, workout_id TEXT, scheduled_date TEXT, environment TEXT, intervals_external_id TEXT, intervals_event_id TEXT, status TEXT);`);
  const env = { DB: scopedDb(raw, 1), USER_ID: 1, ...(connected ? { INTERVALS_API_KEY: 'k' } : {}) };
  const link = id => raw.sqlite.prepare("INSERT INTO workout_schedule_links(user_id,workout_id,intervals_event_id) VALUES(1,'a',?)").run(id);
  const live = () => raw.sqlite.prepare("SELECT event_json FROM local_workouts WHERE status='scheduled'").all().map(r => { const e = JSON.parse(r.event_json); return e.start_date_local.slice(0, 10) + ' ' + e.name; }).sort();
  const calendar = () => raw.sqlite.prepare("SELECT start_time FROM health_datapoints WHERE data_type='planned-workout'").all().map(r => r.start_time.slice(0, 10)).sort();
  // Intervals.icu: ids go up, a deleted event answers 404.
  const events = new Map(); let next = 100;
  const fetchImpl = async (url, { method = 'GET', body } = {}) => {
    const id = url.match(/events\/(\d+)$/)?.[1];
    if (method === 'POST') { const e = JSON.parse(body)[0]; const same = [...events].find(([, v]) => v.external_id === e.external_id)?.[0] || String(next++); events.set(same, e); return Response.json([{ ...e, id: same }]); }
    if (id && !events.has(id)) return new Response('', { status: 404 });
    if (method === 'DELETE') { events.delete(id); return new Response(''); }
    if (method === 'PUT') { events.set(id, JSON.parse(body)); return Response.json({ id }); }
    return Response.json([...events].map(([k, v]) => ({ ...v, id: k })));
  };
  return { raw, env, link, live, calendar, events, fetchImpl };
}

test('the same workout on the day an earlier one was moved from: both are planned', async () => {
  const s = setup(), first = await storeLocalEvent(s.env.DB, ride(D[0]));
  s.link(first.id);
  await editLocalWorkout(s.env, first.id, { start_date_local: D[1] + 'T00:00:00' });
  const second = await storeLocalEvent(s.env.DB, ride(D[0]));
  assert.notEqual(second.id, first.id);
  assert.equal(second.existing, false);
  assert.deepEqual(s.live(), [D[0] + ' A', D[1] + ' A']);
  assert.deepEqual(s.calendar(), D);
});

test('a new gym on the day an earlier one was moved from: both are planned', async () => {
  const s = setup(), first = await storeLocalEvent(s.env.DB, gym(D[0], 'Legs'));
  await editLocalWorkout(s.env, first.id, { start_date_local: D[1] + 'T00:00:00' });
  await storeLocalEvent(s.env.DB, gym(D[0], 'Push'));
  assert.deepEqual(s.live(), [D[0] + ' Push', D[1] + ' Legs']);
  // Written again, the day's own one changes and nothing is added.
  await storeLocalEvent(s.env.DB, gym(D[0], 'Pull'));
  assert.deepEqual(s.live(), [D[0] + ' Pull', D[1] + ' Legs']);
  assert.deepEqual(s.calendar(), D);
});

test('the same workout saved twice stays one', async () => {
  const s = setup(), a = await storeLocalEvent(s.env.DB, ride(D[0])), b = await storeLocalEvent(s.env.DB, ride(D[0]));
  assert.equal(a.id, b.id);
  assert.equal(b.existing, true);
  assert.equal(s.live().length, 1);
});

test('deleted and added again, it reaches Intervals.icu as a new event', async () => {
  const s = setup({ connected: true }), a = await storeLocalEvent(s.env.DB, ride(D[0]));
  assert.equal((await syncIntervalsWorkout(s.env, a.id, s.fetchImpl)).status, 'synced');
  await editLocalWorkout(s.env, a.id, { deleted: true }, s.fetchImpl);
  assert.equal(s.events.size, 0);
  const b = await storeLocalEvent(s.env.DB, ride(D[0]));
  assert.equal((await syncIntervalsWorkout(s.env, b.id, s.fetchImpl)).status, 'synced');
  assert.equal(s.events.size, 1);
});

test('added again before the delete got through, its event there is kept and not doubled', async () => {
  const s = setup({ connected: true }), a = await storeLocalEvent(s.env.DB, ride(D[0]));
  await syncIntervalsWorkout(s.env, a.id, s.fetchImpl);
  await editLocalWorkout(s.env, a.id, { deleted: true }, async () => new Response('', { status: 500 }));
  const b = await storeLocalEvent(s.env.DB, ride(D[0]));
  await syncIntervalsWorkout(s.env, b.id, s.fetchImpl);
  assert.equal(s.events.size, 1);
});

const move = (s, id, date) => editLocalWorkout(s.env, id, { start_date_local: date + 'T00:00:00' });
const nameOn = async (s, date) => { const e = await gymEventOn(s.env.DB, date); return e ? JSON.parse(e.event_json).name : null; };

test('two same requests at once: one workout, no error', async () => {
  const s = setup();
  const [a, b] = await Promise.all([storeLocalEvent(s.env.DB, ride(D[0])), storeLocalEvent(s.env.DB, ride(D[0]))]);
  assert.equal(a.id, b.id);
  assert.equal(s.live().length, 1);
});

test('two gyms trade days: each is its new day\'s, and a change of one leaves the other', async () => {
  const s = setup(), legs = await storeLocalEvent(s.env.DB, gym(D[0], 'Legs')), push = await storeLocalEvent(s.env.DB, gym(D[1], 'Push'));
  await move(s, legs.id, D[1]); await move(s, push.id, D[0]);
  assert.equal(await nameOn(s, D[0]), 'Push');
  assert.equal(await nameOn(s, D[1]), 'Legs');
  await storeLocalEvent(s.env.DB, gym(D[0], 'Push changed'));
  assert.deepEqual(s.live(), [D[0] + ' Push changed', D[1] + ' Legs']);
});

test('gyms moved before the day\'s key followed the move are changed in place too', async () => {
  const s = setup(), legs = await storeLocalEvent(s.env.DB, gym(D[0], 'Legs')), push = await storeLocalEvent(s.env.DB, gym(D[1], 'Push'));
  // As an older server left them: traded days, first keys.
  for (const [id, date] of [[legs.id, D[1]], [push.id, D[0]]]) s.raw.sqlite.prepare("UPDATE local_workouts SET event_json=json_set(event_json,'$.start_date_local',?) WHERE id=?").run(date + 'T00:00:00', id);
  assert.equal(await nameOn(s, D[0]), 'Push');
  await storeLocalEvent(s.env.DB, gym(D[0], 'Push changed'));
  assert.deepEqual(s.live(), [D[0] + ' Push changed', D[1] + ' Legs']);
  assert.equal(await nameOn(s, D[1]), 'Legs');
});

test('a gym moved away and back over a deleted one: the next change is its own', async () => {
  const s = setup(), legs = await storeLocalEvent(s.env.DB, gym(D[0], 'Legs'));
  await move(s, legs.id, D[1]);
  const push = await storeLocalEvent(s.env.DB, gym(D[0], 'Push'));
  await editLocalWorkout(s.env, push.id, { deleted: true });
  await move(s, legs.id, D[0]);
  await storeLocalEvent(s.env.DB, gym(D[0], 'Legs changed'));
  assert.deepEqual(s.live(), [D[0] + ' Legs changed']);
});

test('a ride goes back to its first day over a deleted copy, and not over one that is planned', async () => {
  const s = setup(), first = await storeLocalEvent(s.env.DB, ride(D[0]));
  s.raw.sqlite.prepare("UPDATE local_workouts SET event_key=? WHERE id=?").run('pfd-library:a:' + D[0], first.id);
  s.link(first.id);
  await move(s, first.id, D[1]);
  const second = await storeLocalEvent(s.env.DB, ride(D[0]));
  s.link(second.id);
  await assert.rejects(move(s, first.id, D[0]), /already planned|už na ten den/);
  await editLocalWorkout(s.env, second.id, { deleted: true });
  await move(s, first.id, D[0]);
  assert.deepEqual(s.live(), [D[0] + ' A']);
});

test('a gym moved to a day with its own one: a change of the day\'s plan changes that one', async () => {
  const s = setup(), legs = await storeLocalEvent(s.env.DB, gym(D[0], 'Legs'));
  await storeLocalEvent(s.env.DB, gym(D[1], 'Push'));
  await move(s, legs.id, D[1]);
  assert.equal(await nameOn(s, D[1]), 'Push');
  await storeLocalEvent(s.env.DB, gym(D[1], 'Push changed'));
  assert.deepEqual(s.live(), [D[1] + ' Legs', D[1] + ' Push changed']);
  // On its old day a new one is another workout still.
  await storeLocalEvent(s.env.DB, gym(D[0], 'Pull'));
  assert.deepEqual(s.live(), [D[0] + ' Pull', D[1] + ' Legs', D[1] + ' Push changed']);
});

test('a day\'s gym deleted and a new one saved: the other gym moved there stays', async () => {
  const s = setup(), legs = await storeLocalEvent(s.env.DB, gym(D[0], 'Legs')), push = await storeLocalEvent(s.env.DB, gym(D[1], 'Push'));
  await move(s, legs.id, D[1]);
  await editLocalWorkout(s.env, push.id, { deleted: true });
  assert.equal(await nameOn(s, D[1]), null);
  await storeLocalEvent(s.env.DB, gym(D[1], 'Upper'));
  assert.deepEqual(s.live(), [D[1] + ' Legs', D[1] + ' Upper']);
});
