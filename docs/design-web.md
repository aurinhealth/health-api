# Design of the website aurin.health

The direction shared with the app is in `DESIGN.md`; this file holds the website's own layout, values and components.

Direction: **Warm paper, calm data.** The website looks like the Aurin app sitting on a desk: the app's warm
paper and ink, Newsreader headlines, and the app's own screens as the main image. From the references we take
Apple's restraint (one idea per section, big short headlines, lots of air), Bevel's habit of lifting real
pieces of the app out beside the phone, and WHOOP's confidence with numbers.

Source of truth: the colours are the app's light palette (`ios-native/Shared/Palette.swift`), already in
`src/design-system.js` as CSS variables. The pages use those names, never raw hex values. When the app's
palette changes, change `design-system.js` and this file together.

## Principles

1. **The app is the picture.** Every chapter shows a real screen from CI (`public/site/app/`), without a drawn
   iPhone around it (Apple's marketing rules). No stock photos, no illustrations of people, no UI the app
   doesn't have. The muscles are the home page's one bigger animation: the app's 3D figure turns and names a muscle
   on a tap.
2. **One idea per section.** One eyebrow, one headline (a short sentence with a full stop), one line under it,
   one phone. The steps inside a section carry the detail.
3. **Colour means a part of the app.** The page itself is paper and ink, and green is the site's one accent:
   links, step numbers, focus, the coach's italic. Each chapter takes its app tab's tint (Today and the coach
   green, Training and the muscles amber, Food pink, Health indigo) for its glow and the small tag above its
   headline, as the tabs do in the app. Nowhere else on text.
4. **Warm, not clinical.** Paper instead of white, serif headlines, soft tinted glows. Never cold grey, never
   neon on black.
5. **Light and dark.** The site follows the phone's or computer's light or dark mode with the app's own two
   palettes, and has no switch of its own; each phone shows CI's screenshot in the same mode (see "Dark mode" below).
6. **The coach speaks like the app.** The coach's card beside the hero is the app's: Newsreader, the advice in
   green italic, at most two sentences.

## Colour

| Token | Value | Role |
|---|---|---|
| `--bg` | #F3EFE8 | Page background (the app's paper) |
| `--panel` | #FBFAF7 | Cards, the nav pill, the coach's card |
| `--panel2` | #EAE5DC | Recessed areas |
| `--text` | #1B1A17 | Headlines and body |
| `--sec` | #3B3832 | Secondary body text in long passages |
| `--muted` | #69665F | Sub-lines, captions, nav links (5.0:1 on paper, same as the app) |
| `--line` | rgba(27,26,23,.09) | Borders and dividers |
| `--track` | rgba(27,26,23,.12) | Hover fills, empty bars, close buttons |
| `--button` | #15140F | Primary button (the ink pill) |
| `--on-button` | #F3EFE8 | Text on the ink pill |
| `--primary` / `--green` | #1F6B52 | Links, focus ring, readiness |
| `--green-soft` | #D3EADF | Success fills (waitlist "done") |
| `--amber` | #96520F | Strain, gym and food numbers and text inside the app's screens and demos |
| `--amber-bar` | #C4782A | Strain bars, "recovering" muscles |
| `--indigo` | #4F46C8 | Sleep and the coach |
| `--rust` | #B4532F | Tired muscles, warnings (shapes and bars) |
| `--rust-ink` | #A3482A | Small rust text inside data, such as form errors (5.2:1 on paper) |
| `--red` (add) | #C2362B | Form errors and the red readiness zone (from `Palette.red`, `StatusHex.bad`; never rust next to amber) |
| `--protein` `--carbs` `--fat` | #2F7FD8, #D98A06, #7C5CE0 | Macros, only next to food data |
| `--logo-load` `--logo-recovery` | #F2B46B, #3FA383 | The Aurin mark, nothing else |
| `--sun` | #E09A55 | The rings and glow around the mark, the scanning beam, the progress pill's dot (`AurinMark.amber`) |
| `--glow-sunrise` `--glow-coach` | #F7DFC2, #E6E1F3 | The hero and final tint; the coach's part (`WelcomeGlow`) |
| `--metal` `--plate-25` `--plate-5` | #BDB7AC, #C98A7C, #AEB2B9 | The plate loader's bar and plates, with their `-line` outlines |
| `--sand` `--brown` | #D9BE94, #8A6D3B | The privacy lock's shackle (`WelcomeLock`), nothing else |
| `--glow-today` `-health` `-training` `-food` | #DCEBE2, #E3E6F3, #F4DEBE, #F2E4D0 | The soft glow behind each section's phone |

Each section sets two variables, `--tone` (the bar under its active step) and `--glow` (the tint behind the phone):
readiness, training and the coach are green on `glow-today`; each part's opening is tinted with its welcome page's glow (readiness `glow-today`, training `glow-training`, nutrition `glow-food`, sleep `glow-health`, coach `glow-coach`); sleep is indigo on `glow-health`; strain and the
gym are amber on `glow-training`; food is amber on `glow-food`; muscles are rust (`--rust-ink` for the eyebrow).

Contrast: body text is `--text`; small text is never lighter than `--muted`. `--amber-bar`, `--carbs`, the logo
colours and the glows are for shapes and bars, not for small text.

For a future dark band (for example the final call to action), the app's dark values are ready in
`Palette.swift` (palette A, 2026-11-26): background #1B1D20, sheet #202326, card #26292D, ink #ECEAE6, green #8FE6C4, amber #F2B46B, indigo #A5A1FF.

## Typography

- **One serif on the site: Newsreader 400** for h1, h2, step titles, the opener lines, the logo word and the
  footer line. Self-hosted (`/site/fonts/newsreader.woff2`), token `--serif`, fallback `"New York", Georgia, serif`.
  Letter-spacing -0.02em, line-height 1.02. Never bold: the serif carries the voice. The italic in the hero is
  Newsreader too.
- **Everything else:** the system face (`--sans`: `-apple-system, BlinkMacSystemFont, Inter, "Segoe UI",
  system-ui`), so the site reads like iOS. Weights 400 body, 500 links and nav, 600 buttons, numbers and h3, 700
  only for eyebrows.
- **Numbers:** system face, 600, letter-spacing -0.03em, `font-variant-numeric: tabular-nums`.

**The scale** (`--fs-*` in `design-system.js`). The site's own text uses these eight sizes and nothing else;
headlines grow fluidly with the window, but only between two neighbouring steps. `tests/design-tokens.test.mjs` checks it.

| Token | Size | Use |
|---|---|---|
| `--fs-12` | 12px | Eyebrows (700, 0.18em, uppercase), step numbers, footer headings and base line, flow labels |
| `--fs-14` | 14px | Nav links, tags, the line under the badge, small print, legends, footer links, legal small print |
| `--fs-17` | 17px | Body (site base), step text, buttons, FAQ answers |
| `--fs-20` | 20px | Ledes and section sub-lines (17 on phones), FAQ questions, service names, legal h2 |
| `--fs-28` | 28px | Step titles, the opener lines (20 on phones), the mid-page call, hero card numbers, the logo word |
| `--fs-44` | 44px | h2 on phones, the smallest hero headline, legal h1 |
| `--fs-64` | 64px | h2 on computers (`clamp(44, 5vw, 64)`), the part titles on phones |
| `--fs-88` | 88px | The hero headline (`clamp(44, 6.4vw, 88)`) and the part titles (`clamp(64, 7vw, 88)`) |

Body text never goes under 17px; anything under it is a label, not a paragraph. Text blocks stay under 640px
wide (60-70 characters). Headlines are one short sentence that ends with a full stop: "Know when to push." not
"Smart Strain Tracking".

## Spacing and layout

- Scale (4-based): 4, 8, 12, 16, 24, 32, 48, 64, 96, 128, 160.
- Content width 1160px (`.wrap`), side gutter 24px, 16px under 480px.
- Section padding 128-160px on computers, 80px on phones.
- Under 1000px (tablet) every grid becomes one column, the words above the screen, centred; under 700px
  (phone) the side gutter is 16px, the text left-aligned, and Health shows one screen.
- The page (the web concept Petr approved on 2026-11-24): the **hero** (the welcome's line "A coach that knows
  *how you slept.*" with the last words in green italic, one line, the official App Store badge, the Free and
  Pro line; Today on the right with the coach's card lifted over its foot), **Works with** (the watches and rings
  in one row: names, WHOOP and Ultrahuman as their own wordmarks, and how each connects), **How it works** in
  three numbered steps, then one **chapter** per tab of the app in its order: Today, the AI coach, Training,
  Muscles, Food, Health. Then **Private by default** (four promises from the privacy policy), five
  **questions**, the **end** and the footer.
- A chapter is the tag, a headline, one paragraph and an optional small print on one side, the screen with
  its glow on the other, sides alternating. Pro features and estimates are labelled in the small print; never a
  price (the App Store shows it per country) and never "unlimited" (the AI has caps).
- The three numbered steps of How it works are the only row of cards that look alike.

## Shape and depth

- **Corners** (`--r-*`): 8 (fields inside cards, small tiles), 12 (thumbnails),
  16 (bubbles, inner panels), 22 (the app's cards, glass cards, lifted app parts, big boxes:
  the panels, the muscle card, the Google Health disclosure), `--r-pill` (buttons, nav, chips, the kicker). The phone keeps its
  real 58px corner, thin bars 2px.
- **Two shadows**, warm (brown-tinted, never pure black):
  - `--shadow-card`: a card resting on the paper (a 1px `--line` ring and a hairline shadow). Panels, the Google Health disclosure.
  - `--shadow-float`: anything floating over the page: the nav, the progress pill, the hero's glass numbers, the
    the coach's card, the screens, the muscle bubble and card.
  - The phone keeps its own titanium shadow; the ink pill and glows are not shadows.
  - Two, not three: the paper, the card and the glow already make the layers, so a third shadow step would only
    blur the line between resting and floating. (Compared with August Health, Tines and Notion in October 2026.)
- Blur (glass) only on things that sit over moving content: the nav pill, the three hero cards, the muscle
  bubble. Nowhere else.
- Gradients only in these places: the sunrise behind the hero and the end, the parts' and sections' glows, the
  rings around the mark, and the phone's titanium edge. No gradient text, no purple-to-blue.

## Components

- **App Store badge:** Apple's official artwork, unchanged (`public/site/badges/`, black on light, white on
  dark), once on the page, in the hero.
- **Ink pill (`.btn`, `.nav-cta`):** "Get the app" to the App Store, in the nav and at the end, at least 44px.
- **Link:** `--primary-text`, underline on hover.
- **Nav:** a floating pill 12px from the top, sticky: the mark and the word Aurin in Newsreader, links to the
  five tabs in `--muted`, the ink pill on the right. Under 760px the links go.
- **Screen (`.phone`):** a CI screenshot without its status bar, 44px corners, a `--line` ring and the floating
  shadow, fading out at the foot.
- **Coach's card (hero):** `--panel`, radius 22, floating shadow, "Coach" with the mark, Newsreader 20px.
- **Tag:** a pill in the chapter's glow with its tint, 14px 600.
- **Questions:** question in Newsreader on the left, the answer on the right, readable without a tap.
- **Footer:** the wellness line (not a medical device, estimates), four groups (Aurin, Legal, Česky, Help),
  Apple's trademark line and the © line.
- **Legal pages (`.doc`):** one narrow column, h2 in the system face 20px 600.

## Imagery and icons

- **Screens:** English screenshots of the sample day, light and dark, taken by CI. When a screen changes in the app,
  take it again. The coach's card beside the hero follows the sample day (`DemoData.swift`, `DemoEnglish.swift`).
- **Muscles:** the 3D figure rendered ahead by `scripts/render-muscles-site.mjs`; the licensed model never
  ships to the site.
- **Logos of other services:** their official marks at their own colours, on a panel tile; never recoloured.
- **Icons:** one set (`src/icons.js`), 24px grid, 2px stroke, round caps, `currentColor`. No emoji.
- **Share image:** `public/site/og-en.jpg`, 1200×630, re-rendered whenever the hero changes.
- **Motion:** the phone stands still, because the
  [App Store Marketing Guidelines](https://developer.apple.com/app-store/marketing/guidelines/) forbid animating, tilting or
  cropping Apple product images; the app on its screen may run. The landscape, the light and the text around it move. With
  `prefers-reduced-motion` nothing moves, and without JavaScript everything is simply visible.

## The new homepage: one day with Aurin

Approved on 2026-12-22, on staging until `NEW_HOME` turns it on (`src/site-home.js`). Its look differs from the pages
above on purpose; the values live in `public/site/home/home.css`.

- **The day is the layout.** The sample Thursday from 7:02 to bedtime: the sky goes from dawn to night with the scroll and
  the hills are drawn from that day's data (sleep stages, the run, the sets). No cards, no chapter per tab.
- **What moves:** the sky and landscape, the muscle figure, the alarm the reader drags, and the app
  inside the still phone. Each moves with the scroll or a touch, never in a loop that asks for attention.
- **The meaning never rests on the landscape.** The week is the app's own Week plan screen: a drawn week with a line through
  seven days was turned down on 2026-12-22, because nobody understood it without captions.
- **Watches and rings** are plain names, without WHOOP and Ultrahuman wordmarks.
- Newsreader headlines, green or mint italic for the point of the sentence, as elsewhere on the site.

## Dark mode

On since 2026-10-29 (`DARK_SITE`). `darkTokens` in `src/design-system.js` is the app's dark palette for every
colour token (`Palette.swift`, `WelcomePages.swift`, `AurinMark.swift`, `PlateLoader.swift`; palette A since 2026-11-26: background #1B1D20,
sheet #202326, card #26292D, muted #B4B9B6, ink #ECEAE6, green #8FE6C4, amber #F2B46B, indigo #A5A1FF), under `prefers-color-scheme: dark`. The
shadows turn into light rings, since a shadow barely shows on the charcoal; the glows are the app's dark tints; the
ink pill turns light (`Palette.button`). Each phone becomes a `<picture>` whose dark source is the same screen
taken in dark mode.

When the screens change, take the dark ones again:

1. A run of `ios-native.yml` takes the website's shots again in dark mode (`site-dark/`, `smoke-dark/` in the
   Aurin-screens artifact; the app's own Vzhled setting, `-appearance dark`).
2. `node scripts/site-screens.mjs screens/` saves them beside the light ones as `public/site/app/*-dark.webp`.
3. `tests/design-tokens.test.mjs` fails while any screen lacks its dark file (`DARK_SITE` stays true).

Still light in dark mode: the share image and the overview images for Reddit and the App Store.

## Voice

Plain, second person, short sentences, no hype words ("revolutionary", "unlock", "supercharge"). Say what the
app does today and nothing it doesn't. Prices and availability exactly as in the app. Quotes and ratings only
when they are real.

No "·" middle-dot separators anywhere: app, web, images, video or posts. Put items apart with layout (spacing,
line breaks, separate labels), or write a comma or plain words when it reads as a sentence.
