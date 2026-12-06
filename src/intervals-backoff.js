// Intervals.icu's API terms (9.2, Schedule 1 item 3, from 2026-12-31) ask
// apps to respect HTTP 429 and its Retry-After. After a 429 every request to
// intervals.icu for that user waits until Retry-After has passed (15 minutes
// when it gives none, at most 6 hours) and answers 429 itself in the meantime,
// so no sync, cron or screen asks again while Intervals.icu refuses. The pause
// is kept in this isolate and in the Cache API (free, no D1 rows), keyed by
// user. Other hosts pass straight through, so a fetch shared with Google
// Health can use it too.
const DEFAULT_WAIT_MS = 15 * 60 * 1000;
const MAX_WAIT_MS = 6 * 60 * 60 * 1000;
const paused = new Map();

// How long Retry-After asks to wait: seconds or an HTTP date.
export function retryAfterMs(value, now = Date.now()) {
  const text = String(value ?? "").trim();
  let wait = /^\d+$/.test(text) ? Number(text) * 1000 : text ? Date.parse(text) - now : NaN;
  if (!Number.isFinite(wait) || wait <= 0) wait = DEFAULT_WAIT_MS;
  return Math.min(wait, MAX_WAIT_MS);
}

const userKey = env => encodeURIComponent((env?.ENVIRONMENT || "production") + ":" + (env?.USER_DATA_SHARD || "legacy")) + "/" + encodeURIComponent(String(env?.USER_ID ?? "none"));
const cacheKey = key => "https://cache.internal/intervals-backoff/" + key;
const tooMany = until => new Response(JSON.stringify({ error: "Intervals.icu asked Aurin to wait (HTTP 429)" }), {
  status: 429, headers: { "Content-Type": "application/json", "Retry-After": String(Math.max(1, Math.ceil((until - Date.now()) / 1000))) }
});

async function pausedUntil(key, store, now) {
  let until = paused.get(key) || 0;
  if (until <= now && store) {
    const hit = await store.match(cacheKey(key)).catch(() => null);
    until = Number(hit ? await hit.text().catch(() => 0) : 0) || 0;
    if (until > now) paused.set(key, until);
  }
  return until > now ? until : 0;
}

export function intervalsFetch(env, base = fetch, { store = globalThis.caches?.default, now = () => Date.now() } = {}) {
  const key = userKey(env);
  return async (input, init = {}) => {
    const url = typeof input === "string" ? input : input?.url;
    let host = "";
    try { host = new URL(String(url)).hostname; } catch { /* not a URL: passes through */ }
    if (host !== "intervals.icu") return base(input, init);
    const until = await pausedUntil(key, store, now());
    if (until) return tooMany(until);
    const response = await base(input, init);
    if (response.status === 429) {
      const next = now() + retryAfterMs(response.headers.get("Retry-After"), now());
      paused.set(key, next);
      console.error("Intervals.icu answered 429; pausing its requests until", new Date(next).toISOString());
      if (store) await store.put(cacheKey(key), new Response(String(next), { headers: { "Cache-Control": "max-age=" + Math.ceil((next - now()) / 1000) } })).catch(() => {});
    }
    return response;
  };
}

// Whether Intervals.icu asked to wait for this user: the retry cron of
// sync-destinations.js leaves its sends alone instead of using up their attempts.
export async function intervalsPaused(env, { store = globalThis.caches?.default, now = Date.now() } = {}) {
  return Boolean(await pausedUntil(userKey(env), store, now));
}

// For tests: forget the pauses of this isolate.
export function clearIntervalsBackoff() { paused.clear(); }
