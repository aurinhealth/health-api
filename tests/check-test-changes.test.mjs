import { test } from "node:test";
import assert from "node:assert/strict";
import { changedTests, explained } from "../scripts/check-test-changes.mjs";

test("only removed or rewritten lines of existing tests count", () => {
  const rows = [
    { status: "A", path: "tests/new.test.mjs", deleted: 0 },
    { status: "M", path: "tests/grown.test.mjs", deleted: 0 },
    { status: "M", path: "tests/bent.test.mjs", deleted: 2 },
    { status: "D", path: "tests/gone.test.mjs", deleted: 40 },
    { status: "M", path: "ios-native/AurinTests/PlanTests.swift", deleted: 1 },
    { status: "M", path: "ios-native/AurinUITests/SmokeTests.swift", deleted: 3 },
    { status: "M", path: "src/plan.js", deleted: 9 },
    { status: "M", path: "ios-native/Aurin/TestsView.swift", deleted: 5 },
  ];
  assert.deepEqual(changedTests(rows), [
    "tests/bent.test.mjs",
    "tests/gone.test.mjs",
    "ios-native/AurinTests/PlanTests.swift",
    "ios-native/AurinUITests/SmokeTests.swift",
  ]);
});

test("a change is explained only by a non-empty Changed tests section", () => {
  assert.equal(explained(undefined), false);
  assert.equal(explained("## Summary\nFix\n## Changed tests\n\n## Verified\nnpm test"), false);
  assert.equal(explained("## Summary\nFix\n## Changed tests\nThe old limit was wrong (owner 2026-12-18).\n## Verified\nok"), true);
  assert.equal(explained("## changed tests\nRenamed a field the API dropped."), true);
  assert.equal(explained("Changed tests: none"), false);
});
