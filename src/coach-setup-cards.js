// The coach's cards for what the athlete set up (gaps 11 to 15 of the coach
// audit; Petr 2026-11-28 "Ano, podle návrhu"), each as the app's own setting
// does it and each with Vrátit:
// - plan_stop "Ukončit plán" as Plány → Ukončit plán,
// - race_move "Posunout závod": the race date in the goal and the race plan
//   counted again back from it (planStart),
// - equipment_add "Přidat do vybavení" as Posilovna → Vybavení (the active place),
// - notify_off "Vypnout oznámení": one kind of the iPhone's notifications,
//   switched by the app (they live on the phone),
// - environment "Venku / Uvnitř" as a planned workout's detail.
import { L } from './lang.js';
import { getTemplate, leftAtStart, planStart, planName, stopPlan, activePlan } from './training-plans.js';
import { trainingSetup, updateTrainingSetup } from './onboarding.js';
import { stationName, stationList } from './gym-equipment.js';
import { setPlannedEnvironment } from './planned-events.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const days = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const shortDate = d => Number(d.slice(8)) + '. ' + Number(d.slice(5, 7)) + '.';

// ---- What the coach sees ----

// The active plans and the race, the active place's equipment (and, when the
// message is about equipment, the stations it can add).
export async function setupContext(env, today, message = '') {
  const [ride, gym, profileRow, setup] = await Promise.all([
    activePlan(env.DB, today).catch(() => null), activePlan(env.DB, today, { gym: true }).catch(() => null),
    env.DB.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1').bind(env.USER_ID).first().catch(() => null),
    trainingSetup(env.DB).catch(() => null)]);
  const plans = [ride, gym].filter(Boolean).map(p => {
    const t = getTemplate(p.templateId);
    return { gym: t?.sport === 'gym', name: planName(t?.name || p.templateId), week: Math.floor(days(p.startDate, today) / 7) + 1, weeks: t?.weeks.length || null, ...(t?.race && p.raceDate ? { raceDate: p.raceDate, templateId: p.templateId } : {}) };
  });
  let profile = {}; try { profile = JSON.parse(profileRow?.profile_json || '{}') || {}; } catch { /* none */ }
  const place = (setup?.places || []).find(p => p.id === setup.activePlace);
  return {
    plans,
    race: DAY.test(String(profile.eventDate || '')) ? { name: String(profile.eventName || ''), date: profile.eventDate, ...earliestRace(plans, today) } : null,
    equipment: place ? { place: place.name, stations: place.stations } : null,
    ...(place && /čink|jednoruč|lavic|tyč|kettlebel|bradl|hrazd|stroj|vybaven|trenažér|rack|kladk|gum|dumbbell|bench|barbell|equipment|machine|cable|band/iu.test(message) ? { equipmentStations: stationList() } : {})
  };
}

// The first race date the race plan still fits (planStart), so the coach can
// say it when the athlete names an earlier one.
function earliestRace(plans, today) {
  const plan = plans.find(p => !p.gym && p.raceDate), template = plan && getTemplate(plan.templateId);
  if (!template) return {};
  for (let i = 1; i <= 400; i++) {
    const date = new Date(Date.parse(today + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10);
    try { planStart(template, { today, raceDate: date }); return { earliest: date }; } catch { /* too close */ }
  }
  return {};
}

// ---- Ukončit plán ----

export function checkPlanStop(a, context = {}, reason) {
  const gym = a.sport === 'gym', plan = (context.plans || []).find(p => p.gym === gym);
  if (!plan) return [];
  return [{ type: 'plan_stop', sport: gym ? 'gym' : '', planName: plan.name, ...(plan.weeks ? { week: plan.week, weeks: plan.weeks } : {}), reason }];
}
export const planStopSummary = a => L('Ukončit plán ', 'End the plan ') + a.planName;

async function planRow(env, gym) {
  return env.DB.prepare(`SELECT id, start_date, race_date, state_json FROM training_plans WHERE user_id = ? AND status = 'active' AND sport ${gym ? '=' : '<>'} 'gym' ORDER BY id DESC LIMIT 1`).bind(env.USER_ID).first();
}

export async function applyPlanStop(env, a, meta) {
  const gym = a.sport === 'gym', row = await planRow(env, gym);
  if (!row) throw new Error(L('Žádný plán teď neběží.', 'No plan is running now.'));
  const { getWeekPlan, saveWeekPlan } = await import('./week-planner.js');
  // The own long day belonged to the plan that ended (as Ukončit plán).
  const prefs = gym ? null : await getWeekPlan(env.DB);
  await stopPlan(env.DB, { gym });
  if (prefs && Number.isInteger(prefs.longDay)) await saveWeekPlan(env.DB, { ...prefs, longDay: null });
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = await rememberChange(env, { kind: 'plan_stop', id: row.id, gym, longDay: prefs?.longDay ?? null, ...meta });
  return { status: 'ok', undo };
}

// Vrátit: the same plan on again from where it was, while no other plan started.
export async function undoPlanStop(env, change, fail) {
  if (await planRow(env, change.gym)) throw fail(L('Mezitím začal jiný plán, ten původní už zapnout nejde.', 'Another plan started since, the old one can no longer be turned back on.'));
  const done = await env.DB.prepare("UPDATE training_plans SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND status = 'stopped'").bind(env.USER_ID, change.id).run();
  if (!done.meta?.changes) throw fail(L('Plán už zapnout nejde.', 'The plan can no longer be turned back on.'));
  if (Number.isInteger(change.longDay)) {
    const { getWeekPlan, saveWeekPlan } = await import('./week-planner.js');
    await saveWeekPlan(env.DB, { ...await getWeekPlan(env.DB), longDay: change.longDay });
  }
  return { id: change.id };
}

// ---- Posunout závod ----

// The race plan's weeks counted from the new date: the card says how much later
// (or sooner) the plan runs; a date the plan can't fit gets no card.
export function checkRaceMove(a, context = {}, reason, today) {
  const race = context.race, date = String(a.date || '');
  if (!race || !DAY.test(date) || date <= today || date === race.date) return [];
  const plan = (context.plans || []).find(p => !p.gym && p.raceDate);
  const card = { type: 'race_move', date, fromDate: race.date, raceName: race.name, reason };
  if (!plan) return [card];
  // A date too close (or too far) for the plan: no card, the coach says why.
  try { planStart(getTemplate(plan.templateId), { today, raceDate: date }); } catch { return []; }
  return [{ ...card, planName: plan.name, planWeeks: Math.round(days(plan.raceDate, date) / 7) }];
}

export function raceMoveSummary(a) {
  const n = Math.abs(a.planWeeks || 0), weeks = L(n === 1 ? ' týden' : n < 5 ? ' týdny' : ' týdnů', n === 1 ? ' week' : ' weeks');
  const plan = a.planName == null ? '' : !n ? L(', plán se přepočítá', ', the plan is counted again')
    : L(', plán se posune o ', ', the plan moves ') + n + weeks + (a.planWeeks > 0 ? L(' později', ' later') : L(' dřív', ' earlier'));
  return L('Závod ', 'Race ') + shortDate(a.date) + L(' místo ', ' instead of ') + shortDate(a.fromDate) + plan;
}

const PROFILE = 'SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1';
async function rawProfile(env) {
  const row = await env.DB.prepare(PROFILE).bind(env.USER_ID).first();
  try { return row ? JSON.parse(row.profile_json) || {} : null; } catch { return {}; }
}
const saveProfile = (env, p) => env.DB.prepare('INSERT INTO dashboard_profile(user_id,id,profile_json) VALUES(?,1,?) ON CONFLICT(user_id,id) DO UPDATE SET profile_json=excluded.profile_json').bind(env.USER_ID, JSON.stringify(p)).run();
// A plan counted again from a new start: as Plány → reschedule, its own changes go.
const FRESH = { edits: null, weekDays: null, moves: null, lightWeeks: null, shiftedWeeks: null, proposal: null, undo: null, reviewed: null, firstDay: null, left: null };

// layOut(plan): this week's `left` of the plan as it runs now (relaid in entrypoint.js), for the week it goes on with.
export async function applyRaceMove(env, a, meta, today, layOut = null) {
  const profile = await rawProfile(env);
  if (!profile?.eventDate) throw new Error(L('Hlavní závod nemáš nastavený.', 'You have no main race set.'));
  const row = await planRow(env, false), plan = row && await activePlan(env.DB, null);
  const template = plan && getTemplate(plan.templateId);
  let planBefore = null;
  if (template?.race && plan.raceDate === profile.eventDate) {
    const when = planStart(template, { today, raceDate: a.date });
    planBefore = { id: row.id, startDate: row.start_date, raceDate: row.race_date, state: row.state_json };
    const state = JSON.parse(row.state_json || '{}');
    for (const k of Object.keys(FRESH)) delete state[k];
    const left = when.startDate <= today ? await layOut?.(plan) || leftAtStart(when, today) : null;
    // The same start: the weeks behind stay as they were laid out.
    if (left || when.startDate === row.start_date) state.left = { ...(when.startDate === row.start_date ? plan.left : {}), ...left };
    await env.DB.prepare('UPDATE training_plans SET start_date = ?, race_date = ?, state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ?').bind(when.startDate, a.date, JSON.stringify(state), env.USER_ID, row.id).run();
  }
  const before = profile.eventDate;
  profile.eventDate = a.date;
  await saveProfile(env, profile);
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = await rememberChange(env, { kind: 'race_move', date: a.date, before, plan: planBefore, ...meta });
  return { status: 'ok', date: a.date, undo };
}

// Vrátit: the old date, and the plan as it was, while the card's date still stands.
export async function undoRaceMove(env, change, fail) {
  const profile = await rawProfile(env);
  if (profile?.eventDate !== change.date) throw fail(L('Datum závodu se od té změny upravilo, vrátit ho už nejde.', 'The race date has changed since, it can no longer be undone.'));
  if (change.plan) await env.DB.prepare("UPDATE training_plans SET start_date = ?, race_date = ?, state_json = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND id = ? AND status = 'active' AND race_date = ?").bind(change.plan.startDate, change.plan.raceDate, change.plan.state, env.USER_ID, change.plan.id, change.date).run();
  profile.eventDate = change.before;
  await saveProfile(env, profile);
  return { date: change.before };
}

// ---- Přidat do vybavení ----

export function checkEquipmentAdd(a, context = {}, reason) {
  const eq = context.equipment, id = String(a.stationId || '');
  if (!eq || !(context.equipmentStations || stationList()).some(s => s.id === id) || eq.stations.includes(id)) return [];
  return [{ type: 'equipment_add', stationId: id, stationName: stationName(id), placeName: eq.place, reason }];
}
export const equipmentAddSummary = a => L('Přidat do vybavení: ', 'Add to equipment: ') + a.stationName + ' (' + a.placeName + ')';

async function setStation(env, id, on) {
  const setup = await trainingSetup(env.DB), places = setup.places || [], place = places.find(p => p.id === setup.activePlace);
  if (!place) throw new Error(L('Nemáš vybrané místo na cvičení.', 'You have no place to train chosen.'));
  const has = place.stations.includes(id);
  if (has === on) return { place, changed: false };
  await updateTrainingSetup(env.DB, { places: places.map(p => p.id === place.id ? { ...p, stations: on ? [...p.stations, id] : p.stations.filter(s => s !== id) } : p), activePlace: place.id });
  return { place, changed: true };
}

export async function applyEquipmentAdd(env, a, meta) {
  const { place, changed } = await setStation(env, a.stationId, true);
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = changed ? await rememberChange(env, { kind: 'equipment_add', id: a.stationId, place: place.id, ...meta }) : null;
  return { status: 'ok', undo };
}

// Vrátit: the station off the same place again, while it is still the active one.
export async function undoEquipmentAdd(env, change, fail) {
  const setup = await trainingSetup(env.DB);
  if (setup.activePlace !== change.place) throw fail(L('Mezitím sis přepnul místo na cvičení, vrátit to už nejde.', 'You switched the place to train since, it can no longer be undone.'));
  await setStation(env, change.id, false);
  return { id: change.id };
}

// ---- Vypnout oznámení ----

// The iPhone's notifications by kind (Nastavení → Oznámení, Reminders.swift).
export const NOTIFY_KINDS = { morning: ['Ranní připravenost', 'Morning readiness'], bedtime: ['Do postele', 'Bedtime'], workout: ['Trénink v plánu', 'Planned workout'], water: ['Voda', 'Water'], meals: ['Jídla', 'Meals'], food: ['Zapsat den', 'Log the day'], weight: ['Vážení', 'Weigh-in'], week: ['Plán týdne', 'Week plan'] };
export function checkNotifyOff(a, context, reason) {
  const kind = String(a.notifyKind || '');
  return NOTIFY_KINDS[kind] ? [{ type: 'notify_off', notifyKind: kind, notifyName: L(...NOTIFY_KINDS[kind]), reason }] : [];
}
export const notifyOffSummary = a => L('Vypnout oznámení ', 'Turn off the notification ') + a.notifyName;

// The app switches it on the phone; the server keeps the Vrátit for the chat.
export async function applyNotifyOff(env, a, meta) {
  const { rememberChange } = await import('./activity-chat-edits.js');
  return { status: 'ok', notifyKind: a.notifyKind, undo: await rememberChange(env, { kind: 'notify_off', notifyKind: a.notifyKind, ...meta }) };
}

// ---- Venku nebo uvnitř ----

const INDOOR = /^Virtual|^Swim$/;
export function checkEnvironment(a, events, reason, today) {
  const event = events.get(String(a.eventId || '')), to = a.environment;
  if (!event || event.date < today || !String(a.eventId).startsWith('planned:') || !['indoor', 'outdoor'].includes(to)) return [];
  const type = String(event.type || '');
  if (!/ride|run|swim/i.test(type)) return [];
  const from = INDOOR.test(type) ? 'indoor' : 'outdoor';
  if (from === to) return [];
  return [{ type: 'environment', eventId: String(a.eventId), date: event.date, environment: to, fromEnvironment: from, activityName: String(event.name || '').slice(0, 80), reason }];
}
const PLACE = { indoor: ['uvnitř', 'indoors'], outdoor: ['venku', 'outdoors'] };
export const environmentSummary = a => (a.activityName ? a.activityName + ' ' : '') + L(...PLACE[a.environment]) + L(' místo ', ' instead of ') + L(...PLACE[a.fromEnvironment]) + ' (' + shortDate(a.date) + ')';

export async function applyEnvironment(env, a, meta, set = setPlannedEnvironment) {
  const done = await set(env, { eventId: a.eventId, environment: a.environment });
  const { rememberChange } = await import('./activity-chat-edits.js');
  return { ...done, undo: await rememberChange(env, { kind: 'environment', eventId: a.eventId, environment: a.environment, before: a.fromEnvironment, ...meta }) };
}
export async function undoEnvironment(env, change, set = setPlannedEnvironment) {
  const done = await set(env, { eventId: change.eventId, environment: change.before });
  return { eventId: change.eventId, environment: done.environment };
}

