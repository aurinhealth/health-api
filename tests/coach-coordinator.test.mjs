import test from "node:test";
import assert from "node:assert/strict";
import { buildCoachTeam } from "../src/coach-coordinator.js";

test("a key ride wins the lower-body scheduling conflict and keeps fueling", () => {
  const team = buildCoachTeam({
    context: {
      cycling: { nextRide: { name: "Threshold", intensity: true, durationHours: 2.5 } },
      strength: { plannedWorkout: { rows: [["WORK", "Squat"]] } }
    },
    nutrition: { calorieTarget: 3000, macros: { proteinGrams: 180, carbsGrams: 380 }, fueling: { plannedRide: { carbsDuringRideGrams: 180 } } },
    adaptive: { recovery: { score: 82 }, legReadiness: 65, protectLegs: true, strengthVolumeModifier: 0.85, nutrition: { remaining: { protein_g: 40 } } }
  });

  assert.equal(team.coordinator.constraints.keyRide, true);
  assert.equal(team.coordinator.constraints.protectLegs, true);
  assert.ok(team.coordinator.conflicts.some(x => x.rule === "key_endurance_session_protects_legs"));
  assert.ok(team.coordinator.conflicts.some(x => x.rule === "fuel_before_deficit"));
  assert.match(team.advisors.find(x => x.id === "strength").recommendation, /upper body/);
});

test("low recovery overrides performance objectives", () => {
  const team = buildCoachTeam({
    context: { cycling: { nextRide: { name: "Intervals", intensity: true, durationHours: 1.5 } }, strength: { plannedWorkout: { rows: [["WORK", "Squat"]] } } },
    nutrition: { calorieTarget: 2600, macros: { proteinGrams: 180, carbsGrams: 300 } },
    adaptive: { recovery: { score: 45 }, legReadiness: 42, protectLegs: true, strengthVolumeModifier: 0.75 }
  });

  assert.equal(team.coordinator.constraints.lowRecovery, true);
  assert.equal(team.coordinator.conflicts[0].rule, "recovery_guardrail");
  assert.match(team.advisors.find(x => x.id === "cycling").recommendation, /recovery jízdu nebo volno/);
});
