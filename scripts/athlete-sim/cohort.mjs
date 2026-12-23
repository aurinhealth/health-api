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

// What the hundred do not meet: [situation, person, what happens]. The person is [who, plan, gym plan, sport days, gym days, workday, weekend minutes, level, age].
// events: [event, week, days] like above, with injured; returns: the answer to the plan's card after a pause;
// review: the answer to the card after missed key sessions; changes: a new plan, race, goal or free time from the
// Monday of a week (0 = first); starts: day (the first day of the plan) or raceIn (weeks to the race); minutesB: week B of shift work.
const HALF = ["run", "run-half", null, 4, 0, 60, 120, "regular", 38], FTP = ["ride", "ride-ftp", null, 4, 0, 60, 150, "regular", 41], TEN = ["run", "run-10k", null, 4, 0, 60, 90, "regular", 34];
const SITUATIONS = [
  ["illness 5 days, half marathon", HALF, { events: [["ill", 5, 5]] }], ["illness 10 days, FTP plan", FTP, { events: [["ill", 4, 10]] }],
  ["illness 21 days, marathon", ["run", "run-marathon", null, 5, 0, 75, 180, "experienced", 36], { events: [["ill", 4, 21]] }], ["ill twice", TEN, { events: [["ill", 2, 6], ["ill", 6, 8]] }],
  ["illness 7 days, week before the race", TEN, { events: [["ill", 8, 7]], starts: { raceIn: 10 } }], ["illness 8 days, muscle plan", ["gym", null, "gym-muscle", 0, 4, 60, 60, "regular", 29], { events: [["ill", 5, 8]] }],
  ["injury 10 days, half marathon", HALF, { events: [["injured", 5, 10]] }], ["injury 28 days, half marathon", HALF, { events: [["injured", 3, 28]] }],
  ["injury 10 days, card never answered", HALF, { events: [["injured", 5, 10]], noAnswer: true }], ["losing 0.5 kg, 10k race", TEN, { goal: "lose_0.5" }], ["injury 42 days, 10k", TEN, { events: [["injured", 2, 42]] }], ["injury 14 days, FTP plan", FTP, { events: [["injured", 4, 14]] }],
  ["injury 21 days, Olympic triathlon", ["triathlon", "tri-olympic", null, 6, 0, 75, 180, "regular", 40], { events: [["injured", 4, 21]] }], ["injury 14 days, runner without a plan", ["run", null, null, 4, 0, 60, 90, "regular", 45], { events: [["injured", 4, 14]] }],
  ["injury 21 days, strength plan", ["gym", null, "gym-strength", 0, 3, 60, 60, "regular", 47], { events: [["injured", 4, 21]] }], ["injury 14 days, losing weight", ["run", "run-10k", null, 4, 0, 60, 90, "regular", 33], { events: [["injured", 5, 14]], goal: "lose_0.5" }],
  ["holiday 7 days, FTP plan", FTP, { events: [["break", 5, 7]] }], ["holiday 14 days, plan moved", FTP, { events: [["break", 5, 14]], returns: "shift" }],
  ["holiday 14 days, half marathon goes on", HALF, { events: [["break", 5, 14]], returns: "continue" }], ["holiday 21 days, base plan", ["ride", "ride-base", null, 3, 0, 60, 120, "beginner", 52], { events: [["break", 4, 21]] }],
  ["shifts, half marathon", HALF, { minutesB: [30, 30, 0, 0, 120, 45, 45] }], ["shifts, FTP plan", FTP, { minutesB: [0, 45, 0, 90, 90, 0, 60] }],
  ["shifts, triathlon", ["triathlon", "tri-sprint", null, 5, 0, 60, 120, "beginner", 35], { minutesB: [90, 0, 90, 0, 60, 30, 30] }], ["shifts, no plan", ["ride", null, null, 4, 0, 60, 150, "regular", 44], { minutesB: [30, 120, 0, 120, 30, 30, 0] }],
  ["two weeks missed, FTP plan repeats", FTP, { events: [["missed", 3, 14]], review: "repeat" }], ["two weeks missed, FTP plan goes on", FTP, { events: [["missed", 3, 14]] }],
  ["two weeks missed, half marathon", HALF, { events: [["missed", 4, 14]] }], ["three weeks missed, marathon", ["run", "run-marathon", null, 5, 0, 60, 180, "regular", 39], { events: [["missed", 4, 21]] }],
  ["every third session skipped, 10k", TEN, { events: [["skips", 0, 84]] }], ["four weeks missed, triathlon", ["triathlon", "tri-olympic", null, 6, 0, 75, 180, "regular", 37], { events: [["missed", 3, 28]] }],
  ["10k plan, half marathon from week 5", TEN, { changes: [{ week: 4, plan: "run-half", raceIn: 12 }] }], ["half marathon, race 4 weeks sooner", HALF, { changes: [{ week: 3, plan: "run-half", raceIn: 8 }] }],
  ["FTP plan, gran fondo from week 4", FTP, { changes: [{ week: 3, plan: "ride-granfondo", raceIn: 10 }] }], ["runner changes to cycling", TEN, { changes: [{ week: 5, plan: "ride-ftp" }] }],
  ["cyclist changes to running", ["ride", "ride-ftp", null, 4, 0, 60, 150, "experienced", 43], { changes: [{ week: 4, plan: "run-10k", raceIn: 11 }] }], ["maintain, then lose 0.5 kg a week", FTP, { goal: "maintain", changes: [{ week: 5, goal: "lose_0.5" }] }],
  ["from muscle to a half marathon", ["run+gym", null, "gym-muscle", 3, 3, 60, 90, "regular", 31], { changes: [{ week: 3, plan: "run-half", raceIn: 14 }] }], ["plan ended early, no plan after", HALF, { changes: [{ week: 5, plan: null }] }],
  ["free time halved from week 5", FTP, { changes: [{ week: 4, minutes: [30, 30, 30, 30, 30, 60, 60] }] }], ["free time doubled from week 5", ["run", "run-maintain", null, 4, 0, 30, 60, "regular", 36], { changes: [{ week: 4, minutes: [60, 60, 60, 60, 60, 120, 120] }] }],
  ["20 to 30 minutes, FTP plan", ["ride", "ride-ftp", null, 3, 0, 30, 45, "regular", 40], {}], ["20 minutes, runner without a plan", ["run", null, null, 3, 0, 20, 30, "regular", 40], {}],
  ["30 minutes, half marathon", ["run", "run-half", null, 4, 0, 30, 60, "regular", 42], {}], ["two days, FTP plan", ["ride", "ride-ftp", null, 3, 0, 45, 60, "regular", 50], { minutes: [0, 45, 0, 0, 0, 60, 60] }],
  ["30 minutes, muscle plan", ["gym", null, "gym-muscle", 0, 3, 30, 30, "regular", 35], {}], ["30 minutes, sprint triathlon", ["triathlon", "tri-sprint", null, 5, 0, 30, 60, "beginner", 38], {}],
  ["10k, then a half marathon 8 weeks later", TEN, { starts: { raceIn: 6 }, changes: [{ week: 6, plan: "run-half", raceIn: 8 }] }], ["5k, then 10k 6 weeks later", ["run", "run-5k", null, 4, 0, 60, 75, "regular", 28], { starts: { raceIn: 6 }, changes: [{ week: 6, plan: "run-10k", raceIn: 6 }] }],
  ["half, then a marathon 10 weeks later", ["run", "run-half", null, 5, 0, 75, 180, "experienced", 37], { starts: { raceIn: 8 }, changes: [{ week: 8, plan: "run-marathon", raceIn: 10 }] }], ["sprint, then Olympic triathlon 10 weeks later", ["triathlon", "tri-sprint", null, 6, 0, 75, 180, "regular", 33], { starts: { raceIn: 8 }, changes: [{ week: 8, plan: "tri-olympic", raceIn: 10 }] }],
  ["two gran fondos 8 weeks apart", ["ride", "ride-granfondo", null, 4, 0, 75, 300, "experienced", 46], { starts: { raceIn: 8 }, changes: [{ week: 8, plan: "ride-granfondo", raceIn: 8 }] }],
  ["70, half marathon", ["run", "run-half", null, 4, 0, 60, 120, "regular", 70], {}], ["72, no plan, rides", ["ride", null, null, 3, 0, 60, 120, "regular", 72], {}], ["68, muscle plan", ["gym", null, "gym-muscle", 0, 3, 60, 60, "beginner", 68], {}], ["74, first 5 km", ["run", "run-5k-start", null, 3, 0, 45, 60, "beginner", 74], {}],
  ["complete beginner, first 5 km", ["run", "run-5k-start", null, 3, 0, 45, 60, "beginner", 42], { zero: true }], ["complete beginner, base plan", ["ride", "ride-base", null, 3, 0, 60, 90, "beginner", 48], { zero: true }], ["complete beginner, swimming", ["swim", "swim-400", null, 3, 0, 45, 60, "beginner", 39], { zero: true }],
  ["complete beginner, no plan, runs", ["run", null, null, 3, 0, 45, 60, "beginner", 33], { zero: true }], ["complete beginner, 10k", ["run", "run-10k", null, 3, 0, 60, 75, "beginner", 30], { zero: true }], ["complete beginner, sprint triathlon", ["triathlon", "tri-sprint", null, 5, 0, 60, 90, "beginner", 36], { zero: true }], ["complete beginner, gym at home", ["gym", null, "gym-home", 0, 3, 45, 45, "beginner", 55], { zero: true }],
  ["plan from Thursday, FTP", FTP, { starts: { day: 3 } }], ["plan from Saturday, 5k start", ["run", "run-5k-start", null, 3, 0, 45, 60, "beginner", 40], { starts: { day: 5 } }], ["plan from Sunday, half marathon", HALF, { starts: { day: 6 } }],
  ["half marathon joined at 60 %", HALF, { starts: { raceIn: 8 } }], ["marathon joined at 60 %", ["run", "run-marathon", null, 5, 0, 75, 180, "experienced", 35], { starts: { raceIn: 11 } }], ["Olympic triathlon joined at 60 %", ["triathlon", "tri-olympic", null, 6, 0, 75, 180, "regular", 34], { starts: { raceIn: 10 } }]
];
export function situations(seed = 1) {
  const rnd = random(seed * 7919);
  return SITUATIONS.map(([situation, [who, plan, gymPlan, sportDays, gymDays, work, weekend, level, age], more], i) => {
    const sex = i % 2 ? "female" : "male", height = sex === "male" ? 180 : 167, spread = .9 + rnd() * .2;
    return { id: i + 1, who, kinds: who === "triathlon" ? ["ride", "run", "swim"] : who.split("+").filter(k => k !== "gym"), plan, gymPlan, level, sex, age, height, weight: Math.round(height * height / 10000 * (level === "beginner" ? 26 : 23)), sportDays, gymDays,
      minutes: [work, work, work, work, work, weekend, weekend], goal: "maintain", equipment: "gym", data: true, event: null, ctl: Math.round((more.zero ? 0 : CTL[level]) * spread),
      ftpPerKg: { beginner: 1.9, regular: 2.9, experienced: 4 }[level] * (sex === "female" ? .9 : 1), pace: { beginner: 390, regular: 305, experienced: 245 }[level], css: { beginner: 150, regular: 115, experienced: 92 }[level],
      seed: Math.floor(rnd() * 1e9), situation, ...more };
  });
}
export const label = a => a.situation ? `#${a.id} ${a.situation}, ${a.age} years, ${a.level}` : `#${a.id} ${a.who}, ${[a.plan, a.gymPlan].filter(Boolean).join(" + ") || "no plan"}, ${a.level}, ${a.minutes[0]}/${a.minutes[5]} min${a.event ? ", " + a.event[0] : ""}`;
