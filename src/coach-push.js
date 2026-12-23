// "Kouč se ozve sám": the coach's own push, at most one a local day, on until
// Settings → Oznámení → Kouč is turned off (Petr, 2026-10-14). It speaks up when
//   - the athlete flew to another time zone (3 hours or more),
//   - in the morning, several night values are outside the usual range (an
//     easier day fits), or several signs say recovery lags before a hard session today or tomorrow; then the
//     push offers "Vyměnit" (an easy session in its place) and "Nechat". The
//     morning push already said what to do today, so this one only offers the
//     swap, and never on a day the verdict calls hard (audit 2026-11-06, 25.1),
//   - in the evening before a long or hard session of any sport, or a key gym day.
// The phone answers the buttons through /app/api/coach/nudge (entrypoint.js).
import { L, plural } from './lang.js';
import { MIN_MINUTES } from './week-ai.js';
import { HARD_KINDS } from './session-intensity.js';

export const COACH_PUSH = 'coach';
// The phone's notification category with "Vyměnit" and "Nechat" (PushRegistration.swift).
export const COACH_SWAP_CATEGORY = 'COACH_SWAP';
export const COACH_FROM_HOUR = 7;
export const COACH_TO_HOUR = 21;
export const EVENING_FROM_HOUR = 17;
const MORNING_TO_HOUR = 11;
const ZONE_HOURS = 3;
const EASY_MINUTES = 60;
// The easy session offered in place of pre-race openers.
const OPENERS_EASY_MINUTES = 30;
// A long session: the night before it needs carbohydrates.
const LONG_MINUTES = { ride: 150, run: 90, swim: 60 };
// The sports a hard session can be swapped in (an easy one from the generator).
const SWAP_SPORTS = ['ride', 'run', 'swim'];
// A key gym day (Petr's answer to O23, 2026-11-06): heavy legs or the whole body.
export const KEY_GYM = /dolní|nohy|celé tělo|beine|unterkörper|jambes|bas du corps|piernas|tren inferior|ganzkörper|corps entier|cuerpo completo|lower body|\blegs?\b|full[ -]?body/i;

const round5 = m => Math.round(m / 5) * 5;
const shift = (day, days) => new Date(Date.parse(day + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
const KIND_NAME = () => ({ tempo: L('tempo', 'tempo'), sweet_spot: L('sweet spot', 'sweet spot'), threshold: L('práh', 'threshold'), vo2max: 'VO2max', long: L('dlouhý trénink', 'long session'), openers: L('předzávodní aktivaci', 'pre-race openers') });

// Nights in a row, up to `date`, shorter than six hours or 45 minutes under the
// two weeks before.
export function shortNights(sleep = [], date) {
  const nights = (Array.isArray(sleep) ? sleep : []).filter(s => s && s.nap !== true && Number(s.durationMin) > 0);
  const byDate = new Map(nights.map(s => [s.date, Number(s.durationMin)]));
  let count = 0;
  for (let d = date; byDate.has(d); d = shift(d, -1)) {
    const usual = nights.filter(s => s.date < d && s.date >= shift(d, -14)).map(s => Number(s.durationMin));
    const mean = usual.length ? usual.reduce((a, b) => a + b, 0) / usual.length : null;
    const minutes = byDate.get(d);
    if (!(minutes < 360 || (mean != null && minutes <= mean - 45))) break;
    count++;
  }
  return count;
}

// How many hours the athlete moved: the offset of the new zone minus the old one.
export function zoneShiftHours(fromOffsetMs, toOffsetMs) {
  return Math.round((toOffsetMs - fromOffsetMs) / 36e5);
}

// The first hard ride, run or swim of `days` among the upcoming sessions.
// Without one, today's pre-race openers longer than the short easy session
// that can stand in for them: the coach advised to ease the day before a race
// and the day had no button for it (Petr 2026-12-09).
export function hardSession(upcoming = [], days = []) {
  const swappable = u => days.includes(u.date) && SWAP_SPORTS.includes(u.sport);
  return (upcoming || []).find(u => swappable(u) && HARD_KINDS.has(u.kind))
    || (upcoming || []).find(u => swappable(u) && u.date === days[0] && u.kind === 'openers' && u.minutes > OPENERS_EASY_MINUTES) || null;
}

// "an easy 60 min ride" in the swap question, "Easy ride" on the card.
const easyIn = (sport, m) => sport === 'run' ? L(`lehký běh ${m} min`, `an easy ${m} min run`) : sport === 'swim' ? L(`lehké plavání ${m} min`, `an easy ${m} min swim`) : L(`lehkou jízdu ${m} min`, `an easy ${m} min ride`);
const easyName = sport => sport === 'run' ? L('Lehký běh', 'Easy run') : sport === 'swim' ? L('Lehké plavání', 'Easy swim') : L('Lehká jízda', 'Easy ride');

// An easy session of the same sport in place of the hard one (/app/api/coach/nudge "swap").
export function easierSwap(hard) {
  const minutes = Math.max(MIN_MINUTES[hard.sport], round5(Math.min(hard.kind === 'openers' ? OPENERS_EASY_MINUTES : EASY_MINUTES, hard.minutes || EASY_MINUTES)));
  const what = KIND_NAME()[hard.kind] || hard.name || L('trénink', 'session');
  return { eventId: hard.eventId, date: hard.date, sport: hard.sport, environment: hard.environment || 'outdoor', minutes, kind: 'endurance', name: hard.name || null, what, fromMinutes: hard.minutes || null, ...(hard.kind === 'openers' ? { openers: true } : {}) };
}

// The message for this moment, or null:
// {kind, title, body, swap?: {eventId, date, sport, environment, minutes, kind, name}}.
// zone: {shift, changed} from the time-zone check; easier: night-check.js easierDayCard;
// recovery: proactiveAdvice; upcoming: ride, run, swim and gym sessions [{eventId, date,
// sport, name, minutes, kind, environment, done}]; sleep: the nights; verdict:
// today's verdict key (day-verdict.js), as the morning push gave it; offBed: a
// night shift tonight (readiness.js noBedtime), so nothing about going to bed.
export function coachNudge({ date, hour, zone = null, easier = null, recovery = null, upcoming = [], sleep = [], morning = false, evening = false, verdict = null, offBed = false }) {
  if (hour < COACH_FROM_HOUR || hour >= COACH_TO_HOUR) return null;
  if (zone && Math.abs(zone.shift) >= ZONE_HOURS && zone.changed >= shift(date, -1)) {
    const h = Math.abs(zone.shift);
    return {
      kind: 'zone',
      title: L(`Jsi o ${h} ${plural(h, 'hodinu', 'hodiny', 'hodin')} jinde`, `Your clock moved by ${h} ${plural(h, '', '', '', 'hour', 'hours')}`),
      body: L('První dva dny ber tréninky lehce a spánek posouvej o hodinu denně.', 'Take the first two days easy and shift your sleep by an hour a day.')
    };
  }
  // One verdict a morning (Petr's answer to O21): the morning push says what to
  // do today; this push only offers the swap of a hard session and stays
  // silent when the verdict is "hard". Load and recovery only, never an
  // illness (Today audit 1, 12, D2). The night values swap today's session,
  // the recovery signs today's or tomorrow's.
  if (morning && hour < MORNING_TO_HOUR && verdict !== 'hard' && (easier || recovery)) {
    const hard = (easier && hardSession(upcoming, [date])) || (recovery && hardSession(upcoming, [date, shift(date, 1)]));
    if (hard) {
      const nights = shortNights(sleep, date), swap = easierSwap(hard);
      const word = ['', '', L('Dvě', 'Two'), L('Tři', 'Three'), L('Čtyři', 'Four')][Math.min(nights, 4)] || '';
      const today = hard.date === date, night = Boolean(easier && today);
      return {
        kind: night ? 'easier_day' : 'recovery',
        title: night ? easier.headline : nights >= 2 ? L(`${word} krátké noci za sebou`, `${word} short nights in a row`) : L('Tělo se ještě nezotavilo', "Your body hasn't recovered yet"),
        // Openers the day before a race stay openers when the generator says so: the offer names only the length.
        body: swap.openers ? L(`Dnešní ${swap.what} zkrátím na ${swap.minutes} min?`, `Shorten today's ${swap.what} to ${swap.minutes} min?`)
          : L(`${today ? 'Dnešní' : 'Zítřejší'} ${swap.what} vyměním za ${easyIn(hard.sport, swap.minutes)}?`, `Swap ${today ? "today's" : "tomorrow's"} ${swap.what} for ${easyIn(hard.sport, swap.minutes)}?`),
        swap
      };
    }
  }
  if (evening && hour >= EVENING_FROM_HOUR) {
    const tomorrow = shift(date, 1);
    const endurance = u => u.date === tomorrow && u.sport !== 'gym';
    const key = upcoming.find(u => endurance(u) && (u.kind === 'long' || (u.minutes || 0) >= (LONG_MINUTES[u.sport] || Infinity)))
      || upcoming.find(u => endurance(u) && HARD_KINDS.has(u.kind))
      || upcoming.find(u => u.date === tomorrow && u.sport === 'gym' && KEY_GYM.test(u.name || ''));
    if (key) {
      const gym = key.sport === 'gym', long = !gym && !HARD_KINDS.has(key.kind);
      // A session still to do today (audit 25.3): not "Dnes jen klid" before it.
      const later = upcoming.some(u => u.date === date && !u.done);
      return {
        kind: 'key_session',
        title: L('Zítra ', 'Tomorrow: ') + (key.name || KIND_NAME()[key.kind] || L('klíčový trénink', 'a key session')),
        body: long ? (later ? L('Po dnešním tréninku víc sacharidů k večeři.', 'After today\'s session, add carbohydrates to dinner.') : L('Dnes jen klid a víc sacharidů k večeři.', 'Keep today easy and add carbohydrates to dinner.'))
          : (later ? L('Dnešní trénink v klidu', 'Keep today\'s session easy') : L('Dnes jen klid', 'Keep today easy'))
            + (offBed ? (gym ? L(', ať máš na zítřejší posilovnu síly.', ', so you\'re strong for tomorrow\'s gym session.') : L(', ať zítřejší intervaly sednou.', ', so tomorrow\'s intervals go well.'))
            : gym ? L(' a do postele včas, ať máš na zítřejší posilovnu síly.', ' and get to bed on time, so you\'re strong for tomorrow\'s gym session.') : L(' a do postele včas, ať zítřejší intervaly sednou.', ' and get to bed on time, so tomorrow\'s intervals go well.'))
      };
    }
  }
  return null;
}

export const REST_DAY = () => L('Volno', 'Rest day');
// "Endurance, 60 min"; a name that already ends with its length is not given it twice (667 check: "60 min, 60 min").
const withMinutes = (name, minutes) => {
  const text = name || L('Trénink', 'Session');
  return !minutes || new RegExp('\\b' + minutes + ' ?min\\)?$').test(text) ? text : text + ', ' + minutes + ' min';
};
// On a day the coach calls a rest day, the athlete's own ride, run or swim
// still planned today gets the offer to take it off the day, with the same
// Swap and Keep as a swap (Petr 2026-12-09: the coach said to skip the session
// and the day had no button for it). Never a race; a plan from the
// Intervals.icu calendar stays there.
export function restDayOffer(upcoming = [], date) {
  const open = (upcoming || []).find(u => u.date === date && !u.done && !u.fixed && SWAP_SPORTS.includes(u.sport) && /^planned:local-/.test(String(u.eventId || ''))
    && (u.kind === 'openers' || !/\brace\b|závod|zavod|\btest\b/i.test(String(u.name || ''))));
  return open ? { eventId: open.eventId, date, sport: open.sport, name: open.name || null, fromMinutes: open.minutes || null, skip: true, title: L('Den na odpočinek', 'A day to recover') } : null;
}

// The swap the morning push offered, as a card on Today until it is answered:
// "VO2max, 75 min → Lehká jízda, 45 min" with Vyměnit and Nechat.
export function swapOffer(state = {}, date) {
  const n = state?.nudge;
  if (!n || n.status !== 'pending' || n.day !== date || !n.date || n.date < date) return null;
  const easy = easyName(n.sport);
  const from = withMinutes(n.name || n.what, n.fromMinutes);
  // A rest day's offer takes the session off the day (restDayOffer); shortened openers name only their length.
  const to = n.skip ? REST_DAY() : (n.openers ? L('Kratší verze', 'Shorter version') : easy) + ', ' + n.minutes + ' min';
  return { kind: 'swap', id: date + ':swap', headline: n.title || L('Tělo se ještě nezotavilo', "Your body hasn't recovered yet"), date: n.day, from, to };
}

// The plans the coach eased this morning (entrypoint.js easeTodayPlans), as a
// card on Today with "Vrátit původní" (/app/api/coach/eased) until the day ends.
export function easedCard(state = {}, date) {
  const e = state?.eased;
  if (!e || e.day !== date || e.status !== 'eased' || e.source === 'tired' || !e.items?.length || (state.dismissed || []).includes(date + ':eased')) return null;
  const item = e.items[0], named = withMinutes;
  return { kind: 'eased', id: date + ':eased', headline: e.source === 'skip' ? L('Dnešní trénink je zrušený', "Today's session is off") : L('Dnešní trénink jsem zlehčil', "I eased today's session"), date, from: named(item.fromName, item.fromMinutes), to: named(item.toName, item.toMinutes), message: item.why || null, count: e.items.length };
}

// The morning push about it: what changed, no health values.
export function easedPush(eased) {
  const item = eased.items[0];
  return {
    kind: 'eased',
    title: L('Dnešní trénink jsem zlehčil', "I eased today's session"),
    body: L(`Místo ${item.fromName || 'plánu'} dnes ${item.toName || 'lehčí trénink'}${item.toMinutes ? ', ' + item.toMinutes + ' min' : ''}, i v připojených aplikacích. Původní vrátíš na Dnes.`, `Instead of ${item.fromName || 'the plan'}, today is ${item.toName || 'an easier session'}${item.toMinutes ? ', ' + item.toMinutes + ' min' : ''}, in your connected apps too. You can restore the original on Today.`)
  };
}

// "Unavený" in the morning (Ranní otázka concept, 2026-11-16): the coach keeps
// the answer for the day and asks again about two hours before the next
// planned session, right away for a morning or untimed one: Better now, Go
// lighter, Keep plan. Then one line on what happened; nothing on a day without
// a session left. tired: the answer saved for the day {day, answer};
// sessions: Today's plan items; eased: the coach's lighter version (Undo);
// now: "HH:MM"; zone and target: the readiness zone and the strain band.
export const TIRED_ANSWERS = ['better', 'lighter', 'keep'];
const minus2h = t => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) - 120; return m < 0 ? '00:00' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
export function typicalWorkoutTime(history = [], date = '') {
  if (!Array.isArray(history) || !history.length) return null;
  const targetDow = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T12:00:00Z').getUTCDay() : -1;
  const sameDay = [], all = [];
  for (const a of history) {
    const raw = String(a?.start_date_local || a?.start || '');
    const m = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
    if (!m) continue;
    const mins = Number(m[2]) * 60 + Number(m[3]);
    if (mins < 240 || mins > 1380) continue; // ignore 00:00–04:00 synthetic timestamps
    all.push(mins);
    if (targetDow >= 0 && new Date(m[1] + 'T12:00:00Z').getUTCDay() === targetDow) sameDay.push(mins);
  }
  const pool = sameDay.length >= 2 ? sameDay : all;
  if (!pool.length) return null;
  pool.sort((a, b) => a - b);
  const med = pool[Math.floor(pool.length / 2)];
  const rounded = Math.round(med / 15) * 15;
  return String(Math.floor(rounded / 60)).padStart(2, '0') + ':' + String(rounded % 60).padStart(2, '0');
}
export function tiredCheck({ date, feeling, tired = null, sessions = [], eased = null, now = '12:00', zone = null, target = null, history = null }) {
  const answer = tired?.day === date && TIRED_ANSWERS.includes(tired.answer) ? tired.answer : null;
  if (feeling !== 'tired' && !answer) return null;
  const open = (sessions || []).filter(s => s?.kind === 'workout' && !s.done && (s.status || 'planned') === 'planned')
    .sort((a, b) => String(a.session?.time || '99').localeCompare(String(b.session?.time || '99')));
  const next = open[0], explicitTime = /^\d\d:\d\d$/.test(String(next?.session?.time || '')) ? next.session.time : null;
  const estimatedTime = !explicitTime && history ? typicalWorkoutTime(history, date) : null;
  const time = explicitTime || estimatedTime;
  const evening = time != null && time >= '17:00';
  const name = next?.title || L('Trénink', 'The session');
  // Only its own lighter version: a session taken off the day later (source 'skip') has its own card.
  if (answer === 'lighter' && eased?.day === date && eased.status === 'eased' && eased.source !== 'skip' && eased.items?.length) {
    const item = eased.items[0], band = target?.low != null && target?.high != null ? `${target.low} ${L('až', 'to')} ${target.high}` : null;
    return {
      state: 'done', answer,
      text: evening ? L('Hotovo, večer je lehčí trénink.', 'Done, tonight is a lighter session.') : L('Hotovo, dnešní trénink je lehčí.', "Done, today's session is lighter."),
      advice: band ? L(`Dnešní cíl zátěže je teď ${band}.`, `Today's strain target is now ${band}.`) : null,
      from: withMinutes(item.fromName, item.fromMinutes)
    };
  }
  if (answer === 'better') return { state: 'done', answer, text: L('To rád slyším.', 'Good to hear.'), advice: next ? L(`${name} podle plánu.`, `${name} as planned.`) : null };
  // Kept, or the lighter version taken back with Undo.
  if (answer) return { state: 'done', answer: 'keep', text: L('Plán zůstává.', 'The plan stays.'), advice: L('Když to půjde ztěžka, uber.', 'Ease off if it feels heavy.') };
  if (!next) return null;
  const ask = time && time >= '11:00' ? minus2h(time) : null;
  if (ask && now < ask) {
    return {
      state: 'wait', time,
      text: zone === 'green' ? L('Čísla vypadají dobře, ale cítíš se unavený.', 'Your numbers look ready, but you feel tired.') : L('Ráno ses cítil unavený.', 'You felt tired this morning.'),
      advice: explicitTime
        ? L(`Před tréninkem v ${explicitTime} se tě zeptám znovu.`, `I will check with you before the ${explicitTime} session.`)
        : L(`Před tréninkem (kolem ${time}) se tě zeptám znovu.`, `I will check with you before your session (around ${time}).`)
    };
  }
  return {
    state: 'ask', time, options: TIRED_ANSWERS,
    text: L('Ráno ses cítil unavený.', 'Earlier today you felt tired.'),
    advice: evening ? L('Pořád unavený? Večerní trénink můžu zlehčit.', 'Still tired? I can make tonight lighter.') : L('Pořád unavený? Dnešní trénink můžu zlehčit.', "Still tired? I can make today's session lighter.")
  };
}
