// 大廳 / AI / 連線 / 動畫
const $=id=>document.getElementById(id);
let mode='ai', selectedGame=GAMES[0], game=null, state=null, sel=null, history=[];
let boardCustomImg='';try{boardCustomImg=localStorage.getItem('boardCustomImg')||''}catch(e){}
let boardTheme='wood';try{const t=localStorage.getItem('boardTheme');boardTheme=(t==='iron'||(t==='custom'&&boardCustomImg))?t:'wood'}catch(e){} // v2.1.7 主題本機記憶（木紋/鐵製/自訂圖片）
// v2.1.9 連線棋盤同步：只有主機（爸爸手機）能改，iPad 跟隨主機、完全不顯示更改按鈕。
// 主題嵌在 state.themeSync 同步；圖片只在變更/加入時傳，iPad 快取後把伺服器那份圖片清掉（ack），
// 之後輪詢只帶 hash 不重傳圖片；新加入的 iPad 沒快取時用 req 請主機再傳一次。
let syncTheme=null,themeReqAt=0,themeStripAt=0,lastThemeReqHandled=0; // syncTheme 只存在本次連線，不寫入 iPad 本機設定
function imgHash(x){let h=0;for(let i=0;i<x.length;i+=97)h=(h*31+x.charCodeAt(i))>>>0;return x.length+'-'+h.toString(36)}
function isGuestOnline(){return mode==='online'&&!isHostClient}
function effTheme(){return isGuestOnline()&&syncTheme?syncTheme.theme:boardTheme}
function effImg(){return isGuestOnline()&&syncTheme?syncTheme.img:boardCustomImg}
function makeThemeSync(withImg){
 const t=isGuestOnline()&&syncTheme?syncTheme.theme:boardTheme;
 const img=t==='custom'?effImg():'';
 return{theme:t,img:withImg?img:'',hash:img?imgHash(img):'',v:Date.now()}}
let myId=null;try{myId=localStorage.getItem('boardPid')}catch(e){}
if(!myId)myId='p'+Math.random().toString(36).slice(2,10);
try{localStorage.setItem('boardPid',myId)}catch(e){} // iPad 私密模式儲存失敗也不能讓整頁死掉
let myIndex=-1, roomVersion=0, pollTimer=null, aiBusy=false, lastCapKey='', lastCheckKey='';
let activeStage=5,activeCup=null,cupMatch=false,casualMatch=false,
 aiGen=0, sending=false, undoPromptKey='', animLock=false, selectedDrop=null;
// v2.1.3 連線重玩同意：請求嵌在 state.rematch 同步給對方
let rematchOut=null, rematchBaseMeta='', rematchTimer=null, rematchModalKind='', rematchAskReqId='', rematchSeenReqId='';
let campaignProgress={};try{campaignProgress=JSON.parse(localStorage.getItem('boardCampaignV1')||'{}')}catch(e){campaignProgress={}}
try{activeCup=JSON.parse(localStorage.getItem('boardCupV1')||'null')}catch(e){activeCup=null}
if(activeCup&&!activeCup.bracket)activeCup=null; // 舊賽程格式作廢重開
// v2.0.0：舊挑戰盃若是已移除棋種（或綜合盃含已移除棋種）作廢重開，避免卡住
if(activeCup&&((activeCup.type!=='mixed'&&!GAMES.some(g=>g.id===activeCup.gameId))
 ||(activeCup.type==='mixed'&&(!activeCup.games||activeCup.games.some(id=>!GAMES.some(g=>g.id===id))))))activeCup=null;
function saveCampaign(){try{localStorage.setItem('boardCampaignV1',JSON.stringify(campaignProgress))}catch(e){}}
// v2.0.2：挑戰盃狀態同步主機（cup.json），Windows/iPad/重新整理看到同一棵樹枝圖；
// 本機 localStorage 為備份。updatedAt 較新者為準，退出盃賽以墓碑同步清除。
let cupServerSynced=false,cupUpdatedAt=0;
try{cupUpdatedAt=+localStorage.getItem('boardCupUpdatedAt')||0}catch(e){}
function saveCup(keepStamp){
 if(!keepStamp)cupUpdatedAt=Date.now();
 try{localStorage.setItem('boardCupUpdatedAt',String(cupUpdatedAt));
  if(activeCup)localStorage.setItem('boardCupV1',JSON.stringify(activeCup));
  else localStorage.removeItem('boardCupV1')}catch(e){}
 if(cupServerSynced)api('/api/cup',{cup:activeCup,updatedAt:cupUpdatedAt}).catch(()=>{})}
async function syncCupFromServer(){
 try{const r=await(await fetch('/api/cup')).json();
  if(r&&r.ok){
   if((r.updatedAt||0)>cupUpdatedAt){ // 主機較新：採用主機狀態（含其他裝置打的進度）
    cupUpdatedAt=r.updatedAt;activeCup=r.cup||null;
    if(activeCup){const v=validateCup(activeCup);activeCup=v}
    cupServerSynced=true;saveCup(true)}
   else{cupServerSynced=true;
    if(cupUpdatedAt>(r.updatedAt||0))api('/api/cup',{cup:activeCup,updatedAt:cupUpdatedAt}).catch(()=>{})}
  }else cupServerSynced=true;
 }catch(e){cupServerSynced=true} // 連不上主機就用本機狀態（單機不受影響）
}
// v2.0.1：盃賽進度驗證/修復，賽程異常不再卡住無法繼續
if(activeCup){const v=validateCup(activeCup);if(v!==activeCup){activeCup=v;saveCup(true)}}
syncCupFromServer(); // 開頁先與主機同步盃賽狀態
let roomNames=[],prevScoreMain=[null,null],recordedMatchId='',talliedMatchId='',recordsCache=[],isHostClient=false;
let sessionWins={};try{sessionWins=JSON.parse(localStorage.getItem('boardSessionWins')||'{}')}catch(e){sessionWins={}}
fetch('/api/info').then(r=>r.json()).then(info=>{isHostClient=!!info.isLocal;if(isHostClient)syncTheme=null}).catch(()=>{});
function escHtml(x){return String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function initMatchMeta(st){st.meta={id:Date.now()+'-'+Math.random().toString(36).slice(2,8),startedAt:Date.now(),moves:0};
 st.capturedBy=[[],[]];return st}

function beep(f,d){try{if(localStorage.getItem('casinoMute')==='1')return;const ctx=beep.ctx||(beep.ctx=new(window.AudioContext||window.webkitAudioContext)());if(ctx.state==='suspended')ctx.resume();
 const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;g.gain.setValueAtTime(.18,ctx.currentTime);
 g.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+(d||.15));o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+(d||.15))}catch(e){}}
const __turnCueState={};
// v2.5.3 iPad Safari：第一次觸控先解鎖音效，之後輪到我叮咚才響得出來
document.addEventListener('pointerdown',function __audioUnlock(){try{const ctx=beep.ctx||(beep.ctx=new(window.AudioContext||window.webkitAudioContext)());if(ctx.state==='suspended')ctx.resume()}catch(e){}},{passive:true});
window.__turnCue=function(parentId,mine,key){
 const parent=document.getElementById(parentId);if(!parent)return;
 let badge=parent.querySelector(':scope > .turnBadge');
 if(mine){
  if(!badge){badge=document.createElement('div');badge.className='turnBadge';badge.textContent='輪到我';parent.appendChild(badge)}
  if(__turnCueState[key]!==true){beep(1046,.18);setTimeout(()=>beep(784,.3),190)}
 }else if(badge)badge.remove();
 __turnCueState[key]=!!mine;
};
window.__turnCueReset=function(){Object.keys(__turnCueState).forEach(k=>delete __turnCueState[k])};
function modal(text,okText,cancelText){return new Promise(res=>{$('modalText').innerHTML=text;
 $('modalOk').textContent=okText||'知道了';$('modalCancel').classList.toggle('hidden',!cancelText);
 if(cancelText)$('modalCancel').textContent=cancelText;$('modal').classList.add('on');
 $('modalOk').onclick=()=>{$('modal').classList.remove('on');res(true)};
 $('modalCancel').onclick=()=>{$('modal').classList.remove('on');res(false)}})}
window.__showModal=(t)=>modal(t);

// ---------- AI ----------
// 強度梯度：簡單=隨機常失誤；普通=2層搜尋（自己一步+對手回應）不隨機送子；
// 困難=迭代加深3-6層 alpha-beta + 時間上限。連線類另有必擋威脅戰術層。
function evalState(g,st,p){if(st.winner!==null&&st.winner!==undefined){if(st.winner===p)return 1000000;if(st.winner===-1)return 0;return -1000000}
 try{return g.score(st,p)}catch(e){return 0}}
function legalMoves(g,st,p){let ms=[];try{ms=g.moves(st,p)||[]}catch(e){return[]}
 if(g.id!=='go')return ms;
 return ms.filter(m=>{try{const r=g.apply(CL(st),CL(m));return !r.invalid}catch(e){return false}})}
// 盲吃修正：吃到對方暗棋時以期望值計分，AI 不透視
function blindAdjust(g,st,r,p){
 if(!r.captured)return 0;let adj=0;
 for(const c of r.captured){const pc=c.piece;
  if(pc&&pc.hidden&&pc.p!==undefined&&pc.p!==p&&(g.id==='junqi'))adj+=(34-(pc.v||10)); // 實際比期望大=高估，扣回
  if(pc&&pc.hidden&&g.id==='banqi')adj+=0} // banqi score 已用期望值
 return adj}
function childOf(g,st,m,p){
 const r=g.apply(CL(st),CL(m));
 if(r.invalid)return null;
 // 暗棋翻棋：AI 不知道會翻出什麼，以翻棋前評估計分，不透視結果
 const isFlip=g.id==='banqi'&&m.flip!==undefined;
 let s=isFlip?evalState(g,st,p):evalState(g,r.state,p)+blindAdjust(g,st,r,p);
 // 軍棋盲吃：未亮旗前 AI 不知道哪格是軍旗，搜尋中奪旗只算賭博期望值，不透視衝旗/守旗
 if(g.id==='junqi'&&r.captured&&r.captured.some(c=>c.piece&&c.piece.t==='軍旗')
   &&!(st.extra&&st.extra.flagSeen&&st.extra.flagSeen[1-p]))
  s=evalState(g,st,p)+(st.turn===p?220:-220);
 if(r.captured&&r.captured.length)s+=8; // 吃子主動性微加權
 if(g.id==='xiangqi'){ // 將軍加分；重複局面懲罰走出重複步的一方，AI 不來回走同一手
  if(r.state.check===1-p)s+=25;else if(r.state.check===p)s-=25;
  if(r.state.repCount>=2&&(r.state.winner===null||r.state.winner===undefined))
   s+=(st.turn===p?-35:35)}
 return{m,st:r.state,s,cap:r.captured?r.captured.length:0,flip:isFlip}}
const CONNECT_IDS=['gomoku','connect6','connect4'];
// 連線類必擋威脅：自己能贏先贏；對手下一步能贏必擋；對手能做出活四/雙威脅必擋其關鍵點
function tacticalMove(g,st,p,ms){
 if(!CONNECT_IDS.includes(g.id))return null;
 const mine=ms.map(m=>childOf(g,st,m,p)).filter(Boolean);
 const win=mine.find(c=>c.st.winner===p);if(win)return win.m;
 const opp=1-p;
 const oppMoves=legalMoves(g,st,opp);
 const oppState=CL(st);oppState.turn=opp;
 const oppChildren=oppMoves.map(m=>{const r=g.apply(CL(oppState),CL(m));return{m,st:r.state,s:evalState(g,r.state,opp)}}).filter(c=>c.st);
 // 對手立即獲勝點 -> 擋（連四子擋同欄落點相同）
 for(const oc of oppChildren){if(oc.st.winner===opp){
   const block=mine.find(c=>c.m.to===oc.m.to);if(block)return block.m}}
 // 自己做出活四/不可擋威脅（評估達活四級）先走
 const sorted=[...mine].sort((a,b)=>b.s-a.s);
 if(sorted.length&&sorted[0].s>=60000)return sorted[0].m;
 // 對手下一步能做出活四級威脅（活三->活四、雙三成形）-> 擋其落點；多個威脅點選評估最高者擋
 const threats=oppChildren.filter(c=>c.s>=60000).sort((a,b)=>b.s-a.s);
 for(const t of threats){const block=mine.find(c=>c.m.to===t.m.to);if(block)return block.m}
 // 對手活三級威脅（能做出沖四/活三雙威脅）普通以上也要擋關鍵點
 const threats2=oppChildren.filter(c=>c.s>=8500).sort((a,b)=>b.s-a.s);
 // 但若自己有同級以上進攻威脅，優先進攻反制
 if(threats2.length&&!(sorted.length&&sorted[0].s>=8500)){
  for(const t of threats2){const block=mine.find(c=>c.m.to===t.m.to);if(block)return block.m}}
 return null}
function aiParams(diff){
 if(typeof diff==='number')return stageParams(diff);
 if(diff&&typeof diff==='object')return diff;
 return stageParams(diff==='easy'?2:diff==='hard'?8:5)}
function branchCap(g,diff,depthLeft){
 const prm=aiParams(diff);
 const small=['connect4','mancala','reversi','morris','fox'].includes(g.id);
 const base=depthLeft<=1?16:(small?11:15);
 return Math.max(6,Math.round(base*prm.branch))}
function searchDepth(g,diff){
 const prm=aiParams(diff);
 const small=['connect4','mancala','reversi','morris'].includes(g.id);
 if(['go','amazons','banqi','halma','jungle','junqi'].includes(g.id))return Math.min(prm.depth,prm.depth>=4?4:3); // v2.9.14 七段起圍棋/暗棋搜尋加深，時間上限防卡
 return small?Math.min(prm.depth+2,8):prm.depth}
function aiChoose(g,st,p,diff){
 let ms=legalMoves(g,st,p);if(!ms.length)return null;
 if(ms.length===1)return ms[0];
 if(ms[0].dice)return ms[0]; // 擲骰無選擇；飛行棋選棋在擲骰後
 const prm=aiParams(diff);
 if(prm.mistake>0&&Math.random()<prm.mistake){
  if(prm.mistake>=.6&&Math.random()<.8)return ms[Math.floor(Math.random()*ms.length)];
  const scored=ms.map(m=>childOf(g,st,m,p)).filter(Boolean).sort((a,b)=>b.s-a.s);
  if(!scored.length)return ms[0];
  // 常失誤：從中段隨機挑，偶爾漏擋威脅
  const lo=Math.floor(scored.length*0.35),hi=Math.max(lo+1,Math.floor(scored.length*0.85));
  return scored[lo+Math.floor(Math.random()*(hi-lo))].m;
 }
 // 第四段以上：先戰術必擋（五子棋活三以上絕不漏）；大師幾乎不失誤
 if(prm.tactical){const tac=tacticalMove(g,st,p,ms);if(tac)return tac}
 const deadline=Date.now()+prm.timeMs;
 let nodes=0,aborted=false;
 function negamax(state,depth,alpha,beta){
  if(state.winner!==null&&state.winner!==undefined)return evalState(g,state,p)+(state.winner===p?depth*1000:state.winner===-1?0:-depth*1000);
  if(depth===0)return evalState(g,state,p);
  if((++nodes&511)===0&&Date.now()>deadline){aborted=true;throw 'timeout'}
  const turn=state.turn;
  let moves=legalMoves(g,state,turn);
  if(!moves.length)return evalState(g,state,p)+(turn===p?-500000:500000);
  if(moves[0].dice)return evalState(g,state,p); // 擲骰節點以期望評估停
  let children=moves.map(m=>childOf(g,state,turn===p?m:m,p)).filter(Boolean);
  // childOf 以 p 視角評分排序：輪到 p 取大、輪到對手取小（對手最佳回應）
  children.sort((a,b)=>turn===p?b.s-a.s:a.s-b.s);
  children=children.slice(0,branchCap(g,diff,depth));
  // 翻棋節點不往下搜尋（翻出什麼未知），以目前評估為期望值
  const valOf=c=>c.flip?evalState(g,state,p):negamax(c.st,depth-1,alpha,beta);
  if(turn===p){let best=-Infinity;
   for(const c of children){best=Math.max(best,valOf(c));alpha=Math.max(alpha,best);if(alpha>=beta)break}
   return best}
  let best=Infinity;
  for(const c of children){best=Math.min(best,valOf(c));beta=Math.min(beta,best);if(alpha>=beta)break}
  return best}
 // 根節點：逐著搜尋，迭代加深保留已完成深度的最佳著
 const rootChildren=ms.map(m=>childOf(g,st,m,p)).filter(Boolean).sort((a,b)=>b.s-a.s);
 if(!rootChildren.length)return ms[0];
 let bestMove=rootChildren[0].m;
 const maxDepth=searchDepth(g,diff);
 for(let depth=1;depth<=maxDepth;depth++){
  aborted=false;
  const cand=rootChildren.slice(0,depth===1?rootChildren.length:branchCap(g,diff,depth)+6);
  let curBest=null,curVal=-Infinity,alpha=-Infinity;
  try{
   for(const c of cand){
    const v=(depth===1||c.flip)?c.s:negamax(c.st,depth-1,alpha,Infinity);
    const tie=Math.random()*prm.tie; // 高段位幾乎不隨機，大師為0
    if(v+tie>curVal){curVal=v+tie;curBest=c.m}
    alpha=Math.max(alpha,v);
    if(Date.now()>deadline)throw 'timeout';
   }
  }catch(e){break} // 超時保留上一深度結果
  if(curBest)bestMove=curBest;
  if(Date.now()>deadline)break;
  // 已找到必勝著提前結束
  if(curVal>900000)break;
 }
 return bestMove;
}

// ---------- 大廳 ----------
function renderLobby(){
 $('gameGrid').innerHTML=GAMES.map(g=>{const c=campaignOf(campaignProgress,g.id);
  const rank=c.masterCleared?'👑 大師通關':'目前 '+stageName(c.unlocked);
  return `<button class="btn gcard gcard-${g.id} ${g===selectedGame?'sel':''}" data-id="${g.id}">
  <span class="ic">${g.icon}</span><b>${g.name}</b><small>${g.desc}</small>
  <span class="rankLine">🏯 ${rank}・⭐${totalStars(campaignProgress,g.id)}/30</span></button>`}).join('');
 const sc=campaignOf(campaignProgress,selectedGame.id);
 const cs=$('campaignSummary');if(cs)cs.textContent=selectedGame.icon+' '+selectedGame.name+'：'+(sc.masterCleared?'👑 大師通關':'目前 '+stageName(sc.unlocked))+'・⭐'+totalStars(campaignProgress,selectedGame.id)+'/30';
 document.querySelectorAll('#gameGrid .gcard').forEach(el=>el.onclick=()=>{const g=GAMES.find(x=>x.id===el.dataset.id);if(!g)return;selectedGame=g;beep(660,.06);renderLobby();
  if(mode==='online'&&myIndex>=0)apiAction('select',{gameId:selectedGame.id})});
}
$('modeAI').onclick=()=>{mode='ai';$('modeAI').classList.add('on');$('modeOnline').classList.remove('on');$('onlinePanel').classList.add('hidden')};
$('modeOnline').onclick=async()=>{mode='online';$('modeOnline').classList.add('on');$('modeAI').classList.remove('on');$('onlinePanel').classList.remove('hidden');
 try{const info=await(await fetch('/api/info')).json();isHostClient=!!info.isLocal;if(isHostClient)syncTheme=null;
  $('qrBox').classList.remove('hidden');
  $('joinUrl').textContent=info.ip==='127.0.0.1'?'⚠ 主機沒偵測到區域網路，請確認電腦已連 Wi-Fi/網路線':info.joinURL.replace('?join=1','');
  try{const qr=qrcode(0,'M');qr.addData(info.joinURL);qr.make();
   $('qr').innerHTML=qr.createSvgTag({cellSize:5,margin:8,scalable:true});
  }catch(e2){$('qr').textContent='QR 產生失敗，請手動輸入下方網址'}
 }catch(e){$('lobbyMsg').textContent='連不上主機伺服器（單機 VS AI 不受影響）'}
 startPoll();tryJoin()}; // v2.1.4 按雙人連線就自動加入，不用再按一次加入房間
// v2.1.4 加入自動重試：房間有舊玩家（上次連線殘留）或一時連不上時，
// 以前只試一次就停在「加入失敗」永遠進不去；現在每2秒自動重試到加入為止
let joining=false,lastJoinTry=0;
async function tryJoin(){
 if(mode!=='online'||myIndex>=0||joining)return myIndex>=0;
 if(Date.now()-lastJoinTry<1500)return false;
 joining=true;lastJoinTry=Date.now();
 try{const r=await api('/api/join',{playerId:myId,name:$('playerName').value||'玩家'});
  if(r&&r.ok){myIndex=r.index;applyRoom(r.room);
   $('lobbyMsg').textContent='✅ 已加入，你是玩家'+(myIndex+1)+(roomNames.length<2?'，等對方掃 QR 加入…':'，兩人都加入了！');
   return true}
  $('lobbyMsg').textContent='⏳ 加入中…'+((r&&r.error)?'（'+r.error+'，自動重試）':'（連不上主機，自動重試）');
  return false;
 }finally{joining=false}}
$('joinBtn').onclick=()=>{lastJoinTry=0;tryJoin()};
async function api(path,body){try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});return await r.json()}catch(e){return null}}
async function apiAction(a,extra){const r=await api('/api/action?a='+a,Object.assign({playerId:myId,version:roomVersion},extra||{}));
 if(r&&r.room)applyRoom(r.room);if(r&&!r.ok&&r.error)$('status').textContent=r.error;return r}
function startPoll(){if(pollTimer)return;pollTimer=setInterval(async()=>{
 if(mode!=='online')return;
 if(myIndex<0){tryJoin();return} // 還沒加入就持續自動重試，不卡在加入失敗
 try{const r=await api('/api/state',{playerId:myId});if(r&&r.ok)applyRoom(r.room)}catch(e){}},700)}
// v2.1.5 內容比對（鍵序無關）：自己送出的 state 被伺服器回傳/輪詢回來時，
// 內容相同就不要重套用，否則主機吃子動畫會重播一次（看起來像移動/吃子做兩次）
function canonState(o){
 if(o===null||typeof o!=='object')return JSON.stringify(o);
 if(Array.isArray(o))return '['+o.map(canonState).join(',')+']';
 return '{'+Object.keys(o).sort().map(k=>JSON.stringify(k)+':'+canonState(o[k])).join(',')+'}'}
function applyRoom(room){if(!room)return;roomVersion=room.version;
 roomNames=room.players.map(p=>p.name);
 const names=room.players.map((p,i)=>`玩家${i+1}：${p.name}${p.id===myId?'（你）':''}`).join('　');
 $('playersInfo').textContent=room.players.length?names+'　'+(room.notice||''):'尚未加入房間';
 const me=room.players.findIndex(p=>p.id===myId);if(me>=0)myIndex=me;
 if(room.gameId){const g=GAMES.find(x=>x.id===room.gameId);if(g&&g!==selectedGame){selectedGame=g;renderLobby()}}
 const guestBusy=window.__isGuest&&['casinoScreen','mariScreen','slotScreen','pokerScreen','mahjongScreen','arenaScreen','campaignScreen','cupScreen','recordsScreen'].some(id=>{const e=$(id);return e&&!e.classList.contains('hidden')});
 if(mode==='online'&&me>=0&&room.state&&guestBusy){
   // iPad 正在賭城/小瑪莉等單機桌：不要被連線輪詢拉走，走到雙人連線櫃檯才進棋局
   if(window.__casinoToast&&applyRoom._notified!==room.version){applyRoom._notified=room.version;
     window.__casinoToast('<div class="settleLabel">♟ 爸爸開好棋局了</div><div class="settleFormula">走到「雙人連線」櫃檯就能對戰，先玩完這桌沒關係</div>',4200)}
 }
 if(mode==='online'&&me>=0&&room.state&&!guestBusy){
   try{handleThemeSync(room.state)}catch(e){} // 棋盤同步出錯不能拖垮連線
   if(!game||game.id!==room.gameId||!state||canonState(state)!==canonState(room.state)){
     game=GAMES.find(x=>x.id===room.gameId);state=room.state;sel=null;showGame();renderBoard();
     if(state.capFx&&state.capFx.key!==lastCapKey){lastCapKey=state.capFx.key;playCapture(state.capFx)}
   }
 }
 if(mode==='online'&&!room.state&&game&&!$('gameScreen').classList.contains('hidden')){
   backLobby();$('lobbyMsg').textContent='已回到大廳（對方回大廳/選了新遊戲/離開）';
 }
 if(room.undoReq&&room.undoReq!==myId&&game){
   const uk=room.undoReq+'@'+room.version;
   if(uk!==undoPromptKey&&!$('modal').classList.contains('on')&&!rematchModalKind){
     undoPromptKey=uk;
     modal('對方請求悔棋，同意嗎？','同意悔棋','拒絕').then(ok=>apiAction(ok?'undoAccept':'undoReject'));
   }
 }
 try{handleRematch(room)}catch(e){} // 重玩同意出錯也不能拖垮連線同步
 if(mode==='online'&&me>=0&&!$('lobby').classList.contains('hidden'))
  $('lobbyMsg').textContent=room.players.length>=2?'✅ 兩人都加入了，按「開始比賽」':'⏳ 你已加入（玩家'+(me+1)+'），等對方掃 QR 加入…';
}
$('startBtn').onclick=async()=>{
 if(mode==='ai'){openCampaign();return}
 game=selectedGame;history=[];sel=null;aiGen++;aiBusy=false;cupMatch=false;
  if(myIndex<0){lastJoinTry=0;await tryJoin()}
  if(myIndex<0){$('lobbyMsg').textContent='⏳ 加入中，加入後再按一次開始比賽';return}
  const st=initMatchMeta(game.init());st.themeSync=makeThemeSync(true);const r=await apiAction('start',{gameId:game.id,state:st});
  if(r&&r.ok){state=st;showGame();renderBoard()}
  else $('lobbyMsg').textContent='開局失敗，請確認兩人都已加入';
 };
function setCasual(v){casualMatch=!!v}
let chessAiOpp=null; /* v2.7.0 棋類隨機抓50位AI其中一位對打 */
function drawChessOpp(){chessAiOpp=(window.__drawAiOpponents?window.__drawAiOpponents(1)[0]:null)||null}
function startAIGame(stage){
 history=[];sel=null;aiGen++;aiBusy=false;activeStage=stage;drawChessOpp();
 state=initMatchMeta(game.init());showGame();renderBoard();maybeAI()}
function openCampaign(){
 if(window.__hideCasino)window.__hideCasino();
 game=selectedGame;
 $('lobby').classList.add('hidden');$('gameScreen').classList.add('hidden');
 $('recordsScreen').classList.add('hidden');$('cupScreen').classList.add('hidden');
 $('campaignScreen').classList.remove('hidden');
 renderCampaign()}
function renderCampaign(){
 const c=campaignOf(campaignProgress,game.id);
 $('campaignTitle').textContent=game.icon+' '+game.name+'・闖關地圖';
 $('rankBadge').textContent=c.masterCleared?'👑 大師徽章・已通關':'🏯 目前段位：'+stageName(c.unlocked)+'（'+STAGE_TITLES[c.unlocked-1]+'）';
 $('stagePath').innerHTML=STAGE_NAMES.map((name,i)=>{
  const stage=i+1,locked=stage>c.unlocked,stars=c.stars[stage]||0;
  const icon=stage===10?'👑':locked?'🔒':stars?'🏅':'⚔️';
  const desc=stage===1?'最弱AI・常失誤':stage===5?'約普通強度':stage===9?'九段魔王':stage===10?'大師・最難・幾乎不失誤':'AI強度提升';
  return `<button class="btn stageNode ${locked?'locked':''} ${stage===c.unlocked&&!c.masterCleared?'current':''} ${stage===10?'master':''}" data-stage="${stage}" ${locked?'disabled':''}>
   <span class="stIcon">${icon}</span><span class="stName">${name}</span>
   <small>${STAGE_TITLES[i]}・${desc}</small>
   <span class="stStars">${'★'.repeat(stars)}${'☆'.repeat(3-stars)}</span></button>`}).join('');
 document.querySelectorAll('.stageNode').forEach(el=>el.onclick=()=>{
  cupMatch=false;casualMatch=false;startAIGame(+el.dataset.stage)})}
$('campaignBackBtn').onclick=backLobby;
function showGame(){if(window.__hideCasino)window.__hideCasino();$('lobby').classList.add('hidden');$('recordsScreen').classList.add('hidden');$('gameScreen').classList.remove('hidden');
 $('gameTitle').textContent=game.icon+' '+game.name;
 const sel2=$('difficulty2');const unlocked=campaignOf(campaignProgress,game.id).unlocked;
 sel2.innerHTML=STAGE_NAMES.map((n,i)=>`<option value="${i+1}" ${i+1>unlocked&&!cupMatch&&!casualMatch?'disabled':''}>${n}${i+1>unlocked&&!casualMatch?' 🔒':''}</option>`).join(''); // v2.9.14 休閒桌約七段，不受段位解鎖限制
 sel2.value=String(activeStage);sel2.disabled=(mode!=='ai')}
function backLobby(){aiGen++;aiBusy=false;if(typeof clearRematchLocal==='function')clearRematchLocal();const mj=$('mahjongScreen');if(mj)mj.classList.add('hidden');if(window.__closePoker)window.__closePoker();$('gameScreen').classList.add('hidden');$('recordsScreen').classList.add('hidden');$('campaignScreen').classList.add('hidden');$('cupScreen').classList.add('hidden');game=null;state=null;renderLobby();
 // v2.3.0 回賭城站在剛才那桌旁；連線模式回舊大廳（等對方/再開局）
 if(window.__isGuest){mode='online';$('modeOnline').classList.add('on');$('modeAI').classList.remove('on');startPoll();tryJoin()}
 if(window.__showCasino)window.__showCasino(window.__casinoReturnTable?window.__casinoReturnTable():null);
 else $('lobby').classList.remove('hidden')}

// v2.1.8 返回鍵/回大廳確認：遊戲中按手機上一頁或「回大廳」都先問，防誤按退出對局
let backConfirmOpen=false;
function askBackToLobby(){
 if(backConfirmOpen)return; // 已開著不疊第二個
 backConfirmOpen=true;
 modal('<b style="font-size:26px">是否回到大廳？</b><br><br>回到大廳後這一局就結束了。','🚪 回大廳','🎮 繼續玩').then(async ok=>{
  backConfirmOpen=false;
  if(!ok)return; // 繼續玩：什麼都不動
  const pk=$('pokerScreen');
  if(pk&&!pk.classList.contains('hidden')){if(window.__closePoker)window.__closePoker();backLobby();return}
  const mj=$('mahjongScreen');
  if(mj&&!mj.classList.contains('hidden')){ // 麻將一輪制：未打滿4局提早離開扣款（mjLeaveRequest 內含警告確認）
   if(window.__mjLeaveRequest){window.__mjLeaveRequest();return}
   if(window.__closeMahjong)window.__closeMahjong();backLobby();return}
  if(mode==='online')await apiAction('lobby'); // 連線：通知主機離開這一局，對方畫面同步回大廳
  backLobby();
 });
}
window.__askBackToLobby=askBackToLobby;
// 原生殼按上一頁時呼叫：回 'handled' 表示已處理不要退出；大廳回 'exit' 正常退出 App
window.__boardBack=function(){
 const m=$('modal');
 if(m&&m.classList.contains('on')){ // 視窗開著再按上一頁=關視窗留在遊戲（回大廳確認=繼續玩）
  const cancel=$('modalCancel');
  if(cancel&&!cancel.classList.contains('hidden'))cancel.click();else $('modalOk').click();
  return 'handled'}
 const vis=id=>{const el=$(id);return el&&!el.classList.contains('hidden')};
 if(vis('slotScreen')||vis('mariScreen')){const b=$(vis('slotScreen')?'slotBack':'mariBack');
  if(b&&!b.disabled)b.click();return 'handled'}
 if(vis('gameScreen')||vis('mahjongScreen')||vis('pokerScreen')){askBackToLobby();return 'handled'}
 if(vis('campaignScreen')||vis('cupScreen')||vis('recordsScreen')){backLobby();return 'handled'}
 return 'exit'; // 大廳：正常退出，不困住使用者
};


// ---------- 棋盤 ----------
function myTurn(){if(animLock)return false;if(!state||state.winner!==null&&state.winner!==undefined)return false;
 if(mode==='ai')return state.turn===0&&!aiBusy;
 return state.turn===myIndex&&!sending}
function currentMoves(){if(!game||!state)return[];return legalMoves(game,state,state.turn)}
let checkPopTimer=null;
function showCheckPop(big,sub,cls){const el=$('checkPop');if(!el)return;
 el.className='on '+(cls||'');el.querySelector('.big').textContent=big;el.querySelector('.sub2').textContent=sub;
 el.onclick=()=>{el.className='';if(checkPopTimer)clearTimeout(checkPopTimer)};
 if(checkPopTimer)clearTimeout(checkPopTimer);
 checkPopTimer=setTimeout(()=>{el.className=''},1600)}
function renderBoard(){
 if(!game||!state)return;
 const board=$('board');const themed=(game.id==='xiangqi'||game.id==='banqi');
 const et=effTheme(),ei=effImg(),guest=isGuestOnline();
 board.className=game.theme+(game.lineBoard?' lineboard':'')+((game.id==='xiangqi'||game.id==='janggi')?' xq':'')+(game.id==='xiangqi'?' xqboard':game.id==='banqi'?' banqiboard':'')+(themed&&et==='iron'?' iron':themed&&et==='custom'&&ei?' custom':'');
 if(themed&&et==='custom'&&ei)board.style.setProperty('--boardImg','url("'+ei+'")');
 const tr=$('themeRow');if(tr){tr.classList.toggle('hidden',!themed||guest); // iPad 連線時完全不顯示更改棋盤/圖片按鈕
  $('themeWood').classList.toggle('on',et==='wood');$('themeIron').classList.toggle('on',et==='iron');$('themeCustom').classList.toggle('on',et==='custom');
  $('customRow').classList.toggle('hidden',guest||!(themed&&et==='custom'&&ei));
  const tm=$('themeMsg');if(tm)tm.classList.toggle('hidden',guest)}
 $('boardWrap').style.setProperty('--ar',game.cols/game.rows);
 board.style.gridTemplateColumns=`repeat(${game.cols},1fr)`;
 const ms=myTurn()?currentMoves():[];
 const hl=new Set(),selFrom=new Set();
 ms.forEach(m=>{if(sel!==null&&m.from===sel)hl.add(m.to);
  if(m.flip!==undefined)hl.add(m.flip);if(m.remove!==undefined)hl.add(m.remove);
  if(m.arrow!==undefined)hl.add(m.arrow);if(m.pit!==undefined)hl.add(m.pit);if(m.pawn!==undefined&&m.from>=0)hl.add(m.from);
  if(sel===null&&m.from===undefined&&m.to!==undefined)hl.add(m.to)});
 const viewer=mode==='ai'?0:myIndex;
 const order=game.displayOrder||state.b.map((_,i)=>i);
 board.innerHTML=order.map(i=>{const c=state.b[i];
  const r=Math.floor(i/game.cols),cc=i%game.cols;
  const cls=['cell'];if(game.theme==='check'&&(r+cc)%2)cls.push('dark');if(hl.has(i))cls.push('hl');if(sel===i)cls.push('sel');
  if(state.last&&state.last.includes(i))cls.push('last');
  if(game.lineBoard){if(cc===0)cls.push('edgeL');if(cc===game.cols-1)cls.push('edgeR');
   if(r===0)cls.push('edgeT');if(r===game.rows-1)cls.push('edgeB');
   // 九宮斜線只畫四角交叉點到中心的一段（v2.0.1，不凸出九宮外）
   if(game.id==='xiangqi'||game.id==='janggi'){
    // 九宮斜線：四角交叉點連到九宮中心（中心格畫完整X）
    if((r===0||r===7)&&cc===3)cls.push('diagBR');
    else if((r===0||r===7)&&cc===5)cls.push('diagBL');
    else if((r===2||r===9)&&cc===3)cls.push('diagTR');
    else if((r===2||r===9)&&cc===5)cls.push('diagTL');
    else if((r===1||r===8)&&cc===4)cls.push('diagX');
    // 河界：中間直線在河界斷開，只剩兩邊線連通
    if(cc>0&&cc<8&&r===4)cls.push('riverTop');
    if(cc>0&&cc<8&&r===5)cls.push('riverBottom');
    // 炮位/兵位標記
    if(game.id==='xiangqi'&&(((r===2||r===7)&&(cc===1||cc===7))||((r===3||r===6)&&cc%2===0)))
     cls.push('posMark'+(cc===0?'L':cc===8?'R':''))}
   if(game.id==='xiangqi'&&state.check!==null&&state.check!==undefined&&c&&c.t==='將'&&c.p===state.check)
    cls.push('checkAlert')}
  if(game.cellClass){try{const extra=game.cellClass(c,i,state,viewer);if(extra)cls.push(extra)}catch(e){}}
  let inner='';try{inner=game.cell(c,i,state,viewer)}catch(e){inner=c?c.g||'●':''}
  return `<div class="${cls.join(' ')}" data-i="${i}">${inner}</div>`}).join('')
  +(game.river?'<div class="riverOverlay"><span>楚河</span><span>漢界</span></div>':'')
  +(game.id==='xiangqi'?'<div class="coordRow coordTop">'+[1,2,3,4,5,6,7,8,9].map(n=>'<span>'+n+'</span>').join('')+'</div><div class="coordRow coordBottom">'+'九八七六五四三二一'.split('').map(n=>'<span>'+n+'</span>').join('')+'</div>':'');
 board.style.position='relative';
 board.querySelectorAll('.cell').forEach(el=>el.onclick=()=>onCell(+el.dataset.i));
 // 動作按鈕（擲骰/停一手）
 const acts=[];
 if(myTurn()){const ms2=currentMoves();
  if(ms2.some(m=>m.dice))acts.push(`<button class="btn primary" id="diceBtn" style="min-height:64px;font-size:22px">🎲 擲骰子${state.extra&&state.extra.dice?'（上次 '+state.extra.dice+'）':''}</button>`);
  if(ms2.some(m=>m.pass))acts.push(`<button class="btn" id="passBtn">停一手</button>`);
  ms2.filter(m=>m.pawn!==undefined).forEach(m=>acts.push(`<button class="btn primary pawnBtn" data-pawn="${m.pawn}" style="min-height:58px">✈ ${escHtml(m.label||('飛機'+(m.pawn+1)))}</button>`));
  [...new Set(ms2.filter(m=>m.drop).map(m=>m.dropType))].forEach(t=>acts.push(`<button class="btn ${selectedDrop===t?'primary':''} dropBtn" data-drop="${t}" style="min-height:58px;font-size:20px">打入 ${t}</button>`))}
 if(game.id==='junqi'&&myTurn()&&!(state.extra&&state.extra.started))
  acts.push('<button class="btn" id="redeployBtn" style="min-height:58px">🔀 重新布陣（開戰前）</button>');
 $('actionRow').innerHTML=acts.join('');
 const rdb=$('redeployBtn');if(rdb)rdb.onclick=async()=>{
  state=game.redeploy(state,mode==='ai'?0:myIndex);renderBoard();
  if(mode==='online')await apiAction('move',{state})};
 const db=$('diceBtn');if(db)db.onclick=()=>doMove({dice:true});
 const pb=$('passBtn');if(pb)pb.onclick=()=>doMove({pass:true});
 document.querySelectorAll('.pawnBtn').forEach(el=>el.onclick=()=>{const m=currentMoves().find(x=>x.pawn===+el.dataset.pawn);if(m)doMove(m)});
 document.querySelectorAll('.dropBtn').forEach(el=>el.onclick=()=>{selectedDrop=selectedDrop===el.dataset.drop?null:el.dataset.drop;sel=null;renderBoard()});
 // 狀態
 const names=playerNames();
 // v2.0.1 將軍提示：橫幅 + 帥/將閃爍紅框（checkAlert）+ 音效
 const inCheckNow=game.id==='xiangqi'&&state.check!==null&&state.check!==undefined
  &&(state.winner===null||state.winner===undefined);
 const banner=$('checkBanner');
 if(banner){banner.classList.toggle('on',!!inCheckNow);
  if(inCheckNow){const mine=state.check===viewer;
   banner.textContent=mine?'⚠️ 將軍！你的'+(state.check===0?'帥':'將')+'被攻擊，快解將！'
    :'⚠️ 將軍！對方'+(state.check===0?'帥':'將')+'被攻擊！';
   const ck=(state.meta?state.meta.id+':'+(state.meta.moves||0):'')+':'+state.check;
   if(ck!==lastCheckKey){lastCheckKey=ck;beep(980,.16);setTimeout(()=>beep(980,.16),190);setTimeout(()=>beep(1310,.22),380);
    showCheckPop('將軍！',mine?'⚠️ 你被將軍了，快解將！':'🎯 你將軍對方了！',mine?'mine':'good')}}}
 // 絕殺/困斃結束也大字提醒一次（同局只跳一次）
 if(game.id==='xiangqi'&&state.winner!==null&&state.winner!==undefined&&state.winner!==-1&&state.msg&&/絕殺|困斃/.test(state.msg)){
  const ck='end:'+(state.meta?state.meta.id+':'+(state.meta.moves||0):'');
  if(ck!==lastCheckKey){lastCheckKey=ck;const mine=state.winner===viewer;
   beep(1310,.2);setTimeout(()=>beep(1560,.28),200);
   showCheckPop(state.msg.indexOf('絕殺')===0?'絕殺！':'困斃！',mine?'🏆 你贏了！':'對方獲勝',mine?'good':'mine')}}
 if(state.winner!==null&&state.winner!==undefined){
  $('status').textContent=state.winner===-1?'🤝 平局！':`🏆 ${names[state.winner]} 獲勝！`+(state.msg?' '+state.msg:'');
  $('turnPill').textContent='對局結束';
  window.__turnCue('gameScreen',false,'board:'+game.id);
 }else{
  $('status').textContent=(inCheckNow?'⚠️ 將軍！只能走能解將的步。':'')+(state.msg||'')+(game.id==='banqi'&&state.extra&&state.extra.colors&&state.extra.colors[0]===null?' 先翻一顆棋定紅黑！':'')+(aiBusy?' 🤖 AI 思考中…':'');
  $('turnPill').textContent='輪到：'+names[state.turn]+(myTurn()?'（你）':'');
  window.__turnCue('gameScreen',myTurn(),'board:'+game.id);
 }
 $('modePill').textContent=mode==='ai'?(cupMatch?'🏆 挑戰盃・'+CUP_ROUNDS[activeCup?activeCup.round:0]+'・'+stageName(activeStage):'🏯 單機闖關・'+stageName(activeStage)):'雙人連線・你是玩家'+(myIndex+1);
 const tsb=$('testSurrenderBtn');
 if(tsb)tsb.classList.toggle('hidden',!(mode==='ai'&&cupMatch&&(state.winner===null||state.winner===undefined)));
 renderScorePanel();
 $('handInfo').textContent=(game.id==='shogi'&&state.extra&&state.extra.hand)
  ?`手牌 — 你：${state.extra.hand[mode==='ai'?0:myIndex].join(' ')||'無'}（點空格打入）`
  :(game.id==='ludo'&&state.extra&&state.extra.pos)
  ?`🔴 你：${state.extra.pos[0].map(x=>x<0?'基地':x>=56?'終點':x>=51?'終點跑道':'航線'+x).join(' / ')}　🔵 對方：${state.extra.pos[1].map(x=>x<0?'基地':x>=56?'終點':x>=51?'終點跑道':'航線'+x).join(' / ')}`:'';
}
function onCell(i){
 if(animLock){skipCapture();return}
 if(!myTurn())return;beep(520,.05);
 const ms=currentMoves();
 // 翻棋/吃子移除/射箭/播棋
 let m=ms.find(m=>m.flip===i)||ms.find(m=>m.remove===i)||ms.find(m=>m.arrow===i)||ms.find(m=>m.pit===i)||ms.find(m=>m.pawn!==undefined&&m.from===i);
 if(m){doMove(m);return}
 if(game.id==='connect4'){m=ms.find(m=>m.to%7===i%7);if(m){doMove(m);return}return}
 if(sel!==null){m=ms.find(m=>m.from===sel&&m.to===i);if(m){doMove(m);return}}
 // 落子型（五子/圍棋/黑白/連四/磨坊下子/打入）
 m=(selectedDrop?ms.find(m=>m.drop&&m.dropType===selectedDrop&&m.to===i):null)||ms.find(m=>m.from===undefined&&m.to===i);
 // 可選棋以合法步 from 判定，不以棋子顏色 p 對玩家編號 turn：
 // 暗棋先翻定色後玩家編號與顏色可不一致（玩家0翻到黑方 p=1），舊判定會讓黑棋選不起來、只能翻棋
 if(ms.some(x=>x.from===i)){sel=i;renderBoard();return}
 if(m){doMove(m);return}
 if((game.id==='gomoku'||game.id==='connect6')&&!state.b[i]){doMove({to:i,place:{p:state.turn,t:'stone',g:state.turn?'○':'●',v:10}});return}
 sel=null;renderBoard();
}
async function doMove(m){
 if(!game||!state)return;
 history.push(CL(state));
 const r=game.apply(CL(state),CL(m));
 if(r.invalid){history.pop();$('status').textContent=r.state.msg||'不能這樣走';beep(160,.2);return}
 state=r.state;sel=null;selectedDrop=null;
 if(!state.meta)state.meta={id:Date.now()+'-'+Math.random().toString(36).slice(2,8),startedAt:Date.now(),moves:0};
 state.meta.moves=(state.meta.moves||0)+1;
 if(!state.capturedBy)state.capturedBy=[[],[]];
 if(r.captured&&r.captured.length&&game.id!=='reversi'){
  r.captured.forEach(c=>{const pc=c.piece||{};
   const label=game.id==='mancala'?('🫘×'+(pc.n||0)):(pc.g||pc.t||'●');
   state.capturedBy[st_turn_of(m)].push({g:label,p:(pc.p===0||pc.p===1)?pc.p:null})});}
 function st_turn_of(mm){return history.length?history[history.length-1].turn:state.turn}
 if((state.winner===null||state.winner===undefined)&&!legalMoves(game,state,state.turn).length){
   state.winner=1-state.turn;state.msg='對方無路可走'}
 if(r.captured&&r.captured.length){
   const atkPiece=(m.from!==undefined&&m.from!==null&&history.length)?history[history.length-1].b[m.from]:(m.place||null);
   state.capFx={key:Date.now()+'-'+Math.random(),from:(m.from!==undefined?m.from:null),to:(m.to!==undefined?m.to:(m.remove!==undefined?m.remove:null)),
    atk:atkPiece?{p:atkPiece.p,t:atkPiece.t,g:atkPiece.g,v:atkPiece.v}:null,
    items:r.captured.map(c=>({idx:c.idx,g:(c.piece&&(c.piece.g||'●'))||'●',
      piece:c.piece?{p:c.piece.p,t:c.piece.t,g:c.piece.g,v:c.piece.v}:null}))};
   lastCapKey=state.capFx.key; // v2.1.5 自己播過了，伺服器回傳同一 state 不要再播一次
   playCapture(state.capFx);
 }else beep(740,.07);
 if(r.dice)$('status').textContent='🎲 擲出 '+r.dice;
 renderBoard();
 if(mode==='online'){if(isGuestOnline()&&state.themeSync&&state.themeSync.img&&syncTheme&&state.themeSync.hash===syncTheme.hash){state.themeSync.img='';state.themeSync.ack=state.themeSync.hash}
  if(isHostClient){const cur=state.themeSync,nh=boardTheme==='custom'&&boardCustomImg?imgHash(boardCustomImg):'';
   if(!cur||cur.theme!==boardTheme||(cur.hash||'')!==nh)state.themeSync=makeThemeSync(true)} // 主機走棋順便補同步最新棋盤
  sending=true;renderBoard();await apiAction('move',{state});sending=false;renderBoard()}
 else maybeAI();
}
let animTimer=null;
function skipCapture(){const layer=$('capFx');if(layer)layer.innerHTML='';
 if(animTimer){clearTimeout(animTimer);animTimer=null}animLock=false;renderBoard()}
function pieceHTML(pc){if(!pc)return'●';try{return game.cell(pc,0,state,pc.p)}catch(e){return pc.g||'●'}}
function playCapture(fx){
 const wrap=$('boardWrap'),layer=$('capFx');if(!wrap||!fx||!game)return;
 animLock=true;layer.innerHTML='';
 const W=wrap.clientWidth,H=wrap.clientHeight,cols=game.cols,rows=game.rows;
 const cw=W/cols,ch=H/rows,size=Math.min(cw,ch)*1.05;
 const pos=idx=>({x:(idx%cols+.5)*cw,y:(Math.floor(idx/cols)+.5)*ch});
 const atk=fx.atk||null;
 const toIdx=fx.to!==undefined&&fx.to!==null?fx.to:(fx.items[0]&&fx.items[0].idx);
 const fromIdx=fx.from!==undefined&&fx.from!==null?fx.from:toIdx;
 const P0=pos(fromIdx),P1=pos(toIdx);
 const isCannon=atk&&(atk.t==='炮');
 const isHorse=atk&&(atk.t==='馬'||atk.t==='N');
 // 被砍棋子：閃紅後倒下飛出
 fx.items.forEach(it=>{
  const P=pos(it.idx);const el=document.createElement('div');el.className='victimFall';
  el.innerHTML=pieceHTML(it.piece);el.style.width=size+'px';el.style.height=size+'px';
  el.style.left=(P.x-size/2)+'px';el.style.top=(P.y-size/2)+'px';layer.appendChild(el);
  el.animate([
   {transform:'translate(0,0) rotate(0deg) scale(1)',opacity:1,offset:0},
   {transform:'translate(0,0) rotate(0deg) scale(1.06)',opacity:1,offset:.42},
   {transform:`translate(${(Math.random()*70-35)}px,-52px) rotate(${Math.random()<.5?-130:130}deg) scale(1.15)`,opacity:1,offset:.68},
   {transform:`translate(${(Math.random()*160-80)}px,-150px) rotate(340deg) scale(.15)`,opacity:0,offset:1}
  ],{duration:1050,easing:'ease-out',fill:'forwards'});
  for(let s=0;s<10;s++){const sp=document.createElement('div');sp.className='spark';
   sp.style.left=P.x+'px';sp.style.top=P.y+'px';
   sp.style.setProperty('--dx',(Math.random()*150-75)+'px');
   sp.style.setProperty('--dy',(Math.random()*150-75)+'px');
   sp.style.animationDelay='.45s';sp.style.opacity='0';layer.appendChild(sp);
   setTimeout(()=>{sp.style.opacity='1'},450);setTimeout(()=>sp.remove(),1400)}
 });
 // 攻擊棋子：抬起 -> 衝向目標 -> 揮砍/轟擊 -> 落定位
 if(atk){
  const el=document.createElement('div');el.className='atkClone';
  el.innerHTML=pieceHTML(atk);el.style.width=size+'px';el.style.height=size+'px';
  el.style.left=(P0.x-size/2)+'px';el.style.top=(P0.y-size/2)+'px';layer.appendChild(el);
  const dx=P1.x-P0.x,dy=P1.y-P0.y;
  el.animate([
   {transform:'translate(0,0) scale(1) rotate(0deg)',offset:0},
   {transform:'translate(0,-26%) scale(1.18) rotate(-7deg)',offset:.2},
   {transform:`translate(${dx*.82}px,${dy*.82-size*.28}px) scale(1.22) rotate(${isHorse?-16:10}deg)`,offset:.45},
   {transform:`translate(${dx}px,${dy-size*.1}px) scale(1.28) rotate(${isHorse?14:-26}deg)`,offset:.58},
   {transform:`translate(${dx}px,${dy}px) scale(1) rotate(0deg)`,offset:.82},
   {transform:`translate(${dx}px,${dy}px) scale(1)`,opacity:1,offset:.92},
   {transform:`translate(${dx}px,${dy}px) scale(1)`,opacity:0,offset:1}
  ],{duration:1050,easing:'ease-in-out',fill:'forwards'});
 }
 // 刀光弧線 / 炮火爆炸
 setTimeout(()=>{if(!animLock)return;
  if(isCannon){const b=document.createElement('div');b.className='boomFx';
   const bs=size*1.7;b.style.width=bs+'px';b.style.height=bs+'px';
   b.style.left=(P1.x-bs/2)+'px';b.style.top=(P1.y-bs/2)+'px';layer.appendChild(b);
   b.animate([{transform:'scale(.25)',opacity:1},{transform:'scale(1.25)',opacity:0}],{duration:480,easing:'ease-out',fill:'forwards'});
   beep(90,.4);setTimeout(()=>beep(55,.35),70);
  }else{const a=document.createElement('div');a.className='slashArc';
   const as=size*1.55;a.style.width=as+'px';a.style.height=as+'px';
   a.style.left=(P1.x-as/2)+'px';a.style.top=(P1.y-as/2)+'px';layer.appendChild(a);
   a.animate([
    {transform:'rotate(-125deg) scale(.55)',opacity:0},
    {transform:'rotate(-35deg) scale(1.05)',opacity:1,offset:.45},
    {transform:'rotate(85deg) scale(1.18)',opacity:0}
   ],{duration:430,easing:'ease-out',fill:'forwards'});
   beep(1250,.09);setTimeout(()=>beep(240,.22),80);setTimeout(()=>beep(880,.16),190);
  }
 },430);
 beep(520,.12); // 衝鋒 whoosh 起音
 animTimer=setTimeout(()=>{layer.innerHTML='';animLock=false;animTimer=null;renderBoard();
  if(mode==='ai')maybeAI()},1080);
}
function maybeAI(){
 if(animLock)return; // 動畫結束後 playCapture 會再呼叫
 if(mode!=='ai'||!state||state.turn!==1||(state.winner!==null&&state.winner!==undefined))return;
 aiBusy=true;renderBoard();const gen=aiGen,gid=game.id;
 setTimeout(()=>{
  if(gen!==aiGen||mode!=='ai'||!state||!game||game.id!==gid||state.turn!==1||(state.winner!==null&&state.winner!==undefined)){aiBusy=false;return}
  try{const m=aiChoose(game,state,1,activeStage);
   aiBusy=false;
   if(m)doMove(m);else{state.winner=0;renderBoard()}
  }catch(e){aiBusy=false;$('status').textContent='AI 出錯，請重玩';renderBoard()}
 },450);
}
// ---------- 控制 ----------
$('undoBtn').onclick=async()=>{if(state&&state.winner!==null&&state.winner!==undefined){
  $('status').textContent='對局已結束，不能悔棋（挑戰盃進度已更新）';return}aiGen++;
 if(mode==='ai'){if(history.length>=2){history.pop();state=history.pop()}else if(history.length){state=history.pop()}
  sel=null;aiBusy=false;renderBoard()}
 else{await apiAction('undoReq');$('status').textContent='已請求悔棋，等待對方同意'}};
// v2.0.2 測試按鈕：挑戰盃對局中對方直接投降，判玩家勝晉級、樹枝圖同步更新；
// v2.0.4：投降勝與一般勝場完全相同記入紀錄，不標投降/測試字樣（按鈕名稱保留）。
$('testSurrenderBtn').onclick=()=>{if(!state||!cupMatch||mode!=='ai')return;
 if(state.winner!==null&&state.winner!==undefined)return;
 aiGen++;aiBusy=false;animLock=false;
 state.winner=0;state.testWin=true;state.msg='對方投降';
 beep(880,.15);renderBoard()};
$('resignBtn').onclick=async()=>{if(!state)return;
 if(!await modal('確定認輸嗎？','確定認輸','取消'))return;aiGen++;aiBusy=false;
 const loser=mode==='ai'?0:myIndex;state.winner=1-loser;state.msg='認輸';renderBoard();
 if(mode==='online')await apiAction('resign',{state})};
// ---------- v2.1.3 連線重玩要對方同意 ----------
// 主機伺服器動作固定（dex），沒有專用訊息通道；請求嵌在 state.rematch，
// 用 resign 動作同步 state（move 有輪次限制，resign 沒有；棋盤本身不變）。
// 主機與 iPad 客端頁都是同一份 JS，更新 APK 兩邊同時更新。
function closeRematchModal(){
 if(rematchModalKind){$('modal').classList.remove('on');
  $('modalOk').onclick=null;$('modalCancel').onclick=null;rematchModalKind='';rematchAskReqId=''}}
function clearRematchLocal(){
 rematchOut=null;rematchBaseMeta='';
 if(rematchTimer){clearTimeout(rematchTimer);rematchTimer=null}
 closeRematchModal()}
async function syncRematch(obj){
 // 以主機最新 state 為底嵌入請求，避免蓋掉對方剛走的棋；對局已換新局就放棄
 try{const r=await api('/api/state',{playerId:myId});
  if(!r||!r.ok||!r.room||!r.room.state)return false;
  const fresh=r.room.state;
  if(rematchBaseMeta&&fresh.meta&&fresh.meta.id!==rematchBaseMeta)return false;
  if(obj)fresh.rematch=obj;else delete fresh.rematch;
  const res=await apiAction('resign',{state:fresh});
  return !!(res&&res.ok);
 }catch(e){return false}}
async function doOnlineRestart(){
 clearRematchLocal();
 history=[];sel=null;aiGen++;aiBusy=false;animLock=false;
 const st=initMatchMeta(game.init());st.themeSync=makeThemeSync(true);
 await apiAction('restart',{gameId:game.id,state:st});
 $('status').textContent='🔄 已重新開始，祝好運！';beep(880,.12)}
function showRematchWait(){
 rematchModalKind='wait';
 $('modalText').innerHTML='<div style="font-size:24px;font-weight:900">⏳ 等待對方同意重玩…</div><br>對方同意後兩邊一起重新開始';
 $('modalOk').textContent='取消請求';$('modalCancel').classList.add('hidden');
 $('modal').classList.add('on');
 $('modalOk').onclick=async()=>{
  const reqId=rematchOut;clearRematchLocal();
  $('status').textContent='已取消重玩請求';
  if(reqId)await syncRematch({cancelledBy:myId,reqId,ts:Date.now()})};}
function showRematchAsk(req){
 rematchModalKind='ask';rematchAskReqId=req.reqId;rematchSeenReqId=req.reqId;
 beep(990,.15);setTimeout(()=>beep(990,.15),220);
 $('modalText').innerHTML='<div style="font-size:26px;font-weight:900">🔄 對方想重玩</div><br>同意的話，兩邊一起重新開始這一局';
 $('modalOk').textContent='✅ 同意重玩';
 $('modalCancel').textContent='❌ 拒絕';$('modalCancel').classList.remove('hidden');
 $('modal').classList.add('on');
 $('modalOk').onclick=()=>{closeRematchModal();doOnlineRestart()};
 $('modalCancel').onclick=async()=>{
  closeRematchModal();$('status').textContent='已拒絕對方重玩，繼續這一局';
  rematchBaseMeta=state&&state.meta?state.meta.id:'';
  await syncRematch({rejectedBy:myId,reqId:req.reqId,ts:Date.now()})};}
function handleRematch(room){
 if(mode!=='online'||!game||!state||!room||!Array.isArray(room.players))return;
 // 對方離開：取消等待/詢問，不卡住
 if(room.players.length<2&&(rematchOut||rematchModalKind)){
  clearRematchLocal();$('status').textContent='對方離開了，重玩請求取消';return}
 const r=state.rematch;
 // 我在等同意，但對局已換新局（對方同意並重開）→ 收尾
 if(rematchOut&&state.meta&&rematchBaseMeta&&state.meta.id!==rematchBaseMeta){
  clearRematchLocal();$('status').textContent='🔄 對方同意了，已重新開始！';return}
 if(!r)return;
 if(r.reqBy&&r.reqBy!==myId){
  if(Date.now()-(r.ts||0)>35000)return; // 過期請求不跳窗
  if(rematchOut){ // 雙方同時按重玩 = 雙方同意，直接重開
   $('status').textContent='雙方都想重玩，重新開始！';doOnlineRestart();return}
  if(r.reqId===rematchSeenReqId)return; // 已跳過窗，不重複跳
  if($('modal').classList.contains('on')&&!rematchModalKind)return; // 其他視窗開著，下次輪詢再跳
  if(rematchModalKind==='ask'&&rematchAskReqId===r.reqId)return;
  showRematchAsk(r);return}
 if(r.rejectedBy&&r.rejectedBy!==myId&&rematchOut&&r.reqId===rematchOut){
  clearRematchLocal();beep(220,.2);
  $('status').textContent='❌ 對方拒絕重玩，繼續這一局';return}
 if(r.cancelledBy&&r.cancelledBy!==myId&&rematchModalKind==='ask'&&r.reqId===rematchAskReqId){
  closeRematchModal();$('status').textContent='對方取消了重玩請求';return}
}
async function requestOnlineRematch(){
 if(!game||!state)return;
 if(rematchOut){$('status').textContent='⏳ 已送出重玩請求，等待對方同意…';return} // 連按不洗版
 // 對方已先請求：我按重玩 = 同意
 const cur=state.rematch;
 if(cur&&cur.reqBy&&cur.reqBy!==myId&&Date.now()-(cur.ts||0)<=35000){
  closeRematchModal();doOnlineRestart();return}
 if(myIndex<0||roomNames.length<2){$('status').textContent='對方還沒加入，不能重玩';return}
 const reqId=Date.now()+'-'+Math.random().toString(36).slice(2,8);
 rematchOut=reqId;rematchBaseMeta=state.meta?state.meta.id:'';
 showRematchWait();
 const ok=await syncRematch({reqBy:myId,reqId,ts:Date.now()});
 if(!ok&&rematchOut===reqId){clearRematchLocal();
  $('status').textContent='重玩請求送不出去，請確認連線後再按一次';return}
 if(rematchTimer)clearTimeout(rematchTimer);
 rematchTimer=setTimeout(async()=>{
  if(rematchOut!==reqId)return;
  clearRematchLocal();$('status').textContent='對方沒回應，已取消重玩請求';
  await syncRematch({cancelledBy:myId,reqId,ts:Date.now()});
 },30000);}
// v2.1.7 棋盤主題：木紋/鐵製/插入圖片（圖片只換背景層，線條棋子不變；吃子動畫照舊）
function setBoardTheme(t){if(isGuestOnline())return; // 連線時只有主機能改棋盤
 boardTheme=t;try{localStorage.setItem('boardTheme',t)}catch(e){}renderBoard();
 if(mode==='online'&&isHostClient&&state&&game)pushThemeSync()} // 主機改棋盤即時同步 iPad
async function pushThemeSync(){ // 主機：把目前主題/圖片嵌進最新 state 送出（resign 動作無輪次限制）
 try{const r=await api('/api/state',{playerId:myId});
  if(!r||!r.ok||!r.room||!r.room.state)return;
  const fresh=r.room.state;fresh.themeSync=makeThemeSync(true);
  await apiAction('resign',{state:fresh})}catch(e){}}
function handleThemeSync(st){
 const ts=st&&st.themeSync;if(!ts)return;
 if(isHostClient){ // iPad 新加入沒快取圖片時 req 請求再傳一次
  if(ts.req&&ts.req!==lastThemeReqHandled&&boardTheme==='custom'&&boardCustomImg){
   lastThemeReqHandled=ts.req;pushThemeSync()}
  return}
 if(!isGuestOnline())return;
 if(ts.theme==='custom'&&ts.img){ // 收到圖片：快取起來（只存本次連線），之後請伺服器清掉圖片本體
  if(!syncTheme||syncTheme.hash!==ts.hash||!syncTheme.img)syncTheme={theme:'custom',img:ts.img,hash:ts.hash};
  if(Date.now()-themeStripAt>800){themeStripAt=Date.now();stripThemeImg(ts.hash)}
 }else if(ts.theme==='custom'&&!ts.img){
  if(syncTheme&&syncTheme.hash===ts.hash)syncTheme.theme='custom'; // 已有快取，直接套用
  else{ // 沒快取（剛加入、圖片已被清掉）：請主機再傳
   syncTheme={theme:'wood',img:'',hash:ts.hash};
   if(Date.now()-themeReqAt>3000){themeReqAt=Date.now();requestThemeImg(ts.hash)}}
 }else{syncTheme={theme:ts.theme||'wood',img:syncTheme?syncTheme.img:'',hash:syncTheme?syncTheme.hash:''}}}
async function stripThemeImg(hash){ // iPad 快取完圖片後清掉伺服器 state 裡的圖片，輪詢不再重傳
 try{const r=await api('/api/state',{playerId:myId});
  if(!r||!r.ok||!r.room||!r.room.state)return;
  const fresh=r.room.state,ts=fresh.themeSync;
  if(!ts||ts.hash!==hash||!ts.img)return;
  ts.img='';ts.ack=hash;delete ts.req;
  await apiAction('resign',{state:fresh})}catch(e){}}
async function requestThemeImg(hash){
 try{const r=await api('/api/state',{playerId:myId});
  if(!r||!r.ok||!r.room||!r.room.state)return;
  const fresh=r.room.state,ts=fresh.themeSync;
  if(!ts||ts.hash!==hash||ts.img)return; // 主機已補傳或已換主題
  ts.req=Date.now();
  await apiAction('resign',{state:fresh})}catch(e){}}
function themeNote(m){const el=$('themeMsg');if(el)el.textContent=m||''}
$('themeWood').onclick=()=>{themeNote('');setBoardTheme('wood')};
$('themeIron').onclick=()=>{themeNote('');setBoardTheme('iron')};
$('themeCustom').onclick=()=>{if(boardCustomImg){themeNote('');setBoardTheme('custom')}else $('boardImgFile').click()};
$('customChange').onclick=()=>{if(isGuestOnline())return;$('boardImgFile').click()};
$('customRemove').onclick=()=>{if(isGuestOnline())return;boardCustomImg='';try{localStorage.removeItem('boardCustomImg')}catch(e){}themeNote('圖片已移除，回到木紋棋盤');setBoardTheme('wood')};
$('boardImgFile').onchange=ev=>{
 const f=ev.target.files&&ev.target.files[0];ev.target.value='';if(!f||isGuestOnline())return;
 themeNote('圖片處理中…');
 const url=URL.createObjectURL(f),img=new Image();
 img.onload=()=>{try{
   const max=1024,sc=Math.min(1,max/Math.max(img.naturalWidth,img.naturalHeight));
   const cv=document.createElement('canvas');
   cv.width=Math.max(1,Math.round(img.naturalWidth*sc));cv.height=Math.max(1,Math.round(img.naturalHeight*sc));
   cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
   boardCustomImg=cv.toDataURL('image/jpeg',.82);
   let saved=true;try{localStorage.setItem('boardCustomImg',boardCustomImg)}catch(e){saved=false}
   themeNote(saved?'✅ 圖片已放上棋盤，線條不變':'⚠️ 圖片已套用，但儲存空間不足，關閉後要重新選');
   setBoardTheme('custom');
  }catch(e){themeNote('⚠️ 這張圖片讀不了，換一張試試')}URL.revokeObjectURL(url)};
 img.onerror=()=>{themeNote('⚠️ 這張圖片讀不了，換一張試試');URL.revokeObjectURL(url)};
 img.src=url};
$('restartBtn').onclick=async()=>{
 if(mode==='online'){requestOnlineRematch();return} // 連線：要對方同意
 history=[];sel=null;aiGen++;aiBusy=false;drawChessOpp();
 if(!cupMatch)activeStage=+$('difficulty2').value;
 state=initMatchMeta(game.init());renderBoard();maybeAI()};
$('rulesBtn').onclick=()=>modal(`<b>${game.icon} ${game.name}</b><br><br>${game.rules}<br><br>吃掉對方棋子會有動畫與音效。綠框是可走位置，紅框是最後一步。`);
$('lobbyBtn').onclick=()=>askBackToLobby(); // v2.1.8 回大廳按鈕也先確認
$('difficulty2').onchange=()=>{$('status').textContent='段位已選'+stageName(+$('difficulty2').value)+'，按重玩生效'};
// v1.1.0：移除沒功能的離開按鈕，退出用「回大廳」

// ---------- 比數面板（v1.0.3） ----------
function playerNames(){
 if(mode==='ai'){const opp=cupMatch&&activeCup?cupOpponent(activeCup):null;
  const nm=opp?opp.name:(chessAiOpp?chessAiOpp.name:'AI');
  return[$('playerName').value||'你',nm+'（'+stageName(activeStage)+'）']}
 return[roomNames[0]||'玩家1',roomNames[1]||'玩家2']}
function renderScorePanel(){
 if(!game||!state)return;
 let info;try{info=scoreInfo(game,state)}catch(e){return}
 const names=playerNames();
 const mySide=mode==='ai'?0:(myIndex>=0?myIndex:0);
 [0,1].forEach(p=>{
  const side=info.sides[p];
  const _oppSkin=mode==='ai'&&p===1?((cupMatch&&activeCup?(cupOpponent(activeCup)||{}).skin:null)||(chessAiOpp&&chessAiOpp.skin)):null;
  const _spr=_oppSkin?(window.__skinSprite?window.__skinSprite(_oppSkin):_oppSkin):null;
  const _ava=_spr?'<img class="pkAva" src="sprites/'+_spr+'.webp?v=298" alt="" onerror="this.onerror=null;this.src=\'sprites/jj-idle-s.webp?v=298\'"> ':'';
  $('scoreName'+p).innerHTML=_ava+escHtml(side.label+'・'+names[p]+(p===mySide?'（你）':''));
  $('scoreCrown'+p).textContent=''; // v2.1.5 領先看金框，皇冠文字會擠爆名字列造成卡片不等高
  const mainEl=$('scoreMain'+p);
  mainEl.innerHTML=escHtml(side.main)+' <small>'+escHtml(side.unit)+'</small>';
  if(prevScoreMain[p]!==null&&prevScoreMain[p]!==side.main){
   mainEl.classList.remove('pop');void mainEl.offsetWidth;mainEl.classList.add('pop')}
  prevScoreMain[p]=side.main;
  $('scoreSub'+p).textContent=side.sub||'';
  $('scoreDetail'+p).textContent=side.detail||'';
  // v2.1.5 被吃掉的棋子放在吃掉它的玩家卡片下面（小棋子列）
  const capEl=$('scoreCaptured'+p);
  if(capEl){
   const showCap=['xiangqi','banqi'].includes(game.id);
   capEl.style.display=showCap?'flex':'none';
   if(showCap){
    const list=(state.capturedBy&&state.capturedBy[p])||[];
    capEl.innerHTML=list.length
     ?'<span class="capLabel">已吃</span>'+list.map(x=>{
        const g=(x&&typeof x==='object')?x.g:x;
        const pc=(x&&typeof x==='object')?x.p:null;
        return `<span class="capChip ${pc===0?'capRed':pc===1?'capBlack':''}">${escHtml(g||'●')}</span>`}).join('')
     :'<span class="capEmpty">尚未吃子</span>';
   }
  }
  $('scoreSide'+p).classList.toggle('leading',info.leader===p);
  $('scoreSide'+p).classList.toggle('turnNow',
   (state.winner===null||state.winner===undefined)&&state.turn===p);
 });
 const sw=sessionWins[game.id]||[0,0];
 $('sessionWins').textContent=`🏆 本局勝場累計　${names[0]} ${sw[0]} : ${sw[1]} ${names[1]}`;
 const finished=state.winner!==null&&state.winner!==undefined;
 const banner=$('finalBanner');
 if(finished){
  banner.classList.add('on');
  banner.textContent=state.winner===-1?`🤝 平局　最終比數 ${info.text}`
   :`🏆 ${names[state.winner]} 獲勝！　最終比數 ${info.text}`;
  maybeRecord(info);
 }else{banner.classList.remove('on');$('latestRate').textContent=''}
}
// ---------- 紀錄系統（v1.0.3） ----------
function localRecords(){try{return JSON.parse(localStorage.getItem('boardRecordsV1')||'[]')}catch(e){return[]}}
function saveLocalRecords(list){try{localStorage.setItem('boardRecordsV1',JSON.stringify(list.slice(-2000)))}catch(e){}}
async function loadRecords(){
 let server=[];
 try{const r=await(await fetch('/api/records')).json();if(r&&r.ok)server=r.records||[]}catch(e){}
 const byId={};[...localRecords(),...server].forEach(r=>{if(r&&r.id)byId[r.id]=r});
 recordsCache=Object.values(byId).map(r=>{if(r&&typeof r.score==='string'&&r.score.includes('投降'))r={...r,score:'勝'};if(r&&r.test){r={...r};delete r.test}return r}).sort((a,b)=>(b.ts||0)-(a.ts||0));
 return recordsCache}
async function maybeRecord(info){
 if(!game||!state||state.winner===null||state.winner===undefined)return;
 const meta=state.meta||{id:game.id+'-'+JSON.stringify(state.b),startedAt:Date.now(),moves:0};
 const mySide=mode==='ai'?0:(myIndex>=0?myIndex:0);
 // 本局勝場累計（每台裝置各自記自己的視角，只記一次）
 if(talliedMatchId!==meta.id){
  talliedMatchId=meta.id;
  if(state.winner>=0){const sw=sessionWins[game.id]||[0,0];sw[state.winner]++;sessionWins[game.id]=sw;
   try{localStorage.setItem('boardSessionWins',JSON.stringify(sessionWins))}catch(e){}
   const names=playerNames();
   $('sessionWins').textContent=`🏆 本局勝場累計　${names[0]} ${sw[0]} : ${sw[1]} ${names[1]}`}}
 if(recordedMatchId===meta.id)return;
 // 連線對局只由主機電腦寫入，避免 iPad 與主機重複紀錄；單機 AI 任何裝置都寫
 if(mode==='online'&&!isHostClient){recordedMatchId=meta.id;return}
 recordedMatchId=meta.id;
 const names=playerNames();
 if(mode==='ai'&&window.__recordAiResults){ /* v2.7.0 勝負記進AI名片，盃賽照下注記錢 */
  const _oppName=cupMatch&&activeCup?(cupOpponent(activeCup)||{}).name:(chessAiOpp&&chessAiOpp.name);
  const _B=(window.__wallet&&window.__wallet.bet)||100;
  if(_oppName)window.__recordAiResults([{name:_oppName,
   game:cupMatch?'挑戰盃':game.name,
   delta:cupMatch?(state.winner===1?_B:state.winner===0?-_B:0):0,
   won:state.winner===-1?null:state.winner===1}]);}
 // 闖關進度：打贏升段+星星（重打刷星取最高）
 let promotionMsg='';
 if(mode==='ai'&&!cupMatch&&!casualMatch&&state.winner===0){
  const margin=info?Math.abs(info.sides[0].main-info.sides[1].main):0;
  const stars=starRating({won:true,moves:meta.moves||0,
   durationSec:Math.round((Date.now()-(meta.startedAt||Date.now()))/1000),margin});
  const before=campaignOf(campaignProgress,game.id);
  campaignProgress=applyCampaignWin(campaignProgress,game.id,activeStage,stars);
  saveCampaign();renderLobby();
  promotionMsg=activeStage===10?'👑 打贏大師！獲得大師徽章與稱號！'
   :(activeStage>=before.unlocked?`🎉 升段！解鎖${stageName(activeStage+1)}・${'★'.repeat(stars)}${'☆'.repeat(3-stars)}`
   :`⭐ 本關評級 ${'★'.repeat(stars)}${'☆'.repeat(3-stars)}`);
 }
 // 挑戰盃晉級/淘汰
 let cupMsg='',cupBtns='',cupRoundName='';
 if(mode==='ai'&&cupMatch&&activeCup){
  const roundName=CUP_ROUNDS[activeCup.round];cupRoundName=roundName;
  if(state.winner===-1){ // 平局不淘汰、這一輪重打，進度保留
   cupMsg=`🤝 ${roundName}平局，這一輪重打（進度保留）`;
   cupBtns=`<button class="btn primary" onclick="cupReplayRound()" style="margin:8px 4px 0;min-height:58px;font-size:20px">🔁 重打${roundName}</button>`;
  }else{
   // v2.0.2：晉級+其他AI場次模擬+樹枝圖立即重畫並同步主機，先存進度再寫紀錄
   activeCup=advanceCup(activeCup,state.winner===0,Math.random,false,
    {matchId:meta.id,testWin:!!state.testWin,
     scoreText:info?info.text:(state.winner===0?'勝':'敗')});
   saveCup();renderCup();
   if(activeCup.champion){cupMsg='🏆 挑戰盃冠軍！獎盃到手！';
    cupBtns=`<button class="btn primary" onclick="goCupScreen()" style="margin:8px 4px 0;min-height:58px;font-size:20px">🏆 看冠軍獎盃</button>`}
   else if(activeCup.eliminated){cupMsg=`💔 ${roundName}落敗（進度保留），最佳成績 ${cupBestLabel(activeCup.bestRound,false)}`;
    cupBtns=`<button class="btn primary" onclick="cupRetry()" style="margin:8px 4px 0;min-height:58px;font-size:20px">🔁 再挑戰這一輪</button>`
     +(activeCup.revives>0?`<button class="btn" onclick="cupRevive()" style="margin:8px 4px 0;min-height:58px">💖 復活晉級（剩${activeCup.revives}次）</button>`:'')
     +`<button class="btn ghost" onclick="goCupScreen()" style="margin:8px 4px 0;min-height:58px">🏆 回挑戰盃樹枝圖</button>`}
   else{const nxt=cupOpponent(activeCup);
    cupMsg=`🎉 晉級${CUP_ROUNDS[activeCup.round]}！下一輪對手 ${nxt.name}（${stageName(cupStageForRound(activeCup.round))}）`;
    // v2.0.1：繼續下一輪直接開打下一場，不再繞回賽程頁按開始（8強後無法繼續的修復）
    cupBtns=`<button class="btn primary" onclick="cupContinueNext()" style="margin:8px 4px 0;min-height:64px;font-size:22px;width:100%">▶ 繼續下一輪・${CUP_ROUNDS[activeCup.round]}（vs ${escHtml(nxt.name)}）</button>`
     +`<button class="btn ghost" onclick="goCupScreen()" style="margin:8px 4px 0;min-height:52px">🏆 看挑戰盃樹枝圖</button>`}
  }
 }
 const entry={id:meta.id,ts:Date.now(),gameId:game.id,gameName:game.name,
  mode:mode==='ai'?(cupMatch?'挑戰盃':casualMatch?'休閒桌':'練功桌（段位）'):'雙人連線',difficulty:mode==='ai'?stageName(activeStage):'',stage:mode==='ai'?activeStage:null,stageName:mode==='ai'?stageName(activeStage):'',cupRound:cupRoundName,
  opponent:mode==='ai'?names[1]:names[1-mySide],
  players:names,winner:state.winner,
  result:state.winner===-1?'draw':(state.winner===mySide?'win':'loss'),
  score:info?info.text:'',
  durationSec:Math.max(0,Math.round((Date.now()-(meta.startedAt||Date.now()))/1000)),
  moves:meta.moves||0};
 const local=localRecords();if(!local.some(r=>r.id===entry.id)){local.push(entry);saveLocalRecords(local)}
 try{await api('/api/records',{entry})}catch(e){}
 const all=await loadRecords();
 const sum=summarizeRecords(all,game.id);
 $('latestRate').innerHTML=`📊 ${game.name} 累計 ${sum.total} 局・${sum.wins}勝 ${sum.losses}敗 ${sum.draws}和・勝率 ${sum.winRate}%`+(sum.streak>=2?`・${sum.streak}連勝🔥`:'')
  +(promotionMsg?`<br><span style="font-size:20px">${promotionMsg}</span>`:'')
  +(cupMsg?`<br><span style="font-size:20px">${cupMsg}</span><br>${cupBtns}`:'')
  +(!cupMatch&&!casualMatch&&mode==='ai'&&state.winner===0&&activeStage<10?`<br><button class="btn primary" onclick="nextStage()" style="margin-top:8px">▶ 挑戰${stageName(activeStage+1)}</button>`:'');
 if(cupMatch&&activeCup&&(activeCup.champion||activeCup.eliminated)){
  const cupEntry={id:activeCup.id+'-result-'+activeCup.results.length+'-'+(activeCup.attempts||1),ts:Date.now(),
   gameId:activeCup.type==='mixed'?'mixed':activeCup.gameId,
   gameName:activeCup.type==='mixed'?'綜合挑戰盃':(GAMES.find(g=>g.id===activeCup.gameId)||{}).name+'挑戰盃',
   mode:'挑戰盃',difficulty:'',stage:null,stageName:'',cupRound:cupBestLabel(activeCup.bestRound,activeCup.champion),
   opponent:activeCup.results.length?activeCup.results[activeCup.results.length-1].opponent:'—',
   players:names,winner:activeCup.champion?0:1,result:activeCup.champion?'win':'loss',
   score:cupBestLabel(activeCup.bestRound,activeCup.champion),
   durationSec:Math.round((Date.now()-(activeCup.startedAt||Date.now()))/1000),moves:meta.moves||0,
   cupChampion:!!activeCup.champion,cupBest:activeCup.bestRound,cupType:activeCup.type,
   };
  const local2=localRecords();
  if(!local2.some(r=>r.id===cupEntry.id)){local2.push(cupEntry);saveLocalRecords(local2);
   try{await api('/api/records',{entry:cupEntry})}catch(e){}}
 }
}
function fmtDuration(sec){sec=sec||0;const m=Math.floor(sec/60),s2=sec%60;return m?m+'分'+s2+'秒':s2+'秒'}
async function renderRecords(){
 // v2.0.0：只顯示4款+綜合盃紀錄，舊版其他棋類紀錄隱藏不報錯
 const all=(await loadRecords()).filter(r=>r.gameId==='mixed'||GAMES.some(g=>g.id===r.gameId));
 const filter=$('recordFilter').value;
 let html='<table class="recTable"><tr><th>棋類</th><th>段位</th><th>總局數</th><th>勝</th><th>敗</th><th>和</th><th>勝率</th><th>連勝</th><th>獎盃</th></tr>';
 const gamesToShow=filter?GAMES.filter(g=>g.id===filter):GAMES;
 gamesToShow.forEach(g=>{const sum=summarizeRecords(all,g.id);
  const c=campaignOf(campaignProgress,g.id);
  const trophies=all.filter(r=>r.cupChampion&&r.gameId===g.id).length;
  html+=`<tr><td>${g.icon} ${escHtml(g.name)}</td><td>${c.masterCleared?'👑大師':stageName(c.unlocked)} ⭐${totalStars(campaignProgress,g.id)}</td><td>${sum.total}</td><td>${sum.wins}</td><td>${sum.losses}</td><td>${sum.draws}</td><td><b>${sum.winRate}%</b></td><td>${sum.streak?sum.streak+'連勝🔥':'—'}</td><td>${trophies?'🏆×'+trophies:'—'}</td></tr>`});
 html+='</table>';
 const totalSum=summarizeRecords(all,filter||null);
 const totalTrophies=all.filter(r=>r.cupChampion).length;
 html+=`<div style="text-align:center;margin-top:10px;font-size:18px;font-weight:900">總計 ${totalSum.total} 局・${totalSum.wins}勝 ${totalSum.losses}敗 ${totalSum.draws}和・勝率 ${totalSum.winRate}%・🏆 冠軍 ${totalTrophies} 次</div>`;
 if(filter){
  html+='<h3 style="margin:16px 0 6px">各段勝率</h3><table class="recTable"><tr><th>段位</th><th>局數</th><th>勝</th><th>敗</th><th>勝率</th></tr>';
  for(let stage=1;stage<=10;stage++){
   const list=all.filter(r=>r.gameId===filter&&r.stage===stage);
   const w=list.filter(r=>r.result==='win').length,l=list.filter(r=>r.result==='loss').length;
   html+=`<tr><td>${stage===10?'👑 ':''}${stageName(stage)}</td><td>${list.length}</td><td>${w}</td><td>${l}</td><td><b>${list.length?Math.round(w/list.length*1000)/10:0}%</b></td></tr>`}
  html+='</table>';
  const cupBest=all.filter(r=>r.gameId===filter&&r.cupBest!==undefined)
   .reduce((a,r)=>Math.max(a,r.cupBest||0),-1);
  if(cupBest>=0)html+=`<div style="text-align:center;margin-top:8px;font-weight:900">🏆 本款挑戰盃最佳成績：${cupBestLabel(cupBest,cupBest>=4)}</div>`;
 }
 $('recordSummary').innerHTML=html;
 const champs=all.filter(r=>r.cupChampion);
 $('trophyCabinet').innerHTML=champs.length?champs.map(r=>{
  const d=new Date(r.ts||Date.now());
  return `<div class="recItem">🏆 <b>${escHtml(r.gameName||'挑戰盃')}</b> 冠軍<br><small>${d.getFullYear()}/${d.getMonth()+1}/${d.getDate()}・決賽對手 ${escHtml(r.opponent||'大師')}</small></div>`}).join('')
  :'<div style="text-align:center;color:#d8c39a">還沒有獎盃，去挑戰盃一路爬上去奪冠吧</div>';
 const recent=all.filter(r=>!filter||r.gameId===filter).slice(0,20);
 $('recordRecent').innerHTML=recent.length?recent.map(r=>{
  const d=new Date(r.ts||Date.now());
  const dateStr=d.getFullYear()+'/'+(d.getMonth()+1)+'/'+d.getDate()+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  const res=r.result==='win'?'<span class="recWin">勝</span>':r.result==='loss'?'<span class="recLoss">敗</span>':'<span class="recDraw">和</span>';
  return `<div class="recItem">${res}　<b>${escHtml(r.gameName||r.gameId)}</b>　${escHtml(r.mode||'')}${r.difficulty?'（'+escHtml(r.difficulty)+'）':''}　對手：${escHtml(r.opponent||'—')}<br>`+
   `<small>${dateStr}・最終比數 ${escHtml(r.score||'—')}・用時 ${fmtDuration(r.durationSec)}・${r.moves||0} 步</small></div>`}).join('')
  :'<div style="text-align:center;color:#d8c39a">還沒有紀錄，打完一局就會自動記錄</div>';
}
$('recordsBtn').onclick=async()=>{
 if(window.__hideCasino)window.__hideCasino();
 $('lobby').classList.add('hidden');$('gameScreen').classList.add('hidden');
 $('recordsScreen').classList.remove('hidden');
 const sel=$('recordFilter');
 if(sel.options.length<=1)GAMES.forEach(g=>{const o=document.createElement('option');o.value=g.id;o.textContent=g.icon+' '+g.name;sel.appendChild(o)});
 await renderRecords()};
$('recordFilter').onchange=renderRecords;
$('recordsBackBtn').onclick=backLobby;
$('clearRecordsBtn').onclick=async()=>{
 if(!await modal('確定清除全部對局紀錄嗎？此動作無法復原。','確定清除','取消'))return;
 saveLocalRecords([]);sessionWins={};
 try{localStorage.removeItem('boardSessionWins')}catch(e){}
 try{await api('/api/records/clear',{})}catch(e){}
 await renderRecords()};


window.nextStage=function(){if(activeStage<10){cupMatch=false;startAIGame(activeStage+1)}};
window.goCupScreen=function(){openCup()};
window.cupRetry=function(){if(!activeCup)return;activeCup=retryCupRound(activeCup);saveCup();
 game=cupGameForRound(activeCup);selectedGame=game;cupMatch=true;mode='ai';
 startAIGame(cupStageForRound(activeCup.round))};
window.cupRevive=function(){if(!activeCup)return;activeCup=reviveCup(activeCup);saveCup();openCup()};
window.cupReplayRound=function(){if(!activeCup)return; // 平局重打同一輪
 game=cupGameForRound(activeCup);selectedGame=game;cupMatch=true;mode='ai';
 startAIGame(cupStageForRound(activeCup.round))};
// ---------- 挑戰盃 16強（v1.0.3） ----------
async function openCup(){
 if(window.__hideCasino)window.__hideCasino();
 $('lobby').classList.add('hidden');$('gameScreen').classList.add('hidden');
 $('recordsScreen').classList.add('hidden');$('campaignScreen').classList.add('hidden');
 $('cupScreen').classList.remove('hidden');renderCup();
 await syncCupFromServer();renderCup()} // 回賽程頁先同步主機狀態再畫樹枝圖
function cupGameForRound(cup){
 if(cup.type==='mixed')return GAMES.find(g=>g.id===cup.games[cup.round])||selectedGame;
 return GAMES.find(g=>g.id===cup.gameId)||selectedGame}
function startCupMatch(){ // 開打當前輪（不重開盃賽、不重置進度）
 if(!activeCup||activeCup.champion||activeCup.eliminated)return;
 game=cupGameForRound(activeCup);selectedGame=game;cupMatch=true;mode='ai';
 $('modeAI').classList.add('on');$('modeOnline').classList.remove('on');
 startAIGame(cupStageForRound(activeCup.round))}
window.cupContinueNext=function(){startCupMatch()};
function renderCup(){
 const cup=activeCup;
 $('trophyArea').innerHTML='';$('cupActionRow').innerHTML='';
 // v2.0.1：挑戰盃開始後「開始比賽」隱藏禁用，不能重開；進行中只有繼續比賽/退出挑戰盃
 const inProgress=!!cup&&!cup.champion&&!cup.eliminated;
 $('cupPlayBtn').classList.toggle('hidden',inProgress);
 $('cupPlayBtn').disabled=inProgress;
 $('cupResumeBtn').classList.toggle('hidden',!inProgress);
 $('cupExitBtn').classList.toggle('hidden',!cup);
 $('cupType').disabled=!!cup;
 if(!cup){$('cupStatus').textContent='尚未開始挑戰盃，選好類型按下方「開始比賽」';
  $('bracket').innerHTML='';$('cupPlayBtn').textContent='▶ 開始比賽';return}
 const typeName=cup.type==='mixed'?'綜合盃（每輪隨機棋種）':((GAMES.find(g=>g.id===cup.gameId)||{}).name||'')+'挑戰盃';
 if(cup.champion){
  $('cupStatus').textContent='🏆 '+typeName+' 冠軍！一路爬上來奪冠！';
  $('cupExitBtn').textContent='🚪 退出挑戰盃（結束這一屆，獎盃紀錄保留）';
  $('trophyArea').innerHTML='<div class="trophyBig">🏆</div><div style="text-align:center;font-size:28px;font-weight:900;color:#ffd76a">冠軍獎盃</div>';
  if(!$('cupScreen').classList.contains('hidden'))confettiBurst();
 }else if(cup.eliminated){
  $('cupStatus').textContent='💔 '+CUP_ROUNDS[cup.round]+'落敗（進度保留）・最佳成績 '+cupBestLabel(cup.bestRound,false);
  $('cupActionRow').innerHTML=
   '<button class="btn primary" id="cupRetryBtn">🔁 再挑戰這一輪</button>'
   +(cup.revives>0?'<button class="btn" id="cupReviveBtn">💖 復活晉級（剩'+cup.revives+'次）</button>':'');
  $('cupRetryBtn').onclick=()=>window.cupRetry();
  const rv=$('cupReviveBtn');if(rv)rv.onclick=()=>window.cupRevive();
 }else{
  const opp=cupOpponent(cup),g=cupGameForRound(cup);
  $('cupStatus').textContent=`${typeName}・${CUP_ROUNDS[cup.round]}：你 vs ${opp.name}（${stageName(cupStageForRound(cup.round))}）・${g.icon} ${g.name}`
   +(cup.revives>0?'・💖復活剩'+cup.revives+'次':'');
 }
 // 「開始比賽」只在未開始/已結束（新一屆）出現；進行中改「繼續比賽」，不會重新開始
 if(cup.champion||cup.eliminated)
  $('cupPlayBtn').textContent='▶ 開始比賽（新一屆挑戰盃）';
 else{const opp2=cupOpponent(cup);
  $('cupResumeBtn').textContent='▶ 繼續比賽・'+CUP_ROUNDS[cup.round]+(opp2?'（vs '+opp2.name+'）':'');
  $('cupExitBtn').textContent='🚪 退出挑戰盃（放棄這一屆進度）'}
 // 樹枝圖 v1.1.1：絕對定位等高框 + SVG 連線，全部由同一組座標常數算出，不歪斜
 const BW=210,BH=78,UNIT=92,GAPX=64,TOP=44;
 const colX=r=>r*(BW+GAPX);
 const centerY=(r,i)=>TOP+(i*Math.pow(2,r)+Math.pow(2,r-1))*UNIT;
 const W=4*BW+3*GAPX,H=TOP+8*UNIT+6;
 const nameHtml=(pl,m)=>{
  const isWin=m.winner&&m.winner.name===pl.name;
  const isLose=m.winner&&m.winner.name!==pl.name;
  return `<span class="cupName ${isWin?'winName':isLose?'loseName':''}">${pl.me?'⭐ ':''}${escHtml(pl.name)}${pl.me||pl.pending?'':('（'+stageName(pl.stage)+'）')}${isWin?' ✅':''}</span>`};
 let lines='',boxes='',heads='';
 CUP_ROUNDS.forEach((roundName,r)=>{
  const isCur=!cup.champion&&!cup.eliminated&&r===cup.round;
  heads+=`<div class="cupColHead ${isCur?'curRound':''}" style="left:${colX(r)}px;width:${BW}px">${r===3?'🏆 ':''}${roundName}${isCur?' ◀ 目前':''}</div>`;
  const slots=[8,4,2,1][r],matches=cup.bracket[r]||[];
  for(let i=0;i<slots;i++){
   const m=matches[i],cy=centerY(r,i);
   if(r<3){ // 連到下一輪第 floor(i/2) 場：橫出→垂直匯合→橫入，精確對齊框中心
    const x1=colX(r)+BW,xMid=x1+GAPX/2,x2=colX(r+1),py=centerY(r+1,Math.floor(i/2));
    const mine=m&&(m.a.me||m.b.me);
    const col=mine?'#37e08a':'#c99a5b',wd=mine?4:3;
    lines+=`<path d="M${x1},${cy} H${xMid} V${py} H${x2}" fill="none" stroke="${col}" stroke-width="${wd}"/>`;
   }
   const style=`left:${colX(r)}px;top:${cy-BH/2}px;width:${BW}px;height:${BH}px`;
   if(!m){boxes+=`<div class="cupMatch" style="${style}"><span class="cupName vsLine">待晉級</span></div>`;continue}
   const me=m.a.me||m.b.me;
   const scoreLine=m.winner?`<span class="cupScore">${escHtml(m.score||'勝')}${m.simulated?'（AI對AI）':''}・${escHtml(m.winner.name)}晉級</span>`
    :(me&&r===cup.round&&!cup.champion&&!cup.eliminated?'<span class="cupScore curScore">⚔️ 你這一場</span>':'');
   boxes+=`<div class="cupMatch ${me?'me':''} ${m.winner?'done':''}" style="${style}">${nameHtml(m.a,m)}<span class="cupName"><span class="vsLine">vs</span> ${nameHtml(m.b,m).replace('class="cupName ','class="')}</span>${scoreLine}</div>`;
  }
 });
 $('bracket').innerHTML=`<div class="cupTreeInner" style="width:${W}px;height:${H}px">`
  +`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${lines}</svg>${heads}${boxes}</div>`;
 // 自動捲到目前輪次欄位，晉級到哪一欄一眼看到，不用手動橫拉
 const focusRound=cup.champion?3:cup.round;
 requestAnimationFrame(()=>{const el=$('bracket');
  if(el)el.scrollLeft=Math.max(0,colX(focusRound)-12)});
}
function confettiBurst(){
 const colors=['#ffd76a','#e0483a','#37e08a','#3a86ff','#f6d743'];
 for(let i=0;i<60;i++){const el=document.createElement('div');el.className='confetti';
  el.style.left=Math.random()*100+'vw';el.style.background=colors[i%colors.length];
  el.style.animationDelay=(Math.random()*.8)+'s';document.body.appendChild(el);
  setTimeout(()=>el.remove(),3800)}}
$('cupBtn').onclick=openCup;
$('cupBackBtn').onclick=backLobby;
// v2.0.1「開始比賽」只在未開始/已結束時可按：建立新盃並直接開打16強。
// 挑戰盃進行中此鈕隱藏禁用，絕不重新開始；繼續打當前輪用「繼續比賽」。
$('cupPlayBtn').onclick=()=>{
 if(activeCup&&!activeCup.champion&&!activeCup.eliminated){renderCup();return}
 const type=$('cupType').value;
 activeCup=createCup(type,selectedGame.id);
 if(type==='mixed')activeCup.games=[0,1,2,3].map(()=>GAMES[Math.floor(Math.random()*GAMES.length)].id);
 saveCup();beep(880,.15);startCupMatch()};
$('cupResumeBtn').onclick=()=>startCupMatch();
$('cupExitBtn').onclick=async()=>{
 if(!activeCup)return;
 const msg=activeCup.champion?'確定退出挑戰盃嗎？這一屆結束，獎盃與紀錄會保留。'
  :activeCup.eliminated?'確定退出挑戰盃嗎？這一屆進度會清除（最佳成績與紀錄保留），之後可重新開始新一屆。'
  :'確定退出挑戰盃嗎？目前打到'+CUP_ROUNDS[activeCup.round]+'的進度會清除，之後可重新開始新一屆。紀錄與獎盃保留。';
 if(!await modal(msg,'確定退出挑戰盃','取消'))return;
 activeCup=null;cupMatch=false;saveCup();renderCup();beep(440,.12)};

renderLobby();
// 網址參數 ?game=象棋id&auto=1 可直接開局（截圖/測試用）
(function(){const q=new URLSearchParams(location.search);
 // v2.0.4 掃 QR Code 加入：QR 網址帶 ?join=1，iPad 開頁自動切連線模式並加入房間
 if(q.get('join')){if($('playerName').value==='玩家1')$('playerName').value='玩家2'} // 客端先輸入名字進賭城，之後背景加入連線
 const gid=q.get('game');
 if(gid){const g=GAMES.find(x=>x.id===gid);if(g){selectedGame=g;renderLobby();
  if(q.get('stage'))activeStage=+q.get('stage');
  if(q.get('auto'))setTimeout(()=>{game=selectedGame;cupMatch=false;startAIGame(activeStage)},300)}}})();
