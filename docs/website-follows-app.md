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
   English stays in public/site/app and each other locale gets a language subdirectory. The new homepage takes its
   own pictures from the same artifact (below). When the opening changed,
   run scripts/site-home-share.mjs public/site/ to regenerate og-en.jpg and og-cs.jpg and bump the share image version.
   Include localized Apple artwork when available. Run tests/site-pages.test.mjs before merging.
4. Check the deployed staging links and images in both appearances. A capture never publishes anything.

## The homepage (`src/site-home.js`)

The app shown as a product, approved on 2026-12-23 (`web-home` in aurin-domov `design/schvalene.md`). Live on
aurin.health since 1.1.1 is in the App Store; `NEW_HOME` in `src/site-pages.js` brings the former overview back. Words are in
`src/site-home-copy.js`, look and motion in `public/site/home/`. It has one look for light and dark mode.

- It tells the app's sample Thursday in numbers (sleep, the run, the calorie target, sets, bedtime). When
  `DemoData.swift` changes, change the words and take the screens again. It shows the app people can download now.
  The sample day has two sets of squats after two runs (#2033, release 1.1.3): until that reaches `main`, take the screens
  from a branch that has it.
- Its pictures are the app's own screens from the localized simulator workflow. `python3 scripts/site-home-pictures.py
  <unzipped-directory>` puts them into `public/site/home/app`. The coach's chat comes from
  `WebsiteViews.swift`; run the workflow with "views" to take only those. After a new coach screen check where its
  messages and buttons are (`CHAT` in `src/site-home.js`).
- After the opening the dial becomes the clock of the day and the phone shows the app in use, one scene an hour (`DAY` in
  `public/site/home/home.js`: what is tapped, what opens, how far it scrolls). `python3 scripts/site-home-reel.py
  <Aurin-localized> <Aurin-screens>` makes its pictures in `public/site/home/reel`; it prints the measures for `TALK` in
  `src/site-home.js`. Readiness, Sleep and Tonight scroll only in English, Czech has no scrolled captures yet. The day can
  be paused, and with reduced motion the hours change by scrolling.
- The phone stands still and nothing enters or leaves its screen (Apple's marketing guidelines); the hours are written beside it.
  The rest between two sets runs on the app's own picture with the app's own figures, the last five seconds in real time.
- The muscle figure can be turned and tapped. `public/site/home/figure/` has 72 turns, 5° apart: `s` is the light on white
  muscles, `i` says which muscle a point is (red = 12 × its place in the list in `home.js`, from 1), and `home.js` paints
  the colours. They are rendered from the licensed model, which never goes to the website or this repository.
  `node scripts/site-home-figure.mjs` makes the workouts behind it (`workouts.json`) with the app's own generator: run it
  again after a change of the generator, the exercise names or the recovery times. `still.webp` is the figure without WebGL.
- After a change of `home.css`, `home.js`, `still.css` (the page without JavaScript) or a picture raise `VERSION` in
  `src/site-home.js`.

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
