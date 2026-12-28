// How long a request or a cron job took and what it asked D1 for: queries,
// the rows D1 read (what D1 bills) and the time spent waiting for it. Counted
// for everything d1-retry.js runs inside timed(); a statement's first() has
// no meta, so it counts as a query without rows. A batch is one trip to D1
// with many statements: `queries` counts the statements, `trips` the calls.
import { AsyncLocalStorage } from "node:async_hooks";

const current = new AsyncLocalStorage();

// The requests and jobs this isolate is running now. Each keeps the most others
// it ran alongside (`peers`): a small request that waits seconds for D1 while
// the app's other requests compute in the same isolate shows it.
const running = new Set();

export function timed(fn) {
  const store = { started: Date.now(), queries: 0, trips: 0, rowsRead: 0, dbMs: 0, sqlMs: 0, sqlQueries: 0, peers: 0, waits: {}, open: {}, since: {} };
  // A request the client gave up on may never finish: after a minute it no longer counts.
  for (const other of running) if (store.started - other.started > 60000) running.delete(other);
  running.add(store);
  for (const other of running) other.peers = Math.max(other.peers, running.size - 1);
  let result;
  try { result = current.run(store, () => fn(store)); }
  catch (error) { running.delete(store); throw error; }
  return Promise.resolve(result).finally(() => running.delete(store));
}

// What a request waited for, in wall time: D1, Intervals.icu, the AI, Google,
// the weather, other services, an entry another request of this isolate was already
// computing (api-cache.js), the file storage (R2: the recipe and food indexes), the
// data center's kept answers and the pause before d1-retry.js asks a refused database
// again. Calls running side by side count once, so the numbers say how much of the
// request's time each kind of waiting took.
export const WAIT_KINDS = { d1: "D1", intervals: "Intervals", ai: "AI", google: "Google", weather: "počasí", shared: "jiný požadavek", other: "jiné služby", storage: "úložiště", cache: "mezipaměť", d1pause: "opakování D1" };
// The D1 wait split by database (d1-retry.js target): the user's own data
// database, the central one (accounts, sessions, AI usage) and the food catalogue.
export const D1_TARGETS = { d1user: "účet", d1core: "hlavní", d1foods: "katalog" };
export function beginWait(kind) {
  const store = current.getStore();
  if (!store?.waits) return () => {};
  if (!store.open[kind]) store.since[kind] = Date.now();
  store.open[kind] = (store.open[kind] || 0) + 1;
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    if (--store.open[kind] === 0) store.waits[kind] = (store.waits[kind] || 0) + Date.now() - store.since[kind];
  };
}
export async function waited(kind, wait) {
  const end = beginWait(kind);
  try { return await wait(); } finally { end(); }
}
export function waitKindOfUrl(url) {
  let host = "";
  try { host = new URL(typeof url === "string" ? url : url?.url || String(url)).hostname; } catch { return "other"; }
  if (host === "intervals.icu") return "intervals";
  if (host === "api.openai.com") return "ai";
  if (host === "googleapis.com" || host.endsWith(".googleapis.com")) return "google";
  if (host === "weatherkit.apple.com" || host === "api.open-meteo.com") return "weather";
  return "other";
}
// Every fetch made inside a timed request or job is counted by the host it
// goes to; outside one it is the plain fetch. A fetch replaced later (tests)
// is simply not counted.
const plainFetch = globalThis.fetch;
if (typeof plainFetch === "function" && !plainFetch.__timed) {
  const timedFetch = (input, init) => {
    if (!current.getStore()?.waits) return plainFetch(input, init);
    const end = beginWait(waitKindOfUrl(input));
    let pending;
    try { pending = plainFetch(input, init); } catch (error) { end(); throw error; }
    return Promise.resolve(pending).finally(end);
  };
  timedFetch.__timed = true;
  globalThis.fetch = timedFetch;
}
// "D1 1200 ms, Intervals 4100 ms": the kinds the request waited 100 ms or more for.
export function waitSummary(store) {
  const waits = { ...(store?.waits || {}) };
  for (const kind of Object.keys(store?.open || {})) if (store.open[kind] > 0) waits[kind] = (waits[kind] || 0) + Date.now() - store.since[kind];
  return Object.entries(WAIT_KINDS).filter(([kind]) => waits[kind] >= 100).map(([kind, name]) => `${name} ${waits[kind]} ms`).join(", ");
}

// counted: the statement went through d1-batch.js, which counted its query
// and trip itself (a batch of several callers' reads is one trip).
export function noteD1(result, ms, { counted = false } = {}) {
  const store = current.getStore();
  if (!store) return;
  const results = Array.isArray(result) ? result : [result];
  if (!counted) {
    store.queries += results.length;
    store.trips += 1;
  }
  for (const r of results) {
    store.rowsRead += Number(r?.meta?.rows_read) || 0;
    // What D1 itself spent running the SQL; the rest of the wait is the queue and the trip.
    // first() has no meta: its SQL time is not known (sqlQueries says how many were).
    if (r?.meta?.duration != null) { store.sqlMs += Number(r.meta.duration) || 0; store.sqlQueries += 1; }
  }
  store.dbMs += ms;
}

// The request or job running now (d1-batch.js keeps each request's reads apart).
export const timingStore = () => current.getStore() || null;
// d1-batch.js counts each trip it makes and the statements in it, and sets
// `seen` when a call reaches it, so d1-retry.js does not count that call again.
// `timed`: d1-retry.js already measures the wait of the call being started, so d1-batch.js does not.
export const viaBatcher = { seen: false, timed: false };
export function countTrip(store, statements = 1) {
  if (!store) return;
  store.queries += statements;
  store.trips += 1;
}

// Why the wait for D1 was long: a stalled read asked twice, a refused trip sent again, a joined
// trip split into single reads. From outside they look the same (prod 2026-12-27: 7.7 s, 56 trips, SQL 6 ms).
export function noteTrouble(store, what) {
  if (!store) return;
  store.troubles ||= {};
  store.troubles[what] = (store.troubles[what] || 0) + 1;
}

export const elapsed = store => Date.now() - store.started;

// For the browser's and the app's network inspector: total time and D1 work.
export function serverTiming(store) {
  const waits = Object.entries(store.waits || {}).filter(([kind, ms]) => kind !== "d1" && ms > 0).map(([kind, ms]) => `, ${kind};dur=${ms}`).join("");
  return `app;dur=${elapsed(store)}, db;dur=${store.dbMs};desc="${store.queries} queries, ${store.rowsRead} rows read"` + waits;
}

// What the owner's morning report lists as slow: a request the user waits
// for, or a cron job that reads a lot (D1 bills rows read). Many queries means
// many trips to D1: the Google sync saves two days of points every 5 minutes
// in batches of 50 (some 4 600 statements in 90 trips, ~15 000 rows read),
// which is cheap and was listed 145 times a day for nothing.
export const SLOW_REQUEST_MS = 3000;
export const MANY_QUERIES = 400;
export const MANY_ROWS = 1000000;
export function slowness(store, { cron = false } = {}) {
  const ms = elapsed(store), trips = store.trips ?? store.queries;
  if ((cron || ms < SLOW_REQUEST_MS) && trips < MANY_QUERIES && store.rowsRead < MANY_ROWS) return null;
  const queries = trips === store.queries ? `${trips} dotazů` : `${trips} dotazů (${store.queries} příkazů v dávkách)`;
  const waits = waitSummary(store), databases = databaseSummary(store);
  return `${ms} ms, ${queries}, ${store.rowsRead} řádků` + (databases ? `; ${databases}` : "") + (waits ? `; čekání: ${waits}` : "");
}

// "databáze: účet 8200 ms, hlavní 700 ms, SQL 90 ms (20 z 27 dotazů), souběžně 6": once D1 took
// 100 ms or more, which database the request waited for, how much of it D1
// spent running SQL (one account's slow database) and how many other requests
// this isolate ran at the same time (the app's requests at once). It stands
// before "čekání:", which the report reads (ops-report-html.js parseSlow).
export function databaseSummary(store) {
  if (!(store?.waits?.d1 >= 100) && !store?.troubles) return "";
  const parts = Object.entries(D1_TARGETS).filter(([kind]) => store.waits[kind] > 0).map(([kind, name]) => `${name} ${store.waits[kind]} ms`);
  parts.push(`SQL ${Math.round(store.sqlMs || 0)} ms (${store.sqlQueries || 0} z ${store.queries || 0} dotazů)`, `souběžně ${store.peers || 0}`);
  const troubles = Object.entries(store.troubles || {}).map(([what, times]) => `${what} ${times}×`);
  if (troubles.length) parts.push(`potíže: ${troubles.join(", ")}`);
  return "databáze: " + parts.join(", ");
}
