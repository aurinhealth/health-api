// Changes to done activities the coach proposes in the chat and the athlete
// confirms (coach-actions.js activity_delete, activity_merge, activity_time).
// They stay in Aurin: the watch, Apple or Google Health and Intervals.icu keep
// their records. Each change can be undone ("Vrátit") with the token it returns,
// and so can a change of the day's gym plan in Chat v1 (kind gym_plan) and a
// ride, run or swim the coach added, moved or took off the app's plan (kind planned).
//
// - Delete hides the activity the way activity-edits.js does (record_role
//   'duplicate', matched_activity_id 'deleted'), whatever its source, so it is
//   never deleted anywhere else from a chat.
// - Merge joins two parts of one session that the watch split ("Ranní běh mi
//   hodinky rozdělily na dva"): a new activity in Aurin (source 'local',
//   external_id merged:…) from the first start to the last end with the sums,
//   both parts hidden. The syncs never touch it, and hidden rows stay hidden.
// - Time moves an activity typed into Aurin (Zapsat trénink) to another start
//   the same day; a watch's record keeps the time the watch measured.
import { L } from './lang.js';
import { readGymPlan } from './gym-plan-store.js';
import { parseRenamed } from './strength-normalization.js';
import { localDateTime } from './user-time.js';
import { googleExerciseActivity } from './index.js';
import { DELETED, deleteActivity } from './activity-edits.js';

// The longest pause between two parts of one session.
export const MERGE_GAP_MINUTES = 90;
const fail = message => Object.assign(new Error(message), { status: 400 });
const notFound = () => Object.assign(new Error(L('Aktivita nebyla nalezena.', 'The activity wasn\'t found.')), { status: 404 });
const parse = json => { try { return JSON.parse(json || '{}') || {}; } catch { return {}; } };
const num = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
const sum = values => { const xs = values.map(num).filter(v => v != null); return xs.length ? xs.reduce((a, b) => a + b, 0) : null; };
const ms = wall => Date.parse(String(wall).slice(0, 19) + 'Z');
const wall = t => new Date(t).toISOString().slice(0, 19);
// "YYYY-MM-DDTHH:MM:SS" in the user's time (localDateTime gives minutes).
const local = v => { const s = localDateTime(v); return s.length === 16 ? s + ':00' : s.slice(0, 19); };

async function ensure(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS activity_undo (user_id INTEGER NOT NULL, token TEXT NOT NULL, change_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, token))').run();
}

async function rowOf(env, id) {
  const key = String(id || '').slice(0, 300);
  if (!key || /^gym:/.test(key)) return null;
  return env.DB.prepare(`SELECT id, source_family, data_type, external_id, sample_time, start_time, end_time, payload_json, record_role, matched_activity_id, match_confidence FROM health_datapoints
    WHERE user_id = ? AND external_id = ? AND source_family IN ('intervals', 'local', 'google-wearables', 'apple-health') AND data_type IN ('activity', 'exercise') AND ((source_family IN ('intervals', 'local') AND data_type = 'activity')
      OR (source_family IN ('google-wearables', 'apple-health') AND data_type = 'exercise'))
      AND COALESCE(matched_activity_id, '') != ? LIMIT 1`).bind(env.USER_ID, key, DELETED).first();
}

const isWatch = row => row.source_family === 'google-wearables' || row.source_family === 'apple-health';
// The sport family for "same sport": Run and VirtualRun, Ride and VirtualRide.
const family = type => /run/i.test(type) ? 'run' : /ride|bik|cycl/i.test(type) ? 'ride' : /walk|hike/i.test(type) ? 'walk' : String(type || '').toLowerCase();

// One activity in the user's wall-clock time with what a merge adds up.
export function activityFacts(row) {
  const payload = parse(row.payload_json);
  if (isWatch(row)) {
    const a = googleExerciseActivity(row), metrics = payload.exercise?.metricsSummary || {};
    const start = local(row.start_time), end = row.end_time ? local(row.end_time) : wall(ms(start) + (a.durationHours || 0) * 36e5);
    const distance = num(metrics.distanceMeters) ?? (num(metrics.distanceMillimeters) != null ? metrics.distanceMillimeters / 1000 : null);
    return { id: row.external_id, type: a.type, name: a.name, start, end, movingSec: Math.round((a.durationHours || 0) * 3600) || null, distanceM: distance, kcal: num(a.calories), avgHr: num(a.averageHeartRate), maxHr: null, tss: null, elevationM: null };
  }
  const start = payload.start_date_local ? String(payload.start_date_local).slice(0, 19) : local(row.start_time);
  const movingSec = num(payload.moving_time) ?? num(payload.elapsed_time);
  const end = row.end_time ? local(row.end_time) : wall(ms(start) + (num(payload.elapsed_time) ?? movingSec ?? 0) * 1000);
  return { id: row.external_id, type: payload.type || 'Workout', name: payload.name || payload.type || '', start, end, movingSec, distanceM: num(payload.distance), kcal: num(payload.calories_kcal ?? payload.calories ?? payload.icu_calories), avgHr: num(payload.average_heartrate), maxHr: num(payload.max_heartrate), tss: num(payload.icu_training_load), elevationM: num(payload.total_elevation_gain) };
}

// The joined session: from the first start to the last end, the sums, the
// heart rate weighted by time.
export function mergedPayload(parts) {
  const [a, b] = [...parts].sort((x, y) => ms(x.start) - ms(y.start));
  const weights = [a, b].map(p => (p.avgHr != null ? p.movingSec || 0 : 0));
  const hrTime = weights[0] + weights[1];
  const avgHr = hrTime > 0 ? Math.round((a.avgHr || 0) * weights[0] / hrTime + (b.avgHr || 0) * weights[1] / hrTime) : null;
  const end = ms(b.end) > ms(a.end) ? b.end : a.end;
  const payload = {
    name: a.name || b.name, type: a.type, category: 'WORKOUT', start_date_local: a.start,
    moving_time: sum([a.movingSec, b.movingSec]), elapsed_time: Math.round((ms(end) - ms(a.start)) / 1000),
    distance: sum([a.distanceM, b.distanceM]), calories: sum([a.kcal, b.kcal]),
    average_heartrate: avgHr, max_heartrate: Math.max(a.maxHr || 0, b.maxHr || 0) || null,
    icu_training_load: sum([a.tss, b.tss]), total_elevation_gain: sum([a.elevationM, b.elevationM])
  };
  for (const key of Object.keys(payload)) if (payload[key] == null) delete payload[key];
  return { payload, start: a.start, end };
}

const hide = (env, row) => env.DB.prepare("UPDATE health_datapoints SET record_role = 'duplicate', matched_activity_id = ?, match_confidence = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?").bind(DELETED, row.id, env.USER_ID);
const before = row => ({ id: row.id, record_role: row.record_role ?? null, matched_activity_id: row.matched_activity_id ?? null, match_confidence: row.match_confidence ?? null });

export async function rememberChange(env, change) {
  await ensure(env.DB);
  const token = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO activity_undo (user_id, token, change_json) VALUES (?, ?, ?)').bind(env.USER_ID, token, JSON.stringify(change)).run();
  return token;
}

// "Smaž tu jízdu z úterý": hidden in Aurin only.
// meta: the coach card's chatId, messageId, draftId and proposal, so the chat's "vrať to" finds it.
export async function hideActivity(env, id, meta = {}) {
  const row = await rowOf(env, id);
  if (!row) throw notFound();
  const undo = await rememberChange(env, { kind: 'hide', rows: [before(row)], ...meta });
  await hide(env, row).run();
  return { status: 'ok', id: row.external_id, undo };
}

// "Ten prášek jsem zapsala omylem": the day's pill logged or taken back
// (cycle-store.js), with a token that puts the record back as it was.
export async function setPillByCoach(env, date, taken, meta = {}) {
  const { listCycleDays, saveCycleDay, getCycleSettings } = await import('./cycle-store.js');
  const { localNow } = await import('./user-time.js');
  // As the card was proposed: the pill shared with the coach, the day still unlogged (log) or logged (clear).
  const settings = await getCycleSettings(env.DB);
  if (!settings.enabled || !settings.shareWithCoach || settings.contraception !== 'pill') throw fail(L('Prášek už se v Cyklu nesleduje.', 'The pill is no longer tracked in Cycle.'));
  const before = (await listCycleDays(env.DB, date, date))[0]?.pill ?? null;
  if (taken === (before != null)) throw fail(L('Záznam prášku se mezitím změnil. Požádej o nový návrh.', 'The pill record has changed in the meantime. Ask for a new proposal.'));
  // Today's pill at the time now, as Vzato logs it; an earlier day without a time.
  const now = localNow();
  const day = await saveCycleDay(env.DB, { date, pill: !taken ? null : now.slice(0, 10) === date ? now.slice(11, 16) : true });
  const undo = await rememberChange(env, { kind: 'pill', date, before, after: day.pill ?? null, ...meta });
  return { status: 'ok', date, pill: day.pill ?? null, undo };
}

// Two parts of one session become one activity in Aurin.
export async function mergeActivities(env, ids, meta = {}) {
  const [first, second] = await Promise.all((ids || []).slice(0, 2).map(id => rowOf(env, id)));
  if (!first || !second || first.id === second.id) throw notFound();
  const parts = [activityFacts(first), activityFacts(second)];
  if (family(parts[0].type) !== family(parts[1].type)) throw fail(L('Sloučit jde jen dvě části stejného sportu.', 'Only two parts of the same sport can be merged.'));
  if (parts[0].start.slice(0, 10) !== parts[1].start.slice(0, 10)) throw fail(L('Sloučit jde jen aktivity ze stejného dne.', 'Only activities from the same day can be merged.'));
  const [a, b] = [...parts].sort((x, y) => ms(x.start) - ms(y.start));
  const gap = (ms(b.start) - ms(a.end)) / 60000;
  if (gap > MERGE_GAP_MINUTES) throw fail(L(`Mezi částmi je víc než ${MERGE_GAP_MINUTES} minut, to už jsou dva tréninky.`, `There are more than ${MERGE_GAP_MINUTES} minutes between the parts; those are two sessions.`));
  const { payload, start, end } = mergedPayload(parts);
  const key = 'merged:' + [a.id, b.id].join('+').slice(0, 280);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, sample_time, start_time, end_time, payload_json, record_role)
      VALUES (?, 'local', 'activity', ?, ?, ?, ?, ?, 'primary')
      ON CONFLICT (user_id, source_family, data_type, external_id) DO UPDATE SET sample_time = excluded.sample_time, start_time = excluded.start_time, end_time = excluded.end_time,
        payload_json = excluded.payload_json, record_role = 'primary', matched_activity_id = NULL, match_confidence = NULL, updated_at = CURRENT_TIMESTAMP`).bind(env.USER_ID, key, start, start, end, JSON.stringify(payload)),
    hide(env, first), hide(env, second)
  ]);
  const undo = await rememberChange(env, { kind: 'merge', created: key, rows: [before(first), before(second)], ...meta });
  return { status: 'ok', id: key, undo, merged: { start, end, distanceM: payload.distance ?? null, movingSec: payload.moving_time ?? null } };
}

// The new start "HH:MM" of an activity typed into Aurin, the same length.
export async function setActivityTime(env, id, time, meta = {}) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time || ''))) throw fail(L('Zadej čas ve tvaru 18:00.', 'Enter the time as 18:00.'));
  const row = await rowOf(env, id);
  if (!row) throw notFound();
  const payload = parse(row.payload_json);
  if (row.source_family !== 'local' || payload.pairedWith) throw fail(L('Čas změřily hodinky, ten se nemění.', 'The watch measured the time; it doesn\'t change.'));
  const facts = activityFacts(row), start = facts.start.slice(0, 11) + time + ':00';
  const length = ms(facts.end) - ms(facts.start), end = row.end_time ? wall(ms(start) + length) : null;
  const undo = await rememberChange(env, { kind: 'time', id: row.id, sample_time: row.sample_time, start_time: row.start_time, end_time: row.end_time, start_date_local: payload.start_date_local ?? null, ...meta });
  await env.DB.prepare('UPDATE health_datapoints SET sample_time = ?, start_time = ?, end_time = ?, payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?')
    .bind(start, start, end, JSON.stringify({ ...payload, start_date_local: start }), row.id, env.USER_ID).run();
  return { status: 'ok', id: row.external_id, undo, from: facts.start.slice(11, 16), to: time };
}

// A gym the coach's card put on a day that had none: gone with its calendar
// event, only while it is as the card left it (no set logged, nothing edited).
async function undoAddedGym(env, change, token) {
  const { deletePlannedEvent } = await import('./planned-events.js');
  const { restoreGymPlan } = await import('./gym-plan-store.js');
  const { planStarted } = await import('./coach-gym-adjustment.js');
  // A set logged while the card was still being saved is already in the plan as kept.
  if (planStarted(change.after)) throw fail(L('Trénink už má zapsané série, vrátit ho už nejde.', 'The workout already has logged sets, it can no longer be undone.'));
  const after = JSON.stringify(change.after);
  // Taken in one conditional write, so a set logged at the same moment is never lost.
  const taken = await env.DB.prepare('DELETE FROM gym_plans WHERE user_id = ? AND workout_date = ? AND values_json = ?').bind(env.USER_ID, change.date, after).run();
  if (taken.meta?.changes !== 1) throw fail(L('Plán se od té změny upravil, vrátit ho už nejde.', 'The plan has changed since, it can no longer be undone.'));
  try {
    const made = await env.DB.prepare("SELECT id FROM local_workouts WHERE user_id = ? AND event_key = ? AND status = 'scheduled'").bind(env.USER_ID, 'health-strength-' + change.date).first();
    // An event the day had before the card (a gym without its exercises) comes back as it was.
    if (change.event) {
      const { storeLocalEvent, syncLocalWorkout } = await import('./local-workouts.js');
      const local = await storeLocalEvent(env.DB, change.event, { key: 'health-strength-' + change.date });
      await syncLocalWorkout(env, local.id).catch(() => null);
    } else if (made) await deletePlannedEvent(env, { eventId: 'planned:' + made.id });
  } catch (error) {
    // The plan stays with its event and the token, so Vrátit can be tried again.
    await env.DB.prepare('INSERT OR IGNORE INTO gym_plans(user_id,workout_date,values_json) VALUES(?,?,?)').bind(env.USER_ID, change.date, after).run().catch(() => null);
    console.error('Gym event not removed', error?.message);
    throw fail(L('Změnu se teď nepodařilo vrátit, zkus to znovu.', 'The change couldn\'t be undone right now, try again.'));
  } finally {
    // Deleting the event marks the day's gym as cancelled; the day had none, so it is free again.
    await restoreGymPlan(env.DB, change.date).catch(error => console.error('Gym day not freed', error?.message));
  }
  await env.DB.prepare('DELETE FROM activity_undo WHERE user_id = ? AND token = ?').bind(env.USER_ID, token).run();
  return { status: 'ok', kind: 'gym_plan', date: change.date, values: null, proposal: change.proposal || null, draftId: change.draftId || null };
}

// "Vrátit": the change behind the token goes back, once.
export async function undoActivityChange(env, token) {
  await ensure(env.DB);
  const stored = await env.DB.prepare('SELECT change_json FROM activity_undo WHERE user_id = ? AND token = ?').bind(env.USER_ID, String(token || '')).first();
  if (!stored) throw fail(L('Tuhle změnu už vrátit nejde.', 'This change can no longer be undone.'));
  const change = parse(stored.change_json), batch = [];
  // A change of the day's gym plan from the coach (Chat v1): the plan as it
  // was, only while it is still as the change left it.
  if (change.kind === 'gym_plan') {
    // Stored before the exercises were renamed: both plans, and the day's own row, under today's names.
    Object.assign(change, parseRenamed(stored.change_json));
    await readGymPlan(env.DB, change.date, { includeCancelled: true });
    // As the confirm: not on a cancelled day, not while the status holds training.
    const { assertTrainingAllowed, getAthleteState } = await import('./athlete-state.js');
    assertTrainingAllowed(await getAthleteState(env.DB));
    const cancelled = await env.DB.prepare('SELECT 1 AS c FROM gym_plan_cancellations WHERE user_id = ? AND workout_date = ?').bind(env.USER_ID, change.date).first().catch(() => null);
    if (cancelled) throw fail(L('Trénink na ten den je zrušený, změnu už vrátit nejde.', 'The workout for that day is cancelled, the change can no longer be undone.'));
    // The gym the coach put on an empty day (added): off the day again, with its event.
    if (change.added) return undoAddedGym(env, change, String(token));
    const back = await env.DB.prepare('UPDATE gym_plans SET values_json = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND workout_date = ? AND values_json = ?').bind(JSON.stringify(change.before), env.USER_ID, change.date, JSON.stringify(change.after)).run();
    if (back.meta?.changes !== 1) throw fail(L('Plán se od té změny upravil, vrátit ho už nejde.', 'The plan has changed since, it can no longer be undone.'));
    // A plan of another focus put back: its calendar event as it was too (name,
    // length). If that can't be saved, the plan goes forward again and the
    // token stays, so Vrátit can be tried again. The export retries itself.
    if (change.event) {
      const { storeLocalEvent, syncLocalWorkout } = await import('./local-workouts.js');
      const local = await storeLocalEvent(env.DB, change.event, { key: 'health-strength-' + change.date }).catch(async error => {
        await env.DB.prepare('UPDATE gym_plans SET values_json = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND workout_date = ? AND values_json = ?').bind(JSON.stringify(change.after), env.USER_ID, change.date, JSON.stringify(change.before)).run().catch(() => null);
        console.error('Gym event not put back', error?.message);
        throw fail(L('Změnu se teď nepodařilo vrátit, zkus to znovu.', 'The change couldn\'t be undone right now, try again.'));
      });
      await syncLocalWorkout(env, local.id).catch(() => null);
    }
    // A day that had no calendar event before the change: the one the change made goes.
    if (change.noEvent) {
      // A failed read is no "nothing to remove": the plan goes forward again and Vrátit can be tried again.
      const { deletePlannedEvent } = await import('./planned-events.js');
      try {
        const made = await env.DB.prepare('SELECT id FROM local_workouts WHERE user_id = ? AND event_key = ?').bind(env.USER_ID, 'health-strength-' + change.date).first();
        if (made) await deletePlannedEvent(env, { eventId: 'planned:' + made.id });
      } catch (error) {
        await env.DB.prepare('UPDATE gym_plans SET values_json = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND workout_date = ? AND values_json = ?').bind(JSON.stringify(change.after), env.USER_ID, change.date, JSON.stringify(change.before)).run().catch(() => null);
        console.error('Gym event not removed', error?.message);
        throw fail(L('Změnu se teď nepodařilo vrátit, zkus to znovu.', 'The change couldn\'t be undone right now, try again.'));
      }
    }
    await env.DB.prepare('DELETE FROM activity_undo WHERE user_id = ? AND token = ?').bind(env.USER_ID, String(token)).run();
    return { status: 'ok', kind: 'gym_plan', date: change.date, values: change.before, proposal: change.proposal || null, draftId: change.draftId || null };
  }
  // The pill record as it was, only while it is still as the change left it.
  if (change.kind === 'pill') {
    const { listCycleDays, saveCycleDay } = await import('./cycle-store.js');
    if (change.undone) throw fail(L('Tuhle změnu už vrátit nejde.', 'This change can no longer be undone.'));
    if (((await listCycleDays(env.DB, change.date, change.date))[0]?.pill ?? null) !== change.after) throw fail(L('Záznam se od té změny upravil, vrátit ho už nejde.', 'The record has changed since, it can no longer be undone.'));
    // Kept as undone, not deleted, like the others below: a double tap acts once and the
    // chat's "vrať to" never goes one change further back (audit K15).
    const claim = await env.DB.prepare('UPDATE activity_undo SET change_json = ? WHERE user_id = ? AND token = ? AND change_json = ?').bind(JSON.stringify({ ...change, undone: true }), env.USER_ID, String(token), stored.change_json).run();
    if (claim.meta?.changes !== 1) throw fail(L('Tuhle změnu už vrátit nejde.', 'This change can no longer be undone.'));
    await saveCycleDay(env.DB, { date: change.date, pill: change.before === 'taken' ? true : change.before })
      .catch(async error => { await env.DB.prepare('UPDATE activity_undo SET change_json = ? WHERE user_id = ? AND token = ?').bind(stored.change_json, env.USER_ID, String(token)).run().catch(() => null); throw error; });
    return { status: 'ok', kind: 'pill', date: change.date };
  }
  // A planned workout of the app (local-workouts.js) back where it was, only
  // while it is still as the change left it and its day has not passed.
  if (change.kind === 'planned') {
    const { localWorkout, restoreLocalWorkout } = await import('./local-workouts.js');
    const { deletePlannedEvent, movePlannedEvent } = await import('./planned-events.js');
    const { localToday } = await import('./user-time.js');
    const row = await localWorkout(env.DB, change.id), start = String(parse(row?.event_json).start_date_local || '');
    const changed = () => fail(L('Trénink se od té změny upravil, vrátit ho už nejde.', 'The workout has changed since, it can no longer be undone.'));
    if (change.undone) throw fail(L('Tuhle změnu už vrátit nejde.', 'This change can no longer be undone.'));
    if (String(change.op === 'move' ? change.from : change.start).slice(0, 10) < localToday()) throw fail(L('Ten den už je pryč, změnu už vrátit nejde.', 'That day has passed, the change can no longer be undone.'));
    if (change.op !== 'add') { const { assertTrainingAllowed, getAthleteState } = await import('./athlete-state.js'); assertTrainingAllowed(await getAthleteState(env.DB)); }
    if (change.op === 'add' ? row?.status !== 'scheduled' || start !== change.start : change.op === 'delete' ? row?.status !== 'deleted' || start !== change.start : change.op !== 'move' || row?.status !== 'scheduled' || start !== change.to) throw changed();
    // Claimed first, so a double tap acts once; kept as undone, so the chat's
    // "vrať to" never goes one change further back (coach-chat-confirm.js).
    const claim = await env.DB.prepare('UPDATE activity_undo SET change_json = ? WHERE user_id = ? AND token = ? AND change_json = ?').bind(JSON.stringify({ ...change, undone: true }), env.USER_ID, String(token), stored.change_json).run();
    if (claim.meta?.changes !== 1) throw fail(L('Tuhle změnu už vrátit nejde.', 'This change can no longer be undone.'));
    try {
      if (change.op === 'add') await deletePlannedEvent(env, { eventId: change.id });
      else if (change.op === 'delete') await restoreLocalWorkout(env, change.id, change.link || null);
      else await movePlannedEvent(env, { eventId: change.id, date: change.from.slice(0, 10), time: change.from.slice(11, 16) || null });
    } catch (error) {
      await env.DB.prepare('UPDATE activity_undo SET change_json = ? WHERE user_id = ? AND token = ?').bind(stored.change_json, env.USER_ID, String(token)).run().catch(() => null);
      throw error;
    }
    return { status: 'ok', kind: 'planned', op: change.op, proposal: change.proposal || null, draftId: change.draftId || null };
  }
  // A done activity (hidden, merged, re-timed, its calories) or food: claimed first like
  // the planned one, so a double tap acts once and the chat's "vrať to" never
  // goes one change further back; the claim is undone when the change fails.
  if (change.undone) throw fail(L('Tuhle změnu už vrátit nejde.', 'This change can no longer be undone.'));
  const claim = await env.DB.prepare('UPDATE activity_undo SET change_json = ? WHERE user_id = ? AND token = ? AND change_json = ?').bind(JSON.stringify({ ...change, undone: true }), env.USER_ID, String(token), stored.change_json).run();
  if (claim.meta?.changes !== 1) throw fail(L('Tuhle změnu už vrátit nejde.', 'This change can no longer be undone.'));
  const release = () => env.DB.prepare('UPDATE activity_undo SET change_json = ? WHERE user_id = ? AND token = ?').bind(stored.change_json, env.USER_ID, String(token)).run().catch(() => null);
  // A food or drink card of the coach (coach-food-cards.js); foodId goes to the Google export.
  if (change.kind === 'food' || change.kind === 'fluid') {
    const { undoFoodChange } = await import('./coach-food-cards.js');
    const done = await undoFoodChange(env, change, fail).catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: change.kind, proposal: change.proposal || null, ...done };
  }
  // A workout the coach logged (coach-manual-workout.js): gone from Aurin and
  // Intervals.icu; the app takes its Apple Health copy away by activityKey.
  if (change.kind === 'manual') {
    const done = await deleteActivity(env, { id: change.id }).catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: 'manual', proposal: change.proposal || null, activityKey: change.activityKey || null, removed: done.removed };
  }
  // The morning answer or a workout's effort from the coach (coach-day-cards.js).
  if (change.kind === 'feeling' || change.kind === 'effort') {
    const { undoDayCard } = await import('./coach-day-cards.js');
    const done = await undoDayCard(env, change, fail).catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: change.kind, proposal: change.proposal || null, ...done };
  }
  // A sport off a day of the week plan, or back on in Settings → Sports (coach-week-sports.js).
  if (change.kind === 'week_sport' || change.kind === 'sport_choice') {
    const { undoWeekSportsCard } = await import('./coach-week-sports.js');
    const done = await undoWeekSportsCard(env, change, fail).catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: change.kind, proposal: change.proposal || null, ...done };
  }
  // The day's weight or a Deník answer from the coach (coach-body-cards.js).
  if (change.kind === 'weight' || change.kind === 'journal') {
    const { undoWeight, undoJournal } = await import('./coach-body-cards.js');
    const done = await (change.kind === 'weight' ? weightUndo(env, change, fail, undoWeight) : undoJournal(env, change, fail)).catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: change.kind, proposal: change.proposal || null, ...done };
  }
  // The plan, the race date, equipment, a notification or a workout's place from the coach (coach-setup-cards.js).
  if (['plan_stop', 'race_move', 'equipment_add', 'notify_off', 'environment'].includes(change.kind)) {
    const m = await import('./coach-setup-cards.js');
    const run = { plan_stop: () => m.undoPlanStop(env, change, fail), race_move: () => m.undoRaceMove(env, change, fail), equipment_add: () => m.undoEquipmentAdd(env, change, fail), notify_off: async () => ({ notifyKind: change.notifyKind, draftId: change.draftId ?? null }), environment: () => m.undoEnvironment(env, change) }[change.kind];
    const done = await run().catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: change.kind, proposal: change.proposal || null, ...done };
  }
  // The cycle, a threshold, a send to Wahoo or an app setting from the coach (coach-settings-cards.js).
  if (['cycle_start', 'threshold', 'wahoo_send', 'app_setting'].includes(change.kind)) {
    const m = await import('./coach-settings-cards.js');
    const run = { cycle_start: () => m.undoCycleStart(env, change), threshold: () => m.undoThreshold(env, change, fail), wahoo_send: () => m.undoWahooSend(env, change, fail), app_setting: async () => ({ setting: change.setting, notifyKind: change.notifyKind, draftId: change.draftId ?? null }) }[change.kind];
    const done = await run().catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: change.kind, proposal: change.proposal || null, ...done };
  }
  // Tonight's wake time or a done activity's type from the coach (coach-sleep-type-cards.js).
  if (change.kind === 'sleep_wake' || change.kind === 'activity_type') {
    const { undoSleepWake, undoActivityType } = await import('./coach-sleep-type-cards.js');
    const done = await (change.kind === 'sleep_wake' ? undoSleepWake(env, change, fail) : undoActivityType(env, change)).catch(async error => { await release(); throw error; });
    return { status: 'ok', kind: change.kind, proposal: change.proposal || null, ...done };
  }
  if (change.kind === 'kcal') {
    // Only while the activity is still as the change left it (a sync may have rewritten it).
    const back = await env.DB.prepare('UPDATE health_datapoints SET payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ? AND payload_json = ?').bind(change.before, change.id, env.USER_ID, change.after).run().catch(async error => { await release(); throw error; });
    if (back.meta?.changes !== 1) { await release(); throw fail(L('Aktivita se od té změny upravila, vrátit ji už nejde.', 'The activity has changed since, it can no longer be undone.')); }
    return { status: 'ok', kind: 'kcal', proposal: change.proposal || null };
  }
  for (const r of change.rows || []) batch.push(env.DB.prepare('UPDATE health_datapoints SET record_role = ?, matched_activity_id = ?, match_confidence = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?').bind(r.record_role, r.matched_activity_id, r.match_confidence, r.id, env.USER_ID));
  if (change.kind === 'merge') batch.push(env.DB.prepare("DELETE FROM health_datapoints WHERE user_id = ? AND source_family = 'local' AND data_type = 'activity' AND external_id = ?").bind(env.USER_ID, change.created));
  if (change.kind === 'time') {
    const row = await env.DB.prepare('SELECT payload_json FROM health_datapoints WHERE id = ? AND user_id = ?').bind(change.id, env.USER_ID).first();
    if (row) batch.push(env.DB.prepare('UPDATE health_datapoints SET sample_time = ?, start_time = ?, end_time = ?, payload_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?')
      .bind(change.sample_time, change.start_time, change.end_time, JSON.stringify({ ...parse(row.payload_json), start_date_local: change.start_date_local }), change.id, env.USER_ID));
  }
  if (batch.length) await env.DB.batch(batch).catch(async error => { await release(); throw error; });
  return { status: 'ok', kind: change.kind, proposal: change.proposal || null };
}

// Tělo → Váha's own write (index.js appWeight) for the weight card's Vrátit.
async function weightUndo(env, change, fail, undoWeight) {
  const { default: api, googleToken } = await import('./index.js');
  const post = async body => (await api.fetch(new Request('https://internal/app/api/weight', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil() {} })).json();
  return undoWeight(env, change, fail, { post, token: e => googleToken(e) });
}
