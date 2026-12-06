import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { saveStrainTarget, strainTargets } from "../src/strain-targets.js";

test("a day's strain target is kept, rewritten only when it changes", async () => {
  const db = scopedDb(createD1(new DatabaseSync(":memory:")), 1);
  assert.equal(await saveStrainTarget(db, "2026-12-01", { low: 9, high: 11 }), true);
  assert.equal(await saveStrainTarget(db, "2026-12-01", { low: 9, high: 11 }), false);
  assert.equal(await saveStrainTarget(db, "2026-12-01", { low: 7, high: 9 }), true);
  assert.equal(await saveStrainTarget(db, "2026-12-02", null), false);
  await saveStrainTarget(db, "2026-12-02", { low: 10.5, high: 13 });
  assert.deepEqual(await strainTargets(db, "2026-12-01", "2026-12-02"), { "2026-12-01": { low: 7, high: 9 }, "2026-12-02": { low: 10.5, high: 13 } });
  assert.deepEqual(await strainTargets(scopedDb(db, 2), "2026-12-01", "2026-12-02"), {});
});
