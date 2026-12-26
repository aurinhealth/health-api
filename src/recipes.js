// The recipe library of the food version (scripts/build-recipes.mjs), read
// from R2 like the world food catalogue: recipes/current.json names the
// version, recipes/<version>/index.json carries what the list and its filters
// need, and one ranged read of recipes/<version>/details.txt gives a recipe.
// Off until RECIPES_ENABLED is "true" (staging only until the food version
// ships): every route answers 404 then. A list of "owner" and account ids
// ("owner,6") turns it on for those accounts only, the Close testers of the
// TestFlight build N.2 (Petr 2026-11-27).
//
// GET /app/api/recipes?slot=&diet=&exclude=&q=&limit=&cursor=  the list
// GET /app/api/recipes/index    the whole index for the app to keep (ETag = version)
// GET /app/api/recipes/<id>     one recipe in the app's language
// GET /app/api/recipes/marks   the user's saved and hidden recipes
// PUT /app/api/recipes/marks   {id, mark: "saved" | "hidden" | null}
// "exclude" takes EU allergens, ingredient keys and the groups of foods people
// often don't eat ("I don't eat": pork, mushrooms, ...), comma separated.
import { L, lang } from './lang.js';
import { cleanAvoid } from './diet.js';
import { MAX_SERVINGS, parseItems, shoppingList, shoppingBody, PANTRY } from './shopping.js';
import { dashboardProfile, shiftDate } from './dashboard-shared.js';
import { localToday } from './user-time.js';
import { cleanCookDays, cleanCookMoves, knownDish, moveCookDay, unfitDish } from './cook-plan.js';
import { cookGuide } from './cook-guide.js';
import { recipesOn, avoidOf, checkAvoidFirst, isDate, combinedHouseholdDiet, getUserHouseholdContext, saveHouseholdMealPlan } from './household.js';
import { waited } from './request-timing.js';

export const RECIPES_FORMAT = 1;
export const DIETS = ['everything', 'pescatarian', 'vegetarian', 'vegan'];
export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const REGIONS = ['intl', 'cz'];
// The 14 allergens of EU Regulation 1169/2011 Annex II, as the recipes name them.
export const ALLERGENS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'tree_nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'];
export const PAGE = 30;
export const MAX_PAGE = 50;
const TTL_MS = 10 * 60 * 1000;

export { recipesOn };
const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

// The index stays in the isolate's memory for 10 minutes (about 1.2 MB).
const memo = new WeakMap();
export async function recipeIndex(bucket) {
  const hit = memo.get(bucket);
  if (hit && hit.until > Date.now()) return hit.index;
  const current = await waited('storage', async () => (await bucket.get('recipes/current.json'))?.json().catch(() => null));
  if (current?.format !== RECIPES_FORMAT || !current.version) return null;
  if (hit?.index?.version === current.version) { hit.until = Date.now() + TTL_MS; return hit.index; }
  const index = await waited('storage', async () => (await bucket.get(`recipes/${current.version}/index.json`))?.json());
  if (!index) return null;
  index.byId = new Map(index.recipes.map(r => [r.id, r]));
  index.searchText = new Map(index.recipes.map(r => [r.id, fold(`${r.title.cs} ${r.title.en}`)]));
  memo.set(bucket, { index, until: Date.now() + TTL_MS });
  return index;
}

// A recipe the user can be offered: a vegan dish suits every diet, a fish dish a pescatarian and everyone.
export const fitsDiet = (recipeDiet, userDiet) => !userDiet || DIETS.indexOf(recipeDiet) >= DIETS.indexOf(userDiet);
const bad = message => Object.assign(new Error(message), { status: 400 });

// Allergens, ingredient keys and groups to one set of what the recipe must not
// have. Something it doesn't know is refused, never ignored: a filter that
// silently lets an allergen through is worse than an error.
export function excluded(index, value) {
  const allergens = new Set(), keys = new Set();
  for (const raw of String(value || '').split(',').map(s => s.trim()).filter(Boolean)) {
    const token = raw.includes(':') ? raw : raw.toLowerCase();
    if (Object.hasOwn(index.groups || {}, token)) index.groups[token].forEach(k => keys.add(k));
    else if (token.includes(':')) keys.add(token);
    else if (ALLERGENS.includes(token)) allergens.add(token);
    else throw bad(L(`Neznámá položka „${raw}“.`, `Unknown item "${raw}".`));
  }
  return { allergens, keys };
}

// An allergen the recipe has or may have (the brand decides, check_label in the
// recipe). An index built before "maybe" doesn't know, so it counts as may have.
const mayHave = (r, allergen) => r.allergens.includes(allergen) || !r.maybe || r.maybe.includes(allergen);

export function filterRecipes(index, { slot, diet, exclude, q, keto, lowerCarb, region } = {}) {
  diet = diet ? String(diet).trim().toLowerCase() : null;
  if (diet && !DIETS.includes(diet)) throw bad(L(`Neznámá dieta „${diet}“.`, `Unknown diet "${diet}".`));
  region = region ? String(region).trim().toLowerCase() : null;
  if (region && !REGIONS.includes(region)) throw bad(L(`Neznámý region „${region}“.`, `Unknown region "${region}".`));
  const ex = excluded(index, exclude), words = fold(q).match(/[a-z0-9]+/g) || [];
  return index.recipes.filter(r => (!slot || r.slot === slot) && fitsDiet(r.diet, diet)
    && (!region || !r.region || r.region === 'intl' || r.region === region)
    && (!keto || r.keto) && (!lowerCarb || r.lowerCarb || r.keto)
    && ![...ex.allergens].some(a => mayHave(r, a)) && !r.ingredients.some(k => ex.keys.has(k))
    && words.every(w => index.searchText.get(r.id).includes(w)));
}

const pick = value => value && typeof value === 'object' && !Array.isArray(value) && 'cs' in value && 'en' in value
  ? value[lang() === 'en' ? 'en' : 'cs']
  : Array.isArray(value) ? value.map(pick)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pick(v)])) : value;
// What a row of the list shows.
// The names of the foods on the plate: the app composes the dish's picture from them.
export function plateOf(index, id) {
  const plate = index.byId.get(id)?.plate;
  if (!plate?.length) return {};
  index.names ??= new Map(index.ingredients.map(i => [i.k, i]));
  const names = plate.map(k => index.names.get(k)).filter(Boolean).map(i => lang() === 'en' ? i.en : i.cs);
  return names.length ? { plate: names } : {};
}
const row = r => ({ id: r.id, title: pick(r.title), slot: r.slot, region: r.region, diet: r.diet, cuisine: r.cuisine, minutes: r.minutes,
  difficulty: r.difficulty, allergens: r.allergens, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat });

// What of the user's "I don't eat" list (profile dietAvoid) a recipe has:
// allergen and group keys as they are (the app names them), an ingredient by its
// name. An allergen it only may have counts too, when the index knows it.
export function avoidHits(index, r, avoid = []) {
  index.names ??= new Map(index.ingredients.map(i => [i.k, i]));
  const hits = [];
  for (const t of avoid) {
    if (ALLERGENS.includes(t)) { if (r.allergens.includes(t) || r.maybe?.includes(t)) hits.push(t); }
    else if (Object.hasOwn(index.groups || {}, t)) { if (index.groups[t].some(k => r.ingredients.includes(k))) hits.push(t); }
    else if (r.ingredients.includes(t)) { const n = index.names.get(t); hits.push(n ? (lang() === 'en' ? n.en : n.cs) : t); }
  }
  return hits;
}
// The user's saved profile, null for a new user. It throws when it can't be
// read: without the "I don't eat" list no recipe may look safe.
async function savedProfile(db, userId) {
  const row = await db.prepare('SELECT profile_json FROM dashboard_profile WHERE user_id = ? AND id = 1').bind(userId).first();
  return row ? JSON.parse(row.profile_json || 'null') : null;
}
// The list, and whether it still waits for a check after paused health data.
async function dietAvoid(db, userId) {
  const saved = db ? await savedProfile(db, userId) : null, list = saved?.dietAvoid;
  return { avoid: Array.isArray(list) ? list.map(String) : [], notice: saved?.avoidAsk ? { avoidCheck: true } : {} };
}
// The "I don't eat" list in a profile being saved. The app sends its whole
// copy of the profile with every setting, and the copy can be old. So only a
// save from the list's own screen (avoidChecked) takes foods off it or ends the
// check after paused health data. Any other save can only add foods, and while
// the check waits it adds nothing: an old copy would bring the deleted list back.
export function keepAvoid(profile, sent, before) {
  delete profile.avoidAsk;
  if (sent?.avoidChecked === true && Array.isArray(sent.dietAvoid)) return profile;
  if (before?.avoidAsk) return Object.assign(profile, { avoidAsk: true, dietAvoid: [] });
  const list = value => Array.isArray(value) ? value : [];
  profile.dietAvoid = cleanAvoid([...list(before?.dietAvoid), ...list(sent?.dietAvoid)]);
  return profile;
}
// The profile for planning recipes, with the diet and "I don't eat" read for
// sure. The day's own profile read turns a failure into "no profile", which
// would plan meals without the filter; here it throws and nothing is planned.
export async function planningProfile(db, userId, profile) {
  const saved = await savedProfile(db, userId);
  if (!saved) return profile;
  if (!profile) throw new Error('Profile unavailable');
  // The list was deleted with paused health data: no recipes until it is checked again (POST /app/api/profile avoidChecked).
  if (saved.avoidAsk) throw Object.assign(new Error('The "I don\'t eat" list needs a check'), { code: 'check_avoid' });
  return { ...profile, dietEating: saved.dietEating, dietAvoid: saved.dietAvoid };
}

export async function recipeDetail(bucket, index, id) {
  const recipe = await recipeText(bucket, index, id);
  return recipe && pick(recipe);
}
// The recipe as it is stored, in both languages.
async function recipeText(bucket, index, id) {
  const r = index.byId.get(String(id));
  if (!r) return null;
  const [offset, length] = r.at, key = `recipes/${index.version}/details.txt`;
  const url = `https://recipes.internal/${index.version}/${encodeURIComponent(r.id)}`, store = globalThis.caches?.default;
  let text = await store?.match(url).then(x => x?.text()).catch(() => null);
  if (text == null) {
    const o = await bucket.get(key, { range: { offset, length } });
    if (!o) return null;
    text = await o.text();
    await store?.put(url, new Response(text, { headers: { 'Cache-Control': 'max-age=86400' } })).catch(() => {});
  }
  return JSON.parse(text);
}

// Saved ("Save recipe") and hidden ("Don't suggest again") recipes, one row
// per recipe; hiding a saved recipe replaces the mark. Kept while health data
// is paused (they say nothing about the body), deleted with the account.
export const MARKS = ['saved', 'hidden'];
export const MAX_MARKS = 2000;
const marksReady = new WeakSet();
async function ensureMarks(db) {
  if (marksReady.has(db)) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS recipe_marks (
    user_id INTEGER NOT NULL, recipe_id TEXT NOT NULL, mark TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, recipe_id))`).run();
  marksReady.add(db);
}
const missingTable = error => /no such table/i.test(String(error?.message || error));
export async function recipeMarks(db, userId) {
  const rows = await db.prepare('SELECT recipe_id, mark FROM recipe_marks WHERE user_id=? ORDER BY created_at DESC').bind(userId).all()
    .then(r => r.results || []).catch(error => { if (missingTable(error)) return []; throw error; });
  return Object.fromEntries(MARKS.map(m => [m, rows.filter(r => r.mark === m).map(r => r.recipe_id)]));
}
export async function setRecipeMark(db, userId, index, { id, mark } = {}) {
  if (!index.byId.has(String(id))) throw Object.assign(new Error(L('Recept nebyl nalezen.', "The recipe wasn't found.")), { status: 404 });
  if (mark != null && !MARKS.includes(mark)) throw Object.assign(new Error(L('Neznámé označení.', 'Unknown mark.')), { status: 400 });
  await ensureMarks(db);
  if (mark == null) { await db.prepare('DELETE FROM recipe_marks WHERE user_id=? AND recipe_id=?').bind(userId, String(id)).run(); return recipeMarks(db, userId); }
  // A recipe already marked may always change its mark, even at the cap.
  const count = (await db.prepare('SELECT COUNT(*) AS n, SUM(recipe_id=?) AS here FROM recipe_marks WHERE user_id=?').bind(String(id), userId).first()) || {};
  if (!count.here && (count.n || 0) >= MAX_MARKS) throw Object.assign(new Error(L('Označených receptů je moc, nějaké nejdřív odeber.', 'Too many marked recipes; remove some first.')), { status: 400 });
  await db.prepare('INSERT INTO recipe_marks(user_id,recipe_id,mark,created_at) VALUES(?,?,?,?) ON CONFLICT(user_id,recipe_id) DO UPDATE SET mark=excluded.mark,created_at=excluded.created_at')
    .bind(userId, String(id), mark, new Date().toISOString()).run();
  return recipeMarks(db, userId);
}

// The dish of each meal for one cooking period (meal-plan.js cookPeriod): the
// first pick, or the user's Swap. start = the period's first day. Kept while
// health data is paused (a choice of dishes, like the marks); rows older than
// four weeks go on the next write.
const PLAN_MEALS = ['breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm', 'snack_late'];
const plansReady = new WeakSet();
async function ensurePlans(db) {
  if (plansReady.has(db)) return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS meal_plans (
    user_id INTEGER NOT NULL, start TEXT NOT NULL, meal TEXT NOT NULL, recipe_id TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, start, meal))`).run();
  plansReady.add(db);
}
export async function mealPlan(db, userId, start) {
  const rows = await db.prepare('SELECT meal, recipe_id FROM meal_plans WHERE user_id=? AND start=?').bind(userId, start).all()
    .then(r => r.results || []).catch(error => { if (missingTable(error)) return []; throw error; });
  return Object.fromEntries(rows.map(r => [r.meal, r.recipe_id]));
}
export async function saveMealPlan(db, userId, start, picks) {
  const entries = Object.entries(picks || {}).filter(([meal]) => PLAN_MEALS.includes(meal));
  if (!entries.length) return;
  await ensurePlans(db);
  const now = new Date().toISOString(), old = new Date(Date.parse(start + 'T12:00:00Z') - 28 * 864e5).toISOString().slice(0, 10);
  await db.batch([
    db.prepare('DELETE FROM meal_plans WHERE user_id=? AND start<?').bind(userId, old),
    ...entries.map(([meal, id]) => id == null
      ? db.prepare('DELETE FROM meal_plans WHERE user_id=? AND start=? AND meal=?').bind(userId, start, meal)
      : db.prepare('INSERT INTO meal_plans(user_id,start,meal,recipe_id,created_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,start,meal) DO UPDATE SET recipe_id=excluded.recipe_id,created_at=excluded.created_at WHERE meal_plans.recipe_id IS NOT excluded.recipe_id')
        .bind(userId, start, meal, String(id), now))
  ]);
}

const decodeId = text => { try { return decodeURIComponent(text); } catch { return null; } };
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
export async function handleRecipesApi(request, env, url, session = {}) {
  const path = url.pathname;
  if (path !== '/app/api/recipes' && !path.startsWith('/app/api/recipes/')) return undefined;
  const marks = path === '/app/api/recipes/marks', plan = path === '/app/api/recipes/plan', cookDay = path === '/app/api/recipes/cook-day';
  const shopping = path === '/app/api/recipes/shopping';
  if (!recipesOn(env) || !(request.method === 'GET' ? !plan && !cookDay : request.method === 'PUT' ? marks || plan || cookDay : shopping && request.method === 'POST')) return json({ message: L('Nenalezeno.', 'Not found.') }, 404);
  if (!session.signedIn) return json({ message: L('Přihlas se do aplikace.', 'Sign in to the app.') }, 401);
  if (marks && request.method === 'GET') return json({ status: 'ok', ...await recipeMarks(env.DB, env.USER_ID) });
  const bucket = env.FOOD_CATALOG_R2, index = bucket ? await recipeIndex(bucket).catch(() => null) : null;
  const unavailable = () => json({ message: L('Recepty teď nejdou načíst.', "Recipes can't be loaded right now.") }, 503);
  if (!index) return unavailable();
  // The list was deleted with paused health data: the app asks about it before anything is picked or swapped.
  const noEater = error => error?.code === 'check_avoid' ? checkAvoidFirst() : unavailable();
  // This week only: { from, to } cooks that batch on another day.
  if (cookDay) {
    if (request.headers.get('Origin') !== url.origin) return json({ message: L('Neplatný původ požadavku.', 'Invalid request origin.') }, 403);
    const moved = await moveCookDay(env, await request.json().catch(() => ({})));
    return moved ? json({ status: 'ok', ...moved }) : json({ message: L('Na ten den vaření přesunout nejde.', "The cooking can't move to that day.") }, 400);
  }
  // Swap: { start, meal, id } puts that dish on the meal for the period (null
  // gives the period a new pick).
  if (plan) {
    if (request.headers.get('Origin') !== url.origin) return json({ message: L('Neplatný původ požadavku.', 'Invalid request origin.') }, 403);
    const body = await request.json().catch(() => ({}));
    // Older saved dishes go as new ones come, so a day far ahead would delete the plan.
    if (!isDate(body.start) || body.start < shiftDate(localToday(), -7) || body.start > shiftDate(localToday(), 21) || !PLAN_MEALS.includes(body.meal) || (body.id != null && !knownDish(index, String(body.id))))
      return json({ message: L('Neplatný požadavek.', 'Invalid request.') }, 400);
    const hh = await getUserHouseholdContext(env.RAW_DB || env.DB, env.USER_ID).catch(() => undefined);
    if (hh === undefined) return json({ message: L('Domácnost teď nejde načíst. Zkus to za chvíli.', "Your household can't be loaded right now. Try again in a moment.") }, 503);
    const mine = await dashboardProfile(env).catch(() => null), days = hh?.cookDays || cleanCookDays(mine?.cookDays);
    if (days && body.id != null) {
      let eater;
      try { eater = await planningProfile(env.DB, env.USER_ID, mine); } catch (error) { return noEater(error); }
      const { hidden } = await recipeMarks(env.DB, env.USER_ID);
      const why = unfitDish(index, String(body.id), { date: body.start, meal: body.meal, days, moves: cleanCookMoves(hh ? hh.cookMoves : mine?.cookMoves), meals: mine?.recipeMeals ?? null,
        lunch: !mine?.meals?.length || mine.meals.includes('lunch'), hidden, ...combinedHouseholdDiet(hh, eater, avoidOf(request)), keto: eater?.dietStyle === 'keto', lowerCarb: eater?.dietStyle === 'lower_carb' });
      if (why) return json({ message: why }, 400);
    }
    if (hh) {
      await saveHouseholdMealPlan(env.RAW_DB || env.DB, hh.id, body.start, { [body.meal]: body.id ?? null }, { overwrite: true });
    } else {
      await saveMealPlan(env.DB, env.USER_ID, body.start, { [body.meal]: body.id ?? null });
    }
    return json({ status: 'ok' });
  }
  if (marks) {
    if (request.headers.get('Origin') !== url.origin) return json({ message: L('Neplatný původ požadavku.', 'Invalid request origin.') }, 403);
    try {
      const body = await request.json().catch(() => ({}));
      return json({ status: 'ok', ...await setRecipeMark(env.DB, env.USER_ID, index, body) });
    } catch (error) { if (error.status) return json({ message: error.message }, error.status); throw error; }
  }
  // The shopping list of the chosen dishes (shopping.js).
  if (shopping && request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return json({ message: L('Neplatný původ požadavku.', 'Invalid request origin.') }, 403);
    const wanted = shoppingBody(await request.json().catch(() => null));
    if (!wanted) return json({ message: L('Neplatný požadavek.', 'Invalid request.') }, 400);
    return json({ status: 'ok', ...await shoppingList(bucket, index, wanted.dishes, wanted.foods) });
  }
  if (shopping) {
    const items = parseItems(url.searchParams.get('items'));
    if (!items) return json({ message: L('Neplatný požadavek.', 'Invalid request.') }, 400);
    return json({ status: 'ok', ...await shoppingList(bucket, index, items) });
  }
  if (path === '/app/api/recipes/index') {
    // Compression on the way out may turn the tag weak (W/"..."); the app may send several.
    const etag = `"${index.version}-${lang()}"`, sent = String(request.headers.get('If-None-Match') || '').split(',').map(t => t.trim().replace(/^W\//, ''));
    if (sent.includes(etag)) return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'private, max-age=86400' } });
    return json({ status: 'ok', version: index.version, recipes: index.recipes.map(r => ({ ...row(r), ingredients: r.ingredients, keto: r.keto, lowerCarb: r.lowerCarb })),
      ingredients: index.ingredients.map(i => ({ k: i.k, name: lang() === 'en' ? i.en : i.cs, recipes: i.n })), groups: index.groups },
    200, { ETag: etag, 'Cache-Control': 'private, max-age=86400' });
  }
  if (path === '/app/api/recipes') {
    const p = url.searchParams, slot = SLOTS.includes(p.get('slot')) ? p.get('slot') : null;
    const limit = Math.min(MAX_PAGE, Math.max(1, Number(p.get('limit')) || PAGE)), from = Math.max(0, Number(p.get('cursor')) || 0);
    let found;
    try {
      found = filterRecipes(index, { slot, diet: p.get('diet'), exclude: p.get('exclude'), q: p.get('q'), keto: p.get('keto') === 'true', lowerCarb: p.get('lowerCarb') === 'true', region: p.get('region') });
    } catch (error) { if (error.status === 400) return json({ message: error.message }, 400); throw error; }
    // My recipes: these ones only, in the order asked.
    const ids = p.get('ids') == null ? null : p.get('ids').split(',').slice(0, MAX_PAGE);
    if (ids) found = ids.map(id => index.byId.get(id)).filter(Boolean);
    const page = found.slice(from, from + limit), eater = await dietAvoid(env.DB, env.USER_ID).catch(() => null);
    if (!eater) return unavailable();
    // A recipe with something from "I don't eat" says so (it is never suggested, but the library shows it).
    const shown = r => { const hits = avoidHits(index, r, eater.avoid); return { ...row(r), ...plateOf(index, r.id), ...(r.carbSide && !r.onePot ? { freshSide: true } : {}), ...(hits.length ? { avoid: hits } : {}) }; };
    return json({ status: 'ok', version: index.version, total: found.length, ...eater.notice, recipes: page.map(shown), next: from + limit < found.length ? String(from + limit) : null });
  }
  // The steps for cooking this many servings (cook-guide.js).
  if (path.endsWith('/cook')) {
    const guided = await recipeText(bucket, index, decodeId(path.slice('/app/api/recipes/'.length, -'/cook'.length)));
    if (!guided) return json({ message: L('Recept nebyl nalezen.', "The recipe wasn't found.") }, 404);
    const number = key => { const n = Number(url.searchParams.get(key)); return n > 0 && n <= MAX_SERVINGS ? n : null; };
    const servings = number('servings') || 1;
    const [profile, household] = await Promise.all([dashboardProfile(env).then(p => planningProfile(env.DB, env.USER_ID, p)).catch(error => ({ error })), getUserHouseholdContext(env.RAW_DB || env.DB, env.USER_ID).catch(() => undefined)]);
    // Without everyone's lists the swaps could offer what someone at the table can't eat.
    if (profile?.error) return noEater(profile.error);
    if (household === undefined) return json({ message: L('Domácnost teď nejde načíst. Zkus to za chvíli.', "Your household can't be loaded right now. Try again in a moment.") }, 503);
    const { diet, exclude } = combinedHouseholdDiet(household, profile, avoidOf(request));
    // Groups ("pork") as the ingredient keys they stand for.
    const all = excluded(index, exclude), no = [...all.allergens, ...all.keys].join(',');
    return json({ status: 'ok', version: index.version, guide: cookGuide(guided, index, { servings, carb: number('carb') ?? servings, diet, exclude: no }) });
  }
  const id = decodeId(path.slice('/app/api/recipes/'.length));
  const recipe = id ? await recipeDetail(bucket, index, id) : null;
  if (!recipe) return json({ message: L('Recept nebyl nalezen.', "The recipe wasn't found.") }, 404);
  // Each item's plain name (the app writes "rýže 120 g" for today's portion).
  index.names ??= new Map(index.ingredients.map(i => [i.k, i]));
  for (const item of (recipe.components || []).flatMap(c => c.items || [])) {
    const known = index.names.get(item.k);
    if (known) item.name = lang() === 'en' ? known.en : known.cs;
    // Oil, salt and spices grow slower than the rest when cooking for more (recipe rules: 0.7 above 4 servings).
    const en = known?.en || index.ingredients.find(i => i.k.startsWith('u:') && (lang() === 'en' ? i.en : i.cs) === item.untracked)?.en || '';
    if (PANTRY.test(en) && !/\bin oil\b/i.test(en)) item.pantry = true;
  }
  const eater = await dietAvoid(env.DB, env.USER_ID).catch(() => null);
  if (!eater) return unavailable();
  const listed = index.byId.get(String(id)), hits = avoidHits(index, listed, eater.avoid);
  // mayContain: allergens some brands of its ingredients have ("may contain" in the app).
  return json({ status: 'ok', version: index.version, ...eater.notice, recipe: { ...recipe, mayContain: listed.maybe || [], ...(hits.length ? { avoid: hits } : {}) } });
}
