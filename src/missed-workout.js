// A key workout of the calendar missed this week (Intervals.icu, the app's
// own plans, the gym): Today's coach card proposes a day for it. The plans of
// the app's training templates have their own (training-plans.js missedSession).
// Rules, as coaches give them: a missed easy session is let go; a key one
// (intervals, a test, a long one, a gym session) moves to the first day ahead
// this week (to Sunday) that is not next to another hard day, in place of an easy session
// that day; no such day, then let it go. Today is left out on a red morning.
// The whole week decides (Petr 2026-12-27): body parts missed that no other gym
// session of the week trains take the day of a session whose parts were trained
// already ("back again today, no legs this week"), before they take a free day.
// Offered the day after the miss and once more the next day; later in the week
// only on a day that repeats what was done while the missed one is still absent.
import { L, previewLang } from "./lang.js";
import { isHardSession, isQualityName } from "./session-intensity.js";
import { shiftDate } from "./dashboard-shared.js";
import { GROUPS, setMuscles } from "./muscle-fatigue.js";

const TO = () => [L("na pondělí", "to Monday"), L("na úterý", "to Tuesday"), L("na středu", "to Wednesday"), L("na čtvrtek", "to Thursday"), L("na pátek", "to Friday"), L("na sobotu", "to Saturday"), L("na neděli", "to Sunday")];
const ON = () => [L("V pondělí", "On Monday"), L("V úterý", "On Tuesday"), L("Ve středu", "On Wednesday"), L("Ve čtvrtek", "On Thursday"), L("V pátek", "On Friday"), L("V sobotu", "On Saturday"), L("V neděli", "On Sunday")];
const FROM = () => [L("Z pondělí", "From Monday"), L("Z úterý", "From Tuesday"), L("Ze středy", "From Wednesday"), L("Ze čtvrtka", "From Thursday"), L("Z pátku", "From Friday"), L("Ze soboty", "From Saturday"), L("Z neděle", "From Sunday")];
const weekday = date => (new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7;
const LONG_MINUTES = { ride: 150, run: 90, swim: 75 };

const gym = a => a.sport === "strength";
const long = a => a.minutes != null && a.minutes >= (LONG_MINUTES[a.sport] ?? Infinity);
// A hard ride, run or swim: a long one, or hard by its name or load (`hard`, a done one's real load; a swim by its name: "10×100 threshold").
const hardEndurance = a => !gym(a) && (a.hard || long(a) || (["ride", "run"].includes(a.sport) ? isHardSession({ name: a.title, sport: a.sport, durationHours: a.minutes ? a.minutes / 60 : null }) : a.sport === "swim" && isQualityName(a.title, "swim")));
// A key session: a gym session or a hard ride, run or swim.
export const isKey = a => gym(a) || hardEndurance(a);
// One decision per session; a day's gym plan and its strength event are one session.
export const missedKey = a => (gym(a) ? "gym:" + a.date : String(a.id));

// ---- body parts of a gym session ---------------------------------------------------
// The glutes go with the legs; the core and the calves count nowhere: any session may end with them.
const PARTS = ["legs", "back", "chest", "shoulders", "arms"];
const PART_OF = new Map(GROUPS.flatMap(g => g.muscles.map(m => [m, g.id === "glutes" ? "legs" : g.id])));
// null: an exercise that counts nowhere; undefined: one nobody knows (the athlete's own).
const partOf = exercise => {
  const muscle = Object.entries(setMuscles(exercise)).find(([, share]) => share === 1)?.[0], part = PART_OF.get(muscle);
  return !muscle ? undefined : muscle !== "calves" && PARTS.includes(part) ? part : null;
};
// A gym session's parts: `any` has at least one exercise, `all` two or more, `main` (what it is for)
// at least 30 % of them. Core or calves alone train none of them; null when an exercise is unknown: nothing can be said for sure.
export function gymParts(exercises = []) {
  const count = {}, list = exercises.map(partOf); let total = 0;
  for (const part of list) if (part) { count[part] = (count[part] || 0) + 1; total++; }
  if (!list.length || list.includes(undefined)) return null;
  const most = Math.max(...Object.values(count)), main = PARTS.filter(p => count[p] && (count[p] === most || count[p] / total >= .3));
  return { main, all: PARTS.filter(p => count[p] >= 2 || main.includes(p)), any: PARTS.filter(p => count[p]) };
}
// What the completed sets trained by day: `any` one set is enough to say "not nothing",
// `all` two exercises or six sets, so the part can be left out later in the week.
function partsBySets(sets) {
  const days = new Map();
  for (const s of sets) {
    const date = String(s.workout_date || "").slice(0, 10), part = partOf(s.exercise);
    if (!days.has(date)) days.set(date, { n: {}, unknown: false });
    const day = days.get(date);
    if (part === undefined) day.unknown = true;
    else if (part) (day.n[part] ||= []).push(s.exercise);
  }
  return new Map([...days].map(([date, { n, unknown }]) => [date, unknown ? null : { any: PARTS.filter(p => n[p]), all: PARTS.filter(p => n[p] && (n[p].length >= 6 || new Set(n[p]).size >= 2)) }]));
}
// A swap the card offered (`offer`) and one the athlete took (`traded`), kept beside the sessions
// let go: the server trades only what it offered, and a request sent twice trades once.
export const swapKey = (kind, from, to) => `${kind}:${from}:${to}`;

// `days` are the training calendar's days from Monday (three days back at least) to next
// Monday (app-calendar.js buildCalendar; a Sunday miss is offered on Monday), `decided` the keys let go already, `red` a red morning,
// `sets` the completed gym sets of the week {workout_date, exercise}.
export function missedWorkout({ days = [], today, decided = new Set(), red = false, sets = [] }) {
  const monday = shiftDate(today, -weekday(today)), sunday = shiftDate(monday, 6);
  const items = days.flatMap(d => (d.activities || []).map(a => ({ ...a, date: a.date || d.date })));
  const week = items.filter(a => a.date >= monday && a.date <= sunday);
  const ahead = Array.from({ length: 7 }, (_, i) => shiftDate(monday, i)).filter(d => d >= today);
  const on = date => items.filter(a => a.date === date && a.status !== "missed");
  const planned = a => a.status === "planned" && a.date >= today;

  // What the gym trained this week: the sets, else the plan of a session done without them.
  const bySets = partsBySets(sets.filter(s => s.workout_date >= monday && s.workout_date <= today));
  const gymDone = week.filter(a => gym(a) && a.status === "done");
  const trainedOn = new Map(bySets);
  // Two sessions of a day count together; one nobody knows makes the day unknown.
  for (const a of gymDone) if (!bySets.has(a.date)) {
    const had = trainedOn.get(a.date);
    trainedOn.set(a.date, had === null || !a.parts ? null : { any: [...(had?.any || []), ...a.parts.any], all: [...(had?.all || []), ...a.parts.all] });
  }
  // For recovery on the neighbouring days, last Sunday counts too.
  const lately = partsBySets(sets);
  const loaded = (date, part) => Boolean((trainedOn.get(date) || lately.get(date))?.all.includes(part)) || (date < monday && !lately.has(date) && on(date).some(a => gym(a) && a.status === "done" && a.parts?.all.includes(part)));
  const touched = part => [...trainedOn.values()].some(t => t?.any.includes(part));
  const trained = part => [...trainedOn.values()].some(t => t?.all.includes(part));
  // The last day that trained all of these at once: what the sentence names.
  const dayOf = list => [...trainedOn].filter(([, t]) => t && list.every(p => t.all.includes(p))).map(([d]) => d).sort().at(-1) || null;
  // A session nobody knows the exercises of (or an activity without a sport) may have been the missing one: then nothing is said about parts.
  const known = !days.some(d => d.stub && d.date >= monday && d.date <= today) && ![...trainedOn.values()].includes(null) && week.filter(a => gym(a) && planned(a)).every(a => a.parts);
  const parts = a => a.parts || null;
  // What a session needs recovery for: what it is for, and the legs also from two exercises.
  const heavy = p => p.all.includes("legs") && !p.main.includes("legs") ? ["legs", ...p.main] : p.main;

  const assess = missed => {
    const inWeek = missed.date >= monday;
    if (gym(missed)) {
      const own = parts(missed), legs = Boolean(own?.all.includes("legs"));
      const gap = inWeek && known && own ? own.main.filter(p => !touched(p) && !week.some(a => gym(a) && planned(a) && a.parts.any.includes(p))) : [];
      // Heavy legs keep a day from a hard ride or run ahead, two days from a race. The day after intervals
      // they may come (24 hours are enough), not the day after a race or a long ride or run.
      const tired = date => on(shiftDate(date, -1)).some(a => a.race || ((a.sport === "ride" || a.sport === "run") && long(a)));
      const legDay = date => [0, 1].flatMap(k => on(shiftDate(date, k))).find(a => (a.sport === "ride" || a.sport === "run") && hardEndurance(a)) || [0, 1, 2].flatMap(k => on(shiftDate(date, k))).find(a => a.race);
      // Not next to a day that trains the same (the arms help everywhere and decide only on their own).
      const big = list => list.length > 1 ? list.filter(p => p !== "arms") : list;
      const near = date => own && [-1, 1].map(k => shiftDate(date, k)).some(d => big(heavy(own)).some(p => loaded(d, p) || on(d).some(a => gym(a) && planned(a) && a.parts && big(heavy(a.parts)).includes(p))));
      const free = date => !(red && date === today) && !(legs && (legDay(date) || tired(date))) && !near(date);
      // What only that session has, one exercise included, would be gone from the week.
      const elsewhere = (part, but) => week.some(a => a !== but && gym(a) && planned(a) && a.parts?.any.includes(part));
      // A session of parts trained already this week gives its day (only between two plans of the app).
      const repeats = date => {
        const there = on(date).filter(gym), a = there[0];
        return there.length === 1 && !missed.eventId && !a.eventId && planned(a) && !a.begun && a.parts?.main.length && a.parts.all.every(trained) && a.parts.any.every(p => touched(p) || own.any.includes(p) || elsewhere(p, a)) && dayOf(a.parts.main) ? a : null;
      };
      const swapDay = gap.length ? ahead.find(d => free(d) && repeats(d)) : null;
      if (swapDay) {
        const again = repeats(swapDay);
        return { suggest: swapDay, gap, again: { title: again.title, parts: again.parts.main, date: dayOf(again.parts.main) } };
      }
      // A free day: without another gym session.
      const suggest = ahead.find(d => free(d) && !on(d).some(gym)) || null;
      const next = !suggest && own?.main.length && !gap.length ? week.filter(a => gym(a) && planned(a) && a.parts && own.main.every(p => a.parts.all.includes(p))).map(a => a.date).sort()[0] : null;
      const freshFor = !suggest && legs ? ahead.map(legDay).find(a => a && planned(a))?.title : null;
      return { suggest, gap, ...(next ? { next, parts: own.main } : {}), ...(freshFor ? { freshFor } : {}) };
    }
    const fits = date => {
      if (red && date === today) return false;
      const there = on(date);
      // Not on or next to another hard ride, run or swim (one done yesterday counts) or a race, not on a gym day.
      if ([-1, 0, 1].some(k => on(shiftDate(date, k)).some(a => a.race || hardEndurance(a))) || there.some(gym)) return false;
      // Intervals on a bike or on foot are not done the day after heavy legs, nor the day before.
      if (missed.sport !== "swim" && [-1, 1].some(k => { const d = shiftDate(date, k); return loaded(d, "legs") || on(d).some(a => gym(a) && a.parts?.all.includes("legs")); })) return false;
      // What it replaces must be an easy planned session the app can remove.
      return there.every(a => a.status === "planned" && a.eventId);
    };
    // No other hard session of the sport this week, done or planned, and its easy ones done so far.
    const same = week.filter(a => a.sport === missed.sport && a.status !== "missed");
    const only = inWeek && ["ride", "run", "swim"].includes(missed.sport) && !same.some(hardEndurance);
    return { suggest: ahead.find(fits) || null, gap: only ? [missed.sport] : [], easyDone: only ? same.filter(a => a.status === "done").length : 0 };
  };

  // A race missed is over: nothing to move.
  const open = items.filter(a => a.status === "missed" && !a.race && a.date < today && (a.eventId || String(a.id).startsWith("gym:")) && isKey(a) && !decided.has(missedKey(a)))
    // The latest; of a day's gym plan and its strength event, the plan (it moves both).
    .sort((a, b) => b.date.localeCompare(a.date) || Number(Boolean(a.eventId)) - Number(Boolean(b.eventId)))
    .map(a => ({ missed: a, ...assess(a) }));
  const recent = open.filter(x => x.missed.date >= shiftDate(today, -2));
  // Later in the week: only when today repeats what was done and can take the missed one.
  const repeatsToday = x => x.missed.date >= monday && x.gap.length && x.suggest === today
    && (gym(x.missed) ? x.again : x.easyDone && on(today).some(a => a.sport === x.missed.sport));
  const pick = recent.find(x => x.gap.length && x.suggest) || open.find(repeatsToday) || recent[0];
  if (!pick) return null;
  const { missed, suggest, ...found } = pick;
  const replaces = suggest && !gym(missed) ? on(suggest).map(a => ({ eventId: a.eventId, title: a.title })) : [];
  return { key: missedKey(missed), eventId: missed.eventId || null, gymDate: gym(missed) && !missed.eventId ? missed.date : null,
    title: missed.title, sport: missed.sport, date: missed.date, minutes: missed.minutes ?? null, suggest, replaces, days: ahead, ...found };
}

// ---- the card's words --------------------------------------------------------------
const PART_NAMES = () => ({ legs: L("nohy", "legs"), back: L("záda", "back"), chest: L("hrudník", "chest"), shoulders: L("ramena", "shoulders"), arms: L("paže", "arms") });
// "legs", "chest and shoulders"; back, chest and more together are the upper body.
function partNames(parts) {
  if (parts.includes("back") && parts.includes("chest") && parts.length > 2) return parts.includes("legs") ? L("celé tělo", "full body") : L("horní polovinu těla", "upper body");
  const names = PART_NAMES();
  const list = parts.map(p => names[p]);
  return list.length < 2 ? list.join("") : list.slice(0, -1).join(", ") + L(" a ", " and ") + list.at(-1);
}
const lower = text => text.charAt(0).toLowerCase() + text.slice(1);
// "today", "on Sunday" inside a sentence.
const onDay = (date, today) => date === today ? L("dnes", "today") : lower(ON()[weekday(date)]);

// What was missed and what the week looks like without it, then the key sentence on what to do.
export function missedWorkoutView(m, today) {
  if (!m) return null;
  const { gap: missing = [], again: repeated = null, next: later = null, parts = [], freshFor: fresh = null, easyDone = 0, ...out } = m;
  // German, French and Spanish keep the short card they have words for (language-packs.js); the proposal is the same.
  const own = !previewLang(), gap = own ? missing : [], again = own ? repeated : null, next = own ? later : null, freshFor = own ? fresh : null;
  const youMissed = (shiftDate(today, -1) === m.date ? L("Včera", "Yesterday") : ON()[weekday(m.date)]) + L(" zůstal nesplněný trénink ", " you missed ") + m.title + ".";
  const from = FROM()[weekday(m.date)];
  if (again) {
    const have = partNames(again.parts), want = partNames(gap), day = onDay(m.suggest, today);
    return { ...out,
      text: L(`Trénink na ${have} byl ${onDay(again.date, today)} a ${day} je znovu. Na ${want} tento týden žádný nebyl a ani není v plánu.`, `You had a workout for ${have} ${onDay(again.date, today)} and you have another ${day}. Nothing for ${want} yet this week, and nothing planned.`),
      advice: L(`Vyměnit ${day} ${have} za ${want}?`, `Swap ${have} for ${want} ${day}?`),
      detail: from + L(", místo: ", ", replaces ") + again.title,
      move: L(`Trénovat ${day} ${want}`, `Train ${want} ${day}`) };
  }
  const gymGap = gap.length > 0 && gym(m);
  const sportGap = gap.length > 0 && !gym(m) ? { ride: L("Jiná klíčová jízda tento týden nebyla a ani není v plánu.", "No other key ride this week, done or planned."), run: L("Jiný klíčový běh tento týden nebyl a ani není v plánu.", "No other key run this week, done or planned."), swim: L("Jiné klíčové plavání tento týden nebylo a ani není v plánu.", "No other key swim this week, done or planned.") }[m.sport] : null;
  const text = youMissed + (gymGap ? " " + L(`Na ${partNames(gap)} tento týden žádný jiný trénink není.`, `Nothing else trains ${partNames(gap)} this week.`) : sportGap ? " " + sportGap : "");
  const to = m.suggest === today ? L("na dnešek", "to today") : m.suggest ? TO()[weekday(m.suggest)] : null;
  const advice = to ? L("Přesuň ho ", "Move it ") + to + "?"
    : next ? L(`Nech ho být, trénink na ${partNames(parts)} máš znovu ${onDay(next, today)}.`, `Let it go, you train ${partNames(parts)} again ${onDay(next, today)}.`)
    : freshFor ? L(`Nech ho být, nohy potřebuješ čerstvé na ${freshFor}.`, `Let it go, you need fresh legs for ${freshFor}.`)
    : L("Nech ho být, zbytek týdne zůstává podle plánu.", "Let it go, the rest of the week stays as planned.");
  const replaced = [...m.replaces.map(r => r.title), ...(repeated ? [repeated.title] : [])];
  const detail = to ? from + (replaced.length ? L(", místo: ", ", replaces ") + replaced.join(", ") : "") : null;
  const move = to ? (m.suggest === today ? L("Přesunout na dnešek", "Move to today") : L("Přesunout ", "Move ") + to) : null;
  return { ...out, text, advice, detail, move };
}

// The sessions let go ("Skip it"), kept two weeks: the card does not come back for them.
async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS missed_decisions (user_id INTEGER NOT NULL, item_key TEXT NOT NULL, decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, item_key))").run();
}
export async function missedDecisions(db) {
  await ensure(db);
  const rows = (await db.prepare("SELECT item_key FROM missed_decisions WHERE user_id=? AND decided_at>=datetime('now','-14 days')").bind(db.userId).all()).results || [];
  return new Set(rows.map(r => r.item_key));
}
// skip: true lets it go, false brings the card back (its Undo).
export async function decideMissed(db, key, skip) {
  if (!/^[A-Za-z0-9:_-]{1,90}$/.test(String(key || ""))) throw new Error(L("Neplatný trénink.", "Invalid workout."));
  await ensure(db);
  if (skip) await db.prepare("INSERT INTO missed_decisions(user_id,item_key) VALUES(?,?) ON CONFLICT(user_id,item_key) DO UPDATE SET decided_at=CURRENT_TIMESTAMP").bind(db.userId, key).run();
  else await db.prepare("DELETE FROM missed_decisions WHERE user_id=? AND item_key=?").bind(db.userId, key).run();
}
// The swap on the card, so its button may trade the two days (routes-gym.js "move"). Written once.
export async function offerSwap(db, from, to, decided = new Set()) {
  if (!decided.has(swapKey("offer", from, to))) await decideMissed(db, swapKey("offer", from, to), true);
}
