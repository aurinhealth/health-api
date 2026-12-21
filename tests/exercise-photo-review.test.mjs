import test from "node:test";
import assert from "node:assert/strict";
import { PHOTO_IDS, REPDB_IDS, FRAME_CREDITS, exercisePhotos } from "../src/exercise-photos.js";
import { EXERCISES } from "../src/strength-generator.js";
import { techniqueFor } from "../src/exercise-technique.js";

// Photo review of 28 Oct 2026: wrong photos swapped or removed.
const SWAPPED = {
  "Machine Crunch": "Ab_Crunch_Machine", "Dumbbell Windmill": "Kettlebell_Windmill", "Barbell Split Squat": "Barbell_Lunge",
  "Band Pull-Through": "Pull_Through", "Dumbbell Rear Delt Fly": "Dumbbell_Lying_Rear_Lateral_Raise",
  "Incline Machine Chest Press": "Leverage_Incline_Chest_Press",
  "Decline Machine Chest Press": "Leverage_Decline_Chest_Press", "Glute Bridge": "Butt_Lift_Bridge", "Box Step-Up": "Dumbbell_Step_Ups",
  "Medicine Ball Slam": "Overhead_Slam", "Single-Arm Cable Fly": "Single-Arm_Cable_Crossover",
};
const REMOVED = ["Goblet Split Squat", "Dumbbell Deadlift", "Cable Triceps Kickback", "Dumbbell Push Press", "Dumbbell Overhead Squat",
  "Double Kettlebell Clean and Press", "Smith Machine Hip Thrust", "Bodyweight Box Squat", "Eccentric Heel Drop",
  "Single-Leg Dumbbell Romanian Deadlift", "Single-Leg Press", "Single-Leg Calf Raise", "Standing Single-Arm Cable Chest Press"];

test("swapped exercises show the new Free Exercise DB photos", () => {
  for (const [name, id] of Object.entries(SWAPPED)) {
    assert.equal(PHOTO_IDS[name], id, name);
    assert.deepEqual(exercisePhotos(name), [0, 1].map(i => `https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/${id}/${i}.jpg`), name);
  }
});

test("removed exercises have no Free Exercise DB photos but keep their video", () => {
  for (const name of REMOVED) {
    assert.equal(PHOTO_IDS[name], undefined, name);
    const t = techniqueFor(name);
    assert.ok(t.photos.every(url => !url.includes("free-exercise-db")), name);
    if (!REPDB_IDS[name] && !FRAME_CREDITS[name]) assert.deepEqual(t.photos, [], name);
    assert.match(t.video?.id || "", /^[A-Za-z0-9_-]{11}$/, name + " video");
  }
});

// RepDB free tier, 29 Oct 2026: drawings only where Free Exercise DB has none.
test("exercises without a Free Exercise DB photo show RepDB drawings, square", () => {
  for (const [name, id] of Object.entries(REPDB_IDS)) {
    assert.ok(EXERCISES[name], name + " is a catalog exercise");
    assert.equal(PHOTO_IDS[name], undefined, name + " already has a photo");
    const slug = id.replace(/~$/, ""), ends = id.endsWith("~") ? ["peak", "start"] : ["start", "peak"];
    const t = techniqueFor(name);
    assert.deepEqual(t.photos, ends.map(end => `https://raw.githubusercontent.com/RepDB/exercise-dataset/main/images/flat/${slug}-${end}.webp`), name);
    assert.equal(t.photoAspect, 1, name);
  }
  // A Romanian deadlift starts standing; RepDB stores the hinge first.
  assert.match(exercisePhotos("Single-Leg Dumbbell Romanian Deadlift")[0], /single-leg-romanian-deadlift-peak\.webp$/);
  assert.equal(techniqueFor("Seated Cable Row").photoAspect, 1.5);
});

// Frames picked from the technique video, 29 Oct 2026: only where neither source has the exercise.
test("exercises without any photo show frames from their own video, credited, 16:9", async () => {
  const { existsSync } = await import("node:fs");
  assert.ok(Object.keys(FRAME_CREDITS).length >= 30);
  for (const [name, channel] of Object.entries(FRAME_CREDITS)) {
    assert.ok(EXERCISES[name], name + " is a catalog exercise");
    assert.ok(!PHOTO_IDS[name] && !REPDB_IDS[name], name + " already has a photo");
    const t = techniqueFor(name);
    assert.equal(t.photos.length, 2, name);
    for (const path of t.photos) {
      assert.match(path, /^\/exercise-frames\/[a-z0-9-]+-(start|end)\.webp$/, name);
      assert.ok(existsSync(new URL("../public" + path, import.meta.url)), path);
    }
    assert.equal(t.photoAspect, 16 / 9, name);
    assert.equal(t.photoCredit, channel, name);
  }
  assert.deepEqual(techniqueFor("Bulgarian Split Squat").photos, ["/exercise-frames/bulgarian-split-squat-start.webp", "/exercise-frames/bulgarian-split-squat-end.webp"]);
  assert.equal(techniqueFor("Seated Cable Row").photoCredit, null);
  assert.equal(techniqueFor("Landmine Press").photoCredit, null);
});
