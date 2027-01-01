import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createD1} from './helpers/d1.mjs';
import {grantAiConsent} from './helpers/consent.mjs';
import {scopedDb} from '../src/tenancy.js';
import {completeOnboarding,onboardingStatus,hasRecentActivityData} from '../src/onboarding.js';
import {subscriptionStatus,assertAIAccess} from '../src/subscription.js';
import {savePersonalFood,listPersonalFoods,deletePersonalFood,searchFoodCatalog} from '../src/personal-foods.js';
import {reportFood,saveSharedFood} from '../src/shared-foods.js';
import {saveRecipe,listRecipes,deleteRecipe,searchRecipes} from '../src/personal-recipes.js';
import {scheduleWorkoutInIntervals,getScheduledWorkouts} from '../src/workout-library.js';
import {movePlannedEvent,deletePlannedEvent,setPlannedEnvironment} from '../src/planned-events.js';
import {retryWorkoutExports,importedEventIsLocal,completeLocalWorkout} from '../src/local-workouts.js';
import {EXERCISES,generateStrengthPlan} from '../src/strength-generator.js';
import {EXERCISE_STATIONS} from '../src/gym-equipment.js';
import {dashboardSyncStatus,startDashboardSync} from '../src/dashboard-sync.js';
const schema=readFileSync(new URL('../staging/schema.sql',import.meta.url),'utf8');
function setup(){const raw=createD1();raw.sqlite.exec(schema);const a=scopedDb(raw,1),b=scopedDb(raw,2);return {raw,a,b,env:{DB:a,USER_ID:1,CONNECTED_PROVIDERS:[]}};}
const input=()=>({profile:{sex:'male',age:30,height:180,activity:'light',sportHours:'3-6',goal:'maintain',mainSport:'cycling',sportGoal:'Zlepšit kondici'},weightKg:80,training:{experience:'beginner',equipment:'dumbbells',limitations:'',availability:Array.from({length:7},()=>({minutes:60}))}});
const food={name:'Test jogurt',brand:'Test',calories_100g:100,protein_100g:5,carbs_100g:11,fat_100g:4,nutrition_basis:'g'};
const recipe={name:'Jogurtová svačina',servings:2,ingredients:[{name:'Jogurt',quantity:200,unit:'g',calories:200,protein_g:10,carbs_g:22,fat_g:8}]};
test('account setup works without providers, persists per account and allows skipping missing calorie data',async()=>{
 const {a,b,env}=setup();assert.equal((await onboardingStatus(env)).completed,false);
 const partial=input();partial.profile.sex='';const skipped=await completeOnboarding(env,partial);assert.equal(skipped.completed,true);assert.equal(skipped.baseline.ready,false);assert.ok(skipped.baseline.missing.includes('sex'));
 await assert.rejects(completeOnboarding(env,{weightKg:500}),/hmotnost/);
 const result=await completeOnboarding(env,input());assert.equal(result.baseline.ready,true);assert.ok(result.baseline.sportDaily>0);
 assert.equal((await onboardingStatus(env)).completed,true);assert.equal((await onboardingStatus({...env,DB:b,USER_ID:2})).completed,false);
 // The weight says where it came from, so the setup never names a service it did not come from.
 assert.equal((await onboardingStatus(env)).weightSource,'manual');assert.equal((await onboardingStatus({...env,DB:b,USER_ID:2})).weightSource,null);
 await completeOnboarding(env,input());assert.equal((await a.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE user_id=? AND source_family='manual'").bind(1).first()).n,1);
 assert.equal(await hasRecentActivityData(a),false);
});
test('running the setup again keeps the "I don\'t eat" list and its check after paused health data',async()=>{
 const {a,env}=setup();await completeOnboarding(env,input());
 const save=profile=>a.prepare('UPDATE dashboard_profile SET profile_json=? WHERE user_id=? AND id=1').bind(JSON.stringify(profile),1).run();
 const saved=async()=>JSON.parse((await a.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id=? AND id=1').bind(1).first()).profile_json);
 await save({goal:'maintain',dietAvoid:['milk']});await completeOnboarding(env,{...input(),profile:{...input().profile,dietAvoid:[]}});assert.deepEqual((await saved()).dietAvoid,['milk']);
 await save({goal:'maintain',avoidAsk:true});await completeOnboarding(env,{...input(),profile:{...input().profile,avoidAsk:false}});assert.equal((await saved()).avoidAsk,true);
});
test('pilot grants AI to consenting invited accounts; an enabled paywall checks server-side expiration',async()=>{
 const {a,raw,env}=setup();grantAiConsent(raw,1);assert.equal((await subscriptionStatus(env)).aiAccess,true);await assertAIAccess(env);
 const paid={...env,AI_PAYWALL_ENABLED:'true'};await assert.rejects(assertAIAccess(paid),e=>e.status===402);
 await a.prepare("INSERT INTO subscriptions(user_id,plan,valid_until) VALUES(1,'ai','2099-01-01')").run();assert.equal((await subscriptionStatus(paid)).aiAccess,true);
 await a.prepare("UPDATE subscriptions SET valid_until='2000-01-01' WHERE user_id=1").run();await assert.rejects(assertAIAccess(paid),e=>e.status===402);
 assert.equal((await subscriptionStatus({...paid,DB:scopedDb(setup().raw,2),USER_ID:2})).aiAccess,false);
});
test('food edits retain identity, preserve other accounts, stay private until approved and accept one report per account',async()=>{
 const {a,b}=setup();const p=await savePersonalFood(a,food);const q=await savePersonalFood(b,food);
 assert.ok((await searchFoodCatalog(b,'Test jogurt')).every(f=>!f.catalog_id));
 const changed=await savePersonalFood(a,{...p,name:'Přejmenovaný jogurt',calories_100g:110});assert.equal(changed.id,p.id);assert.equal((await listPersonalFoods(a)).length,1);assert.equal((await listPersonalFoods(b))[0].name,food.name);
 assert.equal((await searchFoodCatalog(b,'Přejmenovaný jogurt')).length,0);
 await assert.rejects(savePersonalFood(b,{...changed,id:'not-owned'}),/nebyla nalezena/);
 await deletePersonalFood(a,p.id);assert.equal((await listPersonalFoods(a)).length,0);assert.equal((await listPersonalFoods(b)).length,1);
 assert.equal((await searchFoodCatalog(a,'Test jogurt')).length,0);
 await saveSharedFood(a,food);
 const candidate=(await searchFoodCatalog(a,'Test jogurt'))[0];assert.ok(candidate.catalog_id);assert.equal(candidate.id,undefined);assert.equal(candidate.label_verified,true);
 await reportFood(a,{catalogId:candidate.catalog_id,reason:'Nesedí kalorie'});await reportFood(a,{catalogId:candidate.catalog_id,reason:'Nesedí tuky'});
 assert.equal((await searchFoodCatalog(a,'Test jogurt'))[0].reports,1);assert.equal((await searchFoodCatalog(a,'')).length,0);
 await deletePersonalFood(b,q.id);assert.equal((await searchFoodCatalog(a,'Test jogurt')).length,1);
});
test('recipes calculate portions, remain private unless shared and can be edited and deleted without cross-account access',async()=>{
 const {a,b}=setup();const r=await saveRecipe(a,recipe);assert.equal(r.portion.calories_100g,100);assert.equal((await searchRecipes(b,'Jogurtová')).length,0);
 await saveRecipe(a,{...r,shared:true});const found=(await searchRecipes(b,'Jogurtová'))[0];assert.equal(found.calories_100g,100);assert.ok(found.catalog_id);assert.equal(found.id,undefined);
 await assert.rejects(saveRecipe(b,{...r,name:'Útok'}),/nebylo nalezeno/);
 await saveRecipe(a,{...r,name:'Nové jídlo',servings:4,shared:false});assert.equal((await listRecipes(a)).length,1);assert.equal((await listRecipes(a))[0].portion.calories_100g,50);assert.equal((await searchRecipes(b,'Jogurtová')).length,0);
 await deleteRecipe(a,r.id);assert.equal((await listRecipes(a)).length,0);
});
test('offline workout scheduling, moving and environment edits persist; completion enters local history',async()=>{
 const {a,env}=setup(),args={workoutId:'pfd-vo2-5x4x112-90',date:'2026-10-10',confirm:true};
 const scheduled=await scheduleWorkoutInIntervals(env,a,args);assert.equal(scheduled.sync.status,'not_connected');assert.ok(scheduled.eventId.startsWith('planned:local-'));
 const moved=await movePlannedEvent(env,{eventId:scheduled.eventId,date:'2026-10-11'});assert.equal(moved.status,'ok');
 await setPlannedEnvironment(env,{eventId:scheduled.eventId,environment:'outdoor'});const links=await getScheduledWorkouts(a);assert.equal(links[0].scheduled_date,'2026-10-11');assert.equal(links[0].environment,'outdoor');
 await completeLocalWorkout(a,scheduled.eventId,{minutes:83,rpe:6,notes:'Hotovo'});assert.equal((await getScheduledWorkouts(a))[0].status,'completed');
 const row=await a.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=? AND source_family='local' AND data_type='activity'").bind(1).first();assert.equal(JSON.parse(row.payload_json).moving_time,83*60);
});
test('a library pool swim stays in the pool when moved and goes to open water only when picked',async()=>{
 const {a,env}=setup();
 const scheduled=await scheduleWorkoutInIntervals(env,a,{workoutId:'swim-endurance-3x300',date:'2026-10-10',confirm:true});
 await movePlannedEvent(env,{eventId:scheduled.eventId,date:'2026-10-11'});assert.equal((await getScheduledWorkouts(a))[0].environment,'indoor');
 const changed=await setPlannedEnvironment(env,{eventId:scheduled.eventId,environment:'outdoor'});assert.equal(changed.type,'OpenWaterSwim');assert.equal((await getScheduledWorkouts(a))[0].environment,'outdoor');
 await movePlannedEvent(env,{eventId:scheduled.eventId,date:'2026-10-12'});assert.equal((await getScheduledWorkouts(a))[0].environment,'outdoor');
});
test('an export outage preserves the app plan; retry is idempotent, import does not duplicate it, and deletion survives offline',async()=>{
 const {a,env}=setup(),original=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async()=>new Response('',{status:503});const scheduled=await scheduleWorkoutInIntervals({...env,INTERVALS_API_KEY:'test'},a,{workoutId:'pfd-vo2-5x4x112-90',date:'2026-10-12',confirm:true});assert.equal(scheduled.sync.status,'error');assert.equal((await getScheduledWorkouts(a)).length,1);
  globalThis.fetch=async(_,options)=>{calls++;assert.equal(JSON.parse(options.body)[0].external_id.startsWith('aurin:1:local-'),true);return Response.json([{id:777,category:'WORKOUT'}]);};
  // A failed export waits before the next try (export-retry.js), then goes once.
  await retryWorkoutExports({...env,INTERVALS_API_KEY:'test'});assert.equal(calls,0);
  await a.prepare("UPDATE workout_exports SET updated_at=datetime('now','-1 hour') WHERE user_id=?").bind(1).run();
  await retryWorkoutExports({...env,INTERVALS_API_KEY:'test'});await retryWorkoutExports({...env,INTERVALS_API_KEY:'test'});assert.equal(calls,1);assert.equal(await importedEventIsLocal(a,{id:777}),true);
  await deletePlannedEvent(env,{eventId:scheduled.eventId});assert.equal((await getScheduledWorkouts(a)).length,0);
  globalThis.fetch=async(_,options)=>{calls++;assert.equal(options.method,'DELETE');return new Response('',{status:200});};await retryWorkoutExports({...env,INTERVALS_API_KEY:'test'});assert.equal(calls,2);
 }finally{globalThis.fetch=original;}
});
test('bodyweight plans never contain equipment-dependent exercises and beginners get at most two work sets per exercise',()=>{
 const context={date:'2026-10-12',strength:{recentCompletedSets:[]},cycling:{recentActivities:[],plannedWorkouts:[]},trainingSetup:{equipment:'bodyweight',experience:'beginner'}};
 const plan=generateStrengthPlan(context,{durationMinutes:45});const work=plan.rows.filter(r=>r[0]==='WORK');assert.ok(work.length>0);assert.ok(work.every(r=>EXERCISES[r[1]]&&EXERCISE_STATIONS[r[1]].every(id=>id==='floor_mats')),work.map(r=>r[1]).join());
 for(const name of new Set(work.map(r=>r[1])))assert.ok(work.filter(r=>r[1]===name).length<=2);
});
test('two initial providers start independently and status stays running while Google batches run',async()=>{
 const {a}=setup(),pending=[];const ctx={waitUntil:p=>pending.push(p)};
 await startDashboardSync(a,ctx,async()=>[{source:'google',status:'queued'}],'initial_google');await startDashboardSync(a,ctx,async()=>[{source:'intervals',status:'done'}],'initial_intervals');await Promise.all(pending);
 await a.prepare("INSERT INTO sync_status(user_id,sync_name,status) VALUES(1,'google','running')").run();assert.equal((await dashboardSyncStatus(a)).status,'running');
 await a.prepare("UPDATE sync_status SET status='completed' WHERE user_id=1 AND sync_name='google'").run();assert.equal((await dashboardSyncStatus(a)).status,'done');
});
test('a logged food keeps the amount logged last, in its own unit, also after an edit',async()=>{
 const {a}=setup();await savePersonalFood(a,food,{used:true,last:150});assert.equal((await listPersonalFoods(a))[0].last_amount,150);
 const bar={...food,name:'Test tyčinka',nutrition_basis:'portion',serving_size:'40 g',calories_100g:200};await savePersonalFood(a,bar,{used:true,last:2});
 const saved=(await listPersonalFoods(a)).find(f=>f.name==='Test tyčinka');assert.equal(saved.nutrition_basis,'g');assert.equal(saved.last_amount,80);
 await savePersonalFood(a,{...saved,name:'Tyčinka'});assert.equal((await listPersonalFoods(a)).find(f=>f.id===saved.id).last_amount,80);
 await savePersonalFood(a,{...food,calories_100g:61});assert.equal((await listPersonalFoods(a)).find(f=>f.name===food.name).last_amount,150,'saved again without its id (the scanner) keeps it');
 await savePersonalFood(a,food,{used:true,last:-5});assert.equal((await listPersonalFoods(a)).find(f=>f.name===food.name).last_amount,150,'an invalid amount is ignored');
 await savePersonalFood(a,{...food,name:'Jiná'},{used:true,last:-5});assert.equal((await listPersonalFoods(a)).find(f=>f.name==='Jiná').last_amount,undefined);
});

test('only the first finished setup says it is the first (usage-stats.js counts it once)',async()=>{
 const {env}=setup();
 assert.equal((await completeOnboarding(env,input())).first,true);
 assert.equal((await completeOnboarding(env,input())).first,false);
});
