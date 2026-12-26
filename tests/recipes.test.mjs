import test from 'node:test';
import { localToday } from '../src/user-time.js';
import assert from 'node:assert/strict';
import { build, coverage, untrackedKey, MIN_PER_CELL } from '../scripts/build-recipes.mjs';
import { handleRecipesApi, recipeIndex, filterRecipes, fitsDiet } from '../src/recipes.js';
import { withLang } from '../src/lang.js';

const recipe = (id, o = {}) => ({
  id, region: 'intl', slot: 'lunch', title: { cs: `Rýže ${id}`, en: `Rice ${id}` }, diet: { eating: 'everything', keto: false, lower_carb: false },
  allergens: [], total_min: 20, difficulty: 1, cuisine: 'czech',
  components: [{ role: 'carb', items: [{ k: 'usda_sr_legacy:168877', grams: 75, display: { cs: 'rýže 75 g', en: '75 g rice' } }] }],
  nutrition_per_serving: { kcal: 600.4, protein: 35.2, carbs: 80.6, fat: 12 }, phases: [{ steps: { cs: ['Uvařte.'], en: ['Cook.'] } }], ...o
});
const RECIPES = [
  recipe('a1'),
  recipe('a2', { slot: 'breakfast', diet: { eating: 'vegan', keto: false, lower_carb: false }, allergens: ['gluten'], title: { cs: 'Ovesná kaše', en: 'Porridge' } }),
  recipe('a3', { diet: { eating: 'pescatarian', keto: false, lower_carb: false }, allergens: ['fish'],
    components: [{ role: 'protein', items: [{ untracked: { cs: 'koriandr', en: 'coriander leaves' }, grams: 5, display: { cs: 'koriandr', en: 'coriander' } }] }] }),
  recipe('a4', { components: [{ role: 'protein', items: [{ k: 'usda_sr_legacy:173864', grams: 50, display: { cs: 'šunka', en: 'ham' } }] }] })
];

// An R2 bucket in memory with ranged reads.
function bucketOf(files) {
  const reads = [];
  return {
    reads,
    async get(key, opts) {
      reads.push(key);
      if (!(key in files)) return null;
      let text = files[key];
      if (opts?.range) text = Buffer.from(text).subarray(opts.range.offset, opts.range.offset + opts.range.length).toString();
      return { json: async () => JSON.parse(text), text: async () => text };
    }
  };
}
function env(on = true) {
  const b = build(RECIPES);
  assert.deepEqual(b.problems, []);
  return { RECIPES_ENABLED: on ? 'true' : 'false', FOOD_CATALOG_R2: bucketOf({ 'recipes/current.json': JSON.stringify({ format: 1, version: b.version }), [`recipes/${b.version}/index.json`]: JSON.stringify(b.index), [`recipes/${b.version}/details.txt`]: b.details }) };
}
const call = (e, path, { lang = 'en', signedIn = true, headers = {} } = {}) => withLang(lang, () => handleRecipesApi(new Request('https://x.test' + path, { headers }), e, new URL('https://x.test' + path), { signedIn }));

test('build: index, offsets, groups and the untracked key', () => {
  const b = build(RECIPES);
  assert.equal(b.index.recipes.length, 4);
  assert.match(b.version, /^r[0-9a-f]{12}$/);
  for (const r of b.index.recipes) assert.equal(JSON.parse(Buffer.from(b.details).subarray(r.at[0], r.at[0] + r.at[1]).toString()).id, r.id);
  assert.equal(untrackedKey({ untracked: { en: 'Coriander leaves' } }), 'u:coriander_leaves');
  assert.deepEqual(b.index.groups.coriander, ['u:coriander_leaves']);
  assert.deepEqual(b.index.groups.pork, ['usda_sr_legacy:173864']);
  assert.equal(b.index.recipes.find(r => r.id === 'a1').kcal, 600);
  assert.equal(b.index.recipes.find(r => r.id === 'a1').onePot, false);
  // The components hold the whole recipe: the carb side is per portion.
  const batch = build([recipe('b4', { servings_base: 4, nutrition_per_component: [{ role: 'carb', kcal: 1200, carbs: 260, protein: 24, fat: 4 }, { role: 'protein', kcal: 800 }] })]);
  assert.deepEqual(batch.index.recipes[0].carbSide, { kcal: 300, carbs: 65, protein: 6, fat: 1 });
});

test('build: reports a duplicate id, an unknown allergen and an unnamed ingredient', () => {
  const b = build([recipe('x'), recipe('x'), recipe('y', { allergens: ['nuts'], components: [{ items: [{ k: 'extra:nothing', grams: 1 }] }] })]);
  assert.deepEqual(b.problems, ['x: twice', 'y: allergen nuts', 'y: no name for extra:nothing']);
});

test('coverage counts what the planner can offer per region and diet', () => {
  const rows = coverage(build(RECIPES).index.recipes);
  const cell = (region, slot, diet) => rows.find(r => r.region === region && r.slot === slot && r.diet === diet);
  assert.equal(cell('intl', 'lunch', 'everything').n, 3);
  assert.equal(cell('intl', 'lunch', 'pescatarian').n, 1);
  assert.equal(cell('cz', 'breakfast', 'vegan').n, 1);
  assert.equal(cell('intl', 'lunch', 'everything').ok, 3 >= MIN_PER_CELL);
});

test('diets: a vegan dish suits everyone, meat only "everything"', () => {
  assert.equal(fitsDiet('vegan', 'vegetarian'), true);
  assert.equal(fitsDiet('everything', 'pescatarian'), false);
  assert.equal(fitsDiet('pescatarian', 'pescatarian'), true);
  assert.equal(fitsDiet('everything', undefined), true);
});

test('filters: slot, diet, allergen, ingredient key, group and text', async () => {
  const index = await recipeIndex(env().FOOD_CATALOG_R2);
  const ids = o => filterRecipes(index, o).map(r => r.id);
  assert.deepEqual(ids({ slot: 'breakfast' }), ['a2']);
  assert.deepEqual(ids({ diet: 'pescatarian' }), ['a2', 'a3']);
  // The ham of a4 may have gluten.
  assert.deepEqual(ids({ exclude: 'gluten,fish' }), ['a1']);
  assert.deepEqual(ids({ exclude: 'fish' }), ['a1', 'a2', 'a4']);
  assert.deepEqual(ids({ exclude: 'usda_sr_legacy:173864' }), ['a1', 'a2', 'a3']);
  assert.deepEqual(ids({ exclude: 'pork,coriander' }), ['a1', 'a2']);
  assert.deepEqual(ids({ q: 'ovesna' }), ['a2']);
  assert.deepEqual(ids({ q: 'porridge' }), ['a2']);
});

test('routes: 404 while off, 401 signed out, list with pages, detail in the language', async () => {
  assert.equal((await call(env(false), '/app/api/recipes')).status, 404);
  assert.equal(await call(env(), '/app/api/food/recipes'), undefined);
  const e = env();
  assert.equal((await call(e, '/app/api/recipes', { signedIn: false })).status, 401);
  const list = await (await call(e, '/app/api/recipes?limit=3')).json();
  assert.equal(list.total, 4);
  assert.equal(list.recipes.length, 3);
  assert.equal(list.next, '3');
  assert.equal(list.recipes[0].title, 'Rice a1');
  const last = await (await call(e, '/app/api/recipes?limit=3&cursor=3')).json();
  assert.deepEqual(last.recipes.map(r => r.id), ['a4']);
  assert.equal(last.next, null);
  const cs = await (await call(e, '/app/api/recipes/a2', { lang: 'cs' })).json();
  assert.equal(cs.recipe.title, 'Ovesná kaše');
  assert.deepEqual(cs.recipe.phases[0].steps, ['Uvařte.']);
  // Each tracked item carries its plain name for today's portion.
  const rice = await (await call(e, '/app/api/recipes/a1', { lang: 'cs' })).json();
  assert.ok(rice.recipe.components[0].items[0].name);
  assert.equal((await call(e, '/app/api/recipes/nope')).status, 404);
});

test('"owner" and listed ids open the library to those accounts only', async () => {
  const owner = { ...env(), RECIPES_ENABLED: 'owner', USER_IS_OWNER: true };
  assert.equal((await call(owner, '/app/api/recipes?limit=1')).status, 200);
  assert.equal((await call({ ...owner, USER_IS_OWNER: false }, '/app/api/recipes?limit=1')).status, 404);
  assert.equal((await call({ ...owner, USER_IS_OWNER: undefined }, '/app/api/recipes/marks')).status, 404);
  const listed = { ...env(), RECIPES_ENABLED: 'owner,6', USER_IS_OWNER: false, USER_ID: 6 };
  assert.equal((await call(listed, '/app/api/recipes?limit=1')).status, 200);
  assert.equal((await call({ ...listed, USER_ID: 7 }, '/app/api/recipes?limit=1')).status, 404);
  assert.equal((await call({ ...listed, USER_ID: 16 }, '/app/api/recipes?limit=1')).status, 404);
});

test('index route answers 304 for the version the app has', async () => {
  const e = env();
  const first = await call(e, '/app/api/recipes/index');
  assert.equal(first.status, 200);
  const body = await first.json();
  assert.equal(body.recipes.length, 4);
  assert.ok(body.groups.pork);
  const again = await call(e, '/app/api/recipes/index', { headers: { 'If-None-Match': first.headers.get('ETag') } });
  assert.equal(again.status, 304);
});

test('no published library answers 503', async () => {
  const e = { RECIPES_ENABLED: 'true', FOOD_CATALOG_R2: bucketOf({}) };
  assert.equal((await call(e, '/app/api/recipes')).status, 503);
});

test('unknown filters are refused, never ignored; odd paths are 404', async () => {
  const e = env();
  for (const q of ['diet=vegann', 'exclude=nuts', 'exclude=constructor', 'exclude=__proto__']) assert.equal((await call(e, '/app/api/recipes?' + q)).status, 400, q);
  const upper = await (await call(e, '/app/api/recipes?diet=Vegan&exclude=Gluten')).json();
  assert.deepEqual(upper.recipes.map(r => r.id), []);
  assert.deepEqual((await (await call(e, '/app/api/recipes?exclude=GLUTEN,Pork')).json()).recipes.map(r => r.id), ['a1', 'a3']);
  assert.equal((await call(e, '/app/api/recipes/%E0%A4%A')).status, 404);
});

test('a weak or listed ETag still gets 304', async () => {
  const e = env(), tag = (await call(e, '/app/api/recipes/index')).headers.get('ETag');
  const again = await call(e, '/app/api/recipes/index', { headers: { 'If-None-Match': `"old", W/${tag}` } });
  assert.equal(again.status, 304);
  assert.equal(again.headers.get('Cache-Control'), 'private, max-age=86400');
});

test('build: a recipe without id or diet is a problem, not a crash', () => {
  assert.deepEqual(build([{ id: 'z', title: { cs: 'a', en: 'a' } }]).problems, ['z: id, title or diet missing']);
});

test('saved and hidden recipes: set, replace, remove, refuse unknown, origin', async () => {
  const { createD1 } = await import('./helpers/d1.mjs');
  const e = { ...env(), DB: createD1(), USER_ID: 7 };
  const put = (body, origin = 'https://x.test') => withLang('en', () => handleRecipesApi(new Request('https://x.test/app/api/recipes/marks', { method: 'PUT', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), e, new URL('https://x.test/app/api/recipes/marks'), { signedIn: true }));
  assert.deepEqual(await (await call(e, '/app/api/recipes/marks')).json(), { status: 'ok', saved: [], hidden: [] });
  assert.deepEqual((await (await put({ id: 'a1', mark: 'saved' })).json()).saved, ['a1']);
  const hidden = await (await put({ id: 'a1', mark: 'hidden' })).json();
  assert.deepEqual([hidden.saved, hidden.hidden], [[], ['a1']]);
  assert.deepEqual((await (await put({ id: 'a1', mark: null })).json()).hidden, []);
  assert.equal((await put({ id: 'nope', mark: 'saved' })).status, 404);
  assert.equal((await put({ id: 'a1', mark: 'liked' })).status, 400);
  assert.equal((await put({ id: 'a1', mark: 'saved' }, 'https://evil.test')).status, 403);
  e.USER_ID = 8;
  assert.deepEqual((await (await call(e, '/app/api/recipes/marks')).json()).saved, []);
  assert.equal((await withLang('en', () => handleRecipesApi(new Request('https://x.test/app/api/recipes/a1', { method: 'PUT' }), e, new URL('https://x.test/app/api/recipes/a1'), { signedIn: true }))).status, 404);
});

test('Swap puts a dish on the meal for its cooking period; bad input and other origins are refused', async () => {
  const { createD1 } = await import('./helpers/d1.mjs');
  const { mealPlan } = await import('../src/recipes.js');
  const DAY = localToday();
  const e = { ...env(), DB: createD1(), USER_ID: 7 };
  const put = (body, origin = 'https://x.test') => withLang('en', () => handleRecipesApi(new Request('https://x.test/app/api/recipes/plan', { method: 'PUT', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), e, new URL('https://x.test/app/api/recipes/plan'), { signedIn: true }));
  assert.equal((await put({ start: DAY, meal: 'lunch', id: 'a1' })).status, 200);
  assert.deepEqual(await mealPlan(e.DB, 7, DAY), { lunch: 'a1' });
  assert.deepEqual(await mealPlan(e.DB, 8, DAY), {});
  assert.equal((await put({ start: DAY, meal: 'lunch', id: null })).status, 200);
  assert.deepEqual(await mealPlan(e.DB, 7, DAY), {});
  assert.equal((await put({ start: 'x', meal: 'lunch', id: 'a1' })).status, 400);
  assert.equal((await put({ start: DAY, meal: 'brunch', id: 'a1' })).status, 400);
  assert.equal((await put({ start: DAY, meal: 'lunch', id: 'nope' })).status, 400);
  assert.equal((await put({ start: DAY, meal: 'lunch', id: 'a1' }, 'https://evil.test')).status, 403);
  assert.equal((await call(e, '/app/api/recipes/plan')).status, 404);
});

test('"I don\'t eat" in the profile: cleaned, at most 40', async () => {
  const { normalizeDiet, AVOID_MAX } = await import('../src/diet.js');
  assert.deepEqual(normalizeDiet({ dietAvoid: ['Gluten', 'pork', 'usda_sr_legacy:169251', 'u:coriander_leaves', 'x', 'drop table', 'pork', 7] }).dietAvoid, ['gluten', 'pork', 'usda_sr_legacy:169251', 'u:coriander_leaves']);
  assert.deepEqual(normalizeDiet({}).dietAvoid, []);
  assert.equal(normalizeDiet({ dietAvoid: Array.from({ length: 60 }, (_, i) => 'u:item' + i) }).dietAvoid.length, AVOID_MAX);
});

test('shopping list: grams summed by servings, carb side apart, by section, pantry and water apart', async () => {
  const { sectionOf, roundGrams, parseItems, PANTRY } = await import('../src/shopping.js');
  const e = env();
  const list = await (await call(e, '/app/api/recipes/shopping?items=a1:3:4,a4:2,a3:1', { lang: 'cs' })).json();
  const all = list.sections.flatMap(s => s.items);
  // Rice is the carb side: 75 g x 4; ham 50 g x 2; coriander leaves 5 g.
  assert.equal(all.find(i => i.k === 'usda_sr_legacy:168877').grams, 300);
  assert.equal(all.find(i => i.k === 'usda_sr_legacy:173864').grams, 100);
  assert.equal(list.sections[0].key, "produce", JSON.stringify(list));
  assert.equal((await call(e, '/app/api/recipes/shopping?items=a1:0')).status, 400);
  assert.equal((await call(e, '/app/api/recipes/shopping')).status, 400);
  assert.deepEqual(parseItems('a:2,b:3:5'), [{ id: 'a', servings: 2, carb: 2 }, { id: 'b', servings: 3, carb: 5 }]);
  assert.equal(parseItems(Array.from({ length: 21 }, (_, i) => `r${i}:1`).join(',')), null);
  assert.deepEqual(['Rice, white, raw', 'Chicken breast, raw', 'Greek yogurt', 'Tomatoes, canned, chopped', 'Tomato', 'Almonds'].map(sectionOf),
    ['dry', 'meat', 'dairy', 'jars', 'produce', 'nuts']);
  assert.ok(PANTRY.test('Olive oil') && PANTRY.test('Salt') && !PANTRY.test('Almond butter'));
  assert.deepEqual([3.2, 22, 151].map(roundGrams), [3, 25, 160]);
  assert.deepEqual(['Strawberries', 'Watermelon'].map(sectionOf), ['produce', 'produce']);
});

test('shopping list: tins by the recipes\' usual size, a drained tin at 60 % of its weight', async () => {
  const { tins } = await import('../src/shopping.js');
  assert.equal(tins(280, { size: 400, unit: 'g', drained: true }), '2 plechovky po 400 g');
  assert.equal(tins(240, { size: 400, unit: 'g', drained: true }), '1 plechovka po 400 g');
  assert.equal(tins(2100, { size: 400, unit: 'g' }), '6 plechovek po 400 g');
  assert.equal(tins(120, { size: 400, unit: 'ml' }), '1 plechovka po 400 ml');
  assert.equal(tins(120, null), null);
  const { build } = await import('../scripts/build-recipes.mjs');
  const item = (cs, grams) => ({ k: 'usda_sr_legacy:173801', grams, display: { cs, en: 'chickpeas' } });
  const recipe = (id, cs) => ({ id, slot: 'lunch', region: 'cz', title: { cs: id, en: id }, diet: { eating: 'vegan' }, components: [{ items: [item(cs, 140)] }] });
  const { index } = build([recipe('t1', 'cizrna z plechovky 140 g (okapaná, z plechovky 400 g)'), recipe('t2', 'cizrna 140 g (okapaná, plechovka 400 g)'), recipe('t3', 'cizrna 140 g (plechovka 240 g)')],
    { extra: [{ k: 'usda_sr_legacy:173801', cs: 'cizrna', en: 'Chickpeas, canned' }] });
  assert.deepEqual(index.ingredients[0].tin, { size: 400, unit: 'g', drained: true });
});

test('the library and a recipe say what of "I don\'t eat" they have', async () => {
  const e = env();
  e.USER_ID = 7;
  e.DB = { prepare: () => ({ bind: () => ({ first: async () => ({ profile_json: JSON.stringify({ dietAvoid: ['fish', 'pork', 'u:coriander_leaves'] }) }) }) }) };
  const list = await (await call(e, '/app/api/recipes?limit=10')).json();
  const by = id => list.recipes.find(r => r.id === id);
  assert.deepEqual(by('a3').avoid, ['fish', 'coriander leaves']);
  assert.ok(by('a4').avoid.includes('pork'));
  assert.equal(by('a2').avoid, undefined);
  const detail = await (await call(e, '/app/api/recipes/a3')).json();
  assert.deepEqual(detail.recipe.avoid, ['fish', 'coriander leaves']);
  assert.equal((await (await call(e, '/app/api/recipes/a1')).json()).recipe.avoid, undefined);
  // Without a profile nothing is said.
  delete e.DB;
  assert.equal((await (await call(e, '/app/api/recipes/a3')).json()).recipe.avoid, undefined);
});

test('build includes giFriendly boolean in index.recipes', () => {
  const b = build([
    recipe('g1', { gi_friendly: true }),
    recipe('g2', { gi_friendly: false })
  ]);
  assert.equal(b.index.recipes.find(r => r.id === 'g1').giFriendly, true);
  assert.equal(b.index.recipes.find(r => r.id === 'g2').giFriendly, false);
});

test('region filter: intl excludes cz-only, cz includes both, invalid region is 400', async () => {
  const b = build([
    recipe('c1', { region: 'cz' }),
    recipe('i1', { region: 'intl' })
  ]);
  const e = { RECIPES_ENABLED: 'true', FOOD_CATALOG_R2: bucketOf({ 'recipes/current.json': JSON.stringify({ format: 1, version: b.version }), [`recipes/${b.version}/index.json`]: JSON.stringify(b.index), [`recipes/${b.version}/details.txt`]: b.details }) };
  const intl = await (await call(e, '/app/api/recipes?region=intl')).json();
  assert.deepEqual(intl.recipes.map(r => r.id), ['i1']);
  const cz = await (await call(e, '/app/api/recipes?region=cz')).json();
  assert.deepEqual(cz.recipes.map(r => r.id), ['c1', 'i1']);
  assert.equal((await call(e, '/app/api/recipes?region=us')).status, 400);
});

test('shopping list classifies tuna in water, chives, capers, margarine and spices properly', async () => {
  const { sectionOf, PANTRY } = await import('../src/shopping.js');
  assert.equal(sectionOf('Tuna in water'), 'jars');
  assert.equal(sectionOf('chives'), 'produce');
  assert.equal(sectionOf('fresh sage'), 'produce');
  assert.equal(sectionOf('capers'), 'jars');
  assert.equal(sectionOf('Margarine'), 'dairy');
  for (const spice of ['allspice', 'cloves', 'bicarbonate of soda', 'saffron', 'ground coriander', 'star anise', 'chilli powder', 'ground caraway']) {
    assert.ok(PANTRY.test(spice), `expected PANTRY to match ${spice}`);
  }
});

test('ensureMarks/ensurePlans run DDL once per DB and saveMealPlan skips identical rewrites', async () => {
  const { createD1 } = await import('./helpers/d1.mjs');
  const { setRecipeMark, saveMealPlan } = await import('../src/recipes.js');
  const db = createD1();
  let ddlCount = 0;
  const origPrepare = db.prepare.bind(db);
  db.prepare = sql => {
    if (/^\s*CREATE TABLE/i.test(sql)) ddlCount++;
    return origPrepare(sql);
  };
  const index = await recipeIndex(env().FOOD_CATALOG_R2);
  await setRecipeMark(db, 7, index, { id: 'a1', mark: 'saved' });
  await setRecipeMark(db, 7, index, { id: 'a2', mark: 'saved' });
  await saveMealPlan(db, 7, '2026-12-03', { lunch: 'a1' });
  await saveMealPlan(db, 7, '2026-12-03', { lunch: 'a1' });
  assert.equal(ddlCount, 2);
  const row1 = await db.prepare('SELECT created_at FROM meal_plans WHERE user_id=7 AND start=? AND meal=?').bind('2026-12-03', 'lunch').first();
  await new Promise(r => setTimeout(r, 10));
  await saveMealPlan(db, 7, '2026-12-03', { lunch: 'a1' });
  const row2 = await db.prepare('SELECT created_at FROM meal_plans WHERE user_id=7 AND start=? AND meal=?').bind('2026-12-03', 'lunch').first();
  assert.equal(row1.created_at, row2.created_at);
});

test('shopping list includes piece metadata for eggs and garlic and structured tin info', async () => {
  const { build } = await import('../scripts/build-recipes.mjs');
  const { pieceInfo } = await import('../src/shopping.js');
  assert.deepEqual(pieceInfo('Egg, whole, raw', 165), { count: 3, unitKey: 'egg', gramPerUnit: 55 });
  assert.deepEqual(pieceInfo('Garlic, raw', 20), { count: 4, unitKey: 'clove', gramPerUnit: 5 });
  assert.equal(pieceInfo('Eggplant, raw', 200), null);
  assert.equal(pieceInfo('Garlic powder', 10), null);
  const b = build([
    recipe('p1', {
      components: [{
        role: 'protein',
        items: [
          { k: 'usda_sr_legacy:171287', grams: 110, display: { cs: '2 vejce', en: '2 eggs' } },
          { k: 'usda_sr_legacy:169230', grams: 15, display: { cs: '3 stroužky česneku', en: '3 cloves garlic' } },
          { k: 'usda_sr_legacy:173801', grams: 240, display: { cs: 'cizrna (okapaná, z plechovky 400 g)', en: 'chickpeas' } }
        ]
      }]
    })
  ], {
    extra: [
      { k: 'usda_sr_legacy:171287', cs: 'vejce', en: 'Egg, whole, raw' },
      { k: 'usda_sr_legacy:169230', cs: 'česnek', en: 'Garlic, raw' },
      { k: 'usda_sr_legacy:173801', cs: 'cizrna', en: 'Chickpeas, canned' }
    ]
  });
  const e = { RECIPES_ENABLED: 'true', FOOD_CATALOG_R2: bucketOf({ 'recipes/current.json': JSON.stringify({ format: 1, version: b.version }), [`recipes/${b.version}/index.json`]: JSON.stringify(b.index), [`recipes/${b.version}/details.txt`]: b.details }) };
  const list = await (await call(e, '/app/api/recipes/shopping?items=p1:2', { lang: 'cs' })).json();
  const all = list.sections.flatMap(s => s.items);
  const eggs = all.find(i => i.k === 'usda_sr_legacy:171287');
  assert.deepEqual({ count: eggs.count, unitKey: eggs.unitKey, gramPerUnit: eggs.gramPerUnit }, { count: 4, unitKey: 'egg', gramPerUnit: 55 });
  const garlic = all.find(i => i.k === 'usda_sr_legacy:169230');
  assert.deepEqual({ count: garlic.count, unitKey: garlic.unitKey, gramPerUnit: garlic.gramPerUnit }, { count: 6, unitKey: 'clove', gramPerUnit: 5 });
  const chickpeas = all.find(i => i.k === 'usda_sr_legacy:173801');
  assert.deepEqual(chickpeas.tin, { size: 400, unit: 'g', drained: true });
});

test('an allergen a recipe only may contain (check_label) keeps it out, for each of the 14', async () => {
  const { ALLERGENS } = await import('../src/recipes.js');
  for (const a of ALLERGENS) {
    const other = ALLERGENS.find(x => x !== a);
    const { index } = build([recipe('sure', { allergens: [a] }), recipe('maybe', { check_label: [a] }), recipe('both', { allergens: [a], check_label: [a] }), recipe('free', { check_label: [other] })]);
    index.searchText = new Map(index.recipes.map(r => [r.id, '']));
    assert.deepEqual(filterRecipes(index, { exclude: a }).map(r => r.id), ['free'], a);
    assert.equal(filterRecipes(index, {}).length, 4);
    assert.deepEqual(index.recipes.find(r => r.id === 'both').maybe, []);
  }
  assert.deepEqual(build([recipe('x', { check_label: ['nuts'] })]).problems, ['x: check_label nuts']);
});

test('an index built before "maybe" offers nothing to who avoids an allergen', async () => {
  const { index } = build(RECIPES);
  for (const r of index.recipes) delete r.maybe;
  index.searchText = new Map(index.recipes.map(r => [r.id, '']));
  assert.equal(filterRecipes(index, { exclude: 'gluten' }).length, 0);
  assert.equal(filterRecipes(index, { exclude: 'pork' }).length, 3);
});

test('the library marks an allergen the recipe only may contain', async () => {
  const { avoidHits } = await import('../src/recipes.js');
  const { index } = build([recipe('m', { check_label: ['mustard'] })]);
  assert.deepEqual(avoidHits(index, index.recipes[0], ['mustard', 'milk']), ['mustard']);
});

test('an ingredient brings what some brands contain, whether or not the recipe says so', async () => {
  const { mayContain, MAY_CONTAIN } = await import('../scripts/build-recipes.mjs');
  const { ALLERGENS } = await import('../src/recipes.js');
  for (const [, list] of MAY_CONTAIN) assert.ok(list.every(a => ALLERGENS.includes(a)));
  for (const [name, a] of [['Ham', 'milk'], ['Frankfurters', 'gluten'], ['grated horseradish', 'sulphites'], ['Bread, white', 'milk'], ['Bagel', 'eggs'], ['Pasta, dry', 'eggs'],
    ['Pickles', 'mustard'], ['Tamari (soy sauce)', 'gluten'], ['Thai curry paste (red or green)', 'fish'], ['Curry powder', 'celery']]) assert.ok(mayContain(name).includes(a), `${name} ${a}`);
  for (const name of ['Chicken breast, raw', 'Rice, white, raw', 'mustard seeds', 'Hamburger', 'Onion', 'Egg']) assert.deepEqual(mayContain(name), [], name);
  // Ham in a recipe without check_label.
  const { index } = build([RECIPES[3]]);
  assert.deepEqual(index.recipes[0].maybe, ['gluten', 'soy', 'milk', 'celery', 'mustard']);
  assert.deepEqual((await (await call(env(), '/app/api/recipes/a4')).json()).recipe.mayContain, ['gluten', 'soy', 'milk', 'celery', 'mustard']);
});

test('pork covers shop-bought frankfurters and sausages, spicy the curry paste', async () => {
  const { GROUPS } = await import('../scripts/build-recipes.mjs');
  for (const name of ['Frankfurters', 'Sausage', 'pork sausages', 'Salami', 'Pepperoni', 'Mortadella', 'Bacon']) assert.ok(GROUPS.pork.test(name), name);
  for (const name of ['Chicken breast, raw', 'Champignons', 'Hamburger bun']) assert.ok(!GROUPS.pork.test(name), name);
  assert.ok(GROUPS.spicy.test('Thai curry paste (red or green)'));
  assert.ok(!GROUPS.spicy.test('Curry powder'));
});

test('a profile that cannot be read: no planning, and the library answers 503 instead of an unmarked recipe', async () => {
  const { planningProfile } = await import('../src/recipes.js');
  const dbOf = first => ({ prepare: () => ({ bind: () => ({ first }) }) });
  const broken = dbOf(async () => { throw new Error('D1 down'); });
  const saved = { dietEating: 'vegan', dietAvoid: ['milk'] };
  await assert.rejects(planningProfile(broken, 7, null));
  await assert.rejects(planningProfile(broken, 7, saved));
  // The day's own read failed (null), but there is a saved profile.
  await assert.rejects(planningProfile(dbOf(async () => ({ profile_json: JSON.stringify(saved) })), 7, null));
  await assert.rejects(planningProfile(dbOf(async () => ({ profile_json: '{broken' })), 7, {}));
  // A new user has no profile: recipes without a filter are right.
  assert.equal(await planningProfile(dbOf(async () => null), 7, null), null);
  assert.deepEqual(await planningProfile(dbOf(async () => ({ profile_json: JSON.stringify(saved) })), 7, { cookOften: 'daily' }), { cookOften: 'daily', ...saved });
  const e = { ...env(), DB: broken, USER_ID: 7 };
  assert.equal((await call(e, '/app/api/recipes')).status, 503);
  assert.equal((await call(e, '/app/api/recipes/a1')).status, 503);
});

test('after paused health data no recipe is planned until the list is checked', async () => {
  const { planningProfile, keepAvoid } = await import('../src/recipes.js');
  const { normalizeProfile } = await import('../src/energy-profile.js');
  const db = saved => ({ prepare: () => ({ bind: () => ({ first: async () => ({ profile_json: JSON.stringify(saved) }) }) }) });
  await assert.rejects(planningProfile(db({ avoidAsk: true }), 7, {}), error => error.code === 'check_avoid');
  // Saving something else keeps the question; checking the list, also an empty one, ends it.
  assert.equal(keepAvoid({}, { goal: 'lose' }, { avoidAsk: true }).avoidAsk, true);
  assert.equal(keepAvoid({ dietAvoid: [] }, { dietAvoid: [] }, { avoidAsk: true }).avoidAsk, true);
  assert.equal(keepAvoid({ dietAvoid: [] }, { dietAvoid: [], avoidChecked: true }, { avoidAsk: true }).avoidAsk, undefined);
  // An app without the list doesn't delete it; a list that could not be read is asked for.
  assert.deepEqual(keepAvoid({ dietAvoid: [] }, {}, { dietAvoid: ['milk'] }), { dietAvoid: ['milk'] });
  // An old copy of the whole profile (another phone) takes nothing off the list, only the list's own screen does.
  const saved = { dietAvoid: ['milk'] }, save = (sent, before = saved) => keepAvoid(normalizeProfile(sent), sent, before).dietAvoid;
  assert.deepEqual(save({ dietAvoid: [] }), ['milk']);
  assert.deepEqual(save({ dietAvoid: ['eggs'] }), ['milk', 'eggs']);
  assert.deepEqual(save({ dietAvoid: ['eggs'], avoidChecked: true }), ['eggs']);
  assert.deepEqual(save({ dietAvoid: [], avoidChecked: true }), []);
  assert.deepEqual(save({ avoidChecked: true }), ['milk']);
  // While the check waits, an old copy doesn't bring the deleted list back.
  assert.deepEqual(save({ dietAvoid: ['milk'] }, { avoidAsk: true }), []);
  // The other ways a profile is saved (setup, coach cards, sports) keep it through normalizeProfile.
  assert.equal(normalizeProfile({ goal: 'maintain', avoidAsk: true }).avoidAsk, true);
  assert.equal('avoidAsk' in normalizeProfile({ goal: 'maintain' }), false);
  // The library says the list waits, so an unmarked recipe doesn't look safe.
  const e = { ...env(), DB: db({ avoidAsk: true }), USER_ID: 7 };
  assert.equal((await (await call(e, '/app/api/recipes')).json()).avoidCheck, true);
  assert.equal((await (await call(e, '/app/api/recipes/a1')).json()).avoidCheck, true);
});
