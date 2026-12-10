---
name: test-nove-funkce
description: Thorough test of new or changed features of Aurin (a pull request, a branch or everything merged since the last test) against what was intended, as a tester and a first-time customer, on staging or local only. Use when the owner asks to test new features, a new build, a pull request or "test nových funkcí". Reports only real bugs and unclear places as numbered findings in Czech.
---

# New features test

First read and follow `docs/test-runs.md`. Then work as the tester: read `.claude/agents/qa-tester.md`
(acceptance criteria, edge cases, customer check, customer verdict) and follow it.

## 1. What is new
- If the owner named a pull request, a branch or a feature, test exactly that.
- Otherwise take everything merged since the commit written in the earlier `nove-funkce` report the owner
  attached; with no earlier report, the last 14 days. Look at both `main` (server, website) and
  `redesign` (the app's new design, the TestFlight builds): `git log --merges --first-parent <from>..origin/<branch>`.
- Write the list of features at the top of the report, one line each with its pull request number.

## 2. What it should do
For each feature read its pull request (description, the `## TestFlight` section, linked concept or
mockup, comments) on GitHub and the changed code. Write 3–8 acceptance criteria per feature from that,
not from what the code happens to do.

## 3. Check each criterion
Mark each ✅ / ❌ / ⚠️ with evidence:
- Server and website: call it on staging with a test account (`sample…` with data and an empty one), or
  locally; check the answer itself (fields, numbers, language), not only the status code.
- App: follow each state through the SwiftUI code and strings in `ios-native/Aurin/` (English UI, Czech
  strings where they exist); look at the screenshots from the `ios-native` workflow run of that pull
  request when available. Say what only a phone test can confirm.
- Run `npm run check`, `npm run lint` (after `npm run lint:install`) and `npm test`; report real counts.

## 4. Edge cases (every feature)
New user without history; one data source only or none; source disconnected; data late or from
yesterday; midnight and time zones; Czech and English; long texts and Dynamic Type; offline; free vs Pro;
every sport where it applies, in the order Ride, Run, Swim, Gym. Does an older app version still work with
the new server (`MIN_APP_API`)?

## 5. Regressions and consistency
What else uses the changed code (search the callers)? Do the server, the app, the website and the coach
show the same value? Does the feature match `DESIGN.md` and the approved concept? Is there a test for the
important behaviour; can that test fail?

## 6. Customer check
As a paying customer who does not know Aurin: every question they would ask on the new screens
("What does this mean? What happens if I tap it?") that the app itself does not answer is a finding of
type srozumitelnost. End with "Zaplatil bych" or "Nezaplatil bych" and the reason.

## Report
Type `nove-funkce`. Add a table "Funkce × kritéria" with ✅/❌/⚠️ before the findings.
