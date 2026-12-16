import { RECIPE_MEALS, portion } from './meal-plan.js';
import { filterRecipes } from './recipes.js';
import { ingredients, ownPortion } from './shared-meals.js';

const key=(date,type)=>date+'/'+type;
const weekday=date=>(new Date(date+'T12:00Z').getUTCDay()+6)%7;
const valid=(date,today)=>typeof date==='string' && /^\d{4}-\d\d-\d\d$/.test(date) &&
  Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date &&
  date>=today && Date.parse(date)-Date.parse(today)<=6*86400000;
const local=k=>k.startsWith('local:');
const keep=(object,allowed)=>Object.fromEntries(Object.entries(object||{}).filter(([k])=>allowed.has(k)));

export function settings(raw,active,today) {
  const members=raw.manual || [];
  const calendars=keep(raw.calendars,active);
  const exceptions=keep(raw.exceptions,active);
  for (const [k,v] of Object.entries(exceptions)) exceptions[k]=Object.fromEntries(Object.entries(v).filter(([slot])=>!today||slot.slice(0,10)>=today));
  return {manual:members,calendars,exceptions};
}

export function preferences(state) {
  return {manual:state.manual,slots:state.calendars[state.me] || [],owner:state.me==='owner',
    removed:Object.keys(state.exceptions[state.me] || {}).filter(k=>state.exceptions[state.me][k]==='deleted')};
}

function manualParts(state,ids) {
  return state.manual.filter(p=>ids.includes(p.id)).map(p=>({key:'local:'+p.id,name:p.name,whole:p.size,protein:p.size,carb:p.size}));
}
function updateParts(m,parts) {
  if (JSON.stringify(parts)===JSON.stringify(m.parts)) return false;
  m.parts=parts;
  m.token=crypto.randomUUID();
  return true;
}
export function configure(state,input) {
  const {slots,manual}=input;
  if (!Array.isArray(slots) || slots.length>42 || slots.some(s=>typeof s!=='string' || !/^[0-6]\/(breakfast|lunch|dinner|snack_am|snack_pm|snack_late)$/.test(s))) return 400;
  if (state.me==='owner') {
    if (!Array.isArray(manual) || manual.length>8-state.members.length || new Set(manual.map(x=>x?.id)).size!==manual.length ||
      manual.some(p=>!p || typeof p.id!=='string'|| !/^[a-zA-Z0-9-]{1,48}$/.test(p.id) || typeof p.name!=='string'||!p.name.trim()||p.name.length>40||
        !Number.isFinite(p.size)||p.size<0.25||p.size>3)) return 400;
    state.manual=manual.map(({id,name,size})=>({id,name:name.trim(),size}));
  }
  state.calendars[state.me]=[...new Set(slots)];
  for(const m of state.meals) {
    if(m.cooked) continue;
    const enabled=slots.includes(key(weekday(m.date),m.meal));
    let parts=m.parts.filter(p=>!(p.key===state.me && p.auto && !enabled));
    if(state.me==='owner'){
      const chosen=m.selected ?? (enabled ? state.manual.map(x=>x.id) : []);
      parts=[...parts.filter(p=>!local(p.key)),...manualParts(state,chosen)];
    }
    updateParts(m,parts);
  }
  state.meals=state.meals.filter(m=>m.parts.length);
  return 0;
}

export function changeSchedule(state,input,today) {
  const {action,date,meal,token,destination,selected}=input;
  if (!valid(date,today)||!Object.hasOwn(RECIPE_MEALS,meal)) return 400;
  const m=state.meals.find(x=>x.date===date && x.meal===meal);
  const mine=m?.parts.find(p=>p.key===state.me);
  const own=state.exceptions[state.me] ??= {};
  const slot=key(date,meal);
  if(action==='restoreSlot'){delete own[slot];return 0;}
  if (!m || m.token!==token || m.cooked) return 409;
  if (action==='attendees') {
    if (state.me!=='owner'||!Array.isArray(selected)||selected.some(id=>!state.manual.some(p=>p.id===id))) return 400;
    m.selected=[...new Set(selected)];
    updateParts(m,[...m.parts.filter(p=>!local(p.key)),...manualParts(state,m.selected)]);
  } else {
    if (!mine) return 409;
    if (action==='moveSlot') {
      if (!valid(destination,today)||destination===date||state.meals.some(x=>x.date===destination&&x.meal===meal)) return 409;
      // Only move the caller. Never move another member's portion or erase a different dish.
      state.meals.push({...m,date:destination,token:crypto.randomUUID(),parts:[{...mine,auto:false}],selected:[],cook:destination});
      own[key(destination,meal)]='fixed';
    }
    updateParts(m,m.parts.filter(p=>p.key!==state.me));
    own[slot]='deleted';
  }
  state.meals=state.meals.filter(x=>x.parts.length);
  return 0;
}

// Only the signed-in person's already computed meal suggestions enter this step.
// Nothing here fetches another account's diet, diary, weight, or workouts.
export async function fillWeek(state,days,index,bucket,profile,hidden,today) {
  const slots=new Set(state.calendars[state.me] || []);
  if (!slots.size || (state.members.length<2 && !state.manual.length)) return false;
  const saved=new Map();
  let changed=false;
  for (const day of days) for (const meal of day.meals) {
    const date=day.date, type=meal.type;
    const choice=state.exceptions[state.me]?.[key(date,type)];
    if (!valid(date,today)||!Object.hasOwn(RECIPE_MEALS,type)||choice || !slots.has(key(weekday(date),type)) || meal.entries?.length || !meal.suggestion?.kcal) continue;
    let m=state.meals.find(x=>x.date===date&&x.meal===type);
    if (m?.cooked || m?.parts.some(p=>p.key===state.me&&!p.auto)) continue;
    if (!meal.recipe && !m?.parts.some(p=>p.key===state.me)) continue;
    const dish=index.byId.get(m?.recipe ?? meal.recipe?.id);
    if(!dish || hidden.includes(dish.id) || !filterRecipes({...index,recipes:[dish]},{
      diet:profile.dietEating,exclude:(profile.dietAvoid||[]).join(','),keto:profile.dietStyle==='keto',lowerCarb:profile.dietStyle==='lower_carb'
    }).length) {
      if(m) changed=updateParts(m,m.parts.filter(p=>p.key!==state.me))||changed;
      continue;
    }
    if(!m){
      if(!saved.has(dish.id)) saved.set(dish.id,await ingredients(bucket,index,dish));
      const items=saved.get(dish.id);
      if(!items)continue;
      m={date,meal:type,recipe:dish.id,title:dish.title,parts:[],items,cook:meal.recipe.batch?.cook ?? date};
      state.meals.push(m);
    }
    const p=portion(dish,meal.suggestion,{hard:day.hard===true});
    const whole=p?.whole ?? 1;
    const part={key:state.me,whole,carb:p?.side ?? whole,protein:p?.proteinFactor ?? whole,auto:true};
    const parts=[...m.parts];
    const pos=parts.findIndex(p=>p.key===state.me);
    if(pos<0) parts.push(part); else parts[pos]=part;
    if(state.me==='owner') {
      const chosen=m.selected ?? state.manual.map(x=>x.id);
      parts.splice(0,parts.length,...parts.filter(p=>!local(p.key)),...manualParts(state,chosen));
    }
    changed=updateParts(m,parts)||changed;
  }
  state.meals=state.meals.filter(m=>m.parts.length);
  return changed;
}

export function displayWeek(days,meals,index){
  const newShared=[];
  for(const day of days) for(const meal of day.meals){
    const shared=meals.find(m=>m.date===day.date&&m.meal===meal.type&&m.joined);
    if(!shared || meal.entries?.length)continue;
    const dish=index.byId.get(shared.recipe);
    if(!dish || (!meal.recipe && meal.recipeUnavailable))continue;
    if(meal.recipe?.batch)newShared.push({from:meal.recipe.batch.from,type:meal.type});
    const mine=shared.parts.find(p=>p.mine);
    const {id,minutes,kcal,protein,carbs,fat}=dish;
    meal.recipe={id,minutes,kcal,protein,carbs,fat,title:shared.title,shared,plan:day.date,kept:true,portion:ownPortion(dish,mine)};
    meal.swaps=[];
  }
  // The personal plan was calculated before newly shared portions existed.
  for(const day of days) for(const meal of day.meals){
    const batch=meal.recipe?.batch;
    if(batch) batch.days=Math.max(1,batch.days-newShared.filter(x=>x.from===batch.from&&x.type===meal.type).length);
  }
}
