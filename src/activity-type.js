// The type of a done activity, changed by the user (Training → an activity →
// ⋯ → Změnit typ aktivity): a watch that logged a walk as a run.
//
// Types are Intervals.icu's activity types, each with the app's sport group
// (ride, run, strength, swim, walk, other) that icons, plans and load read.
//
// Where the change goes:
// - Intervals.icu: the activity is updated there (PUT /activity/{id}).
// - Made in the app (a gym session, a workout typed in): kept here and sent
//   again to where it went (Intervals.icu, Google Health); the app replaces
//   its own Apple Health copy (the same sync identifier).
// - Google Health and Apple Health: only the app that recorded a workout may
//   change it, so the change stays in Aurin. The stored row is rewritten
//   and marked (aurinType), and the syncs keep the mark (KEEP_TYPE_SQL).
import { L } from './lang.js';
import { intervalsAuthorization } from './intervals-auth.js';
import { sendActivity } from './sync-destinations.js';
import { otherSportKind } from './strength-balance.js';
import { intervalsFetch } from "./intervals-backoff.js";

// [Intervals.icu type, Czech, English, group]
export const ACTIVITY_TYPES = [
  ['Run', 'Běh', 'Run', 'run'],
  ['TrailRun', 'Trailový běh', 'Trail run', 'run'],
  ['VirtualRun', 'Běh na pásu', 'Treadmill run', 'run'],
  ['Walk', 'Chůze', 'Walk', 'walk'],
  ['Hike', 'Turistika', 'Hike', 'walk'],
  ['Ride', 'Kolo', 'Ride', 'ride'],
  ['VirtualRide', 'Kolo na trenažéru', 'Indoor ride', 'ride'],
  ['MountainBikeRide', 'Horské kolo', 'Mountain bike', 'ride'],
  ['GravelRide', 'Gravel', 'Gravel ride', 'ride'],
  ['EBikeRide', 'Elektrokolo', 'E-bike ride', 'ride'],
  ['WeightTraining', 'Posilovna', 'Gym', 'strength'],
  ['Crossfit', 'Crossfit', 'Crossfit', 'strength'],
  ['HighIntensityIntervalTraining', 'HIIT', 'HIIT', 'other'],
  ['Swim', 'Plavání', 'Swim', 'swim'],
  ['OpenWaterSwim', 'Plavání ve volné vodě', 'Open water swim', 'swim'],
  ['Rowing', 'Veslování', 'Rowing', 'other'],
  ['VirtualRow', 'Veslovací trenažér', 'Indoor rowing', 'other'],
  ['Kayaking', 'Kajak', 'Kayaking', 'other'],
  ['Canoeing', 'Kanoe', 'Canoeing', 'other'],
  ['StandUpPaddling', 'Paddleboard', 'Stand-up paddling', 'other'],
  ['Surfing', 'Surfování', 'Surfing', 'other'],
  ['Windsurf', 'Windsurfing', 'Windsurfing', 'other'],
  ['Kitesurf', 'Kiteboarding', 'Kitesurfing', 'other'],
  ['Sail', 'Plachtění', 'Sailing', 'other'],
  ['NordicSki', 'Běžky', 'Cross-country skiing', 'other'],
  ['AlpineSki', 'Sjezdové lyžování', 'Alpine skiing', 'other'],
  ['BackcountrySki', 'Skialpy', 'Ski touring', 'other'],
  ['Snowboard', 'Snowboard', 'Snowboard', 'other'],
  ['Snowshoe', 'Sněžnice', 'Snowshoeing', 'walk'],
  ['RollerSki', 'Kolečkové lyže', 'Roller skiing', 'other'],
  ['IceSkate', 'Bruslení', 'Ice skating', 'other'],
  ['InlineSkate', 'Inline brusle', 'Inline skating', 'other'],
  ['RockClimbing', 'Lezení', 'Climbing', 'other'],
  ['Yoga', 'Jóga', 'Yoga', 'other'],
  ['Pilates', 'Pilates', 'Pilates', 'other'],
  ['Elliptical', 'Eliptický trenažér', 'Elliptical', 'other'],
  ['StairStepper', 'Schodový trenažér', 'Stair stepper', 'other'],
  ['Tennis', 'Tenis', 'Tennis', 'other'],
  ['Squash', 'Squash', 'Squash', 'other'],
  ['Badminton', 'Badminton', 'Badminton', 'other'],
  ['TableTennis', 'Stolní tenis', 'Table tennis', 'other'],
  ['Padel', 'Padel', 'Padel', 'other'],
  ['Pickleball', 'Pickleball', 'Pickleball', 'other'],
  ['Soccer', 'Fotbal', 'Football', 'other'],
  ['Hockey', 'Hokej', 'Hockey', 'other'],
  ['Rugby', 'Ragby', 'Rugby', 'other'],
  ['Golf', 'Golf', 'Golf', 'other'],
  ['Workout', 'Jiné', 'Other', 'other']
];
// Sports Apple Health knows and Intervals.icu doesn't: they go there as a
// "Workout" with their name (intervalsTypeOf). Named as HealthKit names them.
const AURIN_TYPES = [
  ['Basketball', 'Basketbal', 'Basketball'], ['Volleyball', 'Volejbal', 'Volleyball'], ['Handball', 'Házená', 'Handball'],
  ['Baseball', 'Baseball', 'Baseball'], ['Softball', 'Softball', 'Softball'], ['AmericanFootball', 'Americký fotbal', 'American football'],
  ['AustralianFootball', 'Australský fotbal', 'Australian football'], ['Cricket', 'Kriket', 'Cricket'], ['Lacrosse', 'Lakros', 'Lacrosse'],
  ['Racquetball', 'Racquetball', 'Racquetball'], ['Boxing', 'Box', 'Boxing'], ['Kickboxing', 'Kickbox', 'Kickboxing'],
  ['MartialArts', 'Bojová umění', 'Martial arts'], ['Wrestling', 'Zápas', 'Wrestling'], ['Fencing', 'Šerm', 'Fencing'],
  ['Dance', 'Tanec', 'Dance'], ['Barre', 'Barre', 'Barre'], ['TaiChi', 'Tai-či', 'Tai chi'], ['MindAndBody', 'Mysl a tělo', 'Mind and body'],
  ['Flexibility', 'Protažení', 'Flexibility'], ['Cooldown', 'Zklidnění', 'Cooldown'], ['JumpRope', 'Švihadlo', 'Jump rope'],
  ['StepTraining', 'Step aerobik', 'Step training'], ['Gymnastics', 'Gymnastika', 'Gymnastics'], ['TrackAndField', 'Atletika', 'Track and field'],
  ['Archery', 'Lukostřelba', 'Archery'], ['Bowling', 'Bowling', 'Bowling'], ['Curling', 'Curling', 'Curling'], ['DiscSports', 'Frisbee', 'Disc sports'],
  ['EquestrianSports', 'Jezdectví', 'Horse riding'], ['Fishing', 'Rybaření', 'Fishing'], ['Hunting', 'Lov', 'Hunting'],
  ['WaterPolo', 'Vodní pólo', 'Water polo'], ['WaterFitness', 'Vodní aerobik', 'Water fitness'], ['Handcycle', 'Handbike', 'Handcycle'],
  ['Wheelchair', 'Vozík', 'Wheelchair'], ['Play', 'Hra', 'Play'], ['FitnessGaming', 'Fitness hry', 'Fitness gaming']
].map(t => [...t, 'other']);
ACTIVITY_TYPES.splice(ACTIVITY_TYPES.length - 1, 0, ...AURIN_TYPES);
const AURIN_ONLY = new Set(AURIN_TYPES.map(t => t[0]));
/** The type Intervals.icu takes: one only Aurin knows is a "Workout". */
export const intervalsTypeOf = type => (AURIN_ONLY.has(type) ? 'Workout' : type);
const BY_TYPE = new Map(ACTIVITY_TYPES.map(t => [t[0], t]));

/** The sport group of a known type, else null (the caller guesses from the
 *  type and the name). "Workout" says nothing, so its name decides. */
export const groupOfType = type => (type === 'Workout' ? null : BY_TYPE.get(String(type || ''))?.[3] ?? null);
export const typeName = type => { const t = BY_TYPE.get(type); return t ? L(t[1], t[2]) : type; };
// A watch's sport (Google Health's exerciseType, and HealthKit's as
// apple-health.js stores it) as an Intervals.icu type, for the sports whose
// name differs. TABLE_TENNIS, KAYAKING and the like match by their name.
const WATCH_TYPES = {
  RUNNING: 'Run', TREADMILL: 'VirtualRun', TREADMILL_RUNNING: 'VirtualRun', TRAIL_RUNNING: 'TrailRun',
  WALKING: 'Walk', TREADMILL_WALK: 'Walk', TREADMILL_WALKING: 'Walk', HIKING: 'Hike', SNOWSHOEING: 'Snowshoe',
  BIKING: 'Ride', CYCLING: 'Ride', ROAD_BIKING: 'Ride', OUTDOOR_BIKE: 'Ride', INDOOR_BIKING: 'VirtualRide', STATIONARY_BIKE: 'VirtualRide', STATIONARY_BIKING: 'VirtualRide', SPINNING: 'VirtualRide',
  MOUNTAIN_BIKE: 'MountainBikeRide', MOUNTAIN_BIKING: 'MountainBikeRide', ELECTRIC_BIKE: 'EBikeRide', E_BIKING: 'EBikeRide',
  SWIMMING: 'Swim', SWIMMING_POOL: 'Swim', POOL_SWIMMING: 'Swim', OPEN_WATER_SWIMMING: 'OpenWaterSwim', SWIMMING_OPEN_WATER: 'OpenWaterSwim',
  WEIGHTLIFTING: 'WeightTraining', WEIGHTS: 'WeightTraining', STRENGTH_TRAINING: 'WeightTraining', CORE_TRAINING: 'WeightTraining',
  HIIT: 'HighIntensityIntervalTraining', HIGH_INTENSITY_INTERVAL_TRAINING: 'HighIntensityIntervalTraining',
  ROWING_MACHINE: 'VirtualRow', INDOOR_ROWING: 'VirtualRow', STAIR_CLIMBING: 'StairStepper', STAIR_CLIMBER: 'StairStepper', STAIRS: 'StairStepper',
  FOOTBALL: 'Soccer', ICE_HOCKEY: 'Hockey', FIELD_HOCKEY: 'Hockey',
  CROSS_COUNTRY_SKIING: 'NordicSki', SKIING: 'AlpineSki', DOWNHILL_SKIING: 'AlpineSki', ALPINE_SKIING: 'AlpineSki', SNOWBOARDING: 'Snowboard',
  ICE_SKATING: 'IceSkate', SKATING: 'IceSkate', INLINE_SKATING: 'InlineSkate', ROLLER_SKATING: 'InlineSkate', CLIMBING: 'RockClimbing',
  SAILING: 'Sail', KITESURFING: 'Kitesurf', WINDSURFING: 'Windsurf', PADDLEBOARDING: 'StandUpPaddling', STAND_UP_PADDLEBOARDING: 'StandUpPaddling',
  PADDLE_SPORTS: 'Kayaking', SNOW_SPORTS: 'AlpineSki', SURFING_SPORTS: 'Surfing', SKATING_SPORTS: 'IceSkate', DANCING: 'Dance', CARDIO_DANCE: 'Dance',
  SOCIAL_DANCE: 'Dance', DANCE_INSPIRED_TRAINING: 'Dance', PREPARATION_AND_RECOVERY: 'Cooldown', STRETCHING: 'Flexibility', HAND_CYCLING: 'Handcycle',
  WHEELCHAIR_WALK_PACE: 'Wheelchair', WHEELCHAIR_RUN_PACE: 'Wheelchair', HORSEBACK_RIDING: 'EquestrianSports', FRISBEE: 'DiscSports', SKIPPING_ROPE: 'JumpRope'
};
const BY_UPPER = new Map(ACTIVITY_TYPES.map(t => [t[0].toUpperCase(), t[0]]));
/** The Intervals.icu type of a watch's sport, else null. A type the user
 *  chose in Aurin (activity-type.js changeActivityType) is one already. */
export const watchType = exerciseType => {
  const s = String(exerciseType || '');
  if (BY_TYPE.has(s)) return s;
  return WATCH_TYPES[s] || BY_UPPER.get(s.replace(/_/g, '')) || null;
};

// Plus → Log workout (POST /app/api/workouts/manual): the sports it takes and
// the Intervals.icu type a typed-in workout is stored and sent with. Ride, run,
// swim and gym have their own; "other" (More) takes the type picked from
// GET /app/api/activity/types, else "Workout" with its own name. Google Health
// gets the type's exercise type or OTHER with the name (sync-destinations.js
// googleExercise); the iPhone writes Apple Health from the returned `type`.
export const MANUAL_SPORTS = ['ride', 'run', 'swim', 'gym', 'other'];
const MANUAL_DEFAULT = { ride: 'Ride', run: 'Run', swim: 'Swim', gym: 'WeightTraining', other: 'Workout' };
const MANUAL_GROUP = { ride: 'ride', run: 'run', swim: 'swim', gym: 'strength' };
export function manualWorkoutType(sport, type = null) {
  const picked = BY_TYPE.has(String(type || '')) ? String(type) : null;
  if (!MANUAL_DEFAULT[sport]) return null;
  // A picked type of the sport itself (Trail run, Open water swim); "other" any known one.
  if (picked && (sport === 'other' || BY_TYPE.get(picked)[3] === MANUAL_GROUP[sport])) return picked;
  return MANUAL_DEFAULT[sport];
}

/** GET /app/api/activity/types: the list in the user's language. */
// category: how an other sport counts (strength-balance.js otherSportKind), for
// Settings → Sports → Your other sports; null for one with no known muscle load.
const CATEGORY = () => ({ team: L('Týmový sport', 'Team sport'), racket: L('Raketový sport', 'Racket sport'), skate: L('Bruslení', 'Skating'), ski: L('Zimní sport', 'Snow sport'), combat: L('Bojový sport', 'Combat sport'), riding: L('Jezdectví', 'Riding'), paddle: L('Vodní sport', 'Paddle sport'), climb: L('Lezení', 'Climbing'), fitness: L('Kondiční trénink', 'Fitness') });
// Hockey counts like skating but reads as the team sport it is.
export const categoryOf = type => { const kind = otherSportKind(type); return kind ? { kind, name: CATEGORY()[/hockey/i.test(type) ? 'team' : kind] } : null; };
export const activityTypes = () => ACTIVITY_TYPES.map(([type, cs, en, group]) => ({ type, name: L(cs, en), group, ...(group === 'other' ? { category: categoryOf(type) } : {}) }));
/** A type an athlete can keep as one of their other sports (not ride, run, swim, gym or "Other"). */
export const isOtherSport = type => type !== 'Workout' && BY_TYPE.get(String(type || ''))?.[3] === 'other';

// Aurin's marks on a stored activity: aurinType, aurinKcal, aurinKcalDevice and
// aurinMerge. Rows from before 2026-11 were renamed from loadwise… (migration
// 0033, run again once the new version is live: after-deploy/). Until then a mark
// the old version wrote during the deploy is still read here, not in KEEP_TYPE_SQL.
export const mark = (payload, name) => payload?.['aurin' + name] ?? payload?.['loadwise' + name];
const LEGACY_MARKS = ['Type', 'Kcal', 'KcalDevice', 'Merge'];
// The payload with its marks under their new names only.
export function renameMarks(payload) {
  for (const name of LEGACY_MARKS) {
    if (payload['loadwise' + name] === undefined) continue;
    if (payload['aurin' + name] === undefined) payload['aurin' + name] = payload['loadwise' + name];
    delete payload['loadwise' + name];
  }
  return payload;
}

// Every sync that writes an activity or exercise row (Intervals.icu, Google
// Health, Apple Health, Wahoo) keeps a type the user chose and calories set in Aurin
// (activity-edits.js): use in place of `payload_json = excluded.payload_json`.
const OLD = name => `json_extract(health_datapoints.payload_json, '$.aurin${name}')`;
const TYPE = OLD('Type');
const TYPED = `CASE
  WHEN json_valid(health_datapoints.payload_json) AND json_valid(excluded.payload_json)
    AND ${TYPE} IS NOT NULL
    AND json_type(excluded.payload_json, '$.exercise') = 'object'
  THEN json_set(excluded.payload_json,
    '$.aurinType', ${TYPE},
    '$.exercise.exerciseType', ${TYPE},
    '$.exercise.displayName', json_extract(health_datapoints.payload_json, '$.exercise.displayName'))
  -- A Wahoo activity (Intervals.icu's shape): the type sits at the top.
  WHEN json_valid(health_datapoints.payload_json) AND json_valid(excluded.payload_json)
    AND ${TYPE} IS NOT NULL
  THEN json_set(excluded.payload_json,
    '$.aurinType', ${TYPE},
    '$.type', ${TYPE})
  ELSE excluded.payload_json END`;
const KCAL = OLD('Kcal');
const DEVICE = OLD('KcalDevice');
const KEEP_KCAL = `CASE
  WHEN json_valid(health_datapoints.payload_json) AND json_valid(excluded.payload_json) AND ${KCAL} IS NOT NULL
  THEN CASE WHEN json_type(excluded.payload_json, '$.exercise.metricsSummary') = 'object'
    THEN json_set(${TYPED}, '$.aurinKcal', ${KCAL}, '$.aurinKcalDevice', ${DEVICE}, '$.exercise.metricsSummary.caloriesKcal', ${KCAL})
    WHEN json_type(excluded.payload_json, '$.exercise') = 'object'
    THEN json_set(${TYPED}, '$.aurinKcal', ${KCAL}, '$.aurinKcalDevice', ${DEVICE}, '$.exercise.metricsSummary', json_object('caloriesKcal', ${KCAL}))
    ELSE json_replace(json_set(${TYPED}, '$.aurinKcal', ${KCAL}, '$.aurinKcalDevice', ${DEVICE}, '$.calories', ${KCAL}), '$.calories_kcal', ${KCAL}) END
  ELSE ${TYPED} END`;
// Two records merged into one (workout-merge.js) stay merged too.
const MERGE = OLD('Merge');
export const KEEP_TYPE_SQL = `payload_json = CASE
  WHEN json_valid(health_datapoints.payload_json) AND json_valid(excluded.payload_json) AND json_type(health_datapoints.payload_json, '$.aurinMerge') = 'object'
  THEN json_set(${KEEP_KCAL}, '$.aurinMerge', json(${MERGE}))
  ELSE ${KEEP_KCAL} END`;

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// A type chosen for a gym session saved in the app (gym:<date>).
const OVERRIDES = 'CREATE TABLE IF NOT EXISTS activity_type_overrides (user_id INTEGER NOT NULL, activity_key TEXT NOT NULL, type TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, activity_key))';
const GYM_KEY = /^gym:\d{4}-\d{2}-\d{2}$/;

/** Types chosen for gym sessions, date → type. */
export async function gymTypes(db, userId, from, to) {
  try {
    const rows = (await db.prepare('SELECT activity_key, type FROM activity_type_overrides WHERE user_id = ? AND activity_key >= ? AND activity_key <= ?').bind(userId, 'gym:' + from, 'gym:' + to).all()).results || [];
    return Object.fromEntries(rows.filter(r => BY_TYPE.has(r.type)).map(r => [r.activity_key.slice(4), r.type]));
  } catch (error) {
    if (/no such table/i.test(error.message)) return {};
    throw error;
  }
}

// An activity made in the app goes again to where it was sent, with its new type.
async function sendAgain(env, key, type, options) {
  let row = null;
  try { row = await env.DB.prepare('SELECT payload_json FROM sync_sends WHERE user_id = ? AND activity_key = ? ORDER BY updated_at DESC LIMIT 1').bind(env.USER_ID, key).first(); }
  catch (error) { if (!/no such table/i.test(error.message)) throw error; }
  if (!row) return [];
  let p = {};
  try { p = JSON.parse(row.payload_json || '{}') || {}; } catch { return []; }
  const result = await sendActivity(env, { ...p, start: p.startUtc || '', type }, options).catch(() => ({ sends: [] }));
  return (result.sends || []).filter(s => s.status === 'sent' || s.status === 'ok').map(s => s.destination);
}

// POST /app/api/activity/type { id, type }: id is the row's external_id (the
// calendar's activity id), or gym:<date> for a gym session. Returns where the
// change went, and `key` when the app replaces its Apple Health copy.
export async function changeActivityType(env, { id, type } = {}, { fetchImpl = intervalsFetch(env), googleToken = null } = {}) {
  const entry = BY_TYPE.get(String(type || ''));
  if (!entry) throw fail(L('Neznámý typ aktivity.', 'Unknown activity type.'));
  const key = String(id || '').slice(0, 300);
  if (!key) throw fail(L('Aktivita nebyla nalezena.', 'The activity wasn\'t found.'), 404);

  if (GYM_KEY.test(key)) {
    const plan = await env.DB.prepare('SELECT 1 FROM gym_plans WHERE user_id = ? AND workout_date = ?').bind(env.USER_ID, key.slice(4)).first().catch(() => null);
    if (!plan) throw fail(L('Aktivita nebyla nalezena.', 'The activity wasn\'t found.'), 404);
    await env.DB.prepare(OVERRIDES).run();
    await env.DB.prepare('INSERT INTO activity_type_overrides (user_id, activity_key, type) VALUES (?, ?, ?) ON CONFLICT(user_id, activity_key) DO UPDATE SET type = excluded.type, updated_at = CURRENT_TIMESTAMP').bind(env.USER_ID, key, entry[0]).run();
    return { status: 'ok', type: entry[0], sent: await sendAgain(env, key, entry[0], { fetchImpl, googleToken }), kept: [], key };
  }

  const row = await env.DB.prepare(`SELECT id, source_family, data_type, external_id, payload_json FROM health_datapoints
    WHERE user_id = ? AND external_id = ? AND source_family IN ('intervals', 'local', 'wahoo', 'google-wearables', 'apple-health') AND data_type IN ('activity', 'exercise') AND ((source_family IN ('intervals', 'local', 'wahoo') AND data_type = 'activity')
      OR (source_family IN ('google-wearables', 'apple-health') AND data_type = 'exercise')) LIMIT 1`).bind(env.USER_ID, key).first();
  if (!row) throw fail(L('Aktivita nebyla nalezena.', 'The activity wasn\'t found.'), 404);
  let payload = {};
  try { payload = JSON.parse(row.payload_json || '{}') || {}; } catch { /* rewritten below */ }

  // Typed in (Zapsat trénink): the app's own record and its copies.
  if (row.source_family === 'local') {
    const local = String(row.external_id).replace(/^activity:/, '');
    payload.type = entry[0];
    await env.DB.batch([
      env.DB.prepare('UPDATE health_datapoints SET payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?').bind(JSON.stringify(payload), row.id, env.USER_ID),
      env.DB.prepare("UPDATE local_workouts SET event_json = json_set(event_json, '$.type', ?) WHERE user_id = ? AND id = ? AND json_valid(event_json)").bind(entry[0], env.USER_ID, local)
    ]);
    // Paired with the watch's record: the watch's apps have it, nothing was sent.
    const sent = payload.pairedWith ? [] : await sendAgain(env, 'manual:' + local, entry[0], { fetchImpl, googleToken });
    return { status: 'ok', type: entry[0], sent, kept: [], ...(payload.pairedWith ? {} : { key: 'manual:' + local }) };
  }

  if (row.source_family === 'intervals') {
    const remote = String(payload.id || String(row.external_id).replace(/^activity:/, ''));
    if (!env.INTERVALS_API_KEY || !/^[a-zA-Z0-9_-]{1,80}$/.test(remote)) throw fail(L('Intervals.icu není připojené.', 'Intervals.icu isn\'t connected.'));
    const response = await fetchImpl('https://intervals.icu/api/v1/activity/' + encodeURIComponent(remote), {
      method: 'PUT', headers: { Authorization: intervalsAuthorization(env.INTERVALS_API_KEY), Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: intervalsTypeOf(entry[0]) }), signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw fail(L('Intervals.icu změnu nepřijalo (HTTP ', 'Intervals.icu didn\'t accept the change (HTTP ') + response.status + ').', 502);
    payload.type = entry[0];
    // Intervals.icu has it as a Workout: the next sync keeps Aurin's type (KEEP_TYPE_SQL).
    renameMarks(payload);
    if (AURIN_ONLY.has(entry[0])) payload.aurinType = entry[0];
    else delete payload.aurinType;
    await env.DB.prepare('UPDATE health_datapoints SET payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?').bind(JSON.stringify(payload), row.id, env.USER_ID).run();
    return { status: 'ok', type: entry[0], sent: ['intervals'], kept: [] };
  }

  // A Wahoo ride: changed in Aurin only (Wahoo's own type stays), marked so
  // the next Wahoo sync keeps it (KEEP_TYPE_SQL).
  if (row.source_family === 'wahoo') {
    payload.type = entry[0];
    renameMarks(payload).aurinType = entry[0];
    await env.DB.prepare('UPDATE health_datapoints SET payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?').bind(JSON.stringify(payload), row.id, env.USER_ID).run();
    return { status: 'ok', type: entry[0], sent: [], kept: ['wahoo'] };
  }
  // A watch session from Google Health or Apple Health: kept in Aurin only.
  payload.exercise = payload.exercise && typeof payload.exercise === 'object' ? payload.exercise : {};
  payload.exercise.exerciseType = entry[0];
  payload.exercise.displayName = L(entry[1], entry[2]);
  renameMarks(payload).aurinType = entry[0];
  await env.DB.prepare('UPDATE health_datapoints SET payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?').bind(JSON.stringify(payload), row.id, env.USER_ID).run();
  return { status: 'ok', type: entry[0], sent: [], kept: [row.source_family === 'apple-health' ? 'apple' : 'google'] };
}
