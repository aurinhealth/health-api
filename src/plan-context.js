// The active training plans as the week planner and the screens see them, the
// weather place of Today, the planning history and the saved gym plans per day.
import { cached } from "./api-cache.js";
import { localDateTime } from "./user-time.js";
import { gymTypes } from "./activity-type.js";
import { unpairedGymDays } from "./manual-pairs.js";
import { activityFromRow, dedupeActivities } from "./coach-reflection.js";
import { getCapabilities, ownLevel } from "./workout-library.js";
import { athleteThresholds } from "./intervals-athlete.js";
import { latestStoredWeight } from "./athlete-weight.js";
import { trainingSetup } from "./onboarding.js";
import { getWeekPlan, planWeekRoles, roleTime, planRoleOptions } from "./week-planner.js";
import { availabilityOn } from "./training-availability.js";
import { getAthleteState } from "./athlete-state.js";
import { loadProfiles } from "./profile-suggestions.js";
import { sportKinds } from "./athlete-focus.js";
import { reviewPlan, planWeek, planQuality, planTest, planLoad, applyPlan, activePlan, planSports, planDoneSports, planOriginal, planTrend, savePlanState, getTemplate, fromFirstDay, leftOf, leftRoles } from "./training-plans.js";
import { runRaceSeconds } from "./race-estimate.js";
import { weekWeather, dayHours } from "./adaptive-week.js";
import { weatherKitConfigured, weatherKitDetail } from "./weatherkit.js";
import { ensureGymPlans, gymLiftMinutes } from "./gym-plan-store.js";
import { localToday } from "./user-time.js";
import { mondayOfDate, shiftDate } from "./dashboard-shared.js";
import { gymCompliance } from "./plan-compliance.js";
import { setMuscles } from "./muscle-fatigue.js";
import { muscleLabel } from "./gym-catalog.js";
import { planNameIn } from "./gym-language.js";
import { renamedPlan } from "./strength-normalization.js";
import { textLang } from "./lang.js";

// The athlete's weight in kg from a stored weight row, or null.
export const weightKg=row=>Number(row?.value_numeric)>30?Number(row.value_numeric):null;
// The active training plan in a week (training-plans.js): how many quality
// days and what load the week planner makes, and its sessions on the chips.
// preview: a plan not started yet instead of the running one ({templateId, sport,
// startDate, …}); look: the running plan as it is. Nothing is reviewed or saved for either.
export async function planForWeek(env,ctx,start,{preview=null,look=false}={}){
  const today=localToday();
  let plan=preview||await syncedPlans(env,today).then(p=>p.active).catch(()=>null);
  // Once a week: a past week's key sessions not done, the plan proposes what next (reviewPlan).
  const thisMonday=mondayOfDate(today);
  if(!preview&&!look&&plan&&!plan.pauseFrom&&!(plan.reviewed>=thisMonday)){
    const last=shiftDate(thisMonday,-7);
    const keyDates=await planKeyDates(env,plan,last).catch(()=>[]);
    plan=(await reviewPlan(env.DB,plan,thisMonday,{keyDates,doneDates:await planSportDates(env,plan,last,thisMonday,{completedOnly:true}).catch(()=>[])}).catch(()=>({plan}))).plan;
  }
  const pw=plan&&!plan.pauseFrom?planWeek(plan,start):null;
  // The sports the athlete is new to by level (week-planner.js noviceIn), once per data version.
  const beginner=await cached(env,ctx,'beginner-sports',()=>trainingSetup(env.DB).then(t=>({run:ownLevel(t,'run')==='beginner',swim:ownLevel(t,'swim')==='beginner'}))).catch(()=>({}));
  if(!pw)return {beginner,plan:null,pw:null,roles:await weekRoleOptions(env,ctx,null,null),load:null,apply:t=>t};
  // A triathlon plan: the capabilities of each of its sports.
  const tri=plan.sport==='triathlon',capabilitiesOf=()=>tri?Promise.all(planSports(plan).map(s=>getCapabilities(env.DB,s).catch(()=>({})))).then(list=>Object.fromEntries(planSports(plan).map((s,i)=>[s,list[i]]))):getCapabilities(env.DB,plan.sport).catch(()=>({}));
  const [thresholds,capabilities,weight,prefs]=await Promise.all([cached(env,ctx,'thresholds',()=>athleteThresholds(env)).catch(()=>({})),capabilitiesOf(),plan.sport==='ride'||tri?latestStoredWeight(env.DB).catch(()=>null):null,
    // A swim plan keeps its metres within the day's free time.
    plan.sport==='swim'?getWeekPlan(env.DB,start).catch(()=>null):null]);
  const options={thresholdPace:thresholds.runThresholdPace,hasPower:Number(thresholds.ftp)>0,shifts:capabilities,ftp:Number(thresholds.ftp)||null,weight:weightKg(weight),swimCss:thresholds.swimCss||null,...(prefs?{freeOn:date=>availabilityOn(prefs,date).minutes}:{})};
  // The same week of the plan as it was made, for what changed and why (planChanges).
  const base=planOriginal(plan),opw=planWeek(base,start);
  return {beginner,plan,pw,thresholdPace:options.thresholdPace||null,ftp:options.ftp,weight:options.weight,roles:await weekRoleOptions(env,ctx,plan,pw),load:planLoad(pw),apply:(t,extra)=>applyPlan(t,plan,start,{...options,...extra}),
    original:opw?{roles:planRoleOptions(base,planQuality(opw),planSports(base),planTest(opw,base),leftRoles(base,opw.monday)),load:planLoad(opw),apply:(t,extra)=>applyPlan(t,base,start,{...options,...extra})}:null};
}
// The options planWeekRoles takes for a week (week-planner.js), the same for
// every caller: a plan's week sets its quality days and its sport as the main
// one; without one the profile's main sport leads and the other endurance
// sports support it. An automatic main sport leads only when it is an
// endurance sport: a gym-heavy history does not turn every ride and run into
// support. The profile is read only without a plan, once per data version.
export async function weekRoleOptions(env,ctx,plan,pw){
  if(plan&&pw)return planRoleOptions(plan,planQuality(pw),planSports(plan),planTest(pw,plan),leftRoles(plan,pw.monday));
  const mainSport=await cached(env,ctx,'main-sport',()=>profileMainSport(env)).catch(()=>null);
  return mainSport?{mainSport}:{};
}
async function profileMainSport(env){
  const {saved,effective}=await loadProfiles(env.DB,env.USER_ID);
  // Several main sports chosen (Settings → Sports): each leads (ride and run, say).
  if(Array.isArray(saved?.mainSports)&&saved.mainSports.length>1&&effective?.mainSport!=='triathlon')return sportKinds(saved.mainSports).map(k=>k==='strength'?'gym':k);
  const sport={cycling:'ride',running:'run',swimming:'swim',strength:'gym'}[effective?.mainSport]||null;
  const chosen=saved?.mainSport&&saved.mainSport!=='auto';
  return chosen||['ride','run','swim'].includes(sport)?sport:null;
}
// The endurance and the gym plan with the athlete's status applied: sick,
// injured or on a break pauses them, back to training moves them on
// (training-plans.js planPause).
export async function syncedPlans(env,today=localToday()){
  const state=await getAthleteState(env.DB,{date:today}).catch(()=>null);
  const [active,gym]=await Promise.all([activePlan(env.DB,today,{state}),activePlan(env.DB,today,{gym:true,state})]);
  return {active,gym};
}
// Days with an activity of the plan's sports (`of`: a plan or a sport), from (inclusive) to (exclusive).
// The families that store workouts named first, so the read seeks
// idx_health_datapoints_user_1 by start_time instead of reading every workout ever.
// completedOnly: a day whose planned workout the athlete rated failed or
// finished less than 85 % of (workout_feedback, an Intervals pairing too) is
// not done: a key session cut short no longer moves the plan on (Petr
// 2026-11-28; cycling and running coach: 85 % of the work).
export async function planSportDates(env,of,from,to,{completedOnly=false}={}){
  const sports=planDoneSports(of);
  // The athlete's own rating wins over an Intervals pairing of the same day;
  // the day's best session decides (a short swim beside a full key ride).
  const short=completedOnly?await env.DB.prepare(`SELECT scheduled_date d,survey,completed_percent p FROM workout_feedback WHERE user_id=? AND scheduled_date>=? AND scheduled_date<? AND sport IN (${sports.map(()=>'?').join(',')})`).bind(env.USER_ID,from,to,...sports).all().then(r=>{
    const byDay=new Map();for(const x of r.results||[])(byDay.get(x.d)||byDay.set(x.d,[]).get(x.d)).push(x);
    return new Set([...byDay].filter(([,list])=>{const own=list.filter(x=>x.survey!=='auto_completed'),use=own.length?own:list;return Math.max(...use.map(x=>x.survey==='failed'?0:Number(x.p??100)))<85;}).map(([d])=>d));
  }).catch(()=>new Set()):new Set();
  const rows=(await env.DB.prepare("SELECT data_type,source_family,start_time,end_time,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise') AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate')").bind(env.USER_ID,shiftDate(from,-1),shiftDate(to,1)).all()).results||[];
  return [...new Set(rows.map(activityFromRow).filter(a=>a&&sports.includes(a.kind)&&a.date>=from&&a.date<to&&(a.minutes==null||a.minutes>=15)&&!short.has(a.date)).map(a=>a.date))];
}
// Minutes of the sport done, from (inclusive) to (exclusive): a plan's result.
export async function planSportMinutes(env,of,from,to){
  const sports=planDoneSports(of);
  const rows=(await env.DB.prepare("SELECT data_type,source_family,start_time,end_time,payload_json FROM health_datapoints WHERE user_id=? AND data_type IN ('activity','exercise') AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate')").bind(env.USER_ID,shiftDate(from,-1),shiftDate(to,1)).all()).results||[];
  return dedupeActivities(rows.map(activityFromRow)).filter(a=>a&&sports.includes(a.kind)&&a.date>=from&&a.date<to).reduce((sum,a)=>sum+(Number(a.minutes)||0),0);
}
// Monday's look at the trend (training-plans.js trendProposal), once a week:
// with HRV down only the card's numbers; otherwise whether every key session
// of the last three weeks was done (a read of the activities, three of the
// week plans) and how hard they felt (one read of the ratings). Returns the
// plan when it changed, else null. `race`: what raceProposal needs, from what the week has read already.
export async function planTrendCheck(env,plan,monday,{hrvDown=false,hrv=null,thresholdPace=null,race={}}={}){
  if(!plan||plan.trendChecked>=monday||plan.pauseFrom||plan.sport==='gym')return null;
  // A running race plan keeps the week's estimate and threshold pace for its goal card.
  const template=getTemplate(plan.templateId),estimate=template?.sport==='run'&&template.race?runRaceSeconds(Number(plan.raceKm)||template.race.km,thresholdPace):null;
  let keysDone=false,rpe=[];
  if(!hrvDown){
    const from=shiftDate(monday,-21),[done,keys,rows]=await Promise.all([
      planSportDates(env,plan,from,monday,{completedOnly:true}).catch(()=>[]),
      Promise.all([1,2,3].map(k=>planKeyDates(env,plan,shiftDate(monday,-7*k)).catch(()=>[]))),
      env.DB.prepare("SELECT rpe,sport,scheduled_date FROM workout_feedback WHERE user_id=? AND survey<>'auto_completed' AND rpe IS NOT NULL AND scheduled_date>=? AND scheduled_date<?").bind(env.USER_ID,from,monday).all().then(r=>r.results||[]).catch(()=>[])
    ]);
    const all=keys.flat(),sports=planDoneSports(plan);
    // A week laid out again after its key sessions were done has none left; a skipped one was not done.
    keysDone=keys.every((k,i)=>{const behind=leftOf(plan,shiftDate(monday,-7*(i+1)))?.done||[];return (k.length>0||behind.length>0)&&!behind.some(d=>d.skipped);})&&all.every(d=>done.includes(d));
    // Only the plan's own key sessions say how hard the plan felt: easy days
    // rated 3 no longer hide key sessions rated 9.
    rpe=rows.filter(r=>all.includes(r.scheduled_date)&&sports.includes(r.sport)).map(r=>Number(r.rpe));
  }
  const next=planTrend(plan,monday,{...race,hrvDown,hrv,keysDone,rpe,estimate,thresholdPace:template?.sport==='run'?thresholdPace:null});
  await savePlanState(env.DB,next);
  return next.proposal&&next.proposal!==plan.proposal?next:null;
}
// The key days (quality, test, long) the plan put in a week; none before the day it started on.
export async function planKeyDates(env,plan,monday){
  const pw=planWeek(plan,monday),prefs=pw?await getWeekPlan(env.DB,monday).catch(()=>null):null;
  if(!prefs?.days)return [];
  const roles=planWeekRoles(prefs.days,{...await weekRoleOptions(env,null,plan,pw),...roleTime(prefs,monday)});
  let items=roles.flatMap((d,i)=>d.items.filter(x=>planSports(plan).includes(x.sport)).map(x=>({...x,date:shiftDate(monday,i)})));
  const left=leftOf(plan,monday),from=left?.from||plan.firstDay;
  if(from)items=plan.sport==='triathlon'?items.filter(x=>x.date>=from):fromFirstDay(items,from,plan.sport,left?.done?.some(d=>d.kind==='long'));
  // Three runs or fewer left in the first week: one key session, as applyPlan keeps it.
  if(plan.sport==='run'&&from>monday&&items.length<=3){const key=items.find(x=>x.role==='quality');items=items.filter(x=>x.role!=='quality'||x===key);}
  return [...new Set(items.filter(x=>['quality','long'].includes(x.role)).map(x=>x.date))];
}

// The weather is cached for 30 minutes per place (the week per week, the
// hours and the detail per day); a failed fetch is not cached. A request waits
// at most WEATHER_WAIT_MS for it (morning report 2026-11-21: Today 12.7 s, 12.1 s
// of it the three weather reads one after another, each allowed 6 s; 2026-11-24:
// the week plan 6.5 s on the week's read). One that answers later still fills
// the cache for the next request (waitUntil).
export const WEATHER_WAIT_MS=2500;
const LATE={};
async function inTime(ctx,reading,waitMs){
  ctx?.waitUntil?.(reading);
  let timer;
  return Promise.race([reading,new Promise(resolve=>{timer=setTimeout(()=>resolve(LATE),waitMs);})]).finally(()=>clearTimeout(timer));
}
const weekRead=(env,ctx,location,monday)=>cached(env,ctx,'weather:'+location.latitude+','+location.longitude+':'+monday,async()=>{
  const w=await weekWeather(location,monday,env);
  if(!Object.keys(w).length)throw new Error('no forecast');
  return w;
},{ttl:1800}).catch(()=>({}));
// The week's forecast as weekWeather gives it, {} without a place or in time.
export async function weekForecast(env,ctx,location,monday,{waitMs=WEATHER_WAIT_MS}={}){
  if(!location)return {};
  const week=await inTime(ctx,weekRead(env,ctx,location,monday),waitMs);
  return week===LATE?{}:week;
}

// The weather place of the week plan and today's forecast for Today (app-today.js
// todayWeather), the pick, Food and the heat advice. Only for today: past days
// show no weather. The three reads go side by side.
export async function todayPlace(env,ctx,date,{waitMs=WEATHER_WAIT_MS}={}){
  try{
    if(date!==localToday())return {location:null,forecast:null};
    const location=(await getWeekPlan(env.DB,date).catch(()=>null))?.location||null;
    if(!location)return {location:null,forecast:null};
    const place=location.latitude+','+location.longitude;
    const forecast=Promise.all([
      weekRead(env,ctx,location,mondayOfDate(date)),
      cached(env,ctx,'weather-hours:'+place+':'+date,async()=>{
        const h=await dayHours(location,date,env);
        if(!h.length)throw new Error('no forecast');
        return h;
      },{ttl:1800}).catch(()=>[]),
      // The detail's hours and week, only from Apple Weather.
      weatherKitConfigured(env)?cached(env,ctx,'weather-detail:'+place+':'+date,async()=>{
        const d=await weatherKitDetail(env,location,date);
        if(!d.week.length)throw new Error('no forecast');
        return d;
      },{ttl:1800}).catch(()=>null):null
    ]).then(([week,hours,detail])=>week?.[date]?{...week[date],hours,...(detail||{})}:null).catch(()=>null);
    // late: the answer went without waiting for the forecast, so a cached pick leaves it out (pickBase degraded).
    const first=await inTime(ctx,forecast,waitMs);
    return first===LATE?{location,forecast:null,late:true}:{location,forecast:first};
  }catch{return {location:null,forecast:null};}
}

// A triathlete's history for the week split (triathlon-split.js): the year per
// sport as the profile suggestions last saved it and the levels chosen by hand.
// Two single-row reads, only for a triathlete; never the activity history again.
export async function triathlonHistory(env){
  const [suggestions,setup]=await Promise.all([
    env.DB.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id=? AND id=2').bind(env.USER_ID).first().catch(()=>null),
    env.DB.prepare('SELECT training_json FROM user_setup WHERE user_id=?').bind(env.USER_ID).first().catch(()=>null)
  ]);
  const parse=t=>{try{return JSON.parse(t||'{}')||{};}catch{return {};}};
  return {year:parse(suggestions?.profile_json).trainingHistory?.sports??null,levels:parse(setup?.training_json).experienceBySport||{}};
}
export async function planningHistory(env,date,days=84){
  const from=shiftDate(date,-days),to=shiftDate(date,1);
  const [rows,gymDays]=await Promise.all([
    env.DB.prepare("SELECT start_time,end_time,payload_json FROM health_datapoints WHERE user_id=? AND data_type IN ('activity','exercise') AND start_time>=? AND start_time<? AND (record_role IS NULL OR record_role!='duplicate') ORDER BY start_time").bind(env.USER_ID,from,to).all().then(r=>r.results||[]).catch(()=>[]),
    env.DB.prepare('SELECT DISTINCT workout_date FROM strength_sets WHERE user_id=? AND workout_date>=? AND workout_date<?').bind(env.USER_ID,from,to).all().then(r=>r.results||[]).catch(()=>[])
  ]);
  const activities=dedupeActivities(rows.map(activityFromRow)),byDate=new Map();
  for(const a of activities){if(!byDate.has(a.date))byDate.set(a.date,[]);byDate.get(a.date).push({name:a.name,type:a.kind==='strength'?'WeightTraining':a.kind,durationHours:a.minutes==null?null:a.minutes/60,tss:a.tss});}
  for(const g of gymDays){if(!byDate.has(g.workout_date))byDate.set(g.workout_date,[]);if(!byDate.get(g.workout_date).some(a=>a.type==='WeightTraining'))byDate.get(g.workout_date).push({type:'WeightTraining',name:'Gym'});}
  return [...byDate].sort(([a],[b])=>a.localeCompare(b)).map(([date,completed])=>({date,daily:{training:{completed}}}));
}

// The Training card's look at a gym plan, from the rows already read: each
// exercise's work sets (by sides a set is its L and P rows), the planned reps
// and the heaviest planned weight, and the muscles the work sets work most.
export function gymPlanSummary(rows){
  const by=new Map(),dose=new Map();
  const isDone=x=>['TRUE','true','1','ANO','ano','✓','☑'].includes(String(x?.[8]??''))||Number(x?.[6])>0;
  for(const x of rows){
    const type=String(x?.[0]||'').toUpperCase();
    if(type==='WARMUP'||type==='DROP')continue;
    const name=String(x[1]).slice(0,80);
    if(!by.has(name))by.set(name,{name,numbers:new Set(),done:new Set(),rows:0,doneRows:0,reps:'',kg:null,sides:false});
    const e=by.get(name),kg=Number(String(x[3]??'').replace(',','.')),number=String(x[2]??'');
    e.rows++;e.numbers.add(number);
    if(isDone(x)){e.doneRows++;e.done.add(number);}
    if(x[13]==='L'||x[13]==='P')e.sides=true;
    // The reps of the heaviest set, so a pyramid shows a set that is in the plan.
    const heavier=String(x[3]??'')!==''&&Number.isFinite(kg)&&kg>0&&!(e.kg>=kg);
    if(heavier){e.kg=kg;e.reps=x[4]?String(x[4]).slice(0,12):e.reps;}
    else if(!e.reps&&x[4]&&e.kg==null)e.reps=String(x[4]).slice(0,12);
  }
  const lines=[...by.values()].map(e=>{
    const sets=e.sides?e.numbers.size:e.rows,done=Math.min(sets,e.sides?e.done.size:e.doneRows);
    const main=Object.entries(setMuscles(e.name)).find(([,share])=>share===1)?.[0];
    if(main)dose.set(main,(dose.get(main)||0)+sets);
    return {name:e.name,sets,done,reps:e.reps||null,kg:e.kg};
  });
  const muscles=[...dose.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([id])=>muscleLabel(id));
  return {lines,muscles};
}

// Saved gym plans per day (not cancelled): the name and the exercises in order;
// unpaired: the user unpaired it from that day's lifting session (manual-pairs.js).
// summary: also each exercise's sets for the Training card (gymPlanSummary), only
// where it is shown, not for the long reads (milestones) that only count days.
// The stored day's length as the gym card shows it (GymSessionView): the
// lifting (the chosen time, or the plan's shorter real length: gymLiftMinutes)
// and the warm-up and stretching that are on
// (row 5); the cardio, which can run without a limit, is not counted.
export function gymPlanMinutes(values){
  const limit=gymLiftMinutes(values);
  if(!(limit>0))return null;
  let parts={};try{parts=values[5]?.[0]==='Rozcvička a protažení'?JSON.parse(values[5][1]):{};}catch{}
  const off=new Set(Array.isArray(parts?.off)?parts.off:[]);
  return Math.round(limit+['warmup','stretching'].reduce((s,k)=>s+(off.has(k)?0:Number(parts?.[k]?.minutes)||0),0)+(Number(parts?.cardio?.start)||0)+(Number(parts?.cardio?.end)||0));
}
// A workout finished in the app (Dokončit): its own length, without its pauses
// when saved so (row 6 as GymSheet.markFinished writes it), not the plan's (636: 2 min shown as 1 h 23 min).
export function gymDoneMinutes(values){
  const row=values?.[5];if(!Array.isArray(row))return null;
  const base=row[0]==='Rozcvička a protažení'?2:0,end=Date.parse(row[base+2]||''),active=Number(row[base+3]);
  if(!Number.isFinite(end))return null;
  if(active>0)return Math.round(active);
  const start=Date.parse(row[base+1]||''),m=Math.round((end-start)/60000);
  return m>0&&m<600?m:null;
}
// A workout under way in the app: started under 4 hours ago and not finished
// (Dokončit). The app restores it for that long (LiveWorkout.resumable).
export function gymRunning(values,now=Date.now()){
  const row=Array.isArray(values?.[5])?values[5]:[],base=row[0]==='Rozcvička a protažení'?2:0;
  const started=Date.parse(String(row[base+1]||''));
  return !String(row[base+2]||'').trim()&&Number.isFinite(started)&&now-started>=0&&now-started<4*3600000;
}
const gymRowDone=x=>['TRUE','true','1','ANO','ano','✓','☑'].includes(String(x?.[8]??''))||Number(x?.[6])>0;
// Sets logged in a stored gym day; none while its workout still runs, so a
// workout the app was closed in is not a finished day (667 check).
export function gymSheetLogged(values,now=Date.now()){
  return !Array.isArray(values)||gymRunning(values,now)?0:values.slice(7).filter(r=>r?.[1]&&gymRowDone(r)).length;
}
export async function trainingGymPlans(env,from,to,{summary=false}={}){
  await ensureGymPlans(env.DB);
  const [plans,cancelled,unpaired,types]=await Promise.all([
    env.DB.prepare('SELECT workout_date,values_json,updated_at FROM gym_plans WHERE user_id=? AND workout_date>=? AND workout_date<=?').bind(env.USER_ID,from,to).all(),
    env.DB.prepare('SELECT workout_date FROM gym_plan_cancellations WHERE user_id=? AND workout_date>=? AND workout_date<=?').bind(env.USER_ID,from,to).all(),
    unpairedGymDays(env.DB,env.USER_ID,from,to),gymTypes(env.DB,env.USER_ID,from,to).catch(()=>({}))
  ]);
  const skip=new Set((cancelled.results||[]).map(r=>r.workout_date)),out={};
  for(const r of plans.results||[]){
    if(skip.has(r.workout_date))continue;
    let v=[];try{v=renamedPlan(JSON.parse(r.values_json));}catch{}
    const rows=(Array.isArray(v)?v.slice(7):[]).filter(x=>x?.[1]);
    // done: sets per exercise that were ticked off (Hotovo) or have reps written in.
    const isDone=gymRowDone,running=gymRunning(v),count=list=>list.reduce((m,x)=>{const n=String(x[1]).slice(0,80);m[n]=(m[n]||0)+1;return m;},{});
    if(rows.length)out[r.workout_date]={name:planNameIn(String(v[2]?.[3]||''),textLang()).slice(0,120),minutes:gymDoneMinutes(v)??gymPlanMinutes(v),exercises:[...new Set(rows.map(x=>String(x[1]).slice(0,80)))],...(summary?gymPlanSummary(rows):{}),sets:rows.length,logged:running?0:rows.filter(isDone).length,...(running?{running:true}:{}),...(running||gymDoneMinutes(v)!=null?{begun:true}:{}),...(r.updated_at?{savedAt:localDateTime(String(r.updated_at).replace(' ','T').replace(/Z?$/,'Z'))}:{}),compliance:gymCompliance(rows.map(x=>({type:String(x[0]||'WORK'),exercise:String(x[1]).slice(0,80),plannedKg:x[3],plannedReps:x[4],actualKg:x[5],actualReps:x[6],completed:['TRUE','true','1','ANO','ano','✓','☑'].includes(String(x?.[8]??''))})))?.percent??null,setsBy:count(rows),done:count(rows.filter(isDone)),...(types[r.workout_date]?{type:types[r.workout_date]}:{}),...(unpaired.has(r.workout_date)?{unpaired:true}:{})};
  }
  return out;
}
