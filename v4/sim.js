// Isle of Whims v2 — island simulation. No DOM in this file; it runs in the browser and in Node tests.
// Map units: the island lives in a 100 x 100 square. Heights: >0 land, <0 water, relative to sea level S.sea.

const FATES=[
  {id:'fox_rabbit',text:'The fox catches a rabbit'},
  {id:'croc_human',text:'The crocodile catches the human'},
  {id:'croc_fox',text:'The crocodile catches the fox'},
  {id:'croc_rabbit',text:'The crocodile catches a rabbit'},
  {id:'carrots',text:'The rabbits eat 8 carrots'},
  {id:'peace',text:'Nobody is caught before nightfall'},
];
const OUTCOME={fox_rabbit:'The fox caught a rabbit.',croc_human:'The crocodile caught the human.',croc_fox:'The crocodile caught the fox.',
  croc_rabbit:'The crocodile caught a rabbit.',carrots:'The rabbits ate their seventh carrot.',peace:'Night fell. Nobody was caught.'};
const DAY=150, CARROT_GOAL=8, CROC_REACH=0.1, CROC_LUNGE=0.22;
const KIND={
  rabbit:{sight:23,walk:6,sprint:14,stam:5,hungerRate:1.1,name:'a rabbit',size:3.4},
  fox:{sight:25,walk:5.2,sprint:12,stam:3.5,hungerRate:0.8,name:'the fox',size:5.4},
  human:{sight:35,walk:4.5,sprint:9,stam:5,hungerRate:0.5,name:'the human',size:3.6},
  croc:{sight:20,walk:4,sprint:11,stam:1.6,hungerRate:1,name:'the crocodile',size:9},
};
// Personalities: each round two species get a trait. Effects are applied in spawn().
const TRAITS={
  fox:[{id:'bold',text:'the fox is bold'},{id:'timid',text:'the fox is timid'}],
  croc:[{id:'lazy',text:'the crocodile is lazy'},{id:'ravenous',text:'the crocodile is ravenous'}],
  human:[{id:'careless',text:'the human is careless'},{id:'cautious',text:'the human is cautious'}],
  rabbit:[{id:'greedy',text:'the rabbits are greedy'},{id:'skittish',text:'the rabbits are skittish'}],
};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const rand=(a,b)=>a+Math.random()*(b-a);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
let S=null;
let emitLog=()=>{}, onEnd=()=>{};

// ---------- Geography (fixed, so players can learn the island) ----------
const RIVER=[[40,0],[41,16],[37,30],[39,44],[35,58],[38,72],[36,86],[39,100]];
function riverX(y){
  if(y<=RIVER[0][1])return RIVER[0][0];
  for(let i=1;i<RIVER.length;i++){const a=RIVER[i-1],b=RIVER.at(i);if(y<=b[1]){const t=(y-a[1])/(b[1]-a[1]);return a[0]+(b[0]-a[0])*t}}
  return RIVER.at(-1)[0];
}
function islandH(x,y){
  const dx=(x-47.5)/1.08,dy=y-50,r=Math.hypot(dx,dy),a=Math.atan2(dy,dx); // stretched east-west to fill a TV
  const edge=37+4*Math.sin(3*a+0.7)+2.5*Math.sin(5*a+2)+1.5*Math.sin(9*a+1);
  return 1-r/edge+0.05*Math.sin(x*0.23+1)*Math.cos(y*0.19);
}
function riverW(y){return 2.3+1.2*clamp(1-islandH(riverX(y),y)*3,0,1)}
function H(x,y){
  const b=islandH(x,y);if(b<-0.25)return b;
  const d=Math.abs(x-riverX(y)),w=riverW(y);
  if(d<w)return Math.min(b,-0.08-0.06*(1-d/w));
  if(d<w+1.4)return Math.min(b,0.045);
  if(d<w+4.5)return Math.min(b,0.045+(d-w-1.4)/3.1*(Math.max(b,0.05)-0.045));
  return b;
}
const BRIDGE_Y=44;
const LOG={a:{x:riverX(BRIDGE_Y)-riverW(BRIDGE_Y)-0.9,y:BRIDGE_Y+0.6},b:{x:riverX(BRIDGE_Y)+riverW(BRIDGE_Y)+0.9,y:BRIDGE_Y-0.6}};
const SIDE_CENTRE=[{x:24,y:50},{x:63,y:50}];
function segDist(p,a,b){const vx=b.x-a.x,vy=b.y-a.y,t=clamp(((p.x-a.x)*vx+(p.y-a.y)*vy)/(vx*vx+vy*vy),0,1);return Math.hypot(p.x-a.x-vx*t,p.y-a.y-vy*t)}
const onLog=(x,y)=>segDist({x,y},LOG.a,LOG.b)<1.05;
const sideOf=(x,y)=>x<riverX(y)?0:1;
let RIVER_N=0,RIVER_S=100;
for(let y=0;y<=100;y+=0.5)if(islandH(riverX(y),y)>-0.02){RIVER_N=y;break}
for(let y=100;y>=0;y-=0.5)if(islandH(riverX(y),y)>-0.02){RIVER_S=y;break}
// The river channel, including a short approach from the sea at each mouth
const inRiver=(x,y)=>y>RIVER_N-9&&y<RIVER_S+9&&Math.abs(x-riverX(y))<riverW(y)+1.2;
const inBounds=(x,y)=>x>1.5&&x<98.5&&y>1.5&&y<98.5;
const inFire=(x,y)=>S.fires.some(f=>Math.hypot(x-f.x,y-f.y)<f.r);
const dusk=()=>S?clamp((S.t/DAY-0.55)/0.4,0,1):0;
function valid(c,x,y){
  if(!inBounds(x,y))return false;
  const h=H(x,y);
  if(c.kind==='croc')return h<S.sea+CROC_REACH;
  return (h>S.sea||onLog(x,y))&&!inFire(x,y);
}
function landPoint(lo,hi,avoid=[],minD=0,side=-1){
  for(let i=0;i<800;i++){const x=rand(8,92),y=rand(8,92),e=H(x,y)-S.sea;
    if(e>lo&&e<hi&&!inFire(x,y)&&(side<0||sideOf(x,y)===side)&&avoid.every(a=>Math.hypot(a.x-x,a.y-y)>=minD))return{x,y}}
  return{...SIDE_CENTRE[side<0?1:side]};
}

// ---------- Setup ----------
function pickTraits(){
  const species=['fox','croc','human','rabbit'];
  for(let i=species.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[species[i],species[j]]=[species[j],species[i]]}
  const out={};for(const sp of species.slice(0,2)){const l=TRAITS[sp];out[sp]=l[Math.floor(Math.random()*l.length)].id}
  return out;
}
function traitText(traits){
  const parts=[];for(const sp of ['fox','croc','human','rabbit'])if(traits[sp])parts.push(TRAITS[sp].find(t=>t.id===traits[sp]).text);
  return parts.length?parts.join(' and ')+'.':'everyone is behaving normally.';
}
function newSim(traits){
  traits=traits||pickTraits();
  S={t:0,tick:0,sea:0,flood:null,creatures:[],carrots:[],fires:[],gales:[],puffs:[],carrotsEaten:0,carrotTimer:0,over:null,paused:false,
     touch:{},nid:0,burrows:[],spot:null,tree:null,traits};
  S.burrows.push(landPoint(0.2,0.5,[],0,0));
  S.burrows.push(landPoint(0.15,0.5,S.burrows,16,0));
  S.burrows.push(landPoint(0.25,0.6,[],0,1));
  S.burrows.push(landPoint(0.25,0.6,S.burrows,22,1));
  const sy=rand(56,66);S.spot={x:riverX(sy)+riverW(sy)+0.7,y:sy};
  for(let i=0;i<400;i++){const a=rand(0,Math.PI*2),r=rand(8,12),x=S.spot.x+Math.cos(a)*r,y=S.spot.y+Math.sin(a)*r;
    if(sideOf(x,y)===1&&H(x,y)>0.22&&Math.hypot(x-LOG.b.x,y-LOG.b.y)>12){S.tree={x,y};break}}
  if(!S.tree)S.tree={x:S.spot.x+9,y:S.spot.y-4};
  spawn('human',{x:57,y:47});
  const rw=spawn('rabbit',landPoint(0.15,0.5,S.burrows,4,0));
  const re=spawn('rabbit',landPoint(0.2,0.6,[{x:57,y:47},...S.burrows],6,1));
  spawn('fox',landPoint(0.25,0.7,[rw,re,{x:57,y:47}],24));
  spawn('croc',{x:riverX(97),y:96});
  for(let i=0;i<5;i++)S.carrots.push(landPoint(0.15,0.6,[...S.burrows,S.tree],5));
}
function spawn(kind,p){
  const k=KIND[kind],t=S.traits[kind];
  const c={id:S.nid++,kind,...k,x:p.x,y:p.y,ix:0,iy:0,hx:1,hy:0,stamina:k.stam,tired:false,hunger:rand(15,35),thirst:kind==='human'?rand(25,40):0,
    fear:0,state:'wander',wx:p.x,wy:p.y,wtime:0,nudges:[],alive:true,glow:0,glowCol:'#fff',seed:Math.random()*10,moving:false,halt:false,
    wantSprint:false,hidden:false,climbed:false,ward:0,fearAdj:0,huntAdj:0,thirstRate:1.6,hearing:17,swim:false,stepPhase:0};
  if(kind==='croc')c.hunger=45;
  if(kind==='fox'){c.hunger=rand(0,15);c.thirst=rand(20,40);c.thirstRate=1}
  if(t==='bold'){c.fearAdj=15;c.huntAdj=-10;c.stam+=1;c.stamina=c.stam}
  if(t==='timid'){c.fearAdj=-15;c.huntAdj=8;c.timid=true}
  if(t==='lazy'){c.hungerRate=0.6;c.walk=3.4;c.hearing=11}
  if(t==='ravenous'){c.hungerRate=1.4;c.hunger=62;c.hearing=24}
  if(t==='careless'){c.sight=26;c.thirstRate=1.9;c.fearAdj=8}
  if(t==='cautious'){c.fearAdj=-12;c.sight=40}
  if(t==='greedy'){c.huntAdj=-15}
  if(t==='skittish'){c.sight=26;c.fearAdj=-10}
  S.creatures.push(c);return c;
}

// ---------- Drives and senses ----------
function drive(c,key){ // Drive_final = (D_base * I_divine) + F_decay, the nudge fading over its duration
  let mult=1,add=0;
  for(const n of c.nudges){if(n.key!==key)continue;const k=1-n.t/n.dur;mult*=1+(n.mult-1)*k;add+=n.add*k}
  return clamp(c[key]*mult+add,0,100);
}
function sightOf(c){const d=dusk();return c.sight*(c.kind==='fox'?1+0.08*d:c.kind==='croc'?1:1-0.4*d)}
const catchable=o=>o.alive&&!o.hidden&&!o.climbed&&o.ward<=0;
function seen(c,kinds,sight=sightOf(c),prey=false){
  const out=[];for(const o of S.creatures){if(o===c||!o.alive||o.hidden||o.climbed||!kinds.includes(o.kind))continue;if(prey&&o.ward>0)continue;
    const d=Math.hypot(o.x-c.x,o.y-c.y);if(d<=sight)out.push({o,d})}
  return out.sort((a,b)=>a.d-b.d);
}
function nearestAny(c,kinds){let b=null;for(const o of S.creatures){if(!o.alive||o.hidden||o===c||!kinds.includes(o.kind))continue;
  const d=Math.hypot(o.x-c.x,o.y-c.y);if(!b||d<b.d)b={o,d}}return b}
function nearestCarrot(c,range){let b=null,bd=range;for(const k of S.carrots){const d=Math.hypot(k.x-c.x,k.y-c.y)+(sideOf(k.x,k.y)!==sideOf(c.x,c.y)?12:0);if(d<bd){bd=d;b=k}}return b}

// ---------- Movement ----------
function setDir(c,dx,dy,sprint){const l=Math.hypot(dx,dy);if(l<0.001){c.ix=c.iy=0}else{c.ix=dx/l;c.iy=dy/l}c.wantSprint=!!sprint;c.halt=false}
const toward=(c,x,y,s)=>setDir(c,x-c.x,y-c.y,s);
function halt(c,state){c.ix=c.iy=0;c.halt=true;c.wantSprint=false;c.state=state}
function goTo(c,tx,ty,s){ // land creatures route over the log; the crocodile follows the river
  if(c.kind==='croc')return crocGo(c,tx,ty,s);
  const sc=sideOf(c.x,c.y),st=sideOf(tx,ty);
  if(sc!==st&&!onLog(c.x,c.y)){const near=sc===0?LOG.a:LOG.b,far=sc===0?LOG.b:LOG.a;
    if(Math.hypot(c.x-near.x,c.y-near.y)<1.4){toward(c,far.x,far.y,s);return}
    toward(c,near.x,near.y,s);return}
  if(onLog(c.x,c.y)&&sc!==st){const far=st===0?LOG.a:LOG.b;toward(c,far.x,far.y,s);return}
  toward(c,tx,ty,s);
}
function lineHitsLand(ax,ay,bx,by){for(let i=1;i<8;i++){const t=i/8,x=ax+(bx-ax)*t,y=ay+(by-ay)*t;if(H(x,y)>S.sea+0.12)return true}return false}
function crocGo(c,tx,ty,s){
  const cr=inRiver(c.x,c.y),tr=inRiver(tx,ty);
  const N={x:riverX(RIVER_N-7),y:RIVER_N-7},So={x:riverX(RIVER_S+7),y:RIVER_S+7};
  if(cr&&!tr){const m=dist(c,N)+dist(N,{x:tx,y:ty})<dist(c,So)+dist(So,{x:tx,y:ty})?N:So;
    const ny=clamp(c.y+(m===N?-7:7),0,100);toward(c,riverX(ny),ny,s);return}
  if(!cr&&tr){const m=dist(c,N)+dist(N,{x:tx,y:ty})<dist(c,So)+dist(So,{x:tx,y:ty})?N:So;
    if(dist(c,m)>5){seaGo(c,m.x,m.y,s);return}
    const ny=clamp(c.y+(m===N?7:-7),0,100);toward(c,riverX(ny),ny,s);return}
  if(cr&&tr&&Math.abs(ty-c.y)>3){const ny=c.y+clamp(ty-c.y,-7,7);toward(c,riverX(ny),ny,s);return}
  if(!cr&&!tr){seaGo(c,tx,ty,s);return}
  toward(c,tx,ty,s);
}
function seaGo(c,tx,ty,s){ // circle the island instead of beaching on it
  if(!lineHitsLand(c.x,c.y,tx,ty)||Math.hypot(tx-c.x,ty-c.y)<6){toward(c,tx,ty,s);return}
  const ax=c.x-50,ay=c.y-50,a1=Math.atan2(ay,ax),a2=Math.atan2(ty-50,tx-50);
  let da=a2-a1;while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;
  const sg=da>0?1:-1,l=Math.hypot(ax,ay)||1;
  setDir(c,-ay/l*sg+ax/l*0.35,ax/l*sg+ay/l*0.35,s);
}
function away(c,x,y,s){ // flee, bending towards the middle of this creature's side so it does not run into water
  let dx=c.x-x,dy=c.y-y;const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;
  if(c.kind!=='croc'&&H(c.x,c.y)-S.sea<0.3){const m=SIDE_CENTRE[sideOf(c.x,c.y)],cx=m.x-c.x,cy=m.y-c.y,cl=Math.hypot(cx,cy)||1;dx+=cx/cl*0.8;dy+=cy/cl*0.8}
  setDir(c,dx,dy,s);
}
function pickWander(c){
  if(c.kind==='croc'){
    if(Math.random()<0.55){const y=rand(10,90);return{x:riverX(y),y}}
    const a=rand(0,Math.PI*2);return{x:clamp(50+Math.cos(a)*45,4,96),y:clamp(50+Math.sin(a)*45,4,96)};
  }
  const side=Math.random()<0.12?1-sideOf(c.x,c.y):sideOf(c.x,c.y);
  for(let i=0;i<40;i++){const x=c.x+rand(-22,22)+(side!==sideOf(c.x,c.y)?(side?18:-18):0),y=c.y+rand(-22,22);if(!inBounds(x,y))continue;
    if(sideOf(x,y)===side&&H(x,y)-S.sea>(c.kind==='human'?0.15:0.08)&&!inFire(x,y))return{x,y}}
  return{...SIDE_CENTRE[sideOf(c.x,c.y)]};
}
function wander(c,state){
  const e=H(c.wx,c.wy)-S.sea,ok=c.kind==='croc'?e<0:e>0.05;
  if(!ok||S.t>c.wtime||Math.hypot(c.wx-c.x,c.wy-c.y)<2){const p=pickWander(c);c.wx=p.x;c.wy=p.y;c.wtime=S.t+rand(6,10)}
  goTo(c,c.wx,c.wy,false);c.state=state;
}
function nearestDry(c){
  let best=null;for(let r=2;r<=30&&!best;r+=2)for(let k=0;k<16;k++){const a=k/16*Math.PI*2,x=c.x+Math.cos(a)*r,y=c.y+Math.sin(a)*r;
    if(inBounds(x,y)&&H(x,y)>S.sea+0.05){best={x,y};break}}
  return best||SIDE_CENTRE[sideOf(c.x,c.y)];
}
function nearestWater(c){
  for(let r=2;r<=30;r+=2)for(let k=0;k<16;k++){const a=k/16*Math.PI*2,x=c.x+Math.cos(a)*r,y=c.y+Math.sin(a)*r;
    if(inBounds(x,y)&&H(x,y)<S.sea-0.02)return{x,y}}
  return{x:riverX(c.y),y:c.y};
}
function avoidFire(c){
  let dx=c.ix,dy=c.iy,ch=false;
  for(const f of S.fires){const ex=c.x-f.x,ey=c.y-f.y,d=Math.hypot(ex,ey);
    if(d<f.r+6&&d>0.01){const w=(f.r+6-d)/6*1.6;dx+=ex/d*w;dy+=ey/d*w;ch=true}}
  if(ch){const l=Math.hypot(dx,dy);if(l>0.01){c.ix=dx/l;c.iy=dy/l}}
}
function burrowFor(c,threat){
  let b=null,bd=30;const s=sideOf(c.x,c.y);
  for(const w of S.burrows){if(sideOf(w.x,w.y)!==s)continue;const d=dist(w,c);
    if(d<bd&&(!threat||dist(w,threat)>d*0.8)){bd=d;b=w}}
  return b&&{b,d:bd};
}

// ---------- Brains: each creature weighs its own drives four times a second ----------
const BRAIN={
  rabbit(c){
    let fb=0,src=null;
    for(const s of seen(c,['fox','croc'])){const v=100*(1-s.d/sightOf(c))+40;if(v>fb){fb=v;src=s.o}}
    c.fear=fb;const fear=drive(c,'fear'),hunger=drive(c,'hunger'),night=dusk()>0.75;
    if(c.hidden){
      if(fear>=75&&S.t>c.hideUntil-1)c.hideUntil=S.t+2;
      if(((S.t<c.hideUntil||(night&&hunger<60))&&hunger<60)||fear>=70){halt(c,night?'sleep':'hide');return}
      c.hidden=false;c.noHideUntil=S.t+1;
    }
    if(fear>=45+c.fearAdj&&fear>hunger*0.6){
      if(!src){const n=nearestAny(c,['fox','croc']);src=n&&n.o}
      const bb=burrowFor(c,src);
      if(bb&&bb.d<1.4&&!(S.t<c.noHideUntil)){c.hidden=true;c.hideUntil=S.t+rand(5,9);halt(c,'hide');return}
      if(bb)toward(c,bb.b.x,bb.b.y,true);else if(src)away(c,src.x,src.y,true);else toward(c,SIDE_CENTRE[sideOf(c.x,c.y)].x,50,true);
      c.state='flee';return;
    }
    if(night&&hunger<60){const bb=burrowFor(c,null);
      if(bb){if(bb.d<1.4){c.hidden=true;c.hideUntil=S.t+3;halt(c,'sleep');return}toward(c,bb.b.x,bb.b.y,false);c.state='home';return}}
    if(hunger>35+c.huntAdj){const k=nearestCarrot(c,45);if(k){goTo(c,k.x,k.y,false);c.state='eat';return}}
    wander(c,'wander');
  },
  fox(c){
    let fb=0,src=null;const d=dusk();
    for(const s of seen(c,['croc'],c.state==='drink'?4:sightOf(c))){const v=100*(1-s.d/sightOf(c))+30;if(v>fb){fb=v;src=s.o}}
    const hr=c.timid?16:10;
    for(const s of seen(c,['human'],hr)){const v=60*(1-s.d/hr)+15;if(v>fb){fb=v;src=s.o}}
    c.fear=fb;const fear=drive(c,'fear'),hunger=drive(c,'hunger');
    if(fear>45+c.fearAdj+15*d&&fear>=hunger){
      if(!src){const n=nearestAny(c,['human','croc']);src=n&&n.o}
      if(src)away(c,src.x,src.y,true);else wander(c,'flee');c.state='flee';return;
    }
    if(c.thirst>70||(c.state==='drink'&&c.thirst>5)){
      const y=clamp(c.y,RIVER_N+6,RIVER_S-6),sd=sideOf(c.x,c.y),bx=riverX(y)+(sd?1:-1)*(riverW(y)+0.7);
      if(Math.hypot(bx-c.x,y-c.y)<1.4){halt(c,'drink');return}
      goTo(c,bx,y,false);c.state='thirsty';return;
    }
    if(c.tired&&c.state==='hunt')c.restUntil=S.t+9;
    if(c.restUntil&&S.t<c.restUntil&&hunger<85){wander(c,'rest');return}
    if(hunger>40+c.huntAdj-15*d){const r=seen(c,['rabbit'],sightOf(c),true)[0];
      if(r){c.lastSeen=S.t;goTo(c,r.o.x,r.o.y,r.d<14);c.state='hunt';return}
      if(S.t-(c.lastSeen||0)>6&&S.t>(c.boredUntil||0)){const p=landPoint(0.15,0.6,[],0,1-sideOf(c.x,c.y));c.wx=p.x;c.wy=p.y;c.wtime=S.t+14;c.boredUntil=S.t+14;c.lastSeen=S.t}
      if(S.t<(c.boredUntil||0)){goTo(c,c.wx,c.wy,false);c.state='prowl';return}
      if(d>0.5&&S.burrows.length){const b=S.burrows[Math.floor(c.seed*7)%S.burrows.length];if(dist(c,b)>3){goTo(c,b.x,b.y,false);c.state='prowl';return}}
      wander(c,'prowl');return;
    }
    wander(c,'wander');
  },
  human(c){
    const d=dusk();
    let fb=0,src=null;const drinking=c.state==='drink';
    for(const s of seen(c,['croc'],drinking?4:sightOf(c))){const v=100*(1-s.d/sightOf(c))+30;if(v>fb){fb=v;src=s.o}}
    c.fear=fb;const fear=drive(c,'fear'),hunger=drive(c,'hunger'),thirst=c.thirst;
    const treeD=dist(c,S.tree),sameSide=sideOf(c.x,c.y)===sideOf(S.tree.x,S.tree.y);
    if(c.climbed){
      if(fear>20||(d>0.7&&thirst<85))c.calm=0;else c.calm=(c.calm||0)+0.25;
      if(c.calm<4){halt(c,d>0.7&&fear<20?'sleep':'tree');return}
      c.climbed=false;
    }
    if(fear>40+c.fearAdj&&fear>thirst){
      if(!src){const n=nearestAny(c,['croc']);src=n&&n.o}
      if(sameSide&&treeD<22&&src&&dist(src,c)<16&&dist(src,S.tree)>treeD*0.6){
        if(treeD<1.5){c.climbed=true;c.calm=0;halt(c,'tree');return}
        toward(c,S.tree.x,S.tree.y,true);c.state='flee';return}
      src?away(c,src.x,src.y,true):toward(c,SIDE_CENTRE[1].x,50,true);c.state='flee';return;
    }
    if(d>0.7&&thirst<80){if(treeD<1.5){c.climbed=true;c.calm=0;halt(c,'sleep');return}goTo(c,S.tree.x,S.tree.y,false);c.state='home';return}
    if(thirst>55||(drinking&&thirst>5)){
      if(dist(c,S.spot)<1.4&&H(S.spot.x,S.spot.y)>S.sea){halt(c,'drink');return}
      const p=H(S.spot.x,S.spot.y)>S.sea?S.spot:nearestDry(c);goTo(c,p.x,p.y,false);c.state='thirsty';return;
    }
    if(hunger>60){const k=nearestCarrot(c,60);if(k){goTo(c,k.x,k.y,false);c.state='eat';return}}
    wander(c,'wander');
  },
  croc(c){
    const fear=drive(c,'fear'),hunger=drive(c,'hunger');
    if(fear>40){const a=Math.atan2(c.y-50,c.x-50);crocGo(c,clamp(48+Math.cos(a)*52,2,98.5),clamp(50+Math.sin(a)*46,3,97),true);c.state='retreat';return}
    if(hunger>35){const prey=seen(c,['human','fox','rabbit'],sightOf(c),true);
      for(const o of S.creatures)if(o.alive&&o.state==='drink'&&o.ward<=0&&!prey.some(p=>p.o===o)){const d=dist(o,c);if(d<c.hearing)prey.push({o,d})}
      if(prey.length){const score=p=>p.d-(p.o.state==='drink'||p.o.swim?30:0)-(H(p.o.x,p.o.y)<S.sea+CROC_LUNGE&&!onLog(p.o.x,p.o.y)?15:0);
        prey.sort((a,b)=>score(a)-score(b));const r=prey[0];
        const reach=H(r.o.x,r.o.y)<S.sea+CROC_LUNGE&&!onLog(r.o.x,r.o.y),lunge=reach&&r.d<(r.o.swim?9:4.5);
        if(reach)toward(c,r.o.x,r.o.y,lunge);else crocGo(c,r.o.x,r.o.y,false);
        c.state=lunge?'hunt':'stalk';return}}
    wander(c,'patrol');
  },
};
function decide(c){
  if(c.kind!=='croc'){
    c.swim=H(c.x,c.y)<=S.sea&&!onLog(c.x,c.y);
    if(c.swim){c.hidden=false;c.climbed=false;const p=nearestDry(c);toward(c,p.x,p.y,true);c.state='swim';return}
    const f=S.fires.find(f=>Math.hypot(c.x-f.x,c.y-f.y)<f.r+0.5);
    if(f){c.hidden=false;c.climbed=false;away(c,f.x,f.y,true);c.state='flee';return}
  }else if(H(c.x,c.y)>=S.sea+CROC_REACH){const p=nearestWater(c);toward(c,p.x,p.y,false);c.state='retreat';return}
  BRAIN[c.kind](c);
  if(c.kind!=='croc'&&!c.halt)avoidFire(c);
}
function physics(c,dt){
  c.hunger=clamp(c.hunger+c.hungerRate*dt,0,100);
  if(c.kind==='human'||c.kind==='fox'){c.thirst=clamp(c.thirst+c.thirstRate*dt,0,100);if(c.state==='drink')c.thirst=Math.max(0,c.thirst-(c.kind==='fox'?8:13)*dt)}
  for(const n of c.nudges)n.t+=dt; c.nudges=c.nudges.filter(n=>n.t<n.dur);
  c.glow=Math.max(0,c.glow-dt);c.ward=Math.max(0,c.ward-dt);
  let spd=c.walk;
  if(c.wantSprint&&!c.tired){spd=c.sprint;c.stamina-=dt;if(c.stamina<=0){c.stamina=0;c.tired=true}}
  else{c.stamina=Math.min(c.stam,c.stamina+dt*0.6);if(c.tired&&c.stamina>c.stam*0.6)c.tired=false}
  if(c.halt)spd=0;
  if(c.swim)spd*=0.45;
  if(c.kind==='croc'&&c.state==='stalk')spd=Math.max(spd,c.walk*1.8); // a quiet, fast approach through the water
  let vx=c.ix*spd,vy=c.iy*spd,gx=0,gy=0; // V_actual = V_intent + sum(V_environment)
  for(const g of S.gales){const dx=c.x-g.x,dy=c.y-g.y,d=Math.hypot(dx,dy);
    if(d<g.r&&d>0.01){const m=g.power*(1-d/g.r)*(1-0.5*g.t/g.dur);gx+=dx/d*m;gy+=dy/d*m}}
  if(c.hidden||c.climbed){vx=vy=gx=gy=0}
  if(Math.hypot(gx,gy)>6){vx*=0.3;vy*=0.3} // buffeted: hard to run against a divine gale
  // The creature's own steps: water and fire block them
  const nx=c.x+vx*dt,ny=c.y+vy*dt;
  if(!valid(c,c.x,c.y)){c.x=clamp(nx,1.6,98.4);c.y=clamp(ny,1.6,98.4)}
  else if(valid(c,nx,ny)){c.x=nx;c.y=ny}
  else if(valid(c,nx,c.y))c.x=nx;
  else if(valid(c,c.x,ny))c.y=ny;
  else if(c.kind!=='croc'&&c.wantSprint){ // a cornered animal leaps into water rather than freeze on the bank
    if(inBounds(nx,ny)&&!inFire(nx,ny)){c.x=nx;c.y=ny}}
  // The wind: it can blow land animals into water; the crocodile stays in water
  if(gx||gy){const wx=c.x+gx*dt,wy=c.y+gy*dt;if(inBounds(wx,wy)&&(c.kind!=='croc'||valid(c,wx,wy))){c.x=wx;c.y=wy}}
  vx+=gx;vy+=gy;
  const sp=Math.hypot(vx,vy);c.moving=sp>0.5;
  if(c.moving){const l=sp;c.hx=c.hx*0.75+vx/l*0.25;c.hy=c.hy*0.75+vy/l*0.25;c.stepPhase+=sp*dt*1.3}
}
function end(id,victim){
  if(S.over)return;
  if(victim){victim.alive=false;S.puffs.push({x:victim.x,y:victim.y,t:0,big:true})}
  S.over={id,victim};
  emitLog(OUTCOME[id],true);
  onEnd();
}
function interactions(){
  const al=S.creatures.filter(catchable);
  for(const a of S.creatures)if(a.alive&&(a.kind==='fox'||a.kind==='croc'))for(const b of al){if(a===b)continue;const d=Math.hypot(a.x-b.x,a.y-b.y);
    if(a.kind==='fox'&&b.kind==='rabbit'&&d<1.2&&!a.swim)return end('fox_rabbit',b);
    if(a.kind==='croc'&&b.kind!=='croc'&&d<2.4&&H(b.x,b.y)<S.sea+CROC_LUNGE&&!onLog(b.x,b.y))return end('croc_'+b.kind,b)}
  for(const c of S.creatures){
    if(!c.alive||(c.kind!=='rabbit'&&c.kind!=='human'))continue;
    if(c.kind==='human'&&drive(c,'hunger')<50)continue;
    const i=S.carrots.findIndex(k=>Math.hypot(k.x-c.x,k.y-c.y)<1.8);
    if(i<0)continue;
    const ate=S.carrots.splice(i,1)[0];S.puffs.push({x:ate.x,y:ate.y,t:0});c.hunger=Math.max(0,c.hunger-70);c.nudges=c.nudges.filter(n=>n.key!=='hunger');
    if(c.kind==='rabbit'){S.carrotsEaten++;emitLog(`A rabbit munches a carrot (${S.carrotsEaten} of ${CARROT_GOAL}).`);
      if(S.carrotsEaten>=CARROT_GOAL)return end('carrots')}
    else emitLog('The human eats a carrot.');
  }
}
function step(dt){
  S.t+=dt;S.tick++;
  if(S.flood){S.flood.t+=dt;const t=S.flood.t;
    S.sea=t<4?0.32*t/4:t<22?0.32:t<28?0.32*(1-(t-22)/6):0;
    if(t>=28){S.flood=null;S.sea=0;emitLog('The water drains away.')}}
  S.carrots=S.carrots.filter(k=>H(k.x,k.y)>S.sea+0.02&&!inFire(k.x,k.y));
  for(const f of S.fires)f.t+=dt; S.fires=S.fires.filter(f=>f.t<f.dur&&H(f.x,f.y)>S.sea);
  for(const g of S.gales)g.t+=dt; S.gales=S.gales.filter(g=>g.t<g.dur);
  for(const q of S.puffs)q.t+=dt; S.puffs=S.puffs.filter(q=>q.t<(q.big?1.6:0.9));
  S.carrotTimer+=dt;if(S.carrotTimer>12){S.carrotTimer=0;if(S.carrots.length<6)S.carrots.push(landPoint(0.15,0.6,[...S.burrows,S.tree],5))}
  if(S.tick%5===0)for(const c of S.creatures)if(c.alive)decide(c);
  for(const c of S.creatures)if(c.alive)physics(c,dt);
  for(const c of S.creatures)if(c.alive&&c.kind==='rabbit'&&!c.hidden&&(c.state==='flee'||c.state==='home')&&!(S.t<c.noHideUntil))
    for(const b of S.burrows)if(dist(c,b)<1.4){c.hidden=true;c.hideUntil=S.t+(c.state==='flee'?rand(4,7):3);halt(c,c.state==='flee'?'hide':'sleep');break}
  interactions();
  if(!S.over&&S.t>=DAY)end('peace');
}

// ---------- Nudges ----------
const POWERS=[
  {id:'hunger',name:'Hunger',cost:8,target:'creature',desc:'One creature turns ravenous for a while'},
  {id:'dread',name:'Dread',cost:8,target:'creature',desc:'One creature is gripped by fear'},
  {id:'ward',name:'Ward',cost:10,target:'creature',desc:'Nothing can catch this creature for 10 s'},
  {id:'lure',name:'Lure',cost:10,target:'land',desc:'A carrot grows where you tap'},
  {id:'gale',name:'Gale',cost:12,target:'point',desc:'Blasts creatures away from a spot'},
  {id:'wildfire',name:'Wildfire',cost:25,target:'land',desc:'A patch of grass burns and blocks the way'},
  {id:'monsoon',name:'Monsoon',cost:50,target:'none',desc:'The river and sea rise. Everyone climbs.'},
];
const cap=s=>s[0].toUpperCase()+s.slice(1);
// Applies a nudge for player pi at map point (x,y). Returns {ok,msg}; never throws.
function applyNudge(pid,x,y,pi){
  if(!S||S.over)return{ok:false,msg:'The round is over.'};
  const P=POWERS.find(p=>p.id===pid);if(!P)return{ok:false,msg:'Unknown nudge.'};
  let msg;
  if(P.target==='creature'){
    let best=null;for(const c of S.creatures){if(!c.alive)continue;const d=Math.hypot(c.x-x,c.y-y);if(d<9&&(!best||d<best.d))best={c,d}}
    if(!best)return{ok:false,msg:'Tap closer to a creature.'};
    const c=best.c;
    if(pid==='hunger'){c.nudges.push({key:'hunger',mult:1.5,add:30,t:0,dur:15});c.glowCol='#f3b443';msg=cap(c.name)+' looks suddenly ravenous.'}
    else if(pid==='dread'){c.nudges.push({key:'fear',mult:1,add:70,t:0,dur:10});c.glowCol='#b48cf0';msg=cap(c.name)+' flinches at something unseen.'}
    else{c.ward=10;c.glowCol='#fff1b8';msg=cap(c.name)+' shimmers with a strange protection.'}
    c.glow=1.6;
    const prev=S.touch[c.id];if(prev&&prev.p!==pi&&S.t-prev.t<8)msg+=' Rival gods are pulling at it.';
    S.touch[c.id]={p:pi,t:S.t};
    decide(c);
  }else if(pid==='lure'){
    if(H(x,y)<=S.sea+0.05||inFire(x,y))return{ok:false,msg:'Lures only grow on dry land.'};
    S.carrots.push({x,y});msg='A carrot pushes up through the soil.';
  }else if(pid==='gale'){
    S.gales.push({x,y,r:18,power:17,t:0,dur:2.5});msg='A gale tears across the island.';
  }else if(pid==='wildfire'){
    if(H(x,y)<=S.sea+0.05)return{ok:false,msg:'Fire needs dry ground.'};
    S.fires.push({x,y,r:6.5,t:0,dur:14});msg='Smoke rises from the grass.';
  }else if(pid==='monsoon'){
    if(S.flood)return{ok:false,msg:'The monsoon is already here.'};
    S.flood={t:0};msg='The sky opens. The water is rising.';
  }
  return{ok:true,msg};
}

// ---------- A compact picture of the island, for drawing and for phones ----------
const KN=['rabbit','fox','human','croc'];
const r1=v=>Math.round(v*10)/10;
function viewModel(){
  if(!S)return null;
  return{
    sea:Math.round(S.sea*1000)/1000,dusk:Math.round(dusk()*100)/100,fl:S.flood?1:0,t:Math.max(0,Math.ceil(DAY-S.t)),
    c:S.creatures.filter(c=>c.alive).map(c=>[KN.indexOf(c.kind),r1(c.x),r1(c.y),Math.round(Math.atan2(c.hy,c.hx)*100)/100,
      (c.moving?1:0)|(c.hidden?2:0)|(c.climbed?4:0)|(c.ward>0?8:0)|(c.swim?16:0)|(c.wantSprint&&c.moving?32:0),c.state,c.id]),
    k:S.carrots.map(k=>[r1(k.x),r1(k.y)]),
    f:S.fires.map(f=>[r1(f.x),r1(f.y),r1(f.t/f.dur)]),
    g:S.gales.map(g=>[r1(g.x),r1(g.y),r1(g.t)]),
    p:S.puffs.map(q=>[r1(q.x),r1(q.y),r1(q.t),q.big?1:0]),
    b:S.burrows.map(b=>[r1(b.x),r1(b.y)]),w:[r1(S.spot.x),r1(S.spot.y)],tr:[r1(S.tree.x),r1(S.tree.y)],
    v:S.over?(S.over.victim?[r1(S.over.victim.x),r1(S.over.victim.y),KN.indexOf(S.over.victim.kind)]:null):null,
  };
}
if(typeof module!=='undefined')module.exports={};
