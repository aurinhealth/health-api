import test from 'node:test';
import assert from 'node:assert/strict';
import { previewPacks } from '../src/language-preview.js';
import { L, withLang, withUnits, normalizeLang, previewLang } from '../src/lang.js';

test('normal builds keep preview languages hidden', () => {
  assert.equal(previewPacks.size, 0);
  assert.equal(normalizeLang('de-DE'), 'cs');
  assert.equal(normalizeLang('en-US'), 'en');
});

test('preview keys match both originals and stay local to each request', async () => {
  const values = { de: 'Heute', fr: 'Aujourd’hui', es: 'Hoy' };
  try {
    for (const [code, text] of Object.entries(values))
      previewPacks.set(code, new Map([[JSON.stringify(['Dnes', 'Today']), text]]));
    await Promise.all(Object.entries(values).map(([code, text]) => withLang(code + '-XX', async () => {
      await Promise.resolve();
      assert.equal(L('Dnes', 'Today'), text);
      assert.equal(previewLang(), code);
      assert.equal(withLang('en', () => previewLang()), null);
      assert.equal(L('Dnes', 'Today!'), 'Today!');
      assert.equal(withUnits('imperial', () => L('Dnes', 'Today')), text);
      assert.equal(withLang('cs', () => L('Dnes', 'Today')), 'Dnes');
      assert.equal(withLang('en', () => L('Dnes', 'Today')), 'Today');
      assert.equal(L('Dnes', 'Today'), text);
    })));
  } finally { previewPacks.clear(); }
});
