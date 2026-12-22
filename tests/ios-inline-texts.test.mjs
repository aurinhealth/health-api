import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// English texts written in the Swift code (L10n.pick, L10n.added) are translated in
// Shared/{de,fr,es}.lproj/Inline.strings; one missing there would show in English.
const root = new URL('../ios-native/', import.meta.url);
const files = ['Aurin', 'AurinWidgets', 'Shared'].flatMap(dir => readdirSync(new URL(dir, root), { recursive: true }).filter(f => f.endsWith('.swift')).map(f => dir + '/' + f));
const TEXT = '"((?:[^"\\\\]|\\\\.)*)"';
const texts = code => [...code.matchAll(new RegExp(TEXT, 'g'))].map(m => m[1]);

function used() {
  const found = new Set();
  for (const file of files) {
    const code = readFileSync(new URL(file, root), 'utf8');
    for (const m of code.matchAll(new RegExp(`L10n\\.pick\\(${TEXT}, ${TEXT}\\)`, 'g'))) found.add(m[2]);
    for (const m of code.matchAll(/L10n\.added\(([^()]*)\)/g)) for (const t of texts(m[1])) found.add(t);
    for (const m of code.matchAll(/\[([^[\]]*)\]\.map\(L10n\.added\)/g)) for (const t of texts(m[1])) found.add(t);
    // The mood's words are Czech and English pairs in one list.
    if (file.endsWith('JournalMood.swift')) for (const m of code.matchAll(new RegExp(`\\(${TEXT}, ${TEXT}\\)`, 'g'))) found.add(m[2]);
  }
  return found;
}

test('every English text in the Swift code has its German, French and Spanish', () => {
  const needed = used();
  assert.ok(needed.size > 100, `only ${needed.size} texts found`);
  for (const code of ['de', 'fr', 'es']) {
    const table = readFileSync(new URL(`Shared/${code}.lproj/Inline.strings`, root), 'utf8');
    const keys = new Set([...table.matchAll(new RegExp('^' + TEXT + ' = ', 'gm'))].map(m => m[1]));
    assert.deepEqual([...needed].filter(t => !keys.has(t)), [], code);
  }
});
