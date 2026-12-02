import test from "node:test";
import assert from "node:assert/strict";
import { intervalsFetch, retryAfterMs, clearIntervalsBackoff } from "../src/intervals-backoff.js";

function fakeStore() {
  const map = new Map();
  return { map, match: async key => (map.has(key) ? new Response(map.get(key)) : undefined), put: async (key, response) => { map.set(key, await response.text()); } };
}

test("Retry-After in seconds or as a date, 15 minutes without it, at most 6 hours", () => {
  const now = Date.parse("2026-12-02T08:00:00Z");
  assert.equal(retryAfterMs("120", now), 120000);
  assert.equal(retryAfterMs("Wed, 02 Dec 2026 08:10:00 GMT", now), 600000);
  assert.equal(retryAfterMs(null, now), 15 * 60000);
  assert.equal(retryAfterMs("0", now), 15 * 60000);
  assert.equal(retryAfterMs("999999", now), 6 * 3600000);
});

test("after a 429 Intervals.icu is not asked again until Retry-After, other hosts and users go on", async () => {
  clearIntervalsBackoff();
  let now = Date.parse("2026-12-02T08:00:00Z"), status = 429;
  const calls = [], store = fakeStore();
  const base = async url => { calls.push(String(url)); return new Response("{}", { status, headers: status === 429 ? { "Retry-After": "60" } : {} }); };
  const env = { USER_ID: 3 };
  const get = intervalsFetch(env, base, { store, now: () => now });
  assert.equal((await get("https://intervals.icu/api/v1/athlete/0")).status, 429);
  status = 200;
  const waiting = await get("https://intervals.icu/api/v1/athlete/0/wellness", { method: "PUT" });
  assert.equal(waiting.status, 429);
  assert.ok(Number(waiting.headers.get("Retry-After")) >= 1);
  assert.equal(calls.length, 1);
  assert.equal((await get("https://health.googleapis.com/v4/x")).status, 200);
  assert.equal((await intervalsFetch({ USER_ID: 4 }, base, { store, now: () => now })("https://intervals.icu/api/v1/athlete/0")).status, 200);
  // Another isolate finds the pause in the cache.
  clearIntervalsBackoff();
  assert.equal((await intervalsFetch(env, base, { store, now: () => now })("https://intervals.icu/api/v1/athlete/0")).status, 429);
  now += 61000;
  assert.equal((await get("https://intervals.icu/api/v1/athlete/0")).status, 200);
  clearIntervalsBackoff();
});

test("the retry cron can see that Intervals.icu asked to wait", async () => {
  clearIntervalsBackoff();
  const { intervalsPaused } = await import("../src/intervals-backoff.js");
  const store = fakeStore(), now = Date.parse("2026-12-02T08:00:00Z"), env = { USER_ID: 9 };
  assert.equal(await intervalsPaused(env, { store, now }), false);
  await intervalsFetch(env, async () => new Response("{}", { status: 429 }), { store, now: () => now })("https://intervals.icu/api/v1/athlete/0");
  assert.equal(await intervalsPaused(env, { store, now }), true);
  assert.equal(await intervalsPaused(env, { store, now: now + 16 * 60000 }), false);
  clearIntervalsBackoff();
});
