import { L, isImperial, num, plural } from './lang.js';
import { availabilityOn, parseTimeWindow } from './training-availability.js';
import { planWeekRoles, rolesAfterRace, roleTime, weekTargets, roleTss, ROLE_LABELS, ROLE_FOCUS, SHARE, weekLoadsBefore, weeklyRunCap, capRunVolume, weeklyRideCap, capRideLength, noviceSports, NOVICE_CTL, committedRunMinutes, isRunActivity, hrvWeekTrendDown, hrvSourceRows } from './week-planner.js';
import { timeZone } from "./user-time.js";
import { weatherKitConfigured, weatherKitWeek, weatherKitHours } from "./weatherkit.js";
import { triathlonSplit } from "./triathlon-split.js";
import { planSports, easeNovice, noviceLine } from "./training-plans.js";
import { openDays } from "./week-open-days.js";
import { pausedSports } from "./athlete-state.js";
import { isHardSession } from "./session-intensity.js";
import { returnDay, easyDaysAfterIllness, LONG_ILLNESS_EASY_DAYS, FIRST_DAY_MINUTES, EASY_DAY_MINUTES } from "./illness-return.js";

const shift = (date, n) => new Date(Date.parse(date + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const sportOf = a => /ride|bike|cycl/i.test(a.type || '') ? 'ride' : /run/i.test(a.type || '') ? 'run' : /swim/i.test(a.type || '') ? 'swim' : /weight|strength|gym/i.test(a.type || '') ? 'gym' : null;
export const sessionsOn = d => [...(d?.daily?.training?.completed || []), ...(d?.daily?.training?.planned || [])].filter(a => sportOf(a));
// "Vygenerovat plán" asks before it deletes the planned workouts ahead (review
// 2026-11-24 point 1): the proposal is built as if they were gone already, so
// a failed request leaves the week as it was.
export const withoutPlannedFrom = (week, today) => ({ ...week, days: (week?.days || []).map(d => d.date >= today && d.daily?.training?.planned?.length ? { ...d, daily: { ...d.daily, training: { ...d.daily.training, planned: [] } } } : d) });
// Generate for the days the athlete changed (Petr 2026-11-25): only their
// planned workouts count as gone, the rest of the week stays and counts in.
export const withoutPlannedOn = (week, dates) => { const on = new Set(dates); return { ...week, days: (week?.days || []).map(d => on.has(d.date) && d.daily?.training?.planned?.length ? { ...d, daily: { ...d.daily, training: { ...d.daily.training, planned: [] } } } : d) }; };
// Whether the changed days touch the workouts kept around them, so the app
// offers to recalculate the rest (triathlon coach 2026-11-25): a new key
// workout next to a kept hard day or right after a heavy leg gym (48 h between
// hard days), the week's only key workout gone, or the week's planned minutes
// down by more than 35 % or up by more than 25 % (and by 60 min at least).
// null when nothing fires; a beginner without a key workout gets no key rule.
const minutesOf = a => Number(a.minutes) || (Number(a.durationHours) || 0) * 60;
const heavyLegGym = a => sportOf(a) === 'gym' && /leg|lower|nohy|beine|unterkörper|jambes|bas du corps|piernas|tren inferior|squat|drep|dřep|deadlift|mrtv/i.test(String(a.name || '')) && minutesOf(a) >= 45;
const longSession = a => (sportOf(a) === 'ride' && minutesOf(a) >= 90) || (sportOf(a) === 'run' && minutesOf(a) >= 75);
const keySession = a => isHardSession(a) || longSession(a);
const keyItem = x => ['quality', 'long'].includes(x.role);
export function replanAffects({ week, items = [], dates = [], today }) {
  const on = new Set(dates), days = (week?.days || []).filter(d => d.date >= today);
  const byDate = new Map((week?.days || []).map(d => [d.date, d]));
  const planned = d => d?.daily?.training?.planned || [], done = d => d?.daily?.training?.completed || [];
  const kept = d => [...(on.has(d.date) ? [] : planned(d)), ...done(d)];
  const fresh = items.filter(x => on.has(x.date));
  for (const x of fresh.filter(keyItem)) for (const n of [-1, 1]) {
    const d = byDate.get(shift(x.date, n));
    if (d && d.date >= today && kept(d).some(a => isHardSession(a) || (n === -1 && heavyLegGym(a)))) return { kind: 'hard_in_a_row', dates: [shift(x.date, n), x.date].sort() };
  }
  const before = days.flatMap(d => [...planned(d), ...done(d)]);
  if (before.some(keySession) && !days.flatMap(kept).some(keySession) && !fresh.some(keyItem)) return { kind: 'key_lost', dates: [...on].sort() };
  const was = days.flatMap(planned).reduce((n, a) => n + minutesOf(a), 0);
  const now = days.flatMap(d => on.has(d.date) ? [] : planned(d)).reduce((n, a) => n + minutesOf(a), 0) + fresh.reduce((n, x) => n + (Number(x.minutes) || 0), 0);
  if (was > 0 && Math.abs(now - was) >= 60 && (now < was * 0.65 || now > was * 1.25)) return { kind: now < was ? 'volume_down' : 'volume_up', dates: [...on].sort() };
  return null;
}
// A first week from the athlete's own "hours a week now" (onboarding review
// point 10, triathlon coach 2026-11-10), only until the history gives an
// estimate: 80 % of the stated hours (at most 15), 2 to 5 easy sessions and
// first-week caps per session. The experience levels may replace it later.
const START_CAP = { run: 40, swim: 30, ride: 75, gym: 60 };
export function startWeek(weeklyHours) {
  const stated = Number(weeklyHours);
  if (!(stated >= 1)) return null;
  const hours = Math.min(15, stated * .8), count = Math.min(5, Math.max(2, Math.round(hours * .6 + 1)));
  const each = Math.round(hours * 60 / count / 5) * 5;
  return { count, minutes: Object.fromEntries(Object.entries(START_CAP).map(([sport, cap]) => [sport, Math.max(LEAST_MINUTES[sport], Math.min(cap, each))])) };
}
export function activityHistoryEstimate(history = [], reference, weeklyHours = null) {
  const recent = history.filter(d => d.date < reference && d.date >= shift(reference, -21));
  const activities = recent.reduce((n,d)=>n+(d.daily?.training?.completed||[]).filter(sportOf).length,0);
  const dates = recent.filter(d=>(d.daily?.training?.completed||[]).some(sportOf)).map(d=>d.date).sort();
  const days = dates.length ? Math.min(21,Math.max(1,(Date.parse(reference+'T12:00:00Z')-Date.parse(dates[0]+'T12:00:00Z'))/86400000)) : 0;
  const enough = days >= 14 && activities >= 4;
  const stated = enough ? null : startWeek(weeklyHours);
  const count = enough ? Math.min(14,Math.max(1,Math.round(activities/(days/7)))) : stated?.count ?? 3;
  const message = enough ? L('Odhad ', 'Estimate: ')+count+L(' aktivit týdně z ', ' activities a week from ')+activities+L(' dokončených aktivit za ', ' completed activities in ')+days+L(' dní.', ' days.')
    : (activities ? L('Historie je zatím krátká (', 'The history is still short (')+activities+L(' aktivit, ', ' activities, ')+days+L(' dní).', ' days).') : L('Zatím tu není historie dokončených aktivit.', 'There\'s no history of completed activities yet.'))+L(' Pro odhad potřebujeme alespoň 2 týdny a 4 aktivity. ', ' An estimate needs at least 2 weeks and 4 activities. ')
      +(stated ? L('Do té doby navrhneme podle toho, kolik teď trénuješ, a dostupného času ', 'Until then we\'ll suggest, based on how much you train now and your available time, ')+count+' '+plural(count,'aktivitu','aktivity','aktivit','activity','activities')+L(' týdně. ', ' a week. ') : L('Do té doby navrhneme nejvýše 3 aktivity týdně podle dostupného času. ', 'Until then we\'ll suggest at most 3 activities a week based on your available time. '))
      +L('Počet můžeš nastavit ručně.', 'You can set the number by hand.');
  return { status: enough ? 'ready' : activities ? 'short' : 'empty', activities, days, count, message };
}
// The day's best hours outside for a ride or a run: {start, end}, null when
// none fit, undefined when the forecast has no hours for the day.
const hourlyWindow = (sport, weather) => {
  if ((sport !== 'ride' && sport !== 'run') || !weather?.outdoors || typeof weather.outdoors !== 'object') return undefined;
  const w = weather.outdoors[sport];
  return w && Number.isInteger(w.start) && Number.isInteger(w.end) ? w : null;
};
export function environmentFor(date, sport, weather = null) {
  if (sport === 'gym') return { environment: 'indoor', reason: '' };
  // A swim is in the pool; open water only by the athlete's choice (openWaterSwim).
  if (sport === 'swim') return { environment: 'indoor', reason: L('Plavání je v bazénu.', 'Swims are in the pool.') };
  // With the forecast's hours (weatherkit.js outdoorWindow): 2+ dry daylight
  // hours keep the day outdoors, none send it indoors (concept Weather, item 14).
  const window = hourlyWindow(sport, weather);
  if (window !== undefined) return window
    ? { environment: 'outdoor', reason: L('Aspoň 2 suché hodiny za světla.', 'At least 2 dry hours in daylight.') }
    : { environment: 'indoor', reason: L('Za světla nejsou 2 suché hodiny v kuse.', 'No 2 dry hours in a row in daylight.') };
  const month = Number(date.slice(5, 7));
  const winter = [11, 12, 1, 2].includes(month);
  const poor = weather && (Number(weather.max) < (sport === 'ride' ? 8 : 0) || Number(weather.wind) >= (sport === 'ride' ? 35 : 50) || Number(weather.rain) >= 3 || Number(weather.rainProb) >= 70 || Number(weather.code) >= 95);
  // Winter rides follow the forecast too; only a winter day without one stays indoor (Petr 2026-11-06, audit O20).
  const indoor = poor || (sport === 'ride' && winter && !weather);
  return { environment: indoor ? 'indoor' : 'outdoor', reason: poor ? L('Předpověď nepřeje venkovnímu tréninku.', 'The forecast isn\'t good for training outdoors.') : indoor ? L('Předpověď na tento den ještě není; v zimě volím indoor kolo.', 'There\'s no forecast for this day yet; in winter I pick an indoor ride.') : weather ? L('Podle dostupné předpovědi.', 'Based on the available forecast.') : L('Předpověď není dostupná; volba vychází z ročního období.', 'No forecast is available; the choice is based on the season.') };
}
// Once a week in open water by the athlete's choice (Zóny → Plavání): "season"
// from May to September, "races" in the last 8 weeks before the main race.
export function openWaterDue(date, openWater, daysToRace = null) {
  if (openWater === 'season') return [5, 6, 7, 8, 9].includes(Number(date.slice(5, 7)));
  if (openWater === 'races') return daysToRace != null && daysToRace >= 0 && daysToRace <= 56;
  return false;
}
// The week's longest swim goes to open water when it is due, never on a poor-weather day
// or one whose place the athlete chose by hand.
export function withOpenWater(items, { start, openWater = null, daysToRace = null, weather = {} } = {}) {
  if (!openWaterDue(start, openWater, daysToRace)) return items;
  const openWaterOk = x => {
    if (x.sport !== 'swim' || x.chosenEnvironment || x.role === 'race' || x.role === 'test') return false;
    if (weather[x.date] && environmentFor(x.date, 'run', weather[x.date]).environment === 'indoor') return false;
    const fam = String(x.plan?.family || x.family || '');
    if (fam && /^swim-(css|speed|sprint|technique|first)/.test(fam)) return false;
    if (!fam && x.role === 'quality') return false;
    return true;
  };
  const swim = items.filter(openWaterOk).sort((a, b) => (b.role === 'long') - (a.role === 'long') || b.minutes - a.minutes || a.date.localeCompare(b.date))[0];
  return swim ? items.map(x => x === swim ? { ...x, environment: 'outdoor', openWater: true, reason: L('Jednou týdně volná voda. Nikdy neplav sám, vezmi si výraznou čepici a bójku.', 'Open water once a week. Never swim alone; wear a bright cap and take a tow float.') } : x) : items;
}
// The reason for one day's place in the weather's detail: what decided it,
// with its number and its limit ("High of 7°, below your 8° minimum.", "Dry, high of 14°.").
export function weatherReason(date, sport, weather) {
  const e = environmentFor(date, sport, weather);
  if (!weather) return e.reason;
  const n = v => Number.isFinite(Number(v)) && v !== null ? Math.round(Number(v)) : null;
  const max = n(weather.max), wind = n(weather.wind), chance = n(weather.rainProb), rain = Number(weather.rain);
  // The limits stay metric; an imperial reader sees °F, mph and inches.
  const imperial = isImperial();
  const deg = max == null ? null : imperial ? Math.round(Number(weather.max) * 9 / 5 + 32) + '°F' : max + '°';
  const windText = wind == null ? null : imperial ? Math.round(Number(weather.wind) / 1.609344) + ' mph' : wind + ' km/h';
  const rainText = !Number.isFinite(rain) ? null : imperial ? num(rain / 25.4, 2) + ' in' : num(rain, 1) + ' mm';
  const ride = sport === 'ride', minDeg = ride ? 8 : 0, maxWind = ride ? 35 : 50;
  const minText = imperial ? Math.round(minDeg * 9 / 5 + 32) + '°F' : minDeg + '°';
  const maxWindText = imperial ? Math.round(maxWind / 1.609344) + ' mph' : maxWind + ' km/h';
  const maxRainText = imperial ? num(3 / 25.4, 2) + ' in' : '3 mm';
  // With the hours, a dry window outweighs the day's totals (concept Weather).
  const window = hourlyWindow(sport, weather);
  if (window && (max == null || (chance ?? 0) < 30 && !(rain >= 3))) return max == null ? e.reason : L('Sucho, nejvýš ' + deg + '.', 'Dry, high of ' + deg + '.');
  if (window) return L('Aspoň 2 suché hodiny za světla, nejvýš ' + deg + '.', '2+ dry hours in daylight, high of ' + deg + '.');
  // "High of 7°, below your 8° minimum" (concept Weather): the number and the limit.
  if (Number(weather.code) >= 95) return L('Hlásí bouřky.', 'Storms are forecast.');
  if (max != null && max < minDeg) return L('Nejvýš ' + deg + ', pod tvým minimem ' + minText + '.', 'High of ' + deg + ', below your ' + minText + ' minimum.');
  if (wind != null && wind >= maxWind) return L('Vítr až ' + windText + ', nad tvým limitem ' + maxWindText + '.', 'Wind up to ' + windText + ', above your ' + maxWindText + ' limit.');
  if (rainText != null && rain >= 3) return L('Naprší ' + rainText + ', nad tvým limitem ' + maxRainText + '.', rainText + ' of rain, above your ' + maxRainText + ' limit.');
  if (chance != null && chance >= 70) return L('Déšť na ' + chance + ' %, nad tvým limitem 70 %.', chance + ' % chance of rain, above your 70 % limit.');
  if (e.environment === 'indoor') return e.reason;
  if (max == null) return e.reason;
  return chance != null && chance >= 30 ? L('Nejvýš ' + deg + ', déšť na ' + chance + ' %.', 'High of ' + deg + ', ' + chance + ' % chance of rain.') : L('Sucho, nejvýš ' + deg + '.', 'Dry, high of ' + deg + '.');
}
// Weather is fetched on the server as well as in the calendar. Client data is
// never the authority for training or health constraints. With the WeatherKit
// key (env) it comes from Apple Weather (weatherkit.js), else from Open-Meteo.
export async function weekWeather(location, start, env = null) {
  if (!location) return {};
  const end = shift(start, 6);
  try {
    if (weatherKitConfigured(env)) return await weatherKitWeek(env, location, start);
    const query = new URLSearchParams({ latitude: location.latitude, longitude: location.longitude, daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max', timezone: timeZone(), start_date: start, end_date: end });
    const r = await fetch('https://api.open-meteo.com/v1/forecast?' + query, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return {};
    const { daily: d } = await r.json();
    return Object.fromEntries((d?.time || []).map((date, i) => [date, { code: d.weather_code?.[i], max: d.temperature_2m_max?.[i], min: d.temperature_2m_min?.[i], wind: d.wind_speed_10m_max?.[i], rain: d.precipitation_sum?.[i], rainProb: d.precipitation_probability_max?.[i] }]));
  } catch { return {}; }
}
// A few hours of one day (8, 11, 14, 17 and 20 h) for the weather card on Today.
export const DAY_HOURS = [8, 11, 14, 17, 20];
export function pickHours(hourly, date) {
  const out = [];
  for (const h of DAY_HOURS) {
    const i = (hourly?.time || []).indexOf(date + 'T' + String(h).padStart(2, '0') + ':00');
    const t = Number(hourly?.temperature_2m?.[i]);
    if (i >= 0 && Number.isFinite(t)) out.push({ hour: h, temp: Math.round(t), code: Number.isFinite(Number(hourly.weather_code?.[i])) ? Number(hourly.weather_code[i]) : null });
  }
  return out;
}
export async function dayHours(location, date, env = null) {
  if (!location) return [];
  if (weatherKitConfigured(env)) return pickHours(await weatherKitHours(env, location, date), date);
  const query = new URLSearchParams({ latitude: location.latitude, longitude: location.longitude, hourly: 'temperature_2m,weather_code', timezone: timeZone(), start_date: date, end_date: date });
  const r = await fetch('https://api.open-meteo.com/v1/forecast?' + query, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error('no forecast');
  return pickHours((await r.json()).hourly, date);
}
// Indoor is shorter and so easier: no one should sit three hours on a
// trainer. Rides take 70 % of the outdoor length (at most 90 min), treadmill
// runs 80 % (at most 60 min); the intensity of the role stays.
export const INDOOR_LIMITS = { ride: { share: .7, max: 90, min: 30 }, run: { share: .8, max: 60, min: 20 } };
export function indoorMinutes(sport, minutes) {
  const rule = INDOOR_LIMITS[sport];
  return rule ? Math.max(rule.min, Math.min(rule.max, Math.round(minutes * rule.share / 5) * 5)) : minutes;
}
export const indoorCut = (sport, minutes, outside) => (sport === 'run' ? L('Běh uvnitř: ', 'Indoor run: ') : L('Kolo uvnitř: ', 'Indoor ride: ')) + minutes + L(' min místo ', ' min instead of ') + outside + L(' min venku.', ' min outside.');
// A week too light to keep the fitness (CTL × 7) although there is time: the easy and the long
// sessions of the athlete's own days get longer, up to the free time, the ride and run caps and
// the longest indoor session. Null when the week holds it, may be light (recovery, taper) or has
// no room for at least a tenth more. The key sessions, the swims and lengths chosen by hand stay.
// Rested: the form is fresh or neutral, not only above zero (a week that holds the fitness ends just under it).
export const RESTED_TSB = -5;
// Days off for an illness freshen the form too: no longer week in the two weeks after one.
export const recentlyIll = (state, day) => Boolean(state?.recoveredAt) && shift(String(state.recoveredAt).slice(0, 10), 14) > day;
const HOLD_BELOW = .9, HOLD_GAIN = .1, HOLD_ROLES = ['endurance', 'long'];
// What the library's rides really give of the week's estimate (scripts/simulate-athletes.mjs, 100 athletes, 12 weeks); runs and swims match it.
const RIDE_GIVES = { recovery: .8, endurance: .82, long: .9, quality: .78 };
// The session, not the day: one the athlete moved keeps the key of the day it came from.
export const holdKey = x => (x.plan?.movedFrom || x.date) + '|' + x.sport + '|' + (x.slot || 0);
export function holdWeek(targets, prefs, days = []) {
  const goal = Number(targets?.base) || 0;
  if (targets?.status !== 'ok' || targets.recovery || targets.rampHold || goal < NOVICE_CTL * 7) return null;
  const items = targets.items.map(x => ({ ...x })), real = x => (Number(x.tss) || 0) * (x.sport === 'ride' ? RIDE_GIVES[x.role] || 1 : 1), sum = list => list.reduce((n, x) => n + real(x), 0), from = Math.round((targets.committed || 0) + sum(items));
  if (from >= goal * HOLD_BELOW || items.some(x => x.role === 'race' || x.plan?.kind === 'race')) return null;
  const runs = items.filter(x => x.sport === 'run').reduce((n, x) => n + x.minutes, 0), cap = targets.runCap, committed = cap?.committed || 0;
  // Running grows by at most a tenth over the last weeks, also for those without a weekly cap.
  let runRoom = cap ? Math.max(0, Math.min(cap.cap ?? Infinity, cap.base * 1.1) - committed - runs) : 0;
  const longest = sport => Math.max(0, ...items.filter(x => x.sport === sport && x.role === 'long').map(x => x.minutes));
  const limitOf = x => {
    if (x.chosenMinutes || x.brick || x.maxMinutes != null || !['ride', 'run'].includes(x.sport) || !HOLD_ROLES.includes(x.role) || ['quality', 'test'].includes(x.plan?.kind)) return 0;
    const free = availabilityOn(prefs, x.date).minutes, others = items.filter(y => y !== x && y.date === x.date).reduce((n, y) => n + y.minutes, 0) + sessionsOn(days.find(d => d.date === x.date)).reduce((n, a) => n + (Number(a.durationHours) || 0) * 60, 0);
    const single = (x.sport === 'ride' ? targets.rideCap?.single : cap?.single) || Infinity, inside = x.environment === 'indoor' ? INDOOR_LIMITS[x.sport].max : Infinity;
    // An easy session stays an easy day: at most two hours, and never longer than the week's long one.
    return Math.min(free == null ? Infinity : free - others, single, inside, x.role === 'long' ? 300 : Math.min(120, longest(x.sport) || 120));
  };
  const gives = new Map(items.map(x => [x, real(x) / x.minutes])), start = new Map(items.map(x => [x, x.minutes]));
  let total = from, added = 0;
  while (total < goal) {
    // The one stretched least so far goes first, so no session carries it all.
    const x = items.filter(y => y.minutes + 5 <= limitOf(y) && (y.sport !== 'run' || runRoom >= 5)).sort((a, b) => a.minutes / start.get(a) - b.minutes / start.get(b))[0];
    if (!x) break;
    x.minutes += 5; added += 5; total += 5 * gives.get(x);
    if (x.sport === 'run') runRoom -= 5;
  }
  if (total - from < from * HOLD_GAIN) return null;
  const sessions = Object.fromEntries(items.filter(x => x.minutes > start.get(x)).map(x => [holdKey(x), x.minutes]));
  return { from, to: Math.round(total), goal, minutes: added, sessions, targets: withHeld(targets, sessions, prefs) };
}
// The week with the lengths the athlete took on Monday (`sessions`: { "date|sport|slot": minutes },
// holdWeek), the same every day of the week. A length changed since by hand stays, and so does a key session.
export function withHeld(targets, sessions, prefs, edits = null) {
  if (!sessions || targets?.recovery || !targets?.items) return targets;
  // Running stays inside the weekly cap as it is now.
  const cap = targets.runCap;
  let runRoom = cap?.cap == null ? Infinity : Math.max(0, cap.cap - (cap.committed || 0) - targets.items.filter(x => x.sport === 'run').reduce((n, x) => n + x.minutes, 0));
  return { ...targets, items: targets.items.map(x => {
    const free = availabilityOn(prefs, x.date).minutes, others = targets.items.filter(y => y !== x && y.date === x.date).reduce((n, y) => n + y.minutes, 0);
    const minutes = Math.min(Number(sessions[holdKey(x)]) || 0, free == null ? Infinity : free - others, x.environment === 'indoor' ? INDOOR_LIMITS[x.sport]?.max ?? Infinity : Infinity, x.sport === 'run' ? x.minutes + Math.floor(runRoom / 5) * 5 : Infinity);
    if (!(minutes > x.minutes) || x.chosenMinutes || Number(edits?.[x.date]?.minutes) > 0 || edits?.[x.date]?.easy || !HOLD_ROLES.includes(x.role) || ['quality', 'test', 'race'].includes(x.plan?.kind)) return x;
    if (x.sport === 'run') runRoom -= minutes - x.minutes;
    const { outdoorMinutes, planMinutes: _planMinutes, ...rest } = x, was = outdoorMinutes ? indoorCut(x.sport, x.minutes, outdoorMinutes) : null, cut = outdoorMinutes > minutes ? indoorCut(x.sport, minutes, outdoorMinutes) : '';
    return { ...rest, minutes, tss: Math.round(x.tss * minutes / x.minutes), ...(cut ? { outdoorMinutes } : {}), ...(was && x.reason ? { reason: x.reason.replace(was, cut).trim() } : {}) };
  }) };
}
const weekdayOf = date => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
// Without fitness data: the open chips as long as the sport's usual session in
// the last 21 days (the median), else 30 min of running or swimming and 60 of
// riding or the gym. A beginner's swim is not an hour at once (audit 22.8).
const ESTIMATED_MINUTES = { run: 30, swim: 30, ride: 60, gym: 60 }, LEAST_MINUTES = { run: 20, swim: 15, ride: 30, gym: 20 };
export function usualMinutes(history = [], reference) {
  const lengths = {};
  for (const d of history.filter(d => d.date < reference && d.date >= shift(reference, -21))) for (const a of d.daily?.training?.completed || []) {
    const sport = sportOf(a), minutes = (Number(a.durationHours) || 0) * 60;
    if (sport && minutes > 0) (lengths[sport] ||= []).push(minutes);
  }
  return Object.fromEntries(Object.entries(lengths).map(([sport, list]) => {
    const sorted = list.sort((a, b) => a - b), mid = sorted.length / 2;
    const median = sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
    return [sport, Math.max(LEAST_MINUTES[sport], Math.round(median / 5) * 5)];
  }));
}
// The stated weekly hours (startWeek) set the length while the history has no estimate.
export function estimatedTargets(roles, start, today, loads = [], history = [], weeklyHours = null) {
  const reference = today < start ? today : start, usual = usualMinutes(history, reference);
  const stated = activityHistoryEstimate(history, reference).status === 'ready' ? null : startWeek(weeklyHours)?.minutes;
  return { status: 'estimated', items: roles.flatMap((d, i) => d.items.filter(x => shift(start, i) >= today && !loads[i]?.sports?.includes(x.sport)).map(x => ({ ...x, date: shift(start, i), minutes: usual[x.sport] ?? stated?.[x.sport] ?? ESTIMATED_MINUTES[x.sport] ?? 60, tss: 25 }))) };
}
export function capWeekTargets(targets, prefs, days = [], weather = {}) {
  const remaining = new Map();
  for (const x of targets.items || []) {
    if (remaining.has(x.date)) continue;
    const available = availabilityOn(prefs, x.date), used = sessionsOn(days.find(d => d.date === x.date)).reduce((n, a) => n + (Number(a.durationHours) || 0) * 60, 0);
    remaining.set(x.date, available.minutes == null ? Infinity : Math.max(0, available.minutes - used));
  }
  const list = targets.items || [], out = [], openCounts=new Map();
  for(const x of list)openCounts.set(x.date,(openCounts.get(x.date)||0)+1);
  // A day's sessions with a set length (a brick, a capped one) take their
  // minutes first, then the day's key session (long or quality), then easy/recovery.
  const rank = x => x.brick || x.maxMinutes != null ? 0 : ['long', 'quality'].includes(x.role) ? 1 : 2;
  const hasRecoveryOnly = new Map();
  for (const x of list) {
    const others = list.filter(y => y !== x && y.date === x.date);
    hasRecoveryOnly.set(x, others.length > 0 && others.every(y => y.role === 'recovery'));
  }
  for (const i of list.map((x, i) => i).sort((a, b) => rank(list[a]) - rank(list[b]) || a - b)) {
    const x = list[i], available = availabilityOn(prefs, x.date), own = prefs?.sessions?.[weekdayOf(x.date) + '|' + x.sport + '|' + (x.slot || 0)] || {};
    const auto = environmentFor(x.date, x.sport, weather[x.date]);
    const env = own.environment ? { environment: own.environment, reason: L('Zvoleno ručně.', 'Chosen by hand.') } : auto;
    const open = openCounts.get(x.date);openCounts.set(x.date,open-1);
    let minutes, short = false, outdoorMinutes = null;
    if (own.minutes) minutes = own.minutes;
    // A race and a plan's test are as long as they are: half a test measures nothing.
    // With another session in the calendar that day and no time left for all of it, it is left out.
    else if (x.role === 'race' || x.plan?.kind === 'test' && !(sessionsOn(days.find(d => d.date === x.date)).length && remaining.get(x.date) < x.minutes)) minutes = x.minutes;
    else if (x.plan?.kind === 'test') { out[i] = { skip: { ...x, reason: L('Na tento trénink nezbývá dost času.', 'There isn\'t enough time left for this workout.') } }; continue; }
    else {
      const free = rank(x) === 1 && hasRecoveryOnly.get(x) ? remaining.get(x.date) : remaining.get(x.date) / open;
      minutes = Math.min(x.minutes, x.maxMinutes ?? Infinity, free);
      short = free < Math.min(x.minutes, x.maxMinutes ?? Infinity);
      // The indoor cap is always said (week warning, the session's reason), never silent (audit 22.6).
      const outside = minutes < x.minutes ? Math.floor(minutes / 5) * 5 : minutes;
      if (env.environment === 'indoor') minutes = Math.min(minutes, indoorMinutes(x.sport, x.minutes));
      // A session that fits keeps its length (a plan's swim is its metres); a shortened one goes by 5 min.
      if (minutes < x.minutes) minutes = Math.floor(minutes / 5) * 5;
      if (minutes < outside) outdoorMinutes = outside;
      short = short && minutes === Math.floor(free / 5) * 5;
      // Shorter than this is not worth it, unless the session itself is (a 400 m swim).
      const minimum = Math.min(x.brick || x.sport === 'swim' ? 15 : x.sport === 'run' ? 20 : 30, x.minutes);
      if (minutes < minimum) { out[i] = { skip: { ...x, reason: L('Na tento trénink nezbývá dost času.', 'There isn\'t enough time left for this workout.') } }; continue; }
    }
    remaining.set(x.date, remaining.get(x.date) - minutes);
    // A plan's session shorter than the plan made it, for the free time that day (training-plans.js planChanges).
    out[i] = { item: { ...x, minutes, ...(short && x.plan && x.minutes - minutes >= 10 ? { planMinutes: x.minutes } : {}), tss: Math.round(x.tss * minutes / x.minutes), ...env, ...(outdoorMinutes ? { outdoorMinutes, reason: [env.reason, indoorCut(x.sport, minutes, outdoorMinutes)].filter(Boolean).join(' ') } : {}), autoEnvironment: auto.environment, chosenMinutes: Boolean(own.minutes), chosenEnvironment: Boolean(own.environment), window: available.window, startTime: parseTimeWindow(available.window)?.start || null } };
  }
  return { ...targets, items: out.filter(o => o.item).map(o => o.item), skipped: out.filter(o => o.skip).map(o => o.skip) };
}
// split: a triathlete's week (triathlon-split.js): the days take ride, run and
// swim by its counts, and one ride day with time to spare gets the brick run.
// A triathlete's session: the run after a ride is the brick, short and easy;
// the discipline being learnt stays short (maxMinutes, capWeekTargets).
export function splitItem(x, split, day = []) {
  if (x.sport === 'run' && split.brick && day[0] === 'ride' && day.includes('run') && (x.slot || 0) === 0 && day.indexOf('run') > 0) return { ...x, brick: true, role: 'recovery', label: L('Běh po kole', 'Brick run'), minutes: split.brick.minutes, maxMinutes: split.brick.minutes, tss: Math.round((x.tss || 0) * split.brick.minutes / (x.minutes || split.brick.minutes)) };
  const short = split.short?.[x.sport];
  return short ? { ...x, maxMinutes: short } : x;
}
// The athlete's own brick (week plan chip "Brick", prefs.bricks): the day's
// first run goes right after the ride, short and easy, for anyone, not only a
// triathlete. Its length: the split's brick, else BRICK_MINUTES.
export const BRICK_MINUTES = 15;
export function ownBrick(x, bricks, start, split = null) {
  const weekday = Math.round((Date.parse(x.date + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000);
  if (x.sport !== 'run' || x.brick || (x.slot || 0) !== 0 || !bricks.includes(weekday)) return x;
  const minutes = split?.brick?.minutes || BRICK_MINUTES;
  return { ...x, brick: true, role: 'recovery', label: L('Běh po kole', 'Brick run'), minutes, maxMinutes: minutes, tss: Math.round((x.tss || 0) * minutes / (x.minutes || minutes)) };
}
// Sports for a week without recent sessions: the ones the athlete does
// (focus.sports, Settings → Sports to suggest) with the main ones first, else
// the ones done regularly in the last year (focus.regular, training-history.js),
// else the main sports with the gym. Nobody gets a ride they never do: general
// fitness and the gym without any history get the gym and a run (Petr 2026-11-03).
const asWeek = k => k === 'strength' ? 'gym' : k;
const MAIN_KIND = { cycling: ['ride'], running: ['run'], swimming: ['swim'], strength: ['gym'], triathlon: ['ride', 'run', 'swim'] };
const kindsOf = list => [...new Set((Array.isArray(list) ? list : []).map(asWeek).filter(k => ['ride', 'run', 'swim', 'gym'].includes(k)))];
const mainsOf = focus => Array.isArray(focus?.mains) && focus.mains.length ? kindsOf(focus.mains) : MAIN_KIND[focus?.sport] || [];
const mainsFirst = (list, mains) => [...mains.filter(k => list.includes(k)), ...list.filter(k => !mains.includes(k))];
export function fallbackSports(focus = null) {
  const mains = mainsOf(focus);
  if (Array.isArray(focus?.sports)) return mainsFirst(kindsOf(focus.sports), mains);
  const regular = kindsOf(focus?.regular);
  if (regular.length) return [...new Set([...mains, ...regular])];
  if (mains.length && !(mains.length === 1 && mains[0] === 'gym')) return [...mains, 'gym'];
  return ['gym', 'run'];
}
// The sports the athlete lets the coach suggest (all when never chosen).
export const allowedSport = (focus, sport) => !Array.isArray(focus?.sports) || kindsOf(focus.sports).includes(sport);
// The sports usually done on each weekday (Monday first), the most frequent first:
// done in at least three of the last six weeks.
export function usualSports(history = [], reference) {
  const from = shift(reference, -42), weeks = Array.from({ length: 7 }, () => ({}));
  for (const d of history || []) if (d.date >= from && d.date < reference) {
    const day = weeks[(new Date(d.date + 'T12:00:00Z').getUTCDay() + 6) % 7];
    for (const s of new Set((d.daily?.training?.completed || []).map(sportOf).filter(Boolean))) day[s] = (day[s] || 0) + 1;
  }
  return weeks.map(day => Object.entries(day).filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).map(([s]) => s));
}
// A sport turned off in Settings stays out of the usual week too, unless the
// active training plan trains it (planSports; audit 22.7).
export function proposeEmptyDays({ prefs, start, today, week = {}, focus = null, history: suppliedHistory = null, split = null, planSports = [] }) {
  const days = prefs.days.map(d => d.filter(s => planSports.includes(s) || allowedSport(focus, s)));
  if (days.some(d => d.length)) return { ...prefs, days };
  const reference = today < start ? today : start;
  const history = (suppliedHistory || week.days || []).filter(d => d.date < reference && d.date >= shift(reference, -21));
  const frequency = { ride: 0, run: 0, swim: 0, gym: 0 };
  for (const d of history) for (const a of d.daily?.training?.completed || []) if(sportOf(a))frequency[sportOf(a)]++;
  const count = prefs.weeklyActivities ?? activityHistoryEstimate(history,reference,focus?.weeklyHours).count;
  const existing = (week.days || []).filter(d => d.date >= start && d.date <= shift(start, 6)).reduce((n, d) => n + sessionsOn(d).length, 0);
  // A main sport counts at least as often as the athlete's most done sport, so it
  // gets its days without a history of it too (636: Ride main, only gym in Health, no ride).
  const mains = mainsOf(focus).filter(s => allowedSport(focus, s)), most = Math.max(...Object.values(frequency));
  const weight = Object.fromEntries(Object.keys(frequency).map(s => [s, mains.includes(s) ? Math.max(frequency[s], most) : frequency[s]]));
  const sports = Object.keys(frequency).filter(s=>weight[s]>0&&allowedSport(focus,s)).sort((a, b) => weight[b] - weight[a] || mains.includes(b) - mains.includes(a));
  if (!sports.length) sports.push(...fallbackSports(focus));
  const primary = sports[0];
  // Nothing the athlete does: the week stays empty.
  if (!primary) return { ...prefs, days };
  const selected={ride:0,run:0,swim:0,gym:0};
  // A triathlete: the split's counts; the brick's run is added after, on a ride day.
  // The gym they do takes one of the week's activities from 7 a week (weekProposal
  // gives the split one endurance session less then).
  const wanted = split ? { ...split.sessions, run: Math.max(0, (split.sessions.run || 0) - (split.brick ? 1 : 0)), gym: frequency.gym > 0 && count >= 7 ? 1 : 0 } : null;
  const tri = wanted ? Object.values(wanted).reduce((a, b) => a + b, 0) : 0;
  // A match day stays the match's (week-planner.js sanitizeEvents).
  const candidates = [0, 1, 2, 3, 4, 5, 6].filter(i => shift(start, i) >= today && prefs.availability[i].minutes >= 20 && !sessionsOn((week.days || []).find(d => d.date === shift(start, i))).length && !prefs.events?.[i]?.some(e => e.kind === 'match'));
  let placed = 0;
  // The athlete's own rhythm first: each usual sport on its weekday (Petr 2026-12-27).
  const slots = Math.max(0, count - existing), shortest = s => s === 'swim' ? 15 : s === 'run' ? 20 : 30;
  const usual = usualSports(suppliedHistory || week.days || [], reference).map((list, i) => candidates.includes(i) ? list.find(s => allowedSport(focus, s)
    && (!prefs.availability[i].preferredSports.length || prefs.availability[i].preferredSports.includes(s)) && prefs.availability[i].minutes >= shortest(s)) || null : null);
  // How often each sport may follow the habit: a triathlete's split holds, and a main
  // sport without a usual day keeps its share of the week.
  let limit = wanted;
  if (!limit && mains.some(s => !usual.includes(s))) {
    limit = { ride: 0, run: 0, swim: 0, gym: 0 };
    for (let n = 0; n < slots; n++) limit[[...sports].sort((a, b) => (limit[a] + 1) / (weight[a] || 1) - (limit[b] + 1) / (weight[b] || 1))[0]]++;
  }
  // With fewer sessions than usual days every sport keeps one day before any gets a
  // second, main sports first; the day with the most time, then the ones furthest apart.
  const rhythm = mainsFirst([...new Set([...sports, ...usual.filter(Boolean)])], mains).filter(s => usual.includes(s));
  // A triathlete's split goes before the habit: a usual day is taken only when every
  // sport that is left still finds a day of its own.
  const able = (i, s) => (!prefs.availability[i].preferredSports.length || prefs.availability[i].preferredSports.includes(s)) && prefs.availability[i].minutes >= shortest(s);
  const seated = (need, free) => {
    const holder = new Map();
    const seat = (n, seen) => free.some(i => {
      if (seen.has(i) || !able(i, need[n])) return false;
      seen.add(i);
      if (holder.has(i) && !seat(holder.get(i), seen)) return false;
      holder.set(i, n);
      return true;
    });
    return need.filter((s, n) => seat(n, new Set())).length;
  };
  const need = more => Object.entries(wanted).flatMap(([s, n]) => Array(Math.max(0, n - selected[s] - (s === more ? 1 : 0))).fill(s));
  const splitHolds = (i, s) => !wanted || seated(need(s), candidates.filter(d => d !== i)) + 1 >= seated(need(), candidates);
  const apart = (i, s) => Math.min(7, ...days.map((d, j) => d.includes(s) ? Math.abs(i - j) : 7));
  for (let more = true; more;) {
    more = false;
    for (const sport of rhythm) {
      if (placed >= slots || (limit && selected[sport] >= (limit[sport] || 0))) continue;
      const i = candidates.filter(i => usual[i] === sport && splitHolds(i, sport)).sort((a, b) => apart(b, sport) - apart(a, sport) || prefs.availability[b].minutes - prefs.availability[a].minutes || a - b)[0];
      if (i == null) continue;
      days[i] = [sport]; selected[sport]++; placed++; more = true;
      candidates.splice(candidates.indexOf(i), 1);
    }
  }
  while (placed < Math.max(0, count - existing) && candidates.length) {
    candidates.sort((a, b) => {
      const score = i => (days.some((d, j) => d.length && Math.abs(i - j) === 1) ? -1000 : 0) + (prefs.availability[i].minutes || 0);
      return score(b) - score(a) || a - b;
    });
    const i = candidates.shift(), choices = prefs.availability[i].preferredSports.length ? prefs.availability[i].preferredSports : sports;
    // A triathlete's days are chosen first and get their sports below.
    if (split) { if (placed < tri) { days[i] = [null]; placed++; } continue; }
    const sport = [...choices].sort((a,b)=>(selected[a]+1)/(weight[a]||1)-(selected[b]+1)/(weight[b]||1))[0] || primary;
    if (prefs.availability[i].minutes < (sport === 'swim' ? 15 : sport === 'run' ? 20 : 30)) continue;
    days[i] = [sport]; selected[sport]++; placed++;
  }
  if (split) {
    // A day with its own sports takes one of them first; then rides go on the
    // days with the most time, runs next and the short swims on what is left,
    // the same sport not two days in a row while another day is open.
    const minimum = s => s === 'swim' ? 15 : s === 'run' ? 20 : 30;
    const open = days.map((d, i) => i).filter(i => days[i][0] === null).sort((a, b) => prefs.availability[b].minutes - prefs.availability[a].minutes || a - b);
    const left = Object.fromEntries(Object.entries(wanted).map(([s, n]) => [s, n - selected[s]]));
    for (const i of open.filter(i => prefs.availability[i].preferredSports.length)) {
      const sport = prefs.availability[i].preferredSports.find(s => left[s] > 0 && prefs.availability[i].minutes >= minimum(s));
      days[i] = sport ? [sport] : [];
      if (sport) { left[sport]--; selected[sport]++; }
    }
    for (const sport of ['ride', 'run', 'swim', 'gym']) {
      while (left[sport] > 0) {
        const free = open.filter(i => days[i][0] === null && prefs.availability[i].minutes >= minimum(sport));
        const i = free.find(i => days[i - 1]?.[0] !== sport && days[i + 1]?.[0] !== sport) ?? free[0];
        if (i == null) break;
        days[i] = [sport]; left[sport]--; selected[sport]++;
      }
    }
    for (const i of open) if (days[i][0] === null) days[i] = [];
    // The brick: a short run right after the ride on the ride day with the most time.
    if (split.brick) {
      const day = days.map((d, i) => i).filter(i => days[i].length === 1 && days[i][0] === 'ride' && prefs.availability[i].minutes >= 30 + split.brick.minutes).sort((a, b) => prefs.availability[b].minutes - prefs.availability[a].minutes)[0];
      if (day != null) days[day] = ['ride', 'run'];
    }
  }
  return { ...prefs, days };
}
const STATUS_PAUSES = () => ({ sick: L('Máš zapnutou nemoc, tréninky proto nenavrhuju.', 'You are marked as sick, so there are no workout proposals.'), injured: L('Máš zapnuté zranění, tréninky proto nenavrhuju.', 'You are marked as injured, so there are no workout proposals.') });
// A training plan (training-plans.js) comes in as `plan`: { roles } for
// planWeekRoles, { load } for weekTargets and apply(targets) for its sessions.
// strain: the athlete's state (week-check.js strainOf, level 0–2): strained
// allows one quality day and holds the load, tired allows none.
// triathlon: { year, levels } for a triathlete (triathlon-split.js); the
// proposal then carries its split, which the AI week and the coach follow.
// openWater: the swim setting (training profile: off, races or season).
export function weekProposal({ prefs, start, today, week = {}, fitness = {}, state = {}, weather = {}, focus = null, history = null, plan = null, health = null, strain = null, triathlon = null, openWater = null }) {
  const historyEstimate=activityHistoryEstimate(history||week.days||[],today<start?today:start,focus?.weeklyHours);
  // A triathlete who does gym keeps it from 7 activities a week: the endurance split gets one less
  // (their own days: when they have a gym day; else the gym in the same 21 days proposeEmptyDays reads).
  const count = prefs.weeklyActivities ?? historyEstimate.count, reference = today < start ? today : start;
  const gym = count >= 7 && ((prefs.days || []).some(d => d.length) ? prefs.days.some(d => d.includes('gym'))
    : (history || week.days || []).some(d => d.date < reference && d.date >= shift(reference, -21) && (d.daily?.training?.completed || []).some(a => sportOf(a) === 'gym')));
  const split = focus?.sport === 'triathlon' ? triathlonSplit({ ...(triathlon || {}), sessions: count - (gym ? 1 : 0), minutes: (prefs.availability || []).reduce((n, d) => n + (Number(d?.minutes) || 0), 0) || null, daysToRace: focus.event?.daysLeft ?? null }) : null;
  const planOn = plan?.plan ? planSports(plan.plan) : [];
  const proposedPrefs = proposeEmptyDays({ prefs, start, today, week, focus, history, split, planSports: planOn });
  const warnings = [], existing = (week.days || []).filter(d => d.date >= start && d.date <= shift(start, 6));
  // The estimate only picks days: with days of the athlete's own nothing is held to its count.
  if(prefs.weeklyActivities==null&&historyEstimate.status!=='ready'&&!(prefs.days||[]).some(d=>d.length))warnings.push({text:historyEstimate.message});
  const off = ['ride', 'run', 'swim', 'gym'].filter(s => !planOn.includes(s) && !allowedSport(focus, s) && (prefs.days || []).some(d => d.includes(s)));
  if (off.length) warnings.push({ text: L('Vypnuto v Nastavení, do týdne nedávám: ', 'Off in Settings, left out of the week: ') + off.map(s => L({ ride: 'kolo', run: 'běh', swim: 'plavání', gym: 'posilovna' }[s], s)).join(', ') + '.' });
  for (const d of existing.filter(d => d.date >= today)) {
    const sessions = sessionsOn(d), minutes = sessions.reduce((n, a) => n + (Number(a.durationHours) || 0) * 60, 0), available = availabilityOn(prefs, d.date);
    if (available.minutes != null && minutes > available.minutes) warnings.push({ date: d.date, text: L('Plán má ', 'The plan has ') + Math.round(minutes) + L(' min, dostupných je ', ' min, you have ') + available.minutes + L(' min.', ' min available.') });
    for (const a of d.daily?.training?.planned || []) if (sportOf(a) === 'ride' && environmentFor(d.date, 'ride', weather[d.date]).environment === 'indoor' && !/virtual|indoor/i.test(a.type + ' ' + a.name)) warnings.push({ date: d.date, text: L('Zvaž indoor variantu: ', 'Consider an indoor version: ') + a.name + '.', eventId: a.id });
  }
  // The days the athlete chose that end without a workout, each with its reason (week-open-days.js).
  const sessions = Object.fromEntries(existing.map(d => [d.date, sessionsOn(d).map(a => ({ sport: sportOf(a), minutes: (Number(a.durationHours) || 0) * 60 }))]));
  const openOf = more => openDays({ asked: prefs.days, start, today, sessions, prefs: proposedPrefs, off, ...more });
  if (state.status && state.status !== 'active') return { prefs: proposedPrefs, items: [], open: openOf({ status: state.status }), warnings: [...warnings, { text: STATUS_PAUSES()[state.status] || L('Teď máš pauzu, tréninky proto nenavrhuju.', 'You are on a break, so there are no workout proposals.') }], mode: 'review' };
  const wellness = (fitness.wellness || []).filter(w => w.id <= today).at(-1), ctl = Number(wellness?.ctl) || null;
  const loads = existing.map(d => ({ date: d.date, done: Number(d.daily?.training?.actualTss) || (d.daily?.training?.completed || []).reduce((n, a) => n + (Number(a.tss) || 0), 0), planned: (d.daily?.training?.planned || []).reduce((n, a) => n + (Number(a.tss) || 0), 0), sports: sessionsOn(d).map(sportOf) }));
  const level = strain?.level || 0;
  // Form (TSB) as Intervals.icu zones it: −20 to −30 the usual build = one key
  // session, below −30 (high risk) none. It is today's form, so it speaks for
  // this week only: a later week has the strain one step lower (entrypoint).
  const tsb = start <= today && wellness?.tsb != null && Number.isFinite(Number(wellness.tsb)) ? Math.round(Number(wellness.tsb)) : null;
  const formReadiness = (tsb != null && tsb < -30) || level >= 2 ? 'red' : (tsb != null && tsb < -20) || level >= 1 ? 'yellow' : 'green';
  // The daily coach's rules hold for the week too (training review 2026-12-18, point 13):
  // the easy days back after being ill (illness-return.js) have no key session and
  // a capped length, and after a long illness the week after them has at most one;
  // a beginner gets no intervals until they start, as the coach gives none.
  const weekDates = Array.from({ length: 7 }, (_, i) => shift(start, i));
  const backOn = weekDates.map(d => d >= today ? returnDay(state, d) : null);
  const backWeek = backOn.some(b => b != null);
  const longIllness = state?.recoveredAt && easyDaysAfterIllness(state) === LONG_ILLNESS_EASY_DAYS;
  const afterLongIllness = !backWeek && longIllness && start < shift(String(state.recoveredAt).slice(0, 10), LONG_ILLNESS_EASY_DAYS + 7);
  // Sport by sport, until its intervals start (week-planner.js noviceIn), the same rule as on the day.
  const novices = noviceSports(history || week.days || [], start, { ctl, beginner: plan?.beginner, today }), weekSports = ['ride', 'run', 'swim'].filter(s => proposedPrefs.days.some(d => (d || []).includes(s)));
  const novice = weekSports.length > 0 && weekSports.every(s => novices[s]), low = Number(ctl) > 0 && Number(ctl) < NOVICE_CTL;
  const shownNovices = Object.fromEntries(Object.entries(novices).filter(([s]) => weekSports.includes(s)));
  const readiness = backWeek || novice ? 'red' : (afterLongIllness || low) && formReadiness === 'green' ? 'yellow' : formReadiness;
  const roleOptions = { ...(split?.weak ? { avoid: split.learning, prefer: split.strong } : {}), ...(plan?.roles || {}), ...roleTime(proposedPrefs, start) };
  const roles = rolesAfterRace(planWeekRoles(proposedPrefs.days, { readiness, ...roleOptions }), start, focus);
  // An easy day back has no long session either: day 1 is recovery, the others endurance.
  // A gym session keeps its own role (its length is capped below); the label and the load share follow the new role.
  weekDates.forEach((d, i) => { if (backOn[i] != null) for (const item of roles[i]?.items || []) if (item.sport !== 'gym' && (['long', 'quality'].includes(item.role) || backOn[i] === 0)) { const role = backOn[i] === 0 ? 'recovery' : 'endurance'; Object.assign(item, { share: item.share != null && SHARE[item.role] ? item.share * SHARE[role] / SHARE[item.role] : SHARE[role], role, focus: role, label: ROLE_LABELS[role] }); } });
  // One line when the state takes key sessions the week would have had.
  const keyCount = list => list.reduce((n, d) => n + d.items.filter(x => x.role === 'quality').length, 0);
  if (readiness !== 'green' && keyCount(planWeekRoles(proposedPrefs.days, { ...roleOptions, readiness: 'green' })) > keyCount(roles)) {
    const why = backWeek || afterLongIllness ? L('Návrat po nemoci', 'Back after being ill') : (novice || low) && formReadiness === 'green' ? L('Začínáš', 'You are starting out') : tsb != null && tsb < -20 ? L('Forma ', 'Form ') + String(tsb).replace('-', '−') : L('Poslední dny je tělo unavené', 'Your body has been tired the last few days');
    warnings.push({ text: why + (readiness === 'yellow' ? L(': tento týden jen jeden klíčový trénink.', ': just one key session this week.') : L(': tento týden žádný klíčový trénink, jen lehké.', ': no key sessions this week, only easy ones.')) });
  }
  if (Object.keys(shownNovices).length && !backWeek) warnings.push({ text: noviceLine(shownNovices) });
  const withPlan = t => easeNovice(plan?.apply ? plan.apply(t, { novice: novices }) : t, novices);
  // Running this week so far (done, and planned still ahead or today) counts against the weekly running cap.
  const runOf = list => (list || []).filter(isRunActivity).reduce((m, a) => m + (Number(a.durationHours) || 0) * 60, 0);
  const runCommitted = existing.reduce((n, d) => n + committedRunMinutes(d.date, today, runOf(d.daily?.training?.planned), runOf(d.daily?.training?.completed)), 0);
  let targets = capRunVolume(withPlan(weekTargets({ plan: plan?.load || null, strained: level >= 1, eventDate: plan?.plan ? null : focus?.event?.date || null, taperDays: focus?.event?.taperDays ?? 7, roles, ctl, days: loads, today, weekStart: start, weekLoads: weekLoadsBefore(fitness.wellness || [], start), hrvDown: hrvWeekTrendDown(hrvSourceRows(fitness.wellness, health?.wellness, start), start), rampRate: [...(fitness.wellness || [])].reverse().find(r => Number.isFinite(Number(r.rampRate)))?.rampRate ?? null, lastWeekLoad: (fitness.wellness || []).filter(w => w.id >= shift(start, -7) && w.id < start).reduce((n, w) => n + (Number(w.ctlLoad) || 0), 0) })), history ? weeklyRunCap(history, start) : null, runCommitted);
  // Without fitness data the estimate keeps the same running cap: a beginner's
  // runs share the floor (60 min a week) or what the recent weeks allow.
  if (!ctl) targets = capRunVolume(withPlan(estimatedTargets(roles, start, today, loads, history || week.days || [], focus?.weeklyHours)), weeklyRunCap(history || [], start), runCommitted);
  // A triathlon plan has made its own brick and lengths (training-plans.js applyTriathlon).
  const own = x => !(x.plan && plan?.plan?.sport === 'triathlon');
  if (split) targets = { ...targets, items: (targets.items || []).map(x => own(x) ? splitItem(x, split, proposedPrefs.days[(Date.parse(x.date + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000] || []) : x) };
  if (proposedPrefs.bricks?.length) targets = { ...targets, items: (targets.items || []).map(x => own(x) ? ownBrick(x, proposedPrefs.bricks, start, split) : x) };
  targets = capWeekTargets(capRideLength(targets, weeklyRideCap(history || week.days || [], start, { ctl, today })), proposedPrefs, existing, weather);
  // Rested, with time to spare, yet too light to keep the fitness: without a plan this proposal is the offer itself,
  // a plan asks first on Monday (training-plans.js "hold") and its answer holds here too.
  if (plan?.plan) targets = withHeld(targets, plan.plan.holds?.[start], proposedPrefs, plan.plan.edits);
  else if (tsb != null && Number(wellness?.atl) > 0 && tsb >= RESTED_TSB && readiness === 'green' && !recentlyIll(state, start)) {
    const holding = holdWeek(targets, proposedPrefs, existing);
    if (holding) {
      targets = holding.targets;
      warnings.push({ text: L('Tělo je odpočaté, proto je týden o ', 'Your body is rested, so the week is ') + holding.minutes + L(' min delší. Takhle si kondici udržíš.', ' min longer. This keeps your fitness.') });
    }
  }
  // A plan's own sessions follow too (a ride plan's long ride on an easy day, a triathlon plan's key
  // sessions): no key session in a back week, no long one on an easy day back, and a
  // capped length takes its load down with it.
  // The week after a long illness's easy days keeps one key session, the first.
  let keysLeft = backWeek ? 0 : afterLongIllness ? 1 : Infinity;
  // The same limits hold for the AI's week (week-ai.js keepBackLimits).
  const limits = keysLeft === Infinity && !Object.keys(shownNovices).length ? null : { novice: Object.keys(shownNovices), dates: weekDates, caps: backOn.map(b => b == null ? null : b === 0 ? FIRST_DAY_MINUTES[0] : EASY_DAY_MINUTES[0]), first: backOn.map(b => b === 0), keys: keysLeft };
  if (keysLeft !== Infinity) targets = { ...targets, items: targets.items.map(x => {
    const b = backOn[weekDates.indexOf(x.date)], cap = b == null ? null : b === 0 ? FIRST_DAY_MINUTES[0] : EASY_DAY_MINUTES[0];
    let key = ['quality', 'test'].includes(x.plan?.kind) || x.role === 'quality';
    if (key && keysLeft > 0) { keysLeft--; key = false; }
    const long = b != null && (x.plan?.kind === 'long' || x.role === 'long');
    // A shorter gym session has its load cut with it.
    if (x.sport === 'gym') return cap != null && Number(x.minutes) > cap ? { ...x, minutes: cap, ...(Number(x.tss) > 0 ? { tss: Math.round(Number(x.tss) * cap / Number(x.minutes)) } : {}) } : x;
    if (x.brick || (!key && !long && !(cap != null && Number(x.minutes) > cap))) return x;
    const role = key || long ? (b === 0 ? 'recovery' : 'endurance') : x.role, minutes = cap != null ? Math.min(Number(x.minutes) || cap, cap) : x.minutes;
    const { plan: _plan, ...rest } = x;
    return { ...(key || long ? rest : x), role, minutes, tss: roleTss(x.sport, role, minutes), ...(key || long ? { label: ROLE_LABELS[role], focus: ROLE_FOCUS[role] } : {}) };
  }) };
  for (const x of targets.items) if (x.outdoorMinutes) warnings.push({ date: x.date, text: indoorCut(x.sport, x.minutes, x.outdoorMinutes) });
  // The race: the athlete's main event, or the race of a running plan (an open-water race, an aquabike).
  const planRace = plan?.plan?.raceDate ? Math.round((Date.parse(plan.plan.raceDate + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 86400000) : null;
  targets = { ...targets, items: withOpenWater(targets.items, { start, openWater: focus?.cannotSwim100m ? 'off' : openWater, daysToRace: focus?.event?.daysLeft ?? planRace, weather }) };
  // A sport paused for a pain ("Plan around your knee?") rests while the memory holds.
  const paused = pausedSports(state).map(s => s === 'gym' ? ['gym', 'strength'] : [s]).flat();
  if (paused.length && targets.items.some(x => paused.includes(x.sport))) {
    targets = { ...targets, items: targets.items.filter(x => !paused.includes(x.sport)) };
    warnings.push({ text: L('Kvůli bolesti teď vynecháváš: ', 'Resting for the pain: ') + pausedSports(state).map(s => L({ ride: 'kolo', run: 'běh', swim: 'plavání', gym: 'posilovna' }[s], s)).join(', ') + '.' });
  }
  const open = openOf({ items: targets.items, skipped: targets.skipped, paused, race: plan?.plan ? plan.plan.raceDate || null : focus?.event?.date || null, hasPlan: Boolean(plan?.plan), caps: limits?.caps,
    runRoom: targets.runCap?.cap == null ? Infinity : Math.max(0, targets.runCap.cap - targets.runCap.committed - targets.items.filter(x => x.sport === 'run').reduce((n, x) => n + x.minutes, 0)), runsOut: targets.runCap?.out,
    fit: (date, sport, minutes) => { const { environment } = environmentFor(date, sport, weather[date]); return { minutes: environment === 'indoor' ? Math.min(minutes, indoorMinutes(sport, minutes)) : minutes, environment }; } });
  return { prefs: proposedPrefs, items: targets.items, open, targets, warnings, limits, ...(split ? { split } : {}), mode: existing.some(d => sessionsOn(d).length) ? 'review_and_fill' : 'fill', missingAvailability: !proposedPrefs.days.some(d => d.length) && !prefs.availability.some(d => d.minutes > 0) };
}
