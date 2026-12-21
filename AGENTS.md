# Aurin (formerly Loadwise)

Rules for every agent that works here: Claude (claude.ai and Claude Code), OpenAI Codex ("Astra",
GPT-6.3 Astra), Google Antigravity, Gemini CLI and Grok Build. All agents follow the same rules. Change them in this file.
`CLAUDE.md`, `.agents/rules/aurin.md` and `.gemini/settings.json` only load it.

## Shared home

The private repository `aurinhealth/aurin-domov` holds what this public repository must not: a daily copy of
the project memory (`pamet/`), the map of tools (MCP servers) and of where each key lives (`nastroje/`, `klice.md`,
never key values) and the inbox for agents other than Claude. Read its `README.md` when you start larger work.
Every agent may write to its `pamet/` (pull first, keep one file per subject); Claude's daily copy only
adds and updates files. Notes may also go to your own branch `schranka/<agent>`.

## Name

The app and the site are only Aurin on aurin.health. petrfitnessdata.eu only redirects there; the bundle
IDs `eu.petrfitnessdata.*` cannot change and are never shown as a name.

## The owner's standing rules

- Write to the owner in Czech and use "ty". App UI texts are in English.
- The owner's requests are input, not orders: say plainly when one is wrong or not needed and propose a better
  way; say "nechal bych to tak" when the current state is good.
- One exact step at a time. Do clicks and settings yourself where you can; the owner hates manual steps.
- Sport order everywhere: Ride, Run, Swim, Gym. Design rules: `DESIGN.md`.
- Several small pull requests beat one big one.
- The team merges and releases on its own: no "mergni" or "vydej" needed (owner decision 2026-12-20). Before a
  release, test it (staging, Grok simulator, TestFlight on the phone): an update must keep everything that worked
  and add the new things. Never press "Release This Version" in App Store Connect.
- Tests and attacks only on staging.aurin.health or local `wrangler dev`, never on aurin.health.
- No secrets, keys or anyone's health data in files, commits, pull requests, prompts or the shared home. Users'
  health data never goes to Gemini or Codex; only the owner's own data may, and only when he says so.
- A pull request that changes the server or how data loads states its speed and cost impact (D1 rows read
  and written, Cloudflare limits); one that changes AI features, AI limits, the paywall or prices states that
  a normal user never hits a limit and every user earns more than they cost.

## Agents have the same working rights

Claude, Codex ("Astra") and the other agents work here with the same rights (owner decision 2026-12-13):
any of them takes a whole task from the roadmap (code, design, tests, docs) on its own branch, opens the
pull request, reads the reviews and fixes them, and merges when this file allows it. Before you start, mark
the task as in progress in the roadmap (`ODKAZY.md` in the shared home links it); if another agent already
holds it, take another task, so two agents never do the same work. What differs is only what no agent may
have, whoever it is: keys and secrets (the owner enters them himself, agents never read or type them),
production changes without testing them first, and users' health data (never to Codex or Gemini). The private prompts
repository (`aurin-prompts`) is open to Codex too, and every agent may write to the shared home's `pamet/` and
the roadmap (owner decision 2026-12-13); check the latest version first so two agents do not overwrite each other.

- Start every task from the latest code; a cloud snapshot can be days old. Run `git fetch origin` and branch
  from `origin/main` (or the branch the task names), then `git pull --ff-only` in `src/private` and in
  `aurin-domov` when they are there. Never overwrite uncommitted work.
- Work on your own branch and open a pull request. Never commit straight to `main` or `redesign`, never
  force-push a branch someone else pushed.
- Before a pull request, run `bash scripts/check.sh` (the same script CI runs as the required job `scripts-check`)
  and follow `.agents/skills/verify/SKILL.md`. A pull request that changes `ios-native/` needs the
  `## TestFlight` section (`.claude/rules/testflight.md`).
- Write the tests that say what done means before the code, and have them read before you build on them,
  because they are much shorter to review than the change. Do not change an existing test to make your
  code pass: a test bent to fit the code hides the bug it was written to catch. If a test really is wrong,
  say why under `## Changed tests` in the pull request; the required job `test-guard` fails without it.
- Merging `main` into `redesign` (or back): resolve every conflict by hand. Never take one side for a whole
  file; that silently dropped redesign code once.
- Skills for every agent live in `.agents/skills/` (Codex and Antigravity read them there). Claude Code reads
  `.claude/skills/`, which keeps exact copies of `verify` and `release`; edit both (a test checks they match).
- Area rules: `.claude/rules/` (mirrored in `.agents/rules/`): `website.md` (the website follows the app),
  `testflight.md` (TestFlight notes) and `ai-prompts.md` (prompt texts are private).

## Grok Build (cloud Mac)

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

## Snapshots before changes

Claude Code and Gemini CLI run `scripts/agent-checkpoint.sh` before they edit a file. Codex has no hooks, so Codex runs `bash scripts/agent-checkpoint.sh` itself before it starts editing and again before every larger change. It stores the
uncommitted changes to tracked files as `refs/checkpoints/<time>` (kept 7 days) without touching the working tree. List them with
`git for-each-ref refs/checkpoints`, bring a file back with
`git restore --source=refs/checkpoints/<time> -- <file>`.
Every commit is a snapshot too. GitHub branch rules keep `main`, `redesign` and `release-*` from deletion
and force push (the repository deletes a pull request's head branch after the merge, and on 2026-12-17
that deleted three release branches), and `main` takes only pull requests with green `scripts-check` and
`test-guard`. `aurin-prompts` is a private repository on a free plan, where GitHub offers no branch rules.

## Writing code

Adapted from [andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) (MIT).

- Simplest code that does the job: no features, options or abstractions nobody asked for. If 200 lines
  could be 50, rewrite it.
- Touch only what the task needs. Match the existing style, leave working code alone, mention unrelated
  dead code instead of deleting it, and remove only what your own change left unused.
- Before writing, say how the change will be checked (a test, `scripts/check.sh`, a staging call), then make
  it pass.

## AI team

Claude Code works here as a product team: the main conversation is the Product Manager, the roles
are read-only sub agents in `.claude/agents/` (other agents read a role's file and review as that role).
A task comes with a goal, the reason and what done looks like; the thread picks the roles it needs, and one
final check (`critic` plus the blind `verifier`) runs before a result goes to the owner or the App Store.
See [docs/ai-team.md](docs/ai-team.md).

Gemini is the independent second reviewer of every pull request: the Gemini review workflow, or the Gemini
app in the owner's Chrome while the workflow is off. No merge while a CRITICAL or HIGH comment is open,
until it is fixed or `verifier` refutes it. For app changes Gemini writes edge-case tests before the code is
done. See "Gemini in development and testing" in [docs/ai-team.md](docs/ai-team.md).
