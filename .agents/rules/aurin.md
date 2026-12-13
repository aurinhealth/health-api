---
trigger: always_on
description: Aurin project rules for Antigravity; the shared rules for every agent are in AGENTS.md.
---

# Aurin rules for Antigravity (Gemini)

Claude, Codex (Astra) and Antigravity follow the same rules. The source of truth is `AGENTS.md` (inlined
below) and the files it links. Change the rules there, not here.

@[AGENTS.md](../../AGENTS.md)

## How Antigravity works in this repository
- Read `.claude/` as if it were `.agents/`: `.claude/rules/` holds the area rules (also mirrored in
  `.agents/rules/`), `.claude/agents/` the team roles (see `team-roles.md`). All skills live in
  `.agents/skills/`: `verify`, `release`, `aurin-design-review` and the test skills (`/test-bezpecnost`,
  `/test-rychlost`, `/test-nove-funkce`, `/test-celek`, `/test-telefon`, `/revize-vzhledu`, `/revize-kodu`),
  so a remote agent in the cloud finds them too; the test skills' shared rules are `docs/test-runs.md`.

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
