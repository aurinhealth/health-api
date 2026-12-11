---
name: revize-kodu
description: Thorough code review of Aurin (server in src/, iOS app in ios-native/, migrations, CI) for correctness bugs, broken project rules and things that will break silently, on a pull request, a branch or the changes of the last days. Use when the owner asks for a code review or "revize kódu". Reports only real bugs and risks as numbered findings in Czech, no style nits.
---

# Code review

First read and follow `docs/test-runs.md` (read only: you report, you do not fix). Then read `CLAUDE.md`
("Writing code") and the area rules in `.claude/rules/`.

## 1. Scope
- The pull request, branch or area the owner named. Otherwise everything merged in the last 7 days on
  `main` and `redesign` (`git log --first-parent --since=7.days origin/<branch>`; review the combined diff).
- First find the branch the build or pull request comes from, and read that branch, never `main` by default:
  a pull request's base and head (`gh api repos/aurinhealth/health-api/pulls/<n>`); TestFlight 1.1.1 builds
  come from `redesign`, 1.1.x builds from `release-1.1.x`; the server on staging and live from `main`.
  `git fetch origin <branch>` and read `origin/<branch>`. A fix may be on one branch and not yet on another
  (TF 675: a review of `main` described app code that `redesign` had already fixed).
- Write the scope (branch, pull requests, commits, files) at the top of the report.
- Run `npm run check`, `npm run lint` (after `npm run lint:install`) and `npm test`; report real counts.
  Swift cannot be built here: say which findings need the `ios-native` CI or a device to confirm.

## 2. Correctness first (every changed function)
Read the whole function and its callers, not only the diff lines.
- Logic: wrong condition, off by one, wrong unit (kJ/kcal, m/km, s/min, W/kg), dates and time zones
  (user's local day vs UTC, midnight, daylight saving), rounding, division by zero, empty lists.
- Data: missing `await`, errors swallowed or turned into wrong defaults, null or missing fields from old
  rows and old app versions, SQL that reads or writes the wrong user's rows, migrations that lock or lose
  data, a server field renamed while the app still reads the old name (check `ios-native/Aurin/Data/`;
  `src/app-version.js` `MIN_APP_API`).
- Swift: work on the main thread, `@MainActor` and `Task` races, force unwraps on server data, state that is
  never reset, Czech and English strings out of step, `redesign` code dropped by a merge.
- Security in passing: a new route without the session or owner check, a user id taken from the request,
  user text going into HTML or SQL. Deep checks belong to `test-bezpecnost`.
- Speed in passing: a query per item in a loop, reads without a bound. Deep checks: `test-rychlost`.

## 3. What will break silently next time
A value or rule copied instead of shared (server and app, iPhone and Watch, Czech and English, app and
website), an `if` for one special value, a retry or sleep hiding a bug, a test that only repeats the
implementation or cannot fail, an important behaviour with no test. Name the one place it should live.

## 4. Proof
Every finding quotes the code (`file:line`) and shows the input that breaks it: a concrete value, a request
on staging or locally, or a small test you ran in a scratch folder outside the repository. A pattern you
dislike without a failing case is not a finding. Style, naming and formatting are never findings.

## Report
Type `kod`. Each finding also says which pull request or commit brought it, when you can tell.
