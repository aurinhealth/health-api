---
name: release
description: Checklist for a TestFlight upload, a "Vydat" release and an App Store submission of Aurin, and for reading crash reports after each release. Use when a thread prepares or runs a release.
---

# Release checklist

The team releases on its own once the release is tested (owner decision 2026-12-20, no "vydej" needed). Details of the workflows: `docs/test-server-and-releases.md`.

## Before a release
1. List the pull requests in the release in Czech for the owner (title, what changes for a user), and check
   that what already worked still works (staging and the Grok simulator; the owner's phone only for Apple
   Health, the home widget and Watch).
2. A server change a TestFlight build needs: TestFlight builds talk to production, so the server part
   must be on main and deployed (Vydat) before testers can see it. A server change merged only into a
   feature branch (for example `redesign`) does nothing for testers until it is on main.
3. A new or renamed field in an API answer: an app version already in users' hands still works
   without it (optional, default). Raise `MIN_APP_API` only on the day the new App Store version goes out.
4. "What to Test": every `ios-native` pull request carries its `## TestFlight` section; `marketing`
   runs the plain-writing check on the text.
5. App Store submission: Review Notes, demo account and texts checked by `privacy-compliance`; no
   feature that only the reviewer's account unlocks (guideline 2.1). Every claim and number in the store texts and
   screenshots is proved as `docs/ai-team.md` says under "What we say about the app".

## Running Vydat
- Vydat needs a successful `ios-native` run for the build commit itself; a later fix commit cannot
  stand in. A stuck or cancelled macOS job: rerun that run.
- A merge to main during the wait cancels main's run; do not merge while a release waits.
- A pull request's TestFlight run waiting for approval blocks main uploads (same concurrency group).
- Vydat runs the server tests again with today's date: tests with fixed dates break; write them
  relative to now.
- The production deploy waits for the `production` environment approval. The releasing thread approves it in the
  owner's signed-in Chrome (run page → Review deployments → production → Approve and deploy); if Chrome is offline, the owner clicks.
- When the release holds a change to payments, accounts, users' data or migrations, the thread never approves it. The
  owner does it with one tap (owner decision 2026-12-22): send him the link to the run and one sentence on what changes.
- Do not leave a Vydat waiting for approval over Saturday night: it blocks the database backup.
- `close_testers` stays off while the owner tests a feature branch, so a main build does not land on
  top of his builds.

## After every release
1. Check that the build reached the right TestFlight groups (the job log says "Uploaded build").
2. Read crash and hang reports in App Store Connect (TestFlight → Crashes, and App Analytics →
   Crashes for the App Store version) through the owner's signed-in Chrome. A new crash goes to the
   thread that owns the screen, with the stack trace.
3. Check the Worker's errors in Cloudflare for the first hour after a production deploy.
4. Write a short note in the release thread: version, build, what went out, open risks.
