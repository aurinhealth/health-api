// Prověrka tréninků 2026-12-18, bod 7: a typed yes confirms the rest card that
// takes the old session off the day together with the new workout, after it,
// and a gym change confirmed from the chat goes to Intervals.icu too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';
import { appendChatTurnIds } from '../src/assistant-chats.js';
import { ensureCoachInboxTable } from '../src/coach-inbox.js';
import { openDraftsOfLastAnswer } from '../src/coach-chat-confirm.js';

test('the old session\'s rest card goes with the new workout, a lone rest card still needs the tap', async () => {
  const db = scopedDb(createD1(), 1), today = '2026-12-19';
  const turn = await appendChatTurnIds(db, null, 'Dnes jen lehce', 'Dám ti lehčí jízdu.');
  await ensureCoachInboxTable(db);
  const add = async action => (await db.prepare('INSERT INTO coach_inbox(user_id,channel,message,draft_json,status) VALUES(?,?,?,?,?)').bind(1, 'cycling', 'm', JSON.stringify({ kind: 'coach_action', action, chatId: turn.chatId, messageId: turn.messageId }), 'draft').run()).meta.last_row_id;
  const rest = await add({ type: 'rest', eventId: 'planned:9', date: today, sport: 'ride', reason: 'r' });
  const workout = await add({ type: 'workout', date: today, sport: 'ride', minutes: 45, reason: 'r' });
  await add({ type: 'rest', eventId: 'planned:10', date: today, sport: 'run', reason: 'r' });
  const open = await openDraftsOfLastAnswer(db, turn.chatId, '2020-01-01 00:00:00', today);
  assert.deepEqual(open.map(d => d.draftId), [workout, rest]);
});

test('a gym change confirmed from the chat is written to Intervals.icu at its time', () => {
  const src = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf("else if(['gym_swap','gym_add','gym_remove'].includes(a.type)){"), src.indexOf("else if(a.type==='other_event'){"));
  assert.match(part, /gymOf=v=>\(\{date:a\.date,rows:v\.slice\(7\)/);
  assert.match(part, /writeStrengthPlanToIntervals\(env,gymOf\(values\)/);
  assert.ok(part.indexOf('writeStrengthPlanToIntervals(') > part.indexOf("saved.meta?.changes!==1"));
});

test('the rest card stays when its new workout could not be made', async () => {
  const { confirmInChat } = await import('../src/coach-chat-confirm.js');
  const workout = { draftId: 1, action: { type: 'workout', date: '2026-12-19', sport: 'ride', minutes: 45 } };
  const rest = { draftId: 2, action: { type: 'rest', eventId: 'planned:9', date: '2026-12-19', sport: 'ride' } };
  const tapped = [];
  const done = await confirmInChat([workout, rest], async id => { tapped.push(id); return id === 1 ? { ok: false, message: 'No workout' } : { ok: true }; });
  assert.deepEqual(tapped, [1]);
  assert.deepEqual(done.map(d => d.done), [false, false]);
  const ok = await confirmInChat([workout, rest], async () => ({ ok: true }));
  assert.deepEqual(ok.map(d => d.done), [true, true]);
});

test('Undo of a chat gym change puts the calendar event back too', () => {
  const src = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf("else if(['gym_swap','gym_add','gym_remove'].includes(a.type)){"), src.indexOf("else if(a.type==='other_event'){"));
  assert.match(part, /gymUndo\(env,draft,latest\.values,values,row\.id,oldEvent\?\{event:JSON\.parse\(oldEvent\.event_json\)\}:\{noEvent:true\}\)/);
  assert.ok(part.indexOf("event_key=?") < part.indexOf('writeStrengthPlanToIntervals('));
  // Read before the plan is saved, and a failed read stops the change (never saved as "the day had none").
  assert.ok(part.indexOf("event_key=?") < part.indexOf("UPDATE gym_plans"));
  assert.match(part, /'health-strength-'\+a\.date\)\.first\(\);/);
});

test('Undo of a chat gym change on a day that had no calendar event removes the event the change made', () => {
  const src = readFileSync(new URL('../src/activity-chat-edits.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf('if (change.noEvent)'));
  assert.match(part, /SELECT id FROM local_workouts WHERE user_id = \? AND event_key = \?'\)\.bind\(env\.USER_ID, 'health-strength-' \+ change\.date\)/);
  assert.match(part, /deletePlannedEvent\(env, \{ eventId: 'planned:' \+ made\.id \}\)/);
  // A failed removal puts the change back, so Vrátit can be tried again.
  assert.ok(part.indexOf('JSON.stringify(change.after)') < part.indexOf("DELETE FROM activity_undo"));
  // A failed read of that event is no "nothing to remove": it fails the same way.
  assert.match(part, /'health-strength-' \+ change\.date\)\.first\(\);/);
});

test('Undo tried again after the plan went back but its event did not still removes the event', () => {
  const src = readFileSync(new URL('../src/activity-chat-edits.js', import.meta.url), 'utf8');
  assert.match(src, /const already = back\.meta\?\.changes !== 1 && \(await env\.DB\.prepare\('SELECT values_json FROM gym_plans WHERE user_id = \? AND workout_date = \?'\)/);
  assert.match(src, /\?\.values_json === JSON\.stringify\(change\.before\);/);
  assert.match(src, /if \(back\.meta\?\.changes !== 1 && !already\) throw fail/);
});
