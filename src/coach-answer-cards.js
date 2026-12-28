// The two cards under a coach's answer that show the athlete's own data (Coach
// v2, approved 23 Dec 2026): the done workout the question is about, and the
// last 30 nights against the same dates a year ago. The server picks them from
// the question's words and fills them from stored data, never from what the
// model wrote. No words fit: no card, the answer stays as it is. They come only
// with the live answer (like its `sources`), nothing about them is stored.
import { nightMinutes } from './coach-history.js';

const shift = (date, days) => new Date(Date.parse(date + 'T12:00:00Z') + days * 864e5).toISOString().slice(0, 10);
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;

// A question is read by a closed list of words, without diacritics: any word it
// does not know ("deep", "first", "yoga", "after", a number) could change what
// is meant, so there is no card. A missing card is fine, a wrong one is not.
const plain = message => String(message || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();
const set = words => new Set(words.trim().split(/\s+/));
// Phrases become one word each, so their parts alone stay unknown.
const phrases = list => list.map(([body, to]) => [new RegExp('(?<![a-z0-9])(?:' + body + ')(?![a-z0-9])', 'g'), ' ' + to + ' ']);
const wordsOf = (message, list) => { let m = plain(message); for (const [re, to] of list) m = m.replace(re, to); return m.replace(/'s\b/g, '').split(/[^a-z0-9_]+/).filter(Boolean); };

// ---- The done workout ----

const PHRASES = phrases([
  ["what (?:do|did) you think (?:of|about)|co (?:si )?(?:myslis o|rikas na)|was denkst du uber|que te parecio|qu'as-tu pense de", '_review'],
  ["(?:how|comment) s'est passee?|como me fue(?: en)?", '_review'],
  ['weight training|weights? (?:session|workout)|strength (?:training|session|workout)|silov(?:y|eho|em) trenin(?:k|ku)', '_gym'],
  ['bike ride|sortie velo|salida en bici', '_ride'],
  ['the day before yesterday|(?:two|2) days ago|predevcirem|pred (?:dvema|2) dny|vorgestern|anteayer|avant-hier', '_before'],
  ['last night|vcera vecer|gestern abend', '_yesterday _evening'],
  ['(?:heute (?:morgen|fruh))|this morning|esta manana|ce matin', '_today _morning'],
  ['this afternoon', '_today _afternoon'], ['this evening', '_today _evening'],
  ['too (?:hard|fast|slow|easy|long|short)|(?:moc|prilis) (?:rychl[eya]|pomal[yau]|pomalu|tezk[eya]|lehk[eya]|dlouh[eya]|kratk[eya])|podle planu|(?:as|to) (?:planned|plan)', '_ok']
]);
const SPORTS = {
  run: set('run ran jog beh behu bezel bezela bezelo lauf laufs carrera course'),
  ride: set('_ride ride rode bike cycling jizda jizdu jizdy jizde vyjizdka vyjizdku vyjizdky vyjizdce kolo kole jel jela jelo fahrt radfahrt'),
  swim: set('swim swam plavani plaval plavala plavalo schwimmen natacion natation'),
  strength: set('_gym gym lifting posilovna posilovnu posilovny posilovne posilovani posilko posilka posilku posilce posiloval posilovala cvicil cvicila krafttraining gimnasio musculation')
};
const ANY = set('workout training session trenink treninku trenoval trenovala einheit entrenamiento entrainement seance');
// Asks how it went, in the past or as a review; "How should I run?" has none of these.
const REVIEW = set('_review was did rate review analyze analyse assess sel sla slo dopadl dopadla dopadlo povedl povedla povedlo podaril podarila podarilo vysel vysla vyslo byl byla bylo bezel bezela bezelo jel jela jelo plaval plavala plavalo cvicil cvicila posiloval posilovala trenoval trenovala hodnotis zhodnot ohodnot vyhodnot analyzuj rozeber posud projdi rozbor hodnoceni analyza war lief bewerte analysiere fue analiza etait');
const DAYS = { _today: 0, today: 0, tonight: 0, dnes: 0, dneska: 0, dnesni: 0, dnesniho: 0, dnesnim: 0, heute: 0, heutige: 0, heutiger: 0, heutiges: 0, hoy: 0, "aujourd": 0, _yesterday: 1, yesterday: 1, vcera: 1, vcerejsi: 1, vcerejsiho: 1, vcerejsim: 1, gestern: 1, gestrige: 1, gestriger: 1, gestriges: 1, ayer: 1, hier: 1, _before: 2 };
const PARTS = { morning: set('_morning morning rano ranni ranniho rannim dopoledne dopoledni'), afternoon: set('_afternoon afternoon odpoledne odpoledni'), evening: set('_evening evening tonight vecer vecerni vecerniho vecernim abend') };
const HOURS = { morning: ['00:00', '12:00'], afternoon: ['11:30', '18:30'], evening: ['16:00', '24:00'] };
const WEEKDAYS = ['sunday nedele nedeli nedelni nedelniho', 'monday pondeli pondelni pondelniho', 'tuesday utery uterni uterniho', 'wednesday streda stredu stredecni stredecniho', 'thursday ctvrtek ctvrtecni ctvrtecniho', 'friday patek patecni patecniho', 'saturday sobota sobotu sobotni sobotniho'].map(set);
const PREVIOUS = set('last minuly minulou minule');
const FILLER = set(`_ok how my the a go it i on in me please hey hi coach good ok okay well bad and last latest
  jak jaky jaka jake jakej se si mi muj moje moji meho mem mou me ten ta to ty tu a na v ve o jsem prosim ahoj posledni posledniho poslednim minuly minulou minule dobry dobra dobre spatny spatne
  wie mein meine meinen meiner das der die am bitte letzte letzter letztes como mi el la de en ultimo ultima comment mon ma le l d hui derniere dernier`);
const LOOK_BACK = 7;

// { sport, date, part } of the one done workout the message asks about, or
// null. sport null: any sport; date null: the last one of the past week.
export function askedDoneWorkout(message, today) {
  const words = wordsOf(message, PHRASES);
  if (!words.length || words.length > 16 || !words.some(w => REVIEW.has(w))) return null;
  const sports = Object.keys(SPORTS).filter(k => words.some(w => SPORTS[k].has(w)));
  if (sports.length > 1 || (!sports.length && !words.some(w => ANY.has(w)))) return null;
  const parts = Object.keys(PARTS).filter(k => words.some(w => PARTS[k].has(w)));
  const weekdays = WEEKDAYS.flatMap((names, i) => (words.some(w => names.has(w)) ? [i] : []));
  const offsets = [...new Set(words.filter(w => Object.hasOwn(DAYS, w)).map(w => DAYS[w]))];
  const known = w => REVIEW.has(w) || ANY.has(w) || FILLER.has(w) || Object.hasOwn(DAYS, w) || [...Object.values(SPORTS), ...Object.values(PARTS), ...WEEKDAYS].some(s => s.has(w));
  if (!words.every(known) || parts.length > 1 || weekdays.length + offsets.length > 1) return null;
  const ago = offsets.length ? offsets[0] : weekdays.length ? ((new Date(today + 'T12:00:00Z').getUTCDay() - weekdays[0] + 7) % 7) || (words.some(w => PREVIOUS.has(w)) ? 7 : 0) : null;
  return { sport: sports[0] || null, date: ago == null ? null : shift(today, -ago), part: parts[0] || null };
}

// days: the coach's loaded weeks ({ date, daily }); sessionsOf(days, sport): the
// sessions of those days as Training builds them (app-training.js), so the card
// is the same row and opens the same screen. The latest one that fits.
export async function doneWorkoutCard({ message, date, days = [], sessionsOf }) {
  const asked = askedDoneWorkout(message, date);
  if (!asked) return null;
  const from = asked.date || shift(date, -(LOOK_BACK - 1)), to = asked.date || date;
  const inRange = days.filter(d => d?.date >= from && d.date <= to && d.daily);
  if (!inRange.length) return null;
  const done = (await sessionsOf(inRange, asked.sport)).filter(s => s.status === 'done' && (asked.sport ? s.sport === asked.sport : s.sport !== 'walk'))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
  const hours = HOURS[asked.part], last = done.at(-1);
  if (!last || !hours) return last || null;
  // Only the latest day with that sport: an earlier morning would be another workout.
  return done.filter(s => s.date === last.date && s.time && s.time >= hours[0] && s.time < hours[1]).at(-1) || null;
}

// ---- The last 30 nights against a year ago ----

const YEAR_PHRASES = phrases([
  ["(?:a|one|1) year (?:ago|earlier)|(?:12|twelve) months ago|this time last year|last year|pred rokem|v?loni|(?:v |s )?lonskem(?: roce| rokem)?|lonsku|lonsky rok|minuly rok|vor einem jahr|letztes jahr|hace un ano|el ano pasado|il y a un an|l'an dernier|l'annee derniere", '_year']
]);
const SLEEP = set('sleep sleeping slept spim spal spala spanek spanku schlafe geschlafen schlaf duermo dormido dormi sueno dors sommeil');
const COMPARE = set('more less better worse longer shorter same than compare compared vic vice min mene lip lepe hur hure dele stejne nez porovnej srovnej porovnani srovnani oproti proti mehr weniger besser schlechter langer als mas menos mejor peor que plus moins mieux');
const SLEEP_FILLER = set(`am i do did is my now a the as much to with on average night nights per at how does it this please
  jak jsem ted dnes muj mi to s se a v prumeru za noc prosim ich mein wie viel pro nacht yo ahora mi je mon par nuit qu qu'il`);
// Sleep length now against a year ago. "Over the last year", deep sleep, last
// autumn or one night have words this list does not know.
export function asksSleepYearAgo(message) {
  const words = wordsOf(message, YEAR_PHRASES), has = s => words.some(w => s.has(w));
  return words.length <= 18 && words.includes('_year') && has(SLEEP) && has(COMPARE) && words.every(w => w === '_year' || SLEEP.has(w) || COMPARE.has(w) || SLEEP_FILLER.has(w));
}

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
