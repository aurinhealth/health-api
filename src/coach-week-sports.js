// The coach's "Odebrat z týdenního plánu" and "Zase navrhovat" cards (gap 10
// of the coach audit; Petr 2026-11-28 "Ano, podle návrhu"). The first takes a
// sport off one day of the week plan, that week only, the reverse of
// week_sport (week-planner.js). The second turns a sport back on that "nenavrhuj
// mi kolo" turned off (sport-choice.js), the switch of Settings → Sports.
// Vrátit undoes each, only while it still holds.
import { L } from './lang.js';

const PLANNER_SPORTS = ['ride', 'run', 'swim', 'gym'];

const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const NAMES = () => L({ ride: 'kolo', run: 'běh', swim: 'plavání', gym: 'posilovnu' }, { ride: 'ride', run: 'run', swim: 'swim', gym: 'gym' });
const kindOf = sport => sport === 'gym' ? 'strength' : sport;
const shortDate = date => date.slice(8, 10).replace(/^0/, '') + '. ' + date.slice(5, 7).replace(/^0/, '') + '.';

// A day from today to two weeks ahead.
export function checkWeekSportRemove(a, reason, today) {
  if (!PLANNER_SPORTS.includes(a.sport) || !/^\d{4}-\d{2}-\d{2}$/.test(String(a.date || '')) || a.date < today || a.date > addDays(today, 13)) return [];
  return [{ type: 'week_sport_remove', date: a.date, sport: a.sport, reason }];
}

// The sports turned off in Settings → Sports (the profile's sports), as the
// coach's context names them; none when the athlete never chose.
export const offSports = focus => Array.isArray(focus?.sports) ? PLANNER_SPORTS.filter(s => !focus.sports.includes(kindOf(s))) : [];

// Only a sport that is turned off now.
export function checkSportOn(a, context, reason) {
  if (!PLANNER_SPORTS.includes(a.sport) || !(context.offSports || []).includes(a.sport)) return [];
  return [{ type: 'sport_on', sport: a.sport, reason }];
}

export const weekSportRemoveSummary = a => L('Odebrat ' + NAMES()[a.sport] + ' z týdenního plánu na ', 'Remove the ' + NAMES()[a.sport] + ' from the week plan on ') + shortDate(a.date);
export const sportOnSummary = a => L('Zase navrhovat ' + NAMES()[a.sport], 'Suggest ' + NAMES()[a.sport] + ' again');

export async function applyWeekSportRemove(env, a, meta) {
  const { removeWeekSport } = await import('./week-planner.js');
  const prefs = await removeWeekSport(env.DB, a.date, a.sport);
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = await rememberChange(env, { kind: 'week_sport', date: a.date, sport: a.sport, ...meta });
  return { date: a.date, prefs, undo };
}

export async function applySportOn(env, a, meta) {
  const { saveSportChoice } = await import('./sport-choice.js');
  const done = await saveSportChoice(env.DB, env.USER_ID, kindOf(a.sport), true);
  const { rememberChange } = await import('./activity-chat-edits.js');
  const undo = done.changed ? await rememberChange(env, { kind: 'sport_choice', sport: a.sport, ...meta }) : null;
  return { sports: done.sports, ...(undo ? { undo } : {}) };
}

// Vrátit: the sport back on its day (not on a day that has passed), or off again.
export async function undoWeekSportsCard(env, change, fail) {
  if (change.kind === 'week_sport') {
    const { localToday } = await import('./user-time.js');
    if (change.date < localToday()) throw fail(L('Ten den už je pryč, změnu už vrátit nejde.', 'That day has passed, the change can no longer be undone.'));
    const { addWeekSport } = await import('./week-planner.js');
    return { date: change.date, prefs: await addWeekSport(env.DB, change.date, change.sport) };
  }
  const { saveSportChoice } = await import('./sport-choice.js');
  const done = await saveSportChoice(env.DB, env.USER_ID, kindOf(change.sport), false);
  return { sports: done.sports };
}
