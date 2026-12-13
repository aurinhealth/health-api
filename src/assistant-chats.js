// Chats with the AI assistant. Each chat keeps its own messages; the coach
// reads the last CONTEXT_MESSAGES of the chat it answers in, and what came
// before them and in other chats through the notes of coach-notes.js.
// Chats stay until the athlete deletes them (or the account), as at WHOOP, Oura and Bevel.
// A ghost chat ("Dočasný chat", Petr 2026-11-07, like Bevel's Ghost Mode) is
// the exception: the coach reads what he knows but keeps nothing of it, it is
// not listed, and it goes when the athlete leaves it (or the night after).
import { L } from './lang.js';
import { localToday } from './user-time.js';
import { shiftDate } from './dashboard-shared.js';
import { ensureCoachNotes, ensureNoteQueue } from './coach-notes.js';

// 60 messages are 30 questions with their answers, a whole week's allowance
// (Petr 2026-11-03); CONTEXT_CHARS keeps a chat of very long answers in check.
export const CONTEXT_MESSAGES = 60;
const CONTEXT_CHARS = 60000, MAX_CONTENT = 16000;

const withGhost = new WeakSet();
export async function ensureAssistantChats(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS assistant_chats (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, ghost INTEGER NOT NULL DEFAULT 0)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS assistant_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)').run();
  if (!withGhost.has(db)) {
    await db.prepare('ALTER TABLE assistant_chats ADD COLUMN ghost INTEGER NOT NULL DEFAULT 0').run().catch(() => { /* already there */ });
    // The model that wrote an answer (AI Act art. 50(2): the stored record
    // says the text is AI-generated and by which model; review 2026-11-25).
    await db.prepare('ALTER TABLE assistant_messages ADD COLUMN model TEXT').run().catch(() => { /* already there */ });
    withGhost.add(db);
  }
}

export function chatTitle(message) {
  const text = String(message || '').replace(/\s+/g, ' ').trim();
  return text.length > 60 ? text.slice(0, 57).replace(/\s+\S*$/, '') + '…' : text || L('Nový chat', 'New chat');
}

const validId = id => Number.isInteger(Number(id)) && Number(id) > 0;

export async function ownedChat(db, id) {
  if (!validId(id)) return null;
  return db.prepare('SELECT id,title,created_at,updated_at,ghost FROM assistant_chats WHERE user_id=? AND id=?').bind(db.userId, Number(id)).first();
}

// The last messages of the chat as context for the coach ([] for a new chat),
// newest kept within CONTEXT_CHARS. `firstId` is the oldest message read, so a
// longer chat knows where its summary has to reach (coach-notes.js).
export async function chatContext(db, chatId, { withIds = false } = {}) {
  await ensureAssistantChats(db);
  if (!await ownedChat(db, chatId)) return withIds ? { turns: [], firstId: null, more: false } : [];
  const rows = (await db.prepare('SELECT id,role,content FROM assistant_messages WHERE user_id=? AND chat_id=? ORDER BY id DESC LIMIT ?').bind(db.userId, Number(chatId), CONTEXT_MESSAGES + 1).all()).results || [];
  let chars = 0, kept = [];
  for (const r of rows.slice(0, CONTEXT_MESSAGES)) { chars += String(r.content || '').length; if (kept.length && chars > CONTEXT_CHARS) break; kept.push(r); }
  const turns = kept.reverse().map(r => ({ role: r.role, content: r.content }));
  if (!withIds) return turns;
  return { turns, firstId: kept[0]?.id ?? null, more: rows.length > kept.length };
}

// Store one question and its answer; a missing or foreign chat becomes a new one.
export async function appendChatTurn(db, chatId, message, answer, options) {
  return (await appendChatTurnIds(db, chatId, message, answer, options)).chatId;
}

// A ghost message names no chat (a new ghost chat) or a ghost chat of the user.
// A ghost chat that is gone (left while the answer was written) is never made
// again, so its answer is not kept anywhere.
const ghostChatGone = (chat, chatId) => chat ? !chat.ghost : validId(chatId);
const newChat = (db, message, ghost) => db.prepare('INSERT INTO assistant_chats(user_id,title,ghost) VALUES(?,?,?)').bind(db.userId, chatTitle(message), ghost ? 1 : 0).run();

// The same, with the id of the stored answer: the copy and thumbs under it
// point to it (saveAnswerFeedback), and the coach's proposals too.
export async function appendChatTurnIds(db, chatId, message, answer, { ghost = false, model = null } = {}) {
  await ensureAssistantChats(db);
  let chat = await ownedChat(db, chatId);
  if (ghost && ghostChatGone(chat, chatId)) return { chatId: null, messageId: null };
  if (!chat) {
    const created = await newChat(db, message, ghost);
    chat = { id: created.meta?.last_row_id };
  }
  const insert = (role, content, by = null) => db.prepare('INSERT INTO assistant_messages(chat_id,user_id,role,content,model) VALUES(?,?,?,?,?)').bind(chat.id, db.userId, role, String(content || '').slice(0, MAX_CONTENT), by);
  const results = await db.batch([insert('user', message), insert('assistant', answer, model ? String(model).slice(0, 80) : null), db.prepare('UPDATE assistant_chats SET updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?').bind(db.userId, chat.id)]);
  const messageId = Number(results?.[1]?.meta?.last_row_id) || null;
  return { chatId: chat.id, messageId };
}

// A streamed answer names its chat before the model runs (entrypoint.js), so
// a phone that loses the connection can load the answer once it is saved: the
// chat it goes on, or a new one with the question's title and no messages yet.
export async function openChatForAnswer(db, chatId, message, { ghost = false } = {}) {
  await ensureAssistantChats(db);
  const chat = await ownedChat(db, chatId);
  if (ghost && ghostChatGone(chat, chatId)) return null;
  if (chat) return { id: chat.id, created: false };
  const created = await newChat(db, message, ghost);
  const id = Number(created.meta?.last_row_id) || null;
  return id ? { id, created: true } : null;
}

// That new chat again when its answer failed and nothing was saved in it.
export async function dropEmptyChat(db, chatId) {
  if (!validId(chatId)) return;
  await db.prepare('DELETE FROM assistant_chats WHERE user_id=? AND id=? AND NOT EXISTS (SELECT 1 FROM assistant_messages WHERE user_id=? AND chat_id=?)').bind(db.userId, Number(chatId), db.userId, Number(chatId)).run();
}

// A chat whose first answer is still being written is not listed yet, a ghost chat never.
export async function listChats(db, limit = 50) {
  await ensureAssistantChats(db);
  const rows = (await db.prepare('SELECT c.id,c.title,c.updated_at,(SELECT COUNT(*) FROM assistant_messages m WHERE m.chat_id=c.id AND m.user_id=c.user_id) AS messages FROM assistant_chats c WHERE c.user_id=? AND c.ghost=0 AND EXISTS (SELECT 1 FROM assistant_messages m WHERE m.chat_id=c.id AND m.user_id=c.user_id) ORDER BY c.updated_at DESC, c.id DESC LIMIT ?').bind(db.userId, limit).all()).results || [];
  return rows.map(r => ({ id: r.id, title: r.title, updatedAt: r.updated_at, messages: Number(r.messages) || 0 }));
}

// Searching the athlete's own chats for a word, without AI: the newest
// matching message of each chat, with a short piece of text around the word.
// It reads the user's chats and their messages by the two indexes
// (assistant_chats_user, assistant_messages_chat) and writes nothing; the
// word comes in the body of a POST and is neither stored nor logged.
export const SEARCH_RESULTS = 20;
const SEARCH_MIN = 2, SEARCH_MAX = 100;

export async function searchChats(db, query) {
  const q = String(query || '').replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX);
  if ([...q].length < SEARCH_MIN) return [];
  await ensureAssistantChats(db);
  // SQLite's LIKE ignores case for A–Z only, so "Únava" also as "únava".
  const lower = q.toLocaleLowerCase();
  const forms = [...new Set([q, lower, lower.charAt(0).toLocaleUpperCase() + lower.slice(1)])];
  const like = forms.map(() => "n.content LIKE ? ESCAPE '\\'").join(' OR ');
  const patterns = forms.map(f => '%' + f.replace(/[\\%_]/g, c => '\\' + c) + '%');
  const rows = (await db.prepare(`SELECT m.id,m.chat_id,m.role,m.content,m.created_at,c.title,c.updated_at FROM assistant_messages m JOIN assistant_chats c ON c.id=m.chat_id AND c.user_id=m.user_id WHERE m.user_id=? AND m.id IN (SELECT MAX(n.id) FROM assistant_chats d JOIN assistant_messages n ON n.chat_id=d.id AND n.user_id=d.user_id WHERE d.user_id=? AND d.ghost=0 AND (${like}) GROUP BY n.chat_id ORDER BY MAX(n.id) DESC LIMIT ?) ORDER BY m.id DESC`).bind(db.userId, db.userId, ...patterns, SEARCH_RESULTS).all()).results || [];
  return rows.map(r => ({ chatId: r.chat_id, title: r.title, updatedAt: r.updated_at, messageId: r.id, role: r.role, createdAt: r.created_at, snippet: searchSnippet(r.content, lower) }));
}

// About a line and a half around the first match, on word boundaries, without
// the notes the app hides ("[Fotka] ", "[Návrhy: …]") and Markdown marks.
export function searchSnippet(content, lower) {
  const text = String(content || '')
    .replace(/^\[(?:Fotka|Photo)\] /, '')
    .replace(/\s*\[(?:Návrhy|Proposals): [^\]]*\]\s*$/, '')
    .replace(/[*_#`>]+/g, '').replace(/\s+/g, ' ').trim();
  const at = Math.max(0, text.toLocaleLowerCase().indexOf(lower));
  let start = Math.max(0, at - 40), end = Math.min(text.length, at + lower.length + 110);
  if (start > 0) { const space = text.indexOf(' ', start); start = space > -1 && space < at ? space + 1 : start; }
  if (end < text.length) { const space = text.lastIndexOf(' ', end); end = space > at + lower.length ? space : end; }
  return (start > 0 ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
}

export async function readChat(db, id) {
  await ensureAssistantChats(db);
  const chat = await ownedChat(db, id);
  if (!chat) return null;
  const rows = (await db.prepare('SELECT id,role,content,created_at FROM assistant_messages WHERE user_id=? AND chat_id=? ORDER BY id').bind(db.userId, chat.id).all()).results || [];
  const ratings = await chatRatings(db, chat.id, rows);
  // ghost: a temporary chat, which the phone keeps no copy of.
  return { id: chat.id, title: chat.title, updatedAt: chat.updated_at, ...(chat.ghost ? { ghost: true } : {}), messages: rows.map(r => ({ id: r.id, role: r.role, content: r.content, createdAt: r.created_at, ...(ratings.has(r.id) ? { rating: ratings.get(r.id) } : {}) })) };
}

// Thumbs up or down under the coach's answers. Only the answer's id, the chat
// it is in, up or down and a reason picked from a short list are kept: no text
// of the chat. A chat that goes takes its ratings with it.
export const FEEDBACK_REASONS = ['numbers', 'unhelpful', 'other'];

export async function ensureAssistantFeedback(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS assistant_feedback (user_id INTEGER NOT NULL, message_id INTEGER NOT NULL, chat_id INTEGER NOT NULL, rating TEXT NOT NULL, reason TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, message_id))').run();
}

const feedbackError = (cs, en) => Object.assign(new Error(L(cs, en)), { status: 400 });

// { messageId, rating: 'up' | 'down' | null, reason? }; null takes the thumb back.
export async function saveAnswerFeedback(db, body) {
  const messageId = Number(body?.messageId);
  if (!validId(messageId)) throw feedbackError('Chybí odpověď kouče.', 'The coach\'s answer is missing.');
  const rating = body?.rating ?? null;
  if (rating !== null && rating !== 'up' && rating !== 'down') throw feedbackError('Hodnocení je palec nahoru, nebo dolů.', 'A rating is thumbs up or down.');
  const reason = body?.reason ?? null;
  if (reason !== null && (rating !== 'down' || !FEEDBACK_REASONS.includes(reason))) throw feedbackError('Neplatný důvod.', 'Invalid reason.');
  // One read by the primary key: the answer has to be the user's own coach answer.
  const message = await db.prepare("SELECT chat_id FROM assistant_messages WHERE user_id=? AND id=? AND role='assistant'").bind(db.userId, messageId).first();
  if (!message) throw Object.assign(new Error(L('Odpověď neexistuje.', 'The answer doesn\'t exist.')), { status: 404 });
  await ensureAssistantFeedback(db);
  if (rating === null) await db.prepare('DELETE FROM assistant_feedback WHERE user_id=? AND message_id=?').bind(db.userId, messageId).run();
  else await db.prepare('INSERT INTO assistant_feedback(user_id,message_id,chat_id,rating,reason,updated_at) VALUES(?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,message_id) DO UPDATE SET rating=excluded.rating,reason=excluded.reason,updated_at=excluded.updated_at').bind(db.userId, messageId, Number(message.chat_id), rating, reason).run();
  return { status: 'ok', messageId, rating, reason };
}

// The thumbs of one chat's answers, read by the primary key between its first
// and last message; no ratings yet (no table) is an empty map.
async function chatRatings(db, chatId, rows) {
  if (!rows.length) return new Map();
  try {
    const found = (await db.prepare('SELECT message_id,rating FROM assistant_feedback WHERE user_id=? AND message_id BETWEEN ? AND ? AND chat_id=?').bind(db.userId, rows[0].id, rows[rows.length - 1].id, Number(chatId)).all()).results || [];
    return new Map(found.map(r => [Number(r.message_id), r.rating]));
  } catch (error) {
    if (!/no such table/i.test(String(error?.message || error))) console.error('Answer ratings read failed', error.message);
    return new Map();
  }
}

// A chat that starts with the coach's own push ("Tři krátké noci za sebou"),
// for the athlete's answer written in the notification.
export async function startChatWithCoach(db, title, text) {
  await ensureAssistantChats(db);
  const created = await db.prepare('INSERT INTO assistant_chats(user_id,title) VALUES(?,?)').bind(db.userId, chatTitle(title || text)).run();
  const id = created.meta?.last_row_id;
  await db.prepare('INSERT INTO assistant_messages(chat_id,user_id,role,content) VALUES(?,?,?,?)').bind(id, db.userId, 'assistant', String(text || '').slice(0, MAX_CONTENT)).run();
  return id;
}

export async function deleteChat(db, id) {
  await ensureAssistantChats(db);
  if (!validId(id)) return false;
  const chat = await ownedChat(db, id);
  await db.batch([
    db.prepare('DELETE FROM assistant_messages WHERE user_id=? AND chat_id=?').bind(db.userId, Number(id)),
    db.prepare('DELETE FROM assistant_chats WHERE user_id=? AND id=?').bind(db.userId, Number(id))
  ]);
  if (chat) await db.prepare('DELETE FROM assistant_feedback WHERE user_id=? AND chat_id=?').bind(db.userId, Number(id)).run()
    .catch(error => { if (!/no such table/i.test(String(error?.message || error))) console.error('Answer ratings not cleared', error.message); });
  // The coach forgets the chat: its summary goes, and the notes of the days it
  // ran are written again from the chats that remain (coach-notes.js). A ghost
  // chat was in no note; its proposals go instead (they carry the question).
  if (chat?.ghost) await forgetGhostProposals(db, chat).catch(error => console.error('Ghost proposals not cleared', error.message));
  else if (chat) await forgetChatNotes(db, chat).catch(error => console.error('Chat notes not cleared', error.message));
  return true;
}
// "Smazat všechny chaty": every chat of the account in one request, not only
// the ones the app has loaded. The coach forgets them all: summaries, ratings,
// open ghost proposals and the notes of the last 31 days (written again from
// what remains, which is nothing from the chats).
export async function deleteAllChats(db) {
  await ensureAssistantChats(db);
  const tolerate = error => { if (!/no such table/i.test(String(error?.message || error))) throw error; };
  await db.batch([
    db.prepare('DELETE FROM assistant_messages WHERE user_id=?').bind(db.userId),
    db.prepare('DELETE FROM assistant_chats WHERE user_id=?').bind(db.userId)
  ]);
  await db.prepare('DELETE FROM assistant_feedback WHERE user_id=?').bind(db.userId).run().catch(tolerate);
  await db.prepare("DELETE FROM coach_inbox WHERE user_id=? AND json_extract(draft_json,'$.ghost')=1 AND status<>'confirmed'").bind(db.userId).run().catch(tolerate);
  await db.prepare("UPDATE coach_inbox SET message='' WHERE user_id=? AND json_extract(draft_json,'$.ghost')=1 AND status='confirmed'").bind(db.userId).run().catch(tolerate);
  await ensureCoachNotes(db);
  await db.prepare('DELETE FROM assistant_chat_summaries WHERE user_id=?').bind(db.userId).run().catch(tolerate);
  const today = localToday(), first = shiftDate(today, -31);
  await db.prepare('DELETE FROM coach_notes WHERE user_id=? AND day>=?').bind(db.userId, first).run();
  await ensureNoteQueue(db);
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const queue = [];
  for (let d = first; d < today; d = shiftDate(d, 1)) queue.push(db.prepare('INSERT INTO coach_note_queue (user_id, day, due_at) VALUES (?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET due_at=excluded.due_at').bind(db.userId, d, now));
  if (queue.length) await db.batch(queue);
  return true;
}
// Open and rejected proposals of a ghost chat go; a confirmed one is a plan
// now and keeps no question.
async function forgetGhostProposals(db, chat) {
  const ids = [db.userId, chat.created_at, Number(chat.id)];
  await db.batch([
    db.prepare("DELETE FROM coach_inbox WHERE user_id=? AND created_at>=? AND json_extract(draft_json,'$.ghost')=1 AND json_extract(draft_json,'$.chatId')=? AND status<>'confirmed'").bind(...ids),
    db.prepare("UPDATE coach_inbox SET message='' WHERE user_id=? AND created_at>=? AND json_extract(draft_json,'$.ghost')=1 AND json_extract(draft_json,'$.chatId')=? AND status='confirmed'").bind(...ids)
  ]).catch(error => { if (!/no such table/i.test(String(error?.message || error))) throw error; });
}

// Ghost chats left without the app saying so (killed, offline): gone once no
// message came for GHOST_IDLE_MINUTES. Run by the night's coach-notes job, at
// least half an hour after the day's midnight (coach-notes.js dueAfter), so a
// ghost chat of that day is idle by then; one going on past midnight queued
// the next day and goes the night after.
const GHOST_IDLE_MINUTES = 30;
export async function dropIdleGhostChats(db, now = Date.now()) {
  await ensureAssistantChats(db);
  const before = new Date(now - GHOST_IDLE_MINUTES * 60000).toISOString().slice(0, 19).replace('T', ' ');
  const rows = (await db.prepare('SELECT id FROM assistant_chats WHERE user_id=? AND ghost=1 AND updated_at<=? LIMIT 50').bind(db.userId, before).all()).results || [];
  for (const { id } of rows) await deleteChat(db, id);
  return rows.length;
}
async function forgetChatNotes(db, chat) {
  await ensureCoachNotes(db);
  await db.prepare('DELETE FROM assistant_chat_summaries WHERE user_id=? AND chat_id=?').bind(db.userId, Number(chat.id)).run();
  const day = at => localToday(new Date(String(at).replace(' ', 'T') + 'Z'));
  const days = [];
  // Notes are kept 31 days (coach-notes.js), so an older day has none to clear.
  const first = [day(chat.created_at), shiftDate(localToday(), -31)].sort()[1];
  for (let d = first, last = day(chat.updated_at); d <= last && days.length < 32; d = shiftDate(d, 1)) days.push(d);
  if (!days.length) return;
  await ensureNoteQueue(db);
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  for (const d of days) {
    await db.prepare('DELETE FROM coach_notes WHERE user_id=? AND day=?').bind(db.userId, d).run();
    // Today's note is written after midnight anyway; an earlier day is written again now.
    if (d < localToday()) await db.prepare('INSERT INTO coach_note_queue (user_id, day, due_at) VALUES (?, ?, ?) ON CONFLICT(user_id, day) DO UPDATE SET due_at=excluded.due_at').bind(db.userId, d, now).run();
  }
}
