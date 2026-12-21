// Prověrka tréninků 2026-12-18, bod 12: an easy ride never gets pre-race
// openers (efforts over FTP), and a beginning swimmer starts with first lengths.
import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { generateWorkout } from "../src/workout-library.js";

test("an easy 30 to 60 min ride, any variant, is never openers or a race warm-up", async () => {
  for (const durationMinutes of [30, 40, 45, 60]) for (const status of ["green", "red"]) for (const variant of [0, 1, 2, 3, 4]) {
    const r = await generateWorkout(scopedDb(createD1(), 1), { sport: "ride", environment: "indoor", date: "2026-12-18", variant, coach: { readiness: { status }, recommendation: { session: { kind: "endurance", durationMinutes } } } });
    for (const w of [r.workout, ...(r.alternatives || [])].filter(Boolean)) assert.ok(!["openers", "race-warmup"].includes(w.family), durationMinutes + " min " + status + ": " + w.id);
  }
});

test("a beginning swimmer's easy or recovery swim starts with first lengths, at any length", async () => {
  for (const kind of ["endurance", "recovery"]) for (const durationMinutes of [20, 30, 45, 60, 90]) {
    const r = await generateWorkout(scopedDb(createD1(), 1), { sport: "swim", environment: "indoor", date: "2026-12-18", thresholds: { swimCss: 90 }, coach: { readiness: { status: "green" }, constraints: { novice: true }, recommendation: { session: { kind, durationMinutes } } } });
    assert.equal(r.workout.family, "swim-first", kind + " " + durationMinutes);
  }
});
