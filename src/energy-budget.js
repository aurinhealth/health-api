import { deviceEnergyExtra } from './app-training.js';
import { refillMacros } from './diet.js';
import { MAX_CALORIE_TARGET } from './energy-profile.js';

export function energyBudget(daily,profile,health){
  const weight=Number(daily.weight?.current??daily.nutrition?.currentWeight),age=Number(profile.age),height=Number(profile.height),active=health?.today?.activeCalories;
  if(!(weight>0&&age>=16&&age<=100&&height>=100&&height<=230&&['male','female'].includes(profile.sex))||active==null||!(active>=0))return null;
  // The watch's calories the user chose not to count (Kalorie k ověření →
  // odhad) never raise the target either, as in the day's active energy.
  const counted=Math.max(0,active-deviceEnergyExtra(daily.training?.completed));
  const b=daily.nutrition?.calorieBreakdown||{};
  const basal=10*weight+6.25*height-5*age+(profile.sex==='male'?5:-161),digestion=.1,deficit=Number(b.weightLossDeficit)||0;
  // Active calories already cover exercise and everyday movement. Never add
  // cycling or step calories a second time. This is a running, not final, day.
  // A personal profile carries its own floor (resting metabolism); otherwise 1800 as before.
  const floor=b.source==='profile'?Number(b.minTarget)||1800:1800;
  // The same rules as the morning target (index.js energyForDate): the
  // workouts done count with the same share (70 % when losing), the weight
  // trend correction holds, and the same ceiling.
  const coverage=Number(b.trainingCoverage??1),done=(Array.isArray(b.workouts)?b.workouts:[]).filter(w=>w?.kind==='done').reduce((s,w)=>s+(Number(w.kcal)||0),0);
  const trend=Number(b.trendAdjustment)||0,uncounted=Math.min(counted,done)*(1-Math.min(1,Math.max(0,coverage)));
  const target=Math.max(floor,Math.min(Math.max(MAX_CALORIE_TARGET,floor),Math.round((basal+counted-uncounted)/(1-digestion)-deficit+trend)));
  return{basal:Math.round(basal),active:Math.round(counted),digestionShare:digestion,deficit:Math.max(0,deficit),surplus:Math.max(0,-deficit),trend,target,source:'google-health',partial:true};
}

// The day's calorie target with the Google Health energy budget: the higher of
// the expected day from the profile (resting expenditure × everyday activity,
// minus the goal, plus training) and the running budget from the active energy
// measured so far. Early in the day the running budget only knows a part of
// the day's movement; it takes over once the day is more active than usual.
// The day view, the week view and the coaches all go through here.
// An own goal (profile.kcalGoal, Cíle → Kalorie → Vlastní) replaces the target;
// autoCalorieTarget keeps the computed one for the settings.
export function applyEnergyBudget(daily,profile,health){
  // No budget either while the day has no personal target (weight or profile missing).
  const budget=daily?.nutrition?.calorieTarget!=null&&profile?energyBudget(daily,profile,health):null;
  if(budget){
    const expected=Number(daily.nutrition.calorieTarget)||0,target=Math.max(budget.target,expected);
    budget.expectedTarget=expected;budget.basis=target>budget.target?'profile':'google-health';
    daily.nutrition.energyBudget=budget;setTarget(daily,target);
  }
  const own=Number(profile?.kcalGoal);
  // The own goal is fixed: no training bonus on top and no budget behind it.
  // The food version keeps its floor under an own goal too (deficit-guard.js, planFloor).
  if(daily?.nutrition&&own>0){const floor=Number(daily.nutrition.calorieBreakdown?.planFloor)||0;daily.nutrition.autoCalorieTarget=daily.nutrition.calorieTarget??null;daily.nutrition.ownTarget=true;daily.nutrition.ownBelowFloor=own<floor;delete daily.nutrition.energyBudget;
    // Ill, an own goal under maintenance would be a deficit too: the day keeps maintenance until Active.
    const ill=daily.nutrition.calorieBreakdown?.deficitStop==='sick'?Number(daily.nutrition.autoCalorieTarget)||0:0;daily.nutrition.ownRaisedSick=ill>Math.max(own,floor);setTarget(daily,Math.max(own,floor,ill));}
  return daily;
}

function setTarget(daily,target){
  daily.nutrition.calorieTarget=target;daily.calories={...daily.calories,target};
  // The macro the diet fills (carbs, or fat on keto and lower carb) takes the change (diet.js).
  daily.nutrition.macros=refillMacros(daily.nutrition.macros||{},target);
}
