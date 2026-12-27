// Next-week draft storage, 7-day board formatting, and deterministic rules
// adjustments for Steps 3–5 of the Sunday Coach chat flow. Nothing is written
// to Intervals.icu or Wahoo until explicit confirmation (/confirm), and all
// responses stay free of the weekly coach message allowance.
import { planWorkoutId } from './training-plans.js';
import { L } from './lang.js';
import { shiftDate } from './dashboard-shared.js';
import { ensureAssistantChats, ownedChat } from './assistant-chats.js';
import { readGymPlan, saveGymPlan, cancelGymPlan, restoreGymPlan } from './gym-plan-store.js';
import { planStarted } from './coach-gym-adjustment.js';
import { deletePlannedEvent, isStrengthEvent } from './planned-events.js';
import { GYM_KEY, gymEventOn, localWorkout, editLocalWorkout, restoreLocalWorkout, ensureLocalWorkouts } from './local-workouts.js';
import { ensureTrainingTables } from './workout-library.js';
import { writeStrengthPlanToIntervals } from './intervals-strength.js';
import { gymPlanMinutes, gymRunning, gymDoneMinutes } from './plan-context.js';
import { undoRecalcBackups } from './week-recalc-undo.js';

const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;

const DAY_SHORT = () => L(['Po', 'Út', 'St', 'Čt', 'Pá', 'So', 'Ne'], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
const DAY_NOM = () => L(['pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota', 'neděle'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
const DAY_FROM = () => L(
  ['z pondělí', 'z úterý', 'ze středy', 'ze čtvrtka', 'z pátku', 'ze soboty', 'z neděle'],
  ['from Monday', 'from Tuesday', 'from Wednesday', 'from Thursday', 'from Friday', 'from Saturday', 'from Sunday']
);

const monIdx = date => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
const round5 = (m, min = 20) => Math.max(min, Math.round(Number(m || 0) / 5) * 5);

export async function ensureWeekDrafts(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS coach_week_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    chat_id INTEGER NOT NULL,
    week_start TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    plan_meta_json TEXT,
    items_json TEXT NOT NULL,
    previous_items_json TEXT,
    backups_json TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_coach_week_drafts_user_chat ON coach_week_drafts(user_id, chat_id, id DESC)').run();
}

const parseJson = (text, fallback = null) => {
  if (!text) return fallback;
  try { return JSON.parse(text); } catch { return fallback; }
};

// The days the athlete cannot train are kept in the plan's JSON (no new column) and
// come out as `blocked`: [{ day: 0–6, sport: null = the whole day }]. `made` is what the
// proposal stood on (day, strain, planned workouts), checked again before saving.
function hydrateDraft(row) {
  if (!row) return null;
  const { blocked = [], made = null, ...meta } = parseJson(row.plan_meta_json, null) || {};
  return {
    id: Number(row.id),
    chatId: Number(row.chat_id),
    weekStart: row.week_start,
    status: row.status || 'draft',
    planMeta: Object.keys(meta).length ? meta : null,
    blocked,
    made,
    items: parseJson(row.items_json, []),
    previousItems: parseJson(row.previous_items_json, null),
    backups: parseJson(row.backups_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export async function saveWeekDraft(db, { id = null, chatId, weekStart, status = 'draft', planMeta = null, blocked = [], made = null, items = [], previousItems = null, backups = null }) {
  await ensureWeekDrafts(db);
  const metaJson = planMeta || blocked.length || made ? JSON.stringify({ ...planMeta, ...(blocked.length ? { blocked } : {}), ...(made ? { made } : {}) }) : null;
  const itemsJson = JSON.stringify(Array.isArray(items) ? items : []);
  const prevJson = previousItems ? JSON.stringify(previousItems) : null;
  const backupsJson = backups ? JSON.stringify(backups) : null;
  if (id) {
    await db.prepare(`UPDATE coach_week_drafts
      SET chat_id=COALESCE(NULLIF(?,0),chat_id), status=?, plan_meta_json=?, items_json=?, previous_items_json=?, backups_json=?, updated_at=CURRENT_TIMESTAMP
      WHERE user_id=? AND id=?`)
      .bind(Number(chatId) || 0, status, metaJson, itemsJson, prevJson, backupsJson, db.userId, Number(id)).run();
    return readWeekDraft(db, id);
  }
  const row = await db.prepare(`INSERT INTO coach_week_drafts(user_id,chat_id,week_start,status,plan_meta_json,items_json,previous_items_json,backups_json)
    VALUES(?,?,?,?,?,?,?,?) RETURNING id`)
    .bind(db.userId, Number(chatId), weekStart, status, metaJson, itemsJson, prevJson, backupsJson).first();
  return readWeekDraft(db, row?.id);
}

export async function readWeekDraft(db, draftId) {
  if (!Number.isInteger(Number(draftId)) || Number(draftId) <= 0) return null;
  await ensureWeekDrafts(db);
  const row = await db.prepare('SELECT * FROM coach_week_drafts WHERE user_id=? AND id=?').bind(db.userId, Number(draftId)).first();
  return hydrateDraft(row);
}

// The week's latest proposal of any chat; chatId 0 = made for Today, in no chat yet.
export async function weekDraftOf(db, weekStart) {
  await ensureWeekDrafts(db);
  return hydrateDraft(await db.prepare('SELECT * FROM coach_week_drafts WHERE user_id=? AND week_start=? ORDER BY id DESC LIMIT 1').bind(db.userId, weekStart).first());
}

// Puts the proposal made for Today into its chat, once, with the coach's words.
export async function attachWeekDraft(db, draft, chatId, reply) {
  if (!draft || draft.chatId) return false;
  const r = await db.prepare('UPDATE coach_week_drafts SET chat_id=? WHERE user_id=? AND id=? AND chat_id=0').bind(Number(chatId), db.userId, draft.id).run();
  if (Number(r?.meta?.changes) !== 1) return false;
  await appendSundayTurn(db, chatId, null, reply);
  return true;
}

// "Save to Training" once: two taps at the same moment cannot both write the week (code review #1585).
export async function claimWeekDraft(db, draftId) {
  await ensureWeekDrafts(db);
  const r = await db.prepare("UPDATE coach_week_drafts SET status='confirming', updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=? AND status='draft'").bind(db.userId, Number(draftId)).run();
  return Number(r?.meta?.changes) === 1;
}

// A gym with a set logged, open in the app right now or finished there is the athlete's, not a plan to replace.
const gymStarted = values => planStarted(values) || gymRunning(values) || gymDoneMinutes(values) != null;
const eventDay = event => String(event?.start_date_local || '').slice(0, 10);

// The days of the draft's week that a save may change: today and later. `started`
// are the days whose gym is under way or done, also one cancelled with its sets kept.
export async function openWeekDays(db, draft, today) {
  const dates = Array.from({ length: 7 }, (_, i) => shiftDate(draft.weekStart, i)).filter(date => date >= today);
  if (!dates.length) throw new Error(L('Tenhle týden už skončil.', 'That week is already over.'));
  const started = new Set();
  for (const date of dates) {
    const gym = await readGymPlan(db, date, { includeCancelled: true });
    if (gym.stored && gymStarted(gym.values)) started.add(date);
  }
  return { dates, started };
}

// Takes the app's own planned workouts off the open days. What goes is in `backups` first, for Undo.
export async function clearDraftWeek(env, { dates, started }, backups) {
  const db = env.DB;
  await ensureTrainingTables(db); await ensureLocalWorkouts(db);
  for (const date of dates) {
    const gym = await readGymPlan(db, date, { includeCancelled: true });
    if (gym.stored && gymStarted(gym.values)) started.add(date);
    else if (gym.stored && !gym.cancelled) {
      const event = await gymEventOn(db, date);
      backups.push({ date, oldGymValues: gym.values, oldGymEventId: event?.id || null, oldGymTime: event ? JSON.parse(event.event_json).start_date_local?.slice(11, 16) || null : null });
      await cancelGymPlan(db, date);
    }
    const planned = (await db.prepare("SELECT external_id FROM health_datapoints WHERE user_id=? AND source_family='local' AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(db.userId, date, shiftDate(date, 1)).all()).results || [];
    for (const { external_id: eventId } of planned) {
      if (!String(eventId || '').startsWith('planned:local-')) continue;
      const localId = eventId.replace(/^planned:/, ''), row = await localWorkout(db, localId);
      if (row?.status !== 'scheduled' || (started.has(date) && isStrengthEvent(JSON.parse(row.event_json)))) continue;
      const link = await scheduleLinkOf(db, localId);
      // Done from the watch: only its link says so.
      if (link?.status === 'completed') continue;
      backups.push({ date, oldLocalEventId: localId, link, start: JSON.parse(row.event_json).start_date_local });
      // Deleted in the app first and synced after: a failed sync is retried there.
      await deletePlannedEvent(env, { eventId }).catch(error => console.error('Week proposal delete failed', date, error?.message || error));
    }
  }
}

const scheduleLinkOf = (db, localId) => db.prepare('SELECT sport,workout_id,family,scheduled_date,environment,intervals_external_id,status FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=? ORDER BY id DESC LIMIT 1').bind(db.userId, localId).first();

// Undo after saving: the saved workouts go first, then the old ones come back.
// What is done or under way stays, and so do the days gone by. Returns the
// backups that could not be put back, for the next tap.
export async function undoDraftWeek(env, backups, today) {
  const db = env.DB;
  await ensureTrainingTables(db); await ensureLocalWorkouts(db);
  const gone = [], back = [], planEvent = new Map(), revive = new Set(), blocked = new Set();
  const gymDays = new Set(backups.flatMap(b => b.oldGymValues || b.gymDate ? [b.date] : []));
  for (const date of gymDays) {
    const now = await readGymPlan(db, date, { includeCancelled: true });
    const saved = backups.find(b => b.date === date && b.oldGymValues), old = saved?.oldGymValues;
    if (saved) planEvent.set(date, saved.oldGymEventId);
    const same = old && JSON.stringify(now.values) === JSON.stringify(old);
    if (now.stored && gymStarted(now.values) && !(now.cancelled && same)) blocked.add(date);
    // A save before 2026-12-22 could take a gym with sets in it: it comes back on a day gone by too.
    else if (old && planStarted(old)) revive.add(date);
  }
  for (const b of backups) {
    const id = String(b.newEventId || b.oldLocalEventId || '').replace(/^planned:/, '');
    const row = id ? await localWorkout(db, id) : null, event = row ? JSON.parse(row.event_json) : null;
    const gym = Boolean(b.gymDate || b.oldGymValues || (event && isStrengthEvent(event)));
    // The calendar entry of the day's plan. Another gym of the day (a class planned by hand) is a workout
    // like any other; a backup from before 2026-12-23 does not name the entry, its key does.
    const entry = planEvent.get(b.date);
    const ofPlan = gym && Boolean(b.oldLocalEventId) && (entry === undefined ? row.event_key.startsWith(GYM_KEY) && !row.event_key.includes(':moved:') : entry === id);
    // A saved workout by the day it is on now: it may have been moved since.
    const day = b.newEventId && row && row.status !== 'deleted' ? eventDay(event) : b.date;
    if (day < today && !(gym && revive.has(b.date))) continue;
    if (blocked.has(b.date) && (b.oldGymValues || ofPlan)) continue;
    if (row && (row.status === 'completed' || (row.status !== 'deleted' && (await scheduleLinkOf(db, id))?.status === 'completed'))) continue;
    if (b.newEventId) {
      if (day !== b.date) {
        if (day < today) continue;
        if (gym) { const plan = await readGymPlan(db, day, { includeCancelled: true }); if (plan.stored && gymStarted(plan.values)) continue; }
      } else if (gym && blocked.has(b.date)) continue;
    }
    // The plan's entry comes back from the plan's values (restoreGym).
    if (ofPlan && planEvent.has(b.date)) continue;
    if (b.newEventId || b.gymDate) gone.push({ ...b, day, newGym: Boolean((b.newGym ?? b.gymDate) && !blocked.has(b.date) && (b.date >= today || revive.has(b.date))) });
    else back.push({ ...b, oldEventDeleted: b.oldEventDeleted ?? Boolean(b.oldLocalEventId) });
  }
  // The same library workout saved again is on the old one's row: a row that stays is not moved back.
  const goneIds = new Set(gone.map(b => String(b.newEventId || '').replace(/^planned:/, '')));
  const kept = new Set(backups.map(b => String(b.newEventId || '').replace(/^planned:/, '')).filter(id => id && !goneIds.has(id)));
  // The plans go last, so undoRecalcBackups (newest first) puts them back before the day's other gyms.
  const old = back.splice(0).filter(b => !kept.has(b.oldLocalEventId));
  back.push(...old.filter(b => !b.oldGymValues), ...old.filter(b => b.oldGymValues));
  if (!gone.length && !back.length && backups.length && backups.every(b => b.date < today)) throw new Error(L('Tenhle týden už skončil.', 'That week is already over.'));
  const isNow = async (id, deleted) => { const row = await localWorkout(db, String(id).replace(/^planned:/, '')); return row && (row.status === 'deleted') === deleted; };
  const ops = {
    // Done on an earlier tap, or only its sync failed: that step is done.
    deletePlannedEvent: c => deletePlannedEvent(env, c).catch(async error => { if (!await isNow(c.eventId, true)) throw error; }),
    cancelGymPlan: date => cancelGymPlan(db, date),
    restoreLocalWorkout: async (id, link) => {
      await restoreLocalWorkout(env, id, link).catch(async error => { if (!await isNow(id, false)) throw error; });
      // The same library workout saved again took over its row: back to the old day and time.
      const start = back.find(b => b.oldLocalEventId === id)?.start;
      if (start && JSON.parse((await localWorkout(db, id)).event_json).start_date_local !== start) await editLocalWorkout(env, id, { start_date_local: start });
    },
    restoreGym: async (date, values, time) => {
      await saveGymPlan(db, date, values);
      await restoreGymPlan(db, date);
      // Its entry was moved to a day with its own gym: that one comes back there.
      if (planEvent.get(date) === null) return;
      await writeStrengthPlanToIntervals(env, { date, rows: values.slice(7), planName: values[2]?.[3] || L('Posilovna', 'Gym'), rationale: values[3]?.[1] || '' }, { durationMinutes: gymPlanMinutes(values) || 60, ...(time ? { startTime: time } : {}) });
    }
  };
  const left = await undoRecalcBackups(gone, ops), stuck = new Set(left.flatMap(b => [b.date, b.day]));
  // Nothing old comes back under a new workout that is still there.
  return [...back.filter(b => stuck.has(b.date)), ...await undoRecalcBackups(back.filter(b => !stuck.has(b.date)), ops), ...left];
}

export async function readLatestWeekDraft(db, chatId) {
  if (!Number.isInteger(Number(chatId)) || Number(chatId) <= 0) return null;
  await ensureWeekDrafts(db);
  const row = await db.prepare('SELECT * FROM coach_week_drafts WHERE user_id=? AND chat_id=? ORDER BY id DESC LIMIT 1').bind(db.userId, Number(chatId)).first();
  return hydrateDraft(row);
}

export async function appendSundayTurn(db, chatId, userText, assistantReply) {
  await ensureAssistantChats(db);
  const chat = await ownedChat(db, chatId);
  if (!chat) return null;
  const ops = [];
  if (userText && String(userText).trim()) {
    ops.push(db.prepare("INSERT INTO assistant_messages(chat_id,user_id,role,content) VALUES(?,?,'user',?)").bind(chat.id, db.userId, String(userText).trim().slice(0, 4000)));
  }
  const replySql = db.prepare("INSERT INTO assistant_messages(chat_id,user_id,role,content) VALUES(?,?,'assistant',?)").bind(chat.id, db.userId, String(assistantReply || '').slice(0, 8000));
  ops.push(replySql);
  ops.push(db.prepare('UPDATE assistant_chats SET updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?').bind(db.userId, chat.id));
  const res = await db.batch(ops);
  const replyResult = res[userText && String(userText).trim() ? 1 : 0];
  return Number(replyResult?.meta?.last_row_id) || null;
}

export function workoutTitle(item) {
  if (item?.label && String(item.label).trim()) return String(item.label).trim();
  const sport = item?.sport === 'strength' ? 'gym' : item?.sport;
  const role = item?.role || item?.kind || 'endurance';
  if (sport === 'gym') return role === 'gym_upper' ? L('Posilovna – vršek těla', 'Upper body strength') : L('Posilovna', 'Strength training');
  if (sport === 'run') {
    if (role === 'long') return L('Dlouhý běh', 'Long run');
    if (['quality', 'threshold', 'vo2max'].includes(role)) return L('Intervaly', 'Intervals');
    if (role === 'tempo' || role === 'sweet_spot') return L('Tempový běh', 'Tempo run');
    if (role === 'recovery') return L('Lehký běh', 'Easy run');
    return L('Vytrvalostní běh', 'Endurance run');
  }
  if (sport === 'ride') {
    if (role === 'long') return L('Dlouhá jízda', 'Long ride');
    if (['quality', 'threshold', 'vo2max', 'sweet_spot', 'tempo'].includes(role)) return L('Intervaly na kole', 'Bike intervals');
    if (role === 'recovery') return L('Lehká jízda', 'Easy ride');
    return L('Vytrvalostní jízda', 'Endurance ride');
  }
  if (sport === 'swim') {
    if (role === 'long') return L('Delší plavání', 'Long swim');
    if (['quality', 'threshold', 'vo2max'].includes(role)) return L('Plavání, úseky', 'Swim intervals');
    return L('Plavání', 'Swim');
  }
  return L('Trénink', 'Workout');
}

export function nextWeekChips(items = []) {
  const longItem = [...items]
    .filter(x => x && x.sport !== 'gym')
    .sort((a, b) => (b.role === 'long' ? 1 : 0) - (a.role === 'long' ? 1 : 0) || (Number(b.minutes) || 0) - (Number(a.minutes) || 0))[0];
  const moveLabel = longItem?.sport === 'run'
    ? L('Přesunout dlouhý běh', 'Move the long run')
    : longItem?.sport === 'ride'
      ? L('Přesunout dlouhou jízdu', 'Move the long ride')
      : L('Přesunout dlouhý trénink', 'Move the long session');
  return [
    { id: 'lighter', label: L('Lehčí týden', 'Lighter week') },
    { id: 'fewer_days', label: L('Méně dní', 'Fewer days') },
    { id: 'move_long', label: moveLabel }
  ];
}

export function buildNextWeekDays(start, items = [], previousItems = null) {
  if (!VALID_DATE.test(String(start || ''))) return [];
  const shorts = DAY_SHORT(), froms = DAY_FROM();
  const prevBySignature = new Map();
  if (Array.isArray(previousItems)) {
    for (const p of previousItems) {
      if (!p?.date || !p?.sport) continue;
      const sig = `${p.sport === 'strength' ? 'gym' : p.sport}|${p.role || p.kind || ''}`;
      if (!prevBySignature.has(sig)) prevBySignature.set(sig, []);
      prevBySignature.get(sig).push(p.date);
    }
  }

  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(start, i);
    const dayItems = (Array.isArray(items) ? items : []).filter(x => x && x.date === date);
    if (!dayItems.length) {
      return {
        date,
        weekday: i,
        dayShort: shorts[i],
        rest: true,
        sport: null,
        title: L('Volno', 'Rest day'),
        minutes: 0,
        role: null,
        environment: null,
        focus: null,
        movedFrom: null,
        movedLabel: null
      };
    }
    const primary = [...dayItems].sort((a, b) => (b.role === 'long' ? 1 : 0) - (a.role === 'long' ? 1 : 0) || (Number(b.minutes) || 0) - (Number(a.minutes) || 0))[0];
    const sport = primary.sport === 'strength' ? 'gym' : primary.sport;
    const totalMinutes = dayItems.reduce((s, x) => s + Math.max(0, Math.round(Number(x.minutes) || 0)), 0);
    const title = dayItems.length > 1
      ? dayItems.map(workoutTitle).join(' + ')
      : workoutTitle(primary);

    let movedFrom = null;
    if (Array.isArray(previousItems)) {
      const sig = `${sport}|${primary.role || primary.kind || ''}`;
      // The same sport on the same day did not move, even when "Lighter week" changed its role (code review #1585).
      const sameDayMatch = (previousItems || []).some(p => p.date === date && (p.sport === 'strength' ? 'gym' : p.sport) === sport);
      if (!sameDayMatch) {
        const prevDates = prevBySignature.get(sig) || [];
        const from = prevDates.find(d => d !== date)
          || (previousItems || []).find(p => (p.sport === 'strength' ? 'gym' : p.sport) === sport && p.date !== date && !items.some(cur => cur.date === p.date && (cur.sport === 'strength' ? 'gym' : cur.sport) === sport))?.date
          || null;
        if (from && VALID_DATE.test(from)) movedFrom = from;
      }
    }
    const movedLabel = movedFrom
      ? L(`přesunuto ${froms[monIdx(movedFrom)]}`, `moved ${froms[monIdx(movedFrom)]}`)
      : null;

    return {
      date,
      weekday: i,
      dayShort: shorts[i],
      rest: false,
      sport,
      sports: [...new Set([primary, ...dayItems].map(sportName))],
      title,
      minutes: totalMinutes,
      role: primary.role || primary.kind || 'endurance',
      environment: primary.environment || null,
      focus: primary.focus || null,
      movedFrom,
      movedLabel
    };
  });
}

export function formatWeekDraftResponse(draft) {
  if (!draft) return null;
  const days = buildNextWeekDays(draft.weekStart, draft.items, draft.previousItems);
  return {
    draftId: draft.id,
    weekStart: draft.weekStart,
    weekEnd: shiftDate(draft.weekStart, 6),
    status: draft.status,
    planMeta: draft.planMeta || null,
    days,
    // The whole days ruled out, for the choice of days in the app.
    cantDays: (draft.blocked || []).filter(b => !b.sport).map(b => b.day).sort((a, b) => a - b),
    // Saving replaced workouts that Undo can bring back.
    replaced: (draft.backups || []).some(b => b.oldGymValues || b.oldLocalEventId),
    chips: draft.status === 'draft' ? nextWeekChips(draft.items) : []
  };
}

const sportName = x => x.sport === 'strength' ? 'gym' : x.sport;
const isRace = x => x.role === 'race';
const closed = (blocked, i, x) => blocked.some(b => b.day === i && (!b.sport || b.sport === sportName(x)));
// A race has its date: no rule and no AI moves it.
const raceStays = items => ({ items, reply: L('Závod zůstává, kde je. Řekni mi jiný den.', 'The race stays where it is. Tell me another day.') });

export function adjustWeekByChip(items = [], chip, { start, blocked = [], busy = [] } = {}) {
  const list = items.map(x => ({ ...x }));
  if (chip === 'lighter') {
    const updated = list.map(x => {
      if (isRace(x)) return x;
      const sport = x.sport === 'strength' ? 'gym' : x.sport;
      const minDur = sport === 'run' || sport === 'swim' ? 20 : 30;
      const nextMinutes = round5((Number(x.minutes) || 45) * 0.8, minDur);
      const softRole = ['quality', 'threshold', 'vo2max', 'tempo', 'sweet_spot'].includes(x.role) ? 'endurance' : x.role;
      const nextFocus = softRole === 'endurance' && x.sport !== 'gym' ? 'endurance' : x.focus;
      const changedRole = softRole !== x.role;
      return {
        ...x,
        minutes: nextMinutes,
        role: softRole,
        ...(nextFocus ? { focus: nextFocus } : {}),
        ...(changedRole ? { label: null } : {})
      };
    });
    return {
      items: updated,
      reply: L(
        'Stáhl jsem objem zhruba o pětinu a náročné tréninky zjemnil na vytrvalost, aby se tělo dobře zotavilo.',
        'I eased the durations by about 20% and softened hard sessions to endurance so you recover well.'
      )
    };
  }

  if (chip === 'fewer_days') {
    // Drop the shortest non-key endurance/recovery session to free up one more rest day.
    const sorted = list.filter(x => !isRace(x)).sort((a, b) => {
      const aKey = ['long', 'quality', 'threshold', 'vo2max', 'race', 'test'].includes(a.role) ? 1 : 0;
      const bKey = ['long', 'quality', 'threshold', 'vo2max', 'race', 'test'].includes(b.role) ? 1 : 0;
      if (aKey !== bKey) return aKey - bKey;
      return (Number(a.minutes) || 0) - (Number(b.minutes) || 0);
    });
    const drop = sorted[0];
    if (!drop) {
      return { items: list, reply: L('V týdnu už není žádný trénink k odebrání.', 'There are no sessions left to drop this week.') };
    }
    const dayName = DAY_NOM()[monIdx(drop.date)];
    const title = workoutTitle(drop);
    const updated = list.filter(x => x !== drop);
    return {
      items: updated,
      reply: L(
        `Odebral jsem ${title.toLowerCase()} (${dayName}), takže máš o jeden volný den víc.`,
        `I removed ${dayName}'s ${title.toLowerCase()} to give you an extra rest day.`
      )
    };
  }

  if (chip === 'move_long') {
    const noms = DAY_NOM();
    const accs = L(['pondělí', 'úterý', 'středu', 'čtvrtek', 'pátek', 'sobotu', 'neděli'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
    const longs = list
      .filter(x => x.sport !== 'gym' && !isRace(x))
      .sort((a, b) => (b.role === 'long' ? 1 : 0) - (a.role === 'long' ? 1 : 0) || (Number(b.minutes) || 0) - (Number(a.minutes) || 0));
    const target = longs[0];
    if (!target) {
      return { items: list, reply: L('V tomto týdnu nevidím žádný dlouhý trénink k přesunutí.', 'I do not see a long session to move this week.') };
    }
    const curIdx = monIdx(target.date);
    // Swap Sunday <-> Saturday cleanly; otherwise move to Saturday if not already there, else Sunday.
    const nextIdx = (curIdx === 6 ? [5] : curIdx === 5 ? [6] : [5, 6]).find(i => !busy.includes(i) && !closed(blocked, i, target)
      && !list.some(x => isRace(x) && monIdx(x.date) === i));
    if (nextIdx == null || list.some(x => isRace(x) && x.date === target.date)) {
      return { items: list, reply: L('O víkendu pro něj jiný den není. Napiš mi, který den ti sedí.', 'There is no other weekend day for it. Tell me which day suits you.') };
    }
    const baseStart = VALID_DATE.test(String(start || '')) ? start : shiftDate(target.date, -curIdx);
    const fromDate = target.date;
    const toDate = shiftDate(baseStart, nextIdx);
    const updated = swapDates(list, fromDate, toDate);
    const swappedWith = list.find(x => x.date === toDate);
    const reply = swappedWith
      ? L(
          `Přesunul jsem ${workoutTitle(target).toLowerCase()} na ${accs[nextIdx]} a ${workoutTitle(swappedWith).toLowerCase()} jde na ${accs[curIdx]}.`,
          `Moved the ${workoutTitle(target).toLowerCase()} to ${noms[nextIdx]}, and the ${workoutTitle(swappedWith).toLowerCase()} goes to ${noms[curIdx]}.`
        )
      : L(
          `Přesunul jsem ${workoutTitle(target).toLowerCase()} na ${accs[nextIdx]}, takže ${noms[curIdx]} zůstává volná.`,
          `Moved the ${workoutTitle(target).toLowerCase()} to ${noms[nextIdx]}, leaving ${noms[curIdx]} as a rest day.`
        );
    return { items: updated, reply };
  }

  return null;
}

export function swapDates(list, d1, d2) {
  return list.map(x => {
    if (x.date === d1) return { ...x, date: d2 };
    if (x.date === d2) return { ...x, date: d1 };
    return x;
  }).sort((a, b) => a.date.localeCompare(b.date));
}

// Czech letters are not \b word characters in JavaScript: a word starts after
// a non-letter ((?<!\p{L}), flag u). Bare two-letter forms ("po", "so", "ne")
// are left out: in a sentence they are "after", "so" and "no" (code review #1585).
const WEEKDAY_PATTERNS = [
  [0, /(?<!\p{L})(?:pond[eě]l(?:[ií]|k[auy])|mon(?:day)?(?!\p{L}))/iu],
  [1, /(?<!\p{L})(?:[uú]ter(?:[yý]|k[auy])|tue(?:s(?:day)?)?(?!\p{L}))/iu],
  [2, /(?<!\p{L})(?:st[rř]ed[auy]|wed(?:nesday)?(?!\p{L}))/iu],
  [3, /(?<!\p{L})(?:[cč]tvrt(?:ek|k[ua])|thu(?:rs(?:day)?)?(?!\p{L}))/iu],
  [4, /(?<!\p{L})(?:p[aá]t(?:ek|ku)|fri(?:day)?(?!\p{L}))/iu],
  [5, /(?<!\p{L})(?:sobot[auy]|sat(?:urday)?(?!\p{L}))/iu],
  [6, /(?<!\p{L})(?:ned[eě]l[eiy]|sun(?:day)?(?!\p{L}))/iu]
];

function extractWeekdays(text) {
  const hits = [];
  for (const [idx, rx] of WEEKDAY_PATTERNS) {
    const m = rx.exec(text);
    if (m) hits.push({ idx, pos: m.index });
  }
  const order = hits.sort((a, b) => a.pos - b.pos);
  // "Friday to Sunday", "od pátku do neděle": the days between count too.
  if (order.length === 2 && /^\p{L}*\s*(?:to|until|till|through|thru|až|do|[-–])\s*(?:do\s+)?$/iu.test(text.slice(order[0].pos, order[1].pos)) && order[0].idx < order[1].idx) {
    return Array.from({ length: order[1].idx - order[0].idx + 1 }, (_, i) => order[0].idx + i);
  }
  return order.map(h => h.idx);
}

// "I can't on Tuesday", "v úterý nemůžu": the day is taken, the training is not called off.
const CANNOT = /(?<!\p{L})(?:can['’]?t|cannot|can\s+not|won['’]?t|unable|no\s+time|don['’]?t\s+have\s+time|unavailable|not\s+available|busy|away|(?<!hold\s)off|nem[uů][zž]u|nemohu|nem[aá]m\s+[cč]as|nest[ií]h[aá]m|nebudu\s+moc[ti]|pry[cč])(?!\p{L})/iu;
// The rest of a sentence the rules understand whole. Any other word ("until", "morning",
// "Friday works") may change its meaning, so the coach reads it instead.
const PLAIN = new Set(('i im i\'m i\'ll ill i\'ve am will be is on in the a an and or & to from through thru till until do train training workout have any this next week really sorry unfortunately please my either both days day weekend o víkendu vikendu '
  + 'v ve na a i ani od do až az já ja jsem budu trénovat trenovat cvičit cvicit prosím prosim bohužel bohuzel příští pristi týden tyden tento to den dny').split(' '));
const MOVE_WORD = /(?<!\p{L})(?:to|make\s+it|put|move|swap|switch|works|na|dej|p[rř]esu[nň]|proho[dď]|m[uů][zž]u)(?!\p{L})/iu;
const JOINS = /^(?:and|or|to|from|on|the|till|until|through|thru|either|v|ve|a|i|ani|od|do|a[zž])$/u;
const REST_WORD = /^(?:volno|voln[ýé]|vynech\p{L}*|odeber\p{L}*|zru[sš]\p{L}*|skip|rest|drop|remove)$/iu;
const SPORT_WORD = /^(?:b[eě]h\p{L}*|run(?:ning)?|ride|bike|cycling|j[ií]zd\p{L}|kol[oe]|jezdit|plav\p{L}*|swim(?:ming)?|posilov\p{L}*|gym|lift|strength)$/iu;
function plainDays(text, days, extra = null) {
  const words = text.replace(/(can['’]?t|cannot)\s+make\s+it(?=\s+(?:on\s+)?(?:mon|tue|wed|thu|fri|sat|sun))/giu, '$1').replace(new RegExp(CANNOT.source, 'giu'), ' ').replace(/’/g, "'").toLowerCase().match(/[\p{L}']+/gu) || [];
  const rest = words.filter(w => !PLAIN.has(w) && !extra?.test(w) && !WEEKDAY_PATTERNS.some(([, rx]) => rx.exec(w)?.[0] === w));
  // "until Wednesday" or "od středy" with one day, or a range the days do not fill, is not a list of days.
  const range = /(?<!\p{L})(?:from|to|through|thru|till|until|od|a[zž]|do\s+(?:pond|[uú]ter|st[rř]ed|[cč]tvrt|p[aá]t|sobot|ned))/iu.test(text);
  if (range && (days.length < 2 || days.some((d, i) => i && d !== days[i - 1] + 1))) return false;
  const all = text.toLowerCase().match(/[\p{L}']+/gu) || [], isDay = w => WEEKDAY_PATTERNS.some(([, rx]) => rx.test(w));
  // "can't on Tuesday, train on Friday": only joining words may stand between the days.
  const between = all.slice(all.findIndex(isDay), all.findLastIndex(isDay)).filter(w => !isDay(w));
  if (between.some(w => !JOINS.test(w)) || (all.some(isDay) && all.some(w => /^(?:weekend|v[ií]kend)/u.test(w)))) return false;
  const sports = rest.filter(w => SPORT_WORD.test(w));
  return sports.length < 2 && rest.every(w => SPORT_WORD.test(w) || (sports.length && /^(?:long|dlouh\p{L}+)$/u.test(w)));
}
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
const KEY_ROLES = ['long', 'quality', 'threshold', 'vo2max', 'race', 'test'];
const isKey = x => KEY_ROLES.includes(x.role);
const joined = list => list.length > 1 ? list.slice(0, -1).join(', ') + L(' a ', ' and ') + list.at(-1) : list[0] || '';

// Takes the sessions off the days the athlete cannot train. Each goes to a free
// day, key sessions first; a hard one keeps away from another hard one where it
// can. With no free day left a key session takes the place of the shortest easy
// one, and a long one that fits nowhere gets shorter; any other session goes. `busy`:
// the weekdays with a match. `minutes`: the free time by weekday (null = not set).
function clearDays(items, blocked, { start, today = start, minutes = null, only = null, busy = [], earlier = [] }) {
  const day = i => shiftDate(start, i), room = i => minutes?.[i] ?? null;
  const taken = items.filter(x => blocked.includes(monIdx(x.date)) && (!only || only(x)));
  let list = items.filter(x => !taken.includes(x));
  let clear = false;
  const moved = [], dropped = [], open = [0, 1, 2, 3, 4, 5, 6].filter(i => !blocked.includes(i) && !busy.includes(i) && day(i) >= today);
  const fits = (x, i) => !closed(earlier, i, x) && (room(i) == null || room(i) >= (Number(x.minutes) || 0));
  for (const x of [...taken].sort((a, b) => isKey(b) - isKey(a) || (Number(b.minutes) || 0) - (Number(a.minutes) || 0))) {
    const from = monIdx(x.date);
    const beside = i => isKey(x) && list.some(y => isKey(y) && Math.abs(monIdx(y.date) - i) === 1) ? 1 : 0;
    const nearest = days => days.sort((a, b) => beside(a) - beside(b) || Math.abs(a - from) - Math.abs(b - from) || a - b)[0];
    const free = open.filter(i => fits(x, i) && !list.some(y => y.date === day(i)));
    let to = nearest([...free]);
    // A nearer free day was next to the long one: the coach says why it is not that one.
    if (to != null && !beside(to) && x.role !== 'long' && free.some(i => beside(i) && Math.abs(i - from) <= Math.abs(to - from))) clear = true;
    let swapped = null;
    if (to == null && isKey(x)) {
      const easy = list.filter(y => !isKey(y) && y.sport !== 'gym' && open.includes(monIdx(y.date)) && fits(x, monIdx(y.date)) && list.filter(z => z.date === y.date).length === 1)
        .sort((a, b) => beside(monIdx(a.date)) - beside(monIdx(b.date)) || (Number(a.minutes) || 0) - (Number(b.minutes) || 0))[0];
      if (easy) { to = monIdx(easy.date); list = list.filter(y => y !== easy); dropped.push(easy); }
    }
    else if (to != null && beside(to)) {
      // Next to another hard day: better in the place of an easy session, which takes the free day.
      const easy = list.filter(y => !isKey(y) && y.sport !== 'gym' && open.includes(monIdx(y.date)) && !beside(monIdx(y.date)) && fits(x, monIdx(y.date)) && fits(y, to) && list.filter(z => z.date === y.date).length === 1)
        .sort((a, b) => Math.abs(monIdx(a.date) - from) - Math.abs(monIdx(b.date) - from))[0];
      if (easy) {
        const free = to;
        to = monIdx(easy.date);
        list = list.map(y => y === easy ? { ...y, date: day(free) } : y);
        swapped = { x: easy, to: free };
        if (x.role !== 'long') clear = true;
      }
    }
    let shorter = null;
    if (to == null && x.role === 'long') {
      to = open.filter(i => room(i) >= 45 && !closed(earlier, i, x) && !list.some(y => y.date === day(i))).sort((a, b) => beside(a) - beside(b) || room(b) - room(a) || Math.abs(a - from) - Math.abs(b - from))[0];
      if (to != null) shorter = room(to);
    }
    if (to == null) dropped.push(x);
    else { list = [...list, { ...x, ...(shorter ? { minutes: shorter } : {}), date: day(to) }]; moved.push({ x, to, shorter }, ...(swapped ? [swapped] : [])); }
  }
  return { items: list.sort((a, b) => a.date.localeCompare(b.date)), moved, dropped, taken, clear: clear && list.find(x => x.role === 'long') || null };
}

const DAY_ON = () => L(['v pondělí', 'v úterý', 've středu', 've čtvrtek', 'v pátek', 'v sobotu', 'v neděli'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
const DAY_TO = () => L(['pondělí', 'úterý', 'středu', 'čtvrtek', 'pátek', 'sobotu', 'neděli'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
function clearedReply(r) {
  const noms = DAY_NOM(), accs = DAY_TO();
  return [
    r.moved.length ? L(`Přesunuto: ${joined(r.moved.map(m => `${workoutTitle(m.x).toLowerCase()} na ${accs[m.to]}${m.shorter ? ` (${m.shorter} min)` : ''}`))}.`, `Moved: ${joined(r.moved.map(m => `${workoutTitle(m.x).toLowerCase()} to ${noms[m.to]}${m.shorter ? ` (${m.shorter} min)` : ''}`))}.`) : null,
    r.dropped.length ? L(`Vynecháme: ${joined(r.dropped.map(x => workoutTitle(x).toLowerCase()))}.`, `Left out: ${joined(r.dropped.map(x => workoutTitle(x).toLowerCase()))}.`) : null,
    r.clear ? L(`Intervaly tak nejsou hned vedle dlouhého tréninku ${DAY_ON()[monIdx(r.clear.date)]}.`, `Intervals stay clear of ${noms[monIdx(r.clear.date)]}'s ${workoutTitle(r.clear).toLowerCase()}.`) : null
  ].filter(Boolean).join(' ');
}

// A day must stay open: said instead of emptying the week.
const noDayLeft = (days, start, today) => ![0, 1, 2, 3, 4, 5, 6].some(i => !days.includes(i) && shiftDate(start, i) >= (today || start));
const keepsWeek = items => ({ items, reply: L('To by nezbyl žádný den na trénink, proto týden nechávám, jak je. Nech aspoň jeden den volný.', 'That leaves no day to train, so I kept the week as it is. Leave at least one day open.') });

// "Days I can't" of the app: the whole set of days (0 = Monday), in place of the days chosen before.
export function adjustWeekByDays(items = [], chosen = [], { start, today, minutes = null, busy = [], blocked = [] } = {}) {
  const days = [...new Set(chosen)].filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort((a, b) => a - b);
  const sportBans = blocked.filter(b => b.sport), kept = [...sportBans, ...days.map(day => ({ day, sport: null }))];
  if (days.length && noDayLeft(days, start, today)) return keepsWeek(items);
  // "I can't run on Tuesday" said earlier holds in the week counted anew.
  for (const ban of sportBans) items = clearDays(items, [ban.day], { start, today, minutes, busy, only: x => closed([ban], ban.day, x), earlier: kept }).items;
  if (!days.length) return { items, blocked: kept, reply: L('Dobře, trénovat můžeš každý den.', 'Got it, every day is open again.') };
  const r = clearDays(items, days, { start, today, minutes, busy, earlier: sportBans });
  if (r.taken.some(isRace)) return raceStays(items);
  if (!r.taken.length) return { items, blocked: kept, reply: L(`${capital(joined(days.map(i => DAY_ON()[i])))} už máš volno.`, `You already have nothing on ${joined(days.map(i => DAY_NOM()[i]))}.`) };
  return { items: r.items, blocked: kept, reply: clearedReply(r) };
}
export const cantDaysText = days => days.length ? L(`${capital(joined(days.map(i => DAY_ON()[i])))} nemůžu`, `I can't on ${joined(days.map(i => DAY_NOM()[i]))}`) : L('Můžu každý den', 'I can train every day');

function extractSportFilter(text) {
  if (/(?<!\p{L})(?:dlouh[ýáé]\s+b[eě]h|long\s+run)/iu.test(text)) return x => x.sport === 'run' && x.role === 'long';
  if (/(?<!\p{L})(?:dlouh[ýáé]\s+(?:j[ií]zd[au]|kolo)|long\s+(?:ride|bike))/iu.test(text)) return x => x.sport === 'ride' && x.role === 'long';
  if (/(?<!\p{L})(?:dlouh|long)/iu.test(text)) return x => x.role === 'long';
  if (/(?<!\p{L})(?:b[eě]h|run)/iu.test(text)) return x => x.sport === 'run';
  if (/(?<!\p{L})(?:kol[oe]|jezdit|j[ií]zd[auy]|ride|bike|cycling)/iu.test(text)) return x => x.sport === 'ride';
  if (/(?<!\p{L})(?:plav[aá]|swim)/iu.test(text)) return x => x.sport === 'swim';
  if (/(?<!\p{L})(?:posilov|silov|gym|strength|lift)/iu.test(text)) return x => x.sport === 'gym' || x.sport === 'strength';
  return null;
}

// "don't move it to Friday", "nepřesouvej to": a no besides the "can't" is for the coach to read.
const NEGATED = /(?<!\p{L})(?:don['’]?t|do\s+not|not|never|ne(?!d[eě]l|bo(?!\p{L})|j|co(?!\p{L})|k)\p{L}*)(?!\p{L})/iu;
const negated = text => NEGATED.test(text.replace(new RegExp(CANNOT.source, 'giu'), ' '));

const namedDays = q => {
  const named = extractWeekdays(q);
  return !named.length && CANNOT.test(q) && /(?<!\p{L})(?:weekend|v[ií]kend)/iu.test(q) ? [5, 6] : named;
};

// "I can't on Tuesday and Thursday" and nothing else: the only written message the app
// sends here instead of to the coach.
export function saysCannot(text = '') {
  const q = String(text || '').trim(), days = namedDays(q);
  return !q.includes('?') && days.length > 0 && days.length < 7 && CANNOT.test(q) && !negated(q) && plainDays(q, days);
}

// `blocked`: the days ruled out earlier in this draft. The answer's `blocked` is the
// list to keep from now on; a day the athlete now asks for by name is free again.
export function adjustWeekByTextRules(items = [], text = '', { start, today, minutes = null, busy = [], blocked = [] } = {}) {
  const q = String(text || '').trim();
  if (!q || !VALID_DATE.test(String(start || ''))) return null;

  const days = namedDays(q);
  const noms = DAY_NOM();
  const accs = DAY_TO(), onAcc = DAY_ON();

  const raceOn = (...dates) => items.some(x => isRace(x) && dates.includes(x.date));
  const matchOn = i => ({ items, reply: L(`${capital(onAcc[i])} máš zápas. Řekni mi jiný den.`, `You have a match on ${noms[i]}. Tell me another day.`) });
  const reopened = (...open) => blocked.filter(b => !open.includes(b.day));

  // "V úterý a ve čtvrtek nemůžu" / "I can't on Tuesday and Thursday"
  const cannot = days.length > 0 && CANNOT.test(q);
  if (cannot && days.length < 7 && plainDays(q, days)) {
    const only = extractSportFilter(q);
    if (!only && noDayLeft([...days, ...blocked.filter(b => !b.sport).map(b => b.day)], start, today)) return keepsWeek(items);
    const r = clearDays(items, days, { start, today, minutes, busy, only, earlier: blocked });
    if (r.taken.some(isRace)) return raceStays(items);
    const sports = only ? [...new Set(r.taken.map(sportName))] : [null];
    const kept = [...blocked, ...days.flatMap(day => sports.map(sport => ({ day, sport })))].filter((b, i, all) => all.findIndex(o => o.day === b.day && o.sport === b.sport) === i);
    if (!r.taken.length) {
      return { items, blocked: kept, reply: L(`${capital(joined(days.map(i => onAcc[i])))} už máš volno.`, `You already have nothing on ${joined(days.map(i => noms[i]))}.`) };
    }
    return { items: r.items, blocked: kept, reply: clearedReply(r) };
  }
  // Said in another way: only a clear move ("make it Friday") stays with the rules.
  if (cannot && (days.length !== 2 || !MOVE_WORD.test(q.slice(q.search(CANNOT))))) return null;

  if (/(?<!\p{L})(?:leh[cč][ií]|m[eé]n[eě]\s+objem|odpo[cč]inkov|snadn[eě]j[sš][ií]|lighter|easier|less\s+volume)/iu.test(q) && !/\b(?:na|to|do)\s+\w+/i.test(q)) {
    return adjustWeekByChip(items, 'lighter', { start });
  }
  if (negated(q)) return null;

  // "Volno ve středu" / "Rest day on Wednesday" / "Odeber čtvrtek"
  if (/(?<!\p{L})(?:volno|vynech|odeber|zru[sš]|skip|rest|drop|remove)/iu.test(q) && !cannot) {
    if (days.length === 1 || (days.length && !extractSportFilter(q) && plainDays(q, days, REST_WORD))) {
      const dates = days.map(i => shiftDate(start, i));
      if (raceOn(...dates)) return raceStays(items);
      if (items.some(x => dates.includes(x.date))) {
        return {
          items: items.filter(x => !dates.includes(x.date)),
          blocked: [...reopened(...days), ...days.map(day => ({ day, sport: null }))],
          reply: days.length === 1
            ? L(`Dobře, ${onAcc[days[0]]} jsem nechal volný den.`, `Done, I made ${noms[days[0]]} a rest day.`)
            : L(`Dobře, volno máš ${joined(days.map(i => onAcc[i]))}.`, `Done, your rest days are ${joined(days.map(i => noms[i]))}.`)
        };
      }
    }
    if (days.length > 1 && !MOVE_WORD.test(q)) return null;
    if (/(?<!\p{L})(?:m[eé]n[eě]\s+dn[ií]|fewer\s+days)/iu.test(q)) {
      return adjustWeekByChip(items, 'fewer_days', { start });
    }
  }

  // "Prohoď středu a čtvrtek" / "Swap Wednesday and Thursday"
  if (/(?<!\p{L})(?:proho[dď]|vym[eě][nň]|swap|switch)/iu.test(q) && days.length >= 2) {
    const d1 = shiftDate(start, days[0]), d2 = shiftDate(start, days[1]);
    if (raceOn(d1, d2)) return raceStays(items);
    const match = [[days[0], d2], [days[1], d1]].find(([to, from]) => busy.includes(to) && items.some(x => x.date === from));
    if (match) return matchOn(match[0]);
    return {
      blocked: reopened(days[0], days[1]),
      items: swapDates(items, d1, d2),
      reply: L(
        `Prohodil jsem ${accs[days[0]]} a ${accs[days[1]]}.`,
        `Swapped ${noms[days[0]]} and ${noms[days[1]]}.`
      )
    };
  }

  // "Přesuň dlouhý běh na sobotu" / "Move the long run to Saturday"
  if (days.length >= 1) {
    const targetDay = days[days.length - 1];
    const toDate = shiftDate(start, targetDay);
    const sportPred = extractSportFilter(q);
    if (sportPred) {
      // With another day named, the session is the one on that day ("I can't run on Thursday, make it Friday").
      const from = days.slice(0, -1).map(i => shiftDate(start, i));
      let src = items.find(x => sportPred(x) && x.date !== toDate && (!from.length || from.includes(x.date)));
      if (!src && from.length) return null;
      if (!src && /\blong|dlouh/i.test(q)) {
        // Fall back to longest matching endurance session if not tagged role === 'long'.
        const fallbackPred = /\brun|b[eě]h/i.test(q) ? (x => x.sport === 'run') : /\bride|bike|kolo|j[ií]zd/i.test(q) ? (x => x.sport === 'ride') : (x => x.sport !== 'gym');
        src = [...items].filter(x => fallbackPred(x) && x.date !== toDate).sort((a, b) => (Number(b.minutes) || 0) - (Number(a.minutes) || 0))[0];
      }
      if (src) {
        if (raceOn(src.date, toDate)) return raceStays(items);
        if (busy.includes(targetDay)) return matchOn(targetDay);
        const fromIdx = monIdx(src.date);
        const swappedWith = items.find(x => x.date === toDate);
        // Nothing may land on the day just ruled out, and the rest of that day is a question for the coach.
        if (cannot && (swappedWith || items.some(x => x !== src && x.date === src.date))) return null;
        const updated = swapDates(items, src.date, toDate);
        const reply = swappedWith
          ? L(
              `Jasně, ${workoutTitle(src).toLowerCase()} přesunu na ${accs[targetDay]} a ${workoutTitle(swappedWith).toLowerCase()} jde na ${accs[fromIdx]}.`,
              `Then the ${workoutTitle(swappedWith).toLowerCase()} goes to ${noms[fromIdx]} and the ${workoutTitle(src).toLowerCase()} moves to ${noms[targetDay]}.`
            )
          : L(
              `Jasně, ${workoutTitle(src).toLowerCase()} přesunu na ${accs[targetDay]}, takže ${onAcc[fromIdx]} máš volno.`,
              `Moved the ${workoutTitle(src).toLowerCase()} to ${noms[targetDay]}, leaving ${noms[fromIdx]} as a rest day.`
            );
        return { items: updated, blocked: [...reopened(targetDay), ...(cannot ? [{ day: fromIdx, sport: sportName(src) }] : [])], reply };
      }
    }
  }

  return null;
}

export function isConfirmationText(text = '') {
  const clean = String(text || '').trim().toLowerCase().replace(/[.!?…]+$/g, '').trim();
  return ['ano', 'jo', 'jasně', 'jasne', 'ok', 'okay', 'dobře', 'dobre', 'platí', 'plati', 'potvrzuji', 'potvrzuju', 'potvrdit', 'souhlasím', 'souhlasim', 'yes', 'yep', 'yeah', 'sure', 'confirm', 'sounds good', 'looks good'].includes(clean);
}

// The plan's workout of a session still as the plan has it: the same one is saved. A new
// length takes the plan's workout of that length; a softened session has none.
export function draftWorkoutId(item) {
  const p = item?.plan;
  if (!p?.workoutId || (p.role && p.role !== item.role)) return null;
  if (Number(item.minutes) === Number(p.minutes)) return p.workoutId;
  return p.family && item.sport !== 'swim' ? planWorkoutId(item.sport, p, item.minutes, p.shiftBy || 0) : null;
}

// Said after saving when the day's check (load, readiness, illness) gave an easier session than the list has.
export function easierText(items = []) {
  const days = [...new Set(items.filter(x => x.sport !== 'swim' || KEY_ROLES.includes(x.role)).map(x => monIdx(x.date)))].sort((a, b) => a - b);
  if (!days.length) return '';
  return ' ' + L(`${capital(joined(days.map(i => DAY_ON()[i])))} vyšel lehčí trénink než v návrhu, aby zátěž zůstala bezpečná.`,
    `${joined(days.map(i => DAY_NOM()[i]))} came out easier than proposed, to keep your load safe.`);
}
