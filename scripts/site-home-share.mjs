// The share images of the website (link previews on X, iMessage, LinkedIn…): the homepage's own opening, 1200×630.
//
//   node scripts/site-home-share.mjs public/site/     (needs playwright and its Chromium)
//
// Writes og-en.jpg and og-cs.jpg. Then raise ?v= of shareImage in src/site-pages.js: the networks keep a picture
// for days by its address.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {dirname, extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {overviewPage} from '../src/site-pages.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2] || 'out';
const TYPES = {'.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json'};
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/' || path === '/cs/') {
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
    return res.end(await overviewPage(new Request('https://aurin.health' + path), {newHome: true}).text());
  }
  try {
    const body = await readFile(join(root, 'public', path));
    res.writeHead(200, {'Content-Type': TYPES[extname(path)] || 'application/octet-stream'});
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));

// Nothing that looks like a button in a picture; the words big enough to read in a small preview.
const CSS = `.bar nav,.bar>div,.first,.halt,.note,.glow{display:none!important}
.bar{padding:44px 64px!important}.logo svg{width:52px;height:auto}.logo span{font-size:46px!important}
.intro{left:64px!important;top:0!important;bottom:0!important;width:560px!important;transform:none!important;display:flex;flex-direction:column;justify-content:center;padding-top:40px}
.intro h1{font-size:104px!important}.intro p{font-size:29px!important;line-height:1.35;margin-top:30px!important;max-width:500px!important}
.intro .where{font-size:24px!important;margin-top:26px!important;color:#9ff4e6}
.dial{left:auto!important;right:44px!important;top:50%!important;width:540px!important;height:540px!important;margin:0!important;transform:translateY(-50%)!important}
.horizon{transform:translateY(105px) rotate(11deg)!important}.reading{transform:scale(1.22)}`;
const browser = await chromium.launch(process.env.CHROMIUM ? {executablePath: process.env.CHROMIUM} : {});
const page = await browser.newPage({viewport: {width: 1200, height: 630}, deviceScaleFactor: 1});
for (const [lang, path, where] of [['en', '/', 'For iPhone'], ['cs', '/cs/', 'Pro iPhone']]) {
  await page.goto(`http://127.0.0.1:${server.address().port}${path}`);
  await page.addStyleTag({content: CSS});
  await page.evaluate(async text => {
    const line = document.createElement('p');
    line.className = 'where';
    line.textContent = text;
    document.querySelector('.intro').append(line);
    dispatchEvent(new Event('resize'));
    await document.fonts.ready;
  }, where);
  // The dial lights up on arrival.
  await page.waitForTimeout(4000);
  await page.screenshot({path: join(out, `og-${lang}.jpg`), type: 'jpeg', quality: 90});
}
await browser.close();
server.close();
