// The coach's own proposal for next week on Sunday evening (Petr 2026-12-27, approved
// aurin-domov mockupy/navrh-tydne-kouc): made once, the same on Today's card and in the
// chat, from the rules and without AI. Here are its conditions and its words; the
// proposal itself is entrypoint.js sundayNextWeekProposal, the draft coach-sunday-week.js.
import { L } from './lang.js';
import { shiftDate } from './dashboard-shared.js';
import { sessionsOn, sportOf, usualSports } from './adaptive-week.js';
import { summaryDue } from './coach-week-summary.js';

const monIdx = date => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
const CARD_UNTIL_HOUR = 12;

// Today's card has it from Sunday 19:00 to Monday noon; in the chat it stays.
export const proposalCardDue = (today, hour) => summaryDue(today, hour) && !(monIdx(today) === 0 && hour >= CARD_UNTIL_HOUR);

// Only when the week can follow the athlete: the days chosen in Weekly plan or training
// in at least 3 of the last 6 weeks, and no gym in that week yet. Its other planned
// workouts are plannedIds, asked before anything is worked out.
export function proposalPossible({ prefs, history = [], days = [], start, today }) {
  if (days.some(d => d.date >= start && d.date <= shiftDate(start, 6) && sessionsOn(d).some(a => sportOf(a) === 'gym'))) return false;
  if ((prefs?.days || []).some(d => d.length)) return true;
  const weeks = new Set(), before = today < start ? today : start;
  for (const d of history) {
    const ago = Math.floor((Date.parse(before) - Date.parse(d.date)) / 864e5);
    if (ago > 0 && ago <= 42 && (d.daily?.training?.completed || []).some(sportOf)) weeks.add(Math.floor((ago - 1) / 7));
  }
  return weeks.size >= 3;
}

// The sessions that stand on their usual weekday, only when the habit decided the week:
// no days chosen in Weekly plan and at least half of the sessions.
export function usualSessions({ prefs, history = [], items = [], start, today }) {
  if ((prefs?.days || []).some(d => d.length)) return [];
  const usual = usualSports(history, today < start ? today : start);
  const kept = items.filter(x => usual[monIdx(x.date)].includes(x.sport));
  return kept.length >= 2 && kept.length * 2 >= items.length ? kept : [];
}

// "Here is next week, on the days you usually train. Your run is on Tuesday, the long
// ride is on Saturday. Nothing is saved yet."
export function proposalText({ usual = [], start, today }) {
  const saved = L('Zatím nic není uložené.', 'Nothing is saved yet.');
  const now = today >= start;
  if (!usual.length) return (now ? L('Tady je návrh na tento týden.', 'Here is this week.') : L('Tady je návrh na příští týden.', 'Here is next week.')) + ' ' + saved;
  const on = L(['v pondělí', 'v úterý', 've středu', 've čtvrtek', 'v pátek', 'v sobotu', 'v neděli'], ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
  const name = x => x.role === 'long'
    ? { ride: L('dlouhá jízda', 'long ride'), run: L('dlouhý běh', 'long run'), swim: L('delší plavání', 'long swim') }[x.sport]
    : { ride: L('jízda', 'ride'), run: L('běh', 'run'), swim: L('plavání', 'swim'), gym: L('posilovna', 'gym') }[x.sport];
  // Two different sports at most: the long session, then one of another sport.
  const long = usual.find(x => x.role === 'long') || usual[0];
  const other = usual.find(x => x.sport !== long.sport && x.sport !== 'gym') || usual.find(x => x.sport !== long.sport);
  const [a, b] = [long, other].filter(Boolean).sort((x, y) => x.date.localeCompare(y.date));
  const days = now ? L('Tady je návrh na tento týden ve dnech, kdy obvykle trénuješ.', 'Here is this week, on the days you usually train.')
    : L('Tady je návrh na příští týden ve dnech, kdy obvykle trénuješ.', 'Here is next week, on the days you usually train.');
  const first = L(`Máš v něm: ${name(a)} ${on[monIdx(a.date)]}`, `Your ${name(a)} is on ${on[monIdx(a.date)]}`);
  return `${days} ${first}${b ? L(`, ${name(b)} ${on[monIdx(b.date)]}`, `, the ${name(b)} on ${on[monIdx(b.date)]}`) : ''}. ${saved}`;
}

// Entries of the calendar that are no workout (as in app-calendar.js); any sport is one.
const NOT_WORKOUTS = /^(?:NOTE|HOLIDAY|SICK|INJURED|SET_EFTP|SET_FITNESS|FITNESS_DAYS|SEASON_START|TARGET|PLAN)$/i;
// The planned workouts of a week, one read.
// The proposal keeps their ids, so a workout added since is noticed before saving.
export async function plannedIds(db, start) {
  const rows = await db.prepare("SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate') ORDER BY external_id LIMIT 60")
    .bind(db.userId, start, shiftDate(start, 7)).all();
  const workout = r => { try { const e = JSON.parse(r.payload_json); return !NOT_WORKOUTS.test(e.category || '') && e.type !== 'Nutrition'; } catch { return false; } };
  return (rows.results || []).filter(workout).map(r => String(r.external_id));
}
export const addedSince = (made, now) => now.filter(id => !(made?.planned || []).includes(id));

// Said once before saving: what was added to the week or changed in the body since the
// proposal was made. Null = nothing to say, or it was said already.
export function beforeSaving(made, planned) {
  const added = addedSince(made, planned).filter(id => !(made.told || []).includes(id));
  const tired = made.strain != null && made.strainNow != null && made.strainNow > made.strain;
  if (!added.length && !tired) return null;
  // Saving takes only Aurin's own workouts off the days; one from Intervals.icu stays.
  const own = added.some(id => id.startsWith('planned:local-')), other = added.some(id => !id.startsWith('planned:local-'));
  const reply = [
    own ? L('Od návrhu ti v tomhle týdnu přibyl v Tréninku další trénink. Uložením ho nahradíš tímhle návrhem.', 'A workout was added to this week in Training since I made this. Saving replaces it with this proposal.') : null,
    other ? L('Od návrhu ti v tomhle týdnu přibyl trénink z Intervals.icu. Zůstane tam vedle tohohle návrhu.', 'A workout from Intervals.icu was added to this week since I made this. It stays next to this proposal.') : null,
    tired ? L('Tvoje tělo je na tom hůř, než když jsem návrh dělal. Zvaž lehčí týden.', 'Your body looks more tired than when I made this. Consider a lighter week.') : null,
    L('Pokud to tak chceš, klepni na Uložit znovu.', 'To go ahead, tap Save to Training again.')
  ].filter(Boolean).join(' ');
  return { reply, made: { ...made, told: [...(made.told || []), ...added], ...(tired ? { strain: made.strainNow } : {}) } };
}
