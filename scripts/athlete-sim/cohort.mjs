// One hundred invented athletes for scripts/simulate-athletes.mjs. Nobody real: every number comes from
// the tables below and a seeded random generator, so the same seed always gives the same people.
export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const LEVELS = ["beginner", "regular", "experienced"];
const CTL = { beginner: 9, regular: 38, experienced: 72 };
// [who, endurance plan, gym plan, sport days a week, gym days a week, minutes on workdays, minutes at weekends]
const ROWS = [
  // Ride
  ["ride", null, null, 3, 0, 60, 120], ["ride", null, null, 5, 0, 60, 180], ["ride", null, "gym-cycling", 4, 2, 75, 180],
  ["ride", "ride-base", null, 3, 0, 60, 90], ["ride", "ride-base", null, 4, 0, 45, 120], ["ride", "ride-ftp", null, 4, 0, 60, 120],
  ["ride", "ride-ftp", "gym-cycling", 5, 2, 90, 180], ["ride", "ride-vo2", null, 5, 0, 75, 150], ["ride", "ride-granfondo", null, 5, 0, 75, 300],
  ["ride", "ride-granfondo", "gym-cycling", 4, 2, 60, 240], ["ride", "ride-mtb", null, 4, 0, 60, 180], ["ride", "ride-tt", null, 4, 0, 60, 120],
  ["ride", "ride-climb", null, 4, 0, 75, 180], ["ride", "ride-ftp", null, 3, 0, 30, 60],
  // Run
  ["run", null, null, 3, 0, 45, 75], ["run", null, null, 5, 0, 60, 120], ["run", null, "gym-running", 4, 2, 60, 120],
  ["run", "run-5k-start", null, 3, 0, 45, 60], ["run", "run-5k-start", null, 3, 0, 60, 60], ["run", "run-5k-start", "gym-home", 3, 3, 45, 60],
  ["run", "run-5k", null, 4, 0, 60, 75], ["run", "run-10k", null, 4, 0, 60, 90], ["run", "run-10k", "gym-running", 4, 2, 60, 90],
  ["run", "run-half", null, 4, 0, 60, 120], ["run", "run-half", "gym-running", 5, 2, 75, 150], ["run", "run-marathon", null, 5, 0, 75, 180],
  ["run", "run-marathon", null, 4, 0, 60, 180], ["run", "run-ultra", null, 5, 0, 90, 300], ["run", "run-maintain", null, 4, 0, 45, 90],
  // Swim
  ["swim", null, null, 2, 0, 45, 60], ["swim", null, null, 4, 0, 60, 75], ["swim", null, "gym-swimming", 3, 2, 60, 75],
  ["swim", "swim-400", null, 3, 0, 45, 60], ["swim", "swim-400", null, 3, 0, 30, 45], ["swim", "swim-1500", null, 3, 0, 60, 60],
  ["swim", "swim-css", null, 4, 0, 60, 75], ["swim", "swim-open-water", "gym-swimming", 4, 2, 60, 90],
  // Gym
  ["gym", null, null, 0, 2, 45, 60], ["gym", null, null, 0, 3, 60, 60], ["gym", null, null, 0, 4, 60, 75], ["gym", null, null, 0, 5, 75, 90],
  ["gym", null, "gym-muscle", 0, 3, 60, 60], ["gym", null, "gym-muscle", 0, 4, 60, 60], ["gym", null, "gym-muscle", 0, 5, 90, 90], ["gym", null, "gym-muscle", 0, 3, 45, 45],
  ["gym", null, "gym-strength", 0, 3, 60, 60], ["gym", null, "gym-strength", 0, 4, 75, 90], ["gym", null, "gym-strength", 0, 3, 90, 90],
  ["gym", null, "gym-home", 0, 3, 45, 45], ["gym", null, "gym-home", 0, 4, 30, 45], ["gym", null, "gym-home", 0, 3, 60, 60],
  // Combinations
  ["triathlon", null, null, 6, 0, 60, 150], ["triathlon", "tri-sprint", null, 5, 0, 60, 120], ["triathlon", "tri-olympic", null, 7, 0, 75, 180],
  ["triathlon", "tri-olympic", "gym-swimming", 6, 1, 75, 180], ["triathlon", "tri-half", null, 7, 0, 90, 270], ["triathlon", "tri-full", null, 7, 0, 120, 360],
  ["triathlon", "du-sprint", null, 5, 0, 60, 120], ["triathlon", "aquathlon", null, 5, 0, 60, 90], ["triathlon", "aquabike", null, 5, 0, 60, 180], ["triathlon", "multi-base", "gym-muscle", 5, 3, 60, 120],
  ["ride+run", null, null, 5, 0, 60, 120], ["ride+gym", null, "gym-muscle", 3, 3, 60, 120], ["run+gym", "run-10k", "gym-muscle", 4, 3, 60, 90], ["swim+gym", "swim-1500", "gym-strength", 3, 3, 60, 60], ["ride+run+swim", null, "gym-cycling", 5, 2, 60, 120]
];
// What happens in the twelve weeks: [event, week it starts (0 = first), days].
const EVENTS = [null, ["missed", 4, 7], null, ["ill", 5, 5], ["tired", 6, 9], null, ["ill", 4, 16], ["skips", 0, 84], ["break", 5, 14], null, ["gain", 0, 84]];

export function cohort(count = 100, seed = 1) {
  const rnd = random(seed), out = [];
  for (let i = 0; i < count; i++) {
    const [who, plan, gymPlan, sportDays, gymDays, work, weekend] = ROWS[i % ROWS.length];
    const kinds = who === "triathlon" ? ["ride", "run", "swim"] : who.split("+");
    // A beginner's plan goes to beginners; long races do not.
    const fixed = plan === "run-5k-start" || plan === "ride-base" || plan === "swim-400" || plan === "tri-sprint" ? "beginner" : /marathon|ultra|half|full|vo2/.test(plan || "") ? (i < ROWS.length ? "regular" : "experienced") : null;
    const level = fixed || LEVELS[(i + Math.floor(i / ROWS.length)) % 3];
    const sex = rnd() < .5 ? "female" : "male", age = 19 + Math.floor(rnd() * 50);
    const height = Math.round((sex === "male" ? 179 : 166) + (rnd() - .5) * 20), bmi = 19.5 + rnd() * (level === "beginner" ? 12 : 6);
    const goal = ["maintain", "lose_0.5", "maintain", "gain_0.25", "lose_0.25", "lose_1"][i % 6];
    out.push({
      id: i + 1, who, kinds: kinds.filter(k => k !== "gym"), plan, gymPlan, level, sex, age, height, weight: Math.round(height * height / 10000 * bmi), sportDays, gymDays,
      minutes: [work, work, work, work, work, weekend, weekend], goal,
      equipment: gymPlan === "gym-home" ? "gym" : ["gym", "gym", "gym", "dumbbells"][i % 4],
      // Every seventh has no watch and no fitness numbers.
      data: i % 7 !== 6, event: EVENTS[i % EVENTS.length], ctl: Math.round(CTL[level] * (.8 + rnd() * .4)),
      ftpPerKg: { beginner: 1.9, regular: 2.9, experienced: 4 }[level] * (sex === "female" ? .9 : 1), pace: { beginner: 390, regular: 305, experienced: 245 }[level], css: { beginner: 150, regular: 115, experienced: 92 }[level],
      seed: Math.floor(rnd() * 1e9)
    });
  }
  return out;
}
export const label = a => `#${a.id} ${a.who}, ${[a.plan, a.gymPlan].filter(Boolean).join(" + ") || "no plan"}, ${a.level}, ${a.minutes[0]}/${a.minutes[5]} min${a.event ? ", " + a.event[0] : ""}`;
