// D1 sometimes refuses a query for a moment: the database is busy with others
// ("overloaded. Requests queued for too long"), was reset after a heavy query,
// or the connection dropped. A second try a moment later usually works, so a
// route doesn't answer 500 (or the app show an empty card) for a blip.
//
// A read is tried again after any of these. A write only when D1 says the
// request waited in the queue and never ran (or was refused because the whole
// account was too busy: "back off and try again later", 2026-11-19): after a lost connection or a
// reset a write may already have happened, and running it twice could add a
// row twice.
import { beginWait, noteD1, viaBatcher } from "./request-timing.js";

const TRANSIENT = /D1 DB is overloaded|Requests queued for too long|generating too much load on D1|exceeded its CPU time limit and was reset|Network connection lost|storage caused object to be reset|transient issue|Cannot resolve D1 DB|internal error; reference/i;
const NEVER_RAN = /D1 DB is overloaded|Requests queued for too long|generating too much load on D1/i;
// The third try waits longer: under a burst (load test 2026-11-25, 120 app opens on two
// databases) a few reads were still refused after 650 ms. Each wait is spread over
// half to one and a half of its length, so requests refused together don't all come back together.
export const D1_RETRY_DELAYS_MS = [150, 500, 1500];
export const spread = ms => Math.round(ms * (0.5 + Math.random()));

// A read the database holds far longer than any query takes (prod 2026-12-07 and
// 2026-12-10: one call to the account database took 12-21 s while its SQL ran in
// milliseconds, and the coach's cards waited on it) is asked once more after this
// long; the first answer is used. Only reads (a write sent twice could run twice),
// and only on the account databases, where the stalls were.
export const D1_HEDGE_MS = 4000;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function hedged(first, run, ms) {
  let timer;
  const late = new Promise(resolve => { timer = setTimeout(resolve, ms); });
  try {
    const early = await Promise.race([first.then(value => ({ value })), late.then(() => null)]);
    if (early) return early.value;
    console.warn(JSON.stringify({ d1_hedge: ms }));
    return await Promise.any([first, run()]).catch(error => { throw error?.errors?.[0] ?? error; });
  } finally { clearTimeout(timer); }
}
const messageOf = error => String(error?.message ?? error ?? "");

export function transientD1Error(error, { read = true } = {}) {
  const message = messageOf(error);
  return (read ? TRANSIENT : NEVER_RAN).test(message);
}

// A statement that only reads: SELECT or WITH … SELECT with no write in it.
export function readOnlySql(sql) {
  const code = String(sql || "").replace(/'(?:''|[^'])*'|--[^\n]*|\/\*[\s\S]*?\*\//g, " ");
  return /^\s*(SELECT|WITH)\b/i.test(code) && !/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER)\b/i.test(code);
}

// target: which database ("user", "core", "foods"), for the slow report's split.
export async function withD1Retry(run, { read = true, delays = D1_RETRY_DELAYS_MS, sleep = wait, target = null, hedgeMs = D1_HEDGE_MS } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const started = Date.now(), end = beginWait("d1"), endTarget = target ? beginWait("d1" + target) : () => {};
      let result, counted = false;
      try {
        viaBatcher.seen = false;
        const pending = run();
        counted = viaBatcher.seen;
        result = await (read && hedgeMs && target === "user" ? hedged(pending, run, hedgeMs) : pending);
      } finally { end(); endTarget(); }
      noteD1(result, Date.now() - started, { counted });
      return result;
    }
    catch (error) {
      if (attempt >= delays.length || !transientD1Error(error, { read })) throw error;
      console.warn(JSON.stringify({ d1_retry: attempt + 1, read, why: messageOf(error).slice(0, 160) }));
      await sleep(spread(delays[attempt]));
    }
  }
}
