// The food version's day plan (NAVRH.md, Petr 2026-11-24/25): each main meal
// still ahead gets one recipe from the library that fits its share of the
// day's target, and a few others for "Swap". Which meals get one is the
// user's choice (Settings → Meals, profile recipeMeals; Petr 2026-11-29),
// breakfast, lunch and dinner by default; a snack gets a snack recipe. Saved recipes come first when one fits; the library is always
// mixed in, so a user with few saved recipes still gets variety. Hidden
// recipes, the diet and "I don't eat" are never offered. The pick is the same
// all day (seeded by account, date and meal) and changes day to day.
// Portions by day (NAVRH.md §2): a recipe within 15 % of the meal's kcal and
// carbs keeps its side. A separate protein portion may grow by up to 50%.
// Outside the band the carb side changes (0.6× to 2×
// of the recipe's), and a one-pot dish or one without a carb side changes as a
// whole (0.8× to 1.25×). A hard or long day never goes below the recipe.
//
// Batch cooking (zadani-receptu.md, Petr 2026-11-18, 2026-11-29): by default
// the user cooks twice a week, on Sunday for Monday to Wednesday and on
// Wednesday for Thursday to Sunday, so each meal has the same dish for those
// days; "weekly" cooks on Sunday for the whole week, "daily" a new dish each
// day. A batch dish must keep that long (fridge days, or the freezer). The
// first pick of a period is stored (meal_plans, src/recipes.js), so the dish
// stays even when the day's target changes; Swap replaces it for the period.
import { ownPortion } from './shared-meals.js';
import { needsCheck } from './food-home.js';
import { filterRecipes } from './recipes.js';
import { lang, L } from './lang.js';

// Snacks are opt-in, independently for each slot.
export const RECIPE_MEALS = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack_am: 'snack', snack_pm: 'snack', snack_late: 'snack' };
export const DEFAULT_RECIPE_MEALS = ['breakfast', 'lunch', 'dinner'];
export const BATCH_MEALS = new Set(['lunch', 'dinner']);
// A recipe this close to the meal's kcal fits it as it is (the target itself
// is an estimate with an error of about this size).
export const FIT = 0.15;
export const SWAPS = 6;

export const COOK_OFTEN = ['daily', 'twice', 'weekly'];
const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
// The days one cooking covers: { start, days, cook } (cook = the day it is cooked).
export function cookPeriod(date, often, kitchen = []) {
  const chosen = Array.from({ length: 7 }, (_, i) => i).filter(i => kitchen.includes('day' + i));
  if (chosen.length) {
    // Cook the day before the first planned serving, including across Sunday.
    const today = (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
    const ago = Math.min(...chosen.map(day => (today - day + 6) % 7 + 1));
    const days = Math.min(...chosen.map(day => (day - today + ago + 6) % 7 + 1));
    return { start: shift(date, 1 - ago), cook: shift(date, -ago), days };
  }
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
  const fitsBase = off(r.kcal, want.kcal) <= FIT && (!byCarbs || off(r.carbs, want.carbs) <= FIT);
  const side = r.carbSide, split = !r.onePot && (byCarbs ? side?.carbs > 0 : side?.kcal > 0);
  const raw = split
    ? (byCarbs ? 1 + (want.carbs - r.carbs) / side.carbs : 1 + (want.kcal - r.kcal) / side.kcal)
    : (byCarbs ? want.carbs / r.carbs : want.kcal / r.kcal);
  const f = Math.round(clamp(fitsBase ? 1 : raw, hard ? 1 : (split ? SIDE_MIN : WHOLE_MIN), split ? SIDE_MAX : WHOLE_MAX) * 100) / 100;
  const eaten = key => Math.round(split ? r[key] + (side[key] || 0) * (f - 1) : r[key] * f);
  const result = { [split ? 'side' : 'whole']: f, kcal: eaten('kcal'), carbs: eaten('carbs'), protein: eaten('protein'), fat: eaten('fat') };
  // Only grow an independently measurable protein component. Never
  // displace carbs, exceed the calorie band, or scale a mixed pot twice.
  const part = r.proteinPart;
  if (split && part?.protein > 0 && part.kcal > 0 && result.protein < want.protein * 0.85) {
    const room = (target, have, unit) => target > 0 && unit > 0 ? (target * (1 + FIT) - have) / unit : Infinity;
    const gain = Math.floor(100 * Math.min(0.5, (want.protein - result.protein) / part.protein,
      room(want.kcal, result.kcal, part.kcal), room(want.carbs, result.carbs, part.carbs),
      room(want.fat, result.fat, part.fat))) / 100;
    if (gain >= 0.05 && part.protein * gain >= 1) {
      result.proteinFactor = (100 + Math.round(100 * gain)) / 100;
      for (const key of ['kcal', 'carbs', 'protein', 'fat']) result[key] = Math.round(result[key] + gain * (part[key] || 0));
    }
  }
  if (byCarbs && result.carbs < CARB_FLOOR * want.carbs) result.short = true;
  return f === 1 && !result.short && !result.proteinFactor ? null : result;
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
// Suggest complete, eligible alternatives with the same main or the same side.
// Do not replace names in cooking instructions or reuse the original macros.
function alternatives(index, current, candidates, saved) {
  const ordinary = candidates.filter(r=>r.id!==current.id);
  if (!index.ingredients?.length || !['lunch','dinner'].includes(current.slot))
    return ordinary.slice(0,SWAPS).map(r=>row(r,saved));
  index.names ??= new Map(index.ingredients.map(i=>[i.k,i]));
  const kind = (recipe, re) => recipe.ingredients.map(k=>index.names.get(k)?.en?.match(re)?.[1]?.toLowerCase()).find(Boolean);
  const side = /^(rice|potatoes|pasta|bulgur|quinoa|couscous|buckwheat|noodles)\b/i;
  const meat = /^(chicken|turkey|beef|pork|lamb|salmon|cod|tuna|trout)\b/i;
  const a = kind(current,side), b = kind(current,meat);
  const result = ordinary.slice(0,SWAPS).map(r=>row(r,saved));
  if (!a || !b) return result;
  let end = result.length;
  for (const change of ['side','meat']) {
    const match = ordinary.find(r=>{
      const c=kind(r,side), d=kind(r,meat);
      return c && d && (change==='side' ? c!==a && d===b : c===a && d!==b);
    });
    if (!match) continue;
    const existing = result.find(r=>r.id===match.id);
    if (existing) existing.change=change;
    else {
      while (end && result[end-1].change) end--;
      if (end) result[--end]={...row(match,saved),change};
    }
  }
  return result;
}

export function pickRecipe(index, { slot, want, diet, exclude, keto = false, lowerCarb = false, giFriendly = false, region = null, saved = new Set(), hidden = new Set(), taken = new Set(), seed, days = 1, fixed = null, hard = false, kitchen = [], priority = new Set(), history = [] }) {
  if (!(want?.kcal > 0)) return null;
  const usable = r => !hidden.has(r.id) && !taken.has(r.id) && r.kcal > 0
    && (days === 1 || (kitchen.includes('noFreezer') ? r.fridgeDays >= days : keeps(r, days)))
    && (!kitchen.includes('easy') || r.difficulty === 1)
    && (!kitchen.includes('quick') || (r.minutes > 0 && r.minutes <= 30))
    && !(r.equipment || []).some(key => kitchen.includes(key) || (key === 'burners_3' && kitchen.includes('hob')));
  let all = filterRecipes(index, { slot, diet, exclude, keto, lowerCarb, region }).filter(usable);
  if (!all.length && slot === 'lunch' && (keto || lowerCarb)) {
    all = filterRecipes(index, { slot: 'dinner', diet, exclude, keto, lowerCarb, region }).filter(usable);
  }
  if (!all.length) return null;
  // Rank the portions actually eaten. Compute once per candidate, outside sort.
  // Infer a small ingredient preference from explicit saves only. Hidden
  // dishes and exclusions remain hard filters, independent of this signal.
  const liked = new Map();
  for (const id of [...saved].slice(0, 30)) {
    const dish = index.byId?.get(id);
    for (const key of dish?.ingredients ?? []) liked.set(key, (liked.get(key) || 0) + 1);
  }
  const last = new Set(history.slice(0, 3));
  for (const id of history) {
    for (const key of index.byId?.get(id)?.ingredients || []) liked.set(key, (liked.get(key) || 0) + 1);
  }
  const scores = new Map(all.map(r => {
    const actual = portion(r, want, { hard }) ?? r;
    const similar = (r.ingredients || []).filter(key => liked.get(key) >= 2).length;
    const score = distance({ ...actual, giFriendly: r.giFriendly }, want, giFriendly) - Math.min(0.06, similar * 0.015) + (last.has(r.id) ? 0.25 : 0);
    return [r, { kcal: actual.kcal, score, adequate: actual.protein >= want.protein * 0.85 && actual.carbs >= want.carbs * 0.85 }];
  }));
  const compare = (a, b) => scores.get(a).score - scores.get(b).score || a.id.localeCompare(b.id);
  const kept = fixed && all.find(r => r.id === fixed);
  if (kept) {
    const rest = [...all].sort((a, b) => (saved.has(b.id) - saved.has(a.id)) || compare(a, b));
    return { recipe: row(kept, saved), swaps: alternatives(index,kept,rest,saved) };
  }
  const band = all.filter(r => Math.abs(scores.get(r).kcal - want.kcal) / want.kcal <= FIT);
  const adequate = band.filter(r => scores.get(r).adequate);
  const fits = adequate.length >= 7 ? adequate : band;
  // Nothing within 15 %: the closest ones, never an empty card.
  const pool = (fits.length ? fits : [...all].sort((a, b) => compare(a, b)).slice(0, 12))
    .sort((a, b) => compare(a, b));
  const mine = pool.filter(r => saved.has(r.id)), library = pool.filter(r => !saved.has(r.id));
  const h = hash(seed);
  // Saved first on most days; every third day the library, so it stays mixed in.
  const from = mine.length && (h % 3 !== 0 || !library.length) ? mine : library;
  // Rotate more widely when there are enough nutritionally suitable dishes.
  // Nothing within 15 % of target: rotate among dishes within 15 % of the closest kcal.
  const bestKcal = scores.get(pool[0]).kcal;
  const close = from.filter(r => Math.abs(scores.get(r).kcal - bestKcal) / bestKcal <= FIT).slice(0, 6);
  const near = fits.length ? from.slice(0, Math.max(1, Math.ceil(from.length * (adequate.length >= 7 ? 0.75 : 0.5)))) : (close.length ? close : pool.slice(0, 1));
  const useFirst = fits.filter(r=>r.ingredients.some(k=>priority.has(k)));
  const chosen = useFirst.length ? useFirst[h % Math.min(useFirst.length,3)] : near[h % near.length];
  const rest = [...mine, ...library].filter(r => r.id !== chosen.id);
  return { recipe: row(chosen, saved), swaps: alternatives(index,chosen,rest,saved) };
}

// Adds "recipe" and "swaps" to the Food screen's open main meals (app-food.js
// buildFood: meals[].suggestion is the meal's share of what is left).
// One recipe is never offered for two meals of the same day. A batch dish
// says when it is cooked and for how many days ("batch"); a meal with no
// dish that keeps gets a dish of the day. Returns the picks to store:
// { mealType: recipeId } for meals the period had no dish for yet.
export function planMeals(index, food, { diet, exclude, keto, lowerCarb, giFriendly = false, region = null, marks = {}, kitchen = [], seed, meals = null, date = food.date, often = 'twice', stored = {}, dailyPicks = stored, todayDate = null, hard = false, training = null }) {
  const saved = new Set(marks.saved || []), hidden = new Set(marks.hidden || []), taken = new Set(), fresh = {};
  const wanted = new Set(Array.isArray(meals) ? meals : DEFAULT_RECIPE_MEALS);
  const period = cookPeriod(date, COOK_OFTEN.includes(often) ? often : 'twice', kitchen);
  // The week endpoint passes the same request-local marks through days in order.
  // Reserve one recommendation per ingredient, without changing actual stock.
  const offered = marks.offeredStock ?? new Set();
  if (marks.stock?.length && !marks.offeredStock) Object.defineProperty(marks,'offeredStock',{value:offered});
  const priority = new Set((marks.stock || []).filter(x=>!offered.has(x.k) && !needsCheck(x,date) && x.grams>0 && (!x.date || x.date>=date)
    && (x.date ? Date.parse(x.date)-Date.parse(date)<=2*86400000 : x.opened)).map(x=>x.k));
  for (const meal of food.meals || []) {
    const slot = RECIPE_MEALS[meal.type];
    if (marks.stock?.removed?.includes(date+'/'+meal.type)) {
      meal.removed=true;
      continue;
    }
    const shared=marks.stock?.shared?.find(x=>x.date===date && x.meal===meal.type);
    if (shared && !meal.entries?.length) {
      const dish=index.byId.get(shared.recipe);
      const part=shared.parts.find(p=>p.mine);
      if (dish && part && !hidden.has(dish.id) && filterRecipes({...index,recipes:[dish]},{diet,exclude,keto,lowerCarb}).length) {
        const mine=ownPortion(dish,part);
        meal.recipe={...row(dish,saved),portion:mine,shared,plan:date,kept:true};
        meal.swaps=[];
        taken.add(dish.id);
      } else meal.recipeUnavailable=L('Společné jídlo neodpovídá tvému nastavení.', 'The shared dish no longer matches your preferences.');
      continue;
    }
    if (!slot || !wanted.has(meal.type) || !meal.suggestion?.kcal) continue;
    const ask = { priority, slot, want: meal.suggestion, diet, exclude, keto, lowerCarb, giFriendly, region, saved, hidden, taken, hard, kitchen, history: kitchen.includes('learn') ? marks.history || [] : [], fixed: stored[meal.type] ?? null };
    const daily = (slot === 'lunch' && kitchen.includes('freshLunch')) || (slot === 'dinner' && kitchen.includes('freshDinner'));
    const individual = daily || !BATCH_MEALS.has(meal.type);
    if (individual) ask.fixed = dailyPicks[meal.type] ?? null;
    const useBatch = !daily && BATCH_MEALS.has(meal.type) && period.days > 1;
    let picked = useBatch ? pickRecipe(index, { ...ask, days: period.days, seed: `${seed}:${period.start}:${meal.type}` }) : null;
    const batch = Boolean(useBatch && picked);
    if (!picked && useBatch) ask.fixed = dailyPicks[meal.type] ?? null;
    if (!picked) picked = pickRecipe(index, { ...ask, days: 1, seed: `${seed}:${date}:${meal.type}` });
    if (!picked) {
      meal.recipeUnavailable = L('Pro tohle jídlo žádný recept nevyhovuje. Zkontroluj čas a vybavení v nastavení jídel.', 'No recipe fits this meal. Check your time and equipment in meal settings.');
      continue;
    }
    const pinned = picked.recipe.id === ask.fixed;
    if (pinned) picked.recipe.kept = true;
    // A large unplanned meal may leave less than the smallest recipe portion.
    // Keep a deliberate pick visible. Never erase a stored batch or log food.
    if (food.kcal > 0 && food.target > 0) {
      const remaining = Math.max(0,food.target-food.kcal);
      const fitsToday = r => (portion(index.byId.get(r.id),meal.suggestion,{hard}) ?? r).kcal <= remaining * (1+FIT);
      const possible = picked.swaps.filter(fitsToday);
      if (!fitsToday(picked.recipe)) {
        if (pinned) picked.recipe.overBudget = true;
        else if (possible.length) picked.recipe = possible.shift();
        else {
          meal.recipeUnavailable = L('Do dnešního cíle se už nevejde ani menší porce z nabídky.', 'Even the smallest available portion exceeds today’s remaining target.');
          continue;
        }
      }
      picked.swaps = possible;
    }
    taken.add(picked.recipe.id);
    if (!individual && (!useBatch || batch) && picked.recipe.id !== stored[meal.type] && (batch || stored[meal.type])) fresh[meal.type] = picked.recipe.id;
    const dish = index.byId.get(picked.recipe.id);
    const used = dish.ingredients.find(k=>priority.has(k));
    if (used) {
      const item=index.ingredients?.find(i=>i.k===used);
      if (item) picked.recipe.stockGrams = Math.round(marks.stock.filter(x=>x.k===used && !needsCheck(x,date) && (!x.date || x.date>=date)).reduce((sum,x)=>sum+x.grams,0));
      if (item) picked.recipe.useFirst = lang()==='en'?item.en:item.cs;
      for (const k of dish.ingredients) if (priority.delete(k)) offered.add(k);
    }
    const today = portion(dish, meal.suggestion, { hard });
    const why = portionReason(today, training);
    if (why) today.reason = why;
    // A period's first pick after it started is cooked today (nothing was cooked before).
    const pickedOn = picked.recipe.id === stored[meal.type] ? stored.pickedOn?.[meal.type] : todayDate;
    const cook = pickedOn && pickedOn > period.cook && pickedOn <= date ? pickedOn
      : batch && !stored[meal.type] && period.start < date ? date : period.cook;
    const from = cook > period.start ? cook : period.start;
    const span = Math.max(1, period.days - Math.round((Date.parse(from) - Date.parse(period.start)) / 86400000));
    const separateDays = Array.from({length:span},(_,i)=>shift(from,i)).filter(d=>
      marks.stock?.removed?.includes(d+'/'+meal.type) || marks.stock?.shared?.some(x=>x.meal===meal.type && x.date===d)).length;
    const days = Math.max(1,span-separateDays);
    // plan: the period the dish belongs to (Swap stores it there).
    const frozen = batch && dish.freezer && dish.fridgeDays > 0 && dish.fridgeDays < span;
    meal.recipe = { ...picked.recipe, ...(frozen ? {freezeAfter:dish.fridgeDays} : {}), plan: batch ? period.start : date, ...(batch ? { batch: { cook, from, days } } : {}), ...(today ? { portion: today } : {}) };
    meal.swaps = picked.swaps.map(s => {
      const sp = portion(index.byId.get(s.id), meal.suggestion, { hard });
      return sp ? { ...s, portion: sp } : s;
    });
  }
  return fresh;
}
