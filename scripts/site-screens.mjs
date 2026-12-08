// Turns the Aurin-screens artifact of ios-native.yml (Actions → the run → Artifacts) into the app's screens
// on the website (public/site/app/*.webp, 600 wide, the English light-mode shots of the sample day, without the
// status bar: the site shows the app's screens with no iPhone drawn around them, so a clock or a camera island
// on some shots only would look like a mistake):
//
//   unzip Aurin-screens.zip -d screens/   then   node scripts/site-screens.mjs screens/
//
// The website shows each screen under its own name (overviewPage in src/site-pages.js and the overview
// images of scripts/render-overview.mjs); the artifact names them after the step of the walk that took them
// (site/<tab>.png from the workflow, smoke/4-NN-<step>.png from test4WebsiteScenes in SmokeTests.swift).
// This is the one place that says which is which. The same walk in dark mode (site-dark/, smoke-dark/) becomes
// <name>-dark.webp for the site's dark look (DARK_SITE in src/design-system.js); a run without it keeps the
// dark files as they are. Needs ImageMagick (magick or convert).
import {execFileSync} from 'node:child_process';
import {readdirSync, existsSync, statSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const SCREENS = {
  // The hero and the training chapter: the tabs as the workflow shoots them.
  today: 'site/today',
  training: 'site/training',
  muscles: 'site/muscles',
  // The walk through the app (test4WebsiteScenes), by the step's name without its number.
  sleep: 'spanek',
  // The sleep need: the third shot, under what makes up the index and the last 14 nights.
  'sleep-need': 'spanek-3',
  bedtime: 'planovac',
  'bedtime-goal': 'planovac-2',
  'readiness-parts': 'pripravenost',
  'journal-impact': 'co-pusobi',
  'strain-target': 'namaha',
  builder: 'sestavit',
  'gym-day': 'posilovna',
  'training-mode': 'rezim',
  // The second rest screen: the first one still has the system's notification question over it.
  'training-rest': 'odpocinek-2',
  'training-set': 'dalsi-serie',
  'training-done': 'dokoncit',
  'food-day': 'jidlo',
  'food-add': 'pridat',
  'coach-ask': 'kouc',
  'coach-reply': 'kouc-odpoved',
  // The homepage's chapters: the tabs as the workflow shoots them, and the coach answering (the chat thread the
  // UI tests render, cut to its first screen: the question, the answer and the card that moves a ride).
  health: 'site/health',
  'coach-chat': 'chat/coach-chat-thread'};
// The status bar of a 1206 × 2622 shot is its top 170 px (with the camera island on newer phones); the chat
// thread has none and is 780 wide, so its first screen is 1600 high, about the height of the others.
const WIDTH = 600, STATUS_BAR = 170, CHAT_HEIGHT = 1600, QUALITY = 80;

const from = process.argv[2];
if (!from || !existsSync(from)) {
  console.error('usage: node scripts/site-screens.mjs <unzipped Aurin-screens directory>');
  process.exit(2);
}
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'site', 'app');
const magick = (() => { for (const bin of ['magick', 'convert']) { try { execFileSync(bin, ['-version'], {stdio: 'ignore'}); return bin; } catch { /* next */ } } })();
if (!magick) { console.error('ImageMagick is missing: brew install imagemagick'); process.exit(2); }

const source = (step, dark) => {
  const suffix = dark ? '-dark' : '';
  if (step.startsWith('site/')) return join(from, step.replace('site/', `site${suffix}/`) + '.png');
  if (step.startsWith('chat/')) return join(from, step.slice(5) + (dark ? '-dark' : '-light') + '.png');
  const dir = join(from, `smoke${suffix}`);
  const file = existsSync(dir) && readdirSync(dir).find(f => /^4-\d\d-/.test(f) && f.replace(/^4-\d\d-/, '').replace(/\.png$/, '') === step);
  return file && join(dir, file);
};
// A shot taken before the screen drew is one flat colour under the status bar; it would put an empty
// phone on the site, so the old file stays and the run fails.
const blank = png => Number(execFileSync(magick, [png, '-gravity', 'south', '-crop', '100%x85%+0+0', '+repage', '-format', '%[fx:standard_deviation]', 'info:']).toString()) < 0.01;
let missing = 0, dark = 0;
const save = (png, name, step) => {
  if (blank(png)) { console.error(`${name}: ${png} is blank, the old ${name}.webp stays`); missing++; return 0; }
  const target = join(out, `${name}.webp`);
  const cut = step.startsWith('chat/') ? ['-gravity', 'north', '-crop', `x${CHAT_HEIGHT}+0+0`, '+repage'] : ['-gravity', 'north', '-chop', `0x${STATUS_BAR}`];
  execFileSync(magick, [png, ...cut, '-filter', 'Lanczos', '-resize', `${WIDTH}x`, '-quality', String(QUALITY), '-define', 'webp:method=6', target]);
  return Math.round(statSync(target).size / 1024);
};
const hasDark = existsSync(join(from, 'site-dark')) || existsSync(join(from, 'smoke-dark'));
for (const [name, step] of Object.entries(SCREENS)) {
  const png = source(step, false);
  if (!png || !existsSync(png)) { console.error(`${name}: ${step} is not in the artifact`); missing++; continue; }
  console.log(`${name}.webp  ←  ${step}  (${save(png, name, step)} kB)`);
  if (!hasDark) continue;
  const darkPng = source(step, true);
  if (!darkPng || !existsSync(darkPng)) { console.error(`${name}-dark: ${step} is not in the dark shots`); continue; }
  console.log(`${name}-dark.webp  ←  ${step} (dark)  (${save(darkPng, `${name}-dark`, step)} kB)`);
  dark++;
}
if (hasDark) console.log(`${dark} of ${Object.keys(SCREENS).length} dark screens; the site's dark look needs all of them (DARK_SITE).`);
if (missing) process.exit(1);
