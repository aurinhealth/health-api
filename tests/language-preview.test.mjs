import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packs, LanguagePack } from '../src/language-packs.js';
import { L, withLang, withUnits, normalizeLang, previewLang, textLang, lang, num, plural } from '../src/lang.js';
import { buildCyclingCoachV2, engineForAI } from '../src/cycling-coach-v2.js';
import { proposalView } from '../src/training-plans.js';

test('the server knows Czech, English, German, French and Spanish', () => {
  assert.deepEqual([...packs.keys()], ['de', 'fr', 'es']);
  assert.equal(normalizeLang('de-DE'), 'de');
  assert.equal(normalizeLang('en-US'), 'en');
  assert.equal(normalizeLang('it-IT'), 'cs');
  assert.equal(normalizeLang(''), 'cs');
});

test('translations match both originals and stay local to each request', async () => {
  const values = { de: 'Heute', fr: 'Aujourd’hui', es: 'Hoy' };
  await Promise.all(Object.entries(values).map(([code, text]) => withLang(code + '-XX', async () => {
    await Promise.resolve();
    assert.equal(L('Dnes', 'Today'), text);
    assert.equal(previewLang(), code);
    assert.equal(textLang(), code);
    assert.equal(lang(), 'en');
    assert.equal(num(1.5, 1), '1,5');
    assert.equal(withLang('en', () => previewLang()), null);
    assert.equal(L('Dnes', 'Not a known text'), 'Not a known text');
    assert.equal(withUnits('imperial', () => L('Dnes', 'Today')), text);
    assert.equal(withLang('cs', () => L('Dnes', 'Today')), 'Dnes');
    assert.equal(withLang('en', () => L('Dnes', 'Today')), 'Today');
    assert.equal(L('Dnes', 'Today'), text);
  })));
});

test('sentences with names and numbers take the most specific translation', () => {
  const pack = new LanguagePack('de', { texts: [], templates: [['{0} sets', '{0} Sätze'], ['Rest between {0} sets', 'Pause zwischen {0} Sätzen'], ['{0} of {1}', '{1}: {0}'], ['Legs', 'Beine']] });
  assert.equal(pack.translate('', '3 sets'), '3 Sätze');
  assert.equal(pack.translate('', 'Rest between 3 sets'), 'Pause zwischen 3 Sätzen');
  assert.equal(pack.translate('', '2 of 5'), '5: 2');
  assert.deepEqual(pack.translate({}, { a: ['Legs'], b: 1, say: n => n + ' sets' }).a, ['Beine']);
  assert.equal(pack.translate({}, { say: n => n + ' sets' }).say(4), '4 Sätze');
  const workout = { id: 1, name: 'Legs' };
  assert.equal(pack.translate(workout, workout), workout, 'a record of the user keeps its own words');
  const prompt = 'Legs '.repeat(200);
  assert.equal(pack.translate('', prompt), prompt, 'long AI instructions stay English');
});

test('without the cycle shared the AI reads no reason of a period day in any language', () => {
  const date = '2026-11-04', words = /menstru|period|règles|cramps|Krämpf|crampes|dolores/i;
  const cycle = { settings: { enabled: true, shareWithCoach: false, adaptTraining: true, cycleLength: 28, periodLength: 5 }, days: [{ date: '2026-11-03', flow: 2 }, { date, flow: 3, symptoms: ['cramps'] }] };
  for (const code of ['cs', 'en', ...packs.keys()]) withLang(code, () => {
    const engine = buildCyclingCoachV2({ date, daily: { training: { planned: [{ name: 'VO2max 5×4', type: 'Ride', durationHours: 1, tss: 80 }] } }, week: { days: [] }, fitness: { wellness: [] }, health: {}, gym: {}, availabilityMinutes: 90, profile: { sex: 'female', cycle }, sport: 'ride' });
    assert.match(JSON.stringify(engine), words, code);
    const { rationale, recommendation } = engineForAI(engine, { cycleShared: false });
    assert.doesNotMatch(JSON.stringify([rationale, recommendation]), words, code);
  });
});

test('the generated languages hold the same sentences', () => {
  const keys = code => { const { texts, templates } = packs.get(code).source; return JSON.stringify([texts.map(t => t.slice(0, 2)), templates.map(t => t[0])]); };
  assert.equal(keys('fr'), keys('de'));
  assert.equal(keys('es'), keys('de'));
  for (const code of packs.keys()) assert.match(readFileSync(new URL('../src/languages/' + code + '.js', import.meta.url), 'utf8'), /^\/\/ Generated/);
});

test('French counts zero as one, the others as many', () => {
  const days = () => plural(0, 'den', 'dny', 'dní', 'day', 'days');
  assert.equal(withLang('fr', days), 'jour');
  assert.equal(withLang('de', days), 'Tage');
  assert.equal(withLang('es', days), 'días');
  assert.equal(withLang('en', days), 'days');
});

test('a table that points back to itself is translated once', () => {
  const table = { title: 'day', rows: ['days'] };
  table.self = table;
  const shown = withLang('de', () => L(table, table));
  assert.equal(shown.title, 'Tag');
  assert.deepEqual(shown.rows, ['Tage']);
  assert.equal(shown.self, shown);
});

test('a race proposal writes 21,1 km with the comma of each language', () => {
  const race = { type: 'race', km: 42.2, to: 21.1, minutes: 260, longest: 120 };
  const text = code => withLang(code, () => proposalView(race, null, '2026-11-16')).text;
  assert.match(text('en'), /21\.1 km instead of 42\.2 km/);
  assert.match(text('cs'), /21,1 km místo 42,2 km/);
  assert.match(text('de'), /21,1 km statt 42,2 km/);
  assert.match(text('fr'), /21,1 km au lieu de 42,2 km/);
  assert.match(text('es'), /21,1 km en lugar de 42,2 km/);
});
