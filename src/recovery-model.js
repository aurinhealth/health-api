// One recovery, sleep and strain model for the dashboard and the coaches.
// Every rule here is tied to a published method; docs/methodology.md lists the
// sources. The functions are self-contained (no module constants), so tests
// can run them on their own (RECOVERY_MODEL_FUNCTIONS); only sleepNeedFor
// asks sleep-sessions.js which sleeps are naps (isNap, in the user's zone).
import { isNap } from "./sleep-sessions.js";

// Mean and standard deviation of a wellness field over the `days` before
// `date` (not the day itself). `log` uses ln values, as for HRV (lnRMSSD).
export function personalBaseline(rows, date, key, options) {
  const days = (options && options.days) || 60, min = (options && options.min) || 14, log = !!(options && options.log);
  const end = Date.parse(date + "T12:00:00Z"), values = [];
  for (const r of rows || []) {
    if (!r || !(r.id < date)) continue;
    const age = (end - Date.parse(r.id + "T12:00:00Z")) / 86400000, v = Number(r[key]);
    if (age > days || !Number.isFinite(v) || v <= 0) continue;
    values.push(log ? Math.log(v) : v);
  }
  if (values.length < min) return { count: values.length, mean: null, sd: null };
  const stats = xs => { const m = xs.reduce((s, v) => s + v, 0) / xs.length; return { mean: m, sd: Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / (xs.length - 1)) }; };
  let { mean, sd } = stats(values), used = values;
  // One wild value (a 200 ms night among 50 ms ones, a misread strap) would
  // widen the normal range for two months: values more than 3 SD out are
  // dropped once and the rest averaged again. Without one, nothing changes.
  if (sd > 0) { const kept = values.filter(v => Math.abs(v - mean) <= 3 * sd); if (kept.length < values.length && kept.length > 1) { used = kept; ({ mean, sd } = stats(kept)); } }
  return { count: used.length, mean, sd };
}

// The baseline of one source (Z6). A day is compared only with days of the
// same source and measure (recoveryReadiness), so a new watch would leave the
// score empty for the 14 days its own baseline needs. When another source
// measured on at least 5 of the same days, the mean difference on those days
// (ln values for HRV, bpm for resting HR) is the offset between the two, and
// the other source's days shifted by it fill the new source's baseline until
// it has 14 days of its own; the result says so in `carried`. Rows carry every
// source's value of a day in "<key>BySource" (google-dashboard.js,
// mergeWellnessRows); a value without a source tag is "". Without such an
// overlap the source's own baseline is returned unchanged.
export function sourceBaseline(rows, date, key, source, options) {
  const log = !!(options && options.log), days = (options && options.days) || 60, tagKey = key + "Source", mapKey = key + "BySource", own = source || "";
  const list = (rows || []).filter(r => r && r.id);
  const mine = personalBaseline(list.filter(r => (r[tagKey] || "") === own), date, key, options);
  if (mine.mean != null) return mine;
  const end = Date.parse(date + "T12:00:00Z");
  const valueOf = (r, s) => {
    const m = r[mapKey], v = Number(m && m[s] != null ? m[s] : (r[tagKey] || "") === s ? r[key] : NaN);
    return Number.isFinite(v) && v > 0 ? (log ? Math.log(v) : v) : null;
  };
  const recent = list.filter(r => r.id < date && (end - Date.parse(r.id + "T12:00:00Z")) / 86400000 <= days);
  const others = new Set();
  for (const r of recent) {
    if ((r[tagKey] || "") !== own && Number(r[key]) > 0) others.add(r[tagKey] || "");
    for (const s of Object.keys(r[mapKey] || {})) if (s !== own) others.add(s);
  }
  let best = null;
  for (const s of others) {
    const pairs = recent.map(r => [valueOf(r, own), valueOf(r, s)]).filter(p => p[0] != null && p[1] != null);
    if (pairs.length < 5 || (best && pairs.length <= best.overlap)) continue;
    best = { source: s, overlap: pairs.length, offset: pairs.reduce((t, p) => t + p[0] - p[1], 0) / pairs.length };
  }
  if (!best) return mine;
  const filled = [];
  for (const r of recent) {
    const a = valueOf(r, own), b = valueOf(r, best.source), v = a != null ? a : b != null ? b + best.offset : null;
    if (v != null) filled.push({ id: r.id, [key]: log ? Math.exp(v) : v });
  }
  const carried = personalBaseline(filled, date, key, options);
  if (carried.mean == null) return mine;
  return { count: carried.count, mean: carried.mean, sd: carried.sd, carried: { from: best.source || null, offset: best.offset, overlap: best.overlap, own: mine.count } };
}

// Sleep need in minutes. Adults 18–64 need 7–9 h, 65+ 7–8 h (National Sleep
// Foundation, Hirshkowitz 2015); the midpoint is the start, as in Garmin's
// Sleep Coach. A hard day adds up to 30 min: athletes are advised the upper
// end of the range after heavy training (Walsh 2021 consensus). It grows with
// the day's strain from 10 to 18, so tonight's need follows the day as it goes.
// A sleep goal of the athlete's own (6–10 h) replaces the age baseline and
// widens the range to 6–10 h.
export function sleepNeedMinutes(options) {
  const age = options && options.age != null ? Number(options.age) : null, strain = options && options.strain != null ? Number(options.strain) : null;
  const goal = options && Number(options.goal) >= 360 && Number(options.goal) <= 600 ? Math.round(Number(options.goal)) : null;
  // Under 18: 9 h, 8–10 h (Paruthi 2016, AASM consensus for 13–18 years).
  const teen = age != null && age < 18;
  let need = goal != null ? goal : teen ? 540 : age != null && age >= 65 ? 450 : 480;
  if (strain > 10) need += Math.round(Math.min(30, (strain - 10) * 30 / 8));
  return goal != null ? Math.max(360, Math.min(600, need)) : teen ? Math.max(480, Math.min(600, need)) : Math.max(420, Math.min(540, need));
}

// Sleep debt over the last 7 days. Deficits add up night after night (Van
// Dongen 2003); a day's naps count as sleep, as WHOOP counts them; a long day
// of sleep pays back at most one hour.
// Deduplicate multi-source sleep sessions for the same day: keep one primary
// night per day (longest non-nap) and deduplicate overlapping naps.
function dedupeDaySleep(sessions) {
  const byDay = new Map();
  for (const s of sessions || []) {
    const d = s && (s.date || String(s.endTime || "").slice(0, 10));
    if (!d || !(Number(s.durationMin) > 0)) continue;
    let entry = byDay.get(d);
    if (!entry) { entry = { main: 0, naps: [] }; byDay.set(d, entry); }
    if (isNap(s)) {
      const start = s.startTime ? Date.parse(s.startTime) : null, end = s.endTime ? Date.parse(s.endTime) : null;
      const dup = entry.naps.find(n => (start != null && end != null && n.start != null && n.end != null && start < n.end && n.start < end) || (start == null && n.start == null && Math.abs(n.dur - Number(s.durationMin)) <= 5));
      if (dup) dup.dur = Math.max(dup.dur, Number(s.durationMin));
      else entry.naps.push({ start, end, dur: Number(s.durationMin) });
    } else {
      entry.main = Math.max(entry.main, Number(s.durationMin));
    }
  }
  return byDay;
}
// `need` may be a function of the night's morning ("2026-12-10"): each
// alarm's own sleep goal (energy-profile.js sleepGoalOn).
export function sleepDebtMinutes(nights, date, need) {
  const wantOn = d => (typeof need === "function" ? need(d) : need) || 480, want = wantOn(date), end = Date.parse(date + "T12:00:00Z");
  const deduped = dedupeDaySleep(nights);
  const byDay = new Map();
  for (const [d, entry] of deduped) {
    const age = (end - Date.parse(d + "T12:00:00Z")) / 86400000;
    const total = entry.main + entry.naps.reduce((t, n) => t + n.dur, 0);
    // A day with only a nap has no measured night (the watch was off): it is left out, not a whole night of debt.
    if (age >= 0 && age <= 6 && entry.main > 0) byDay.set(d, total);
  }
  if (!byDay.size) return null;
  const days = [...byDay.values()];
  const net = [...byDay].reduce((s, [d, m]) => s + Math.max(-60, wantOn(d) - m), 0);
  return { minutes: Math.max(0, Math.round(net)), nights: days.length, average: days.reduce((s, m) => s + m, 0) / days.length, need: want };
}
// The week's sleep debt up to `date` from all sleep sessions (naps too)
// against the usual need ({ age, goal }, without the day's strain): Today,
// Health, the coach and tonight's need count it the same.
// options.goalOn(morning) gives each night its own goal (the alarm's).
export function weekSleepDebt(sessions, date, options) {
  const goalOn = options?.goalOn, need = goalOn ? d => sleepNeedMinutes({ ...options, goal: goalOn(d) ?? options.goal }) : sleepNeedMinutes(options);
  return sleepDebtMinutes((sessions || []).filter(s => s && (s.date || String(s.endTime || "").slice(0, 10)) <= date), date, need);
}

// HRV status low: the 7-day lnRMSSD average up to `date` below the 60-day
// baseline before that week by more than the smallest worthwhile change, the
// equivalent of Garmin's "unbalanced/low" HRV status (Plews 2012).
// One source only, the one of the newest morning: WHOOP's RMSSD before a
// switch and Apple Watch's SDNN after it are two scales, so a mix would read
// as a low week for weeks (each source's values, hrvBySource included).
export function hrvStatusLow(rows, date) {
  const end = Date.parse(date + "T12:00:00Z"), start = new Date(end - 6 * 86400000).toISOString().slice(0, 10);
  const last = (rows || []).filter(r => r && r.id <= date && Number(r.hrv) > 0).reduce((a, r) => !a || r.id > a.id ? r : a, null);
  const source = (last && last.hrvSource) || "";
  const own = (rows || []).filter(r => r && r.id).map(r => ({ id: r.id, hrv: r.hrvBySource && r.hrvBySource[source] != null ? r.hrvBySource[source] : (r.hrvSource || "") === source ? r.hrv : null }));
  const week = own.filter(r => r.id >= start && r.id <= date && Number(r.hrv) > 0).map(r => Math.log(Number(r.hrv)));
  const base = personalBaseline(own, start, "hrv", { log: true });
  if (week.length < 3 || base.mean == null) return false;
  return week.reduce((s, v) => s + v, 0) / week.length < base.mean - 0.5 * Math.max(base.sd, 0.05);
}

// Sleep need for the night that ends on `date`, from what Garmin's Sleep
// Coach uses (age, the day's activity, sleep history, naps, HRV status) and
// within its 7–9 h: the age baseline and the strain of the day before
// (sleepNeedMinutes), +15 min when the HRV status is low, the 7-day sleep debt
// up to 30 minutes (more sleep opportunity under high load and after restricted
// sleep, Walsh 2021; WHOOP adds the debt to the need), and minus the day's
// naps (WHOOP and Garmin both lower the need by a nap), never under 7 h. The
// +15 and the 30-minute cap are our calibration: neither Garmin nor WHOOP
// publishes its amounts. The cap was an hour until audit 5.4 (2026-11-06):
// on the live accounts sleep made 69 of 123 yellow days, an hour of debt
// cost a 7 h night ~9 more sleep points, and 30 minutes took yellow days
// from 60 % to 56 % (51 % with the half-SD band in recoveryComponentScore).
export function sleepNeedFor(input) {
  const date = input.date, prev = new Date(Date.parse(date + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
  const rows = input.rows || [], sessions = input.sessions || [];
  const prevRow = rows.find(r => r && r.id === prev);
  const strain = input.strain != null ? input.strain : (prevRow ? strainScore(heartRateLoad(prevRow.hrZoneMinutes)) : null);
  const goal = Number(input.goal) >= 360 && Number(input.goal) <= 600 ? Math.round(Number(input.goal)) : null;
  const base = sleepNeedMinutes({ age: input.age, strain, goal });
  const hrv = hrvStatusLow(rows, prev) ? 15 : 0;
  const debtState = weekSleepDebt(sessions, prev, { age: input.age, goal, goalOn: input.goalOn });
  const debt = debtState ? Math.min(30, debtState.minutes) : 0;
  const prevEntry = dedupeDaySleep(sessions).get(prev);
  const naps = prevEntry ? prevEntry.naps.reduce((t, n) => t + n.dur, 0) : 0;
  const [low, high] = goal != null ? [360, 600] : input.age != null && Number(input.age) < 18 ? [480, 600] : [420, 540];
  const need = Math.max(low, Math.min(high, base + hrv + debt) - Math.round(naps));
  return { need, base, hrv, debt, naps: Math.round(naps) };
}
// When to go to bed for the night after `date`, as WHOOP's Sleep Planner
// does: wake at the usual time and spend in bed the night's need plus the
// usual time awake in bed, at most an hour more than the need. The wake time is the median of the last 14 nights
// of the same kind of morning (work day or weekend, all nights when fewer
// than 3), the efficiency the median of asleep / in bed (0.8–0.97, 0.9
// without data). `nights` are primary nights with their wake-up date and
// local wake time in minutes after midnight (wakeMin). A wake time the
// athlete set (input.wake: { workday, weekend } in minutes after midnight,
// on workdayDays and weekendDays, 0 = Sunday; Monday–Friday and the weekend
// without them) wins over the usual one, so the plan works without any
// recorded nights. A morning on neither alarm's days (a free Friday) plans
// from the weekend's usual wake time.
// The usual one is worked out once per kind of morning and then kept
// (input.usual, profile-suggestions.js pinUsualWake): only the bedtime moves
// with the nights, the wake time never moves by itself. `pin` asks to keep it.
export function bedtimePlan(input) {
  const date = input.date, need = Number(input.need) || 480, end = Date.parse(date + "T12:00:00Z");
  const morning = new Date(end + 86400000).getUTCDay(), weekend = d => [0, 6].includes(new Date(Date.parse(d + "T12:00:00Z")).getUTCDay());
  const recent = (input.nights || []).filter(n => {
    const age = n && n.date ? (end - Date.parse(n.date + "T12:00:00Z")) / 86400000 : NaN;
    return age >= -1 && age <= 13 && Number.isFinite(Number(n.wakeMin)) && Number(n.durationMin) > 0;
  });
  const set = input.wake || {}, validWake = v => v != null && v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) < 1440;
  const onWeekend = (set.weekendDays || [0, 6]).includes(morning), onWork = (set.workdayDays || [1, 2, 3, 4, 5]).includes(morning);
  const extra = (set.extra || []).find(a => (a.days || []).includes(morning) && validWake(a.wake));
  const chosen = extra ? Number(extra.wake) : onWeekend && validWake(set.weekend) ? Number(set.weekend) : (onWork || onWeekend) && validWake(set.workday) ? Number(set.workday) : null;
  const calendarKind = [0, 6].includes(morning) ? "weekend" : "workday", kind = onWork && !onWeekend ? "workday" : "weekend", kept = chosen == null && validWake(input.usual?.[kind]) ? Number(input.usual[kind]) : null;
  if (!recent.length && chosen == null && kept == null) return null;
  const median = xs => { const v = [...xs].sort((a, b) => a - b), m = Math.floor(v.length / 2); return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
  const alike = recent.filter(n => weekend(n.date) === [0, 6].includes(morning)), wakeNights = alike.length >= 3 ? alike : recent;
  // The usual wake time to 5 minutes, as the bedtime, and kept from then on.
  const wake = chosen != null ? Math.round(chosen) : kept != null ? Math.round(kept) : (Math.round(median(wakeNights.map(n => Number(n.wakeMin))) / 5) * 5) % 1440;
  // Kept once three mornings of the same kind say it (a weekend from work days would stick).
  const pin = chosen == null && kept == null && kind === calendarKind && alike.length >= 3 ? { kind, wake } : null;
  const ratios = recent.filter(n => Number(n.timeInBedMin) >= Number(n.durationMin)).map(n => Number(n.durationMin) / Number(n.timeInBedMin));
  const efficiency = ratios.length ? Math.max(0.8, Math.min(0.97, median(ratios))) : 0.9;
  // At most an hour more in bed than the night's need (audit 2026-11-06,
  // 25.5): a low efficiency (often the iPhone's "in bed" window) would ask for
  // 11 h in bed, and lying awake longer only feeds it (time in bed
  // restriction in insomnia treatment, Spielman 1987).
  const inBed = Math.min(need + 60, Math.round(need / efficiency / 5) * 5);
  return { wake, inBed, need, efficiency, bed: ((Math.round((wake - inBed) / 5) * 5) % 1440 + 1440) % 1440, nights: wakeNights.length, weekend: [0, 6].includes(morning), wakeSource: chosen != null ? "setting" : "usual", pin };
}
// Sleep index 0–100: duration against the personal need (50, from none at
// half the need to full at the need: under 6 h is not recommended), sleep
// efficiency with full points from 85 % (35; NSF sleep quality, Ohayon 2017)
// and the share of deep and REM sleep against typical adult proportions (15;
// deep ≥ 13 %, REM ≥ 20 %; Ohayon 2004).
// Stages get the least weight: wrist devices stage sleep far less reliably
// than they measure its length. Without stages the rest is rescaled.
// sleepIndexParts gives the three parts as the night's own values (the sleep
// detail's "What makes up the index") with how full each part is (0–1);
// sleepIndexScore adds them up.
export function sleepIndexParts(night, need) {
  if (!night || !(Number(night.durationMin) > 0)) return null;
  const duration = Number(night.durationMin), bed = Number(night.timeInBedMin), want = need || 480;
  if (!(bed >= duration)) return null;
  const clamp = x => Math.max(0, Math.min(1, x));
  const efficiency = clamp((duration / bed - 0.65) / 0.2);
  const latency = Number(night.latencyMin), waso = Number(night.wasoMin);
  const hasLatency = night.latencyMin != null && Number.isFinite(latency), hasWaso = night.wasoMin != null && Number.isFinite(waso);
  // With the device's sleep summary, 35 points split into efficiency (20),
  // falling asleep within 30 min (7.5, none from 60) and wake after sleep
  // onset up to 20 min (7.5, none from 50): the NSF good-quality ranges.
  const qualityPoints = hasLatency && hasWaso
    ? 20 * efficiency + 7.5 * clamp((60 - latency) / 30) + 7.5 * clamp((50 - waso) / 30)
    : 35 * efficiency;
  const deep = Number(night.stages && night.stages.DEEP), rem = Number(night.stages && night.stages.REM);
  const staged = Number.isFinite(deep) && Number.isFinite(rem);
  const stagePoints = staged ? 7.5 * Math.min(1, deep / duration / 0.13) + 7.5 * Math.min(1, rem / duration / 0.2) : null;
  return {
    length: { minutes: Math.round(duration), need: Math.round(want), points: 50 * clamp((duration / want - 0.5) / 0.5), max: 50 },
    quality: { efficiency: Math.round(duration / bed * 100), latency: hasLatency ? Math.round(latency) : null, waso: hasWaso ? Math.round(waso) : null, points: qualityPoints, max: 35 },
    stages: staged ? { share: Math.round((deep + rem) / duration * 100), points: stagePoints, max: 15 } : null
  };
}
export function sleepIndexScore(night, need) {
  const parts = sleepIndexParts(night, need);
  if (!parts) return null;
  const points = parts.length.points + parts.quality.points;
  return parts.stages ? Math.round(points + parts.stages.points) : Math.round(points / 85 * 100);
}

// Apple Watch's sleeping wrist temperature (°C, one value a night, on the
// day of waking up; apple-health.js "daily-wrist-temperature"): the night
// against the athlete's own baseline, the median of the 28 nights with a
// value before it (within the 60 days before, so an old baseline does not
// linger). Needs 7 nights of baseline, else the deviation is null. The median keeps
// one feverish night out of the baseline. `date` is the night to judge; the
// latest night up to it is taken (Health shows the last one), `night` says
// which it was.
export const WRIST_TEMP_BASELINE_NIGHTS = 28, WRIST_TEMP_MIN_NIGHTS = 7, WRIST_TEMP_WINDOW_DAYS = 60;
export function wristTempDeviation(rows, date) {
  const shiftDay = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const nights = (rows || []).filter(r => r && r.id && r.id <= date && r.wristTemp != null && r.wristTemp !== "" && Number.isFinite(Number(r.wristTemp)))
    .map(r => ({ date: String(r.id), value: Number(r.wristTemp) })).sort((a, b) => a.date.localeCompare(b.date));
  const last = nights.at(-1);
  if (!last) return null;
  const from = shiftDay(last.date, -WRIST_TEMP_WINDOW_DAYS);
  const prior = nights.filter(n => n.date < last.date && n.date >= from).slice(-WRIST_TEMP_BASELINE_NIGHTS).map(n => n.value).sort((a, b) => a - b);
  const mid = prior.length >> 1;
  const baseline = prior.length >= WRIST_TEMP_MIN_NIGHTS ? (prior.length % 2 ? prior[mid] : (prior[mid - 1] + prior[mid]) / 2) : null;
  return { night: last.date, value: last.value, baseline, deviation: baseline == null ? null : Math.round((last.value - baseline) * 100) / 100, nights: prior.length };
}

// What a raised wrist temperature costs readiness: nothing below +0.5 °C, 5
// points from +0.5 °C, 10 from +1.0 °C. Never a bonus: a cool night says
// nothing about recovery.
export function wristTempPenalty(deviation) {
  const d = Number(deviation);
  if (deviation == null || !Number.isFinite(d)) return 0;
  return d >= 1 ? 10 : d >= 0.5 ? 5 : 0;
}

// How much higher a value runs in the luteal phase than over all days: rows
// carry `cyclePhase` (cycle-model.js markCyclePhases, natural cycle only).
// Resting heart rate rises 1–3 bpm and temperature 0.2–0.5 °C after
// ovulation (Shilaih 2017; Maijala 2019). The athlete's own difference over
// the last 60 days once there are 5 luteal and 5 other days with the value,
// else `fallback`; kept between 0 and `max`.
export function lutealOffset(rows, date, key, fallback, max) {
  const end = Date.parse(date + "T12:00:00Z"), luteal = [], other = [];
  for (const r of rows || []) {
    if (!r || !(r.id < date) || !r.cyclePhase) continue;
    const v = Number(r[key]);
    if ((end - Date.parse(r.id + "T12:00:00Z")) / 86400000 > 60 || !Number.isFinite(v) || r[key] == null || r[key] === "") continue;
    (r.cyclePhase === "luteal" ? luteal : other).push(v);
  }
  if (luteal.length < 5 || other.length < 5) return fallback;
  const mean = xs => xs.reduce((s, v) => s + v, 0) / xs.length;
  const diff = mean(luteal) - mean([...luteal, ...other]);
  return Math.round(Math.max(0, Math.min(max, diff)) * 100) / 100;
}

// A component score from a z-score: the personal average is 70 (normal), one
// SD on the bad side 60 and two 40, 20 points per SD. Half an SD under the
// average still counts as the average: that is the smallest worthwhile change
// (Plews 2012, Javaloyes 2019), and day-to-day noise inside it used to make
// ordinary mornings yellow (audit 5.4, 2026-11-06: with the 30-minute debt cap
// in sleepNeedFor, yellow days on the live accounts 60 % to 51 %, red 14 to 6,
// no HRV drop of 1.5 SD or more shown green). The good side is unchanged. The
// personal normal range is the mean ± 1 SD; HRV-guided training eases off when
// a value leaves it (Kiviniemi 2007, Javaloyes 2019).
export function recoveryComponentScore(z) {
  return Math.round(Math.max(0, Math.min(100, 70 + 20 * (z < 0 ? Math.min(0, z + 0.5) : z))));
}

// Recovery 0–100 from the morning signals against the athlete's own 60-day
// baseline: HRV as lnRMSSD (50 %), resting heart rate (25 %) and sleep against
// its need (25 %). HRV leads because it is the most sensitive marker of
// autonomic recovery (Plews 2012, 2013; Buchheit 2014). The 7-day lnRMSSD
// average against the smallest worthwhile change (0.5 SD, Plews 2012;
// Javaloyes 2019) shows the trend. A breathing
// rate clearly above the baseline (≥ 1 breath/min and 2 SD) is an early sign of
// illness and costs 10 points; WHOOP counts respiratory rate the same way, only
// when it changes markedly. A raised skin temperature in sleep costs 10 too,
// Apple Watch's wrist temperature 5 or 10 (wristTempPenalty).
// Needs 14 days of baseline and at least HRV or resting HR today.
export function recoveryReadiness(input) {
  const rows = (input && input.rows) || [], date = input && input.date, night = input && input.night, need = (input && input.sleepNeed) || 480;
  const today = rows.find(r => r && r.id === date) || {};
  const end = Date.parse(date + "T12:00:00Z"), components = {}, flags = [];
  // A young baseline (under 30 days) has an unreliable SD: 14 near-identical
  // days would make a normal 5 ms dip look like −2 SD. Until 30 days the
  // variance is blended with a typical one (lnRMSSD 0.10, Plews 2013 athletes;
  // resting HR 3 bpm) in proportion to the days missing, so 14 flat days still
  // get most of the prior; the floors below still apply.
  const settled = (b, prior) => { const w = Math.min(1, b.count / 30); return Math.sqrt(w * b.sd ** 2 + (1 - w) * prior ** 2); };
  // HRV only against days measured the same way: Apple Watch reports SDNN,
  // Google's watches RMSSD, so one baseline over both mixes two scales. The
  // source tag carries the measure ("apple-health:sdnn", google-dashboard.js).
  // A new source starts its own baseline; until it has 14 days, one carried
  // over from an overlapping source (sourceBaseline) makes the score
  // provisional.
  const hrvRows = rows.filter(r => r && (r.hrvSource || null) === (today.hrvSource || null));
  const hb = sourceBaseline(rows, date, "hrv", today.hrvSource || null, { log: true });
  if (Number(today.hrv) > 0 && hb.mean != null) {
    const sd = Math.max(settled(hb, 0.10), 0.05), z = (Math.log(Number(today.hrv)) - hb.mean) / sd;
    const week = hrvRows.filter(r => r && r.id <= date && (end - Date.parse(r.id + "T12:00:00Z")) / 86400000 < 7 && Number(r.hrv) > 0).map(r => Math.log(Number(r.hrv)));
    const diff = week.length >= 3 ? week.reduce((s, v) => s + v, 0) / week.length - hb.mean : null, swc = 0.5 * sd;
    components.hrv = { value: Number(today.hrv), baseline: Math.exp(hb.mean), low: Math.exp(hb.mean - sd), high: Math.exp(hb.mean + sd), z, score: recoveryComponentScore(z), trend: diff == null ? null : diff < -swc ? "down" : diff > swc ? "up" : "stable", days: hb.count };
    if (components.hrv.trend === "down") flags.push("hrv_trend_down");
  }
  // Resting heart rate the same way: each watch's night algorithm (and an
  // Intervals.icu value from another device) sits a few bpm apart, as much as
  // the SD floor. A source with under 14 days takes a baseline carried over
  // from an overlapping source (sourceBaseline, provisional); without an
  // overlap it falls back to the baseline over every source, so the number
  // does not vanish on a new watch, flagged "restingHRMixed" for the UI and
  // the coach.
  let rb = sourceBaseline(rows, date, "restingHR", today.restingHRSource || null), mixed = null;
  if (rb.mean == null) { const all = personalBaseline(rows, date, "restingHR"); if (all.mean != null) { mixed = { own: rb.count || 0 }; rb = all; } }
  if (Number(today.restingHR) > 0 && rb.mean != null) {
    // In the luteal phase the normal is the athlete's luteal normal: the
    // baseline over all days plus the luteal rise (lutealOffset).
    const cycle = today.cyclePhase === "luteal" ? lutealOffset(rows, date, "restingHR", 1, 3) : 0;
    const sd = Math.max(settled(rb, 3), 1.5), z = (Number(today.restingHR) - rb.mean - cycle) / sd;
    components.restingHR = { value: Number(today.restingHR), baseline: rb.mean + cycle, low: rb.mean + cycle - sd, high: rb.mean + cycle + sd, z, score: recoveryComponentScore(-z), days: rb.count };
    if (cycle) components.restingHR.cycle = cycle;
    if (mixed) flags.push("restingHRMixed");
  }
  // Breathing in sleep the same way: a new watch can read 1 /min higher, which
  // alone would flag every night as elevated. Its own baseline, or one carried
  // over from an overlapping source; without either it stays silent.
  const bb = sourceBaseline(rows, date, "respiration", today.respirationSource || null);
  if (Number(today.respiration) > 0 && bb.mean != null) {
    const rise = Number(today.respiration) - bb.mean, elevated = rise >= 1 && rise >= 2 * Math.max(bb.sd, 0.3);
    components.respiration = { value: Number(today.respiration), baseline: bb.mean, elevated };
    if (elevated) flags.push("respiration_elevated");
  }
  // Skin temperature in sleep against Google's 30-day baseline: ≥ 0.5 °C and
  // two of its nightly SDs above it is flagged and costs 10 points. Nightly
  // skin temperature from a wearable picks up fever onset, often before
  // symptoms (Smarr 2020); Oura counts the deviation in its readiness. The
  // luteal phase alone raises it by less than this.
  const dev = Number(today.skinTempDeviation);
  if (today.skinTempDeviation != null && Number.isFinite(dev)) {
    const sd = Number(today.skinTempSd), elevated = dev >= 0.5 && (!(sd > 0) || dev >= 2 * sd);
    components.skinTemp = { deviation: dev, sd: sd > 0 ? sd : null, elevated };
    if (elevated) flags.push("skin_temp_elevated");
  }
  // Apple Watch wrist temperature in sleep against its own 28-night median
  // (wristTempDeviation), only last night's: +0.5 °C costs 5 points, +1.0 °C
  // 10 and is flagged as a possible oncoming illness. One temperature signal
  // counts once: with Google's skin temperature flagged too, the larger cost
  // applies, not both.
  const wrist = wristTempDeviation(rows, date);
  // In the luteal phase the deviation is counted above the luteal rise.
  if (wrist && wrist.night === date && wrist.deviation != null) {
    const cycle = today.cyclePhase === "luteal" ? lutealOffset(rows, date, "wristTemp", 0.2, 0.5) : 0;
    const deviation = Math.round((wrist.deviation - cycle) * 100) / 100;
    components.wristTemp = { value: wrist.value, baseline: wrist.baseline, deviation, nights: wrist.nights, raised: deviation >= 0.5, elevated: deviation >= 1, points: 0 };
    if (cycle) components.wristTemp.cycle = cycle;
    if (components.wristTemp.elevated) flags.push("wrist_temp_elevated");
  }
  const nightDate = night && (night.date || String(night.endTime || "").slice(0, 10));
  if (night && nightDate === date && Number(night.durationMin) > 0) {
    const performance = Math.min(105, Number(night.durationMin) / need * 100);
    components.sleep = { minutes: Number(night.durationMin), need, performance: Math.round(performance), score: Math.round(Math.max(0, Math.min(100, 70 + 2 * (performance - 90)))) };
  }
  // A baseline carried over from another source, or the resting heart rate's
  // mixed one after a switch without overlap: the number is provisional until
  // the new source has 14 days of its own.
  const provisional = !!((components.hrv && hb.carried) || (components.restingHR && (rb.carried || mixed)));
  if (provisional) flags.push("provisional");
  // Days until the newest source has its own 14 (shown as "zpřesní se za …").
  const owns = [components.hrv && hb.carried, components.restingHR && (rb.carried || mixed)].filter(Boolean).map(c => Math.max(1, 14 - (c.own || 0)));
  const provisionalDays = owns.length ? Math.max(...owns) : null;
  // A new athlete without 14 days of HRV or resting heart rate yet: the days
  // measured so far, today included (1–14), so Today can show "Day 5 of 14"
  // and when the score comes (in 15 − days days). Null once either one has
  // its baseline, and with nothing measured at all (no wearable yet).
  const measuredToday = Number(today.hrv) > 0 || Number(today.restingHR) > 0 ? 1 : 0;
  const learned = Math.max(hb.count || 0, rb.count || 0) + measuredToday;
  const learningDays = hb.mean == null && rb.mean == null && learned > 0 ? Math.min(14, learned) : null;
  const weights = { hrv: 0.5, restingHR: 0.25, sleep: 0.25 };
  const used = Object.keys(weights).filter(k => components[k]);
  const missing = Object.keys(weights).filter(k => !components[k]);
  if (!(components.hrv || components.restingHR) || used.reduce((s, k) => s + weights[k], 0) < 0.5) return { score: null, zone: null, components, flags, missing, provisional, provisionalDays, learningDays };
  let score = used.reduce((s, k) => s + weights[k] * components[k].score, 0) / used.reduce((s, k) => s + weights[k], 0);
  if (components.respiration && components.respiration.elevated) score -= 10;
  const skinCost = components.skinTemp && components.skinTemp.elevated ? 10 : 0;
  if (skinCost) score -= skinCost;
  if (components.wristTemp) {
    const extra = Math.max(0, wristTempPenalty(components.wristTemp.deviation) - skinCost);
    components.wristTemp.points = extra ? -extra : 0;
    score -= extra;
  }
  score = Math.round(Math.max(0, Math.min(100, score)));
  // Elevated overnight temperature (>= +1.0 °C above baseline after luteal
  // adjustment) caps readiness at yellow; combined with elevated respiration it
  // caps at red (Schwellnus et al. 2022, IOC Consensus).
  const tempElevated = Boolean(components.wristTemp?.elevated || components.skinTemp?.elevated);
  if (tempElevated && components.respiration?.elevated) score = Math.min(score, 33);
  else if (tempElevated) score = Math.min(score, 66);
  return { score, zone: score >= 67 ? "green" : score >= 34 ? "yellow" : "red", components, flags, missing, provisional, provisionalDays, learningDays };
}

// Sick ticked in the Journal (morning-checkin.js readinessCheckin) on top of
// the body's readiness: it makes the day red with at most 25; without the
// body's number it alone gives the zone. The morning question's answer
// (fresh, normal, tired) never changes the readiness (Petr 2026-10-14, again
// for the redesign 2026-11-16, QA-2/T-HAB-1): it is only an advice signal
// (morning-advice.js) and the coach's fact of the day.
export function applyCheckin(readiness, feeling) {
  if (feeling !== "sick") return { ...readiness, checkin: null };
  return { ...readiness, zone: "red", score: readiness.score == null ? null : Math.min(readiness.score, 25), flags: [...(readiness.flags || []), "checkin_sick"], checkin: "sick" };
}

// Cardiovascular load from time in Google Health's heart-rate zones, weighted
// as Edwards' summated-zone TRIMP (Edwards 1993; validated against session RPE
// by Foster 2001). Google's zones are % of heart-rate reserve (Karvonen); light,
// moderate, vigorous and peak correspond to Edwards' zones 2–5.
export function heartRateLoad(zoneMinutes) {
  if (!zoneMinutes) return null;
  const z = zoneMinutes, total = ["light", "moderate", "vigorous", "peak"].reduce((s, k) => s + (Number(z[k]) || 0), 0);
  if (!(total > 0)) return null;
  return Math.round(2 * (Number(z.light) || 0) + 3 * (Number(z.moderate) || 0) + 4 * (Number(z.vigorous) || 0) + 5 * (Number(z.peak) || 0));
}

// Day strain on the 0–21 scale WHOOP made familiar (after Borg's RPE): the
// load on a saturating curve, so each point is harder to earn than the last.
// 1 h in the moderate zone (180) ≈ 11.6, a quiet day of light movement (60) ≈ 5,
// a long mixed ride (600) ≈ 19.6.
export function strainScore(load) {
  return load > 0 ? Math.round(21 * (1 - Math.exp(-load / 225)) * 10) / 10 : 0;
}

// The day's strain and what it is made of (Námaha → Z čeho je). The heart-rate
// zones alone missed most of a day when the watch that measured them was not
// worn all day (Petr, 2026-10-18: a gym hour, a run and 11,616 steps came to
// 3.6 with movement 0.0). So the day's load is the larger of the zones' load
// and the done sessions' TSS (× 2.5, as plannedStrain) plus the steps outside
// them: 6 per 1,000 steps, so 10,000 steps alone ≈ 4.4, as a quiet day of
// light movement above. A run or walk's own steps (≈ 160 and 110 a minute)
// are its TSS already.
const WORKOUT_STEPS_PER_MIN = { run: 160, walk: 110 };
export function dayStrainParts({ zoneMinutes = null, steps = null, sessions = [] } = {}) {
  const done = (sessions || []).filter(Boolean);
  const tss = done.reduce((s, x) => s + (Number(x.tss) > 0 ? Number(x.tss) : 0), 0);
  const ownSteps = done.reduce((s, x) => s + (WORKOUT_STEPS_PER_MIN[x.sport] || 0) * (Number(x.minutes) || 0), 0);
  const training = 2.5 * tss;
  const movement = Math.min(180, 6 * Math.max(0, (Number(steps) || 0) - ownSteps) / 1000);
  const zones = heartRateLoad(zoneMinutes);
  if (zones == null && !(training + movement > 0)) return { score: null, training: 0, movement: 0 };
  const score = strainScore(Math.max(zones || 0, training + movement));
  // The training's own strain first; the rest of the day is movement.
  const trainingPart = Math.min(score, strainScore(training));
  return { score, training: trainingPart, movement: Math.round((score - trainingPart) * 10) / 10 };
}

// Google Health rows first, Intervals.icu wellness filling the days and fields
// Google has none of (Apple Watch, Garmin and others sync there), as the
// dashboard does in vitalWellness. A resting heart rate or breathing rate
// filled this way is tagged "intervals": recoveryReadiness keeps each
// source's own baseline. A day both have keeps the Intervals.icu value beside
// Google's in hrvBySource / restingHRBySource / respirationBySource (an
// untagged HRV is ""): the overlap sourceBaseline learns a new source's
// offset from.
export function mergeWellnessRows(google, intervals) {
  const byDate = new Map((google || []).filter(r => r && r.id).map(r => [r.id, { ...r }]));
  for (const r of intervals || []) {
    if (!r || !r.id) continue;
    const row = byDate.get(r.id) || { id: r.id };
    for (const key of ["hrv", "restingHR", "respiration"]) {
      const theirs = key === "hrv" ? "" : "intervals", mine = row[key + "Source"] || "";
      if (Number(row[key]) > 0 && Number(r[key]) > 0 && mine !== theirs) row[key + "BySource"] = { [mine]: Number(row[key]), ...(row[key + "BySource"] || {}), [theirs]: Number(r[key]) };
    }
    for (const key of ["hrv", "restingHR", "respiration", "spO2"]) if (!(Number(row[key]) > 0) && Number(r[key]) > 0) { row[key] = Number(r[key]); if (key === "restingHR" || key === "respiration") row[key + "Source"] = "intervals"; }
    byDate.set(r.id, row);
  }
  return [...byDate.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

// The HRV measure of a wellness row from its source tag ("apple-health:sdnn"):
// "rmssd", "sdnn" or null when the source did not say (Google's is RMSSD).
export function hrvMetric(row) {
  const metric = String((row && row.hrvSource) || "").split(":")[1];
  return metric === "rmssd" || metric === "sdnn" ? metric : null;
}

// The self-contained model functions (tests/helpers/recovery-model.mjs runs them on their own).
export const RECOVERY_MODEL_FUNCTIONS = [personalBaseline, sourceBaseline, sleepNeedMinutes, sleepDebtMinutes, hrvStatusLow, sleepNeedFor, bedtimePlan, sleepIndexParts, sleepIndexScore, recoveryComponentScore, lutealOffset, recoveryReadiness, heartRateLoad, strainScore];
