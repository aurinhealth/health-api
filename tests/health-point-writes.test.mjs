import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';
import { healthPointJson } from '../src/health-point-json.js';
import { importIntervalsWeights } from '../src/weight-sync.js';
import { KEEP_TYPE_SQL } from '../src/activity-type.js';
import { upsertHealthRows } from '../src/health-upsert.js';
import { BUCKET_SECONDS, HEART_RATE_BUCKET_TYPE, HEART_RATE_BUNDLE_TYPE, bundleBuckets, compactHeartRateBundles } from '../src/heart-rate-compaction.js';
import { closedDay } from '../src/api-cache.js';
import { localDate, localToday } from '../src/user-time.js';
import { HOURLY_TYPES, hourlyFrom, hourlySlots, hourlyId, hourlyRow, minuteRows } from '../src/google-hourly.js';
import { activityTelemetryEnergy } from '../src/activity-energy-check.js';

const source = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
const schema = readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8');
// Execute the actual persistence functions against SQLite, without provider
// HTTP calls. Batch tests inject only the provider's field extraction.
function setup({ hourly = false } = {}) {
  const raw = createD1();
  raw.sqlite.exec(schema);
  const env = { DB: scopedDb(raw, 1), USER_ID: 1 };
  const afterSync = [], sinces = [], bumps = [];
  const context = vm.createContext({ HOURLY_TYPES: hourly ? HOURLY_TYPES : {}, hourlyFrom, hourlySlots, hourlyId, hourlyRow, closedDay, localDate, localToday, bumpCacheVersion: async () => { bumps.push(1); }, healthPointJson, BUCKET_SECONDS, HEART_RATE_BUCKET_TYPE, HEART_RATE_BUNDLE_TYPE, KEEP_TYPE_SQL, upsertHealthRows, crypto, googleInfo: (_type, p) => p.info, afterGoogleSync: async (_env, type, _points, opts) => { afterSync.push(type); sinces.push(opts?.since); return 0; } });
  for (const [start, end] of [
    ['function pointStatement(', '// GOOGLE NUTRITION API'],
    ['async function saveGooglePointsBatch(', 'async function syncGoogleRecent(']
  ]) vm.runInContext(source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start))), context);
  const point = (values = {}, user = env) => context.pointStatement(user, 'google-wearables', 'steps', values.payload ?? { steps: { count: 12 } }, values.value ?? 12, values.unit ?? 'steps', values.sample ?? '2026-10-10T12:00:00Z', values.start ?? null, values.end ?? null, 'sample-1');
  return { raw, env, context, point, afterSync, sinces, bumps };
}

test('identical samples write zero rows and preserve update time and activity matching', async () => {
  const { raw, point } = setup();
  assert.equal((await point().run()).meta.changes, 1);
  raw.sqlite.exec("UPDATE health_datapoints SET updated_at='2000-01-01',record_role='duplicate',matched_activity_id='intervals:1'");
  for (let i = 0; i < 10; i++) assert.equal((await point().run()).meta.changes, 0);
  const row = await raw.prepare('SELECT * FROM health_datapoints').first();
  assert.equal(row.updated_at, '2000-01-01');
  assert.equal(row.record_role, 'duplicate');
  assert.equal(row.matched_activity_id, 'intervals:1');
});

test('each changed persisted field is still updated, including NULL transitions', async () => {
  const { raw, env, context } = setup();
  const args = [env, 'google-wearables', 'steps', { count: 12 }, 12, 'steps', null, null, null, 'same-id'];
  const write = () => context.pointStatement(...args).run();
  await write();
  for (const [index, value] of [[3, { count: 13 }], [4, 0], [4, null], [4, 14], [5, null], [5, 'count'], [6, 'sample'], [6, null], [7, 'start'], [7, null], [8, 'end'], [8, null]]) {
    args[index] = value;
    assert.equal((await write()).meta.changes, 1, `changed argument ${index}`);
    assert.equal((await write()).meta.changes, 0);
  }
  assert.equal((await raw.prepare('SELECT COUNT(*) n FROM health_datapoints').first()).n, 1);
});

test('same external ID belongs to separate users', async () => {
  const { raw, point } = setup();
  await point().run();
  assert.equal((await point({ value: 99 }, { DB: scopedDb(raw, 2), USER_ID: 2 }).run()).meta.changes, 1);
  assert.equal((await raw.prepare('SELECT value_numeric FROM health_datapoints WHERE user_id=1').first()).value_numeric, 12);
});

test('JSON key order is ignored at every depth, but array order and values are retained', async () => {
  const { point } = setup();
  const a = { z: [{ b: 2, a: 1 }, null], a: { y: false, x: 0 } };
  const b = { a: { x: 0, y: false }, z: [{ a: 1, b: 2 }, null] };
  assert.equal(healthPointJson(a), healthPointJson(b));
  assert.deepEqual(JSON.parse(healthPointJson(a)), a);
  await point({ payload: a }).run();
  assert.equal((await point({ payload: b }).run()).meta.changes, 0);
  assert.equal((await point({ payload: { ...b, z: [...b.z].reverse() } }).run()).meta.changes, 1);
});

test('125 repeated Google samples stay batched; unchanged ones are not even sent as an upsert', async () => {
  const { raw, env, context } = setup();
  const points = Array.from({ length: 125 }, (_, i) => ({ name: 'sample-' + i, info: { sample: '2026-10-10', start: null, end: null, value: i, unit: 'steps' } }));
  // D1 bills an upsert that changes nothing as a row written: count the rows sent to be upserted.
  const batches = [], originalBatch = raw.batch.bind(raw);
  raw.batch = async statements => { const results = await originalBatch(statements); const writes = statements.filter(st => /^\s*INSERT/i.test(st.sql)); batches.push({ size: statements.length, writes: writes.reduce((n, st) => n + JSON.parse(st.args.at(-1)).length, 0), changes: results.reduce((n, r) => n + Number(r.meta?.changes || 0), 0) }); return results; };
  const upserts = () => batches.reduce((n, b) => n + b.writes, 0);
  assert.equal(await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points), 125);
  assert.deepEqual(batches.map(b => b.size), [2, 1], 'one read of 125 ids, then one write of them all');
  assert.equal(upserts(), 125);
  assert.equal(batches.reduce((n, b) => n + b.changes, 0), 125);
  batches.length = 0;
  assert.equal(await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points), 125);
  assert.equal(upserts(), 0);
  assert.equal(batches.reduce((n, b) => n + b.changes, 0), 0);
  points[2].info.value = 1000;
  batches.length = 0;
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points);
  assert.equal(upserts(), 1, 'only the changed point');
  assert.equal(batches.reduce((n, b) => n + b.changes, 0), 1);
  points[4].info.unit = null;
  points[5].info = { ...points[5].info, start: '2026-10-10T05:00:00Z' };
  batches.length = 0;
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points);
  assert.equal(upserts(), 2);
  assert.equal(batches.reduce((n, b) => n + b.changes, 0), 2);
});

test('choosing the source again runs only after a Google page changed a row', async () => {
  const { env, context, afterSync, sinces } = setup();
  const points = Array.from({ length: 3 }, (_, i) => ({ name: 'sample-' + i, info: { sample: '2026-10-10', start: null, end: null, value: i, unit: 'steps' } }));
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points);
  assert.deepEqual(afterSync, ['steps']);
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points);
  assert.deepEqual(afterSync, ['steps']);
  points[1].info.value = 50;
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points);
  assert.deepEqual(afterSync, ['steps', 'steps']);
  // It starts at the oldest hour a row changed, not 35 days back.
  points[0].info = { sample: '2026-10-08T09:00:00Z', start: null, end: null, value: 7, unit: 'steps' };
  points[2].info = { sample: '2026-10-09T09:00:00Z', start: null, end: null, value: 8, unit: 'steps' };
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points);
  assert.deepEqual(sinces, ['2026-10-10', '2026-10-10', '2026-10-08T09']);
});

test('a changed row on a closed day makes the cached days outdated; today and yesterday do not', async () => {
  const { env, context, bumps } = setup();
  const day = n => new Date(Date.parse(localToday() + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
  const points = [{ name: 'today', info: { sample: day(0) + 'T09:00:00Z', start: null, end: null, value: 1, unit: 'steps' } }, { name: 'yesterday', info: { sample: day(1), start: null, end: null, value: 1, unit: 'steps' } }];
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', points);
  assert.equal(bumps.length, 0);
  // Unchanged rows of an old day: nothing is written, nothing outdated.
  const old = [{ name: 'old', info: { sample: day(5), start: null, end: null, value: 3, unit: 'steps' } }];
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', old);
  assert.equal(bumps.length, 1);
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', old);
  assert.equal(bumps.length, 1);
  old[0].info = { sample: day(3) + 'T10:00:00Z', start: null, end: null, value: 4, unit: 'steps' };
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', old);
  assert.equal(bumps.length, 2);
});

test("a changed Google workout of today makes the cached day's activity outdated; the same workout again does not", async () => {
  const { env, context, bumps } = setup();
  context.readSyncPrefs = async () => ({ pullActivities: true });
  const run = [{ name: 'run', info: { sample: null, start: localToday() + 'T06:00:00Z', end: localToday() + 'T07:00:00Z', value: null, unit: null } }];
  await context.saveGooglePointsBatch(env, 'google-wearables', 'exercise', run);
  assert.equal(bumps.length, 1);
  await context.saveGooglePointsBatch(env, 'google-wearables', 'exercise', run);
  assert.equal(bumps.length, 1);
});

test('Intervals weight import skips identical weights and retains corrections', async () => {
  const { raw, env } = setup();
  let weight = 80;
  const options = { now: Date.parse('2026-10-10T12:00:00Z'), fetchImpl: async () => Response.json([{ id: '2026-10-10', weight }]) };
  await importIntervalsWeights(env, options);
  raw.sqlite.exec("CREATE TABLE point_updates(n INTEGER); CREATE TRIGGER count_point_update AFTER UPDATE ON health_datapoints BEGIN INSERT INTO point_updates VALUES(1); END");
  await importIntervalsWeights(env, options);
  assert.equal((await raw.prepare('SELECT COUNT(*) n FROM point_updates').first()).n, 0);
  weight = 81;
  await importIntervalsWeights(env, options);
  assert.equal((await raw.prepare('SELECT COUNT(*) n FROM point_updates').first()).n, 1);
  assert.equal((await raw.prepare('SELECT value_numeric FROM health_datapoints').first()).value_numeric, 81);
});

test('Google heart rate is stored as 5-minute rows; a re-read writes nothing, a split bucket is joined', async () => {
  const { raw, env, context } = setup();
  // The real field extraction is not in this context: the sample time is enough here.
  context.googleInfo = (_type, p) => p.info || ({ sample: p.heartRate.sampleTime.physicalTime });
  const sample = (time, bpm) => ({ heartRate: { sampleTime: { physicalTime: time }, beatsPerMinute: String(bpm) } });
  const at = (base, s) => new Date(Date.parse(base) + s * 1000).toISOString().replace('.000Z', 'Z');
  // 10 minutes every 2 s: 60 in the first five, 80 in the next; one bad value.
  const points = Array.from({ length: 300 }, (_, i) => sample(at('2026-10-10T06:00:00Z', i * 2), i < 150 ? 60 : 80)).concat(sample('2026-10-10T06:01:01Z', 400));
  const page1 = points.slice(0, 200), page2 = points.slice(200);
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', page1);
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', page2);
  const rows = () => raw.sqlite.prepare("SELECT data_type, sample_time, end_time, value_numeric, payload_json FROM health_datapoints ORDER BY sample_time").all().map(r => [r.data_type, r.sample_time, r.end_time, r.value_numeric, JSON.parse(r.payload_json).n, JSON.parse(r.payload_json).min, JSON.parse(r.payload_json).max]);
  const expected = [
    ['heart-rate-5min', '2026-10-10T06:00:00Z', '2026-10-10T06:05:00Z', 60, 150, 60, 60],
    ['heart-rate-5min', '2026-10-10T06:05:00Z', '2026-10-10T06:10:00Z', 80, 150, 80, 80]
  ];
  assert.deepEqual(rows(), expected, 'the second bucket was split between the pages and is joined');
  // The nightly run reads the same samples again, cut into other pages.
  raw.sqlite.exec("CREATE TABLE point_updates(n INTEGER); CREATE TRIGGER count_point_update AFTER UPDATE ON health_datapoints BEGIN INSERT INTO point_updates VALUES(1); END");
  assert.equal(await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', points.slice(0, 250)), 0);
  assert.equal(await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', points.slice(250)), 0);
  assert.equal(await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', points), 0);
  assert.equal(raw.sqlite.prepare('SELECT COUNT(*) n FROM point_updates').get().n, 0);
  assert.deepEqual(rows(), expected);
  // Samples that reached Google late: the bucket read again with more samples replaces it.
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', [...points, sample('2026-10-10T06:09:59Z', 110)]);
  assert.deepEqual(rows()[1].slice(3), [80.2, 151, 80, 110]);
  // A part of the bucket from another page cut (other values inside it) never replaces the whole.
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', [sample('2026-10-10T06:06:00Z', 150), sample('2026-10-10T06:07:00Z', 150)]);
  assert.deepEqual(rows()[1].slice(3), [80.2, 151, 80, 110]);
  // A workout's own minutes keep every sample.
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', [{ name: 'w1', info: { sample: '2026-10-10T07:00:00Z', start: null, end: null, value: 120, unit: 'bpm' } }], { raw: true });
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE data_type = 'heart-rate'").get().n, 1);
});

test('Google heart rate from the switch hour on is one row an hour with its 5 minutes; merged as the 5-minute rows', async () => {
  const { raw, env, context } = setup();
  raw.sqlite.prepare("INSERT INTO sync_status(user_id,sync_name,status,details_json) VALUES(1,'google_hr_hourly','ok',?)").run(JSON.stringify({ from: '2026-10-10T06:00:00Z' }));
  context.googleInfo = (_type, p) => ({ sample: p.heartRate.sampleTime.physicalTime });
  const sample = (time, bpm) => ({ heartRate: { sampleTime: { physicalTime: time }, beatsPerMinute: String(bpm) } });
  const at = (base, s) => new Date(Date.parse(base) + s * 1000).toISOString().replace('.000Z', 'Z');
  // 05:55 is before the switch: a 5-minute row. Then 10 minutes every 2 s, cut into two pages.
  const before = Array.from({ length: 10 }, (_, i) => sample(at('2026-10-10T05:55:00Z', i * 2), 55));
  const points = Array.from({ length: 300 }, (_, i) => sample(at('2026-10-10T06:00:00Z', i * 2), i < 150 ? 60 : 80));
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', [...before, ...points.slice(0, 200)]);
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', points.slice(200));
  const types = raw.sqlite.prepare('SELECT data_type, sample_time, end_time FROM health_datapoints ORDER BY sample_time').all().map(r => [r.data_type, r.sample_time, r.end_time]);
  assert.deepEqual(types, [['heart-rate-5min', '2026-10-10T05:55:00Z', '2026-10-10T06:00:00Z'], ['heart-rate-5min-hour', '2026-10-10T06:00:00Z', '2026-10-10T07:00:00Z']]);
  const hour = () => raw.sqlite.prepare(`SELECT sample_time, value_numeric, payload_json FROM health_datapoints WHERE data_type = '${HEART_RATE_BUNDLE_TYPE}'`).get();
  const slots = () => bundleBuckets([hour()]).map(b => [b.bucket, b.avg, b.n, b.min, b.max]);
  const t = Date.parse('2026-10-10T06:00:00Z') / 1000;
  assert.deepEqual(slots(), [[t, 60, 150, 60, 60], [t + 300, 80, 150, 80, 80]], 'the second 5 minutes were split between the pages and are joined');
  assert.equal(hour().value_numeric, 70);
  // The nightly run reads the same samples again, cut into other pages: nothing written.
  raw.sqlite.exec("CREATE TABLE point_updates(n INTEGER); CREATE TRIGGER count_point_update AFTER UPDATE ON health_datapoints BEGIN INSERT INTO point_updates VALUES(1); END");
  assert.equal(await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', points.slice(0, 250)), 0);
  assert.equal(await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', points), 0);
  assert.equal(raw.sqlite.prepare('SELECT COUNT(*) n FROM point_updates').get().n, 0);
  // Late samples replace the 5 minutes; a part from another page cut never does.
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', [...points, sample('2026-10-10T06:09:59Z', 110)]);
  assert.deepEqual(slots()[1].slice(1), [80.2, 151, 80, 110]);
  await context.saveGooglePointsBatch(env, 'google-wearables', 'heart-rate', [sample('2026-10-10T06:06:00Z', 150), sample('2026-10-10T06:07:00Z', 150)]);
  assert.deepEqual(slots()[1].slice(1), [80.2, 151, 80, 110]);
  assert.equal(raw.sqlite.prepare('SELECT COUNT(*) n FROM point_updates').get().n, 1, 'one hour row updated in place');
  // After a month the hour row becomes the 1-hour row, in place.
  assert.deepEqual(await compactHeartRateBundles(env.DB, 1, { now: Date.parse('2026-10-12T12:00:00Z') }), null);
  assert.equal((await compactHeartRateBundles(env.DB, 1, { now: Date.parse('2026-11-20T12:00:00Z') })).changed, 1);
  const compact = raw.sqlite.prepare("SELECT data_type, external_id, value_numeric, payload_json FROM health_datapoints WHERE sample_time = '2026-10-10T06:00:00Z'").get();
  assert.deepEqual([compact.data_type, compact.external_id, compact.value_numeric, JSON.parse(compact.payload_json)], ['heart-rate-1h', 'hr60:' + t, 70.1, { avg: 70.1, min: 60, max: 110, n: 301 }]);
});

test('Google steps, energy and zone minutes from the first hourly hour on are one row an hour with its minutes', async () => {
  const { raw, env, context } = setup({ hourly: true });
  raw.sqlite.exec(`INSERT INTO sync_status(user_id,sync_name,status,details_json,updated_at) VALUES(1,'google_hourly','ok','{"from":"2026-10-10T10:00:00Z"}',datetime('now'))`);
  const at = m => new Date(Date.parse('2026-10-10T09:59:00Z') + m * 60000).toISOString().replace('.000Z', 'Z');
  // A point a minute 09:59–11:59, every third minute 0 steps.
  const steps = Array.from({ length: 121 }, (_, m) => ({ name: 'steps-' + m, info: { sample: null, start: at(m), end: at(m + 1), value: m % 3 ? 10 : 0, unit: 'count' }, steps: { count: m % 3 ? 10 : 0 } }));
  const writes = [], originalBatch = raw.batch.bind(raw);
  raw.batch = async statements => { const results = await originalBatch(statements); writes.push(results.reduce((n, r) => n + Number(r.meta?.changes || 0), 0)); return results; };
  const rows = () => raw.sqlite.prepare("SELECT external_id, start_time, end_time, value_numeric, payload_json FROM health_datapoints WHERE data_type = 'steps' ORDER BY start_time").all();
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', steps);
  const first = rows();
  // The minute before the first hourly hour stays a minute row; then an hour a row.
  assert.deepEqual(first.map(r => r.external_id), ['steps-0', 'steps1h:2026-10-10T10:00:00Z', 'steps1h:2026-10-10T11:00:00Z']);
  assert.deepEqual(first.slice(1).map(r => [r.start_time, r.end_time, r.value_numeric]), [['2026-10-10T10:00:00Z', '2026-10-10T11:00:00Z', 400], ['2026-10-10T11:00:00Z', '2026-10-10T12:00:00Z', 400]]);
  const m = JSON.parse(first[1].payload_json).m;
  assert.equal(m.length, 60);
  assert.deepEqual(m.slice(0, 4), [10, 10, 0, 10], 'zero minutes are kept as 0');
  // The same pages again write nothing; a late change of one minute rewrites only its hour.
  writes.length = 0;
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', steps.slice(0, 61));
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', steps.slice(61));
  assert.equal(writes.reduce((a, b) => a + b, 0), 0);
  steps[70] = { ...steps[70], info: { ...steps[70].info, value: 500 } };
  await context.saveGooglePointsBatch(env, 'google-wearables', 'steps', [steps[70]]);
  assert.equal(writes.reduce((a, b) => a + b, 0), 1);
  assert.equal(rows()[2].value_numeric, 890);
  assert.deepEqual(JSON.parse(rows()[2].payload_json).m, JSON.parse(first[2].payload_json).m.map((v, k) => k === 9 ? 500 : v), 'the other minutes stay');

  // Zone minutes: a row per hour and zone, as long as its minutes, no value (as Google's minute rows).
  const zone = (m, z) => ({ name: 'zone-' + m, info: { sample: null, start: at(m), end: at(m + 1), value: null, unit: 'min' }, timeInHeartRateZone: { heartRateZoneType: z } });
  await context.saveGooglePointsBatch(env, 'google-wearables', 'time-in-heart-rate-zone', [zone(1, 'LIGHT'), zone(2, 'LIGHT'), zone(3, 'MODERATE'), zone(4, 'LIGHT')]);
  const zones = raw.sqlite.prepare("SELECT external_id, start_time, end_time, value_numeric, json_extract(payload_json, '$.timeInHeartRateZone.heartRateZoneType') z FROM health_datapoints WHERE data_type = 'time-in-heart-rate-zone' ORDER BY external_id").all();
  assert.deepEqual(zones.map(r => [r.external_id, r.start_time, r.end_time, r.value_numeric, r.z]), [
    ['zone1h:LIGHT:2026-10-10T10:00:00Z', '2026-10-10T10:00:00Z', '2026-10-10T10:03:00Z', null, 'LIGHT'],
    ['zone1h:MODERATE:2026-10-10T10:00:00Z', '2026-10-10T10:00:00Z', '2026-10-10T10:01:00Z', null, 'MODERATE']
  ]);
});

test('an hour row of Google energy gives the walk calories its minutes back', () => {
  const m = Array.from({ length: 60 }, (_, k) => k < 30 ? 0 : 2);
  const row = { start_time: '2026-10-10T10:00:00Z', end_time: '2026-10-10T11:00:00Z', value_numeric: 60, payload_json: JSON.stringify({ activeEnergyBurned: { kcal: 60 }, m }) };
  const minutes = minuteRows([row]);
  assert.equal(minutes.length, 60);
  assert.deepEqual([minutes[30].start_time, minutes[30].end_time, minutes[30].value_numeric], ['2026-10-10T10:30:00Z', '2026-10-10T10:31:00Z', 2]);
  assert.deepEqual(activityTelemetryEnergy({ start: '2026-10-10T10:15:00Z', end: '2026-10-10T10:45:00Z' }, minutes), { kcal: 30, coverage: 1, source: 'google-active-energy-intervals' });
  // Without its minutes the hour row is too coarse for a walk.
  assert.equal(activityTelemetryEnergy({ start: '2026-10-10T10:15:00Z', end: '2026-10-10T10:45:00Z' }, [row]), null);
});
