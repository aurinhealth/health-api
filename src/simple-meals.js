// Simple meals of plain foods for the meals without a recipe (approved Household
// v11, aurin-domov design/schvalene.md "household"): most meals of a week are
// bread, eggs, rice or skyr, not a recipe. Every food is one of the app's
// staples, so logging the meal gives real nutrients. A meal is scaled to the
// kcal of its place in the day and never holds anything the diners don't eat.
import { STAPLES } from './staples-data.js';
import { L, lang } from './lang.js';
import { DIETS } from './recipes.js';

const S = 'usda_sr_legacy:';
// [key, allergens, groups of "I don't eat", strictest diet that eats it, name without a key, allergens of some brands (MAY_CONTAIN in build-recipes.mjs)]
const FOODS = {
  oats: [S + 173904, ['gluten'], [], 'vegan'], milk: [S + 170870, ['milk'], [], 'vegetarian'], banana: [S + 173944, [], [], 'vegan'],
  yogurt: [S + 170894, ['milk'], [], 'vegetarian'], rice: [S + 168877, [], [], 'vegan'], egg: [S + 171287, ['eggs'], [], 'vegetarian'],
  spinach: [S + 168462, [], [], 'vegan'], bread: [S + 172688, ['gluten'], [], 'vegan', null, ['milk', 'soy', 'sesame', 'lupin']], cheese: [S + 172182, ['milk'], [], 'vegetarian'],
  apple: [S + 171688, [], [], 'vegan'], nuts: [S + 172470, ['peanuts'], [], 'vegan'], oil: [S + 171413, [], [], 'vegan'],
  peas: [S + 173801, [], [], 'vegan'], potato: [S + 170026, [], [], 'vegan'], edamame: [S + 168411, ['soy'], [], 'vegan'],
  raspberry: [S + 167755, [], [], 'vegan'], pumpkin: [S + 170556, [], [], 'vegan'], lentil: [S + 172421, [], [], 'vegan'],
  quinoa: [S + 168874, [], [], 'vegan'], tahini: [null, ['sesame'], [], 'vegan', 'Tahini']
};
const byKey = new Map(STAPLES.map(f => [f.k, f])), byName = new Map(STAPLES.map(f => [f.en, f]));
const foodOf = id => FOODS[id][0] ? byKey.get(FOODS[id][0]) : byName.get(FOODS[id][4]);

const BREAKFAST = 'breakfast', SNACK = 'snack', MAIN = 'main';
// id: [where, Czech name, English name, grams, minutes, Czech steps, English steps]
export const SIMPLE = {
  morning: [BREAKFAST, 'Jogurt, jablko a toast', 'Yogurt, apple and toast', { yogurt: 100, apple: 125, bread: 85, cheese: 45 }, 4,
    'Opeč chléb a nakrájej jablko. Na toast namaž cottage a podávej s jogurtem.', 'Toast the bread and slice the apple. Spread cottage cheese on the toast. Serve with yogurt.'],
  toast: [BREAKFAST, 'Vejce a špenát na toastu', 'Eggs and spinach on toast', { egg: 100, bread: 100, spinach: 95 }, 10,
    'Opeč chléb a nech zavadnout špenát. Vejce uvař nebo usmaž, až ztuhnou, a dej navrch.', 'Toast the bread and wilt the spinach. Cook the eggs until set and serve on top.'],
  oats: [BREAKFAST, 'Vločky, mléko a banán', 'Oats, milk and banana', { oats: 60, milk: 200, banana: 100 }, 8,
    'Vločky vař v mléce doměkka. Navrch dej banán.', 'Simmer oats in milk until soft. Top with banana.'],
  quinoaBowl: [BREAKFAST, 'Quinoa, jogurt a banán', 'Quinoa, yogurt and banana', { quinoa: 55, yogurt: 165, banana: 110 }, 18,
    'Quinou uvař a nech vychladnout. Navrch dej jogurt a nakrájený banán.', 'Cook quinoa and let it cool. Top with yogurt and sliced banana.'],
  hash: [BREAKFAST, 'Brambory s vejci a špenátem', 'Potato and egg hash', { potato: 240, egg: 100, spinach: 100, oil: 6 }, 20,
    'Brambory na kostky uvař. Opeč je se špenátem, přidej vejce a nech je ztuhnout.', 'Boil the diced potatoes. Fry with spinach, then add eggs and cook until set.'],
  porridge: [BREAKFAST, 'Quinoa kaše s jablkem', 'Apple and quinoa porridge', { quinoa: 65, apple: 110, pumpkin: 20 }, 18,
    'Quinou vař ve vodě doměkka. Navrch dej jablko na kostky a semínka.', 'Simmer the quinoa in water until soft. Top with diced apple and seeds.'],
  berry: [BREAKFAST, 'Quinoa s malinami a semínky', 'Berry and seed bowl', { raspberry: 120, quinoa: 55, pumpkin: 22 }, 18,
    'Quinou uvař a nech vychladnout. Vmíchej maliny a posyp dýňovými semínky.', 'Cook the quinoa and let it cool. Fold in the berries and sprinkle with pumpkin seeds.'],
  yogurtBanana: [SNACK, 'Jogurt s banánem', 'Yogurt with a banana', { yogurt: 150, banana: 100 }, 2,
    'Nakrájej banán a přidej ho k jogurtu.', 'Slice the banana. Spoon over the yogurt.'],
  pm: [SNACK, 'Toast s jablkem a arašídovým máslem', 'Toast with apple and peanut butter', { bread: 60, apple: 110, nuts: 27 }, 4,
    'Opeč chléb a namaž arašídové máslo. Podávej s nakrájeným jablkem.', 'Toast the bread and spread the nut butter. Slice the apple and serve alongside.'],
  spread: [SNACK, 'Toast s cottage a jablkem', 'Apple and cottage cheese on toast', { apple: 150, cheese: 140, bread: 41 }, 4,
    'Opeč chléb. Navrch dej cottage a nakrájené jablko.', 'Toast the bread. Top with cottage cheese and sliced apple.'],
  edamame: [SNACK, 'Edamame a jablko', 'Edamame and apple', { edamame: 110, apple: 90 }, 7,
    'Edamame uvař doměkka a sceď. Podávej s nakrájeným jablkem.', 'Boil shelled edamame until tender and drain. Serve with sliced apple.'],
  pudding: [SNACK, 'Rýžový nákyp s banánem', 'Banana rice pudding', { rice: 28, banana: 90 }, 20,
    'Rýži vař ve vodě doměkka. Vmíchej rozmačkaný banán.', 'Simmer rice in water until soft. Stir in mashed banana.'],
  trail: [SNACK, 'Ovoce se semínky', 'Apple and seed mix', { apple: 160, pumpkin: 25, banana: 80 }, 3,
    'Nakrájej ovoce a posyp dýňovými semínky.', 'Slice the fruit. Add pumpkin seeds.'],
  chips: [SNACK, 'Pečená cizrna', 'Roasted chickpeas', { peas: 100, oil: 3 }, 20,
    'Cizrnu sceď a promíchej s olejem. Peč dokřupava.', 'Drain the chickpeas and toss with oil. Roast until crisp.'],
  eggRice: [MAIN, 'Rýže, vejce a špenát', 'Rice, eggs and spinach', { rice: 96, egg: 150, spinach: 100, cheese: 100 }, 20,
    'Rýži uvař podle obalu. Vejce míchej, dokud neztuhnou, a nech zavadnout špenát. Podávej s cottage.', 'Cook the rice according to the pack instructions. Scramble the eggs until set and wilt the spinach. Serve with cottage cheese.'],
  plate: [MAIN, 'Brambory, špenát a cottage', 'Potatoes, spinach and cottage cheese', { potato: 330, cheese: 245, spinach: 120, bread: 52 }, 25,
    'Brambory uvař doměkka. Nech zavadnout špenát a podávej s cottage a toastem.', 'Boil the potatoes until tender. Wilt the spinach and serve with cottage cheese and toast.'],
  salad: [MAIN, 'Cizrna, špenát a cottage', 'Chickpeas, spinach and cottage cheese', { peas: 197, spinach: 100, cheese: 180, bread: 48 }, 5,
    'Cizrnu sceď. Promíchej ji se špenátem a cottage a podávej s toastem.', 'Drain the cooked chickpeas. Toss with spinach and cottage cheese and serve with toast.'],
  chickpeaEggs: [MAIN, 'Cizrna s vejci a špenátem', 'Chickpeas with eggs and spinach', { peas: 200, egg: 150, spinach: 100, rice: 30, oil: 3 }, 18,
    'Uvař rýži. Vejce smaž, dokud neztuhnou, a ohřej špenát se scezenou cizrnou. Podávej dohromady.', 'Cook the rice. Fry the eggs until set and warm the spinach and drained chickpeas. Serve together.'],
  garden: [MAIN, 'Quinoa, čočka a špenát', 'Quinoa, lentils and spinach', { quinoa: 65, lentil: 205, spinach: 110, pumpkin: 22, oil: 13 }, 18,
    'Quinou uvař dosypka. Špenát a čočku orestuj na oleji a posyp dýňovými semínky.', 'Simmer quinoa until fluffy. Sauté the spinach and lentils in oil and top with pumpkin seeds.'],
  riceBowl: [MAIN, 'Rýže, čočka a tahini', 'Rice, lentils and tahini dressing', { rice: 60, lentil: 235, spinach: 120, tahini: 28, oil: 4 }, 18,
    'Uvař rýži a ohřej čočku se špenátem. Tahini rozmíchej s olejem a vodou a přelij.', 'Cook the rice and warm the lentils with spinach. Whisk tahini with oil and water to dress the bowl.']
};
export const SIMPLE_ID = /^s:([a-zA-Z]{2,20})$/;
export const isSimple = id => Boolean(SIMPLE_ID.exec(String(id || '')) && SIMPLE[String(id).slice(2)]);
const placeOf = type => type === 'breakfast' ? BREAKFAST : type === 'lunch' || type === 'dinner' ? MAIN : SNACK;

// Every simple meal of a meal type the diners eat: diet, allergens, groups and ingredient keys.
export function allowedSimple(type, { diet = null, exclude = '' } = {}) {
  const no = new Set(String(exclude || '').split(',').filter(Boolean)), level = Math.max(0, DIETS.indexOf(diet || 'everything'));
  return Object.keys(SIMPLE).filter(id => SIMPLE[id][0] === placeOf(type) && Object.keys(SIMPLE[id][3]).every(f => {
    const [key, allergens, groups, eats, , maybe = []] = FOODS[f];
    return DIETS.indexOf(eats) >= level && !no.has(key || foodOf(f).k) && ![...allergens, ...maybe, ...groups].some(a => no.has(a));
  }));
}

const MIN = 0.6, MAX = 1.7, EGG = 50;
const round = (id, g) => id === 'egg' ? Math.max(1, Math.round(g / EGG)) * EGG : g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5;
const macros = (food, g) => ({ kcal: food.e * g / 100, carbs: food.c * g / 100, protein: food.p * g / 100, fat: food.f * g / 100 });

// The meal with its grams for this many kcal.
export function simpleMeal(id, kcal) {
  const [, cs, en, grams, minutes, stepsCs, stepsEn] = SIMPLE[id];
  const base = Object.entries(grams).reduce((sum, [f, g]) => sum + foodOf(f).e * g / 100, 0);
  const by = kcal > 0 ? Math.min(MAX, Math.max(MIN, kcal / base)) : 1;
  const foods = Object.entries(grams).map(([f, g]) => {
    const food = foodOf(f), amount = round(f, g * by), m = macros(food, amount);
    return { k: food.k, name: lang() === 'en' ? food.en : food.cs, en: food.en, grams: amount, ...(food.u ? { unit: food.u } : {}),
      kcal: Math.round(m.kcal), carbs: Math.round(m.carbs), protein: Math.round(m.protein), fat: Math.round(m.fat) };
  });
  const sum = key => Math.round(Object.entries(grams).reduce((total, [f, g]) => total + macros(foodOf(f), round(f, g * by))[key], 0));
  const of = Object.keys(grams).map(f => FOODS[f]), allergens = [...new Set(of.flatMap(f => f[1]))], mayContain = [...new Set(of.flatMap(f => f[5] || []))].filter(a => !allergens.includes(a));
  return { id: 's:' + id, title: L(cs, en), minutes, steps: L(stepsCs, stepsEn), foods, ...(allergens.length ? { allergens } : {}), ...(mayContain.length ? { mayContain } : {}), kcal: sum('kcal'), carbs: sum('carbs'), protein: sum('protein'), fat: sum('fat') };
}
