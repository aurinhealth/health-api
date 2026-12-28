import test from 'node:test';
import assert from 'node:assert/strict';
import { proposeEmptyDays, usualSports } from '../src/adaptive-week.js';
import { sanitizeWeekPlan } from '../src/week-planner.js';
import { adjustWeekByChip, adjustWeekByTextRules } from '../src/coach-sunday-week.js';
import { withLang } from '../src/lang.js';
import { shiftDate } from '../src/dashboard-shared.js';

// Petr 2026-12-27: after some weeks the coach knows on which days and which sport the
// athlete trains, and next week's proposal follows it.
const START = '2026-12-28', SUNDAY = '2026-12-27';
const history = (usual, weeks = 8) => Array.from({ length: weeks * 7 }, (_, i) => ({
  date: shiftDate(START, i - weeks * 7),
  daily: { training: { completed: (usual[i % 7] || []).map(type => ({ type, durationHours: 1 })) } }
}));
const prefs = (minutes, extra = {}) => sanitizeWeekPlan({ availability: minutes.map(m => ({ minutes: m })), ...extra });
const propose = (days, more = {}) => proposeEmptyDays({ prefs: prefs([60, 45, 0, 60, 0, 150, 0], { weeklyActivities: 4 }), start: START, today: SUNDAY, week: {}, history: days, ...more }).days;
const USUAL = { 0: ['WeightTraining'], 1: ['Run'], 3: ['WeightTraining'], 5: ['Ride'] };

test('a week without chosen days keeps each sport on the weekday it is usually done', () => {
  assert.deepEqual(propose(history(USUAL)), [['gym'], ['run'], [], ['gym'], [], ['ride'], []]);
});

test('a weekday counts as usual from three of the last six weeks, once is no habit', () => {
  const days = history(USUAL);
  days.find(d => d.date === '2026-12-23').daily.training.completed.push({ type: 'Swim', durationHours: 1 });
  assert.deepEqual(usualSports(days, SUNDAY), [['gym'], ['run'], [], ['gym'], [], ['ride'], []]);
  assert.deepEqual(usualSports(history(USUAL, 2), SUNDAY), Array(7).fill([]));
  assert.deepEqual(usualSports([], SUNDAY), Array(7).fill([]));
});

test('days in a row stay when the athlete trains that way', () => {
  const days = propose(history({ 0: ['Run'], 1: ['Run'], 2: ['Run'], 3: ['Run'] }), { prefs: prefs(Array(7).fill(60), { weeklyActivities: 4 }) });
  assert.deepEqual(days, [['run'], ['run'], ['run'], ['run'], [], [], []]);
});

test('a sport turned off in Settings, no time and the number of sessions still win over the habit', () => {
  assert.ok(!propose(history(USUAL), { focus: { sport: 'running', sports: ['run', 'strength'] } }).flat().includes('ride'));
  assert.deepEqual(propose(history(USUAL), { prefs: prefs([60, 0, 0, 60, 0, 150, 0], { weeklyActivities: 4 }) })[1], []);
  assert.equal(propose(history(USUAL), { prefs: prefs([60, 45, 0, 60, 0, 150, 0], { weeklyActivities: 2 }) }).flat().length, 2);
});

test('a main sport without its usual day still gets one', () => {
  assert.ok(propose(history({ 0: ['WeightTraining'], 1: ['WeightTraining'], 3: ['WeightTraining'], 5: ['WeightTraining'] }), { focus: { sport: 'cycling', mains: ['ride'], sports: ['ride', 'strength'] } }).flat().includes('ride'));
});

test('the days the athlete chose in Weekly plan stay as chosen', () => {
  const own = [['run'], [], ['gym'], [], [], [], ['ride']];
  assert.deepEqual(propose(history(USUAL), { prefs: prefs(Array(7).fill(60), { days: own }) }), own);
});

const at = i => shiftDate(START, i);
const WEEK = [[0, 'gym', 'gym_full', 60], [1, 'run', 'quality', 45], [2, 'ride', 'endurance', 60], [3, 'gym', 'gym_upper', 60], [5, 'ride', 'long', 150]]
  .map(([i, sport, role, minutes]) => ({ date: at(i), sport, role, minutes }));
const say = (text, options = {}, lang = 'en', items = WEEK) => withLang(lang, () => adjustWeekByTextRules(items, text, { start: START, today: SUNDAY, ...options }));
const on = (result, i) => result.items.filter(x => x.date === at(i)).map(x => x.role);

test('"I can\'t on Tuesday" moves that session to a free day', () => {
  for (const [text, lang] of [["I can't train on Tuesday", 'en'], ['I can’t on Tuesday', 'en'], ['No time on Tuesday', 'en'], ["I'm away Tuesday", 'en'], ['V úterý nemůžu', 'cs'], ['v úterý nemám čas', 'cs']]) {
    const r = say(text, {}, lang);
    assert.ok(r, text);
    assert.deepEqual(on(r, 1), [], text);
    assert.equal(r.items.length, WEEK.length, text);
    assert.ok(r.items.some(x => x.role === 'quality' && [2, 4, 6].includes((Date.parse(x.date) - Date.parse(START)) / 864e5)), text);
  }
});

test('more days and a range of days are all left free', () => {
  for (const [text, days, lang] of [["I can't on Tuesday and Thursday", [1, 3], 'en'], ['V úterý a ve čtvrtek nemůžu', [1, 3], 'cs'], ["I'm away Friday to Sunday", [4, 5, 6], 'en'], ['Od pátku do neděle jsem pryč', [4, 5, 6], 'cs']]) {
    const r = say(text, {}, lang);
    assert.ok(r, text);
    for (const d of days) assert.deepEqual(on(r, d), [], text);
  }
  const rest = say('volno v úterý a ve čtvrtek', {}, 'cs');
  assert.equal(rest.items.length, WEEK.length - 2);
});

test('without a free day the key session stays and an easier one goes', () => {
  const r = say("I can't on Friday, Saturday and Sunday");
  assert.ok(r.items.some(x => x.role === 'long'), 'the long ride is kept');
  assert.equal(r.items.length, WEEK.length - 1);
  assert.ok(!r.items.some(x => x.role === 'endurance'), 'the easy ride makes room');
  assert.match(r.reply, /ride/);
});

test('a day gone by and a day without time never take a session', () => {
  const minutes = [60, 60, 60, 60, 0, 150, 60];
  const r = say("I can't on Tuesday", { minutes });
  assert.deepEqual([on(r, 4), on(r, 6), on(r, 2)], [[], ['endurance'], ['quality']]);
  const late = say("I can't on Saturday", { today: at(5), minutes: Array(7).fill(null) });
  assert.deepEqual(on(late, 6), ['long']);
});

test('only the sport named moves, and sentences with a wish of their own are left to the coach', () => {
  const two = [...WEEK, { date: at(1), sport: 'gym', role: 'gym_upper', minutes: 30 }];
  assert.deepEqual(on(say("I can't run on Tuesday", {}, 'en', two), 1), ['gym_upper']);
  assert.equal(say('I can only train on Tuesday'), null);
  assert.equal(say("I can't except Tuesday"), null);
  const moved = say("I can't do the long ride on Saturday but Sunday works");
  assert.deepEqual(on(moved, 6), ['long']);
});

test('a day that is free already changes nothing and says so', () => {
  const r = say("I can't on Friday");
  assert.deepEqual(r.items, WEEK);
  assert.match(r.reply, /already/);
});

test('with fewer sessions than usual days the main sport keeps its day', () => {
  const cyclist = { sport: 'cycling', mains: ['ride'] };
  assert.deepEqual(propose(history(USUAL), { focus: cyclist, prefs: prefs([60, 45, 0, 60, 0, 150, 0], { weeklyActivities: 3 }) })[5], ['ride']);
  const runner = history({ 0: ['Run'], 1: ['Run'], 2: ['Run'], 3: ['Run'], 6: ['Ride'] });
  const days = propose(runner, { focus: { sport: 'running', mains: ['run'] }, prefs: prefs(Array(7).fill(90), { weeklyActivities: 4 }) });
  assert.deepEqual(days[6], ['ride']);
});

test('the second sport of a day is used when the first is off, and a main sport without a day keeps its share', () => {
  const two = history({ 1: ['Ride', 'Run'], 5: ['Ride', 'Run'] });
  const off = propose(two, { focus: { sport: 'running', sports: ['run'] }, prefs: prefs(Array(7).fill(60), { weeklyActivities: 2 }) });
  assert.deepEqual([off[1], off[5]], [['run'], ['run']]);
  const days = propose(history({ 0: ['WeightTraining'], 3: ['WeightTraining'], 1: ['Run'], 5: ['Run'] }), { focus: { sport: 'cycling', mains: ['ride'] }, prefs: prefs(Array(7).fill(60), { weeklyActivities: 4 }) });
  assert.ok(days.flat().includes('ride'));
  assert.ok(days[0][0] === 'gym' || days[3][0] === 'gym');
  assert.ok(days[1][0] === 'run' || days[5][0] === 'run');
});

test('a triathlete keeps the usual days within the split', () => {
  const tri = history({ 0: ['Swim'], 1: ['Run'], 2: ['Ride'], 3: ['Swim'], 5: ['Ride'], 6: ['Run'] });
  const days = propose(tri, { focus: { sport: 'triathlon' }, split: { sessions: { ride: 2, run: 2, swim: 2 } }, prefs: prefs(Array(7).fill(90), { weeklyActivities: 6 }) });
  assert.deepEqual(days, [['swim'], ['run'], ['ride'], ['swim'], [], ['ride'], ['run']]);
});

test('a sentence that says more than the days is not cut short', () => {
  for (const [text, lang] of [["I can't on Tuesday, Friday works", 'en'], ["I'm away until Wednesday", 'en'], ['nemůžu od středy', 'cs'], ['do středy nemůžu', 'cs'], ["I can't wait for Saturday's long ride", 'en'],
    ["I'm not busy on Tuesday", 'en'], ["I can't on Tuesday, the rest is fine", 'en'], ["I can't on Tuesday morning", 'en'], ["I can't run on Tuesday morning", 'en'], ["I can't on Tuesday, easier week please", 'en'],
    ["I can't on Tuesday, train on Friday", 'en'], ["I can't on Tuesday, long ride on Sunday", 'en'], ['o víkendu a v pátek nemůžu', 'cs'],
    ['Skip Tuesday but keep Thursday', 'en'], ['v úterý nemůžu, dej to na pátek', 'cs']]) assert.equal(say(text, {}, lang), null, text);
  assert.deepEqual(on(say("I can't run on Tuesday, make it Friday"), 4), ['quality']);
  for (const [text, lang] of [['Rest on Tuesday and move the run to Friday', 'en'], ['volno v úterý, běh dej na pátek', 'cs']]) assert.deepEqual(on(say(text, {}, lang), 4), ['quality'], text);
  assert.equal(say('Rest on Tuesday, long ride on Saturday'), null);
  for (const [text, lang] of [["I can't this weekend", 'en'], ['o víkendu nemůžu', 'cs']]) assert.deepEqual(on(say(text, {}, lang), 5), [], text);
  const range = say('od pondělka do středy nemůžu', {}, 'cs');
  for (const d of [0, 1, 2]) assert.deepEqual(on(range, d), []);
  const swim = [...WEEK, { date: at(1), sport: 'swim', role: 'endurance', minutes: 30 }];
  assert.deepEqual(on(say('v úterý nemůžu plavat', {}, 'cs', swim), 1), ['quality']);
});

test('a race never moves, a match day is not free and a long ride gets shorter before it goes', () => {
  const race = [...WEEK.slice(0, 4), { date: at(5), sport: 'ride', role: 'race', minutes: 120 }];
  for (const text of ["I can't on Saturday", 'Swap Tuesday and Saturday', 'Move the run to Saturday']) {
    const r = say(text, {}, 'en', race);
    assert.deepEqual(r.items, race, text);
    assert.match(r.reply, /race stays/, text);
  }
  assert.deepEqual(on(say("I can't on Tuesday", { busy: [4] }), 4), []);
  const r = say("I can't on Saturday", { minutes: [60, 60, 60, 60, 0, 150, 60] });
  assert.equal(r.items.find(x => x.role === 'long')?.minutes, 60);
  assert.match(r.reply, /Sunday \(60 min\)/);
});

test('intervals do not land the day before the long ride when an easy day can swap', () => {
  const r = say("I can't on Tuesday and Thursday");
  assert.deepEqual([2, 4, 5, 6].map(i => on(r, i)), [['quality'], ['endurance'], ['long'], ['gym_upper']]);
  assert.match(r.reply, /intervals to Wednesday/i);
  assert.match(r.reply, /Intervals stay clear of Saturday's long ride\.$/);
  assert.equal(r.items.length, WEEK.length);
});

test('a triathlete keeps every sport of the split when a usual day would take the only day of another', () => {
  const days = propose(history({ 0: ['Run'], 1: ['Run'], 2: ['Swim'] }), { focus: { sport: 'triathlon' }, split: { sessions: { ride: 1, run: 1, swim: 1 } }, prefs: prefs([90, 25, 20, 0, 0, 0, 0], { weeklyActivities: 3 }) });
  assert.deepEqual(days.slice(0, 3), [['ride'], ['run'], ['swim']]);
});

test('a race survives rest days and the quick options', () => {
  const race = [...WEEK.slice(0, 4), { date: at(5), sport: 'ride', role: 'race', minutes: 150 }];
  for (const text of ['Rest on Saturday', 'Rest on Thursday and Saturday']) assert.deepEqual(say(text, {}, 'en', race).items, race, text);
  for (const chip of ['lighter', 'fewer_days', 'move_long']) {
    const r = withLang('en', () => adjustWeekByChip(race, chip, { start: START }));
    assert.deepEqual(r.items.find(x => x.role === 'race'), race[4], chip);
  }
  assert.deepEqual(withLang('en', () => adjustWeekByChip([race[4]], 'fewer_days', { start: START })).items, [race[4]]);
});

test('a "don\'t" is never read as a wish to do it', () => {
  for (const [text, lang] of [["I can't run on Tuesday, don't move it to Friday", 'en'], ["Don't skip Tuesday", 'en'], ['Do not move the long ride to Sunday', 'en'], ['v úterý nemůžu běhat, nedávej to na pátek', 'cs'], ['nepřesouvej běh na pátek', 'cs']]) assert.equal(say(text, {}, lang), null, text);
  assert.deepEqual(on(say('přesuň běh na pátek nebo v pátek', {}, 'cs'), 4), ['quality']);
});

test('days ruled out earlier stay free until the athlete asks for them', () => {
  const first = say("I can't on Tuesday");
  assert.deepEqual(first.blocked, [{ day: 1, sport: null }]);
  const second = say("I can't on Wednesday", { blocked: first.blocked }, 'en', first.items);
  assert.deepEqual([on(second, 1), on(second, 2)], [[], []]);
  assert.deepEqual(second.blocked.map(b => b.day), [1, 2]);
  const back = say('Move the run to Tuesday', { blocked: second.blocked }, 'en', second.items);
  assert.deepEqual(on(back, 1), ['quality']);
  assert.deepEqual(back.blocked.map(b => b.day), [2]);
  assert.deepEqual(say("I can't run on Tuesday").blocked, [{ day: 1, sport: 'run' }]);
  assert.deepEqual(say('Rest day on Tuesday').blocked, [{ day: 1, sport: null }]);
  const long = withLang('en', () => adjustWeekByChip(WEEK, 'move_long', { start: START, blocked: [{ day: 6, sport: null }] }));
  assert.deepEqual(long.items, WEEK);
});

test('the session that moves is the one on the day named', () => {
  const runs = [{ date: at(0), sport: 'run', role: 'endurance', minutes: 45 }, { date: at(3), sport: 'run', role: 'quality', minutes: 50 }];
  const r = say("I can't run on Thursday, make it Friday", {}, 'en', runs);
  assert.deepEqual([on(r, 0), on(r, 3), on(r, 4)], [['endurance'], [], ['quality']]);
  assert.deepEqual(on(say('Move the run from Thursday to Friday', {}, 'en', runs), 0), ['endurance']);
  assert.equal(say("I can't on Tuesday, move the run to Saturday"), null, 'the ride must not land on Tuesday');
});

test('a session asked for by name does not go to a match day', () => {
  for (const text of ['Move the run to Friday', 'Swap Tuesday and Friday']) {
    const r = say(text, { busy: [4] });
    assert.deepEqual(r.items, WEEK, text);
    assert.match(r.reply, /match on Friday/);
  }
});

test('a shortened long ride keeps away from a hard day when another day has room', () => {
  const week = [{ date: at(1), sport: 'run', role: 'quality', minutes: 45 }, { date: at(5), sport: 'ride', role: 'long', minutes: 180 }];
  const r = say("I can't on Saturday and Sunday", { minutes: [30, 60, 120, 30, 90, 0, 0] }, 'en', week);
  assert.deepEqual(r.items.find(x => x.role === 'long'), { ...week[1], date: at(4), minutes: 90 });
});
