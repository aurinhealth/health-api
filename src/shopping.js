// The shopping list of the food version (zadani-receptu.md, Petr 2026-11-18):
// the raw grams of the chosen dishes summed per ingredient, by shop section,
// with the pantry staples (salt, oil, spices) apart and water left out.
// GET /app/api/recipes/shopping?items=<id>:<servings>[:<carb servings>],…
// The carb side has its own servings: a batch weighs it per day (NAVRH.md §2).
import { L, lang } from './lang.js';
import { recipeDetail } from './recipes.js';
import { STAPLES } from './staples-data.js';

export const MAX_ITEMS = 20, MAX_SERVINGS = 64;
// The week's list of the app: every batch and quick recipe, and the simple meals' foods.
export const MAX_DISHES = 60, MAX_FOODS = 400;
// A drained tin gives about 60 % of its weight (a 400 g tin of chickpeas, 240 g; recipe rules).
export const DRAINED = 0.6;
export const PANTRY = /\b(cloves?|allspice|bicarbonate of soda|saffron|ground coriander|star anise|chilli powder|ground caraway|cardamom|cayenne|salt|black pepper|pepper, ground|oil|vinegar|cumin|paprika|cinnamon|curry powder|oregano|thyme|bay lea(f|ves)|nutmeg|turmeric|chilli flakes|garam masala|spice|baking (powder|soda)|vanilla|stock cube|bouillon|sugar|cornflour|cornstarch)\b/i;
const WATER = /^water\b/i;
const STAPLE = new Map(STAPLES.map(f => [f.k, f]));

// The first section whose words match the English name.
export const SECTIONS = [
  ['produce', /(apple|banana|orange|mandarin|pear|grape|berr(y|ies)|cherr|plum|apricot|peach|nectarine|kiwi|pineapple|mango|melon|grapefruit|lemon|lime|avocado|pomegranate|tomato(?!.*(canned|paste|passata))|cucumber|pepper, (red|green)|carrot|onion|garlic|broccoli|cauliflower|spinach|lettuce|rocket|cabbage|beetroot|courgette|aubergine|mushroom|green beans|asparagus|celer|radish|pumpkin|kale|leek|sprouts|potato(?!.*(flakes|chips))|sweet potato|parsnip|kohlrabi|fennel|pak choi|ginger|parsley|dill|basil|mint|coriander leaves|spring onion|chilli pepper|chives|sage)/i],
  ['meat', /\b(chicken|turkey|beef|pork|lamb|bacon|ham|salami|sausage|frankfurter|liver|mince|salmon|tuna(?! in)|cod|trout|mackerel|herring|sardine|shrimp|prawn|pollock|fish(?! sauce))/i],
  ['dairy', /\b(milk(?! chocolate)|kefir|yogurt|yoghurt|cottage|quark|ricotta|mozzarella|cheddar|cheese|parmesan|feta|gouda|edam|camembert|butter(?!milk)|buttermilk|cream|egg|tofu|tempeh|margarine)/i],
  ['bakery', /\b(bread|roll|bagel|croissant|tortilla|pita|crispbread|rusk)/i],
  ['dry', /\b(oats|granola|flakes|rice|pasta|noodles|couscous|quinoa|bulgur|buckwheat|millet|barley|flour|semolina|polenta|cornmeal|lentil|chickpea|beans|peas|breadcrumbs|soy (chunks|protein))/i],
  ['jars', /\b(canned|passata|paste|ketchup|mustard|mayonnaise|sauce|pesto|olives|pickle|sauerkraut|coconut milk|honey|jam|syrup|tahini|miso|gochujang|hummus|tuna in|capers)/i],
  ['nuts', /\b(almond|walnut|hazelnut|cashew|peanut|pistachio|brazil|chia|flax|seeds|coconut, desiccated|raisin|prune|dates|dried)/i]
];
const TITLES = {
  produce: ['Ovoce a zelenina', 'Fruit and vegetables'], meat: ['Maso a ryby', 'Meat and fish'],
  dairy: ['Mléčné, vejce a tofu', 'Dairy, eggs and tofu'], bakery: ['Pečivo', 'Bread'],
  dry: ['Rýže, těstoviny a luštěniny', 'Rice, pasta and pulses'], jars: ['Konzervy a omáčky', 'Tins, jars and sauces'],
  nuts: ['Ořechy a sušené ovoce', 'Nuts and dried fruit'], other: ['Ostatní', 'Other']
};
export const sectionOf = en => (SECTIONS.find(([, re]) => re.test(en)) || ['other'])[0];
// Up to 100 g to 5 g, above to 10 g, never below 1 g.
export const roundGrams = g => Math.max(1, g < 20 ? Math.round(g) : g < 100 ? Math.ceil(g / 5) * 5 : Math.ceil(g / 10) * 10);
// "2 plechovky po 400 g" / "2 tins of 400 g": how many tins cover the grams.
export function tins(grams, tin) {
  if (!tin?.size || !(grams > 0)) return null;
  const n = Math.ceil(grams / (tin.size * (tin.drained ? DRAINED : 1)) - 1e-9), size = `${tin.size} ${tin.unit}`;
  return L(`${n} ${n === 1 ? 'plechovka' : n <= 4 ? 'plechovky' : 'plechovek'} po ${size}`, n === 1 ? `1 tin of ${size}` : `${n} tins of ${size}`);
}

// "a1:6,b2:6:7" → [{ id, servings, carb }]; null when it is not that.
export function parseItems(text) {
  const parts = String(text || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > MAX_ITEMS) return null;
  const items = [];
  for (const part of parts) {
    const [id, a, b] = part.split(':'), servings = Number(a), carb = b == null ? servings : Number(b);
    if (!id || !(servings > 0 && servings <= MAX_SERVINGS) || !(carb >= 0 && carb <= MAX_SERVINGS)) return null;
    items.push({ id, servings, carb });
  }
  return items;
}

// Whole eggs (~55 g each) and garlic cloves (~5 g each) show as piece counts in the UI.
export function pieceInfo(en, grams) {
  if (!(grams > 0)) return null;
  if (/\begg(s)?\b/i.test(en) && !/\b(eggplant|noodle|pasta|white|yolk|powder|dried)\b/i.test(en)) {
    const gramPerUnit = 55;
    return { count: Math.max(1, Math.round(grams / gramPerUnit)), unitKey: 'egg', gramPerUnit };
  }
  if (/\bgarlic\b/i.test(en) && !/\b(powder|granules|salt|paste|oil|sauce)\b/i.test(en)) {
    const gramPerUnit = 5;
    return { count: Math.max(1, Math.round(grams / gramPerUnit)), unitKey: 'clove', gramPerUnit };
  }
  return null;
}

// Fruit is bought by the piece: the edible grams of one medium piece.
const WHOLE = [[/^bananas?\b(?!.*(chips|dried))/i, 120], [/^apples?\b(?!.*(juice|sauce|dried|puree))/i, 160], [/^oranges?\b(?!.*juice)/i, 140], [/^pears?\b/i, 160], [/^avocados?\b/i, 140]];
export function wholePieces(en, grams) {
  const found = grams > 0 && WHOLE.find(([re]) => re.test(en));
  return found ? { count: Math.max(1, Math.ceil(grams / found[1])), unitKey: 'piece', gramPerUnit: found[1] } : null;
}

// The app's own request, { dishes: [{ id, servings, carb, todayServings, todayCarb }], foods: [{ k, grams, today }] }; null when it is not that.
export function shoppingBody(body) {
  if (!body || typeof body !== 'object') return null;
  const dishes = body.dishes ?? [], foods = body.foods ?? [];
  if (!Array.isArray(dishes) || !Array.isArray(foods) || dishes.length > MAX_DISHES || foods.length > MAX_FOODS) return null;
  const amount = (v, max) => typeof v === 'number' && v >= 0 && v <= max;
  if (!dishes.every(d => typeof d?.id === 'string' && amount(d.servings, MAX_SERVINGS) && amount(d.carb ?? 0, MAX_SERVINGS)
    && amount(d.todayServings ?? 0, MAX_SERVINGS) && amount(d.todayCarb ?? 0, MAX_SERVINGS))) return null;
  if (!foods.every(f => STAPLE.has(f?.k) && amount(f.grams, 50_000))) return null;
  return { dishes: dishes.map(d => ({ id: d.id, servings: d.servings, carb: d.carb ?? d.servings, todayServings: d.todayServings ?? 0, todayCarb: d.todayCarb ?? 0 })),
    foods: foods.map(f => ({ k: f.k, grams: f.grams, today: f.today === true })) };
}

// The list for parsed items: { sections: [{ key, title, items: [{ k, name, grams, today }] }], pantry: [{ k, name }] }.
// foods: the plain foods of the simple meals. today: how much of it is for today's cooking.
export async function shoppingList(bucket, index, items, foods = []) {
  index.names ??= new Map(index.ingredients.map(i => [i.k, i]));
  // An ingredient without a catalogue food ("u:" key) comes by its name in the app's language.
  const untracked = new Map(index.ingredients.filter(i => i.k.startsWith('u:')).map(i => [lang() === 'en' ? i.en : i.cs, i.k]));
  const sums = new Map();
  for (const { id, servings, carb, todayServings = 0, todayCarb = 0 } of items) {
    const recipe = await recipeDetail(bucket, index, id);
    if (!recipe) continue;
    const base = Math.max(1, Number(recipe.servings_base) || 1);
    for (const component of recipe.components || []) for (const item of component.items || []) {
      const key = item.k || untracked.get(item.untracked) || 'x:' + (item.untracked || item.display || '');
      const known = index.names.get(key), en = known?.en || '', name = known ? (lang() === 'en' ? known.en : known.cs) : item.untracked || item.display || '';
      if (key === 'x:' || WATER.test(en)) continue;
      const grams = (Number(item.grams) || 0) * (component.role === 'carb' ? carb : servings) / base;
      const row = sums.get(key) || { k: key, name, en, grams: 0, today: 0 };
      row.grams += grams;
      row.today += (Number(item.grams) || 0) * (component.role === 'carb' ? todayCarb : todayServings) / base;
      sums.set(key, row);
    }
  }
  for (const { k, grams, today } of foods) {
    const food = STAPLE.get(k), row = sums.get(k) || { k, name: lang() === 'en' ? food.en : food.cs, en: food.en, grams: 0, today: 0 };
    row.grams += grams;
    if (today) row.today += grams;
    sums.set(k, row);
  }
  const rows = [...sums.values()].sort((a, b) => a.name.localeCompare(b.name, lang() === 'en' ? 'en' : 'cs'));
  const staple = r => PANTRY.test(r.en) && !/\bin oil\b/i.test(r.en);
  const pantry = rows.filter(staple).map(({ k, name }) => ({ k, name }));
  const sections = Object.keys(TITLES).map(key => ({
    key, title: L(...TITLES[key]),
    items: rows.filter(r => !staple(r) && sectionOf(r.en) === key && r.grams > 0).map(r => {
      const tin = index.names.get(r.k)?.tin || null;
      const packs = tins(r.grams, tin);
      const rounded = roundGrams(r.grams);
      const piece = pieceInfo(r.en, rounded) || wholePieces(r.en, rounded);
      return {
        k: r.k,
        name: r.name,
        grams: rounded,
        ...(r.today > 0 ? { today: Math.min(rounded, roundGrams(r.today)) } : {}),
        ...(packs ? { packs } : {}),
        ...(tin ? { tin } : {}),
        ...(piece ? piece : {})
      };
    })
  })).filter(s => s.items.length);
  return { sections, pantry };
}
