# Gemini in development and testing

Google's Gemini is a second, independent pair of eyes next to the Claude team (owner 2026-12-10). Its
findings are checked like any other: the `verifier` (Sonnet) confirms each one in the code before it is
fixed or reported; a finding it refutes gets a reply with the reason. When they disagree the point is
marked "Neshoda" with both views.
- **Every pull request:** the workflow `gemini-review.yml` (Google's run-gemini-cli, free AI Studio key in
  the secret `GEMINI_API_KEY`) reviews it when it opens or leaves draft and posts one comment (rules in
  `.gemini/styleguide.md`; a comment `/gemini review` runs it again after fixes). Google's Gemini Code
  Assist app for individuals was shut down in July 2026. No merge while a CRITICAL or HIGH comment is
  open: fix it, or answer under it why it is not a bug (verified). The result goes under "Code review" in
  the pull request, next to Claude's review.
  The workflow runs only while the repository variable `GEMINI_REVIEW` is `on`. Until the key's AI
  Studio project has credit (owner 2026-12-10), the thread pastes the diff into the Gemini app in the
  owner's Chrome instead, with the same rules, and puts the answer into the pull request.
- **A new feature or a fix in the app:** before the code is done, the thread opens Gemini (app, the
  model from `nastroje/modely.md` in `aurin-domov`, the owner's Google AI Pro) in the owner's Chrome and
  gives it only the request and the mockup, never the solution. Gemini writes edge-case scenarios and unit
  tests; the thread turns the useful ones into XCTests or node tests in the pull request. Text goes in as text (Drive links can hang).
- **Every TestFlight build:** Gemini gets the list of pull requests in it and writes 5 to 10 edge cases; the
  thread runs them in the Grok simulator (`docs/grok-build.md`) and puts only what it cannot check into "Co
  testovat". Gemini can also compare screenshots (CI artifact `Aurin-screens`) with the approved screen.
- **Test material:** Nano Banana makes meal photos with known grams to measure the food photo estimate
  after each prompt or model change; Veo in Flow makes My form videos with a known number of reps,
  camera angles and light. AI video is not exact biomechanics: depth and knee angle are calibrated on
  real video only.
- **Antigravity** reviews pull requests and runs the `/test-…` and `/revize-…` skills. It does not build features and
  makes no mockups (owner decisions 2026-12-13 and 2026-12-21). It cannot run the iOS simulator or XCTest on
  Windows; the app's tests run in CI on a Mac.
- When the owner's PC or Chrome is off, only the GitHub review runs. While that is off too, another
  agent that did not write the change reviews it; the pull request says so.
- **Data:** code only, the repository is public. Never users' health data (no consent names Google; the
  free quota forbids personal data). The owner's own data only in the Gemini app on his account (his
  choice) or once billing is on for the key; otherwise the sample day or synthetic data (owner
  2026-12-10, privacy-compliance check).
