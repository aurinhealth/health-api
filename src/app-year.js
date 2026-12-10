// Training → Your training grid (year grid, approved 2026-11-30): every day of
// a year with the minutes per sport that was done, from the same calendar the
// month shows (app-calendar.js, both sources once, gym plans with sets logged).
// Walks and hikes do not count (as the milestones). The app colours each day,
// filters by sport and counts the active days, weeks and days per sport.
import { activityKindOf } from "./activity-match.js";

const SKIP = new Set(["walk", "walking", "hike", "hiking"]);
const GROUP = { ride: "ride", run: "run", swim: "swim", strength: "gym", gym: "gym" };

// The sport group a done activity counts for, or null for a walk or a hike.
export function yearSport(sport) {
  const s = String(sport || "").toLowerCase();
  if (SKIP.has(s)) return null;
  return GROUP[s] || "other";
}

// calendar: buildCalendar's answer for the year so far. Returns only the days
// with something done: [{ date, sports: { ride: 62, gym: 45 } }] (minutes,
// at least 1 so a gym plan without a length still counts).
export function yearDays(calendar) {
  const out = [];
  for (const day of calendar?.days || []) {
    const sports = {};
    for (const a of day.activities || []) {
      if (a.status !== "done") continue;
      const group = yearSport(a.sport);
      if (!group) continue;
      sports[group] = (sports[group] || 0) + Math.max(1, Math.round(Number(a.minutes) || 0));
    }
    if (Object.keys(sports).length) out.push({ date: day.date, sports });
  }
  return out;
}

// year: the year asked for; today: the user's local date; earlier: whether
// anything was done before the year began (history from Apple Health counts).
// A new user's months before the first workout are not drawn (drawFrom).
export function buildYear({ year, today, calendar, earlier = false }) {
  const days = yearDays(calendar);
  const start = `${year}-01-01`;
  const drawFrom = earlier || !days.length ? start : days[0].date.slice(0, 8) + "01";
  return { year, today, drawFrom, days };
}

// Older activity rows (health_datapoints, newest first): anything but a walk
// or a hike means the athlete has history from before the year.
export function hasHistory(rows = []) {
  return rows.some(row => {
    let p = {};
    try { p = JSON.parse(row.payload_json || "{}"); } catch { p = {}; }
    return activityKindOf(p.exercise?.exerciseType || p.type || p.category) !== "walk";
  });
}

// The range one year asks for: from 1 January to today or 31 December.
export function yearRange(year, today) {
  const start = `${year}-01-01`, end = `${year}-12-31`;
  return { start, end: end < today ? end : today };
}
