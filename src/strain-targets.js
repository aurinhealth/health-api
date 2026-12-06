// The day's strain target as Today last showed it (app-today.js strainTarget),
// one row a user and day, so the strain detail can count the last 30 days in,
// under and over their own targets ("Target in the last 30 days"). A past
// target is never worked out again: its inputs (that morning's readiness, the
// plan then) are gone.
async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS strain_targets (user_id INTEGER NOT NULL, date TEXT NOT NULL, low REAL NOT NULL, high REAL NOT NULL, PRIMARY KEY (user_id, date))").run();
}

// Written only when it changed, so an unchanged Today writes no row.
export async function saveStrainTarget(db, date, target) {
  const low = Number(target?.low), high = Number(target?.high);
  if (!db || !/^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) || !Number.isFinite(low) || !Number.isFinite(high)) return false;
  await ensure(db);
  const r = await db.prepare("INSERT INTO strain_targets(user_id,date,low,high) VALUES(?,?,?,?) ON CONFLICT(user_id,date) DO UPDATE SET low=excluded.low,high=excluded.high WHERE low!=excluded.low OR high!=excluded.high").bind(db.userId, date, low, high).run();
  return Boolean(Number(r?.meta?.changes));
}

// { date: {low, high} } from `from` to `to`.
export async function strainTargets(db, from, to) {
  await ensure(db);
  const rows = (await db.prepare("SELECT date,low,high FROM strain_targets WHERE user_id=? AND date>=? AND date<=?").bind(db.userId, from, to).all()).results || [];
  return Object.fromEntries(rows.map(r => [r.date, { low: r.low, high: r.high }]));
}
