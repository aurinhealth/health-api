# The website follows the app (details)

Short rule in `.claude/rules/website.md`. This file holds the how-to.

The public overview on aurin.health (`overviewPage` in `src/site-pages.js`) describes what the
iPhone app (`ios-native/`) does today. The "Website copy" workflow (`.github/workflows/site-copy.yml`)
flags app pull requests that leave the overview untouched.

## Overview sections and phones

- Each chapter of the overview matches a tab of the app (Today, the coach, Training, the muscles, Food, Health).
  Its screen is the app's own: the English screenshot of the sample day that CI takes (`ios-native.yml`:
  `screens/site/`, the smoke test's `smoke/4-…` walk and the coach's chat thread, in the Aurin-screens
  artifact), saved as `public/site/app/*.webp` without the status bar. `scripts/site-screens.mjs` turns the
  unzipped artifact into them; the same shots in dark mode become `*-dark.webp` for the site's dark look
  (`DARK_SITE`).
- The App Store screenshots (6.3" 1206×2622, 6.9" 1320×2868; the app is iPhone only) use the same English
  shots, plus the smoke test's `dnes-*` (Today down to the day's timeline), `trenink-*` (Training down to the
  coach's card) and `kouc-odpoved` (the coach answering).
- The Apple Watch app is not on the site while it is not in the App Store.
- The muscles show the app's 3D figure, rendered ahead by `scripts/render-muscles-site.mjs` (the licensed
  model never goes on the website). When a screen they show changes, take them again.
- The coach's card beside the hero phone follows the sample day (`HERO_COACH`, `DemoEnglish.swift`, `tests/site-pages.test.mjs`).
- After changing the hero, render the share image `public/site/og-en.jpg` (1200×630) again.
- Colours come from the light palette in `ios-native/Shared/Palette.swift`.
- The site shows only the sample day, never anyone's real data (the "From a real day" cards were dropped
  on 2026-10-29).

## Legal pages

- The privacy policy and the terms also have a Czech version (`/cs/privacy`, `/cs/terms`; the old
  `?lang=cs` redirects there; linked from the page and the footer) that says the same as the English one;
  change both together.
- The privacy, terms and support pages are legal texts that Google verification reads: change them only
  when the way data is handled changes.
- The Google Health disclosure stays word for word (`googleDisclosure` in `src/site-pages.js`,
  `tests/site-pages.test.mjs`) and names every optional Google permission the app asks for. It goes on
  the overview only while Google verifies the app (`GOOGLE_DISCLOSURE_ON_HOME`); verification was
  submitted on 2026-10-25.
