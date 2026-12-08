import { L } from './lang.js';
import { POOL_LENGTHS } from './training-zones.js';

// Sport-neutral structured workout model. Prescribed intensity is a percentage
// of threshold; power on free efforts is only an estimate for load and charts.
// Steps: {durationMinutes, power, [powerStart, powerEnd, ramp], cadence, note, free}
// Swim steps also carry `meters` (the pool length the step is swum over) and
// rests `rest: true`; their minutes are at the athlete's pace per 100 m.
// Blocks: a step, or {repeats, steps:[...]}.

// The longest ride and run the generator, the coach, the chat cards, the week
// plan and the training plans build (Petr 2026-11-02: an 8 h ride, a 6 h ultra
// run). A 24 h challenge is an event in the calendar, not one structured workout.
export const MAX_MINUTES = { ride: 480, run: 360 };

export const n = (v, d = null) => v === null || v === undefined || v === "" ? d : Number.isFinite(Number(v)) ? Number(v) : d;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const round = (x, digits = 1) => Math.round(x * 10 ** digits) / 10 ** digits;

export function step(durationMinutes, power, cadence = null, note = null) { return { durationMinutes, power, cadence, note }; }
export function ramp(durationMinutes, powerStart, powerEnd, cadence = null, note = null) { return { durationMinutes, power: (powerStart + powerEnd) / 2, powerStart, powerEnd, ramp: true, cadence, note }; }
export function rep(repeats, steps) { return { repeats, steps }; }
export const sec = s => s / 60;

// Every executed step in order (repeats expanded).
export function flattenSteps(structure = []) {
  const out = [];
  for (const block of structure) {
    if (Array.isArray(block.steps)) for (let i = 0; i < (n(block.repeats, 1) || 1); i++) out.push(...block.steps);
    else out.push(block);
  }
  return out;
}
export function totalMinutes(structure = []) { return flattenSteps(structure).reduce((sum, s) => sum + n(s.durationMinutes, 0), 0); }

// Intensity bands, as % of threshold.
export const CYCLING_ZONES = [
  ["recovery", 0, 55], ["endurance", 56, 75], ["tempo", 76, 87], ["sweet_spot", 88, 94],
  ["threshold", 95, 105], ["vo2max", 106, 120], ["anaerobic", 121, 150], ["sprint", 151, 400]
];
// Running bands, as % of threshold speed (100 % = threshold pace).
export const RUNNING_ZONES = [
  ["recovery", 0, 77], ["endurance", 78, 88], ["tempo", 89, 95], ["threshold", 96, 101],
  ["vo2max", 102, 110], ["anaerobic", 111, 125], ["sprint", 126, 400]
];
// Swimming bands, as % of CSS speed (100 % = critical swim speed, the
// threshold pace per 100 m; 95 % ≈ CSS + 6 s at 2:00/100 m).
export const SWIM_ZONES = [
  ["recovery", 0, 89], ["endurance", 90, 95], ["tempo", 96, 98], ["threshold", 99, 102],
  ["vo2max", 103, 108], ["sprint", 109, 400]
];
export const zonesFor = sport => sport === "run" ? RUNNING_ZONES : sport === "swim" ? SWIM_ZONES : CYCLING_ZONES;
// The pace a step is swum at without the athlete's CSS: 2:00 per 100 m.
export const DEFAULT_SWIM_PACE = 120;
// Minutes of a swim step of `meters` at `percent` of CSS speed.
export const swimMinutes = (meters, percent, pace = DEFAULT_SWIM_PACE) => meters / 100 * pace / Math.max(n(percent, 90), 30) * 100 / 60;
// A swim's minutes at the athlete's CSS (seconds per 100 m): the lengths at
// that pace, the rests at the wall as they are; without a CSS at 2:00/100 m.
export function swimMinutesAt(structure = [], css = null) {
  const pace = Number(css) >= 60 && Number(css) <= 240 ? Number(css) : DEFAULT_SWIM_PACE;
  return flattenSteps(structure).reduce((sum, s) => sum + n(s.durationMinutes, 0) * (s.meters && !s.rest ? pace / DEFAULT_SWIM_PACE : 1), 0);
}
export function totalMeters(structure = []) { return flattenSteps(structure).reduce((sum, s) => sum + n(s.meters, 0), 0); }
// The bands are continuous: each reaches up to where the next starts, so 75.5 % is still endurance.
export function zoneOf(power, zones = CYCLING_ZONES) { return (zones.findLast(([, lo]) => power >= lo) || zones.at(-1))[0]; }

export function zoneMinutes(structure = [], zones = CYCLING_ZONES) {
  const out = Object.fromEntries(zones.map(([z]) => [z, 0]));
  for (const s of flattenSteps(structure)) { if (s.rest) continue; const z = zoneOf(n(s.power, 50), zones); out[z] = (out[z] || 0) + n(s.durationMinutes, 0); }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, round(v, 2)]));
}

// Normalised intensity (fourth-power mean, like NP) and training load. For
// running it is the average speed relative to threshold, as in rTSS; for
// swimming the cube, as in sTSS (water resistance grows with speed cubed).
// Rests at the wall count as time at nothing.
export function intensityFactor(structure = [], sport = "ride") {
  let minutes = 0, sum = 0;
  const exponent = sport === "run" ? 1 : sport === "swim" ? 3 : 4;
  for (const s of flattenSteps(structure)) { const d = n(s.durationMinutes, 0), p = s.rest ? 0 : n(s.power, 50) / 100; minutes += d; sum += d * p ** exponent; }
  return round(clamp((sum / Math.max(minutes, 1e-9)) ** (1 / exponent), 0.3, 1.6), 2);
}
export function trainingLoad(structure = [], sport = "ride") { const minutes = totalMinutes(structure), f = intensityFactor(structure, sport); return Math.round((minutes / 60) * f * f * 100); }

// Difficulty 1–10 from the structure: time spent at or above the system's
// intensity, how dense the work is, how hard it is relative to the band and
// whether it comes late in a long session. Anchors give each system its scale.
const ANCHORS = {
  recovery: { lo: 0, ref: 50, w0: 20, d0: 1, w1: 60, d1: 2 },
  endurance: { lo: 56, ref: 68, w0: 45, d0: 1.8, w1: 300, d1: 7.5 },
  tempo: { lo: 76, ref: 83, w0: 30, d0: 3.4, w1: 120, d1: 8 },
  sweet_spot: { lo: 88, ref: 91, w0: 24, d0: 3.6, w1: 90, d1: 8.6 },
  threshold: { lo: 95, ref: 99, w0: 20, d0: 4, w1: 60, d1: 8.8 },
  vo2max: { lo: 106, ref: 112, w0: 10, d0: 4, w1: 32, d1: 9 },
  anaerobic: { lo: 121, ref: 135, w0: 4, d0: 4, w1: 16, d1: 9 },
  sprint: { lo: 151, ref: 180, w0: .5, d0: 3, w1: 3, d1: 7.5 }
};
// Running: work minutes at each intensity are shorter and impact adds up.
const RUN_ANCHORS = {
  recovery: { lo: 0, ref: 72, w0: 20, d0: 1, w1: 50, d1: 2 },
  endurance: { lo: 78, ref: 83, w0: 30, d0: 1.8, w1: 180, d1: 8 },
  tempo: { lo: 89, ref: 92, w0: 15, d0: 3.4, w1: 60, d1: 8.4 },
  threshold: { lo: 96, ref: 99, w0: 15, d0: 4, w1: 45, d1: 8.8 },
  vo2max: { lo: 102, ref: 106, w0: 8, d0: 4, w1: 28, d1: 9 },
  anaerobic: { lo: 111, ref: 115, w0: 3, d0: 4, w1: 16, d1: 9 },
  sprint: { lo: 126, ref: 135, w0: .5, d0: 3, w1: 3, d1: 7.5 }
};
// Swimming: shorter sessions, work counted in minutes at CSS-relative pace.
const SWIM_ANCHORS = {
  recovery: { lo: 0, ref: 85, w0: 15, d0: 1, w1: 40, d1: 2 },
  endurance: { lo: 90, ref: 93, w0: 15, d0: 1.8, w1: 90, d1: 7.5 },
  tempo: { lo: 96, ref: 97, w0: 10, d0: 3.4, w1: 45, d1: 8 },
  threshold: { lo: 99, ref: 100, w0: 8, d0: 4, w1: 35, d1: 8.8 },
  vo2max: { lo: 103, ref: 105, w0: 4, d0: 4, w1: 18, d1: 9 },
  sprint: { lo: 109, ref: 112, w0: .5, d0: 3, w1: 4, d1: 7.5 }
};
export function difficultyFromStructure(system, structure = [], sport = "ride") {
  const anchors = sport === "run" ? RUN_ANCHORS : sport === "swim" ? SWIM_ANCHORS : ANCHORS;
  const a = anchors[system] || anchors.endurance;
  const steps = flattenSteps(structure);
  const lateStart = Math.min(sport === "run" ? 60 : sport === "swim" ? 40 : 90, Math.max(30, totalMinutes(structure) * .6));
  let work = 0, weighted = 0, rest = 0, elapsed = 0, lateWork = 0;
  const inWork = s => !s.rest && n(s.power, 0) >= a.lo;
  for (const s of steps) {
    const d = n(s.durationMinutes, 0), p = n(s.power, 0);
    if (inWork(s)) { work += d; weighted += d * p; lateWork += Math.max(0, elapsed + d - Math.max(elapsed, lateStart)); }
    elapsed += d;
  }
  // Recovery between work steps inside interval blocks gives the density.
  for (const block of structure) if (Array.isArray(block.steps)) for (const s of block.steps) if (!inWork(s)) rest += n(s.durationMinutes, 0) * (n(block.repeats, 1) || 1);
  if (system === "recovery" || system === "endurance") work = steps.filter(s => n(s.power, 0) >= a.lo || system === "recovery").reduce((x, s) => x + n(s.durationMinutes, 0), 0);
  const slope = (a.d1 - a.d0) / (a.w1 - a.w0);
  let d = a.d0 + (work - a.w0) * slope;
  if (work > 0 && !["recovery", "endurance"].includes(system)) {
    const avg = weighted / work;
    d += clamp((avg - a.ref) / a.ref * 8, -1, 1.2);
    if (rest > 0) d += clamp((work / (work + rest) - 0.5) * 2.2, -0.9, 0.9);
    if (lateWork > 0) d += clamp(0.3 + lateWork / Math.max(work, 1) * 0.6, 0, 0.9);
  }
  return round(clamp(d, 1, 10), 1);
}

// Intervals.icu workout text. Outdoor workouts get ranges instead of exact
// targets; free efforts ("all out") have no target the head unit can hold.
function stepDuration(minutes) {
  const s = Math.round(minutes * 60);
  if (s % 60 === 0) return s / 60 + "m";
  if (s > 60) return Math.floor(s / 60) + "m" + (s % 60) + "s";
  return s + "s";
}
export function outdoorWidth(power, sport = "ride") {
  const p = n(power, 0);
  return sport === "swim" ? (p >= 99 ? 2 : 3) : sport === "run" ? (p >= 96 ? 2 : p >= 89 ? 3 : 4) : (p >= 106 ? 4 : p >= 76 ? 3 : 5);
}
function stepTarget(s, { sport, environment }) {
  if (s.free) return "freeride";
  const unit = sport === "run" || sport === "swim" ? "% Pace" : "%";
  const width = environment === "outdoor" ? outdoorWidth(s.power, sport) : 0;
  if (s.ramp && n(s.powerStart) != null && n(s.powerEnd) != null) return "ramp " + Math.round(s.powerStart) + "-" + Math.round(s.powerEnd) + unit;
  // A range of the athlete's own workout (Moje tréninky) stays a range.
  if (n(s.powerLow) != null && n(s.powerHigh) != null && s.powerHigh > s.powerLow) return Math.round(s.powerLow) + "-" + Math.round(s.powerHigh) + unit;
  const p = Math.round(n(s.power, 55));
  return width ? (p - width) + "-" + (p + width) + unit : p + unit;
}
// What each step is for (Intervals.icu "intensity=", Wahoo's intensity type,
// the Apple Watch step purpose): the easy first step warms up, the easy last
// one cools down, efforts from tempo up are intervals, easy steps inside an
// interval block are its recoveries, and the rest is steady riding/running.
// A step read from a plan keeps the kind the plan gave it.
const KIND_LIMITS = { ride: { work: 76, easy: 56, warmup: 75, cooldown: 60 }, run: { work: 89, easy: 78, warmup: 88, cooldown: 80 }, swim: { work: 96, easy: 90, warmup: 95, cooldown: 92 } };
export function stepIntensities(structure = [], sport = "ride") {
  const lim = KIND_LIMITS[sport] || KIND_LIMITS.ride, last = structure.length - 1;
  const kind = (s, inBlock) => s.rest ? "rest" : s.free || n(s.power, 0) >= lim.work ? "interval" : inBlock || n(s.power, 0) < lim.easy ? "recovery" : "active";
  return structure.map((block, i) => {
    if (Array.isArray(block.steps)) return block.steps.map(s => s.intensity || kind(s, block.steps.some(o => o !== s && (o.free || n(o.power, 0) >= lim.work))));
    if (block.intensity) return block.intensity;
    if (i === 0 && last > 0 && !block.free && n(block.power, 100) <= lim.warmup) return "warmup";
    if (i === last && i > 1 && !block.free && n(block.power, 100) <= lim.cooldown) return "cooldown";
    return kind(block, false);
  });
}
// A pool swim step goes by its metres ("100mtr"), a rest by its seconds
// without a target; in open water every step goes by time.
function stepLine(s, opts, intensity = null) {
  if (opts.sport === "swim") {
    const length = s.meters && opts.environment !== "outdoor" ? Math.round(s.meters) + "mtr" : stepDuration(n(s.durationMinutes, 0));
    return "- " + length + (s.rest || s.drill ? "" : " " + stepTarget(s, opts)) + (s.note ? " " + s.note : "") + (intensity ? " intensity=" + intensity : "");
  }
  const cadence = opts.sport === "ride" && s.cadence ? " " + String(s.cadence).replace(/[–—]/g, "-").replace(/[^0-9-]/g, "") + "rpm" : "";
  const note = s.note ? " " + s.note : "";
  return "- " + stepDuration(n(s.durationMinutes, 0)) + " " + stepTarget(s, opts) + cadence + note + (intensity ? " intensity=" + intensity : "");
}
export function intervalsText(structure = [], { sport = "ride", environment = "indoor" } = {}) {
  const opts = { sport, environment }, kinds = stepIntensities(structure, sport);
  return structure.map((block, i) => {
    if (Array.isArray(block.steps)) return "Main Set " + Math.max(1, n(block.repeats, 1)) + "x\n" + block.steps.map((s, j) => stepLine(s, opts, kinds[i][j])).join("\n");
    const label = kinds[i] === "warmup" ? "Warmup\n" : kinds[i] === "cooldown" ? "Cooldown\n" : "";
    return label + stepLine(block, opts, kinds[i]);
  }).join("\n\n");
}

// Converts a (trainer-style) workout for riding or running outside: longer
// warm-up, rounded step lengths and terrain hints for micro-intervals.
// Only explicitly free efforts are all-out; % FTP does not determine intent.
// Swimming: "indoor" is the pool, "outdoor" open water, where a watch
// measures distance only roughly: steps go by time, rests at a wall drop out.
export function adaptStructure(structure = [], environment = "indoor", sport = "ride", system = null) {
  if (environment !== "outdoor") return structure;
  if (sport === "swim") {
    const cleanNote = note => note ? String(note).replace(/,?\s*(?:s\s+)?piškot(?:em)?(?:\s*\([^)]*\))?/gi, '').replace(/,?\s*pull\s*buoy(?:\s*\([^)]*\))?/gi, '').trim() || null : note;
    const timed = s => {
      const { meters, ...rest } = s; void meters;
      const durationMinutes = Math.max(.5, Math.round(n(s.durationMinutes, 0) * 2) / 2);
      if (s.rest) return { ...rest, rest: false, power: 80, durationMinutes, note: L("volně / šlapání vody", "easy float / treading water") };
      return { ...rest, durationMinutes, ...(rest.note ? { note: cleanNote(rest.note) } : {}) };
    };
    return structure.map(block => Array.isArray(block.steps) ? { ...block, steps: block.steps.map(timed) } : timed(block)).filter(b => !Array.isArray(b.steps) || b.steps.length);
  }
  const roundStep = s => {
    const d = n(s.durationMinutes, 0);
    const rounded = d >= 3 ? Math.round(d * 2) / 2 : d >= 1 ? Math.round(d * 4) / 4 : Math.max(sec(10), Math.round(d * 12) / 12);
    const out = { ...s, durationMinutes: rounded };
    return out;
  };
  const out = structure.map(block => Array.isArray(block.steps)
    ? { ...block, steps: block.steps.map(roundStep), note: block.note || (block.steps.some(s => n(s.durationMinutes, 0) < 1 && n(s.power, 0) >= 106) ? (sport === "run" ? L("rovný úsek bez přechodů, ideálně ovál nebo cyklostezka", "a flat stretch without crossings, ideally a track or a bike path") : L("rovný úsek nebo mírné stoupání bez křižovatek", "a flat stretch or a gentle climb without junctions")) : null) }
    : roundStep(block));
  const first = out[0];
  // Only sessions with real intensity need the longer outdoor warm-up.
  const easy = system === "recovery" || system === "endurance";
  if (sport !== "run" && !easy && first && !first.steps && n(first.durationMinutes, 0) < 15 && n(first.power, 100) <= 65) out[0] = { ...first, durationMinutes: 15 };
  return out;
}

export function environmentNotes(environment, sport = "ride", system = null, tags = []) {
  const easy = system === "recovery" || system === "endurance";
  if (sport === "swim") return environment === "outdoor"
    ? [L("Nikdy neplav sám: parťák ve vodě nebo někdo na břehu.", "Never swim alone: a buddy in the water or someone on the shore."), L("Výrazná čepice a plovák za sebou.", "A bright cap and a tow float."), L("Pod 15 °C neopren, do vody pomalu a drž se u břehu.", "Below 15 °C wear a wetsuit, go in slowly and stay near the shore."), L("Každých 6 až 10 záběrů se podívej dopředu.", "Look ahead every 6 to 10 strokes.")]
    : [L("Tempo je na 100 m; pauzy jsou u stěny.", "Pace is per 100 m; rests are at the wall."), L("Hodinky si délku bazénu potvrdí při startu.", "The watch confirms the pool length at the start."), L("Láhev s pitím nech na kraji bazénu.", "Leave a bottle at the side of the pool.")];
  const hills = tags.includes("hills");
  if (sport === "run") {
    if (hills) return environment === "outdoor"
      ? [L("Najdi kopec se sklonem 5–8 %, na který vyběhneš za daný čas; úseky jeď podle úsilí, ne tempa.", "Find a 5–8 % hill you can run up in the given time; run the efforts by effort, not pace."), L("Dolů se vrať volně klusem nebo chůzí – to je pauza.", "Jog or walk back down easily – that's your recovery."), L("Tempo do kopce bude pomalejší než v tabulce, důležité je úsilí a tep.", "Uphill pace will be slower than in the table; effort and heart rate are what matter.")]
      : [L("Na páse nastav pro úseky sklon 6–8 % a rychlost, kterou udržíš s tvrdým, ale kontrolovaným úsilím.", "On the treadmill, set a 6–8 % incline for the efforts and a speed you can hold with hard but controlled effort."), L("V pauzách sklon vrať na 1 % a klusej nebo jdi.", "During recoveries, set the incline back to 1 % and jog or walk."), L("Sprinty do kopce na páse jeď opatrně – při náhlé změně rychlosti se drž madla při nástupu.", "Do treadmill hill sprints carefully – hold the handrail as the speed changes at the start.")];
    if (easy) return environment === "outdoor"
      ? [L("Běž podle tepu a dechu, ne podle tempa – tempo z tabulky je horní hranice.", "Run by heart rate and breathing, not pace – the pace in the table is the upper limit."), L("V kopcích zpomal nebo jdi, ať nevyskočíš ze zóny.", "Slow down or walk on hills so you stay in the zone."), L("Měkčí povrch (les, šotolina) šetří nohy.", "Softer surfaces (trails, gravel) are easier on your legs.")]
      : [L("Na páse nastav sklon 1 % – kompenzuje chybějící odpor vzduchu.", "Set the treadmill to a 1 % incline – it makes up for the missing air resistance."), L("Tempo na páse je přesné; když tep stoupá nad Z2, zpomal.", "Treadmill pace is exact; if your heart rate climbs above Z2, slow down.")];
    return environment === "outdoor"
      ? [L("Úseky běž na rovině – ovál, cyklostezka nebo úsek bez přechodů.", "Run the efforts on the flat – a track, a bike path or a stretch without crossings."), L("Drž rozsah tempa; v prvních sekundách úseku nezačínej moc rychle.", "Stay within the pace range; don't start too fast in the first seconds of an effort."), L("Rozklus a výklus volně, klidně po měkkém povrchu.", "Warm up and cool down easily, on a soft surface if you like.")]
      : [L("Na páse nastav sklon 1 %; rychlost měň na začátku každého úseku, zrychlení trvá pár sekund.", "Set the treadmill to a 1 % incline; change the speed at the start of each effort – it takes a few seconds to speed up."), L("Tempo na páse je přesné, tep bývá o pár úderů vyšší – zajisti větrák a pití.", "Treadmill pace is exact; heart rate tends to be a few beats higher – have a fan and drinks ready.")];
  }
  if (easy) return environment === "outdoor"
    ? [L("Zvol rovinatou trasu; do kopců lehký převod, ať výkon nepřeleze horní hranici pásma.", "Pick a flat route; use an easy gear on climbs so power stays below the top of the zone."), L("Rozsah výkonu je orientační – důležitější je nízké úsilí a klidný tep.", "The power range is a guide – low effort and a calm heart rate matter more."), L("Vyhni se skupinovým jízdám, kde se tempo snadno zvedne.", "Avoid group rides, where the pace easily creeps up.")]
    : [L("Na trenažéru stačí ERG nebo konstantní odpor; hlídej, aby výkon nepřesáhl pásmo.", "On the trainer, ERG or constant resistance is enough; make sure power stays within the zone."), L("Zajisti chlazení a pití – i lehká jízda indoor hodně potí.", "Have cooling and drinks ready – even an easy indoor ride makes you sweat a lot.")];
  return environment === "outdoor"
    ? [L("Venku drž rozsah výkonu místo přesné hodnoty; ERG není k dispozici.", "Outside, hold the power range rather than an exact value; there's no ERG."), L("Intervaly nad prahem jeď do kopce nebo proti větru, regenerace po rovině.", "Ride above-threshold intervals uphill or into the wind and recover on the flat."), system === "sprint" ? L("Maximální sprinty jeď naplno bez cílového výkonu.", "Ride the maximal sprints all-out without a power target.") : L("Předepsané intervaly jeď kontrolovaně v cílovém pásmu; naplno jen úseky výslovně označené jako maximální.", "Ride the prescribed intervals under control in the target zone; go all-out only on efforts explicitly marked as maximal.")]
    : [L("Na trenažéru použij ERG pro prahové a sweet-spot bloky; sprinty a 30/15 jeď v režimu odporu (level/slope).", "On the trainer, use ERG for threshold and sweet-spot blocks; ride sprints and 30/15s in resistance mode (level/slope)."), L("Kadence je součást předpisu; zajisti chlazení (ventilátor) a pití.", "Cadence is part of the prescription; have cooling (a fan) and drinks ready.")];
}

// A catalog record in the shape the dashboard, ranking and Intervals use.
export function buildWorkout({ id, sport = "ride", name, system, secondarySystem = null, structure, family = null, level = null, sourceName = "Aurin", sourceKind = "original", sourceUrl = null, licenseNote = "Original structured workout for Aurin.", attribution = null, citation = null, description = "", tags = [], cadence = null, indoorOnly = false, difficulty = null }) {
  const duration = Math.round(totalMinutes(structure)), meters = sport === "swim" ? Math.round(totalMeters(structure)) : 0;
  const zones = zoneMinutes(structure, zonesFor(sport));
  return {
    id, sport, name, family, level,
    source_name: sourceName, source_kind: sourceKind, source_url: sourceUrl, license_note: licenseNote, attribution, citation, external_id: null,
    primary_system: system, secondary_system: secondarySystem,
    duration_minutes: duration,
    ...(meters ? { distance_meters: meters } : {}),
    work_minutes: round(Object.entries(zones).filter(([z]) => !["recovery", "endurance"].includes(z)).reduce((s, [, v]) => s + v, 0), 1),
    difficulty: difficulty ?? difficultyFromStructure(system, structure, sport),
    intensity_factor: intensityFactor(structure, sport),
    target_load: trainingLoad(structure, sport),
    cadence, description, indoor_only: indoorOnly ? 1 : 0,
    intervals_description: intervalsText(structure, { sport }),
    tags_json: JSON.stringify([...new Set([system, ...tags])]),
    structure_json: JSON.stringify(structure),
    zone_minutes_json: JSON.stringify(zones),
    verified: sourceKind === "original" || sourceKind === "research" ? 1 : 0,
    popularity: 0
  };
}

// A pool swim in the athlete's pool: every length of the catalogue's 25/50 m
// sets becomes whole lengths of that pool (at least one), its minutes scaled
// with it, so a 25 m rep in a 50 m pool is 50 m and 100 m in a 33⅓ m pool is
// 3 lengths. `renamed` maps the old metres to the new ones for the name.
export function fitToPool(structure = [], poolLength = null) {
  const listed = POOL_LENGTHS.find(m => Math.abs(m - n(poolLength, 0)) < .1), pool = listed === 33.33 ? 100 / 3 : listed;
  const renamed = new Map();
  if (!pool) return { structure, renamed };
  const fit = s => {
    if (s.rest || !(n(s.meters, 0) > 0)) return s;
    const meters = Math.round(Math.max(1, Math.round(s.meters / pool)) * pool * 10) / 10;
    if (Math.abs(meters - s.meters) < .05) return s;
    renamed.set(s.meters, Math.round(meters));
    return { ...s, meters, durationMinutes: n(s.durationMinutes, 0) * meters / s.meters };
  };
  return { structure: structure.map(b => Array.isArray(b.steps) ? { ...b, steps: b.steps.map(fit) } : fit(b)), renamed };
}

// The workout as it should be ridden/run in the given environment; a pool
// swim with the athlete's pool length (thresholds.poolLength) fits that pool.
export function renderForEnvironment(workout, environment = "indoor", { poolLength = null } = {}) {
  const sport = workout.sport || "ride";
  let structure = [];
  try { structure = JSON.parse(workout.structure_json || "[]"); } catch {}
  const env = environment === "outdoor" && !workout.indoor_only ? "outdoor" : "indoor";
  let adapted = adaptStructure(structure, env, sport, workout.primary_system), name = workout.name;
  if (sport === "swim" && env === "indoor" && poolLength) {
    const fitted = fitToPool(adapted, poolLength);
    adapted = fitted.structure;
    for (const [from, to] of fitted.renamed) name = typeof name === "string" ? name.replace(new RegExp(`(^|[^\\d.,])${from} m\\b`), `$1${to} m`) : name;
  }
  return {
    ...workout,
    name,
    environment: env,
    structure_json: JSON.stringify(adapted),
    duration_minutes: Math.round(totalMinutes(adapted)),
    intervals_description: intervalsText(adapted, { sport, environment: env }),
    intervals_type: sport === "swim" ? (env === "indoor" ? "Swim" : "OpenWaterSwim") : sport === "run" ? (env === "indoor" ? "VirtualRun" : "Run") : (env === "indoor" ? "VirtualRide" : "Ride"),
    ...(sport === "swim" ? { distance_meters: Math.round(totalMeters(adapted)) || null } : {}),
    environment_notes: environmentNotes(env, sport, workout.primary_system, (() => { try { return JSON.parse(workout.tags_json || "[]"); } catch { return []; } })())
  };
}
