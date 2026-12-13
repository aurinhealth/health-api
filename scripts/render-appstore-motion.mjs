// Renders v3 Cinema-grade seamless-loop videos (MP4, H.264, 30 fps) and Poster Frame PNGs
// for Apple App Store Connect "Header and Search Results" (iOS 27+):
//   - Product Page Header: 3840x1646 (21:9, 9 s Night -> Sunrise -> Action loop)
//   - Search Results Card: 1920x1280 (3:2,  9 s Night -> Sunrise -> Action loop, macro crop)
//
// Usage:
//   node scripts/render-appstore-motion.mjs [out-dir] [--lang en,cs] [--mode header,search]
//     [--screens path/to/unzipped-Aurin-screens] [--fps 30] [--seconds 9]
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {existsSync, mkdirSync, readdirSync} from 'node:fs';
import {join, dirname, extname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const MODES = {
  header: {cssW: 1920, cssH: 823, scale: 2, sunCenter: [7, 29]}, // 3840x1646 (21:9)
  search: {cssW: 960, cssH: 640, scale: 2, sunCenter: [8, 13]},  // 1920x1280 (3:2)
};

const COPY = {
  en: {
    acts: [
      {
        eyebrow: 'Night',
        title: 'While you <em>sleep.</em>',
        cardTag: 'Sleep tracked',
        num: '7h 12m',
        sub: '89% of sleep need · HRV +6 ms',
      },
      {
        eyebrow: 'Morning',
        title: 'A coach that knows <em>how you slept.</em>',
        cardTag: 'AI Coach',
        plainQuote: 'Good morning. Go all in on upper body today.',
        emStart: 14,
      },
      {
        eyebrow: 'Recovery',
        title: 'Know when to <em>push.</em>',
        cardTag: 'Muscle recovery',
        bars: [
          {label: 'Upper body', pct: 94, val: 'Ready', c: 'green'},
          {label: 'Calves', pct: 58, val: 'Soon', c: 'amber'},
          {label: 'Legs', pct: 32, val: 'Rest', c: 'rust'},
        ],
      },
    ],
    searchTitles: [
      'While you <em>sleep.</em>',
      'Know when to <em>push.</em>',
      'Built for <em>your body.</em>',
    ],
  },
  cs: {
    acts: [
      {
        eyebrow: 'Noc',
        title: 'Zatímco <em>spíš.</em>',
        cardTag: 'Spánek změřen',
        num: '7h 12m',
        sub: '89 % potřeby spánku · HRV +6 ms',
      },
      {
        eyebrow: 'Ráno',
        title: 'Kouč, který ví, <em>jak jsi spal.</em>',
        cardTag: 'AI kouč',
        plainQuote: 'Dobré ráno. Horní polovinu těla dej naplno.',
        emStart: 12,
      },
      {
        eyebrow: 'Regenerace',
        title: 'Ráno víš, <em>kdy zabrat.</em>',
        cardTag: 'Regenerace svalů',
        bars: [
          {label: 'Horní část', pct: 94, val: 'Připravená', c: 'green'},
          {label: 'Lýtka', pct: 58, val: 'Zotavují se', c: 'amber'},
          {label: 'Nohy', pct: 32, val: 'Pauza', c: 'rust'},
        ],
      },
    ],
    searchTitles: [
      'Zatímco <em>spíš.</em>',
      'Ráno víš, <em>kdy zabrat.</em>',
      'Plán podle <em>regenerace.</em>',
    ],
  },
};

// No middle-dot separators per DESIGN.md
for (const l of Object.values(COPY)) {
  l.acts[0].sub = l.acts[0].sub.replace(' · ', ', ');
}

function parseArgs(argv) {
  const opts = {out: 'out/appstore-motion', langs: ['en', 'cs'], modes: ['header', 'search'], screensDir: null, fps: 30, seconds: 9};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--lang') opts.langs = argv[++i].split(',');
    else if (a === '--mode') opts.modes = argv[++i].split(',');
    else if (a === '--screens') opts.screensDir = resolve(argv[++i]);
    else if (a === '--fps') opts.fps = Number(argv[++i]);
    else if (a === '--seconds') opts.seconds = Number(argv[++i]);
    else if (!a.startsWith('-')) opts.out = a;
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));

async function loadPlaywright() {
  if (process.env.PLAYWRIGHT_PATH) return import(pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href);
  for (const pkg of ['playwright', 'playwright-core']) {
    try { return await import(pkg); } catch { /* next */ }
  }
  console.error('Install playwright or playwright-core (or set PLAYWRIGHT_PATH).');
  process.exit(2);
}

function findBrowser() {
  if (process.env.CHROMIUM && existsSync(process.env.CHROMIUM)) return process.env.CHROMIUM;
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  return candidates.find(p => existsSync(p));
}

function findSmoke(sub, prefix, step) {
  if (!opts.screensDir) return null;
  const dir = join(opts.screensDir, sub);
  if (!existsSync(dir)) return null;
  const re = new RegExp(`^${prefix}-\\d+-${step}\\.png$`);
  const file = readdirSync(dir).find(f => re.test(f));
  return file ? `/ci/${sub}/${file}` : null;
}

function resolveScreens(lang) {
  // Act 0: Dark Sleep | Act 1: Light Today | Act 2: Light Muscles
  const sleepDark = (lang === 'cs' ? findSmoke('smoke-dark', 5, 'spanek') : null)
    || findSmoke('smoke-dark', 4, 'spanek')
    || '/site/app/sleep-dark.webp';

  const todayLight = (lang === 'cs' ? findSmoke('smoke', 5, 'dnes') : null)
    || (opts.screensDir && existsSync(join(opts.screensDir, 'site', 'today.png')) ? '/ci/site/today.png' : '/site/app/today.webp');

  const musclesLight = (lang === 'cs' ? findSmoke('smoke', 5, 'svaly') : null)
    || (opts.screensDir && existsSync(join(opts.screensDir, 'site', 'muscles.png')) ? '/ci/site/muscles.png' : '/site/app/muscles.webp');

  return [sleepDark, todayLight, musclesLight];
}

const TYPES = {'.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  let file;
  if (path === '/') file = join(root, 'scripts', 'render-appstore-motion.html');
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

const pw = await loadPlaywright();
const execPath = findBrowser();
const browser = await pw.chromium.launch(execPath ? {executablePath: execPath} : {});
const ffmpegBin = process.env.FFMPEG || 'ffmpeg';
mkdirSync(opts.out, {recursive: true});

const totalFrames = Math.round(opts.fps * opts.seconds);
const posterFrame = Math.round(totalFrames * 0.52); // Golden Sunrise Morning peak (Act 1, quote fully typed!)

for (const mode of opts.modes) {
  const {cssW, cssH, scale, sunCenter} = MODES[mode];
  const outW = cssW * scale, outH = cssH * scale;
  const page = await browser.newPage({viewport: {width: cssW, height: cssH}, deviceScaleFactor: scale});
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);

  for (const lang of opts.langs) {
    const c = COPY[lang] ?? COPY.en;
    const acts = c.acts.map((a, i) => mode === 'search' ? {...a, title: c.searchTitles[i]} : a);
    await page.evaluate(p => window.setupScene(p), {mode, acts, screens: resolveScreens(lang), sunCenter});
    await page.evaluate(() => Promise.all([...document.images].map(img => img.complete ? null : new Promise(r => { img.onload = img.onerror = r; }))));

    const baseName = `${mode}-${outW}x${outH}-${lang}`;
    const posterPath = join(opts.out, `${baseName}-poster.png`);
    const videoPath = join(opts.out, `${baseName}.mp4`);

    const ff = spawn(ffmpegBin, [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(opts.fps), '-i', 'pipe:0',
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-shortest',
      '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.2', '-pix_fmt', 'yuv420p',
      '-crf', '16', '-preset', 'medium', '-r', String(opts.fps),
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart',
      videoPath,
    ], {stdio: ['pipe', 'inherit', 'inherit']});

    const ffDone = new Promise((resolveDone, rejectDone) => {
      ff.on('error', rejectDone);
      ff.on('close', code => code === 0 ? resolveDone() : rejectDone(new Error(`ffmpeg exited with ${code}`)));
    });

    for (let f = 0; f < totalFrames; f++) {
      await page.evaluate(p => window.setPhase(p), f / totalFrames);
      if (f === posterFrame) await page.screenshot({path: posterPath, type: 'png'});
      const buf = await page.screenshot({type: 'jpeg', quality: 96});
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await ffDone;
    console.log(`${videoPath}  (${totalFrames} frames @ ${opts.fps}fps, ${outW}x${outH})`);
    console.log(`${posterPath}`);
  }
  await page.close();
}

await browser.close();
server.close();
