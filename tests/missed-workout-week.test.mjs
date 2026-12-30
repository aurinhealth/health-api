import test from "node:test";
import assert from "node:assert/strict";
import { missedWorkout, missedWorkoutView, gymParts } from "../src/missed-workout.js";
import { withLang } from "../src/lang.js";

// The week of Monday 2026-11-16; Saturday is the 21st.
const sat = "2026-11-21";
const EX = {
  chest: ["Barbell Bench Press", "Incline Dumbbell Press", "Cable Fly", "Rope Triceps Pushdown"],
  back: ["Lat Pulldown", "Seated Cable Row", "Pull-Up", "Dumbbell Curl"],
  legs: ["Back Squat", "Barbell Romanian Deadlift", "Leg Press", "Standing Calf Raise"],
  shoulders: ["Overhead Press", "Lateral Raise", "Face Pull"],
  full: ["Back Squat", "Barbell Romanian Deadlift", "Barbell Bench Press", "Incline Dumbbell Press", "Lat Pulldown", "Seated Cable Row"]
};
const gym = (date, what, status) => ({ id: "gym:" + date, eventId: null, sport: "strength", title: what[0].toUpperCase() + what.slice(1), status, date, parts: gymParts(EX[what]) });
const ride = (date, title, minutes, status = "planned") => ({ id: "planned:" + date, eventId: "planned:" + date, sport: "ride", title, minutes, status, date });
const run = (...a) => ({ ...ride(...a), sport: "run" });
const week = (...list) => Array.from({ length: 8 }, (_, i) => "2026-11-" + (16 + i)).map(date => ({ date, activities: list.filter(a => a.date === date) }));
const sets = (date, what) => EX[what].flatMap(exercise => [1, 2, 3].map(() => ({ workout_date: date, exercise })));
const view = (args, lang = "en") => withLang(lang, () => missedWorkoutView(missedWorkout(args), args.today));

test("the exercises are known to the parts", () => {
  for (const [what, main] of Object.entries({ chest: "chest", back: "back", legs: "legs", shoulders: "shoulders" })) assert.equal(gymParts(EX[what]).main[0], main, what);
  assert.equal(gymParts(["Nobody Knows This"]), null);
});

// Petr's own example (2026-12-27): back on Tuesday, legs missed on Wednesday, Saturday back again, Sunday no legs.
const his = () => week(gym("2026-11-16", "chest", "done"), gym("2026-11-17", "back", "done"), gym("2026-11-18", "legs", "missed"), gym("2026-11-19", "shoulders", "done"), gym(sat, "back", "planned"), gym("2026-11-22", "chest", "planned"));

test("back again today, no legs this week: legs take today's place", () => {
  const v = view({ days: his(), today: sat });
  assert.equal(v.gymDate, "2026-11-18");
  assert.equal(v.suggest, sat);
  assert.deepEqual(v.replaces, []);
  assert.equal(v.text, "You had a workout for back on Tuesday and you have another today. Nothing for legs yet this week, and nothing planned.");
  assert.equal(v.advice, "Swap back for legs today?");
  assert.equal(v.move, "Train legs today");
  assert.equal(v.detail, "From Wednesday, replaces Back");
  const cs = view({ days: his(), today: sat }, "cs");
  assert.equal(cs.text, "Trénink na záda byl v úterý a dnes je znovu. Na nohy tento týden žádný nebyl a ani není v plánu.");
  assert.equal(cs.advice, "Vyměnit dnes záda za nohy?");
  assert.equal(cs.move, "Trénovat dnes nohy");
});

test("the logged sets decide what was trained, not the plan", () => {
  // On Tuesday the plan said back, but legs were lifted: nothing is missing.
  const all = [...sets("2026-11-16", "chest"), ...sets("2026-11-17", "legs"), ...sets("2026-11-19", "shoulders")];
  assert.equal(missedWorkout({ days: his(), today: sat, sets: all }), null);
});

test("a gym session nobody knows the exercises of: nothing is claimed about the week", () => {
  const days = his(); days[3].activities[0].parts = undefined;
  assert.equal(missedWorkout({ days, today: sat }), null);
});

test("let go, a red morning, and tomorrow's long run", () => {
  assert.equal(missedWorkout({ days: his(), today: sat, decided: new Set(["gym:2026-11-18"]) }), null);
  // Red: not today, and three days later it is not offered for another day.
  assert.equal(missedWorkout({ days: his(), today: sat, red: true }), null);
  const days = his(); days[6].activities = [run("2026-11-22", "Long run", 110)];
  assert.equal(missedWorkout({ days, today: sat }), null);
});

test("the day after the miss a later repeat gives its day, not the free day", () => {
  const days = week(gym("2026-11-17", "back", "done"), gym("2026-11-18", "legs", "missed"), gym(sat, "back", "planned"));
  const v = view({ days, today: "2026-11-19" });
  assert.equal(v.suggest, sat);
  assert.equal(v.advice, "Swap back for legs on Saturday?");
  assert.equal(v.move, "Train legs on Saturday");
  // Without a repeat: the first free day, and the card says nothing else trains legs.
  const free = view({ days: week(gym("2026-11-17", "back", "done"), gym("2026-11-18", "legs", "missed"), gym(sat, "chest", "planned")), today: "2026-11-19" });
  assert.equal(free.suggest, "2026-11-19");
  assert.equal(free.text, "Yesterday you missed Legs. Nothing else trains legs this week.");
  assert.equal(free.move, "Move to today");
});

test("full body: not on a day next to the next one", () => {
  const m = missedWorkout({ days: week(gym("2026-11-16", "full", "done"), gym("2026-11-18", "full", "missed"), gym("2026-11-20", "full", "planned")), today: "2026-11-19" });
  assert.equal(m.suggest, "2026-11-22");
  const none = view({ days: week(gym("2026-11-18", "legs", "missed"), gym("2026-11-20", "legs", "planned"), gym("2026-11-22", "legs", "planned")), today: "2026-11-19" });
  assert.equal(none.suggest, null);
  assert.equal(none.advice, "Let it go, you train legs again on Friday.");
});

test("legs before a long ride are let go with the reason", () => {
  const days = week(gym("2026-11-20", "legs", "missed"), ride("2026-11-22", "Long ride", 200));
  const v = view({ days, today: "2026-11-21" });
  assert.equal(v.suggest, null);
  assert.equal(v.advice, "Let it go, you need fresh legs for Long ride.");
});

test("the week's only key ride, and on Saturday an easy one again", () => {
  const days = week(ride("2026-11-17", "VO2max 5x4 min", 70, "missed"), ride("2026-11-19", "Easy Z2 ride", 60, "done"), ride(sat, "Easy Z2 ride", 60));
  const v = view({ days, today: sat });
  assert.equal(v.suggest, sat);
  assert.equal(v.text, "On Tuesday you missed VO2max 5x4 min. No other key ride this week, done or planned.");
  assert.equal(v.detail, "From Tuesday, replaces Easy Z2 ride");
  // Another key ride done: Tuesday's is let go without a word.
  const two = week(ride("2026-11-17", "VO2max 5x4 min", 70, "missed"), ride("2026-11-19", "Threshold 3x10", 70, "done"), ride(sat, "Easy Z2 ride", 60));
  assert.equal(missedWorkout({ days: two, today: sat }), null);
});

test("a miss of last Sunday says nothing about the new week", () => {
  const days = [{ date: "2026-11-15", activities: [gym("2026-11-15", "legs", "missed")] }, ...week()];
  const v = view({ days, today: "2026-11-16" });
  assert.equal(v.text, "Yesterday you missed Legs.");
  assert.equal(v.suggest, "2026-11-16");
});

test("a hard ride with a plain name, heavy legs next to it: no false sentence, no hard day after legs", () => {
  const hard = { ...ride("2026-11-18", "Morning Ride", 90, "done"), hard: true };
  const m = missedWorkout({ days: week(ride("2026-11-17", "VO2max 5x4 min", 70, "missed"), hard), today: "2026-11-19" });
  assert.deepEqual(m.gap, []);
  const legs = missedWorkout({ days: week(run("2026-11-17", "VO2max 5x4 min", 60, "missed"), gym("2026-11-18", "legs", "done")), today: "2026-11-19" });
  assert.equal(legs.suggest, "2026-11-20");
});

test("one set of squats, an unknown exercise, a stub or a single squat planned: never \"nothing for legs\"", () => {
  const base = [...sets("2026-11-16", "chest"), ...sets("2026-11-17", "back"), ...sets("2026-11-19", "shoulders")];
  assert.ok(missedWorkout({ days: his(), today: sat, sets: base }).again);
  for (const exercise of ["Back Squat", "My Own Machine"]) assert.equal(missedWorkout({ days: his(), today: sat, sets: [...base, { workout_date: "2026-11-19", exercise }] }), null, exercise);
  const stub = his(); stub[3].stub = true;
  assert.equal(missedWorkout({ days: stub, today: sat, sets: base }), null);
  const one = his(); one[6].activities[0].parts = gymParts([...EX.chest, "Back Squat"]);
  assert.equal(missedWorkout({ days: one, today: sat, sets: base }), null);
  // Calves alone are not legs.
  assert.ok(missedWorkout({ days: his(), today: sat, sets: [...base, { workout_date: "2026-11-19", exercise: "Standing Calf Raise" }] }).again);
});

test("a session gives its day only when all it trains was trained, and never beside the same part", () => {
  const push = (date, status) => ({ ...gym(date, "chest", status), title: "Push", parts: gymParts([...EX.chest.slice(0, 3), "Overhead Press", "Lateral Raise"]) });
  // Shoulders come only in Saturday's push: it stays.
  assert.equal(missedWorkout({ days: week(gym("2026-11-16", "chest", "done"), gym("2026-11-17", "legs", "done"), gym("2026-11-18", "back", "missed"), push(sat, "planned")), today: sat }), null);
  // Back was missed, but tomorrow trains it: nothing is missing and today stays.
  const near = missedWorkout({ days: week(gym("2026-11-16", "shoulders", "done"), gym("2026-11-19", "back", "missed"), gym(sat, "shoulders", "planned"), gym("2026-11-22", "back", "planned")), today: "2026-11-20" });
  assert.equal(near.again, undefined);
});

test("last Sunday's squats and a race or a long ride yesterday: the legs recover first", () => {
  // Saturday's intervals missed, squats on Sunday: not on Monday.
  const days = [{ date: "2026-11-14", activities: [ride("2026-11-14", "VO2max 5x4 min", 70, "missed")] }, { date: "2026-11-15", activities: [{ ...gym("2026-11-15", "legs", "done"), parts: undefined }] }, ...week()];
  assert.equal(missedWorkout({ days, today: "2026-11-16", sets: sets("2026-11-15", "legs") }).suggest, "2026-11-17");
  // Legs the day after a long ride or a race wait a day; after intervals they may come.
  const after = done => missedWorkout({ days: week(gym("2026-11-17", "legs", "missed"), done), today: "2026-11-19" }).suggest;
  assert.equal(after(ride("2026-11-18", "Long ride", 200, "done")), "2026-11-20");
  assert.equal(after({ ...run("2026-11-18", "10 km", 45, "done"), race: true }), "2026-11-20");
  assert.equal(after(ride("2026-11-18", "VO2max 5x4 min", 70, "done")), "2026-11-19");
  // Sunday's legs done without logged sets count too.
  const plain = [{ date: "2026-11-14", activities: [gym("2026-11-14", "legs", "missed")] }, { date: "2026-11-15", activities: [gym("2026-11-15", "legs", "done")] }, ...week()];
  assert.equal(missedWorkout({ days: plain, today: "2026-11-16" }).suggest, "2026-11-17");
  // Two leg exercises of ten are legs too.
  const mixed = { ...gym("2026-11-18", "back", "missed"), parts: { main: ["back"], all: ["legs", "back"], any: ["legs", "back"] } };
  assert.equal(missedWorkout({ days: week(mixed, gym("2026-11-19", "legs", "done")), today: "2026-11-20" }).suggest, sat);
});

test("a swap never takes the week's only exercise of a part, two sessions of a day count together", () => {
  const only = his(); only[5].activities[0].parts = gymParts([...EX.back, "Incline Dumbbell Press"]); only[6].activities = [];
  only[0].activities = [];
  assert.equal(missedWorkout({ days: only, today: sat }), null);
  const both = his(); both[1].activities.unshift(gym("2026-11-17", "legs", "done"));
  assert.equal(missedWorkout({ days: both, today: sat }), null);
  // A day of core alone is known: it trained none of the parts.
  const core = his(); core[0].activities.push({ ...gym("2026-11-16", "back", "done"), parts: gymParts(["Cable Crunch"]) });
  assert.ok(missedWorkout({ days: core, today: sat }).again);
});

test("today's long ride is over: no fresh legs for it; no intervals next to a race, a missed race is not moved", () => {
  const v = view({ days: week(gym("2026-11-19", "legs", "missed"), ride(sat, "Long ride", 200, "done")), today: sat });
  assert.equal(v.suggest, null);
  assert.doesNotMatch(v.advice, /fresh legs/);
  const race = { ...run("2026-11-22", "City 5K", 25), race: true };
  assert.equal(missedWorkout({ days: week(run("2026-11-19", "VO2max 5x4 min", 60, "missed"), race), today: "2026-11-20" }).suggest, "2026-11-20");
  assert.equal(missedWorkout({ days: week(run("2026-11-19", "VO2max 5x4 min", 60, "missed"), race), today: sat }).suggest, null);
  assert.equal(missedWorkout({ days: week({ ...run("2026-11-19", "Race 10 km", 45, "missed"), race: true }), today: "2026-11-20" }), null);
});

test("two key rides missed: neither hides that the week has none", () => {
  const days = week(ride("2026-11-16", "Threshold 3x10", 70, "missed"), ride("2026-11-17", "Easy Z2 ride", 60, "done"), ride("2026-11-19", "VO2max 5x4 min", 70, "missed"), ride(sat, "Easy Z2 ride", 60));
  assert.equal(view({ days, today: sat }).text, "On Thursday you missed VO2max 5x4 min. No other key ride this week, done or planned.");
});

test("German, French and Spanish get the whole card in their own words, with the same proposal", () => {
  const de = view({ days: his(), today: sat }, "de");
  assert.equal(de.suggest, sat);
  assert.equal(de.text, "Du hattest Training für Rücken am Dienstag, und heute steht es wieder an. Für Beine gab es diese Woche noch nichts, und geplant ist auch nichts.");
  assert.equal(de.advice, "Möchtest du Rücken gegen Beine heute tauschen?");
  assert.equal(view({ days: his(), today: sat }, "fr").advice, "Remplacer la séance dos par une séance jambes aujourd’hui\u202f?");
  assert.equal(view({ days: his(), today: sat }, "es").advice, "¿Cambiar espalda por piernas hoy?");
  // Two body parts next to a day: the translation keeps them whole.
  const pair = { eventId: null, gymDate: "2026-11-18", title: "Legs", sport: "gym", date: "2026-11-18", suggest: sat, replaces: [], days: [], gap: ["legs"], again: { title: "Back", parts: ["back", "shoulders"], date: "2026-11-17" } };
  assert.match(withLang("de", () => missedWorkoutView(pair, sat)).text, /^Du hattest Training für Rücken und Schultern am Dienstag, und heute/);
  // The free day's question reads as a question in each language.
  const free = { ...pair, again: null, gap: [] };
  assert.deepEqual(["de", "fr", "es"].map(code => withLang(code, () => missedWorkoutView(free, sat)).advice), ["Möchtest du es auf heute verschieben?", "La déplacer à aujourd’hui\u202f?", "¿Moverlo a hoy?"]);
});
