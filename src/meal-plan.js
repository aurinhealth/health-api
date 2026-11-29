// The food version's day plan (NAVRH.md, Petr 2026-11-24/25): each main meal
// still ahead gets one recipe from the library that fits its share of the
// day's target, and a few others for "Swap". Which meals get one is the
// user's choice (Settings → Meals, profile recipeMeals; Petr 2026-11-29),
// breakfast, lunch and dinner by default; a snack gets a snack recipe. Saved recipes come first when one fits; the library is always
// mixed in, so a user with few saved recipes still gets variety. Hidden
// recipes, the diet and "I don't eat" are never offered. The pick is the same
// all day (seeded by account, date and meal) and changes day to day.
// Portions follow the recipe as it is (a recipe within 15 % of the meal's
// target counts as fitting); adjusting the carb side comes later.
import { filterRecipes } from './recipes.js';
import { lang } from './lang.js';

export const RECIPE_MEALS = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack_am: 'snack', snack_pm: 'snack', snack_late: 'snack' };
export const DEFAULT_RECIPE_MEALS = ['breakfast', 'lunch', 'dinner'];
// A recipe this close to the meal's kcal fits it as it is (the target itself
// is an estimate with an error of about this size).
export const FIT = 0.15;
export const SWAPS = 6;

// A small stable hash (FNV-1a) of the seed.
function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// How far a recipe is from the meal: kcal first, then carbs and protein, and
// fat only above the meal's (a hard day's meal has little room for fat; Petr
// 2026-11-29: arancini for a 175 g carb, 80 g protein lunch).
function distance(r, want) {
  const off = (have, target) => (target > 0 ? Math.abs(have - target) / target : 0);
  const fatOver = want.fat > 0 ? Math.max(0, r.fat - want.fat) / want.fat : 0;
  return off(r.kcal, want.kcal) + off(r.carbs, want.carbs) / 2 + off(r.protein, want.protein) / 2 + fatOver / 2;
}

const row = (r, saved) => ({ id: r.id, title: r.title?.[lang() === 'en' ? 'en' : 'cs'] ?? r.title, minutes: r.minutes, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, ...(saved.has(r.id) ? { saved: true } : {}) });

// The recipe and the swaps for one meal, or null when nothing fits at all.
export function pickRecipe(index, { slot, want, diet, exclude, keto = false, lowerCarb = false, saved = new Set(), hidden = new Set(), taken = new Set(), seed }) {
  if (!(want?.kcal > 0)) return null;
  const all = filterRecipes(index, { slot, diet, exclude, keto, lowerCarb }).filter(r => !hidden.has(r.id) && !taken.has(r.id) && r.kcal > 0);
  if (!all.length) return null;
  const fits = all.filter(r => Math.abs(r.kcal - want.kcal) / want.kcal <= FIT);
  // Nothing within 15 %: the closest ones, never an empty card.
  const pool = (fits.length ? fits : [...all].sort((a, b) => distance(a, want) - distance(b, want)).slice(0, 12))
    .sort((a, b) => distance(a, want) - distance(b, want) || a.id.localeCompare(b.id));
  const mine = pool.filter(r => saved.has(r.id)), library = pool.filter(r => !saved.has(r.id));
  const h = hash(seed);
  // Saved first on most days; every third day the library, so it stays mixed in.
  const from = mine.length && (h % 3 !== 0 || !library.length) ? mine : library;
  // Among the closer half of the pool, so the pick changes day to day.
  // Nothing fits: the closest one.
  const near = fits.length ? from.slice(0, Math.max(1, Math.ceil(from.length / 2))) : pool.slice(0, 1);
  const chosen = near[h % near.length];
  const rest = [...mine, ...library].filter(r => r.id !== chosen.id).slice(0, SWAPS);
  return { recipe: row(chosen, saved), swaps: rest.map(r => row(r, saved)) };
}

// Adds "recipe" and "swaps" to the Food screen's open main meals (app-food.js
// buildFood: meals[].suggestion is the meal's share of what is left).
// One recipe is never offered for two meals of the same day.
export function planMeals(index, food, { diet, exclude, keto, lowerCarb, marks = {}, seed, meals = null }) {
  const saved = new Set(marks.saved || []), hidden = new Set(marks.hidden || []), taken = new Set();
  const wanted = new Set(Array.isArray(meals) ? meals : DEFAULT_RECIPE_MEALS);
  for (const meal of food.meals || []) {
    const slot = RECIPE_MEALS[meal.type];
    if (!slot || !wanted.has(meal.type) || !meal.suggestion?.kcal) continue;
    const picked = pickRecipe(index, { slot, want: meal.suggestion, diet, exclude, keto, lowerCarb, saved, hidden, taken, seed: `${seed}:${meal.type}` });
    if (!picked) continue;
    taken.add(picked.recipe.id);
    meal.recipe = picked.recipe;
    meal.swaps = picked.swaps;
  }
  return food;
}
