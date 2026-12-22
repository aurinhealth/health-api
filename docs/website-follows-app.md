# The website follows the app (details)

Short rule in `.claude/rules/website.md`. This file holds the how-to.

The public overview on aurin.health (`overviewPage` in `src/site-pages.js`) describes what the
iPhone app (`ios-native/`) does today. The "Website copy" workflow (`.github/workflows/site-copy.yml`)
flags app pull requests that leave the overview untouched.

## Localized screens and link previews

A language is ready when the app, its sample data and the website agree. Never fill gaps with screenshots
from another language. Review each translation as a whole in the customer's own words, including the coach,
controls, dates, units and narrow mobile line breaks. Keep feature names and the example values consistent.
Use the [editing checklist](https://humanizeai.com/blog/wikipedias-signs-of-ai-writing-list-plus-a-prompt-you-can-turn-into-a-skill/)
as guidance, applying judgment in each language.

1. Once the app supports the language, add its locale to `scripts/site-locales/locales.txt` and the matching
   overview. The localized screens workflow runs on changes to its capture scripts or by hand in Actions
   (Localized website screens → Run workflow). It builds the app once on a simulator without signing.
2. Download Aurin-localized. Inspect the contact sheets for both themes. Check the actual language,
   dates, workouts, sleep need, food total, units, truncation, popups and missing content. The originals
   directory keeps full 1206 × 2622 PNGs for App Store artwork. Only demo data belongs here.
3. Run `node scripts/site-import-locales.mjs <unzipped-directory>` to check and copy all WebP pairs.
   English stays in public/site/app and each other locale gets a language subdirectory. The new homepage keeps its
   own pictures in public/site/home/app; `node scripts/site-import-locales.mjs <dir> home` imports only those. Run scripts/render-overview.mjs
   to regenerate og-en.jpg and og-cs.jpg, copy these to public/site and bump the share image version.
   Include localized Apple artwork when available. Run tests/site-pages.test.mjs before merging.
4. Check the deployed staging links and images in both appearances. A capture never publishes anything.

## The new homepage (`src/site-home.js`)

One day with Aurin, approved on 2026-12-22 (`web-home` in aurin-domov `design/schvalene.md`). Staging shows it;
aurin.health keeps today's overview until `NEW_HOME` in `src/site-pages.js` is on. Words are in
`src/site-home-copy.js`, look and motion in `public/site/home/`.

- It tells the app's sample Thursday in numbers (sleep, the run, the calorie target, sets, bedtime). When
  `DemoData.swift` changes, change the words, the drawn night and line in `home.js`, and take the screens again.
- The same localized simulator workflow takes its screens (`testDay`): Today, sleep, Week plan, bedtime, and a real set of
  squats with the whole rest, one picture every ten seconds. Never write a number over the workout's screens.
- The muscle figure's 72 frames are in `public/site/home/muscles/`, the map of taps in `public/site/muscles/ids.png`.
- After a change of `home.css` or `home.js` raise `VERSION` in `src/site-home.js`.

## Overview sections and phones

- Each chapter matches the app. Use the localized simulator workflow above for the six overview screens.
  The older scripts/site-screens.mjs imports the larger English promotional set from Aurin-screens.
- The App Store screenshots (6.3" 1206×2622, 6.9" 1320×2868; the app is iPhone only) can use the same localized
  shots, plus the smoke test's `dnes-*` (Today down to the day's timeline), `trenink-*` (Training down to the
  coach's card) and `kouc-odpoved` (the coach answering).
- The Apple Watch app is not on the site while it is not in the App Store.
- The muscles show the app's 3D figure, rendered ahead by `scripts/render-muscles-site.mjs` (the licensed
  model never goes on the website). When a screen they show changes, take them again.
- The coach's card beside the hero phone follows the sample day (`HERO_COACH`, `DemoEnglish.swift`, `tests/site-pages.test.mjs`).
- After changing the hero, render the localized share images (1200×630) again.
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
