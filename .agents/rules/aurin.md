---
trigger: always_on
description: Aurin project rules for Antigravity, taken from CLAUDE.md so both tools follow the same rules.
---

# Aurin rules for Antigravity (Gemini)

This repository is worked on by Claude Code and by Antigravity. Both follow the same rules. The source of
truth is `CLAUDE.md` (inlined below) and the files it links. Change the rules there, not here.

@[CLAUDE.md](../../CLAUDE.md)

## How Antigravity works in this repository
- Read `.claude/` as if it were `.agents/`: `.claude/rules/` holds the area rules (also mirrored in
  `.agents/rules/`), `.claude/skills/` the skills (loaded through `.agents/skills.json`), `.claude/agents/`
  the team roles (see `team-roles.md`). The test skills (`/test-bezpecnost`, `/test-rychlost`,
  `/test-nove-funkce`, `/test-celek`, `/test-telefon`, `/revize-vzhledu`, `/revize-kodu`) live in `.agents/skills/`, so a remote agent in the cloud finds them
  too; their shared rules are `docs/test-runs.md`.
- Work on your own branch and open a pull request. Never commit straight to `main` or `redesign`, never
  force-push a branch someone else pushed.
- Merge only after the owner writes "mergni" (or the PR is a bug fix or work he already approved), deploy
  or release only after "vydej". Never press "Release This Version" in App Store Connect.
- Tests and attacks only on staging.aurin.health or local `wrangler dev`, never on aurin.health.
- No secrets, keys or anyone's health data in files, commits, pull requests or prompts. Secrets live only
  as Worker secrets.
- Before a pull request, run the `verify` skill. A pull request that changes `ios-native/` needs the
  `## TestFlight` section (`.claude/rules/testflight.md`).
- Merging `main` into `redesign` (or back): resolve every conflict by hand. Never take one side for a whole
  file; that silently dropped redesign code once.
- App UI texts are in English. Sport order everywhere: Ride, Run, Swim, Gym. Design rules: `DESIGN.md`.
