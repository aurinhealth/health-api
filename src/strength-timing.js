import { L } from './lang.js';
import { EXERCISE_INTELLIGENCE, resolveLoad } from './strength-intelligence.js';
import { bySides, bothSidesTime } from './gym-sides.js';
import { EXERCISE_STATIONS } from './gym-equipment.js';

// The rest between the left and the right side of one set (prověrka tréninků
// bod 24): heavy work longer, a light isolation none, a beginner at least 30 s;
// the full rest comes after the second side. The app offers Skip.
export function sideRestFor(def = {}, reps = '', { beginner = false } = {}) {
  const low = Math.min(...(String(reps).match(/\d+/g) || ['10']).map(Number));
  const rest = def.fatigue >= 1 || low <= 8 ? 30 : def.fatigue <= .6 && !def.warmup ? 0 : 15;
  return beginner ? Math.max(30, rest) : rest;
}
// Include both sides of unilateral work, equipment setup, rests and gym delays.
// Rests are counted between sets of an exercise; moving to the next exercise
// is a changeover (setting up the station) instead of a full rest.
export function estimateStrengthTiming(rows, catalog, requestedMinutes = 60) {
  let workSeconds = 0, warmupSeconds = 0, restSeconds = 0;
  const exercises = [...new Set(rows.map(r => r[1]))], groups = new Map();
  rows.forEach((r, i) => {
    const def = catalog[r[1]] || {}, warm = r[0] === 'WARMUP';
    const reps = Math.max(...(String(r[4]).match(/\d+/g) || ['12']).map(Number));
    // A row of one side (L, P) is that side's work; an unsplit one-sided row holds both sides. The rest between
    // the sides is left out of the estimate everywhere: the app offers Skip, so the plan's sets don't depend on it.
    const side = String(r[13] || '').trim(), unsplit = !side && bothSidesTime(r[1], catalog);
    // The second side follows straight on: no setup time of its own.
    const seconds = Math.max(25, reps * 3.5) * (unsplit ? 2 : 1) + (side === 'P' ? 0 : 10);
    if (warm) warmupSeconds += seconds; else workSeconds += seconds;
    const last = rows[i + 1]?.[1] !== r[1];
    // Into a drop set straight away: only the time to change the weight.
    const next = rows[i + 1], intoOtherSide = side === 'L' && next?.[1] === r[1] && String(next?.[2]) === String(r[2]) && String(next?.[13] || '').trim() === 'P';
    const rest = intoOtherSide ? 0 : next?.[0] === 'DROP' ? 10 : warm ? 60 : Number(String(r[9] || '').match(/\[Pauza (\d+) s\]/)?.[1]) || 90;
    // Between the sides of a superset's set: no round rest yet (it follows the last row).
    if (intoOtherSide) {}
    else if (r[12] && !warm) { const key = r[12] + ':' + r[2]; groups.set(key, Math.max(groups.get(key) || 0, rest)); }
    else if (!last) restSeconds += rest;
  });
  // A superset rests once per round, after both exercises.
  restSeconds += [...groups.values()].reduce((a, b) => a + b, 0);
  const setupSeconds = 240 + exercises.length * 90;
  const bufferSeconds = Math.max(180, Math.round(requestedMinutes * 60 * .05));
  const totalSeconds = Math.round(workSeconds + warmupSeconds + restSeconds + setupSeconds + bufferSeconds);
  return { requestedMinutes, estimatedMinutes: Math.ceil(totalSeconds / 60), totalSeconds, workSeconds: Math.round(workSeconds), warmupSeconds: Math.round(warmupSeconds), restSeconds, setupSeconds, bufferSeconds };
}

const DROP_GOALS = new Set(['muscle', 'strength_muscle', 'muscle_fitness']);

// Rests by the gym goal: heavy strength sets need the longest, fitness the shortest.
const GOAL_RESTS = { strength: [180, 180, 120], strength_muscle: [150, 150, 90], muscle: [120, 105, 75], muscle_fitness: [90, 75, 60], fitness: [75, 60, 45] };
// A work set's rest; an exercise swapped in gets the same (gym-catalog.js gymAlternatives).
export function restFor(def = {}, goal = 'auto') {
  const [heavy, main, other] = GOAL_RESTS[goal] || [150, 120, 75];
  return def.fatigue >= 1.2 ? heavy : def.warmup ? main : other;
}
export function configureStrengthCoaching(rows, catalog, { factor = 1, muscleLoad = new Map(), protectedLegs = false, recoveryScore = null, firstSession = false, goal = 'auto', floors = new Map() } = {}) {
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i][0] === 'DROP') rows.splice(i, 1);
  for (const r of rows) {
    const def = catalog[r[1]] || {}, warm = r[0] === 'WARMUP';
    r[11] = 'FALSE'; r[12] = '';
    const rest = warm ? 60 : restFor(def, goal);
    r[9] = String(r[9] || '').replace(/\s*\[(?:Pauza|Strany) \d+ s\]/g, '').replace(/; (?:poslední série do technického selhání, jen při čistém provedení|last set to technical failure, only with clean technique)/g, '') + ' [Pauza ' + rest + ' s]' + (!warm && bySides(r[1], catalog) ? ' [Strany ' + sideRestFor(def, r[4], { beginner: firstSession }) + ' s]' : '');
  }
  const names = [...new Set(rows.filter(r => r[0] === 'WORK').map(r => r[1]))];
  const station = name => { const at = (EXERCISE_STATIONS[name] || []).filter(id => id !== 'adjustable_bench' && id !== 'floor_mats'); return at.length === 1 && (at[0] === 'cables' || at[0] === 'dumbbells') ? at[0] : ''; };
  const accessories = names.filter(name => !catalog[name]?.warmup && catalog[name]?.fatigue <= .6 && station(name));
  const overlap = [['chest','triceps'],['chest','shoulders'],['chest','side_delts'],['back','biceps'],['back','rear_delts'],['shoulders','triceps']];
  const compatible = (a,b) => a !== b && !overlap.some(pair => pair.includes(a) && pair.includes(b));
  const used = new Set(); let group = 0;
  for (const name of accessories) {
    if (used.has(name)) continue;
    const other = accessories.find(n => n !== name && !used.has(n) && station(n) === station(name) && compatible(catalog[n].muscle,catalog[name].muscle));
    if (!other || group >= 6) continue;
    const id = 'ABCDEF'[group++]; used.add(name); used.add(other);
    for (const r of rows) if (r[0] === 'WORK' && [name, other].includes(r[1])) r[12] = id;
  }
  // Only one last isolation set reaches technical failure on well-recovered
  // days, and never in a first session, whose loads are still a guess, nor on
  // an exercise whose note already asks for reps in reserve or calls the load
  // an estimate (one set never carries two opposite instructions). Jumps never
  // go to failure: tired landings load the Achilles tendon (audit 2026-11-06, 6.5).
  if (!firstSession && factor >= .97 && (recoveryScore == null || recoveryScore >= 70)) {
    const name = names.find(n => catalog[n]?.fatigue <= .5 && !catalog[n]?.warmup && catalog[n]?.pattern !== 'jump' && (muscleLoad.get(catalog[n]?.muscle) || 0) < 2.5 && !/sportovní zátěž|load from other sports|rezerv|reserve|odhad|estimate/i.test(rows.find(r => r[1] === n)?.[9] || '') && !(protectedLegs && ['quads','hamstrings','glutes','calves'].includes(catalog[n]?.muscle)));
    const last = name && rows.filter(r => r[0] === 'WORK' && r[1] === name).at(-1);
    if (last) { last[11] = 'TRUE'; last[9] += L('; poslední série do technického selhání, jen při čistém provedení', '; last set to technical failure, only with clean technique'); }
    // For muscle, the set to failure goes on as a drop set: two lighter rows
    // (about 80 and 60 %), as many reps as clean, no rest between. Never under
    // the machine's lightest weight (floors: a cable stack's start, by exercise).
    const kg = Number(String(last?.[3] || '').replace(',', '.'));
    if (last && DROP_GOALS.has(goal) && !last[12] && kg > 0) {
      const at = rows.indexOf(last), load = f => { const x = kg * f; return String(EXERCISE_INTELLIGENCE[last[1]] ? resolveLoad(last[1], x) : Math.round(x * 2) / 2).replace('.', ','); };
      const drops = [.8, .6].map(f => load(f)).filter((v, j, all) => Number(v.replace(',', '.')) > 0 && Number(v.replace(',', '.')) >= (floors.get(last[1]) || 0) && v !== last[3] && all.indexOf(v) === j);
      rows.splice(at + 1, 0, ...drops.map(v => ['DROP', last[1], last[2], v, 'max', '', '', '', 'FALSE', L('dropset: hned bez pauzy, co nejvíc čistých opakování', 'drop set: straight away, no rest, as many clean reps as you can'), '', 'FALSE', '', last[13] || '', 'D']));
    }
  }
  return rows;
}
