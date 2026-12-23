import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { reopenDraft, showProposal } from '../src/coach-reopen.js';
import { ensureCoachInboxTable } from '../src/coach-inbox.js';
import { rememberChange, undoActivityChange } from '../src/activity-chat-edits.js';
import { readGymPlan } from '../src/gym-plan-store.js';
import { storeLocalEvent, gymEventOn } from '../src/local-workouts.js';

// The approved coach chat (2026-12-23): Undo and "Show proposal" open the
// proposal again and the next Confirm really plans it.
const schema = readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8');
const TODAY = '2099-01-10';
async function world() {
  const db = createD1();
  db.sqlite.exec(schema);
  db.userId = 1;
  await ensureCoachInboxTable(db);
  const add = (status, draft) => Number(db.sqlite.prepare("INSERT INTO coach_inbox(user_id,channel,message,draft_json,status,confirmed_at) VALUES(1,'app','',?,?,'2099-01-10 08:00:00')").run(JSON.stringify(draft), status).lastInsertRowid);
  const status = id => db.sqlite.prepare('SELECT status FROM coach_inbox WHERE id=?').get(id).status;
  const card = (action = {}) => ({ kind: 'coach_action', chatId: 7, messageId: 3, action: { type: 'workout', sport: 'ride', date: TODAY, ...action } });
  return { db, env: { DB: db, USER_ID: 1 }, add, status, card };
}

test('an undone workout is a proposal again, with the gym plan it carries', async () => {
  const { db, add, status, card } = await world();
  const plan = add('confirmed', { kind: 'gym_preview' }), id = add('confirmed', card({ sport: 'gym', preview: { draftId: plan } }));
  assert.equal(await reopenDraft(db, id, 'confirmed', TODAY), true);
  assert.equal(status(id), 'draft');
  assert.equal(status(plan), 'draft', 'or the next Confirm would say "already saved" and save nothing');
  assert.equal(await reopenDraft(db, id, 'confirmed', TODAY), false, 'once');
});

test('Show proposal opens only a refused workout of today or later', async () => {
  const { db, add, status, card } = await world(), row = id => db.sqlite.prepare('SELECT * FROM coach_inbox WHERE id=?').get(id);
  const id = add('rejected', card());
  assert.equal((await showProposal(db, row(id), card(), TODAY)).reopened, true);
  assert.equal(status(id), 'draft');
  assert.equal((await showProposal(db, row(id), card(), TODAY)).reopened, true, 'a second tap changes nothing');
  for (const [state, draft] of [['confirmed', card()], ['expired', card()], ['rejected', card({ date: '2099-01-09' })], ['rejected', card({ type: 'plan' })]]) {
    const other = add(state, draft);
    await assert.rejects(showProposal(db, row(other), draft, TODAY), /už neplatí/);
    assert.equal(status(other), state);
  }
});

test('another person\'s proposal stays closed', async () => {
  const { db, add, status, card } = await world(), id = add('rejected', card());
  db.userId = 2;
  assert.equal(await reopenDraft(db, id, 'rejected', TODAY), false);
  assert.equal(status(id), 'rejected');
});

const gymDay = async ({ db, env }) => {
  const values = [['T'], [''], ['Datum', TODAY], [], [], [], [], ['WORK', 'Lat Pulldown', 1, 50, 8]];
  db.sqlite.prepare('INSERT INTO gym_plans(user_id,workout_date,values_json) VALUES(1,?,?)').run(TODAY, JSON.stringify(values));
  await storeLocalEvent(db, { name: 'Upper body', type: 'WeightTraining', category: 'WORKOUT', start_date_local: TODAY + 'T17:30:00' }, { key: 'health-strength-' + TODAY });
  const token = await rememberChange(env, { kind: 'gym_plan', added: true, date: TODAY, before: null, after: values, chatId: 7, draftId: 40 });
  return { values, token };
};

test('a gym the coach put on an empty day goes off it, and the day stays free, not cancelled', async () => {
  const w = await world(), { token } = await gymDay(w);
  const undone = await undoActivityChange(w.env, token);
  assert.equal(undone.draftId, 40);
  const plan = await readGymPlan(w.db, TODAY, { includeCancelled: true });
  assert.equal(plan.stored, false);
  assert.equal(plan.cancelled, false);
  assert.equal(await gymEventOn(w.db, TODAY), null);
  await assert.rejects(undoActivityChange(w.env, token), /už vrátit nejde/);
});

test('with a set logged since, the added gym stays', async () => {
  const w = await world(), { values, token } = await gymDay(w);
  const logged = structuredClone(values); logged[7][8] = 'TRUE';
  w.db.sqlite.prepare('UPDATE gym_plans SET values_json=?').run(JSON.stringify(logged));
  await assert.rejects(undoActivityChange(w.env, token), /od té změny upravil/);
  assert.equal(JSON.stringify((await readGymPlan(w.db, TODAY)).values), JSON.stringify(logged));
  assert.ok(await gymEventOn(w.db, TODAY));
});

test('the endpoint reopens after an undo and never says ok to a confirm that plans nothing', () => {
  const src = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
  assert.match(src, /r\.reopened=await reopenDraft\(env\.DB,r\.draftId,'confirmed',localToday\(\)\)/);
  const reopen = src.indexOf("if(body.decision==='reopen')"), refuse = src.indexOf("if(body.decision==='confirm'&&['rejected','expired'].includes(row.status))throw"), handled = src.indexOf("if(row.status!=='draft'&&(row.status!=='applying'");
  assert.ok(reopen > 0 && reopen < refuse && refuse < handled);
});
