// What a coach would call nonsense, looked for in every simulated week. Each rule returns findings
// { rule, athlete, date, detail }; the thresholds are deliberately wide, so a hit is worth reading.
import { intervalStart } from "../../src/week-planner.js";

const by = (list, key) => list.reduce((m, x) => ((m[key(x)] ||= []).push(x), m), {});
const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);
export const MUSCLES = ["chest", "back", "quads", "hamstrings", "glutes", "shoulders", "side_delts", "biceps", "triceps", "calves", "core"];

export const RULES = {
  error: "A planner threw an error",
  over_time: "Sessions of a day longer than the free time",
  chip_mismatch: "The workout is more than 15 min and 25 % off the length the week shows",
  key_softened: "A key session of the plan came out easy on a fresh morning (a swim plan's technique and distance count as easy)",
  long_hard: "The long easy session of the week came out as intervals",
  detraining: "Fitness (CTL) down by 15 % or more over the twelve weeks without a break or illness",
  stagnation: "The week in weeks 10 to 12 no longer than in weeks 1 to 3 (10 % at most), time to spare",
  hard_row: "Three or more hard endurance days in a row",
  beginner_hard: "Intervals for a beginner before three weeks with two sessions of the sport",
  run_jump: "Weekly running up by more than 30 % and 30 min over the best of the four weeks before",
  long_run_jump: "One run longer by more than 15 % and 10 min than any in the 30 days before",
  recovery_not_lighter: "A recovery week not at least 10 % lighter than the week before",
  recovery_hard: "The hardest intervals of the block in a recovery week",
  long_shorter: "The long session is shorter than another session of the same sport that week",
  taper_heavy: "Race week with more than 80 % of the usual load",
  hard_before_race: "A hard session the day before the race",
  no_race: "Race day without the race",
  sick_training: "A session while sick or on a break",
  back_too_hard: "Hard or long within the easy days after an illness",
  empty_week: "A week with no session although the athlete is well",
  empty_day: "A chosen sport day without a workout",
  peak_too_low: "The longest session before the race is far too short for it",
  week_monotone: "The same workout four or more times in three weeks (hard ones)",
  gym_empty: "A gym day without a session",
  gym_long: "The gym session over the asked length by more than 5 min",
  gym_short: "The gym session under 70 % of the asked length",
  gym_cut: "The gym plan's exercises left out for the time",
  gym_sets_cut: "Fewer sets than the gym plan's week says",
  gym_muscle_missing: "A muscle group with no direct set in four weeks (3+ gym days a week)",
  gym_low_volume: "Muscle plan with fewer than 6 sets a week for a muscle group it trains",
  gym_kg_jump: "The load up by more than 20 % and 5 kg between two sessions of an exercise",
  gym_kg_drop: "The load down by more than 30 % and 5 kg without a lighter week",
  gym_flat: "No heavier load in eight weeks although every session was done",
  gym_same_leg_day: "Heavy legs the day before a key or long ride or run",
  gym_duplicate: "Two exercises of the same movement in a short session",
  kcal_low: "Food target under the resting energy",
  kcal_high: "Food target over 5000 kcal or over 3.2 times the resting energy",
  kcal_jump: "Two days with the same training more than 25 % apart in calories",
  kcal_rest_higher: "A rest day with more food than a training day of the same week"
};
const bmr = a => 10 * a.weight + 6.25 * a.height - 5 * a.age + (a.sex === "male" ? 5 : -161);
const LONG_NEED = { "run-half": 85, "run-marathon": 140, "run-ultra": 180, "run-10k": 55, "ride-granfondo": 210, "ride-mtb": 150, "tri-half": 150, "tri-full": 240 };

export function check(sim) {
  const { athlete: a, days, weeks, errors } = sim, out = [], hit = (rule, date, detail) => out.push({ rule, athlete: a.id, date, detail });
  const flat = days.flatMap(d => d.sessions.map(s => ({ ...s, date: d.date, day: d }))), endurance = flat.filter(s => s.sport !== "gym"), gym = flat.filter(s => s.sport === "gym");
  const shift = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const monday = d => shift(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7));
  const datesOf = sport => [...sim.before.filter(d => d.sports?.includes(sport)).map(d => d.date), ...days.filter(d => d.sessions.some(s => s.sport === sport && s.done)).map(d => d.date)];
  const noviceEarly = s => !intervalStart(datesOf(s.sport), monday(s.date)).ready;
  for (const e of errors) hit("error", e.date, `${e.where}: ${e.message}`);
  for (const d of days) {
    const total = sum(d.sessions, s => s.minutes);
    if (total > d.free + 10 && !d.sessions.some(s => s.planKind === "race")) hit("over_time", d.date, `${total} min, ${d.free} min free: ${d.sessions.map(s => s.sport + " " + s.minutes).join(" + ")}`);
    if (["sick", "injured", "on_break"].includes(d.state)) { if (d.sessions.length) hit("sick_training", d.date, d.sessions.map(s => s.sport).join()); }
  }
  for (const s of endurance) {
    if (s.minutes && s.planKind !== "race" && Math.abs(s.minutes - s.chip) > 15 && Math.abs(s.minutes - s.chip) > .25 * s.chip) hit("chip_mismatch", s.date, `${s.sport} ${s.role}: week ${s.chip} min, workout ${s.minutes} min (${s.name})`);
    if (!s.minutes) hit("empty_day", s.date, `${s.sport} ${s.role} ${s.chip} min has no workout`);
    if (s.role === "long" && s.hard && !/long|mp|progressive/.test(s.family || "")) hit("long_hard", s.date, `${s.sport} long ${s.chip} min came as ${s.name}`);
    if (s.planKind === "quality" && !s.hard && s.zone === "green") hit("key_softened", s.date, `${s.sport} plan quality ${s.chip} min came as ${s.name}`);
    if (a.level === "beginner" && s.sport !== "gym" && s.hard && s.role !== "race" && noviceEarly(s)) hit("beginner_hard", s.date, `${s.sport} ${s.name}`);
  }
  let row = 0;
  for (const d of days) { const h = d.sessions.filter(s => s.sport !== "gym" && s.hard && s.done); row = h.length ? row + 1 : 0; if (row === 3) hit("hard_row", d.date, h.map(s => s.sport + " " + s.name).join()); }
  // Weeks
  const inWeek = w => endurance.filter(s => s.date >= w.start && s.date < shift(w.start, 7)), load = w => sum(inWeek(w).filter(s => s.done), s => s.tss);
  const runWeek = from => sum(endurance.filter(s => s.done && s.sport === "run" && s.date >= from && s.date < shift(from, 7)), s => s.minutes) + sum(sim.before.filter(d => d.date >= from && d.date < shift(from, 7)), d => d.run);
  const runs = [...sim.before.filter(d => d.run).map(d => ({ date: d.date, minutes: d.run })), ...endurance.filter(s => s.sport === "run" && s.done)];
  weeks.forEach((w, i) => {
    const list = inWeek(w), away = days.some(d => d.date >= w.start && d.date < shift(w.start, 7) && d.state), prev = weeks[i - 1];
    if (!list.length && a.kinds.length && !away) hit("empty_week", w.start, w.warnings.join(" / ") || "no items");
    const now = runWeek(w.start), best = Math.max(...[1, 2, 3, 4].map(k => runWeek(shift(w.start, -7 * k))));
    if (now > best * 1.3 && now > best + 30 && best > 0) hit("run_jump", w.start, `${Math.round(best)} → ${Math.round(now)} min a week`);
    if (w.phase === "recovery" && prev && !away && !days.some(d => d.date >= prev.start && d.date < w.start && d.state)) {
      const planned = x => sum(inWeek(x), s => s.tss); if (planned(prev) > 0 && planned(w) > planned(prev) * .9) hit("recovery_not_lighter", w.start, `TSS ${planned(prev)} → ${planned(w)}`);
      const top = x => Math.max(0, ...inWeek(x).filter(s => s.hard).map(s => s.difficulty || 0)); if (top(w) > top(prev) + .3 && top(prev) > 0) hit("recovery_hard", w.start, `difficulty ${top(prev)} → ${top(w)} (${list.filter(s => s.hard).map(s => s.name).join()})`);
    }
    for (const [sport, ss] of Object.entries(by(list, s => s.sport))) { const long = ss.find(s => s.role === "long"), more = long && ss.find(s => s !== long && s.role !== "race" && s.minutes > long.minutes + 5); if (more) hit("long_shorter", long.date, `${sport}: long ${long.minutes} min, ${more.role} ${more.minutes} min`); }
  });
  runs.forEach(r => { if (r.date < weeks[0].start || r.role === "race" || r.planKind === "race") return; const before = runs.filter(x => x.date < r.date && x.date >= shift(r.date, -30)); const longest = Math.max(0, ...before.map(x => x.minutes)); if (longest && r.minutes > longest * 1.15 && r.minutes > longest + 10) hit("long_run_jump", r.date, `${Math.round(longest)} → ${r.minutes} min`); });
  const race = endurance.find(s => s.planKind === "race" || s.role === "race");
  if (race) {
    const before = endurance.filter(s => s.date === shift(race.date, -1) && s.hard); if (before.length) hit("hard_before_race", race.date, before.map(s => s.name).join());
    const need = LONG_NEED[a.plan], lead = endurance.filter(s => s.sport === (/^tri|granfondo|mtb/.test(a.plan) ? "ride" : "run") && s.date < race.date && s.done && s.role !== "race"), top = Math.max(0, ...lead.map(s => s.minutes));
    if (need && top < need) hit("peak_too_low", race.date, `${a.plan}: longest ${top} min, free ${Math.max(...a.minutes)} min, a coach wants about ${need}`);
  }
  const hardNames = {}; for (const s of endurance.filter(s => s.hard && s.planKind !== "race")) { (hardNames[s.name] ||= []).push(s.date); const near = hardNames[s.name].filter(d => d > shift(s.date, -21)); if (near.length === 4) hit("week_monotone", s.date, `${s.name} ${near.length}× in three weeks`); }
  // Twelve weeks as a whole
  if (a.kinds.length && !a.event && !a.gymDays && weeks.length >= 12) {
    const minutes = (from, to) => sum(endurance.filter(s => s.date >= weeks[from].start && s.date < shift(weeks[to - 1].start, 7)), s => s.minutes), first = minutes(0, 3), last = minutes(9, 12), racing = Boolean(race);
    if (days.at(-1).ctl < sim.startCtl * .85) hit("detraining", days.at(-1).date, `CTL ${sim.startCtl} → ${days.at(-1).ctl}, ${Math.round(first / 3)} → ${Math.round(last / 3)} min a week, free ${sum(a.minutes, x => x)} min`);
    if (!racing && last <= first * 1.1 && last / 3 < .6 * sum(a.minutes, x => x)) hit("stagnation", days.at(-1).date, `${Math.round(first / 3)} → ${Math.round(last / 3)} min a week, free ${sum(a.minutes, x => x)} min`);
  }
  // Gym
  for (const s of gym) {
    if (s.none) { hit("gym_empty", s.date, `${s.asked} min left of ${s.day.free}`); continue; }
    if (s.minutes > s.asked + 5) hit("gym_long", s.date, `${s.minutes} of ${s.asked} min`);
    if (s.minutes < s.asked * .7) hit("gym_short", s.date, `${s.minutes} of ${s.asked} min, ${s.exercises.length} exercises (${s.name})`);
    if (s.phase && !s.phase.test && !s.deload) {
      if (s.exercises.length < s.phase.wanted) hit("gym_cut", s.date, `${s.exercises.length} of ${s.phase.wanted} at ${s.asked} min; left out: ${s.phase.slots.filter(slot => !slot.some(n => s.exercises.some(e => e.name === n))).map(slot => slot[0]).join(", ")}`);
      const most = Math.max(...s.exercises.map(e => e.sets)); if (most < s.phase.sets) hit("gym_sets_cut", s.date, `plan ${s.phase.sets} sets, at most ${most} at ${s.asked} min`);
    }
    const next = days.find(d => d.date === shift(s.date, 1)), key = next?.sessions.find(x => ["ride", "run"].includes(x.sport) && (x.hard || x.role === "long" && x.minutes >= 90)), legs = s.exercises.filter(e => ["quads", "hamstrings", "glutes"].includes(e.muscle));
    if (key && sum(legs, e => e.sets) >= 7) hit("gym_same_leg_day", s.date, `${sum(legs, e => e.sets)} leg sets, tomorrow ${key.sport} ${key.name}`);
  }
  const trained = gym.filter(s => !s.none), gymWeeks = new Set(trained.map(s => weeks.find(w => s.date >= w.start && s.date < shift(w.start, 7)).week)).size;
  if (a.gymDays >= 3 && trained.length) for (const [from, to] of [[0, 28], [28, 56], [56, 84]]) {
    const part = trained.filter(s => s.date >= shift(weeks[0].start, from) && s.date < shift(weeks[0].start, to)); if (part.length < 8) continue;
    const missing = MUSCLES.filter(m => !part.some(s => s.exercises.some(e => e.muscle === m))); if (missing.length) hit("gym_muscle_missing", shift(weeks[0].start, from), `${missing.join(", ")} (${part.length} sessions of about ${part[0].asked} min)`);
    if (a.gymPlan === "gym-muscle") { const low = MUSCLES.map(m => [m, sum(part, s => sum(s.exercises.filter(e => e.muscle === m), e => e.sets)) / 4]).filter(([, n]) => n > 0 && n < 6); if (low.length) hit("gym_low_volume", shift(weeks[0].start, from), low.map(([m, n]) => m + " " + n.toFixed(1)).join(", ")); }
  }
  const byExercise = {}; for (const s of trained) for (const e of s.exercises) (byExercise[e.name] ||= []).push({ ...e, date: s.date, deload: s.deload, done: s.done });
  for (const [name, list] of Object.entries(byExercise)) for (let i = 1; i < list.length; i++) {
    const p = list[i - 1], n = list[i]; if (p.first || n.first || p.deload || n.deload || !p.kg || !n.kg) continue;
    if (n.kg > p.kg * 1.2 && n.kg > p.kg + 5) hit("gym_kg_jump", n.date, `${name} ${p.kg} → ${n.kg} kg (${p.reps} → ${n.reps})`);
    if (n.kg < p.kg * .7 && n.kg < p.kg - 5) hit("gym_kg_drop", n.date, `${name} ${p.kg} → ${n.kg} kg (${p.reps} → ${n.reps})`);
  }
  if (gymWeeks >= 10 && !a.event) for (const [name, list] of Object.entries(byExercise)) { const held = list.filter(e => e.kg && !e.first && !e.deload); if (held.length >= 10 && held.at(-1).kg <= held[0].kg && String(held.at(-1).reps) === String(held[0].reps)) hit("gym_flat", held.at(-1).date, `${name} ${held[0].kg} kg on ${held[0].date}, ${held.at(-1).kg} kg on ${held.at(-1).date}`); }
  // Food
  const rest = bmr(a);
  for (const w of weeks) {
    const ds = days.filter(d => d.date >= w.start && d.date < shift(w.start, 7) && d.kcal?.target);
    for (const d of ds) { if (d.kcal.target < rest * .97) hit("kcal_low", d.date, `${d.kcal.target} kcal, resting ${Math.round(rest)} (${a.goal})`); if (d.kcal.target > 5000 && d.kcal.target > 3.2 * rest || d.kcal.target > 3.5 * rest) hit("kcal_high", d.date, `${d.kcal.target} kcal, resting ${Math.round(rest)}, training ${sum(d.sessions, s => s.done ? s.minutes : 0)} min`); }
    const idle = ds.filter(d => !d.sessions.some(s => s.done)), busy = ds.filter(d => sum(d.sessions, s => s.done ? s.minutes : 0) >= 45);
    if (idle.length && busy.length && Math.max(...idle.map(d => d.kcal.target)) > Math.min(...busy.map(d => d.kcal.target)) + 50) hit("kcal_rest_higher", w.start, `rest ${Math.max(...idle.map(d => d.kcal.target))}, training ${Math.min(...busy.map(d => d.kcal.target))}`);
  }
  return out;
}
