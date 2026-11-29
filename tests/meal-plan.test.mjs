import test from 'node:test';
import assert from 'node:assert/strict';
import { pickRecipe, planMeals, cookPeriod, portion, portionReason, FIT } from '../src/meal-plan.js';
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
  const food = { date: '2026-12-01', meals: [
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
  const food = { date: '2026-12-01', meals: [
    { type: 'snack_am', suggestion: { kcal: 200 } },
    { type: 'lunch', suggestion: { kcal: 500 } },
    { type: 'dinner', suggestion: { kcal: 600 } }
  ] };
  planMeals(idx, food, { seed: 's', meals: ['snack_am', 'lunch'] });
  assert.equal(food.meals[0].recipe.id, 's200');
  assert.equal(food.meals[1].recipe.id, 'l500');
  assert.equal(food.meals[2].recipe, undefined);
  const none = { date: '2026-12-01', meals: [{ type: 'lunch', suggestion: { kcal: 500 } }] };
  planMeals(idx, none, { seed: 's', meals: [] });
  assert.equal(none.meals[0].recipe, undefined);
});

test('cooking twice a week covers Monday to Wednesday and Thursday to Sunday, weekly the whole week', () => {
  // 2026-11-30 is a Monday.
  assert.deepEqual(cookPeriod('2026-12-02', 'twice'), { start: '2026-11-30', days: 3, cook: '2026-11-29' });
  assert.deepEqual(cookPeriod('2026-12-03', 'twice'), { start: '2026-12-03', days: 4, cook: '2026-12-02' });
  assert.deepEqual(cookPeriod('2026-12-06', 'twice'), { start: '2026-12-03', days: 4, cook: '2026-12-02' });
  assert.deepEqual(cookPeriod('2026-12-06', 'weekly'), { start: '2026-11-30', days: 7, cook: '2026-11-29' });
  assert.deepEqual(cookPeriod('2026-12-06', 'daily'), { start: '2026-12-06', days: 1, cook: '2026-12-06' });
});

test('a batch dish keeps for the period, stays for its days and a dish of the day fills in when none keeps', () => {
  const idx = indexOf([
    r('short', 'lunch', 500, { fridgeDays: 1, freezer: false }), r('keeps', 'lunch', 520, { fridgeDays: 4, freezer: false }),
    r('frozen', 'dinner', 600, { fridgeDays: 2, freezer: true }), r('fresh', 'breakfast', 400, { fridgeDays: 0, freezer: false })
  ]);
  const day = date => ({ date, meals: [
    { type: 'breakfast', suggestion: { kcal: 400 } }, { type: 'lunch', suggestion: { kcal: 500 } }, { type: 'dinner', suggestion: { kcal: 600 } }
  ] });
  const thu = day('2026-12-03');
  const fresh = planMeals(idx, thu, { seed: 's', date: thu.date, often: 'twice' });
  assert.equal(thu.meals[1].recipe.id, 'keeps');
  assert.deepEqual(thu.meals[1].recipe.batch, { cook: '2026-12-02', from: '2026-12-03', days: 4 });
  assert.equal(thu.meals[2].recipe.id, 'frozen');
  // Nothing for breakfast keeps four days: a dish of the day, not stored.
  assert.equal(thu.meals[0].recipe.id, 'fresh');
  assert.equal(thu.meals[0].recipe.batch, undefined);
  assert.deepEqual(fresh, { lunch: 'keeps', dinner: 'frozen' });
  // Saturday with another target: the stored dish stays, nothing new to store.
  const sat = day('2026-12-05');
  sat.meals[1].suggestion = { kcal: 900 };
  assert.deepEqual(planMeals(idx, sat, { seed: 's', date: sat.date, often: 'twice', stored: fresh }), {});
  assert.equal(sat.meals[1].recipe.id, 'keeps');
  // Daily: any dish, and nothing stored.
  const daily = day('2026-12-05');
  assert.deepEqual(planMeals(idx, daily, { seed: 's', date: daily.date, often: 'daily' }), {});
  assert.equal(daily.meals[1].recipe.batch, undefined);
});

test('a stored dish that is now hidden or does not keep is replaced and the new one stored', () => {
  const idx = indexOf([r('a', 'lunch', 500, { fridgeDays: 4 }), r('b', 'lunch', 510, { fridgeDays: 4 })]);
  const food = { date: '2026-12-03', meals: [{ type: 'lunch', suggestion: { kcal: 500 } }] };
  const fresh = planMeals(idx, food, { seed: 's', date: food.date, stored: { lunch: 'a' }, marks: { hidden: ['a'] } });
  assert.deepEqual(fresh, { lunch: 'b' });
});

test('portions: carbs lead, the carb side 0.6x to 2x, a one-pot dish 0.8x to 1.25x, never smaller on a hard day', () => {
  const dish = { kcal: 600, carbs: 70, protein: 35, fat: 18, carbSide: { kcal: 300, carbs: 66, protein: 6, fat: 1 } };
  assert.equal(portion(dish, { kcal: 650, carbs: 75 }), null);
  // kcal fits but the carbs do not: more of the side.
  const p = portion(dish, { kcal: 650, carbs: 120 });
  assert.equal(p.side, 1.76);
  assert.equal(p.carbs, 120);
  // Capped at 2x and still under 85 % of the carbs: the app suggests a side.
  const big = portion(dish, { kcal: 1100, carbs: 200 });
  assert.equal(big.side, 2);
  assert.equal(big.short, true);
  assert.equal(portion(dish, { kcal: 300, carbs: 20 }).side, 0.6);
  assert.equal(portion(dish, { kcal: 450, carbs: 40 }, { hard: true }), null);
  // No carb target: by kcal.
  assert.deepEqual(portion(dish, { kcal: 900 }), { side: 2, kcal: 900, carbs: 136, protein: 41, fat: 19 });
  const pot = { ...dish, onePot: true };
  assert.equal(portion(pot, { kcal: 900, carbs: 120 }).whole, 1.25);
  assert.equal(portion(pot, { kcal: 400, carbs: 40 }).whole, 0.8);
  assert.equal(portion({ ...dish, carbSide: null }, { kcal: 500, carbs: 60 }).whole, 0.86);
});

test('a batch dish on a bigger day gets a bigger carb side', () => {
  const idx = indexOf([r('keeps', 'lunch', 600, { fridgeDays: 4, carbSide: { kcal: 300, carbs: 66, protein: 6, fat: 1 } })]);
  const food = { date: '2026-12-05', meals: [{ type: 'lunch', suggestion: { kcal: 780 } }] };
  planMeals(idx, food, { seed: 's', date: food.date, stored: { lunch: 'keeps' } });
  assert.equal(food.meals[0].recipe.portion.side, 1.6);
});

test('a period first planned after it started is cooked that day; every dish names its period', () => {
  const idx = indexOf([r('keeps', 'lunch', 500, { fridgeDays: 4 })]);
  const fri = { date: '2026-12-04', meals: [{ type: 'lunch', suggestion: { kcal: 500 } }] };
  planMeals(idx, fri, { seed: 's', date: fri.date });
  assert.deepEqual(fri.meals[0].recipe.batch, { cook: '2026-12-04', from: '2026-12-03', days: 4 });
  assert.equal(fri.meals[0].recipe.plan, '2026-12-03');
});

test('a bigger portion names the day\'s training; a smaller one says nothing', () => {
  assert.equal(withLang('cs', () => portionReason({ side: 1.5 }, { sport: 'ride', minutes: 180 })), 'Víc přílohy na dnešní jízdu (3\u00a0h).');
  assert.equal(withLang('en', () => portionReason({ whole: 1.2 }, { sport: 'Run', minutes: 75 })), "More of the side for today's run (1\u00a0h 15\u00a0min).");
  assert.equal(portionReason({ side: 0.8 }, { sport: 'ride', minutes: 60 }), null);
  assert.equal(portionReason({ side: 1.4 }, null), null);
});
