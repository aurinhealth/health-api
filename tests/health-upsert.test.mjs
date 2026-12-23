import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { upsertHealthRows, MAX_ROWS } from '../src/health-upsert.js';

const schema = readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8');
function setup() {
  const db = createD1(), sent = [], batch = db.batch.bind(db);
  db.sqlite.exec(schema);
  db.batch = statements => { sent.push(statements.map(s => s.args.at(-1)?.length ?? 0)); return batch(statements); };
  return { db, sent, all: () => db.sqlite.prepare('SELECT * FROM health_datapoints ORDER BY id').all() };
}
const row = (i, more = {}) => ({ data_type: 'steps', external_id: 'r' + i, sample_time: '2026-10-10T12:00:00Z', start_time: null, end_time: null, value_numeric: i, value_unit: 'count', payload_json: JSON.stringify({ i }), ...more });

test('many rows go in one trip with one statement per 500 of them, each value as it came', async () => {
  const { db, sent, all } = setup();
  const odd = [0.1 + 0.2, 1e-7, 123456789.125, 0, -3, null], rows = Array.from({ length: 1201 }, (_, i) => row(i));
  odd.forEach((value, i) => { rows[i] = row(i, { value_numeric: value, payload_json: JSON.stringify({ t: `it's "ž" 🏃 \\ \n ${i}`, n: null }) }); });
  const { written } = await upsertHealthRows(db, 7, 'apple-health', rows);
  assert.equal(written.length, 1201);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].length, Math.ceil(1201 / MAX_ROWS));
  const stored = all();
  assert.equal(stored.length, 1201);
  assert.deepEqual(stored.slice(0, 6).map(r => r.value_numeric), odd);
  assert.deepEqual(stored.slice(0, 6).map(r => r.payload_json), rows.slice(0, 6).map(r => r.payload_json));
  assert.ok(stored.every(r => r.user_id === 7 && r.source_family === 'apple-health' && r.record_role === 'primary'));
});

test('only the changed rows are written and given back', async () => {
  const { db, all } = setup();
  const rows = [row(1), row(2), row(3)];
  await upsertHealthRows(db, 1, 'apple-health', rows);
  db.sqlite.exec("UPDATE health_datapoints SET updated_at = '2000-01-01', record_role = 'duplicate'");
  assert.deepEqual((await upsertHealthRows(db, 1, 'apple-health', rows)).written, []);
  const { written } = await upsertHealthRows(db, 1, 'apple-health', [row(1), row(2, { value_numeric: null }), row(3)]);
  assert.deepEqual(written.map(r => r.external_id), ['r2']);
  assert.deepEqual(all().map(r => [r.value_numeric, r.updated_at === '2000-01-01', r.record_role]), [[1, true, 'duplicate'], [null, false, 'duplicate'], [3, true, 'duplicate']]);
});

test('long rows are cut into more statements, never over what D1 takes as one parameter', async () => {
  const { db, sent, all } = setup();
  await upsertHealthRows(db, 1, 'apple-health', Array.from({ length: 5 }, (_, i) => row(i, { payload_json: JSON.stringify({ s: 'ž'.repeat(300000) }) })));
  assert.equal(all().length, 5);
  assert.ok(sent[0].every(length => length * 3 <= 2_000_000), String(sent[0]));
});

test('the extra statements run after the rows; one failure undoes everything', async () => {
  const { db, all } = setup();
  const { written, extra } = await upsertHealthRows(db, 1, 'apple-health', [row(1), row(2)], [db.prepare("DELETE FROM health_datapoints WHERE external_id = ?").bind('r1')]);
  assert.equal(written.length, 2);
  assert.equal(extra[0].meta.changes, 1);
  await assert.rejects(upsertHealthRows(db, 1, 'apple-health', [row(3)], [db.prepare('DELETE FROM nothing_here').bind()]));
  assert.deepEqual(all().map(r => r.external_id), ['r2']);
  assert.deepEqual(await upsertHealthRows(db, 1, 'apple-health', []), { written: [], extra: [] });
});
