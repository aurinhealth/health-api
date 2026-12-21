// Prověrka tréninků 2026-12-18, bod 30.4: a run left out under the week's
// running cap must not stretch another run over the longest single run.
import test from "node:test";
import assert from "node:assert/strict";
import { capRunVolume } from "../src/week-planner.js";

test("after a short run is left out, no run is longer than the single-run cap", () => {
  const run = (date, minutes, role = "easy") => ({ date, sport: "run", role, minutes, tss: 30 });
  const targets = { status: "ok", items: [run("2026-12-21", 25), run("2026-12-23", 25), run("2026-12-26", 30, "long")] };
  for (const room of [55, 60, 65]) {
    const out = capRunVolume(targets, { cap: room, single: 30 }, 0);
    const runs = out.items.filter(x => x.sport === "run");
    assert.ok(runs.every(x => x.minutes <= 30), room + ": " + runs.map(x => x.minutes).join("/"));
    assert.ok(runs.reduce((n, x) => n + x.minutes, 0) <= room);
  }
});
