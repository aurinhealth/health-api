// The recipe library for the food version (src/recipes.js). The recipes live
// in the private repository aurin-prompts (recipes/recipes.json, checked out to
// src/private), so the public repository never carries their texts.
//
// node scripts/build-recipes.mjs [source] [outDir]
// writes outDir/<version>/index.json (what the list and filters need, with each
// recipe's place in details.txt), outDir/<version>/details.txt (one recipe per
// line, read with one ranged read) and outDir/current.json (written last by
// the upload). It prints how many recipes each meal x diet x region cell has:
// the planner ships when every cell has at least 30 (NAVRH.md, release
// conditions).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STAPLES } from '../src/staples-data.js';
import { PANTRY } from '../src/shopping.js';

export const RECIPES_FORMAT = 1;
export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
export const DIETS = ['everything', 'pescatarian', 'vegetarian', 'vegan'];
export const REGIONS = ['intl', 'cz'];
export const MIN_PER_CELL = 30;
export { ALLERGENS } from '../src/recipes.js';
import { ALLERGENS } from '../src/recipes.js';
// Foods people often just don't eat ("I don't eat", NAVRH.md): ticked as one
// row, they stand for every ingredient whose English name matches.
export const GROUPS = {
  pork: /\b(pork|bacon|ham|gammon|prosciutto|pancetta|guanciale|chorizo|salami|pepperoni|mortadella|lard|sausages?|frankfurters?|wieners?|hot dogs?)\b/i,
  beef: /\b(beef|steak|veal)\b/i,
  mushrooms: /\b(mushrooms?|champignons?|shiitake|porcini|chanterelles?)\b/i,
  offal: /\b(liver|kidneys?(?! beans?)|offal|tripe|giblets?)\b/i,
  coriander: /\b(coriander|cilantro)\b/i,
  olives: /\bolives?\b(?! oil)/i,
  spicy: /\b(chil(l)?i|chilies|jalape(n|ñ)o|cayenne|sriracha|harissa|gochujang|hot sauce|sambal|hot paprika|curry paste)\b/i
};

// What some brands of a shop-bought ingredient contain, by its English name.
// Kept here and not in each recipe, so every recipe with the ingredient gets it;
// a recipe's own check_label adds to it. Only what a maker puts in, not traces;
// the exception is gluten in maize, millet and buckwheat, for people with coeliac disease.
export const MAY_CONTAIN = [
  [/\b(ham|gammon|bacon|prosciutto|pancetta|chorizo|salami|pepperoni|mortadella|sausages?|frankfurters?|deli)\b/i, ['gluten', 'milk', 'soy', 'celery', 'mustard']],
  [/\b(sausages?|frankfurters?|salami|chorizo)\b/i, ['sulphites']],
  [/\b(bread|roll|pita|bagel|tortilla, wheat|breadcrumbs|crispbread|rusks|pretzels)\b/i, ['milk', 'soy', 'sesame', 'lupin']],
  [/\b(bread roll|bagel|breadcrumbs|rusks|waffle|biscuits)\b/i, ['eggs']],
  [/\b(waffle|biscuits|sponge fingers|granola)\b/i, ['milk', 'soy', 'tree_nuts', 'lupin']],
  [/\bgranola\b/i, ['peanuts', 'sesame', 'sulphites']],
  [/^pasta\b/i, ['eggs']],
  [/\b(curry powder|garam masala|five-spice|gingerbread spice|spice mix)\b/i, ['celery', 'mustard', 'gluten']],
  [/\bcurry paste\b/i, ['crustaceans', 'fish', 'soy']],
  [/\b(tamari|miso|gochujang|douchi|tempeh|tofu, smoked|corn flakes|cornflour|popcorn|cornmeal|polenta|corn tortillas|millet|buckwheat|soba|rice wine|garaetteok|baking powder|baked beans)\b/i, ['gluten']],
  [/\bmiso\b/i, ['fish']],
  [/\b(parmesan|edam|pesto)\b/i, ['eggs']],
  [/^mustard$/i, ['sulphites', 'gluten']],
  [/^pickles$/i, ['mustard', 'sulphites']],
  [/\bherring, pickled\b/i, ['sulphites', 'mustard', 'celery']],
  [/\bmayonnaise\b/i, ['mustard']],
  [/\b(ketchup|baked beans)\b/i, ['celery']],
  [/\bhorseradish\b/i, ['sulphites']],
  [/\b(jam|sauerkraut|raisins|prunes|cranberries, dried|dried apricots|coconut, desiccated|coconut milk|shrimp|prawns)\b/i, ['sulphites']],
  [/\bpotato flakes\b/i, ['milk', 'sulphites']],
  [/\b(whey protein|vital wheat gluten)\b/i, ['soy']],
  [/\bmargarine\b/i, ['milk', 'soy']],
  [/\bchocolate\b/i, ['milk', 'soy', 'tree_nuts']],
  [/\bpesto\b/i, ['peanuts', 'tree_nuts']]
];
export const mayContain = name => [...new Set(MAY_CONTAIN.flatMap(([re, list]) => (re.test(name) ? list : [])))];

const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
// An ingredient without a catalogue food (herbs, spices) gets a key from its English name.
export const untrackedKey = item => 'u:' + fold(item.untracked?.en).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const keyOf = item => item.k || untrackedKey(item);
const round = v => Math.round(Number(v) || 0);

export function build(recipes, { extra = [] } = {}) {
  const names = new Map([...STAPLES, ...extra].map(f => [f.k, { cs: f.cs, en: f.en }]));
  const ingredients = new Map(), problems = [], ids = new Set();
  const lines = [], index = [];
  let offset = 0;
  for (const r of [...recipes].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!r?.id || !r.diet || !r.title) { problems.push(`${r?.id || '(no id)'}: id, title or diet missing`); continue; }
    if (ids.has(r.id)) { problems.push(`${r.id}: twice`); continue; }
    ids.add(r.id);
    if (!SLOTS.includes(r.slot)) problems.push(`${r.id}: slot ${r.slot}`);
    if (!DIETS.includes(r.diet?.eating)) problems.push(`${r.id}: diet ${r.diet?.eating}`);
    if (!REGIONS.includes(r.region)) problems.push(`${r.id}: region ${r.region}`);
    for (const a of r.allergens || []) if (!ALLERGENS.includes(a)) problems.push(`${r.id}: allergen ${a}`);
    for (const a of r.check_label || []) if (!ALLERGENS.includes(a)) problems.push(`${r.id}: check_label ${a}`);
    const keys = new Set(), maybe = new Set(r.check_label || []), weights = new Map();
    for (const item of (r.components || []).flatMap(c => c.items || [])) {
      const k = keyOf(item);
      keys.add(k);
      const name = names.get(k) || (item.untracked ? { cs: item.untracked.cs, en: item.untracked.en } : null);
      if (!name) { problems.push(`${r.id}: no name for ${k}`); continue; }
      mayContain(name.en).forEach(a => maybe.add(a));
      const seen = ingredients.get(k) || { k, cs: name.cs, en: name.en, n: 0 };
      seen.n++;
      // A tin's size from the display's bracket ("(okapaná, z plechovky 400 g)", "(plechovka 400 ml)"): the shopping list counts tins.
      const tin = /plechovk\w*\s+(\d+)\s*(g|ml)\b/.exec((item.display?.cs || '').split('(').slice(1).join('('));
      if (tin) {
        const size = `${tin[1]} ${tin[2]}${/okapan/.test(item.display.cs) ? ' d' : ''}`;
        (seen.tins ??= {})[size] = (seen.tins[size] || 0) + 1;
      }
      ingredients.set(k, seen);
      // What lies on the plate: the heaviest foods, for the dish's picture.
      if (Number(item.grams) >= 10 && !PANTRY.test(name.en) && !/^(water\b|garlic\b|.*\b(stock|broth)\b)/i.test(name.en)) weights.set(k, (weights.get(k) || 0) + Number(item.grams));
    }
    const line = JSON.stringify(r), length = Buffer.byteLength(line) + 1;
    lines.push(line);
    const n = r.nutrition_per_serving || {};
    index.push({
      id: r.id, region: r.region, slot: r.slot, title: r.title, diet: r.diet.eating, keto: !!r.diet.keto, lowerCarb: !!r.diet.lower_carb,
      allergens: r.allergens || [],
      // Allergens some brands of a shop-bought ingredient contain (recipes.js: such a recipe is not offered to who avoids them).
      maybe: ALLERGENS.filter(a => maybe.has(a) && !(r.allergens || []).includes(a)),
      ingredients: [...keys].sort(), cuisine: r.cuisine || null, minutes: r.total_min ?? r.time_min ?? null,
      difficulty: r.difficulty ?? null, role: r.training_role || null,
      // Days it keeps in the fridge, and whether it can be frozen (batch cooking, meal-plan.js).
      fridgeDays: r.meal_prep?.fridge_days ?? 0, freezer: !!r.meal_prep?.freezer,
      // The carb side (portions by day, meal-plan.js portion) and whether it cooks in one pot with the rest.
      carbSide: carbSide(r), onePot: !!r.one_pot, giFriendly: !!r.gi_friendly,
      kcal: round(n.kcal), protein: round(n.protein), carbs: round(n.carbs), fat: round(n.fat),
      plate: [...weights].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([k]) => k),
      at: [offset, length]
    });
    offset += length;
  }
  const list = [...ingredients.values()].sort((a, b) => b.n - a.n || a.en.localeCompare(b.en));
  // The tin most recipes name: { size, unit, drained }.
  for (const i of list) {
    if (!i.tins) continue;
    const [size, unit, d] = Object.entries(i.tins).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0].split(' ');
    delete i.tins;
    i.tin = { size: Number(size), unit, ...(d ? { drained: true } : {}) };
  }
  const groups = Object.fromEntries(Object.entries(GROUPS).map(([g, re]) => [g, list.filter(i => re.test(i.en)).map(i => i.k)]));
  const details = lines.join('\n') + '\n';
  // The index's own fields count too: a new field is a new version.
  const version = 'r' + createHash('sha256').update(details).update(JSON.stringify(index)).digest('hex').slice(0, 12);
  return { version, index: { format: RECIPES_FORMAT, version, recipes: index, ingredients: list, groups }, details, problems, coverage: coverage(index) };
}

// Recipes a user of each diet can be offered: a vegan dish suits everyone.
const fits = (recipeDiet, userDiet) => DIETS.indexOf(recipeDiet) >= DIETS.indexOf(userDiet);
// The carb components' nutrition per serving, or null when the dish has none.
function carbSide(r) {
  const parts = (r.nutrition_per_component || []).filter(c => c.role === 'carb');
  if (!parts.length) return null;
  // The components are for the whole recipe (servings_base portions); the side is per portion like nutrition_per_serving.
  const base = Math.max(1, Number(r.servings_base) || 1);
  const sum = key => round(parts.reduce((total, c) => total + (Number(c[key]) || 0), 0) / base);
  return { kcal: sum('kcal'), carbs: sum('carbs'), protein: sum('protein'), fat: sum('fat') };
}

export function coverage(index) {
  const rows = [];
  for (const region of REGIONS) for (const slot of SLOTS) for (const diet of DIETS) {
    // The planner offers global recipes everywhere and regional ones in their region.
    const n = index.filter(r => r.slot === slot && fits(r.diet, diet) && (r.region === 'intl' || r.region === region)).length;
    rows.push({ region, slot, diet, n, ok: n >= MIN_PER_CELL });
  }
  return rows;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const source = process.argv[2] || 'src/private/recipes/recipes.json', out = process.argv[3] || 'out/recipes';
  const extraPath = join(source, '..', 'extra-ingredients.json');
  let extra = [];
  try { extra = JSON.parse(readFileSync(extraPath, 'utf8')); } catch { /* every name in the staples */ }
  const result = build(JSON.parse(readFileSync(source, 'utf8')), { extra });
  if (result.problems.length) { console.error(result.problems.join('\n')); process.exit(1); }
  mkdirSync(join(out, result.version), { recursive: true });
  writeFileSync(join(out, result.version, 'index.json'), JSON.stringify(result.index));
  writeFileSync(join(out, result.version, 'details.txt'), result.details);
  writeFileSync(join(out, 'current.json'), JSON.stringify({ format: RECIPES_FORMAT, version: result.version }));
  console.log(`version ${result.version}: ${result.index.recipes.length} recipes, ${result.index.ingredients.length} ingredients`);
  console.log(`index ${Buffer.byteLength(JSON.stringify(result.index))} bytes, details ${Buffer.byteLength(result.details)} bytes`);
  for (const [g, keys] of Object.entries(result.index.groups)) console.log(`group ${g}: ${keys.length} ingredients`);
  console.log('region slot diet: recipes (planner needs ' + MIN_PER_CELL + ')');
  for (const c of result.coverage) console.log(`${c.region} ${c.slot} ${c.diet}: ${c.n}${c.ok ? '' : '  < ' + MIN_PER_CELL}`);
  if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `version=${result.version}\n`, { flag: 'a' });
}
