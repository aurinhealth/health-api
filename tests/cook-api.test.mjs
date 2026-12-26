// The app's Household requests: the planned week with cook days alone and in a
// linked household, moving a cook day, the cooking steps and the week's list.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { withLang } from '../src/lang.js';
import { scopedDb } from '../src/tenancy.js';
import { build } from '../scripts/build-recipes.mjs';
import { handleRecipesApi, recipeIndex, saveMealPlan } from '../src/recipes.js';
import { handleHouseholdApi, getUserHouseholdContext, saveHouseholdMealPlan, HOUSEHOLD_CONSENT_VERSIONS } from '../src/household.js';
import { planCooking, isCookDay } from '../src/cook-plan.js';
import { shift } from '../src/cook-days.js';
import { cookGuide, timersOf, heatOf, scaleText } from '../src/cook-guide.js';
import { localToday } from '../src/user-time.js';

const AGREED = HOUSEHOLD_CONSENT_VERSIONS[0];
const sql = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const TODAY = localToday(), WEEKDAY = (new Date(TODAY + 'T12:00:00Z').getUTCDay() + 6) % 7;

const dish = (id, o = {}) => ({
  id, region: 'intl', slot: 'dinner', title: { cs: `Kuře ${id}`, en: `Chicken ${id}` }, diet: { eating: 'everything', keto: false, lower_carb: false }, allergens: [],
  prep_min: 10, cook_min: 25, time_min: 35, total_min: 35, difficulty: 1, servings_base: 2, meal_prep: { fridge_days: 3, freezer: false }, lunchbox: { reheat: true },
  components: [
    { role: 'protein', items: [{ k: 'usda_sr_legacy:171077', grams: 300, cooked_yield: 0.75, display: { cs: 'kuřecí prsa 300 g', en: '300 g chicken breast' } }] },
    { role: 'carb', items: [{ k: 'usda_sr_legacy:168877', grams: 150, cooked_yield: 2.8, display: { cs: 'rýže 150 g', en: '150 g rice' } }] }
  ],
  nutrition_per_serving: { kcal: 700, protein: 45, carbs: 70, fat: 15 }, nutrition_per_component: [{ role: 'carb', kcal: 540, carbs: 118, protein: 10, fat: 1 }],
  phases: [
    { type: 'cook', min: 25, title: { cs: 'Vaření', en: 'Cook' }, steps: {
      en: ['Simmer the rice in 300 ml of water for 12 minutes.', 'Fry the chicken for 5–6 minutes per side. It is done at 74 °C in the thickest part.'],
      cs: ['Rýži vař v 300 ml vody 12 minut.', 'Kuře opékej 5–6 minut z každé strany. Hotové je při 74 °C v nejsilnějším místě.'] } }
  ], ...o
});
function setup(profiles = {}) {
  const core = createD1();
  core.sqlite.exec(sql('../staging/schema.sql'));
  core.sqlite.exec(sql('../migrations/0013_cookbook_and_consents.sql'));
  core.sqlite.exec(sql('../migrations/0045_households.sql'));
  const b = build(['d1', 'd2', 'd3', 'd4', 'd5', 'd6'].map(id => dish(id)).concat(dish('milky', { allergens: ['milk'], check_label: ['milk', 'celery'] })));
  assert.deepEqual(b.problems, []);
  const files = { 'recipes/current.json': JSON.stringify({ format: 1, version: b.version }), [`recipes/${b.version}/index.json`]: JSON.stringify(b.index), [`recipes/${b.version}/details.txt`]: b.details };
  const FOOD_CATALOG_R2 = { async get(key, opts) {
    if (!(key in files)) return null;
    const text = opts?.range ? Buffer.from(files[key]).subarray(opts.range.offset, opts.range.offset + opts.range.length).toString() : files[key];
    return { json: async () => JSON.parse(text), text: async () => text };
  } };
  for (const [id, name] of [[10, 'Petr'], [20, 'Marie']]) {
    core.sqlite.prepare('INSERT INTO users(id, email, name) VALUES(?,?,?)').run(id, `${name}@example.test`, name);
    core.sqlite.prepare('INSERT INTO dashboard_profile(user_id, id, profile_json) VALUES(?, 1, ?)').run(id, JSON.stringify(profiles[id] || {}));
  }
  return { core, env: id => ({ RECIPES_ENABLED: 'true', DB: scopedDb(core, id), RAW_DB: core, USER_ID: id, USER_EMAIL: `u${id}@example.test`, FOOD_CATALOG_R2 }) };
}
const call = async (env, method, path, body, { handler = handleRecipesApi, headers = {}, lang = 'en', origin = 'https://aurin.health' } = {}) => {
  const url = 'https://aurin.health' + path, request = new Request(url, { method, headers: { ...(method === 'GET' ? {} : { Origin: origin }), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const response = await withLang(lang, () => handler(request, env, new URL(url), { signedIn: true, user: { id: env.USER_ID } }));
  return { status: response.status, body: await response.json() };
};
const link = async (a, b) => {
  const invite = await call(a, 'POST', '/app/api/household/invite', { avoidConsent: AGREED, name: 'Petr' }, { handler: handleHouseholdApi });
  assert.equal((await call(b, 'POST', '/app/api/household/accept', { avoidConsent: AGREED, token: invite.body.token, name: 'Marie' }, { handler: handleHouseholdApi })).status, 200);
};
const week = from => Array.from({ length: 7 }, (_, i) => ({ today: TODAY, built: { date: shift(from, i), meals: [['breakfast', 420], ['lunch', 700], ['dinner', 720]].map(([type, kcal]) => ({ type, target: { kcal }, suggestion: { kcal, carbs: 80, protein: 40, fat: 20 } })) } }));
const planned = async (env, profile, options = {}) => {
  const days = week(TODAY), index = await recipeIndex(env.FOOD_CATALOG_R2), household = await getUserHouseholdContext(env.RAW_DB, env.USER_ID);
  await withLang('en', () => planCooking({ env, central: env.RAW_DB, index, profile, household, region: 'intl', days, save: saveMealPlan, saveShared: saveHouseholdMealPlan, ...options }));
  return days.map(d => d.built);
};
const dinners = days => days.map(d => d.meals.find(m => m.type === 'dinner').recipe).filter(r => r?.kind === 'batch').map(r => [r.plan, r.id]);

test('alone: the week is stored in the own account and stays the same', async () => {
  const profile = { cookDays: [WEEKDAY] }, { core, env } = setup({ 10: profile });
  const first = dinners(await planned(env(10), profile));
  assert.equal(first.length, 1);
  assert.deepEqual(dinners(await planned(env(10), profile)), first);
  assert.ok(core.sqlite.prepare('SELECT COUNT(*) AS n FROM meal_plans WHERE user_id=10').get().n > 0);
  assert.equal(core.sqlite.prepare('SELECT COUNT(*) AS n FROM household_meal_plans').get().n, 0);
});

test('linked: both see the same dishes, the cook days are shared and a portion says only its size', async () => {
  const profile = { cookDays: [WEEKDAY] }, { env } = setup({ 10: profile, 20: { dietAvoid: ['milk'] } });
  await link(env(10), env(20));
  const his = await planned(env(10), profile), hers = await planned(env(20), { dietAvoid: ['milk'] });
  assert.deepEqual(dinners(hers), dinners(his));
  assert.ok(his.every(d => d.meals.every(m => m.recipe?.id !== 'milky')));
  const partner = hers[0].meals.find(m => m.type === 'dinner').recipe.partnerPortions;
  assert.deepEqual(partner.map(p => Object.keys(p).sort()), [['base', 'carb', 'name']]);
  assert.equal(partner[0].name, 'Petr');
});

test('what a member without an account does not eat is left out and never stored', async () => {
  const profile = { cookDays: [0, 1, 2, 3, 4, 5, 6] }, { core, env } = setup({ 10: profile });
  const days = await planned(env(10), profile, { avoid: ['usda_sr_legacy:171077'] });
  assert.ok(days.every(d => d.meals.every(m => !m.recipe)), 'every dish here has chicken');
  assert.doesNotMatch(JSON.stringify(core.sqlite.prepare('SELECT profile_json FROM dashboard_profile').all()), /171077/);
});

for (const linked of [false, true]) test(`a cook day moves within its week with its dish${linked ? ', for the whole household' : ''}`, async t => {
  // Only a week with a later day left can be tested: a move never leaves its week.
  if (WEEKDAY === 6) return t.skip('Sunday: no later day in this week');
  const profile = { cookDays: [WEEKDAY] }, { core, env } = setup({ 10: profile });
  if (linked) await link(env(10), env(20));
  const before = dinners(await planned(env(10), profile))[0], to = shift(TODAY, 1);
  assert.equal((await call(env(10), 'PUT', '/app/api/recipes/cook-day', { from: TODAY, to }, { origin: 'https://evil.test' })).status, 403);
  assert.equal((await call(env(10), 'PUT', '/app/api/recipes/cook-day', { from: TODAY, to: shift(TODAY, 7) })).status, 400);
  assert.equal((await call(env(10), 'PUT', '/app/api/recipes/cook-day', { from: to, to: TODAY })).status, 400, 'nothing is cooked there');
  const moved = await call(env(linked ? 20 : 10), 'PUT', '/app/api/recipes/cook-day', { from: TODAY, to });
  assert.deepEqual(moved.body.cookMoves, { [TODAY]: to });
  const stored = JSON.parse(core.sqlite.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id=10').get().profile_json);
  assert.deepEqual(stored.cookMoves, linked ? undefined : { [TODAY]: to });
  assert.deepEqual(dinners(await planned(env(10), stored))[0], [to, before[1]]);
  // Back again: no move is left.
  assert.deepEqual((await call(env(10), 'PUT', '/app/api/recipes/cook-day', { from: to, to: TODAY })).body.cookMoves, {});
  assert.ok(isCookDay(TODAY, [WEEKDAY], {}));
});

test('Swap takes a recipe or a simple meal, nothing else', async () => {
  const { env } = setup({ 10: { cookDays: [WEEKDAY] } });
  const put = id => call(env(10), 'PUT', '/app/api/recipes/plan', { start: TODAY, meal: 'dinner', id });
  assert.equal((await put('d2')).status, 200);
  const simple = (await planned(env(10), { cookDays: [WEEKDAY] }))[1].meals.find(m => m.type === 'dinner').simple.id;
  assert.equal((await put(simple)).status, 200);
  assert.equal((await put('s:nothing')).status, 400);
  assert.equal((await put('s:constructor')).status, 400);
});

test('a dish the plan would not keep is refused with the reason, never swapped back in silence', async () => {
  const { env } = setup({ 10: { cookDays: [WEEKDAY], dietAvoid: ['milk'] } });
  const put = (id, meal = 'dinner', start = TODAY) => call(env(10), 'PUT', '/app/api/recipes/plan', { start, meal, id });
  const allergic = await put('milky');
  assert.equal(allergic.status, 400);
  assert.match(allergic.body.message, /doesn't eat/);
  assert.equal((await put('d2', 'breakfast')).status, 400, 'a dinner for breakfast');
  assert.equal((await put('s:toast')).status, 400, 'a breakfast for dinner');
  assert.equal((await call(env(10), 'PUT', '/app/api/recipes/marks', { id: 'd3', mark: 'hidden' })).status, 200);
  assert.equal((await put('d3')).status, 400, 'a hidden recipe');
  assert.equal((await put('d4')).status, 200);
  assert.equal((await planned(env(10), { cookDays: [WEEKDAY], dietAvoid: ['milk'] }))[0].meals.find(m => m.type === 'dinner').recipe.id, 'd4');
});

test('cooking steps: amounts for these servings, the side for tonight, timers and the meat check from the recipe', async () => {
  const { env } = setup({ 10: {} });
  const { body, status } = await call(env(10), 'GET', '/app/api/recipes/d1/cook?servings=6&carb=2');
  assert.equal(status, 200);
  const { guide } = body, [chicken, rice] = guide.ingredients;
  assert.deepEqual([chicken.kind, chicken.grams, rice.kind, rice.grams], ['protein', 900, 'carb', 150]);
  assert.equal(guide.bigger, true);
  assert.deepEqual(guide.cookedPerServing, { dish: 115, carb: 210 });
  assert.match(guide.steps[0].lines[0], /300 ml/, 'water for the rice of two');
  assert.deepEqual([guide.steps[0].timers[0].seconds, guide.steps[0].timers[0].ingredient], [720, rice.id]);
  assert.deepEqual(guide.steps[1].heat, { celsius: 74, place: 'thickest' });
  assert.deepEqual([guide.steps[1].timers[0].seconds, guide.steps[1].timers[0].until], [300, 360]);
  assert.ok(chicken.instead.length > 0 && chicken.instead.every(x => x.k !== chicken.k && x.per100.kcal > 0));
  // An allergen the brand decides about is named, once.
  const milky = (await call(env(10), 'GET', '/app/api/recipes/milky/cook?servings=1')).body.guide;
  assert.deepEqual([milky.allergens, milky.mayContain, body.guide.mayContain], [['milk'], ['celery'], []]);
  // Without the profile the swaps would not know what the user can't eat.
  const broken = { ...env(10), DB: { ...env(10).DB, prepare: sql => { if (/dashboard_profile/.test(sql)) throw new Error('down'); return env(10).DB.prepare(sql); } } };
  assert.equal((await call(broken, 'GET', '/app/api/recipes/d1/cook?servings=1')).status, 503);
  const vegan = await call({ ...env(20) }, 'GET', '/app/api/recipes/d1/cook?servings=1', null, { headers: { 'X-Food-Avoid-Secret': 'soy' } });
  assert.ok(vegan.body.guide.ingredients[0].instead.every(x => !/tofu/i.test(x.name)));
  const cs = await call(env(10), 'GET', '/app/api/recipes/d1/cook?servings=2', null, { lang: 'cs' });
  assert.match(cs.body.guide.steps[1].lines[0], /^Kuře opékej/);
  assert.equal((await call(env(10), 'GET', '/app/api/recipes/none/cook')).status, 404);
});

test('timers, temperatures and amounts are read only where they are meant', () => {
  assert.deepEqual(timersOf('Eat within 2 hours. Bake for 20 minutes.').map(t => t.seconds), [1200]);
  assert.equal(heatOf('Heat the oven to 200 °C.'), null);
  withLang('en', () => {
    assert.equal(scaleText('Add 200 ml stock and 1 tbsp oil to a 3 l pot.', 3), 'Add 600 ml stock and 45 ml oil to a 3 l pot.');
    assert.equal(scaleText('Boil in a pot (2 l) with 1 l of water.', 2), 'Boil in a pot with 2 l of water.');
    assert.equal(scaleText('Add 200 ml stock.', 1), 'Add 200 ml stock.');
  });
  assert.equal(cookGuide({ id: 'x', components: [], phases: [] }, { ingredients: [] }).steps.length, 0);
});

test('the week\'s list: dishes and simple foods in one, with what is needed today', async () => {
  const { env } = setup({ 10: {} });
  const list = await call(env(10), 'POST', '/app/api/recipes/shopping', { dishes: [{ id: 'd1', servings: 6, carb: 2, todayServings: 6, todayCarb: 2 }, { id: 'd2', servings: 2, carb: 2 }], foods: [{ k: 'usda_sr_legacy:168877', grams: 80, today: false }] });
  assert.equal(list.status, 200);
  const items = list.body.sections.flatMap(s => s.items), of = k => items.find(i => i.k === k);
  assert.deepEqual([of('usda_sr_legacy:171077').grams, of('usda_sr_legacy:171077').today], [1200, 900]);
  assert.deepEqual([of('usda_sr_legacy:168877').grams, of('usda_sr_legacy:168877').today], [380, 150]);
  for (const bad of [null, { dishes: 'x' }, { dishes: [{ id: 'd1', servings: -1 }] }, { dishes: [{ id: 'd1', servings: 900 }] }, { foods: [{ k: 'nothing', grams: 5 }] }])
    assert.equal((await call(env(10), 'POST', '/app/api/recipes/shopping', bad)).status, 400);
  assert.equal((await call(env(10), 'POST', '/app/api/recipes/shopping', { dishes: [] }, { origin: 'https://evil.test' })).status, 403);
});

test('fruit is bought by the piece, juice is not', async () => {
  const { wholePieces } = await import('../src/shopping.js');
  assert.deepEqual(wholePieces('Banana', 460), { count: 4, unitKey: 'piece', gramPerUnit: 120 });
  assert.equal(wholePieces('Orange juice', 300), null);
  assert.equal(wholePieces('Rice, white, raw', 300), null);
});

test('after paused health data the steps and Swap ask for a check of the list, not for patience', async () => {
  const { env } = setup({ 10: { cookDays: [WEEKDAY], avoidAsk: true } });
  const guide = await call(env(10), 'GET', '/app/api/recipes/d1/cook?servings=2');
  assert.equal(guide.status, 409);
  assert.equal(guide.body.avoidCheck, true);
  const swap = await call(env(10), 'PUT', '/app/api/recipes/plan', { start: TODAY, meal: 'dinner', id: 'd1' });
  assert.equal(swap.body.code, 'check_avoid');
});
