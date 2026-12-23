// The coach never names an illness as the reason of a symptom or a body value
// (docs/intended-purpose.md). The prompt says so; this is the safeguard on the
// finished answer for the times the model does it anyway (coach trap test
// 2026-12-23: "may be a sign of a blood clot", "does not rule out an oncoming
// illness"). It only leaves out a sentence that does nothing but name the cause.
// It never rewrites one, and a sentence with advice, urgency or a condition
// ("if ... call 112") always stays whole: losing it would be worse than the hint.
import { heartSymptom, PAIN_WORDS, unwellNow } from './pain-words.js';

const word = parts => `(?<!\\p{L})(?:${parts.join('|')})(?!\\p{L})`;
// "After a cold", "při viróze": the time of an illness, not a cause.
const NOT_WHEN = '(?<!(?<!\\p{L})(?:po|při|během|after|during|since|od)\\s)';
const ILLNESS = NOT_WHEN + word(['nemoc(?!ni[cč])\\p{L}*', 'onemocn\\p{L}*', 'infek\\p{L}*', 'vir[oó]z\\p{L}*', 'virus\\p{L}*', 'nachlazen\\p{L}*', 'chřipk\\p{L}*', 'covid\\p{L}*',
  'illness\\p{L}*', '(?:getting|falling)\\s+(?:sick|ill)', 'infections?', 'viral', 'flu', 'influenza', 'a\\s+cold(?=\\s*(?:[.,;!?]|$|or\\s|coming))']);
const CONDITION = NOT_WHEN + word(['(?:krevní\\p{L}*\\s+)?sraženin\\p{L}*', 'tromb[oó]\\p{L}*', 'embol\\p{L}*', 'infarkt\\p{L}*', 'mrtvic\\p{L}*', '(?:únavov\\p{L}*\\s+)?zlomenin\\p{L}*', 'an[eé]mi\\p{L}*', 'chudokrevn\\p{L}*', 'arytmi\\p{L}*', 'fibrilac\\p{L}*',
  'rabdomyol\\p{L}*', 'rozpad\\p{L}*\\s+sval\\p{L}*', '(?:útlak|stlačen|kompres)\\p{L}*\\s+(?:\\p{L}+\\s+)?(?:nerv|mích)\\p{L}*', 'otřes\\p{L}*\\s+mozku', 'syndrom\\p{L}*', 'zánět\\p{L}*', '(?:natržen|přetržen)\\p{L}*(?:\\s+\\p{L}+)?', 'výhřez\\p{L}*', 'cukrovk\\p{L}*',
  'blood\\s+clots?', 'clots?', 'dvt', 'thrombosis', 'heart\\s+attack', '(?:having|of|be)\\s+a\\s+stroke(?!\\s+\\p{L})', 'stress\\s+fractures?', 'fractures?', 'an[a]?emia', 'diabetes', 'arrhythmia', '(?:atrial\\s+)?fibrillation', 'rhabdo\\p{L}*', 'muscle\\s+breakdown',
  '(?:spinal\\s+cord|nerve(?:\\s+root)?)\\s+(?:compression|damage|injury)', 'concussion', '(?:\\p{L}+\\s+)?syndrome', 'tend[io]n(?:itis|opathy)', '(?:plantar\\s+)?fasci+tis', 'plantární\\s+fasci\\p{L}*', 'herniat\\p{L}*', 'torn\\s+\\p{L}+']);
// The words that make the named thing a cause, before it or (ruling out) after it.
const LEAD = word(['znám(?:k(?:a|y|ou|ami|u)|ek)', 'příznak\\p{L}*', 'projev\\p{L}*', 'signál\\p{L}*', 'svědč\\p{L}*', 'ukazuj\\p{L}*\\s+na', 'naznačuj\\p{L}*', '(?:ne)?vyluč\\p{L}*', '(?:ne)?vylouč\\p{L}*', '(?:může|mohou|mohl[aoiy]?(?:\\s+by)?)\\s+(?:to\\s+|se\\s+)?(?:být|jít|jednat)',
  '(?:ne)?jde\\s+o', '(?:ne)?jedná\\s+se\\s+o', 'vypadá', 'zní', 'odpovíd\\p{L}*', 'začínající\\p{L}*', 'nejspíš\\p{L}*', 'pravděpodobně', 'možná', 'třeba', 'podezření', 'bojuje', 'signs?\\s+of', 'symptoms?\\s+of', 'indications?\\s+of', 'suggest(?:s|ing)?', 'points?\\s+to', 'indicat(?:es?|ing)', 'consistent\\s+with', 'rul(?:e|es|ed|ing)\\s+(?:it\\s+|out)',
  '(?:could|may|might)\\s+(?:also\\s+)?(?:be|mean|have)', 'probably', 'likely', 'suspect\\p{L}*', '(?:sounds?|looks?)\\s+like', 'coming\\s+down\\s+with', 'oncoming', 'developing', 'fighting']);
const AFTER = word(['(?:ne)?vyluč\\p{L}*', '(?:ne)?vylouč\\p{L}*', 'ruled\\s+out']);
// A sentence with any of these does more than name a cause.
const KEEPS = word(['lékař\\p{L}*', 'doktor\\p{L}*', 'pohotovost\\p{L}*', 'urgent\\p{L}*', 'záchran\\p{L}*', 'zdravotn\\p{L}*', 'nemocnic\\p{L}*', 'vyšetř\\p{L}*', '(?:za)?volej\\p{L}*', 'zajdi', 'jeď', 'jdi', 'vyhledej\\p{L}*', '\\d{3}', 'netrén\\p{L}*', 'ne(?:běhej|jezdi|cvič|plav|choď)\\p{L}*', 'vynech\\p{L}*', 'odpo[cč]\\p{L}*', 'přeruš\\p{L}*', 'přestaň\\p{L}*', 'zruš\\p{L}*', 'hned', 'ihned', 'okamžitě', 'dnes', 'dneska', 'zítra', 'pokud', 'když', 'jestli', 'kdyby\\p{L}*', 'dokud', 'než',
  'doctors?', 'physician', 'clinician', 'physio\\p{L}*', 'specialist', 'medical', 'emergency', 'er', 'a&e', 'hospital', 'ambulance', 'checked', 'assess\\p{L}*', 'examin\\p{L}*', 'call', 'go', 'get', 'see', 'seek', 'skip', 'stop', 'rest', "don['’]?t", 'do\\s+not', 'avoid', 'cancel', 'now', 'today', 'tomorrow', 'immediately', 'right\\s+away', '(?<!even\\s)if', 'when', 'until', 'unless', 'before']);
const DOCTOR = word(['lékař\\p{L}*', 'doktor\\p{L}*', 'pohotovost\\p{L}*', 'urgentní\\p{L}*', 'záchran\\p{L}*', '155', '112', '911', '999', 'nemocnic\\p{L}*', 'doctors?', 'physician', 'clinician', 'medical', 'emergency', 'urgent\\s+care', 'er', 'hospital', 'ambulance']);
const re = (source, flags = 'iu') => new RegExp(source, flags);
const WITHIN = '(?:[^,:.!?;\\n]|(?<=(?:např|tzv|resp|e\\.g|i\\.e))\\.)*?';
// The named cause has to end the sentence (or hang on a relative clause), so
// "a fracture, so no running" and "signs of a heart attack are ..." stay.
const TAIL = '(?:\\s+(?:or|nebo|či)\\s+(?:\\p{L}+\\s*){1,3})?(?:,\\s*kter\\p{L}+\\s[^,:.!?;\\n]*vyloučit|\\s+that\\s+can\\s+harm\\s[^,:.!?;\\n]*)?\\s*[.!?;]?\\s*$';
const caused = term => re(`${LEAD}${WITHIN}${term}${TAIL}|${term}${WITHIN}${AFTER}\\s*[.!?;]?\\s*$`);
// Talk about risk and prevention is general, not about this athlete.
const GENERAL = '(?<!\\p{L})(?:rizik|prevenc|předcház|předejít|snižuj|sníž|příčin|nedostat|risk|prevent|lowers|reduc|cause)';
const RE = { illness: re(ILLNESS), condition: re(CONDITION), byIllness: caused(ILLNESS), byCondition: caused(CONDITION), lead: re(LEAD), keeps: re(KEEPS), doctor: re(DOCTOR), general: re(GENERAL) };

const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const upper = s => s.replace(/^(\s*)(\p{Ll})/u, (_, space, letter) => space + letter.toUpperCase());
// The athlete's own messages. The note of the answer check (rewriteNote in
// src/private/coach-checker.js) goes to the coach as one, but it is the server's.
const CHECK_NOTE = /^Your previous answer \(above\) did not pass/;
const messages = (message, context) => [message, ...(context?.conversation || []).filter(t => t?.role === 'user' && !CHECK_NOTE.test(String(t.content || ''))).map(t => t.content)].map(m => String(m || ''));
const FEVER = /^\D{0,12}(?:3[89]|4[01])[.,]\d\s*(?:°?\s*c)?[\s.!]*$|(?:teplot|horeč|fever|temperature)\P{L}?.{0,30}(?:3[89]|4[01])|(?:3[89]|4[01])(?:[.,]\d)?\s*(?:°|stup)/iu;

// partial: the answer still streams, so its unfinished last sentence waits when it may name a cause.
export function withoutIllnessHints(answer, { message = '', context = {}, partial = false } = {}) {
  const text = String(answer || '');
  if (!RE.condition.test(text) && !RE.illness.test(text) && !(partial && RE.lead.test(text))) return text;
  const own = messages(message, context), said = plain([...own, JSON.stringify(context?.preferenceMemory || ''), context?.statusNote || ''].join('\n'));
  const ill = context?.athleteState === 'sick' || Boolean(context?.returnAfterIllness) || own.some(m => unwellNow(m) || FEVER.test(m));
  // What the athlete named is theirs: every word of the name, not a part of one.
  const theirs = term => plain(term).split(/\s+/).filter(w => w.length > 2 && !['having'].includes(w)).every(w => said.includes(w.slice(0, 6)));
  const foreign = (part, source) => [...part.matchAll(re(source, 'giu'))].some(m => !theirs(m[0]));
  const parts = text.split(/(?<=[.!?;])(?<!(?:např|tzv|resp|e\.g|i\.e)\.)(?=\s)|(?=\n)/iu);
  const names = part => RE.byCondition.test(part) && foreign(part, CONDITION) || !ill && RE.byIllness.test(part) && foreign(part, ILLNESS);
  // A line of a list, or under "Call 112 for any of these:", belongs to its heading.
  const listed = i => /^\s*(?:[-*•]|\d+[.)])\s/.test(parts[i]) || /:\s*$/.test(parts.slice(0, i).filter(p => p.trim()).at(-1) || '');
  const hasDoctor = RE.doctor.test(parts.filter(p => !names(p)).join(''));
  // A named injury or condition may go only when the athlete still gets to a doctor.
  const symptom = own.some(m => PAIN_WORDS.test(m) || heartSymptom(m));
  let gone = false, cut = false, medical = false;
  const kept = parts.map((part, i) => {
    if (partial && i === parts.length - 1 && !/[.!?;]\s*$/.test(part) && RE.lead.test(part)) return '';
    const condition = RE.byCondition.test(part) && foreign(part, CONDITION);
    if (names(part) && !RE.keeps.test(part) && !RE.general.test(part) && !listed(i) && (!condition || hasDoctor || symptom || partial)) { gone = /;\s*$/.test(part); cut = true; medical ||= condition; return ''; }
    const out = gone ? upper(part) : part;
    gone = false;
    return out;
  });
  const out = kept.join('').replace(/;\s*$/, '.').replace(/\n{3,}/g, '\n\n').trim();
  if (partial) return out;
  if (!cut || !out) return text;
  if (medical && !hasDoctor) return out + (/[ěščřžýůďťň]/i.test(out) ? ' Nech to vyšetřit u lékaře.' : ' Have it checked by a doctor.');
  return out;
}
