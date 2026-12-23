import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';
import { withLang, withUnits } from '../src/lang.js';
import { weekSummary, summaryWeek, summaryDue, summaryText, postWeekSummary, focusOptions } from '../src/coach-week-summary.js';
import { saveWeekDraft, readLatestWeekDraft, readWeekDraft, formatWeekDraftResponse, buildNextWeekDays, adjustWeekByChip, adjustWeekByTextRules, isConfirmationText, swapDates, claimWeekDraft } from '../src/coach-sunday-week.js';
import { appendChatTurnIds } from '../src/assistant-chats.js';

const START = '2026-11-09', SUNDAY = '2026-11-15';
const day = (date, planned = [], completed = []) => ({ date, daily: { training: { planned, completed } } });
const plan = (n, type, name = type) => ({ id: 'planned:' + n, type, name, durationHours: 1 });
const did = (type, hours, km, extra = {}) => ({
  type,
  durationHours: hours,
  ...(km || Object.keys(extra).length ? { payload: { ...(km ? { distance: km * 1000 } : {}), ...extra } } : {})
});

const days = [
  // The week before: 2 of 2.
  day('2026-11-03', [plan(1, 'Ride')], [did('Ride', 2, 60)]), day('2026-11-05', [plan(2, 'Run')], [did('Run', 1, 10)]),
  // This week: 4 of 5 planned, Thursday's tempo run missed, a walk does not count.
  day('2026-11-09', [plan(3, 'Ride')], [did('Ride', 1.25, 40)]), day('2026-11-10', [plan(4, 'Run', 'Tempo run')], [did('Run', 0.75, 9.6)]),
  day('2026-11-11', [plan(5, 'WeightTraining', 'Upper body')], [did('WeightTraining', 0.75)]), day('2026-11-12', [plan(6, 'Run', 'Tempo run'), { id: 'planned:7', category: 'NOTE', type: 'Run', name: 'Note' }], [did('Walk', 1)]),
  day('2026-11-14', [plan(8, 'Ride', 'Long ride')], [did('Ride', 2.5, 56)]), day('2026-11-15', [], [did('Run', 1, 10)])
];
const sleep = [
  ...Array.from({ length: 28 }, (_, i) => ({ date: new Date(Date.parse('2026-10-12T12:00:00Z') + i * 864e5).toISOString().slice(0, 10), durationMin: 445 })),
  ...Array.from({ length: 7 }, (_, i) => ({ date: new Date(Date.parse(START + 'T12:00:00Z') + i * 864e5).toISOString().slice(0, 10), durationMin: 425 })),
  { date: '2026-11-10', durationMin: 30, nap: true }
];

test('the week in numbers, against the week before, by sport in the app order', () => withLang('en', () => {
  const s = weekSummary({ start: START, today: SUNDAY, days, sleep, gymSets: 14, load: { state: 'ready', level: 'above', text: 'This week was a little harder than your last four.', ratio: 1.12 } });
  assert.equal(s.end, SUNDAY);
  assert.deepEqual(s.workouts, { done: 5, planned: 5, was: { done: 2, planned: 2 } });
  assert.equal(s.headline, 'Good week: 4 of 5 planned workouts done.', 'Sunday\'s extra run does not make up the missed tempo run');
  assert.deepEqual(s.minutes, { total: 375, was: 180 });
  assert.deepEqual(s.sports.map(x => [x.sport, x.done, x.planned, x.km ?? null, x.sets ?? null]), [
    ['ride', 2, 2, 96, null],
    ['run', 2, 2, 19.6, null],
    ['gym', 1, 1, null, 14]
  ]);
  assert.deepEqual(s.missed, [{ date: '2026-11-12', sport: 'run', name: 'Tempo run' }]);
  // Words only: the ratio never leaves the server, never called optimal.
  assert.deepEqual(s.load, { state: 'ready', level: 'above', label: 'Above', text: 'This week was a little harder than your last four.' });
  assert.equal(s.load.ratio, undefined);
  assert.equal(s.sleep.text, 'Sleep averaged 7 h 5 min, about 20 min under your usual.');
  assert.equal(s.from, 'From your workouts and sleep this week');
}));

test('headlines from the share done, Czech, and a week still going', () => {
  const short = days.filter(d => !['2026-11-14', '2026-11-15'].includes(d.date)).concat(day('2026-11-14', [plan(8, 'Ride')]), day('2026-11-13', [plan(9, 'Swim')]));
  assert.equal(withLang('en', () => weekSummary({ start: START, today: SUNDAY, days: short }).headline), 'A lighter week than planned: 3 of 6 done.');
  assert.equal(withLang('cs', () => weekSummary({ start: START, today: SUNDAY, days }).headline), 'Dobrý týden, hotovo 4 z 5 plánovaných tréninků.');
  assert.equal(withLang('en', () => weekSummary({ start: START, today: SUNDAY, days: days.filter(d => d.date !== '2026-11-12') }).headline), 'Every planned workout done.');
  assert.equal(withLang('cs', () => weekSummary({ start: START, today: SUNDAY, days, sleep }).sleep.text), 'Spal jsi v průměru 7 h 5 min, asi o 20 min méně než obvykle.');
  const wed = withLang('en', () => weekSummary({ start: START, today: '2026-11-11', days }));
  assert.deepEqual([wed.workouts.done, wed.workouts.planned, wed.missed.length], [3, 3, 0]);
  // Sunday's own session still to do: neither missed nor done.
  const open = days.filter(d => !['2026-11-12', '2026-11-15'].includes(d.date)).concat(day('2026-11-15', [plan(9, 'Swim')]));
  const sunday = withLang('en', () => weekSummary({ start: START, today: SUNDAY, days: open }));
  assert.equal(sunday.headline, '4 of 5 planned workouts done so far.');
  assert.deepEqual([sunday.missed.length, sunday.stoodOut.note], [0, null]);
  assert.equal(withLang('en', () => weekSummary({ start: START, today: SUNDAY, days: [] })).headline, 'No workouts this week.');
  assert.equal(weekSummary({ start: START, today: SUNDAY, days: [] }).sleep, null);
});

test('Sunday sums up its own week, other days the week before', () => {
  assert.equal(summaryWeek(SUNDAY, START), START);
  assert.equal(summaryWeek('2026-11-16', '2026-11-16'), START);
});

test('stoodOut finds pace-at-HR gain and recurring missed weekday swap vs continue suggestion', () => withLang('en', () => {
  // Prior Thursday (2026-11-05) missed run + run 2 weeks earlier slower at same HR.
  const historyDays = [
    day('2026-11-01', [], [did('Run', 65 / 60, 12.0, { average_heartrate: 150 })]),
    day('2026-10-29', [plan(20, 'Run', 'Intervals')], []),
    day('2026-11-03', [plan(1, 'Ride')], [did('Ride', 2, 60)]),
    day('2026-11-09', [plan(3, 'Ride')], [did('Ride', 1.25, 40)]),
    day('2026-11-10', [plan(4, 'Run', 'Tempo run')], [did('Run', 0.75, 9.6)]),
    day('2026-11-11', [plan(5, 'WeightTraining', 'Upper body')], [did('WeightTraining', 0.75)]),
    day('2026-11-12', [plan(6, 'Run', 'Tempo run')], []),
    day('2026-11-14', [plan(8, 'Ride', 'Long ride')], [did('Ride', 2.25, 56, { decoupling: 2.4 })]),
    day('2026-11-15', [], [did('Run', 65 / 60, 12.5, { average_heartrate: 151 })])
  ];
  const prefs = { days: [['ride'], ['run'], ['gym'], ['run'], [], ['ride'], ['run']] };
  const s = weekSummary({ start: START, today: SUNDAY, days: historyDays, historyDays, sleep, prefs });
  assert.equal(s.subline, 'One thing to fix: Thursday.');
  assert.match(s.stoodOut.wentWell[0].detail, /faster than .* at the same heart rate/);
  assert.match(s.stoodOut.wentWell[1].detail, /last half as strong as the first/);
  assert.match(s.stoodOut.wentWell[0].detail, /^12\.5 km, \d+ s per km faster/);
  // An imperial reader gets miles and seconds per mile, as Training shows them (Grok test 2026-12-20).
  const miles = withUnits('imperial', () => weekSummary({ start: START, today: SUNDAY, days: historyDays, historyDays, sleep, prefs }));
  assert.match(miles.stoodOut.wentWell[0].detail, /^7\.8 mi, \d+ s per mile faster/);
  assert.equal(s.stoodOut.missed[0].repeatCount, 2);
  assert.equal(s.stoodOut.suggestion.kind, 'swap_days');
  assert.equal(s.stoodOut.suggestion.fromWeekday, 3);
  // A free day first, and only for next week (mockup v2, Petr 2026-12-10).
  assert.equal(s.stoodOut.suggestion.toWeekday, 4);
  assert.equal(s.stoodOut.suggestion.toSport, null);
  assert.equal(s.stoodOut.suggestion.question, "Should I move Thursday's run to Friday next week?");
  assert.deepEqual(s.stoodOut.suggestion.actions.map(a => [a.id, a.label]), [['swap', 'Move it'], ['keep', 'Keep Thursday']]);
  // A week without a free day swaps with the day before's other sport.
  const full = weekSummary({ start: START, today: SUNDAY, days: historyDays, historyDays, sleep, prefs: { days: [['ride'], ['run'], ['gym'], ['run'], ['swim'], ['ride'], ['run']] } });
  assert.equal(full.stoodOut.suggestion.toWeekday, 2);
  assert.equal(full.stoodOut.suggestion.question, "Should I swap Thursday's run with Wednesday's gym next week?");
  assert.equal(full.stoodOut.suggestion.actions[0].label, 'Swap them');

  // Without repeat missed days, suggestion falls back to continue -> next_week.
  const noRepeat = weekSummary({ start: START, today: SUNDAY, days });
  assert.equal(noRepeat.stoodOut.suggestion.kind, 'continue');
  assert.equal(noRepeat.stoodOut.suggestion.actions[0].id, 'next_week');
}));

test('the Sunday message: from Sunday 19:00 to Monday, in words, without activity names', async () => {
  assert.deepEqual([summaryDue(SUNDAY, 18), summaryDue(SUNDAY, 19), summaryDue('2026-11-16', 9), summaryDue('2026-11-17', 20)], [false, true, true, false]);
  const s = withLang('en', () => weekSummary({ start: START, today: SUNDAY, days, sleep, load: { state: 'ready', level: 'above', text: 'This week was a little harder than your last four.' } }));
  assert.equal(withLang('en', () => summaryText(s)), 'Good week: 4 of 5 planned workouts done.\n\nMissed: the run on Thursday. Sleep averaged 7 h 5 min, about 20 min under your usual. This week was a little harder than your last four.');
  assert.equal(withLang('cs', () => summaryText(weekSummary({ start: START, today: SUNDAY, days }))), 'Dobrý týden, hotovo 4 z 5 plánovaných tréninků.\n\nVynechané: běh ve čtvrtek.');
  assert.doesNotMatch(withLang('en', () => summaryText(s)), /Tempo run/, 'names from other services stay out of the text the model reads');
  assert.equal(await postWeekSummary({}, s, { posted: { week: { key: START } } }), null, 'once a week');
});

test('next-week draft rules, chips, free-text move, movedLabel and DB isolation', async () => {
  const NEXT = '2026-11-16';
  const baseItems = [
    { date: '2026-11-16', sport: 'ride', minutes: 75, role: 'endurance' },
    { date: '2026-11-17', sport: 'run', minutes: 45, role: 'tempo' },
    { date: '2026-11-18', sport: 'gym', minutes: 45, role: 'gym_upper' },
    { date: '2026-11-19', sport: 'run', minutes: 40, role: 'quality' },
    { date: '2026-11-21', sport: 'ride', minutes: 135, role: 'long' },
    { date: '2026-11-22', sport: 'run', minutes: 80, role: 'long' }
  ];

  // Chip: lighter
  const light = withLang('en', () => adjustWeekByChip(baseItems, 'lighter', { start: NEXT }));
  assert.ok(light.items.every(x => x.minutes <= (baseItems.find(b => b.date === x.date).minutes)));
  assert.ok(light.items.some(x => x.role === 'endurance'));

  // Chip: fewer_days
  const fewer = withLang('en', () => adjustWeekByChip(baseItems, 'fewer_days', { start: NEXT }));
  assert.equal(fewer.items.length, 5);

  // Free text EN & CS move long run to Saturday -> swaps with long ride on Saturday
  const movedEn = withLang('en', () => adjustWeekByTextRules(baseItems, 'Move the long run to Saturday', { start: NEXT }));
  assert.equal(movedEn.items.find(x => x.sport === 'run' && x.role === 'long').date, '2026-11-21');
  assert.equal(movedEn.items.find(x => x.sport === 'ride' && x.role === 'long').date, '2026-11-22');

  const board = withLang('en', () => buildNextWeekDays(NEXT, movedEn.items, baseItems));
  assert.equal(board.length, 7);
  assert.equal(board[4].rest, true);
  assert.equal(board[5].movedFrom, '2026-11-22');
  assert.equal(board[5].movedLabel, 'moved from Sunday');
  assert.equal(board[6].movedFrom, '2026-11-21');
  assert.equal(board[6].movedLabel, 'moved from Saturday');

  const movedCs = withLang('cs', () => adjustWeekByTextRules(baseItems, 'Přesuň dlouhý běh na sobotu', { start: NEXT }));
  const boardCs = withLang('cs', () => buildNextWeekDays(NEXT, movedCs.items, baseItems));
  assert.equal(boardCs[5].movedLabel, 'přesunuto z neděle');
  assert.equal(boardCs[6].movedLabel, 'přesunuto ze soboty');

  // Confirmation detector
  assert.equal(isConfirmationText('yes'), true);
  assert.equal(isConfirmationText('Ano!'), true);
  assert.equal(isConfirmationText('Move it to Friday'), false);

  // DB draft persistence & user isolation
  const raw = createD1();
  const db1 = scopedDb(raw, 1), db2 = scopedDb(raw, 2);
  const { chatId } = await appendChatTurnIds(db1, null, 'Shrnutí týdne', 'Dobrý týden.');
  const saved = await saveWeekDraft(db1, { chatId, weekStart: NEXT, items: baseItems });
  const updated = await saveWeekDraft(db1, { id: saved.id, chatId, weekStart: NEXT, items: movedCs.items, previousItems: baseItems });
  assert.equal((await readLatestWeekDraft(db1, chatId)).id, saved.id);
  assert.equal(await readWeekDraft(db2, saved.id), null, 'another user cannot read this draft');
  assert.equal(withLang('cs', () => formatWeekDraftResponse(updated)).days[5].movedLabel, 'přesunuto z neděle');
});

test('"Move it" changes only next week\'s draft, never the usual week (mockup v2)', () => {
  const src = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
  const from = src.indexOf("if(url.pathname==='/app/api/coach/week-summary/next-week'");
  const route = src.slice(from, src.indexOf("if(url.pathname==='/app/api/coach/week-summary/adjust'", from));
  assert.doesNotMatch(route, /saveWeekPlan|swapUsualWeekdays/);
  assert.match(route, /swapDates\(proposed\.items,shiftDate\(nextStart,from\),shiftDate\(nextStart,to\)\)/);
  const items = [{ date: '2026-11-26', sport: 'run', minutes: 50 }, { date: '2026-11-27', sport: 'gym', minutes: 45 }];
  assert.deepEqual(swapDates(items, '2026-11-26', '2026-11-25').map(x => [x.date, x.sport]), [['2026-11-25', 'run'], ['2026-11-27', 'gym']]);
});

test('Czech free text with diacritics, no two-letter weekdays, lighter keeps "moved" off (code review #1585)', () => withLang('cs', () => {
  const start = '2026-11-23';
  const items = [{ date: '2026-11-24', sport: 'run', minutes: 40, role: 'recovery' }, { date: '2026-11-26', sport: 'ride', minutes: 60, role: 'tempo' }, { date: '2026-11-29', sport: 'run', minutes: 90, role: 'long' }];
  assert.ok(adjustWeekByTextRules(items, 'Lehčí týden', { start }));
  assert.deepEqual(adjustWeekByTextRules(items, 'Prohoď úterý a pátek', { start }).items.map(x => x.date), ['2026-11-26', '2026-11-27', '2026-11-29']);
  assert.equal(adjustWeekByTextRules(items, 'Zruš úterý', { start }).items.length, 2);
  // "so" is not Saturday: the long run goes to Friday.
  const moved = withLang('en', () => adjustWeekByTextRules(items, 'Move the long run to Friday so I can recover', { start }));
  assert.ok(moved.items.some(x => x.date === '2026-11-27' && x.role === 'long'));
  // Lighter changes the tempo ride to endurance on the same day: it did not move.
  const lighter = adjustWeekByChip(items, 'lighter', { start });
  assert.ok(buildNextWeekDays(start, lighter.items, items).every(d => d.movedFrom === null));
}));

test('"Save to Training" claims the draft once', async () => {
  const db = scopedDb(createD1(), 1);
  const draft = await saveWeekDraft(db, { chatId: 1, weekStart: '2026-11-23', items: [] });
  assert.deepEqual(await Promise.all([claimWeekDraft(db, draft.id), claimWeekDraft(db, draft.id)]), [true, false]);
  assert.equal((await readWeekDraft(db, draft.id)).status, 'confirming');
});

test('one focus for next week: the most telling first, three at most (A2 mockup v2)', () => withLang('en', () => {
  const recurring = { sport: 'run', weekday: 4 };
  assert.deepEqual(focusOptions({ recurring, sleep: { averageMinutes: 400, usualMinutes: 440 }, load: { level: 'above' } }).map(o => o.id), ['keep_day', 'sleep_earlier', 'easy_easy']);
  assert.equal(focusOptions({ recurring }).find(o => o.id === 'keep_day').text, "Thursday's run as planned");
  assert.deepEqual(focusOptions({}).map(o => o.id), ['easy_easy', 'same_bedtime', 'fuel_before']);
  assert.equal(withLang('cs', () => focusOptions({ recurring }))[0].text, 'Běh ve čtvrtek podle plánu');
}));

test('the picked focus is stored for its week and reaches the coach only then', async () => {
  const { updateAthleteState, getAthleteState } = await import('../src/athlete-state.js');
  const { coachContext } = await import('../src/coach-assistant.js');
  const db = scopedDb(createD1(), 1);
  await updateAthleteState(db, { weekFocus: { week: '2026-11-23', until: '2026-11-29', id: 'easy_easy', text: 'Easy sessions truly easy' } }, { date: '2026-11-22' });
  const state = await getAthleteState(db, { date: '2026-11-24' });
  assert.equal(state.weekFocus.text, 'Easy sessions truly easy');
  assert.equal(coachContext({ date: '2026-11-24', athleteState: state }).weekFocus, 'Easy sessions truly easy');
  assert.equal(coachContext({ date: '2026-11-30', athleteState: state }).weekFocus, undefined);
  await updateAthleteState(db, { weekFocus: null }, { date: '2026-11-24' });
  assert.equal((await getAthleteState(db, { date: '2026-11-24' })).weekFocus, undefined);
});
