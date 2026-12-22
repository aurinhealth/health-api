// Claude Code reads .claude/skills, Codex and Antigravity read .agents/skills
// (AGENTS.md). The skills both use must stay exact copies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const skill of ["verify", "release"]) {
  test(`${skill} skill is the same for every agent`, () => {
    const claude = readFileSync(`.claude/skills/${skill}/SKILL.md`, "utf8");
    const agents = readFileSync(`.agents/skills/${skill}/SKILL.md`, "utf8");
    assert.equal(agents, claude, `edit .claude/skills/${skill} and .agents/skills/${skill} together`);
  });
}
