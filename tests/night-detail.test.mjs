import test from 'node:test';
import assert from 'node:assert/strict';
import { nightSegments, nightStats, nightDetail } from '../src/night-detail.js';

const start = '2026-10-07T21:30:00Z', at = m => new Date(Date.parse(start) + m * 60000).toISOString();
const stage = (type, a, b) => ({ type, startTime: at(a), endTime: at(b) });
const stages = [stage('AWAKE', 0, 12), stage('LIGHT', 12, 40), stage('DEEP', 40, 90), stage('DEEP', 90, 100), stage('AWAKE', 100, 106), stage('REM', 106, 150), stage('AWAKE', 150, 160), stage('LIGHT', 160, 300), stage('AWAKE', 300, 305)];

test('the night is cut into stage blocks with wake-ups, heart-rate spikes and HRV', () => {
  const segments = nightSegments(stages, start);
  assert.deepEqual(segments.slice(0, 3), [{ type: 'AWAKE', s: 0, e: 12 }, { type: 'LIGHT', s: 12, e: 40 }, { type: 'DEEP', s: 40, e: 100 }]);
  const hr = [{ m: 0, avg: 60, min: 58, max: 62 }, { m: 5, avg: 58, min: 55, max: 60 }, { m: 10, avg: 52, min: 50, max: 54 }, { m: 15, avg: 62, min: 55, max: 84 }];
  const s = nightStats(segments, hr, [{ m: 0, ms: 40 }, { m: 5, ms: 60 }]);
  // Falling asleep after 12 min; the final wake-up is not a wake-up during the night.
  assert.equal(s.latencyMin, 12); assert.equal(s.wakeups, 2); assert.equal(s.wasoMin, 16);
  assert.equal(s.lowHr, 52); assert.equal(s.lowHrAt, 10); assert.equal(s.avgHr, 58);
  assert.deepEqual(s.spikes, [{ m: 15, max: 84 }]);
  assert.deepEqual([s.hrv, s.hrvLow, s.hrvHigh], [50, 40, 60]);
});

test('night detail reads only the signed-in user and compares with the previous nights', async () => {
  const sql = [];
  const night = (day, startTime, endTime, extra = {}) => ({ external_id: day, start_time: startTime, end_time: endTime, payload_json: JSON.stringify({ sleep: { interval: { startTime, endTime, startUtcOffset: '7200s' }, stages: extra.stages || [], ...extra } }) });
  const rows = [night('a', start, at(305), { stages }), night('b', '2026-10-06T20:30:00Z', '2026-10-07T04:30:00Z'), night('nap', '2026-10-06T12:00:00Z', '2026-10-06T12:40:00Z')];
  const db = { userId: 7, prepare(q) { sql.push(q); return { bind: (...args) => { assert.equal(args[0], 7); return { all: async () => ({ results: /data_type='sleep'/.test(q) ? rows : /heart-rate'/.test(q) ? [{ bucket: Date.parse(start) / 1000 + 600, avg: 51, min: 49, max: 55 }] : [{ sample_time: at(30), rmssd: 48 }] }) }; } }; } };
  const d = await nightDetail(db, { date: '2026-10-08' });
  assert.ok(sql.every(q => /user_id=\?/.test(q)));
  assert.equal(d.night.asleepMin, 272); assert.equal(d.night.inBedMin, 305);
  assert.equal(d.night.stats.lowHr, 51); assert.equal(d.night.stats.lowHrAt, 10); assert.equal(d.night.stats.hrv, 48);
  // 23:30 local bedtime against 22:30 the night before.
  assert.equal(d.night.bedClock, 23 * 60 + 30); assert.equal(d.history.length, 1); assert.equal(d.night.usual.bedClock, 22 * 60 + 30);
  assert.equal((await nightDetail(db, { date: '2026-10-05' })).night, null);
});

test('an older night draws heart rate from the 5-minute rows', async () => {
  const startTime = start, endTime = at(305);
  const rows = [{ external_id: 'a', start_time: startTime, end_time: endTime, payload_json: JSON.stringify({ sleep: { interval: { startTime, endTime, startUtcOffset: '7200s' }, stages } }) }];
  const compact = [{ bucket: Date.parse(start) / 1000 + 300, avg: 50, min: 47, max: 53 }, { bucket: Date.parse(start) / 1000 + 600, avg: 54, min: 52, max: 58 }];
  const db = { userId: 7, prepare(q) { return { bind: () => ({ all: async () => ({ results: /data_type='sleep'/.test(q) ? rows : /heart-rate-5min/.test(q) ? compact : [] }) }) }; } };
  const d = await nightDetail(db, { date: '2026-10-08' });
  assert.deepEqual(d.night.hr.map(b => [b.m, b.avg, b.min, b.max]), [[5, 50, 47, 53], [10, 54, 52, 58]]);
  assert.equal(d.night.stats.lowHr, 50);
});

test('an Apple Health night, which carries no clock offset, is read in the user\'s own zone', async () => {
  const { withTimeZone } = await import('../src/user-time.js');
  const { appleRow } = await import('../src/apple-health.js');
  // Bed at 21:30 UTC: 23:30 in Prague, 17:30 in New York.
  const r = appleRow({ type: 'sleep', id: 'n1', start, end: at(305), stages: stages.map(s => ({ type: s.type, start: s.startTime, end: s.endTime })) });
  const rows = [{ external_id: 'n1', start_time: r.start_time, end_time: r.end_time, payload_json: JSON.stringify(r.payload) }];
  const db = { userId: 7, prepare(q) { return { bind: () => ({ all: async () => ({ results: /data_type='sleep'/.test(q) ? rows : [] }) }) }; } };
  const prague = await nightDetail(db, { date: '2026-10-08' });
  assert.equal(prague.night.offset, null); assert.equal(prague.night.bedClock, 23 * 60 + 30); assert.equal(prague.night.wakeClock, 24 * 60 + 4 * 60 + 35);
  // In New York the night ends at 22:35 on 7 October, so it is that day's night.
  const newYork = await withTimeZone('America/New_York', () => nightDetail(db, { date: '2026-10-07' }));
  assert.equal(newYork.night.bedClock, 17 * 60 + 30); assert.equal(newYork.night.wakeClock, 22 * 60 + 35);
});

test('the nights before carry their average heart rate, oldest first, ending with this night', async () => {
  const night = (id, startTime, endTime) => ({ external_id: id, start_time: startTime, end_time: endTime, payload_json: JSON.stringify({ sleep: { interval: { startTime, endTime, startUtcOffset: '7200s' }, stages: id === 'a' ? stages : [] } }) });
  const rows = [night('a', start, at(305)), night('b', '2026-10-06T20:30:00Z', '2026-10-07T04:30:00Z'), night('c', '2026-10-05T20:30:00Z', '2026-10-06T04:30:00Z')];
  const bucketsFrom = (iso, count, avg) => Array.from({ length: count }, (_, i) => ({ bucket: Date.parse(iso) / 1000 + i * 300, avg, min: avg - 2, max: avg + 2 }));
  // Night b has a full hour of heart rate; night c only a few minutes, too little for an average.
  const earlier = [...bucketsFrom('2026-10-06T21:00:00Z', 12, 54), ...bucketsFrom('2026-10-05T21:00:00Z', 3, 60)];
  const db = { userId: 7, prepare(q) { return { bind: (...args) => ({ all: async () => ({ results: /data_type='sleep'/.test(q) ? rows
    : /heart-rate'/.test(q) ? (args[1] === start ? [{ bucket: Date.parse(start) / 1000 + 600, avg: 51, min: 49, max: 55 }] : earlier) : [] }) }) }; } };
  const d = await nightDetail(db, { date: '2026-10-08' });
  assert.deepEqual(d.night.hrNights, [{ date: '2026-10-07', avgHr: 54 }, { date: '2026-10-08', avgHr: 51 }]);
});

test('a night under 3 hours opens as Health counts it; an afternoon sleep does not', async () => {
  const night = (startTime, endTime) => ({ external_id: startTime, start_time: startTime, end_time: endTime, payload_json: JSON.stringify({ sleep: { interval: { startTime, endTime, startUtcOffset: '7200s' }, stages: [] } }) });
  const db = rows => ({ userId: 7, prepare(q) { return { bind: () => ({ all: async () => ({ results: /data_type='sleep'/.test(q) ? rows : [] }) }) }; } });
  const short = await nightDetail(db([night('2026-10-08T01:00:00Z', '2026-10-08T03:20:00Z'), night('2026-10-06T20:30:00Z', '2026-10-07T04:30:00Z')]), { date: '2026-10-08' });
  assert.equal(short.night?.asleepMin, 140);
  assert.equal(short.history.length, 1);
  assert.equal((await nightDetail(db([night('2026-10-08T12:00:00Z', '2026-10-08T14:20:00Z')]), { date: '2026-10-08' })).night, null);
});
