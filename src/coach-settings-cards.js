// The coach's cards for what was only a link before (gaps 17 to 20 of the
// coach audit; Petr 2026-11-28 "Ano, podle návrhu" on the change cards), each
// as the app's own screen does it and each with Vrátit:
// - cycle_start "Začátek menstruace" as + in Cyklus (only with Cyklus on),
// - threshold "Změnit FTP / prahové tempo / CSS" as Nastavení → Zóny, sent on
//   to Intervals.icu (and Wahoo for FTP) as the Zóny screen sends it,
// - wahoo_send "Odeslat do Wahoo" as Odeslat in a planned workout's detail,
// - app_setting units, language or one notification on: switched by the app
//   (they live on the phone), the server keeps the Vrátit.
import { L } from './lang.js';
import { getCycleSettings, saveCycleDay } from './cycle-store.js';
import { getTrainingProfile, saveTrainingProfile } from './training-profile.js';
import { formatPace } from './training-zones.js';
import { NOTIFY_KINDS } from './coach-setup-cards.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const shift = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const shortDate = d => Number(d.slice(8)) + '. ' + Number(d.slice(5, 7)) + '.';
const remember = async (env, change) => (await import('./activity-chat-edits.js')).rememberChange(env, change);

// What the coach sees: Cyklus on or off, the thresholds in use and what is connected.
export async function settingsContext(env, thresholds = async () => null) {
  const [cycle, t] = await Promise.all([getCycleSettings(env.DB).catch(() => null), thresholds().catch(() => null)]);
  const { readWahooTokens } = await import('./wahoo.js');
  return {
    cycleOn: cycle?.enabled === true,
    thresholds: { ftp: Number(t?.ftp) || null, runThresholdPace: Number(t?.runThresholdPace) || null, swimCss: Number(t?.swimCss) || null },
    connected: { intervals: Boolean(env.INTERVALS_API_KEY), wahoo: Boolean(readWahooTokens(env)) }
  };
}

// Puts settingsContext into the coach's context without losing the full
// thresholds (zones, LTHR, max heart rate) the context already has: its
// three numbers only fill what is missing (audit K9).
export function withSettings(ctx, settings = {}) {
  const own = Object.fromEntries(Object.entries(settings.thresholds || {}).filter(([, v]) => v != null));
  const thresholds = ctx.thresholds || Object.keys(own).length ? { ...own, ...(ctx.thresholds || {}) } : ctx.thresholds;
  return Object.assign(ctx, settings, { thresholds });
}

// ---- Začátek menstruace ----

// Today or yesterday only: a date further back the coach asks about.
export function checkCycleStart(a, context = {}, reason, today) {
  const date = String(a.date || '');
  if (!context.cycleOn || !DAY.test(date) || (date !== today && date !== shift(today, -1))) return [];
  return [{ type: 'cycle_start', date, reason }];
}
export const cycleStartSummary = a => L('Začátek menstruace ', 'Period started ') + shortDate(a.date);

// Flow 2 (medium) on the day, as the Cyklus calendar logs a start; the rest of the day stays.
export async function applyCycleStart(env, a, meta) {
  if (!(await getCycleSettings(env.DB)).enabled) throw new Error(L('Sledování cyklu je vypnuté.', 'Cycle tracking is off.'));
  const before = (await env.DB.prepare('SELECT flow FROM cycle_days WHERE user_id=? AND date=?').bind(env.DB.userId, a.date).first().catch(() => null))?.flow ?? null;
  await saveCycleDay(env.DB, { date: a.date, flow: 2 });
  return { status: 'ok', date: a.date, undo: await remember(env, { kind: 'cycle_start', date: a.date, before, ...meta }) };
}
// Vrátit: the day's flow as it was (null when nothing was logged); symptoms and the pill stay.
export async function undoCycleStart(env, change) {
  await saveCycleDay(env.DB, { date: change.date, flow: change.before });
  return { date: change.date };
}

// ---- Prahy ----

// sport → the profile key, its range and how the card writes it.
const THRESHOLD = {
  ride: { key: 'ftp', min: 50, max: 600, text: v => v + ' W', name: ['FTP', 'FTP'] },
  run: { key: 'runThresholdPace', min: 150, max: 600, text: v => formatPace(v) + ' /km', name: ['Prahové tempo', 'Threshold pace'] },
  swim: { key: 'swimCss', min: 60, max: 240, text: v => formatPace(v) + ' /100 m', name: ['CSS', 'CSS'] }
};
export function checkThreshold(a, context = {}, reason) {
  const s = THRESHOLD[a.sport], value = Math.round(Number(a.amount));
  if (!s || !(value >= s.min && value <= s.max)) return [];
  const from = context.thresholds?.[s.key] ? Math.round(context.thresholds[s.key]) : null;
  if (from === value) return [];
  // More than 10 % off: the coach asks about a typo first (the prompt), no card.
  if (from && Math.abs(value - from) / from > .1) return [];
  const on = context.connected || {}, sentTo = [on.intervals && 'Intervals.icu', on.wahoo && a.sport === 'ride' && 'Wahoo'].filter(Boolean);
  return [{ type: 'threshold', sport: a.sport, amount: value, thresholdName: L(...s.name), thresholdValue: s.text(value), thresholdFrom: from ? s.text(from) : '', sentTo: sentTo.join(', '), reason }];
}
export const thresholdSummary = a => a.thresholdName + ' ' + a.thresholdValue + (a.thresholdFrom ? L(' místo ', ' instead of ') + a.thresholdFrom : '');

// Saved as Nastavení → Zóny saves it, then sent on; the card says what really arrived.
async function setThreshold(env, sport, value) {
  const s = THRESHOLD[sport];
  await saveTrainingProfile(env.DB, { ...await getTrainingProfile(env.DB), [s.key]: value }, { keys: [s.key] });
  const { athleteThresholds } = await import('./intervals-athlete.js');
  const t = await athleteThresholds(env);
  const sent = [];
  if (env.INTERVALS_API_KEY) {
    const { writeIntervalsZones } = await import('./intervals-zones.js');
    const r = await writeIntervalsZones(env, t).catch(() => null);
    if (r?.status === 'ok') sent.push('Intervals.icu');
  }
  if (sport === 'ride') {
    const { writeWahooZones, readWahooTokens } = await import('./wahoo.js');
    if (readWahooTokens(env)) { const r = await writeWahooZones(env, t).catch(() => null); if (r?.status === 'ok') sent.push('Wahoo'); }
  }
  return sent;
}

export async function applyThreshold(env, a, meta, set = setThreshold) {
  const { athleteThresholds } = await import('./intervals-athlete.js');
  const before = Math.round(Number((await athleteThresholds(env).catch(() => ({})))?.[THRESHOLD[a.sport].key])) || null;
  const sent = await set(env, a.sport, a.amount);
  const undo = before ? await remember(env, { kind: 'threshold', sport: a.sport, value: a.amount, before, ...meta }) : null;
  return { status: 'ok', sent, undo };
}
// Vrátit: the value it had, saved and sent the same way, while the card's value still stands.
export async function undoThreshold(env, change, fail, set = setThreshold) {
  const own = (await getTrainingProfile(env.DB))[THRESHOLD[change.sport].key];
  if (own != null && Math.round(own) !== change.value) throw fail(L('Práh se od té doby změnil, vrátit to už nejde.', 'The threshold has changed since, it can no longer be undone.'));
  return { sport: change.sport, sent: await set(env, change.sport, change.before) };
}

// ---- Odeslat do Wahoo ----

// A planned ride or run of the app's own (local-*), not past, with Wahoo connected.
export function checkWahooSend(a, events, context = {}, reason, today) {
  const event = events.get(String(a.eventId || ''));
  if (!context.connected?.wahoo || !event || event.date < today || !/^planned:local-/.test(String(a.eventId)) || !/^(Virtual)?(Ride|Run)$|^(Gravel|MountainBike)Ride$/i.test(String(event.type || ''))) return [];
  return [{ type: 'wahoo_send', eventId: String(a.eventId), date: event.date, activityName: String(event.name || '').slice(0, 80), reason }];
}
export const wahooSendSummary = a => L('Odeslat do Wahoo: ', 'Send to Wahoo: ') + (a.activityName ? a.activityName + ', ' : '') + shortDate(a.date);

export async function applyWahooSend(env, a, meta) {
  const { plannedDestinations, sendPlanned } = await import('./planned-send.js');
  const was = (await plannedDestinations(env, a.eventId)).destinations.find(d => d.id === 'wahoo');
  // Already there: nothing to send and nothing for Vrátit to take back.
  if (was?.status === 'sent') return { status: 'ok', already: true, undo: null };
  const done = await sendPlanned(env, { eventId: a.eventId, destination: 'wahoo' });
  if (!done.sent) throw new Error(done.message || L('Do Wahoo se to nepovedlo odeslat.', 'Couldn\'t send it to Wahoo.'));
  return { status: 'ok', undo: await remember(env, { kind: 'wahoo_send', eventId: a.eventId, ...meta }) };
}
// Vrátit: off Wahoo again, kept in Aurin and not sent again by itself.
export async function undoWahooSend(env, change, fail) {
  const { removeWahooWorkout } = await import('./wahoo.js');
  const done = await removeWahooWorkout(env, change.eventId);
  if (done.status === 'done') throw fail(L('Trénink už proběhl, z Wahoo se nesmaže.', 'The workout is done, it stays on Wahoo.'));
  if (done.status !== 'removed') throw fail(L('Z Wahoo se to teď nepovedlo smazat. Zkus to za chvíli.', 'Couldn\'t remove it from Wahoo. Try again in a moment.'));
  return { eventId: change.eventId };
}

// ---- Jednotky, jazyk, zapnout oznámení ----

const SETTINGS = { units_imperial: ['Jednotky: imperiální', 'Units: imperial'], units_metric: ['Jednotky: metrické', 'Units: metric'], language_en: ['Jazyk: angličtina', 'Language: English'], language_cs: ['Jazyk: čeština', 'Language: Czech'], notify_on: ['Zapnout oznámení', 'Turn on the notification'] };
export function checkAppSetting(a, context, reason) {
  const setting = String(a.setting || ''), kind = String(a.notifyKind || '');
  if (!SETTINGS[setting] || (setting === 'notify_on' && !NOTIFY_KINDS[kind])) return [];
  return [{ type: 'app_setting', setting, settingName: L(...SETTINGS[setting]), ...(setting === 'notify_on' ? { notifyKind: kind, notifyName: L(...NOTIFY_KINDS[kind]) } : {}), reason }];
}
export const appSettingSummary = a => a.settingName + (a.notifyName ? ' ' + a.notifyName : '');

// The app switches it on the phone; the server keeps the Vrátit for the chat.
export async function applyAppSetting(env, a, meta) {
  return { status: 'ok', setting: a.setting, notifyKind: a.notifyKind || '', undo: await remember(env, { kind: 'app_setting', setting: a.setting, notifyKind: a.notifyKind || '', ...meta }) };
}
