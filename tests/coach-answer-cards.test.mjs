// The cards under a coach's answer (src/coach-answer-cards.js): the done
// workout a question is about and 30 nights against the same dates a year ago.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COMPARE_DAYS, askedDoneWorkout, asksSleepYearAgo, doneWorkoutCard, sleepYearCard, sleepYearFacts } from '../src/coach-answer-cards.js';
import { daySessions } from '../src/app-training.js';

const DATE = '2026-10-08'; // a Thursday
const day = (offset, from = DATE) => new Date(Date.parse(from + 'T12:00:00Z') + offset * 864e5).toISOString().slice(0, 10);

test('a question about one done workout names its sport, day and part of the day', () => {
  const is = (m, sport, date, part = null) => assert.deepEqual(askedDoneWorkout(m, DATE), { sport, date, part }, m);
  is('How was my run this morning?', 'run', DATE, 'morning');
  is('Jak se mi povedla včerejší jízda?', 'ride', '2026-10-07');
  is('Jaký byl můj dnešní běh?', 'run', DATE);
  is('Zhodnoť mi trénink', null, null);
  is('How did my ride go on Sunday?', 'ride', '2026-10-04');
  is('Jak dopadlo plavání v pondělí?', 'swim', '2026-10-05');
  is('Review my last workout', null, null);
  is('How was yesterday’s gym session?', 'strength', '2026-10-07');
  is('Wie war mein Lauf heute?', 'run', DATE);
});

test('plans, stretches, several workouts and other subjects get no workout card', () => {
  for (const m of ['How should I run tomorrow?', 'Jak jsem trénoval tento týden?', 'What is my next workout?', 'Naplánuj mi běh na zítra', 'How were my runs this month?', 'How did I sleep?', 'Jak jsem spal?', 'Jak běžet v zimě?', 'Should I ride today?',
    'How was my run compared with the ride?', 'I only have 50 minutes today. What can I fit in?', 'How has my training been this year?', 'Jak zlepšit běh?', ''])
    assert.equal(askedDoneWorkout(m, DATE), null, m);
});

const activity = (id, type, start, extra = {}) => ({ id, name: extra.name || type, type, source: 'intervals', start, durationHours: 0.7, tss: 40, payload: { distance: 8200 }, ...extra });
const withDay = (date, completed, more = {}) => ({ date, daily: { training: { completed, planned: [], ...more } } });
const sessionsOf = async d => daySessions(d.date, DATE, d.daily.training).sessions;

test('the card is the same session Training shows, the one that fits the question', async () => {
  const days = [withDay(DATE, [activity('i1', 'Run', DATE + 'T07:10:00', { name: 'Morning run' }), activity('i2', 'Run', DATE + 'T18:00:00', { name: 'Evening run' }), activity('i3', 'Ride', DATE + 'T12:30:00')]), withDay(day(-1), [activity('i4', 'Swim', day(-1) + 'T07:00:00')])];
  const card = message => doneWorkoutCard({ message, date: DATE, days, sessionsOf });
  const run = await card('How was my run this morning?');
  assert.deepEqual([run.title, run.distanceKm, run.minutes, run.adherence, run.status, run.activityId], ['Morning run', 8.2, 42, 'offplan', 'done', 'i1']);
  assert.deepEqual(run, daySessions(DATE, DATE, days[0].daily.training).sessions[0]);
  assert.equal((await card('How was my run?')).title, 'Evening run');
  assert.equal((await card('Jak dopadlo plavání?')).activityId, 'i4');
  assert.equal(await card('How was my swim today?'), null);
  assert.equal(await card('How was my run yesterday?'), null);
  assert.equal(await card('What should I do today?'), null);
});

test('no card from another hour, an old workout, a missed plan or a walk nobody named', async () => {
  const card = (message, days) => doneWorkoutCard({ message, date: DATE, days, sessionsOf });
  assert.equal(await card('How was my run this morning?', [withDay(DATE, [activity('i1', 'Run', DATE + 'T18:00:00')])]), null);
  assert.equal(await card('How was my run?', [withDay(day(-7), [activity('i1', 'Run', day(-7) + 'T08:00:00')])]), null);
  assert.equal(await card('How was my workout?', [withDay(DATE, [activity('i1', 'Walk', DATE + 'T08:00:00')])]), null);
  assert.equal(await card('How was my run yesterday?', [withDay(day(-1), [], { planned: [{ id: 'planned:1', type: 'Run', name: 'Tempo', durationHours: 1 }] })]), null);
  assert.equal(await card('How was my run?', []), null);
});

test('sleep against a year ago, not over the last year, a season or a month', () => {
  for (const m of ['Am I sleeping more than a year ago?', 'Spím víc než před rokem?', 'Vloni jsem spal líp?', 'Did I sleep better last year?', 'Schlafe ich mehr als vor einem Jahr?', 'How does my sleep compare to this time last year?']) assert.equal(asksSleepYearAgo(m), true, m);
  for (const m of ['My sleep over the last year', 'Jaký je můj průměrný spánek za poslední rok?', 'How did I sleep last autumn?', 'Jak jsem spal loni na podzim?', 'Is my HRV higher than a year ago?', 'How did I sleep?', 'Did I sleep more last year in October?']) assert.equal(asksSleepYearAgo(m), false, m);
});

test('30 nights against the same dates a year earlier, with the gaps kept', () => {
  const sessions = [
    ...Array.from({ length: 30 }, (_, i) => ({ date: day(-i), durationMin: 432 })).filter((_, i) => i !== 3),
    { date: DATE, durationMin: 40, nap: true },
    ...Array.from({ length: 30 }, (_, i) => ({ date: day(-i, '2025-10-08'), durationMin: 404 })),
    { date: '2025-10-09', durationMin: 900 }, { date: '2025-09-08', durationMin: 900 }
  ];
  const card = sleepYearCard({ date: DATE, sessions });
  assert.deepEqual([card.now.from, card.now.to, card.now.averageMinutes, card.now.nights], ['2026-09-09', DATE, 432, 29]);
  assert.deepEqual([card.yearAgo.from, card.yearAgo.to, card.yearAgo.averageMinutes, card.yearAgo.nights], ['2025-09-09', '2025-10-08', 404, 30]);
  assert.equal(card.now.minutes.length, 30);
  assert.equal(card.now.minutes[26], null);
  const facts = sleepYearFacts(card);
  assert.equal(facts.differenceMinutes, 28);
  assert.equal(facts.last30Nights.minutes, undefined);
  assert.equal(sleepYearFacts(null), null);
});

test('too few nights on either side: no card; a leap day and the read reach far enough', () => {
  const nights = (to, n) => Array.from({ length: n }, (_, i) => ({ date: day(-i, to), durationMin: 420 }));
  assert.equal(sleepYearCard({ date: DATE, sessions: nights(DATE, 30) }), null);
  assert.equal(sleepYearCard({ date: DATE, sessions: [...nights(DATE, 9), ...nights('2025-10-08', 30)] }), null);
  assert.ok(sleepYearCard({ date: DATE, sessions: [...nights(DATE, 10), ...nights('2025-10-08', 10)] }));
  const leap = sleepYearCard({ date: '2028-02-29', sessions: [...nights('2028-02-29', 30), ...nights('2027-02-28', 30)] });
  assert.equal(leap.yearAgo.to, '2027-02-28');
  for (const date of [DATE, '2028-02-29', '2028-12-31', '2029-01-01']) {
    const first = sleepYearCard({ date, sessions: Array.from({ length: 500 }, (_, i) => ({ date: day(-i, date), durationMin: 420 })) }).yearAgo.from;
    assert.ok(first >= day(-COMPARE_DAYS, date), date);
  }
});

test('the route adds the cards only to a real answer and tells the coach the same numbers', () => {
  const entry = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
  assert.match(entry, /const answered=answer\.status==='ok'&&!answer\.fallback&&check\?\.status!=='fallback';/);
  assert.match(entry, /\.\.\.\(Object\.keys\(cards\)\.length\?\{cards\}:\{\}\)/);
  assert.match(entry, /sleepCardUnderAnswer:sleepYearFacts\(sleepYear\)/);
});
