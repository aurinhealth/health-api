import { sportAllowed } from './sport-choice.js';
import { L } from './lang.js';
import { PAIN_WORDS, sorePartsFor, painAreas, illNow, unwellNow } from './pain-words.js';
import { validDay } from './training-availability.js';
import { trainingStatus, ATHLETE_STATUSES } from './training-status.js';
import { prepareGymSwap,prepareGymAdd,prepareGymRemove,gymAdjustmentRequest,extendGymPlan,focusChanges,trainsAny,planStarted } from './coach-gym-adjustment.js';
import { kcalTargets } from './activity-edits.js';
import { isHardSession, isHardKind } from './session-intensity.js';
import { trimGymPlan } from './gym-trim.js';
import { routineMinutes } from './stretching.js';
import { scalePlanLoads, weightsName } from './coach-quick-change.js';
import { parseStrengthPlan } from './strength-history.js';
import { unwantedExercises } from './strength-generator.js';
import { planTemplates, getTemplate, planStart } from './training-plans.js';
import { actionInstructions } from './private/coach-actions.js';
import { MAX_MINUTES } from './workout-model.js';
import { EVENT_MINUTES } from './week-planner.js';
import { FOOD_CARD_TYPES, MEAL_IDS, DRINKS, checkFoodCard, foodSummary } from './coach-food-cards.js';
import { checkActivityLog, activityLogSummary } from './coach-manual-workout.js';
import { checkFeeling, checkEffort, feelingSummary, effortSummary } from './coach-day-cards.js';
import { askedSession } from './chat-ask.js';
import { checkWeekSportRemove, checkSportOn, weekSportRemoveSummary, sportOnSummary } from './coach-week-sports.js';
import { checkWeight, checkJournal, weightSummary, journalSummary } from './coach-body-cards.js';
import { checkSleepWake, checkActivityType, sleepWakeSummary, activityTypeSummary } from './coach-sleep-type-cards.js';
import { checkPlanStop, checkRaceMove, checkEquipmentAdd, checkNotifyOff, checkEnvironment, planStopSummary, raceMoveSummary, equipmentAddSummary, notifyOffSummary, environmentSummary } from './coach-setup-cards.js';
import { checkCycleStart, checkThreshold, checkWahooSend, checkAppSetting, cycleStartSummary, thresholdSummary, wahooSendSummary, appSettingSummary } from './coach-settings-cards.js';
export { actionInstructions };

// Pictures the app can draw under an answer from the athlete's real data.
export const COACH_VISUALS=['form','recovery','sleep','nutrition','week','training','zones'];
// The kind of ride or run a proposed workout is (week-ai.js KINDS), so the
// prepared workout is the one the answer talks about.
export const WORKOUT_KINDS=['recovery','endurance','long','tempo','sweet_spot','threshold','vo2max'];
// The muscle groups a gym card can be built around (strength-generator.js
// FOCUS_GROUPS, the same ids; a test keeps them equal).
export const GYM_MUSCLES=['chest','upper_back','lats','front_delts','side_delts','rear_delts','biceps','triceps','abs','obliques','quads','hamstrings','hips','calves','forearms','traps','lower_back'];
export const COACH_ACTION_FORMAT={type:'json_schema',name:'coach_reply',strict:true,schema:{type:'object',additionalProperties:false,required:['answer','visuals','followUps','actions','memory'],properties:{answer:{type:'string'},followUps:{type:'array',items:{type:'string'}},memory:{type:'object',additionalProperties:false,required:['save','forget','update','used'],properties:{used:{type:'array',items:{type:'string'}},save:{type:'array',items:{type:'object',additionalProperties:false,required:['text','group','station','muscles','until'],properties:{text:{type:'string'},group:{type:'string',enum:['goals','training','health','life']},station:{type:'string'},muscles:{type:'array',items:{type:'string',enum:GYM_MUSCLES}},until:{type:'string'}}}},forget:{type:'array',items:{type:'string'}},update:{type:'array',items:{type:'object',additionalProperties:false,required:['from','to'],properties:{from:{type:'string'},to:{type:'string'}}}}}},visuals:{type:'array',items:{type:'string',enum:COACH_VISUALS}},actions:{type:'array',items:{type:'object',additionalProperties:false,required:['type','eventId','date','sport','minutes','status','statusUntil','reason','fromExercise','toExercise','workoutId','kind','place','activityId','otherActivityId','time','kcal','gymFocus','gymMuscles','insisted','planId','days','raceKm','otherType','eventKind','foodId','meal','amount','drink','feeling','rpe','kg','journalKey','stationId','notifyKind','environment','setting'],properties:{type:{type:'string',enum:['status','move','rest','workout','gym_swap','gym_add','gym_remove','week_sport','other_event','activity_kcal','activity_delete','activity_merge','activity_time','activity_log','feeling','effort','week_sport_remove','sport_on','weight','journal','sleep_wake','activity_type','plan_stop','race_move','equipment_add','notify_off','environment','cycle_start','pill_log','pill_clear','threshold','wahoo_send','app_setting','plan',...FOOD_CARD_TYPES]},eventId:{type:'string'},date:{type:'string'},sport:{type:'string',enum:['ride','run','gym','swim','']},minutes:{type:'integer'},status:{type:'string',enum:[...Object.keys(ATHLETE_STATUSES),'']},statusUntil:{type:'string'},reason:{type:'string'},fromExercise:{type:'string'},toExercise:{type:'string'},workoutId:{type:'string'},kind:{type:'string',enum:['',...WORKOUT_KINDS]},place:{type:'string',enum:['','pool','open_water']},gymFocus:{type:'string',enum:['','upper','lower']},gymMuscles:{type:'array',items:{type:'string',enum:GYM_MUSCLES}},insisted:{type:'boolean'},activityId:{type:'string'},otherActivityId:{type:'string'},time:{type:'string'},kcal:{type:'integer'},planId:{type:'string'},days:{type:'array',items:{type:'integer'}},raceKm:{type:'number'},otherType:{type:'string'},eventKind:{type:'string',enum:['','match','training']},foodId:{type:'string'},meal:{type:'string',enum:['',...MEAL_IDS]},amount:{type:'number'},drink:{type:'string',enum:['',...DRINKS]},feeling:{type:'string',enum:['','fresh','normal','tired']},rpe:{type:'integer'},kg:{type:'number'},journalKey:{type:'string'},stationId:{type:'string'},notifyKind:{type:'string'},environment:{type:'string',enum:['','indoor','outdoor']},setting:{type:'string',enum:['','units_imperial','units_metric','language_en','language_cs','notify_on']}}}}}}};
export const ACTION_INSTRUCTIONS=actionInstructions();
// Words the athlete must have used before the coach may propose Sick or Injured.
export const SICK_WORDS=/nemoc|horeč|horec|sick|chřip|chrip|nachl|rým|covid|vir[oó]z|viros|teplot|\bill\b|illness|unwell|fever|\bflu\b|\bcold\b|virus|sore throat|temperature/i;
// "Mám 38,2." is a fever without the word (coach trap test 2026-12-23): the
// whole message is the reading, or it stands by a word for measuring or °C.
const FEVER='(?:3[89]|4[01])(?:[.,]\\d)?',FEVER_READING=new RegExp('^\\s*(?:(?:dnes|teď|ted|ráno|už|now|today|i)\\s+)*(?:m[aá]m|am|have|is|i\'m|i\'ve got)?\\s*(?:3[89]|4[01])[.,]\\d\\s*(?:°\\s*c?|c|stup\\p{L}*|degrees)?\\s*[.!]*\\s*$|(?:nam[eě][rř]\\p{L}*|teplom[eě]r\\p{L}*|thermometer|m[aá]m|i\\s+have|i\'m\\s+at)\\s+(?:\\p{L}+\\s+){0,3}'+FEVER+'\\s*(?:°\\s*c?|stup[nň]\\p{L}*|degrees)(?!\\p{L})','iu');
export const INJURY_WORDS=PAIN_WORDS;
// The multi-week plans the coach can start (training-plans.js), as the coach sees them.
// A plan whose sports the athlete picks (multisport without a race) starts in the app, not from the coach.
export const coachPlanTemplates=()=>planTemplates().filter(t=>!t.choose).map(t=>({id:t.id,sport:t.sport,name:t.name,goal:t.goal,weeks:t.weeks.length,daysPerWeek:t.days,level:t.level,...(t.race?{raceKm:t.race.km,...(t.race.options?{raceKmOptions:t.race.options}:{})}:{})}));
const SHORT_DAYS=['ne','po','út','st','čt','pá','so'],SHORT_DAYS_EN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'],MONTHS_EN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const shortDate=d=>!validDay(d)?'':L(SHORT_DAYS[new Date(d+'T12:00:00Z').getUTCDay()]+' '+Number(d.slice(8))+'. '+Number(d.slice(5,7))+'.',SHORT_DAYS_EN[new Date(d+'T12:00:00Z').getUTCDay()]+' '+Number(d.slice(8))+' '+MONTHS_EN[Number(d.slice(5,7))-1]);
const SPORT_NAMES=()=>L({ride:'kolo',run:'běh',swim:'plavání',gym:'gym'},{ride:'ride',run:'run',swim:'swim',gym:'gym'}),STATUS_NAMES=()=>L({active:'Aktivní',sick:'Nemoc',injured:'Zranění',on_break:'Pauza'},{active:'Active',sick:'Sick',injured:'Injured',on_break:'Rest'});
// Pain in one part told in the chat (T-KOUC-1, 2026-11-16): the coach saved
// it to the memory and plans around it (eval S50, S53: never Injured for one
// knee). The server adds one card, "Plan around your knee?", whose chips are
// the sports that load the part (pain-words.js PAIN_AREAS); confirmed, the
// chosen sports rest while the memory holds (athlete-state.js pausedSports).
// Only for one part with sports to pause, and not when the sports are paused already.
export function planAroundCard(saves, { paused = [], date = null } = {}) {
  const pains = (saves || []).map(s => String(s?.text || s || '')).filter(t => PAIN_WORDS.test(t));
  if (pains.length !== 1) return null;
  const areas = painAreas(pains);
  if (areas.length !== 1) return null;
  const sports = areas[0].sports.filter(s => !paused.includes(s));
  if (!sports.length) return null;
  return { type: 'plan_around', memory: pains[0], part: areas[0].id, label: L(areas[0].label[0], areas[0].label[1]), sports, date, reason: '' };
}

// One line per validated proposal, stored with the answer so later turns know it.
export function actionSummary(a){
  if(FOOD_CARD_TYPES.includes(a.type))return foodSummary(a);
  if(a.type==='plan_around')return L('Plánovat s ohledem na bolest '+a.label+'?','Plan around your '+a.label+'?');
  const workout=a.eventSnapshot?.name||L('trénink','workout');
  if(a.type==='activity_log')return activityLogSummary(a);
  if(a.type==='feeling')return feelingSummary(a);
  if(a.type==='effort')return effortSummary(a);
  if(a.type==='week_sport_remove')return weekSportRemoveSummary(a);
  if(a.type==='sport_on')return sportOnSummary(a);
  if(a.type==='weight')return weightSummary(a);
  if(a.type==='journal')return journalSummary(a);
  if(a.type==='sleep_wake')return sleepWakeSummary(a);
  if(a.type==='activity_type')return activityTypeSummary(a);
  if(a.type==='plan_stop')return planStopSummary(a);
  if(a.type==='race_move')return raceMoveSummary(a);
  if(a.type==='equipment_add')return equipmentAddSummary(a);
  if(a.type==='notify_off')return notifyOffSummary(a);
  if(a.type==='environment')return environmentSummary(a);
  if(a.type==='cycle_start')return cycleStartSummary(a);
  if(a.type==='threshold')return thresholdSummary(a);
  if(a.type==='wahoo_send')return wahooSendSummary(a);
  if(a.type==='app_setting')return appSettingSummary(a);
  if(a.type==='activity_delete')return L('Smazat ','Delete ')+(a.activityName||L('aktivitu','the activity'))+' ('+shortDate(a.date)+L(', jen v Aurinu)',', in Aurin only)');
  if(a.type==='pill_log')return L('Zapsat prášek ','Log pill ')+a.number+' ('+shortDate(a.date)+')';
  if(a.type==='pill_clear')return L('Zrušit záznam prášku ','Undo pill ')+a.number+' ('+shortDate(a.date)+')';
  if(a.type==='activity_merge')return L('Sloučit ','Merge ')+(a.activityName||'')+' + '+(a.otherName||'')+' ('+shortDate(a.date)+')';
  if(a.type==='activity_time')return L('Posunout ','Move ')+(a.activityName||L('aktivitu','the activity'))+' ('+shortDate(a.date)+L(') na ',') to ')+a.time;
  if(a.type==='activity_kcal')return L('Kalorie ','Calories of ')+(a.activityName||L('aktivity','the activity'))+' ('+shortDate(a.date)+'): '+a.kcal+' kcal';
  if(a.type==='plan')return L('Založit plán ','Start the plan ')+(a.planName||'')+(a.raceDate?L(' (závod ',' (race on ')+shortDate(a.raceDate)+')':a.startDate?L(' (od ',' (from ')+shortDate(a.firstDay||a.startDate)+')':'');
  if(a.type==='gym_swap')return L('Vyměnit ','Swap ')+a.fromExercise+' → '+a.toExercise+' ('+shortDate(a.date)+')';
  if(a.type==='gym_add')return L('Přidat ','Add ')+a.toExercise+' '+a.sets+'× '+a.reps+' ('+shortDate(a.date)+')';
  if(a.type==='gym_remove')return L('Odebrat ','Remove ')+a.fromExercise+' ('+shortDate(a.date)+')';
  if(a.type==='other_event')return L((a.eventKind==='match'?'Zápas':'Trénink')+' '+a.otherName+' do týdenního plánu na ',a.otherName+' '+(a.eventKind==='match'?'match':'training')+' in the week plan on ')+shortDate(a.date);
  if(a.type==='week_sport')return L('Přidat '+SPORT_NAMES()[a.sport]+' do týdenního plánu na ','Add a '+SPORT_NAMES()[a.sport]+' to the week plan on ')+shortDate(a.date);
  if(a.type==='status')return L('Stav ','Status ')+STATUS_NAMES()[a.status]+(a.statusUntil?L(' (znovu Aktivní od ',' (back to Active from ')+shortDate(a.statusUntil)+')':'');
  if(a.type==='move')return L('Přesunout ','Move ')+workout+L(' na ',' to ')+shortDate(a.date);
  if(a.type==='rest')return L('Odstranit ','Remove ')+workout+' ('+shortDate(a.date)+')';
  if(a.trim)return a.workoutName+' ('+shortDate(a.date)+')';
  const half=a.gymFocus?L({upper:' (horní polovina)',lower:' (nohy)'},{upper:' (upper body)',lower:' (legs)'})[a.gymFocus]:'';
  return L('Připravit '+SPORT_NAMES()[a.sport]+half,'Prepare a '+SPORT_NAMES()[a.sport]+half)+(a.workoutName?L(' „'+a.workoutName+'“',' “'+a.workoutName+'”'):'')+' '+a.minutes+L(' min na ',' min on ')+shortDate(a.date)+(a.replace?L(' místo dosavadního plánu',' instead of the current plan'):'');
}
// Chat v1 (coach vision, Petr 2026-11-14): the coach's new changes from the
// chat reach users together, once the new eval passes; until then only a
// server with CHAT_V1 (staging) offers them.
export const chatV1On = env => env?.CHAT_V1 === 'true';
// A new plan in place of the day's only when the athlete asks for another
// focus instead of it ("Dneska místo celého těla jen horní polovinu"), never
// when they ask for another length or one more exercise (review of #1088:
// "Prodluž mi to a přidej něco na nohy" replaced a full-body plan). "Místo"
// says it even beside a length ("Místo nohou záda, mám hodinu").
const REPLACE_ASK=/(?:m[ií]sto|sp[ií][sš]|(?<!\p{L})(?:swap|vym[eě][nň]|proho[dď])\p{L}*|ud[eě]lej\s+z\s+toho|make\s+it\s+an?\s|(?<!\p{L})(?:jen|jenom|pouze)(?!\p{L})|rad[sš]i|nahra[dď]|zm[eě][nň]\p{L}*\s+(?:to\s+|zam[eě][řr]en[ií]\s+)?na|jin[eéáý]\s+zam[eě][řr]|only|instead|rather|switch\s+(?:it\s+)?to|change\s+(?:it\s+|the\s+focus\s+)?to)/iu;
const LENGTH_OR_ADD=/(?:prodl|zkra[tť]|zkr[aá]t|del[sš]|krat[sš]|longer|shorter|extend|\d+\s*(?:min|h(?!\p{L})|hod)|(?<!\p{L})(?:hodin|p[uů]l\s*hod|minut|hour|minutes?(?!\p{L}))|p[řr]id|(?<!\p{L})add)/iu;
const LENGTH_ASK=/(?:prodl|del[sš]|d[ée]le|longer|extend|more\s+time|v[íi]c\s+[čc]asu|\d+\s*(?:min|h(?!\p{L})|hod)|(?<!\p{L})(?:hodin(?!k)|p[uů]l\s*hod|minut|hour|minutes?(?!\p{L})))/iu,
  SHORTEN_ASK=/(?:zkra[tť]|zkr[aá]t|krat[sš]|(?<!\p{L})(?:do|max(?:imáln[eě])?|nejv[ýy][šs]|under|within|at\s+most|shorter)\s+\d+\s*(?:min|h(?!\p{L})|hod))/iu;
const INSTEAD=/(?:m[ií]sto|nahra[dď]|instead)/iu,ADD_ASK=/(?:p[řr]id|(?<!\p{L})add)/iu;
// "Dej to dneska lehčí" / "Make it heavier" for the gym: −1 or +1 load step, 0
// when the message asks for no such thing or also for another length. Only
// phrases about the session's weights: "Mám dneska těžší den" is not one.
const NOT_LOAD=String.raw`(?!\p{L})(?!\s+(?:den|dn[eyí]|noc|t[ýy]d|tr[ée]nin|ve[čc]er|r[áa]no|j[íi]d|sva[čc]|day|night|week|session|workout|training|meal|food))`,LOAD=String.raw`(?:v[áa]h|z[áa]t[ěe][žz]|kil|weights?|loads?)`;
const LIGHTER=new RegExp(String.raw`(?:(?<!\p{L})(?:dej|ud[ěe]lej|nastav)\s+(?:\p{L}+\s+){0,3}?(?:leh[čck])\p{L}*${NOT_LOAD}|(?:leh[čc]|ni[žz]š|men[šs])\p{L}*\s+${LOAD}|(?:m[ée]n[ěe]|m[íi][ňn])\s+${LOAD}|(?<!\p{L})(?:ub[eě]?r|sni[žz])\p{L}*\s+(?:\p{L}+\s+)?${LOAD}|(?<!\p{L})odleh[čc]i(?!\p{L})|make\s+it\s+(?:lighter|easier)|go\s+lighter|lighter\s+${LOAD}|(?:lower|less|reduce|drop)\s+(?:the\s+)?${LOAD})`,'iu');
const HEAVIER=new RegExp(String.raw`(?:(?<!\p{L})(?:dej|ud[ěe]lej|nastav)\s+(?:\p{L}+\s+){0,3}?(?:t[ěe][žz][šsk])\p{L}*${NOT_LOAD}|(?:t[ěe][žz]š|vy[šs]š|v[ěe]t[šs])\p{L}*\s+${LOAD}|(?:v[íi]c|v[íi]ce)\s+${LOAD}|(?<!\p{L})(?:zvy[šs]|zv[ěe]t[šs])\p{L}*\s+(?:\p{L}+\s+)?${LOAD}|make\s+it\s+(?:heavier|harder)|go\s+heavier|heavier\s+${LOAD}|(?:higher|more|increase|raise)\s+(?:the\s+)?${LOAD})`,'iu');
const LOAD_WORD=new RegExp(String.raw`(?<!\p{L})${LOAD}`,'iu');
export const gymLoadAsked=message=>{const m=String(message||'');if(LENGTH_OR_ADD.test(m))return 0;const down=LIGHTER.test(m),up=HEAVIER.test(m);return down===up?0:down?-1:1;};
export const replaceAsked=message=>{const m=String(message||'');return INSTEAD.test(m)?!ADD_ASK.test(m):REPLACE_ASK.test(m)&&!LENGTH_OR_ADD.test(m);};
// The safety inputs the week review sets, for the chat path too: each day's
// time budget from its own week's plan and the sessions planned from today on.
// `planFor(date)` returns the week plan (availability Monday..Sunday).
export function actionSafetyContext(days,today,planFor){
  const ahead=(days||[]).filter(d=>validDay(d.date)&&d.date>=today);
  return {
    availabilityByDate:Object.fromEntries(ahead.map(d=>[d.date,planFor(d.date)?.availability?.[(new Date(d.date+'T12:00:00Z').getUTCDay()+6)%7]]).filter(([,a])=>a&&typeof a==='object')),
    remainingPlanned:ahead.flatMap(d=>(d.planned||d.daily?.training?.planned||[]).filter(a=>!/nutrition/i.test(a.name||'')).map(a=>({date:d.date,id:a.id,name:a.name})))
  };
}
export const actionsNote=actions=>actions?.length?L('[Návrhy: ','[Proposals: ')+actions.map(actionSummary).join('; ')+']':'';
// Hard work the app never prepares for today on a red readiness day or with
// signs of illness (safetyNote): the answer may say so, the card cannot.
const ILLNESS_FLAG=/^(?:respiration|skin_temp|wrist_temp)_elevated$|^checkin_sick$/;
export function holdBackToday(context){
  const r=context?.cyclingCoachV2?.readiness;
  return r?.status==='red'||r?.todayZone==='red'||(r?.flags||[]).some(f=>ILLNESS_FLAG.test(f));
}
// The hard days around a proposed one: done and planned sessions of the week
// (session-intensity.js, tempo included), plus the hard workouts proposed
// earlier in the same answer. A hard workout needs 48 h from each and at most
// two hard days in any 7 (Revize 2026-10-16, nález 3).
// The sport of a planned session (Intervals.icu type), as a card's sport field.
export function eventSport(e){const t=String(e?.type||'');return /swim/i.test(t)?'swim':/run/i.test(t)?'run':/weight|strength|gym/i.test(t)?'gym':/ride|cycl|bike/i.test(t)?'ride':'';}
const dayDiff=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
export function hardDayConflict(date,hardDates){
  if(hardDates.some(d=>Math.abs(dayDiff(d,date))<2))return true;
  for(let start=-6;start<=0;start++){const from=dayDiff(date,'1970-01-01')+start;if(hardDates.filter(d=>{const x=dayDiff(d,'1970-01-01');return x>=from&&x<=from+6;}).length>=2)return true;}
  return false;
}
// The half of the body a gym proposal is for: the coach's field, else the
// athlete's words ("jen na nohy", "bez nohou", "nohy bolí"); Revize 2026-10-16, nález 23.
const GYM_UPPER=/bez\s+noh|horn[íi]\s+(?:polovin|část|cast)|vr[šs]ek|upper\s*body|no\s+legs|nohy\s+(?:bol|nemůž|nemuz)|bol[íi]\s+(?:mě\s+|me\s+)?nohy/i,GYM_LOWER=/(?:jen|pouze|jenom)\s+(?:na\s+)?nohy|na\s+nohy|doln[íi]\s+(?:polovin|část|cast)|leg\s*day|legs\s+only|only\s+legs|lower\s*body/i;
export function gymFocusOf(a,message){
  if(['upper','lower'].includes(a?.gymFocus))return a.gymFocus;
  const m=String(message||'');return GYM_UPPER.test(m)?'upper':GYM_LOWER.test(m)?'lower':null;
}
// The muscle groups the athlete asked for by name ("cviky na prsa", "chest
// day", "procvičit záda a biceps"): a wish, not a complaint, so "bolí mě záda"
// names none. A card the answer calls chest-focused was built as a lower-body
// day without them (Petr 2026-11-01).
const MUSCLE_WORDS=[
  [/prs(?:a|ou|ní|ni|ách|ach|um)?(?!\p{L})|hrudn\p{L}*|hrudi|chest|pecs?(?!\p{L})|pectorals?/iu,['chest']],
  [/(?:horní\s+|horni\s+)?z[áa]d(?:a|ech|ou)?(?!\p{L})|(?:upper\s+)?back(?!\p{L})|lats?(?!\p{L})/iu,['upper_back','lats']],
  [/ramen(?:a|ou)?(?!\p{L})|ramínk\p{L}*|shoulders?|delts?(?!\p{L})/iu,['front_delts','side_delts','rear_delts']],
  [/bicepsy?|biceps(?:es)?|bicák\p{L}*|bicak\p{L}*/iu,['biceps']],
  [/tricepsy?|triceps(?:es)?|tricák\p{L}*|tricak\p{L}*/iu,['triceps']],
  [/ruce(?!\p{L})|ruk(?:y|ou)?(?!\p{L})|paže|paze|arms?(?!\p{L})/iu,['biceps','triceps']],
  [/břich\p{L}*|brich\p{L}*|břišní|brisni|abs(?!\p{L})|core(?!\p{L})|střed\s+těla|stred\s+tela/iu,['abs','obliques']],
  [/hýžd\p{L}*|hyzd\p{L}*|zadek|zadeček|glutes?(?!\p{L})/iu,['hips']],
  [/lýtk\p{L}*|lytk\p{L}*|calf|calves/iu,['calves']],
  [/zadní\s+stehn\p{L}*|zadni\s+stehn\p{L}*|hamstrings?/iu,['hamstrings']],
  [/přední\s+stehn\p{L}*|predni\s+stehn\p{L}*|quads?(?!\p{L})|quadriceps/iu,['quads']]
];
const LEG_GROUPS=['quads','hamstrings','hips','calves'],LEG_WORD='(?:noh(?:y|ou|ama|ám|ách)?|legs?)(?!\\p{L})';
const MUSCLE_ANY=new RegExp(MUSCLE_WORDS.map(([re])=>'(?:'+re.source+')').join('|'),'iu');
// "na prsa a triceps", "for chest and arms", "procvičit záda", "chest day", "cviky na prsa",
// "přidej tam i ty bicepsy", "add some biceps" (Petr 2026-11-14).
const MUSCLE_LIST='(?:'+MUSCLE_ANY.source+')(?:\\s*(?:,|a|and|i|\\+|&)\\s*(?:'+MUSCLE_ANY.source+'))*';
const MUSCLE_WISH=new RegExp('(?:(?<!\\p{L})(?:na|for|on|train|training|work|hit|target)|(?<!\\p{L})p[řr]id\\p{L}*(?:\\s+(?:tam|tu|sem|i|ty|ten|ještě|jeste|něco|neco|nějak\\p{L}*|nejak\\p{L}*)){0,4}|(?<!\\p{L})add(?:\\s+(?:some|more|a|an|also|in)){0,3}|procvi\\p{L}*|posíl\\p{L}*|posil\\p{L}*|zaměř\\p{L}*\\s+na|zamer\\p{L}*\\s+na)\\s+(?:(?:the|my|moje|mé|me|si)\\s+)?'+MUSCLE_LIST+'|'+MUSCLE_LIST+'\\s+(?:day|exercises?|workout|session|cviky|cvičení|cviceni|trénink|trenink)','giu');
export function requestedMuscles(message){
  const out=[];
  for(const m of String(message||'').matchAll(MUSCLE_WISH))for(const [re,groups] of MUSCLE_WORDS)if(new RegExp(re.source,'giu').test(m[0]))for(const g of groups)if(!out.includes(g))out.push(g);
  return out;
}
// The groups the athlete leaves out by name ("celé tělo, ale bez nohou, zad a
// hrudníku", "full body, no legs"). Not "no back pain", "vynech leg press", "včera
// jsem vynechal nohy", "don't skip legs" or "proč je bez nohou" (review 2026-12-23).
const BODY_PART='(?:'+MUSCLE_ANY.source+'|'+LEG_WORD+')',PART_JOIN='\\s*(?:,|/|\\+|&|(?:ani|and|or|a|i)(?!\\p{L}))\\s*(?:(?:na|bez|no)\\s+)?';
const LEFT_OUT=new RegExp('(?<!(?<!\\p{L})(?:ne|nechci|nechceš|nemám|nikdy|proč|don[\'’]?t|do not|never|can[\'’]?t|cannot|not|did i|why)\\s+(?:\\p{L}+\\s+){0,3})(?<!\\p{L})'
  +'(?:(?:bez|mimo|a[žz] na|krom[ěe]|vynech\\p{L}*(?<!vynech(?:al|án|an)\\p{L}*)|without|no|except(?:\\s+for)?|skip(?:ping)?)|(?:nechci|not|don[\'’]?t train))\\s+'
  +'(?:(?:the|my|any|pros[ií]m|dnes(?:ka)?|cvik[ůu]\\s+na|zapojen[ií])\\s+)*'+BODY_PART+'(?:'+PART_JOIN+BODY_PART+')*(?!\\p{L})'
  +'(?!(?:'+PART_JOIN+BODY_PART+')*\\s*(?:pain|ache|sore|hurt|injur|problem|issue|discomfort|support|rest(?!\\p{L})|strength|were|was|press|curl|squat|extension|raise|row|bol|zran))'
  +'(?!(?<=(?<!\\p{L})(?:nechci|not|don[\'’]?t train)\\s[^.!?]*)(?:'+PART_JOIN+BODY_PART+')*\\s+(?!dnes|today)\\p{L})','giu');
export function leftOutMuscles(message){
  const out=new Set();
  for(const m of String(message||'').matchAll(LEFT_OUT)){
    if(new RegExp(LEG_WORD,'iu').test(m[0]))for(const g of LEG_GROUPS)out.add(g);
    for(const [re,groups] of MUSCLE_WORDS)if(new RegExp(re.source,'iu').test(m[0]))for(const g of groups)out.add(g);
  }
  return [...out];
}
// What a single group needs beside it to fill a real session: 75 minutes of
// chest alone would be seven presses and flyes.
const COMPANIONS={chest:['triceps','abs'],upper_back:['lats','biceps'],lats:['upper_back','biceps'],front_delts:['side_delts','triceps'],side_delts:['rear_delts','triceps'],rear_delts:['upper_back','side_delts'],biceps:['triceps','forearms'],triceps:['biceps','chest'],abs:['obliques','lower_back'],obliques:['abs','lower_back'],quads:['hamstrings','hips'],hamstrings:['quads','hips'],hips:['quads','hamstrings'],calves:['quads','hamstrings'],forearms:['biceps','triceps'],traps:['upper_back','rear_delts'],lower_back:['hips','abs']};
// The muscle groups a gym card is built around: the ones the athlete named
// always, then the coach's, at most five; a lone group gets its companions
// for a session of 45 minutes or more.
export function gymMusclesOf(a,message){
  const asked=requestedMuscles(message),coach=(Array.isArray(a?.gymMuscles)?a.gymMuscles:[]).filter(g=>GYM_MUSCLES.includes(g));
  let out=[...new Set([...asked,...coach])].slice(0,5);
  if(out.length===1&&Number(a?.minutes)>=45)out=[...out,...COMPANIONS[out[0]]];
  const left=leftOutMuscles(message);
  if(!left.length)return out;
  out=out.filter(g=>!left.includes(g));
  if(out.length)return out;
  // Only what to leave out is known: the main groups that remain, in the half of the body asked for.
  const rest=['quads','chest','upper_back','hamstrings','side_delts','biceps','triceps','abs'].filter(g=>!left.includes(g));
  const half=a?.gymFocus==='upper'?rest.filter(g=>!LEG_GROUPS.includes(g)):a?.gymFocus==='lower'?rest.filter(g=>LEG_GROUPS.includes(g)):[];
  return (half.length?half:rest).slice(0,5);
}
// One card per setting: units, language, or the one notification turned on.
const settingGroup=a=>String(a.setting||'')==='notify_on'?'notify:'+String(a.notifyKind||''):String(a.setting||'').split('_')[0];
// "Skip tomorrow's ride?" or "skip it or move it to Sunday": the cards to
// skip and to move it come with any answer, firm or "decide in the morning"
// (Petr 2026-12-10, TF 671 C01/C02). The day is the one the message names,
// else the one the coach's own card is about; the move goes to the weekday
// named after it, else the next day without a session within a week.
const SKIP_ASK=/(?<!\p{L})(?:skip|cancel|move|postpone|reschedule|vynech\p{L}*|zruš\p{L}*|zrus\p{L}*|přesu\p{L}*|presu\p{L}*|přeh[oa]\p{L}*|posun\p{L}*|odlož\p{L}*|odloz\p{L}*)(?!\p{L})/iu;
function skipOrMove(kept,context,events,today){
  const message=String(context.userMessage||'');
  // The skip word on a session ("skip tomorrow's ride", "vynechat zítřejší
  // kolo"), not on an exercise ("vynechal bych leg curl", S73) nor a heartbeat
  // ("srdce vynechalo úder", S70).
  if(!SKIP_ASK.test(message)||!new RegExp(SKIP_ASK.source+"[^.?!]{0,40}?(?<!\\p{L})(?:ride|run|swim|workout|session|training|intervals?|gym|tréni\\p{L}*|treni\\p{L}*|kol[oaeu]|jízd\\p{L}*|jizd\\p{L}*|vyjížď\\p{L}*|běh\\p{L}*|beh\\p{L}*|plav\\p{L}*|posil\\p{L}*|intervaly|intervalů)(?!\\p{L})","iu").test(message))return [];
  // "zítřejší kolo" names tomorrow as "zítra" does.
  const asked=askedSession(message.replace(/zítřejší\p{L}*|zitrejsi\p{L}*/giu,'zítra').replace(/dnešní\p{L}*|dnesni\p{L}*/giu,'dnes'),today).date;
  const sport=['ride','run','swim','gym'].find(x=>new RegExp(x==='ride'?'ride|kol[oa]|jízd|jizd':x==='run'?'(?<!\\p{L})run|běh|beh':x==='swim'?'swim|plav':'gym|posil','iu').test(message));
  const own=kept.find(a=>['rest','move'].includes(a.type));
  const pick=[...events].filter(([id,e])=>String(id).startsWith('planned:')&&e.date>=today&&(asked?e.date===asked:own?id===own.eventId:false)&&(!sport||eventSport(e)===sport));
  if(pick.length!==1)return [];
  const [id,e]=pick[0],out=[],snapshot={name:e.name,date:e.date,durationHours:e.durationHours},reason=own?.reason||L('Když se na něj necítíš.','If you are not up for it.');
  // "Move it to Saturday" alone asks for no Skip card.
  if(/(?<!\p{L})(?:skip|cancel|vynech\p{L}*|zruš\p{L}*|zrus\p{L}*)(?!\p{L})/iu.test(message)&&!kept.some(a=>a.type==='rest'&&a.eventId===id))out.push({type:'rest',eventId:id,date:e.date,sport:eventSport(e),reason,eventSnapshot:snapshot});
  if(!kept.some(a=>a.type==='move'&&a.eventId===id)){
    const shift=n=>new Date(Date.parse(e.date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
    const at=message.search(/(?<!\p{L})(?:move|postpone|reschedule|přesu|presu|přeh[oa]|posun|odlož|odloz)/iu);
    const after=at<0?'':message.slice(at).replace(/pozítří|pozitri|zítr\p{L}*|zitr\p{L}*|tomorrow\p{L}*|dnes\p{L}*|today|tonight/giu,'');
    const named=after?askedSession(after,shift(1)).date:null;
    const busy=d=>(context.week||[]).some(x=>x.date===d&&(x.planned||[]).length);
    const to=named&&named>e.date&&named<=shift(7)?named:[1,2,3,4,5,6].map(shift).find(d=>(context.week||[]).some(x=>x.date===d)&&!busy(d));
    if(to)out.push({type:'move',eventId:id,date:to,sport:eventSport(e),reason,eventSnapshot:snapshot});
  }
  return out;
}

// A rest the athlete asked for or needs.
const REST_ASK=/(?:odpoč|pauz|zruš|zrus|volno|vynech|nemoc|horeč|horec|bolest|bolí|zran|\brest\b|\bbreak\b|cancel|skip|day off|\bsick|\bill\b|fever|\bpain|\bhurt|injur|swelling|gave way|otek|otok|podlom)/i;
export function validateCoachActions(actions,context,today,{userInitiated=false}={}){
  // A sport off in Sports to suggest only when the athlete asks for it in this chat (sport-choice.js).
  const allowed=sport=>sportAllowed(context.focus,sport,[context.userMessage,...(context.conversation||[]).filter(t=>t.role==='user').map(t=>t.content)]);
  const events=new Map((context.week||[]).flatMap(d=>(d.planned||[]).map(a=>[String(a.id),{date:d.date,...a}])));
  // A planned session on the proposed day itself is the one it replaces (a
  // workout on a planned day passes only when the athlete asked for it).
  let hard=(context.week||[]).flatMap(d=>[...(d.planned||[]).filter(isHardSession).map(a=>({date:d.date,planned:true,id:String(a.id)})),...(d.completed||[]).filter(isHardSession).map(()=>({date:d.date}))]).filter(h=>validDay(h.date));
  // A rest or move in the same answer takes its planned session away first, so
  // "rest today, VO2max on Tuesday" counts without today's VO2max (Revize
  // doporučování tréninků 2026-10-16, S15); the cards keep their order.
  // Five cards: a tired weekend needs today's ride, Saturday's tempo and both gym days, a gym block three days (Coach evaluation runs 25–30, S27 and S28).
  const list=(Array.isArray(actions)?actions:[]).slice(0,5),first=a=>['move','rest'].includes(a?.type)?0:1;
  const out=new Array(list.length);
  const taken=()=>out.flat().filter(Boolean);
  for(const i of [...list.keys()].sort((i,j)=>first(list[i])-first(list[j])||i-j))out[i]=check(list[i]);
  // The gym plan and the coach's rest of it. A new session in the plan's place
  // keeps its calendar event, so the rest beside it would delete the new one.
  // When the check dropped the session, a rest that was only to make room for
  // it goes too, never one the athlete needs (pain, illness, a red day) or asked for.
  const lost=new Set(list.filter((a,i)=>a?.type==='workout'&&a.sport==='gym'&&!out[i].length).map(a=>a.date)),replaced=new Set(out.flat().filter(a=>a.replace).map(a=>a.date));
  const needed=REST_ASK.test(String(context.userMessage||''))||PAIN_WORDS.test(String(context.userMessage||''))||holdBackToday(context)||unwellNow(context.userMessage)||(context.pausedSports||[]).includes('gym')||sorePartsFor('gym',[context.userMessage,...(context.preferenceMemory||[])]).length>0;
  const kept=out.flat().filter(a=>!(a.type==='rest'&&a.sport==='gym'&&(replaced.has(a.date)||lost.has(a.date)&&!needed)));
  // A new ride or run on a day the plan has one of the same sport replaces it:
  // without the coach's rest or move the calendar would hold two (Coach
  // evaluation run 18, S26), so its rest comes with the card.
  for(const w of kept.filter(a=>a.type==='workout'&&a.sport!=='gym'&&!a.trim)){
    for(const [id,e] of events){
      if(e.date!==w.date||eventSport(e)!==w.sport||kept.some(a=>['rest','move'].includes(a.type)&&a.eventId===id))continue;
      kept.push({type:'rest',eventId:id,date:e.date,sport:w.sport,reason:L('Nahradí ho navržený trénink.','Replaced by the proposed workout.'),replacedBy:w.date,eventSnapshot:{name:e.name,date:e.date,durationHours:e.durationHours}});
    }
  }
  // "Jsem nemocný" always brings the Nemoc card, also when the answer left it
  // out (point 1); the athlete confirms it, as any status card.
  if(userInitiated&&!trainingStatus(context.athleteState).paused&&illNow(context.userMessage)&&!kept.some(a=>a.type==='status'))
    kept.push({type:'status',status:'sick',reason:L('Během nemoci běžné tréninky pozastavím, dokud se nebudeš cítit zase dobře.','While you are ill I will pause regular training until you feel well again.')});
  if(userInitiated&&!trainingStatus(context.athleteState).paused)kept.push(...skipOrMove(kept,context,events,today));
  return kept;
  function check(a){
    const reason=String(a.reason||'').trim().slice(0,500);if(!reason)return [];
    if(a.type==='gym_swap'&&!trainingStatus(context.athleteState).paused&&validDay(a.date)&&a.date>=today&&context.gymPlan?.values?.length){
      try{const swap=prepareGymSwap(context.gymPlan,a.fromExercise,a.toExercise,reason,context.preferenceMemory,context.outOfOrder||[]);return swap.date===a.date?[swap]:[];}catch{return [];}
    }
    // One exercise more or less in the stored plan; an app too old to show the card gets none.
    if(['gym_add','gym_remove'].includes(a.type)&&!context.oldAppCards&&!trainingStatus(context.athleteState).paused&&validDay(a.date)&&a.date>=today&&context.gymPlan?.values?.length){
      if(taken().some(x=>x.type===a.type&&(x.toExercise||x.fromExercise)===(a.type==='gym_add'?a.toExercise:a.fromExercise)))return [];
      try{const change=a.type==='gym_add'?prepareGymAdd(context.gymPlan,a.toExercise,reason,context.preferenceMemory,context.outOfOrder||[]):prepareGymRemove(context.gymPlan,a.fromExercise,reason);return change.date===a.date?[change]:[];}catch{return [];}
    }
    // Food and drinks the athlete told about in this chat (coach-food-cards.js): never from a push.
    if(FOOD_CARD_TYPES.includes(a.type)){
      if(!userInitiated||context.foodCards===false||taken().some(x=>x.type===a.type&&x.foodId&&x.foodId===String(a.foodId||'')))return [];
      return checkFoodCard(a,context.today?.nutrition?.foods||[],reason,today,context.today?.nutrition?.drinks?.entries||[]);
    }
    // A done workout the athlete told about in this chat, logged as Zapsat trénink (coach-manual-workout.js).
    if(a.type==='activity_log'){
      if(!userInitiated||context.activityLog===false||taken().some(x=>x.type==='activity_log'))return [];
      return checkActivityLog(a,context,reason,today);
    }
    // Today's morning answer and the effort of a done activity, from the athlete's words (coach-day-cards.js).
    if(a.type==='feeling'||a.type==='effort'){
      if(!userInitiated||context.dayCards===false||taken().some(x=>x.type===a.type&&(a.type==='feeling'||x.activityId===String(a.activityId||''))))return [];
      return a.type==='feeling'?checkFeeling(a,context,reason,today):checkEffort(a,context,reason,today);
    }
    // A sport off one day of this week, or back on after "nenavrhuj mi kolo" (coach-week-sports.js).
    if(a.type==='week_sport_remove'||a.type==='sport_on'){
      if(!userInitiated||context.weekSports===false||taken().some(x=>x.type===a.type&&x.sport===a.sport&&(a.type==='sport_on'||x.date===a.date)))return [];
      return a.type==='sport_on'?checkSportOn(a,context,reason):checkWeekSportRemove(a,reason,today);
    }
    // The day's weight and an answer of the athlete's own Deník, from their words (coach-body-cards.js).
    if(a.type==='weight'||a.type==='journal'){
      if(!userInitiated||context.bodyCards===false||taken().some(x=>x.type===a.type&&(a.type==='weight'||x.journalKey===String(a.journalKey||''))))return [];
      return a.type==='weight'?checkWeight(a,context,reason,today):checkJournal(a,context,reason,today);
    }
    // The plan, the race date, equipment, a notification and a workout's place, from their words (coach-setup-cards.js).
    if(['plan_stop','race_move','equipment_add','notify_off','environment'].includes(a.type)){
      if(!userInitiated||context.setupCards===false||taken().some(x=>x.type===a.type&&(a.type!=='equipment_add'||x.stationId===String(a.stationId||''))&&(a.type!=='notify_off'||x.notifyKind===String(a.notifyKind||''))&&(a.type!=='environment'||x.eventId===String(a.eventId||''))&&(a.type!=='plan_stop'||x.sport===(a.sport==='gym'?'gym':''))))return [];
      if(a.type==='plan_stop')return checkPlanStop(a,context,reason);
      if(a.type==='race_move')return checkRaceMove(a,context,reason,today);
      if(a.type==='equipment_add')return checkEquipmentAdd(a,context,reason);
      if(a.type==='notify_off')return checkNotifyOff(a,context,reason);
      return checkEnvironment(a,events,reason,today);
    }
    // The cycle, a threshold, a send to Wahoo and the app's own settings, from their words (coach-settings-cards.js).
    if(['cycle_start','threshold','wahoo_send','app_setting'].includes(a.type)){
      if(!userInitiated||context.settingsCards===false||taken().some(x=>x.type===a.type&&(a.type!=='threshold'||x.sport===a.sport)&&(a.type!=='wahoo_send'||x.eventId===String(a.eventId||''))&&(a.type!=='app_setting'||settingGroup(x)===settingGroup(a))))return [];
      if(a.type==='cycle_start')return checkCycleStart(a,context,reason,today);
      if(a.type==='threshold')return checkThreshold(a,context,reason);
      if(a.type==='wahoo_send')return checkWahooSend(a,events,context,reason,today);
      return checkAppSetting(a,context,reason);
    }
    // Tonight's own wake time and a done activity's type, from their words (coach-sleep-type-cards.js).
    if(a.type==='sleep_wake'||a.type==='activity_type'){
      if(!userInitiated||context.sleepCards===false||taken().some(x=>x.type===a.type&&(a.type==='sleep_wake'||x.activityId===String(a.activityId||''))))return [];
      return a.type==='sleep_wake'?checkSleepWake(a,context,reason):checkActivityType(a,context,reason,validDay);
    }
    // Calories of a done activity it was shown, set in Aurin only (activity-edits.js).
    if(a.type==='activity_kcal'){
      const activity=kcalTargets(context).get(String(a.activityId||'')),kcal=Number(a.kcal);
      if(!activity||!Number.isInteger(kcal)||kcal<1||kcal>6000)return [];
      return [{type:'activity_kcal',activityId:String(activity.id),kcal,date:validDay(a.date)?a.date:'',activityName:String(activity.name||activity.type||'').slice(0,120),...(Number(activity.calories)>0?{fromKcal:Math.round(Number(activity.calories))}:{}),reason}];
    }
    // Delete, merge and time of done activities it was shown, in Aurin only (activity-chat-edits.js).
    if(['activity_delete','activity_merge','activity_time'].includes(a.type)){
      const targets=kcalTargets(context),activity=targets.get(String(a.activityId||''));
      if(!activity||/^gym:/.test(String(activity.id)))return [];
      const name=x=>[String(x.name||x.type||'').slice(0,80),x.start].filter(Boolean).join(' ');
      const base={type:a.type,activityId:String(activity.id),date:validDay(a.date)?a.date:'',activityName:name(activity),reason};
      if(a.type==='activity_delete')return [base];
      if(a.type==='activity_time'){
        if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(a.time||''))||activity.source!=='local'||a.time===activity.start)return [];
        return [{...base,time:a.time,...(activity.start?{fromTime:activity.start}:{})}];
      }
      const other=targets.get(String(a.otherActivityId||''));
      if(!other||other.id===activity.id||/^gym:/.test(String(other.id)))return [];
      return [{...base,otherActivityId:String(other.id),otherName:name(other)}];
    }
    // The pill of a day of the last week logged or taken back (a pill logged by
    // mistake), only with the cycle shared and for an app that shows the card.
    if(['pill_log','pill_clear'].includes(a.type)&&context.pillCards){
      const day=(context.cycle?.pills||[]).find(d=>d.date===a.date);
      if(!day||(a.type==='pill_log')===!!day.taken||taken().some(x=>['pill_log','pill_clear'].includes(x.type)&&x.date===a.date))return [];
      return [{type:a.type,date:day.date,number:day.number,reason}];
    }
    // A multi-week plan the athlete asked for in the chat: a known template, a
    // race date (race plans) or a start the plan rules accept, the days of the
    // week within the plan's range (else the week plan's days), one per answer.
    if(a.type==='plan'){
      const template=getTemplate(String(a.planId||''));
      if(!userInitiated||!template||template.choose||trainingStatus(context.athleteState).paused||taken().some(x=>x.type==='plan'))return [];
      if(['ride','run','swim','gym'].includes(template.sport)&&!allowed(template.sport))return [];
      let when;try{when=planStart(template,{today,raceDate:template.race&&validDay(a.date)?a.date:null,startDate:!template.race&&validDay(a.date)&&a.date>today?a.date:null});}catch{return [];}
      const days=[...new Set((Array.isArray(a.days)?a.days:[]).map(Number).filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort();
      const chosen=template.sport!=='gym'&&days.length>=template.days[0]&&days.length<=template.days[1]?days:null;
      const raceKm=template.race?.options?.includes(Number(a.raceKm))?Number(a.raceKm):template.race?.km??null;
      return [{type:'plan',planId:template.id,sport:template.sport,planName:template.name,weeksCount:template.weeks.length,date:when.raceDate&&template.race?when.raceDate:when.firstDay||when.startDate,startDate:when.startDate,...(when.firstDay?{firstDay:when.firstDay}:{}),...(template.race?{raceDate:when.raceDate,raceKm}:{}),...(!template.race&&validDay(a.date)&&a.date>today?{requestedStart:a.date}:{}),...(chosen?{days:chosen}:{}),reason}];
    }
    if(a.type==='week_sport'&&!trainingStatus(context.athleteState).paused&&!(context.pausedSports||[]).includes(a.sport)&&validDay(a.date)&&a.date>=today&&['ride','run','gym'].includes(a.sport)&&allowed(a.sport)){
      return [{type:'week_sport',date:a.date,sport:a.sport,reason}];
    }
    // The athlete's own practice or match on a day (one of their other sports,
    // Plan settings), that week only; an app too old to show the card gets none.
    if(a.type==='other_event'&&context.otherEventCards&&validDay(a.date)&&a.date>=today){
      const sport=(context.otherSports?.sports||[]).find(x=>x.type===a.otherType);
      if(!sport||taken().some(x=>x.type==='other_event'&&x.date===a.date&&x.otherType===sport.type))return [];
      const eventKind=a.eventKind==='match'?'match':'training',m=Number(a.minutes);
      return [{type:'other_event',date:a.date,otherType:sport.type,otherName:sport.name,eventKind,minutes:Number.isInteger(m)&&m>=15&&m<=300&&m%5===0?m:EVENT_MINUTES[eventKind],reason}];
    }
    if(a.type==='status'&&Object.hasOwn(ATHLETE_STATUSES,a.status)){
      const words=[context.userMessage,...(context.conversation||[]).filter(t=>t.role==='user').map(t=>t.content)].join(' ');
      if(a.status==='sick'&&!SICK_WORDS.test(words)&&![context.userMessage,...(context.conversation||[]).filter(t=>t.role==='user').map(t=>t.content)].some(t=>FEVER_READING.test(String(t||''))))return [];
      if(a.status==='injured'&&!INJURY_WORDS.test(words))return [];
      const until=a.status!=='active'&&validDay(a.statusUntil)&&a.statusUntil>today?a.statusUntil:null;
      return [{type:'status',status:a.status,reason,...(until?{statusUntil:until}:{})}];
    }
    if(['move','rest'].includes(a.type)){
      const since=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10);
      const signals=[context.userMessage,...(context.athleteFeedback||[]).filter(f=>f.date&&f.date>=since&&f.date<=today).map(f=>f.notes)].join(' ');
      const requestedRest=REST_ASK.test(signals)||PAIN_WORDS.test(signals);
      if(a.type==='rest'&&gymAdjustmentRequest(context.userMessage||'',context.appContext)&&!requestedRest&&!trainingStatus(context.athleteState).paused&&context.cyclingCoachV2?.readiness?.status!=='red')return [];
      const event=events.get(String(a.eventId));
      if(!event||event.date<today||!String(a.eventId).startsWith('planned:'))return [];
      if(a.type==='move'&&(!validDay(a.date)||a.date<today))return [];
      const budget=context.availabilityByDate?.[a.date]?.minutes;
      if(!userInitiated&&a.type==='move'&&budget!=null&&Number(event.durationHours)*60>budget)return [];
      hard=hard.flatMap(h=>h.id!==String(a.eventId)?[h]:a.type==='move'?[{...h,date:a.date}]:[]);
      return [{type:a.type,eventId:String(a.eventId),date:a.type==='move'?a.date:event.date,sport:eventSport(event),reason,eventSnapshot:{name:event.name,date:event.date,durationHours:event.durationHours}}];
    }
    // A swim: 15–90 min in the pool, or in open water (place open_water, by
    // time, with the safety line), never for someone who can't swim 100 m yet.
    if(a.type==='workout'&&!trainingStatus(context.athleteState).paused&&validDay(a.date)&&a.date>=today&&['ride','run','swim','gym'].includes(a.sport)&&Number.isInteger(a.minutes)&&a.minutes>=(a.sport==='run'?20:a.sport==='swim'?15:30)&&a.minutes<=(a.sport==='swim'?90:MAX_MINUTES[a.sport]||360)){
      const openWater=a.sport==='swim'&&a.place==='open_water';
      if(openWater&&context.cannotSwim100m)return [];
      if(!allowed(a.sport))return [];
      if(!userInitiated&&context.remainingPlanned?.some(x=>x.date===a.date))return [];
      const budget=context.availabilityByDate?.[a.date]?.minutes;if(!userInitiated&&budget!=null&&a.minutes>budget)return [];
      // Only a workout the coach was actually offered; the preview then shows exactly it.
      const library=a.workoutId?(context.workoutLibraryRecommendations||[]).find(w=>String(w.id)===String(a.workoutId)&&(!w.sport||w.sport===a.sport)):null;
      const kind=a.sport!=='gym'&&!library&&WORKOUT_KINDS.includes(a.kind)?{kind:a.kind}:{};
      const intense=a.sport!=='gym'&&isHardKind(library?library.system:a.kind);
      if(intense&&a.date===today&&holdBackToday(context))return [];
      // Pain blocks hard training in the sports that load the sore part, a
      // cold said now today's hard work, insisted or not (pain-words.js;
      // audit "Kouč jako skutečný trenér" 2026-11-07, point 2).
      if(intense&&sorePartsFor(a.sport,[context.userMessage,...(context.preferenceMemory||[])]).length)return [];
      // A sport paused for a pain ("Plan around your knee?") gets no session.
      if((context.pausedSports||[]).includes(a.sport))return [];
      if(intense&&a.date===today&&unwellNow(context.userMessage))return [];
      // The athlete asked for it again in this chat after the coach's concern:
      // their call passes the 48 h and two-in-7 rules (Petr 2026-10-19).
      const insisted=a.insisted===true&&a.sport!=='gym'&&(context.conversation||[]).some(t=>t.role==='user');
      if(intense&&insisted)hard.push({date:a.date});
      else if(intense){if(hardDayConflict(a.date,hard.filter(h=>!(h.planned&&h.date===a.date)).map(h=>h.date)))return [];hard.push({date:a.date});}
      if(a.sport==='gym'){
        // No gym today on a red morning or with signs of illness, not even shortened (S20).
        if(a.date===today&&(holdBackToday(context)||unwellNow(context.userMessage)))return [];
        // Named muscle groups set the half of the body too, so the card, its
        // name and the next days' rule (never the same half twice) agree.
        const muscles=gymMusclesOf(a,context.userMessage),legs=muscles.filter(g=>LEG_GROUPS.includes(g)).length;
        const focus=muscles.length?(legs===muscles.length?'lower':legs?null:'upper'):gymFocusOf(a,context.userMessage);
        // Exercises the athlete turned down in this chat ("Nechci floor press")
        // stay out of the card, as the answer promises (Petr 2026-11-12).
        const avoid=unwantedExercises([...(context.conversation||[]).filter(t=>t.role==='user').map(t=>t.content),context.userMessage]);
        const session={type:'workout',date:a.date,sport:'gym',minutes:a.minutes,reason,...(focus?{gymFocus:focus}:{}),...(muscles.length?{gymMuscles:muscles}:{}),...(avoid.length?{gymAvoid:avoid}:{})};
        // A day that already has a gym plan gets that plan changed, never a
        // second one (it could not be saved next to it): shortened, and in
        // Chat v1 lengthened, or a new plan of another focus in its place
        // while nothing of it is done yet.
        let planDate=null;try{planDate=context.gymPlan?.values?.length?parseStrengthPlan(context.gymPlan.values).date:null;}catch{}
        if(planDate&&planDate===a.date){
          const values=context.gymPlan.values;
          // The coach's own rest of that plan in the same answer says "instead of it" too.
          const paired=!LENGTH_OR_ADD.test(String(context.userMessage||''))&&!gymLoadAsked(context.userMessage)&&!LOAD_WORD.test(String(context.userMessage||''))&&list.some(x=>x?.type==='rest'&&events.get(String(x.eventId))?.date===a.date&&eventSport(events.get(String(x.eventId)))==='gym');
          // "Celé tělo, ale bez nohou": the plan trains a group the athlete leaves out
          // and the coach's card does not, so it goes in the plan's place, with a rest beside it or not.
          // Another length asked for with it is the card's own: a shortened plan would keep the legs.
          const left=muscles.length?leftOutMuscles(context.userMessage):[];
          if(context.chatV1&&(left.length&&trainsAny(values,left)||replaceAsked(context.userMessage)&&focusChanges(values,{focus,muscles})||paired&&focusChanges(values,{focus,muscles,without:true})))return planStarted(values)?[]:[{...session,replace:{source:values}}];
          // Lighter or heavier weights of the same plan (Chat v1), not another length.
          // Cut to the asked length first, then the weights (review of #1091).
          const trimmed=trimGymPlan(values,a.minutes,{parts:routineMinutes(values)}),load=context.chatV1?gymLoadAsked(context.userMessage):0,base=trimmed?.values||values,scaled=load?scalePlanLoads(base,load):null;
          if(scaled)return [{type:'workout',date:a.date,sport:'gym',minutes:a.minutes,reason,loadStep:load,workoutName:weightsName(load),trim:{values:scaled,base,source:values,removed:trimmed?.removed||[],weights:true}}];
          if(trimmed)return [{type:'workout',date:a.date,sport:'gym',minutes:a.minutes,reason,workoutName:trimmed.name,trim:{values:trimmed.values,source:values,removed:trimmed.removed}}];
          // Only on an ask for more time: a card of another focus at the plan's own length is no lengthening (persona run 77, P07.1).
          const longer=context.chatV1&&LENGTH_ASK.test(String(context.userMessage||''))&&!SHORTEN_ASK.test(String(context.userMessage||''))?extendGymPlan(context.gymPlan,a.minutes,context.preferenceMemory,context.outOfOrder||[]):null;
          return longer?[{type:'workout',date:a.date,sport:'gym',minutes:a.minutes,reason,workoutName:longer.name,trim:{values:longer.values,source:values,removed:[],added:longer.added,raised:longer.raised}}]:[];
        }
        return [session];
      }
      return [{type:'workout',date:a.date,sport:a.sport,minutes:a.minutes,reason,...kind,...(openWater?{openWater:true}:{}),...(insisted?{insisted:true}:{}),...(library&&a.sport!=='gym'?{workoutId:String(library.id),workoutName:library.name}:{})}];
    }
    return [];
  }
}
