import { L, bilingual } from './lang.js';
import { personalBaseline } from "./recovery-model.js";
import { normalizeAvailability, ensureWeekOverrides, weekStartOf, validDay } from './training-availability.js';
import {trainingHistory,starterPlan,experienceChoices} from './training-history.js';
import { weekFree, withCalendarFree, ensureCalendarFree } from './calendar-free.js';
import { strengthSetOptions } from './gym-set-options.js';
import { MAX_MINUTES } from './workout-model.js';
import { isOtherSport, typeName } from './activity-type.js';
import { otherSportKind } from './strength-balance.js';
import { easyDaysAfterRace } from './athlete-focus.js';
// Weekly planner: which sports the athlete wants on which weekdays, the
// weather location, and the role of each training day (long, quality, easy,
// recovery, gym upper/full body) so the load is spread sensibly over the week.

export const PLANNER_SPORTS = ["ride", "run", "swim", "gym"];
// Weather only for a place the user chose: their device location (with the
// browser's permission) or a place they searched for. Plans saved before that
// carry the old default place without a source; it counts as not chosen.
export const LOCATION_SOURCES = ["device", "search"];
const OLD_DEFAULT = { latitude: 49.9484, longitude: 15.2682 };

// Relative load of a role; the client multiplies the shares by the weekly target.
export const SHARE = { long: 1.5, quality: 1.2, endurance: 1, recovery: .5, gym_upper: .4, gym_full: .5 };
// A support sport's session takes this part of an endurance session's share.
const SUPPORT_SHARE = .7;
const shareOf = (role, support) => SHARE[role] * (support ? SUPPORT_SHARE : 1);
export const ROLE_LABELS = bilingual({
  long: "Dlouhý trénink",
  quality: "Kvalita (intervaly)",
  endurance: "Vytrvalost",
  recovery: "Lehce / regenerace",
  gym_upper: "Posilovna s rezervou",
  gym_full: "Posilovna na celé tělo"
}, {
  long: "Long workout",
  quality: "Quality (intervals)",
  endurance: "Endurance",
  recovery: "Easy / recovery",
  gym_upper: "Gym, with reserve",
  gym_full: "Full-body gym"
});
// What the coach should do with the role (the coach keeps its readiness guardrails).
export const ROLE_FOCUS = { long: "long_endurance", endurance: "endurance", recovery: "recovery", quality: null };

async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS week_plan_preferences (user_id INTEGER PRIMARY KEY, prefs_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run();
}

// A day can hold several sessions, the same sport twice included (two rides),
// up to MAX_PER_DAY; they are kept in the order ride, run, swim, gym.
export const MAX_PER_DAY = 4;
export function sanitizeWeekPlan(input = {}) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const raw = Array.isArray(input.days?.[i]) ? input.days[i] : [];
    return raw.filter(s => PLANNER_SPORTS.includes(s)).slice(0, MAX_PER_DAY).sort((a, b) => PLANNER_SPORTS.indexOf(a) - PLANNER_SPORTS.indexOf(b));
  });
  const loc = input.location || {};
  const lat = Number(loc.latitude), lon = Number(loc.longitude);
  const source = LOCATION_SOURCES.includes(loc.source) ? loc.source : null;
  const oldDefault = !source && lat === OLD_DEFAULT.latitude && lon === OLD_DEFAULT.longitude;
  // The phone's own location is kept only to about 1 km (two decimals), as the privacy policy says.
  const scale = source === "device" ? 1e2 : 1e4;
  const location = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !oldDefault
    ? { name: String(loc.name || "").trim().slice(0, 80) || L("Moje poloha", "My location"), latitude: Math.round(lat * scale) / scale, longitude: Math.round(lon * scale) / scale, ...(source ? { source } : {}) }
    : null;
  const count = input.weeklyActivities == null || input.weeklyActivities === '' ? null : Number(input.weeklyActivities);
  if (count != null && (!Number.isInteger(count) || count < 0 || count > 14)) throw new Error(L('Počet aktivit musí být 0 až 14.', 'The number of activities must be 0 to 14.'));
  // Shift work: two usual weeks in turn, week B with its own time per weekday
  // (`alternate` is a Monday of a week A).
  const alternate = validDay(input.alternate) ? mondayOfWeek(input.alternate) : null;
  return { days, location, availability: normalizeAvailability(input.availability), weeklyActivities: count, sessions: sanitizeSessions(input.sessions, days),...(['auto','manual'].includes(input.availabilityMode)?{availabilityMode:input.availabilityMode}:{}),
    ...(alternate ? { alternate, availabilityB: normalizeAvailability(input.availabilityB) } : {}),
    // The day of the long ride or run (0 = Monday); none: the day with the most free time.
    // longDay: the athlete's own long ride or run day; null (kept, so a week can hold "none") for the plan's pick.
    longDay: Number.isInteger(input.longDay) && input.longDay >= 0 && input.longDay <= 6 ? input.longDay : null,
    // The athlete's own bricks: weekdays whose run goes right after the ride (chip "Brick").
    bricks: sanitizeBricks(input.bricks, days),
    // The athlete's other sports per weekday (football training, a match…): the plan works around them.
    events: sanitizeEvents(input.events) };
}
// Today's "Did you play?" card: the first of the day's other sports that no
// activity of that day records (the same type or the same kind: a watch's
// "Soccer" for a planned "Soccer", "Hockey" for "IceSkate"). Saved through Log
// workout it is recorded, and "Didn't play" takes it out of that week's plan.
export function playedCheck(events, date, completed = []) {
  if (!validDay(date)) return null;
  const weekday = (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7, kinds = new Set(completed.map(a => otherSportKind(a?.type)).filter(Boolean));
  // A watch that records it only as "Workout" (Other) still recorded it.
  if (completed.some(a => a?.type === 'Workout')) return null;
  const left = (events?.[weekday] || []).find(e => !completed.some(a => a?.type === e.type) && !kinds.has(otherSportKind(e.type)));
  return left ? { date, type: left.type, name: typeName(left.type), kind: left.kind, minutes: left.minutes } : null;
}
// Up to two a day, each type once: a Log workout type of the athlete's other sports, training or
// match, and its length (15 min to 5 h, by 5 min; none: the usual for the kind).
export const MAX_EVENTS_PER_DAY = 2;
export const EVENT_MINUTES = { match: 90, training: 75 };
export function sanitizeEvents(raw) {
  return Array.from({ length: 7 }, (_, i) => (Array.isArray(raw?.[i]) ? raw[i] : []).filter((e, j, day) => isOtherSport(e?.type) && day.findIndex(o => o?.type === e.type) === j).slice(0, MAX_EVENTS_PER_DAY).map(e => {
    const kind = e.kind === 'match' ? 'match' : 'training', minutes = Number(e.minutes);
    return { type: e.type, kind, minutes: Number.isInteger(minutes) && minutes >= 15 && minutes <= 300 && minutes % 5 === 0 ? minutes : EVENT_MINUTES[kind] };
  }));
}
export function sanitizeBricks(raw, days) {
  return [...new Set(Array.isArray(raw) ? raw : [])].filter(i => Number.isInteger(i) && i >= 0 && i <= 6 && days[i].includes("ride") && days[i].includes("run")).sort((a, b) => a - b);
}
export const mondayOfWeek = date => { const d = new Date(date + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };
// With two weeks in turn: true when the week of `date` is a week B.
export function isWeekB(prefs, date) {
  if (!prefs?.alternate || !prefs.availabilityB || !validDay(date)) return false;
  const weeks = Math.round((Date.parse(mondayOfWeek(date) + "T12:00:00Z") - Date.parse(prefs.alternate + "T12:00:00Z")) / (7 * 86400000));
  return ((weeks % 2) + 2) % 2 === 1;
}
// The usual week for a date: on a week B its own time per weekday.
export const usualFor = (prefs, date) => isWeekB(prefs, date) ? { ...prefs, availability: prefs.availabilityB, weekB: true } : prefs;

// The athlete's own length or place for one plan chip, keyed "weekday|sport|slot"
// (slot = the n-th session of that sport that day). Gym has no place to choose.
export const SESSION_MINUTES = { gym: [30, 45, 60, 75, 90], ride: [30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 420, 480], run: [20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360], swim: [20, 30, 45, 60, 75, 90] };
export function sanitizeSessions(raw, days) {
  const out = {};
  for (const [key, value] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    const m = String(key).match(/^([0-6])\|(ride|run|swim|gym)\|([0-3])$/);
    if (!m || (days[m[1]] || []).filter(s => s === m[2]).length <= Number(m[3])) continue;
    const minutes = Number(value?.minutes), entry = {};
    if (Number.isInteger(minutes) && minutes >= 20 && minutes <= (MAX_MINUTES[m[2]] || MAX_MINUTES.ride) && minutes % 5 === 0) entry.minutes = minutes;
    if (m[2] !== "gym" && ["indoor", "outdoor"].includes(value?.environment)) entry.environment = value.environment;
    if (Object.keys(entry).length) out[key] = entry;
  }
  return out;
}

// With a date: that week's plan, each day's time capped by the iPhone
// calendar's free time (calendar-free.js) unless `calendar` is false.
export async function getWeekPlan(db, date = null, { calendar = true } = {}) {
  await ensure(db);
  // The calendar's table exists only once the iPhone sent one: a read of a missing
  // table would fail the whole trip (d1-batch.js asks each read alone then).
  if (date) { await ensureWeekOverrides(db); if (calendar) await ensureCalendarFree(db); }
  // Every read side by side: one database trip instead of four in a row (the
  // setup row counts only for automatic availability, which most have).
  const [row, setup, override, free] = await Promise.all([db.prepare("SELECT prefs_json FROM week_plan_preferences WHERE user_id=?").bind(db.userId).first(),
    db.prepare('SELECT completed_at,training_json FROM user_setup WHERE user_id=?').bind(db.userId).first().catch(()=>null),
    date ? db.prepare('SELECT prefs_json FROM week_plan_overrides WHERE user_id=? AND week_start=?').bind(db.userId, weekStartOf(date)).first() : null,
    date && calendar ? weekFree(db, date) : null]);
  let defaults; try { defaults = sanitizeWeekPlan(row ? JSON.parse(row.prefs_json) : {}); } catch { defaults = sanitizeWeekPlan({}); }
  // Onboarding does not collect availability. Until the athlete saves a time
  // budget in Plan, use current history or the documented starting template.
  if(defaults.availabilityMode==='auto'||defaults.availability.every(day=>day.minutes==null)){
    if(setup?.completed_at){
      let training={};try{training=JSON.parse(setup.training_json||'{}');}catch{}
      const automatic=starterPlan(await trainingHistory(db),experienceChoices(training));
      defaults={...defaults,availability:automatic.availability,availabilityMode:'auto',weeklyActivities:defaults.weeklyActivities??automatic.weeklyActivities,automatic};
    }
  }
  if (!date) return defaults;
  defaults = usualFor(defaults, date);
  const prefs = override ? { ...sanitizeWeekPlan({ ...defaults, ...JSON.parse(override.prefs_json) }), source: 'week', ...(defaults.weekB ? { weekB: true } : {}) } : { ...defaults, source: 'default' };
  return calendar ? withCalendarFree(prefs, weekStartOf(date), free) : prefs;
}

export async function saveWeekPlan(db, input, date = null) {
  const prefs = sanitizeWeekPlan(input);
  await ensure(db);
  if (date) {
    await ensureWeekOverrides(db);
    // A week keeps only what differs from the usual week, so a later change of
    // the usual week (the time for a weekday, the place) still reaches it.
    const own = weekOverride(prefs, usualFor(await getWeekPlan(db), date));
    if (!Object.keys(own).length) {
      await db.prepare('DELETE FROM week_plan_overrides WHERE user_id=? AND week_start=?').bind(db.userId, weekStartOf(date)).run();
      return { ...prefs, source: 'default' };
    }
    await db.prepare('INSERT INTO week_plan_overrides(user_id,week_start,prefs_json) VALUES(?,?,?) ON CONFLICT(user_id,week_start) DO UPDATE SET prefs_json=excluded.prefs_json').bind(db.userId, weekStartOf(date), JSON.stringify(own)).run();
    return { ...prefs, source: 'week' };
  }
  // The usual week read on a week B carries B's time: saved as the usual week, it stays B's.
  if (input?.weekB === true && prefs.alternate) {
    const stored = await getWeekPlan(db);
    Object.assign(prefs, { availabilityB: prefs.availability, availability: stored.availability });
  }
  await db.prepare("INSERT INTO week_plan_preferences(user_id,prefs_json,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET prefs_json=excluded.prefs_json,updated_at=CURRENT_TIMESTAMP").bind(db.userId, JSON.stringify(prefs)).run();
  return prefs;
}

// The keys of a week's plan that differ from the usual week. The lengths of
// the plan chips belong to the days they are keyed by, so they go together.
export function weekOverride(prefs, defaults = {}) {
  const same = key => JSON.stringify(prefs[key] ?? null) === JSON.stringify(defaults[key] ?? null);
  const own = {};
  for (const key of ['days', 'location', 'availability', 'weeklyActivities', 'sessions', 'bricks', 'availabilityMode', 'longDay', 'events']) if (key in prefs && !same(key)) own[key] = prefs[key];
  if ('days' in own || 'sessions' in own || 'bricks' in own) Object.assign(own, { days: prefs.days, sessions: prefs.sessions, bricks: prefs.bricks });
  // Time for a weekday set by hand is the athlete's, not the starting template's.
  if ('availability' in own && prefs.availabilityMode) own.availabilityMode = prefs.availabilityMode;
  return own;
}

export async function addWeekSport(db,date,sport) {
  if(!validDay(date)||!PLANNER_SPORTS.includes(sport))throw new Error(L('Neplatný den nebo sport.', 'Invalid day or sport.'));
  const prefs=await getWeekPlan(db,date,{calendar:false}),weekday=(new Date(date+'T12:00:00Z').getUTCDay()+6)%7;
  if(!prefs.days[weekday].includes(sport)&&prefs.days[weekday].length<MAX_PER_DAY)prefs.days[weekday].push(sport);
  return saveWeekPlan(db,prefs,date);
}

// The coach's "Odebrat z týdenního plánu": the sport off that weekday, that week only.
export async function removeWeekSport(db,date,sport) {
  if(!validDay(date)||!PLANNER_SPORTS.includes(sport))throw new Error(L('Neplatný den nebo sport.', 'Invalid day or sport.'));
  const prefs=await getWeekPlan(db,date,{calendar:false}),weekday=(new Date(date+'T12:00:00Z').getUTCDay()+6)%7;
  if(!prefs.days[weekday].includes(sport))throw new Error(L('Ten den už tento sport v plánu nemá.', 'That day no longer has this sport in the plan.'));
  prefs.days[weekday]=prefs.days[weekday].filter(s=>s!==sport);
  return saveWeekPlan(db,prefs,date);
}

// The athlete's own practice or match on `date`, that week only (the coach's
// card in the chat); a sport the day already holds gets the new kind and length.
export async function addWeekEvent(db, date, event) {
  const [clean] = sanitizeEvents([[event]]);
  if (!validDay(date) || !clean.length) throw new Error(L('Neplatný den nebo sport.', 'Invalid day or sport.'));
  const prefs = await getWeekPlan(db, date, { calendar: false }), weekday = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
  const day = (prefs.events?.[weekday] || []).filter(e => e.type !== clean[0].type);
  if (day.length >= MAX_EVENTS_PER_DAY) throw new Error(L('Ten den už má dva vlastní sporty.', 'That day already has two of your own sports.'));
  prefs.events = Array.from({ length: 7 }, (_, i) => i === weekday ? [...day, clean[0]] : prefs.events?.[i] || []);
  return saveWeekPlan(db, prefs, date);
}

export async function resetWeekPlan(db, date) {
  await ensureWeekOverrides(db);
  await db.prepare('DELETE FROM week_plan_overrides WHERE user_id=? AND week_start=?').bind(db.userId, weekStartOf(date)).run();
  return getWeekPlan(db, date);
}

// Roles for the selected weekdays (0 = Monday). Rules:
// - one long session on the weekend (a ride or run day before a swim day, a day
//   without gym first, then the later day);
// - up to two quality days (one with fewer than four endurance days), never on
//   neighbouring days; only the first may sit right before or after the long
//   day, when no other day can take it (the second is then left out);
// - the endurance day after a quality or long day is easy;
// - gym on a quality or long day, or the day before quality, is upper body only.
// A training plan (training-plans.js) sets how many quality days the week has
// (`quality`, still capped by readiness) and puts them on its sport's days first (`prefer`).
// With the free time of every endurance day known (`minutes`, Monday first),
// the long session goes to the longest day and quality to days with an hour or more.
// avoid: sports that get no key session (a triathlete's disciplines being learnt).
// mainSport (ride, run, swim or gym, or a list of them): the athlete's main sport(s); the other
// endurance sports only support it: no long or quality session, a smaller
// share. With the gym as main sport every endurance day supports it.
// week (its Monday): with several endurance sports leading and none preferred,
// the quality days' sport takes turns by week, so the weekday order never decides it.
// Other sports that load the legs (riding, climbing and paddling spare them).
const LEG_KINDS = new Set(["team", "racket", "skate", "ski", "combat", "fitness"]);
export function planWeekRoles(days = [], { readiness = "green", quality = null, prefer = null, minutes = null, avoid = null, longDay = null, mainSport = null, week = null, events = null, test = null, from: leftFrom = 0, longDone = false, done = [] } = {}) {
  const has = (i, s) => (days[i] || []).includes(s);
  // The athlete's other sports (sanitizeEvents): a match is the week's hard day for the
  // legs, so the day before, the day itself and the day after get no long or quality
  // session and no heavy legs; a practice gets no key session that day and no heavy
  // legs that day or the day before. A week with two matches keeps the legs light.
  const legEvents = i => (events?.[(i + 7) % 7] || []).filter(e => LEG_KINDS.has(otherSportKind(e?.type)));
  const match = i => legEvents(i).some(e => e.kind === "match");
  const practice = i => legEvents(i).length > 0;
  const matchNear = i => match(i - 1) || match(i) || match(i + 1);
  const matches = [0, 1, 2, 3, 4, 5, 6].filter(match).length;
  const endurance = [0, 1, 2, 3, 4, 5, 6].filter(i => has(i, "ride") || has(i, "run") || has(i, "swim"));
  // A sport that supports the main one: every endurance sport when the gym is
  // main, else the other endurance sports while the week has a main-sport day.
  // Several main sports (ride and run, say) all lead: none supports another.
  const mains = [].concat(mainSport || []).filter(s => ["ride", "run", "swim", "gym"].includes(s));
  const enduranceMains = mains.filter(s => s !== "gym");
  const leads = enduranceMains.length > 0 && endurance.some(j => enduranceMains.some(m => has(j, m)));
  const supporting = sport => sport !== "gym" && ((mains.includes("gym") && !enduranceMains.length) || (leads && !enduranceMains.includes(sport)));
  // A day's role goes to its main-sport session when it has one.
  const sportsOf = i => { const list = (days[i] || []).filter(s => s !== "gym"); return leads ? [...list.filter(s => enduranceMains.includes(s)), ...list.filter(s => !enduranceMains.includes(s))] : list; };
  const main = i => sportsOf(i)[0];
  const supports = i => supporting(main(i));
  const turns = ["ride", "run", "swim"].filter(s => (!enduranceMains.length || enduranceMains.includes(s)) && endurance.some(i => has(i, s)));
  if (!prefer && week && turns.length >= 2) prefer = turns[Math.floor(Date.parse(week + "T12:00:00Z") / 604800000) % turns.length];
  const avoidedSport = i => [].concat(avoid || []).includes(main(i));
  const avoided = i => avoidedSport(i) || supports(i) || matchNear(i) || practice(i);
  // The long day and the quality days are counted from the main sport's days only.
  const keyDays = mains.length ? endurance.filter(i => !supports(i)) : endurance;
  const role = {};
  const timed = Array.isArray(minutes) && endurance.length > 0 && endurance.every(i => Number(minutes[i]) > 0);
  const free = i => timed ? Number(minutes[i]) : 0;
  const weekend = endurance.filter(i => i >= 5 && !avoided(i)).sort((a, b) => Number(main(a) === "swim") - Number(main(b) === "swim") || Number(has(a, "gym")) - Number(has(b, "gym")) || b - a);
  let long = weekend[0];
  if (long == null && keyDays.length >= 3) long = keyDays.filter(i => !avoided(i)).at(-1);
  // A clearly longer weekday (30 minutes more than the weekend's day) takes the long session.
  if (timed && keyDays.length >= 2) {
    const longest = keyDays.filter(i => !avoided(i)).sort((a, b) => free(b) - free(a) || Number(b >= 5) - Number(a >= 5) || b - a)[0];
    // With no weekend day, a weekday is the long day only when it is clearly the longest.
    const next = long ?? keyDays.filter(i => i !== longest).sort((a, b) => free(b) - free(a))[0];
    if (longest != null && (long == null ? keyDays.length >= 3 || free(longest) >= free(next) + 30 : free(longest) >= free(long) + 30)) long = longest;
  }
  // The athlete's own long day ("Long ride", "Long run") wins when it is a ride or run day,
  // also of a support sport (the athlete chose it); the day before it gets no key session.
  let own = Number.isInteger(longDay) && endurance.includes(longDay) && !avoidedSport(longDay);
  if (own) long = longDay;
  // Laid out from a day in the week on: a long day gone by goes to the longest day left, one already done is not placed again.
  if (long != null && (longDone || long < leftFrom)) {
    own = false;
    long = longDone ? null : keyDays.filter(i => i >= leftFrom && !avoided(i)).sort((a, b) => free(b) - free(a) || Number(b >= 5) - Number(a >= 5) || b - a)[0];
  }
  if (long != null && endurance.length >= 2) role[long] = "long";
  const usual = keyDays.length >= 4 ? 2 : keyDays.length >= 2 ? 1 : 0;
  const planned = Number.isInteger(quality) ? Math.min(quality, Math.max(0, keyDays.length - (role[long] && keyDays.includes(long) ? 1 : 0))) : usual;
  // Each match takes the place of one quality session.
  const wanted = Math.max(0, (readiness === "red" ? 0 : readiness === "yellow" ? Math.min(1, planned) : planned) - matches);
  // Short days (under an hour) take quality only when no other day of the same group can;
  // the plan's own sport still comes first.
  const byTime = list => timed ? [...list.filter(i => free(i) >= 60), ...list.filter(i => free(i) < 60)] : list;
  const picks = prefer ? [...byTime(endurance.filter(i => main(i) === prefer)), ...byTime(endurance.filter(i => main(i) !== prefer))] : byTime(endurance);
  // Days apart around the week: the usual week repeats, so Sunday is the day
  // before next Monday (a Monday long day, a Sunday quality day).
  const apart = (a, b) => Math.min(Math.abs(a - b), 7 - Math.abs(a - b)), before = i => (i + 6) % 7;
  const qualityDays = [];
  for (const gap of [2, 1]) {
    if (gap === 1 && qualityDays.length) break;
    for (const i of picks) {
      if (qualityDays.length >= wanted || role[i] || avoided(i)) continue;
      const far = qualityDays.every(q => apart(q, i) >= 2) && (role[long] !== "long" || apart(long, i) >= gap) && !(own && i === before(long));
      if (far) { qualityDays.push(i); role[i] = "quality"; }
    }
  }
  // A plan's threshold test (`test`, training-plans.js planTest: the minutes it needs and the weekday the plan starts
  // on that week) takes the first quality day with that much time; else another day that has it, not next to the
  // other key session, the long one's last. A day that also holds its other sessions goes first, so the test does
  // not push the gym out. With no such day there is no test this week, and its day is an easy one.
  const roomOn = i => !(Number(minutes?.[i] ?? test?.minutes) < test.minutes);
  const roomForAll = i => !(Number(minutes?.[i] ?? Infinity) < test.minutes + 30 * ((days[i] || []).length - 1));
  let testDay = null;
  if ((test || leftFrom) && qualityDays.length) {
    // done: weekdays of the week's hard sessions already behind; no other one goes next to them, rather none.
    const from = Math.max(test?.from || 0, leftFrom), open = i => i >= from && !done.some(d => Math.abs(d - i) === 1), mine = keyDays.filter(i => open(i) && (!prefer || main(i) === prefer) && !avoided(i) && !(own && i === before(long)));
    // A plan started mid-week: the key days before its start go to the days left, not next to each other.
    const lost = qualityDays.filter(i => !open(i));
    for (const i of lost) delete role[i];
    const kept = qualityDays.filter(open);
    const refill = list => { for (const i of mine) if (list.length < qualityDays.length && !role[i] && list.every(q => apart(q, i) >= 2)) { list.push(i); role[i] = "quality"; } };
    refill(kept);
    kept.sort((a, b) => a - b);
    if (test) {
      const rest = kept.slice(1), other = mine.filter(i => rest.every(q => apart(q, i) >= 2));
      testDay = kept.find(roomForAll) ?? other.find(i => i !== long && roomForAll(i)) ?? kept.find(roomOn) ?? other.filter(roomOn).sort((a, b) => Number(a === long) - Number(b === long) || a - b)[0] ?? null;
      if (!kept.includes(testDay)) {
        if (kept.length) delete role[kept[0]];
        if (testDay != null) { role[testDay] = "quality"; if (from) refill([...rest, testDay]); }
      }
    }
  }
  for (const i of endurance) if (!role[i]) role[i] = ["quality", "long"].includes(role[before(i)]) || done.includes(i - 1) || match(i) || match(i - 1) ? "recovery" : "endurance";
  // Legs stay fresh for ride/run intervals and long sessions, the day before too (not swim, which loads shoulders).
  const legDay = i => (days[(i + 7) % 7] || []).some(s => s === "ride" || s === "run"), keyLegs = i => ["quality", "long"].includes(role[(i + 7) % 7]) && legDay(i);
  const hardSoon = i => keyLegs(i) || keyLegs(i + 1) || matchNear(i) || practice(i) || practice(i + 1) || matches >= 2;
  // Heavy legs go on an easy day after a key session, not in the two days before one (Petr 2026-12-23):
  // heavy sets take about 48 h to recover. When no gym day has that room, one still gets them, the best placed.
  const heavy = [0, 1, 2, 3, 4, 5, 6].filter(i => has(i, "gym") && !hardSoon(i));
  const roomy = heavy.filter(i => !keyLegs(i + 2)), full = new Set(roomy.length ? roomy : heavy.sort((a, b) => Number(keyLegs(b - 1)) - Number(keyLegs(a - 1)) || a - b).slice(0, 1));
  return Array.from({ length: 7 }, (_, i) => {
    const items = [];
    const sports = sportsOf(i);
    const slot = sport => items.filter(x => x.sport === sport).length;
    sports.forEach((sport, k) => {
      // A second endurance session on the same day stays easy.
      const r = k === 0 ? role[i] : "recovery";
      items.push({ sport, slot: slot(sport), role: r, label: ROLE_LABELS[r], share: shareOf(r, supporting(sport)), focus: ROLE_FOCUS[r], ...(test && k === 0 ? { test: { on: i === testDay } } : {}) });
    });
    for (const _ of (days[i] || []).filter(s => s === "gym")) {
      const r = full.has(i) ? "gym_full" : "gym_upper";
      items.push({ sport: "gym", slot: slot("gym"), role: r, label: ROLE_LABELS[r], share: SHARE[r], focus: null });
    }
    return { weekday: i, items };
  });
}

// A first week whose days are all too short for the plan's threshold test (planWeekRoles leaves it out then): the day to
// add time on, `minutes` it has now, and the other days the test could go to. Null when the test is there or nothing helps.
// `room`: false when the calendar leaves that day too little. A day the plan does not have yet comes with the plan's days
// then (`plan`), up to `max` of them. Every offer is tried with `rolesOf` (days, minutes), the roles the week really gets,
// so taking it brings the test. `from`: the first day still to train on; `fixedDays`: the week keeps its own days;
// `open`: false for a day whose session has its own, shorter length.
export function testRoom(days, minutes, needed, { rolesOf, sport, max = 7, calendar = [], from = 0, fixedDays = false, open = () => true }) {
  const time = Array.from({ length: 7 }, (_, i) => minutes?.[i] ?? null), week = [0, 1, 2, 3, 4, 5, 6];
  const lands = (list, free) => rolesOf(list, free).some((d, i) => i >= from && d.items.some(x => x.test?.on));
  if (lands(days, time)) return null;
  const longer = i => time.map((m, j) => j === i && m != null ? Math.max(needed, m) : m);
  const fits = i => !(calendar[i] < needed), can = i => i >= from && open(i), on = week.filter(i => (days[i] || []).includes(sport));
  const short = on.filter(i => can(i) && time[i] != null && time[i] < needed).sort((a, b) => time[b] - time[a] || a - b);
  const day = short.find(i => fits(i) && lands(days, longer(i))) ?? short.find(i => !fits(i));
  if (day == null) return null;
  const others = week.filter(i => i !== day && can(i) && fits(i)).flatMap(i => {
    if (on.includes(i)) return lands(days, longer(i)) ? [{ day: i, minutes: time[i] }] : [];
    if (fixedDays || on.length >= max) return [];
    const plan = [...on, i].sort((a, b) => a - b);
    return lands(week.map(d => d === i ? [...(days[d] || []), sport] : days[d] || []), longer(i)) ? [{ day: i, minutes: time[i], plan }] : [];
  });
  const room = fits(day);
  return room || others.length ? { day, minutes: time[day], needed, room, days: others } : null;
}

// The free time per weekday (Monday first) for planWeekRoles.
export const freeMinutes = prefs => (prefs?.availability || []).map(a => a?.minutes ?? null);
// What planWeekRoles takes from the week plan: the free time, the own long day and the other sports.
// week: the week's Monday, for the quality days' sport taking turns.
export const roleTime = (prefs, week = null) => ({ minutes: freeMinutes(prefs), longDay: Number.isInteger(prefs?.longDay) ? prefs.longDay : null, ...(prefs?.events?.some(d => d.length) ? { events: prefs.events } : {}), ...(week ? { week } : {}) });

// The week roles a training plan sets (training-plans.js): its quality days,
// its sport first and as main sport (a triathlon plan keeps its own split).
// `sports`: a multisport plan's sports; the others (an athlete's own swim next
// to a duathlon) get no key session.
// `from`: the weekday the plan's week was laid out from (training-plans.js leftFrom).
export function planRoleOptions(plan, quality = null, sports = null, test = null, left = null) {
  if (!plan?.sport) return {};
  const tri = plan.sport === "triathlon", list = tri && sports?.length ? sports : ["ride", "run", "swim"];
  const avoid = tri ? ["ride", "run", "swim"].filter(s => !list.includes(s)) : [];
  return { ...(quality != null ? { quality } : {}), ...(test ? { test } : {}), ...(left && !tri ? left : {}), prefer: tri ? (list.includes("ride") ? "ride" : list[0]) : plan.sport, ...(tri ? {} : { mainSport: plan.sport }), ...(avoid.length ? { avoid } : {}) };
}

// Role of one sport on one date, for the generator.
export function roleFor(prefs, date, sport, options = {}) {
  const d = new Date(String(date) + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) return null;
  const weekday = (d.getUTCDay() + 6) % 7;
  return planWeekRoles(prefs?.days || [], { ...roleTime(prefs, new Date(d.getTime() - weekday * 86400000).toISOString().slice(0, 10)), ...options })[weekday].items.find(x => x.sport === sport) || null;
}

// ---- One recovery week for the whole app -----------------------------------
// The week plan, the ride/run coach and the gym share it: a recovery week
// follows a week at 125 % of maintenance (CTL × 7) or more, or three weeks in a
// row at maintenance or more (3 + 1). A light plan alone never makes one: early
// in the week little is planned yet, and a lower target would only lower the
// plan further. Loads are Intervals.icu's daily training load (all sports),
// last week first.
// The body can call one sooner: when the 7-day HRV average before the week
// is below the athlete's normal range by more than the smallest worthwhile
// change (hrvDown, see hrvWeekTrendDown), as in HRV-guided training (Plews
// 2012; Javaloyes 2019). Deloads are otherwise coaches' consensus, usually
// every 4–6 weeks (Bell 2022, 2023).
// A beginner's load is always above a CTL still catching up (under 15): the
// load rules would make every week a recovery week, the gym's too (training
// review 2026-12-18, point 13). A falling HRV still counts: it is the body, not the load.
export const NOVICE_CTL = 15;
// Hard leg sets: work sets of the big leg exercises, not calves or hips, and not one rated 6 or less.
export const HARD_LEG_SETS = 6;
const HARD_LEGS = /squat|dřep|drep|leg press|leg extension|leg curl|hip thrust|deadlift|mrtv|pendulum|lunge|výpad|vypad|step.?up|good morning/i;
// One side of a one-sided exercise (gym-sides.js, a row for L and one for P) is half a set.
export const hardLegSets = sets => Math.round((sets || []).filter(x => HARD_LEGS.test(String(x?.exercise || x?.name || "")) && !(Number(x?.rpe) > 0 && Number(x.rpe) <= 6)).reduce((n, x) => n + (strengthSetOptions(x).side ? .5 : 1), 0));
export function recoveryWeek({ base, weekLoads = [], hrvDown = false, plan = false }) {
  const loads = (weekLoads || []).map(Number).filter(Number.isFinite);
  if (hrvDown) return { recovery: true, reason: "hrv_trend" };
  if (!(Number(base) >= NOVICE_CTL * 7) || !loads.length) return { recovery: false, reason: null };
  if (loads[0] >= base * 1.25) return { recovery: true, reason: "heavy_last_week" };
  // Three weeks that built fitness, or five without a lighter one: holding it is no reason to rest sooner (Petr 2026-12-23).
  if (loads.length >= 3 && loads.slice(0, 3).every(w => w >= Math.round(base * 1.1))) return { recovery: true, reason: "three_weeks" };
  // A lighter week is under 85 % of maintenance, or a little under it and under 85 % of the week before: with many sessions at their
  // shortest it can stay near maintenance, and the next week was called a recovery week again. A training plan
  // (`plan`) has lighter weeks of its own, and its taper and race need no other.
  const lighter = (w, i) => w < base * .85 || i < 4 && w < base * .95 && w < loads[i + 1] * .85;
  if (!plan && loads.length >= 5 && !loads.slice(0, 5).some(lighter)) return { recovery: true, reason: "five_weeks" };
  return { recovery: false, reason: null };
}
// Is the 7-day lnRMSSD average before `weekStart` below the 60-day baseline
// before it by more than the smallest worthwhile change (0.5 SD)? Needs 5 of
// the 7 mornings and 14 baseline values. Rows: Intervals.icu wellness or the
// merged Google Health rows (id, hrv).
export function hrvWeekTrendDown(wellness, weekStart) {
  const day = n => new Date(Date.parse(weekStart + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10), from = day(-7);
  const week = (wellness || []).filter(r => r?.id >= from && r.id < weekStart && Number(r.hrv) > 0).map(r => Math.log(Number(r.hrv)));
  const base = personalBaseline(wellness || [], from, "hrv", { log: true });
  if (week.length < 5 || base.mean == null) return false;
  return week.reduce((a, v) => a + v, 0) / week.length < base.mean - 0.5 * Math.max(base.sd, 0.05);
}
// What the plan's lighter-week card shows (training-plans.js trendProposal):
// the mornings of the last 7 below the athlete's normal band (the same rule
// as hrvWeekTrendDown), the last 14 mornings and the band in ms, and the
// average sleep of the week in minutes (Intervals.icu sleepSecs), or null.
export function hrvTrend(rows, weekStart, sleepRows = []) {
  const day = n => new Date(Date.parse(weekStart + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const base = personalBaseline(rows || [], day(-7), "hrv", { log: true });
  if (base.mean == null) return null;
  const sd = Math.max(base.sd, 0.05), low = Math.exp(base.mean - 0.5 * sd), high = Math.exp(base.mean + 0.5 * sd);
  const at = d => { const v = Number((rows || []).find(r => r?.id === d)?.hrv); return v > 0 ? Math.round(v) : null; };
  const values = Array.from({ length: 14 }, (_, i) => at(day(i - 14)));
  const sleep = (sleepRows || []).filter(r => r?.id >= day(-7) && r.id < weekStart && Number(r.sleepSecs) > 0).map(r => Number(r.sleepSecs) / 60);
  return { below: values.slice(7).filter(v => v != null && v < low).length, values, low: Math.round(low), high: Math.round(high), sleep: sleep.length >= 4 ? Math.round(sleep.reduce((a, b) => a + b, 0) / sleep.length) : null };
}
// The HRV rows the recovery-week check reads: one source only, never a mix,
// because devices measure HRV differently (SDNN against RMSSD). Each device
// of the health rows (Apple Health, Google Health, WHOOP, Ultrahuman) is its
// own candidate, by its tag or its value in hrvBySource; the one with the most
// mornings in the week before wins, then the most over the 67 days before it,
// so after a switch the new watch takes over once it measures the week (and
// stays silent until it has its own 14 mornings). Intervals.icu, whose HRV
// has no tag and may hold both watches, only wins with more mornings that
// week than the health rows have from any device.
export function hrvSourceRows(intervals = [], health = [], weekStart) {
  const day = n => new Date(Date.parse(weekStart + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const mornings = (rows, from) => rows.filter(r => r.id >= from && r.id < weekStart && Number(r.hrv) > 0).length;
  const rank = rows => ({ rows, week: mornings(rows, day(-7)), all: mornings(rows, day(-67)) });
  const of = s => (health || []).map(r => ({ id: r?.id, hrv: r?.hrvBySource?.[s] ?? ((r?.hrvSource || "") === s ? r?.hrv : null) }));
  const sources = new Set((health || []).flatMap(r => r?.hrvBySource ? Object.keys(r.hrvBySource) : Number(r?.hrv) > 0 ? [r.hrvSource || ""] : []));
  const best = [...sources].map(s => rank(of(s))).reduce((a, b) => !a || b.week > a.week || (b.week === a.week && b.all > a.all) ? b : a, null);
  const own = rank((intervals || []).map(r => ({ id: r?.id, hrv: r?.hrv }))), covered = rank((health || []).map(r => ({ id: r?.id, hrv: r?.hrv })));
  return !best || own.week > covered.week ? own.rows : best.rows;
}
// Training load of the three weeks before `weekStart` from Intervals.icu
// wellness rows, or the app's own rows without it (own-fitness.js `load`);
// last week first; a week with too few rows ends the series.
export function weekLoadsBefore(wellness, weekStart) {
  const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const rows = (wellness || []).filter(r => r?.id && r.id < weekStart);
  const loads = [];
  for (let k = 1; k <= 5; k++) {
    const from = shift(weekStart, -7 * k), to = shift(weekStart, -7 * k + 7), week = rows.filter(r => r.id >= from && r.id < to);
    if (week.length < 5) break;
    loads.push(Math.round(week.reduce((sum, r) => sum + (Number(r.ctlLoad ?? r.atlLoad ?? r.load) || 0), 0)));
  }
  return loads;
}

// ---- Load targets for the week --------------------------------------------
// One calculation for the calendar chips and the generator, so both say the
// same thing. Maintenance is CTL × 7; a recovery week (see recoveryWeek) is
// at 70 %. What is already done or planned in
// Intervals.icu counts first; the rest is spread over the open plan chips,
// within sensible limits per role, so one session never carries the week.
// Load is TSS (what Intervals.icu calls Load and builds CTL/ATL from); the
// intensity factor (IF) of the role says how hard it is: TSS = h × IF² × 100.
const ROLE_IF = { recovery: .55, endurance: .68, long: .68, quality: .82 };
// Running IF is pace against threshold pace: an easy run is ~0.78, not the
// 0.68 of an easy ride, so the same load means a shorter run.
const RUN_IF = { recovery: .7, endurance: .78, long: .78, quality: .9 };
// Swimming IF is pace against CSS (sTSS cubes it, here squared like the rest
// so a swim's minutes stay close to a run's); a swim stays within 75 min.
const SWIM_IF = { recovery: .8, endurance: .88, long: .88, quality: .95 };
// The load of a session of this role and length (TSS = h × IF² × 100).
export const roleTss = (sport, role, minutes) => { const f = ((sport === "run" ? RUN_IF : sport === "swim" ? SWIM_IF : ROLE_IF)[role] || .68); return Math.round(minutes / 60 * f * f * 100); };
const ROLE_RANGE = { recovery: [.35, .6], endurance: [.8, 1.6], long: [1.4, 2.6], quality: [1, 1.5] };
const GYM_TSS = { gym_full: 35, gym_upper: 25 };
const SPORT_MINUTES = { ride: [30, 300], run: [20, 150], swim: [20, 75] };
const ROLE_MAX = { ride: { recovery: 60, quality: 150 }, run: { recovery: 45, quality: 90 }, swim: { recovery: 45, quality: 75 } };
const round5 = v => Math.round(v / 5) * 5;

// `plan` (training-plans.js planLoad) replaces the usual +5 % with the plan's
// week: { load, light }. The safety rules still win: a recovery week the data
// calls stays one, and a ramp above 8 a week only holds.
// The main race (athlete-focus.js) shapes the days before it: race day has no
// other chips, the day before only an easy session without the gym, and up
// to 3 days before the gym keeps a reserve and long/quality days become endurance.
export function raceDayRole(x, date, eventDate) {
  const left = eventDate ? Math.round((Date.parse(eventDate + "T12:00:00Z") - Date.parse(date + "T12:00:00Z")) / 86400000) : null;
  if (left == null || left < 0 || left > 3) return x;
  if (left === 0 || (left === 1 && x.sport === "gym")) return null;
  const role = left === 1 ? "recovery" : x.sport === "gym" ? "gym_upper" : (x.role === "long" || x.role === "quality") ? "endurance" : x.role;
  return role === x.role ? x : { ...x, role, label: ROLE_LABELS[role], share: x.share != null && SHARE[x.role] ? x.share * SHARE[role] / SHARE[x.role] : SHARE[role], ...(x.sport === "gym" ? {} : { focus: ROLE_FOCUS[role] }) };
}
// The easy days after a race (athlete-focus.js easyDaysAfterRace): no key and no long session of its sport, as the day
// coach keeps them, so the week does not show one the day will not give.
export function rolesAfterRace(roles, weekStart, focus) {
  return [focus?.pastRace, focus?.event, ...(focus?.planRaces || [])].reduce((all, race) => race?.date ? easierAfter(all, weekStart, race) : all, roles);
}
function easierAfter(roles, weekStart, race) {
  const easy = easyDaysAfterRace(race), role = "endurance";
  if (!easy) return roles;
  return roles.map((day, i) => {
    const after = Math.round((Date.parse(weekStart + "T12:00:00Z") - Date.parse(race.date + "T12:00:00Z")) / 86400000) + i;
    if (after < 1 || after > easy) return day;
    return { ...day, items: (day.items || []).map(x => x.sport !== race.sport || !["long", "quality"].includes(x.role) ? x
      : { ...x, role, label: ROLE_LABELS[role], share: x.share != null && SHARE[x.role] ? x.share * SHARE[role] / SHARE[x.role] : SHARE[role], focus: ROLE_FOCUS[role], test: undefined }) };
  });
}
export function weekTargets({ roles = [], ctl = null, lastWeekLoad = 0, weekLoads = null, days = [], today, weekStart, hrvDown = false, rampRate = null, plan = null, eventDate = null, taperDays = 7, strained = false } = {}) {
  const fitness = Number(ctl) > 0 ? Number(ctl) : null;
  if (!fitness) return { status: "no_fitness", items: [] };
  const base = Math.round(fitness * 7);
  const rule = recoveryWeek({ base, weekLoads: weekLoads?.length ? weekLoads : [Number(lastWeekLoad) || 0], hrvDown, plan: Boolean(plan) }), recovery = rule.recovery || Boolean(plan?.light);
  // +5 % raises CTL by about CTL/120 a week, well under the 5–8 a week Friel
  // (TrainingPeaks) calls sustainable; a ramp already above 8 only holds, and
  // so does a strained athlete (week-check.js strainOf).
  const hold = Number(rampRate) > 8 || Boolean(strained);
  const planned = Number(plan?.load) > 0 ? Number(plan.load) : null;
  const dateOf = i => new Date(Date.parse(weekStart + "T12:00:00Z") + i * 86400000).toISOString().slice(0, 10);
  // The taper before the main race (its days by the distance, racePhase): the
  // volume goes down by about 45 % (Bosquet 2007: 41–60 %), for the share of
  // this week's days that fall in it; the intensity stays (ROLE_RANGE).
  const taperFrom = eventDate ? new Date(Date.parse(eventDate + "T12:00:00Z") - taperDays * 86400000).toISOString().slice(0, 10) : null;
  const taper = taperFrom ? 1 - .45 * [0, 1, 2, 3, 4, 5, 6].filter(i => dateOf(i) >= taperFrom && dateOf(i) < eventDate).length / 7 : 1;
  const target = Math.round(base * Math.min(taper < 1 ? taper : Infinity, rule.recovery ? Math.min(.7, planned ?? .7) : planned != null ? (hold ? Math.min(1, planned) : planned) : recovery ? .7 : hold ? 1 : 1.05));
  const info = date => days.find(d => d.date === date) || { done: 0, planned: 0, sports: [] };
  let committed = 0;
  for (let i = 0; i < 7; i++) { const d = info(dateOf(i)); committed += Number(d.done) || 0; if (dateOf(i) >= today) committed += Number(d.planned) || 0; }
  // Open chips: today or later, and not covered by a session of that sport
  // already done or planned that day (two planned rides cover two ride chips).
  const open = [];
  roles.forEach((day, i) => {
    const date = dateOf(i); if (date < today) return;
    const covered = sport => (info(date).sports || []).filter(s => s === sport).length;
    for (const item of day.items || []) { const x = raceDayRole(item, date, eventDate); if (x && (x.slot || 0) >= covered(x.sport)) open.push({ date, ...x }); }
  });
  let remaining = Math.max(0, target - committed - open.filter(x => x.sport === "gym").reduce((s, x) => s + (GYM_TSS[x.role] || 30), 0));
  const endurance = open.filter(x => x.sport !== "gym"), shares = endurance.reduce((s, x) => s + (x.share || 1), 0);
  const items = open.map(x => {
    if (x.sport === "gym") return { date: x.date, sport: x.sport, slot: x.slot || 0, role: x.role, label: x.label, tss: GYM_TSS[x.role] || 30, minutes: (x.role === "gym_upper" ? 60 : 70) - (recovery ? 10 : 0) };
    const [lo, hi] = ROLE_RANGE[x.role] || [.8, 1.6], cap = recovery ? .85 : 1;
    const tss = Math.round(Math.max(lo * fitness * cap, Math.min(hi * fitness * cap, shares ? remaining * (x.share || 1) / shares : 0)));
    const [min, sportMax] = SPORT_MINUTES[x.sport] || [30, 300], max = Math.min(sportMax, ROLE_MAX[x.sport]?.[x.role] ?? sportMax);
    const intensity = (x.sport === "run" ? RUN_IF : x.sport === "swim" ? SWIM_IF : ROLE_IF)[x.role] || .68;
    const minutes = Math.max(min, Math.min(max, round5(tss / (intensity * intensity * 100) * 60)));
    return { date: x.date, sport: x.sport, slot: x.slot || 0, role: x.role, label: x.label, ...(x.test ? { test: x.test } : {}), tss: Math.round(minutes / 60 * intensity * intensity * 100), minutes, intensity };
  });
  const assigned = items.reduce((s, x) => s + x.tss, 0), shortfall = Math.max(0, target - committed - assigned);
  return { status: "ok", ctl: Math.round(fitness), base, target, recovery, rampHold: hold, recoveryReason: rule.reason ?? (plan?.light ? "plan" : null), weekLoads: weekLoads || null, lastWeekLoad: Math.round(lastWeekLoad), committed: Math.round(committed), items, shortfall: !recovery && shortfall > target * .15 ? Math.round(shortfall) : 0 };
}
// Running grows slowly: tendons and bones adapt later than heart and lungs.
// Only in a return after a break (no run in the 14 days before the week, a
// first start too), a week's running (done, planned and proposed together)
// stays within 10 % above the more of last week and the 4-week average; 60 min
// is always allowed for a fresh start. Otherwise `cap` is null: Frandsen 2025
// (5 205 runners) found no link between the week-to-week change and injuries,
// only the one run below (R9, Petr 2026-11-26). `history` is days with
// completed activities.
export const RUN_FLOOR_MINUTES = 60;
// No run in the last 30 days: one run starts at 30 min, as the day coach
// starts it (cycling-coach-v2.js), not up to the whole week's 60 (C7).
export const FIRST_RUN_MINUTES = 30;
const dayShift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
export const isRunActivity = a => /run/i.test(String(a?.type || a?.sport || "")) && !/walk/i.test(String(a?.type || ""));
const runMinutes = list => (list || []).filter(isRunActivity).reduce((n, a) => n + (Number(a.durationHours) || 0) * 60, 0);
// One run, too, stays within 10 % above the longest of the last 30 days
// (Frandsen 2025, BJSM: a longer one raised the injury risk, the weekly change
// did not); +5 min is always allowed, so a short longest run can still grow.
export function weeklyRunCap(history = [], weekStart) {
  const weeks = [1, 2, 3, 4].map(k => { const from = dayShift(weekStart, -7 * k), to = dayShift(weekStart, -7 * (k - 1)); return Math.round((history || []).filter(d => d.date >= from && d.date < to).reduce((n, d) => n + runMinutes(d.daily?.training?.completed), 0)); });
  const base = Math.max(weeks[0], weeks.reduce((a, b) => a + b, 0) / 4);
  const month = (history || []).filter(d => d.date >= dayShift(weekStart, -30) && d.date < weekStart);
  const longest = Math.round(Math.max(0, ...month.flatMap(d => (d.daily?.training?.completed || []).filter(isRunActivity).map(a => (Number(a.durationHours) || 0) * 60))));
  const recent = (history || []).some(d => d.date >= dayShift(weekStart, -14) && d.date < weekStart && runMinutes(d.daily?.training?.completed) > 0);
  const ladder = runReturnLadder(history, weekStart);
  return { cap: ladder ? ladder.cap : recent ? null : Math.max(RUN_FLOOR_MINUTES, round5(base * 1.1)), base: Math.round(base), weeks, longest, single: longest ? Math.max(longest + 5, Math.floor(longest * 1.1 / 5) * 5) : FIRST_RUN_MINUTES, ...(ladder ? { ladder } : {}) };
}
// One ride grows step by step too (Petr 2026-12-23): at most 30 % or 30 min, whichever is more, over the
// longest ride of the last 30 days; a beginner's at most 10 %, an hour always allowed. Coach practice: no
// study gives a limit for cycling. The week and the day coach (cycling-coach-v2.js) share it.
export const rideLimit = (longest, novice = false) => novice ? Math.max(60, round5(longest * 1.1)) : Math.floor(Math.max(longest + 30, longest * 1.3) / 5) * 5;
const isRideActivity = a => /ride|cycl|bike|biking/i.test(String(a?.type || a?.sport || ""));
// The limit from the rides known ([{ day, minutes }]), the one answer for the week and the day coach:
// { longest, single, novice }, or null when nothing is known of an athlete who is no beginner. With no ride in
// 30 days half of the longest one before (as the running ladder after 4 weeks), at least an hour. A week still
// ahead of `today` grows one step for each week between, as the athlete will.
export function rideCapOf(rides = [], from, { ctl = null, today = null } = {}) {
  const now = today && today < from ? mondayOfWeek(today) : from;
  const ahead = Math.floor(Math.round((Date.parse(from) - Date.parse(now)) / 86400000) / 7), base = ahead > 0 ? now : from;
  const before = rides.filter(r => r.day < from), longestOf = list => Math.round(Math.max(0, ...list.map(r => Number(r.minutes) || 0)));
  const novice = Number(ctl) > 0 ? Number(ctl) < NOVICE_CTL : before.filter(r => r.day >= dayShift(base, -28)).length < 4;
  const longest = longestOf(before.filter(r => r.day >= dayShift(base, -30))), older = longest ? 0 : longestOf(before);
  let single = longest ? rideLimit(longest, novice) : novice ? 60 : older ? Math.max(60, round5(older / 2)) : null;
  if (single == null) return null;
  for (let k = 0; k < ahead; k++) single = rideLimit(single, novice);
  return { longest, single, novice };
}
export const weeklyRideCap = (history = [], weekStart, options = {}) => rideCapOf((history || []).flatMap(d => (d.daily?.training?.completed || []).filter(isRideActivity).map(a => ({ day: d.date, minutes: (Number(a.durationHours) || 0) * 60 }))), weekStart, options);
// When a beginner's intervals start, one rule for the week and the day (Petr 2026-12-23): after three weeks with
// at least two sessions of the sport, one weaker week among the last four allowed. `days`: the dates of the
// sport's sessions. { ready, from }: from is the Monday they can start at the earliest.
export function intervalStart(days = [], monday, today = null) {
  const now = today && today < monday ? mondayOfWeek(today) : monday, set = [...new Set(days)];
  const weeks = [1, 2, 3, 4].filter(k => set.filter(d => d >= dayShift(now, -7 * k) && d < dayShift(now, -7 * (k - 1))).length >= 2).length;
  const from = dayShift(now, 7 * Math.max(0, 3 - weeks));
  return { ready: from <= monday, from };
}
// Is the athlete new to the sport and still without intervals in the week of `monday`? null, or { from }.
// Riding and running: fitness under 15 or unknown; running and swimming: the level Beginner (Profile), since a
// fit cyclist is new to running and swimming is a skill; a swimmer also with fewer than 4 swims in 4 weeks.
export function noviceIn(sport, { ctl = null, beginner = false, days = [], monday, today = null } = {}) {
  const start = intervalStart(days, monday, today);
  if (start.ready) return null;
  const now = today && today < monday ? mondayOfWeek(today) : monday, few = new Set(days.filter(d => d < now && d >= dayShift(now, -28))).size < 4;
  const fresh = sport === "swim" ? beginner || few : (sport === "run" && beginner) || !(Number(ctl) >= NOVICE_CTL);
  return fresh ? { from: start.from } : null;
}
// The week's novice sports: { ride: { from }, … }. `history`: days with their done activities, `beginner`: { run, swim }.
export function noviceSports(history = [], monday, { ctl = null, beginner = {}, today = null } = {}) {
  const dates = re => (history || []).filter(d => (d.daily?.training?.completed || []).some(a => re.test(String(a?.type || a?.sport || "")))).map(d => d.date), RE = { ride: /ride|cycl|bike|biking/i, run: /run/i, swim: /swim/i };
  return Object.fromEntries(Object.entries(RE).map(([s, re]) => [s, noviceIn(s, { ctl, beginner: Boolean(beginner?.[s]), days: dates(re), monday, today })]).filter(([, v]) => v));
}
export function capRideLength(targets, rideCap) {
  if (!rideCap || !targets?.items) return targets;
  return { ...targets, items: targets.items.map(x => x.sport !== "ride" || x.role === "race" || x.plan?.kind === "test" || x.minutes <= rideCap.single ? x : { ...x, minutes: rideCap.single, tss: Math.round((Number(x.tss) || 0) * rideCap.single / x.minutes), capped: true, cappedFrom: x.cappedFrom ?? x.minutes }), rideCap };
}
// R3 (Petr 2026-11-26): the week's running after a break comes back in steps
// of the average week of the 4 weeks before it: after 14 to 27 days 70, 85,
// 100 %, after 28 to 56 days 50, 70, 85, 100 % (coach practice, an estimate).
// A longer break, or none run before it in the history read (84 days), keeps
// the first-start rule (60 min, +10 %). null outside a return.
export function runReturnLadder(history = [], weekStart) {
  const days = [...new Set((history || []).filter(d => d.date < weekStart && runMinutes(d.daily?.training?.completed) > 0).map(d => d.date))].sort();
  const gapDays = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);
  // The last gap of 14 days or more: before weekStart (going on) or between two runs.
  let start = null, back = null;
  const stops = [...days, weekStart];
  for (let i = stops.length - 1; i > 0; i--) if (gapDays(stops[i - 1], stops[i]) >= 14) { start = stops[i - 1]; back = i < days.length ? stops[i] : weekStart; break; }
  if (!start) return null;
  const gap = gapDays(start, back);
  if (gap > 56) return null;
  const steps = gap >= 28 ? [0.5, 0.7, 0.85, 1] : [0.7, 0.85, 1];
  const week = Math.floor(gapDays(back, weekStart) / 7) + (back < weekStart && gapDays(back, weekStart) % 7 ? 1 : 0);
  if (week >= steps.length - 1) return null;
  const before = (history || []).filter(d => d.date > dayShift(start, -28) && d.date <= start).reduce((n, d) => n + runMinutes(d.daily?.training?.completed), 0) / 4;
  if (!(before > 0)) return null;
  return { cap: Math.max(RUN_FLOOR_MINUTES, round5(before * steps[week])), share: steps[week], week: week + 1, gap, before: Math.round(before) };
}
// Proposed runs share what is left under the cap, at least 20 min each: a run
// that would get less is left out (the shortest first) and the rest share again.
export function capRunVolume(targets, runCap, committed = 0) {
  if (!runCap || !["ok", "estimated"].includes(targets?.status)) return targets;
  if (runCap.single) targets = { ...targets, items: targets.items.map(x => x.sport !== "run" || x.role === "race" || x.minutes <= runCap.single ? x : { ...x, minutes: runCap.single, tss: Math.round(runCap.single / 60 * (x.intensity || RUN_IF[x.role] || .78) ** 2 * 100), capped: true, cappedFrom: x.minutes }) };
  const runs = targets.items.filter(x => x.sport === "run"), proposed = runs.reduce((n, x) => n + x.minutes, 0), room = runCap.cap == null ? Infinity : Math.max(0, runCap.cap - committed);
  const info = { ...runCap, committed: Math.round(committed), proposed, limited: false };
  if (!runs.length || proposed <= room) return { ...targets, runCap: info };
  // A race's run is never shortened or left out (a triathlon's run leg too): the other runs share what it leaves.
  const race = runs.filter(x => x.role === "race"), left = Math.max(0, room - race.reduce((n, x) => n + x.minutes, 0));
  // Rounded to 5 min, or down when rounding would pass the room.
  // Never over the longest single run, also after a run left out made the others' share bigger.
  const single = runCap.single ? Math.floor(runCap.single / 5) * 5 : Infinity;
  const share = list => { const total = list.reduce((n, x) => n + x.minutes, 0), near = list.map(x => round5(x.minutes * left / total)); return (near.reduce((a, b) => a + b, 0) <= left ? near : list.map(x => Math.floor(x.minutes * left / total / 5) * 5)).map(m => Math.min(m, single)); };
  let kept = runs.filter(x => x.role !== "race"), shares = share(kept);
  // Only races: nothing to share, nothing limited.
  if (!kept.length) return { ...targets, runCap: info };
  while (kept.length && Math.min(...shares) < 20) { const out = shares.indexOf(Math.min(...shares)); kept = kept.filter((_, i) => i !== out); shares = kept.length ? share(kept) : []; }
  const items = targets.items.filter(x => x.sport !== "run" || x.role === "race" || kept.includes(x)).map(x => { if (x.sport !== "run" || x.role === "race") return x; const minutes = shares[kept.indexOf(x)], intensity = x.intensity || RUN_IF[x.role] || .78; return { ...x, minutes, tss: Math.round(minutes / 60 * intensity * intensity * 100), capped: true, cappedFrom: x.cappedFrom ?? x.minutes }; });
  return { ...targets, items, runCap: { ...info, proposed: items.filter(x => x.sport === "run").reduce((n, x) => n + x.minutes, 0), limited: true, out: runs.filter(x => x.role !== "race" && !kept.includes(x)).map(x => x.date) } };
}
// Running minutes a day adds to the week: the done runs before today, the
// planned ones after it, and today the planned run until a done run (taken
// for the same one) is as long.
export const committedRunMinutes = (date, today, planned = 0, done = 0) => date > today ? planned : date < today ? done : Math.max(planned, done);
export function targetFor(targets, date, sport) { return (targets?.items || []).find(x => x.date === date && x.sport === sport) || null; }
