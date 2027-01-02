# Who checks what

The thread owns its task and picks the help it needs. The roles in `.claude/agents/` read and report; they never
edit, commit or push. Codex and Antigravity read a role's file and review as that role. Grok does no reviews:
its weekly limit is for Mac work (`docs/grok-build.md`). The whole team runs only when the owner asks.

## How much checking

| What changes | Before it is merged or sent |
|---|---|
| Text, small fix, docs | `scripts/check.sh` and the Gemini review; when Gemini cannot run, another agent reviews it |
| Normal feature or server change | the row above, `verify`, one review by an agent that did not write it and gets only the request and the diff, the role from the table below |
| App feature or fix | the row above; before the code is done Gemini gets only the request and the mockup and writes edge cases |
| Payments, accounts, users' data, sign-in, migrations | the normal row plus `security-red-team` and `privacy-compliance` |
| New screen or mockup | side-by-side comparison with the approved screen it follows, then one parallel round: designer, Codex, Gemini and test users; one round of fixes, one quick check |
| Anything for the owner to decide, or for the App Store | one final check: `critic` plus the blind `verifier`, who gets only the findings and the evidence |

At most 3 rounds of rework, 2 for a mockup. What is still open goes to the owner marked "Neshoda" with both views.
"Neshoda" is never a permission to merge: an open CRITICAL or HIGH finding stops the change.

## What a reviewer may do

- Code: report only what changes behaviour (wrong result, crash, lost or leaked data, security, a missed part of the
  request), each with file, line and the case that breaks it. No style.
- A new design: errors, ideas and at least one bolder alternative. It may be a radical change when that makes the
  screen clearly better, not only small touches (owner 2026-12-22).
- An approved screen: only differences from the approved version, plus a security, data or accessibility bug. An
  idea for changing it, also a radical one, is a separate proposal (Now vs New) and never built into the screen.
- The author checks each finding against the evidence before fixing it. Agreement of several reviewers is not proof.

## Which role

Pick what the task needs, at most 3 roles; for a new screen or mockup the skill in the table below
names its own. Only the main thread starts them. Model and effort are in the role's file;
only the pentest before a release runs `security-red-team` at effort `max`.

| Change | Role |
|---|---|
| Server, sync, D1 | `data-engineer`, `performance-cost` (writes "Rychlost a náklady" in the pull request) |
| iPhone or Watch code | `ios-engineer`, `qa-tester` |
| Screen or flow | `ios-designer`, `qa-tester` as a first-time customer |
| Training, food, sleep, habits, injury | the matching coach or scientist; `health-scientist` for claims and MDR |
| Coach prompts | `ai-coach-engineer`, coach eval in 3 rounds |
| AI limits, paywall, prices | `monetization-analyst` |
| Legal texts, consents, subscriptions, AI disclosures, other companies' names | `privacy-compliance` |
| Social posts | `marketing`, `visual-designer`, `qa-tester` |
| App Store page, screenshots, website | `marketing`, `visual-designer`, `privacy-compliance` |
| Invoices, taxes | `finance-controller` |

Everything a customer will see gets the customer check of `qa-tester`. "Nezaplatil bych" sends the work back.

A failing test, a security hole, a breach of MDR or GDPR or unsafe training stops the change until it is fixed; the
owner's "ano" does not replace the fix. A user who costs more than they pay stops it until it is fixed or he decides.

## Checks that are easy to forget

- **Coach eval:** a prompt change never edits the eval's situations or expected answers, and the other way round. A new
  situation goes in its own pull request, merged first. A prompt fix never looks at the held-out answers (`isHoldout`).
  A failed safety check there is still a bug: it gets a general fix, not one written for that answer.
- **What we say about the app** (store page, website, ad, post, sample data): each claim and number is checked against
  the code or the running app of the version it describes, and the pull request or the thread names the file or screen
  that proves it. The sample day follows the planner's own rules (on 2026-12-29 it claimed a gym rule the app lacks).
- **Migrations** only add, run on staging and on every user database, and old rows still read.
- **New UI texts** are in English and Czech. Only one open thread changes `Localizable.strings`.
- **A bug that two fixes did not solve** first gets a test that shows it, then a stronger model.
- **Support e-mails, App Store reviews, testers' feedback:** the thread drafts, the owner sends. No diagnosis, no health
  promise, no other user's data. Health details from an e-mail are never copied anywhere.

## Which skill for which task

Open a skill only when the task is in its row, and only the one that fits. Never open one "to be safe", because every
opened skill stays in the context to the end. The skills from plugins exist only in Claude's threads.

| Task | Skill |
|---|---|
| Before every pull request | `verify` |
| TestFlight, Vydat, App Store | `release` |
| Test or review the owner asks for | the matching `test-…` or `revize-…` in `.agents/skills/` |
| Screen, mockup, look of the app | `aurin-design-review`; `liquid-glass` for bars, buttons and sheets of iOS 26 and 27 |
| Swift code | `swift-lsp`; `swift-focusengine-pro` only for focus and the Digital Crown |
| Website | `website-design` |
| Texts in the app | `ux-writing` from `design-skills` |
| Accessibility check | `accessibility-audit` from `design-skills` |
| Store texts, posts, campaigns | `marketing` |
| Server code, SQL, docs, small fixes | none |

## Credits

Ideas adapted from [phuryn/product-engineering](https://github.com/phuryn/product-engineering) (MIT, Pawel Huryn;
`privacy-compliance`, `performance-cost`, `.claude/settings.json`), [caldoai/skills](https://github.com/caldoai/skills)
(MIT; `critic`, `qa-tester`) and [Lawwe AI](https://lawve.ai) (`privacy-compliance`, licences in its file).
