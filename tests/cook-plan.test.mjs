// Cook days, batches and simple meals (src/cook-plan.js, approved Household v11).
import test from 'node:test';
import assert from 'node:assert/strict';
import { unfitDish, isCookDay, lunchSource, batchCovers, planCookDay, cleanCookDays, cleanCookMoves } from '../src/cook-plan.js';
import { allowedSimple, simpleMeal, SIMPLE } from '../src/simple-meals.js';
import { mayContain } from '../scripts/build-recipes.mjs';

const r = (id, slot, kcal, o = {}) => ({ id, slot, kcal, carbs: Math.round(kcal / 9), protein: 40, fat: 20, minutes: 40, diet: 'everything', region: 'intl', fridgeDays: 3, freezer: false,
  allergens: [], ingredients: [], keto: false, lowerCarb: false, title: { cs: id, en: id }, ...o });
const recipes = [
  ...Array.from({ length: 8 }, (_, i) => r('batch' + i, 'dinner', 740 + i * 5)),
  ...Array.from({ length: 4 }, (_, i) => r('quick' + i, 'dinner', 750 + i * 5, { minutes: 15, fridgeDays: 0 })),
  r('milky', 'dinner', 760, { allergens: ['milk'] }), r('b1', 'breakfast', 420)
];
const INDEX = { version: 'v', recipes, groups: {}, byId: new Map(recipes.map(x => [x.id, x])), searchText: new Map(recipes.map(x => [x.id, x.id])) };
const WEEK = Array.from({ length: 7 }, (_, i) => `2026-10-${String(5 + i).padStart(2, '0')}`); // Mon 5 to Sun 11 Oct
const day = date => ({ date, meals: [['breakfast', 420], ['snack_am', 200], ['lunch', 720], ['snack_pm', 380], ['dinner', 760]].map(([type, kcal]) => ({ type, suggestion: { kcal, carbs: kcal / 9, protein: 40, fat: 20 } })) });
const plan = (dates, options = {}) => {
  const fresh = options.fresh || new Map(), days = dates.map(day);
  for (const d of days) planCookDay(INDEX, d, { days: [3, 6], meals: ['lunch', 'dinner'], seed: 'u1', ...options, fresh });
  return { days, fresh, at: (date, type) => days.find(d => d.date === date).meals.find(m => m.type === type) };
};

test('Thursday and Sunday: the batch is dinner and the lunches of the next two days', () => {
  assert.deepEqual(batchCovers('2026-10-08', [3, 6]).map(c => c.date + c.meal), ['2026-10-08dinner', '2026-10-09lunch', '2026-10-10lunch']);
  assert.equal(lunchSource('2026-10-11', [3, 6]), null);
  const p = plan(WEEK);
  const dish = p.at('2026-10-08', 'dinner').recipe;
  assert.equal(dish.kind, 'batch');
  assert.equal(dish.batch.covers.length, 3);
  for (const date of ['2026-10-09', '2026-10-10']) {
    const lunch = p.at(date, 'lunch').recipe;
    assert.equal(lunch.id, dish.id);
    assert.equal(lunch.batch.leftover, true);
    assert.deepEqual([lunch.plan, lunch.planMeal], ['2026-10-08', 'dinner']);
  }
  // A dinner within two days of a cooking is simple foods, a later one a quick recipe.
  assert.ok(p.at('2026-10-09', 'dinner').simple);
  assert.equal(p.at('2026-10-07', 'dinner').recipe.kind, 'quick');
  assert.ok(p.at('2026-10-07', 'dinner').recipe.minutes <= 25);
  assert.ok(p.at('2026-10-08', 'breakfast').simple);
});

test('a batch day shown alone and the whole week show the same dishes', () => {
  const whole = plan(WEEK), again = plan(WEEK, { stored: whole.fresh });
  assert.equal(again.fresh.size, 0);
  const alone = plan(['2026-10-10'], { stored: whole.fresh });
  assert.equal(alone.at('2026-10-10', 'lunch').recipe.id, whole.at('2026-10-08', 'dinner').recipe.id);
});

test('a past cook day nobody planned gives no leftovers', () => {
  assert.ok(plan(['2026-10-09']).at('2026-10-09', 'lunch').simple);
});

test('a meal not logged keeps its plan all day: later hours and a reached target change nothing', () => {
  const morning = plan(['2026-10-08', '2026-10-09']);
  // Late, or with the target eaten: no suggestion is left, only what the meal aims for.
  const late = ['2026-10-08', '2026-10-09'].map(date => { const d = day(date); d.meals = d.meals.map(m => ({ ...m, target: m.suggestion, suggestion: null, entries: [] })); return d; });
  const fresh = new Map(), stored = morning.fresh;
  for (const d of late) planCookDay(INDEX, d, { days: [3, 6], meals: ['lunch', 'dinner'], seed: 'u1', stored, fresh });
  for (const d of late) for (const m of d.meals) {
    const before = morning.at(d.date, m.type);
    assert.deepEqual([m.recipe?.id, m.recipe?.batch, m.simple?.id], [before.recipe?.id, before.recipe?.batch, before.simple?.id], d.date + m.type);
    assert.equal(m.recipe?.done, undefined);
  }
});

test('the pot stays in the week after its dinner is logged', () => {
  const stored = plan(WEEK).fresh, d = day('2026-10-08'), dinner = d.meals.at(-1);
  Object.assign(dinner, { target: dinner.suggestion, suggestion: null, entries: [{}] });
  planCookDay(INDEX, d, { days: [3, 6], meals: ['lunch', 'dinner'], seed: 'u1', stored, fresh: new Map() });
  assert.equal(dinner.recipe.done, true);
  assert.equal(dinner.recipe.kind, 'batch');
  assert.deepEqual(dinner.recipe.batch.covers.map(c => c.date), ['2026-10-08', '2026-10-09', '2026-10-10']);
  // A day gone by keeps it too, and a box eaten for lunch says where it came from.
  const friday = day('2026-10-09');
  planCookDay(INDEX, friday, { days: [3, 6], meals: ['lunch', 'dinner'], seed: 'u1', stored, fresh: new Map(), past: true });
  const lunch = friday.meals.find(m => m.type === 'lunch').recipe;
  assert.deepEqual([lunch.done, lunch.batch.leftover, lunch.batch.cook], [true, true, '2026-10-08']);
});

test('a dish picked by hand for a batch has to keep, for one evening it does not', () => {
  const ask = { days: [3, 6], meals: ['lunch', 'dinner'], meal: 'dinner' };
  assert.ok(unfitDish(INDEX, 'quick0', { ...ask, date: '2026-10-08' }));
  assert.equal(unfitDish(INDEX, 'batch1', { ...ask, date: '2026-10-08' }), null);
  assert.equal(unfitDish(INDEX, 'quick0', { ...ask, date: '2026-10-07' }), null);
});

test('every day: a dinner for that day only, lunches simple', () => {
  const all = [0, 1, 2, 3, 4, 5, 6], p = plan(WEEK, { days: all });
  assert.deepEqual(batchCovers('2026-10-08', all).length, 1);
  assert.ok(WEEK.every(d => p.at(d, 'dinner').recipe.batch.days === 1 && p.at(d, 'lunch').simple));
  assert.equal(new Set(WEEK.map(d => p.at(d, 'dinner').recipe.id)).size, 7);
});

test('each lunch belongs to one batch for every set of cook days and every move', () => {
  for (let mask = 0; mask < 128; mask++) {
    const days = [0, 1, 2, 3, 4, 5, 6].filter(d => mask & (1 << d));
    for (const from of [null, ...WEEK]) for (const to of from ? WEEK : [null]) {
      const moves = from && from !== to ? { [from]: to } : {}, seen = new Set();
      for (const cook of WEEK) if (isCookDay(cook, days, moves)) for (const c of batchCovers(cook, days, moves)) {
        assert.ok(!seen.has(c.date + c.meal), JSON.stringify({ days, moves, c }));
        seen.add(c.date + c.meal);
      }
    }
  }
});

test('Sunday moved to Saturday: this week only, Saturday lunch stays from Thursday', () => {
  const moves = { '2026-10-11': '2026-10-10' };
  assert.equal(isCookDay('2026-10-11', [3, 6], moves), false);
  assert.equal(isCookDay('2026-10-10', [3, 6], moves), true);
  assert.equal(isCookDay('2026-10-18', [3, 6], moves), true);
  assert.equal(lunchSource('2026-10-10', [3, 6], moves), '2026-10-08');
  assert.equal(lunchSource('2026-10-11', [3, 6], moves), '2026-10-10');
});

test('without recipes the whole week is simple foods and nothing is stored', () => {
  const p = plan(WEEK, { meals: [] });
  assert.equal(p.fresh.size, 0);
  assert.ok(p.days.every(d => d.meals.every(m => m.simple && !m.recipe)));
});

test("what someone doesn't eat is in no dish: batches, quick recipes and simple meals", () => {
  const p = plan(WEEK, { exclude: 'milk,gluten,eggs' });
  for (const d of p.days) for (const m of d.meals) {
    if (m.recipe) assert.notEqual(m.recipe.id, 'milky');
    if (m.simple) assert.ok(!m.simple.foods.some(f => /milk|yogurt|cheese|bread|oats|egg/i.test(f.en)), m.simple.title);
  }
  // Leftovers of a dish that is no longer allowed are not offered.
  const stored = new Map([['2026-10-08:dinner', 'milky']]);
  assert.ok(plan(['2026-10-09'], { stored, exclude: 'milk' }).at('2026-10-09', 'lunch').simple);
});

test('no recipe fits: the meals that wanted one say so, the others stay quiet', () => {
  const none = plan(WEEK, { diet: 'vegan' });
  assert.deepEqual(none.days.filter(d => d.meals.some(m => m.noRecipe)).map(d => d.date), ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-11'].filter(d => plan(WEEK).at(d, 'dinner').recipe));
  assert.ok(none.days.every(d => d.meals.every(m => !m.recipe && (!m.noRecipe || m.type === 'dinner'))));
  assert.ok(none.at('2026-10-08', 'dinner').simple, 'simple foods are still offered');
  assert.ok(plan(WEEK).days.every(d => d.meals.every(m => !m.noRecipe)));
  assert.ok(plan(WEEK, { meals: [], diet: 'vegan' }).days.every(d => d.meals.every(m => !m.noRecipe)));
});

test('a swapped dish holds for the batch, a chosen simple meal for its day', () => {
  const stored = new Map([['2026-10-08:dinner', 'batch7'], ['2026-10-07:dinner', 's:garden']]);
  const p = plan(WEEK, { stored });
  assert.equal(p.at('2026-10-10', 'lunch').recipe.id, 'batch7');
  assert.equal(p.at('2026-10-07', 'dinner').simple.id, 's:garden');
});

test('a simple meal follows the kcal of its meal, eggs in whole pieces', () => {
  for (const id of Object.keys(SIMPLE)) for (const by of [0.8, 1, 1.4]) {
    const base = simpleMeal(id, 0).kcal, meal = simpleMeal(id, base * by);
    assert.ok(Math.abs(meal.kcal - base * by) / (base * by) < 0.13, `${id} ${by} ${meal.kcal}`);
    for (const f of meal.foods) if (/^Egg/.test(f.en)) assert.equal(f.grams % 50, 0);
  }
  for (const type of ['breakfast', 'snack_am', 'lunch', 'dinner']) for (const a of ['milk', 'gluten', 'eggs', 'peanuts', 'soy', 'sesame']) assert.ok(allowedSimple(type, { exclude: a }).length >= 2, type + a);
});

test('cook days and moves are cleaned: days 0 to 6, moves only within one week', () => {
  assert.deepEqual(cleanCookDays([6, 3, 3, 9, 'x', '1']), [1, 3, 6]);
  assert.equal(cleanCookDays(null), null);
  assert.deepEqual(cleanCookMoves({ '2026-10-11': '2026-10-10', '2026-10-08': '2026-10-15', bad: '2026-10-08', '2026-13-40': '2026-10-08' }), { '2026-10-11': '2026-10-10' });
});

test('a simple meal names the allergens some brands add, and is not offered to who avoids them', () => {
  for (const [id, meal] of Object.entries(SIMPLE)) {
    const type = { breakfast: 'breakfast', main: 'lunch', snack: 'snack_am' }[meal[0]], shown = simpleMeal(id, 400);
    for (const allergen of new Set(shown.foods.flatMap(f => mayContain(f.en)))) {
      assert.equal(allowedSimple(type, { exclude: allergen }).includes(id), false, `${id}: ${allergen}`);
    }
    for (const allergen of shown.mayContain || []) assert.equal(allowedSimple(type, { exclude: allergen }).includes(id), false, `${id}: ${allergen}`);
  }
  assert.deepEqual(simpleMeal('toast', 400).allergens.sort(), ['eggs', 'gluten']);
  assert.deepEqual(simpleMeal('toast', 400).mayContain, ['milk', 'soy', 'sesame', 'lupin']);
  assert.equal(simpleMeal('oats', 400).mayContain, undefined);
});
