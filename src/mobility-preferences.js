// Weekdays use ISO numbering (Monday 1). A missing or invalid preference
// must never opt someone into a recurring plan.
export function mobilityPreferences(value) {
  const days = [...new Set((Array.isArray(value?.days) ? value.days : []).filter(n => Number.isInteger(n) && n >= 1 && n <= 7))].sort();
  const mode = value?.mode === 'manual' ? 'manual' : value?.mode === 'auto' && days.length ? 'auto' : 'suggest';
  const minutes = [5, 10, 15, 20, 30].includes(value?.minutes) ? value.minutes : 10;
  return { mode, days, minutes };
}
