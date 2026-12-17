// My form: what a tester chose to share so the rep counting and the verdicts
// can be checked (Petr 2026-12-10; beta data plan 2026-12-07, point 1). Only
// with the 'form_share' consent (consent.js), off by default. One row per
// filmed set: the exercise, what the app measured, how it was filmed, and the
// body points of each frame. Never a video or a picture. Turning the consent off,
// pausing health data or deleting the account deletes the rows (PERSONAL_TABLES);
// a row is also deleted after KEEP_DAYS, by the next upload or the nightly
// tidyFormShares.
import { L } from './lang.js';

// A set of 3 minutes at 15 frames a second; the newest 100 sets, so the account's export stays small.
export const MAX_BYTES = 700_000;
const MAX_FRAMES = 3000, MAX_REPS = 200, JOINTS = 15;
export const KEEP_DAYS = 180, KEEP_ROWS = 100, PER_DAY = 40;
const MOVES = new Set(['squat', 'machineSquat', 'hinge', 'pushdown', 'overheadExtension', 'lateralRaise', 'pulldown', 'row', 'crunch', 'dumbbellPress', 'curl', 'countOnly']);
const APP = /^\d+(\.\d+)* \(\d+(\.\d+)*\)$/;
const LENSES = new Set(['main', 'wide', 'front']);
const VIEWS = new Set(['side', 'front', 'back', 'oblique', 'unknown']);
const missingTable = error => /no such table/i.test(String(error?.message || error));

async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS form_shares (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, created_at TEXT NOT NULL, exercise TEXT NOT NULL, summary_json TEXT NOT NULL, frames_json TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_form_shares_user_created ON form_shares(user_id, created_at)").run();
}

const number = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : null;
const round3 = v => Math.round(v * 1000) / 1000;
// `shown`: a message of ours, safe to send back to the app.
const bad = () => Object.assign(new Error(L('Měření se nepodařilo přečíst.', 'The measurements couldn\'t be read.')), { shown: true });

// Only known fields are kept, so nothing else (a name, a note, a picture) can ride along.
export function parseFormShare(body = {}) {
  // The exercise's name as the workout shows it: no control or direction characters, whole characters only.
  const exercise = [...String(body?.exercise ?? '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim()].slice(0, 120).join('');
  if (!exercise || !Array.isArray(body.reps) || !Array.isArray(body.frames)) throw bad();
  if (body.reps.length > MAX_REPS || !body.frames.length || body.frames.length > MAX_FRAMES) throw bad();
  const reps = body.reps.map(r => {
    const start = number(r?.start, 0, 3600), peak = number(r?.peak, 0, 3600), end = number(r?.end, 0, 3600);
    if (start == null || peak == null || end == null) throw bad();
    return { start: round3(start), peak: round3(peak), end: round3(end), ok: typeof r.ok === 'boolean' ? r.ok : null, value: number(r.value, -360, 360) };
  });
  // A frame: its time, then x and y of the 15 joints in the app's order (null: not seen).
  const frames = body.frames.map(f => {
    if (!Array.isArray(f) || f.length !== 1 + 2 * JOINTS || number(f[0], 0, 3600) == null) throw bad();
    return f.map((v, i) => {
      if (v == null && i > 0) return null;
      const n = number(v, i ? -1 : 0, i ? 2 : 3600);
      if (n == null) throw bad();
      return round3(n);
    });
  });
  return {
    exercise,
    summary: {
      move: MOVES.has(body.move) ? body.move : null, app: typeof body.app === 'string' && body.app.length <= 40 && APP.test(body.app) ? body.app : null,
      lens: LENSES.has(body.lens) ? body.lens : null, view: VIEWS.has(body.view) ? body.view : null,
      aspect: number(body.aspect, 0.1, 10), countedOnly: body.countedOnly === true, byHand: body.byHand === true,
      reps
    },
    frames
  };
}

export async function saveFormShare(db, body, now = new Date()) {
  const share = parseFormShare(body);
  await ensure(db);
  const at = now.toISOString(), day = at.slice(0, 10);
  const today = (await db.prepare("SELECT COUNT(*) AS n FROM form_shares WHERE user_id=? AND created_at>=?").bind(db.userId, day).first())?.n || 0;
  if (today >= PER_DAY) throw Object.assign(new Error(L('Dnes už je měření dost. Díky.', 'That\'s enough measurements for today. Thank you.')), { limit: true, shown: true });
  await db.prepare("INSERT INTO form_shares(user_id,created_at,exercise,summary_json,frames_json) VALUES(?,?,?,?,?)").bind(db.userId, at, share.exercise, JSON.stringify(share.summary), JSON.stringify(share.frames)).run();
  // Old rows go: after KEEP_DAYS, and beyond the newest KEEP_ROWS.
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86400000).toISOString();
  await db.prepare("DELETE FROM form_shares WHERE user_id=? AND (created_at<? OR id NOT IN (SELECT id FROM form_shares WHERE user_id=? ORDER BY id DESC LIMIT ?))").bind(db.userId, cutoff, db.userId, KEEP_ROWS).run();
  return { status: 'ok' };
}

// The consent taken back: everything shared goes at once.
export async function deleteFormShares(db) {
  try { await db.prepare("DELETE FROM form_shares WHERE user_id=?").bind(db.userId).run(); }
  catch (error) { if (!missingTable(error)) throw error; }
}

// The nightly cleanup of one user's database (entrypoint.js): rows past KEEP_DAYS go,
// and every row when sharing is not on (a withdrawal that crossed an upload).
export async function tidyFormShares(db, allowed, now = new Date()) {
  try {
    if (!allowed) await db.prepare("DELETE FROM form_shares WHERE user_id=?").bind(db.userId).run();
    else await db.prepare("DELETE FROM form_shares WHERE user_id=? AND created_at<?").bind(db.userId, new Date(now.getTime() - KEEP_DAYS * 86400000).toISOString()).run();
  } catch (error) { if (!missingTable(error)) throw error; }
}
