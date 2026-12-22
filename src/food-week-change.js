// What Food → Week adds to a day's calorie target (or takes off it), on every
// screen. The app works it out from the days gone by (WeekBalance.swift) and
// sends it with each request, X-Food-Week: "2026-12-22:180,2026-12-23:180".
// An app that sends nothing keeps the day's own target.
import { AsyncLocalStorage } from "node:async_hooks";
import { refillMacros } from "./diet.js";
import { localToday } from "./user-time.js";

// The same limits as in the app: at most this much on one day, and a cut of at most a tenth of the target.
const MOST_A_DAY = 210, MOST_CUT = 0.1, STEP = 10;
const current = new AsyncLocalStorage();

/** The header as { date: kcal }; what is not a date with a whole number within the limit is left out. */
export function weekChanges(header) {
  const changes = {};
  for (const part of String(header || "").slice(0, 200).split(",").slice(0, 7)) {
    const match = /^\s*(\d{4}-\d{2}-\d{2}):([+-]?\d{1,3})\s*$/.exec(part);
    const kcal = match ? Number(match[2]) : 0;
    if (kcal && Math.abs(kcal) <= MOST_A_DAY) changes[match[1]] = kcal;
  }
  return changes;
}

export const withWeekChanges = (header, fn) => current.run(weekChanges(header), fn);

/** Whether this request changes that day at all. */
export const hasWeekChange = date => Boolean(current.getStore()?.[date]);

const tens = v => Math.max(0, Math.floor(v / STEP) * STEP);

// What the change really is on this day. A cut gives way to a workout, to the
// safe minimum and to what is already eaten; an own calorie goal is never cut.
function changeOf(nutrition, asked) {
  if (asked >= 0) return asked;
  const b = nutrition.calorieBreakdown || {}, target = nutrition.calorieTarget;
  const minimum = Number(b.floorTarget ?? b.minTarget);
  if (nutrition.ownTarget || !(minimum > 0) || (Array.isArray(b.workouts) && b.workouts.some(w => Number(w?.kcal) > 0))) return 0;
  const floor = Math.max(minimum, Number(nutrition.foodLog?.totals?.kcal) || 0);
  return -Math.min(-asked, tens(target * MOST_CUT), tens(target - floor)) || 0;
}

/**
 * The day (/analysis/daily after applyEnergyBudget) with the week's change in
 * its target and macros, as a copy: the day itself may be a cached one. Only
 * today and the days ahead change. `weekChange` keeps the change and the day's own numbers.
 */
export function withWeekChange(daily, date) {
  const nutrition = daily?.nutrition, asked = current.getStore()?.[date];
  if (!asked || !(nutrition?.calorieTarget > 0) || nutrition.weekChange || date < localToday()) return daily;
  const kcal = changeOf(nutrition, asked);
  if (!kcal) return daily;
  const own = nutrition.macros || {}, target = nutrition.calorieTarget + kcal;
  return {
    ...daily,
    calories: { ...daily.calories, target },
    nutrition: {
      // The settings show the computed target, without the week.
      autoCalorieTarget: nutrition.calorieTarget,
      ...nutrition,
      calorieTarget: target,
      macros: refillMacros({ ...own }, target),
      weekChange: { kcal, target: nutrition.calorieTarget, protein: own.protein_g ?? null, carbs: own.carbs_g ?? null, fat: own.fat_g ?? null }
    }
  };
}
