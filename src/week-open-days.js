// A day and sport the athlete chose that got no workout: why, and what works
// instead (roadmap 64). The week plan shows it on its day, so a choice never
// disappears without a word. Numbers and rules only, no AI.
import { L } from './lang.js';
import { availabilityOn } from './training-availability.js';

// The shortest workout the generator makes (workouts/generate).
const SHORTEST = { ride: 30, run: 20, swim: 15, gym: 30 };
const NAMES = { ride: 'Kolo', run: 'Běh', swim: 'Plavání', gym: 'Posilovna' }, NAMES_EN = { ride: 'Ride', run: 'Run', swim: 'Swim', gym: 'Gym' };
const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const daysTo = (date, race) => race ? Math.round((Date.parse(race + 'T12:00:00Z') - Date.parse(date + 'T12:00:00Z')) / 86400000) : null;

// asked: the athlete's own days (not the ones the coach filled in); items and
// skipped: the week made from them; sessions: date -> [{ sport, minutes }] done
// or still planned. off, paused: sports; status: a state that stops the plan.
// caps: the most minutes per weekday (back after an illness); runRoom: running
// minutes the week still takes; runsOut: the runs left out for it; fit: the
// place of a workout and its length there.
export function openDays({ asked, start, today, items = [], skipped = [], sessions = {}, prefs, off = [], paused = [], status = null, race = null, caps = null, runRoom = Infinity, runsOut = [], fit = (date, sport, minutes) => ({ minutes }), hasPlan = false }) {
  const dates = Array.from({ length: 7 }, (_, i) => shift(start, i)), days = asked || [], given = [];
  // What a day holds: done, planned, made now, and what an open day before was offered there.
  const on = date => [...(sessions[date] || []), ...items.filter(x => x.date === date), ...given.filter(x => x.date === date)];
  const has = (date, sport) => on(date).filter(x => x.sport === sport).length;
  const free = (date, list = on(date)) => { const minutes = availabilityOn(prefs, date).minutes; return minutes == null ? Infinity : Math.max(0, minutes - list.reduce((n, x) => n + x.minutes, 0)); };
  // The most minutes of the sport the plan's own limits allow that day.
  const limit = (date, sport) => Math.min(caps?.[dates.indexOf(date)] ?? Infinity, sport === 'run' ? runRoom - given.filter(x => x.sport === 'run').reduce((n, x) => n + x.minutes, 0) : Infinity);
  const offer = (date, sport, minutes) => fit(date, sport, Math.floor(minutes / 5) * 5);
  const out = [];
  dates.forEach((date, i) => {
    if (date < today) return;
    for (const sport of new Set(days[i] || [])) {
      const made = (sessions[date] || []).concat(items.filter(x => x.date === date)).filter(x => x.sport === sport).length;
      if (made >= days[i].filter(s => s === sport).length) continue;
      const left = daysTo(date, race), skip = skipped.find(x => x.date === date && x.sport === sport), name = L(NAMES[sport], NAMES_EN[sport]);
      const say = (kind, reason, more = {}) => out.push({ date, sport, slot: skip?.slot ?? made, kind, reason, ...more });
      if (status) say('status', L('Plán je teď pozastavený.', 'Your plan is paused right now.'));
      else if (off.includes(sport)) say('off', L(`${name}: vypnuto v Nastavení.`, `${name} is off in Settings.`));
      else if (paused.includes(sport)) say('paused', L(`${name}: teď vynecháno.`, `${name} is paused for now.`));
      else if (left === 0 || (left === 1 && sport === 'gym')) say('race', left === 0 ? L('Je den závodu.', 'It is race day.') : L('Den před závodem je bez posilovny.', 'No gym the day before your race.'));
      else if (skip) {
        const room = Math.floor(free(date, on(date).filter(x => !given.includes(x)))), least = SHORTEST[sport], wish = Math.max(least, Number(skip.minutes) || least);
        // Not a rest day, a match, the race or the day before it, a day with the sport or two others already.
        const fits = dates.filter((d, j) => d !== date && d >= today && !(days[j] || []).includes(sport) && !has(d, sport) && new Set([...(days[j] || []), ...on(d).map(x => x.sport)]).size < 2
          && !(prefs?.events?.[j] || []).some(e => e.kind === 'match') && ![0, 1].includes(daysTo(d, race)) && Math.min(free(d), limit(d, sport)) >= least);
        const best = fits.sort((a, b) => Number(free(b) >= wish) - Number(free(a) >= wish) || on(a).length - on(b).length
          || Math.abs(daysTo(date, a)) - Math.abs(daysTo(date, b)) || a.localeCompare(b))[0];
        const move = best && { date: best, ...offer(best, sport, Math.min(free(best), limit(best, sport), wish)) };
        if (move) given.push({ date: best, sport, minutes: move.minutes });
        say('time', room >= least ? L(`Ten den zbývá jen ${room} min.`, `Only ${room} min left that day.`)
          : room >= 5 ? sport === 'gym' ? L(`Volných je jen ${room} min, posilovna potřebuje aspoň ${least}.`, `Only ${room} min free, a gym workout needs at least ${least}.`)
            : L(`Volných je jen ${room} min, ${name.toLowerCase()} potřebuje aspoň ${least}.`, `Only ${room} min free, a ${name.toLowerCase()} needs at least ${least}.`)
          : L('Ten den už nemáš volný čas.', 'You have no free time left that day.'), {
          // The shortest one asks for a little more time than the day has, never for much more.
          ...(room >= least / 2 && limit(date, sport) >= least ? { shorter: offer(date, sport, Math.max(least, Math.min(room, wish, limit(date, sport)))) } : {}), ...(move ? { move } : {})
        });
      } else if (sport === 'run' && runsOut.includes(date)) say('run_cap', L('Víc běhu by tento týden bylo moc rychlé zvýšení.', 'More running this week would be too big a step up.'));
      else say('plan', hasPlan ? L(`${name}: tvůj tréninkový plán ho na tento den nemá.`, `${name}: your training plan has none on this day.`) : L(`${name}: do plánu se tento den nevešlo.`, `${name} did not fit the plan on this day.`));
    }
  });
  return out;
}
