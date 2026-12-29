import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAdaptiveDecision } from '../src/adaptive-engine.js';
import { generateStrengthPlan } from '../src/strength-generator.js';
import { recoveryReadiness, mergeWellnessRows } from '../src/recovery-model.js';
import { buildToday } from '../src/app-today.js';

const date='2026-10-08';
const day=o=>new Date(Date.parse(date+'T12:00:00Z')+o*86400000).toISOString().slice(0,10);
const series=today=>[...Array.from({length:30},(_,i)=>({id:day(-30+i),hrv:70+(i%4)*2,restingHR:50+(i%2)})),{id:date,...today}];
const context=today=>({date,wellnessSeries:series(today),recovery:{sleep_duration_minutes:[{sampleTime:date+'T06:30:00',value:470}]},cycling:{recentRideTss:300,recentRideHours:5,recentActivities:[],plannedWorkouts:[]}});

test('the coach uses the same recovery score as the dashboard',()=>{
  const sleepSessions=[{date,startTime:day(-1)+'T22:40:00Z',endTime:date+'T06:30:00Z',durationMin:470,timeInBedMin:490}];
  const ctx={...context({hrv:73,restingHR:50}),sleepSessions,profile:{age:40,sleepGoal:500}};
  const d=buildAdaptiveDecision(ctx);
  // Today with the same rows, nights and profile shows this number.
  const today=buildToday({date,health:{wellness:ctx.wellnessSeries},sleep:{sessions:sleepSessions},profile:ctx.profile});
  assert.equal(d.recovery.model,'shared');assert.equal(d.recovery.score,today.readiness.score);
  assert.equal(d.recovery.sleepNeed,500);
  assert.ok(buildAdaptiveDecision({...ctx,wellnessSeries:series({hrv:45,restingHR:60})}).recovery.score<today.readiness.score);
});
test('without a personal baseline the coach falls back to the older rules',()=>{
  assert.equal(buildAdaptiveDecision({date,wellnessSeries:[],recovery:{},cycling:{}}).recovery.model,'legacy');
});
test('Intervals.icu fills only what Google Health lacks',()=>{
  const rows=mergeWellnessRows([{id:day(0),hrv:60}],[{id:day(0),hrv:90,restingHR:48},{id:day(-1),respiration:14}]);
  assert.deepEqual(rows,[{id:day(-1),respiration:14,respirationSource:'intervals'},{id:day(0),hrv:60,restingHR:48,restingHRSource:'intervals'}]);
});
test('deep endurance fatigue (TSB) protects the legs instead of a load ratio',()=>{
  const base={date,cycling:{recentRideTss:200,recentRideHours:4,plannedWorkouts:[],recentActivities:[{date:day(-3),type:'Ride',name:'Endurance',tss:60,durationHours:1.5,ctl:60,atl:90}]},recovery:{},strength:{recentCompletedSets:[]}};
  const tired=generateStrengthPlan(base,{maxExercises:8});
  base.cycling.recentActivities[0].atl=62;
  const fresh=generateStrengthPlan(base,{maxExercises:8});
  assert.match(JSON.stringify(tired),/forma TSB -30/);
  assert.doesNotMatch(JSON.stringify(fresh),/forma TSB/);
});

test('a falling 7-day HRV before the week makes it a recovery week for everything',async()=>{
  const { hrvWeekTrendDown, recoveryWeek } = await import('../src/week-planner.js');
  const monday='2026-10-05',d=o=>new Date(Date.parse(monday+'T12:00:00Z')+o*86400000).toISOString().slice(0,10);
  const rows=Array.from({length:60},(_,i)=>({id:d(-67+i),hrv:70+(i%5)}));
  assert.equal(hrvWeekTrendDown([...rows,...Array.from({length:7},(_,i)=>({id:d(-7+i),hrv:72}))],monday),false);
  assert.equal(hrvWeekTrendDown([...rows,...Array.from({length:7},(_,i)=>({id:d(-7+i),hrv:60}))],monday),true);
  assert.equal(hrvWeekTrendDown([...rows,...Array.from({length:3},(_,i)=>({id:d(-3+i),hrv:50}))],monday),false);
  assert.deepEqual(recoveryWeek({base:500,weekLoads:[400],hrvDown:true}),{recovery:true,reason:'hrv_trend'});
  assert.deepEqual(recoveryWeek({base:500,weekLoads:[400]}),{recovery:false,reason:null});
});

test('with the sleep sessions the coach uses the same night and sleep need as the dashboard',async()=>{
  const { sleepNeedFor } = await import('../src/recovery-model.js');
  const ctx=context({hrv:73,restingHR:50});
  ctx.profile={age:70};ctx.sleepSessions=[{date,durationMin:400,timeInBedMin:430},{date:day(-1),durationMin:30,nap:true}];
  const d=buildAdaptiveDecision(ctx);
  const need=sleepNeedFor({date,age:70,rows:ctx.wellnessSeries,sessions:ctx.sleepSessions}).need;
  assert.equal(d.recovery.sleepNeed,need);assert.equal(d.recovery.sleepMinutes,400);
  assert.equal(d.recovery.score,recoveryReadiness({rows:ctx.wellnessSeries,date,night:ctx.sleepSessions[0],sleepNeed:need}).score);
});

test('the week target holds at maintenance when CTL already ramps over 8 a week',async()=>{
  const { weekTargets } = await import('../src/week-planner.js');
  const args={roles:[],ctl:60,days:[],today:'2026-10-05',weekStart:'2026-10-05',weekLoads:[400]};
  assert.equal(weekTargets(args).target,Math.round(420*1.05));
  const hold=weekTargets({...args,rampRate:9});assert.equal(hold.target,420);assert.equal(hold.rampHold,true);
});

test('the recovery week reads HRV from the source with the most mornings, never a mix', async () => {
  const { hrvWeekTrendDown, hrvSourceRows } = await import('../src/week-planner.js');
  const monday = '2026-10-05', d = o => new Date(Date.parse(monday + 'T12:00:00Z') + o * 86400000).toISOString().slice(0, 10);
  // No Intervals.icu HRV; the watch (Google, RMSSD) falls in the last week, Apple's few SDNN days do not count.
  const health = Array.from({ length: 67 }, (_, i) => ({ id: d(-67 + i), hrv: 40, hrvBySource: { 'google-wearables': i >= 60 ? 55 : 70 + (i % 5), ...(i % 20 === 0 ? { 'apple-health:sdnn': 40 } : {}) } }));
  const rows = hrvSourceRows([{ id: d(-1), hrv: 60 }], health, monday);
  assert.equal(rows.find(r => r.id === d(-1)).hrv, 55);
  assert.equal(hrvWeekTrendDown(rows, monday), true);
  // Intervals.icu (no tag, it may hold two watches) wins only with more mornings that week.
  const intervals = Array.from({ length: 67 }, (_, i) => ({ id: d(-67 + i), hrv: 70 + (i % 5) }));
  assert.equal(hrvWeekTrendDown(hrvSourceRows(intervals, health, monday), monday), true, 'a tie keeps the watch');
  const gaps = health.map((r, i) => i >= 64 ? { id: r.id } : r);
  assert.equal(hrvWeekTrendDown(hrvSourceRows(intervals, gaps, monday), monday), false);
});

// Audit 5.1: WHOOP (RMSSD, ~70 ms) for two months, then an Apple Watch (SDNN,
// ~45 ms) without a day of both. A mix reads as a falling HRV for weeks.
const switchedWatch = (monday, appleDays) => {
  const d = o => new Date(Date.parse(monday + 'T12:00:00Z') + o * 86400000).toISOString().slice(0, 10);
  return Array.from({ length: 67 }, (_, i) => i >= 67 - appleDays
    ? { id: d(-67 + i), hrv: 44 + (i % 3), hrvSource: 'apple-health:sdnn' }
    : { id: d(-67 + i), hrv: 68 + (i % 5), hrvSource: 'whoop' });
};

test('after a switch to another watch the recovery week never mixes the two HRV scales', async () => {
  const { hrvWeekTrendDown, hrvSourceRows } = await import('../src/week-planner.js');
  const monday = '2026-10-05';
  for (const days of [5, 10, 20, 30]) {
    const health = switchedWatch(monday, days);
    assert.equal(hrvWeekTrendDown(hrvSourceRows([], health, monday), monday), false, days + ' Apple days');
    // Intervals.icu got both watches' values (a mix): the tagged watch still wins.
    const intervals = health.map(r => ({ id: r.id, hrv: r.hrv }));
    assert.equal(hrvWeekTrendDown(hrvSourceRows(intervals, health, monday), monday), false, days + ' Apple days, with Intervals.icu');
  }
  // The new watch's own falling week still counts once it has its 14 mornings.
  const d = o => new Date(Date.parse(monday + 'T12:00:00Z') + o * 86400000).toISOString().slice(0, 10);
  const low = switchedWatch(monday, 30).map(r => r.id >= d(-7) ? { ...r, hrv: 36 } : r);
  assert.equal(hrvWeekTrendDown(hrvSourceRows([], low, monday), monday), true);
});

test('the sleep need adds no HRV-low minutes after a switch to another watch', async () => {
  const { hrvStatusLow } = await import('../src/recovery-model.js');
  const monday = '2026-10-05', rows = switchedWatch(monday, 8), last = rows.at(-1).id;
  assert.equal(hrvStatusLow(rows, last), false);
  const whoopLow = switchedWatch(monday, 0).map((r, i) => i >= 60 ? { ...r, hrv: 50 } : r);
  assert.equal(hrvStatusLow(whoopLow, last), true, 'one watch\'s own low week still counts');
});

test('a red morning or signs of illness leave the gym out today',()=>{
  const plan=(today,extra={})=>{const ctx={...context(today),strength:{recentCompletedSets:[]},...extra};ctx.adaptive=buildAdaptiveDecision(ctx);return ()=>generateStrengthPlan(ctx,{maxExercises:6});};
  assert.doesNotThrow(plan({hrv:74,restingHR:50}));
  assert.throws(plan({hrv:40,restingHR:60}),/červená zóna|red zone/);
  const breathing=context({hrv:74,restingHR:50,respiration:19});
  breathing.wellnessSeries=breathing.wellnessSeries.map(r=>r.id===date?r:{...r,respiration:14+(Number(r.id.slice(-1))%2)*0.2});
  breathing.strength={recentCompletedSets:[]};breathing.adaptive=buildAdaptiveDecision(breathing);
  assert.ok(breathing.adaptive.recovery.flags.includes('respiration_elevated'));
  assert.throws(()=>generateStrengthPlan(breathing,{maxExercises:6}),/nad tvým obvyklým rozmezím|above your usual range/);
});

// 2026-12-28: a red morning refused a workout the athlete asked for. A low readiness makes it lighter
// and says so; signs of illness still stop it, and so does everything nobody asked for (test above).
const kg=r=>Number(String(r[3]).replace(',','.')),work=plan=>plan.rows.filter(r=>r[0]==='WORK');
const benched=[-3,-7].flatMap(o=>[1,2,3].map(set_no=>({workout_date:day(o),exercise:'Barbell Bench Press',set_no,type:'WORK',planned_kg:80,actual_kg:80,actual_reps:8,planned_reps:'6–10',rpe:8,completed:1})));
const gymOn=(today,extra={})=>{const ctx={...context(today),strength:{recentCompletedSets:benched},...extra};ctx.adaptive=buildAdaptiveDecision(ctx);return ctx;};

test('a workout the athlete asks for on a red morning is built lighter and says why',()=>{
  const red=gymOn({hrv:40,restingHR:60}),options={focusMuscles:['chest','front_delts','side_delts','rear_delts','triceps'],durationMinutes:60};
  assert.equal(red.adaptive.recovery.zone,'red');
  const plan=generateStrengthPlan(red,{...options,askedOnRed:true}),usual=generateStrengthPlan(gymOn({hrv:74,restingHR:50}),options);
  assert.match(plan.rationale,/^(Připravenost je dnes nízká|Readiness is low today)/);
  assert.ok(work(plan).length>0&&work(plan).length<work(usual).length,work(plan).length+' / '+work(usual).length);
  assert.ok(work(plan).every(r=>/(nízká připravenost|low readiness): .*3 (opakování v rezervě|reps in reserve)/.test(r[9])));
  assert.ok(work(plan).every(r=>r[11]!=='TRUE'));
  assert.match(plan.planName,/lehčí den|lighter day/);
});

test('signs of illness stop the workout even when the athlete asks for it',()=>{
  const breathing=gymOn({hrv:40,restingHR:60,respiration:19});
  breathing.wellnessSeries=breathing.wellnessSeries.map(r=>r.id===date?r:{...r,respiration:14+(Number(r.id.slice(-1))%2)*0.2});
  breathing.adaptive=buildAdaptiveDecision(breathing);
  assert.throws(()=>generateStrengthPlan(breathing,{askedOnRed:true}),/nad tvým obvyklým rozmezím|above your usual range/);
  assert.throws(()=>generateStrengthPlan(gymOn({hrv:74,restingHR:50},{checkin:'sick'}),{askedOnRed:true}),/Nemoc|Sick/);
  assert.throws(()=>generateStrengthPlan(gymOn({hrv:40,restingHR:60},{athleteState:{status:'sick'}}),{askedOnRed:true}));
});

test('a saved workout on a red morning keeps its exercises, lighter; its weight is no base for the next one',async()=>{
  const { templateStrengthPlan }=await import('../src/strength-generator.js'),{ progressionDecision }=await import('../src/strength-intelligence.js');
  const template={sport:'gym',name:'Push',minutes:60,exercises:[{name:'Barbell Bench Press',sets:4,reps:'6–10'}]},red=gymOn({hrv:40,restingHR:60});
  assert.throws(()=>templateStrengthPlan(red,template),/červená zóna|red zone/);
  const rows=work(templateStrengthPlan(red,template,{askedOnRed:true}));
  assert.equal(rows.length,2);
  assert.ok(kg(rows[0])>0&&kg(rows[0])<80,String(rows[0][3]));
  const light=rows.map((r,i)=>({workout_date:date,exercise:r[1],set_no:i+1,type:'WORK',planned_kg:kg(r),actual_kg:kg(r),actual_reps:8,rpe:6,completed:1,note:r[9]}));
  assert.equal(progressionDecision([...benched,...light],'Barbell Bench Press','6–10',1,day(3)).topKg,80);
});

test('a red morning in the first sessions after a break raises no weight',async()=>{
  const { templateStrengthPlan }=await import('../src/strength-generator.js');
  // Back after 40 days three days ago, easy: a usual day may step up, a red one holds.
  const sets=[-3,-43].flatMap(o=>[1,2,3].map(set_no=>({workout_date:day(o),exercise:'Barbell Bench Press',set_no,type:'WORK',planned_kg:80,actual_kg:80,actual_reps:10,planned_reps:'6–10',rpe:7,completed:1})));
  const template={sport:'gym',name:'Push',minutes:60,exercises:[{name:'Barbell Bench Press',sets:4,reps:'6–10'}]};
  const top=today=>{const plan=templateStrengthPlan(gymOn(today,{strength:{recentCompletedSets:sets}}),template,{askedOnRed:true});assert.ok(plan.deload.gapReturn);return Math.max(...work(plan).map(kg));};
  assert.ok(top({hrv:74,restingHR:50})>80);
  assert.ok(top({hrv:40,restingHR:60})<=80);
});

test('the app gets the lighter workout on a red morning, the coach\'s own card and the automation do not',async t=>{
  t.mock.method(console,'error',()=>{});
  const { readFileSync }=await import('node:fs'),{ createD1 }=await import('./helpers/d1.mjs'),{ scopedDb }=await import('../src/tenancy.js'),{ internalHeaders }=await import('../src/internal-auth.js'),{ default:gateway }=await import('../src/strength-gateway.js'),{ localToday }=await import('../src/user-time.js');
  const raw=createD1();raw.sqlite.exec(readFileSync(new URL('../staging/schema.sql',import.meta.url),'utf8'));
  const now=localToday(),put=raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,value_numeric,payload_json) VALUES(1,'google-wearables',?,?,?,?,'{}')");
  for(let o=-30;o<=0;o++){
    const at=new Date(Date.parse(now+'T12:00:00Z')+o*86400000).toISOString().slice(0,10);
    put.run('daily-heart-rate-variability','hrv'+at,at,o?70+(-o%4)*2:40);
    put.run('daily-resting-heart-rate','rhr'+at,at,o?50+(-o%2):60);
  }
  const ask=async body=>{
    const response=await gateway.fetch(new Request('https://x/strength/generate-plan',{method:'POST',headers:{...internalHeaders(),'Content-Type':'application/json'},body:JSON.stringify({date:now,durationMinutes:60,preview:true,...body})}),{DB:scopedDb(raw,1),USER_ID:1},{waitUntil(){}});
    return { status:response.status, text:await response.text() };
  };
  const app=await ask({userInitiated:true});
  assert.equal(app.status,200,app.text);
  assert.match(app.text,/Připravenost je dnes nízká.*lehčí verze/);
  for(const body of [{},{userInitiated:true,fromCoach:true}]){
    const refused=await ask(body);
    assert.notEqual(refused.status,200);
    assert.match(refused.text,/Posilovnu dnes vynech/);
  }
});

// Morning report 2026-12-29: "Skip the gym today" was answered as HTTP 500 and counted as a server fault.
test('a gym workout refused for a reason the athlete can read is a 400, a real failure stays a 500',async t=>{
  t.mock.method(console,'error',()=>{});
  const { readFileSync }=await import('node:fs'),{ createD1 }=await import('./helpers/d1.mjs'),{ scopedDb }=await import('../src/tenancy.js'),{ internalHeaders }=await import('../src/internal-auth.js'),{ default:gateway }=await import('../src/strength-gateway.js'),{ localToday }=await import('../src/user-time.js');
  const raw=createD1();raw.sqlite.exec(readFileSync(new URL('../staging/schema.sql',import.meta.url),'utf8'));
  const ask=async(body,DB=scopedDb(raw,1))=>{
    const response=await gateway.fetch(new Request('https://x/strength/generate-plan',{method:'POST',headers:{...internalHeaders(),'Content-Type':'application/json'},body:JSON.stringify({date:localToday(),durationMinutes:60,preview:true,userInitiated:true,...body})}),{DB,USER_ID:1},{waitUntil(){}});
    return { status:response.status, message:(await response.json()).message };
  };
  const focus=await ask({focus:'left ear'});
  assert.equal(focus.status,400);assert.match(focus.message,/Neznámé zaměření|Unknown workout focus/);
  const muscles=await ask({focusMuscles:['nope']});
  assert.equal(muscles.status,400);assert.match(muscles.message,/známých partií|known muscle groups/);
  const short=await ask({preview:false,durationMinutes:20});
  assert.equal(short.status,400);assert.match(short.message,/30 minut/);
  // The workout is built and only its save fails: past the context's own error branch.
  const noSave={...raw,prepare(sql){if(/INTO gym_plans/i.test(sql))throw new Error('D1_ERROR: overloaded');return raw.prepare(sql);}};
  const unsaved=await ask({preview:false},scopedDb(noSave,1));
  assert.equal(unsaved.status,500,unsaved.message);assert.match(unsaved.message,/D1_ERROR/);
  const { getJournalSettings, saveJournalEntry }=await import('../src/journal-store.js'),db=scopedDb(raw,1);
  await saveJournalEntry(db,await getJournalSettings(db),{date:localToday(),key:'sick',answer:1});
  const sick=await ask({});
  assert.equal(sick.status,400,sick.message);assert.match(sick.message,/Nemoc|Sick/);
  const down=await ask({},{prepare(){throw new Error('D1_ERROR: overloaded')},batch(){throw new Error('D1_ERROR: overloaded')}});
  assert.equal(down.status,500);
});
