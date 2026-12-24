// The workouts behind the homepage's muscle figure (public/site/home/figure/workouts.json): Aurin's own gym generator for
// every muscle and every pair of them in 30, 45 and 60 minutes, and how tired each workout leaves the body. The visitor's
// browser only looks them up. Run again after a change of the generator, the exercise names or the recovery times:
//   node scripts/site-home-figure.mjs
// {"chest+triceps": {"45": [minutes, [[exercise, kg, reps, sets], …], [[muscle, 2 tired | 1 recovering, hours to fresh], …]]},
//  "ex": [names], "swap": {exercise: [[name, kg, reps], …]}}
import {writeFileSync} from 'node:fs';
import {withLang} from '../src/lang.js';
import {generateStrengthPlan} from '../src/strength-generator.js';
import {muscleFatigue} from '../src/muscle-fatigue.js';
import {gymAlternatives} from '../src/gym-catalog.js';

const DATE = '2026-10-08';
const FOCUS = {quads: ['quads'], hamstrings: ['hamstrings'], glutes: ['hips'], calves: ['calves'], chest: ['chest'], back: ['lats', 'upper_back'],
  lower_back: ['lower_back'], traps: ['traps'], shoulders: ['front_delts', 'side_delts'], rear_delts: ['rear_delts'], biceps: ['biceps'],
  triceps: ['triceps'], forearms: ['forearms'], core: ['abs', 'obliques']};
// A rested sample athlete who runs and has a full gym.
const athlete = {date: DATE, profile: {mainSport: 'running', sex: 'male', age: 35, height: 180, weight: 76},
  trainingSetup: {daysPerWeek: 3, experience: 'intermediate', equipment: 'gym', warmup: false, stretching: false, cardio: 'none'},
  adaptive: {recovery: {score: 85, zone: 'green'}, strengthVolumeModifier: 1}, athleteState: {status: 'active', memories: []},
  running: {recentActivities: [], plannedWorkouts: []}, cycling: {recentActivities: [], plannedWorkouts: []},
  strength: {history: [], recentCompletedSets: [], plannedSessions: []}};

const muscles = Object.keys(FOCUS), names = [], out = {};
const index = name => names.includes(name) ? names.indexOf(name) : names.push(name) - 1;

function workout(ids, minutes) {
  const plan = generateStrengthPlan(athlete, {durationMinutes: minutes, focusMuscles: ids.flatMap(id => FOCUS[id])});
  const rows = {};
  for (const [type, name, , kg, reps] of plan.rows) if (type === 'WORK') (rows[name] ??= [index(name), +kg || 0, reps, 0])[3]++;
  const list = Object.values(rows);
  const sets = list.flatMap(([i, kg, reps, count]) => Array.from({length: count}, (_, n) => ({workout_date: DATE, exercise: names[i],
    set_no: n + 1, actual_kg: kg, actual_reps: parseInt(reps), rpe: 8, type: 'WORK', completed: 1})));
  const after = muscleFatigue({sets, now: Date.parse(DATE + 'T18:00:00Z'), today: DATE}).muscles;
  return [plan.timing.estimatedMinutes, list, after.filter(m => m.state !== 'rested').map(m => [m.id, m.state === 'fatigued' ? 2 : 1, m.hours])];
}

withLang('en', () => {
  for (const [n, first] of muscles.entries()) for (const second of [null, ...muscles.slice(n + 1)]) {
    const ids = second ? [first, second] : [first];
    out[ids.join('+')] = Object.fromEntries([30, 45, 60].map(minutes => [minutes, workout(ids, minutes)]));
  }
  out.swap = Object.fromEntries(names.map((name, i) => [i, gymAlternatives(name, [], [], {}, undefined, {sex: 'male', experience: 'regular'})
    .slice(0, 3).map(a => [a.name, a.kg || 0, a.reps])]));
});
out.ex = names;
writeFileSync(new URL('../public/site/home/figure/workouts.json', import.meta.url), JSON.stringify(out));
console.log(`${Object.keys(out).length - 2} muscles and pairs, ${names.length} exercises`);
