import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { timed, serverTiming, slowness, MANY_ROWS } from "../src/request-timing.js";
import { withD1Retry } from "../src/d1-retry.js";
import { withOpsScope, opsReport } from "../src/ops-report.js";

const answer = rows => async () => ({ results: [], meta: { rows_read: rows } });

test("queries, rows read and database time are counted for the request they ran in", async () => {
  const work = await timed(async store => {
    await withD1Retry(answer(120));
    await Promise.all([withD1Retry(answer(5)), withD1Retry(async () => [{ meta: { rows_read: 3 } }, { meta: { rows_read: 4 } }])]);
    await withD1Retry(async () => ({ id: 1 })); // first(): a row, no meta
    return store;
  });
  assert.equal(work.queries, 5);
  assert.equal(work.trips, 4);
  assert.equal(work.rowsRead, 132);
  assert.match(serverTiming(work), /^app;dur=\d+, db;dur=\d+;desc="5 queries, 132 rows read"$/);
  // Outside a request nothing is counted and nothing breaks.
  assert.deepEqual(await withD1Retry(answer(9)), { results: [], meta: { rows_read: 9 } });
});

test("a request is slow from 3 s, 400 queries or a million rows; a cron job only by its queries and rows", () => {
  const store = (ms, queries, rowsRead) => ({ started: Date.now() - ms, queries, rowsRead, dbMs: 0 });
  assert.equal(slowness(store(500, 40, 2000)), null);
  assert.match(slowness(store(3500, 40, 2000)), /^35\d\d ms, 40 dotazů, 2000 řádků$/);
  assert.match(slowness(store(100, 450, 0)), /450 dotazů/);
  assert.match(slowness(store(100, 1, MANY_ROWS)), /1000000 řádků/);
  assert.equal(slowness(store(60000, 10, 10), { cron: true }), null);
  assert.ok(slowness(store(10, 10, MANY_ROWS + 1), { cron: true }));
  // The Google sync's batches: thousands of statements in a few trips are not slow.
  assert.equal(slowness({ ...store(18000, 4660, 14497), trips: 93 }, { cron: true }), null);
  assert.match(slowness({ ...store(100, 4660, 0), trips: 450 }, { cron: true }), /^\d+ ms, 450 dotazů \(4660 příkazů v dávkách\), 0 řádků$/);
});

test("a cron job that reads a million rows lands in the morning report", async () => {
  const db = createD1();
  await withOpsScope(db, "sync", async () => { await withD1Retry(answer(MANY_ROWS + 5)); });
  await withOpsScope(db, "whoop", async () => { await withD1Retry(answer(10)); });
  const rows = db.sqlite.prepare("SELECT kind,service,count,last_message FROM ops_events").all().map(r => ({ ...r }));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "slow");
  assert.equal(rows[0].service, "cron sync");
  assert.match(rows[0].last_message, /1000005 řádků/);
  assert.match(opsReport(rows, null, "2026-10-29").text, /Pomalé požadavky a úlohy[^\n]*\n- cron sync: 1× \(nejdéle: \d+ ms, 1 dotazů, 1000005 řádků\)/);
});

test("every answer of the Worker carries Server-Timing", () => {
  const source = readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const exported = source.slice(source.lastIndexOf("export default {"));
  assert.match(exported, /return timed\(async work => \{/);
  assert.match(exported, /withTiming\(await withPlainErrors\(request, answered\), work, route, env, ctx\)/);
});

test("the slow report says what the request waited for: D1, Intervals, AI, another request", async () => {
  const { beginWait, waitKindOfUrl } = await import("../src/request-timing.js");
  const { cached } = await import("../src/api-cache.js");
  assert.equal(waitKindOfUrl("https://intervals.icu/api/v1/athlete/0/wellness"), "intervals");
  assert.equal(waitKindOfUrl(new Request("https://api.openai.com/v1/responses")), "ai");
  assert.equal(waitKindOfUrl("https://health.googleapis.com/v4/x"), "google");
  assert.equal(waitKindOfUrl("https://api.open-meteo.com/v1"), "weather");
  assert.equal(waitKindOfUrl("https://weatherkit.apple.com/api/v1/weather/en/50/14"), "weather");
  assert.equal(waitKindOfUrl("https://api.example.com/x"), "other");
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const work = await timed(async store => {
    // Two Intervals calls side by side count once; D1 alongside counts for itself.
    await Promise.all([
      (async () => { const end = beginWait("intervals"); await pause(150); end(); })(),
      (async () => { const end = beginWait("intervals"); await pause(120); end(); })(),
      withD1Retry(async () => { await pause(110); return { results: [], meta: { rows_read: 1 } }; })
    ]);
    return store;
  });
  assert.ok(work.waits.intervals >= 140 && work.waits.intervals < 260, String(work.waits.intervals));
  assert.ok(work.waits.d1 >= 100);
  const slow = slowness({ ...work, started: Date.now() - 3200 });
  assert.match(slow, /^3\d{3} ms, 1 dotazů, 1 řádků; databáze: SQL 0 ms \(0 z 1 dotazů\), souběžně 0; čekání: D1 \d+ ms, Intervals \d+ ms$/);
  assert.match(serverTiming(work), /, intervals;dur=\d+$/);
  // Waiting for the coach inputs another request is computing.
  const store = { match: async () => undefined, put: async () => {} };
  const env = { DB: { userId: 7, prepare: () => ({ bind: () => ({ first: async () => ({ version: 1, food: 0 }) }) }) } };
  let release;
  const first = cached(env, null, "coach-inputs:x", () => new Promise(resolve => { release = resolve; }), { store });
  const second = timed(async s => { const p = cached(env, null, "coach-inputs:x", async () => ({ again: true }), { store }); await pause(120); release({ a: 1 }); await p; return s; });
  const waited = await second; await first;
  assert.ok(waited.waits.shared >= 100, JSON.stringify(waited.waits));
});

// Prod 2026-12-24: Food took 10.2 s and the report named only 0.4 s of it (D1).
test("the slow report also names the wait for the file storage, the kept answers and a refused database", async () => {
  const { cached } = await import("../src/api-cache.js");
  const { recipeIndex } = await import("../src/recipes.js");
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const files = { "recipes/current.json": { format: 1, version: "v" }, "recipes/v/index.json": { version: "v", recipes: [] } };
  const bucket = { get: async key => { await pause(60); return { json: async () => { await pause(60); return files[key]; } }; } };
  const store = { match: async () => { await pause(110); return Response.json({ kept: true }); }, put: async () => {} };
  const env = { DB: { userId: 7, prepare: () => ({ bind: () => ({ first: async () => ({ version: 1, food: 0 }) }) }) } };
  let refused = 0;
  const work = await timed(async s => {
    assert.equal((await recipeIndex(bucket)).version, "v");
    assert.deepEqual(await cached(env, null, "google-health:x", async () => ({}), { store }), { kept: true });
    await withD1Retry(async () => { if (!refused++) throw new Error("D1_ERROR: D1 DB is overloaded."); return { results: [] }; }, { sleep: () => pause(110) });
    return s;
  });
  assert.ok(work.waits.storage >= 220, JSON.stringify(work.waits));
  assert.ok(work.waits.cache >= 100, JSON.stringify(work.waits));
  assert.ok(work.waits.d1pause >= 100, JSON.stringify(work.waits));
  assert.match(slowness({ ...work, started: Date.now() - 3200 }), /čekání: .*úložiště \d+ ms, mezipaměť \d+ ms, opakování D1 \d+ ms$/);
});

// Signing in reads the central database through d1-batch.js alone, before any route (entrypoint.js batchedEnv).
test("a read of the central database before the route counts as waiting for D1, and only once under the retries", async () => {
  const { batchingD1 } = await import("../src/d1-batch.js");
  const { retryingDb } = await import("../src/tenancy.js");
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const row = async () => { await pause(110); return { results: [{ id: 7 }], meta: { rows_read: 1 } }; };
  const central = () => ({ prepare: () => { const s = { bind: () => s, first: row, all: row, run: row, raw: row }; return s; }, batch: async list => { await pause(110); return list.map(() => ({ results: [{ id: 7 }] })); }, exec: row, dump: row });
  const waits = read => timed(async store => { await read(); return store.waits.d1; });
  const plain = batchingD1(central()), retried = retryingDb(batchingD1(central()));
  const one = db => db.prepare("SELECT id FROM users WHERE id=?").bind(7).first();
  for (const read of [() => one(plain), () => Promise.all([one(plain), one(plain)]), () => plain.prepare("UPDATE users SET id=id").run(), () => plain.batch([plain.prepare("SELECT 1")]), () => one(retried)]) {
    const ms = await waits(read);
    assert.ok(ms >= 100 && ms < 200, String(ms));
  }
});

test("a stuck read answered by the second one no longer counts as waiting for D1", async () => {
  const { batchingD1 } = await import("../src/d1-batch.js");
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  let reads = 0, freed;
  const first = () => reads++ ? Promise.resolve({ id: 7 }) : new Promise(resolve => { freed = resolve; });
  const db = batchingD1({ prepare: () => { const s = { bind: () => s, first }; return s; }, batch: async () => [] });
  const work = await timed(async store => {
    await withD1Retry(() => db.prepare("SELECT id FROM users WHERE id=?").bind(7).first(), { target: "user", hedgeMs: 30 });
    await pause(150);
    return { ...store, waits: { ...store.waits }, open: { ...store.open } };
  });
  freed({ id: 7 });
  assert.equal(reads, 2);
  assert.equal(work.open.d1, 0);
  assert.ok(work.waits.d1 >= 25 && work.waits.d1 < 140, JSON.stringify(work.waits));
});

test("a slow request says which database it waited for, how much was SQL and how many requests ran alongside", async () => {
  const { databaseSummary } = await import("../src/request-timing.js");
  const { scopedDb, retryingDb, PERSONAL_TABLES } = await import("../src/tenancy.js");
  const { routedUserDb } = await import("../src/user-data-routing.js");
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const slowDb = ms => ({ prepare: () => { const s = { bind: () => s, all: async () => { await pause(ms); return { results: [], meta: { rows_read: 1, duration: 2 } }; }, first: async () => { await pause(ms); return null; } }; return s; } });
  const core = slowDb(30), user = slowDb(120);
  let other;
  const work = await timed(async store => {
    other = timed(() => pause(50));
    const db = scopedDb(routedUserDb(core, user, PERSONAL_TABLES), 7);
    await db.prepare("SELECT value FROM sync_preferences WHERE user_id=?").bind(7).all();
    await retryingDb(core).prepare("SELECT id FROM users WHERE id=?").bind(7).all();
    return store;
  });
  await other;
  assert.ok(work.waits.d1user >= 100 && work.waits.d1core >= 25 && work.waits.d1core < 100, JSON.stringify(work.waits));
  assert.equal(work.sqlMs, 4);
  assert.equal(work.peers, 1);
  assert.match(databaseSummary(work), /^databáze: účet \d+ ms, hlavní \d+ ms, SQL 4 ms \(2 z 2 dotazů\), souběžně 1$/);
  const slow = slowness({ ...work, started: Date.now() - 3200 });
  assert.match(slow, /^3\d{3} ms, 2 dotazů, 2 řádků; databáze: účet \d+ ms, hlavní \d+ ms, SQL 4 ms \(2 z 2 dotazů\), souběžně 1; čekání: D1 \d+ ms$/);
  // The morning report still reads the total and what it waited for.
  const { parseSlow } = await import("../src/ops-report-html.js");
  assert.deepEqual({ ...parseSlow(slow), ms: null }, { ms: null, rows: 2, waited: "D1" });
});

test("the Worker runs next to the databases in eastern Europe, on the live and the test server", () => {
  const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  assert.equal((config.match(/"placement": \{\s*"region": "gcp:europe-central2"\s*\}/g) || []).length, 2);
  assert.doesNotMatch(config, /"mode": "smart"/);
});
