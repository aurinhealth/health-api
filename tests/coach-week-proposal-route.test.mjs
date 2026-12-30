// The coach's own proposal on Sunday evening through the whole Worker (approved 2026-12-27):
// made once, the same on Today's card and in the chat, Pro only, and checked before saving.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { ensureTenancy, scopedDb, signInEmailUser } from '../src/tenancy.js';
import { saveWeekPlan } from '../src/week-planner.js';
import { userSessionCookie } from '../src/dashboard-auth.js';
import worker from '../src/entrypoint.js';
import { beforeSaving } from '../src/coach-week-proposal.js';
import { shiftDate } from '../src/dashboard-shared.js';
import { draftWorkoutId, easierText } from '../src/coach-sunday-week.js';
import { RUNNING_WORKOUTS } from '../src/running-workouts.js';
import { withLang } from '../src/lang.js';
import { getWorkout } from '../src/workout-library.js';
import { planValues } from '../src/gym-plan-store.js';

const MONDAY = '2027-01-11', NEXT = '2027-01-18';
const at = iso => mock.timers.setTime(Date.parse(iso));
mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-01-17T19:30:00Z') });
globalThis.fetch = async () => new Response('{}', { status: 503 });
const USUAL = { 0: ['WeightTraining', 3600], 1: ['Run', 2700], 3: ['WeightTraining', 3600], 5: ['Ride', 7200] };

const env = { DB: createD1(), OWNER_EMAIL: 'owner@example.com', SESSION_SECRET: 's'.repeat(40), CONNECTION_KEY: 'k'.repeat(40) };
await ensureTenancy(env.DB, env);
env.DB.sqlite.exec(readFileSync(new URL('../staging/schema.sql', import.meta.url), 'utf8'));
for (const file of ['0022_push_tokens', '0040_strength_sets_cable_ratio']) env.DB.sqlite.exec(readFileSync(new URL(`../migrations/${file}.sql`, import.meta.url), 'utf8'));
env.DB.sqlite.exec('CREATE TABLE IF NOT EXISTS user_setup (user_id INTEGER PRIMARY KEY,completed_at TEXT,training_json TEXT NOT NULL)');
let people = 0;

async function athlete({ weeks = 8 } = {}) {
  const user = people++ ? { id: 100 + people } : await signInEmailUser(env.DB, env, 'owner@example.com');
  if (user.id > 100) env.DB.sqlite.prepare("INSERT INTO users (id, email, role) VALUES (?, ?, 'user')").run(user.id, `athlete${people}@example.com`);
  env.DB.sqlite.prepare("INSERT INTO user_setup(user_id,completed_at,training_json) VALUES(?,CURRENT_TIMESTAMP,'{}')").run(user.id);
  for (let i = 1; i <= weeks * 7; i++) {
    const date = shiftDate(NEXT, -i), usual = USUAL[(new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7];
    if (usual) env.DB.sqlite.prepare('INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,?,?,?,?,?,?)')
      .run(user.id, 'intervals', 'activity', 'a' + i, date + 'T09:00:00', date + 'T10:00:00', JSON.stringify({ name: usual[0], type: usual[0], start_date_local: date + 'T09:00:00', moving_time: usual[1], icu_training_load: 50 }));
  }
  const cookie = (await userSessionCookie(env.DB, user.id, env.SESSION_SECRET)).split(';')[0];
  const call = async (path, body) => {
    const r = await worker.fetch(new Request('https://staging.example/app/api/' + path, { method: body ? 'POST' : 'GET', headers: { Cookie: cookie, 'X-App-Build': '9999', 'X-Interface-Language': 'en', 'Content-Type': 'application/json', Origin: 'https://staging.example' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {} });
    const data = await r.json();
    assert.equal(r.status, 200, path + ' ' + JSON.stringify(data));
    return data;
  };
  const drafts = () => { try { return env.DB.sqlite.prepare('SELECT COUNT(*) n FROM coach_week_drafts WHERE user_id=?').get(user.id).n; } catch { return 0; } };
  const plan = (date, id = 'planned:local-x1') => env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,'local','planned-workout',?,?,?,?)")
    .run(user.id, id, date + 'T09:00:00', date + 'T10:00:00', JSON.stringify({ name: 'Easy run', type: 'Run', start_date_local: date + 'T09:00:00', moving_time: 1800 }));
  return { user, call, drafts, plan };
}
const card = a => a.call('coach/week-summary/proposal', {});

test('the card and the chat show one proposal, made once', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), first = await card(a);
  assert.equal(first.week.weekStart, NEXT);
  assert.equal(first.chatId, null);
  assert.deepEqual(first.week.days.map(d => d.sport), ['gym', 'run', null, 'gym', null, 'ride', null]);
  assert.deepEqual(first.week.days[1].sports, ['run']);
  assert.equal((await card(a)).week.draftId, first.week.draftId);
  const { posted } = await a.call('coach/week-summary', {});
  const { chat } = await a.call('assistant/chats/' + posted.chatId);
  assert.equal(chat.weekDraft.draftId, first.week.draftId);
  const words = chat.messages.filter(m => m.role === 'assistant');
  assert.equal(words.length, 2, 'the summary, then the proposal');
  assert.match(words[1].content, /on the days you usually train\. Your run is on Tuesday, the (long )?ride on Saturday\. Nothing is saved yet\./);
  assert.equal((await card(a)).chatId, posted.chatId, 'the card stays after the chat was closed');
  assert.equal(a.drafts(), 1);
  const tapped = await a.call('coach/week-summary/next-week', { chatId: posted.chatId, weekStart: MONDAY, decision: 'swap', swap: { fromWeekday: 1, toWeekday: 2 } });
  assert.equal(tapped.draftId, first.week.draftId, 'the question about a missed day changes the same proposal');
  const twice = await a.call('coach/week-summary/next-week', { chatId: posted.chatId, weekStart: MONDAY, decision: 'swap', swap: { fromWeekday: 1, toWeekday: 2 } });
  assert.deepEqual(twice.week.days, tapped.week.days, 'sent twice, moved once');
  assert.deepEqual([tapped.week.days[1].sport, tapped.week.days[2].sport], [null, 'run']);
});

test('the card has it from Sunday 19:00 to Monday noon and only once the history is there', async () => {
  const a = await athlete();
  at('2027-01-17T12:00:00Z'); assert.equal((await card(a)).week, null);
  at('2027-01-18T18:00:00Z'); assert.equal((await card(a)).week, null);
  assert.equal(a.drafts(), 0);
  at('2027-01-17T19:30:00Z');
  assert.equal((await card(await athlete({ weeks: 2 }))).week, null);
});

test('no proposal without Pro, with an illness or with a week that has a workout already', async () => {
  at('2027-01-17T19:30:00Z');
  const free = await athlete();
  env.AI_PAYWALL_ENABLED = 'true';
  assert.equal((await card(free)).week, null);
  assert.ok((await free.call('coach/week-summary', {})).posted, 'the summary stays free');
  assert.equal(free.drafts(), 0);
  delete env.AI_PAYWALL_ENABLED;
  const sick = await athlete();
  await sick.call('athlete-state', { status: 'sick' });
  assert.equal((await card(sick)).week, null);
  const planned = await athlete();
  planned.plan(shiftDate(NEXT, 2));
  assert.equal((await card(planned)).week, null);
});

test('opened from the push first, the proposal joins the summary in the chat', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), { posted } = await a.call('coach/week-summary', {});
  assert.equal(a.drafts(), 0);
  const made = await card(a);
  assert.equal(made.chatId, posted.chatId);
  const { chat } = await a.call('assistant/chats/' + posted.chatId);
  assert.equal(chat.messages.length, 2);
  assert.equal(chat.weekDraft.draftId, made.week.draftId);
});

test('"Days I can\'t" is kept, a workout added since is said before it is replaced', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), first = await card(a);
  const { posted } = await a.call('coach/week-summary', {});
  const base = { draftId: first.week.draftId, chatId: posted.chatId };
  const one = await a.call('coach/week-summary/adjust', { ...base, cantDays: [1, 3] });
  assert.deepEqual(one.week.cantDays, [1, 3]);
  assert.ok(one.week.days[1].rest && one.week.days[3].rest);
  const back = await a.call('coach/week-summary/adjust', { ...base, cantDays: [] });
  assert.deepEqual(back.week.days.map(d => d.sport), first.week.days.map(d => d.sport), 'a day taken back brings its session back');
  await a.call('coach/week-summary/adjust', { ...base, cantDays: [1, 3] });
  const lighter = await a.call('coach/week-summary/adjust', { ...base, chip: 'lighter' });
  assert.deepEqual(lighter.week.cantDays, [1, 3]);
  const all = await a.call('coach/week-summary/adjust', { ...base, cantDays: [0, 1, 2, 3, 4, 5, 6] });
  assert.match(all.reply, /at least one day/);
  assert.deepEqual(all.week.days.map(d => d.sport), lighter.week.days.map(d => d.sport));
  a.plan(shiftDate(NEXT, 2));
  assert.equal((await card(a)).week, null);
  const asked = await a.call('coach/week-summary/confirm', { ...base, userText: 'Save to Training' });
  assert.equal(asked.week.status, 'draft');
  assert.match(asked.reply, /was added/);
  assert.equal((await card(a)).week, null, 'the card stays away from a week with a workout');
  const saved = await a.call('coach/week-summary/confirm', base);
  assert.equal(saved.week.status, 'confirmed');
  assert.equal((await card(a)).week, null);
});

test('two requests at once make one proposal and the second one waits', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), both = await Promise.all([card(a), card(a)]);
  assert.equal(a.drafts(), 1);
  assert.equal(both.filter(r => r.week).length + both.filter(r => r.pending).length, 2);
});

test('a note in the calendar is no workout, and a proposal used from another chat belongs to it', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete();
  env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,'intervals','planned-workout','planned:n1',?,?,?)")
    .run(a.user.id, NEXT + 'T00:00:00', NEXT + 'T00:00:00', JSON.stringify({ name: 'Dentist', category: 'NOTE', start_date_local: NEXT + 'T00:00:00' }));
  const made = await card(a);
  assert.ok(made.week);
  env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,'intervals','planned-workout','planned:t1',?,?,?)")
    .run(a.user.id, NEXT + 'T00:00:00', NEXT + 'T00:00:00', JSON.stringify({ name: 'Week', category: 'TARGET', type: 'Ride', load_target: 300, start_date_local: NEXT + 'T00:00:00' }));
  assert.ok((await card(a)).week, 'a week target is none either');
  const chatId = Number(env.DB.sqlite.prepare("INSERT INTO assistant_chats(user_id,title) VALUES(?,'Your week')").run(a.user.id).lastInsertRowid);
  const used = await a.call('coach/week-summary/next-week', { chatId, weekStart: MONDAY });
  assert.equal(used.draftId, made.week.draftId);
  await a.call('coach/week-summary/adjust', { draftId: used.draftId, chatId, cantDays: [1] });
});

test('before saving the coach says once what changed since', () => {
  const made = { planned: ['planned:1'], strain: 0, strainNow: 2 };
  const say = beforeSaving(made, ['planned:1', 'planned:2']);
  assert.match(say.reply, /./);
  assert.equal(beforeSaving(say.made, ['planned:1', 'planned:2']), null);
  assert.equal(beforeSaving({ planned: [], strain: null, strainNow: 2 }, []), null, 'an unknown state is not compared');
});

test('any sport added is said before saving, and the chat asked meanwhile shares the proposal', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete();
  const chatId = Number(env.DB.sqlite.prepare("INSERT INTO assistant_chats(user_id,title) VALUES(?,'Your week')").run(a.user.id).lastInsertRowid);
  const [, asked] = await Promise.all([card(a), a.call('coach/week-summary/next-week', { chatId, weekStart: MONDAY })]);
  assert.equal(a.drafts(), 1);
  const swap = await a.call('coach/week-summary/next-week', { chatId, weekStart: MONDAY, decision: 'swap', swap: { fromWeekday: 1, toWeekday: 2 } });
  assert.equal(swap.week.days[2].sport, 'run');
  assert.equal((await a.call('coach/week-summary/next-week', { chatId, weekStart: MONDAY, decision: 'keep' })).week.days[1].sport, 'run');
  await a.call('coach/week-summary/adjust', { draftId: asked.draftId, chatId, cantDays: [0, 1, 2, 3, 4] });
  await a.call('coach/week-summary/adjust', { draftId: asked.draftId, chatId, chip: 'lighter' });
  const back = await a.call('coach/week-summary/adjust', { draftId: asked.draftId, chatId, cantDays: [] });
  assert.equal(back.week.days.filter(d => !d.rest).length, 4);
  env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,'local','planned-workout','planned:local-bb',?,?,?)")
    .run(a.user.id, NEXT + 'T18:00:00', NEXT + 'T19:00:00', JSON.stringify({ name: 'Basketball', type: 'Basketball', start_date_local: NEXT + 'T18:00:00' }));
  assert.match((await a.call('coach/week-summary/confirm', { draftId: asked.draftId, chatId })).reply, /was added/);
  at('2027-01-18T13:00:00Z');
  await a.call('coach/week-summary/proposal', { chat: true });
});

test('written in the chat: only "I can\'t on ..." changes the week, the rest is left to the coach', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), first = await card(a), draftId = first.week.draftId;
  for (const text of ['Why is Wednesday a rest day', "Why can't I run on Tuesday?", 'Rest day on Tuesday', 'Lighter week', 'How did I sleep']) {
    const r = await a.call('coach/week-summary/adjust', { draftId, text, only: 'cannot' });
    assert.equal(r.understood, false, text);
  }
  assert.deepEqual((await card(a)).week.days, first.week.days);
  for (const text of ["I can't on Tuesday and Thursday", 'v úterý a ve čtvrtek nemůžu']) {
    const r = await a.call('coach/week-summary/adjust', { draftId, text, only: 'cannot' });
    assert.deepEqual([r.week.days[1].sport, r.week.days[3].sport], [null, null], text);
  }
  const back = await a.call('coach/week-summary/adjust', { draftId, cantDays: [] });
  assert.deepEqual(back.week.days.map(d => d.sport), first.week.days.map(d => d.sport), 'the days taken back bring their sessions back');
});

test('the week names its sessions by the sport, as on the approved screen', async () => {
  at('2027-01-17T19:30:00Z');
  const { week } = await card(await athlete());
  for (const day of week.days.filter(d => d.sport)) assert.match(day.title, { gym: /strength|gym/i, run: /run|intervals/i, ride: /ride|bike/i, swim: /swim/i }[day.sport]);
});

test('the training plan\'s own workout is saved as proposed, a changed one is picked again', () => {
  const item = { date: '2027-01-20', sport: 'ride', role: 'quality', minutes: 60, plan: { workoutId: 'test-ftp', family: null, role: 'quality', minutes: 60 } };
  assert.equal(draftWorkoutId(item), 'test-ftp');
  assert.equal(draftWorkoutId({ ...item, date: '2027-01-22' }), 'test-ftp', 'moved to another day');
  assert.equal(draftWorkoutId({ ...item, role: 'endurance', minutes: 50 }), null, 'softened by "Lighter week"');
  const family = RUNNING_WORKOUTS.find(w => w.level != null).family;
  assert.match(draftWorkoutId({ ...item, sport: 'run', minutes: 35, plan: { ...item.plan, workoutId: 'x', family } }), /./, 'shorter: the same family at the new length');
  assert.equal(draftWorkoutId({ ...item, plan: undefined }), null);
  assert.equal(easierText([]), '');
  withLang('en', () => assert.equal(easierText([item, { ...item, date: '2027-01-23', role: 'long' }]), ' Wednesday and Saturday came out easier than proposed, to keep your load safe.'));
});

test('days in words and days picked hold together, and a refused change keeps the week to count from', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), first = await card(a), draftId = first.week.draftId, sports = r => r.week.days.map(d => d.sport);
  const say = text => a.call('coach/week-summary/adjust', { draftId, text, only: 'cannot' }), pick = cantDays => a.call('coach/week-summary/adjust', { draftId, cantDays });
  await say("I can't run on Tuesday");
  const both = await pick([3]);
  assert.notEqual(both.week.days[1].sport, 'run', 'the run stays off Tuesday');
  assert.ok(sports(both).includes('run'));
  assert.equal(both.week.days[3].sport, null);
  await pick([0, 1, 2, 3]);
  const none = await say("I can't on Friday, Saturday and Sunday");
  assert.match(none.reply, /at least one day/);
  assert.ok(sports(none).some(Boolean));
  const weekend = await say("I can't on the weekend");
  assert.match(weekend.reply, /at least one day|Moved|Left out/);
});

test('a race day ruled out in words is refused and the days taken back still bring the sessions back', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), first = await card(a), draftId = first.week.draftId;
  const row = env.DB.sqlite.prepare('SELECT items_json FROM coach_week_drafts WHERE id=?').get(draftId);
  env.DB.sqlite.prepare('UPDATE coach_week_drafts SET items_json=? WHERE id=?').run(JSON.stringify(JSON.parse(row.items_json).map(x => x.sport === 'ride' ? { ...x, role: 'race' } : x)), draftId);
  await a.call('coach/week-summary/adjust', { draftId, cantDays: [0, 1, 2, 3] });
  assert.match((await a.call('coach/week-summary/adjust', { draftId, text: "I can't on Saturday", only: 'cannot' })).reply, /race stays/);
  const back = await a.call('coach/week-summary/adjust', { draftId, cantDays: [] });
  assert.deepEqual(back.week.days.map(d => d.sport), first.week.days.map(d => d.sport));
});

test('the gym with lighter legs is named and saved as such', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), { week } = await card(a), day = week.days.find(d => d.role === 'gym_upper');
  assert.match(day.title, /with reserve/i);
  assert.equal((await a.call('coach/week-summary/confirm', { draftId: week.draftId })).week.status, 'confirmed');
  assert.match(JSON.stringify((await a.call('gym?date=' + day.date)).values), /Full Body with reserve/);
});

// Saves the week with these gym days and returns the names of the saved gyms.
async function savedGyms(a, days, roles = [], saveAt = null) {
  const { week } = await card(a), row = env.DB.sqlite.prepare('SELECT items_json FROM coach_week_drafts WHERE id=?').get(week.draftId);
  const items = JSON.parse(row.items_json), gym = items.find(x => x.sport === 'gym');
  const made = [...items.filter(x => x.sport !== 'gym' && !days.includes(x.date)), ...days.map((date, i) => ({ ...gym, date, role: roles[i] || 'gym_full', minutes: 60 }))].sort((x, y) => x.date.localeCompare(y.date));
  env.DB.sqlite.prepare('UPDATE coach_week_drafts SET items_json=? WHERE id=?').run(JSON.stringify(made), week.draftId);
  if (saveAt) at(saveAt);
  assert.equal((await a.call('coach/week-summary/confirm', { draftId: week.draftId })).week.status, 'confirmed');
  return Promise.all(days.map(async date => String((await a.call('gym?date=' + date)).values?.[2]?.[3])));
}

test('a saved week with four gyms alternates upper and lower body, with three it stays full body', async () => {
  at('2027-01-17T19:30:00Z');
  const four = await savedGyms(await athlete(), [0, 1, 3, 4].map(n => shiftDate(NEXT, n)));
  const parts = four.map(name => /^(Upper|Lower) Body/.exec(name)?.[1]);
  assert.equal(parts.filter(p => p === 'Upper').length, 2, four.join(' | '));
  assert.equal(parts.filter(p => p === 'Lower').length, 2, four.join(' | '));
  assert.notEqual(parts[0], parts[1]);
  assert.notEqual(parts[2], parts[3]);
  const three = await savedGyms(await athlete(), [0, 2, 4].map(n => shiftDate(NEXT, n)));
  for (const name of three) assert.match(name, /Full Body/);
});

test('a split never takes the legs out of a week whose other gyms spare them', async () => {
  at('2027-01-17T19:30:00Z');
  const one = await savedGyms(await athlete(), [0, 2, 3, 4].map(n => shiftDate(NEXT, n)), ['gym_full', 'gym_upper', 'gym_upper', 'gym_upper']);
  assert.match(one[0], /Full Body/, one.join(' | '));
  const two = await savedGyms(await athlete(), [0, 1, 3, 4].map(n => shiftDate(NEXT, n)), ['gym_full', 'gym_upper', 'gym_upper', 'gym_full']);
  assert.ok([two[0], two[3]].some(name => /Lower Body/.test(name)), two.join(' | '));
  const five = await savedGyms(await athlete(), [0, 1, 2, 3, 4].map(n => shiftDate(NEXT, n)), ['gym_full', 'gym_upper', 'gym_full', 'gym_upper', 'gym_upper']);
  assert.ok([five[0], five[2]].some(name => /Full Body|Legs/.test(name)), five.join(' | '));
});

test('a week saved on its Friday goes on with the split of the gyms done before', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), days = [0, 1, 3].map(n => shiftDate(NEXT, n));
  const add = (date, exercise) => env.DB.sqlite.prepare("INSERT INTO strength_sets(user_id,workout_date,plan_row,type,exercise,set_no,actual_kg,actual_reps,completed,source_key) VALUES(?,?,8,'WORK',?,1,40,10,1,?)").run(a.user.id, date, exercise, date + exercise);
  for (const date of [days[0], days[2]]) for (const x of ['Bench Press', 'Lat Pulldown', 'Seated Cable Row', 'Shoulder Press']) add(date, x);
  for (const x of ['Leg Press', 'Romanian Deadlift', 'Leg Curl']) add(days[1], x);
  const [friday] = await savedGyms(a, [shiftDate(NEXT, 4)], [], '2027-01-22T08:00:00Z');
  assert.match(friday, /Lower Body/);
});

// The app builds a week's gyms one by one (WeekSessionDraft.building): each request has the week's other gym days, the
// sessions built so far and "upper" on a day whose role is gym_upper.
async function builtWeek(a, days, legDays, { chosen = true } = {}) {
  if (chosen) await saveWeekPlan(scopedDb(env.DB, a.user.id), { days: Array.from({ length: 7 }, (_, i) => [...(days.includes(i) ? ['gym'] : []), ...(i === 5 ? ['ride'] : [])]) });
  const dates = days.map(n => shiftDate(NEXT, n)), weekSessions = [], names = [];
  for (const [i, date] of dates.entries()) {
    const { plan } = await a.call('gym/generate', { date, durationMinutes: 60, preview: true, userInitiated: true, gymDays: dates.filter(d => d !== date), weekSessions, ...(legDays.includes(days[i]) ? {} : { focus: 'upper', focusSource: 'week' }) });
    weekSessions.push({ date, rows: plan.rows }); names.push(plan.planName);
  }
  return names;
}
const LEGS = /Lower Body|Full Body|Legs/;

const doneSets = (a, date, list) => list.forEach(x => env.DB.sqlite.prepare("INSERT INTO strength_sets(user_id,workout_date,plan_row,type,exercise,set_no,actual_kg,actual_reps,completed,source_key) VALUES(?,?,8,'WORK',?,1,40,10,1,?)").run(a.user.id, date, x, date + x));

test('the gym builder never makes a week of four or five gyms without legs', async () => {
  at('2027-01-17T19:30:00Z');
  const FULL = ['Leg Press', 'Dumbbell Bench Press', 'Lat Pulldown', 'Romanian Deadlift', 'Bicycle Crunches'], UPPER = ['Dumbbell Bench Press', 'Lat Pulldown', 'Seated Cable Row', 'Seated Dumbbell Shoulder Press'], LOWER = ['Leg Press', 'Romanian Deadlift', 'Lying Leg Curl'];
  const histories = { none: {}, 'full body': { [-7]: FULL, [-5]: FULL, [-3]: FULL }, 'legs last': { [-7]: UPPER, [-6]: UPPER, [-5]: UPPER, [-3]: LOWER }, 'legs yesterday': { [-4]: UPPER, [-1]: LOWER } };
  const problems = [];
  for (const [name, history] of Object.entries(histories)) for (const [days, legDays] of [[[0, 2, 3, 4], [0]], [[0, 1, 3, 4], [3]], [[0, 1, 3, 4], []], [[0, 1, 2, 3, 4], [0]], [[0, 1, 2, 3, 4], [0, 2]], [[0, 1, 2, 3, 4], []]]) {
    const a = await athlete();
    for (const [n, list] of Object.entries(history)) doneSets(a, shiftDate(NEXT, Number(n)), list);
    const names = await builtWeek(a, days, legDays), legs = names.map(x => LEGS.test(x));
    const spared = legs.some((yes, i) => yes && !legDays.includes(days[i]) && !/with reserve/.test(names[i]));
    if (!legs.includes(true) || spared || legs.some((yes, i) => yes && legs[i + 1] && days[i + 1] === days[i] + 1)) problems.push(`${name}, leg days ${legDays}: ${names.join(' | ')}`);
  }
  assert.deepEqual(problems, []);
});

test('the only leg day before a long ride keeps the legs, with reserve and once', async () => {
  at('2027-01-17T19:30:00Z');
  const ride = (a, n) => env.DB.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,start_time,end_time,payload_json) VALUES(?,'intervals','planned-workout',?,?,?,?)")
    .run(a.user.id, 'planned:r' + n, shiftDate(NEXT, n) + 'T09:00:00', shiftDate(NEXT, n) + 'T13:00:00', JSON.stringify({ name: 'Long ride', type: 'Ride', category: 'WORKOUT', start_date_local: shiftDate(NEXT, n) + 'T09:00:00', moving_time: 14400, icu_training_load: 200 }));
  const a = await athlete();
  ride(a, 5);
  const names = await builtWeek(a, [0, 1, 2, 4], [4]);
  assert.match(names[3], /Full Body with reserve/, names.join(' | '));
  const b = await athlete();
  ride(b, 1);
  const early = await builtWeek(b, [0, 2, 3, 4], [0]);
  assert.equal(early.filter(x => LEGS.test(x)).length, 1, early.join(' | '));
});

// A gym plan saved on a day of the week, nothing of it done.
async function savedPlan(a, n, list) {
  await a.call('gym?date=' + shiftDate(NEXT, n));
  env.DB.sqlite.prepare('INSERT INTO gym_plans(user_id,workout_date,values_json) VALUES(?,?,?)').run(a.user.id, shiftDate(NEXT, n), JSON.stringify(planValues({ date: shiftDate(NEXT, n), planName: 'Saved', rationale: '', rows: list.map(x => ['WORK', x, '1', '40', '8', '', '', '', 'FALSE', '', '', '', 'BILATERAL']) })));
}
const oneGym = async (a, n) => { at(shiftDate(NEXT, n) + 'T07:00:00Z'); return (await a.call('gym/generate', { date: shiftDate(NEXT, n), durationMinutes: 60, preview: true, userInitiated: true, focus: 'upper', focusSource: 'week' })).plan.planName; };
const UPPER_DAY = ['Dumbbell Bench Press', 'Lat Pulldown', 'Seated Cable Row', 'Seated Dumbbell Shoulder Press'], LEG_DAY = ['Leg Press', 'Romanian Deadlift', 'Lying Leg Curl'];

test('old and missed gym plans never hide that the week has no legs', async () => {
  at('2027-01-17T19:30:00Z');
  const dropped = await athlete();
  await savedPlan(dropped, 2, LEG_DAY);
  assert.match((await builtWeek(dropped, [0, 1, 3, 4], [])).at(-1), /Full Body with reserve/, 'the old Wednesday goes once the new days are built');
  const again = await athlete();
  for (const n of [0, 1, 3, 4]) await savedPlan(again, n, UPPER_DAY);
  assert.deepEqual(await builtWeek(again, [0, 1, 3, 4], [3]), ['Upper Body', 'Upper Body', 'Lower Body', 'Upper Body'], 'a day to be built again can still take the legs');
  assert.match((await builtWeek(await athlete(), [0, 1, 3, 4], [], { chosen: false })).at(-1), /Full Body with reserve/, 'without days chosen in the week plan');
  const missed = await athlete();
  await saveWeekPlan(scopedDb(env.DB, missed.user.id), { days: [['gym'], ['gym'], [], ['gym'], ['gym'], ['ride'], []] });
  await savedPlan(missed, 0, LEG_DAY);
  for (const n of [1, 3]) doneSets(missed, shiftDate(NEXT, n), UPPER_DAY);
  assert.match(await oneGym(missed, 4), /Full Body with reserve/, 'the missed Monday trained nothing');
  const yesterday = await athlete();
  await saveWeekPlan(scopedDb(env.DB, yesterday.user.id), { days: [['gym'], ['gym'], [], ['gym'], ['gym'], ['ride'], []] });
  await savedPlan(yesterday, 3, LEG_DAY);
  for (const n of [0, 1]) doneSets(yesterday, shiftDate(NEXT, n), UPPER_DAY);
  assert.match(await oneGym(yesterday, 4), /Full Body with reserve/, 'nor did the one missed yesterday');
});

test('two gyms the coach adds follow the one already saved between them', async () => {
  at(shiftDate(NEXT, 2) + 'T08:00:00Z');
  const a = await athlete();
  await saveWeekPlan(scopedDb(env.DB, a.user.id), { days: [['gym'], ['gym'], [], ['gym'], ['gym'], [], ['ride']] });
  for (const n of [0, 1]) doneSets(a, shiftDate(NEXT, n), UPPER_DAY);
  await savedPlan(a, 4, LEG_DAY);
  for (const [n, other] of [[3, 5], [5, 3]]) {
    const { plan } = await a.call('gym/generate', { date: shiftDate(NEXT, n), durationMinutes: 60, preview: true, userInitiated: true, fromCoach: true, gymDays: [shiftDate(NEXT, other)] });
    assert.doesNotMatch(plan.planName, LEGS, 'the legs are on Friday');
  }
});

test('one gym built again knows the legs of its whole week', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete();
  await saveWeekPlan(scopedDb(env.DB, a.user.id), { days: [['gym'], ['gym'], [], ['gym'], [], ['gym'], ['ride']] });
  await savedPlan(a, 0, LEG_DAY);
  for (const n of [1, 3]) await savedPlan(a, n, UPPER_DAY);
  at(NEXT + 'T06:00:00Z');
  const { plan } = await a.call('gym/generate', { date: shiftDate(NEXT, 5), durationMinutes: 60, preview: true, userInitiated: true, focus: 'upper', focusSource: 'week' });
  assert.equal(plan.planName, 'Upper Body');
});

test('a plan\'s session cut to the week\'s load is saved at the length the proposal shows', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete();
  await a.call('plans', { action: 'start', templateId: 'ride-ftp', startDate: NEXT });
  const { week } = await card(a);
  const items = JSON.parse(env.DB.sqlite.prepare('SELECT items_json FROM coach_week_drafts WHERE id=?').get(week.draftId).items_json).filter(x => x.plan?.family && x.sport !== 'swim');
  assert.ok(items.length);
  for (const x of items) {
    const { duration_minutes: minutes } = await getWorkout(env.DB, draftWorkoutId(x));
    assert.ok(Math.abs(minutes - x.minutes) <= 2, `${x.label}: shows ${x.minutes} min, saves ${minutes}`);
  }
});

test('the week opens again when the chat was closed before it showed', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete(), ask = body => a.call('coach/week-summary', body).then(r => r.posted?.chatId ?? null);
  const first = await ask({});
  assert.ok(first);
  assert.equal(await ask({}), first, 'closed at once and opened again');
  const chats = () => env.DB.sqlite.prepare('SELECT COUNT(*) n FROM assistant_chats WHERE user_id=?').get(a.user.id).n;
  assert.equal(chats(), 1, 'never a second chat');
  env.DB.sqlite.prepare("UPDATE assistant_chats SET created_at=datetime('now','-10 minutes') WHERE id=?").run(first);
  assert.equal(await ask({}), null, 'later the coach opens as every day');
  assert.equal(await ask({ open: true }), first, '"Open" on the card always leads to the week');
  env.DB.sqlite.prepare('UPDATE assistant_chats SET created_at=CURRENT_TIMESTAMP WHERE id=?').run(first);
  env.DB.sqlite.prepare("INSERT INTO assistant_messages(chat_id,user_id,role,content) VALUES(?,?,'user','Hi')").run(first, a.user.id);
  assert.equal(await ask({}), null, 'the athlete wrote in it: it was seen');
  env.DB.sqlite.prepare('DELETE FROM assistant_chats WHERE id=?').run(first);
  assert.equal(await ask({ open: true }), null, 'a deleted chat stays deleted');
});

test('a summary cut before its chat was made can be opened a minute later', async () => {
  at('2027-01-17T19:30:00Z');
  const a = await athlete();
  await a.call('coach/check-in');
  const claim = sent => env.DB.sqlite.prepare(`INSERT INTO push_log(user_id,kind,local_date,sent_at) VALUES(?,'coach-week-post',?,${sent}) ON CONFLICT(user_id,kind,local_date) DO UPDATE SET sent_at=excluded.sent_at`).run(a.user.id, MONDAY);
  claim("datetime('now')");
  const busy = await a.call('coach/week-summary', { open: true });
  assert.deepEqual([busy.posted, busy.pending], [null, true]);
  claim("datetime('now','-2 minutes')");
  assert.ok((await a.call('coach/week-summary', { open: true })).posted.chatId);
});
