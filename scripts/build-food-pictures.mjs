// The words the iOS app finds a food's picture by: Aurin/Resources/Food/food-pictures.json from
// scripts/food-pictures.json (our words) and the Czech and English names of the basic foods
// (src/staples-data.js). Run it after either changes: node scripts/build-food-pictures.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { STAPLES } from '../src/staples-data.js';

const source = new URL('./food-pictures.json', import.meta.url);
export const target = new URL('../ios-native/Aurin/Resources/Food/food-pictures.json', import.meta.url);

/** "Káva, překapávaná" → "kava prekapavana"; the same in Swift (FoodPicture.words). */
export const plain = text => (text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9*]+/g) || []).join(' ');

export function build() {
  const ours = JSON.parse(readFileSync(source, 'utf8'));
  // A basic food's whole name is that food, whatever single words it has.
  const names = {};
  for (const { en, cs } of STAPLES) {
    const picture = ours.staples[en];
    if (!picture) throw new Error(`No picture for ${en} in scripts/food-pictures.json`);
    for (const name of [en, cs]) names[plain(name)] ??= picture;
  }
  const words = part => Object.fromEntries(Object.entries(ours[part]).flatMap(([picture, list]) => list.map(w => [plain(w), picture])));
  return { names, dishes: words('dishes'), foods: words('foods'), kinds: words('kinds'), ignore: ours.ignore };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(target, JSON.stringify(build()) + '\n');
