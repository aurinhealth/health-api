// The homepage (approved 23 December 2026, `web-home` in aurin-domov design/schvalene.md): the app shown as a product,
// one chapter after another, on its sample Thursday. The phones stand still, nothing enters or leaves their screens
// (Apple's marketing guidelines), and every screen is the app's own.
// The look and the motion are in public/site/home/, the words in site-home-copy.js, the pictures come from
// scripts/site-home-pictures.py. It has one look for light and dark mode. Without JavaScript the page is complete and still.
import {homeCopy} from './site-home-copy.js';
import {overviewCopy} from './site-overview-copy.js';

// Goes up with every change of home.css, home.js or a picture, so a browser never mixes an old one with a new page.
const VERSION = 10;
export const HOME_SCRIPT = `/site/home/home.js?v=${VERSION}`;
export const HOME_STYLES = `/site/home/home.css?v=${VERSION}`;

const SPORTS = ['ride', 'run', 'swim', 'gym'];
// The sample week, Monday 5 to Sunday 11 October; Friday is free until the visitor confirms the coach's ride.
const WEEK = [['gym'], ['ride'], ['run'], ['run', 'gym'], [], ['run'], ['swim']];
// The night on the app's sleep chart, 0 at 11:33 PM and 912 at 7:02 AM: Awake, REM, Light, Deep.
const NIGHT = [[150, 156, 577, 590, 812, 823, 906, 912], [126, 150, 321, 362, 532, 577, 752, 812, 886, 906],
  [0, 24, 81, 126, 156, 203, 264, 321, 362, 427, 463, 532, 589, 670, 685, 752, 823, 886], [24, 81, 203, 264, 427, 463, 670, 685]];
// The coach's chat, message by message: where each starts and ends on the screen, in per cent of its height.
const CHAT = {en: [[14.2, 20.4], [21.2, 25.3], [25.9, 41], [41.8, 47.5], [49.1, 57.3], [57.5, 74.3], [74.3, 83.2]],
  cs: [[14.2, 22.2], [23.6, 27.8], [28.4, 40.4], [41.5, 47.2], [48.7, 57.1], [57.3, 74], [74, 83]]};

// Where the coach's question and answer lie in the app's chat, in points of its 1206 wide screen (scripts/site-home-reel.py).
const TALK = {en: {by: 508, old: 1703, q: 1565, a: 1740, ph: [212, 443], type: 669, lines: [[.362, 1136], [.529, 929], [.686, 281]]},
  cs: {by: 508, old: 1703, q: 1565, a: 1736, ph: [212, 272], type: 442, lines: [[.366, 924], [.529, 1147], [.671, 394]]}};

const icon = sport => `<i class="ico ${sport}"></i>`;

// `head` is the shared <head> content and `footer` the shared footer (site-pages.js).
export function homeHtml({lang, store, storeUrl, head, footer, mark, devices}) {
  const cs = lang === 'cs', t = homeCopy[lang], shared = overviewCopy[lang];
  const shot = name => `/site/home/app/${cs ? 'cs/' : ''}${name}.webp?v=${VERSION}`;
  const image = (name, alt = '', extra = 'loading="lazy" decoding="async"') => `<img src="${shot(name)}" alt="${alt}" width="900" height="1957" ${extra}>`;
  const phone = (cls, screens, buttons = '') => `<div class="phone ${cls}"><div class="screen">${screens}</div>${buttons}</div>`;
  const head2 = ({title, text}) => `<h2>${title}</h2>\n<p>${text}</p>`;
  const qr = `<img class="qr" src="/site/qr-app-store.svg" alt="${t.qr}" width="116" height="116">`;
  const soon = `<span class="soon">${cs ? 'Brzy v App Storu' : 'Coming soon to the App Store'}</span>`;
  const day = (list, n) => {
    const name = t.week.days[n], date = n + 5;
    if (n === 3) return `<li class="day th" data-s="run gym"><div><span>${t.week.today}</span><b>${date}</b></div><div class="cards">
${['run', 'gym'].map(s => `<div class="card ${s}">${icon(s)}<div><h3>${t.week[s][0]}</h3>${t.week[s][1]}</div><strong>${t.week[s][2]}<small>min</small></strong></div>`).join('\n')}
<div class="card why">${t.week.why}</div></div></li>`;
    const [sport] = list;
    return `<li class="day ${sport || 'open'}" data-s="${sport || ''}"><span>${name}</span><b>${date}</b>${sport ? icon(sport) : ''}<em>${!sport ? t.week.free : n === 5 ? t.week.long : t.sports[sport]}</em></li>`;
  };
  const stage = ([name, time], n) => `<div class="stage s${n}"><span>${name}</span><div class="trk">${NIGHT[n].map((x, k, all) => k % 2 ? '' :
    `<i data-x="${(x / 912).toFixed(4)}" data-to="${(all[k + 1] / 912).toFixed(4)}" style="left:${(x / 9.12).toFixed(2)}%;width:${((all[k + 1] - x) / 9.12).toFixed(2)}%"></i>`).join('')}</div><b>${time}</b></div>`;
  const faq = shared.faq.map(([q, a], n) => [q, n ? a : t.watch]);

  // Apple's badge has no Czech artwork here, so the Czech page has a button, as the former overview did.
  return `<!doctype html>
<html lang="${lang}">
<head>
${head}
<link rel="stylesheet" href="${HOME_STYLES}">
<noscript><link rel="stylesheet" href="/site/home/still.css?v=${VERSION}"></noscript>
</head>
<body id="top">
<a class="skip" href="#main">${cs ? 'Přejít na obsah' : 'Skip to content'}</a>
<header class="bar"><a class="logo" href="#top">${mark}<span translate="no">Aurin</span></a>
<nav aria-label="${cs ? 'Hlavní navigace' : 'Main'}">${['week', 'muscles', 'coach', 'training', 'health'].map((id, n) => `<a href="#${id}">${t.nav[n]}</a>`).join('')}</nav>
<div><a href="${cs ? '/' : '/cs/'}" lang="${cs ? 'en' : 'cs'}" hreflang="${cs ? 'en' : 'cs'}">${cs ? 'English' : 'Česky'}</a>${store ? `<a class="pill" href="#get">${t.get}</a>` : ''}</div>
</header>
<main id="main" tabindex="-1">
<section id="today" class="pin" style="--len:260"><div class="scene">
<div class="aura"></div><div class="horizon"></div>
<div class="intro"><h1>${t.heading}</h1>
<p>${t.lead}</p>
<div class="first">${store ? `${qr}${cs ? `<a class="pill" href="${storeUrl}">Stáhnout v&nbsp;App Storu</a>` : `<a href="${storeUrl}"><img width="168" height="56" src="/site/badges/app-store-black.svg" alt="Download on the App Store"></a>`}` : soon}</div></div>
<div class="dial"><canvas class="base" width="1600" height="1600" aria-hidden="true"></canvas><canvas class="lit" width="1600" height="1600" aria-hidden="true"></canvas>
<div class="reading"><span>${t.readiness[0]}</span><b class="score">${t.readiness[1]}</b><em>${t.readiness[2]}</em><small>${t.readiness[3]}</small></div></div>
<div class="glow" aria-hidden="true"></div><canvas class="clock" aria-hidden="true"></canvas>
${phone('', image('today', t.phones.today, 'fetchpriority="high"'))}
${t.hours.map(([, time, half, title, text]) => `<div class="hour"><b>${time}<small>${half}</small></b><h2>${title}</h2><p>${text}</p></div>`).join('\n')}
<button type="button" class="halt" aria-pressed="false" aria-label="${t.halt}"></button>
<p class="note"><span>${t.note} ${t.coach.pro}</span></p>
</div></section>

<section id="week"><div class="head">${head2(t.week)}</div>
<ol class="days" role="list">${WEEK.map(day).join('\n')}</ol>
<div class="tabs" role="group" aria-label="${t.week.show}">${SPORTS.map(s => `<button type="button" data-s="${s}" aria-pressed="false">${t.sports[s]}</button>`).join('')}</div></section>

<section id="muscles"><div class="mwords">${head2(t.muscles)}</div>
<div class="fig"><div class="floor"></div><img src="/site/home/figure/still.webp?v=${VERSION}" alt="${t.muscles.alt}" width="640" height="1000" loading="lazy" draggable="false"><canvas width="768" height="1200" aria-hidden="true"></canvas><span class="tip" aria-hidden="true"></span>
<div class="keys" role="group" aria-label="${t.muscles.pick}"></div></div>
<div class="panel"><div class="week5" role="group" aria-label="${t.muscles.choose}"></div><div class="body2"></div><p class="hear" aria-live="polite"></p></div>
<p class="mfine">${t.muscles.note}</p></section>

<section id="coach"><div class="orb"></div>
${phone('', image('coach', t.phones.coach), `<button type="button" aria-label="${t.coach.confirm}"></button><button type="button" aria-label="${t.coach.no}"></button>`)}
<div class="words">${head2(t.coach)}
<div class="result"><div class="answer">${t.words.coach[0]}</div><div class="mini" aria-hidden="true">${WEEK.map((list, n) => `<div class="${list[0] || 'open'}"><span>${t.week.days[n]}</span>${list[0] ? icon(list[0]) : ''}</div>`).join('')}</div>
<small>${t.coach.pro}</small></div></div></section>

<section id="training"><div class="words">${head2(t.gym)}
<div class="cue">${t.words.gym[0]}</div><button type="button" class="again">${t.gym.again}</button></div>
${phone('plan', image('gym-day', t.phones.plan))}
${phone('live', `${image('training-set', t.phones.set)}<div class="pause" style="--clock:url(${shot('rest-clock')});--chip:url(${shot('rest-chip')})">${image('rest')}<i class="line"></i><i class="chip"></i><i class="fill"></i><i class="clock"></i></div>${image('training-set-2')}`, `<button type="button" class="done" aria-label="${t.gym.done}"></button>`)}</section>

<section id="health">${phone('', image('sleep', t.phones.sleep))}
<div class="head">${head2(t.sleep)}</div>
<div class="plot" tabindex="0" role="slider" aria-label="${t.sleep.read}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-valuetext="${t.sleep.stages.map(s => s.join(' ')).join(', ')}">${t.sleep.stages.map(stage).join('')}<div class="cursor"><b></b></div><div class="times"><span>${t.sleep.from}</span><span>${t.sleep.to}</span></div></div>
<div class="alarm"><div><span>${t.sleep.alarm[0]}</span><b id="wake">${t.sleep.alarm[1]}</b></div>
<label><input type="range" min="300" max="540" value="435" step="1" aria-label="${t.sleep.label}" aria-valuetext="${t.sleep.alarm[1]}"><span>${t.sleep.need}</span></label>
<div><span>${t.sleep.bed[0]}</span><b id="bed">${t.sleep.bed[1]}</b></div></div></section>

<section id="food"><div class="words">${head2(t.food)}</div>
<div class="target"><b class="sum">${t.food.sum}</b><small>${t.food.unit}</small><div class="stack"><i style="width:86.8%"></i><i style="width:7.5%"></i><i style="width:5.7%"></i></div>
${t.food.parts.map(([name, kcal]) => `<div class="part"><span>${name}</span><b>${kcal}</b></div>`).join('')}</div>
${phone('', image('food-day', t.phones.food))}</section>

<section id="age"><div class="blob"><canvas width="1000" height="1000" aria-hidden="true"></canvas><div class="years"><b>${t.age.number}</b><span>${t.age.label}</span></div></div>
<div class="words">${head2(t.age)}</div>
${phone('', image('health', t.phones.age))}</section>

<div class="paper"><div class="wrap">
<section id="devices"><h2>${shared.devices}</h2><p>${shared.night}</p>
<div class="watches">${devices.map(([name, via]) => `<div><b>${name}</b>${via}</div>`).join('')}</div>
<p>${t.send}</p></section>
<section class="info" id="privacy"><div><h2>${shared.privacy}</h2><a class="link" href="${cs ? '/cs/privacy' : '/privacy'}">${cs ? 'Zásady ochrany soukromí' : 'Privacy policy'}</a></div>
<div class="promises">${shared.promises.map(([h, p]) => `<div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div></section>
<section class="info" id="faq"><h2>${cs ? 'Časté otázky' : 'Common questions'}</h2><div>
${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('\n')}</div></section>
</div></div>

<section id="get"><div class="horizon"></div><h2>${t.end.title}</h2>
${store ? `<div class="store">${qr}<div><p>${t.end.scan}</p><a class="pill" href="${storeUrl}">${t.end.open}</a></div></div>` : soon}</section>
</main>
${footer}
<script type="application/json" id="words">${JSON.stringify({...t.words, muscles: t.muscles.app, chat: CHAT[lang], empty: shot('coach-empty'), full: shot('coach'), ride: t.sports.ride, reel: `/site/home/reel/${cs ? 'cs/' : ''}`, long: !cs, talk: TALK[lang], v: VERSION, hours: t.hours.map(h => h[0])}).replace(/</g, '\\u003c')}</script>
<script src="${HOME_SCRIPT}"></script>
</body></html>`;
}
