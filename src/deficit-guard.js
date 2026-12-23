// The food version's limits on losing weight (Close testers, RECIPES_ENABLED;
// NAVRH.md §4, the scientist's review 2026-11-25). Estimates throughout.
import { BREASTFEEDING_WORDS, PREGNANCY_WORDS } from './pain-words.js';
import { weeklyGoalKg } from './energy-profile.js';

// Energy left after training stays at 30 kcal per kg of lean mass or more,
// where low energy availability begins (Loucks 2003, Mountjoy 2018/2023).
// Lean mass is not measured: body fat is estimated from BMI, age and sex
// (Deurenberg 1991, BF % = 1.2 BMI + 0.23 age - 10.8 male - 5.4), kept within
// 8-35 %. Without height or age, 85 % of the weight for men, 75 % for women.
export const EA_KCAL_PER_LEAN_KG = 30;
export function leanMassKg(weightKg, sex, heightCm = null, age = null) {
  const kg = Number(weightKg), m = Number(heightCm) / 100, years = Number(age);
  if (!(kg > 0) || (sex !== 'male' && sex !== 'female')) return null;
  if (!(m >= 1 && m <= 2.3) || !(years >= 18)) return kg * (sex === 'male' ? 0.85 : 0.75);
  const fat = 1.2 * kg / (m * m) + 0.23 * years - 10.8 * (sex === 'male' ? 1 : 0) - 5.4;
  return kg * (1 - Math.min(35, Math.max(8, fat)) / 100);
}
// The rest day's floor: the lean mass rule, never below the profile's own
// floor (resting metabolism, 1500 men / 1200 women, energy-profile.js).
export function planFloor(baseFloor, weightKg, sex, heightCm = null, age = null) {
  const lean = leanMassKg(weightKg, sex, heightCm, age);
  return Math.round(Math.max(Number(baseFloor) || 0, lean ? EA_KCAL_PER_LEAN_KG * lean : 0));
}

// No deficit two weeks before the main race and a week after it.
export const RACE_AHEAD_DAYS = 14, RACE_RECOVERY_DAYS = 7;
// Losing faster than 1 % of body weight a week stops the deficit.
export const FAST_LOSS_SHARE = 0.01;
// "Little logged": under half of the floor on 3 of the last 7 days that have food logged.
export const LOW_LOG_SHARE = 0.5, LOW_LOG_DAYS = 3;

const days = (from, to) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);
export const mondayOf = date => { const d = new Date(date + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d.toISOString().slice(0, 10); };

// Why the day plans no deficit although the goal is losing, or null.
// young and pregnant: under 18, or a pregnancy in the coach's memory;
// skip: "Skip this week"; race: the main race close or just behind;
// fast: weight dropping faster than 1 % a week; low: little food logged.
export function deficitStop({ date, age, memories = [], skipWeek, eventDate, planRaceDates = [], weeklyRateKg, samples = 0, weightKg, loggedKcal = [], floor }) {
  if (Number(age) > 0 && Number(age) < 18) return 'young';
  if (memories.some(m => PREGNANCY_WORDS.test(String(m)))) return 'pregnant';
  if (skipWeek && skipWeek === mondayOf(date)) return 'skip';
  // The main race of the profile, or a race of a training plan.
  for (const race of [eventDate, ...planRaceDates]) if (/^\d{4}-\d{2}-\d{2}$/.test(String(race || ''))) {
    const left = days(date, race);
    if (left <= RACE_AHEAD_DAYS && left >= -RACE_RECOVERY_DAYS) return 'race';
  }
  if (Number(samples) >= 4 && Number(weightKg) > 0 && Number(weeklyRateKg) < -FAST_LOSS_SHARE * Number(weightKg)) return 'fast';
  if (Number(floor) > 0 && loggedKcal.filter(k => Number(k) > 0 && Number(k) < LOW_LOG_SHARE * floor).length >= LOW_LOG_DAYS) return 'low';
  return null;
}

// Food → Week takes nothing off a day whenever a losing goal would stop too
// (whatever the goal is), while gaining, breastfeeding, ill or injured, on a
// day that keeps its food for the training around it (fuel-day.js keepsFood),
// and when any of it could not be read (known false, or no state).
export function weekKeepsTargets({ state, known = true, training = false, goal, ...rest }) {
  if (!state || !known) return 'unknown';
  if (training) return 'training';
  if (state.status === 'sick' || state.status === 'injured') return state.status;
  if (weeklyGoalKg(goal) > 0) return 'gain';
  const memories = state.memories || [];
  if (memories.some(m => BREASTFEEDING_WORDS.test(String(m)))) return 'breastfeeding';
  return deficitStop({ ...rest, memories });
}

// What the Food screen says (the scientist's texts W1, W2, W3).
export function planNote(stop, floorHolds, L) {
  if (stop === 'sick') return L('Během nemoci držíme udržovací kalorie bez deficitu. Tvůj cíl se vrátí, až přepneš na Aktivní.', "No calorie deficit while you're sick. Your goal returns when you switch to Active.");
  if (stop === 'low') return L('Plán možná nepokryje tvůj trénink tento týden, takže jsme přidali jídlo. Cíle jsou odhady.', "Your plan may not cover your training this week, so we've added a meal. Targets are estimates.");
  if (stop === 'fast') return L('Váha klesá rychleji než tvé zvolené tempo, takže plán zatím zůstává na udržování.', 'Weight is dropping faster than your chosen pace, so the plan stays at maintenance for now.');
  if (floorHolds) return L('Tento cíl je pod tím, co tvůj trénink podle odhadu potřebuje, takže plán níž nepůjde.', "This goal is below what your training is estimated to need, so the plan won't go lower.");
  return null;
}
