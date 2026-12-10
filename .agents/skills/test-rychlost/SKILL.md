---
name: test-rychlost
description: Thorough speed, smoothness and running-cost test of Aurin (server, website, iOS app) measured on staging.aurin.health or local only, never production, no load tests. Use when the owner asks for a speed, performance, smoothness or cost test, or "test rychlosti a plynulosti". Reports only real problems as numbered findings in Czech.
---

# Speed, smoothness and cost test

First read and follow `docs/test-runs.md`. Then work as the performance and cost engineer: read
`.claude/agents/performance-cost.md` and use its four-point checklist (one query per item, reading more
than is used, indexes, caching). Measured numbers beat estimates; label every estimate and show the
arithmetic. No load tests: a handful of requests per endpoint.

## 1. Server on staging (measure)
- Sign in with a `sample…@test.aurin.health` account (it has the sample athlete's data).
- For each screen call the app makes on open (`/app/api/me`, `today`, `athlete-state`, `training`,
  `food-today`, `week`, `connections`, and the coach and history calls the app uses; find them in
  `ios-native/Aurin/Data/`): 5 requests each, report the median time, response size and the
  `Server-Timing` numbers (queries, rows read). Note anything over 500 ms, over 100 kB, or reading
  thousands of rows for one screen.
- Count how many requests the app sends when it opens and when a tab opens (read the app code). Requests
  that could be one, or that repeat on every appear, are findings.

## 2. Server code (read)
- `src/entrypoint.js`, `src/routes-*.js`, `src/request-timing.js`, `src/api-cache.js`,
  `src/page-cache.js`, `src/user-data-shards.js`, `src/user-jobs-entrypoint.js`, `wrangler.jsonc` (crons),
  `migrations/` (indexes). Look for N+1 queries, awaits in a row that could run together, reads without
  a date bound or `LIMIT`, `SELECT *` on wide tables, writes that change nothing, crons that touch every
  user every time, caches without a clearing rule.
- AI calls: tokens per call and calls per user per day; a path that calls AI on every screen open.

## 3. Scale and money
- For what you found, estimate monthly use and cost at 100, 1,000 and 10,000 active users and say which
  Cloudflare limit is hit first. Take today's limits and prices from developers.cloudflare.com (Workers,
  D1, R2, KV) and the AI provider's pricing page; cite the page. Never quote prices from memory.

## 4. Website
- Pages of `https://staging.aurin.health` (home, the app overview, pricing or features, legal pages):
  run Lighthouse in mobile mode (`npx lighthouse <url> --only-categories=performance --form-factor=mobile`
  when Chrome is installed, otherwise measure with the browser agent: network panel, page weight, timing) and report LCP, CLS, TBT, total weight, the biggest images and fonts. Code in
  `src/site-pages.js` and `public/`.

## 5. App smoothness (iOS code, `ios-native/Aurin/`)
- Work on the main thread: network, JSON decoding, HealthKit queries or big sorting inside `@MainActor`
  code or SwiftUI `body`.
- SwiftUI: formatters or heavy computed values created in `body`, big `VStack`/`ForEach` where a lazy
  stack belongs, images not downsized, state changes that redraw a whole screen, animations on long
  lists, timers that never stop.
- Data: the same request sent from several screens, no cache between tab switches, refresh on every
  appear, HealthKit background delivery doing more than needed (battery).
- Say which problems only a phone can confirm (Instruments, a test on the device), and what to look at
  there. Apple Watch only if the owner asks.

## Report
Type `rychlost`. Each finding has a `Čísla:` line (measured or estimated, with the arithmetic). Under
"Co jsem zkoušel a drží" give the table of measured endpoints and what is already efficient.
