// Trénink → Svaly → Hard sets (idea C1): the hard sets each muscle group got
// in the last 7 days next to the athlete's own usual range from the 4 weeks
// before. Counted like the muscle freshness on the same screen
// (muscle-fatigue.js fatigueDoses): each work or drop set counts once for the
// exercise's catalogue muscle at RPE 8, scaled by setEffort (less when
// easier, up to 1.5× when harder, once without an RPE), and the muscles that
// help get their share (setMuscles). Only the gym: rides and runs never count.
//
// - The groups are the app's eleven muscle groups (MuscleFreshness.swift
//   FreshnessGroup.layout), in its order.
// - Usual: the average week of the 4 weeks before the last 7 days (only weeks
//   since the first gym day on record), its range 0.9–1.15× the average like
//   Muscle load's usual band (workload-ratio.js USUAL_BAND), in whole sets
//   and including both edges.
// - The range shows once 4 weeks of gym history are on record; before that
//   only the bars ("learning").
// Reads nothing: GET /app/api/training already has 98 days of work sets.
import { L, previewLang } from "./lang.js";
import { setMuscles } from "./muscle-fatigue.js";
import { setEffort } from "./fitness-insights.js";
import { USUAL_BAND } from "./workload-ratio.js";

const DAY = 86400000, WEEKS = 4;
const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / DAY);

// id, members, label, plural (en "are"/cs "jsou"), the noun in "two shoulder sets" / "série na ramena".
export const HARD_SET_GROUPS = [
  { id: "lower_back", members: ["lower_back"], cs: "Spodní záda", en: "Lower back", many: [true, false], set: ["spodní záda", "lower back"] },
  { id: "quads", members: ["quads"], cs: "Přední stehna", en: "Quads", many: [true, true], set: ["přední stehna", "quad"] },
  { id: "hamstrings", members: ["hamstrings"], cs: "Zadní stehna", en: "Hamstrings", many: [true, true], set: ["zadní stehna", "hamstring"] },
  { id: "glutes", members: ["glutes"], cs: "Hýždě", en: "Glutes", many: [true, true], set: ["hýždě", "glute"] },
  { id: "calves", members: ["calves"], cs: "Lýtka", en: "Calves", many: [true, true], set: ["lýtka", "calf"] },
  { id: "hips", members: ["adductors", "abductors"], cs: "Kyčle", en: "Hips", many: [true, true], set: ["kyčle", "hip"] },
  { id: "chest", members: ["chest"], cs: "Hrudník", en: "Chest", many: [false, false], set: ["hrudník", "chest"] },
  { id: "upper_back", members: ["back", "traps"], cs: "Horní záda", en: "Upper back", many: [true, false], set: ["horní záda", "upper back"] },
  { id: "shoulders", members: ["shoulders", "side_delts", "rear_delts"], cs: "Ramena", en: "Shoulders", many: [true, true], set: ["ramena", "shoulder"] },
  { id: "arms", members: ["biceps", "triceps", "forearms"], cs: "Paže", en: "Arms", many: [true, true], set: ["paže", "arm"] },
  { id: "core", members: ["core"], cs: "Střed těla", en: "Core", many: [false, false], set: ["střed těla", "core"] }
];

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = n => WORDS[n] || String(n);
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const join = (list, and) => list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + " " + and + " " + list.at(-1);
const czSets = n => n === 1 ? "série" : n < 5 ? "série" : "sérií";

// sets: completed work and drop sets {workout_date, exercise, rpe} of at least
// the last 35 days; date: today; since: the first gym day on record. Null
// without any gym set on record.
export function hardSets(sets, date, since = null) {
  const rows = (Array.isArray(sets) ? sets : []).map(s => ({ ...s, day: String(s?.workout_date || "").slice(0, 10) })).filter(s => s.day && s.day <= date);
  const first = [since, ...rows.map(s => s.day)].filter(Boolean).sort()[0];
  if (!first) return null;
  // Hard sets per muscle in week w: 0 the last 7 days, 1–4 the weeks before.
  const perWeek = Array.from({ length: WEEKS + 1 }, () => ({}));
  for (const s of rows) {
    const w = Math.floor(daysBetween(s.day, date) / 7);
    if (w > WEEKS) continue;
    const effort = setEffort(s.rpe);
    for (const [muscle, share] of Object.entries(setMuscles(s.exercise))) perWeek[w][muscle] = (perWeek[w][muscle] || 0) + share * effort;
  }
  const historyDays = daysBetween(first, date) + 1, ready = historyDays >= WEEKS * 7;
  // The weeks before this one that lie on or after the first gym day.
  const usualWeeks = Array.from({ length: WEEKS }, (_, i) => i + 1).filter(w => shift(date, -7 * w) >= first);
  const groups = HARD_SET_GROUPS.map(g => {
    const sum = w => g.members.reduce((t, m) => t + (perWeek[w][m] || 0), 0);
    const week = Math.round(sum(0));
    if (!ready) return { id: g.id, label: L(g.cs, g.en), week, low: null, high: null, level: null };
    const usual = usualWeeks.reduce((t, w) => t + sum(w), 0) / Math.max(1, usualWeeks.length);
    const low = Math.floor(usual * USUAL_BAND.low), high = Math.max(low, Math.ceil(usual * USUAL_BAND.high));
    const level = !(usual > 0) && !week ? "none" : week < low ? "below" : week > high ? "above" : "usual";
    return { id: g.id, label: L(g.cs, g.en), week, low, high, level };
  });
  const any = groups.some(g => g.week > 0), below = HARD_SET_GROUPS.filter((g, i) => groups[i].level === "below");
  const weeks = Math.floor(historyDays / 7);
  const text = !ready
    ? L(`Obvyklý rozsah uvidíš po 4 týdnech. Zatím: ${weeks === 1 ? "1 týden" : weeks + " týdny"}.`, `Your usual range appears after 4 weeks. So far: ${weeks === 1 ? "1 week" : weeks + " weeks"}.`)
    : !any ? L("Za posledních 7 dní žádné série v posilovně.", "No gym sets in the last 7 days.")
    : below.length ? belowText(below)
    : L("Všechny svaly v obvyklém rozsahu.", "All muscles in your usual range.");
  return {
    state: !ready ? "learning" : any ? "ready" : "empty",
    weeks, text, advice: ready && any ? advice(below, groups) : null, groups
  };
}

function belowText(below) {
  if (below.length > 3) return L(`${below.length} svalových partií je pod obvyklým rozsahem.`, `${below.length} muscle groups are below your usual.`);
  // English joins the names into the sentence; the other languages list them after a colon.
  if (previewLang()) return L("", `Below your usual: ${below.map(g => L(g.cs, g.en)).join(", ")}.`);
  const many = i => below.length > 1 || below[0].many[i];
  const cs = capital(join(below.map(g => g.cs.toLowerCase()), "a")), en = capital(join(below.map(g => g.en.toLowerCase()), "and"));
  return L(`${cs} ${many(0) ? "jsou" : "je"} pod obvyklým rozsahem.`, `${en} ${many(1) ? "are" : "is"} below your usual.`);
}

// "Two shoulder sets and two arm sets bring both back to your usual."
function advice(below, groups) {
  if (!below.length || below.length > 3) return null;
  const missing = below.map(g => ({ g, n: groups.find(x => x.id === g.id).low - groups.find(x => x.id === g.id).week }));
  if (previewLang()) return L("", `Sets missing to your usual: ${missing.map(({ g, n }) => `${L(g.cs, g.en)} (${n})`).join(", ")}.`);
  const en = capital(join(missing.map(({ g, n }) => `${word(n)} ${g.set[1]} set${n === 1 ? "" : "s"}`), "and"));
  const one = missing.length === 1, single = one && missing[0].n === 1;
  const cs = join(missing.map(({ g, n }) => `${n} ${czSets(n)} na ${g.set[0]}`), "a");
  return L(`Do obvyklého rozsahu chybí ${cs}.`, `${en} ${single ? "brings" : "bring"} ${one ? "it" : missing.length === 2 ? "both" : "them"} back to your usual.`);
}
