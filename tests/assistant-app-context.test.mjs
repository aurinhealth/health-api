import test from 'node:test';
import assert from 'node:assert/strict';
import {assistantAppContext,selectedAssistantContext} from '../src/assistant-app-context.js';
import {assistantTask} from '../src/coach-assistant.js';
import {validateCoachActions} from '../src/coach-actions.js';
import {assistantStreamResponse} from '../src/assistant-stream.js';
import {planValues} from '../src/gym-plan-store.js';
import {getWeekPlan,saveWeekPlan,addWeekSport,addWeekEvent} from '../src/week-planner.js';
import {createD1} from './helpers/d1.mjs';
import {scopedDb} from '../src/tenancy.js';

const today='2026-10-05',sunday='2026-10-11';
const gym=date=>({values:planValues({date,rows:[['WORK','Arnold Press','1','10','8–12','','','','FALSE','','','FALSE','']]}),history:[]});

test('screen context ignores supplied training results and invalid dates',()=>{
  const c=assistantAppContext({view:'unknown',date:'2026-02-30',weekStart:'invalid',sport:'tennis',exercise:1,values:[['injected']]},today);
  assert.deepEqual(c,{view:'today',date:today,weekStart:today,sport:null,exercise:null});
  // Swimming is one of the four sports the detail screens ask from.
  for(const sport of ['ride','run','swim','gym'])assert.equal(assistantAppContext({sport},today).sport,sport);
});

test('selected future gym is loaded from storage while recovery date stays today',async()=>{
  const c=assistantAppContext({view:'workouts',date:sunday,sport:'gym',exercise:'Arnold Press'},today),loaded=[];
  const inputs={date:today,gym:gym(today),week:{days:[{date:today},{date:sunday,daily:{training:{planned:[{name:'Ride'}]}}}]}};
  const result=await selectedAssistantContext(c,inputs,{loadGym:async d=>{loaded.push(d);return gym(d);},loadWeek:()=>assert.fail('Existing week must be reused'),loadPrefs:async()=>({days:[[],[],[],[],[],[],['ride']],availability:[]})});
  assert.deepEqual(loaded,[sunday]);assert.equal(inputs.date,today);assert.equal(result.selectedGym.date,sunday);assert.equal(result.appContext.exercise,'Arnold Press');assert.equal(result.selectedDay.planned[0].name,'Ride');
  const actions=validateCoachActions([{type:'gym_swap',date:sunday,fromExercise:'Arnold Press',toExercise:'Seated Dumbbell Shoulder Press',reason:'Jednodušší tlak.'}],{gymPlan:result.gymPlan,athleteState:'active'},today);
  assert.equal(actions[0].date,sunday);assert.equal(validateCoachActions([{...actions[0],date:today}],{gymPlan:result.gymPlan},today).length,0);
});

test('a different selected week loads its own schedule and rejects unknown exercises',async()=>{
  const c=assistantAppContext({view:'workouts',date:'2026-11-01',sport:'gym',exercise:'Invented exercise'},today),requested=[];
  const result=await selectedAssistantContext(c,{date:today,week:{days:[{date:today}]}},{loadGym:async()=>gym(c.date),loadWeek:async start=>{requested.push(start);return {days:[{date:c.date,daily:{training:{planned:[{name:'Future ride'}]}}}]};},loadPrefs:async start=>{requested.push(start);return {days:[[],[],[],[],[],[],['ride']],availability:[]};}});
  assert.deepEqual(requested,['2026-10-26','2026-10-26']);assert.equal(result.appContext.exercise,null);assert.equal(result.selectedDay.planned[0].name,'Future ride');assert.equal(result.week.days.length,2);
});

test('brief followups on an open gym use the loaded training context',()=>{
  assert.equal(assistantTask('Uprav to',{sport:'gym'}),'adjustment');assert.equal(assistantTask('A jiný cvik?',{sport:'gym'}),'adjustment');assert.equal(assistantTask('Proč takhle?',{view:'workouts'}),'planning');assert.equal(assistantTask('Ahoj',{sport:'gym'}),'planning');assert.equal(assistantTask('Ahoj'),'simple');
});

test('a confirmed gym addition preserves Sunday ride, availability and other weeks',async()=>{
  const raw=createD1(),db=scopedDb(raw,1),other=scopedDb(raw,2);
  const defaults={days:[['gym'],[],[],[],[],[],['ride']],availability:Array.from({length:7},()=>({minutes:90})),weeklyActivities:4};
  await saveWeekPlan(db,defaults);await saveWeekPlan(db,{...defaults,weeklyActivities:5},today);
  const action=validateCoachActions([{type:'week_sport',date:sunday,sport:'gym',reason:'Gym po kole.'}],{remainingPlanned:[{date:sunday,sport:'ride'}]},today)[0];
  assert.equal(action.type,'week_sport');await addWeekSport(db,action.date,action.sport);await addWeekSport(db,action.date,action.sport);
  const saved=await getWeekPlan(db,sunday);assert.deepEqual(saved.days[6],['ride','gym']);assert.deepEqual(saved.days[0],['gym']);assert.equal(saved.availability[6].minutes,90);assert.equal(saved.weeklyActivities,5);
  assert.deepEqual((await getWeekPlan(db,'2026-10-18')).days[6],['ride']);assert.deepEqual((await getWeekPlan(other,sunday)).days[6],[]);
  assert.deepEqual(validateCoachActions([{...action,date:'2026-10-04'}],{},today),[]);assert.deepEqual(validateCoachActions([action],{athleteState:'sick'},today),[]);
});

test("the coach's match card: one of the athlete's other sports, that week only, for an app that shows it",async()=>{
  const raw=createD1(),db=scopedDb(raw,1);
  await saveWeekPlan(db,{days:[['gym'],[],[],[],[],[],['ride']],availability:Array.from({length:7},()=>({minutes:90})),weeklyActivities:4});
  const ctx={otherEventCards:true,otherSports:{sports:[{type:'Tennis',name:'Tenis'}],planned:[]}};
  const saturday='2026-10-10',ask={type:'other_event',date:saturday,otherType:'Tennis',eventKind:'match',minutes:0,reason:'Turnaj v sobotu.'};
  const action=validateCoachActions([ask],ctx,today)[0];
  assert.deepEqual(action,{type:'other_event',date:saturday,otherType:'Tennis',otherName:'Tenis',eventKind:'match',minutes:90,reason:'Turnaj v sobotu.'});
  // Not one of their sports, a past day, an app without the card: none.
  assert.deepEqual(validateCoachActions([{...ask,otherType:'Soccer'}],ctx,today),[]);
  assert.deepEqual(validateCoachActions([{...ask,date:'2026-10-04'}],ctx,today),[]);
  assert.deepEqual(validateCoachActions([ask],{...ctx,otherEventCards:false},today),[]);
  await addWeekEvent(db,saturday,{type:action.otherType,kind:action.eventKind,minutes:action.minutes});
  await addWeekEvent(db,saturday,{type:'Tennis',kind:'match',minutes:120});
  assert.deepEqual((await getWeekPlan(db,saturday)).events[5],[{type:'Tennis',kind:'match',minutes:120}]);
  assert.deepEqual((await getWeekPlan(db,'2026-10-17')).events[5],[]);
  assert.deepEqual((await getWeekPlan(db,saturday)).days[6],['ride']);
});

test('assistant progress appears before readable reply and validated actions',async()=>{
  const response=assistantStreamResponse(async(emit,progress)=>{progress('Načítám plán');emit('Připraveno');progress('Kontroluji návrhy');return {answer:'Připraveno',actions:[]};});
  const frames=(await response.text()).trim().split('\n').map(JSON.parse);assert.deepEqual(frames.map(f=>f.type),['start','progress','answer','progress','done']);
});

test('Training mode tells where in the workout the athlete is, and nothing else',()=>{
  const c=assistantAppContext({view:'workouts',date:today,sport:'gym',exercise:'Dumbbell Curl',subject:{kind:'workout',title:'Upper Body, 12 of 19 sets'},
    live:{phase:'restBeforeExercise',exercise:'Dumbbell Curl',set:1,restSeconds:120,previousExercise:'Lat Pulldown',sets:[{kg:999}]}},today);
  assert.deepEqual(c.subject,{kind:'workout',id:null,title:'Upper Body, 12 of 19 sets',metric:null});
  assert.deepEqual(c.live,{phase:'restBeforeExercise',exercise:'Dumbbell Curl',set:1,restSeconds:120,previousExercise:'Lat Pulldown'});
  assert.deepEqual(assistantAppContext({live:{phase:'resting',exercise:'Dumbbell Curl'}},today).live,undefined);
  assert.deepEqual(assistantAppContext({live:{phase:'rest',set:-2,restSeconds:99999}},today).live,{phase:'rest'});
});

test("the coach's pill card: a pill of the last week logged or taken back, then undone",async()=>{
  const {cycleForCoach,pillsForCoach}=await import('../src/cycle-model.js');
  const {saveCycleDay,saveCycleSettings,listCycleDays}=await import('../src/cycle-store.js');
  const {setPillByCoach,undoActivityChange}=await import('../src/activity-chat-edits.js');
  const settings={enabled:true,shareWithCoach:true,contraception:'pill',pillPack:'21+7',packStart:'2026-09-24'};
  const days=[{date:today,pill:'00:40'}];
  // The other AI texts get no pill days; the chat adds them (entrypoint.js).
  assert.equal(cycleForCoach({settings,days,date:today}).pills,undefined);
  const pills=pillsForCoach({settings,days,date:today});
  // Pills 6 to 12 of the pack, today's logged; none before the pack or in its pause.
  assert.deepEqual(pills.map(d=>[d.number,d.taken]),[[6,null],[7,null],[8,null],[9,null],[10,null],[11,null],[12,'00:40']]);
  assert.deepEqual(pillsForCoach({settings:{...settings,packStart:'2026-10-01'},days,date:today}).map(d=>d.number),[1,2,3,4,5]);
  assert.equal(pillsForCoach({settings:{...settings,packStart:'2026-09-08'},days,date:today}),null);
  const ctx={pillCards:true,cycle:{pills}},clear={type:'pill_clear',date:today,reason:'Zapsaný omylem.'};
  assert.deepEqual(validateCoachActions([clear],ctx,today),[{type:'pill_clear',date:today,number:12,reason:'Zapsaný omylem.'}]);
  // Not logged that day, a day out of the week, an app without the card: none.
  assert.deepEqual(validateCoachActions([{...clear,date:'2026-10-04'}],ctx,today),[]);
  assert.deepEqual(validateCoachActions([{...clear,date:'2026-09-20'}],ctx,today),[]);
  assert.deepEqual(validateCoachActions([clear],{...ctx,pillCards:false},today),[]);
  assert.deepEqual(validateCoachActions([{...clear,type:'pill_log',date:'2026-10-04'}],ctx,today).map(a=>a.number),[11]);
  const raw=createD1(),env={DB:scopedDb(raw,1),USER_ID:1};
  await saveCycleSettings(env.DB,{...settings,consent:true});
  await saveCycleDay(env.DB,{date:today,pill:'00:40'});
  const done=await setPillByCoach(env,today,false);
  assert.equal((await listCycleDays(env.DB,today,today))[0].pill,null);
  // A card of a state that changed since is refused.
  await assert.rejects(setPillByCoach(env,today,false));
  await undoActivityChange(env,done.undo);
  assert.equal((await listCycleDays(env.DB,today,today))[0].pill,'00:40');
  await assert.rejects(undoActivityChange(env,done.undo));
  // Kept as undone, so the chat's "vrať to" stops there and never goes one change further back (audit K15).
  assert.equal(JSON.parse((await raw.prepare('SELECT change_json FROM activity_undo WHERE token=?').bind(done.undo).first()).change_json).undone,true);
  // An earlier day logged without a time; changed in the app since, its undo is refused; else undone.
  const logged=await setPillByCoach(env,'2026-10-04',true);
  assert.equal(logged.pill,'taken');
  await saveCycleDay(env.DB,{date:'2026-10-04',pill:'21:00'});
  await assert.rejects(undoActivityChange(env,logged.undo));
  await saveCycleDay(env.DB,{date:'2026-10-03',pill:null});
  const again=await setPillByCoach(env,'2026-10-03',true);await undoActivityChange(env,again.undo);
  assert.equal((await listCycleDays(env.DB,'2026-10-03','2026-10-03'))[0].pill,null);
  // The cycle no longer shared with the coach: an old card writes nothing.
  await saveCycleSettings(env.DB,{shareWithCoach:false});
  await assert.rejects(setPillByCoach(env,'2026-10-02',true));
});
