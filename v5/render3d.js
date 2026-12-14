// Isle of Whims v3 — the 3D island for the shared screen (three.js). Phones keep the 2D map (render.js).
// Reads the same view model as the 2D renderer. Map (x, y) in 0..100 becomes world (X = x-50, Z = y-50); heights are H()*HS.
import * as THREE from '../vendor/three/three.module.min.js';

const HS=7;                     // height scale: map heights to world units
const GROUND=(x,y)=>H(x,y)*HS;
const W2M=(X,Z)=>({x:X+50,y:Z+50});
const SRGB=THREE.SRGBColorSpace;

function hash(x,y){const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)}
function vnoise(x,y){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
  const a=hash(xi,yi),b=hash(xi+1,yi),c=hash(xi,yi+1),d=hash(xi+1,yi+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
const mix=(a,b,t)=>a+(b-a)*t;
const lerpC=(a,b,t)=>new THREE.Color().copy(a).lerp(b,t);

let renderer,scene,camera,canvas,ok=false,quality='high';
let sun,moon,hemi,water,waterGeo,terrain,fireflies,rain,particles,ringPool=[],firePool=[],carrotPool=[];
let siteKey='',siteGroup=null;
const models=new Map();          // creature id → {group, kind, parts, a:{x,y,ph,ang}}
const badgeMats=new Map();
const T0=performance.now();

// ---------- Materials ----------
const M=(c,o={})=>new THREE.MeshStandardMaterial({color:new THREE.Color().setStyle(c,SRGB),roughness:0.85,metalness:0,...o});
const MAT={
  rabbit:M('#a08a74'),rabbitDark:M('#7c6754'),white:M('#f1ede6'),black:M('#1b1410',{roughness:0.4}),pink:M('#d9a3a0'),
  fox:M('#d0682a'),foxDark:M('#2b2019'),
  shirt:M('#3f6e96'),trousers:M('#3c3a3a'),skin:M('#c9926b'),hair:M('#3b2a1e'),
  croc:M('#56693a',{flatShading:true}),crocDark:M('#3e5129',{flatShading:true}),
  eye:new THREE.MeshStandardMaterial({color:0xd9c35a,emissive:0xfff0a0,emissiveIntensity:0}),
  bark:M('#6b4a2b'),barkLight:M('#c79a63'),leaf:M('#5a8f3a',{flatShading:true}),leafLight:M('#5f8f3a',{flatShading:true}),
  rock:M('#8d8a7c',{flatShading:true}),dirt:M('#7a5c3a'),hole:M('#1f150d',{roughness:1}),reed:M('#5f7d36'),
  carrot:M('#e47a22'),carrotTop:M('#4f8f2e'),
  eagle:M('#5b3f27'),eagleDark:M('#3d2a1a'),beak:M('#e5b43a'),
  boar:M('#4a3729',{flatShading:true}),boarDark:M('#2e221a',{flatShading:true}),snout:M('#9b7b6b'),tusk:M('#efe6d2'),
  drift:M('#a58a68'),rope:M('#d8c08a'),
};
function mesh(geo,mat,x=0,y=0,z=0){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;return m}
const SPH=new THREE.SphereGeometry(1,18,14),SPHLO=new THREE.SphereGeometry(1,10,8);
function ell(mat,sx,sy,sz,x,y,z,lo){const m=mesh(lo?SPHLO:SPH,mat,x,y,z);m.scale.set(sx,sy,sz);return m}
function limb(mat,r,h,x,y,z){ // a limb that swings from its top
  const pivot=new THREE.Group();pivot.position.set(x,y,z);
  const m=mesh(new THREE.CylinderGeometry(r,r*0.85,h,8),mat,0,-h/2,0);pivot.add(m);return pivot;
}

// ---------- Creature models (all face +X) ----------
function makeRabbit(){
  const g=new THREE.Group(),body=new THREE.Group();g.add(body);
  body.add(ell(MAT.rabbit,1.25,0.85,0.85,0,0.85,0));
  body.add(ell(MAT.rabbit,0.58,0.55,0.55,1.05,1.35,0));
  const ears=[];
  for(const s of [-1,1]){const e=new THREE.Group();e.position.set(0.85,1.75,s*0.2);e.add(ell(MAT.rabbitDark,0.17,0.72,0.12,0,0.6,0,true));e.rotation.z=-0.35;e.rotation.x=s*0.12;body.add(e);ears.push(e)}
  body.add(ell(MAT.white,0.32,0.32,0.32,-1.25,1.0,0,true));
  for(const s of [-1,1])body.add(ell(MAT.black,0.08,0.08,0.08,1.48,1.45,s*0.24,true));
  return{g,parts:{body,ears},h:3.0};
}
function makeFox(){
  const g=new THREE.Group();
  g.add(ell(MAT.fox,1.7,0.72,0.68,0,1.5,0));
  g.add(ell(MAT.white,0.55,0.5,0.45,1.3,1.35,0,true));
  const head=new THREE.Group();head.position.set(1.95,2.0,0);g.add(head);
  head.add(ell(MAT.fox,0.62,0.55,0.58,0,0,0));
  const snout=mesh(new THREE.ConeGeometry(0.3,0.95,10),MAT.fox,0.75,-0.12,0);snout.rotation.z=-Math.PI/2;head.add(snout);
  head.add(ell(MAT.black,0.11,0.11,0.11,1.22,-0.12,0,true));
  for(const s of [-1,1]){const ear=mesh(new THREE.ConeGeometry(0.22,0.6,8),MAT.fox,-0.1,0.6,s*0.3);ear.rotation.x=s*0.25;head.add(ear);
    const eye=ell(MAT.eye,0.08,0.08,0.08,0.45,0.15,s*0.27,true);head.add(eye)}
  const tail=new THREE.Group();tail.position.set(-1.4,1.6,0);g.add(tail);
  tail.add(ell(MAT.fox,1.15,0.4,0.4,-1.0,-0.05,0));tail.add(ell(MAT.white,0.35,0.32,0.32,-2.05,-0.08,0,true));tail.rotation.z=0.25;
  const legs=[];for(const [x,z] of [[0.95,0.38],[0.95,-0.38],[-0.95,0.38],[-0.95,-0.38]]){const l=limb(MAT.foxDark,0.13,1.15,x,1.15,z);g.add(l);legs.push(l)}
  return{g,parts:{legs,tail,eyes:true},h:2.9};
}
function makeEagle(){
  const g=new THREE.Group(),body=new THREE.Group();g.add(body);
  body.add(ell(MAT.eagle,1.05,0.42,0.48,0,0,0));
  body.add(ell(MAT.white,0.42,0.4,0.38,1.05,0.18,0));
  const beak=mesh(new THREE.ConeGeometry(0.14,0.45,8),MAT.beak,1.5,0.1,0);beak.rotation.z=-Math.PI/2-0.4;body.add(beak);
  for(const s of [-1,1])body.add(ell(MAT.black,0.06,0.06,0.06,1.28,0.3,s*0.2,true));
  const tail=mesh(new THREE.BoxGeometry(0.9,0.08,0.7),MAT.white,-1.25,0,0);body.add(tail);
  const wings=[];for(const s of [-1,1]){const w=new THREE.Group();w.position.set(0.1,0.1,s*0.35);body.add(w);
    const blade=mesh(new THREE.BoxGeometry(1.1,0.08,2.6),MAT.eagle,0,0,s*1.3);w.add(blade);
    const tip=mesh(new THREE.BoxGeometry(0.8,0.06,1.0),MAT.eagleDark,-0.15,0,s*3.0);w.add(tip);wings.push(w)}
  return{g,parts:{body,wings},h:1.0};
}
function makeBoar(){
  const g=new THREE.Group();
  g.add(ell(MAT.boar,1.55,0.95,0.85,0,1.35,0));
  g.add(ell(MAT.boarDark,1.25,0.35,0.35,-0.1,2.1,0));
  const head=new THREE.Group();head.position.set(1.55,1.25,0);g.add(head);
  head.add(ell(MAT.boar,0.8,0.68,0.62,0,0,0));
  const snout=mesh(new THREE.CylinderGeometry(0.3,0.36,0.5,10),MAT.snout,0.85,-0.2,0);snout.rotation.z=Math.PI/2;head.add(snout);
  for(const s of [-1,1]){const tk=mesh(new THREE.ConeGeometry(0.07,0.45,6),MAT.tusk,0.8,0.05,s*0.3);tk.rotation.z=-0.5;head.add(tk);
    const ear=mesh(new THREE.ConeGeometry(0.18,0.45,6),MAT.boarDark,-0.2,0.6,s*0.35);ear.rotation.x=s*0.4;head.add(ear);
    head.add(ell(MAT.eye,0.07,0.07,0.07,0.45,0.25,s*0.36,true))}
  const legs=[];for(const [x,z] of [[0.9,0.45],[0.9,-0.45],[-0.9,0.45],[-0.9,-0.45]]){const l=limb(MAT.boarDark,0.18,0.95,x,0.95,z);g.add(l);legs.push(l)}
  return{g,parts:{legs,head,eyes:true},h:2.4};
}
function makeHuman(){
  const g=new THREE.Group();
  const carry=mesh(new THREE.CylinderGeometry(0.22,0.22,2.6,8),MAT.drift,0.35,3.0,0);carry.rotation.x=Math.PI/2;carry.visible=false;g.add(carry);
  const rod=mesh(new THREE.CylinderGeometry(0.04,0.05,3.2,5),MAT.bark,1.4,3.1,0.5);rod.rotation.z=-1.0;rod.visible=false;g.add(rod);
  const legs=[];for(const z of [0.24,-0.24]){const l=limb(MAT.trousers,0.19,1.45,0,1.5,z);g.add(l);legs.push(l)}
  const torso=mesh(new THREE.CapsuleGeometry(0.48,0.9,6,12),MAT.shirt,0,2.35,0);torso.scale.set(0.85,1,1.2);g.add(torso);
  const arms=[];for(const z of [0.72,-0.72]){const a=limb(MAT.skin,0.13,1.25,0,3.0,z);g.add(a);arms.push(a)}
  g.add(ell(MAT.skin,0.45,0.48,0.45,0.05,3.6,0));
  const hair=ell(MAT.hair,0.47,0.36,0.47,-0.06,3.78,0);g.add(hair);
  return{g,parts:{legs,arms,carry,rod},h:4.1};
}
function makeCroc(){
  const g=new THREE.Group();
  g.add(ell(MAT.croc,2.4,0.55,1.0,0,0.55,0));
  g.add(ell(MAT.crocDark,1.9,0.18,0.7,0,1.0,0,true));
  g.add(ell(MAT.croc,0.85,0.42,0.62,2.25,0.6,0));
  const snout=mesh(new THREE.BoxGeometry(2.2,0.36,0.72),MAT.croc,3.6,0.52,0);g.add(snout);
  for(const s of [-1,1])g.add(ell(MAT.eye,0.17,0.17,0.17,2.45,0.98,s*0.36,true));
  const segs=[];let parent=g,x=-2.2;
  for(const [len,w] of [[1.3,0.75],[1.2,0.55],[1.1,0.38],[1.0,0.22]]){
    const seg=new THREE.Group();seg.position.set(x,0.55,0);parent.add(seg);
    seg.add(ell(MAT.croc,len*0.6,w*0.55,w,-len*0.5,0,0,true));
    segs.push(seg);parent=seg;x=-len;
  }
  for(const [lx,lz] of [[1.3,1.0],[1.3,-1.0],[-1.2,1.0],[-1.2,-1.0]]){const l=mesh(new THREE.BoxGeometry(0.7,0.25,0.35),MAT.crocDark,lx,0.2,lz);l.rotation.y=lz>0?0.5:-0.5;g.add(l)}
  return{g,parts:{segs,eyes:true},h:1.2};
}
const MAKERS={rabbit:makeRabbit,fox:makeFox,human:makeHuman,croc:makeCroc,eagle:makeEagle,boar:makeBoar};
// Relative sizes: human ~7 units tall, fox ~3.6 tall and ~8 long nose to tail, rabbit ~2.1 long, crocodile ~16 long, trees ~9–12 tall
const SIZE={rabbit:0.85,fox:1.25,human:1.7,croc:1.42,eagle:1.25,boar:1.45};

// ---------- World ----------
function buildTerrain(){
  const N=260,geo=new THREE.PlaneGeometry(116,100,302,N);geo.rotateX(-Math.PI/2);
  const pos=geo.attributes.position,col=new Float32Array(pos.count*3),c=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const X=pos.getX(i),Z=pos.getZ(i),x=X+50,y=Z+50,h=H(x,y);pos.setY(i,h*HS);
    const n=(vnoise(x*0.35,y*0.35)*0.6+vnoise(x*1.3,y*1.3)*0.4)*2-1,mo=Math.max(0,1-Math.abs(x-riverX(y))/16);
    let r,g,b;
    if(h<-0.02){const d=Math.min(1,-h/0.4);r=mix(176,46,d);g=mix(160,84,d);b=mix(118,84,d)}
    else if(h<0.045){r=150;g=134;b=98}
    else if(h<0.11){r=212;g=193;b=146}
    else{const t=Math.min(1,(h-0.12)/0.75);r=mix(112,74,t)-mo*16;g=mix(148,108,t)+mo*4;b=mix(72,58,t)-mo*6;
      if(h>0.92){const q=Math.min(1,(h-0.92)/0.12);r=mix(r,132,q);g=mix(g,126,q);b=mix(b,108,q)}
      if(h<0.16){const q=(h-0.11)/0.05;r=mix(200,r,q);g=mix(184,g,q);b=mix(140,b,q)}}
    r+=n*12;g+=n*14;b+=n*7;
    c.setRGB(Math.max(0,r)/255,Math.max(0,g)/255,Math.max(0,b)/255,SRGB);col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b;
  }
  geo.setAttribute('color',new THREE.BufferAttribute(col,3));geo.computeVertexNormals();
  terrain=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.95}));terrain.receiveShadow=true;scene.add(terrain);
  // seabed beyond the island square
  const bed=new THREE.Mesh(new THREE.PlaneGeometry(600,600),new THREE.MeshStandardMaterial({color:new THREE.Color().setStyle('#2e5a5c',SRGB),roughness:1}));
  bed.rotation.x=-Math.PI/2;bed.position.y=-3.2;scene.add(bed);
}
function buildWater(){
  waterGeo=new THREE.PlaneGeometry(320,320,110,110);waterGeo.rotateX(-Math.PI/2);
  water=new THREE.Mesh(waterGeo,new THREE.MeshStandardMaterial({color:new THREE.Color().setStyle('#1f7484',SRGB),transparent:true,opacity:0.8,roughness:0.12,metalness:0.25}));
  water.receiveShadow=true;scene.add(water);
}
function buildScenery(){
  let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
  const trees=[],bushes=[],rocks=[];
  for(let n=0;n<3000&&(trees.length<22||bushes.length<90||rocks.length<40);n++){
    const x=6+rnd()*88,y=6+rnd()*88,h=H(x,y);if(h<0.16||Math.abs(x-riverX(y))<7)continue;const r=rnd();
    if(h>0.5&&r<0.3&&trees.length<22)trees.push({x,y,s:0.85+rnd()*0.4});
    else if(r<0.75&&bushes.length<90)bushes.push({x,y,s:0.5+rnd()*0.6});
    else if(rocks.length<40)rocks.push({x,y,s:0.35+rnd()*0.7,a:rnd()*3});
  }
  const dummy=new THREE.Object3D(),col=new THREE.Color();
  const trunk=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22,0.35,2.4,6),MAT.bark,trees.length);
  const crown=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.7,1),MAT.leaf,trees.length);
  trees.forEach((t,i)=>{const gy=GROUND(t.x,t.y);dummy.position.set(t.x-50,gy+1.2*t.s*1.7,t.y-50);dummy.scale.set(t.s,t.s*1.7,t.s);dummy.rotation.set(0,t.x,0);dummy.updateMatrix();trunk.setMatrixAt(i,dummy.matrix);
    dummy.position.set(t.x-50,gy+(4.08*1.7+0.4)*t.s,t.y-50);dummy.scale.set(t.s,t.s*1.5,t.s);dummy.updateMatrix();crown.setMatrixAt(i,dummy.matrix);
    col.setStyle(['#5a8f3a','#6a9a40','#4d8034','#73a345'][i%4],SRGB);crown.setColorAt(i,col)});
  const bush=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.9,1),MAT.leafLight,bushes.length);
  bushes.forEach((b,i)=>{dummy.position.set(b.x-50,GROUND(b.x,b.y)+0.4*b.s,b.y-50);dummy.scale.set(b.s*1.2,b.s*0.8,b.s*1.2);dummy.rotation.set(0,b.x,0);dummy.updateMatrix();bush.setMatrixAt(i,dummy.matrix);
    col.setStyle(['#5e8c3e','#6b9744','#527f36'][i%3],SRGB);bush.setColorAt(i,col)});
  const rock=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.8,0),MAT.rock,rocks.length);
  rocks.forEach((r,i)=>{dummy.position.set(r.x-50,GROUND(r.x,r.y)+0.15,r.y-50);dummy.scale.set(r.s*1.3,r.s*0.7,r.s);dummy.rotation.set(r.a,r.a*2,0);dummy.updateMatrix();rock.setMatrixAt(i,dummy.matrix)});
  for(const m of [trunk,crown,bush,rock]){m.castShadow=true;m.receiveShadow=true;scene.add(m)}
  // the log bridge
  const a=LOG.a,b=LOG.b,len=Math.hypot(b.x-a.x,b.y-a.y)+1.2;
  const log=mesh(new THREE.CylinderGeometry(0.85,0.95,len,14),MAT.bark,(a.x+b.x)/2-50,0.045*HS+0.75,(a.y+b.y)/2-50);
  log.rotation.z=Math.PI/2;log.rotation.y=-Math.atan2(b.y-a.y,b.x-a.x);scene.add(log);
  for(const p of [a,b]){const end=mesh(new THREE.CylinderGeometry(0.86,0.86,0.08,14),MAT.barkLight,0,0,0);end.rotation.z=Math.PI/2;end.rotation.y=log.rotation.y;
    const ang=Math.atan2(b.y-a.y,b.x-a.x),k=p===a?-1:1;end.position.set((a.x+b.x)/2-50+Math.cos(ang)*len/2*k,log.position.y,(a.y+b.y)/2-50+Math.sin(ang)*len/2*k);scene.add(end)}
}
// Burrows, the watering spot and the climbing tree move each round
function buildSites(vm){
  const key=JSON.stringify([vm.b,vm.w,vm.tr,vm.rf,vm.wd,vm.dn,vm.pc]);if(key===siteKey)return;siteKey=key;
  if(siteGroup)scene.remove(siteGroup);siteGroup=new THREE.Group();scene.add(siteGroup);
  for(const [x,y] of vm.b||[]){const gy=GROUND(x,y);
    const mound=mesh(new THREE.TorusGeometry(1.15,0.45,8,20),MAT.dirt,x-50,gy+0.12,y-50);mound.rotation.x=-Math.PI/2;mound.scale.z=0.5;siteGroup.add(mound);
    const hole=mesh(new THREE.CircleGeometry(1.0,20),MAT.hole,x-50,gy+0.1,y-50);hole.rotation.x=-Math.PI/2;siteGroup.add(hole)}
  if(vm.w){const [x,y]=vm.w;
    for(let i=0;i<9;i++){const rx=x-1.6+(i%3)*0.55+hash(i,x)*0.3,ry=y-2+Math.floor(i/3)*0.4,h=1.4+hash(i,y)*1.2;
      const reed=mesh(new THREE.CylinderGeometry(0.05,0.07,h,5),MAT.reed,rx-50,GROUND(rx,ry)+h/2,ry-50);reed.rotation.z=(hash(i,2)-0.5)*0.3;siteGroup.add(reed)}
    for(let i=0;i<5;i++){const a=i*1.3,px=x+Math.cos(a)*1.6,py=y+Math.sin(a)*1.4;siteGroup.add(ell(MAT.rock,0.35,0.2,0.3,px-50,GROUND(px,py)+0.1,py-50,true))}}
  if(vm.dn){const [x,y]=vm.dn,gy=GROUND(x,y); // the fox's den: an earth bank with a dark mouth
    siteGroup.add(ell(MAT.dirt,2.2,1.1,1.8,x-50,gy+0.2,y-50));const mo=mesh(new THREE.CircleGeometry(0.75,16),MAT.hole,x-50+1.6,gy+0.55,y-50);mo.rotation.y=Math.PI/2;siteGroup.add(mo)}
  if(vm.pc){const [x,y]=vm.pc,gy=GROUND(x,y); // the eagle's lookout rock
    siteGroup.add(mesh(new THREE.CylinderGeometry(0.9,1.6,3.6,7),MAT.rock,x-50,gy+1.8,y-50));siteGroup.add(ell(MAT.rock,1.1,0.4,1.1,x-50,gy+3.6,y-50,true))}
  for(const [x,y] of vm.wd||[]){const gy=GROUND(x,y); // driftwood on the sand
    for(let i=0;i<2;i++){const l=mesh(new THREE.CylinderGeometry(0.22,0.25,2.4-i*0.5,7),MAT.drift,x-50+i*0.3,gy+0.25+i*0.3,y-50+i*0.4);l.rotation.z=Math.PI/2;l.rotation.y=hash(i,x)*3;siteGroup.add(l)}}
  if(vm.rf){const [x,y,n,goal]=vm.rf,gy=GROUND(x,y); // the raft takes shape log by log
    for(let i=0;i<n;i++){const l=mesh(new THREE.CylinderGeometry(0.28,0.28,3.4,8),MAT.drift,x-50,gy+0.3,y-50+(i-(goal-1)/2)*0.6);l.rotation.z=Math.PI/2;siteGroup.add(l)}
    if(n>0)for(const dx of [-1,1]){const rope=mesh(new THREE.BoxGeometry(0.15,0.1,n*0.6),MAT.rope,x-50+dx,gy+0.6,y-50+((n-1)/2-(goal-1)/2)*0.6);siteGroup.add(rope)}
    const post=mesh(new THREE.CylinderGeometry(0.08,0.08,1.6,5),MAT.bark,x-50-goal*0.4,gy+0.8,y-50-1.6);siteGroup.add(post)}
  if(vm.tr){const [x,y]=vm.tr,gy=GROUND(x,y);
    const k=1.35;siteGroup.add(mesh(new THREE.CylinderGeometry(0.45*k,0.7*k,6*k,8),MAT.bark,x-50,gy+3*k,y-50));
    for(const [dx,dy,dz,r] of [[0,7.2,0,2.7],[-1.6,6.5,1.0,2.0],[1.7,6.7,-0.7,2.1],[0.3,8.4,0.3,1.8],[-0.7,6.3,-1.6,1.7]])
      siteGroup.add(ell(MAT.leaf,r*k,r*k*0.85,r*k,x-50+dx*k,gy+dy*k,y-50+dz*k))}
}
function badgeMat(ic){
  if(badgeMats.has(ic))return badgeMats.get(ic);
  const c=document.createElement('canvas');c.width=c.height=96;const g=c.getContext('2d');
  g.fillStyle='rgba(255,255,255,0.94)';g.beginPath();g.arc(48,48,44,0,7);g.fill();
  g.font='56px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(ic,48,53);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=SRGB;
  const m=new THREE.SpriteMaterial({map:tex,depthTest:false,transparent:true});badgeMats.set(ic,m);return m;
}
const ICON={flee:'❗',hunt:'🎯',stalk:'👀',eat:'🥕',thirsty:'💧',drink:'💧',retreat:'💨',swim:'🌊',prowl:'👃',tree:'🌳',sleep:'💤',home:'🏠',dive:'🎯',charge:'💢',fish:'🎣',gather:'🪵',bask:'☀️',den:'💤',knocked:'💫',snort:'💨'};

// ---------- Setup ----------
function init(cv){
  canvas=cv;
  try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})}catch(e){return false}
  if(!renderer.getContext())return false;
  renderer.outputColorSpace=SRGB;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  scene=new THREE.Scene();scene.fog=new THREE.Fog(0x8cc8dc,170,360);
  camera=new THREE.PerspectiveCamera(38,16/10,1,800);
  hemi=new THREE.HemisphereLight(0xcfe8ff,0x5a6a4a,1.15);scene.add(hemi);
  sun=new THREE.DirectionalLight(0xfff1dc,2.4);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-65,right:65,top:65,bottom:-65,near:10,far:300});sun.shadow.bias=-0.0006;sun.shadow.normalBias=0.4;
  scene.add(sun);scene.add(sun.target);
  moon=new THREE.DirectionalLight(0x8aa0e0,0);moon.position.set(60,80,-40);scene.add(moon);
  buildTerrain();buildWater();buildScenery();
  // fireflies, rain and a shared particle cloud for puffs, gales and fire sparks
  const ff=new THREE.BufferGeometry();ff.setAttribute('position',new THREE.BufferAttribute(new Float32Array(36*3),3));
  fireflies=new THREE.Points(ff,new THREE.PointsMaterial({color:0xe8ff96,size:0.9,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false}));scene.add(fireflies);
  const rg=new THREE.BufferGeometry(),rp=new Float32Array(1500*3);for(let i=0;i<1500;i++){rp[i*3]=(Math.random()-0.5)*140;rp[i*3+1]=Math.random()*45;rp[i*3+2]=(Math.random()-0.5)*140}
  rg.setAttribute('position',new THREE.BufferAttribute(rp,3));
  rain=new THREE.Points(rg,new THREE.PointsMaterial({color:0xcfe0ef,size:0.35,transparent:true,opacity:0.7,depthWrite:false}));rain.visible=false;scene.add(rain);
  const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(400*3),3));pg.setAttribute('color',new THREE.BufferAttribute(new Float32Array(400*3),3));
  particles=new THREE.Points(pg,new THREE.PointsMaterial({size:0.7,vertexColors:true,transparent:true,opacity:0.95,depthWrite:false}));scene.add(particles);
  for(let i=0;i<8;i++){const r=new THREE.Mesh(new THREE.TorusGeometry(1,0.12,6,48),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false}));r.rotation.x=-Math.PI/2;r.visible=false;scene.add(r);ringPool.push(r)}
  for(let i=0;i<3;i++){const g=new THREE.Group(),flames=[];
    for(let k=0;k<7;k++){const f=new THREE.Mesh(new THREE.ConeGeometry(0.9,2.6,8),new THREE.MeshBasicMaterial({color:k%2?0xffb347:0xff7a1a,transparent:true,opacity:0.85,depthWrite:false}));
      const a=k/7*Math.PI*2,r=k?2.2+hash(k,i)*1.8:0;f.position.set(Math.cos(a)*r,1.3,Math.sin(a)*r);g.add(f);flames.push(f)}
    const scorch=new THREE.Mesh(new THREE.CircleGeometry(6.3,28),new THREE.MeshBasicMaterial({color:0x1e1610,transparent:true,opacity:0.5,depthWrite:false}));scorch.rotation.x=-Math.PI/2;scorch.position.y=0.15;g.add(scorch);
    const light=new THREE.PointLight(0xff8a3a,0,26,1.6);light.position.y=3;g.add(light);
    g.visible=false;scene.add(g);firePool.push({g,flames,light})}
  for(let i=0;i<20;i++){const g=new THREE.Group();const body=mesh(new THREE.ConeGeometry(0.32,1.5,8),MAT.carrot,0,0.4,0);body.rotation.z=Math.PI/2*0.85;g.add(body);
    for(const s of [-1,0,1]){const lf=mesh(new THREE.ConeGeometry(0.1,0.8,4),MAT.carrotTop,-0.75,0.75,s*0.15);lf.rotation.z=0.6;g.add(lf)}
    g.scale.setScalar(0.85);g.visible=false;scene.add(g);carrotPool.push(g)}
  // rings for aiming, ward and nudge glow, one set per creature slot
  new ResizeObserver(size).observe(canvas);size();
  ok=true;return true;
}
function size(){
  if(!renderer)return;const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,quality==='high'?1.75:1));
  renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
function setQuality(q){quality=q;if(!renderer)return;renderer.shadowMap.enabled=q==='high';sun.castShadow=q==='high';
  scene.traverse(o=>{if(o.material)o.material.needsUpdate=true});size()}

// ---------- Per-frame ----------
const C={daySky:new THREE.Color(0x8cc8dc),duskSky:new THREE.Color(0xe7a46e),nightSky:new THREE.Color(0x0e1a36),
  daySun:new THREE.Color(0xfff1dc),duskSun:new THREE.Color(0xffa860),dayHemi:new THREE.Color(0xcfe8ff),nightHemi:new THREE.Color(0x30406e)};
const TMP=new THREE.Vector3();
function ringAt(i,x,y,gy,r,color,op){const m=ringPool[i];if(!m)return;m.visible=true;m.position.set(x-50,gy+0.25,y-50);m.scale.setScalar(r);m.material.color.set(color);m.material.opacity=op}
function render(vm,opts){
  if(!ok)return;const now=opts.now,t=(now-T0)/1000;
  const sea=vm?vm.sea:0,wy=sea*HS+0.02,d=vm?vm.dusk||0:0,night=Math.max(0,(d-0.5)*2);
  // water: gentle swell at the current water level
  const p=waterGeo.attributes.position;
  for(let i=0;i<p.count;i++){const X=p.getX(i),Z=p.getZ(i);p.setY(i,wy+Math.sin(X*0.16+t*1.1)*0.07+Math.cos(Z*0.13+t*0.8)*0.07)}
  p.needsUpdate=true;if((Math.floor(t*30)&1)===0)waterGeo.computeVertexNormals();
  // sun's path and the colour of the light
  const day=vm?Math.min(1,(DAY-vm.t)/DAY):0.2,ang=mix(-0.5,1.35,day);
  sun.position.set(Math.cos(ang)*-120,Math.max(12,Math.sin(Math.max(0.15,1.6-ang))*150),60);sun.target.position.set(0,0,0);
  const g1=d<0.45?d/0.45:1,g2=d<0.45?0:(d-0.45)/0.55;
  sun.color.copy(lerpC(C.daySun,C.duskSun,g1));sun.intensity=mix(2.4,0.12,g2)*(vm&&vm.fl?0.6:1);
  moon.intensity=night*0.55;hemi.color.copy(lerpC(C.dayHemi,C.nightHemi,g2));hemi.intensity=mix(1.15,0.35,g2);
  const sky=g2>0?lerpC(C.duskSky,C.nightSky,g2):lerpC(C.daySky,C.duskSky,g1*0.8);
  if(vm&&vm.fl)sky.lerp(new THREE.Color(0x5a6a78),0.5);
  scene.background=sky;scene.fog.color.copy(sky);
  // camera: a tabletop view from the south; it leans in on a chase
  const cam=opts.cam||{x:50,y:50,z:1},dist=103/cam.z,el=0.86;
  const tx=cam.x-50,tz=cam.y-50+4;
  camera.position.set(tx,dist*Math.sin(el),tz+dist*Math.cos(el));camera.lookAt(tx,0,tz-4);
  if(!vm){renderer.render(scene,camera);return}
  buildSites(vm);
  // carrots
  carrotPool.forEach((g,i)=>{const k=vm.k&&vm.k[i];g.visible=!!k;if(k){g.position.set(k[0]-50,GROUND(k[0],k[1])+0.1,k[1]-50);g.rotation.y=k[0]*3.1}});
  // fires
  firePool.forEach((f,i)=>{const fr=vm.f&&vm.f[i];f.g.visible=!!fr;if(!fr){f.light.intensity=0;return}
    const [x,y,pr]=fr,k=Math.min(1,(1-pr)*3);f.g.position.set(x-50,GROUND(x,y),y-50);
    f.flames.forEach((fl,j)=>{const s=(0.7+0.35*Math.sin(t*9+j*1.7))*k;fl.scale.set(s,s*(1+0.3*Math.sin(t*13+j)),s)});
    f.light.intensity=(60+25*Math.sin(t*17))*k});
  // particles: catch bursts (leaves and dust, never gore), carrot crumbs, gale leaves
  const pp=particles.geometry.attributes.position,pc=particles.geometry.attributes.color;let n=0;const col=new THREE.Color();
  for(const q of vm.p||[]){const [x,y,qt,big]=q,cnt=big?28:8,life=big?1.6:0.9,a=Math.max(0,1-qt/life);
    for(let i=0;i<cnt&&n<400;i++,n++){const an=i*2.39+x,r=(big?1.5:0.6)+qt*(big?7:4)*(0.6+(i%4)*0.15);
      pp.setXYZ(n,x-50+Math.cos(an)*r,GROUND(x,y)+1+qt*(big?3:1.5)-qt*qt*(big?1.4:1.5)+(i%3)*0.3,y-50+Math.sin(an)*r);
      col.set(big?(i%3?0x6c9a3a:0xb8925a):0xf08c32).multiplyScalar(0.4+0.6*a);pc.setXYZ(n,col.r,col.g,col.b)}}
  for(const w of vm.g||[]){const [x,y,gt]=w;for(let i=0;i<20&&n<400;i++,n++){const an=i*0.63+gt*2,r=3+gt*9+(i%4);
    pp.setXYZ(n,x-50+Math.cos(an)*r,GROUND(x,y)+1.5+(i%5)*0.4,y-50+Math.sin(an)*r);col.set(0x7fa848);pc.setXYZ(n,col.r,col.g,col.b)}}
  for(let i=n;i<400;i++)pp.setXYZ(i,0,-50,0);
  pp.needsUpdate=true;pc.needsUpdate=true;
  // rings: gales, big catch, aim/ward/glow around creatures
  let ri=0;ringPool.forEach(r=>{r.visible=false});
  for(const w of vm.g||[]){const [x,y,gt]=w;ringAt(ri++,x,y,GROUND(x,y)+1,2+gt*7,0xffffff,Math.max(0,0.7*(1-gt/2.5)))}
  for(const q of vm.p||[])if(q[3]){ringAt(ri++,q[0],q[1],GROUND(q[0],q[1])+0.5,1+q[2]*9,0xffffff,Math.max(0,0.8*(1-q[2]/1.6)))}
  // rain and fireflies
  rain.visible=!!vm.fl;if(rain.visible){const rp=rain.geometry.attributes.position;for(let i=0;i<rp.count;i++){let y=rp.getY(i)-1.4;if(y<wy)y+=45;rp.setY(i,y)}rp.needsUpdate=true}
  fireflies.material.opacity=night*0.95;
  if(night>0){const fp=fireflies.geometry.attributes.position;for(let i=0;i<36;i++){const y=12+((i*53.1)%76),x=riverX(y)+Math.sin(t*0.8+i*2)*5;
    fp.setXYZ(i,x-50,GROUND(x,y)+1.5+Math.sin(t*1.7+i)*0.8,y-50+Math.cos(t*0.9+i)*2)}fp.needsUpdate=true}
  // creatures
  const seen=new Set();
  for(const c of vm.c||[]){const [ki,x,y,heading,fl,state,id,alt]=c,kind=KN[ki];seen.add(id);
    let m=models.get(id);
    if(!m){const made=MAKERS[kind]();m={...made,kind,a:{x,y,ph:Math.random()*6,ang:heading,t:now},badge:new THREE.Sprite(badgeMat('❗'))};
      m.g.traverse(o=>{if(o.isMesh){o.castShadow=true}});m.base=SIZE[kind];m.h=made.h*SIZE[kind];m.g.scale.setScalar(m.base);m.badge.scale.set(3,3,1);m.badge.renderOrder=10;scene.add(m.g);scene.add(m.badge);models.set(id,m)}
    const hidden=!!(fl&2),climbed=!!(fl&4),swim=!!(fl&16);
    m.g.visible=!hidden;
    const dt=Math.max(0.001,(now-m.a.t)/1000),mv=Math.hypot(x-m.a.x,y-m.a.y);m.a.ph+=mv*1.6;m.a.x=x;m.a.y=y;m.a.t=now;
    let da=heading-m.a.ang;while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;m.a.ang+=da*Math.min(1,dt*8);
    let gx=x,gy=y,ground=GROUND(x,y);
    if(climbed&&vm.tr){gx=vm.tr[0]+0.6;gy=vm.tr[1]+0.6;ground=GROUND(gx,gy)+8.6}
    else if(kind==='eagle'){const onRock=vm.pc&&Math.hypot(x-vm.pc[0],y-vm.pc[1])<1.5&&alt<0.3;ground=onRock?GROUND(vm.pc[0],vm.pc[1])+4.1:Math.max(ground,wy)+1.2+(alt||0)*20}
    else if(kind==='croc'&&ground<wy)ground=wy-0.55;
    else if(swim)ground=wy-1.0;
    else if(onLog(x,y))ground=Math.max(ground,0.045*HS+1.5);
    const moving=(fl&1)&&!climbed,ph=m.a.ph,P=m.parts;
    m.g.position.set(gx-50,ground,gy-50);m.g.rotation.y=-m.a.ang;
    if(kind==='rabbit'){P.body.position.y=moving?Math.abs(Math.sin(ph*1.3))*0.55:0;for(const e of P.ears)e.rotation.z=state==='flee'?-0.9:-0.35}
    if(kind==='fox'){P.legs.forEach((l,i)=>{l.rotation.z=moving?Math.sin(ph*1.6+(i===0||i===3?0:Math.PI))*0.55:0});P.tail.rotation.y=Math.sin(t*2.2)*0.35}
    if(kind==='human'){const s=moving?Math.sin(ph*1.9)*0.6:0;P.legs[0].rotation.z=s;P.legs[1].rotation.z=-s;P.arms[0].rotation.z=-s*0.8;P.arms[1].rotation.z=s*0.8;m.g.scale.setScalar(m.base*(climbed?0.8:1))}
    if(kind==='eagle'){const perched=state==='perch'||state==='sleep',dive=state==='dive';
      P.wings.forEach((w,i)=>{const s=i?1:-1;w.rotation.x=perched?s*-1.25:dive?s*-0.9:s*Math.sin(t*(state==='soar'?1.6:6))*(state==='soar'?0.12:0.5)});
      P.body.rotation.z=dive?-0.6:0;m.g.rotation.x=state==='soar'?Math.sin(t*0.7)*0.15:0}
    if(kind==='boar'){P.legs.forEach((l,i)=>{l.rotation.z=moving?Math.sin(ph*(state==='charge'?2.6:1.8)+(i===0||i===3?0:Math.PI))*0.5:0});P.head.rotation.z=state==='root'?-0.5+Math.sin(t*6)*0.1:0}
    if(kind==='human'){P.carry.visible=!!(fl&64);P.rod.visible=state==='fish';if(state==='knocked'){m.g.rotation.z=1.3}else m.g.rotation.z=0}
    if(kind==='croc'){m.g.position.y+=state==='bask'?0.45:0;P.segs.forEach((s,i)=>{s.rotation.y=Math.sin(t*(moving?4:1.2)-i*0.7)*(moving?0.28:0.08)})}
    if(P.eyes)m.g.traverse(o=>{if(o.material===MAT.eye)o.material.emissiveIntensity=night*2.2});
    // badge and rings
    const ic=ICON[state],showB=ic&&!hidden&&opts.badges!==false;m.badge.visible=!!showB;
    if(showB){m.badge.material=badgeMat(ic);m.badge.position.set(gx-50,ground+m.h+2.2,gy-50)}
    if(!hidden){
      if(opts.aimCreature)ringAt(ri++,gx,gy,ground,4.6+Math.sin(t*5)*0.3,0xf3b443,0.95);
      if(fl&8){ringAt(ri++,gx,gy,ground+0.4,4.2+Math.sin(t*3)*0.25,0xffe58a,0.9)}
      const gl=opts.glow&&opts.glow.get(id);if(gl&&gl.v>0)ringAt(ri++,gx,gy,ground+0.2,3.6+(1.6-gl.v)*3,gl.col,Math.min(1,gl.v))}
  }
  for(const [id,m] of models)if(!seen.has(id)){scene.remove(m.g);scene.remove(m.badge);models.delete(id)}
  renderer.render(scene,camera);
}
// Screen point → map point, by casting a ray onto the ground or the water
const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
function pick(clientX,clientY){
  if(!ok)return null;const r=canvas.getBoundingClientRect();
  ndc.set(((clientX-r.left)/r.width)*2-1,-((clientY-r.top)/r.height)*2+1);ray.setFromCamera(ndc,camera);
  const hit=ray.intersectObjects([water,terrain],false).sort((a,b)=>a.distance-b.distance)[0];
  if(!hit)return null;const p=W2M(hit.point.x,hit.point.z);
  if(p.x<0||p.x>100||p.y<0||p.y>100)return null;return p;
}
function reset(){for(const [,m] of models){scene.remove(m.g);scene.remove(m.badge)}models.clear();siteKey=''}
window.RENDER3D={get ok(){return ok},init,render,pick,setQuality,reset};
window.dispatchEvent(new Event('render3d-ready'));
