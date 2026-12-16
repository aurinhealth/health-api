// Invitations to a specific dish are separate from membership in the kitchen.
// The participant supplies only their own meal budget. Never read a partner's
// profile, activity or diary. Only recipe scale factors leave that boundary.
import { portion, RECIPE_MEALS } from './meal-plan.js';
import { filterRecipes, recipeDetail } from './recipes.js';
import { PANTRY } from './shopping.js';
import { settings } from './household-week.js';
import { lang } from './lang.js';

export function board(home,uid,today) {
  const members = JSON.parse(home.members || '[]').sort((a,b)=>a.id-b.id);
  const keys = new Map([[home.account,'owner'],...members.map(m=>[m.id,m.key || 'legacy-'+m.id])]);
  const active = new Set(keys.values());
  const state = JSON.parse(home.stock);
  const prefs=settings(state,active,today);
  const meals = (state.meals || []).filter(m=>!today || m.date>=today);
  for (const m of meals) {
    const count=m.parts.length;
    m.parts=m.parts.filter(p=>active.has(p.key)||p.key.startsWith('local:'));
    // Cooking from a previously opened screen must not apply a different
    // portion total after somebody has left the household.
    if (count!==m.parts.length) m.token+='-'+m.parts.length;
  }
  const lists = Object.fromEntries(Object.entries(state.lists || {owner:JSON.parse(home.needs || '{}')}).filter(([k])=>active.has(k)));
  return {...prefs,meals:meals.filter(m=>m.parts.length),lists,me:keys.get(uid),members:[...active]};
}

export function sharedView(state) {
  return state.meals.map(m=>{
    const mine=m.parts.find(p=>p.key===state.me);
    const parts=m.parts.map(({key,whole,carb,protein,name},i)=>({
      ...(key.startsWith('local:')?{name,localID:key.slice(6)}:{}),
      number:key.startsWith('local:')?state.members.length+i+1:state.members.indexOf(key)+1,mine:key===state.me,whole,carb,protein
    }));
    return {date:m.date,cook:m.cook || m.date,meal:m.meal,recipe:m.recipe,title:m.title[lang()] || m.title.en,
      joined:!!mine,cooked:!!m.cooked,parts,token:m.token};
  });
}

export function sharedIngredients(m) {
  const amounts={};
  for (const item of m.items) {
    const factor=m.parts.reduce((sum,p)=>sum+p[item.role],0);
    amounts[item.k]=(amounts[item.k] || 0)+item.grams*factor;
  }
  return amounts;
}
export function combinedNeeds(state) {
  const sum={};
  const lists=[...Object.values(state.lists),...state.meals.filter(m=>!m.cooked).map(sharedIngredients)];
  for(const list of lists) for (const [k,g] of Object.entries(list)) sum[k]=(sum[k]||0)+g;
  return sum;
}

export async function ingredients(bucket,index,dish) {
  const detail=await recipeDetail(bucket,index,dish.id);
  if (!detail) return null;
  const items=[];
  const base=Math.max(1,Number(detail.servings_base)||1);
  index.names ??= new Map(index.ingredients.map(i=>[i.k,i]));
  for (const group of detail.components || []) for (const item of group.items || []) {
    const key=item.k || (item.untracked && index.ingredients.find(i=>i.k.startsWith('u:') && i[lang()]===item.untracked)?.k);
    const en=index.names.get(key)?.en;
    if (!en || !item.grams || /^water\b/i.test(en) || (PANTRY.test(en) && !/\bin oil\b/i.test(en))) continue;
    items.push({k:key,grams:item.grams/base,role:['carb','protein'].includes(group.role)?group.role:'whole'});
  }
  return items;
}

export async function planTogether(state,request,index,bucket,db,uid,today) {
  const {action,date,meal,recipe,want,token}=request;
  if (!state.me || !Object.hasOwn(RECIPE_MEALS,meal) || typeof date!=='string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0,10)!==date || date<today || Date.parse(date)-Date.parse(today)>6*86400000) return 400;
  let m=state.meals.find(x=>x.date===date && x.meal===meal);
  if (m?.cooked || (m && (m.recipe!==recipe || m.token!==token)) || (!m && token!=null)) return 409;
  if (action==='skipMeal') {
    if (!m?.parts.some(p=>p.key===state.me)) return 409;
    m.parts=m.parts.filter(p=>p.key!==state.me);
    if (!m.parts.length) state.meals.splice(state.meals.indexOf(m),1);
    else m.token=crypto.randomUUID();
    return 0;
  }
  if ((state.members.length<2 && !state.manual?.length) || !Number.isFinite(want?.kcal) || want.kcal<=0 || want.kcal>10000 ||
    ['protein','carbs','fat'].some(k=>want[k]!=null && (!Number.isFinite(want[k]) || want[k]<0 || want[k]>3000))) return 400;
  const dish=index.byId.get(recipe);
  const slot=RECIPE_MEALS[meal];
  if (!dish || !(dish.kcal>0) || (dish.slot!==slot && !(slot==='lunch' && dish.slot==='dinner' && (dish.keto || dish.lowerCarb)))) return 400;
  const row=await db.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id=? AND id=1').bind(uid).first();
  if (!row?.profile_json) return 422;
  const profile=JSON.parse(row.profile_json);
  const avoid=profile.dietAvoid ?? [];
  if (!Array.isArray(avoid)) return 422;
  const eligible=filterRecipes({...index,recipes:[dish]},{diet:profile.dietEating,exclude:avoid.join(','),
    keto:profile.dietStyle==='keto',lowerCarb:profile.dietStyle==='lower_carb'});
  if (!eligible.length) return 422;
  if (!m) {
    const items=await ingredients(bucket,index,dish);
    if (!items) return 503;
    m={date,meal,recipe,title:dish.title,parts:[],items};
    state.meals.push(m);
  }
  const p=portion(dish,want,{hard:request.hard===true});
  const whole=p?.whole ?? 1;
  const part={key:state.me,whole,carb:p?.side ?? whole,protein:p?.proteinFactor ?? whole};
  m.parts=[...m.parts.filter(x=>x.key!==state.me),part];
  m.token=crypto.randomUUID();
  return 0;
}

// Reconstruct only the signed-in member's nutrition from the agreed quantities.
export function ownPortion(dish,part) {
  const result={};
  if (part.whole!==1) result.whole=part.whole;
  if (part.carb!==part.whole) result.side=part.carb;
  if (part.protein!==part.whole) result.proteinFactor=part.protein;
  for (const key of ['kcal','protein','fat','carbs']) {
    const base=Math.round((dish[key]||0)*part.whole+(dish.carbSide?.[key]||0)*(part.carb-part.whole));
    result[key]=Math.round(base+(dish.proteinPart?.[key]||0)*(part.protein-part.whole));
  }
  return result;
}
