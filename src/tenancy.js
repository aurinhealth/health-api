import { L } from './lang.js';
import { routedUserDb, TARGET_KIND } from './user-data-routing.js';
import { inheritAiLimits } from './ai-limit-memory.js';
import { readOnlySql, withD1Retry } from './d1-retry.js';
import { batchingD1 } from './d1-batch.js';
import { viaBatcher } from './request-timing.js';
import { allowClient, releaseClient, allowSite, releaseSite } from './ip-rate-limit.js';
import { sessionSecret } from './dashboard-auth.js';
// Multi-user support: every personal row carries user_id, requests run with a
// user-scoped env, and the schema upgrade that adds user_id to existing tables.

const TENANCY_VERSION = "1";
const LOCK_STALE_MS = 5 * 60 * 1000;

// Tables holding one person's data. `pk` replaces a natural primary key with a
// per-user composite key, `unique` replaces a natural unique key, `indexes`
// are (re)created after the rebuild. Tables with an integer `id` keep it.
export const PERSONAL_TABLES = {
  health_datapoints: {
    unique: [["user_id", "source_family", "data_type", "external_id"]],
    indexes: [["user_id", "data_type", "sample_time DESC"], ["user_id", "source_family", "data_type", "start_time"]]
  },
  // Per hour and source, what Today and the source choice add up (hour-summary.js),
  // and the types a Google sync changed until the source is chosen (apple-health.js).
  health_hour_summary: { pk: ["user_id", "hour", "source_family"] },
  health_pending: { pk: ["user_id", "data_type"] },
  food_logs: { indexes: [["user_id", "consumed_date", "consumed_at"]] },
  personal_foods: { pk: ["user_id", "food_key"] },
  food_google_exports: { pk: ["user_id", "entry_id"] },
  strength_sets: { unique: [["user_id", "source_key"]] },
  gym_plans: { pk: ["user_id", "workout_date"] },
  gym_coach_pending: { pk: ["user_id", "workout_date"] },
  gym_morning_changes: { pk: ["user_id", "workout_date"] },
  gym_plan_cancellations: { pk: ["user_id", "workout_date"] },
  week_revisions: { pk: ["user_id", "date"] },
  week_checks: { pk: ["user_id", "date"] },
  dashboard_profile: { pk: ["user_id", "id"] },
  coach_inbox: { indexes: [["user_id", "created_at DESC"]] },
  coach_week_drafts: { indexes: [["user_id", "chat_id", "id DESC"]] },
  sync_status: { pk: ["user_id", "sync_name"] },
  connection_credentials: { pk: ["user_id", "provider"] },
  // The account at a service its webhooks name (connection-secrets.js).
  connection_accounts: { pk: ["user_id", "provider"] },
  // Created with user_id from the start (workout-library.js); listed so the
  // scoped database enforces the filter.
  training_capabilities: { pk: ["user_id", "sport", "system"] },
  workout_feedback: {},
  coach_reflections: {},
  fluid_log: {},
  // Food and drinks from other apps deleted in Aurin only (apple-food.js).
  apple_food_hidden: { pk: ["user_id", "kind", "external_id"] },
  workout_schedule_links: {},
  training_profile: {},
  week_plan_preferences: {},
  week_plan_overrides: {},
  // The free minutes per day from the iPhone calendar (calendar-free.js).
  calendar_free: { pk: ["user_id", "date"] },
  athlete_state: {},
  assistant_chats: {},
  assistant_messages: {},
  // Thumbs up/down under the coach's answers: the answer's id and a reason, no text (assistant-chats.js).
  assistant_feedback: {},
  // The coach's memory between chats (coach-notes.js): a note per day with
  // chats, the summary of a long chat's older part, and the days waiting for
  // their note (central, coach_note_queue).
  coach_notes: { pk: ["user_id", "day"] },
  assistant_chat_summaries: { pk: ["user_id", "chat_id"] },
  coach_note_queue: { pk: ["user_id", "day"] },
  exercise_videos: {},
  api_cache_versions: {},
  ai_usage: {},
  // The weekly allowance of coach messages (coach-allowance.js).
  coach_messages: {},
  // AI photos of food read this month without Pro (food-photo-trial.js).
  food_photo_trial: { pk: ["user_id", "month"] },
  // What a deleted account of the same person used this week (ai-limit-memory.js).
  coach_carryover: {},
  // Extra coach messages bought in the app and how many were used (coach-packs.js).
  coach_pack_purchases: {},
  coach_pack_balance: {},
  user_setup: {}, subscriptions: {}, local_workouts: {}, workout_exports: {},
  // Which account holds each App Store subscription, and its newest record (app-store.js).
  store_originals: {},
  // The history of Apple's notifications for the owner's overview (app-store.js recordStoreEvent).
  store_events: {},
  personal_recipes: {}, recipe_contributions: {}, food_contributions: {}, food_reports: {},
  // Saved and hidden recipes of the library (recipes.js).
  recipe_marks: {},
  // The dish of each meal per cooking period (recipes.js meal_plans).
  meal_plans: {},
  user_language: {}, user_time_zone: {}, recovery_sessions: {}, user_consents: {},
  // Every consent given and taken back (migration 0043, written by its triggers).
  consent_events: {},
  // The last counted day for usage statistics (usage-stats.js).
  usage_users: {},
  // The coach's daily sentence per screen (screen-texts.js).
  ai_screen_texts: {},
  // Sign-in: linked Apple IDs (apple-login.js) and passkeys (passkeys.js),
  // created with user_id.
  user_identities: {},
  user_passkeys: {},
  // Problems reported from the app (support-report.js) and replayed offline
  // writes (idempotency.js).
  support_reports: {},
  // Corrections of catalogue foods waiting for the owner (food-suggestions.js).
  food_suggestions: {},
  client_requests: {},
  // Thumbs up/down on exercises and ratings of generated workouts (exercise-feedback.js).
  exercise_preferences: {},
  workout_ratings: {},
  // Exercises pinned to the top of Rekordy (pinned-exercises.js).
  pinned_exercises: { pk: ["user_id", "exercise"] },
  // The athlete's own notes on exercises (exercise-notes.js).
  exercise_notes: { pk: ["user_id", "exercise"] },
  // Synchronizace: where the user sends data and what each send did (sync-destinations.js).
  sync_preferences: {},
  sync_sends: {},
  // The morning check-in (morning-checkin.js) and the threshold estimates and
  // tests offered from the data (threshold-check.js).
  morning_checkins: {},
  threshold_checks: {},
  // Cycle tracking (cycle-store.js): the settings and the logged days.
  cycle_settings: {},
  cycle_days: {},
  // The morning readiness locked for the day (readiness-lock.js).
  readiness_locks: { pk: ["user_id", "date"] },
  strain_targets: { pk: ["user_id", "date"] },
  // The athlete's training plans (training-plans.js).
  training_plans: {},
  // Pairings made by hand (manual-pairs.js) and the choice of an activity's
  // calories (activity-energy-choices.js).
  manual_activity_pairs: { pk: ["user_id", "planned_id"] },
  coach_picks: { pk: ["user_id", "date"] },
  day_decisions: { pk: ["user_id", "date"] },
  coach_pick_less: { pk: ["user_id", "kind"] },
  coach_pick_details: { pk: ["user_id", "date"] },
  activity_type_overrides: { pk: ["user_id", "activity_key"] },
  activity_energy_choices: { pk: ["user_id", "activity_id"] },
  // The app's push device tokens and the once-a-day guard of the pushes (push.js).
  push_tokens: { pk: ["user_id", "token"] },
  push_log: { pk: ["user_id", "kind", "local_date"] },
  // The finished days of the water Build-up (water-goal.js).
  water_build: { pk: ["user_id", "since", "date"] },
  activity_undo: { pk: ["user_id", "token"] },
  // Moje tréninky and Od přátel, and the links the athlete shared (workout-templates.js).
  saved_workouts: { pk: ["user_id", "id"] },
  // A saved ride or run as it was planned for a day (workout-templates.js).
  planned_own_workouts: { pk: ["user_id", "id"] },
  // The AI's own rides and runs for a day (ai-workout-compose.js).
  ai_workouts: { pk: ["user_id", "id"] },
  workout_shares: {},
  // Deník, the habit journal (journal-store.js): the pinned and own items, and
  // the answers per day and item.
  journal_settings: {},
  journal_entries: { pk: ["user_id", "date", "item_key"] },
  // The app's own settings, kept for a new install (app-settings.js).
  app_settings: {},
  // The profile photo (profile-photo.js).
  profile_photos: {},
  // Aurin's own VO2max and ages, one row a day (own-vo2max-store.js).
  fitness_estimates: { pk: ["user_id", "date"] },
  // One row a week of training per sport (training-history.js trainingWeeks).
  training_weeks: { pk: ["user_id", "week"] },
  // Eaten and the frozen targets of each day (nutrition-days.js).
  nutrition_days: { pk: ["user_id", "date"] },
  // When the Pro banner was closed and how often (pro-banner.js).
  pro_banner: {},
  // The chips under a coach question the server asked (coach-questions.js).
  coach_questions: {},
  // Missed workouts let go on Today's coach card (missed-workout.js).
  missed_decisions: { pk: ["user_id", "item_key"] },
  // Weekly recalculation decisions and undo backups (week-recalc.js).
  week_recalc_state: { pk: ["user_id", "week_start"] },
  // Linked household memberships and daily meal portion factors (household.js, central DB).
  household_members: { pk: ["household_id", "user_id"] },
  household_portions: { pk: ["household_id", "user_id", "date", "meal"] }
};
const PERSONAL_TABLE_PATTERN = new RegExp("\\b(" + Object.keys(PERSONAL_TABLES).join("|") + ")\\b", "i");

let tenancyReady = false;

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

// An address of plain ASCII characters. toLowerCase turns some other letters into ASCII ones
// (U+212A KELVIN SIGN into "k"), so such an address could name someone else's account: a new
// account or a new address of an account takes only plain ones. Existing accounts keep theirs
// (security review 2026-11-04, point 32).
export const plainEmail = value => /^[\x21-\x7e]+$/.test(String(value || "").trim());

export function ownerEmail(env) {
  return normalizeEmail(env.OWNER_EMAIL);
}

// Handlers make sure their tables exist (CREATE … IF NOT EXISTS) on every
// request. Each is a write that D1 runs on the primary, one at a time, so once a
// statement has succeeded on this database in this isolate it is not sent again.
// The same for ALTER TABLE … ADD COLUMN, which handlers try on every request
// for a column added later: once it has run, or failed because the column is
// already there, it is not sent again (2026-11-08: four failing writes on every
// coach card and Today, each of which also emptied the request's read memo).
const IDEMPOTENT_SCHEMA = /^\s*(CREATE\s+(UNIQUE\s+)?(TABLE|INDEX)\s+IF\s+NOT\s+EXISTS|ALTER\s+TABLE\s+[a-z_][a-z_0-9]*\s+ADD\s+(COLUMN\s+)?[a-z_])/i;
const schemaDoneByDb = new WeakMap();
// A new copy of the server still sent them all on its first request: with few
// users most requests start a new copy, and on 2026-11-17 such a first workout
// pick made ~100 trips to the account's database, most of them these (some
// sent twice, by two handlers at once). The statements done are therefore also
// kept in the data center's cache, per release and database, and a new copy
// starts from that list. It is read by each request that needs it until one
// has it (never one request's promise awaited by another: api-cache.js endedRequestError).
// An hour: a table lost without a release (a Time Travel restore, a manual
// DROP) is made again by new copies within it, or at once by a release.
const SCHEMA_TTL_SECONDS = 3600;
const schemaLoaded = new WeakSet();
const schemaStore = () => globalThis.caches?.default || null;
function schemaKeeper(db, schemaDone, key) {
  const store = key ? schemaStore() : null;
  if (!store) return { known: () => null, keep() {} };
  let reading = null, saving = false;
  return {
    known: () => schemaLoaded.has(db) ? null : reading ||= store.match(key)
      .then(hit => hit ? hit.json() : [])
      .then(list => { for (const sql of Array.isArray(list) ? list : []) schemaDone.add(sql); schemaLoaded.add(db); })
      .catch(() => {}),
    // One write for the statements one request adds in a moment.
    keep() {
      if (saving) return;
      saving = true;
      setTimeout(() => {
        saving = false;
        store.put(key, new Response(JSON.stringify([...schemaDone]), { headers: { "Content-Type": "application/json", "Cache-Control": "max-age=" + SCHEMA_TTL_SECONDS } })).catch(() => {});
      }, 0);
    }
  };
}
const REAL = Symbol("statement");
function schemaStatement(statement, sql, schemaDone, keeper, running) {
  return {
    [REAL]: statement,
    bind: (...values) => schemaStatement(statement.bind(...values), sql, schemaDone, keeper, running),
    async run() {
      // The trips are counted where they happen (d1-batch.js): one skipped or shared here is none.
      viaBatcher.seen = true;
      const known = keeper.known();
      if (known) await known;
      if (schemaDone.has(sql)) return { success: true, results: [], meta: { changes: 0 } };
      // Two handlers of this request asking for the same table at once: one statement.
      if (!running.has(sql)) {
        const result = Promise.resolve().then(() => statement.run());
        running.set(sql, result);
        result.then(() => true, error => /duplicate column/i.test(String(error?.message || error)))
          .then(done => { if (done) { schemaDone.add(sql); keeper.keep(); } running.delete(sql); });
      }
      return running.get(sql);
    },
    first: (...args) => statement.first(...args),
    all: (...args) => statement.all(...args),
    raw: (...args) => statement.raw(...args)
  };
}

// A database blip (d1-retry.js) is tried again: a read after any of them, a
// write only when it never ran.
function retriedStatement(statement, sql, target = null) {
  const read = readOnlySql(sql);
  return {
    [REAL]: statement?.[REAL] || statement,
    bind: (...values) => retriedStatement(statement.bind(...values), sql, target),
    run: (...args) => withD1Retry(() => statement.run(...args), { read, target }),
    first: (...args) => withD1Retry(() => statement.first(...args), { read, target }),
    all: (...args) => withD1Retry(() => statement.all(...args), { read, target }),
    raw: (...args) => withD1Retry(() => statement.raw(...args), { read, target })
  };
}

// The central database as handlers see it (RAW_DB): the same blips tried again.
export function retryingDb(db) {
  if (!db?.prepare) return db;
  return {
    prepare: query => retriedStatement(db.prepare(query), query, "core"),
    batch: statements => withD1Retry(() => db.batch(statements.map(s => s?.[REAL] || s)), { read: false, target: "core" }),
    exec: query => db.exec(query),
    dump: () => db.dump()
  };
}

// One request that only reads asks D1 the same thing many times: the coach's
// three weeks read the profile and the latest weight for every day (about 190
// of a coach card's 420 queries were repeats). With `memo`, an identical read
// of these tables (same SQL, same values) gets the first answer again, within
// this request only. A write through this database forgets the kept reads of
// the table it writes, so a request still sees its own writes; a write whose
// table is not clear (WITH … INSERT, exec) forgets them all. Reads in a batch
// forget nothing. Tables that other users' requests or the sync jobs change
// while a request waits for them (sync status, connection secrets, AI slots)
// are never kept; the plan tables only the user's own requests write.
const MEMO_TABLES = new Set(["health_datapoints", "food_logs", "dashboard_profile", "strength_sets", "gym_plans", "gym_plan_cancellations", "readiness_locks", "cycle_settings", "athlete_state", "user_setup",
  "training_weeks", "training_plans", "week_plan_preferences", "week_plan_overrides", "training_capabilities", "training_profile"]);
const KNOWN_TABLES = new Set([...Object.keys(PERSONAL_TABLES), ...MEMO_TABLES]);
// The tables a read may be kept for, or null when it may not be kept.
function memoTables(sql) {
  if (!readOnlySql(sql)) return null;
  const code = String(sql).replace(/'(?:''|[^'])*'|--[^\n]*|\/\*[\s\S]*?\*\//g, " ").toLowerCase();
  const from = [...code.matchAll(/\b(?:from|join)\s+([a-z_][a-z_0-9]*)/g)].map(m => m[1]);
  const tables = (code.match(/[a-z_][a-z_0-9]*/g) || []).filter(w => KNOWN_TABLES.has(w));
  return from.length > 0 && from.every(t => MEMO_TABLES.has(t)) && tables.every(t => MEMO_TABLES.has(t)) ? [...new Set([...from, ...tables])] : null;
}
export function memoizableSql(sql) {
  return memoTables(sql) !== null;
}
// The one table a write changes (INSERT/REPLACE INTO t, UPDATE t, DELETE FROM t),
// or null when that is not clear. No trigger or foreign key of the user's
// tables writes another table.
export function writtenTable(sql) {
  const match = String(sql).match(/^\s*(?:INSERT(?:\s+OR\s+[a-z]+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+[a-z]+)?|DELETE\s+FROM)\s+([a-z_][a-z_0-9]*)/i);
  return match ? match[1].toLowerCase() : null;
}
function forgetWritten(memo, sql) {
  if (readOnlySql(sql) || IDEMPOTENT_SCHEMA.test(sql)) return;
  const table = writtenTable(sql);
  if (!table) { memo.clear(); return; }
  for (const [key, entry] of memo) if (entry.tables.includes(table)) memo.delete(key);
}
const plainValue = v => v === null || ["string", "number", "boolean"].includes(typeof v);
function memoStatement(statement, sql, memo, values = []) {
  const tables = values.every(plainValue) ? memoTables(sql) : null;
  const forget = async (kind, args) => {
    forgetWritten(memo, sql);
    try { return await statement[kind](...args); } finally { forgetWritten(memo, sql); }
  };
  const read = (kind, args) => {
    // CREATE … IF NOT EXISTS and ADD COLUMN change no rows (handlers run them on every request).
    if (!tables) return readOnlySql(sql) || IDEMPOTENT_SCHEMA.test(sql) ? statement[kind](...args) : forget(kind, args);
    const key = JSON.stringify([kind, sql, values, args]);
    let pending = memo.get(key)?.pending;
    if (!pending) {
      pending = statement[kind](...args);
      memo.set(key, { pending, tables });
      pending.catch(() => { if (memo.get(key)?.pending === pending) memo.delete(key); });
    }
    // A copy each time: callers change the rows they get.
    return pending.then(value => structuredClone(value));
  };
  return {
    [REAL]: statement?.[REAL] || statement,
    bind: (...next) => memoStatement(statement.bind(...next), sql, memo, next),
    run: (...args) => read("run", args),
    first: (...args) => read("first", args),
    all: (...args) => read("all", args),
    raw: (...args) => read("raw", args)
  };
}

// The second line of the guard below (security check 2026-11-04, N7): a
// statement on personal tables should also be bound to this user's id. For
// now it only logs, once per statement text in an isolate, so the owner can
// see in the Worker logs whether any query would be refused before it is
// switched on. Checking costs no database read.
const ID_GUARD_LOGGED = new Set();
const ID_GUARD_LOG_LIMIT = 200;
// A value bound to LIMIT or OFFSET is a count, not the user's id, even when it equals it (audit
// 2026-11-24 point 10); the ?s are counted in order, so this holds for plain ? placeholders only.
const isId = (v, id) => (typeof v === "number" || typeof v === "bigint" || (typeof v === "string" && /^\d+$/.test(v))) && Number(v) === id;
const countSlots = sql => /\?\d/.test(sql) || !/\b(LIMIT|OFFSET)\b/i.test(sql) ? new Set() : new Set([...sql.matchAll(/\?/g)].map((m, i) => /\b(LIMIT|OFFSET)\s*$|\bLIMIT\s*\?\s*,\s*$/i.test(sql.slice(0, m.index)) ? i : -1).filter(i => i >= 0));
const boundToUser = (values, id, sql = "") => { const counts = countSlots(sql); return values.some((v, i) => !counts.has(i) && isId(v, id)); };
export function unboundUserQuery(sql, values, id) {
  if (/^\s*(CREATE|ALTER|DROP|PRAGMA)\b/i.test(sql) || !PERSONAL_TABLE_PATTERN.test(sql)) return false;
  return !boundToUser(values || [], id, sql);
}
function noteUnboundUser(sql, values, id) {
  if (!unboundUserQuery(sql, values, id)) return;
  const text = sql.replace(/\s+/g, " ").slice(0, 160);
  if (ID_GUARD_LOGGED.has(text) || ID_GUARD_LOGGED.size >= ID_GUARD_LOG_LIMIT) return;
  ID_GUARD_LOGGED.add(text);
  console.warn("Personal-data query not bound to the user's id (log only):", text);
}
const GUARDED = Symbol("guarded");
function idGuardStatement(statement, sql, id, values = []) {
  const checked = kind => (...args) => { noteUnboundUser(sql, values, id); return statement[kind](...args); };
  return {
    [REAL]: statement?.[REAL] || statement,
    [GUARDED]: { sql, values },
    bind: (...next) => idGuardStatement(statement.bind(...next), sql, id, next),
    run: checked("run"),
    first: checked("first"),
    all: checked("all"),
    raw: checked("raw")
  };
}

// A D1 facade that refuses statements touching personal tables unless they
// mention user_id, so a missed WHERE clause fails instead of leaking data.
export function scopedDb(db, userId, { memo = false, schemaKey = null } = {}) {
  if (!db) return db;
  const id = Number(userId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("A user id is required for database access");
  if (!schemaDoneByDb.has(db)) schemaDoneByDb.set(db, new Set());
  const schemaDone = schemaDoneByDb.get(db), keeper = schemaKeeper(db, schemaDone, schemaKey), running = new Map();
  const check = query => {
    const sql = String(query);
    if (/^\s*(CREATE|ALTER|DROP|PRAGMA)\b/i.test(sql)) return;
    if (PERSONAL_TABLE_PATTERN.test(sql) && !/\buser_id\b/i.test(sql)) {
      throw new Error("Unscoped query on personal data: " + sql.replace(/\s+/g, " ").slice(0, 120));
    }
  };
  const reads = memo ? new Map() : null;
  return {
    userId: id,
    prepare(query) {
      check(query);
      const statement = db.prepare(query);
      const retried = retriedStatement(IDEMPOTENT_SCHEMA.test(query) ? schemaStatement(statement, String(query), schemaDone, keeper, running) : statement, query, statement?.[TARGET_KIND] || null);
      return idGuardStatement(reads ? memoStatement(retried, String(query), reads) : retried, String(query), id);
    },
    async batch(statements) {
      for (const s of statements) if (s?.[GUARDED]) noteUnboundUser(s[GUARDED].sql, s[GUARDED].values, id);
      const forget = () => { if (reads) for (const s of statements) { if (s?.[GUARDED]) forgetWritten(reads, s[GUARDED].sql); else reads.clear(); } };
      forget();
      try { return await withD1Retry(() => db.batch(statements.map(s => s?.[REAL] || s)), { read: false, target: statements[0]?.[REAL]?.[TARGET_KIND] || null }); } finally { forget(); }
    },
    exec(query) { check(query); reads?.clear(); return db.exec(query); },
    dump() { throw new Error("dump is not available on a user-scoped database"); }
  };
}

// The cache key of the tables done on env's databases in this release (scopedDb):
// the food catalogue can move to its own database without a release.
function schemaKey(env) {
  const release = env.CF_VERSION_METADATA?.id;
  if (!release) return null;
  return "https://cache.internal/schema/" + encodeURIComponent(env.ENVIRONMENT || "production") + "/" + encodeURIComponent(release) + "/" + encodeURIComponent(env.USER_DATA_SHARD || "legacy") + "/" + encodeURIComponent(env.FOOD_CATALOG_STATE || "legacy");
}

// The env every handler sees for one user: scoped DB, identity, and no access
// to the owner's legacy global credentials unless this is the owner.
export function userEnv(env, user, { memo = false } = {}) {
  // CONSENT_REQUIRED: AI for this user runs only with their consent (consent.js).
  // Reads started side by side go to each database in one trip (d1-batch.js).
  const core = batchingD1(env.DB);
  const data = env.USER_DATA_DB || env.FOOD_CATALOG_DB ? routedUserDb(core, batchingD1(env.USER_DATA_DB || env.DB), PERSONAL_TABLES, batchingD1(env.FOOD_CATALOG_DB || env.DB)) : core;
  const scoped = { ...env, DB: scopedDb(data, user.id, { memo, schemaKey: schemaKey(env) }), RAW_DB: retryingDb(core), USER_ID: user.id, USER_EMAIL: user.email, USER_ROLE: user.role, USER_IS_OWNER: user.isOwner === true, CONSENT_REQUIRED: true };
  if (!scoped.USER_IS_OWNER) {
    delete scoped.GOOGLE_REFRESH_TOKEN;
    delete scoped.INTERVALS_API_KEY;
  }
  return scoped;
}

// Each call upgrades for at most this long; large tables are copied in chunks
// across several requests or cron runs, so no single D1 query gets too big.
const UPGRADE_BUDGET_MS = 20 * 1000;
const COPY_CHUNK_ROWS = 5000;

// Workers Builds preview versions share the production database, so only the
// production hostname (and cron runs, which previews never get) may upgrade it.
// The workers.dev address is off (wrangler.jsonc workers_dev).
// The test server has its own database and upgrades it from its APP_ORIGIN.
const PRODUCTION_HOSTS = new Set(["aurin.health"]);
export function mayUpgradeFrom(request, env = {}) {
  if (!request) return true;
  const host = new URL(request.url).hostname;
  if (env.ENVIRONMENT === "staging") return Boolean(env.APP_ORIGIN) && new URL(env.APP_ORIGIN).hostname === host;
  return PRODUCTION_HOSTS.has(host);
}

export async function ensureTenancy(db, env, { budgetMs = UPGRADE_BUDGET_MS, chunkRows = COPY_CHUNK_ROWS, request = null } = {}) {
  if (tenancyReady || !db) return;
  // The first trips of every new copy of the Worker, before any page: a busy database is
  // asked again, and the table is made only where it is missing (load test 2026-12-23).
  const core = retryingDb(db);
  const versionRow = () => core.prepare("SELECT value FROM schema_meta WHERE key='tenancy_version'").first();
  const version = await versionRow().catch(async error => {
    if (!/no such table/i.test(String(error?.message || error))) throw error;
    await core.prepare("CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
    return versionRow();
  });
  if (version?.value === TENANCY_VERSION) { tenancyReady = true; return; }

  const owner = ownerEmail(env);
  if (!owner) throw new Error("OWNER_EMAIL is not configured");
  if (!mayUpgradeFrom(request, env)) throw new TenancyUpgradeInProgress("The database has not been upgraded yet; previews cannot upgrade it.");
  if (!(await acquireLock(db))) throw new TenancyUpgradeInProgress();
  const deadline = Date.now() + budgetMs;
  try {
    await db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        google_sub TEXT UNIQUE,
        name TEXT,
        role TEXT NOT NULL DEFAULT 'user',
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_login_at TEXT,
        session_epoch INTEGER NOT NULL DEFAULT 0
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS user_invites (
        email TEXT PRIMARY KEY,
        invited_by INTEGER,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`),
      db.prepare("INSERT INTO users(email, role) VALUES(?, 'admin') ON CONFLICT(email) DO UPDATE SET role='admin'").bind(owner)
    ]);
    const ownerRow = await db.prepare("SELECT id FROM users WHERE email=?").bind(owner).first();
    for (const [table, spec] of Object.entries(PERSONAL_TABLES)) {
      if (!(await upgradeTable(db, table, spec, ownerRow.id, deadline, chunkRows))) throw new TenancyUpgradeInProgress();
    }
    await db.prepare("INSERT INTO schema_meta(key, value) VALUES('tenancy_version', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP").bind(TENANCY_VERSION).run();
    tenancyReady = true;
  } finally {
    await db.prepare("DELETE FROM schema_meta WHERE key='tenancy_lock'").run();
  }
}

export class TenancyUpgradeInProgress extends Error {
  constructor(message = "Database upgrade in progress, try again in a minute.") { super(message); this.name = "TenancyUpgradeInProgress"; }
}

async function acquireLock(db) {
  const now = Date.now();
  const inserted = await db.prepare("INSERT INTO schema_meta(key, value) VALUES('tenancy_lock', ?) ON CONFLICT(key) DO NOTHING").bind(String(now)).run();
  if (inserted.meta?.changes) return true;
  const lock = await db.prepare("SELECT value FROM schema_meta WHERE key='tenancy_lock'").first();
  if (lock && now - Number(lock.value) > LOCK_STALE_MS) {
    const taken = await db.prepare("UPDATE schema_meta SET value=? WHERE key='tenancy_lock' AND value=?").bind(String(now), lock.value).run();
    return Boolean(taken.meta?.changes);
  }
  return false;
}

// Rebuilds an existing table with user_id and per-user keys, copying every
// column it actually has (the production schema of some tables predates this
// repository). Rows are copied in rowid order and the progress is stored, so an
// interrupted upgrade resumes where it stopped; the old and new tables are
// swapped in one batch at the end. Returns false when the time budget ran out.
// Tables that do not exist yet are created later by their code.
async function upgradeTable(db, table, spec, ownerId, deadline, chunkRows) {
  const master = await db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").bind(table).first();
  if (!master) return true;
  const columns = (await db.prepare(`PRAGMA table_info(${table})`).all()).results || [];
  if (columns.some(c => c.name === "user_id")) return true;
  const plan = rebuildPlan(table, spec, columns, /AUTOINCREMENT/i.test(master.sql || ""), ownerId);
  const cursorKey = `tenancy_cursor:${table}`;
  const tempExists = await db.prepare("SELECT 1 AS present FROM sqlite_master WHERE type='table' AND name=?").bind(plan.temp).first();
  if (!tempExists) {
    await db.batch([
      db.prepare(plan.create),
      db.prepare("INSERT INTO schema_meta(key, value) VALUES(?, '0') ON CONFLICT(key) DO UPDATE SET value='0'").bind(cursorKey)
    ]);
  }
  let cursor = Number((await db.prepare("SELECT value FROM schema_meta WHERE key=?").bind(cursorKey).first())?.value || 0);
  // At least one chunk per call, so every run makes progress.
  for (let chunk = 0; ; chunk++) {
    if (chunk > 0 && Date.now() >= deadline) return false;
    const last = await db.prepare(`SELECT MAX(rowid) AS last FROM (SELECT rowid FROM ${table} WHERE rowid > ? ORDER BY rowid LIMIT ?)`).bind(cursor, chunkRows).first();
    if (last?.last == null) break;
    await db.batch([
      db.prepare(plan.copy).bind(cursor, last.last),
      db.prepare("UPDATE schema_meta SET value=?, updated_at=CURRENT_TIMESTAMP WHERE key=?").bind(String(last.last), cursorKey)
    ]);
    cursor = Number(last.last);
  }
  await db.batch([...plan.swap.map(sql => db.prepare(sql)), db.prepare("DELETE FROM schema_meta WHERE key=?").bind(cursorKey)]);
  return true;
}

export function rebuildPlan(table, spec, columns, autoincrement, ownerId) {
  const temp = `${table}__tenancy`;
  const names = columns.map(c => c.name);
  const intPk = !spec.pk && columns.filter(c => c.pk).length === 1 && columns.find(c => c.pk && /^INTEGER$/i.test(c.type));
  const defs = [`user_id INTEGER NOT NULL`];
  for (const c of columns) {
    let def = `${quote(c.name)} ${c.type || ""}`.trim();
    if (intPk && c.pk) def += " PRIMARY KEY" + (autoincrement ? " AUTOINCREMENT" : "");
    else if (c.notnull) def += " NOT NULL";
    // Parenthesised so expression defaults such as datetime('now') stay valid.
    if (c.dflt_value != null && !(intPk && c.pk)) def += ` DEFAULT (${c.dflt_value})`;
    defs.push(def);
  }
  if (spec.pk) defs.push(`PRIMARY KEY (${spec.pk.map(quote).join(", ")})`);
  for (const unique of spec.unique || []) defs.push(`UNIQUE (${unique.map(quote).join(", ")})`);
  const columnList = names.map(quote).join(", ");
  return {
    temp,
    create: `CREATE TABLE ${temp} (${defs.join(", ")})`,
    // OR IGNORE keeps a repeated chunk (after an interrupted run) harmless.
    copy: `INSERT OR IGNORE INTO ${temp} (user_id, ${columnList}) SELECT ${Number(ownerId)}, ${columnList} FROM ${table} WHERE rowid > ? AND rowid <= ? ORDER BY rowid`,
    swap: [
      `DROP TABLE ${table}`,
      `ALTER TABLE ${temp} RENAME TO ${table}`,
      // Only indexes whose columns this table actually has.
      ...(spec.indexes || []).map((cols, i) => [cols, i]).filter(([cols]) => cols.every(col => col === "user_id" || names.includes(col.split(" ")[0])))
        .map(([cols, i]) => `CREATE INDEX IF NOT EXISTS idx_${table}_user_${i} ON ${table}(${cols.join(", ")})`)
    ]
  };
}

function quote(name) {
  return /^[a-z_][a-z0-9_]*$/i.test(name) ? name : `"${String(name).replace(/"/g, '""')}"`;
}

// Users and invitations.

// The admin is whoever OWNER_EMAIL names now. users.role is not read for it: it
// was written once for the owner of the day and never taken away, so an earlier
// owner would have stayed an admin after OWNER_EMAIL changed (security audit
// 2026-11, SEC-006).
export function publicUser(row, env) {
  if (!row) return null;
  const isOwner = normalizeEmail(row.email) === ownerEmail(env);
  return { id: row.id, email: row.email, name: row.name || null, role: isOwner ? "admin" : "user", isAdmin: isOwner, isOwner };
}

// With sessionEpoch: the epoch a session cookie has to carry (dashboard-auth.js).
// healthPaused: the user took back the consent to health data (health-pause.js);
// healthConsent: it is given (false: never given, null: no consents table).
// Both read with the row by the consents' primary key.
export async function findUser(db, id, env) {
  const row = await db.prepare("SELECT id, email, name, role, disabled, session_epoch, (SELECT CASE WHEN k.withdrawn_at IS NULL THEN 'given' ELSE 'paused' END FROM user_consents k WHERE k.user_id = users.id AND k.kind = 'health') AS health FROM users WHERE id=?").bind(Number(id)).first()
    .catch(error => /no such table: user_consents/i.test(String(error?.message)) ? db.prepare("SELECT id, email, name, role, disabled, session_epoch FROM users WHERE id=?").bind(Number(id)).first() : Promise.reject(error));
  if (!row || row.disabled) return null;
  return { ...publicUser(row, env), sessionEpoch: Number(row.session_epoch) || 0, healthPaused: row.health === 'paused', healthConsent: row.health === undefined ? null : row.health === 'given' };
}

// Signs the user out of every device: sessions carry the epoch and only the
// current one counts. Returns the new epoch.
export async function bumpSessionEpoch(db, id) {
  const row = await db.prepare("UPDATE users SET session_epoch = session_epoch + 1 WHERE id=? RETURNING session_epoch").bind(Number(id)).first();
  return Number(row?.session_epoch) || 0;
}

// The account the deploy smoke test (a GitHub Actions token, dashboard-auth.js)
// acts as, never the owner's, so the public CI logs can never show anyone's
// health data (security audit 2026-11, SEC-010). SMOKE_USER_EMAIL is an address
// nobody receives mail at. The account is made on first use and disabled: no
// sign-in, session, cron job or webhook reaches it, and it holds no data (the
// smoke test only reads and previews). An address a real account already uses
// is never taken over: then there is no smoke account and the check fails.
export async function smokeUser(db, env) {
  const address = normalizeEmail(env?.SMOKE_USER_EMAIL);
  if (!address || address === ownerEmail(env)) return null;
  await db.prepare("INSERT INTO users(email, name, role, disabled) VALUES(?, 'Deploy check', 'user', 1) ON CONFLICT(email) DO NOTHING").bind(address).run();
  const row = await db.prepare("SELECT id, email, name, role, disabled FROM users WHERE email=?").bind(address).first();
  return row?.disabled ? publicUser(row, env) : null;
}

export async function ownerUser(db, env) {
  const row = await db.prepare("SELECT id, email, name, role, disabled FROM users WHERE email=?").bind(ownerEmail(env)).first();
  return row && !row.disabled ? publicUser(row, env) : null;
}

// Signs a verified Google identity in. Only the owner, existing users and
// invited emails get an account; the invitation is consumed on first login.
// The Google address names a new account only: an existing one keeps its own
// e-mail (changed in Settings → Účet, or OWNER_EMAIL for the owner), so signing
// in with the same Google account after a change finds the same account.
export async function signInGoogleUser(db, env, { sub, email, name, request = null }) {
  const address = normalizeEmail(email);
  if (!sub || !address) return null;
  let row = await db.prepare("SELECT id, email, name, role, disabled, google_sub FROM users WHERE google_sub=?").bind(String(sub)).first();
  if (!row) {
    if (!plainEmail(email)) return null;
    row = await db.prepare("SELECT id, email, name, role, disabled, google_sub FROM users WHERE email=?").bind(address).first();
    if (row && row.google_sub && row.google_sub !== String(sub)) return null;
  }
  if (!row) {
    if (!(await mayCreateAccount(db, env, address, { request }))) return null;
    const made = await createAccount(db, env, address, null, { request });
    if (!made) return null;
    row = await db.prepare("SELECT id, email, name, role, disabled, google_sub FROM users WHERE email=?").bind(address).first();
    if (made === "created" && row) await inheritAiLimits(db, env, row.id, { email: address, googleSub: String(sub) });
  }
  if (row.disabled) return null;
  await db.batch([
    db.prepare("UPDATE users SET google_sub=?, name=?, last_login_at=CURRENT_TIMESTAMP WHERE id=?").bind(String(sub), name ? String(name).slice(0, 120) : row.name, row.id),
    db.prepare("DELETE FROM user_invites WHERE email=?").bind(normalizeEmail(row.email))
  ]);
  return publicUser({ ...row, name: name || row.name }, env);
}

// Who may get a sign-in code by e-mail: an active user, an invited address or the owner
// (anyone, with OPEN_SIGNUP).
export async function mayGetEmailCode(db, env, email) {
  return Boolean(await emailCodeAccess(db, env, email));
}

// Why an address may get a sign-in code: "known" (an active user, an invited address or
// the owner), "open" (only because of OPEN_SIGNUP, so any address typed in), or null. With
// OPEN_SIGNUP an account opened today (UTC) is "open" too: anyone can open some, so they must not
// spend the codes kept for the people who were here before (security review 2026-11-04, point 4).
export async function emailCodeAccess(db, env, email, now = Date.now()) {
  const address = normalizeEmail(email);
  if (!address) return null;
  const [user, invite] = await Promise.all([
    db.prepare("SELECT disabled, created_at FROM users WHERE email=?").bind(address).first(),
    db.prepare("SELECT email FROM user_invites WHERE email=?").bind(address).first()
  ]);
  if (user?.disabled) return null;
  if (user) return openSignup(env) && address !== ownerEmail(env) && String(user.created_at || "").slice(0, 10) === new Date(now).toISOString().slice(0, 10) ? "open" : "known";
  if (invite || address === ownerEmail(env)) return "known";
  return openSignup(env) ? "open" : null;
}

// OPEN_SIGNUP=true (a Worker variable): anyone who signs in gets an account, as an App Store
// release needs. Otherwise only invited addresses and the owner do.
export const openSignup = env => String(env?.OPEN_SIGNUP || "").trim() === "true";

// New accounts one caller (an IPv4 address or an IPv6 /64, ip-rate-limit.js) may open by open sign-up, so
// one machine cannot make free accounts in bulk to use up the AI (ai-total.js).
// Invited addresses and the owner are not counted. Mobile operators and offices put many people
// behind one address, so the limit leaves them room on a launch day (Petr 2026-12-23, before 3 and 5).
export const NEW_ACCOUNT_LIMITS = { hour: 10, day: 20 };
// And a whole IPv6 /48 (callerSite): a free tunnel /48 is 65,536 /64s, while a mobile operator gives
// each phone its own /64 from a shared block, so the site's cap is looser than one caller's.
export const SITE_ACCOUNT_LIMITS = { hour: 20, day: 40 };
// The sign-ins that claimed a place under NEW_ACCOUNT_LIMITS, so createAccount
// gives it back when no account comes of it.
const signupClaims = new WeakSet();
export class SignupLimited extends Error {
  constructor() {
    super(L("Z této sítě dnes vzniklo příliš mnoho nových účtů. Zkus to prosím zítra.", "Too many new accounts were created from this network today. Please try again tomorrow."));
    this.status = 429;
  }
}

// Whether a sign-in with this verified address may create a new account.
// request: the sign-in's request, whose network the new account counts against;
// throws SignupLimited when that network made too many today.
// The address is the normalized one here, so a letter toLowerCase already turned into ASCII passes:
// the sign-ins check the address as it came (plainEmail) before they find an account by it.
export async function mayCreateAccount(db, env, address, { request = null } = {}) {
  if (!address || !plainEmail(address)) return false;
  if (address === ownerEmail(env)) return true;
  const invited = Boolean(await db.prepare("SELECT email FROM user_invites WHERE email=?").bind(address).first());
  if (!openSignup(env) && !invited) return false;
  // ACCOUNT_LIMIT (a Worker variable) caps open sign-up at that many accounts;
  // later addresses wait on the list until the owner invites them.
  const limit = Number(env?.ACCOUNT_LIMIT) || 0;
  if (limit > 0 && !invited) {
    const users = await db.prepare("SELECT COUNT(*) AS n FROM users").first();
    if ((Number(users?.n) || 0) >= limit) return waitlist(db, address, "account limit reached");
  }
  // A new account needs a place in a user database; without one every request
  // of it would fail, so the address waits on the list (signup_waitlist) instead.
  // Fewer than 100 places left: the next database in reserve opens first.
  let room = await accountCapacity(db, env).catch(() => null);
  if (room && room.free < RESERVE_OPEN_BELOW) room = await openReserveShards(db, env, { capacity: room }).catch(() => room);
  if (room && room.free <= 0) return waitlist(db, address, "the user databases are full");
  if (!invited && request) {
    const secret = sessionSecret(env), now = Date.now();
    if (!(await allowSite(db, request, secret, "signup", now, SITE_ACCOUNT_LIMITS))) {
      console.warn("New account refused: too many from one /48 today");
      throw new SignupLimited();
    }
    if (!(await allowClient(db, request, secret, "signup", now, NEW_ACCOUNT_LIMITS))) {
      await releaseSite(db, request, secret, "signup", now).catch(() => {});
      console.warn("New account refused: too many from one network today");
      throw new SignupLimited();
    }
    signupClaims.add(request);
  }
  return true;
}

// Creates the account of an address mayCreateAccount let in: "created", "exists" (made by
// another sign-in in the meantime) or null. The account limit and the free places are
// counted again inside the INSERT, so sign-ins racing for the last place never both get an
// account; the ones that come later wait on the list, as they would have a moment after.
export async function createAccount(db, env, address, name = null, { request = null } = {}) {
  let made = null;
  try {
    made = await insertAccount(db, env, address, name);
    return made;
  } finally {
    // No account came of the place this network claimed: it gets it back.
    if (made !== "created" && request && signupClaims.has(request)) {
      signupClaims.delete(request);
      await Promise.all([releaseSite(db, request, sessionSecret(env), "signup"), releaseClient(db, request, sessionSecret(env), "signup")]).catch(error => console.warn("Sign-up place not given back", error?.message || error));
    }
  }
}

async function insertAccount(db, env, address, name) {
  const owner = address === ownerEmail(env), conditions = [], args = [];
  if (!owner) {
    const limit = Number(env?.ACCOUNT_LIMIT) || 0;
    if (limit > 0) { conditions.push("(EXISTS (SELECT 1 FROM user_invites WHERE email=?) OR (SELECT COUNT(*) FROM users) < ?)"); args.push(address, limit); }
    if (await accountCapacity(db, env).catch(() => null)) conditions.push(OPEN_PLACES + " > " + UNPLACED_USERS);
  }
  const inserted = await db.prepare(`INSERT INTO users(email, name, role) SELECT ?, ?, ? WHERE ${conditions.join(" AND ") || "1"} ON CONFLICT(email) DO NOTHING`)
    .bind(address, name, owner ? "admin" : "user", ...args).run();
  if (Number(inserted.meta?.changes) > 0) return "created";
  if (await db.prepare("SELECT id FROM users WHERE email=?").bind(address).first()) return "exists";
  await waitlist(db, address, "another sign-in took the last place");
  return null;
}

async function waitlist(db, address, reason) {
  console.warn(`New account refused: ${reason}`);
  await db.prepare("INSERT INTO signup_waitlist(email) VALUES(?) ON CONFLICT(email) DO NOTHING").bind(address).run().catch(() => null);
  return false;
}

// Places for new accounts in the user databases (user-data-shards.js): the free
// places of the ready databases that take new accounts, less the accounts not
// placed yet (they get a place on their first request). Null without sharding.
const OPEN_PLACES = "(SELECT COALESCE(SUM(MAX(0,s.max_users-(SELECT COUNT(*) FROM user_data_routes r WHERE r.shard_key=s.shard_key))),0) FROM user_data_shards s WHERE s.shard_key!='legacy' AND s.state='ready' AND s.accepting_new=1)";
const UNPLACED_USERS = "(SELECT COUNT(*) FROM users u WHERE NOT EXISTS (SELECT 1 FROM user_data_routes r WHERE r.user_id=u.id))";
export async function accountCapacity(db, env) {
  if (env?.USER_DATA_ROUTING !== "true") return null;
  const enabled = await db.prepare("SELECT value FROM schema_meta WHERE key='user_data_sharding_enabled'").first();
  if (enabled?.value !== "1") return null;
  const row = await db.prepare(`SELECT
      (SELECT COALESCE(SUM(s.max_users),0) FROM user_data_shards s WHERE s.shard_key!='legacy' AND s.state='ready' AND s.accepting_new=1) AS places,
      ${OPEN_PLACES} AS open,
      ${UNPLACED_USERS} AS unplaced`).first();
  const places = Number(row?.places) || 0, free = Math.max(0, (Number(row?.open) || 0) - (Number(row?.unplaced) || 0));
  return { places, used: places - free, free };
}

// The places of the databases kept in reserve (migration 0035), and how many
// of them there are; null before the migration.
export async function reserveCapacity(db) {
  try {
    const row = await db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(max_users),0) AS places FROM user_data_shards WHERE reserve=1 AND state='ready' AND shard_key!='legacy'").first();
    return { databases: Number(row?.n) || 0, places: Number(row?.places) || 0 };
  } catch { return null; }
}

// With fewer than RESERVE_OPEN_BELOW free places left, the next database in
// reserve takes accounts, one after another until there is room again or none
// is left. Only a database the Worker is bound to opens, so a place counted
// free is a place a new account can really get. Returns the capacity after.
export const RESERVE_OPEN_BELOW = 100;
// Accounts a new database takes (scripts/provision-user-shards.mjs registers it so).
export const RESERVE_SHARD_USERS = 25;
export async function openReserveShards(db, env, { below = RESERVE_OPEN_BELOW, capacity = null } = {}) {
  let room = capacity || await accountCapacity(db, env).catch(() => null);
  if (!room) return room;
  for (let opened = 0; room.free < below && opened < 10; opened++) {
    let next = null;
    try {
      const candidates = (await db.prepare("SELECT shard_key,binding_name FROM user_data_shards WHERE reserve=1 AND state='ready' AND shard_key!='legacy' ORDER BY shard_key").all()).results || [];
      next = candidates.find(c => /^USER_DATA_\d{3}$/.test(c.binding_name || "") && env?.[c.binding_name]?.prepare && env[c.binding_name] !== env.DB);
    } catch { return room; }
    if (!next) break;
    const result = await db.prepare("UPDATE user_data_shards SET accepting_new=1,reserve=0 WHERE shard_key=? AND reserve=1").bind(next.shard_key).run();
    if (Number(result?.meta?.changes)) console.warn("User database opened from reserve", next.shard_key, "free places were", room.free);
    room = await accountCapacity(db, env).catch(() => room);
  }
  return room;
}

// Signs in the owner of an e-mail address that confirmed a code: an existing
// user, or an invited address / the owner, whose account is created now.
export async function signInEmailUser(db, env, email, { request = null } = {}) {
  const address = normalizeEmail(email);
  if (!address) return null;
  let row = await db.prepare("SELECT id, email, name, role, disabled FROM users WHERE email=?").bind(address).first(), created = false;
  if (!row) {
    if (!(await mayCreateAccount(db, env, address, { request }))) return null;
    const made = await createAccount(db, env, address, null, { request });
    if (!made) return null;
    created = made === "created";
    row = await db.prepare("SELECT id, email, name, role, disabled FROM users WHERE email=?").bind(address).first();
    if (created && row) await inheritAiLimits(db, env, row.id, { email: address });
  }
  if (!row || row.disabled) return null;
  await db.batch([
    db.prepare("UPDATE users SET last_login_at=CURRENT_TIMESTAMP WHERE id=?").bind(row.id),
    db.prepare("DELETE FROM user_invites WHERE email=?").bind(address)
  ]);
  // created: the account was made just now (the sign-in screen then offers a passkey).
  return { ...publicUser(row, env), created };
}

// Moves an account to another e-mail address. Its data, subscription, AI usage, passkeys and
// connections stay with it (everything is stored under the account id); the linked Google and
// Apple accounts stay linked (by their sub, not the address), and every device is signed out
// (session_epoch). The owner's address comes from OWNER_EMAIL and is not changed here.
// Returns { email, previous } or { error: "invalid" | "missing" | "same" | "owner" | "taken" }.
export async function changeUserEmail(db, env, id, email) {
  const address = normalizeEmail(email);
  if (!address || address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || !plainEmail(email)) return { error: "invalid" };
  const row = await db.prepare("SELECT id, email FROM users WHERE id=?").bind(Number(id)).first();
  if (!row) return { error: "missing" };
  if (normalizeEmail(row.email) === address) return { error: "same" };
  if (normalizeEmail(row.email) === ownerEmail(env) || address === ownerEmail(env)) return { error: "owner" };
  if (await db.prepare("SELECT id FROM users WHERE email=? AND id<>?").bind(address, row.id).first()) return { error: "taken" };
  try {
    await db.batch([
      db.prepare("UPDATE users SET email=?, session_epoch=session_epoch+1 WHERE id=?").bind(address, row.id),
      db.prepare("DELETE FROM user_invites WHERE email=?").bind(address)
    ]);
  } catch (error) {
    // Someone took the address in the meantime (users.email is unique).
    if (/UNIQUE/i.test(String(error?.message))) return { error: "taken" };
    throw error;
  }
  return { email: address, previous: row.email };
}

// No route invites or blocks anyone any more (sign-up is open, OPEN_SIGNUP);
// these two stay for the tests and for a change made by hand on the owner's request.
export async function inviteUser(db, email, invitedBy) {
  const address = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.length > 254) throw new Error(L("Zadej platný e-mail.", "Enter a valid e-mail."));
  const existing = await db.prepare("SELECT id FROM users WHERE email=?").bind(address).first();
  if (existing) throw new Error(L("Tento uživatel už má přístup.", "This user already has access."));
  await db.prepare("INSERT INTO user_invites(email, invited_by) VALUES(?, ?) ON CONFLICT(email) DO NOTHING").bind(address, Number(invitedBy) || null).run();
  return address;
}

export async function setUserDisabled(db, env, id, disabled) {
  const row = await db.prepare("SELECT email FROM users WHERE id=?").bind(Number(id)).first();
  if (!row) throw new Error(L("Uživatel neexistuje.", "The user doesn't exist."));
  if (normalizeEmail(row.email) === ownerEmail(env)) throw new Error(L("Správce nelze zablokovat.", "The admin can't be blocked."));
  // Blocking also ends the user's sessions (session_epoch), so unblocking later does not bring old cookies back.
  await db.prepare("UPDATE users SET disabled=?, session_epoch=session_epoch+? WHERE id=?").bind(disabled ? 1 : 0, disabled ? 1 : 0, Number(id)).run();
}

// Users that have at least one of the given providers connected, for cron
// jobs and automations that act on everyone's data.
export async function usersWithProviders(db, env, providers) {
  const placeholders = providers.map(() => "?").join(", ");
  // Background jobs touch only the health data of users who consented to it in
  // the app (consent.js); the owner's jobs always run.
  const rows = await db.prepare(`SELECT DISTINCT u.id, u.email, u.name, u.role, u.disabled FROM users u JOIN connection_credentials c ON c.user_id = u.id WHERE u.disabled = 0 AND c.provider IN (${placeholders}) AND EXISTS (SELECT 1 FROM user_consents k WHERE k.user_id = u.id AND k.kind = 'health' AND k.withdrawn_at IS NULL) ORDER BY u.id`).bind(...providers).all().catch(() => ({ results: [] }));
  const list = (rows.results || []).map(row => publicUser(row, env));
  const owner = await ownerUser(db, env);
  if (owner && !list.some(u => u.id === owner.id)) list.unshift(owner);
  return list;
}

// The users connected to that account at a service (connection_accounts: the
// Intervals.icu athlete or the Wahoo user a webhook names), by an index and
// under the same rules as usersWithProviders: enabled and consenting, or the owner.
export async function usersWithAccount(db, env, provider, externalId) {
  const rows = await db.prepare("SELECT u.id, u.email, u.name, u.role, u.disabled, EXISTS (SELECT 1 FROM user_consents k WHERE k.user_id = u.id AND k.kind = 'health' AND k.withdrawn_at IS NULL) AS consented FROM connection_accounts a JOIN users u ON u.id = a.user_id WHERE a.provider = ? AND a.external_id = ? ORDER BY u.id").bind(provider, String(externalId)).all().catch(() => ({ results: [] }));
  return (rows.results || []).map(row => ({ row, user: publicUser(row, env) })).filter(({ row, user }) => user.isOwner || (!row.disabled && row.consented)).map(({ user }) => user);
}

// Users with a phone that takes notifications (push_tokens), whatever service they
// connected (Apple Health only, WHOOP, Ultrahuman…), under the same rules as
// usersWithProviders: enabled and consenting, or the owner.
export async function usersWithPushTokens(db, env) {
  const rows = await db.prepare("SELECT u.id, u.email, u.name, u.role, u.disabled, EXISTS (SELECT 1 FROM user_consents k WHERE k.user_id = u.id AND k.kind = 'health' AND k.withdrawn_at IS NULL) AS consented FROM users u WHERE u.disabled = 0 AND EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = u.id) ORDER BY u.id").all().catch(() => ({ results: [] }));
  return (rows.results || []).map(row => ({ row, user: publicUser(row, env) })).filter(({ row, user }) => user.isOwner || row.consented).map(({ user }) => user);
}

// Every user whose health data the background jobs may touch (enabled and
// consenting, or the owner), whatever they connected: Apple Health only, a ring,
// nothing yet. For the once-a-day jobs that work on stored data only.
export async function usersWithHealthConsent(db, env) {
  const rows = await db.prepare("SELECT u.id, u.email, u.name, u.role, u.disabled FROM users u WHERE u.disabled = 0 AND EXISTS (SELECT 1 FROM user_consents k WHERE k.user_id = u.id AND k.kind = 'health' AND k.withdrawn_at IS NULL) ORDER BY u.id").all().catch(() => ({ results: [] }));
  const list = (rows.results || []).map(row => publicUser(row, env));
  const owner = await ownerUser(db, env);
  if (owner && !list.some(u => u.id === owner.id)) list.unshift(owner);
  return list;
}

export function _resetTenancyForTest() { tenancyReady = false; }
