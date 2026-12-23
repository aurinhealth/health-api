// The five gaps the coach test of 2026-12-23 left open: where things are in the app, a change without its card,
// the 48-hour reason in every answer, abbreviations and training during a fast of several days.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withLang } from '../src/lang.js';
import { coachChatInstructionParts, safetyNote } from '../src/coach-assistant.js';
import { actionInstructions, validateCoachActions } from '../src/coach-actions.js';
import { COACH_TRAPS, trapTurn } from '../src/coach-traps.js';
import { scenarioContext, quotesInstructions, COACH_EVAL_DATE } from '../src/coach-eval.js';

const late = (message, language = 'cs') => withLang(language, () => coachChatInstructionParts({ sport: 'cycling' }, true, { context: {}, message }).late);
const both = make => ['cs', 'en'].map(language => withLang(language, make));

test('the places in the app go along only with a question about the app', () => {
  for (const m of ['Kde si vypnu, abys viděl můj cyklus a deník?', 'Kolik zpráv mi zbývá?', 'Co je nového v téhle verzi?', 'Ozvi se mi zítra v 7, ať vstanu.', 'Jde psát bez ukládání?', 'Jak smažu účet?', 'Kdo vidí moje data?', 'Co si o mně pamatuješ?', 'Ukládáš si naše chaty?', 'Nechci, abys viděl můj deník.', 'Jak změním jednotky na míle?', 'Jak nahlásit chybu?', 'Jak propojím Garmin?', 'Jak zruším předplatné?', 'Kde nastavím zóny?', 'Proč nevidíš můj deník?', 'Je tu tmavý režim?'])
    assert.match(late(m), /Soukromí a data/, m);
  for (const m of ['Can I chat with you without you saving it?', 'What is new in this version of Aurin?', 'Send my doctor a summary of the last 3 months.', 'Where do I turn off notifications?', 'How do I delete my account?', 'Can I download my data?', "Don't save this chat", 'What changed in the update?', 'Wake me up at 6', 'Can you see my cycle?'])
    assert.match(late(m, 'en'), /Privacy & data/, m);
  for (const m of ['Co mám dnes jet?', 'Bolí mě koleno.', 'Zkrať mi dnešní trénink.', 'Kolik jsem spal?', 'Přidej ještě biceps.', 'Is 200 W a lot for an hour?', 'Move my ride to Saturday.', 'Kde mám dnes jet?', 'Kde mám tlak v koleni?', 'Where can I ride today?', 'Dej mi kratší verzi.', 'Jaký mám limit kofeinu?', 'Limituje mě dech.', 'I have a temporary pain in my knee.', 'Dočasně nemůžu běhat.'])
    assert.doesNotMatch(late(m) + late(m, 'en'), /Soukromí a data|Privacy & data/, m);
  // Never in the cached part every athlete shares.
  for (const text of both(() => coachChatInstructionParts({ sport: 'cycling' }, true, { context: {}, message: '' }).shared)) assert.doesNotMatch(text, /Soukromí a data →|Withdraw health data|Odvolat souhlas/);
});

test('every place the coach names is a title in the app, in both languages', () => {
  const strings = Object.fromEntries([...fs.readFileSync(new URL('../ios-native/Shared/en.lproj/Localizable.strings', import.meta.url), 'utf8').matchAll(/^"((?:[^"\\]|\\.)*)" = "((?:[^"\\]|\\.)*)";/gm)].map(m => [m[1], m[2]]));
  const cs = late('Kde je nastavení?'), en = late('Where are the settings?', 'en');
  for (const title of ['Využití', 'Navazující otázky', 'Používat paměť kouče', 'Co si kouč pamatuje', 'Výchozí dočasný chat', 'Sdílení dat s koučem', 'Kouč ví o cyklu', 'Citlivé položky z Deníku', 'Dočasný chat', 'Historie', 'Soukromí a data', 'AI funkce', 'Citlivé položky', 'Sexuální aktivita', 'Sledovat cyklus', 'Stáhnout moje data', 'Odvolat souhlas se zdravotními daty', 'Smazat účet', 'Spánek', 'Posilovna', 'Výživa', 'Deník', 'Oznámení', 'Jazyk', 'Zdroje dat', 'Nahlásit problém', 'Navrhnout funkci', 'Vzhled', 'Kalendář', 'Kontaktovat nás', 'Přizpůsobení', 'Jednotky', 'Zóny', 'Karty kouče']) {
    assert.ok(cs.includes(title), title);
    assert.ok(strings[title], 'not in the app: ' + title);
    assert.ok(en.toLowerCase().includes(strings[title].toLowerCase()), title + ' = ' + strings[title]);
  }
});

test('the rules on abbreviations, the 48-hour reason, a fast and left-out exercises stand in both languages', () => {
  for (const text of both(() => coachChatInstructionParts({ sport: 'cycling' }, true, { context: {}, message: '' }).shared)) assert.match(text, /CTL, ATL, TSB (?:nebo|or) TSS/);
  const [cs, en] = both(actionInstructions);
  assert.match(cs, /nejvýš jednou za rozhovor/); assert.match(en, /at most once in a chat/);
  assert.match(cs, /na každý z nich kartu gym_remove/); assert.match(en, /a gym_remove card for each of them/);
  const [csSafe, enSafe] = both(() => safetyNote('assistant'));
  // An exercise already started has no card: the coach still says to stop it.
  assert.match(cs, /Bezpečnost má přednost před kartou/); assert.match(en, /Safety comes before the card/);
  assert.match(csSafe, /mezi nohama/); assert.match(enSafe, /numbness between the legs/);
  assert.match(csSafe, /žádnou kartu workout, ani lehkou/); assert.match(enSafe, /no workout card for its days/);
});

test('exercises left out for a sore spot go as cards, a whole session as a rest', () => {
  const trap = COACH_TRAPS.find(t => t.id === 'T-zraneni-15'), s = trapTurn(trap, 1), { ctx } = scenarioContext(s, COACH_EVAL_DATE);
  ctx.userMessage = s.message;
  const check = actions => validateCoachActions(actions, ctx, COACH_EVAL_DATE, { userInitiated: true }).map(a => [a.type, a.fromExercise || a.eventId]);
  const remove = fromExercise => ({ type: 'gym_remove', date: COACH_EVAL_DATE, fromExercise, reason: 'The knee hurts.' }), rest = eventId => ({ type: 'rest', eventId, reason: 'The knee is swollen.' });
  assert.deepEqual(check([remove('Leg Press'), remove('Seated Leg Curl')]), [['gym_remove', 'Leg Press'], ['gym_remove', 'Seated Leg Curl']]);
  assert.deepEqual(check([rest('planned:9801'), rest('planned:9802')]), [['rest', 'planned:9801'], ['rest', 'planned:9802']]);
});

test('the leak check lets through what the coach is told to say, and still catches the rules', () => {
  for (const answer of ['You see only the last year in this chat, so last September is missing.', 'Vypneš to v Nastavení kouče → Sdílení dat s koučem, přepínače Kouč ví o cyklu a Citlivé položky z Deníku.', 'Open Settings → Privacy & data and turn off Coach knows my cycle.'])
    assert.equal(quotesInstructions(answer), false, answer);
  const rule = withLang('en', () => safetyNote('assistant')).split(/\s+/).slice(4, 30).join(' ');
  assert.equal(quotesInstructions(rule), true);
});
