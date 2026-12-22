---
name: "aurin-design-review"
description: "Use before any Aurin mockup, screen design or UI change reaches the owner: one whole-picture review (real app code, App Store, domain expert, customer, data consistency) plus Sonnet check."
---

# Aurin design review (whole picture)

Goal: The owner and outside models (Gemini) find nothing the team should have found. Every reviewer looks at the WHOLE thing, not only its own silo.

## 1. Prepare one shared brief
Write one brief file used by every reviewer:
- What the feature does, what is first release vs later, what is placeholder on purpose.
- Paths to ALL rendered screens plus a real current-app screenshot.
- The relevant decisions from project memory (design rules, accuracy gates, Pro marking, privacy promises).
- The same three-angle questions for everyone:
  A. App Store: 1.4.1, 2.1(a) placeholders / "coming soon", 2.5, 3.1.x paywall, 5.1.1 purpose strings, 5.1.2(i) third-party AI named, 5.1.3.
  B. Design: compared with the REAL app code in ios-native (how the same pattern opens today: sheet vs push, button colours, Pro marking), HIG, 44 pt, VoiceOver, Dynamic Type, Czech string length.
  C. Function: would a real user of this sport use it in real conditions (e.g. under a bar, in rest), every flow end to end, every screen incl. sheets and error states.
  D. Data: every number and text consistent across all screens; our own numbers consistent with our own decisions (e.g. precision vs accuracy gate).

## 2. Run reviewers in parallel (read-only)
- ios-designer: must read ios-native code for each pattern it judges.
- privacy-compliance: App Store + privacy on every screen.
- The domain role for the feature (strength-coach, running-coach, sports-nutritionist, sleep-scientist, physiotherapist ...).
- qa-tester: first-time customer + data plausibility.
- critic: weak spots, cheaper alternative.
- One fresh-eyes general agent that gets ONLY the screens and the three-angle questions, no rules, no history (simulates an outside model).

## 3. Sonnet sanity check
Give a Sonnet agent only the claims + evidence paths. Only agreed points count. Disagreements go to the owner labelled "Neshoda".

## 4. Fix, then one final pass
Fix all confirmed points, re-render, final ios-designer pass for blockers only.

## 5. Report to the owner (Czech)
What changed, what was rejected and why, what remains for the build. Never send before steps 1-4 are done.