// Renders App Store Connect screenshots (EN + CS, light + dark, multiple device sizes),
// the 1024x1024 Aurin Pro Promotional Image, and 1920x1080 Header / Search Results banners.
//
// Usage:
//   node scripts/render-appstore.mjs [out-dir] [--lang en,cs] [--theme light,dark]
//     [--size iphone-6.9] [--screens path/to/unzipped-Aurin-screens] [--no-extras]
//
// Future iPhone Duo screenshots: add/update the `iphone-duo` dimensions in SIZES and run
// with `--size iphone-duo --screens path/to/duo-screens` — all copy and layouts are reused.
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, extname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const execFileAsync = promisify(execFile);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Device presets (portrait). Update `iphone-duo` dimensions when final specs & frames land.
const SIZES = {
  'iphone-6.9': {width: 1320, height: 2868},
  'iphone-6.5': {width: 1284, height: 2778},
  'iphone-duo': {width: 1320, height: 2868},
};

// Slide order & copy (DESIGN.md voice: short sentences, full stop, no hype, no middle dots).
// `enSite` maps to site(-dark)/<name>.png; `enSmoke` maps to test4WebsiteScenes (smoke/4-NN-<step>.png);
// `csSmoke` maps to test5AppStoreCzech (smoke/5-NN-<step>.png).
const SLIDES = [
  {
    id: '01-today', screen: 'today', enSite: 'today', csSmoke: 'dnes', tone: 'green', glow: 'glow-today',
    en: {eyebrow: 'Readiness', title: 'Know when to <em>push.</em>', sub: 'Sleep, HRV and strain turned into one morning decision.'},
    cs: {eyebrow: 'Připravenost', title: 'Ráno víš, <em>kdy zabrat.</em>', sub: 'Spánek, HRV a zátěž v jednom jasném ranním přehledu.'},
  },
  {
    id: '02-coach', screen: 'coach-reply', fallback: 'coach-ask', enSmoke: 'kouc-odpoved', enSmokeFallback: 'kouc', csSmoke: 'kouc-odpoved', tone: 'indigo', glow: 'glow-coach',
    en: {eyebrow: 'AI Coach', title: 'A coach that knows <em>your numbers.</em>', sub: 'Ask how to train or eat today and adjust your week.'},
    cs: {eyebrow: 'AI kouč', title: 'Kouč, který zná <em>tvá čísla.</em>', sub: 'Poradí s dnešním tréninkem i jídlem a rovnou ti upraví plán.'},
  },
  {
    id: '03-muscles', screen: 'muscles', enSite: 'muscles', csSmoke: 'svaly', tone: 'rust', glow: 'glow-training',
    en: {eyebrow: 'Recovery', title: 'See which muscles <em>need rest.</em>', sub: 'Know what is ready to train and what still needs recovery.'},
    cs: {eyebrow: 'Regenerace', title: 'Víš, které svaly <em>jsou unavené.</em>', sub: 'Na první pohled poznáš, co už můžeš cvičit a co potřebuje pauzu.'},
  },
  {
    id: '04-training', screen: 'training', enSite: 'training', csSmoke: 'trenink-1', tone: 'amber', glow: 'glow-training',
    en: {eyebrow: 'Adaptive Plan', title: 'Plans that adapt <em>every morning.</em>', sub: 'Running, gym, cycling and triathlon built around recovery.'},
    cs: {eyebrow: 'Adaptivní plán', title: 'Plán podle toho, <em>jak jsi spal.</em>', sub: 'Běh, posilovna, kolo i triatlon podle toho, jak tělo regeneruje.'},
  },
  {
    id: '05-sleep', screen: 'sleep', enSmoke: 'spanek', csSmoke: 'spanek', tone: 'indigo', glow: 'glow-health',
    en: {eyebrow: 'Sleep', title: 'Know how much <em>sleep you need.</em>', sub: 'Track bedtime, sleep debt and how last night shapes today.'},
    cs: {eyebrow: 'Spánek', title: 'Víš, kolik spánku <em>potřebuješ.</em>', sub: 'Kdy jít spát, kolik hodin ti chybí a jak spánek ovlivní zítřejší výkon.'},
  },
  {
    id: '06-food', screen: 'food-day', enSite: 'food', enSmoke: 'jidlo', csSmoke: 'jidlo', tone: 'amber', glow: 'glow-food',
    en: {eyebrow: 'Nutrition', title: 'Log a meal from <em>one photo.</em>', sub: 'Calories, macros and hydration matched to training load.'},
    cs: {eyebrow: 'Výživa', title: 'Zapiš jídlo <em>jednou fotkou.</em>', sub: 'Kalorie, bílkoviny i pitný režim podle dnešního tréninku.'},
  },
];

const HEADER = {
  en: {title: 'A coach that knows <em>how you slept.</em>', sub: 'Readiness, adaptive training, nutrition and AI coaching in one calm app.'},
  cs: {title: 'Kouč, který ví, <em>jak jsi spal.</em>', sub: 'Připravenost, adaptivní trénink, výživa a AI kouč v jedné přehledné aplikaci.'},
};

const PROMO = {
  en: {title: 'Aurin Pro', sub: 'AI coach, adaptive plans and meal logging from a photo.'},
  cs: {title: 'Aurin Pro', sub: 'AI kouč, adaptivní plán a zápis jídla z jedné fotky.'},
};

function parseArgs(argv) {
  const opts = {out: 'out/appstore', langs: ['en', 'cs'], themes: ['light', 'dark'], sizes: ['iphone-6.9'], screensDir: null, extras: true};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--lang') opts.langs = argv[++i].split(',');
    else if (a === '--theme') opts.themes = argv[++i].split(',');
    else if (a === '--size') opts.sizes = argv[++i].split(',');
    else if (a === '--screens') opts.screensDir = resolve(argv[++i]);
    else if (a === '--no-extras') opts.extras = false;
    else if (!a.startsWith('-')) opts.out = a;
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
for (const s of opts.sizes) {
  if (!SIZES[s]) { console.error(`Unknown size: ${s} (available: ${Object.keys(SIZES).join(', ')})`); process.exit(2); }
}

// Find a smoke screenshot matching `<prefix>-NN-<step>.png` in smoke/ or smoke-dark/.
function findSmoke(prefix, step, theme) {
  if (!opts.screensDir || !step) return null;
  const sub = theme === 'dark' ? 'smoke-dark' : 'smoke';
  const dir = join(opts.screensDir, sub);
  if (!existsSync(dir)) return null;
  const re = new RegExp(`^${prefix}-\\d+-${step}\\.png$`);
  const file = readdirSync(dir).find(f => re.test(f));
  return file ? `/ci/${sub}/${file}` : null;
}

// Resolve screenshot URL: prefer fresh CI artifact shots (site(-dark)/, test4WebsiteScenes / test5AppStoreCzech),
// then public/site/app/<screen>(-dark).webp, with optional fallback if not yet generated.
function screenUrl(slide, lang, theme) {
  if (lang === 'cs') {
    const cs = findSmoke(5, slide.csSmoke, theme) || (slide.csSmoke === 'kouc-odpoved' ? findSmoke(2, 'kouc', theme) : null);
    if (cs) return cs;
  }
  if (opts.screensDir && slide.enSite) {
    const sub = theme === 'dark' ? 'site-dark' : 'site';
    if (existsSync(join(opts.screensDir, sub, `${slide.enSite}.png`))) return `/ci/${sub}/${slide.enSite}.png`;
  }
  const en = findSmoke(4, slide.enSmoke, theme) || findSmoke(4, slide.enSmokeFallback, theme);
  if (en) return en;
  const suffix = theme === 'dark' ? '-dark' : '';
  const primary = join(root, 'public', 'site', 'app', `${slide.screen}${suffix}.webp`);
  if (existsSync(primary)) return `/site/app/${slide.screen}${suffix}.webp`;
  if (slide.fallback) return `/site/app/${slide.fallback}${suffix}.webp`;
  return `/site/app/${slide.screen}${suffix}.webp`;
}

const TYPES = {'.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  let file;
  if (path === '/') file = join(root, 'scripts', 'render-appstore.html');
  else if (path.startsWith('/ci/') && opts.screensDir) file = join(opts.screensDir, path.slice(4));
  else if (path.startsWith('/site/')) file = join(root, 'public', path);
  else file = join(root, path);
  try {
    const body = await readFile(file);
    res.writeHead(200, {'Content-Type': TYPES[extname(file)] || 'application/octet-stream'});
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

// Use Playwright if installed, otherwise fall back to local Chrome / Edge headless.
function findBrowser() {
  if (process.env.CHROMIUM && existsSync(process.env.CHROMIUM)) return process.env.CHROMIUM;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  return candidates.find(p => existsSync(p));
}

let playwright = null;
try { playwright = await import('playwright'); } catch { /* fall back to local browser */ }

let browser = null, page = null, chromeBin = null, chromeProfile = null;
if (playwright) {
  browser = await playwright.chromium.launch(process.env.CHROMIUM ? {executablePath: process.env.CHROMIUM} : {});
  page = await browser.newPage({viewport: {width: 2000, height: 3000}, deviceScaleFactor: 1});
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
} else {
  chromeBin = findBrowser();
  if (!chromeBin) { console.error('Neither playwright nor local Chrome/Edge was found.'); process.exit(2); }
  chromeProfile = mkdtempSync(join(tmpdir(), 'aurin-chrome-'));
}

async function capture(fn, args, width, height, target) {
  if (page) {
    await page.evaluate(({fn, args}) => window[fn](args), {fn, args});
    await page.evaluate(() => Promise.all([...document.images].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));
    await page.locator('.shot').screenshot({path: target, animations: 'disabled'});
  } else {
    const job = Buffer.from(JSON.stringify({fn, args}), 'utf8').toString('base64');
    await execFileAsync(chromeBin, [
      '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
      `--user-data-dir=${chromeProfile}`, '--hide-scrollbars', '--force-device-scale-factor=1',
      `--window-size=${width},${height}`, '--virtual-time-budget=2000',
      `--screenshot=${resolve(target)}`, `${url}?job=${encodeURIComponent(job)}`,
    ]);
  }
  console.log(target);
}

for (const sizeKey of opts.sizes) {
  const {width, height} = SIZES[sizeKey];
  for (const lang of opts.langs) {
    for (const theme of opts.themes) {
      const dir = join(opts.out, sizeKey, `${lang}-${theme}`);
      mkdirSync(dir, {recursive: true});
      for (const slide of SLIDES) {
        const copy = slide[lang] ?? slide.en;
        await capture('renderSlide', {
          width, height, theme, ...copy, tone: slide.tone, glow: slide.glow, screen: screenUrl(slide, lang, theme),
        }, width, height, join(dir, `${slide.id}.png`));
      }
    }
  }
}

if (opts.extras) {
  const dir = join(opts.out, 'extras');
  mkdirSync(dir, {recursive: true});
  for (const lang of opts.langs) {
    await capture('renderPromo', {theme: 'light', ...(PROMO[lang] ?? PROMO.en)}, 1024, 1024, join(dir, `promo-aurin-pro-1024-${lang}.png`));
    await capture('renderHeader', {
      theme: 'light', ...(HEADER[lang] ?? HEADER.en),
      mainScreen: screenUrl(SLIDES[0], lang, 'light'),
      sideScreen: screenUrl(SLIDES[2], lang, 'light'),
    }, 1920, 1080, join(dir, `header-1920x1080-${lang}.png`));
  }
}

if (browser) await browser.close();
if (chromeProfile) rmSync(chromeProfile, {recursive: true, force: true});
server.close();
