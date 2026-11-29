import test from 'node:test';
import assert from 'node:assert/strict';
import { pickRecipe, planMeals, FIT } from '../src/meal-plan.js';
import { withLang } from '../src/lang.js';

const r = (id, slot, kcal, o = {}) => ({ id, slot, kcal, carbs: Math.round(kcal / 8), protein: 30, fat: 15, minutes: 20, diet: 'everything',
  allergens: [], ingredients: [], keto: false, lowerCarb: false, title: { cs: `Recept ${id}`, en: `Recipe ${id}` }, ...o });
function indexOf(recipes) {
  return { version: 'v', recipes, groups: { pork: ['usda_sr_legacy:1'] }, byId: new Map(recipes.map(x => [x.id, x])),
    searchText: new Map(recipes.map(x => [x.id, x.title.en.toLowerCase()])) };
}
const INDEX = indexOf([
  r('l500', 'lunch', 500), r('l520', 'lunch', 520), r('l700', 'lunch', 700), r('l900', 'lunch', 900),
  r('lgl', 'lunch', 510, { allergens: ['gluten'] }), r('lpork', 'lunch', 505, { ingredients: ['usda_sr_legacy:1'] }),
  r('lveg', 'lunch', 495, { diet: 'vegan' }), r('b400', 'breakfast', 400), r('d600', 'dinner', 600), r('d610', 'dinner', 610)
]);

test('the recipe fits the meal within 15 % and never breaks diet, I don\'t eat or hidden', () => {
  for (let day = 1; day <= 20; day++) {
    const seed = `7:2026-12-${String(day).padStart(2, '0')}:lunch`;
    const p = pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 500, carbs: 60 }, exclude: 'gluten,pork', hidden: new Set(['l520']), seed });
    assert.ok(Math.abs(p.recipe.kcal - 500) / 500 <= FIT, p.recipe.id);
    assert.ok(!['lgl', 'lpork', 'l520'].includes(p.recipe.id));
    assert.ok(p.swaps.every(s => !['lgl', 'lpork', 'l520', p.recipe.id].includes(s.id)));
  }
  const vegan = pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 500 }, diet: 'vegan', seed: 'x' });
  assert.equal(vegan.recipe.id, 'lveg');
});

test('the same pick all day, and nothing within 15 % still gives the closest recipe', () => {
  const a = pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 500, carbs: 60 }, seed: 's' });
  const b = pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 500, carbs: 60 }, seed: 's' });
  assert.deepEqual(a, b);
  const big = pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 1400 }, seed: 's' });
  assert.equal(big.recipe.id, 'l900');
  assert.equal(pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 0 }, seed: 's' }), null);
});

test('saved recipes come first on most days and the library stays mixed in', () => {
  const saved = new Set(['l500']);
  const picks = Array.from({ length: 30 }, (_, i) => pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 500 }, saved, seed: `day${i}` }).recipe);
  const mine = picks.filter(p => p.saved).length;
  assert.ok(mine >= 15 && mine < 30, String(mine));
  assert.ok(picks.filter(p => p.saved).every(p => p.id === 'l500'));
  // The swaps list saved recipes first.
  const swap = pickRecipe(INDEX, { slot: 'lunch', want: { kcal: 500 }, saved: new Set(['l520']), seed: 'day0' });
  if (swap.recipe.id !== 'l520') assert.equal(swap.swaps[0].id, 'l520');
});

test('main meals still ahead get a recipe in the app language; snacks by default and eaten meals do not', () => {
  const food = { meals: [
    { type: 'breakfast', suggestion: null },
    { type: 'snack_am', suggestion: { kcal: 200 } },
    { type: 'lunch', suggestion: { kcal: 500, carbs: 60 } },
    { type: 'dinner', suggestion: { kcal: 600, carbs: 70 } }
  ] };
  withLang('cs', () => planMeals(INDEX, food, { marks: { saved: [], hidden: [] }, seed: '7:2026-12-01' }));
  assert.equal(food.meals[0].recipe, undefined);
  assert.equal(food.meals[1].recipe, undefined);
  assert.match(food.meals[2].recipe.title, /^Recept /);
  assert.ok(['d600', 'd610'].includes(food.meals[3].recipe.id));
  assert.notEqual(food.meals[2].recipe.id, food.meals[3].recipe.id);
});

test('within the kcal fit, carbs, protein and fat over the meal decide', () => {
  const idx = indexOf([
    r('fatty', 'lunch', 780, { carbs: 105, protein: 33, fat: 25 }),
    r('fits', 'lunch', 800, { carbs: 143, protein: 29, fat: 15 })
  ]);
  for (let day = 1; day <= 10; day++) {
    const p = pickRecipe(idx, { slot: 'lunch', want: { kcal: 870, carbs: 175, protein: 80, fat: 20 }, seed: `d${day}` });
    assert.equal(p.recipe.id, 'fits');
  }
});

test('the meals chosen in Settings get a recipe, snacks a snack recipe', () => {
  const idx = indexOf([r('l500', 'lunch', 500), r('s200', 'snack', 200), r('d600', 'dinner', 600)]);
  const food = { meals: [
    { type: 'snack_am', suggestion: { kcal: 200 } },
    { type: 'lunch', suggestion: { kcal: 500 } },
    { type: 'dinner', suggestion: { kcal: 600 } }
  ] };
  planMeals(idx, food, { seed: 's', meals: ['snack_am', 'lunch'] });
  assert.equal(food.meals[0].recipe.id, 's200');
  assert.equal(food.meals[1].recipe.id, 'l500');
  assert.equal(food.meals[2].recipe, undefined);
  const none = { meals: [{ type: 'lunch', suggestion: { kcal: 500 } }] };
  planMeals(idx, none, { seed: 's', meals: [] });
  assert.equal(none.meals[0].recipe, undefined);
});
