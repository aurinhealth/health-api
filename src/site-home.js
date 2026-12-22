// The homepage "one day with Aurin" (approved 22 December 2026, `web-home` in aurin-domov design/schvalene.md):
// the sample Thursday from waking up to bedtime. The landscape is drawn from that day's data and moves with the
// scroll, the phones stand still and only the app inside them runs (Apple's marketing guidelines).
// The look and the motion are in public/site/home/, the words in site-home-copy.js. Without JavaScript or with
// reduced motion the page is complete and still.
import {homeCopy} from './site-home-copy.js';
import {overviewCopy} from './site-overview-copy.js';

// Goes up with every change of home.css or home.js, so a browser never mixes an old one with a new page.
const VERSION = 5;
export const HOME_SCRIPT = `/site/home/home.js?v=${VERSION}`;
export const HOME_STYLES = `/site/home/home.css?v=${VERSION}`;
// The rest between two sets, one screen every ten seconds.
export const REST_SCREENS = Array.from({length: 9}, (_, i) => `training-rest-${i}`);

const SLASH = ' &nbsp; / &nbsp; ';
const STATUS_BAR = '<div class="sb" aria-hidden="true"><span>9:41</span><svg viewBox="0 0 64 14"><rect x="0" y="9" width="3.5" height="5" rx="1"/><rect x="5.5" y="6" width="3.5" height="8" rx="1"/><rect x="11" y="3" width="3.5" height="11" rx="1"/><rect x="16.5" y="0" width="3.5" height="14" rx="1"/><path d="M33 3.2a11 11 0 0 1 8 3.3l-1.5 1.5a9 9 0 0 0-13 0L25 6.5a11 11 0 0 1 8-3.3Zm0 4a7 7 0 0 1 5 2.1L36.6 11a5 5 0 0 0-7.2 0L28 9.3a7 7 0 0 1 5-2.1Zm0 4 1.8 1.8L33 14.8l-1.8-1.8Z"/><rect x="45" y="1.5" width="16" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".5"/><rect x="46.8" y="3.3" width="12.4" height="7.4" rx="1.6"/><rect x="62" y="5" width="1.6" height="4" rx=".8" opacity=".5"/></svg></div>';

// The alarm's dial: 24 hours, midnight on top.
const at = (r, turn) => [360 + r * Math.sin(turn * 2 * Math.PI), 360 - r * Math.cos(turn * 2 * Math.PI)].map(n => n.toFixed(2)).join(' ');
const ticks = Array.from({length: 144}, (_, i) => `M${at(307, i / 144)}L${at(i % 6 ? 301 : 292, i / 144)}`).join('');
const hour = (h, cs) => cs ? h : `${h % 12 || 12}${h % 6 ? '' : h < 12 ? ' AM' : ' PM'}`;
const hours = cs => Array.from({length: 24}, (_, h) => {
  const [x, y] = at(260, h / 24).split(' ');
  return `<text x="${x}" y="${y}">${hour(h, cs)}</text>`;
}).join('');

// `head` is the shared <head> content and `footer` the shared footer (site-pages.js).
export function homeHtml({lang, store, storeUrl, head, footer, mark, devices}) {
  const cs = lang === 'cs', t = homeCopy[lang], shared = overviewCopy[lang];
  const shots = cs ? '/site/home/app/cs' : '/site/home/app';
  // The bedtime planner is dark in both looks.
  const image = (name, dark = name + '-dark', extra = '') =>
    `<picture${extra}><source media="(prefers-color-scheme:dark)" srcset="${shots}/${dark}.webp"><img src="${shots}/${name}.webp" alt="" width="600" height="1220" decoding="async"${name === 'today' ? ' fetchpriority="high"' : ' loading="lazy"'}></picture>`;
  const screen = (id, name, {alt = false, dark, inside = '', picture} = {}) =>
    `<div class="scr${alt ? ' alt' : ''}" id="${id}-screen" style="--s:url(${shots}/${name}.webp);--sd:url(${shots}/${dark || name + '-dark'}.webp)">${STATUS_BAR}<div class="capture">${picture || image(name, dark)}${inside}</div></div>`;
  const phone = (label, screens) => `<div class="seat"><div class="phone" role="img" aria-label="${label}">${screens}</div></div>`;
  const scene = (id, cls, length, body) => `<section id="${id}" class="${cls}" style="--n:${length}"><div class="stage"><div class="layout">\n${body}\n</div></div></section>`;
  const direct = label => store ? `<a class="button" href="#download">${label}</a><noscript><a class="button direct" href="${storeUrl}">${label}</a></noscript>` : `<a class="button" href="#how">${t.see}</a>`;
  const i = names => names.split(' ').map(c => `<i class="${c}"></i>`).join('');
  // A computer has room for the app's numbers beside the phone; a phone's visitor reads them on the screen itself.
  const figures = (cls, rows) => `<dl class="side ${cls}">${rows.map(([name, value, note]) => `<div><dt>${name}</dt><dd>${value.replace(/ /g, '&nbsp;')}${note ? `<small>${note}</small>` : ''}</dd></div>`).join('')}</dl>`;
  const sport = {ride: 0, run: 1, swim: 2, gym: 3};
  const calendar = `<div class="side plan"><p>${t.desk.done}</p><ol class="days" role="list">${t.desk.week.map(([day, ...list], n) => `<li${n === 3 ? ' class="now"' : ''}><h3>${day}</h3>${list
    .map(([kind, name, time, minutes], k) => `<div class="${kind}${n < 3 || (n === 3 && !k) ? ' done' : ''}" style="--m:${minutes}"><b>${t.sports[sport[kind]]}</b><span>${name}</span><small>${time.replace(/ /g, '&nbsp;')}</small></div>`).join('')}</li>`).join('')}</ol></div>`;
  const states = t.muscles.legend.map((state, n) => `<div><dt>${state}</dt><dd>${t.words.muscles.filter((m, k) => n === (k < 3 ? 0 : k === 3 ? 1 : 2))
    .map(([name]) => name).filter((name, k) => n < 2 || [2, 3, 6, 9, 12].includes(k)).join('<br>')}</dd></div>`).join('');
  const faq = shared.faq.map(([q, a], n) => [q, n ? a : t.watch]);

  return `<!doctype html>
<html lang="${lang}">
<head>
${head}
<link rel="stylesheet" href="${HOME_STYLES}">
<noscript><style>
.interactive,.clock input{display:none}
.fact:first-child canvas{background:url(/site/home/fact0.webp) center/cover}
.fact:last-child canvas{background:url(/site/home/fact1.webp) center/cover}
@media(max-width:760px){a.button[href="#download"]{display:none!important}.button.direct{display:inline-flex!important}}
</style></noscript>
</head>
<body id="top">
<a class="skip" href="#main">${cs ? 'Přejít na obsah' : 'Skip to content'}</a>
<canvas id="sky" aria-hidden="true"></canvas><div id="grain" aria-hidden="true"></div>
<header class="wrap"><a class="logo" href="#top">${mark}<span translate="no">Aurin</span></a>
<nav aria-label="${cs ? 'Hlavní navigace' : 'Main'}"><a href="#how">${t.nav[0]}</a><a href="#devices">${t.nav[1]}</a><a href="#faq">${t.nav[2]}</a><a href="${cs ? '/' : '/cs/'}" lang="${cs ? 'en' : 'cs'}" hreflang="${cs ? 'en' : 'cs'}">${cs ? 'English' : 'Česky'}</a>${direct(t.get)}</nav>
</header>
<main id="main" tabindex="-1"><div id="download"></div><div id="how"></div>
${scene('today', 'scene', 1.84, `<div class="intro"><h1>${t.heading}</h1>
<p>${t.lead}</p>
<div class="sports">${t.sports.join(SLASH)}</div>
<div class="download">${store ? `<a href="${storeUrl}"><img width="168" height="56" src="/site/badges/app-store-black.svg" alt="${cs ? 'Stáhnout v App Storu' : 'Download on the App Store'}"></a><img class="qr" src="/site/qr-app-store.svg" alt="${t.qr}" width="116" height="116">` : `<span class="soon">${cs ? 'Brzy v App Storu' : 'Coming soon to the App Store'}</span>`}</div>
</div>
<div class="morning"><b>${t.morning.kick.join(SLASH)}</b><h2>${t.morning.title}</h2>
<p>${t.morning.text}</p><p class="explain">${t.morning.more}</p></div>
${figures('now-facts', t.desk.today)}${figures('night-facts', t.desk.sleep)}
${phone(t.phones.today, screen('today', 'today', {inside: '<span class="score"></span>' + i('ring ring ring write touch')}) + screen('sleep', 'sleep', {alt: true, inside: i('arc plot')}))}`)}

${scene('ridge', 'scene wide', 1.35, `<div><b>${t.night.kick}</b><h2>${t.night.title}</h2>
<div class="levels">${t.night.levels.map(l => `<span>${l}</span>`).join('')}</div><p>${t.night.text}</p></div>${figures('row', t.desk.stages)}`)}

${scene('week', 'scene', 1.35, `<div><b>${t.week.kick}</b><h2>${t.week.title}</h2><p>${t.week.text}</p></div>
${calendar}
${phone(t.phones.week, screen('week-plan', 'week-plan'))}`)}

${scene('run', 'scene wide', 1.46, `<div><b>${t.run.kick.join(SLASH)}</b><h2><span>${t.run.km}</span> <em>km</em></h2><p>${t.run.facts.join(SLASH)}</p></div>${figures('row', t.desk.run)}`)}

${scene('food', 'scene', 1.35, `<div><b>${t.food.kick}</b><h2>${t.food.title}</h2><p>${t.food.text}</p><p class="more">${t.food.more}</p></div>
${figures('row', t.desk.food)}
<div class="sum"><b>${t.food.sum[0]}</b>${t.food.sum.slice(1, 4).map(([name, kcal]) => `<div>${name} <span>${kcal}</span></div>`).join('')}<strong>${t.food.sum[4]}</strong></div>
${phone(t.phones.food, screen('food-day', 'food-day', {inside: '<span class="kcal"></span>' + i('tally earned planned bar-run bar-gym')}))}`)}

${scene('muscles', 'cut scene wide', 1.65, `<div class="copy"><b>${t.muscles.kick}</b><h2>${t.muscles.title}</h2><p>${t.muscles.text}</p>
<div class="legend">${t.muscles.legend.map(l => `<span>${l}</span>`).join('')}</div></div>
<figure><div class="fig"><img loading="lazy" src="/site/home/muscles/f00.webp" width="640" height="1000" style="height:auto" alt="${t.muscles.alt}"><canvas aria-hidden="true"></canvas></div>
<figcaption hidden><button type="button" aria-label="${t.muscles.left}">←</button> ${t.muscles.hint} <button type="button" aria-label="${t.muscles.right}">→</button><output></output></figcaption></figure>
<dl class="side states">${states}</dl>`)}

${scene('coach', 'cut scene wide', 1.67, `<div><b>${t.coach.kick}</b><div class="axis">
<div class="fact"><canvas aria-hidden="true"></canvas><span>${t.coach.facts[0]}</span></div>
<div class="orbit"><i></i><i></i></div>
<div class="fact"><canvas aria-hidden="true"></canvas><span>${t.coach.facts[1]}</span></div></div>
<h2>${t.coach.advice[0].map(w => `<span>${w}</span>`).join(' ')} <em>${t.coach.advice[1].map(w => `<span>${w}</span>`).join(' ')}</em></h2><small>${t.coach.small}</small></div>`)}

${scene('training', 'scene', 2, `<div><b>${t.gym.kick.join(SLASH)}</b><h2>${t.gym.title}</h2><p>${t.gym.text}</p><p>${t.gym.facts.join(SLASH)}</p></div>
<div class="side sets"><b>${t.desk.gymTitle}</b>${figures('', t.desk.gym)}</div>
${phone(t.phones.gym, screen('gym-day', 'gym-day', {inside: i('touch')}) + screen('training-set', 'training-set', {alt: true, inside: i('touch')})
    + screen('training-rest', REST_SCREENS[0], {alt: true, picture: `<div class="rests">${REST_SCREENS.map((name, n) => image(name)
      .replace('<img ', `<img class="${n ? '' : 'on'}" `)).join('')}</div>`}) + screen('training-set-2', 'training-set-2', {alt: true}))}`)}

${scene('health', 'scene night', 1.2, `<div><b>${t.bed.kick.join(SLASH)}</b><h2>${t.bed.title}</h2><p>${t.bed.text}</p></div>
${figures('row', t.desk.bed)}
${phone(t.phones.bed, screen('bedtime', 'bedtime-dark', {dark: 'bedtime-dark', inside: i('track luna')}))}`)}

${scene('alarm', 'scene night', 1, `<div><h2>${t.alarm.title}</h2><p><span class="interactive">${t.alarm.drag}</span> ${t.alarm.text}</p></div>
<div class="clock"><input disabled aria-label="${t.alarm.label}" type="range" min="0" max="72" value="39" aria-valuetext="${t.alarm.times[0]}"><svg viewBox="0 0 720 720" aria-hidden="true">
<defs><linearGradient id="arc" x1="0%" y1="0%" x2="95%" y2="65%"><stop stop-color="#ffb452"/><stop offset=".46" stop-color="#f8df99"/><stop offset="1" stop-color="#80ebba"/></linearGradient></defs>
<circle cx="360" cy="360" r="329" fill="none" stroke="#bfd7d72f" stroke-width="26"/><path d="${ticks}" stroke="#dbefe6aa" stroke-width="2"/>
<g fill="#e1eee9" text-anchor="middle" dominant-baseline="central">${hours(cs)}</g>
<path class="sleepArc" fill="none" stroke="url(#arc)" stroke-width="27" stroke-linecap="round" d="M208.08 68.17A329 329 0 0 1 671.54 465.75"/>
<g class="lunar" transform="translate(208.08 68.17)"><circle r="26" fill="#192b3a"/><path d="M-1 -15A15 15 0 1 0 14 6Q-5 8 -1 -15" fill="#ffefc2"/></g>
<g class="solar" transform="translate(671.54 465.75)"><circle r="23" fill="#ffdf91" stroke="#fff4cc" stroke-width="4"/></g>
<circle class="handle" cx="360" cy="360" r="329" stroke="transparent" stroke-width="54" fill="none" vector-effect="non-scaling-stroke" pointer-events="stroke"/></svg>${t.alarm.names.map((name, n) => `<b>${name}</b><output>${t.alarm.times[n]}</output>`).join('')}</div>`)}

${scene('horizon', 'scene wide night', 1.22, `<div><b>${t.line.kick}</b><h2>${t.line.title}</h2></div><div class="key">${t.line.key.map(([a, b]) => `<span>${a}<br>${b}</span>`).join('')}</div>`)}

<div class="paper"><div class="wrap">
<section id="devices"><h2>${shared.devices}</h2><p>${shared.night}</p>
<div class="watches">${devices.map(([name, via]) => `<div><b>${name}</b>${via}</div>`).join('')}</div>
<p>${t.send}</p></section>

<section class="info" id="privacy"><div><h2>${shared.privacy}</h2><a class="link" href="${cs ? '/cs/privacy' : '/privacy'}">${cs ? 'Zásady ochrany soukromí' : 'Privacy policy'}</a></div>
<div class="promises">${shared.promises.map(([h, p]) => `<div><h3>${h}</h3><p>${p}</p></div>`).join('')}</div></section>

<section class="info" id="faq"><h2>${cs ? 'Časté otázky' : 'Common questions'}</h2><div>
${faq.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('\n')}</div></section>
</div></div>

${scene('end', 'scene wide', 1, `<div class="wrap"><h2>${shared.end.replace(' class="g"', '')}</h2><p>${shared.endText}</p>${direct(t.getIphone)}</div>`)}
</main>
${footer}
<script type="application/json" id="words">${JSON.stringify(t.words).replace(/</g, '\\u003c')}</script>
<script src="${HOME_SCRIPT}"></script>
</body></html>`;
}
