---
name: test-celek
description: Thorough whole-app test of Aurin as a new and as a long-term user: every screen and flow, consistency between app, server, coach and website, plus a short security and speed pass, on staging or local only. Use when the owner asks to test the whole app, before a release, or "test celku". Reports only real bugs and risks as numbered findings in Czech.
---

# Whole-app test

First read and follow `docs/test-runs.md`. This run looks at Aurin as one product. Work as the tester
(`.claude/agents/qa-tester.md`) and, for the final pass, as the critic (`.claude/agents/critic.md`).
For depth in one area the owner runs `test-bezpecnost`, `test-rychlost` or `test-nove-funkce`.

## 0. Sign in once (see "Sign-in budget" in `docs/test-runs.md`)
Open the sessions first, before any other staging call: A = `gemini01@test.aurin.health` (empty until used),
B = `sample01@test.aurin.health` with data, C = `sample02@test.aurin.health` (only for the cross-account
check in part 5). Keep the three session cookies and reuse them in parts 2 to 5, so the whole run needs
exactly three sign-ins. Part 2 includes the coach chat, adding a workout and food, and deleting account A
at its very end; part 3 includes B's coach chat. These steps are the core of the run: if the limit blocks
one, wait once as the rules say, then run that step locally (`docs/test-runs.md`), and say in the report
which steps ran locally. Never skip a step silently.

## 1. Suites
`npm ci`, `npm run check`, `npm run lint` (after `npm run lint:install`), `npm test`. Report the real
counts and every failure with its message. Look at the newest `ios-native` workflow run on `redesign`:
did the smoke test pass, and do its screenshots look right?

## 2. New user journey
With a new empty `…@test.aurin.health` account on staging, follow what the app does from the first start
(read `ios-native/Aurin/` and call the same endpoints): sign-in, onboarding, health permissions, goals and
sports, the paywall and the free state, the first Today, the first coach message, adding a workout, food,
settings, export (`GET /app/api/account/export`) and delete account (`POST /app/api/account/delete`, body `{"confirm":"SMAZAT"}`). Count the taps to the first useful result. Every dead end, wrong
number, empty screen with no explanation or text the user cannot understand is a finding.

## 3. Long-term user journey
With a `sample…@test.aurin.health` account (sample athlete with history): the tabs Today, Training,
Food and Health, Settings, and every screen behind it, the week plan, a workout swap, the coach chat (at most
10 AI calls in this run), history and trends, connections to data sources, Pro features.

## 4. Consistency (the whole picture)
- The same value (readiness, load, calories, sleep, a workout's duration) must be the same on every screen,
  in the coach's text, in widgets and on the website. Find where each is computed; two calculations of one
  value are a finding.
- Website follows the app (`docs/website-follows-app.md`): features, screenshots and claims on
  staging.aurin.health match the current app. Legal pages match what the app does with data.
- Rules from `CLAUDE.md` and `DESIGN.md`: English UI, sport order Ride, Run, Swim, Gym, durations like
  "4 h 23 min", coach in the top right, no diagnosis or illness hints in any text (MDR), estimates
  labelled.

## 5. Quick security and speed pass
- Security: with a second account, try to read the first account's data on 5 main endpoints; every
  `/app/api/*` refuses without a session; cookie flags and security headers on staging.
- Speed: median time and size of the 7 screen endpoints (`/app/api/me`, `today`, `athlete-state`,
  `training`, `food-today`, `week`, `connections`) and `Server-Timing` rows read.
Anything suspicious goes into the report with a note to run the full skill for that area.

## 6. Customer verdict
End the summary with "Zaplatil bych" or "Nezaplatil bych" (249 Kč a month) and the reason, as a person who
does not know Aurin.

## Report
Type `celek`. Group findings by area (Začátek, Today, Training, Food, Health, Nastavení, Kouč, Web,
Bezpečnost, Rychlost) inside the severity order, so the owner can hand each area to its own fix.
