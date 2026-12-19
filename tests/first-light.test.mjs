import test from "node:test";
import assert from "node:assert/strict";
import { firstLight } from "../src/first-light.js";

test("First Light follows the account, not the current day or subscription", async () => {
  const dates = ["2025-01-01 11:59:59", "2025-01-01 12:00:00", "2025-01-31T11:59:59Z", "2025-01-31 12:00:00", null, "unknown"];
  const env = { AURIN_PUBLIC_LAUNCH_UTC: "2025-01-01T12:00:00Z",
    RAW_DB: { prepare: () => ({ bind: id => ({ first: async () => ({ created_at: dates[id - 1] }) }) }) } };
  assert.deepEqual(await Promise.all(dates.map((_, i) => firstLight(env, i + 1))), [false, true, true, false, false, false]);
  assert.equal(await firstLight(env, null), false);
  assert.equal(await firstLight({ ...env, AURIN_PUBLIC_LAUNCH_UTC: undefined }, 2), false);
  assert.equal(await firstLight({ ...env, AURIN_PUBLIC_LAUNCH_UTC: "2025-02-31T00:00:00Z" }, 2), false);
  assert.equal(await firstLight({ ...env, RAW_DB: null }, 2), false);
});
