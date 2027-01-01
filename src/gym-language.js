// Gym plans are written in the language of the request or job that made them
// (the week plan builds days ahead). After the app's language changed, a day
// still to come showed "Pull: back, biceps" and an English rationale in the
// Czech app (1.1.1 check). Such a day, nothing logged yet, gets its name and
// rationale in the language now. Its sets stay exactly as stored (edits,
// swaps, typed reps), in one conditional write, so a change meanwhile wins.
import { L, textLang, withLang } from "./lang.js";
import { localToday } from "./user-time.js";
import { generateStrengthPlan } from "./strength-generator.js";
import { sessionOf } from "./gym-compose.js";
import { routineMinutes } from "./stretching.js";
import { renamedPlan } from "./strength-normalization.js";

// The fixed parts of plan names (strength-generator.js), Czech and English.
const NAME_PARTS = [
  ["Push: prsa, ramena, triceps", "Push: chest, shoulders, triceps"],
  ["Pull: záda, biceps", "Pull: back, biceps"],
  ["Full Body s rezervou", "Full Body with reserve"],
  ["Cílený trénink: ", "Targeted workout: "],
  [", odlehčený týden", ", deload week"],
  [", po nemoci", ", after being ill"],
  [", po pauze", ", after a break"],
  [", lehčí den", ", lighter day"],
  ["Dnešní trénink", "Today's workout"]
];

const LANGUAGES = ["cs", "en", "de", "fr", "es"];
const partIn = ([cs, en], language) => withLang(language, () => L(cs, en));

// A stored plan name in `language`, whichever of ours it was written in;
// "Nohy" / "Legs" only as the whole name or its start.
export function planNameIn(name, language) {
  let out = String(name || "");
  for (const part of NAME_PARTS) for (const from of LANGUAGES) if (from !== language) out = out.split(partIn(part, from)).join(partIn(part, language));
  const legs = ["Nohy", "Legs"];
  for (const from of LANGUAGES) { const word = partIn(legs, from); if (out === word || out.startsWith(word + ",")) return partIn(legs, language) + out.slice(word.length); }
  return out;
}

// The language a stored plan was written in: its mark (planValues), else its rationale
// (plans without a mark are from before the other languages, so Czech or English).
export function planLanguage(values) {
  const mark = values?.[0]?.[1];
  if (LANGUAGES.includes(mark)) return mark;
  const text = String(values?.[3]?.[1] || "") + " " + String(values?.[1]?.[0] || "");
  return text.trim() ? (/[áčďéěíňóřšťúůýž]/i.test(text) ? "cs" : "en") : null;
}

// Logged as in gym-plan-store.js: a set ticked or with reps typed.
const DONE = new Set(["TRUE", "true", "1", "ANO", "ano", "✓", "☑"]);
const logged = values => values.slice(7).some(r => DONE.has(String(r?.[8] ?? "").trim()) || Number(r?.[6]) > 0);

// Once per user and language in an isolate: the check reads the days after
// today (today's plan is the morning coach's, gym-morning.js).
// Marked only after a check that ran through, so a failed read is tried again.
const checked = new Map();

export async function relocalizeGymPlans(env, { build, language = textLang(), from = localToday() } = {}) {
  const key = String(env.USER_ID);
  if (checked.get(key) === language) return { rebuilt: 0 };
  const { results = [] } = await env.DB.prepare("SELECT workout_date, values_json FROM gym_plans WHERE user_id=? AND workout_date>? ORDER BY workout_date LIMIT 21").bind(env.USER_ID, from).all();
  let rebuilt = 0, failed = false;
  for (const row of results) {
    try {
      const values = renamedPlan(JSON.parse(row.values_json));
      if (!Array.isArray(values) || values.length < 8 || logged(values)) continue;
      const written = planLanguage(values);
      if (!written || written === language) continue;
      const name = planNameIn(String(values[2]?.[3] || "").trim(), language);
      // The rationale as the rules write it for these exercises on that day.
      const exercises = sessionOf({ rows: values.slice(7) });
      if (!exercises.length) continue;
      // Without the day's context the old text stays, and the next request tries again.
      const context = await build(env, row.workout_date);
      if (context?.status !== "ok") { failed = true; continue; }
      const rationale = generateStrengthPlan(context, { durationMinutes: (Number(values[4]?.[1]) || 60) + routineMinutes(values), weekSession: true, coachSession: { exercises, name: name || null, why: null } }).rationale;
      const next = values.map(r => Array.isArray(r) ? [...r] : r);
      next[0] = [values[0]?.[0] ?? "ADAPTIVNÍ SILOVÝ TRÉNINK", language];
      if (name) {
        next[1] = [name + "  •  " + row.workout_date.split("-").reverse().join(". ")];
        next[2][3] = name;
      }
      next[3] = ["Poznámka", String(rationale || "").trim()];
      const json = JSON.stringify(next);
      const saved = await env.DB.prepare("UPDATE gym_plans SET values_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND workout_date=? AND values_json=?").bind(json, env.USER_ID, row.workout_date, row.values_json).run();
      if (saved.meta?.changes !== 1) continue;
      rebuilt++;
      // The morning coach still takes the day: its mark follows the plan.
      await env.DB.prepare("UPDATE gym_coach_pending SET source_json=? WHERE user_id=? AND workout_date=? AND source_json=?").bind(json, env.USER_ID, row.workout_date, row.values_json).run().catch(() => {});
    } catch (error) {
      failed = true;
      console.error("Gym relocalize day failed", error.message);
    }
  }
  if (!failed) checked.set(key, language);
  return { rebuilt };
}
