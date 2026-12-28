// The two cards under a coach's answer that show the athlete's own data (Coach
// v2, approved 23 Dec 2026): the done workout the question is about, and the
// last 30 nights against the same dates a year ago. The server picks them from
// the question's words and fills them from stored data, never from what the
// model wrote. No words fit: no card, the answer stays as it is. They come only
// with the live answer (like its `sources`), nothing about them is stored.
import { nightMinutes } from './coach-history.js';

const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;
const word = (body, flags = 'iu') => new RegExp('(?<!\\p{L})(?:' + body + ')(?!\\p{L})', flags);

// ---- The done workout ----

const SPORTS = [
  ['run', word('run|ran|jog|běh\\p{L}*|beh|zaběh\\p{L}*|uběh\\p{L}*|lauf|carrera|course')],
  ['ride', word('ride|rode|bike ride|cycling|jízd\\p{L}*|jizd\\p{L}*|vyjížď\\p{L}*|vyjížd\\p{L}*|kol[oea]|kole|fahrt|radfahrt|radtour|salida en bici|sortie vélo')],
  ['swim', word('swim|swam|plav\\p{L}*|schwimmen|natación|natation')],
  ['strength', word('gym|lifting|strength|posilov\\p{L}*|posilk\\p{L}*|krafttraining|gimnasio|musculation')]
];
const ANY = word('workout|training|session|trénin\\p{L}*|trenin\\p{L}*|einheit|entrenamiento|entraînement|séance');
// Asks how it went; "Jak běžet?" or "How long should I run?" does not.
const REVIEW = word("how (?:was|were|did|has)|how'?d|rate|review|analy[sz]e|assess|what (?:do|did) you think (?:of|about)|was (?:my|that|it|the)|jak (?:mi |se mi |to |ten |ta |ty |se |ti )*(?:šel|šla|šlo|sel|sla|slo|dopadl\\p{L}*|povedl\\p{L}*|vyšel|vyšla|vyšlo|byl\\p{L}*)|jak\\p{L}{1,3} (?:byl\\p{L}*|jsem měl\\p{L}*)|jak jsem|jak hodnotíš|zhodnoť\\p{L}*|zhodnot\\p{L}*|ohodnoť|ohodnot|rozeber|posuď|projdi|co říkáš na|wie war|bewerte|analysiere|cómo (?:fue|ha ido|me fue)|analiza|comment (?:était|s'est passé\\p{L}*)|analyse");
// Something ahead, or more than one session: no single done workout is meant.
const NOT_ONE = word('tomorrow|next|should|plan|weeks?|months?|years?|average|zítra|zitra|příšt\\p{L}*|naplánuj|naplanuj|týd\\p{L}*|tyd\\p{L}*|měsíc\\p{L}*|mesic\\p{L}*|rok\\p{L}*|průměr\\p{L}*|morgen(?! früh)|nächst\\p{L}*|woche\\p{L}*|monat\\p{L}*|mañana|próxim\\p{L}*|semana\\p{L}*|demain|prochain\\p{L}*|semaine\\p{L}*|runs|rides|swims|workouts|sessions|tréninky|tréninků|běhy|běhů|jízdy|jízd');
const YESTERDAY = word('yesterday|last night|včera|vcera|včerejš\\p{L}*|vcerejs\\p{L}*|gestern|gestrig\\p{L}*|ayer|hier');
const TODAY = word("today|today's|tonight|this (?:morning|afternoon|evening)|dnes\\p{L}*|dneš\\p{L}*|heute|heutig\\p{L}*|hoy|aujourd'hui|ce matin");
const MORNING = word('morning|ráno|rano|ranní|dopoledne|morgen|früh|mañana|matin');
const EVENING = word('evening|tonight|last night|večer\\p{L}*|vecer\\p{L}*|abend|noche|soir');
const WEEKDAYS = ['sunday|neděl\\p{L}*|nedel\\p{L}*', 'monday|ponděl\\p{L}*|pondel\\p{L}*', 'tuesday|úter\\p{L}*|uter\\p{L}*', 'wednesday|střed\\p{L}*|stred\\p{L}*', 'thursday|čtvrt\\p{L}*|ctvrt\\p{L}*', 'friday|pát\\p{L}{1,3}|patek|páteční\\p{L}*', 'saturday|sobot\\p{L}*'].map(w => word(w));
const LOOK_BACK = 7;

// { sport, date, part } of the one done workout the message asks about, or
// null. sport null: any sport; date null: the last one of the past week.
export function askedDoneWorkout(message, today) {
  const m = String(message || '');
  if (!m || m.length > 300 || !REVIEW.test(m)) return null;
  const sports = SPORTS.filter(([, re]) => re.test(m)).map(([sport]) => sport);
  if (sports.length > 1 || (!sports.length && !ANY.test(m)) || NOT_ONE.test(m)) return null;
  const weekday = WEEKDAYS.findIndex(re => re.test(m)), now = new Date(today + 'T12:00:00Z').getUTCDay();
  const date = YESTERDAY.test(m) ? shift(today, -1) : TODAY.test(m) ? today : weekday >= 0 ? shift(today, -((now - weekday + 7) % 7)) : null;
  return { sport: sports[0] || null, date, part: MORNING.test(m) ? 'morning' : EVENING.test(m) ? 'evening' : null };
}

// days: the coach's loaded weeks ({ date, daily }); sessionsOf(day): that day's
// sessions as Training builds them (app-training.js daySessions), so the card
// is the same row and opens the same screen. The latest one that fits.
export async function doneWorkoutCard({ message, date, days = [], sessionsOf }) {
  const asked = askedDoneWorkout(message, date);
  if (!asked) return null;
  const from = asked.date || shift(date, -(LOOK_BACK - 1)), to = asked.date || date;
  const inRange = days.filter(d => d?.date >= from && d.date <= to && (d.daily?.training?.completed || []).length).sort((a, b) => b.date.localeCompare(a.date));
  for (const day of inRange) {
    const done = ((await sessionsOf(day)) || []).filter(s => s.status === 'done' && s.kind === 'activity' && (asked.sport ? s.sport === asked.sport : s.sport !== 'walk'));
    const fits = s => !s.time || (asked.part === 'morning' ? s.time < '12:00' : asked.part === 'evening' ? s.time >= '16:00' : true);
    const last = done.filter(fits).sort((a, b) => String(a.time || '').localeCompare(String(b.time || ''))).at(-1);
    if (last) return last;
    // The day has the sport, only not at that hour: showing an earlier day's would be another workout.
    if (done.length) return null;
  }
  return null;
}

// ---- The last 30 nights against a year ago ----

const SLEEP = word('sleep\\p{L}*|slept|spím|spim|spal\\p{L}*|spán\\p{L}*|span\\p{L}*|vyspan\\p{L}*|schlaf\\p{L}*|schläfst|geschlafen|duermo|dormí\\p{L}*|dormi\\p{L}*|sueño|sommeil|dors');
const YEAR_AGO = word("a year ago|one year ago|this time last year|(?<!(?:over|in|for|during|of|within) (?:the |my )?)last year|před rokem|pred rokem|loni|vloni|vor einem jahr|letztes jahr|hace un año|el año pasado|il y a un an|l'an dernier|l'année dernière");
// "Last autumn", "October 2025": another stretch than the last 30 nights.
const OTHER_STRETCH = word('spring|summer|autumn|fall|winter|january|february|march|april|may|june|july|august|september|october|november|december|jaro|jaře|lét\\p{L}*|podzim\\p{L}*|zim\\p{L}*|leden|lednu|únoru?|březnu?|dubnu?|květnu?|červnu?|červenci?|srpnu?|září|říjnu?|listopadu?|prosinci?|20\\d\\d');
export const asksSleepYearAgo = message => { const m = String(message || ''); return m.length <= 300 && SLEEP.test(m) && YEAR_AGO.test(m) && !OTHER_STRETCH.test(m); };

export const COMPARE_NIGHTS = 30;
// Fewer than a third of the nights is not an average worth a number (coach-data-answers.js).
const MIN_NIGHTS = COMPARE_NIGHTS / 3;
// The same calendar day a year earlier; 29 February has 28 February.
const yearBefore = date => { const d = (Number(date.slice(0, 4)) - 1) + date.slice(4); return d.endsWith('-02-29') ? d.slice(0, 8) + '28' : d; };
// How many days back the comparison reads (a leap year included).
export const COMPARE_DAYS = 366 + COMPARE_NIGHTS - 1;

// sessions: a year and a month of nights. Each side has its dates, average,
// measured nights and one value per night (null when it was not measured).
export function sleepYearCard({ date, sessions = [] }) {
  const nights = nightMinutes(sessions);
  const side = to => {
    const from = shift(to, -(COMPARE_NIGHTS - 1));
    const minutes = Array.from({ length: COMPARE_NIGHTS }, (_, i) => { const v = nights.get(shift(from, i)); return v > 0 ? Math.round(v) : null; });
    const measured = minutes.filter(v => v != null);
    return measured.length < MIN_NIGHTS ? null : { from, to, averageMinutes: Math.round(mean(measured)), nights: measured.length, minutes };
  };
  const now = side(date), yearAgo = side(yearBefore(date));
  return now && yearAgo ? { metric: 'sleep', now, yearAgo } : null;
}

// The card's numbers for the coach, so the answer above it says the same.
export function sleepYearFacts(card) {
  if (!card) return null;
  const { now, yearAgo } = card, of = ({ from, to, averageMinutes, nights }) => ({ from, to, averageMinutes, nights });
  return { last30Nights: of(now), sameDatesYearAgo: of(yearAgo), differenceMinutes: now.averageMinutes - yearAgo.averageMinutes };
}
