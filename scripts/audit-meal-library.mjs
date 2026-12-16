// Run locally against a private catalogue. Do not print recipe text or ingredient lists.
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { STAPLES } from '../src/staples-data.js';
import { ALLERGENS, waterBindings } from '../src/recipes.js';
import { build } from './build-recipes.mjs';
import { portion, pickRecipe } from '../src/meal-plan.js';

const path = process.argv[2] || 'src/private/recipes/recipes.json';
const recipes = JSON.parse(readFileSync(path));
const extraPath = join(dirname(path),'extra-ingredients.json');
const extra = existsSync(extraPath) ? JSON.parse(readFileSync(extraPath)) : [];
const foods = new Map([...STAPLES,...extra].map(x=>[x.k,x]));
const {index, problems} = build(recipes,{extra});
if (problems.length) throw Error('Recipe build validation errors: ' + problems.length);
index.byId = new Map(index.recipes.map(r => [r.id, r]));
const flags = {};
const flag = (id, reason) => (flags[reason] ??= []).push(id);
const water = {cs:0, en:0};
const ids = new Set();
for (const r of recipes) {
  if (ids.has(r.id)) flag(r.id, 'duplicate');
  ids.add(r.id);
  if (!Array.isArray(r.allergens) || r.allergens.some(a => !ALLERGENS.includes(a))) flag(r.id, 'invalidAllergens');
  const ingredients = r.components.flatMap(c => c.items);
  for (const [field,key] of Object.entries({e:'kcal',p:'protein',c:'carbs',f:'fat',sa:'salt',fi:'fibre'})) {
    const fromSource = ingredients.reduce((sum,i)=>sum+(foods.get(i.k)?.[field] || 0)*(i.grams || 0)*(i.retained ?? 1)/100,0)/r.servings_base;
    if (Math.abs(fromSource-r.nutrition_per_serving[key])>0.15) flag(r.id,'source-'+key);
  }
  // High-signal text mismatches for manual review. Alternatives and qualifiers
  // can be false positives. Do not auto-add or remove allergen declarations.
  for (const [key,pattern] of Object.entries({
    milk:/\b(?:milk|yogurt|yoghurt|cheese|quark|butter|cream)\b/i,
    eggs:/\beggs?\b/i, soy:/\b(?:tofu|soy|soya|tempeh)\b/i,
    peanuts:/\bpeanuts?\b/i, sesame:/\b(?:sesame|tahini)\b/i, fish:/\b(?:salmon|cod|tuna|trout)\b/i
  })) {
    if (r.allergens?.includes(key)) continue;
    const label = i => String(i.display?.en || '').replace(/(?:peanut|plum|almond) butter|butter or white beans|coconut milk|without milk|egg-free/gi,'');
    if (ingredients.some(i=>pattern.test(label(i)))) flag(r.id,'review-'+key);
  }
  for (const lang of ['cs','en']) {
    if (!r.title?.[lang] || !r.phases?.length || r.phases.some(p=>!p.steps?.[lang]?.length)) flag(r.id,'instructions-'+lang);
    if (!r.storage_note?.[lang] && r.meal_prep?.freezer) flag(r.id,'freezer-'+lang);
    const phases = r.phases.map(p => ({steps:p.steps[lang]}));
    if (waterBindings({...r,phases}).length) water[lang]++;
  }
  for (const k of ['kcal','protein','fat','carbs','fibre','salt']) {
    const total = r.nutrition_per_component.reduce((sum,c)=>sum+c[k],0)/r.servings_base;
    const value = r.nutrition_per_serving[k];
    if (!Number.isFinite(total) || !Number.isFinite(value) || value<0 || Math.abs(total-value)>(k==='kcal'?2:0.5)) flag(r.id,'check-'+k);
  }
}
const scenarios = [];
for (const want of [{kcal:600,carbs:75,protein:40,fat:16},{kcal:1000,carbs:160,protein:55,fat:16}]) {
  const chosen = new Set();
  let calories = 0, carbs = 0, protein = 0;
  for (let i=1;i<=100;i++) {
    const hard = want.kcal===1000;
    const pick = pickRecipe(index,{slot:'lunch',days:4,seed:i+':2026-12-17:lunch',want,hard});
    if (!pick) continue;
    const dish = index.byId.get(pick.recipe.id), p = portion(dish,want,{hard}) ?? dish;
    chosen.add(dish.id);
    if (Math.abs(p.kcal-want.kcal)<=0.15*want.kcal) calories++;
    if (p.carbs>=0.85*want.carbs) carbs++;
    if (p.protein>=0.85*want.protein) protein++;
  }
  scenarios.push({want,unique:chosen.size,calories,carbs,protein});
}
console.log(JSON.stringify({total:recipes.length,water,scenarios,flags:process.argv.includes('--ids')?flags:
  Object.fromEntries(Object.entries(flags).map(([k,v])=>[k,v.length]))}));
