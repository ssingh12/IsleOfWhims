// Isle of Whims v5 — island simulation. No DOM in this file; it runs in the browser and in Node tests.
// Map units: the island lives in a 100 x 100 square. Heights: >0 land, <0 water, relative to sea level S.sea.

const FATES=[
  {id:'fox_rabbit',text:'The fox catches a rabbit'},
  {id:'croc_human',text:'The crocodile catches the human'},
  {id:'croc_fox',text:'The crocodile catches the fox'},
  {id:'croc_rabbit',text:'The crocodile catches a rabbit'},
  {id:'carrots',text:'The rabbits eat 8 carrots'},
  {id:'peace',text:'Nobody is caught before nightfall'},
  {id:'eagle_rabbit',text:'The eagle catches a rabbit'},
  {id:'boar_tree',text:'The boar chases the human up the tree'},
  {id:'raft',text:'The human sails away on a raft'},
];
const OUTCOME={fox_rabbit:'The fox caught a rabbit.',croc_human:'The crocodile caught the human.',croc_fox:'The crocodile caught the fox.',
  croc_rabbit:'The crocodile caught a rabbit.',carrots:'The rabbits ate their eighth carrot.',peace:'Night fell. Nobody was caught.',
  eagle_rabbit:'The eagle caught a rabbit.',boar_tree:'The boar chased the human up the tree.',raft:'The human finished the raft and sailed away.'};
// PACE: island seconds per real second at normal speed. 0.5 makes a 150-island-second day last 5 real minutes.
const PACE=0.5;
const DAY=150, CARROT_GOAL=8, RAFT_GOAL=4, CROC_REACH=0.1, CROC_LUNGE=0.22;
const KIND={
  rabbit:{sight:23,walk:6,sprint:14,stam:5,hungerRate:1.1,name:'a rabbit',size:3.4},
  fox:{sight:25,walk:5.2,sprint:12,stam:3.5,hungerRate:0.8,name:'the fox',size:5.4},
  human:{sight:35,walk:4.5,sprint:9,stam:5,hungerRate:0.5,name:'the human',size:3.6},
  croc:{sight:20,walk:4,sprint:11,stam:1.6,hungerRate:1,name:'the crocodile',size:9},
  eagle:{sight:30,walk:8,sprint:17,stam:3,hungerRate:0.32,name:'the eagle',size:4},
  boar:{sight:15,walk:3.6,sprint:10,stam:2.2,hungerRate:0.7,name:'the boar',size:5},
};
// Personalities: each round two species get a trait. Effects are applied in spawn().
const TRAITS={
  fox:[{id:'bold',text:'the fox is bold'},{id:'timid',text:'the fox is timid'}],
  croc:[{id:'lazy',text:'the crocodile is lazy'},{id:'ravenous',text:'the crocodile is ravenous'}],
  human:[{id:'careless',text:'the human is careless'},{id:'cautious',text:'the human is cautious'}],
  rabbit:[{id:'greedy',text:'the rabbits are greedy'},{id:'skittish',text:'the rabbits are skittish'}],
  eagle:[{id:'keen',text:'the eagle is keen-eyed'},{id:'sleepy',text:'the eagle is sleepy'}],
  boar:[{id:'grumpy',text:'the boar is grumpy'},{id:'placid',text:'the boar is placid'}],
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
  if(c.kind==='eagle')return true;
  return (h>S.sea||onLog(x,y))&&!inFire(x,y);
}
function landPoint(lo,hi,avoid=[],minD=0,side=-1){
  for(let i=0;i<800;i++){const x=rand(8,92),y=rand(8,92),e=H(x,y)-S.sea;
    if(e>lo&&e<hi&&!inFire(x,y)&&(side<0||sideOf(x,y)===side)&&avoid.every(a=>Math.hypot(a.x-x,a.y-y)>=minD))return{x,y}}
  return{...SIDE_CENTRE[side<0?1:side]};
}

// ---------- Setup ----------
function pickTraits(){
  const species=['fox','croc','human','rabbit','eagle','boar'];
  for(let i=species.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[species[i],species[j]]=[species[j],species[i]]}
  const out={};for(const sp of species.slice(0,2)){const l=TRAITS[sp];out[sp]=l[Math.floor(Math.random()*l.length)].id}
  return out;
}
function traitText(traits){
  const parts=[];for(const sp of ['fox','croc','human','rabbit','eagle','boar'])if(traits[sp])parts.push(TRAITS[sp].find(t=>t.id===traits[sp]).text);
  return parts.length?parts.join(' and ')+'.':'everyone is behaving normally.';
}
function newSim(traits){
  traits=traits||pickTraits();
  S={t:0,tick:0,sea:0,flood:null,creatures:[],carrots:[],fires:[],gales:[],puffs:[],carrotsEaten:0,carrotTimer:0,over:null,paused:false,
     touch:{},nid:0,burrows:[],spot:null,tree:null,traits,raftLogs:0,wood:[],woodTimer:0,raft:null,den:null,perch:null};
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
  // the beach where the human builds a raft, driftwood to gather, the fox's den and the eagle's lookout
  S.raft=beachPoint(1,[S.spot],18);
  for(let i=0;i<3;i++)S.wood.push(beachPoint(-1,[S.raft,...S.wood],8,S.raft,30));
  S.den=landPoint(0.2,0.6,[...S.burrows],14,0);
  S.perch=landPoint(0.45,1,[S.tree],10,0);if(H(S.perch.x,S.perch.y)<0.3)S.perch=landPoint(0.3,1,[],0,-1);
  spawn('eagle',S.perch);
  spawn('boar',landPoint(0.2,0.6,[...S.burrows,S.den,{x:57,y:47}],14,Math.random()<0.5?0:1));
  for(let i=0;i<5;i++)S.carrots.push(landPoint(0.15,0.6,[...S.burrows,S.tree],5));
}
function beachPoint(side,avoid,minD,near,maxD){ // dry sand just above the sea
  for(let i=0;i<2500;i++){const x=rand(6,94),y=rand(6,94),e=H(x,y)-S.sea;
    if(e>0.06&&e<0.16&&(side<0||sideOf(x,y)===side)&&!inRiver(x,y)&&avoid.every(a=>Math.hypot(a.x-x,a.y-y)>=minD)&&(!near||Math.hypot(near.x-x,near.y-y)<maxD))return{x,y}}
  return landPoint(0.1,0.3,avoid,minD,side);
}
function spawn(kind,p){
  const k=KIND[kind],t=S.traits[kind];
  const c={id:S.nid++,kind,...k,x:p.x,y:p.y,ix:0,iy:0,hx:1,hy:0,stamina:k.stam,tired:false,hunger:rand(15,35),thirst:kind==='human'?rand(25,40):0,
    fear:0,state:'wander',wx:p.x,wy:p.y,wtime:0,nudges:[],alive:true,glow:0,glowCol:'#fff',seed:Math.random()*10,moving:false,halt:false,
    wantSprint:false,hidden:false,climbed:false,ward:0,fearAdj:0,huntAdj:0,thirstRate:1.6,hearing:17,swim:false,stepPhase:0};
  if(kind==='croc')c.hunger=45;
  if(kind==='fox'){c.hunger=rand(0,15);c.thirst=rand(20,40);c.thirstRate=1}
  if(kind==='eagle'){c.hunger=rand(0,12);c.alt=0.2;c.altT=0.2;c.cx=50;c.cy=50;c.circ=1;c.state='perch';c.restUntil=rand(6,14)}
  if(kind==='boar'){c.hunger=rand(10,30)}
  if(t==='keen'){c.sight=38;c.hungerRate=0.65}
  if(t==='sleepy'){c.hungerRate=0.35;c.restUntil=rand(25,40)}
  if(t==='grumpy'){c.huntAdj=-15;c.hungerRate=0.85}
  if(t==='placid'){c.huntAdj=15;c.hungerRate=0.5}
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
function sightOf(c){const d=dusk();return c.sight*(c.kind==='fox'?1+0.08*d:c.kind==='croc'?1:1-0.4*d)*(S.fogUntil>S.t?0.5:1)}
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
  if(S.t<(c.lingerUntil||0)){halt(c,state);return}
  if(c.wx!=null&&Math.hypot(c.wx-c.x,c.wy-c.y)<2&&c.kind!=='eagle'&&Math.random()<0.7){c.lingerUntil=S.t+rand(c.kind==='croc'?5:3,c.kind==='croc'?10:7);c.wtime=0;halt(c,state);return}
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
    const sky=c.sight<24?21:16; // a diving eagle is only noticed late
    for(const s of seen(c,['eagle'],sky))if(s.o.state==='dive'){const v=100*(1-s.d/sky)+50;if(v>fb){fb=v;src=s.o}}
    for(const s of seen(c,['boar'],7))if(s.o.state==='charge'){const v=80;if(v>fb){fb=v;src=s.o}}
    c.fear=fb;const fear=drive(c,'fear'),hunger=drive(c,'hunger'),night=dusk()>0.75;
    if(c.hidden){
      if(fear>=75&&S.t>c.hideUntil-1)c.hideUntil=S.t+2;
      if(((S.t<c.hideUntil||(night&&hunger<60))&&hunger<60)||fear>=70){halt(c,night?'sleep':'hide');return}
      c.hidden=false;c.noHideUntil=S.t+1;
    }
    if(fear>=45+c.fearAdj&&fear>hunger*0.6){
      if(!src){const n=nearestAny(c,['fox','croc','eagle']);src=n&&n.o}
      const bb=burrowFor(c,src&&src.kind!=='eagle'?src:null);
      if(bb&&bb.d<1.4&&!(S.t<c.noHideUntil)){c.hidden=true;c.hideUntil=S.t+rand(5,9);halt(c,'hide');return}
      if(bb)toward(c,bb.b.x,bb.b.y,true);else if(src)away(c,src.x,src.y,true);else toward(c,SIDE_CENTRE[sideOf(c.x,c.y)].x,50,true);
      c.state='flee';return;
    }
    if(night&&hunger<60){const bb=burrowFor(c,null);
      if(bb){if(bb.d<1.4){c.hidden=true;c.hideUntil=S.t+3;halt(c,'sleep');return}toward(c,bb.b.x,bb.b.y,false);c.state='home';return}}
    if(hunger>35+c.huntAdj){const k=nearestCarrot(c,45);if(k){goTo(c,k.x,k.y,false);c.state='eat';return}}
    if(S.t<(c.groomUntil||0)){halt(c,'groom');return}
    if(hunger<30&&Math.random()<0.03){c.groomUntil=S.t+rand(2,3.5);halt(c,'groom');return}
    wander(c,'wander');
  },
  fox(c){
    let fb=0,src=null;const d=dusk();
    for(const s of seen(c,['croc'],c.state==='drink'?4:sightOf(c))){const v=100*(1-s.d/sightOf(c))+30;if(v>fb){fb=v;src=s.o}}
    const hr=c.timid?16:10;
    for(const s of seen(c,['human'],hr)){const v=60*(1-s.d/hr)+15;if(v>fb){fb=v;src=s.o}}
    for(const s of seen(c,['boar'],12))if(s.o.state==='charge'||s.d<5){const v=90;if(v>fb){fb=v;src=s.o}}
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
    if(c.restUntil&&S.t<c.restUntil&&hunger<85){if(dist(c,S.den)<1.6){halt(c,'den');return}goTo(c,S.den.x,S.den.y,false);c.state='rest';return}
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
    const busy=drinking||c.state==='fish'||c.state==='gather';
    for(const s of seen(c,['croc'],busy?4:sightOf(c))){const v=100*(1-s.d/sightOf(c))+30;if(v>fb){fb=v;src=s.o}}
    for(const s of seen(c,['boar'],busy?8:15))if(s.o.state==='charge'||s.d<4){const v=100*(1-s.d/15)+55;if(v>fb){fb=v;src=s.o}}
    if(S.t<(c.knockedUntil||0)){halt(c,'knocked');return}
    c.fear=fb;const fear=drive(c,'fear'),hunger=drive(c,'hunger'),thirst=c.thirst;
    const treeD=dist(c,S.tree),sameSide=sideOf(c.x,c.y)===sideOf(S.tree.x,S.tree.y);
    if(c.climbed){
      if(fear>20||(d>0.7&&thirst<85))c.calm=0;else c.calm=(c.calm||0)+0.25;
      if(c.calm<4){halt(c,d>0.7&&fear<20?'sleep':'tree');return}
      c.climbed=false;
    }
    if(fear>40+c.fearAdj&&fear>thirst){
      if(!src){const n=nearestAny(c,['croc','boar']);src=n&&n.o}
      if(c.carrying&&src&&src.kind==='boar'){c.carrying=false;emitLog('The human drops the driftwood and runs!')}
      const reach=src&&src.kind==='boar'?28:22;
      if(sameSide&&treeD<reach&&src&&dist(src,c)<16&&dist(src,S.tree)>treeD*0.6){
        if(treeD<1.5){c.climbed=true;c.calm=0;halt(c,'tree');if(src.kind==='boar')end('boar_tree');return}
        toward(c,S.tree.x,S.tree.y,true);c.state='flee';return}
      src?away(c,src.x,src.y,true):toward(c,SIDE_CENTRE[1].x,50,true);c.state='flee';return;
    }
    if(d>0.7&&thirst<80){if(treeD<1.5){c.climbed=true;c.calm=0;halt(c,'sleep');return}goTo(c,S.tree.x,S.tree.y,false);c.state='home';return}
    if(thirst>55||(drinking&&thirst>5)){
      if(dist(c,S.spot)<1.4&&H(S.spot.x,S.spot.y)>S.sea){halt(c,'drink');return}
      const p=H(S.spot.x,S.spot.y)>S.sea?S.spot:nearestDry(c);goTo(c,p.x,p.y,false);c.state='thirsty';return;
    }
    if(hunger>60){const k=nearestCarrot(c,25);if(k){goTo(c,k.x,k.y,false);c.state='eat';return}}
    // fishing: food, but kneeling at the river is as risky as drinking
    if(hunger>68||c.state==='fish'&&S.t<c.fishUntil){
      const f=fishSpot(c);if(dist(c,f)<1.4&&H(f.x,f.y)>S.sea){if(c.state!=='fish')c.fishUntil=S.t+rand(4,6);
        if(S.t>=c.fishUntil){c.hunger=Math.max(0,c.hunger-55);c.nudges=c.nudges.filter(n=>n.key!=='hunger');emitLog('The human lands a fish.');c.state='wander'}
        else{halt(c,'fish');return}}
      else{goTo(c,f.x,f.y,false);c.state='tofish';return}}
    // the raft: gather driftwood, carry it to the beach
    if(S.raftLogs<RAFT_GOAL&&!c.idleUntil||S.t>(c.idleUntil||0)&&S.raftLogs<RAFT_GOAL){
      if(c.carrying){if(dist(c,S.raft)<1.8){c.carrying=false;S.raftLogs++;
          if(S.raftLogs>=RAFT_GOAL){emitLog('The raft is finished!',false);end('raft');return}
          emitLog(`The human lashes a log to the raft (${S.raftLogs} of ${RAFT_GOAL}).`);if(Math.random()<0.25)c.idleUntil=S.t+rand(5,9)}
        else{goTo(c,S.raft.x,S.raft.y,false);c.state='carry';return}}
      else if(S.wood.length){
        if(c.state==='gather'){if(S.t>=c.gatherUntil){const i=S.wood.findIndex(w=>dist(w,c)<2);if(i>=0){S.wood.splice(i,1);c.carrying=true}c.state='carry';return}halt(c,'gather');return}
        let w=null,bd=1e9;for(const p of S.wood){const d=dist(c,p)+(sideOf(p.x,p.y)!==sideOf(c.x,c.y)?15:0);if(d<bd){bd=d;w=p}}
        if(dist(c,w)<1.5){c.gatherUntil=S.t+2.5;halt(c,'gather');return}
        goTo(c,w.x,w.y,false);c.state='wood';return}
    }
    wander(c,'wander');
  },
  croc(c){
    const fear=drive(c,'fear'),hunger=drive(c,'hunger');
    if(c.state==='bask'&&S.t<c.baskUntil&&hunger<55&&fear<40){halt(c,'bask');return}
    if(fear>40){const a=Math.atan2(c.y-50,c.x-50);crocGo(c,clamp(48+Math.cos(a)*52,2,98.5),clamp(50+Math.sin(a)*46,3,97),true);c.state='retreat';return}
    if(hunger>35){const prey=seen(c,['human','fox','rabbit'],sightOf(c),true);
      for(const o of S.creatures)if(o.alive&&o.kind!=='eagle'&&o.kind!=='boar'&&(o.state==='drink'||o.state==='fish')&&o.ward<=0&&!prey.some(p=>p.o===o)){const d=dist(o,c);if(d<c.hearing)prey.push({o,d})}
      if(prey.length){const score=p=>p.d-(p.o.state==='drink'||p.o.state==='fish'||p.o.swim?30:0)-(H(p.o.x,p.o.y)<S.sea+CROC_LUNGE&&!onLog(p.o.x,p.o.y)?15:0);
        prey.sort((a,b)=>score(a)-score(b));const r=prey[0];
        const reach=H(r.o.x,r.o.y)<S.sea+CROC_LUNGE&&!onLog(r.o.x,r.o.y),lunge=reach&&r.d<(r.o.swim?9:4.5);
        if(reach)toward(c,r.o.x,r.o.y,lunge);else crocGo(c,r.o.x,r.o.y,false);
        c.state=lunge?'hunt':'stalk';return}}
    if(hunger<30&&inRiver(c.x,c.y)&&Math.random()<0.04){c.baskUntil=S.t+rand(7,12);halt(c,'bask');return}
    wander(c,'patrol');
  },
  eagle(c){
    const fear=drive(c,'fear'),hunger=drive(c,'hunger'),d=dusk();
    if(fear>40){c.altT=1;const a=Math.atan2(c.y-50,c.x-50);toward(c,50+Math.cos(a)*44,50+Math.sin(a)*44,true);c.state='soar';return}
    if(d>0.7||S.t<(c.restUntil||0)){ // roost on its lookout
      if(dist(c,S.perch)<1.2){c.altT=0.15;halt(c,d>0.7?'sleep':'perch');return}
      c.altT=0.8;toward(c,S.perch.x,S.perch.y,false);c.state='home';return}
    if(c.state==='dive'&&c.tired){c.restUntil=S.t+rand(10,16);c.altT=0.9;c.state='soar';emitLog('The eagle misses and climbs away.');return}
    if(hunger>45+c.huntAdj){
      const r=seen(c,['rabbit'],c.sight*(1-0.5*d),true)[0];
      if(r&&(c.state==='dive'||c.alt>0.6)){c.altT=clamp(r.d/18,0,1);toward(c,r.o.x,r.o.y,r.d<16);c.state=r.d<16?'dive':'stoop';return}
      if(c.state==='dive'){c.state='soar';c.altT=1}
    }
    // circle on the thermals, drifting slowly across the island
    c.altT=1;if(S.t>(c.wtime||0)){const p=landPoint(0.05,1);c.cx=p.x;c.cy=p.y;c.wtime=S.t+rand(8,14);c.circ=Math.random()<0.5?1:-1}
    const dx=c.x-c.cx,dy=c.y-c.cy,l=Math.hypot(dx,dy)||1,pull=(l-12)/12;
    setDir(c,-dy/l*c.circ-dx/l*pull,dx/l*c.circ-dy/l*pull,false);c.state='soar';
  },
  boar(c){
    const fear=drive(c,'fear'),hunger=drive(c,'hunger');
    if(fear>45){const n=nearestAny(c,['human','fox','croc']);if(n)away(c,n.o.x,n.o.y,true);else wander(c,'flee');c.state='flee';return}
    if(c.state==='charge'&&c.tired){c.restUntil=S.t+rand(6,9);c.state='snort'}
    if(S.t<(c.restUntil||0)){halt(c,'snort');return}
    if(hunger>55+c.huntAdj){const t=seen(c,['human','fox'],c.sight)[0];
      if(t&&t.o.state!=='tree'){toward(c,t.o.x,t.o.y,true);c.state='charge';return}}
    if(hunger>35){const k=nearestCarrot(c,30);if(k){goTo(c,k.x,k.y,false);c.state='eat';return}
      if(c.state==='root'&&S.t<c.rootUntil){halt(c,'root');return}
      if(Math.random()<0.05){c.rootUntil=S.t+rand(3,5);c.hunger=Math.max(0,c.hunger-6);halt(c,'root');return}}
    wander(c,'wander');
  },
};
function fishSpot(c){const sd=sideOf(c.x,c.y),y=clamp(c.y,RIVER_N+8,RIVER_S-8);return{x:riverX(y)+(sd?1:-1)*(riverW(y)+0.7),y}}
function decide(c){
  if(c.kind==='eagle'){BRAIN.eagle(c);return}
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
  if(c.carrying)spd*=0.85;
  if(c.kind==='eagle'){c.alt+=clamp(c.altT-c.alt,-0.7*dt,0.5*dt);if(c.state==='soar'&&!c.wantSprint)spd=c.walk}
  let vx=c.ix*spd,vy=c.iy*spd,gx=0,gy=0; // V_actual = V_intent + sum(V_environment)
  for(const g of S.gales){const dx=c.x-g.x,dy=c.y-g.y,d=Math.hypot(dx,dy);
    if(d<g.r&&d>0.01){const m=g.power*(1-d/g.r)*(1-0.5*g.t/g.dur);gx+=dx/d*m;gy+=dy/d*m}}
  if(c.hidden||c.climbed){vx=vy=gx=gy=0}
  if(c.kind==='eagle'&&(gx||gy)){gx*=1.6;gy*=1.6;if(c.state==='dive'){c.state='soar';c.altT=1}} // a gale throws a flier about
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
  for(const a of S.creatures)if(a.alive&&(a.kind==='fox'||a.kind==='croc'||a.kind==='eagle'||a.kind==='boar'))for(const b of al){if(a===b)continue;const d=Math.hypot(a.x-b.x,a.y-b.y);
    if(a.kind==='eagle'){if(b.kind==='rabbit'&&a.state==='dive'&&a.alt<0.3&&d<1.6)return end('eagle_rabbit',b);continue}
    if(a.kind==='boar'){if(a.state==='charge'&&d<1.4&&(b.kind==='human'||b.kind==='fox')){a.state='snort';a.restUntil=S.t+rand(6,9);a.hunger=Math.max(0,a.hunger-30);
        if(b.kind==='human'){b.knockedUntil=S.t+1.6;b.carrying=false;emitLog('The boar bowls the human over!')}else{b.nudges.push({key:'fear',mult:1,add:60,t:0,dur:4});emitLog('The boar sends the fox flying!')}}continue}
    if(a.kind==='fox'&&b.kind==='rabbit'&&d<1.2&&!a.swim)return end('fox_rabbit',b);
    if(a.kind==='croc'&&(b.kind==='human'||b.kind==='fox'||b.kind==='rabbit')&&d<2.4&&H(b.x,b.y)<S.sea+CROC_LUNGE&&!onLog(b.x,b.y))return end('croc_'+b.kind,b)}
  for(const c of S.creatures){
    if(!c.alive||(c.kind!=='rabbit'&&c.kind!=='human'&&c.kind!=='boar'))continue;
    if(c.kind==='boar'&&drive(c,'hunger')<35)continue;
    if(c.kind==='human'&&drive(c,'hunger')<50)continue;
    const i=S.carrots.findIndex(k=>Math.hypot(k.x-c.x,k.y-c.y)<1.8);
    if(i<0)continue;
    const ate=S.carrots.splice(i,1)[0];S.puffs.push({x:ate.x,y:ate.y,t:0});c.hunger=Math.max(0,c.hunger-70);c.nudges=c.nudges.filter(n=>n.key!=='hunger');
    if(c.kind==='rabbit'){S.carrotsEaten++;emitLog(`A rabbit munches a carrot (${S.carrotsEaten} of ${CARROT_GOAL}).`);
      if(S.carrotsEaten>=CARROT_GOAL)return end('carrots')}
    else if(c.kind==='boar')emitLog('The boar gobbles up a carrot.');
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
  for(const g of S.gales){g.t+=dt;if(!g.hitRaft&&S.raftLogs>0&&dist(g,S.raft)<g.r*0.7){g.hitRaft=1;S.raftLogs--;emitLog('The gale tears a log off the raft.')}} S.gales=S.gales.filter(g=>g.t<g.dur);
  if(S.raftLogs>0&&S.fires.some(f=>!f.hitRaft&&dist(f,S.raft)<f.r+2&&(f.hitRaft=1))){S.raftLogs=Math.max(0,S.raftLogs-2);emitLog('Fire licks at the raft. Two logs burn.')}
  S.wood=S.wood.filter(w=>!inFire(w.x,w.y)&&H(w.x,w.y)>S.sea);
  S.woodTimer+=dt;if(S.woodTimer>9){S.woodTimer=0;if(S.wood.length<3)S.wood.push(beachPoint(-1,[S.raft,...S.wood],8,S.raft,34))}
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
const KN=['rabbit','fox','human','croc','eagle','boar'];
const r1=v=>Math.round(v*10)/10;
function viewModel(){
  if(!S)return null;
  return{
    sea:Math.round(S.sea*1000)/1000,dusk:Math.round(dusk()*100)/100,fl:S.flood?1:0,t:Math.max(0,Math.ceil(DAY-S.t)),
    c:S.creatures.filter(c=>c.alive).map(c=>[KN.indexOf(c.kind),r1(c.x),r1(c.y),Math.round(Math.atan2(c.hy,c.hx)*100)/100,
      (c.moving?1:0)|(c.hidden?2:0)|(c.climbed?4:0)|(c.ward>0?8:0)|(c.swim?16:0)|(c.wantSprint&&c.moving?32:0)|(c.carrying?64:0),c.state,c.id,c.kind==='eagle'?r1(c.alt):0]),
    k:S.carrots.map(k=>[r1(k.x),r1(k.y)]),
    f:S.fires.map(f=>[r1(f.x),r1(f.y),r1(f.t/f.dur)]),
    g:S.gales.map(g=>[r1(g.x),r1(g.y),r1(g.t)]),
    p:S.puffs.map(q=>[r1(q.x),r1(q.y),r1(q.t),q.big?1:0]),
    b:S.burrows.map(b=>[r1(b.x),r1(b.y)]),w:[r1(S.spot.x),r1(S.spot.y)],tr:[r1(S.tree.x),r1(S.tree.y)],
    rf:[r1(S.raft.x),r1(S.raft.y),S.raftLogs,RAFT_GOAL],wd:S.wood.map(w=>[r1(w.x),r1(w.y)]),dn:[r1(S.den.x),r1(S.den.y)],pc:[r1(S.perch.x),r1(S.perch.y)],
    v:S.over?(S.over.victim?[r1(S.over.victim.x),r1(S.over.victim.y),KN.indexOf(S.over.victim.kind)]:null):null,
  };
}
if(typeof module!=='undefined')module.exports={};
