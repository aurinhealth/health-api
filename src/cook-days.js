// Which days are for cooking and which meals one cooking feeds (approved
// Household v11). Dates are YYYY-MM-DD, weekdays Monday 0 to Sunday 6.
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
const weekday = date => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;
export const COVER_DAYS = 3;
export const MAX_MOVES = 7;

// Monday 0 to Sunday 6, sorted, each once; null = not chosen yet.
export function cleanCookDays(v) {
  if (!Array.isArray(v)) return null;
  return [...new Set(v.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
}
// This week's moved cook days, { from: to }: both in one week, the newest seven.
export function cleanCookMoves(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const week = d => shift(d, -weekday(d));
  const real = d => DATE.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) && shift(d, 0) === d;
  return Object.fromEntries(Object.entries(v).filter(([from, to]) => real(from) && real(String(to)) && from !== to && week(from) === week(String(to)))
    .sort(([a], [b]) => a.localeCompare(b)).slice(-MAX_MOVES));
}

export function isCookDay(date, days, moves = {}) {
  if (Object.values(moves).includes(date)) return true;
  return (days || []).includes(weekday(date)) && !moves[date];
}
// The cook day whose batch is this day's lunch, or null. The day after a cook
// day always; the second day only when nothing was cooked in between.
export function lunchSource(date, days, moves = {}) {
  const one = shift(date, -1), two = shift(date, -2);
  if (isCookDay(one, days, moves)) return isCookDay(date, days, moves) ? null : one;
  return isCookDay(two, days, moves) ? two : null;
}
// The meals one cooking feeds: its dinner and the lunches it reaches.
export function batchCovers(cook, days, moves = {}, { lunch = true } = {}) {
  const covers = [{ date: cook, meal: 'dinner' }];
  if (lunch) for (let n = 1; n < COVER_DAYS; n++) if (lunchSource(shift(cook, n), days, moves) === cook) covers.push({ date: shift(cook, n), meal: 'lunch' });
  return covers;
}
