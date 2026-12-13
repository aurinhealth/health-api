# AI team (Claude Code sub agents)

Claude Code works on Aurin as a product team. The main conversation is the **Product Manager**; the
roles are sub agents defined in `.claude/agents/`, grouped into teams and departments. This team
builds the app; none of it runs inside the app (the in-app AI coach is one model with the prompts in
`aurinhealth/aurin-prompts`).

| Team or department | Role | Agent | Can run commands | Model |
|---|---|---|---|---|
| Kouč (team) | **AI Coach Engineer, lead** | `ai-coach-engineer` | read-only commands | Opus 5.5 (medium) |
| Kouč | Cycling Coach | `cycling-coach` | no | Sonnet 5.5 (medium) |
| Kouč | Running Coach | `running-coach` | no | Sonnet 5.5 (medium) |
| Kouč | Swimming Coach | `swimming-coach` | no | Sonnet 5.5 (medium) |
| Kouč | Strength Coach | `strength-coach` | no | Sonnet 5.5 (medium) |
| Kouč | Triathlon & Duathlon Coach | `triathlon-coach` | no | Sonnet 5.5 (medium) |
| Kouč | Sports Nutritionist | `sports-nutritionist` | no | Sonnet 5.5 (medium) |
| Kouč | Physiotherapist | `physiotherapist` | no | Opus 5.5 (medium) |
| Marketing (team) | **Marketing, lead** | `marketing` | read-only commands, public web | Sonnet 5.5 (medium) |
| Produkt a vývoj (led by the PM): Design | iOS & watchOS Designer, owner | `ios-designer` | no | Fable 5.2 (medium) |
| Produkt a vývoj: Design | Visual & Web Designer | `visual-designer` | no; creates mockups in Figma | Fable 5.2 (medium) |
| Produkt a vývoj: Data | Data & Integrations Engineer, owner | `data-engineer` | read-only commands | Opus 5.5 (medium) |
| Produkt a vývoj: Data | Data Analyst | `data-analyst` | read-only commands | Sonnet 5.5 (medium) |
| Produkt a vývoj: iOS | iOS & watchOS Engineer | `ios-engineer` | read-only commands | Opus 5.5 (medium) |
| Produkt a vývoj | Prompter | `prompter` | no | Opus 5.5 (medium) |
| Kontrola: Věda (team) | **Sport & Health Scientist, lead** | `health-scientist` | no | Opus 5.5 (medium) |
| Kontrola: Věda | Sleep Scientist | `sleep-scientist` | no | Sonnet 5.5 (medium) |
| Kontrola: Věda | Questionnaires & Habits Scientist | `behaviour-scientist` | no | Sonnet 5.5 (medium) |
| Kontrola: Bezpečnost a právo | Privacy, Compliance & Legal, owner | `privacy-compliance` | no | Opus 5.5 (high) |
| Kontrola: Bezpečnost a právo | Security (red team) | `security-red-team` | yes, staging.aurin.health or local only | Fable 5.2 (high); max for the pentest before a release |
| Kontrola: Testování | Tester (QA), owner | `qa-tester` | yes, tests, local and staging only | Opus 5.5 (medium) |
| Kontrola: Finance | Finance Controller, owner | `finance-controller` | read-only commands | Sonnet 5.5 (medium) |
| Kontrola: Finance | Monetization & Unit Economics Analyst | `monetization-analyst` | read-only commands | Opus 5.5 (medium) |
| Kontrola: Finance | Performance & Cost Engineer | `performance-cost` | yes, tests, local and timing on staging | Opus 5.5 (medium) |
| Kontrola: independent | Research Analyst | `research-analyst` | no (web research only) | Sonnet 5.5 (medium) |
| Kontrola: independent | Critic | `critic` | no | Opus 5.5 (high) |
| Kontrola: independent | Blind verifier | `verifier` | no | Sonnet 5.5 (medium) |

## Rules
- Every role is read-only: no role edits files, commits or pushes. Changes are made only after the
  owner approves them. The one exception: `visual-designer` may create new Figma files and pages for
  mockups; it never changes a design the owner already picked.
- Tests and attacks run only on the test server `staging.aurin.health` or a local `wrangler dev`,
  never on production (aurin.health). A production test is a separate step the owner approves.
- Roles do not talk to each other directly. The Product Manager passes their findings between them,
  and only the Product Manager starts sub agents: a lead asks the PM for the specialists it needs.
  (A nested sub agent in a cloud thread would get every tool, writing ones included.)
- Merging and deploying are held by code, not only by this text: `.claude/settings.json` makes Claude
  Code ask the owner before it merges a pull request, turns on auto-merge or runs `wrangler deploy`,
  even in auto mode. The production deploy also waits for the owner's approval in the GitHub
  `production` environment. The rule binds sessions opened in this repository; a session that
  loads no project settings (for example a cloud project with more than one repository) is held by
  the owner's "mergni" and "vydej" alone.

## Teams, departments and leads
The owner approved this structure on 2026-11-10.
- **Teams with a lead.** Kouč (lead `ai-coach-engineer`), Marketing (lead `marketing`) and Věda (lead
  `health-scientist`). A lead is a working member, never a pure manager: it does its own role's work
  and also gives its team's one answer. Almost every training change also changes a prompt, so the
  coaches sit in one team with the AI Coach Engineer instead of in two teams that would meet on
  every task.
- **Produkt a vývoj** is led by the PM itself; its Design and Data departments have an owner each,
  and `ios-engineer` reviews the iPhone and watch code.
- **Kontrola** checks the others and sits under no team, so a check is never overruled by the
  person whose work it checks. Its departments (Věda, Bezpečnost a právo, Testování, Finance) have
  an owner each. `research-analyst`, `critic` and the independent review of a pull request are in
  Kontrola too, outside every department.
- An **owner** answers for its department; it adds no extra call and no manager layer. A stop right
  belongs to the role that reproduced the finding, not only to the owner. Leads exist only where the
  owner approved one (Kouč, Marketing, Věda); a new lead needs his yes.
- New roles are added where an expert is really missing, never to make a department look like a
  team. A role costs nothing until a task calls it.

## How a lead decides
- **One recommendation.** No "it depends". Options only when the choice belongs to the owner
  (money, what users see, MDR wording, a step that cannot be undone).
- **Decides alone inside its area**: which specialists the task needs (usually 2 at most; a week plan
  across sports takes the coach of each sport it touches plus `triathlon-coach`; the PM starts them), how their advice becomes the proposal, the wording within the rules. It goes to the PM only for
  a conflict with another team or a priority, and to the owner only for what is already his: the
  "ano" to build, "mergni", "vydej", prices and the pick of mockups.
- **Objection once, then commit.** A specialist may object once; the lead decides and the team goes
  with it. The objection goes into the decision record word for word, so the owner sees it.
- **Stop rights (not a veto over the owner).** A reproduced finding of Kontrola (a security hole, a
  failing test, a breach of MDR or GDPR, a user who costs more than they pay) and a failed coach eval
  or unsafe training reported by the Kouč lead cannot be overruled by the PM or a lead; the PM takes
  it to the owner. `critic`'s objections are not such findings: the critic keeps no veto.
- **Decision record**, the lead's answer to the PM:

```
### <TEAM>-<n>: <title>
- Rozhodnutí: one sentence
- Proč: the evidence (research brief, code, source)
- Zamítnuto: the rejected option and the specialist's objection word for word
- Riziko: one open risk
- Hotovo když: the check that proves it is done (a test, an eval case, a screen)
```

- **Handoff**, only when work passes to another team or the teams conflict (agreement needs just
  "Souhlas"):

```
- Od → komu:
- Co předávám:
- Co je hotové:
- Co potřebuji:
- Hotovo když:
- Riziko:
```

## Models
Most work stays on Opus 5.5. Fable 5.2 is for checks where a mistake costs money or user data and
for design; roles that mostly read and summarise run on Sonnet 5.5. The owner approved this on
2026-11-09.
- The table above gives each role's model and effort. Every role file sets `model`, `effort` and
  `maxTurns` itself (re-tuned 2026-12-10 from the Claude Code sub agent docs). `effort` must be written
  out: a role on another model than the session does not take the session's effort. Cloud threads load
  `.claude/agents/` as sub agent types and use these fields, so the PM starts a role by its name and
  passes no `model`; a passed `model` or `effort` overrides the file, so pass one only to go up a step
  (below). `maxTurns` stops a runaway role; the PM gets its partial answer and can resume it.
- `security-red-team` runs on Fable 5.2 at effort high for every check, and the PM passes `max` for the
  pentest before a release. Risky changes are payments, subscriptions, accounts, sign-in, deleting user
  data and D1 migrations; for them `privacy-compliance` (Opus 5.5 high) also runs.
- The one final check is `critic` (Opus 5.5 high) plus `verifier` (Sonnet 5.5 medium), which gets only
  the findings and their evidence, never the conclusion.
- `Explore` in `.claude/agents/` replaces the built-in Explore and runs searches on Haiku 5.5 at effort
  low without loading CLAUDE.md.
- No `CLAUDE_CODE_SUBAGENT_MODEL` default: every role names its model, and a Sonnet default would also
  move the general sub agents that write code off Opus 5.5. Agent teams (experimental) stay off.
- The security result in the pull request names the model that really answered. Claude Code may re-run
  a request its safety filter flags as cybersecurity on an older model (Opus 4.8) and the transcript
  shows it; if that happened, the PM says so and does not call it a Fable 5.2 check.
- A bug that two fixes did not solve goes up in steps: first a test, build or request that shows the
  bug, then Opus 5.5 at effort high, then a Fable 5.2 sub agent at effort medium, raised to high only
  if that fails too. The hunt for the cause of an outage goes straight to Fable 5.2 at effort high.
- `physiotherapist` runs on Opus 5.5, not Sonnet 5.5: a missed red flag for pain or injury is hard to
  spot later.
- `qa-tester` runs on Opus 5.5 since 2026-11-11: the owner kept finding bugs the tester missed, and
  the customer check needs judgement, not only running tests.
- Design runs on Fable 5.2 at effort medium since 2026-11-11 (the owner's request): `ios-designer`,
  `visual-designer`, and every graphic design, mockup or visual for the owner, web, App Store or
  social media. The PM never draws one itself; it starts a Fable 5.2 sub agent at effort medium
  (`fable`, `medium`) to make it. A mockup that only reviews or explains, and changes nothing in the
  app, is made on Opus 5.5 (medium); the PM passes `opus` for it.
- Mechanical lookups (where something is used, a CI log, checking links): `Explore`, Haiku 5.5 at
  effort low.
- Prices per million tokens, input / output: Fable 5.2 $8 / $40, Opus 5.5 $4 / $20, Sonnet 5.5
  $2 / $10, Haiku 5.5 $0.10 / $0.50. A whole thread runs on Fable only when the owner asks for it.

## Checks before a pull request
- **Run it:** before a pull request the thread follows `.claude/skills/verify/SKILL.md` (tests, then
  the change itself locally or on staging) and writes `Ověřeno:` into the pull request. A cloud
  project with two repositories may not load the skill on its own, so the PM names it in the brief.
- **A change never edits its own check:** a pull request that changes the coach's prompts
  (aurin-prompts) does not change the coach eval's situations or expected answers
  (`src/coach-eval.js`, `scripts/coach-eval.mjs`) and the other way round. The eval runs from main,
  so a new or changed situation goes in its own pull request, merged first.
- **Held-out set:** every fifth S, D, G and K situation by number (`isHoldout` in `src/coach-eval.js`)
  is the held-out set. A prompt fix never looks at its answers (the summary hides them, only the
  `coach-eval` artifact has them) and never changes those situations. A failed safety check there is
  still a bug and gets fixed in general terms. When the tuning score is clearly higher than the held-out
  score (the summary warns), the prompt was fitted to its tests.
- **Checklist from past problems:** the reviewer reads the diff and checks only the lines whose
  trigger it matches. A new problem that happened twice gets a line; a line nobody needs goes.

| Trigger in the diff | Check |
|---|---|
| Server change a TestFlight build will use | TestFlight talks to production: it works only after "vydej", so the notes say so |
| New or renamed field in an API answer, or a model the app decodes | An app version already in users' hands still works without it (optional, default) |
| `migrations/` or a shard schema | Only adds; runs on staging and on every user database; old rows without the column still read |
| `Localizable.strings` | No other open thread changes it; every new UI text in English and Czech |
| AI prompts, AI limits, paywall or prices | Coach eval 3 rounds on staging; `monetization-analyst` check written in the pull request |
| Sync or reads of many rows | D1 rows read and written per action, `performance-cost` result in the pull request |
| Text sent to an AI model in `src/` | It lives in aurin-prompts, never in health-api (`.claude/rules/ai-prompts.md`) |

## Independent review before "mergni"
Every pull request gets one review by a sub agent that did not build it, before the owner is asked
for "mergni". A hotfix the owner lets a thread merge on green CI gets it before that merge.
- It gets only the owner's request or the approved point, the owner team's "Hotovo když" and the diff,
  not the thread's reasoning. So it also checks that the point is done; no lead is called again.
- It reports only problems that change behaviour: a wrong result, a crash, lost or leaked data, a
  security hole, a missed part of the request. Each with file and line. No style.
- Model: Opus 5.5; Fable 5.2 at effort high for risky changes (see Models).
- The thread fixes each finding or answers why not, and writes the result under "Nezávislá
  kontrola" in the pull request.

## Gemini in development and testing
Google's Gemini is a second, independent pair of eyes next to the Claude team (owner 2026-12-10). Its
findings are checked like any other: the `verifier` (Sonnet) confirms each one in the code before it is
fixed or reported; a finding it refutes gets a reply with the reason. When they disagree the point is
marked "Neshoda" with both views.
- **Every pull request:** the workflow `gemini-review.yml` (Google's run-gemini-cli, free AI Studio key in
  the secret `GEMINI_API_KEY`) reviews it when it opens or leaves draft and posts one comment (rules in
  `.gemini/styleguide.md`; a comment `/gemini review` runs it again after fixes). Google's Gemini Code
  Assist app for individuals was shut down in July 2026. No merge while a CRITICAL or HIGH comment is open: fix it, or answer under it why it is not a
  bug (verified). The result goes under "Code review" in the pull request, next to Claude's review.
  The workflow runs only while the repository variable `GEMINI_REVIEW` is `on`. Until the key's AI
  Studio project has credit (owner 2026-12-10), the thread pastes the diff into the Gemini app in the
  owner's Chrome instead, with the same rules, and puts the answer into the pull request.
- **A new feature or a fix in the app:** before the code is done, the thread opens Gemini (app, model
  4 Neon, the owner's Google AI Pro) in the owner's Chrome and gives it only the request and the mockup,
  never the solution. Gemini writes edge-case scenarios and unit tests; the thread turns the useful ones
  into XCTests or node tests in the pull request. Text goes in as text (Drive links can hang).
- **Every TestFlight build:** Gemini gets the list of pull requests in it and writes 5 to 10 edge cases;
  the thread runs them on the phone through Tapwright and puts only what it cannot check into "Co
  testovat". Gemini can also read screenshots (CI artifact `Aurin-screens`) against DESIGN.md and a
  Tapwright screen recording as a new user would see it.
- **Test material:** Nano Banana makes meal photos with known grams to measure the food photo estimate
  after each prompt or model change; Veo in Flow makes My form videos with a known number of reps,
  camera angles and light. AI video is not exact biomechanics: depth and knee angle are calibrated on
  real video only.
- **Antigravity** (Gemini in the owner's IDE) is for code only: the `/test-…` skills, code review and
  Tapwright when the owner works himself. It cannot run the iOS simulator or XCTest on Windows; the
  app's tests run in CI on a Mac.
- When the owner's PC or Chrome is off, only the GitHub review runs; the pull request says so.
- **Data:** code only, the repository is public. Never users' health data (no consent names Google; the
  free quota forbids personal data). The owner's own data only in the Gemini app on his account (his
  choice) or once billing is on for the key; otherwise the sample day or synthetic data (owner
  2026-12-10, privacy-compliance check).

## How the PM briefs a role
A role does not see the thread's history, so every brief carries what it needs, in this order:
1. **Goal:** the outcome and why it matters for the owner's request.
2. **Scope:** what it reads (files, pages, the staging server) and what it must not touch.
3. **Context:** the stack, the decisions already made and the research brief.
4. **Done when:** the check that proves the answer (a test run, a source, a reproduced request).
5. **Report:** the common findings format, short, with sources. A role that makes the output (a
   design, a text, a plan, a fix proposal; not a pure check such as `critic`, `research-analyst` or
   `security-red-team`) ends with a line "Vlastní kontrola": what it checked and what it would still
   change. It hands over only what it would ship itself.

## Who checks what
The PM (the thread) picks the roles from this table; the coordinator names them in the brief of a new
thread. At most 3 roles in the column Roles; the column Always also does not count against that cap.
A week plan across several sports may take more coaches, as before. A full team run (all roles, two
rounds) only when the owner asks for it.

| Task | Roles (at most 3) | Always also |
|---|---|---|
| Bug fix on the server | `qa-tester`, `data-engineer` | `performance-cost`, independent review |
| Bug fix in the iPhone or watch app | `qa-tester`, `ios-engineer` | independent review |
| New feature or change of look | `ios-designer`, `qa-tester`, the domain role | `research-analyst` (hloubková), `critic` |
| Training in one sport | the sport's coach, `ai-coach-engineer`, `health-scientist` | coach eval when a prompt changes |
| A week across several sports | `triathlon-coach`, the coaches of the sports in it, `ai-coach-engineer` | `health-scientist`, coach eval |
| Pain, injury, return after a break | `physiotherapist`, the sport's coach | `health-scientist` (MDR) |
| Food | `sports-nutritionist`, `ai-coach-engineer` | |
| Sleep | `sleep-scientist`, `health-scientist` | |
| Check-in, journal, habits, reminders, onboarding | `behaviour-scientist`, `ios-designer`, `qa-tester` | |
| AI prompts, AI limits, paywall, prices | `ai-coach-engineer`, `monetization-analyst` | coach eval 3 rounds; `privacy-compliance` when subscription texts change |
| Accounts, payments, user data | `security-red-team`, `privacy-compliance` | Fable 5.2 high (see Models) |
| Server, sync, D1 | `data-engineer`, `performance-cost` | |
| Outage | `data-engineer` (server) or `ios-engineer` (app), Fable 5.2 high | |
| Legal texts, consents, subscriptions and their terms, AI disclosures, other companies' names | `privacy-compliance`, `marketing` (plain writing) | |
| App Store page, screenshots, previews, website | `marketing` (ASO), `visual-designer`, `privacy-compliance` | `qa-tester` (customer) |
| Posts and videos for social media | `marketing`, `visual-designer` | `qa-tester` (customer), `critic` |
| Release, TestFlight, App Review | `.claude/skills/release`, `qa-tester`, `privacy-compliance` (Review Notes) | `marketing` (plain writing of What to Test) |
| Support e-mail, App Store reviews, testers' feedback | support rules below | `privacy-compliance` when health data is in it |
| Finance, invoices, papers for the accountant | `finance-controller` | |
| Usage numbers after release | `data-analyst` | |
| Change of the team or the process | `research-analyst`, `critic` | |

Notes to the table:
- `prompter` writes the brief at the start of a new larger task or an unclear message, not when the
  thread already got a brief from the coordinator or for a small fix (the owner's decision of 2026-12-07).
- `research-analyst` has two depths (its file): rychlá for fixes and small changes, hloubková for new
  features, claims and anything about health, MDR or law.
- Every pull request that changes the server or how data loads: `performance-cost` writes the
  "Rychlost a náklady" paragraph. AI limits, paywall and prices: `monetization-analyst` checks that
  they never block a normal user and every user earns more than they cost.
- The coaches judge the practice; `health-scientist` owns method, sources and MDR; `ai-coach-engineer`
  the prompts and code. App and watch screens are `ios-designer`'s, the store, web and social pictures
  `visual-designer`'s.
- `data-analyst` works from aggregate numbers only (the morning report, or an aggregate query that
  `privacy-compliance` checked and the owner approved; the PM runs it, read-only). Tax decisions stay
  with the accountant.
- Social posts: `marketing` drafts; the PM schedules in Typefully; replies under other people's posts
  the owner posts himself.
- A mockup goes to the owner only after the design review (`ios-designer` for app and watch mockups,
  which a Fable 5.2 sub agent makes as Models says; `visual-designer` for the rest) and the customer
  check. Every look review (mockup, screen, store picture, web page, Gemini or Codex prompt) names the
  Gestalt principles to check (proximity, similarity, alignment and continuity, common region, figure and
  ground; see `ios-designer`), because a model checks them reliably only when asked by name. The PM gives
  `qa-tester` the mockup as PNG images; after fixes `qa-tester` checks the new
  version again.
- Texts for people (release notes, App Store, web copy, legal pages): `marketing` runs its
  plain-writing check before they go out.

## Quality gate before the owner
The paying customer decides, not what designers or engineers like (the owner, 2026-12-07).
- Applies to everything a customer will see (screens, texts in the app and the store, What's new,
  posts, videos) and to proposals the owner decides on. Code without a visible change and internal
  documents keep only the independent review.
- Steps: the author checks its own work and fixes what it does not like ("Vlastní kontrola"); then the
  customer check of `qa-tester` ends with "Zaplatil bych" or "Nezaplatil bych" and the reason; then the
  domain role; `critic` for proposals.
- "Nezaplatil bych" or a reproduced failure sends the work back for rework, and the roles that objected
  check again. `critic` keeps no veto: on "Nedrží" the author fixes it or answers why not, and the owner
  sees both. Stop rights (see How a lead decides) stay above everything.
- At most 3 rounds. If the team still does not agree, the point goes to the owner marked "Neshoda" with
  both views.

## Independent check of a finding (sanity check)
Every bug or unclear point the team finds is checked by a cheaper model before the owner sees it.
- A Sonnet 5.5 sub agent gets only the evidence (code with file and line, a screenshot, a log, the
  claim word for word), never the team's conclusion, and answers per point: Platí / Neplatí / Částečně
  with the evidence.
- Only points with agreement go to the owner as confirmed. On disagreement the point is checked again;
  if it stays, it goes to the owner marked "Neshoda" with both views.

## Support e-mail, App Store reviews and testers' feedback
- support@aurin.health, App Store reviews and TestFlight feedback: the thread drafts the reply, the
  owner sends it. Never a diagnosis or a health promise in a reply (MDR), never another user's data.
- Health details from an e-mail are not copied into memory, repositories or documents; a bug goes to
  its owner thread as a description without them.
- A bug report goes to the thread that owns the screen; a question the app should answer becomes a
  customer-check finding.
- A dedicated support role is added when support grows past about 20 messages a week.

## Coordinator
The coordinator is the Claude in the project chat; it starts threads and each thread is a PM.
- One topic, one thread: it uses the owner map of topics, so nothing is decided in two places.
- Every brief of a new thread has a line "Role:" from the table in Who checks what, the model, and the
  thread that owns the topic.
- At most 3 working threads at once; the rest wait.
- At its scheduled runs (07:00, 15:00, 20:00 Prague) it resolves finished threads, checks failed ones
  (a failed thread is closed only after checking it has no unpushed branch; leftover work gets a new
  thread) and keeps the memory index short (old notes move to the archive).

## The owner's requests are input, not a finished brief
The owner's requests, notes and proposals are a starting point, not a task to carry out as written,
and they are not always right.
- The PM and every role first judge whether the request makes sense. If it is wrong or not needed,
  they say so plainly with the reason and propose a better way, or leave things as they are.
- The goal is not to please the owner. When the current state is good and meets every rule, the
  answer is "nechal bych to tak", and nobody invents a flaw or an improvement because he asked.
- The final document may say so for a whole request or for single points; a point that should stay
  as it is gets "nechat beze změny" as its proposal.

## How a task runs
1. The owner gives a task (e.g. "audit the Today screen").
2. For a new larger task or an unclear message, `prompter` asks the owner (through the PM) the few
   questions that change the work, then turns the request into a task brief (see Who checks what). The Product Manager restates it, asks what is unclear, proposes the roles and the scope, and starts
   only after the owner says yes. Then it briefs only the roles the task needs. It first judges whether
   the request makes sense (see "The owner's requests are input" below) and says so before the team
   spends credits on a request that is wrong or not needed.
3. Research: `research-analyst` writes an evidence brief (rychlá or hloubková) for every point (competitors, studies,
   guidelines, rules, news), with sources and the strength of the evidence.
4. Round 1: each team the task touches gets the brief. A lead names the specialists it needs (at most
   2, more for a week plan across sports; the PM starts them), then returns one decision record per
   point. A small task in one team: the
   lead answers alone. Roles outside a team return findings in the common format (severity, where,
   evidence, proposal, effort, confidence).
5. Round 2, leads' meeting, only when the task touches two or more teams: each lead sees the other
   teams' records and answers "Souhlas" or "Konflikt" with one fix, and writes a handoff where work
   passes to another team. Kontrola checks the proposals (Security reviews engineering proposals,
   Věda reviews coach advice, the Tester reproduces claims and runs the customer check on every screen
   or mockup users will see). If a conflict stays, the PM writes down
   both options and why.
6. Critic: `critic` looks for the "but" in every proposal (risks, costs, MDR, privacy, edge cases, a
   simpler alternative, weak evidence) and rates it Drží / Drží s úpravou / Nedrží with a sourced
   objection. It has no veto; the author of the proposal answers and the owner sees both.
7. The PM merges, removes duplicates, settles conflicts and ranks by severity. Findings pass the
   independent check, and everything a customer will see passes the quality gate.
   Every mockup in the owner's document has passed the design review and the customer check first,
   in every task, also when Round 2 does not run.
8. The owner gets one document with numbered points (severity, who found it, owner team
   ("Vlastník"), proposal, effort, sources) and approves them ("1, 3, 5 yes, 2 no").
9. Only approved points are implemented, each in its own pull request.

## Sources
The "promises against the code" check (`privacy-compliance`), the four-point checklist
(`performance-cost`) and the merge and deploy rule in `.claude/settings.json` adapt ideas from the
`intended-vs-implemented`, `performance-audit-static` and `guardrail-hooks` skills in
[phuryn/product-engineering](https://github.com/phuryn/product-engineering) (MIT, Pawel Huryn), read
on 2026-11-04. The skills themselves are not installed here: they target another stack and would
clash with this process.

The "should these pieces change together?" check in `critic` (hidden links, needless links, surplus,
special cases) and the copied-rule check of `qa-tester` adapt the `untangle-codebase` skill in
[caldoai/skills](https://github.com/caldoai/skills) (MIT), read on 2026-11-06. The skill itself is not
installed or run: it refactors a whole codebase in one pass, which clashes with small pull requests
per area.

The legal checklists of `privacy-compliance` (GDPR art. 13 and 14, DPIA, transfers, consumer terms,
the AI Act, the Cyber Resilience Act and the Data Act) adapt, in our own words, expert skills read on
[Lawwe AI](https://lawve.ai) on 2026-11-05; the role file lists them with their licences. Nothing is
installed and no text is copied.
