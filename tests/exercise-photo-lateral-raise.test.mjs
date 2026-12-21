import test from "node:test";
import assert from "node:assert/strict";
import { PHOTO_IDS, REPDB_IDS } from "../src/exercise-photos.js";
import { techniqueFor } from "../src/exercise-technique.js";

// Free Exercise DB's Standing_Low-Pulley_Deltoid_Raise is an upright raise
// stored top first, so the app labelled the raised arm "Start" (21 Dec 2026).

test("the leaning cable lateral raise shows its own leaning video, not an upright photo", () => {
  assert.equal(PHOTO_IDS["Leaning Cable Lateral Raise"], undefined);
  assert.equal(REPDB_IDS["Leaning Cable Lateral Raise"], undefined);
  const t = techniqueFor("Leaning Cable Lateral Raise");
  assert.deepEqual(t.photos, []);
  assert.equal(t.video.id, "uiv2KhTT99Y");
  assert.equal(t.video.similar, false);
});

test("the cable lateral raise starts with the arm down", () => {
  assert.equal(PHOTO_IDS["Cable lateral raise"], undefined);
  assert.deepEqual(techniqueFor("Cable lateral raise").photos, ["start", "peak"].map(end =>
    `https://raw.githubusercontent.com/RepDB/exercise-dataset/main/images/flat/cable-lateral-raise-${end}.webp`));
});
