import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync,statSync} from 'node:fs';
import worker from '../src/entrypoint.js';
import {notFoundPage,overviewPage,privacyPage,termsPage,supportPage,healthDataPage,robotsTxt,sitemapXml,googleDisclosure,GOOGLE_DISCLOSURE_ON_HOME,WEARABLES,WORDMARKS,HERO_COACH,APP_STORE_URL} from '../src/site-pages.js';

// Today's overview stays on aurin.health until the new homepage (NEW_HOME) replaces it. Staging already shows the
// new one, so the tests of today's launch state ask for it by name.
const todaysPage=request=>overviewPage(request,{newHome:false});

test('the overview keeps what Google verification reads on the homepage',async()=>{
  const html=await overviewPage().text();
  assert.match(html,/<title>Aurin/);
  // The disclosure is on the overview while Google verifies the app; the switch can take it off later.
  assert.equal(html.includes('Google Health data disclosure'),GOOGLE_DISCLOSURE_ON_HOME);
  for(const page of [overviewPage,privacyPage,termsPage,supportPage])assert.doesNotMatch(await page().text(),/sheet/i,'Google Sheets is gone; the public pages must not mention it');
  assert.match(googleDisclosure(),/may read fitness, health-metric, sleep, and nutrition data from Google Health/);
  assert.match(googleDisclosure(),/add nutrition logs to Google Health when you ask/);
  for(const href of ['/privacy','/terms','/support'])assert.match(html,new RegExp('href="'+href+'"'),href);
  assert.doesNotMatch(html,/href="\/app"/,'the web app is switched off');
});

test('public pages use the app’s light palette',async()=>{
  const {DARK_SITE}=await import('../src/design-system.js');
  for(const page of [overviewPage,privacyPage,termsPage,supportPage]){
    const html=await page().text();
    assert.match(html,/<html lang="en" class="site"/);
    assert.match(html,/:root\{color-scheme:light;[^}]*--bg:#F3EFE8;/);
    // A second :root only for the app's dark palette, behind prefers-color-scheme (DARK_SITE).
    assert.equal((html.match(/:root\{[^}]*\}/g)||[]).length,DARK_SITE?2:1);
    assert.doesNotMatch(html,/data-theme-choice/,'the site has one look; the Vzhled switch stays in the app');
  }
});

test('the overview follows the app tab by tab and every file it loads exists',async()=>{
  const html=await overviewPage(new Request('https://aurin.health/')).text();
  // The app's tabs in its order, the coach right after Today, the muscles under Training.
  const ids=[...html.matchAll(/<section id="([a-z]+)"/g)].map(m=>m[1]);
  assert.deepEqual(ids,['today','coach','training','muscles','food','health','privacy','faq']);
  const files=[...new Set([...html.matchAll(/(?:src|srcset|href|content)="(?:https:\/\/aurin\.health)?\/site\/([^"?]+)(?:\?[^"]*)?"/g)].map(m=>m[1]))];
  assert.ok(files.includes('og-en.jpg'),'share image');
  assert.ok(files.includes('fonts/newsreader.woff2'));
  for(const file of files)assert.ok(existsSync(new URL(`../public/site/${file}`,import.meta.url)),file);
  for(const name of ['readiness-parts','gym-day','training','food-day','sleep-need','health'])
    for(const f of [name,name+'-dark'])assert.ok(files.includes('app/'+f+'.webp'),'the app’s screen '+f);
  // Every screenshot of the app says what it shows.
  for(const [img] of html.matchAll(/<img src="\/site\/app\/[^>]*>/g))assert.doesNotMatch(img,/alt="(undefined)?"/,img);
  // The 3D figure's frames, its map of muscles and a close-up of every muscle the bubble can open.
  const base=html.match(/data-base="\/site\/([^"]+)"/)[1];
  for(let i=0;i<72;i++)assert.ok(existsSync(new URL(`../public/site/${base}f${String(i).padStart(2,'0')}.webp`,import.meta.url)),'frame '+i);
  assert.ok(existsSync(new URL(`../public/site/${base}ids.png`,import.meta.url)));
  const script=html.match(/var LABEL=\{([^}]+)\}/)[1];
  for(const [,id] of script.matchAll(/(\w+):'/g))assert.ok(existsSync(new URL(`../public/site/${base}z-${id}.webp`,import.meta.url)),'close-up '+id);
  assert.doesNotMatch(html,/undefined/,'every text the page draws exists');
});

test('every web locale has its own complete simulator set, theme variants and share card', async () => {
  const locales = readFileSync(new URL('../scripts/site-locales/locales.txt', import.meta.url), 'utf8').trim().split(/\s+/);
  const screens = ['training','gym-day','food-day','sleep-need','health','readiness-parts'];
  const seen = new Set();
  for (const locale of locales) {
    const lang = locale.split('_')[0];
    const prefix = lang === 'en' ? '' : lang + '/';
    const html = await todaysPage(new Request('https://staging.aurin.health/' + prefix)).text();
    assert.ok(html.includes('<html lang="' + lang + '"'));
    const card = 'og-' + lang + '.jpg';
    assert.ok(existsSync(new URL('../public/site/' + card, import.meta.url)));
    assert.ok(html.includes('/site/' + card + '?v='));
    const files = new Set([...html.matchAll(/\/site\/app\/([a-z/-]+\.webp)/g)].map(m => m[1]));
    assert.equal(files.size, screens.length * 2);
    for (const name of screens) for (const theme of ['', '-dark']) {
      const file = prefix + name + theme + '.webp';
      assert.ok(files.has(file), file);
      const data = readFileSync(new URL('../public/site/app/' + file, import.meta.url));
      assert.ok(data.length > 8000 && data.toString('ascii', 8, 12) === 'WEBP', file);
      const key = data.toString('base64');
      assert.ok(!seen.has(key), 'duplicate screenshot: ' + file);
      seen.add(key);
    }
  }
});

// Link previews: a large image card on X, Facebook, LinkedIn, Slack and iMessage, with icons that exist.
test('every public page carries a link preview with the share image and icons',async()=>{
  for(const page of [overviewPage,privacyPage,termsPage,supportPage,healthDataPage]){
    const html=await page(new Request('https://aurin.health/')).text();
    for(const tag of ['og:title','og:description','og:image','og:image:alt','og:url'])assert.match(html,new RegExp('<meta property="'+tag+'" content="[^"]+">'),tag);
    assert.match(html,/<meta name="twitter:card" content="summary_large_image">/);
    assert.match(html,/<meta name="twitter:image" content="https:\/\/aurin\.health\/site\/og-en\.jpg\?v=\d+">/,'versioned, so the networks pick up a new render');
    for(const [,file] of html.matchAll(/<link rel="(?:icon|apple-touch-icon)" href="\/([^"]+)"/g))
      if(file!=='logo.svg')assert.ok(existsSync(new URL(`../public/${file}`,import.meta.url)),file);
    assert.match(html,/<link rel="apple-touch-icon" href="\/apple-touch-icon\.png">/);
  }
  const description=(await overviewPage().text()).match(/<meta name="description" content="([^"]+)">/)[1];
  assert.ok(description.length<=160,'Google cuts a longer description: '+description.length);
});

test('the coach’s card in the hero is the sample morning the app shows',async()=>{
  const demo=readFileSync(new URL('../ios-native/Aurin/Data/DemoData.swift',import.meta.url),'utf8');
  const today=JSON.parse(demo.replaceAll('\r','').match(/json = """\n([\s\S]*?)\n    """/)[1]);
  const html=await overviewPage().text();
  const min=today.sleep.minutes;
  assert.ok(html.includes(`You slept ${Math.floor(min/60)} h ${min%60} min`));
  const run=demo.match(/"minutes": 42,.*?"distanceKm": ([0-9.]+)/);
  assert.ok(run);
  assert.equal(HERO_COACH[0],`You ran ${run[1]} km this morning.`);
  assert.ok(html.includes(`<p>${HERO_COACH[0]} <em class="g">${HERO_COACH[1]}</em></p>`),'the reason, then the advice in green italic');
  assert.match(html,new RegExp('readiness '+today.readiness.score+'\\b'));
});

test('both launch states keep plan details out of the hero and show the coach before the phone',async()=>{
  for(const host of ['aurin.health','staging.aurin.health']){
    const html=await todaysPage(new Request('https://'+host+'/')).text();
    const hero=html.match(/<section class="hero">([\s\S]*?)<\/section>/)[1];
    assert.doesNotMatch(hero,/\bFree\b|Aurin Pro/);
    assert.match(hero,/<div class="coach">[\s\S]*<summary>Why fewer squats\?<\/summary>[\s\S]*<div class="stage">/);
  }
});

const visit=(path,headers={})=>new Request('https://aurin.health'+path,{headers});

test('URLs select the language independently of cookies and browser preferences',async()=>{
  const lang=async (page,path,headers={})=>(await page(new Request('https://aurin.health'+path,{headers})).text()).match(/<html lang="(cs|en)"/)[1];
  for(const page of [overviewPage,supportPage])assert.equal(await lang(page,'/',{'accept-language':'cs',cookie:'lw-lang=cs'}),'en');
  for(const page of [overviewPage,privacyPage,termsPage]){
    assert.equal(await lang(page,'/x',{'accept-language':'cs-CZ',cookie:'lw-lang=cs'}),'en');
    assert.equal(await lang(page,'/cs/x'),'cs');
  }
  for(const page of [overviewPage,privacyPage,termsPage,supportPage]){
    const html=await page().text();
    assert.doesNotMatch(html,/data-lang-choice/,'no stored language preference');
    assert.match(html,/<nav aria-label="Česky" lang="cs"><h3>Česky<\/h3><ul><li><a href="\/cs\/" hreflang="cs">Přehled<\/a><\/li><li><a href="\/cs\/privacy" hreflang="cs">Soukromí<\/a><\/li><li><a href="\/cs\/terms" hreflang="cs">Podmínky<\/a><\/li><\/ul><\/nav>/);
  }
  assert.match(await privacyPage().text(),/<a href="\/cs\/privacy" lang="cs" hreflang="cs">Česká verze<\/a>/);
  assert.match(await termsPage(new Request('https://aurin.health/cs/terms')).text(),/<a href="\/terms" lang="en" hreflang="en">English version<\/a>/);
  assert.ok((await overviewPage().text()).includes('hreflang="cs" href="https://aurin.health/cs/"'));
  assert.equal(overviewPage(new Request('https://aurin.health/',{headers:{'accept-language':'cs'}})).headers.get('content-language'),'en');
});

test('Czech homepage keeps local links, sample values and launch state on both hosts',async()=>{
  for(const host of ['aurin.health','staging.aurin.health']){
    const request=new Request('https://'+host+'/cs/',{headers:{'accept-language':'en'}});
    const response=host==='aurin.health'?await worker.fetch(request,{},{waitUntil(){}}):todaysPage(request);
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-language'),'cs');
    const html=await response.text();
    for(const text of ['<html lang="cs"','href="/cs/#today"','href="/cs/privacy"','href="/cs/terms"','hreflang="en" href="/"','href="https://aurin.health/cs/"','"inLanguage":"cs"','8,2&nbsp;km','7&nbsp;h 12&nbsp;min','350&nbsp;kcal','Proč dnes méně dřepů?','Co je zdarma?','AI kouč','Které svaly','Přes Apple Health'])assert.ok(html.includes(text),text);
    const hero=html.split('<section class="hero">')[1].split('</section>')[0];
    assert.doesNotMatch(hero,/Free|Aurin Pro|Coming soon|Download on the App Store/);
    if(host==='aurin.health'){
      assert.match(hero,/Brzy v App Storu/);
      assert.doesNotMatch(html,/apps\.apple\.com|qr-app-store|downloadUrl/);
    }else{
      assert.ok(hero.includes(APP_STORE_URL));
      assert.match(hero,/qr-app-store/);
      assert.match(hero,/Stáhnout v App Storu/);
      assert.doesNotMatch(html,/Brzy v App Storu/);
    }
  }
});

test('before launch only staging advertises a download, including shared navigation and 404',async()=>{
  for(const page of [overviewPage,privacyPage,termsPage,supportPage,healthDataPage,notFoundPage]){
    for(const host of ['aurin.health','staging.aurin.health.example.org']){
      const html=await page(new Request('https://'+host+'/?store=true')).text();
      assert.doesNotMatch(html,/apps\.apple\.com|downloadUrl|qr-app-store|Download on the App Store|Get the app/);
      assert.ok(html.includes('href="/#how"'));
    }
    const preview=await page(new Request('https://staging.aurin.health/')).text();
    assert.ok(preview.includes('href="'+APP_STORE_URL+'"'));
  }
  const home=await overviewPage().text();
  assert.match(home,/Coming soon to the App Store/);
  assert.match(home,/id="how"/);
});

test('the overview speaks English and leads to the App Store, with no waitlist left',async()=>{
  const en=await todaysPage(new Request('https://staging.aurin.health/')).text();
  assert.match(en,/src="\/site\/qr-app-store\.svg"/);
  assert.ok(en.includes('"downloadUrl":"'+APP_STORE_URL+'"'));
  assert.doesNotMatch(en,/Coming soon/);
  assert.equal((en.match(/class="badge"/g)||[]).length,1,'one official badge, in the hero');
  assert.match(en,/<img src="\/site\/badges\/app-store-black\.svg" alt="Download on the App Store"/);
  for(const c of ['black','white'])assert.ok(existsSync(new URL(`../public/site/badges/app-store-${c}.svg`,import.meta.url)),c);
  assert.ok(en.split('href="'+APP_STORE_URL+'"').length-1>=3,'the badge, the nav and the end');
  assert.match(en,/<h1>Four sports\. One plan\. <em class="g">Built around your sleep\.<\/em><\/h1>/);
  assert.match(en,/<ul class="sports" aria-label="Sports"><li class="ride"><span>Ride<\/span><\/li><li class="run"><span>Run<\/span><\/li><li class="swim"><span>Swim<\/span><\/li><li class="gym"><span>Gym<\/span><\/li><\/ul>/,'the sports in the app order');
  assert.ok(!/photo[^.]*part of Aurin Pro|Pro adds[^.]*food from a photo/.test(en),'5 food photos a month are free, the page must not say photos are Pro only');
  assert.doesNotMatch(en,/waitlist|early access|TestFlight|turnstile/i);
  assert.doesNotMatch(en,/href="\/app"/);
  assert.doesNotMatch(en,/unlimited/i,'Pro AI has caps');
  assert.doesNotMatch(en,/[$€]\s?\d|\d\s?(Kč|kr)\b/,'no prices on the site, the App Store shows them');
  assert.match(await privacyPage().text(),/Google user data is used only to provide/);
});

test('the privacy policy and support page cover what Google verification asks for',async()=>{
  const en=path=>visit(path,{'accept-language':'en'});
  const home=googleDisclosure(),privacy=await privacyPage(en('/privacy')).text(),support=await supportPage(en('/support')).text();
  const limitedUse=[/Aurin’s use and transfer to any other app of information received from Google APIs will adhere to the <a href="https:\/\/developers\.google\.com\/terms\/api-services-user-data-policy">Google API Services User Data Policy<\/a>, including the Limited Use requirements\./,
    /The use of information received from Google Health API and\/or Developer Tools will adhere to the <a href="https:\/\/developers\.google\.com\/health\/policies\/health-api-developer-user-data-policy">Google Health API Developer and User Data Policy<\/a>, including the Limited Use requirements\./];
  for(const statement of limitedUse){assert.match(home,statement);assert.match(privacy,statement);}
  // The disclosure stays word for word, under the app's one name, and names every optional permission.
  assert.match(home,/<p>Aurin is a personal training service that organizes training history, generates strength workouts, uses cycling context, and supports nutrition workflows\.<\/p>/);
  assert.match(home,/Four optional permissions can be left unticked on Google’s consent screen: adding weight records to Google Health \(weight you log in Aurin or Intervals\.icu\), adding the workouts you finish in Aurin to Google Health, reading the GPS route of a workout to show its map, and reading your date of birth/);
  assert.doesNotMatch(home+privacy,/Petr Fitness Data/);
  assert.match(home,/<p style="margin:0">The service can process training and fitness data from connected services, including Google Health data that the account owner has authorized, in order to provide these requested workflows\.<\/p>/);
  // Every party that receives data, how it is secured, and what happens on disconnecting and deleting.
  for(const party of ['Intervals.icu','OpenAI','Cloudflare','Apple Weather'])assert.match(privacy,new RegExp('<strong>'+party.replace('.','\\.')+'</strong>'),party);
  // ChatGPT is no recipient: users cannot connect it to their data, and the assistant goes through OpenAI.
  assert.doesNotMatch(privacy,/ChatGPT/);
  assert.match(privacy,/encrypted at rest/);
  assert.match(privacy,/<strong>Disconnecting a service<\/strong>/);
  assert.match(privacy,/<strong>Deleting your account<\/strong> in Settings/);
  assert.match(privacy,/do not use or transfer it for advertising/);
  assert.match(privacy,/uoou\.gov\.cz/);
  assert.match(support,/<h2>Deleting your account and data<\/h2>/);
  assert.match(support,/myaccount\.google\.com\/connections/);
  const cs=await privacyPage(visit('/cs/privacy')).text();
  assert.match(cs,/Data uživatelů z Googlu slouží jen k funkcím Aurinu/);
  assert.match(cs,/<strong>Smazání účtu<\/strong> v Nastavení/);
});

test('the privacy policy names the controller and the contact',async()=>{
  const page=async(fn,path,lang)=>(await fn(new Request('https://aurin.health'+path+'?lang='+lang))).text();
  const en=await page(privacyPage,'/privacy','en'),cs=await page(privacyPage,'/privacy','cs');
  assert.match(en,/The controller of your personal data is Petr Bouma/);
  assert.match(cs,/Správcem tvých osobních údajů je Petr Bouma/);
  for(const html of [en,cs,await page(supportPage,'/support','en'),await page(supportPage,'/support','cs')])assert.match(html,/<a href="mailto:support@aurin\.health">support@aurin\.health<\/a>/);
  // The consent step (consent.js) and the two-year deletion (inactiveAccounts) are described.
  assert.match(en,/deleted automatically with all its data/);
  assert.match(cs,/dva roky nepřihlásil, automaticky smažeme/);
  assert.match(en,/Sending the data an AI feature needs to OpenAI takes a separate explicit consent/);
  assert.match(cs,/Posílání dat, která AI funkce potřebuje, do OpenAI vyžaduje samostatný výslovný souhlas/);
  assert.doesNotMatch(en+cs,/ChatGPT|the same way you received your invitation|stejnou cestou, jakou ti přišla pozvánka/);
});

test('with open sign-up the privacy policy and support page no longer speak of invitations',async()=>{
  const invite=/invitation|pozvánk|pozvan/i;
  for(const [page,path] of [[privacyPage,'/privacy?lang=en'],[privacyPage,'/cs/privacy'],[supportPage,'/support']]){
    const req=()=>new Request('https://aurin.health'+path);
    assert.match(await page(req(),{apple:true,email:true}).text(),invite,path+' invite only');
    assert.doesNotMatch(await page(req(),{apple:true,email:true,open:true}).text(),invite,path+' open');
  }
  const support=await supportPage(new Request('https://aurin.health/support'),{apple:true,email:true,open:true}).text();
  assert.match(support,/<strong>Continue with Apple<\/strong>, <strong>Continue with Google<\/strong> or <strong>Continue with e-mail<\/strong>/);
  assert.match(support,/Next time with Face ID/);
});

test('the terms say who runs Aurin, that it is not medical care, and name no internal service',async()=>{
  for(const lang of ['en','cs']){
    const html=await termsPage(new Request('https://aurin.health/terms?lang='+lang)).text();
    assert.doesNotMatch(html,/health-api/);
    assert.match(html,lang==='en'?/Aurin is run by Petr Bouma/:/Aurin provozuje Petr Bouma/);
    assert.match(html,lang==='en'?/Aurin is not a medical device/:/Aurin není zdravotnický prostředek/);
    assert.match(html,lang==='en'?/Cycle tracking is not contraception/:/Sledování cyklu není antikoncepce/);
    assert.match(html,/apple\.com\/legal\/internet-services\/itunes\/dev\/stdeula/);
  }
});

test('the support page follows the app’s Settings and every page has the footer groups',async()=>{
  const read=path=>readFileSync(new URL('../ios-native/'+path,import.meta.url),'utf8');
  const settings=read('Aurin/Screens/SettingsView.swift'),strings=read('Shared/en.lproj/Localizable.strings');
  const en=label=>strings.match(new RegExp('^"'+label+'" = "([^"]+)";','m'))?.[1];
  for(const title of ['Zdroje dat','Soukromí a data','Nahlásit problém','Kontaktovat nás'])assert.match(settings,new RegExp('title: "'+title+'"'),title);
  const support=await supportPage().text();
  for(const label of ['Settings → '+en('Zdroje dat'),'Settings → '+en('Soukromí a data').replace('&','&amp;'),'Settings → Help → '+en('Nahlásit problém'),'Ultrahuman'])assert.ok(support.includes(label),label);
  for(const page of [privacyPage,supportPage])for(const lang of ['en','cs'])
    assert.doesNotMatch(await page(new Request('https://aurin.health/x?lang='+lang)).text(),/Nastavení → Účet,|Settings → Account(?!;)|Settings → Account you|Nastavení → Propojení|Settings → Connections/);
  for(const page of [overviewPage,privacyPage,termsPage,supportPage]){
    const html=await page().text();
    for(const href of ['/#today','/#coach','/#training','/#food','/#health','/support#problem','mailto:support@aurin.health','/privacy','/terms','/health-data'])assert.ok(html.includes('href="'+href+'"'),href);
    assert.match(html,/Aurin is a wellness and training app, not a medical device\./);
    assert.match(html,/App Store is a service mark of Apple Inc\./);
  }
  assert.match(support,/<h2 id="problem">/);
});

test('the privacy policy says what Aurin writes to Apple Health, in both languages',async()=>{
  assert.match(await privacyPage().text(),/<li>Writing to Apple Health, only if you turn it on \(Settings → Data sources → Apple Health\)/);
  assert.match(await privacyPage(new Request('https://aurin.health/cs/privacy')).text(),/<li>Zápis do Apple Health, jen když ho zapneš/);
});

test('robots.txt and the sitemap list the public pages on the host they are served on',async()=>{
  const robots=await robotsTxt(new Request('https://aurin.health/robots.txt')).text();
  assert.match(robots,/Disallow: \/app\//);
  assert.match(robots,/Sitemap: https:\/\/aurin\.health\/sitemap\.xml/);
  const map=await sitemapXml(new Request('https://aurin.health/sitemap.xml')).text();
  for(const path of ['/','/cs/','/support','/privacy','/terms','/health-data','/cs/privacy','/cs/terms'])assert.ok(map.includes('<loc>https://aurin.health'+path+'</loc>'),path);
});

// The service logos in public/site/logos/ are the app's own files (Assets.xcassets), unchanged. The Connections
// section is gone (Petr 2026-11-03): the Works with row under the hero names the services.
test('the site’s service logos are the app’s own files, and the Connections section is gone',async()=>{
  const html=await overviewPage().text();
  const asset=path=>readFileSync(new URL('../ios-native/Aurin/Resources/Assets.xcassets/'+path,import.meta.url));
  const site=file=>readFileSync(new URL('../public/site/logos/'+file,import.meta.url));
  for(const [file,source] of [['apple-health.png','AppleHealthLogo.imageset/apple-health.png'],['google-health.png','GoogleHealthLogo.imageset/google-health.png'],['intervals.svg','IntervalsLogo.imageset/intervals.svg'],['ultrahuman.svg','UltrahumanMark.imageset/ultrahuman-white.svg'],['whoop.svg','WhoopLogo.imageset/whoop-black.svg'],['wahoo.png','WahooLogo.imageset/wahoo-wordmark-white.png']])
    assert.ok(site(file).equals(asset(source)),file+' is the app’s logo, unchanged');
  assert.doesNotMatch(html,/id="connections"|class="connect"|href="\/#connections"/);
});

test('the questions answer what a first visitor asks, readable without a tap',async()=>{
  const html=await overviewPage().text();
  const faq=html.slice(html.indexOf('<section id="faq"'),html.indexOf('<section class="final">'));
  const qs=[...faq.matchAll(/<div><h3>([^<]+)<\/h3><p>/g)].map(m=>m[1]);
  assert.deepEqual(qs,['Do I need an Apple Watch?','Can I use Aurin on Android?','When will I see my first readiness score?','What’s free?','Is Aurin a medical device?']);
  assert.match(faq,/can’t diagnose or treat an illness/);
});

test('the public pages answer GET and HEAD without storage or a session, so crawlers can check them',async()=>{
  for(const path of ['/','/cs/','/privacy','/terms','/support','/health-data','/robots.txt','/sitemap.xml']){
    for(const method of ['GET','HEAD']){
      const r=await worker.fetch(new Request('https://aurin.health'+path,{method}),{},{waitUntil(){}});
      assert.equal(r.status,200,method+' '+path);
      if(method==='HEAD')assert.equal(await r.text(),'');
      else assert.ok((await r.text()).length>0);
    }
  }
});

test('the Consumer Health Data Privacy Policy is its own page, linked from the homepage, and names the processors and appeals',async()=>{
  const html=await healthDataPage(new Request('https://aurin.health/health-data')).text();
  for(const part of ['My Health My Data Act','Senate Bill 370','we do not sell consumer health data','Cloudflare','OpenAI','Appeal','Washington State Attorney General'])assert.ok(html.includes(part),part);
  assert.match(await overviewPage().text(),/<a href="\/health-data">/);
});




test('the privacy policy, terms and health data policy name the operator as a sole trader, and every transfer outside the EU has its safeguard',async()=>{
  const get=async(fn,path)=>(await fn(new Request('https://aurin.health'+path))).text();
  const [privacy,cs,terms,termsCs,health]=await Promise.all([get(privacyPage,'/privacy'),get(privacyPage,'/cs/privacy'),get(termsPage,'/terms'),get(termsPage,'/cs/terms'),get(healthDataPage,'/health-data')]);
  // § 435 of the Civil Code: name, registered office and IČO on every page that speaks for the operator;
  // the footer stays short and links these pages.
  for(const html of [privacy,cs,terms,termsCs,health]){
    assert.match(html,/IČO\)? 30194202/);
    assert.match(html,/Vrchlického 142, Sedlec, 284 03 Kutná Hora/);
    assert.match(html,/<span>© 2026 Aurin<\/span>/);
    assert.match(html,/<a href="\/privacy">Privacy Policy<\/a><\/li><li><a href="\/terms">Terms of Use<\/a><\/li><li><a href="\/health-data">Consumer Health Data<\/a>/);
    assert.doesNotMatch(html,/private individual|soukromá osoba/);
  }
  assert.match(readFileSync(new URL('../public/llms.txt',import.meta.url),'utf8'),/IČO 30194202/);
  const transfers=html=>html.slice(html.search(/<strong>(Transfers outside the EU|Předávání mimo EU)\.<\/strong>/),html.indexOf('dataprivacyframework.gov/list'));
  for(const html of [privacy,cs]){
    const list=transfers(html);
    for(const [party,safeguard] of [['Cloudflare, Inc.',/Data Privacy Framework/],['OpenAI',/OpenAI Ireland Ltd/],['Apple',/Apple Distribution International Ltd\./],['GitHub, Inc.',/Data Privacy Framework/],['Google LLC',/Data Privacy Framework/],['Intervals.icu Ltd',/(United Kingdom|Spojené království)/],['Wahoo Fitness',/49/],['Open-Meteo GmbH',/(Switzerland|Švýcarsko)/],['WHOOP',/(India|Indie)/]]){
      const item=list.match(new RegExp('<li><strong>'+party.replace(/\./g,'\\.')+'</strong>[^\n]*</li>'))?.[0];
      assert.ok(item,party);
      assert.match(item,safeguard,party);
    }
    // Apple is not on the Data Privacy Framework list: its transfers rely on the clauses.
    assert.doesNotMatch(list,/Apple Inc\. is certified|Apple Inc\. je certifikovaný/);
    assert.doesNotMatch(html,/otherwise the EU Standard Contractual Clauses|jinak standardními smluvními doložkami EU/);
    assert.match(html,/GitHub Actions/);
  }
  // The consumer health data page says what the privacy policy and the app do.
  assert.match(health,/deletes your account and all its data immediately; database backups are overwritten within 30 days/);
  assert.match(privacy,/Database backups are overwritten within 30 days/);
  assert.match(health,/<li><strong>Intervals\.icu<\/strong>: when you connect it, Aurin first shows what it writes there: the workouts you plan and finish in Aurin and your calorie target/);
  assert.match(health,/only after you also turn on “Also send health data”/);
  assert.match(health,/<li><strong>Wahoo<\/strong>: when you connect it, Aurin first shows that it sends there only the rides and runs you plan/);
  assert.match(health,/sexual activity on a day[^<]*kept only in Aurin’s database and its backups, never goes to AI or any connected service/);
  for(const part of ['<strong>To collect it.</strong>','<strong>To share it.</strong>','mood and anxiety','GitHub, which runs the nightly database backup'])assert.ok(health.includes(part),part);
});

test('app screens on the site are real shots, not an empty screen', () => {
  const dir = new URL('../public/site/app/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.webp')))
    assert.ok(statSync(new URL(f, dir)).size > 8000, `${f} looks blank (a shot taken before the screen drew)`);
});

// Right under the hero, the watches and rings Aurin reads: only devices the app supports (Apple Watch through
// Apple Health, Fitbit through Google Health, WHOOP and Ultrahuman directly). Pixel Watch pairs only with Android.
test('right under the hero, the wearables Aurin reads, and no device it does not support',async()=>{
  const html=await overviewPage().text();
  const works=html.match(/<section class="works">[\s\S]*?<\/section>/)[0];
  assert.ok(html.indexOf('<section class="works">')<html.indexOf('<section class="how">'));
  // A name as text, or the brand's own wordmark with the name as its alt text (black and white files both there).
  assert.deepEqual([...works.slice(0,works.indexOf('</ul>')).matchAll(/<li[^>]*><span class="nm">(?:([^<]+)|[\s\S]*?alt="([^"]+)"[\s\S]*?)<\/span><small>(?:Via Apple Health|Via Google Health|Direct connection)<\/small><\/li>/g)].map(m=>m[1]||m[2]),WEARABLES);
  for(const [file] of Object.values(WORDMARKS))for(const c of ['black','white'])assert.ok(existsSync(new URL(`../public/site/logos/${file}-${c}.svg`,import.meta.url)),file+'-'+c);
  assert.deepEqual(Object.keys(WORDMARKS),['WHOOP','Ultrahuman'],'Apple and Google allow no device wordmark');
  assert.deepEqual(WEARABLES,['Apple Watch','Fitbit','WHOOP','Ultrahuman']);
  assert.doesNotMatch(works,/garmin|oura|strava|polar|coros|amazfit/i);
  assert.doesNotMatch(html,/pixel watch/i,'Pixel Watch pairs only with Android');
  assert.match(works,/Which watches and rings work with Aurin\?/);
  assert.match(works,/Fitbit<\/span><small>Via Google Health/);
});

test('the overview stays short, names the sports in the app’s order and labels Pro and the estimates',async()=>{
  const html=await overviewPage(new Request('https://aurin.health/')).text();
  const section=id=>html.match(new RegExp('<section id="'+id+'"[\\s\\S]*?</section>'))[0];
  assert.match(section('training'),/rides, runs, swims and gym sessions/);
  assert.match(section('coach'),/The AI coach is part of Aurin Pro\./);
  assert.match(section('training'),/Adaptive plans are part of Aurin Pro\./);
  assert.match(section('health'),/It is not a medical measurement/);
  assert.equal((html.match(/<section /g)||[]).length,12,'hero, works, how, six chapters, privacy, questions, end');
});


// The Terms name what Aurin Pro adds as the app's Settings → Aurin Pro does, in both languages.
test('the terms say what Aurin Pro adds, its plans and that extras can be bought, in English and Czech',async()=>{
  const en=await (await termsPage(new Request('https://aurin.health/terms'))).text();
  const cs=await (await termsPage(new Request('https://aurin.health/cs/terms'))).text();
  for(const x of ['Aurin Intelligence','adaptive training plans','vitamins and minerals','your own macros and nutrient targets','12-month plan paid monthly','Some extras can also be bought in the app'])assert.ok(en.includes(x),x);
  for(const x of ['Aurin Intelligence','adaptivní tréninkové plány','vitamíny a minerály','vlastní makra a cíle živin','12měsíčního tarifu placeného měsíčně','Některé doplňky jde v aplikaci i dokoupit'])assert.ok(cs.includes(x),x);
  for(const t of [en,cs])assert.doesNotMatch(t,/Aurin Pro, (the coach|tedy kouč)/,'the old short list is gone');
  for(const t of [en,cs])assert.doesNotMatch(t,/coach messages|zprávy koučovi|one-time purchase|jednorázov/i,'no message packs or limits in the terms');
  // An extra bought in the app ends with its account (security audit 2026-11-24, point 3), said without naming the packs.
  assert.ok(en.includes('ends, used or not, when the account is deleted'));
  assert.ok(cs.includes('Smazáním účtu ale zanikne, využitý i nevyužitý'));
});

// Launch terms (legal review 5 Nov 2026, points 1-3): the launch version drops only the
// "free / in testing" sentences; both versions say how Aurin Pro may change (Directive
// 2019/770 art. 19), name the Czech Trade Inspection Authority for every consumer, and the
// Czech text does not defer to the English one.
test('the launch terms drop only the testing sentences and keep the change rules',async()=>{
  const page=(path,pro)=>termsPage(new Request('https://aurin.health'+path),{pro}).text();
  const [en,cs,enPro,csPro]=await Promise.all([page('/terms',false),page('/cs/terms',false),page('/terms',true),page('/cs/terms',true)]);
  const testing={en:[/currently free/,/currently in testing/,/test purchases/],cs:[/zatím zdarma/,/zatím v testování/,/testovací nákupy/]};
  for(const re of testing.en){assert.match(en,re);assert.doesNotMatch(enPro,re);}
  for(const re of testing.cs){assert.match(cs,re);assert.doesNotMatch(csPro,re);}
  assert.match(enPro,/<p>Aurin Pro adds Aurin Intelligence/);
  assert.match(csPro,/<p>Aurin Pro přidává funkce Aurin Intelligence/);
  assert.match(enPro,/Last updated: 7 December 2026/);
  assert.match(csPro,/Poslední změna: 7\. prosince 2026/);
  for(const t of [en,enPro]){
    assert.match(t,/only for a good reason/);
    assert.match(t,/at least 30 days ahead by e-mail and in the app\. You can then end the subscription without any fee, including the remaining payments/);
    assert.match(t,/if Apple declines, write to us and we will refund it/);
    assert.match(t,/If you are a consumer, you can also turn to the Czech Trade Inspection Authority/);
  }
  for(const t of [cs,csPro]){
    assert.match(t,/jen z dobrého důvodu/);
    assert.match(t,/Předplatné pak můžeš bez jakéhokoli poplatku ukončit, včetně zbývajících plateb/);
    assert.match(t,/když Apple odmítne, napiš nám a peníze ti vrátíme/);
    assert.match(t,/Jako spotřebitel se můžeš obrátit také na Českou obchodní inspekci/);
    assert.doesNotMatch(t,/Závazné je anglické znění/);
  }
  for(const t of [en,cs,enPro,csPro]){
    assert.match(t,/reportaproblem\.apple\.com/);
    assert.doesNotMatch(t,/unlimited|neomezen|Kč|USD|\$\d/i,'no prices or unlimited in the terms');
  }
});

// Security audit 2026-11-24, points 2 and 5: a ceiling for the logs, the deadline for a request,
// the authority where the user lives and the morning push through Apple, in English and Czech.
test('the privacy policy gives the log ceiling, the answer deadline, the home authority and the hidden push',async()=>{
  const en=await (await privacyPage(new Request('https://aurin.health/privacy'))).text();
  const cs=await (await privacyPage(new Request('https://aurin.health/cs/privacy'))).text();
  for(const x of ['kept for at most 7 days','within one month, free of charge','the EU country where you live or work','carries no health values at all','through Apple’s push service'])assert.ok(en.includes(x),x);
  for(const x of ['uchovávají nejvýš 7 dní','do jednoho měsíce a zdarma','země EU, kde žiješ nebo pracuješ','nenese ranní oznámení žádné zdravotní hodnoty','přes Applovu službu pro oznámení'])assert.ok(cs.includes(x),x);
  for(const t of [en,cs])assert.doesNotMatch(t,/a few days|několik dní/);
});

test('language dialog links only to published translations of this page',async()=>{
  for(const [page,path] of [[todaysPage,'/'],[privacyPage,'/privacy'],[termsPage,'/terms']]){
    for(const lang of ['en','cs']){
      const cs=lang==='cs';
      const html=await page(new Request('https://staging.aurin.health'+(cs?'/cs':'')+path)).text();
      assert.match(html,/aria-haspopup="dialog" aria-controls="languages" aria-expanded="false"/);
      const dialog=html.match(/<dialog class="languages"[^>]*>([\s\S]*?)<\/dialog>/)[1];
      const trigger=html.match(/<button hidden type="button" class="locale"[\s\S]*?<\/button>/)[0];
      assert.ok(trigger.includes(cs?'Čeština':'English'));
      assert.ok(dialog.includes('aria-label="'+(cs?'English':'Čeština')+'"'));
      for(const [part,czech] of [[trigger,cs],[dialog,!cs]]){
        assert.match(part,/class="flag" aria-hidden="true"/);
        assert.equal(part.includes('rgb(17,69,126)'),czech);
        assert.equal(part.includes('rgb(60,59,110)'),!czech);
        assert.doesNotMatch(part,/>\s*(Čeština|English|CS|EN)\s*</);
      }
      assert.ok(dialog.includes('hreflang="'+(cs?'en':'cs')+'" href="'+(cs?'':'/cs')+path+'"'));
      assert.equal((dialog.match(/<a /g)||[]).length,1);
      assert.doesNotMatch(dialog,/Deutsch|Español|Français/);
    }
  }
  for(const page of [supportPage,healthDataPage])
    assert.doesNotMatch(await page().text(),/aria-controls="languages"/);
});

const STAGING='https://staging.aurin.health';
const newHome=async path=>worker.fetch(new Request(STAGING+path),{},{waitUntil(){}});

test('the new homepage is on staging only, has its chapters in order and loads only files that exist',async()=>{
  for(const path of ['/','/cs/']){
    const live=await (await worker.fetch(new Request('https://aurin.health'+path),{},{waitUntil(){}})).text();
    assert.doesNotMatch(live,/site\/home\//,'aurin.health keeps today’s overview');
    const response=await newHome(path),html=await response.text(),lang=path==='/'?'en':'cs';
    assert.equal(response.status,200);
    assert.equal(response.headers.get('content-language'),lang);
    assert.ok(html.includes('<html lang="'+lang+'"'));
    assert.doesNotMatch(html,/["(]\/site\/app\//,'its own pictures, so today’s page keeps its own');
    const ids=[...html.matchAll(/<section(?: class="[^"]*")? id="([a-z]+)"/g)].map(m=>m[1]);
    assert.deepEqual(ids,['today','week','muscles','coach','training','health','food','age','devices','privacy','faq','get']);
    // Every link inside the page has its target.
    for(const [,id] of html.matchAll(/href="(?:\/cs)?\/?#([a-z]+)"/g))assert.ok(html.includes('id="'+id+'"'),'#'+id);
    const files=new Set([...html.matchAll(/["(]\/site\/([^"?)]+)/g)].map(m=>m[1]));
    for(const name of ['home.css','home.js','still.css'])for(const [,file] of readFileSync(new URL('../public/site/home/'+name,import.meta.url),'utf8').matchAll(/\/site\/([\w./-]+\.\w+)/g))files.add(file);
    for(const file of files)assert.ok(existsSync(new URL('../public/site/'+file,import.meta.url)),file);
    // The phones show the app in the page's language.
    const shots=[...files].filter(f=>f.startsWith('home/app/'));
    assert.ok(shots.length>=12,'screens: '+shots.length);
    for(const shot of shots)assert.equal(shot.startsWith('home/app/cs/'),lang==='cs',shot);
    // The day on the dial: five hours, and every screen home.js opens in them, in the page's language.
    const words=JSON.parse(html.match(/id="words">(.*?)<\/script>/)[1]);
    assert.equal(words.hours.length,5);
    assert.equal((html.match(/class="hour"/g)||[]).length,5);
    assert.equal(words.reel,lang==='cs'?'/site/home/reel/cs/':'/site/home/reel/');
    const reel=['readiness','training','week','meals','sleep','tonight','coach','coach-ph','coach-old','coach-q','coach-a','coach-type'];
    if(words.long)reel.push('t-readiness','t-sleep','t-tonight','back','info','ask','status');
    for(const name of reel)assert.ok(existsSync(new URL('../public'+words.reel+name+'.webp',import.meta.url)),lang+' '+name);
    assert.doesNotMatch(html,/undefined|\[object/);
    assert.doesNotMatch(html.replace(/<style[\s\S]*?<\/style>/g,''),/·/);
    assert.doesNotMatch(html,/unlimited|neomezen|waitlist|TestFlight|[$€]\s?\d|\d\s?Kč/i);
  }
  // The figure's 72 turns: the light on it and which muscle is where.
  for(const kind of ['s','i'])for(let i=0;i<72;i++)assert.ok(existsSync(new URL(`../public/site/home/figure/${kind}${String(i).padStart(2,'0')}.webp`,import.meta.url)),kind+i);
});

test('a tapped muscle on the new homepage has a workout from the app\u2019s exercises in both languages',async()=>{
  const {homeCopy}=await import('../src/site-home-copy.js'),{EXERCISES}=await import('../src/strength-generator.js');
  const plans=JSON.parse(readFileSync(new URL('../public/site/home/figure/workouts.json',import.meta.url),'utf8'));
  const {names}=homeCopy.en.muscles.app,ids=Object.keys(names);
  assert.deepEqual(Object.keys(homeCopy.cs.muscles.app.names),ids);
  assert.deepEqual(Object.keys(homeCopy.cs.muscles.app),Object.keys(homeCopy.en.muscles.app));
  // home.js looks a pair up in the order of the names.
  for(const [n,first] of ids.entries())for(const key of [first,...ids.slice(n+1).map(second=>first+'+'+second)])for(const free of [30,45,60]){
    const [minutes,list,tired]=plans[key][free];
    assert.ok(minutes>0&&minutes<=free,key+' '+free+': '+minutes+' min');
    assert.ok(list.length&&tired.length,key);
    for(const [i,,reps,sets] of list)assert.ok(plans.ex[i]&&plans.swap[i].length&&reps&&sets,key);
  }
  // A renamed exercise: run scripts/site-home-figure.mjs again.
  for(const name of [...plans.ex,...Object.values(plans.swap).flat().map(([swap])=>swap)])assert.ok(EXERCISES[name],name);
});

test('the new homepage allows only its own script and offers the other language and the App Store',async()=>{
  for(const [path,other] of [['/','/cs/'],['/cs/','/']]){
    const response=await newHome(path),html=await response.text();
    const policy=response.headers.get('content-security-policy').match(/script-src ([^;]+)/)[1];
    assert.equal(policy.trim(),STAGING+'/site/home/home.js');
    assert.equal((html.match(/<script(?! type="application\/(?:ld\+)?json")/g)||[]).length,1);
    assert.match(html,new RegExp('<a href="'+other+'" lang="(?:en|cs)" hreflang="(?:en|cs)">(?:English|Česky)</a>'));
    assert.ok(html.includes('<link rel="canonical" href="https://aurin.health'+path+'"'));
    assert.ok(html.includes('href="'+APP_STORE_URL+'"'));
  }
  const {homeHtml}=await import('../src/site-home.js');
  for(const lang of ['en','cs']){
    const html=homeHtml({lang,store:false,storeUrl:APP_STORE_URL,head:'',footer:'',mark:'',devices:[]});
    assert.doesNotMatch(html,/apps\.apple\.com|qr-app-store|<a[^>]+#download/,'no download before the App Store release');
    assert.match(html,lang==='cs'?/Brzy v App Storu/:/Coming soon to the App Store/);
  }
});

test('the new homepage tells the sample day of the app',async()=>{
  const {homeCopy}=await import('../src/site-home-copy.js');
  const demo=readFileSync(new URL('../ios-native/Aurin/Data/DemoData.swift',import.meta.url),'utf8');
  const today=JSON.parse(demo.replaceAll('\r','').match(/json = """\n([\s\S]*?)\n    """/)[1]);
  const [,run,km]=demo.match(/"minutes": (42),.*?"distanceKm": ([0-9.]+)/);
  const minutes=text=>+(text.match(/(\d+) h/)?.[1]||0)*60+ +(text.match(/(\d+) min/)?.[1]||0);
  const number=text=>+text.replace(/&nbsp;|[^\d]/g,'');
  // The time of day in minutes, both as 10:10 PM and 22:10.
  const clock=text=>{const [,h,m,half]=text.match(/(\d+):(\d+) ?(AM|PM)?/);return (half?h%12+(half==='PM'?12:0):+h)*60+ +m;};
  for(const lang of ['en','cs']){
    const t=homeCopy[lang],slept=`${Math.floor(today.sleep.minutes/60)} h ${today.sleep.minutes%60} min`;
    assert.equal(+t.readiness[1],today.readiness.score);
    assert.ok(t.phones.today.includes(slept)&&t.phones.sleep.includes(slept),slept);
    // The parts of sleep without Awake are the whole night's sleep.
    assert.equal(t.sleep.stages.slice(1).reduce((sum,[,time])=>sum+minutes(time),0),today.sleep.minutes);
    // The chart runs from falling asleep to getting up: all four stages together.
    assert.equal((clock(t.sleep.to)-clock(t.sleep.from)+1440)%1440,t.sleep.stages.reduce((sum,[,time])=>sum+minutes(time),0));
    assert.ok(t.week.run[1].startsWith(lang==='cs'?km.replace('.',','):km));
    assert.equal(t.week.run[2],run);
    assert.equal(t.food.parts.reduce((sum,[,kcal])=>sum+number(kcal),0),number(t.food.sum));
    // Bedtime leaves the time in bed the text asks for; home.js counts with the same.
    const [,hours,rest]=t.sleep.need.replaceAll('&nbsp;',' ').match(/ (9) h (\d+) min/),inBed=hours*60+ +rest;
    assert.equal((clock(t.sleep.alarm[1])-clock(t.sleep.bed[1])+1440)%1440,inBed);
    assert.ok(readFileSync(new URL('../public/site/home/home.js',import.meta.url),'utf8').includes('+alarm.value-'+inBed));
  }
});

test('the terms speak of recipes only once they are on for everyone',async()=>{
  for(const [path,title] of [['/terms','<h2>Recipes</h2>'],['/cs/terms','<h2>Recepty</h2>']]){
    const page=recipes=>termsPage(new Request('https://aurin.health'+path),{recipes}).text();
    assert.ok((await page(true)).includes(title));
    assert.ok(!(await page(false)).includes(title));
  }
});
