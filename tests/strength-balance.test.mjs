import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStrengthPlan,EXERCISES } from '../src/strength-generator.js';
import { sportMuscleLoad,strengthCoverage } from '../src/strength-balance.js';
import { coachInstructions,coachContext } from '../src/coach-assistant.js';

const base=()=>({date:'2026-10-04',cycling:{recentRideTss:100,recentRideHours:2,recentActivities:[],plannedWorkouts:[]},recovery:{},strength:{recentCompletedSets:[]}});
const muscles=plan=>new Set(plan.loadEstimates.map(x=>EXERCISES[x.exercise].muscle));
for(const type of ['Ride','Run','RockClimbing'])test(type+' changes the dose while preserving whole-body strength patterns',()=>{
  const context=base();context.sports={recentActivities:[{id:type,date:'2026-10-03',type,durationHours:3,tss:180}]};
  const plan=generateStrengthPlan(context,{maxExercises:8});
  assert.ok(muscles(plan).has('quads')||muscles(plan).has('hamstrings'));
  assert.ok(muscles(plan).has('chest'));assert.ok(muscles(plan).has('back'));
  const patterns=new Set(plan.loadEstimates.map(x=>EXERCISES[x.exercise].pattern));assert.ok(patterns.has('pull'));assert.ok(patterns.has('pull_vertical'));
  const stressed=plan.loadEstimates.filter(x=>(plan.balance.sportMuscleLoad[EXERCISES[x.exercise].muscle]||0)>=1);
  // A big session cuts the muscles it used to two sets; legs after a long
  // ride (concentric, counted at 70 %) keep three sets with a reserve.
  assert.ok(stressed.length);assert.ok(stressed.every(x=>x.reducedDose&&x.sets<=2||x.moderated&&x.sets<=3));
  const usual=generateStrengthPlan(base(),{maxExercises:8});
  for(const x of stressed){const previous=usual.loadEstimates.find(p=>p.exercise===x.exercise);if(previous?.kg!=null)assert.ok(x.kg<=previous.kg);}
  assert.match(plan.rationale,/nenahrazuje.*silový trénink/);
});
test('a routine ride the day before does not cut the legs',()=>{
  const context=base();context.sports={recentActivities:[{id:'r',date:'2026-10-03',type:'Ride',durationHours:1.25,tss:60}]};
  const plan=generateStrengthPlan(context,{durationMinutes:60});
  const legs=plan.loadEstimates.filter(x=>['quads','hamstrings','glutes'].includes(EXERCISES[x.exercise].muscle));
  assert.ok(legs.length>=2);assert.ok(legs.every(x=>!x.reducedDose&&!x.moderated));
  assert.equal(plan.protectedLegs,false);
});
test('legs are protected only when a key ride is close, not because of the usual ride volume',()=>{
  const context=base();
  context.cycling={recentRideTss:900,recentRideHours:12,recentActivities:[{date:'2026-10-02',type:'Ride',name:'Endurance',tss:60,ctl:70}],plannedWorkouts:[{date:'2026-10-07',type:'Ride',name:'VO2 5x4',intensity:true,durationHours:1.25}],nextRide:{date:'2026-10-07',type:'Ride',name:'VO2 5x4',intensity:true,durationHours:1.25}};
  assert.equal(generateStrengthPlan(context,{durationMinutes:60}).protectedLegs,false);
  context.cycling.nextRide={...context.cycling.nextRide,date:'2026-10-05'};context.cycling.plannedWorkouts=[context.cycling.nextRide];
  const plan=generateStrengthPlan(context,{durationMinutes:60});
  assert.equal(plan.protectedLegs,true);assert.match(plan.rationale,/Zítra je v plánu náročná jízda \(VO2 5x4\)/);
  // Asked for legs: trained, with three sets and a reserve because of tomorrow.
  const lower=generateStrengthPlan(context,{durationMinutes:60,focus:'lower'});
  const legs=lower.loadEstimates.filter(x=>['quads','hamstrings','glutes'].includes(EXERCISES[x.exercise].muscle));
  assert.ok(legs.length>=3);assert.ok(legs.every(x=>x.moderated&&!x.reducedDose&&x.sets<=3));
  assert.match(lower.rationale,/u nich držet rezervu/);
});
test('sports do not count as completed strength coverage; future and warmup sets do not count either',()=>{
  const context=base();context.sports={recentActivities:[{date:'2026-10-03',type:'Ride',durationHours:3}]};
  context.strength.recentCompletedSets=[{exercise:'Pivot leg press',workout_date:'2026-10-03',type:'WARMUP'},{exercise:'Pivot leg press',workout_date:'2026-10-05',type:'WORK'},{exercise:'Lat pulldown',workout_date:'2026-10-02',type:'WORK',completed:true}];
  const coverage=strengthCoverage(context,EXERCISES);
  assert.equal(coverage.lastStrengthDateByMuscle.quads,undefined);assert.ok(coverage.undertrainedMuscles.includes('quads'));
  assert.equal(coverage.setsLast7Days.back,1);
});
test('sport load is dated, deduplicated, bounded and fades',()=>{
  const context=base(),ride={id:'1',date:'2026-10-03',type:'Ride',durationHours:2};
  context.cycling.recentActivities=[ride];context.sports={recentActivities:[ride,{id:'old',date:'2026-09-27',type:'Ride',durationHours:5},{id:'future',date:'2026-10-05',type:'Ride',durationHours:5}]};
  assert.equal(sportMuscleLoad(context).get('quads'),4/3*.7);
  context.sports.recentActivities=[];context.cycling.recentActivities=[{...ride,date:'2026-10-02'}];
  assert.equal(sportMuscleLoad(context).get('quads'),2/3*.7);
});
test('weekly reserve role does not permanently exclude legs; explicit upper-body choice is respected',()=>{
  const context=base();context.cycling.nextRide={name:'VO2',intensity:true,durationHours:1};
  const automatic=generateStrengthPlan(context,{focus:'upper',focusSource:'week'});
  assert.ok(muscles(automatic).has('quads')||muscles(automatic).has('hamstrings'));
  context.cycling.nextRide=null;
  const weekly=generateStrengthPlan(context,{focus:'upper',focusSource:'week'});
  assert.ok(weekly.loadEstimates.some(x=>x.reducedDose&&['quads','hamstrings'].includes(EXERCISES[x.exercise].muscle)));
  const manual=generateStrengthPlan(context,{focus:'upper'});
  assert.equal(manual.planName,'Upper Body');assert.ok(!muscles(manual).has('quads'));assert.ok(!muscles(manual).has('hamstrings'));
});
test('AI instructions distinguish sport load from strength coverage',()=>{
  assert.match(coachInstructions,/lezení záda a paže/);assert.match(coachInstructions,/nikdy není trvalým filtrem partií/);
});
test('AI sees recent completed strength sets instead of the oldest tail of descending history',()=>{
  const history=[{workout_date:'2026-10-03',exercise:'Pivot leg press',type:'WORK',completed:1},...Array.from({length:20},()=>({workout_date:'2026-08-01',exercise:'DB bench press',type:'WORK',completed:1}))];
  const context=coachContext({date:'2026-10-04',gym:{history}});
  assert.equal(context.gym.length,1);assert.equal(context.strengthCoverage.setsLast7Days.quads,1);assert.equal(context.strengthCoverage.setsLast7Days.chest,undefined);
});
test('a hard or long run tomorrow spares the legs like a key ride, and says it is a run',()=>{
  const context=base();
  const run={date:'2026-10-05',type:'Run',name:'Intervaly 6×800',intensity:true,durationHours:1};
  context.running={recentActivities:[],plannedWorkouts:[run],nextRun:run};
  const plan=generateStrengthPlan(context,{durationMinutes:60});
  assert.equal(plan.protectedLegs,true);assert.match(plan.rationale,/Zítra je v plánu náročný běh \(Intervaly 6×800\)/);assert.doesNotMatch(plan.rationale,/jízd/);
  context.running.nextRun=context.running.plannedWorkouts[0]={date:'2026-10-05',type:'Run',name:'Klidný běh',intensity:false,durationHours:.75};
  assert.equal(generateStrengthPlan(context,{durationMinutes:60}).protectedLegs,false);
});

test('a 90-minute walk loads the legs far less than a run (Revize 2026-10-16, nález 28)',()=>{
  const load=type=>{const context=base();context.sports={recentActivities:[{id:type,date:'2026-10-03',type,durationHours:1.5}]};return sportMuscleLoad(context).get('quads');};
  assert.equal(load('Run'),1);
  assert.ok(load('Walk')<.5,String(load('Walk')));
  // So a walk yesterday leaves the legs their full dose.
  const context=base();context.sports={recentActivities:[{id:'walk',date:'2026-10-03',type:'Walk',durationHours:1.5}]};
  assert.ok(!generateStrengthPlan(context,{maxExercises:8}).loadEstimates.some(x=>x.reducedDose||x.moderated));
});
test('a split day names the date its part was last trained, never "N days ago" (606)',()=>{
  const at=(date,list)=>list.map(exercise=>({workout_date:date,exercise,actual_kg:40,actual_reps:10,set_type:'WORK'}));
  const context=base();context.date='2026-11-21';
  context.strength={recentCompletedSets:[...at('2026-11-15',['Pivot leg press','Leg extension Prime','Prone leg curl Prime']),...at('2026-11-19',['DB bench press','Lat pulldown','DB shoulder press'])]};
  const plan=generateStrengthPlan(context,{durationMinutes:60,weeklyGymDays:4});
  assert.match(plan.rationale,/naposledy ne 15\. 11\. Cviky/);assert.doesNotMatch(plan.rationale,/před \d+ dny/);
  // The same part planned ahead is no "last trained" (667 check: a future date in the sentence).
  context.strength.plannedSessions=[{date:'2026-11-24',exercises:['Pivot leg press','Leg extension Prime']}];
  const ahead=generateStrengthPlan(context,{durationMinutes:60,weeklyGymDays:4});
  assert.doesNotMatch(ahead.rationale,/naposledy \S+ 2[2-9]\. 11\./);
});
test('a split day never names a planned day later in the week as last trained (655: "Sun 13 Dec" on a Tuesday)',()=>{
  const at=(date,list)=>list.map(exercise=>({workout_date:date,exercise,actual_kg:40,actual_reps:10,set_type:'WORK'}));
  const context=base();context.date='2026-11-21';
  context.strength={recentCompletedSets:[...at('2026-11-15',['Pivot leg press','Leg extension Prime','Prone leg curl Prime']),...at('2026-11-19',['DB bench press','Lat pulldown','DB shoulder press'])],
    plannedSessions:[{date:'2026-11-25',exercises:['Pivot leg press','Leg extension Prime','Prone leg curl Prime']}]};
  const plan=generateStrengthPlan(context,{durationMinutes:60,weeklyGymDays:4});
  assert.match(plan.rationale,/naposledy ne 15\. 11\./);assert.doesNotMatch(plan.rationale,/naposledy st 25\. 11\./);
});

test('a match two days ago counts on the legs for the gym, like a run', () => {
  const context = { ...base(), sports: { recentActivities: [{ id: 'm1', date: '2026-10-03', type: 'Soccer', name: 'Zápas', durationHours: 1.5 }] } };
  const load = sportMuscleLoad(context);
  assert.ok(load.get('quads') > 0 && load.get('calves') > 0);
  assert.equal(load.get('chest'), undefined);
});
