// The Sunday proposal through the whole Worker: next week follows the athlete's usual days,
// "I can't on Tuesday" moves the session, and nothing is in Training before it is saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { ensureTenancy, signInEmailUser } from '../src/tenancy.js';
import { userSessionCookie } from '../src/dashboard-auth.js';
import worker from '../src/entrypoint.js';
import { localToday } from '../src/user-time.js';
import { shiftDate, mondayOfDate } from '../src/dashboard-shared.js';

const today = localToday(), monday = mondayOfDate(today), next = shiftDate(monday, 7);
globalThis.fetch = async () => new Response('{}', { status: 503 });
const env = { DB: createD1(), OWNER_EMAIL: 'owner@example.com', SESSION_SECRET: 's'.repeat(40), CONNECTION_KEY: 'k'.repeat(40) };
await ensureTenancy(env.DB, env);
env.DB.sqlite.exec(readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8'));
const user = await signInEmailUser(env.DB, env, 'owner@example.com');
env.DB.sqlite.exec('CREATE TABLE IF NOT EXISTS user_setup (user_id INTEGER PRIMARY KEY,completed_at TEXT,training_json TEXT NOT NULL)');
env.DB.sqlite.prepare("INSERT INTO user_setup(user_id,completed_at,training_json) VALUES(?,CURRENT_TIMESTAMP,'{}')").run(user.id);
// Eight weeks: gym on Monday and Thursday, a run on Tuesday, a ride on Saturday.
const USUAL = { 0: ['WeightTraining', 3600], 1: ['Run', 2700], 3: ['WeightTraining', 3600], 5: ['Ride', 7200] };
for (let i = 1; i <= 56; i++) {
  const date = shiftDate(monday, -i), usual = USUAL[(new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7];
  if (usual) env.DB.sqlite.prepare('INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,?,?,?,?,?,?)')
    .run(user.id, 'intervals', 'activity', 'a' + i, date + 'T09:00:00', date + 'T10:00:00', JSON.stringify({ name: usual[0], type: usual[0], start_date_local: date + 'T09:00:00', moving_time: usual[1], icu_training_load: 50 }));
}
const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(';')[0];
const post = async (path, body) => {
  const r = await worker.fetch(new Request('https://staging.example/app/api/coach/week-summary/' + path, { method: 'POST', headers: { Cookie: cookie, 'X-App-Build': '9999', 'Content-Type': 'application/json', Origin: 'https://staging.example' }, body: JSON.stringify(body) }), env, { waitUntil() {} });
  const data = await r.json();
  assert.equal(r.status, 200, JSON.stringify(data));
  return data;
};

test('the proposal for next week keeps the usual days and moves what the athlete cannot do', async () => {
  env.DB.sqlite.exec('CREATE TABLE IF NOT EXISTS assistant_chats (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)');
  const chatId = Number(env.DB.sqlite.prepare("INSERT INTO assistant_chats(user_id,title) VALUES(?,'Your week')").run(user.id).lastInsertRowid);
  const first = await post('next-week', { chatId, weekStart: monday });
  assert.equal(first.week.weekStart, next);
  assert.deepEqual(first.week.days.map(d => d.sport), ['gym', 'run', null, 'gym', null, 'ride', null]);

  const moved = await post('adjust', { draftId: first.draftId, chatId, text: "I can't on Tuesday" });
  assert.equal(moved.week.days[1].rest, true);
  assert.equal(moved.week.days.filter(d => d.sport === 'run').length, 1, 'the automatic free time (no Wednesday so far) does not block the move');
  assert.ok(moved.week.days.find(d => d.sport === 'run').movedLabel);
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE data_type='planned-workout'").get().n, 0);
});
