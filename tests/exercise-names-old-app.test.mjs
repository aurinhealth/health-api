// An app older than 1.1.2 keeps its choices for each exercise (pounds, the bar,
// both sides, "Not sure", 1:1 or 2:1) under the old names. The renaming must not
// reset them there, and no weight may be converted by the wrong cable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import worker from '../src/entrypoint.js';
import { sessionCookie } from '../src/dashboard-auth.js';
import { ensureTenancy, signInEmailUser, _resetTenancyForTest } from '../src/tenancy.js';
import { normalizePlaces } from '../src/onboarding.js';
import { catalogNames, cleanGymRows } from '../src/gym-adjust.js';
import { ensureCoachInboxTable } from '../src/coach-inbox.js';
import { planValues } from '../src/gym-plan-store.js';
import { RENAMED_EXERCISES } from '../src/strength-normalization.js';
import { namesForApp, NEW_NAMES_API, withOldNames } from '../src/exercise-names-for-app.js';

const O = 'https://aurin.health', date = new Date().toISOString().slice(0, 10), before = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const OLD = new Set(Object.keys(RENAMED_EXERCISES)), NEW = new Set(Object.values(RENAMED_EXERCISES));

// An account as 1.1.1 left it: the plan, the sets and the gym's own cables under the old names.
async function setup() {
  _resetTenancyForTest();
  const env = { DB: createD1(), OWNER_EMAIL: 'owner@example.com', SESSION_SECRET: 's'.repeat(40), CONNECTION_KEY: 'k'.repeat(40) };
  await ensureTenancy(env.DB, env);
  env.DB.sqlite.exec(readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8'));
  const { id } = await signInEmailUser(env.DB, env, 'owner@example.com');
  const Cookie = (await sessionCookie(id, Math.floor(Date.now() / 1000) + 3600, env.SESSION_SECRET)).split(';')[0];
  const call = async (api, path, body) => {
    const response = await worker.fetch(new Request(O + path, { method: body ? 'POST' : 'GET', headers: { Cookie, Origin: O, 'X-Aurin-Api': String(api), 'X-Interface-Language': 'en', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {} });
    const text = await response.text();
    assert.equal(response.status, 200, path + ' ' + text.slice(0, 200));
    return JSON.parse(text);
  };
  await call(13, '/app/api/gym/equipment');
  const values = planValues({ date, planName: 'Legs', rows: ['Pivot leg press', 'Low row'].map(name => ['WORK', name, '1', '50', '10', '', '', '', 'FALSE', '', '', 'FALSE', '', '', '', '']) });
  values[7][1] = 'Pivot leg press'; values[8][1] = 'Low row';
  const places = [{ id: 'metagym', kind: 'gym', name: 'Gym', stations: ['cables'], cableRatio: 2, cableOwn: { 'Low row': 1 } }];
  const db = env.DB.sqlite;
  db.exec('CREATE TABLE IF NOT EXISTS user_setup (user_id INTEGER PRIMARY KEY,completed_at TEXT,training_json TEXT NOT NULL DEFAULT \'{}\')');
  db.prepare("INSERT INTO user_setup(user_id,completed_at,training_json) VALUES(?,CURRENT_TIMESTAMP,?) ON CONFLICT(user_id) DO UPDATE SET training_json=excluded.training_json").run(id, JSON.stringify({ equipment: 'custom', places, activePlace: 'metagym' }));
  db.prepare('INSERT INTO gym_plans(user_id,workout_date,values_json) VALUES(?,?,?) ON CONFLICT DO UPDATE SET values_json=excluded.values_json').run(id, date, JSON.stringify(values));
  db.prepare("INSERT INTO strength_sets(user_id,workout_date,plan_row,type,exercise,set_no,actual_kg,actual_reps,completed,source_key) VALUES(?,?,8,'WORK','Low row',1,50,10,1,'a')").run(id, before);
  return { env, id, call, db };
}
// A machine's own label ("T-bar row") is no exercise name.
const strings = (value, out = []) => { if (typeof value === 'string') out.push(value); else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { if (k === 'station' || k === 'label') continue; if (!Array.isArray(value)) out.push(k); strings(v, out); } return out; };
const planned = gym => gym.values.slice(7).map(r => r[1]).filter(Boolean);

test('1.1.1 gets the names it keeps its choices under, 1.1.2 the new ones', async () => {
  const { call } = await setup();
  for (const path of ['/app/api/gym?date=' + date, '/app/api/gym/exercises', '/app/api/gym/history', '/app/api/gym/equipment', '/app/api/gym/alternatives?date=' + date + '&exercise=Low%20row', '/app/api/gym/muscles?names=' + encodeURIComponent('["Low row","Pivot leg press"]')]) {
    assert.deepEqual(strings(await call(13, path)).filter(s => NEW.has(s)), [], path);
    if (path.includes('Low%20row')) continue; // asked by an old name, it repeats that name
    assert.deepEqual(strings(await call(NEW_NAMES_API, path)).filter(s => OLD.has(s) && !NEW.has(s)), [], path);
  }
  assert.deepEqual(planned(await call(13, '/app/api/gym?date=' + date)), ['Pivot leg press', 'Low row']);
  assert.deepEqual(planned(await call(NEW_NAMES_API, '/app/api/gym?date=' + date)), ['Leg Press', 'Seated Cable Row']);
});

test('the 1:1 picked for one exercise in a 2:1 gym stays its own in both apps', async () => {
  const { call, db } = await setup();
  const own = async api => (await call(api, '/app/api/gym/equipment')).places[0];
  assert.deepEqual([(await own(13)).cableRatio, (await own(13)).cableOwn], [2, { 'Low row': 1 }]);
  assert.deepEqual((await own(NEW_NAMES_API)).cableOwn, { 'Seated Cable Row': 1 });
  // 1.1.1 saves the place it was given back: nothing is lost for 1.1.2.
  assert.deepEqual(normalizePlaces([await own(13)])[0].cableOwn, { 'Seated Cable Row': 1 });
  // Saved under both: the choice made under the new name wins, whatever the order.
  for (const cableOwn of [{ 'Seated Cable Row': 2, 'Low row': 1 }, { 'Low row': 1, 'Seated Cable Row': 2 }]) assert.deepEqual(normalizePlaces([{ id: 'a', cableOwn }])[0].cableOwn, { 'Seated Cable Row': 2 });
  assert.match(db.prepare('SELECT training_json FROM user_setup').get().training_json, /Low row/);
});

test('a workout saved by 1.1.1 keeps its kilos and reads the same in both apps', async () => {
  const { call } = await setup();
  const gym = await call(13, '/app/api/gym?date=' + date);
  const full = gym.values.map(r => [...r]);
  Object.assign(full[8], { 5: '50', 6: '10', 8: 'TRUE', 15: '1' });
  await call(13, '/app/api/gym', { date, values: full.slice(7), fullValues: full });
  const kept = async api => { const g = await call(api, '/app/api/gym?date=' + date); const row = g.values[8]; return [row[1], Number(row[3]), Number(row[5]), String(row[15])]; };
  assert.deepEqual(await kept(13), ['Low row', 50, 50, '1']);
  assert.deepEqual(await kept(NEW_NAMES_API), ['Seated Cable Row', 50, 50, '1']);
  const sessions = async api => (await call(api, '/app/api/gym/history')).exercises.map(e => [e.name, e.sessions.map(s => [s.date, s.sets.map(l => l.kg)])]);
  assert.deepEqual(await sessions(13), [['Low row', [[date, [50]], [before, [50]]]]]);
  assert.deepEqual(await sessions(NEW_NAMES_API), [['Seated Cable Row', [[date, [50]], [before, [50]]]]]);
});

test('a proposal shown under the old names is confirmed with every exercise', async () => {
  const { env, id, call, db } = await setup(), day = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  const row = (name, n) => ['WORK', name, n, '50', '10', '', '', '', 'FALSE', '', '', 'FALSE', '', '', '', ''];
  await ensureCoachInboxTable(Object.assign(env.DB, { userId: id }));
  const rows = [row('Leg Press', '1'), row('Seated Cable Row', '1'), row('Smith Machine Bench Press', '1')];
  const draft = db.prepare("INSERT INTO coach_inbox(user_id,channel,message,draft_json) VALUES(?,'app','x',?)").run(id, JSON.stringify({ kind: 'gym_preview', minutes: 60, plan: { date: day, planName: 'Full', name: 'Full', rows } })).lastInsertRowid;
  const back = JSON.parse(withOldNames(JSON.stringify(rows)));
  assert.deepEqual(back.map(r => r[1]).slice(0, 2), ['Pivot leg press', 'Low row']);
  await call(13, '/app/api/gym/confirm', { draftId: Number(draft), rows: back });
  assert.deepEqual(planned(await call(NEW_NAMES_API, '/app/api/gym?date=' + day)), ['Leg Press', 'Seated Cable Row', 'Smith Machine Bench Press']);
  // Changing it by words starts from the same rows.
  assert.deepEqual(cleanGymRows(back, catalogNames()).map(r => r[1]), ['Leg Press', 'Seated Cable Row', 'Smith Machine Bench Press']);
});

// "Abs bench crunch" and "Machine Crunch" are one exercise now. The sheet and the sets are always in kilos:
// 100 lb on the machine is 45.36 kg, whatever unit the app shows it in.
test('two exercises merged into one keep both histories and the right kilos', async () => {
  const { id, call, db } = await setup(), day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const add = db.prepare("INSERT INTO strength_sets(user_id,workout_date,plan_row,type,exercise,set_no,actual_kg,actual_reps,completed,source_key) VALUES(?,?,8,'WORK',?,1,?,10,1,?)");
  add.run(id, day(9), 'Machine Crunch', 45.36, 'mc'); add.run(id, day(6), 'Abs bench crunch', 52.5, 'abc');
  // Logged today in 1.1.1: 100 lb typed in kilos there, under the name it is shown.
  const gym = await call(13, '/app/api/gym?date=' + date), full = gym.values.map(r => [...r]);
  Object.assign(full[8], { 1: 'Abs bench crunch', 5: '45.36', 6: '10', 8: 'TRUE' });
  await call(13, '/app/api/gym', { date, values: full.slice(7), fullValues: full });
  for (const [api, name] of [[13, 'Abs bench crunch'], [NEW_NAMES_API, 'Machine Crunch']]) {
    const history = (await call(api, '/app/api/gym/history')).exercises.filter(e => /crunch/i.test(e.name));
    assert.deepEqual(history.map(e => [e.name, e.sessions.map(s => [s.date, s.sets[0].kg])]), [[name, [[date, 45.36], [day(6), 52.5], [day(9), 45.36]]]]);
  }
  assert.deepEqual(db.prepare("SELECT actual_kg FROM strength_sets WHERE workout_date=? AND exercise LIKE '%crunch%'").all(date).map(r => r.actual_kg), [45.36]);
});

test('every old name comes back as itself', () => {
  for (const [old, name] of Object.entries(RENAMED_EXERCISES)) assert.equal(JSON.parse(withOldNames(JSON.stringify({ [name]: name })))[old], old);
  assert.equal(withOldNames('{"text":"Leg Press \\"Leg Press\\" today","n":1}'), '{"text":"Leg Press \\"Leg Press\\" today","n":1}');
});

test('the coach\'s streamed answer is renamed too; the web and other answers stay', async () => {
  const request = api => new Request(O, { headers: api ? { 'X-Aurin-Api': String(api) } : {} });
  const line = JSON.stringify({ type: 'done', exercise: 'Leg Press', text: 'Příště' }) + '\n', bytes = new TextEncoder().encode(line + line.trim());
  const stream = () => new Response(new ReadableStream({ start(c) { for (const b of bytes) c.enqueue(new Uint8Array([b])); c.close(); } }), { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } });
  assert.equal(await (await namesForApp(request(13), stream())).text(), (line + line.trim()).replaceAll('Leg Press', 'Pivot leg press'));
  for (const api of [0, NEW_NAMES_API]) { const r = stream(); assert.equal(await namesForApp(request(api || null), r), r); }
  const image = new Response('"Leg Press"', { headers: { 'Content-Type': 'image/webp' } });
  assert.equal(await namesForApp(request(13), image), image);
});
