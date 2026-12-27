// Reads of one request that start at the same moment go to D1 in one trip (db.batch).
//
// A user's database answers one trip at a time, and the trip, not the SQL, is
// what costs: on 2026-11-11 Today ran 78 queries with 22 ms of SQL and waited
// 5 s for its account's database, while the app's other requests queued on
// the same database. Today, the coach cards and their internal sub-requests
// start many reads side by side (Promise.all); here those that start before
// the event loop turns are sent together as one batch, so the database gets one
// trip instead of dozens. Each caller still gets its own answer.
//
// Only plain reads are joined (SELECT/WITH, first() or all()). Anything else
// (a write, also one with RETURNING, exec, a batch) first sends the reads the
// request started before it, so the database sees them in the order the code
// asked. A batch is one transaction: when it fails (one heavy read that resets
// D1), every read is asked on its own as without batching, so one read never
// fails the others (for a missing table a handler expects and catches, only the
// reads that name it: otherwise a new isolate's first workout pick made several
// times more trips, 2026-12-24); d1-retry.js
// then repeats a read that hit a blip, and a statement that fails alone is
// never joined again in this isolate. (Such a read asked again may already see
// a write the request sent after the batch.)
//
// A batch refused because the database is overloaded is the exception: no read of
// it is at fault, and asking up to 20 reads one by one would hit a busy database
// with 20 trips instead of one (load test 2026-12-23: 120 app opens, /me failed
// in 102 of 240). The whole trip waits and goes again as one.
import { overloadedD1, readOnlySql, retryDelays, spread, transientD1Error, TRIED, troubleOf } from "./d1-retry.js";
import { countTrip, noteTrouble, timingStore, viaBatcher, waited } from "./request-timing.js";

// Smaller trips keep one big read (a 90-day health read) from holding the others' answers.
export const MAX_BATCH = 20;
const REAL = Symbol("batched statement");
const facades = new WeakMap();
// Statements that failed on their own after a batch failed: asked alone from then on.
const NEVER_JOIN = new Set();
const NEVER_JOIN_LIMIT = 500;
// "no such table: x", "no such column: t.x": the name, in lower case.
const missingName = error => String(error?.message ?? error).match(/no such (?:table|column): (?:\w+\.)*(\w+)/i)?.[1]?.toLowerCase() || null;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const nextTurn = fn => setTimeout(fn, 0);
const started = fn => { try { return Promise.resolve(fn()); } catch (error) { return Promise.reject(error); } };

// The wait for D1 when d1-retry.js is not around the call and measuring it (signing in, before the route).
const measured = call => viaBatcher.timed ? call() : waited("d1", call);

export function batchingD1(binding) {
  if (!binding || typeof binding !== "object" || typeof binding.prepare !== "function" || typeof binding.batch !== "function") return binding;
  if (binding[REAL] !== undefined) return binding;
  if (facades.has(binding)) return facades.get(binding);
  // The reads waiting to be sent, per request (request-timing.js timed): a
  // Worker must not answer one request's read from another request's trip.
  const queues = new WeakMap();

  function send(queue) {
    if (queue.timer !== null) { clearTimeout(queue.timer); queue.timer = null; }
    const reads = queue.waiting;
    queue.waiting = [];
    for (let i = 0; i < reads.length; i += MAX_BATCH) runTrip(reads.slice(i, i + MAX_BATCH));
  }
  // Before anything that is not a joined read: this request's reads started earlier go first.
  function sendWaiting(store) {
    const queue = store && queues.get(store);
    if (queue?.waiting.length) send(queue);
  }

  function alone(read) {
    countTrip(read.store);
    started(() => read.statement[read.kind]()).then(read.resolve, failure => {
      // A blip (overloaded, reset) is no reason to stop joining the statement.
      if (read.joined && !transientD1Error(failure) && NEVER_JOIN.size < NEVER_JOIN_LIMIT) NEVER_JOIN.add(read.sql);
      read.reject(failure);
    });
  }

  function runTrip(reads, attempt = 0) {
    if (reads.length === 1) return alone(reads[0]);
    countTrip(reads[0].store, reads.length);
    // Sent now, before any write asked after these reads.
    started(() => binding.batch(reads.map(r => r.statement))).then(results => {
      reads.forEach((read, i) => {
        const result = results?.[i];
        read.resolve(read.kind === "first" ? (result?.results?.[0] ?? null) : result);
      });
    }, async failure => {
      if (overloadedD1(failure)) {
        const delays = retryDelays(failure);
        if (attempt < delays.length) {
          console.warn(JSON.stringify({ d1_batch_retry: attempt + 1, reads: reads.length }));
          // Meanwhile d1-retry.js must not send the same reads a second time (its hedge).
          const store = reads[0].store;
          noteTrouble(store, `odmítnuté společné čtení (${troubleOf(failure)})`);
          store.backingOff = (store.backingOff || 0) + 1;
          try { await pause(spread(delays[attempt])); } finally { store.backingOff--; }
          return runTrip(reads, attempt + 1);
        }
        // Tried enough as one trip: d1-retry.js doesn't start over for every read.
        if (failure && typeof failure === "object") TRIED.add(failure);
        for (const read of reads) read.reject(failure);
        return;
      }
      noteTrouble(reads[0].store, `rozpad společného čtení (${troubleOf(failure)})`);
      // A table or column this database lacks fails only the reads that name it: the others go again as one trip.
      const missing = missingName(failure), spoils = read => !missing || read.sql.toLowerCase().includes(missing);
      const others = reads.filter(read => !spoils(read)), split = others.length < reads.length;
      if (split && others.length > 1) runTrip(others);
      else if (split && others.length) alone({ ...others[0], joined: true });
      for (const read of split ? reads.filter(spoils) : reads) alone({ ...read, joined: true });
    });
  }

  // keepWaiting: a read asked alone needs no order among reads, so those waiting still share a trip.
  function direct(statement, kind, args, store, keepWaiting = false) {
    if (!keepWaiting) sendWaiting(store);
    countTrip(store);
    return statement[kind](...args);
  }

  function read(sql, statement, kind) {
    const store = timingStore();
    // Outside a timed request or job there is nobody to share a trip with.
    if (!store || NEVER_JOIN.has(sql)) return direct(statement, kind, [], store, true);
    if (!queues.has(store)) queues.set(store, { waiting: [], timer: null });
    const queue = queues.get(store);
    return new Promise((resolve, reject) => {
      queue.waiting.push({ sql, statement, kind, resolve, reject, store });
      if (queue.waiting.length >= MAX_BATCH) send(queue);
      else if (queue.timer === null) queue.timer = nextTurn(() => send(queue));
    });
  }

  function wrap(sql, statement) {
    const joinable = readOnlySql(sql);
    const call = kind => (...args) => {
      viaBatcher.seen = true;
      return measured(() => joinable && args.length === 0 && (kind === "first" || kind === "all") ? read(sql, statement, kind) : direct(statement, kind, args, timingStore()));
    };
    return {
      [REAL]: statement,
      bind: (...values) => wrap(sql, statement.bind(...values)),
      first: call("first"),
      all: call("all"),
      raw: call("raw"),
      run: call("run")
    };
  }

  // A batch or exec sent as it is, after this request's waiting reads.
  function whole(statements, send) {
    viaBatcher.seen = true;
    const store = timingStore();
    sendWaiting(store);
    countTrip(store, statements);
    return measured(send);
  }

  const facade = {
    [REAL]: binding,
    prepare: sql => wrap(String(sql), binding.prepare(sql)),
    batch: statements => whole(statements.length, () => binding.batch(statements.map(s => s?.[REAL] || s))),
    exec: sql => whole(1, () => binding.exec(sql)),
    dump: () => binding.dump()
  };
  facades.set(binding, facade);
  return facade;
}
