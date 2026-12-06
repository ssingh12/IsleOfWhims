// Isle of Whims v2 — game nights, rounds, guessing, scoring and the shared-screen interface.
const $=s=>document.querySelector(s);
const PCOL=['#f3b443','#7cc47a','#6fb7e8','#ee8fb3','#c3a2f2'];
const START_TOKENS=60;
const IS_CTRL=/^#[a-z0-9]{6}-[1-5]$/.test(location.hash);
const FATE_TEXT=Object.fromEntries(FATES.map(f=>[f.id,f.text]));
const G={mode:'local',n:3,rounds:3,round:0,players:[],phase:'setup',traits:null,roundId:'',acks:{},active:0,pending:null,endWall:0,results:null};
const fmt=t=>{t=Math.max(0,Math.ceil(t));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
const tgt=i=>(i+1)%G.players.length;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function show(id){for(const s of document.querySelectorAll('.screen'))s.hidden=s.id!==id;window.scrollTo(0,0);if(id==='play')resize();changed()}
function changed(){if(window.NET&&NET.push)NET.push(true)}
const dot=c=>`<i class="dot" style="background:${c}"></i>`;
function scoreChips(){return G.players.map(p=>`<span>${dot(p.color)}${esc(p.name)} ${p.score}</span>`).join('')}

// ---------- Setup ----------
$('#fateList').innerHTML=FATES.map(f=>`<li>${esc(f.text)}</li>`).join('');
const setCount=n=>{G.n=Math.max(2,Math.min(5,n));$('#pc').textContent=G.n};
$('#pm').onclick=()=>setCount(G.n-1);
$('#pp').onclick=()=>setCount(G.n+1);
for(const b of document.querySelectorAll('#roundSeg button'))b.onclick=()=>{G.rounds=+b.dataset.r;for(const o of document.querySelectorAll('#roundSeg button'))o.setAttribute('aria-pressed',o===b)};
$('#startBtn').onclick=()=>startNight('local');

function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function startNight(mode){
  G.mode=mode;G.round=0;
  G.players=Array.from({length:G.n},(_,i)=>({name:'Player '+(i+1),color:PCOL[i],score:0,fate:null,tokens:START_TOKENS,spent:0,guess:null,roundPts:0}));
  nextRound();
}
function nextRound(){
  G.round++;const deck=shuffle(FATES.slice());
  G.players.forEach((p,i)=>{p.fate=deck[i];p.tokens=START_TOKENS;p.spent=0;p.guess=null;p.roundPts=0});
  G.traits=pickTraits();G.roundId=Math.random().toString(36).slice(2,9);G.acks={};G.results=null;G.pending=null;G.active=0;
  newSim(G.traits);
  G.phase='lobby';
  if(G.mode==='local'){dealIdx=0;dealShown=false;renderDeal();show('deal')}
  else NET.showLobby();
}
const roundLabel=()=>`Round ${G.round} of ${G.rounds}`;
const reportHtml=()=>`${esc(cap(traitText(G.traits)))}`;

// ---------- Pass-and-play dealing ----------
let dealIdx=0,dealShown=false;
function renderDeal(){
  const p=G.players[dealIdx];
  $('#dealStep').textContent=`${roundLabel()} · fate ${dealIdx+1} of ${G.players.length}`;
  $('#dealWho').innerHTML=`${dot(p.color)}${dealShown?esc(p.name)+', your fate is':'Pass the screen to '+esc(p.name)}`;
  $('#dealFate').hidden=!dealShown;$('#dealFate').textContent=dealShown?p.fate.text:'';
  $('#dealBtn').textContent=!dealShown?'Show my fate':dealIdx<G.players.length-1?'Hide it and pass on':'Hide it';
}
$('#dealBtn').onclick=()=>{
  if(!dealShown)dealShown=true;
  else{dealShown=false;dealIdx++;if(dealIdx>=G.players.length){showReport();return}}
  renderDeal();
};
function showReport(){
  $('#reportRound').textContent=roundLabel();$('#reportText').textContent=cap(traitText(G.traits));
  $('#reportScores').innerHTML=G.round>1?scoreChips():'';show('report');
}
$('#wakeBtnLocal').onclick=()=>startPlay();

// ---------- Play ----------
const cv=$('#cv'),cv3=$('#cv3');let ctx=null,use3d=false;
// The shared screen draws the island in 3D; without WebGL it falls back to the 2D renderer.
function try3d(){if(IS_CTRL||use3d||!window.RENDER3D)return;if(RENDER3D.init(cv3)){use3d=true;applyGfx()}else fallback2d()}
function fallback2d(){if(ctx)return;cv3.hidden=true;cv.hidden=false;document.querySelector('.mapwrap').classList.remove('wide');ctx=cv.getContext('2d');resize();
  $('#gfxBtn').hidden=true;$('#mindsBtn').hidden=false}
if(!IS_CTRL){const s=document.createElement('script');s.type='module';s.src='render3d.js';
  s.onload=()=>{if(window.RENDER3D)try3d();else fallback2d()};s.onerror=()=>fallback2d();document.body.append(s)}
let gfx='high';try{gfx=localStorage.getItem('iow-gfx')||'high'}catch(e){}
function applyGfx(){if(use3d)RENDER3D.setQuality(gfx);$('#gfxBtn').textContent='Graphics: '+gfx;$('#gfxBtn').setAttribute('aria-pressed',gfx==='high')}
$('#gfxBtn').onclick=()=>{gfx=gfx==='high'?'low':'high';try{localStorage.setItem('iow-gfx',gfx)}catch(e){}applyGfx()};
const cam={x:50,y:50,z:1};let camOn=true,showMinds=false,lastFlood=false,duskWarned=false;
function startPlay(){
  G.phase='play';G.pending=null;G.active=0;
  $('#log').innerHTML='';$('#banner').hidden=true;$('#toGuessBtn2').hidden=true;
  $('#pauseBtn').textContent='Pause';$('#pauseBtn').setAttribute('aria-pressed','false');
  $('#roundTag').textContent='· '+roundLabel();
  $('#tonight').innerHTML=`<b>Tonight:</b> ${esc(traitText(G.traits))}`;
  cam.x=50;cam.y=50;cam.z=1;duskWarned=false;lastFlood=false;
  if(use3d)RENDER3D.reset();
  renderRail();setHint();show('play');
  toast(cap(traitText(G.traits)),5000);
  emitLog('Dawn breaks over the island.');
}
let toastTimer=null;
function toast(t,ms){const e=$('#toast');e.textContent=t;e.hidden=false;e.style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{e.style.opacity=0;setTimeout(()=>{e.hidden=true},600)},ms)}
emitLog=(t,big)=>{
  const li=document.createElement('li');if(big)li.className='big';
  const tm=document.createElement('time');tm.textContent=fmt(S?S.t:0);
  const sp=document.createElement('span');sp.textContent=t;
  li.append(tm,sp);const log=$('#log');log.prepend(li);
  while(log.children.length>40)log.lastChild.remove();
};
onEnd=()=>{
  G.endWall=performance.now();G.pending=null;G.phase='over';
  $('#bannerText').textContent=OUTCOME[S.over.id];$('#banner').hidden=false;$('#toGuessBtn2').hidden=false;
  renderRail();setHint();changed();
};
function renderRail(){
  const chips=$('#chips');chips.innerHTML='';
  G.players.forEach((p,i)=>{const b=document.createElement('button');b.className='chip';b.setAttribute('aria-pressed',i===G.active);
    b.innerHTML=`${dot(p.color)}${esc(p.name)}<em>${p.tokens}</em>`;
    b.onclick=()=>{G.active=i;G.pending=null;renderRail();setHint()};chips.append(b)});
  const pw=$('#powers');pw.innerHTML='';
  const tk=G.players[G.active]?G.players[G.active].tokens:0;
  for(const P of POWERS){const b=document.createElement('button');b.className='power';
    b.disabled=!S||!!S.over||tk<P.cost||(P.id==='monsoon'&&!!S.flood);
    b.setAttribute('aria-pressed',G.pending===P.id);
    b.innerHTML=`<span class="top"><b>${P.name}</b><span class="cost">${P.cost} tokens</span></span><small>${P.desc}</small>`;
    b.onclick=()=>{if(P.target==='none'){usePower(P.id,50,50,G.active,false);return}G.pending=G.pending===P.id?null:P.id;renderRail();setHint()};
    pw.append(b)}
  cv.classList.toggle('aiming',!!G.pending);cv3.classList.toggle('aiming',!!G.pending);
}
function setHint(t){
  if(t){$('#hint').textContent=t;return}
  if(S&&S.over){$('#hint').textContent='The round is over. Tap Guess the fates.';return}
  const p=G.players[G.active],P=POWERS.find(x=>x.id===G.pending);
  $('#hint').textContent=!p?'':!P?`${p.name} is acting. Pick a nudge.`:P.target==='creature'?`Tap a creature for ${P.name}.`:P.target==='land'?`Tap dry land for ${P.name}.`:`Tap where the ${P.name} should blow.`;
}
// Spends player pi's tokens on a nudge. Returns {ok,msg}.
function usePower(pid,x,y,pi,remote){
  const P=POWERS.find(p=>p.id===pid),pl=G.players[pi];
  if(!P||!pl)return{ok:false,msg:'Unknown nudge.'};
  if(!S||S.over||G.phase!=='play'){const r={ok:false,msg:'The island is not awake.'};if(!remote)setHint(r.msg);return r}
  if(pl.tokens<P.cost){const r={ok:false,msg:`${pl.name} needs ${P.cost} tokens for ${P.name}.`};if(!remote)setHint(r.msg);return r}
  const r=applyNudge(pid,x,y,pi);
  if(!r.ok){if(!remote)setHint(r.msg);return r}
  pl.tokens-=P.cost;pl.spent+=P.cost;if(!remote)G.pending=null;emitLog(r.msg);renderRail();setHint();changed();
  return{ok:true,msg:`${P.name} cast. ${r.msg}`};
}
cv.addEventListener('pointerdown',e=>{
  if(!G.pending||!S||S.over)return;
  const r=cv.getBoundingClientRect(),W=cv.width,k=W/100*cam.z;
  const px=(e.clientX-r.left)*(W/r.width),py=(e.clientY-r.top)*(W/r.height);
  usePower(G.pending,cam.x+(px-W/2)/k,cam.y+(py-W/2)/k,G.active,false);
});
cv3.addEventListener('pointerdown',e=>{
  if(!G.pending||!S||S.over||!use3d)return;
  const p=RENDER3D.pick(e.clientX,e.clientY);
  if(!p){setHint('Tap on the island itself.');return}
  usePower(G.pending,p.x,p.y,G.active,false);
});
$('#pauseBtn').onclick=()=>{if(!S)return;S.paused=!S.paused;$('#pauseBtn').textContent=S.paused?'Resume':'Pause';$('#pauseBtn').setAttribute('aria-pressed',S.paused)};
$('#mindsBtn').onclick=()=>{showMinds=!showMinds;$('#mindsBtn').textContent=showMinds?'Hide minds':'Show minds';$('#mindsBtn').setAttribute('aria-pressed',showMinds)};
$('#camBtn').onclick=()=>{camOn=!camOn;$('#camBtn').textContent=camOn?'Camera follows':'Camera still';$('#camBtn').setAttribute('aria-pressed',camOn)};
function resize(){const r=cv.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),w=Math.round(r.width*dpr);if(w>0&&cv.width!==w){cv.width=cv.height=w}}
new ResizeObserver(resize).observe(cv);

// The camera drifts towards a chase, lingers on a catch, and stays wide while someone is aiming.
function camTarget(now){
  const wide={x:50,y:50,z:1};
  if(!S||G.pending)return wide;
  if(S.over){if(S.over.victim&&now-G.endWall<3200)return{x:S.over.victim.x,y:S.over.victim.y,z:1.7};return wide}
  if(!camOn)return wide;
  let best=null;
  for(const a of S.creatures){if(!a.alive||(a.kind!=='fox'&&a.kind!=='croc')||(a.state!=='hunt'&&a.state!=='stalk'))continue;
    for(const b of S.creatures){if(b===a||!catchable(b))continue;if(a.kind==='fox'&&b.kind!=='rabbit')continue;if(a.kind==='croc'&&b.kind==='croc')continue;
      const d=dist(a,b);if(d<22&&(!best||d<best.d))best={x:(a.x+b.x)/2,y:(a.y+b.y)/2,d}}}
  return best?{x:best.x,y:best.y,z:1.45}:wide;
}
function stepCam(now){
  const t=camTarget(now);cam.z+=(t.z-cam.z)*0.035;cam.x+=(t.x-cam.x)*0.045;cam.y+=(t.y-cam.y)*0.045;
  const half=50/cam.z;cam.x=clamp(cam.x,half,100-half);cam.y=clamp(cam.y,half,100-half);
}
$('#toGuessBtn').onclick=$('#toGuessBtn2').onclick=()=>startGuess();

// ---------- Guessing ----------
let gi=0,gReady=false;
function startGuess(){
  G.phase='guess';
  if(G.mode==='phones'){$('#guessCard').hidden=true;$('#guessNote').hidden=true;$('#guessWait').hidden=false;$('#guessStep').textContent=roundLabel()+' · guess the fates';renderGuessWait();show('guess');return}
  $('#guessCard').hidden=false;$('#guessNote').hidden=false;$('#guessWait').hidden=true;gi=0;gReady=false;renderGuess();show('guess');
}
function guessOptions(i){return FATES.filter(f=>f.id!==G.players[i].fate.id)}
function renderGuess(){
  const p=G.players[gi],t=G.players[tgt(gi)];
  $('#guessStep').textContent=`${roundLabel()} · guess ${gi+1} of ${G.players.length}`;
  $('#guessWho').innerHTML=`${dot(p.color)}${gReady?esc(p.name)+', what was '+esc(t.name)+'’s fate?':'Pass the screen to '+esc(p.name)}`;
  $('#guessBtn').hidden=gReady;$('#guessOpts').hidden=!gReady;$('#guessAsk').hidden=!gReady;
  $('#guessAsk').textContent='A correct guess scores 1 point.';
  const box=$('#guessOpts');box.innerHTML='';
  if(gReady)for(const f of guessOptions(gi)){const b=document.createElement('button');b.textContent=f.text;b.onclick=()=>{p.guess=f.id;gi++;gReady=false;if(gi>=G.players.length)doReveal();else renderGuess()};box.append(b)}
}
$('#guessBtn').onclick=()=>{gReady=true;renderGuess()};
function renderGuessWait(){
  $('#guessStatus').innerHTML=G.players.map(p=>`<span>${dot(p.color)}${esc(p.name)} ${p.guess?'✓ guessed':'… thinking'}</span>`).join('');
}
$('#revealNowBtn').onclick=()=>doReveal();

// ---------- Reveal and scoring ----------
function doReveal(){
  if(G.phase==='reveal')return;
  G.phase='reveal';
  const out=S.over.id;
  G.results=G.players.map((p,i)=>{const t=G.players[tgt(i)],fateTrue=p.fate.id===out,guessOk=!!p.guess&&p.guess===t.fate.id;
    const pts=(fateTrue?3:0)+(guessOk?1:0);p.roundPts=pts;p.score+=pts;return{fateTrue,guessOk,pts}});
  const winners=G.players.filter(p=>p.fate.id===out);
  $('#revEyebrow').textContent=roundLabel()+' · the fates, unmasked';
  $('#revHead').textContent=OUTCOME[out];
  $('#revSub').textContent=winners.length?`${winners.map(w=>w.name).join(' and ')} saw it coming: 3 points.`:'Nobody at the table held that fate. The island wins this one.';
  $('#revRows').innerHTML=G.players.map((p,i)=>{const r=G.results[i],t=G.players[tgt(i)];
    return `<tr class="${r.fateTrue?'win':''}"><td>${dot(p.color)} ${esc(p.name)}</td><td>${esc(p.fate.text)} ${r.fateTrue?'<span class="yes">+3</span>':''}</td>`+
      `<td>${esc(t.name)}: ${p.guess?esc(FATE_TEXT[p.guess]):'no guess'} ${r.guessOk?'<span class="yes">+1</span>':'<span class="no">✗</span>'}</td><td>${r.pts}</td><td>${p.score}</td></tr>`}).join('');
  const last=G.round>=G.rounds;
  $('#nextBtn').textContent=last?'Final scores':'Next round';$('#quitBtn').hidden=last;
  show('reveal');
}
$('#nextBtn').onclick=()=>{if(G.round>=G.rounds)showFinal();else nextRound()};
$('#quitBtn').onclick=()=>showFinal();
function showFinal(){
  G.phase='final';
  const top=Math.max(...G.players.map(p=>p.score)),w=G.players.filter(p=>p.score===top);
  $('#finalHead').textContent=w.length===1?`${w[0].name} rules the island`:`A tie at the top`;
  $('#finalSub').textContent=w.length===1?`${top} ${top===1?'point':'points'} after ${G.round} ${G.round===1?'round':'rounds'}.`:`${w.map(p=>p.name).join(' and ')} share the night with ${top} points.`;
  $('#finalScores').innerHTML=G.players.slice().sort((a,b)=>b.score-a.score).map(p=>`<span>${dot(p.color)}${esc(p.name)} ${p.score}</span>`).join('');
  show('final');
}
$('#againBtn').onclick=()=>startNight(G.mode);
$('#tableBtn').onclick=()=>{G.mode='local';G.phase='setup';show('setup')};

// ---------- Main loop ----------
let lastT=performance.now(),acc=0;
function frame(now){
  const dt=Math.min(0.1,(now-lastT)/1000);lastT=now;
  const playing=S&&!$('#play').hidden;
  if(playing&&!S.paused&&!S.over){acc+=dt;while(acc>=0.05){step(0.05);acc-=0.05;if(S.over)break}
    if(!!S.flood!==lastFlood){lastFlood=!!S.flood;renderRail()}
    if(!duskWarned&&dusk()>0.05){duskWarned=true;toast('The sun is setting. Rabbits will soon head for their burrows.',4000);emitLog('The sun begins to set.')}}
  else acc=0;
  if(playing){
    stepCam(now);
    const vm=viewModel();
    const minds=showMinds?new Map(S.creatures.map(c=>[c.id,{hunger:drive(c,'hunger'),fear:drive(c,'fear'),thirst:(c.kind==='human'||c.kind==='fox')?c.thirst:null}])):null;
    const glow=new Map(S.creatures.map(c=>[c.id,{v:c.glow,col:c.glowCol}]));
    const P=POWERS.find(p=>p.id===G.pending);
    if(use3d)RENDER3D.render(vm,{cam,now,glow,aimCreature:!!(P&&P.target==='creature')});
    else if(ctx)RENDER.draw(ctx,cv.width,vm,{cam,now,minds,glow,aimCreature:!!(P&&P.target==='creature')});
    $('#clock').textContent=fmt(DAY-S.t);$('#sunbar').style.width=clamp(S.t/DAY*100,0,100)+'%';
  }
  requestAnimationFrame(frame);
}
if(!IS_CTRL)requestAnimationFrame(frame);
window.GAME={G,show,startNight,nextRound,startPlay,startGuess,doReveal,showFinal,usePower,renderGuessWait,roundLabel,scoreChips,tgt,guessOptions,dot,esc,fmt};
