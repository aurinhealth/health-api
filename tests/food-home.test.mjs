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

function family() {
  const {db,sql}=setup();
  sql.exec("CREATE TABLE dashboard_profile(user_id INTEGER,id INTEGER,profile_json TEXT); INSERT INTO dashboard_profile VALUES(1,1,'{}'),(2,1,'{}'),(3,1,'{}')");
  const recipe={id:'rice',title:{cs:'Rýže',en:'Rice'},slot:'dinner',diet:'everything',kcal:600,carbs:80,protein:35,fat:16,
    ingredients:['k1','k2'],allergens:['soy'],carbSide:{kcal:300,carbs:60,protein:5,fat:1},at:[0,1]};
  const index={recipes:[recipe],ingredients:[...ingredients,{k:'u:chives',cs:'pažitka',en:'chives'}],byId:new Map([[recipe.id,recipe]])};
  const bucket={get:async()=>({text:async()=>JSON.stringify({servings_base:2,components:[
    {role:'base',items:[{untracked:{cs:'čerstvá pažitka',en:'chives'},grams:10}]},{role:'carb',items:[{k:'k2',grams:200}]},{role:'protein',items:[{k:'k1',grams:300}]}]})})};
  const api=async(uid,h,action,args={})=>{
    const response=await foodHome(scopedDb(db,uid),uid,index,h?{action,revision:h.revision,...args}:null,'2026-12-16',bucket);
    return response.status===200?response.body:response.status;
  };
  const proposal={date:'2026-12-17',meal:'dinner',recipe:'rice',want:{kcal:750,carbs:110}};
  async function linked(){
    const a=await api(1,await api(1),'invite');
    await api(2,await api(2),'join',{code:a.code});
    return api(1,await api(1),'shareMeal',proposal);
  }
  return {api,linked,proposal,db,sql,index,bucket};
}

test('two private budgets yield one dish, distinct portions and one ingredient total',async()=>{
  const {api,linked,proposal,db,index,sql}=family();
  const a=await linked();
  assert.equal(a.meals[0].parts[0].carb,1.5);
  const b=await api(2);
  assert.equal(b.meals[0].joined,false);
  assert.deepEqual((await api(3)).meals,[]);
  assert.equal((await planStock(db,2)).shared.length,0);
  const accept={...proposal,token:b.meals[0].token,want:{kcal:480,carbs:56},user_id:1,weight:123,diary:'private'};
  const joined=await api(2,b,'shareMeal',accept);
  assert.deepEqual(joined.meals[0].parts.map(p=>[p.mine,p.carb]),[[false,1.5],[true,0.6]]);
  const host=await api(1);
  assert.equal(host.needs.find(x=>x.k==='k2').grams,210);
  assert.equal(host.needs.find(x=>x.k==='k1').grams,300);
  assert.equal(host.needs.find(x=>x.k==='u:chives').grams,10);
  assert.doesNotMatch(JSON.stringify(host),/want|kcal|weight|diary|user_id|member:|profile|workout/);
  assert.doesNotMatch(sql.prepare('SELECT stock FROM food_home WHERE account=1').get().stock,/want|kcal|weight|diary|user_id/);
  for (const [uid,kcal] of [[1,750],[2,480]]) {
    const food={date:proposal.date,meals:[{type:'dinner',entries:[],suggestion:{kcal:600}}]};
    planMeals(index,food,{marks:{stock:await planStock(db,uid)}});
    assert.equal(food.meals[0].recipe.portion.kcal,kcal);
    assert.deepEqual(food.meals[0].entries,[]);
  }
  assert.equal(await api(1,a,'cookTogether',{token:a.meals[0].token}),409);
  const bought=await api(2,joined,'buy',{changes:[{k:'k2',grams:500}]});
  const cooked=await api(2,bought,'cookTogether',{token:joined.meals[0].token});
  assert.equal(cooked.stock[0].grams,290);
  assert.deepEqual(cooked.needs,[]);
  assert.equal(await api(1,await api(1),'cookTogether',{token:joined.meals[0].token}),409);
});

test('each member opts in, restrictions block acceptance and leaving removes the portion',async()=>{
  const {api,linked,proposal,sql}=family();
  const a=await linked();
  const accept={...proposal,token:a.meals[0].token};
  sql.prepare('UPDATE dashboard_profile SET profile_json=? WHERE user_id=2').run(JSON.stringify({dietAvoid:['soy']}));
  assert.equal(await api(2,await api(2),'shareMeal',accept),422);
  sql.exec("UPDATE dashboard_profile SET profile_json='{}' WHERE user_id=2");
  const b=await api(2,await api(2),'shareMeal',accept);
  const revised=await api(2,b,'shareMeal',{...accept,token:b.meals[0].token,want:{kcal:600}});
  assert.equal(revised.meals[0].parts.length,2);
  assert.equal(revised.needs.find(x=>x.k==='k2').grams,250);
  const left=await api(2,revised,'leave');
  assert.deepEqual(left.meals,[]);
  const host=await api(1);
  assert.equal(host.needs.find(x=>x.k==='k2').grams,150);
  assert.equal(await api(1,host,'cookTogether',{token:revised.meals[0].token}),409);
  const invite=await api(1,host,'invite');
  const rejoined=await api(2,left,'join',{code:invite.code});
  assert.equal(rejoined.meals[0].joined,false);
  const empty=await api(1,await api(1),'skipMeal',{...proposal,token:host.meals[0].token});
  assert.deepEqual(empty.meals,[]);
});

test('separate shopping lists add up and replacing one does not erase the other or the shared dish',async()=>{
  const {api,linked}=family();
  const a=await linked();
  await api(1,a,'list',grams(100));
  const b=await api(2,await api(2),'list',grams(300));
  assert.equal(b.needs.find(x=>x.k==='k0').grams,400);
  const updated=await api(1,await api(1),'list',grams(150));
  assert.equal(updated.needs.find(x=>x.k==='k0').grams,450);
  assert.equal(updated.needs.find(x=>x.k==='k2').grams,150);
});

test('recurring meals, manual sizes, private exceptions and individual portions',async()=>{
  const {syncHousehold}=await import('../src/food-home.js');
  const {api,linked,db,index,bucket}=family();
  const manual=[{id:'one',name:'Alex',size:0.5}];
  const slots=['2/dinner'];
  const today='2026-12-16';
  let home=await api(1,await linked(),'configure',{slots,manual});
  assert.deepEqual(home.planning.manual,manual);
  assert.deepEqual((await api(2)).planning.slots,[]);
  assert.equal(await api(1,home,'configure',{slots,manual:[{...manual[0],size:0}]}),400);
  const sync=async(uid,kcal)=>{
    const env={DB:scopedDb(db,uid),USER_ID:uid,FOOD_CATALOG_R2:bucket};
    const day={date:today,meals:[{type:'dinner',entries:[],recipe:{id:'rice'},suggestion:{kcal}}]};
    await syncHousehold(env,{stock:await planStock(env.DB,uid)},index,[day],{},today);
    return day.meals[0].recipe;
  };
  assert.equal((await sync(1,750)).shared.parts.find(p=>p.name==='Alex').whole,.5);
  home=await api(1);
  await sync(1,750);
  assert.equal((await api(1)).revision,home.revision);
  await api(2,await api(2),'configure',{slots,manual:[]});
  const meal=await sync(2,450);
  assert.equal(meal.shared.parts.length,3);
  assert.notEqual(meal.shared.parts[0].carb,meal.shared.parts[2].carb);
  const data={date:today,meal:'dinner',token:meal.shared.token,selected:[]};
  assert.equal(await api(2,await api(2),'attendees',data),400);
  home=await api(1,await api(1),'attendees',data);
  const first=h=>h.meals.find(x=>x.date===today);
  assert.equal(first(home).parts.length,2);
  home=await api(1,home,'moveSlot',{...data,token:first(home).token,destination:'2026-12-18'});
  assert.equal(first(home).parts.length,1);
  assert.equal(first(await api(2)).joined,true);
  assert.deepEqual(home.planning.removed,[today+'/dinner']);
  assert.equal((await sync(1,750)).shared,undefined);
  home=await api(1,home,'restoreSlot',data);
  assert.equal((await sync(1,750)).shared.parts.length,2);
  home=await api(1);
  home=await api(1,home,'deleteSlot',{...data,token:first(home).token});
  assert.equal(first(home).joined,false);
  assert.deepEqual((await api(2)).planning.removed,[]);
});

test('cooked rice edits change only the side, cooking extra or ambiguity never changes a diary',async()=>{
  const {riceRequest,applyRice}=await import('../src/rice-side.js');
  const {foodsForCoach,checkFoodCard}=await import('../src/coach-food-cards.js');
  const date='2026-12-16';
  const note={product:{name:'Chicken',calories_100g:600},enteredQuantity:1,enteredUnit:'portion',mealType:'dinner',
    riceSide:{grams:120,kcal:156,carbs:36,protein:3,fat:0,fiber:1,salt:0,sugar:0}};
  const before={id:1,kcal:600,carbs_g:50,protein_g:45,fat_g:20,fiber_g:5,note:JSON.stringify(note)};
  const foods=foodsForCoach([{date,entries:[before]}]);
  const msg='Místo 120g uvařené rýže jsem měl 130g.';
  const proposal=riceRequest(msg,foods,date).actions[0];
  const [card]=checkFoodCard(proposal,foods,'',date);
  assert.equal(card.kcal,613);
  assert.deepEqual(riceRequest('Uvařil jsem víc rýže',foods,date).actions,[]);
  assert.deepEqual(riceRequest(msg,[...foods,...foods],date).actions,[]);
  assert.deepEqual(riceRequest(msg,[],date).actions,[]);
  const db=createD1();
  db.userId=3;
  db.sqlite.exec('CREATE TABLE food_logs(id,user_id,kcal,carbs_g,protein_g,fat_g,fiber_g,note)');
  await db.prepare('INSERT INTO food_logs VALUES(1,3,600,50,45,20,5,?)').bind(before.note).run();
  await applyRice(db,before,note,card);
  const updated=await db.prepare('SELECT * FROM food_logs').first();
  assert.equal(updated.kcal,613);
  assert.equal(updated.fat_g,20);
  assert.equal(updated.carbs_g,53);
  assert.equal(updated.protein_g,45.25);
  assert.equal(JSON.parse(updated.note).riceSide.grams,130);
  await assert.rejects(applyRice(db,before,JSON.parse(before.note),card));
});
