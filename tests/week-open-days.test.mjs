// A day and sport the athlete chose never disappears without a word: the week's
// proposal says why there is no workout and offers a day or a length that works.
import test from 'node:test';
import assert from 'node:assert/strict';
import { weekProposal } from '../src/adaptive-week.js';
import { sanitizeWeekPlan } from '../src/week-planner.js';
import { withLang } from '../src/lang.js';

const start = '2026-12-21', today = start, day = i => new Date(Date.parse(start + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10);
const week = (fill = {}) => ({ days: Array.from({ length: 7 }, (_, i) => ({ date: day(i), daily: { training: { completed: [], planned: [], ...fill[i] } } })) });
const fitness = { wellness: [{ id: '2026-12-20', ctl: 50, tsb: 0, ctlLoad: 50 }] };
const history = Array.from({ length: 56 }, (_, i) => ({ date: day(i - 56), daily: { training: { completed: i % 2 ? [{ type: 'Run', durationHours: 1, tss: 50 }] : [{ type: 'Ride', durationHours: 1.5, tss: 70 }] } } }));
const prefs = (days, minutes = {}, more = {}) => sanitizeWeekPlan({ days: Array.from({ length: 7 }, (_, i) => days[i] || []), availability: Array.from({ length: 7 }, (_, i) => ({ minutes: minutes[i] ?? 90 })), ...more });
const propose = (p, more = {}) => withLang('en', () => weekProposal({ prefs: p, start, today, week: week(), fitness, history, ...more }));

test('a ride on a day with 20 free minutes stays open, with the shortest ride or the nearest day it fits', async () => {
  const { open, items } = await propose(prefs({ 2: ['ride'], 5: ['ride'] }, { 2: 20, 3: 0 }));
  assert.equal(items.some(x => x.date === day(2)), false);
  assert.equal(open.length, 1);
  const x = open[0];
  assert.deepEqual([x.date, x.sport, x.slot, x.kind], [day(2), 'ride', 0, 'time']);
  assert.equal(x.reason, 'Only 20 min free, a ride needs at least 30.');
  assert.equal(x.shorter.minutes, 30);
  assert.equal(x.move.date, day(1), 'the rest day (Thursday) is not offered');
});

test('a day with no time at all offers only another day', async () => {
  const [x] = (await propose(prefs({ 2: ['ride'], 5: ['ride'] }, { 2: 5 }))).open;
  assert.equal(x.shorter, undefined);
  assert.ok(x.move.minutes >= 30 && x.move.minutes <= 90 && x.move.minutes % 5 === 0);
});

test('two sports on a day too short for both: one is made, the other says why', async () => {
  const { open, items } = await propose(prefs({ 2: ['ride', 'gym'] }, { 2: 50 }));
  assert.equal(items.filter(x => x.date === day(2)).length, 1);
  assert.equal(open.length, 1);
  assert.equal(open[0].kind, 'time');
  assert.notEqual(open[0].sport, items.find(x => x.date === day(2)).sport);
});

test('no day has room: the reason stays, without a day to move to', async () => {
  const none = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(i => [i, 10]));
  const [x] = (await propose(prefs({ 2: ['ride'] }, none))).open;
  assert.equal(x.kind, 'time');
  assert.equal(x.move, undefined);
});

test('the day to move to has no match, no second workout of the sport and at most one other sport', async () => {
  const events = Array.from({ length: 7 }, (_, i) => i === 1 ? [{ type: 'Soccer', kind: 'match', minutes: 90 }] : []);
  const p = prefs({ 2: ['ride'], 3: ['ride'], 4: ['run', 'gym'] }, { 2: 20 }, { events });
  assert.deepEqual((await propose(p)).open.find(x => x.date === day(2)).move?.date, day(1 - 1));
});

test('a sport off in Settings, a paused one and a paused plan say so', async () => {
  const off = (await propose(prefs({ 2: ['swim'], 3: ['ride'] }), { focus: { sports: ['ride'] } })).open;
  assert.deepEqual(off.map(x => [x.sport, x.kind, x.reason]), [['swim', 'off', 'Swim is off in Settings.']]);
  const paused = await propose(prefs({ 2: ['run'], 3: ['ride'] }), { state: { memories: ['Sore knee'], memoryMeta: { 'Sore knee': { pausedSports: ['run'] } } } });
  assert.deepEqual(paused.open.map(x => [x.sport, x.kind, x.reason]), [['run', 'paused', 'Run is paused for now.']]);
  const status = await propose(prefs({ 2: ['ride'], 3: ['run'] }), { state: { status: 'vacation' } });
  assert.deepEqual(status.open.map(x => x.kind), ['status', 'status']);
  assert.equal(status.open[0].move, undefined);
});

test('race day and the gym the day before it say so', async () => {
  const { open } = await propose(prefs({ 3: ['gym'], 4: ['ride'] }), { focus: { event: { date: day(4), daysLeft: 4 } } });
  assert.deepEqual(open.map(x => [x.date, x.kind]), [[day(3), 'race'], [day(4), 'race']]);
});

test('a run over the weekly running limit says so', async () => {
  const beginner = Array.from({ length: 56 }, (_, i) => ({ date: day(i - 56), daily: { training: { completed: [] } } }));
  const { open, items } = await propose(prefs({ 1: ['run'], 2: ['run'], 3: ['run'], 4: ['run'], 5: ['run'], 6: ['run'] }), { history: beginner });
  assert.ok(items.filter(x => x.sport === 'run').length < 6);
  assert.equal(open.length + items.filter(x => x.sport === 'run').length, 6);
  assert.ok(open.every(x => x.kind === 'run_cap'));
});

test('a workout made, done, or already planned is not open; nor a day that passed or one the coach picked', async () => {
  assert.deepEqual((await propose(prefs({ 2: ['ride'], 5: ['run'] }))).open, []);
  const done = await propose(prefs({ 0: ['ride'] }, { 0: 60 }), { week: week({ 0: { completed: [{ type: 'Ride', durationHours: 1, tss: 50 }] } }) });
  assert.deepEqual(done.open, []);
  const past = await withLang('en', () => weekProposal({ prefs: prefs({ 0: ['ride'] }, { 0: 10 }), start, today: day(2), week: week(), fitness, history }));
  assert.deepEqual(past.open, []);
  const auto = await propose(prefs({}, Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(i => [i, 10]))));
  assert.deepEqual(auto.open, []);
});

test('two open days get two different days, and what is given away counts', async () => {
  const { open } = await propose(prefs({ 1: ['ride'], 3: ['ride'] }, { 1: 20, 3: 20 }));
  const [a, b] = open.map(x => x.move.date);
  assert.equal(open.length, 2);
  assert.notEqual(a, b);
  const one = await propose(prefs({ 1: ['ride'], 3: ['run'] }, { 0: 0, 1: 10, 2: 60, 3: 10, 4: 0, 5: 0, 6: 0 }));
  assert.ok(one.open.reduce((n, x) => n + (x.move?.minutes || 0), 0) <= 60, 'one free hour is not given twice');
});

test('the offer keeps the limits of the plan: after an illness, before a race and for running', async () => {
  const back = await propose(prefs({ 1: ['ride'] }, { 1: 10 }), { state: { status: 'active', recoveredAt: start } });
  assert.ok(back.open[0].move.minutes <= (back.limits.caps[Math.round((Date.parse(back.open[0].move.date) - Date.parse(start)) / 86400000)] ?? Infinity));
  const race = await propose(prefs({ 1: ['ride'] }, { 0: 0, 1: 10, 2: 0, 4: 0, 5: 0, 6: 0 }), { focus: { event: { date: day(4), daysLeft: 4 } } });
  assert.equal(race.open[0].move, undefined, 'nothing moves to the day before the race');
  const { openDays } = await import('../src/week-open-days.js');
  const run = runRoom => withLang('en', () => openDays({ asked: [[], ['run'], [], [], [], [], []], start, today, prefs: prefs({ 1: ['run'] }, { 1: 10 }), skipped: [{ date: day(1), sport: 'run', slot: 0, minutes: 50 }], runRoom }))[0];
  assert.equal(run(30).move.minutes, 30);
  assert.equal(run(10).move, undefined);
  assert.equal(run(10).shorter, undefined);
});

test('the reason never contradicts itself: time enough for a short one says what is left', async () => {
  const { openDays } = await import('../src/week-open-days.js');
  const [x] = withLang('en', () => openDays({ asked: [[], ['swim', 'gym'], [], [], [], [], []], start, today, prefs: prefs({ 1: ['swim', 'gym'] }, { 1: 20 }), skipped: [{ date: day(1), sport: 'swim', slot: 0, minutes: 45 }], items: [{ date: day(1), sport: 'gym', minutes: 0 }] }));
  assert.equal(x.reason, 'Only 20 min left that day.');
  assert.deepEqual(x.shorter, { minutes: 20 });
});

test('a moved or shorter ride says whether it is outside or inside', async () => {
  const [x] = (await propose(prefs({ 2: ['ride'] }, { 2: 20 }))).open;
  assert.ok(['indoor', 'outdoor'].includes(x.move.environment));
  assert.ok(['indoor', 'outdoor'].includes(x.shorter.environment));
});

test('a day keeps its own free time in its reason when it was offered to another day', async () => {
  const { openDays } = await import('../src/week-open-days.js');
  const open = withLang('en', () => openDays({ asked: [[], ['ride'], ['gym'], [], [], [], []], start, today, prefs: prefs({}, { 0: 0, 1: 10, 2: 60, 3: 0, 4: 0, 5: 0, 6: 0 }),
    skipped: [{ date: day(1), sport: 'ride', slot: 0, minutes: 60 }, { date: day(2), sport: 'gym', slot: 0, minutes: 60 }] }));
  assert.equal(open[0].move.date, day(2));
  assert.equal(open[1].reason, 'Only 60 min left that day.');
});
