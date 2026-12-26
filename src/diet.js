// Settings → Nutrition → Diet: what the athlete eats and how the day's
// calories are shared out among protein, carbohydrate and fat. The calories
// themselves come from the goal and the training (index.js, energy-budget.js);
// the diet never changes them, it only splits them. Research and the numbers
// behind each style: audit/typ-stravy-a-vlastni-cile-2026-10-30.md (ISSN 2017
// protein position stand, Morton 2018, AND/DC/ACSM 2016, IOM iron and zinc).
//
// All of it lives in the profile row every target already reads, so a diet
// adds no query and no row.

export const EATING = ["everything", "pescatarian", "vegetarian", "vegan"];
export const STYLES = ["balanced", "high_protein", "lower_carb", "keto", "custom"];

const num = v => (v === null || v === undefined || v === "" ? NaN : Number(v));
const inRange = (v, lo, hi, step) => { const x = num(v); return Number.isFinite(x) && x >= lo && x <= hi ? Number((Math.round(x / step) * step).toFixed(2)) : null; };

// Protein of one's own, g per kg of the reference weight.
export const PROTEIN_RANGE = [1.2, 3.0];
// Keto: the day's net carbs, default 30 g.
export const KETO_CARBS = { min: 20, max: 50, default: 30 };
// Lower carb: a cap on ordinary days, raised on a big training day.
const LOWER_CARB_CAP = 100, LOWER_CARB_TRAINING_PER_KG = 2.0;
// Fat never below this (essential fatty acids, vitamins A, D, E, K).
export const FAT_FLOOR_PER_KG = 0.5;
// Balanced and high protein: fat at least 20 % of the energy (AND/DC/ACSM
// 2016: 20–35 %) and carbs at most 12 g/kg, the top of the range for extreme
// loads, so a 4 h ride day stays eatable; on a training day carbs at least
// 3 g/kg (IOC REDs 2023: less adds to low energy availability), fat then
// down to its floor if needed.
export const FAT_ENERGY_SHARE = 0.2, CARBS_PER_KG = { min: 3, max: 12 };

// The diet fields of the profile, cleaned (normalizeProfile spreads them in).
export function normalizeDiet(p = {}) {
  const style = STYLES.includes(p.dietStyle) ? p.dietStyle : "balanced";
  return {
    dietEating: EATING.includes(p.dietEating) ? p.dietEating : "everything",
    dietStyle: style,
    // null = Auto (by goal and sport).
    proteinPerKg: inRange(p.proteinPerKg, ...PROTEIN_RANGE, 0.1),
    netCarbLimit: inRange(p.netCarbLimit, KETO_CARBS.min, KETO_CARBS.max, 5),
    // Custom: protein, then either carbs (g) or fat (g/kg); the other fills the calories.
    customSet: p.customSet === "carbs" ? "carbs" : "fat",
    customCarbs: inRange(p.customCarbs, 0, 800, 5),
    customFatPerKg: inRange(p.customFatPerKg, FAT_FLOOR_PER_KG, 2.5, 0.1),
    nutrientTargets: cleanTargets(p.nutrientTargets),
    // "I don't eat" (recipes.js): EU allergens, groups such as pork or
    // mushrooms and single ingredients; recipes with any of them are not offered.
    dietAvoid: cleanAvoid(p.dietAvoid),
    // The list went with paused health data and waits for a check (recipes.js keepAvoid).
    ...(p.avoidAsk === true ? { avoidAsk: true } : {})
  };
}

// At most 40 items: a lower-case word (an allergen or a group) or an
// ingredient key of the recipe library ("usda_sr_legacy:169251", "u:coriander").
export const AVOID_MAX = 40;
// A word is one of the recipe library's: an EU allergen (recipes.js
// ALLERGENS) or a group (scripts/build-recipes.mjs GROUPS). An unknown word
// would turn every recipe off (recipes.js excluded refuses it), so it is not kept.
export const AVOID_WORDS = ['gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk', 'tree_nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs',
  'pork', 'beef', 'mushrooms', 'offal', 'coriander', 'olives', 'spicy'];
const AVOID_KEY = /^(?:usda_sr_legacy|extra|u):[a-z0-9_]{1,60}$/;
export function cleanAvoid(v) {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map(x => String(x || '').trim()).map(x => x.includes(':') ? x : x.toLowerCase()).filter(x => AVOID_KEY.test(x) || AVOID_WORDS.includes(x)))].slice(0, AVOID_MAX);
}

// Own vitamin and mineral targets, {key: amount}; the keys are checked by
// micronutrients.js, which knows them (this module must not import it).
function cleanTargets(v) {
  const out = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [key, value] of Object.entries(v)) {
    const x = num(value);
    if (/^[a-z0-9]{1,8}$/.test(key) && Number.isFinite(x) && x > 0 && x < 100000) out[key] = Math.round(x * 100) / 100;
  }
  return out;
}

// What only Aurin Pro may keep (checked once when the profile is saved).
export function withoutProDiet(profile) {
  return { ...profile, dietStyle: profile.dietStyle === "custom" ? "balanced" : profile.dietStyle, proteinPerKg: null, nutrientTargets: {} };
}

// Auto protein, g/kg: by the goal (ISSN 1.4–2.0; more in a deficit to keep
// muscle, 2.0 for Strength and muscle: Morton 2018 found the gain levels off
// at 1.6 with a top of 2.2), +0.2 when the main sport is the gym, +0.2 on a
// vegan diet (less leucine, lower digestibility of plant protein).
export function autoProteinPerKg(profile = {}) {
  // No goal yet: the calories default to maintaining (energy-profile.js), so does the protein.
  const goal = String(profile.goal || "maintain");
  let perKg = goal.startsWith("lose") || profile.goalType === "muscle" ? 2.0 : goal.startsWith("gain") ? 1.8 : 1.6;
  if (profile.mainSport === "strength") perKg += 0.2;
  if (profile.dietEating === "vegan") perKg += 0.2;
  return Math.round(perKg * 10) / 10;
}

// Fat on a balanced day, g/kg: less before and on endurance days to leave
// room for glycogen, more on an ordinary rest day (more satiating).
function balancedFatPerKg(context = {}) {
  if (context.endurance || context.preRide) return 0.70;
  if (context.recoveryRide) return 0.75;
  if (context.strength) return 0.85;
  return 0.90;
}

// A day with a lot of training: an hour and a half of endurance, or
// endurance with the gym.
const bigDay = context => Number(context.totalEnduranceHours || 0) >= 1.5 || (context.endurance && context.strength);

// The day's macros for the reference weight (proteinReferenceKg) and the
// calorie target. fill says which macro takes what the calories leave, so a
// later change of the target (energy-budget.js) moves the same one; carbsMax
// marks carbohydrate as a limit (lower carb, keto), net that it is net carbs.
export function dayMacros(kg, kcal, context = {}, profile = {}) {
  kg = Number(kg); kcal = Number(kcal);
  if (!(kg > 0) || !(kcal > 0)) return null;
  const d = normalizeDiet(profile || {});
  const auto = autoProteinPerKg({ ...profile, dietEating: d.dietEating });
  let perKg = d.proteinPerKg ?? auto;
  if (d.proteinPerKg == null && d.dietStyle === "high_protein") perKg = Math.max(auto, String(profile?.goal || "").startsWith("lose") ? 2.4 : 2.2);
  if (d.proteinPerKg == null && d.dietStyle === "keto") perKg = Math.max(auto, 1.6);
  const protein = Math.round(kg * perKg), floor = Math.round(kg * FAT_FLOOR_PER_KG);
  const rest = kcal - protein * 4;
  let carbs, fat, fill = "carbs", carbsMax = false, net = false, limits = {};
  if (d.dietStyle === "keto" || d.dietStyle === "lower_carb" || (d.dietStyle === "custom" && d.customSet === "carbs")) {
    const wanted = d.dietStyle === "keto" ? d.netCarbLimit ?? KETO_CARBS.default
      : d.dietStyle === "lower_carb" ? (bigDay(context) ? Math.max(LOWER_CARB_CAP, Math.round(kg * LOWER_CARB_TRAINING_PER_KG)) : LOWER_CARB_CAP)
        : d.customCarbs ?? 200;
    carbs = Math.max(0, Math.min(wanted, Math.floor((rest - floor * 9) / 4)));
    fat = Math.max(floor, Math.round((rest - carbs * 4) / 9));
    // Logged carbs are counted as they come (EU labels leave fibre out, the
    // USDA catalogue counts it in), so keto is not shown as net carbs.
    fill = "fat"; carbsMax = d.dietStyle !== "custom";
  } else {
    const fatPerKg = d.dietStyle === "custom" ? d.customFatPerKg ?? 0.9 : d.dietStyle === "high_protein" ? 0.7 : balancedFatPerKg(context);
    fat = Math.max(floor, Math.round(kg * fatPerKg));
    // An own fat (Custom) stays as chosen.
    if (d.dietStyle !== "custom") {
      // The food version's day sets its own carbohydrate (fuel-day.js).
      const minPerKg = context.carbsPerKg ?? (context.training ? CARBS_PER_KG.min : 0);
      limits = { fat_base_g: fat, carbs_min_g: Math.round(kg * minPerKg), carbs_cap_g: Math.round(kg * CARBS_PER_KG.max) };
      fat = splitFat({ protein_g: protein, fat_floor_g: floor, ...limits }, kcal);
    }
    carbs = Math.max(0, Math.round((rest - fat * 9) / 4));
  }
  return {
    protein_g: protein, carbs_g: carbs, fat_g: fat,
    fill, carbs_max: carbsMax, net_carbs: net, fat_floor_g: floor, ...limits,
    protein_per_kg: Math.round(perKg * 10) / 10, protein_auto: d.proteinPerKg == null,
    // About 0.25 g/kg at a meal (ISSN), 20–40 g: what the next meal should bring.
    protein_per_meal_g: Math.max(20, Math.min(40, Math.round(kg * 0.25 / 5) * 5))
  };
}

// Fat for a target by the limits above (fat_base_g is the g/kg amount). The
// carbohydrate minimum may take fat down to 20 % of the energy, never below
// (AMDR 20–35 %); under that the carbs give way (build 636: 44 g, 15 %).
function splitFat(m, kcal) {
  const rest = kcal - Number(m.protein_g) * 4, share = kcal * FAT_ENERGY_SHARE / 9;
  const fat = Math.max(m.fat_base_g, share, (rest - m.carbs_cap_g * 4) / 9);
  return Math.max(m.fat_floor_g, Math.round(Math.max(share, Math.min(fat, (rest - m.carbs_min_g * 4) / 9))));
}

// A new calorie target for macros already worked out: protein stays, the
// macro that fills (carbs, or fat on keto and lower carb) takes the change.
export function refillMacros(macros, kcal) {
  const m = macros || {}, target = Number(kcal);
  if (!(target > 0)) return m;
  const protein = Number(m.protein_g ?? m.proteinGrams ?? 0), carbs = Number(m.carbs_g ?? 0), fat = Number(m.fat_g ?? m.fatGrams ?? 0);
  if (m.fill === "fat") {
    const floor = Number(m.fat_floor_g) || 0;
    const left = target - protein * 4 - carbs * 4;
    m.fat_g = Math.max(floor, Math.round(left / 9));
    // Too few calories for the carbs and the fat floor: the carbs give way.
    if (left < m.fat_g * 9) m.carbs_g = Math.max(0, Math.round((target - protein * 4 - m.fat_g * 9) / 4));
  } else {
    if (m.fat_base_g != null) m.fat_g = splitFat({ ...m, protein_g: protein }, target);
    m.carbs_g = Math.max(0, Math.round((target - protein * 4 - Number(m.fat_g ?? fat) * 9) / 4));
  }
  return m;
}

// The diet in a few fields, for the Food screen, the coach and the prompts.
export function dietSummary(profile = {}, macros = null) {
  const d = normalizeDiet(profile || {});
  return {
    eating: d.dietEating, style: d.dietStyle,
    proteinPerKg: macros?.protein_per_kg ?? null, proteinAuto: macros?.protein_auto ?? d.proteinPerKg == null,
    proteinPerMealG: macros?.protein_per_meal_g ?? null,
    carbsLimitG: macros?.carbs_max ? macros.carbs_g : null, netCarbs: Boolean(macros?.net_carbs),
    // "I don't eat" in words for the coach and the screen texts: allergens and
    // groups by their key, a library ingredient by its key's name ("u:coriander").
    // A numbered USDA key has no name here and is left out.
    avoid: avoidWords(d.dietAvoid),
    // The list was deleted with paused health data and not checked since (recipes.js keepAvoid).
    ...(d.avoidAsk ? { avoidUnknown: true } : {})
  };
}
export const avoidWords = (list = []) => [...new Set((list || []).map(String)
  .map(x => /^(?:u|extra):/.test(x) ? x.slice(x.indexOf(':') + 1) : x.includes(':') ? '' : x)
  .map(x => x.replace(/_/g, ' ').trim()).filter(Boolean))];

// Whether a meal (its name and ingredients, Czech or English) suits what
// the athlete eats. Plant versions ("sójový jogurt", "oat milk", "peanut
// butter") are taken out first, so they never count as dairy.
const PLANT = /(sójov|rostlinn|ovesn|mandlov|kokosov|rýžov|arašídov|kešu|\bsoya?\b|\boat\b|\balmond\b|\bcoconut\b|\brice\b|\bplant\b|\bvegan\b|\bpeanut\b|\bnut\b|\bcashew\b)\p{L}*\s+(mlék|mléč|jogurt|sýr|smetan|másl|tvaroh|milk|yogh?urt|cheese|cream|butter)\p{L}*/giu;
const MEAT = /maso|masem|kuř|krůt|hověz|vepř|šunk|slanin|klobás|párk|salám|kachn|jehně|telecí|zvěřin|játr|hamburg|\b(chicken|turkey|beef|pork|ham|bacon|sausages?|salami|duck|lamb|veal|steak|liver|prosciutto|chorizo|pepperoni|meat)\b/iu;
const FISH = /\bryb(?!íz)|tuňák|losos|tresk|sardin|makrel|krevet|pstruh|ančovič|\b(fish|tuna|salmon|cod|sardines?|mackerel|shrimps?|prawns?|trout|anchov\w*|seafood)\b/iu;
const ANIMAL = /mlék|mléč|sýr|jogurt|skyr|tvaroh|cottage|smetan|másl|vejc|vajíč|vaječ|\bmed(em|u)?\b|medov|mozzarell|parmaz|ricott|mascarpon|\b(milk|cheese|yogh?urt|quark|cream|butter|eggs?|honey|whey|feta|kefir)\b/iu;
export function fitsEating(text, eating) {
  if (!eating || eating === "everything") return true;
  const t = String(text || "").replace(PLANT, " ");
  if (MEAT.test(t)) return false;
  if (eating === "pescatarian") return true;
  if (FISH.test(t)) return false;
  return eating === "vegetarian" || !ANIMAL.test(t);
}

// "I don't eat" checked in the AI's own words (food audit J1): the prompt alone
// is not enough, so a coach text that names an avoided food, or a common hidden
// source of it (pesto has nuts, tahini sesame), is caught here. Czech and English
// stems; an own ingredient ("u:chickpeas") by its own word. Returns the avoided
// word found, or null.
const AVOID_TEXT = {
  // A stem that also sits inside common words (rozložit, báječný, akcelerace, deliver) starts a word here.
  gluten: /(?<!\p{L})(?:lepek|lepk|(?:celo)?žit(?:o|a|u|ě|em|n\p{L}*|ň\p{L}*|ovk\p{L}*)(?!\p{L})|ječm|ječn)|pšeni|špald|kuskus|bulgur|těstovin|chléb|chleb|pečiv|rohlík|bageta|pizz|knedl|strouhank|wheat|barley|\brye\b|spelt|couscous|bulgur|pasta|bread|bagel|toast|pizza|noodle|seitan|gluten/iu,
  crustaceans: /krevet|kreveť|(?<!\p{L})krab(?!i[cč])|humr|langust|\bshrimps?\b|prawns?|crabs?|lobster|crayfish/iu,
  eggs: /vejc|vajíč|vaječ|majonéz|omelet|\beggs?\b|mayo|omelette|frittata|meringue/iu,
  fish: FISH,
  peanuts: /arašíd|burák|peanut/iu,
  soy: /\bsój|\bsoj|tofu|tempeh|edamame|(?<!\p{L})miso|\bsoy|\bsoya/iu,
  milk: /mlék|mléč|sýr|jogurt|skyr|tvaroh|cottage|smetan|másl|mozzarell|parmaz|ricott|mascarpon|syrovátk|kefír|\b(milk|cheese|yogh?urt|quark|cream|butter|whey|feta|kefir|parmesan|ricotta)\b/iu,
  tree_nuts: /ořech|ořísk|mandl|kešu|pistáci|pekan|makadam|marcipán|nutell|pest[oaeu]|\bnuts?\b|almond|cashew|walnut|hazelnut|pistachio|pecan|macadamia|marzipan|praline/iu,
  celery: /(?<!\p{L})celer/iu,
  mustard: /hořčic|mustard/iu,
  sesame: /sezam|tahin|hummus|chummus|sesame|tahini/iu,
  sulphites: /siřičit|sulphite|sulfite|\bvín[oa]?\b|\bwine\b|sušen(é|ého|ými) ovoc|dried fruit/iu,
  lupin: /lupin|vlčí bob/iu,
  molluscs: /slávk|mušl|chobotnic|kalamár|olihn|hřebenatk|ústřic|mussels?|squid|octopus|clams?|scallops?|oysters?|calamari/iu,
  pork: /vepř|šunk|slanin|klobás|párek|párk(?!rát)|špekáč|buřt|vuřt|jitrnic|tlačenk|sádl|salám|uzenin|prosciutt|chorizo|\b(pork|ham|gammon|bacon|prosciutto|chorizo|pancetta|guanciale|salami|pepperoni|mortadella|lard|sausages?|bratwursts?|frankfurters?|wieners?(?! schnitzel)|hot dogs?)\b/iu,
  beef: /hověz|telec(?!ast)|steak|\b(beef|steaks?|veal|wiener schnitzel)\b/iu,
  mushrooms: /houb|žampion|hřib|hlív|shiitake|mushroom|champignon/iu,
  offal: /vnitřnost|játr|ledvin|dršť|offal|\b(?:livers?|liverwurst|kidneys?|tripes?)\b/iu,
  coriander: /koriandr|cilantro|coriander/iu,
  olives: /oliv(?!ov[ýéá] olej)|olive(?!\s+oil)/iu,
  spicy: /pálivé|chilli|chili|jalapeñ|jalapen|sriracha|harissa|spicy|\bhot sauce/iu
};
const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function avoidedIn(text, words = []) {
  const t = String(text || '');
  if (!t) return null;
  for (const word of words || []) {
    const key = String(word).replace(/ /g, '_');
    const re = AVOID_TEXT[key] || (word.length >= 3 ? new RegExp(`(?<!\\p{L})${escaped(word)}`, 'iu') : null);
    if (re && re.test(key === 'milk' ? t.replace(PLANT, ' ') : t)) return word;
  }
  return null;
}
