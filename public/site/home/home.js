// The homepage's one day: a landscape drawn from the sample day's data, moved by the scroll.
// Words, units and the clock come from the page (#words, src/site-home-copy.js), so this file has no language.
(()=>{
const words=JSON.parse(document.querySelector('#words').textContent);

// The muscle figure
const figure = document.querySelector('.fig');
const model = figure.querySelector('img');
const caption = document.querySelector('figcaption');
const statusLine = caption.querySelector('output');
const base = '/site/home/muscles/';
const names = words.muscles.map(m=>m[0]), recovery = words.muscles.map(m=>m[1]);
const rearView = new Set([1,2,3,7,8,9,12,14]);
model.decoding="async";
let frame = 0, drag, map, selectedMuscle=0;
const frames = [];
function loadFrames(){
  if(frames.length) return;
  for(let i=0;i<72;i++){
    const image = new Image();
    image.decoding='async';
    image.dataset.frame=base+'f'+String(i).padStart(2,'0')+'.webp';
    image.onload=()=>{
      if(frame===i&&map)showMuscle(selectedMuscle);
    };
    frames.push(image);
  }
  // Start early and spread decoding across frames. A direct turn can
  // request a specific view immediately, even before this pass reaches it.
  let next=0;
  function preload(){
    const view=frames[next++];
    if(!view.src)view.src=view.dataset.frame;
    view.decode().catch(()=>{});
    if(next<=36)requestAnimationFrame(preload);
  }
  preload();
}
function prepareMap(){
  const ids = new Image();
  ids.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = ids.width;
    canvas.height = ids.height;
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(ids,0,0);
    const pixels=ctx.getImageData(0,0,ids.width,ids.height).data;
    map=Array.from({length:72},(_,n)=>{
      const tile=new Uint8Array(160*250);
      const origin=n%9*160+Math.floor(n/9)*250*ids.width;
      for(let y=0;y<250;y++){
        const row=origin+y*ids.width;
        for(let x=0;x<160;x++)tile[y*160+x]=pixels[(row+x)*4];
      }
      return tile;
    });
    if(frames.length){showMuscle(selectedMuscle);queue()}
  };
  ids.src = '/site/muscles/ids.png';
}
prepareMap();
function turn(n,selected){
  loadFrames();
  frame = (Math.round(n)%72+72)%72;
  const view=frames[frame];
  if(!view.src)view.src=view.dataset.frame;
  if(!live)model.src=view.src;
  showMuscle(selected??(frame>18&&frame<54?2:0));
}
const choices = document.createElement('div');
choices.className = 'choices';
names.forEach((name,id)=>{
  const button = document.createElement('button');
  button.textContent = name;
  button.onclick = ()=>{
    turn(rearView.has(id) ? 36 : 0,id);
  };
  choices.append(button);
});
caption.append(choices);
caption.hidden = false;
function showMuscle(id){
  if(!names[id])return;
  selectedMuscle=id;
  if(live&&map&&!outline(frame,id))return;
  const label=names[id]+', '+recovery[id];
  if(statusLine.textContent!==label)statusLine.textContent=label;
}
if('IntersectionObserver' in window){
  const observer = new IntersectionObserver(entries=>{
    if(entries[0].isIntersecting){loadFrames();observer.disconnect()}
  },{rootMargin:'1600px'});
  observer.observe(figure);
} else loadFrames();
caption.querySelectorAll(':scope > button').forEach((button,i)=>{
  button.onclick = ()=>turn(frame+(i?6:-6));
});
figure.onpointerdown = e=>{
  loadFrames();
  for(const image of frames)if(!image.src)image.src=image.dataset.frame;
  figure.setPointerCapture(e.pointerId);
  drag = {x:e.clientX, start:frame, moved:false};
};
figure.onpointermove = e=>{
  if(!drag) return;
  const dx = e.clientX-drag.x;
  if(Math.abs(dx)>4) drag.moved = true;
  if(drag.moved) turn(drag.start-dx*48/figure.clientWidth);
};
figure.onpointercancel = ()=>drag=null;
figure.onpointerup = e=>{
  const tap = drag && !drag.moved;
  drag = null;
  if(!tap) return;
  if(!map) return;
  const rect = figure.getBoundingClientRect();
  const x = Math.floor((e.clientX-rect.left)*160/rect.width);
  const y = Math.floor((e.clientY-rect.top)*250/rect.height);
  if(x<0 || y<0 || x>=160 || y>=250) return;
  const id = map[frame][y*160+x];
  showMuscle(id);
};

// The sky and the ridges
// The x coordinates of each change in sleep.webp, in its 600px coordinate system.
const stages=[[137,2],[148,3],[174,2],[194,1],[205,0],[207,2],[228,3],[256,2],[281,1],[300,2],[328,3],[345,2],[376,1],[396,0],[402,2],[438,3],[445,2],[474,1],[502,0],[506,2],[534,1],[544,0]];
const clamp=x=>Math.max(0,Math.min(x,1));
const ease=x=>clamp(x)**2*(3-2*clamp(x));
const mix=(a,b,t)=>a+(b-a)*t;
const dark=matchMedia('(prefers-color-scheme:dark)');
const mobile=matchMedia('(max-width:760px)');
const sky=document.querySelector('#sky'), ctx=sky.getContext('2d',{alpha:false});
let seed=89;
function random(){seed=(seed*16807)%2147483647;return seed/2147483647}
const table=Array.from({length:4096},random);
function noise(x){
 const i=Math.floor(x);
 return mix(table[i&4095],table[(i+1)&4095],ease(x-i))-.5;
}
function crags(x){
 let v=0;
 for(let j=1;j<=256;j*=2)v+=noise(x*j)/j**.88;
 return v;
}
function stageAt(x,soft){
 let v=2;
 for(const [at,n] of stages)v=mix(v,n,ease(.5+(x*408+137-at)/soft));
 return v;
}
function gradient(c,y,h,colors){
 const g=c.createLinearGradient(0,y,0,y+h);
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
 return g;
}
const lights=new Map();
function glow(c,x,y,r,color){
 if(c===ctx && r>100){
  const key=color+r;
  if(!lights.has(key)){
   const size=Math.ceil(r*D);
   const patch=surface(2*size,2*size);
   glow(patch,size,size,size,color);
   lights.set(key,patch.canvas);
  }
  const patch=lights.get(key);
  c.save();c.resetTransform();
  c.drawImage(patch,Math.round(x*D)-patch.width/2,Math.round(y*D)-patch.height/2);
  c.restore();return;
 }
 const g=c.createRadialGradient(x,y,0,x,y,r);
 g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
 c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function surface(w,h){
 const el=document.createElement('canvas');
 el.width=Math.ceil(w);el.height=Math.ceil(h);
 return el.getContext('2d');
}
const roomy=matchMedia('(min-width:1000px) and (min-height:501px)');
let W,H,D,layers,grain,stars,starField,background,lastSky,pan=0,alarmLight=0;
function slope(i,x){
 const u=x-.52;
 if(mobile.matches)x=x*.69+.15;
 return .535+i*.079+.115*crags(4*x+i*97)+Math.sin(9*x+2.7*i)*.047-Math.abs(u)**2*.38;
}
function pine(c,x,y,h){
 c.beginPath();c.moveTo(x,y-h);
 for(let k=1;k<=18;k++){
  const t=k/18,w=h*(.02+t*.145)*(.5+random()*.65);
  c.lineTo(x-w,y-h*(1-t));c.lineTo(x-w*.4,y-h*(1.105-t));
 }
 c.lineTo(x,y+3);
 for(let k=18;k>0;k--){
  const t=k/18,w=h*(.02+t*.145)*(.5+random()*.65);
  c.lineTo(x+w,y-h*(1-t));c.lineTo(x+w*.4,y-h*(1.105-t));
 }
 c.fill();
}
function prepare(){
 seed=708;lights.clear();
 W=innerWidth;H=sky.clientHeight;D=Math.min(devicePixelRatio,mobile.matches?1.5:2,Math.sqrt((roomy.matches?1100000:470000)/(W*H)));
 sky.width=Math.ceil(W*D);sky.height=Math.ceil(H*D);ctx.scale(D,D);
 const colors=['#c1cbaa','#97b59d','#70a293','#44857c','#225e59','#113e3f','#082c30'];
 stars=Array.from({length:350},()=>[random()*W,random()*H,random()*1.45]);
 starField=surface(sky.width,sky.height);
 starField.scale(D,D);starField.fillStyle='#fff9db';
 for(const [x,y,size] of stars){
  starField.globalAlpha=size*.6;
  starField.beginPath();starField.arc(x,y,size,0,7);starField.fill();
 }
 grain=surface(180,180);
 let pixels=grain.createImageData(180,180);
 for(let i=0;i<pixels.data.length;i+=4){
  const v=random()*255;
  pixels.data.set([v,v,v,12],i);
 }
 grain.putImageData(pixels,0,0);
 document.querySelector('#grain').style.backgroundImage='url('+grain.canvas.toDataURL()+')';
 background=surface(sky.width,sky.height);lastSky=null;
 layers=colors.map((color,i)=>{
  const c=surface((W+180)*D,1.08*H*D);
  c.scale(D,D);c.translate(90,0);
  const height=x=>H*slope(i,x/W);
  c.beginPath();c.moveTo(-90,H*1.1);
  for(let x=-90;x<=W+90;x++)c.lineTo(x,height(x));
  c.lineTo(W+90,H*1.1);c.fillStyle=color;c.fill();
  if(i>=2)for(let x=-90;x<W+90;x+=.6+random()*i){
   const h=(i-1)**2*(.5+random()*2)*(1+noise(x/80)*1.5);
   pine(c,x,height(x)+3,h);
  }
  if(i===6)for(let j=0;j<85;j++){
   const x=(j%2?W:0)+(random()-.5)*W*.44;
   pine(c,x,H*1.05,H*(.15+random()*.32)*Math.abs(x/W-.5)*2);
  }
  c.globalCompositeOperation='source-atop';
  // Broken strokes following the fold of each slope, then veils of valley mist.
  for(let j=0;j<W*2;j++){
   const x=random()*(W+180)-90,y=height(x)+random()*150;
   c.strokeStyle=random()<.5?'#ffebac12':'#042f3911';
   c.lineWidth=random()*3;c.beginPath();c.moveTo(x,y);
   c.lineTo(x+random()*24-12,y+random()*45);c.stroke();
  }
  c.fillStyle=gradient(c,H*(.49+i*.078),H*.21,['#ffe7a300','#fff6cd'+(i<4?'80':'12')]);
  c.fillRect(-90,0,W+180,H*1.1);
  for(let j=0;j<15;j++){
   c.save();c.scale(1,.22);
   glow(c,random()*W,H*(.59+i*.079+random()*.1)/.22,280,'#fff8cd24');c.restore();
  }
  if(dark.matches){c.fillStyle='#06354588';c.fillRect(-90,0,W+180,H*1.1)}
  return c.canvas;
 });
}
function line(fn,start,end,color,width,fill,painted=false){
 if(start===0)start=-.004;if(end===1)end=1.004;
 const ridge=new Path2D();
 for(let x=start;x<end;x+=1.3/W)ridge.lineTo(x*W,fn(x)*H);
 ridge.lineTo(end*W,fn(end)*H);
 if(fill){
  const area=new Path2D(ridge);
  area.lineTo(end*W,H*1.6);area.lineTo(start*W,H*1.6);
  ctx.fillStyle=fill;ctx.fill(area);
  if(painted){
   ctx.save();ctx.clip(area);
   ctx.globalAlpha*=.46;
   ctx.drawImage(layers[4],-90,-H*.17,W+180,1.18*H);
   ctx.drawImage(layers[6],-90,-H*.10,W+180,1.11*H);
   ctx.restore();
  }
 }
 ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke(ridge);
}
// How far the words cover the sun: 0 beside them, 1 behind them. A phone simply stands in front of it.
function covered(boxes,sx,sy,night){
 const radius=Math.min(.088*W,.085*H)*(1-.45*night);
 let veil=0;
 for(const b of boxes){
  if(b.phone)continue;
  const dx=Math.max(0,b.left-sx*W,sx*W-b.right),dy=Math.max(0,b.top-sy*H,sy*H-b.bottom);
  const [near,far]=roomy.matches?[.8,.6]:[.4,.75];
  veil=Math.max(veil,1-ease((Math.hypot(dx,dy)-radius*near)/(radius*far)));
 }
 return veil;
}
const sleepTrace=t=>.70+(stageAt(t,.3)-1.5)*.05;
function recap(t){
 // Blend only the short gaps. Inside each interval use the original trace.
 const a=.27,b=.30,c=.56,d=.59,e=.86;
 const run=u=>.78+.54*(path(.07+.85*u)-path(.07));
 const gym=u=>.67+.78*(steps(u)-steps(0));
 if(t<a)return sleepTrace(t/a)+.09;
 if(t<b)return mix(sleepTrace(1)+.09,run(0),ease((t-a)/(b-a)));
 if(t<c)return run((t-b)/(c-b));
 if(t<d)return mix(run(1),gym(0),ease((t-c)/(d-c)));
 if(t<e)return gym((t-d)/(e-d));
 return mix(gym(1),.76,ease((t-e)/(1-e)));
}
// The whole night as a chart, drawn as it arrives, between its labels and the edge of the words.
function nightChart(p,deep){
 const start=labelsEnd+.012,end=column[1],far=mix(start,end,ease((p+.6)/.55));
 for(let j=0;j<4;j++){
  ctx.fillStyle=deep?'#defbfa40':'#04362e38';
  ctx.fillRect(start*W,H*(.475+j*.05),(end-start)*W,1);
 }
 if(far>start)line(t=>sleepTrace((t-start)/(end-start))-.15,start,far,deep?'#ffebad':'#094c3c',2.5);
}
function running(p,[l,right]){
 const progress=clamp(p/.93);
 const at=k=>mix(l,right,k),hill=x=>path(.07+.85*(x-l)/(right-l)),u=at(progress);
 for(let k=1;k<=8;k++){
  const m=at(k/8.2);
  ctx.beginPath();ctx.arc(m*W,hill(m)*H,3.5,0,7);
  ctx.strokeStyle='#28584e99';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle=k<=progress*8.2?'#fffad4':'#fff9';ctx.fill();
 }
 line(hill,l,right,'#0e57496b',4);
 line(hill,l,right,'#fff1c8cc',2);
 line(hill,l,u,'#10443a77',7);
 line(hill,l,u,'#ffe79c',4);
 glow(ctx,u*W,hill(u)*H,55,'#ffbd30');
 ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(u*W,hill(u)*H,7,0,7);ctx.fill();
}
function wholeDay([l,right]){
 // Past the day itself the hills run on at both sides.
 const at=u=>mix(l,right,u);
 const trace=x=>{
  const u=(x-l)/(right-l),t=clamp(u),out=Math.abs(u-t);
  return recap(t)+(out?ease(out*3)*(.05+.16*crags(u*2.1)):0);
 };
 line(trace,0,1,'#ffdf95',2,gradient(ctx,H*.56,H*.36,['#286063','#061c2b']),true);
 for(const u of [.125,.375,.625,.875].map(at)){
  const y=trace(u)*H;
  ctx.fillStyle=gradient(ctx,.46*H,y-.46*H,['#fff1c100','#fff1c1']);
  ctx.fillRect(u*W,.46*H,1,y-.46*H);
  glow(ctx,u*W,y,22,'#ffb955');
  ctx.fillStyle='#fffbde';ctx.beginPath();ctx.arc(u*W,y,3.8,0,7);ctx.fill();
 }
}
function paint(name,p,y,night,dusk,lift,sunX,sunY,evening,veil=0,alarm=0,boxes=[],charts=[]){
 const deep=dark.matches;
 const x=sunX*W,z=sunY*H,r=Math.min(W*.088,H*.085);
 const key=[night,dusk,x,z,veil,alarm,alarmLight].join('/');
 if(lastSky!==key){
  lastSky=key;
  if(dusk<1&&night<1){
   ctx.fillStyle=gradient(ctx,0,H,deep?['#103643','#1b474f','#315559','#c88b45']:['#a6d9d3','#e1efda','#fff2cc','#f6ba65']);
   ctx.fillRect(0,0,W+2,H+2);
   glow(ctx,x,z,H*.57,deep?'#deb05e49':'#ffce6199');
  }
  if(dusk&&night<1){
   ctx.globalAlpha=dusk;
   ctx.fillStyle=gradient(ctx,0,H,deep?['#132f3d','#183e40','#844e28']:['#89bcbc','#ffebbb','#ffad48']);ctx.fillRect(0,0,W+2,H+2);
  }
  if(night){
   ctx.globalAlpha=night;
   ctx.fillStyle=gradient(ctx,0,H,['#061429','#0e293d','#285361','#75a999']);ctx.fillRect(0,0,W+2,H+2);
   ctx.save();ctx.resetTransform();
   ctx.globalAlpha=night*(.155+alarm*(.29-.39*alarmLight))/.6;
   ctx.drawImage(starField.canvas,0,0);ctx.restore();
  }
   // Behind the words the disc softens and its light spreads, so the sun shines through from behind.
   const pale=deep||night>.5;
   if(veil&&!pale){ctx.globalAlpha=.55*veil;glow(ctx,x,z,H*.69,'#ffce6199')}
   ctx.globalAlpha=1-(pale?.7:.1)*veil;
   glow(ctx,x,z,(deep?2.45:4)*r,night>.7?'#fff5cd40':deep?'#ffb43da8':'#ffb43dcc');
   ctx.globalAlpha=1-veil;
   glow(ctx,x,z,1.65*r,'#ffecaca8');
   if(veil){
    ctx.globalAlpha=veil*(night>.5?.3:pale?.22:.9);
    glow(ctx,x,z,(night>.5?1.3:1.9)*r,night>.5?'#ffefbf':pale?'#ffb95a':'#fff3cc');
   }
   ctx.globalAlpha=1-(pale?1:.8)*veil;
   ctx.fillStyle=gradient(ctx,z-r,2*r,['#fffef1',night>.7?'#ffecb6':'#ffcf64']);
   ctx.beginPath();ctx.arc(x,z,r*(1-night*.45),0,7);ctx.fill();
  ctx.globalAlpha=1;
  background.drawImage(sky,0,0);
 }else{
  ctx.save();ctx.resetTransform();ctx.drawImage(background.canvas,0,0);ctx.restore();
 }
 for(let i=0;i<7;i++){
  const dx=(pan*3+Math.sin(y/1600)*6)*(i+1);
  const dy=H*(lift-.019*i*Math.sin(y/800));
  // Keep the source and destination on the same pixel grid. Only blit
  // the strip of each mountain that can be visible in this frame.
  const layer=layers[i],left=Math.round((90-dx)*D),top=Math.round(dy*D);
  const a=Math.max(0,Math.floor(H*D*(i===6?.2:.17+i*.055)));
  const h=Math.min(sky.height-top,layer.height)-a;
  if(h>0){
   ctx.save();ctx.resetTransform();
   ctx.drawImage(layer,left,a,sky.width,h,0,a+top,sky.width,h);
   ctx.restore();
  }
  if(i===2||i===4){
   glow(ctx,x,z,H*.49,night>.7?'#75b9df12':deep?'#ffa5330a':'#ffc04b30');
  }
 }
 if(night){
  ctx.globalAlpha=night;
  ctx.fillStyle=gradient(ctx,0,H,['#05142600','#05142696','#031a33d4']);
  ctx.fillRect(0,0,W+2,H+2);
  ctx.globalAlpha=night;for(let i=0;i<75;i++){
   const [u,v,size]=stars[i];
   ctx.fillStyle='#fffae42e';ctx.fillRect(u,v*.61,size,size);
  }
  ctx.globalAlpha=1;
 }
 // The last daylight recedes upward while the bedtime copy enters from below.
 if(evening>0&&evening<1.24){
  const front=evening*H;
  if(!deep){
   ctx.globalAlpha=ease((1-evening)*3)*ease(evening*3.1);
   ctx.fillStyle=gradient(ctx,front-.33*H,.33*H,['#fff0c1','#ffe9b6bf','#ffe4a000']);
   ctx.fillRect(0,0,W+2,H+2);
   if(evening>=.6){
    // The sun stays in that daylight until the night coming from below swallows it.
    ctx.globalAlpha*=1-veil*.6;
    glow(ctx,x,z,4*r,'#ffb43dcc');
    ctx.fillStyle=gradient(ctx,z-r,2*r,['#fffef1','#ffcf64']);
    ctx.beginPath();ctx.arc(x,z,r,0,7);ctx.fill();
   }
  }
  ctx.globalAlpha=ease((1.24-evening)*4.5)*ease(evening*3);
  ctx.fillStyle=gradient(ctx,front-.19*H,.245*H,['#11546700','#154154b8','#0f2c40f5']);
  ctx.fillRect(0,0,W+2,H+2);ctx.globalAlpha=1;
 }
 if(night&&evening<.6){
  // The moon comes up inside the night, right after the sun is gone.
  const up=evening>0?ease((.6-evening)*7):night;
  ctx.globalAlpha=up*(1-.4*veil);glow(ctx,x,z,H*.37,'#9bdefb44');
  if(veil){ctx.globalAlpha=up*veil*.25;glow(ctx,x,z,1.15*r,'#ffefbf')}
  ctx.globalAlpha=up*(1-veil);
  ctx.beginPath();ctx.arc(x,z,r*.55,0,7);ctx.fillStyle='#ffefbf';ctx.fill();
  ctx.globalAlpha=1;
 }
 const fade=ease((p+.5)*8)*(1-ease((p-1)*(name==='horizon'?16:name==='ridge'?2.6:3.5)));
 ctx.save();
 if(charts.some(c=>c[0]===name))name='';
 const drift=H*(clamp(p)-p);
 ctx.globalAlpha=fade;
 p=clamp(p);
 if(alarm){
  ctx.globalAlpha=alarm;
  ctx.fillStyle=gradient(ctx,.42*H,.58*H,alarmLight<.54?['#08203b00','rgba(0,15,37,'+(.78-alarmLight*1.44)+')']:['#2a888b00','rgba(69,151,154,'+((alarmLight-.54)*.98)+')','rgba(255,194,109,'+((alarmLight-.54)*1.9)+')']);
  ctx.fillRect(0,0,W+2,H+2);
  ctx.globalAlpha=fade;
 }
 if(name==='ridge'||name==='run'||name==='horizon')ctx.translate(0,drift);
 if(name==='ridge'){
  const sink=ease((p-.39)/.48),start=mix(mobile.matches?.155:.085,0,sink);
  const ridge=t=>sleepTrace((t-start)/(1-start))-.15*(1-sink);
  if(sink<1){
   ctx.globalAlpha=fade*(1-sink);
   for(let j=0;j<4;j++){
    ctx.fillStyle=deep?'#defbfa40':'#04362e38';
    ctx.fillRect(start*W,H*(.475+j*.05),W,1);
   }
  }
  ctx.globalAlpha=fade*sink;
  line(ridge,start,1,'#ffecb6',2,gradient(ctx,H*.58,H*.42,['#548a76','#1b554e','#062932']),true);
  ctx.globalAlpha=fade;
  line(ridge,start,1,deep||sink>.42?'#ffebad':'#094c3c',2.5);
 }
 if(name==='run')running(p,[.07,.92]);
 if(name==="training"){
  ctx.globalAlpha*=ease((evening-.98)*9);
  const stair=t=>mix(.875+.014*crags(t*5),steps(t)+.18,ease(p*2));
  line(stair,0,1,'#ffde8a',2,gradient(ctx,H*.7,H*.3,['#468a77aa','#0a3334']));
  for(let i=0;i<18;i++){
   const u=(i+.5)/18;
   if(p*36>i)glow(ctx,W*u,stair(u)*H,15,'#ffedab');
  }
 }
 if(name==='horizon')wholeDay([0,1]);
 ctx.restore();ctx.globalAlpha=1;
 // On a computer each chart keeps to the column and travels with its own words, whichever scene is active.
 for(const [chart,at] of charts){
  ctx.save();
  ctx.globalAlpha=chart==='ridge'?1:ease((at+.5)*8)*(chart==='run'?1-ease((at-1)*2.4):1);
  ctx.translate(0,H*(clamp(at)-at));
  if(chart==='ridge')nightChart(at,deep);
  else if(chart==='run')running(clamp(at),column);
  else wholeDay(column);
  ctx.restore();
 }
 // A single, full-width wash at the foot of the landscape during transitions.
 const lower=boxes.reduce((v,b)=>b.phone||b.night||b.top>=H+80?v:
  Math.max(v,ease((b.bottom/H-(deep?.55:.71))*6)*ease((H+80-b.top)/80)),0);
 if(lower){
  ctx.fillStyle=gradient(ctx,.41*H,.38*H,deep?['#06233100','#06233165','#062331c9']:['#fff3cf00','#fff3cf64','#fff3cfca']);
  // The wash leaves out a sun nobody covers and closes over it as the words come in front.
  const hole=new Path2D(),disc=new Path2D();disc.arc(x,z,r,0,7);
  hole.rect(0,0,W+2,H+2);hole.addPath(disc);
  ctx.globalAlpha=lower;ctx.fill(hole,'evenodd');
  ctx.globalAlpha=lower*Math.max(veil,ease(night*3));ctx.fill(disc);
  ctx.globalAlpha=1;
 }
}

// The two original coach illustrations.
const path=t=>.86-.30*t+.049*Math.sin(13*t)+.014*Math.sin(29*t);
const steps=t=>.71-.009*Math.min(17,Math.floor(t*18))+.02*crags(t*5);
function stroke(c,x,y,u,v,col,width){
 c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
}
function road(t){return 262+Math.sin(7*t)*95*t**.6-28*t}
function backdrop(kind,day){
 seed=4321+day*43;
 const c=surface(560,700),gym=kind==='gym';
 const ink=gym?'#125739':'#bb5c06';
 c.fillStyle=gradient(c,0,500,gym?['#092e30','#358773','#c5dc9a']:['#43251d','#e99958','#ffe291']);
 c.fillRect(0,0,560,700);
 const x=day%2?386:171;
 glow(c,x,304,189,'#fff0abdc');
 c.fillStyle='#fff9d1';c.beginPath();c.arc(x,304,45,0,7);c.fill();
 for(let i=0;i<5;i++){
  const y=u=>328+i*29+crags(u/125+i*12+day*19)*56+33*Math.sin(u/119+i*2)-Math.abs(u-280)*.14;
  c.beginPath();c.moveTo(0,700);
  for(let u=0;u<=560;u+=2)c.lineTo(u,y(u));
  c.lineTo(560,700);c.closePath();
  c.fillStyle=gradient(c,265+i*35,168,[ink,'#fce5b5']);c.globalAlpha=.4+i*.12;c.fill();
  if(i>=2)for(let u=0;u<560;u+=3)pine(c,u,y(u)+4,random()*i*8);
 }
 c.globalAlpha=1;

 c.fillStyle=gradient(c,382,300,[!gym?'#975037':'#19584c',!gym?'#361e1c':'#08232a']);
 c.beginPath();c.moveTo(0,359);c.quadraticCurveTo(295,445,560,352);c.lineTo(560,700);c.lineTo(0,700);c.fill();
 if(!gym){
  for(let j=0;j<=325;j++){
   const t=j/325,w=3+60*t**1.25+8*noise(j/7),u=road(t);
   stroke(c,u-w,375+j,u+w,375+j,'#b96c36',2);
   for(const dir of [-1,1])stroke(c,u+dir*w,375+j,u+dir*(w+t*6),375+j,'#df9045',2);
  }
 }
 c.fillStyle=gym?'#0c3835':'#46281b';
 if(!gym)for(let j=0;j<720;j++){
  const t=random(),u=road(t)+(random()>.5?1:-1)*(12+t*72+random()*140);
  pine(c,u,386+t*325,random()*30*t);
 }
 for(let j=0;j<110;j++){
  const u=random()*560;
  if(Math.abs(u-280)>196)pine(c,u,440+random()*260,random()*119);
 }
 for(let i=0;i<38000;i++){
  c.fillStyle=random()>.5?'#23142a13':'#fffbd71c';c.fillRect(random()*560,random()*700,random()*3,1+random()*2);
 }
 c.fillStyle=gradient(c,0,275,['#05161fd6','#05161fa1','#05161f00']);c.fillRect(0,0,560,275);
 return c.canvas;
}
function saturday(sat){
 sat.width=560;sat.height=700;
 const c=sat.getContext('2d');
 c.drawImage(backdrop('run',5),0,0);
 for(let j=0;j<10;j++){
  const t=1-j*.096,side=j%2?1:-1;
  c.save();
  c.translate(road(t)+side*(6+23*t),374+t*287);
  c.scale(t+.18,t+.18);c.rotate(-.8*Math.cos(t*7)*t+side*.17);
  c.fillStyle='#fff3c1';c.shadowColor='#ffad3b';c.shadowBlur=15;
  for(const [dy,r] of [[-10,15],[13,7]]){
   c.beginPath();c.ellipse(0,dy,8,r,0,0,7);c.fill();
  }
  c.restore();
 }
}
function sports(){
 const [trail,sat]=all('.fact canvas');
 const c=trail.getContext('2d');trail.width=560;trail.height=700;
 c.drawImage(backdrop('gym',2),0,0);
 saturday(sat);
 const plate=surface(560,700);plate.drawImage(trail,0,0);
 trail.trace=p=>{
  c.drawImage(plate.canvas,0,0);
  const a=.1+.78*p;
  c.beginPath();
  for(let t=.06;t<=a;t+=.002)c.lineTo(t*560,path(t)*600);
  c.lineWidth=7;c.strokeStyle='#ffe093';c.stroke();
  glow(c,a*560,path(a)*600,70,'#fff3b7');
  c.fillStyle='#fff9df';c.beginPath();c.arc(a*560,path(a)*600,10,0,7);c.fill();
 };
 trail.trace(1);
}
function coach(p){
 const a=ease((p-.08)/.38),absorb=ease((p-.36)/.15);
 const pair=$('.orbit');
 pair.style.setProperty('--charge',absorb);
 pair.style.transform='scale('+(1+.09*Math.sin(absorb*Math.PI))+')';
 pair.style.filter='brightness('+(1+.085*absorb)+')';
 all('.fact').forEach((el,i)=>{
  const plot=el.querySelector('canvas');
  if(!i)plot.trace(.35+.65*a);
  el.style.setProperty('--pulse',absorb);
  const distance=pair.offsetLeft+pair.offsetWidth/2-el.offsetLeft-el.offsetWidth/2;
  el.style.setProperty('--travel',distance*a+'px');
  el.style.setProperty('--signal',Math.sin(a*Math.PI));
 });
 all('#coach h2 span').forEach((el,i)=>{
  show(el,i<3?1:ease((p-.5-(i-3)*.07)*10));
 });
}

// The scenes
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const reduced=matchMedia('(prefers-reduced-motion:reduce)');
const live=!reduced.matches;
document.body.classList.toggle('live',live);
reduced.onchange=()=>location.reload();
function show(el,t){el.style.opacity=t;el.style.visibility=t>0?'visible':'hidden'}
// Words only fade: a screen reader reads them wherever the page is scrolled.
function fade(el,t){el.style.opacity=t;el.style.pointerEvents=t>0?'':'none'}
function reveal(el,v){el.style.clipPath='inset(0 0 0 '+clamp(v)*100+'%)'}
function wipe(el,v){el.style.background='conic-gradient(transparent '+360*clamp(v)+'deg,var(--cover) 0deg)'}
function touch(el,p){show(el,Math.sin(Math.PI*clamp(p))*.89)}
// Only Today runs on a timer. The other screen clips are functions of
// scroll progress and can be replaced individually with recorded footage.
function today(p,t){
 const a=ease((p-.18)/.21);
 show($('.intro'),mobile.matches?1:clamp(1-2*a));fade($('.morning'),mobile.matches?1:clamp(2*a-1));
 if(roomy.matches){fade($('.now-facts'),clamp(1-2*a));fade($('.night-facts'),clamp(2*a-1))}
 const q=ease((p-.25)/.29);
 const sleep=$('#sleep-screen');
 show(sleep,q>0?1:0);sleep.style.clipPath='circle('+114*q+'% at 20% 62%)';
 touch($('#today .touch'),(p-.1)*6);
 const v=ease(t/1550);
 $('.score').textContent=Math.round(78*v);show($('.score'),v<1?1:0);
 all('.ring').forEach((el,i)=>wipe(el,ease((t-150*i)/1700)));
 const coach=$('.write'),l=clamp((t-1500)/2250)*3,n=Math.floor(l);
 coach.style.clipPath='polygon('+((l-n)*100)+'% '+n*33+'%,100% '+n*33+'%,100% 100%,0 100%,0 '+(n+1)*33+'%,'+(l-n)*100+'% '+(n+1)*33+'%)';
 show(coach,l<3?1:0);
 const arc=$('.arc'), sweep=clamp((p-.46)*3)*176;
 arc.style.background='conic-gradient(from 272deg,transparent '+sweep+'deg,var(--cover) 0 176deg,transparent 0)';
 show(arc,sweep<176?1:0);
 reveal($('.plot'),(p-.53)*2.5);
}
function food(p){
 const step=p<.24?0:p<.6?1:2;
 if(food.step===step)return;
 food.step=step;
 const kcal=$('.kcal');
 kcal.textContent=words.targets[step];
 show(kcal,step<2?1:0);show($('.tally'),step<2?1:0);
 show($('.earned'),step<1?1:0);show($('.bar-run'),step<1?1:0);show($('.bar-gym'),step<2?1:0);show($('.planned'),step<2?1:0);
 all('.sum div').forEach((el,i)=>show(el,i<=step?1:0));
 show($('.sum strong'),step===2?1:0);show($('#food .row div:last-child'),step===2?1:0);
}
// The app's own screens: the set, ten seconds of the rest after another, the next set.
const rests=all('.rests img');
function gym(p){
 const set=p>.2,rest=p>.51&&p<.87;
 show($('#training-set-screen'),set?1:0);
 show($('#training-rest-screen'),rest?1:0);
 show($('#training-set-2-screen'),p>=.87?1:0);
 touch($('#gym-day-screen .touch'),(p-.08)*8);
 touch($('#training-set-screen .touch'),(p-.36)*7);
 const step=Math.min(rests.length-1,Math.floor(clamp((p-.51)/.36)*rests.length));
 if(gym.step===step)return;
 gym.step=step;
 rests.forEach((el,i)=>el.classList.toggle('on',i===step));
}
function bedtime(p){
 const u=1-ease(p*1.35);show($('.track'),u>0?1:0);
 $('.track').style.setProperty('--early',u*27+'deg');
 $('.luna').style.transform='rotate('+(-u*27)+'deg)';
 show($('.luna'),u>0?1:0);
}
let manual=false,lastMuscle;
// Read the current 160 x 250 ID tile. Average the right-hand pixels
// of the selected muscle to anchor its leader line as the figure turns.
function muscles(p){
 if(manual||!map)return;
 loadFrames();
 const rot=ease((p-.22)*2);
 const n=Math.round(rot*36);
 const id=p<.28?0:p<.54?3:p<.8?1:2;
 if(frame!==n)turn(n,id);else showMuscle(id);
}
function outline(n,id){
 const key=n+'/'+id+'/'+dark.matches+'/'+mobile.matches;
 if(key===lastMuscle)return true;
 const view=frames[n];
 // Retain the previous complete drawing until the next view is available.
 if(!view?.complete||!view.naturalWidth)return false;
 lastMuscle=key;
 const c=$('.fig canvas').getContext('2d');
 if(c.canvas.width!==768){c.canvas.width=768;c.canvas.height=750;c.scale(.75,.75)}
 c.clearRect(0,0,1024,1000);
 c.drawImage(view,192,0,640,1000);
 model.style.opacity=0;
 const data=map[n];
 // Anchor on a real pixel of the muscle, the one nearest to its centre on the right.
 let right=[],any=[];
 for(let i=0;i<40000;i++)if(data[i]===id)(i%160>=80?right:any).push(i);
 const spots=right.length?right:any;
 if(!spots.length)return true;
 const mx=spots.reduce((v,i)=>v+i%160,0)/spots.length,my=spots.reduce((v,i)=>v+Math.floor(i/160),0)/spots.length;
 let best=1e9,x=0,y=0;
 for(const i of spots){
  const u=i%160,v=Math.floor(i/160),d=(u-mx)**2+(v-my)**2;
  if(d<best){best=d;x=194+u*4;y=2+v*4}
 }

 const ink=dark.matches?'#fff5d6':'#134735';
 c.strokeStyle=ink;c.lineWidth=2;c.beginPath();c.moveTo(x,y);c.lineTo(765,y-65);c.lineTo(990,y-65);c.stroke();
 c.fillStyle=ink;c.beginPath();c.arc(x,y,7,0,7);c.fill();
 c.fillStyle=ink;c.font=mobile.matches?'600 43px system-ui':'600 37px system-ui';c.textAlign='right';
 c.fillText(names[id],990,y-85);
 c.font=mobile.matches?'400 38px system-ui':'400 31px system-ui';c.fillText(recovery[id][0].toUpperCase()+recovery[id].slice(1),990,y-(mobile.matches?20:26));
 return true;
}
function takeOver(){manual=true}
caption.addEventListener('click',takeOver);
figure.addEventListener('pointermove',()=>{if(drag?.moved)takeOver()});
figure.addEventListener('pointerup',takeOver);
const slider=$('.clock input'),ring=$('.handle');
function time(m){
 m=(m+1440)%1440;
 const minutes=String(m%60).padStart(2,'0');
 if(words.hours24)return Math.floor(m/60)+':'+minutes;
 return (Math.floor(m/60)%12||12)+':'+minutes+(m<720?' AM':' PM');
}
function point(m){
 const a=m*Math.PI/720;
 return [360+329*Math.sin(a),360-329*Math.cos(a)].join(' ');
}
const grips=Array.from({length:2},()=>{
 const grip=document.createElement('span');
 grip.className='grip';grip.setAttribute('aria-hidden','true');
 $('.clock').append(grip);
 return grip;
});
slider.disabled=false;
slider.oninput=()=>{
 const m=240+slider.value*5;
 grips.forEach((g,i)=>{
  const [x,y]=point(m-545*i).split(' ');
  g.style.left=x/7.2+'%';g.style.top=y/7.2+'%';
 });
 slider.setAttribute('aria-valuetext',time(m));
 $('.solar').setAttribute('transform','translate('+point(m)+')');
 $('.lunar').setAttribute('transform','translate('+point(m-545)+')');
 $('.sleepArc').setAttribute('d','M'+point(m-545)+'A329 329 0 0 1 '+point(m));
 all('.clock output').forEach((el,i)=>el.textContent=time(m-545*i));
 alarmLight=slider.value/72;queue();
};
function minutesAt(e){
 const b=$('.clock').getBoundingClientRect();
 return (1440+Math.atan2(e.clientX-b.left-b.width/2,b.top+b.height/2-e.clientY)*720/Math.PI)%1440;
}
function setAlarm(m){
 slider.value=Math.round((m-240)/5);slider.oninput();
}
ring.onpointerdown=e=>{
 if(e.pointerType==='touch'||e.button)return;
 const m=minutesAt(e);
 if(m>=240&&m<=600)setAlarm(m);
};
for(const grip of grips){
 let offset;
 grip.onpointerdown=e=>{
  if(!e.isPrimary||e.button)return;
  e.preventDefault();grip.setPointerCapture(e.pointerId);
  offset=240+slider.value*5-minutesAt(e);
 };
 grip.onpointermove=e=>{
  if(!grip.hasPointerCapture(e.pointerId))return;
  const m=minutesAt(e)+offset;
  setAlarm(m+1440*Math.round((420-m)/1440));
 };
}
// On a touch screen, also one turned on its side, the button opens the App Store; on a computer it shows the code.
const touchScreen=matchMedia('(max-width:760px),(pointer:coarse)');
// The heading counts the kilometres; its name stays the whole run.
$('#run h2').setAttribute('aria-label',$('#run h2').textContent.trim());
function links(){
 all('a.button').forEach(link=>{
  const store=$('.download a');if(!store)return;
  link.href=touchScreen.matches?store.href:'#download';
  link.onclick=()=>{
   if(!touchScreen.matches){
    const badge=$('.download');badge.classList.remove('flash');
    requestAnimationFrame(()=>badge.classList.add('flash'));
   }
  };
 });
}
function edges(){
 const poly=['-2% 102%'];
 for(let i=-4;i<=204;i++)poly.push((i*.5)+'% '+(48+crags(i/27)*56)+'%');
 poly.push('102% 102%');
 document.body.style.setProperty('--crest','polygon('+poly.join(',')+')');
}
function measure(s){
 const stage=s.el.querySelector('.stage'),rect=stage.getBoundingClientRect();
 const seat=s.el.querySelector('.seat');
 if(mobile.matches&&seat){
  s.pin=seat.getBoundingClientRect().top-rect.top-parseFloat(getComputedStyle(seat.querySelector(".phone")).top);
  const phone=seat.querySelector('.phone');
  s.track=seat.offsetHeight-phone.offsetHeight;
 }
 if(seat){
  const ph=seat.querySelector('.phone'),r=ph.getBoundingClientRect();
  s.device={left:r.left,right:r.right,height:r.height,top:s.track?parseFloat(getComputedStyle(ph).top):r.top-rect.top};
 }
 s.boxes=[];
 if(s.el.classList.contains('cut'))return;
 for(const el of s.el.querySelectorAll('h1,h2,p,b,.side,.key span,.sum,.levels,.sports,.download,.button,.clock')){
  if(!el.offsetHeight||el.closest('.phone'))continue;
  const r=el.getBoundingClientRect();
  let left=r.left,right=r.right;
  if(el.matches('h1,h2,p,b,.sports')){
   const range=document.createRange(),walk=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),runs=[];
   while(walk.nextNode()){
    range.selectNodeContents(walk.currentNode);
    runs.push(...Array.from(range.getClientRects()).filter(t=>t.width>0));
   }
   if(runs.length){left=Math.min(...runs.map(t=>t.left));right=Math.max(...runs.map(t=>t.right))}
  }
  s.boxes.push({left,right,clock:el.matches(".clock"),top:r.top-rect.top,bottom:r.bottom-rect.top,night:s.el.classList.contains('night'),id:s.id});
 }
}
let lastPaint,lastDark,scenes,scheduled=false,started=null,labelsEnd=0,column=[0,1],span=1;
function size(){
 const anchor=live&&W!==innerWidth&&scenes?.find(s=>s.start<=scrollY&&s.start+s.length>scrollY);
 const fraction=anchor&&(scrollY-anchor.start)/anchor.length;
 if(live&&(W!==innerWidth||H!==sky.clientHeight||lastDark!==dark.matches)){lastDark=dark.matches;lastPaint=null;prepare()}
 scenes=all('.scene').map(el=>({el,id:el.id,start:el.offsetTop,length:el.offsetHeight,h:el.querySelector('.stage').offsetHeight}));
 if(anchor){
  const updated=scenes.find(s=>s.id===anchor.id);
  scrollTo(0,updated.start+fraction*updated.length);
 }
 span=sky.clientWidth;labelsEnd=$('.levels').getBoundingClientRect().right/span;
 const box=$('#ridge .layout').getBoundingClientRect();column=[box.left/span,box.right/span];
 links();scenes.forEach(measure);lastPaint=null;queue();
}
// Use document positions, never wheel deltas. A scene can be entered
// from either end via a link, scroll restoration or keyboard navigation.
function render(t){
 scheduled=false;
 const y=scrollY;
 if(started===null)started=t;
 if(!live)return;
 let active;const boxes=[];
 for(const s of scenes){
  const pos=y-s.start;
  if(pos<-H||pos>s.length)continue;
  const p=clamp((pos-(s.pin||0))/Math.max(1,s.track||s.length-s.h));
  const top=s.track?-pos:Math.max(-pos,0)+Math.min(0,s.length-s.h-pos);
  if(s.device){
   const d=s.device;
   const start=s.track?d.top+Math.max(0,s.pin-pos)+Math.min(0,s.pin+s.track-pos):d.top+top;
   boxes.push({...d,phone:true,top:start,bottom:start+d.height});
  }
  for(const b of s.boxes)if(top+b.bottom>-90&&top+b.top<H+90)
   boxes.push({...b,top:b.top+top,bottom:b.bottom+top});
  if(!active||pos>-H*.5)active={...s,p,pos};
  // Once a sequence is at its endpoint, scrolling the next section
  // should not rewrite its text, recalculate layout or replay its clip.
  const playing=s.id==='today'&&t-started<3800;
  if(!playing&&s.last===p&&s.id!=='muscles')continue;
  s.last=playing?null:p;
  switch(s.id){
   case 'today':today(p,t-started);if(t-started<3800)queue();break;
   case 'ridge':if(!roomy.matches)s.el.style.setProperty('--labels',1-ease((p-.34)*6));break;
   case 'run':
    $('#run span').textContent=(8.2*clamp(p/.93)).toFixed(1).replace('.',words.point);
    fade($('#run p'),p>=.93?1:0);fade($('#run .side'),ease((p-.8)*6));break;
   case 'food':food(p);break;
   case 'muscles':muscles(p);break;
   case 'coach':coach(p);break;
   case 'training':gym(p);break;
   case 'health':bedtime(p);
  }
 }
 if(!active)return;
 const {id,p,pos,length,h}=active;
 if((id==='coach'&&pos<=0)||(id==='muscles'&&pos>=length-H))return;
 if(['muscles','coach'].includes(id)&&pos>=0&&pos<=length-H)return;
 const stamp=[id,y,pan,alarmLight].join('/');
 if(stamp===lastPaint)return;
 lastPaint=stamp;
 const at=name=>(y-scenes.find(s=>s.id===name).start)/H;
 let night=ease((at('health')+.86)*1.3),dusk=ease(at('training')+1);
 if(id==='end'){night=0;dusk=0}
 const small=mobile.matches;
 const sun=small?.81:.502;
 let sx=sun,sy=.55,lift=.275;
 const wide=ease(at('ridge')+1)-ease(at('food')+1);
 sx=mix(sun,.82,wide);sy=mix(.719,.35,wide);lift-=.12*wide;const chart=ease(at('ridge')+1)-ease(at('week')+1);
 lift+=chart*(small?.24:.12);
 // The week's phone stands on the left, so the sun waits between it and the words.
 const plan=ease(at('week')+1)-ease(at('run')+1);
 sx=mix(sx,small?.9:.435,plan);sy=mix(sy,.6,plan);
 const foodArc=ease(at('food')+1);
 if(at('food')>-1&&at('muscles')<.7){
  sx=mix(.82,small?.91:.79,foodArc);sy=mix(.35,small?.54:.127,foodArc);
 }
 if(at('training')>-1){
  const next=ease(at('health')+1);
  sx=small?.12:mix(.44,.501,next);sy=mix(.63,.275,next);
  const a=ease(at('alarm')+1)-ease(at('horizon')+1);
  sx=mix(sx,small?.09:.445,a);sy=mix(sy,(small?.41:.18)-alarmLight*.16,a);
  night=clamp(night-a*alarmLight*.19);
  const last=ease(at('horizon')+1);
  sx=mix(sx,.87,last);sy=mix(sy,.5,last);lift-=.2*last;
 }
 // On a computer the sun stands behind the edge of the phone and lights it from there.
 if(roomy.matches){
  const edge=(name,side)=>scenes.find(s=>s.id===name).device[side]/span;
  const go=name=>ease(at(name)+1);
  const tuck=.3*Math.min(.088,.085*H/W);
  sx=mix(edge('today','left'),.5,go('ridge'));sy=mix(.6,.17,go('ridge'));
  sx=mix(sx,edge('week','left'),go('week'));sy=mix(sy,.24,go('week'));
  sx=mix(sx,.8,go('run'));sy=mix(sy,.35,go('run'));
  sx=mix(sx,edge('food','right')-tuck,go('food'));sy=mix(sy,.2,go('food'));
  if(at('training')>-1){
   sx=mix(edge('training','right')-tuck,edge('health','left'),go('health'));sy=.24;
   sx=mix(sx,.47,go('alarm'));sy=mix(sy,.17-alarmLight*.1,go('alarm'));
   sx=mix(sx,mix(...column,.87),go('horizon'));sy=mix(sy,.53,go('horizon'));
  }
 }
 if(id==='end'){sx=.5;sy=.78-.24*ease(at('end')+.95);lift=.14}
 // Let the hills descend into the gutter as the next title comes up.
 for(const name of ['ridge','week','food','run','health','alarm','horizon']){
  const t=-at(name);
  if(t>0&&t<1)lift+=.105*ease(t*3)*ease((1-t)*3);
 }
 const travel=(p,pos,length,h)=>p>0&&p<1?p:pos<0?pos/H:pos>length-h?1+(pos-length+h)/H:p;
 const progress=travel(p,pos,length,h);
 const charts=roomy.matches?scenes.filter(s=>['ridge','run','horizon'].includes(s.id)&&y-s.start>-H&&y-s.start<s.length)
  .map(s=>[s.id,travel(clamp((y-s.start)/Math.max(1,s.length-s.h)),y-s.start,s.length,s.h)]):[];
 const near=at('run');
 if(roomy.matches){if(near>-1&&near<0)sy+=.15*ease(-near*3)*ease((1+near)*3)}
 else if(id==='run'&&pos<0)sy+=.15*ease(-pos/H*3);
 // The night rises over the sun, then the moon climbs with its edge.
 const evening=at('health');
 if(evening>-1&&evening<0){
  sy=evening<=-.6?mix(roomy.matches?.24:.63,.69,ease((evening+1)/.4)):Math.max(roomy.matches?.24:.275,.15-evening);
 }
 const veil=covered(boxes,sx,sy,night);
 const alarm=clamp(1-Math.abs(at('alarm')));
 paint(id,progress,y,night,dusk,lift,sx,sy,-evening,veil,alarm,boxes,charts);
}
function queue(){if(!scheduled){scheduled=true;requestAnimationFrame(render)}}
edges();sports();size();slider.oninput();
document.fonts.ready.then(size);addEventListener('load',size);
document.querySelectorAll('details').forEach(d=>d.addEventListener('toggle',size));

addEventListener('resize',size);dark.onchange=size;
addEventListener('scroll',queue,{passive:true});
addEventListener('pointermove',e=>{if(!mobile.matches&&e.pointerType==='mouse'){pan=e.clientX/W-.5;queue()}});
})();
