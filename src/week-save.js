// Generate in the week plan saves the new week as one step (roadmap 64): first
// everything is prepared (reads only), then the old workouts go and the new ones
// come in one transaction. When anything fails, nothing changed. Intervals.icu
// and Wahoo hear of it afterwards; what does not get there waits in the outbox.
import { L } from './lang.js';
import { validDay } from './training-availability.js';
import { shiftDate } from './dashboard-shared.js';
import { getWorkout, capabilitiesWithLevel, ensureTrainingTables, plannedWorkoutEvent, scheduleLink } from './workout-library.js';
import { athleteThresholds } from './intervals-athlete.js';
import { EXTERNAL_PREFIX } from './sync-destinations.js';
import { GYM_KEY, freeId, insertion, removal, localWorkout, ensureLocalWorkouts, syncLocalWorkout } from './local-workouts.js';
import { eventIdOf, isStrengthEvent, deletePlannedEvent } from './planned-events.js';
import { followingTime } from './planned-links.js';
import { readGymPlan, storedPlanValues, saveStatement, cancelStatement, restoreGymPlan } from './gym-plan-store.js';
import { strengthPlanToIntervalsEvent } from './intervals-strength.js';
import { planStarted } from './coach-gym-adjustment.js';
import { markGymForMorning } from './gym-morning.js';

const MAX = 28;
const invalid = () => new Error(L('Neplatný plán týdne.', 'Invalid week plan.'));
const changed = () => new Error(L('Plán se mezitím změnil. Zkus to znovu.', 'The plan has changed meanwhile. Try again.'));
const dayOf = event => String(event.start_date_local || '').slice(0, 10);

// add: [{ sport, date, workoutId, environment, startTime, after }] and gyms
// [{ sport: 'gym', date, draftId, rows, startTime }]; after: the index in `add` of the ride
// or race leg it follows. remove: [{ eventId, date, gym }]; gym: the day's gym,
// also when the calendar showed it without its event.
// gymDraft(x): the prepared proposal (routes-gym.js confirmableGym); later: waitUntil;
// done(answer): the statement that keeps the answer for a repeated request (idempotency.js).
export async function saveWeek(env, { add = [], remove = [] } = {}, { today, gymDraft, later = null, done = null, sync = syncLocalWorkout, removeImported = deletePlannedEvent }) {
  if (![add, remove].every(list => Array.isArray(list) && list.length <= MAX && list.every(x => validDay(x?.date) && x.date >= today)) ||
    !add.every(x => ['ride', 'run', 'swim', 'gym'].includes(x.sport))) throw invalid();
  const db = env.DB, guards = [], writes = [], going = new Map(), imported = new Map();
  // Refuses the whole transaction (malformed JSON) unless the condition still holds.
  const guard = (condition, ...values) => guards.push(db.prepare("SELECT json(CASE WHEN " + condition + " THEN '1' ELSE 'changed' END) AS ok").bind(...values));
  await ensureTrainingTables(db); await ensureLocalWorkouts(db);

  // The old workouts, as they are now: one no longer there is gone already, one moved meanwhile stops the save.
  const gymsGoing = new Set(remove.filter(x => x.gym).map(x => x.date));
  const goes = async (id, gymDate = null) => {
    if (!id.startsWith('local-')) { imported.set(id, gymDate); return; }
    const row = await localWorkout(db, id);
    if (row?.status === 'scheduled') going.set(row.id, row);
  };
  for (const x of remove) if (x.eventId) {
    const id = eventIdOf(x.eventId);
    if (!id) throw invalid();
    const row = await db.prepare("SELECT start_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(db.userId, 'planned:' + id).first();
    if (!row) continue;
    if (String(row.start_time).slice(0, 10) !== x.date) throw changed();
    if (isStrengthEvent(JSON.parse(row.payload_json || '{}'))) gymsGoing.add(x.date); else await goes(id);
  }

  // A gym with sets in it already is the athlete's, not a plan to replace.
  const gyms = new Map(), oldGym = new Map();
  for (const date of new Set([...add.filter(x => x.sport === 'gym').map(x => x.date), ...gymsGoing])) {
    // Brings a plan from before the exercises were renamed up to date first.
    await readGymPlan(db, date);
    const now = await db.prepare('SELECT (SELECT values_json FROM gym_plans WHERE user_id=? AND workout_date=?) AS stored, EXISTS(SELECT 1 FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?) AS cancelled').bind(db.userId, date, db.userId, date).first();
    guard('(SELECT values_json FROM gym_plans WHERE user_id=? AND workout_date=?) IS ? AND EXISTS(SELECT 1 FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?)=?', db.userId, date, now.stored, db.userId, date, now.cancelled);
    const live = Boolean(now.stored) && !now.cancelled, started = live && planStarted(JSON.parse(now.stored));
    gyms.set(date, { live, started, goes: gymsGoing.has(date) });
    if (started) continue;
    const rows = (await db.prepare("SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(db.userId, date, shiftDate(date, 1)).all()).results || [];
    for (const r of rows) {
      let event; try { event = JSON.parse(r.payload_json); } catch { continue; }
      const id = isStrengthEvent(event) ? eventIdOf(r.external_id) : null;
      if (id) { oldGym.set(date, event); await goes(id, date); }
    }
  }

  // The new ones, each prepared as the app saves a single one.
  const made = [], keys = new Map(), levels = {}, forMorning = [];
  let thresholds;
  for (const [i, x] of add.entries()) {
    let event, workout = null, rendered = null;
    if (x.sport === 'gym') {
      const gym = gyms.get(x.date);
      if (gym.started) continue;
      if ((gym.live && !gym.goes) || keys.has(GYM_KEY + x.date)) throw new Error(L('Na tento den již existuje gym plán. Otevři jej a uprav ho.', 'A gym plan already exists for this day. Open it and edit it.'));
      const { row, draft, plan, confirmed, asBuilt } = await gymDraft(x);
      if (confirmed) throw changed();
      if (plan.date !== x.date) throw invalid();
      if (asBuilt) forMorning.push(x.date);
      event = strengthPlanToIntervalsEvent(plan, { durationMinutes: draft.minutes, startTime: /^\d{2}:\d{2}$/.test(x.startTime) ? x.startTime : draft.startTime || '00:00' });
      guard("EXISTS(SELECT 1 FROM coach_inbox WHERE user_id=? AND id=? AND status!='confirmed')", db.userId, row.id);
      writes.push(saveStatement(db, x.date, await storedPlanValues(db, plan)),
        db.prepare('DELETE FROM gym_plan_cancellations WHERE user_id=? AND workout_date=?').bind(db.userId, x.date),
        db.prepare("UPDATE coach_inbox SET status='confirmed',confirmed_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?").bind(db.userId, row.id));
    } else {
      workout = await getWorkout(db, String(x.workoutId || ''));
      if (!workout) throw new Error(L('Workout nebyl nalezen.', 'Workout not found.'));
      const level = ['run', 'swim'].includes(workout.sport) ? workout.sport : 'ride';
      if (!(level in levels)) levels[level] = await capabilitiesWithLevel(db, level).then(c => c.level, () => null);
      if (thresholds === undefined) thresholds = await athleteThresholds(env).catch(() => null);
      ({ event, rendered } = plannedWorkoutEvent(workout, { date: x.date, environment: x.environment, startTime: typeof x.startTime === 'string' ? x.startTime : null, thresholds, experience: levels[level] }));
    }
    const key = event.external_id;
    if (keys.has(key)) continue;
    const holder = await db.prepare('SELECT * FROM local_workouts WHERE user_id=? AND event_key=?').bind(db.userId, key).first();
    if (holder && dayOf(JSON.parse(holder.event_json)) === x.date) {
      // Done already.
      if (holder.status === 'completed') continue;
      // On the plan already: the new one, with its time and its pair, takes its place.
      if (holder.status === 'scheduled') going.set(holder.id, holder);
    }
    const id = await freeId(db, key);
    keys.set(key, id);
    made[i] = { id, key, holder, workout, rendered, event: { ...event, id, external_id: EXTERNAL_PREFIX + db.userId + ':' + id } };
  }
  // A brick or the next race leg starts when the one before ends (planned-links.js).
  for (const [i, x] of add.entries()) {
    const second = made[i], first = Number.isInteger(x.after) && x.after < i ? made[x.after] : null;
    if (!second?.workout || !first?.workout || first.event.next || add[x.after].date !== x.date) continue;
    first.event.next = second.id;
    second.event.after = first.id;
    second.event.start_date_local = x.date + 'T' + (followingTime(first.event) || '00:00') + ':00';
  }
  for (const row of going.values()) {
    guard("EXISTS(SELECT 1 FROM local_workouts WHERE user_id=? AND id=? AND status='scheduled' AND revision=?)", db.userId, row.id, row.revision);
    const event = JSON.parse(row.event_json);
    writes.push(...await removal(db, row, event));
    // The half of a pair that stays is on its own again.
    for (const [mine, theirs] of [['after', 'next'], ['next', 'after']]) if (event[mine] && !going.has(event[mine])) writes.push(
      db.prepare(`UPDATE local_workouts SET event_json=json_remove(event_json,'$.${theirs}'),updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=? AND json_extract(event_json,'$.${theirs}')=?`).bind(db.userId, event[mine], row.id),
      db.prepare(`UPDATE health_datapoints SET payload_json=json_remove(payload_json,'$.${theirs}'),updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND source_family='local' AND data_type='planned-workout' AND external_id=? AND json_extract(payload_json,'$.${theirs}')=?`).bind(db.userId, 'planned:' + event[mine], row.id));
  }
  for (const m of made) if (m) {
    writes.push(...await insertion(db, m));
    // An old link of the key (an event only Intervals.icu held) must not keep the new one out.
    if (m.workout) writes.push(db.prepare('DELETE FROM workout_schedule_links WHERE user_id=? AND intervals_external_id=?').bind(db.userId, m.key), scheduleLink(db, { workout: m.workout, date: dayOf(m.event), environment: m.rendered.environment, key: m.key, eventId: m.id }));
  }
  const newGym = date => keys.has(GYM_KEY + date);
  for (const [date, gym] of gyms) if (gym.goes && !gym.started && !newGym(date)) writes.push(cancelStatement(db, date, oldGym.get(date) || null));

  const saved = made.filter(Boolean).length;
  // The answer is kept with the week itself: a repeat after a lost answer gets it, not an error.
  if (done) writes.push(done({ status: 'ok', saved, left: 0 }));
  if (writes.length) await db.batch([...guards, ...writes]).catch(error => {
    // Something the week was prepared from changed, or the same request ran next to this one.
    if (/malformed JSON|UNIQUE constraint/i.test(String(error?.message))) throw changed();
    throw error;
  });

  // On its morning the coach may suggest changes to a gym day the rules built (gym-morning.js).
  for (const date of forMorning) await markGymForMorning(env, date).catch(error => console.error('Gym morning mark failed', error.message));

  // Workouts only Intervals.icu holds go there, once the new week is in: one that does not go is left over, nothing is lost.
  let left = 0;
  for (const [id, gymDate] of imported) try {
    await removeImported(env, { eventId: id });
    // Deleting a gym's event cancels the day's plan, the new one too.
    if (gymDate && newGym(gymDate)) await restoreGymPlan(db, gymDate);
  } catch (error) { left++; console.error('Old session not removed', error.message); }

  const send = (async () => {
    for (const id of [...going.keys(), ...made.filter(Boolean).map(m => m.id)]) await sync(env, id).catch(error => console.error('Week export failed', error.message));
  })();
  if (later) later(send); else await send;
  return { status: 'ok', saved, left };
}
