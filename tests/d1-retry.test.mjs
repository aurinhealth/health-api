import test from "node:test";
import assert from "node:assert/strict";
import { readOnlySql, transientD1Error, withD1Retry } from "../src/d1-retry.js";
import { retryingDb, scopedDb } from "../src/tenancy.js";
import { createD1 } from "./helpers/d1.mjs";

const overloaded = () => new Error("D1_ERROR: D1 DB is overloaded. Requests queued for too long.");
const reset = () => new Error("D1_ERROR: D1 DB exceeded its CPU time limit and was reset.");
const noSleep = { sleep: async () => {} };

test("a read is tried again after a database blip, a write only when it never ran", async () => {
  assert.equal(transientD1Error(overloaded()), true);
  assert.equal(transientD1Error(reset()), true);
  assert.equal(transientD1Error(new Error("D1_ERROR: no such table: x")), false);
  assert.equal(transientD1Error(overloaded(), { read: false }), true);
  assert.equal(transientD1Error(reset(), { read: false }), false);
  assert.equal(transientD1Error(new Error("Network connection lost."), { read: false }), false);
  // The whole account refused for a moment (prod 2026-11-19, coach-push and water-push): it never ran.
  const accountBusy = new Error("D1_ERROR: Your account is generating too much load on D1 DBs. Please back off and try again later.");
  assert.equal(transientD1Error(accountBusy), true);
  assert.equal(transientD1Error(accountBusy, { read: false }), true);

  let calls = 0;
  assert.equal(await withD1Retry(async () => { if (++calls < 3) throw overloaded(); return "ok"; }, noSleep), "ok");
  assert.equal(calls, 3);
  calls = 0;
  await assert.rejects(withD1Retry(async () => { calls++; throw overloaded(); }, noSleep), /overloaded/);
  assert.equal(calls, 4);
  // The waits grow and are spread, so requests refused together come back apart.
  const waits = [];
  await assert.rejects(withD1Retry(async () => { throw overloaded(); }, { sleep: async ms => { waits.push(ms); } }), /overloaded/);
  assert.equal(waits.length, 3);
  [150, 500, 1500].forEach((ms, i) => assert.ok(waits[i] >= ms / 2 && waits[i] <= ms * 1.5, `wait ${i}: ${waits[i]}`));
  calls = 0;
  await assert.rejects(withD1Retry(async () => { calls++; throw reset(); }, { read: false, ...noSleep }), /reset/);
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(withD1Retry(async () => { calls++; throw new Error("UNIQUE constraint failed"); }, noSleep), /UNIQUE/);
  assert.equal(calls, 1);
});

// The nightly backup exports one database after another; until an export ends D1 refuses
// every query of that database without running it (prod 2026-12-19 and 2026-12-24, sync).
test("a query refused while the nightly backup exports the database is tried again, a write too", async () => {
  const exporting = new Error("D1_ERROR: Currently processing a long-running export.");
  assert.equal(transientD1Error(exporting), true);
  assert.equal(transientD1Error(exporting, { read: false }), true);
  for (const read of [true, false]) {
    let calls = 0;
    assert.equal(await withD1Retry(async () => { if (++calls < 3) throw exporting; return "ok"; }, { read, ...noSleep }), "ok");
    assert.equal(calls, 3);
  }
  // An export takes seconds, so both wait once more, longer.
  for (const read of [true, false]) {
    let tries = 0;
    await assert.rejects(withD1Retry(async () => { tries++; throw exporting; }, { read, ...noSleep }), /long-running export/);
    assert.equal(tries, 5);
  }
});

test("only a SELECT without a write counts as a read", () => {
  assert.equal(readOnlySql("SELECT * FROM t WHERE user_id=?"), true);
  assert.equal(readOnlySql("  WITH x AS (SELECT 1) SELECT * FROM x"), true);
  assert.equal(readOnlySql("SELECT 'DELETE' AS word FROM t"), true);
  assert.equal(readOnlySql("INSERT INTO t SELECT * FROM u"), false);
  assert.equal(readOnlySql("WITH x AS (SELECT 1) DELETE FROM t"), false);
  assert.equal(readOnlySql("CREATE TABLE IF NOT EXISTS t (a)"), false);
});

// A D1 whose next `failures` statements fail as overloaded.
function flaky(failures, error = overloaded) {
  const db = createD1();
  let left = failures;
  const fail = fn => (...args) => { if (left > 0) { left--; return Promise.reject(error()); } return fn(...args); };
  const statement = s => ({ bind: (...v) => statement(s.bind(...v)), first: fail((...a) => s.first(...a)), all: fail((...a) => s.all(...a)), run: fail((...a) => s.run(...a)), raw: fail((...a) => s.raw(...a)), real: s });
  return { prepare: sql => statement(db.prepare(sql)), batch: list => db.batch(list.map(s => s.real || s)), exec: sql => db.exec(sql), left: () => left };
}

test("the user's database and the central one ride out a moment of overload", async () => {
  const real = setTimeout;
  globalThis.setTimeout = fn => real(fn, 0);
  try {
    const busy = flaky(2);
    assert.equal((await scopedDb(busy, 1).prepare("SELECT 1 AS one").first()).one, 1);
    assert.equal(busy.left(), 0);
    const central = flaky(2);
    assert.equal((await retryingDb(central).prepare("SELECT 2 AS two").all()).results[0].two, 2);
    assert.equal(central.left(), 0);
    // After a reset a write may already have happened: it is not run again.
    const writes = flaky(1, reset);
    await assert.rejects(scopedDb(writes, 1).prepare("CREATE TABLE IF NOT EXISTS x (user_id INTEGER)").run(), /reset/);
    const queued = flaky(1);
    await scopedDb(queued, 1).prepare("CREATE TABLE IF NOT EXISTS y (user_id INTEGER)").run();
    assert.equal(queued.left(), 0);
  } finally { globalThis.setTimeout = real; }
});

test("the owner's report names why a route answered 500, not just the status", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /count\(await serverErrorReason\(answered\)\)/);
  assert.ok(src.indexOf("serverErrorReason(answered)") < src.indexOf("withPlainErrors(request, answered)"));
});

test("a read the database holds too long is asked once more and the first answer wins; a write is not", async () => {
  let calls = 0;
  const stuck = () => new Promise(() => {});
  assert.equal(await withD1Retry(async () => (++calls === 1 ? stuck() : "second"), { target: "user", hedgeMs: 5 }), "second");
  assert.equal(calls, 2);
  // A quick answer is not asked again.
  calls = 0;
  assert.equal(await withD1Retry(async () => { calls++; return "fast"; }, { target: "user", hedgeMs: 5 }), "fast");
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.equal(calls, 1);
  // Both failing: the error of one of them, so a blip still gets its retry.
  calls = 0;
  const slowFail = () => new Promise((_, reject) => setTimeout(() => reject(overloaded()), 10));
  assert.equal(await withD1Retry(async () => (++calls <= 2 ? slowFail() : "ok"), { target: "user", hedgeMs: 5, ...noSleep }), "ok");
  // A write waits for its own answer.
  calls = 0;
  const slowWrite = () => new Promise(resolve => setTimeout(() => resolve("written"), 15));
  assert.equal(await withD1Retry(async () => { calls++; return slowWrite(); }, { read: false, target: "user", hedgeMs: 5 }), "written");
  assert.equal(calls, 1);
});

test("a full 10 second window gets one more, longer wait for reads only", async () => {
  const full = () => new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.");
  const tries = async read => { let calls = 0; const waits = [];
    await assert.rejects(withD1Retry(async () => { calls++; throw full(); }, { read, sleep: async ms => { waits.push(ms); } }), /10 second window/);
    return { calls, last: waits.at(-1) }; };
  const read = await tries(true), write = await tries(false);
  assert.equal(read.calls, 5);
  assert.ok(read.last >= 2000 && read.last <= 6000);
  assert.equal(write.calls, 4);
});

test("a query refused at once and repeated is named in the slow record, though the wait for D1 itself was short", async () => {
  const { databaseSummary, timed } = await import("../src/request-timing.js");
  let calls = 0, work;
  await timed(store => { work = store; return withD1Retry(async () => { if (++calls < 3) throw new Error("D1_ERROR: D1 DB is overloaded."); return "ok"; }, { ...noSleep }); });
  assert.match(databaseSummary(work), /, potíže: opakování \(D1 DB is overloaded\) 2×$/);
});
