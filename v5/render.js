// Isle of Whims v2 — realistic 2D renderer. Draws a view model (see viewModel() in sim.js) in map units.
// Used by the shared screen and by phones. Needs H, islandH, riverX, riverW, inRiver, LOG, KN from sim.js.

const RENDER=(()=>{
  const TR=640;                       // terrain texture resolution
  const HG=new Float32Array(TR*TR);   // height grid
  const SH=new Float32Array(TR*TR);   // hill shade 0..1
  const NZ=new Float32Array(TR*TR);   // detail noise -1..1
  const RV=new Uint8Array(TR*TR);     // 1 = river water area
  const MO=new Float32Array(TR*TR);   // moisture 0..1 (near the river)
  let built=false;
  function hash(x,y){const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)}
  function vnoise(x,y){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
    const a=hash(xi,yi),b=hash(xi+1,yi),c=hash(xi,yi+1),d=hash(xi+1,yi+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
  function build(){
    if(built)return;built=true;
    const s=100/TR;
    for(let j=0;j<TR;j++)for(let i=0;i<TR;i++){const x=(i+.5)*s,y=(j+.5)*s,k=j*TR+i;
      HG[k]=H(x,y);
      NZ[k]=(vnoise(x*0.35,y*0.35)*0.6+vnoise(x*1.3,y*1.3)*0.3+vnoise(x*4,y*4)*0.1)*2-1;
      const dr=Math.abs(x-riverX(y));RV[k]=dr<riverW(y)+0.05&&islandH(x,y)>-0.25?1:0;MO[k]=Math.max(0,1-dr/16)}
    for(let j=0;j<TR;j++)for(let i=0;i<TR;i++){const k=j*TR+i;
      const l=Math.max(0,HG[j*TR+Math.max(0,i-1)]),r=Math.max(0,HG[j*TR+Math.min(TR-1,i+1)]),u=Math.max(0,HG[Math.max(0,j-1)*TR+i]),d=Math.max(0,HG[Math.min(TR-1,j+1)*TR+i]);
      const nx=(l-r)*9,ny=(u-d)*9,nz=1,ln=Math.hypot(nx,ny,nz);
      SH[k]=Math.max(0,(nx*-0.55+ny*-0.6+nz*0.58)/ln)}
    makeProps();makeShimmer();
  }
  // Static scenery scattered once (seeded, so every screen agrees)
  const PROPS=[];
  function makeProps(){
    let seed=7;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
    for(let n=0;n<900&&PROPS.length<200;n++){const x=6+rnd()*88,y=6+rnd()*88,h=H(x,y);if(h<0.14)continue;
      const r=rnd();
      if(h>0.66&&r<0.35)PROPS.push({t:'tree',x,y,s:1.1+rnd()*0.9,h});
      else if(r<0.5)PROPS.push({t:'bush',x,y,s:0.7+rnd()*0.8,h});
      else if(r<0.78)PROPS.push({t:'tuft',x,y,s:0.6+rnd()*0.5,h});
      else if(r<0.9)PROPS.push({t:'rock',x,y,s:0.35+rnd()*0.5,h,a:rnd()*3})}
  }
  let shimmer=null;
  function makeShimmer(){
    shimmer=document.createElement('canvas');shimmer.width=shimmer.height=160;const g=shimmer.getContext('2d');
    let seed=3;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
    g.strokeStyle='rgba(255,255,255,0.55)';g.lineCap='round';
    for(let i=0;i<70;i++){const x=rnd()*160,y=rnd()*160,l=4+rnd()*12;g.lineWidth=0.6+rnd()*1.2;g.beginPath();g.moveTo(x,y);g.quadraticCurveTo(x+l/2,y-1.5,x+l,y);g.stroke()}
  }
  // ---------- Terrain texture, rebuilt when the water level moves ----------
  const cache={sea:null,can:null,mask:null,foam:null,tmp:null};
  const mix=(a,b,t)=>a+(b-a)*t;
  function terrain(sea){
    build();
    if(cache.can&&Math.abs(cache.sea-sea)<0.006)return cache;
    if(!cache.can){for(const k of ['can','mask','foam','tmp']){cache[k]=document.createElement('canvas');cache[k].width=cache[k].height=TR}}
    cache.sea=sea;
    const g=cache.can.getContext('2d'),img=g.createImageData(TR,TR),d=img.data;
    const m=cache.mask.getContext('2d'),mi=m.createImageData(TR,TR),md=mi.data;
    const f=cache.foam.getContext('2d'),fi=f.createImageData(TR,TR),fd=fi.data;
    for(let k=0;k<TR*TR;k++){
      const h=HG[k],e=h-sea,n=NZ[k],sh=SH[k];let r,gg,b;
      if(e<0){const dep=Math.min(1,-e/0.35);
        if(h>0&&sea>0){r=104;gg=112;b=82}                                  // flooded meadow: muddy water
        else if(RV[k]){r=mix(70,38,dep);gg=mix(124,86,dep);b=mix(110,86,dep)} // river: greener, slower water
        else{r=mix(64,14,dep);gg=mix(150,58,dep);b=mix(150,84,dep)}
        r+=n*5;gg+=n*6;b+=n*6;md[k*4+3]=255;
      }else{
        if(e<0.045){r=150;gg=134;b=98}                                      // wet sand
        else if(e<0.11){const t=(e-0.045)/0.065;r=mix(170,214,t);gg=mix(152,194,t);b=mix(110,146,t);r+=n*10;gg+=n*9;b+=n*6} // sand
        else{const t=Math.min(1,(h-0.12)/0.75),mo=MO[k];
          r=mix(112,74,t)-mo*16;gg=mix(146,108,t)+mo*4;b=mix(72,58,t)-mo*6;
          if(h>0.92){const q=Math.min(1,(h-0.92)/0.12);r=mix(r,132,q);gg=mix(gg,126,q);b=mix(b,108,q)}
          r+=n*14;gg+=n*16;b+=n*8;
          if(e<0.16){const q=(e-0.11)/0.05;r=mix(200,r,q);gg=mix(184,gg,q);b=mix(140,b,q)}}
        const L=0.7+sh*0.5;r*=L;gg*=L;b*=L;
      }
      const i=k*4;d[i]=r;d[i+1]=gg;d[i+2]=b;d[i+3]=255;
    }
    for(let j=1;j<TR-1;j++)for(let i=1;i<TR-1;i++){const k=j*TR+i;if(!md[k*4+3])continue;  // shoreline foam
      if(!md[(k-1)*4+3]||!md[(k+1)*4+3]||!md[(k-TR)*4+3]||!md[(k+TR)*4+3]){fd[k*4]=fd[k*4+1]=fd[k*4+2]=255;fd[k*4+3]=200}}
    g.putImageData(img,0,0);m.putImageData(mi,0,0);f.putImageData(fi,0,0);
    // scenery on dry land, drawn into the texture
    const s=TR/100;
    for(const p of PROPS){if(p.h-sea<0.12)continue;const x=p.x*s,y=p.y*s,z=p.s*s;
      if(p.t==='tree'){g.fillStyle='rgba(20,30,10,0.35)';g.beginPath();g.ellipse(x+z*0.45,y+z*0.55,z*1.05,z*0.85,0.6,0,7);g.fill();
        const gr=g.createRadialGradient(x-z*0.35,y-z*0.4,z*0.1,x,y,z*1.1);gr.addColorStop(0,'#6f9a4a');gr.addColorStop(0.6,'#3f6a2e');gr.addColorStop(1,'#2a4a22');
        g.fillStyle=gr;g.beginPath();g.arc(x,y,z,0,7);g.fill();}
      else if(p.t==='bush'){g.fillStyle='rgba(20,30,10,0.3)';g.beginPath();g.arc(x+z*0.3,y+z*0.35,z*0.75,0,7);g.fill();
        g.fillStyle='#4a7434';g.beginPath();g.arc(x,y,z*0.7,0,7);g.fill();g.fillStyle='rgba(150,190,100,0.45)';g.beginPath();g.arc(x-z*0.22,y-z*0.25,z*0.3,0,7);g.fill()}
      else if(p.t==='tuft'){g.strokeStyle='rgba(60,90,35,0.8)';g.lineWidth=Math.max(1,z*0.12);for(let q=-2;q<=2;q++){g.beginPath();g.moveTo(x+q*z*0.15,y+z*0.3);g.lineTo(x+q*z*0.3,y-z*0.4);g.stroke()}}
      else{g.fillStyle='rgba(0,0,0,0.25)';g.beginPath();g.ellipse(x+z*0.25,y+z*0.3,z*0.7,z*0.5,p.a,0,7);g.fill();
        g.fillStyle='#8d8a7c';g.beginPath();g.ellipse(x,y,z*0.65,z*0.48,p.a,0,7);g.fill();g.fillStyle='rgba(255,255,240,0.35)';g.beginPath();g.ellipse(x-z*0.18,y-z*0.15,z*0.28,z*0.18,p.a,0,7);g.fill()}}
    return cache;
  }
  // ---------- Per-creature animation memory (works from positions alone, so phones animate too) ----------
  const anim=new Map();
  function animFor(id,x,y,now){
    let a=anim.get(id);if(!a){a={x,y,ph:Math.random()*6,t:now,sp:0};anim.set(id,a)}
    const dt=Math.max(0.001,(now-a.t)/1000),d=Math.hypot(x-a.x,y-a.y);
    a.sp=a.sp*0.8+(d/dt)*0.2;a.ph+=d*1.6;a.x=x;a.y=y;a.t=now;return a;
  }
  // ---------- Creatures, drawn top-down in map units (1 unit = 1/100 of the island square) ----------
  function shadow(g,x,y,rx,ry,ang){g.save();g.translate(x+0.35,y+0.45);g.rotate(ang);g.fillStyle='rgba(10,20,10,0.28)';g.beginPath();g.ellipse(0,0,rx,ry,0,0,7);g.fill();g.restore()}
  function rabbit(g,c,a,now){
    const [,x,y,ang,fl]=c,mv=fl&1,hop=mv?Math.abs(Math.sin(a.ph*1.3)):0,flee=c[5]==='flee';
    shadow(g,x,y,1.3,0.85,ang);
    g.save();g.translate(x,y-hop*0.35);g.rotate(ang);const s=1+hop*0.08;g.scale(s,s);
    g.fillStyle='#f2efe8';g.beginPath();g.arc(-1.25,0,0.33,0,7);g.fill();
    const gr=g.createRadialGradient(0.1,-0.2,0.1,0,0,1.3);gr.addColorStop(0,'#bda78f');gr.addColorStop(1,'#87715d');
    g.fillStyle=gr;g.beginPath();g.ellipse(0,0,1.25,0.82,0,0,7);g.fill();
    g.fillStyle='#8e7864';g.beginPath();g.arc(1.05,0,0.55,0,7);g.fill();
    const ea=flee?0.08:0.3;
    for(const sd of [-1,1]){g.save();g.translate(0.75,sd*0.24);g.rotate(Math.PI+sd*ea);g.fillStyle='#836d59';g.beginPath();g.ellipse(0.55,0,0.62,0.17,0,0,7);g.fill();
      g.fillStyle='rgba(220,170,160,0.6)';g.beginPath();g.ellipse(0.55,0,0.42,0.07,0,0,7);g.fill();g.restore()}
    g.fillStyle='#1b1410';g.beginPath();g.arc(1.3,-0.27,0.08,0,7);g.arc(1.3,0.27,0.08,0,7);g.fill();
    g.restore();
  }
  function fox(g,c,a,now){
    const [,x,y,ang,fl]=c,mv=fl&1,ph=a.ph*1.6,sw=Math.sin(now/260+(c[6]||0))*0.5;
    shadow(g,x,y,2.2,0.8,ang);
    g.save();g.translate(x,y);g.rotate(ang);
    const leg=mv?Math.sin(ph)*0.32:0;g.fillStyle='#2b2019';
    for(const [lx,ly,o] of [[0.95,-0.62,1],[0.95,0.62,-1],[-0.85,-0.62,-1],[-0.85,0.62,1]]){g.beginPath();g.ellipse(lx+leg*o,ly,0.28,0.16,0,0,7);g.fill()}
    g.strokeStyle='#c4622a';g.lineCap='round';g.lineWidth=0.75;g.beginPath();g.moveTo(-1.2,0);g.bezierCurveTo(-2,sw*0.6,-2.6,sw*1.2,-3.1,sw*1.1);g.stroke();
    g.fillStyle='#f4efe6';g.beginPath();g.arc(-3.2,sw*1.1,0.34,0,7);g.fill();
    const gr=g.createLinearGradient(0,-0.7,0,0.7);gr.addColorStop(0,'#a9461b');gr.addColorStop(0.5,'#d8742f');gr.addColorStop(1,'#a9461b');
    g.fillStyle=gr;g.beginPath();g.ellipse(0,0,1.65,0.68,0,0,7);g.fill();
    g.fillStyle='#d26a2b';g.beginPath();g.ellipse(1.75,0,0.72,0.55,0,0,7);g.fill();
    g.beginPath();g.moveTo(2.2,-0.35);g.lineTo(2.85,0);g.lineTo(2.2,0.35);g.closePath();g.fill();
    g.fillStyle='#f3e9dc';g.beginPath();g.ellipse(2.15,-0.28,0.32,0.14,0.3,0,7);g.ellipse(2.15,0.28,0.32,0.14,-0.3,0,7);g.fill();
    g.fillStyle='#1d1612';g.beginPath();g.arc(2.88,0,0.11,0,7);g.fill();
    for(const sd of [-1,1]){g.fillStyle='#b9521f';g.beginPath();g.moveTo(1.55,sd*0.18);g.lineTo(1.25,sd*0.72);g.lineTo(1.85,sd*0.5);g.closePath();g.fill();
      g.fillStyle='#2a1d16';g.beginPath();g.moveTo(1.3,sd*0.62);g.lineTo(1.25,sd*0.72);g.lineTo(1.42,sd*0.66);g.closePath();g.fill()}
    g.restore();
  }
  function human(g,c,a,now,small){
    const [,x,y,ang,fl]=c,mv=fl&1,ph=a.ph*1.9,sw=mv?Math.sin(ph)*0.42:0;
    g.save();g.translate(x,y);const k=small?0.75:1;g.scale(k,k);
    shadow(g,0,0,1.0,1.15,ang);
    g.rotate(ang);
    if(mv){g.fillStyle='#3c3a3a';g.beginPath();g.ellipse(sw*0.9,-0.32,0.42,0.22,0,0,7);g.ellipse(-sw*0.9,0.32,0.42,0.22,0,0,7);g.fill()}
    g.fillStyle='#c9926b';g.beginPath();g.ellipse(-sw,-1.02,0.42,0.2,0,0,7);g.ellipse(sw,1.02,0.42,0.2,0,0,7);g.fill();
    const gr=g.createLinearGradient(-0.6,0,0.6,0);gr.addColorStop(0,'#2f5878');gr.addColorStop(1,'#4c7fa6');
    g.fillStyle=gr;g.beginPath();g.ellipse(0,0,0.62,1.05,0,0,7);g.fill();
    g.fillStyle='#c9926b';g.beginPath();g.arc(0.28,0,0.5,0,7);g.fill();
    g.fillStyle='#3b2a1e';g.beginPath();g.arc(0.05,0,0.5,Math.PI*0.45,Math.PI*1.55);g.fill();g.beginPath();g.ellipse(0.05,0,0.36,0.5,0,0,7);g.fill();
    g.restore();
  }
  function croc(g,c,a,now,sea){
    const [,x,y,ang,fl]=c,mv=fl&1,inW=H(x,y)<sea,ph=a.ph*0.9,wv=Math.sin(now/300+ph)*(mv?0.55:0.15);
    if(inW&&mv){g.save();g.translate(x,y);g.rotate(ang);g.strokeStyle='rgba(230,245,245,0.45)';g.lineWidth=0.18;
      g.beginPath();g.moveTo(4.2,0);g.lineTo(-1,-1.8);g.moveTo(4.2,0);g.lineTo(-1,1.8);g.stroke();g.restore()}
    if(!inW)shadow(g,x,y,4.2,1.0,ang);
    g.save();g.translate(x,y);g.rotate(ang);g.globalAlpha=inW?0.62:1;
    g.fillStyle='#46592f';
    for(const [lx,ly,o] of [[1.2,-1,1],[1.2,1,-1],[-1.1,-1,-1],[-1.1,1,1]]){const s=mv?Math.sin(ph*2)*0.3*o:0;g.beginPath();g.ellipse(lx+s,ly,0.42,0.22,o*0.5,0,7);g.fill()}
    g.beginPath();g.moveTo(-1.4,-0.75);
    for(let i=0;i<=12;i++){const t=i/12,px=-1.4-t*4,py=Math.sin(t*3-now/300)*wv*t*1.4+(-0.75)*(1-t)-0.08*t;g.lineTo(px,py)}
    for(let i=12;i>=0;i--){const t=i/12,px=-1.4-t*4,py=Math.sin(t*3-now/300)*wv*t*1.4+(0.75)*(1-t)+0.08*t;g.lineTo(px,py)}
    g.closePath();g.fill();
    const gr=g.createLinearGradient(0,-1,0,1);gr.addColorStop(0,'#3e5129');gr.addColorStop(0.5,'#62773f');gr.addColorStop(1,'#3e5129');
    g.fillStyle=gr;g.beginPath();g.ellipse(0.2,0,2.2,0.95,0,0,7);g.fill();
    g.fillStyle='#55693a';g.beginPath();g.moveTo(2.1,-0.55);g.quadraticCurveTo(3.6,-0.42,4.6,-0.18);g.quadraticCurveTo(4.85,0,4.6,0.18);g.quadraticCurveTo(3.6,0.42,2.1,0.55);g.closePath();g.fill();
    g.fillStyle='rgba(40,52,26,0.8)';for(let i=-3;i<=3;i++)for(const sd of [-1,1]){g.fillRect(i*0.5-0.12,sd*0.32-0.08,0.24,0.16)}
    g.globalAlpha=1;
    g.fillStyle='#5a6e3c';g.beginPath();g.arc(2.35,-0.38,0.22,0,7);g.arc(2.35,0.38,0.22,0,7);g.fill();
    g.fillStyle='#d9c35a';g.beginPath();g.arc(2.4,-0.38,0.1,0,7);g.arc(2.4,0.38,0.1,0,7);g.fill();
    g.restore();
  }
  function carrot(g,x,y){
    const a=(Math.sin(x*12.9+y*78.2)*43758.5)%1*2.4;
    g.save();g.translate(x,y);g.rotate(a);
    g.fillStyle='rgba(10,20,10,0.25)';g.beginPath();g.ellipse(0.25,0.35,0.95,0.32,0,0,7);g.fill();
    g.fillStyle='#e47a22';g.beginPath();g.moveTo(-0.9,0);g.lineTo(0.45,-0.32);g.quadraticCurveTo(0.6,0,0.45,0.32);g.closePath();g.fill();
    g.strokeStyle='rgba(150,70,20,0.6)';g.lineWidth=0.06;for(const q of [-0.4,-0.1,0.2]){g.beginPath();g.moveTo(q,-0.18);g.lineTo(q+0.08,0.05);g.stroke()}
    g.strokeStyle='#4f8f2e';g.lineWidth=0.16;g.lineCap='round';for(const q of [-0.35,0,0.35]){g.beginPath();g.moveTo(0.5,0);g.lineTo(1.05,q);g.stroke()}
    g.restore();
  }
  function tree(g,t,now){
    const [x,y]=t;
    g.fillStyle='rgba(10,20,8,0.32)';g.beginPath();g.ellipse(x+1.6,y+2,5,4.2,0.5,0,7);g.fill();
    const blobs=[[0,0,3.6],[-2,-1.2,2.4],[2.1,-0.9,2.5],[-1.5,1.8,2.3],[1.7,1.9,2.4],[0.2,-2.3,2.2]];
    for(const [bx,by,r] of blobs){const gr=g.createRadialGradient(x+bx-r*0.35,y+by-r*0.4,r*0.15,x+bx,y+by,r);
      gr.addColorStop(0,'#7fae54');gr.addColorStop(0.65,'#3f6f2c');gr.addColorStop(1,'#29481f');g.fillStyle=gr;g.beginPath();g.arc(x+bx,y+by,r,0,7);g.fill()}
    g.fillStyle='rgba(200,230,150,0.18)';g.beginPath();g.arc(x-1.4,y-1.6,1.4,0,7);g.fill();
  }
  function log(g){
    const a=LOG.a,b=LOG.b,ang=Math.atan2(b.y-a.y,b.x-a.x),L=Math.hypot(b.x-a.x,b.y-a.y);
    g.save();g.translate(a.x,a.y);g.rotate(ang);
    g.fillStyle='rgba(10,20,10,0.3)';g.beginPath();g.roundRect(0.3,-0.55,L,1.5,0.7);g.fill();
    const gr=g.createLinearGradient(0,-0.8,0,0.8);gr.addColorStop(0,'#5a3d22');gr.addColorStop(0.45,'#8a6239');gr.addColorStop(1,'#4b321c');
    g.fillStyle=gr;g.beginPath();g.roundRect(0,-0.8,L,1.6,0.75);g.fill();
    g.strokeStyle='rgba(40,25,12,0.6)';g.lineWidth=0.08;for(let i=0.6;i<L-0.4;i+=0.9){g.beginPath();g.moveTo(i,-0.6);g.quadraticCurveTo(i+0.3,0,i,0.6);g.stroke()}
    g.fillStyle='#c79a63';g.beginPath();g.ellipse(L,0,0.3,0.78,0,0,7);g.fill();g.strokeStyle='#8a6239';g.beginPath();g.ellipse(L,0,0.15,0.4,0,0,7);g.stroke();
    g.fillStyle='#4f8a3a';g.beginPath();g.arc(L*0.35,-0.75,0.28,0,7);g.arc(L*0.7,0.7,0.22,0,7);g.fill();
    g.restore();
  }
  function burrow(g,x,y){
    g.fillStyle='rgba(120,92,58,0.85)';g.beginPath();g.ellipse(x+0.35,y+0.15,1.7,1.15,0.3,0,7);g.fill();
    g.fillStyle='#2a1d12';g.beginPath();g.ellipse(x,y,1.05,0.75,0.3,0,7);g.fill();
    g.fillStyle='rgba(0,0,0,0.5)';g.beginPath();g.ellipse(x-0.12,y-0.08,0.7,0.48,0.3,0,7);g.fill();
  }
  function spot(g,x,y,now){
    g.fillStyle='#9c9584';for(const [dx,dy,r] of [[-1.4,-1.1,0.35],[-0.6,1.3,0.28],[0.9,1.2,0.3],[1.3,-0.9,0.25]]){g.beginPath();g.arc(x+dx,y+dy,r,0,7);g.fill()}
    g.strokeStyle='#5f7d36';g.lineWidth=0.14;g.lineCap='round';
    for(let i=0;i<7;i++){const bx=x-1.8+i*0.25,by=y-2.2+(i%3)*0.3,s=Math.sin(now/700+i)*0.2;g.beginPath();g.moveTo(bx,by+1);g.lineTo(bx+s,by-0.4);g.stroke()}
  }
  function fire(g,f,now){
    const [x,y,p]=f,k=Math.min(1,(1-p)*3);
    g.fillStyle=`rgba(30,22,16,${0.45*Math.min(1,p*4)})`;g.beginPath();g.arc(x,y,6.2,0,7);g.fill();
    for(let i=0;i<9;i++){const a=i*0.7+x,r=(i%3)*1.6+0.6,fx=x+Math.cos(a)*r,fy=y+Math.sin(a)*r,fl=0.9+0.35*Math.sin(now/90+i*1.7);
      const gr=g.createRadialGradient(fx,fy,0,fx,fy,1.6*fl);gr.addColorStop(0,`rgba(255,240,170,${0.95*k})`);gr.addColorStop(0.4,`rgba(255,150,40,${0.8*k})`);gr.addColorStop(1,'rgba(200,60,20,0)');
      g.fillStyle=gr;g.beginPath();g.arc(fx,fy,1.6*fl,0,7);g.fill()}
    for(let i=0;i<5;i++){const tt=((now/1400+i/5)%1),sx=x+Math.sin(i*2+now/900)*1.5+tt*2.5,sy=y-tt*6;
      g.fillStyle=`rgba(120,120,115,${0.28*(1-tt)*k})`;g.beginPath();g.arc(sx,sy,1+tt*2,0,7);g.fill()}
  }
  function gale(g,w,now){
    const [x,y,t]=w,a=Math.max(0,1-t/2.5);
    g.strokeStyle=`rgba(240,250,255,${0.7*a})`;g.lineWidth=0.25;g.lineCap='round';
    for(let i=0;i<18;i++){const ang=i/18*Math.PI*2+t*1.4,r=2+t*7+(i%3)*1.5;g.beginPath();g.arc(x,y,r,ang,ang+0.35);g.stroke()}
    g.fillStyle=`rgba(110,150,60,${0.9*a})`;for(let i=0;i<10;i++){const ang=i*0.63+t*2,r=3+t*9+(i%4);g.beginPath();g.ellipse(x+Math.cos(ang)*r,y+Math.sin(ang)*r,0.3,0.15,ang,0,7);g.fill()}
  }
  function puff(g,q){
    const [x,y,t,big]=q;
    if(!big){const a=1-t/0.9;g.fillStyle=`rgba(240,140,50,${a})`;for(let i=0;i<6;i++){const ang=i*1.047+x,r=0.8+t*5;g.beginPath();g.arc(x+Math.cos(ang)*r,y+Math.sin(ang)*r,0.4*a+0.1,0,7);g.fill()}return}
    const a=Math.max(0,1-t/1.6);   // a catch: a burst of leaves and dust, never anything gory
    g.strokeStyle=`rgba(255,255,255,${0.8*a})`;g.lineWidth=0.4;g.beginPath();g.arc(x,y,1+t*9,0,7);g.stroke();
    for(let i=0;i<16;i++){const ang=i*0.39+x,r=1+t*(6+(i%4)*1.5);g.fillStyle=i%3?`rgba(96,140,52,${a})`:`rgba(170,140,90,${a})`;
      g.beginPath();g.ellipse(x+Math.cos(ang)*r,y+Math.sin(ang)*r-t*1.5,0.45,0.22,ang+t*4,0,7);g.fill()}
  }
  const ICON={flee:'❗',hunt:'🎯',stalk:'👀',eat:'🥕',thirsty:'💧',drink:'💧',retreat:'💨',swim:'🌊',prowl:'👃',tree:'🌳',sleep:'💤',home:'🏠',hide:'🕳️',dive:'🎯',charge:'💢',fish:'🎣',gather:'🪵',bask:'☀️',den:'💤',knocked:'💫',snort:'💨'};
  function boar(g,c,a,now){const [,x,y,ang,fl]=c,mv=fl&1,ph=a.ph*1.8;shadow(g,x,y,2.0,1.1,ang);
    g.save();g.translate(x,y);g.rotate(ang);g.fillStyle='#2e221a';
    for(const [lx,ly,o] of [[0.9,-0.75,1],[0.9,0.75,-1],[-0.9,-0.75,-1],[-0.9,0.75,1]]){g.beginPath();g.ellipse(lx+(mv?Math.sin(ph)*0.3*o:0),ly,0.32,0.2,0,0,7);g.fill()}
    g.fillStyle='#4a3729';g.beginPath();g.ellipse(0,0,1.75,1.0,0,0,7);g.fill();g.fillStyle='#2e221a';g.beginPath();g.ellipse(-0.1,0,1.3,0.32,0,0,7);g.fill();
    g.fillStyle='#4a3729';g.beginPath();g.ellipse(1.65,0,0.75,0.65,0,0,7);g.fill();g.fillStyle='#9b7b6b';g.beginPath();g.ellipse(2.35,0,0.3,0.36,0,0,7);g.fill();
    g.fillStyle='#efe6d2';g.beginPath();g.arc(2.15,-0.42,0.12,0,7);g.arc(2.15,0.42,0.12,0,7);g.fill();g.restore()}
  function eagle(g,c,a,now){const [,x,y,ang,fl,st,,alt]=c,hgt=(alt||0)*9,perched=st==='perch'||st==='sleep';
    shadow(g,x+hgt*0.4,y+hgt*0.6,perched?0.8:2.6,perched?0.5:0.7,ang);
    g.save();g.translate(x,y);g.rotate(ang);const fl2=perched?0.6:st==='dive'?1.4:2.9+Math.sin(now/260)*0.25;
    g.fillStyle='#5b3f27';g.beginPath();g.moveTo(0.4,0);g.quadraticCurveTo(-0.1,-fl2,-0.6,-fl2*1.05);g.lineTo(-0.5,0);g.lineTo(-0.6,fl2*1.05);g.quadraticCurveTo(-0.1,fl2,0.4,0);g.fill();
    g.fillStyle='#3d2a1a';g.beginPath();g.ellipse(0,0,1.1,0.42,0,0,7);g.fill();g.fillStyle='#f1ede6';g.beginPath();g.ellipse(-1.1,0,0.42,0.32,0,0,7);g.fill();
    g.beginPath();g.arc(0.95,0,0.36,0,7);g.fill();g.fillStyle='#e5b43a';g.beginPath();g.moveTo(1.25,-0.12);g.lineTo(1.6,0);g.lineTo(1.25,0.12);g.fill();g.restore()}
  function sites(g,vm,sea){
    if(vm.dn){const [x,y]=vm.dn;g.fillStyle='#7a5c3a';g.beginPath();g.ellipse(x,y,2.2,1.7,0,0,7);g.fill();g.fillStyle='#1f150d';g.beginPath();g.ellipse(x+1.2,y,0.6,0.7,0,0,7);g.fill()}
    if(vm.pc){const [x,y]=vm.pc;g.fillStyle='#6f6c60';g.beginPath();g.arc(x+0.4,y+0.5,1.7,0,7);g.fill();g.fillStyle='#8d8a7c';g.beginPath();g.arc(x,y,1.5,0,7);g.fill()}
    g.strokeStyle='#a58a68';g.lineCap='round';
    for(const [x,y] of vm.wd||[]){g.lineWidth=0.55;g.beginPath();g.moveTo(x-1.1,y-0.3);g.lineTo(x+1.1,y+0.3);g.moveTo(x-0.6,y+0.6);g.lineTo(x+0.7,y-0.4);g.stroke()}
    if(vm.rf){const [x,y,n,goal]=vm.rf;g.strokeStyle='rgba(120,90,60,0.5)';g.lineWidth=0.12;g.strokeRect(x-goal*0.35,y-1.7,goal*0.7,3.4);
      g.strokeStyle='#a58a68';g.lineWidth=0.6;for(let i=0;i<n;i++){const lx=x-goal*0.35+0.35+i*0.7;g.beginPath();g.moveTo(lx,y-1.6);g.lineTo(lx,y+1.6);g.stroke()}
      g.fillStyle='rgba(0,0,0,0.55)';g.fillRect(x-2.2,y+2.2,4.4,1.5);g.fillStyle='#f3e6c4';g.font='1.1px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(`raft ${n}/${goal}`,x,y+2.95)}
    g.lineCap='butt';
  }
  const EMOJI='"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const SCALE={rabbit:1.3,fox:1.75,human:1.9,croc:1.3,eagle:1.6,boar:1.8};
  function badge(g,x,y,ic){g.fillStyle='rgba(255,255,255,0.92)';g.beginPath();g.arc(x,y,1.75,0,7);g.fill();
    g.font=`2.05px ${EMOJI}`;g.textAlign='center';g.textBaseline='middle';g.fillStyle='#000';g.fillText(ic,x,y+0.08)}
  function bar(g,x,y,w,v,col){g.fillStyle='rgba(0,0,0,0.45)';g.fillRect(x,y,w,0.42);g.fillStyle=col;g.fillRect(x,y,w*v/100,0.42)}
  function duskTint(d){ // multiply colour for golden hour → night
    if(d<=0)return null;
    const A=[255,255,255],B=[255,206,160],C=[72,86,142],t=d<0.45?d/0.45:1,u=d<0.45?0:(d-0.45)/0.55;
    const p=d<0.45?A.map((v,i)=>v+(B[i]-v)*t):B.map((v,i)=>v+(C[i]-v)*u);
    return `rgb(${p.map(Math.round).join(',')})`;
  }
  // ---------- Main draw ----------
  // opts: {cam:{x,y,z}, now, minds:Map(id→{hunger,fear,thirst})|null, aimCreature:bool, badges:bool}
  function draw(ctx,W,vm,opts){
    const now=opts.now,cam=opts.cam||{x:50,y:50,z:1},k=W/100*cam.z,sea=vm?vm.sea:0;
    const tc=terrain(sea);
    ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#0d3442';ctx.fillRect(0,0,W,W);
    ctx.setTransform(k,0,0,k,W/2-cam.x*k,W/2-cam.y*k);
    ctx.imageSmoothingEnabled=true;ctx.drawImage(tc.can,0,0,100,100);
    // moving light on the water, and breathing foam on the shore
    const tg=tc.tmp.getContext('2d');tg.globalCompositeOperation='source-over';tg.clearRect(0,0,TR,TR);
    const ox=(now/90)%160,oy=(now/240)%160;
    for(let i=-1;i<4;i++)for(let j=-1;j<4;j++){tg.drawImage(shimmer,i*160+ox,j*160+oy*0.4);tg.globalAlpha=0.6;tg.drawImage(shimmer,i*160-ox*0.7,j*160+oy);tg.globalAlpha=1}
    tg.globalCompositeOperation='destination-in';tg.drawImage(tc.mask,0,0);tg.globalCompositeOperation='source-over';
    ctx.globalAlpha=0.22;ctx.drawImage(tc.tmp,0,0,100,100);
    ctx.globalAlpha=0.25+0.2*Math.sin(now/900);ctx.drawImage(tc.foam,0,0,100,100);ctx.globalAlpha=1;
    if(!vm)return;
    for(const b of vm.b||[])if(H(b[0],b[1])>sea)burrow(ctx,b[0],b[1]);
    if(vm.w&&H(vm.w[0],vm.w[1])>sea)spot(ctx,vm.w[0],vm.w[1],now);
    log(ctx);sites(ctx,vm,sea);
    for(const kk of vm.k||[]){ctx.save();ctx.translate(kk[0],kk[1]);ctx.scale(1.5,1.5);ctx.translate(-kk[0],-kk[1]);carrot(ctx,kk[0],kk[1]);ctx.restore()}
    const cs=(vm.c||[]).slice().sort((a,b)=>(a[0]===3?-1:0)-(b[0]===3?-1:0)||a[2]-b[2]);
    let climbed=null;
    for(const c of cs){const a=animFor(c[6],c[1],c[2],now),kind=KN[c[0]],fl=c[4];
      if(fl&4){climbed=c;continue}
      if(kind==='eagle')continue;
      if(fl&2){if(opts.minds){ctx.globalAlpha=0.35;rabbit(ctx,c,a,now);ctx.globalAlpha=1}continue}
      const s=SCALE[kind];ctx.save();ctx.translate(c[1],c[2]);ctx.scale(s,s);ctx.translate(-c[1],-c[2]);
      if(kind==='rabbit')rabbit(ctx,c,a,now);else if(kind==='fox')fox(ctx,c,a,now);else if(kind==='human')human(ctx,c,a,now);else if(kind==='boar')boar(ctx,c,a,now);else croc(ctx,c,a,now,sea);
      if(kind==='human'&&fl&64){ctx.strokeStyle='#a58a68';ctx.lineWidth=0.5;ctx.beginPath();ctx.moveTo(c[1]-1.2,c[2]-0.8);ctx.lineTo(c[1]+1.2,c[2]+0.8);ctx.stroke()}
      ctx.restore();
      if(fl&16){ctx.strokeStyle='rgba(230,245,250,0.6)';ctx.lineWidth=0.25;ctx.beginPath();ctx.arc(c[1],c[2],2.6+Math.sin(now/200)*0.4,0,7);ctx.stroke()}}
    if(vm.tr)tree(ctx,vm.tr,now);
    if(climbed){const a=animFor(climbed[6],climbed[1],climbed[2],now),hx=vm.tr[0]+0.4,hy=vm.tr[1]-0.3;ctx.save();ctx.translate(hx,hy);ctx.scale(1.5,1.5);ctx.translate(-hx,-hy);human(ctx,[2,hx,hy,climbed[3],0],a,now,true);ctx.restore()}
    for(const c of cs)if(KN[c[0]]==='eagle'){const a=animFor(c[6],c[1],c[2],now),s=SCALE.eagle;ctx.save();ctx.translate(c[1],c[2]);ctx.scale(s,s);ctx.translate(-c[1],-c[2]);eagle(ctx,c,a,now);ctx.restore()}
    for(const f of vm.f||[])fire(ctx,f,now);
    for(const w of vm.g||[])gale(ctx,w,now);
    for(const q of vm.p||[])puff(ctx,q);
    if(vm.fl){ctx.strokeStyle='rgba(200,225,240,0.35)';ctx.lineWidth=0.12;ctx.beginPath();
      for(let i=0;i<90;i++){const x=((i*37.3+now*0.03)%100),y=((i*61.7+now*0.09)%100);ctx.moveTo(x,y);ctx.lineTo(x-0.6,y+2.4)}ctx.stroke()}
    // light: golden hour, then night
    const tint=duskTint(vm.dusk||0);
    if(vm.fl&&!tint){ctx.globalCompositeOperation='multiply';ctx.fillStyle='rgb(200,208,220)';ctx.fillRect(0,0,100,100);ctx.globalCompositeOperation='source-over'}
    if(tint){ctx.globalCompositeOperation='multiply';ctx.fillStyle=tint;ctx.fillRect(0,0,100,100);ctx.globalCompositeOperation='source-over'}
    const night=Math.max(0,((vm.dusk||0)-0.5)*2);
    if(night>0){
      for(const c of cs){const kind=KN[c[0]];if((kind==='fox'||kind==='croc')&&!(c[4]&2)){const off=kind==='fox'?2.55:2.4,sp=kind==='fox'?0.28:0.38;
        ctx.save();ctx.translate(c[1],c[2]);ctx.rotate(c[3]);ctx.fillStyle=`rgba(255,240,150,${0.9*night})`;ctx.beginPath();ctx.arc(off,-sp,0.13,0,7);ctx.arc(off,sp,0.13,0,7);ctx.fill();ctx.restore()}}
      for(let i=0;i<18;i++){const y=12+((i*53.1)%76),x=riverX(y)+Math.sin(now/1300+i*2)*5,a=0.5+0.5*Math.sin(now/300+i*3);
        ctx.fillStyle=`rgba(230,255,150,${0.75*night*a})`;ctx.beginPath();ctx.arc(x,y+Math.cos(now/1100+i)*2,0.32,0,7);ctx.fill()}
    }
    // readability layer: aim rings, ward shimmer, status badges, minds
    for(const c of cs){const fl=c[4],x=c[1],y=c[2];if(fl&2&&!opts.minds)continue;
      const cx=fl&4&&vm.tr?vm.tr[0]+0.4:x,cy=fl&4&&vm.tr?vm.tr[1]-0.3:y;
      if(opts.aimCreature){ctx.setLineDash([0.8,0.8]);ctx.strokeStyle='rgba(243,180,67,0.95)';ctx.lineWidth=0.35;ctx.beginPath();ctx.arc(cx,cy,4.8+Math.sin(now/200)*0.4,0,7);ctx.stroke();ctx.setLineDash([])}
      if(fl&8){ctx.save();ctx.translate(cx,cy);ctx.rotate(now/600);ctx.setLineDash([1.1,0.7]);ctx.strokeStyle='rgba(255,236,150,0.95)';ctx.lineWidth=0.4;ctx.beginPath();ctx.arc(0,0,4.6,0,7);ctx.stroke();ctx.setLineDash([]);ctx.restore()}
      if(opts.glow){const gl=opts.glow.get(c[6]);if(gl&&gl.v>0){ctx.strokeStyle=gl.col;ctx.globalAlpha=Math.min(1,gl.v);ctx.lineWidth=0.5;ctx.beginPath();ctx.arc(cx,cy,4.4+(1.6-gl.v)*2,0,7);ctx.stroke();ctx.globalAlpha=1}}
      const ic=ICON[c[5]];const sz=KN[c[0]]==='croc'?3.8:2.7;
      if(ic&&opts.badges!==false)badge(ctx,cx+sz,cy-sz-0.6,ic);
      if(opts.minds){const m=opts.minds.get(c[6]);if(m){let by=cy+sz+0.6;bar(ctx,cx-3,by,6,m.hunger,'#f3b443');by+=0.6;bar(ctx,cx-3,by,6,m.fear,'#ea6a42');if(m.thirst!=null){by+=0.6;bar(ctx,cx-3,by,6,m.thirst,'#6fb7e8')}}}
    }
    ctx.setTransform(1,0,0,1,0,0);
  }
  return{draw,terrain,build};
})();
