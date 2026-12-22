# Aurin

Rules for every agent that works here: Claude, Codex ("Astra"), Antigravity, Gemini CLI and Grok Build. Everyone
follows the same rules. Change them only in this file; `CLAUDE.md`, `.agents/rules/aurin.md` and
`.gemini/settings.json` just load it.

## Where things are

Each kind of rule has one home. Link to it, never copy it.

| What | Where |
|---|---|
| How we work, what no agent may do | this file |
| Look, mockups, motion, how a feature is decided | `DESIGN.md`, read it before any screen, mockup, feature or web change |
| Approved screens, exact file and version | `design/schvalene.md` in `aurin-domov`, read it before any mockup or screen |
| How many reviews a change needs, roles, which skill for which task | `docs/ai-team.md` |
| Rules for one part of the code | `.claude/rules/` (website, TestFlight notes, private AI prompts) |
| Release, test and review procedures | `.agents/skills/` (exact copies of `verify` and `release` in `.claude/skills/`) |
| Grok's cloud Mac, how to run a Gemini review | `docs/grok-build.md`, `docs/gemini.md` |
| Which model does what | `nastroje/modely.md` in `aurin-domov` |
| Roadmap, links, owner's decisions, current work | private repository `aurinhealth/aurin-domov`: `README.md`, `ODKAZY.md`, `pamet/` |

If you cannot open `aurin-domov` or `aurin-prompts`, use the approved picture and version from the task. If it has none,
say so and stop that part. Never guess an approved screen or a decision.

## The owner

- Write to him in Czech and use "ty". App UI texts are in English.
- His requests are input, not orders. Say plainly when one is wrong or not needed and propose a better way; say
  "nechal bych to tak" when the current state is good.
- Do clicks and settings yourself where you can, because he hates manual steps. When a step really is his, give him
  one exact step at a time.
- What he approved stays as he approved it. New things are fitted into it. A change to it is a separate proposal,
  also when a reviewer asks for it. A proposal may be radical when it is clearly better.
- He gets finished work, not intermediate states. Report what is not done or not checked first, in plain words.

### What needs his "ano" first

A new feature, a new look of a screen, any change to an approved screen, spending money, and a step that cannot be
undone. He says it to a finished proposal. Fixes, small things and work he already approved: do them and report done.

### Before anything goes to him or to the App Store

Write these four lines, whichever agent you are: to the coordinator, or into the pull request. He gets only the result
and what is not done.

1. **Asked:** what he wanted and what of it is not done.
2. **Approved:** which approved version this builds on and every difference from it. A difference nobody asked for goes
   back. For a screen the proof is a picture next to the approved picture, not a sentence.
3. **Checked:** who checked it, the result, and what stays disputed ("Neshoda" with both views).
4. **Proof:** the test run, picture or file. Say what could not be checked.

## Limits for every agent

- Tests and attacks run only on staging.aurin.health or local `wrangler dev`, never on aurin.health, because it
  holds real users' data.
- No secrets, keys or anyone's health data in files, commits, pull requests, prompts or the shared home. The owner
  enters keys himself; agents never read or type them.
- Users' health data never goes to Gemini, Codex or Grok. Only the owner's own data may, and only when he says so.
  Sample and synthetic data are fine.
- Never press "Release This Version" in App Store Connect.
- This repository is public: unreleased mockups and prompt texts do not belong in it.
- The app and the site are called only Aurin, on aurin.health (petrfitnessdata.eu only redirects there). The bundle
  IDs `eu.petrfitnessdata.*` cannot change and are never shown as a name.
- Sport order everywhere: Ride, Run, Swim, Gym.

## A task from start to end

1. **Claim it.** Claude and Codex have the same rights: either takes a whole task (code, design, tests, docs), reads
   `aurin-prompts` and writes to the roadmap and `pamet/`. Antigravity and Gemini only review and write test cases.
   Grok builds and tests, and changes code only when the task asks for it. Mark the task as in progress in the
   roadmap; if another agent holds it, take another one.
2. **Start from the latest code.** A cloud snapshot can be days old: `git fetch origin`, branch from `origin/main`
   (or the branch the task names), `git pull --ff-only` in `src/private` and `aurin-domov` when they are there.
   Never overwrite uncommitted work. Run `bash scripts/agent-checkpoint.sh` before you edit and before every larger
   change; only Claude Code and Gemini CLI on a computer have a hook that does it for them.
3. **Say how it will be checked**, then write the tests that define done before the code and have another agent read
   them. A big task gets a goal that can be measured (a time, a score, a failing test) and what must stay the same; the
   way there stays open. Do not change an existing test to make your code pass; if a test is wrong, say why under
   `## Changed tests`.
4. **Write the simplest code that does the job.** Touch only what the task needs, match the existing style. Other work
   worth doing, dead code included, goes on a list at the end and stays untouched (adapted from
   [andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills), MIT). Several small pull requests
   beat one big one.
5. **Check it.** While you work, run only the tests for what you changed. Once at the end run `bash scripts/check.sh`
   and follow the `verify` skill; after a later code change check again what it touches. Do not repeat a passed run on
   unchanged code or add benchmarks nobody needs; step 6 and the 3 rounds of the coach eval still apply. Migrations,
   payments, accounts, sign-in, users' data and bugs that are hard to reproduce: check as much as they need. The pull
   request says what ran and what you saw. A change in `ios-native/` has the `## TestFlight` section. A change in the app's screens also has the line
   `Approved screen: <id from design/schvalene.md>`; `Approved screen: none, <what the owner approved instead>` for a
   screen not in the list yet; or `Approved screen: no visual change`. CI fails without it.
6. **State the cost.** A server or data-loading change: speed, D1 rows read and written, Cloudflare limits. A change
   to AI features, AI limits, the paywall or prices: `monetization-analyst` confirms that a normal user never hits a
   limit and every user earns more than they cost after Apple's fee, VAT, AI and Cloudflare.
7. **Review and merge.** `docs/ai-team.md` says which reviews the change needs; Gemini reviews every pull request.
   Fix CRITICAL and HIGH findings (defined in `.gemini/styleguide.md`) or have `verifier` refute them, then merge
   yourself.
8. **Release** with the `release` skill, tested on staging and in the Grok simulator first; his phone is needed only for
   what the simulator cannot check (Apple Health, the home widget, Watch). An update keeps everything that worked and
   adds the new. No "mergni" or "vydej" is needed (owner decision 2026-12-20). A change to payments, accounts, users'
   data or migrations waits for his one tap in GitHub.
9. **Leave a trace.** Update the roadmap. A new decision of the owner goes to one file for its subject in `pamet/`;
   check the latest version first.

## Git

- Work on your own branch and open a pull request. Never commit straight to `main` or `redesign`, never force-push a
  branch someone else pushed.
- Merging `main` into `redesign` (or back): resolve every conflict by hand. Taking one side for a whole file
  silently dropped redesign code once.
- Never use a `release-*` branch as the head of a pull request: GitHub deletes the head after the merge.
- Bring a file back from a snapshot: `git for-each-ref refs/checkpoints`, then `git restore
  --source=refs/checkpoints/<time> -- <file>` (kept 7 days).
