// Averages over 30 days, 90 days, a year and each month of it for the coach's chat, so "what was
// my average sleep over the last year?" gets the real number instead of "I only
// have the last 7 nights". Computed here, never by the model from daily rows.
// Loaded only when the message asks about a longer stretch (asksHistory); the
// route reads a year of nights, daily values, fitness and weights for it.
// Each average says how many days (nights) had a value, so the coach can say
// when a period is only partly covered.

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const round = (v, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const shift = (date, days) => new Date(Date.parse(date + "T12:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const dayOf = r => String(r?.id || r?.date || "").slice(0, 10);

export const HISTORY_PERIODS = [30, 90, 365];

// A past stretch, an average or a trend: "za rok", "posledních 30 dní",
// "průměr", "last 3 months", "average", "trend"; not a plan for the next weeks.
const ASKS = /(?<!\p{L})(?:průměr\p{L}*|prumer\p{L}*|dlouhodob\p{L}*|vývoj\p{L}*|vyvoj\p{L}*|vyvíj\p{L}*|vyvij\p{L}*|trend\p{L}*|histori\p{L}*|letos|loni|ročn\p{L}*|rocn\p{L}*|average\p{L}*|avg|long[- ]term|over time|this year)(?!\p{L})|(?<!\p{L})(?:posledn\p{L}*|uplynul\p{L}*|minul\p{L}*|celý|cely|last|past|previous|whole)\s+(?:(?:\d+\s*)?(?:rok\p{L}*|let|měsíc\p{L}*|mesic\p{L}*|year\p{L}*|months?)|\d+\s*(?:dn[íiy]|den|týd\p{L}*|tyd\p{L}*|days?|weeks?))(?!\p{L})|(?<!\p{L})(?:za\s+rok|vloni|loňsk\p{L}*|lonsk\p{L}*)(?!\p{L})|(?<!\p{L})(?:před|pred)\s+(?:rokem|(?:\d+|dv[ěe]ma|třemi|tremi)\s+(?:roky|lety))(?!\p{L})|(?<!\p{L})(?:posledn\p{L}*|uplynul\p{L}*|minul\p{L}*|předloňsk\p{L}*)\s+(?:(?:dva|dvou|\d+)\s+)?(?:rok\p{L}*|let(?!\p{L})|podzim\p{L}*|zim\p{L}*|jar\p{L}*|lét\p{L}*|let[aoě](?!\p{L})|sez[oó]n\p{L}*)|(?<!\p{L})(?:last|previous)\s+(?:spring|summer|autumn|fall|winter|season)(?!\p{L})|(?<!\p{L})(?:over|last|past|previous)\s+(?:the\s+)?(?:last\s+|past\s+)?(?:two|\d+)\s+years(?!\p{L})|(?<!\p{L})(?:a|one|two|\d+)\s+years?\s+ago(?!\p{L})|(?<!\p{L})v\s+zimě\s+\p{L}+\s+než\s+v\s+létě|(?<!\p{L})v\s+létě\s+\p{L}+\s+než\s+v\s+zimě/iu;
// One past month ("last October", "v říjnu 2025", "HRV v lednu?" in the past
// tense), the month with the most training, or winter against summer.
const MONTH = "(?:led(?:en|na|nu)|únor(?:a|u)?|břez(?:en|na|nu)|dub(?:en|na|nu)|květ(?:en|na|nu)|červ(?:en|na|nu)|červen(?:ec|ce|ci)|srp(?:en|na|nu)|září|říj(?:en|na|nu)|listopad(?:u)?|prosin(?:ec|ce|ci)|january|february|march|april|may|june|july|august|september|october|november|december)";
const MONTHS = new RegExp([`(?<!\\p{L})(?:last|previous|loni|minul\\p{L}*|loňsk\\p{L}*)\\s+(?:v\\s+)?${MONTH}(?!\\p{L})`, `(?<!\\p{L})${MONTH}\\s+20\\d\\d`, `(?<!\\p{L})(?:kter\\p{L}*\\s+měsíc\\p{L}*|(?:which|what)\\s+month|(?:best|worst|hardest|biggest|strongest)\\s+(?:month|year)|(?:nejlepší|nejhorší|nejtěžší|nejsilnější)\\p{L}*\\s+(?:měsíc|rok))`,
  `(?<!\\p{L})(?:jsem|jsi|měl\\p{L}*|byl\\p{L}*|did|was|were|had)(?!\\p{L})[^.!?]{0,60}(?<!\\p{L})(?:v|in)\\s+${MONTH}(?!\\p{L})`, `(?<!\\p{L})v\\s+${MONTH}\\s+(?:jsem|měl|byl)`, "(?<!\\p{L})(?:jsem|jsi|měl\\p{L}*|did|was|were|had)(?!\\p{L})[^.!?]{0,60}(?<!\\p{L})(?:v\\s+roce|in)\\s+20\\d\\d",
  "(?<!\\p{L})(?:zim\\p{L}*|lét\\p{L}*)\\s+(?:\\p{L}+\\s+){0,3}?(?:než|proti|oproti|nebo|a)\\s+(?:v\\s+)?(?:zim|lét)", "(?<!\\p{L})(?:winter|summer)\\s+(?:\\p{L}+\\s+){0,3}?(?:than|vs|versus|against|to|and|or)\\s+(?:in\\s+)?(?:the\\s+)?(?:winter|summer)"].join("|"), "iu");
export const asksHistory = message => ASKS.test(String(message || "")) || MONTHS.test(String(message || ""));
// A follow-up needs the same year ("And my heart rate?", "Then estimate it."):
// the short messages before it are walked back to the one about the history, or
// the coach denies data it has just quoted. A thank you, a change of the plan or
// a longer message that does not refer back closes the subject.
const CLOSES = /^\s*(?:(?:ok|okay|jo|jasn[eě]|super|dob[rř]e|fajn|aha|great|cool|got it|perfect|moc|d[ií]k\p{L}*|d[eě]kuj\p{L}*|thanks?|thank you|thx|very much|so much|a lot|ti|za\s+\p{L}+|for\s+(?:the\s+)?\p{L}+)(?!\p{L})[\s,.!]*)+$|^\s*(?:zruš|přesuň|naplánuj|přidej|vyměň|cancel|move|plan|add|swap)(?!\p{L})(?!.*(?:tep|hrv|spán|spank|krok|váh|sleep|heart|steps|weight))/iu;
const REFERS = /(?<!\p{L})(?:říkal|říkáš|řekl|psal|tvrdil|tvrdíš|před\s+chvílí|data\s+nemáš|nemáš\s+data|deny|just\s+now|you\s+(?:just\s+)?(?:said|say|told|wrote)|earlier|předtím)(?!\p{L})/iu;
export const historyWanted = (message, conversation = []) => {
  const asked = [...(conversation || []).filter(t => t?.role === "user").map(t => String(t.content || "")), String(message || "")].reverse();
  for (const text of asked.slice(0, 4)) {
    if (asksHistory(text)) return true;
    if (CLOSES.test(text) || (text.length > 40 && !REFERS.test(text))) return false;
  }
  return false;
};

// The night of each day: the longest main sleep (naps aside), as the chat's
// sleep rows (coach-assistant.js sleepNights) count it.
export function nightMinutes(sessions) {
  const byDay = new Map();
  for (const s of sessions || []) {
    const day = String(s?.date || s?.endTime || "").slice(0, 10), minutes = num(s?.durationMin);
    if (!day || !(minutes > 0) || s.nap) continue;
    if (!byDay.has(day) || minutes > byDay.get(day)) byDay.set(day, minutes);
  }
  return byDay;
}
// One value per day of `key` from rows ({ id, [key] }), the last row of a day winning.
function daily(rows, key) {
  const byDay = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const day = dayOf(r), v = num(r?.[key]);
    if (day && v != null && v > 0) byDay.set(day, v);
  }
  return byDay;
}
const inWindow = (map, from, to) => [...map].filter(([d]) => d >= from && d <= to).sort(([a], [b]) => a.localeCompare(b));

// sessions: sleep sessions (/health/sleep); wellness: merged daily rows with
// hrv, restingHR and steps (health-series-store.js seriesRows); fitness: the
// fitness rows (/app/api/fitness: ctl, daily load, Intervals weight); weights:
// { "YYYY-MM-DD": kg } from the app's own store. Returns { periods, months, dataSince } or null.
export function historyFacts({ date, sessions = [], wellness = [], fitness = [], weights = {} } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return null;
  const nights = nightMinutes(sessions);
  const hrv = daily(wellness, "hrv"), rhr = daily(wellness, "restingHR"), steps = daily(wellness, "steps");
  const weight = new Map([...daily(fitness, "weight"), ...Object.entries(weights || {}).map(([d, v]) => [d, num(v)]).filter(([, v]) => v > 0)]);
  const ctl = new Map((Array.isArray(fitness) ? fitness : []).map(r => [dayOf(r), num(r?.ctl)]).filter(([d, v]) => d && v != null));
  const load = new Map((Array.isArray(fitness) ? fitness : []).map(r => [dayOf(r), num(r?.ctlLoad ?? r?.atlLoad ?? r?.load)]).filter(([d, v]) => d && v != null && v >= 0));
  const periods = [];
  for (const days of HISTORY_PERIODS) {
    const from = shift(date, -(days - 1)), p = { days, from, to: date };
    const avg = (map, digits = 0) => { const xs = inWindow(map, from, date).map(([, v]) => v); return xs.length ? { average: round(mean(xs), digits), days: xs.length } : null; };
    const s = inWindow(nights, from, date).map(([, v]) => v);
    if (s.length) p.sleep = { averageMinutes: Math.round(mean(s)), nights: s.length, shortestMinutes: Math.round(Math.min(...s)), longestMinutes: Math.round(Math.max(...s)) };
    const h = avg(hrv); if (h) p.hrv = { averageMs: h.average, days: h.days };
    const r = avg(rhr); if (r) p.restingHR = { averageBpm: r.average, days: r.days };
    const st = avg(steps); if (st) p.steps = { averagePerDay: st.average, days: st.days };
    const w = inWindow(weight, from, date);
    if (w.length) p.weight = { averageKg: round(mean(w.map(([, v]) => v)), 1), firstKg: round(w[0][1], 1), lastKg: round(w.at(-1)[1], 1), days: w.length };
    const l = inWindow(load, from, date);
    // Weekly load over the days the record covers (rest days count as 0).
    if (l.length) p.training = { averageWeeklyLoadTss: Math.round(l.reduce((a, [, v]) => a + v, 0) / l.length * 7), days: l.length };
    const c = inWindow(ctl, from, date);
    if (c.length >= 2) p.training = { ...(p.training || {}), ctlStart: round(c[0][1], 1), ctlEnd: round(c.at(-1)[1], 1) };
    if (Object.keys(p).length > 3) periods.push(p);
  }
  // Each month of that year, so last autumn, winter against summer or the month
  // with the most training has its own numbers. A metric needs 5 days in the month.
  const months = [], monthOf = d => d.slice(0, 7);
  for (let m = monthOf(shift(date, -364)); m <= monthOf(date); m = monthOf(shift(m + "-28", 7))) {
    const start = shift(date, -364), from = m + "-01" < start ? start : m + "-01", to = m === monthOf(date) ? date : shift(monthOf(shift(m + "-28", 7)) + "-01", -1), row = { month: m }, few = {};
    const whole = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
    const avg = (map, digits = 0, min = 5) => { const xs = inWindow(map, from, to).map(([, v]) => v); return xs.length >= min ? [round(mean(xs), digits), xs.length] : null; };
    const s = avg(nights); if (s) { row.sleepMinutes = s[0]; row.nights = s[1]; }
    const h = avg(hrv); if (h) { row.hrvMs = h[0]; if (h[1] < whole * 0.8) few.hrv = h[1]; }
    const r = avg(rhr); if (r) { row.restingBpm = r[0]; if (r[1] < whole * 0.8) few.restingHR = r[1]; }
    const st = avg(steps); if (st) { row.stepsPerDay = st[0]; if (st[1] < whole * 0.8) few.steps = st[1]; }
    const w = avg(weight, 1, 1); if (w) row.weightKg = w[0];
    const l = avg(load); if (l && l[1] < whole * 0.8) few.training = l[1];
    if (l) row.weeklyLoadTss = Math.round(inWindow(load, from, to).reduce((a, [, v]) => a + v, 0) / l[1] * 7);
    const c = inWindow(ctl, from, to).at(-1); if (c) row.ctlEnd = Math.round(c[1]);
    if (Object.keys(row).length === 1) continue;
    // How many days a value stands on when most of the month is missing.
    if (Object.keys(few).length) row.onlyDays = few;
    if (from.slice(8) !== "01") row.from = from;
    if (m === monthOf(date)) row.to = to;
    months.push(row);
  }
  // The first day with a value within the year read: "I have your sleep only
  // since 3 June" when a period asked for reaches further back.
  const first = map => [...map.keys()].filter(d => d >= shift(date, -364) && d <= date).sort()[0] || null;
  const since = Object.fromEntries([["sleep", nights], ["hrv", hrv], ["restingHR", rhr], ["steps", steps], ["weight", weight], ["training", load]].map(([k, m]) => [k, first(m)]).filter(([, d]) => d));
  // Data that reach the edge of the year read may go further back: only a year is
  // loaded here, so the coach must not say they start on that day.
  const olderNotLoaded = Object.keys(since).filter(k => since[k] <= shift(date, -357));
  // A period that reaches back before the first data says so on the metric itself
  // ("onlyFrom": the average covers only the days since then), so the coach cannot miss it.
  for (const p of periods) for (const [k, d] of Object.entries(since)) if (p[k] && d > shift(p.from, 7)) p[k].onlyFrom = d;
  return periods.length ? { periods, months, dataSince: since, ...(olderNotLoaded.length ? { olderNotLoaded } : {}) } : null;
}
