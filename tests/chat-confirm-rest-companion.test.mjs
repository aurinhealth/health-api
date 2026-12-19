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
  assert.match(part, /writeStrengthPlanToIntervals\(env,\{date:a\.date,rows:values\.slice\(7\)/);
  assert.ok(part.indexOf('writeStrengthPlanToIntervals(') > part.indexOf("saved.meta?.changes!==1"));
});
