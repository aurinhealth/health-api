// Usage statistics ("Share usage data", Petr 2026-12-10, privacy policy "Usage
// statistics"): how many accounts used a part of the app each day, and how many
// come back after 1, 7 and 30 days per sign-up week. Only counts are kept: per
// account just the last counted day and which names it was already counted for
// that day (so one account adds one per name and day), overwritten daily and
// deleted with the account. Never health values, texts, devices or IP addresses.
//
// Counted on the server from requests the app sends anyway for the service
// (legitimate interest, art. 6(1)(f) GDPR); the app sends nothing extra. An
// account is counted only once the app has told it (the setup's consent page
// or the one-time notice, art. 21(4)): that saves the user_consents row 'usage'.
// Turning the switch off withdraws it (objection, art. 21, no exceptions) and
// forgets the account's day. Older apps save no row, so nothing is counted.

// The index is the bit in usage_users.day_mask: only add at the end, never reorder.
// Neutral parts only: nothing whose opening tells about someone's body or health
// (no cycle, journal, health pause, metric or sleep pages: art. 9, CJEU C-184/20).
export const NAMES = ['active', 'today', 'training', 'food', 'health', 'coach', 'week_plan', 'gym_generate', 'workouts_generate'];
// The first day of a new account (Petr 2026-12-30): how many finish the setup and
// take a first step (an accepted activity, a logged meal or a saved goal, never
// which) within 24 hours of signing up. Kept per sign-up week in usage_retention
// under these two numbers instead of a day.
export const SETUP_DONE = -1, FIRST_STEP = -2;
// "Setup counted" and "first step counted" in day_mask, above every name. They
// outlive the day only until the day after sign-up, so one account counts once
// in its 24 hours.
const FIRST_DAY_BITS = { [SETUP_DONE]: 2 ** 29, [FIRST_STEP]: 2 ** 30 };
const BIT = new Map(NAMES.map((name, index) => [name, 2 ** index]));
// Counts and returns are kept this long (privacy policy).
export const KEEP_DAYS = 180;
export const USAGE_CONSENT_VERSION = '2026-12-10';

const ROUTES = new Map([
  ['GET /app/api/today', 'today'], ['GET /app/api/training', 'training'], ['GET /app/api/food-today', 'food'],
  ['GET /app/api/health', 'health'], ['POST /app/api/assistant', 'coach'], ['GET /app/api/week-plan', 'week_plan'],
  ['POST /app/api/gym/generate', 'gym_generate'], ['POST /app/api/workouts/generate', 'workouts_generate']
]);

const utcDay = (now = new Date()) => now.toISOString().slice(0, 10);

// What this isolate already counted today, so most requests write nothing.
const seen = new Map();
function alreadySeen(userId, day, bit) {
  return ((seen.get(`${userId}|${day}`) || 0) & bit) !== 0;
}
function remember(userId, day, bit) {
  if (seen.size > 5000) seen.clear();
  const key = `${userId}|${day}`;
  seen.set(key, (seen.get(key) || 0) | bit);
}
export function forgetSeen() { seen.clear(); }

// Counts one name for one account and day, once, only while the account's
// 'usage' row is given (checked in the same statement).
async function count(db, userId, name, day) {
  const bit = BIT.get(name);
  if (!bit || alreadySeen(userId, day, bit)) return false;
  const row = await db.prepare(`INSERT INTO usage_users (user_id, last_day, day_mask)
    SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM user_consents WHERE user_id = ?1 AND kind = 'usage' AND withdrawn_at IS NULL)
    ON CONFLICT(user_id) DO UPDATE SET day_mask = CASE WHEN last_day = excluded.last_day THEN day_mask | excluded.day_mask ELSE excluded.day_mask | (CASE WHEN EXISTS (SELECT 1 FROM users WHERE id = ?1 AND julianday(?2) - julianday(date(created_at)) < 2) THEN day_mask & ${2 ** 29 + 2 ** 30} ELSE 0 END) END, last_day = excluded.last_day
    WHERE last_day <> excluded.last_day OR (day_mask & excluded.day_mask) = 0
    RETURNING user_id`).bind(userId, day, bit).first();
  remember(userId, day, bit);
  if (!row) return false;
  const statements = [db.prepare('INSERT INTO usage_counts (day, name, users) VALUES (?, ?, 1) ON CONFLICT(day, name) DO UPDATE SET users = users + 1').bind(day, name)];
  // The first count of the day is a return: on the sign-up day and 1, 7 and 30 days after, per sign-up week (Monday).
  if (name === 'active') statements.push(db.prepare(`INSERT INTO usage_retention (cohort_week, day_n, users)
    SELECT date(created_at, 'weekday 0', '-6 days'), CAST(julianday(?2) - julianday(date(created_at)) AS INTEGER), 1 FROM users
    WHERE id = ?1 AND CAST(julianday(?2) - julianday(date(created_at)) AS INTEGER) IN (0, 1, 7, 30)
    ON CONFLICT(cohort_week, day_n) DO UPDATE SET users = users + 1`).bind(userId, day));
  await db.batch(statements);
  return true;
}

// The owner and the App Review account are not counted.
const counted = user => Boolean(user?.id) && !user.isOwner && !user.isReview;

// Every signed-in request: the day's activity and the part of the app it loads.
// Runs after the route (a timer, inside waitUntil) and never breaks the request.
export function noteRequest(db, ctx, user, method, pathname, now = new Date()) {
  if (!db || !counted(user)) return;
  const day = utcDay(now);
  const names = ['active'];
  const route = ROUTES.get(`${method} ${pathname}`);
  if (route) names.push(route);
  if (names.every(name => alreadySeen(user.id, day, BIT.get(name)))) return;
  const work = new Promise(resolve => setTimeout(resolve, 0))
    .then(async () => { for (const name of names) await count(db, user.id, name, day); })
    .catch(error => { if (!/no such table/i.test(String(error?.message))) console.error('Usage count failed', error.message); });
  ctx?.waitUntil ? ctx.waitUntil(work) : work;
  return work;
}

const later = (ctx, task) => {
  const work = new Promise(resolve => setTimeout(resolve, 0)).then(task)
    .catch(error => { if (!/no such table/i.test(String(error?.message))) console.error('Usage count failed', error.message); });
  ctx?.waitUntil?.(work);
  return work;
};
// One of the two, once per account, only while it shares usage data and within
// 24 hours of signing up (all checked in the statement that marks it).
function countFirstDay(db, ctx, user, kind, now) {
  // Asked once per isolate: most accounts are older than a day.
  if (!db || !counted(user) || alreadySeen(user.id, 'first', -kind)) return;
  return later(ctx, async () => {
    const bit = FIRST_DAY_BITS[kind];
    const row = await db.prepare(`INSERT INTO usage_users (user_id, last_day, day_mask) SELECT ?1, date(?2), ?3
      WHERE EXISTS (SELECT 1 FROM user_consents WHERE user_id = ?1 AND kind = 'usage' AND withdrawn_at IS NULL)
        AND EXISTS (SELECT 1 FROM users WHERE id = ?1 AND julianday(?2) - julianday(created_at) < 1)
      ON CONFLICT(user_id) DO UPDATE SET day_mask = day_mask | ?3 WHERE (day_mask & ?3) = 0 RETURNING user_id`).bind(user.id, now.toISOString(), bit).first();
    if (row) await db.prepare(`INSERT INTO usage_retention (cohort_week, day_n, users)
      SELECT date(created_at, 'weekday 0', '-6 days'), ?2, 1 FROM users WHERE id = ?1
      ON CONFLICT(cohort_week, day_n) DO UPDATE SET users = users + 1`).bind(user.id, kind).run();
    remember(user.id, 'first', -kind);
  });
}

// The setup finished for the first time (onboarding.js).
export function noteSetupDone(db, ctx, user, now = new Date()) { return countFirstDay(db, ctx, user, SETUP_DONE, now); }

// An activity accepted, a meal logged or a goal saved: the first of them counts.
export function noteFirstStep(db, ctx, user, now = new Date()) { return countFirstDay(db, ctx, user, FIRST_STEP, now); }

// A goal saved in the profile: a first step only after the setup, which saves one itself.
export function noteGoalSaved(db, userDb, ctx, user, now = new Date()) {
  if (!db || !counted(user) || alreadySeen(user.id, 'first', -FIRST_STEP)) return;
  return later(ctx, async () => {
    if (await userDb.prepare('SELECT 1 AS ok FROM user_setup WHERE user_id = ? AND completed_at IS NOT NULL').bind(user.id).first()) await noteFirstStep(db, null, user, now);
  });
}

// Given (true) or objected (false): the account's day is forgotten with it.
export function usageStatements(db, userId, on, now = new Date().toISOString()) {
  forgetSeenUser(userId);
  if (on) return [db.prepare("INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, 'usage', ?, ?, NULL) ON CONFLICT(user_id, kind) DO UPDATE SET version = excluded.version, granted_at = excluded.granted_at, withdrawn_at = NULL").bind(userId, USAGE_CONSENT_VERSION, now)];
  return [
    db.prepare("INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, 'usage', ?, ?, ?) ON CONFLICT(user_id, kind) DO UPDATE SET withdrawn_at = excluded.withdrawn_at").bind(userId, USAGE_CONSENT_VERSION, now, now),
    db.prepare('DELETE FROM usage_users WHERE user_id = ?').bind(userId)
  ];
}
function forgetSeenUser(userId) {
  for (const key of seen.keys()) if (key.startsWith(`${userId}|`)) seen.delete(key);
}

// Owner only: the counts of the last days and returns per sign-up week. Cells
// under 10 accounts are hidden, so no single account shows (privacy review).
export const MIN_CELL = 10;
const cell = n => (n >= MIN_CELL ? n : null);
export async function usageReport(db, { days = 30, now = new Date() } = {}) {
  const span = Math.min(Math.max(Number(days) || 30, 1), KEEP_DAYS);
  const from = utcDay(new Date(now.getTime() - (span - 1) * 86400000));
  const [counts, retention, off, first] = await Promise.all([
    db.prepare('SELECT day, name, users FROM usage_counts WHERE day >= ? ORDER BY day, name').bind(from).all(),
    db.prepare("SELECT cohort_week AS cohort, SUM(CASE WHEN day_n = 0 THEN users END) AS size, SUM(CASE WHEN day_n = 1 THEN users END) AS d1, SUM(CASE WHEN day_n = 7 THEN users END) AS d7, SUM(CASE WHEN day_n = 30 THEN users END) AS d30 FROM usage_retention GROUP BY cohort_week ORDER BY cohort_week DESC LIMIT 26").all(),
    db.prepare("SELECT COUNT(*) AS n FROM user_consents WHERE kind = 'usage' AND withdrawn_at IS NOT NULL").first(),
    // Over all sign-up weeks since the week these counts began (that one is not whole):
    // a week alone stays under 10 for long.
    db.prepare(`SELECT SUM(CASE WHEN day_n = 0 THEN users END) AS accounts, SUM(CASE WHEN day_n = ${SETUP_DONE} THEN users END) AS setup, SUM(CASE WHEN day_n = ${FIRST_STEP} THEN users END) AS step FROM usage_retention
      WHERE cohort_week > (SELECT MIN(cohort_week) FROM usage_retention WHERE day_n = ${SETUP_DONE})`).first()
  ]);
  return {
    from,
    counts: (counts.results || []).map(row => ({ day: row.day, name: row.name, users: cell(row.users) })),
    retention: (retention.results || []).map(row => ({ cohort: row.cohort, size: cell(row.size || 0), d1: cell(row.d1 || 0), d7: cell(row.d7 || 0), d30: cell(row.d30 || 0) })),
    firstDay: { accounts: cell(first?.accounts || 0), setup: cell(first?.setup || 0), step: cell(first?.step || 0) },
    sharingOff: cell(off?.n || 0)
  };
}

// Daily cleanup (02:x8 UTC).
export async function forgetOldUsage(db, now = new Date()) {
  const before = utcDay(new Date(now.getTime() - KEEP_DAYS * 86400000));
  await db.batch([
    db.prepare('DELETE FROM usage_counts WHERE day < ?').bind(before),
    db.prepare('DELETE FROM usage_retention WHERE cohort_week < ?').bind(before)
  ]);
}
