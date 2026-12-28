import test from "node:test";
import assert from "node:assert/strict";
import { generateStrengthPlan } from "../src/strength-generator.js";
import { sessionOf } from "../src/gym-compose.js";
import { relocalizeGymPlans, planNameIn, planLanguage } from "../src/gym-language.js";
import { readGymPlan, writeStrengthPlanToDb, saveGymPlan } from "../src/gym-plan-store.js";
import { L, withLang } from "../src/lang.js";
import { gymSplitFocus } from "../src/week-recalc.js";
import { DELOAD, EASED, HELD_NAME, HELD_NOTE } from "../src/gym-words.js";
import { gymNote } from "../src/week-ai.js";
import { withoutProgression } from "../src/gym-adjust.js";
import { localToday } from "../src/user-time.js";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";

const date = new Date(Date.parse(localToday() + "T12:00:00Z") + 2 * 864e5).toISOString().slice(0, 10);
const shift = n => new Date(Date.parse(date + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const history = [-16, -13, -10, -7, -5, -3].map(shift).flatMap(d => ["Dumbbell Bench Press", "Seated Cable Row", "Leg Press", "Cable Curl"].map(exercise => ({ workout_date: d, exercise, actual_kg: 20, actual_reps: 8, set_no: 1 })));
const context = () => ({ status: "ok", date, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: history, plannedSessions: [] }, athleteState: { status: "active", memories: [] }, trainingSetup: { experience: "regular" } });

test("plan names and the language a plan was written in", () => {
  assert.equal(planNameIn("Pull: back, biceps, deload week", "cs"), "Pull: záda, biceps, odlehčený týden");
  assert.equal(planNameIn("Nohy, po pauze", "en"), "Legs, after a break");
  assert.equal(planNameIn("Upper Body", "cs"), "Upper Body");
  assert.equal(planLanguage([["ADAPTIVNÍ SILOVÝ TRÉNINK", "en"]]), "en");
  assert.equal(planLanguage([["ADAPTIVNÍ SILOVÝ TRÉNINK"], [""], [], ["Poznámka", "Dnes přichází na řadu tahy."]]), "cs");
  assert.equal(planLanguage([["ADAPTIVNÍ SILOVÝ TRÉNINK"], [""], [], ["Poznámka", "Today it's pulling."]]), "en");
});

test("a day to come written in English is rebuilt in Czech with the same exercises; a started one stays", async () => {
  const env = { DB: scopedDb(createD1(), 1), USER_ID: 1 };
  const week = withLang("en", () => generateStrengthPlan(context(), { durationMinutes: 60 }));
  await withLang("en", () => writeStrengthPlanToDb(env.DB, week));
  // A weight changed by hand stays.
  const edited = (await readGymPlan(env.DB, date)).values.map(r => [...r]);
  edited[7][3] = 33;
  await saveGymPlan(env.DB, date, edited);
  const before = await readGymPlan(env.DB, date);
  assert.equal(before.values[0][1], "en");
  const r = await withLang("cs", () => relocalizeGymPlans(env, { build: async () => context(), language: "cs", from: localToday() }));
  assert.equal(r.rebuilt, 1);
  const after = await readGymPlan(env.DB, date);
  assert.equal(after.values[0][1], "cs");
  assert.equal(after.values[2][3], planNameIn(before.values[2][3], "cs"));
  assert.match(after.values[3][1], /[áčěířšůýž]/);
  assert.deepEqual(after.values.slice(4), before.values.slice(4));
  assert.deepEqual(sessionOf({ rows: after.values.slice(7) }).map(e => e.name).sort(), sessionOf({ rows: before.values.slice(7) }).map(e => e.name).sort());
  // Once per language: nothing more to do.
  assert.equal((await relocalizeGymPlans(env, { build: async () => context(), language: "cs" })).rebuilt, 0);

  // A set already ticked: the day stays as it is.
  const env2 = { DB: scopedDb(createD1(), 2), USER_ID: 2 };
  await withLang("en", () => writeStrengthPlanToDb(env2.DB, week));
  const ticked = (await readGymPlan(env2.DB, date)).values.map(r => [...r]);
  ticked[7][6] = 8;
  await saveGymPlan(env2.DB, date, ticked);
  assert.equal((await relocalizeGymPlans(env2, { build: async () => context(), language: "cs" })).rebuilt, 0);

  // Today's plan is the morning coach's; a failed check is tried again.
  const env3 = { DB: scopedDb(createD1(), 3), USER_ID: 3 };
  await withLang("en", () => writeStrengthPlanToDb(env3.DB, week));
  assert.equal((await relocalizeGymPlans(env3, { build: async () => context(), language: "cs", from: date })).rebuilt, 0);
  const failing = { DB: { prepare: () => { throw new Error("D1 down"); } }, USER_ID: 4 };
  await assert.rejects(relocalizeGymPlans(failing, { build: async () => context(), language: "cs" }));
  const env4 = { DB: scopedDb(createD1(), 4), USER_ID: 4 };
  await withLang("en", () => writeStrengthPlanToDb(env4.DB, week));
  assert.equal((await withLang("cs", () => relocalizeGymPlans(env4, { build: async () => context(), language: "cs" }))).rebuilt, 1);
});

test("plans written in German, French and Spanish are read by the same rules", () => {
  const cases = { de: ["Ziehen: Rücken, Bizeps, Deload-Woche", "Beine, nach einer Pause"], fr: ["Tirage : dos, biceps, semaine de décharge", "Jambes, après une pause"], es: ["Tracción: espalda, bíceps, semana de descarga", "Piernas, tras una pausa"] };
  for (const [language, [pull, legs]] of Object.entries(cases)) {
    const shown = planNameIn("Pull: back, biceps, deload week", language).replace(/\u202f/g, " ");
    assert.equal(shown, pull);
    assert.equal(planNameIn(planNameIn("Legs, after a break", language), "en"), "Legs, after a break");
    assert.equal(planNameIn("Nohy, po pauze", language), legs);
    assert.equal(planLanguage([["ADAPTIVNÍ SILOVÝ TRÉNINK", language]]), language);
    assert.equal(gymSplitFocus(pull), "pull");
    assert.equal(gymSplitFocus(legs), "lower");
    assert.ok(HELD_NAME.test(pull) && HELD_NAME.test(legs));
    // Every note a lighter week or a return writes is found again.
    for (const [cs, en] of [["; po nemoci: stejná váha, 3 opakování v rezervě", "; after being ill: same weight, 3 reps in reserve"], ["; po pauze: 3 opakování v rezervě", "; after a break: 3 reps in reserve"], ["; odlehčený týden: 3 opakování v rezervě", "; deload week: 3 reps in reserve"], ["; nízká připravenost: lehčí váha, 3 opakování v rezervě", "; low readiness: lighter weight, 3 reps in reserve"]]) {
      const note = withLang(language, () => L(cs, en));
      assert.notEqual(note, en);
      assert.equal(("kg" + note).match(HELD_NOTE)?.[0], note);
      if (cs.includes("připravenost")) assert.ok(EASED.test(note) && !DELOAD.test(note), language);
    }
  }
});

test("a German plan is rebuilt after a switch to English", async () => {
  const env = { DB: scopedDb(createD1(), 9), USER_ID: 9 };
  await withLang("de", () => writeStrengthPlanToDb(env.DB, generateStrengthPlan(context(), { durationMinutes: 60 })));
  const before = await readGymPlan(env.DB, date);
  assert.equal(before.values[0][1], "de");
  const { rebuilt } = await withLang("en", () => relocalizeGymPlans(env, { build: async () => context() }));
  assert.equal(rebuilt, 1);
  const after = await readGymPlan(env.DB, date);
  assert.equal(after.values[0][1], "en");
  assert.notEqual(after.values[3][1], before.values[3][1]);
});

test("split names, lighter weeks and coach notes are recognised in every language", () => {
  const plain = { de: "Heute bist du ausgeruht.", fr: "Tu es en forme aujourd’hui.", es: "Hoy estás descansado." };
  const detailed = { de: "Kreuzheben mit weniger Sätzen.", fr: "Du soulevé de terre avec moins de séries.", es: "Peso muerto con menos series." };
  for (const language of ["cs", "en", "de", "fr", "es"]) withLang(language, () => {
    assert.equal(gymSplitFocus(L("Horní polovina těla", "Upper Body")), "upper", language);
    assert.equal(gymSplitFocus(L("Dolní polovina těla", "Lower Body")), "lower", language);
    assert.equal(gymSplitFocus(planNameIn("Push: chest, shoulders, triceps", language)), "push", language);
    assert.equal(gymSplitFocus(planNameIn("Pull: back, biceps", language)), "pull", language);
    assert.ok(DELOAD.test(L("; odlehčený týden: 3 opakování v rezervě", "; deload week: 3 reps in reserve")), language);
    const back = "8–10 op.; " + L("po delší pauze lehčeji (", "lighter after a longer break (") + "20 kg → 18 kg)";
    assert.equal(withoutProgression(back), "8–10 op.", language);
    if (plain[language]) assert.equal(gymNote(plain[language] + " " + detailed[language]), plain[language]);
  });
  // Spanish words are no reason to drop an English sentence.
  assert.equal(withLang("en", () => gymNote("We remove one session.")), "We remove one session.");
});
