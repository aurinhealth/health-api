# Aurin (formerly Loadwise)

Rules for every agent that works here: Claude (claude.ai and Claude Code), OpenAI Codex ("Astra",
GPT-6.3 Astra), Google Antigravity and Gemini CLI. All agents follow the same rules. Change them in this file.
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
- Merge only after the owner writes "mergni" (or the PR is a bug fix or work he already approved); deploy or
  release only after "vydej". Never press "Release This Version" in App Store Connect.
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
production changes without "vydej", and users' health data (never to Codex or Gemini). The private prompts
repository (`aurin-prompts`) is open to Codex too, and every agent may write to the shared home's `pamet/` and
the roadmap (owner decision 2026-12-13); check the latest version first so two agents do not overwrite each other.

- Work on your own branch and open a pull request. Never commit straight to `main` or `redesign`, never
  force-push a branch someone else pushed.
- Before a pull request, follow `.agents/skills/verify/SKILL.md`. A pull request that changes `ios-native/`
  needs the `## TestFlight` section (`.claude/rules/testflight.md`).
- Merging `main` into `redesign` (or back): resolve every conflict by hand. Never take one side for a whole
  file; that silently dropped redesign code once.
- Skills for every agent live in `.agents/skills/` (Codex and Antigravity read them there). Claude Code reads
  `.claude/skills/`, which keeps exact copies of `verify` and `release`; edit both (a test checks they match).
- Area rules: `.claude/rules/` (mirrored in `.agents/rules/`): `website.md` (the website follows the app),
  `testflight.md` (TestFlight notes) and `ai-prompts.md` (prompt texts are private).

## Cross-topic handoffs

When work affects another feature, team or conversation, check for an existing discussion or issue first.
Post the relevant findings there if the thread is accessible and sharing is authorized. Otherwise open a
linked verification issue in the appropriate project tracker if authorized. Keep private details out of
public issues. When neither channel is available, include a ready-to-forward note and the intended
destination in the source thread, explicitly marked as unsent.

Include the change, affected flows, evidence, open decision, responsible area and a concrete check for
completion. Separate observed behavior from proposals. Link back to the original issue or pull request
where possible and return the destination link to the source thread. Follow up with test results or the
decision. A handoff is pending until verified. Avoid duplicate issues and never claim a delivery without
confirmation.

## Snapshots before changes

Claude Code and Gemini CLI run `scripts/agent-checkpoint.sh` before they edit a file. Codex has no hooks, so Codex runs `bash scripts/agent-checkpoint.sh` itself before it starts editing and again before every larger change. It stores the
uncommitted changes to tracked files as `refs/checkpoints/<time>` (kept 7 days) without touching the working tree. List them with
`git for-each-ref refs/checkpoints`, bring a file back with
`git restore --source=refs/checkpoints/<time> -- <file>`.
Every commit is a snapshot too, and `main` is protected against force-push and deletion.

## Writing code

Adapted from [andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills) (MIT).

- Simplest code that does the job: no features, options or abstractions nobody asked for. If 200 lines
  could be 50, rewrite it.
- Touch only what the task needs. Match the existing style, leave working code alone, mention unrelated
  dead code instead of deleting it, and remove only what your own change left unused.
- Before writing, say how the change will be checked (a test, a CI check, a staging call), then make it pass.

## AI team

Claude Code works here as a product team: the main conversation is the Product Manager, the roles
are read-only sub agents in `.claude/agents/` (other agents read a role's file and review as that role).
Tests and attacks only on staging.aurin.health or local, never production; nothing changes before the owner
approves. A new larger task starts with a task brief from `prompter` (skipped when the coordinator already
wrote one) and a sourced brief from `research-analyst`, then the team goes through the points one by one.
See [docs/ai-team.md](docs/ai-team.md).

Gemini is the independent second reviewer: Gemini reviews every pull request (the Gemini review workflow, or the Gemini app in the owner's Chrome while it is off) (no merge with an
open CRITICAL or HIGH comment until fixed or refuted by `verifier`), and for app changes Gemini writes edge-case
tests before the code is done. See "Gemini in development and testing" in [docs/ai-team.md](docs/ai-team.md).
