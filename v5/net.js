// Isle of Whims v5 — phones as controllers over PeerJS. The shared screen runs the game; phones connect straight to it.
const BASE=location.origin+location.pathname;
const PEER_OPTS=Object.assign({debug:0},window.PEER_OPTS||{});
const idFor=code=>'isleofwhims2-'+code;
const hasPeer=typeof Peer!=='undefined';
const ctrlMatch=/^#([a-z0-9]{6})-([1-5]|a)$/.exec(location.hash);
function safeSend(conn,obj){try{if(conn&&conn.open)conn.send(obj)}catch(e){}}
window.NET={push(){},showLobby(){},audience(){return 0}};

if(!ctrlMatch){
  // ===== HOST (the shared screen) =====
  const {G}=GAME;
  let peer=null,code='',conns=new Map(),seen=new Set(),lastSent='',retry=null,qrCode='',qrN=0;
  if(hasPeer)$('#phonesBtn').disabled=false;
  else $('#phonesNote').textContent='Phone play could not load. Check your internet connection and reload.';
  const lobbyNote=t=>{$('#lobbyNote').textContent=t};
  function genCode(){const a='abcdefghjkmnpqrstuvwxyz23456789';let s='';for(let i=0;i<6;i++)s+=a[Math.floor(Math.random()*a.length)];return s}
  function openPeer(){
    if(peer&&!peer.destroyed)return;
    try{code=sessionStorage.getItem('iow2-code')||''}catch(e){}
    if(!/^[a-z0-9]{6}$/.test(code))code=genCode();
    try{sessionStorage.setItem('iow2-code',code)}catch(e){}
    lobbyNote('Connecting this screen…');
    peer=new Peer(idFor(code),PEER_OPTS);
    peer.on('open',()=>{lobbyNote('Ready. Phones connect straight to this screen, so keep it open and awake.');if(!$('#lobby').hidden)drawQRs(true)});
    peer.on('connection',conn=>{
      conns.set(conn,{p:-1});
      conn.on('data',d=>onData(conn,d));
      conn.on('close',()=>{conns.delete(conn);renderLobby()});
      conn.on('error',()=>{conns.delete(conn);renderLobby()});
    });
    peer.on('disconnected',()=>{if(!peer.destroyed)try{peer.reconnect()}catch(e){}});
    peer.on('error',e=>{
      if(e.type==='unavailable-id'){try{sessionStorage.removeItem('iow2-code')}catch(_){}peer.destroy();peer=null;setTimeout(openPeer,300);return}
      if(e.type==='peer-unavailable')return;
      if(['network','server-error','socket-error','socket-closed'].includes(e.type)){
        lobbyNote('Cannot reach the connection service. Check this screen’s internet. Retrying…');
        clearTimeout(retry);retry=setTimeout(()=>{if(peer&&peer.disconnected&&!peer.destroyed)try{peer.reconnect()}catch(_){}},3000)}
    });
  }
  $('#phonesBtn').onclick=()=>{if(hasPeer){openPeer();GAME.startNight('phones')}};
  $('#wakeBtn').onclick=()=>GAME.startPlay();
  $('#lobbyBack').onclick=()=>{G.mode='local';G.phase='setup';GAME.show('setup')};
  NET.showLobby=()=>{
    $('#lobbyRound').textContent='Play with phones · '+GAME.roundLabel();
    $('#lobbyReport').innerHTML=`<b>Tonight:</b> ${GAME.esc(traitText(G.traits))}`+(GAME.catchupText()?`<br><span class="small">${GAME.esc(GAME.catchupText())}</span>`:'')+(G.round>1?`<br><span class="small">Scores: ${G.players.map(p=>GAME.esc(p.name)+' '+p.score).join(' · ')}</span>`:'');
    drawQRs(false);GAME.show('lobby');renderLobby();
  };
  function drawQRs(force){
    const nk=G.players.map(p=>p.name).join('|');
    if(!force&&qrCode===code&&qrN===nk)return;
    qrCode=code;qrN=nk;
    const box=$('#qrs');box.innerHTML='';
    G.players.forEach((p,i)=>{
      if(p.ai)return;
      const url=`${BASE}#${code}-${i+1}`;
      const card=document.createElement('div');card.className='qcard';
      card.innerHTML=`<p class="who" style="font-size:18px">${GAME.dot(p.color)}${GAME.esc(p.name)}</p><div class="qr"></div><p class="qstat" data-p="${i}">Waiting for phone</p><p class="qlink"></p>`;
      card.querySelector('.qlink').textContent=url;
      try{const q=qrcode(0,'M');q.addData(url);q.make();card.querySelector('.qr').innerHTML=q.createSvgTag({cellSize:4,margin:0,scalable:true})}
      catch(e){card.querySelector('.qr').hidden=true}
      box.append(card);
    });
    // anyone else can watch on their phone, react and vote on wild events
    const url=`${BASE}#${code}-a`,card=document.createElement('div');card.className='qcard aud';
    card.innerHTML=`<p class="who" style="font-size:18px">👀 Audience</p><div class="qr"></div><p class="qstat" id="audStat">Anyone can join</p><p class="qlink"></p>`;
    card.querySelector('.qlink').textContent=url;
    try{const q=qrcode(0,'M');q.addData(url);q.make();card.querySelector('.qr').innerHTML=q.createSvgTag({cellSize:4,margin:0,scalable:true})}catch(e){card.querySelector('.qr').hidden=true}
    box.append(card);renderLobby();
  }
  NET.audience=()=>{let n=0;for(const v of conns.values())if(v.aud)n++;return n};
  function renderLobby(){
    const on=new Set();for(const v of conns.values())if(v.p>=0)on.add(v.p);
    for(const el of document.querySelectorAll('.qstat[data-p]')){const i=+el.dataset.p,c=on.has(i);el.textContent=c?'Phone connected':'Waiting for phone';el.classList.toggle('on',c)}
    const a=NET.audience(),as=$('#audStat');if(as){as.textContent=a?`${a} watching`:'Anyone can join';as.classList.toggle('on',a>0)}
    if(!$('#lobby').hidden){const nk=G.players.map(p=>p.name).join('|');if(qrN!==nk)drawQRs(false)}
  }
  function onData(conn,d){
    if(!d||typeof d!=='object')return;
    const rec=conns.get(conn);if(!rec)return;
    if(d.t==='hi'&&d.aud){rec.aud=true;rec.id=Math.random().toString(36).slice(2,9);renderLobby();rec.last='';push(true);return}
    if(d.t==='hi'&&Number.isInteger(d.p)&&d.p>=0&&d.p<5){rec.p=d.p;if(d.n)GAME.setName(d.p,d.n);renderLobby();rec.last='';push(true);return}
    if(d.t==='vote'&&rec.aud){if(GAME.castVote(rec.id,d.id,+d.o))push(true);return}
    if(d.t==='react'&&rec.aud){const t=performance.now();if(t-(rec.lastReact||0)<900)return;rec.lastReact=t;GAME.spawnReaction(d.e,'#ffffff');return}
    if(rec.aud)return;
    if(d.t==='name'){if(GAME.setName(rec.p,d.n)){renderLobby();push(true)}return}
    if(d.t==='hunch'){if(GAME.answerHunch(rec.p,d.id,!!d.a))push(true);return}
    if(d.t==='act')take(rec.p,d.a);
    if(d.t==='guess')takeGuess(rec.p,d);
    if(d.t==='react'){const t=performance.now();if(t-(rec.lastReact||0)<600)return;rec.lastReact=t;
      const pl=G.players[rec.p];if(pl&&!pl.ai)GAME.spawnReaction(d.e,pl.color)}
    if(d.t==='host'&&rec.p===0&&G.mode==='phones')hostCmd(d.cmd);
  }
  // Player 1's phone runs the night, so nobody needs to touch the TV
  function hostCmd(cmd){
    if(cmd==='wake'&&G.phase==='lobby')GAME.startPlay();
    else if(cmd==='guess'&&G.phase==='over')GAME.startGuess();
    else if(cmd==='reveal'&&G.phase==='guess')GAME.doReveal();
    else if(cmd==='next'&&G.phase==='reveal'){if(G.round>=G.rounds)GAME.showFinal();else GAME.nextRound()}
    else if(cmd==='again'&&G.phase==='final')GAME.startNight('phones');
    push(true);
  }
  function take(pi,a){
    if(G.mode!=='phones'||!a||typeof a!=='object'||a.r!==G.roundId||typeof a.id!=='string'||seen.has(a.id))return;
    seen.add(a.id);
    if(!Number.isInteger(pi)||pi<0||pi>=G.players.length)return;
    if(!POWERS.some(P=>P.id===a.k))return;
    const res=GAME.usePower(a.k,clamp(+a.x||50,0,100),clamp(+a.y||50,0,100),pi,true);
    G.acks['p'+pi]={id:a.id,ok:res.ok?1:0,m:res.msg};push(true);
  }
  function takeGuess(pi,d){
    if(G.mode!=='phones'||G.phase!=='guess'||d.r!==G.roundId||!Number.isInteger(pi)||pi<0||pi>=G.players.length)return;
    if(!GAME.guessOptions(pi).some(f=>f.id===d.f))return;
    G.players[pi].guess=d.f;GAME.renderGuessWait();push(true);
    if(G.players.every(p=>p.ai||p.guess))setTimeout(()=>{if(G.phase==='guess')GAME.doReveal()},1200);
  }
  // Each phone gets its own view: its own secret fate only, until the reveal
  function state(view){
    const ph=G.phase,open=ph==='reveal'||ph==='final';
    const g={r:G.roundId,ph,round:G.round,rounds:G.rounds,n:G.players.length,tr:G.traits?traitText(G.traits):'',
      pl:G.players.map((p,i)=>[p.fate&&(open||i===view)?p.fate.id:'',p.tokens,p.score,p.guess?1:0,p.ai?1:0]),nm:G.players.map(p=>p.name),ack:view>=0?{['p'+view]:G.acks['p'+view]}:{}};
    const H=G.hunch;if(H&&!H.done&&ph==='play')g.hu={id:H.id,q:H.x.q,open:H.open?1:0,mine:H.ans[view]};
    if(H&&H.done&&ph==='play')g.hu={id:H.id,q:H.res?H.x.yes:H.x.no,open:0,done:1,ok:H.ans[view]===H.res?1:0};
    const V=G.vote;if(V&&ph==='play')g.vo={id:V.id,o:V.opts.map((o,i)=>[o.name,o.desc,V.counts[i]]),open:V.done?0:1,win:V.done?V.win:-1};
    if(ph==='final'&&G.titles)g.ti=G.titles;
    if(S&&(ph==='play'||ph==='over'))g.vm=viewModel();
    if(S&&S.over&&ph!=='lobby')g.out=S.over.id;
    if((ph==='reveal'||ph==='final')&&G.results)g.res=G.players.map((p,i)=>[p.guess||'',G.results[i].pts,G.results[i].fateTrue?1:0,G.results[i].guessOk?1:0]);
    return g;
  }
  function push(force){
    if(G.mode!=='phones'||!conns.size)return;
    for(const [c,v] of conns){if(v.p<0&&!v.aud)continue;
      const msg={t:'st',g:state(v.aud?-1:v.p),aud:v.aud?1:0},s=JSON.stringify(msg);
      if(!force&&s===v.last)continue;v.last=s;safeSend(c,msg)}
  }
  NET.push=push;
  setInterval(()=>push(false),125);
  setInterval(()=>{for(const v of conns.values())v.last=''},2000);
}else{
  // ===== PHONE CONTROLLER =====
  const code=ctrlMatch[1],aud=ctrlMatch[2]==='a',pi=aud?-1:+ctrlMatch[2]-1;
  let myName='';try{myName=localStorage.getItem('iow-name')||''}catch(e){}
  let nameSaved=false,hunchId='',voteId='',myVote=-1;
  let peer=null,conn=null,st=null,fateShown=false,cPending=null,myAct=null,lastRound='',retry=null,linked=false,missing=false,myGuess=null;
  let vmPrev=null,vmCur=null,vmAt=0;
  const ccv=$('#ccv'),cctx=ccv.getContext('2d');
  $('#cWho').innerHTML=aud?'👀 Audience':`${GAME.dot(PCOL[pi])}Player ${pi+1}`;
  if(aud){$('#cFate').hidden=true;$('#cPlay').hidden=true}
  $('#cNameIn').value=myName;
  $('#cNameShuffle').onclick=()=>{$('#cNameIn').value=GAME.godName()};
  $('#cNameSave').onclick=()=>{const n=GAME.cleanName($('#cNameIn').value);if(!n)return;myName=n;try{localStorage.setItem('iow-name',n)}catch(e){}nameSaved=true;safeSend(conn,{t:'name',n});renderCtrl()};
  for(const b of document.querySelectorAll('#cHunch .yesno button'))b.onclick=()=>{if(!st||!st.hu||!st.hu.open)return;safeSend(conn,{t:'hunch',id:st.hu.id,a:+b.dataset.a});
    for(const o of document.querySelectorAll('#cHunch .yesno button'))o.setAttribute('aria-pressed',o===b);$('#cHunchNote').textContent='Locked in. Watch the TV.'};
  GAME.show('ctrl');
  $('#cFate').onclick=()=>{fateShown=!fateShown;renderCtrl()};
  const cHint=(t,cls='')=>{const e=$('#cHint');e.textContent=t;e.className='hint'+(cls?' '+cls:'')};
  const setStatus=t=>{$('#cStatus').textContent=t};
  function sizeC(){const r=ccv.getBoundingClientRect(),w=Math.round(r.width*Math.min(2,devicePixelRatio||1));if(w>0&&ccv.width!==w){ccv.width=ccv.height=w}}
  new ResizeObserver(sizeC).observe(ccv);
  function later(ms){clearTimeout(retry);retry=setTimeout(link,ms)}
  function link(){
    if(!hasPeer){setStatus('This phone could not load the game. Check your internet and reload.');return}
    if(!peer||peer.destroyed){
      peer=new Peer(PEER_OPTS);
      peer.on('open',()=>link());
      peer.on('disconnected',()=>{if(!peer.destroyed)try{peer.reconnect()}catch(e){}});
      peer.on('error',e=>{
        if(e.type==='peer-unavailable'){missing=true;setStatus('Can’t find this island. Check the main screen is still open, or scan the code again.');later(3000);return}
        setStatus('Connection problem. Retrying…');later(3000);
      });
      return;
    }
    if(!peer.open){later(1500);return}
    if(conn&&conn.open)return;
    if(!missing)setStatus('Connecting to the island…');
    conn=peer.connect(idFor(code),{serialization:'json',reliable:true});
    conn.on('open',()=>{linked=true;missing=false;safeSend(conn,aud?{t:'hi',aud:1}:{t:'hi',p:pi,n:myName||undefined});if(myName)nameSaved=true;renderCtrl()});
    conn.on('data',d=>{
      if(!d||d.t!=='st'||!d.g)return;
      st=d.g;
      if(st.r!==lastRound){lastRound=st.r;fateShown=false;cPending=null;myAct=null;myGuess=null;vmPrev=vmCur=null;cHint('Pick a nudge, then tap the map.')}
      if(st.vm){vmPrev=vmCur;vmCur=st.vm;vmAt=performance.now()}
      renderCtrl();
    });
    conn.on('close',()=>{linked=false;setStatus('Lost the island. Reconnecting…');later(1500)});
    conn.on('error',()=>{linked=false;later(2000)});
  }
  const HOSTCMD={lobby:'wake',over:'guess',guess:'reveal',reveal:'next',final:'again'};
  $('#cHostBtn').onclick=()=>{if(st&&HOSTCMD[st.ph])safeSend(conn,{t:'host',cmd:HOSTCMD[st.ph]})};
  $('#cReact').innerHTML=GAME.REACTIONS.map(e=>`<button aria-label="Send ${e}">${e}</button>`).join('');
  let lastReact=0;
  for(const b of $('#cReact').children)b.onclick=()=>{const t=performance.now();if(t-lastReact<600)return;lastReact=t;safeSend(conn,{t:'react',e:b.textContent});b.animate([{transform:'scale(1.3)'},{transform:'scale(1)'}],{duration:250})};
  link();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!(conn&&conn.open))link()});
  const me=()=>st&&Array.isArray(st.pl)&&st.pl[pi]?st.pl[pi]:null;
  let lastPh='',lastPowersKey='';
  function renderCtrl(){
    const m=me(),ph=st?st.ph:'';
    let status;
    if(aud){status=!linked?'Connecting to the island…':ph==='play'?(st.vo&&st.vo.open?'Vote now!':'Watching. React with the buttons below; wild-event votes pop up here.'):ph==='lobby'||ph==='setup'||!ph?'You’re in the audience. Wait for the island to wake.':`What happened: ${OUTCOME[st.out]||''}`}
    else if(!linked)status=missing?'Can’t find this island. Check the main screen is still open, or scan the code again.':'Connecting to the island…';
    else if(!st||ph==='setup')status='Connected. Waiting for the main screen.';
    else if(!m)status=`This night has ${st.n} gods. Ask the host to add more players.`;
    else if(ph==='lobby')status=`Round ${st.round} of ${st.rounds}. Read your fate, keep it secret, and wait for the island to wake.`;
    else if(ph==='play')status='The island is awake. Nudge it your way.';
    else if(ph==='over')status=`What happened: ${OUTCOME[st.out]||''} Guessing comes next.`;
    else if(ph==='guess')status=`What happened: ${OUTCOME[st.out]||''}`;
    else if(ph==='reveal')status=`What happened: ${OUTCOME[st.out]||''}`;
    else if(ph==='final')status='The night is over.';
    setStatus(status);
    $('#cTok').innerHTML=m?`${ph==='play'||ph==='lobby'?m[1]+' power<br>':''}${m[2]} pts`:'';
    const nameOf=k=>st&&st.nm&&st.nm[k]?st.nm[k]:'Player '+(k+1);
    if(!aud&&st&&st.nm&&st.nm[pi])$('#cWho').innerHTML=`${GAME.dot(PCOL[pi])}${GAME.esc(st.nm[pi])}`;
    $('#cName').hidden=aud||!(linked&&m&&ph==='lobby'&&!nameSaved);
    // quick hunch
    const hu=st&&st.hu;$('#cHunch').hidden=aud||!(m&&hu&&(hu.open||hu.done));
    if(hu&&hu.id!==hunchId){hunchId=hu.id;for(const o of document.querySelectorAll('#cHunch .yesno button'))o.setAttribute('aria-pressed','false');$('#cHunchNote').textContent='Free to answer. +1 point if you are right.'}
    if(hu){$('#cHunchQ').textContent=(hu.done?'Hunch: ':'Quick hunch: ')+hu.q;for(const o of document.querySelectorAll('#cHunch .yesno button'))o.disabled=!hu.open;
      if(hu.done)$('#cHunchNote').textContent=hu.ok?'You called it: +1 point!':'Not this time.';else if(!hu.open)$('#cHunchNote').textContent=hu.mine==null?'Too late for this one.':'Locked in. Watch the TV.'}
    // audience vote
    const vo=st&&st.vo;$('#cVote').hidden=!(aud&&vo);
    if(aud&&vo){if(vo.id!==voteId){voteId=vo.id;myVote=-1}
      const box=$('#cVoteOpts');box.innerHTML='';vo.o.forEach(([n,dsc,cnt],i)=>{const b=document.createElement('button');b.innerHTML=`<b>${GAME.esc(n)}</b> · ${GAME.esc(dsc)} <span class="small">(${cnt})</span>`;
        b.setAttribute('aria-pressed',myVote===i||vo.win===i);b.disabled=!vo.open;b.onclick=()=>{myVote=i;safeSend(conn,{t:'vote',id:vo.id,o:i})};box.append(b)});
      $('#cVoteNote').textContent=vo.open?'Pick one. You can change your mind until the timer runs out.':vo.win>=0?`The audience chose ${vo.o[vo.win][0]}.`:''}
    $('#cReport').hidden=!(st&&st.tr&&ph==='lobby');if(st)$('#cReport').innerHTML=`<b>Tonight:</b> ${GAME.esc(st.tr)}`;
    const done=ph==='reveal'||ph==='final'||ph==='guess'||ph==='over';
    $('#cFateLabel').textContent=done?'Your fate was':'Your secret fate';
    $('#cFateText').textContent=!m||!m[0]?'—':fateShown||done?(FATE_TEXT[m[0]]||'?'):'Tap to show';
    $('#cPlay').hidden=!(ph==='play'||ph==='over');
    $('#cClock').textContent=st&&st.vm&&ph==='play'?`${GAME.fmt(st.vm.t/PACE)} until nightfall`:'';
    // guessing
    $('#cGuess').hidden=ph!=='guess'||!m;
    if(ph==='guess'&&m&&lastPh!=='guess'){
      const t=(pi+1)%st.n;$('#cGuessAsk').textContent=`What was ${nameOf(t)}’s fate?`;
      const box=$('#cGuessOpts');box.innerHTML='';
      for(const f of FATES){if(f.id===m[0])continue;const b=document.createElement('button');b.textContent=f.text;b.dataset.f=f.id;
        b.onclick=()=>{myGuess=f.id;safeSend(conn,{t:'guess',r:st.r,f:f.id});for(const o of box.children)o.setAttribute('aria-pressed',o===b)};box.append(b)}
    }
    // results
    const showRes=(ph==='reveal'||ph==='final')&&st.res&&m;
    $('#cResult').hidden=!showRes;
    if(showRes){const r=st.res[pi],t=(pi+1)%st.n,tf=st.pl[t]?st.pl[t][0]:'';
      $('#cResult').innerHTML=`<h2>${ph==='final'?'Final scores':'Round '+st.round+' of '+st.rounds}</h2>`+
        `<p>Your fate: ${r[2]?'<span class="yes">came true, +3</span>':'<span class="no">did not happen</span>'}</p>`+
        `<p>Your guess for ${GAME.esc(nameOf(t))}: ${r[0]?GAME.esc(FATE_TEXT[r[0]]):'none'} ${r[3]?'<span class="yes">correct, +1</span>':'<span class="no">wrong</span>'}</p>`+
        `<p class="small">Their fate was: ${GAME.esc(FATE_TEXT[tf]||'?')}</p>`+
        `<p><b>This round: ${r[1]} · Total: ${m[2]}</b></p>`+
        (ph==='final'?`<p>Scores: ${st.pl.map((p,i)=>GAME.esc(nameOf(i))+' '+p[2]).join(' · ')}</p>`+(st.ti?st.ti.map(([i,t,w])=>`<p><b>${GAME.esc(t)}</b>: ${GAME.esc(nameOf(i))} <span class="small">(${GAME.esc(w)})</span></p>`).join(''):''):'');}
    if(ph==='final'&&!showRes&&st.ti&&m){$('#cResult').hidden=false;$('#cResult').innerHTML='<h2>Final scores</h2>'+`<p>Scores: ${st.pl.map((p,i)=>GAME.esc(nameOf(i))+' '+p[2]).join(' · ')}</p>`+st.ti.map(([i,t,w])=>`<p><b>${GAME.esc(t)}</b>: ${GAME.esc(nameOf(i))} <span class="small">(${GAME.esc(w)})</span></p>`).join('')}
    lastPh=ph;
    // Player 1 runs the night from their phone
    const hostLabel={lobby:'Wake the island',over:'Guess the fates',guess:'Reveal the fates',reveal:st&&st.round>=st.rounds?'Final scores':'Next round',final:'New game night'}[ph];
    $('#cHost').hidden=!(pi===0&&linked&&hostLabel);if(hostLabel)$('#cHostBtn').textContent=hostLabel;
    $('#cReact').hidden=!(linked&&(m||aud)&&['play','over','guess','reveal'].includes(ph));
    if(aud){$('#cPlay').hidden=true;$('#cFate').hidden=true;return}
    // nudges
    const live=!!(linked&&m&&ph==='play'&&st.vm);
    const key=[live,m&&m[1],cPending,st&&st.vm&&st.vm.fl].join('|');
    if(key!==lastPowersKey){lastPowersKey=key;const box=$('#cPowers');box.innerHTML='';
      for(const P of POWERS){const b=document.createElement('button');b.className='power';
        b.disabled=!live||m[1]<P.cost||(P.id==='monsoon'&&st.vm.fl);
        b.setAttribute('aria-pressed',cPending===P.id);
        b.innerHTML=`<span class="top"><b>${P.name}</b><span class="cost">${P.cost}</span></span><small>${P.desc}</small>`;
        b.onclick=()=>{if(P.target==='none'){send(P.id,50,50);return}cPending=cPending===P.id?null:P.id;
          cHint(cPending?(P.target==='creature'?`Tap a creature on the map for ${P.name}.`:P.target==='land'?`Tap dry land on the map for ${P.name}.`:`Tap the map where the ${P.name} should blow.`):'Pick a nudge, then tap the map.');renderCtrl()};
        box.append(b)}}
    if(st&&st.ack&&myAct){const a=st.ack['p'+pi];if(a&&a.id===myAct){cHint(a.m,a.ok?'ok':'bad');myAct=null}}
  }
  function send(k,x,y){
    if(!conn||!conn.open||!st||st.ph!=='play'){cHint('Not connected to the island yet.','bad');return}
    myAct=Math.random().toString(36).slice(2,10);
    safeSend(conn,{t:'act',a:{r:st.r,id:myAct,k,x:r1(x),y:r1(y)}});
    cPending=null;cHint('Sent to the island…');renderCtrl();
  }
  ccv.addEventListener('pointerdown',e=>{
    if(!cPending||!st||st.ph!=='play'||!vmCur)return;
    const r=ccv.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*100,y=(e.clientY-r.top)/r.height*100;
    const P=POWERS.find(p=>p.id===cPending),sea=vmCur.sea||0;
    if(P.target==='creature'){
      let best=null;for(const c of vmCur.c||[]){const d=Math.hypot(c[1]-x,c[2]-y);if(d<12&&(!best||d<best.d))best={c,d}}
      if(!best){cHint('Tap closer to a creature.','bad');return}
      send(P.id,best.c[1],best.c[2]);
    }else if(P.target==='land'&&H(x,y)<=sea+0.05){cHint(P.id==='lure'?'Lures only grow on dry land.':'Fire needs dry ground.','bad')}
    else send(P.id,x,y);
  });
  // Smooth movement between the screen's updates
  function blended(now){
    if(!vmCur)return null;if(!vmPrev)return vmCur;
    const a=clamp((now-vmAt)/125,0,1),prev=new Map(vmPrev.c.map(c=>[c[6],c]));
    return{...vmCur,c:vmCur.c.map(c=>{const p=prev.get(c[6]);if(!p)return c;const o=c.slice();o[1]=p[1]+(c[1]-p[1])*a;o[2]=p[2]+(c[2]-p[2])*a;return o})};
  }
  function loop(now){
    if(!$('#cPlay').hidden&&ccv.width){const P=POWERS.find(p=>p.id===cPending);
      RENDER.draw(cctx,ccv.width,blended(now),{now,aimCreature:!!(P&&P.target==='creature')})}
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
