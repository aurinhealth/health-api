// A gym plan's sessions before it starts (GET /app/api/plans/preview?first=1): each one built by the gym generator
// itself, so its working sets are those of the workout made later for an athlete with fresh muscles. Saves nothing.
import { getTemplate, gymPhaseFor, isWeekBOf } from "./training-plans.js";
import { generateStrengthPlan, plannedSessionFromRows } from "./strength-generator.js";
import { L } from "./lang.js";

const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 864e5).toISOString().slice(0, 10);
// A gym day without a length from the week planner takes its free time, up to 90 minutes, an hour when none is set
// (strength-gateway.js); under 30 minutes no session is made.
const LONGEST = 90, SHORTEST = 30;
const freeOn = day => day?.minutes == null || day.minutes === "" || !Number.isFinite(Number(day.minutes)) ? null : Math.max(0, Number(day.minutes));

// One week: `days` are the week plan's sports a day (0 = Monday), `lengthOn(i)` a day's { minutes, role }.
function weekSessions(plan, monday, { days, lengthOn, setup, profile }) {
  const planned = [], out = [], gymDays = days.filter(d => (d || []).includes("gym")).length;
  for (let i = 0; i < 7; i++) {
    const date = shift(monday, i), phase = gymPhaseFor(plan, date, days);
    if (!phase) continue;
    const { minutes, role } = lengthOn(i);
    let sets = 0;
    if (minutes >= SHORTEST) {
      const context = { date, profile, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: [], plannedSessions: planned.slice() }, athleteState: { status: "active", memories: [] },
        trainingSetup: { ...setup, ...(phase.equipment ? { equipment: phase.equipment, stations: [] } : {}) } };
      const { rows } = generateStrengthPlan(context, { durationMinutes: minutes, planPhase: phase, weeklyGymDays: gymDays, ...(role === "gym_upper" ? { focus: "upper", focusSource: "week" } : {}) });
      sets = rows.filter(r => r[0] === "WORK").length;
      planned.push(plannedSessionFromRows(date, rows));
    }
    out.push({ date, sport: "gym", label: phase.test ? L("test síly", "strength test") : phase.part || L("celé tělo", "full body"), minutes, sets });
  }
  return out;
}

// `usual`: the usual week as the start would save it; `first`: the first week as it will be (its own changes, the calendar);
// `chipOn(date)`: the week planner's gym session of a day of the first week ({ minutes, role }), if it made one.
// Returns the sets of every week and the first week's sessions from `from` on. Later weeks are close, not exact:
// weeks of the same phase are built once, and what is trained until then is not known.
export function gymPlanSets({ templateId, startDate, firstDay = null, perWeek = null }, { usual, first, chipOn = () => null, from, setup, profile }) {
  const plan = { templateId, startDate, firstDay, perWeek }, known = new Map(), monday = startDate;
  const free = day => ({ minutes: Math.min(LONGEST, freeOn(day) ?? 60) });
  const chips = Array.from({ length: 7 }, (_, i) => chipOn(shift(monday, i))), usualLength = Math.max(0, ...chips.map(c => c?.minutes || 0)) || LONGEST;
  const start = weekSessions(plan, monday, { days: first.days, lengthOn: i => chips[i] || free(first.availability?.[i]), setup, profile });
  const weeks = getTemplate(templateId).weeks.map((spec, w) => {
    if (w === 0) return start.reduce((sum, x) => sum + x.sets, 0);
    const b = Boolean(usual.alternate && usual.availabilityB && isWeekBOf(shift(monday, w * 7), usual.alternate)), availability = b ? usual.availabilityB : usual.availability;
    const key = JSON.stringify([spec.gym, b]);
    // A day with the first week's time keeps the length it has there.
    const lengthOn = i => chips[i] && freeOn(availability?.[i]) === freeOn(first.availability?.[i]) ? chips[i] : { minutes: Math.min(usualLength, free(availability?.[i]).minutes) };
    if (!known.has(key)) known.set(key, weekSessions(plan, shift(monday, w * 7), { days: usual.days, lengthOn, setup, profile }).reduce((sum, x) => sum + x.sets, 0));
    return known.get(key);
  });
  return { weeks, first: start.filter(x => x.date >= from) };
}
