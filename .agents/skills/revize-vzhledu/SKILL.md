---
name: revize-vzhledu
description: Thorough review of how the Aurin iPhone app and the website look (every screen, light and dark, against the app's design rules, the approved concepts and Apple's guidelines), from CI screenshots, the SwiftUI code and staging. Use when the owner asks for a design or look review, or "revize vzhledu". Reports only real visual bugs and inconsistencies as numbered findings in Czech.
---

# Look review

First read and follow `docs/test-runs.md`. Then work as the iOS designer (`.claude/agents/ios-designer.md`)
and look at every screen also as a first-time customer (customer check in `.claude/agents/qa-tester.md`).
The bar is a first-party Apple app or the best health apps (Bevel, WHOOP, Oura).

## 1. Get the screens
- App: the newest successful `ios-native` workflow run on `redesign` (or the branch or pull request the
  owner named) uploads the artifact `Aurin-screens` (the smoke walk and the website scenes, light and dark).
  Download it with the GitHub CLI or the GitHub connection
  (`gh run list --workflow ios-native.yml --branch redesign`, then `gh run download <id> -n Aurin-screens`).
  If you cannot, ask the owner once to upload the zip. Write the run and commit into the report.
- Website: open `https://staging.aurin.health` pages in the browser in light and dark mode, phone width
  (390 px) and desktop.
- Approved concepts: only those the owner links or uploads (Drive). Without them, judge by the rules below.

## 2. App rules (every screen)
- Sport order Ride, Run, Swim, Gym everywhere. Sport colours: Ride 7657D6/B7A0F5, Run C8600A/FF9238,
  Swim 0B7FAB/5CC8E8, Gym 1F6B52/8FE6C4 (light/dark). Tab tints: Today green, Training amber, Food rose,
  Health indigo.
- Coach button top right on every screen (not Settings, Weather, add flows). Coach cards: serif, key sentence
  in green italic, at most 2 sentences; one coach card in Today.
- Durations "4 h 23 min"; a number never wraps away from its unit; numbers follow the phone's region.
- Side margin 20 pt; tap targets at least 44 pt; set table numbers 17 pt; Pro marked with gold dots.
- No "·" separators, no decorative icons, no "Updated hh:mm", no three-dot menus (except the live workout).
- English UI texts; no diagnosis or illness hints (MDR); estimates labelled.
- Fonts and components from `ios-native/Aurin/Design/` (`Components.swift`, `Format.swift`); a screen that
  builds its own variant of a shared component is a finding.

## 3. Apple and accessibility
Hierarchy (what is seen first and is it the most important), Liquid Glass and system components, dark mode
(no light-only colours, enough contrast: compute it, WCAG AA 4.5:1 for text), Dynamic Type (fixed frames
that clip, text that truncates), VoiceOver labels on icons and charts (read the SwiftUI code), Reduce Motion,
empty, loading, error and offline states, long Czech or English texts.

## 4. Layout (Gestalt)
On every screen check by name: proximity (a label sits nearer its own value than the next row; groups have
more space between them than inside them), similarity (the same kind of element looks the same, different
kinds don't look alike), alignment and continuity (shared left edges, numbers lined up), common region and
closure (one card holds one topic, nothing floats between two groups), figure and ground (the main number
or action stands out, light and dark). Name the principle in the finding. It is a finding only when a user
could read the screen wrong (e.g. two unrelated items look grouped); not a reason to restyle the app.

## 5. Consistency
The same thing looks the same on every screen (cards, headers, buttons, charts, colours of one metric).
The website shows the current app (`docs/website-follows-app.md`) and follows `docs/design-web.md`.

## 6. Proof
Every finding names the screenshot file (or page and mode) and the SwiftUI `file:line` behind it. Put the
screenshots of the worst findings into the report. A taste preference without a broken rule, a clear
inconsistency or a customer question the screen cannot answer is not a finding.

## Report
Type `vzhled`. Group findings by screen (Today, Training, Food, Health, Nastavení, Kouč, Web) inside the
severity order. End with "Zaplatil bych" or "Nezaplatil bych" for the look as a whole, and why.
