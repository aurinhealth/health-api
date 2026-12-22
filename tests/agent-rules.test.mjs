// The agents' rules stay short and point to things that exist (AGENTS.md: each kind of rule has one home).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const read = file => readFileSync(file, "utf8");
const LIMITS = { "AGENTS.md": 140, "docs/ai-team.md": 110 };
const RULES = [...Object.keys(LIMITS), "docs/gemini.md", "docs/grok-build.md"];
// Lives in the private repositories or only while the scripts run.
const ELSEWHERE = ["design/schvalene.md", "nastroje/modely.md", "README.md", "ODKAZY.md", "pamet/", "src/private"];

for (const [file, limit] of Object.entries(LIMITS)) {
  test(`${file} stays under ${limit} lines`, () => {
    const lines = read(file).trimEnd().split("\n").length;
    assert.ok(lines <= limit, `${file} has ${lines} lines: move the detail to the file it belongs to, or drop an old rule`);
  });
}

for (const file of RULES) {
  test(`${file} points only to files that exist`, () => {
    const paths = [...read(file).matchAll(/`([\w.-]*\/[\w./-]*|[\w-]+\.md)`/g)].map(match => match[1])
      .filter(path => /^(\.|docs|scripts|src|tests|ios-native|design|nastroje|pamet)|\.md$/.test(path))
      .filter(path => !ELSEWHERE.includes(path));
    assert.deepEqual(paths.filter(path => !existsSync(path) && !existsSync(`.github/workflows/${path}`)), []);
  });
}

test("every role in docs/ai-team.md has its file", () => {
  const table = read("docs/ai-team.md").split("## Which role")[1].split("\n## ")[0];
  const roles = [...table.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)].map(match => match[1]);
  assert.ok(roles.length > 5);
  assert.deepEqual(roles.filter(role => !existsSync(`.claude/agents/${role}.md`)), []);
});

test("every area rule of Claude has its mirror for Antigravity", () => {
  for (const rule of readdirSync(".claude/rules")) assert.match(read(`.agents/rules/${rule}`), new RegExp(`\\.claude/rules/${rule}`));
});
