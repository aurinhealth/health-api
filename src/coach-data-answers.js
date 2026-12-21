// Answers from the athlete's own data, without AI (Bevel handoff point 1,
// Petr 2026-11-27 and 2026-11-29): a question tapped in the coach's topics
// sends its intent, never text, and the server answers it from the same data
// and the same rule as the app's screens. Free for everyone, not counted, no
// AI consent, no AI mark. Typed text always goes to the coach (AI).
// MDR: numbers, the app's band words and how much was measured; no verdicts.
// The "why" under each answer is a question for the coach (AI, counted).
import { L, isImperial } from './lang.js';
import { primaryNights } from './readiness.js';

export const DATA_INTENTS = ['sleep_avg', 'hrv_rhr', 'training_week', 'plan_compliance', 'weight', 'next_workout'];
// The ranges of the app's charts (ChartPeriod, health-series.js SERIES_RANGES).
export const DATA_RANGES = { '30d': 30, '3m': 91, '6m': 182, '1y': 365 };
const RANGED = ['sleep_avg', 'hrv_rhr'];

const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const shift = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const decimal = (v, d = 1) => { const s = (Math.round(v * 10 ** d) / 10 ** d).toFixed(d); return L(s.replace('.', ','), s); };
// "7 h 12 min", "45 min", "2 h" (the app's durations).
export function hm(minutes) {
  const m = Math.round(Number(minutes) || 0), h = Math.floor(m / 60), r = m % 60;
  return h ? h + ' h' + (r ? ' ' + r + ' min' : '') : r + ' min';
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayText = d => L(Number(d.slice(8)) + '. ' + Number(d.slice(5, 7)) + '.', MONTHS[Number(d.slice(5, 7)) - 1] + ' ' + Number(d.slice(8)));
const SOURCES = { 'apple-health': 'Apple Health', 'google-wearables': 'Google Health', 'google-health': 'Google Health', whoop: 'WHOOP', ultrahuman: 'Ultrahuman', intervals: 'Intervals.icu', wahoo: 'Wahoo', oura: 'Oura', garmin: 'Garmin' };
const sourceName = s => SOURCES[String(s || '').split(':')[0]] || null;
const most = list => { const n = new Map(); for (const x of list.filter(Boolean)) n.set(x, (n.get(x) || 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || null; };
const asOf = (date, today) => !date || date === today ? L('k dnešku', 'as of today') : L('k ' + dayText(date), 'as of ' + dayText(date));
const from = (source, date, today) => (source ? L('Z ' + source + ', ', 'From ' + source + ', ') : L('Z tvých dat, ', 'From your data, ')) + asOf(date, today);

const RANGE_WORDS = {
  '30d': [['posledních 30 dní', 'the last 30 days'], ['předchozích 30 dní', 'the 30 days before']],
  '3m': [['poslední 3 měsíce', 'the last 3 months'], ['předchozí 3 měsíce', 'the 3 months before']],
  '6m': [['posledních 6 měsíců', 'the last 6 months'], ['předchozích 6 měsíců', 'the 6 months before']],
  '1y': [['posledních 12 měsíců', 'the last 12 months'], ['předchozích 12 měsíců', 'the 12 months before']]
};
const rangeWords = (range, i = 0) => L(...RANGE_WORDS[range][i]);

// The question the chat shows above the answer, written by the server from the
// intent, so nothing typed ever takes this path.
export function dataQuestion(intent, range = '30d') {
  const r = rangeWords(range);
  return {
    sleep_avg: L('Kolik jsem v průměru spal za ' + r + '?', 'What was my average sleep over ' + r + '?'),
    hrv_rhr: L('Jaké mám HRV a klidový tep za ' + r + '?', 'What are my HRV and resting heart rate over ' + r + '?'),
    training_week: L('Kolik jsem tento týden trénoval?', 'How much have I trained this week?'),
    plan_compliance: L('Kolik z plánu jsem tento týden splnil?', 'How much of my plan have I done this week?'),
    weight: L('Kolik vážím?', 'What is my weight?'),
    next_workout: L('Jaký je můj další trénink?', 'What is my next workout?')
  }[intent];
}

// No data, no "why": it is a question for the coach (AI, counted), and there is
// nothing to explain yet (audit K17).
const empty = intent => ({ intent, empty: true, value: null, sentence: L('Zatím na to není dost dat.', 'Not enough data yet.'), source: null, open: null, why: null });
const WHY = {
  sleep_avg: ['Co by mi pomohlo spát víc?', 'What would help me sleep more?'],
  hrv_rhr: ['Co ovlivňuje moje HRV?', 'What affects my HRV?'],
  training_week: ['Stačí to na můj cíl?', 'Is this enough for my goal?'],
  plan_compliance: ['Jak upravit zbytek týdne?', 'How should I adjust the rest of the week?'],
  weight: ['Jak váha ovlivňuje můj trénink?', 'How does my weight affect my training?'],
  next_workout: ['Jak se na něj připravit?', 'How should I prepare for it?']
};
const whyOf = intent => L(...WHY[intent]);

// ---- Sleep average ----

// sessions: /app/api/sleep's (Google and Apple nights with the Intervals.icu
// ones), reaching two periods back. The main night of each day as Health
// counts it (primaryNights), asleep minutes, nights woken up on in the period.
export function sleepAverageAnswer({ sessions = [], date, range = '30d' }) {
  const days = DATA_RANGES[range], nights = primaryNights(sessions);
  const inPeriod = (to, n) => [...nights].filter(([d]) => d <= to && d > shift(to, -n)).map(([, s]) => s);
  const now = inPeriod(date, days), before = inPeriod(shift(date, -days), days);
  const avg = mean(now.map(s => num(s.durationMin)).filter(v => v > 0));
  // Fewer than a third of the nights: not an average worth a number.
  if (avg == null || now.length < Math.max(3, Math.ceil(days / 3))) return empty('sleep_avg');
  const prev = before.length >= Math.ceil(days / 2) ? mean(before.map(s => num(s.durationMin)).filter(v => v > 0)) : null;
  const diff = prev == null ? null : Math.round(avg - prev);
  const compare = diff == null ? '' : Math.abs(diff) < 5 ? L(', zhruba stejně jako ' + rangeWords(range, 1), ', about the same as ' + rangeWords(range, 1))
    : L(', o ' + hm(Math.abs(diff)) + (diff > 0 ? ' víc' : ' méně') + ' než ' + rangeWords(range, 1), ', ' + hm(Math.abs(diff)) + (diff > 0 ? ' more' : ' less') + ' than ' + rangeWords(range, 1));
  const last = now.map(s => s.date).sort().at(-1);
  return {
    intent: 'sleep_avg', value: hm(avg),
    sentence: L('Průměrný spánek za ' + rangeWords(range), 'Average sleep over ' + rangeWords(range)) + compare + '. ' + L('Změřeno ' + now.length + ' z ' + days + ' nocí.', now.length + ' of ' + days + ' nights measured.'),
    source: from(sourceName(most(now.map(s => s.source))), last, date),
    open: { route: 'sleep' }, why: whyOf('sleep_avg')
  };
}

// ---- HRV and resting heart rate ----

// hrv, restingHR: /app/api/health/series of the range. The average is the
// chart's own (the mean of its points), the morning's state its band words.
const STATE = {
  within: ['v tvém obvyklém rozmezí', 'in your usual range'],
  above: ['nad tvým obvyklým rozmezím', 'above your usual range'], below: ['pod tvým obvyklým rozmezím', 'below your usual range'],
  farabove: ['hodně nad tvým obvyklým rozmezím', 'far above your usual range'], farbelow: ['hodně pod tvým obvyklým rozmezím', 'far below your usual range']
};
const stateWords = p => !p?.state ? null : p.state === 'within' ? L(...STATE.within) : L(...STATE[(p.state === 'far' ? 'far' : '') + (p.side === 'above' ? 'above' : 'below')]);
export function hrvRhrAnswer({ hrv, restingHR, date, range = '30d' }) {
  const values = s => (s?.points || []).map(p => num(p.value)).filter(v => v > 0);
  const h = values(hrv), r = values(restingHR);
  if (!h.length && !r.length) return empty('hrv_rhr');
  const hAvg = mean(h), rAvg = mean(r), weekly = (hrv || restingHR)?.weekly === true;
  const lead = h.length ? { name: 'HRV', value: Math.round(hAvg) + ' ms' } : { name: L('Klidový tep', 'Resting heart rate'), value: Math.round(rAvg) + ' bpm' };
  const parts = [L('Průměrné ' + (h.length ? 'HRV' : 'klidový tep') + ' za ' + rangeWords(range), 'Average ' + (h.length ? 'HRV' : 'resting heart rate') + ' over ' + rangeWords(range))
    + (h.length && r.length ? L(', klidový tep ' + Math.round(rAvg) + ' bpm', ', resting heart rate ' + Math.round(rAvg) + ' bpm') : '') + '.'];
  const states = [hrv?.latest && stateWords(hrv.latest) && 'HRV ' + stateWords(hrv.latest), restingHR?.latest && stateWords(restingHR.latest) && L('klidový tep ', 'resting heart rate ') + stateWords(restingHR.latest)].filter(Boolean);
  const hDate = hrv?.latest?.date, rDate = restingHR?.latest?.date, latest = [hDate, rDate].filter(Boolean).sort().at(-1);
  // One sentence only for one morning; else each value with its own day.
  const sameMorning = !hDate || !rDate || hDate === rDate;
  if (states.length && sameMorning) parts.push(L('Poslední ráno ', 'Latest morning ') + states.join(', ') + '.');
  else if (states.length) parts.push(L('Naposledy ', 'Latest: ') + [stateWords(hrv.latest) && 'HRV (' + dayText(hDate) + ') ' + stateWords(hrv.latest), stateWords(restingHR.latest) && L('klidový tep', 'resting heart rate') + ' (' + dayText(rDate) + ') ' + stateWords(restingHR.latest)].filter(Boolean).join(', ') + '.');
  // Weekly points (3 months and more) count weeks, not mornings.
  const mornings = new Set([...(hrv?.points || []), ...(restingHR?.points || [])].filter(p => num(p.value) > 0).map(p => p.date)).size;
  const hSource = sourceName(hrv?.sources?.at(-1)?.source), rSource = sourceName(restingHR?.source);
  const source = h.length && r.length && hSource && rSource && hSource !== rSource ? L(hSource + ' (HRV) a ' + rSource + ' (klidový tep)', hSource + ' (HRV) and ' + rSource + ' (resting heart rate)') : h.length ? hSource : rSource;
  if (!weekly) parts.push(L('Změřeno ' + mornings + ' z ' + DATA_RANGES[range] + ' rán.', mornings + ' of ' + DATA_RANGES[range] + ' mornings measured.'));
  return {
    intent: 'hrv_rhr', value: lead.value, label: lead.name,
    sentence: parts.join(' '),
    source: from(source, latest, date),
    open: { metric: h.length ? 'hrv' : 'restingHR', period: range }, why: whyOf('hrv_rhr')
  };
}

// ---- Training this week ----

const SPORT_WORDS = { ride: ['kolo', 'ride'], run: ['běh', 'run'], swim: ['plavání', 'swim'], strength: ['posilovna', 'gym'], walk: ['chůze', 'walk'] };
const workouts = n => L(n + (n === 1 ? ' trénink' : n >= 2 && n <= 4 ? ' tréninky' : ' tréninků'), n + (n === 1 ? ' workout' : ' workouts'));

// training: /app/api/training, the week Monday to Sunday as Training shows it.
export function trainingWeekAnswer({ training, date }) {
  const done = (training?.sessions || []).filter(s => s.status === 'done' && s.date <= date && s.sport !== 'walk');
  if (!done.length) return { intent: 'training_week', empty: true, value: '0 min', sentence: L('Tento týden zatím žádný trénink.', 'No workouts this week yet.'), source: from(null, date, date), open: null, why: null };
  const minutes = done.reduce((a, s) => a + (num(s.minutes) || 0), 0), by = new Map();
  for (const s of done) by.set(s.sport, (by.get(s.sport) || 0) + (num(s.minutes) || 0));
  const split = [...by].filter(([, m]) => m > 0).sort((a, b) => b[1] - a[1]).map(([sport, m]) => (SPORT_WORDS[sport] ? L(...SPORT_WORDS[sport]) : L('ostatní', 'other')) + ' ' + hm(m));
  return {
    intent: 'training_week', value: hm(minutes),
    sentence: L(workouts(done.length) + ' od pondělí', workouts(done.length) + ' since Monday') + (split.length > 1 ? ': ' + split.join(', ') : '') + '.',
    source: from(null, date, date), open: null, why: whyOf('training_week')
  };
}

// ---- Plan compliance this week ----

// A planned session done as planned ("good"), done differently ("off"),
// missed, or still ahead; sessions done outside the plan are not the plan's.
export function planComplianceAnswer({ training, date }) {
  const list = training?.sessions || [];
  const good = list.filter(s => s.status === 'done' && s.adherence === 'good').length;
  const off = list.filter(s => s.status === 'done' && s.adherence === 'off').length;
  const missed = list.filter(s => s.status === 'missed').length, ahead = list.filter(s => s.status === 'planned').length;
  const due = good + off + missed;
  if (!due && !ahead) return { intent: 'plan_compliance', empty: true, value: null, sentence: L('Na tento týden nemáš naplánovaný žádný trénink.', 'You have no workouts planned this week.'), source: null, open: null, why: null };
  const parts = [good && L(good + ' podle plánu', good + ' as planned'), off && L(off + ' jinak než plán', off + ' done differently'), missed && L(missed + ' vynecháno', missed + ' missed'), ahead && L(ahead + ' ještě před tebou', ahead + ' still ahead')].filter(Boolean);
  return {
    intent: 'plan_compliance', value: L((good + off) + ' z ' + (due + ahead), (good + off) + ' of ' + (due + ahead)),
    sentence: L('Naplánované tréninky tohoto týdne: ', 'Planned workouts this week: ') + parts.join(', ') + '.',
    source: from(null, date, date), open: null, why: whyOf('plan_compliance')
  };
}

// ---- Weight ----

// weight: /app/api/health's (latest, its date, the 7-day average and its change against a month ago).
export function weightAnswer({ weight, date, imperial = isImperial() }) {
  if (!(num(weight?.latest) > 0)) return empty('weight');
  const unit = imperial ? ' lb' : ' kg', k = imperial ? 1 / 0.45359237 : 1, w = v => decimal(v * k) + unit;
  const parts = [];
  if (num(weight.average) > 0) parts.push(L('Průměr za 7 dní ', '7-day average ') + w(weight.average));
  const change = num(weight.change);
  if (change != null) parts.push(Math.abs(change * k) < 0.05 ? L('stejně jako před měsícem', 'the same as a month ago') : L('o ' + w(Math.abs(change)) + (change > 0 ? ' víc' : ' méně') + ' než před měsícem', w(Math.abs(change)) + (change > 0 ? ' more' : ' less') + ' than a month ago'));
  const said = parts.join(', ');
  return {
    intent: 'weight', value: w(weight.latest),
    sentence: (said ? said.charAt(0).toUpperCase() + said.slice(1) + '. ' : '') + L('Poslední vážení ' + dayText(weight.date || date), 'Last weigh-in ' + dayText(weight.date || date) + '.'),
    source: from(null, weight.date, date),
    open: { route: 'weight' }, why: whyOf('weight')
  };
}

// ---- Next workout ----

const WEEKDAYS = [['v neděli', 'on Sunday'], ['v pondělí', 'on Monday'], ['v úterý', 'on Tuesday'], ['ve středu', 'on Wednesday'], ['ve čtvrtek', 'on Thursday'], ['v pátek', 'on Friday'], ['v sobotu', 'on Saturday']];
const whenText = (d, today) => d === today ? L('Dnes', 'Today') : d === shift(today, 1) ? L('Zítra', 'Tomorrow') : (s => s.charAt(0).toUpperCase() + s.slice(1))(L(...WEEKDAYS[new Date(d + 'T12:00:00Z').getUTCDay()]));

// training: /app/api/training's next (today's first workout still to do, else the first planned day after).
export function nextWorkoutAnswer({ training, date }) {
  const n = training?.next;
  if (!n?.date) return { intent: 'next_workout', empty: true, value: null, sentence: L('Další trénink zatím nemáš naplánovaný.', 'You have no next workout planned yet.'), source: null, open: null, why: null };
  const far = n.date > shift(date, 6);
  const when = whenText(n.date, date) + (far ? ' ' + dayText(n.date) : '') + (n.time && n.time !== '00:00' ? (L(' v ', ' at ') + n.time) : '');
  const sport = SPORT_WORDS[n.sport] ? L(...SPORT_WORDS[n.sport]) : null;
  const title = String(n.title || '').trim();
  return {
    intent: 'next_workout', value: when,
    sentence: [title || sport, num(n.minutes) > 0 ? hm(n.minutes) : null].filter(Boolean).join(', ') + '.',
    source: from(null, date, date), open: null, why: whyOf('next_workout')
  };
}

// ---- The route's work ----

// load: the app API reads of entrypoint.js (each returns {} when it fails).
export async function dataAnswer({ intent, range = '30d', date, load }) {
  if (!DATA_INTENTS.includes(intent)) return null;
  const r = RANGED.includes(intent) && DATA_RANGES[range] ? range : '30d';
  if (intent === 'sleep_avg') {
    const days = DATA_RANGES[r], sleep = await load.sleep(shift(date, -2 * days), shift(date, 1));
    return sleepAverageAnswer({ sessions: sleep?.sessions || [], date, range: r });
  }
  if (intent === 'hrv_rhr') {
    const [hrv, restingHR] = await Promise.all([load.series('hrv', r), load.series('restingHR', r)]);
    return hrvRhrAnswer({ hrv, restingHR, date, range: r });
  }
  if (intent === 'weight') return weightAnswer({ weight: (await load.health())?.weight, date });
  const training = await load.training();
  // A day of the week did not load: no count of workouts from the rest.
  if (training?.degraded) throw new Error('training loaded only in part');
  if (intent === 'training_week') return trainingWeekAnswer({ training, date });
  if (intent === 'plan_compliance') return planComplianceAnswer({ training, date });
  return nextWorkoutAnswer({ training, date });
}

// What the chat keeps of it: the coach reads it later as the answer it was.
export function dataAnswerText(card) {
  if (!card) return '';
  return [L('Z tvých dat', 'From your data') + (card.value ? ': ' + (card.label ? card.label + ' ' : '') + card.value + '.' : '.'), card.sentence, card.source ? card.source + '.' : ''].filter(Boolean).join(' ');
}

export const dataRange = (intent, range) => (RANGED.includes(intent) && DATA_RANGES[range] ? range : '30d');
