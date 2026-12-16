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
import { foodHome, planStock } from './food-home.js';
import { L, lang } from './lang.js';
import { microsFor, cataloguePacks, PACK_MARKETS } from './world-foods.js';
import { localDate } from './user-time.js';
import { parseItems, shoppingList, PANTRY } from './shopping.js';

export const RECIPES_FORMAT = 1;
export const DIETS = ['everything', 'pescatarian', 'vegetarian', 'vegan'];
export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const REGIONS = ['intl', 'cz'];
// The 14 allergens of EU Regulation 1169/2011 Annex II, as the recipes name them.
export const ALLERGENS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'tree_nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'];
export const PAGE = 30;
export const MAX_PAGE = 50;
const TTL_MS = 10 * 60 * 1000;

export const foodTrack = value => /^\d+\.2$/.test(value || '');
export const recipesOn = env => {
  const value = String(env?.RECIPES_ENABLED || '').trim();
  if (value === 'true') return true;
  return value.split(/[,\s]+/).some(item => (item === 'owner' && env?.USER_IS_OWNER === true)
    || (/^\d+$/.test(item) && Number(item) === Number(env?.USER_ID)));
};
const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

// The index stays in the isolate's memory for 10 minutes (about 1.2 MB).
const memo = new WeakMap();
export async function recipeIndex(bucket) {
  const hit = memo.get(bucket);
  if (hit && hit.until > Date.now()) return hit.index;
  const current = await (await bucket.get('recipes/current.json'))?.json().catch(() => null);
  if (current?.format !== RECIPES_FORMAT || !current.version) return null;
  if (hit?.index?.version === current.version) { hit.until = Date.now() + TTL_MS; return hit.index; }
  const index = await (await bucket.get(`recipes/${current.version}/index.json`))?.json();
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

export function filterRecipes(index, { slot, diet, exclude, q, keto, lowerCarb, region } = {}) {
  diet = diet ? String(diet).trim().toLowerCase() : null;
  if (diet && !DIETS.includes(diet)) throw bad(L(`Neznámá dieta „${diet}“.`, `Unknown diet "${diet}".`));
  region = region ? String(region).trim().toLowerCase() : null;
  if (region && !REGIONS.includes(region)) throw bad(L(`Neznámý region „${region}“.`, `Unknown region "${region}".`));
  const ex = excluded(index, exclude), words = fold(q).match(/[a-z0-9]+/g) || [];
  return index.recipes.filter(r => (!slot || r.slot === slot) && fitsDiet(r.diet, diet)
    && (!region || !r.region || r.region === 'intl' || r.region === region)
    && (!keto || r.keto) && (!lowerCarb || r.lowerCarb || r.keto)
    && !r.allergens.some(a => ex.allergens.has(a)) && !r.ingredients.some(k => ex.keys.has(k))
    && words.every(w => index.searchText.get(r.id).includes(w)));
}

const pick = value => value && typeof value === 'object' && !Array.isArray(value) && 'cs' in value && 'en' in value
  ? value[lang() === 'en' ? 'en' : 'cs']
  : Array.isArray(value) ? value.map(pick)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pick(v)])) : value;
// What a row of the list shows.
const row = r => ({ id: r.id, title: pick(r.title), slot: r.slot, region: r.region, diet: r.diet, cuisine: r.cuisine, minutes: r.minutes,
  difficulty: r.difficulty, allergens: r.allergens, kcal: r.kcal, protein: r.protein, carbs: r.carbs, fat: r.fat });

// What of the user's "I don't eat" list (profile dietAvoid) a recipe has:
// allergen and group keys as they are (the app names them), an ingredient by its name.
export function avoidHits(index, r, avoid = []) {
  index.names ??= new Map(index.ingredients.map(i => [i.k, i]));
  const hits = [];
  for (const t of avoid) {
    if (ALLERGENS.includes(t)) { if (r.allergens.includes(t)) hits.push(t); }
    else if (Object.hasOwn(index.groups || {}, t)) { if (index.groups[t].some(k => r.ingredients.includes(k))) hits.push(t); }
    else if (r.ingredients.includes(t)) { const n = index.names.get(t); hits.push(n ? (lang() === 'en' ? n.en : n.cs) : t); }
  }
  return hits;
}
async function dietAvoid(db, userId) {
  if (!db) return [];
  const row = await Promise.resolve().then(() => db.prepare("SELECT json_extract(profile_json, '$.dietAvoid') AS avoid FROM dashboard_profile WHERE user_id = ? AND id = 1").bind(userId).first()).catch(() => null);
  try { const list = JSON.parse(row?.avoid || '[]'); return Array.isArray(list) ? list.map(String) : []; } catch { return []; }
}

export async function recipeDetail(bucket, index, id) {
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
  // The catalogue keys herbs by their English name. Resolve before localizing:
  // two Czech labels for the same ingredient must still share a shopping row.
  const detail=JSON.parse(text);
  index.names ??= new Map(index.ingredients.map(i=>[i.k,i]));
  for (const component of detail.components || []) for (const item of component.items || []) {
    if (item.k || !item.untracked?.en) continue;
    const key='u:'+fold(item.untracked.en).trim().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');
    if (index.names.has(key)) item.k=key;
  }
  return pick(detail);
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
  const marks = Object.fromEntries(MARKS.map(m => [m, rows.filter(r => r.mark === m).map(r => r.recipe_id)]));
  // Available to the planner, never serialized on the marks endpoint.
  Object.defineProperty(marks,'stock',{value:await planStock(db,userId)});
  return marks;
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
  const rows = await db.prepare('SELECT meal, recipe_id, created_at FROM meal_plans WHERE user_id=? AND start=?').bind(userId, start).all()
    .then(r => r.results || []).catch(error => { if (missingTable(error)) return []; throw error; });
  const selected = Object.fromEntries(rows.map(r => [r.meal, r.recipe_id]));
  // Only ids are part of the public persistence contract.
  Object.defineProperty(selected, 'pickedOn', {value: Object.fromEntries(rows.map(r => [r.meal, localDate(r.created_at)]))});
  return selected;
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

const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
export async function handleRecipesApi(request, env, url, session = {}) {
  const path = url.pathname;
  if (path !== '/app/api/recipes' && !path.startsWith('/app/api/recipes/')) return undefined;
  const marks = path === '/app/api/recipes/marks', plan = path === '/app/api/recipes/plan';
  const home = path === '/app/api/recipes/home';
  const shopping = path === '/app/api/recipes/shopping';
  if (!recipesOn(env) || !(request.method === 'GET' ? !plan : (marks || plan || home) && request.method === 'PUT')) return json({ message: L('Nenalezeno.', 'Not found.') }, 404);
  if (!session.signedIn) return json({ message: L('Přihlas se do aplikace.', 'Sign in to the app.') }, 401);
  if (marks && request.method === 'GET') return json({ status: 'ok', ...await recipeMarks(env.DB, env.USER_ID) });
  const bucket = env.FOOD_CATALOG_R2, index = bucket ? await recipeIndex(bucket).catch(() => null) : null;
  if (!index) return json({ message: L('Recepty teď nejdou načíst.', "Recipes can't be loaded right now.") }, 503);
  if (path === '/app/api/recipes/packs') {
    const market=url.searchParams.get('market');
    const ingredient=index.ingredients.find(i=>i.k===url.searchParams.get('key'));
    if (!ingredient || !PACK_MARKETS.includes(market)) return json({error:'invalid_pack'},400);
    return json({sizes:await cataloguePacks(bucket,ingredient,market).catch(()=>[])});
  }
  if (home) {
    const write = request.method === 'PUT';
    if (write && request.headers.get('Origin') !== url.origin) return json({error:'origin'},403);
    const input = write ? await request.json().catch(()=>null) : null;
    if (write && !input) return json({error:'invalid_home'},400);
    const result = await foodHome(env.DB,Number(env.USER_ID),index,input,localDate(new Date()),bucket);
    return json(result.body,result.status);
  }
  // Swap: { start, meal, id } puts that dish on the meal for the period (null
  // gives the period a new pick).
  if (plan) {
    if (request.headers.get('Origin') !== url.origin) return json({ message: L('Neplatný původ požadavku.', 'Invalid request origin.') }, 403);
    const body = await request.json().catch(() => ({}));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.start)) || !PLAN_MEALS.includes(body.meal) || (body.id != null && !index.byId.has(String(body.id))))
      return json({ message: L('Neplatný požadavek.', 'Invalid request.') }, 400);
    if (body.id != null) {
      const dish = index.byId.get(String(body.id));
      const slot = body.meal.startsWith('snack_') ? 'snack' : body.meal;
      const allowedSlot = dish.slot === slot || (slot === 'lunch' && dish.slot === 'dinner' && (dish.keto || dish.lowerCarb));
      const hits = avoidHits(index, dish, await dietAvoid(env.DB, env.USER_ID));
      const marks = await recipeMarks(env.DB, env.USER_ID);
      if (!allowedSlot || hits.length || marks.hidden.includes(dish.id)) return json({message:L('Vyber jiný recept.', 'Choose a different recipe.')},409);
    }
    await saveMealPlan(env.DB, env.USER_ID, body.start, { [body.meal]: body.id ?? null });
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
    const page = found.slice(from, from + limit), avoid = await dietAvoid(env.DB, env.USER_ID);
    // A recipe with something from "I don't eat" says so (it is never suggested, but the library shows it).
    const shown = r => { const hits = avoidHits(index, r, avoid); return { ...row(r), ...(hits.length ? { avoid: hits } : {}) }; };
    return json({ status: 'ok', version: index.version, total: found.length, recipes: page.map(shown), next: from + limit < found.length ? String(from + limit) : null });
  }
  let id;
  try { id = decodeURIComponent(path.slice('/app/api/recipes/'.length)); } catch { id = null; }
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
  const side = Number(url.searchParams.get('side') ?? 1);
  const protein = Number(url.searchParams.get('protein') ?? 1);
  if (!(side >= 0.6 && side <= 2 && protein >= 1 && protein <= 1.5)) return json({error:'invalid_portion'},400);
  if (side !== 1 || protein !== 1) {
    const changed = changedItems(recipe, side, protein);
    const table = await microsFor(env, changed.map(x => x.k)).catch(() => new Map());
    recipe.adjustedMicros = adjustedMicros(recipe, changed, table);
  }
  const hits = avoidHits(index, index.byId.get(String(id)), await dietAvoid(env.DB, env.USER_ID));
  return json({ status: 'ok', version: index.version, recipe: { ...recipe, waterBindings: waterBindings(recipe), ingredientBindings: ingredientBindings(recipe), ...(hits.length ? { avoid: hits } : {}) } });
}

// Bind only explicit water amounts that reconcile to the ingredient list.
// Other numbers (times, pan sizes, temperatures, pack sizes) stay literal.
export function waterBindings(recipe) {
  const water = (recipe.components || []).flatMap(c => c.items || []).filter(i => i.k === 'usda_sr_legacy:173647');
  if (water.length !== 1 || !water[0].grams) return [];
  const parts = [];
  for (const step of (recipe.phases || []).flatMap(p => p.steps || [])) {
    const matches = [...step.matchAll(/(?<![\d.,–-])(\d+)\s*ml\s+(?:of\s+)?(?:water\b|vod[ayou]\b)/gi)];
    for (const match of matches) {
      const prefix = step.slice(0, match.index);
      const side = !recipe.one_pot && /(?:rýž|rice\b|kuskus|couscous|quino|bulgur)/i.test(prefix)
        && !/(?:omáčk|sauce|maso|chicken|meat)/i.test(prefix);
      parts.push({ step, token: match[0], ml: Number(match[1]), side });
    }
  }
  if (parts.reduce((sum, p) => sum + p.ml, 0) !== water[0].grams) return [];
  if (new Set(parts.map(p => p.step + '\u0000' + p.token)).size !== parts.length) return [];
  return parts;
}

// Read only explicit library logs. No extra profile, no cross-account history,
// and corrections or deletions in the diary are reflected on the next read.
export async function recipeHistory(db, userId, today) {
  const from = new Date(Date.parse(today + 'T12:00:00Z') - 27 * 86400000).toISOString().slice(0,10);
  const rows = await db.prepare(`SELECT json_extract(CASE WHEN json_valid(note) THEN note ELSE '{}' END, '$.product.catalog_key') AS k
    FROM food_logs WHERE user_id=? AND consumed_date BETWEEN ? AND ? AND (status IS NULL OR status='eaten')
    AND note LIKE '%aurin-recipe:%' ORDER BY consumed_date DESC, id DESC LIMIT 60`)
    .bind(userId, from, today).all().catch(() => null);
  return (rows?.results || []).filter(r => typeof r.k === 'string' && r.k.startsWith('aurin-recipe:')).map(r => r.k.slice(13));
}

// A serving's original values already include all unchanged ingredients. Only
// apply the difference, using the eaten mass and the same catalogue key.
export function changedItems(recipe, side, protein) {
  const base = Math.max(1, recipe.servings_base || 1);
  return (recipe.components || []).flatMap(component => {
    const factor = component.role === 'carb' ? side : component.role === 'protein' ? protein : 1;
    if (factor === 1) return [];
    return component.items.filter(i => i.k && i.grams > 0).map(i => ({
      k: i.k, delta: (factor - 1) * i.grams * (i.retained ?? 1) / base / 100
    }));
  });
}
export function adjustedMicros(recipe, changed, table) {
  const output = {};
  if (!changed.length) return output;
  for (const [key, amount] of Object.entries(recipe.nutrition_per_serving?.micros || {})) {
    if (!Number.isFinite(amount) || !changed.every(i => Number.isFinite(table.get(i.k)?.[key]))) continue;
    const value = changed.reduce((v,i) => v + table.get(i.k)[key] * i.delta, amount);
    if (value >= 0) output[key] = Math.round(value * 1000) / 1000;
  }
  return output;
}

// Bind an amount only when the name, unit and total match one ingredient.
// Never multiply times, temperatures, pack sizes, vessel volumes or ranges.
const namedAmounts = [
  [/^(?:salt|sůl)$/i, 'salt|soli'],
  [/^(?:milk,|mléko)/i, 'milk|mléka'],
  [/^(?:sugar|cukr)$/i, 'sugar|cukru'],
  [/^(?:butter|máslo)$/i, 'butter|másla'],
  [/^(?:flour, plain|mouka hladká|hladká mouka)/i, 'flour|mouky'],
  [/^(?:olive oil|rapeseed oil|řepkový olej|olivový olej)/i, 'oil|oleje'],
  [/^(?:rice, white|rýže bílá|bílá rýže)/i, 'rice|rýže'],
  [/^(?:lemon juice|citronová šťáva)/i, 'lemon juice|citronové šťávy']
];
export function ingredientBindings(recipe) {
  const items = (recipe.components || []).flatMap(c => c.items.map(item => ({...item, role:c.role})));
  const steps = (recipe.phases || []).flatMap(p=>p.steps || []);
  const out = [];
  for (const [pattern, names] of namedAmounts) {
    const candidates = items.filter(i => pattern.test(i.name || ''));
    if (candidates.length !== 1) continue;
    const item = candidates[0], found = [];
    const re = new RegExp('(?<![0-9.,–-])([0-9]+(?:[.,][0-9]+)?)\\s*(g|ml)\\s+(?:of\\s+)?(?:' + names + ')(?![a-zá-ž])','gi');
    for (const step of steps) for (const match of step.matchAll(re)) {
      if (/\d\s*[-–]\s*$/.test(step.slice(0,match.index))) continue;
      found.push({step, token:match[0], prefix:match[1], amount:Number(match[1].replace(',','.')), role:item.role, pantry:!!item.pantry});
    }
    if (found.length === 1 && found[0].amount === item.grams) out.push(found[0]);
  }
  return out;
}
