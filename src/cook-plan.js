// The week of meals with cook days (approved Household v11, aurin-domov
// design/schvalene.md "household"): the user picks the days they cook. The
// dinner of a cook day is a batch that also covers the lunches of the next two
// days; a dinner no batch is near gets a quick recipe; the other meals are
// simple foods (simple-meals.js). A profile without cook days keeps the older
// plan (meal-plan.js planMeals).
//
// The dish of a batch is stored under its cook day (meal_plans or, in a linked
// household, household_meal_plans), so its lunches always show what was cooked.
import { DEFAULT_RECIPE_MEALS, pickRecipe, portion, portionReason } from './meal-plan.js';
import { COVER_DAYS, batchCovers, cleanCookDays, cleanCookMoves, isCookDay, lunchSource, shift } from './cook-days.js';
import { L, lang } from './lang.js';
export { batchCovers, cleanCookDays, cleanCookMoves, isCookDay, lunchSource } from './cook-days.js';
import { filterRecipes, plateOf, recipeMarks } from './recipes.js';
import { dashboardProfile } from './dashboard-shared.js';
import { localToday } from './user-time.js';
import { cleanAvoid } from './diet.js';
import { combinedHouseholdDiet, getUserHouseholdContext, syncMemberDiet, saveHouseholdPortions, loadPartnerPortions } from './household.js';
import { SIMPLE, allowedSimple, isSimple, simpleMeal } from './simple-meals.js';

// A quick recipe is on the table in this many minutes.
export const QUICK_MINUTES = 25;

function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Plans the open meals of one day in place (built.meals[].recipe or .simple).
// stored: Map "date:meal" -> the stored dish of any day; fresh gets the new
// picks under the same keys. A cook day without a stored dish was never
// cooked, so its lunches are simple foods.
export function planCookDay(index, food, { days, moves = {}, meals = null, stored = new Map(), fresh = new Map(), marks = {}, seed, past = false,
  diet = null, exclude = '', keto = false, lowerCarb = false, giFriendly = false, region = null, hard = false, training = null }) {
  const date = food.date, wanted = new Set(Array.isArray(meals) ? meals : DEFAULT_RECIPE_MEALS);
  const saved = new Set(marks.saved || []), hidden = new Set(marks.hidden || []);
  const dishAt = key => fresh.get(key) ?? stored.get(key) ?? null;
  const eats = type => !food.mealSlots?.length || food.mealSlots.includes(type);
  // What was planned in the week before and is planned after is not repeated.
  const near = key => { const other = new Set(); for (const [k, id] of [...stored, ...fresh]) if (k !== key && Math.abs(Date.parse(k.slice(0, 10)) - Date.parse(date)) <= 7 * 864e5) other.add(id); return other; };
  const batches = wanted.has('dinner') && eats('dinner');
  const rules = { diet, exclude, keto, lowerCarb, giFriendly, region, saved, hidden };

  // A dish picked by hand may come from another region than the plan's own picks.
  const anyRegion = id => { const from = index?.byId.get(id)?.region; return from && from !== 'intl' && from !== region ? { region: null } : {}; };
  const pick = (key, want, options) => {
    const fixed = dishAt(key), taken = near(key);
    taken.delete(fixed);
    const ask = { ...rules, ...anyRegion(fixed), want, seed: `${seed}:${key}`, fixed: isSimple(fixed) ? null : fixed, ...options };
    return pickRecipe(index, { ...ask, taken }) || pickRecipe(index, ask);
  };
  const row = (meal, want, picked, plan, extra) => {
    const known = index.byId.get(picked.recipe.id), today = portion(known, want, { hard }), why = portionReason(today, training);
    if (why) today.reason = why;
    // freshSide: the side is cooked on its own, so the boxes of a batch get it fresh each day.
    meal.recipe = { ...picked.recipe, ...plateOf(index, picked.recipe.id), plan: plan.date, planMeal: plan.meal, ...(known?.carbSide && !known.onePot ? { freshSide: true } : {}), ...extra, ...(today ? { portion: today } : {}) };
    meal.swaps = picked.swaps.map(s => { const p = portion(index.byId.get(s.id), want, { hard }); return { ...s, ...plateOf(index, s.id), ...(p ? { portion: p } : {}) }; });
  };
  const keep = (key, id) => { if (dishAt(key) !== id) fresh.set(key, id); };

  const coversOf = cook => batchCovers(cook, days, moves, { lunch: wanted.has('lunch') && eats('lunch') });
  for (const meal of food.meals || []) {
    // A meal not logged yet keeps its plan all day, also after its usual hour or with the day's target reached: the pot is for more days than today.
    const want = meal.suggestion?.kcal > 0 ? meal.suggestion : meal.entries?.length ? null : meal.target;
    const key = `${date}:${meal.type}`, chosen = dishAt(key);
    if (past || !(want?.kcal > 0)) {
      // A logged meal keeps the dish that was planned for it: the way back to its recipe.
      const source = meal.type === 'lunch' ? lunchSource(date, days, moves) : null;
      const done = index?.byId.get(chosen ?? (source ? dishAt(`${source}:dinner`) : null));
      const title = done && (done.title?.[lang() === 'en' ? 'en' : 'cs'] ?? done.title);
      if (done) meal.recipe = { id: done.id, title, ...plateOf(index, done.id), minutes: done.minutes, kcal: done.kcal, protein: done.protein, carbs: done.carbs, fat: done.fat, plan: source && chosen == null ? source : date, planMeal: source && chosen == null ? 'dinner' : meal.type, done: true };
      // The pot stays in the week after its dinner is eaten: its boxes are still to come.
      const cook = source && chosen == null ? source : meal.type === 'dinner' && batches && isCookDay(date, days, moves) ? date : null;
      if (done && cook) Object.assign(meal.recipe, { kind: 'batch', batch: { cook, days: coversOf(cook).length, covers: coversOf(cook), ...(cook !== date ? { leftover: true } : {}) } });
      continue;
    }
    // A recipe was looked for: the app says when nothing fits what the user doesn't eat.
    let asked = false;
    if (index && !isSimple(chosen)) {
      const source = meal.type === 'lunch' && wanted.has('lunch') && batches ? lunchSource(date, days, moves) : null;
      const cooked = source && dishAt(`${source}:dinner`), covers = coversOf;
      if (chosen == null && cooked && !isSimple(cooked)) {
        // The box from the fridge is what was cooked, also when the diet changed since.
        const known = index.byId.get(cooked);
        const allowed = known && pickRecipe({ ...index, recipes: [known] }, { ...rules, ...anyRegion(cooked), slot: known.slot, want, hidden: new Set(), seed: key, fixed: cooked });
        if (allowed) {
          row(meal, want, { ...allowed, swaps: [] }, { date: source, meal: 'dinner' }, { kind: 'batch', batch: { cook: source, days: covers(source).length, covers: covers(source), leftover: true } });
          continue;
        }
      }
      if (meal.type === 'dinner' && batches && isCookDay(date, days, moves)) {
        asked = true;
        const covered = covers(date), picked = pick(key, want, { slot: 'dinner', days: covered.length > 1 ? COVER_DAYS : 1 });
        if (picked) {
          keep(key, picked.recipe.id);
          row(meal, want, picked, { date, meal: 'dinner' }, { kind: 'batch', batch: { cook: date, days: covered.length, covers: covered } });
          continue;
        }
      }
      // A dinner two days or more after the last cooking, a recipe breakfast, and a lunch with no batch in the week.
      const far = meal.type === 'dinner' && batches && ![1, 2].some(n => isCookDay(shift(date, -n), days, moves));
      const own = meal.type === 'breakfast' && wanted.has('breakfast') || meal.type === 'lunch' && wanted.has('lunch') && !batches;
      if (far || own || chosen != null) {
        asked ||= far || own;
        const fast = { ...index, recipes: index.recipes.filter(r => r.minutes != null && r.minutes <= QUICK_MINUTES || r.id === chosen) };
        const slot = { slot: meal.type, days: 1 };
        const quick = fast.recipes.length ? fast : index;
        const fixed = chosen, taken = near(key); taken.delete(fixed);
        const ask = { ...rules, ...anyRegion(chosen), ...slot, want, seed: `${seed}:${key}`, fixed };
        const picked = pickRecipe(quick, { ...ask, taken }) || pickRecipe(index, ask);
        if (picked) { keep(key, picked.recipe.id); row(meal, want, picked, { date, meal: meal.type }, { kind: far ? 'quick' : 'recipe' }); continue; }
      }
    }
    if (asked) meal.noRecipe = true;
    const list = keto || lowerCarb ? [] : allowedSimple(meal.type, { diet, exclude });
    if (!list.length) continue;
    const mine = isSimple(chosen) && list.includes(chosen.slice(2)) ? chosen.slice(2) : null;
    // Turns through the list day by day, so two days in a row differ.
    const at = (Math.round(Date.parse(date + 'T12:00:00Z') / 864e5) + hash(`${seed}:${meal.type}`) % 7) % list.length;
    const id = mine || list[at], others = [...list.slice(at), ...list.slice(0, at)].filter(x => x !== id);
    meal.simple = { ...simpleMeal(id, want.kcal), plan: date, planMeal: meal.type };
    meal.simpleSwaps = others.slice(0, 3).map(x => simpleMeal(x, want.kcal));
  }
  return fresh;
}
// Why this dish can't be on that meal of a week with cook days, or null when it
// can: what the plan would replace by another one is refused, not swapped back.
export function unfitDish(index, id, { date, meal, days, moves = {}, meals = null, lunch = true, hidden = [], diet = null, exclude = '', keto = false, lowerCarb = false }) {
  const wrong = L('Tohle se k tomuhle jídlu dne nehodí. Vyber jiné.', "This doesn't suit this meal of the day. Pick another one.");
  if (isSimple(id)) return allowedSimple(meal, { diet, exclude }).includes(id.slice(2)) ? null : wrong;
  const recipe = index.byId.get(id), ask = { ...index, recipes: recipe ? [recipe] : [] };
  if (!filterRecipes(ask, { diet, exclude, keto, lowerCarb }).length) return L('Tenhle recept nesedí k tomu, co u stolu nejíte.', "This recipe doesn't fit what someone at the table doesn't eat.");
  if (hidden.includes(id)) return L('Tenhle recept máš skrytý. Nejdřív ho vrať zpět.', 'You hid this recipe. Show it again first.');
  if (recipe.slot !== meal && !(meal === 'lunch' && recipe.slot === 'dinner' && (keto || lowerCarb))) return wrong;
  const wanted = new Set(Array.isArray(meals) ? meals : DEFAULT_RECIPE_MEALS);
  const boxes = meal === 'dinner' && wanted.has('dinner') && isCookDay(date, days, moves) && batchCovers(date, days, moves, { lunch: lunch && wanted.has('lunch') }).length > 1;
  return boxes && !(recipe.fridgeDays == null || recipe.freezer || recipe.fridgeDays >= COVER_DAYS)
    ? L('Tohle jídlo do dalších dnů nevydrží. Vyber jiné.', "This dish doesn't keep for the next days. Pick another one.") : null;
}
export const knownDish = (index, id) => index?.byId.has(id) || isSimple(id) && Object.hasOwn(SIMPLE, id.slice(2));

// The stored dishes from two weeks back to the last asked day, "date:meal" -> id.
export async function storedDishes(db, table, owner, from, to) {
  const column = table === 'meal_plans' ? 'user_id' : 'household_id';
  const rows = await db.prepare(`SELECT start, meal, recipe_id FROM ${table} WHERE ${column}=? AND start>=? AND start<=?`).bind(owner, shift(from, -14), to).all()
    .catch(error => { if (/no such table/i.test(String(error?.message || error))) return { results: [] }; throw error; });
  return new Map((rows.results || []).map(r => [`${r.start}:${r.meal}`, r.recipe_id]));
}
// "date:meal" picks grouped by day, as saveMealPlan and saveHouseholdMealPlan take them.
export function picksByDay(fresh) {
  const out = new Map();
  for (const [key, id] of fresh) { const date = key.slice(0, 10); out.set(date, { ...out.get(date), [key.slice(11)]: id }); }
  return out;
}

// Plans the days in place and stores the new picks. days: [{ built, hard,
// training, giFriendly }] in order. household: the linked household or null,
// its cook days win over the profile's. avoid: what the people without an own
// account don't eat, sent by the phone and never stored.
export async function planCooking({ env, central, index, profile, household = null, avoid = [], region, days, save, saveShared }) {
  const cook = household ? household.cookDays : cleanCookDays(profile?.cookDays), moves = household ? household.cookMoves : cleanCookMoves(profile?.cookMoves);
  if (!cook || !days.length) return;
  const dates = days.map(d => d.built.date), first = dates[0], last = dates.at(-1);
  if (household) await syncMemberDiet(central, household, env.USER_ID, profile);
  const [marks, stored, partners] = await Promise.all([
    recipeMarks(env.DB, env.USER_ID),
    household ? storedDishes(central, 'household_meal_plans', household.id, first, last) : storedDishes(env.DB, 'meal_plans', env.USER_ID, first, last),
    household ? loadPartnerPortions(central, household.id, env.USER_ID, first, last) : null
  ]);
  const { diet, exclude } = combinedHouseholdDiet(household, { ...profile, dietAvoid: cleanAvoid(profile?.dietAvoid) }, avoid), fresh = new Map(), portions = [];
  const options = { days: cook, moves, meals: profile?.recipeMeals ?? null, stored, fresh, marks, seed: household ? `household:${household.id}` : `${env.USER_ID}`,
    diet, exclude, keto: profile?.dietStyle === 'keto', lowerCarb: profile?.dietStyle === 'lower_carb', region };
  for (const { built, hard = false, training = null, giFriendly = false, today } of days) {
    // One day opened on its own before its week: its lunch's batch is picked first.
    const source = lunchSource(built.date, cook, moves), dinner = built.meals.find(m => m.type === 'dinner');
    if (source && source >= today && source < first && !stored.has(`${source}:dinner`) && !fresh.has(`${source}:dinner`) && dinner?.target)
      planCookDay(index, { date: source, mealSlots: built.mealSlots, meals: [{ type: 'dinner', suggestion: dinner.target }] }, { ...options, hard, giFriendly });
    planCookDay(index, built, { ...options, hard, training, giFriendly, past: built.date < today });
    if (!household) continue;
    for (const meal of built.meals) {
      if (!meal.recipe || meal.recipe.done) continue;
      const by = meal.recipe.portion, base = by?.whole ?? 1;
      portions.push({ date: built.date, meal: meal.type, recipeId: meal.recipe.id, baseFactor: base, carbFactor: by?.whole ?? by?.side ?? 1 });
      // Only the dish and the size of the portion, nothing about the body.
      meal.recipe.partnerPortions = household.partners.map(p => {
        const theirs = partners.get(`${built.date}:${meal.type}`)?.get(p.userId);
        return theirs?.recipeId === meal.recipe.id ? { name: p.name, base: theirs.base, carb: theirs.carb } : { name: p.name, base: 1, carb: 1, estimated: true };
      });
    }
  }
  const failed = error => console.error('Meal plan save failed', error.message);
  await Promise.all([
    ...[...picksByDay(fresh)].map(([date, picks]) => (household ? saveShared(central, household.id, date, picks, { overwriteMeals: new Set([...stored.keys()].filter(k => k.startsWith(date)).map(k => k.slice(11))) }) : save(env.DB, env.USER_ID, date, picks)).catch(failed)),
    household && portions.length ? saveHouseholdPortions(central, household.id, env.USER_ID, portions).catch(failed) : null
  ]);
}

// Moves the batch of a cook day to another day of the same week, only this
// week, with its dish. Not from or to a day gone by, nor onto a cook day.
// Returns { cookMoves } or null. Moving it back clears the move.
export async function moveCookDay(env, body) {
  const from = String(body?.from || ''), to = String(body?.to || ''), today = localToday(), central = env.RAW_DB || env.DB;
  const [profile, household] = await Promise.all([dashboardProfile(env).catch(() => null), getUserHouseholdContext(central, env.USER_ID)]);
  const days = household ? household.cookDays : cleanCookDays(profile?.cookDays), moves = household ? household.cookMoves : cleanCookMoves(profile?.cookMoves);
  if (!days || !(from >= today && to >= today) || !cleanCookMoves({ [from]: to })[from] || !isCookDay(from, days, moves) || isCookDay(to, days, moves)) return null;
  const next = Object.fromEntries(Object.entries(moves).filter(([, at]) => at >= shift(today, -7))), origin = Object.keys(next).find(k => next[k] === from) ?? from;
  if (origin === to) delete next[origin]; else next[origin] = to;
  const db = household ? central : env.DB, table = household ? 'household_meal_plans' : 'meal_plans', column = household ? 'household_id' : 'user_id', owner = household ? household.id : env.USER_ID;
  const cookMoves = cleanCookMoves(next), text = JSON.stringify(cookMoves);
  await db.batch([
    household ? db.prepare('UPDATE households SET cook_moves_json=? WHERE id=?').bind(text, owner)
      : db.prepare("UPDATE dashboard_profile SET profile_json=json_set(profile_json,'$.cookMoves',json(?)) WHERE user_id=? AND id=1").bind(text, owner)
  ]);
  // The dish goes with the batch; the new day's own dinner is dropped, the old day gets a new one.
  const stored = await storedDishes(db, table, owner, from < to ? from : to, from < to ? to : from), dish = stored.get(`${from}:dinner`);
  if (stored.size) await db.batch([
    db.prepare(`DELETE FROM ${table} WHERE ${column}=? AND start IN (?,?) AND meal='dinner'`).bind(owner, from, to),
    ...(dish ? [db.prepare(`INSERT INTO ${table}(${column},start,meal,recipe_id,created_at) VALUES(?,?,'dinner',?,?)`).bind(owner, to, dish, new Date().toISOString())] : [])
  ]);
  return { cookMoves };
}
