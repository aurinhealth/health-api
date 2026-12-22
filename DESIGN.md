# DESIGN.md: how Aurin looks, moves and decides

Read this before any screen, mockup, feature or animation. Sections 1 to 3 and 7 also apply to the website;
its layout, values and components are in `docs/design-web.md`.

**When sources disagree:** the approved screen decides how an existing screen looks. The code decides how it
is built and holds the exact colours and fonts (`ios-native/Shared/Palette.swift`,
`ios-native/Aurin/Design/Typography.swift`). This file guides what is new. If they contradict each other in the
part you are changing, say so before you change it.

Reuse the shared parts in `ios-native/Aurin/Design/` (Components, SheetFrame, CoachEntry, Format) before you make a
new one. Older screens may break a rule below (11 pt labels, three-dot menus): fix it only in the part you are
changing and mention the rest.

## 1. Direction

**As simple as Apple, with Aurin's own face.** Someone who opens a screen for the first time knows within
three seconds what it says and what they can do.

From Apple we take the discipline: one purpose per screen, plain words, system controls, motion that explains.
We do not take its look, and we do not take the look of WHOOP or Bevel.

Aurin's own face:

| Element | Use it like this |
|---|---|
| Landscape and light | Main tabs: warm paper with soft hills and a low sun, tinted per tab (Food without pink). Workout: mint silk waves. Take the background from the approved screen; never invent a gradient or use stock hills. Sheets and dense lists stay quiet. |
| Type | Instrument Serif: titles and big numbers on the main tabs, the one big value in a value sheet, the coach's words. The coach's key sentence is green italic. Bold SF Pro: titles inside a task (workout, edit, forms). An exercise name is always shown whole on at most two lines: 32 pt on one line, otherwise 26 pt, only the longest go down to 20. SF Pro: all other text; digits in the set table and countdowns are tabular (`Typo.tabular`). Mockups may show New York or Georgia; the app always has Instrument Serif, the website Newsreader. |
| Coach orb | The amber and green pair of balls from Today, the same one everywhere, the workout included. Top right, where the approved screen of that area has it. |
| Countable rings | One segment = one thing the person repeats and ticks off (a set, a 100 m repeat). With nothing to count, no ring: a plain row. The dials Today and Health already have stay. |
| Real objects | Plates, bars, machines, muscles, drink figures. Use the finished renders, do not draw your own. Only where they react to a value or help the person do the thing. |

**Restraint.** Decide what is seen first, second and third, and check that the picture follows it. The coach, the
main value, an illustration and the button never compete. Group with spacing and alignment before you add a card.
No cards inside cards, no decorative badges, borders, shadows or gradients.

Calm in the morning, focused in a workout, proud after it.

## 2. Approved screens are fixed

`design/schvalene.md` in the private repository `aurin-domov` lists every approved screen: exact file, picture
and what it is the reference for. Read it first. No access: ask, do not guess.

**Changing an approved screen**

1. Start from the approved file or code itself. Never rebuild the screen from memory or from this document.
2. Before drawing, name the area you may change. Everything else stays: layout, type, colours, header, spacing,
   position of buttons.
3. Afterwards compare both at the same size, appearance and data. List every difference and take back each one
   nobody asked for.
4. An idea that changes more goes to the owner separately as Now vs New. Once he approves it, it replaces the file in the list.
   Until then nobody redraws the screen: not to match this file, another tab or a reviewer's note.
5. A brief carries the picture itself (approved screen, sketch, screenshot), not a description of it. With more
   pictures ask also what in them does not match.

**Drawing a new screen**

Pick the closest approved screen by area and by task, and take from it the header, background, type, rows,
cards, controls and margins. Leave out the parts that do not fit the content (a swim has no muscle picture) and let the
content take their place, not an empty gap. Name anything that has no approved example and say why it is needed.

## 3. Should this feature exist?

Answer in one line each before drawing. A small option in an existing screen needs only 1 to 3.

1. **When:** a real moment ("between sets, one hand free, 90 seconds").
2. **What the person does differently** after seeing it.
3. **What in Aurin already does it.** Extend that first. One setting lives in one place.
4. **What we remove or hide** to make room.
5. **Who it fails:** no watch, no plan, beginner, no data yet, one sport only, large text, no Pro.
6. **How the best three solve it.** Real screens of competitors and of one app from another field. Never say you
   studied a screen you have not seen.

If the current state is good, or the request would make things worse, say it with the reason and propose the
better way before you draw.

**How big a change to propose.** As big as the problem needs (owner's decision, 22 December 2026). When a small fix would
only patch it, propose the bold version: another layout, two screens merged, a screen removed, a new way to control it.
Do not trim an idea in advance because it changes a lot. Say what gets better for the person, what it costs and what
could go wrong; if a small fix also works, show both and recommend one. When the current state is good, a small change or
none is still the right answer. A bold idea for an approved screen goes to the owner as Now vs New (section 2) and
the screen stays as it is until he says yes.

**Learning from others.** When the owner points at a reference, write down what it shows, what it helps decide,
how it works and which details make it feel finished. Keep that depth and name anything you leave out. Build it
from Aurin's own elements and never copy a rival's recognisable composition, such as a home screen of three score
rings.

## 4. Designing a screen

1. Write the one sentence the screen says ("Eight exercises, 68 minutes").
2. Choose the form that makes it obvious. A list, a table or a standard chart can be the finished design if it is
   well made. A custom visual must make something quicker to understand or do; say what. A grey table of
   correct numbers has been rejected here before: it needs clear hierarchy, not decoration.
3. Then states, texts and values.

| Kind of screen | What leads |
|---|---|
| Overview | The current situation and the next useful step |
| List | Scanning and comparing; all items equal, none promoted to a big card |
| Detail | The answer to why the person opened it |
| Edit | The value, its control and the effect of the change, close together |
| Live workout | The current set and the next frequent action, reachable with a thumb |

**Rules you can check**

- At most one filled button. In a workout and before it, it sits at the bottom. A screen can do without one.
- Green filled button = starts or confirms a workout ("Start workout" also on Today, "Set done", "Done" in Edit exercises).
  Other main buttons use `Palette.button`, also "Open workout", which only opens the detail.
- Text at least 12 pt, tap targets 44 pt, side margin 20 pt, contrast 4.5:1. Rows grow with large text; scroll
  before you shrink or cut.
- A control sits next to what it changes: what opens information (Technique, History) above the table, what changes the
  table (sides, + Set) at the table. Do not pile everything into one bar.
- Say a fact once. Repeat it only where the unit or context would be lost: the ring says 65, its row says 65 kg.
  Never more than one line in a ring.
- Words a beginner knows: "Warm-up sets", not "Ramp-up". At most one explaining sentence per sheet.
- Text labels without decorative icons. Icons stay in the tab bar, for sports, and where the icon is the control.
- Colour means sport, tab or state, and never carries a state alone.
- Sport order Ride, Run, Swim, Gym.
- No "·", no emoji, no pink backgrounds or cards (Food included), no sync times such as "Updated 10:32". Say how old data is only when it would
  change what the person does.
- Three-dot menus only in the live workout.
- Durations "4 h 23 min". Health and body estimates are labelled. No hint of illness or diagnosis.
- Readiness words: the label by the number only describes the body: "within your usual range" (green), "partly below
  your usual range" (amber), "below your usual range" (red); never "normal", never the name of a colour. What to do
  today is a separate line, one key from `src/day-verdict.js`. Amber and red never say to keep the plan. Do not invent
  other wording.
- No full-screen spinner: show what we have, load the rest behind it. No data yet: one calm sentence and one action,
  never a row of zeros.
- Liquid Glass (the system material) only on controls and navigation. Content cards are solid or a quiet translucent fill.
- Dark keeps the same hierarchy with the dark values from Palette: the landscape at dusk, never pure black.
- Mockup numbers add up: rows match the total, durations match the clock, sets match the ring.

**System first.** Use Apple's control where one exists (menu, sheet, picker, tab bar, swipe). Build our own only
for rings, plates, muscles, landscape and the coach card.

**The coach** speaks when it helps to decide, understand a result or adjust a plan, and otherwise stays quiet. At most two
sentences: the action and the main reason, from data Aurin really has. "Keep 65 kg for the next set. You finished
the last one with one rep left." No generic praise. Never covers the current set.

| Yes | No | Why |
|---|---|---|
| Ring with "16", the row says "3 sets × 10 reps, 16 kg each" | "16 kg each" inside the ring | Nothing in the small circle is readable |
| Eight equal exercises, tap to edit | A big "First lift" card on top | People want the whole workout first |
| Tap the weight: the real bar with matching plates | A ruler to drag | The bar shows what to load |
| The rest grows out of the finished set and already shows the next one | A separate "Rest 1:30" line | Nothing jumps, nothing to look for |
| A new option placed into the approved Edit list | Edit redrawn with a new header and a moved Done | It was approved, and people would have to learn it again |

## 5. Motion

Motion shows where something came from, what changed or that it worked. Otherwise leave it out.

**Our windows open from where you tapped** and close back into it (owner's decision, 22 December 2026).

| The person taps | What opens | How |
|---|---|---|
| One of two (both sides or each) | Nothing opens: a switch with both words visible | Segmented `Picker` |
| One of three or more short choices (source, filter, RIR, pool length), or a choice hidden in a label (kg in a table header) | A menu at that spot | `Menu`, or `Picker` with `.pickerStyle(.menu)` |
| A value you type or build, a row to edit | A window or sheet, no taller than it needs | Grows from the tapped cell |
| A card with a detail | Full screen | Zoom from the card, back returns into it |
| A row with a little more to say | The row unfolds | Neighbours move away, nothing is covered |
| Something that cannot be undone, a payment | System confirmation or purchase sheet | System. What can be undone gets Undo, no question |

This is newer than the screens approved on 21 December: their look stays (apart from what `design/schvalene.md` lists as
decided later), only the way their windows open changes. The weight sheet keeps its place at three quarters of the screen
and grows from the tapped weight. Other existing windows change when their screen is being worked on, not all at once.

A plain sheet from the bottom is right when nothing was tapped (the app opened it) or the source is off screen.

In SwiftUI, iOS 18 and later: `matchedTransitionSource(id:in:)` on the source,
`.navigationTransition(.zoom(sourceID:in:))` on the content. Older iOS keeps the same sheet or push with its default
transition. Test on a real iPhone, opening and closing by button and by drag: developers report the source disappearing
after a drag back and flicker with low sheets (Apple Developer Forums, threads 807208 and 788257). If it happens, keep the
system sheet and say so in the pull request; do not build your own transition.

The system times its own menus, sheets and gestures; do not override it. For our own motion:

| What | Length |
|---|---|
| Frequent: ticking a set, a press | up to 0.2 s, ease-out |
| Row unfolds, rest grows from a set | 0.3 to 0.4 s, spring without a visible bounce |
| Rare: workout starts, workout done, new best | up to 1.2 s, once |

- The next tap always works, also in the middle of an animation.
- The same thing moves the same way everywhere. Nothing loops except the drink figures' small idle.
- Numbers roll only when their value changed.
- Haptics for a confirmed set and, stronger, for the end of a rest. Do not double what a system control already does.
- Reduce Motion: no zoom, no large movement, no rolling numbers. A short fade or an instant change, with all
  information kept.

## 6. Making a mockup

1. Do sections 2 to 4 first; the written answers go with the mockup.
2. **Small change on an existing screen:** draw only that screen and the states it touches. Skip new references and the
   full set of days.
3. **New screen or interaction:** look at three or more real reference screens and name what you take from each.
4. Draw with the app's real English texts and believable numbers, iPhone size, light and dark. Clickable when motion
   matters.
5. For a new screen draw the other days too: nothing logged, no watch, no plan, rest day, over the target, large text.
6. Treat the finished version as a first draft. Look at it at real iPhone size next to the approved screen and next to
   your best reference. Write what is worse and fix it, on an
   approved screen only in the area you may change.
7. Have it reviewed by others, not by yourself in a role: a designer who reads the code, a first-time user, the
   expert for that sport and another company's model. They look for errors and propose better solutions. On an
   approved screen they report only differences and errors in safety, data or accessibility; ideas go on a separate list.
   Then go through the whole mockup once more, not only the reported places. Two rounds at most.
8. The owner gets only the finished result, in Czech: Now next to New, changes marked, one sentence why for each.

**Ready when** a person who never saw it says what the screen is for, it looks like the same app as the approved
screens, and you can name what it does as well as the best reference.

## 7. Website

Same face, own medium. The app is the picture, one idea per section, short headlines, a lot of space. Layout,
keyboard, hover and navigation follow web conventions, not iOS. See `docs/design-web.md`.

Motion: a section arrives once, gently, when the reader scrolls to it, and each page has at most one bigger animation (on
the home page the muscle figure). The phone itself stands still: Apple's marketing guidelines forbid animating, tilting or
cropping its product images, so only the text, the light and the landscape around it may move. Nothing loops or replays on the way back up. With
`prefers-reduced-motion` everything stands in place from the start, and the content never waits for a script.
