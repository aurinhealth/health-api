// Public pages: the Aurin overview on / and the policy pages. They use the iPhone app's light
// palette (ios-native/Shared/Palette.swift): warm paper, white cards, Newsreader headings.
// The overview shows the app's own screens (Training in the hero, then a chapter per tab of the app with its
// screen), taken in CI from the sample data in English.
// When the app changes what a section shows, change the section here too.
// The overview, privacy and terms use /cs/ for Czech. Other public documents are in English.
import {overviewCopy} from './site-overview-copy.js';
import {homeHtml, HOME_SCRIPT} from './site-home.js';
import {DARK_SITE, siteTokens} from './design-system.js';
import {scriptPolicy} from './web-security.js';
import {SITE_ORIGIN, SERVER_HOSTS} from './app-origin.js';


const siteCss = `
@font-face{font-family:Newsreader;src:url(/site/fonts/newsreader.woff2) format("woff2");font-display:swap}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;overflow-x:clip;color-scheme:light;scroll-padding-top:88px}
body{margin:0;background:var(--bg);color:var(--text);font:var(--fs-17)/1.5 var(--sans);-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--primary-text)}
img{max-width:100%}
a,button{touch-action:manipulation}
.icon{width:1.15em;height:1.15em;flex:none;vertical-align:-.2em;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.wrap{max-width:1200px;margin:0 auto;padding:0 40px}
h1,h2,h3{margin:0;font-weight:400;text-wrap:balance}
h1,h2,h3.big{font-family:var(--serif);letter-spacing:-.02em;line-height:1.02}
p{margin:0}
.muted{color:var(--muted)}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
:focus-visible{outline:2px solid var(--primary);outline-offset:3px}
/* The coach's key sentence: green italic, as on the coach cards in the app. */
em.g{font-style:italic;color:var(--green)}
/* For the keyboard: the first Tab shows a link past the nav to the page itself. */
.skip{position:fixed;left:16px;top:12px;z-index:60;padding:10px 16px;border-radius:var(--r-pill);background:var(--button);color:var(--on-button);font-weight:600;text-decoration:none;transform:translateY(-200%)}.skip:focus{transform:none}
main:focus{outline:none}

/* Floating pill navigation: the app's tabs and the way to the App Store. */
.site-head{position:sticky;top:12px;z-index:20;display:flex;justify-content:center;padding:0 16px;margin-top:12px;pointer-events:none}
.pill-nav{pointer-events:auto;display:flex;align-items:center;gap:6px;padding:6px 6px 6px 14px;border:1px solid var(--line);border-radius:var(--r-pill);background:color-mix(in srgb,var(--panel) 80%,transparent);backdrop-filter:saturate(1.4) blur(18px);-webkit-backdrop-filter:saturate(1.4) blur(18px);box-shadow:var(--shadow-float)}
.logo{display:flex;align-items:center;gap:9px;color:var(--text);text-decoration:none;margin-right:10px}
.logo span{font:400 var(--fs-28)/1 var(--serif);letter-spacing:-.01em}
.pill-nav .links{display:flex;gap:2px;margin-right:6px}
.pill-nav .links a{display:flex;align-items:center;min-height:44px;padding:0 12px;border-radius:var(--r-pill);color:var(--muted);text-decoration:none;font-size:var(--fs-14);font-weight:500}
.pill-nav .links a:hover{color:var(--text);background:var(--track)}
.nav-cta,.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border-radius:var(--r-pill);background:var(--button);color:var(--on-button);font-size:var(--fs-14);font-weight:600;text-decoration:none;white-space:nowrap}
.nav-cta:hover,.btn:hover{opacity:.9}
.btn{min-height:52px;padding:0 28px;font-size:var(--fs-17)}
/* The App Store badge: Apple's artwork, unchanged, once on the page. */
.badge{display:inline-block}.badge img{display:block;height:52px;width:auto}

/* Shared pieces of the overview. */
.kick{font-size:var(--fs-12);font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--muted);margin-bottom:16px}
h2{font-size:clamp(var(--fs-44),4.6vw,var(--fs-64));line-height:1.02;letter-spacing:-.02em}
/* A screen of the app: CI's screenshot of the sample day inside Apple's own iPhone 18 Pro bezel (Apple Design
   Resources; Apple's marketing guidelines ask for its bezels and forbid drawn, cropped, tilted or covered ones). The
   shot has no status bar, so a 9:41 bar over the screen's own top colour takes its place. */
.phone{position:relative;width:340px;max-width:100%;aspect-ratio:675/1380}
.phone::after{content:"";position:absolute;inset:0;background:url(/site/iphone.webp) 0 0/100% 100% no-repeat;pointer-events:none}
.phone .scr{position:absolute;left:5.33%;top:2.5%;width:89.33%;height:95.07%;overflow:hidden;border-radius:13%/6%;background:var(--s) 0 0/100% 4000%}
@media (prefers-color-scheme:dark){.phone .scr{background-image:var(--sd,var(--s))}}
.phone .sb{display:flex;align-items:center;justify-content:space-between;height:6.5%;padding:0 9% 0 13%;color:var(--text);font:600 var(--fs-14)/1 -apple-system,system-ui,sans-serif}
.phone .sb svg{height:12px;width:auto;fill:currentColor}
.phone img{display:block;width:100%;height:auto}
.phone.s{width:300px}

/* Hero (Astra's redesign, 2026-12-12): the line, the badge and the coach's card on the left, the week in Training
   on the right in Apple's bezel. */
.hero{position:relative;padding:64px 0 88px;overflow:clip}
.hero::before{content:"";position:absolute;right:-160px;top:-80px;width:900px;height:900px;border-radius:50%;background:radial-gradient(circle,var(--glow-today) 0,transparent 65%);pointer-events:none}
.hgrid{position:relative;display:grid;grid-template-columns:1.05fr .95fr;gap:40px;align-items:center}
.hero h1{font-size:clamp(var(--fs-44),4.4vw,var(--fs-64));line-height:1.02;letter-spacing:-.025em}
.hero h1 em{display:block;margin-top:6px;font-size:.62em}
/* The four sports in their colours from the app (Ride, Run, Swim, Gym), light and dark. */
.sports{display:flex;flex-wrap:wrap;gap:8px;margin:24px 0 0;padding:0;list-style:none}
.sports li{display:flex;align-items:center;gap:7px;padding:5px 12px;border-radius:var(--r-pill);background:color-mix(in srgb,currentColor 13%,transparent);color:var(--c);font-size:var(--fs-14);font-weight:600}
.sports li span{color:var(--text)}
.sports li::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
.sports .ride{--c:#7657D6}.sports .run{--c:#C8600A}.sports .swim{--c:#0B7FAB}.sports .gym{--c:#1F6B52}
@media (prefers-color-scheme:dark){.sports .ride{--c:#B7A0F5}.sports .run{--c:#FF9238}.sports .swim{--c:#5CC8E8}.sports .gym{--c:#8FE6C4}}
.lead{max-width:520px;margin:24px 0 32px;font-size:var(--fs-20);line-height:1.5;color:var(--sec)}
.stage{position:relative;display:flex;flex-direction:column;align-items:center}
.get{display:flex;align-items:center;gap:20px}
.soon{display:inline-flex;align-items:center;gap:10px;font-size:var(--fs-17);font-weight:600;color:var(--green)}
.soon::before{content:"";width:9px;height:9px;border-radius:50%;background:currentColor;box-shadow:0 0 0 5px color-mix(in srgb,currentColor 12%,transparent)}
.get{flex-wrap:wrap}
.get .soon{margin-left:5px}
.get .more{margin:0}
.qr{display:flex;align-items:center;gap:12px;font-size:var(--fs-14);color:var(--sec)}
.qr img{display:block;width:116px;height:116px;padding:8px;background:#fff;border-radius:var(--r-16)}
.final .soon{margin-top:24px}
.coach .h span{margin-left:auto}
.coach details{margin-top:14px;margin-bottom:-10px;border-top:1px solid var(--line)}
.coach summary{cursor:pointer;padding:12px 0;color:var(--green);font-size:var(--fs-14);font-weight:600}
.coach details p{padding-bottom:10px;text-wrap:initial;font:var(--fs-17)/1.5 var(--sans);color:var(--sec)}
.coach{max-width:460px;margin-top:24px;padding:18px 20px;border-radius:var(--r-22);background:var(--panel);box-shadow:0 0 0 1px var(--line),var(--shadow-float)}
.coach .h{display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:var(--fs-14);color:var(--muted)}
.coach p{text-wrap:balance;font:400 var(--fs-20)/1.35 var(--serif)}

/* Works with: the watches and rings Aurin reads, as names, or their makers' own wordmark where they allow it. */
.works{padding:24px 0 40px;text-align:center}
.works h2{font-size:clamp(var(--fs-28),3.4vw,var(--fs-44))}
.works ul{display:grid;grid-template-columns:repeat(4,1fr);gap:24px;max-width:880px;margin:28px auto 0;padding:0;list-style:none}
.works li{display:flex;flex-direction:column;align-items:center;gap:6px}
.works .nm{display:flex;align-items:center;height:28px;font-size:var(--fs-20);font-weight:600;letter-spacing:-.01em}
.works small{font-size:var(--fs-14);color:var(--muted)}
.works .wm img{display:block;height:18px;width:auto}.works .wm.ultrahuman img{height:14px}
.works p{max-width:720px;margin:18px auto 0;color:var(--sec)}

/* How it works: three short steps in a row, no cards. */
.how{padding:24px 0 40px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:32px;margin:16px 0 0;padding:20px 0 0;border-top:1px solid var(--line);list-style:none}
.steps li{display:grid;grid-template-columns:auto 1fr;gap:4px 14px}
.steps .n{grid-row:span 2;font:400 var(--fs-28)/1.1 var(--serif);color:var(--green)}
.steps h3{font:400 var(--fs-20)/1.3 var(--serif)}
.steps p{color:var(--sec)}
.ch .big{display:block;margin-bottom:12px;color:var(--text)}.ch .big b{font:400 var(--fs-44)/1.1 var(--serif);color:var(--green)}

/* Chapters, one per tab of the app in its order: the words on one side, the screen on the other over the tab's glow. */
.ch{position:relative;padding:80px 0;overflow:clip}
.ch::before{content:"";position:absolute;inset:0;background:radial-gradient(ellipse 55% 45% at 70% 50%,var(--glow) 0,transparent 70%);pointer-events:none}
.ch.rev::before{background:radial-gradient(ellipse 55% 45% at 30% 50%,var(--glow) 0,transparent 70%)}
.cgrid{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:64px;align-items:center}
.cgrid>.vis{display:flex;justify-content:center;gap:24px}
.ch.rev .cgrid>.vis{order:-1}
.tag{display:inline-block;margin-bottom:18px;padding:6px 12px;border-radius:var(--r-pill);background:var(--glow);color:var(--tone);font-size:var(--fs-14);font-weight:600}
.ch .t{max-width:480px;margin-top:22px;font-size:var(--fs-20);line-height:1.55;color:var(--sec)}
.ch .foot{max-width:480px;margin-top:18px;font-size:var(--fs-14);color:var(--muted)}

/* Muscles: the app's 3D figure (Muscle3D.swift). The model is licensed and stays out of the page: the
   figure is drawn ahead from 72 sides (scripts/render-muscles-site.html), and a map per side says which
   muscle each pixel is, so dragging turns it and a tap names the muscle as the app's bubble does. */
.muscles .key{display:flex;flex-wrap:wrap;gap:18px;margin-top:24px;font-size:var(--fs-14);color:var(--muted)}
.muscles .key span{display:inline-flex;align-items:center;gap:7px}
.muscles .key i{width:9px;height:9px;border-radius:50%;background:var(--c)}
.muscles .hint{position:absolute;left:0;right:0;bottom:-30px;margin:0;text-align:center;font-size:var(--fs-14);color:var(--muted);pointer-events:none;transition:opacity .4s}
.fig{position:relative;margin:0 auto 36px;width:min(420px,100%,calc((100svh - 120px) * .64));aspect-ratio:640/1000;touch-action:pan-y;cursor:grab;-webkit-user-select:none;user-select:none}
.fig canvas{display:block;width:100%;height:100%}
.fig .bubble{position:absolute;z-index:2;display:flex;gap:12px;align-items:center;padding:10px 12px 10px 14px;border:1px solid var(--line);border-radius:var(--r-16);background:color-mix(in srgb,var(--panel) 86%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:var(--shadow-float);font:inherit;text-align:left;white-space:nowrap;cursor:pointer;transform:translate(-50%,-100%) scale(.85);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .25s,transform .25s cubic-bezier(.16,1,.3,1),visibility .25s}
.fig .bubble.on{opacity:1;visibility:visible;transform:translate(-50%,-100%);pointer-events:auto}
.fig .bubble b{display:block;font-size:var(--fs-17);font-weight:600;color:var(--text)}
.fig .bubble span{font-size:var(--fs-14)}
.fig .bubble .icon{color:var(--muted);width:14px;height:14px}
/* For the keyboard: every muscle as a button (the figure turns and is tapped with a pointer); they show once one has focus. */
.mpick{display:flex;flex-wrap:wrap;gap:8px;margin-top:24px}
.mpick:not(:focus-within){position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.mpick button{padding:6px 12px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--panel);font:inherit;font-size:var(--fs-14);color:var(--text);cursor:pointer}
.muscle-card{position:fixed;inset:0;z-index:30;overscroll-behavior:contain;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--bg) 60%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .35s,visibility .35s}
.muscle-card.on{opacity:1;visibility:visible;pointer-events:auto;transition:opacity .35s}
.muscle-card .card{width:min(400px,calc(100% - 32px));padding:20px;border-radius:var(--r-22);background:var(--bg);text-align:left;box-shadow:var(--shadow-float);transform:scale(.94);transition:transform .45s cubic-bezier(.16,1,.3,1)}
.muscle-card.on .card{transform:none}
.muscle-card .zoom{height:220px;border-radius:var(--r-16);background:var(--panel) center/cover no-repeat}
.muscle-card h3{font:400 var(--fs-28)/1.1 var(--serif);margin:16px 0 4px}
.muscle-card .close{float:right;width:44px;height:44px;margin:-10px -10px 6px 10px;border:0;border-radius:50%;background:var(--track);color:var(--text);font-size:var(--fs-20);cursor:pointer}

/* Your data: four short promises from the privacy policy. */
.data,.questions{padding:96px 0 0}
.priv{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:34px}
.priv div{padding:22px;border-radius:var(--r-22);background:var(--panel);box-shadow:var(--shadow-card);color:var(--sec)}
.priv h3{margin-bottom:6px;font:400 var(--fs-20)/1.2 var(--serif);color:var(--text)}
.more{display:inline-flex;align-items:center;gap:4px;min-height:44px;margin-top:12px;font-weight:600;text-decoration:none}
/* Questions: each answer under its question, readable without a tap. */
.faq{margin-top:34px;border-top:1px solid var(--line)}
.faq div{display:grid;grid-template-columns:1fr 1.4fr;gap:30px;padding:22px 0;border-bottom:1px solid var(--line)}
.faq h3{font:400 var(--fs-20)/1.3 var(--serif)}
.faq p{color:var(--sec)}
.google{padding-top:40px}
/* The Google Health disclosure, when it is on the homepage (GOOGLE_DISCLOSURE_ON_HOME), folded under one line
   (Petr 2026-11-03): its text is in the page, word for word, and opens on a tap without JS. */
.disclosure{max-width:680px;margin:0 auto;text-align:left}
.disclosure summary{display:flex;justify-content:center;align-items:center;gap:8px;min-height:44px;font-size:var(--fs-14);font-weight:600;color:var(--muted);cursor:pointer;list-style:none}
.disclosure summary::-webkit-details-marker{display:none}
.disclosure summary::after{content:"";width:7px;height:7px;margin-top:-3px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);transition:transform .3s}
.disclosure[open] summary::after{transform:translateY(3px) rotate(-135deg)}
.disclosure .card{margin-top:16px;padding:24px 26px;border-radius:var(--r-22);background:var(--panel);box-shadow:var(--shadow-card)}
.disclosure p{font-size:var(--fs-14);line-height:1.55;color:var(--muted);margin-bottom:12px}

/* The end: the line once more and the way to the App Store. */
.final{padding:120px 0 96px;text-align:center}
.final h2,.final h1{max-width:760px;margin:0 auto}
.final p{max-width:560px;margin:18px auto 0;color:var(--sec)}
.final .btn{margin-top:28px}

/* Footer: the wellness line, four short groups, then Apple's trademark line. */
.site-foot{border-top:1px solid var(--line);padding:40px 0 48px;color:var(--muted);font-size:var(--fs-14)}
.site-foot .well{max-width:760px}
.site-foot .top{display:grid;grid-template-columns:repeat(4,1fr);gap:24px;margin:28px 0}
.site-foot h3{margin-bottom:10px;font-size:var(--fs-12);font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.site-foot ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.site-foot a{display:inline-block;padding:4px 0;color:var(--sec);text-decoration:none}.site-foot a:hover{color:var(--text)}
.site-foot .base{display:flex;flex-wrap:wrap;gap:6px 24px;justify-content:space-between;padding-top:20px;border-top:1px solid var(--line);font-size:var(--fs-12)}

.doc{max-width:760px;padding:72px 24px 96px}
.doc h1{font-size:var(--fs-44);margin:0 0 24px}
.doc h2{font-family:inherit;font-size:var(--fs-20);font-weight:600;line-height:1.25;letter-spacing:-.01em;margin:40px 0 10px}
.doc p{color:var(--sec);margin-bottom:12px}
.doc ul,.doc ol{color:var(--sec);margin:0 0 12px;padding-left:22px}.doc li{margin-bottom:6px}

/* Phones: glass is redrawn on every scrolled frame there and makes the scroll stutter, so it is drawn flat. */
@media (hover:none),(max-width:960px){
  .site *{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
  .pill-nav{background:var(--panel)}
}
/* Tablet: one column, the screen under the words, everything centred. */
@media (max-width:1000px){
  .wrap{padding:0 32px}
  .hgrid,.cgrid{grid-template-columns:minmax(0,1fr);gap:48px}
  .hgrid>div:first-child,.cgrid>div:not(.vis){text-align:center}
  .lead,.ch .t,.ch .foot{margin-left:auto;margin-right:auto}
  .hero .coach{margin-left:auto;margin-right:auto;text-align:left}
  .get{justify-content:center}
  .ch.rev .cgrid>.vis{order:0}
  .muscles .key{justify-content:center}
  .sports{justify-content:center}
  .hero{padding:48px 0 72px}
  .ch{padding:72px 0}
  .priv{grid-template-columns:repeat(2,1fr)}
}
.locale[hidden]{display:none}
.locale{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 10px;border-radius:var(--r-pill);color:var(--sec);background:none;border:0;cursor:pointer}
.flag{display:block;border-radius:2px;box-shadow:0 0 0 1px var(--line)}
.locale:hover,.locale[aria-expanded=true]{background:var(--track)}
.locale[aria-expanded=true] .chevron{transform:rotate(180deg)}
.languages{position:fixed;inset:var(--top) var(--right) auto auto;margin:0;width:max-content;max-width:calc(100vw - var(--right) - 12px);max-height:calc(100dvh - var(--top) - 12px);overflow:auto;overscroll-behavior:contain;border:1px solid var(--line);border-radius:var(--r-16);padding:5px;background:var(--panel);color:var(--text);box-shadow:var(--shadow-float)}
.languages::backdrop{background:transparent}
.languages button{display:none}
.languages nav{display:flex;flex-wrap:wrap;justify-content:center;gap:4px}
.languages nav a,.languages button,.site-head noscript a{align-items:center;justify-content:center;width:48px;height:44px;border-radius:var(--r-12)}
.languages nav a,.site-head noscript a{display:flex}
.languages nav a:hover,.languages button:hover{background:var(--track)}
.languages :focus-visible{outline-offset:-2px}
html:has(.languages[open]){overflow:hidden}
@media(max-width:700px){
  .locale{padding:0 7px;gap:4px}
  .languages{inset:auto 0 0;width:100%;max-width:100%;max-height:90dvh;padding:14px 12px max(16px,env(safe-area-inset-bottom));border-radius:var(--r-22) var(--r-22) 0 0}
  .languages[open]{display:flex;align-items:center;justify-content:center;gap:8px}
  .languages::backdrop{background:color-mix(in srgb,black 25%,transparent)}
  .languages button{display:flex;order:1;flex:none;border:0;color:inherit;background:var(--track);cursor:pointer}
  .languages nav a{height:48px}
  .languages .flag{width:33px;height:22px}
}
@media(max-width:700px) and (prefers-reduced-motion:no-preference){
  .languages[open]{animation:show-languages .2s ease-out}
  @keyframes show-languages{from{transform:translateY(100%)}}
}
h1,h2,h3,.lead,.coach p{text-wrap:balance}
.wrap,.cgrid>div,.hgrid>div,.site-foot nav{min-width:0}
.doc,.site-foot,.questions,.ch,.hero{overflow-wrap:anywhere}
@media (max-width:880px){.pill-nav .links{display:none}}
@media (max-width:390px){
  .site-head{padding:0 6px}
  .pill-nav{gap:2px;padding-left:9px}
  .logo{margin-right:0;gap:5px}
  .links+.nav-cta{margin-left:8px}
  .nav-cta{padding:0 12px}
  .sports{gap:5px}
  .sports li{padding:5px 8px;gap:4px}
  .coach .h{flex-wrap:wrap;gap:4px}
  .muscles .key{gap:8px}
}
@media (max-width:359px){
  .sports:lang(cs){display:grid;grid-template-columns:repeat(2,max-content)}
  .hero h1,.ch h2,.final h2,.doc h1{font-size:2.2rem}
}
/* Phone: 16 px from the edges, the steps and cards stacked, one Health screen. */
@media (max-width:700px){
  .wrap{padding:0 16px}
  .doc{padding:40px 16px 72px}
  .hgrid>div:first-child,.cgrid>div:not(.vis){text-align:left}
  .sports{justify-content:flex-start}
  .get{justify-content:flex-start}.hero .coach{margin-left:0}
  .hero .coach{margin-top:18px;padding:16px}
  .hero .sports{margin-top:14px}
  .get{row-gap:4px}
  .ch{padding:40px 0}
  .cgrid{gap:28px}
  .steps{gap:20px}
  .lead,.ch .t{font-size:var(--fs-17)}
  .steps,.priv,.site-foot .top{grid-template-columns:1fr}
  .site-foot .top{grid-template-columns:1fr 1fr}
  .faq div{grid-template-columns:1fr;gap:8px}
  .works ul{grid-template-columns:1fr 1fr}.works .wm img{height:16px}.works .wm.ultrahuman img{height:13px}
  .qr{display:none}
  .phone,.phone.s{width:300px}
  .hero{padding:32px 0 36px}.hgrid{gap:22px}.lead{margin:16px 0 18px}
  /* Health shows tonight's sleep need on a phone, Aurin age stays on bigger screens. */
  .pair .phone:last-child{display:none}
  .data,.questions{padding-top:72px}
  .final{padding:88px 0 72px}
}
`;

// Language of the app-facing pages (sign-in by e-mail, shared workouts): ?lang= in the link, then
// the lw-lang cookie (shared with the app), then the browser's first language (Czech or Slovak → cs,
// anything else → en). Public pages use the URL instead, see pageLang.
export function siteLang(request) {
  const url = new URL(request.url), asked = url.searchParams.get('lang');
  if (asked === 'cs' || asked === 'en') return asked;
  const cookie = /(?:^|;\s*)lw-lang=(cs|en)/.exec(request.headers.get('cookie') || '');
  return cookie ? cookie[1] : deviceLang(request);
}
function deviceLang(request) {
  const first = (request.headers.get('accept-language') || 'cs').split(',')[0].trim().toLowerCase();
  return /^(cs|sk)\b/.test(first) ? 'cs' : 'en';
}

// The Aurin mark (Rovnováha): the load half over the recovery half, offset as in the app icon.
const mark = width => `<svg class="mark" viewBox="6 10 88 80" width="${width}" height="${Math.round(width * 80 / 88)}" aria-hidden="true"><path d="M6 46A36 36 0 0 1 78 46Z" fill="var(--logo-load)"/><path d="M22 54A36 36 0 0 0 94 54Z" fill="var(--logo-recovery)"/></svg>`;

// The App Store: the official badge (Apple's artwork, unchanged, once on the page: black on the light site, white
// in dark mode) in the hero, plain "Get the app" buttons in the nav and at the end.
// On since 1.1.1 is in the App Store.
const APP_STORE_LIVE = true;
// The homepage (site-home.js). Off, aurin.health goes back to the overview it had before 1.1.1.
const NEW_HOME = true;
const soon = cs => `<span class="soon">${cs ? "Brzy v App Storu" : "Coming soon to the App Store"}</span>`;
export const APP_STORE_URL = 'https://apps.apple.com/app/id6827125354';
const BADGE_IMG = '<img src="/site/badges/app-store-black.svg" alt="Download on the App Store" width="156" height="52">';
const BADGE = `<a class="badge" href="${APP_STORE_URL}">${DARK_SITE ? `<picture><source srcset="/site/badges/app-store-white.svg" media="(prefers-color-scheme:dark)">${BADGE_IMG}</picture>` : BADGE_IMG}</a>`;
// The sports, in the app's order, with their colours (.sports).
export const SPORTS = [['ride', 'Ride'], ['run', 'Run'], ['swim', 'Swim'], ['gym', 'Gym']];
// The sample Thursday's morning run and evening gym session (DemoData.swift and gym-day.webp).
export const HERO_COACH = overviewCopy.en.coach;

const siteLanguages = {cs:'Čeština', en:'English'};
// Inline artwork also renders on systems without flag emoji.
const usFlag = Array.from({length:7},(_,i) => `<rect width="30" height="1.54" y="${(i*40/13).toFixed(2)}" fill="rgb(178,34,52)"/>`).join('')
  + '<path fill="rgb(60,59,110)" d="M0 0h13v10.77H0z"/>'
  + Array.from({length:9},(_,i) => `<path stroke="white" stroke-width=".92" stroke-linecap="round" stroke-dasharray="0 2.16" d="M${i%2 ? 2.16 : 1.08} ${1+i*1.1}h${i%2 ? 9 : 11}"/>`).join('');

const languageFlags = {
  cs: '<path fill="rgb(215,20,26)" d="M0 10h30v10H0z"/><path fill="rgb(17,69,126)" d="M0 0l15 10L0 20z"/>',
  en: usFlag
};
function languageFlag(code) {
  const shape = languageFlags[code];
  return `<svg class="flag" aria-hidden="true" width="27" height="18" viewBox="0 0 30 20"><path fill="white" d="M0 0h30v20H0z"/>${shape}</svg>`;
}
function languageOption(code, path) {
  const name = siteLanguages[code];
  return `<a lang="${code}" hreflang="${code}" href="${code === 'en' ? '' : '/' + code}${path}" aria-label="${name}" title="${name}">${languageFlag(code)}</a>`;
}
function languagePicker(lang, path) {
  const title = lang === 'cs' ? 'Jazyk' : 'Language';
  const options = Object.keys(siteLanguages).filter(code => code !== lang).map(code => languageOption(code, path)).join('');
  return `<dialog class="languages" id="languages" aria-label="${title}">
<button type="button" aria-label="${lang === 'cs' ? 'Zavřít' : 'Close'}"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 4l10 10M14 4 4 14"/></svg></button>
<nav aria-label="${title}">${options}</nav></dialog>`;
}


const siteScript = `<script>(function(){
var picker=document.getElementById('languages'),trigger=document.querySelector('button.locale');
if(picker && trigger && picker.showModal){
  trigger.hidden=false;
  var place=function(){
    var rect=trigger.getBoundingClientRect();
    picker.style.setProperty('--right',Math.max(12,innerWidth-rect.right)+'px');
    picker.style.setProperty('--top',rect.bottom+14+'px');
  };
  trigger.addEventListener('click',function(){
    place();
    picker.showModal();
    trigger.setAttribute('aria-expanded','true');
    window.addEventListener('resize',place);
  });
  picker.querySelector('button').addEventListener('click',function(){picker.close()});
  picker.addEventListener('click',function(event){
    if(event.target!==picker)return;
    var box=picker.getBoundingClientRect();
    if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)picker.close();
  });
  picker.addEventListener('close',function(){
    trigger.setAttribute('aria-expanded','false');
    window.removeEventListener('resize',place);
    trigger.focus({preventScroll:true});
  });
  window.addEventListener('pagehide',function(){if(picker.open)picker.close()});
}
// Muscles: frame k of 72 is the figure turned k × 5°; ids.png holds, per frame, which muscle each pixel is
// (a quarter of the size, the index in NAMES). The frames load when the figure comes near.
var fig=document.querySelector('.fig');if(!fig)return;
var N=72,IW=160,IH=250,base=fig.dataset.base,rm=matchMedia('(prefers-reduced-motion: reduce)'),still=rm.matches;if(rm.addEventListener)rm.addEventListener('change',function(e){still=e.matches;});
var NAMES=['quads','hamstrings','glutes','calves','adductors','abductors','chest','back','lower_back','traps','shoulders','side_delts','rear_delts','biceps','triceps','forearms','core','other','bone'];
var LABEL={quads:'Quads',hamstrings:'Hamstrings',glutes:'Glutes',calves:'Calves',adductors:'Adductors',abductors:'Abductors',chest:'Chest',back:'Back',lower_back:'Lower back',traps:'Traps',shoulders:'Shoulders',side_delts:'Side delts',rear_delts:'Rear delts',biceps:'Biceps',triceps:'Triceps',forearms:'Forearms',core:'Core'};
var TIRED='var(--rust)',RECOVERING='var(--amber)',RESTED=['rested','var(--green)'];
var STATE={glutes:['26% recovered, fully rested in 2 days',TIRED],hamstrings:['35% recovered, fully rested in 2 days',TIRED],quads:['37% recovered, fully rested in 2 days',TIRED],
 calves:['47% recovered, fully rested tomorrow',TIRED],chest:['61% recovered, fully rested today',RECOVERING],back:['61% recovered, fully rested today',RECOVERING]};
if(document.documentElement.lang==='cs'){
 LABEL={quads:'Přední strana stehen',hamstrings:'Zadní strana stehen',glutes:'Hýždě',calves:'Lýtka',adductors:'Vnitřní strana stehen',abductors:'Vnější strana stehen',chest:'Hrudník',back:'Záda',lower_back:'Bedra',traps:'Trapézy',shoulders:'Ramena',side_delts:'Střední delty',rear_delts:'Zadní delty',biceps:'Biceps',triceps:'Triceps',forearms:'Předloktí',core:'Střed těla'};
 RESTED=['Po odpočinku',RESTED[1]];
 STATE={glutes:['26 %, za 2 dny',TIRED],hamstrings:['35 %, za 2 dny',TIRED],quads:['37 %, asi za 2 dny',TIRED],
 calves:['47 %, asi zítra',TIRED],chest:['61 %, dnes',RECOVERING],back:['61 %, dnes',RECOVERING]};
}
var cv=fig.querySelector('canvas'),cx=cv.getContext('2d',{willReadFrequently:true}),bub=fig.querySelector('.bubble'),hint=document.querySelector('.muscles .hint'),card=document.querySelector('.muscle-card');
var frames=[],ids=null,cur=0,vel=0,sel=null,spin=!still,drag=null,shown=-1,running=false;
function load(){if(frames.length)return;
 for(var i=0;i<N;i++){var im=new Image();im.decoding='async';im.onload=draw;im.src=base+'f'+(i<10?'0':'')+i+'.webp';frames.push(im);}
 var map=new Image();map.onload=function(){var c=document.createElement('canvas');c.width=map.width;c.height=map.height;var g=c.getContext('2d');g.drawImage(map,0,0);ids=g.getImageData(0,0,c.width,c.height);};map.src=base+'ids.png';}
function at(){return ((Math.round(cur)%N)+N)%N;}
function idAt(k,x,y){return ids?ids.data[((Math.floor(k/9)*IH+y)*ids.width+(k%9)*IW+x)*4]:255;}
// The app dims the other muscles to 62 % and lights the one tapped.
function ok(im){return im&&im.complete&&im.naturalWidth;}
// Between two frames the next one fades in by how far the turn is past this one, so the 5° steps don't show.
function draw(){var k=at(),im=frames[k];if(!ok(im))return;
 if(sel===null&&!still){var f=Math.floor(cur),k0=((f%N)+N)%N,a=frames[k0],b=frames[(k0+1)%N],t=cur-f;
  if(ok(a)){shown=cur;cx.clearRect(0,0,640,1000);cx.drawImage(a,0,0);if(t>.02&&ok(b)){cx.globalAlpha=t;cx.drawImage(b,0,0);cx.globalAlpha=1;}return;}}
 shown=cur;cx.clearRect(0,0,640,1000);cx.drawImage(im,0,0);if(sel===null||!ids)return;
 var d=cx.getImageData(0,0,640,1000),p=d.data;
 for(var y=0;y<1000;y++){var iy=Math.min(IH-1,(y*IH/1000)|0);for(var x=0;x<640;x++){var o=(y*640+x)*4;if(!p[o+3])continue;
  var f=idAt(k,x>>2,iy)===sel?1.25:.62;p[o]*=f;p[o+1]*=f;p[o+2]*=f;}}
 cx.putImageData(d,0,0);}
function close(){sel=null;bub.classList.remove('on');draw();}
function tick(){if(!running)return;
 if(!drag){if(spin)cur+=.12;else{cur+=vel;vel*=.92;if(Math.abs(vel)<.002)vel=0;}}
 if(sel===null?cur!==shown:at()!==Math.round(shown)){if(sel!==null&&Math.abs(vel)>.05)close();else draw();}
 requestAnimationFrame(tick);}
if('IntersectionObserver' in window)new IntersectionObserver(function(es){var on=es[0].isIntersecting;if(on)load();if(on&&!running){running=true;requestAnimationFrame(tick);}else if(!on)running=false;},{rootMargin:'50% 0px'}).observe(fig);
else{load();running=true;requestAnimationFrame(tick);}
fig.addEventListener('pointerdown',function(e){if(e.target.closest('.bubble'))return;drag={x:e.clientX,c:cur,moved:false};spin=false;vel=0;hint.style.opacity=0;});
addEventListener('pointermove',function(e){if(!drag)return;var dx=e.clientX-drag.x;if(Math.abs(dx)>4)drag.moved=true;
 var next=drag.c-dx/fig.clientWidth*40;vel=(next-cur)*.5;cur=next;if(drag.moved&&sel!==null)close();});
addEventListener('pointerup',function(e){if(!drag)return;var moved=drag.moved;drag=null;if(moved)return;
 var r=cv.getBoundingClientRect(),g=idAt(at(),Math.floor((e.clientX-r.left)/r.width*IW),Math.floor((e.clientY-r.top)/r.height*IH)),name=NAMES[g];
 if(!LABEL[name])return close();
 sel=g;vel=0;draw();var st=STATE[name]||RESTED,f=fig.getBoundingClientRect();
 bub.querySelector('b').textContent=LABEL[name];var t=bub.querySelector('.txt>span:last-child');t.textContent=st[0];t.style.color=st[1];
 bub.style.left=Math.min(Math.max(e.clientX-f.left,115),f.width-115)+'px';bub.style.top=Math.max(60,e.clientY-f.top-16)+'px';
 bub.dataset.id=name;bub.classList.add('on');});
// The bubble opens the muscle as its detail does in the app: the figure close on it, its name and how rested.
// Closing it goes back to what opened it: the bubble, or the muscle's button.
var opener=null;
function open(name,from){var st=STATE[name]||RESTED;opener=from;
 card.querySelector('.zoom').style.backgroundImage='url('+base+'z-'+name+'.webp)';card.querySelector('h3').textContent=LABEL[name];
 var p=card.querySelector('.state');p.textContent=st[0];p.style.color=st[1];card.classList.add('on');card.querySelector('.close').focus();}
bub.addEventListener('click',function(){open(bub.dataset.id,bub);});
var pick=document.querySelector('.mpick');
Object.keys(LABEL).forEach(function(name){var b=document.createElement('button');b.type='button';b.textContent=LABEL[name];
 b.addEventListener('click',function(){open(name,b);});pick.appendChild(b);});
function hide(){card.classList.remove('on');if(opener)opener.focus();opener=null;}
card.addEventListener('click',function(e){if(e.target===card||e.target.closest('.close'))hide();});
addEventListener('keydown',function(e){if(!card.classList.contains('on'))return;
 if(e.key==='Escape')hide();else if(e.key==='Tab'){e.preventDefault();card.querySelector('.close').focus();}});
})();</script>`;

// The app's tabs, as the nav and the footer link to their chapters.
const TABS = [['today', 'Today'], ['coach', 'Coach'], ['training', 'Training'], ['food', 'Food'], ['health', 'Health']];
const tabsOf = lang => lang === 'cs' ? [['today','Dnes'],['coach','Kouč'],['training','Trénink'],['food','Jídlo'],['health','Zdraví']] : TABS;

// The share image (link previews on X, Facebook, LinkedIn, Slack, iMessage). The networks keep an image
// for days by its URL, so ?v= goes up whenever the pictures are rendered again (scripts/site-home-share.mjs).
const shareImage = lang => `/site/og-${lang}.jpg?v=19`;
const SHARE_IMAGE_ALT = 'Aurin: Ready for today? A dial with a readiness of 78, good, in your usual range.';

// What every page of the site says about itself to browsers, search engines and link previews.
function siteHead({title, description, lang, origin, path, czech, index = true, jsonLd = null}) {
  const alt = lang === 'cs' ? 'Aurin: Co dnes zvládneš? Kruh s připraveností 78, dobrá, v obvyklém rozmezí.' : SHARE_IMAGE_ALT;
  const self = `${origin}${lang === 'cs' ? '/cs' : ''}${path}`;
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${DARK_SITE ? '<meta name="theme-color" content="#F3EFE8" media="(prefers-color-scheme:light)">\n<meta name="theme-color" content="#1B1D20" media="(prefers-color-scheme:dark)">' : '<meta name="theme-color" content="#F3EFE8">'}
<title>${title}</title>
<meta name="description" content="${description}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${self}">
<meta property="og:site_name" content="Aurin">
<meta property="og:image" content="${origin}${shareImage(lang)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${alt}">
<meta property="og:locale" content="${lang === 'cs' ? 'cs_CZ' : 'en_US'}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@aurin_health">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${origin}${shareImage(lang)}">
<meta name="twitter:image:alt" content="${alt}">
<link rel="canonical" href="${self}">
${czech ? `<link rel="alternate" hreflang="en" href="${origin}${path}">\n<link rel="alternate" hreflang="cs" href="${origin}/cs${path}">` : ''}
${index ? '' : '<meta name="robots" content="noindex">'}
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
<link rel="icon" href="/logo.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-96.png" type="image/png" sizes="96x96">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/site/fonts/newsreader.woff2" as="font" type="font/woff2" crossorigin>`;
}

// `tabs`: the sections the footer links on the homepage, [id, name].
function siteFooter(lang, tabs) {
  const cs = lang === 'cs', home = cs ? '/cs/' : '/';
  return `<footer class="site-foot"><div class="wrap">
<p class="well">${cs ? 'Aurin pomáhá s tréninkem a péčí o zdraví. Není to zdravotnický prostředek. Připravenost, Aurin Age a další hodnoty jsou odhady. O svém zdraví se poraď s lékařem.' : `Aurin is a wellness and training app, not a medical device. Readiness, Aurin age and other numbers are estimates, not medical advice. Check with a doctor before making medical decisions.`}</p>
<div class="top">
<nav aria-label="Aurin"><h3 translate="no">Aurin</h3><ul>${tabs.map(([id, name]) => `<li><a href="${home}#${id}">${name}</a></li>`).join('')}</ul></nav>
${cs ? `<nav aria-label="Dokumenty"><h3>Dokumenty</h3><ul><li><a href="/cs/privacy">Soukromí</a></li><li><a href="/cs/terms">Podmínky</a></li><li><a href="/health-data" hreflang="en">Zdravotní údaje (EN)</a></li></ul></nav>
<nav aria-label="English" lang="en"><h3>English</h3><ul><li><a href="/">Overview</a></li><li><a href="/privacy">Privacy Policy</a></li><li><a href="/terms">Terms of Use</a></li><li><a href="/health-data">Consumer Health Data</a></li></ul></nav>
<nav aria-label="Pomoc"><h3>Pomoc</h3><ul><li><a href="/support" hreflang="en">Podpora (EN)</a></li><li><a href="/support#problem" hreflang="en">Nahlásit problém (EN)</a></li><li><a href="mailto:${CONTACT_EMAIL}">Napiš nám</a></li><li><a href="https://x.com/aurin_health" rel="me noopener">Aurin na X</a></li></ul></nav>` : `
<nav aria-label="Documents"><h3>Legal</h3><ul><li><a href="/privacy">Privacy Policy</a></li><li><a href="/terms">Terms of Use</a></li><li><a href="/health-data">Consumer Health Data</a></li></ul></nav>
<nav aria-label="Česky" lang="cs"><h3>Česky</h3><ul><li><a href="/cs/" hreflang="cs">Přehled</a></li><li><a href="/cs/privacy" hreflang="cs">Soukromí</a></li><li><a href="/cs/terms" hreflang="cs">Podmínky</a></li></ul></nav>
<nav aria-label="Help"><h3>Help</h3><ul><li><a href="/support">Support</a></li><li><a href="/support#problem">Report a problem</a></li><li><a href="mailto:${CONTACT_EMAIL}">Write to us</a></li><li><a href="https://x.com/aurin_health" rel="me noopener">Aurin on X</a></li></ul></nav>` }
</div>
<div class="base"><span lang="en">Apple, the Apple logo, iPhone and Apple Watch are trademarks of Apple Inc., registered in the U.S. and other countries. App Store is a service mark of Apple Inc.</span><span>© 2026 Aurin</span></div>
</div></footer>`;
}

function sitePage({title, description, lang, origin, store, path, body, czech=false, index=true, jsonLd=null, status=200}) {
  const cs = lang === 'cs';
  const home = cs ? '/cs/' : '/';
  const tabs = tabsOf(lang);
  const html = `<!doctype html>
<html lang="${lang}" class="site">
<head>
${siteHead({title, description, lang, origin, path, czech, index, jsonLd})}
<style>${siteTokens}${siteCss}</style>
</head>
<body>
<a class="skip" href="#main">${cs ? "Přejít na obsah" : "Skip to content"}</a>
<header class="site-head"><nav class="pill-nav" aria-label="${cs ? 'Hlavní navigace' : 'Main'}">
<a class="logo" href="${home}">${mark(30)}<span translate="no">Aurin</span></a>
<div class="links">${tabs.map(([id, name]) => `<a href="${home}#${id}">${name}</a>`).join('')}</div>
${czech ? `<button hidden type="button" class="locale" aria-haspopup="dialog" aria-controls="languages" aria-expanded="false" title="${siteLanguages[lang]}" aria-label="${cs ? 'Jazyk' : 'Language'} – ${siteLanguages[lang]}">
${languageFlag(lang)}<svg aria-hidden="true" class="chevron" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="m2 4 4 4 4-4"/></svg></button>
<noscript>${languageOption(cs ? "en" : "cs",path)}</noscript>` : ''}
<a class="nav-cta" href="${store ? APP_STORE_URL : home + '#how'}">${store ? (cs ? 'Stáhnout' : 'Get the app') : (cs ? 'Jak to funguje' : 'How it works')}</a>
</nav></header>
${czech ? languagePicker(lang, path) : ''}
${body}
${siteFooter(lang, tabs)}
${siteScript}
</body></html>`;
  return new Response(html, {status, headers:{'content-type':'text/html; charset=utf-8', 'content-language':lang, 'cache-control':'private, max-age=0, must-revalidate', 'Content-Security-Policy':scriptPolicy(siteScript)}});
}

// Pages take the request (to pick the host, and /cs/ on the pages that have Czech) or nothing
// (English on aurin.health, for tests).
function pageLang(request, czech = false) {
  if (!request) return {lang: 'en', origin: SITE_ORIGIN, store: APP_STORE_LIVE, newHome: NEW_HOME};
  const url = new URL(request.url);
  // ?lang=cs is the old address: the worker sends it on to /cs/… (entrypoint.js).
  const lang = czech && (url.pathname.startsWith('/cs/') || url.searchParams.get('lang') === 'cs') ? 'cs' : 'en';
  // Absolute links (share image, language versions) keep to the host the page is served on.
  const staging = url.hostname === 'staging.aurin.health';
  return {lang, store: APP_STORE_LIVE || staging, newHome: NEW_HOME || staging, origin: SERVER_HOSTS.has(url.hostname) ? `https://${url.hostname}` : SITE_ORIGIN};
}

// Google's policies ask the privacy policy to name every party that receives data, how it is stored and
// secured, and what happens on disconnecting and deleting; the support page is the help on managing and
// deleting data. Keep both in step with the code: scopes in google-scopes.js, the wellness copy in
// wellness-sync.js, the download and deletion in account-data.js.
const UPDATED = {cs: '30. prosince 2026', en: '30 December 2026'};
// The controller's address for questions and data requests (privacy policy and support page).
const CONTACT_EMAIL = 'support@aurin.health';
// Who runs Aurin: a sole trader, so the privacy policy, the terms and the health data policy give the
// name, registered office and IČO (§ 435 of the Czech Civil Code), as in the Trade Licensing Register.
// The footer stays short (© 2026 Aurin) and links these pages under Documents.
const OPERATOR = {
  en: 'Petr Bouma, a sole trader in the Czech Republic (Company ID (IČO) 30194202, registered office Vrchlického 142, Sedlec, 284 03 Kutná Hora, registered in the Czech Trade Licensing Register)',
  cs: 'Petr Bouma, fyzická osoba podnikající v České republice (IČO 30194202, sídlo Vrchlického 142, Sedlec, 284 03 Kutná Hora, zapsán v živnostenském rejstříku)'
};
const API_POLICY = 'https://developers.google.com/terms/api-services-user-data-policy';
const HEALTH_POLICY = 'https://developers.google.com/health/policies/health-api-developer-user-data-policy';
const GOOGLE_CONNECTIONS = 'https://myaccount.google.com/connections';

// The overview follows the app (the web concept Petr approved on 2026-11-24): Today in the hero with the coach's
// card, the watches it works with, how it works in three steps, then a chapter per tab of the app (its words on
// one side, its screen on the other), the muscles under Training, privacy and questions. Every screen is the
// sample day, the same everywhere.
// Google's app verification reads this disclosure on the homepage (submitted 2026-10-25). Petr put the
// verification aside on 2026-11-03, so it is off the overview; true brings it back, folded under its title.
// The Limited Use statements stay in the privacy policy either way.
// The text stays word for word (tests/site-pages.test.mjs).
export const GOOGLE_DISCLOSURE_ON_HOME = false;
// The watches and rings the "Works with" row under the hero names: Apple Watch through Apple Health, Fitbit
// through Google Health, the Ultrahuman Ring and WHOOP directly. Aurin does not support Garmin. Pixel Watch stays
// off: it pairs only with an Android phone, and Aurin is iPhone only (Petr 2026-11-10).
export const WEARABLES = ['Apple Watch', 'Fitbit', 'WHOOP', 'Ultrahuman'];
// WHOOP and Ultrahuman show their own wordmark, unaltered, from their brand files (WHOOP's developer design guidelines,
// Ultrahuman's site), black on the light page and white on the dark one; Petr's call on 2026-11-03 while both
// consent requests are open. Apple and Google allow no device wordmark without a licence, so those stay names.
// [file, width, height] of the wordmark's viewBox.
export const WORDMARKS = {WHOOP: ['whoop', 200, 32], Ultrahuman: ['ultrahuman', 1280, 118]};
// How each one connects, under its name.
const VIA = {'Apple Watch': 'Via Apple Health', Fitbit: 'Via Google Health', WHOOP: 'Direct connection', Ultrahuman: 'Direct connection'};
const via = (w, cs) => cs ? ({'Apple Watch':'Přes Apple Health', Fitbit:'Přes Google Health'}[w] || 'Přímé připojení') : VIA[w];
const wearable = (w, cs) => {
  const mark = WORDMARKS[w], label = `<small>${via(w, cs)}</small>`;
  if (!mark) return `<li><span class="nm">${w}</span>${label}</li>`;
  const [file, wd, ht] = mark;
  const img = `<img src="/site/logos/${file}-black.svg" alt="${w}" width="${wd}" height="${ht}">`;
  return `<li class="wm ${file}"><span class="nm">${DARK_SITE ? `<picture><source srcset="/site/logos/${file}-white.svg" media="(prefers-color-scheme:dark)">${img}</picture>` : img}</span>${label}</li>`;
};
export const googleDisclosure = () => `<details class="disclosure" lang="en"><summary>Google Health data disclosure</summary><div class="card">
<p>Aurin is a personal training service that organizes training history, generates strength workouts, uses cycling context, and supports nutrition workflows.</p>
<p>With your authorization, the service may read fitness, health-metric, sleep, and nutrition data from Google Health. It may also add nutrition logs to Google Health when you ask the service to record food or drinks. This data is used only for the requested training and nutrition features.</p>
<p style="margin:0">The service can process training and fitness data from connected services, including Google Health data that the account owner has authorized, in order to provide these requested workflows.</p>
<p style="margin:12px 0 0">Four optional permissions can be left unticked on Google’s consent screen: adding weight records to Google Health (weight you log in Aurin or Intervals.icu), adding the workouts you finish in Aurin to Google Health, reading the GPS route of a workout to show its map, and reading your date of birth from your Google Account to fill in your age.</p>
<p style="margin:12px 0 0">Aurin’s use and transfer to any other app of information received from Google APIs will adhere to the <a href="${API_POLICY}">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<p style="margin:12px 0 0">The use of information received from Google Health API and/or Developer Tools will adhere to the <a href="${HEALTH_POLICY}">Google Health API Developer and User Data Policy</a>, including the Limited Use requirements.</p></div></details>`;

// `newHome` false: the overview aurin.health had before 1.1.1 (tests).
export function overviewPage(request, {newHome = pageLang(request).newHome} = {}) {
  const {lang, origin, store} = pageLang(request, true);
  const cs = lang === 'cs', copy = overviewCopy[lang];
  const {steps, promises, faq, description, coach} = copy;
  const sports = cs ? [['ride','Kolo'],['run','Běh'],['swim','Plavání'],['gym','Posilovna']] : SPORTS;
  // A screen of the app: CI's screenshot of the sample day (public/site/app/, scripts/site-locales/), in dark
  // mode its dark shot.
  const SHOT_ALT = cs ? {
    'readiness-parts': 'Připravenost 78. Spánek, klidový tep a HRV ve srovnání s obvyklými hodnotami.',
    'gym-day': 'Večerní trénink celého těla na 45 minut. Po ranním běhu jen čtyři série dřepů po třech opakováních.',
    training: 'Trénink na tento týden, odpočet do závodu a dnešní posilovna.',
    'food-day': 'Jídlo a přehled živin. Z denního cíle 2 650 kcal už je zapsáno 1 380 kcal.',
    'sleep-need': 'Potřeba spánku 8 h 30 min, doporučená doba usnutí a spánkový dluh.',
    health: 'Odhad Aurin Age 35,1 a vývoj za posledních 12 týdnů.'
  } : {
    today: 'Aurin’s Today screen: readiness 78, good and in your usual range, with sleep 7 h 12 min, strain 8.4 and HRV 64 ms, and the coach’s card',
    'readiness-parts': 'Aurin’s readiness 78 and last night against your usual range: sleep, resting heart rate and HRV',
    'coach-chat': 'Aurin’s coach answering why upper body tonight, then moving Saturday’s long ride to Sunday with a card to confirm',
    'gym-day': 'Aurin’s gym workout for tonight: full body, 45 minutes, squats kept short at 4 × 3 after this morning’s run, then bench press, rows, shoulder press and Pallof press',
    training: 'Aurin’s Training tab: the week’s workouts, the race countdown and today’s strength workout',
    'food-day': 'Aurin’s Food tab: 1,380 of 2,650 kcal eaten, a target that includes the day’s training, and the macros',
    'sleep-need': 'Aurin’s sleep: tonight’s sleep need of 8 h 30 min with a bedtime from the alarm, and the sleep debt',
    health: 'Aurin’s Health tab: Aurin age estimate 35.1 over the last 12 weeks and what shapes it'};
  const appImages = lang === 'en' ? '/site/app' : `/site/app/${lang}`;
  const shot = (name, lazy = true) => {
    const img = `<img src="${appImages}/${name}.webp" alt="${SHOT_ALT[name]}" width="600" height="1220"${lazy ? ' loading="lazy" decoding="async"' : ' fetchpriority="high"'}>`;
    return DARK_SITE ? `<picture><source srcset="${appImages}/${name}-dark.webp" media="(prefers-color-scheme:dark)">${img}</picture>` : img;
  };
  const SB = '<div class="sb" aria-hidden="true"><span>9:41</span><svg viewBox="0 0 64 14"><rect x="0" y="9" width="3.5" height="5" rx="1"/><rect x="5.5" y="6" width="3.5" height="8" rx="1"/><rect x="11" y="3" width="3.5" height="11" rx="1"/><rect x="16.5" y="0" width="3.5" height="14" rx="1"/><path d="M33 3.2a11 11 0 0 1 8 3.3l-1.5 1.5a9 9 0 0 0-13 0L25 6.5a11 11 0 0 1 8-3.3Zm0 4a7 7 0 0 1 5 2.1L36.6 11a5 5 0 0 0-7.2 0L28 9.3a7 7 0 0 1 5-2.1Zm0 4 1.8 1.8L33 14.8l-1.8-1.8Z"/><rect x="45" y="1.5" width="16" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".5"/><rect x="46.8" y="3.3" width="12.4" height="7.4" rx="1.6"/><rect x="62" y="5" width="1.6" height="4" rx=".8" opacity=".5"/></svg></div>';
  const screen = (name, lazy = true) => `<div class="scr" style="--s:url(${appImages}/${name}.webp)${DARK_SITE ? `;--sd:url(${appImages}/${name}-dark.webp)` : ''}">${SB}${shot(name, lazy)}</div>`;
  const phone = (name, cls = '') => `<div class="phone${cls}">${screen(name)}</div>`;
  // A chapter per tab of the app, in its order, Today's coach right after Today: [id, tag, tint, glow,
  // headline, text, small print, screens]. Sides alternate.
  const chapters = [
    ['today', cs ? 'Dnes' : 'Today', 'green', 'glow-today', ...copy.today, '', ['readiness-parts']],
    ['coach', cs ? 'AI kouč' : 'AI coach', 'green', 'glow-today', ...copy.coachExample, ['gym-day']],
    ['training', cs ? 'Trénink' : 'Training', 'amber', 'glow-training', ...copy.training, ['training']],
    ['muscles'],
    ['food', cs ? 'Jídlo' : 'Food', 'pink', 'glow-food', ...copy.food, ['food-day']],
    ['health', cs ? 'Zdraví' : 'Health', 'indigo', 'glow-health', ...copy.health, ['sleep-need', 'health']]];
  // The muscles sit under Training, as in the app: the app's 3D figure that turns and names a muscle on a tap.
  // The recovery values come from the sample day (DemoData.muscles).
  const muscles = n => `<section id="muscles" class="ch muscles${n % 2 ? '' : ' rev'}" style="--tone:var(--amber);--glow:var(--glow-training)"><div class="wrap cgrid">
<div><span class="tag">${cs ? "Svaly" : "Muscles"}</span><h2>${copy.muscles[0]}</h2><p class="t">${copy.muscles[1]}</p>
<div class="key" aria-hidden="true"><span style="--c:var(--rust)"><i></i>${cs ? 'Unavené' : 'Tired'}</span><span style="--c:var(--amber-bar)"><i></i>${cs ? 'Zotavují se' : 'Recovering'}</span><span style="--c:color-mix(in srgb,var(--text) 22%,var(--bg))"><i></i>${cs ? 'Odpočaté' : 'Rested'}</span></div>
<div class="mpick" role="group" aria-label="${cs ? 'Vyber sval' : 'Open a muscle'}"></div></div>
<div class="vis"><div class="fig" data-base="/site/muscles/"><canvas width="640" height="1000" role="img" aria-label="${cs ? 'Model svalů. Nohy a hýždě jsou unavené, hrudník a záda se zotavují, ostatní svaly odpočívají.' : 'Aurin’s 3D figure of the muscles: legs and glutes tired, chest and back recovering, the rest rested'}"></canvas><p class="hint">${cs ? 'Tažením otoč postavu a klepni na sval' : 'Drag to turn, tap a muscle'}</p><button type="button" class="bubble"><span class="txt"><span class="vh">${cs ? 'Sval: ' : 'Muscle: '}</span><b></b><span></span></span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div></div>
</div></section>
<div class="muscle-card" role="dialog" aria-modal="true" aria-labelledby="mc-name"><div class="card"><button type="button" class="close" aria-label="${cs ? 'Zavřít' : 'Close'}">×</button><div class="zoom"></div><h3 id="mc-name"></h3><p class="state"></p></div></div>`;
  const chapter = ([id, tag, tone, glow, h, text, foot, screens], n) => id === 'muscles' ? muscles(n) : `<section id="${id}" class="ch${n % 2 ? '' : ' rev'}" style="--tone:var(--${tone});--glow:var(--${glow})"><div class="wrap cgrid">
<div><span class="tag">${tag}</span><h2>${h}</h2><p class="t">${text}</p>${foot ? `<p class="foot">${foot}</p>` : ''}</div>
<div class="vis${screens.length > 1 ? ' pair' : ''}">${screens.map(s => phone(s, screens.length > 1 ? ' s' : '')).join('')}</div>
</div></section>`;

  // What search engines read about the app (schema.org); the overview text says the same.
  const jsonLd = {'@context': 'https://schema.org', '@graph': [
    {'@type': 'SoftwareApplication', name: 'Aurin', url: cs ? origin + '/cs/' : origin, description, applicationCategory: 'HealthApplication',
     operatingSystem: 'iOS', image: `${origin}${shareImage(lang)}`, screenshot: `${origin}${appImages}/training.webp`, ...(store ? {downloadUrl: APP_STORE_URL} : {}),
     publisher: {'@id': `${origin}/#org`}},
    {'@type': 'Organization', '@id': `${origin}/#org`, name: 'Aurin', url: origin, logo: `${origin}/logo.svg`,
     email: CONTACT_EMAIL, sameAs: ['https://x.com/aurin_health']},
    {'@type': 'WebSite', url: origin, name: 'Aurin', inLanguage: lang, publisher: {'@id': `${origin}/#org`}}]};

  if (newHome) {
    const html = homeHtml({lang, store, storeUrl: APP_STORE_URL, mark: mark(30),
      head: siteHead({title: copy.title, description, lang, origin, path: '/', czech: true, jsonLd}),
      footer: siteFooter(lang, [...tabsOf(lang), ['devices', cs ? 'Hodinky a prsteny' : 'Devices'], ['faq', cs ? 'Časté otázky' : 'FAQ']]),
      devices: WEARABLES.map(w => [w, via(w, cs)])});
    // Only the page's own script file may run.
    const script = new URL(HOME_SCRIPT, request ? request.url : SITE_ORIGIN);
    return new Response(html, {headers: {'content-type': 'text/html; charset=utf-8', 'content-language': lang, 'cache-control': 'private, max-age=0, must-revalidate',
      'Content-Security-Policy': scriptPolicy('', [script.origin + script.pathname])}});
  }
  return sitePage({lang, origin, store, path: '/', czech: true, jsonLd,
    title: copy.title,
    description,
    body: `<main id="main" tabindex="-1">
<section class="hero"><div class="wrap hgrid">
<div>
<h1>${copy.heading}</h1>
<ul class="sports" aria-label="${cs ? 'Sporty' : 'Sports'}">${sports.map(([c, n]) => `<li class="${c}"><span>${n}</span></li>`).join('')}</ul>
<p class="lead">${copy.lead}</p>
<div class="get">${store ? `
  ${cs ? `<a class="btn" href="${APP_STORE_URL}">Stáhnout v App Storu</a>` : BADGE}
  <div class="qr"><img src="/site/qr-app-store.svg" alt="${cs ? 'QR kód pro Aurin v App Storu' : 'QR code for Aurin on the App Store'}" width="116" height="116"><span>${cs ? 'Naskenuj<br>iPhonem' : 'Scan with<br>your iPhone'}</span></div>` : `
  ${soon(cs)}
  <a class="more" href="#today">${copy.explore}</a>`}</div>
<div class="coach"><div class="h">${mark(16)}${cs ? "AI kouč" : "AI coach"}<span>${copy.sample}</span></div><p>${coach[0]} <em class="g">${coach[1]}</em></p>
<details><summary>${copy.why}</summary><p>${copy.reason}</p></details></div>
</div>
<div class="stage"><div class="phone">${screen('training', false)}</div></div>
</div></section>

<section class="works"><div class="wrap">
<h2 id="works-t">${copy.devices}</h2>
<ul aria-labelledby="works-t">${WEARABLES.map(w => wearable(w, cs)).join('')}</ul>
<p>${copy.night}</p>
</div></section>

<section class="how"><div class="wrap" id="how">
<h2 class="kick">${cs ? "Jak to funguje" : "How it works"}</h2>
<ol class="steps">${steps.map(([h, p], i) => `<li><div class="n" aria-hidden="true">${i + 1}</div><h3>${h}</h3><p>${p}</p></li>`).join('')}</ol>
</div></section>

${chapters.map(chapter).join('\n')}

<section id="privacy" class="data"><div class="wrap">
<div class="kick">${cs ? "Soukromí" : "Privacy"}</div><h2>${copy.privacy}</h2>
<div class="priv">${promises.map(([h, p]) => `<div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div>
<a class="more" href="${cs ? '/cs/privacy' : '/privacy'}">${cs ? "Zásady ochrany soukromí" : "Read the privacy policy"}</a>
</div></section>

<section id="faq" class="questions"><div class="wrap">
<h2 class="kick">${cs ? "Časté otázky" : "Common questions"}</h2>
<div class="faq">${faq.map(([q, a]) => `<div><h3>${q}</h3><p>${a}</p></div>`).join('')}</div>
</div></section>
${GOOGLE_DISCLOSURE_ON_HOME ? `<section class="google"><div class="wrap">${googleDisclosure()}</div></section>` : ''}

<section class="final"><div class="wrap">
<h2>${copy.end}</h2>
<p>${copy.endText}</p>
${store ? `<a class="btn" href="${APP_STORE_URL}">${cs ? "Stáhnout Aurin pro iPhone" : "Get Aurin for iPhone"}</a>` : soon(cs)}
</div></section>
</main>`
  });
}

// Any other address a browser opens: a page in the site's look with the way home and to the App Store,
// instead of the API's sign-in error (entrypoint.js).
export function notFoundPage(request) {
  const {lang, origin, store} = pageLang(request);
  return sitePage({lang, origin, store, path: request ? new URL(request.url).pathname : '/', index: false, status: 404,
    title: 'Aurin: page not found', description: 'This page doesn’t exist on aurin.health.',
    body: `<main id="main" tabindex="-1">
<section class="final"><div class="wrap">
<h1>This page doesn’t exist.</h1>
<p>The link may be old or mistyped. <a href="/">Go to the home page</a>.</p>
${store ? `<a class="btn" href="${APP_STORE_URL}">Get the app</a>` : soon(false)}
</div></section>
</main>`});
}
function doc(request, path, title, html) {
  const czech = Boolean(html.cs), {lang, origin, store} = pageLang(request, czech), pick = x => lang === 'cs' ? x.cs : x.en;
  const other = !czech ? '' : lang === 'cs'
    ? `<p class="muted"><a href="${path}" lang="en" hreflang="en">English version</a></p>`
    : `<p class="muted"><a href="/cs${path}" lang="cs" hreflang="cs">Česká verze</a></p>`;
  return sitePage({lang, origin, store, path, czech, title: `Aurin: ${pick(title)}`, description: lang === 'cs' ? `${title.cs} pro Aurin (aurin.health).` : `${title.en} for Aurin (aurin.health).`,
    body: `<main id="main" tabindex="-1" class="wrap doc"><h1>${pick(title)}</h1>${other}${pick(html)}</main>`});
}

// Sign in with Apple and e-mail codes are described only once they are set up (signIn from the
// entrypoint); passkeys need no setup and are always there.
export function privacyPage(request, {apple = false, email = false, open = false} = {}) {
  const methods = {en: (apple ? 'Apple, ' : '') + (email ? 'Google, a passkey or a one-time code sent to your email' : 'Google or a passkey'), cs: (apple ? 'přes Apple, ' : '') + (email ? 'přes Google, přístupovým klíčem nebo jednorázovým kódem z e-mailu' : 'přes Google nebo přístupovým klíčem')};
  return doc(request, '/privacy', {cs: 'Zásady ochrany soukromí', en: 'Privacy Policy'}, {
    en: `<p class="muted">Last updated: ${UPDATED.en}</p>
<p><strong>Aurin</strong> (aurin.health) is a personal service for training, recovery and nutrition. The controller of your personal data is ${OPERATOR.en} (the operator, “we” below). You can reach the operator at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.${open ? '' : ' Aurin is currently in testing: access is by invitation to the testers from the waitlist, through Apple’s TestFlight.'}</p>
<h2>In short</h2>
<ul>
<li>We use your data only to provide the Aurin features you use, to count how the app is used, only as totals (you can turn this off), and to improve Aurin from what you choose to tell us.</li>
<li>We do not sell your data, use it for advertising or share it with data brokers.</li>
<li>You choose which services to connect. You can disconnect them, or delete your account and all its data, in the app at any time.</li>
</ul>
<h2>Data we collect</h2>
<p><strong>Your account.</strong> When you sign in with Google, we receive your email address and your Google account ID. We use them to recognize you${open ? '' : ' and check your invitation'}, and we record when you last signed in.${apple ? ' When you sign in with Apple, we receive your Apple ID user identifier, the email address Apple shares with us (it can be a private relay address) and, the first time, your name if you choose to share it.' : ''}</p>
<p><strong>Passkeys.</strong> When you add a passkey, we store its public key, its identifier, a random identifier of your account that the passkey keeps, the name of the device or password manager it was made in, and when it was added and last used. The private key stays on your device or in your password manager, and your fingerprint, face or screen lock never leaves your device.${email ? ' When you add a passkey, we send you an email about it, so you notice one you did not add.' : ''}</p>${email ? `
<p><strong>Codes sent by email.</strong> When you ask for a sign-in code, we send a six-digit code to the address you entered, if it has access to Aurin. We keep only a keyed hash of the code for 10 minutes, and counters that limit how many codes and attempts an address gets; these counters are deleted two days after the last code. A code sent to a new address also confirms changing your account’s email in Settings → Account; the old address then gets a notice of the change. Before you change your email, add a passkey, download your data or delete your account, a code sent to your current address (or one of your passkeys) confirms it’s you, unless you signed in a moment ago.</p>` : ''}
<p><strong>Google Health</strong>, only if you connect it and allow it on Google’s consent screen:</p>
<ul>
<li>activity and fitness: steps, distance, floors, active minutes, active zone minutes, active energy burned, total calories burned, time in heart rate zones, sedentary periods and exercise sessions, including the GPS route of a workout recorded with GPS, kept to show its map;</li>
<li>health metrics and measurements: heart rate, resting heart rate, heart rate variability, oxygen saturation, respiratory rate, skin temperature during sleep, VO2 max, weight, height and body fat;</li>
<li>sleep: sleep sessions and sleep stages;</li>
<li>nutrition: food and drink logs.</li>
</ul>
<p>Four permissions are optional and can be left unticked on Google’s consent screen: reading your date of birth from your Google Account, to fill in your age, reading the GPS route of a workout, to show its map, writing your weight to Google Health, and writing to Google Health the workouts you finish in Aurin and, only if you turn it on, your workouts from Wahoo.</p>
<p><strong>Intervals.icu</strong>, only if you connect it: your activities and their details, planned workouts and events, wellness data and sport settings.</p>
<p><strong>Ultrahuman</strong>, only if you connect your Ultrahuman Ring: your sleep and its stages, heart rate variability, resting heart rate, skin temperature deviation and VO2max, to work out your readiness. Aurin only reads this data and deletes it when you disconnect the ring. It does not pass it on to other services, except that an AI feature you use sends OpenAI the part of it that the request needs, and the morning notification you allow can carry the night’s numbers through Apple’s push service (see below). It is never sold or used to train AI models.</p>
<p><strong>WHOOP</strong>, only if you connect your WHOOP account: your sleep and its stages, resting heart rate, heart rate variability, breathing rate and blood oxygen, to work out your readiness. Aurin only reads this data and deletes it when you disconnect WHOOP. It does not pass it on to other services, except that an AI feature you use sends OpenAI the part of it that the request needs, and the morning notification you allow can carry the night’s numbers through Apple’s push service (see below). It is never sold or used to train AI models.</p>
<p><strong>Wahoo</strong>, only if you connect your Wahoo account: your finished rides and runs (start, duration, distance, climbing, power, training load, heart rate, cadence and calories, and from the workout file the route), to count them in your training load and show them. Aurin deletes them when you disconnect Wahoo. If you turn it on, Aurin also passes them on to your Intervals.icu or Google Health account, or writes them to Apple Health on your iPhone (see below).</p>
<p><strong>The calendar on your iPhone</strong>, only if you turn on Read calendar: the app reads your events on the phone and sends us only the number of minutes free for training on each day of the next two weeks, never the events, their names or times. We keep these numbers for up to a week after the day and delete them when you turn reading off. If you turn on Add workouts, the app writes your planned workouts into the calendar on your phone.</p>
<p><strong>What you enter in Aurin:</strong> your profile (such as age, height, weight, sports, goals and the time you have for training) and the profile photo if you add one, food and drinks, the foods you don’t eat (including allergies, which are health data) and the recipes you save or hide, your shopping list (what is ticked off, how much you have at home and the identifiers of its items in Reminders), workouts and how they went, notes, your journal answers (such as alcohol, caffeine, sauna or how you felt), and your conversations with the assistant. A photo you send the coach goes to OpenAI with that one message (see below) and is not stored; the conversation keeps only a note that a photo was there. We count the messages you send the coach each week, to keep the service fair for everyone.</p>
<p><strong>A workout you share:</strong> anyone with its link sees the workout with your first name until you delete your account.</p>
<p><strong>A meal plan you share</strong>, only if you link your account with someone you cook with and confirm it in the app: your name, the shared meals and cooking days, how big your portion of each meal is, the shopping list (what is ticked off and how much you have at home) and the name of the iPhone that keeps the list in Reminders. So that the meals suit you both, Aurin also keeps your diet and the foods you don’t eat, including allergies, with the shared plan. People you add without an Aurin account stay on your iPhone; the app sends only which foods they don’t eat with a request for meals, and Aurin does not store it.</p>
<p><strong>The coach’s memory</strong>, only with your consent to the AI features: when you tell the coach something lasting, such as a goal, your schedule or an injury, it keeps it in its memory and uses it in later chats too. The night after a day you chatted with it, it sends that day’s chats and what it remembers to OpenAI (see below) to write a short note of the day and tidy its memory, and it sums up the older part of a long chat the same way so it can follow it. In the coach’s chat list, What the coach remembers shows its memory and the notes of recent chats; there you can edit or delete them, or turn Use memory off, and the coach then reads and writes none. What it remembers stays until you delete it or the coach forgets it, a chat’s summary goes with the chat, and the notes of the days are kept for about a month. A temporary chat (the ghost button in a new chat) is the exception: the coach reads what it already knows but keeps nothing from it, writes no note or summary of it and does not list it; Aurin deletes it when you leave it, at the latest the night after, and the backup and OpenAI keep it only as described below.</p>
<p><strong>What you send us from Settings → Help:</strong> a problem report with what you write, a screenshot if you add one and, if you leave it on, the app’s diagnostics (app and iOS version, the iPhone and Apple Watch model, the screens you last opened, your connections and their last errors, recent and failed requests, crashes and freezes, never your health data), or a feature idea with the app version. “Report this answer…” under the coach’s answer starts the same report with that answer’s text in it, which you can change before you send it. We keep them to answer you and fix the problem, and they are deleted in Aurin when you pause health data or delete your account. What you write also reaches our mailbox by e-mail, without the screenshot or the diagnostics, and is deleted there as described under “Who receives your data”.</p>
<p><strong>Your answer to “How are your first days with Aurin?”:</strong> Today may ask you this once, on the third day you use the app. Answering is optional and closing it sends nothing. Tapping an answer sends it to us at once, with your account, the app and iOS version and the app’s language; if you then write a text and send it, we get that too. Please leave out details about your health. We use it to improve the first days in Aurin. It also reaches our mailbox by e-mail, with your account’s e-mail address and identifier. In Aurin it is deleted when you pause health data or delete your account, and in the mailbox as described under “Who receives your data”.</p>
<p><strong>Aurin Pro bought in the app:</strong> Apple handles the payment and we never see your payment details. With each purchase, renewal, refund or cancellation the App Store sends us a signed record of it: its identifiers, the plan, when it started and when it renews or ends, whether it renews and whether it was refunded, and the random identifier of your Aurin account that the app gives the purchase. We use it to unlock Aurin Pro for your account. We also keep a history of these records (what happened and when, such as a started or cancelled trial, a renewal, a failed payment, a refund request and its result, and the price, currency and App Store country Apple gives for each payment, never your payment details) and the date this Apple Account first downloaded Aurin, so that we can see how trials and subscriptions go, estimate what they earn after VAT, and answer refund requests. We look at prices and countries only as totals across many people, never next to an account. The history is kept for at most 24 months. All of it is deleted with your account, except the identifier of a subscription that has ended or was refunded (see “How long we keep data and how to delete it”).</p>
<p><strong>Usage statistics:</strong> when the app asks our server for something it needs anyway (for example opening Today, Training, Food or Health, or a message to the coach), the server adds one to a daily count of how many accounts did that, and once a day it adds one to a count of returns by week of sign-up and days since sign-up. For a new account it also counts, by week of sign-up, whether the setup was finished within 24 hours of signing up and, separately, whether a first step was taken in that time (an activity of the day accepted, food logged or a goal saved after the setup; we do not note which). The app sends nothing extra for this. We never count parts of Aurin whose use would tell something about your health, such as cycle tracking, the journal or a health data pause. The counts hold no account, device, IP address or health value. With your account we keep only the last day you were counted and for what, so you are counted once a day, and for a new account that its finished setup and first step were counted; the day is replaced the next day you use Aurin, the note about the setup and first step the first time you use it from the second day after signing up, and both are deleted when you turn this off, pause your health data or delete your account. We use the counts to see which parts of Aurin work, where people get stuck and how many come back. The app tells you about this when you start (or once, after an update) and you can turn it off there or at any time in Settings → Privacy &amp; data → Share usage data; we then stop counting you at once and forget both.</p>
<p><strong>Test builds (TestFlight):</strong> the app sends us Apple’s signed record of its installation. We keep whether it is a TestFlight build and, for one, a hash of the installation’s identifier (one per Apple Account and app), so that one test installation counts for one Aurin account in the AI usage limits and when a test purchase unlocks Aurin Pro. It is deleted with your account.</p>
<p><strong>The waitlist on our website:</strong> when you join it, we keep the email address you enter and when you joined. We use it only to let you test Aurin through Apple’s TestFlight; we send no newsletters to it.</p>
<p><strong>E-mails about Aurin news:</strong> as our customer you may get e-mails at your account’s address about new features and changes in Aurin, each marked as a commercial message. You can refuse them when you sign up, at any time in Settings → Notifications, or with the link in every such e-mail, free of charge. An account that was not offered this choice when it signed up gets them only after you say yes in the app. They are not chosen by your health data, and e-mails about your account, such as sign-in codes, keep coming.</p>
<p><strong>On your device:</strong> a sign-in cookie valid for up to 30 days, a short-lived cookie that protects signing in, a cookie valid for 10 minutes after you confirm it’s you before changing your email, adding a passkey, downloading your data or deleting your account, a cookie kept for up to a year after you sign in with an email code, which holds no personal data and only lets this device keep signing in when someone else enters wrong codes for your email, cookies with your theme and language and, in the browser’s storage, a copy of the last loaded day and a few display settings so the app opens instantly, and, once you add or use a passkey, your email with the passkey’s identifier, so this device signs you in with it instead of sending a code. We use no advertising or tracking cookies.</p>
<p><strong>Technical logs:</strong> our hosting provider records technical details of requests (such as time, IP address, page and errors) to keep the service running and secure. These logs are kept for at most 7 days.</p>
<h2>How we use your data</h2>
<ul>
<li>to show your daily overview, training load, recovery, sleep and calorie and macro targets;</li>
<li>to plan and adjust your workouts and nutrition;</li>
<li>to keep data in sync between Aurin and the services you connect, as described below;</li>
<li>to answer your questions in the assistant and run other AI features when you use them;</li>
<li>to keep the service secure and fix errors;</li>
<li>to see how the app is used and improve it, from the usage statistics and from what you choose to tell us.</li>
</ul>
<p>Aurin is not a medical device and does not give medical advice or diagnoses.</p>
<h2>How Google user data is used</h2>
<p>Google user data is used only to provide the user-facing training, recovery and nutrition features of Aurin that you use:</p>
<ul>
<li>We read Google Health data to show and evaluate your activity, health metrics, sleep and nutrition in Aurin.</li>
<li>We write to Google Health only the food and drinks you log in Aurin and, if you allow it, the weight you record in Aurin or Intervals.icu, the workouts you finish in Aurin and, only if you turn it on, your workouts from Wahoo (type, name, time, duration, distance, heart rate and calories).</li>
<li>We transfer Google user data only to provide features you use, and only to: Intervals.icu, if you connect it (a daily wellness copy: sleep, average sleeping heart rate, steps, resting heart rate, heart rate variability, oxygen saturation, respiration, VO2 max and body fat, and, only if you turn it on, the workouts Google Health recorded: type, name, time, duration, distance, heart rate and calories); Apple Health on your iPhone, only if you turn it on (the workouts Google Health recorded: type, time, duration, distance and calories; and, only after its separate consent, the sleep, heart rate (5-minute averages), resting heart rate, oxygen saturation, respiratory rate and steps your watch recorded in Google Health); OpenAI, when you use an AI feature after giving its separate consent (only the part of the data that request needs, such as last night’s sleep and heart rate variability when you ask the coach about today’s training; OpenAI processes it on our behalf, does not use it to train its models and keeps it for up to 30 days to detect abuse); and Cloudflare, which hosts Aurin and stores its database, with GitHub running its nightly backup into Cloudflare’s storage in the EU. Beyond that, only for security purposes, to comply with the law, or as part of a merger, acquisition or sale of the service after your explicit consent.</li>
<li>We do not sell Google user data, do not use or transfer it for advertising, and do not transfer it to advertising platforms, data brokers or information resellers.</li>
<li>Aurin also calculates values from Google user data, such as the readiness score, training load, calorie targets and sleep and recovery trends. These derived and aggregated values are used only for the same features, go to no one beyond the services above, even when aggregated or anonymized, except the size of your portions, which the person you share your meal plan with sees, and are deleted together with the raw data.</li>
<li>We do not use Google user data, raw, aggregated or anonymized, to develop, improve or train AI models, our own or anyone else’s, nor to determine creditworthiness or for lending.</li>
<li>Google user data is protected as described under “Storage and security” and kept and deleted as described under “How long we keep data and how to delete it”.</li>
<li>No one reads your data unless you ask us to (for example, to help with a problem), it is needed for security purposes such as investigating abuse, or it is required by law. For internal operations we use only aggregated, anonymized data.</li>
</ul>
<p>Aurin’s use and transfer to any other app of information received from Google APIs will adhere to the <a href="${API_POLICY}">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<p>The use of information received from Google Health API and/or Developer Tools will adhere to the <a href="${HEALTH_POLICY}">Google Health API Developer and User Data Policy</a>, including the Limited Use requirements.</p>
<h2>How Apple Health data is used</h2>
<ul>
<li>On iPhone, Aurin reads from Apple Health only the types you allow, such as sleep, workouts, heart rate, HRV, steps, active energy, VO₂ max, weight, and food and water logged in other apps. It uses them only to show and evaluate your recovery, training load, workouts, food diary and calorie target.</li>
<li>Journal, only if you allow it (Settings → Data sources → Apple Health → Journal): mindful minutes, time in daylight, noise levels while you sleep, symptoms (headache, runny nose, body ache and stomach trouble), sexual activity (only after you turn on Settings → Journal → Sexual activity and give its own explicit consent; otherwise it is not read and what we had is deleted) and yoga or stretching workouts, one value a day each, plus the days your iPhone changed time zone. They are used only to fill in your journal. The AI coach sees yesterday's answers of the journal items you keep and which habits go with your next-morning readiness (summary numbers). Your mood, anxiety, cannabis, CBD and medication reach it only after you turn on Settings → Journal → Sensitive items and give its separate explicit consent. Sexual activity never goes to AI. Your mood also goes both ways with Apple Health’s State of Mind: the mood you note in the journal is written there, and a mood logged elsewhere, such as on Apple Watch, fills in a day you have not answered.</li>
<li>Cycle tracking, only if you turn it on (Settings → Cycle): the periods, their strength, symptoms, contraception, the life stage (perimenopause or menopause) and hormone therapy if you set them, the pill you mark as taken and the dates you enter, plus menstrual flow, ovulation tests, hot flashes, night sweats and sleep changes from Apple Health if you allow them. They are used to show your cycle, to judge your readiness against your own normal for each phase and to ease a hard training day. They go to the AI coach only if you turn on "Coach knows my cycle", and then only today's phase, cycle day, bleeding and symptoms, whether you use hormonal contraception or are in the pill break, your usual cycle length and the days to your next period, life stage and hormone therapy, never dates or history. They are not sent to any connected service, and turning the tracking off keeps them until you delete your account.</li>
<li>Writing to Apple Health, only if you turn it on (Settings → Data sources → Apple Health): workouts you log in Aurin and, for the types you choose, the weight you type in, the day’s food (energy, protein, carbohydrates, fat, fibre, sugars and sodium) and water. Only if you turn them on under Settings → Data sources → Apple Health → Workouts from other apps and confirm: your workouts from Wahoo and Google Health (type, time, duration, distance and calories) that Apple Health does not have yet. Only if you choose them under Settings → Data sources → Apple Health → Health data → From your other apps and confirm: the sleep, heart rate (5-minute averages), resting heart rate, oxygen saturation, respiratory rate and steps your watch recorded in Google Health, never data Aurin read from Apple Health. Apps you allow to read Apple Health can read these too. iOS asks your permission for each type, and you can turn writing off in the same place or in the iPhone Settings → Health → Data Access &amp; Devices → Aurin. What Aurin wrote stays in Apple Health when you delete your account.</li>
<li>Apple Health data goes only to our server and, for features you use, to the services under “Who receives your data”. We do not sell it, do not use or share it for advertising, and do not give it to data brokers.</li>
<li>You change or remove access in the iPhone Settings → Health → Data Access & Devices → Aurin. Data already synced is deleted with your account.</li>
</ul>
<h2>Who receives your data</h2>
<ul>
<li><strong>Intervals.icu</strong>, if you connect it: the workouts you plan in Aurin, the workouts you finish in Aurin, nutrition notes and calorie targets in your calendar, and only if you turn on health data for it (when you connect it, or later in Settings → Data sources → Intervals.icu → Health data) workouts from Apple Health that no other service has brought there (type, time, distance, heart rate and calories), your weight and several times a day a copy of your daily wellness from Google Health and Apple Health (sleep, average sleeping heart rate, steps, resting heart rate, HRV, oxygen saturation, respiration, VO2 max and body fat). Only if you turn them on under Settings → Data sources → Intervals.icu → Workouts from other apps and confirm: the workouts from Wahoo, as their workout file (start, duration, distance, route, power, heart rate, cadence and calories), and the workouts from Google Health (type, name, time, duration, distance, heart rate and calories) that no other service has brought there. Intervals.icu handles this data under its own privacy policy.</li>
<li><strong>Wahoo</strong>, if you connect it: the rides and runs you plan in Aurin, with their steps and targets, so they appear on your ELEMNT and KICKR, and your FTP with your power zones, so your ELEMNT uses the same FTP and zones as Aurin. Wahoo handles this data under its own privacy policy.</li>
<li><strong>Google Health</strong>: the food and drinks you log and, if you allow it, your weight and the workouts you finish in Aurin. Only if you turn them on under Settings → Data sources → Google Health → Workouts from other apps and confirm: your workouts from Wahoo (type, name, time, duration, distance, heart rate and calories) that Google Health does not have yet. Google handles this data under its own privacy policy.</li>
<li><strong>The person you share your meal plan with</strong>, only after you both confirm it: your name, the shared meals, the size of your portion, the cooking days, the shopping list and the name of the iPhone that keeps it in Reminders. They see your list of foods you don’t eat only if you turn on Share what I don’t eat. Even with it off, the list and your diet decide which meals are planned for you both, so they may work out what you don’t eat, for example because of an allergy. They do not see your weight, calorie target, sleep, heart rate or workouts. But the size of your portion comes from your calorie target and training, so they may estimate these from it, for example that you have a hard training day. Whoever has your invite link sees your name.</li>
<li><strong>OpenAI</strong> (USA), when you use an AI feature (such as the assistant, recognizing food from a photo, label or description, plan reviews, workout reflections, exercise descriptions or recognizing gym equipment from photos or the gym’s web page), every day for the coach’s short summary on Today, Training and Food, which the coach writes on its own from that screen’s data, on days when the activity of the day comes out as a ride or run, for that workout, which the coach picks or puts together on its own (also in the background) from your readiness, sleep, how you feel, recent training and goal, when few library workouts match your filters, for one made to fit them, after a ride or run, for a review of the rest of your week from how it went, your notes and the coach’s memory, and the night after you chat with the coach, for the note of that day and its memory: the data that request needs, such as your message, the photo and related training, sleep, health and nutrition data, including data from a connected Ultrahuman Ring or WHOOP. OpenAI processes it on our behalf under its API data processing terms: it does not use data sent through its API to train its models and keeps it for up to 30 days to detect abuse, unless the law requires it to keep it longer. We do not use your data from any connected service, such as Intervals.icu, to train AI models either.</li>
<li><strong>Cloudflare</strong> runs Aurin, stores its database in Europe and keeps the technical logs.${email ? ' Its Email Service sends the sign-in and confirmation codes and the notices about new passkeys and about your other devices being signed out.' : ''} On the website, Cloudflare Turnstile checks that the waitlist form is sent by a person. For that it reads technical details of your browser and sets no tracking cookies.</li>
<li><strong>Google</strong> (Google Workspace) runs our mailbox ${CONTACT_EMAIL}: the e-mails you write to us, including requests about your rights, and what you write in a problem report from the app, with the screen, technical hints and your account’s e-mail and identifier, never the screenshot or the diagnostics. It also gets a feature idea and your answer about your first days with Aurin, with the app and iOS version, the app’s language and your account’s e-mail and identifier. It also holds our daily operations report, which names accounts only by their identifier. Google processes this on our behalf. We delete these e-mails by hand once your matter is settled, at the latest 12 months after it, and ideas and answers about your first days at the latest 12 months after they arrive.</li>
<li><strong>Apple</strong>, if you allow notifications (Settings → Notifications): your iPhone’s notification token and the text of each notification, such as the morning readiness or a note from the coach, which Apple’s push service delivers to your iPhone. With Hide health details on (Settings → Notifications), the morning notification carries no health values at all, only that the morning is in. Turning notifications off or signing out removes the token.</li>
<li><strong>Apple</strong>, when you buy Aurin Pro: the random identifier of your Aurin account that the app adds to the purchase, so the App Store’s records of it reach the right account. Apple handles the purchase under its own privacy policy.</li>
<li><strong>Apple</strong>, when we add you to the testers from the waitlist: your email address, so that TestFlight emails you how to install Aurin. Apple handles it under its own privacy policy.</li>
<li><strong>Apple Weather</strong> (WeatherKit) gets only the place you choose for the weather in your training plan: a place you search for (the search uses Apple Maps), or your location rounded to about 1 km if you allow it. Without that the app shows no weather.</li>
<li><strong>Open-Meteo</strong> (Switzerland) gets the same place instead of Apple Weather, only when Apple Weather is not available to our server. The request comes from our server, so Open-Meteo does not see your IP address.</li>
<li><strong>Open Food Facts</strong> (France) gets the number of a barcode you scan when Aurin’s food catalogue does not know it, and the label of a food we approved for everyone (name, brand, barcode, package size and nutrition values, never who suggested it) when Open Food Facts has no values for it yet; it publishes that label under the ODbL. The requests come from our server, so Open Food Facts does not see your IP address or anything else about you.</li>
<li><strong>GitHub</strong> (GitHub Actions) runs the nightly database backup: it exports Aurin’s databases and passes the copy to Cloudflare’s storage in the EU, where it is deleted after 28 days. The copy exists at GitHub only while the backup runs.</li>
<li><strong>Authorities</strong>, only when the law requires it.</li>
</ul>
<p>When you scan a barcode or a food label without AI, or pick a photo with a barcode, the image is processed on your device. Exercise photos are loaded from GitHub (the Free Exercise DB), and where an exercise has none, a still from its video is loaded from YouTube; these services see only your IP address and which image is loaded. Exercise videos are embedded from YouTube in privacy-enhanced mode, and YouTube receives more data only when you play a video.</p>
<p><strong>Food database.</strong> Food search uses a catalogue stored with Aurin (your searches are not sent anywhere else, only a scanned barcode the catalogue does not know goes to Open Food Facts, see above), made from open data: Open Food Facts (© Open Food Facts contributors, <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>), USDA FoodData Central (public domain), Fineli by THL (CC BY 4.0), Ciqual by Anses (Licence Ouverte / CC BY 4.0) and CoFID by Public Health England (Open Government Licence 3.0). The catalogue as a database is available under the ODbL; values are as the sources give them and are not checked against every label.</p>
<p><strong>Transfers outside the EU.</strong> Some of the services above are outside the European Union. These are the safeguards the GDPR requires for them (Chapter V):</p>
<ul>
<li><strong>Cloudflare, Inc.</strong> (USA), our processor: certified under the EU–US Data Privacy Framework, and the EU Standard Contractual Clauses in its Data Processing Addendum. Aurin’s database and backups are stored in the EU.</li>
<li><strong>Google</strong> (Google Ireland Ltd and Google LLC, USA), our processor for the mailbox: Google LLC is certified under the EU–US Data Privacy Framework, and the EU Standard Contractual Clauses in Google’s Cloud Data Processing Addendum.</li>
<li><strong>OpenAI</strong> (USA), our processor: our contract is with OpenAI Ireland Ltd, and data that goes on to OpenAI in the USA is covered by the EU Standard Contractual Clauses in OpenAI’s Data Processing Addendum.</li>
<li><strong>Apple</strong> (Apple Distribution International Ltd., Ireland, and Apple Inc., USA): our processor for notifications and Apple Weather, and a separate controller for the App Store and TestFlight. For people in the EU our counterpart is Apple Distribution International Ltd. in Ireland, and data that goes on to Apple Inc. in the USA is covered by the EU Standard Contractual Clauses.</li>
<li><strong>GitHub, Inc.</strong> (USA), our processor for the backup and the host of the exercise photos: certified under the EU–US Data Privacy Framework, and the EU Standard Contractual Clauses in its Data Protection Agreement.</li>
<li><strong>Google LLC</strong> (USA), for Google Health and YouTube a separate controller you choose to use: certified under the EU–US Data Privacy Framework.</li>
<li><strong>Intervals.icu Ltd</strong> (United Kingdom, servers in Germany and Finland), a separate controller: the European Commission’s adequacy decision for the United Kingdom.</li>
<li><strong>Wahoo Fitness</strong> (USA), a separate controller: it gets only the rides and runs you plan and your FTP with your power zones, because you connected Wahoo to have them on your device (Article 49(1)(b) GDPR).</li>
<li><strong>Open-Meteo GmbH</strong> (Switzerland): the European Commission’s adequacy decision for Switzerland.</li>
<li><strong>WHOOP</strong> (USA) and <strong>Ultrahuman</strong> (India) are services you connect so that Aurin can read your data from them. Aurin sends them only its requests for that data, with the access you granted, and none of your data.</li>
</ul>
<p>You can ask for a copy of these safeguards at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. The companies certified under the Data Privacy Framework are listed at <a href="https://www.dataprivacyframework.gov/list">dataprivacyframework.gov</a>.</p>
<h2>Storage and security</h2>
<ul>
<li>Your data is stored in Aurin’s database at Cloudflare, encrypted at rest. All connections use HTTPS.</li>
<li>On your iPhone, the Aurin app also keeps a short-term encrypted cache (excluded from iCloud backups) of recent screen summaries and coach conversations from the last 14 days so screens open immediately even without a connection; signing out, pausing health data or deleting your account immediately clears this local copy.</li>
<li>Access tokens and API keys for connected services are additionally encrypted (AES-GCM) with a key kept apart from the database.</li>
<li>Each user sees only their own data, except what you share yourself (a meal plan or a workout). You sign in with ${methods.en}, and your session is a signed cookie that scripts cannot read.</li>
<li>Only the operator has access to the systems that run Aurin, and does not read users’ data except as described above.</li>
</ul>
<h2>How long we keep data and how to delete it</h2>
<ul>
<li>We keep your data while you have an account. An account nobody has signed in to for two years is deleted automatically with all its data.</li>
<li><strong>Disconnecting a service</strong> in Settings stops Aurin from reading from and writing to it and removes the stored access; for Google, Aurin also gives up its access at Google. Data imported so far stays in your account until you delete it or the account.</li>
<li><strong>A shared meal plan:</strong> your name, diet and the foods you don’t eat stay with it until you disconnect. Planned meals are deleted after about four weeks, portion sizes after about two weeks and the ticks of an old shopping list after about 30 days, each time new ones are saved. An invite holds your name, your cooking days and the meals planned from the past week on, never what you don’t eat; it is deleted once it is accepted or cancelled, or within about a day after its seven days are over. Disconnecting deletes the whole shared plan at once, for both of you. Pausing health data or deleting your account disconnects you too.</li>
<li><strong>Pausing health data</strong> in Settings → Privacy &amp; data withdraws your consent to health data and to the AI features. Aurin immediately stops reading, syncing and sending health data (to connected services, the AI features and notifications) and deletes the health data it keeps (for a large account, the rest within minutes): sleep, heart rate, HRV, weight and body measurements, food and your list of foods you don’t eat, workouts and plans, the journal, the cycle, assistant history, the coach’s memory, your problem reports and your answer about your first days. Your account, sign-in, passkeys, subscription, bought coach messages (how many you have left), settings and connected services (paused, not disconnected) stay. If you turn health data back on, you consent again and Aurin reads your history again from the services that keep it, such as Apple Health and Google Health; what you entered only in Aurin does not come back (your download keeps a copy). Database backups are overwritten within 30 days.</li>
<li><strong>Deleting your account</strong> in Settings → Privacy &amp; data immediately deletes your account and permanently deletes all its data in Aurin, except what the next two points describe (for a large account, the rest within minutes): profile, food, workouts, sleep and health data, connections, passkeys, assistant history and the coach’s memory. The record of your consents is deleted with it. Aurin also gives up its access to your Google Account and clears its copy on the device you use. Database backups are overwritten within 30 days.</li>
<li>So that deleting an account and signing up again does not reset the AI features’ usage limits, we keep after deletion keyed hashes of your e-mail address and of the Apple or Google account you signed in with, together with how much of the limits you used this week and this month. A new account with the same e-mail, Apple or Google account continues from there. This record is deleted once that week and month are over, within at most about five weeks.</li>
<li>So that a refunded or already used purchase cannot be used again in a new account, we keep a hash of the App Store identifier of each pack of coach messages, and the App Store identifier of a subscription that Apple refunded while no account held it, or that had ended or been refunded when its account was deleted. After your account is deleted, neither is linked to you or to an account. A subscription’s identifier is deleted about 13 months after its last record. The hash of a pack has no time limit, because a pack never expires.</li>
<li>Usage statistics (daily counts, and returns and first days by week of sign-up) are kept for 180 days. They hold no account, so they stay when an account is deleted; what we keep with your account to count you once is deleted with it.</li>
<li>To stop using a passkey, delete it from your iPhone or password manager. Deleting your account removes all your passkeys from Aurin.</li>
<li>Data that Aurin copied to Intervals.icu or Google Health stays there; you can delete it in those services.</li>
<li>You can also remove Aurin’s access at any time in your Google Account under <a href="${GOOGLE_CONNECTIONS}">Third-party apps and services</a>. Aurin then can no longer read or write your Google data.</li>
${apple ? '<li>You can stop using Sign in with Apple for Aurin in your Apple ID settings.</li>' : ''}
<li>Technical logs are kept for at most 7 days, and OpenAI keeps AI requests for up to 30 days under its API terms. The coach’s summaries on Today, Training and Food are deleted once they are over 7 days old, and the notes of the coach’s memory once they are about a month old, each time the coach writes a new one; if you stop using Aurin, they go with your account.</li>
<li>An address on the waitlist is deleted once Aurin is out in the App Store, when you delete your Aurin account, or 12 months after you joined, whichever comes first. You can also ask us to remove it sooner at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</li>
</ul>
<p>The <a href="/support">Support</a> page explains step by step how to manage and delete your data.</p>
<h2>Legal bases and your rights</h2>
<p>We process your data to provide the service you asked for (Article 6(1)(b) GDPR). Health data, from Google Health, Apple Health, Intervals.icu, Ultrahuman, WHOOP, Wahoo or entered by you, is processed only with your explicit consent (Article 9(2)(a) GDPR). You give it in the app before you first use it, and we record when and to which version of the consent text and, for it, the AI consent and the consent to a shared meal plan, every time you take it back or give it again, for as long as you have an account; syncing of your connected services in the background also runs only after it. Sending the data an AI feature needs to OpenAI takes a separate explicit consent (Article 9(2)(a) GDPR): a checkbox of its own when you start, or later in the app (for example “Allow AI” in the coach). Without it Aurin sends nothing to OpenAI and the rest of Aurin keeps working. You withdraw it at any time in Settings → Privacy &amp; data → AI features. Using the foods you don’t eat, including allergies, for a meal plan you share, and showing the other person the size of your portions, takes a separate explicit consent too (Article 9(2)(a) GDPR), which you give before you are linked and withdraw by disconnecting. Your email on the waitlist is processed at your request, as a step before using Aurin (Article 6(1)(b) GDPR). You withdraw your consent in Settings → Privacy &amp; data → Pause health data, where you can first download all your data; deleting your account withdraws it too. Disconnecting a service stops new data from it. Withdrawing does not affect processing before it. Giving health data is not required by law or by contract. Without your consent Aurin cannot read or keep it, so the parts built on it, such as readiness, sleep and training load, do not work. E-mails about Aurin news rely on our legitimate interest in telling our customers about our own service (Article 6(1)(f) GDPR and § 7(3) of Czech Act No. 480/2004 Coll.); for an account asked later in the app, on your consent (Article 6(1)(a) GDPR). Where the law obliges us to process data, such as keeping the record of your consents to show that you gave them, answering a request about your rights or a lawful request from an authority, we do so to meet that legal obligation (Article 6(1)(c) GDPR). Technical logs, the Turnstile check on the waitlist form, the record of a test build’s installation, the hashes and identifiers of purchases that keep a refunded or already used purchase out of a new account, the history of App Store purchase records and the first download date, the record that keeps the AI usage limits after an account is deleted, your answer to “How are your first days with Aurin?” and the usage statistics rely on our legitimate interest in a secure, fairly used service, in knowing how the app is used and how trials and subscriptions go and what they earn, and in improving the first days in Aurin (Article 6(1)(f) GDPR). You object to the usage statistics with Settings → Privacy &amp; data → Share usage data, and we then stop counting you without exception. You can object to the rest at any time at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>; we then stop unless we have compelling reasons to continue, such as security.</p>
<p>You have the right to access, correct and delete your data, to restrict or object to its processing and to receive it in a portable format. Most of this you can do directly in the app: in Settings → Privacy &amp; data you can download all your data as a JSON Lines (NDJSON) file, pause your health data or delete your account. We answer a request within one month, free of charge; for a complex one we may extend this by up to two more months and tell you why within the first month. You can also lodge a complaint with the Czech Office for Personal Data Protection (<a href="https://uoou.gov.cz">uoou.gov.cz</a>) or with the data protection authority of the EU country where you live or work. Aurin makes no decisions about you with legal or similarly significant effects by automated means alone; the coach’s proposals wait for your confirmation.</p>
<h2>Children</h2>
<p>Aurin is not intended for children under 16, and we do not knowingly collect their data.</p>
<h2>Changes</h2>
<p>We update this policy when Aurin or the way it uses data changes, and publish the current version on this page with its date. Before we use data you have already given us for a new purpose compatible with the original one (Article 6(4) GDPR), we update this policy and announce the change in the app in advance; for any other new purpose we ask for your consent. We use health data and Google user data for a new purpose only with your consent.</p>
<h2>Contact</h2>
<p>For questions about this policy or your data, or to exercise your rights, write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>`,
    cs: `<p class="muted">Poslední změna: ${UPDATED.cs}</p>
<p><strong>Aurin</strong> (aurin.health) je osobní služba pro trénink, regeneraci a výživu. Správcem tvých osobních údajů je ${OPERATOR.cs} (dále provozovatel nebo „my“). Provozovatele zastihneš na <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.${open ? '' : ' Aurin je zatím v testování: přístup dostávají pozvaní testeři z waitlistu přes TestFlight od Applu.'}</p>
<h2>Ve zkratce</h2>
<ul>
<li>Tvoje data používáme jen k funkcím Aurinu, které používáš, k počítání, jak se aplikace používá, jen jako součty (můžeš to vypnout), a ke zlepšování Aurinu podle toho, co se nám rozhodneš říct.</li>
<li>Data neprodáváme, nepoužíváme k reklamě a nesdílíme s obchodníky s daty.</li>
<li>Které služby propojíš, je na tobě. Kdykoli je v aplikaci odpojíš, nebo smažeš účet i se všemi daty.</li>
</ul>
<h2>Jaká data získáváme</h2>
<p><strong>Tvůj účet.</strong> Když se přihlásíš přes Google, dostaneme tvou e-mailovou adresu a ID tvého účtu Google. Podle nich tě poznáme${open ? '' : ' a ověříme pozvánku'}. Zaznamenáváme i čas posledního přihlášení.${apple ? ' Když se přihlásíš přes Apple, dostaneme identifikátor tvého Apple ID, e-mail, který nám Apple předá (může to být skrytá adresa od Apple), a napoprvé i jméno, pokud ho sdílíš.' : ''}</p>
<p><strong>Přístupové klíče (passkeys).</strong> Když si přidáš přístupový klíč, uložíme jeho veřejný klíč, jeho identifikátor, náhodný identifikátor tvého účtu, který si klíč pamatuje, název zařízení nebo správce hesel, ve kterém vznikl, a kdy byl přidaný a naposledy použitý. Soukromý klíč zůstává ve tvém zařízení nebo ve správci hesel a otisk prstu, obličej ani zámek obrazovky tvoje zařízení neopustí.${email ? ' Když si přidáš přístupový klíč, pošleme ti o tom e-mail, takže se o každém novém klíči dozvíš.' : ''}</p>${email ? `
<p><strong>Kódy e-mailem.</strong> Když si řekneš o kód pro přihlášení, pošleme šestimístný kód na zadanou adresu, pokud má do Aurinu přístup. Uchováváme jen jeho otisk vytvořený tajným klíčem, a to 10 minut, a počítadla, která omezují, kolik kódů a pokusů adresa dostane; ta se smažou dva dny po posledním kódu. Kód poslaný na novou adresu potvrzuje i změnu e-mailu účtu v Nastavení → Účet; na starou adresu pak přijde upozornění. Před změnou e-mailu, přidáním přístupového klíče, stažením dat nebo smazáním účtu potvrdíš kódem na současnou adresu (nebo přístupovým klíčem), že jsi to ty; hned po přihlášení to není potřeba.</p>` : ''}
<p><strong>Google Health</strong>, jen když ho připojíš a povolíš na obrazovce souhlasu Google:</p>
<ul>
<li>aktivita a kondice: kroky, vzdálenost, patra, aktivní minuty, minuty v aktivních zónách, aktivní energie, celkový výdej energie, čas v tepových zónách, období nečinnosti a tréninky, u tréninku s GPS i jeho trasa, kterou uchováváme, abychom ukázali mapu;</li>
<li>zdravotní měření: tep, klidový tep, variabilita srdečního tepu (HRV), okysličení krve, dechová frekvence, teplota kůže ve spánku, VO₂max, váha, výška a tělesný tuk;</li>
<li>spánek: spánky a spánkové fáze;</li>
<li>výživa: záznamy jídla a pití.</li>
</ul>
<p>Čtyři oprávnění jsou nepovinná a na stránce Googlu se souhlasem je můžeš nezaškrtnout: čtení data narození z tvého účtu Google, aby se doplnil věk, čtení trasy GPS tréninku, aby se ukázala jeho mapa, zápis váhy do Google Health a zápis tréninků, které v Aurinu dokončíš, a jen když to zapneš i tréninků z Wahoo, do Google Health.</p>
<p><strong>Intervals.icu</strong>, jen když ho připojíš: tvoje aktivity a jejich podrobnosti, plánované tréninky a události, wellness údaje a nastavení sportů.</p>
<p><strong>Ultrahuman</strong>, jen když připojíš prsten Ultrahuman: tvůj spánek a jeho fáze, variabilitu srdečního tepu, klidový tep, odchylku teploty kůže a VO2max, z nichž počítáme připravenost. Aurin tato data jen čte a po odpojení prstenu je smaže. Jiným službám je nepředává, jen AI funkce, kterou použiješ, pošle společnosti OpenAI tu část, kterou daný požadavek potřebuje, a ranní oznámení, které povolíš, může nést čísla z noci přes Applovu službu pro oznámení (viz níže). Data nikdy neprodáváme ani je nepoužíváme k trénování modelů AI.</p>
<p><strong>WHOOP</strong>, jen když připojíš účet WHOOP: tvůj spánek a jeho fáze, klidový tep, variabilitu srdečního tepu, dechovou frekvenci a okysličení krve, z nichž počítáme připravenost. Aurin tato data jen čte a po odpojení WHOOPu je smaže. Jiným službám je nepředává, jen AI funkce, kterou použiješ, pošle společnosti OpenAI tu část, kterou daný požadavek potřebuje, a ranní oznámení, které povolíš, může nést čísla z noci přes Applovu službu pro oznámení (viz níže). Data nikdy neprodáváme ani je nepoužíváme k trénování modelů AI.</p>
<p><strong>Wahoo</strong>, jen když připojíš účet Wahoo: tvoje dokončené jízdy a běhy (začátek, délku, vzdálenost, převýšení, výkon, tréninkovou zátěž, tep, kadenci a kalorie a ze souboru s tréninkem i trasu), aby se započítaly do tréninkové zátěže a daly se zobrazit. Aurin je po odpojení Wahoo smaže. Když to zapneš, Aurin je předá i do tvého účtu Intervals.icu nebo Google Health, nebo je zapíše do Apple Health v iPhonu (viz níže).</p>
<p><strong>Kalendář v iPhonu</strong>, jen když zapneš Číst kalendář: aplikace přečte události v telefonu a pošle nám jen počet volných minut na trénink v každém dni příštích dvou týdnů, nikdy události, jejich názvy ani časy. Tato čísla uchováváme nejvýš týden po daném dni a smažeme je, když čtení vypneš. Když zapneš Zapisovat tréninky, aplikace zapíše naplánované tréninky do kalendáře v telefonu.</p>
<p><strong>Co zadáš v Aurinu:</strong> profil (třeba věk, výška, váha, sporty, cíle a čas na trénink) a profilovou fotku, pokud ji přidáš, jídlo a pití, potraviny, které nejíš (včetně alergií, které jsou údajem o zdraví), a recepty, které si uložíš nebo skryješ, nákupní seznam (co je odškrtnuté, kolik čeho máš doma a identifikátory jeho položek v Připomínkách), tréninky a jejich hodnocení, poznámky, odpovědi v deníku (třeba alkohol, kofein, sauna nebo jak ti bylo) a konverzace s asistentem. Fotka, kterou pošleš kouči, jde do OpenAI jen s tou jednou zprávou (viz níže) a neukládáme ji; v konverzaci zůstane jen poznámka, že tam fotka byla. Počítáme, kolik zpráv koučovi za týden pošleš, aby služba zůstala férová pro všechny.</p>
<p><strong>Trénink, který sdílíš:</strong> kdokoli s odkazem ho uvidí i s tvým křestním jménem, dokud nesmažeš účet.</p>
<p><strong>Jídelníček, který s někým sdílíš</strong>, jen když propojíš účet s člověkem, se kterým vaříš, a v aplikaci to potvrdíš: tvoje jméno, společná jídla a dny vaření, jak velká je tvoje porce každého jídla, nákupní seznam (co je odškrtnuté a kolik čeho máte doma) a název iPhonu, který seznam drží v Připomínkách. Aby jídla vyhovovala vám oběma, ukládá Aurin ke společnému plánu i tvůj způsob stravování a potraviny, které nejíš, včetně alergií. Lidé, které přidáš bez účtu v Aurinu, zůstávají v tvém iPhonu; aplikace s požadavkem na jídla pošle jen to, co nejedí, a Aurin to neukládá.</p>
<p><strong>Paměť kouče</strong>, jen se souhlasem s AI funkcemi: když kouči řekneš něco trvalejšího, třeba cíl, rozvrh nebo zranění, uloží si to do paměti a použije to i v dalších konverzacích. V noci po dni, kdy jsi s ním mluvil, pošle konverzace toho dne a to, co si pamatuje, do OpenAI (viz níže), aby napsal krátkou poznámku ke dni a uklidil si paměť, a stejně shrne starší část dlouhé konverzace, aby se v ní vyznal. V seznamu konverzací kouče ukazuje Co si kouč pamatuje jeho paměť a poznámky z nedávných chatů; tam je můžeš upravit nebo smazat, nebo vypnout Používat paměť, a kouč pak nic z toho nečte ani nepíše. Co si pamatuje, zůstane, dokud to nesmažeš ty nebo to kouč nezapomene, shrnutí konverzace zmizí s konverzací a poznámky ke dnům uchováváme zhruba měsíc. Výjimkou je dočasný chat (tlačítko s duchem v novém chatu): kouč v něm čte, co už ví, ale nic si z něj neuloží, nenapíše z něj poznámku ani shrnutí a v seznamu konverzací ho neuvidíš; Aurin ho smaže, jakmile ho opustíš, nejpozději další noc, a záloha a OpenAI ho drží jen tak, jak popisujeme níže.</p>
<p><strong>Co nám pošleš z Nastavení → Pomoc:</strong> hlášení problému s tím, co napíšeš, snímkem obrazovky, když ho přidáš, a pokud ji necháš zapnutou, diagnostikou aplikace (verze aplikace a iOS, model iPhonu a Apple Watch, naposledy otevřené obrazovky, propojení a jejich poslední chyby, poslední a nepovedené požadavky, pády a zamrznutí, nikdy tvoje zdravotní data), nebo návrh funkce s verzí aplikace. „Nahlásit tuto odpověď…“ u odpovědi kouče založí stejné hlášení s textem té odpovědi, který před odesláním můžeš upravit. Uchováváme je, abychom ti odpověděli a problém opravili, a v Aurinu se smažou, když pozastavíš zdravotní data nebo smažeš účet. Co napíšeš, nám přijde i e-mailem, bez snímku obrazovky a diagnostiky, a v schránce se maže tak, jak popisuje část Kdo data dostává.</p>
<p><strong>Tvoje odpověď na otázku „Jaké jsou tvoje první dny s Aurinem?“:</strong> obrazovka Dnes se tě na to může jednou zeptat, třetí den, kdy aplikaci používáš. Odpověď je dobrovolná a zavřením otázky se nic neodešle. Klepnutím na odpověď nám ji hned pošleš, spolu s tvým účtem, verzí aplikace a iOS a jazykem aplikace; když pak napíšeš a odešleš text, dostaneme i ten. Údaje o svém zdraví do něj prosím nepiš. Používáme ji ke zlepšení prvních dní v Aurinu. Přijde nám i e-mailem s e-mailovou adresou a identifikátorem tvého účtu. V Aurinu se smaže, když pozastavíš zdravotní data nebo smažeš účet, a ve schránce tak, jak popisuje část Kdo data dostává.</p>
<p><strong>Aurin Pro koupené v aplikaci:</strong> platbu řeší Apple a tvoje platební údaje nikdy nevidíme. S každým nákupem, obnovením, vrácením peněz nebo zrušením nám App Store pošle podepsaný záznam o něm: jeho identifikátory, tarif, kdy začal a kdy se obnoví nebo skončí, jestli se obnovuje a jestli byly peníze vráceny, a náhodný identifikátor tvého účtu Aurin, který aplikace k nákupu přidá. Používáme ho k odemčení Aurin Pro pro tvůj účet. Uchováváme také historii těchto záznamů (co se kdy stalo, třeba začátek nebo zrušení zkušebního období, obnovení, nepovedená platba, žádost o vrácení peněz a jak dopadla, a cenu, měnu a zemi App Store, které Apple u každé platby uvádí, nikdy tvoje platební údaje) a datum, kdy si tento účet Apple Aurin poprvé stáhl, abychom viděli, jak zkušební období a předplatná probíhají, mohli odhadnout, kolik vynášejí po odečtení DPH, a mohli odpovědět na žádosti o vrácení peněz. Ceny a země sledujeme jen jako souhrny za mnoho lidí, nikdy u konkrétního účtu. Historii uchováváme nejvýš 24 měsíců. Všechno se smaže s tvým účtem, kromě identifikátoru předplatného, které už skončilo nebo za které byly vráceny peníze (viz „Jak dlouho data uchováváme a jak je smazat“).</p>
<p><strong>Statistika používání:</strong> když aplikace žádá náš server o něco, co stejně potřebuje (třeba otevření Dnes, Tréninku, Jídla nebo Zdraví nebo zprávu kouči), server přičte jedničku k dennímu součtu, kolik účtů to udělalo, a jednou denně jedničku k součtu návratů podle týdne registrace a počtu dní od ní. U nového účtu ještě podle týdne registrace započítá, jestli do 24 hodin od registrace dokončil nastavení, a zvlášť, jestli v té době udělal první krok (přijatá aktivita dne, zapsané jídlo nebo cíl uložený po nastavení; co z toho to bylo, si nepoznamenáme). Aplikace kvůli tomu nic navíc neposílá. Nikdy nepočítáme části Aurinu, jejichž používání by o tvém zdraví něco prozradilo, třeba sledování cyklu, deník nebo pozastavení zdravotních dat. Součty neobsahují účet, zařízení, IP adresu ani žádnou zdravotní hodnotu. U tvého účtu držíme jen poslední den, kdy jsme tě započítali, a za co, abychom tě počítali jednou denně, a u nového účtu i to, že jsme jeho dokončené nastavení a první krok už započítali. Den nahradí další den, kdy Aurin použiješ, poznámku o nastavení a prvním kroku smaže první použití od druhého dne po registraci a obojí se smaže, když to vypneš, pozastavíš zdravotní data nebo smažeš účet. Součty používáme, abychom viděli, které části Aurinu fungují, kde se lidé zasekávají a kolik jich se vrací. Aplikace ti to řekne na začátku (nebo jednou po aktualizaci) a vypneš to tam nebo kdykoli v Nastavení → Soukromí a data → Sdílet data o používání; pak tě hned přestaneme počítat a obojí zapomeneme.</p>
<p><strong>Testovací verze (TestFlight):</strong> aplikace nám pošle Applem podepsaný záznam o své instalaci. Uchováváme, jestli jde o verzi z TestFlightu, a u ní otisk identifikátoru instalace (jeden pro účet Apple a aplikaci), aby se jedna testovací instalace počítala v limitech AI funkcí a při odemčení Aurin Pro testovacím nákupem jen jednomu účtu Aurin. Smaže se s tvým účtem.</p>
<p><strong>Waitlist na našem webu:</strong> když se do něj zapíšeš, uložíme e-mail, který zadáš, a datum zápisu. Použijeme ho jen k testování Aurinu přes TestFlight od Applu; žádné newslettery na něj neposíláme.</p>
<p><strong>E-maily o novinkách Aurinu:</strong> jako náš zákazník můžeš na adresu svého účtu dostávat e-maily o nových funkcích a změnách v Aurinu, každý označený jako obchodní sdělení. Odmítnout je můžeš při registraci, kdykoli v Nastavení → Oznámení nebo odkazem v každém takovém e-mailu, a to zdarma. Účet, kterému jsme tuto volbu při registraci nenabídli, je dostane, až když v aplikaci řekneš ano. Nevybíráme je podle tvých údajů o zdraví a e-maily k účtu, třeba kódy pro přihlášení, chodí dál.</p>
<p><strong>Ve tvém zařízení:</strong> cookie přihlášení s platností nejvýš 30 dní, krátkodobá cookie, která chrání přihlašování, cookie platná 10 minut poté, co potvrdíš, že jsi to ty, před změnou e-mailu, přidáním přístupového klíče, stažením dat nebo smazáním účtu, cookie na nejvýš rok po přihlášení kódem z e-mailu, která neobsahuje žádné osobní údaje a jen dovolí tomuto zařízení přihlásit se, i když na tvůj e-mail někdo jiný zadává špatné kódy, cookies s vybraným vzhledem a jazykem a v úložišti prohlížeče kopie naposledy načteného dne a několik nastavení zobrazení, aby se aplikace otevřela hned, a když si přidáš nebo použiješ přístupový klíč, tvůj e-mail s označením klíče, aby tě zařízení přihlásilo jím a nemuselo posílat kód. Reklamní ani sledovací cookies nepoužíváme.</p>
<p><strong>Technické záznamy:</strong> náš poskytovatel hostingu zaznamenává technické údaje o požadavcích (třeba čas, IP adresu, stránku a chyby), aby služba fungovala a byla bezpečná. Tyto záznamy se uchovávají nejvýš 7 dní.</p>
<h2>K čemu data používáme</h2>
<ul>
<li>k přehledu dne, tréninkové zátěže, regenerace, spánku a cílů kalorií a maker;</li>
<li>k plánování a úpravám tréninků a výživy;</li>
<li>k synchronizaci dat mezi Aurinem a službami, které propojíš, jak popisujeme níže;</li>
<li>k odpovědím asistenta a dalším AI funkcím, když je použiješ;</li>
<li>k zabezpečení služby a opravám chyb;</li>
<li>k tomu, abychom viděli, jak se aplikace používá, a zlepšovali ji, podle statistiky používání a toho, co se nám rozhodneš říct.</li>
</ul>
<p>Aurin není zdravotnický prostředek a neposkytuje lékařské rady ani diagnózy.</p>
<h2>Jak používáme data z Googlu</h2>
<p>Data uživatelů z Googlu slouží jen k funkcím Aurinu pro trénink, regeneraci a výživu, které používáš:</p>
<ul>
<li>Data z Google Health čteme, abychom ti v Aurinu ukázali a vyhodnotili aktivitu, zdravotní měření, spánek a výživu.</li>
<li>Do Google Health zapisujeme jen jídlo a pití, které zapíšeš v Aurinu, a když to povolíš, i váhu zapsanou v Aurinu nebo Intervals.icu, tréninky, které v Aurinu dokončíš, a jen když to zapneš, tvoje tréninky z Wahoo (typ, název, čas, délka, vzdálenost, tep a kalorie).</li>
<li>Data z Googlu předáváme jen kvůli funkcím, které používáš, a jen těmto službám: Intervals.icu, když ho připojíš (denní kopie wellness: spánek, průměrný tep ve spánku, kroky, klidový tep, variabilita srdečního tepu, okysličení krve, dechová frekvence, VO₂max a tělesný tuk, a jen když to zapneš, tréninky zaznamenané v Google Health: typ, název, čas, délka, vzdálenost, tep a kalorie); Apple Health v tvém iPhonu, jen když to zapneš (tréninky zaznamenané v Google Health: typ, čas, délka, vzdálenost a kalorie; a jen po samostatném souhlasu i spánek, tep (pětiminutové průměry), klidový tep, okysličení krve, dechová frekvence a kroky, které v Google Health zaznamenaly tvoje hodinky); OpenAI, když použiješ AI funkci a dal jsi k tomu samostatný souhlas (jen tu část dat, kterou daný požadavek potřebuje, třeba poslední spánek a variabilitu tepu, když se kouče ptáš na dnešní trénink; OpenAI je zpracovává naším jménem, nepoužívá je k trénování modelů a uchovává je nejvýš 30 dní kvůli odhalování zneužití); a Cloudflare, který Aurin provozuje a ukládá jeho databázi, přičemž GitHub každou noc spouští její zálohu do úložiště Cloudflare v EU. Jinak už jen kvůli bezpečnosti, kvůli povinnosti ze zákona nebo při fúzi, akvizici či prodeji služby, a to po tvém výslovném souhlasu.</li>
<li>Data z Googlu neprodáváme, nepoužíváme ani nepředáváme k reklamě a nepředáváme je reklamním platformám, obchodníkům s daty ani jiným přeprodejcům informací.</li>
<li>Z dat z Googlu Aurin také počítá další hodnoty, třeba připravenost, tréninkovou zátěž, cíle kalorií a trendy spánku a regenerace. Tyto odvozené a souhrnné hodnoty slouží jen ke stejným funkcím, nedostane je nikdo mimo výše uvedené služby, ani souhrnné či anonymizované, kromě velikosti tvých porcí, kterou vidí člověk, se kterým sdílíš jídelníček, a mažou se spolu s původními daty.</li>
<li>Data z Googlu, původní, souhrnná ani anonymizovaná, nepoužíváme k vývoji, zlepšování ani trénování modelů AI, našich ani cizích, ani k posuzování úvěruschopnosti nebo půjček.</li>
<li>Data z Googlu chráníme tak, jak popisuje část Uložení a zabezpečení, a uchováváme a mažeme je podle části Jak dlouho data uchováváme a jak je smazat.</li>
<li>Tvoje data nikdo nečte, pokud o to nepožádáš (třeba při řešení problému), pokud to nevyžaduje bezpečnost, například vyšetřování zneužití, nebo zákon. Pro interní provoz používáme jen souhrnná anonymizovaná data.</li>
</ul>
<p>Použití a předání informací získaných z Google API jiné aplikaci se řídí <a href="${API_POLICY}">zásadami Google API Services User Data Policy</a> včetně požadavků na omezené použití (Limited Use).</p>
<p>Použití informací získaných z Google Health API a vývojářských nástrojů se řídí <a href="${HEALTH_POLICY}">zásadami Google Health API Developer and User Data Policy</a> včetně požadavků na omezené použití (Limited Use).</p>
<h2>Jak používáme data z Apple Health</h2>
<ul>
<li>Na iPhonu Aurin čte z Apple Health jen údaje, které povolíš, třeba spánek, tréninky, tep, HRV, kroky, aktivní energii, VO₂max, váhu a jídlo a pití zapsané v jiných aplikacích. Používá je jen k tomu, aby ti ukázal a vyhodnotil regeneraci, tréninkovou zátěž, tréninky, jídelníček a kalorický cíl.</li>
<li>Deník, jen když ho povolíš (Nastavení → Zdroje dat → Apple Health → Deník): minuty všímavosti, čas na denním světle, hluk ve spánku, příznaky (bolest hlavy, rýma, bolest těla a potíže se žaludkem), sexuální aktivita (jen když zapneš Nastavení → Deník → Sexuální aktivita a dáš k tomu samostatný výslovný souhlas; jinak ji nečteme a co už máme, smažeme) a tréninky jógy nebo protahování, u každého jedna hodnota za den, a k tomu dny, kdy iPhone změnil časové pásmo. Slouží jen k vyplnění deníku. AI kouč vidí včerejší odpovědi u položek, které máš v deníku, a které návyky souvisejí s tvou připraveností další ráno (souhrnná čísla). Náladu, úzkost, konopí, CBD a léky dostane až poté, co zapneš Nastavení → Deník → Citlivé položky a dáš k tomu samostatný výslovný souhlas. Sexuální aktivita do AI nejde nikdy. Nálada se navíc sdílí oběma směry se Stavem mysli v Apple Health: náladu, kterou zapíšeš v deníku, tam zapíšeme, a nálada zaznamenaná jinde, třeba na Apple Watch, vyplní den, na který jsi ještě neodpověděl.</li>
<li>Sledování cyklu, jen když ho zapneš (Nastavení → Cyklus): menstruace, jejich síla, potíže, antikoncepce, fáze života (perimenopauza, menopauza) a hormonální terapie, pokud je nastavíš, prášky, které odklikneš, a data, která zadáš, a z Apple Health menstruace, ovulační testy, návaly horka, noční pocení a změny spánku, pokud je povolíš. Slouží k zobrazení cyklu, k hodnocení připravenosti proti tvému normálu v dané fázi a ke zlehčení náročného tréninku. AI kouč je dostane jen po zapnutí „Kouč ví o cyklu“, a to jen dnešní fázi, den cyklu, krvácení a potíže, jestli užíváš hormonální antikoncepci nebo máš pauzu v prášcích, obvyklou délku cyklu a počet dní do další menstruace, fázi života a hormonální terapii, nikdy data ani historii. Žádné připojené službě je neposíláme a po vypnutí sledování zůstanou uložené, dokud nesmažeš účet.</li>
<li>Zápis do Apple Health, jen když ho zapneš (Nastavení → Zdroje dat → Apple Health): tréninky, které zapíšeš v Aurinu, a u typů, které vybereš, i váha, kterou zadáš, denní jídlo (energie, bílkoviny, sacharidy, tuky, vláknina, cukry a sodík) a pití. Jen když je zapneš v Nastavení → Zdroje dat → Apple Health → Tréninky z jiných aplikací a potvrdíš: tvoje tréninky z Wahoo a Google Health (typ, čas, délka, vzdálenost a kalorie), které v Apple Health ještě nejsou. Jen když je vybereš v Nastavení → Zdroje dat → Apple Health → Zdravotní data → Z tvých dalších aplikací a potvrdíš: spánek, tep (pětiminutové průměry), klidový tep, okysličení krve, dechová frekvence a kroky, které v Google Health zaznamenaly tvoje hodinky, nikdy data, která Aurin přečetl z Apple Health. Číst je mohou i aplikace, kterým čtení Apple Health povolíš. iOS se tě na každý typ zeptá zvlášť a zápis vypneš na stejném místě nebo v Nastavení iPhonu → Zdraví → Přístup k datům a zařízení → Aurin. Co Aurin zapsal, zůstane v Apple Health i po smazání účtu.</li>
<li>Data z Apple Health jdou jen na náš server a kvůli funkcím, které používáš, ke službám z části Kdo data dostává. Neprodáváme je, nepoužíváme ani nepředáváme k reklamě a nedáváme je obchodníkům s daty.</li>
<li>Přístup změníš nebo zrušíš v Nastavení iPhonu → Zdraví → Přístup k datům a zařízení → Aurin. Už synchronizovaná data se smažou s účtem.</li>
</ul>
<h2>Kdo data dostává</h2>
<ul>
<li><strong>Intervals.icu</strong>, když ho připojíš: tréninky, které naplánuješ v Aurinu, tréninky, které v Aurinu dokončíš, poznámky k výživě a cíle kalorií v kalendáři, a jen když mu zdravotní data zapneš (při připojení nebo později v Nastavení → Zdroje dat → Intervals.icu → Zdravotní data) tréninky z Apple Zdraví, které tam nepřinesla jiná služba (typ, čas, vzdálenost, tep a kalorie), tvoji váhu a několikrát denně kopii denních wellness údajů z Google Health a Apple Zdraví (spánek, průměrný tep ve spánku, kroky, klidový tep, HRV, okysličení krve, dech, VO₂max a tělesný tuk). Jen když je zapneš v Nastavení → Zdroje dat → Intervals.icu → Tréninky z jiných aplikací a potvrdíš: tréninky z Wahoo jako jejich soubor s tréninkem (začátek, délka, vzdálenost, trasa, výkon, tep, kadence a kalorie) a tréninky z Google Health (typ, název, čas, délka, vzdálenost, tep a kalorie), které tam nepřinesla jiná služba. Intervals.icu s nimi zachází podle svých zásad ochrany soukromí.</li>
<li><strong>Wahoo</strong>, když ho připojíš: jízdy a běhy, které naplánuješ v Aurinu, s jejich úseky a cíli, aby se objevily v ELEMNT a KICKR, a tvoje FTP s výkonovými zónami, aby ELEMNT počítal se stejným FTP a zónami jako Aurin. Wahoo s nimi nakládá podle svých zásad ochrany osobních údajů.</li>
<li><strong>Google Health</strong>: jídlo a pití, které zapíšeš, a když to povolíš, i tvoje váha a tréninky, které v Aurinu dokončíš. Jen když je zapneš v Nastavení → Zdroje dat → Google Health → Tréninky z jiných aplikací a potvrdíš: tvoje tréninky z Wahoo (typ, název, čas, délka, vzdálenost, tep a kalorie), které v Google Health ještě nejsou. Google s nimi zachází podle svých zásad ochrany soukromí.</li>
<li><strong>Člověk, se kterým sdílíš jídelníček</strong>, až když to oba potvrdíte: tvoje jméno, společná jídla, velikost tvé porce, dny vaření, nákupní seznam a název iPhonu, který ho drží v Připomínkách. Seznam potravin, které nejíš, uvidí jen se zapnutým Sdílet, co nejím. I když je vypnuté, jídla pro vás oba se vybírají podle seznamu a tvého způsobu stravování, takže si může domyslet, co nejíš, třeba kvůli alergii. Tvoji váhu, cíl kalorií, spánek, tep ani tréninky nevidí. Velikost tvé porce ale vychází z tvého cíle kalorií a tréninku, takže si je podle ní může přibližně odhadnout, třeba že máš náročný tréninkový den. Kdo má odkaz, kterým zveš, vidí tvoje jméno.</li>
<li><strong>OpenAI</strong> (USA), když použiješ AI funkci (třeba asistenta, rozpoznání jídla z fotky, etikety nebo popisu, revizi plánu, zhodnocení tréninku, popis cviku nebo rozpoznání vybavení posilovny z fotek nebo webu posilovny), každý den kvůli krátkému shrnutí kouče na Dnes, Tréninku a Jídle, které kouč píše sám z dat dané obrazovky, ve dnech, kdy jako aktivita dne vyjde kolo nebo běh, kvůli tomu tréninku, který kouč sám vybere nebo sestaví (i na pozadí) z tvé připravenosti, spánku, pocitu, posledních tréninků a cíle, když filtrům v knihovně odpovídá málo tréninků, kvůli tréninku na míru, po jízdě nebo běhu kvůli revizi zbytku týdne z toho, jak trénink šel, tvých poznámek a paměti kouče, a v noci po dni, kdy jsi s koučem mluvil, kvůli poznámce k tomu dni a jeho paměti: data, která daný požadavek potřebuje, třeba tvoji zprávu, fotku a související údaje o tréninku, spánku, zdraví a výživě, včetně dat z připojeného prstenu Ultrahuman nebo WHOOPu. OpenAI je zpracovává naším jménem podle svých podmínek zpracování dat přes API: data poslaná přes API nepoužívá k trénování modelů a uchovává je nejvýš 30 dní kvůli odhalování zneužití, pokud mu zákon neukládá uchovat je déle. Ani my tvoje data z žádné připojené služby, třeba z Intervals.icu, nepoužíváme k trénování modelů AI.</li>
<li><strong>Cloudflare</strong> provozuje Aurin, ukládá jeho databázi v Evropě a uchovává technické záznamy.${email ? ' Jeho služba Email Service posílá kódy pro přihlášení a potvrzení a upozornění na nové přístupové klíče a na odhlášení ostatních zařízení.' : ''} Na webu Cloudflare Turnstile ověřuje, že formulář čekací listiny posílá člověk. Čte k tomu technické údaje o prohlížeči a nenastavuje sledovací cookies.</li>
<li><strong>Google</strong> (Google Workspace) provozuje naši schránku ${CONTACT_EMAIL}: e-maily, které nám napíšeš, včetně žádostí o tvoje práva, a co napíšeš v hlášení problému z aplikace, s obrazovkou, technickými údaji a e-mailem a identifikátorem tvého účtu, nikdy snímek obrazovky ani diagnostiku. Přijde do ní i návrh funkce a tvoje odpověď o prvních dnech s Aurinem, s verzí aplikace a iOS, jazykem aplikace a e-mailem a identifikátorem tvého účtu. Chodí do ní i náš denní provozní přehled, který účty uvádí jen identifikátorem. Google je zpracovává naším jménem. Tyto e-maily mažeme ručně, jakmile je tvoje věc vyřízená, nejpozději 12 měsíců poté, návrhy a odpovědi o prvních dnech nejpozději 12 měsíců od doručení.</li>
<li><strong>Apple</strong>, když povolíš oznámení (Nastavení → Oznámení): token tvého iPhonu pro oznámení a text každého oznámení, třeba ranní připravenosti nebo zprávy od kouče, které Applova služba pro oznámení doručí do tvého iPhonu. Se zapnutým Skrýt zdravotní údaje (Nastavení → Oznámení) nenese ranní oznámení žádné zdravotní hodnoty, jen zprávu, že je ráno spočítané. Vypnutím oznámení nebo odhlášením se token smaže.</li>
<li><strong>Apple</strong>, když koupíš Aurin Pro: náhodný identifikátor tvého účtu Aurin, který aplikace k nákupu přidá, aby záznamy App Storu o něm došly ke správnému účtu. Apple s nákupem nakládá podle svých zásad ochrany soukromí.</li>
<li><strong>Apple</strong>, když tě z waitlistu přidáme k testerům: tvůj e-mail, aby ti TestFlight poslal, jak Aurin nainstalovat. Apple s ním nakládá podle svých zásad ochrany soukromí.</li>
<li><strong>Apple Weather</strong> (WeatherKit) dostane jen místo, které vybereš pro počasí v plánu tréninků: vyhledané místo (hledání používá Apple Mapy), nebo tvou polohu zaokrouhlenou zhruba na 1 km, pokud ji povolíš. Bez toho aplikace počasí neukazuje.</li>
<li><strong>Open-Meteo</strong> (Švýcarsko) dostane stejné místo namísto Apple Weather, jen když náš server nemá Apple Weather k dispozici. Požadavek posílá náš server, takže Open-Meteo nevidí tvou IP adresu.</li>
<li><strong>Open Food Facts</strong> (Francie) dostane číslo čárového kódu, který naskenuješ a který katalog potravin Aurinu nezná, a etiketu potraviny, kterou jsme schválili pro všechny (název, značku, čárový kód, velikost balení a nutriční hodnoty, nikdy kdo ji navrhl), když k ní Open Food Facts ještě nemá hodnoty; tu etiketu zveřejní pod licencí ODbL. Požadavky posílá náš server, takže Open Food Facts nevidí tvou IP adresu ani nic dalšího o tobě.</li>
<li><strong>GitHub</strong> (GitHub Actions) každou noc zálohuje databázi: vyexportuje databáze Aurinu a kopii předá do úložiště Cloudflare v EU, kde se po 28 dnech smaže. Na GitHubu kopie existuje, jen dokud záloha běží.</li>
<li><strong>Úřady</strong>, jen když to vyžaduje zákon.</li>
</ul>
<p>Když skenuješ čárový kód nebo etiketu bez AI, nebo vybereš fotku s kódem, obrázek se zpracuje přímo ve tvém zařízení. Fotky cviků se načítají z GitHubu (Free Exercise DB), a kde cvik žádnou nemá, načte se náhled jeho videa z YouTube; tyto služby vidí jen tvou IP adresu a který obrázek se načítá. Videa cviků jsou vložená z YouTube v režimu se zvýšenou ochranou soukromí a YouTube dostane víc dat, až když video spustíš.</p>
<p><strong>Databáze potravin.</strong> Hledání potravin používá katalog uložený u Aurinu (co hledáš, se nikam dál neposílá, jen naskenovaný čárový kód, který katalog nezná, jde do Open Food Facts, viz výše), sestavený z otevřených dat: Open Food Facts (© přispěvatelé Open Food Facts, <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a>), USDA FoodData Central (volné dílo), Fineli od THL (CC BY 4.0), Ciqual od Anses (Licence Ouverte / CC BY 4.0) a CoFID od Public Health England (Open Government Licence 3.0). Katalog jako databáze je k dispozici pod licencí ODbL; hodnoty jsou převzaté ze zdrojů a nejsou ověřené proti každé etiketě.</p>
<p><strong>Předávání mimo EU.</strong> Některé z výše uvedených služeb jsou mimo Evropskou unii. Pro ně platí tyto záruky, které vyžaduje GDPR (kapitola V):</p>
<ul>
<li><strong>Cloudflare, Inc.</strong> (USA), náš zpracovatel: certifikace v rámci EU–USA pro ochranu údajů (Data Privacy Framework) a standardní smluvní doložky EU v jeho dodatku o zpracování údajů. Databáze Aurinu i zálohy jsou uložené v EU.</li>
<li><strong>Google</strong> (Google Ireland Ltd a Google LLC, USA), náš zpracovatel pro e-mailovou schránku: certifikace Google LLC v rámci Data Privacy Framework a standardní smluvní doložky EU v dodatku Googlu o zpracování údajů v cloudu (Cloud Data Processing Addendum).</li>
<li><strong>OpenAI</strong> (USA), náš zpracovatel: smlouvu máme s OpenAI Ireland Ltd a data, která jdou dál k OpenAI do USA, chrání standardní smluvní doložky EU v dodatku OpenAI o zpracování údajů.</li>
<li><strong>Apple</strong> (Apple Distribution International Ltd., Irsko, a Apple Inc., USA): pro oznámení a Apple Weather náš zpracovatel, pro App Store a TestFlight samostatný správce. Pro lidi v EU je naším protějškem Apple Distribution International Ltd. v Irsku a data, která jdou dál k Apple Inc. do USA, chrání standardní smluvní doložky EU.</li>
<li><strong>GitHub, Inc.</strong> (USA), náš zpracovatel pro zálohu a úložiště fotek cviků: certifikace v rámci Data Privacy Framework a standardní smluvní doložky EU v jeho smlouvě o ochraně údajů.</li>
<li><strong>Google LLC</strong> (USA), pro Google Health a YouTube samostatný správce, kterého se rozhodneš používat: certifikace v rámci Data Privacy Framework.</li>
<li><strong>Intervals.icu Ltd</strong> (Spojené království, servery v Německu a Finsku), samostatný správce: rozhodnutí Evropské komise o odpovídající ochraně pro Spojené království.</li>
<li><strong>Wahoo Fitness</strong> (USA), samostatný správce: dostane jen jízdy a běhy, které naplánuješ, a tvoje FTP s výkonovými zónami, protože sis Wahoo připojil, abys je měl ve svém zařízení (čl. 49 odst. 1 písm. b) GDPR).</li>
<li><strong>Open-Meteo GmbH</strong> (Švýcarsko): rozhodnutí Evropské komise o odpovídající ochraně pro Švýcarsko.</li>
<li><strong>WHOOP</strong> (USA) a <strong>Ultrahuman</strong> (Indie) jsou služby, které připojíš, aby z nich Aurin mohl číst tvoje data. Aurin jim posílá jen své žádosti o tato data s přístupem, který jsi udělil, a žádná tvoje data.</li>
</ul>
<p>Kopii těchto záruk si můžeš vyžádat na <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. Firmy certifikované v rámci Data Privacy Framework jsou na seznamu na <a href="https://www.dataprivacyframework.gov/list">dataprivacyframework.gov</a>.</p>
<h2>Uložení a zabezpečení</h2>
<ul>
<li>Data jsou uložená v databázi Aurinu u Cloudflare a jsou šifrovaná. Všechna spojení používají HTTPS.</li>
<li>V aplikaci na iPhonu si Aurin ukládá do šifrované mezipaměti zařízení (mimo zálohy iCloudu) nedávné přehledy obrazovek a konverzace s koučem z posledních 14 dnů, aby se obrazovky otevřely okamžitě i bez signálu; při odhlášení, pozastavení zdravotních dat nebo smazání účtu se tato kopie ze zařízení ihned vymaže.</li>
<li>Přístupové tokeny a klíče API k propojeným službám jsou navíc šifrované (AES-GCM) klíčem, který je uložený mimo databázi.</li>
<li>Každý uživatel vidí jen svoje data, kromě toho, co někomu sám sdílíš (jídelníček nebo trénink). Přihlašuješ se ${methods.cs} a tvoje relace je podepsaná cookie, kterou skripty nepřečtou.</li>
<li>K systémům, na kterých Aurin běží, má přístup jen provozovatel a data uživatelů nečte, kromě případů popsaných výše.</li>
</ul>
<h2>Jak dlouho data uchováváme a jak je smazat</h2>
<ul>
<li>Data uchováváme, dokud máš účet. Účet, do kterého se nikdo dva roky nepřihlásil, automaticky smažeme i se všemi daty.</li>
<li><strong>Odpojení služby</strong> v Nastavení zastaví čtení i zápis do ní a smaže uložený přístup; u Googlu se Aurin vzdá přístupu i přímo u Googlu. Data, která se do té doby načetla, zůstanou v tvém účtu, dokud je nesmažeš, nebo nesmažeš účet.</li>
<li><strong>Sdílený jídelníček:</strong> tvoje jméno, způsob stravování a potraviny, které nejíš, u něj zůstávají, dokud se neodpojíš. Naplánovaná jídla se mažou asi po čtyřech týdnech, velikosti porcí asi po dvou týdnech a odškrtnuté položky starého nákupu asi po 30 dnech, vždy když se uloží nové. V pozvánce je tvoje jméno, dny vaření a jídla naplánovaná od minulého týdne dál, nikdy to, co nejíš; smaže se, jakmile ji někdo přijme nebo ji zrušíš, jinak zhruba do dne po skončení sedmidenní platnosti. Odpojením se hned smaže celý společný plán, vám oběma. Odpojí tě i pozastavení zdravotních dat a smazání účtu.</li>
<li><strong>Pozastavení zdravotních dat</strong> v Nastavení → Soukromí a data odvolá tvůj souhlas se zpracováním údajů o zdraví i s AI funkcemi. Aurin okamžitě přestane údaje o zdraví číst, synchronizovat a posílat (do připojených služeb, AI funkcí i oznámení) a smaže ty, které uchovává (u velkého účtu zbytek do několika minut): spánek, tep, HRV, váhu a tělesné míry, jídlo a seznam toho, co nejíš, tréninky a plány, deník, cyklus, historii asistenta, paměť kouče, hlášení problémů i odpověď o prvních dnech. Účet, přihlášení, přístupové klíče, předplatné, koupené zprávy kouči (kolik ti jich zbývá), nastavení a připojené služby (pozastavené, ne odpojené) zůstanou. Když zdravotní data znovu zapneš, dáš nový souhlas a Aurin načte historii znovu ze služeb, které ji uchovávají, jako Apple Health a Google Health; co jsi zadal jen v Aurinu, se nevrátí (kopie ti zůstane ve staženém souboru). Zálohy databáze se přepíšou do 30 dní.</li>
<li><strong>Smazání účtu</strong> v Nastavení → Soukromí a data okamžitě smaže tvůj účet a natrvalo všechna data v Aurinu kromě toho, co popisují další dva body (u velkého účtu zbytek do několika minut): profil, jídla, tréninky, spánek a zdravotní data, připojení služeb, přístupové klíče, historii asistenta i paměť kouče. Smaže se i záznam o tvých souhlasech. Aurin se zároveň vzdá přístupu k tvému účtu Google a smaže svou kopii v zařízení, ve kterém účet mažeš. Zálohy databáze se přepíšou do 30 dní.</li>
<li>Aby smazání účtu a nová registrace nevynulovaly limity používání AI funkcí, ponecháme po smazání otisky tvého e-mailu a účtu Apple nebo Google, přes který ses přihlašoval, vytvořené tajným klíčem, a kolik z limitů jsi využil tento týden a měsíc. Nový účet se stejným e-mailem, účtem Apple nebo Google na to naváže. Tento záznam se smaže, jakmile ten týden i měsíc skončí, nejpozději zhruba do pěti týdnů.</li>
<li>Aby vrácený nebo už využitý nákup nešel použít znovu v novém účtu, uchováváme otisk identifikátoru z App Storu u každého balíčku zpráv kouči a identifikátor předplatného z App Storu, za které Apple vrátil peníze ve chvíli, kdy ho neměl žádný účet, nebo které při smazání účtu už skončilo či za něj byly vráceny peníze. Ani jedno není po smazání účtu spojené s tebou ani s účtem. Identifikátor předplatného smažeme asi 13 měsíců po jeho posledním záznamu. Otisk balíčku nemá časový limit, protože balíček nevyprší.</li>
<li>Statistiku používání (denní součty a návraty a první den podle týdne registrace) uchováváme 180 dní. Neobsahuje účet, proto po smazání účtu zůstává; co kvůli tomu držíme u tvého účtu, se smaže s ním.</li>
<li>Přístupový klíč přestaneš používat, když ho smažeš z iPhonu nebo ze správce hesel. Smazáním účtu zmizí z Aurinu všechny tvoje přístupové klíče.</li>
<li>Co Aurin zkopíroval do Intervals.icu nebo Google Health, tam zůstane; smazat to můžeš v těchto službách.</li>
<li>Přístup Aurinu můžeš kdykoli odebrat i ve svém účtu Google v části <a href="${GOOGLE_CONNECTIONS}">Aplikace a služby třetích stran</a>. Aurin pak už tvoje data z Googlu nepřečte ani nezapíše.</li>
${apple ? '<li>Přihlašování přes Apple pro Aurin ukončíš v nastavení svého Apple ID.</li>' : ''}
<li>Technické záznamy se uchovávají nejvýš 7 dní a OpenAI podle svých podmínek API uchovává požadavky AI nejvýš 30 dní. Shrnutí kouče na Dnes, Tréninku a Jídle se smažou, jakmile jsou starší než 7 dní, a poznámky z paměti kouče, jakmile jsou starší než zhruba měsíc, vždy když kouč napíše nové; když Aurin přestaneš používat, zmizí s tvým účtem.</li>
<li>E-mail z waitlistu smažeme, jakmile bude Aurin v App Storu, když smažeš účet v Aurinu, nebo 12 měsíců od zápisu, podle toho, co nastane dřív. O dřívější smazání nás můžeš požádat na <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</li>
</ul>
<p>Na stránce <a href="/support">Podpora</a> najdeš postup krok za krokem, jak data spravovat a smazat.</p>
<h2>Právní základ a tvoje práva</h2>
<p>Data zpracováváme, abychom ti poskytli službu, o kterou stojíš (čl. 6 odst. 1 písm. b) GDPR). Údaje o zdraví, z Google Health, Apple Health, Intervals.icu, Ultrahumanu, WHOOPu, Wahoo i ty, které zadáš sám, zpracováváme jen s tvým výslovným souhlasem (čl. 9 odst. 2 písm. a) GDPR). Dáváš ho v aplikaci před prvním použitím a my zaznamenáme, kdy a ke které verzi textu souhlasu; u něj, u souhlasu s AI i u souhlasu se sdíleným jídelníčkem také každé odvolání a nové udělení, dokud máš účet; synchronizace propojených služeb na pozadí běží až po něm. Posílání dat, která AI funkce potřebuje, do OpenAI vyžaduje samostatný výslovný souhlas (čl. 9 odst. 2 písm. a) GDPR): vlastní zaškrtávací políčko na začátku, nebo později v aplikaci (třeba „Povolit AI“ u kouče). Bez něj Aurin do OpenAI nic neposílá a zbytek Aurinu funguje dál. Odvoláš ho kdykoli v Nastavení → Soukromí a data → AI funkce. Zvláštní výslovný souhlas (čl. 9 odst. 2 písm. a) GDPR) potřebuje i to, aby se potraviny, které nejíš, včetně alergií, použily pro jídelníček, který s někým sdílíš, a aby ten druhý viděl velikost tvých porcí. Dáváš ho před propojením a odvoláš ho odpojením. E-mail ve waitlistu zpracováváme na tvou žádost jako krok před používáním Aurinu (čl. 6 odst. 1 písm. b) GDPR). Souhlas odvoláš v Nastavení → Soukromí a data → Pozastavit zdravotní data, kde si předtím můžeš stáhnout všechna svoje data; odvoláš ho i smazáním účtu. Odpojením služby zastavíš nová data z ní. Odvoláním nepřestává být zákonné zpracování před ním. Poskytnout údaje o zdraví ti neukládá zákon ani smlouva. Bez tvého souhlasu je ale Aurin nemůže číst ani uchovávat, takže části, které na nich stojí, jako připravenost, spánek a tréninková zátěž, nefungují. E-maily o novinkách Aurinu posíláme na základě oprávněného zájmu informovat své zákazníky o vlastní službě (čl. 6 odst. 1 písm. f) GDPR a § 7 odst. 3 zákona č. 480/2004 Sb.); u účtu, kterého se ptáme později v aplikaci, na základě tvého souhlasu (čl. 6 odst. 1 písm. a) GDPR). Kde nám zpracování ukládá zákon, třeba vést záznam o tvých souhlasech, abychom doložili, že jsi je dal, vyřídit žádost o uplatnění tvých práv nebo zákonnou žádost úřadu, zpracováváme data ke splnění této právní povinnosti (čl. 6 odst. 1 písm. c) GDPR). Technické záznamy, kontrola Turnstile u formuláře waitlistu, záznam o instalaci testovací verze, otisky a identifikátory nákupů, které drží vrácený nebo už využitý nákup mimo nový účet, historie záznamů o nákupech z App Store a datum prvního stažení, záznam, který drží limity AI funkcí i po smazání účtu, tvoji odpověď na otázku „Jaké jsou tvoje první dny s Aurinem?“ a statistiku používání zpracováváme na základě oprávněného zájmu na bezpečné a férově používané službě, na tom, abychom věděli, jak se aplikace používá a jak zkušební období a předplatná probíhají a kolik vynášejí, a na zlepšení prvních dní v Aurinu (čl. 6 odst. 1 písm. f) GDPR). Námitku proti statistice používání vzneseš v Nastavení → Soukromí a data → Sdílet data o používání a pak tě bez výjimky přestaneme počítat. Proti zbytku můžeš kdykoli vznést námitku na <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>; pak přestaneme, ledaže máme závažné důvody pokračovat, třeba bezpečnost.</p>
<p>Máš právo na přístup ke svým datům, jejich opravu a výmaz, na omezení zpracování, vznesení námitky a na přenositelnost dat. Většinu z toho uděláš přímo v aplikaci: v Nastavení → Soukromí a data si všechna svoje data stáhneš jako soubor JSON Lines (NDJSON), pozastavíš zdravotní data, nebo smažeš účet. Na žádost odpovíme do jednoho měsíce a zdarma; u složité ji můžeme prodloužit nejvýš o další dva měsíce a důvod ti řekneme během prvního měsíce. Můžeš si také stěžovat u Úřadu pro ochranu osobních údajů (<a href="https://uoou.gov.cz">uoou.gov.cz</a>) nebo u dozorového úřadu země EU, kde žiješ nebo pracuješ. Aurin o tobě nerozhoduje čistě automatizovaně způsobem, který by měl právní nebo podobně závažné účinky; návrhy kouče čekají na tvoje potvrzení.</p>
<h2>Děti</h2>
<p>Aurin není určený dětem mladším 16 let a jejich data vědomě nesbíráme.</p>
<h2>Změny</h2>
<p>Zásady upravíme, když se změní Aurin nebo způsob práce s daty, a aktuální verzi s datem zveřejníme na této stránce. Než data, která už máme, použijeme k novému účelu slučitelnému s původním (čl. 6 odst. 4 GDPR), upravíme tyto zásady a předem to oznámíme v aplikaci; k jinému novému účelu tě požádáme o souhlas. Údaje o zdraví a data uživatelů z Googlu k novému účelu použijeme jen s tvým souhlasem.</p>
<h2>Kontakt</h2>
<p>S dotazy k těmto zásadám nebo ke svým datům a s uplatněním svých práv se obrať na <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
<p class="muted">Závazné je anglické znění: <a href="/privacy">Privacy Policy</a>.</p>`
  });
}

// Terms of Use, in English and Czech; both versions say the same and neither one prevails.
// `pro` is the launch version, shown once Aurin Pro is needed for what it includes
// (AI_PAYWALL_ENABLED=true, subscription.js paywallOn): it drops the "free / in testing"
// sentences and takes effect on TERMS_LAUNCH, the App Store launch. Aurin has no external
// testers to give the 30 days' notice to, so the paywall goes on for everyone at launch.
const TERMS_UPDATED = {cs: '10. prosince 2026', en: '10 December 2026'};
const TERMS_LAUNCH = {cs: '7. prosince 2026', en: '7 December 2026'};
const APPLE_EULA = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const APPLE_REFUND = 'https://reportaproblem.apple.com';

// recipes: the recipe library is on for everyone (RECIPES_ENABLED "true"). Set the "Last updated" date when that happens.
export function termsPage(request, {pro = false, recipes = false} = {}) {
  const updated = pro ? TERMS_LAUNCH : TERMS_UPDATED;
  return doc(request, '/terms', {cs: 'Podmínky použití', en: 'Terms of Use'}, {
    en: `<p class="muted">Last updated: ${updated.en}</p>
<p>These terms are the agreement between you and the operator of Aurin when you use the Aurin iPhone app and aurin.health. Aurin is run by ${OPERATOR.en} (“we” below), reachable at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. By creating an account or using Aurin you agree to them. How we handle your personal data is described in the <a href="/privacy">Privacy Policy</a>.</p>
<h2>What Aurin does</h2>
<ul>
<li>Aurin reads the data you connect (Apple Health, Google Health, Intervals.icu, Ultrahuman Ring, WHOOP, Wahoo), evaluates your recovery and training load, and suggests workouts, training plans and nutrition targets.</li>
<li>Readiness, strain, calories, zones, Aurin age and similar numbers are estimates calculated from your devices’ measurements. They depend on the quality of that data and can be wrong. Aurin age is for wellness only: it is not a medical measurement and says nothing about your health risk.</li>
</ul>
<h2>Aurin is not medical care</h2>
<ul>
<li>Aurin is not a medical device. It does not diagnose, treat or prevent any disease and does not replace a doctor, physiotherapist or nutrition specialist.</li>
<li>Talk to a doctor before you start a new training programme or change your diet, especially if you have a health condition, are pregnant or take medication.</li>
<li>Stop exercising and get help if you feel pain, dizziness, chest pressure or unusual shortness of breath. In an emergency call your local emergency number (112 in the EU, 911 in the US).</li>
<li>Cycle tracking is not contraception. Do not use it to prevent or plan a pregnancy.</li>
<li>You decide whether a suggested workout or meal suits you, and you train at your own risk.</li>
</ul>
<h2>Your account</h2>
<ul>
<li>You must be at least 16 years old.</li>
<li>An account is for one person. Keep your sign-in (Apple, Google, e-mail or passkey) to yourself and tell us if you think someone else has access.</li>
<li>Fill in your profile truthfully. Calorie targets, zones and other estimates are based on it.</li>
</ul>
<h2>Your data</h2>
<ul>
<li>Your data remains yours. You allow us to store and process it only to run Aurin for you and to count how the app is used, as daily totals (you can turn this off), as the Privacy Policy describes. We do not sell it or use it for advertising.</li>
<li>You can download a copy or delete everything at any time in <strong>Settings → Privacy &amp; data</strong>.</li>
</ul>
<h2>Connected services</h2>
<ul>
<li>Apple Health, Google Health, Intervals.icu, Ultrahuman, WHOOP and Wahoo are run by other companies under their own terms. We are not responsible for their availability, for the accuracy of the data they provide or for changes on their side, and a connection can stop working if a service changes or withdraws access.</li>
<li>Names and logos of these services belong to their owners. Aurin shows them only so you can see which service you are connecting. Aurin is not made, endorsed or sponsored by those companies.</li>
</ul>
<h2>AI features</h2>
<ul>
<li>The coach, reading food photos and labels, looking up foods, planning the week, recognizing gym equipment and reviewing workouts use artificial intelligence. They work only with your consent, which you can withdraw in <strong>Settings → Privacy &amp; data → AI features</strong>. The rest of Aurin works without them.</li>
<li>AI answers are generated automatically and can be incomplete or wrong, including nutrition values and ingredients. Check them before you rely on them, especially if you have an allergy or follow a medical diet.</li>
</ul>
${recipes ? `<h2>Recipes</h2>
<ul>
<li>Nutrition values in recipes are estimates. They depend on the products and amounts you use.</li>
<li>Aurin does not suggest recipes whose listed ingredients have something from your “I don’t eat” list, but it cannot see what is in the product you buy. If you have an allergy, read the label of every ingredient, every time.</li>
</ul>
` : ''}<h2>Price</h2>
<p>${pro ? '' : 'Aurin is currently free, AI features included. After the release, '}Aurin Pro adds Aurin Intelligence (the coach, plan changes in your own words, workout, day and week reviews, food from a photo, words or the web, and gym equipment from a photo or the web), adaptive training plans for races and goals, Aurin age, vitamins and minerals, and your own macros and nutrient targets. Readiness, sleep and strain, cycle tracking, the calorie target and macros, the food and gym log${pro ? ', 5 photos of food a month read by AI' : ''} and a starter plan for every sport stay free.</p>
<p>Aurin Pro is an auto-renewing subscription sold only through the App Store, where Apple handles payment, cancellation and refunds. It runs monthly or for 12 months, paid at once or, where Apple offers it, monthly over the 12 months. The app shows the price, period and conditions before you buy; a 12-month plan can start with a free week, once per Apple ID. A subscription renews until you cancel it in your Apple account’s subscriptions (in the app, Settings → Aurin Pro) at least 24 hours before the period ends. On the 12-month plan paid monthly, cancelling stops the next renewal and the remaining payments for the current 12 months are still due.</p>
<p>Some extras can also be bought in the app. Such an extra belongs to the account it was bought in and does not expire while the account exists, but it ends, used or not, when the account is deleted, including the automatic deletion of an account nobody has signed in to for two years. Apple cannot restore it, and refunds go through Apple. AI features can have usage limits, which may differ by plan and which we may change. We change what Aurin Pro includes or its usage limits only for a good reason, such as a new or improved feature, a change at a connected service or an AI provider, security, running costs or a change in the law, and the price you pay does not go up because of it. If a change makes Aurin Pro noticeably worse for you, we tell you at least 30 days ahead by e-mail and in the app. You can then end the subscription without any fee, including the remaining payments of a 12-month plan paid monthly, within 30 days after we tell you or after the change takes effect, whichever is later. Ask Apple for a refund of the time you paid for and will not use at <a href="${APPLE_REFUND}">reportaproblem.apple.com</a>; if Apple declines, write to us and we will refund it.${pro ? '' : ' While Aurin is in testing, purchases in TestFlight are Apple’s test purchases and cost nothing. Before Aurin Pro is needed for the features it includes, we will tell you at least 30 days in advance.'} We never charge you without your purchase.</p>
<h2>Fair use</h2>
<p>Do not try to get around Aurin’s security, access someone else’s account or data, overload the service, download it automatically, copy or resell it, or use it for anything unlawful. Reverse engineering is allowed only where the law permits it.</p>
<h2>Availability and changes</h2>
<ul>${pro ? '' : `
<li>Aurin is currently in testing through Apple’s TestFlight: test builds expire, and the app changes more often than a released one.</li>`}
<li>We develop Aurin continuously, so features can change, move or be removed. We do our best to keep it running, but we cannot promise it will always be available or free of errors. We provide the updates needed to keep Aurin working as described, through the App Store or TestFlight; install them when they come.</li>
<li>If we ever shut Aurin down, we will tell you at least 30 days ahead in the app or by e-mail, so you can download your data.</li>
</ul>
<h2>Liability</h2>
<ul>
<li>Aurin is provided as it is. As far as the law allows, we are not liable for indirect damage, for data in connected services or for decisions you make based on Aurin’s estimates and suggestions.</li>
<li>Nothing in these terms limits liability that the law does not allow to be limited, in particular for harm to life or health or for damage caused intentionally or through gross negligence, and nothing limits your rights as a consumer.</li>
</ul>
<h2>Ending your use</h2>
<ul>
<li>You can stop at any time by deleting your account in <strong>Settings → Privacy &amp; data → Delete account</strong>.</li>
<li>Deleting your account does not cancel an Aurin Pro subscription: Apple keeps charging it until you cancel it in your Apple account’s subscriptions.</li>
<li>We may suspend or close an account that seriously or repeatedly breaks these terms. Unless the law prevents it, we tell you by e-mail why.</li>
<li>An account nobody has signed in to for two years is deleted, as the Privacy Policy describes.</li>
</ul>
<h2>Aurin’s name and content</h2>
<p>The app, this website, the name Aurin, its logo, texts and graphics belong to the operator. You may use the app for your own personal, non-commercial purposes.</p>
<h2>App Store</h2>
<p>If you got Aurin from the App Store, Apple’s <a href="${APPLE_EULA}">Licensed Application End User License Agreement</a> applies as well. These terms are between you and us, not Apple. Apple has no obligation to provide maintenance, support or a warranty for Aurin, and any claim about the app, including product liability, consumer protection or intellectual property claims, is ours to handle, not Apple’s. Apple and its subsidiaries are third-party beneficiaries of these terms and may enforce them against you. You confirm that you are not in a country under a US government embargo and not on any US list of prohibited or restricted parties.</p>
<h2>Changes to these terms</h2>
<p>We publish every change on this page with its date. Before a significant change takes effect, we tell you at least 30 days ahead in the app or by e-mail. If you do not agree, you can cancel Aurin Pro and delete your account before then.</p>
<h2>Law and disputes</h2>
<p>These terms are governed by Czech law. If you are a consumer living in another country, you keep the protection that the mandatory law of that country gives you. If something goes wrong, write to us first and we will try to put it right. If you are a consumer, you can also turn to the Czech Trade Inspection Authority (<a href="https://www.coi.cz">coi.cz</a>), which handles out-of-court resolution of consumer disputes with traders in the Czech Republic.</p>
<h2>Contact</h2>
<p><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>`,
    cs: `<p class="muted">Poslední změna: ${updated.cs}</p>
<p>Tyto podmínky jsou dohodou mezi tebou a provozovatelem Aurinu, když používáš aplikaci Aurin pro iPhone a web aurin.health. Aurin provozuje ${OPERATOR.cs} (dál „my“), na adrese <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. Založením účtu nebo používáním Aurinu s nimi souhlasíš. Jak zacházíme s tvými osobními údaji, popisují <a href="/privacy">Zásady ochrany soukromí</a>.</p>
<h2>Co Aurin dělá</h2>
<ul>
<li>Aurin čte data, která propojíš (Apple Zdraví, Google Health, Intervals.icu, prsten Ultrahuman, WHOOP, Wahoo), vyhodnocuje tvou regeneraci a tréninkovou zátěž a navrhuje tréninky, tréninkové plány a cíle výživy.</li>
<li>Připravenost, námaha, kalorie, zóny, Aurin age a podobná čísla jsou odhady spočítané z měření tvých zařízení. Závisí na kvalitě těchto dat a můžou být nepřesné. Aurin age slouží jen pro wellness: není to lékařské měření a neříká nic o tvém zdravotním riziku.</li>
</ul>
<h2>Aurin není zdravotní péče</h2>
<ul>
<li>Aurin není zdravotnický prostředek. Nediagnostikuje, neléčí ani nepředchází nemocem a nenahrazuje lékaře, fyzioterapeuta ani odborníka na výživu.</li>
<li>Než začneš nový tréninkový program nebo změníš jídelníček, poraď se s lékařem, hlavně když máš zdravotní potíže, jsi těhotná nebo užíváš léky.</li>
<li>Když při cvičení cítíš bolest, závrať, tlak na hrudi nebo nezvyklou dušnost, přestaň a vyhledej pomoc. V nouzi volej místní tísňovou linku (v EU 112, v Česku také 155).</li>
<li>Sledování cyklu není antikoncepce. Nepoužívej ho k zabránění ani plánování těhotenství.</li>
<li>Jestli ti navržený trénink nebo jídlo sedí, rozhoduješ ty a trénuješ na vlastní odpovědnost.</li>
</ul>
<h2>Tvůj účet</h2>
<ul>
<li>Musí ti být aspoň 16 let.</li>
<li>Účet je pro jednoho člověka. Přihlášení (Apple, Google, e-mail nebo přístupový klíč) si nech pro sebe, a když máš podezření, že k účtu má přístup někdo jiný, dej nám vědět.</li>
<li>Profil vyplň pravdivě. Vychází z něj cíl kalorií, zóny i další odhady.</li>
</ul>
<h2>Tvoje data</h2>
<ul>
<li>Data zůstávají tvoje. Dovoluješ nám je ukládat a zpracovávat jen proto, abychom ti mohli Aurin provozovat a počítat, jak se aplikace používá, jako denní součty (to můžeš vypnout), tak jak to popisují Zásady ochrany soukromí. Neprodáváme je ani je nepoužíváme k reklamě.</li>
<li>Kopii si stáhneš nebo všechno smažeš kdykoli v <strong>Nastavení → Soukromí a data</strong>.</li>
</ul>
<h2>Propojené služby</h2>
<ul>
<li>Apple Zdraví, Google Health, Intervals.icu, Ultrahuman, WHOOP a Wahoo provozují jiné firmy podle svých podmínek. Neodpovídáme za jejich dostupnost, za správnost dat, která poskytují, ani za změny na jejich straně a propojení může přestat fungovat, když služba něco změní nebo přístup odebere.</li>
<li>Názvy a loga těchto služeb patří jejich vlastníkům. Aurin je ukazuje jen proto, aby bylo vidět, kterou službu propojuješ. Aurin tyto firmy nevytvořily, nedoporučují ani nesponzorují.</li>
</ul>
<h2>AI funkce</h2>
<ul>
<li>Kouč, čtení fotek jídla a etiket, dohledání potravin, plánování týdne, rozpoznání vybavení posilovny a hodnocení tréninků používají umělou inteligenci. Fungují jen s tvým souhlasem, který odvoláš v <strong>Nastavení → Soukromí a data → AI funkce</strong>. Zbytek Aurinu funguje i bez nich.</li>
<li>Odpovědi AI vznikají automaticky a můžou být neúplné nebo chybné, včetně nutričních hodnot a složení. Než se na ně spolehneš, zkontroluj je, hlavně když máš alergii nebo držíš léčebnou dietu.</li>
</ul>
${recipes ? `<h2>Recepty</h2>
<ul>
<li>Výživové hodnoty u receptů jsou odhad. Záleží na výrobcích a množství, které použiješ.</li>
<li>Aurin nenavrhuje recepty, které mají v surovinách něco z tvého seznamu „Nejím“, ale nevidí, co je ve výrobku, který koupíš. Když máš alergii, přečti si pokaždé etiketu každé suroviny.</li>
</ul>
` : ''}<h2>Cena</h2>
<p>${pro ? 'Aurin Pro přidává' : 'Aurin je zatím zdarma, včetně AI funkcí. Po vydání přidá Aurin Pro'} funkce Aurin Intelligence (kouče, změny plánu vlastními slovy, hodnocení tréninku, dne a týdne, jídlo z fotky, slov nebo webu a vybavení posilovny z fotky nebo webu), adaptivní tréninkové plány na závody a cíle, Aurin age, vitamíny a minerály a vlastní makra a cíle živin. Připravenost, spánek a zátěž, sledování cyklu, kalorický cíl a makra, zápis jídla a posilovny${pro ? ', 5 fotek jídla měsíčně přečtených AI' : ''} a úvodní plán pro každý sport zůstávají zdarma.</p>
<p>Aurin Pro je automaticky obnovované předplatné, které prodáváme jen přes App Store, kde platbu, zrušení i vrácení peněz řeší Apple. Platí se měsíčně, nebo na 12 měsíců, a to najednou, nebo tam, kde to Apple nabízí, měsíčně po dobu 12 měsíců. Cenu, období a podmínky ti aplikace ukáže před nákupem; 12měsíční tarif může začít týdnem zdarma, jednou na Apple ID. Předplatné se obnovuje, dokud ho nezrušíš v předplatných svého účtu Apple (v aplikaci Nastavení → Aurin Pro) aspoň 24 hodin před koncem období. U 12měsíčního tarifu placeného měsíčně zrušení zastaví další obnovení a zbývající platby za běžících 12 měsíců se platí dál.</p>
<p>Některé doplňky jde v aplikaci i dokoupit. Takový doplněk patří k účtu, ve kterém byl koupený, a dokud účet existuje, nepropadá. Smazáním účtu ale zanikne, využitý i nevyužitý, i při automatickém smazání účtu, do kterého se dva roky nikdo nepřihlásil. Apple ho obnovit neumí a peníze vrací Apple. AI funkce můžou mít limity použití, které se můžou lišit podle tarifu a které můžeme měnit. Obsah Aurin Pro nebo jeho limity měníme jen z dobrého důvodu, například kvůli nové nebo vylepšené funkci, změně u propojené služby nebo poskytovatele AI, bezpečnosti, nákladům na provoz nebo změně zákona, a cena, kterou platíš, kvůli tomu nestoupne. Když tě změna znatelně znevýhodní, dáme ti to vědět aspoň 30 dní předem e-mailem a v aplikaci. Předplatné pak můžeš bez jakéhokoli poplatku ukončit, včetně zbývajících plateb u 12měsíčního tarifu placeného měsíčně, a to do 30 dní od oznámení, nebo od chvíle, kdy změna začne platit, podle toho, co nastane později. O vrácení peněz za zaplacenou dobu, kterou nevyužiješ, požádej Apple na <a href="${APPLE_REFUND}">reportaproblem.apple.com</a>; když Apple odmítne, napiš nám a peníze ti vrátíme.${pro ? '' : ' Dokud je Aurin v testování, nákupy v TestFlightu jsou testovací nákupy Applu a nic nestojí. Než bude Aurin Pro pro funkce, které obsahuje, potřeba, dáme ti to vědět aspoň 30 dní předem.'} Bez tvého nákupu ti nikdy nic neúčtujeme.</p>
<h2>Férové používání</h2>
<p>Nesnaž se obejít zabezpečení Aurinu, dostat se k cizímu účtu nebo datům, přetěžovat službu, automaticky ji stahovat, kopírovat ji nebo přeprodávat, ani ji používat k ničemu protiprávnímu. Zpětná analýza je dovolená jen tam, kde to povoluje zákon.</p>
<h2>Dostupnost a změny</h2>
<ul>${pro ? '' : `
<li>Aurin je zatím v testování přes TestFlight od Applu: testovací sestavení mají omezenou platnost a aplikace se mění častěji než vydaná.</li>`}
<li>Aurin průběžně vyvíjíme, takže se funkce můžou měnit, přesouvat nebo zmizet. Snažíme se, aby fungoval, ale nemůžeme slíbit, že bude vždy dostupný a bez chyb. Aktualizace potřebné k tomu, aby Aurin fungoval, jak popisujeme, dodáváme přes App Store nebo TestFlight; nainstaluj si je, když přijdou.</li>
<li>Kdybychom Aurin někdy ukončili, dáme ti to vědět aspoň 30 dní předem v aplikaci nebo e-mailem, ať máš čas si stáhnout data.</li>
</ul>
<h2>Odpovědnost</h2>
<ul>
<li>Aurin poskytujeme tak, jak je. V rozsahu, který zákon dovoluje, neodpovídáme za nepřímé škody, za data v propojených službách ani za rozhodnutí, která uděláš podle odhadů a návrhů Aurinu.</li>
<li>Nic v těchto podmínkách neomezuje odpovědnost, kterou zákon omezit nedovoluje, hlavně za újmu na životě nebo zdraví a za škodu způsobenou úmyslně nebo z hrubé nedbalosti, a nic neomezuje tvoje práva spotřebitele.</li>
</ul>
<h2>Konec používání</h2>
<ul>
<li>Přestat můžeš kdykoli smazáním účtu v <strong>Nastavení → Soukromí a data → Smazat účet</strong>.</li>
<li>Smazání účtu nezruší předplatné Aurin Pro: Apple ho účtuje dál, dokud ho nezrušíš v předplatných svého účtu Apple.</li>
<li>Účet, který vážně nebo opakovaně porušuje tyto podmínky, můžeme pozastavit nebo zrušit. Pokud to zákon nezakazuje, napíšeme ti e-mailem proč.</li>
<li>Účet, do kterého se dva roky nikdo nepřihlásil, smažeme, jak popisují Zásady ochrany soukromí.</li>
</ul>
<h2>Název a obsah Aurinu</h2>
<p>Aplikace, tento web, název Aurin, jeho logo, texty a grafika patří provozovateli. Aplikaci smíš používat pro vlastní osobní a nekomerční potřebu.</p>
<h2>App Store</h2>
<p>Pokud máš Aurin z App Storu, platí navíc <a href="${APPLE_EULA}">licenční smlouva Apple pro koncové uživatele</a> (Licensed Application End User License Agreement). Tyto podmínky jsou mezi tebou a námi, ne Applem. Apple nemá povinnost poskytovat k Aurinu údržbu, podporu ani záruku a jakýkoli nárok týkající se aplikace, včetně odpovědnosti za výrobek, ochrany spotřebitele nebo duševního vlastnictví, řešíme my, ne Apple. Apple a jeho dceřiné společnosti jsou oprávněnou třetí stranou těchto podmínek a mohou je vůči tobě vymáhat. Potvrzuješ, že nejsi v zemi, na kterou vláda USA uvalila embargo, ani na žádném seznamu zakázaných nebo omezených osob USA.</p>
<h2>Změny podmínek</h2>
<p>Každou změnu zveřejníme na této stránce s datem. Než začne platit podstatná změna, dáme ti to vědět aspoň 30 dní předem v aplikaci nebo e-mailem. Když nesouhlasíš, můžeš do té doby zrušit Aurin Pro a smazat účet.</p>
<h2>Právo a spory</h2>
<p>Tyto podmínky se řídí českým právem. Pokud jsi spotřebitel s bydlištěm v jiné zemi, zůstává ti ochrana, kterou ti dávají kogentní předpisy té země. Když se něco pokazí, napiš nám nejdřív a pokusíme se to napravit. Jako spotřebitel se můžeš obrátit také na Českou obchodní inspekci (<a href="https://www.coi.cz">coi.cz</a>), která mimosoudně řeší spory spotřebitelů s obchodníky z České republiky.</p>
<h2>Kontakt</h2>
<p><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>`
  });
}

export function supportPage(request, {apple = false, email = false, open = false} = {}) {
  return doc(request, '/support', {en: 'Support'}, {
    en: `<p>${open ? '' : 'Aurin is currently in testing through Apple’s TestFlight; access is by invitation from the waitlist at aurin.health. '}If something does not work, report it in the app or write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. Never send passwords, API keys or other secrets.</p>
<h2 id="problem">Reporting a problem</h2>
<ol>
<li>In the app, open <strong>Settings → Help → Report a problem</strong>.</li>
<li>Under <strong>What happened</strong>, describe the problem and roughly when it happened. Add a screenshot if it helps.</li>
<li>Leave <strong>Attach diagnostics</strong> on: the report then carries technical details about the app, syncing, recent errors, crashes and freezes, so the cause is easier to find. You can read them first under <strong>View diagnostics</strong>, or turn them off.</li>
<li>Choose <strong>Send</strong>.</li>
</ol>
<p>If you cannot open the app, e-mail <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> what went wrong, roughly when, the error message the app showed and your iPhone model and iOS version. For anything else, <strong>Settings → Help → Contact us</strong> opens an e-mail with your app version already filled in.</p>
<h2 id="idea">Suggesting a feature</h2>
<p>Missing something? Open <strong>Settings → Help → Suggest a feature</strong>, write what would help you and choose <strong>Send</strong>. Only your text and the app version are sent.</p>
<h2>Signing in</h2>
<p>In the iPhone app, choose ${apple ? '<strong>Continue with Apple</strong>, ' : ''}<strong>Continue with Google</strong>${email ? ' or <strong>Continue with e-mail</strong>: you get a six-digit code that is valid for 10 minutes' : ''}. Use the same way each time, so you land in the same account.${open ? '' : ' If the app says your account is not invited, ask the operator to invite the address you use.'}</p>
<h2>Passkeys</h2>
<ul>
<li>After your first sign-in with an e-mail code, the app offers <strong>Next time with Face ID</strong>. Agree, and your iPhone saves a passkey in its password manager.</li>
<li>Next time, choose <strong>Sign in with a passkey</strong> and unlock it with Face ID, Touch ID or your passcode. A passkey saved in iCloud Keychain works on your other Apple devices too.</li>
<li>To stop using a passkey, delete it from your iPhone or password manager. Deleting your account removes all your passkeys from Aurin.</li>
</ul>
<h2>Connecting and disconnecting services</h2>
<ul>
<li>In the app, open <strong>Settings → Data sources</strong>. Under <strong>Add a source</strong>, tap <strong>Connect</strong> next to Apple Health, Google Health, Intervals.icu, the Ultrahuman Ring, WHOOP or Wahoo. Each connected service has its own page, with <strong>Disconnect</strong> at the bottom.</li>
<li>For Apple Health, your iPhone asks which data Aurin may read. You change that later in the iPhone Settings → Health → Data Access &amp; Devices → Aurin.</li>
<li>Before sending you to Google, Aurin shows what it reads from Google Health, what it writes there and who receives the data, and asks for your consent.</li>
<li>Disconnecting stops Aurin from reading and writing data in that service. For Google, Aurin also gives up its access at Google. Disconnecting the Ultrahuman Ring, WHOOP or Wahoo also deletes the data Aurin got from it.</li>
<li>You can also remove Aurin’s access in your Google Account: open <a href="${GOOGLE_CONNECTIONS}">Third-party apps and services</a>, choose Aurin and remove its access.</li>
<li>When two of your devices measure the same thing, <strong>Where to take data from</strong> in Data sources decides which one Aurin uses for your nights and your days. <strong>Automatic</strong> picks it for you.</li>
<li><strong>Health data</strong> in Data sources lists each type of data with where Aurin reads it from (for Apple Health, each app and device too) and where it sends it, each with a switch. Turning one off stops reading or sending from then on; what Aurin already has stays.</li>
</ul>
<h2>Managing your data</h2>
<ul>
<li>You can edit or delete food, drinks and weight entries where you see them in the app, and change your profile in Settings.</li>
<li>Data that Aurin copied to Apple Health, Intervals.icu or Google Health can be edited or deleted in those services.</li>
<li><strong>Settings → Privacy &amp; data → AI features</strong> turns sending data to AI on or off. Without it, the coach, food photos and food lookup stop and the rest of the app keeps working.</li>
<li>To get a copy of everything Aurin stores about you, open <strong>Settings → Privacy &amp; data</strong> and choose <strong>Download my data</strong> (a JSON Lines file, one record per line). Unless you signed in a moment ago, Aurin first asks you to confirm it’s you with Face ID (a passkey) or a code sent to your email.</li>
<li><strong>Settings → Privacy &amp; data → Pause health data</strong> withdraws your consent and deletes your health data while keeping your account, sign-in, subscription, bought coach messages and settings. As with downloading, Aurin first asks you to confirm it’s you. Turn it back on with <strong>Turn back on</strong> on the screen the app shows while it is paused; Aurin then reads your history again from Apple Health and your connected services.</li>
</ul>
<h2>Deleting your account and data</h2>
<ol>
<li>Open <strong>Settings → Privacy &amp; data</strong>.</li>
<li>If you want to keep a copy, first choose <strong>Download my data</strong>.</li>
<li>Choose <strong>Delete account</strong>, confirm with <strong>Delete account</strong> and then with Face ID or your phone’s passcode.</li>
<li>Unless you signed in a moment ago, confirm it’s you once more: with Face ID (a passkey) or a code sent to your email.</li>
</ol>
<p>Aurin immediately and permanently deletes your account and all its data: profile, food, workouts, sleep and health data, connections, passkeys and assistant history. It also gives up its access to your Google Account and clears its copy on your device. Database backups are overwritten within 30 days. Data already in Apple Health, Intervals.icu or Google Health stays there. More in the <a href="/privacy">Privacy Policy</a>.</p>`
  });
}

// The Consumer Health Data Privacy Policy that Washington's My Health My Data Act (RCW 19.373) and
// Nevada's SB 370 ask for, apart from the privacy policy and linked from the homepage (footer). It
// says the same as the privacy policy, in the categories those laws use; change both together.
const HEALTH_DATA_UPDATED = '30 December 2026';
export function healthDataPage(request) {
  return doc(request, '/health-data', {en: 'Consumer Health Data Privacy Policy'}, {
    en: `<p class="muted">Last updated: ${HEALTH_DATA_UPDATED}</p>
<p>This policy explains how Aurin handles “consumer health data” as defined by Washington’s My Health My Data Act and Nevada’s Senate Bill 370. It adds to our <a href="/privacy">Privacy Policy</a>, which describes everything Aurin does with your data in more detail. Aurin is run by ${OPERATOR.en}, reachable at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
<h2>Consumer health data we collect</h2>
<ul>
<li>Sleep (duration, stages, times), heart rate, resting heart rate, heart rate variability, breathing rate, blood oxygen, skin or wrist temperature, VO2 max, steps and activity.</li>
<li>Workouts and how they went, training load, readiness and recovery estimates, soreness, pain, illness or injury status you report.</li>
<li>Body measurements: weight, height, body fat, age and sex.</li>
<li>Food, drinks, the foods you don’t eat (including allergies) and nutrition targets, including photos of food you choose to send.</li>
<li>Your journal: the entries you tick off (such as sauna, a late meal, alcohol, cannabis, CBD, medication or breathing exercises), your mood and anxiety and, if you turn on the Journal in Apple Health, symptoms, mindful minutes, time in daylight, noise while you sleep and your mood (State of Mind) from Apple Health.</li>
<li>Only if you turn it on with its own consent (Settings → Journal → Sexual activity): whether you had sexual activity on a day, from Apple Health, one value a day. It is kept only in Aurin’s database and its backups, never goes to AI or any connected service, and turning the switch off deletes it.</li>
<li>Only if you turn cycle tracking on: periods, their strength, symptoms, contraception, life stage, hormone therapy and the pills you mark as taken.</li>
<li>What you write to the AI coach and the photos you send it, and the coach’s memory: what it keeps from your chats (such as a goal or an injury) and a short note of each day you chatted, kept for about a month.</li>
<li>What you put in a problem report from Settings → Help, including its screenshot, and the text you add to your answer about your first days with Aurin, if you write about your health there.</li>
</ul>
<h2>Why we collect it</h2>
<p>Only to provide Aurin to you: to estimate your readiness and training load, suggest workouts, plans and nutrition targets, show your history and, when you use them, run the AI features. What you write to us in a problem report or an answer about your first days we use to answer you, fix problems and improve Aurin. We do not use it for advertising, do not sell it and do not give it to data brokers.</p>
<h2>Where it comes from</h2>
<p>From you, from your iPhone (Apple Health, with the permissions you give in iOS) and from services you connect: Google Health, Intervals.icu, the Ultrahuman Ring, WHOOP and Wahoo.</p>
<h2>Consent</h2>
<p><strong>To collect it.</strong> We collect and process consumer health data only after you consent in the app, before any of it is synced. Sexual activity and cycle tracking each take a consent of their own when you turn them on (Settings → Journal → Sexual activity, Settings → Cycle).</p>
<p><strong>To share it.</strong> Sharing consumer health data takes a separate consent from the one to collect it, for each recipient, and none is given in advance:</p>
<ul>
<li><strong>OpenAI</strong>, for the AI features, including the coach’s daily summary on Today, Training and Food, the ride or run it prepares on its own on Today and in the library, the review of your week after a workout and the night’s note of your chats for the coach’s memory: a checkbox of its own (“Allow AI”). Your mood, anxiety, cannabis, CBD and medication go to the coach only after a further consent (Settings → Journal → Sensitive items), and your cycle only after “Coach knows my cycle”. Sexual activity never goes to AI.</li>
<li><strong>The person you share your meal plan with</strong>: before you invite someone or accept an invite, the app asks for your consent to use the foods you don’t eat, including allergies, for the shared meals, from which they may work out what you don’t eat, and to show them the size of your portions, from which they may estimate your calorie target and training. They see the list itself only after you also turn on Share what I don’t eat. You withdraw the consent by disconnecting.</li>
<li><strong>Intervals.icu</strong>: when you connect it, Aurin first shows what it writes there: the workouts you plan and finish in Aurin and your calorie target, with notes on your nutrition. Connecting it is your consent to that. Your health data (sleep, heart rate, HRV, blood oxygen, breathing, VO2 max, body fat, steps and weight) and your Apple Watch workouts go there only after you also turn on “Also send health data” on that screen, or later in Settings → Data sources → Intervals.icu → Health data.</li>
<li><strong>Wahoo</strong>: when you connect it, Aurin first shows that it sends there only the rides and runs you plan in Aurin, for your ELEMNT and KICKR. Connecting it is your consent to that.</li>
<li><strong>Workouts from other apps:</strong> your Wahoo workouts and your Google Health workouts go to Intervals.icu, Google Health or Apple Health only after you turn that app on under Workouts from other apps on that service’s page in Settings → Data sources and confirm; Aurin records when you did. Turning it off or disconnecting the app stops it, and what had not gone yet does not go.</li>
<li><strong>Google Health</strong>: before you connect it, Aurin shows what it writes there (the food log and, with the permissions you tick on Google’s consent screen, your weight and workouts) and asks for your consent.</li>
<li><strong>Apple Health</strong> stays on your iPhone: Aurin writes to it only the types you turn on and iOS asks you about each one.</li>
</ul>
<p>You withdraw a consent by turning it off where you gave it; from then on Aurin no longer shares that data. Settings → Privacy &amp; data → Pause health data withdraws them all at once and deletes your health data. Turning off the AI features in <strong>Settings → Privacy &amp; data → AI features</strong> stops everything going to OpenAI, and Aurin keeps working without it.</p>
<h2>Who receives it</h2>
<ul>
<li><strong>Processors acting on our behalf:</strong> Cloudflare, which hosts Aurin and its database, OpenAI, which processes the data an AI feature needs when you use one and does not use it to train its models, Apple, whose push service delivers the notifications you allow (such as the morning readiness), Google, which runs our mailbox and so receives what you write in a problem report or add to your answer about your first days, and GitHub, which runs the nightly database backup and passes it to Cloudflare’s storage in the EU.</li>
<li><strong>Services you ask us to send data to:</strong> Intervals.icu, Wahoo, Google Health and Apple Health, only if you connect them and give the consent above, and only what the <a href="/privacy">Privacy Policy</a> lists for each.</li>
<li><strong>The person you share your meal plan with</strong>, only with the consent above: the shared meals and the size of your portion and, if you turn it on, the foods you don’t eat.</li>
<li><strong>Authorities</strong>, only when the law requires it.</li>
</ul>
<p>We have no affiliates that receive consumer health data, and we do not sell consumer health data.</p>
<h2>Your rights</h2>
<ul>
<li><strong>Know and access:</strong> confirm whether we collect, share or sell your consumer health data, see a list of the third parties we share it with, and download a copy of all your data in <strong>Settings → Privacy &amp; data → Download my data</strong>.</li>
<li><strong>Withdraw consent:</strong> turn off the AI features, the sensitive journal items, sexual activity, cycle tracking or health data for Intervals.icu in the app, disconnect a shared meal plan, disconnect a service in <strong>Settings → Data sources</strong>, or withdraw consent entirely in <strong>Settings → Privacy &amp; data → Pause health data</strong> (your health data is deleted and your account stays) or by deleting your account.</li>
<li><strong>Delete:</strong> <strong>Settings → Privacy &amp; data → Delete account</strong> deletes your account and all its data immediately; database backups are overwritten within 30 days. Data Aurin copied to Intervals.icu, Google Health or Apple Health stays there; you can delete it in those services.</li>
</ul>
<p>You can also e-mail any request to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. We may ask you to confirm the request from the e-mail address of your account, and we answer within 45 days.</p>
<h2>Appeals</h2>
<p>If we decline your request, you can appeal by replying to our answer or writing to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> with “Appeal” in the subject. We decide within 45 days and explain why. If the appeal is denied, you can contact the <a href="https://www.atg.wa.gov/file-complaint">Washington State Attorney General</a> or, in Nevada, the <a href="https://ag.nv.gov/Complaints/File_Complaint/">Nevada Attorney General</a>.</p>
<h2>Changes</h2>
<p>We publish every change on this page with its date. Before we collect or share consumer health data in a new way, we ask for your consent in the app.</p>`
  });
}

// Search engines: the public pages are listed in the sitemap; sign-in, the app's API and shared
// workouts are left out of the index.
const PUBLIC_PAGES = ['/', '/cs/', '/support', '/privacy', '/terms', '/health-data', '/cs/privacy', '/cs/terms'];

export function robotsTxt(request) {
  const {origin} = pageLang(request);
  return new Response(`User-agent: *\nDisallow: /app/\nDisallow: /auth/\nDisallow: /oauth/\nDisallow: /t/\nDisallow: /h/\n\nSitemap: ${origin}/sitemap.xml\n`,
    {headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600'}});
}

export function sitemapXml(request) {
  const {origin} = pageLang(request);
  const urls = PUBLIC_PAGES.map(path => `<url><loc>${origin}${path.replace('&', '&amp;')}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    {headers: {'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600'}});
}
