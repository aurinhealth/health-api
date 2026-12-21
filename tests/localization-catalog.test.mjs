import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, scanServer, sources, languages } from '../localization/catalog.mjs';

test('the catalog reads real iOS and server sources', () => {
  const source = sources();
  const rows = catalog(source, undefined, []);
  assert.ok(rows.some(r => r.refs.some(s => s.startsWith('ios-native/')) && r.refs.some(s => s.startsWith('src/'))));
  assert.ok(source.manual.length);
  for (const l of languages) assert.ok(rows.some(r => r[l]));
});

test('server extraction handles aliases, ignores comments and flags dynamic calls without evaluating them', () => {
  const pairs = [], manual = [];
  scanServer([
    "import { L as msg } from './lang.js';",
    "// msg('no', 'no')",
    "msg('A', 'B');",
    "msg(name(), 'B');",
    "msg(`A`, `B`);",
    "L('unrelated','function');"
  ].join('\n'), 'src/example.js', (...args) => pairs.push(args), manual);
  assert.deepEqual(pairs, [['A','B','src/example.js:3'], ['A','B','src/example.js:5']]);
  assert.deepEqual(manual, ['src/example.js:4']);
});

test('editorial changes preserve both lookup keys and keep format arguments', () => {
  const cs = 'Plán %@', en = 'Plan %@';
  const source = { entries: new Map([[JSON.stringify([cs, en]), { cs, en }]]) };
  const copy = { cs, en, csDraft: 'Tvůj plán %@', enDraft: 'Your plan %@' };
  assert.deepEqual(catalog(source, [copy]), [copy]);
  assert.throws(() => catalog(source, [{ csDraft: 'Tvůj plán' }]), /Source changed/);
  const different = { entries: new Map([[JSON.stringify([cs, 'Plan']), { cs, en: 'Plan' }]]) };
  assert.throws(() => catalog(different, [{ cs, en: 'Plan', csDraft: 'Tvůj plán' }]), /Invalid/);
  for (const field of ['csDraft', 'enDraft'])
    assert.throws(() => catalog(source, [{ ...copy, [field]: 'Plan' }]), /Invalid/);
});

test('ordinary percentages survive translation without consuming a printf argument', () => {
  const cs = '85–115 % plánu', en = '85–115% of the plan';
  const source = { entries: new Map([[JSON.stringify([cs, en]), { cs, en }]]) };
  const de = '85–115 % des Plans';
  assert.equal(catalog(source, [{ cs, en, de }])[0].de, de);
  for (const es of ['85–115 del plan', '85–115 %% del plan', '85–115 %d del plan'])
    assert.throws(() => catalog(source, [{ cs, en, es }]), /Invalid/);
});

test('source changes, duplicates, unknown languages and damaged placeholders fail', () => {
  const cs = 'A', en = '%@ %lld %%';
  const source = { entries: new Map([[JSON.stringify([cs, en]), { cs, en }]]) };
  const good = { cs, en, de: '%2$lld %1$@ %%' };
  assert.equal(catalog(source, [good])[0].de, good.de);
  assert.throws(() => catalog(source, [good, good]), /Duplicate/);
  assert.throws(() => catalog(source, [{ ...good, en: 'changed' }]), /Source changed/);
  const stale = [];
  assert.equal(catalog(source, [{ ...good, en: 'changed' }], stale)[0].de, undefined);
  assert.deepEqual(stale, [JSON.stringify([cs, 'changed'])]);
  for (const invalid of [{ it: 'It' }, { fr: ' ' }, { de: '%@ %d %%' }, { de: '%@ %lld' }, { de: '%@ %%' }])
    assert.throws(() => catalog(source, [{ ...good, ...invalid }]), /Invalid/);
});

test('dynamic drafts expose the wording and numbered slots only', () => {
  const templates = new Map(), manual = [];
  scanServer([
    "import { L } from './lang.js';",
    "L(cs, `Next: ${privateName} in ${days} days`);",
    "L(cs, 'Next: ' + privateName + ' in ' + days + ' days');",
    "L(cs, value);"
  ].join('\n'), 'src/example.js', () => assert.fail('Unexpected literal'), manual, templates);
  assert.equal(manual.length, 3);
  assert.deepEqual([...templates.values()], [{ text: 'Next: {0} in {1} days', refs: ['src/example.js:2', 'src/example.js:3'] }]);
});
