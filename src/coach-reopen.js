// A coach's workout proposal opened again (approved chat, 2026-12-23): "Undo"
// under a confirmed workout and "Show proposal" after "Not now" put the card
// back to a proposal, so Confirm acts again. Confirm itself checks the day's
// plan as it is then (entrypoint.js assistant/action), nothing is changed here
// but the proposal's status.
import { L } from './lang.js';

const parse = json => { try { return JSON.parse(json || '{}') || {}; } catch { return {}; } };

// Only a workout whose day has not passed; the other cards stay decided.
export const canReopen = (draft, today) => draft?.kind === 'coach_action' && draft.action?.type === 'workout' && String(draft.action.date || '') >= today;

// From `from` ("confirmed" after its change was undone, "rejected" after Not
// now) back to a proposal. True when it is open again.
export async function reopenDraft(db, id, from, today) {
  if (!Number.isInteger(Number(id)) || Number(id) <= 0 || !['confirmed', 'rejected'].includes(from)) return false;
  const row = await db.prepare('SELECT status,draft_json FROM coach_inbox WHERE user_id=? AND id=?').bind(db.userId, Number(id)).first();
  const draft = parse(row?.draft_json);
  if (row?.status !== from || !canReopen(draft, today)) return false;
  // A gym card keeps its plan as a draft of its own, confirmed with it: without
  // it open the next Confirm would answer "already saved" and save nothing.
  const plan = Number(draft.action.preview?.draftId);
  if (from === 'confirmed' && Number.isInteger(plan) && plan > 0) await db.prepare("UPDATE coach_inbox SET status='draft',confirmed_at=NULL WHERE user_id=? AND id=? AND status='confirmed'").bind(db.userId, plan).run();
  // `reopened` keeps a card of a coming day open past its own day; `undoneAt` tells the
  // chat's "vrať to" that this change already went back (coach-chat-confirm.js).
  const saved = { ...draft, reopened: true, ...(from === 'confirmed' ? { undoneAt: new Date().toISOString().slice(0, 19).replace('T', ' ') } : {}) };
  const opened = await db.prepare("UPDATE coach_inbox SET status='draft',confirmed_at=NULL,draft_json=? WHERE user_id=? AND id=? AND status=?").bind(JSON.stringify(saved), db.userId, Number(id), from).run();
  return opened.meta?.changes === 1;
}

// "Show proposal": the answer of the decision "reopen".
export async function showProposal(db, row, draft, today) {
  if (row.status !== 'draft' && !await reopenDraft(db, row.id, 'rejected', today)) throw new Error(L('Tenhle návrh už neplatí. Požádej o nový.', 'This proposal is no longer valid. Ask for a new one.'));
  return { status: 'ok', reopened: true, message: L('Návrh je znovu otevřený.', 'The proposal is open again.'), action: { ...draft.action, draftId: row.id } };
}
