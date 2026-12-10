---
name: test-telefon
description: Test of the Aurin iPhone app on the owner's real iPhone through Tapwright (MCP), on the test server only: every screen, new features, a new user without Pro (onboarding, paywall, sandbox purchase), speed and smoothness. Works only where Tapwright runs (Antigravity on the owner's PC, not the cloud; or Claude Code through Remote Control). Use when the owner asks for a phone test or "test na telefonu".
---

# Phone test through Tapwright

First read and follow `docs/test-runs.md`. Work as the tester (`.claude/agents/qa-tester.md`) and, for the
look, as the iOS designer (`.claude/agents/ios-designer.md`). Aurin from TestFlight is the app
`health.aurin.app`.

## 0. Can it run here?
- The Tapwright tools (`look`, `tap`, `open_app`, …) must be available. In the Antigravity cloud they are
  not: say so in one line and stop. On the PC, add the MCP server once (Agent panel → MCP Servers → Manage
  MCP Servers → View raw config): `"tapwright": {"command": "<venv>\\Scripts\\tapwright.exe", "args": ["mcp"]}`
  with the owner's Tapwright venv (`%USERPROFILE%\tapwright-venv`).
- The phone is connected by USB and unlocked, Auto-Lock is Never. If `look` fails, ask the owner once to
  unlock the phone and check the cable, then try again.

## 1. Safety (stop if any of these fails)
- **Test server only.** Open Aurin → Settings → Testing → Server: it must say the test server. After a
  sign-out the sign-in screen must show the "Test server" badge. If you ever see the live server, stop at
  once and change nothing. A TestFlight build talks to the live server by default.
- Accounts: only `…@test.aurin.health` test accounts (`sample…` has the sample athlete) and the owner's own
  account on the test server, read only for looks. The owner types the test code in the chat; never store it.
- Face ID, the phone passcode, Apple ID and sandbox purchase sheets: the owner does them. Ask in one line
  when you reach one and wait.
- Never: production, purchases outside the sandbox, deleting anything except a test account you created,
  the owner's passwords, connecting WHOOP or Ultrahuman, writing to Intervals.icu, Wahoo or Google with real
  accounts, other apps on the phone. Keep "Aurin sends to Apple Health" off on the test server. A live gym
  workout saves a real workout to Apple Health: discard it at the end.
- `explore` never on the coach or food photo screens (it would spend AI money). AI budget per day: at most
  12 coach messages and 3 food photos, 30 s between coach messages.
- The full-screen "Toolbar" element (not accessible) is iOS 27's toolbar layer, not a bug; tap by element.

## 2. What to test
Take the part the owner named; with none, do A, then B for anything new, then C and D.
- **A. Every screen.** Each tab (Today, Training, Food, Health) and every screen behind it, Settings and the
  coach: `look` with a screenshot, every button once (except Delete, Send, Pay), back and forward, a second
  open. Repeat the main screens in dark mode, with `open_app` `text_size` large, and in Czech
  (`language: cs`). Use `ux_check` and `audit` (accessibility) on each tab. Compare each screen with the
  approved concept when the owner linked one.
- **B. New features.** The "What to Test" notes of the build (TestFlight) and the `## TestFlight` sections
  of its pull requests: turn them into steps, check each ✅/❌/⚠️ (⚠️ when an AI limit blocks it).
- **C. New user without Pro.** A fresh `…@test.aurin.health` account: sign-in, onboarding, permissions,
  goals, the paywall, a sandbox purchase (the owner confirms), the change into Aurin Pro with its
  transitions and animations, then the first Today and the first coach message. Count the taps.
- **D. Speed and smoothness.** `performance` and `filmstrip` for the app start, each tab switch and a long
  scroll (Training history, Food); report start time, frozen frames and stutters with numbers.
  `network 3g` once for the main screens (loading and error states). `crash` and `logs` after each part.

## 3. Findings
Every finding has a screenshot (or filmstrip) and the steps; use `bug_report` for crashes. Before the report,
repeat each finding once to be sure it is not a one-off (say "1 z 2" if it happened only once).
Report as in `docs/test-runs.md`, type `telefon`, with the build number from the Settings footer.

## 4. End
Close Aurin, remind the owner in one line to switch the server back to live, set Auto-Lock back and
delete the test workout in Apple Health if one was saved.
