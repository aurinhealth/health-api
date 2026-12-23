// The food version's day plan (NAVRH.md, Petr 2026-11-24/25): each main meal
// still ahead gets one recipe from the library that fits its share of the
// day's target, and a few others for "Swap". Which meals get one is the
// user's choice (Settings → Meals, profile recipeMeals; Petr 2026-11-29),
// breakfast, lunch and dinner by default; a snack gets a snack recipe. Saved recipes come first when one fits; the library is always
// mixed in, so a user with few saved recipes still gets variety. Hidden
// recipes, the diet and "I don't eat" are never offered. The pick is the same
// all day (seeded by account, date and meal) and changes day to day.
// Portions by day (NAVRH.md §2): a recipe within 15 % of the meal's kcal and
// carbs is eaten as it is; further off, only the carb side changes (0.6× to 2×
// of the recipe's), and a one-pot dish or one without a carb side changes as a
// whole (0.8× to 1.25×). A hard or long day never goes below the recipe.
//
// Batch cooking (zadani-receptu.md, Petr 2026-11-18, 2026-11-29): by default
// the user cooks twice a week, on Sunday for Monday to Wednesday and on
// Wednesday for Thursday to Sunday, so each meal has the same dish for those
// days; "weekly" cooks on Sunday for the whole week, "daily" a new dish each
// day. A batch dish must keep that long (fridge days, or the freezer). The
// first pick of a period is stored (meal_plan, src/meal-plans.js), so the dish
// stays even when the day's target changes; Swap replaces it for the period.
import { filterRecipes } from './recipes.js';
import { lang, L } from './lang.js';

// Snacks never get a recipe, they are simple foods (approved plan; Petr 2026-11-29).
export const RECIPE_MEALS = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner' };
export const DEFAULT_RECIPE_MEALS = ['breakfast', 'lunch', 'dinner'];
export const BATCH_MEALS = new Set(['lunch', 'dinner']);
// A recipe this close to the meal's kcal fits it as it is (the target itself
// is an estimate with an error of about this size).
export const FIT = 0.15;
export const SWAPS = 6;

export const COOK_OFTEN = ['daily', 'twice', 'weekly'];
const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
// The days one cooking covers: { start, days, cook } (cook = the day it is cooked).
export function cookPeriod(date, often) {
  if (often === 'daily') return { start: date, days: 1, cook: date };
  const weekday = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7, monday = shift(date, -weekday);
  if (often === 'weekly') return { start: monday, days: 7, cook: shift(monday, -1) };
  return weekday < 3 ? { start: monday, days: 3, cook: shift(monday, -1) } : { start: shift(monday, 3), days: 4, cook: shift(monday, 2) };
}
// Keeps for the days after cooking (an index built before the field: unknown, allowed).
const keeps = (r, days) => days <= 1 || r.fridgeDays == null || r.freezer || r.fridgeDays >= days;

// A small stable hash (FNV-1a) of the seed.
function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// How far a recipe is from the meal: kcal first, then carbs and protein, and
// fat only above the meal's (a hard day's meal has little room for fat; Petr
// 2026-11-29: arancini for a 175 g carb, 80 g protein lunch).
function distance(r, want, giFriendly = false) {
  const off = (have, target) => (target > 0 ? Math.abs(have - target) / target : 0);
  const fatOver = want.fat > 0 ? Math.max(0, r.fat - want.fat) / want.fat : 0;
  const base = off(r.kcal, want.kcal) + off(r.carbs, want.carbs) / 2 + off(r.protein, want.protein) / 2 + fatOver / 2;
  return base - (giFriendly && r.giFriendly ? 0.25 : 0);
}

export const SIDE_MIN = 0.6, SIDE_MAX = 2, WHOLE_MIN = 0.8, WHOLE_MAX = 1.25;
// Below this share of the meal's carbs the plan adds a side (banana, bread).
export const CARB_FLOOR = 0.85;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Today's portion of a recipe, or null for the recipe as it is: { side } is
// the carb side's factor, { whole } the whole dish's, with the macros eaten.
// Carbohydrate leads (the day's training sets it; nutritionist review
// 2026-11-29), kcal only for a meal without a carb target. "short": even the
// largest portion leaves the meal under 85 % of its carbs.
export function portion(r, want, { hard = false } = {}) {
  if (!(want?.kcal > 0) || !(r?.kcal > 0)) return null;
  const off = (have, target) => (target > 0 ? Math.abs(have - target) / target : 0);
  const byCarbs = want.carbs > 0 && r.carbs > 0;
  if (off(r.kcal, want.kcal) <= FIT && (!byCarbs || off(r.carbs, want.carbs) <= FIT)) return null;
  const side = r.carbSide, split = !r.onePot && (byCarbs ? side?.carbs > 0 : side?.kcal > 0);
  const raw = split
    ? (byCarbs ? 1 + (want.carbs - r.carbs) / side.carbs : 1 + (want.kcal - r.kcal) / side.kcal)
    : (byCarbs ? want.carbs / r.carbs : want.kcal / r.kcal);
  const f = Math.round(clamp(raw, hard ? 1 : (split ? SIDE_MIN : WHOLE_MIN), split ? SIDE_MAX : WHOLE_MAX) * 100) / 100;
  const eaten = key => Math.round(split ? r[key] + (side[key] || 0) * (f - 1) : r[key] * f);
  const result = { [split ? 'side' : 'whole']: f, kcal: eaten('kcal'), carbs: eaten('carbs'), protein: eaten('protein'), fat: eaten('fat') };
  if (byCarbs && result.carbs < CARB_FLOOR * want.carbs) result.short = true;
  return f === 1 && !result.short ? null : result;
}

// The one line why today's portion is bigger (NAVRH.md §2: "More rice for
// today's 3-hour ride"); a smaller portion gets no line (never "eat less").
const SPORTS = { ride: ['jízdu', 'ride'], run: ['běh', 'run'], swim: ['plavání', 'swim'], strength: ['posilovnu', 'gym session'] };
const length = m => (m >= 60 ? `${Math.floor(m / 60)}\u00a0h${m % 60 ? ` ${m % 60}\u00a0min` : ''}` : `${m}\u00a0min`);
export function portionReason(p, training) {
  if (!p || !((p.side ?? p.whole) > 1) || !training) return null;
  const [cs, en] = SPORTS[String(training.sport || '').toLowerCase()] || ['trénink', 'training'];
  const time = training.minutes > 0 ? ` (${length(training.minutes)})` : '';
  return p.side > 1
    ? L(`Víc přílohy na dnešní ${cs}${time}.`, `More of the side for today's ${en}${time}.`)
    : L(`Větší porce na dnešní ${cs}${time}.`, `Larger portion for today's ${en}${time}.`);
}

const row = (r, saved) => ({ id: r.id, title: r.title?.[lang() === 'en' ? 'en' : 'cs'] ?? r.title, minutes: r.minutes, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat, ...(saved.has(r.id) ? { saved: true } : {}) });

// The recipe and the swaps for one meal, or null when nothing fits at all.
// days: how many days the dish must keep; fixed: the period's stored dish,
// kept while it is still allowed.
export function pickRecipe(index, { slot, want, diet, exclude, keto = false, lowerCarb = false, giFriendly = false, region = null, saved = new Set(), hidden = new Set(), taken = new Set(), seed, days = 1, fixed = null }) {
  if (!(want?.kcal > 0)) return null;
  const usable = r => !hidden.has(r.id) && !taken.has(r.id) && r.kcal > 0 && keeps(r, days);
  let all = filterRecipes(index, { slot, diet, exclude, keto, lowerCarb, region }).filter(usable);
  if (!all.length && slot === 'lunch' && (keto || lowerCarb)) {
    all = filterRecipes(index, { slot: 'dinner', diet, exclude, keto, lowerCarb, region }).filter(usable);
  }
  if (!all.length) return null;
  const kept = fixed && all.find(r => r.id === fixed);
  if (kept) {
    const rest = [...all].sort((a, b) => (saved.has(b.id) - saved.has(a.id)) || distance(a, want, giFriendly) - distance(b, want, giFriendly) || a.id.localeCompare(b.id));
    return { recipe: row(kept, saved), swaps: rest.filter(r => r.id !== kept.id).slice(0, SWAPS).map(r => row(r, saved)) };
  }
  const fits = all.filter(r => Math.abs(r.kcal - want.kcal) / want.kcal <= FIT);
  // Nothing within 15 %: the closest ones, never an empty card.
  const pool = (fits.length ? fits : [...all].sort((a, b) => distance(a, want, giFriendly) - distance(b, want, giFriendly)).slice(0, 12))
    .sort((a, b) => distance(a, want, giFriendly) - distance(b, want, giFriendly) || a.id.localeCompare(b.id));
  const mine = pool.filter(r => saved.has(r.id)), library = pool.filter(r => !saved.has(r.id));
  const h = hash(seed);
  // Saved first on most days; every third day the library, so it stays mixed in.
  const from = mine.length && (h % 3 !== 0 || !library.length) ? mine : library;
  // Among the closer half of the pool, so the pick changes day to day.
  // Nothing within 15 % of target: rotate among dishes within 15 % of the closest kcal.
  const bestKcal = pool[0].kcal;
  const close = from.filter(r => Math.abs(r.kcal - bestKcal) / bestKcal <= FIT).slice(0, 6);
  const near = fits.length ? from.slice(0, Math.max(1, Math.ceil(from.length / 2))) : (close.length ? close : pool.slice(0, 1));
  const chosen = near[h % near.length];
  const rest = [...mine, ...library].filter(r => r.id !== chosen.id).slice(0, SWAPS);
  return { recipe: row(chosen, saved), swaps: rest.map(r => row(r, saved)) };
}

// Adds "recipe" and "swaps" to the Food screen's open main meals (app-food.js
// buildFood: meals[].suggestion is the meal's share of what is left).
// One recipe is never offered for two meals of the same day. A batch dish
// says when it is cooked and for how many days ("batch"); a meal with no
// dish that keeps gets a dish of the day. Returns the picks to store:
// { mealType: recipeId } for meals the period had no dish for yet.
export function planMeals(index, food, { diet, exclude, keto, lowerCarb, giFriendly = false, region = null, marks = {}, seed, meals = null, date = food.date, often = 'twice', stored = {}, dayStored = null, freshDay = null, hard = false, training = null }) {
  const saved = new Set(marks.saved || []), hidden = new Set(marks.hidden || []), taken = new Set(), fresh = {};
  const wanted = new Set(Array.isArray(meals) ? meals : DEFAULT_RECIPE_MEALS);
  const period = cookPeriod(date, COOK_OFTEN.includes(often) ? often : 'twice');
  for (const meal of food.meals || []) {
    const slot = RECIPE_MEALS[meal.type];
    if (!slot || !wanted.has(meal.type) || !meal.suggestion?.kcal) continue;
    const useBatch = BATCH_MEALS.has(meal.type) && period.days > 1;
    const currentFixed = useBatch ? (stored[meal.type] ?? dayStored?.[meal.type] ?? null) : ((dayStored?.[meal.type] ?? stored[meal.type]) ?? null);
    const ask = { slot, want: meal.suggestion, diet, exclude, keto, lowerCarb, giFriendly, region, saved, hidden, taken, fixed: currentFixed };
    let picked = useBatch ? pickRecipe(index, { ...ask, days: period.days, seed: `${seed}:${period.start}:${meal.type}` }) : null;
    const batch = Boolean(useBatch && picked);
    if (!picked) picked = pickRecipe(index, { ...ask, days: 1, seed: `${seed}:${date}:${meal.type}` });
    if (!picked) continue;
    taken.add(picked.recipe.id);
    if (picked.recipe.id !== currentFixed) {
      if (batch || stored[meal.type]) fresh[meal.type] = picked.recipe.id;
      else if (freshDay) freshDay[meal.type] = picked.recipe.id;
    }
    const today = portion(index.byId.get(picked.recipe.id), meal.suggestion, { hard });
    const why = portionReason(today, training);
    if (why) today.reason = why;
    // A period's first pick after it started is cooked today (nothing was cooked before).
    const cook = batch && !stored[meal.type] && period.start < date ? date : period.cook;
    // plan: the start date where Swap stores this dish (period.start for batch/solo, date for shared non-batch).
    const planStart = !batch && freshDay ? date : period.start;
    meal.recipe = { ...picked.recipe, plan: planStart, ...(batch ? { batch: { cook, from: period.start, days: period.days } } : {}), ...(today ? { portion: today } : {}) };
    meal.swaps = picked.swaps.map(s => {
      const sp = portion(index.byId.get(s.id), meal.suggestion, { hard });
      return sp ? { ...s, portion: sp } : s;
    });
  }
  return fresh;
}
