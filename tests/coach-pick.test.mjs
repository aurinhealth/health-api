import test from "node:test";
import assert from "node:assert/strict";
import { rankOptions, lateOptions, pickEvening, markEvening, savePick, eveningPhase, saunaSigns, dayChoice, doneSentence, setLess, lessKinds, pickSignature, storedDetails, storeDetails, workoutLines, gymLines, gymPart, namedGym } from "../src/coach-pick.js";
import { generateStrengthPlan } from "../src/strength-generator.js";
import { createD1 } from "./helpers/d1.mjs";
import { withLang } from "../src/lang.js";
import { scopedDb } from "../src/tenancy.js";

const coach = (status, kind = "tempo", minutes = 65, lower = 0, reasons = []) => ({ readiness: { status, score: 70, reasons }, recommendation: { session: { kind, durationMinutes: minutes } }, load: { lowerBodyGymSignals48h: lower } });

test("a rested cyclist gets the ride the coach chose, the rest under Jiné možnosti", () => {
  const r = rankOptions({ ride: coach("green"), run: coach("green", "endurance", 40), mainSport: "cycling", sports: ["ride", "run", "strength"] });
  assert.equal(r.options[0].kind, "ride");
  assert.equal(r.options[0].title, "Kolo: tempo");
  assert.equal(r.options[0].best, true);
  assert.equal(r.options[0].action, "library");
  assert.deepEqual(r.options.map(o => o.kind).sort(), ["gym", "rest", "ride", "run", "sauna", "swim"]);
});

test("a bad night recommends a day off with a walk, the sauna second at most, and says why", () => {
  const r = rankOptions({ ride: coach("red", "recovery", 30, 0, ["spánek 5,8 h z potřebných 7,5 h"]), run: coach("red", "recovery"), mainSport: "cycling", sports: ["ride"] });
  assert.equal(r.options[0].kind, "rest");
  assert.equal(r.options[0].title, "Volno");
  assert.match(r.options[0].detail, /Procházka/);
  assert.equal(r.options[1].kind, "sauna");
  // Declined days off still never put the sauna first on a red day.
  const declined = rankOptions({ ride: coach("red", "recovery"), run: coach("red", "recovery"), mainSport: "cycling", sports: ["ride"], declines: [{ top: "rest" }, { top: "rest" }, { top: "rest" }] });
  assert.equal(declined.options[0].kind, "rest");
  assert.match(r.options[0].reason, /^Spánek 5,8 h/);
  assert.equal(r.options[0].action, "accept");
});

test("tired legs make the gym upper body; declines push an option down", () => {
  const r = rankOptions({ ride: coach("yellow", "endurance", 60, 2), run: coach("yellow", "endurance"), mainSport: "strength", sports: ["strength", "ride"] });
  const gym = r.options.find(o => o.kind === "gym");
  assert.equal(gym.title, "Posilovna na horní polovinu");
  const declined = rankOptions({ ride: coach("yellow", "endurance", 60, 2), run: coach("yellow", "endurance"), mainSport: "strength", sports: ["strength", "ride"], declines: [{ top: r.options[0].kind }, { top: r.options[0].kind }, { top: r.options[0].kind }] });
  assert.notEqual(declined.options[0].kind, r.options[0].kind);
});

test("a workout done today turns the pick to recovery", () => {
  const r = rankOptions({ ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"], today: ["ride"] });
  assert.ok(["rest", "sauna"].includes(r.options[0].kind));
});

test("the reason speaks of quality only when the pick is a hard session", () => {
  assert.match(rankOptions({ ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"] }).options[0].reason, /kvalitu/);
  const easy = rankOptions({ ride: coach("green", "endurance", 90), run: coach("green", "endurance"), mainSport: "cycling", sports: ["ride"] }).options[0];
  assert.equal(easy.kind, "ride");
  assert.doesNotMatch(easy.reason, /kvalitu/);
  assert.match(easy.reason, /klidném tempu/);
});

test("Doporučení trenéra builds the ride and run like the library's proposal (plan, role, free time, abilities)", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  // The ranked options (pickBase), kept under the data version by the route.
  const base = src.slice(src.indexOf("async function pickBase"), src.indexOf("function loadCoachInputs("));
  assert.match(base, /defaultDayCoach\(env,\{\.\.\.inputs,athleteState:athlete\},date,'ride',week\)/);
  const route = src.slice(src.indexOf("if(url.pathname==='/app/api/coach/pick')"), src.indexOf("if(url.pathname==='/app/api/coach/check-in'"));
  // The athlete's state (a memory from the chat changes no data version) and the day's decision are part of the key.
  assert.match(route, /cached\(env,ctx,'pick-base:'\+date\+':'\+\(late\?'late:':''\)\+textHash\(JSON\.stringify\(\[athlete\?\?null,call\]\)\),\(\)=>pickBase\(env,ctx,internalAuth,date,athlete,late\?hour:null,call\)\)/);
  assert.match(route, /readDayDecision\(env\.DB,env\.USER_ID,date\)/);
  const helper = src.slice(src.indexOf("async function defaultDayCoach"), src.indexOf("// The athlete's ratings since a day"));
  for (const part of [/targetFor\(targets,date,sport\)/, /roleFor\(prefs,date,sport/, /trainingBudget\(prefs,date/, /capabilitiesWithLevel\(env\.DB,sport\)/]) assert.match(helper, part);
});

test("after a ride the activity says what was done, then recommends stretching", () => {
  const r = rankOptions({ ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"], today: ["ride"], done: [{ kind: "ride", minutes: 67, tss: 74 }] });
  const best = r.options[0];
  assert.equal(best.kind, "rest");
  assert.equal(best.title, "Protažení");
  assert.equal(best.detail, "15 min, večer procházka 30 min");
  assert.equal(best.reason, "Dnes máš za sebou kolo, 1 h 07, 74 TSS. Doporučuju 15 minut protažení a večer lehkou procházku.");
  assert.equal(doneSentence([{ kind: "run", minutes: 40 }]), "Dnes máš za sebou běh, 40 min.");
});

test("Doporučovat méně is kept per athlete and can be undone", async () => {
  const db = scopedDb(createD1(), 1);
  await setLess(db, 1, "sauna");
  await setLess(db, 1, "swim");
  assert.deepEqual((await lessKinds(db, 1)).sort(), ["sauna", "swim"]);
  await setLess(db, 1, "sauna", false);
  assert.deepEqual(await lessKinds(db, 1), ["swim"]);
  await assert.rejects(setLess(db, 1, "golf"));
});

test("the ready workouts are reused only while the options stay the same", async () => {
  const db = scopedDb(createD1(), 1);
  const a = rankOptions({ ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"] });
  const sig = pickSignature(a);
  await storeDetails(db, 1, "2026-10-14", sig, { ride: { minutes: 65 } });
  assert.deepEqual(await storedDetails(db, 1, "2026-10-14", sig), { ride: { minutes: 65 } });
  const b = rankOptions({ ride: coach("red", "recovery", 30), run: coach("red", "recovery"), mainSport: "cycling", sports: ["ride"] });
  assert.equal(await storedDetails(db, 1, "2026-10-14", pickSignature(b)), null);
});

test("the lines of a workout and a gym plan", () => {
  const steps = [{ repeats: 1, steps: [{ durationSeconds: 600, percentLow: 50, percentHigh: 60, wattsLow: 130, wattsHigh: 156 }] }, { repeats: 3, steps: [{ durationSeconds: 480, percentLow: 80, percentHigh: 85, wattsLow: 208, wattsHigh: 221, note: "tempo" }, { durationSeconds: 180, percentLow: 50, percentHigh: 55 }] }, { repeats: 1, steps: [{ durationSeconds: 300, percentLow: 50, percentHigh: 55, wattsLow: 130, wattsHigh: 143 }] }];
  assert.deepEqual(workoutLines(steps, "ride"), [["Rozjetí", "10 min, 143 W"], ["3 × tempo", "8 min, 215 W"], ["Vyjetí", "5 min, 137 W"]]);
  assert.deepEqual(gymLines([["Typ", "Cvik"], ["WORK", "Bench press", 1, "70", 8], ["WORK", "Bench press", 2, "70", 8], ["WARMUP", "Bench press", 1, "40", 10], ["WORK", "Shyby", 1, "", 6]]), [["Bench press", "2 × 8, 70 kg"], ["Shyby", "1 × 6"]]);
});

test("Aktivita dne asks for the ready workouts only when the options change, the AI only for the best", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const route = src.slice(src.indexOf("if(url.pathname==='/app/api/coach/pick')"), src.indexOf("if(url.pathname==='/app/api/coach/check-in'"));
  // The stored workouts count only for the day's signature (read alongside the ranking).
  assert.match(route, /signing=baseLoading\.then\(b=>pickSignature\(b\.day\)\)/);
  assert.match(route, /storedDetails\(env\.DB,env\.USER_ID,date,signing\)/);
  assert.match(route, /o\.best\|\|!less\.includes\(o\.kind\)/);
  const helper = src.slice(src.indexOf("async function pickDetails"), src.indexOf("async function workoutPreview"));
  assert.match(helper, /ai:ai&&o\.best===true/);
  // The AI's workout after the answer: the rules' first, the AI asked by the request whose claim lands.
  assert.match(route, /pickDetails\(env,ctx,ranked,date,gym,\{ai:!aiKind\}\)/);
  assert.match(route, /if\(await claimDetails\([^)]*\)\.catch\(\(\)=>false\)\)askAi\(details\)/);
  assert.match(route, /if\(state\.chosen\)await finishDetails\(env\.DB,env\.USER_ID,date,signature,rest\)/);
});

test("the AI's workout is asked once per options and replaces the rules' only while the options stay", async () => {
  const { claimDetails, finishDetails, AI_RETRY_MS } = await import("../src/coach-pick.js");
  const db = scopedDb(createD1(), 1), date = "2026-10-14", now = new Date("2026-10-14T07:00:00Z");
  const provisional = { ride: { minutes: 60, rules: true }, aiPending: now.toISOString() };
  assert.equal(await claimDetails(db, 1, date, "A", provisional, now), true);
  // A second request at the same moment with the same options: no second AI call.
  assert.equal(await claimDetails(db, 1, date, "A", provisional, new Date(now.getTime() + 1000)), false);
  // New options take the entry over at once; still pending long after, it may be claimed again.
  assert.equal(await claimDetails(db, 1, date, "B", provisional, new Date(now.getTime() + 2000)), true);
  assert.equal(await claimDetails(db, 1, date, "B", provisional, new Date(now.getTime() + 2000 + AI_RETRY_MS + 1)), true);
  // The AI's answer for the old options is dropped, for the current ones it is kept.
  await finishDetails(db, 1, date, "A", { ride: { minutes: 70, ai: true } });
  assert.deepEqual(await storedDetails(db, 1, date, "B"), provisional);
  await finishDetails(db, 1, date, "B", { ride: { minutes: 70, ai: true } });
  assert.deepEqual(await storedDetails(db, 1, date, "B"), { ride: { minutes: 70, ai: true } });
  // A finished entry is never taken back for the same options, however old.
  assert.equal(await claimDetails(db, 1, date, "B", provisional, new Date(now.getTime() + 10 * AI_RETRY_MS)), false);
  assert.deepEqual(await storedDetails(db, 1, date, "B"), { ride: { minutes: 70, ai: true } });
});

test("the AI after the answer fits Cloudflare's time, and a try without its workout gets one more", async () => {
  const { AI_BUDGET_MS } = await import("../src/coach-pick.js");
  assert.ok(AI_BUDGET_MS <= 25000);
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const route = src.slice(src.indexOf("if(url.pathname==='/app/api/coach/pick')"), src.indexOf("if(url.pathname==='/app/api/coach/check-in'"));
  assert.match(route, /\{aiBudgetMs:AI_BUDGET_MS\}/);
  assert.match(route, /consentStatus\(env\)/);
  assert.match(route, /got=ai\[aiKind\]\?\.workout\?\.ai/);
  assert.match(route, /\(aiTries\|\|1\)>=2/);
  assert.match(route, /aiTries:\(details\.aiTries\|\|1\)\+1/);
  // The generator's AI calls end within the budget, with a short wait for a slot.
  assert.match(src, /slotWaitMs:Math\.min\(5000,/);
  assert.match(src, /aiWorkoutPick\(env,generated,\{[^}]*\.\.\.\(ask\?\{ask\}:\{\}\)\}\)/);
  assert.match(src, /dailyOwnWorkout\(env,generated\.workout,\{sport:genSport[^}]*\.\.\.\(ask\?\{ask\}:\{\}\)\}\)/);
});

test("a choice without a workout goes into the day's plan, and a changed mind takes it out", async () => {
  const { savePick } = await import("../src/coach-pick.js");
  const { listRecovery, updateRecovery } = await import("../src/recovery-plan.js");
  const db = scopedDb(createD1(), 7), date = "2026-10-15";
  const kinds = async () => (await listRecovery(db, { from: date, to: date })).map(r => r.kind).sort();
  await savePick(db, 7, { date, kind: "rest", top: "ride" });
  assert.deepEqual(await kinds(), ["stretch", "walk"]);
  const walk = (await listRecovery(db, { from: date, to: date })).find(r => r.kind === "walk");
  assert.equal(walk.title, "Procházka");
  assert.equal(walk.minutes, 30);
  // The same choice again adds nothing; a done walk stays when the mind changes.
  await savePick(db, 7, { date, kind: "rest", top: "ride" });
  assert.deepEqual(await kinds(), ["stretch", "walk"]);
  await updateRecovery(db, walk.id, { done: true });
  await savePick(db, 7, { date, kind: "swim", top: "ride" });
  assert.deepEqual(await kinds(), ["swim", "walk"]);
  await savePick(db, 7, { date, kind: "ride", top: "ride" });
  assert.deepEqual(await kinds(), ["walk"]);
});

test("Odmítnout hides the day's activity, counts as a decline of the top, and Vrátit takes it back", async () => {
  const { savePick, undoSkip, pickState } = await import("../src/coach-pick.js");
  const db = scopedDb(createD1(), 7), date = "2026-10-19";
  await savePick(db, 7, { date, kind: "skip", top: "rest" });
  let state = await pickState(db, 7, date);
  assert.equal(state.chosen, "skip");
  assert.equal(dayChoice({ chosen: state.chosen, planned: [] }), "skip");
  assert.deepEqual(state.declines.map(d => d.top), ["rest"]);
  await undoSkip(db, 7, date);
  state = await pickState(db, 7, date);
  assert.equal(state.chosen, null);
  assert.deepEqual(state.declines, []);
  // Vrátit leaves a real choice alone.
  await savePick(db, 7, { date, kind: "swim", top: "rest" });
  await undoSkip(db, 7, date);
  assert.equal((await pickState(db, 7, date)).chosen, "swim");
});

test("Nemoc, Zranění or Pauza leave only rest; signs of an illness drop the sauna", () => {
  const sick = rankOptions({ ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"], athleteStatus: "sick" });
  assert.deepEqual(sick.options.map(o => o.kind), ["rest"]);
  assert.equal(sick.options[0].best, true);
  assert.match(sick.options[0].reason, /^Máš nastavenou Nemoc/);
  assert.deepEqual(rankOptions({ ride: coach("green"), run: coach("green"), athleteStatus: "injured" }).options.map(o => o.kind), ["rest"]);
  assert.deepEqual(rankOptions({ ride: coach("green"), run: coach("green"), athleteStatus: "on_break" }).options.map(o => o.kind), ["rest", "sauna"]);
  assert.deepEqual(rankOptions({ ride: coach("green"), run: coach("green"), athleteStatus: "on_break", noSauna: true }).options.map(o => o.kind), ["rest"]);
  const signs = rankOptions({ ride: coach("red", "recovery"), run: coach("red", "recovery"), mainSport: "cycling", sports: ["ride"], noSauna: true });
  assert.ok(!signs.options.some(o => o.kind === "sauna"));
  assert.equal(signs.options[0].title, "Volno");
  // The reason says why there is no sauna without naming a cause.
  assert.match(signs.options[0].reason, /Sauna je taky zátěž, dnes ne\.$/);
  assert.doesNotMatch(signs.options[0].reason, /nemoc|alkohol|zranění/i);
  // After training the sauna is gone too.
  const trained = rankOptions({ ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"], today: ["ride"], noSauna: true });
  assert.ok(!trained.options.some(o => o.kind === "sauna"));
  assert.equal(trained.options[0].kind, "rest");
});

test("the sauna dropping keeps the day's ready workouts", () => {
  const args = { ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"] };
  assert.equal(pickSignature(rankOptions({ ...args, noSauna: true })), pickSignature(rankOptions(args)));
  assert.notEqual(pickSignature(rankOptions({ ...args, ride: coach("red", "recovery") })), pickSignature(rankOptions(args)));
});

test("any one warning sign of the night takes the sauna off", () => {
  assert.equal(saunaSigns(null), false);
  assert.equal(saunaSigns({ components: { hrv: { z: -1.5 }, restingHR: { z: 1.5 } } }), false);
  assert.equal(saunaSigns({ components: { wristTemp: { raised: true } } }), true);
  assert.equal(saunaSigns({ components: { skinTemp: { elevated: true } } }), true);
  assert.equal(saunaSigns({ components: { respiration: { elevated: true } } }), true);
  assert.equal(saunaSigns({ components: { restingHR: { z: 2 } } }), true);
});

test("a workout the athlete planned for today takes Aktivita dne like a choice", async () => {
  assert.equal(dayChoice({ chosen: null, planned: [] }), null);
  assert.equal(dayChoice({ chosen: null, planned: ["gym"] }), "gym");
  assert.equal(dayChoice({ chosen: "sauna", planned: ["gym"] }), "sauna");
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const route = src.slice(src.indexOf("if(url.pathname==='/app/api/coach/pick')"), src.indexOf("if(url.pathname==='/app/api/coach/check-in'"));
  assert.match(route, /chosen:dayChoice\(\{chosen:state\.chosen,planned\}\)/);
});

// Marie, 2026-11-02: runs and the gym, never a ride; three declined runs and a
// declined gym day put the ride first on a tie (yellow and green mornings).
test("declines never turn a sport the athlete doesn't do into the day's activity", () => {
  const declines = [{ top: "run" }, { top: "gym" }, { top: "run" }, { top: "run" }];
  for (const status of ["yellow", "green"]) {
    const r = rankOptions({ ride: coach(status, "endurance", 60, 1), run: coach(status, "endurance"), mainSport: "general", sports: ["run", "strength", "walk"], declines });
    assert.notEqual(r.options[0].kind, "ride", status);
    assert.ok(r.options.some(o => o.kind === "ride"), "the ride stays among the other options");
  }
});

test("a new general-fitness account gets the gym or a run, never a ride", () => {
  const r = rankOptions({ ride: coach("yellow", "endurance"), run: coach("yellow", "endurance"), mainSport: "general", sports: [] });
  assert.ok(["gym", "run"].includes(r.options[0].kind), r.options[0].kind);
  const cyclist = rankOptions({ ride: coach("yellow", "endurance"), run: coach("yellow", "endurance"), mainSport: "cycling", sports: [] });
  assert.equal(cyclist.options[0].kind, "ride");
});

test("late evening: the hour against tonight's bedtime (Petr 2026-11-10, 23:49)", () => {
  assert.equal(eveningPhase("19:00", "21:10"), null);
  assert.equal(eveningPhase("20:15", "21:10"), "wind-down");
  assert.equal(eveningPhase("23:49", "21:10"), "bed");
  assert.equal(eveningPhase("01:30", "21:10"), "bed", "the middle of the night");
  assert.equal(eveningPhase("23:49", "00:30"), "wind-down", "a bedtime after midnight");
  assert.equal(eveningPhase("00:10", "00:30"), "wind-down");
  assert.equal(eveningPhase("06:30", "21:10"), null, "the morning");
  assert.equal(eveningPhase("22:30", null), "wind-down", "without a bedtime 23:00");
  assert.equal(eveningPhase("23:10", null), "bed");
  assert.equal(eveningPhase("23:50", "15:00"), null, "a day sleeper is left alone");
  assert.equal(eveningPhase("23:50", false), null, "a night shift");
});

test("late evening the activity of the day is winding down, past bedtime bed, never an evening walk", () => {
  const input = { ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"], today: ["ride"], done: [{ kind: "ride", minutes: 45, tss: 32 }] };
  const after = evening => lateOptions(rankOptions(input), evening, input);
  const day = after(null).options[0];
  assert.match(day.detail, /procházka/, "earlier the stretching and the evening walk stay");
  const wind = after("wind-down");
  assert.equal(wind.options[0].kind, "rest");
  assert.equal(wind.options[0].title, "Zklidnění");
  assert.doesNotMatch(JSON.stringify(wind.options[0]), /procházk/);
  assert.match(wind.options[0].reason, /^Dnes máš za sebou kolo, 45 min, 32 TSS\. Je pozdě večer/);
  const bed = withLang("en", () => after("bed"));
  assert.equal(bed.options[0].title, "Sleep");
  assert.equal(bed.options[0].detail, "Go to bed now");
  assert.match(bed.options[0].reason, /It's late, so go to bed now\.$/);
  assert.equal(bed.options.filter(o => o.best).length, 1);
  assert.equal(bed.options[0].action, "accept");
  // Not trained yet: the ride the coach chose gives way too, and its AI workout is not asked for.
  const fresh = lateOptions(rankOptions({ ride: coach("green"), run: coach("green"), mainSport: "cycling", sports: ["ride"] }), "bed");
  assert.equal(fresh.options[0].kind, "rest");
  assert.ok(fresh.options.some(o => o.kind === "ride" && !o.best), "the ride stays under Další možnosti");
  // A sick day keeps its own rest.
  const sick = lateOptions(rankOptions({ ride: coach("green"), run: coach("green"), athleteStatus: "sick" }), "bed");
  assert.equal(sick.options[0].title, "Odpočinek");
});

test("the pick route gives the hour and Today's bedtime only in the evening", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  const route = src.slice(src.indexOf("if(url.pathname==='/app/api/coach/pick')"), src.indexOf("if(url.pathname==='/app/api/coach/check-in'"));
  // The evening is part of the kept options' key; the phase itself is by the clock of each ask.
  assert.match(route, /late=hour>=17\|\|hour<4/);
  assert.match(src.slice(src.indexOf("async function pickBase"), src.indexOf("function loadCoachInputs(")), /bedtime=hour!=null\?/);
  assert.match(route, /evening=eveningPhase\(clock,bedtime\)/);
  assert.match(route, /ranked=lateOptions\(day,evening,/);
  assert.match(route, /signature=pickSignature\(day\)/, "the late card keeps the day's ready workouts");
  assert.match(route, /evening=await pickEvening\(env\.DB,env\.USER_ID,date\)/);
});

test("taking the late card puts no walk into the day's plan and teaches the coach nothing", async () => {
  const db = scopedDb(createD1(), 1);
  const date = "2026-11-10";
  await storeDetails(db, 1, date, "sig", {});
  assert.equal(await pickEvening(db, 1, date), null);
  await markEvening(db, 1, date, "wind-down");
  assert.equal(await pickEvening(db, 1, date), "wind-down");
  assert.deepEqual(await storedDetails(db, 1, date, "sig"), { evening: "wind-down" });
  await savePick(db, 1, { date, kind: "rest", top: "rest", evening: "wind-down" });
  const kinds = async () => (await db.prepare("SELECT kind FROM recovery_sessions WHERE user_id=? AND date=?").bind(1, date).all()).results.map(r => r.kind).sort();
  assert.deepEqual(await kinds(), ["stretch"]);
  assert.equal((await db.prepare("SELECT top FROM coach_picks WHERE user_id=? AND date=?").bind(1, date).first()).top, null);
  await savePick(db, 1, { date: "2026-11-11", kind: "rest", top: "rest", evening: "bed" });
  assert.deepEqual((await db.prepare("SELECT kind FROM recovery_sessions WHERE user_id=? AND date=?").bind(1, "2026-11-11").all()).results, []);
  await savePick(db, 1, { date: "2026-11-12", kind: "rest", top: "ride" });
  assert.deepEqual((await db.prepare("SELECT kind FROM recovery_sessions WHERE user_id=? AND date=?").bind(1, "2026-11-12").all()).results.map(r => r.kind).sort(), ["stretch", "walk"], "earlier in the day the walk stays");
});

const workRows = names => names.map(name => ["WORK", name, "1", "20", "8"]);
const LEGS = ["Leg Press", "Hip Thrust Machine", "Smith Machine Split Squat", "Hip Adduction Machine", "Band Leg Curl"];

test("a gym workout is named by its exercises", () => {
  assert.equal(gymPart(workRows(LEGS)), "lower");
  assert.equal(gymPart(workRows(["Leg Press", "Dumbbell Bench Press", "Lat Pulldown", "Lying Leg Curl", "Cable Curl"])), "full");
  assert.equal(gymPart(workRows(["Dumbbell Bench Press", "Lat Pulldown", "Cable Curl"])), "upper");
  // Core and the lower back belong to either half; one calf raise does not make an upper day a full body one.
  assert.equal(gymPart(workRows([...LEGS, "Cable Crunch", "Back Extension"])), "lower");
  assert.equal(gymPart(workRows(["Dumbbell Bench Press", "Lat Pulldown", "Cable Curl", "Pec Deck", "Seated Cable Row", "Standing Calf Raise"])), "upper");
  assert.equal(gymPart(workRows(["Cable Crunch"])), "other");
  // The athlete's own exercises say no body part: a plain name, unless the known ones already cover both halves.
  assert.equal(gymPart(workRows(["My Leg Machine", "Belt Squat Pro", "Cable Curl"])), "other");
  assert.equal(gymPart(workRows(["My Leg Machine", "Leg Press", "Cable Curl"])), "full");
  assert.equal(gymPart([["WARMUP", "Leg Press", "1", "20", "8"]]), null);
});

test("the gym option says what the generator really built, also on a split day (Petr 2026-12-30)", () => {
  const gym = { kind: "gym", title: "Full-body gym", detail: "60 min" };
  const named = (rows, tired) => withLang("en", () => namedGym(gym, rows && { gym: { draftId: 1, rows } }, tired).title);
  assert.equal(named(workRows(LEGS)), "Lower-body gym");
  // Without a workout nothing is promised; an upper body asked for keeps its name.
  assert.equal(named(null), "Gym");
  assert.equal(namedGym({ ...gym, title: "Upper-body gym" }, undefined, true).title, "Upper-body gym");
  const ride = { kind: "ride", title: "Ride: recovery" };
  assert.equal(namedGym(ride, { workout: {} }), ride);
  // The real generator: the plan's own name and the option's agree for every number of gym days.
  const expected = [[/^Lower Body|^Legs/, "Lower-body gym"], [/^Upper Body|^Push|^Pull/, "Upper-body gym"], [/^Full Body/, "Full-body gym"]], seen = new Set();
  const set = (date, exercise) => ({ workout_date: date, exercise, type: "WORK", completed: 1, actual_kg: 20, actual_reps: 8, rpe: 8, set_no: 1 });
  for (const weeklyGymDays of [2, 3, 4, 5]) for (const done of [[], ["Dumbbell Bench Press", "Lat Pulldown", "Seated Cable Row"], LEGS]) {
    const plan = withLang("en", () => generateStrengthPlan({ date: "2026-10-07", recovery: {}, cycling: { recentActivities: [], plannedWorkouts: [] }, strength: { recentCompletedSets: done.map(e => set("2026-10-04", e)), plannedSessions: [] } }, { durationMinutes: 60, weeklyGymDays }));
    const want = expected.find(([re]) => re.test(plan.planName));
    assert.ok(want, plan.planName);
    assert.equal(named(plan.rows), want[1], plan.planName);
    seen.add(want[1]);
  }
  assert.equal(seen.size, 3);
});

test("a saved leg day is never called upper body, tired legs or not", () => {
  const rank = (gymRows, lower) => rankOptions({ ride: coach("green", "endurance", 60, lower), run: coach("green", "endurance"), mainSport: "strength", sports: ["strength"], planned: ["gym"], cap: "steady", gymRows }).options.find(o => o.kind === "gym");
  const legs = withLang("en", () => rank([["Type", "Exercise"], ...workRows(LEGS)], 2));
  assert.deepEqual([legs.title, legs.detail, legs.best], ["Lower-body gym", "60 min", true]);
  assert.doesNotMatch(legs.reason, /upper body/);
  const upper = withLang("en", () => rank([], 2));
  assert.deepEqual([upper.title, upper.detail], ["Upper-body gym", "60 min, let the legs rest"]);
  assert.match(upper.reason, /upper body/);
});

test("the gym option of the route goes through its workout's name", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/entrypoint.js", import.meta.url), "utf8");
  assert.match(src, /o=namedGym\(option,d,ranked\.lowerTired\)/);
  // The rows are written from the stored draft, so an earlier stored "0 kg" is not shown either.
  assert.match(src, /const rows=d\.gym\?\.rows\|\|\(d\.gym\?\.planned&&\(gym\?\.values\|\|\[\]\)\.length>7\?gym\.values:null\);/);
  assert.match(src, /lines:rows\?gymLines\(rows\):d\.lines/);
  assert.match(src, /rankOptions\(\{[^\n]*gymRows:gym\?\.values\|\|\[\]/);
});

test("a band or body weight exercise shows no 0 kg", () => {
  assert.deepEqual(gymLines([["WORK", "Band Leg Curl", "1", "0", "10"], ["WORK", "Band Leg Curl", "2", "0", "10"], ["WORK", "Pull-Up", "1", "0,0", "6"], ["WORK", "Cable Curl", "1", "7,5", "12"]]),
    [["Band Leg Curl", "2 × 10"], ["Pull-Up", "1 × 6"], ["Cable Curl", "1 × 12, 7,5 kg"]]);
});

test("an imperial reader sees the gym loads in lb", async () => {
  const { withLang, withUnits } = await import("../src/lang.js");
  const rows = [["WORK", "Leg Press", "1", "240", "7"], ["WORK", "Split Squat", "1", "42,5", "10"], ["WORK", "Band Leg Curl", "1", "0", "10"]];
  assert.deepEqual(withLang("en", () => withUnits("imperial", () => gymLines(rows))), [["Leg Press", "1 × 7, 529.1 lb"], ["Split Squat", "1 × 10, 93.7 lb"], ["Band Leg Curl", "1 × 10"]]);
  assert.deepEqual(withLang("cs", () => withUnits("imperial", () => gymLines(rows)))[1], ["Split Squat", "1 × 10, 93,7 lb"]);
  assert.deepEqual(withUnits("metric", () => gymLines(rows))[0], ["Leg Press", "1 × 7, 240 kg"]);
});

test("a saved plan's left and right rows are one set", () => {
  const side = (set, s) => ["WORK", "Forward Lunge", set, "0", "8–12", "", "", "", "FALSE", "", "", "FALSE", "", s];
  assert.deepEqual(gymLines([side("1", "L"), side("1", "P"), side("2", "L"), side("2", "P"), side("3", "L"), side("3", "P")]), [["Forward Lunge", "3 × 8–12"]]);
});
