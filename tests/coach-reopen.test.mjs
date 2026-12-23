import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { reopenDraft, showProposal } from '../src/coach-reopen.js';
import { ensureCoachInboxTable } from '../src/coach-inbox.js';
import { rememberChange, undoActivityChange } from '../src/activity-chat-edits.js';
import { lastUndoInChat } from '../src/coach-chat-confirm.js';
import { planValues, readGymPlan } from '../src/gym-plan-store.js';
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

const gymDay = async ({ db, env }, event = null) => {
  const values = JSON.parse(JSON.stringify(planValues({ date: TODAY, rows: [['WORK', 'Lat Pulldown', '1', '50', '8', '', '', '', 'FALSE', '', '', 'FALSE', '']] })));
  db.sqlite.prepare('INSERT INTO gym_plans(user_id,workout_date,values_json) VALUES(1,?,?)').run(TODAY, JSON.stringify(values));
  await storeLocalEvent(db, { name: 'Upper body', type: 'WeightTraining', category: 'WORKOUT', start_date_local: TODAY + 'T17:30:00' }, { key: 'health-strength-' + TODAY });
  const token = await rememberChange(env, { kind: 'gym_plan', added: true, date: TODAY, before: null, after: values, ...(event ? { event } : {}), chatId: 7, draftId: 40 });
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

test('a gym event the day already had comes back as it was', async () => {
  const w = await world(), own = { name: 'My own gym', type: 'WeightTraining', category: 'WORKOUT', start_date_local: TODAY + 'T18:00:00' };
  const { token } = await gymDay(w, own);
  await undoActivityChange(w.env, token);
  const event = JSON.parse((await gymEventOn(w.db, TODAY)).event_json);
  assert.deepEqual([event.name, event.start_date_local], [own.name, own.start_date_local]);
  assert.equal((await readGymPlan(w.db, TODAY)).stored, false);
});

test('a set logged while the card was being saved stops the undo', async () => {
  const w = await world(), { values } = await gymDay(w), started = structuredClone(values);
  started[7][8] = 'TRUE';
  w.db.sqlite.prepare('UPDATE gym_plans SET values_json=?').run(JSON.stringify(started));
  const token = await rememberChange(w.env, { kind: 'gym_plan', added: true, date: TODAY, before: null, after: started, chatId: 7, draftId: 40 });
  await assert.rejects(undoActivityChange(w.env, token), /zapsané série/);
  assert.equal((await readGymPlan(w.db, TODAY)).stored, true);
});

test('after the last change went back by its button, the typed "vrať to" does not undo the one before it', async () => {
  const { db, env, add, card } = await world();
  await rememberChange(env, { kind: 'gym_plan', date: TODAY, before: [['a']], after: [['b']], chatId: 7, draftId: 900, proposal: 'A' });
  db.sqlite.exec("UPDATE activity_undo SET created_at='2026-01-01 10:00:00'");
  const later = add('confirmed', card({ sport: 'gym', trim: {} }));
  assert.equal(await reopenDraft(db, later, 'confirmed', TODAY), true);
  assert.equal((await lastUndoInChat(db, 7, '2025-01-01 00:00:00')).stale, true);
});

test('the endpoint reopens after an undo and never says ok to a confirm that plans nothing', () => {
  const src = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
  assert.match(src, /r\.reopened=await reopenUndone\(env,r\)/);
  assert.match(src, /keys\.push\(r\.activityKey\);await reopenUndone\(env,r\);/, 'the typed "vrať to" too');
  const reopen = src.indexOf("if(body.decision==='reopen')"), refuse = src.indexOf("if(body.decision==='confirm'&&['rejected','expired'].includes(row.status))throw"), handled = src.indexOf("if(row.status!=='draft'&&(row.status!=='applying'");
  assert.ok(reopen > 0 && reopen < refuse && refuse < handled);
});
