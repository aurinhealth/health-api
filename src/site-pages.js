// Public pages: the Aurin overview on / and the policy pages. They use the iPhone app's light
// palette (ios-native/Shared/Palette.swift): warm paper, white cards, Newsreader headings.
// The phones on the overview show the app's own screens (Today in the hero, then a scene per area of
// the app whose phone walks through its screens), taken in CI from the sample data in English.
// When the app changes what a section shows, change the section here too.
// The site is in English only (Aurin is for the whole world); the privacy policy and the terms also
// have a Czech version under /cs/ (/cs/privacy, /cs/terms), linked from the page and the footer.
import {DARK_SITE, siteTokens} from './design-system.js';
import {ACTS, DEMOS, SCREENS, WATCH, demoCss, demoScript} from './site-demos.js';
import {scriptPolicy} from './web-security.js';
import {SITE_ORIGIN, SERVER_HOSTS} from './app-origin.js';


// Faint stars for the night behind Sleep, the same scatter every time.
const STARS = (() => {
  let seed = 3, dots = '';
  const rnd = () => (seed = (seed * 69069 + 1) % 4294967296) / 4294967296;
  for (let i = 0; i < 60; i++) dots += `<circle cx='${(rnd() * 400).toFixed(0)}' cy='${(rnd() * 900).toFixed(0)}' r='${(.5 + rnd() * .8).toFixed(1)}' fill='white' opacity='${(.08 + rnd() * .25).toFixed(2)}'/>`;
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='400' height='900'>${dots}</svg>`);
})();
const siteCss = `
@font-face{font-family:Newsreader;src:url(/site/fonts/newsreader.woff2) format("woff2");font-display:swap}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;overflow-x:clip;color-scheme:light;scroll-padding-top:88px}
body{margin:0;background:var(--bg);color:var(--text);font:var(--fs-17)/1.5 var(--sans);-webkit-font-smoothing:antialiased;overflow-x:clip}
a{color:var(--primary-text)}
img{max-width:100%}
a,button{touch-action:manipulation}
.icon{width:1.15em;height:1.15em;flex:none;vertical-align:-.2em;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.wrap{max-width:1160px;margin:0 auto;padding:0 24px}
h1,h2,h3{margin:0;font-weight:400;text-wrap:balance}
h1,h2,h3.big{font-family:var(--serif);letter-spacing:-.02em;line-height:1.02}
p{margin:0}
.muted{color:var(--muted)}
:focus-visible{outline:2px solid var(--primary);outline-offset:3px}

/* Floating pill navigation. */
.site-head{position:sticky;top:12px;z-index:20;display:flex;justify-content:center;padding:0 16px;margin-top:12px;pointer-events:none}
.pill-nav{pointer-events:auto;display:flex;align-items:center;gap:6px;padding:6px 6px 6px 14px;border:1px solid var(--line);border-radius:var(--r-pill);background:color-mix(in srgb,var(--panel) 80%,transparent);backdrop-filter:saturate(1.4) blur(18px);-webkit-backdrop-filter:saturate(1.4) blur(18px);box-shadow:var(--shadow-float)}
.logo{display:flex;align-items:center;gap:9px;color:var(--text);text-decoration:none;margin-right:10px}
.logo span{font:400 var(--fs-28)/1 var(--serif);letter-spacing:-.01em}
.pill-nav .links{display:flex;gap:2px;margin-right:6px}
.pill-nav .links a{padding:7px 12px;border-radius:var(--r-pill);color:var(--muted);text-decoration:none;font-size:var(--fs-14);font-weight:500}
.pill-nav .links a:hover{color:var(--text);background:var(--track)}

/* The waitlist: the app is not in the App Store yet; an e-mail field with its button (store()). */
.wl{display:inline-flex;flex-direction:column;align-items:center;max-width:100%}
.wl .done{display:none}
.wl .field{display:flex;align-items:center;gap:6px;height:56px;width:420px;max-width:100%;padding:0 6px 0 22px;border-radius:var(--r-pill);background:var(--panel);box-shadow:0 0 0 1px var(--line),var(--shadow-float)}
.wl input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:var(--fs-17);color:var(--text)}
.wl .field:has(input:focus-visible){outline:2px solid var(--primary);outline-offset:3px}
.wl .go{flex:none;display:flex;align-items:center;justify-content:center;gap:6px;height:44px;padding:0 16px 0 18px;border:0;border-radius:var(--r-pill);background:var(--button);color:var(--on-button);font:inherit;font-size:var(--fs-14);font-weight:600;white-space:nowrap;cursor:pointer}
.wl .go svg,.wl .done svg{fill:none;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
.wl .go svg{width:16px;height:16px;stroke:var(--on-button)}
/* On the smallest phones the button drops its arrow so the address keeps room. */
/* Up to 375px (iPhone SE and mini) the address gets the whole width and the button goes under it. */
@media (max-width:375px){.wl .field{flex-wrap:wrap;height:auto;padding:6px;border-radius:var(--r-22)}.wl input{flex:1 1 100%;height:46px;padding:0 12px}.wl .go{flex:1 1 100%}}
.wl .done{align-items:center;gap:10px;height:56px;padding:0 26px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--green) 13%,var(--panel));color:var(--green);font-size:var(--fs-17);font-weight:600}
.wl .done svg{width:20px;height:20px;stroke:currentColor}
.wl .err{margin-top:10px;font-size:var(--fs-14);color:var(--rust-ink)}.wl .err:empty{display:none}
/* The link to install comes from Apple with "TestFlight" as its sender, not from Aurin, so say so where people look for it.
   The line about TestFlight under the form has said its part by then. */
.hero .cta:has(.wl.sent) .note{display:none}
.wl .tf{display:none;max-width:420px;margin-top:12px;font:var(--fs-14)/1.45 var(--sans);color:var(--sec);text-align:center}.wl.sent .tf{display:block}
.wl.sent .field{display:none}.wl.sent .done{display:inline-flex}
/* After joining: pass Aurin on (the phone's own sharing, or the link copied). Nothing about it is stored. */
.wl .share{display:none;align-items:center;gap:8px;margin-top:12px;padding:8px 14px;border:0;border-radius:var(--r-pill);background:transparent;font:inherit;font-size:var(--fs-14);font-weight:600;color:var(--sec);cursor:pointer}
.wl .share{box-shadow:inset 0 0 0 1px var(--line)}.wl .share:hover{background:var(--panel)}.wl .share svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.wl.sent .share{display:inline-flex}
/* Cloudflare's "Verify you are human", only when Cloudflare asks for it. */
.wl .ts{display:flex;justify-content:center}.wl .ts iframe{margin-top:12px}.wl.sent .ts{display:none}
.store-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;height:56px;padding:0 28px;border-radius:var(--r-pill);background:var(--button);color:var(--on-button);font-size:var(--fs-17);font-weight:600;text-decoration:none;box-shadow:var(--shadow-float)}
.store-btn:hover{opacity:.92}.store-btn svg{width:18px;height:22px;fill:currentColor;flex:none}

/* Grain over the whole page: printed paper rather than a flat screen. Black noise at varying alpha darkens like
   multiply did, without a blend mode that made every moving piece repaint the whole screen behind it. */
.site body::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:60;opacity:.035;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -.333 -.333 -.333 0 .622'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}

/* Shared pieces of the overview. */
.eyebrow{font-size:var(--fs-12);font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--green);margin-bottom:16px}
.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.sub{font-size:var(--fs-20);line-height:1.5;color:var(--sec);max-width:520px;margin-top:20px}
.sub.free{margin-top:8px;color:var(--green);font-weight:600}
h2.big,h3.big{font-size:clamp(var(--fs-44),5vw,var(--fs-64));line-height:.98;letter-spacing:-.025em}
.up{color:var(--green)}.sleep{color:var(--indigo)}.warm{color:var(--amber)}
.nav-cta{display:inline-flex;align-items:center;height:36px;padding:0 16px;border-radius:var(--r-pill);background:var(--button);color:var(--on-button);font-size:var(--fs-14);font-weight:600;text-decoration:none;white-space:nowrap}
.nav-cta:hover{opacity:.9}
/* One waitlist button at a time: the nav's pill shows while no other way to join is on screen (always there without JS). */
.js .site-head:not(.away) .nav-cta{display:none}

/* The sun: the logo rising behind soft rings that keep spreading, over the sunrise tint (the welcome's first page). */
.sun{position:relative;width:calc(var(--s) * 2.3);height:calc(var(--s) * 2.3);display:grid;place-items:center;margin:-24px 0 -12px calc(var(--s) * -.55)}
.sun .halo{position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--sun) 28%,transparent) 0,transparent 65%)}
.sun .rg{position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--sun) 35%,transparent);transform:scale(var(--r,.6));opacity:var(--o,.6)}
.sun .rg:nth-child(2){--r:.5;--o:.75}.sun .rg:nth-child(3){--r:.72;--o:.5}.sun .rg:nth-child(4){--r:.94;--o:.25}
.sun .mark{position:relative;filter:drop-shadow(0 14px 22px color-mix(in srgb,var(--sun) 45%,transparent))}
.hero::before,.final::before{content:"";position:absolute;inset:0;z-index:0;pointer-events:none;background:radial-gradient(70% 55% at 22% 18%,var(--glow-sunrise) 0,transparent 100%);-webkit-mask-image:linear-gradient(#000 60%,transparent);mask-image:linear-gradient(#000 60%,transparent)}
.final::before{background:radial-gradient(60% 60% at 50% 40%,var(--glow-sunrise) 0,transparent 100%)}

/* Hero: the line on the left, the app's Today on the right with three numbers floating beside it. */
.hero{position:relative;margin-top:-76px;padding:112px 0 72px;overflow:clip}
.hero .grid{position:relative;z-index:1;display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,.92fr);align-items:center;gap:32px}
.kicker{display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--panel) 60%,transparent);border:1px solid var(--line);font-size:var(--fs-14);font-weight:600;color:var(--sec)}
.kicker i{width:8px;height:8px;border-radius:50%;background:var(--green)}
.hero h1{font-size:clamp(var(--fs-44),6.4vw,var(--fs-88));line-height:.98;letter-spacing:-.03em;margin-top:22px}
/* Each word rises inside its own clipped box; the box reaches past the letters so the italic's overhang isn't cut. */
.hero h1 .w{display:inline-block;vertical-align:top}
/* On a laptop's short screen the headline takes less height, so the email field stays on the first screen. */
@media (min-width:961px) and (max-height:860px){.hero h1{max-width:10.5ch;font-size:clamp(var(--fs-44),min(6.4vw,9vh),var(--fs-88))}.hero .sun{zoom:.75}}
.hero h1 .w>span{display:inline-block}
.hero h1 .it{font-style:italic;color:var(--green)}
.lede{max-width:500px;margin-top:26px;font-size:var(--fs-20);color:var(--sec)}
.hero .cta{margin-top:36px}
.hero .wl{align-items:flex-start}.hero .wl .tf{text-align:left}
.hero .note{margin-top:16px;font-size:var(--fs-14);color:var(--muted)}
/* Works with, right under the form on the first screen: the watches and rings Aurin reads (through Apple Health,
   Google Health or directly), as plain names, Bevel-like. Brand logos need their makers' written OK. */
.xw{margin-top:34px}
.xw .xe{display:block;font-size:var(--fs-12);font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
.xw ul{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px 1.4em}
.xw li{font-size:var(--fs-17);font-weight:600;letter-spacing:-.01em;line-height:1.3;color:var(--text);white-space:nowrap}
/* A wordmark stands about as tall as the names' capitals, on their line. */
.xw .wm{display:inline-flex;align-items:center;height:1.3em}.xw .wm picture{display:contents}
.xw .wm img{display:block;width:auto;height:.74em}.xw .wm.ultrahuman img{height:.6em}
@media (max-width:359px){.xw li{font-size:var(--fs-14)}}
/* The phone and its three numbers are drawn at one size (the rig) and scaled down where the column is narrower,
   so the numbers never leave the column and the coach sits under the phone, not over its tab bar. */
.stage{position:relative;display:flex;justify-content:center}
.rig{position:relative;flex:none;width:500px;height:760px;zoom:var(--hz,1)}
.rig .device{position:absolute;left:89px;top:0}
.glass{position:absolute;z-index:2;text-align:left;padding:16px 18px;border-radius:var(--r-22);background:color-mix(in srgb,var(--panel) 74%,transparent);-webkit-backdrop-filter:blur(18px) saturate(1.4);backdrop-filter:blur(18px) saturate(1.4);border:1px solid color-mix(in srgb,var(--panel) 85%,transparent);box-shadow:var(--shadow-float)}
.glass .k{font-size:var(--fs-14);color:var(--muted)}.glass .v{font-size:var(--fs-28);font-weight:600;letter-spacing:-.03em;font-variant-numeric:tabular-nums}.glass .d{font-size:var(--fs-14);font-weight:600}
.glass.g1{left:-76px;top:196px}
.glass.g2{right:0;top:290px}
.glass.g3{left:0;bottom:0;font-size:var(--fs-17);white-space:nowrap}

/* A real-looking iPhone: titanium edge, black bezel, glass glare and a deep shadow. Its screens are
   the app's own, taken in CI from the sample data (ios-native.yml, screens/site/). */
.device{position:relative;width:322px;padding:10px;border-radius:58px;text-align:left;background:linear-gradient(140deg,var(--device-hi) 0%,var(--device-lo) 18%,var(--device-hi) 34%,var(--device-lo) 58%,var(--device-mid) 80%,var(--device-lo) 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.7),inset 0 0 3px 1px rgba(0,0,0,.25),0 2px 2px rgba(0,0,0,.08),0 60px 120px -30px rgba(60,40,15,.45),0 30px 60px -30px rgba(0,0,0,.35)}
.device::before,.device::after{content:"";position:absolute;width:4px;border-radius:2px;background:linear-gradient(var(--device-mid),var(--device-lo))}
.device::before{left:-3px;top:150px;height:58px}.device::after{right:-3px;top:190px;height:86px}
.bezel{padding:5px;border-radius:49px;background:#000}
.screen{position:relative;aspect-ratio:1206/2622;border-radius:44px;overflow:hidden;background:var(--bg)}
.screen img{display:block;width:100%;height:100%}
.screen picture{display:contents}
.screen::after{content:"";position:absolute;inset:0;z-index:4;pointer-events:none;border-radius:inherit;background:linear-gradient(118deg,rgba(255,255,255,.28),rgba(255,255,255,0) 32%)}
/* The hero's Today: the coach's sentence scrolled under the tab bar fades into the paper instead of reading as cut off. */
.hero .screen::before{content:"";position:absolute;left:0;right:0;bottom:0;height:56px;z-index:3;pointer-events:none;background:linear-gradient(to top,var(--bg) 45%,transparent)}
.scr{position:absolute;inset:0;transition:opacity .6s ease,transform .8s cubic-bezier(.16,1,.3,1)}
.scr:not(.on){opacity:0;transform:translateY(14px) scale(.985)}

/* One morning: the sample day said as a sentence, with the numbers the hero phone shows. */
.morning{padding:56px 0 24px}
.morning .say{max-width:1000px;font:400 clamp(var(--fs-28),3.6vw,var(--fs-44))/1.18 var(--serif);letter-spacing:-.015em;color:var(--text)}
.morning .say b{font:600 .78em/1 var(--sans);letter-spacing:-.02em;font-variant-numeric:tabular-nums;padding:.08em .32em;border-radius:.4em;white-space:nowrap;background:color-mix(in srgb,currentColor 11%,transparent)}
.morning .say em{font-style:italic}

/* Chapters: one per area of the app, in the order of its tabs. The words on one side, the phone on
   the other (sides alternate); each step shows its own screen and lifts a piece of it beside the phone.
   Steps take turns on their own while the chapter is in view, until one is picked. */
.chapter{position:relative;padding:140px 0 0}
.ch{display:grid;grid-template-columns:minmax(0,1fr) 640px;grid-template-areas:"head vis" "steps vis";grid-template-rows:auto 1fr;column-gap:56px;align-items:start}
.chapter.flip .ch{grid-template-columns:640px minmax(0,1fr);grid-template-areas:"vis head" "vis steps"}
.ch .head{grid-area:head;padding-top:56px}
.ch .vis-wrap{grid-area:vis;position:relative}
.ch .rail{grid-area:steps;margin-top:40px;max-width:480px}
.ch .steps{list-style:none;margin:0;padding:0}
.vis{position:relative;width:640px;height:702px;zoom:var(--z,1)}
.vis .glow{position:absolute;left:50%;top:50%;width:880px;height:880px;margin:-440px 0 0 -440px;border-radius:50%;background:radial-gradient(circle,var(--glow) 0,transparent 62%);pointer-events:none}
.vis .device{position:absolute;left:318px;top:18px}
.flip .vis .device{left:0}
.part{position:absolute;left:-44px;width:380px;border-radius:var(--r-22);overflow:hidden;background:var(--panel);box-shadow:0 0 0 1px var(--line),var(--shadow-float);opacity:0;z-index:3}
.flip .part{left:304px}
.part:has(>.one){width:300px;left:-6px}.flip .part:has(>.one){left:346px}
/* The watch chapter: one watch, larger, its screens taking turns like the phone's. */
/* Zoom scales left and top too, so they are in the watch's own units: this centres it on the glow. */
.vis .wdev{position:absolute;left:103px;top:99px;zoom:1.45}
.part img{display:block;width:100%;height:auto}
.part.on{opacity:1}
.part:has(>.dm.wait:not(.in)){opacity:0!important}
.step{border-top:1px solid var(--line)}
/* A step only a phone shows (the muscles, where the 3D figure is hidden). */
.step.phone{display:none}
.step:last-child{border-bottom:1px solid var(--line)}
.step>button,.step>div{display:grid;grid-template-columns:40px 1fr;column-gap:8px;width:100%;padding:20px 0;border:0;background:none;font:inherit;color:inherit;text-align:left}
.step>button{cursor:pointer}
.step>div{grid-template-columns:1fr}
.step .n{grid-row:1/3;font-size:var(--fs-12);font-weight:700;letter-spacing:.06em;color:var(--green);padding-top:6px;font-variant-numeric:tabular-nums}
.step .tt{font:400 var(--fs-28)/1.1 var(--serif);letter-spacing:-.015em}
.step .tx{max-width:60ch;margin-top:8px;color:var(--sec);font-size:var(--fs-17)}
.step .bar{grid-column:2;display:none;height:2px;margin-top:16px;border-radius:2px;background:var(--track);overflow:hidden}
.step .bar i{display:block;height:100%;width:0;background:var(--tone)}
.part{pointer-events:none}.part:has(.dial){pointer-events:auto}
.js .multi .step:not(.on) .tx{display:none}
.js .multi .step:not(.on) .tt{color:var(--muted)}
.js .multi .step>button:hover .tt{color:var(--text)}
/* While steps take turns they can be paused (and they wait while the pointer or focus is on them). */
.hold{display:none;align-items:center;gap:8px;margin-top:14px;padding:8px 14px 8px 10px;border:0;border-radius:var(--r-pill);background:transparent;font:inherit;font-size:var(--fs-14);font-weight:600;color:var(--sec);cursor:pointer}
.hold:hover{background:var(--panel);color:var(--text)}
.js .auto .hold{display:inline-flex}
.hold .play,.hold.held .pause{display:none}.hold.held .play{display:inline}

/* Parts: the welcome's pages, each before the chapters of its part. The title and line on one side, the
   app's cards on the other over the part's tint; the cards rise and move once the part is in view. */
.opener{position:relative;isolation:isolate;padding:150px 0 10px}
/* The tint fades out at its top and bottom, so it never ends in a straight edge across the page. */
.opener::before{content:"";position:absolute;left:0;right:0;top:-80px;height:1000px;z-index:-1;pointer-events:none;background:radial-gradient(60% 42% at 30% 38%,var(--glow) 0,transparent 100%);-webkit-mask-image:linear-gradient(transparent,#000 200px,#000 calc(100% - 240px),transparent);mask-image:linear-gradient(transparent,#000 200px,#000 calc(100% - 240px),transparent)}
/* Sleep's part and chapter sit under a night sky in dark mode (the paywall's night, only here): the page darkens
   into --night and back, with faint stars. In the light look --night is the page and --stars 0, so nothing shows. */
/* Above the chapter, so its glow runs on over the chapter's night instead of ending in an edge. */
#a-sleep{z-index:1;background:linear-gradient(var(--bg),var(--night) 75%)}
/* Its glow fades out inside the opener, since the opener sits above the chapter and would tint its words. */
#a-sleep::before{height:calc(100% + 80px)}
#spanek{isolation:isolate;background:linear-gradient(var(--night),var(--night) 60%,var(--bg))}
#a-sleep::after,#spanek::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:var(--stars);background:url("${STARS}") top center/400px 900px;-webkit-mask-image:linear-gradient(transparent,#000 240px,#000 calc(100% - 320px),transparent);mask-image:linear-gradient(transparent,#000 240px,#000 calc(100% - 320px),transparent)}
.ac{display:grid;grid-template-columns:minmax(0,1fr) 420px;gap:56px;align-items:center}
.opener h2.big{font-size:clamp(var(--fs-64),7vw,var(--fs-88))}
.opener .sub{font-family:var(--serif);font-size:var(--fs-28);line-height:1.3}
.opener .cards{width:420px}
.chapter.opens{padding-top:90px}
/* Where the reader is: the welcome's line with a dot per part, the current one glowing. */
/* For the keyboard: the first Tab shows a link past the nav to the page itself. */
.skip{position:fixed;left:16px;top:12px;z-index:60;padding:10px 16px;border-radius:var(--r-pill);background:var(--button);color:var(--on-button);font-weight:600;text-decoration:none;transform:translateY(-200%)}.skip:focus{transform:none}
main:focus{outline:none}
.acts-nav{position:fixed;left:50%;bottom:18px;z-index:19;display:flex;align-items:center;gap:14px;padding:10px 18px 10px 16px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--panel) 86%,transparent);-webkit-backdrop-filter:saturate(1.4) blur(18px);backdrop-filter:saturate(1.4) blur(18px);box-shadow:0 0 0 1px var(--line),var(--shadow-float);transform:translate(-50%,24px);opacity:0;pointer-events:none;transition:opacity .4s,transform .5s cubic-bezier(.16,1,.3,1)}
.acts-nav.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
.an-t{min-width:76px;font-size:var(--fs-14);font-weight:600}
.an-l{position:relative;width:160px;height:12px}
.an-l::before,.an-fill{content:"";position:absolute;left:0;right:0;top:5px;height:2px;border-radius:2px;background:var(--track)}
.an-fill{right:auto;width:calc(var(--i,0) * 20%);background:linear-gradient(90deg,color-mix(in srgb,var(--sun) 40%,transparent),var(--sun));transition:width .45s cubic-bezier(.16,1,.3,1)}
/* Each dot is a 24 px target (WCAG 2.2), wider than the 6 px dot it draws. */
.an-l a{position:absolute;left:calc(var(--k) * 20%);top:-6px;width:24px;height:24px;margin-left:-12px;border-radius:50%}
.an-l a::after{content:"";position:absolute;left:9px;top:9px;width:6px;height:6px;border-radius:50%;background:color-mix(in srgb,var(--text) 18%,transparent);transition:background .3s}
.an-l a.done::after{background:var(--sun)}
.an-dot{position:absolute;left:calc(var(--i,0) * 20%);top:0;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--sun);box-shadow:0 0 0 2px var(--panel),0 0 10px var(--sun);pointer-events:none;transition:left .45s cubic-bezier(.16,1,.3,1)}

/* Muscles: the app's 3D figure (Muscle3D.swift). The model is licensed and stays out of the page: the
   figure is drawn ahead from 72 sides (scripts/render-muscles-site.html), and a map per side says which
   muscle each pixel is, so dragging turns it and a tap names the muscle as the app's bubble does. */
.muscles{padding:150px 0 0;--tone:var(--rust-ink)}
.mu{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:56px;align-items:center}
.muscles .key{display:flex;flex-wrap:wrap;gap:18px;margin-top:28px;font-size:var(--fs-14);color:var(--muted)}
.muscles .key span{display:inline-flex;align-items:center;gap:7px}
.muscles .key i{width:9px;height:9px;border-radius:50%;background:var(--c)}
.muscles .hint{position:absolute;left:0;right:0;bottom:-30px;margin:0;text-align:center;font-size:var(--fs-14);color:var(--muted);pointer-events:none;transition:opacity .4s}
.fig{position:relative;margin:0 auto;width:min(480px,100%,calc((100svh - 120px) * .64));aspect-ratio:640/1000;touch-action:pan-y;cursor:grab;-webkit-user-select:none;user-select:none}
.fig::before{content:"";position:absolute;inset:10% -20%;z-index:-1;background:radial-gradient(circle,color-mix(in srgb,var(--rust) 15%,transparent) 0,transparent 60%)}
.fig canvas{display:block;width:100%;height:100%}
.mu .fig{margin-bottom:36px}
.fig .bubble{position:absolute;z-index:2;display:flex;gap:12px;align-items:center;padding:10px 12px 10px 14px;border:1px solid var(--line);border-radius:var(--r-16);background:color-mix(in srgb,var(--panel) 86%,transparent);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:var(--shadow-float);font:inherit;text-align:left;white-space:nowrap;cursor:pointer;transform:translate(-50%,-100%) scale(.85);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .25s,transform .25s cubic-bezier(.16,1,.3,1),visibility .25s}
.fig .bubble.on{opacity:1;visibility:visible;transform:translate(-50%,-100%);pointer-events:auto}
/* For the keyboard: every muscle as a button (the figure turns and is tapped with a pointer); they show once one has focus. */
.mpick{display:flex;flex-wrap:wrap;gap:8px;margin-top:24px}
.mpick:not(:focus-within){position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.mpick button{padding:6px 12px;border:1px solid var(--line);border-radius:var(--r-pill);background:var(--panel);font:inherit;font-size:var(--fs-14);color:var(--text);cursor:pointer}
.fig .bubble b{display:block;font-size:var(--fs-17);font-weight:600;color:var(--text)}
.fig .bubble span{font-size:var(--fs-14)}
.fig .bubble .icon{color:var(--muted);width:14px;height:14px}
.muscle-card{position:fixed;inset:0;z-index:30;overscroll-behavior:contain;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--bg) 60%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .35s,visibility .35s}
.muscle-card.on{opacity:1;visibility:visible;pointer-events:auto;transition:opacity .35s}
.muscle-card .card{width:min(400px,calc(100% - 32px));padding:20px;border-radius:var(--r-22);background:var(--bg);text-align:left;box-shadow:var(--shadow-float);transform:scale(.94);transition:transform .45s cubic-bezier(.16,1,.3,1)}
.muscle-card.on .card{transform:none}
.muscle-card .zoom{height:220px;border-radius:var(--r-16);background:var(--panel) center/cover no-repeat}
.muscle-card h3{font:400 var(--fs-28)/1.1 var(--serif);margin:16px 0 4px}
.muscle-card .close{float:right;width:34px;height:34px;margin:-6px -6px 10px 10px;border:0;border-radius:50%;background:var(--track);color:var(--text);font-size:var(--fs-20);cursor:pointer}

/* Privacy: the welcome's sign-in promise, the lock clicking shut over a warm glow. */
.privacy{padding:150px 0 0;text-align:center}
.promise{display:flex;flex-direction:column;align-items:center}
.lock{position:relative;width:220px;height:200px}
.lock .halo{position:absolute;inset:-10px 0;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--sun) 25%,transparent) 0,transparent 62%)}
.lock .shackle{position:absolute;left:79px;top:28px;width:62px;height:58px;overflow:visible}
.lock .body{position:absolute;left:58px;top:82px;width:104px;height:84px;display:grid;place-items:center;border-radius:var(--r-22);background:linear-gradient(var(--panel),color-mix(in srgb,var(--panel) 92%,var(--bg)));box-shadow:inset 0 0 0 1px var(--line),var(--shadow-float)}
.promise h2{margin-top:18px;max-width:720px}
.promise .sub{margin:18px auto 0;max-width:600px}
.privacy .more{display:inline-flex;align-items:center;gap:8px;margin-top:24px;color:var(--primary-text);font-weight:600;text-decoration:none}
.privacy .more:hover{text-decoration:underline}
.privacy .more .icon{width:16px;height:16px}
/* Price: what stays free and what Pro adds, as Settings → Aurin Pro lists them, side by side; one call under them. */
.price{padding:150px 0 0}
.price .plans{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px;margin-top:40px}
.plan{padding:32px 32px 28px;border-radius:var(--r-22);background:var(--panel);box-shadow:inset 0 0 0 1px var(--line)}
.plan.pro{background:color-mix(in srgb,var(--green) 8%,var(--panel));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--green) 35%,var(--line))}
.plan .pk{font-size:var(--fs-12);font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}.plan.pro .pk{color:var(--green)}
.plan h3{margin:10px 0 0;font:400 var(--fs-44)/1.1 var(--serif);letter-spacing:-.015em}.plan h3 small{font:500 var(--fs-17) var(--sans);color:var(--sec)}
.plan .pl{margin:8px 0 0;color:var(--sec)}
.plan h3 .save{display:inline-block;vertical-align:middle;margin-left:6px;padding:3px 10px;border-radius:var(--r-pill);background:var(--green-soft);color:var(--green);font:700 var(--fs-12)/1.4 var(--sans);letter-spacing:.06em;text-transform:uppercase}
.plan ul{list-style:none;margin:20px 0 0;padding:0;display:grid;gap:10px}
.plan li{position:relative;padding-left:20px}.plan li::before{content:"";position:absolute;left:2px;top:.62em;width:7px;height:7px;border-radius:50%;background:var(--green)}
.plan li ul{margin:8px 0 2px;gap:6px}.plan li li{color:var(--sec);font-size:var(--fs-14)}.plan li li::before{width:5px;height:5px;background:var(--muted)}
.plan .pn{margin:22px 0 0;font-size:var(--fs-14);color:var(--muted)}
.price .go-join{height:48px;margin-top:32px;padding:0 24px;font-size:var(--fs-17)}
.card{background:var(--panel);border-radius:var(--r-22);padding:24px;box-shadow:var(--shadow-card)}
/* The Google Health disclosure, when it is on the homepage (GOOGLE_DISCLOSURE_ON_HOME), folded under one line
   (Petr 2026-11-03): its text is in the page, word for word, and opens on a tap without JS. */
.disclosure{max-width:680px;margin:28px auto 0;text-align:left}
.disclosure summary{display:flex;justify-content:center;align-items:center;gap:8px;font-size:var(--fs-14);font-weight:600;color:var(--muted);cursor:pointer;list-style:none}
.disclosure summary::-webkit-details-marker{display:none}
.disclosure summary::after{content:"";width:7px;height:7px;margin-top:-3px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(45deg);transition:transform .3s}
.disclosure[open] summary::after{transform:translateY(3px) rotate(-135deg)}
.disclosure summary:hover{color:var(--text)}
.disclosure .card{margin-top:16px;padding:24px 26px}
.disclosure p{font-size:var(--fs-14);line-height:1.55;color:var(--muted);margin-bottom:12px}

/* Questions: the heading stays on the left, plain details/summary on the right (they open without JS). */
#faq{padding:150px 0 0}
.faq{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr);gap:56px;align-items:start}
.faq .side{position:sticky;top:110px}
.faq .side p{margin-top:18px;color:var(--sec)}
.faq details{border-top:1px solid var(--line)}
.faq details:last-child{border-bottom:1px solid var(--line)}
.faq summary{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:22px 2px;font-size:var(--fs-20);font-weight:600;cursor:pointer;list-style:none}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:"";flex:none;width:10px;height:10px;margin-top:-5px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg);transition:transform .3s}
.faq details[open] summary::after{transform:translateY(5px) rotate(-135deg)}
.faq details p{padding:0 2px 22px;color:var(--sec);max-width:640px}

/* The end: the mark, the name and the waitlist once more. */
.final{position:relative;padding:180px 0 170px;text-align:center;overflow:clip}
.final .wrap{position:relative;z-index:1}
.final .sun{margin:0 auto 10px}
.final h2,.final h1{font-size:clamp(var(--fs-44),6vw,var(--fs-64));max-width:760px;margin:0 auto}
.final .sub{margin:18px auto 0;text-align:center}
.final .wl{margin-top:32px}

/* Footer: the mark and the line from the hero, then three short groups, then who runs Aurin. */
.site-foot{border-top:1px solid var(--line);padding:56px 0 36px;color:var(--muted);font-size:var(--fs-14)}
.site-foot .top{display:grid;grid-template-columns:1.4fr repeat(3,1fr);gap:32px}
.site-foot .brand{display:flex;flex-direction:column;align-items:flex-start;gap:14px}
.site-foot .brand p{font:400 var(--fs-20)/1.2 var(--serif);color:var(--text);letter-spacing:-.01em;max-width:320px}
.site-foot h3{font-size:var(--fs-12);font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin-bottom:12px}
.site-foot ul{list-style:none;margin:0;padding:0;display:grid;gap:9px}
.site-foot a{color:var(--sec);text-decoration:none}.site-foot a:hover{color:var(--text)}
.site-foot .base{display:flex;flex-wrap:wrap;gap:6px 24px;justify-content:space-between;margin-top:44px;padding-top:20px;border-top:1px solid var(--line);font-size:var(--fs-12)}

.doc{max-width:760px;padding:72px 24px 96px}
.doc h1{font-size:var(--fs-44);margin:0 0 24px}
.doc h2{font-family:inherit;font-size:var(--fs-20);font-weight:600;line-height:1.25;letter-spacing:-.01em;margin:40px 0 10px}
.doc p{color:var(--sec);margin-bottom:12px}
.doc ul,.doc ol{color:var(--sec);margin:0 0 12px;padding-left:22px}.doc li{margin-bottom:6px}

/* Phones and tablets: blurred, blended and glass layers are redrawn on every scrolled frame there, which makes the
   scroll stutter. The same colours are drawn flat instead: no grain, solid glass. */
@media (hover:none),(max-width:960px){
  .site body::after{display:none}
  .site *{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
  .pill-nav,.acts-nav{background:var(--panel)}
}

/* Motion, only with JS and without reduced motion: the headline rises word by word, the sun's rings spread,
   content fades up as it scrolls in, a step's bar fills while it is shown and its piece floats. */
@media (prefers-reduced-motion:no-preference){
  html{scroll-behavior:smooth}
  /* The headline is there from the first frame (it is the page's largest text): its words only settle in. */
  .js .hero h1 .w>span{animation:rise .7s cubic-bezier(.16,1,.3,1) both;animation-delay:calc(var(--i) * 40ms)}
  @keyframes rise{from{opacity:.6;transform:translateY(.18em)}}
  .js .hero .lede,.js .hero .cta,.js .hero .kicker{animation:settle .5s .15s both}
  @keyframes settle{from{opacity:.6}}
  .js .hero .kicker{animation-delay:.1s}.js .hero .cta{animation-delay:.25s}
  .js .stage{opacity:0;transform:translateY(40px);animation:lift 1s cubic-bezier(.16,1,.3,1) .2s forwards}
  .js .glass{opacity:0;animation:pop .9s cubic-bezier(.16,1,.3,1) forwards}
  .js .glass.g1{animation-delay:.6s}.js .glass.g2{animation-delay:.75s}.js .glass.g3{animation-delay:.9s}
  @keyframes fade{to{opacity:1}}
  @keyframes lift{to{opacity:1;transform:none}}
  @keyframes pop{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}
  .js .sun{opacity:0;transform:translateY(40px);animation:lift 1.1s cubic-bezier(.16,1,.3,1) forwards}
  .sun .rg{animation:spread 4s linear infinite}.sun .rg:nth-child(3){animation-delay:-1.33s}.sun .rg:nth-child(4){animation-delay:-2.67s}
  @keyframes spread{from{transform:scale(.47);opacity:.9}to{transform:scale(1);opacity:0}}
  .sun .mark{will-change:transform;animation:bob 4.8s ease-in-out infinite}
  @keyframes bob{50%{transform:translate3d(0,-6px,0)}}
  .js .lock .shackle{transform:translateY(-14px);transition:transform .5s cubic-bezier(.34,1.8,.5,1) .5s}.js .promise.in .lock .shackle{transform:none}
  .js .reveal{opacity:0;transform:translateY(28px);transition:opacity .8s ease,transform .8s cubic-bezier(.16,1,.3,1)}
  .js .reveal.in{opacity:1;transform:none}
  .js .part{transform:translate(-24px,24px) scale(.94);clip-path:inset(0 100% 0 0 round 22px);transition:opacity .5s,transform .9s cubic-bezier(.2,.8,.2,1),clip-path 1s cubic-bezier(.2,.8,.2,1) .1s}
  .js .flip .part{transform:translate(24px,24px) scale(.94);clip-path:inset(0 0 0 100% round 22px)}
  .js .part.on,.js .flip .part.on{transform:none;clip-path:inset(0 0 0 0 round 22px);will-change:transform;animation:float 6s ease-in-out 1.2s infinite}
  @keyframes float{50%{transform:translate3d(0,-8px,0)}}
  .js .auto .step.on .bar{display:block}
  .js .auto .step.on .bar i{animation:fill var(--dur,6.5s) linear forwards}
  .js .auto:is(.paused,.held) .step.on .bar i{animation-play-state:paused}
  @keyframes fill{to{width:100%}}
  .js .multi .step.on .tx{animation:fade .5s both}
  @media (hover:none),(max-width:960px){.js .part.on,.js .flip .part.on{animation:none}}
  @supports (interpolate-size:allow-keywords){
    .faq{interpolate-size:allow-keywords}
    .faq details::details-content{height:0;overflow:clip;transition:height .35s cubic-bezier(.16,1,.3,1),content-visibility .35s allow-discrete}
    .faq details[open]::details-content{height:auto}
  }
}

@media (max-width:1180px){
  .ch{grid-template-columns:minmax(0,1fr) 560px}.chapter.flip .ch{grid-template-columns:560px minmax(0,1fr)}
  .vis{--z:.875}
  .rig{--hz:.9}
}
@media (max-width:1060px) and (min-width:961px){.rig{--hz:.8}}
/* The section links fit the pill down to a portrait tablet; on a phone the pill has the logo and Join only. */
@media (max-width:760px){.pill-nav .links{display:none}}
@media (max-width:960px){
  /* Hero: the words first, the phone under them. */
  .hero{padding-top:120px}
  /* minmax(0,…): the phone's stage must not widen the column past the screen (it cut off the words and the button). */
  .hero .grid{grid-template-columns:minmax(0,1fr);text-align:center}
  /* The mark is already in the nav: on a tablet and a phone the hero starts with the words. */
  .hero .sun{display:none}
  .lede{margin-left:auto;margin-right:auto}
  .hero .wl{align-items:center}.hero .wl .tf{text-align:center}
  .xw ul{justify-content:center}
  .stage{margin-top:48px}
  .morning{padding-top:32px}
  /* Chapters: the words, then the phone with its piece over the lower part, then the steps. */
  .chapter{padding-top:110px}
  .ch,.chapter.flip .ch{grid-template-columns:1fr;grid-template-areas:"head" "vis" "steps"}
  .ch .head{padding-top:0}
  .ch .vis-wrap{display:flex;justify-content:center;margin-top:32px}
  .vis{width:440px;height:700px}
  .vis .glow{width:640px;height:640px;margin:-320px 0 0 -320px}
  .vis .device,.flip .vis .device{left:59px;top:0}
  /* The phone, then its piece under it, over the phone's lowest quarter only: the pieces share one grid cell. */
  .vis{display:grid;justify-items:center;height:auto}
  .vis .device,.flip .vis .device,.vis .wdev,.flip .vis .wdev{position:relative;left:auto;top:auto;grid-area:1/1}
  .vis .wdev{zoom:1.2;margin:40px 0}
  .part,.flip .part{position:relative;grid-area:2/1;align-self:start;left:auto;top:auto!important;width:380px;max-width:100%;margin-top:-170px}
  .part:has(>.one),.flip .part:has(>.one){left:auto;width:300px;margin-top:-56px}
  .ch .rail{max-width:none;margin-top:44px}
  .mu,.faq{grid-template-columns:1fr;gap:32px}
  .ac{grid-template-columns:1fr;gap:32px;justify-items:center}.opener .head{justify-self:stretch}
  .opener{padding-top:110px}.chapter.opens{padding-top:64px}
  .sun{margin:-16px auto -8px}
  .muscles,.privacy,.price,#faq{padding-top:110px}
  .price .plans{grid-template-columns:1fr}
  .faq .side{position:static}
}
@media (max-width:560px){
  .wrap{padding:0 16px}
  .nav-cta{height:36px;padding:0 14px}
  .hero{padding-top:110px}
  .lede,.sub{font-size:var(--fs-17)}
  /* On a phone the waitlist comes right under the line, on the first screen, and the app after it, as on a tablet. */
  /* Left-aligned on a phone: four centred lines read badly. */
  .hero .grid{gap:0;text-align:left}.hero .copy{display:contents}.hero .kicker{justify-self:start}.hero .lede{margin-left:0}
  .hero .cta{order:1;margin-top:28px}.hero .stage{order:2;margin-top:40px}
  .hero .wl{align-items:flex-start}.hero .wl .tf{text-align:left}
  .hero .xw{order:1;margin-top:26px}.xw ul{justify-content:flex-start}
  .rig{width:322px;height:672px;--hz:.8}
  .rig .device{left:0}
  /* On a phone a part opens with its title only, as the eyebrow of its first chapter: the chapter right under
     shows the same day, so the part's line and cards would only make the page longer. */
  .opener{padding:72px 0 0}.opener .cards,.opener .sub{display:none}
  .opener h2.big{font:700 var(--fs-12)/1.2 var(--sans);letter-spacing:.18em;text-transform:uppercase;color:var(--green)}
  .chapter.opens{padding-top:16px}
  /* The 3D muscles give way to a step of the gym chapter, the app's own screen. */
  #svaly{display:none}.step.phone{display:block}
  .acts-nav{bottom:12px;padding:9px 14px 9px 14px;gap:12px}
  /* On a phone the floating cards would cover the real screen's numbers. */
  .glass{display:none}
  /* The piece rebuilds what the screen shows, so on a phone it covers the screen's lower half: the same
     numbers are not read twice in a row, one under the other. */
  .part,.flip .part{margin-top:-310px}
  /* A one-thing card only touches the phone's lower edge: the screen above it stays whole. */
  .part:has(>.one),.flip .part:has(>.one){margin-top:-56px}
  .plan{padding:24px 22px 22px}.plan h3{font-size:var(--fs-28)}
  .site-foot .top{grid-template-columns:1fr 1fr;gap:28px 20px}.site-foot .brand{grid-column:1/-1}
}
`;

// Language of the app-facing pages (sign-in by e-mail, shared workouts): ?lang= in the link, then
// the lw-lang cookie (shared with the app), then the browser's first language (Czech or Slovak → cs,
// anything else → en). The public site itself is English; see pageLang.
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
// The logo rising like the sun behind soft rings that keep spreading (the welcome's first page).
const sun = size => `<div class="sun" aria-hidden="true" style="--s:${size}px"><i class="halo"></i><i class="rg"></i><i class="rg"></i><i class="rg"></i>${mark(size)}</div>`;
// The welcome's lock (WelcomeLock in WelcomePages.swift): a soft paper lock with the logo whose shackle clicks shut.
const LOCK = `<div class="lock" aria-hidden="true"><i class="halo"></i><svg class="shackle" viewBox="0 0 62 58"><defs><linearGradient id="lk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--sand)"/><stop offset="1" stop-color="color-mix(in srgb,var(--brown) 60%,transparent)"/></linearGradient></defs><path d="M5.5 58V31a25.5 25.5 0 0 1 51 0v27" fill="none" stroke="url(#lk)" stroke-width="11" stroke-linecap="round"/></svg><span class="body">${mark(46)}</span></div>`;
// App Store launch switch: flip APP_STORE_LIVE to true when 1.1 is Ready for Sale.
// Turns on the Safari Smart App Banner and replaces the TestFlight waitlist with Download on the App Store.
export const APP_STORE_ID = '6827125354';
export const APP_STORE_URL = `https://apps.apple.com/app/id${APP_STORE_ID}`;
export const APP_STORE_LIVE = false;
const APPLE_LOGO = '<svg viewBox="0 0 170 170" aria-hidden="true"><path d="M150.4 130.3c-2.4 5.6-5.3 10.7-8.7 15.4-4.6 6.4-8.3 10.8-11.2 13.2-4.5 4.1-9.3 6.2-14.4 6.3-3.7 0-8.1-1.1-13.3-3.2-5.2-2.1-10-3.2-14.4-3.2-4.6 0-9.6 1.1-14.8 3.2-5.3 2.1-9.5 3.2-12.7 3.3-4.9.2-9.8-2-14.8-6.5-3.2-2.8-7.1-7.4-11.7-13.8-5-7-9.1-15.1-12.3-24.3C18.5 110.7 16.9 101 16.9 91.6c0-10.8 2.7-20.1 8.1-27.9 4.2-6.1 9.8-10.9 16.7-14.4 6.9-3.5 14.3-5.3 22.3-5.4 4.4 0 10.1 1.3 17.2 4 7.1 2.7 11.6 4 13.7 4 1.5 0 6.6-1.6 15.2-4.7 8.1-2.9 15-4.1 20.6-3.7 15.2 1.2 26.6 7.2 34.3 18-13.6 8.3-20.3 19.8-20.1 34.7.2 11.6 4.3 21.2 12.5 28.9 3.7 3.5 8 6.2 12.9 8.1-1 3-2.1 5.8-3.4 8.5zM119.2 31.1c0 9-3.3 17.4-9.8 25.1-7.9 9.2-17.5 14.5-27.9 13.7-.1-1.1-.2-2.2-.2-3.4 0-8.6 3.7-17.9 10.4-25.5 3.3-3.8 7.6-7 12.7-9.5 5.1-2.5 10-3.9 14.6-4.1.1 1.3.2 2.5.2 3.7z"/></svg>';

// The waitlist: an e-mail field with a "Get early access" button; the address waits for the owner, who
// invites people into TestFlight from the app (src/testflight-waitlist.js).
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
// Cloudflare Turnstile's widget "Aurin web" (aurin.health and staging.aurin.health); the site key is public.
const TURNSTILE_SITE_KEY = '0x4AAAAAAFmRgmk4ncclmfIi';
const TURNSTILE = 'https://challenges.cloudflare.com';
const turnstileScript = `<script src="${TURNSTILE}/turnstile/v0/api.js?render=explicit&onload=aurinTurnstile" async defer></script>`;
const store = id => APP_STORE_LIVE
  ? `<a class="store-btn" href="${APP_STORE_URL}" rel="noopener">${APPLE_LOGO}<span>Download on the App Store</span></a>`
  : `<form class="wl" action="/waitlist" method="post" novalidate>
<span class="field"><label class="vh" for="wl-${id}">Your email</label><input id="wl-${id}" name="email" type="email" autocomplete="email" inputmode="email" placeholder="you@email.com" spellcheck="false" required><button type="submit" class="go">Get early access${ARROW}</button></span>
<span class="ts" data-key="${TURNSTILE_SITE_KEY}"></span>
<span class="done" role="status">${CHECK}<span>You’re on the list</span></span><p class="tf">Apple’s TestFlight will email you a link to install Aurin. If it doesn’t arrive, check your spam.</p>
<button type="button" class="share">${SHARE}<span>Know someone who trains? Share Aurin</span></button>
<span class="err" role="alert"></span>
</form>`;

// The page's motion: content fades up as it scrolls in and each chapter's steps take turns on its phone.
// Without JS everything is simply shown; with reduced motion nothing moves
// on its own and the steps still switch screens when picked.
// Set before the first paint, so content that rises in is hidden from the start instead of shown, hidden and shown again.
const headScript = `<script>document.documentElement.classList.add('js')</script>`;
const siteScript = `<script>(function(){var r=document.documentElement;
var rm=matchMedia('(prefers-reduced-motion: reduce)'),still=rm.matches,IO='IntersectionObserver' in window;if(rm.addEventListener)rm.addEventListener('change',function(e){still=e.matches;});
if(IO){var sh=document.querySelector('.site-head'),cta=[].slice.call(document.querySelectorAll('.wl,.store-btn')),seen=new Set();if(sh&&cta.length){var co=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting)seen.add(e.target);else seen.delete(e.target);});sh.classList.toggle('away',!seen.size);});cta.forEach(function(el){co.observe(el);});}}
if(IO){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});},{rootMargin:'0px 0px -8% 0px'});
document.querySelectorAll('.reveal').forEach(function(el){io.observe(el);});}else document.querySelectorAll('.reveal').forEach(function(el){el.classList.add('in');});
// Each chapter's stage is drawn at one size and scaled to the window.
var vis=[].slice.call(document.querySelectorAll('.vis'));
function fit(){var w=innerWidth,z=w<=960?Math.min(1,(w-32)/440):w<=1180?.875:1;vis.forEach(function(v){v.style.setProperty('--z',z.toFixed(3));});}
addEventListener('resize',fit);fit();
// Chapters: a step shows its screen and its demo, and plays the demo while the chapter is in view. Steps take
// turns (the bar under the step fills for the step's time, then the next one comes) until one is picked or a
// demo is touched; a chapter with one step plays it again after its time. With reduced motion every demo shows
// its last frame and nothing turns on its own.
var D=window.AurinDemo;
document.querySelectorAll('.chapter').forEach(function(ch){
 var steps=[].slice.call(ch.querySelectorAll('.step')),scr=[].slice.call(ch.querySelectorAll('.scr')),parts=[].slice.call(ch.querySelectorAll('.part')),cur=0,seen=false,loop=null,multi=ch.classList.contains('multi');
 function units(i){return [scr[i],parts[i]].filter(Boolean);}
 function next(){for(var k=1;k<steps.length;k++){var j=(cur+k)%steps.length;if(steps[j].offsetParent)return j;}return cur;}
 function run(i){units(i).forEach(function(u){if(still||!seen)D.last(u);else D.play(u);});
  clearTimeout(loop);if(!multi&&seen&&!still&&!ch._touched)loop=setTimeout(function(){run(0);},+steps[0].dataset.dur+2500);}
 function show(i){units(cur).forEach(function(u){D.stop(u);});cur=i;
  steps.forEach(function(s,j){var on=j===i;s.classList.toggle('on',on);var b=s.querySelector('button');if(b)b.setAttribute('aria-pressed',on);});
  scr.forEach(function(s,j){s.classList.toggle('on',j===i);});parts.forEach(function(p,j){p.classList.toggle('on',j===i);});run(i);}
 scr.concat(parts).forEach(function(u){if(still)D.last(u);else D.first(u);});
 ch.addEventListener('demo:touch',function(){ch._touched=true;ch.classList.remove('auto');clearTimeout(loop);});
 if(multi)steps.forEach(function(s,i){s.querySelector('button').addEventListener('click',function(){ch.classList.remove('auto');show(i);});
  s.querySelector('.bar i').addEventListener('animationend',function(){if(ch.classList.contains('auto'))show(next());});});
 if(multi){var rail=ch.querySelector('.rail'),hold=rail.querySelector('.hold'),said=hold.querySelector('span'),held=false,over=false,inside=false;
  function sync(){ch.classList.toggle('held',held||over||inside);hold.classList.toggle('held',held);said.textContent=held?'Play':'Pause';}
  hold.addEventListener('click',function(){held=!held;sync();});
  rail.addEventListener('mouseenter',function(){over=true;sync();});rail.addEventListener('mouseleave',function(){over=false;sync();});
  rail.addEventListener('focusin',function(){inside=true;sync();});rail.addEventListener('focusout',function(e){if(!rail.contains(e.relatedTarget)){inside=false;sync();}});}
 if(still||!IO){seen=!IO;run(0);return;}
 if(multi)ch.classList.add('auto','paused');
 new IntersectionObserver(function(es){var on=es[0].isIntersecting;ch.classList.toggle('paused',!on);
  if(on&&!seen){seen=true;run(cur);}else if(!on&&seen){seen=false;clearTimeout(loop);units(cur).forEach(function(u){D.last(u);});}},{threshold:.35}).observe(ch.querySelector('.vis-wrap'));});
// Parts: the welcome's cards rise and move the first time a part comes into view (their last frame with reduced motion).
document.querySelectorAll('.opener').forEach(function(a){var c=a.querySelector('.cards');if(still||!IO){D.last(c);a.classList.add('on');return;}D.first(c);
 new IntersectionObserver(function(es){var on=es[0].isIntersecting;a.classList.toggle('on',on);if(on&&!a._played){a._played=true;D.play(c);}},{threshold:.3}).observe(c);});
// The pill at the bottom: shown from the first part to the end of the last one, its dot on the part whose
// opener has risen past the lowest fifth of the window (the watch part is short, so a half would skip it).
// On a phone the pill steps aside while reading downwards and comes back on the way up.
var an=document.querySelector('.acts-nav');if(an){var acts=[].slice.call(document.querySelectorAll('.opener')),endEl=document.getElementById('hodinky')||document.getElementById('kouc'),dots=[].slice.call(an.querySelectorAll('a')),title=an.querySelector('.an-t'),ticking=false,lastY=scrollY,down=false,narrow=matchMedia('(max-width:560px)');
 function where(){ticking=false;var mid=innerHeight*.5,i=-1,y=scrollY;if(Math.abs(y-lastY)>8){down=y>lastY;lastY=y;}acts.forEach(function(a,k){if(a.getBoundingClientRect().top<innerHeight*.8)i=k;});
  var shown=i>=0&&endEl.getBoundingClientRect().bottom>mid&&!(narrow.matches&&down)&&!covers();an.classList.toggle('on',shown);if(i<0)i=0;
  an.style.setProperty('--i',i);title.textContent=dots[i].getAttribute('aria-label');dots.forEach(function(d,k){d.classList.toggle('done',k<=i);});}
 // The pill steps aside while a live demo card passes under it, so it never hides the demo's last rows.
 function covers(){var w=an.offsetWidth/2+16,cx=innerWidth/2,top=innerHeight-an.offsetHeight-34;return [].some.call(document.querySelectorAll('.part.on'),function(p){var r=p.getBoundingClientRect();return r.bottom>top&&r.top<innerHeight&&r.left<cx+w&&r.right>cx-w;});}
 addEventListener('scroll',function(){if(!ticking){ticking=true;requestAnimationFrame(where);}},{passive:true});setInterval(where,700);where();}
window.aurinTurnstile=function(){dispatchEvent(new Event('aurin:turnstile'));};
// Cloudflare Turnstile checks that a person sends the form (src/testflight-waitlist.js): unseen for most,
// a "Verify you are human" box under the field when Cloudflare isn't sure. It starts on the first touch
// of the form; a send waits for its token, and each token goes with one send only.
document.querySelectorAll('form.wl').forEach(function(f){var input=f.querySelector('input'),err=f.querySelector('.err'),ts=f.querySelector('.ts'),busy=false,wid=null,token='',waiting=false,touched=false;
 function human(){touched=true;if(wid!==null||!window.turnstile)return;wid=turnstile.render(ts,{sitekey:ts.dataset.key,action:'waitlist',appearance:'interaction-only',
  callback:function(t){token=t;if(waiting){waiting=false;send();}},'expired-callback':function(){token='';},'error-callback':function(){token='';if(waiting){waiting=false;busy=false;err.textContent='We couldn\\'t check that you\\'re human. Try again.';}}});}
 f.addEventListener('focusin',human);addEventListener('aurin:turnstile',function(){if(touched)human();});
 function send(){var t=token;token='';
  fetch('/waitlist',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:input.value.trim(),token:t})})
  .then(function(r){return r.json().catch(function(){return {};}).then(function(b){if(!r.ok)throw new Error(b.message||'Something went wrong. Try again.');f.classList.add('sent');})})
  .catch(function(x){err.textContent=x.message;}).then(function(){busy=false;if(wid!==null&&!f.classList.contains('sent'))turnstile.reset(wid);});}
 f.addEventListener('submit',function(e){e.preventDefault();if(busy)return;var email=input.value.trim();err.textContent='';
  if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)){err.textContent='Enter a valid email.';input.focus();return;}
  busy=true;human();if(token||wid===null)send();else waiting=true;});
 var sh=f.querySelector('.share'),said=sh.querySelector('span');
 sh.addEventListener('click',function(){var link=location.origin+'/';
  if(navigator.share)navigator.share({title:'Aurin',text:'Aurin reads your sleep, HRV and workouts and tells you how hard to train today. Free to test on iPhone:',url:link}).catch(function(){});
  else if(navigator.clipboard)navigator.clipboard.writeText(link).then(function(){said.textContent='Link copied: '+link;});});});
})();</script>
<script>(function(){
// Muscles: frame k of 72 is the figure turned k × 5°; ids.png holds, per frame, which muscle each pixel is
// (a quarter of the size, the index in NAMES). The frames load when the figure comes near.
var fig=document.querySelector('.fig');if(!fig)return;
var N=72,IW=160,IH=250,base=fig.dataset.base,rm=matchMedia('(prefers-reduced-motion: reduce)'),still=rm.matches;if(rm.addEventListener)rm.addEventListener('change',function(e){still=e.matches;});
var NAMES=['quads','hamstrings','glutes','calves','adductors','abductors','chest','back','lower_back','traps','shoulders','side_delts','rear_delts','biceps','triceps','forearms','core','other','bone'];
var LABEL={quads:'Quads',hamstrings:'Hamstrings',glutes:'Glutes',calves:'Calves',adductors:'Adductors',abductors:'Abductors',chest:'Chest',back:'Back',lower_back:'Lower back',traps:'Traps',shoulders:'Shoulders',side_delts:'Side delts',rear_delts:'Rear delts',biceps:'Biceps',triceps:'Triceps',forearms:'Forearms',core:'Core'};
var TIRED='var(--rust)',RECOVERING='var(--amber)',RESTED=['rested','var(--green)'];
var STATE={glutes:['26 % rested, in 2 days',TIRED],hamstrings:['35 % rested, in 2 days',TIRED],quads:['37 % rested, ≈ in 2 days',TIRED],
 calves:['47 % rested, ≈ tomorrow',TIRED],chest:['61 % rested, today',RECOVERING],back:['61 % rested, today',RECOVERING]};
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
 bub.querySelector('b').textContent=LABEL[name];var t=bub.querySelector('.txt span');t.textContent=st[0];t.style.color=st[1];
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

// The share image (link previews on X, Facebook, LinkedIn, Slack, iMessage). The networks keep an image
// for days by its URL, so ?v= goes up whenever og-en.jpg is rendered again (a JPEG: a tenth of the PNG's size).
const SHARE_IMAGE = '/site/og-en.jpg?v=13';
const SHARE_IMAGE_ALT = 'Aurin: A coach that knows how you slept. The Today screen with readiness 78.';

function sitePage({title, description, lang, origin, path, body, czech=false, index=true, jsonLd=null, status=200}) {
  const self = `${origin}${lang === 'cs' ? '/cs' : ''}${path}`;
  const html = `<!doctype html>
<html lang="${lang}" class="site">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${APP_STORE_LIVE ? `<meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}">` : ''}
${DARK_SITE ? '<meta name="theme-color" content="#F3EFE8" media="(prefers-color-scheme:light)">\n<meta name="theme-color" content="#0A0B0C" media="(prefers-color-scheme:dark)">' : '<meta name="theme-color" content="#F3EFE8">'}
<title>${title}</title>
<meta name="description" content="${description}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="website">
<meta property="og:url" content="${self}">
<meta property="og:site_name" content="Aurin">
<meta property="og:image" content="${origin}${SHARE_IMAGE}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${SHARE_IMAGE_ALT}">
<meta property="og:locale" content="${lang === 'cs' ? 'cs_CZ' : 'en_US'}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@aurin_health">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${origin}${SHARE_IMAGE}">
<meta name="twitter:image:alt" content="${SHARE_IMAGE_ALT}">
<link rel="canonical" href="${self}">
${czech ? `<link rel="alternate" hreflang="en" href="${origin}${path}">\n<link rel="alternate" hreflang="cs" href="${origin}/cs${path}">` : ''}
${index ? '' : '<meta name="robots" content="noindex">'}
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
<link rel="icon" href="/logo.svg" type="image/svg+xml">
<link rel="icon" href="/favicon-96.png" type="image/png" sizes="96x96">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/site/fonts/newsreader.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/site/fonts/instrument-serif.woff2" as="font" type="font/woff2" crossorigin>
${headScript}
<style>${siteTokens}${siteCss}${demoCss}</style>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-head"><nav class="pill-nav" aria-label="Main">
<a class="logo" href="/">${mark(30)}<span translate="no">Aurin</span></a>
<div class="links"><a href="/#a-readiness">Readiness</a><a href="/#a-sleep">Sleep</a><a href="/#a-training">Training</a><a href="/#a-food">Nutrition</a><a href="/#a-coach">Coach</a>${WATCH_ON_SITE ? '<a href="/#a-watch">Watch</a>' : ''}</div>
${APP_STORE_LIVE ? `<a class="nav-cta" href="${APP_STORE_URL}" rel="noopener">Download</a>` : '<a class="nav-cta" href="/#join">Get early access</a>'}
</nav></header>
${body}
<footer class="site-foot"><div class="wrap">
<div class="top">
<div class="brand">${mark(40)}<p>Train for how you feel today.</p></div>
<nav aria-label="Aurin"><h3 translate="no">Aurin</h3><ul><li><a href="/#a-readiness">Readiness</a></li><li><a href="/#a-sleep">Sleep</a></li><li><a href="/#a-training">Training</a></li><li><a href="/#a-food">Nutrition</a></li><li><a href="/#a-coach">Coach</a></li>${WATCH_ON_SITE ? '<li><a href="/#a-watch">Apple Watch</a></li>' : ''}</ul></nav>
<nav aria-label="Help"><h3>Help</h3><ul><li><a href="/support">Support</a></li><li><a href="/#faq">Questions</a></li><li><a href="/support#problem">Report a problem</a></li><li><a href="mailto:${CONTACT_EMAIL}">Write to us</a></li><li><a href="https://x.com/aurin_health" rel="me noopener">Aurin on X</a></li></ul></nav>
<nav aria-label="Documents"><h3>Documents</h3><ul><li><a href="/privacy">Privacy Policy</a></li><li><a href="/terms">Terms of Use</a></li><li><a href="/health-data">Consumer Health Data</a></li><li lang="cs">Česky: <a href="/cs/privacy" hreflang="cs">Soukromí</a>, <a href="/cs/terms" hreflang="cs">Podmínky</a></li></ul></nav>
</div>
<div class="base"><span>© 2026 Aurin</span><span>Aurin is not a medical device.</span></div>
</div></footer>
${demoScript}
${siteScript}
${turnstileScript}
</body></html>`;
  return new Response(html, {status, headers:{'content-type':'text/html; charset=utf-8', 'content-language':lang, 'cache-control':'private, max-age=0, must-revalidate', 'Content-Security-Policy':scriptPolicy(headScript + demoScript + siteScript, [TURNSTILE])}});
}

// Pages take the request (to pick the host, and /cs/ on the pages that have Czech) or nothing
// (English on aurin.health, for tests).
function pageLang(request, czech = false) {
  if (!request) return {lang: 'en', origin: SITE_ORIGIN};
  const url = new URL(request.url);
  // ?lang=cs is the old address: the worker sends it on to /cs/… (entrypoint.js).
  const lang = czech && (url.pathname.startsWith('/cs/') || url.searchParams.get('lang') === 'cs') ? 'cs' : 'en';
  // Absolute links (share image, language versions) keep to the host the page is served on.
  return {lang, origin: SERVER_HOSTS.has(url.hostname) ? `https://${url.hostname}` : SITE_ORIGIN};
}

// Google's policies ask the privacy policy to name every party that receives data, how it is stored and
// secured, and what happens on disconnecting and deleting; the support page is the help on managing and
// deleting data. Keep both in step with the code: scopes in google-scopes.js, the wellness copy in
// wellness-sync.js, the download and deletion in account-data.js.
const UPDATED = {cs: '29. listopadu 2026', en: '29 November 2026'};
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

// The overview follows the app: Today in the hero, one morning said as a sentence, then a chapter per area
// of the app (its words on one side, a phone with its screens on the other), the muscles, privacy and
// questions. The numbers are one believable morning, the same everywhere.
// Google's app verification reads this disclosure on the homepage (submitted 2026-10-25). Petr put the
// verification aside on 2026-11-03, so it is off the overview; true brings it back, folded under its title.
// The Limited Use statements stay in the privacy policy either way.
// The text stays word for word (tests/site-pages.test.mjs).
export const GOOGLE_DISCLOSURE_ON_HOME = false;
// The watches and rings the "Works with" row under the form names: Apple Watch through Apple Health, Fitbit
// through Google Health, the Ultrahuman Ring and WHOOP directly. Aurin does not support Garmin. Pixel Watch stays
// off: it pairs only with an Android phone, and Aurin is iPhone only (Petr 2026-11-10).
export const WEARABLES = ['Apple Watch', 'Fitbit', 'WHOOP', 'Ultrahuman'];
// The Apple Watch app takes a break in the testers' build (#915), so its part and the menu links stay off until
// it is back. Workouts sent to the Apple Watch and the watch as a source of data stay.
export const WATCH_ON_SITE = false;
// What Aurin has for everyone and what Pro adds, as Settings → Aurin Pro lists them (ProContents in
// SubscriptionView.swift, in the app's English). A Pro group with items lists them under its title.
export const PRO_CONTENTS = {
  free: ['Readiness, sleep and strain', 'Cycle tracking', 'Calorie target and macros', 'Log meals by hand or barcode, and try 5 photo logs free each month', 'Gym log and exercise technique', 'A starter plan for every sport'],
  pro: [['Aurin Intelligence', ['A coach just for you', 'Plan changes in your own words', 'Workout, day and week reviews', 'Food from a photo, words or the web', 'Gym equipment from a photo or web']],
    ['Adaptive training plans', ['Plans for races and goals', 'Shaped by your recovery and progress', 'Fits the time you have each day']],
    ['Vitamins and minerals', []], ['Own macros and nutrient targets', []]]};
// WHOOP and Ultrahuman show their own wordmark, unaltered, from their brand files (WHOOP's developer design guidelines,
// Ultrahuman's site), black on the light page and white on the dark one; Petr's call on 2026-11-03 while both
// consent requests are open. Apple and Google allow no device wordmark without a licence, so those stay names.
// [file, width, height] of the wordmark's viewBox.
export const WORDMARKS = {WHOOP: ['whoop', 200, 32], Ultrahuman: ['ultrahuman', 1280, 118]};
const wearable = w => {
  const mark = WORDMARKS[w];
  if (!mark) return `<li>${w}</li>`;
  const [file, wd, ht] = mark;
  const img = `<img src="/site/logos/${file}-black.svg" alt="${w}" width="${wd}" height="${ht}">`;
  return `<li class="wm ${file}">${DARK_SITE ? `<picture><source srcset="/site/logos/${file}-white.svg" media="(prefers-color-scheme:dark)">${img}</picture>` : img}</li>`;
};
export const googleDisclosure = () => `<details class="disclosure reveal" lang="en"><summary>Google Health data disclosure</summary><div class="card">
<p>Aurin is a personal training service that organizes training history, generates strength workouts, uses cycling context, and supports nutrition workflows.</p>
<p>With your authorization, the service may read fitness, health-metric, sleep, and nutrition data from Google Health. It may also add nutrition logs to Google Health when you ask the service to record food or drinks. This data is used only for the requested training and nutrition features.</p>
<p style="margin:0">The service can process training and fitness data from connected services, including Google Health data that the account owner has authorized, in order to provide these requested workflows.</p>
<p style="margin:12px 0 0">Four optional permissions can be left unticked on Google’s consent screen: adding weight records to Google Health (weight you log in Aurin or Intervals.icu), adding the workouts you finish in Aurin to Google Health, reading the GPS route of a workout to show its map, and reading your date of birth from your Google Account to fill in your age.</p>
<p style="margin:12px 0 0">Aurin’s use and transfer to any other app of information received from Google APIs will adhere to the <a href="${API_POLICY}">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
<p style="margin:12px 0 0">The use of information received from Google Health API and/or Developer Tools will adhere to the <a href="${HEALTH_POLICY}">Google Health API Developer and User Data Policy</a>, including the Limited Use requirements.</p></div></details>`;

export function overviewPage(request) {
  const {lang, origin} = pageLang(request);
  // A screen of the app: a screenshot taken in CI from the sample data (public/site/app/).
  const SHOT_ALT = {
    today: 'Aurin’s Today screen: readiness 78, sleep 7:12, strain 8.4 and HRV 64 ms',
    'readiness-parts': 'Aurin’s readiness: what sleep, resting heart rate and HRV each add to or take from the score',
    'journal-impact': 'Aurin’s journal: how a sauna, a late meal or alcohol go with your mornings',
    training: 'Aurin’s training week: an activity planned for every day',
    builder: 'Aurin’s workout builder: the day, the length and the focus of a gym workout',
    'gym-day': 'A gym workout in Aurin: warm-up, exercises, cardio and stretching in order',
    'training-mode': 'Aurin’s training mode: every set filled in with its weight, reps and plates',
    'training-set': 'Aurin’s training mode: sets ticked off one by one',
    'training-rest': 'Aurin’s rest timer counting down between sets, with the next exercise',
    'food-day': 'Aurin’s food day: a calorie target that moves with training, and the meals logged',
    'food-add': 'Adding food in Aurin: a photo of the plate, a barcode or a search',
    sleep: 'A night in Aurin: 7:12 asleep, sleep index 82 and what makes it up: length, quality and stages',
    'sleep-need': 'Aurin’s sleep need for tonight and what made it grow',
    bedtime: 'Aurin’s bedtime dial: the moon for bedtime, the sun for the alarm',
    'bedtime-goal': 'Picking tonight’s sleep in Aurin: catch up, as usual or at least seven hours',
    muscles: 'Aurin’s muscles: legs and glutes tired, chest and back recovering, the rest rested'};
  // In dark mode (DARK_SITE) each phone shows CI's dark shot of the same screen (scripts/site-screens.mjs).
  const shot = (name, lazy = true) => {
    const img = `<img src="/site/app/${name}.webp" alt="${SHOT_ALT[name] || ''}" width="600" height="1305"${lazy ? ' loading="lazy" decoding="async"' : ' fetchpriority="high"'}>`;
    return DARK_SITE ? `<picture><source srcset="/site/app/${name}-dark.webp" media="(prefers-color-scheme:dark)">${img}</picture>` : img;
  };
  // The chapters, one per area of the app: [section id, eyebrow, headline, line, tone, glow, steps]. Each step is
  // [the phone's screen, the live demo beside it (site-demos.js), how far down the stage, title, text, ms it
  // shows]. A screen is the app's screenshot (public/site/app/), or "html:" and a screen built in site-demos.js
  // where the screenshot cannot show the step (a moving screen, or one the sample day draws wrong).
  const scenes = [
    ['pripravenost', '', 'One number every morning.', 'HRV, resting heart rate and sleep, weighed against your own usual range.', 'green', 'glow-today', [
      ['readiness-parts', 'readyOne', 330, 'See what’s behind it.', 'Sleep, resting heart rate and HRV each add or take points, against your own usual range. One line under the number says what to do today, and the morning notification says the same, weighing the days before and tomorrow’s workout, and keeps the numbers off your lock screen. Tap the month for every day of it: readiness, sleep, strain or HRV.', 7000],
      ['html:strain', 'strainMade', 200, 'Know when to push.', 'Every workout and every step adds up. Aurin shows where today’s strain should land, from your readiness, sleep debt and plan, and what fills it.', 7000],
      ['journal-impact', 'journalOne', 330, 'Learn what helps you.', 'The journal fills in what it can from your data. Tick off a sauna, a late meal or alcohol and see how each goes with your mornings.', 7000],
      ['html:cycle', 'cycleOne', 300, 'Readiness that knows your cycle.', 'Turn on cycle tracking and, in the days before your period, your resting heart rate and temperature are weighed against your own days in that phase. A usual rise costs no points.', 7000]]],
    ['spanek', '', 'Every night, in detail.', 'From any watch or ring you wear.', 'indigo', 'glow-health', [
      ['sleep', 'sleepOne', 330, 'See how you slept.', 'Deep, REM and light sleep against your usual, what makes up the sleep index, and how last night sits among your last 14.'],
      ['sleep-need', 'needOne', 220, 'Know what you need tonight.', 'Your sleep need grows with a hard day and with the debt from the week, and you see why.'],
      ['bedtime', 'dial', 40, 'Plan your bedtime.', 'Turn the moon and the sun on the dial, here too. Aurin tells you when to go to bed to wake up rested.', 9500],
      ['bedtime-goal', 'tonight', 220, 'Catch up when you need to.', 'Pick how much you want tonight: catch up, as usual or at least seven hours, and your bedtime follows.', 9000]]],
    ['trenink', '', 'A plan that adapts.', 'Pick the sports you do, one or more as main, your goal and your time. The coach suggests only those sports, a busy day in your calendar gets a shorter workout. A week of low HRV brings the lighter week sooner, easy key sessions step the plan up, and every session the plan changes says why.', 'green', 'glow-today', [
      ['html:ride', 'sendRide', 260, 'For your ride.', 'From a first gran fondo to rides of up to 8 hours, with the long ride on the day you pick. Send each ride to Wahoo, Intervals.icu or your Apple Watch, or export it for trainer apps.', 7000],
      ['html:run', 'sendRun', 260, 'For your run.', 'From a faster 5 km to a marathon, with the long run on the day you pick. Your race goal is checked every Monday, with your paces. Each run goes to your Apple Watch, Intervals.icu or Wahoo.', 7000],
      ['html:swim', 'sendSwim', 300, 'For your swim.', 'Swim 1,500 m without stopping, get faster with a CSS test, or add strength for swimmers. Pool swims go to your Apple Watch.', 7000],
      ['html:brick', 'sendBrick', 360, 'For your triathlon.', 'From sprint to full distance, or a duathlon, an aquabike or an aquathlon. A ride with a short run straight after goes to your Apple Watch as one multisport workout.', 7000]]],
    ['posilovna', 'Gym', 'A workout made for today.', 'From your rested muscles, your time and your gym. Then log every set in a tap.', 'amber', 'glow-training', [
      ['builder', 'builder', 200, 'Say how long and what.', 'Pick the day, the length and the focus, or take the workout your rested muscles suggest in one tap. Aurin builds it only from the equipment your gym has.', 8500],
      ['gym-day', 'gymParts', 150, 'Warm-up to stretching.', 'Switch the warm-up, cardio and stretching on or off, set their length and move them into the order you like. Then one start runs it all as one workout, each part with its own time.', 7000],
      ['training-set', 'tickOne', 300, 'Tick off every set.', 'Every set comes filled in with its weight, reps and plates. One tap marks it done; miss your reps or hit failure and the next set comes lighter, breeze through and it comes heavier.', 6000],
      ['training-rest', 'tmRest', 120, 'Rest on time.', 'The timer starts by itself, longer after squats than after curls, and stays on your lock screen. The last seconds count down with a vibration.', 13500],
      ['html:done', 'tmDone', 250, 'See what you lifted.', 'Time, sets, volume, new records and the muscles you tired, sent to Apple Health and the apps you connected. Each part shows its own time, calories and heart rate. Swapped an exercise? Keep it for next time. One tap says how it went.', 6000],
      // On a phone the 3D figure gives way to this step (#svaly is hidden there); it has no piece, so it stays last.
      ['muscles', '', 0, 'Know what’s recovered.', 'From the gym and from your rides, runs and swims, every muscle shows tired, recovering or rested.', 6000, 'phone']]],
    ['vyziva', '', 'Eat for the day you’re having.', 'Your target moves with your training.', 'amber', 'glow-food', [
      ['food-day', 'foodOne', 220, 'A target that moves.', 'Train harder and you get more to eat. See what makes up the target: your base, the workouts done and the ones still planned. The coach says what that means for your next meal.', 7500],
      ['food-add', 'foodAdd', 100, 'Snap, scan or search.', 'Snap your plate and each food on it is listed to adjust, or scan a barcode or search. Set the portion your way, and log drinks with one tap.', 8000],
      ['food-day', 'drinks', 330, 'Drink to your goal.', 'Tap a drink, or the whale itself for your usual glass. At today’s goal it blows its spout. Keep Aurin’s goal, set your own, or build up to it day by day. Rather a bottle, a flower or an octopus? Pick one in Settings.', 9500],
      ['food-day', 'diet', 120, 'Eat your way.', 'Everything, vegetarian or vegan; balanced, high protein, lower carb or keto. Your protein, carbs and nutrients follow, or set your own.', 8000]]],
    ['kouc', '', 'A coach just for you.', 'It remembers what you tell it, in every new chat too, and you can see and edit what it remembers.', 'green', 'glow-today', [
      ['html:coach', 'coachWeek', 520, 'Answers from your numbers.', 'Ask how to train today or what to eat before a workout, or send a photo of your trainer’s plan. When it proposes a workout or a plan for your race, confirm it and it lands in your plan. While it answers, you see what it is doing: reading your data, looking at your last ride or run, writing. Copy any answer, give it a thumb up or down, and tap a suggested question to go on. Search your earlier chats for a word to find an answer again.', 11500],
      ['html:memory', 'coachMemory', 140, 'It remembers you.', 'Tell it about a sore knee, your schedule or a goal and it keeps that in mind, in a new chat too. See what it remembers by goals, training, health and life, edit it or switch memory off, or start a temporary chat it won’t remember.', 7000]]],
    ['hodinky', '', 'Aurin on your wrist.', 'Today’s readiness when you raise your wrist, your gym sets without your phone, water in one tap. It comes with the iPhone app.', 'green', 'glow-today',
      WATCH.map(([, title, text], i) => [`watch:${i}`, '', 0, title, text, 6000])]];
  // A chapter: the words, the phone with a screen and a lifted piece per step, and the steps. Sides
  // alternate. Steps of a chapter with more than one are buttons that switch the phone's screen.
  const chapter = ([id, eyebrow, h, p, tone, glow, list], n) => {
    const multi = list.length > 1;
    // The watch chapter shows the watch app's screens on one watch, with no piece beside it.
    const watch = list[0][0].startsWith('watch:');
    const subs = p.split('<span class="free">').map((t, j) => `<p class="sub${j ? ' free' : ''}">${t.replace('</span>', '')}</p>`).join('');
    const body = ([, , , title, text], i) => `${multi ? `<span class="n">0${i + 1}</span>` : ''}<span class="tt">${title}</span><span class="tx">${text}</span>`;
    const steps = list.map((x, i) => `<li class="step${i === 0 ? ' on' : ''}${x[6] ? ' ' + x[6] : ''}" style="--dur:${x[5] || 6500}ms" data-dur="${x[5] || 6500}">${multi
      ? `<button type="button" aria-pressed="${i === 0}">${body(x, i)}<span class="bar" aria-hidden="true"><i></i></span></button>`
      : `<div>${body(x, i)}</div>`}</li>`).join('');
    return `<section id="${id}" class="chapter${n % 2 ? ' flip' : ''}${multi ? ' multi' : ''}${eyebrow ? '' : ' opens'}" style="--tone:var(--${tone});--glow:var(--${glow})"><div class="wrap ch">
<div class="head reveal">${eyebrow ? `<div class="eyebrow">${eyebrow}</div>` : ''}<h3 class="big">${h}</h3>${subs}</div>
<div class="vis-wrap"><div class="vis"><div class="glow"></div>
${watch ? `<div class="wdev"><div class="aw-w">${list.map(([screen], i) => `<div class="scr${i === 0 ? ' on' : ''}" aria-hidden="true">${WATCH[+screen.slice(6)][3]}</div>`).join('')}</div></div>`
  : `<div class="device"><div class="bezel"><div class="screen">${list.map(([screen], i) => `<div class="scr${i === 0 ? ' on' : ''}"${screen.startsWith('html:') ? ' aria-hidden="true"' : ''}>${screen.startsWith('html:') ? SCREENS[screen.slice(5)] : shot(screen)}</div>`).join('')}</div></div></div>`}
${list.filter(([, demo]) => demo).map(([, demo, top], i) => `<div class="part${i === 0 ? ' on' : ''}" style="top:${top}px"${demo === 'dial' ? '' : ' aria-hidden="true"'}>${DEMOS[demo]}</div>`).join('')}
</div></div>
<div class="rail"><ol class="steps">${steps}</ol>${multi ? `<button type="button" class="hold"><svg class="icon pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"/></svg><svg class="icon play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10-6.5z"/></svg><span>Pause</span></button>` : ''}</div>
</div></section>`;
  };
  // The parts of the overview, as the welcome before the sign-in shows them (WelcomePages.swift): each opens with
  // the welcome's page (its title, its line and its cards that move) and then the chapters of that part, the first
  // without an eyebrow, since the part's title says it. A pill at the bottom of the window shows where the reader is.
  const ACT_LIST = [
    ['readiness', 'Readiness', 'Know every morning how much your body can take today.', 'glow-today', ['pripravenost']],
    ['sleep', 'Sleep', 'A bedtime from your alarm and the sleep you need tonight.', 'glow-health', ['spanek']],
    ['training', 'Training', 'Workouts built around your fatigue, muscles and equipment.', 'glow-training', ['trenink', 'posilovna', 'svaly']],
    ['food', 'Nutrition', 'Snap your plate or scan a barcode. AI fills in the values.', 'glow-food', ['vyziva']],
    ['coach', 'Coach', 'Ask anything. It knows your sleep, training and food.', 'glow-coach', ['kouc']],
    ['watch', 'Apple Watch', 'Your morning, your sets and your water, without taking out your phone. Comes with the iPhone app, on any Apple Watch with watchOS 10 or later.', 'glow-today', ['hodinky']]].filter(([id]) => WATCH_ON_SITE || id !== 'watch');
  const act = ([id, title, line, glow]) => `<section id="a-${id}" class="opener" style="--glow:var(--${glow})"><div class="wrap ac">
<div class="head reveal"><h2 class="big">${title}</h2><p class="sub">${line}</p></div>
<div class="cards" aria-hidden="true">${ACTS[id]}</div>
</div></section>`;
  const actNav = `<nav class="acts-nav" aria-label="Parts of Aurin"><span class="an-t" aria-hidden="true">${ACT_LIST[0][1]}</span><span class="an-l"><i class="an-fill"></i>${ACT_LIST.map(([id, title], i) => `<a href="#a-${id}" style="--k:${i}" aria-label="${title}"></a>`).join('')}<i class="an-dot"></i></span></nav>`;
  // Muscles sit after the gym chapter, before food, as Svaly sits under Trénink in the app. The bubble's
  // words are the sample day's (DemoData.muscles), in English.
  const muscles = `<section id="svaly" class="muscles"><div class="wrap mu">
<div class="copy reveal"><div class="eyebrow">Muscles</div><h3 class="big">Know what’s recovered.</h3><p class="sub">From the gym and from your rides, runs and swims. Turn the figure and tap a muscle.</p>
<div class="key" aria-hidden="true"><span style="--c:var(--rust)"><i></i>Tired</span><span style="--c:var(--amber-bar)"><i></i>Recovering</span><span style="--c:color-mix(in srgb,var(--text) 22%,var(--bg))"><i></i>Rested</span></div>
<div class="mpick" role="group" aria-label="Open a muscle"></div>
</div>
<div class="fig" data-base="/site/muscles/"><canvas width="640" height="1000" role="img" aria-label="Aurin’s 3D figure of the muscles: legs and glutes tired, chest and back recovering, the rest rested"></canvas><p class="hint">Drag to turn, tap a muscle</p><button type="button" class="bubble"><span class="txt"><span class="vh">Muscle: </span><b></b><span></span></span><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div>
</div></section>
<div class="muscle-card" role="dialog" aria-modal="true" aria-labelledby="mc-name"><div class="card"><button type="button" class="close" aria-label="Close">×</button><div class="zoom"></div><h3 id="mc-name"></h3><p class="state"></p></div></div>`;

  const faq = [
    ['Do I need an Apple Watch?', 'No. Aurin works with any watch or ring that saves to Apple Health or Google Health, such as Apple Watch or Fitbit. The Ultrahuman Ring, WHOOP and Wahoo connect directly. With only an iPhone you still get steps, training, food and the coach; readiness, HRV and sleep need a watch or ring you wear at night.'],
    ['Which phones does Aurin run on?', 'Only iPhone; there’s no Android app. A Fitbit works too: its data comes through Google Health with your Google account.'],
    ['I wear more than one device. Which one counts?', 'For your nights, Aurin uses the device you wore most nights in the last 30 days, and the others only fill the nights it missed. Your day is put together hour by hour from whichever device measured that hour. You can also pick the source yourself in Settings → Data sources → Where to take data from, and under Health data see for each type where Aurin reads it from and sends it to, with a switch for each.'],
    ['How soon does Aurin know me?', 'By the next morning if your watch or ring already has a few weeks of data: Aurin reads them when you connect. Starting fresh, Aurin first learns your usual range: readiness comes after 14 days of HRV or resting heart rate, and your usual sleep range after 7 nights.'],
    ['Why is my readiness different from my watch’s?', 'Every app works out its own score. Aurin compares last night’s HRV, resting heart rate and sleep with your own usual range from the last weeks, so its number can differ from the one your watch shows. Follow how it moves from day to day rather than comparing the two.'],
    ['Does Aurin know my cycle?', 'If you turn on cycle tracking in Settings → Cycle, yes. Your readiness then weighs your resting heart rate and temperature in the days before your period against your own days in that phase, and, if you allow it, the coach knows it too.'],
    ['What does it cost?', `Nothing while we test. After the release, everything under Free stays free, and Aurin Pro starts with a free week, then you pay yearly or monthly. The App Store shows the price in your currency before you buy. Cancel any time in the app under Settings → Aurin Pro; your data stays and the free part keeps working.`],
    ['How do I get early access?', 'Leave your email <a href="#join">below</a>. Once we add you to the test, Apple’s TestFlight emails you a link: install TestFlight, open the link and Aurin installs for free. Once Aurin is in the App Store, you sign in with the same account and keep your data.'],
    ['What does the AI coach see?', 'Only what it needs, and only once you allow AI features in Settings → Privacy &amp; data. When you ask the coach or log food from a photo, it gets the numbers that question needs, and once a day it reads your Today, Training and Food to write its short summary. That goes to OpenAI, which does not use it to train its models. <a href="/privacy">More in the privacy policy</a>.'],
    ['Where is my data and who sees it?', 'In Aurin’s database in Europe, encrypted. We never sell it or use it for ads. <a href="/privacy">More in the privacy policy</a>.'],
    ['Can I delete my data?', 'Yes. In Settings → Privacy &amp; data you can download all your data, pause your health data (Aurin deletes it and keeps your account) or delete your account with everything in it. Before any of them, Aurin asks you to confirm it’s you with Face ID or a code sent to your email, so nobody else can do it with your phone or your sign-in.'],
    ['Is Aurin a medical device?', 'No. Aurin helps you plan training, food and rest. It does not diagnose or treat anything, so if you feel unwell, see a doctor.'],
    ['Something doesn’t work, or something’s missing?', `In the app, open Settings → Help → Report a problem and send it with diagnostics attached, or Suggest a feature. You can also write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.`]]
    .map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('\n');
  // The hero says what the welcome's first page says, its last words in the coach's green italic.
  const headline = 'A coach that knows how you slept.';
  const SLANT = 4;
  // The sample morning (DemoData.swift) the hero phone shows; the sentence under the hero says the same.
  const day = {readiness: 78, hrv: 64, hrvBaseline: 58, sleep: '7:12', sleepScore: 82};

  const description = 'Aurin for iPhone reads sleep, HRV and workouts from Apple Health and Google Health, shows your readiness each morning and plans training and food.';
  // What search engines read about the app (schema.org); the overview text says the same.
  const jsonLd = {'@context': 'https://schema.org', '@graph': [
    {'@type': 'SoftwareApplication', name: 'Aurin', url: origin, description, applicationCategory: 'HealthApplication',
     operatingSystem: 'iOS', image: `${origin}${SHARE_IMAGE}`, screenshot: `${origin}/site/app/today.webp`,
     offers: {'@type': 'Offer', price: '0', priceCurrency: 'USD', availability: 'https://schema.org/PreOrder', description: 'Free test version in TestFlight'},
     publisher: {'@id': `${origin}/#org`}},
    {'@type': 'Organization', '@id': `${origin}/#org`, name: 'Aurin', url: origin, logo: `${origin}/logo.svg`,
     email: CONTACT_EMAIL, sameAs: ['https://x.com/aurin_health']},
    {'@type': 'WebSite', url: origin, name: 'Aurin', inLanguage: 'en', publisher: {'@id': `${origin}/#org`}}]};

  return sitePage({lang, origin, path: '/', jsonLd,
    title: 'Aurin: train for how you feel today',
    description,
    body: `<main id="main" tabindex="-1">
<div class="hero">
<div class="wrap grid">
<div class="copy">
${sun(72)}
<span class="kicker"><i></i>${APP_STORE_LIVE ? 'Available for iPhone' : 'Early access for iPhone'}</span>
<h1 aria-label="${headline}">${headline.split(' ').map((w, i) => `<span class="w${i >= SLANT ? ' it' : ''}" aria-hidden="true"><span style="--i:${i}">${w}</span></span>`).join(' ')}</h1>
<p class="lede">Aurin reads your sleep, HRV and workouts from the watch or ring you wear, and every morning turns them into one number, one plan and one coach.</p>
<div class="cta">${store('top')}<p class="note">${APP_STORE_LIVE ? 'Free to download on iPhone.' : 'Free early access on iPhone through TestFlight.'}</p></div>
<div class="xw"><span class="xe" id="xw-t">Works with what you already wear</span><ul aria-labelledby="xw-t">${WEARABLES.map(wearable).join('')}</ul></div>
</div>
<div class="stage"><div class="rig">
<div class="glass g1" aria-hidden="true"><div class="k">HRV</div><div class="v">${day.hrv} ms</div><div class="d up">↑ ${day.hrv - day.hrvBaseline} ms above your average</div></div>
<div class="glass g2" aria-hidden="true"><div class="k">Sleep</div><div class="v">${day.sleep}</div><div class="d sleep">score ${day.sleepScore}</div></div>
<div class="glass g3" aria-hidden="true"><div class="k">Coach</div><div style="margin-top:4px">Go all in on strength today.</div></div>
<div class="device" role="img" aria-label="Aurin on a phone: the Today screen with readiness ${day.readiness} and your status, sleep, strain and HRV, and the coach with today’s workout and the weather"><div class="bezel"><div class="screen" aria-hidden="true"><div class="scr on">${shot('today', false)}</div></div></div></div>
</div></div>
</div>
</div>


<section class="morning"><div class="wrap"><div class="eyebrow">One morning with Aurin</div>
<p class="say">You slept <b class="sleep">${day.sleep}</b>, your HRV is <b class="up">${day.hrv - day.hrvBaseline} ms above your average</b> and your readiness is <b class="up">${day.readiness}</b>. So the coach says: <em>go all in on strength today.</em></p>
</div></section>

${ACT_LIST.map(a => act(a) + '\n' + a[4].map(id => id === 'svaly' ? muscles : chapter(scenes.find(x => x[0] === id), scenes.findIndex(x => x[0] === id))).join('\n')).join('\n')}

${actNav}

<section id="soukromi" class="privacy"><div class="wrap">
<div class="promise reveal">${LOCK}<h2 class="big">Your data works only for you.</h2><p class="sub">We never sell it or use it for ads. Aurin reads only what you allow, and you can delete all of it in Settings at any time.</p>
<a class="more" href="/privacy">Read the privacy policy <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></a></div>
${GOOGLE_DISCLOSURE_ON_HOME ? googleDisclosure() : ''}
</div></section>

<section id="cena" class="price"><div class="wrap">
<div class="head reveal"><div class="eyebrow">Price</div><h2 class="big">Free while we test.</h2></div>
<div class="plans">
<div class="plan reveal"><div class="pk">Aurin</div><h3>Free</h3><p class="pl">Now and after the release.</p>
<ul>${PRO_CONTENTS.free.map(x => `<li>${x}</li>`).join('')}</ul></div>
<div class="plan pro reveal"><div class="pk">Aurin Pro</div><h3>First week free</h3><p class="pl">Then yearly or monthly, cancel any month. Once Aurin is in the App Store.</p>
<ul>${PRO_CONTENTS.pro.map(([t, items]) => `<li>${t}${items.length ? `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>
<p class="pn">The App Store shows the price in your currency before you buy.</p></div>
</div>
${APP_STORE_LIVE ? `<a class="nav-cta go-join" href="${APP_STORE_URL}" rel="noopener">Download</a>` : '<a class="nav-cta go-join" href="#join">Get early access</a>'}
</div></section>

<section id="faq"><div class="wrap faq">
<div class="side reveal"><h2 class="big">Questions</h2><p>Something else? Write to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p></div>
<div class="list">
${faq}
</div>
</div></section>

<section class="final"><div class="wrap reveal" id="join">
${sun(104)}
<h2>Train for how you feel today.</h2>
<p class="sub">${APP_STORE_LIVE ? 'Download Aurin on your iPhone and start with your next morning.' : 'Leave your email and we’ll invite you to try Aurin on your iPhone.'}</p>
${store('end')}
</div></section>
</main>`
  });
}

// Any other address a browser opens: a page in the site's look with the way home and the waitlist,
// instead of the API's sign-in error (entrypoint.js).
export function notFoundPage(request) {
  const {lang, origin} = pageLang(request);
  return sitePage({lang, origin, path: request ? new URL(request.url).pathname : '/', index: false, status: 404,
    title: 'Aurin: page not found', description: 'This page doesn’t exist on aurin.health.',
    body: `<main id="main" tabindex="-1">
<section class="final"><div class="wrap" id="join">
${sun(104)}
<h1>This page doesn’t exist.</h1>
<p class="sub">The link may be old or mistyped. <a href="/">Go to the home page</a>, or leave your email and we’ll invite you to try Aurin on your iPhone.</p>
${store('lost')}
</div></section>
</main>`});
}

function doc(request, path, title, html) {
  const czech = Boolean(html.cs), {lang, origin} = pageLang(request, czech), pick = x => lang === 'cs' ? x.cs : x.en;
  const other = !czech ? '' : lang === 'cs'
    ? `<p class="muted"><a href="${path}" lang="en" hreflang="en">English version</a></p>`
    : `<p class="muted"><a href="/cs${path}" lang="cs" hreflang="cs">Česká verze</a></p>`;
  return sitePage({lang, origin, path, czech, title: `Aurin: ${pick(title)}`, description: lang === 'cs' ? `${title.cs} pro Aurin (aurin.health).` : `${title.en} for Aurin (aurin.health).`,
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
<li>We use your data only to provide the Aurin features you use.</li>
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
<p><strong>What you enter in Aurin:</strong> your profile (such as age, height, weight, sports, goals and the time you have for training) and the profile photo if you add one, food and drinks, the foods you don’t eat (including allergies, which are health data) and the recipes you save or hide, workouts and how they went, notes, your journal answers (such as alcohol, caffeine, sauna or how you felt), and your conversations with the assistant. A photo you send the coach goes to OpenAI with that one message (see below) and is not stored; the conversation keeps only a note that a photo was there. We count the messages you send the coach each week, to keep the service fair for everyone.</p>
<p><strong>A workout you share:</strong> anyone with its link sees the workout with your first name until you delete your account.</p>
<p><strong>The coach’s memory</strong>, only with your consent to the AI features: when you tell the coach something lasting, such as a goal, your schedule or an injury, it keeps it in its memory and uses it in later chats too. The night after a day you chatted with it, it sends that day’s chats and what it remembers to OpenAI (see below) to write a short note of the day and tidy its memory, and it sums up the older part of a long chat the same way so it can follow it. In the coach’s chat list, What the coach remembers shows its memory and the notes of recent chats; there you can edit or delete them, or turn Use memory off, and the coach then reads and writes none. What it remembers stays until you delete it or the coach forgets it, a chat’s summary goes with the chat, and the notes of the days are kept for about a month. A temporary chat (the ghost button in a new chat) is the exception: the coach reads what it already knows but keeps nothing from it, writes no note or summary of it and does not list it; Aurin deletes it when you leave it, at the latest the night after, and the backup and OpenAI keep it only as described below.</p>
<p><strong>What you send us from Settings → Help:</strong> a problem report with what you write, a screenshot if you add one and, if you leave it on, the app’s diagnostics (app and iOS version, the iPhone and Apple Watch model, the screens you last opened, your connections and their last errors, recent and failed requests, crashes and freezes, never your health data), or a feature idea with the app version. “Report this answer…” under the coach’s answer starts the same report with that answer’s text in it, which you can change before you send it. We keep them to answer you and fix the problem, and they are deleted in Aurin when you pause health data or delete your account. What you write also reaches our mailbox by e-mail, without the screenshot or the diagnostics, and is deleted there as described under “Who receives your data”.</p>
<p><strong>Aurin Pro bought in the app:</strong> Apple handles the payment and we never see your payment details. With each purchase, renewal, refund or cancellation the App Store sends us a signed record of it: its identifiers, the plan, when it started and when it renews or ends, whether it renews and whether it was refunded, and the random identifier of your Aurin account that the app gives the purchase. We use it to unlock Aurin Pro for your account. We also keep a history of these records (what happened and when, such as a started or cancelled trial, a renewal, a failed payment, a refund request and its result, and the price, currency and App Store country Apple gives for each payment, never your payment details) and the date this Apple Account first downloaded Aurin, so that we can see how trials and subscriptions go, estimate what they earn after VAT, and answer refund requests. We look at prices and countries only as totals across many people, never next to an account. The history is kept for at most 24 months. All of it is deleted with your account, except the identifier of a subscription that has ended or was refunded (see “How long we keep data and how to delete it”).</p>
<p><strong>Test builds (TestFlight):</strong> the app sends us Apple’s signed record of its installation. We keep whether it is a TestFlight build and, for one, a hash of the installation’s identifier (one per Apple Account and app), so that one test installation counts for one Aurin account in the AI usage limits. It is deleted with your account.</p>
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
<li>to keep the service secure and fix errors.</li>
</ul>
<p>Aurin is not a medical device and does not give medical advice or diagnoses.</p>
<h2>How Google user data is used</h2>
<p>Google user data is used only to provide the user-facing training, recovery and nutrition features of Aurin that you use:</p>
<ul>
<li>We read Google Health data to show and evaluate your activity, health metrics, sleep and nutrition in Aurin.</li>
<li>We write to Google Health only the food and drinks you log in Aurin and, if you allow it, the weight you record in Aurin or Intervals.icu, the workouts you finish in Aurin and, only if you turn it on, your workouts from Wahoo (type, name, time, duration, distance, heart rate and calories).</li>
<li>We transfer Google user data only to provide features you use, and only to: Intervals.icu, if you connect it (a daily wellness copy: sleep, average sleeping heart rate, steps, resting heart rate, heart rate variability, oxygen saturation, respiration, VO2 max and body fat, and, only if you turn it on, the workouts Google Health recorded: type, name, time, duration, distance, heart rate and calories); Apple Health on your iPhone, only if you turn it on (the workouts Google Health recorded: type, time, duration, distance and calories; and, only after its separate consent, the sleep, heart rate (5-minute averages), resting heart rate, oxygen saturation, respiratory rate and steps your watch recorded in Google Health); OpenAI, when you use an AI feature after giving its separate consent (only the part of the data that request needs, such as last night’s sleep and heart rate variability when you ask the coach about today’s training; OpenAI processes it on our behalf, does not use it to train its models and keeps it for up to 30 days to detect abuse); and Cloudflare, which hosts Aurin and stores its database, with GitHub running its weekly backup into Cloudflare’s storage in the EU. Beyond that, only for security purposes, to comply with the law, or as part of a merger, acquisition or sale of the service after your explicit consent.</li>
<li>We do not sell Google user data, do not use or transfer it for advertising, and do not transfer it to advertising platforms, data brokers or information resellers.</li>
<li>Aurin also calculates values from Google user data, such as the readiness score, training load, calorie targets and sleep and recovery trends. These derived and aggregated values are used only for the same features, go to no one beyond the services above, even when aggregated or anonymized, and are deleted together with the raw data.</li>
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
<li><strong>OpenAI</strong> (USA), when you use an AI feature (such as the assistant, recognizing food from a photo, label or description, plan reviews, workout reflections, exercise descriptions or recognizing gym equipment from photos or the gym’s web page), every day for the coach’s short summary on Today, Training and Food, which the coach writes on its own from that screen’s data, and the night after you chat with the coach, for the note of that day and its memory: the data that request needs, such as your message, the photo and related training, sleep, health and nutrition data, including data from a connected Ultrahuman Ring or WHOOP. OpenAI processes it on our behalf under its API data processing terms: it does not use data sent through its API to train its models and keeps it for up to 30 days to detect abuse, unless the law requires it to keep it longer. We do not use your data from any connected service, such as Intervals.icu, to train AI models either.</li>
<li><strong>Cloudflare</strong> runs Aurin, stores its database in Europe and keeps the technical logs.${email ? ' Its Email Service sends the sign-in and confirmation codes and the notices about new passkeys and about your other devices being signed out.' : ''} On the website, Cloudflare Turnstile checks that the waitlist form is sent by a person. For that it reads technical details of your browser and sets no tracking cookies.</li>
<li><strong>Google</strong> (Google Workspace) runs our mailbox ${CONTACT_EMAIL}: the e-mails you write to us, including requests about your rights, and what you write in a problem report from the app, with the screen, technical hints and your account’s e-mail and identifier, never the screenshot or the diagnostics. It also holds our daily operations report, which names accounts only by their identifier. Google processes this on our behalf. We delete these e-mails by hand once your matter is settled, at the latest 12 months after it.</li>
<li><strong>Apple</strong>, if you allow notifications (Settings → Notifications): your iPhone’s notification token and the text of each notification, such as the morning readiness or a note from the coach, which Apple’s push service delivers to your iPhone. With Hide health details on (Settings → Notifications), the morning notification carries no health values at all, only that the morning is in. Turning notifications off or signing out removes the token.</li>
<li><strong>Apple</strong>, when you buy Aurin Pro: the random identifier of your Aurin account that the app adds to the purchase, so the App Store’s records of it reach the right account. Apple handles the purchase under its own privacy policy.</li>
<li><strong>Apple</strong>, when we add you to the testers from the waitlist: your email address, so that TestFlight emails you how to install Aurin. Apple handles it under its own privacy policy.</li>
<li><strong>Apple Weather</strong> (WeatherKit) gets only the place you choose for the weather in your training plan: a place you search for (the search uses Apple Maps), or your location rounded to about 1 km if you allow it. Without that the app shows no weather.</li>
<li><strong>Open-Meteo</strong> (Switzerland) gets the same place instead of Apple Weather, only when Apple Weather is not available to our server. The request comes from our server, so Open-Meteo does not see your IP address.</li>
<li><strong>Open Food Facts</strong> (France) gets the number of a barcode you scan when Aurin’s food catalogue does not know it, and the label of a food we approved for everyone (name, brand, barcode, package size and nutrition values, never who suggested it) when Open Food Facts has no values for it yet; it publishes that label under the ODbL. The requests come from our server, so Open Food Facts does not see your IP address or anything else about you.</li>
<li><strong>GitHub</strong> (GitHub Actions) runs the weekly database backup: it exports Aurin’s databases and passes the copy to Cloudflare’s storage in the EU, where it is deleted after 28 days. The copy exists at GitHub only while the backup runs.</li>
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
<li>Each user sees only their own data. You sign in with ${methods.en}, and your session is a signed cookie that scripts cannot read.</li>
<li>Only the operator has access to the systems that run Aurin, and does not read users’ data except as described above.</li>
</ul>
<h2>How long we keep data and how to delete it</h2>
<ul>
<li>We keep your data while you have an account. An account nobody has signed in to for two years is deleted automatically with all its data.</li>
<li><strong>Disconnecting a service</strong> in Settings stops Aurin from reading from and writing to it and removes the stored access; for Google, Aurin also gives up its access at Google. Data imported so far stays in your account until you delete it or the account.</li>
<li><strong>Pausing health data</strong> in Settings → Privacy &amp; data withdraws your consent to health data and to the AI features. Aurin immediately stops reading, syncing and sending health data (to connected services, the AI features and notifications) and deletes the health data it keeps (for a large account, the rest within minutes): sleep, heart rate, HRV, weight and body measurements, food, workouts and plans, the journal, the cycle, assistant history, the coach’s memory and your problem reports. Your account, sign-in, passkeys, subscription, bought coach messages (how many you have left), settings and connected services (paused, not disconnected) stay. If you turn health data back on, you consent again and Aurin reads your history again from the services that keep it, such as Apple Health and Google Health; what you entered only in Aurin does not come back (your download keeps a copy). Database backups are overwritten within 30 days.</li>
<li><strong>Deleting your account</strong> in Settings → Privacy &amp; data immediately deletes your account and permanently deletes all its data in Aurin, except what the next two points describe (for a large account, the rest within minutes): profile, food, workouts, sleep and health data, connections, passkeys, assistant history and the coach’s memory. The record of your consents is deleted with it. Aurin also gives up its access to your Google Account and clears its copy on the device you use. Database backups are overwritten within 30 days.</li>
<li>So that deleting an account and signing up again does not reset the AI features’ usage limits, we keep after deletion keyed hashes of your e-mail address and of the Apple or Google account you signed in with, together with how much of the limits you used this week and this month. A new account with the same e-mail, Apple or Google account continues from there. This record is deleted once that week and month are over, within at most about five weeks.</li>
<li>So that a refunded or already used purchase cannot be used again in a new account, we keep a hash of the App Store identifier of each pack of coach messages, and the App Store identifier of a subscription that Apple refunded while no account held it, or that had ended or been refunded when its account was deleted. After your account is deleted, neither is linked to you or to an account. A subscription’s identifier is deleted about 13 months after its last record. The hash of a pack has no time limit, because a pack never expires.</li>
<li>To stop using a passkey, delete it from your iPhone or password manager. Deleting your account removes all your passkeys from Aurin.</li>
<li>Data that Aurin copied to Intervals.icu or Google Health stays there; you can delete it in those services.</li>
<li>You can also remove Aurin’s access at any time in your Google Account under <a href="${GOOGLE_CONNECTIONS}">Third-party apps and services</a>. Aurin then can no longer read or write your Google data.</li>
${apple ? '<li>You can stop using Sign in with Apple for Aurin in your Apple ID settings.</li>' : ''}
<li>Technical logs are kept for at most 7 days, and OpenAI keeps AI requests for up to 30 days under its API terms. The coach’s summaries on Today, Training and Food are deleted once they are over 7 days old, and the notes of the coach’s memory once they are about a month old, each time the coach writes a new one; if you stop using Aurin, they go with your account.</li>
<li>An address on the waitlist is deleted once Aurin is out in the App Store, when you delete your Aurin account, or 12 months after you joined, whichever comes first. You can also ask us to remove it sooner at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</li>
</ul>
<p>The <a href="/support">Support</a> page explains step by step how to manage and delete your data.</p>
<h2>Legal bases and your rights</h2>
<p>We process your data to provide the service you asked for (Article 6(1)(b) GDPR). Health data, from Google Health, Apple Health, Intervals.icu, Ultrahuman, WHOOP, Wahoo or entered by you, is processed only with your explicit consent (Article 9(2)(a) GDPR). You give it in the app before you first use it, and we record when and to which version of this text; syncing of your connected services in the background also runs only after it. Sending the data an AI feature needs to OpenAI takes a separate explicit consent (Article 9(2)(a) GDPR): a checkbox of its own when you start, or later in the app (for example “Allow AI” in the coach). Without it Aurin sends nothing to OpenAI and the rest of Aurin keeps working. You withdraw it at any time in Settings → Privacy &amp; data → AI features. Your email on the waitlist is processed at your request, as a step before using Aurin (Article 6(1)(b) GDPR). You withdraw your consent in Settings → Privacy &amp; data → Pause health data, where you can first download all your data; deleting your account withdraws it too. Disconnecting a service stops new data from it. Withdrawing does not affect processing before it. Giving health data is not required by law or by contract. Without your consent Aurin cannot read or keep it, so the parts built on it, such as readiness, sleep and training load, do not work. E-mails about Aurin news rely on our legitimate interest in telling our customers about our own service (Article 6(1)(f) GDPR and § 7(3) of Czech Act No. 480/2004 Coll.); for an account asked later in the app, on your consent (Article 6(1)(a) GDPR). Where the law obliges us to process data, such as keeping the record of your consents to show that you gave them, answering a request about your rights or a lawful request from an authority, we do so to meet that legal obligation (Article 6(1)(c) GDPR). Technical logs, the Turnstile check on the waitlist form, the record of a test build’s installation, the hashes and identifiers of purchases that keep a refunded or already used purchase out of a new account, the history of App Store purchase records and the first download date, and the record that keeps the AI usage limits after an account is deleted rely on our legitimate interest in a secure, fairly used service and in knowing how trials and subscriptions go and what they earn (Article 6(1)(f) GDPR). You can object to this at any time at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>; we then stop unless we have compelling reasons to continue, such as security.</p>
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
<li>Tvoje data používáme jen k funkcím Aurinu, které používáš.</li>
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
<p><strong>Co zadáš v Aurinu:</strong> profil (třeba věk, výška, váha, sporty, cíle a čas na trénink) a profilovou fotku, pokud ji přidáš, jídlo a pití, potraviny, které nejíš (včetně alergií, které jsou údajem o zdraví), a recepty, které si uložíš nebo skryješ, tréninky a jejich hodnocení, poznámky, odpovědi v deníku (třeba alkohol, kofein, sauna nebo jak ti bylo) a konverzace s asistentem. Fotka, kterou pošleš kouči, jde do OpenAI jen s tou jednou zprávou (viz níže) a neukládáme ji; v konverzaci zůstane jen poznámka, že tam fotka byla. Počítáme, kolik zpráv koučovi za týden pošleš, aby služba zůstala férová pro všechny.</p>
<p><strong>Trénink, který sdílíš:</strong> kdokoli s odkazem ho uvidí i s tvým křestním jménem, dokud nesmažeš účet.</p>
<p><strong>Paměť kouče</strong>, jen se souhlasem s AI funkcemi: když kouči řekneš něco trvalejšího, třeba cíl, rozvrh nebo zranění, uloží si to do paměti a použije to i v dalších konverzacích. V noci po dni, kdy jsi s ním mluvil, pošle konverzace toho dne a to, co si pamatuje, do OpenAI (viz níže), aby napsal krátkou poznámku ke dni a uklidil si paměť, a stejně shrne starší část dlouhé konverzace, aby se v ní vyznal. V seznamu konverzací kouče ukazuje Co si kouč pamatuje jeho paměť a poznámky z nedávných chatů; tam je můžeš upravit nebo smazat, nebo vypnout Používat paměť, a kouč pak nic z toho nečte ani nepíše. Co si pamatuje, zůstane, dokud to nesmažeš ty nebo to kouč nezapomene, shrnutí konverzace zmizí s konverzací a poznámky ke dnům uchováváme zhruba měsíc. Výjimkou je dočasný chat (tlačítko s duchem v novém chatu): kouč v něm čte, co už ví, ale nic si z něj neuloží, nenapíše z něj poznámku ani shrnutí a v seznamu konverzací ho neuvidíš; Aurin ho smaže, jakmile ho opustíš, nejpozději další noc, a záloha a OpenAI ho drží jen tak, jak popisujeme níže.</p>
<p><strong>Co nám pošleš z Nastavení → Pomoc:</strong> hlášení problému s tím, co napíšeš, snímkem obrazovky, když ho přidáš, a pokud ji necháš zapnutou, diagnostikou aplikace (verze aplikace a iOS, model iPhonu a Apple Watch, naposledy otevřené obrazovky, propojení a jejich poslední chyby, poslední a nepovedené požadavky, pády a zamrznutí, nikdy tvoje zdravotní data), nebo návrh funkce s verzí aplikace. „Nahlásit tuto odpověď…“ u odpovědi kouče založí stejné hlášení s textem té odpovědi, který před odesláním můžeš upravit. Uchováváme je, abychom ti odpověděli a problém opravili, a v Aurinu se smažou, když pozastavíš zdravotní data nebo smažeš účet. Co napíšeš, nám přijde i e-mailem, bez snímku obrazovky a diagnostiky, a v schránce se maže tak, jak popisuje část Kdo data dostává.</p>
<p><strong>Aurin Pro koupené v aplikaci:</strong> platbu řeší Apple a tvoje platební údaje nikdy nevidíme. S každým nákupem, obnovením, vrácením peněz nebo zrušením nám App Store pošle podepsaný záznam o něm: jeho identifikátory, tarif, kdy začal a kdy se obnoví nebo skončí, jestli se obnovuje a jestli byly peníze vráceny, a náhodný identifikátor tvého účtu Aurin, který aplikace k nákupu přidá. Používáme ho k odemčení Aurin Pro pro tvůj účet. Uchováváme také historii těchto záznamů (co se kdy stalo, třeba začátek nebo zrušení zkušebního období, obnovení, nepovedená platba, žádost o vrácení peněz a jak dopadla, a cenu, měnu a zemi App Store, které Apple u každé platby uvádí, nikdy tvoje platební údaje) a datum, kdy si tento účet Apple Aurin poprvé stáhl, abychom viděli, jak zkušební období a předplatná probíhají, mohli odhadnout, kolik vynášejí po odečtení DPH, a mohli odpovědět na žádosti o vrácení peněz. Ceny a země sledujeme jen jako souhrny za mnoho lidí, nikdy u konkrétního účtu. Historii uchováváme nejvýš 24 měsíců. Všechno se smaže s tvým účtem, kromě identifikátoru předplatného, které už skončilo nebo za které byly vráceny peníze (viz „Jak dlouho data uchováváme a jak je smazat“).</p>
<p><strong>Testovací verze (TestFlight):</strong> aplikace nám pošle Applem podepsaný záznam o své instalaci. Uchováváme, jestli jde o verzi z TestFlightu, a u ní otisk identifikátoru instalace (jeden pro účet Apple a aplikaci), aby se jedna testovací instalace počítala v limitech AI funkcí jen jednomu účtu Aurin. Smaže se s tvým účtem.</p>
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
<li>k zabezpečení služby a opravám chyb.</li>
</ul>
<p>Aurin není zdravotnický prostředek a neposkytuje lékařské rady ani diagnózy.</p>
<h2>Jak používáme data z Googlu</h2>
<p>Data uživatelů z Googlu slouží jen k funkcím Aurinu pro trénink, regeneraci a výživu, které používáš:</p>
<ul>
<li>Data z Google Health čteme, abychom ti v Aurinu ukázali a vyhodnotili aktivitu, zdravotní měření, spánek a výživu.</li>
<li>Do Google Health zapisujeme jen jídlo a pití, které zapíšeš v Aurinu, a když to povolíš, i váhu zapsanou v Aurinu nebo Intervals.icu, tréninky, které v Aurinu dokončíš, a jen když to zapneš, tvoje tréninky z Wahoo (typ, název, čas, délka, vzdálenost, tep a kalorie).</li>
<li>Data z Googlu předáváme jen kvůli funkcím, které používáš, a jen těmto službám: Intervals.icu, když ho připojíš (denní kopie wellness: spánek, průměrný tep ve spánku, kroky, klidový tep, variabilita srdečního tepu, okysličení krve, dechová frekvence, VO₂max a tělesný tuk, a jen když to zapneš, tréninky zaznamenané v Google Health: typ, název, čas, délka, vzdálenost, tep a kalorie); Apple Health v tvém iPhonu, jen když to zapneš (tréninky zaznamenané v Google Health: typ, čas, délka, vzdálenost a kalorie; a jen po samostatném souhlasu i spánek, tep (pětiminutové průměry), klidový tep, okysličení krve, dechová frekvence a kroky, které v Google Health zaznamenaly tvoje hodinky); OpenAI, když použiješ AI funkci a dal jsi k tomu samostatný souhlas (jen tu část dat, kterou daný požadavek potřebuje, třeba poslední spánek a variabilitu tepu, když se kouče ptáš na dnešní trénink; OpenAI je zpracovává naším jménem, nepoužívá je k trénování modelů a uchovává je nejvýš 30 dní kvůli odhalování zneužití); a Cloudflare, který Aurin provozuje a ukládá jeho databázi, přičemž GitHub jednou týdně spouští její zálohu do úložiště Cloudflare v EU. Jinak už jen kvůli bezpečnosti, kvůli povinnosti ze zákona nebo při fúzi, akvizici či prodeji služby, a to po tvém výslovném souhlasu.</li>
<li>Data z Googlu neprodáváme, nepoužíváme ani nepředáváme k reklamě a nepředáváme je reklamním platformám, obchodníkům s daty ani jiným přeprodejcům informací.</li>
<li>Z dat z Googlu Aurin také počítá další hodnoty, třeba připravenost, tréninkovou zátěž, cíle kalorií a trendy spánku a regenerace. Tyto odvozené a souhrnné hodnoty slouží jen ke stejným funkcím, nedostane je nikdo mimo výše uvedené služby, ani souhrnné či anonymizované, a mažou se spolu s původními daty.</li>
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
<li><strong>OpenAI</strong> (USA), když použiješ AI funkci (třeba asistenta, rozpoznání jídla z fotky, etikety nebo popisu, revizi plánu, zhodnocení tréninku, popis cviku nebo rozpoznání vybavení posilovny z fotek nebo webu posilovny), každý den kvůli krátkému shrnutí kouče na Dnes, Tréninku a Jídle, které kouč píše sám z dat dané obrazovky, a v noci po dni, kdy jsi s koučem mluvil, kvůli poznámce k tomu dni a jeho paměti: data, která daný požadavek potřebuje, třeba tvoji zprávu, fotku a související údaje o tréninku, spánku, zdraví a výživě, včetně dat z připojeného prstenu Ultrahuman nebo WHOOPu. OpenAI je zpracovává naším jménem podle svých podmínek zpracování dat přes API: data poslaná přes API nepoužívá k trénování modelů a uchovává je nejvýš 30 dní kvůli odhalování zneužití, pokud mu zákon neukládá uchovat je déle. Ani my tvoje data z žádné připojené služby, třeba z Intervals.icu, nepoužíváme k trénování modelů AI.</li>
<li><strong>Cloudflare</strong> provozuje Aurin, ukládá jeho databázi v Evropě a uchovává technické záznamy.${email ? ' Jeho služba Email Service posílá kódy pro přihlášení a potvrzení a upozornění na nové přístupové klíče a na odhlášení ostatních zařízení.' : ''} Na webu Cloudflare Turnstile ověřuje, že formulář čekací listiny posílá člověk. Čte k tomu technické údaje o prohlížeči a nenastavuje sledovací cookies.</li>
<li><strong>Google</strong> (Google Workspace) provozuje naši schránku ${CONTACT_EMAIL}: e-maily, které nám napíšeš, včetně žádostí o tvoje práva, a co napíšeš v hlášení problému z aplikace, s obrazovkou, technickými údaji a e-mailem a identifikátorem tvého účtu, nikdy snímek obrazovky ani diagnostiku. Chodí do ní i náš denní provozní přehled, který účty uvádí jen identifikátorem. Google je zpracovává naším jménem. Tyto e-maily mažeme ručně, jakmile je tvoje věc vyřízená, nejpozději 12 měsíců poté.</li>
<li><strong>Apple</strong>, když povolíš oznámení (Nastavení → Oznámení): token tvého iPhonu pro oznámení a text každého oznámení, třeba ranní připravenosti nebo zprávy od kouče, které Applova služba pro oznámení doručí do tvého iPhonu. Se zapnutým Skrýt zdravotní údaje (Nastavení → Oznámení) nenese ranní oznámení žádné zdravotní hodnoty, jen zprávu, že je ráno spočítané. Vypnutím oznámení nebo odhlášením se token smaže.</li>
<li><strong>Apple</strong>, když koupíš Aurin Pro: náhodný identifikátor tvého účtu Aurin, který aplikace k nákupu přidá, aby záznamy App Storu o něm došly ke správnému účtu. Apple s nákupem nakládá podle svých zásad ochrany soukromí.</li>
<li><strong>Apple</strong>, když tě z waitlistu přidáme k testerům: tvůj e-mail, aby ti TestFlight poslal, jak Aurin nainstalovat. Apple s ním nakládá podle svých zásad ochrany soukromí.</li>
<li><strong>Apple Weather</strong> (WeatherKit) dostane jen místo, které vybereš pro počasí v plánu tréninků: vyhledané místo (hledání používá Apple Mapy), nebo tvou polohu zaokrouhlenou zhruba na 1 km, pokud ji povolíš. Bez toho aplikace počasí neukazuje.</li>
<li><strong>Open-Meteo</strong> (Švýcarsko) dostane stejné místo namísto Apple Weather, jen když náš server nemá Apple Weather k dispozici. Požadavek posílá náš server, takže Open-Meteo nevidí tvou IP adresu.</li>
<li><strong>Open Food Facts</strong> (Francie) dostane číslo čárového kódu, který naskenuješ a který katalog potravin Aurinu nezná, a etiketu potraviny, kterou jsme schválili pro všechny (název, značku, čárový kód, velikost balení a nutriční hodnoty, nikdy kdo ji navrhl), když k ní Open Food Facts ještě nemá hodnoty; tu etiketu zveřejní pod licencí ODbL. Požadavky posílá náš server, takže Open Food Facts nevidí tvou IP adresu ani nic dalšího o tobě.</li>
<li><strong>GitHub</strong> (GitHub Actions) jednou týdně zálohuje databázi: vyexportuje databáze Aurinu a kopii předá do úložiště Cloudflare v EU, kde se po 28 dnech smaže. Na GitHubu kopie existuje, jen dokud záloha běží.</li>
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
<li>Každý uživatel vidí jen svoje data. Přihlašuješ se ${methods.cs} a tvoje relace je podepsaná cookie, kterou skripty nepřečtou.</li>
<li>K systémům, na kterých Aurin běží, má přístup jen provozovatel a data uživatelů nečte, kromě případů popsaných výše.</li>
</ul>
<h2>Jak dlouho data uchováváme a jak je smazat</h2>
<ul>
<li>Data uchováváme, dokud máš účet. Účet, do kterého se nikdo dva roky nepřihlásil, automaticky smažeme i se všemi daty.</li>
<li><strong>Odpojení služby</strong> v Nastavení zastaví čtení i zápis do ní a smaže uložený přístup; u Googlu se Aurin vzdá přístupu i přímo u Googlu. Data, která se do té doby načetla, zůstanou v tvém účtu, dokud je nesmažeš, nebo nesmažeš účet.</li>
<li><strong>Pozastavení zdravotních dat</strong> v Nastavení → Soukromí a data odvolá tvůj souhlas se zpracováním údajů o zdraví i s AI funkcemi. Aurin okamžitě přestane údaje o zdraví číst, synchronizovat a posílat (do připojených služeb, AI funkcí i oznámení) a smaže ty, které uchovává (u velkého účtu zbytek do několika minut): spánek, tep, HRV, váhu a tělesné míry, jídlo, tréninky a plány, deník, cyklus, historii asistenta, paměť kouče i hlášení problémů. Účet, přihlášení, přístupové klíče, předplatné, koupené zprávy kouči (kolik ti jich zbývá), nastavení a připojené služby (pozastavené, ne odpojené) zůstanou. Když zdravotní data znovu zapneš, dáš nový souhlas a Aurin načte historii znovu ze služeb, které ji uchovávají, jako Apple Health a Google Health; co jsi zadal jen v Aurinu, se nevrátí (kopie ti zůstane ve staženém souboru). Zálohy databáze se přepíšou do 30 dní.</li>
<li><strong>Smazání účtu</strong> v Nastavení → Soukromí a data okamžitě smaže tvůj účet a natrvalo všechna data v Aurinu kromě toho, co popisují další dva body (u velkého účtu zbytek do několika minut): profil, jídla, tréninky, spánek a zdravotní data, připojení služeb, přístupové klíče, historii asistenta i paměť kouče. Smaže se i záznam o tvých souhlasech. Aurin se zároveň vzdá přístupu k tvému účtu Google a smaže svou kopii v zařízení, ve kterém účet mažeš. Zálohy databáze se přepíšou do 30 dní.</li>
<li>Aby smazání účtu a nová registrace nevynulovaly limity používání AI funkcí, ponecháme po smazání otisky tvého e-mailu a účtu Apple nebo Google, přes který ses přihlašoval, vytvořené tajným klíčem, a kolik z limitů jsi využil tento týden a měsíc. Nový účet se stejným e-mailem, účtem Apple nebo Google na to naváže. Tento záznam se smaže, jakmile ten týden i měsíc skončí, nejpozději zhruba do pěti týdnů.</li>
<li>Aby vrácený nebo už využitý nákup nešel použít znovu v novém účtu, uchováváme otisk identifikátoru z App Storu u každého balíčku zpráv kouči a identifikátor předplatného z App Storu, za které Apple vrátil peníze ve chvíli, kdy ho neměl žádný účet, nebo které při smazání účtu už skončilo či za něj byly vráceny peníze. Ani jedno není po smazání účtu spojené s tebou ani s účtem. Identifikátor předplatného smažeme asi 13 měsíců po jeho posledním záznamu. Otisk balíčku nemá časový limit, protože balíček nevyprší.</li>
<li>Přístupový klíč přestaneš používat, když ho smažeš z iPhonu nebo ze správce hesel. Smazáním účtu zmizí z Aurinu všechny tvoje přístupové klíče.</li>
<li>Co Aurin zkopíroval do Intervals.icu nebo Google Health, tam zůstane; smazat to můžeš v těchto službách.</li>
<li>Přístup Aurinu můžeš kdykoli odebrat i ve svém účtu Google v části <a href="${GOOGLE_CONNECTIONS}">Aplikace a služby třetích stran</a>. Aurin pak už tvoje data z Googlu nepřečte ani nezapíše.</li>
${apple ? '<li>Přihlašování přes Apple pro Aurin ukončíš v nastavení svého Apple ID.</li>' : ''}
<li>Technické záznamy se uchovávají nejvýš 7 dní a OpenAI podle svých podmínek API uchovává požadavky AI nejvýš 30 dní. Shrnutí kouče na Dnes, Tréninku a Jídle se smažou, jakmile jsou starší než 7 dní, a poznámky z paměti kouče, jakmile jsou starší než zhruba měsíc, vždy když kouč napíše nové; když Aurin přestaneš používat, zmizí s tvým účtem.</li>
<li>E-mail z waitlistu smažeme, jakmile bude Aurin v App Storu, když smažeš účet v Aurinu, nebo 12 měsíců od zápisu, podle toho, co nastane dřív. O dřívější smazání nás můžeš požádat na <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</li>
</ul>
<p>Na stránce <a href="/support">Podpora</a> najdeš postup krok za krokem, jak data spravovat a smazat.</p>
<h2>Právní základ a tvoje práva</h2>
<p>Data zpracováváme, abychom ti poskytli službu, o kterou stojíš (čl. 6 odst. 1 písm. b) GDPR). Údaje o zdraví, z Google Health, Apple Health, Intervals.icu, Ultrahumanu, WHOOPu, Wahoo i ty, které zadáš sám, zpracováváme jen s tvým výslovným souhlasem (čl. 9 odst. 2 písm. a) GDPR). Dáváš ho v aplikaci před prvním použitím a my zaznamenáme kdy a ke které verzi tohoto textu; synchronizace propojených služeb na pozadí běží až po něm. Posílání dat, která AI funkce potřebuje, do OpenAI vyžaduje samostatný výslovný souhlas (čl. 9 odst. 2 písm. a) GDPR): vlastní zaškrtávací políčko na začátku, nebo později v aplikaci (třeba „Povolit AI“ u kouče). Bez něj Aurin do OpenAI nic neposílá a zbytek Aurinu funguje dál. Odvoláš ho kdykoli v Nastavení → Soukromí a data → AI funkce. E-mail ve waitlistu zpracováváme na tvou žádost jako krok před používáním Aurinu (čl. 6 odst. 1 písm. b) GDPR). Souhlas odvoláš v Nastavení → Soukromí a data → Pozastavit zdravotní data, kde si předtím můžeš stáhnout všechna svoje data; odvoláš ho i smazáním účtu. Odpojením služby zastavíš nová data z ní. Odvoláním nepřestává být zákonné zpracování před ním. Poskytnout údaje o zdraví ti neukládá zákon ani smlouva. Bez tvého souhlasu je ale Aurin nemůže číst ani uchovávat, takže části, které na nich stojí, jako připravenost, spánek a tréninková zátěž, nefungují. E-maily o novinkách Aurinu posíláme na základě oprávněného zájmu informovat své zákazníky o vlastní službě (čl. 6 odst. 1 písm. f) GDPR a § 7 odst. 3 zákona č. 480/2004 Sb.); u účtu, kterého se ptáme později v aplikaci, na základě tvého souhlasu (čl. 6 odst. 1 písm. a) GDPR). Kde nám zpracování ukládá zákon, třeba vést záznam o tvých souhlasech, abychom doložili, že jsi je dal, vyřídit žádost o uplatnění tvých práv nebo zákonnou žádost úřadu, zpracováváme data ke splnění této právní povinnosti (čl. 6 odst. 1 písm. c) GDPR). Technické záznamy, kontrola Turnstile u formuláře waitlistu, záznam o instalaci testovací verze, otisky a identifikátory nákupů, které drží vrácený nebo už využitý nákup mimo nový účet, historie záznamů o nákupech z App Store a datum prvního stažení, a záznam, který drží limity AI funkcí i po smazání účtu, vedeme na základě oprávněného zájmu na bezpečné a férově používané službě a na tom, abychom věděli, jak zkušební období a předplatná probíhají a kolik vynášejí (čl. 6 odst. 1 písm. f) GDPR). Proti tomu můžeš kdykoli vznést námitku na <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>; pak přestaneme, ledaže máme závažné důvody pokračovat, třeba bezpečnost.</p>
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
const TERMS_UPDATED = {cs: '24. listopadu 2026', en: '24 November 2026'};
const TERMS_LAUNCH = {cs: '16. listopadu 2026', en: '16 November 2026'};
const APPLE_EULA = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const APPLE_REFUND = 'https://reportaproblem.apple.com';

export function termsPage(request, {pro = false} = {}) {
  const updated = pro ? TERMS_LAUNCH : TERMS_UPDATED;
  return doc(request, '/terms', {cs: 'Podmínky použití', en: 'Terms of Use'}, {
    en: `<p class="muted">Last updated: ${updated.en}</p>
<p>These terms are the agreement between you and the operator of Aurin when you use the Aurin iPhone app and aurin.health. Aurin is run by ${OPERATOR.en} (“we” below), reachable at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>. By creating an account or using Aurin you agree to them. How we handle your personal data is described in the <a href="/privacy">Privacy Policy</a>.</p>
<h2>What Aurin does</h2>
<ul>
<li>Aurin reads the data you connect (Apple Health, Google Health, Intervals.icu, Ultrahuman Ring, WHOOP, Wahoo), evaluates your recovery and training load, and suggests workouts, training plans and nutrition targets.</li>
<li>Readiness, strain, calories, zones and similar numbers are estimates calculated from your devices’ measurements. They depend on the quality of that data and can be wrong.</li>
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
<li>Your data remains yours. You allow us to store and process it only to run Aurin for you, as the Privacy Policy describes. We do not sell it or use it for advertising.</li>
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
<h2>Price</h2>
<p>${pro ? '' : 'Aurin is currently free, AI features included. After the release, '}Aurin Pro adds Aurin Intelligence (the coach, plan changes in your own words, workout, day and week reviews, food from a photo, words or the web, and gym equipment from a photo or the web), adaptive training plans for races and goals, vitamins and minerals, and your own macros and nutrient targets. Readiness, sleep and strain, cycle tracking, the calorie target and macros, the food and gym log${pro ? ', 5 photos of food a month read by AI' : ''} and a starter plan for every sport stay free.</p>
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
<li>Připravenost, námaha, kalorie, zóny a podobná čísla jsou odhady spočítané z měření tvých zařízení. Závisí na kvalitě těchto dat a můžou být nepřesné.</li>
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
<li>Data zůstávají tvoje. Dovoluješ nám je ukládat a zpracovávat jen proto, abychom ti mohli Aurin provozovat, tak jak to popisují Zásady ochrany soukromí. Neprodáváme je ani je nepoužíváme k reklamě.</li>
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
<h2>Cena</h2>
<p>${pro ? 'Aurin Pro přidává' : 'Aurin je zatím zdarma, včetně AI funkcí. Po vydání přidá Aurin Pro'} funkce Aurin Intelligence (kouče, změny plánu vlastními slovy, hodnocení tréninku, dne a týdne, jídlo z fotky, slov nebo webu a vybavení posilovny z fotky nebo webu), adaptivní tréninkové plány na závody a cíle, vitamíny a minerály a vlastní makra a cíle živin. Připravenost, spánek a zátěž, sledování cyklu, kalorický cíl a makra, zápis jídla a posilovny${pro ? ', 5 fotek jídla měsíčně přečtených AI' : ''} a úvodní plán pro každý sport zůstávají zdarma.</p>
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
const HEALTH_DATA_UPDATED = '22 November 2026';
export function healthDataPage(request) {
  return doc(request, '/health-data', {en: 'Consumer Health Data Privacy Policy'}, {
    en: `<p class="muted">Last updated: ${HEALTH_DATA_UPDATED}</p>
<p>This policy explains how Aurin handles “consumer health data” as defined by Washington’s My Health My Data Act and Nevada’s Senate Bill 370. It adds to our <a href="/privacy">Privacy Policy</a>, which describes everything Aurin does with your data in more detail. Aurin is run by ${OPERATOR.en}, reachable at <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
<h2>Consumer health data we collect</h2>
<ul>
<li>Sleep (duration, stages, times), heart rate, resting heart rate, heart rate variability, breathing rate, blood oxygen, skin or wrist temperature, VO2 max, steps and activity.</li>
<li>Workouts and how they went, training load, readiness and recovery estimates, soreness, pain, illness or injury status you report.</li>
<li>Body measurements: weight, height, body fat, age and sex.</li>
<li>Food, drinks and nutrition targets, including photos of food you choose to send.</li>
<li>Your journal: the entries you tick off (such as sauna, a late meal, alcohol, cannabis, CBD, medication or breathing exercises), your mood and anxiety and, if you turn on the Journal in Apple Health, symptoms, mindful minutes, time in daylight, noise while you sleep and your mood (State of Mind) from Apple Health.</li>
<li>Only if you turn it on with its own consent (Settings → Journal → Sexual activity): whether you had sexual activity on a day, from Apple Health, one value a day. It is kept only in Aurin’s database and its backups, never goes to AI or any connected service, and turning the switch off deletes it.</li>
<li>Only if you turn cycle tracking on: periods, their strength, symptoms, contraception, life stage, hormone therapy and the pills you mark as taken.</li>
<li>What you write to the AI coach and the photos you send it, and the coach’s memory: what it keeps from your chats (such as a goal or an injury) and a short note of each day you chatted, kept for about a month.</li>
<li>What you put in a problem report from Settings → Help, including its screenshot, which can show health data.</li>
</ul>
<h2>Why we collect it</h2>
<p>Only to provide Aurin to you: to estimate your readiness and training load, suggest workouts, plans and nutrition targets, show your history and, when you use them, run the AI features. We do not use it for advertising, do not sell it and do not give it to data brokers.</p>
<h2>Where it comes from</h2>
<p>From you, from your iPhone (Apple Health, with the permissions you give in iOS) and from services you connect: Google Health, Intervals.icu, the Ultrahuman Ring, WHOOP and Wahoo.</p>
<h2>Consent</h2>
<p><strong>To collect it.</strong> We collect and process consumer health data only after you consent in the app, before any of it is synced. Sexual activity and cycle tracking each take a consent of their own when you turn them on (Settings → Journal → Sexual activity, Settings → Cycle).</p>
<p><strong>To share it.</strong> Sharing consumer health data takes a separate consent from the one to collect it, for each recipient, and none is given in advance:</p>
<ul>
<li><strong>OpenAI</strong>, for the AI features, including the coach’s daily summary on Today, Training and Food and the night’s note of your chats for the coach’s memory: a checkbox of its own (“Allow AI”). Your mood, anxiety, cannabis, CBD and medication go to the coach only after a further consent (Settings → Journal → Sensitive items), and your cycle only after “Coach knows my cycle”. Sexual activity never goes to AI.</li>
<li><strong>Intervals.icu</strong>: when you connect it, Aurin first shows what it writes there: the workouts you plan and finish in Aurin and your calorie target, with notes on your nutrition. Connecting it is your consent to that. Your health data (sleep, heart rate, HRV, blood oxygen, breathing, VO2 max, body fat, steps and weight) and your Apple Watch workouts go there only after you also turn on “Also send health data” on that screen, or later in Settings → Data sources → Intervals.icu → Health data.</li>
<li><strong>Wahoo</strong>: when you connect it, Aurin first shows that it sends there only the rides and runs you plan in Aurin, for your ELEMNT and KICKR. Connecting it is your consent to that.</li>
<li><strong>Workouts from other apps:</strong> your Wahoo workouts and your Google Health workouts go to Intervals.icu, Google Health or Apple Health only after you turn that app on under Workouts from other apps on that service’s page in Settings → Data sources and confirm; Aurin records when you did. Turning it off or disconnecting the app stops it, and what had not gone yet does not go.</li>
<li><strong>Google Health</strong>: before you connect it, Aurin shows what it writes there (the food log and, with the permissions you tick on Google’s consent screen, your weight and workouts) and asks for your consent.</li>
<li><strong>Apple Health</strong> stays on your iPhone: Aurin writes to it only the types you turn on and iOS asks you about each one.</li>
</ul>
<p>You withdraw a consent by turning it off where you gave it; from then on Aurin no longer shares that data. Settings → Privacy &amp; data → Pause health data withdraws them all at once and deletes your health data. Turning off the AI features in <strong>Settings → Privacy &amp; data → AI features</strong> stops everything going to OpenAI, and Aurin keeps working without it.</p>
<h2>Who receives it</h2>
<ul>
<li><strong>Processors acting on our behalf:</strong> Cloudflare, which hosts Aurin and its database, OpenAI, which processes the data an AI feature needs when you use one and does not use it to train its models, Apple, whose push service delivers the notifications you allow (such as the morning readiness) and GitHub, which runs the weekly database backup and passes it to Cloudflare’s storage in the EU.</li>
<li><strong>Services you ask us to send data to:</strong> Intervals.icu, Wahoo, Google Health and Apple Health, only if you connect them and give the consent above, and only what the <a href="/privacy">Privacy Policy</a> lists for each.</li>
<li><strong>Authorities</strong>, only when the law requires it.</li>
</ul>
<p>We have no affiliates that receive consumer health data, and we do not sell consumer health data.</p>
<h2>Your rights</h2>
<ul>
<li><strong>Know and access:</strong> confirm whether we collect, share or sell your consumer health data, see a list of the third parties we share it with, and download a copy of all your data in <strong>Settings → Privacy &amp; data → Download my data</strong>.</li>
<li><strong>Withdraw consent:</strong> turn off the AI features, the sensitive journal items, sexual activity, cycle tracking or health data for Intervals.icu in the app, disconnect a service in <strong>Settings → Data sources</strong>, or withdraw consent entirely in <strong>Settings → Privacy &amp; data → Pause health data</strong> (your health data is deleted and your account stays) or by deleting your account.</li>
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
const PUBLIC_PAGES = ['/', '/support', '/privacy', '/terms', '/health-data', '/cs/privacy', '/cs/terms'];

export function robotsTxt(request) {
  const {origin} = pageLang(request);
  return new Response(`User-agent: *\nDisallow: /app/\nDisallow: /auth/\nDisallow: /oauth/\nDisallow: /t/\n\nSitemap: ${origin}/sitemap.xml\n`,
    {headers: {'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600'}});
}

export function sitemapXml(request) {
  const {origin} = pageLang(request);
  const urls = PUBLIC_PAGES.map(path => `<url><loc>${origin}${path.replace('&', '&amp;')}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
    {headers: {'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600'}});
}
