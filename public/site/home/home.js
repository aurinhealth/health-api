// The homepage's motion (src/site-home.js, looks in home.css). The page is complete without it; the words come from #words.
(() => {
'use strict'
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)]
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const now = () => performance.now()
const words = JSON.parse($('#words').textContent)
const clamp = (x,a=0,b=1) => Math.max(a,Math.min(b,x))
const ease = x => { x = clamp(x); return x*x*(3-2*x) }
const out = x => 1-(1-clamp(x))**3
const mix = (a,b,t) => a+(b-a)*t

/* One loop drives everything that depends on time. A chapter starts when it is on screen and is ready again after it leaves. */
const acts = []
function act(el,seconds,draw) {
  const a = {el,seconds,draw,start:null,done:false}
  acts.push(a); draw(still ? seconds : 0); a.finish = () => { a.start = now()-seconds*1000 }
  if(!still) new IntersectionObserver(es => {
    const e = es.at(-1)
    if(!e.isIntersecting) { a.start = null; a.done = false; draw(0) }
    else if(a.start===null && e.intersectionRect.height>=.45*Math.min(e.boundingClientRect.height,innerHeight)) a.start = now()
  },{threshold:[0,.1,.2,.3,.45]}).observe(el)
  return a
}
const always = []
function tick() {
  for(const a of acts) if(a.start!==null && !a.done) { const t = Math.min(a.seconds,(now()-a.start)/1000); a.draw(t); a.done = t>=a.seconds }
  for(const f of always) f(now()/1000)
  requestAnimationFrame(tick)
}

/* 1. The light dial, then the real Today screen inside it. */
function paintDial() {
  const start = .24*Math.PI, count = 200, end = 156
  const spokes = (g,width,paint,a,b) => {
    g.beginPath()
    for(let i=a;i<b;i++) { const q = (i+.5)*Math.PI*2/count; g.moveTo(449*Math.cos(q),449*Math.sin(q)); g.lineTo(618*Math.cos(q),618*Math.sin(q)) }
    g.lineWidth = width; g.strokeStyle = paint; g.lineCap = 'round'; g.stroke()
  }
  const base = $('.base').getContext('2d')
  base.translate(800,800); base.rotate(start); spokes(base,2.4,'#accffd55',0,count)
  base.beginPath(); base.arc(0,0,446,0,7); base.lineWidth = 2; base.strokeStyle = '#89ccff66'; base.stroke()
  const film = document.createElement('canvas'); film.width = film.height = 1600
  const g = film.getContext('2d'); g.translate(800,800); g.rotate(start)
  // Safari before 16.1 has no conic gradient; the dial then runs through its colours from side to side
  const s = g.createConicGradient ? g.createConicGradient(0,0,0) : g.createLinearGradient(-618,0,618,0)
  ;['#978aff','#c0aaff','#778fff','#4fceff','#4cffe8','#ddff8b'].forEach((c,i) => s.addColorStop(i*.78/5,c))
  spokes(g,8,s,0,end)
  const ctx = $('.lit').getContext('2d'), soft = document.createElement('canvas'); soft.width = soft.height = 400
  const l = soft.getContext('2d')
  // Safari draws no canvas filter: there the glow is the picture made small step by step and large again
  const blurred = blur => {
    l.clearRect(0,0,400,400)
    if('filter' in l) { l.filter = 'blur('+blur+'px)'; l.drawImage(film,0,0,400,400); return }
    let from = film; const down = blur>10 ? [400,200,100,50,25,14] : [400,200,100,50]
    for(const size of [...down,...down.slice(1,-1).reverse()]) {
      const c = document.createElement('canvas'); c.width = c.height = size
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(from,0,0,size,size); from = c
    }
    l.imageSmoothingQuality = 'high'; l.drawImage(from,0,0,400,400)
  }
  for(const [blur,k] of [[24,.95],[7,.9]]) { blurred(blur); ctx.globalAlpha = k; ctx.drawImage(soft,0,0,1600,1600) }
  ctx.globalAlpha = 1; ctx.drawImage(film,0,0)
  const lamp = g.createRadialGradient(0,0,0,0,0,640)
  for(const [p,a] of [[0,0],[.692,0],[.70,1],[.73,.54],[.84,.12],[.945,.58],[.972,1],[1,0]]) lamp.addColorStop(p,'rgba(255,255,255,'+a+')')
  g.clearRect(-1200,-1200,2400,2400); spokes(g,4,lamp,0,end); ctx.drawImage(film,0,0)
}
paintDial()
const dial = $('.dial'), score = $('.score'), phone = $('#today .phone'), aura = $('.aura'), intro = $('.intro')
const lifts = all('.lift'), reading = $('.reading'), hor = $('#today .horizon')
let W,H,U,top0 = {}
function measure() {
  W = document.documentElement.clientWidth; H = $('#today .scene').offsetHeight; U = dial.offsetWidth/42
  for(const id of ['today','muscles']) top0[id] = [$('#'+id).offsetTop,$('#'+id).offsetHeight-H]
  drawHero(); scroll()
}
let count = still ? 78 : 0, mouse = [0,0]
const stacked = matchMedia('(max-aspect-ratio:1/1)'), tall = () => stacked.matches
/* The dial carries its number to the middle and opens like a lens: the phone stands behind it and lights up inside the
   growing circle. Then the circle settles behind the phone and the cards light up. The phone never moves, and nothing
   enters or leaves its screen (Apple). With reduced motion the dial stays and the phone only fades in.
   `p` is the place in the film, `turn` swaps the two captions under the phone on a narrow screen. */
let film = 0, turn = 0
function drawHero() {
  const p = film, size = dial.offsetWidth, m = tall()
  const go = still ? 0 : ease(p/.17), open = still ? 0 : ease((p-.16)/.22), rest = ease((p-.36)/.12)
  const inner = size*.3512, corner = Math.hypot(phone.offsetWidth,phone.offsetHeight)/2+4
  const from = m?.95:1, end = m?1.7:1.75, k = mix(mix(from,Math.max(end,corner/inner),open),still?from:end,rest)
  const cx = mix(m?W/2:W/2+U*22,W/2,go), cy = mix(m?H*.75:H*.5,H*(m?.38:.5),go)
  dial.style.transform = `translate(${cx-size/2+mouse[0]*(1-go)*U*.6}px,${cy-size/2+mouse[1]*(1-go)*U*.6}px) scale(${k})`
  dial.style.opacity = 1-.84*(still ? ease((p-.1)/.3) : rest)
  reading.style.opacity = 1-ease(still ? p/.12 : open/.16); $('.reading em').style.opacity = $('.reading small').style.opacity = clamp((count-60)/18)
  intro.style.opacity = 1-ease(p/.11); intro.style.visibility = p>.12 ? 'hidden' : ''
  aura.style.opacity = ease((p-.1)/.3)
  hor.style.transform = `translateY(${go*30}svh) rotate(${11-go*8}deg)`
  phone.style.opacity = still ? ease((p-.14)/.18) : ease((open-.15)/.25)
  phone.style.clipPath = still || open>=1 ? '' : `circle(${inner*k}px at 50% 50%)`
  lifts.forEach((l,i) => {
    const e = m ? (i ? ease(turn*2-1) : out((p-.45)/.15)*(1-ease(turn*2))) : out((p-[.45,.56][i])/.15), w = l.offsetWidth, h = l.offsetHeight
    const side = i ? 1 : -1, x = m ? W/2-w/2 : W/2+side*(phone.offsetWidth/2+U*6+w/2-(still?0:(1-e)*U*4))-w/2
    l.style.opacity = e; l.style.transform = `translate(${x}px,${(m ? H*.73+(1-e)*U*3 : H*.5-h/2)}px)`
  })
}
// The first turn of the wheel starts the film and it plays by itself, in the same tempo for everyone. Back at the top it runs back.
let play = false, second = false, filmed = 0
function hero(y) {
  play = y>(play ? .01 : .02)*H; second = y>top0.today[1]*.55
  if(still) { film = clamp(y/top0.today[1]*1.6); turn = second ? 1 : 0; drawHero() }
}
if(!still) always.push(t => {
  const dt = Math.min(.05,t-filmed), a = clamp(film+(play ? dt/4.6 : -dt/2.6),0,.72), b = clamp(turn+(second && film>.6 ? dt : -dt)/.7)
  filmed = t
  if(a!==film || b!==turn) { film = a; turn = b; drawHero() }
})
if(!still) {
  const t0 = now()
  always.push(() => {
    if(count===78) return
    const k = out((now()-t0-250)/1500); count = Math.round(78*k); score.textContent = count
    $('.lit').style.setProperty('--a',(-4+290*k)+'deg'); drawHero()
  })
  addEventListener('pointermove',e => { mouse = [e.clientX/W-.5,e.clientY/H-.5]; if(scrollY<H) drawHero() },{passive:true})
}

/* 2. The week. */
all('.tabs button').forEach(b => b.onclick = () => {
  const on = b.ariaPressed!=='true'
  all('.tabs button').forEach(x => x.ariaPressed = x===b && on)
  $('.days').classList.toggle('f',on)
  all('.day').forEach(d => d.classList.toggle('on',on && d.dataset.s.split(' ').includes(b.dataset.s)))
})
act($('#week'),2.6,t => {
  all('.day').forEach((d,i) => { const k = out((t-i*.07)/.8); d.style.translate = '0 '+(1-k)*24+'svh'; d.style.opacity = k<1 ? k : '' })
  all('.card').forEach((c,i) => { const k = out((t-.7-i*.5)/.7); c.style.opacity = k; c.style.transform = `translateY(${(1-k)*5}svh)` })
})

/* 3. Muscles: the day moves with the scroll, and the body turns. The whole figure is Thursday's; Friday and Saturday
   are only the legs, laid over it, and load after it. */
const sets = ['f','fri','sat'].map(name => [...Array(72)].map((_,i) => { const m = new Image(); m.dataset.src = '/site/home/muscles/'+name+String(i).padStart(2,'0')+'.webp'; return m }))
const loadSet = list => Promise.all(list.map(m => new Promise(done => { m.onload = m.onerror = done; m.src = m.dataset.src }))).then(() => queue())
new IntersectionObserver((es,o) => { if(es.some(e => e.isIntersecting)) { o.disconnect(); loadSet(sets[0]).then(() => { loadSet(sets[1]); loadSet(sets[2]) }) } },{rootMargin:'160% 0px'}).observe($('#muscles'))
const figure = all('.m'), when = all('.when button'), rows = all('.row em')
const state = ['#e2573c','#e6ad2c','#7fb8a6']
let shown = -1
function drawBody(y) {
  const p = clamp((y-top0.muscles[0])/top0.muscles[1]), d = p*2.6-.3, at = clamp(d,0,2)
  const lo = Math.min(1,Math.floor(at)), k = ease((at-lo-.3)/.4), n = Math.round(clamp(p)*72)%72
  const ready = m => m.complete && m.naturalWidth
  if(ready(sets[0][n])) figure.forEach((el,i) => {
    const m = sets[i][n], on = ready(m), seen = !i || on && d>i-1
    if(on && el.src!==m.src) el.src = m.src
    if(i) el.style.opacity = seen ? clamp(lo+k-i+1) : 0
  })
  $('.when u').style.transform = `translateX(${(lo+k)*100}%)`
  const day = lo+(k>.5 ? 1 : 0)
  if(day!==shown) { shown = day; when.forEach((b,i) => { b.classList.toggle('on',i===day); b.ariaPressed = i===day }); rows.forEach(r => { r.style.setProperty('--state',state[day]); r.textContent = words.state[day] }); $('.verdict').textContent = words.verdict[day]; $('#muscles .scene').style.setProperty('--glow',['#57302f','#4d4322','#1c5a50'][day]) }
}
when.forEach((b,i) => b.onclick = () => scrollTo({top:top0.muscles[0]+top0.muscles[1]*(i+.3)/2.6,behavior:still?'auto':'smooth'}))

/* 4. The coach answers message by message. */
{
  const screen = $('#coach .screen'), mini = $('.mini')
  $('#coach .screen img').src = words.empty
  const parts = words.chat.map(([y,to],i) => {
    const e = document.createElement('div'), h = to-y; e.className = 'over'
    e.style.cssText = `top:${y}%;height:${h}%;background-image:url(${words.full});background-position:0 ${y*100/(100-h)}%`
    screen.append(e); return [e,[.2,1,1.4,2.3,2.9,3.4,3.9][i]]
  })
  const b = all('#coach .phone button'), a = $('.answer')
  const chat = act($('#coach'),4.8,t => {
    parts.forEach(([e,d]) => { const k = out((t-d)/.5); e.style.opacity = k; e.style.transform = `translateY(${(1-k)*1.6}svh)` })
    a.parentNode.style.opacity = ease((t-4.1)/.5); b.forEach(x => x.style.pointerEvents = t<3.9 ? 'none' : '')
  })
  // a confirmed ride also fills Friday in the week above
  const fri = $('.day.open'), tile = mini.children[4]
  const put = ride => {
    for(const e of [fri,tile]) { e.classList.toggle('open',!ride); e.classList.toggle('ride',ride); e.querySelector('.ico')?.remove(); if(ride) e.querySelector('em,span:only-child').insertAdjacentHTML(e===fri ? 'beforebegin' : 'afterend','<i class="ico ride"></i>') }
    fri.dataset.s = ride ? 'ride' : ''; fri.querySelector('em').textContent = ride ? words.ride : free
    fri.classList.toggle('on',ride && !!$('.tabs [data-s=ride][aria-pressed=true]'))
    if(ride && !still) tile.animate([{transform:'scale(.6)'},{transform:'scale(1.14)'},{transform:'none'}],520)
  }, free = fri.querySelector('em').textContent
  if(!still) b.forEach(x => x.onfocus = () => { if(!chat.done) chat.finish() })
  b.forEach((x,i) => x.onclick = () => { put(!i); a.ariaLive = 'polite'; a.textContent = words.coach[i ? 2 : 1]; if(!still) a.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],400) })
}

/* 5. The real training mode: tap Set done, the rest winds quickly to its last five seconds, those run in real time, then set 3.
   The figures are cut from the app's own screens (scripts/site-home-pictures.py), rows 0 to 8 = 1:29 to 0:09, rows 9 to 13 = 0:05 to 0:01. */
{
  const wind = 1.5, pause = $('.pause'), next = $('#training .live .screen > img:last-child'), btn = $('.done'), cue = $('.cue'), again = $('.again')
  let from = null, keys = false
  const layer = n => { pause.style.opacity = n>0 ? 1 : 0; next.style.opacity = n>1 ? 1 : 0 }
  const draw = left => {
    const p = 1-left/90, row = left>5 ? Math.max(0,Math.min(8,Math.floor((90-left)/9.5))) : 14-Math.max(1,Math.ceil(left))
    pause.style.setProperty('--p',p); pause.style.setProperty('--row',row)
  }
  const reset = () => { from = null; layer(0); btn.hidden = false; again.style.visibility = 'hidden'; cue.textContent = words.gym[0] }
  btn.onclick = () => { keys = btn.matches(':focus-visible'); cue.ariaLive = 'polite'; from = now(); draw(90); layer(1); btn.hidden = true; again.style.visibility = 'hidden'; cue.textContent = words.gym[1] }
  again.onclick = () => { reset(); btn.focus({preventScroll:true}) }
  always.push(() => {
    if(from===null) return
    const t = (now()-from)/1000
    draw(t<wind ? 90-85*ease(t/wind) : Math.max(0,5-(t-wind)))
    if(t>=wind+5) { from = null; layer(2); again.style.visibility = ''; cue.textContent = words.gym[2]; if(keys && document.activeElement===document.body) again.focus({preventScroll:true}) }
  })
  reset()
}

/* 6. The night on the app's sleep chart, and the bedtime from the alarm. */
const hm = m => { m = (Math.round(m)+2880)%1440; const min = ':'+String(m%60).padStart(2,'0'), h = Math.floor(m/60); return words.hours24 ? h+min : (h+11)%12+1+min+(m<720?' AM':' PM') }
const bars = all('.trk i').map(e => [e,+e.dataset.x,+e.dataset.to,e.closest('.stage').firstChild.textContent]), cursor = $('.cursor'), plot = $('.plot')
function readNight(k) {
  const tr = $('.trk').getBoundingClientRect(), p = plot.getBoundingClientRect()
  cursor.style.left = tr.left-p.left+k*tr.width+'px'; cursor.style.opacity = 1
  const s = bars.find(([,from,to]) => k>=from && k<=to)
  plot.ariaValueNow = Math.round(k*100)
  plot.ariaValueText = cursor.firstChild.textContent = hm(1413+k*449)+(s ? '  '+s[3] : '')
}
let held = false
plot.onpointermove = e => { held = true; const r = $('.trk').getBoundingClientRect(); readNight(clamp((e.clientX-r.left)/r.width)) }
let at = .5
plot.onkeydown = e => { const d = {ArrowLeft:-.02,ArrowDown:-.02,ArrowRight:.02,ArrowUp:.02,Home:-1,End:1}[e.key]; if(d) { e.preventDefault(); held = true; readNight(at = clamp(at+d)) } }
plot.onblur = plot.onpointerleave = () => { held = false; cursor.style.opacity = 0 }
act($('#health'),4,t => {
  const k = ease(t/3)
  bars.forEach(([e,x]) => { const q = out((k*1.12-x)/.1); e.style.transform = `scaleY(${q})`; e.style.opacity = q })
  if(!held) { if(t>0 && t<3.9) readNight(Math.min(1,k)); else cursor.style.opacity = 0 }
})
const alarm = $('.alarm input')
alarm.oninput = () => { $('#wake').textContent = alarm.ariaValueText = hm(+alarm.value); $('#bed').textContent = hm(+alarm.value-545) }

/* 7. The food target adds up from the day. */
{
  const parts = [2300,200,150], sum = $('.sum'), stack = all('.stack i')
  const val = [0,0,0]
  const draw = () => { sum.textContent = Math.round(val.reduce((a,b) => a+b)).toLocaleString(words.locale); stack.forEach((e,i) => e.style.width = val[i]/26.5+'%') }
  act($('#food'),2.6,t => {
    parts.forEach((p,i) => { const k = out((t-[0,1,1.7][i])/.9); val[i] = p*k; if(i) all('#food .part')[i].style.opacity = .25+.75*k }); draw()
  })
}

/* 8. Aurin Age: the app's own shape, larger. */
{
  const c = $('.blob canvas'), g = c.getContext('2d'), R = (n => () => (n = n*16807%2147483647)/2147483647)(7)
  const stars = [...Array(150)].map(() => [R()*6.283,Math.sqrt(R())*.96,.6+R()*2.2,R()*6.28])
  let on = false; new IntersectionObserver(e => on = e.at(-1).isIntersecting).observe(c)
  const rad = (a,t) => 340+26*Math.sin(3*a+t*.5)+18*Math.sin(2*a-t*.37)+12*Math.sin(5*a+t*.8)
  const blob = (t,s=1) => { g.beginPath(); for(let i=0;i<=120;i++) { const a = i/120*6.2832, r = rad(a,t)*s; g.lineTo(500+r*Math.cos(a),500+r*Math.sin(a)) } g.closePath() }
  const paint = t => {
    g.clearRect(0,0,1000,1000); g.save(); blob(t); g.shadowColor = '#f0b35c'; g.shadowBlur = 60; g.fillStyle = '#05070a'; g.fill(); g.restore()
    g.save(); blob(t); g.clip(); const f = g.createRadialGradient(500,960,20,500,960,330); f.addColorStop(0,'#9ff2cd'); f.addColorStop(.5,'#3fae8d99'); f.addColorStop(1,'#0000'); g.fillStyle = f; g.fillRect(0,0,1000,1000)
    for(const [a,r,s,q] of stars) { const b = a+t*.03, d = r*330; g.globalAlpha = .35+.45*Math.sin(t*1.4+q)**2; g.fillStyle = '#fff2d8'; g.beginPath(); g.arc(500+d*Math.cos(b),500+d*Math.sin(b),s,0,7); g.fill() }
    g.restore(); blob(t); g.lineWidth = 5; g.strokeStyle = '#ffcf8a'; g.stroke()
  }
  paint(0); always.push(t => on && !still && paint(t))
}

/* Scroll. */
const lights = all('#week,#training,#food,#age,.paper')
const bar = $('.bar')
let queued = false, last = 0
const queue = () => { if(!queued) { queued = true; requestAnimationFrame(scroll) } }
function scroll() {
  queued = false
  const y = Math.max(0,scrollY)
  hero(y)
  if(Math.abs(y-top0.muscles[0]-top0.muscles[1]/2)<top0.muscles[1]/2+H) drawBody(y)
  bar.classList.toggle('light',lights.some(e => { const r = e.getBoundingClientRect(); return r.top<50 && r.bottom>50 }))
  if(y!==last) bar.classList.toggle('away',y>last && y>H*.02); last = y
}
measure(); if(scrollY>H*.5) film = .72
drawHero(); addEventListener('scroll',queue,{passive:true}); addEventListener('resize',measure); addEventListener('load',measure); document.fonts.ready.then(measure)
requestAnimationFrame(tick)
})()
