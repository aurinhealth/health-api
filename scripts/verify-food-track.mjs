import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import {recipeIndex,handleRecipesApi,ALLERGENS,filterRecipes} from '../src/recipes.js';
import {withLang} from '../src/lang.js';
import {planMeals} from '../src/meal-plan.js';
import {planTogether,combinedNeeds} from '../src/shared-meals.js';
import {shoppingList} from '../src/shopping.js';
const dir=(process.argv[2]||'out/recipes')+'/';
const current=JSON.parse(readFileSync(dir+'current.json'));
const index=JSON.parse(readFileSync(dir+current.version+'/index.json'));
const lines=readFileSync(dir+current.version+'/details.txt');
const bucket={get:async(k,o)=>({json:()=>Promise.resolve(k.includes('current')?current:index),text:async()=>lines.subarray(o.range.offset,o.range.offset+o.range.length).toString()})};
const idx=await recipeIndex(bucket);
const sample=new URL('https://x.test/app/api/recipes/'+idx.recipes[0].id);
for (const [USER_ID,signedIn,status] of [[7,true,404],[6,false,401]]) {
 const response=await handleRecipesApi(new Request(sample),{FOOD_CATALOG_R2:bucket,RECIPES_ENABLED:'owner,6',USER_ID},sample,{signedIn});
 assert.equal(response.status,status);
}
let count=0,steps=0,water=0,plans=0;
for(let key of ALLERGENS){
 const recipes=filterRecipes(idx,{exclude:key});
 assert.ok(recipes.every(x=>!x.allergens.includes(key)));
}
for(const lang of ['en','cs'])await withLang(lang,async()=>{
 for(const r of idx.recipes){
  const url=new URL('https://x.test/app/api/recipes/'+r.id);
  const res=await handleRecipesApi(new Request(url),{FOOD_CATALOG_R2:bucket,RECIPES_ENABLED:'owner,6',USER_ID:6},url,{signedIn:true});
  assert.equal(res.status,200);
  const {recipe}=await res.json();
  assert.equal(recipe.title,r.title[lang]);
  assert.ok(recipe.phases.every(p=>p.steps.every(s=>typeof s==='string')));
  assert.ok(recipe.storage_note==null||typeof recipe.storage_note==='string');
  assert.ok(recipe.components.every(c=>c.items.every(i=>i.untracked==null||typeof i.untracked==='string')));
  // The aggregate of two confirmed portions must agree with the regular
  // shopping path in both languages, including ingredients without barcodes.
  const state={meals:[],lists:{},members:['a','b']};
  const profiles={prepare:()=>({bind:()=>({first:async()=>({profile_json:'{}'})})})};
  const date='2026-12-17',meal=r.slot==='snack'?'snack_am':r.slot;
  for(const [member,kcal] of [['a',480],['b',780]]){
    state.me=member;
    const input={date,meal,recipe:r.id,want:{kcal},action:'shareMeal',token:state.meals[0]?.token};
    assert.equal(await planTogether(state,input,idx,bucket,profiles,1,date),0,r.id);
  }
  const total=key=>state.meals[0].parts.reduce((sum,p)=>sum+p[key],0);
  const family=combinedNeeds(state);
  const regular=await shoppingList(bucket,idx,[{id:r.id,servings:total('whole'),carb:total('carb'),protein:total('protein')}]);
  const rows=regular.sections.flatMap(section=>section.items);
  assert.equal(rows.length,Object.keys(family).length,r.id);
  for(const row of rows) assert.ok(Math.abs(family[row.k]-row.required)<1e-6,r.id);
  count++;steps+=recipe.ingredientBindings.length;water+=recipe.waterBindings.length;
 }
 for(const diet of ['everything','vegetarian','vegan','pescatarian']) for(const often of ['daily','twice','weekly'])for(const exclude of ALLERGENS){
   const f={date:'2026-12-17',meals:['breakfast','snack_am','lunch','snack_pm','dinner','snack_late'].map(type=>({type,suggestion:{kcal:500,protein:35,carbs:64,fat:12}}))};
   planMeals(idx,f,{seed:'test',diet,region:lang==='cs'?'cz':'intl',often,exclude,meals:f.meals.map(m=>m.type)});
   let selected=new Set();
   for(const m of f.meals){if(!m.recipe){assert.ok(m.recipeUnavailable);continue;}
    assert.ok(!selected.has(m.recipe.id));selected.add(m.recipe.id);
    for(let dish of [m.recipe,...m.swaps])assert.ok(!idx.byId.get(dish.id).allergens.includes(exclude));
   }
   plans++;
 }
});
const list=await shoppingList(bucket,idx,idx.recipes.slice(0,42).map(r=>({id:r.id,servings:16,protein:17,carb:20})));
assert.ok(list.sections.length);
console.log({count,steps,water,plans,sections:list.sections.length});
