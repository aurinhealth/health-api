import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { build, target } from '../scripts/build-food-pictures.mjs';

// The iOS app's food pictures: scripts/food-pictures.json is the source, the app reads the built file.
const app = JSON.parse(readFileSync(target, 'utf8'));

test('the built words match their source and the basic foods', () => {
  assert.deepEqual(app, build(), 'run node scripts/build-food-pictures.mjs');
});

test('every word has its picture in the app and no picture is unused', () => {
  const used = new Set(['plate', 'ready-meal', ...['names', 'dishes', 'foods', 'kinds'].flatMap(part => Object.values(app[part]))]);
  for (const id of used) assert.ok(existsSync(new URL(`food-${id}.webp`, target)), id);
  const shipped = readdirSync(new URL('.', target)).filter(f => f.endsWith('.webp')).map(f => f.slice(5, -5));
  assert.deepEqual(shipped.filter(id => !used.has(id)), []);
});
