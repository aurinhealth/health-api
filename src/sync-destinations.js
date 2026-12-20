import { L } from './lang.js';
import { intervalsTypeOf } from './activity-type.js';
import { intervalsAuthorization } from './intervals-auth.js';
import { localDateTime, zonedTime, zoneOffsetMs } from './user-time.js';
import { grantedExtras, hasGoogleScope, HEALTH_PERMISSIONS } from './google-scopes.js';
import { MIN_MINUTES as GYM_MIN_MINUTES } from './gym-session-activity.js';
import { intervalsFetch, intervalsPaused } from "./intervals-backoff.js";
// Synchronizace: where Aurin sends what the user records, chosen per
// destination in the app (Settings → Synchronizace): Apple Health (written by
// the iPhone, which keeps its part of the preferences here too), Google
// Health, Intervals.icu and Wahoo (sent from here). Only destinations the
// app can really send to are listed; Wahoo only when its app is configured.
//
// Preferences per user and destination (sync_preferences): send planned
// workouts, send done activities, download done activities and which health
// data to send ('all' or a list of HEALTH_TYPES). A user without a row gets
// DEFAULTS, which keep what the app did before this screen existed.
//
// Done activities logged in the app (a manual workout, a gym session) go out
// through sendActivity; each destination's result is kept in sync_sends so
// the app can show it ("Odesláno do 2 aplikací") and try again.
//
// A send is never made twice by accident. A first send that got no answer
// (timeout, network) may well have gone through, so its row becomes 'unknown'
// instead of 'pending': the next try asks Intervals.icu for the day's activity
// with our external_id and updates it, and Google Health, which cannot be
// asked, is sent again only by hand ("Zkusit znovu").

export const DESTINATIONS = ['apple', 'google', 'intervals', 'wahoo'];
// Sent from the server; Apple Health is written by the iPhone.
const SERVER_DESTINATIONS = ['google', 'intervals', 'wahoo'];

// The health data each destination accepts. Intervals.icu: what
// wellness-sync.js (and weight-sync.js for weight) really writes there, and
// workouts: Apple Health's workouts watch-forward.js copies there.
// Apple Health: what the iPhone writes from the app's own entries, and with
// the user's yes what other apps sent to Aurin (OTHER_TYPES). Google
// Health: weight (weight-sync.js, with the weight-writing permission), the
// food log and the plain water logged in Aurin (food-google-sync.js).
export const HEALTH_TYPES = {
  apple: ['weight', 'nutrition', 'water', 'sleep', 'heartRate', 'restingHR', 'spO2', 'respiration', 'steps'],
  google: ['weight', 'nutrition', 'water'],
  intervals: ['weight', 'bodyFat', 'restingHR', 'hrv', 'sleep', 'steps', 'spO2', 'respiration', 'vo2max', 'workouts'],
  wahoo: []
};

// Apple Health's types that come from other apps (apple-health-forward.js),
// not from what the user logs in Aurin. They go only after the user's yes.
export const OTHER_TYPES = ['sleep', 'heartRate', 'restingHR', 'spO2', 'respiration', 'steps'];
// That yes and where sending starts: "consent:health@<at>" and "from:health@<since>" in Apple's health_json.
const OTHERS = /^(from|consent):health@(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)$/;

// What each destination can do at all; the app shows only these rows.
export const SUPPORTS = {
  intervals: { pushPlanned: true, pushActivities: true, pullActivities: true, health: true },
  // Apple Health has no planned workouts; downloading is the HealthKit reading in Zdroje dat.
  apple: { pushPlanned: false, pushActivities: true, pullActivities: true, health: true },
  google: { pushPlanned: false, pushActivities: true, pullActivities: true, health: true },
  // Wahoo (wahoo.js): plans to the ELEMNT and KICKR, done workouts back. No health data.
  wahoo: { pushPlanned: true, pushActivities: false, pullActivities: true, health: false }
};

// Before this screen: Intervals.icu got the plan and activities came from
// it, and a manual workout was promised there ("pošle do Intervals.icu").
// Health data (wellness, weight) goes to Intervals.icu, a third party, only
// once the athlete turns it on (the connect sheet or Synchronizace). Google Health got the food log and, with the
// permission, the weight, and its workouts came in; writing workouts there
// needs a permission nobody has yet, so it starts off. Apple Health got
// nothing.
// Google Health's "all" from before water was there still means weight and
// food: water starts only once the user ticks it (or Vše, saved as the list).
const GOOGLE_BEFORE_WATER = ['weight', 'nutrition'];
const DEFAULTS = {
  apple: { pushPlanned: false, pushActivities: false, pullActivities: false, health: [] },
  google: { pushPlanned: false, pushActivities: false, pullActivities: true, health: GOOGLE_BEFORE_WATER },
  intervals: { pushPlanned: true, pushActivities: true, pullActivities: true, health: [] },
  // Whoever connects Wahoo wants the plan on the head unit and the rides back.
  wahoo: { pushPlanned: true, pushActivities: false, pullActivities: true, health: [] }
};

// Workouts other apps recorded that Aurin can pass on, each with its own
// switch under "Workouts from other apps" on the destination's page
// (watch-forward.js): to Intervals.icu Wahoo's and Google Health's (Apple
// Health's is its health type 'workouts', one before this list), to Google
// Health Wahoo's, to Apple Health (written by the iPhone) Wahoo's and Google
// Health's. Apple Health's never go to Google Health: the Google Health app
// reads Apple Health itself. Wahoo's rides go to Intervals.icu as their FIT
// file, everything else as a summary. Each starts off and goes only after the
// user said yes in the app: Google's and Wahoo's API terms let their data go
// to another service only as the user asks for it. Stored in the
// destination's health_json as "from:<source>@<since>", <since> being the time
// sending starts from (the switch's moment, or 14 days before it when the user
// also wanted the last two weeks), and "consent:<source>@<at>", when the user
// said yes (GDPR art. 7(1)).
export const FORWARD_TO = { intervals: ['wahoo', 'google'], google: ['wahoo'], apple: ['wahoo', 'google'] };
export const BACKFILL_DAYS = 14;
const FORWARD = /^(from|consent):(wahoo|google)@(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)$/;
// The keys other apps' workouts are sent under (watch-forward.js).
const FORWARD_KEY = { apple: 'apple:', wahoo: 'wahoo:', google: 'google:' };

// Intervals.icu wellness field → the health type that allows it.
const WELLNESS_TYPE = { restingHR: 'restingHR', hrv: 'hrv', hrvSDNN: 'hrv', spO2: 'spO2', respiration: 'respiration', vo2max: 'vo2max', bodyFat: 'bodyFat', steps: 'steps', sleepSecs: 'sleep', avgSleepingHR: 'sleep', weight: 'weight' };

const KEY = /^[A-Za-z0-9:._-]{3,120}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const defaultSyncPrefs = destination => ({ ...structuredClone(DEFAULTS[destination] || { pushPlanned: false, pushActivities: false, pullActivities: false, health: [] }), ...(FORWARD_TO[destination] ? { forward: [] } : {}) });

export async function ensureSyncTables(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS sync_preferences (user_id INTEGER NOT NULL, destination TEXT NOT NULL, push_planned INTEGER NOT NULL DEFAULT 0, push_activities INTEGER NOT NULL DEFAULT 0, pull_activities INTEGER NOT NULL DEFAULT 0, health_json TEXT NOT NULL DEFAULT '[]', updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, destination))").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS sync_sends (user_id INTEGER NOT NULL, activity_key TEXT NOT NULL, destination TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', remote_id TEXT, message TEXT, payload_json TEXT NOT NULL DEFAULT '{}', attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, activity_key, destination))").run();
}

// The preferences as given, cleaned up: unknown health types go, missing
// fields keep `base`, switches a destination cannot do stay off.
export function normalizeSyncPrefs(destination, input = {}, base = defaultSyncPrefs(destination)) {
  const types = HEALTH_TYPES[destination] || [];
  const flag = name => typeof input?.[name] === 'boolean' ? input[name] : Boolean(base[name]);
  let health = input?.health === undefined ? base.health : input.health;
  if (health !== 'all') health = Array.isArray(health) ? [...new Set(health.map(String))].filter(t => types.includes(t)) : (base.health === 'all' ? 'all' : [...(base.health || [])]);
  const out = { pushPlanned: flag('pushPlanned'), pushActivities: flag('pushActivities'), pullActivities: flag('pullActivities'), health };
  const supports = SUPPORTS[destination] || {};
  for (const name of ['pushPlanned', 'pushActivities', 'pullActivities']) if (!supports[name]) out[name] = false;
  // Workouts from other apps. An app that does not send the list (an older
  // build) keeps what is saved.
  if (FORWARD_TO[destination]) {
    const list = Array.isArray(input?.forward) ? input.forward : base.forward || [];
    out.forward = FORWARD_TO[destination].filter(source => list.map(String).includes(source));
  }
  return out;
}

// The saved "from:" and "consent:" entries apart from the health types.
function splitHealth(stored) {
  const list = Array.isArray(stored) ? stored.map(String) : stored === 'all' ? ['all'] : [];
  const since = {}, consent = {}, others = {};
  for (const item of list) { const m = FORWARD.exec(item); if (m) (m[1] === 'from' ? since : consent)[m[2]] = m[3]; }
  for (const item of list) { const m = OTHERS.exec(item); if (m) others[m[1]] = m[2]; }
  const rest = list.filter(item => !FORWARD.test(item) && !OTHERS.test(item));
  return { health: rest.includes('all') ? 'all' : rest, since, consent, others };
}

// A save's failed read (strict): a retryable error for the app, not D1's text.
const readFailed = error => {
  console.error('Sync preferences read failed', error.message);
  return Object.assign(new Error(L('Nastavení se teď nepodařilo načíst. Zkus to prosím znovu.', "The settings couldn't be read just now. Please try again.")), { status: 503 });
};

async function forwardEntries(db, userId, destination = 'intervals', { strict = false } = {}) {
  try {
    const row = await db.prepare("SELECT health_json FROM sync_preferences WHERE user_id = ? AND destination = ?").bind(userId, destination).first();
    let stored = [];
    try { stored = JSON.parse(row?.health_json || '[]'); } catch { stored = []; }
    return splitHealth(stored);
  } catch (error) {
    if (strict && !/no such table/i.test(error.message)) throw readFailed(error);
    return { since: {}, consent: {}, others: {} };
  }
}

// Where Apple Health's data from other apps starts (apple-health-forward.js); null before the user's yes.
export async function othersSince(db, userId) {
  const { others } = await forwardEntries(db, userId, 'apple');
  return others.consent ? others.from || others.consent : null;
}

// When sending each source's workouts starts from ({ wahoo: ISO, … }).
export const forwardSince = async (db, userId, destination) => (await forwardEntries(db, userId, destination)).since;
// When the user said yes to each ({ wahoo: ISO, … }).
export const forwardConsent = async (db, userId, destination) => (await forwardEntries(db, userId, destination)).consent;

// Apple Health's workouts went to Intervals.icu with no choice of their own
// until they became one (watch-forward.js). A list saved before then that
// sends some health data keeps them; an empty one, or none, does not.
const WORKOUTS_CHOICE = Date.parse('2026-10-31T00:00:00Z');
const savedAt = text => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(text)) ? text : `${String(text).replace(' ', 'T')}Z`);

const fromRow = (destination, row) => {
  let stored = [];
  try { stored = JSON.parse(row.health_json || '[]'); } catch { stored = []; }
  let { health, since } = splitHealth(stored);
  if (destination === 'intervals' && Array.isArray(health) && health.length && !health.includes('workouts') && savedAt(row.updated_at) < WORKOUTS_CHOICE) health = [...health, 'workouts'];
  // Apple Health's "all" chosen before other apps' data was there, or without its yes: Aurin's own types only.
  if (destination === 'apple' && health === 'all' && !splitHealth(stored).others.consent) health = HEALTH_TYPES.apple.filter(type => !OTHER_TYPES.includes(type));
  if (destination === 'google' && health === 'all') health = GOOGLE_BEFORE_WATER;
  return { prefs: normalizeSyncPrefs(destination, { pushPlanned: Boolean(row.push_planned), pushActivities: Boolean(row.push_activities), pullActivities: Boolean(row.pull_activities), health, forward: Object.keys(since) }), since };
};

// One destination's preferences; the defaults when there is no row (or no
// table yet, e.g. before the migration ran), and after a failed read, so a sync
// goes on through a D1 blip. strict: a failed read throws instead; a save builds
// on what it reads, and on the defaults it stored them over the user's choices
// (D1 "internal error", prod 2026-12-15 and 12-17).
export async function readSyncPrefs(db, userId, destination, { strict = false } = {}) {
  try {
    const row = await db.prepare('SELECT push_planned, push_activities, pull_activities, health_json, updated_at FROM sync_preferences WHERE user_id = ? AND destination = ?').bind(userId, destination).first();
    if (!row) return { ...defaultSyncPrefs(destination), stored: false };
    const { prefs, since } = fromRow(destination, row), out = { ...prefs, stored: true };
    // Not in the answer the app reads: where each app's workouts start (watch-forward.js).
    if (FORWARD_TO[destination]) Object.defineProperty(out, 'since', { value: since, enumerable: false });
    return out;
  } catch (error) {
    if (!/no such table/i.test(error.message)) {
      if (strict) throw readFailed(error);
      console.error('Sync preferences read failed', error.message);
    }
    return { ...defaultSyncPrefs(destination), stored: false };
  }
}

export async function saveSyncPrefs(db, userId, destination, input, { now = Date.now() } = {}) {
  if (!DESTINATIONS.includes(destination)) throw Object.assign(new Error(L('Neznámá aplikace.', 'Unknown app.')), { status: 404 });
  await ensureSyncTables(db);
  const { stored, ...current } = await readSyncPrefs(db, userId, destination, { strict: true }); void stored;
  const next = normalizeSyncPrefs(destination, input, current);
  // A source kept on keeps its start; one turned on now starts now, or
  // BACKFILL_DAYS before when the user also wanted the last two weeks.
  let health = next.health, started = [], stopped = [];
  if (destination === 'google' && health === 'all') health = [...HEALTH_TYPES.google];
  if (FORWARD_TO[destination]) {
    const { since: before, consent } = await forwardEntries(db, userId, destination, { strict: true });
    const at = new Date(now).toISOString(), from = new Date(now - (input?.backfill === true ? BACKFILL_DAYS * 86400000 : 0)).toISOString();
    started = next.forward.filter(source => !before[source]);
    stopped = Object.keys(before).filter(source => !next.forward.includes(source));
    if (healthAllowed(current, 'workouts') && !healthAllowed(next, 'workouts')) stopped.push('apple');
    const entries = next.forward.flatMap(source => ['from:' + source + '@' + (before[source] || from), 'consent:' + source + '@' + (consent[source] || at)]);
    // Health data from other apps (Apple Health only): kept while any of its types is on,
    // given anew only with the app's yes (consent: true), so an older app's "All" sends nothing.
    if (destination === 'apple' && OTHER_TYPES.some(type => healthAllowed(next, type))) {
      const { others } = await forwardEntries(db, userId, destination, { strict: true });
      if (others.consent) entries.push('from:health@' + (others.from || others.consent), 'consent:health@' + others.consent);
      else if (input?.consent === true) entries.push('from:health@' + from, 'consent:health@' + at);
    }
    if (entries.length) health = [...(health === 'all' ? ['all'] : health), ...entries];
  }
  await db.prepare(`INSERT INTO sync_preferences (user_id, destination, push_planned, push_activities, pull_activities, health_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, destination) DO UPDATE SET push_planned = excluded.push_planned, push_activities = excluded.push_activities, pull_activities = excluded.pull_activities, health_json = excluded.health_json, updated_at = excluded.updated_at`)
    .bind(userId, destination, next.pushPlanned ? 1 : 0, next.pushActivities ? 1 : 0, next.pullActivities ? 1 : 0, JSON.stringify(health), new Date(now).toISOString()).run();
  // Turned off: what of that app has not gone yet does not go (consent withdrawn).
  for (const source of stopped) await db.prepare("DELETE FROM sync_sends WHERE user_id = ? AND destination = ? AND activity_key LIKE ? AND status IN ('pending', 'error', 'unknown')").bind(userId, destination, FORWARD_KEY[source] + '%').run();
  // Not part of the answer the app reads: which sources were just turned on.
  Object.defineProperty(next, 'started', { value: started, enumerable: false });
  return next;
}

// Disconnecting an app ends sending its workouts anywhere (a new connection
// asks again) and deletes Aurin's record of what went: Wahoo's terms count
// the workout ids as personal data, Google's Limited Use wants the data gone.
// A reconnect does not send twice: the next pass finds the ones already there
// (by our external_id at Intervals.icu, by their time elsewhere; watch-forward.js).
// A save that fails (D1 blip) does not keep the rest from going: each
// destination on its own, the record deleted anyway, then the first failure.
export async function stopForwarding(db, userId, source) {
  let failed = null;
  for (const destination of Object.keys(FORWARD_TO)) {
    const prefs = await readSyncPrefs(db, userId, destination);
    if (prefs.forward?.includes(source)) await saveSyncPrefs(db, userId, destination, { forward: prefs.forward.filter(s => s !== source) }).catch(error => { failed ||= error; });
  }
  await db.prepare("DELETE FROM sync_sends WHERE user_id = ? AND destination IN ('intervals', 'google', 'apple') AND activity_key LIKE ?").bind(userId, FORWARD_KEY[source] + '%').run().catch(error => { if (!/no such table/i.test(error.message)) throw error; });
  if (failed) throw failed;
}

// Disconnecting a destination (Google Health, Intervals.icu) ends what other
// apps sent there: a new connection asks again, and Aurin's record of what
// went is deleted, as it has no use any more.
export async function stopForwardingTo(db, userId, destination) {
  const prefs = await readSyncPrefs(db, userId, destination);
  const failed = prefs.forward?.length ? await saveSyncPrefs(db, userId, destination, { forward: [] }).then(() => null, error => error) : null;
  await db.prepare("DELETE FROM sync_sends WHERE user_id = ? AND destination = ? AND (activity_key LIKE 'wahoo:%' OR activity_key LIKE 'google:%')").bind(userId, destination).run().catch(error => { if (!/no such table/i.test(error.message)) throw error; });
  if (failed) throw failed;
}

export const healthAllowed = (prefs, type) => prefs?.health === 'all' || (Array.isArray(prefs?.health) && prefs.health.includes(type));

// Wellness updates ({ date: { field: value } }) without the fields the user
// does not send to Intervals.icu.
export function allowedWellness(updates, prefs) {
  const out = {};
  for (const [date, fields] of Object.entries(updates || {})) {
    for (const [field, value] of Object.entries(fields)) {
      const type = WELLNESS_TYPE[field];
      if (type && healthAllowed(prefs, type)) (out[date] ||= {})[field] = value;
    }
  }
  return out;
}

// Google permissions the chosen settings need and the user has not given, by
// name: writing workouts and weight are extras (EXTRA_SCOPES) granted in the
// "Rozšířit oprávnění Google" flow; writing food is one of the base ones.
export function googleMissingScopes(env, prefs) {
  const extras = grantedExtras(env), missing = [];
  if ((prefs.pushActivities || prefs.forward?.length) && !extras.activityWrite) missing.push('activityWrite');
  if (healthAllowed(prefs, 'weight') && !extras.weightWrite) missing.push('weightWrite');
  if ((healthAllowed(prefs, 'nutrition') || healthAllowed(prefs, 'water')) && !hasGoogleScope(env, HEALTH_PERMISSIONS.nutritionWrite)) missing.push('nutritionWrite');
  return missing;
}

export function destinationConnected(env, id) {
  if (id === 'intervals') return Boolean(env.INTERVALS_API_KEY);
  if (id === 'google') return Boolean(env.GOOGLE_REFRESH_TOKEN);
  if (id === 'wahoo') return Boolean(env.WAHOO_TOKEN);
  return null; // Apple Health is connected on the iPhone; the server cannot tell.
}

// Wahoo is offered only with its app configured (CLIENT_ID/SECRET).
const offered = (env, id) => id === 'wahoo' ? Boolean(String(env.WAHOO_CLIENT_ID || '').trim() && String(env.WAHOO_CLIENT_SECRET || '').trim()) || Boolean(env.WAHOO_TOKEN) : true;

// GET /app/api/sync/prefs: every destination with its state and preferences.
export async function syncOverview(env) {
  const destinations = [], ids = DESTINATIONS.filter(d => offered(env, d));
  // Side by side: when D1 is busy, each read in turn would wait in its queue again.
  const read = await Promise.all(ids.map(id => readSyncPrefs(env.DB, env.USER_ID, id)));
  for (const [i, id] of ids.entries()) {
    const { stored, ...prefs } = read[i];
    const row = { id, connected: destinationConnected(env, id), stored, prefs, supports: SUPPORTS[id], healthTypes: HEALTH_TYPES[id] };
    // The apps whose workouts can go on there: the connected ones.
    if (FORWARD_TO[id]) row.forwardSources = FORWARD_TO[id].filter(source => destinationConnected(env, source) && offered(env, source));
    if (id === 'google' && row.connected) row.missingScopes = googleMissingScopes(env, prefs);
    destinations.push(row);
  }
  return { status: 'ok', destinations };
}

// ---- Done activities ----

// { key, sport, name, date, start?, minutes, notes?, rpe? } as the app sends it.
export function normalizeActivity(input = {}) {
  const key = String(input.key || ''), date = String(input.date || ''), minutes = Number(input.minutes);
  const name = String(input.name || '').trim().slice(0, 180), sport = String(input.sport || '').toLowerCase();
  if (!KEY.test(key) || !DAY.test(date) || !name || !Number.isFinite(minutes) || minutes <= 0 || minutes > 1440) throw Object.assign(new Error(L('Aktivitě chybí název, den nebo délka.', 'The activity is missing a name, day or duration.')), { status: 400 });
  // The local start: a time with a zone (the gym's clock) in the user's zone, else noon.
  const raw = String(input.start || ''), start = raw ? localDateTime(raw) : '';
  const timed = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start) && start.slice(0, 10) === date;
  const startLocal = timed ? start.slice(0, 16) + ':00' : date + 'T12:00:00';
  const startUtc = timed && /(Z|[+-]\d{2}:?\d{2})$/.test(raw) && Number.isFinite(Date.parse(raw)) ? new Date(raw).toISOString() : null;
  const rpe = Number(input.rpe);
  // type: the Intervals.icu type the user chose (Změnit typ aktivity).
  const type = /^[A-Za-z]{2,40}$/.test(String(input.type || '')) ? String(input.type) : null;
  // What a watch measured (watch-forward.js): distance (m), heart rate, kcal.
  const measured = {};
  for (const [field, hi] of [['distance', 1000000], ['avgHr', 250], ['maxHr', 250], ['kcal', 20000]]) {
    const v = Number(input[field]);
    if (input[field] != null && Number.isFinite(v) && v > 0 && v <= hi) measured[field] = Math.round(v);
  }
  // A Wahoo workout (watch-forward.js) goes to Intervals.icu as its FIT file.
  const wahoo = /^\d{1,15}$/.test(String(input.wahoo ?? '')) ? String(input.wahoo) : null;
  return { key, sport, ...(type ? { type } : {}), name, date, startLocal, startUtc, minutes: Math.round(minutes), notes: String(input.notes || '').slice(0, 2000), rpe: Number.isInteger(rpe) && rpe >= 1 && rpe <= 10 ? rpe : null, ...measured, ...(wahoo ? { wahoo } : {}) };
}

const intervalsType = sport => ({ gym: 'WeightTraining', strength: 'WeightTraining', run: 'Run', ride: 'Ride', walk: 'Walk', swim: 'Swim', yoga: 'Yoga' }[sport] || 'Workout');

// The activity as Intervals.icu's manual activity. external_id marks it as the
// app's, so the import does not bring it back as a second copy.
export function intervalsActivity(userId, activity) {
  const body = {
    start_date_local: activity.startLocal,
    type: intervalsTypeOf(activity.type || intervalsType(activity.sport)),
    name: activity.name,
    moving_time: activity.minutes * 60,
    elapsed_time: activity.minutes * 60,
    description: activity.notes || undefined,
    external_id: EXTERNAL_PREFIX + userId + ':' + activity.key
  };
  if (activity.rpe) body.icu_rpe = activity.rpe;
  if (activity.distance) body.distance = activity.distance;
  if (activity.avgHr) body.average_heartrate = activity.avgHr;
  if (activity.maxHr) body.max_heartrate = activity.maxHr;
  if (activity.kcal) body.calories = activity.kcal;
  return body;
}

// A fetch whose missing answer (timeout, network) is told apart from a
// refusal: the request may well have gone through.
async function reach(fetchImpl, url, init) {
  try { return await fetchImpl(url, init); }
  catch (error) { throw Object.assign(new Error('No answer: ' + (error?.name || error?.message)), { noAnswer: true }); }
}

// The day's activity Intervals.icu already has with our external_id (a send
// whose answer was lost), so it is updated instead of made twice.
async function intervalsActivityId(headers, body, fetchImpl) {
  const day = body.start_date_local.slice(0, 10), next = new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
  const response = await fetchImpl('https://intervals.icu/api/v1/athlete/0/activities?oldest=' + day + '&newest=' + next, { headers, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Intervals.icu HTTP ' + response.status);
  const list = await response.json().catch(() => []);
  // Sent before 2026-11: under its old external_id (sentByAurin).
  const ids = [body.external_id, LEGACY_EXTERNAL_PREFIX + body.external_id.slice(EXTERNAL_PREFIX.length)];
  const match = (Array.isArray(list) ? list : []).find(a => ids.includes(a?.external_id));
  return match?.id == null ? null : String(match.id);
}

// A Wahoo workout as its FIT file, so Intervals.icu has the power, heart
// rate, cadence and route and works out the load itself. Intervals.icu skips
// a file it already has (Wahoo's own upload of the same ride) and answers
// with that activity. Null when Wahoo no longer gives the file: the summary
// goes as a manual activity instead.
async function uploadFit(env, activity, body, fetchImpl) {
  const { wahooFitFile } = await import('./wahoo-detail.js');
  const bytes = await wahooFitFile(env, activity.wahoo, { fetchImpl });
  if (!bytes) return null;
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'application/octet-stream' }), 'wahoo-' + activity.wahoo + '.fit');
  const query = new URLSearchParams({ name: body.name, external_id: body.external_id, device_name: 'Wahoo' });
  const response = await reach(fetchImpl, 'https://intervals.icu/api/v1/athlete/0/activities?' + query, {
    method: 'POST', headers: { Authorization: intervalsAuthorization(env.INTERVALS_API_KEY), Accept: 'application/json' }, body: form, signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Intervals.icu HTTP ' + response.status);
  const saved = await response.json().catch(() => null);
  const id = saved?.activities?.[0]?.id ?? saved?.id;
  if (id == null) throw new Error(L('Intervals.icu nepotvrdilo uložení.', 'Intervals.icu didn\'t confirm the save.'));
  return String(id);
}

async function pushIntervals(env, row, { fetchImpl, absent = false }) {
  const activity = JSON.parse(row.payload_json || '{}'), body = intervalsActivity(env.USER_ID, activity);
  const headers = { Authorization: intervalsAuthorization(env.INTERVALS_API_KEY), Accept: 'application/json', 'Content-Type': 'application/json' };
  // Sent before: the same activity is updated instead of made twice. `absent`:
  // the caller has just read those days from Intervals.icu without our
  // external_id (intervals-catchup.js), so the day is not asked again.
  const known = row.remote_id || (absent ? null : await intervalsActivityId(headers, body, fetchImpl));
  // A Wahoo ride is never changed in Aurin: once there, it stays as it is.
  if (activity.wahoo) {
    if (known) return String(known);
    const id = await uploadFit(env, activity, body, fetchImpl);
    if (id) return id;
  }
  const create = async () => {
    const response = await reach(fetchImpl, 'https://intervals.icu/api/v1/athlete/0/activities/manual', { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Intervals.icu HTTP ' + response.status);
    return (await response.json().catch(() => null))?.id;
  };
  let id;
  if (!known) id = await create();
  else {
    const url = 'https://intervals.icu/api/v1/activity/' + encodeURIComponent(known);
    const response = await reach(fetchImpl, url, { method: 'PUT', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
    // Deleted there meanwhile (or by the replace below before its POST went through): made again.
    if (response.status === 404) id = await create();
    else {
      if (!response.ok) throw new Error('Intervals.icu HTTP ' + response.status);
      const saved = await response.json().catch(() => null);
      id = saved?.id ?? known;
      // Intervals.icu answers a PUT with the activity but keeps a manual
      // activity's length (a gym session finished at 1 min, resumed and finished
      // at 76 min stayed 1 min, 2026-11-01). A length it did not take: the
      // activity is made again, under the same external_id.
      const kept = Number(saved?.moving_time);
      if (Number.isFinite(kept) && kept !== body.moving_time) {
        const removed = await reach(fetchImpl, url, { method: 'DELETE', headers, signal: AbortSignal.timeout(15000) });
        if (!removed.ok && removed.status !== 404) throw new Error('Intervals.icu HTTP ' + removed.status);
        id = await create();
      }
    }
  }
  if (id == null) throw new Error(L('Intervals.icu nepotvrdilo uložení.', 'Intervals.icu didn\'t confirm the save.'));
  return String(id);
}

// Google Health: the activity as an exercise data point (the shape the app
// reads back, apple-health.js and index.js googleExerciseActivity). A known
// record (its resource name) is patched instead of made again.
const GOOGLE_EXERCISE = /^users\/[^/]+\/dataTypes\/exercise\/dataPoints\/[^/?#]+$/;
// Only names from Google's Exercise.ExerciseType list: any other one is refused
// with HTTP 400 (INDOOR_BIKING for a Wahoo indoor ride, 2026-11-10). OTHER keeps
// the workout's own name, the other types get Google's.
const googleExerciseType = sport => ({ gym: 'STRENGTH_TRAINING', strength: 'STRENGTH_TRAINING', run: 'RUNNING', ride: 'BIKING', walk: 'WALKING', swim: 'SWIMMING', yoga: 'YOGA' }[sport] || 'OTHER');
const GOOGLE_OUT = { Run: 'RUNNING', TrailRun: 'RUNNING', VirtualRun: 'TREADMILL', Walk: 'WALKING', Hike: 'HIKING', Ride: 'BIKING', VirtualRide: 'STATIONARY_BIKE', MountainBikeRide: 'MOUNTAIN_BIKE', GravelRide: 'BIKING', EBikeRide: 'BIKING', WeightTraining: 'STRENGTH_TRAINING', Crossfit: 'STRENGTH_TRAINING', Swim: 'SWIMMING', OpenWaterSwim: 'SWIMMING', Yoga: 'YOGA' };
export const utcOffset = at => Math.round(zoneOffsetMs(at) / 1000) + 's';
export function googleExercise(activity) {
  const start = new Date(activity.startUtc ? Date.parse(activity.startUtc) : zonedTime(activity.startLocal));
  const end = new Date(+start + activity.minutes * 60000);
  // Without the offsets Google Health shows the workout at UTC (01:17 in Prague as 23:17 the day before).
  const exercise = { interval: { startTime: start.toISOString(), startUtcOffset: utcOffset(start), endTime: end.toISOString(), endUtcOffset: utcOffset(end) }, exerciseType: GOOGLE_OUT[activity.type] || googleExerciseType(activity.sport), displayName: activity.name.slice(0, 80), activeDuration: activity.minutes * 60 + 's' };
  if (activity.notes) exercise.notes = activity.notes.slice(0, 1000);
  // A Wahoo ride (watch-forward.js) brings what Wahoo measured.
  const summary = {};
  if (activity.wahoo && activity.distance) summary.distanceMillimeters = activity.distance * 1000;
  if (activity.wahoo && activity.kcal) summary.caloriesKcal = activity.kcal;
  if (activity.wahoo && activity.avgHr) summary.averageHeartRateBeatsPerMinute = String(activity.avgHr);
  if (Object.keys(summary).length) exercise.metricsSummary = summary;
  return { exercise };
}
// A long-running write answers with its operation (operations/…); the record
// is there once the operation is done (as food-google-sync.js polls it). The
// operation's record name, null while it still runs; a failed one throws
// with `failed`.
const GOOGLE_OPERATION = /^operations\/[^?#]+$/;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function googleOperation(fetchImpl, access, name, { wait, pollMs }) {
  for (let i = 0; i < 3; i++) {
    if (i || wait) await pause(pollMs);
    const response = await reach(fetchImpl, 'https://health.googleapis.com/v4/' + name, { headers: { Authorization: 'Bearer ' + access, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!response?.ok) continue;
    const data = await response.json().catch(() => ({}));
    if (data.error) throw Object.assign(new Error('Google operation failed'), { failed: true });
    if (data.done) {
      const record = data.response?.name;
      if (!GOOGLE_EXERCISE.test(record || '')) throw Object.assign(new Error('Google operation without a record'), { failed: true });
      return record;
    }
  }
  return null;
}
// Still running: kept as the send's remote_id, so the next try asks the
// operation first instead of posting a second copy.
const stillRunning = operation => Object.assign(new Error('Google operation still running'), { pending: operation });

async function pushGoogle(env, row, { fetchImpl, googleToken, pollMs = 1000 }) {
  if (!grantedExtras(env).activityWrite) throw Object.assign(new Error('Google scope missing'), { scope: 'activityWrite' });
  if (!googleToken) throw new Error('Google token unavailable');
  const activity = JSON.parse(row.payload_json || '{}');
  const access = await googleToken(env);
  let remote = row.remote_id || '';
  // An earlier write still running then: its record, else it is waited for.
  // One that failed made nothing, so the activity is sent anew.
  if (GOOGLE_OPERATION.test(remote)) {
    const record = await googleOperation(fetchImpl, access, remote, { wait: false, pollMs }).catch(error => { if (error.failed) return ''; throw error; });
    if (record === null) throw stillRunning(remote);
    remote = record;
  }
  const known = GOOGLE_EXERCISE.test(remote);
  const url = 'https://health.googleapis.com/v4/' + (known ? remote : 'users/me/dataTypes/exercise/dataPoints');
  const write = body => reach(fetchImpl, url, { method: known ? 'PATCH' : 'POST', headers: { Authorization: 'Bearer ' + access, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const point = googleExercise(activity);
  let response = await write(point);
  // Measured values Google refused: the workout goes without them.
  if (response.status === 400 && point.exercise.metricsSummary) {
    console.warn('Google Health refused the measured values', (await response.text().catch(() => '')).slice(0, 300));
    delete point.exercise.metricsSummary;
    response = await write(point);
  }
  const data = await response.json().catch(() => ({}));
  // Google's reason (which field), for the log: the error text alone does not say.
  if (response.status === 400) console.warn('Google Health refused the workout', JSON.stringify(data.error || {}).slice(0, 300));
  if (!response.ok) throw new Error('Google Health HTTP ' + response.status);
  if (data.error) throw new Error('Google operation failed');
  if (data.done === false) {
    if (!GOOGLE_OPERATION.test(data.name || '')) throw new Error('Google operation failed');
    const record = await googleOperation(fetchImpl, access, data.name, { wait: true, pollMs });
    // A known record keeps its name: the next try patches it again.
    if (record === null) throw stillRunning(known ? remote : data.name);
    return record;
  }
  return String(data.response?.name || data.name || remote || 'accepted');
}

const NAMES = { google: 'Google Health', intervals: 'Intervals.icu' };
const PUSH = { google: pushGoogle, intervals: pushIntervals };

function failure(destination, error) {
  if (error.scope) return L('Povol Aurinu zápis tréninků do Google Health (Rozšířit oprávnění Google).', 'Allow Aurin to write workouts to Google Health (Extend Google permissions).');
  if (/HTTP 40[13]/.test(error.message)) return L('Služba ' + NAMES[destination] + ' odmítla přístup. Připoj ji znovu.', NAMES[destination] + ' denied access. Reconnect it.');
  return L('Odeslání se nepodařilo. Zkus to znovu.', 'Sending failed. Try again.');
}

const setStatus = (env, row, status, message, remoteId = null) => env.DB.prepare(`UPDATE sync_sends SET status = ?, message = ?, remote_id = COALESCE(?, remote_id), attempts = attempts + 1, updated_at = CURRENT_TIMESTAMP
  WHERE user_id = ? AND activity_key = ? AND destination = ?`).bind(status, message, remoteId, env.USER_ID, row.activity_key, row.destination).run();

const NO_ANSWER = () => L('Odpověď nedorazila; aktivita už tam může být. Zkus to znovu, až si to ověříš.', 'No answer came; the activity may already be there. Try again once you have checked.');
// A first send Google Health never answered: only "Zkusit znovu" sends it again.
const googleUnsure = row => row.destination === 'google' && row.status === 'unknown' && !GOOGLE_EXERCISE.test(row.remote_id || '');

// Sends one stored activity to one destination and records the result.
// `force` is the user's own "Zkusit znovu".
async function deliver(env, row, options) {
  if (!PUSH[row.destination]) return { destination: row.destination, status: row.status, message: row.message || null };
  if (!destinationConnected(env, row.destination)) {
    const message = L('Služba ' + NAMES[row.destination] + ' není připojená.', NAMES[row.destination] + ' isn\'t connected.');
    await setStatus(env, row, 'error', message);
    return { destination: row.destination, status: 'error', message };
  }
  if (googleUnsure(row) && !options.force) return { destination: row.destination, status: 'unknown', message: row.message || NO_ANSWER() };
  try {
    const remoteId = await PUSH[row.destination](env, row, options);
    await setStatus(env, row, 'sent', null, remoteId);
    return { destination: row.destination, status: 'sent', remoteId: remoteId ?? row.remote_id ?? null };
  } catch (error) {
    console.error('Activity send failed', row.destination, error.message);
    // Accepted, not done yet: the cron asks again (retrySyncSends).
    if (error.pending) {
      const message = L('Google Health zápis ještě dokončuje.', 'Google Health is still finishing the write.');
      await setStatus(env, row, 'pending', message, error.pending);
      return { destination: row.destination, status: 'pending', message };
    }
    // No answer to a first send: it may be there, so the next try looks before it sends again.
    if (error.noAnswer && !row.remote_id) {
      const message = NO_ANSWER();
      await setStatus(env, row, 'unknown', message);
      return { destination: row.destination, status: 'unknown', message };
    }
    const message = failure(row.destination, error);
    await setStatus(env, row, 'error', message);
    return { destination: row.destination, status: 'error', message, ...(error.scope ? { needsScope: error.scope } : {}) };
  }
}

// A done activity to every destination the user sends activities to. Returns
// one entry per destination it went to (sent or error); Apple Health is
// written by the iPhone and is not in the list. `googleToken` makes the
// Google access token (index.js googleToken); `only` limits the destinations.
// `forwarded`: another app's workout (watch-forward.js), which has its own
// switch, so "Hotové tréninky" (what the user logs in Aurin) does not count.
export async function sendActivity(env, input, { fetchImpl = intervalsFetch(env), googleToken = null, only = SERVER_DESTINATIONS, pollMs, absent = false, forwarded = false } = {}) {
  const activity = normalizeActivity(input);
  // A gym session finished within minutes of its start (ended on the watch, by
  // the idle end, a mistaken Dokončit) is not sent: the real finish sends it with
  // its length (gym-session-activity.js keeps the same minimum).
  if (activity.key.startsWith('gym:') && activity.minutes < GYM_MIN_MINUTES) return { status: 'ok', key: activity.key, sends: [], short: true };
  await ensureSyncTables(env.DB);
  const sends = [];
  for (const destination of SERVER_DESTINATIONS.filter(d => only.includes(d))) {
    const prefs = await readSyncPrefs(env.DB, env.USER_ID, destination);
    if (!(prefs.pushActivities || forwarded) || !offered(env, destination) || !destinationConnected(env, destination)) continue;
    // A changed activity (the same key) is sent again with its new content; a
    // first send nobody answered stays 'unknown', so Google Health is not sent twice.
    await env.DB.prepare(`INSERT INTO sync_sends (user_id, activity_key, destination, status, payload_json) VALUES (?, ?, ?, 'pending', ?)
      ON CONFLICT(user_id, activity_key, destination) DO UPDATE SET payload_json = excluded.payload_json,
        status = CASE WHEN sync_sends.status = 'unknown' AND sync_sends.remote_id IS NULL THEN 'unknown' ELSE 'pending' END,
        message = CASE WHEN sync_sends.status = 'unknown' AND sync_sends.remote_id IS NULL THEN sync_sends.message ELSE NULL END, attempts = 0, updated_at = CURRENT_TIMESTAMP`)
      .bind(env.USER_ID, activity.key, destination, JSON.stringify(activity)).run();
    const row = await env.DB.prepare('SELECT * FROM sync_sends WHERE user_id = ? AND activity_key = ? AND destination = ?').bind(env.USER_ID, activity.key, destination).first();
    sends.push(await deliver(env, row, { fetchImpl, googleToken, pollMs, absent }));
  }
  return { status: 'ok', key: activity.key, sends };
}

// GET /app/api/sync/sends?key=…: the activity's state per destination.
export async function activitySends(env, key) {
  if (!KEY.test(String(key || ''))) return [];
  try {
    const rows = (await env.DB.prepare('SELECT destination, status, remote_id, message, updated_at FROM sync_sends WHERE user_id = ? AND activity_key = ?').bind(env.USER_ID, key).all()).results || [];
    return rows.map(r => ({ destination: r.destination, status: r.status, remoteId: r.remote_id || null, message: r.message || null, updatedAt: r.updated_at }));
  } catch (error) {
    if (/no such table/i.test(error.message)) return [];
    throw error;
  }
}

// "Zkusit znovu": one destination of one activity again.
export async function retrySend(env, key, destination, { fetchImpl = intervalsFetch(env), googleToken = null } = {}) {
  await ensureSyncTables(env.DB);
  const row = await env.DB.prepare('SELECT * FROM sync_sends WHERE user_id = ? AND activity_key = ? AND destination = ?').bind(env.USER_ID, String(key || ''), String(destination || '')).first();
  if (!row) throw Object.assign(new Error(L('Odeslání se nenašlo. Zkus to znovu.', 'Couldn\'t find this send. Try again.')), { status: 404 });
  return deliver(env, row, { fetchImpl, googleToken, force: true });
}

// Cron: sends that never started, failed only a few times or got no answer
// where a second try is safe (Intervals.icu looks the activity up first).
// Google Health waits for the user.
export async function retrySyncSends(env, { fetchImpl = intervalsFetch(env), googleToken = null, limit = 10 } = {}) {
  let rows = [];
  try {
    rows = (await env.DB.prepare("SELECT * FROM sync_sends WHERE user_id = ? AND destination IN ('google', 'intervals') AND status IN ('pending', 'error', 'unknown') AND NOT (destination = 'google' AND status = 'unknown') AND attempts < 3 AND updated_at < datetime('now', '-5 minutes') ORDER BY updated_at LIMIT ?").bind(env.USER_ID, limit).all()).results || [];
  } catch (error) {
    if (/no such table/i.test(error.message)) return [];
    throw error;
  }
  const results = [];
  // While Intervals.icu asks to wait (HTTP 429) its sends keep their attempts for later.
  if (rows.some(row => row.destination === 'intervals') && await intervalsPaused(env)) rows = rows.filter(row => row.destination !== 'intervals');
  for (const row of rows) if (destinationConnected(env, row.destination)) results.push(await deliver(env, row, { fetchImpl, googleToken }));
  return results;
}

// The Intervals.icu ids of activities the app sent there, so the activity
// import skips them (the app keeps its own copy): id -> { key, counted }.
const COUNTED = "CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.intervalsLoad') END";
export async function sentIntervalsIds(db, userId) {
  try {
    const rows = (await db.prepare(`SELECT remote_id, activity_key, ${COUNTED} AS counted FROM sync_sends WHERE user_id = ? AND destination = 'intervals' AND remote_id IS NOT NULL`).bind(userId).all()).results || [];
    return new Map(rows.map(r => [String(r.remote_id), { key: r.activity_key, counted: r.counted === 1 }]));
  } catch { return new Map(); }
}
// A workout of another app that Aurin sent there (watch-forward.js) and the
// import met again: whether Intervals.icu counts it into its fitness (a Wahoo
// FIT file always, a watch summary only when it can tell the load from the
// heart rate). Kept on the send, written only when it changes; null when nothing to write.
export function countedStatement(db, userId, sent, activity) {
  const counted = Number(activity?.icu_training_load) > 0;
  if (!sent || !/^(apple|google|wahoo):/.test(sent.key) || sent.counted === counted) return null;
  return db.prepare("UPDATE sync_sends SET payload_json = json_set(CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END, '$.intervalsLoad', ?) WHERE user_id = ? AND activity_key = ? AND destination = 'intervals'")
    .bind(counted ? 1 : 0, userId, sent.key);
}
// The keys of the other apps' workouts Intervals.icu counts itself: sent and
// counted there, or there already from elsewhere ('same'). own-fitness.js
// does not add their load to its fitness a second time.
export async function countedByIntervals(db, userId) {
  try {
    const rows = (await db.prepare(`SELECT activity_key FROM sync_sends WHERE user_id = ? AND destination = 'intervals' AND (status = 'same' OR (remote_id IS NOT NULL AND ${COUNTED} = 1))`).bind(userId).all()).results || [];
    return new Set(rows.map(r => r.activity_key));
  } catch (error) {
    if (/no such table/i.test(String(error?.message || error))) return new Set();
    throw error;
  }
}
// Aurin's own records at Intervals.icu carry external_id "aurin:<user>:<key>";
// ones sent before 2026-11 keep their "loadwise:…" (renaming them there would make copies).
export const EXTERNAL_PREFIX = 'aurin:', LEGACY_EXTERNAL_PREFIX = 'loadwise:';
export const ownExternalId = id => [EXTERNAL_PREFIX, LEGACY_EXTERNAL_PREFIX].some(prefix => String(id || '').startsWith(prefix));
export const sentByAurin = activity => ownExternalId(activity?.external_id);
