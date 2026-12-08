// Gym plans are written in the language of the request or job that made them
// (the week plan builds days ahead). After the app's language changed, a day
// still to come showed "Pull: back, biceps" and an English rationale in the
// Czech app (1.1.1 check). Such a day, not started yet, is rebuilt in the
// language now: the same exercises and set counts, as the morning coach does
// (gym-morning.js), in one conditional write, so a set logged meanwhile wins.
import { lang } from "./lang.js";
import { localToday } from "./user-time.js";
import { generateStrengthPlan } from "./strength-generator.js";
import { replaceStrengthPlanInDb, readGymPlan } from "./gym-plan-store.js";
import { sessionOf } from "./gym-compose.js";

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

// A stored plan name in `language`; "Nohy" / "Legs" only as the whole name or its start.
export function planNameIn(name, language) {
  let out = String(name || "");
  for (const [cs, en] of NAME_PARTS) out = language === "en" ? out.split(cs).join(en) : out.split(en).join(cs);
  return language === "en" ? out.replace(/^Nohy(?=$|,)/, "Legs") : out.replace(/^Legs(?=$|,)/, "Nohy");
}

// The language a stored plan was written in: its mark (planValues), else its rationale.
export function planLanguage(values) {
  const mark = values?.[0]?.[1];
  if (mark === "cs" || mark === "en") return mark;
  const text = String(values?.[3]?.[1] || "") + " " + String(values?.[1]?.[0] || "");
  return text.trim() ? (/[áčďéěíňóřšťúůýž]/i.test(text) ? "cs" : "en") : null;
}

const DONE = new Set(["TRUE", "true", "1", "ANO", "ano", "✓", "☑"]);
const started = values => values.slice(7).some(r => DONE.has(String(r?.[8] ?? "").trim()));

// Once per user and language in an isolate: the check reads the days to come.
const checked = new Map();

export async function relocalizeGymPlans(env, { build, language = lang(), from = localToday() } = {}) {
  const key = String(env.USER_ID);
  if (checked.get(key) === language) return { rebuilt: 0 };
  checked.set(key, language);
  const { results = [] } = await env.DB.prepare("SELECT workout_date, values_json FROM gym_plans WHERE user_id=? AND workout_date>=? ORDER BY workout_date LIMIT 21").bind(env.USER_ID, from).all();
  let rebuilt = 0;
  for (const row of results) {
    let values;
    try { values = JSON.parse(row.values_json); } catch { continue; }
    if (!Array.isArray(values) || values.length < 8 || started(values)) continue;
    const written = planLanguage(values);
    if (!written || written === language) continue;
    const exercises = sessionOf({ rows: values.slice(7) });
    if (!exercises.length) continue;
    const context = await build(env, row.workout_date);
    if (context?.status !== "ok") continue;
    const name = planNameIn(String(values[2]?.[3] || "").trim(), language) || null;
    const plan = generateStrengthPlan(context, { durationMinutes: Number(values[4]?.[1]) || 60, coachSession: { exercises, name, why: null } });
    delete plan.swaps;
    if (!await replaceStrengthPlanInDb(env.DB, plan, values)) continue;
    rebuilt++;
    // The morning coach still takes the day: its mark follows the rebuilt plan.
    const now = await readGymPlan(env.DB, row.workout_date);
    await env.DB.prepare("UPDATE gym_coach_pending SET source_json=? WHERE user_id=? AND workout_date=? AND source_json=?").bind(JSON.stringify(now.values), env.USER_ID, row.workout_date, row.values_json).run().catch(() => {});
  }
  return { rebuilt };
}
