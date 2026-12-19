// Prověrka tréninků 2026-12-18, bod 5: a confirmed change of the plan reaches
// the calendar. A session the plan had put on a changed day is replaced by the
// plan's new one, or deleted when the day has none now; anything else stays.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/entrypoint.js', import.meta.url), 'utf8');
const slice = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to));

test('a changed plan day: its plan session is replaced or deleted, other sessions stay', async () => {
  const calls = [];
  const links = {
    '2026-12-21': [{ sport: 'run', workout_id: 'run-thr-1', environment: 'outdoor', intervals_event_id: 'local-a' }],
    '2026-12-22': [{ sport: 'run', workout_id: 'run-easy-40', environment: 'outdoor', intervals_event_id: 'local-b' }],
    '2026-12-23': [{ sport: 'run', workout_id: 'my-own-run', environment: 'outdoor', intervals_event_id: 'local-c' }, { sport: 'ride', workout_id: 'z2-60', environment: 'indoor', intervals_event_id: 'local-d' }],
    '2026-12-24': [{ sport: 'run', workout_id: 'run-long-90', environment: 'outdoor', intervals_event_id: 'local-e' }]
  };
  const item = (date, workoutId) => ({ date, sport: 'run', slot: 0, plan: { workoutId } });
  const before = [item('2026-12-21', 'run-thr-1'), item('2026-12-22', 'run-easy-40'), item('2026-12-23', 'run-easy-30'), item('2026-12-24', 'run-long-90')];
  // After the change: the key session eased, the easy day skipped, the long run as it was.
  const after = [item('2026-12-21', 'run-easy-45'), item('2026-12-23', 'run-thr-1'), item('2026-12-24', 'run-long-90')];
  const context = vm.createContext({
    console, mondayOfDate: () => '2026-12-21', planSports: () => ['run'],
    computeWeekTargets: async () => ({ items: after }),
    replacePlannedSession: async (_env, c) => { calls.push(['replace', c.eventId, c.to.workoutId, c.environment]); return {}; },
    deletePlannedEvent: async (_env, c) => { calls.push(['delete', c.eventId]); }
  });
  vm.runInContext(slice(source, 'async function planSessionsOn(', '\n// "Kontrola týdne"'), context);
  const env = { USER_ID: 1, DB: { prepare: () => ({ bind: (_u, from, to) => ({ all: async () => ({ results: Object.entries(links).filter(([d]) => d >= from && d <= to).flatMap(([d, list]) => list.map(l => ({ ...l, scheduled_date: d }))) }) }) }) } };
  const failed = await context.syncPlanEvents(env, {}, { templateId: 'run-10k' }, Object.keys(links), before);
  assert.equal(failed, 0);
  assert.deepEqual(calls, [
    ['replace', 'planned:local-a', 'run-easy-45', 'outdoor'],
    ['delete', 'planned:local-b']
  ]);
});

test('the plans route reads the plan before the change and syncs the calendar after it', () => {
  const route = slice(source, "if(url.pathname==='/app/api/plans'){", "if(url.pathname==='/app/api/plans/week'");
  for (const action of ["body.action==='proposal'||body.action==='undo'", "body.action==='edit'"]) {
    const part = route.slice(route.indexOf(action), route.indexOf('calendarFailed=await syncPlanEvents', route.indexOf(action)));
    assert.ok(part.indexOf('planSessionsOn(') < part.indexOf('savePlanState('), action);
  }
});

test('a change or its Undo looks at two weeks ahead, not only the days the request names', () => {
  const route = slice(source, "if(url.pathname==='/app/api/plans'){", "if(url.pathname==='/app/api/plans/week'");
  assert.equal((route.match(/changed=planDaysAhead\(today\)/g) || []).length, 2);
  assert.match(source, /const planDaysAhead=today=>Array\.from\(\{length:14\}/);
});

test('a week that cannot be read touches nothing, and the plan is read with its calendar sessions', async () => {
  const calls = [];
  const opts = [];
  const context = vm.createContext({
    console, mondayOfDate: () => '2026-12-21', planSports: () => ['run'],
    computeWeekTargets: async (_e, _c, _w, _p, o) => { opts.push(o); throw new Error('Intervals down'); },
    replacePlannedSession: async () => { calls.push('replace'); },
    deletePlannedEvent: async () => { calls.push('delete'); }
  });
  vm.runInContext(slice(source, 'async function planSessionsOn(', '\n// "Kontrola týdne"'), context);
  const env = { USER_ID: 1, DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [{ sport: 'run', workout_id: 'run-thr-1', environment: 'outdoor', intervals_event_id: 'local-a', scheduled_date: '2026-12-21' }] }) }) }) } };
  const before = [{ date: '2026-12-21', sport: 'run', slot: 0, plan: { workoutId: 'run-thr-1' } }];
  assert.equal(await context.syncPlanEvents(env, {}, {}, ['2026-12-21'], before), 1);
  assert.deepEqual(calls, []);
  assert.equal(await context.planSessionsOn(env, {}, ['2026-12-21']), null);
  assert.equal(JSON.stringify(opts[0]), '{"calendar":true}');
  // calendar:true keeps a planned calendar session from covering the plan's own one.
  assert.match(source, /if\(calendar&&r\.data_type==='planned-workout'\)continue;/);
});

test('a replaced session keeps its time of day', () => {
  const fn = slice(source, 'async function replacePlannedSession(', '\n// A confirmed change of the plan');
  assert.match(fn, /startTime: \/\^\\d\\d:\\d\\d\$\/\.test\(time\) && time !== '00:00' \? time : null/);
});

test('the plans route reads the week before it reads the plan it saves', () => {
  const route = slice(source, "if(url.pathname==='/app/api/plans'){", "if(url.pathname==='/app/api/plans/week'");
  for (const action of ["body.action==='proposal'||body.action==='undo'", "body.action==='edit'"]) {
    const part = route.slice(route.indexOf(action), route.indexOf('savePlanState(', route.indexOf(action)));
    assert.ok(part.indexOf('planSessionsOn(') < part.indexOf('await current()'), action);
  }
});

test('a links read that fails reports the calendar as not synced', async () => {
  const context = vm.createContext({ console, mondayOfDate: () => '2026-12-21', planSports: () => ['run'], computeWeekTargets: async () => ({ items: [] }), replacePlannedSession: async () => {}, deletePlannedEvent: async () => {} });
  vm.runInContext(slice(source, 'async function planSessionsOn(', '\n// "Kontrola týdne"'), context);
  const env = { USER_ID: 1, DB: { prepare: () => ({ bind: () => ({ all: async () => { throw new Error('D1 down'); } }) }) } };
  assert.equal(await context.syncPlanEvents(env, {}, {}, ['2026-12-21'], []), 1);
});
