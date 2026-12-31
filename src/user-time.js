// The user's own time zone: when their day starts, which day a meal, a night or
// a workout belongs to, when the daily AI limit resets. The app sends the
// browser's zone with every request (X-Time-Zone) and the server remembers it
// per user, so cron jobs use it too. Accounts that never sent one stay on
// Europe/Prague, where the app started.
//
// Like the language (lang.js), the zone is held for the duration of a request
// or a per-user job, so date helpers deep in the code need no parameter.
import { AsyncLocalStorage } from "node:async_hooks";
import { dateFormat } from "./date-format.js";

export const DEFAULT_TIME_ZONE = "Europe/Prague";
const current = new AsyncLocalStorage();

// An IANA zone name the runtime knows ("Europe/Prague", "America/New_York"), or null.
export function validTimeZone(value) {
  const zone = String(value || "").trim();
  if (!zone || zone.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(zone)) return null;
  try { dateFormat("en-GB", { timeZone: zone }); return zone; } catch { return null; }
}
export const timeZone = () => current.getStore() || DEFAULT_TIME_ZONE;
export function withTimeZone(value, fn) { return current.run(validTimeZone(value) || DEFAULT_TIME_ZONE, fn); }

const ZONED = /(Z|[+-]\d{2}:?\d{2})$/;
const parts = (at, options) => Object.fromEntries(dateFormat("en-GB", { timeZone: timeZone(), hourCycle: "h23", ...options }).formatToParts(at).map(x => [x.type, x.value]));
const FULL = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" };

// Wall-clock time "YYYY-MM-DDTHH:MM:SS" in the user's zone of an instant.
// Formatting each time took the most CPU of a coach card (thousands of rows,
// 2026-11-02); the zone's offset is asked once per 15 minutes instead. Zones
// change their offset only at whole quarter hours, so it holds for all of one.
const QUARTER = 15 * 60000;
const offsets = new Map();
function quarterOffset(zone, ms) {
  const start = Math.floor(ms / QUARTER) * QUARTER, key = zone + "|" + start;
  let offset = offsets.get(key);
  if (offset === undefined) {
    const p = parts(new Date(start), FULL);
    offset = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second)) - start;
    if (offsets.size >= 20000) offsets.clear();
    offsets.set(key, offset);
  }
  return offset;
}
function wallClock(at) {
  const ms = at instanceof Date ? at.getTime() : Number(at);
  const local = Number.isFinite(ms) ? new Date(ms + quarterOffset(timeZone(), ms)) : null;
  const year = local?.getUTCFullYear();
  if (!local || !(year >= 1000 && year <= 9999)) {
    const p = parts(at, FULL);
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
  }
  return local.toISOString().slice(0, 19);
}

// Today's date in the user's zone ("2026-10-05"). Between midnight and the
// zone's offset the UTC date is still yesterday (or already tomorrow).
export function localToday(at = new Date()) { return wallClock(at).slice(0, 10); }
// The hour (0–23) in the user's zone.
export function localHour(at = new Date()) { return Number(parts(at, { hour: "2-digit" }).hour); }
// The user's wall-clock time "YYYY-MM-DD HH:MM" (the assistant's "now").
export function localNow(at = new Date()) { return wallClock(at).slice(0, 16).replace("T", " "); }

// "YYYY-MM-DDTHH:MM" in the user's zone. A time with a zone (Google, UTC) is
// converted; a time without one (Intervals.icu start_date_local) is already local.
export function localDateTime(value) {
  const s = String(value || "");
  if (!ZONED.test(s)) return s.slice(0, 16);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 16) : wallClock(d).slice(0, 16);
}
// Regenerace's half day of a time (Today audit 15: an estimate, never a clock
// time or hours): "2026-10-16 afternoon"; after 22:00 the next morning.
export function halfDay(value) {
  const at = Date.parse(value);
  const late = Number(localDateTime(value).slice(11, 13)) >= 22;
  const [date, time] = localDateTime(new Date(late ? at + 6 * 3600000 : at).toISOString()).split("T");
  const hour = Number(time.slice(0, 2));
  return date + " " + (hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening");
}
// The user's day ("YYYY-MM-DD") of a time, a date stays as it is.
export function localDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : wallClock(value).slice(0, 10);
  const s = String(value || "");
  if (!s) return null;
  return localDateTime(s).slice(0, 10) || null;
}

// The user's zone offset in milliseconds at an instant (+2 h in Prague in summer).
export function zoneOffsetMs(at) {
  const ms = at instanceof Date ? at.getTime() : Number(at);
  return Date.parse(wallClock(new Date(ms)) + "Z") - Math.floor(ms / 1000) * 1000;
}
// An instant as the user's wall-clock time with its offset,
// {at: "2026-01-05T12:00:00+01:00", offsetSeconds: 3600}, as Google Health takes it.
export function zonedIso(at = new Date()) {
  const d = at instanceof Date ? at : new Date(at), offsetSeconds = Math.round(zoneOffsetMs(d) / 1000), a = Math.abs(offsetSeconds);
  const offset = (offsetSeconds < 0 ? "-" : "+") + String(Math.floor(a / 3600)).padStart(2, "0") + ":" + String(Math.floor(a % 3600 / 60)).padStart(2, "0");
  return { at: wallClock(d) + offset, offsetSeconds };
}
// Noon of the user's day, for a value that belongs to a day but has no time (a weigh-in).
export const localNoon = date => zonedIso(new Date(zonedTime(String(date).slice(0, 10) + "T12:00:00")));

// The instant (ms) of a wall-clock time "YYYY-MM-DDTHH:MM[:SS]" in the user's
// zone; a time with a zone is read as it is.
export function zonedTime(value) {
  const s = String(value || "");
  if (!s) return NaN;
  if (ZONED.test(s)) return Date.parse(s);
  const asUtc = Date.parse(s.length === 10 ? s + "T00:00:00Z" : s + "Z");
  if (!Number.isFinite(asUtc)) return NaN;
  // The offset at the guess, then at the result (they differ only around a DST change).
  const first = asUtc - zoneOffsetMs(asUtc);
  return asUtc - zoneOffsetMs(first);
}
// Midnight of the user's day as a UTC time "YYYY-MM-DDTHH:MM:SS", the bound for
// rows stored in UTC (Google Health). Compares as text with "…Z" times.
export function dayStartUtc(date) {
  const ms = zonedTime(String(date).slice(0, 10) + "T00:00:00");
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 19) : String(date).slice(0, 10) + "T00:00:00";
}

// ---- The remembered zone of each user (migrations/0012_user_time_zone.sql) ----
// This isolate's copy holds for an hour: after a trip a request may reach an
// isolate that still remembers the home zone from before it while the database
// holds the trip's zone, and the home zone was then never written back, so the
// pushes and the coach notes stayed on the trip's hours (audit 3.3, 2026-11-06).
// One primary-key read per user and isolate an hour.
const KNOWN_MS = 3600000;
const known = new Map();
// fresh skips this isolate's memory (cron jobs: the zone may have changed in another isolate).
export async function storedTimeZone(db, userId, { fresh = false, now = Date.now() } = {}) {
  if (!db || userId == null) return DEFAULT_TIME_ZONE;
  const held = known.get(userId);
  if (!fresh && held && now - held.at < KNOWN_MS) return held.zone;
  try {
    const row = await db.prepare("SELECT time_zone FROM user_time_zone WHERE user_id=?").bind(userId).first();
    const zone = validTimeZone(row?.time_zone) || DEFAULT_TIME_ZONE;
    known.set(userId, { zone, at: now });
    return zone;
  } catch { return DEFAULT_TIME_ZONE; }
}
// Saves the zone a request came with when it changed; one write per change.
export async function rememberTimeZone(db, userId, value, now = Date.now()) {
  const zone = validTimeZone(value);
  if (!db || userId == null || !zone) return;
  if (await storedTimeZone(db, userId, { now }) === zone) return;
  try {
    await db.prepare("INSERT INTO user_time_zone(user_id,time_zone,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET time_zone=excluded.time_zone,updated_at=CURRENT_TIMESTAMP").bind(userId, zone).run();
    known.set(userId, { zone, at: now });
  } catch { /* remembered on the next request */ }
}

// ---- The zone the AI limits count days in ----
// The daily, weekly and monthly AI limits (ai-usage.js, coach-allowance.js)
// count the user's days. The request's zone comes from the app, so switching it
// back and forth across the date line would reach the next day's limits early.
// The limits therefore follow a zone of the account that changes at most once in
// LIMIT_ZONE_HOURS: someone who flies lives on the new zone's days within a day.
// One primary-key read per AI request once the zone is settled (none in the
// LIMIT_ZONE_HOURS after a switch), one write when the zone changes.
export const LIMIT_ZONE_HOURS = 20;
const limitZones = new Map();
async function ensureLimitZone(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS user_time_zone (user_id INTEGER PRIMARY KEY, time_zone TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, limit_zone TEXT, limit_zone_at INTEGER)").run();
  for (const column of ["limit_zone TEXT", "limit_zone_at INTEGER"]) await db.prepare("ALTER TABLE user_time_zone ADD COLUMN " + column).run().catch(() => { /* already there */ });
}

// The zone the account's AI limits count in now; wanted is the request's zone.
export async function limitTimeZone(db, userId, wanted = timeZone(), now = Date.now()) {
  const zone = validTimeZone(wanted) || DEFAULT_TIME_ZONE;
  if (!db || !(Number(userId) > 0)) return zone;
  const locked = held => Boolean(held) && now - held.at < LIMIT_ZONE_HOURS * 3600000;
  const settled = held => locked(held) || (Boolean(held) && held.zone === zone);
  // The isolate's copy answers only while no switch can happen anywhere (the
  // database's limit_zone_at is less than LIMIT_ZONE_HOURS old); after that the
  // database decides, so two isolates never count the account's days in two zones.
  if (locked(limitZones.get(userId))) return limitZones.get(userId).zone;
  const read = async () => {
    const select = () => db.prepare("SELECT limit_zone, limit_zone_at FROM user_time_zone WHERE user_id=?").bind(userId).first();
    let row;
    try { row = await select(); } catch (error) {
      if (!/no such (column|table)|has no column/i.test(String(error?.message || error))) throw error;
      await ensureLimitZone(db);
      row = await select();
    }
    return validTimeZone(row?.limit_zone) ? { zone: validTimeZone(row.limit_zone), at: Number(row.limit_zone_at) || 0 } : null;
  };
  try {
    const held = await read();
    if (settled(held)) { limitZones.set(userId, held); return held.zone; }
    // The switch is claimed in one statement, so two requests at once cannot both make one.
    const switched = await db.prepare(`INSERT INTO user_time_zone(user_id, time_zone, limit_zone, limit_zone_at) VALUES(?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET limit_zone = excluded.limit_zone, limit_zone_at = excluded.limit_zone_at
      WHERE limit_zone IS NULL OR limit_zone_at IS NULL OR limit_zone_at < ? RETURNING limit_zone`).bind(userId, zone, zone, now, now - LIMIT_ZONE_HOURS * 3600000).first();
    if (switched) { limitZones.set(userId, { zone, at: now }); return zone; }
    const latest = await read();
    if (latest) limitZones.set(userId, latest);
    return latest?.zone || zone;
  } catch (error) {
    console.error("AI limit zone not read", error?.message || error);
    return zone;
  }
}

// Today in the zone the account's AI limits count in (limitTimeZone).
// The zone is looked up once per request (env), however many limits ask.
const requestZones = new WeakMap();
async function limitZone(env, at) {
  const lookup = () => limitTimeZone(env?.DB, env?.USER_ID, timeZone(), at.getTime());
  if (env && typeof env === "object" && !requestZones.has(env)) requestZones.set(env, lookup());
  return env && typeof env === "object" ? requestZones.get(env) : lookup();
}
export async function limitToday(env, at = new Date()) {
  return current.run(await limitZone(env, at), () => localToday(at));
}
// The start of that zone's month as UTC "YYYY-MM-DD HH:MM:SS", the bound for
// rows stamped with CURRENT_TIMESTAMP.
export async function limitMonthStartUtc(env, at = new Date()) {
  return current.run(await limitZone(env, at), () => dayStartUtc(localToday(at).slice(0, 7) + "-01").replace("T", " "));
}

export function _resetTimeZonesForTest() { known.clear(); limitZones.clear(); }
