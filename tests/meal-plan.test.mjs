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

test('only selected meals get a recipe, including opt-in snacks', () => {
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
  assert.deepEqual(fri.meals[0].recipe.batch, { cook: '2026-12-04', from: '2026-12-04', days: 3 });
  assert.equal(fri.meals[0].recipe.plan, '2026-12-03');
});

test('a bigger portion names the day\'s training; a smaller one says nothing', () => {
  assert.equal(withLang('cs', () => portionReason({ side: 1.5 }, { sport: 'ride', minutes: 180 })), 'Víc přílohy na dnešní jízdu (3\u00a0h).');
  assert.equal(withLang('cs', () => portionReason({ whole: 1.2 }, { sport: 'Run', minutes: 75 })), 'Větší porce na dnešní běh (1\u00a0h 15\u00a0min).');
  assert.equal(withLang('en', () => portionReason({ whole: 1.2 }, { sport: 'Run', minutes: 75 })), "Larger portion for today's run (1\u00a0h 15\u00a0min).");
  assert.equal(portionReason({ side: 0.8 }, { sport: 'ride', minutes: 60 }), null);
  assert.equal(portionReason({ side: 1.4 }, null), null);
});

test('giFriendly prefers gentler recipes during carb loading when macros are close', () => {
  const idx = indexOf([
    r('heavy', 'dinner', 600, { carbs: 85, protein: 30, fat: 15, giFriendly: false }),
    r('light', 'dinner', 600, { carbs: 85, protein: 30, fat: 15, giFriendly: true })
  ]);
  for (let d = 1; d <= 10; d++) {
    const p = pickRecipe(idx, { slot: 'dinner', want: { kcal: 600, carbs: 85, protein: 30, fat: 15 }, giFriendly: true, seed: `7:2026-12-${d}:dinner` });
    assert.equal(p.recipe.id, 'light');
  }
});

test('high-kcal fallback rotates across close recipes by seed and respects saved recipes', () => {
  const idx = indexOf([
    r('h1', 'lunch', 750, { carbs: 110, protein: 35, fat: 18 }),
    r('h2', 'lunch', 780, { carbs: 115, protein: 36, fat: 18 }),
    r('h3', 'lunch', 790, { carbs: 118, protein: 38, fat: 18 }),
    r('h4', 'lunch', 800, { carbs: 120, protein: 40, fat: 18 })
  ]);
  const picked = new Set();
  for (let d = 1; d <= 15; d++) {
    picked.add(pickRecipe(idx, { slot: 'lunch', want: { kcal: 1050, carbs: 160, protein: 50, fat: 25 }, seed: `7:2026-12-${d}:lunch` }).recipe.id);
  }
  assert.ok(picked.size > 1, `expected rotation, got ${[...picked]}`);
  const savedOnly = Array.from({ length: 10 }, (_, i) =>
    pickRecipe(idx, { slot: 'lunch', want: { kcal: 1050, carbs: 160, protein: 50, fat: 25 }, saved: new Set(['h1']), seed: `day${i}` }).recipe.id
  );
  assert.ok(savedOnly.includes('h1'));
});

test('breakfast is never batch-filtered on multi-day periods while lunch and dinner are', () => {
  const idx = indexOf([
    r('b_fresh', 'breakfast', 450, { fridgeDays: 1, freezer: false }),
    r('b_fresh2', 'breakfast', 455, { fridgeDays: 1, freezer: false }),
    r('b_keep', 'breakfast', 460, { fridgeDays: 4, freezer: false }),
    r('l_keep', 'lunch', 550, { fridgeDays: 4, freezer: false })
  ]);
  const pickedBreakfasts = new Set();
  for (let d = 3; d <= 6; d++) {
    const food = { date: `2026-12-0${d}`, meals: [{ type: 'breakfast', suggestion: { kcal: 455 } }, { type: 'lunch', suggestion: { kcal: 550 } }] };
    const fresh = planMeals(idx, food, { seed: '7', date: food.date, often: 'twice' });
    pickedBreakfasts.add(food.meals[0].recipe.id);
    assert.equal(food.meals[0].recipe.batch, undefined);
    assert.equal(food.meals[1].recipe.batch.days, 7 - d);
    assert.equal(fresh.breakfast, undefined);
  }
  assert.ok(pickedBreakfasts.has('b_fresh') || pickedBreakfasts.has('b_fresh2'));
  assert.ok(pickedBreakfasts.size >= 2);
});

test('keto/lower-carb lunch falls back to dinner recipes and never duplicates dinner', () => {
  const idx = indexOf([
    r('d1', 'dinner', 550, { keto: true, lowerCarb: true, carbs: 15 }),
    r('d2', 'dinner', 560, { keto: true, lowerCarb: true, carbs: 16 }),
    r('l_hi', 'lunch', 550, { keto: false, lowerCarb: false, carbs: 80 })
  ]);
  const food = { date: '2026-12-01', meals: [{ type: 'lunch', suggestion: { kcal: 550, carbs: 15 } }, { type: 'dinner', suggestion: { kcal: 560, carbs: 16 } }] };
  planMeals(idx, food, { seed: '7', keto: true, date: food.date, often: 'daily' });
  assert.ok(food.meals[0].recipe);
  assert.ok(food.meals[1].recipe);
  assert.notEqual(food.meals[0].recipe.id, food.meals[1].recipe.id);
});

test('planMeals filters region and attaches portion to swaps', () => {
  const idx = indexOf([
    r('cz1', 'lunch', 500, { region: 'cz', carbSide: { kcal: 200, carbs: 45, protein: 4, fat: 1 } }),
    r('in1', 'lunch', 505, { region: 'intl', carbSide: { kcal: 200, carbs: 45, protein: 4, fat: 1 } }),
    r('in2', 'lunch', 510, { region: 'intl', carbSide: { kcal: 200, carbs: 45, protein: 4, fat: 1 } })
  ]);
  const intlFood = { date: '2026-12-01', meals: [{ type: 'lunch', suggestion: { kcal: 700, carbs: 110 } }] };
  planMeals(idx, intlFood, { seed: '7', region: 'intl', date: intlFood.date, often: 'daily' });
  assert.notEqual(intlFood.meals[0].recipe.id, 'cz1');
  assert.ok(intlFood.meals[0].swaps.every(s => s.id !== 'cz1'));
  assert.ok(intlFood.meals[0].swaps[0].portion?.side > 1);
});

test('protein is raised only within available macro and energy headroom', () => {
  const dish = r('p', 'lunch', 500, { carbs: 60, protein: 30, fat: 10,
    carbSide: { kcal: 200, carbs: 45, protein: 4, fat: 0 },
    proteinPart: { kcal: 150, carbs: 0, protein: 25, fat: 4 } });
  const want = { kcal: 550, carbs: 60, protein: 45, fat: 15 };
  const p = portion(dish, want);
  assert.equal(p.proteinFactor, 1.5);
  assert.equal(p.kcal, 575);
  assert.equal(p.protein, 43);
  assert.equal(portion({ ...dish, onePot: true }, want), null);
  assert.equal(portion(dish, { ...want, fat: 8 }), null);
  assert.equal(portion({ ...dish, proteinPart: null }, want), null);
});

test('user-selected cooking days cross week boundaries and cover each day once', () => {
  const days = ['day6', 'day2'];
  for (let d = 1; d <= 28; d++) {
    const date = '2026-12-' + String(d).padStart(2, '0');
    assert.deepEqual(cookPeriod(date, 'daily', days), cookPeriod(date, 'twice'));
    assert.deepEqual(cookPeriod(date, 'twice', ['day6']), cookPeriod(date, 'weekly'));
  }
});

test('kitchen constraints apply to swaps, stored meals and fallback', () => {
  const idx = indexOf([r('oven', 'lunch', 500, {equipment:['oven'], difficulty:1}),
    r('long', 'lunch', 500, {minutes:45, difficulty:1}),
    r('hard', 'lunch', 500, {difficulty:3}),
    r('fresh', 'lunch', 500, {fridgeDays:1, freezer:true, difficulty:1})]);
  const food = { date:'2026-12-17', meals:[{type:'lunch', suggestion:{kcal:500}}] };
  planMeals(idx, food, {seed:'test', stored:{lunch:'oven'}, kitchen:['quick','easy','oven','noFreezer']});
  assert.equal(food.meals[0].recipe.id, 'fresh');
  assert.equal(food.meals[0].recipe.batch, undefined);
  assert.deepEqual(food.meals[0].swaps, []);
});

test('a fresh dinner and batch lunch can coexist', () => {
  const food = { date:'2026-12-17', meals:['lunch','dinner'].map(type => ({type,suggestion:{kcal:500}})) };
  planMeals(INDEX, food, {seed:'test',kitchen:['freshDinner']});
  assert.equal(food.meals[0].recipe.batch.days,4);
  assert.equal(food.meals[1].recipe.batch,undefined);
});

test('snack swaps persist only on their own date, even in a weekly plan', () => {
  const idx = indexOf([r('s1','snack',200),r('s2','snack',200)]);
  const food = {date:'2026-12-17',meals:[{type:'snack_pm',suggestion:{kcal:200}}]};
  planMeals(idx,food,{seed:'test',often:'weekly',meals:['snack_pm'],stored:{snack_pm:'s1'},dailyPicks:{snack_pm:'s2'}});
  assert.equal(food.meals[0].recipe.id,'s2');
  assert.equal(food.meals[0].recipe.plan,food.date);
});

test('kitchen profile keeps known options without changing legacy profiles', async () => {
  const {normalizeProfile} = await import('../src/energy-profile.js');
  assert.equal(normalizeProfile({}).kitchen, undefined);
  const p = normalizeProfile({kitchen:['oven','oven','day0','unknown','day9']});
  assert.deepEqual(p.kitchen,['oven','day0']);
});

test('a late first cook keeps the same remaining days on the following read', () => {
  const idx=indexOf([r('batch','lunch',550,{fridgeDays:4})]);
  const food={date:'2026-12-05',meals:[{type:'lunch',suggestion:{kcal:550}}]};
  planMeals(idx,food,{seed:'test',todayDate:'2026-12-05',stored:{lunch:'batch',pickedOn:{lunch:'2026-12-04'}}});
  assert.deepEqual(food.meals[0].recipe.batch,{cook:'2026-12-04',from:'2026-12-04',days:3});
});
