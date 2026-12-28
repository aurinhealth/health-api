// Gym routes of the dashboard API: equipment, exercises, history and loads, the
// day's plan, its confirmation and exercise technique.
import { gymEventOn } from './local-workouts.js';
import { trainingSetup, updateTrainingSetup } from "./onboarding.js";
import { fitsEquipment, EXERCISES, recommendedGoal, gymDayFacts, painfulExercises, gymDayWarning } from "./strength-generator.js";
import { trainingStatus } from "./training-status.js";
import { buildStrengthContext } from "./strength-context.js";
import { ROUTINES_ROW, cardioFavourites, cardioFor, cardioLength, cardioMode, cardioOptions, cardioType, myRoutinesView, readRoutines, routineMoves, routinesFor, routineSize, typicalExtraMinutes, withRoutines } from "./stretching.js";
import app from "./strength-gateway.js";
import { bumpCacheVersion } from "./api-cache.js";
import { exercisePreferences, recentWorkoutRatings, exerciseLiked } from "./exercise-feedback.js";
import { pinnedExercises, savePinnedExercises } from "./pinned-exercises.js";
import { exerciseNotes, saveExerciseNote } from "./exercise-notes.js";
import { gymExerciseCatalog, gymAlternatives, gymLoadEstimate, catalogueStartLoad } from "./gym-catalog.js";
import { EXERCISE_STATIONS, stationSections, stationExercises } from "./gym-equipment.js";
import { equipmentCatalog, detectGymEquipment } from "./gym-equipment-ai.js";
import { reviewFormSet } from "./form-review.js";
import { internalTester } from "./staging.js";
import { getStrengthHistory, withHistoryOf, strengthSessions, importStrengthHistory, removeManualSets } from "./strength-history.js";
import { routineSports } from "./sport-routines.js";
import { painAreas } from "./pain-words.js";
import { assertTrainingAllowed, getAthleteState, usedMemories, brokenStations } from "./athlete-state.js";
import { isStrengthEvent, deletePlannedEvent, movePlannedEvent } from "./planned-events.js";
import { exerciseMuscles } from "./fitness-insights.js";
import { EXERCISE_INTELLIGENCE, historyFamily } from "./strength-intelligence.js";
import { exerciseAliases, normalizeExerciseName, parseRenamed, placeholders, renamedPlan, storedNames } from "./strength-normalization.js";
import { cleanGymRows, catalogNames, adjustGymPlan } from "./gym-adjust.js";
import { readGymPlan, moveGymPlan, swapGymPlans, cancelGymPlan, restoreGymPlan, discardGymPlan, replaceStrengthPlanInDb, withFreeTook } from "./gym-plan-store.js";
import { writeStrengthPlanToIntervals } from "./intervals-strength.js";
import { saveOwnExerciseVideo, techniqueFor, ownExerciseVideo, storedTechnique, exerciseInUse, generateTechnique } from "./exercise-technique.js";
import { L } from "./lang.js";
import { effortScale } from "./gym-intensity.js";
import { sideBalance, lastSideChoice } from "./gym-sides.js";
import { localToday } from "./user-time.js";
import { morningGym, decideMorningGym } from "./gym-morning.js";
import { shiftDate } from "./dashboard-shared.js";
import { ensureCoachInboxTable } from "./coach-inbox.js";
import { syncGymActivity, removeGymActivity } from "./gym-session-activity.js";
import { planStarted } from "./coach-gym-adjustment.js";
import { gymPlanMinutes, gymRunning } from "./plan-context.js";
import { matchActivities } from "./index.js";
import { decideMissed, missedDecisions, swapKey } from "./missed-workout.js";

// The main sport: the profile's, else the one the training history shows.
async function mainSportOf(env,training){
  const { loadEffectiveProfile }=await import('./profile-suggestions.js');
  const profile=await loadEffectiveProfile(env.DB,env.USER_ID).catch(()=>null);
  return profile?.mainSport&&profile.mainSport!=='auto'?profile.mainSport:training?.history?.mainSport||'';
}
// "female", "male" or "" from the profile, for the catalogue's starting loads.
async function athleteSexOf(env){
  const { loadEffectiveProfile }=await import('./profile-suggestions.js');
  const sex=(await loadEffectiveProfile(env.DB,env.USER_ID).catch(()=>null))?.sex;
  return sex==='female'||sex==='male'?sex:'';
}
// The minutes an own routine takes, for the length picker's "+N min".
const ownMinutes=(training,kind)=>training[kind+'Routine']&&training[kind+'Routine']!=='auto'?myRoutinesView(training)[kind].find(r=>r.id===training[kind+'Routine'])?.minutes||null:null;
const lengthOf=v=>Number.isFinite(Number(v))&&v!=='auto'?Number(v):'auto';

// Equipment, exercises, alternatives, history, estimates, muscles and the adjusted plan.
export async function handleGymToolsApi(request,env,ctx,url,session,internalAuth){
  // The athlete's gym: the stations it has (equipment "custom"), and AI that
  // picks them from a photo of the gym or its web page (nothing is saved there).
  if(url.pathname==='/app/api/gym/equipment'){
    if(request.method==='GET'){const training=await trainingSetup(env.DB);return Response.json({status:'ok',stations:equipmentCatalog(),sections:stationSections(),equipment:training.equipment,selected:training.stations||[],gymName:training.gymName||'',gymUrl:training.gymUrl||'',dumbbellWeights:training.dumbbellWeights||[],places:training.places||[],activePlace:training.activePlace||'bodyweight'},{headers:{'Cache-Control':'no-store'}});}
    if(request.method==='POST'){
      if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      // Places (several gyms, home) with the active one; or the flat fields of older clients.
      try{const body=await request.json().catch(()=>({}));const input=Array.isArray(body.places)?{places:body.places,activePlace:body.activePlace}:{equipment:body.equipment,stations:body.stations,gymName:body.gymName,gymUrl:body.gymUrl,...(Array.isArray(body.dumbbellWeights)?{dumbbellWeights:body.dumbbellWeights}:{})};const training=await updateTrainingSetup(env.DB,input);await bumpCacheVersion(env.DB);return Response.json({status:'ok',equipment:training.equipment,selected:training.stations||[],gymName:training.gymName||'',gymUrl:training.gymUrl||'',dumbbellWeights:training.dumbbellWeights||[],places:training.places||[],activePlace:training.activePlace||'bodyweight'});}
      catch(error){return Response.json({message:error.message},{status:400});}
    }
  }
  // The moves an own warm-up or stretching is put together from.
  if(url.pathname==='/app/api/gym/routine-moves'&&request.method==='GET')return Response.json({status:'ok',...routineMoves()},{headers:{'Cache-Control':'no-store'}});
  // One day's warm-up or stretching chosen in the workout: automatic with a length
  // (auto, or 5–30 min) or an own one, for the exercises of the day's plan.
  if(url.pathname==='/app/api/gym/routine'&&request.method==='GET'){
    const date=String(url.searchParams.get('date')||''),kind=url.searchParams.get('kind');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!['warmup','stretching'].includes(kind))return Response.json({message:L('Neplatný požadavek.', 'Invalid request.')},{status:400});
    const [plan,setup,state]=await Promise.all([readGymPlan(env.DB,date),trainingSetup(env.DB).then(t=>withFreeTook(env.DB,t,date)).catch(()=>({})),getAthleteState(env.DB)]);
    if(!plan.stored)return Response.json({message:L('Na tento den není gym plán.', 'There is no gym plan for this day.')},{status:404});
    const values=withRoutines(plan.values,setup,name=>EXERCISES[name]?.muscle),minutes=Number(values[4]?.[1])>0?Number(values[4][1]):60;
    const choice={length:url.searchParams.get('length')||'auto',routine:url.searchParams.get('routine')||'auto'};
    const all=routinesFor(values.slice(7).filter(r=>r?.[1]),name=>EXERCISES[name]?.muscle,setup,minutes,{date,sport:await mainSportOf(env,setup),pain:painAreas(usedMemories(state)).map(a=>a.id),override:{[kind]:choice}});
    return all[kind]?Response.json({status:'ok',kind,routine:all[kind]},{headers:{'Cache-Control':'no-store'}}):Response.json({message:L('Plán nemá žádný cvik.', 'The plan has no exercise.')},{status:404});
  }
  // Trénink na míru (Nastavení → Posilovna): the goal, the experience (auto
  // from the training history unless chosen), the warm-up and the stretching.
  if(url.pathname==='/app/api/gym/preferences'){
    // The goal "auto" follows the main sport (profile, else the training history).
    const sport=training=>mainSportOf(env,training);
    const reply=async training=>Response.json({status:'ok',goal:training.goal||'auto',recommendedGoal:recommendedGoal(await sport(training),training.experience),experience:training.experienceMode==='manual'?training.experience:'auto',autoExperience:training.experienceBySport?.strength?.autoLevel||'beginner',experienceBySport:training.experienceBySport,warmup:training.warmup!==false,warmupCardio:['start','both'].includes(cardioMode(training)),cardio:cardioMode(training),cardioType:cardioType(training),cardioOptions:cardioOptions(training.stations),cardioLength:cardioLength(training.cardioLength),cardioFavourites:cardioFavourites(training.cardioFavourites),stretching:training.stretching!==false,warmupLength:lengthOf(training.warmupLength),stretchingLength:lengthOf(training.stretchingLength),warmupRoutine:training.warmupRoutine||'auto',stretchingRoutine:training.stretchingRoutine||'auto',myRoutines:myRoutinesView(training),routineSports:routineSports(training.routineSports),extraMinutes:typicalExtraMinutes({warmup:training.warmup!==false,cardio:cardioMode(training),cardioLength:cardioLength(training.cardioLength),stretching:training.stretching!==false,warmupMinutes:ownMinutes(training,'warmup')||(lengthOf(training.warmupLength)!=='auto'?training.warmupLength:null)||training.freeTook?.warmup||null,stretchingMinutes:ownMinutes(training,'stretching')||(lengthOf(training.stretchingLength)!=='auto'?training.stretchingLength:null)||training.freeTook?.stretching||null})},{headers:{'Cache-Control':'no-store'}});
    if(request.method==='GET')return reply(await withFreeTook(env.DB,await trainingSetup(env.DB),localToday()));
    if(request.method==='POST'){
      if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      const body=await request.json().catch(()=>({})),input={};
      if(body.goal!=null)input.goal=String(body.goal);
      if(body.experience!=null)input.experience=String(body.experience);
      if(body.experienceBySport&&typeof body.experienceBySport==='object')input.experienceBySport=Object.fromEntries(['ride','run','swim','strength'].filter(k=>body.experienceBySport[k]!=null).map(k=>[k,String(body.experienceBySport[k])]));
      if(typeof body.stretching==='boolean')input.stretching=body.stretching;
      if(typeof body.warmup==='boolean')input.warmup=body.warmup;
      if(typeof body.warmupCardio==='boolean'){input.warmupCardio=body.warmupCardio;if(body.cardio==null)input.cardio=body.warmupCardio?'start':'none';}
      if(['none','start','end','both'].includes(body.cardio))input.cardio=body.cardio;
      if(typeof body.cardioType==='string'&&body.cardioType.trim())input.cardioType=body.cardioType.trim().slice(0,40);
      // The cardio's length (0 = no limit) and the favourite times (normalised in onboarding.js).
      if(body.cardioLength!=null)input.cardioLength=cardioLength(body.cardioLength);
      if(Array.isArray(body.cardioFavourites))input.cardioFavourites=cardioFavourites(body.cardioFavourites);
      // The own warm-ups and stretchings (each kind replaced whole), the one used by default and the automatic length.
      if(body.myRoutines&&typeof body.myRoutines==='object'){const old=(await trainingSetup(env.DB)).myRoutines||{};input.myRoutines={warmup:Array.isArray(body.myRoutines.warmup)?body.myRoutines.warmup:old.warmup,stretching:Array.isArray(body.myRoutines.stretching)?body.myRoutines.stretching:old.stretching};}
      for(const kind of ['warmup','stretching']){
        if(body[kind+'Routine']!=null)input[kind+'Routine']=String(body[kind+'Routine']);
        if(body[kind+'Length']!=null)input[kind+'Length']=body[kind+'Length'];
      }
      // Which of Ride, Run and Swim have the short warm-up and stretching (sport-routines.js).
      if(body.routineSports&&typeof body.routineSports==='object')input.routineSports=body.routineSports;
      const training=await updateTrainingSetup(env.DB,input);await bumpCacheVersion(env.DB);
      return reply(training);
    }
  }
  if(url.pathname==='/app/api/gym/equipment/detect'&&request.method==='POST'){
    if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    if(!env.OPENAI_API_KEY)return Response.json({message:L('AI teď není dostupná. Zkus to později.', 'AI isn\'t available right now. Try again later.')},{status:503});
    try{const body=await request.json().catch(()=>({}));const r=await detectGymEquipment(env,{images:body.images||(body.image?[body.image]:[]),url:body.url});return Response.json({status:r.found?'ok':'not_found',...r,message:r.found?null:L('Vybavení se nepodařilo poznat. Zkus jinou fotku nebo vyber stroje ručně.', 'The equipment couldn\'t be recognised. Try another photo or pick the machines by hand.')},{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({status:'error',message:error.limit?error.message:String(error.message).slice(0,200)},{status:error.limit?(error.status||429):400});}
  }
  if(url.pathname==='/app/api/gym/form/review'&&request.method==='POST'){
    if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    if(!internalTester(env,session.user))return Response.json({message:L('Tahle funkce je zatím jen pro interní testery.', 'This feature is currently for internal testers only.')},{status:403});
    if(!env.OPENAI_API_KEY)return Response.json({message:L('AI teď není dostupná. Zkus to později.', 'AI isn\'t available right now. Try again later.')},{status:503});
    try{const body=await request.json().catch(()=>({}));const r=await reviewFormSet(env,body);return Response.json({status:'ok',...r},{headers:{'Cache-Control':'no-store'}});}
    catch(error){return Response.json({status:'error',message:error.limit?error.message:String(error.message).slice(0,200)},{status:error.limit?(error.status||429):400});}
  }
  if(url.pathname==='/app/api/gym/exercises'&&request.method==='GET'){
    // fits: possible with the athlete's equipment (the active place), so the app can offer those first.
    // fatigue: how tiring it is, so the app puts an added exercise among the others (big lifts first).
    // liked: the athlete's thumbs up (true) or down (false), so the picker offers the disliked ones last.
    // pain: loads a body part that hurts, as the coach remembers (strength-generator.js
    // painfulExercises): left out of the watch's search, marked in the full list
    // (load ramp-back review 2026-11-25, C3).
    const [setup,taste,state]=await Promise.all([trainingSetup(env.DB).catch(()=>null),exercisePreferences(env.DB),getAthleteState(env.DB).catch(()=>({}))]);
    const liked=new Set(taste.liked),disliked=new Set(taste.disliked),pain=painfulExercises(usedMemories(state)).avoid;
    // ?q= (the Apple Watch's search): the 20 names that match, fitting ones first, without the muscles.
    const q=String(url.searchParams.get('q')||'').trim().slice(0,60);
    if(q){
      const fold=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),key=fold(q);
      const found=gymExerciseCatalog().filter(e=>[e.name,...exerciseAliases(e.name)].some(n=>fold(n).includes(key))&&!pain.has(e.name)).map(e=>({name:e.name,sets:e.sets??null,reps:e.reps??null,fits:fitsEquipment(e.name,setup)}))
        .sort((a,b)=>(a.fits===false)-(b.fits===false)||a.name.localeCompare(b.name)).slice(0,20);
      return Response.json({status:'ok',exercises:found},{headers:{'Cache-Control':'no-store'}});
    }
    return Response.json({status:'ok',exercises:gymExerciseCatalog().map(e=>({...e,stations:EXERCISE_STATIONS[e.name]||[],muscles:exerciseMuscles(e.name),fits:fitsEquipment(e.name,setup),fatigue:EXERCISE_INTELLIGENCE[e.name]?.fatigue??null,pain:pain.has(e.name),liked:liked.has(e.name)?true:disliked.has(e.name)?false:null}))},{headers:{'Cache-Control':'no-store'}});
  }
  // Replacements for one exercise of a day's plan (workout mode, gym table).
  if(url.pathname==='/app/api/gym/alternatives'&&request.method==='GET'){
    const date=/^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get('date')||''))?url.searchParams.get('date'):localToday(),exercise=String(url.searchParams.get('exercise')||'').slice(0,120);
    const [plan,recent,setup,taste,sex,state]=await Promise.all([readGymPlan(env.DB,date).catch(()=>null),getStrengthHistory(env.DB,500).catch(()=>[]),trainingSetup(env.DB).catch(()=>null),exercisePreferences(env.DB),athleteSexOf(env),getAthleteState(env.DB).catch(()=>({}))]);
    // An alternative never done before starts at the generator's catalogue load.
    const experience=setup?.experience||'',goal=setup?.goal&&setup.goal!=='auto'?setup.goal:recommendedGoal(await mainSportOf(env,setup||{}),experience);
    // The day's own load: the swapped-out exercise's planned weight against
    // its estimate for the same reps without the day (a yellow day or a deload
    // plans it lighter). Per exercise, also for the watch's list.
    const dayFactorOf=name=>{
      const own=(plan?.values||[]).slice(7).find(r=>normalizeExerciseName(r?.[1])===normalizeExerciseName(name)&&String(r?.[0]).toUpperCase()==='WORK'),planned=Number(String(own?.[3]||'').replace(',','.'));
      if(!(planned>0)||EXERCISE_INTELLIGENCE[normalizeExerciseName(name)]?.loadUnit==='assistance_kg')return 1;
      const usual=gymLoadEstimate(name,recent,date,1,String(own?.[4]||'')||null)?.kg;
      return usual>0&&planned/usual<.97?Math.max(.6,planned/usual):1;
    };
    const start={sex,experience,goal,dayFactor:dayFactorOf(exercise)};
    // The plan being built is sent along (not saved yet); else the saved day's.
    let sent=[];try{sent=JSON.parse(url.searchParams.get('inPlan')||'[]');}catch{/* none */}
    const inPlan=[...new Set([...(plan?.values||[]).slice(7).map(r=>r?.[1]),...(Array.isArray(sent)?sent:[])].filter(Boolean).map(String))];
    // Only what the athlete's gym has (the active place's stations), and, as in
    // the coach chat (todayGymContext), nothing loading a part the coach
    // remembers as painful or a station the athlete said is broken.
    const avoid=new Set([...painfulExercises(usedMemories(state)).avoid,...stationExercises(brokenStations(state,date))]);
    const fits=n=>fitsEquipment(n,setup)&&!avoid.has(n);
    // The candidates' own sets older than the recent window too (withHistoryOf).
    let many=null;try{many=JSON.parse(url.searchParams.get('exercises')||'null');}catch{/* none */}
    const asked=(Array.isArray(many)?many.filter(n=>typeof n==='string'&&n).map(n=>n.slice(0,120)).slice(0,20):[exercise]);
    const candidates=asked.flatMap(name=>gymAlternatives(name,recent,inPlan,taste,fits).slice(0,Array.isArray(many)?3:8).map(a=>a.name));
    const history=await withHistoryOf(env.DB,recent,[...new Set(candidates)].flatMap(historyFamily));
    // ?exercises=[...] (the Apple Watch, when the day's plan comes): three
    // for each exercise of the plan in one request, kept on the watch so a
    // swap works without the iPhone and offline. The same reads as one swap.
    if(Array.isArray(many)){
      const names=[...new Set(many.filter(n=>typeof n==='string'&&n).map(n=>n.slice(0,120)))].slice(0,20);
      const byExercise=Object.fromEntries(names.map(name=>[name,gymAlternatives(name,history,inPlan,taste,fits,{...start,dayFactor:dayFactorOf(name)},date).slice(0,3)
        .map(a=>({name:a.name,sets:a.sets??null,reps:a.reps??null,kg:a.kg??null}))]));
      return Response.json({status:'ok',byExercise},{headers:{'Cache-Control':'no-store'}});
    }
    return Response.json({status:'ok',exercise,alternatives:gymAlternatives(exercise,history,inPlan,taste,fits,start,date)},{headers:{'Cache-Control':'no-store'}});
  }
  // The load of one exercise picked from the whole catalog in place of another
  // ("Vybrat jiný cvik"): as an alternative's, from the history or the catalogue.
  if(url.pathname==='/app/api/gym/estimate'&&request.method==='GET'){
    const exercise=String(url.searchParams.get('exercise')||'').slice(0,120);
    const [recent,setup,sex]=await Promise.all([getStrengthHistory(env.DB,500).catch(()=>[]),trainingSetup(env.DB).catch(()=>null),athleteSexOf(env)]);
    const history=await withHistoryOf(env.DB,recent,historyFamily(normalizeExerciseName(exercise)));
    const estimate=gymLoadEstimate(exercise,history,localToday())||catalogueStartLoad(exercise,{sex,experience:setup?.experience||''},history);
    return Response.json({status:'ok',exercise,kg:estimate?.kg??null},{headers:{'Cache-Control':'no-store'}});
  }
  // Today's loads of exercises the athlete starts themselves (the watch's
  // Repeat last, an exercise added in the live gym), worked out here and not
  // in the app, so they know the day (load ramp-back review 2026-11-25, C2):
  // the 14 and 21 days without the exercise, a red or ill day or a paused
  // status that keeps the loads, and an exercise a remembered pain leaves
  // out (pain:true). A warning only: saving the sets is never blocked.
  if(url.pathname==='/app/api/gym/next'&&request.method==='GET'){
    const asked=String(url.searchParams.get('date')||''),date=/^\d{4}-\d{2}-\d{2}$/.test(asked)?asked:localToday();
    const names=[...new Set(url.searchParams.getAll('exercise').map(e=>String(e).slice(0,120)).filter(Boolean))].slice(0,15);
    const [recent,setup,sex,state,context]=await Promise.all([getStrengthHistory(env.DB,500).catch(()=>[]),trainingSetup(env.DB).catch(()=>null),athleteSexOf(env),getAthleteState(env.DB).catch(()=>null),buildStrengthContext(env,date).catch(()=>null)]);
    const policy=trainingStatus(state),warning=policy.paused?policy.headline+'. '+policy.guidance[0]:gymDayWarning(context);
    const pain=painfulExercises(usedMemories(state)).avoid;
    const history=await withHistoryOf(env.DB,recent,[...new Set(names.flatMap(e=>historyFamily(normalizeExerciseName(e))))]);
    const exercises=names.map(name=>{
      const estimate=gymLoadEstimate(name,history,date,warning?0.85:1)||catalogueStartLoad(name,{sex,experience:setup?.experience||''},history);
      return {name,kg:estimate?.kg??null,pain:pain.has(normalizeExerciseName(name))};
    });
    return Response.json({status:'ok',date,warning:warning||null,exercises},{headers:{'Cache-Control':'no-store'}});
  }
  // The live mode's effort sheet: each letter with its reps left (gym-intensity.js effortScale).
  if(url.pathname==='/app/api/gym/effort-scale'&&request.method==='GET'){
    return Response.json({status:'ok',letters:effortScale()},{headers:{'Cache-Control':'no-store'}});
  }
  // The work sets of the last months by exercise and day (the app's exercise
  // history, "minule 82,5 kg × 6" and the suggested load of the next sets).
  if(url.pathname==='/app/api/gym/history'&&request.method==='GET'){
    const exercises=await strengthSessions(env.DB,{days:url.searchParams.get('days')||180,today:localToday()}).catch(error=>{console.error('Gym history read failed',error);return [];});
    return Response.json({status:'ok',exercises},{headers:{'Cache-Control':'no-store'}});
  }
  // The cable ratio of one exercise's sets on one day (1 full stack, 2 half,
  // null not known): the app's "Which cable was that on?" and "Tap if last
  // time was wrong". Only the label changes, the logged kg stay.
  if(url.pathname==='/app/api/gym/cable-ratio'&&request.method==='POST'){
    if(!session.signedIn||request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    const body=await request.json().catch(()=>({}));
    const date=String(body.date||''),exercise=normalizeExerciseName(String(body.exercise||'').trim()),ratio=[1,2].includes(Number(body.ratio))?Number(body.ratio):null;
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!exercise)return Response.json({message:L('Neplatný požadavek.', 'Invalid request.')},{status:400});
    const names=storedNames(exercise),saved=await env.DB.prepare(`UPDATE strength_sets SET cable_ratio=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND exercise IN (${placeholders(names)})`).bind(ratio,env.USER_ID,date,...names).run();
    // The day's stored sheet too (column 15, Kladka), so saving that day again keeps the new label.
    const plan=await readGymPlan(env.DB,date).catch(()=>null);
    if(plan?.stored){const values=plan.values.map((r,i)=>i>=7&&Array.isArray(r)&&normalizeExerciseName(String(r[1]||''))===exercise?Object.assign([...r],{15:ratio?String(ratio):''}):r);
      if(JSON.stringify(values)!==JSON.stringify(plan.values))await env.DB.prepare("UPDATE gym_plans SET values_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=?").bind(JSON.stringify(values),env.USER_ID,date).run();}
    return Response.json({status:'ok',updated:saved.meta?.changes||0},{headers:{'Cache-Control':'no-store'}});
  }
  // Rekordy: the exercises pinned to the top (at most five).
  if(url.pathname==='/app/api/gym/pinned'&&request.method==='GET'){
    return Response.json({status:'ok',pinned:await pinnedExercises(env.DB)},{headers:{'Cache-Control':'no-store'}});
  }
  if(url.pathname==='/app/api/gym/pinned'&&request.method==='PUT'){
    let body;try{body=await request.json();}catch{return Response.json({status:'error',error:L('Neplatný požadavek.','Invalid request.')},{status:400});}
    try{return Response.json(await savePinnedExercises(env.DB,body));}
    catch(error){return Response.json({status:'error',error:error.message},{status:400});}
  }
  // Moje poznámka: the athlete's notes on exercises, one each.
  if(url.pathname==='/app/api/gym/notes'&&request.method==='GET'){
    return Response.json({status:'ok',notes:await exerciseNotes(env.DB)},{headers:{'Cache-Control':'no-store'}});
  }
  if(url.pathname==='/app/api/gym/notes'&&request.method==='PUT'){
    let body;try{body=await request.json();}catch{return Response.json({status:'error',error:L('Neplatný požadavek.','Invalid request.')},{status:400});}
    try{return Response.json(await saveExerciseNote(env.DB,body));}
    catch(error){return Response.json({status:'error',error:error.message},{status:400});}
  }
  // Levá a pravá strana: one-sided exercises, the last session's sides.
  if(url.pathname==='/app/api/gym/sides'&&request.method==='GET'){
    const history=await getStrengthHistory(env.DB,500).catch(()=>[]);
    // choices: how each exercise was done last time ('sides' | 'both').
    return Response.json({status:'ok',sides:sideBalance(history),choices:lastSideChoice(history)},{headers:{'Cache-Control':'no-store'}});
  }
  // Loads for exercises added by hand, or a plan's sets left without a weight.
  // Muscles of exercises added to a proposal (its body figure).
  if(url.pathname==='/app/api/gym/muscles'&&request.method==='GET'){
    let names=[];try{names=JSON.parse(url.searchParams.get('names')||'[]');}catch{}
    const list=(Array.isArray(names)?names:[]).slice(0,30).map(n=>String(n).slice(0,120)).filter(Boolean);
    return Response.json({status:'ok',muscles:Object.fromEntries(list.map(name=>[name,exerciseMuscles(name)]))},{headers:{'Cache-Control':'no-store'}});
  }
  // A plan changed by the athlete's words in its preview; nothing is saved here.
  if(url.pathname==='/app/api/gym/adjust'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    if(!env.OPENAI_API_KEY)return Response.json({message:L('AI teď není dostupná. Zkus to později.', 'AI isn\'t available right now. Try again later.')},{status:503});
    try{
      const body=await request.json().catch(()=>({})),text=String(body.request||'').trim().slice(0,300);
      if(!text)throw new Error(L('Napiš, co v tréninku změnit.', 'Write what to change in the workout.'));
      const rows=cleanGymRows(body.rows,new Set([...catalogNames(),...(Array.isArray(body.rows)?body.rows:[]).map(r=>String(r?.[1]??'').trim()).filter(Boolean)]));
      // What the athlete's equipment allows, the session's time, what they said about recent sessions
      // and the lasting wishes the chat remembered ("no squats").
      const [history,taste,setup,ratings,state]=await Promise.all([getStrengthHistory(env.DB,300).catch(()=>[]),exercisePreferences(env.DB),trainingSetup(env.DB).catch(()=>null),recentWorkoutRatings(env.DB,{sport:'strength',since:shiftDate(localToday(),-28)}),getAthleteState(env.DB).catch(()=>({}))]);
      const minutes=Number(body.minutes)>0&&Number(body.minutes)<=240?Number(body.minutes):null;
      // Today's readiness, status and leg load, as the generator has them (Revize 2026-10-16, nález 27).
      const day=await buildStrengthContext(env,localToday()).then(gymDayFacts).catch(()=>null);
      const result=await adjustGymPlan(env,{rows,request:text,history,taste:{...taste,memories:usedMemories(state)},ratings,equipment:setup?name=>fitsEquipment(name,setup):null,dumbbells:setup?.dumbbellWeights||null,minutes,day,today:/^\d{4}-\d{2}-\d{2}$/.test(String(body.date||''))?body.date:localToday()});
      const muscles=Object.fromEntries([...new Set(result.rows.map(r=>r[1]))].map(name=>[name,exerciseMuscles(name)]));
      return Response.json({status:'ok',...result,muscles},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.limit?error.message:error.ai?L('AI úprava se nepovedla: ', 'The AI edit failed: ')+error.message:error.message},{status:error.limit?(error.status||429):error.ai?502:400})}
  }
}

// A gym proposal of coach_inbox as it gets saved, with the exercises as changed in its preview; saves nothing.
export async function confirmableGym(env,body,state){
  const row=await env.DB.prepare('SELECT * FROM coach_inbox WHERE user_id=? AND id=?').bind(env.USER_ID,Number(body.draftId)).first();
  if(!row)throw new Error(L('Návrh už neexistuje.', 'The proposal no longer exists.'));
  if(row.status==='confirmed')return {row,confirmed:true};
  const draft=parseRenamed(row.draft_json),plan=draft.plan;
  if(draft.kind!=='gym_preview'||!plan||plan.date<localToday())throw new Error(L('Neplatný nebo starý návrh.', 'Invalid or outdated proposal.'));
  // asBuilt: the exercises are the ones the rules chose (the coach's morning edit, gym-morning.js).
  const exercisesOf=rows=>(rows||[]).map(r=>String(r?.[0]||'').toUpperCase()+':'+(r?.[1]||'')).join('|'),built=exercisesOf(plan.rows);
  // The proposal as changed in its preview (exercises from the catalog or the proposal itself).
  if(Array.isArray(body.rows))plan.rows=cleanGymRows(body.rows,new Set([...catalogNames(),...(plan.rows||[]).map(r=>r?.[1]).filter(Boolean)]));
  // Stretching follows the exercises as changed in the preview.
  const muscleOf=name=>EXERCISES[name]?.muscle;
  // With the size and the cardio choice the proposal had, not the defaults.
  if(Array.isArray(body.rows)){
    const size=routineSize(Number(draft.minutes)||60),setup=await trainingSetup(env.DB).catch(()=>null);
    const all=routinesFor(plan.rows,muscleOf,setup||{},Number(draft.minutes)||60,{date:plan.date,sport:await mainSportOf(env,setup),pain:painAreas(usedMemories(state)).map(a=>a.id)});
    if(plan.warmup)plan.warmup=all.warmup;
    if(plan.stretching)plan.stretching=all.stretching||plan.stretching;
    if(plan.spare)plan.spare={warmup:plan.spare.warmup?all.warmup:null,stretching:plan.spare.stretching?all.stretching:null};
    if(setup)plan.cardio=cardioFor(setup,size.cardio);
  }
  return {row,draft,plan,confirmed:false,asBuilt:exercisesOf(plan.rows)===built};
}

// The day's gym plan, its confirmation and an exercise's technique.
// The strength events (Intervals.icu and the app's copy) of two gym days that traded their
// plans go to the other day. True when one stayed behind in Intervals.icu.
async function tradeStrengthEvents(env,date,to){
  // Both days' events are read before either moves, so each goes to the other day once.
  const strengthOn=async d=>((await env.DB.prepare("SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(env.USER_ID,d,shiftDate(d,1)).all().catch(()=>({}))).results||[]).filter(r=>{try{return isStrengthEvent(JSON.parse(r.payload_json))}catch{return false}});
  const [fromEvents,toEvents]=await Promise.all([strengthOn(date),strengthOn(to)]);
  let stayed=false;
  for(const [rows,day] of [[fromEvents,to],[toEvents,date]])for(const row of rows)await movePlannedEvent(env,{eventId:row.external_id,date:day},undefined,{gymPlan:false}).catch(error=>{stayed=true;console.error('Strength event not swapped',error.message);});
  return stayed;
}

export async function handleGymPlanApi(request,env,ctx,url,session,internalAuth){
  if (url.pathname === "/app/api/gym") {
    if (request.method === "GET") {
      // The day's plan and the history both live in D1.
      const date=/^\d{4}-\d{2}-\d{2}$/.test(String(url.searchParams.get('date')||''))?url.searchParams.get('date'):localToday();
      let data={status:"ok",values:[],videoLinks:[]};
      try { const plan=await readGymPlan(env.DB,date); data={status:"ok",date,values:plan.stored?plan.values:[],videoLinks:[],stored:plan.stored,cancelled:plan.cancelled,recoverable:plan.recoverable}; }
      catch(error) { console.error("Gym plan read failed",error); data={status:"partial",values:[],videoLinks:[],message:L("Plán se nepodařilo načíst.", "The plan couldn't be loaded.")}; }
      // ?lite=1 (the iPhone and Apple Watch apps): the sheet alone, without the 500 rows of history and the muscles.
      const lite=url.searchParams.get('lite')==='1';
      let history=[];
      if(!lite)try { history=await getStrengthHistory(env.DB,500,{drops:true}); } catch(error) { console.error("Gym history read failed",error); }
      // Muscles each exercise of the day loads (plan and saved sets), for the body figure.
      const names=new Set([...(data.values||[]).slice(7).map(r=>r?.[1]),...history.filter(r=>String(r.workout_date||'').slice(0,10)===date).map(r=>r.exercise)].filter(Boolean));
      const muscles=lite?{}:Object.fromEntries([...names].map(name=>[name,exerciseMuscles(name)]));
      // The athlete's equipment, so the coach swaps exercises only for ones it allows.
      const setup=await trainingSetup(env.DB).catch(()=>null),equipment=setup?{equipment:setup.equipment||null,stations:setup.stations||[]}:null;
      // An older plan without its warm-up, cardio and stretching gets them from Posilovna.
      if(data.stored){
        const missing=!data.values?.[ROUTINES_ROW]?.length;
        const pain=missing?painAreas(usedMemories(await getAthleteState(env.DB))).map(a=>a.id):[];
        data.values=withRoutines(data.values,setup,name=>EXERCISES[name]?.muscle,{date,pain});
      }
      return Response.json({...data,history,muscles,equipment,storage:"d1"},{headers:{"Cache-Control":"no-store"}});
    }
    if (request.method === "POST") {
      try {
      const body = await request.json().catch(() => ({}));
      const date = body?.date || localToday();
      if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date)))return Response.json({message:L('Neplatné datum.', 'Invalid date.')},{status:400});
      // A saved plan without its Intervals.icu event, dragged to another day in the week.
      if(body.action==='move'){
        const to=String(body.to||'');
        // The undo of a missed session's move (back:true) puts it back on its day of the last week.
        if(!/^\d{4}-\d{2}-\d{2}$/.test(to)||to<(body.back===true?shiftDate(localToday(),-7):localToday()))return Response.json({message:L('Gym jde přesunout jen na dnešek nebo pozdější den.', 'The gym session can only be moved to today or a later day.')},{status:400});
        const overwrite=body.overwrite===true;
        // The swap Today's card offered (missed-workout.js): a missed session and one whose body parts were
        // trained already trade days, so the undo gives both back. Only an offered pair, and sent twice it trades once.
        if(!overwrite){
          const back=body.back===true,past=back?to:date,day=back?date:to,known=await missedDecisions(env.DB).catch(()=>new Set());
          const traded=known.has(swapKey('traded',past,day));
          const done=(stayed=false)=>Response.json({status:'ok',date:to,swapped:true,stayed,message:stayed?L('Tréninky jsou prohozené, ale v kalendáři Intervals.icu zůstaly na původních dnech.', 'The workouts have been swapped, but they stayed on their old days in the Intervals.icu calendar.'):L('Tréninky jsou prohozené.', 'The workouts have been swapped.')},{headers:{'Cache-Control':'no-store'}});
          if(known.has(swapKey('offer',past,day))){
            if(traded!==back)return done();
            const target=await readGymPlan(env.DB,day);
            const result=target.stored&&gymRunning(target.values)?{reason:'target_logged'}:await swapGymPlans(env.DB,date,to);
            if(result.swapped){
              await decideMissed(env.DB,swapKey('traded',past,day),!back);
              // The one left on the past day is not offered again.
              await decideMissed(env.DB,'gym:'+past,!back);
              return done(await tradeStrengthEvents(env,date,to));
            }
            if(result.reason==='target_logged'||result.reason==='logged')return Response.json({message:L('Tréninky se nepodařilo prohodit: ten den už má zapsaný trénink.', 'The workouts couldn\'t be swapped: that day already has a logged workout.')},{status:409});
            // One of the plans is gone meanwhile: a plain move below.
          }
        }
        const moved=await moveGymPlan(env.DB,date,to,{overwrite});
        if(!moved.moved){
          const why={target:L('Gym se nepodařilo přesunout: ten den už má vlastní gym plán.', 'The gym session couldn\'t be moved: that day already has its own gym plan.'),target_logged:L('Gym se nepodařilo přesunout: ten den už má zapsaný trénink.', 'The gym session couldn\'t be moved: that day already has a logged workout.'),logged:L('Gym se nepodařilo přesunout: v tréninku už jsou zapsané série.', 'The gym session couldn\'t be moved: the workout already has logged sets.'),missing:L('Gym se nepodařilo přesunout: plán toho dne už neexistuje.', 'The gym session couldn\'t be moved: that day\'s plan no longer exists.')};
          return Response.json({message:why[moved.reason]||L('Gym se nepodařilo přesunout.', 'The gym session couldn\'t be moved.')},{status:409});
        }
        if(overwrite){
          const oldTargetRows=(await env.DB.prepare("SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(env.USER_ID,to,shiftDate(to,1)).all().catch(()=>({}))).results||[];
          for(const row of oldTargetRows){let event;try{event=JSON.parse(row.payload_json)}catch{continue}if(isStrengthEvent(event))await deletePlannedEvent(env,{eventId:row.external_id}).catch(()=>{});}
          await restoreGymPlan(env.DB,to);
        }
        // The day's strength event (the app's copy in Intervals.icu) goes along, or it would stay behind as missed.
        const rows=(await env.DB.prepare("SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(env.USER_ID,date,shiftDate(date,1)).all().catch(error=>{console.error('Strength events not read',error.message);return {};})).results||[];
        let stayed=false;
        for(const row of rows){let event;try{event=JSON.parse(row.payload_json)}catch{continue}if(isStrengthEvent(event))await movePlannedEvent(env,{eventId:row.external_id,date:to}).catch(error=>{stayed=true;console.error('Strength event not moved',error.message);});}
        return Response.json({status:'ok',date:to,stayed,message:stayed?L('Gym je přesunutý, ale v kalendáři Intervals.icu zůstal na původním dni.', 'The gym session has been moved, but it stayed on the old day in the Intervals.icu calendar.'):L('Gym je přesunutý.', 'The gym session has been moved.')},{headers:{'Cache-Control':'no-store'}});
      }
      // A gym session moved onto a day with another one: the two trade days,
      // plans and strength events (Intervals.icu and the app's copy) alike.
      if(body.action==='swap'){
        const to=String(body.to||'');
        if(!/^\d{4}-\d{2}-\d{2}$/.test(to)||to<localToday()||date<localToday())return Response.json({message:L('Tréninky jde prohodit jen na dnešek nebo pozdější dny.', 'Workouts can only be swapped on today or later days.')},{status:400});
        const swapped=await swapGymPlans(env.DB,date,to);
        if(!swapped.swapped&&!swapped.moved&&swapped.reason!=='none'){
          const why={target_logged:L('Tréninky se nepodařilo prohodit: ten den už má zapsaný trénink.', 'The workouts couldn\'t be swapped: that day already has a logged workout.'),logged:L('Tréninky se nepodařilo prohodit: v tréninku už jsou zapsané série.', 'The workouts couldn\'t be swapped: the workout already has logged sets.'),missing:L('Tréninky se nepodařilo prohodit: plán toho dne už neexistuje.', 'The workouts couldn\'t be swapped: that day\'s plan no longer exists.')};
          return Response.json({message:why[swapped.reason]||L('Tréninky se nepodařilo prohodit.', 'The workouts couldn\'t be swapped.')},{status:409});
        }
        const stayed=await tradeStrengthEvents(env,date,to);
        return Response.json({status:'ok',date:to,swapped:true,stayed,message:stayed?L('Tréninky jsou prohozené, ale v kalendáři Intervals.icu zůstaly na původních dnech.', 'The workouts have been swapped, but they stayed on their old days in the Intervals.icu calendar.'):L('Tréninky jsou prohozené.', 'The workouts have been swapped.')},{headers:{'Cache-Control':'no-store'}});
      }
      // The day's strength events (Intervals.icu and the app's own copy).
      const deleteStrengthEvents=async()=>{
        const rows=(await env.DB.prepare("SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND start_time>=? AND start_time<?").bind(env.USER_ID,date,shiftDate(date,1)).all()).results||[];
        for(const row of rows){let event;try{event=JSON.parse(row.payload_json)}catch{continue}if(isStrengthEvent(event))await deletePlannedEvent(env,{eventId:row.external_id});}
      };
      // Zahodit trénink: the workout leaves the day with its plan, its
      // Intervals.icu event and the sets logged in it (cancel keeps them).
      if(body.action==='discard'){
        const stored=await readGymPlan(env.DB,date,{includeCancelled:true});
        const logged=stored.stored?stored.values.slice(7).filter(r=>r?.[1]&&/^(WARMUP|WORK|DROP)$/.test(String(r?.[0]||"WORK").toUpperCase())&&["TRUE","true","1","ANO","ano","✓","☑"].includes(String(r?.[8]??""))).length:0;
        await deleteStrengthEvents();
        await discardGymPlan(env.DB,date);
        if(logged)await removeManualSets(env.DB,date,0,logged);
        await removeGymActivity(env,date);
        return Response.json({status:'ok',date,discarded:true,message:L('Trénink je zahozený.', 'The workout is discarded.')},{headers:{'Cache-Control':'no-store'}});
      }
      if(body.action==='cancel'){
        await deleteStrengthEvents();
        await cancelGymPlan(env.DB,date);
        return Response.json({status:'ok',date,cancelled:true,message:L('Posilovna je zrušená. Původní plán a výsledky zůstaly uložené.', 'The gym session is cancelled. The original plan and results stay saved.')},{headers:{'Cache-Control':'no-store'}});
      }
      // Gym put back on the day in the week plan: only the cancellation goes,
      // nothing is written to Intervals.icu until a plan is saved or confirmed.
      if(body.action==='uncancel'){
        await restoreGymPlan(env.DB,date);
        return Response.json({status:'ok',date,cancelled:false,message:L('Gym je na tento den znovu v plánu.', 'The gym session is back in the plan for this day.')},{headers:{'Cache-Control':'no-store'}});
      }
      if(body.action==='restore'){
        assertTrainingAllowed(await getAthleteState(env.DB));
        const plan=await readGymPlan(env.DB,date,{includeCancelled:true});
        if(!plan.cancelled||!plan.stored)return Response.json({message:L('Není tu zrušený plán k obnovení.', 'There\'s no cancelled plan to restore.')},{status:409});
        const event=plan.cancelledEvent;
        let intervals=null;
        if(env.INTERVALS_API_KEY)intervals=await writeStrengthPlanToIntervals(env,{date,rows:plan.values.slice(7),planName:plan.values[2]?.[3]||'Gym',rationale:plan.values[3]?.[1]||''},{durationMinutes:event?.moving_time?event.moving_time/60:60,startTime:String(event?.start_date_local||'').slice(11,16)||'00:00'});
        await restoreGymPlan(env.DB,date);
        return Response.json({status:'ok',date,intervals,message:L('Původní plán obnoven.', 'Original plan restored.')},{headers:{'Cache-Control':'no-store'}});
      }
      const storedPlan=await readGymPlan(env.DB,date);
      if(storedPlan.cancelled)return Response.json({message:L('Tento plán je zrušený. Nejdřív jej obnov, nebo vytvoř nový.', 'This plan is cancelled. Restore it first or create a new one.')},{status:409});
      await env.DB.prepare(`CREATE TABLE IF NOT EXISTS gym_plans (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, values_json TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, workout_date))`).run();

      if (body?.action === "plan") {
        const values = Array.isArray(body?.values) ? body.values : null;
        if (!values) return Response.json({status:"error",message:"values must be a 2D array"},{status:400});
        await env.DB.prepare(`INSERT INTO gym_plans(user_id,workout_date,values_json,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,workout_date) DO UPDATE SET values_json=excluded.values_json,updated_at=CURRENT_TIMESTAMP`).bind(env.USER_ID,date,JSON.stringify(renamedPlan(values))).run();
        return Response.json({status:"ok",storage:"d1",message:L("Plán uložen.", "Plan saved.")},{headers:{"Cache-Control":"no-store"}});
      }

      const values = Array.isArray(body?.values) ? body.values : null;
      if (!values) return Response.json({status:"error",message:"values must be a 2D array"},{status:400});
      const completedSets = rows => rows.map((r,i)=>({
        type:String(r?.[0]||"WORK").toUpperCase(), exercise:r?.[1]||"", setNo:r?.[2],
        plannedKg:r?.[3], plannedReps:r?.[4], actualKg:r?.[5], actualReps:r?.[6],
        rpe:r?.[7], completed:["TRUE","true","1","ANO","ano","✓","☑"].includes(String(r?.[8]??"")), note:r?.[9]||"",toFailure:r?.[11]||false,superset:r?.[12]||'',side:r?.[13]||'',intensity:r?.[14]||'',cableRatio:r?.[15]||null
      })).filter(x=>x.exercise && /^(WARMUP|WORK|DROP)$/.test(x.type) && x.completed);
      const sets = completedSets(values);
      let historyResult=null;
      if(sets.length) historyResult=await importStrengthHistory(env.DB,{date,sets,placeId:body?.placeId});
      // A saved set or exercise taken out of the day leaves the history too
      // (only the keys this day's own saves wrote).
      const before = storedPlan.stored ? completedSets(storedPlan.values.slice(7)).length : 0;
      if(before>sets.length) await removeManualSets(env.DB,date,sets.length,before);
      // Keep the editable workout snapshot together with the completed-set
      // history.  The UI can then be safely reloaded after every autosave.
      const storedValues = Array.isArray(body?.fullValues) ? renamedPlan(body.fullValues) : values;
      await env.DB.prepare(`INSERT INTO gym_plans(user_id,workout_date,values_json,updated_at) VALUES(?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id,workout_date) DO UPDATE SET values_json=excluded.values_json,updated_at=CURRENT_TIMESTAMP`).bind(env.USER_ID,date,JSON.stringify(storedValues)).run();
      // The session as a done activity with its length and calories, even when
      // the watch caught only a part of it (gym-session-activity.js).
      if(sets.length>1){
        const name=String(storedValues?.[2]?.[3]||'').slice(0,120);
        const wrote=await syncGymActivity(env,date,{name}).catch(error=>{console.error('Gym activity failed',error?.message);return false;});
        if(wrote){const job=matchActivities(env,{days:2}).then(()=>bumpCacheVersion(env.DB)).catch(error=>console.error('Activity matching failed',error?.message));if(ctx?.waitUntil)ctx.waitUntil(job);else await job;}
      }
      // lite (the Apple Watch saving a set): no history back, 500 rows fewer read.
      const history=body?.lite===true?[]:await getStrengthHistory(env.DB,500);
      return Response.json({status:"ok",storage:"d1",values:storedValues,history,historySaved:historyResult,message:sets.length?L("Workout uložen do interní databáze.", "Workout saved to the app database."):L("Změny plánu jsou uložené; dokončené série označ Hotovo.", "Plan changes are saved; mark completed sets as Done.")},{headers:{"Cache-Control":"no-store"}});
      } catch(error) {
        console.error("Gym save failed", error);
        return Response.json({status:"error",message:"Gym save: "+(error?.message||"unknown error")},{status:500,headers:{"Cache-Control":"no-store"}});
      }
    }
    return Response.json({status:"error",message:"Method not allowed"},{status:405});
  }

  // The coach's morning changes to today's gym on Today's card: GET offers them, POST applies, keeps the plan or undoes (gym-morning.js).
  if(url.pathname==='/app/api/gym/morning'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    const headers={'Cache-Control':'no-store'};
    if(request.method==='GET'){
      // Finished even when the app stops waiting: the next ask finds the suggestion.
      const date=localToday(),work=morningGym(env,{build:buildStrengthContext,date}).catch(error=>{console.error('Gym morning read failed',error.message);return {state:'none'};});
      ctx?.waitUntil?.(work);
      return Response.json({date,...await work},{headers});
    }
    if(request.method!=='POST')return Response.json({message:'Method not allowed'},{status:405});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const body=await request.json(),date=localToday();
      if(body?.date&&body.date!==date)throw new Error(L('Úprava už není k dispozici.', 'These changes are no longer available.'));
      // The day's own calendar event gets the changed exercises at its time; a day without one gets none.
      const sync=async values=>{
        const own=await gymEventOn(env.DB,date).catch(()=>null);
        if(own?.status!=='scheduled')return;
        const event=JSON.parse(own.event_json);
        const parts=readRoutines(values),on=k=>parts.off?.includes(k)?null:parts[k];
        await writeStrengthPlanToIntervals(env,{date,rows:values.slice(7),planName:values[2]?.[3]||'Gym',rationale:values[3]?.[1]||'',warmup:on('warmup'),stretching:on('stretching')},{durationMinutes:gymPlanMinutes(values)||60,startTime:String(event.start_date_local).slice(11,16)||'00:00'});
      };
      return Response.json({date,...await decideMorningGym(env,String(body?.action||''),{date,sync})},{headers});
    }catch(error){return Response.json({message:error.message},{status:409})}
  }

  if(url.pathname==='/app/api/gym/confirm'&&request.method==='POST'){
    if(!session.signedIn)return Response.json({message:L('Přihlas se do dashboardu.', 'Sign in to the app.')},{status:401});
    if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
    try{
      const state=await getAthleteState(env.DB);
      assertTrainingAllowed(state);
      const body=await request.json();await ensureCoachInboxTable(env.DB);
      const {row,draft,plan,confirmed}=await confirmableGym(env,body,state);
      if(confirmed)return Response.json({status:'ok',message:L('Návrh už je uložený.', 'The proposal is already saved.')});
      // A plan of another focus from the coach (Chat v1) replaces the day's plan:
      // only the very plan the card was made against, not cancelled, none of it
      // done, in one conditional write; its calendar event keeps its time.
      let startTime=draft.startTime||'00:00';
      if(body.replaceSource){
        const current=await readGymPlan(env.DB,plan.date,{includeCancelled:true}),changed=L('Plán se mezitím změnil nebo už začal. Požádej o nový návrh.', 'The plan has changed or already started. Ask for a new proposal.');
        if(!current.stored||current.cancelled||JSON.stringify(current.values)!==JSON.stringify(body.replaceSource)||planStarted(current.values))throw new Error(changed);
        const event=await gymEventOn(env.DB,plan.date).catch(()=>null);
        startTime=/T(\d{2}:\d{2})/.exec(JSON.parse(event?.event_json||'{}').start_date_local||'')?.[1]||startTime;
        if(!await replaceStrengthPlanInDb(env.DB,plan,body.replaceSource))throw new Error(changed);
      }else{
        if((await readGymPlan(env.DB,plan.date)).stored)throw new Error(L('Na tento den již existuje gym plán. Otevři jej a uprav ho.', 'A gym plan already exists for this day. Open it and edit it.'));
        const r=await app.fetch(new Request('https://internal/strength/write-plan',{method:'POST',headers:{...internalAuth,'Content-Type':'application/json'},body:JSON.stringify(plan)}),env,ctx);
        if(!r.ok)throw new Error(L('Gym plán se nepodařilo uložit.', 'The gym plan couldn\'t be saved.'));
      }
      const intervals=await writeStrengthPlanToIntervals(env,plan,{durationMinutes:draft.minutes,startTime}).catch(error=>({status:'error',message:error.message}));
      await env.DB.prepare("UPDATE coach_inbox SET status='confirmed',confirmed_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?").bind(env.USER_ID,row.id).run();
      return Response.json({status:'ok',intervals,eventId:intervals?.eventId!=null?'planned:'+intervals.eventId:null,message:L('Gym plán je uložený.', 'The gym plan is saved.')},{headers:{'Cache-Control':'no-store'}});
    }catch(error){return Response.json({message:error.message},{status:409})}
  }
  // Technique card of one exercise (text and video), plus the athlete's own video link.
  if(url.pathname==='/app/api/gym/technique'){
    if(request.method==='POST'){
      if(request.headers.get('Origin')!==url.origin)return Response.json({message:L('Neplatný původ požadavku.', 'Invalid request origin.')},{status:403});
      const body=await request.json().catch(()=>({}));
      try{await saveOwnExerciseVideo(env.DB,body.exercise,body.url);}catch(error){return Response.json({message:error.message},{status:400});}
      return Response.json({status:'ok',technique:absolutePhotos(techniqueFor(body.exercise,await ownExerciseVideo(env.DB,body.exercise)),url)},{headers:{'Cache-Control':'no-store'}});
    }
    const exercise=String(url.searchParams.get('exercise')||'').slice(0,120),own=exercise?await ownExerciseVideo(env.DB,exercise).catch(()=>null):null;
    let technique=techniqueFor(exercise,own);
    // Outside the catalog: the stored card, or one written now (once) and kept.
    if(exercise&&!technique?.steps?.length){
      let stored=await storedTechnique(env.DB,exercise).catch(()=>null);
      if(!stored&&env.OPENAI_API_KEY&&await exerciseInUse(env.DB,exercise))stored=await generateTechnique(env,exercise).catch(error=>{console.error('Technique generation failed',error.message);return null;});
      if(stored)technique=techniqueFor(exercise,own,stored);
    }
    technique=absolutePhotos(technique,url);
    // The athlete's thumb for it: Like / Dislike in the sheet.
    if(technique)technique={...technique,liked:await exerciseLiked(env.DB,exercise)};
    return technique?Response.json({status:'ok',technique},{headers:{'Cache-Control':'no-store'}}):Response.json({message:L('Cvik není v databázi.', 'The exercise isn\'t in the database.')},{status:404});
  }
}

// Video frames are files on this site: the app needs the whole address.
function absolutePhotos(technique,url){
  return technique?{...technique,photos:(technique.photos||[]).map(photo=>new URL(photo,url.origin).href)}:technique;
}
