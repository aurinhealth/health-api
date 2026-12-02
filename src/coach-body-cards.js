// The coach's "Zapsat váhu" and "Zapsat do deníku" cards (gaps 3 and 4 of the
// coach audit; Petr 2026-11-28 "Ano, podle návrhu"). "Vážím 74,2" writes the
// day's weight as Tělo → Váha does (index.js appWeight: Aurin, Google Health,
// Intervals.icu); the card shows the last weight, and the coach asks first
// when the new one is more than 3 kg away (a typo such as 7,42). "Večer 2
// piva" answers an item the athlete's Deník already has (journal-store.js),
// never free text. Vrátit puts each back, only while it is still the card's.
import { L, num } from './lang.js';
import { unitText } from './journal-catalog.js';
import { getJournalSettings, pinnedItems, findItem, listJournalEntries, saveJournalEntry } from './journal-store.js';
import { intervalsFetch } from "./intervals-backoff.js";

const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const kgText = kg => num(kg, 1) + ' kg';
const isTime = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || ''));
const GOOGLE_POINT = /^users\/[^/]+\/dataTypes\/weight\/dataPoints\/[^/?#]+$/;
const GOOGLE_OPERATION = /^operations\/[^?#]+$/;

// ---- Weight ----

export function checkWeight(a, context = {}, reason, today) {
  const kg = Math.round(Number(a.kg) * 10) / 10;
  if (!Number.isFinite(kg) || kg < 30 || kg > 300) return [];
  const last = Number(context.lastWeight?.kg);
  return [{ type: 'weight', kg, date: today, ...(last >= 30 ? { lastKg: last, lastDate: context.lastWeight.date || null } : {}), reason }];
}

export const weightSummary = a => L('Zapsat váhu ', 'Log weight ') + kgText(a.kg) + (a.lastKg ? L(' (minule ', ' (last ') + kgText(a.lastKg) + ')' : '');

const manualWeight = (env, date) => env.DB.prepare("SELECT value_numeric FROM health_datapoints WHERE user_id = ? AND source_family = 'manual' AND data_type = 'weight' AND external_id = ?").bind(env.USER_ID, 'manual-weight:' + date).first();

// post({kg, date}) is Tělo → Váha's own write (index.js appWeight), its answer as JSON.
export async function applyWeight(env, a, meta, post) {
  const before = (await manualWeight(env, a.date))?.value_numeric ?? null;
  const done = await post({ kg: a.kg, date: a.date });
  if (done?.status !== 'ok') throw new Error(done?.message || L('Váhu se nepodařilo zapsat.', 'The weight could not be logged.'));
  const g = done.google || {}, google = [g.response?.name, g.name].find(n => GOOGLE_POINT.test(n || '') || GOOGLE_OPERATION.test(n || '')) || null;
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = await rememberChange(env, { kind: 'weight', date: a.date, kg: a.kg, before, google, intervals: done.intervals === 'ok', ...meta });
  return { status: 'ok', date: a.date, kg: a.kg, undo };
}

// The Google Health point the card wrote, gone there and from Aurin's copy of it.
async function deleteGoogleWeight(env, name, { fetchImpl, token }) {
  const auth = { Authorization: 'Bearer ' + await token(env), 'Content-Type': 'application/json', Accept: 'application/json' };
  if (GOOGLE_OPERATION.test(name)) {
    const op = await (await fetchImpl('https://health.googleapis.com/v4/' + name, { headers: auth })).json().catch(() => ({}));
    name = op?.response?.name;
    if (!GOOGLE_POINT.test(name || '')) return;
  }
  const response = await fetchImpl('https://health.googleapis.com/v4/users/me/dataTypes/weight/dataPoints:batchDelete', { method: 'POST', headers: auth, body: JSON.stringify({ names: [name] }) });
  if (!response.ok && response.status !== 404) throw new Error('Google Health weight delete HTTP ' + response.status);
  await env.DB.prepare("DELETE FROM health_datapoints WHERE user_id = ? AND data_type = 'weight' AND source_family NOT IN ('manual', 'intervals') AND external_id LIKE ?").bind(env.USER_ID, '%/dataPoints/' + name.split('/').pop()).run();
}

// Vrátit: the day's earlier weight written again everywhere, or the day without
// the card's weight: gone in Aurin, Google Health and Intervals.icu (-1 clears
// a wellness field there), so the hourly weight sync never brings it back.
export async function undoWeight(env, change, fail, { post, fetchImpl = intervalsFetch(env), token } = {}) {
  const now = (await manualWeight(env, change.date))?.value_numeric;
  if (now == null || Math.abs(Number(now) - change.kg) >= 0.05) throw fail(L('Váha se od té změny upravila, vrátit ji už nejde.', 'The weight has changed since, it can no longer be undone.'));
  if (change.google) await deleteGoogleWeight(env, change.google, { fetchImpl, token }).catch(error => console.error('Coach weight undo: Google', error.message));
  if (change.before != null) {
    const done = await post({ kg: change.before, date: change.date });
    if (done?.status !== 'ok') throw fail(done?.message || L('Váhu se nepodařilo vrátit.', 'The weight could not be put back.'));
    return { date: change.date, kg: change.before };
  }
  await env.DB.prepare("DELETE FROM health_datapoints WHERE user_id = ? AND source_family = 'manual' AND data_type = 'weight' AND external_id = ?").bind(env.USER_ID, 'manual-weight:' + change.date).run();
  if (change.intervals && env.INTERVALS_API_KEY) {
    const { intervalsAuthorization } = await import('./intervals-auth.js');
    await fetchImpl('https://intervals.icu/api/v1/athlete/0/wellness/' + change.date, { method: 'PUT', headers: { Authorization: intervalsAuthorization(env.INTERVALS_API_KEY), Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify({ id: change.date, weight: -1 }) })
      .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); })
      .catch(error => console.error('Coach weight undo: Intervals', error.message));
  }
  return { date: change.date, kg: null };
}

// ---- Deník ----

// The coach's list of the athlete's own Deník items (pinned, as Dnes shows
// them), without the ones never shown to AI or the sensitive ones unless shared.
export async function journalItemsForCoach(db) {
  const { NEVER_TO_AI, isSensitive } = await import('./journal-catalog.js');
  const settings = await getJournalSettings(db);
  if (!settings.enabled) return [];
  return pinnedItems(settings).filter(i => !NEVER_TO_AI.has(i.key) && (settings.shareSensitive || !isSensitive(i)))
    .map(i => ({ key: i.key, name: i.custom ? i.name : L(i.cs, i.en), type: i.type, ...(i.type === 'amount' ? { unit: unitText(i.unit, 5) } : {}) }));
}

// amount: yes/no 1 or 0, an amount 0 and up, the scale 1 to 5; time: a time item's clock time.
export function checkJournal(a, context = {}, reason, today) {
  const item = (context.journalItems || []).find(i => i.key === String(a.journalKey || ''));
  const date = a.date === addDays(today, -1) ? a.date : today, amount = Number(a.amount), time = isTime(a.time) ? a.time : null;
  if (!item) return [];
  const card = { type: 'journal', journalKey: item.key, journalName: item.name, itemType: item.type, date, reason };
  if (item.type === 'yesno') return amount === 0 || amount === 1 ? [{ ...card, amount }] : [];
  if (item.type === 'scale') return Number.isInteger(amount) && amount >= 1 && amount <= 5 ? [{ ...card, amount }] : [];
  if (item.type === 'time') return time ? [{ ...card, time }] : [];
  if (item.type === 'amount') return Number.isFinite(amount) && amount >= 0 && amount <= 10000 ? [{ ...card, amount, ...(time && amount > 0 ? { time } : {}) }] : [];
  return [];
}

export function journalValue(a) {
  if (a.itemType === 'yesno') return a.amount ? L('Ano', 'Yes') : L('Ne', 'No');
  if (a.itemType === 'scale') return a.amount + L(' z 5', ' of 5');
  if (a.itemType === 'time') return a.time;
  return num(a.amount, 1) + (a.time ? L(', do ', ', last ') + a.time : '');
}
export const journalSummary = (a, today = null) => L('Do deníku: ', 'Journal: ') + a.journalName + ' ' + journalValue(a) + (today && a.date !== today ? L(' (včera)', ' (yesterday)') : '');

const entryOf = async (db, date, key) => (await listJournalEntries(db, date, date)).find(e => e.key === key) || null;
const sameEntry = (x, y) => Boolean(x && y) && x.answer === y.answer && (x.amount ?? null) === (y.amount ?? null) && (x.time ?? null) === (y.time ?? null);

export async function applyJournal(env, a, meta) {
  const settings = await getJournalSettings(env.DB);
  if (!findItem(settings, a.journalKey)) throw new Error(L('Tahle položka v deníku už není.', 'This item is no longer in the journal.'));
  const before = await entryOf(env.DB, a.date, a.journalKey);
  const body = a.itemType === 'time' ? { answer: 1, time: a.time } : a.itemType === 'yesno' ? { answer: a.amount } : { answer: a.amount > 0 ? 1 : 0, amount: a.amount, ...(a.time ? { time: a.time } : {}) };
  const after = await saveJournalEntry(env.DB, settings, { date: a.date, key: a.journalKey, ...body });
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = await rememberChange(env, { kind: 'journal', date: a.date, key: a.journalKey, before, after, ...meta });
  return { status: 'ok', date: a.date, key: a.journalKey, undo };
}

// Vrátit: the day's answer as it was (or unanswered), only while the card's still stands.
export async function undoJournal(env, change, fail) {
  if (!sameEntry(await entryOf(env.DB, change.date, change.key), change.after)) throw fail(L('Zápis v deníku se od té změny upravil, vrátit ho už nejde.', 'The journal entry has changed since, it can no longer be undone.'));
  const settings = await getJournalSettings(env.DB), b = change.before;
  await saveJournalEntry(env.DB, settings, { date: change.date, key: change.key, ...(b ? { answer: b.answer, amount: b.amount, time: b.time, extra: b.extra } : { answer: null }) });
  return { date: change.date, key: change.key };
}
