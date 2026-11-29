// The coach's "Zítra vstávání" and "Změnit typ aktivity" cards (gaps 6 and 7
// of the coach audit; Petr 2026-11-28 "Ano, podle návrhu"). "Zítra vstávám v
// 5" sets tonight's own wake time as Spánek's one-night choice does
// (profile.sleepTonight); the card shows the bedtime it moves to. "Ten běh
// byla chůze" changes a done activity's type as its detail does
// (activity-type.js changeActivityType); the card says what it does to the
// load. Vrátit puts each back.
import { L } from './lang.js';
import { changeActivityType, groupOfType, typeName, watchType, activityTypes } from './activity-type.js';
import { kcalTargets } from './activity-edits.js';

const isTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const minutesOf = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clock = m => { const x = ((m % 1440) + 1440) % 1440; return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
const shortClock = t => t.replace(/^0(\d)/, '$1');

// ---- Tonight's wake time ----

// context.tonight: Today's plan for tonight {date (the evening), bedtime, wake}.
// The time in bed stays as Today plans it, so the bedtime moves with the wake time.
export function checkSleepWake(a, context = {}, reason) {
  const tonight = context.tonight, wake = String(a.time || '');
  if (!tonight?.date || !isTime(tonight.bedtime) || !isTime(tonight.wake) || !isTime(wake) || wake === tonight.wake) return [];
  const m = minutesOf(wake);
  if (m < 180 || m > 720) return [];
  const inBed = ((minutesOf(tonight.wake) - minutesOf(tonight.bedtime)) % 1440 + 1440) % 1440;
  return [{ type: 'sleep_wake', date: tonight.date, time: wake, bedtime: clock(m - inBed), fromWake: tonight.wake, reason }];
}

export const sleepWakeSummary = a => L('Zítra vstávání v ', 'Wake up tomorrow at ') + shortClock(a.time) + L(', do postele ', ', bed at ') + shortClock(a.bedtime);

const PROFILE = 'SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1';
async function rawProfile(env) {
  const row = await env.DB.prepare(PROFILE).bind(env.USER_ID).first();
  try { return row ? JSON.parse(row.profile_json) || {} : null; } catch { return {}; }
}
const saveProfile = (env, profile) => env.DB.prepare('INSERT INTO dashboard_profile(user_id,id,profile_json) VALUES(?,1,?) ON CONFLICT(user_id,id) DO UPDATE SET profile_json=excluded.profile_json').bind(env.USER_ID, JSON.stringify(profile)).run();

// As Spánek → Jen dnes: the evening's wake time, its own sleep length kept.
export async function applySleepWake(env, a, meta) {
  const profile = await rawProfile(env);
  if (!profile) throw new Error(L('Nejdřív si nastav spánek v aplikaci.', 'Set up sleep in the app first.'));
  const before = profile.sleepTonight ?? null;
  const minutes = before?.date === a.date ? before.minutes ?? null : null;
  profile.sleepTonight = { date: a.date, minutes, wake: a.time };
  await saveProfile(env, profile);
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = await rememberChange(env, { kind: 'sleep_wake', date: a.date, wake: a.time, before, ...meta });
  return { status: 'ok', date: a.date, wake: a.time, undo };
}

// Vrátit: tonight's choice as it was, only while the card's wake time still stands.
export async function undoSleepWake(env, change, fail) {
  const profile = await rawProfile(env), now = profile?.sleepTonight;
  if (!now || now.date !== change.date || now.wake !== change.wake) throw fail(L('Vstávání se od té změny upravilo, vrátit ho už nejde.', 'The wake time has changed since, it can no longer be undone.'));
  if (change.before) profile.sleepTonight = change.before;
  else delete profile.sleepTonight;
  await saveProfile(env, profile);
  return { date: change.date, wake: change.before?.date === change.date ? change.before.wake || null : null };
}

// ---- A done activity's type ----

const LOAD = { run: ['běhu', 'running'], ride: ['kola', 'cycling'], swim: ['plavání', 'swimming'], strength: ['posilovny', 'gym'] };
const loadName = g => L(...LOAD[g]);
// What the change does to the load of a sport (by the types' groups).
export function loadText(from, to) {
  const a = groupOfType(from), b = groupOfType(to);
  if (a !== b && LOAD[a]) return L('Už se nepočítá do ', 'No longer counts as ') + loadName(a) + (LOAD[b] ? L(', nově do ', ', now as ') + loadName(b) : '');
  if (a !== b && LOAD[b]) return L('Nově se počítá do ', 'Now counts as ') + loadName(b);
  return L('Zátěž zůstává stejná', 'The load stays the same');
}

export function checkActivityType(a, context = {}, reason, validDay = () => false) {
  const activity = kcalTargets(context).get(String(a.activityId || ''));
  const to = activityTypes().find(t => t.type === String(a.otherType || ''))?.type;
  const from = activity ? watchType(activity.type) : null;
  if (!activity || !to || !from || from === to) return [];
  const name = [String(activity.name || activity.type || '').slice(0, 80), activity.start].filter(Boolean).join(' ');
  return [{ type: 'activity_type', activityId: String(activity.id), date: validDay(a.date) ? a.date : '', activityName: name, otherType: to, typeName: typeName(to), fromType: from, fromTypeName: typeName(from), loadText: loadText(from, to), reason }];
}

export const activityTypeSummary = a => L('Typ ', 'Type ') + a.typeName + L(' místo ', ' instead of ') + a.fromTypeName + (a.activityName ? ' (' + a.activityName + ')' : '');

async function setType(env, id, type) {
  const { googleToken } = await import('./index.js');
  return changeActivityType(env, { id, type }, { googleToken });
}

export async function applyActivityType(env, a, meta, set = setType) {
  const done = await set(env, a.activityId, a.otherType);
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = await rememberChange(env, { kind: 'activity_type', id: a.activityId, type: a.otherType, fromType: a.fromType, ...meta });
  return { ...done, undo };
}

// Vrátit: the type it had, set the same way (Intervals.icu too).
export async function undoActivityType(env, change, set = setType) {
  const done = await set(env, change.id, change.fromType);
  return { id: change.id, type: done.type };
}
