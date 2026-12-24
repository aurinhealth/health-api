// What a planned workout burns in an hour (gross, as watches and bike
// computers count it). With enough of the athlete's own sessions of the same
// kind and effort, their median; otherwise a body-weight estimate at the low
// end of the Compendium of Physical Activities 2024 (Herrmann et al., MET =
// kcal per kg per hour). A ride's kcal from a power meter is its work in kJ.
import { watchType } from "./activity-type.js";

// kcal per kg per hour by kind and effort (Compendium 2024: stationary bike
// light/moderate/vigorous 5.5/6.8/8.8, road 12-14 mph 8; running 4-6 mph
// 6-9.8; resistance training 3.5; swimming moderate 6; walking 3.5; hiking 5.3).
export const BASELINE = {
  ride: { easy: 5.5, moderate: 6.8, hard: 8.8 },
  run: { easy: 7, moderate: 8.3, hard: 9.8 },
  swim: { easy: 5, moderate: 6, hard: 8 },
  gym: { easy: 3.5, moderate: 3.5, hard: 5 },
  walk: { easy: 3.5, moderate: 3.5, hard: 3.5 },
  hike: { easy: 5.3, moderate: 5.3, hard: 6.5 },
  other: { easy: 4, moderate: 5, hard: 6.5 }
};
// Own sessions of the last two years count, the newest RECENT of each kind
// and effort, so the rate follows the athlete's form; three make a median.
// The rates are worked out again once a month (profile-suggestions.js).
export const HISTORY_DAYS = 730, RECENT = 20, MIN_SESSIONS = 3, RATES_EVERY_DAYS = 30;

// A type that names a sport other than riding decides by itself: "Easy run with strides" or "Strength for
// cycling" is no ride. The name speaks only where the type is missing or says nothing.
export const otherSport = type => /run|swim|weight|crossfit|strength|walk|hike|yoga|pilates|row|ski|skate|elliptical|stair/i.test(String(type || "")) && !/ride|bike|cycl/i.test(String(type || ""));

export function kindOf({ type = "", name = "", trainer = false, tags = [] } = {}) {
  const t = String(type), text = `${t} ${name}`.toLowerCase();
  if (/ride|bike|cycl/i.test(t) || !otherSport(t) && /\b(ride|cycling|kolo|gravel|mtb)\b/.test(text)) {
    return /^Virtual/.test(t) || trainer === true || trainer === 1 || (Array.isArray(tags) && tags.includes("indoor")) || /trenaž|trainer|zwift|indoor/.test(text) ? "ride_indoor" : "ride";
  }
  if (/run/i.test(t)) return "run";
  if (/swim/i.test(t)) return "swim";
  if (/^(WeightTraining|Crossfit)$/.test(t)) return "gym";
  if (/^Walk$/.test(t)) return "walk";
  if (/^Hike$/.test(t)) return "hike";
  return "other";
}
const baseKind = kind => (kind === "ride_indoor" ? "ride" : kind);

// Effort from the intensity factor (Intervals.icu icu_intensity in %), else
// from the load and length (TSS = hours x IF^2 x 100), else from the name.
export function effortOf({ intensity = null, tss = null, hours = null, name = "" } = {}) {
  let f = Number(intensity);
  if (f > 3) f /= 100;
  if (!(f > 0.2 && f < 2) && Number(tss) > 0 && Number(hours) > 0) f = Math.sqrt(Number(tss) / (100 * Number(hours)));
  if (f > 0.2 && f < 2) return f < 0.7 ? "easy" : f < 0.85 ? "moderate" : "hard";
  const n = String(name).toLowerCase();
  if (/recovery|regenera|easy|lehk|z2|zóna 2|zona 2|endurance|vytrval|aktivace|openers?/.test(n)) return "easy";
  if (/threshold|vo2|sweet ?spot|interval|tempo|race|závod|zavod|sprint|anaerob|hiit/.test(n)) return "hard";
  return "moderate";
}

const median = xs => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// The athlete's kcal per hour by kind and effort from past sessions:
// [{ at, type, name, trainer, tags, kcal, hours, intensity, tss, ftp }].
// A ride's power and so its kcal follow the FTP: an older ride counts as if
// ridden at the latest FTP (kcal/h x latest FTP / its FTP).
export function personalRates(sessions = []) {
  const sorted = [...sessions].sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  const latestFtp = Number(sorted.find(s => Number(s.ftp) > 0)?.ftp) || null;
  const groups = {};
  for (const s of sorted) {
    const kcal = Number(s.kcal), hours = Number(s.hours);
    if (!(kcal > 0) || !(hours >= 0.25 && hours <= 8)) continue;
    const kind = kindOf(s), ftp = Number(s.ftp);
    const rate = kcal / hours * (latestFtp && ftp > 0 && kind.startsWith("ride") ? latestFtp / ftp : 1);
    if (rate < 100 || rate > 1500) continue;
    const effort = effortOf({ intensity: s.intensity, tss: s.tss, hours, name: s.name });
    const g = groups[kind] ||= { all: [] };
    for (const key of [effort, "all"]) if ((g[key] ||= []).length < RECENT) g[key].push(rate);
  }
  const out = {};
  for (const [kind, g] of Object.entries(groups)) {
    out[kind] = {};
    for (const [key, rates] of Object.entries(g)) if (rates.length >= MIN_SESSIONS) out[kind][key] = { kcalPerHour: Math.round(median(rates)), n: rates.length };
    if (!Object.keys(out[kind]).length) delete out[kind];
  }
  return out;
}

// kcal per hour for a planned workout: { type, name, cycling, tags, trainer,
// durationHours, tss, intensityFactor }. Own effort median, else the own median of
// the kind shifted by the effort's share, else the body-weight estimate.
//
// Before all that, for a workout still ahead (`thresholds`: { ftp, indoorFtp, runPace } the athlete set, never an
// estimate): a ride by its planned power, IF x FTP x 3.6 (1 kJ of work costs about 1 kcal), a run by its
// weight and pace, 1 kcal per kg per km (Margaria 1963). Petr 2026-12-23.
const RIDE_IF = { easy: .65, moderate: .75, hard: .8 }, RUN_IF = { easy: .78, moderate: .85, hard: .9 };
function plannedIntensity({ intensityFactor, tss, durationHours } = {}) {
  let f = Number(intensityFactor);
  if (f > 3) f /= 100;
  if (!(f > .3 && f < 1.3) && Number(tss) > 0 && Number(durationHours) > 0) f = Math.sqrt(Number(tss) / (100 * Number(durationHours)));
  return f > .3 && f < 1.3 ? f : null;
}
function byThresholds(workout, kind, effort, own, kg, { ftp: outdoorFtp = null, indoorFtp = null, runPace = null } = {}) {
  const f = plannedIntensity(workout), ftp = kind === "ride_indoor" ? indoorFtp || outdoorFtp : outdoorFtp;
  // An e-bike's motor does a part nobody planned: without a planned intensity it stays an estimate.
  if (!f && /^E(Bike|Mountain)/i.test(String(workout.type || ""))) return null;
  if (baseKind(kind) === "ride" && Number(ftp) >= 50 && Number(ftp) <= 600 && (f || !own)) return (f || RIDE_IF[effort]) * Number(ftp) * 3.6;
  if (kind === "run" && kg > 0) {
    const planned = Number(workout.distanceKm) / Number(workout.durationHours), pace = Number(runPace) >= 150 && Number(runPace) <= 600 ? 3600 / Number(runPace) * (f || RUN_IF[effort]) : null;
    const kmh = planned >= 4 && planned <= 22 ? planned : pace;
    if (kmh) return kg * kmh;
  }
  return null;
}
export function plannedKcalPerHour(workout = {}, rates = null, weightKg = null, thresholds = null) {
  const kind = kindOf({ ...workout, type: workout.cycling && !/ride/i.test(workout.type || "") ? "Ride" : workout.type });
  const effort = effortOf({ intensity: workout.intensityFactor, tss: workout.tss, hours: workout.durationHours, name: workout.name });
  const base = BASELINE[baseKind(kind)] || BASELINE.other;
  const own = rates?.[kind] || (kind === "ride_indoor" ? rates?.ride : kind === "ride" ? rates?.ride_indoor : null);
  const set = thresholds ? byThresholds(workout, kind, effort, own?.[effort] || own?.all, Number(weightKg), thresholds) : null;
  if (set) return Math.round(set);
  if (own?.[effort]?.kcalPerHour > 0) return own[effort].kcalPerHour;
  if (own?.all?.kcalPerHour > 0) return Math.round(own.all.kcalPerHour * base[effort] / base.moderate);
  const kg = Number(weightKg) > 0 ? Number(weightKg) : 75;
  return Math.round(base[effort] * kg);
}

// A stored session row (health_datapoints, data_type activity or exercise) as
// personalRates takes it, or null.
export function sessionOfRow(row) {
  let p; try { p = JSON.parse(row.payload_json || "{}"); } catch { return null; }
  if (row.data_type === "exercise") {
    const e = p.exercise || {}, active = String(e.activeDuration || "").match(/^([0-9.]+)s$/i);
    const hours = active ? Number(active[1]) / 3600 : (Date.parse(row.end_time) - Date.parse(row.start_time)) / 3600000;
    return { at: row.start_time, type: watchType(String(e.exerciseType || "")) || "Workout", name: e.displayName || "", kcal: Number(e.metricsSummary?.caloriesKcal || 0), hours };
  }
  const seconds = Number(p.moving_time ?? p.elapsed_time ?? p.duration ?? 0);
  return { at: row.start_time, type: p.type || p.category || "", name: p.name || "", trainer: p.trainer, tags: p.tags,
    kcal: Number(p.calories ?? p.calories_kcal ?? p.icu_calories ?? 0), hours: seconds / 3600,
    intensity: p.icu_intensity ?? null, tss: p.icu_training_load ?? p.training_load ?? null, ftp: p.icu_ftp ?? null };
}
