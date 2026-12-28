// The Sunday summary of the coach chat (redesign concept 09 page 7, AI-8,
// 2026-11-16, and the 5-step Sunday chat flow): the week's numbers, compared
// with the week before, by sport, what stood out (went well, missed patterns,
// sleep, coach note & next-step suggestion), all computed deterministically here
// from the rules' data, with a template headline. No AI: it costs nothing and
// arrives the same when the USD brake is used up ("arrive as usual", page 6).
// Activity names from other services stay out of text that goes to a model
// (summaryText), and the load stays in words only, never the numeric ratio.
import { L, isImperial, M_PER_MILE } from './lang.js';
import { shiftDate } from './dashboard-shared.js';
import { sportOf } from './adaptive-week.js';
import { compactActivity } from './coach-assistant.js';
import { isNap } from './sleep-sessions.js';
import { ensureAssistantChats } from './assistant-chats.js';
import { updateAthleteState } from './athlete-state.js';
// A distance and a pace gain in the reader's units (Training shows miles to an imperial reader too).
const distText = km => isImperial() ? `${Math.round(km / (M_PER_MILE / 1000) * 10) / 10} mi` : `${Math.round(km * 10) / 10} km`;
import { loadLevelLabel } from './workload-ratio.js';

export const SUMMARY_SPORTS = ['ride', 'run', 'swim', 'gym'];
// The week's sleep against the usual is worth a sentence from this difference.
const SLEEP_DIFF_MINUTES = 15;
const USUAL_SLEEP_DAYS = 28;
const MS_DAY = 86400000;

const done = d => (d?.daily?.training?.completed || []).filter(a => sportOf(a));
const planned = d => (d?.daily?.training?.planned || []).filter(p => String(p.id || '').startsWith('planned:') && sportOf(p) && !/nutrition|note/i.test(String(p.category || '')));
const minutesOf = a => Math.max(0, Math.round((Number(a.durationHours) || 0) * 60));
const hm = m => { const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ` ${r} min` : ''}` : `${r} min`; };
const capFirst = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const monIndex = date => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;

const WEEKDAY_NOM = () => L(
  ['neděle', 'pondělí', 'úterý', 'středa', 'čtvrtek', 'pátek', 'sobota'],
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
);
const WEEKDAY_ACC = () => L(
  ['neděli', 'pondělí', 'úterý', 'středu', 'čtvrtek', 'pátek', 'sobotu'],
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
);
const WEEKDAY_FROM = () => L(
  ['z neděle', 'z pondělí', 'z úterý', 'ze středy', 'ze čtvrtka', 'z pátku', 'ze soboty'],
  ['from Sunday', 'from Monday', 'from Tuesday', 'from Wednesday', 'from Thursday', 'from Friday', 'from Saturday']
);
const ON_DAY = () => L(
  ['v neděli', 'v pondělí', 'v úterý', 've středu', 've čtvrtek', 'v pátek', 'v sobotu'],
  ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
);
const SPORT_WORDS = () => L(
  { ride: 'kolo', run: 'běh', swim: 'plavání', gym: 'posilovna' },
  { ride: 'ride', run: 'run', swim: 'swim', gym: 'gym session' }
);
const SPORT_WITH = () => L(
  { ride: 'kolem', run: 'během', swim: 'plaváním', gym: 'posilovnou' },
  { ride: 'ride', run: 'run', swim: 'swim', gym: 'gym' }
);

function totals(days, gymSets = 0) {
  const sports = SUMMARY_SPORTS.map(sport => {
    const list = days.flatMap(done).filter(a => sportOf(a) === sport), plan = days.flatMap(planned).filter(p => sportOf(p) === sport);
    const km = sport === 'gym' ? null : list.reduce((n, a) => n + (compactActivity(a).distanceKm || 0), 0);
    return {
      sport,
      done: list.length,
      planned: plan.length,
      minutes: list.reduce((n, a) => n + minutesOf(a), 0),
      ...(km ? { km: Math.round(km * 10) / 10 } : {}),
      ...(sport === 'gym' && gymSets > 0 ? { sets: Math.round(gymSets) } : {})
    };
  });
  return { done: sports.reduce((n, s) => n + s.done, 0), planned: sports.reduce((n, s) => n + s.planned, 0), minutes: sports.reduce((n, s) => n + s.minutes, 0), sports };
}

// The planned sessions whose day has no done workout of their sport.
const openOf = days => days.flatMap(d => {
  const sports = new Set(done(d).map(sportOf));
  return planned(d).filter(p => !sports.has(sportOf(p))).map(p => ({ date: d.date, sport: sportOf(p), name: String(p.name || '').slice(0, 80) || null }));
});
// Today's session can still be done: only the days before count as missed.
const missedOf = (days, today) => openOf(days.filter(d => d.date < today));

const avg = list => list.length ? Math.round(list.reduce((n, x) => n + x, 0) / list.length) : null;
function sleepOf(sleep, start, end) {
  const nights = (Array.isArray(sleep) ? sleep : []).filter(s => s && !isNap(s) && Number(s.durationMin) > 0);
  const week = avg(nights.filter(s => s.date >= start && s.date <= end).map(s => Number(s.durationMin)));
  const usual = avg(nights.filter(s => s.date >= shiftDate(start, -USUAL_SLEEP_DAYS) && s.date < start).map(s => Number(s.durationMin)));
  if (week == null) return null;
  const diff = usual == null ? 0 : week - usual;
  const text = L(`Spal jsi v průměru ${hm(week)}`, `Sleep averaged ${hm(week)}`) + (usual == null || Math.abs(diff) < SLEEP_DIFF_MINUTES ? '.'
    : diff < 0 ? L(`, asi o ${hm(-diff)} méně než obvykle.`, `, about ${hm(-diff)} under your usual.`) : L(`, asi o ${hm(diff)} víc než obvykle.`, `, about ${hm(diff)} over your usual.`));
  return { averageMinutes: week, usualMinutes: usual, text };
}

// The share of the plan done: planned sessions minus the missed ones (an extra
// unplanned run does not make up a missed tempo run) and today's still to do.
function headline({ done: total, planned: of }, missed, waiting) {
  const n = of ? Math.max(0, of - missed - waiting) : total;
  if (!of) return n ? L(`Tento týden ${n} ${n === 1 ? 'trénink' : n < 5 ? 'tréninky' : 'tréninků'}.`, `${n} ${n === 1 ? 'workout' : 'workouts'} this week.`) : L('Tento týden bez tréninku.', 'No workouts this week.');
  if (waiting) return L(`Zatím hotovo ${n} z ${of} plánovaných tréninků.`, `${n} of ${of} planned workouts done so far.`);
  if (n >= of) return L('Všechny plánované tréninky hotové.', 'Every planned workout done.');
  if (n * 3 >= of * 2) return L(`Dobrý týden, hotovo ${n} z ${of} plánovaných tréninků.`, `Good week: ${n} of ${of} planned workouts done.`);
  return L(`Lehčí týden, než byl plán: hotovo ${n} z ${of}.`, `A lighter week than planned: ${n} of ${of} done.`);
}

function defaultTitle(sport, mins) {
  if (sport === 'run') return mins >= 70 ? L('Dlouhý běh', 'Long run') : L('Běh', 'Run');
  if (sport === 'ride') return mins >= 90 ? L('Dlouhá jízda', 'Long ride') : L('Jízda na kole', 'Ride');
  if (sport === 'swim') return L('Plavání', 'Swim');
  return L('Posilovna', 'Gym');
}

function ordinalRepeat(count, weekdayNom) {
  const names = ['podruhé', 'potřetí', 'počtvrté'];
  const enNames = ['second', 'third', 'fourth'];
  const csOrd = names[count - 2] || `${count}×`;
  const enOrd = enNames[count - 2] || `${count}th`;
  return L(`${capFirst(weekdayNom)}, ${csOrd} za poslední čtyři týdny`, `${weekdayNom}, the ${enOrd} ${weekdayNom} in four weeks`);
}

function buildStoodOut({ start, today, week, historyDays = [], missed = [], waiting = 0, prefs = null, gymSets = 0 }) {
  const daysBack = historyDays.length ? historyDays : week;
  // 1. Went well (up to 2 notable workouts from this week).
  const completed = week.flatMap(d => done(d).map(a => ({ date: d.date, raw: a, compact: compactActivity(a), sport: sportOf(a), minutes: minutesOf(a) })));
  const priorRuns = daysBack
    .filter(d => d?.date && d.date < start && d.date >= shiftDate(start, -28))
    .flatMap(d => done(d).filter(a => sportOf(a) === 'run').map(a => {
      const c = compactActivity(a), mins = minutesOf(a);
      const pace = c.distanceKm > 1 && mins > 10 ? (mins * 60) / c.distanceKm : null;
      return { date: d.date, km: c.distanceKm || 0, hr: c.averageHeartRate || null, pace };
    }))
    .filter(r => r.pace && r.hr);

  const wentWell = [];
  const runs = completed.filter(x => x.sport === 'run').sort((a, b) => (b.compact.distanceKm || 0) - (a.compact.distanceKm || 0) || b.minutes - a.minutes);
  const topRun = runs[0];
  if (topRun) {
    const km = topRun.compact.distanceKm || 0, hr = topRun.compact.averageHeartRate || null;
    const pace = km > 1 && topRun.minutes > 10 ? (topRun.minutes * 60) / km : null;
    let detail = [km ? distText(km) : null, topRun.minutes ? hm(topRun.minutes) : null].filter(Boolean).join(', ');
    if (pace && hr) {
      const match = priorRuns.find(p => Math.abs(p.hr - hr) <= 5 && p.km >= 4);
      if (match) {
        const diffSec = Math.round((match.pace - pace) * (isImperial() ? M_PER_MILE / 1000 : 1));
        if (diffSec >= 3) {
          const weeksAgo = Math.max(1, Math.round((Date.parse(topRun.date + 'T12:00:00Z') - Date.parse(match.date + 'T12:00:00Z')) / (7 * MS_DAY)));
          detail = `${distText(km)}, ` + (weeksAgo === 1
            ? L(`o ${diffSec} s/km rychlejší než minulý týden při stejném tepu`, `${diffSec} s per ${isImperial() ? 'mile' : 'km'} faster than last week at the same heart rate`)
            : L(`o ${diffSec} s/km rychlejší než před ${weeksAgo} týdny při stejném tepu`, `${diffSec} s per ${isImperial() ? 'mile' : 'km'} faster than ${weeksAgo} weeks ago at the same heart rate`));
        }
      }
    }
    wentWell.push({
      date: topRun.date,
      sport: 'run',
      title: topRun.raw?.name ? String(topRun.raw.name).slice(0, 60) : defaultTitle('run', topRun.minutes),
      detail: detail || hm(topRun.minutes)
    });
  }

  const ridesAndSwims = completed.filter(x => x.sport === 'ride' || x.sport === 'swim').sort((a, b) => b.minutes - a.minutes);
  const topEndurance = ridesAndSwims[0];
  if (topEndurance) {
    const km = topEndurance.compact.distanceKm || 0, dec = topEndurance.compact.decouplingPercent;
    const parts = [topEndurance.minutes ? hm(topEndurance.minutes) : null, km ? distText(km) : null].filter(Boolean);
    let detail = parts.join(', ');
    if (dec != null && Number.isFinite(Number(dec)) && Number(dec) <= 5 && topEndurance.minutes >= 60) {
      detail = `${hm(topEndurance.minutes)}, ` + L('druhá polovina stejně silná jako první', 'the last half as strong as the first');
    }
    wentWell.push({
      date: topEndurance.date,
      sport: topEndurance.sport,
      title: topEndurance.raw?.name ? String(topEndurance.raw.name).slice(0, 60) : defaultTitle(topEndurance.sport, topEndurance.minutes),
      detail: detail || hm(topEndurance.minutes)
    });
  }

  if (wentWell.length < 2) {
    const topGym = completed.filter(x => x.sport === 'gym').sort((a, b) => b.minutes - a.minutes)[0];
    if (topGym) {
      wentWell.push({
        date: topGym.date,
        sport: 'gym',
        title: topGym.raw?.name ? String(topGym.raw.name).slice(0, 60) : defaultTitle('gym', topGym.minutes),
        detail: [gymSets > 0 ? L(`${gymSets} sérií`, `${gymSets} sets`) : null, hm(topGym.minutes)].filter(Boolean).join(', ')
      });
    }
  }

  // 2. Missed sessions & 4-week recurring weekday check.
  const fourWeeks = daysBack.filter(d => d?.date && d.date >= shiftDate(start, -21) && d.date < today);
  const noms = WEEKDAY_NOM(), accs = WEEKDAY_ACC(), sportWith = SPORT_WITH();
  const missedItems = missed.map(m => {
    const wd = new Date(m.date + 'T12:00:00Z').getUTCDay();
    const sameWeekdayMissed = fourWeeks.filter(d => new Date(d.date + 'T12:00:00Z').getUTCDay() === wd).filter(d => {
      const doneSports = new Set(done(d).map(sportOf));
      return planned(d).some(p => sportOf(p) === m.sport && !doneSports.has(m.sport));
    }).length;
    const repeatCount = Math.max(1, sameWeekdayMissed);
    const weekdayName = noms[wd];
    return {
      date: m.date,
      sport: m.sport,
      title: m.name || defaultTitle(m.sport, 45),
      weekday: wd,
      weekdayName,
      repeatCount,
      pattern: repeatCount >= 2 ? ordinalRepeat(repeatCount, weekdayName) : capFirst(weekdayName)
    };
  });

  // 3. Coach note & suggestion.
  const recurring = missedItems.find(m => m.repeatCount >= 2) || null;
  let note = null;
  if (missedItems.length === 1) {
    note = L('Vynechaný trénink nedoháním. Jeden vynechaný trénink plán nemění.', "I won't make up the missed workout. One missed session does not change the plan.");
  } else if (missedItems.length > 1) {
    note = L('Vynechané tréninky nedoháníme. Důležitý je další týden v klidu.', "We won't make up missed sessions. What matters is keeping next week steady.");
  } else if (completed.length > 0 && !waiting) {
    note = L('Všechno podle plánu, tělo to zvládlo bez mezer.', 'Everything went to plan with no missed sessions.');
  }

  let suggestion;
  if (recurring) {
    const monFrom = monIndex(recurring.date);
    const weekDays = Array.isArray(prefs?.days) ? prefs.days : [];
    // Prefer an adjacent day (day before or day after) with another sport, especially gym or another endurance day.
    const candidates = [monFrom === 0 ? 6 : monFrom - 1, (monFrom + 1) % 7, ...[0, 1, 2, 3, 4, 5, 6].filter(i => i !== monFrom)];
    let targetMon = monFrom === 0 ? 6 : monFrom - 1;
    let targetSport = null;
    // A free day first (Petr 2026-12-10, mockup v2): the move then shifts one
    // session and leaves the rest of the week as it is. Only a week without a
    // free day swaps with another sport.
    const free = Array.isArray(prefs?.days) ? candidates.find(c => c !== monFrom && !(weekDays[c] || []).length) : undefined;
    if (free != null) targetMon = free;
    else for (const c of candidates) {
      if (c === monFrom) continue;
      const list = weekDays[c] || [];
      if (list.length) {
        const diffSport = list.find(s => s !== recurring.sport) || list[0];
        targetMon = c;
        targetSport = diffSport;
        break;
      }
    }
    const toUtDay = (targetMon + 1) % 7;
    const fromUtDay = recurring.weekday;
    const fromNom = noms[fromUtDay], fromAcc = accs[fromUtDay], fromPrep = WEEKDAY_FROM()[fromUtDay];
    const toAcc = accs[toUtDay], toNom = noms[toUtDay];
    const fromWord = L({ ride: 'kolo', run: 'běh', swim: 'plavání', gym: 'posilovnu' }[recurring.sport], recurring.sport === 'gym' ? 'gym' : recurring.sport);
    const toPhrase = targetSport ? L(`s ${sportWith[targetSport]}`, `with ${toNom}'s ${sportWith[targetSport]}`) : L(`na ${toAcc}`, `to ${toNom}`);
    const question = targetSport
      ? L(`Mám příští týden prohodit ${fromWord} (${fromNom}) ${toPhrase} (${toNom})?`, `Should I swap ${fromNom}'s ${fromWord} ${toPhrase} next week?`)
      : L(`Mám příští týden posunout ${fromWord} ${fromPrep} na ${toAcc}?`, `Should I move ${fromNom}'s ${fromWord} to ${toNom} next week?`);
    suggestion = {
      kind: 'swap_days',
      fromWeekday: monFrom,
      fromSport: recurring.sport,
      toWeekday: targetMon,
      toSport: targetSport,
      question,
      actions: [
        { id: 'swap', label: targetSport ? L('Prohodit je', 'Swap them') : L('Posunout', 'Move it') },
        { id: 'keep', label: L(`Nechat ${fromAcc}`, `Keep ${fromNom}`) }
      ]
    };
  } else {
    suggestion = {
      kind: 'continue',
      question: L('Chceš se podívat na návrh příštího týdne?', 'Want to look at the proposal for next week?'),
      actions: [{ id: 'next_week', label: L('Ukázat příští týden', 'Show next week') }]
    };
  }

  return { wentWell, missed: missedItems, note, suggestion, recurring };
}

// start: the week's Monday; days: /app/api/week days of this and the week
// before; sleep: the nights; load: loadBalance() of the week's end (words only,
// never the ratio, Petr 2026-11-16).
export function weekSummary({ start, today, days = [], sleep = [], load = null, historyDays = [], prefs = null, gymSets = 0, focus = null }) {
  const end = shiftDate(start, 6), last = today < end ? today : end;
  const week = days.filter(d => d?.date >= start && d.date <= last), before = days.filter(d => d?.date >= shiftDate(start, -7) && d.date < start);
  const now = totals(week, gymSets), was = before.length ? totals(before) : null, missed = missedOf(week, today);
  const waiting = openOf(week.filter(d => d.date === today)).length;
  const loadLabel = load?.level ? capFirst(loadLevelLabel(load.level)) : null;
  const stoodOut = buildStoodOut({ start, today, week, historyDays: historyDays.length ? historyDays : days, missed, waiting, prefs, gymSets });
  const subline = stoodOut.recurring
    ? L(`Jedna věc k úpravě: ${stoodOut.recurring.weekdayName}.`, `One thing to fix: ${stoodOut.recurring.weekdayName}.`)
    : focus?.event?.date && now.done > 0 && !missed.length && !waiting
      ? L(`Jdeš podle plánu na ${focus.event.date}.`, `You are on track for ${focus.event.date}.`)
      : null;

  return {
    start,
    end,
    headline: headline(now, missed.length, waiting),
    ...(subline ? { subline } : {}),
    workouts: { done: now.done, planned: now.planned, ...(was ? { was: { done: was.done, planned: was.planned } } : {}) },
    minutes: { total: now.minutes, ...(was ? { was: was.minutes } : {}) },
    sports: now.sports.filter(s => s.done || s.planned),
    missed,
    ...(load?.text ? { load: { state: load.state, level: load.level, ...(loadLabel ? { label: loadLabel } : {}), text: load.text } } : {}),
    sleep: sleepOf(sleep, start, last),
    stoodOut: {
      wentWell: stoodOut.wentWell,
      missed: stoodOut.missed,
      note: stoodOut.note,
      suggestion: stoodOut.suggestion
    },
    focusOptions: focusOptions({ recurring: stoodOut.recurring, sleep: sleepOf(sleep, start, last), load }),
    from: L('Z tvých tréninků a spánku tento týden', 'From your workouts and sleep this week')
  };
}

// "One focus for next week" (A2 mockup v2, Petr 2026-12-10): three short habits
// from what the week showed, the most telling first. Rules only, no AI; the
// athlete picks one (POST /app/api/coach/week-summary/focus) and the coach
// keeps it in mind during the week (athleteState.weekFocus).
export const FOCUS_IDS = ['keep_day', 'sleep_earlier', 'easy_easy', 'same_bedtime', 'fuel_before'];
export function focusOptions({ recurring = null, sleep = null, load = null } = {}) {
  const noms = WEEKDAY_NOM(), words = SPORT_WORDS();
  const texts = {
    keep_day: recurring ? L(`${capFirst(words[recurring.sport])} ${ON_DAY()[recurring.weekday]} podle plánu`, `${noms[recurring.weekday]}'s ${words[recurring.sport]} as planned`) : null,
    sleep_earlier: L('Do postele o 30 min dřív v pracovní dny', 'In bed 30 min earlier on work days'),
    easy_easy: L('Lehké tréninky opravdu lehce', 'Easy sessions truly easy'),
    same_bedtime: L('Každý večer stejná doba ulehnutí', 'The same bedtime every night'),
    fuel_before: L('Svačina se sacharidy před těžkým tréninkem', 'A carb snack before hard sessions')
  };
  const shortSleep = sleep?.usualMinutes != null && sleep.averageMinutes - sleep.usualMinutes <= -SLEEP_DIFF_MINUTES;
  const order = [
    recurring ? 'keep_day' : null,
    shortSleep ? 'sleep_earlier' : null,
    load?.level === 'above' || load?.level === 'wellAbove' ? 'easy_easy' : null,
    'easy_easy', 'same_bedtime', 'fuel_before'
  ].filter(Boolean);
  return [...new Set(order)].slice(0, 3).map(id => ({ id, text: texts[id] }));
}

// The week a summary is about: this one on Sunday, the one before on other days.
export const summaryWeek = (today, monday) => (new Date(today + 'T12:00:00Z').getUTCDay() === 0 ? monday : shiftDate(monday, -7));

// The Sunday message in the coach chat (concept 09 page 7, A2 mockup v2): from Sunday 19:00
// to the end of Monday, once a week (state.posted.week). Its text is the
// headline and the week's lines in words; the card's numbers come from
// /app/api/coach/week-summary. Activity names stay out of the text: the text
// goes to the model when the athlete answers, and names from other services
// are untrusted (AI-8).
export const SUMMARY_FROM_HOUR = 19;
export const summaryDue = (today, hour) => {
  const day = new Date(today + 'T12:00:00Z').getUTCDay();
  return (day === 0 && hour >= SUMMARY_FROM_HOUR) || day === 1;
};

export function summaryText(s) {
  const words = SPORT_WORDS(), days = ON_DAY();
  const missed = (s.missed || []).slice(0, 3).map(m => {
    const wd = new Date(m.date + 'T12:00:00Z').getUTCDay();
    return L(`${words[m.sport]} ${days[wd]}`, `the ${words[m.sport]} on ${days[wd]}`);
  });
  const lines = [
    s.subline || null,
    missed.length ? L(`Vynechané: ${missed.join(', ')}.`, `Missed: ${missed.join(', ')}.`) : null,
    s.sleep?.text || null,
    s.load?.text || null
  ].filter(Boolean);
  return [s.headline, lines.join(' ')].filter(Boolean).join('\n\n');
}

export async function postWeekSummary(db, summary, state) {
  if (!summary || state?.posted?.week?.key === summary.start) return null;
  await ensureAssistantChats(db);
  const chat = await db.prepare('INSERT INTO assistant_chats(user_id,title) VALUES(?,?) RETURNING id').bind(db.userId, L('Shrnutí týdne', 'Your week')).first();
  const text = summaryText(summary);
  const message = await db.prepare("INSERT INTO assistant_messages(chat_id,user_id,role,content) VALUES(?,?,'assistant',?) RETURNING id").bind(chat.id, db.userId, text).first();
  await updateAthleteState(db, { posted: { kind: 'week', key: summary.start, chatId: chat.id, messageId: message.id } });
  return { chatId: chat.id, messageId: message.id, text, start: summary.start };
}

// The chat posted before, for an athlete who has not seen it: asked for by "Open" on Today's
// card (`open`), or opened again within five minutes with nothing written in it, because the
// chat was closed before the summary showed. Null once the chat was deleted.
export async function weekPostAgain(db, week, open = false) {
  const chat = await db.prepare(`SELECT id, created_at>datetime('now','-5 minutes') AND NOT EXISTS
    (SELECT 1 FROM assistant_messages m WHERE m.user_id=assistant_chats.user_id AND m.chat_id=assistant_chats.id AND m.role='user') AS unseen
    FROM assistant_chats WHERE user_id=? AND id=?`).bind(db.userId, Number(week.chatId) || 0).first();
  return chat && (open || chat.unseen) ? { chatId: chat.id, messageId: week.messageId ?? null, start: week.key } : null;
}
