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

## Test and review requests (the owner writes short Czech, run the skill without asking)
When the owner asks for one of these, read the named `SKILL.md` and `docs/test-runs.md` and follow them.
The slash commands are only shortcuts; plain words are enough:
- "test celku", "otestuj celou aplikaci", "test-celek" → `.agents/skills/test-celek/SKILL.md`
- "bezpečnost", "pentest", "test bezpečnosti" → `.agents/skills/test-bezpecnost/SKILL.md`
- "rychlost", "plynulost", "výkon" → `.agents/skills/test-rychlost/SKILL.md`
- "nové funkce", "otestuj PR 123", "test nového buildu" → `.agents/skills/test-nove-funkce/SKILL.md`
- "revize vzhledu", "jak to vypadá" → `.agents/skills/revize-vzhledu/SKILL.md`
- "revize kódu", "code review" → `.agents/skills/revize-kodu/SKILL.md`
- "test na telefonu", "Tapwright" → `.agents/skills/test-telefon/SKILL.md` (only where Tapwright runs)
"Celá kontrola" or "všechno" means test-celek, then the other five in this order: bezpečnost, rychlost,
nové funkce, vzhled, kód (not the phone test), each as its own report.
