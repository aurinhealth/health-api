// A gym plan's sessions before it starts (GET /app/api/plans/preview?first=1): each one built by the gym generator
// itself, so its working sets are those of the workout made later for an athlete with fresh muscles. Saves nothing.
import { getTemplate, gymPhaseFor, isWeekBOf } from "./training-plans.js";
import { generateStrengthPlan, plannedSessionFromRows } from "./strength-generator.js";
import { L } from "./lang.js";

const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 864e5).toISOString().slice(0, 10);
const LONGEST = 90;
const minutesOn = day => day?.minutes == null || day.minutes === "" || !Number.isFinite(Number(day.minutes)) ? 60 : Math.min(LONGEST, Math.max(0, Number(day.minutes)));

// One week: `days` are the week plan's sports a day and `availability` its time a day (0 = Monday).
function weekSessions(plan, monday, { days, availability, setup, profile }) {
  const planned = [], out = [], gymDays = days.filter(d => (d || []).includes("gym")).length;
  for (let i = 0; i < 7; i++) {
    const date = shift(monday, i), phase = gymPhaseFor(plan, date, days);
    if (!phase) continue;
    const minutes = minutesOn(availability?.[i]);
    let sets = 0;
    if (minutes > 0) {
      const context = { date, profile, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: [], plannedSessions: planned.slice() }, athleteState: { status: "active", memories: [] },
        trainingSetup: { ...setup, ...(phase.equipment ? { equipment: phase.equipment, stations: [] } : {}) } };
      const { rows } = generateStrengthPlan(context, { durationMinutes: minutes, planPhase: phase, weeklyGymDays: gymDays });
      sets = rows.filter(r => r[0] === "WORK").length;
      planned.push(plannedSessionFromRows(date, rows));
    }
    out.push({ date, sport: "gym", label: phase.part || L("celé tělo", "full body"), minutes, sets });
  }
  return out;
}

// `usual`: the usual week as the start would save it; `first`: the first week as it will be (its own changes, the calendar).
// Returns the sets of every week and the first week's sessions from `from` on.
export function gymPlanSets({ templateId, startDate, perWeek = null }, { usual, first, from, setup, profile }) {
  const plan = { templateId, startDate, perWeek }, known = new Map();
  const weeks = getTemplate(templateId).weeks.map((spec, i) => {
    const monday = shift(startDate, i * 7), b = usual.alternate && usual.availabilityB && isWeekBOf(monday, usual.alternate);
    // Weeks alike (the same phase and time) are built once.
    const key = JSON.stringify([spec.gym, Boolean(b)]);
    if (!known.has(key)) known.set(key, weekSessions(plan, monday, { days: usual.days, availability: b ? usual.availabilityB : usual.availability, setup, profile }).reduce((sum, x) => sum + x.sets, 0));
    return known.get(key);
  });
  return { weeks, first: weekSessions(plan, startDate, { days: first.days, availability: first.availability, setup, profile }).filter(x => x.date >= from) };
}
