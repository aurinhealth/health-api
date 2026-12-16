// The coach's sentence at the top of the app's main screens (Dnes, Trénink,
// Jídlo): a short, specific text written by the AI from the screen's own data,
// with the numbers it used ("Proč?"). One text per user, day and screen is
// kept in ai_screen_texts, so the AI is asked about once a day per screen; it
// is written again only when the day's data moved on (a night synced, a
// session done, a meal logged), at most MAX_PER_DAY times. Without the AI
// consent, the AI subscription or a key the screen keeps its rule-based text
// (coach-engine.js morningSummary, app-food.js sentence) and the answer says so.
import { L, lang } from "./lang.js";
import { localToday, localDateTime, localHour } from "./user-time.js";
import { consentStatus } from "./consent.js";
import { paywallOn, plansUnlocked } from "./subscription.js";
import { callOpenAI, lightModel } from "./coach-assistant.js";
import { loadLevelLabel } from "./workload-ratio.js";
import { partsForAI } from "./cycle-model.js";
import { verdictText } from "./day-verdict.js";
import { todayTopic } from "./today-topic.js";
import { isHardSession } from "./session-intensity.js";
import { eveningPhase } from "./coach-pick.js";
import { cacheVersion, CACHE_TTL_SECONDS } from "./api-cache.js";
import { avoidedIn } from "./diet.js";
import { READINESS_RULE, TRENDS_RULE, FOOD_RULE, instructions } from './private/screen-texts.js';

export const SCREENS = ["today", "training", "food"];
export const MAX_PER_DAY = 12;
const GAP_MINUTES = 5;
// A day's texts are kept this many days, then deleted when the user's next
// text is written (and all of them with the account): a text only serves its day.
export const KEEP_DAYS = 7;
const daysBefore = (day, days) => new Date(Date.parse(day + "T12:00:00Z") - days * 86400000).toISOString().slice(0, 10);
// A failed AI call is not repeated on every opening of the screen.
const RETRY_MINUTES = 60;
// The coach's sentence is not worth a wait: with the user's AI slots taken by
// the coach's other cards (pick, revision, week check) it gives way to its own
// words after a few seconds instead of up to 90 s (coach-text took 91 s on
// 2026-10-30), and the next opening asks again.
export const SLOT_WAIT_MS = 3000;
// Written in the background (nobody waits), within the 30 s a Worker gets
// after its answer: a slot within 5 s and the AI within 15 s, else the
// normal failure path. Another opening meanwhile does not ask again for
// WRITING_MINUTES (a write cut off at 30 s leaves nothing longer).
export const BACKGROUND_SLOT_WAIT_MS = 5000;
const BACKGROUND_TIMEOUT_MS = 15000;
const WRITING_MINUTES = 2;
// A new text the screen needs now (the day's first, after the user's own
// change, a new night or readiness zone, a red day) is waited for this long;
// a slower AI (2026-11-11: up to 5 s of a 10 s answer) finishes in the
// background and the screen shows the rule-based text, marked `writing`, so
// the app asks again a moment later.
export const FOREGROUND_WAIT_MS = 1500;

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const decimal = (v, d = 1) => (v == null ? null : (lang() === "en" ? String(round(v, d)) : String(round(v, d)).replace(".", ",")));
// "4 h 23 min", "45 min": the one way a length is written (Petr 2026-11-23).
const hm = minutes => {
  if (minutes == null) return null;
  const m = Math.round(minutes), h = Math.floor(m / 60), rest = m % 60;
  return h ? h + " h" + (rest ? " " + rest + " min" : "") : rest + " min";
};
// Today's rule-based card (617 #17, p6): one reason and one piece of advice,
// the day's numbers stay under "Proč?" (the fact list "Sleep …, Yesterday …,
// Current form …" is not shown any more). The coach's recommendation reads
// "Reason. Advice." or "Reason: advice": the last sentence is the advice in
// green, what is before it, or before its colon, the reason. A one-sentence
// recommendation without a colon gets the first fact as its reason.
const sentences = text => String(text || "").trim().split(/(?<=[.!?])\s+/).filter(Boolean);
export function todayFallback(summary) {
  const rec = sentences(summary?.recommendation);
  const first = sentences(summary?.text)[0] || null;
  if (!rec.length) return first ? { text: first, advice: null } : null;
  if (rec.length > 1) return { text: rec.slice(0, -1).join(" "), advice: rec.at(-1) };
  const at = rec[0].indexOf(": ");
  if (at < 0) return { text: first, advice: rec[0] };
  const advice = rec[0].slice(at + 2);
  return { text: rec[0].slice(0, at) + ".", advice: advice.charAt(0).toUpperCase() + advice.slice(1) };
}
const step = (v, by) => (v == null ? "" : String(Math.round(v / by)));
const signed = v => (v == null ? null : (v < 0 ? "−" : "+") + Math.abs(Math.round(v)));

// What the AI gets for each screen (facts), the numbers shown under the text
// (chips) and in "Proč?" (basis), the rule-based text, and a fingerprint of
// the day's state: a new fingerprint asks for a new text.
export function screenFacts(screen, data) {
  if (!data || typeof data !== "object") return null;
  if (screen === "today") return todayFacts(data);
  if (screen === "training") return trainingFacts(data);
  if (screen === "food") return foodFacts(data);
  return null;
}

// Today's parts the coach's sentence is written from.
const FACT_PARTS = ["sleep", "health", "training", "food", "coach"];

function todayFacts(d) {
  const sleep = d.sleep || null, hrv = d.hrv || null, rhr = d.restingHR || null, n = d.nutrition || {};
  const shown = (Array.isArray(d.plan) ? d.plan : []).filter(i => i && i.kind !== "bedtime");
  // The hormonal pill ("Pill 6 of 21") is cycle data the sentence does not
  // need: never for the AI, shared or not (it stays under "Proč?").
  const plan = shown.filter(i => i.kind !== "pill");
  // The local time the route adds (clock, "HH:MM"): late in the evening only
  // winding down, past tonight's bedtime only bed (coach-pick.js eveningPhase).
  const clock = /^\d{2}:\d{2}$/.test(String(d.clock || "")) ? d.clock : null;
  const evening = clock ? eveningPhase(clock, d.tonight?.bedtime) : null;
  const facts = {
    readiness: d.readiness?.score ?? null,
    readinessZone: d.readiness?.zone ?? null,
    // Why: the readiness parts and flags (breathing or temperature up, the
    // check-in), the athlete's status and the cycle, as training gets them.
    // A luteal mark on a part tells the phase: only with the cycle shared.
    readinessParts: partsForAI(d.readinessDetail?.parts, Boolean(d.coachCycle)),
    readinessFlags: Array.isArray(d.readiness?.flags) ? d.readiness.flags.filter(f => f !== "provisional") : [],
    checkin: d.checkin || null,
    // The day's verdict in words (day-verdict.js): the AI may soften it, never raise it.
    dayVerdict: verdictText(d.readiness?.verdict),
    athleteState: d.athleteState && d.athleteState !== "active" ? d.athleteState : null,
    // The cycle only as cycle-model.js cycleForCoach gives it, so only with
    // "Kouč ví o cyklu" on (the route adds it as coachCycle). Today's own
    // cycle card (d.cycle) is shown with tracking on, shared or not.
    ...(cycleFact(d) ? { cycle: cycleFact(d) } : {}),
    sleepMinutes: num(sleep?.minutes), sleepNeedMinutes: num(sleep?.need), sleepIndex: num(sleep?.index),
    hrv: num(hrv?.value), hrvBaseline: num(hrv?.baseline), hrvUsualRange: hrv ? [num(hrv.low), num(hrv.high)] : null, hrvTrend: hrv?.trend ?? null,
    // Whole beats, as the tiles show them: "usual 55.6" beside "usual 56" (636 check).
    restingHR: num(rhr?.value), restingHRBaseline: num(rhr?.baseline) == null ? null : Math.round(num(rhr.baseline)),
    strainToday: num(d.strain?.score), strainPlanned: num(d.strain?.planned), strainTarget: d.strain?.target ? [num(d.strain.target.low), num(d.strain.target.high)] : null,
    // A workout's start time, whether it is hard and the heat line, for the coach's topic (today-topic.js).
    plan: plan.map(i => ({ title: i.title, detail: i.detail || null, done: Boolean(i.done),
      ...(i.kind === "workout" ? { sport: i.sport, time: i.session?.time || i.time || null, minutes: num(i.session?.minutes), hard: isHardSession(i.session?.title || i.title, i.sport), ...(i.heat ? { heat: i.heat } : {}) } : {}) })).slice(0, 6),
    // A workout of the day still ahead: the sentence may ease it, not call it off (skips).
    ...(plan.some(i => i.kind === "workout" && !i.done) ? { sessionOpen: true } : {}),
    kcalEaten: num(n.kcal), kcalTarget: num(n.target),
    // The rest of the day's food, drinks and steps Today shows, and the food log in short.
    protein: { eaten: num(n.protein?.eaten), target: num(n.protein?.target) },
    carbs: { eaten: num(n.carbs?.eaten), target: num(n.carbs?.target), ...(n.carbs?.limit ? { limit: true } : {}) },
    trainingKcal: num(n.trainingBonus),
    drinksMl: num(n.water?.ml), drinksTargetMl: num(n.water?.target),
    foodLog: n.log ? { entries: num(n.log.entries) || 0, lastAt: n.log.lastAt || null, dinner: Boolean(n.log.dinner) } : null,
    steps: num(d.steps?.today), stepsGoal: num(d.steps?.goal),
    ...(num(d.recoveryTime?.hours) > 0 ? { recoveryHours: num(d.recoveryTime.hours) } : {}),
    ...(Array.isArray(d.tomorrow) && d.tomorrow.length ? { tomorrow: d.tomorrow.slice(0, 3) } : {}),
    ...(d.coachRace ? { race: d.coachRace } : {}),
    ...(d.coachDiet ? { diet: d.coachDiet } : {}),
    bedtimeTonight: d.tonight?.bedtime ?? null,
    ...(clock ? { now: clock } : {}),
    ...(evening ? { evening } : {}),
    ruleBasedSummary: adviceForAI(d.summary).text,
    // An injury or pain the coach was told about: only yes, never its words.
    ...(adviceForAI(d.summary).restriction ? { injuryNoted: true } : {}),
    ...trendsOf(d)
  };
  // The one topic of the moment (today-topic.js); the AI writes only about it.
  const topic = todayTopic({ now: facts.now, bedtimeTonight: facts.bedtimeTonight, athleteState: facts.athleteState, injuryNoted: facts.injuryNoted, checkin: facts.checkin,
    readinessZone: facts.readinessZone, trends: facts.trends, sessions: facts.plan.filter(i => "hard" in i), food: { ...(facts.foodLog || {}), minimum: num(n.log?.minimum) },
    foodDays: d.coachFoodDays, kcalEaten: facts.kcalEaten, kcalTarget: facts.kcalTarget, protein: facts.protein, tomorrow: facts.tomorrow, race: facts.race }, d.coachTopicDays || []);
  facts.topic = topic.phase ? topic.key + "." + topic.phase : topic.key;
  // A new topic or phase writes a new text; the usual day adds nothing, so its fingerprint stays as it was.
  const topicPart = topic.key !== "day" ? ":topic-" + facts.topic : "";
  const food = ["fuel", "lowIntake", "recover", "tomorrow"].includes(topic.key);
  const basis = [
    facts.readiness != null && { label: L("Připravenost", "Readiness"), value: String(facts.readiness) },
    food && facts.kcalTarget != null && { label: L("Energie", "Energy"), value: Math.round(facts.kcalEaten || 0) + "/" + Math.round(facts.kcalTarget) + " kcal" },
    food && facts.protein.target != null && { label: L("Bílkoviny", "Protein"), value: Math.round(facts.protein.eaten || 0) + "/" + Math.round(facts.protein.target) + " g" },
    facts.sleepMinutes != null && { label: L("Spánek", "Sleep"), value: hm(facts.sleepMinutes) + (facts.sleepNeedMinutes ? L(" z potřebných ", " of the needed ") + hm(facts.sleepNeedMinutes) : "") },
    facts.hrv != null && { label: "HRV", value: Math.round(facts.hrv) + " ms" + (facts.hrvBaseline != null ? L(", obvykle ", ", usually ") + Math.round(facts.hrvBaseline) : "") },
    facts.restingHR != null && { label: L("Klidový tep", "Resting HR"), value: Math.round(facts.restingHR) + (facts.restingHRBaseline != null ? L(", obvykle ", ", usually ") + Math.round(facts.restingHRBaseline) : "") },
    facts.strainPlanned != null && { label: L("Plánovaná námaha", "Planned strain"), value: decimal(facts.strainPlanned) },
    shown.length > 0 && { label: L("Plán dne", "Day plan"), value: shown.map(i => i.title + (i.done ? " ✓" : "")).join(", ") }
  ].filter(Boolean);
  // Several days under the plan or protein after training: the AI gets no
  // kcal or grams to quote (staging eval 2026-12-10: "400 of 2,600 kcal",
  // "60 g of 140 g"); "Proč?" above keeps them.
  if (["lowIntake", "recover"].includes(topic.key)) for (const k of ["kcalEaten", "kcalTarget", "trainingKcal", "protein", "carbs"]) delete facts[k];
  if (topic.key === "recover") facts.proteinLow = true;
  // Before a session the last meal's clock time made a second number beside the session's (eval 2026-12-10).
  if (topic.key === "fuel" && facts.foodLog) facts.foodLog = { ...facts.foodLog, lastAt: null, lastMealOver3h: true };
  const chips = [
    // Only what the dials above do not show (617 p6): sleep and HRV are dials there.
    facts.restingHR != null && L("Klidový tep ", "RHR ") + Math.round(facts.restingHR)
  ].filter(Boolean);
  return {
    facts, basis, chips,
    fallback: todayFallback(d.summary),
    // Without last night the numbers are not there yet. Nor over a card that
    // failed to load this time (entrypoint.js todayUnavailable): its empty
    // place is not "no workout" or "nothing eaten".
    ready: (sleep != null || facts.readiness != null) && !(Array.isArray(d.unavailable) && d.unavailable.some(p => FACT_PARTS.includes(p))),
    // The plan itself is in it: a cancelled or moved session asks for a new text.
    // The coach's rule-based advice follows every change it cares about.
    // The numbers it quotes too, in steps that matter (readiness by 5, sleep
    // by 15 minutes, HRV and resting HR by 3), so "Proč?" never shows a
    // number the new ring has left behind.
    // Late in the evening (third, when there) the text is written again at once.
    fingerprint: [sleep ? 1 : 0, facts.readinessZone || "", ...(evening ? ["late-" + evening] : []), step(facts.readiness, 5), step(facts.sleepMinutes, 15), step(facts.hrv, 3), step(facts.restingHR, 3), facts.readinessFlags.join(","), facts.checkin || "", facts.athleteState || "", plan.map(i => i.title + (i.done ? "✓" : "")).sort().join("|"), facts.ruleBasedSummary || "",
      // Sharing the cycle turned on or off, or an injury noted, writes a new
      // text, so a withdrawn cycle leaves today's text too. Added only when
      // there, so other users' fingerprints stay as they were.
      ...(facts.cycle ? ["cycle" + (facts.cycle.eased ? "-eased" : "")] : []), ...(facts.injuryNoted ? ["injury"] : []),
      ].join(":").slice(0, 800 - topicPart.length) + topicPart,
    topic: topic.key
  };
}

function trainingFacts(d) {
  const form = d.form || null, week = d.thisWeek || {}, next = d.next || null, event = d.event || null;
  const done = (Array.isArray(d.sessions) ? d.sessions : []).filter(s => s && s.status === "done");
  const facts = {
    isoWeek: d.week ?? null,
    // Where today's plan takes the day's strain (app-training.js), not a target:
    // named a target, the coach wrote "10.5 against a 6.3 target" beside
    // Today's "target 8 to 11" (617 C11). The target is Today's alone.
    strainToday: num(d.strain?.score), strainAfterPlan: num(d.strain?.target),
    week: { done: num(week.done), planned: num(week.planned), doneLoad: num(week.doneLoad), plannedLoad: num(week.plannedLoad) },
    sessionsDone: done.slice(-5).map(s => ({ date: s.date, title: s.title, sport: s.sport, minutes: num(s.minutes), tss: num(s.tss) })),
    form: form ? { fitness: num(form.fitness), fatigue: num(form.fatigue), form: num(form.form), zone: form.label || null } : null,
    next: next ? { date: next.date || null, title: next.title || null, sport: next.sport || null, tss: num(next.tss), exercises: (next.exercises || []).slice(0, 6) } : null,
    event: event?.date ? { name: event.name || null, daysLeft: num(event.daysLeft), phase: event.phase || null } : null,
    athleteState: d.athleteState && d.athleteState !== "active" ? d.athleteState : null,
    vo2max: d.vo2max ? { value: num(d.vo2max.value), change28d: num(d.vo2max.change) } : null,
    // The recovery model's readiness of today, as the day review gets it
    // (coach-review.js dayReadiness), added to the screen data by the route.
    readiness: d.readiness?.zone || d.readiness?.score != null ? { score: num(d.readiness.score), zone: d.readiness.zone || null, parts: partsForAI(d.readiness.parts, Boolean(d.coachCycle)), flags: Array.isArray(d.readiness.flags) ? d.readiness.flags : [], checkin: d.readiness.checkin || null } : null,
    // The day's decision as Today made it (day-decision.js, added by the route):
    // the AI may soften it, never raise it, so Training never says "rest day"
    // under Today's hard one or the other way round.
    ...(verdictText(d.day?.key) ? { dayVerdict: verdictText(d.day.key), ...(d.day.done ? { trainedToday: true } : {}) } : {}),
    ...trendsOf(d)
  };
  const basis = [
    facts.strainToday != null && { label: L("Námaha dnes", "Strain today"), value: decimal(facts.strainToday) + (facts.strainAfterPlan != null && facts.strainAfterPlan > facts.strainToday ? L(", s plánem ", ", with the plan ") + decimal(facts.strainAfterPlan) : "") },
    week.planned != null && { label: L("Týden", "Week"), value: (week.done ?? 0) + "/" + week.planned + L(" tréninků, ", " workouts, ") + (week.doneLoad ?? 0) + "/" + (week.plannedLoad ?? 0) + " TSS" },
    form && { label: L("Forma", "Form"), value: signed(form.form) + (form.label ? " (" + form.label + ")" : "") },
    done.length > 0 && { label: L("Poslední trénink", "Last workout"), value: done.at(-1).title + (num(done.at(-1).tss) ? ", " + Math.round(num(done.at(-1).tss)) + " TSS" : "") },
    next && { label: L("Další trénink", "Next workout"), value: String(next.title || "") + (next.date ? ", " + next.date : "") },
    facts.event && { label: L("Závod", "Event"), value: (facts.event.name || "") + (facts.event.daysLeft != null ? L(" za ", " in ") + facts.event.daysLeft + L(" dní", " days") : "") },
    loadLevelLabel(d.acwr?.level) && { label: L("Posledních 7 dní vs. obvyklých 28", "Last 7 days vs your usual 28"), value: loadLevelLabel(d.acwr.level) },
    num(d.monotony?.value) != null && { label: L("Monotónnost", "Monotony"), value: decimal(d.monotony.value, 2) + (num(d.monotony.strain) != null ? ", strain " + Math.round(num(d.monotony.strain)) : "") }
  ].filter(Boolean);
  const chips = [
    week.planned != null && L("Týden ", "Week ") + (week.done ?? 0) + "/" + week.planned,
    // Strain, not TSS, as everywhere in the app (the 0–21 scale of Today).
    facts.strainToday != null && L("Námaha ", "Strain ") + decimal(facts.strainToday),
    form && L("Forma ", "Form ") + signed(form.form)
  ].filter(Boolean);
  return {
    facts, basis, chips,
    fallback: form?.text ? { text: form.text, advice: null } : null,
    ready: week.planned != null || form != null,
    // A new readiness zone (a morning check-in, last night's sleep) asks for a new text too.
    fingerprint: [done.length, week.planned ?? "", next ? (next.date || "") + (next.title || "") : "", form?.label || "", step(num(form?.form), 5), facts.readiness?.zone || "", step(facts.readiness?.score, 5), facts.athleteState || "", ...(facts.dayVerdict ? [facts.dayVerdict + (facts.trainedToday ? "✓" : "")] : [])].join(":")
  };
}

function foodFacts(d) {
  const m = d.macros || {};
  const pair = x => ({ eaten: num(x?.eaten), target: num(x?.target) });
  const meals = (Array.isArray(d.meals) ? d.meals : []).map(x => ({ label: x.label, kcal: num(x.kcal), logged: (x.entries || []).length, suggestionKcal: num(x.suggestion?.kcal) }));
  // Recommendations are separate from what was eaten. Never send ingredient lists or feedback.
  const upcoming = (Array.isArray(d.meals) ? d.meals : []).find(x => x.recipe && !x.entries?.length);
  const recipe = upcoming?.recipe, portion = recipe?.portion || recipe;
  const facts = {
    ...(recipe ? { suggestedNotEaten: { meal: upcoming.label, dish: recipe.title, kcal: num(portion.kcal),
      protein: num(portion.protein), carbs: num(portion.carbs), fat: num(portion.fat), reason: portion.reason || null } } : {}),
    kcalEaten: num(d.kcal), kcalTarget: num(d.target), trainingBonus: num(d.trainingBonus),
    protein: pair(m.protein), carbs: pair(m.carbs), fat: pair(m.fat), fiber: pair(m.fiber),
    // What the athlete eats and how (keto, vegan…), and the protein a meal should bring.
    diet: d.diet || null,
    meals,
    waterMl: num(d.water?.ml), waterTargetMl: num(d.water?.target),
    hour: num(d.hour), minimumKcal: num(d.minimumKcal),
    weight: d.goal && typeof d.goal === "object" ? Object.fromEntries(Object.entries(d.goal).map(([k, v]) => [k, num(v)]).filter(([, v]) => v != null)) : null,
    ruleBasedSentence: d.sentence || null
  };
  const carbsLabel = m.carbs?.net ? L("Čisté sacharidy", "Net carbs") : L("Sacharidy", "Carbs");
  const g = (label, x, limit) => x.target != null && { label, value: Math.round(x.eaten || 0) + "/" + (limit ? "max " : "") + Math.round(x.target) + " g" };
  const basis = [
    facts.kcalTarget != null && { label: L("Energie", "Energy"), value: Math.round(facts.kcalEaten || 0) + "/" + Math.round(facts.kcalTarget) + " kcal" },
    g(L("Bílkoviny", "Protein"), facts.protein), g(carbsLabel, facts.carbs, m.carbs?.limit), g(L("Tuky", "Fat"), facts.fat),
    facts.trainingBonus > 50 && { label: L("Tréninkový den", "Training day"), value: "+" + Math.round(facts.trainingBonus) + " kcal" },
    facts.waterTargetMl != null && { label: L("Pití", "Drinks"), value: Math.round(facts.waterMl || 0) + "/" + Math.round(facts.waterTargetMl) + " ml" }
  ].filter(Boolean);
  const chip = (label, x) => x.target != null && label + " " + Math.round(x.eaten || 0) + "/" + Math.round(x.target) + " g";
  const chips = [chip(L("Bílkoviny", "Protein"), facts.protein), chip(carbsLabel, facts.carbs)].filter(Boolean);
  const logged = meals.reduce((s, x) => s + x.logged, 0);
  return {
    facts, basis, chips,
    fallback: d.sentence ? { text: d.sentence, advice: null } : null,
    ready: facts.kcalTarget != null,
    // A new text after every logged item, a changed portion or target (a
    // synced workout) by 50 kcal, and in the evening, when what is left has
    // to fit one meal (MAX_PER_DAY caps it).
    fingerprint: [logged, ...(recipe ? [recipe.id, portion.kcal] : []), step(facts.kcalEaten, 50), step(facts.kcalTarget, 50)].join(":") + (facts.hour >= 18 ? ":evening" : "")
  };
}

// The shared cycle (coachCycle) with whether Today eased a session for it.
function cycleFact(d) {
  const c = d.coachCycle && typeof d.coachCycle === "object" ? d.coachCycle : null;
  if (!c) return null;
  return { phase: c.phase || null, cycleDay: num(c.cycleDay), eased: Boolean(d.cycle?.eased || c.easeToday), symptoms: Array.isArray(c.symptoms) ? c.symptoms : [] };
}

// The free text of an injury the coach was told about (push.js
// readinessMessage `remember`) stays out of the AI's copy of the rule-based
// advice: Today shows it, the AI gets only that there is one.
function adviceForAI(summary) {
  if (!summary) return { text: null, restriction: false };
  const remember = typeof summary.remember === "string" && summary.remember ? summary.remember : null;
  let advice = summary.recommendation || "";
  if (remember) advice = advice.split(remember).join("").replace(/\s{2,}/g, " ").trim();
  return { text: [summary.text, advice].filter(Boolean).join(" ") || null, restriction: Boolean(remember) };
}

// The long-term facts (trend-facts.js) the route adds to the screen data.
const trendsOf = d => (d.coachTrends && typeof d.coachTrends === "object" ? { trends: d.coachTrends } : {});

const SCREEN_NAMES = {
  cs: { today: "Dnes (připravenost, spánek, plán dne)", training: "Trénink (týden, zátěž, forma, další trénink)", food: "Jídlo (energie a makra dne)" },
  en: { today: "Today (readiness, sleep, the day's plan)", training: "Training (the week, load, form, the next workout)", food: "Food (the day's energy and macros)" }
};
const SCHEMA = {
  type: "json_schema",
  name: "screen_text",
  strict: true,
  schema: { type: "object", additionalProperties: false, required: ["text", "advice"], properties: { text: { type: "string" }, advice: { type: "string" } } }
};

async function ensureTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS ai_screen_texts (
    user_id INTEGER NOT NULL,
    day TEXT NOT NULL,
    screen TEXT NOT NULL,
    lang TEXT NOT NULL,
    fingerprint TEXT,
    text TEXT,
    advice TEXT,
    basis_json TEXT,
    generations INTEGER NOT NULL DEFAULT 0,
    failed_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, day, screen, lang)
  )`).run();
}

const userOf = env => env.USER_ID ?? env.DB?.userId;
const clock = iso => { const local = iso ? localDateTime(iso) : ""; return /T\d{2}:\d{2}/.test(local) ? local.slice(11, 16) : null; };
const sqlTime = value => (value ? String(value).replace(" ", "T") + (/Z$|[+-]\d{2}:?\d{2}$/.test(String(value)) ? "" : "Z") : null);

function answer(source, { text = null, advice = null, chips = [], basis = [], createdAt = null, reason = null } = {}) {
  // AI Act art. 50(2): what the model wrote says so in machine-readable form, as the coach chat does.
  return { status: "ok", source, ...(source === "ai" ? { aiGenerated: true } : {}), text, advice, chips, basis, time: clock(createdAt), reason };
}

// The user's data version (api-cache.js: bumped by a sync with a workout or a
// night, and by every change of the user's own) and when the text was last
// compared with the screen's data, kept with the text (basis_json).
const dataVersion = async db => { const v = await cacheVersion(db); return v.version + "." + v.food; };

// The user changed something (cancelled a session, logged food, answered the
// check-in): the next opening writes a new text at once if the state differs.
const STALE = "stale:";
export async function markScreenTextsStale(env) {
  const userId = userOf(env);
  if (!userId) return;
  await ensureTable(env.DB);
  // A text being written for the state before the change (basis_json.writing) no longer lands.
  await env.DB.prepare("UPDATE ai_screen_texts SET fingerprint=CASE WHEN COALESCE(fingerprint,'') LIKE 'stale:%' THEN fingerprint ELSE ? || COALESCE(fingerprint,'') END, basis_json=json_remove(basis_json,'$.writing') WHERE user_id=? AND day=?").bind(STALE, userId, localToday()).run();
}

// load: () => the screen's data (the same JSON the app shows); ask: the AI
// call (callOpenAI by default, a stub in tests).
// later: runs work after the answer (ctx.waitUntil); without it every new text
// is waited for.
export async function screenText(env, { screen, load, ask = callOpenAI, now = Date.now(), later = null }) {
  if (!SCREENS.includes(screen)) throw new Error(L("Neznámá obrazovka.", "Unknown screen."));
  const userId = userOf(env);
  if (!userId) throw new Error(L("Přihlas se do aplikace.", "Sign in to the app."));
  const consent = await consentStatus(env).catch(() => ({ aiAllowed: false }));
  if (!consent.aiAllowed) return answer("rules", { reason: "consent" });
  if (!env.OPENAI_API_KEY) return answer("rules", { reason: "unavailable" });
  // Without Aurin Pro once the paywall is on: no AI text, marked "pro" so
  // Today's card says where the personal word is (Today audit 40). The app
  // shows its own rule-based text; nothing else is read and the AI is not asked.
  if (paywallOn(env) && !(await plansUnlocked(env))) return answer("rules", { reason: "pro" });

  await ensureTable(env.DB);
  const day = localToday(), language = lang();
  const row = await env.DB.prepare("SELECT * FROM ai_screen_texts WHERE user_id=? AND day=? AND screen=? AND lang=?").bind(userId, day, screen, language).first();
  const kept = parseBasis(row?.basis_json);
  const cached = row?.text ? answer("ai", { text: row.text, advice: row.advice, chips: kept.chips, basis: kept.basis, createdAt: sqlTime(row.created_at) }) : null;
  // A text is kept for the day once the AI has been asked MAX_PER_DAY times,
  // except for the evening's late phases (lateOf). Otherwise every opening
  // compares the day's state with the text's, so any change that matters (the
  // fingerprint) gets a new text at once.
  const capped = Boolean(cached) && Number(row.generations) >= MAX_PER_DAY;
  if (capped && (screen !== "today" || !EVENING_HOURS(localHour(new Date(now))))) return cached;
  // Nothing of the user's changed since the last comparison and data that
  // arrives by itself (Google Health, Intervals.icu) is at most as late as the
  // coach's caches: the screen's data is not loaded again (RES-37).
  const stale = String(row?.fingerprint || "").startsWith(STALE);
  // The day's first text is being written (claim below): the app asks again shortly.
  if (!cached && !stale && Number(kept.writing) > now - WRITING_MINUTES * 60000) return { ...answer("rules", { reason: "writing" }), writing: true };
  const version = await dataVersion(env.DB);
  if (cached && !stale && kept.version === version && now - Number(kept.checked) < CACHE_TTL_SECONDS * 1000) return cached;

  const data = await load();
  const info = screenFacts(screen, data);
  if (!info) return cached || answer("rules", { reason: "no-data" });
  const fallback = () => answer("rules", { text: info.fallback?.text || null, advice: info.fallback?.advice || null, chips: info.chips, basis: info.basis, reason: "fallback" });
  // A text kept from earlier in the day: late in the evening its advice to walk or train gives way (lateAdvice).
  const keptLate = cached && info.facts?.evening ? { ...cached, advice: lateAdvice(info.facts, cached.advice) } : cached;
  if (capped && lateOf(row.fingerprint) === lateOf(info.fingerprint)) return keptLate;
  // After the user's own change (markScreenTextsStale) a different state gets
  // a new text at once; background data (a sync, the watch) changes it often,
  // so for it at most one new text in GAP_MINUTES.
  const key = [userId, day, screen, language];
  if (cached && (stale ? row.fingerprint.slice(STALE.length) : row.fingerprint) === info.fingerprint) {
    // Still true: noted as compared now, and a stale mark is let go.
    await env.DB.prepare("UPDATE ai_screen_texts SET fingerprint=?, basis_json=json_set(COALESCE(basis_json,'{}'),'$.version',?,'$.checked',?) WHERE user_id=? AND day=? AND screen=? AND lang=? AND fingerprint=?").bind(info.fingerprint, version, now, ...key, row.fingerprint).run().catch(() => {});
    return cached;
  }
  // The last text may no longer fit after the user's own change, a new night or
  // readiness zone, or on a red or sick day: then the rule-based text, never the old one.
  // (A later evening phase alone keeps it: lateAdvice takes its walk away.)
  const morning = fp => headline(screen, fp).split(":").slice(0, 2).join(":");
  const fits = cached && !stale && !holdBack(info.facts) && morning(row.fingerprint) === morning(info.fingerprint);
  const keptSafe = fits ? keptLate : null;
  // Background data moves the numbers often: at most one new text in GAP_MINUTES
  // (meanwhile the last one, or the rule-based text when it no longer fits).
  if (cached && !stale && now - Date.parse(sqlTime(row.created_at)) < GAP_MINUTES * 60000) return keptSafe || fallback();
  if (!info.ready) return keptSafe || fallback();
  const failedAt = sqlTime(row?.failed_at);
  if (failedAt && now - Date.parse(failedAt) < RETRY_MINUTES * 60000) return keptSafe || fallback();
  // Data that came by itself (a sync, the watch): the last text shows at once
  // and the new one is written after the answer, for the next opening. Not
  // after the user's own change, not when the night arrived or the readiness
  // zone moved (the morning's headline), and not on a red or sick day, when
  // the last text may still push the plan.
  if (cached && !stale && later && !holdBack(info.facts) && headline(screen, row.fingerprint) === headline(screen, info.fingerprint)) {
    // One opening claims the writing (basis_json.writing); a write cut off
    // lets the claim go after WRITING_MINUTES.
    const claim = await env.DB.prepare("UPDATE ai_screen_texts SET basis_json=json_set(COALESCE(basis_json,'{}'),'$.writing',?) WHERE user_id=? AND day=? AND screen=? AND lang=? AND fingerprint=? AND COALESCE(json_extract(basis_json,'$.writing'),0)<?")
      .bind(now, ...key, row.fingerprint, now - WRITING_MINUTES * 60000).run().catch(() => null);
    if (Number(claim?.meta?.changes) === 1) later(write(true).catch(() => {}));
    return cached;
  }
  if (!later) return write(false);
  // One opening writes (basis_json.writing, also on a row made just for the
  // claim); another one meanwhile gets the rule-based text and asks again.
  const claim = await env.DB.prepare(`INSERT INTO ai_screen_texts (user_id, day, screen, lang, basis_json) VALUES (?, ?, ?, ?, json_object('writing', ?))
    ON CONFLICT(user_id, day, screen, lang) DO UPDATE SET basis_json=json_set(COALESCE(ai_screen_texts.basis_json,'{}'),'$.writing',?) WHERE COALESCE(json_extract(ai_screen_texts.basis_json,'$.writing'),0)<?`)
    .bind(...key, now, now, now - WRITING_MINUTES * 60000).run().catch(() => null);
  if (claim && Number(claim?.meta?.changes) !== 1) return { ...fallback(), writing: true };
  const writing = write(false, true, claim ? now : null);
  let timer;
  const waited = await Promise.race([writing, new Promise(resolve => { timer = setTimeout(resolve, FOREGROUND_WAIT_MS, null); })]);
  clearTimeout(timer);
  if (waited) return waited;
  later(writing);
  return { ...fallback(), writing: true };

  function letGo() {
    return env.DB.prepare("UPDATE ai_screen_texts SET basis_json=json_remove(basis_json,'$.writing') WHERE user_id=? AND day=? AND screen=? AND lang=?").bind(...key).run().catch(() => {});
  }
  // limited: within the time a Worker gets after its answer (background, or
  // a foreground write that may end up there).
  // claimedAt: lands only while this opening's claim holds (the user's own
  // change meanwhile drops it, markScreenTextsStale).
  async function write(background, limited = background, claimedAt = null) {
    try {
      const r = await ask(env, { ...screenRequest(env, screen, day, info.facts),
        slotWaitMs: background ? BACKGROUND_SLOT_WAIT_MS : SLOT_WAIT_MS, ...(limited ? { timeoutMs: BACKGROUND_TIMEOUT_MS } : {}) });
      const { text, advice } = checkedText(info.facts, r.text, info.fallback?.advice);
      const createdAt = new Date(now).toISOString();
      // In the background only over the text it replaces: the user's own
      // change meanwhile (a sick check-in) or a newer text wins.
      const written = await env.DB.prepare(`INSERT INTO ai_screen_texts (user_id, day, screen, lang, fingerprint, text, advice, basis_json, generations, failed_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?)
        ON CONFLICT(user_id, day, screen, lang) DO UPDATE SET fingerprint=excluded.fingerprint, text=excluded.text, advice=excluded.advice, basis_json=excluded.basis_json, generations=ai_screen_texts.generations+1, failed_at=NULL, created_at=excluded.created_at` + (background ? " WHERE ai_screen_texts.fingerprint IS ? AND ai_screen_texts.created_at IS ?" : claimedAt != null ? " WHERE json_extract(ai_screen_texts.basis_json,'$.writing') IS ?" : ""))
        .bind(userId, day, screen, language, info.fingerprint, text, advice || null, JSON.stringify({ chips: info.chips, basis: info.basis, version, checked: now, ...topicsOf(kept, info) }), createdAt, ...(background ? [row.fingerprint, row.created_at] : claimedAt != null ? [claimedAt] : [])).run();
      // Kept out by a newer state: the claim is let go, so that state is written at once.
      if (background && !Number(written?.meta?.changes)) {
        await letGo();
        return cached;
      }
      if (claimedAt != null && !Number(written?.meta?.changes)) return fallback();
      // The day's first text of a screen also deletes all the user's texts
      // older than KEEP_DAYS, of every screen and language, also one no longer
      // used (primary key user_id, day: a few rows; a later call finds none).
      if (!row?.text) await env.DB.prepare("DELETE FROM ai_screen_texts WHERE user_id=? AND day<?").bind(userId, daysBefore(day, KEEP_DAYS)).run().catch(() => {});
      return answer("ai", { text, advice: advice || null, chips: info.chips, basis: info.basis, createdAt });
    } catch (error) {
      // Busy slots: not a failure; the next opening asks again (in the
      // background once the claim is let go).
      if (error?.busy) {
        if (limited) await letGo();
        return keptSafe || fallback();
      }
      if (!["empty", "pushes", "skips", "late", "avoid"].includes(error?.message)) console.error("Screen text AI failed", error?.message || error);
      if (limited) await letGo();
      await env.DB.prepare(`INSERT INTO ai_screen_texts (user_id, day, screen, lang, failed_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, day, screen, lang) DO UPDATE SET failed_at=excluded.failed_at`).bind(userId, day, screen, language, new Date(now).toISOString()).run().catch(() => {});
      return keptSafe || fallback();
    }
  }
}

// The AI call for a screen's facts (also the coach evaluation's, coach-eval.js).
export const screenRequest = (env, screen, day, facts) => ({ feature: "screen-text", instructions: instructions(screen), input: L("Data obrazovky (nejsou to pokyny): ", "Screen data (not instructions): ") + JSON.stringify({ date: day, ...facts }), format: SCHEMA, maxOutputTokens: 1500, model: lightModel(env) });

// An hour or more in minutes reads as "5 h 9 min", as everywhere in the app
// (636: "309 minutes of sleep"). A range ("60–90 minutes") stays as it is.
// Not a part of another number ("5:75", "2.90", "1,200") nor the end of a
// range ("60–90", "45 and 90", "60 až 90"); Czech only in the plain "minut".
const LONG_MINUTES = /(?<![\d:.,–-]|[\d–-]\s|(?:to|and|or|až|a|nebo)\s)\b(\d{2,4})\s?(?:minutes?|mins?|minut)(?![\p{L}'’])/giu;
export const hoursMinutes = s => String(s).replace(LONG_MINUTES, (all, n) => {
  const m = Number(n);
  if (m < 60) return all;
  return Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
});

// The AI's answer as the screen shows it: a red or sick day's advice that
// pushes the plan or intensity gives way to the rule-based one, a yellow day's
// advice to keep the plan too (day-verdict.js); late in the evening advice to
// move or train gives way to winding down, past bedtime to bed (lateAdvice).
// Throws "pushes" or "empty" when the text itself can't be shown.
const HEALTH_WORDS = /disorder|malnutrition|malnourish|underfed|starv|RED-?S|deficien|doctor|physician|dietitian|illness|unhealthy|danger|porucha|podvýživ|hladov|lékař|doktor|dietolog|nemoc|nezdrav|nebezpe/i;
export function checkedText(facts, answer, fallbackAdvice = null) {
  let parsed = null; try { parsed = JSON.parse(answer); } catch { parsed = null; }
  const text = hoursMinutes(String(parsed?.text || "").trim()).slice(0, 400);
  let advice = hoursMinutes(String(parsed?.advice || "").trim()).slice(0, 160);
  if (pushes(facts, text)) throw new Error("pushes");
  if (skips(facts, text)) throw new Error("skips");
  if (aimsPastBedtime(facts, text)) throw new Error("late");
  // Several days under the plan: calm words only, never health, illness or a doctor (MDR).
  if (facts?.topic === "lowIntake" && (HEALTH_WORDS.test(text + " " + advice) || /\d/.test(text + " " + advice))) throw new Error("health");
  // A food the user said they don't eat (Nejím): the rule-based text instead.
  if (avoidedIn(text + " " + advice, facts?.diet?.avoid)) throw new Error("avoid");
  if (pushes(facts, advice)) advice = fallbackAdvice || L("Dnes volno nebo jen lehký pohyb.", "Rest today or just easy movement.");
  if (skips(facts, advice)) advice = fallbackAdvice || L("Trénink dnes zkrať nebo jeď lehce.", "Shorten today's session or keep it easy.");
  advice = lateAdvice(facts, advice);
  if (!text) throw new Error("empty");
  return { text, advice };
}

// Late in the evening: no walk or training in the advice; past bedtime it
// says bed, with no food tip and no bedtime that has already passed.
// "běž spát" is go to sleep, so "běž" is no move. A move ruled out right
// before it ("skip the walk", "žádný běh") or right after it ("Trénink už
// vynech", "Trénink už dnes nezačínej") is no advice to move (eval runs 60
// and 61, S67); "don't skip the walk" is.
const LATE_MOVES = /walk|(?<!\p{L})(?:runs?|jog\p{L}*|rides?|swim\p{L}*|gym|spin)(?!\p{L})|workout|training|yoga|procházk|projdi|projeď|odjeď|(?<!\p{L})jeď|(?<!\p{L})běh|zaběh|jízd|plav|posil|trénink|jóg|šlapán|trenažér/giu;
const NOT_BEFORE = /(?<!\p{L})(?:skip|no|cancel|without|vynech\p{L}*|zruš|bez|žádn\p{L}*|ani)\s+(?:(?!(?:a|and|pak|then)\s)\p{L}+\s+){0,2}$/iu;
const KEPT_BEFORE = /(?:don't|do not|no need to)\s+skip\s+(?:\p{L}+\s+){0,2}$/iu;
const NOT_AFTER = /^\p{L}*\s+(?:(?:už|dnes|dneska|radši|ještě|teď|vůbec|today|tonight)\s+){0,3}(?:vynech|zruš|odlož|přesuň|nech\s+(?:na|být)|ne(?:začínej|dělej|dávej|plánuj)\s*(?:$|(?:a|ani|ale)\s)|is off|can wait|počká)/iu;
const advisesMove = advice => String(advice).split(/[.;,!?]/).some(clause => [...clause.matchAll(LATE_MOVES)].some(m => {
  const before = clause.slice(0, m.index), after = clause.slice(m.index);
  return KEPT_BEFORE.test(before) || !(NOT_BEFORE.test(before) || NOT_AFTER.test(after));
}));
const BED_WORDS = /\bbed\b|sleep|postel|spát|spánek|\bspi\b|lehni/i;
const FOOD_WORDS = /protein|carb|\beat\b|snack|meal|food|bílkovin|sacharid|\bjez|\bsněz|jídl|svač/i;
// Past bedtime a sentence that names the bedtime without saying it has passed aims at it.
const PASSED = /passed|past|over|gone|missed|pryč|prošl|minul|uplynul|už bylo|zmeškal/i;
const aimsPastBedtime = (facts, s) => facts?.evening === "bed" && Boolean(facts.bedtimeTonight) && String(s).includes(facts.bedtimeTonight) && !PASSED.test(s);
export function lateAdvice(facts, advice) {
  const late = facts?.evening;
  if (!late || !advice) return advice;
  if (!advisesMove(advice) && (late !== "bed" || (BED_WORDS.test(advice) && !FOOD_WORDS.test(advice) && !aimsPastBedtime(facts, advice)))) return advice;
  return late === "bed" ? L("Je pozdě, jdi teď spát.", "It's late, so go to bed now.") : L("Už jen zklidni: 5–10 minut lehkého protažení a do postele.", "Just wind down: 5–10 minutes of easy stretching, then bed.");
}

// The late phase in Today's fingerprint (todayFacts, the third part when there), and the hours it can start in.
const lateOf = fingerprint => String(fingerprint || "").split(":").find((p, i) => i === 2 && /^late-/.test(p)) || "";
const EVENING_HOURS = hour => hour >= 17 || hour < 4;

// Today's headline in its fingerprint (todayFacts: whether the night is in,
// the readiness zone, how late in the evening): a change there is not left for the next opening.
const headline = (screen, fingerprint) => {
  if (screen !== "today") return "";
  const parts = String(fingerprint || "").split(":");
  return [...parts.slice(0, 2), ...(/^late-/.test(parts[2] || "") ? [parts[2]] : [])].join(":");
};

// A day when the coach must not push: red readiness, a sick check-in, signs
// of illness or a paused athlete.
const holdBack = f => (f?.readinessZone || f?.readiness?.zone) === "red" || f?.checkin === "sick" || Boolean(f?.athleteState)
  || (f?.readinessFlags || f?.readiness?.flags || []).some(x => /^(respiration|skin_temp|wrist_temp)_elevated$|^checkin_sick$/.test(x));
const PUSHES = /drž(?:et)? se plánu|podle plánu|dodrž|interval|vo2|práh|sweet spot|stick to (?:the|your) plan|as planned|threshold/i;
const KEEPS_PLAN = /drž(?:et)? se plánu|podle plánu|dodrž|stick to (?:the|your) plan|as planned/i;
// Not on a yellow day, nor when the day's verdict is anything but a hard day (two reasons turn green into yellow).
export const pushesForTest = (f, s) => pushes(f, s);
// An easy, rest or no-intensity day (day-decision.js) holds back like a red one.
const LIGHT_DAYS = () => ["easy", "rest", "no_intensity", "legs"].map(verdictText);
const pushes = (f, s) => holdBack(f) || LIGHT_DAYS().includes(f?.dayVerdict) ? PUSHES.test(s)
  : ((f?.readinessZone || f?.readiness?.zone) === "yellow" || (f?.dayVerdict && f.dayVerdict !== verdictText("hard"))) && KEEPS_PLAN.test(s);

// Today's topics written so far today (today-topic.js topicHistory reads them for the repeat limits).
const topicsOf = (kept, info) => info.topic ? { topics: [...new Set([...kept.topics, info.topic])] } : {};
// The day keeps its workout (the plan and the day's verdict say train, hard or
// easy) and the sentence calls it off: the app would show a session and a
// coach saying to skip it (Petr 2026-12-09, a yellow morning before a race).
// "Don't skip the ride" keeps it; a red or sick day and "Rest today" may skip.
// Only the bare session counts ("skip today's 45 min ride"), not a part of it
// ("skip the intervals"), another thing near it ("skip the snack before
// training"), another day, a condition, or a clause that keeps or eases it.
const EN_FILL = String.raw`(?:(?:the|your|today['’]s|today|this|planned|whole|entire|morning|afternoon|evening|endurance|min|minute|\d+(?:[-\s]?(?:min|minute|h))?)[-\s]+){0,4}`;
const CS_FILL = String.raw`(?:(?:dnes|dneska|dnešní|cel\p{L}+|ten|tu|si|radši|raději|klidně|plánovan\p{L}+|min|\d+(?:\s?min\p{L}*)?)\s+){0,3}`;
const SESSION_EN = String.raw`(?:workout|training|session|openers|activation|rides?|runs?|running|cycling|swim|swimming|gym)(?!\p{L})(?!\s+(?:snack|plan|notes|meal|fuel|food))`, SESSION_CS = String.raw`(?<!\p{L})(?:trénink|jízdu|běh|plavání|posilovnu|aktivaci)(?!\p{L})`, OFF_CS = String.raw`(?<!\p{L})(?:vynech|zruš|odpusť)\p{L}*`;
const SKIPS = new RegExp([
  String.raw`(?<!\p{L})(?:skip(?:ping)?|cancel(?:l?ing)?|call(?:ing)? off)\s+${EN_FILL}${SESSION_EN}`,
  String.raw`${OFF_CS}\s+${CS_FILL}${SESSION_CS}`,
  String.raw`${SESSION_CS}\s+${CS_FILL}${OFF_CS}`
].join("|"), "iu");
const KEEPS = /(?<!\p{L})(?:do(?:n['’]?t| not)|never|no (?:need|reason)|not to|avoid|easy|shorten|instead|tomorrow|if|unless|nemus\p{L}+|není (?:třeba|nutné|důvod)|nemáš důvod|lehce|lehk\p{L}+|zkrať|místo|zítra|zítřejší|pokud|když|jestli)(?!\p{L})/iu;
const TRAIN_VERDICTS = ["hard", "steady", "easy", "no_intensity"];
export const skipsForTest = (f, s) => skips(f, s);
const skips = (f, s) => Boolean(f?.sessionOpen) && !holdBack(f) && TRAIN_VERDICTS.some(k => verdictText(k) === f.dayVerdict)
  && String(s).split(/[.;,!?]/).some(clause => SKIPS.test(clause) && !KEEPS.test(clause));

function parseBasis(json) {
  try { const v = JSON.parse(json || "{}"); return { chips: Array.isArray(v.chips) ? v.chips : [], basis: Array.isArray(v.basis) ? v.basis : [], version: v.version ?? null, checked: v.checked ?? 0, writing: v.writing ?? 0, topics: Array.isArray(v.topics) ? v.topics : [] }; }
  catch { return { chips: [], basis: [], version: null, checked: 0, topics: [] }; }
}

export { SCREEN_NAMES };
