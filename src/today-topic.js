// The one topic of Today's coach sentence (Petr 2026-12-09, doc "Co kouč
// říká v Today"): the server picks the subject that matters most right now,
// from every tab, and the AI writes only about it. It is picked again on
// every opening, so the card follows the day: the night in the morning, food
// before a session, recovery after it, tomorrow in the evening, sleep late.
// A topic with phases (tomorrow: dinner, then bedtime) gives a new text when
// its phase changes. Food topics need a food log: without one the coach
// would say "you have hardly eaten" to someone who only does not log.
//
// Keys, highest first:
//   status      sick, injured, on a break or back from illness
//   body        a red or yellow day, nights under the need, load well above usual
//   sleep       the last 90 minutes before bedtime (beats everything below)
//   fuel        a session in 45 min to 3 h, food logged today, last meal over 3 h ago
//   lowIntake   3 of the last 4 fully logged days under 75 % of the plan or the safe minimum
//   recover     after a hard session, dinner logged, protein under 60 % of the goal
//   tomorrow    a long or key session or a race tomorrow: dinner, then bedtime
//   race        a main race in 14 days or less (mornings)
//   day         readiness and the day's plan, as before

const minutes = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || "")); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

// A fully logged day: at least 3 entries and a dinner.
export const fullyLogged = d => Boolean(d) && num(d.entries) >= 3 && Boolean(d.dinner);

// The topics that may not come back yet: the same topic of 4 to 7 two days in
// a row; low intake then rests 3 days. history: the topics of the days before
// today, newest first ([yesterday, the day before, …]), each a list of keys.
export function restingTopics(history = []) {
  const had = (i, key) => Array.isArray(history[i]) && history[i].includes(key);
  const out = new Set();
  for (const key of ["lowIntake", "recover", "tomorrow", "race"]) {
    if (had(0, key) && had(1, key)) out.add(key);
  }
  if ((had(1, "lowIntake") && had(2, "lowIntake")) || (had(2, "lowIntake") && had(3, "lowIntake"))) out.add("lowIntake");
  return out;
}

// f: the facts todayFacts builds (now, bedtimeTonight, athleteState,
// injuryNoted, checkin, readinessZone, trends, sessions, food, foodDays,
// tomorrow, race, nightShift). Returns { key, phase }.
export function todayTopic(f = {}, history = []) {
  const now = minutes(f.now);
  const resting = restingTopics(history);
  const pick = (key, phase = null) => ({ key, phase });
  const open = key => !resting.has(key);

  if (f.athleteState || f.injuryNoted || f.checkin === "sick") return pick("status");
  const t = f.trends || {};
  if (["red", "yellow"].includes(f.readinessZone) || num(t.nightsUnderNeed?.nights) >= 3 || t.acwr?.level === "wellAbove") return pick("body");
  if (now == null) return pick("day");

  // Late in the evening only sleep; after midnight the evening goes on.
  let bed = minutes(f.bedtimeTonight), at = now;
  if (bed != null && bed < 12 * 60) bed += 1440;
  if (at < 4 * 60) at += 1440;
  if (bed != null && at >= bed - 90) return pick("sleep");

  const sessions = Array.isArray(f.sessions) ? f.sessions : [];
  const food = f.food || {};
  const logs = num(food.entries) > 0;
  // fuel: the next session still ahead, with food logged earlier today.
  const next = sessions.filter(s => !s.done && minutes(s.time) != null && minutes(s.time) > now).sort((a, b) => minutes(a.time) - minutes(b.time))[0];
  const last = minutes(food.lastAt);
  if (next && logs && last != null) {
    const ahead = minutes(next.time) - now;
    if (ahead >= 45 && ahead <= 180 && now - last > 180) return pick("fuel");
  }

  // lowIntake: past fully logged days only; it ends once today reaches 90 % of the plan.
  const days = (Array.isArray(f.foodDays) ? f.foodDays : []).slice(0, 4);
  const floor = num(food.minimum);
  const short = days.filter(d => fullyLogged(d) && num(d.target) > 0
    && (num(d.kcal) < 0.75 * num(d.target) || (floor != null && num(d.kcal) < floor))).length;
  // Still training: a session today, or the last 7 days' load not well below the usual.
  const trains = sessions.length > 0 || (Boolean(t.acwr?.level) && t.acwr.level !== "wellBelow");
  const todayDone = num(f.kcalTarget) > 0 && num(f.kcalEaten) >= 0.9 * num(f.kcalTarget);
  if (open("lowIntake") && short >= 3 && trains && !todayDone) return pick("lowIntake");

  // recover: a hard session done, dinner logged, protein still short.
  // Strength work counts: protein after the gym matters as much (sports-nutritionist check).
  const hardDone = sessions.some(s => s.done && (s.hard || s.sport === "strength"));
  const p = f.protein || {};
  if (open("recover") && hardDone && food.dinner && num(p.target) > 0 && num(p.eaten) < 0.6 * num(p.target)) return pick("recover");

  // tomorrow: from 17:00 and after today's last session; dinner, then bedtime.
  const keyTomorrow = (Array.isArray(f.tomorrow) ? f.tomorrow : []).some(s => s.hard || num(s.minutes) >= 90) || num(f.race?.daysLeft) === 1;
  const sessionsLeft = sessions.some(s => !s.done);
  if (open("tomorrow") && keyTomorrow && now >= 17 * 60 && !sessionsLeft) {
    const phase = food.dinner || now >= 20 * 60 ? "bedtime" : "dinner";
    // No bedtime on the evening of a night shift (readiness.js noBedtime).
    if (phase === "dinner" || !f.nightShift) return pick("tomorrow", phase);
  }

  // race: mornings, 2 to 14 days out.
  const left = num(f.race?.daysLeft);
  if (open("race") && left != null && left >= 2 && left <= 14 && now < 12 * 60) return pick("race");

  return pick("day");
}

const DAY = 864e5;
const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * DAY).toISOString().slice(0, 10);

// The 4 days before today, newest first: eaten kcal, the day's target, the
// number of entries and whether a dinner was logged; and the topics of
// Today's coach the 4 days before (screen-texts.js keeps them with the
// day's text). Three reads on the tables' keys, a few dozen rows.
export async function topicHistory(db, userId, date, { entryTime, mealOf }) {
  const from = shift(date, -4);
  const safe = q => q.then(r => r.results || [], error => { if (/no such table|no such column/i.test(String(error?.message || error))) return []; throw error; });
  const [logs, targets, texts] = await Promise.all([
    safe(db.prepare("SELECT consumed_date AS date, consumed_at, note, kcal FROM food_logs WHERE user_id = ? AND consumed_date >= ? AND consumed_date < ? AND (status IS NULL OR status = 'eaten')").bind(userId, from, date).all()),
    safe(db.prepare("SELECT date, target_kcal FROM nutrition_days WHERE user_id = ? AND date >= ? AND date < ?").bind(userId, from, date).all()),
    safe(db.prepare("SELECT day, json_extract(basis_json, '$.topics') AS topics FROM ai_screen_texts WHERE user_id = ? AND screen = 'today' AND day >= ? AND day < ?").bind(userId, from, date).all())
  ]);
  const note = n => { try { const v = JSON.parse(n || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
  const days = [1, 2, 3, 4].map(i => {
    const d = shift(date, -i), rows = logs.filter(r => r.date === d);
    return { date: d, kcal: Math.round(rows.reduce((s, r) => s + (num(r.kcal) || 0), 0)), target: num(targets.find(r => r.date === d)?.target_kcal),
      entries: rows.length, dinner: rows.some(r => mealOf(note(r.note), entryTime(r.consumed_at)) === "dinner") };
  });
  const topicsOf = d => texts.filter(r => r.day === d).flatMap(r => { try { const v = JSON.parse(r.topics || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } });
  return { foodDays: days, topicDays: [1, 2, 3, 4].map(i => topicsOf(shift(date, -i))) };
}
