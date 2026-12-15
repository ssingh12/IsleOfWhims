// Isle of Whims v5 — game nights, rounds, guessing, scoring, commentary, computer gods, replays and the shared-screen interface.
const $=s=>document.querySelector(s);
const PCOL=['#f3b443','#7cc47a','#6fb7e8','#ee8fb3','#c3a2f2'];
const START_TOKENS=60;
const IS_CTRL=/^#[a-z0-9]{6}-[1-5]$/.test(location.hash);
const FATE_TEXT=Object.fromEntries(FATES.map(f=>[f.id,f.text]));
const G={mode:'local',n:3,ai:0,rounds:3,round:0,players:[],phase:'setup',traits:null,roundId:'',acks:{},active:0,pending:null,endWall:0,results:null,nudges:[],buf:[],replay:null,timers:[]};
const AI_TYPES=[{id:'trickster',name:'Trickster'},{id:'protector',name:'Protector'},{id:'daredevil',name:'Daredevil'},{id:'sage',name:'Sage'}];
const humans=()=>G.players.filter(p=>!p.ai);
function later(ms,fn){const t=setTimeout(fn,ms);G.timers.push(t);return t}
function clearLater(){for(const t of G.timers)clearTimeout(t);G.timers=[]}
const fmt=t=>{t=Math.max(0,Math.ceil(t));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0')};
const tgt=i=>(i+1)%G.players.length;
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function show(id){for(const s of document.querySelectorAll('.screen'))s.hidden=s.id!==id;window.scrollTo(0,0);if(id==='play')resize();changed()}
function changed(){if(window.NET&&NET.push)NET.push(true)}
const dot=c=>`<i class="dot" style="background:${c}"></i>`;
function scoreChips(){return G.players.map(p=>`<span>${dot(p.color)}${esc(p.name)} ${p.score}</span>`).join('')}

// ---------- Setup ----------
$('#fateList').innerHTML=FATES.map(f=>`<li>${esc(f.text)}</li>`).join('');
const setCount=n=>{G.n=Math.max(1,Math.min(5,n));G.ai=Math.min(G.ai,5-G.n);if(G.n+G.ai<2)G.ai=2-G.n;$('#pc').textContent=G.n;$('#ac').textContent=G.ai};
const setAI=n=>{G.ai=Math.max(G.n<2?1:0,Math.min(5-G.n,n));$('#ac').textContent=G.ai};
$('#pm').onclick=()=>setCount(G.n-1);
$('#pp').onclick=()=>setCount(G.n+1);
$('#am').onclick=()=>setAI(G.ai-1);
$('#ap').onclick=()=>setAI(G.ai+1);
$('#demoBtn').onclick=()=>startDemo();
for(const b of document.querySelectorAll('#roundSeg button'))b.onclick=()=>{G.rounds=+b.dataset.r;for(const o of document.querySelectorAll('#roundSeg button'))o.setAttribute('aria-pressed',o===b)};
$('#startBtn').onclick=()=>startNight('local');

function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
// ---------- God names ----------
const NAME_A=['Old','Little','Grand','Silent','Wild','Bright','Grey','Restless','Sleepy','Laughing','Gentle','Crooked'];
const NAME_B=['Mossback','Tide-Caller','Ember','Thistle','Driftwood','Moonfern','Pebble','Thunderhum','Reedsong','Saltwind','Glowworm','Fogbeard'];
const godName=()=>NAME_A[Math.floor(Math.random()*NAME_A.length)]+' '+NAME_B[Math.floor(Math.random()*NAME_B.length)];
const cleanName=s=>String(s||'').replace(/[<>&"]/g,'').replace(/\s+/g,' ').trim().slice(0,18);
G.names={};G.catchup=true;
function setName(i,n){n=cleanName(n);if(!n||!Number.isInteger(i)||i<0)return false;G.names[i]=n;const p=G.players[i];if(p&&!p.ai){p.name=n;if(!$('#play').hidden)renderRail()}return true}
for(const b of document.querySelectorAll('#catchSeg button'))b.onclick=()=>{G.catchup=b.dataset.v==='1';for(const o of document.querySelectorAll('#catchSeg button'))o.setAttribute('aria-pressed',o===b)};
function makePlayers(nh,na){
  const ps=[];for(let i=0;i<nh;i++)ps.push({name:G.names[i]||'Player '+(i+1),color:PCOL[ps.length],score:0,ai:null});
  const types=shuffle(AI_TYPES.slice());for(let i=0;i<na;i++)ps.push({name:types[i].name,color:PCOL[ps.length],score:0,ai:types[i].id});
  return ps.map(p=>({...p,fate:null,tokens:START_TOKENS,spent:0,guess:null,roundPts:0,bonus:0,st:{fates:0,guesses:0,hunches:0,spent:0,nudges:0}}));
}
function startNight(mode){
  clearLater();G.mode=mode;G.round=0;
  G.players=makePlayers(G.n,G.ai);
  nextRound();
}
function startDemo(){clearLater();G.mode='demo';G.round=0;G.rounds=Infinity;G.players=makePlayers(0,4);nextRound()}
function nextRound(){
  G.round++;const deck=shuffle(FATES.slice());
  G.players.forEach((p,i)=>{p.fate=deck[i];p.tokens=START_TOKENS;p.spent=0;p.guess=null;p.roundPts=0;p.bonus=0});
  // catch-up power: gods behind the leader get a little extra, so a night stays close
  if(G.catchup&&G.round>1){const top=Math.max(...G.players.map(p=>p.score));for(const p of G.players){p.bonus=Math.min(20,(top-p.score)*4);p.tokens+=p.bonus}}
  G.traits=pickTraits();G.roundId=Math.random().toString(36).slice(2,9);G.acks={};G.results=null;G.pending=null;G.active=0;
  newSim(G.traits);
  G.phase='lobby';G.nudges=[];G.buf=[];G.replay=null;
  if(G.mode==='demo'){startPlay();return}
  if(G.mode==='local'){dealIdx=0;dealShown=false;if(!humans().length){showReport();return}renderDeal();show('deal')}
  else NET.showLobby();
}
const roundLabel=()=>G.rounds===Infinity?`Demo round ${G.round}`:`Round ${G.round} of ${G.rounds}`;
const reportHtml=()=>`${esc(cap(traitText(G.traits)))}`;
const catchupText=()=>{const b=G.players.filter(p=>p.bonus>0);return b.length?'Catch-up power: '+b.map(p=>`${p.name} +${p.bonus}`).join(', ')+'.':''};

// ---------- Pass-and-play dealing ----------
let dealIdx=0,dealShown=false;
function renderDeal(){
  const p=humans()[dealIdx];
  $('#dealStep').textContent=`${roundLabel()} · fate ${dealIdx+1} of ${humans().length}`;
  $('#dealNameWrap').hidden=dealShown;if(!dealShown){const n=$('#dealName');n.value=/^Player \d$/.test(p.name)?'':p.name;n.placeholder=p.name}
  $('#dealWho').innerHTML=`${dot(p.color)}${dealShown?esc(p.name)+', your fate is':'Pass the screen to '+esc(p.name)}`;
  $('#dealFate').hidden=!dealShown;$('#dealFate').textContent=dealShown?p.fate.text:'';
  $('#dealBtn').textContent=!dealShown?'Show my fate':dealIdx<humans().length-1?'Hide it and pass on':'Hide it';
}
$('#dealShuffle').onclick=()=>{$('#dealName').value=godName()};
$('#dealBtn').onclick=()=>{
  if(!dealShown){const v=$('#dealName').value;if(cleanName(v))setName(G.players.indexOf(humans()[dealIdx]),v);dealShown=true}
  else{dealShown=false;dealIdx++;if(dealIdx>=humans().length){showReport();return}}
  renderDeal();
};
function showReport(){
  $('#reportRound').textContent=roundLabel();$('#reportText').textContent=cap(traitText(G.traits))+(catchupText()?' '+catchupText():'');
  $('#reportScores').innerHTML=G.round>1?scoreChips():'';show('report');
}
$('#wakeBtnLocal').onclick=()=>startPlay();

// ---------- Play ----------
const cv=$('#cv'),cv3=$('#cv3');let ctx=null,use3d=false;
// The shared screen draws the island in 3D; without WebGL it falls back to the 2D renderer.
function try3d(){if(IS_CTRL||use3d||!window.RENDER3D)return;if(RENDER3D.init(cv3)){use3d=true;applyGfx()}else fallback2d()}
function fallback2d(){if(ctx)return;cv3.hidden=true;cv.hidden=false;ctx=cv.getContext('2d');resize();
  $('#gfxBtn').hidden=true;$('#mindsBtn').hidden=false}
if(!IS_CTRL){const s=document.createElement('script');s.type='module';s.src='render3d.js';
  s.onload=()=>{if(window.RENDER3D)try3d();else fallback2d()};s.onerror=()=>fallback2d();document.body.append(s)}
let gfx='high';try{gfx=localStorage.getItem('iow-gfx')||'high'}catch(e){}
function applyGfx(){if(use3d)RENDER3D.setQuality(gfx);$('#gfxBtn').textContent='Graphics: '+gfx;$('#gfxBtn').setAttribute('aria-pressed',gfx==='high')}
$('#gfxBtn').onclick=()=>{gfx=gfx==='high'?'low':'high';try{localStorage.setItem('iow-gfx',gfx)}catch(e){}applyGfx()};
const cam={x:50,y:50,z:1};let camOn=true,showMinds=false,lastFlood=false,duskWarned=false;
function startPlay(){
  G.phase='play';G.pending=null;G.active=Math.max(0,G.players.findIndex(p=>!p.ai));
  $('#log').innerHTML='';$('#banner').hidden=true;$('#replayTag').hidden=true;
  $('#stage').classList.toggle('tv',G.mode!=='local'||!humans().length);$('#exitBtn').hidden=G.mode!=='demo';
  NAR.last={};NAR.prev=new Map();
  G.hunch=null;G.vote=null;G.hunchAt=[22,68,112];G.voteAt=[45,92];S.fogUntil=0;$('#hunch').hidden=true;$('#vote').hidden=true;$('#fogfx').classList.remove('on');
  if(catchupText())later(600,()=>emitLog(catchupText(),false,'nudge'));
  G.players.forEach((p,i)=>{if(p.ai){p.nextAct=6+Math.random()*4;p.decoyed=false}});
  $('#pauseBtn').textContent='Pause';$('#pauseBtn').setAttribute('aria-pressed','false');
  $('#roundTag').textContent=roundLabel();
  $('#tonight').innerHTML=`<b>Tonight:</b> ${esc(traitText(G.traits))}`;
  cam.x=50;cam.y=50;cam.z=1;duskWarned=false;lastFlood=false;
  if(use3d)RENDER3D.reset();
  renderRail();setHint();show('play');
  toast(cap(traitText(G.traits)),5000);
  emitLog('Dawn breaks over the island.');
}
let toastTimer=null;
function toast(t,ms){const e=$('#toast');e.textContent=t;e.hidden=false;e.style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{e.style.opacity=0;setTimeout(()=>{e.hidden=true},600)},ms)}
// The commentary feed: newest line at the bottom, older ones scroll up and fade
emitLog=(t,big,type)=>{
  const li=document.createElement('li');li.className=big?'big':(type||'');
  const tm=document.createElement('time');tm.textContent=fmt(S?S.t/PACE:0);
  const sp=document.createElement('span');sp.textContent=t;
  li.append(tm,sp);const log=$('#log');log.append(li);
  while(log.children.length>8)log.firstChild.remove();
};
// ---------- The narrator: watches the island and calls what matters ----------
const NAR={last:{},prev:new Map()};
const NAME={fox:'The fox',croc:'The crocodile',human:'The human',rabbit:'A rabbit',eagle:'The eagle',boar:'The boar'};
const LINES={
  eagle:{stoop:'The eagle has spotted something below…',dive:'The eagle folds its wings and drops!',perch:'The eagle settles on its lookout.'},
  boar:{charge:'The boar lowers its head and charges!',root:'The boar snuffles about in the dirt.',eat:'The boar trots off after a carrot.',snort:'The boar stops, snorting.'},
  fox:{den:'The fox curls up in its den.',hunt:'The fox has spotted a rabbit and is closing in…',prowl:'The fox prowls, nose to the ground.',thirsty:'The fox trots down to the river for a drink.',
    drink:'The fox laps at the river. Is anything watching?',flee:'The fox bolts!',rest:'The fox lies down to catch its breath.'},
  croc:{bask:'The crocodile hauls out to bask in the sun.',stalk:'Something stirs in the river…',hunt:'The crocodile lunges!',retreat:'The crocodile sinks back into deep water.'},
  human:{wood:'The human goes beachcombing for driftwood.',carry:'The human hauls a log towards the raft.',tofish:'The human heads to the river to fish.',fish:'The human casts a line into the river…',thirsty:'The human heads down to the river to drink.',drink:'The human kneels at the water’s edge…',flee:'The human runs!',eat:'The human goes looking for a carrot.',home:'The human makes for the tree as night falls.'},
  rabbit:{flee:'A rabbit bolts for cover!',eat:'A rabbit hops off after a carrot.',home:'The rabbits head home for the night.'},
};
function narrate(t,key,cool){if(S.t-(NAR.last[key]??-99)<cool)return;NAR.last[key]=S.t;emitLog(t,false,'nar')}
function narratorTick(){
  for(const c of S.creatures){if(!c.alive)continue;const p=NAR.prev.get(c.id)||{};
    const now={state:c.state,log:onLog(c.x,c.y),climbed:c.climbed,hidden:c.hidden,swim:c.swim};
    if(now.state!==p.state){const l=(LINES[c.kind]||{})[now.state];if(l)narrate(l,c.kind+now.state,c.kind==='rabbit'?14:9)}
    if(now.log&&!p.log&&c.kind!=='eagle')narrate(`${NAME[c.kind]} is crossing the log!`,'log'+c.kind,10);
    if(now.swim&&!p.swim)narrate(`Splash! ${NAME[c.kind].replace('A rabbit','a rabbit')} is in the water!`,'swim'+c.id,6);
    if(now.climbed&&!p.climbed&&c.state!=='sleep')narrate('The human scrambles up the tree!','climb',8);
    if(now.hidden&&!p.hidden&&c.state==='hide')narrate('A rabbit vanishes into its burrow.','hide',12);
    NAR.prev.set(c.id,now)}
}
onEnd=()=>{
  G.endWall=performance.now();G.pending=null;G.phase='over';
  if(G.hunch&&!G.hunch.done){if(G.hunch.open){G.hunch.done=true;$('#hunch').hidden=true}else resolveHunch(G.hunch.hit)}
  if(G.vote&&!G.vote.done){G.vote.done=true;$('#vote').hidden=true}
  // a catch gets a slow-motion replay of its last six seconds before the result
  if(S.over.victim&&G.buf.length>20){const v=S.over.victim;G.replay={frames:G.buf.slice(-40),t0:G.endWall+1400,dur:11000,x:v.x,y:v.y}}
  else showBanner();
  for(const p of G.players)if(p.ai&&Math.random()<0.8)later(400+Math.random()*1800,()=>spawnReaction(['😱','😮','👏','🔥','😂'][Math.floor(Math.random()*5)],p.color));
  renderRail();setHint();changed();
};
function showBanner(){
  $('#bannerText').textContent=OUTCOME[S.over.id];$('#banner').hidden=false;$('#toGuessBtn').hidden=G.mode==='demo'||(G.mode==='phones');
  if(G.mode==='phones')$('#bannerText').textContent=OUTCOME[S.over.id]+' Player 1, tap Guess the fates on your phone.';
  if(G.mode==='demo')later(3500,()=>{if(G.mode==='demo')startGuess()});
}
function renderRail(){
  const chips=$('#chips');chips.innerHTML='';const local=G.mode==='local';
  G.players.forEach((p,i)=>{const b=document.createElement('button');b.className='chip';b.setAttribute('aria-pressed',local&&i===G.active);
    b.innerHTML=`${dot(p.color)}<span>${esc(p.name)}${p.ai&&G.mode!=='demo'?' (computer)':''}${G.mode==='demo'&&p.fate?`<small>${esc(p.fate.text)}</small>`:''}</span><em>${p.tokens} power · ${p.score} pts</em>`;
    b.disabled=!local||!!p.ai;
    b.onclick=()=>{G.active=i;G.pending=null;renderRail();setHint()};chips.append(b)});
  const pw=$('#powers');pw.innerHTML='';
  const tk=G.players[G.active]?G.players[G.active].tokens:0;
  for(const P of POWERS){const b=document.createElement('button');b.className='power';
    b.disabled=!S||!!S.over||tk<P.cost||(P.id==='monsoon'&&!!S.flood);
    b.setAttribute('aria-pressed',G.pending===P.id);
    b.innerHTML=`<span class="top"><b>${P.name}</b><span class="cost">${P.cost} power</span></span><small>${P.desc}</small>`;b.title=P.desc;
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
// Spends player pi's power on a nudge. Returns {ok,msg}.
function usePower(pid,x,y,pi,remote){
  const P=POWERS.find(p=>p.id===pid),pl=G.players[pi];
  if(!P||!pl)return{ok:false,msg:'Unknown nudge.'};
  if(!S||S.over||G.phase!=='play'){const r={ok:false,msg:'The island is not awake.'};if(!remote)setHint(r.msg);return r}
  if(pl.tokens<P.cost){const r={ok:false,msg:`${pl.name} needs ${P.cost} power for ${P.name}.`};if(!remote)setHint(r.msg);return r}
  let kind=null;if(P.target==='creature'){let b=null;for(const c of S.creatures){if(!c.alive)continue;const d=Math.hypot(c.x-x,c.y-y);if(d<9&&(!b||d<b.d))b={c,d}}if(b)kind=b.c.kind}
  const r=applyNudge(pid,x,y,pi);
  if(!r.ok){if(!remote)setHint(r.msg);return r}
  G.nudges.push({pi,pid,kind,river:Math.abs(x-riverX(y))<10});
  pl.tokens-=P.cost;pl.spent+=P.cost;if(pl.st){pl.st.spent+=P.cost;pl.st.nudges++}if(!remote)G.pending=null;emitLog(r.msg,false,'nudge');renderRail();setHint();changed();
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
  if(G.replay&&now>=G.replay.t0)return{x:G.replay.x,y:G.replay.y,z:1.75};
  if(S.over){if(S.over.victim&&(now-G.endWall<3200||G.replay))return{x:S.over.victim.x,y:S.over.victim.y,z:1.7};return wide}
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
$('#toGuessBtn').onclick=()=>startGuess();

// ---------- Guessing ----------
let gi=0,gReady=false;
function startGuess(){
  if(G.phase!=='over')return;
  G.phase='guess';$('#banner').hidden=true;G.replay=null;$('#replayTag').hidden=true;
  G.players.forEach((p,i)=>{if(p.ai)p.guess=aiGuess(i)});
  if(G.mode==='demo'){doReveal();return}
  if(G.mode==='phones'){$('#guessCard').hidden=true;$('#guessNote').hidden=true;$('#guessWait').hidden=false;$('#guessStep').textContent=roundLabel()+' · guess the fates';renderGuessWait();show('guess');return}
  $('#guessCard').hidden=false;$('#guessNote').hidden=false;$('#guessWait').hidden=true;gi=0;gReady=false;if(!humans().length){doReveal();return}renderGuess();show('guess');
}
function guessOptions(i){return FATES.filter(f=>f.id!==G.players[i].fate.id)}
function renderGuess(){
  const hs=humans(),p=hs[gi],pi=G.players.indexOf(p),t=G.players[tgt(pi)];
  $('#guessStep').textContent=`${roundLabel()} · guess ${gi+1} of ${hs.length}`;
  $('#guessWho').innerHTML=`${dot(p.color)}${gReady?esc(p.name)+', what was '+esc(t.name)+'’s fate?':'Pass the screen to '+esc(p.name)}`;
  $('#guessBtn').hidden=gReady;$('#guessOpts').hidden=!gReady;$('#guessAsk').hidden=!gReady;
  $('#guessAsk').textContent='A correct guess scores 1 point.';
  const box=$('#guessOpts');box.innerHTML='';
  if(gReady)for(const f of guessOptions(pi)){const b=document.createElement('button');b.textContent=f.text;b.onclick=()=>{p.guess=f.id;gi++;gReady=false;if(gi>=hs.length)doReveal();else renderGuess()};box.append(b)}
}
$('#guessBtn').onclick=()=>{gReady=true;renderGuess()};
function renderGuessWait(){
  $('#guessStatus').innerHTML=G.players.map(p=>`<span>${dot(p.color)}${esc(p.name)} ${p.ai?'✓ computer':p.guess?'✓ guessed':'… thinking'}</span>`).join('');
}
$('#revealNowBtn').onclick=()=>doReveal();

// ---------- Reveal and scoring ----------
function doReveal(){
  if(G.phase==='reveal')return;
  G.phase='reveal';
  const out=S.over.id;
  G.results=G.players.map((p,i)=>{const t=G.players[tgt(i)],fateTrue=p.fate.id===out,guessOk=!!p.guess&&p.guess===t.fate.id;
    const pts=(fateTrue?3:0)+(guessOk?1:0);p.roundPts=pts;p.score+=pts;if(fateTrue)p.st.fates++;if(guessOk)p.st.guesses++;return{fateTrue,guessOk,pts}});
  const winners=G.players.filter(p=>p.fate.id===out);
  $('#revEyebrow').textContent=roundLabel()+' · the fates, unmasked';
  $('#revHead').textContent=OUTCOME[out];
  $('#revSub').textContent=winners.length?`${winners.map(w=>w.name).join(' and ')} saw it coming: 3 points.`:'Nobody at the table held that fate. The island wins this one.';
  $('#revRows').innerHTML=G.players.map((p,i)=>{const r=G.results[i],t=G.players[tgt(i)];
    return `<tr class="${r.fateTrue?'win':''}"><td>${dot(p.color)} ${esc(p.name)}</td><td>${esc(p.fate.text)} ${r.fateTrue?'<span class="yes">+3</span>':''}</td>`+
      `<td>${esc(t.name)}: ${p.guess?esc(FATE_TEXT[p.guess]):'no guess'} ${r.guessOk?'<span class="yes">+1</span>':'<span class="no">✗</span>'}</td><td>${r.pts}</td><td>${p.score}</td></tr>`}).join('');
  const last=G.round>=G.rounds;
  $('#nextBtn').textContent=last?'Final scores':'Next round';$('#quitBtn').hidden=last;
  if(G.mode==='demo'){$('#nextBtn').textContent='Stop demo';$('#quitBtn').hidden=true;later(9000,()=>{if(G.mode==='demo'&&G.phase==='reveal')nextRound()})}
  show('reveal');
}
$('#nextBtn').onclick=()=>{if(G.mode==='demo'){stopDemo();return}if(G.round>=G.rounds)showFinal();else nextRound()};
$('#quitBtn').onclick=()=>showFinal();
function showFinal(){
  G.phase='final';
  const top=Math.max(...G.players.map(p=>p.score)),w=G.players.filter(p=>p.score===top);
  $('#finalHead').textContent=w.length===1?`${w[0].name} rules the island`:`A tie at the top`;
  $('#finalSub').textContent=w.length===1?`${top} ${top===1?'point':'points'} after ${G.round} ${G.round===1?'round':'rounds'}.`:`${w.map(p=>p.name).join(' and ')} share the night with ${top} points.`;
  $('#finalScores').innerHTML=G.players.slice().sort((a,b)=>b.score-a.score).map(p=>`<span>${dot(p.color)}${esc(p.name)} ${p.score}</span>`).join('');
  G.titles=awardTitles();
  $('#finalTitles').innerHTML=G.titles.map(([i,t,why])=>`<div class="t"><b>${esc(t)}</b>${dot(G.players[i].color)}${esc(G.players[i].name)}<br><small>${esc(why)}</small></div>`).join('');
  show('final');
}
$('#againBtn').onclick=()=>startNight(G.mode);
$('#tableBtn').onclick=()=>{G.mode='local';G.phase='setup';show('setup')};
// ---------- End-of-night titles ----------
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const TITLES=[
  {name:'Fate-Weaver',v:p=>p.st.fates,min:1,why:p=>`${plural(p.st.fates,'fate')} came true`},
  {name:'The Seer',v:p=>p.st.guesses,min:1,why:p=>`read ${plural(p.st.guesses,'rival fate')}`},
  {name:'Hunch Hound',v:p=>p.st.hunches,min:1,why:p=>`called ${plural(p.st.hunches,'quick hunch')}`},
  {name:'Storm-Bringer',v:p=>p.st.spent,min:1,why:p=>`spent ${p.st.spent} power on ${plural(p.st.nudges,'nudge')}`},
  {name:'The Quiet One',v:p=>-p.st.spent,min:-1e9,why:p=>`spent just ${p.st.spent} power all night`},
];
function awardTitles(){
  const out=[],taken=new Set();
  for(const T of TITLES){let best=-1,bv=-Infinity;
    G.players.forEach((p,i)=>{if(taken.has(i))return;const v=T.v(p);if(v>=T.min&&v>bv){bv=v;best=i}});
    if(best>=0){taken.add(best);out.push([best,T.name,T.why(G.players[best])])}}
  return out;
}

// ---------- Quick hunches: free yes-or-no calls on the next 20 seconds ----------
const HUNCHES=[
  {q:'Will the eagle dive in the next 20 seconds?',ok:()=>!!one('eagle'),watch:()=>alive('eagle').some(e=>e.state==='dive'),yes:'The eagle dived!',no:'The eagle never dived.',p:()=>{const e=one('eagle');return e&&drive(e,'hunger')>35?0.65:0.3}},
  {q:'Will anyone end up in the water in the next 20 seconds?',ok:()=>true,watch:()=>S.creatures.some(c=>c.alive&&c.swim),yes:'Splash! Someone got wet.',no:'Everyone stayed dry.',p:()=>0.35},
  {q:'Will the human add a log to the raft in the next 20 seconds?',ok:()=>!!one('human')&&S.raftLogs<RAFT_GOAL-1,base:()=>S.raftLogs,watch:b=>S.raftLogs>b,yes:'Another log on the raft!',no:'No new logs on the raft.',p:()=>{const m=one('human');return m&&m.carrying?0.8:0.4}},
  {q:'Will a rabbit eat a carrot in the next 20 seconds?',ok:()=>alive('rabbit').length>0,base:()=>S.carrotsEaten,watch:b=>S.carrotsEaten>b,yes:'Crunch! A carrot was eaten.',no:'No carrots were eaten.',p:()=>0.55},
  {q:'Will anything cross the log bridge in the next 20 seconds?',ok:()=>true,watch:()=>S.creatures.some(c=>c.alive&&c.kind!=='eagle'&&onLog(c.x,c.y)),yes:'Someone crossed the log!',no:'Nobody used the log.',p:()=>0.45},
  {q:'Will the boar charge in the next 20 seconds?',ok:()=>!!one('boar'),watch:()=>alive('boar').some(b=>b.state==='charge'),yes:'The boar charged!',no:'The boar kept its temper.',p:()=>{const b=one('boar');return b&&drive(b,'hunger')>45?0.6:0.25}},
  {q:'Will a rabbit bolt into a burrow in the next 20 seconds?',ok:()=>alive('rabbit').some(r=>!r.hidden),base:()=>new Set(alive('rabbit').filter(r=>r.hidden).map(r=>r.id)),watch:b=>alive('rabbit').some(r=>r.hidden&&!b.has(r.id)),yes:'A rabbit dived for cover!',no:'The rabbits stayed out.',p:()=>0.4},
];
const HUNCH_OPEN=10*PACE,HUNCH_WATCH=20*PACE; // in island time: 10 real seconds to answer, then 20 to watch
let hunchKey='';
function startHunch(){
  const pool=HUNCHES.filter(x=>x.ok());if(!pool.length)return;const x=pool[Math.floor(Math.random()*pool.length)];
  G.hunch={x,id:Math.random().toString(36).slice(2,8),open:true,t0:S.t,close:S.t+HUNCH_OPEN,end:S.t+HUNCH_OPEN+HUNCH_WATCH,ans:{},hit:false,base:null,done:false};
  G.players.forEach((p,i)=>{if(p.ai)G.hunch['ai'+i]=S.t+(1+Math.random()*7)*PACE});
  hunchKey='';
}
function answerHunch(pi,id,a){const H=G.hunch;if(!H||!H.open||H.id!==id||!G.players[pi]||G.players[pi].ai)return false;H.ans[pi]=a?1:0;hunchKey='';return true}
function resolveHunch(res){
  const H=G.hunch;if(!H||H.done)return;H.done=true;H.res=res?1:0;
  const right=G.players.filter((p,i)=>H.ans[i]===H.res);
  for(const p of right){p.score+=1;p.st.hunches++}
  emitLog(`${res?H.x.yes:H.x.no} ${right.length?right.map(p=>p.name).join(', ')+' called it: +1.':'Nobody called it.'}`,false,'nudge');
  hunchKey='';renderRail();later(3500,()=>{if(G.hunch===H){$('#hunch').hidden=true;G.hunch=null}});
}
function hunchTick(){
  const H=G.hunch;
  if(!H){if(G.hunchAt.length&&S.t>=G.hunchAt[0]){G.hunchAt.shift();if(!G.vote||G.vote.done)startHunch()}return}
  if(H.done)return;
  G.players.forEach((p,i)=>{if(p.ai&&H.open&&H.ans[i]==null&&S.t>=H['ai'+i])H.ans[i]=Math.random()<H.x.p()?1:0});
  if(H.open&&S.t>=H.close){H.open=false;H.base=H.x.base?H.x.base():null;hunchKey=''}
  if(!H.open){if(H.x.watch(H.base))resolveHunch(true);else if(S.t>=H.end)resolveHunch(false)}
}
function renderHunch(){
  const H=G.hunch,el=$('#hunch');if(!H){el.hidden=true;return}
  el.hidden=false;
  const left=H.done?0:H.open?H.close-S.t:H.end-S.t,frac=H.done?0:H.open?left/HUNCH_OPEN:left/HUNCH_WATCH;
  const key=[H.id,H.open,H.done,JSON.stringify(H.ans)].join('|');
  if(key!==hunchKey){hunchKey=key;
    const phones=G.mode==='phones';
    const rows=G.players.map((p,i)=>{const a=H.ans[i];
      if(H.done)return `<span class="hrow">${dot(p.color)}${esc(p.name)} ${a==null?'—':(a?'yes':'no')}${a===H.res?' ✓':''}</span>`;
      if(!H.open||phones||p.ai)return `<span class="hrow done">${dot(p.color)}${esc(p.name)} ${a==null?'…':(phones||!H.open?'✓':(a?'yes':'no'))}</span>`;
      return `<span class="hrow">${dot(p.color)}${esc(p.name)}<button data-i="${i}" data-a="1" aria-pressed="${a===1}">Yes</button><button data-i="${i}" data-a="0" aria-pressed="${a===0}">No</button></span>`}).join('');
    el.innerHTML=`<span class="tag">${H.done?'Quick hunch result':H.open?'Quick hunch · free · +1 if right':'Watching…'}</span><h3>${esc(H.done?(H.res?H.x.yes:H.x.no):H.x.q)}</h3>`+
      `<div class="bar"><i></i></div>`+(H.open&&phones?'<small>Answer on your phone</small>':'')+`<div class="hrows">${rows}</div>`;
    for(const b of el.querySelectorAll('button'))b.onclick=()=>{answerHunch(+b.dataset.i,H.id,b.dataset.a==='1')};
  }
  const bar=el.querySelector('.bar i');if(bar)bar.style.width=Math.max(0,frac*100)+'%';
}

// ---------- Audience votes: spectators pick a wild event ----------
const WILD=[
  {id:'shower',name:'Carrot shower',desc:'Three carrots pop up',go(){for(let i=0;i<3;i++)S.carrots.push(landPoint(0.15,0.6,[...S.burrows],4))}},
  {id:'fog',name:'Sea fog',desc:'Nobody sees far for 15 s',go(){S.fogUntil=S.t+15*PACE}},
  {id:'heat',name:'Heatwave',desc:'Everyone gets thirsty',go(){for(const c of S.creatures)if(c.kind==='human'||c.kind==='fox')c.thirst=Math.min(100,c.thirst+40)}},
  {id:'gust',name:'Freak gust',desc:'A gale hits somewhere random',go(){const p=landPoint(0.05,1);S.gales.push({x:p.x,y:p.y,r:18,power:17,t:0,dur:2.5})}},
  {id:'siesta',name:'Lazy afternoon',desc:'Every creature feels full',go(){for(const c of S.creatures)c.hunger=Math.max(0,c.hunger-30)}},
  {id:'peckish',name:'Hungry hour',desc:'Every creature feels peckish',go(){for(const c of S.creatures)c.hunger=Math.min(100,c.hunger+25)}},
];
const VOTE_OPEN=12*PACE;let voteKey='';
function startVote(){
  const opts=shuffle(WILD.slice()).slice(0,3);
  G.vote={id:Math.random().toString(36).slice(2,8),opts,counts:[0,0,0],voters:new Map(),close:S.t+VOTE_OPEN,done:false,fake:G.mode==='demo'?3+Math.floor(Math.random()*9):0,bias:[Math.random(),Math.random(),Math.random()]};
  voteKey='';emitLog('The audience is voting on a wild event…',false,'nudge');
}
function castVote(who,id,o){const V=G.vote;if(!V||V.done||V.id!==id||!(o>=0&&o<3))return false;const prev=V.voters.get(who);if(prev!=null)V.counts[prev]--;V.voters.set(who,o);V.counts[o]++;voteKey='';return true}
function voteTick(){
  const V=G.vote;
  if(!V){if(G.voteAt.length&&S.t>=G.voteAt[0]){G.voteAt.shift();const aud=G.mode==='demo'||(G.mode==='phones'&&NET.audience()>0);if(aud&&(!G.hunch||G.hunch.done))startVote()}return}
  if(V.done)return;
  if(V.fake&&Math.random()<0.05){V.fake--;const r=Math.random()*(V.bias[0]+V.bias[1]+V.bias[2]);castVote('sim'+Math.random(),V.id,r<V.bias[0]?0:r<V.bias[0]+V.bias[1]?1:2)}
  if(S.t>=V.close){V.done=true;const top=Math.max(...V.counts),w=[0,1,2].filter(i=>V.counts[i]===top),wi=w[Math.floor(Math.random()*w.length)],W=V.opts[wi];V.win=wi;
    if(top>0){W.go();emitLog(`The audience chose ${W.name}: ${W.desc.toLowerCase()}.`,true)}else emitLog('Nobody voted. The island carries on.',false,'nar');
    voteKey='';later(3500,()=>{if(G.vote===V){$('#vote').hidden=true;G.vote=null}})}
}
function renderVote(){
  const V=G.vote,el=$('#vote');if(!V){el.hidden=true;return}el.hidden=false;
  const key=[V.id,V.done,V.counts.join()].join('|');
  if(key!==voteKey){voteKey=key;
    el.innerHTML=`<span class="tag">${V.done?'The audience has spoken':'Audience vote · wild event'}</span><div class="bar"><i></i></div><div class="vopts">`+
      V.opts.map((o,i)=>`<div class="vopt${V.done&&V.win===i?' win':''}"><b>${esc(o.name)}</b><small>${esc(o.desc)}</small><span class="n">${V.counts[i]}</span></div>`).join('')+'</div>'+
      (V.done?'':G.mode==='demo'?'<small>A pretend audience is voting</small>':'<small>Audience: vote on your phone</small>')}
  const bar=el.querySelector('.bar i');if(bar)bar.style.width=(V.done?0:Math.max(0,(V.close-S.t)/VOTE_OPEN*100))+'%';
}
function eventsTick(){hunchTick();voteTick()}

function stopDemo(){clearLater();G.mode='local';G.phase='setup';G.rounds=+(document.querySelector('#roundSeg [aria-pressed="true"]')||{dataset:{r:3}}).dataset.r;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});show('setup')}
$('#exitBtn').onclick=()=>stopDemo();
G.speed=1;
$('#speedBtn').onclick=()=>{G.speed=G.speed===1?2:1;$('#speedBtn').textContent=G.speed===1?'Speed 1×':'Speed 2×';$('#speedBtn').setAttribute('aria-pressed',G.speed>1)};
$('#fsBtn').onclick=()=>{const el=document.documentElement;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});else if(el.requestFullscreen)el.requestFullscreen().catch(()=>setHint('This browser would not go full screen.'))};
document.addEventListener('fullscreenchange',()=>{$('#fsBtn').textContent=document.fullscreenElement?'Exit full screen':'Full screen'});

// ---------- Reactions: emoji from phones (and computer gods) float up the screen ----------
const REACTIONS=['😂','😱','😮','👏','🔥','🙈'];
function spawnReaction(e,color){
  if(!REACTIONS.includes(e)||$('#play').hidden)return;
  const box=$('#reactions'),el=document.createElement('span');el.className='react';el.textContent=e;el.style.borderColor=color||'#fff';
  el.style.left=Math.round(Math.random()*60)+'%';box.append(el);setTimeout(()=>el.remove(),3300);
  while(box.children.length>24)box.firstChild.remove();
}

// ---------- Computer gods: each chases its own secret fate in its own style ----------
const alive=k=>S.creatures.filter(c=>c.alive&&c.kind===k);
const one=k=>alive(k)[0];
const near=(a,b,d)=>a&&b&&dist(a,b)<d;
const riverD=c=>Math.abs(c.x-riverX(c.y));
function towardRiver(c){const s=c.x<riverX(c.y)?-1:1;return{x:c.x+s*3.5,y:c.y}} // a gale centred here blows c into the river
function bankNear(c){const y=clamp(c.y,RIVER_N+6,RIVER_S-6),s=sideOf(c.x,y);return{x:riverX(y)+(s?1:-1)*(riverW(y)+1.2),y}}
function aiAct(i){
  const p=G.players[i],f=p.fate.id,ty=p.ai;
  const cost=id=>POWERS.find(P=>P.id===id).cost;
  const reserve=ty==='trickster'&&S.t<70?20:ty==='sage'&&S.t<40?12:0;
  const use=(id,x,y,force)=>{if(p.tokens-cost(id)<(force?0:reserve))return false;const r=usePower(id,x,y,i,true);return r.ok};
  const fox=one('fox'),croc=one('croc'),hum=one('human'),rabs=alive('rabbit').filter(r=>!r.hidden);
  const rab=rabs.sort((a,b)=>(fox?dist(a,fox):0)-(fox?dist(b,fox):0))[0];
  if(ty==='trickster'&&!p.decoyed&&S.t>10&&Math.random()<0.6){p.decoyed=true;const c=S.creatures.filter(c=>c.alive&&!c.hidden)[Math.floor(Math.random()*4)];if(c&&use(Math.random()<0.5?'hunger':'dread',c.x,c.y,true))return}
  const huntingFox=fox&&fox.state==='hunt',stalkingCroc=croc&&(croc.state==='stalk'||croc.state==='hunt');
  switch(f){
    case 'fox_rabbit':
      if(fox&&!huntingFox&&drive(fox,'hunger')<55&&use('hunger',fox.x,fox.y))return;
      if(hum&&fox&&near(hum,fox,12)&&use('dread',hum.x,hum.y))return;
      if(fox&&rab&&!huntingFox&&dist(fox,rab)>18&&use('lure',(fox.x+rab.x)/2,(fox.y+rab.y)/2))return;
      if(ty==='daredevil'&&huntingFox&&rab&&near(fox,rab,10)&&use('hunger',rab.x,rab.y))return;
      break;
    case 'croc_human':
      if(hum&&croc&&(hum.state==='thirsty'||hum.state==='drink')&&drive(croc,'hunger')<60&&use('hunger',croc.x,croc.y))return;
      if(hum&&croc&&riverD(hum)<7&&near(hum,croc,14)){const g=towardRiver(hum);if(use('gale',g.x,g.y,true))return}
      if(ty==='daredevil'&&!S.flood&&S.t>45&&p.tokens>=50&&use('monsoon',50,50,true))return;
      if(hum&&hum.climbed&&use('dread',hum.x,hum.y))return;
      break;
    case 'croc_fox':
      if(fox&&croc&&riverD(fox)<7&&near(fox,croc,16)){const g=towardRiver(fox);if(use('gale',g.x,g.y,true))return}
      if(fox&&croc&&(fox.state==='drink'||fox.state==='thirsty')&&drive(croc,'hunger')<60&&use('hunger',croc.x,croc.y))return;
      if(rab&&fox&&riverD(rab)>6&&!S.carrots.some(k=>Math.abs(k.x-riverX(k.y))<6)){const b=bankNear(rab);if(use('lure',b.x,b.y))return}
      if(fox&&!huntingFox&&use('hunger',fox.x,fox.y))return;
      break;
    case 'croc_rabbit':
      if(rab&&croc&&riverD(rab)<7&&near(rab,croc,16)){const g=towardRiver(rab);if(use('gale',g.x,g.y,true))return}
      if(rab&&riverD(rab)>6&&!S.carrots.some(k=>Math.abs(k.x-riverX(k.y))<6)){const b=bankNear(rab);if(use('lure',b.x,b.y))return}
      if(croc&&drive(croc,'hunger')<60&&use('hunger',croc.x,croc.y))return;
      break;
    case 'carrots':
      {const eg=one('eagle');if(eg&&eg.state==='dive'&&rab&&near(eg,rab,12)&&use('dread',eg.x,eg.y))return}
      if(fox&&rab&&near(fox,rab,16)&&use(ty==='protector'?'ward':'dread',ty==='protector'?rab.x:fox.x,ty==='protector'?rab.y:fox.y))return;
      if(rab&&Math.random()<0.5&&drive(rab,'hunger')<40&&use('hunger',rab.x,rab.y))return;
      break;
    case 'eagle_rabbit':{
      const eg=one('eagle');
      if(eg&&eg.state!=='dive'&&drive(eg,'hunger')<50&&S.t>15&&use('hunger',eg.x,eg.y))return;
      if(rab&&Math.random()<0.5){const b=S.burrows.reduce((m,w)=>Math.min(m,dist(w,rab)),99);if(b<14){const a=Math.atan2(rab.y-50,rab.x-47);const x=clamp(rab.x+Math.cos(a)*-10,10,90),y=clamp(rab.y+Math.sin(a)*-10,10,90);if(use('lure',x,y))return}}
      if(fox&&rab&&near(fox,rab,12)&&use('dread',fox.x,fox.y))return;
      break}
    case 'boar_tree':{
      const bo=one('boar');
      if(bo&&hum&&bo.state!=='charge'&&drive(bo,'hunger')<60&&use('hunger',bo.x,bo.y))return;
      if(bo&&hum&&dist(bo,hum)>20&&Math.random()<0.5){if(use('lure',(bo.x*2+hum.x)/3,(bo.y*2+hum.y)/3))return}
      if(hum&&croc&&riverD(hum)<8&&use('dread',hum.x,hum.y))return;
      break}
    case 'raft':{
      const bo=one('boar');
      if(hum&&croc&&near(hum,croc,14)&&use(ty==='protector'?'ward':'dread',ty==='protector'?hum.x:croc.x,ty==='protector'?hum.y:croc.y,true))return;
      if(hum&&bo&&near(hum,bo,14)&&bo.state==='charge'&&use('dread',bo.x,bo.y,true))return;
      if(hum&&(hum.state==='tofish'||hum.state==='fish')&&Math.random()<0.5&&use('lure',hum.x+2,hum.y+1))return; // feed him so he gets back to work
      break}
    case 'peace':
      {const eg=one('eagle');if(eg&&eg.state==='dive'){const r=rabs.sort((a,b)=>dist(a,eg)-dist(b,eg))[0];if(r&&use(ty==='protector'?'ward':'dread',ty==='protector'?r.x:eg.x,ty==='protector'?r.y:eg.y,true))return}}
      if(huntingFox&&rab&&near(fox,rab,14)){if(ty==='daredevil'&&use('wildfire',(fox.x+rab.x)/2,(fox.y+rab.y)/2,true))return;
        if(use(ty==='protector'?'ward':'dread',ty==='protector'?rab.x:fox.x,ty==='protector'?rab.y:fox.y,true))return}
      if(stalkingCroc){const prey=S.creatures.filter(c=>c.alive&&c.kind!=='croc'&&!c.hidden).sort((a,b)=>dist(a,croc)-dist(b,croc))[0];
        if(prey&&near(prey,croc,12)&&use(ty==='protector'?'ward':'dread',ty==='protector'?prey.x:croc.x,ty==='protector'?prey.y:croc.y,true))return}
      break;
  }
}
// A computer god guesses from the island log: which nudges did others make, and what were they for?
const EVIDENCE={hunger:{fox:{fox_rabbit:2},croc:{croc_human:1,croc_fox:1,croc_rabbit:1},rabbit:{carrots:1.5,croc_rabbit:.5},human:{croc_human:.4,raft:.3},eagle:{eagle_rabbit:2.2},boar:{boar_tree:2.2}},
  dread:{fox:{peace:1,carrots:1,eagle_rabbit:.4},croc:{peace:1.2,raft:1},human:{fox_rabbit:.6,boar_tree:.4},rabbit:{fox_rabbit:.5,croc_rabbit:.5},eagle:{peace:1,carrots:1},boar:{peace:.6,raft:.8}},
  ward:{rabbit:{peace:1,carrots:1},human:{peace:1,raft:1.3},fox:{peace:.5,fox_rabbit:.4},croc:{},eagle:{},boar:{}}};
function aiGuess(i){
  const own=G.players[i].fate.id,score={};for(const f of FATES)if(f.id!==own)score[f.id]=Math.random()*1.4;
  const add=(o)=>{for(const k in o)if(k in score)score[k]+=o[k]};
  for(const n of G.nudges){if(n.pi===i)continue;
    if(EVIDENCE[n.pid]&&n.kind)add(EVIDENCE[n.pid][n.kind]||{});
    else if(n.pid==='lure')add(n.river?{croc_rabbit:1.2,croc_fox:.6}:{carrots:1.2,fox_rabbit:.4,eagle_rabbit:.5,boar_tree:.4});
    else if(n.pid==='gale')add(n.river?{croc_human:1,croc_fox:1,croc_rabbit:1}:{peace:.3});
    else if(n.pid==='wildfire')add({peace:1});else if(n.pid==='monsoon')add({croc_human:1,croc_fox:1,croc_rabbit:1})}
  if(S.over&&S.over.id in score)score[S.over.id]+=0.8;
  return Object.entries(score).sort((a,b)=>b[1]-a[1])[0][0];
}

// ---------- Main loop ----------
let lastT=performance.now(),acc=0,lastBuf=0,lastNar=0;
function blendVm(a,b,k){const prev=new Map(a.c.map(c=>[c[6],c]));
  return{...b,c:b.c.map(c=>{const p=prev.get(c[6]);if(!p)return c;const o=c.slice();o[1]=p[1]+(c[1]-p[1])*k;o[2]=p[2]+(c[2]-p[2])*k;return o})}}
function frame(now){
  const dt=Math.min(0.1,(now-lastT)/1000);lastT=now;
  const playing=S&&!$('#play').hidden;
  if(playing&&!S.paused&&!S.over){acc+=dt*PACE*G.speed;while(acc>=0.05){step(0.05);acc-=0.05;if(S.over)break}
    if(!S.over){
      if(S.t-lastNar>=0.25||S.t<lastNar){lastNar=S.t;narratorTick()}
      if(S.t-lastBuf>=0.1||S.t<lastBuf){lastBuf=S.t;G.buf.push(viewModel());if(G.buf.length>90)G.buf.shift()}
      G.players.forEach((p,i)=>{if(p.ai&&S.t>=p.nextAct){p.nextAct=S.t+(p.ai==='daredevil'?1.4:2.2)+Math.random()*2;aiAct(i)}});
      eventsTick()}
    if(!!S.flood!==lastFlood){lastFlood=!!S.flood;renderRail()}
    if(!duskWarned&&dusk()>0.05){duskWarned=true;toast('The sun is setting. Rabbits will soon head for their burrows.',4000);emitLog('The sun begins to set.')}}
  else acc=0;
  if(playing){
    $('#fogfx').classList.toggle('on',S.fogUntil>S.t&&!S.over);renderHunch();renderVote();
    stepCam(now);
    let vm=viewModel();
    const R=G.replay;
    if(R&&now>=R.t0){
      const k=(now-R.t0)/R.dur;
      if(k>=1){G.replay=null;$('#replayTag').hidden=true;showBanner()}
      else{if($('#replayTag').hidden){$('#replayTag').hidden=false;emitLog('Let’s see that again…',false,'nar')}
        const f=k*(R.frames.length-1),i=Math.floor(f);vm=blendVm(R.frames[i],R.frames[Math.min(i+1,R.frames.length-1)],f-i)}}
    const minds=showMinds?new Map(S.creatures.map(c=>[c.id,{hunger:drive(c,'hunger'),fear:drive(c,'fear'),thirst:(c.kind==='human'||c.kind==='fox')?c.thirst:null}])):null;
    const glow=new Map(S.creatures.map(c=>[c.id,{v:c.glow,col:c.glowCol}]));
    const P=POWERS.find(p=>p.id===G.pending);
    if(use3d)RENDER3D.render(vm,{cam,now,glow,aimCreature:!!(P&&P.target==='creature')});
    else if(ctx)RENDER.draw(ctx,cv.width,vm,{cam,now,minds,glow,aimCreature:!!(P&&P.target==='creature')});
    $('#clock').textContent=fmt((DAY-S.t)/PACE);$('#sunbar').style.width=clamp(S.t/DAY*100,0,100)+'%';
  }
  requestAnimationFrame(frame);
}
if(!IS_CTRL)requestAnimationFrame(frame);
window.GAME={G,show,startNight,nextRound,startPlay,startGuess,doReveal,showFinal,usePower,renderGuessWait,roundLabel,scoreChips,tgt,guessOptions,dot,esc,fmt,spawnReaction,REACTIONS,humans,stopDemo,setName,godName,cleanName,answerHunch,castVote,catchupText,WILD};
