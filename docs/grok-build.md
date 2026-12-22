# Grok Build (cloud Mac)

Only for Grok Build and for a thread that gives it a task. The rules for every agent are in `AGENTS.md`.

Grok Build cloud agents run the iOS app on a macOS VM (Xcode, iPhone simulator). They are for building and
testing; they change code, push or open a pull request only when the task asks for it (owner decision
2026-12-20, defaults: no automatic pull requests, no automatic CI fixes, branch prefix `grok/`).

- The usage is a weekly pool: one task stays under about 30 minutes; stop and report what is left rather
  than retry in a loop. Build once and reuse the build.
- Staging only: run `xcrun simctl spawn booted defaults write health.aurin.app serverChoice staging` before
  the first launch (Debug defaults to the live server) and check the Test server badge. Simulator in
  English, region en_US.
- Sign-in: existing accounts only (`sample01`, `sample02` with the sample athlete, `gemini01`–`gemini03`
  empty, all `@test.aurin.health`); staging creates no new accounts. The code comes from the secret
  `AURIN_STAGING_TEST_CODE`: type it from the variable, never print, log or screenshot it. Sign in once
  per run; entering the sixth digit submits the code, so do not tap Sign in after it.
- Known, not bugs: `WeekPlanTests.testSentences` fails in a day-first region; Today's sleep dial puts
  "min" on its own line by design.
- The answer: problems first (screen, what happened, screenshot), then what worked.
