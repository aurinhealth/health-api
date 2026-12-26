// The cook mode of a recipe (approved Household v11): its steps with what goes
// in, timers and the check that the meat is done, for the servings being
// cooked. Everything comes from the recipe's own text: the minutes and the
// temperature it names, never a number of ours. The English steps are read for
// both languages, a step has the same place in each.
import { L, lang } from './lang.js';
import { pieceInfo, PANTRY, roundGrams } from './shopping.js';
import { STAPLES } from './staples-data.js';

const round = v => Math.round(v * 10) / 10;
const strip = s => String(s || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/\d+(?:[.,]\d+)?\s?(?:g|ml|l|tbsp|tsp|cloves?|slices?)?\b/g, ' ').replace(/[^a-zà-ž ]+/g, ' ').replace(/\s+/g, ' ').trim();
// Words that say how a food is sold or cut, not what it is.
const PLAIN = new Set(('a an the of and or in with for to taste fresh dried dry raw ground plain low fat free reduced large small medium ripe canned tinned drained frozen cooked boiled roasted toasted smoked unsalted salted '
  + 'white red green yellow black brown sweet whole wholemeal wholewheat extra virgin firm soft store bought skinless boneless lean mince minced breast thigh thighs fillet fillets steak loin tenderloin leg shoulder leaves leaf stalks head tin piece pieces medium-size hard mature natural full semi skimmed instant baby spring cherry').split(' '));
const single = w => w.replace(/ies$/, 'y').replace(/(tomato|potato)es$/, '$1').replace(/(sh|ch|ss|x)es$/, '$1').replace(/([^s])s$/, '$1');
// Names the steps use for a food: "cod fillet" is "the fish", "spaghetti" is "the pasta".
const KINDS = [
  [/\b(salmon|cod|tuna|trout|mackerel|herring|sardine|pollock|haddock|carp|zander|hake|sea bass|sea bream)\b/, ['fish', 'fillet']],
  [/\b(pasta|spaghetti|penne|fusilli|tagliatelle|macaroni|orzo|linguine|farfalle)\b/, ['pasta', 'noodle']],
  [/\b(shrimp|prawn)s?\b/, ['prawn', 'shrimp']], [/\bnoodles?\b/, ['noodle']], [/\b(beef|pork|lamb|veal)\b/, ['meat', 'mince', 'steak', 'patty', 'cutlet']],
  [/\bchicken|turkey\b/, ['meat', 'mince', 'breast', 'thigh', 'cutlet']], [/\boil\b/, ['oil']], [/\bbutter\b/, ['butter', 'fat']], [/\blentil|bean|chickpea|pea\b/, ['pulse']],
  [/\b(parsley|dill|basil|coriander|mint|chive|thyme|rosemary|oregano)\b/, ['herb']], [/\bstock|broth|bouillon\b/, ['stock', 'broth']], [/\bbread|roll|bun|tortilla|pita\b/, ['bread', 'bun', 'roll', 'toast']]
];
function wordsOf(item, name) {
  const text = strip(item.display?.en || item.untracked?.en || name), all = text.split(' ').filter(Boolean).map(single);
  const own = all.filter(w => w.length > 2 && !PLAIN.has(w) && w !== 'oil');
  return new Set([...(own.length && !/\boil\b/.test(text) ? own : []), ...KINDS.filter(([re]) => re.test(text)).flatMap(([, words]) => words), ...(own.length || /\boil\b/.test(text) ? [] : all.slice(-1))]);
}
const mentions = (step, words) => { const have = new Set(strip(step).split(' ').map(single)); return [...words].some(w => have.has(w)); };

// "for 10–12 minutes" → 600 to 720 s. Not "within 2 hours" or "keeps 3 days",
// nor a time that is a part of another one ("for the last 2 minutes").
const TIME = /(\d+(?:[.,]\d+)?)(?:\s?[–-]\s?(\d+(?:[.,]\d+)?))?\s?(seconds?|minutes?|min|hours?)\b/g;
const NOT_A_TIMER = /(within|at least|up to|last|every|after|than|ahead|before)\s*(the|a|about)?\s*$/i;
const unit = u => /^sec/.test(u) ? 1 : /^h/.test(u) ? 3600 : 60;
export const MAX_TIMERS = 3, MIN_TIMER = 30, MAX_TIMER = 4 * 3600;
export function timersOf(step) {
  const out = [];
  for (const m of String(step).matchAll(TIME)) {
    if (NOT_A_TIMER.test(step.slice(0, m.index))) continue;
    const num = s => Number(String(s).replace(',', '.')), from = Math.round(num(m[1]) * unit(m[3])), to = m[2] ? Math.round(num(m[2]) * unit(m[3])) : from;
    if (from < MIN_TIMER || to > MAX_TIMER || to < from) continue;
    out.push({ at: m.index, seconds: from, ...(to > from ? { until: to } : {}), ...(/^[^.;]{0,12}(each|per|other) side/.test(step.slice(m.index + m[0].length)) ? { eachSide: true } : {}) });
    if (out.length === MAX_TIMERS) break;
  }
  return out;
}
// The temperature inside the food the step names, never the oven's.
export function heatOf(step) {
  const m = /(\d{2})\s?°C(?:\s+in the (thickest part|middle)|,? if you have a thermometer|\))/.exec(String(step));
  return m && Number(m[1]) >= 50 && Number(m[1]) <= 90 && !/oven[^.(]*$/i.test(step.slice(0, m.index)) ? { celsius: Number(m[1]), ...(m[2] ? { place: m[2] === 'middle' ? 'middle' : 'thickest' } : {}) } : null;
}

// The grams, millilitres and spoons in a sentence for more or fewer servings;
// a pot's or a tin's size stays. Spoons turn into millilitres.
export function scaleText(text, by) {
  if (Math.abs(by - 1) < 0.01) return text;
  // The recipe's pot is for its own servings: with twice as many its size would mislead (guide.bigger says so).
  if (by >= 2) text = String(text).replace(/\s*\(\s*\d+(?:[.,]\d+)?\s?l\s*\)/g, '');
  const show = n => String(n >= 100 ? Math.round(n / 10) * 10 : n >= 20 ? Math.round(n / 5) * 5 : round(n)).replace('.', lang() === 'en' ? '.' : ',');
  return String(text).replace(/(\(\s*)?(?<![\d.,–-])(\d+(?:[.,]\d+)?)(\s?)(g|ml|l|tbsp|tsp|lžíc[a-zá-ž]*|lžic[a-zá-ž]*|lžičk[a-zá-ž]*|lžiček)(?![a-zá-ž])(\s*\))?/gi, (all, open, n, gap, u, close, at, whole) => {
    const next = whole.slice(at + all.length);
    if (/^l$/i.test(u) && (open && close || /^\s*(small |deep |heavy |non-stick )?(pot|pan|saucepan|casserole|hrn|kastrol|pán)/i.test(next)) || /^\s*(tin|can|jar|packet|plechov|sklenic|balíč)/i.test(next)) return all;
    const spoon = /^(tbsp|lžíc|lžic)/i.test(u) ? 15 : /^(tsp|lžič)/i.test(u) ? 5 : 0;
    return `${open || ''}${show(Number(n.replace(',', '.')) * by * (spoon || 1))}${gap || ' '}${spoon ? 'ml' : u}${close || ''}`;
  });
}

// What can stand in for a food someone ran out of: the same role in the dish,
// foods of the catalogue, by the English name of the missing one.
const PROTEIN = ['usda_sr_legacy:171077', 'usda_sr_legacy:171098', 'extra:tofu_firm'];
const SWAPS = [
  [/chicken|turkey/i, PROTEIN], [/beef|pork|lamb|veal/i, ['usda_sr_legacy:171098', 'extra:tofu_firm']], [/tofu|tempeh/i, PROTEIN],
  [/salmon|cod|trout|mackerel|fish|prawn|shrimp/i, ['usda_sr_legacy:171077', 'extra:tofu_firm']],
  [/almond|walnut|hazelnut|cashew|peanut(?! butter)|pistachio/i, ['usda_sr_legacy:170556', 'usda_sr_legacy:170562']], [/pumpkin seeds|sunflower seeds/i, ['usda_sr_legacy:170556', 'usda_sr_legacy:170562']],
  [/olive oil/i, ['Rapeseed oil', 'Sunflower oil']], [/rapeseed oil|sunflower oil/i, ['Olive oil', 'Sunflower oil', 'Rapeseed oil']],
  [/green beans/i, ['Broccoli, raw', 'usda_sr_legacy:168462']], [/spinach/i, ['Kale', 'usda_sr_legacy:169141']], [/broccoli/i, ['Cauliflower', 'usda_sr_legacy:169141']],
  [/^rice/i, ['Couscous, dry', 'usda_sr_legacy:168874', 'usda_sr_legacy:168877']], [/pasta(?!.*cooked)|couscous|bulgur|quinoa|buckwheat/i, ['usda_sr_legacy:168877', 'usda_sr_legacy:168874', 'Couscous, dry']],
  [/yogh?urt|quark|sour cream/i, ['Yogurt, plain', 'Quark']], [/^milk/i, ['Soy milk', 'Almond milk']]
];
// Allergens and "I don't eat" groups of the foods offered above.
const HAS = { 'extra:tofu_firm': ['soy'], 'Couscous, dry': ['gluten'], 'Yogurt, plain': ['milk'], Quark: ['milk'], 'Soy milk': ['soy'], 'Almond milk': ['tree_nuts'] };
const EATS = { 'usda_sr_legacy:171077': 'everything', 'usda_sr_legacy:171098': 'everything', 'Yogurt, plain': 'vegetarian', Quark: 'vegetarian' };
const LEVEL = ['everything', 'pescatarian', 'vegetarian', 'vegan'];
const FOODS = new Map(STAPLES.flatMap(f => [[f.k, f], [f.en, f]]));
// Label values of the two foods the catalogue's own list lacks (the values of aurin-prompts recipes/extra-ingredients.json).
FOODS.set('extra:tofu_firm', { k: 'extra:tofu_firm', cs: 'Tofu, tuhé', en: 'Firm tofu', e: 138, p: 15, c: 1, f: 8 });
FOODS.set('usda_sr_legacy:171098', { k: 'usda_sr_legacy:171098', cs: 'Krůtí prsa, syrová', en: 'Turkey breast, raw', e: 114, p: 23.7, c: 0.1, f: 1.5 });
const per100 = f => ({ kcal: f.e, protein: f.p, carbs: f.c, fat: f.f });
export function insteadOf(en, k, { diet = null, exclude = '' } = {}) {
  const no = new Set(String(exclude || '').split(',').filter(Boolean)), level = Math.max(0, LEVEL.indexOf(diet || 'everything'));
  const found = SWAPS.find(([re]) => re.test(en));
  return (found?.[1] || []).filter(id => FOODS.has(id) && FOODS.get(id).k !== k && FOODS.get(id).en !== en && LEVEL.indexOf(EATS[id] || 'vegan') >= level
    && !no.has(FOODS.get(id).k) && !(HAS[id] || []).some(a => no.has(a))).slice(0, 2)
    .map(id => { const f = FOODS.get(id); return { k: f.k, name: L(f.cs, f.en), per100: per100(f), ...(HAS[id] ? { allergens: HAS[id] } : {}) }; });
}

// Main: the dish needs it, so having less of it means fewer servings. Extra: oil, nuts, spices.
const kindOf = (role, en, grams) => PANTRY.test(en) || role === 'fat' ? (/\boil\b|butter/i.test(en) ? 'fat' : 'extra') : role === 'protein' ? (/^milk|\bmilk\b|yogh?urt|cream\b/i.test(en) ? 'main' : 'protein') : role === 'other' && grams < 40 || /nuts?\b|seeds|almond|cashew/i.test(en) ? 'extra' : role === 'carb' ? 'carb' : 'main';

// recipe: the full text (recipes.js recipeDetail); servings of the dish and of
// its carb side, which a batch cooks fresh each day (carb = tonight's only).
export function cookGuide(recipe, index, { servings = 1, carb = servings, diet = null, exclude = '' } = {}) {
  index.names ??= new Map(index.ingredients.map(i => [i.k, i]));
  const base = Math.max(1, Number(recipe.servings_base) || 1), by = servings / base, text = o => (lang() === 'en' ? o?.en : o?.cs) ?? o?.en ?? '';
  const ingredients = [];
  for (const component of recipe.components || []) for (const item of component.items || []) {
    const known = index.names.get(item.k), en = known?.en || item.untracked?.en || item.display?.en || '';
    if (/^water\b/i.test(en)) continue;
    const grams = (Number(item.grams) || 0) * (component.role === 'carb' ? carb : servings) / base;
    const shown = grams > 0 ? roundGrams(grams) : 0, taste = /to taste|podle chuti/i.test(item.display?.en || '') || !shown, piece = pieceInfo(en, shown), food = FOODS.get(item.k);
    ingredients.push({ id: ingredients.length, k: item.k || null, name: known ? text(known) : text(item.untracked) || text(item.display), en, role: component.role, kind: kindOf(component.role, en, grams),
      grams: shown, exact: round(grams), ...(taste ? { toTaste: true } : {}), ...(item.state === 'dry' ? { dry: true } : {}), ...(item.cooked_yield ? { cookedYield: item.cooked_yield } : {}),
      ...(piece ? { count: piece.count, unitKey: piece.unitKey, gramPerUnit: piece.gramPerUnit } : {}), ...(food ? { per100: per100(food) } : {}), instead: insteadOf(en, item.k, { diet, exclude }), words: wordsOf(item, en) });
  }
  const steps = [];
  for (const phase of recipe.phases || []) (phase.steps?.en || []).forEach((en, i) => {
    const used = ingredients.filter(x => mentions(en, x.words));
    // Only the side in this pot: its water is for the portions cooked now.
    const side = used.some(x => x.role === 'carb') && !used.some(x => ['protein', 'main'].includes(x.kind));
    const line = scaleText(phase.steps[lang() === 'en' ? 'en' : 'cs']?.[i] ?? en, side ? carb / base : by);
    const timers = timersOf(en).map(t => {
      // The food named nearest before the time gives the timer its name ("Rice 8:40").
      const before = strip(en.slice(0, t.at)).split(' ').map(single);
      const near = used.map(x => [x, Math.max(...[...x.words].map(w => before.lastIndexOf(w)))]).filter(([x, at]) => at >= 0 && x.kind !== 'fat' && !(x.kind === 'extra' && used.some(u => u.kind !== 'extra' && u.kind !== 'fat')));
      const best = near.sort((a, b) => b[1] - a[1])[0]?.[0];
      return { seconds: t.seconds, ...(t.until ? { until: t.until } : {}), ...(t.eachSide ? { eachSide: true } : {}), label: best ? best.name.split(',')[0] : null, ...(best ? { ingredient: best.id } : {}) };
    });
    const heat = heatOf(en);
    // A cooking step is named by what is in the pan ("Onion and kohlrabi").
    const first = x => { const at = strip(en).split(' ').map(single).findIndex(w => x.words.has(w)); return at < 0 ? 999 : at; };
    const pan = ['cook', 'bake'].includes(phase.type) ? used.filter(x => !['fat', 'extra'].includes(x.kind)).sort((a, b) => first(a) - first(b)).slice(0, 2).map(x => x.name.split(/[,(]/)[0].trim()) : [];
    const named = pan.length ? pan.map((n, at) => at ? n[0].toLowerCase() + n.slice(1) : n).join(L(' a ', ' and ')) : text(phase.title);
    steps.push({ phase: phase.type, title: named, minutes: i === 0 ? phase.min ?? null : null,
      lines: line.split(/(?<=[.!?])\s+(?=[A-ZÁ-Ž0-9])/).map(s => s.trim()).filter(Boolean), ingredients: used.map(x => x.id), timers, ...(heat ? { heat } : {}) });
  });
  // mayContain: allergens some brands of its ingredients have (build-recipes.mjs).
  const allergens = recipe.allergens || [], mayContain = index.byId?.get(recipe.id)?.maybe || [];
  // About what one serving weighs on the plate, from the recipe's own cooking yields: the boxes and who gets what.
  const cooked = roles => Math.round((recipe.components || []).filter(c => (c.role === 'carb') === roles).flatMap(c => c.items || [])
    .reduce((sum, item) => sum + (/^water\b/i.test(index.names.get(item.k)?.en || '') ? 0 : (Number(item.grams) || 0) * (Number(item.cooked_yield) || 1)), 0) / base / 5) * 5;
  return {
    id: recipe.id, title: text(recipe.title), servings, carbServings: carb, minutes: recipe.total_min ?? recipe.time_min ?? null, allergens, mayContain,
    // The recipe's pans are for its own servings.
    ...(by >= 2 ? { bigger: true } : {}),
    cookedPerServing: { dish: cooked(false), carb: cooked(true) },
    ingredients: ingredients.map(({ words, ...x }) => x), steps,
    storage: text(recipe.storage_note) || null, fridgeDays: recipe.meal_prep?.fridge_days ?? null, freezer: Boolean(recipe.meal_prep?.freezer), reheat: Boolean(recipe.lunchbox?.reheat)
  };
}
