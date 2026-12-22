import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { EXERCISES } from "../src/strength-generator.js";
import { techniqueFor } from "../src/exercise-technique.js";

// Frames cut from other people's YouTube videos carried their logos and
// watermarks (sebastianfinis.com, YURYFIT.COM, @LIVELEANTV…) and we hold no
// rights to them (22 Dec 2026). Technique photos come only from the public
// domain Free Exercise DB and RepDB's free tier; without one, none.
test("technique photos come only from sources we may use", () => {
  for (const name of Object.keys(EXERCISES)) {
    const t = techniqueFor(name);
    for (const url of t.photos) assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/(yuhonas\/free-exercise-db|RepDB\/exercise-dataset)\//, name);
    assert.equal(t.photoCredit, undefined, name);
  }
  assert.deepEqual(techniqueFor("Band Curl").photos, []);
  assert.ok(!existsSync(new URL("../public/exercise-frames", import.meta.url)), "no stored video frames");
});
