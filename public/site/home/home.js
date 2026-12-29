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
const reading = $('.reading'), hor = $('#today .horizon')
let W,H,U,top0 = {}
function measure() {
  W = document.documentElement.clientWidth; H = $('#today .scene').offsetHeight; U = dial.offsetWidth/42
  top0.today = [$('#today').offsetTop,$('#today').offsetHeight-H]
  drawHero(); scroll()
}
let count = still ? 78 : 0, mouse = [0,0]
const stacked = matchMedia('(max-aspect-ratio:1/1)'), tall = () => stacked.matches
// The hours stand beside the phone only where there is room, otherwise under it.
const narrow = matchMedia('(max-aspect-ratio:157/100)'), under = () => narrow.matches
const ring = () => under() ? Math.min(W*.4,H*.26) : H*.375
/* The dial carries its number to the middle and opens like a lens: the phone fades in once the circle
   is wide enough. Then the circle settles behind the phone and the cards light up. The phone never moves, and nothing
   enters or leaves its screen (Apple). With reduced motion the dial stays and the phone only fades in.
   `p` is the place in the film. */
let film = 0
function drawHero() {
  const p = film, size = dial.offsetWidth, m = tall()
  const settled = ring()/(size*.3512), go = still ? 0 : ease(p/.17), open = still ? 0 : ease((p-.16)/.22), rest = ease((p-.37)/.15)
  const inner = size*.3512, corner = Math.hypot(phone.offsetWidth,phone.offsetHeight)/2+4
  const from = m?.95:1, end = m?1.7:1.75, k = mix(mix(from,Math.max(end,corner/inner),open),still?from:settled,rest)
  const cx = mix(m?W/2:W/2+U*22,W/2,go), cy = mix(m?H*.75:H*.5,H*(under()?.37:.5),go)
  dial.style.transform = `translate(${cx-size/2+mouse[0]*(1-go)*U*.6}px,${cy-size/2+mouse[1]*(1-go)*U*.6}px) scale(${k})`
  dial.style.opacity = 1-ease(still ? (p-.1)/.3 : (p-.48)/.1)
  reading.style.opacity = 1-ease(still ? p/.12 : open/.16); $('.reading em').style.opacity = $('.reading small').style.opacity = clamp((count-60)/18)
  intro.style.opacity = 1-ease(p/.11); intro.style.visibility = p>.12 ? 'hidden' : ''
  aura.style.opacity = ease((p-.1)/.3)*(1-.8*ease((p-.44)/.2))
  hor.style.transform = `translateY(${go*30}svh) rotate(${11-go*8}deg)`
  phone.style.opacity = still ? ease((p-.14)/.18) : ease((open-.5)/.35)
  lit = ease((p-.44)/.2)
}

/* The phone runs the real app the way a person uses it: a finger taps a real button, the next screen opens with the app's
   own move, something changes. Whole screens of the sample day, with the app's own bars; h = height in points of the 1206
   wide screen. Every hour of the day is one scene. */
const WAYS = ['today','readiness','training','week','meals','coach','live','sleep','tonight']
// the long screens that scroll; in a language without them (words.long) the app's plain screens stand in
const LONG = words.long ? {readiness:[4642,'info',280],sleep:[5790,'ask',138],tonight:[3413,'info',280]} : {}
// play = [second, screen, how it opens], taps = [second, x, y], ways = where each screen is scrolled: [second, points]
const DAY = [
  {hold:words.long?5.6:4.2,play:[[0,'today'],[1.5,'readiness','push']],taps:[[1.15,205,1065]],ways:{readiness:[[2.7,0],[4.3,1330]]}},
  {hold:3.9,play:[[0,'training'],[1.75,'week','sheet']],taps:[[1.4,1000,1246]],ways:{}},
  {hold:7.4,play:[[0,'meals'],[1.55,'coach','sheet']],taps:[[1.2,800,303],[4.1,1080,2341]],ways:{}},
  {hold:7.4,play:[[0,'live']],taps:[[1,600,2424]],ways:{}},
  {hold:words.long?5.4:4.6,play:[[0,'sleep'],[2.2,'tonight','push']],taps:[[1.85,600,1503]],ways:{sleep:[[-1,2500],[1.35,3190]],tonight:[[3.5,0],[4.7,791]]}},
]
const views = {}
let touch, scene = null, past = null, since = 0
function build() {
  const box = document.createElement('div'); box.className = 'reel'; box.ariaHidden = 'true'
  const pic = (name,x,y,w) => { const i = new Image(); i.alt = ''; i.src = words.reel+name+'.webp?v='+words.v; i.style.cssText = `left:calc(var(--p)*${x});top:calc(var(--p)*${y});width:calc(var(--p)*${w})`; return i }
  for(const name of WAYS) {
    const v = document.createElement('div'), s = views[name] = {el:v}; v.className = 'view'; box.append(v)
    if(name==='live') { v.append(...all('#training .live .screen > :is(img,.pause)').map(e => e.cloneNode(true))); v.querySelectorAll('img').forEach(i => { i.loading = 'eager'; i.decoding = 'sync'; i.alt = '' }); continue }
    if(name==='coach') {
      const c = words.talk, talk = document.createElement('div'); talk.className = 'talk'
      s.old = pic('coach-old',0,372-c.by,1206); s.q = pic('coach-q',0,c.q,1206); s.a = pic('coach-a',0,c.a,1206); talk.append(s.old,s.q,s.a)
      s.ph = pic('coach-ph',c.ph[0],2290,c.ph[1]); s.type = pic('coach-type',c.ph[0]+6,2298,c.type); s.type.className = 'ink'
      v.append(pic('coach',0,0,1206),talk,s.ph,s.type); continue
    }
    const long = pic(name,0,0,1206), [h,right,w] = LONG[name]||[]
    v.append(long)
    if(name==='today') long.src = $('#today .screen > img').src
    if(!h) continue
    long.className = 'long'; s.long = long; s.h = h; s.veil = document.createElement('i'); s.veil.className = 'veil'; s.name = pic('t-'+name,420,225,370)
    v.append(s.veil,s.name,pic('back',59,203,137),pic(right,1148-w,203,w),pic('status',120,70,1010))
  }
  touch = document.createElement('i'); touch.className = 'touch'; box.append(touch)
  $('#today .screen').append(box)
}
const glide = k => k<.5 ? 4*k*k*k : 1-(2-2*k)**3/2
const along = (way,t) => { if(!way) return 0; if(t<=way[0][0]) return way[0][1]; const n = way.findIndex(k => k[0]>t); if(n<0) return way.at(-1)[1]; const [a,x] = way[n-1], [b,y] = way[n]; return mix(x,y,glide((t-a)/(b-a))) }
function put(s,y) {
  if(!s.long) return
  s.long.style.transform = `translateY(${-y/s.h*100}%)`
  s.veil.style.opacity = ease(y/220)*.97; s.name.style.opacity = ease((y-200)/160)
}
const rest = (e,left) => { e.style.setProperty('--p',1-left/120); e.style.setProperty('--row',left>5 ? Math.max(0,Math.min(11,Math.floor((120-left)/10))) : 17-Math.max(1,Math.ceil(left))) }
// The coach: the question is typed, sent and answered line by line. All of it is cut from the app's own chat.
function talk(s,t) {
  const LINES = words.talk.lines
  const typed = clamp((t-2.35)/1.5), sent = t>4.2, up = glide(clamp((t-4.2)/.5)), say = clamp((t-5.1)/1.9)*LINES.reduce((n,l) => n+l[1],0)
  s.ph.style.opacity = !sent && typed>0 ? 0 : 1
  s.type.style.opacity = sent ? 0 : 1; s.type.style.clipPath = `inset(0 ${100-Math.round(typed*28)/28*100}% 0 0)`
  s.old.style.transform = `translateY(${(1-up)*words.talk.by/words.talk.old*100}%)`
  s.q.style.opacity = clamp((t-4.25)/.25); s.q.style.transform = `translateY(${(1-up)*300}%)`
  s.a.style.opacity = t>4.9 ? 1 : 0
  let n = 0, left = say; while(n<2 && left>LINES[n][1]) left -= LINES[n++][1]
  const top = (n ? LINES[n-1][0] : 0)*100, low = LINES[n][0]*100, x = (left+40)/1206*100
  s.a.style.clipPath = t>7 ? '' : say ? `polygon(0 0,100% 0,100% ${top}%,${x}% ${top}%,${x}% ${low}%,0 ${low}%)` : 'inset(0 88% 83% 0)'
}
// The set is ticked, the rest winds quickly to its last five seconds and those run in real time.
function lift(s,t) {
  const [, pause, next] = s.el.children, left = t<2.5 ? 120-115*ease((t-1.2)/1.3) : Math.max(0,7.5-t)
  pause.style.opacity = t>1.15 ? 1 : 0; next.style.opacity = t>7.5 ? 1 : 0; rest(pause,left)
}
function enact(n,t) {
  const {play:list,taps,ways} = DAY[n]
  let i = list.length-1; while(i && list[i][0]>t) i--
  const [from,name,how] = list[i], k = how ? 1-(1-clamp((t-from)/.62))**4 : 1, out = []
  if(i && k<1) { const u = list[i-1][1]; out.push(u); views[u].el.style.transform = how==='push' ? `translateX(${-28*k}%)` : `scale(${1-.05*k})`; views[u].el.style.filter = `brightness(${1-.14*k})`; put(views[u],along(ways[u],t)) }
  const v = views[name]; out.push(name)
  v.el.style.transform = k<1 ? (how==='push' ? `translateX(${100-100*k}%)` : `translateY(${100-100*k}%)`) : ''; v.el.style.filter = ''
  put(v,along(ways[name],t)); if(name==='coach') talk(v,t); if(name==='live') lift(v,t)
  const tap = taps.find(([a]) => t>a-.5 && t<a+.5)
  if(tap) { const d = t-tap[0], on = d<0 ? ease((d+.5)/.3) : 1-ease(d/.45); touch.style.opacity = on; touch.style.transform = `translate(calc(var(--p)*${tap[1]} - 50%),calc(var(--p)*${tap[2]} - 50%)) scale(${d<0 ? 1.35-.35*ease((d+.5)/.4) : 1+.8*ease(d/.45)})` }
  else touch.style.opacity = 0
  return out
}
// its pictures are ready before an hour comes
const soon = n => DAY[n].play.forEach(([,v]) => views[v].el.querySelectorAll('img').forEach(i => i.decode().catch(() => {})))
// one hour passes softly into the next
function run(n,t,at) {
  if(scene!==n) { past = scene===null || still ? null : [scene,at]; scene = n; since = t; soon(n); soon((n+1)%DAY.length) }
  const k = past ? ease((t-since)/.38) : 1, under = past && k<1 ? enact(past[0],past[1]+t-since) : [], over = enact(n,still ? DAY[n].hold : t-since)
  if(k>=1) past = null
  for(const v in views) { const a = over.indexOf(v), b = under.indexOf(v), e = views[v].el; e.style.visibility = a<0 && b<0 ? 'hidden' : 'visible'; e.style.zIndex = a<0 ? 1+b : 5+a; e.style.opacity = a<0 ? 1 : k }
}

/* One day goes round the dial: midnight at the bottom, noon at the top. The light walks it by itself, and at each hour of
   the sample day the app opens what it has for that hour. */
const HOURS = words.hours, WALK = 1.25, ENDS = DAY.reduce((l,d) => [...l,(l.at(-1)||0)+d.hold+WALK],[])
const clock = $('.clock'), g = clock.getContext('2d'), glow = $('.glow'), signs = all('.hour')
// the colour of the light through the day
const SKY = [[0,[92,82,214]],[5.5,[124,96,235]],[7,[255,164,104]],[9.5,[255,206,120]],[12.5,[222,246,140]],[15.5,[84,224,200]],[17.5,[255,128,92]],[20,[214,92,170]],[22.2,[122,104,255]],[24,[92,82,214]]]
const sky = h => { const n = SKY.findIndex(k => k[0]>h), [a,x] = SKY[n-1], [b,y] = SKY[n], k = (h-a)/(b-a); return x.map((v,i) => Math.round(mix(v,y[i],k))) }
const turnOf = h => (h/24)*Math.PI*2+Math.PI/2
let lit = 0, first = null
function drawDay(t) {
  if(!touch) return
  $('.note').style.opacity = lit; halt.style.opacity = still ? 0 : lit; halt.style.visibility = still || lit<=0 ? 'hidden' : 'visible'
  if(lit<=0) { first = null; scene = null; run(0,t,0); clock.style.opacity = glow.style.opacity = 0; signs.forEach(s => { s.style.visibility = 'hidden' }); return }
  if(first===null) { first = t; scene = null }
  const m = under(), n = HOURS.length, one = ENDS.at(-1), time = t-first, lap = Math.floor(time/one), i = ENDS.findIndex(e => e>time%one), HOLD = DAY[i].hold, at = time%one-(ENDS[i-1]||0)
  const from = HOURS[i], to = HOURS[(i+1)%n]+(i===n-1 ? 24 : 0), go = ease((at-HOLD)/WALK), hour = mix(from,to,go), h = hour%24
  run(go>.5 ? (i+1)%n : i,t,at)
  const cx = W/2, cy = H*(m?.37:.5), inner = ring(), size = m ? inner*.21 : H*.09, c = sky(h), a = turnOf(h)
  glow.style.opacity = lit*.95; glow.style.setProperty('--c',`rgb(${c})`)
  glow.style.transform = `translate(${cx+Math.cos(a)*inner*.8-glow.offsetWidth/2}px,${cy+Math.sin(a)*inner*.8-glow.offsetHeight/2}px)`
  clock.style.opacity = lit
  const d = Math.min(devicePixelRatio||1,2,2600/W), w = Math.round(W*d), hh = Math.round(H*d)
  if(clock.width!==w || clock.height!==hh) { clock.width = w; clock.height = hh }
  g.setTransform(d,0,0,d,0,0); g.clearRect(0,0,W,H); g.lineCap = 'round'
  // 288 rays, five minutes each; the night just slept stays lit
  for(let k=0;k<288;k++) {
    const q = k/12, r = turnOf(q), gap = Math.min(Math.abs(q-h),24-Math.abs(q-h)), near = Math.exp(-gap*gap/1.1), past = q<=h, slept = q<7.03 || q>23.55
    const mark = HOURS.some(x => Math.abs(x-q)<.043), l = size*(.62+.38*near)+(mark ? size*.22 : 0), lum = Math.max(near,past ? .72 : .2,slept ? .6 : 0,mark ? .9 : 0)
    g.globalAlpha = lum; g.strokeStyle = `rgb(${sky(q)})`; g.lineWidth = (mark ? 1.7 : 1)*inner*.0105+near*inner*.004
    const x = Math.cos(r), y = Math.sin(r); g.beginPath(); g.moveTo(cx+x*inner,cy+y*inner); g.lineTo(cx+x*(inner+l),cy+y*(inner+l)); g.stroke()
  }
  // the light itself
  g.globalAlpha = 1; const lx = cx+Math.cos(a)*(inner+size*1.08), ly = cy+Math.sin(a)*(inner+size*1.08), s = size*.17
  const halo = g.createRadialGradient(lx,ly,0,lx,ly,s*5); halo.addColorStop(0,'#fff'); halo.addColorStop(.2,`rgba(${c},.95)`); halo.addColorStop(1,`rgba(${c},0)`)
  g.fillStyle = halo; g.beginPath(); g.arc(lx,ly,s*5,0,7); g.fill(); g.fillStyle = '#fffdf2'; g.beginPath(); g.arc(lx,ly,s,0,7); g.fill()
  // each hour is written where it lies on the dial
  signs.forEach((e,k) => {
    const o = lit*(k===i ? (1-ease((at-HOLD)/.4)) : k===(i+1)%n ? ease((at-HOLD-.65)/.6) : 0)
    e.style.opacity = o; e.style.visibility = o ? 'visible' : 'hidden'
    if(!o) return
    const r = turnOf(HOURS[k]), left = Math.cos(r)<0, out2 = inner+size*1.65, y = [-.03,-.26,-.36,-.02,.3][k]*H, close = Math.max(0,Math.abs(y)-e.offsetHeight/2), reach = Math.max(inner*.62,Math.sqrt(Math.max(0,out2*out2-close*close)))+U*1.6
    e.style.maxWidth = m ? '' : W/2-reach-24+'px'; const ew = e.offsetWidth, eh = e.offsetHeight
    e.classList.toggle('l',left); e.style.setProperty('--c',`rgb(${sky(HOURS[k])})`)
    e.style.transform = m ? `translate(${cx-ew/2}px,${H*.705}px)` : `translate(${left ? cx-reach-ew : cx+reach}px,${clamp(cy+y-eh/2,H*.06,H*.94-eh)}px)`
  })
}
// The screens wait for the page itself; until they come, the phone shows the plain Today.
const ready = () => { build(); scroll() }
if(document.readyState==='complete') setTimeout(ready); else addEventListener('load',ready)
// The day can be stopped. With reduced motion nothing plays: scrolling turns the hours one by one.
const halt = $('.halt'); let halted = false, dayTime = 0, ticked = 0, drawn = ''
halt.onclick = () => { halted = !halted; halt.ariaPressed = halted; halt.classList.toggle('off',halted) }
if(!still) always.push(t => { const dt = Math.min(.1,t-ticked); ticked = t; if(!halted) dayTime += dt
  const now = [halted,film,W,H].join(); if(scrollY<top0.today[1]+H && !(halted && now===drawn)) { drawn = now; drawDay(dayTime) } })


// The first turn of the wheel starts the film and it plays by itself, in the same tempo for everyone. Back at the top it runs back.
let play = false, filmed = 0
function hero(y) {
  play = y>(play ? .01 : .02)*H
  if(still) { film = clamp(y/H*.9); drawHero(); first = lit>0 ? 0 : null; drawDay(lit>0 ? ENDS[Math.floor(clamp((y/H-.6)/1)*4.99)]-WALK-.01 : 0) }
}
if(!still) always.push(t => {
  const dt = Math.min(.05,t-filmed), a = clamp(film+(play ? dt/4.6 : -dt/2.6),0,.72)
  filmed = t
  if(a!==film) { film = a; drawHero() }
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

/* 3. Muscles: a figure the visitor turns and taps. Each of its 72 turns has a picture of the light on white muscles (s) and
   one that says which muscle a point is (i); the colours are painted here, so any muscle can have any colour at any time.
   A tapped muscle gets a workout from figure/workouts.json (scripts/site-home-figure.mjs). Nothing is sent or stored. */
;(() => {
  const box = $('#muscles'), q = s => box.querySelector(s), t = words.muscles, path = '/site/home/figure/', fig = q('.fig'), cv = q('canvas'), tip = q('.tip'), body = q('.body2')
  const calm = still, N = 72
  const IDS = ['quads','hamstrings','glutes','calves','glutes','glutes','chest','back','lower_back','traps','shoulders','shoulders','rear_delts','biceps','triceps','forearms','core']
  const NAME = t.names, KEYS = Object.keys(NAME), ONE = new Set(t.one)
  const BACK = new Set(['hamstrings','glutes','calves','back','lower_back','traps','rear_delts','triceps'])
  const FRESH = [127,190,170], WARM = [234,178,48], TIRED = [230,86,60], BONE = [238,233,224]
  // hours until fresh on Thursday at 18:00: this morning's run is in the legs
  const run = {quads:40,hamstrings:40,glutes:40,calves:20}
  let plans = null, failed = false, day = 0, picked = [], minutes = 45, plan = null, ticks = [], logged = [], swaps = {}, auto = 0

  // What the run and the workouts logged up to this day leave: a workout never tires the days before it.
  const left = id => Math.max(0,(run[id] || 0) - 24 * day,...logged.filter(x => x.day <= day).map(x => (x.tired[id] || 0) - 24 * (day - x.day)))
  const hours = id => Math.max(left(id),plan && !plan.done ? (plan.tired[id] || 0) * share() : 0)
  const share = () => ticks.length ? ticks.filter(Boolean).length / ticks.length : 0
  const level = h => h >= 24 ? 2 : h > 0 ? 1 : 0, state = id => level(hours(id)), rested = id => level(left(id)) < 2
  const mix = (a,b,t) => a.map((v,i) => v + (b[i] - v) * t)
  const heat = h => h <= 0 ? FRESH : h < 24 ? mix(FRESH,WARM,clamp(.55 + h / 40)) : mix(WARM,TIRED,clamp((h - 18) / 12))
  // The first day whose evening finds it fresh.
  const back = h => day + Math.ceil(h / 24), when = h => t.on[back(h) % 7]

  // ---- the picture
  const gl = cv.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false}); let prog, blend
  const frames = []
  const src = (k,i) => path + k + String(i).padStart(2,'0') + '.webp?v=' + words.v
  function init() {
    const sh = (t,s) => { const x = gl.createShader(t); gl.shaderSource(x,s); gl.compileShader(x); return x }
    prog = gl.createProgram()
    gl.attachShader(prog,sh(gl.VERTEX_SHADER,'attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}'))
    gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,`precision highp float;varying vec2 u;uniform sampler2D s0,s1,i0,i1,pal;uniform float t;
      const vec2 R=vec2(768.,1200.);
      vec4 of(sampler2D m,vec2 c){float k=floor(texture2D(m,(c+.5)/R).r*255./12.+.5);vec4 p=texture2D(pal,vec2((k+.5)/32.,.5));return vec4(pow(p.rgb,vec3(2.2))*p.a*2.,p.a);}
      vec4 look(sampler2D s,sampler2D m){vec4 a=texture2D(s,u);vec2 c=u*R-.5,f=fract(c);c=floor(c);
        vec4 k=mix(mix(of(m,c),of(m,c+vec2(1.,0.)),f.x),mix(of(m,c+vec2(0.,1.)),of(m,c+vec2(1.,1.)),f.x),f.y);
        float l=pow(a.r,2.2)/.503;vec3 o=k.rgb*l+max(0.,k.a-.5)*.16*k.rgb;return vec4(pow(clamp(o,0.,1.),vec3(1./2.2))*a.a,a.a);}
      void main(){gl_FragColor=mix(look(s0,i0),look(s1,i1),t);}`))
    gl.linkProgram(prog); gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog,0,'p'); gl.vertexAttribPointer(gl.getAttribLocation(prog,'p'),2,gl.FLOAT,false,0,0)
    ;['s0','s1','i0','i1','pal'].forEach((n,i) => gl.uniform1i(gl.getUniformLocation(prog,n),i))
    kept = new Map(); blend = gl.getUniformLocation(prog,'t')
    gl.activeTexture(gl.TEXTURE4); palette = texture(null,true)
  }
  // The turns around the figure's own are decoded off the main thread and wait on the graphics card, the oldest leave.
  let kept = new Map(), palette
  const KEEP = 24, AHEAD = 9
  function texture(img,near) {
    const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,x)
    for(const [k,v] of [[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,near ? gl.NEAREST : gl.LINEAR],[gl.TEXTURE_MAG_FILTER,near ? gl.NEAREST : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D,k,v)
    if(img) gl.texImage2D(gl.TEXTURE_2D,0,near ? gl.LUMINANCE : gl.LUMINANCE_ALPHA,near ? gl.LUMINANCE : gl.LUMINANCE_ALPHA,gl.UNSIGNED_BYTE,img)
    return x
  }
  const turned = n => ((n % N) + N) % N
  // A picture that does not come is asked for again after a while, three times at most.
  function load(n) {
    const f = frames[n] ||= {tries:0,after:0}
    if(f.files || f.loading || f.tries > 2 || performance.now() < f.after) return f
    f.loading = true
    Promise.all([...'si'].map(k => fetch(src(k,n)).then(r => r.ok ? r.blob() : Promise.reject(r.status)))).then(b => { f.files = b },() => missed(f)).then(() => { f.loading = false; if(f.files) wake() })
    return f
  }
  const missed = f => { f.files = null; f.tries++; f.after = performance.now() + 4000 * f.tries }
  const pixels = file => createImageBitmap(file,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
  // Decodes one turn: its map for the finger, and with WebGL both pictures for the card.
  function prepare(n) {
    const f = load(n); if(!f.files || f.busy || (prog ? kept.has(n) : f.map)) return
    f.busy = true
    Promise.all([pixels(f.files[1]),prog && pixels(f.files[0])]).then(([map,light]) => {
      f.busy = false; f.map?.close(); f.map = map
      if(prog && light) {
        gl.activeTexture(gl.TEXTURE4); kept.set(n,[texture(light),texture(map,true)]); light.close()
        if(kept.size > KEEP) { const old = kept.keys().next().value; kept.get(old).forEach(x => gl.deleteTexture(x)); kept.delete(old); frames[old].map?.close(); frames[old].map = null }
      }
      wake()
    }).catch(() => { f.busy = false; missed(f) })
  }
  function use(n,unit) {
    const two = kept.get(n); kept.delete(n); kept.set(n,two)
    two.forEach((x,k) => { gl.activeTexture(gl.TEXTURE0 + unit + k * 2); gl.bindTexture(gl.TEXTURE_2D,x) })
  }

  // ---- turning: 0 is the front, 36 the back
  let intro = 0, before = 0, turn = 0, goal = 0, speed = 0, free = true, drag = null, frame = 0, last = 0, on = false, over = null, seen = false, moved = 0
  const colour = IDS.map(() => FRESH.concat(.5)).concat([BONE.concat(.5),BONE.concat(.5)]), pal = new Uint8Array(128)
  function draw(t) {
    frame = 0; if(!on || !prog) return
    const dt = Math.min(50,t - last || 16) / 1000; last = t; let busy = false
    if(!drag) {
      if(free && seen && !calm && frames.filter(f => f?.files).length === N && kept.size > AHEAD) { free = false; intro = t }
      if(intro) { const k = clamp((t - intro) / 3200); goal = turn = N * (k < .5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2); busy = true; if(k === 1) { intro = 0; goal = turn = 0 } }   // one turn on arrival says it can be turned
      if(Math.abs(speed) > .02) { goal += speed * dt * 60; speed *= Math.exp(-dt * 5); busy = true; if(Math.abs(speed) <= .02) { speed = 0; goal = Math.round(goal) } }
      const d = goal - turn; turn = calm ? goal : turn + d * (1 - Math.exp(-dt * 5.5)); if(Math.abs(d) > .01) busy = true
    }
    const k = calm ? 1 : 1 - Math.exp(-dt * 7), any = picked.length > 0
    colour.forEach((c,i) => {
      const id = IDS[i], lit = picked.includes(id), want = (id ? heat(hours(id)) : BONE).concat(lit ? .64 + (calm ? 0 : Math.sin(t / 420) * .035) : id && id === over ? .6 : any ? .34 : .5)
      want.forEach((v,j) => { c[j] += (v - c[j]) * (lit && j === 3 ? Math.max(k,.12) : k); if(Math.abs(v - c[j]) > (j === 3 ? .004 : .6)) busy = true })
      if(lit && !calm) busy = true
      for(let j = 0; j < 3; j++) pal[(i + 1) * 4 + j] = c[j]; pal[(i + 1) * 4 + 3] = c[3] * 255
    })
    pal.set(pal.slice(19 * 4,20 * 4),0)
    // What the turn needs now and next, in the direction it goes. A turn that is not decoded yet leaves the last one standing.
    const a = Math.floor(turn), n = turned(a), way = turn < before ? -1 : 1; let mixin = turn - a; before = turn
    if(!drag && !intro && Math.abs(goal - turn) < .3 && Number.isInteger(goal)) mixin = Math.round(mixin)
    for(let i = 0; i <= AHEAD; i++) prepare(turned(a + (way > 0 ? i : 1 - i)))
    if(kept.has(n) && kept.has(turned(n + 1))) {
      use(n,0); use(turned(n + 1),1)
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,palette); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,32,1,0,gl.RGBA,gl.UNSIGNED_BYTE,pal)
      gl.uniform1f(blend,clamp(mixin * 2 - .5)); gl.drawArrays(gl.TRIANGLES,0,3); fig.classList.add('live')
    }
    if(busy) wake()
  }
  const wake = () => { if(on && !prog) prepare(0); else if(on) frame ||= requestAnimationFrame(draw) }
  const probe = document.createElement('canvas').getContext('2d',{willReadFrequently:true}); probe.canvas.width = probe.canvas.height = 1
  function under(e) {
    const r = cv.getBoundingClientRect(), f = frames[prog ? turned(Math.round(turn)) : 0]; if(!f?.map) return null
    const x = (e.clientX - r.left) / r.width * 768, y = (e.clientY - r.top) / r.height * 1200
    // a finger is wide: look around the point when it misses
    for(const [dx,dy] of [[0,0],[9,0],[-9,0],[0,9],[0,-9],[18,0],[-18,0],[0,18],[0,-18]]) {
      probe.clearRect(0,0,1,1); probe.drawImage(f.map,x + dx,y + dy,1,1,0,0,1,1)
      const id = IDS[Math.round(probe.getImageData(0,0,1,1).data[0] / 12) - 1]; if(id) return id
    }
    return null
  }
  fig.addEventListener('pointerdown',e => { if(e.target.closest('button') || e.button) return; drag = {x:e.clientX,from:turn,at:e.clientX,moved:false}; free = false; intro = 0; speed = 0; fig.setPointerCapture(e.pointerId) })
  fig.addEventListener('pointermove',e => {
    if(drag) {
      if(prog && Math.abs(e.clientX - drag.x) > 5) { drag.moved = true; fig.classList.add('held'); tip.style.opacity = 0 }
      if(drag.moved) { speed = -(e.clientX - drag.at) / fig.clientWidth * 20; drag.at = e.clientX; moved = e.timeStamp; turn = goal = drag.from - (e.clientX - drag.x) / fig.clientWidth * 40; wake() }
      return
    }
    if(e.pointerType === 'touch') return
    const id = under(e), r = fig.getBoundingClientRect(); if(id !== over) { over = id; fig.classList.toggle('over',!!id); wake() }
    if(id) { tip.textContent = NAME[id]; tip.style.left = e.clientX - r.left + 'px'; tip.style.top = e.clientY - r.top + 'px' } tip.style.opacity = id ? 1 : 0
  })
  const up = e => { if(!drag) return; const dragged = drag.moved; drag = null; if(calm || e.timeStamp - moved > 80) speed = 0; if(dragged && Math.abs(speed) <= .02) goal = Math.round(goal); fig.classList.remove('held'); if(!dragged && e.type === 'pointerup') { const id = under(e); id ? pick(id) : clear() } wake() }
  fig.addEventListener('pointerup',up); fig.addEventListener('pointercancel',up)
  fig.addEventListener('pointerleave',() => { over = null; tip.style.opacity = 0; wake() })
  function face(id) { if(!prog) return; const to = BACK.has(id) ? 36 : 0, base = Math.round((turn - to) / N) * N + to; free = false; intro = 0; speed = 0; if(Math.abs(turn - base) > 6) goal = base + (to ? -2 : 2); else goal = Math.round(turn) }

  // ---- what it means
  const names = l => l.map((id,i) => i ? NAME[id].toLowerCase() : NAME[id]).join(t.and)
  // [for one muscle, for more]; {m} is the muscle, {d} the day
  const say = (two,l,d) => two[l.length > 1 || !ONE.has(l[0]) ? 1 : 0].replace('{m}',names(l)).replace('{d}',d)
  function make() {
    clearInterval(auto); const ids = KEYS.filter(k => picked.includes(k)), v = plans?.[ids.join('+')]?.[minutes]; ticks = []
    plan = v && picked.every(rested) ? {min:v[0],list:v[1],tired:tired(v[2]),done:false} : null
    if(plan) ticks = plan.list.flatMap(x => Array(x[3]).fill(false))
  }
  const tired = l => { const o = {}; for(const [id,,h] of l) { const k = IDS[['quads','hamstrings','glutes','calves','adductors','abductors','chest','back','lower_back','traps','shoulders','side_delts','rear_delts','biceps','triceps','forearms','core'].indexOf(id)]; o[k] = Math.max(o[k] || 0,h) } return o }
  function pick(id) {
    over = null; tip.style.opacity = 0
    if(plan?.done) picked = []
    // a second fresh muscle joins the first, a third starts again
    if(picked.includes(id)) picked = picked.filter(x => x !== id)
    else picked = picked.length === 1 && picked.concat(id).every(rested) ? [...picked,id] : [id]
    if(!picked.length) return clear()
    make(); face(id); show(true); wake(); fetchPlans()
    // on a phone the workout is under the figure: bring both into view
    const top = fig.getBoundingClientRect().top; if(innerWidth < innerHeight && Math.abs(top - 64) > 30) scrollBy({top:top - 64,behavior:calm ? 'auto' : 'smooth'})
  }
  function clear() { clearInterval(auto); picked = []; plan = null; ticks = []; show(true); wake() }
  const el = (tag,cls,text) => { const e = document.createElement(tag); if(cls) e.className = cls; if(text != null) e.textContent = text; if(tag === 'button') e.type = 'button'; return e }
  const pill = () => { const s = Math.max(...picked.map(state)), p = el('span','st',t.state[s]); p.style.setProperty('--c',`rgb(${heat(Math.max(...picked.map(id => hours(id))))})`); return p }
  function go(label,fn) { const b = el('button','do',label); b.onclick = fn; return b }
  // The rebuilt panel gives the keyboard its place back, and the screen reader hears only the heading and the state.
  function show(anew) {
    const from = document.activeElement, inside = body.contains(from), time = inside && from.closest('.time3')
    render(anew)
    const h = q('h3'); if(inside) { h.tabIndex = -1; (time ? q('.time3 [aria-pressed=true]') : h)?.focus({preventScroll:true}) }
    const told = [h.textContent,q('.st')?.textContent].filter(Boolean).join(' '); if(q('.hear').textContent !== told) q('.hear').textContent = told
  }
  function render(anew) {
    q('.keys').querySelectorAll('button').forEach((b,i) => b.setAttribute('aria-pressed',picked.includes(KEYS[i])))
    q('.week5').querySelectorAll('button').forEach((b,i) => b.setAttribute('aria-pressed',i === day))
    const w = el('div',anew ? 'in' : ''); body.replaceChildren(w)
    if(!picked.length) {
      const legs = KEYS.filter(k => state(k) === 2)
      w.append(el('h3','',!legs.length ? KEYS.some(k => state(k)) ? t.nearly : t.fresh : day ? say(t.still,legs.slice(0,2)) : t.ran),
        el('p','sub',legs.length ? t.green : t.any)); return
    }
    const weary = picked.find(id => !rested(id))
    if(!plan && !weary) { w.append(el('h3','',names(picked)),pill()); if(failed) w.append(el('p','sub',t.offline),go(t.retry,fetchPlans)); return }
    if(!plan) {
      const h = left(weary), to = back(h)
      w.append(el('h3','',say(t.tired,[weary])),pill(),el('p','sub',say(t.until,[weary],when(h)))); if(to < t.to.length) w.append(go(t.go.replace('{d}',t.to[to]),() => { setDay(to) })); return
    }
    if(plan.done) {
      const h = Math.max(...picked.map(left)), now = Math.max(...picked.map(state))
      w.append(el('h3','',say(day === plan.day ? t.logged : [t.again,t.back,t.still][now],picked.filter(id => plan.tired[id]))),pill(),el('p','sub',h <= 0 ? t.ready : t.by.replace('{d}',when(h)) + (day === plan.day ? ' ' + t.watch : '')),go(t.another,clear)); return
    }
    const bar = el('div','bar3'), time = el('div','time3'); time.setAttribute('role','group'); time.setAttribute('aria-label',t.free)
    for(const m of [30,45,60]) { const b = el('button','',m + (m === 60 ? '\u00a0min' : '')); b.setAttribute('aria-pressed',m === minutes); b.setAttribute('aria-label',m + ' ' + t.minutes); b.onclick = () => { minutes = m; make(); show(); wake() }; time.append(b) }
    bar.append(time,el('small','',t.takes.replace('{n}',plan.min)))
    const ol = el('ol'); let at = 0
    for(const x of plan.list) {
      const li = el('li'), s = swaps[x[0]], n = s ? s[0] : plans.ex[x[0]], kg = s ? s[1] : x[1], b = el('button','ex'), sets = el('div','sets'), first = at
      b.append(el('b','',n),el('small','',x[3] + ' × ' + (s ? s[2] : x[2]) + ', ' + (kg ? kg.toLocaleString(words.locale) + '\u00a0kg' : t.own))); b.setAttribute('aria-label',t.swap + ' ' + n)
      b.onclick = () => { const here = plan.list.filter(y => y !== x).map(y => swaps[y[0]]?.[0] || plans.ex[y[0]]), l = plans.swap[x[0]].filter(a => !here.includes(a[0])), i = l.findIndex(a => a[0] === s?.[0]); swaps[x[0]] = l[i + 1]; show(); body.querySelectorAll('.ex')[plan.list.indexOf(x)].focus({preventScroll:true}) }
      for(let j = 0; j < x[3]; j++) { const k = at++, c = el('button',ticks[k] ? 'y' : ''); c.append(el('i')); c.setAttribute('aria-label',n + ', ' + t.set + ' ' + (j + 1)); c.setAttribute('aria-pressed',ticks[k]); c.style.background = 'none'
        c.onclick = () => { const y = !ticks[k]; for(let m = first; m < first + x[3]; m++) if(y ? m <= k : m >= k) ticks[m] = y; tick() }; sets.append(c) }
      li.append(b,sets); ol.append(li)
    }
    w.append(el('h3','',names(picked)),pill(),bar,ol,go(t.all,() => { clearInterval(auto); auto = setInterval(() => { const i = ticks.indexOf(false); if(i >= 0) ticks[i] = true; tick() },calm ? 1 : 190) }))
    if(picked.length < 2) w.append(el('p','sub',t.more))
  }
  function tick() {
    body.querySelectorAll('.sets button').forEach((b,i) => { b.classList.toggle('y',ticks[i]); b.setAttribute('aria-pressed',ticks[i]) })
    const p = pill(); q('.st')?.replaceWith(p); wake()
    if(ticks.every(Boolean)) { clearInterval(auto); setTimeout(() => { if(!plan || plan.done || !ticks.every(Boolean)) return; plan.done = true; plan.day = day; logged.push({day,tired:plan.tired}); show(true); wake() },calm ? 0 : 650) }
  }
  function setDay(d) {
    day = d; if(plan?.done && d < plan.day) { picked = []; plan = null }
    if(picked.length && !plan?.done) make()
    show(!plan?.done); wake()
  }

  t.days.forEach((d,i) => { const b = el('button','',d); b.setAttribute('aria-label',t.day[i]); b.onclick = () => setDay(i); q('.week5').append(b) })
  for(const id of KEYS) { const b = el('button','',NAME[id]); b.onclick = () => pick(id); q('.keys').append(b) }
  if(gl) {
    init()
    // Safari takes the graphics back from a page in the background: the still picture stands in until it returns.
    cv.addEventListener('webglcontextlost',e => { e.preventDefault(); prog = null; fig.classList.remove('live') })
    cv.addEventListener('webglcontextrestored',() => { init(); wake() })
  }
  show()
  let asked = false
  function fetchPlans() {
    if(plans || asked) return
    asked = true; failed = false
    fetch(path + 'workouts.json?v=' + words.v).then(r => r.json()).then(p => { plans = p },() => { failed = true }).then(() => { asked = false; if(picked.length && !plan) { make(); show(true); wake() } })
  }
  // The turn on arrival waits until the figure is really on the screen.
  new IntersectionObserver((es,o) => { if(es.at(-1).isIntersecting) { seen = true; o.disconnect(); wake() } },{threshold:.4}).observe(fig)
  new IntersectionObserver(es => {
    on = es.at(-1).isIntersecting; if(!on) return
    last = performance.now(); load(0); wake()
    if(prog) for(let i = 0; i < N; i++) setTimeout(load,i * 25,i)
    fetchPlans()
  },{rootMargin:'100% 0px'}).observe(fig)
})()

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

/* 5. The real training mode: tap Set done, the rest winds quickly to its last five seconds, those run in real time, then the next exercise.
   The figures are cut from the app's own screens (scripts/site-home-pictures.py), rows 0 to 11 = 1:59 to 0:09, rows 12 to 16 = 0:05 to 0:01. */
{
  const wind = 1.5, pause = $('#training .pause'), next = $('#training .live .screen > img:last-child'), btn = $('.done'), cue = $('.cue'), again = $('.again')
  let from = null, keys = false
  const layer = n => { pause.style.opacity = n>0 ? 1 : 0; next.style.opacity = n>1 ? 1 : 0 }
  const draw = left => rest(pause,left)
  const reset = () => { from = null; layer(0); btn.hidden = false; again.style.visibility = 'hidden'; cue.textContent = words.gym[0] }
  btn.onclick = () => { keys = btn.matches(':focus-visible'); cue.ariaLive = 'polite'; from = now(); draw(120); layer(1); btn.hidden = true; again.style.visibility = 'hidden'; cue.textContent = words.gym[1] }
  again.onclick = () => { reset(); btn.focus({preventScroll:true}) }
  always.push(() => {
    if(from===null) return
    const t = (now()-from)/1000
    draw(t<wind ? 120-115*ease(t/wind) : Math.max(0,5-(t-wind)))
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
  bar.classList.toggle('light',lights.some(e => { const r = e.getBoundingClientRect(); return r.top<50 && r.bottom>50 }))
  if(y!==last) bar.classList.toggle('away',y>last && y>H*.02); last = y
}
measure(); if(scrollY>H*.5) film = .72
drawHero(); addEventListener('scroll',queue,{passive:true}); addEventListener('resize',measure); addEventListener('load',measure); document.fonts.ready.then(measure)
requestAnimationFrame(tick)
})()
