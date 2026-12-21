// The short fixed warm-up before and stretching after a ride, run or swim on
// Today's timeline (approved design v5 of 2026-12-21, 1.1.5): one round, moves
// on the floor first, so the athlete ends up standing and ready to go. Gym
// sessions have their own routines (stretching.js routinesFor).
import { usedMemories } from "./athlete-state.js";
import { painAreas } from "./pain-words.js";
import { fixedRoutine } from "./stretching.js";

export const ROUTINE_SPORTS = ["ride", "run", "swim"];
export const ROUTINE_KINDS = ["warmup", "stretching"];
const MOVES = {
  warmup: {
    ride: ["bridge", "worlds_greatest", "squat", "leg_swings", "hip_circles", "walking_knee_hugs"],
    run: ["squat", "leg_swings", "hip_circles", "walking_knee_hugs", "single_leg_balance"],
    swim: ["arm_circles", "chest_openers", "squat", "hip_circles", "walking_knee_hugs", "leg_swings"]
  },
  stretching: {
    ride: ["hamstring", "figure_four", "cat", "hip_flexor", "chest"],
    run: ["hamstring", "figure_four", "hip_flexor", "calf", "quad"],
    swim: ["lat", "cross_body", "chest", "triceps", "wall_shoulder_opener"]
  }
};
// Fewer moves left after the remembered pains are not worth a row.
const MIN_MOVES = 3;

/** Which sports have the warm-up and the stretching: Ride and Run unless turned off, Swim once turned on. */
export function routineSports(saved) {
  return Object.fromEntries(ROUTINE_KINDS.map(kind => [kind, Object.fromEntries(ROUTINE_SPORTS.map(sport => {
    const choice = saved?.[kind]?.[sport];
    return [sport, typeof choice === "boolean" ? choice : sport !== "swim"];
  }))]));
}

/** A change of some sports over the stored choice; the others stay. */
export const mergeRoutineSports = (old, input) => routineSports(Object.fromEntries(ROUTINE_KINDS.map(kind => [kind, { ...old?.[kind], ...input?.[kind] }])));

// The stored choice alone: Today needs nothing else of the training setup.
async function savedRoutineSports(db) {
  const row = await db.prepare("SELECT training_json FROM user_setup WHERE user_id=?").bind(db.userId).first();
  return routineSports(JSON.parse(row?.training_json || "{}").routineSports);
}

/**
 * {sport: {warmup, stretching}} for today's plan: a warm-up for a sport with a
 * workout still planned, a stretching for one with a workout done, without the
 * moves a remembered pain (pain-words.js ids) rules out.
 */
export function sportRoutines({ plan = [], sports, pain = [] }) {
  const out = {};
  for (const sport of ROUTINE_SPORTS) {
    for (const [kind, status] of [["warmup", "planned"], ["stretching", "done"]]) {
      if (!sports?.[kind]?.[sport] || !plan.some(i => i.kind === "workout" && i.sport === sport && i.status === status)) continue;
      const routine = fixedRoutine(kind, MOVES[kind][sport], pain);
      if (routine.items.length >= MIN_MOVES) (out[sport] ??= {})[kind] = routine;
    }
  }
  return out;
}

/** The routines of today's answer: none on a sick or paused day, null when the
 * athlete's state (its pains with it) or the choice could not be read. */
export async function todayRoutines(db, { plan, state, checkin }) {
  if (!(plan || []).some(i => i.kind === "workout" && ROUTINE_SPORTS.includes(i.sport))) return {};
  if (!state) return null;
  if (checkin === "sick" || (state.status || "active") !== "active") return {};
  const sports = await savedRoutineSports(db).catch(error => { console.warn("Routine sports not read", error?.message); return null; });
  return sports && sportRoutines({ plan, sports, pain: painAreas(usedMemories(state)).map(a => a.id) });
}
