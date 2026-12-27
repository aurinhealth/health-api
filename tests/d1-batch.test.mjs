import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { batchingD1, MAX_BATCH } from "../src/d1-batch.js";
import { databaseSummary, timed } from "../src/request-timing.js";
import { withD1Retry } from "../src/d1-retry.js";
import { createD1 } from "./helpers/d1.mjs";

// A test database that notes every trip: a single statement or a batch.
function counted() {
  const db = createD1();
  db.sqlite.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t VALUES (1,'a'),(2,'b'),(3,'c')");
  const trips = [];
  const prepare = db.prepare, batch = db.batch.bind(db);
  const RAW = Symbol("raw");
  const wrap = (sql, s) => ({ [RAW]: s, bind: (...v) => wrap(sql, s.bind(...v)),
    first: async col => { trips.push("first " + sql); const row = await s.first(); return col ? row?.[col] ?? null : row; },
    all: () => { trips.push("all " + sql); return s.all(); },
    run: () => { trips.push("run " + sql); return s.run(); } });
  db.prepare = sql => wrap(sql, prepare(sql));
  db.batch = statements => { trips.push("batch " + statements.length); return batch(statements.map(s => s[RAW])); };
  return { db, trips };
}

test("reads started side by side go to D1 in one trip, each caller gets its own answer", async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  assert.equal(batchingD1(db), b, "one facade per database");
  assert.equal(batchingD1(b), b);
  const [one, all, none] = await timed(() => Promise.all([
    b.prepare("SELECT v FROM t WHERE id=?").bind(1).first(),
    b.prepare("SELECT id FROM t ORDER BY id").all(),
    b.prepare("SELECT v FROM t WHERE id=?").bind(9).first()
  ]));
  assert.deepEqual(one, { v: "a" });
  assert.deepEqual(all.results.map(r => r.id), [1, 2, 3]);
  assert.equal(none, null);
  assert.deepEqual(trips, ["batch 3"]);
});

test("a lone read, first(column), raw reads and writes are asked as before", async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  assert.deepEqual(await b.prepare("SELECT v FROM t WHERE id=?").bind(2).first(), { v: "b" });
  assert.equal(await b.prepare("SELECT v FROM t WHERE id=?").bind(3).first("v"), "c");
  await b.prepare("UPDATE t SET v='z' WHERE id=1").run();
  assert.deepEqual(trips, ["first SELECT v FROM t WHERE id=?", "first SELECT v FROM t WHERE id=?", "run UPDATE t SET v='z' WHERE id=1"]);
});

test("a write sends the reads started before it first, in the order the code asked", () => timed(async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const before = b.prepare("SELECT v FROM t WHERE id=2").first();
  const also = b.prepare("SELECT v FROM t WHERE id=3").first();
  const write = b.prepare("UPDATE t SET v='new' WHERE id=1").run();
  assert.deepEqual(await before, { v: "b" });
  assert.deepEqual(await also, { v: "c" });
  await write;
  assert.deepEqual(trips, ["batch 2", "run UPDATE t SET v='new' WHERE id=1"]);
  assert.deepEqual(await b.prepare("SELECT v FROM t WHERE id=1").first(), { v: "new" });
}));

test("a statement that spoils the batch is asked alone, the others still answer, and it is not joined again", () => timed(async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const results = await Promise.allSettled([
    b.prepare("SELECT v FROM t WHERE id=1").first(),
    b.prepare("SELECT x FROM no_such_table_here").all()
  ]);
  assert.deepEqual(results[0].value, { v: "a" });
  assert.match(String(results[1].reason?.message), /no such table/);
  assert.deepEqual(trips, ["batch 2", "first SELECT v FROM t WHERE id=1", "all SELECT x FROM no_such_table_here"]);
  trips.length = 0;
  await Promise.allSettled([b.prepare("SELECT v FROM t WHERE id=2").first(), b.prepare("SELECT x FROM no_such_table_here").all()]);
  assert.deepEqual(trips.sort(), ["all SELECT x FROM no_such_table_here", "first SELECT v FROM t WHERE id=2"]);
}));

test("one heavy read resetting the database fails the batch: each read is asked alone", () => timed(async () => {
  const { db, trips } = counted();
  let blips = 1;
  const batch = db.batch;
  db.batch = statements => (blips-- > 0 ? Promise.reject(new Error("D1_ERROR: D1 DB exceeded its CPU time limit and was reset.")) : batch(statements));
  const b = batchingD1(db);
  const read = id => withD1Retry(() => b.prepare("SELECT v FROM t WHERE id=?").bind(id).first(), { sleep: async () => {} });
  assert.deepEqual(await Promise.all([read(1), read(2)]), [{ v: "a" }, { v: "b" }]);
  assert.deepEqual(trips, ["first SELECT v FROM t WHERE id=?", "first SELECT v FROM t WHERE id=?"], "after the failed batch each read is asked alone, none failed by the other");
}));

test("an overloaded database is asked again with the same single trip, not once per read", () => timed(async () => {
  const { db, trips } = counted();
  let refusals = 2;
  const batch = db.batch;
  db.batch = statements => (refusals-- > 0 ? (trips.push("refused " + statements.length), Promise.reject(new Error("D1_ERROR: D1 DB is overloaded. Requests queued for too long."))) : batch(statements));
  const b = batchingD1(db);
  const read = id => withD1Retry(() => b.prepare("SELECT v FROM t WHERE id=?").bind(id).first());
  assert.deepEqual(await Promise.all([read(1), read(2), read(3)]), [{ v: "a" }, { v: "b" }, { v: "c" }]);
  assert.deepEqual(trips, ["refused 3", "refused 3", "batch 3"]);
}));

test("a database overloaded for good fails every read after the trip's own tries, without starting over", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(Math, "random", () => 0.5);
  const { db } = counted();
  let calls = 0, settled = false;
  db.batch = () => { calls++; return Promise.reject(new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.")); };
  const b = batchingD1(db);
  const all = timed(() => Promise.allSettled([1, 2].map(id => withD1Retry(() => b.prepare("SELECT v FROM t WHERE id=?").bind(id).first(), { target: "user" }))));
  all.then(() => { settled = true; });
  for (let i = 0; i < 200 && !settled; i++) { t.mock.timers.tick(100); await new Promise(resolve => setImmediate(resolve)); }
  assert.ok((await all).every(r => r.status === "rejected" && /overloaded/.test(r.reason.message)));
  assert.equal(calls, 5, "the first try, three short waits and the longer one for the 10 second window; the 4 s hedge adds none");
});

test("a read that is never joined leaves the reads waiting beside it in their one trip", () => timed(async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const missing = () => b.prepare("SELECT y FROM another_missing_table").first().catch(() => null);
  await Promise.all([missing(), b.prepare("SELECT v FROM t WHERE id=1").first()]);
  trips.length = 0;
  await Promise.all([b.prepare("SELECT v FROM t WHERE id=1").first(), missing(), b.prepare("SELECT v FROM t WHERE id=2").first()]);
  assert.deepEqual(trips.sort(), ["batch 2", "first SELECT y FROM another_missing_table"]);
}));

test("a write that returns rows (RETURNING) still goes after the reads started before it", () => timed(async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const before = b.prepare("SELECT COUNT(*) AS n FROM t").first();
  const also = b.prepare("SELECT v FROM t WHERE id=1").first();
  const inserted = b.prepare("INSERT INTO t(v) VALUES('d') RETURNING id").first();
  assert.deepEqual(trips, ["batch 2", "first INSERT INTO t(v) VALUES('d') RETURNING id"]);
  assert.deepEqual(await inserted, { id: 4 });
  await Promise.all([before, also]);
}));

test("reads without d1-retry (sign-in on the central database) count right: one trip per batch, never below zero", async () => {
  const { db } = counted();
  const b = batchingD1(db);
  const work = await timed(async store => {
    await Promise.all([1, 2, 3, 4].map(id => b.prepare("SELECT v FROM t WHERE id=?").bind(id).first()));
    await withD1Retry(() => b.prepare("SELECT v FROM t WHERE id=1").first());
    await withD1Retry(() => b.prepare("UPDATE t SET v='x' WHERE id=2").run());
    return store;
  });
  assert.equal(work.trips, 3);
  assert.equal(work.queries, 6);
});

test("two requests never share a trip, and a read outside a request goes alone", async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const request = () => timed(() => Promise.all([b.prepare("SELECT v FROM t WHERE id=1").first(), b.prepare("SELECT v FROM t WHERE id=2").first()]));
  await Promise.all([request(), request()]);
  assert.deepEqual(trips, ["batch 2", "batch 2"]);
  trips.length = 0;
  await Promise.all([b.prepare("SELECT v FROM t WHERE id=1").first(), b.prepare("SELECT v FROM t WHERE id=2").first()]);
  assert.equal(trips.length, 2);
  assert.ok(trips.every(t => t.startsWith("first ")));
});

test("more reads than a batch holds go in several trips; the slow report counts one trip per batch", async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const count = MAX_BATCH + 5;
  const store = await timed(async work => {
    await Promise.all(Array.from({ length: count }, (_, i) => withD1Retry(() => b.prepare("SELECT ? AS n").bind(i).first())));
    return work;
  });
  assert.deepEqual(trips, ["batch " + MAX_BATCH, "batch 5"]);
  assert.equal(store.queries, count);
  assert.equal(store.trips, 2);
});

test("something that is not a D1 database is left as it is", () => {
  assert.equal(batchingD1(null), null);
  const plain = { prepare() {} };
  assert.equal(batchingD1(plain), plain);
});

test("a missing table fails only the reads that name it, the others go again as one trip", () => timed(async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const good = id => b.prepare("SELECT v FROM t WHERE id=?").bind(id).first();
  const results = await Promise.allSettled([good(1), b.prepare("SELECT x FROM missing_one").all(), good(2), b.prepare("SELECT z FROM missing_two").all(), good(3)]);
  assert.deepEqual(results.map(r => r.value?.v ?? r.status), ["a", "rejected", "b", "rejected", "c"]);
  assert.deepEqual(trips.sort(), ["all SELECT x FROM missing_one", "all SELECT z FROM missing_two", "batch 3", "batch 4", "batch 5"]);
}));

test("two missing tables in one trip are both remembered: the next trip leaves them out", () => timed(async () => {
  const { db, trips } = counted();
  const b = batchingD1(db);
  const ask = ids => Promise.allSettled([b.prepare("SELECT x FROM gone_one").all(), b.prepare("SELECT x FROM gone_two").all(), ...ids.map(id => b.prepare("SELECT v FROM t WHERE id=?").bind(id).first())]);
  await ask([]);
  trips.length = 0;
  await ask([1, 2]);
  assert.deepEqual(trips.sort(), ["all SELECT x FROM gone_one", "all SELECT x FROM gone_two", "batch 2"]);
}));

test("tables read before anyone writes them are made by a migration, as their code makes them", () => {
  const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const made = read("migrations/0046_tables_made_on_first_write.sql").match(/^CREATE TABLE .*(?=;$)/gm);
  const code = ["manual-pairs", "activity-type", "activity-energy-choices", "morning-checkin", "exercise-feedback", "day-decision"].map(name => read(`src/${name}.js`)).join("\n");
  assert.equal(made.length, 6);
  for (const sql of made) assert.ok(code.includes(sql), sql);
});

test("the slow report says why the wait for the database was long", async () => {
  const { db } = counted();
  const batch = db.batch.bind(db);
  const failures = ["D1_ERROR: D1 DB is overloaded. Requests queued for too long.", "D1_ERROR: Network connection lost."];
  db.batch = statements => (failures.length ? Promise.reject(new Error(failures.shift())) : batch(statements));
  let work;
  await timed(async store => {
    work = store;
    const b = batchingD1(db), read = id => withD1Retry(() => b.prepare("SELECT v FROM t WHERE id=?").bind(id).first(), { target: "user" });
    await Promise.all([read(1), read(2)]);
  });
  work.waits.d1 = 200;
  assert.match(databaseSummary(work), /, potíže: odmítnuté společné čtení \(D1 DB is overloaded\) 1×, rozpad společného čtení \(Network connection lost\) 1×$/);
});
