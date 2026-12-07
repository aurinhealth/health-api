// The shopping list of the food version (zadani-receptu.md, Petr 2026-11-18):
// the raw grams of the chosen dishes summed per ingredient, by shop section,
// with the pantry staples (salt, oil, spices) apart and water left out.
// GET /app/api/recipes/shopping?items=<id>:<servings>[:<carb servings>],…
// The carb side has its own servings: a batch weighs it per day (NAVRH.md §2).
import { lang } from './lang.js';
import { recipeDetail } from './recipes.js';

export const MAX_ITEMS = 20, MAX_SERVINGS = 64;
// A drained tin gives about 60 % of its weight (a 400 g tin of chickpeas, 240 g; recipe rules).
export const DRAINED = 0.6;
export const PANTRY = /\b(cloves?|allspice|bicarbonate of soda|saffron|ground coriander|star anise|chilli powder|ground caraway|cardamom|cayenne|salt|black pepper|pepper, ground|oil|vinegar|cumin|paprika|cinnamon|curry powder|oregano|thyme|bay lea(f|ves)|nutmeg|turmeric|chilli flakes|garam masala|spice|baking (powder|soda)|vanilla|stock cube|bouillon|sugar|cornflour|cornstarch)\b/i;
const WATER = /^water\b/i;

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
  if (lang() === 'en') return `${n} ${n === 1 ? 'tin' : 'tins'} of ${size}`;
  return `${n} ${n === 1 ? 'plechovka' : n <= 4 ? 'plechovky' : 'plechovek'} po ${size}`;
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

// The list for parsed items: { sections: [{ key, title, items: [{ k, name, grams }] }], pantry: [{ k, name }] }.
export async function shoppingList(bucket, index, items) {
  index.names ??= new Map(index.ingredients.map(i => [i.k, i]));
  // An ingredient without a catalogue food ("u:" key) comes by its name in the app's language.
  const untracked = new Map(index.ingredients.filter(i => i.k.startsWith('u:')).map(i => [lang() === 'en' ? i.en : i.cs, i.k]));
  const sums = new Map();
  for (const { id, servings, carb } of items) {
    const recipe = await recipeDetail(bucket, index, id);
    if (!recipe) continue;
    const base = Math.max(1, Number(recipe.servings_base) || 1);
    for (const component of recipe.components || []) for (const item of component.items || []) {
      const key = item.k || untracked.get(item.untracked) || 'x:' + (item.untracked || item.display || '');
      const known = index.names.get(key), en = known?.en || '', name = known ? (lang() === 'en' ? known.en : known.cs) : item.untracked || item.display || '';
      if (key === 'x:' || WATER.test(en)) continue;
      const grams = (Number(item.grams) || 0) * (component.role === 'carb' ? carb : servings) / base;
      const row = sums.get(key) || { k: key, name, en, grams: 0 };
      row.grams += grams;
      sums.set(key, row);
    }
  }
  const rows = [...sums.values()].sort((a, b) => a.name.localeCompare(b.name, lang() === 'en' ? 'en' : 'cs'));
  const staple = r => PANTRY.test(r.en) && !/\bin oil\b/i.test(r.en);
  const pantry = rows.filter(staple).map(({ k, name }) => ({ k, name }));
  const sections = Object.keys(TITLES).map(key => ({
    key, title: TITLES[key][lang() === 'en' ? 1 : 0],
    items: rows.filter(r => !staple(r) && sectionOf(r.en) === key && r.grams > 0).map(r => {
      const tin = index.names.get(r.k)?.tin || null;
      const packs = tins(r.grams, tin);
      const rounded = roundGrams(r.grams);
      const piece = pieceInfo(r.en, rounded);
      return {
        k: r.k,
        name: r.name,
        grams: rounded,
        ...(packs ? { packs } : {}),
        ...(tin ? { tin } : {}),
        ...(piece ? piece : {})
      };
    })
  })).filter(s => s.items.length);
  return { sections, pantry };
}
