// Fluid intake: drinks logged per day and a daily target worked out from body
// weight and the day's training. The target is a guide, not a prescription.
import { L } from './lang.js';
import { hideAppleFood } from "./apple-food.js";
import { activityFromRow, dedupeActivities } from "./coach-reflection.js";
import { localDateTime } from "./user-time.js";

const KINDS = ["water", "coffee", "tea", "juice", "milk", "sport", "soda", "beer", "wine", "other"];

// How much of a drink counts towards hydration, against water (the Beverage
// Hydration Index, Maughan 2016: milk and oral-rehydration drinks keep more
// water in the body, coffee and tea about as much as water). Coffee is counted
// at 0.9 to stay on the safe side; beer, wine and spirits not at all (NUT-2,
// 2026-11-16: beer as wine and as alcohol logged in food, fluids.js ALCOHOL).
export const HYDRATION_FACTORS = { water: 1, tea: 1, coffee: 0.9, juice: 1, milk: 1.1, sport: 1.1, soda: 0.9, beer: 0, wine: 0, other: 1, food: 1 };
export const hydrationMl = (ml, kind) => Math.round((Number(ml) || 0) * (HYDRATION_FACTORS[kind] ?? 1));
const round100 = ml => Math.round(ml / 100) * 100;

// Drinks per day: 30 ml per kg of body weight (food covers the rest of the
// water need), or 2.0 l for men and 1.6 l for women without a weight (the
// drinking share of the EFSA adequate intake); never under 1.5 l. Training
// adds 0.5 l per hour, a walk 0.25 l per hour. Capped at 6 l.
export function hydrationTarget({ weightKg = null, sex = "", trainingHours = 0, walkHours = 0 } = {}) {
  const w = Number(weightKg);
  const base = Math.max(1500, w >= 30 && w <= 300 ? w * 30 : sex === "female" ? 1600 : 2000);
  const exercise = Math.max(0, Number(trainingHours) || 0) * 500 + Math.max(0, Number(walkHours) || 0) * 250;
  return {
    ml: Math.min(6000, round100(base + exercise)),
    baseMl: round100(base), exerciseMl: round100(exercise),
    weightKg: w >= 30 && w <= 300 ? w : null,
    trainingHours: Math.round((Number(trainingHours) || 0) * 10) / 10, walkHours: Math.round((Number(walkHours) || 0) * 10) / 10
  };
}

// Drinks other apps wrote to Apple Health carry source, external_id and app (apple-food.js).
const columnsReady = new WeakSet();
export async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS fluid_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    consumed_at TEXT NOT NULL,
    ml INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'water',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_fluid_log_user_date ON fluid_log(user_id, date)").run();
  if (columnsReady.has(db)) return;
  for (const column of ["source TEXT", "external_id TEXT", "app TEXT"]) {
    try { await db.prepare("ALTER TABLE fluid_log ADD COLUMN " + column).run(); } catch (_) {}
  }
  columnsReady.add(db);
}

// A refused value (400); any other failure is the server's (500), so the app
// keeps a drink that waits for signal and sends it again.
export class FluidInputError extends Error {}
const invalid = message => new FluidInputError(message);

export async function addFluid(db, { date, ml, kind = "water", at = null }) {
  const amount = Math.round(Number(ml));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw invalid(L("Neplatné datum.", "Invalid date."));
  if (!(amount >= 10 && amount <= 3000)) throw invalid(L("Zadej množství 10–3000 ml.", "Enter an amount of 10–3,000 ml."));
  await ensure(db);
  const consumedAt = at && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(at)) ? String(at).slice(0, 16) : `${date}T12:00`;
  const r = await db.prepare("INSERT INTO fluid_log(user_id,date,consumed_at,ml,kind) VALUES(?,?,?,?,?)")
    .bind(db.userId, date, consumedAt, amount, KINDS.includes(kind) ? kind : "other").run();
  return { id: r.meta?.last_row_id ?? null, date, consumedAt, ml: amount, kind: KINDS.includes(kind) ? kind : "other" };
}

// A drink changed afterwards: another amount, kind or time.
export async function updateFluid(db, { id, ml, kind, at }) {
  await ensure(db);
  const row = await db.prepare("SELECT id,date,consumed_at,ml,kind FROM fluid_log WHERE user_id=? AND id=? AND source IS NULL").bind(db.userId, Number(id)).first();
  if (!row) throw invalid(L("Pití nenalezeno.", "Drink not found."));
  const amount = ml == null ? Number(row.ml) : Math.round(Number(ml));
  if (!(amount >= 10 && amount <= 3000)) throw invalid(L("Zadej množství 10–3000 ml.", "Enter an amount of 10–3,000 ml."));
  const type = kind == null ? row.kind : KINDS.includes(kind) ? kind : "other";
  const consumedAt = at && /^\d{2}:\d{2}$/.test(String(at)) ? `${row.date}T${at}` : row.consumed_at;
  await db.prepare("UPDATE fluid_log SET ml=?,kind=?,consumed_at=? WHERE user_id=? AND id=?").bind(amount, type, consumedAt, db.userId, Number(id)).run();
  return { id: Number(id), date: row.date, consumedAt, ml: amount, kind: type };
}

export async function deleteFluid(db, id) {
  await ensure(db);
  // A drink from another app goes from Aurin only and stays out of later syncs.
  if (await hideAppleFood(db, db.userId, "drink", id)) return;
  await db.prepare("DELETE FROM fluid_log WHERE user_id=? AND id=? AND source IS NULL").bind(db.userId, Number(id)).run();
}

// Several drinks at once (Vybrat in Pití dnes): delete, move to another day
// (keeping the clock) or copy there. Another app's drink is deleted from Aurin
// only and copied as the athlete's own; it cannot be moved.
export async function bulkFluids(db, { action, ids, date } = {}) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 100);
  if (!list.length) throw invalid(L("Nic není vybrané.", "Nothing is selected."));
  if (!["delete", "move", "copy"].includes(action)) throw invalid(L("Neznámá akce.", "Unknown action."));
  if (action !== "delete" && !/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) throw invalid(L("Neplatné datum.", "Invalid date."));
  await ensure(db);
  const done = [], skipped = [];
  for (const id of list) {
    if (action === "delete") { await deleteFluid(db, id); done.push(id); continue; }
    const row = await db.prepare("SELECT id,consumed_at,ml,kind,source FROM fluid_log WHERE user_id=? AND id=?").bind(db.userId, id).first();
    if (!row) continue;
    const at = date + String(row.consumed_at || "T12:00").slice(10, 16);
    if (action === "copy") { await addFluid(db, { date, ml: row.ml, kind: row.kind, at }); done.push(id); continue; }
    if (row.source) { skipped.push(id); continue; }
    await db.prepare("UPDATE fluid_log SET date=?,consumed_at=? WHERE user_id=? AND id=?").bind(date, at, db.userId, id).run();
    done.push(id);
  }
  return { done, skipped };
}

export async function listFluids(db, date) {
  await ensure(db);
  const rows = (await db.prepare("SELECT id,date,consumed_at,ml,kind,app FROM fluid_log WHERE user_id=? AND date=? ORDER BY consumed_at,id").bind(db.userId, date).all()).results || [];
  return rows.map(r => ({ id: r.id, date: r.date, consumedAt: r.consumed_at, ml: Number(r.ml), kind: r.kind, ...(r.app ? { app: r.app } : {}) }));
}

// Drinks logged in the food diary count too: an entry measured in ml, or the
// ml ingredients of a composed meal. Alcohol is not counted as fluid.
const ALCOHOL = /(pivo|piva|beer|ležák|lezak|radler|víno|vína|vino|wine|prosecco|šampaň|sekt|vodka|rum\b|whisk|slivovic|gin\b|likér|liker|panák|alkohol)/i;
const NON_ALCOHOL = /(nealko|non[- ]?alc|alcohol[- ]?free|0[.,]0\s*%|birell)/i;
const isAlcoholDrink = name => ALCOHOL.test(name) && !NON_ALCOHOL.test(name);
// A drink by its name, when the catalog keeps it in grams or servings
// (Coca-Cola 0,5 l from a barcode): a gram of a drink is about a millilitre.
const DRINK = /(\bcola\b|coca|kola\b|kofola|pepsi|fanta|sprite|mirinda|7up|schweppes|tonic|limonád|limonad|lemonade|soda\b|džus|dzus|juice|šťáva|stava|nektar|nektár|smoothie|ice ?tea|ledový čaj|ledovy caj|čaj\b|caj\b|\btea\b|káva\b|kava\b|kafe|coffee|latte|cappuccino|espresso|americano|minerálk|mineralk|mattoni|magnesia|\bvoda\b|water|mléko|mleko|\bmilk\b|kefír|kefir|ayran|energ\w* drink|energetick|red ?bull|monster|semtex|big shock|isoton|ionto|powerade|gatorade|kombucha|\bnápoj|\bnapoj|\bdrink|protein ?shake|\bshake\b|pivo|beer|víno|vino|wine|radler)/i;
const NOT_DRINK = /(dort|koláč|kolac|zmrzl|čokolád|cokolad|sušenk|susenk|tyčink|tycink|pečiv|peciv|bonbon|muffin|cake|cookie|pudink|puding|jogurt|sýr|syr|chips|gumov|želé|zele|prášek|prasek|powder)/i;
export const COFFEE = /espresso|ristretto|lungo|káv|kav|kafe|coffee|latte|cappucc|americano|flat white/i;
const servingMl = text => {
  const m = /(\d+(?:[.,]\d+)?)\s*(ml|cl|dl|l)\b/i.exec(String(text || ""));
  if (!m) return null;
  return Number(m[1].replace(",", ".")) * { ml: 1, cl: 10, dl: 100, l: 1000 }[m[2].toLowerCase()];
};
function drinkAmount(note, name) {
  if (note.unit === "ml") return Number(note.amount);
  if (!DRINK.test(name) || NOT_DRINK.test(name)) return null;
  if (note.unit === "g") return Number(note.amount);
  if (note.unit === "portion") return (servingMl(note.product?.serving_size) || 0) * (Number(note.amount) || 0) || null;
  return Number(note.amount_g) || null;
}
export function drinkFromFoodEntry(row) {
  let note = {};
  try { note = typeof row.note === "string" ? JSON.parse(row.note || "{}") : row.note || {}; } catch { note = {}; }
  const name = String(row.recipe_title || "Nápoj");
  const own = drinkAmount(note, name);
  const parts = own ? [{ name, ml: own }]
    : (Array.isArray(note.ingredients) ? note.ingredients : []).filter(i => i?.unit === "ml").map(i => ({ name: String(i.name || name), ml: Number(i.amount) }));
  const valid = parts.filter(p => p.ml > 0 && p.ml <= 5000);
  if (!valid.length) return null;
  const drinks = valid.filter(p => !isAlcoholDrink(p.name)), counted = drinks.reduce((s, p) => s + p.ml, 0);
  // A coffee in the diary counts as a logged coffee does (HYDRATION_FACTORS).
  const hydration = drinks.reduce((s, p) => s + p.ml * (COFFEE.test(p.name) ? HYDRATION_FACTORS.coffee : 1), 0);
  return { id: "food:" + row.id, foodId: row.id, consumedAt: String(row.consumed_at || "").slice(0, 16), ml: Math.round(counted), hydrationMl: Math.round(hydration), name, kind: "food", alcohol: counted === 0, totalMl: Math.round(valid.reduce((s, p) => s + p.ml, 0)) };
}

export async function foodDrinks(db, userId, date) {
  const rows = (await db.prepare("SELECT id,consumed_at,recipe_title,note FROM food_logs WHERE user_id=? AND consumed_date=? AND (status IS NULL OR status='eaten') ORDER BY consumed_at").bind(userId, date).all().catch(() => ({ results: [] }))).results || [];
  return rows.map(drinkFromFoodEntry).filter(Boolean);
}

// Training and walking hours of a day: done sessions, or the planned ones when
// more is planned than done yet.
export async function dayActivityHours(db, userId, date) {
  return (await activityHoursByDay(db, userId, date, shiftDay(date, 1)))[date];
}

const shiftDay = (date, n) => new Date(Date.parse(date + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

// The same for each day from `from` to the day before `to`, in one read.
export async function activityHoursByDay(db, userId, from, to) {
  const rows = (await db.prepare(`SELECT data_type,start_time,end_time,payload_json FROM health_datapoints
    WHERE user_id=? AND data_type IN ('activity','exercise','planned-workout') AND start_time>=? AND start_time<?
      AND (record_role IS NULL OR record_role!='duplicate')`).bind(userId, shiftDay(from, -1), to + "T23:59").all().catch(() => ({ results: [] }))).results || [];
  const done = dedupeActivities(rows.filter(r => r.data_type !== "planned-workout").map(activityFromRow));
  const hours = list => list.reduce((s, a) => s + (Number(a.minutes) || 0), 0) / 60;
  const planned = {};
  for (const r of rows.filter(r => r.data_type === "planned-workout")) {
    const day = localDateTime(r.start_time).slice(0, 10);
    let p = {}; try { p = JSON.parse(r.payload_json || "{}"); } catch { p = {}; }
    const seconds = Number(p.moving_time ?? p.duration ?? p.duration_seconds ?? p.elapsed_time);
    if (seconds > 0 && seconds <= 8 * 3600 && !/nutrition/i.test(String(p.name || p.type || ""))) planned[day] = (planned[day] || 0) + seconds / 3600;
  }
  const out = {};
  for (let day = from; day < to; day = shiftDay(day, 1)) {
    const today = done.filter(a => a.date === day);
    out[day] = { trainingHours: Math.max(hours(today.filter(a => a.kind !== "walk")), planned[day] || 0), walkHours: hours(today.filter(a => a.kind === "walk")) };
  }
  return out;
}
