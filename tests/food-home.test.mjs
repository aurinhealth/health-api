import test from 'node:test';
import assert from 'node:assert/strict';
import {createD1} from './helpers/d1.mjs';
import {scopedDb} from '../src/tenancy.js';
import {foodHome,planStock} from '../src/food-home.js';
import {pickRecipe,planMeals} from '../src/meal-plan.js';
import {handleRecipesApi} from '../src/recipes.js';

const ingredients=['Quark','Chicken breast','Rice, raw','Potatoes, raw','Turkey breast'].map((en,i)=>({k:'k'+i,en,cs:en}));
function setup() {
  const db=createD1(), sql=db.sqlite;
  sql.exec('CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES(1),(2),(3)');
  const call=async (id,h,action,fields={})=>{
    const r=await foodHome(scopedDb(db,id),id,{ingredients},h?{action,revision:h.revision,...fields}:null,'2026-12-16');
    return r.status===200?r.body:r.status;
  };
  return {call,db,sql};
}
const grams=(grams,date)=>({changes:[{k:'k0',grams,date}]});
test('500 g confirmed, 300 g cooked for the household, 200 g left. A stale write cannot consume twice',async()=>{
  const {call,db}=setup();
  let h=await call(1);
  h=await call(1,h,'list',grams(300));
  assert.equal(h.needs[0].grams,300);
  h=await call(1,h,'buy',grams(500));
  assert.deepEqual(h.needs,[]);
  const before=h;
  h=await call(1,h,'cook',grams(300));
  assert.equal(h.stock[0].grams,200);
  assert.equal(h.stock[0].opened,true);
  assert.equal(await call(1,before,'cook',grams(300)),409);
  h=await call(1,h,'list',grams(250));
  assert.equal(h.needs[0].grams,50);
  assert.deepEqual(await planStock(db,2),[]);
  h=await call(1,h,'edit',{changes:[{k:'k0',grams:0,id:h.stock[0].id}]});
  assert.equal(h.stock.length,0);
});
test('earliest expiry first, ignore past dates, reject invalid amounts and ingredient keys',async()=>{
  const {call}=setup();
  let h=await call(1);
  for(const date of ['2026-12-19','2026-12-15','2026-12-17']) h=await call(1,h,'buy',grams(100,date));
  h=await call(1,h,'cook',grams(110));
  assert.deepEqual(h.stock.map(x=>[x.grams,x.expired]),[[100,true],[90,false]]);
  for(const x of [grams(-1),grams(1,'2026-02-31'),{changes:[{k:'bad',grams:10}]}]) assert.equal(await call(1,h,'buy',x),400);
});
test('one-use invitation, stale conflict, personal inventory restored on leave, disconnect and account deletion',async()=>{
  const {call,sql}=setup();
  let a=await call(1), b=await call(2), c=await call(3);
  b=await call(2,b,'buy',grams(100));
  a=await call(1,a,'invite');
  b=await call(2,b,'join',{code:a.code});
  assert.equal(b.people,2);
  assert.equal(await call(3,c,'join',{code:a.code}),409);
  assert.equal(b.stock.length,0);
  b=await call(2,b,'buy',grams(500));
  assert.equal((await call(1)).stock[0].grams,500);
  b=await call(2,b,'leave');
  assert.equal(b.stock[0].grams,100);
  a=await call(1,await call(1),'invite');
  c=await call(3,c,'join',{code:a.code});
  a=await call(1,await call(1),'disconnect');
  assert.equal((await call(3)).guest,false);
  assert.equal(await call(3,c,'cook',grams(200)),409);
  a=await call(1,a,'invite');
  b=await call(2,b,'join',{code:a.code});
  sql.exec('DELETE FROM users WHERE id=1');
  assert.equal((await call(2)).stock[0].grams,100);
});
test('home route requires eligible signed-in accounts and same-origin writes',async()=>{
  const url=new URL('https://local.test/app/api/recipes/home');
  const {db}=setup();
  const env={DB:db,USER_ID:1,FOOD_CATALOG_R2:{get:async k=>({json:()=>Promise.resolve(k.endsWith('current.json')?{version:'1',format:1}:{recipes:[],ingredients})})}};
  const run=(signedIn,options)=>handleRecipesApi(new Request(url,options),env,url,{signedIn});
  assert.equal((await run(true)).status,404);
  env.RECIPES_ENABLED='1';
  assert.equal((await run(false)).status,401);
  assert.equal((await run(true,{method:'PUT'})).status,403);
  const h=await (await run(true)).json();
  const bought=await (await run(true,{method:'PUT',headers:{Origin:url.origin},body:JSON.stringify({revision:h.revision,action:'buy',...grams(500)})})).json();
  assert.equal(bought.stock[0].grams,500);
});
test('fit first, use opened quark, respect exclusions and locked dishes, offer distinct sides and meats',()=>{
  const recipes=[['k1','k2','k0'],['k1','k3'],['k4','k2']].map((keys,i)=>({id:'r'+i,ingredients:keys,slot:'lunch',diet:'everything',allergens:[],kcal:500,protein:30,carbs:60,fat:15,title:'meal'}));
  const index={ingredients,recipes,byId:new Map(recipes.map(r=>[r.id,r]))};
  const want={kcal:500,protein:30,carbs:60,fat:15};
  const ask={slot:'lunch',want,seed:'a',priority:new Set(['k0'])};
  const picked=pickRecipe(index,ask);
  assert.equal(picked.recipe.id,'r0');
  assert.deepEqual(picked.swaps.map(x=>x.change).sort(),['meat','side']);
  assert.notEqual(pickRecipe(index,{...ask,hidden:new Set(['r0'])}).recipe.id,'r0');
  assert.equal(pickRecipe(index,{...ask,fixed:'r2'}).recipe.id,'r2');
  const food={date:'2026-12-16',meals:[{type:'lunch',suggestion:want}]};
  const marks={stock:[{k:'k0',grams:200,opened:true,bought:'2026-12-16'}]};
  planMeals(index,food,{often:'daily',marks});
  assert.equal(food.meals[0].recipe.useFirst,'Quark');
  const tomorrow={date:'2026-12-17',meals:[{type:'lunch',suggestion:want}]};
  planMeals(index,tomorrow,{often:'daily',marks});
  assert.equal(tomorrow.meals[0].recipe.useFirst,undefined);
  assert.equal(marks.stock[0].grams,200);
});

test('unplanned intake, a cancelled or longer workout and a kept meal change only suggestions',async()=>{
  const {buildFood}=await import('../src/app-food.js');
  const dish={id:'d',ingredients:[],slot:'dinner',diet:'everything',allergens:[],kcal:600,protein:35,carbs:80,fat:16,title:'Dinner'};
  const index={ingredients,recipes:[dish],byId:new Map([['d',dish]])};
  function day(calorieTarget,kept=false) {
    const food=buildFood({date:'2026-12-16',slots:['breakfast','lunch','dinner'],hour:16,
      daily:{nutrition:{calorieTarget}},food:{entries:[{note:'{"mealType":"lunch"}',kcal:1850}]}});
    planMeals(index,food,{often:'daily',stored:kept?{dinner:'d'}:{}});
    assert.equal(food.kcal,1850);
    assert.equal(food.meals[1].recipe,undefined);
    return food.meals[2];
  }
  assert.ok(day(2000).recipeUnavailable);
  assert.equal(day(2000,true).recipe.overBudget,true);
  assert.equal(day(2450).recipe.id,'d');
  assert.ok(day(3200).recipe.portion.kcal>600);
  assert.equal(day(1800).recipe,undefined);
});

test('two 250 g tubs are distinct, stock and pack memory have separate lifetimes and markets',async()=>{
  const {call}=setup();
  let h=await call(1);
  const pack=(grams,pack,market='cz')=>({changes:[{k:'k0',grams,pack,market}]});
  for (const invalid of [pack(300,250),pack(500,0),pack(250,250,'other'),pack(2500,1)]) {
    assert.equal(await call(1,h,'buy',invalid),400);
  }
  h=await call(1,h,'buy',pack(500,250));
  h=await call(1,h,'cook',grams(200));
  assert.deepEqual(h.stock.map(x=>[x.grams,x.opened]),[[50,true],[250,false]]);
  h=await call(1,h,'cook',grams(100));
  assert.equal(h.stock[0].grams,200);
  h=await call(1,h,'cook',grams(200));
  assert.equal(h.stock.length,0);
  assert.equal(h.preferred['cz:k0'],250);
  h=await call(1,h,'buy',pack(250,250));
  h=await call(1,h,'buy',pack(500,500));
  h=await call(1,h,'buy',pack(400,400,'sk'));
  h=await call(1,h,'buy',grams(300));
  assert.deepEqual(h.preferred,{'cz:k0':250,'sk:k0':400});
  assert.deepEqual((await call(2)).preferred,{});
});

test('old estimates stop reducing shopping and can be confirmed without a date',async()=>{
  const {call,db}=setup();
  let h=await call(1);
  h=await call(1,h,'buy',grams(500));
  h=await call(1,h,'cook',grams(300));
  h=await call(1,h,'list',grams(250));
  assert.equal(h.needs[0].grams,50);
  const later=async edit=>(await foodHome(db,1,{ingredients},edit,'2026-12-19')).body;
  h=await later();
  assert.equal(h.stock[0].review,true);
  assert.equal(h.stock[0].expired,false);
  assert.equal(h.needs[0].grams,250);
  h=await later({action:'edit',revision:h.revision,changes:[{k:'k0',id:h.stock[0].id,grams:200}]});
  assert.equal(h.needs[0].grams,50);
  assert.equal(h.stock[0].date,null);
  assert.equal(h.stock[0].review,false);
});

test('package search reads the country tag and net mass, not serving size or barcode duplicates',async()=>{
  const {gzipSync}=await import('node:zlib');
  const {packageGrams}=await import('../src/world-foods.js');
  assert.equal(packageGrams('0,5 kg'),500);
  for(const q of ['2 x 250 g','250 ml','1 l','250','200 g / 150 g','0 g']) assert.equal(packageGrams(q),null);
  const row={b:'8590000000001',n:'Tvaroh polotučný',r:0,ri:2,cz:1,q:'250 g',ss:'100 g'};
  const data=gzipSync([
    row,{...row,q:'300 g'},{...row,b:'8590000000002',q:'0,5 kg',cz:0,sk:1},
    {...row,b:'8590000000003',q:'125 g',n:'Tvaroh polotučný jahodový'},
    {...row,b:'8590000000004',q:'200 ml'},{...row,b:null,q:'400 g'}
  ].map(x=>JSON.stringify(x)).join('\n'));
  const ingredient={k:'quark',cs:row.n,en:'Quark'};
  const files={'recipes/current.json':{version:'1',format:1},'recipes/1/index.json':{ingredients:[ingredient],recipes:[]},
    'current.json':{version:'v',format:1},'v/names/p.json':{pol:[0,0,data.length,1]}};
  const env={USER_ID:1,RECIPES_ENABLED:'1',FOOD_CATALOG_R2:{get:async k=>k==='v/names-0.pack'?new Response(data):files[k]?{json:()=>Promise.resolve(files[k])}:null}};
  async function get(market){
    const url=new URL('https://local.test/app/api/recipes/packs?key=quark&market='+market);
    return handleRecipesApi(new Request(url),env,url,{signedIn:true});
  }
  assert.deepEqual((await (await get('cz')).json()).sizes,[250]);
  assert.deepEqual((await (await get('sk')).json()).sizes,[500]);
  assert.deepEqual((await (await get('intl')).json()).sizes,[]);
  assert.equal((await get('bad')).status,400);
});
