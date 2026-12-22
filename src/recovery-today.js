// The recovery tip in the coach's card on Today: after a training day, one
// sentence why (what today's or yesterday's session loaded and what tomorrow
// brings) and one thing to do: the stretching routine for that session
// (recovery-plan.js), or a sauna when the athlete wants stretching less often.
// Pure: buildToday (app-today.js) passes the day's sessions and tomorrow's plan.
import { mobilityPlan } from "./stretching.js";
import { mobilityPreferences } from "./mobility-preferences.js";
import { L } from "./lang.js";
import { isHardSession } from "./session-intensity.js";
import { recoveryRoutine, describeRecovery, routineAreas } from "./recovery-plan.js";
import { EXERCISES } from "./strength-generator.js";
import { normalizeExerciseName } from "./strength-normalization.js";

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const sportOf = s => (s?.sport === "strength" ? "gym" : ["ride", "run", "swim", "gym"].includes(s?.sport) ? s.sport : null);
const LOWER = /nohy|beine|unterkörper|jambes|bas du corps|piernas|tren inferior|dřep|leg|squat|lower|spodn|výpad|lunge|deadlift|mrtv/i;

// A session that asks for recovery: any strength session, or 30 minutes or
// 30 TSS of something else; the day before counts from 60 TSS (or strength,
// whose soreness comes the next day).
function loaded(s, yesterday = false) {
  if (!s || s.status !== "done") return false;
  if (sportOf(s) === "gym") return true;
  const tss = num(s.tss) || 0, minutes = num(s.minutes) || 0;
  return yesterday ? tss >= 60 || minutes >= 90 : tss >= 30 || minutes >= 30;
}

// The body parts a muscle of the exercise catalogue (strength-generator.js)
// belongs to, as the sentence names them ("dala zabrat předním stehnům").
const AREAS = {
  quads: ["předním stehnům", "quads"], hamstrings: ["zadním stehnům", "hamstrings"], glutes: ["hýždím", "glutes"], abductors: ["hýždím", "glutes"],
  adductors: ["vnitřním stehnům", "inner thighs"], calves: ["lýtkům", "calves"], lower_back: ["spodním zádům", "lower back"],
  chest: ["hrudníku", "chest"], back: ["zádům", "back"], traps: ["zádům", "back"], shoulders: ["ramenům", "shoulders"], side_delts: ["ramenům", "shoulders"], rear_delts: ["ramenům", "shoulders"],
  biceps: ["pažím", "arms"], triceps: ["pažím", "arms"], forearms: ["pažím", "arms"], core: ["středu těla", "core"]
};
// Squats, lunges and hinges work the glutes too, at about half.
const ALSO = { quad: { glutes: 0.5 }, unilateral_quad: { glutes: 0.5 }, lunge: { glutes: 0.5 }, hinge: { glutes: 0.5 } };

// What a strength session worked: each done set counts with its exercise's
// fatigue for its main muscle (and the glutes at half for squats, lunges and
// hinges). The areas with at least half the load of the first are named, two
// at most. Few sets make it "trochu". Names outside the catalogue fall back to
// legs or upper body by their name.
export function gymAreas(sets) {
  const load = new Map();
  let total = 0;
  for (const [name, count] of Object.entries(sets || {})) {
    const n = num(count) || 0;
    if (!(n > 0)) continue;
    total += n;
    const def = EXERCISES[normalizeExerciseName(name)] || EXERCISES[name];
    const parts = def ? { ...(ALSO[def.pattern] || {}), [def.muscle]: 1 } : { [LOWER.test(name) ? "legs" : "upper"]: 1 };
    for (const [muscle, weight] of Object.entries(parts)) {
      const area = AREAS[muscle] || (muscle === "legs" ? ["nohám", "legs"] : ["horní části těla", "upper body"]);
      const key = area[0];
      load.set(key, { area, value: (load.get(key)?.value || 0) + n * weight * (def?.fatigue || 0.8) });
    }
  }
  const ranked = [...load.values()].sort((a, b) => b.value - a.value);
  if (!ranked.length) return null;
  return { areas: ranked.filter(a => a.value >= ranked[0].value / 2).slice(0, 2).map(a => a.area), light: total <= 4 };
}

function loadText(s, when, worked) {
  const today = when === "today", sport = sportOf(s), tss = num(s.tss);
  const load = tss ? " (" + Math.round(tss) + " TSS)" : "";
  if (sport === "gym") {
    const areas = worked?.areas || [["celému tělu", "your whole body"]];
    const cs = areas.map(a => a[0]).join(" a "), en = areas.map(a => a[1]).join(" and ");
    const verb = worked?.light ? "dala trochu zabrat " : "dala zabrat ";
    return L((today ? "Posilovna " : "Včerejší posilovna ") + verb + cs,
      (today ? "The gym session " : "Yesterday's gym session ") + (worked?.light ? "gave your " + en + " a light workout" : "worked your " + en));
  }
  if (sport === "ride") return L((today ? "Dnešní jízda" : "Včerejší jízda") + load + " zatížila nohy a kyčle", (today ? "Today's ride" : "Yesterday's ride") + load + " loaded your legs and hips");
  if (sport === "run") return L((today ? "Dnešní běh" : "Včerejší běh") + load + " zatížil lýtka a stehna", (today ? "Today's run" : "Yesterday's run") + load + " loaded your calves and thighs");
  if (sport === "swim") return L((today ? "Dnešní plavání" : "Včerejší plavání") + load + " zatížilo ramena a záda", (today ? "Today's swim" : "Yesterday's swim") + load + " loaded your shoulders and back");
  return L((today ? "Dnešní trénink" : "Včerejší trénink") + load + " tě zatížil", (today ? "Today's workout" : "Yesterday's workout") + load + " loaded you");
}

function tomorrowText(sessions) {
  if (sessions == null) return ".";
  const next = sessions.find(s => s && s.status !== "done");
  if (!next) return L(" a zítra máš volno.", " and tomorrow is free.");
  const sport = sportOf(next), hard = isHardSession(String(next.title || ""), sport);
  if (sport === "ride") return hard ? L(" a zítra jedeš intervaly.", " and tomorrow you ride intervals.") : L(" a zítra jedeš na kolo.", " and tomorrow you ride.");
  if (sport === "run") return hard ? L(" a zítra běžíš intervaly.", " and tomorrow you run intervals.") : L(" a zítra běžíš.", " and tomorrow you run.");
  if (sport === "gym") return L(" a zítra jdeš do posilovny.", " and tomorrow you're at the gym.");
  return L(" a zítra tě čeká další trénink.", " and another workout is planned for tomorrow.");
}

export const stretchTitle = sport => sport === "gym" ? L("Protažení po posilovně", "Stretch after the gym")
  : sport === "ride" ? L("Protažení po jízdě", "Stretch after the ride")
  : sport === "run" ? L("Protažení po běhu", "Stretch after the run")
  : sport === "swim" ? L("Protažení po plavání", "Stretch after the swim")
  : L("Protažení", "Stretching");

// today/yesterday/tomorrow: the days' sessions as daySessions (app-training.js)
// lists them (tomorrow null when not known); gym: {date: gym plan} for the
// exercises of a strength session; saved: the day's recovery sessions
// (listRecovery), to mark what is done already; less: the kinds marked
// "Doporučovat méně" (coach-pick.js); noSauna: a reason for no sauna today
// (coach-pick.js saunaSigns), then stretching is the tip.
// A recommendation never writes a completed session. Only explicit weekly
// consent puts a virtual session in Today. Recalculate it from the latest sets.
export function mobilityChoice({ date, today = [], yesterday = [], tomorrow = [], gym = {}, saved = [], less = [], mobility, skipped, blocked, tired, zone }) {
  const prefs = mobilityPreferences(mobility);
  if (blocked || skipped || prefs.mode === "manual" || (prefs.mode === "suggest" && less.includes("stretch")) ||
      saved.some(r => r.kind === "stretch" || r.kind === "mobility")) return null;
  const weekday = new Date(date + "T12:00:00Z").getUTCDay() || 7;
  const automatic = prefs.mode === "auto" && prefs.days.includes(weekday);
  const recent = today.filter(s => loaded(s));
  const options = recent.length ? recent : yesterday.filter(s => loaded(s, true));
  const session = options.find(s => sportOf(s) === "gym") ||
    [...options].sort((a,b) => (num(b.tss) || 0) - (num(a.tss) || 0))[0];
  if (!automatic && (!session || prefs.mode === "auto")) return null;
  let area = "full";
  const sport = sportOf(session);
  if (sport === "gym") {
    const sets = gym[session.date || (recent.length ? date : "")]?.done || {};
    const load = { upper: 0, lower: 0, back: 0 };
    for (const [name, count] of Object.entries(sets)) {
      const ex = EXERCISES[normalizeExerciseName(name)] || EXERCISES[name];
      if (!ex || !(Number(count) > 0)) continue;
      const group = ["quads","hamstrings","calves","glutes","abductors","adductors"].includes(ex.muscle) ? "lower"
        : ["back","lower_back","core"].includes(ex.muscle) ? "back" : "upper";
      load[group] += Number(count);
    }
    const ranked = Object.keys(load).sort((a,b) => load[b]-load[a]);
    if (load[ranked[0]] > load[ranked[1]]) area = ranked[0];
    else if (!load[ranked[0]] && LOWER.test(session.title || "")) area = "lower";
  } else if (sport === "swim") area = "upper";
  else if (sport === "ride" || sport === "run") area = "lower";
  const hard = (tomorrow || []).some(s => s.status !== "done" && isHardSession(String(s.title || ""),sportOf(s)));
  const brief = tired || zone === "red";
  const minutes = Math.min(prefs.minutes, brief ? 5 : hard || zone === "yellow" ? 10 : 30);
  const reason = brief ? L("Podle dnešní únavy jen krátce.", "A shorter session given your fatigue today.")
    : hard ? L("Zítra tě čeká náročný trénink.", "You have a hard session tomorrow.")
    : sport === "gym" ? L("Podle odcvičených sérií.", "Based on your completed sets.")
    : sport === "ride" ? L("Po jízdě na kole.", "After your ride.")
    : sport === "run" ? L("Po běhu.", "After your run.")
    : sport === "swim" ? L("Po plavání.", "After your swim.")
    : L("Podle tvého týdenního plánu.", "From your weekly schedule.");
  return { area, minutes, reason, automatic };
}

function recoveryBase({ today = [], yesterday = [], tomorrow = null, gym = {}, date = null, saved = [], less = [], noSauna = false } = {}) {
  const scheduled = (saved || []).find(r => r.kind === "mobility" && !r.done && r.items?.length);
  if (scheduled) {
    const { id, title, minutes, items } = scheduled;
    return { title, text: L("Dnes máš v plánu mobilitu.", "Mobility is on your plan today."), basedOn: "today",
      items: [{ kind: "mobility", title, detail: minutes + " min", savedId: id, done: false, routine: { title, minutes, items } }] };
  }
  const doneToday = (today || []).filter(s => loaded(s));
  const doneYesterday = (yesterday || []).filter(s => loaded(s, true));
  const when = doneToday.length ? "today" : doneYesterday.length ? "yesterday" : null;
  if (!when) return null;
  const list = when === "today" ? doneToday : doneYesterday;
  // The session that loaded most: strength first (it names the muscles), else the most TSS.
  const main = list.find(s => sportOf(s) === "gym") || [...list].sort((a, b) => (num(b.tss) || 0) - (num(a.tss) || 0))[0];
  const sport = sportOf(main);
  const gymDay = sport === "gym" ? gym?.[main.date || (when === "today" ? date : null)] || null : null;
  // The exercises actually done when sets were ticked off; else the plan's.
  const sets = gymDay ? (gymDay.done && Object.keys(gymDay.done).length ? gymDay.done : Object.fromEntries((gymDay.exercises || []).map(n => [n, gymDay.setsBy?.[n] || 3]))) : null;
  const focus = (sets && Object.keys(sets).length ? Object.keys(sets) : [main.title]).filter(Boolean).join(", ").slice(0, 200);
  const counted = !!(gymDay?.setsBy || (gymDay?.done && Object.keys(gymDay.done).length));
  const worked = sport === "gym" ? (sets && Object.keys(sets).length ? { ...gymAreas(sets), ...(counted ? {} : { light: false }) } : LOWER.test(String(main.title || "")) ? { areas: [["nohám", "legs"]], light: false } : main.title ? { areas: [["horní části těla", "upper body"]], light: false } : null) : null;

  const routine = recoveryRoutine({ sport, focus });
  const described = describeRecovery({ kind: "stretch", items: routine.items });
  const done = kind => (saved || []).some(r => r?.kind === kind && r.done);
  // The saved row of a done sauna, so a tap by mistake can be taken back.
  const savedId = kind => (saved || []).find(r => r?.kind === kind && r.done)?.id ?? null;
  const options = [{
    kind: "stretch",
    title: stretchTitle(sport),
    detail: [described.minutes + " min", routineAreas(routine.items).join(", ")].filter(Boolean).join(", "),
    done: done("stretch"),
    sport,
    focus,
    routine: { title: stretchTitle(sport), minutes: described.minutes, items: described.items }
  }];
  // A sauna on the evening of the training day, not the morning after.
  if (when === "today" && !noSauna) options.push({ kind: "sauna", title: "Sauna", detail: L("3× 10 min večer, pak hodně pít", "3× 10 min in the evening, then drink plenty"), done: done("sauna"), savedId: savedId("sauna") });
  // One tip in the coach's card (Petr, 2026-10-14): the first the athlete
  // didn't mark "Doporučovat méně". Bedtime is Plán dne's.
  const items = options.filter(o => !(less || []).includes(o.kind)).slice(0, 1);
  if (!items.length) return null;

  return { title: L("Regenerace na dnes", "Recovery for today"), text: loadText(main, when, worked) + tomorrowText(tomorrow), basedOn: when, items };
}

export function recoveryToday(input = {}) {
  const prefs = mobilityPreferences(input.mobility);
  const saved = input.saved || [];
  const suggestion = mobilityChoice(input);
  if (suggestion?.automatic) {
    const routine = describeRecovery(mobilityPlan(suggestion.area, suggestion.minutes));
    const { title, minutes, items } = routine;
    return { title, text: suggestion.reason, basedOn: "today", suggestion,
      items: [{ kind: "mobility", title, detail: minutes + " min", done: false, routine: { title, minutes, items } }] };
  }
  if (input.blocked) return null;
  const hidden = input.skipped || prefs.mode === "manual" || saved.some(r => r.kind === "mobility" && r.done);
  const base = recoveryBase(hidden ? { ...input, less: [...(input.less || []), "stretch"] } : input);
  return base && suggestion ? { ...base, suggestion } : base;
}
