// After inspecting the contact sheets: node scripts/site-import-locales.mjs <unzipped Aurin-localized>
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {overviewCopy} from '../src/site-overview-copy.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = process.argv[2];
if (!dir) throw Error('Pass the unzipped Aurin-localized directory');
const locales = readFileSync(join(root, 'scripts/site-locales/locales.txt'), 'utf8').trim().split(/\s+/);
// Today's overview. The new homepage takes its own from the same artifact: scripts/site-home-pictures.py.
const folder = 'public/site/app', names = ['training', 'gym-day', 'food-day', 'sleep-need', 'health', 'readiness-parts'];
const outputs = new Map();
for (const locale of locales) {
  const lang = locale.split('_')[0];
  if (!/^[a-z]{2}_[A-Z]{2}$/.test(locale) || !Object.hasOwn(overviewCopy, lang))
    throw Error('No matching website language for ' + locale);
  for (const screen of names) for (const theme of ['', '-dark']) {
    const file = screen + theme + '.webp';
    const src = join(dir, 'web', lang, file);
    const dst = join(root, folder, lang === 'en' ? '' : lang, file);
    const data = readFileSync(src);
    if (data.length < 8000 || data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP')
      throw Error('Blank or invalid WebP: ' + src);
    for (const [file, other] of outputs) if (dirname(file) === dirname(dst) && other.equals(data)) throw Error('Duplicate screen: ' + src);
    outputs.set(dst, data);
  }
}
// Nothing in the working tree changes until every locale and theme has passed validation.
for (const [file, data] of outputs) {
  mkdirSync(dirname(file), {recursive: true});
  writeFileSync(file, data);
}
console.log('Imported ' + outputs.size + ' screens. Regenerate the localized link previews next.');
