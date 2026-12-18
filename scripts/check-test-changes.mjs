// A pull request that removes or rewrites lines of a test that already exists must say why under
// "## Changed tests" in its description. New tests and new lines in old tests need nothing.
// A test bent to fit the code hides the bug it was written to catch, and the reviewer (Claude, Gemini or
// the owner) should see that it happened. Runs in CI (.github/workflows/test-guard.yml):
//   PR_BODY="..." node scripts/check-test-changes.mjs <base> [head]   (defaults: origin/main, HEAD)
// CI passes the pull request's head commit, not the checked-out merge commit: a merge commit made
// after main moved on would bring other pull requests' test changes into the diff.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const isTestFile = path => /^tests\//.test(path) || /^ios-native\/Aurin(UI)?Tests\//.test(path);

// rows: { status, path, deleted } from git; returns the existing test files whose lines were removed.
export function changedTests(rows) {
  return rows
    .filter(row => isTestFile(row.path))
    .filter(row => row.status === "D" || (row.status !== "A" && row.deleted > 0))
    .map(row => row.path);
}

export function explained(body) {
  const match = /^##\s*Changed tests\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(body ?? "");
  return Boolean(match && match[1].trim());
}

function gitRows(base, head) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  const status = new Map();
  for (const line of git("diff", "--name-status", "--no-renames", `${base}...${head}`).split("\n").filter(Boolean)) {
    const [code, path] = line.split("\t");
    status.set(path, code[0]);
  }
  return git("diff", "--numstat", "--no-renames", `${base}...${head}`).split("\n").filter(Boolean).map(line => {
    const [, deleted, path] = line.split("\t");
    return { status: status.get(path), path, deleted: Number(deleted) || 0 };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = changedTests(gitRows(process.argv[2] ?? "origin/main", process.argv[3] ?? "HEAD"));
  if (files.length && !explained(process.env.PR_BODY)) {
    console.error("This pull request removes or rewrites lines of existing tests:");
    for (const file of files) console.error(` - ${file}`);
    console.error('Say why each change is right under "## Changed tests" in the pull request description,');
    console.error("or keep the old test and fix the code instead (AGENTS.md, Agents have the same working rights).");
    process.exit(1);
  }
  console.log(files.length ? `Changed tests explained: ${files.join(", ")}` : "No existing test was changed.");
}
