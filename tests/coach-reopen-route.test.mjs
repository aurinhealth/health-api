// The coach card's Confirm, Undo, Not now and Show proposal through the whole
// Worker: after each round the plan holds the workout or it does not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { grantAiConsent } from './helpers/consent.mjs';
import { ensureTenancy, signInEmailUser } from '../src/tenancy.js';
import { userSessionCookie } from '../src/dashboard-auth.js';
import { CYCLING_WORKOUTS } from '../src/workout-library.js';
import worker from '../src/entrypoint.js';

const day = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
globalThis.fetch = async () => new Response('{}', { status: 503 });
const env = { DB: createD1(), OWNER_EMAIL: 'owner@example.com', SESSION_SECRET: 's'.repeat(40), CONNECTION_KEY: 'k'.repeat(40), CHAT_V1: 'true' };
await ensureTenancy(env.DB, env);
env.DB.sqlite.exec(readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8'));
const user = await signInEmailUser(env.DB, env, 'owner@example.com');
grantAiConsent(env.DB, user.id);
const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(';')[0], origin = 'https://staging.example';
const post = async (path, body) => {
  const r = await worker.fetch(new Request(origin + path, { method: 'POST', headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json', 'X-App-Build': '9999' }, body: JSON.stringify(body) }), env, { waitUntil() {} });
  return { code: r.status, ...await r.json() };
};
const decide = (draftId, decision) => post('/app/api/assistant/action', { draftId, decision });
const add = draft => Number(env.DB.sqlite.prepare("INSERT INTO coach_inbox(user_id,channel,message,draft_json) VALUES(?,'app','',?)").run(user.id, JSON.stringify(draft)).lastInsertRowid);
const card = action => add({ kind: 'coach_action', chatId: 7, messageId: 3, action: { type: 'workout', date: day, reason: 'r', ...action } });
const planned = sport => env.DB.sqlite.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=? AND data_type='planned-workout'").all(user.id).map(r => JSON.parse(r.payload_json)).filter(e => new RegExp(sport).test(e.type)).length;
await decide(add({ kind: 'coach_action', chatId: 7, messageId: 1, action: { type: 'plan' } }), 'reject');

async function round(id, has) {
  const first = await decide(id, 'confirm');
  assert.equal(first.code, 200, first.message);
  assert.equal(has(), true);
  assert.ok(first.undo, 'the card has Undo');
  const undone = await post('/app/api/activity/undo', { token: first.undo });
  assert.equal(undone.code, 200, undone.message);
  assert.equal(undone.reopened, true);
  assert.equal(has(), false);
  assert.equal((await decide(id, 'reject')).code, 200);
  assert.equal((await decide(id, 'confirm')).code, 409, 'a refused proposal plans nothing and says so');
  assert.equal(has(), false);
  const open = await decide(id, 'reopen');
  assert.equal(open.reopened, true);
  assert.equal(open.action.draftId, id, 'the card can be confirmed again');
  const again = await decide(id, 'confirm');
  assert.equal(again.code, 200, again.message);
  assert.equal(has(), true);
  assert.equal((await post('/app/api/activity/undo', { token: again.undo })).reopened, true);
}

test('a ride goes in, out and in again', async () => {
  const ride = CYCLING_WORKOUTS.find(w => w.primary_system === 'endurance');
  await round(card({ sport: 'ride', minutes: 60, preview: { workout: ride, environment: 'indoor' } }), () => planned('Ride') > 0);
});

test('a gym on an empty day goes in, out and in again', async () => {
  const plan = { date: day, planName: 'Upper body', rationale: '', rows: [['WORK', 'Lat Pulldown', '1', '50', '8', '', '', '', 'FALSE', '', '', 'FALSE', '']] };
  const has = () => Boolean(env.DB.sqlite.prepare('SELECT 1 AS x FROM gym_plans WHERE user_id=? AND workout_date=?').get(user.id, day));
  await round(card({ sport: 'gym', minutes: 45, preview: { draftId: add({ kind: 'gym_preview', plan, minutes: 45, startTime: '17:30' }) } }), has);
  assert.equal(planned('WeightTraining'), 0);
});
