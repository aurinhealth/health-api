// Linked household meal plans, equal-partner sharing, privacy-minimal daily
// portion factors, shared shopping state, Reminders single-device ownership,
// and Universal Link invites (/h/<token>).
// All 6 household tables live in the central database (env.RAW_DB || env.DB)
// so partners on different user-data shards can collaborate with no cross-shard joins.
import { L } from './lang.js';
import { EATING, cleanAvoid } from './diet.js';
import { shiftDate } from './dashboard-shared.js';
import { localToday } from './user-time.js';
import { cleanCookDays, cleanCookMoves } from './cook-days.js';
import { siteLang } from './site-pages.js';
import { scriptPolicy } from './web-security.js';
import { allowRequest } from './ip-rate-limit.js';

export const recipesOn = env => {
  const value = String(env?.RECIPES_ENABLED || '').trim();
  if (value === 'true') return true;
  return value.split(/[,\s]+/).some(item => (item === 'owner' && env?.USER_IS_OWNER === true)
    || (/^\d+$/.test(item) && Number(item) === Number(env?.USER_ID)));
};

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_EXTRA_EXCLUDE = 60;
// A household links two accounts: the consent each gives is about one other
// person, so a third one could join only after all of them agreed again.

// The consent to use one's "I don't eat" list (allergies are health data, GDPR
// art. 9) for the shared meals and to show the size of one's portions, from
// which the other may work out the list, the calorie target and the training.
// Each person gives it before linking, in user_consents as 'household'; leaving
// the household or pausing health data withdraws it. The app sends the version
// of the text it showed (HouseholdConsent.swift); a new text is added here.
export const HOUSEHOLD_CONSENT_VERSIONS = ['2026-12-24'];
// Thursday and Sunday, for an account that has not chosen its cook days.
export const DEFAULT_COOK_DAYS = [3, 6];
const REMINDERS_MAP_KEY = '__reminders_map__';
const PLAN_MEALS = ['breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm', 'snack_late'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDate = value => DATE_RE.test(String(value ?? '')) && new Date(value + 'T12:00:00Z').toJSON()?.slice(0, 10) === value;
const TOKEN_RE = /^[A-Za-z0-9_-]{10,32}$/;
// Rows of one shopping list; a week of cooking has about sixty.
const MAX_SHOPPING_ITEMS = 400;
const ITEM_KEY_RE = /^[^\x00-\x1f]{1,160}$/;

const missingTable = error => /no such table|no such column/i.test(String(error?.message || error));
const centralDb = env => env.RAW_DB || env.DB;
// A consent that already holds keeps its date, as in its history. `household`: only once that one exists.
const grantConsent = (db, userId, version, now, household = null) => db.prepare(`INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) SELECT ?, 'household', ?, ?, NULL WHERE ${household ? LINKED : 'true'} ON CONFLICT(user_id, kind) DO UPDATE SET version = excluded.version, granted_at = excluded.granted_at, withdrawn_at = NULL WHERE user_consents.withdrawn_at IS NOT NULL OR user_consents.version <> excluded.version`).bind(Number(userId), version, now, ...(household ? [household] : []));
// Not while linked: an invite accepted meanwhile on another device keeps its consent.
const withdrawUnlinked = (db, userId, now) => db.prepare("UPDATE user_consents SET withdrawn_at = ? WHERE user_id = ? AND kind = 'household' AND withdrawn_at IS NULL AND NOT EXISTS (SELECT 1 FROM household_members WHERE user_id = ?)").bind(now, Number(userId), Number(userId));
// What a person saved in their profile, {} for a new account. It throws when it
// can't be read: nobody is linked with an unknown "I don't eat" list.
async function savedProfile(db, userId) {
  const row = await db.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1').bind(Number(userId)).first();
  return (row && JSON.parse(row.profile_json || 'null')) || {};
}
// The list was deleted with paused health data and waits for a check: until then it only looks empty.
export const checkAvoidFirst = () => json({ code: 'check_avoid', avoidCheck: true, message: L('Nejdřív zkontroluj, co nejíš.', "First check what you don't eat.") }, 409);
// Every consent is kept for good (consent_events): the same limit as POST /app/api/consent (routes-account.js).
const consentAllowed = (db, userId) => allowRequest(db, 'consent:' + Number(userId), { minute: 20, day: 200 });
const tooMany = () => json({ message: L('Moc změn najednou. Zkus to za chvíli.', 'Too many changes at once. Try again in a moment.') }, 429, { 'Retry-After': '60' });
const bodyOf = async request => { const body = await request.json().catch(() => null); return body && typeof body === 'object' ? body : {}; };
// The shopping list of a week is kept under the week's first day.
const shoppingWeek = raw => { const key = String(raw || '').trim(), today = localToday(); return isDate(key) && key >= shiftDate(today, -35) && key <= shiftDate(today, 35) ? key : null; };
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

const tablesReady = new WeakSet();
export async function ensureHouseholdTables(db) {
  if (!db || tablesReady.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS households (
      id TEXT PRIMARY KEY,
      cook_days_json TEXT,
      cook_moves_json TEXT,
      reminders_owner_user_id INTEGER,
      reminders_owner_device TEXT,
      reminders_owner_device_id TEXT,
      reminders_map_json TEXT,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS household_members (
      household_id TEXT NOT NULL,
      user_id INTEGER NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      share_avoid INTEGER NOT NULL DEFAULT 0,
      diet_eating TEXT,
      diet_avoid_json TEXT,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (household_id, user_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS household_invites (
      token TEXT PRIMARY KEY,
      inviter_user_id INTEGER NOT NULL,
      inviter_name TEXT NOT NULL,
      seed_plans_json TEXT,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS household_meal_plans (
      household_id TEXT NOT NULL,
      start TEXT NOT NULL,
      meal TEXT NOT NULL,
      recipe_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (household_id, start, meal)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS household_portions (
      household_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      meal TEXT NOT NULL,
      recipe_id TEXT NOT NULL,
      base_factor REAL NOT NULL DEFAULT 1.0,
      carb_factor REAL NOT NULL DEFAULT 1.0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (household_id, user_id, date, meal)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS household_shopping_state (
      scope_key TEXT NOT NULL,
      shopping_key TEXT NOT NULL,
      ingredient_key TEXT NOT NULL,
      checked INTEGER NOT NULL DEFAULT 0,
      have_grams REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (scope_key, shopping_key, ingredient_key)
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_household_invites_inviter ON household_invites(inviter_user_id)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_household_portions_date ON household_portions(household_id, date)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_household_shopping_updated ON household_shopping_state(scope_key, updated_at)')
  ]);
  tablesReady.add(db);
}

function randomId(bytesLen = 12) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(bytesLen));
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
}

function cleanName(raw, fallback = 'Aurin') {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return s || fallback;
}

export function cleanExtraExclude(raw) {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
  return cleanAvoid(arr, MAX_EXTRA_EXCLUDE);
}

// What the people the user cooks for without an account of their own don't eat.
// Never stored: not in the address, and "Secret" in the header's name makes
// Cloudflare's request logs hide its value (Workers Logs, redaction).
export const avoidOf = request => cleanExtraExclude(request.headers.get('X-Food-Avoid-Secret'));

function parseJsonArray(text) {
  try { const arr = JSON.parse(text || '[]'); return Array.isArray(arr) ? arr.map(String) : []; } catch { return []; }
}

function parseJsonObject(text) {
  try { const obj = JSON.parse(text || '{}'); return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {}; } catch { return {}; }
}

function cleanRemindersMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (ITEM_KEY_RE.test(k) && typeof v === 'string' && v.length > 0 && v.length <= 200) out[k] = v;
    if (Object.keys(out).length >= 250) break;
  }
  return out;
}

export async function getUserHouseholdContext(db, userId) {
  if (!db || !userId) return null;
  let membership;
  try {
    membership = await db.prepare('SELECT household_id FROM household_members WHERE user_id = ?').bind(Number(userId)).first();
  } catch (error) {
    if (missingTable(error)) return null;
    throw error;
  }
  if (!membership?.household_id) return null;
  const hid = membership.household_id;
  const [hh, rows] = await Promise.all([
    db.prepare('SELECT id, cook_days_json, cook_moves_json, reminders_owner_user_id, reminders_owner_device, reminders_owner_device_id, reminders_map_json, created_at FROM households WHERE id = ?').bind(hid).first(),
    db.prepare('SELECT household_id, user_id, display_name, share_avoid, diet_eating, diet_avoid_json, joined_at FROM household_members WHERE household_id = ? ORDER BY joined_at ASC, user_id ASC').bind(hid).all()
  ]);
  if (!hh) return null;
  const members = (rows.results || []).map(r => ({
    userId: Number(r.user_id),
    name: r.display_name,
    shareAvoid: Boolean(r.share_avoid),
    dietEating: EATING.includes(r.diet_eating) ? r.diet_eating : 'everything',
    dietAvoid: parseJsonArray(r.diet_avoid_json),
    joinedAt: r.joined_at
  }));
  const me = members.find(m => m.userId === Number(userId)) || null;
  if (!me) return null;
  const partners = members.filter(m => m.userId !== Number(userId));
  return {
    id: hh.id,
    cookDays: cleanCookDays(parseJsonArray(hh.cook_days_json)) || [],
    cookMoves: cleanCookMoves(parseJsonObject(hh.cook_moves_json)),
    createdAt: hh.created_at,
    me,
    partners,
    members,
    remindersOwner: hh.reminders_owner_device_id ? {
      mine: Number(hh.reminders_owner_user_id) === Number(userId),
      deviceName: hh.reminders_owner_device || null,
      // The other person needs only the name of the phone.
      deviceId: Number(hh.reminders_owner_user_id) === Number(userId) ? hh.reminders_owner_device_id : null
    } : null,
    remindersMap: parseJsonObject(hh.reminders_map_json)
  };
}

// Updates household_members diet snapshot only when something changed (zero writes otherwise).
export async function syncMemberDiet(db, ctx, userId, profile) {
  // A list deleted with paused health data only looks empty (avoidAsk): the one known stays.
  if (!db || !ctx?.me || !profile || profile.avoidAsk) return ctx;
  const nextEating = EATING.includes(profile.dietEating) ? profile.dietEating : 'everything';
  const nextAvoid = cleanAvoid(profile.dietAvoid);
  const sameAvoid = nextAvoid.length === ctx.me.dietAvoid.length && nextAvoid.every((v, i) => v === ctx.me.dietAvoid[i]);
  if (nextEating === ctx.me.dietEating && sameAvoid) return ctx;
  await db.prepare('UPDATE household_members SET diet_eating=?, diet_avoid_json=? WHERE household_id=? AND user_id=?')
    .bind(nextEating, JSON.stringify(nextAvoid), ctx.id, Number(userId)).run().catch(error => { if (!missingTable(error)) throw error; });
  ctx.me.dietEating = nextEating;
  ctx.me.dietAvoid = nextAvoid;
  return ctx;
}

// A saved profile: the other person's phone plans by a new allergy at once, not
// only after its owner opens Food.
export async function shareSavedDiet(env, profile) {
  const db = centralDb(env);
  await syncMemberDiet(db, await getUserHouseholdContext(db, env.USER_ID), env.USER_ID, profile);
}

// Strictest eating diet and combined avoid list across all linked members + transient non-Aurin avoids.
export function combinedHouseholdDiet(ctx, myProfile, extraExcludeTokens = []) {
  const eatings = [
    myProfile?.dietEating || 'everything',
    ...(ctx ? ctx.members.map(m => m.dietEating || 'everything') : [])
  ];
  let bestIdx = 0;
  for (const e of eatings) {
    const idx = EATING.indexOf(e);
    if (idx > bestIdx) bestIdx = idx;
  }
  const avoids = new Set([
    ...cleanAvoid(myProfile?.dietAvoid),
    ...(ctx ? ctx.members.flatMap(m => m.dietAvoid || []) : []),
    ...cleanExtraExclude(extraExcludeTokens)
  ]);
  return {
    diet: EATING[bestIdx],
    exclude: [...avoids].join(',')
  };
}

export async function householdMealPlan(db, householdId, starts) {
  const single = !Array.isArray(starts);
  const list = [...new Set((single ? [starts] : starts).filter(s => DATE_RE.test(String(s || ''))))];
  if (!list.length) return single ? {} : new Map();
  const placeholders = list.map(() => '?').join(',');
  let rows;
  try {
    rows = (await db.prepare(`SELECT start, meal, recipe_id FROM household_meal_plans WHERE household_id = ? AND start IN (${placeholders})`)
      .bind(householdId, ...list).all()).results || [];
  } catch (error) {
    if (missingTable(error)) return single ? {} : new Map();
    throw error;
  }
  const byStart = new Map();
  for (const r of rows) {
    const m = byStart.get(r.start) || {};
    m[r.meal] = r.recipe_id;
    byStart.set(r.start, m);
  }
  return single ? (byStart.get(starts) || {}) : byStart;
}

// A plan that was being made while someone disconnected writes nothing any more.
const LINKED = 'EXISTS (SELECT 1 FROM households WHERE id = ?)';

export async function saveHouseholdMealPlan(db, householdId, start, picks, { overwrite = false, overwriteMeals = null } = {}) {
  const entries = Object.entries(picks || {}).filter(([meal]) => PLAN_MEALS.includes(meal));
  if (!entries.length || !DATE_RE.test(String(start || ''))) return;
  await ensureHouseholdTables(db);
  const now = new Date().toISOString();
  const old = new Date(Date.parse(start + 'T12:00:00Z') - 28 * 864e5).toISOString().slice(0, 10);
  await db.batch([
    db.prepare('DELETE FROM household_meal_plans WHERE household_id = ? AND start < ?').bind(householdId, old),
    ...entries.map(([meal, id]) => {
      if (id == null) {
        return db.prepare('DELETE FROM household_meal_plans WHERE household_id = ? AND start = ? AND meal = ?').bind(householdId, start, meal);
      }
      const doOverwrite = overwrite || (overwriteMeals instanceof Set && overwriteMeals.has(meal));
      return doOverwrite
        ? db.prepare(`INSERT INTO household_meal_plans(household_id, start, meal, recipe_id, created_at)
            SELECT ?,?,?,?,? WHERE ${LINKED}
            ON CONFLICT(household_id, start, meal) DO UPDATE SET recipe_id = excluded.recipe_id, created_at = excluded.created_at
            WHERE household_meal_plans.recipe_id IS NOT excluded.recipe_id`).bind(householdId, start, meal, String(id), now, householdId)
        : db.prepare(`INSERT OR IGNORE INTO household_meal_plans(household_id, start, meal, recipe_id, created_at)
            SELECT ?,?,?,?,? WHERE ${LINKED}`).bind(householdId, start, meal, String(id), now, householdId);
    })
  ]);
}

export async function saveHouseholdPortions(db, householdId, userId, entries) {
  const valid = (entries || []).filter(e => DATE_RE.test(e?.date) && PLAN_MEALS.includes(e?.meal) && e?.recipeId);
  if (!valid.length) return;
  await ensureHouseholdTables(db);
  const minDate = valid.map(e => e.date).sort()[0];
  const old = shiftDate(minDate, -14);
  const now = new Date().toISOString();
  await db.batch([
    db.prepare('DELETE FROM household_portions WHERE household_id = ? AND user_id = ? AND date < ?').bind(householdId, Number(userId), old),
    ...valid.map(e => db.prepare(`INSERT INTO household_portions(household_id, user_id, date, meal, recipe_id, base_factor, carb_factor, updated_at)
      SELECT ?,?,?,?,?,?,?,? WHERE ${LINKED}
      ON CONFLICT(household_id, user_id, date, meal) DO UPDATE SET
        recipe_id = excluded.recipe_id, base_factor = excluded.base_factor, carb_factor = excluded.carb_factor, updated_at = excluded.updated_at
      WHERE household_portions.recipe_id IS NOT excluded.recipe_id
        OR ABS(household_portions.base_factor - excluded.base_factor) > 0.001
        OR ABS(household_portions.carb_factor - excluded.carb_factor) > 0.001`)
      .bind(householdId, Number(userId), e.date, e.meal, String(e.recipeId), Number(e.baseFactor) || 1, Number(e.carbFactor) || 1, now, householdId))
  ]);
}

export async function loadPartnerPortions(db, householdId, excludeUserId, fromDate, toDate) {
  const out = new Map();
  if (!householdId || !DATE_RE.test(fromDate) || !DATE_RE.test(toDate)) return out;
  let rows;
  try {
    rows = (await db.prepare('SELECT user_id, date, meal, recipe_id, base_factor, carb_factor FROM household_portions WHERE household_id = ? AND user_id <> ? AND date >= ? AND date <= ?')
      .bind(householdId, Number(excludeUserId), fromDate, toDate).all()).results || [];
  } catch (error) {
    if (missingTable(error)) return out;
    throw error;
  }
  for (const r of rows) {
    const key = `${r.date}:${r.meal}`;
    let perUser = out.get(key);
    if (!perUser) { perUser = new Map(); out.set(key, perUser); }
    perUser.set(Number(r.user_id), {
      recipeId: r.recipe_id,
      base: Math.round(Number(r.base_factor || 1) * 100) / 100,
      carb: Math.round(Number(r.carb_factor || 1) * 100) / 100
    });
  }
  return out;
}

// Disconnecting, pausing health data or deleting the account ends the whole
// shared plan for both (GDPR art. 17) and withdraws both consents. In one
// batch: it either all happens or is tried again.
export async function cleanupUserHousehold(db, userId) {
  if (!db || !userId) return;
  const uid = Number(userId), now = new Date().toISOString();
  let hid = null;
  try {
    hid = (await db.prepare('SELECT household_id FROM household_members WHERE user_id = ?').bind(uid).first())?.household_id || null;
  } catch (error) {
    if (missingTable(error)) return;
    throw error;
  }
  const both = 'SELECT user_id FROM household_members WHERE household_id = ?';
  await db.batch([
    db.prepare('DELETE FROM household_invites WHERE inviter_user_id = ?').bind(uid),
    db.prepare('DELETE FROM household_shopping_state WHERE scope_key = ?').bind('u:' + uid),
    ...(!hid ? [withdrawUnlinked(db, uid, now)] : [
      db.prepare(`UPDATE user_consents SET withdrawn_at = ? WHERE kind = 'household' AND withdrawn_at IS NULL AND user_id IN (${both})`).bind(now, hid),
      db.prepare(`DELETE FROM household_invites WHERE inviter_user_id IN (${both})`).bind(hid),
      db.prepare('DELETE FROM household_meal_plans WHERE household_id = ?').bind(hid),
      db.prepare('DELETE FROM household_portions WHERE household_id = ?').bind(hid),
      db.prepare('DELETE FROM household_shopping_state WHERE scope_key = ?').bind('h:' + hid),
      db.prepare('DELETE FROM household_members WHERE household_id = ?').bind(hid),
      db.prepare('DELETE FROM households WHERE id = ?').bind(hid)
    ])
  ]);
}

// What the account's download adds to its own rows (account-data.js): the
// shared plan and the shopping list, never what the other person doesn't eat.
export async function householdExport(db, userId) {
  const out = [], uid = Number(userId);
  const add = async (table, sql, ...values) => {
    try {
      const rows = (await db.prepare(sql).bind(...values).all()).results || [];
      if (rows.length) out.push({ table, rows });
    } catch (error) { if (!missingTable(error)) throw error; }
  };
  const ctx = await getUserHouseholdContext(db, uid);
  if (ctx) {
    out.push({ table: 'households', rows: [{ cook_days: ctx.cookDays, cook_moves: ctx.cookMoves, created_at: ctx.createdAt, reminders_device: ctx.remindersOwner?.mine ? ctx.remindersOwner.deviceName : null }] });
    await add('household_meal_plans', 'SELECT start, meal, recipe_id, created_at FROM household_meal_plans WHERE household_id = ? ORDER BY start, meal', ctx.id);
  }
  await add('household_shopping_state', 'SELECT shopping_key, ingredient_key, checked, have_grams, updated_at FROM household_shopping_state WHERE scope_key IN (?, ?)', 'u:' + uid, ctx ? 'h:' + ctx.id : '');
  await add('household_invites', 'SELECT inviter_name, seed_plans_json, expires_at, created_at FROM household_invites WHERE inviter_user_id = ?', uid);
  return out;
}

// Pausing health data withdraws the consent the shared meals rest on, so the
// link goes too: the plan would otherwise go on without the person's allergies.
export const pauseUserHousehold = cleanupUserHousehold;

// Invites nobody accepted in time, with the consent given for them (cron).
export async function forgetExpiredInvites(db, now = new Date()) {
  const at = now.toISOString();
  await db.batch([
    db.prepare("UPDATE user_consents SET withdrawn_at = ? WHERE kind = 'household' AND withdrawn_at IS NULL AND user_id IN (SELECT inviter_user_id FROM household_invites WHERE expires_at <= ?) AND user_id NOT IN (SELECT user_id FROM household_members)").bind(at, at),
    db.prepare('DELETE FROM household_invites WHERE expires_at <= ?').bind(at)
  ]).catch(error => { if (!missingTable(error)) throw error; });
}

function serializeHousehold(ctx) {
  if (!ctx) return null;
  return {
    id: ctx.id,
    cookDays: ctx.cookDays,
    cookMoves: ctx.cookMoves,
    me: {
      name: ctx.me.name,
      shareAvoid: ctx.me.shareAvoid
    },
    partners: ctx.partners.map(p => ({
      name: p.name,
      shareAvoid: p.shareAvoid,
      avoid: p.shareAvoid ? p.dietAvoid : null,
      joinedAt: p.joinedAt
    })),
    remindersOwner: ctx.remindersOwner
  };
}

async function readShoppingState(db, scopeKey, shoppingKey, householdCtx) {
  let rows = [], mapRows = [];
  try {
    const [itemsRes, mapRes] = await Promise.all([
      shoppingKey
        ? db.prepare('SELECT ingredient_key, checked, have_grams FROM household_shopping_state WHERE scope_key = ? AND shopping_key = ?').bind(scopeKey, shoppingKey).all()
        : Promise.resolve({ results: [] }),
      !householdCtx
        ? db.prepare('SELECT ingredient_key FROM household_shopping_state WHERE scope_key = ? AND shopping_key = ?').bind(scopeKey, REMINDERS_MAP_KEY).all()
        : Promise.resolve({ results: [] })
    ]);
    rows = itemsRes.results || [];
    mapRows = mapRes.results || [];
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  const checked = [];
  const haveGrams = {};
  const items = {};
  for (const r of rows) {
    const isChecked = Boolean(r.checked);
    const have = Math.max(0, Number(r.have_grams) || 0);
    if (isChecked) checked.push(r.ingredient_key);
    if (have > 0) haveGrams[r.ingredient_key] = Math.round(have * 100) / 100;
    items[r.ingredient_key] = { checked: isChecked, haveGrams: Math.round(have * 100) / 100 };
  }
  let remindersMap = householdCtx ? householdCtx.remindersMap : {};
  if (!householdCtx && mapRows.length) {
    remindersMap = {};
    for (const r of mapRows) {
      try {
        const pair = JSON.parse(r.ingredient_key);
        if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string' && typeof pair[1] === 'string') {
          remindersMap[pair[0]] = pair[1];
        }
      } catch { /* ignore malformed */ }
    }
  }
  return {
    shoppingKey: shoppingKey || '',
    checked,
    haveGrams,
    items,
    remindersOwner: householdCtx?.remindersOwner || null,
    remindersMap
  };
}

// databaseForUser: the database with another account's profile (entrypoint.js),
// where accounts live in more than one.
export async function handleHouseholdApi(request, env, url, session = {}, { databaseForUser = null } = {}) {
  const path = url.pathname;
  if (path !== '/app/api/household' && !path.startsWith('/app/api/household/')) return undefined;
  // Disconnecting works also when the recipes were turned off again.
  if (!recipesOn(env) && !(path === '/app/api/household' && request.method === 'DELETE')) return json({ message: L('Nenalezeno.', 'Not found.') }, 404);
  if (!session.signedIn) return json({ message: L('Přihlas se do aplikace.', 'Sign in to the app.') }, 401);
  if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) {
    return json({ message: L('Neplatný původ požadavku.', 'Invalid request origin.') }, 403);
  }
  const db = centralDb(env);
  if (!db) return json({ message: L('Databáze není dostupná.', 'Database unavailable.') }, 503);

  const consentMissing = () => json({ status: 'household_consent_required', message: L('Nejdřív potvrď, že se to, co nejíš, použije pro společná jídla.', "First confirm that what you don't eat is used for the shared meals.") }, 400);
  const profileUnavailable = () => json({ message: L('Teď nejde načíst, co kdo nejí. Zkus to za chvíli.', "What each of you doesn't eat can't be loaded right now. Try again in a moment.") }, 503);

  // GET /app/api/household
  if (path === '/app/api/household' && request.method === 'GET') {
    const now = new Date().toISOString();
    const [ctx, inv] = await Promise.all([
      getUserHouseholdContext(db, env.USER_ID),
      db.prepare('SELECT token, inviter_name, expires_at FROM household_invites WHERE inviter_user_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 1')
        .bind(env.USER_ID, now).first().catch(error => { if (missingTable(error)) return null; throw error; })
    ]);
    return json({
      status: 'ok',
      household: serializeHousehold(ctx),
      pendingInvite: inv ? { token: inv.token, url: `${url.origin}/h/${inv.token}`, inviterName: inv.inviter_name, expiresAt: inv.expires_at } : null
    });
  }

  // POST /app/api/household/invite
  if (path === '/app/api/household/invite' && request.method === 'POST') {
    await ensureHouseholdTables(db);
    const body = await bodyOf(request);
    if (!HOUSEHOLD_CONSENT_VERSIONS.includes(body.avoidConsent)) return consentMissing();
    if (!await consentAllowed(db, env.USER_ID)) return tooMany();
    const [ctx, profile] = await Promise.all([
      getUserHouseholdContext(db, env.USER_ID),
      savedProfile(env.DB, env.USER_ID).catch(() => null)
    ]);
    if (!profile) return profileUnavailable();
    if (profile.avoidAsk) return checkAvoidFirst();
    if (ctx) return json({ message: L('Jídelníček už s někým sdílíš. Nejdřív se odpoj.', 'You already share your meal plan. Disconnect first.') }, 409);
    const inviterName = cleanName(body.name || profile?.displayName || session.user?.name, 'Partner');
    const now = new Date(), expiresAt = new Date(now.getTime() + INVITE_TTL_MS).toISOString();
    const token = randomId(16);
    // The meals planned so far go along; what the inviter doesn't eat never does, it is read when the invite is accepted.
    let seedPlans = [];
    if (env.DB) {
      const from = shiftDate(localToday(), -7);
      seedPlans = (await env.DB.prepare('SELECT start, meal, recipe_id FROM meal_plans WHERE user_id = ? AND start >= ?')
        .bind(env.USER_ID, from).all().catch(() => ({ results: [] }))).results || [];
    }
    const seedPayload = JSON.stringify({
      cookDays: cleanCookDays(profile?.cookDays) || DEFAULT_COOK_DAYS,
      cookMoves: cleanCookMoves(profile?.cookMoves),
      plans: seedPlans.map(p => ({ start: p.start, meal: p.meal, recipeId: p.recipe_id }))
    });
    await db.batch([
      grantConsent(db, env.USER_ID, body.avoidConsent, now.toISOString()),
      db.prepare('DELETE FROM household_invites WHERE inviter_user_id = ?').bind(env.USER_ID),
      db.prepare('INSERT INTO household_invites(token, inviter_user_id, inviter_name, seed_plans_json, expires_at, created_at) VALUES(?,?,?,?,?,?)')
        .bind(token, env.USER_ID, inviterName, seedPayload, expiresAt, now.toISOString())
    ]);
    return json({ status: 'ok', token, url: `${url.origin}/h/${token}`, expiresAt });
  }

  // DELETE /app/api/household/invite
  if (path === '/app/api/household/invite' && request.method === 'DELETE') {
    // In one batch: a new invite made meanwhile on another device keeps its consent.
    await db.batch([
      db.prepare('DELETE FROM household_invites WHERE inviter_user_id = ?').bind(env.USER_ID),
      withdrawUnlinked(db, env.USER_ID, new Date().toISOString())
    ]).catch(error => { if (!missingTable(error)) throw error; });
    return json({ status: 'ok' });
  }

  // GET /app/api/household/invite/:token
  if (path.startsWith('/app/api/household/invite/') && request.method === 'GET') {
    const token = path.slice('/app/api/household/invite/'.length);
    if (!TOKEN_RE.test(token)) return json({ message: L('Pozvánka neexistuje.', 'Invite not found.') }, 404);
    let inv = null;
    try {
      inv = await db.prepare('SELECT inviter_user_id, inviter_name, expires_at FROM household_invites WHERE token = ?').bind(token).first();
    } catch (error) {
      if (!missingTable(error)) throw error;
    }
    if (!inv) return json({ message: L('Pozvánka neexistuje.', 'Invite not found.') }, 404);
    const valid = inv.expires_at > new Date().toISOString();
    const myCtx = await getUserHouseholdContext(db, env.USER_ID);
    return json({
      status: 'ok',
      valid,
      inviterName: inv.inviter_name,
      expiresAt: inv.expires_at,
      alreadyInHousehold: Boolean(myCtx),
      isSelf: Number(inv.inviter_user_id) === Number(env.USER_ID)
    });
  }

  // POST /app/api/household/accept
  if (path === '/app/api/household/accept' && request.method === 'POST') {
    await ensureHouseholdTables(db);
    const body = await bodyOf(request);
    const token = String(body.token || '').trim();
    if (!TOKEN_RE.test(token)) return json({ message: L('Neplatná pozvánka.', 'Invalid invite.') }, 400);
    if (!HOUSEHOLD_CONSENT_VERSIONS.includes(body.avoidConsent)) return consentMissing();
    if (!await consentAllowed(db, env.USER_ID)) return tooMany();
    const now = new Date().toISOString();
    const gone = () => json({ message: L('Tahle pozvánka už neplatí.', 'This invite is no longer valid.') }, 404);
    const inv = await db.prepare('SELECT inviter_user_id, inviter_name, seed_plans_json, expires_at FROM household_invites WHERE token = ?').bind(token).first();
    if (!inv || inv.expires_at <= now) return gone();
    if (Number(inv.inviter_user_id) === Number(env.USER_ID)) {
      return json({ message: L('Vlastní pozvánku nejde přijmout na stejném účtu.', "You can't accept your own invite on the same account.") }, 400);
    }
    const [existingMe, existingInviter, profile] = await Promise.all([
      getUserHouseholdContext(db, env.USER_ID),
      getUserHouseholdContext(db, Number(inv.inviter_user_id)),
      savedProfile(env.DB, env.USER_ID).catch(() => null)
    ]);
    if (existingMe) {
      return json({ message: L('Už máš propojenou domácnost. Nejdřív ji odpoj.', 'You already have a linked household. Disconnect it first.') }, 409);
    }
    const taken = () => json({ message: L('Kdo tě pozval, už jídelníček s někým sdílí.', 'The person who invited you already shares their meal plan.') }, 409);
    if (existingInviter) return taken();
    // Both lists are known before the first shared meal is picked, or nobody is linked.
    const inviter = await Promise.resolve(databaseForUser ? databaseForUser(Number(inv.inviter_user_id)) : db)
      .then(own => savedProfile(own, inv.inviter_user_id)).catch(error => { console.error('Household inviter read failed', error.message); return null; });
    if (!profile || !inviter) return profileUnavailable();
    if (profile.avoidAsk) return checkAvoidFirst();
    if (inviter.avoidAsk) return json({ message: L('Kdo tě pozval, musí nejdřív zkontrolovat, co nejí.', "The person who invited you has to check what they don't eat first.") }, 409);
    let seed = {};
    try { seed = JSON.parse(inv.seed_plans_json || '{}'); } catch { seed = {}; }
    const hid = randomId(16);
    const member = (userId, name, share, eater) => db.prepare(`INSERT INTO household_members(household_id, user_id, display_name, share_avoid, diet_eating, diet_avoid_json, joined_at) SELECT ?,?,?,?,?,?,? WHERE ${LINKED}`)
      .bind(hid, Number(userId), cleanName(name, 'Partner'), share, EATING.includes(eater.dietEating) ? eater.dietEating : 'everything', JSON.stringify(cleanAvoid(eater.dietAvoid)), now, hid);
    // One batch: the household starts only while the invite is there (it may have
    // been cancelled since) and neither has paused health data since the lists were read, everything else only with the household, and an
    // account can be in one household (UNIQUE), so of two accepts one fails whole.
    const statements = [
      db.prepare('INSERT INTO households(id, cook_days_json, cook_moves_json, created_at) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM household_invites WHERE token = ?) AND NOT EXISTS (SELECT 1 FROM user_consents WHERE kind = \'health\' AND (withdrawn_at IS NOT NULL OR granted_at > ?) AND user_id IN (?, ?))')
        .bind(hid, JSON.stringify(cleanCookDays(seed.cookDays) || DEFAULT_COOK_DAYS), JSON.stringify(cleanCookMoves(seed.cookMoves)), now, token, now, Number(inv.inviter_user_id), Number(env.USER_ID)),
      member(inv.inviter_user_id, inv.inviter_name, 0, inviter),
      member(env.USER_ID, body.name || profile.displayName || session.user?.name, body.shareAvoid === true ? 1 : 0, profile)
    ];
    for (const p of (Array.isArray(seed.plans) ? seed.plans : [])) {
      if (DATE_RE.test(p?.start) && PLAN_MEALS.includes(p?.meal) && p?.recipeId) {
        statements.push(db.prepare(`INSERT OR IGNORE INTO household_meal_plans(household_id, start, meal, recipe_id, created_at) SELECT ?,?,?,?,? WHERE ${LINKED}`)
          .bind(hid, p.start, p.meal, String(p.recipeId), now, hid));
      }
    }
    // The consent is about this person, so one given for an own invite ends here and the
    // history gets both. The invites of both have done their job and go with the plans they carried.
    statements.push(
      db.prepare(`UPDATE user_consents SET withdrawn_at = ? WHERE user_id = ? AND kind = 'household' AND withdrawn_at IS NULL AND ${LINKED}`).bind(now, env.USER_ID, hid),
      grantConsent(db, env.USER_ID, body.avoidConsent, now, hid),
      db.prepare(`DELETE FROM household_invites WHERE (token = ? OR inviter_user_id = ?) AND ${LINKED}`).bind(token, env.USER_ID, hid));
    try { await db.batch(statements); } catch (error) {
      if (/UNIQUE constraint failed/i.test(String(error?.message || error))) return taken();
      throw error;
    }
    const ctx = await getUserHouseholdContext(db, env.USER_ID);
    if (!ctx) return gone();
    return json({ status: 'ok', household: serializeHousehold(ctx) });
  }

  // PATCH /app/api/household/me
  if (path === '/app/api/household/me' && request.method === 'PATCH') {
    const ctx = await getUserHouseholdContext(db, env.USER_ID);
    if (!ctx) return json({ message: L('Nejsi v propojené domácnosti.', 'You are not in a linked household.') }, 404);
    const body = await bodyOf(request);
    const statements = [];
    if (body.name !== undefined || body.shareAvoid !== undefined) {
      const nextName = body.name !== undefined ? cleanName(body.name, ctx.me.name) : ctx.me.name;
      const nextShare = body.shareAvoid !== undefined ? (body.shareAvoid ? 1 : 0) : (ctx.me.shareAvoid ? 1 : 0);
      statements.push(db.prepare('UPDATE household_members SET display_name = ?, share_avoid = ? WHERE household_id = ? AND user_id = ?').bind(nextName, nextShare, ctx.id, env.USER_ID));
    }
    if (body.cookDays !== undefined || body.cookMoves !== undefined) {
      const days = body.cookDays === undefined ? ctx.cookDays : cleanCookDays(body.cookDays);
      if (!days) return json({ message: L('Neplatné dny vaření.', 'Invalid cook days.') }, 400);
      statements.push(db.prepare('UPDATE households SET cook_days_json = ?, cook_moves_json = ? WHERE id = ?')
        .bind(JSON.stringify(days), JSON.stringify(cleanCookMoves(body.cookMoves === undefined ? ctx.cookMoves : body.cookMoves)), ctx.id));
    }
    if (statements.length) await db.batch(statements);
    const updated = await getUserHouseholdContext(db, env.USER_ID);
    return json({ status: 'ok', household: serializeHousehold(updated) });
  }

  // DELETE /app/api/household
  if (path === '/app/api/household' && request.method === 'DELETE') {
    await cleanupUserHousehold(db, env.USER_ID);
    return json({ status: 'ok', dissolved: true });
  }

  // GET /app/api/household/shopping-state
  if (path === '/app/api/household/shopping-state' && request.method === 'GET') {
    const shoppingKey = shoppingWeek(url.searchParams.get('key'));
    if (!shoppingKey) return json({ message: L('Neplatný klíč nákupu.', 'Invalid shopping key.') }, 400);
    const ctx = await getUserHouseholdContext(db, env.USER_ID);
    const scopeKey = ctx ? 'h:' + ctx.id : 'u:' + env.USER_ID;
    const state = await readShoppingState(db, scopeKey, shoppingKey, ctx);
    return json({ status: 'ok', ...state });
  }

  // PUT /app/api/household/shopping-state
  if (path === '/app/api/household/shopping-state' && request.method === 'PUT') {
    await ensureHouseholdTables(db);
    const body = await bodyOf(request);
    const shoppingKey = shoppingWeek(body.shoppingKey);
    if (!shoppingKey || !Array.isArray(body.updates) || body.updates.length > 100) {
      return json({ message: L('Neplatný požadavek.', 'Invalid request.') }, 400);
    }
    const ctx = await getUserHouseholdContext(db, env.USER_ID);
    const scopeKey = ctx ? 'h:' + ctx.id : 'u:' + env.USER_ID;
    const now = new Date().toISOString();
    const oldCutoff = new Date(Date.now() - 30 * 864e5).toISOString();
    const current = await readShoppingState(db, scopeKey, shoppingKey, ctx);
    const statements = [
      db.prepare('DELETE FROM household_shopping_state WHERE scope_key = ? AND shopping_key <> ? AND updated_at < ?').bind(scopeKey, REMINDERS_MAP_KEY, oldCutoff)
    ];
    if (Object.keys(current.items).length + body.updates.length > MAX_SHOPPING_ITEMS) return json({ message: L('Seznam je moc dlouhý.', 'The list is too long.') }, 400);
    for (const u of body.updates) {
      const k = String(u?.key || '').trim();
      if (!ITEM_KEY_RE.test(k)) return json({ message: L('Neplatná položka.', 'Invalid item.') }, 400);
      const prev = (Object.hasOwn(current.items, k) && current.items[k]) || { checked: false, haveGrams: 0 };
      const checked = u.checked === undefined ? (prev.checked ? 1 : 0) : (u.checked ? 1 : 0);
      let have = prev.haveGrams;
      if (u.haveGrams !== undefined) {
        const n = Number(u.haveGrams);
        if (!Number.isFinite(n) || n < 0 || n > 100_000) return json({ message: L('Neplatné množství.', 'Invalid amount.') }, 400);
        have = Math.round(n * 100) / 100;
      }
      if (checked === 0 && have === 0) {
        statements.push(db.prepare('DELETE FROM household_shopping_state WHERE scope_key = ? AND shopping_key = ? AND ingredient_key = ?').bind(scopeKey, shoppingKey, k));
      } else {
        statements.push(db.prepare(`INSERT INTO household_shopping_state(scope_key, shopping_key, ingredient_key, checked, have_grams, updated_at)
          VALUES(?,?,?,?,?,?)
          ON CONFLICT(scope_key, shopping_key, ingredient_key) DO UPDATE SET
            checked = excluded.checked, have_grams = excluded.have_grams, updated_at = excluded.updated_at`)
          .bind(scopeKey, shoppingKey, k, checked, have, now));
      }
    }
    await db.batch(statements);
    const updated = await readShoppingState(db, scopeKey, shoppingKey, ctx);
    return json({ status: 'ok', ...updated });
  }

  // PUT /app/api/household/reminders-owner
  if (path === '/app/api/household/reminders-owner' && request.method === 'PUT') {
    await ensureHouseholdTables(db);
    const body = await bodyOf(request);
    const deviceId = String(body.deviceId || '').trim().slice(0, 80);
    const deviceName = cleanName(body.deviceName || 'iPhone', 'iPhone');
    const release = body.release === true;
    if (!release && !deviceId) return json({ message: L('Chybí identifikátor zařízení.', 'Missing device id.') }, 400);
    const map = body.remindersMap !== undefined ? cleanRemindersMap(body.remindersMap) : null;
    const ctx = await getUserHouseholdContext(db, env.USER_ID);
    if (ctx) {
      if (release) {
        await db.prepare('UPDATE households SET reminders_owner_user_id = NULL, reminders_owner_device = NULL, reminders_owner_device_id = NULL, reminders_map_json = NULL WHERE id = ? AND reminders_owner_user_id = ?')
          .bind(ctx.id, env.USER_ID).run();
      } else if (map) {
        await db.prepare('UPDATE households SET reminders_owner_user_id = ?, reminders_owner_device = ?, reminders_owner_device_id = ?, reminders_map_json = ? WHERE id = ?')
          .bind(env.USER_ID, deviceName, deviceId, JSON.stringify(map), ctx.id).run();
      } else {
        await db.prepare('UPDATE households SET reminders_owner_user_id = ?, reminders_owner_device = ?, reminders_owner_device_id = ? WHERE id = ?')
          .bind(env.USER_ID, deviceName, deviceId, ctx.id).run();
      }
      const next = await getUserHouseholdContext(db, env.USER_ID);
      return json({ status: 'ok', remindersOwner: next?.remindersOwner || null, remindersMap: next?.remindersMap || {} });
    }
    // Solo user: store reminders map so reinstall or iPad can recognize the same Reminders list.
    const scopeKey = 'u:' + env.USER_ID;
    const now = new Date().toISOString();
    if (map) {
      const statements = [
        db.prepare('DELETE FROM household_shopping_state WHERE scope_key = ? AND shopping_key = ?').bind(scopeKey, REMINDERS_MAP_KEY),
        ...Object.entries(map).map(([k, extId]) =>
          db.prepare('INSERT INTO household_shopping_state(scope_key, shopping_key, ingredient_key, checked, have_grams, updated_at) VALUES(?,?,?,0,0,?)')
            .bind(scopeKey, REMINDERS_MAP_KEY, JSON.stringify([k, extId]), now))
      ];
      await db.batch(statements);
    }
    const solo = await readShoppingState(db, scopeKey, '', null);
    return json({ status: 'ok', remindersOwner: release ? null : { mine: true, deviceName, deviceId }, remindersMap: solo.remindersMap });
  }

  return json({ message: L('Nenalezeno.', 'Not found.') }, 404);
}

// ----- Public Universal Link page: GET /h/<token> -----
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function inviteHtml({ en, title, description = '', head = '', body }) {
  return `<!doctype html><html lang="${en ? 'en' : 'cs'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}">${head}<style>
:root{--bg:#F3EFE8;--card:#FBFAF7;--ink:#1B1A17;--muted:#6D6A63;--line:rgba(27,26,23,.09);--button:#15140F;--onbutton:#fff;--avatar:#1F6B52}
@media (prefers-color-scheme:dark){:root{--bg:#0A0B0C;--card:#1C1E1F;--ink:#ECEAE6;--muted:#9AA39F;--line:rgba(236,234,230,.08);--button:#F4F2EE;--onbutton:#0A0B0C;--avatar:#2E9E78}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif}
main{max-width:520px;margin:0 auto;padding:40px 20px 56px}
.eyebrow{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:14px;margin:0}
.avatar{width:30px;height:30px;border-radius:50%;background:var(--avatar);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:600;font-size:14px}
h1{font-family:"New York","Iowan Old Style",Georgia,serif;font-weight:400;font-size:36px;line-height:1.12;margin:14px 0 8px}
.sub{color:var(--muted);margin:0}
.card{list-style:none;margin:22px 0 0;padding:4px 18px;background:var(--card);border-radius:20px}
.card li{padding:13px 0;border-top:1px solid var(--line)}.card li:first-child{border-top:0}
.note{color:var(--muted);font-size:14px;margin:14px 2px 0}.note a{color:var(--ink)}
.button{display:flex;align-items:center;justify-content:center;height:52px;margin-top:22px;border-radius:999px;background:var(--button);color:var(--onbutton);font-weight:600;text-decoration:none}
</style></head><body><main>${body}</main></body></html>`;
}

// The link lets its holder in, so no search engine and no other site gets it.
const PAGE_HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };

export async function publicHouseholdInvitePage(request, db, url, env = {}) {
  const m = /^\/h\/([A-Za-z0-9_-]{10,32})$/.exec(url.pathname);
  if (!m || !db) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
  const token = m[1];
  const en = siteLang(request) === 'en', t = (cs, enText) => en ? enText : cs;
  const now = new Date().toISOString();
  let inv = null;
  try {
    inv = await db.prepare('SELECT token, inviter_name, expires_at FROM household_invites WHERE token = ?').bind(token).first();
  } catch (error) {
    if (!missingTable(error)) throw error;
  }
  if (!inv || inv.expires_at <= now) {
    return new Response(inviteHtml({
      en,
      title: t('Pozvánka už neplatí', 'Invite no longer valid'),
      body: `<h1>${t('Pozvánka už neplatí', 'This invite is no longer valid')}</h1><p class="sub">${t('Pozvánka vypršela, byla použitá, nebo odkaz neexistuje.', 'The invite expired, was already used, or the link does not exist.')}</p>`
    }), { status: 404, headers: PAGE_HEADERS });
  }
  const storeId = /^\d{6,12}$/.test(String(env.APP_STORE_ID || '')) ? String(env.APP_STORE_ID) : null;
  const store = storeId ? 'https://apps.apple.com/app/id' + storeId : null;
  const banner = storeId ? `<meta name="apple-itunes-app" content="app-id=${storeId}, app-argument=${escapeHtml(url.origin + url.pathname)}">` : '';
  const from = t(`${inv.inviter_name} tě zve ke společnému jídelníčku`, `${inv.inviter_name} invites you to a shared meal plan`);
  const title = t('Společné vaření v Aurinu', 'Cook together in Aurin');
  const description = t('Stejné recepty, nákupní seznam a porce pro každého zvlášť.', 'Shared recipes, shopping list, and portions tailored to each of you.');
  const head = banner + `<meta property="og:type" content="website"><meta property="og:site_name" content="Aurin"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}">`;
  const body = `<p class="eyebrow"><span class="avatar">${escapeHtml((inv.inviter_name || '?').slice(0, 1).toUpperCase())}</span>${escapeHtml(from)}</p>
<h1>${escapeHtml(title)}</h1>
<p class="sub">${escapeHtml(description)}</p>
<ul class="card">
  <li>${t('Stejný týdenní jídelníček a nákupní seznam', 'Same weekly meal plan and shopping list')}</li>
  <li>${t('Porce a příloha se spočítají podle cílů každého z vás', 'Portions and sides adapt to each person’s own targets')}</li>
  <li>${t('Soukromí: nikdy nesdílí tep, spánek, váhu ani tréninky', 'Privacy: heart rate, sleep, weight, and workouts are never shared')}</li>
</ul>
<a class="button" id="open" href="aurin://open/household/${escapeHtml(inv.token)}">${t('Otevřít v Aurinu', 'Open in Aurin')}</a>
<p class="note" id="noapp" hidden>${store ? `<a href="${store}">${t('Stáhni si Aurin z App Store', 'Get Aurin on the App Store')}</a>` : t('Aurin je dostupný v App Store.', 'Aurin is available on the App Store.')}</p>`;
  const script = `<script>document.getElementById("open").addEventListener("click",function(){setTimeout(function(){if(!document.hidden){${store ? 'location.href=document.querySelector("#noapp a").href' : 'document.getElementById("noapp").hidden=false'}}},1500)})</script>`;
  return new Response(inviteHtml({ en, title, description, head, body: body + script }), {
    headers: { ...PAGE_HEADERS, 'Content-Security-Policy': scriptPolicy(script) }
  });
}
