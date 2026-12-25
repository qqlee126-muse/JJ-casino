// ===== v2.3.3 JJ 賭城（真精靈圖 2.5D斜向Q版像素＋滿版手機） 2.5D斜向Q版像素風：操控人物走賭城、各桌坐下玩、50000錢包依名字、UNO桌、拉霸/小瑪莉 =====
// 棋類一般桌/練功桌（段位）不算錢；挑戰盃、麻將、撲克、拉霸才結算。籌碼是遊戲點數、不是真錢。
(function(){
'use strict';
const $=id=>document.getElementById(id);
const fmt=n=>'$'+Math.round(n).toLocaleString('en-US');
/* v2.9.33 所有機台倍率：J爸在辦公室調，0%–200%，贏錢照倍率、輸照舊；
   拉霸/小瑪莉照舊乘進賠率表，其他桌結算贏錢乘倍率。存本機＋雲端同步，真人與AI同套 */
const RATE_DEFS=[['slot','🎰 拉霸機','拉霸機'],['mari','🍎 小瑪莉','小瑪莉'],
 ['mahjong','🀄 麻將','麻將'],['texas','♠️ 德州撲克','德州撲克'],
 ['big2','🂡 大老二','大老二'],['red','🔴 撿紅點','撿紅點'],
 ['uno','🌈 UNO','UNO'],['seven','7️⃣ 排七','排七'],
 ['arena','⚔️ 練功房','練功房'],['cup','🏆 挑戰盃','挑戰盃'],
 ['ghost','👻 抽鬼牌','抽鬼牌'],['solitaire','🃏 接龍','接龍'],
 ['blackjack','🃏 21點','21點'],
 ['dicebig','🎲 骰子猜大小','骰子猜大小'],['dicesum','🎲 骰子猜點數','骰子猜點數'],
 ['dicetriple','🎲 骰子豹子','骰子豹子'],
 ['bey','🌀 戰鬥陀螺X','戰鬥陀螺X']]; // v2.9.45 戰鬥陀螺X倍率 0%–200%
const clampRate=v=>Math.max(0,Math.min(2,Math.round((v==null||isNaN(Number(v))?1:Number(v))*100)/100));
function defaultRates(){const o={};RATE_DEFS.forEach(d=>o[d[0]]=1);return o}
function normRates(src){const o=defaultRates();
 if(src)RATE_DEFS.forEach(d=>{if(src[d[0]]>=0&&src[d[0]]<=2)o[d[0]]=clampRate(src[d[0]])});
 return o}
let payoutRates=defaultRates();
try{payoutRates=normRates(JSON.parse(localStorage.getItem('casinoPayoutV1')||'null'))}catch(e){}
function savePayoutRates(){try{localStorage.setItem('casinoPayoutV1',JSON.stringify(payoutRates))}catch(e){}}
function payoutPct(k){return Math.round((payoutRates[k]==null?1:payoutRates[k])*100)+'%'} // v2.9.35 倍率0%要顯示0%
function rateForGame(game){const d=RATE_DEFS.find(x=>x[2]===game);return d?(payoutRates[d[0]]==null?1:payoutRates[d[0]]):1}
window.__payoutRates=()=>Object.assign({},payoutRates);
window.__payoutRateFor=rateForGame;

/* ---------- 錢包（每人進賭城 50000，依名字存檔：離開存下來、再進來恢復） ---------- */
function normName(n){return String(n||'').trim().toLowerCase()||'玩家1'}
/* v2.9.34 假帳號清除名單：本機快取/主機紀錄/雲端合併都擋掉，不准復活 */
const BANNED_NAMES=new Set(['proof-9f3a','proof-repair-1']);
const isBannedName=n=>BANNED_NAMES.has(normName(n));
/* v2.9.9 錢包合併原則：本機有紀錄/待同步的錢包，永遠不能被雲端缺資料、
   $50,000 新帳號佔位、或舊 timestamp 覆蓋；雲端真的較新（別台玩過）才帶回來。 */
function isPlaceholderWallet(balance,stats){return Math.round(balance)===50000&&!stats}
function hasRealWallet(w){return !!w&&typeof w.balance==='number'&&(!isPlaceholderWallet(w.balance,w.stats)||!!w.welcomed)}
function mergeWalletDecision(local,cloud){ // local:{balance,stats,updatedAt,pendingSync,welcomed} cloud:{balance,stats,ts}|null
 if(!cloud)return 'upload'; // 雲端缺玩家（部署清空）→ 補傳本機
 if(local&&local.pendingSync)return 'upload'; // 未同步的本機結算不能被排行榜刷新蓋掉
 if(isPlaceholderWallet(cloud.balance,cloud.stats)&&hasRealWallet(local))return 'upload'; // 佔位50000不蓋真錢包
 if((cloud.ts||0)>(local.updatedAt||0))return 'adopt'; // 別台真的較新
 if((local.updatedAt||0)>(cloud.ts||0))return 'upload';
 return 'none'}
window.__mergeWalletDecision=mergeWalletDecision;
/* v2.9.10 一次性充值憑證（主管感謝測試）：伺服器登入/同步時發放，客端記已領 credit id。
   本機真錢包未領→本機 +金額；換裝置新錢包→採雲端已含充值金額只記已領，不重複加。 */
function walletCreditIds(w){return w&&Array.isArray(w.credits)?w.credits.slice():[]}
function showCreditToast(g){setTimeout(()=>{const _a=Math.round(g.amount||0);
 toast('<div class="settleAmt '+(_a>=0?'win':'lose')+'">'+(_a>=0?'+':'−')+fmt(Math.abs(_a))+'</div>'
 +'<div class="settleLabel">'+(g.label||'🎁 主管感謝測試，充值 '+fmt(g.amount))+'</div>'
 +'<div class="settleBal">錢包餘額 '+fmt(wallet.balance)+'</div>',5600);
 if(_a>0)coinBurst()},600)}
function applyCreditGrants(grants,addToLocal,delayToast){ // 回傳實際套用的筆數
 if(!Array.isArray(grants)||!grants.length)return 0;
 if(!Array.isArray(wallet.credits))wallet.credits=[];
 let applied=0;
 grants.forEach(g=>{if(!g||!g.id||wallet.credits.includes(g.id))return;
  wallet.credits.push(g.id);applied++;
  // v2.9.31 target型補回直接恢復成目標金額：補額是照雲端基準算的，
  // 本機基準不同（iPad只剩50,000）只加補額會少一截又上傳蓋回雲端
  let add=Math.round(g.amount||0);
  if(g.admin){/* v2.9.32 管理員調整照差額套（可加可減），不照target硬設，玩過的錢不吃掉 */}
  else if(g.target)add=Math.max(0,g.target-Math.round(wallet.balance));
  if(addToLocal)wallet.balance=Math.max(0,Math.round(wallet.balance)+add);
  if(add>0||g.admin){const gg=Object.assign({},g,{amount:add});
   if(delayToast)setTimeout(()=>showCreditToast(gg),delayToast);else showCreditToast(gg)}});
 if(applied){wallet.welcomed=true;saveWallet();updateWalletHUD()}
 return applied}
window.__applyCreditGrants=applyCreditGrants;
let profiles={};
try{profiles=JSON.parse(localStorage.getItem('casinoProfilesV1')||'{}')||{}}catch(e){profiles={}}
let curName='';let nameConfirmed=false;
try{nameConfirmed=localStorage.getItem('casinoNameConfirmed')==='1'}catch(e){}
try{curName=localStorage.getItem('casinoLastName')||''}catch(e){}
if(!curName){const pn=document.getElementById('playerName');curName=(pn&&pn.value)||'玩家1'}
let wallet=null;
const IS_GUEST=new URLSearchParams(location.search).get('join');
window.__isGuest=!!IS_GUEST;
let walletReady=false; // 客端先向主機恢復金額，才開始同步，避免本機舊金額蓋掉主機

/* v2.9.5 帳號密碼：名字＋密碼保護錢包。雲端有設定就向雲端驗（密碼雜湊存主機），
   沒雲端就本機雜湊驗；舊玩家下次登入設定密碼；改名密碼跟著走。 */
let authToken='';try{authToken=sessionStorage.getItem('casinoAuthToken')||''}catch(e){}
let authedName='';try{authedName=sessionStorage.getItem('casinoAuthedName')||''}catch(e){}
async function sha256Hex(txt){
 try{const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(txt));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}catch(e){
  let h1=0x811c9dc5,h2=0x01000193;const str=String(txt);
  for(let i=0;i<str.length;i++){h1=Math.imul(h1^str.charCodeAt(i),0x01000193)>>>0;
   h2=Math.imul(h2+str.charCodeAt(i),0x85ebca6b)>>>0}
  return h1.toString(16).padStart(8,'0')+h2.toString(16).padStart(8,'0')}}
function markAuthed(name,token){authedName=name;authToken=token||authToken;
 try{sessionStorage.setItem('casinoAuthedName',name);
     if(authToken)sessionStorage.setItem('casinoAuthToken',authToken)}catch(e){}}
function isAuthed(name){return normName(authedName)===normName(name)}
async function localPwCheck(name,pw){ // 本機驗證/第一次設定（profile 還沒載入時先看 profiles）
 const prof=profiles[normName(name)];
 if(prof&&prof.pwHash){return (await sha256Hex((prof.pwSalt||'')+':'+pw))===prof.pwHash
   ?{ok:true}:{ok:false,error:'密碼不對，再試一次'}}
 return {ok:true,needSet:true};
}
async function localPwSet(name,pw){const prof=profiles[normName(name)];if(!prof)return;
 prof.pwSalt=Math.random().toString(36).slice(2,10);
 prof.pwHash=await sha256Hex(prof.pwSalt+':'+pw);
 try{localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles))}catch(e){}}
async function cloudAuth(name,pw,localSnap){ // 回傳 null=沒雲端/連不上（改本機驗）；{ok:false,error} 擋下
 let base='';try{base=cloudBase()}catch(e){}
 if(!base)return null;
 try{const r=await fetch(base+'/api/auth',{method:'POST',
   headers:{'Content-Type':'application/json'},
   // v2.9.9 雲端被清空時帶本機錢包去重建，不能先建50000佔位再蓋回本機
   body:JSON.stringify({name,password:pw,local:localSnap||undefined})});
  const j=await r.json().catch(()=>null);
  if(j&&j.ok)return j;
  if(j&&j.error==='wrong-password')return {ok:false,error:'密碼不對，這個名字已經有人設定密碼了'};
  if(j&&j.error==='password-too-short')return {ok:false,error:'密碼至少 4 個字'};
  return null; // 舊雲端還沒更新：先本機驗，不擋玩
 }catch(e){return null}
}
function loadProfile(name){
 const key=normName(name);
 if(!profiles[key]){
  // 舊版單一錢包遷移進目前名字（不重發、不遺失）
  let legacy=null;
  try{legacy=JSON.parse(localStorage.getItem('casinoWalletV1')||'null')}catch(e){}
  profiles[key]=(legacy&&typeof legacy.balance==='number'&&Object.keys(profiles).length===0)
   ?Object.assign({balance:50000,bet:100,buyin:5000,welcomed:false},legacy)
   :{balance:50000,bet:100,buyin:5000,welcomed:false};
 }
 wallet=profiles[key];wallet.name=name;curName=name;
 if(!Array.isArray(wallet.credits))wallet.credits=[]; // v2.9.10 已領充值清單跟著錢包
 if(![5000,20000,50000].includes(wallet.buyin))wallet.buyin=wallet.buyin>=10000?20000:5000; // v2.4.2 德州買入加大，舊選擇對應新檔
 try{localStorage.setItem('casinoLastName',name)}catch(e){}
 return wallet;
}
loadProfile(curName);
/* v2.5.8 使用者定案：全部人金額重置——真人所有名字回$50,000、明細紀錄清掉，只做一次 */
const LB_RESET_TS=1797986460000; // 2026-12-23 08:41 重置點，AI 也從這時重新起跑
try{if(localStorage.getItem('casinoReset258')!=='1'){
 Object.values(profiles).forEach(pr=>{if(pr&&typeof pr==='object'){pr.balance=50000;pr.stats=null;pr.updatedAt=Date.now()}});
 localStorage.removeItem('casinoWeeklyClaimed');
 localStorage.setItem('casinoReset258','1');
 localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles));
 localStorage.setItem('casinoWalletV1',JSON.stringify(wallet));
}}catch(e){}
let hostSyncTimer=null;
function saveWallet(){
 wallet.updatedAt=Date.now();wallet.pendingSync=true; // v2.9.9 結算先標待同步，上傳成功才清
 try{localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles));
     localStorage.setItem('casinoWalletV1',JSON.stringify(wallet))}catch(e){}
 // 同步一份到主機（借紀錄通道存 profile 快照，紀錄頁會濾掉不顯示）：
 // iPad 換裝置/清快取後，用同名字進來可從主機恢復金額。結算當下就存，不等離開。
 if(!walletReady)return;
 clearTimeout(hostSyncTimer);
 hostSyncTimer=setTimeout(()=>syncProfileToHost(false),350);
}
function markWalletSynced(){wallet.pendingSync=false;
 try{localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles))}catch(e){}}
function syncProfileToHost(keepalive){if(window.__beyPvpLock)return; // v2.9.46 PvP託管中不准舊錢包上傳蓋掉扣注
 try{cloudSyncNow(false)}catch(e){}
 try{
  const entry={id:'casino-profile-'+normName(curName)+'-'+(wallet.updatedAt||Date.now()),ts:wallet.updatedAt||Date.now(),
   gameId:'casino-profile',gameName:'賭城錢包',mode:'錢包',players:[curName],
   profileName:curName,balance:wallet.balance,bet:wallet.bet,buyin:wallet.buyin,skin:wallet.skin||'jj',stats:wallet.stats||null,credits:walletCreditIds(wallet),stockFavs:stockFavs(),stockFavsAt:wallet.stockFavsAt||0,stockPhone:!!wallet.stockPhone,stockPhoneAt:wallet.stockPhoneAt||0,authToken:authToken||undefined,
   winner:-1,result:'draw',score:'',durationSec:0,moves:0};
  fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({entry}),keepalive:!!keepalive}).catch(()=>{});
 }catch(e){}
}
async function restoreProfileFromHost(name,force){
 try{
  const r=await(await fetch('/api/records')).json();
  if(!r||!r.ok||!Array.isArray(r.records))return false;
  const mine=r.records.filter(e=>e&&!e.deleted&&String(e.id||'').indexOf('casino-profile-'+normName(name))===0
   &&typeof e.balance==='number'&&(e.ts||0)>=LB_RESET_TS).sort((a,b)=>(b.ts||0)-(a.ts||0))[0]; // 重置前舊金額不恢復
  // v2.9.9 不再 force 覆蓋：待同步本機、或本機真錢包遇到50000佔位快照，一律保留本機
  if(mine&&mine.stockPhone&&!wallet.stockPhone){wallet.stockPhone=true;wallet.stockPhoneAt=mine.stockPhoneAt||Date.now();
   try{localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles))}catch(e){} updateStockPhoneBtn()}
  if(mine&&!wallet.pendingSync&&(mine.ts||0)>(wallet.updatedAt||0)
     &&!(isPlaceholderWallet(mine.balance,mine.stats)&&hasRealWallet(wallet))){
   wallet.balance=mine.balance;
   if(mine.bet)wallet.bet=mine.bet;
   if(mine.buyin)wallet.buyin=[5000,20000,50000].includes(mine.buyin)?mine.buyin:(mine.buyin>=10000?20000:5000);
   if(mine.skin)wallet.skin=mine.skin;
   if(mine.stats)wallet.stats=mine.stats;
   if(Array.isArray(mine.credits))wallet.credits=[...new Set([...walletCreditIds(wallet),...mine.credits])];
   wallet.welcomed=true;wallet.updatedAt=mine.ts;saveWallet();wallet.updatedAt=mine.ts;updateWalletHUD();
   return true;
  }
 }catch(e){}
 return false;
}
function switchProfile(name){
 name=String(name||'').trim()||'玩家1';
 if(normName(name)===normName(curName)){curName=name;return wallet}
 saveWallet(); // 離開舊名字先存
 loadProfile(name);updateWalletHUD();
 walletReady=false;restoreProfileFromHost(name,IS_GUEST).then(()=>{walletReady=true;saveWallet();updateWalletHUD()});
 return wallet;
}
window.addEventListener('pagehide',()=>{saveWallet();syncProfileToHost(true)});
document.addEventListener('visibilitychange',()=>{
 if(document.visibilityState==='hidden'){saveWallet();syncProfileToHost(true)}});
const settledKeys=new Set();
let toastTimer=null;
function toast(html,ms){
 let el=$('settleToast');
 if(!el){el=document.createElement('div');el.id='settleToast';document.body.appendChild(el)}
 el.innerHTML=html;el.classList.add('on');
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('on'),ms||3400);
}
function updateWalletHUD(){
 document.querySelectorAll('.walletAmt').forEach(el=>el.textContent=fmt(wallet.balance));
 const h=$('walletHud');if(h)h.innerHTML='💰 <span class="walletAmt">'+fmt(wallet.balance)+'</span>';
 const cn=$('casinoName');if(cn)cn.textContent='👤 '+curName;
 if(typeof updateStockPhoneBtn==='function')updateStockPhoneBtn();
 if(typeof updateAvatar==='function')updateAvatar()
}
function applyDelta(amt,formula,label){
 amt=Math.round(amt);
 let applied=amt;
 if(amt<0&&-amt>wallet.balance)applied=-wallet.balance; // 餘額不低於 0
 wallet.balance+=applied;
 let refill='';
 if(wallet.balance<=0){wallet.balance=50000;refill='<br>💝 沒錢了，賭城免費補你 '+fmt(50000)+'，繼續玩！'}
 saveWallet();updateWalletHUD();
 const cls=applied>0?'win':applied<0?'lose':'draw';
 const sign=applied>0?'+':applied<0?'−':'±';
 toast('<div class="settleAmt '+cls+'">'+sign+fmt(Math.abs(applied)).slice(0)+'</div>'
  +(label?'<div class="settleLabel">'+label+'</div>':'')
  +(formula?'<div class="settleFormula">'+formula+'</div>':'')
  +'<div class="settleBal">錢包餘額 '+fmt(wallet.balance)+refill+'</div>');
 if(applied>0)coinBurst();
 return applied;
}
// 每局只結算一次：key 相同直接跳過（防重玩/退出/返回重複扣款）
function settleOnce(key,amt,formula,label){
 if(settledKeys.has(key))return 0;
 settledKeys.add(key);
 const game=gameFromLabel(label),rate=rateForGame(game);
 if(amt>0&&rate!==1){const scaled=Math.round(amt*rate);
  formula=(formula?formula+'・':'')+'主管倍率 '+Math.round(rate*100)+'%：'+fmt(amt)+' → '+fmt(scaled);
  amt=scaled}
 const applied=applyDelta(amt,formula,label);
 recordStat(game,applied);
 return applied;
}
/* v2.5.8 排行榜明細：真人逐局記錄（本週起，過去沒記錄的不假裝） */
const STAT_GAMES=['拉霸機','小瑪莉','麻將','德州撲克','大老二','撿紅點','UNO','排七','練功房','挑戰盃','抽鬼牌','接龍','21點','骰子猜大小','骰子猜點數','骰子豹子','戰鬥陀螺X'];
function gameFromLabel(label){const t=String(label||'');
 for(const g of STAT_GAMES)if(t.includes(g))return g;
 return null}
function dayKey(ts){const d=new Date(ts);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function recordStat(game,delta){
 if(!game||typeof delta!=='number'||!isFinite(delta))return;
 delta=Math.round(delta);
 if(!wallet.stats||typeof wallet.stats!=='object')wallet.stats={since:Date.now(),games:{},days:{},recent:[]};
 const st=wallet.stats;st.games=st.games||{};st.days=st.days||{};st.recent=st.recent||[];
 const g=st.games[game]||(st.games[game]={n:0,w:0,l:0,d:0,net:0});
 g.n++;if(delta>0)g.w++;else if(delta<0)g.l++;else g.d++;g.net+=delta;
 const dk=dayKey(Date.now());st.days[dk]=(st.days[dk]||0)+1;
 st.dayGames=st.dayGames||{};const dg=(st.dayGames[dk]=st.dayGames[dk]||{});
 const de=dg[game]||(dg[game]={n:0,net:0});de.n++;de.net+=delta; // v2.8.9 主管查今日/本週各機台帳
 Object.keys(st.days).forEach(k=>{if(Date.now()-new Date(k+'T00:00:00').getTime()>62*86400000){delete st.days[k];delete st.dayGames[k]}});
 st.recent.unshift({t:Date.now(),game,delta});st.recent=st.recent.slice(0,8);
 saveWallet();
 /* v2.9.14 福利buff：廣播哪台/哪桌，10分鐘內該處贏錢額外+10%真的入帳（刷新不疊加） */
 let promoBonus=0;
 try{if(delta>0&&typeof activePromo!=='undefined'&&activePromo&&activePromo.game===game
   &&Date.now()<activePromo.until){
  promoBonus=Math.round(delta*(activePromo.pct||10)/100);
  if(promoBonus>0){wallet.balance+=promoBonus;g.net+=promoBonus;
   if(de)de.net+=promoBonus;st.recent[0].delta+=promoBonus;
   saveWallet();updateWalletHUD();
   setTimeout(()=>toast('<div class="settleAmt win">+'+fmt(promoBonus)+'</div>'
    +'<div class="settleLabel">🔥 福利加碼：'+game+'贏錢 +'+(activePromo.pct||10)+'%</div>'
    +'<div class="settleBal">錢包餘額 '+fmt(wallet.balance)+'</div>',4200),1000);
  }}}catch(e){}
 try{autoWinBroadcast(curName,wallet.skin||'jj',game,delta+promoBonus,false)}catch(e){} // v2.9.14 真人淨贏超過門檻自動廣播
}
window.__recordStat=recordStat;
function coinBurst(){
 for(let i=0;i<22;i++){const s=document.createElement('div');s.className='coinFx';s.textContent='🪙';
  s.style.left=(38+Math.random()*24)+'vw';s.style.top='38vh';
  s.style.setProperty('--dx',(Math.random()*260-130)+'px');
  s.style.setProperty('--dy',(-60-Math.random()*180)+'px');
  document.body.appendChild(s);setTimeout(()=>s.remove(),1150)}
}
window.__casinoToast=toast;
window.__wallet={get balance(){return wallet.balance},get bet(){return wallet.bet},
 get buyin(){return wallet.buyin},
 setBet(b){wallet.bet=b;saveWallet()},setBuyin(b){wallet.buyin=b;saveWallet()},
 fmt,updateHUD:updateWalletHUD,toast,switchProfile,get name(){return curName},get skin(){return wallet.skin||'jj'}};
window.__settleOnce=settleOnce;
window.__walletDebit=function(amt){ // 拉霸/德州買入先扣，餘額不足回 false
 if(wallet.balance<amt)return false;
 wallet.balance-=amt;saveWallet();updateWalletHUD();return true};
window.__walletCredit=function(amt,formula,label){return applyDelta(amt,formula,label)};
window.__walletRefill=function(){wallet.balance=50000;saveWallet();updateWalletHUD();
 toast('<div class="settleAmt win">+'+fmt(50000)+'</div><div class="settleLabel">💝 賭城免費補滿，繼續玩！</div>')};
/* v2.7.8 客訴補償：J爸玩德州時更新程式，桌上籌碼不見，一次性補 $30,000，只補一次 */
function maybeCompensate278(delay){
 if(normName(curName)!=='j爸')return false;
 let flagged=false;
 try{flagged=localStorage.getItem('casinoComp278')==='j爸'}catch(e){}
 if(wallet.comp278||flagged){wallet.comp278=true;return false}
 wallet.comp278=true;wallet.balance+=30000;saveWallet();updateWalletHUD();
 try{localStorage.setItem('casinoComp278','j爸')}catch(e){}
 setTimeout(()=>{toast('<div class="settleAmt win">+'+fmt(30000)+'</div>'
  +'<div class="settleLabel">客訴補償 $30,000 已入帳</div>'
  +'<div class="settleFormula">德州更新時不見的籌碼，補給你</div>'
  +'<div class="settleBal">錢包餘額 '+fmt(wallet.balance)+'</div>',5200);coinBurst()},delay||1200);
 return true;
}
window.__maybeCompensate278=maybeCompensate278;
if(nameConfirmed)maybeCompensate278(1500);

/* ---------- 賭城場景 ---------- */
const W=2600,H=6170; // v2.9.46 陀螺競技場放空加大，下方區域整體下移 // v2.9.21 場地加大：桌距拉開、走道更寬
// type: chess(休閒,不算錢) train(練功段位,不算錢) cup(盃賽算錢) money(麻將/撲克算錢) texas(買入) slot counter
const TABLES=[
 // 櫃檯區（最上面）
 {id:'cup',   name:'挑戰盃', sub:'🏆 盃賽・贏錢輸錢', icon:'🏆', x:360, y:470, w:330,h:150, kind:'counter', act:'cup', color:'#8a5a10'},
 {id:'train', name:'練功桌', sub:'段位闖關・不算錢', icon:'🏯', x:1050, y:470, w:360,h:150, kind:'train', color:'#2e6e4e'},
 {id:'online',name:'雙人連線',sub:'📷 iPad 掃 QR', icon:'📷', x:1740,y:470, w:330,h:150, kind:'counter', act:'online', color:'#2456a6'},
 // 棋類區（休閒桌不算錢）
 {id:'xiangqi',name:'明棋', sub:'象棋・休閒桌', icon:'帥', x:360, y:900, w:330,h:170, kind:'chess', color:'#a83a22'},
 {id:'banqi',  name:'暗棋', sub:'台灣暗棋・休閒桌', icon:'暗', x:1050, y:900, w:330,h:170, kind:'chess', color:'#4a2d72'},
 {id:'gomoku', name:'五子棋',sub:'休閒桌', icon:'五', x:1740,y:900, w:330,h:170, kind:'chess', color:'#5a6e1e'},
 {id:'chess',  name:'西洋棋',sub:'休閒桌', icon:'♟', x:360, y:1280,w:330,h:170, kind:'chess', color:'#5a4632'},
 {id:'go',     name:'圍棋', sub:'9路・休閒桌', icon:'⚫', x:1050, y:1280,w:330,h:170, kind:'chess', color:'#8a6a35'},
 {id:'reversi',name:'黑白棋',sub:'休閒桌', icon:'◐', x:1740,y:1280,w:330,h:170, kind:'chess', color:'#2c4a3a'},
 // 麻將
 {id:'seven',  name:'排七',   sub:'由7開始・算錢', icon:'7️⃣', x:360, y:1680,w:330,h:170, kind:'money', act:'seven', color:'#6e4a1f'},
 {id:'mahjong',name:'麻將16張',sub:'台灣16張・算錢', icon:'🀄', x:1050, y:1680,w:460,h:200, kind:'money', act:'mahjong', color:'#17663a'},
 {id:'blackjack',name:'21點',sub:'🃏 vs莊家・算錢', icon:'🃏', x:1740, y:1680,w:330,h:170, kind:'blackjack', act:'blackjack', color:'#0f5132'}, // v2.9.35
 // 撲克區
 {id:'big2',   name:'大老二', sub:'撲克・算錢', icon:'🂡', x:360, y:2080,w:330,h:170, kind:'money', act:'big2', color:'#14532d'},
 {id:'red',    name:'撿紅點', sub:'撲克・算錢', icon:'🔴', x:1050, y:2080,w:330,h:170, kind:'money', act:'red', color:'#7a1f1f'},
 {id:'sol',    name:'接龍',   sub:'撲克・算錢', icon:'🃏', x:1740,y:2080,w:330,h:170, kind:'money', act:'sol', color:'#1f4a6e'},
 {id:'oldmaid',name:'抽鬼牌', sub:'撲克・算錢', icon:'👻', x:360, y:2460,w:330,h:170, kind:'money', act:'oldmaid', color:'#4a2d72'},
 {id:'uno',    name:'UNO',    sub:'彩色牌・算錢', icon:'🌈', x:1050, y:2460,w:330,h:170, kind:'money', act:'uno', color:'#1d5fa8'},
 {id:'texas',  name:'德州撲克',sub:'買入籌碼・算錢', icon:'♠️', x:1740,y:2460,w:330,h:170, kind:'texas', act:'texas', color:'#0f5132'},
 // 骰子區 v2.9.39 三台
 {id:'dice-big',name:'骰子猜大小',sub:'🎲 大11-17・小4-10・豹子通吃',icon:'🎲',x:360,y:2700,w:330,h:170,kind:'dice',act:'big',color:'#7a1f3a'},
 {id:'dice-sum',name:'骰子猜點數',sub:'🎲 押總點數4-17・難中賠高',icon:'🎲',x:1050,y:2700,w:330,h:170,kind:'dice',act:'sum',color:'#1f4a8a'},
 {id:'dice-triple',name:'骰子豹子',sub:'🎲 三顆一樣・指定賠200倍',icon:'🎲',x:1740,y:2700,w:330,h:170,kind:'dice',act:'triple',color:'#5a1f7a'},
];
const SLOT_Y=2860;
const slots=[210,600,1500,1890].map((x,i)=>({id:'slot'+i,name:'拉霸機',sub:'🎰 拉霸區',icon:'🎰',
 x:x,y:SLOT_Y,w:210,h:190,kind:'slot',color:['#8a1f3a','#1f4a8a','#3a6e1f','#5a1f7a'][i]}));
const mariTable={id:'mari',name:'小瑪莉台',sub:'🍎 經典水果機',icon:'🍎',x:1050,y:SLOT_Y,w:340,h:200,kind:'mari',color:'#8a5a10'};
const beyTable={id:'bey',name:'戰鬥陀螺X',sub:'🌀 玩家vs玩家・固定下注5萬',icon:'🌀',x:1050,y:3200,w:760,h:320,kind:'bey',color:'#1f4a8a'}; // v2.9.46 競技場加大
const wardrobe={id:'wardrobe',name:'換角色',sub:'👕 更衣室・換外觀',icon:'👕',x:420,y:3200,w:320,h:140,kind:'wardrobe',color:'#7d3c98'};
const arenaDoor={id:'arena',name:'練功房',sub:'⚔️ 打怪賺錢・一隻$100',icon:'⚔️',x:1680,y:3200,w:360,h:150,kind:'arena',color:'#8a1f1f'};
const boardSign={id:'leaderboard',name:'排行榜',sub:'🏆 錢最多前10名・每週一結算',icon:'🏆',x:1050,y:3200,w:320,h:140,kind:'board',color:'#8a5a10'};
const jukebox={id:'jukebox',name:'點唱機',sub:'🎵 手機音樂・廣播',icon:'🎵',x:850,y:3380,w:260,h:120,kind:'jukebox',color:'#8a1f5a'};
/* v2.8.3 門口辦公室：入口右下，走進去天花板變透明；監視器電腦＋主管 */
const OFFICE={x:1430,y:3330,w:620,h:360};
const officeCctv={id:'office-cctv',name:'監視器電腦',sub:'🖥️ 6個鏡頭・含門口街道',icon:'🖥️',x:1600,y:3505,w:220,h:90,kind:'cctv',color:'#2456a6'};
const officeMgr={id:'office-mgr',name:'主管',sub:'🧑‍💼 問哪台機台賠最多',icon:'🧑‍💼',x:1900,y:3505,w:220,h:90,kind:'manager',color:'#26324a'};
function inOffice(px,py){return px>OFFICE.x&&px<OFFICE.x+OFFICE.w&&py>OFFICE.y&&py<OFFICE.y+OFFICE.h}
const statue={id:'statue',name:'機器貓雕像',sub:'📷 點我開 QR 連線',icon:'🗿',x:1270,y:3570,w:230,h:150,kind:'statue',color:'#5a7a8a'};
/* v2.9.18 股票觀看室：左邊一個門，70年代證券行像素風（復古木桌/老螢幕牆/跑馬燈/紙本行情表/老電話/暖黃燈） */
const STOCK={x:50,y:3330,w:620,h:360};
const stockWall={id:'stock-wall',name:'行情牆',sub:'📈 加權指數・成交量前10',icon:'📈',x:360,y:3420,w:560,h:90,kind:'stock',color:'#7a1f1f'};
const stockNpc={id:'stock-npc',name:'股票行動購',sub:'🧑‍💼 營業員推銷・點我',icon:'📱',x:578,y:3652,w:120,h:90,kind:'stock',color:'#8a1f3a'};
const stockPc={id:'stock-pc',name:'看盤電腦',sub:'🖥️ 查股價・我的最愛',icon:'🖥️',x:360,y:3610,w:300,h:90,kind:'stock',color:'#5a3a1a'};
function inStock(px,py){return px>STOCK.x&&px<STOCK.x+STOCK.w&&py>STOCK.y&&py<STOCK.y+STOCK.h}
let stockData={index:null,top:[],favs:{},fetchedAt:0,err:''};
let stockFetchAt=0;
function stockFavs(){if(!Array.isArray(wallet.stockFavs))wallet.stockFavs=[];return wallet.stockFavs}
/* v2.9.19 股票行動購：一次性 $500,000，買過右下手機隨時看股票；旗標跟帳號走、只扣一次 */
const STOCK_PHONE_PRICE=500000;
function hasStockPhone(){return !!(wallet&&wallet.stockPhone)}
function updateStockPhoneBtn(){
 let b=$('stockPhoneBtn');
 if(!hasStockPhone()){if(b)b.remove();return}
 if(!b){b=document.createElement('button');b.id='stockPhoneBtn';b.type='button';
  b.innerHTML='📱<span>股票</span>';b.title='股票行動購：看股票';
  b.onclick=()=>openStockPanel(true);document.body.appendChild(b)}
 b.classList.toggle('hidden',false);
}
function buyStockPhone(){
 if(hasStockPhone())return {ok:true,already:true};
 if(wallet.balance<STOCK_PHONE_PRICE)return {ok:false,error:'insufficient'};
 wallet.balance-=STOCK_PHONE_PRICE;wallet.stockPhone=true;wallet.stockPhoneAt=Date.now();
 saveWallet();updateWalletHUD();updateStockPhoneBtn();
 return {ok:true};
}
window.__buyStockPhone=buyStockPhone;window.__hasStockPhone=hasStockPhone;window.__updateStockPhoneBtn=updateStockPhoneBtn;
async function fetchStockData(force){
 const now=Date.now(); if(!force&&now-stockFetchAt<25000)return; stockFetchAt=now;
 const base=cloudBase()||'https://jj-casino.onrender.com';
 try{
  const codes=['t00'].concat(stockFavs().map(f=>f.code));
  const [q,top]=await Promise.all([
   fetchTimeout(base+'/api/stock?codes='+encodeURIComponent(codes.join(',')),{},10000).then(r=>r.json()).catch(()=>null),
   fetchTimeout(base+'/api/stock/top',{},10000).then(r=>r.json()).catch(()=>null)]);
  if(q&&q.quotes){stockData.index=q.quotes.find(x=>x.code==='t00')||stockData.index;
   q.quotes.forEach(x=>{if(x.code!=='t00')stockData.favs[x.code]=x});
   stockData.fetchedAt=q.fetchedAt||now;stockData.err=q.error||''}
  if(top&&top.top)stockData.top=top.top;
 }catch(e){stockData.err='連不上雲端，顯示最後資料'}
}
window.__fetchStockData=fetchStockData;
/* v2.9.17 傳送門：連其他遊戲（先開門，贏錢帶回錢包之後再接；回賭城錢包不變） */
const PORTALS=[
 {id:'portal-brawl',name:'火材人大亂鬥',sub:'🥊 格鬥傳送門',icon:'🥊',x:360,y:3920,w:330,h:170,kind:'portal',color:'#8a1f3a',url:'games/stickman/index.html?v=2951'},
 {id:'portal-sengoku',name:'戰國傳說',sub:'⚔️ 戰國傳送門',icon:'⚔️',x:1050,y:3920,w:330,h:170,kind:'portal',color:'#1f4a8a',url:'games/sengoku/index.html?v=2951'},
 {id:'portal-assault',name:'JJ雙人突擊',sub:'🔫 突擊傳送門・即將開放',icon:'🔫',x:1740,y:3920,w:330,h:170,kind:'portal',color:'#3a6e1f',url:null},
];
const ALL=TABLES.concat(slots,[mariTable,beyTable,wardrobe,arenaDoor,boardSign,jukebox,officeCctv,officeMgr,statue,stockWall,stockPc,stockNpc],PORTALS);
/* v2.9.21 場地加大重排：欄距 690→870、行距 380→500，走道更寬不擠 */
(function(){
 const col={360:430,1050:1300,1740:2170};
 const row={470:520,900:1020,1280:1520,1680:2020,2080:2520,2460:3020,2700:3520}; // v2.9.39 骰子列
 TABLES.forEach(tb=>{tb.x=col[tb.x]||tb.x;tb.y=row[tb.y]||tb.y});
 slots.forEach((s,i)=>{s.x=[260,720,1880,2340][i];s.y=4020});
 mariTable.x=1300;mariTable.y=4020;
 wardrobe.x=430;wardrobe.y=4450;boardSign.x=1300;boardSign.y=4450;arenaDoor.x=2170;arenaDoor.y=4450;
 beyTable.x=430;beyTable.y=4980; // v2.9.50 競技場搬到換角色(430,4450)下面空曠處，不擠排行榜(1300,4450)
 jukebox.x=1080;jukebox.y=5570;statue.x=2050;statue.y=5150; // v2.9.46 雕像/點唱機移開競技場周圍
 STOCK.x=60;STOCK.y=5400;OFFICE.x=1780;OFFICE.y=5400;
 stockWall.x=370;stockWall.y=5490;stockPc.x=370;stockPc.y=5680;stockNpc.x=588;stockNpc.y=5722;
 officeCctv.x=1950;officeCctv.y=5575;officeMgr.x=2250;officeMgr.y=5575;
 PORTALS.forEach((pt,i)=>{pt.x=[430,1300,2170][i];pt.y=5940});
})();
const TRAIN_GAMES=[['xiangqi','明棋'],['banqi','暗棋'],['gomoku','五子棋'],['chess','西洋棋'],['go','圍棋'],['reversi','黑白棋']];
let trainSel='xiangqi';
/* 換角色清單（資料驅動）：使用者給圖後加一筆 {id,name,sprite,ready:true} 即可。
   外觀原則：乾淨Q版大頭小身、圓潤柔和漸層輕微像素邊、不要細緻寫實/方塊鋸齒/白底殘留；
   四名角色高度統一；一個身體臉不分離、移動臉方向一致。
   女法師：左手法杖、右手外側可見、斗篷補滿。鳥弓：沒手兩翅膀、左腳抓弓右翅拉弦。
   劍士：左右手不自行翻、盾黏手上。怪物：也可選、也可當賭城客人（坐桌/走動）。 */
const CHARACTERS=[
 {id:'jj',name:'JJ',sprite:'jj-idle-s',ready:true,dir:true,note:'八方向轉身＋腳步動畫'},
 {id:'mage',name:'女法師',sprite:'mage',ready:true,dir8:true,note:'主角・八方向・左手法杖斗篷'},
 {id:'bird',name:'鳥弓',sprite:'bird',ready:true,dir8:true,note:'主角・八方向・兩翅膀抓弓'},
 {id:'swordsman',name:'劍士',sprite:'swordsman',ready:true,dir8:true,note:'主角・八方向・劍與騎士盾'},
 {id:'hero-knight',name:'騎士',sprite:'hero-knight',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'hero-mage',name:'勇者法師',sprite:'hero-mage',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'hero-elf',name:'精靈弓手',sprite:'hero-elf',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'hero-ninja',name:'忍者',sprite:'hero-ninja',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'hero-priest',name:'女祭司',sprite:'hero-priest',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'hero-berserker',name:'狂戰士',sprite:'hero-berserker',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'hero-alchemist',name:'煉金術師',sprite:'hero-alchemist',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'hero-paladin',name:'聖騎士',sprite:'hero-paladin',ready:true,dir8:true,note:'勇者・八方向＋走路圖'},
 {id:'panda-chef',name:'熊貓廚師',sprite:'panda-chef',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'fox-girl',name:'狐狸娘',sprite:'fox-girl',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'robot-boy',name:'機器人男孩',sprite:'robot-boy',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'pirate-cat',name:'海盜貓',sprite:'pirate-cat',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'frog-prince',name:'青蛙王子',sprite:'frog-prince',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'bunny-magician',name:'兔子魔術師',sprite:'bunny-magician',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'penguin-waiter',name:'企鵝服務生',sprite:'penguin-waiter',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'baby-dragon',name:'小龍',sprite:'baby-dragon',ready:true,dir8:true,note:'夥伴・八方向＋走路圖'},
 {id:'slime-king',name:'史萊姆王',sprite:'slime-king',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'one-eye',name:'獨眼怪',sprite:'one-eye',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'skeleton-kid',name:'骷髏小子',sprite:'skeleton-kid',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'pumpkin-mon',name:'南瓜怪',sprite:'pumpkin-mon',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'ghost-girl',name:'幽靈妹',sprite:'ghost-girl',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'mushroom-mon',name:'蘑菇怪',sprite:'mushroom-mon',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'vampire-boy',name:'小吸血鬼',sprite:'vampire-boy',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'stone-baby',name:'石頭寶寶',sprite:'stone-baby',ready:true,dir8:true,monster:true,note:'怪物・八方向＋走路圖'},
 {id:'pig-nose',name:'豬鼻怪',sprite:'pig-nose',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'eye-bat',name:'單眼蝙蝠',sprite:'eye-bat',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'goggles',name:'護目鏡',sprite:'goggles',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'green-lizard',name:'綠刀角蜥蜴',sprite:'green-lizard',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'mushroom-lady',name:'蘑菇大帽女士',sprite:'mushroom-lady',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'red-ponytail',name:'紅馬尾女戰士',sprite:'red-ponytail',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'black-mummy',name:'黑木乃伊',sprite:'black-mummy',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'armor-soldier',name:'鎧甲士兵',sprite:'armor-soldier',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'giant-frog',name:'巨型蛙',sprite:'giant-frog',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'pelican-pilot',name:'鵜鶘飛行員',sprite:'pelican-pilot',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'shark-man',name:'藍鯊魚壯漢',sprite:'shark-man',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'berry-goddess',name:'莓果女神',sprite:'berry-goddess',ready:true,monster:true,note:'原創怪物・也可當客人'},
 {id:'monkey-girl',name:'猴子妹',sprite:'monkey-girl',ready:true,dir8:true,note:'新夥伴・八方向＋走路圖'},
 {id:'hero-spike',name:'銀冠英雄',sprite:'hero-spike',ready:true,dir8:true,note:'太空英雄・八方向＋走路圖'},
 {id:'hero-horns',name:'雙角英雄',sprite:'hero-horns',ready:true,dir8:true,note:'太空英雄・八方向＋走路圖'},
 {id:'hero-vfin',name:'V冠英雄',sprite:'hero-vfin',ready:true,dir8:true,note:'太空英雄・八方向＋走路圖'},
 {id:'hero-crest',name:'紅冠英雄',sprite:'hero-crest',ready:true,dir8:true,note:'太空英雄・八方向＋走路圖'},
 {id:'hero-flame',name:'火焰冠英雄',sprite:'hero-flame',ready:true,dir8:true,note:'太空英雄・八方向＋走路圖'},
 {id:'hero-dark',name:'暗黑英雄',sprite:'hero-dark',ready:true,dir8:true,note:'太空英雄・八方向＋走路圖'},
 {id:'yellow-mon',name:'黃色小怪',sprite:'yellow-mon',ready:true,dir8:true,monster:true,note:'怪獸・八方向＋走路圖'},
 {id:'green-kaiju',name:'綠傘蜥怪獸',sprite:'green-kaiju',ready:true,dir8:true,monster:true,note:'怪獸・八方向＋走路圖'},
 {id:'rock-kaiju',name:'抱石怪獸',sprite:'rock-kaiju',ready:true,dir8:true,monster:true,note:'怪獸・八方向＋走路圖'},
];
function curSkin(){return CHARACTERS.find(k=>k.id===(wallet.skin||'jj')&&k.ready)||CHARACTERS[0]}
const player={x:1300,y:3720,vx:0,vy:0,face:1,phase:0,moving:false,idle:0,dest:null,dir:2,dirTarget:2,turnT:0,dist:0};
const DIR8=['e','se','s','sw','w','nw','n','ne']; // 0右 1右下 2下(正面) 3左下 4左 5左上 6上(背面) 7右上
let cam={x:0,y:H-1100},nearTable=null,lastTableId=null,running=false,lastT=0;
/* v2.6.5 縮放視野：雙指捏合縮放＋拖曳平移、點兩下還原、記住倍率 */
let viewZoom=1,panOff={x:0,y:0};
try{viewZoom=Math.max(0.55,Math.min(2.4,parseFloat(localStorage.getItem('casinoZoomV2'))||1))}catch(e){} // v2.9.21 舊縮放重置，手機預設拉遠
function baseScale(vw){return vw<=640?vw/1180:vw<=700?vw/1050:Math.max(0.36,Math.min(0.62,vw/920))} // v2.9.21 手機一屏看更多桌
function effScale(vw){return baseScale(vw)*viewZoom}
function setZoom(z){if(!isFinite(z))z=1;viewZoom=Math.max(0.55,Math.min(2.4,z));
 try{localStorage.setItem('casinoZoomV2',String(viewZoom))}catch(e){}
 const b=$('casinoZoomVal');if(b)b.textContent=Math.round(viewZoom*100)+'%'}
window.__casinoZoom=function(){return viewZoom};
const keys={};
const NPC_SPRITES=CHARACTERS.filter(k=>k.ready&&k.sprite&&k.id!=='jj').map(k=>k.sprite); // v2.3.9 客人全員八方向＋四幀走路圖
const npcs=[];
const NPC_COLORS=['#c0392b','#2471a3','#229954','#b7950b','#7d3c98','#ca6f1e','#148f77','#a93226'];
// 坐桌客人（裝飾，桌邊有籌碼堆）
const HAIRS=['#191919','#5a3418','#e8c85a','#c0c0c8','#ff9ec4','#7d3c98','#e86a2a','#8a8a8a','#3a2415','#d92c6e'];
const SKINS=['#f2c79b','#e8b184','#c98a5a','#ffe0bd'];
let npcSeed=0;
function mkNpc(x,y,seated,walk){const i=npcSeed++;
 return{x:x,y:y,seated:!!seated,walk:!!walk,tx:1300,ty:2020,
  color:NPC_COLORS[i%8],hair:HAIRS[i%HAIRS.length],skin:SKINS[i%SKINS.length],
  hairStyle:i%4,phase:(i*1.37)%6,wait:(i%5)*0.7,chips:1000*(1+i%9),
  bubble:['🀄','♠️','+2','🃏','🍒','帥','🎰','⭐'][i%8],face:i%2?1:-1,dir:i%2?4:0,dirTarget:i%2?4:0,turnT:0,dist:(i*53)%176,sprite:NPC_SPRITES[(i*11)%NPC_SPRITES.length]}}
function seatNpc(x,y,face){const n=mkNpc(x,y,true);n.face=face;n.dir=n.dirTarget=face>0?0:4;npcs.push(n)} // 坐桌朝桌子：左座朝右(e)、右座朝左(w)八方向圖
TABLES.forEach((t,i)=>{
 if(t.kind==='counter'||t.kind==='train'){
  seatNpc(t.x-70,t.y-70,1);seatNpc(t.x+90,t.y-70,-1);return}
 seatNpc(t.x-t.w/2+46,t.y-122,1);
 seatNpc(t.x+t.w/2-30,t.y-116,-1);
 seatNpc(t.x-60,t.y+t.h/2+58,1);
 seatNpc(t.x+110,t.y+t.h/2+62,-1);});
slots.forEach((t,i)=>seatNpc(t.x-20,t.y+t.h/2+74,1));
seatNpc(mariTable.x+230,mariTable.y+120,-1);
// v2.9.18 股票觀看室：很多椅子＋客人坐著看盤（朝行情牆）、營業員櫃檯接電話
[150,270,390,510].forEach(x=>{const n=mkNpc(x,3545,true);n.face=1;n.dir=n.dirTarget=6;n.bubble='📈';npcs.push(n)});
[210,450].forEach(x=>{const n=mkNpc(x,3665,true);n.face=-1;n.dir=n.dirTarget=6;n.bubble='💰';npcs.push(n)});
// 走動客人（照預覽圖密度）
const AISLE_X=[140,865,1735,2460],AISLE_Y=[770,1270,1770,2270,2770,3270,3750,4620,5200]; // v2.9.46 競技場上下走道
for(let i=0;i<15;i++){const n=mkNpc(AISLE_X[i%4],AISLE_Y[i%7],false,true);
 n.tx=AISLE_X[(i+1)%4];n.ty=AISLE_Y[(i+3)%7];npcs.push(n)}
// 碰撞只擋桌腳/機台底座，路與牆邊都走得到
const solids=ALL.filter(t=>t.kind!=='cctv'&&t.kind!=='manager'&&t.kind!=='statue'&&t.kind!=='stock').map(t=>t.kind==='slot'
 ?{x:t.x-76,y:t.y+18,w:152,h:96}
 :{x:t.x-t.w/2+26,y:t.y+4,w:t.w-52,h:t.h/2+20});
// 辦公室牆（左牆留門洞 y3480~3600）＋兩張辦公桌
solids.push({x:OFFICE.x-8,y:OFFICE.y-8,w:OFFICE.w+16,h:26});
solids.push({x:OFFICE.x-8,y:OFFICE.y+OFFICE.h-14,w:OFFICE.w+16,h:26});
solids.push({x:OFFICE.x+OFFICE.w-14,y:OFFICE.y,w:26,h:OFFICE.h});
solids.push({x:OFFICE.x-8,y:OFFICE.y,w:26,h:150});
solids.push({x:OFFICE.x-8,y:OFFICE.y+270,w:26,h:OFFICE.h-270});
solids.push({x:1490,y:3382,w:220,h:74});
solids.push({x:1790,y:3382,w:220,h:74});
solids.push({x:statue.x-86,y:statue.y+18,w:172,h:64}); // 雕像底座
// 股票觀看室牆（右牆留門洞 y3480~3600，從賭城走進去）＋復古木桌排
solids.push({x:STOCK.x-8,y:STOCK.y-8,w:STOCK.w+16,h:26});
solids.push({x:STOCK.x-8,y:STOCK.y+STOCK.h-14,w:STOCK.w+16,h:26});
solids.push({x:STOCK.x-8,y:STOCK.y,w:26,h:STOCK.h});
solids.push({x:STOCK.x+STOCK.w-14,y:STOCK.y,w:26,h:150});
solids.push({x:STOCK.x+STOCK.w-14,y:STOCK.y+270,w:26,h:STOCK.h-270});
solids.push({x:120,y:3560,w:480,h:56}); // 長木桌（看盤電腦桌）
const PLANTS=[[64,700],[2036,700],[64,1120],[2036,1120],[64,1520],[2036,1520],[64,1920],[2036,1920],[64,2300],[2036,2300],[64,2680],[2036,2680]];
PLANTS.forEach(p=>solids.push({x:p[0]-16,y:p[1]+18,w:32,h:26,plant:true,decor:true})); // 盆栽不擋路、牆邊可走

function collide(nx,ny){
 const r=18; // 只算腳底，牆邊邊也可以走
 if(nx<30||nx>W-30||ny<282||ny>H-26)return true;
 for(const s of solids){if(s.decor)continue;
  if(nx+r>s.x&&nx-r<s.x+s.w&&ny+r*0.5>s.y&&ny-r*0.5<s.y+s.h)return true;
 }
 return false;
}
// 人物模組（可換外觀）：之後使用者給角色外觀/控制角色，只換 CasinoCharacter.draw
// opts: {scale,color,phase,moving,face,isPlayer,seated}；移動/碰撞/相機/桌子互動與外觀無關
function pxR(ctx,x,y,w,h,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))}

/* 真精靈圖（生成圖切圖去背）：人物/桌子/機台/椅子/盆栽/燈籠 */
const SPR={};
['jj','pink','purple','blond','granny','maid','cap','orange','silver','brown','cat','panda',
 'poker','mahjong','mage','bird','swordsman','pig-nose','eye-bat','goggles','green-lizard','mushroom-lady','red-ponytail','black-mummy','armor-soldier','giant-frog','pelican-pilot','shark-man','berry-goddess','hero-knight','hero-mage','hero-elf','hero-ninja','hero-priest','hero-berserker','hero-alchemist','hero-paladin','panda-chef','fox-girl','robot-boy','pirate-cat','frog-prince','bunny-magician','penguin-waiter','baby-dragon','slime-king','one-eye','skeleton-kid','pumpkin-mon','ghost-girl','mushroom-mon','vampire-boy','stone-baby','monkey-girl','hero-spike','hero-horns','hero-vfin','hero-crest','hero-flame','hero-dark','yellow-mon','green-kaiju','rock-kaiju','uno','chess','slot-red','slot-purple','slot-blue','mari','chair','plant','lantern','rope','jukebox-retro']
 .concat(DIR8.map(d=>'jj-idle-'+d),['s','e','n','w'].flatMap(d=>[0,1,2,3].map(i=>'jj-walk-'+d+'-'+i)))
 .concat(CHARACTERS.filter(k=>k.ready&&k.sprite&&k.dir8).flatMap(k=>
   DIR8.map(d=>k.sprite+'-idle-'+d).concat([0,1,2,3].map(i=>k.sprite+'-walk-'+i))))
 .forEach(n=>{if(!n||SPR[n])return;const im=new Image();im.src='sprites/'+n+'.webp?v=305';SPR[n]=im});
function sprReady(n){const im=SPR[n];return im&&im.complete&&im.naturalWidth>0}
function drawSprite(ctx,name,cx,baseY,w,flip){
 if(!sprReady(name))return false;
 const im=SPR[name],h=w*im.naturalHeight/im.naturalWidth;
 ctx.save();ctx.translate(cx,baseY);if(flip)ctx.scale(-1,1);
 ctx.imageSmoothingEnabled=true;
 ctx.drawImage(im,-w/2,-h,w,h);ctx.restore();return true;
}
function drawSpriteH(ctx,name,cx,baseY,h,flip){ // 人物高度統一（寬道具不縮小身高）
 if(!sprReady(name))return false;
 const im=SPR[name],w=h*im.naturalWidth/im.naturalHeight;
 ctx.save();ctx.translate(cx,baseY);if(flip)ctx.scale(-1,1);
 ctx.imageSmoothingEnabled=true;ctx.drawImage(im,-w/2,-h,w,h);ctx.restore();return true;
}
function spriteShadow(ctx,cx,baseY,w){
 ctx.fillStyle='rgba(0,0,0,.38)';
 ctx.beginPath();ctx.ellipse(cx,baseY-4,w*0.42,w*0.10,0,0,7);ctx.fill();
}

/* v2.4.0 走路腳交替：距離驅動步態週期（接觸-經過-接觸-經過），
   身體每週期上下兩次＋左右重心擺動與腳相反，腳下雙影交替；
   沒有走路幀的方向/角色用下半身左右切片反向位移補腳步（上半身蓋住接縫、不分離） */
const DIRV={e:[1,0],se:[.71,.71],s:[0,1],sw:[-.71,.71],w:[-1,0],nw:[-.71,-.71],n:[0,-1],ne:[.71,-.71]};
const STRIDE=34; // 每幀距離：完整週期136px、一步68px，配450速度約3.3週期/秒不滑步
function walkCycle(dist){const p=((dist/STRIDE)%4+4)%4; // 0..4
 const f=Math.floor(p)%4, ph=p/4*Math.PI*2; // ph一週期
 return{f:f,ph:ph,
  bob:Math.abs(Math.sin(ph))*6,          // 每週期彈兩次（左右腳各一次）
  sway:Math.sin(ph)*4.5,                 // 重心左右擺、跟支撐腳相反
  tilt:Math.sin(ph)*0.045,
  step:Math.sin(ph)};}                   // +1左腳前/-1右腳前
function footShadows(ctx,x,y,w,cyc,dirName){
 const v=DIRV[dirName]||[1,0],px=-v[1],py=v[0];
 for(let i=0;i<2;i++){const sgn=i?1:-1,along=cyc.step*sgn; // 兩腳沿移動方向前後交替
  const fx=x+v[0]*along*w*0.20+px*sgn*w*0.13, fy=y-3+v[1]*along*w*0.07+py*sgn*w*0.035;
  const lift=Math.max(0,along); // 往前的腳抬起：影子小而淡；支撐腳影子大而實
  ctx.fillStyle='rgba(0,0,0,'+(0.40-lift*0.16)+')';
  ctx.beginPath();ctx.ellipse(fx,fy,w*(0.20-lift*0.05),w*(0.055-lift*0.014),0,0,7);ctx.fill();}
}
function drawWalkSpriteH(ctx,name,x,y,h,flip,cyc,dirName,sliceLegs){
 if(!sprReady(name))return false;
 const im=SPR[name],w=h*im.naturalWidth/im.naturalHeight,s=h/163;
 footShadows(ctx,x,y,92*s,cyc,dirName);
 ctx.save();ctx.translate(x+cyc.sway*s,y-cyc.bob*s);ctx.rotate(cyc.tilt);
 if(flip)ctx.scale(-1,1);
 ctx.imageSmoothingEnabled=true;
 if(sliceLegs){ // 下半身左右切片：兩腳一前一後反向位移，上半身後畫蓋接縫
  const iw=im.naturalWidth,ih=im.naturalHeight,split=0.70;
  const v=DIRV[dirName]||[1,0];
  for(let i=0;i<2;i++){const sgn=i?1:-1,along=cyc.step*sgn;
   const dx=(flip?-1:1)*v[0]*along*12*s, dy=-Math.max(0,along)*11*s+v[1]*along*3*s;
   ctx.drawImage(im,iw*(i?0.5:0.06),ih*split,iw*0.44,ih*(1-split),
    -w/2+w*(i?0.5:0.06)+dx,-h+h*split+dy,w*0.44,h*(1-split));}
  ctx.drawImage(im,0,0,iw,ih*0.80,-w/2,-h,w,h*0.80); // 上半身蓋住髖部接縫
 }else ctx.drawImage(im,-w/2,-h,w,h);
 ctx.restore();return true;
}

// Q版像素人物：大頭小身體、像素塊邊緣；之後換角色外觀只換這個 draw
function drawPersonDefault(ctx,x,y,s,color,phase,moving,face,isJJ,seated,style){
 style=style||{};
 ctx.save();ctx.translate(Math.round(x),Math.round(y));ctx.scale(face*s,s);
 const step=moving?Math.round(Math.sin(phase)*2)*5:0;
 const bob=moving?Math.abs(Math.round(Math.sin(phase)*2))*3:Math.round(Math.sin(phase))*2;
 // 影子（像素階梯橢圓）
 pxR(ctx,-30,-6,60,8,'rgba(0,0,0,.35)');pxR(ctx,-22,-10,44,5,'rgba(0,0,0,.28)');
 if(!seated){
  // 腿與鞋（左右相反、量化步幅不滑步）
  pxR(ctx,-18+step,-42+bob,15,34,isJJ?'#26324a':'#2c2c34');
  pxR(ctx,5-step,-42+bob,15,34,isJJ?'#26324a':'#2c2c34');
  pxR(ctx,-22+step,-12+bob,24,10,'#f4f4f4');pxR(ctx,-22+step,-4+bob,24,4,'#d92c1a');
  pxR(ctx,2-step,-12+bob,24,10,'#f4f4f4');pxR(ctx,2-step,-4+bob,24,4,'#2456d6');
 }
 const bodyC=isJJ?'#2471a3':color, darkC=isJJ?'#1d4e79':color;
 // 後手（壓暗、被身體擋住只露輪廓）
 pxR(ctx,-36-step,-84+bob,13,42,darkC);pxR(ctx,-36-step,-46+bob,13,12,style.skin||'#e8b184');
 // 小身體（下擺蓋褲腰重疊）
 pxR(ctx,-28,-92+bob,56,54,bodyC);
 pxR(ctx,-28,-92+bob,56,8,'rgba(255,255,255,.22)');
 if(isJJ){pxR(ctx,-13,-88+bob,26,42,'#ffffff');pxR(ctx,-28,-48+bob,56,12,darkC)}
 else pxR(ctx,-28,-52+bob,56,10,'rgba(0,0,0,.22)');
 // 前手（跟腳相反擺）
 pxR(ctx,24+step,-84+bob,13,42,bodyC);pxR(ctx,24+step,-46+bob,13,12,style.skin||'#f2c79b');
 // 大頭（Q版比例）
 const hy=-158+bob;
 const skin=style.skin||'#f2c79b';
 pxR(ctx,-32,hy+10,64,58,skin);
 pxR(ctx,-38,hy+22,8,34,skin);pxR(ctx,30,hy+22,8,34,skin);
 // 頭髮（像素瀏海）
 const hair=isJJ?'#191919':(style.hair||'#3a2415');
 pxR(ctx,-36,hy,72,24,hair);
 pxR(ctx,-22,hy+20,16,10,hair);pxR(ctx,2,hy+20,18,8,hair);
 pxR(ctx,-30,hy-6,20,8,hair);pxR(ctx,8,hy-8,16,10,hair);
 const hs=isJJ?0:(style.hairStyle||0);
 if(hs===1){pxR(ctx,-38,hy+14,15,58,hair);pxR(ctx,23,hy+14,15,58,hair);pxR(ctx,-38,hy-2,76,10,hair)} // 長髮
 else if(hs===2){pxR(ctx,-14,hy-20,28,18,hair);pxR(ctx,-36,hy+16,10,26,hair);pxR(ctx,26,hy+16,10,26,hair)} // 包頭/丸子
 else if(hs===3){pxR(ctx,-38,hy-4,76,14,'#1c1c2e');pxR(ctx,18,hy+8,30,8,'#1c1c2e');pxR(ctx,-36,hy+18,12,24,hair)} // 帽子
 else{pxR(ctx,-36,hy+18,14,34,hair);pxR(ctx,22,hy+18,14,30,hair)}
 pxR(ctx,-26,hy+4,22,6,'rgba(255,255,255,.35)');
 if(!isJJ&&hs===1){pxR(ctx,-30,-52+bob,60,18,bodyC);pxR(ctx,-34,-38+bob,68,10,bodyC)} // 裙襬
 // 衣領/領結小細節
 if(!isJJ){pxR(ctx,-8,-90+bob,16,10,'#ffffff');pxR(ctx,-3,-82+bob,6,18,'#c0272d')}
 // 眼睛（大眼+高光像素）
 pxR(ctx,-20,hy+38,10,14,'#1c1c22');pxR(ctx,11,hy+38,10,14,'#1c1c22');
 pxR(ctx,-17,hy+40,4,4,'#fff');pxR(ctx,14,hy+40,4,4,'#fff');
 if(isJJ){ // 黑框眼鏡
  ctx.strokeStyle='#111';ctx.lineWidth=4;
  ctx.strokeRect(-26,hy+34,22,20);ctx.strokeRect(5,hy+34,22,20);
  pxR(ctx,-4,hy+41,9,4,'#111');
 }
 // 腮紅與嘴
 pxR(ctx,-28,hy+54,10,5,'rgba(255,120,140,.65)');pxR(ctx,19,hy+54,10,5,'rgba(255,120,140,.65)');
 pxR(ctx,-5,hy+58,11,4,'#a05a3a');
 ctx.restore();
}
window.CasinoCharacter={
 draw(ctx,x,y,o){drawPersonDefault(ctx,x,y,o.scale||1,o.color,o.phase||0,!!o.moving,o.face||1,!!o.isPlayer,!!o.seated,o.style)}
};
function drawPerson(ctx,x,y,s,color,phase,moving,face,isJJ,seated,style){
 const base=isJJ?'jj':(style&&style.sprite);
 if(base&&!isJJ){
  // v2.3.9 每個角色八方向站姿＋四幀走路圖：左右/斜向用走路幀(左翻面)，上下用正面/背面圖+步伐彈跳傾斜
  const dirName=DIR8[(style&&style.dir!=null)?style.dir:(face<0?4:0)];
  const dist=(style&&style.dist!=null)?style.dist:phase*34;
  const cyc=walkCycle(dist);
  let name,flip=false,slice=false;
  if(moving&&!seated){
   if(dirName==='s'||dirName==='n'){name=base+'-idle-'+dirName;slice=true} // 上下：正面/背面圖+下半身切片腳交替
   else{name=base+'-walk-'+cyc.f;flip=(dirName==='w'||dirName==='sw'||dirName==='nw')}
  }else name=base+'-idle-'+dirName; // 停下/坐桌保持八方向朝向＋呼吸
  if(!sprReady(name)&&sprReady(base+'-idle-'+dirName)){ // 三主角無走路幀：八方向圖+切片腳交替
   name=base+'-idle-'+dirName;flip=false;slice=!!(moving&&!seated)}
  if(sprReady(name)){
   if(moving&&!seated){drawWalkSpriteH(ctx,name,x,y,163*s,flip,cyc,dirName,slice);return}
   spriteShadow(ctx,x,y,92*s);
   drawSpriteH(ctx,name,x,y-Math.sin(phase)*2.5*s,163*s,flip);
   return;
  }
 }
 if(base&&sprReady(base)){
  if(moving&&!seated){const dist=(style&&style.dist!=null)?style.dist:phase*34;
   drawWalkSpriteH(ctx,base,x,y,163*s,face<0,walkCycle(dist),face<0?'w':'e',true);return}
  spriteShadow(ctx,x,y,92*s);
  drawSpriteH(ctx,base,x,y-Math.sin(phase)*3*s,163*s,face<0);
  return;
 }
 window.CasinoCharacter.draw(ctx,x,y,{scale:s,color:color,phase:phase,moving:moving,face:face,isPlayer:isJJ,seated:seated,style:style});
}
function drawPlayer(ctx){
 const skin=curSkin();
 if(!skin.dir){ // 非JJ皮膚：八方向轉身＋四幀走路圖（跟JJ一樣一步步轉）
  drawPerson(ctx,player.x,player.y,176/163,null,player.phase,player.moving,player.face,false,false,
   {sprite:skin.sprite,dir:player.dir,dist:player.dist});
  return;
 }
 const d=DIR8[player.dir],s=1.12,cyc=walkCycle(player.dist);
 let name,slice=false;
 if(player.moving){
  if(d==='s'||d==='e'||d==='n'||d==='w')name='jj-walk-'+d+'-'+cyc.f; // 四方向真走路幀
  else{name='jj-idle-'+d;slice=true} // 斜向：轉身圖＋下半身切片腳交替
 }else name='jj-idle-'+d; // 停下保持朝向＋呼吸
 if(sprReady(name)){
  if(player.moving){drawWalkSpriteH(ctx,name,player.x,player.y,157*s,false,cyc,d,slice);return}
  spriteShadow(ctx,player.x,player.y,96*s);
  drawSprite(ctx,name,player.x,player.y-Math.sin(player.phase)*2.5*s,118*s,false);return;
 }
 drawPerson(ctx,player.x,player.y,s,null,player.phase,player.moving,player.face,true,false);
}
function roundRect(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);
 ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function drawChair(ctx,cx,cy,flip){
 pxR(ctx,cx-27,cy-6,54,15,'#6e451a');
 pxR(ctx,cx-23,cy-20,46,17,'#c0272d');pxR(ctx,cx-23,cy-20,46,5,'#e05252');
 pxR(ctx,cx-24,cy+8,8,26,'#4a2c10');pxR(ctx,cx+16,cy+8,8,26,'#4a2c10');
 pxR(ctx,cx-27,cy-52,10,36,'#6e451a');pxR(ctx,cx+17,cy-52,10,36,'#6e451a');
 pxR(ctx,cx-24,cy-54,48,13,'#8a5a28');
}
function chipStack(ctx,cx,cy,c,n){
 for(let i=0;i<(n||4);i++){pxR(ctx,cx-16,cy-i*8,32,8,c);
  pxR(ctx,cx-16,cy-i*8,32,3,'rgba(255,255,255,.8)');
  pxR(ctx,cx-3,cy-i*8,6,8,'rgba(255,255,255,.55)');}
}
function tableSprite(t){
 if(t.id==='mari')return 'mari';
 if(t.id==='mahjong')return 'mahjong';
 if(t.id==='uno')return 'uno';
 if(t.kind==='chess'||t.id==='cup'||t.id==='train')return 'chess';
 return 'poker';
}
function drawWardrobe(ctx,t,time){ // 更衣室櫃台：鏡子＋衣架＋招牌
 const x=t.x-t.w/2,y=t.y-t.h/2;
 spriteShadow(ctx,t.x,t.y+t.h/2+30,t.w+40);
 pxR(ctx,x,y-150,t.w,t.h+150,'#3a2150');pxR(ctx,x,y-150,t.w,14,'#ffd76a');
 pxR(ctx,x+24,y-124,110,190,'#bfe8ff');pxR(ctx,x+24,y-124,110,190,'rgba(255,255,255,.18)');
 ctx.strokeStyle='#ffd76a';ctx.lineWidth=6;ctx.strokeRect(x+24,y-124,110,190);
 ctx.beginPath();ctx.moveTo(x+40,y+40);ctx.lineTo(x+104,y-104);ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=10;ctx.stroke();
 // 衣架桿＋掛衣（色塊示意，不 invent 角色造型）
 pxR(ctx,x+160,y-110,t.w-190,8,'#ffd76a');
 ['#c0272d','#2456d6','#229954','#e86a2a'].forEach((c,i)=>{pxR(ctx,x+172+i*34,y-102,26,86,c);pxR(ctx,x+172+i*34,y-102,26,10,'rgba(255,255,255,.3)')});
 pxR(ctx,x,y+t.h-16,t.w,16,'#241505');
 ctx.fillStyle='#ffe9b8';ctx.font='900 30px sans-serif';ctx.textAlign='center';
 ctx.fillText('👕 換角色',t.x,y-162);
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(x-8,y-176,t.w+16,t.h+206)}
}
function drawTable(ctx,t,time){
 const name=tableSprite(t);
 if(sprReady(name)){
  const baseY=t.y+t.h/2+34, w=t.w+36;
  spriteShadow(ctx,t.x,baseY,w);
  // 後排椅子
  drawSprite(ctx,'chair',t.x-t.w/2+18,t.y-16,80,false);
  drawSprite(ctx,'chair',t.x+t.w/2-6,t.y-16,80,true);
  drawSprite(ctx,name,t.x,baseY,w,false);
  if(t.id==='blackjack'){ // v2.9.35 桌面21點牌面徽章（像素牌＋金字）
   [[-52,'A','♠','#222'],[8,'K','♥','#c02718']].forEach(c=>{
    pxR(ctx,t.x+c[0],t.y-58,52,74,'#fff');pxR(ctx,t.x+c[0],t.y-58,52,6,'#ffd76a');
    ctx.fillStyle=c[3];ctx.font='900 32px Georgia,serif';ctx.textAlign='center';
    ctx.fillText(c[1],t.x+c[0]+26,t.y-18);ctx.font='26px sans-serif';ctx.fillText(c[2],t.x+c[0]+26,t.y+8);});
   ctx.fillStyle='#ffe27a';ctx.font='900 40px sans-serif';ctx.shadowColor='#000';ctx.shadowBlur=6;
   ctx.fillText('21',t.x,t.y+58);ctx.shadowBlur=0;}
  if(t.kind==='dice'){ // v2.9.39 桌面骰子徽章（像素骰子＋點數）
   const faces=t.act==='big'?[6,5,4]:t.act==='sum'?[3,3,4]:[6,6,6];
   faces.forEach((f,i)=>{const dx=t.x-84+i*58,dy=t.y-56;
    pxR(ctx,dx,dy,48,48,'#fff');pxR(ctx,dx,dy,48,6,'#ffd76a');
    ctx.fillStyle=f===1?'#c02718':'#222';
    const P={1:[[24,24]],2:[[14,14],[34,34]],3:[[12,12],[24,24],[36,36]],4:[[14,14],[34,14],[14,34],[34,34]],5:[[12,12],[36,12],[24,24],[12,36],[36,36]],6:[[14,11],[34,11],[14,24],[34,24],[14,37],[34,37]]}[f];
    P.forEach(p=>{ctx.beginPath();ctx.arc(dx+p[0],dy+p[1],5,0,7);ctx.fill()})});
   ctx.fillStyle='#ffe27a';ctx.font='900 34px sans-serif';ctx.shadowColor='#000';ctx.shadowBlur=6;
   ctx.fillText(t.act==='big'?'大小':t.act==='sum'?'點數':'豹子',t.x,t.y+58);ctx.shadowBlur=0;}
  if(t.kind==='bey'){ // v2.9.46 大競技場徽章（兩顆陀螺＋競技盤，照場地寬度放大）
   const brx=t.w*0.36,bry=t.h*0.30;
   ctx.fillStyle='#123a6e';ctx.beginPath();ctx.ellipse(t.x,t.y-24,brx,bry,0,0,7);ctx.fill();
   ctx.strokeStyle='#ffd76a';ctx.lineWidth=7;ctx.stroke();
   ctx.strokeStyle='rgba(255,255,255,.5)';ctx.lineWidth=4;
   ctx.beginPath();ctx.ellipse(t.x,t.y-24,brx*0.64,bry*0.62,0,0,7);ctx.stroke();
   ctx.strokeStyle='rgba(255,215,106,.65)';ctx.lineWidth=5;ctx.setLineDash([16,11]);
   ctx.beginPath();ctx.ellipse(t.x,t.y-24,brx*0.86,bry*0.84,0,0,7);ctx.stroke();ctx.setLineDash([]);
   [[-0.42,'#e23b3b'],[0.42,'#2e9be6']].forEach((c,i)=>{
    const cx=t.x+c[0]*brx,cy=t.y-28,rot=time*(i?-9:9),tr=brx*0.20;
    for(let k=0;k<8;k++){const a=rot+k*Math.PI/4;
     pxR(ctx,cx+Math.cos(a)*tr*0.9-tr*0.26,cy+Math.sin(a)*tr*0.4-tr*0.2,tr*0.52,tr*0.4,c[1])}
    ctx.fillStyle=c[1];ctx.beginPath();ctx.ellipse(cx,cy,tr,tr*0.5,0,0,7);ctx.fill();
    ctx.fillStyle='#ffd76a';ctx.beginPath();ctx.ellipse(cx,cy,tr*0.44,tr*0.24,0,0,7);ctx.fill();
    ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(cx,cy,tr*0.15,0,7);ctx.fill();});
   ctx.fillStyle='#ffe27a';ctx.font='900 46px sans-serif';ctx.shadowColor='#000';ctx.shadowBlur=6;
   ctx.fillText('戰鬥陀螺X',t.x,t.y+bry+52);ctx.shadowBlur=0;}
  // 前排椅子
  drawSprite(ctx,'chair',t.x-t.w/2+34,baseY+52,86,false);
  drawSprite(ctx,'chair',t.x+t.w/2-24,baseY+52,86,true);
  if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;
   ctx.strokeRect(t.x-w/2-8,t.y-t.h/2-128,w+16,t.h+238);}
  return;
 }
 drawTableFallback(ctx,t,time);
}
function drawTableFallback(ctx,t,time){
 const x=t.x-t.w/2,y=t.y-t.h/2,dx=54,dy=-58; // 2.5D 斜向桌面（照預覽圖：大斜面桌面+木側面）
 ctx.save();
 // 地面影子
 ctx.fillStyle='rgba(0,0,0,.45)';
 ctx.beginPath();ctx.moveTo(x-16,y+t.h+18);ctx.lineTo(x+t.w+dx+22,y+t.h+dy+30);
 ctx.lineTo(x+t.w+dx+6,y+t.h+dy+52);ctx.lineTo(x-24,y+t.h+38);ctx.closePath();ctx.fill();
 // 後排椅子
 drawChair(ctx,x+62,y+dy+16);drawChair(ctx,x+t.w-40,y+dy+16);
 // 桌身正面（深木鑲板）與右側面
 const fg=ctx.createLinearGradient(x,y+40,x,y+t.h);
 fg.addColorStop(0,'#6e451a');fg.addColorStop(1,'#33200e');
 ctx.fillStyle=fg;ctx.fillRect(x,y+42,t.w,t.h-42);
 ctx.fillStyle='#2c1a0a';
 ctx.beginPath();ctx.moveTo(x+t.w,y+42);ctx.lineTo(x+t.w+dx,y+42+dy);
 ctx.lineTo(x+t.w+dx,y+t.h+dy);ctx.lineTo(x+t.w,y+t.h);ctx.closePath();ctx.fill();
 for(let i=18;i<t.w-20;i+=54){pxR(ctx,x+i,y+58,40,t.h-78,'rgba(0,0,0,.18)');
  pxR(ctx,x+i,y+58,40,4,'rgba(255,215,106,.35)');}
 pxR(ctx,x,y+42,t.w,10,'#ffd76a');
 pxR(ctx,x+10,y+62,t.w-20,34,t.color);
 ctx.strokeStyle='rgba(255,215,106,.7)';ctx.lineWidth=3;ctx.strokeRect(x+10,y+62,t.w-20,34);
 ctx.fillStyle='#ffe9b8';ctx.font='900 24px sans-serif';ctx.textAlign='center';
 ctx.fillText(t.icon+' '+t.name,t.x,y+88);
 pxR(ctx,x,y+t.h-18,t.w,18,'#241505');
 // 桌面斜面（felt，漸層+金邊+內圈線）
 const tg=ctx.createLinearGradient(x,y+dy,x+t.w,y+48);
 tg.addColorStop(0,t.color);tg.addColorStop(.55,t.color);tg.addColorStop(1,'rgba(0,0,0,.45)');
 ctx.fillStyle=t.color;
 ctx.beginPath();ctx.moveTo(x,y+44);ctx.lineTo(x+dx,y+44+dy);
 ctx.lineTo(x+t.w+dx,y+44+dy);ctx.lineTo(x+t.w,y+44);ctx.closePath();ctx.fill();
 ctx.fillStyle=tg;
 ctx.beginPath();ctx.moveTo(x,y+44);ctx.lineTo(x+dx,y+44+dy);
 ctx.lineTo(x+t.w+dx,y+44+dy);ctx.lineTo(x+t.w,y+44);ctx.closePath();ctx.fill();
 ctx.strokeStyle='#8a5a28';ctx.lineWidth=13;
 ctx.beginPath();ctx.moveTo(x,y+44);ctx.lineTo(x+dx,y+44+dy);
 ctx.lineTo(x+t.w+dx,y+44+dy);ctx.lineTo(x+t.w,y+44);ctx.closePath();ctx.stroke();
 ctx.strokeStyle='#ffd76a';ctx.lineWidth=3;
 ctx.beginPath();ctx.moveTo(x+14,y+40);ctx.lineTo(x+dx+12,y+40+dy+8);
 ctx.lineTo(x+t.w+dx-16,y+40+dy+8);ctx.lineTo(x+t.w-14,y+40);ctx.closePath();ctx.stroke();
 ctx.fillStyle='#ffd76a';
 for(let i=16;i<t.w;i+=36)ctx.fillRect(x+i,y+40,7,7);
 // 桌面小物（在斜面上）
 const cx=t.x+dx/2,cy=t.y-38;
 ctx.textAlign='center';
 if(t.id==='mari'){
  // 粉紅小瑪莉機台（照預覽圖右側機台）
  pxR(ctx,x+30,y-118,t.w-20,162,'#f2a7c3');pxR(ctx,x+30,y+28,t.w-20,16,'#c96a92');pxR(ctx,x+30,y-118,t.w-20,14,'#ff5aa8');
  pxR(ctx,x+44,y-96,t.w-48,86,'#fff6df');
  const cols=['#d92c1a','#f28c05','#f2b705','#1e9e4a','#2456d6','#7d3c98'];
  const fr=['🍒','🍇','🍉','🔔','🍋','🍊'];
  ctx.font='30px sans-serif';
  for(let r=0;r<3;r++)for(let i=0;i<6;i++){
   pxR(ctx,x+52+i*((t.w-64)/6),y-92+r*28,(t.w-76)/6,24,cols[(r*6+i)%6]);
   ctx.fillText(fr[(r+i)%6],x+52+i*((t.w-64)/6)+(t.w-76)/12,y-70+r*28);}
  ctx.fillStyle='#8a1f4a';ctx.font='900 34px sans-serif';
  ctx.fillText('🍎 小瑪莉',cx,y-122);
  for(let i=0;i<7;i++)pxR(ctx,x+48+i*38,y+16,30,16,'#ffd76a');
  ctx.strokeStyle='#c0c0c0';ctx.lineWidth=8;ctx.beginPath();
  ctx.moveTo(x+t.w+dx-6,y-70);ctx.lineTo(x+t.w+dx+20,y-6);ctx.stroke();
  pxR(ctx,x+t.w+dx+9,y-16,23,23,'#d92c1a');
  chipStack(ctx,x+70,y+66,'#f2b705',5);chipStack(ctx,x+t.w-40,y+66,'#f2b705',4);
 }else if(t.id==='uno'){
  [['#d92c1a','7',-92,-8],['#f2b705','+2',-32,4],['#1e9e4a','⇄',30,-6],['#2456d6','9',90,4]].forEach(c=>{
   pxR(ctx,cx+c[2]-25,cy+c[3]-36,50,70,'#fff');pxR(ctx,cx+c[2]-21,cy+c[3]-32,42,62,c[0]);
   ctx.fillStyle='#fff';ctx.font='900 30px sans-serif';ctx.fillText(c[1],cx+c[2],cy+c[3]+11);});
  ctx.fillStyle='#ffe27a';ctx.font='900 36px sans-serif';
  ctx.shadowColor='#000';ctx.shadowBlur=6;ctx.fillText('UNO',cx,cy+58);ctx.shadowBlur=0;
 }else if(t.id==='mahjong'){
  for(let r=0;r<3;r++)for(let i=0;i<8;i++){
   pxR(ctx,cx-118+i*30,cy-44+r*30,25,27,'#f6f2df');
   pxR(ctx,cx-118+i*30,cy-44+r*30,25,6,'#1e9e4a');
   pxR(ctx,cx-112+i*30,cy-33+r*30,13,15,r===1?'#1e9e4a':'#c0272d');}
  ctx.font='30px sans-serif';ctx.fillText('🀄',cx,cy+66);
 }else if(t.kind==='chess'||t.id==='train'||t.id==='cup'||t.id==='online'){
  for(let r=0;r<4;r++)for(let i=0;i<8;i++)
   pxR(ctx,cx-98+i*25,cy-50+r*25,23,23,(r+i)%2?'#e8cf9e':'#b98a4e');
  for(let i=0;i<8;i++){pxR(ctx,cx-92+i*25,cy-44,12,12,'#c0272d');
   pxR(ctx,cx-92+i*25,cy+28,12,12,'#26324a');}
  ctx.font='38px sans-serif';ctx.fillText(t.icon,cx+118,cy+40);
 }else{
  [[-78,'A','♠','#222',-6],[-27,'K','♥','#c02718',4],[24,'Q','♣','#222',-6],[75,'J','♦','#c02718',4]].forEach(c=>{
   pxR(ctx,cx+c[0]-22,cy+c[4]-37,44,64,'#fff');ctx.fillStyle=c[3];
   ctx.font='900 28px Georgia,serif';ctx.fillText(c[1],cx+c[0],cy+c[4]+2);
   ctx.font='24px sans-serif';ctx.fillText(c[2],cx+c[0],cy+c[4]+28);});
  ctx.font='34px sans-serif';ctx.fillText(t.icon,cx,cy+66);
 }
 if(t.id!=='mari'){
  chipStack(ctx,x+52,y+64,'#d92c1a',4);chipStack(ctx,x+92,y+70,'#2456a6',3);
  chipStack(ctx,x+t.w-30,y+64,'#f2b705',5);chipStack(ctx,x+t.w-70,y+72,'#1e9e4a',3);
  // 桌燈
  pxR(ctx,cx-4,cy-86,8,26,'#8a5a28');
  pxR(ctx,cx-20,cy-104,40,20,'#ffd76a');pxR(ctx,cx-14,cy-110,28,8,'#ffe9b8');
 }
 // 前排椅子
 drawChair(ctx,x+58,y+t.h+4);drawChair(ctx,x+t.w-52,y+t.h+4);
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;
  ctx.strokeRect(x-14,y+dy-16,t.w+dx+28,t.h-dy+34);}
 ctx.restore();
}

function drawSlotMachine(ctx,t,time){
 const names=['slot-red','slot-purple','slot-blue','slot-red'];
 const name=names[Math.abs(Math.round(t.x))%4];
 if(sprReady(name)){
  const baseY=t.y+t.h/2+52;
  spriteShadow(ctx,t.x,baseY,250);
  drawSprite(ctx,name,t.x,baseY,238,false);
  drawSprite(ctx,'chair',t.x-118,baseY+34,84,false);
  if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;
   ctx.strokeRect(t.x-132,t.y-t.h/2-190,264,t.h+300);}
  return;
 }
 drawSlotFallback(ctx,t,time);
}
function drawSlotFallback(ctx,t,time){
 const x=t.x-t.w/2,y=t.y-t.h/2,dx=30,dy=-30;
 ctx.save();
 ctx.fillStyle='rgba(0,0,0,.45)';ctx.fillRect(x-4,y+t.h+10,t.w+dx+14,22);
 ctx.fillStyle='#1c0f24';
 ctx.beginPath();ctx.moveTo(x+t.w,y);ctx.lineTo(x+t.w+dx,y+dy);
 ctx.lineTo(x+t.w+dx,y+t.h+dy);ctx.lineTo(x+t.w,y+t.h);ctx.closePath();ctx.fill();
 const g=ctx.createLinearGradient(x,y,x,y+t.h);g.addColorStop(0,t.color);g.addColorStop(1,'#14081c');
 ctx.fillStyle=g;ctx.fillRect(x,y,t.w,t.h);
 // 機身像素鑲邊與側燈
 ctx.strokeStyle='#ffd76a';ctx.lineWidth=5;ctx.strokeRect(x+4,y+4,t.w-8,t.h-8);
 for(let i=0;i<6;i++){const on=Math.floor(time*5+i)%2===0;
  pxR(ctx,x+10,y+34+i*26,10,10,on?'#ffe27a':'#8a6a20');
  pxR(ctx,x+t.w-20,y+34+i*26,10,10,on?'#8a6a20':'#ffe27a');}
 // 頂牌（拱形感+777）
 pxR(ctx,x+16,y-42,t.w-32,42,'#2e0a1e');pxR(ctx,x+30,y-54,t.w-60,16,'#2e0a1e');
 ctx.strokeStyle='#ffd76a';ctx.lineWidth=4;ctx.strokeRect(x+16,y-42,t.w-32,42);
 ctx.fillStyle='#ffe27a';ctx.font='900 30px sans-serif';ctx.textAlign='center';
 ctx.shadowColor='#ff2e88';ctx.shadowBlur=14;ctx.fillText('777',t.x,y-12);ctx.shadowBlur=0;
 for(let i=0;i<8;i++){const on=Math.floor(time*4+i)%2===0;
  pxR(ctx,x+26+i*(t.w-52)/7,y+12,11,11,on?'#ffe27a':'#8a6a20');}
 // 轉輪窗（三格分隔）
 pxR(ctx,x+26,y+34,t.w-52,72,'#fff');
 pxR(ctx,x+26+(t.w-52)/3-3,y+34,6,72,'#c99a5b');
 pxR(ctx,x+26+2*(t.w-52)/3-3,y+34,6,72,'#c99a5b');
 ctx.font='40px sans-serif';
 ctx.fillText(['🍒','7️⃣','💎'][Math.floor(time*2+t.x)%3],t.x-52,y+86);
 ctx.fillText('⭐',t.x,y+86);ctx.fillText('🔔',t.x+52,y+86);
 // 按鈕列與出幣口
 for(let i=0;i<4;i++)pxR(ctx,x+34+i*40,y+116,30,18,['#d92c1a','#f2b705','#1e9e4a','#2456d6'][i]);
 pxR(ctx,x+34,y+142,t.w-68,34,'#160404');
 ctx.fillStyle='#ff2e2e';ctx.font='900 25px monospace';ctx.fillText('拉霸',t.x,y+168);
 chipStack(ctx,t.x-52,y+t.h+34,'#f2b705',3);
 // 拉桿
 ctx.strokeStyle='#c0c0c0';ctx.lineWidth=8;ctx.beginPath();
 ctx.moveTo(x+t.w+dx-4,y+56);ctx.lineTo(x+t.w+dx+20,y+112);ctx.stroke();
 pxR(ctx,x+t.w+dx+9,y+104,23,23,'#d92c1a');
 // 紅椅凳
 pxR(ctx,t.x-36,y+t.h+18,72,17,'#c0272d');pxR(ctx,t.x-30,y+t.h+18,60,5,'#e05252');
 pxR(ctx,t.x-7,y+t.h+34,14,28,'#5a3a1a');
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;
  ctx.strokeRect(x-10,y-62,t.w+dx+30,t.h+86);}
 ctx.restore();
}


/* ===== v2.8.3 門口辦公室（像素風）：走進去天花板變透明 ===== */
function drawOffice(ctx,time){
 const o=OFFICE,x=o.x,y=o.y;
 // 地板木紋＋地毯
 pxR(ctx,x,y,o.w,o.h,'#8a6238');
 for(let i=0;i<o.w;i+=62)pxR(ctx,x+i,y,4,o.h,'rgba(0,0,0,.22)');
 for(let j=0;j<o.h;j+=46)pxR(ctx,x,y+j,o.w,3,'rgba(255,220,160,.16)');
 pxR(ctx,x+70,y+150,o.w-140,o.h-190,'#5a1f3a');
 ctx.strokeStyle='#c99a5b';ctx.lineWidth=5;ctx.strokeRect(x+70,y+150,o.w-140,o.h-190);
 // 後牆（上方牆面：窗戶、時鐘、海報）
 pxR(ctx,x,y-96,o.w,96,'#4a3a5e');pxR(ctx,x,y-96,o.w,12,'#c99a5b');
 [x+60,x+250,x+440].forEach(wx=>{pxR(ctx,wx,y-78,110,62,'#9fd8ff');pxR(ctx,wx,y-78,110,62,'rgba(255,255,255,.16)');
  ctx.strokeStyle='#2c2138';ctx.lineWidth=5;ctx.strokeRect(wx,y-78,110,62);
  pxR(ctx,wx+52,y-78,6,62,'#2c2138');pxR(ctx,wx,y-50,110,5,'#2c2138')});
 ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x+o.w/2,y-58,24,0,7);ctx.fill();
 ctx.strokeStyle='#2c2138';ctx.lineWidth=4;ctx.stroke();
 ctx.beginPath();ctx.moveTo(x+o.w/2,y-58);ctx.lineTo(x+o.w/2+13,y-66);
 ctx.moveTo(x+o.w/2,y-58);ctx.lineTo(x+o.w/2-4,y-74);ctx.stroke();
 pxR(ctx,x+16,y-88,74,80,'#a8121f');ctx.fillStyle='#ffd76a';ctx.font='900 34px sans-serif';ctx.textAlign='center';
 ctx.fillText('發',x+53,y-38);
 // 兩張辦公桌＋電腦
 [[1840,'🖥️ 監視器'],[2140,'🧑‍💼 主管']].forEach((d,di)=>{
  const dx=d[0];
  pxR(ctx,dx,4450,220,58,'#6e451a');pxR(ctx,dx,4450,220,12,'#a8743a');
  pxR(ctx,dx+10,4508,18,34,'#4a2c10');pxR(ctx,dx+192,4508,18,34,'#4a2c10');
  // 螢幕
  pxR(ctx,dx+58,4376,104,74,'#16161e');
  if(di===0){ // 監視器九宮格小畫面閃爍
   for(let r=0;r<2;r++)for(let c=0;c<3;c++){
    pxR(ctx,dx+64+c*32,4382+r*32,28,28,['#1e4a6e','#5a1f3a','#17663a','#6e4a1f','#3a2a6e','#2456a6'][(r*3+c+Math.floor(time*2))%6]);}
   if(Math.floor(time*2)%2===0){ctx.fillStyle='#ff2e2e';ctx.beginPath();ctx.arc(dx+150,4386,5,0,7);ctx.fill()}
  }else{ // 主管電腦：賠付圖表
   pxR(ctx,dx+64,4382,92,62,'#d9fbff');
   [26,44,18,54].forEach((bh,i)=>pxR(ctx,dx+72+i*22,4438-bh,14,bh,['#37e08a','#ff6b5a','#ffd76a','#4db2ff'][i]));
  }
  pxR(ctx,dx+98,4450,24,10,'#333');pxR(ctx,dx+66,4464,88,12,'#2c2c34'); // 鍵盤
  ctx.fillStyle='#ffe9b8';ctx.font='900 21px sans-serif';ctx.fillText(d[1],dx+110,4536);
 });
 // 主管坐椅子上（西裝像素人，坐在右桌後）
 drawChair(ctx,2250,4502);
 drawPersonDefault(ctx,2250,4514,0.78,'#26324a',time*2,false,-1,false,true,{skin:'#f2c79b',hair:'#22222c',hairStyle:0});
 ctx.fillStyle='#ffe27a';ctx.font='900 20px sans-serif';ctx.fillText('主管',2250,4358);
 // 檔案櫃＋盆栽＋沙發
 pxR(ctx,x+18,y+150,64,150,'#5a5a68');[0,1,2].forEach(i=>{pxR(ctx,x+24,y+160+i*48,52,38,'#76768a');pxR(ctx,x+42,y+176+i*48,16,6,'#333')});
 drawSprite(ctx,'plant',x+o.w-44,y+o.h-24,96,false);
 pxR(ctx,x+120,y+o.h-58,190,44,'#7a1f3a');pxR(ctx,x+120,y+o.h-58,190,14,'#a8324f');
 pxR(ctx,x+108,y+o.h-70,26,56,'#5a162c');pxR(ctx,x+298,y+o.h-70,26,56,'#5a162c');
 // 牆邊框＋門洞標示（左牆）
 ctx.strokeStyle='#c99a5b';ctx.lineWidth=8;ctx.strokeRect(x,y,o.w,o.h);
 pxR(ctx,x-14,y+150,16,120,'#ffd76a'); // 門框亮邊
 ctx.fillStyle='#ffe27a';ctx.font='900 24px sans-serif';
 ctx.save();ctx.translate(x-34,y+210);ctx.rotate(-Math.PI/2);ctx.fillText('🚪 辦公室',0,0);ctx.restore();
 if(nearTable===officeCctv){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(1832,4368,236,146)}
 if(nearTable===officeMgr){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(2132,4368,236,146)}
}
/* ===== v2.9.24 辦公室/股票室門面重做：2.5D Q版像素風（像素方塊砌牆、立體厚度、屋頂、霓虹招牌） ===== */
function pxSnap(v){return Math.round(v/4)*4}
function pxBlock(ctx,x,y,w,h,c){pxR(ctx,pxSnap(x),pxSnap(y),Math.max(4,pxSnap(w)),Math.max(4,pxSnap(h)),c)}
function pxBrickWall(ctx,x,y,w,h,base,dark,light){
 pxR(ctx,x,y,w,h,base);
 const bh=22,bw=54;
 for(let r=0;r*bh<h;r++){
  pxR(ctx,x,y+r*bh,w,3,dark);
  const off=(r%2)*bw/2;
  for(let c=-1;c*bw<w+bw;c++)pxR(ctx,x+off+c*bw,y+r*bh,3,bh,dark);
  for(let c=0;c*bw<w;c++)if((r*7+c*3)%5===0)pxR(ctx,x+off+c*bw+6,y+r*bh+5,bw-14,6,light);
 }
}
function pxBulbs(ctx,x,y,w,time,cols){
 const n=Math.max(8,Math.floor(w/36));
 for(let i=0;i<n;i++){const bx=x+8+i*((w-24)/(n-1));
  const on=Math.floor(time*3+i)%2===0;
  pxBlock(ctx,bx-3,y-3,14,14,'rgba(0,0,0,.35)');
  pxBlock(ctx,bx,y,10,10,on?cols[0]:cols[1]);
  if(on)pxBlock(ctx,bx+2,y+2,4,4,'#fffbe8');}
}
function pxPixelWindow(ctx,x,y,w,h,frame,glassTop,glassBot,drawInner){
 // 外框三層像素邊
 pxBlock(ctx,x-8,y-8,w+16,h+16,'rgba(0,0,0,.38)');
 pxBlock(ctx,x-4,y-4,w+8,h+8,frame);
 pxR(ctx,x,y,w,h,glassBot);
 pxR(ctx,x,y,w,Math.floor(h*0.42),glassTop);
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip(); // v2.9.29 窗內全部裁切在窗框內
 // 玻璃像素反光（階梯斜紋，不用平滑漸層）
 ctx.fillStyle='rgba(255,255,255,.34)';
 for(let i=0;i<7;i++)pxR(ctx,x+14+i*16,y+h-24-i*22,26,12,'rgba(255,255,255,.30)');
 if(drawInner)drawInner(x,y,w,h);
 ctx.restore();
 // 窗櫺
 pxR(ctx,x+w/2-3,y,7,h,frame);pxR(ctx,x,y+h/2-3,w,7,frame);
 pxR(ctx,x-4,y+h+2,w+8,8,frame); // 窗台
 pxR(ctx,x-4,y+h+2,w+8,3,'rgba(255,255,255,.35)');
}
function pxPixelPerson(ctx,cx,baseY,s,shirt,skin,hair){
 // 窗內像素人：方塊頭身，跟賭城人物同一畫風
 pxBlock(ctx,cx-15*s,baseY-58*s,30*s,30*s,skin);
 pxBlock(ctx,cx-17*s,baseY-64*s,34*s,14*s,hair);
 pxBlock(ctx,cx-17*s,baseY-52*s,7*s,20*s,hair);pxBlock(ctx,cx+10*s,baseY-52*s,7*s,20*s,hair);
 pxBlock(ctx,cx-8*s,baseY-42*s,5*s,6*s,'#2c2138');pxBlock(ctx,cx+4*s,baseY-42*s,5*s,6*s,'#2c2138');
 pxBlock(ctx,cx-21*s,baseY-28*s,42*s,30*s,shirt);
 pxBlock(ctx,cx-5*s,baseY-28*s,10*s,16*s,'#fff6e0');
}
function pxAwning(ctx,x,y,w,c1,c2){
 const n=12,sw=w/n;
 for(let i=0;i<n;i++){
  pxR(ctx,x+i*sw,y,sw+1,26,i%2?c1:c2);
  pxR(ctx,x+i*sw,y,sw+1,6,'rgba(255,255,255,.28)');
  // 扇貝下緣（像素階梯）
  pxR(ctx,x+i*sw+3,y+26,sw-6,7,i%2?c1:c2);
  pxR(ctx,x+i*sw+8,y+33,sw-16,6,i%2?c1:c2);
 }
 pxR(ctx,x,y+39,w,4,'rgba(0,0,0,.30)');
}
function pxBuildingShell(ctx,o,time,side,pal){
 const x=o.x,y=o.y,w=o.w,h=o.h;
 const fx=x-16,fy=y-148,fw=w+32,fh=h+162; // 正面
 // 地面影子（像素階梯）
 ctx.fillStyle='rgba(0,0,0,.34)';
 ctx.beginPath();ctx.ellipse(x+w/2,y+h+20,w*0.56,30,0,0,7);ctx.fill();
 // 側牆（立體厚度，往外側退）
 const sx=side>0?fx+fw:fx-40;
 pxBrickWall(ctx,sx,fy-34,40,fh+34,pal.side,pal.sideDark,pal.sideLight);
 pxR(ctx,sx,fy-34,40,10,pal.trim);
 // 屋頂頂面（2.5D 平行四邊形＋像素瓦格）
 ctx.save();
 ctx.beginPath();
 ctx.moveTo(fx-8,fy);ctx.lineTo(fx+32,fy-42);ctx.lineTo(fx+fw+32,fy-42);ctx.lineTo(fx+fw-8,fy);ctx.closePath();
 ctx.fillStyle=pal.roofTop;ctx.fill();ctx.clip();
 for(let i=0;i<16;i++)pxR(ctx,fx+i*44,fy-46,4,50,pal.roofLine);
 for(let j=0;j<3;j++)pxR(ctx,fx-10,fy-38+j*15,fw+60,3,pal.roofLine);
 for(let i=0;i<14;i++)if(i%3===0)pxR(ctx,fx+18+i*46,fy-34+(i%2)*14,30,8,pal.roofLight);
 ctx.restore();
 // 屋簷正面（女兒牆＋金邊＋齒狀裝飾）
 pxR(ctx,fx-8,fy-6,fw+16,22,pal.parapet);
 pxR(ctx,fx-8,fy-6,fw+16,6,pal.trim);
 for(let i=0;i<22;i++)pxBlock(ctx,fx+6+i*((fw-20)/21),fy+8,12,8,i%2?pal.trim:pal.accent);
 // 正面牆（像素磚）
 pxBrickWall(ctx,fx,fy+16,fw,fh-16,pal.wall,pal.wallDark,pal.wallLight);
 // 左右壁柱（立體柱身＋柱頭柱腳）
 [fx+2,fx+fw-30].forEach(px=>{
  pxR(ctx,px,fy+16,28,fh-16,pal.pillar);
  pxR(ctx,px+4,fy+16,5,fh-16,'rgba(255,255,255,.22)');
  pxR(ctx,px+20,fy+16,5,fh-16,'rgba(0,0,0,.28)');
  pxBlock(ctx,px-4,fy+12,36,18,pal.trim);pxBlock(ctx,px-4,fy+fh-30,36,20,pal.trim);});
 // 基座台階
 pxR(ctx,fx-4,fy+fh-18,fw+8,18,pal.base);pxR(ctx,fx-4,fy+fh-18,fw+8,5,pal.trim);
 return {fx,fy,fw,fh};
}
function pxSignBoard(ctx,x,y,w,h,bg,trim,text,textCol,glow,time,bulbCols){
 pxBlock(ctx,x+6,y+8,w,h,'rgba(0,0,0,.40)');
 pxR(ctx,x,y,w,h,bg);
 ctx.strokeStyle=trim;ctx.lineWidth=6;ctx.strokeRect(x+3,y+3,w-6,h-6);
 ctx.strokeStyle='rgba(255,255,255,.28)';ctx.lineWidth=2;ctx.strokeRect(x+11,y+11,w-22,h-22);
 pxBulbs(ctx,x+14,y+8,w-28,time,bulbCols);
 pxBulbs(ctx,x+14,y+h-18,w-28,time+0.5,bulbCols);
 ctx.textAlign='center';
 ctx.font='900 50px sans-serif';
 ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillText(text,x+w/2+4,y+h/2+22);
 ctx.shadowColor=glow;ctx.shadowBlur=18;ctx.fillStyle=textCol;
 ctx.fillText(text,x+w/2,y+h/2+18);ctx.shadowBlur=0;
}
function drawOfficeRoof(ctx,time){ // v2.9.24 辦公室門面：2.5D Q版像素（深紫磚牆/金柱/粉霓虹/監視窗）
 const o=OFFICE,inside=inOffice(player.x,player.y);
 ctx.save();ctx.globalAlpha=inside?0.10:0.98;
 const x=o.x,y=o.y,w=o.w,h=o.h;
 const s=pxBuildingShell(ctx,o,time,1,{
  wall:'#43306b',wallDark:'rgba(18,8,34,.42)',wallLight:'rgba(190,150,255,.16)',
  side:'#2c1c48',sideDark:'rgba(0,0,0,.4)',sideLight:'rgba(160,120,230,.14)',
  roofTop:'#5b4390',roofLine:'rgba(24,10,44,.5)',roofLight:'rgba(220,190,255,.25)',
  parapet:'#24143c',trim:'#ffd76a',accent:'#ff5aa8',pillar:'#352357',base:'#1c0f30'});
 const fx=s.fx,fy=s.fy,fw=s.fw;
 pxSignBoard(ctx,x+40,y-132,w-80,84,'#180c26','#ffd76a','🏢 辦公室','#ffe9f4','#ff2e88',time,['#ffe27a','#ff5aa8']);
 // 三面像素窗：左主管剪影、中監視螢幕牆、右檔案櫃＋吊燈
 [0,1,2].forEach(i=>{
  const wx=x+46+i*((w-92)/3),ww=(w-92)/3-20,wy=y-24,wh=196;
  pxPixelWindow(ctx,wx,wy,ww,wh,'#c99a5b','#8fc7e8','#2c4a6e',(ix,iy,iw,ih)=>{
   if(i===1){ // 監視螢幕牆（像素格＋REC紅點）
    pxR(ctx,ix+12,iy+16,iw-24,ih-52,'#101018');
    for(let r=0;r<3;r++)for(let c=0;c<3;c++)
     pxR(ctx,ix+18+c*((iw-36)/3),iy+22+r*38,(iw-48)/3,32,
      ['#1e4a6e','#5a1f3a','#17663a','#6e4a1f','#3a2a6e','#2456a6','#7a2a4a','#1f5a6e','#4a6e1f'][(r*3+c+Math.floor(time*2))%9]);
    if(Math.floor(time*2)%2===0){pxBlock(ctx,ix+iw-30,iy+22,11,11,'#ff2e2e');
     ctx.fillStyle='#ff6b6b';ctx.font='900 15px monospace';ctx.textAlign='right';ctx.fillText('REC',ix+iw-36,iy+33);}
   }else if(i===0){ // 主管坐辦公桌
    pxR(ctx,ix+14,iy+ih-58,iw-28,16,'#6e451a');pxR(ctx,ix+14,iy+ih-58,iw-28,5,'#a8743a');
    pxPixelPerson(ctx,ix+iw/2,iy+ih-42,1.15,'#26324a','#f2c79b','#22222c');
    pxR(ctx,ix+iw-58,iy+ih-96,40,34,'#16161e');pxR(ctx,ix+iw-54,iy+ih-92,32,26,'#d9fbff');
    [10,18,8].forEach((bh,k)=>pxR(ctx,ix+iw-50+k*10,iy+ih-70-bh,6,bh,['#37e08a','#ff6b5a','#ffd76a'][k]));
   }else{ // 檔案櫃＋吊燈＋沙發
    pxR(ctx,ix+14,iy+34,52,ih-80,'#5a5a68');
    [0,1,2].forEach(k=>{pxR(ctx,ix+19,iy+42+k*40,42,32,'#7c7c92');pxR(ctx,ix+32,iy+54+k*40,16,5,'#2c2c34')});
    pxR(ctx,ix+iw/2+16,iy,5,34,'#2c2138');pxBlock(ctx,ix+iw/2+2,iy+34,34,18,'#ffd76a');
    pxR(ctx,ix+iw-92,iy+ih-52,78,34,'#7a1f3a');pxR(ctx,ix+iw-92,iy+ih-52,78,11,'#a8324f');
    pxR(ctx,ix+iw-100,iy+ih-62,16,44,'#5a162c');pxR(ctx,ix+iw-24,iy+ih-62,16,44,'#5a162c');
   }});
 });
 pxAwning(ctx,x+34,y+196,w-68,'#7a1f3a','#f2e2c8');
 // 左門（像素門框＋玻璃門＋金把手＋門燈）
 const dx=x-14,dy=y+238;
 pxBlock(ctx,dx-6,dy-8,48,132,'rgba(0,0,0,.4)');
 pxR(ctx,dx,dy,36,124,'#2c183e');ctx.strokeStyle='#ffd76a';ctx.lineWidth=5;ctx.strokeRect(dx,dy,36,124);
 pxR(ctx,dx+7,dy+10,22,62,'#9fd8ff');pxR(ctx,dx+7,dy+10,22,20,'#d8f2ff');
 for(let i=0;i<3;i++)pxR(ctx,dx+9+i*7,dy+58-i*14,12,7,'rgba(255,255,255,.5)');
 pxBlock(ctx,dx+26,dy+82,7,16,'#ffd76a');
 pxBlock(ctx,dx+8,dy-26,20,14,Math.floor(time*2)%2?'#ffe27a':'#ffb84d');
 ctx.fillStyle='#ffe27a';ctx.font='900 24px sans-serif';ctx.textAlign='center';
 ctx.save();ctx.translate(x-46,y+302);ctx.rotate(-Math.PI/2);ctx.fillText('🚪 從左邊門進',0,0);ctx.restore();
 // 紅毯（像素階梯透視）＋盆栽
 for(let i=0;i<4;i++)pxR(ctx,x+86-i*10,y+h-4+i*7,w-172+i*20,7,i%2?'#8f0f1c':'#a8121f');
 pxR(ctx,x+86,y+h-4,w-172,4,'#ffd76a');
 drawSprite(ctx,'plant',x+54,y+h+8,104,false);drawSprite(ctx,'plant',x+w-54,y+h+8,104,true);
 if(!inside){ctx.fillStyle='#ffe9b8';ctx.font='900 26px sans-serif';ctx.textAlign='center';
  ctx.shadowColor='#000';ctx.shadowBlur=8;
  ctx.fillText('監視室・主管在裡面',x+w/2,y+292);ctx.shadowBlur=0}
 ctx.restore();
}

/* ===== v2.9.18 股票觀看室（70年代證券行像素風） ===== */
function stkColor(v){return v>0?'#ff4d4d':v<0?'#37e08a':'#ffe9b8'} // 台股紅漲綠跌
function stkFmt(v,d){return v==null?'—':Number(v).toLocaleString('zh-TW',{minimumFractionDigits:d||0,maximumFractionDigits:d==null?2:d})}
function drawStockRoom(ctx,time){
 const o=STOCK,x=o.x,y=o.y;
 ctx.save();ctx.beginPath();ctx.rect(x,y-110,o.w,o.h+110);ctx.clip(); // v2.9.27 室內全部裁切在股票室範圍，跑馬燈不溢出地板
 if(inStock(player.x,player.y)||Math.hypot(player.x-(x+o.w),player.y-(y+210))<900)fetchStockData(false);
 // 暖黃燈光地板：舊磁磚＋木紋
 pxR(ctx,x,y,o.w,o.h,'#7a5a34');
 for(let i=0;i<o.w;i+=52)pxR(ctx,x+i,y,3,o.h,'rgba(0,0,0,.25)');
 for(let j=0;j<o.h;j+=44)pxR(ctx,x,y+j,o.w,3,'rgba(255,214,140,.18)');
 pxR(ctx,x+40,y+210,o.w-80,120,'#5e2a22');ctx.strokeStyle='#c99a5b';ctx.lineWidth=4;ctx.strokeRect(x+40,y+210,o.w-80,120);
 // 後牆：老式螢幕牆（加權指數大字＋成交量前10跑馬燈）
 pxR(ctx,x,y-110,o.w,110,'#3a2c20');pxR(ctx,x,y-110,o.w,12,'#c99a5b');
 pxR(ctx,x+24,y-96,o.w-48,84,'#101408');ctx.strokeStyle='#8a6a3a';ctx.lineWidth=5;ctx.strokeRect(x+24,y-96,o.w-48,84);
 const ix=stockData.index;
 ctx.textAlign='center';
 ctx.fillStyle='#ffd76a';ctx.font='900 24px sans-serif';
 ctx.fillText('📈 台灣加權指數',x+o.w/2,y-70);
 if(ix&&ix.price!=null){
  ctx.fillStyle=stkColor(ix.change);ctx.font='900 44px sans-serif';
  ctx.fillText(stkFmt(ix.price,2),x+o.w/2-90,y-24);
  ctx.font='900 25px sans-serif';
  ctx.fillText((ix.change>0?'▲':'▼')+stkFmt(Math.abs(ix.change),2)+' ('+stkFmt(ix.changePct,2)+'%)',x+o.w/2+170,y-24);
 }else{ctx.fillStyle='#9fd8a0';ctx.font='900 26px sans-serif';ctx.fillText('行情載入中…',x+o.w/2,y-28)}
 // 跑馬燈：成交量前10
 pxR(ctx,x,y+6,o.w,34,'#1a0f08');
 if(stockData.top.length&&inStock(player.x,player.y)){ // v2.9.27 室內跑馬燈人在室內才畫，門外不露字
  const txt=stockData.top.map((q,i)=>(i+1)+'. '+q.code+' '+q.name+' '+stkFmt(q.price)+' '+(q.change>0?'▲':'▼')+stkFmt(Math.abs(q.changePct),2)+'% 量'+stkFmt(q.volume)+'張').join('　　');
  ctx.fillStyle='#ffb84d';ctx.font='900 22px sans-serif';ctx.textAlign='left';
  const tw=ctx.measureText(txt).width,off=o.w-((time*90)%(tw+o.w));
  ctx.save();ctx.beginPath();ctx.rect(x,y+6,o.w,34);ctx.clip(); // v2.9.23 跑馬燈裁切在股票室內，不溢出到賭城地板
  ctx.fillText(txt,x+off,y+31);ctx.restore();
 }else{ctx.fillStyle='#ffb84d';ctx.font='900 20px sans-serif';ctx.fillText('成交量前10名載入中…',x+20,y+30)}
 // 紙本行情表（左牆）＋老電話/櫃檯（右）
 pxR(ctx,x+18,y+60,86,120,'#f3e6c8');ctx.strokeStyle='#8a6a3a';ctx.lineWidth=3;ctx.strokeRect(x+18,y+60,86,120);
 ctx.fillStyle='#5a3a1a';ctx.font='900 17px sans-serif';ctx.textAlign='center';ctx.fillText('行情表',x+61,y+86);
 for(let i=0;i<6;i++)pxR(ctx,x+28,y+98+i*13,66,4,'rgba(90,58,26,.45)');
 ctx.save();ctx.translate(0,y-4480); // v2.9.27 室內家具舊座標搬回股票室內，不畫到地板
 // 復古長木桌＋老式電腦＋老電話＋煙灰缸(年代感擺飾)
 pxR(ctx,120,4610,480,34,'#6e451a');pxR(ctx,120,4610,480,10,'#a8743a');
 pxR(ctx,140,4644,20,44,'#4a2c10');pxR(ctx,560,4644,20,44,'#4a2c10');
 [190,360,510].forEach((mx,i)=>{
  pxR(ctx,mx-42,4546,84,58,'#d8cfb8');pxR(ctx,mx-34,4554,68,42,'#10240f');
  ctx.fillStyle='#37e08a';ctx.font='900 15px monospace';ctx.textAlign='center';
  const q=stockData.top[i];ctx.fillText(q?q.code:'----',mx,4574);
  ctx.fillStyle=q?stkColor(q.change):'#37e08a';ctx.fillText(q?stkFmt(q.price):'--',mx,4592);
  pxR(ctx,mx-30,4604,60,8,'#b8ac90');});
 // 老電話（黑色轉盤）
 pxR(ctx,612,4598,44,16,'#1c1c22');ctx.fillStyle='#1c1c22';ctx.beginPath();ctx.arc(634,4594,15,0,7);ctx.fill();
 ctx.fillStyle='#f3e6c8';ctx.beginPath();ctx.arc(634,4594,7,0,7);ctx.fill();
 pxR(ctx,606,4582,10,14,'#1c1c22');pxR(ctx,652,4582,10,14,'#1c1c22');
 // 煙灰缸年代感擺飾（不鼓勵抽菸，純復古道具）
 ctx.fillStyle='#8a8a92';ctx.beginPath();ctx.ellipse(150,4598,20,8,0,0,7);ctx.fill();
 ctx.fillStyle='#5a5a62';ctx.beginPath();ctx.ellipse(150,4596,13,5,0,0,7);ctx.fill();
 // 很多椅子（兩排看盤椅）
 [150,270,390,510].forEach(cx=>drawChair(ctx,cx,4618));
 [210,450].forEach(cx=>drawChair(ctx,cx,4738));
 // 營業員：櫃檯後接電話＋走動一位
 drawPersonDefault(ctx,634,4570,0.8,'#26324a',time*2,false,-1,false,true,{skin:'#f2c79b',hair:'#22222c',hairStyle:0});
 ctx.fillStyle='#ffe27a';ctx.font='900 19px sans-serif';ctx.textAlign='center';ctx.fillText('營業員',634,4468);ctx.restore();
 const wx2=x+150+Math.abs(Math.sin(time*0.35))*300;
 drawPersonDefault(ctx,wx2,y+318,0.85,'#7a1f3a',time*7,true,Math.cos(time*0.35)>0?1:-1,false,false,{skin:'#e8b184',hair:'#3a2415',hairStyle:1});
 // v2.9.19 股票行動購 NPC：西裝營業員站門口內側，閃光圈＋跳箭頭＋頭上推銷對話框，一進門就看到
 (function(){const nx=stockNpc.x,ny=stockNpc.y,bought=hasStockPhone();
  const pulse=0.5+0.5*Math.sin(time*5);
  ctx.save();
  ctx.strokeStyle='rgba(255,215,106,'+(0.45+0.5*pulse)+')';ctx.lineWidth=7;
  ctx.beginPath();ctx.ellipse(nx,ny+8,62+8*pulse,20+4*pulse,0,0,7);ctx.stroke();
  ctx.strokeStyle='rgba(255,90,168,'+(0.35+0.45*pulse)+')';ctx.lineWidth=4;
  ctx.beginPath();ctx.ellipse(nx,ny+8,78+10*pulse,26+5*pulse,0,0,7);ctx.stroke();
  for(let i=0;i<6;i++){const a=time*2.2+i*Math.PI/3;
   ctx.fillStyle='#ffe27a';ctx.font='900 24px sans-serif';ctx.textAlign='center';
   ctx.fillText('✦',nx+Math.cos(a)*86,ny-70+Math.sin(a)*64)}
  drawPersonDefault(ctx,nx,ny,1.08,'#26324a',time*2.4,false,-1,false,false,{skin:'#f2c79b',hair:'#191919',hairStyle:0});
  pxR(ctx,nx-14,ny-96,28,44,'#ffffff');pxR(ctx,nx-5,ny-96,10,38,'#c0272d'); // 白襯衫＋紅領帶
  pxR(ctx,nx-58,ny-72,34,44,'#101408');ctx.strokeStyle='#ffd76a';ctx.lineWidth=3;ctx.strokeRect(nx-58,ny-72,34,44); // 手上手機
  ctx.fillStyle='#37e08a';ctx.font='900 17px sans-serif';ctx.textAlign='center';ctx.fillText('📈',nx-41,ny-44);
  // 頭上對話框（買過不再推銷）
  const bw=bought?300:348,bh=bought?64:104,bx=Math.max(x+14,Math.min(nx-bw+40,x+o.w-bw-14)),by=ny-196-bh+Math.sin(time*3)*5;
  ctx.fillStyle='rgba(255,255,255,.97)';roundRect(ctx,bx,by,bw,bh,18);ctx.fill();
  ctx.strokeStyle='#c0272d';ctx.lineWidth=5;roundRect(ctx,bx,by,bw,bh,18);ctx.stroke();
  ctx.beginPath();ctx.moveTo(nx-18,by+bh-2);ctx.lineTo(nx+16,by+bh-2);ctx.lineTo(nx-4,by+bh+30);ctx.closePath();
  ctx.fillStyle='rgba(255,255,255,.97)';ctx.fill();
  ctx.textAlign='center';
  if(bought){ctx.fillStyle='#17663a';ctx.font='900 27px sans-serif';
   ctx.fillText('📱 股票行動購已開通！',bx+bw/2,by+42);}
  else{ctx.fillStyle='#c0272d';ctx.font='900 29px sans-serif';
   ctx.fillText('📱 股票行動購！',bx+bw/2,by+38);
   ctx.fillStyle='#26324a';ctx.font='900 23px sans-serif';
   ctx.fillText('一次性 $500,000，右下手機隨時看股價',bx+bw/2,by+70);
   ctx.fillStyle='#8a5a10';ctx.font='900 22px sans-serif';
   ctx.fillText('👉 點我購買！',bx+bw/2,by+96);}
  ctx.fillStyle='#ffd76a';ctx.font='900 40px sans-serif';
  ctx.fillText('▼',nx,ny-178+Math.abs(Math.sin(time*4))*14);
  ctx.restore();})();
 // 暖黃吊燈
 [180,360,540].forEach(lx=>{const lg=ctx.createRadialGradient(lx,y+70,8,lx,y+70,210);
  lg.addColorStop(0,'rgba(255,196,90,.34)');lg.addColorStop(1,'rgba(255,196,90,0)');
  ctx.fillStyle=lg;ctx.beginPath();ctx.arc(lx,y+70,210,0,7);ctx.fill();
  pxR(ctx,lx-4,y+6,8,34,'#5a3a1a');pxR(ctx,lx-24,y+40,48,20,'#c99a3a');pxR(ctx,lx-16,y+56,32,10,'#ffd76a')});
 // 牆框＋右牆門洞
 ctx.strokeStyle='#c99a5b';ctx.lineWidth=8;ctx.strokeRect(x,y,o.w,o.h);
 pxR(ctx,x+o.w-6,y+150,16,120,'#ffd76a');
 // v2.9.23 拿掉門外直字（原畫在建築外地板上，門面已有招牌）
 if(nearTable&&nearTable.kind==='stock'){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(x+16,y-104,o.w-32,240)}
 ctx.restore();
}
function drawStockRoof(ctx,time){ // v2.9.24 股票室門面：2.5D Q版像素（奶油牆/深綠柱/橘霓虹/70年代證券行）
 const o=STOCK,inside=inStock(player.x,player.y);
 ctx.save();ctx.beginPath();ctx.rect(o.x-64,o.y-200,o.w+128,o.h+240);ctx.clip(); // v2.9.29 門面整體裁切，室外只准門面框內
 ctx.globalAlpha=inside?0.10:0.98;
 const x=o.x,y=o.y,w=o.w,h=o.h;
 if(!inside)fetchStockData(false);
 const s=pxBuildingShell(ctx,o,time,-1,{
  wall:'#e3c491',wallDark:'rgba(122,82,36,.38)',wallLight:'rgba(255,244,210,.5)',
  side:'#b98f56',sideDark:'rgba(80,50,16,.42)',sideLight:'rgba(255,230,180,.35)',
  roofTop:'#2e6e4e',roofLine:'rgba(10,40,24,.55)',roofLight:'rgba(170,255,205,.22)',
  parapet:'#17452e',trim:'#ffb84d',accent:'#ff4d4d',pillar:'#1f5a3c',base:'#3a2410'});
 const fx=s.fx,fy=s.fy,fw=s.fw;
 pxSignBoard(ctx,x+40,y-132,w-80,84,'#1a0f08','#ffb84d','📈 股票觀看室','#ffe9b8','#ff8c1a',time,['#ffb84d','#ff4d4d']);
 // 行情跑馬燈條（真指數，裁切在條內不溢出）
 pxBlock(ctx,x+30,y-38,w-60,40,'rgba(0,0,0,.4)');
 pxR(ctx,x+34,y-42,w-68,40,'#101408');ctx.strokeStyle='#ffb84d';ctx.lineWidth=4;
 ctx.strokeRect(x+34,y-42,w-68,40);
 const ix=stockData.index;
 ctx.font='900 25px monospace';ctx.textAlign='center';
 ctx.save();ctx.beginPath();ctx.rect(x+38,y-40,w-76,36);ctx.clip(); // v2.9.27 門面行情條裁切在條內框內
 if(ix&&ix.price!=null){ctx.fillStyle=stkColor(ix.change);
  ctx.fillText('加權 '+stkFmt(ix.price,2)+' '+(ix.change>0?'▲':'▼')+stkFmt(Math.abs(ix.changePct),2)+'%',x+w/2,y-14)}
 else{ctx.fillStyle='#ffb84d';ctx.fillText('加權指數・成交量前10・查股價',x+w/2,y-14)}
 ctx.restore();
 // 三面像素窗：暖黃看盤室、像素客人、老螢幕、行情表
 [0,1,2].forEach(i=>{
  const wx=x+46+i*((w-92)/3),ww=(w-92)/3-20,wy=y+14,wh=182;
  pxPixelWindow(ctx,wx,wy,ww,wh,'#5a3a1a','#ffe2a8','#c98f3e',(ix2,iy,iw,ih)=>{
   // 吊燈
   pxR(ctx,ix2+iw/2-2,iy,5,26,'#5a3a1a');pxBlock(ctx,ix2+iw/2-17,iy+26,34,16,'#c99a3a');
   pxBlock(ctx,ix2+iw/2-9,iy+40,18,8,'#ffe9a8');
   if(i===1){ // 中央大螢幕牆（像素K線）
    pxR(ctx,ix2+12,iy+52,iw-24,ih-96,'#10240f');
    ctx.strokeStyle='#8a6a3a';ctx.lineWidth=4;ctx.strokeRect(ix2+12,iy+52,iw-24,ih-96);
    const bars=[26,40,32,52,44,62,54];
    bars.forEach((bh,k)=>{const bx=ix2+24+k*((iw-48)/7);
     pxR(ctx,bx+5,iy+ih-52-bh,3,bh+12,k%3===1?'#37e08a':'#ff4d4d');
     pxR(ctx,bx,iy+ih-46-bh,13,Math.max(12,bh*0.55),k%3===1?'#37e08a':'#ff4d4d')});
    ctx.fillStyle='#ffb84d';ctx.font='900 17px monospace';ctx.textAlign='center';
    ctx.fillText('2330 台積電',ix2+iw/2,iy+72);
   }else{ // 看盤客人坐長桌＋老電腦
    pxR(ctx,ix2+12,iy+ih-46,iw-24,14,'#6e451a');pxR(ctx,ix2+12,iy+ih-46,iw-24,5,'#a8743a');
    pxPixelPerson(ctx,ix2+iw*0.32,iy+ih-30,1.05,i?'#7a1f3a':'#26324a','#f2c79b',i?'#3a2415':'#191919');
    pxPixelPerson(ctx,ix2+iw*0.68,iy+ih-30,1.05,i?'#1f5a3c':'#8a5a10','#e8b184','#22222c');
    pxR(ctx,ix2+iw-56,iy+ih-88,42,34,'#d8cfb8');pxR(ctx,ix2+iw-51,iy+ih-83,32,24,'#10240f');
    ctx.fillStyle=i?'#ff4d4d':'#37e08a';ctx.font='900 15px monospace';ctx.textAlign='center';
    ctx.fillText(i?'▲2.06%':'2330',ix2+iw-35,iy+ih-66);
    if(i===0){ // 紙本行情表
     pxR(ctx,ix2+12,iy+50,44,62,'#f3e6c8');ctx.strokeStyle='#8a6a3a';ctx.lineWidth=3;
     ctx.strokeRect(ix2+12,iy+50,44,62);
     for(let k=0;k<5;k++)pxR(ctx,ix2+18,iy+60+k*10,32,4,'rgba(90,58,26,.5)');}
   }});
 });
 pxAwning(ctx,x+34,y+212,w-68,'#17663a','#f2e2c8');
 // 右門（像素門框＋玻璃門＋金把手＋門燈）
 const dx=x+w-28,dy=y+252;
 pxBlock(ctx,dx-6,dy-8,48,118,'rgba(0,0,0,.4)');
 pxR(ctx,dx,dy,36,110,'#17452e');ctx.strokeStyle='#ffb84d';ctx.lineWidth=5;ctx.strokeRect(dx,dy,36,110);
 pxR(ctx,dx+7,dy+10,22,54,'#ffe2a8');pxR(ctx,dx+7,dy+10,22,18,'#fff3d0');
 for(let i=0;i<3;i++)pxR(ctx,dx+9+i*7,dy+50-i*12,12,7,'rgba(255,255,255,.55)');
 pxBlock(ctx,dx+4,dy+72,7,16,'#ffb84d');
 pxBlock(ctx,dx+8,dy-26,20,14,Math.floor(time*2)%2?'#ffb84d':'#ff8c1a');
 // v2.9.29 門邊直字整條拿掉（畫在門面外地板上，第三次溢出）
 // 綠毯（像素階梯透視）＋盆栽
 for(let i=0;i<4;i++)pxR(ctx,x+86-i*10,y+h-4+i*7,w-172+i*20,7,i%2?'#14532d':'#17663a');
 pxR(ctx,x+86,y+h-4,w-172,4,'#ffb84d');
 drawSprite(ctx,'plant',x+54,y+h+8,104,false);drawSprite(ctx,'plant',x+w-54,y+h+8,104,true);
 if(!inside){ctx.fillStyle='#ffe9b8';ctx.font='900 25px sans-serif';ctx.textAlign='center';
  ctx.shadowColor='#000';ctx.shadowBlur=8;
  ctx.fillText('70年代證券行・營業員在裡面',x+w/2,y+302);ctx.shadowBlur=0}
 ctx.restore();
}
let stockPanelTimer=null,stockSel=null;
function stockQuoteRow(q,extra){
 const fav=stockFavs().some(f=>f.code===q.code);
 return '<div class="stkRow" data-code="'+q.code+'"><span class="stkCode">'+q.code+'</span>'
  +'<span class="stkName">'+escHtml(q.name)+'</span>'
  +'<span class="stkPrice" style="color:'+stkColor(q.change)+'">'+stkFmt(q.price)+'</span>'
  +'<span style="color:'+stkColor(q.change)+'">'+(q.change>0?'▲':q.change<0?'▼':'')+stkFmt(Math.abs(q.change||0))+' ('+stkFmt(q.changePct,2)+'%)</span>'
  +(extra||'')+'<button class="sgTradeBtn" data-buy="'+q.code+'" data-name="'+escHtml(q.name)+'" data-price="'+(q.price||0)+'">買進</button>'
  +'<button class="stkFav" data-fav="'+q.code+'" data-name="'+escHtml(q.name)+'">'+(fav?'⭐':'☆')+'</button></div>';
}
async function openStockPanel(fromPhone){
 let el=$('officePanel');
 if(!el){el=document.createElement('div');el.id='officePanel';document.body.appendChild(el)}
 el.innerHTML='<div class="officeCard stockCard"><h2>'+(fromPhone?'📱 股票行動購':'📈 股票觀看室')+'</h2>'
  +'<div id="stkIndex" class="stkIndex">行情載入中…</div>'
  +'<div id="stkGame"><div class="mgrNote">🪙 J幣股票比賽載入中…</div></div>'
  +'<canvas id="stkChart" width="640" height="180"></canvas>'
  +'<div class="stkSearch"><input id="stkQ" placeholder="輸入代號或名稱，例 2330 / 台積電">'
  +'<button class="btn primary" id="stkGo">查股價</button></div>'
  +'<div id="stkResult"></div>'
  +'<h3>⭐ 我的最愛</h3><div id="stkFavs"></div>'
  +'<h3>🔥 成交量前10名</h3><div id="stkTop"></div>'
  +'<div class="mgrNote" id="stkNote"></div>'
  +'<button class="btn primary sitBtn" id="officeClose">'+(fromPhone?'關閉手機':'回賭城')+'</button></div>';
 el.classList.add('on');sfx('click');
 $('officeClose').onclick=()=>{closeOfficePanel();clearInterval(stockPanelTimer)};
 const render=async()=>{
  await fetchStockData(true);
  const ix=stockData.index,ie=$('stkIndex');if(!ie)return;
  ie.innerHTML=ix&&ix.price!=null
   ?'台灣加權指數 <b style="color:'+stkColor(ix.change)+'">'+stkFmt(ix.price,2)+'</b> '
    +'<span style="color:'+stkColor(ix.change)+'">'+(ix.change>0?'▲':'▼')+stkFmt(Math.abs(ix.change),2)
    +' ('+stkFmt(ix.changePct,2)+'%)</span><br><small>開 '+stkFmt(ix.open,2)+' 高 '+stkFmt(ix.high,2)
    +' 低 '+stkFmt(ix.low,2)+(ix.amount?' 成交金額約 '+stkFmt(ix.amount/100,0)+' 億':'')+'</small>'
   :'行情載入中…';
  const favs=stockFavs();
  $('stkFavs').innerHTML=favs.length?favs.map(f=>{const q=stockData.favs[f.code];
    return q?stockQuoteRow(q,'<span class="stkVol">量 '+stkFmt(q.volume,0)+'張</span>')
     :'<div class="stkRow"><span class="stkCode">'+f.code+'</span><span class="stkName">'+escHtml(f.name)+'</span><span>載入中</span></div>'}).join('')
   :'<div class="mgrNote">還沒有最愛，查到股票按 ☆ 加入</div>';
  $('stkTop').innerHTML=stockData.top.length
   ?stockData.top.map((q,i)=>stockQuoteRow(q,'<span class="stkVol">'+(i+1)+'. 量 '+stkFmt(q.volume,0)+'張</span>')).join('')
   :'<div class="mgrNote">載入中…</div>';
  $('stkNote').textContent='資料：臺灣證券交易所即時資訊（可能延遲）・更新 '
   +(stockData.fetchedAt?new Date(stockData.fetchedAt).toLocaleTimeString('zh-TW'):'—')
   +(stockData.err?'・'+stockData.err:'');
  bindStockRows(el); drawStockChart(stockSel||'t00');
 };
 const search=async()=>{
  const q=$('stkQ').value.trim();if(!q)return;
  $('stkResult').innerHTML='<div class="mgrNote">查詢中…</div>';
  const base=cloudBase()||'https://jj-casino.onrender.com';
  try{const j=await(await fetchTimeout(base+'/api/stock/search?q='+encodeURIComponent(q),{},10000)).json();
   $('stkResult').innerHTML=(j.quotes&&j.quotes.length)
    ?j.quotes.map(x=>stockQuoteRow(x,'<span class="stkVol">開'+stkFmt(x.open)+' 高'+stkFmt(x.high)+' 低'+stkFmt(x.low)+' 量'+stkFmt(x.volume,0)+'張</span>')).join('')
    :'<div class="mgrNote">查不到「'+escHtml(q)+'」，換代號試試</div>';
   if(j.quotes&&j.quotes[0]){stockSel=j.quotes[0].code;drawStockChart(stockSel)}
  }catch(e){$('stkResult').innerHTML='<div class="mgrNote">連不上雲端查股價</div>'}
  bindStockRows(el);
 };
 $('stkGo').onclick=search;
 $('stkQ').onkeydown=e=>{if(e.key==='Enter')search()};
 render();loadStockGame();clearInterval(stockPanelTimer);
 stockPanelTimer=setInterval(()=>{if(el.classList.contains('on')){render();loadStockGame()}else clearInterval(stockPanelTimer)},30000);
}

/* v2.9.43 J幣股票比賽：獨立J幣初始100萬，股票室/行動購都能買賣，庫存查詢，股王榜 */
let sgAccountCache=null,sgStarted=false,sgAccountName='',sgLoadPromise=null;
const jfmt=n=>'J$'+Math.round(n).toLocaleString('en-US');
async function fetchTimeout(url,opts,ms){const c=new AbortController();const t=setTimeout(()=>c.abort(),ms||12000);
 try{return await fetch(url,Object.assign({},opts||{},{signal:c.signal}))}finally{clearTimeout(t)}}
async function sgFetch(path,body){const base=cloudBase()||'https://jj-casino.onrender.com';
 const r=await fetchTimeout(base+path,body?{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(Object.assign({name:curName,authToken:authToken||undefined},body))}:{},
  path.includes('trade')?15000:8000); // v2.9.48 成交最多等15秒，不無限成交中
 let j=null; try{j=await r.json()}catch(e){}
 if(!j)throw new Error('雲端回應異常（HTTP '+r.status+'）');
 if(!r.ok&&!j.msg)j.msg='雲端忙碌（HTTP '+r.status+'），再試一次';
 return j}
function sgCacheKey(){return 'jj-sg-account-'+normName(curName)}
function sgRestoreLocal(){ // v2.9.48 本機先顯示上次餘額/庫存，不顯示—、不像買的不見
 if(sgAccountCache&&sgAccountName===normName(curName))return sgAccountCache;
 try{const j=JSON.parse(localStorage.getItem(sgCacheKey())||'null');
  if(j&&j.account){sgAccountCache=j.account;sgAccountName=normName(curName);return sgAccountCache}}catch(e){}
 return null}
function sgIsPlaceholderAcc(a){return !!a&&Math.round(a.cash||0)===1000000&&!(a.holdings||[]).length&&!(a.trades||[]).length&&!(a.seq||0)}
function sgSetCache(acc){ // v2.9.44 舊回應不蓋新庫存；v2.9.49 佔位100萬不蓋本機真庫存
 if(!acc)return;
 if(sgAccountName!==normName(curName)){sgAccountCache=null;sgAccountName=normName(curName)}
 if(sgAccountCache&&sgIsPlaceholderAcc(acc)&&!sgIsPlaceholderAcc(sgAccountCache))return;
 if(sgAccountCache&&(acc.seq||0)<(sgAccountCache.seq||0))return;
 sgAccountCache=acc;
 try{localStorage.setItem(sgCacheKey(),JSON.stringify({account:acc,at:Date.now()}))}catch(e){}}
async function sgLoadAccount(){ // 同時間只抓一次，30秒定時器不疊加塞車
 sgRestoreLocal();
 if(sgLoadPromise)return sgLoadPromise;
 sgLoadPromise=(async()=>{const j=await sgFetch('/api/stock/account',{localAccount:sgAccountCache||undefined}); // v2.9.49 帶本機真庫存給雲端恢復佔位
  if(!j.ok)throw new Error(j.msg||j.error||'帳戶載入失敗');
  sgSetCache(j.account);sgStarted=j.started;return sgAccountCache})()
  .finally(()=>{sgLoadPromise=null});
 return sgLoadPromise}
async function loadStockGame(){const el=$('stkGame');if(!el)return;
 sgRestoreLocal();
 if(sgAccountCache)renderStockGame(); // 先顯示最後資料，不一直轉
 try{await sgLoadAccount(); if($('stkGame'))renderStockGame();
 }catch(e){ const el2=$('stkGame'); if(!el2)return;
  if(sgAccountCache){renderStockGame();
   const n=document.createElement('div');n.className='mgrNote';
   n.textContent='⚠️ 連不上雲端，顯示最後資料（'+new Date(sgAccountCache.updatedAt||Date.now()).toLocaleTimeString('zh-TW')+'）';
   el2.prepend(n);return}
  el2.innerHTML='<div class="mgrNote">🪙 J幣股票比賽連不上雲端或逾時：'+escHtml(e.message||e)+'</div>'
   +'<button class="btn primary sitBtn" id="sgRetry">🔄 重新載入</button>';
  const rb=$('sgRetry');if(rb)rb.onclick=()=>{el2.innerHTML='<div class="mgrNote">🪙 載入中…</div>';loadStockGame()}}}
function renderStockGame(){const el=$('stkGame'),a=sgAccountCache;if(!el||!a)return;
 const plCol=a.ret>0?'#ff4d4d':a.ret<0?'#37e08a':'#ffe9b8';
 const holds=a.holdings.length?a.holdings.map(h=>
  '<div class="stkRow sgHold"><span class="stkCode">'+h.code+'</span><span class="stkName">'+escHtml(h.name)+'</span>'
  +'<span>'+h.shares.toLocaleString()+'股</span><span class="stkVol">成本 '+stkFmt(h.avgCost)+'・現價 '+stkFmt(h.price)+'</span>'
  +'<span style="font-weight:900">市值 '+jfmt(h.value)+'</span>'
  +'<span style="color:'+(h.pl>0?'#ff4d4d':h.pl<0?'#37e08a':'#ffe9b8')+';font-weight:900">'
  +(h.pl>=0?'+':'−')+jfmt(Math.abs(h.pl)).slice(2)+' ('+(h.plPct>=0?'+':'')+h.plPct+'%)</span>'
  +'<button class="sgTradeBtn sell" data-sell="'+h.code+'" data-name="'+escHtml(h.name)+'" data-price="'+h.price+'" data-shares="'+h.shares+'">賣出</button></div>').join('')
  :'<div class="mgrNote">還沒有庫存，搜尋股票按「買進」開始佈局</div>';
 const trades=a.trades&&a.trades.length?'<div class="mgrNote" style="text-align:left">最近交易：'
  +a.trades.slice(0,5).map(t=>(t.side==='buy'?'買':'賣')+' '+escHtml(t.name)+' '+t.shares+'股 @'+stkFmt(t.price)).join('・')+'</div>':'';
 el.innerHTML='<h3>🪙 J幣股票比賽</h3>'
  +'<div class="sgSummary"><span>總資產<b>'+jfmt(a.total)+'</b></span>'
  +'<span>J幣餘額<b>'+jfmt(a.cash)+'</b></span>'
  +'<span>股票市值<b>'+jfmt(a.marketValue)+'</b></span>'
  +'<span>報酬率<b style="color:'+plCol+'">'+(a.retPct>=0?'+':'')+a.retPct+'%</b></span></div>'
  +'<div class="mgrNote">'+(sgStarted?'🏁 比賽進行中（12/28 開始計績，基準 '+jfmt(a.base)+'）'
    :'📅 12/28 週一正式開始比賽，現在先買先佈局；每人初始 J$1,000,000，跟賭城錢包分開')
  +'・手續費0.1425%、賣出證交稅0.3%</div>'
  +'<h3>📦 我的庫存</h3>'+holds+trades
  +'<button class="btn primary sitBtn" id="sgRankBtn">📈 看股王排行榜</button>';
 el.querySelectorAll('[data-sell]').forEach(b=>b.onclick=ev=>{ev.stopPropagation();
  openTradeDialog('sell',b.dataset.sell,b.dataset.name,parseFloat(b.dataset.price),parseInt(b.dataset.shares))});
 const rb=$('sgRankBtn');if(rb)rb.onclick=()=>{closeOfficePanel();clearInterval(stockPanelTimer);openLeaderboard('stock')};
}
function openTradeDialog(side,code,name,price,ownShares){
 let el=$('tradePanel');
 if(!el){el=document.createElement('div');el.id='tradePanel';document.body.appendChild(el)}
 sgRestoreLocal(); const a=sgAccountCache;
 el.innerHTML='<div class="officeCard stockCard" style="text-align:center"><h2>'
  +(side==='buy'?'🟥 買進':'🟩 賣出')+' '+code+' '+escHtml(name)+'</h2>'
  +'<div class="stkIndex">現價 <b>'+stkFmt(price)+'</b> J幣/股</div>'
  +'<div class="mgrNote" id="sgBalance">'+(side==='buy'
    ?(a?'J幣餘額 '+jfmt(a.cash)+'・最多約買 '+(price>0?Math.floor(a.cash/(price*1.001425)).toLocaleString():'—')+' 股':'J幣餘額載入中…')
    :'你持有 '+(ownShares||0).toLocaleString()+' 股')+'</div>'
  +'<div class="sgQtyRow"><button class="sgUnit on" data-unit="1">股</button>'
  +'<button class="sgUnit" data-unit="1000">張（1000股）</button>'
  +'<input id="sgQty" type="number" inputmode="numeric" min="1" value="'+(side==='buy'?'100':'1')+'"></div>'
  +'<div class="sgQuick">'+[100,500,1000,5000].map(n=>'<button data-q="'+n+'">'+n+'股</button>').join('')
  +(side==='sell'?'<button data-q="'+(ownShares||0)+'">全部賣出</button>':'')+'</div>'
  +'<div id="sgEst" class="mgrNote" style="font-size:18px"></div>'
  +'<div id="sgMsg" style="min-height:26px;color:#ff8a8a;font-weight:900"></div>'
  +'<button class="btn primary sitBtn" id="sgConfirm">✅ 確認'+(side==='buy'?'買進':'賣出')+'</button>'
  +'<button class="btn sitBtn" id="sgCancel">取消</button></div>';
 el.classList.add('on');sfx('click');
 let unit=1;
 const shares=()=>Math.max(0,Math.floor((parseFloat($('sgQty').value)||0)*unit));
 const est=()=>{const sh=shares(),amt=price*sh,fee=Math.max(20,Math.round(amt*0.001425));
  $('sgEst').innerHTML=sh>0?(side==='buy'
   ?'約需 <b>'+jfmt(amt+fee)+'</b>（股款 '+jfmt(amt)+'＋手續費 '+jfmt(fee)+'），以成交當下真股價為準'
   :'約拿回 <b>'+jfmt(amt-fee-Math.round(amt*0.003))+'</b>（股款 '+jfmt(amt)+'－手續費 '+jfmt(fee)+'－證交稅 '+jfmt(Math.round(amt*0.003))+'），以成交當下真股價為準')
   :'輸入股數'};
 el.querySelectorAll('.sgUnit').forEach(b=>b.onclick=()=>{unit=parseInt(b.dataset.unit);
  el.querySelectorAll('.sgUnit').forEach(x=>x.classList.toggle('on',x===b));est()});
 el.querySelectorAll('[data-q]').forEach(b=>b.onclick=()=>{unit=1;
  el.querySelectorAll('.sgUnit').forEach(x=>x.classList.toggle('on',x.dataset.unit==='1'));
  $('sgQty').value=b.dataset.q;est()});
 $('sgQty').oninput=est;est();
 $('sgCancel').onclick=()=>el.classList.remove('on');
 let pendingTradeId=null;
 const refreshBalance=()=>{const a2=sgAccountCache,b=$('sgBalance');if(!b)return;
  if(side==='buy')b.textContent=a2?'J幣餘額 '+jfmt(a2.cash)+'・最多約買 '+(price>0?Math.floor(a2.cash/(price*1.001425)).toLocaleString():'—')+' 股':'J幣餘額載入失敗，按確認會重試載入'};
 if(side==='buy'&&!sgAccountCache){$('sgConfirm').disabled=true;$('sgMsg').textContent='餘額載入中…';
  sgLoadAccount().then(()=>{refreshBalance();$('sgMsg').textContent='';$('sgConfirm').disabled=false;renderStockGame()})
   .catch(e=>{refreshBalance();$('sgMsg').textContent='餘額載入失敗：'+(e.message||e)+'，按確認重試';$('sgConfirm').disabled=false})}
 $('sgConfirm').onclick=async()=>{const sh=shares();
  if(!(sh>0)){$('sgMsg').textContent='先輸入股數';return}
  $('sgConfirm').disabled=true;
  try{
   if(side==='buy'&&!sgAccountCache){$('sgMsg').textContent='餘額載入中…';await sgLoadAccount();refreshBalance();renderStockGame()}
   const a2=sgAccountCache,amt=price*sh,fee=Math.max(20,Math.round(amt*0.001425));
   if(side==='buy'&&a2&&a2.cash<Math.round(amt)+fee){
    $('sgMsg').textContent='J幣不夠：需要 '+jfmt(Math.round(amt)+fee)+'，你有 '+jfmt(a2.cash);
    $('sgConfirm').disabled=false;return}
   if(side==='sell'&&sh>(ownShares||0)){
    $('sgMsg').textContent='持股不夠：你有 '+(ownShares||0).toLocaleString()+' 股';
    $('sgConfirm').disabled=false;return}
  }catch(e){$('sgMsg').textContent='餘額載入失敗：'+(e.message||e)+'，再按一次重試';
   $('sgConfirm').disabled=false;return}
  $('sgMsg').textContent='成交中…（最多等15秒）';
  if(!pendingTradeId)pendingTradeId='t-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
  const tradeId=pendingTradeId;
  try{const j=await sgFetch('/api/stock/trade',{code,side,shares:sh,tradeId,localAccount:sgAccountCache||undefined}); // v2.9.50 成交前先恢復真庫存
   if(!j.ok){$('sgMsg').textContent=(j.msg||'成交失敗')+'，可改股數或再按一次';
    if(j.error!=='save-fail')pendingTradeId=null;
    $('sgConfirm').disabled=false;return}
   pendingTradeId=null;sgSetCache(j.account);el.classList.remove('on');sfx('win');renderStockGame();
   toast('<div class="settleAmt win">'+(side==='buy'?'🟥 買進成功':'🟩 賣出成功')+'</div>'
    +'<div class="settleLabel">'+code+' '+escHtml(name)+' '+sh.toLocaleString()+'股 @'+stkFmt(j.price||price)+'</div>'
    +'<div class="settleFormula">J幣餘額 '+jfmt(j.account.cash)+'・總資產 '+jfmt(j.account.total)+'</div>',5200);
  }catch(e){
   // 逾時可能已成交：查一次帳戶確認，不直接叫使用者重買
   $('sgMsg').textContent='等太久，確認有沒有成交…';
   try{const acc=await sgLoadAccount();
    if(acc&&(acc.trades||[]).some(t=>t.id===tradeId)){
     pendingTradeId=null;el.classList.remove('on');sfx('win');renderStockGame();
     toast('<div class="settleAmt win">✅ 已成交</div><div class="settleLabel">'+code+' '+escHtml(name)+' '+sh.toLocaleString()+'股</div>'
      +'<div class="settleFormula">J幣餘額 '+jfmt(acc.cash)+'・總資產 '+jfmt(acc.total)+'</div>',5200);return}
   }catch(e2){}
   $('sgMsg').textContent='成交逾時、尚未確認成交。再按一次會重試同一筆，不會重複扣款';
   $('sgConfirm').disabled=false}}};
window.__loadStockGame=loadStockGame;
let _sgAutoAt=0;
async function sgAutoRestoreAll(){ // v2.9.50 全部真人J幣恢復：進賭城就帶本機真庫存上雲，不用開股票頁；佔位不蓋真庫存
 if(!nameConfirmed||Date.now()-_sgAutoAt<30000)return; _sgAutoAt=Date.now();
 try{
  const caches=[];
  for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);
   if(!k||!k.startsWith('jj-sg-account-'))continue;
   try{const j=JSON.parse(localStorage.getItem(k)||'null');
    if(j&&j.account&&j.account.name&&!sgIsPlaceholderAcc(j.account))caches.push(j.account)}catch(e){}}
  for(const acc of caches){
   if(normName(acc.name)===normName(curName)){sgRestoreLocal();await sgLoadAccount().catch(()=>{})}
   else await sgFetch('/api/stock/restore-real',{targetName:acc.name,localAccount:acc}).catch(()=>{});
  }
 }catch(e){}}
window.__sgAutoRestoreAll=sgAutoRestoreAll;
/* v2.9.43 股王排行榜分頁 */
let boardTab='casino',sgRankCache=null,sgRankAt=0,sgRankOpen=null;
function boardTabsHTML(){return '<div class="boardTabs">'
 +'<button data-btab="casino" class="'+(boardTab==='casino'?'on':'')+'">🏆 賭城榜</button>'
 +'<button data-btab="stock" class="'+(boardTab==='stock'?'on':'')+'">📈 股王榜</button></div>'}
function bindBoardTabs(el){el.querySelectorAll('[data-btab]').forEach(b=>b.onclick=()=>{
 boardTab=b.dataset.btab;sfx('click');boardDetailKey=null;
 if(boardTab==='stock')renderStockRank(el,true);else renderLeaderboard(el)})}
async function renderStockRank(el,force){
 if(!force&&Date.now()-sgRankAt<14000&&sgRankCache){/* 用快取不重抓 */}
 else{try{const j=await sgFetch('/api/stock/rank');if(j.ok){sgRankCache=j;sgRankAt=Date.now()}}catch(e){sgRankCache=sgRankCache||null}}
 const d=sgRankCache,medals=['🥇','🥈','🥉'];
 if(!d){el.innerHTML='<div class="boardCard">'+ledFrameHTML()+'<div class="boardHead"><div class="promptTitle">📈 股王排行榜<small>載入中…</small></div>'
   +'<button class="wardCloseX" id="boardCloseX">✕</button></div>'+boardTabsHTML()
   +'<div class="boardScroll"><div class="boardFeedRow"><span>⚠️ 連不上雲端或逾時，股王榜載入失敗</span></div>'
   +'<button class="btn primary sitBtn" id="sgRankRetry">🔄 重新載入股王榜</button></div></div>';
  $('boardCloseX').onclick=closeLeaderboard;bindBoardTabs(el);
  const rr=$('sgRankRetry');if(rr)rr.onclick=()=>renderStockRank(el,true);return}
 const rowOf=r=>{const me=!r.ai&&normName(r.name)===normName(curName);
  const open=sgRankOpen===r.name+'|'+(r.ai?1:0);
  const detail=open?'<div class="sgRankDetail">'
   +(r.holdings.length?r.holdings.map(h=>'<div class="boardFeedRow"><span>'+h.code+' '+escHtml(h.name)
     +' '+h.shares.toLocaleString()+'股・成本'+stkFmt(h.avgCost)+'・現價'+stkFmt(h.price)+'</span><small>'
     +jfmt(h.value)+'（'+(h.plPct>=0?'+':'')+h.plPct+'%）</small></div>').join('')
    :'<div class="boardFeedRow"><span>還沒買股票，現金 '+jfmt(r.cash)+'</span></div>')
   +'<div class="boardFeedRow"><span>J幣現金 '+jfmt(r.cash)+'・股票市值 '+jfmt(r.marketValue)+'</span></div></div>':'';
  return '<div class="boardRow tap'+(me?' me':'')+(r.rank<=3?' top'+r.rank:'')+'" data-sgrank="'+escHtml(r.name)+'|'+(r.ai?1:0)+'">'
   +'<span class="boardRank">'+(medals[r.rank-1]||r.rank)+'</span>'
   +'<span class="boardName">'+escHtml(r.name)+(me?'<em class="boardMeTag">你</em>'
    :r.ai?'<em class="bdAiTag">AI</em>':'<em class="boardRealTag">真人</em>')+'</span>'
   +'<span class="boardAmt">'+jfmt(r.total)+'<small style="display:block;color:'
   +(r.retPct>0?'#ff8a8a':r.retPct<0?'#37e08a':'#ffe9b8')+'">'
   +(r.retPct>=0?'+':'')+r.retPct+'%</small></span><span class="boardGo">'+(open?'▾':'›')+'</span></div>'+detail};
 const top=d.rows.slice(0,30),reals=d.rows.filter(r=>!r.ai);
 const me=d.rows.find(r=>!r.ai&&normName(r.name)===normName(curName));
 el.innerHTML='<div class="boardCard">'+ledFrameHTML()+'<div class="boardHead"><div class="promptTitle">📈 股王排行榜'
  +'<small>'+(d.started?'比賽進行中':'12/28 週一正式開始，現在先佈局')
  +'・每人初始 J$1,000,000・真人＋150位AI・點名字看持股</small></div>'
  +'<button class="wardCloseX" id="boardCloseX" aria-label="關閉">✕</button></div>'
  +boardTabsHTML()
  +'<div class="boardScroll">'
  +(me?'<div class="boardWeek">你現在第 <b>'+me.rank+'</b> 名・總資產 <b>'+jfmt(me.total)
    +'</b>・報酬率 <b>'+(me.retPct>=0?'+':'')+me.retPct+'%</b><br>去股票觀看室或右下手機買賣股票</div>'
    :'<div class="boardWeek">你還沒開J幣帳戶，去股票觀看室就會自動開（初始 J$1,000,000）</div>')
  +'<div class="boardList">'+top.map(rowOf).join('')+'</div>'
  +'<div class="boardFeed"><b>👥 真人股王（共 '+reals.length+' 位）</b>'
  +'<div class="boardList" style="margin-top:8px">'+reals.map(rowOf).join('')+'</div></div>'
  +'<div class="promptNote">AI 同樣初始 J$1,000,000、用真股價買進，不作弊；總資產＝J幣現金＋股票市值（即時股價）</div>'
  +'</div><div class="wardFoot"><button class="btn primary sitBtn" id="boardClose">關閉</button></div></div>';
 $('boardClose').onclick=closeLeaderboard;$('boardCloseX').onclick=closeLeaderboard;
 bindBoardTabs(el);
 el.querySelectorAll('[data-sgrank]').forEach(r=>r.onclick=()=>{
  sgRankOpen=sgRankOpen===r.dataset.sgrank?null:r.dataset.sgrank;renderStockRank(el)});
 boardRestoreScroll(el,'stockrank');
}

function openStockNpc(){
 let el=$('officePanel');
 if(!el){el=document.createElement('div');el.id='officePanel';document.body.appendChild(el)}
 const bought=hasStockPhone(),enough=wallet.balance>=STOCK_PHONE_PRICE;
 el.innerHTML='<div class="officeCard stockCard" style="text-align:center"><h2>🧑‍💼 股票行動購</h2>'
  +'<div style="font-size:64px">📱📈</div>'
  +(bought
   ?'<div class="mgrNote" style="font-size:19px">你已經買了「股票行動購」！<br>右下手機隨時點開看加權指數、最愛、成交量前10、查股價。</div>'
    +'<button class="btn primary sitBtn" id="stkNpcOpen">📱 開手機看股票</button>'
   :'<div class="mgrNote" style="font-size:19px;line-height:1.7">老闆！買「<b>股票行動購</b>」，不用跑來股票觀看室，<br>'
    +'右下出現手機，賭城各處隨時看股票！<br>'
    +'一次性 <b>'+fmt(STOCK_PHONE_PRICE)+'</b>，買了永久使用。<br>'
    +'你的錢包：<b>'+fmt(wallet.balance)+'</b>'+(enough?'':'<br><span style="color:#ff8a8a">錢不夠，還差 '+fmt(STOCK_PHONE_PRICE-wallet.balance)+'，先去贏一點再來！</span>')+'</div>'
    +'<div id="stkNpcMsg" style="min-height:26px;color:#ff8a8a;font-weight:900"></div>'
    +'<button class="btn primary sitBtn" id="stkNpcBuy"'+(enough?'':' disabled style="opacity:.45"')+'>✅ 購買股票行動購 '+fmt(STOCK_PHONE_PRICE)+'</button>')
  +'<button class="btn sitBtn" id="officeClose">先不要</button></div>';
 el.classList.add('on');sfx('click');
 $('officeClose').onclick=closeOfficePanel;
 const op=$('stkNpcOpen');if(op)op.onclick=()=>openStockPanel(true);
 const bb=$('stkNpcBuy');if(bb)bb.onclick=()=>{
  const r=buyStockPhone();
  if(!r.ok){const m=$('stkNpcMsg');if(m)m.textContent='錢不夠，沒有扣款。錢包 '+fmt(wallet.balance);return}
  sfx('win');coinBurst();renderPrompt();
  toast('<div class="settleAmt win">📱 股票行動購</div>'
   +'<div class="settleLabel">購買成功！右下手機出現了</div>'
   +'<div class="settleFormula">一次性 '+fmt(STOCK_PHONE_PRICE)+'・錢包餘額 '+fmt(wallet.balance)+'</div>',5200);
  openStockPanel(true);};
}
window.__openStockNpc=openStockNpc;
function bindStockRows(el){
 el.querySelectorAll('[data-fav]').forEach(b=>b.onclick=ev=>{ev.stopPropagation();
  const code=b.dataset.fav,name=b.dataset.name,favs=stockFavs();
  const i=favs.findIndex(f=>f.code===code);
  if(i>=0)favs.splice(i,1);else favs.push({code,name});
  wallet.stockFavsAt=Date.now();saveWallet();sfx('click');openStockPanelRefresh(el)});
 el.querySelectorAll('[data-buy]').forEach(b=>b.onclick=ev=>{ev.stopPropagation();
  openTradeDialog('buy',b.dataset.buy,b.dataset.name,parseFloat(b.dataset.price)||0,0)});
 el.querySelectorAll('.stkRow[data-code]').forEach(r=>r.onclick=()=>{
  stockSel=r.dataset.code;drawStockChart(stockSel)});
}
function openStockPanelRefresh(el){ // 切換最愛後重開面板刷新（保留搜尋結果不重查）
 const res=$('stkResult')?$('stkResult').innerHTML:'';
 openStockPanel().then(()=>{const r=$('stkResult');if(r&&res)r.innerHTML=res;
  const e2=$('officePanel');if(e2)bindStockRows(e2)});
}
async function drawStockChart(code){
 const cv=$('stkChart');if(!cv)return;
 const base=cloudBase()||'https://jj-casino.onrender.com';
 try{const j=await(await fetchTimeout(base+'/api/stock/chart?code='+encodeURIComponent(code),{},10000)).json();
  const pts=j.points||[];if(!pts.length)return;
  const c=cv.getContext('2d'),W2=cv.width,H2=cv.height;
  c.fillStyle='#101408';c.fillRect(0,0,W2,H2);
  const prices=pts.map(p=>p.price),mn=Math.min(...prices),mx=Math.max(...prices),rg=(mx-mn)||1;
  const up=prices[prices.length-1]>=(j.prevClose||prices[0]);
  c.strokeStyle=up?'#ff4d4d':'#37e08a';c.lineWidth=3;c.beginPath();
  pts.forEach((p,i)=>{const x=14+i/(pts.length-1||1)*(W2-28),y=14+(1-(p.price-mn)/rg)*(H2-44);
   i?c.lineTo(x,y):c.moveTo(x,y)});
  c.stroke();
  c.fillStyle='#ffd76a';c.font='900 20px sans-serif';c.textAlign='left';
  c.fillText((code==='t00'?'加權指數':code)+' 今日走勢 高 '+stkFmt(mx)+' 低 '+stkFmt(mn),14,H2-10);
 }catch(e){}
}

/* ---- 監視器面板：6 鏡頭 ---- */
const CCTV_CAMS=['🚪 門口街道','🎰 拉霸區','🀄 麻將區','🃏 撲克區','♟ 棋類區','🏮 入口大廳'];
let cctvCam=0,cctvRaf=null;
function openOfficeCctv(){
 let el=$('officePanel');
 if(!el){el=document.createElement('div');el.id='officePanel';document.body.appendChild(el)}
 el.innerHTML='<div class="officeCard"><h2>🖥️ 監視器電腦</h2>'
  +'<canvas id="cctvCanvas" width="640" height="360"></canvas>'
  +'<div class="cctvBtns">'+CCTV_CAMS.map((c,i)=>'<button data-cam="'+i+'" class="'+(i===cctvCam?'on':'')+'">'+c+'</button>').join('')+'</div>'
  +'<button class="btn primary sitBtn" id="officeClose">關閉</button></div>';
 el.classList.add('on');sfx('click');
 el.querySelectorAll('[data-cam]').forEach(b=>b.onclick=()=>{cctvCam=+b.dataset.cam;sfx('click');
  el.querySelectorAll('[data-cam]').forEach(x=>x.classList.toggle('on',+x.dataset.cam===cctvCam))});
 $('officeClose').onclick=closeOfficePanel;
 cancelAnimationFrame(cctvRaf);
 const draw=()=>{const cv=$('cctvCanvas');if(!cv||!el.classList.contains('on'))return;
  drawCctv(cv.getContext('2d'),performance.now()/1000);cctvRaf=requestAnimationFrame(draw)};
 draw();
}
function closeOfficePanel(){const el=$('officePanel');if(el)el.classList.remove('on');cancelAnimationFrame(cctvRaf)}
function cctvPerson(c,x,y,col,ph){ // 像素小人（監視畫面）
 const st=Math.round(Math.sin(ph)*2)*3;
 c.fillStyle='rgba(0,0,0,.35)';c.fillRect(x-13,y-3,26,5);
 c.fillStyle='#2c2c34';c.fillRect(x-9+st,y-24,7,22);c.fillRect(x+3-st,y-24,7,22);
 c.fillStyle=col;c.fillRect(x-13,y-52,26,30);
 c.fillStyle='#f2c79b';c.fillRect(x-11,y-82,22,28);
 c.fillStyle='#222';c.fillRect(x-12,y-86,24,12);}
/* v2.8.4 監視器真畫面：內部鏡頭直接渲染賭城真場景（真桌台/機台/客人/玩家即時位置），不是假圖 */
const CCTV_REGIONS={1:[1050,2860],2:[1050,1680],3:[1050,2270],4:[1050,1090],5:[1050,3350]};
function drawCctvReal(c,t){
 const ctr=CCTV_REGIONS[cctvCam];if(!ctr)return false;
 const rw=1600,rh=900,sc=640/rw;
 const savedCam={x:cam.x,y:cam.y};
 cam.x=Math.max(0,Math.min(W-rw,ctr[0]-rw/2));
 cam.y=Math.max(0,Math.min(H-rh,ctr[1]-rh/2));
 /* 每鏡頭不同斜俯視角度：旋轉+剪切+垂直壓縮，像天花板監視器斜拍 */
 const ANG={1:[-0.035,-0.10,0.90],2:[0.028,0.08,0.86],3:[-0.02,0.12,0.92],4:[0.04,-0.07,0.88],5:[0,-0.05,0.94]}[cctvCam]||[0,0,1];
 c.save();
 c.translate(320,180);c.rotate(ANG[0]);c.transform(1,0,ANG[1],ANG[2],0,0);c.translate(-320,-180);
 c.scale(sc,sc);
 try{drawScene(c,rw,rh,t)}catch(e){}
 c.restore();cam.x=savedCam.x;cam.y=savedCam.y;
 c.setTransform(1,0,0,1,0,0);
 // 監視器色調：微微綠+暗角
 c.fillStyle='rgba(20,60,40,.14)';c.fillRect(0,0,640,360);
 const vg=c.createRadialGradient(320,180,150,320,180,420);
 vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.45)');
 c.fillStyle=vg;c.fillRect(0,0,640,360);
 return true;
}
function drawCctv(c,t){
 const W2=640,H2=360,R=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 c.textAlign='center';
 if(cctvCam!==0&&drawCctvReal(c,t)){
  // 真場景畫完，只疊監視器字（下面共用疊字段）
 }else if(cctvCam===0){ // 門口街道（俯視像素風）：賭城門口在上、馬路車流、行人走人行道
  // 賭城門面俯視：屋頂/招牌/大門/紅毯
  R(0,0,W2,118,'#3d0f1c');
  for(let r2=0;r2<3;r2++)for(let col2=0;col2<10;col2++){
   c.fillStyle=(r2+col2)%2?'#8f1626':'#78101f';
   const cxp=col2*72+(r2%2?36:0),cyp=14+r2*34;
   c.beginPath();c.moveTo(cxp,cyp-17);c.lineTo(cxp+36,cyp);c.lineTo(cxp,cyp+17);c.lineTo(cxp-36,cyp);c.closePath();c.fill();}
  R(0,0,W2,44,'#2a0f1e');R(0,44,W2,5,'#c99a5b');
  c.shadowColor='#ff2e88';c.shadowBlur=14;c.fillStyle='#ffe9f4';
  c.font='900 34px sans-serif';c.fillText('🎰 JJ 賭城',320,36);c.shadowBlur=0;
  R(262,58,116,60,'#ffe9b8');R(316,58,8,60,'#8a5a28'); // 大門透光（俯視門檻）
  [120,440].forEach(wx=>{R(wx,62,80,44,'#9fd8ff');R(wx+37,62,6,44,'#2c2138')});
  c.fillStyle='rgba(192,39,45,.92)'; // 紅毯從大門鋪到人行道
  c.beginPath();c.moveTo(288,118);c.lineTo(352,118);c.lineTo(366,168);c.lineTo(274,168);c.closePath();c.fill();
  c.strokeStyle='#ffd76a';c.lineWidth=3;c.stroke();
  // 人行道（像素磚）
  R(0,118,W2,54,'#8a8a96');
  for(let i=0;i<16;i++){R(i*42,118,3,54,'rgba(0,0,0,.25)');R(i*42+6,124,30,18,'rgba(255,255,255,.14)')}
  R(0,168,W2,6,'#5a5a66');
  // 馬路兩車道
  R(0,174,W2,140,'#2c2c34');
  for(let i=0;i<10;i++)R(i*68+8,240,40,7,'#ffe27a'); // 中央虛線
  R(0,182,W2,5,'rgba(255,255,255,.55)');R(0,300,W2,5,'rgba(255,255,255,.55)');
  R(0,314,W2,46,'#6e6e7a'); // 對面人行道
  for(let i=0;i<16;i++)R(i*42,314,3,46,'rgba(0,0,0,.22)');
  // 路燈光暈（俯視）
  [80,320,560].forEach(lx=>{
   const lg=c.createRadialGradient(lx,150,4,lx,150,64);
   lg.addColorStop(0,'rgba(255,226,122,.55)');lg.addColorStop(1,'rgba(255,226,122,0)');
   c.fillStyle=lg;c.beginPath();c.arc(lx,150,64,0,7);c.fill();
   R(lx-4,146,8,8,'#ffe27a');});
  // 車子俯視像素風：車身/擋風玻璃/車頂/四輪/車燈，兩方向車道
  const carTop=(cx,cy,col,dir)=>{
   c.fillStyle='rgba(0,0,0,.4)';c.beginPath();c.ellipse(cx,cy+16,58,15,0,0,7);c.fill();
   R(cx-54,cy-19,108,38,col);
   R(cx-54,cy-19,108,7,'rgba(255,255,255,.28)');
   R(cx-30,cy-15,58,30,'rgba(0,0,0,.22)'); // 車頂
   R(cx+(dir>0?30:-44),cy-14,14,28,'#bfe8ff'); // 前擋風玻璃
   R(cx+(dir>0?-46:34),cy-13,10,26,'#8fc4e8'); // 後窗
   [[-38,-23],[26,-23],[-38,15],[26,15]].forEach(w=>R(cx+w[0],cy+w[1],18,8,'#16161e'));
   const hx=cx+(dir>0?54:-62);
   R(hx,cy-15,8,9,'#fff6c8');R(hx,cy+6,8,9,'#fff6c8');
   const hg=c.createRadialGradient(hx+4,cy,2,hx+4,cy,54);
   hg.addColorStop(0,'rgba(255,246,200,.5)');hg.addColorStop(1,'rgba(255,246,200,0)');
   c.fillStyle=hg;c.beginPath();c.arc(hx+4,cy,54,0,7);c.fill();};
  [[0,208,'#d92c1a',1,150],[0.45,208,'#2456d6',1,118],[0.2,276,'#f2b705',-1,138],[0.7,276,'#e8e8f0',-1,104]].forEach(car=>{
   let cx=((t*car[4]+car[0]*980)%(W2+280))-140;if(car[3]<0)cx=W2-cx;
   carTop(cx,car[1],car[2],car[3]);});
  // 行人俯視：用賭城角色像素圖走人行道（真客人造型），進出大門的也有
  const walkers=[['monkey-girl',0.08,1,142],['hero-knight',0.5,-1,152],['mage',0.82,1,138],['panda-chef',0.3,-1,336]];
  walkers.forEach((p,i)=>{
   let px=((t*54*p[2]+p[1]*840)%(W2+160))-80;if(p[2]<0)px=W2-px;
   const bob=Math.abs(Math.sin(t*7+i*2))*3;
   c.fillStyle='rgba(0,0,0,.35)';c.beginPath();c.ellipse(px,p[3]+20,17,6,0,0,7);c.fill();
   if(!drawSprite(c,p[0],px,p[3]+16-bob,52,p[2]<0))cctvPerson(c,px,p[3]+18,'#229954',t*7+i*2);});
  // 進出大門的人（紅毯上上下走）
  const gy=118+((t*36)%56),gx=320+Math.sin(t*2)*10;
  c.fillStyle='rgba(0,0,0,.35)';c.beginPath();c.ellipse(gx,gy+20,17,6,0,0,7);c.fill();
  if(!drawSprite(c,'hero-spike',gx,gy+16-Math.abs(Math.sin(t*7))*3,52,false))cctvPerson(c,gx,gy+18,'#c0272d',t*7);
 }else if(false){
  // (舊假畫面停用 v2.8.4) 賭城內部鏡頭
  R(0,0,W2,H2,'#5a1220');
  for(let r=0;r<6;r++)for(let col=0;col<9;col++){
   c.fillStyle=(r+col)%2?'#8f1626':'#78101f';
   const cxp=col*80+(r%2?40:0),cyp=40+r*60;
   c.beginPath();c.moveTo(cxp,cyp-30);c.lineTo(cxp+40,cyp);c.lineTo(cxp,cyp+30);c.lineTo(cxp-40,cyp);c.closePath();c.fill();}
  R(0,0,W2,64,'#2a0f1e');R(0,64,W2,6,'#c99a5b');
  c.fillStyle='#ffd76a';c.font='900 34px sans-serif';
  c.fillText(CCTV_CAMS[cctvCam],320,44);
  const cols=['#c0392b','#2471a3','#229954','#b7950b','#7d3c98','#ca6f1e'];
  if(cctvCam===1){ // 拉霸區：一排機台燈閃
   for(let i=0;i<5;i++){const mx=52+i*116;
    R(mx,110,92,170,cols[i%6]);R(mx,110,92,14,'#ffd76a');
    R(mx+12,140,68,58,'#fff');
    c.font='34px sans-serif';c.fillText(['🍒','7','💎','⭐','🔔'][(i+Math.floor(t*2))%5],mx+46,182);
    for(let l=0;l<5;l++)R(mx+12+l*15,214,10,10,Math.floor(t*4+l+i)%2?'#ffe27a':'#8a6a20');
    R(mx+16,244,60,22,'#160404');}
  }else if(cctvCam===5){ // 入口大廳：排行榜看板＋點唱機＋紅毯
   R(220,84,200,104,'#241505');c.strokeStyle='#ffd76a';c.lineWidth=5;c.strokeRect(220,84,200,104);
   c.fillStyle='#ffe27a';c.font='900 28px sans-serif';c.fillText('🏆 排行榜',320,122);
   c.font='800 19px sans-serif';c.fillStyle='#ffe9b8';
   c.fillText('🥇 J爸',320,152);c.fillText('🥈 玩家2',320,178);
   R(56,110,84,140,'#8a1f5a');R(66,124,64,70,'#2c1030');
   for(let i=0;i<6;i++)R(70+i*10,132,7,44,cols[i]);
   R(500,110,84,140,'#3a2150');R(514,124,56,90,'#bfe8ff'); // 更衣室鏡子
   c.fillStyle='rgba(192,39,45,.85)';
   c.beginPath();c.moveTo(270,360);c.lineTo(370,360);c.lineTo(340,196);c.lineTo(300,196);c.closePath();c.fill();
  }else{ // 麻將/撲克/棋類：桌子＋桌面小物
   const felt=cctvCam===2?'#17663a':cctvCam===3?'#14532d':'#8a6238';
   [[170,190],[470,190],[320,292]].forEach((tb,ti)=>{
    c.fillStyle='rgba(0,0,0,.4)';c.beginPath();c.ellipse(tb[0],tb[1]+44,118,24,0,0,7);c.fill();
    R(tb[0]-104,tb[1]-8,208,52,'#4a2c10');
    c.fillStyle=felt;c.beginPath();c.ellipse(tb[0],tb[1]-8,110,42,0,0,7);c.fill();
    c.strokeStyle='#c99a5b';c.lineWidth=6;c.stroke();
    c.font='30px sans-serif';
    if(cctvCam===2){for(let i=0;i<6;i++){R(tb[0]-72+i*26,tb[1]-26,20,26,'#f6f2df');R(tb[0]-72+i*26,tb[1]-26,20,6,'#1e9e4a')}}
    else if(cctvCam===3){['A♠','K♥','Q♣'].forEach((cd,i)=>{R(tb[0]-58+i*42,tb[1]-32,34,48,'#fff');
      c.fillStyle=i===1?'#c02718':'#222';c.font='900 20px Georgia,serif';c.fillText(cd,tb[0]-41+i*42,tb[1]+2)});c.font='30px sans-serif'}
    else{for(let r=0;r<4;r++)for(let i=0;i<8;i++)R(tb[0]-76+i*20,tb[1]-38+r*16,18,14,(r+i)%2?'#e8cf9e':'#b98a4e');
     c.fillStyle='#c0272d';c.font='900 26px sans-serif';c.fillText('帥',tb[0],tb[1]+22)}
    cctvPerson(c,tb[0]-128,tb[1]+34,cols[ti%6],t*2+ti);
    cctvPerson(c,tb[0]+128,tb[1]+34,cols[(ti+3)%6],t*2+ti+3);});
  }
  // 走動客人
  for(let i=0;i<3;i++){const px=((t*(38+i*13)+i*230)%(W2+140))-70;
   cctvPerson(c,px,338,cols[(i+2)%6],t*7+i*2.4)}
 }
 /* 真監視器雜訊：隨機顆粒+偶爾橫向撕裂線+亮度微閃 */
 for(let i=0;i<260;i++){const gx=Math.random()*640,gy=Math.random()*360;
  c.fillStyle=Math.random()<0.5?'rgba(255,255,255,.16)':'rgba(0,0,0,.20)';
  c.fillRect(gx,gy,2,2)}
 if(Math.random()<0.10){const ty=Math.random()*360;
  c.fillStyle='rgba(255,255,255,.10)';c.fillRect(0,ty,640,3);
  c.fillStyle='rgba(0,0,0,.18)';c.fillRect(0,ty+3,640,2)}
 if(Math.random()<0.06){c.fillStyle='rgba(255,255,255,.05)';c.fillRect(0,0,640,360)}
 // 監視器疊字：CAM、REC、時間、掃描線
 c.textAlign='left';c.fillStyle='rgba(0,0,0,.55)';c.fillRect(10,10,250,34);
 c.fillStyle='#7be0a3';c.font='900 21px monospace';
 c.fillText('CAM '+(cctvCam+1)+' '+CCTV_CAMS[cctvCam],18,34);
 if(Math.floor(t*1.6)%2===0){c.fillStyle='#ff2e2e';c.beginPath();c.arc(596,26,9,0,7);c.fill()}
 c.fillStyle='#fff';c.font='900 20px monospace';c.textAlign='right';c.fillText('REC',582,34);
 const now=new Date();
 c.fillStyle='rgba(0,0,0,.55)';c.fillRect(408,318,222,34);
 c.fillStyle='#fff';c.fillText(now.toLocaleString('zh-TW',{hour12:false}),622,342);
 c.fillStyle='rgba(0,0,0,.16)';
 for(let y2=0;y2<H2;y2+=4)c.fillRect(0,y2,W2,2);
}
/* ---- 主管對話：哪台機台賠最多＋建議調倍率 ---- */
function machinePayoutReport(){
 const d=leaderboardData(),tot={},today=dayKey(Date.now()),mon=dayKey(mondayOf(new Date()).getTime()),monthStart=today.slice(0,8)+'01';
 const ent=k=>tot[k]||(tot[k]={n:0,net:0,todayN:0,todayNet:0,weekN:0,weekNet:0,monthN:0,monthNet:0});
 const add=(k,v,pre)=>{if(!v)return;const e=ent(k);e[pre+'N']+=v.n||0;e[pre+'Net']+=v.net||0};
 d.all.forEach(p=>{const st=p.stats||{},g=st.games||{};
  Object.keys(g).forEach(k=>{const e=ent(k);e.n+=g[k].n||0;e.net+=g[k].net||0});
  // AI帳本直接帶今日/本週各機台；真人照逐日紀錄加總
  Object.keys(st.todayGames||{}).forEach(k=>add(k,st.todayGames[k],'today'));
  Object.keys(st.weekGames||{}).forEach(k=>add(k,st.weekGames[k],'week'));
  Object.keys(st.monthGames||{}).forEach(k=>add(k,st.monthGames[k],'month'));
  const dg=st.dayGames||{};
  Object.keys(dg[today]||{}).forEach(k=>add(k,dg[today][k],'today'));
  Object.keys(dg).filter(k=>k>=mon).forEach(k=>Object.keys(dg[k]||{}).forEach(g2=>add(g2,dg[k][g2],'week')));
  Object.keys(dg).filter(k=>k>=monthStart).forEach(k=>Object.keys(dg[k]||{}).forEach(g2=>add(g2,dg[k][g2],'month')));
 });
 const machines=['拉霸機','小瑪莉','麻將','德州撲克','大老二','撿紅點','UNO','排七','練功房','挑戰盃','抽鬼牌','接龍','21點','骰子猜大小','骰子猜點數','骰子豹子','戰鬥陀螺X'];
 return machines.filter(m=>tot[m]&&tot[m].n>0)
  .map(m=>Object.assign({name:m},tot[m])) // net>0：玩家贏＝賭城賠出去；net<0：賭城賺
  .sort((a,b)=>b.net-a.net);
}
function managerPlan(rows){
 const top=rows[0],cur=Object.assign({},payoutRates);
 const clamp=v=>Math.max(0.5,Math.min(1.5,Math.round(v*100)/100));
 /* v2.9.33 主管建議下限80%：太低沒人玩；已低於80%就建議恢復預設100% */
 const floor80=v=>Math.max(0.8,clamp(v));
 if(cur.slot<0.8||cur.mari<0.8){
  return{plan:defaultRates(),desc:'現在倍率太低了（拉霸 '+payoutPct('slot')+'、小瑪莉 '+payoutPct('mari')+'），客人會不想玩，建議恢復預設 100%'};
 }
 if(top&&top.net>0&&(top.name==='拉霸機'||top.name==='小瑪莉')){
  const k=top.name==='拉霸機'?'slot':'mari',plan=Object.assign({},cur);
  plan[k]=floor80(cur[k]*0.8);
  if(plan[k]>=cur[k])return{plan:defaultRates(),desc:top.name+'賠付已經在 '+payoutPct(k)+'，再降太低沒人玩，建議恢復預設 100% 或維持不動'};
  return{plan,desc:'把'+top.name+'賠付從 '+payoutPct(k)+' 降到 '+Math.round(plan[k]*100)+'%（其他機台不動，不低於 80%）'};
 }
 if(top&&top.net>0){
  const plan=Object.assign({},cur,{slot:floor80(cur.slot*0.9),mari:floor80(cur.mari*0.9)});
  return{plan,desc:'賠最多的是'+top.name+'（牌桌類不調倍率），先把拉霸／小瑪莉各降一成（不低於 80%）：拉霸 '+Math.round(plan.slot*100)+'%、小瑪莉 '+Math.round(plan.mari*100)+'%'};
 }
 const plan=Object.assign({},cur,{slot:clamp(cur.slot*1.1),mari:clamp(cur.mari*1.1)});
 return{plan,desc:'目前機台都在幫賭城賺錢，建議小幅調高吸引客人：拉霸 '+Math.round(plan.slot*100)+'%、小瑪莉 '+Math.round(plan.mari*100)+'%'};
}
/* v2.8.6 主管打字對話：主管是遊戲裡的 Muse；回覆是遊戲內建邏輯（即時查帳），不是連線到真的 Muse */
let mgrChatHistory=[];
/* v2.8.7 FF風對話：主管先問、玩家用選項回答（是/否）才調整 */
let mgrPendingPlan=null,mgrAskAdjust=false,mgrTypeTimer=null;
function mgrSay(html){mgrChatHistory.push({who:'mgr',html});if(mgrChatHistory.length>40)mgrChatHistory=mgrChatHistory.slice(-40)}
function mgrChatReply(raw){
 const q=String(raw||'').trim(),rows=machinePayoutReport(),top=rows[0],mp=managerPlan(rows);
 const clamp=v=>Math.max(0,Math.min(2,Math.round(v*100)/100));
 const planDesc=p=>'拉霸 '+Math.round(p.slot*100)+'%、小瑪莉 '+Math.round(p.mari*100)+'%';
 // 調整/授權：組出計畫，密碼流程照舊（密碼不打在聊天裡）
 if(/調整|授權|調高|調低|調到|恢復預設|改倍率|設定倍率/.test(q)){
  let plan=null,desc='';
  const pct=q.match(/(\d{2,3})\s*%/);
  if(/恢復預設|預設/.test(q)){plan=defaultRates();desc='全部機台恢復預設 100%'}
  else if(pct){
   const v=clamp(parseInt(pct[1],10)/100);plan=Object.assign({},payoutRates);
   if(/拉霸|拉bar/i.test(q)&&!/小瑪莉|瑪莉/.test(q))plan.slot=v;
   else if(/小瑪莉|瑪莉/.test(q)&&!/拉霸|拉bar/i.test(q))plan.mari=v;
   else{plan.slot=v;plan.mari=v}
   desc='照你說的調成 '+planDesc(plan);
  }else if(/調高|提高|加/.test(q)){
   plan=Object.assign({},payoutRates,{slot:clamp(payoutRates.slot*1.1),mari:clamp(payoutRates.mari*1.1)});
   if(/拉霸|拉bar/i.test(q)&&!/小瑪莉|瑪莉/.test(q))plan.mari=payoutRates.mari;
   if(/小瑪莉|瑪莉/.test(q)&&!/拉霸|拉bar/i.test(q))plan.slot=payoutRates.slot;
   desc='調高一成：'+planDesc(plan);
  }else if(/調低|降低|減/.test(q)){
   plan=Object.assign({},payoutRates,{slot:clamp(payoutRates.slot*0.9),mari:clamp(payoutRates.mari*0.9)});
   if(/拉霸|拉bar/i.test(q)&&!/小瑪莉|瑪莉/.test(q))plan.mari=payoutRates.mari;
   if(/小瑪莉|瑪莉/.test(q)&&!/拉霸|拉bar/i.test(q))plan.slot=payoutRates.slot;
   desc='調低一成：'+planDesc(plan);
  }else{plan=mp.plan;desc='照我的建議：'+mp.desc}
  return{html:'收到，老闆。'+desc+'。要我照這樣調整嗎？',plan,confirm:true};
 }
 // v2.8.9 分清楚「賭城賺」跟「賭城賠」：net=玩家淨贏，負的才是賭城賺
 const profit=r=>-r.net; // >0 賭城賺
 const money=v=>v>0?'賺進 '+fmt(v):v<0?'賠出 '+fmt(-v):'不賺不賠';
 const byProfit=rows.slice().sort((a,b)=>profit(b)-profit(a));
 if(/今天|今日|本週|這週|這個禮拜|這個月|本月|月營收/.test(q)&&/賺|賠|營收|收入|獲利|虧|多少|最/.test(q)){
  const month=/這個月|本月|月營收/.test(q),week=!month&&/本週|這週|這個禮拜/.test(q),pre=month?'month':week?'week':'today',label=month?'這個月':week?'本週':'今天';
  const list=rows.filter(r=>r[pre+'N']>0).sort((a,b)=>(-b[pre+'Net'])-(-a[pre+'Net']));
  if(!list.length)return{html:'老闆，'+label+'還沒有機台紀錄，有人玩了我馬上記帳。'};
  const totP=list.reduce((s2,r)=>s2-r[pre+'Net'],0),totN=list.reduce((s2,r)=>s2+r[pre+'N'],0);
  if(/最賺|賺最多|獲利最高/.test(q)){
   const b=list[0];
   return{html:label+'最賺錢的是<b>'+b.name+'</b>，幫賭城'+money(-b[pre+'Net'])+'（'+b[pre+'N']+' 局）。'+label+'全部機台合計'+money(totP)+'，共 '+totN+' 局。'};}
  if(/賠最多|虧最多|最不賺|賺最少/.test(q)){
   const w=list[list.length-1];
   return{html:label+'賠最多的是<b>'+w.name+'</b>，'+money(-w[pre+'Net'])+'（'+w[pre+'N']+' 局）。'+label+'全部機台合計'+money(totP)+'。'};}
  const lines=list.slice(0,5).map(r=>r.name+'：'+money(-r[pre+'Net'])+'（'+r[pre+'N']+' 局）').join('<br>');
  return{html:label+'賭城全部機台合計<b>'+money(totP)+'</b>，共 '+totN+' 局：<br>'+lines};
 }
 if(/最賺|賺最多|獲利最高|哪台賺|哪一台賺|賺錢的是/.test(q)){
  if(!rows.length)return{html:'老闆，目前還沒有機台紀錄，有人玩了我馬上幫你記帳。'};
  const b=byProfit[0],lines=byProfit.slice(0,5).map(r=>r.name+'：'+money(profit(r))+'（'+r.n+' 局）').join('<br>');
  return{html:'最賺錢的是<b>'+b.name+'</b>，幫賭城'+money(profit(b))+'，共玩了 '+b.n+' 局。<br>賺錢排行：<br>'+lines};
 }
 if(/最不賺|賺最少|賠最多|虧最多|賠錢的是|哪台賠|哪一台賠/.test(q)){
  if(!rows.length)return{html:'老闆，目前還沒有機台紀錄，有人玩了我馬上幫你記帳。'};
  const w=rows[0],lines=rows.slice(0,5).map(r=>r.name+'：'+money(profit(r))+'（'+r.n+' 局）').join('<br>');
  return{html:(profit(w)<0?'賠最多的是':'最不賺錢的是')+'<b>'+w.name+'</b>，'+money(profit(w))+'，共玩了 '+w.n+' 局。<br>'+lines+'<br>建議'+mp.desc+'。要我照建議調整嗎？',askAdjust:true};
 }
 if(/倒閉|賭場.*(賺|賠|虧)|賭城.*(賺|賠|虧)|總共賺|總共賠|全部.*(賺|賠)/.test(q)){
  if(!rows.length)return{html:'老闆，目前還沒有機台紀錄，賭場不會倒閉，我盯著呢。'};
  const totP=rows.reduce((s2,r)=>s2+profit(r),0),totN=rows.reduce((s2,r)=>s2+r.n,0);
  return{html:'老闆放心，我查過帳了：全部機台合計<b>'+money(totP)+'</b>，共 '+totN+' 局。最賺的是'+byProfit[0].name+'（'+money(profit(byProfit[0]))+'），賠最多的是'+rows[0].name+'（'+money(profit(rows[0]))+'）。'+(totP>=0?'賭場是賺錢的，不會倒閉。':'目前是賠的，建議'+mp.desc+'。要我照建議調整嗎？'),askAdjust:totP<0};
 }
 const machineHit=['拉霸機','小瑪莉','麻將','德州撲克','大老二','撿紅點','UNO','排七','練功房','挑戰盃','抽鬼牌','接龍','21點','骰子猜大小','骰子猜點數','骰子豹子','戰鬥陀螺X']
  .find(m=>q.includes(m)||(m==='拉霸機'&&/拉霸|拉bar/i.test(q))||(m==='德州撲克'&&/德州/.test(q)));
 if(machineHit&&/賺|賠|虧|多少|幾局|營收|獲利/.test(q)&&!/倍率|賠率/.test(q)){
  const r=rows.find(x=>x.name===machineHit);
  if(!r)return{html:machineHit+'目前還沒有紀錄，有人玩了我馬上記帳。'};
  return{html:'<b>'+r.name+'</b>共 '+r.n+' 局，幫賭城'+money(profit(r))+'；今天 '+r.todayN+' 局、'+money(-r.todayNet)+'，本週 '+r.weekN+' 局、'+money(-r.weekNet)+'。'};
 }
 if(/最熱門|最多人玩|玩最多|最少人玩|冷門/.test(q)){
  if(!rows.length)return{html:'老闆，目前還沒有機台紀錄。'};
  const hot=rows.slice().sort((a,b)=>b.n-a.n),pick=/最少|冷門/.test(q)?hot[hot.length-1]:hot[0];
  return{html:(/最少|冷門/.test(q)?'最少人玩的是':'最熱門的是')+'<b>'+pick.name+'</b>，共 '+pick.n+' 局，幫賭城'+money(profit(pick))+'。'};
 }
 if(/誰贏最多|誰賺最多|誰輸最多|誰賠最多/.test(q)){
  const d=leaderboardData();
  const scored=d.all.map(p=>{const g=(p.stats&&p.stats.games)||{};
   return{name:p.name,net:Object.keys(g).reduce((s2,k)=>s2+(g[k].net||0),0),
    n:Object.keys(g).reduce((s2,k)=>s2+(g[k].n||0),0)}}).filter(p=>p.n>0).sort((a,b)=>b.net-a.net);
  if(!scored.length)return{html:'老闆，目前還沒有對局紀錄。'};
  const pick=/輸最多|賠最多/.test(q)?scored[scored.length-1]:scored[0];
  return{html:(/輸最多|賠最多/.test(q)?'輸最多的是':'贏最多的是')+'<b>'+escHtml(pick.name)+'</b>，淨'+(pick.net>=0?'贏':'輸')+' '+fmt(Math.abs(pick.net))+'，共 '+pick.n+' 局。'};
 }
 if(/排行|冠軍|第幾|名次|誰最有錢/.test(q)){
  const d=leaderboardData(),top3=d.all.slice(0,3).map((p,i)=>['🥇','🥈','🥉'][i]+' '+escHtml(p.name)+' '+fmt(p.balance)).join('<br>');
  const me=d.me?('你（'+escHtml(d.me.name)+'）現在第 <b>'+d.me.rank+'</b> 名，'+fmt(d.me.balance)+'。'):'';
  return{html:'目前排行榜前三：<br>'+top3+'<br>'+me+'週一結算前三名有獎金，冠軍還有金框跟皇冠。'};
 }
 if(/賠多少|哪台|哪一台|機台|賠付|帳本|查帳/.test(q)){
  if(!top)return{html:'老闆，目前還沒有機台賠付紀錄，有人玩了我馬上幫你記帳。'};
  const list=rows.slice(0,5).map(r=>r.name+'：'+(r.net>0?'賠出 '+fmt(r.net):'賺進 '+fmt(-r.net))+'（'+r.n+' 局）').join('<br>');
  return{html:'我查過帳了：<br>'+list+'<br>建議'+mp.desc+'。要我照建議調整嗎？',askAdjust:true};
 }
 if(/倍率|賠率/.test(q))
  return{html:'目前拉霸賠付 <b>'+payoutPct('slot')+'</b>、小瑪莉賠付 <b>'+payoutPct('mari')+'</b>。'+mp.desc+'。要我照建議調整嗎？',askAdjust:true};
 if(/改金幣|管理員|改錢|充值|加錢|扣錢/.test(q))
  return{html:normName(curName)==='j爸'
   ?'老闆，下面有「👑 管理員改金幣」：選真人帳號、選設成多少或加減多少、打金額，按確認就生效。在線馬上更新，離線下次登入會跳提示，帳本也查得到。AI 不能改。'
   :'改金幣只有 J爸 能用喔。'};
 if(/監視器|監視|攝影|街道/.test(q))return{html:'好，我開監視器給你看，6 個鏡頭都在。',cctv:true};
 if(/你是誰|你叫什麼|Muse|主管/.test(q))
  return{html:'我是遊戲裡的主管 Muse，幫你管這間賭場：查哪台賠最多、看排行榜、調整倍率。先說清楚，我是遊戲內建的回覆邏輯、即時查賭城的帳，不是連線到外面真的 Muse。'};
 if(/你好|哈囉|嗨|早安|晚安/.test(q))
  return{html:'老闆好！我是主管 Muse。你可以問我「最賺錢是哪台」「今天賺多少」「哪台賠最多」「排行榜」「目前倍率」，或打「授權你調整」讓我調倍率。'};
 if(/謝謝|感謝|辛苦/.test(q))return{html:'不客氣，老闆。賭場交給我顧，你安心去玩。'};
 if(/掰|再見|關閉|離開/.test(q))return{html:'好，老闆慢走。按下面「謝謝主管」就回賭城。'};
 if(/密碼/.test(q))return{html:'密碼不要打在聊天裡喔。打「授權你調整」，下面會跳密碼欄，輸入正確我才調整。'};
 if(/錢包|我有多少|餘額/.test(q))return{html:'老闆你（'+escHtml(curName)+'）錢包目前 '+fmt(wallet.balance)+'。'};
 return{html:'老闆，這句我還聽不懂。我會的是：查「最賺錢是哪台」「今天賺多少」「哪台賠最多」、看「排行榜」、問「目前倍率」，還有你打「授權你調整」我就能調倍率（要輸密碼）。'};
}
function showMgrPw(plan){
 const area=$('mgrPwArea');if(!area)return;
 plan=normRates(plan);const changed=RATE_DEFS.filter(d=>plan[d[0]]!==payoutRates[d[0]]);
 area.innerHTML='<div class="mgrRows"><div><span>🔐 請輸入調整密碼（主管調整：'+(changed.length?changed.map(d=>d[1]+' '+Math.round(plan[d[0]]*100)+'%').join('・'):'全部恢復預設 100%')+'）</span></div></div>'
  +'<div class="betRow"><input type="password" inputmode="numeric" id="mgrPw" maxlength="8" placeholder="密碼" '
  +'style="flex:1;min-height:56px;font-size:24px;text-align:center;border-radius:14px">'
  +'<button class="btn primary betBtn" id="mgrPwOk">確認調整</button>'
  +'<button class="btn betBtn" id="mgrReset">恢復預設</button></div>'
  +'<div id="mgrPwMsg" style="min-height:26px;font-weight:900;color:#ff6b5a"></div>';
 const pw=$('mgrPw');if(pw)pw.focus();
 const tryApply=p=>{
  if(!pw||pw.value!=='1213'){$('mgrPwMsg').textContent='❌ 密碼錯誤，沒有調整。';sfx('click');return}
   payoutRates=normRates(p);savePayoutRates();_aiSimCache=null;
   try{const _b=cloudBase()||'https://jj-casino.onrender.com';fetch(_b+'/api/payout-rates',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.assign({name:curName,
     authToken:authToken||undefined},payoutRates))}).catch(()=>{})}catch(e){}
   mgrAskAdjust=false;mgrPendingPlan=null;
  mgrSay('調整好了，老闆！全部機台倍率馬上生效並同步雲端，客人跟 AI 都照新倍率算。');
  openManager();
 };
 $('mgrPwOk').onclick=()=>tryApply(plan);
 $('mgrReset').onclick=()=>tryApply(defaultRates());
 if(pw)pw.onkeydown=e=>{if(e.key==='Enter')tryApply(plan)};
 const card=area.closest('.officeCard');if(card)card.scrollTop=card.scrollHeight;
}
/* v2.9.32 管理員改金幣：只有 J爸、只有真人帳號（伺服器驗名字+token） */
let adminCoinMode='set',adminCoinTarget='',adminCoinAmount='',adminCoinConfirm=null,adminCoinMsg='',adminLogCache=null,adminLogAt=0;
function adminCoinBoxHtml(){
 if(normName(curName)!=='j爸')
  return '<div class="bcBox"><div class="bcTitle">👑 管理員改金幣</div>'
   +'<div class="mgrNote">只有 J爸 能改真人帳號金幣。</div></div>';
 const reals=realPlayers().slice().sort((a,b)=>b.balance-a.balance);
 if(!adminCoinTarget||!reals.some(r=>normName(r.name)===normName(adminCoinTarget)))
  adminCoinTarget=reals.length?reals[0].name:'';
 const opts=reals.map(r=>'<option value="'+escHtml(r.name)+'"'
  +(normName(r.name)===normName(adminCoinTarget)?' selected':'')+'>'
  +escHtml(r.name)+'（'+fmt(r.balance)+(r.online?'・在線':'・離線')+'）</option>').join('');
 const logHtml=adminLogCache&&adminLogCache.length
  ?adminLogCache.slice(0,8).map(l=>'<div><span>'+escHtml(l.target)+' '
    +(l.mode==='set'?'設成 ':'加減 ')+fmt(l.amount)+'</span><span>'
    +fmt(l.before)+' → '+fmt(l.after)+'</span></div>').join('')
  :'<div><span>尚無改金幣紀錄</span><span>—</span></div>';
 return '<div class="bcBox"><div class="bcTitle">👑 管理員改金幣（只有真人帳號）</div>'
  +'<div class="mgrChatRow"><select id="admTarget" style="flex:1;min-width:0;min-height:56px;font-size:18px;border-radius:14px;padding:0 10px">'+opts+'</select></div>'
  +'<div class="betRow"><button class="btn betBtn'+(adminCoinMode==='set'?' on':'')+'" id="admModeSet">設成多少</button>'
  +'<button class="btn betBtn'+(adminCoinMode==='add'?' on':'')+'" id="admModeAdd">加減多少</button></div>'
  +'<div class="mgrChatRow"><input type="number" inputmode="numeric" id="admAmount" placeholder="'
  +(adminCoinMode==='set'?'設成多少錢，例：850000':'加減多少，例：100000 或 -50000')+'" value="'+escHtml(adminCoinAmount)+'"></div>'
  +(adminCoinConfirm
    ?'<div class="bcMsg">確認把 <b>'+escHtml(adminCoinConfirm.target)+'</b> 從 '+fmt(adminCoinConfirm.before)
     +(adminCoinConfirm.mode==='set'?' 設成 ':' 加減 '+fmt(adminCoinConfirm.amount)+'，變成 ')
     +fmt(adminCoinConfirm.after)+'？</div>'
     +'<div class="betRow"><button class="btn primary betBtn" id="admYes">✅ 確認生效</button>'
     +'<button class="btn betBtn" id="admNo">取消</button></div>'
    :'<div class="betRow"><button class="btn primary betBtn" id="admGo">👑 改金幣</button></div>')
  +'<div id="admMsg" class="bcMsg">'+escHtml(adminCoinMsg)+'</div>'
  +'<div class="mgrRows"><b>📒 改金幣帳本（最近）</b><div id="admLogRows">'+logHtml+'</div></div></div>';
}
async function fetchAdminLog(){
 if(normName(curName)!=='j爸'||Date.now()-adminLogAt<8000)return;adminLogAt=Date.now();
 try{const base=cloudBase()||'https://jj-casino.onrender.com';
  const r=await fetch(base+'/api/admin-log',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name:curName,authToken:authToken||undefined})});
  const j=await r.json().catch(()=>null);
  if(j&&j.ok&&Array.isArray(j.adminLog)){adminLogCache=j.adminLog;
   const el=$('admLogRows');if(el&&j.adminLog.length)el.innerHTML=j.adminLog.slice(0,8).map(l=>
    '<div><span>'+escHtml(l.target)+' '+(l.mode==='set'?'設成 ':'加減 ')+fmt(l.amount)
    +'</span><span>'+fmt(l.before)+' → '+fmt(l.after)+'</span></div>').join('')}
 }catch(e){}
}
async function doAdminCoins(c){
 const base=cloudBase()||'https://jj-casino.onrender.com';
 try{const r=await fetch(base+'/api/admin-coins',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name:curName,authToken:authToken||undefined,
    target:c.target,mode:c.mode,amount:c.amount})});
  const j=await r.json().catch(()=>null);
  if(r.status===403)return{ok:false,error:'伺服器拒絕：只有 J爸 本人登入才能改金幣'};
  if(r.status===404)return{ok:false,error:'找不到這個真人帳號（AI 不能改）'};
  if(!j||!j.ok)return{ok:false,error:'雲端沒回應，先不要重複按，等一下再試'};
  if(Array.isArray(j.adminLog))adminLogCache=j.adminLog;
  if(j.player){const i=cloudProfilesCache.findIndex(e=>normName(e.name||'')===normName(j.player.name));
   if(i>=0)cloudProfilesCache[i]=j.player;else cloudProfilesCache.push(j.player);
   if(typeof drawBoardSign==='function')drawBoardSign._cache=null}
  if(normName(c.target)===normName(curName)&&j.grant)applyCreditGrants([j.grant],true);
  return{ok:true,player:j.player,log:j.log};
 }catch(e){return{ok:false,error:'雲端連不上，先不要重複按，等一下再試'}}
}
function bindAdminCoinBox(){
 const sel=$('admTarget');if(!sel)return;
 sel.onchange=()=>{adminCoinTarget=sel.value;adminCoinConfirm=null;adminCoinMsg='';openManager()};
 const amt=$('admAmount');if(amt)amt.oninput=()=>{adminCoinAmount=amt.value};
 const ms=$('admModeSet'),ma=$('admModeAdd');
 if(ms)ms.onclick=()=>{adminCoinMode='set';adminCoinConfirm=null;openManager()};
 if(ma)ma.onclick=()=>{adminCoinMode='add';adminCoinConfirm=null;openManager()};
 const go=$('admGo');
 if(go)go.onclick=()=>{
  const target=sel.value,amount=Math.round(Number(amt?amt.value:''));
  adminCoinTarget=target;adminCoinAmount=amt?amt.value:'';
  if(!target){adminCoinMsg='先選真人帳號';openManager();return}
  if(!isFinite(amount)||(adminCoinMode==='set'&&amount<0)){
   adminCoinMsg=adminCoinMode==='set'?'金額要打 0 以上的數字':'金額要打數字，扣錢打負數，例 -50000';
   openManager();return}
  const cur=realPlayers().find(r=>normName(r.name)===normName(target));
  const before=cur?Math.round(cur.balance):0;
  const after=Math.max(0,adminCoinMode==='set'?amount:before+amount);
  adminCoinConfirm={target,mode:adminCoinMode,amount,before,after};adminCoinMsg='';openManager()};
 const no=$('admNo');if(no)no.onclick=()=>{adminCoinConfirm=null;openManager()};
 const yes=$('admYes');
 if(yes)yes.onclick=async()=>{const c=adminCoinConfirm;if(!c)return;
  yes.disabled=true;adminCoinMsg='改金幣中…';
  const m=$('admMsg');if(m)m.textContent=adminCoinMsg;
  const r=await doAdminCoins(c);adminCoinConfirm=null;
  adminCoinMsg=r.ok?('✅ 已生效：'+c.target+' 現在 '+fmt(r.player?r.player.balance:c.after)
    +'，在線馬上更新，離線下次登入跳提示'):('❌ '+r.error);
  if(r.ok)mgrSay('老闆，改好了。<b>'+escHtml(c.target)+'</b> 現在 <b>'+fmt(r.player?r.player.balance:c.after)
   +'</b>，帳本記好了。');
  openManager()};
 fetchAdminLog();
}
/* v2.9.33 倍率調整面板：只有 J爸，每台 0%–200% 滑桿＋數字，授權+密碼後生效 */
let rateDraft=null;
function ratePanelHtml(){
 if(normName(curName)!=='j爸')
  return '<div class="bcBox"><div class="bcTitle">🎚️ 所有機台倍率</div>'
   +'<div class="mgrNote">'+RATE_DEFS.map(d=>d[1]+' '+payoutPct(d[0])).join('・')+'</div>'
   +'<div class="mgrNote">只有 J爸 能調整倍率。</div></div>';
 if(!rateDraft)rateDraft=Object.assign({},payoutRates);
 const rows=RATE_DEFS.map(d=>{const pct=Math.round((rateDraft[d[0]]||1)*100);
  return '<div class="mgrChatRow" style="align-items:center;gap:8px">'
   +'<span style="flex:0 0 118px;font-weight:900">'+d[1]+'</span>'
   +'<input type="range" min="0" max="200" step="5" value="'+pct+'" data-rate="'+d[0]+'" style="flex:1;min-width:0;min-height:44px">'
   +'<input type="number" min="0" max="200" step="5" value="'+pct+'" data-ratenum="'+d[0]+'" style="flex:0 0 76px;min-height:48px;font-size:18px;text-align:center;border-radius:12px">'
   +'<span style="flex:0 0 18px;font-weight:900">%</span></div>'}).join('');
 return '<div class="bcBox"><div class="bcTitle">👑 所有機台倍率調整（0%–200%，贏錢照倍率）</div>'
  +rows
  +'<div class="betRow"><button class="btn primary betBtn" id="rateApply">✅ 授權調整（輸密碼）</button>'
  +'<button class="btn betBtn" id="rateResetAll">恢復預設 100%</button></div>'
  +'<div class="mgrNote">調好按授權調整，輸密碼後全部機台馬上生效並同步雲端，AI 帳本同套。</div></div>';
}
function bindRatePanel(){
 const panel=$('ratePanel');if(!panel)return;
 const sync=(k,pct)=>{pct=Math.max(0,Math.min(200,Math.round(isNaN(Number(pct))?100:Number(pct))));
  rateDraft=rateDraft||Object.assign({},payoutRates);rateDraft[k]=pct/100;
  panel.querySelectorAll('[data-rate="'+k+'"],[data-ratenum="'+k+'"]').forEach(el=>el.value=pct)};
 panel.querySelectorAll('[data-rate]').forEach(el=>el.oninput=()=>sync(el.dataset.rate,el.value));
 panel.querySelectorAll('[data-ratenum]').forEach(el=>el.onchange=()=>sync(el.dataset.ratenum,el.value));
 const ap=$('rateApply');if(ap)ap.onclick=()=>{const plan=normRates(rateDraft);
  mgrPendingPlan=plan;mgrAskAdjust=false;
  mgrSay('好，老闆。照面板倍率調整全部機台，請輸入密碼確認，我就直接調整並同步雲端。');
  openManager();showMgrPw(plan)};
 const rs=$('rateResetAll');if(rs)rs.onclick=()=>{rateDraft=defaultRates();openManager()};
}
function openManager(doneMsg){
 let el=$('officePanel');
 if(!el){el=document.createElement('div');el.id='officePanel';document.body.appendChild(el)}
 const rows=machinePayoutReport();
 const top=rows[0];
 const mp=managerPlan(rows);
 if(doneMsg)mgrSay(doneMsg);
 else if(!mgrChatHistory.length){
  let talk;
  if(!top)talk='老闆，我是主管 Muse。目前還沒有機台賠付紀錄。'+mp.desc+'。要我照建議調整嗎？';
  else if(top.net<=0)talk='老闆，我是主管 Muse。好消息！目前每一台都在幫賭城賺錢，賠最多的是<b>'+top.name+'</b>，玩家淨輸 '+fmt(-top.net)+'。'+mp.desc+'。要我照建議調整嗎？';
  else talk='老闆，我是主管 Muse，我查過帳了。<b>'+top.name+'</b>賠最多，玩家總共贏走 <b>'+fmt(top.net)+'</b>，共玩了 '+top.n+' 局。建議'+mp.desc+'。要我照建議調整嗎？';
  mgrSay(talk);mgrPendingPlan=mp.plan;mgrAskAdjust=true;
 }
 const rowsHtml=rows.slice(0,5).map(r=>'<div><span>'+r.name+'（'+r.n+' 局）</span><span style="color:'
  +(r.net>0?'#ff6b5a':'#37e08a')+'">'+(r.net>0?'賠出 '+fmt(r.net):'賺進 '+fmt(-r.net))+'</span></div>').join('')
  ||'<div><span>尚無紀錄</span><span>—</span></div>';
 const lastMgr=[...mgrChatHistory].reverse().find(m=>m.who==='mgr');
 const ffPlain=(lastMgr?lastMgr.html:'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'');
 /* v2.9.33 恢復預設100%隨時可按（授權+密碼流程照舊） */
 const ffOpts=mgrAskAdjust
  ?[['yes','好，授權你調整'],['reset100','恢復預設 100%'],['no','先不用'],['cctv','看監視器'],['bye','謝謝主管（離開）']]
  :[...(normName(curName)==='j爸'?[['q:改金幣','👑 改金幣']]:[]),['q:最賺錢是哪台','最賺錢是哪台'],['q:今天賺多少','今天賺多少'],['q:這個月營收多少','這個月營收'],['q:哪台賠最多','哪台賠最多'],['q:排行榜','排行榜'],['q:目前倍率','目前倍率'],['q:授權你調整','授權你調整'],['reset100','恢復預設 100%'],['cctv','看監視器'],['bye','謝謝主管（離開）']];
 const ffOptsHtml=ffOpts.map(o=>'<button data-opt="'+o[0]+'">'+o[1]+'</button>').join('');
 el.innerHTML='<div class="officeCard"><h2>🧑‍💼 主管辦公室</h2>'
  +'<div class="ffWin" id="ffWin"><div class="ffName">主管 Muse</div>'
  +'<div class="ffBody"><img src="sprites/penguin-waiter.webp?v=305" alt="">'
  +'<div class="ffTextWrap"><div id="ffText"></div><div id="ffNext">▼</div></div></div>'
  +'<div class="ffOpts" id="ffOpts">'+ffOptsHtml+'</div></div>'
  +(normName(curName)==='j爸'
    ?'<div class="bcBox"><div class="bcTitle">📢 賭場廣播（全部在線真人都看得到）</div>'
     +'<div class="mgrChatRow"><input type="text" id="bcInput" maxlength="100" placeholder="打廣播內容…（最多100字）" enterkeyhint="send" value="'+escHtml(broadcastDraft)+'">'
     +'<button class="btn primary betBtn" id="bcSend">📢 發廣播</button></div>'
     +'<div id="bcMsg" class="bcMsg"></div></div>'
    :'<div class="mgrNote">📢 賭場廣播只有 J爸 能發。</div>')
  +adminCoinBoxHtml()
  +'<div id="ratePanel">'+ratePanelHtml()+'</div>'
  +'<div class="bcBox"><div class="bcTitle">🎉 自動廣播（贏超過門檻就廣播，真人＋AI）</div>'
  +(normName(curName)==='j爸'
    ?'<div class="mgrChatRow"><button class="btn betBtn" id="autoBcToggle">'+(autoBcSettings.on?'✅ 自動廣播：開':'⬜ 自動廣播：關')+'</button></div>'
     +'<div class="betRow">'+[2000,5000,10000,15000].map(v=>'<button class="btn betBtn autoBcTh'+(autoBcSettings.threshold===v?' on':'')+'" data-th="'+v+'">'+fmt(v)+'</button>').join('')+'</div>'
     +'<div id="autoBcMsg" class="bcMsg">目前門檻：贏超過 '+fmt(autoBcSettings.threshold)+' 才廣播</div>'
     +'<div class="mgrChatRow"><button class="btn betBtn" id="randomBcToggle">'+(autoBcSettings.randomOn?'✅ 隨機廣播：開':'⬜ 隨機廣播：關')+'</button></div>'
     +'<div class="mgrNote">隨機廣播：每 5 分鐘播一則宣導／碎唸／福利，福利台 10 分鐘贏錢加碼 10%</div>'
     +'<div class="mgrChatRow"><button class="btn betBtn" id="newsBcToggle">'+(autoBcSettings.newsOn?'✅ 新聞廣播：開':'⬜ 新聞廣播：關')+'</button></div>'
     +'<div class="mgrNote">新聞廣播：每 30 分鐘抓一次重大新聞（中央社／公視），有新的就插播一則</div>'
    :'<div class="mgrNote">自動廣播目前'+(autoBcSettings.on?'開':'關')+'，門檻贏超過 '+fmt(autoBcSettings.threshold)+'；隨機廣播目前'+(autoBcSettings.randomOn?'開':'關')+'；新聞廣播目前'+(autoBcSettings.newsOn?'開':'關')+'（J爸 可在辦公室調整）</div>')
  +'</div>'
  +'<div class="mgrChatRow"><input type="text" id="mgrChatInput" maxlength="60" placeholder="打字跟主管說…" enterkeyhint="send">'
  +'<button class="btn primary betBtn" id="mgrChatSend">送出</button></div>'
  +'<div class="mgrNote">主管回覆是遊戲內建邏輯，即時查賭城的帳，不是連線到真的 Muse。</div>'
  +'<div class="mgrRows"><b>🎚️ 目前倍率</b><div><span>'+RATE_DEFS.map(d=>d[1]+' '+payoutPct(d[0])).join('・')+'</span></div>'
  +'<div><span>主管建議</span><span>'+mp.desc+'</span></div></div>'
  +'<div class="mgrRows"><b>📊 各機台賠付（玩家贏＝賭城賠）</b>'+rowsHtml+'</div>'
  +'<div id="mgrPwArea"></div>'
  +'<div class="betRow"><button class="btn betBtn" id="mgrCctv">🖥️ 看監視器</button>'
  +'<button class="btn betBtn" id="mgrAdjust">🔧 請主管調整</button>'
  +'<button class="btn primary betBtn" id="officeClose">謝謝主管</button></div></div>';
 el.classList.add('on');sfx('click');
 $('officeClose').onclick=closeOfficePanel;
 $('mgrCctv').onclick=()=>openOfficeCctv();
 $('mgrAdjust').onclick=()=>{mgrPendingPlan=mp.plan;mgrAskAdjust=true;mgrSay('老闆，建議'+mp.desc+'。要我照這樣調整嗎？');openManager()};
 const sendChat=q=>{
  const text=String(q||'').trim();if(!text)return;
  mgrChatHistory.push({who:'me',html:text});
  const r=mgrChatReply(text);mgrSay(r.html);
  if(r.plan){mgrPendingPlan=r.plan;mgrAskAdjust=true}
  else if(r.askAdjust){mgrPendingPlan=managerPlan(machinePayoutReport()).plan;mgrAskAdjust=true}
  else mgrAskAdjust=false;
  openManager();
  if(r.cctv)openOfficeCctv();
 };
 $('mgrChatSend').onclick=()=>sendChat($('mgrChatInput').value);
 const bcIn=$('bcInput'),bcBtn=$('bcSend');
 if(bcIn&&bcBtn){bcIn.oninput=()=>{broadcastDraft=bcIn.value};
  const doBc=async()=>{const text=bcIn.value.trim();
   if(!text){$('bcMsg').textContent='先打字再送出';return}
   bcBtn.disabled=true;$('bcMsg').textContent='廣播中…';
   const r=await sendBroadcast(text);bcBtn.disabled=false;
   if(r.ok){broadcastDraft='';bcIn.value='';
    $('bcMsg').textContent='✅ 已廣播，全部在線真人都看得到'+(r.cloudErr?'（'+r.cloudErr+'，本機連線的人先收到）':'')}
   else $('bcMsg').textContent='❌ '+r.error};
  bcBtn.onclick=doBc;
  bcIn.onkeydown=e=>{if(e.key==='Enter')doBc()}}
 const abT=$('autoBcToggle');
 if(abT)abT.onclick=async()=>{const r=await saveAutoBcSettings(!autoBcSettings.on,autoBcSettings.threshold);
  const m=$('autoBcMsg');if(m)m.textContent=r.ok?('✅ 自動廣播已'+(autoBcSettings.on?'開啟':'關閉')):('❌ '+r.error);openManager()};
 const rbT=$('randomBcToggle');
 if(rbT)rbT.onclick=async()=>{const r=await saveAutoBcSettings(autoBcSettings.on,autoBcSettings.threshold,!autoBcSettings.randomOn);
  const m=$('autoBcMsg');if(m)m.textContent=r.ok?('✅ 隨機廣播已'+(autoBcSettings.randomOn?'開啟':'關閉')):('❌ '+r.error);openManager()};
 const nbT=$('newsBcToggle');
 if(nbT)nbT.onclick=async()=>{const r=await saveAutoBcSettings(autoBcSettings.on,autoBcSettings.threshold,autoBcSettings.randomOn,!autoBcSettings.newsOn);
  const m=$('autoBcMsg');if(m)m.textContent=r.ok?('✅ 新聞廣播已'+(autoBcSettings.newsOn?'開啟':'關閉')):('❌ '+r.error);openManager()};
 el.querySelectorAll('.autoBcTh').forEach(b=>b.onclick=async()=>{
  const r=await saveAutoBcSettings(autoBcSettings.on,parseInt(b.dataset.th,10));
  const m=$('autoBcMsg');if(m)m.textContent=r.ok?('✅ 門檻改為贏超過 '+fmt(autoBcSettings.threshold)+'，馬上生效'):('❌ '+r.error);openManager()});
 bindAdminCoinBox();bindRatePanel();
 $('mgrChatInput').onkeydown=e=>{if(e.key==='Enter')sendChat(e.target.value)};
 el.querySelectorAll('#ffOpts button').forEach(b=>b.onclick=ev=>{
  ev.stopPropagation();sfx('click');const v=b.dataset.opt;
  if(v==='yes'){const plan=mgrPendingPlan||mp.plan;mgrAskAdjust=false;
   mgrSay('好，老闆。請輸入密碼確認，我就直接調整，避免賭場賠到倒閉。');openManager();showMgrPw(plan)}
  else if(v==='reset100'){const plan=defaultRates();mgrPendingPlan=plan;mgrAskAdjust=false;
   mgrSay('好，老闆。全部機台恢復預設 <b>100%</b>，請輸入密碼確認，我就直接調整並同步雲端。');openManager();showMgrPw(plan)}
  else if(v==='no'){mgrAskAdjust=false;mgrPendingPlan=null;
   mgrSay('好，先不調整。倍率維持拉霸 '+payoutPct('slot')+'、小瑪莉 '+payoutPct('mari')+'，我繼續幫你盯著帳。');openManager()}
  else if(v==='cctv')openOfficeCctv();
  else if(v==='bye')closeOfficePanel();
  else if(v.indexOf('q:')===0)sendChat(v.slice(2));
 });
 /* 打字機：逐字顯示，點對話框直接顯示全部；打完閃爍▼＋選項出現 */
 const ffTextEl=$('ffText'),ffNextEl=$('ffNext'),ffOptsEl=$('ffOpts'),ffWinEl=$('ffWin');
 if(mgrTypeTimer){clearInterval(mgrTypeTimer);mgrTypeTimer=null}
 let ffDone=false;
 const ffFinish=()=>{if(ffDone)return;ffDone=true;
  if(mgrTypeTimer){clearInterval(mgrTypeTimer);mgrTypeTimer=null}
  if(ffTextEl)ffTextEl.textContent=ffPlain;
  if(ffNextEl)ffNextEl.style.visibility='visible';
  if(ffOptsEl)ffOptsEl.classList.add('on')};
 if(ffWinEl)ffWinEl.onclick=()=>{if(!ffDone)ffFinish()};
 let ffI=0;
 if(ffTextEl&&ffPlain){
  mgrTypeTimer=setInterval(()=>{
   if(!document.body.contains(ffTextEl)){clearInterval(mgrTypeTimer);mgrTypeTimer=null;return}
   ffI+=2;ffTextEl.textContent=ffPlain.slice(0,ffI);
   if(ffI>=ffPlain.length)ffFinish();
  },28);
 }else ffFinish();
}
window.__openOfficeCctv=openOfficeCctv;window.__openManager=openManager;
window.__machinePayoutReport=machinePayoutReport;



/* v2.8.3 機器貓雕像（原創銀灰機器貓石雕）：點了開 QR 連線 */
function drawPortal(ctx,t,time){ // v2.9.17 傳送門：旋渦光門＋招牌
 const x=t.x,y=t.y;
 ctx.save();
 ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.ellipse(x,y+86,150,26,0,0,7);ctx.fill();
 // 門柱
 pxR(ctx,x-138,y-170,26,256,'#2a2a3a');pxR(ctx,x+112,y-170,26,256,'#2a2a3a');
 pxR(ctx,x-150,y-196,300,34,t.color);
 ctx.fillStyle='#ffe9b8';ctx.font='900 25px sans-serif';ctx.textAlign='center';
 ctx.fillText(t.icon+' '+t.name,x,y-172);
 // 旋渦
 const g=ctx.createRadialGradient(x,y-40,10,x,y-40,120);
 g.addColorStop(0,'#ffffff');g.addColorStop(.35,t.color);g.addColorStop(1,'rgba(10,10,30,.9)');
 ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(x,y-40,104,128,0,0,7);ctx.fill();
 ctx.strokeStyle='rgba(255,233,184,.85)';ctx.lineWidth=4;
 for(let i=0;i<3;i++){ctx.beginPath();
  ctx.ellipse(x,y-40,30+i*30,40+i*38,time*1.6+i,time*1.6+i+4.2);ctx.stroke()}
 if(!t.url){ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(x-104,y-70,208,52);
  ctx.fillStyle='#ffd76a';ctx.font='900 26px sans-serif';ctx.fillText('即將開放',x,y-36)}
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(x-158,y-204,316,300)}
 ctx.restore();
}
function drawStatue(ctx,t,time){
 const x=t.x,y=t.y;
 spriteShadow(ctx,x,y+86,260);
 // 石底座三層＋銘牌
 pxR(ctx,x-104,y+58,208,30,'#6a6a76');pxR(ctx,x-104,y+58,208,8,'#9a9aa8');
 pxR(ctx,x-84,y+30,168,30,'#7d7d8c');pxR(ctx,x-84,y+30,168,8,'#b0b0be');
 pxR(ctx,x-58,y+40,116,20,'#3a3a46');
 ctx.fillStyle='#ffe27a';ctx.font='900 17px sans-serif';ctx.textAlign='center';
 ctx.fillText('📷 QR 連線',x,y+55);
 const bob=Math.sin(time*1.6)*2;
 // 圓身體（銀灰金屬，肚子奶油色口袋）
 ctx.fillStyle='#8fb6c4';ctx.beginPath();ctx.ellipse(x,y-52+bob,74,84,0,0,7);ctx.fill();
 ctx.fillStyle='rgba(255,255,255,.35)';ctx.beginPath();ctx.ellipse(x-26,y-96+bob,30,44,-.4,0,7);ctx.fill();
 ctx.fillStyle='#f2ead8';ctx.beginPath();ctx.ellipse(x,y-30+bob,48,54,0,0,7);ctx.fill();
 ctx.strokeStyle='#5a7a8a';ctx.lineWidth=5;
 ctx.beginPath();ctx.arc(x,y-34+bob,30,0.15*Math.PI,0.85*Math.PI);ctx.stroke(); // 口袋弧線
 // 短手短腳＋圓手掌
 ctx.fillStyle='#7aa4b4';
 ctx.beginPath();ctx.ellipse(x-78,y-58+bob,20,34,.5,0,7);ctx.fill();
 ctx.beginPath();ctx.ellipse(x+78,y-58+bob,20,34,-.5,0,7);ctx.fill();
 ctx.fillStyle='#f2ead8';
 ctx.beginPath();ctx.arc(x-92,y-26+bob,17,0,7);ctx.fill();
 ctx.beginPath();ctx.arc(x+92,y-26+bob,17,0,7);ctx.fill();
 pxR(ctx,x-62,y+16,52,20,'#5a7a8a');pxR(ctx,x+10,y+16,52,20,'#5a7a8a');
 // 大圓頭＋三角金屬耳＋天線燈
 ctx.fillStyle='#9fc6d4';ctx.beginPath();ctx.arc(x,y-168+bob,76,0,7);ctx.fill();
 ctx.fillStyle='#7aa4b4';
 ctx.beginPath();ctx.moveTo(x-66,y-216+bob);ctx.lineTo(x-44,y-262+bob);ctx.lineTo(x-18,y-224+bob);ctx.closePath();ctx.fill();
 ctx.beginPath();ctx.moveTo(x+66,y-216+bob);ctx.lineTo(x+44,y-262+bob);ctx.lineTo(x+18,y-224+bob);ctx.closePath();ctx.fill();
 ctx.fillStyle='#f2a7c3';
 ctx.beginPath();ctx.moveTo(x-54,y-222+bob);ctx.lineTo(x-43,y-246+bob);ctx.lineTo(x-28,y-226+bob);ctx.closePath();ctx.fill();
 ctx.beginPath();ctx.moveTo(x+54,y-222+bob);ctx.lineTo(x+43,y-246+bob);ctx.lineTo(x+28,y-226+bob);ctx.closePath();ctx.fill();
 pxR(ctx,x-3,y-282+bob,6,26,'#5a7a8a');
 ctx.fillStyle=Math.floor(time*2)%2?'#ffe27a':'#ff9a3a';
 ctx.beginPath();ctx.arc(x,y-288+bob,11,0,7);ctx.fill();
 // 臉：奶油臉盤、大眼、鼻子、鬍鬚、笑嘴
 ctx.fillStyle='#f7efdc';ctx.beginPath();ctx.ellipse(x,y-152+bob,58,50,0,0,7);ctx.fill();
 ctx.fillStyle='#fff';ctx.beginPath();ctx.ellipse(x-20,y-188+bob,17,22,0,0,7);ctx.fill();
 ctx.beginPath();ctx.ellipse(x+20,y-188+bob,17,22,0,0,7);ctx.fill();
 ctx.fillStyle='#1c1c22';ctx.beginPath();ctx.arc(x-16,y-184+bob,7,0,7);ctx.fill();
 ctx.beginPath();ctx.arc(x+16,y-184+bob,7,0,7);ctx.fill();
 ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(x-18,y-187+bob,2.6,0,7);ctx.fill();
 ctx.beginPath();ctx.arc(x+14,y-187+bob,2.6,0,7);ctx.fill();
 ctx.fillStyle='#e86a8a';ctx.beginPath();ctx.arc(x,y-162+bob,10,0,7);ctx.fill();
 ctx.strokeStyle='#3a3a46';ctx.lineWidth=4;
 ctx.beginPath();ctx.moveTo(x,y-152+bob);ctx.lineTo(x,y-138+bob);ctx.stroke();
 ctx.beginPath();ctx.arc(x-16,y-142+bob,16,0.1*Math.PI,0.75*Math.PI);ctx.stroke();
 ctx.beginPath();ctx.arc(x+16,y-142+bob,16,0.25*Math.PI,0.9*Math.PI);ctx.stroke();
 ctx.lineWidth=3.4;
 [-1,1].forEach(sgn=>{for(let i=0;i<3;i++){
  ctx.beginPath();ctx.moveTo(x+sgn*30,y-160+bob+i*12);
  ctx.lineTo(x+sgn*72,y-168+bob+i*15);ctx.stroke();}});
 // 紅項圈＋金鈴鐺
 pxR(ctx,x-46,y-104+bob,92,16,'#c0272d');
 ctx.fillStyle='#ffd76a';ctx.beginPath();ctx.arc(x,y-82+bob,16,0,7);ctx.fill();
 ctx.strokeStyle='#b8860b';ctx.lineWidth=3;ctx.stroke();
 pxR(ctx,x-12,y-80+bob,24,4,'#8a5a10');
 ctx.fillStyle='#8a5a10';ctx.beginPath();ctx.arc(x,y-72+bob,4,0,7);ctx.fill();
 // 尾巴圓球
 ctx.strokeStyle='#7aa4b4';ctx.lineWidth=13;
 ctx.beginPath();ctx.moveTo(x+66,y-6);ctx.quadraticCurveTo(x+112,y-16,x+108,y-58+bob);ctx.stroke();
 ctx.fillStyle='#e86a8a';ctx.beginPath();ctx.arc(x+108,y-64+bob,14,0,7);ctx.fill();
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;
  ctx.strokeRect(x-118,y-306,236,402)}
}

function drawScene(ctx,vw,vh,time){
 // 地毯
 ctx.fillStyle='#3d0f1c';ctx.fillRect(0,0,vw,vh);
 ctx.save();ctx.translate(-cam.x,-cam.y);
 const cg=ctx.createRadialGradient(W/2,H/2,200,W/2,H/2,1700);
 cg.addColorStop(0,'#6e1f33');cg.addColorStop(1,'#380d1a');
 ctx.fillStyle=cg;ctx.fillRect(0,0,W,H);
 // 2.5D 斜向菱形地毯（紅菱格+金線，照風格圖）
 const TW=196,TH=98;
 for(let row=0;row*TH/2<H+TH;row++){
  for(let col=-1;col*TW<W+TW;col++){
   const cxp=col*TW+(row%2?TW/2:0),cyp=250+row*TH/2;
   ctx.fillStyle=(row+col)%2?'#8f1626':'#78101f';
   ctx.beginPath();ctx.moveTo(cxp,cyp-TH/2);ctx.lineTo(cxp+TW/2,cyp);
   ctx.lineTo(cxp,cyp+TH/2);ctx.lineTo(cxp-TW/2,cyp);ctx.closePath();ctx.fill();
   ctx.strokeStyle='rgba(255,190,80,.34)';ctx.lineWidth=3;ctx.stroke();
   ctx.fillStyle='rgba(255,215,106,.30)';
   ctx.beginPath();ctx.moveTo(cxp,cyp-13);ctx.lineTo(cxp+24,cyp);
   ctx.lineTo(cxp,cyp+13);ctx.lineTo(cxp-24,cyp);ctx.closePath();ctx.fill();
  }
 }
 // 中央斜向走道
 ctx.fillStyle='rgba(150,24,44,.38)';
 ctx.beginPath();ctx.moveTo(W/2-90,240);ctx.lineTo(W/2+250,240);
 ctx.lineTo(W/2+90,H);ctx.lineTo(W/2-250,H);ctx.closePath();ctx.fill();
 ctx.strokeStyle='#c99a5b';ctx.lineWidth=5;
 ctx.beginPath();ctx.moveTo(W/2-90,240);ctx.lineTo(W/2-250,H);
 ctx.moveTo(W/2+250,240);ctx.lineTo(W/2+90,H);ctx.stroke();
 // 牆與霓虹招牌
 const wg=ctx.createLinearGradient(0,0,0,250);
 wg.addColorStop(0,'#4a1a2e');wg.addColorStop(1,'#2a0f1e');
 ctx.fillStyle=wg;ctx.fillRect(0,0,W,250);
 for(let wx=20;wx<W-40;wx+=150){pxR(ctx,wx,16,128,218,'rgba(0,0,0,.16)');
  ctx.strokeStyle='rgba(201,154,91,.55)';ctx.lineWidth=3;ctx.strokeRect(wx,16,128,218);}
 // 紅底金字「發」橫幅（照預覽圖左上）
 pxR(ctx,36,44,190,86,'#a8121f');ctx.strokeStyle='#ffd76a';ctx.lineWidth=4;
 ctx.strokeRect(36,44,190,86);
 ctx.fillStyle='#ffd76a';ctx.font='900 62px sans-serif';ctx.textAlign='center';
 ctx.fillText('發',104,112);ctx.font='900 34px sans-serif';ctx.fillText('🀄',178,104);
 pxR(ctx,W-226,44,190,86,'#a8121f');ctx.strokeRect(W-226,44,190,86);
 ctx.fillStyle='#ffd76a';ctx.font='900 62px sans-serif';ctx.fillText('中',W-158,112);
 ctx.font='900 34px sans-serif';ctx.fillText('♠',W-84,104);
 ctx.strokeStyle='#ffd76a';ctx.lineWidth=6;ctx.strokeRect(26,26,W-52,198);
 const glow=0.75+Math.sin(time*3)*0.25;
 ctx.textAlign='center';
 ctx.shadowColor='#ff2e88';ctx.shadowBlur=34*glow;
 ctx.fillStyle='#ffe9f4';ctx.font='900 96px sans-serif';
 ctx.fillText('♠ CASINO ♠',W/2,122);
 ctx.shadowColor='#22d3ee';ctx.shadowBlur=22*glow;
 ctx.fillStyle='#d9fbff';ctx.font='900 40px sans-serif';
 ctx.fillText('🎰 JJ 賭城・棋類對戰',W/2,188);
 ctx.shadowBlur=0;
 // 木牆板條 + 紅燈籠 + 吊燈（像素塊）
 for(let wx=40;wx<W;wx+=120)pxR(ctx,wx,8,6,234,'rgba(0,0,0,.28)');
 [300,900,1700,2300].forEach((lx,i)=>{
  pxR(ctx,lx-3,18,6,44,'#c99a5b');
  pxR(ctx,lx-30,62,60,52,i%2?'#d92c1a':'#c0272d');
  pxR(ctx,lx-20,56,40,8,'#ffd76a');pxR(ctx,lx-20,112,40,8,'#ffd76a');
  pxR(ctx,lx-3,120,6,30,'#ffd76a');});
 [650,1300,1950].forEach(lx=>{
  pxR(ctx,lx-4,0,8,52,'#c99a5b');
  for(let i=-3;i<=3;i++){pxR(ctx,lx+i*26-7,58+Math.abs(i)*7,14,20,'#ffe27a');
   pxR(ctx,lx+i*26-3,78+Math.abs(i)*7,6,18,'rgba(255,226,122,.75)');}});
 [260,900,1700,2340].forEach(lx=>drawSprite(ctx,'lantern',lx,238,86,false));
 // 區域名牌
 const zones=[[770,'♟ 棋類區（休閒桌不算錢）'],[1770,'🀄 麻將區'],[2270,'🃏 撲克區'],[2770,'🃏 撲克區'],[3270,'🎰 拉霸・小瑪莉區'],[3750,'🚪 入口']];
 ctx.font='900 34px sans-serif';
 zones.forEach(z=>{ctx.fillStyle='rgba(0,0,0,.45)';roundRect(ctx,W/2-300,z[0]-42,600,56,16);ctx.fill();
  ctx.fillStyle='#ffd76a';ctx.fillText(z[1],W/2,z[0]-3)});
 // 柱子與盆栽
 solids.filter(s=>s.plant).forEach(s=>{
  if(drawSprite(ctx,'plant',s.x+16,s.y+30,104,false))return;
  ctx.fillStyle='#5a3a1e';ctx.beginPath();ctx.ellipse(s.x+16,s.y+14,30,16,0,0,7);ctx.fill();
  pxR(ctx,s.x-12,s.y,56,30,'#2456a6');pxR(ctx,s.x-12,s.y,56,8,'#d9e8ff');
  ctx.fillStyle='#1e7a46';
  for(let i=0;i<9;i++){ctx.beginPath();
   ctx.ellipse(s.x+16+Math.cos(i*0.72)*24,s.y-22+Math.sin(i*0.72)*14,15,30,i*0.72,0,7);ctx.fill();}
  ctx.fillStyle='#2ea35e';
  for(let i=0;i<6;i++){ctx.beginPath();
   ctx.ellipse(s.x+16+Math.cos(i*1.1)*14,s.y-32+Math.sin(i*1.1)*9,11,22,i*1.1,0,7);ctx.fill();}});
 // 吊燈光暈
 [[650,900],[1950,900],[1300,1770],[650,2770],[1950,2770],[1300,3750]].forEach(p=>{
  const lg=ctx.createRadialGradient(p[0],p[1],10,p[0],p[1],330);
  lg.addColorStop(0,'rgba(255,226,122,.20)');lg.addColorStop(1,'rgba(255,226,122,0)');
  ctx.fillStyle=lg;ctx.beginPath();ctx.arc(p[0],p[1],330,0,7);ctx.fill();
  ctx.fillStyle='#ffe27a';ctx.beginPath();ctx.arc(p[0],p[1],13,0,7);ctx.fill();
  ctx.strokeStyle='rgba(255,226,122,.6)';ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(p[0],p[1]-70);ctx.lineTo(p[0],p[1]-13);ctx.stroke();});
 // 兩側木柱+壁燈+紅絨繩欄（照預覽圖密度）
 for(let py=330;py<H-60;py+=330){
  [46,W-46].forEach(pxx=>{
   pxR(ctx,pxx-26,py-120,52,240,'#4a2a12');
   pxR(ctx,pxx-32,py-132,64,20,'#8a5a28');pxR(ctx,pxx-32,py+112,64,20,'#8a5a28');
   pxR(ctx,pxx-4,py-70,8,44,'#c99a5b');
   const lg2=ctx.createRadialGradient(pxx,py-84,4,pxx,py-84,90);
   lg2.addColorStop(0,'rgba(255,226,122,.5)');lg2.addColorStop(1,'rgba(255,226,122,0)');
   ctx.fillStyle=lg2;ctx.beginPath();ctx.arc(pxx,py-84,90,0,7);ctx.fill();
   pxR(ctx,pxx-15,py-100,30,34,'#ffd76a');pxR(ctx,pxx-9,py-94,18,22,'#fff3c4');});
 }
 // 入口紅絨繩欄+金柱
 [[700,H-96],[1020,H-96],[1580,H-96],[1900,H-96]].forEach((rp,i,arr)=>{
  pxR(ctx,rp[0]-6,rp[1]-64,12,64,'#c99a5b');pxR(ctx,rp[0]-11,rp[1]-76,22,16,'#ffd76a');
  pxR(ctx,rp[0]-20,rp[1]-6,40,10,'#8a5a28');
  if(i%2===0){ctx.strokeStyle='#c0272d';ctx.lineWidth=9;ctx.beginPath();
   ctx.moveTo(rp[0],rp[1]-58);
   ctx.quadraticCurveTo((rp[0]+arr[i+1][0])/2,rp[1]-16,arr[i+1][0],arr[i+1][1]-58);ctx.stroke();}});
 drawSprite(ctx,'rope',800,H-28,190,false);drawSprite(ctx,'rope',1800,H-28,190,true);
 // 地毯金色閃點
 ctx.fillStyle='rgba(255,226,122,.5)';
 for(let i=0;i<70;i++){const sx2=(i*197)%W,sy2=300+(i*311)%(H-380);
  if(Math.floor(time*2+i)%3===0)ctx.fillRect(sx2,sy2,6,6);}
 // 深度排序：桌子/客人/玩家照 y 畫
 const ents=[];
 ents.push({y:OFFICE.y-20,fn:()=>drawOffice(ctx,time)});
 ents.push({y:STOCK.y-20,fn:()=>drawStockRoom(ctx,time)});
 ALL.forEach(t=>{if(t.kind==='cctv'||t.kind==='manager'||t.kind==='stock')return;
  ents.push({y:t.kind==='jukebox'?t.y+76:t.y,fn:()=>t.kind==='slot'?drawSlotMachine(ctx,t,time):t.kind==='wardrobe'?drawWardrobe(ctx,t,time):t.kind==='arena'?drawArenaDoor(ctx,t,time):t.kind==='board'?drawBoardSign(ctx,t,time):t.kind==='jukebox'?drawJukebox(ctx,t,time):t.kind==='statue'?drawStatue(ctx,t,time):t.kind==='portal'?drawPortal(ctx,t,time):drawTable(ctx,t,time)})}); // v2.9.22 點唱機深度以台子底邊算，人物站前/站後遮擋正確
 npcs.forEach(n=>ents.push({y:n.y,fn:()=>{
   drawPerson(ctx,n.x,n.y,0.92,n.color,n.phase,n.walk&&n.moving,n.face||1,false,n.seated,n);
  }}));
 // 賭城貓（照預覽圖小貓裝飾）
 [[865,1770],[1735,2770],[865,3270]].forEach(c=>{ents.push({y:c[1],fn:()=>{spriteShadow(ctx,c[0],c[1],70);drawSprite(ctx,'cat',c[0],c[1],78,false)}})});
 // 客人對話泡泡（部分客人頭上圖示）
 npcs.forEach((n,i)=>{if(i%4!==0)return;
  ents.push({y:n.y+2,fn:()=>{
   const bx=n.x+44,by=n.y-216+Math.sin(time*2.4+i)*5;
   ctx.fillStyle='rgba(255,255,255,.94)';
   roundRect(ctx,bx-27,by-27,54,46,13);ctx.fill();
   ctx.beginPath();ctx.moveTo(bx-8,by+18);ctx.lineTo(bx+6,by+18);ctx.lineTo(bx-4,by+34);
   ctx.closePath();ctx.fill();
   ctx.font='28px sans-serif';ctx.textAlign='center';ctx.fillText(n.bubble,bx,by+10);}});});
 Object.values(remotePlayers).forEach(rp=>{
  const rmx=(rp.x-rp.dx)*0.22,rmy=(rp.y-rp.dy)*0.22;rp.dx+=rmx;rp.dy+=rmy;rp.dist=(rp.dist||0)+Math.hypot(rmx,rmy);rp.phase+=0.16; // 平滑插值＋走路距離
  ents.push({y:rp.dy,fn:()=>drawRemotePlayer(ctx,rp,time)});});
 ents.push({y:player.y,fn:()=>drawPlayer(ctx)});
 ents.sort((a,b)=>a.y-b.y).forEach(e=>{try{e.fn()}catch(err){}}); // v2.9.20 單一物件畫壞不拖垮全場
 try{drawOfficeRoof(ctx,time)}catch(err){} try{drawStockRoof(ctx,time)}catch(err){} // 天花板：人在外面蓋住，進去變透明
 ctx.restore();
 // 暗角
 const vg=ctx.createRadialGradient(vw/2,vh/2,vh*0.42,vw/2,vh/2,vh*0.85);
 vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.42)');
 ctx.fillStyle=vg;ctx.fillRect(0,0,vw,vh);
}
let joy={active:false,dx:0,dy:0,id:null};
// 點地板尋路：繞桌子走寬路、不卡角落
function findPath(sx,sy,tx,ty){
 const cell=44,gw=Math.ceil(W/cell),gh=Math.ceil(H/cell);
 const free=(gx,gy)=>!collide(gx*cell+cell/2,gy*cell+cell/2);
 let gx=Math.max(0,Math.min(gw-1,Math.floor(tx/cell))),gy=Math.max(0,Math.min(gh-1,Math.floor(ty/cell)));
 if(!free(gx,gy)){let best=null,bd=1e9;
  for(let r=1;r<8&&!best;r++)for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){
   const nx=gx+a,ny=gy+b;if(nx<0||ny<0||nx>=gw||ny>=gh||!free(nx,ny))continue;
   const d=a*a+b*b;if(d<bd){bd=d;best=[nx,ny]}}
  if(!best)return null;gx=best[0];gy=best[1]}
 const start=[Math.floor(sx/cell),Math.floor(sy/cell)],key=(x,y)=>y*gw+x;
 const prev=new Map([[key(start[0],start[1]),null]]),q=[start];
 while(q.length){const[x,y]=q.shift();
  if(x===gx&&y===gy){const path=[];let k=key(x,y);
   while(k!==null){path.push({x:(k%gw)*cell+cell/2,y:Math.floor(k/gw)*cell+cell/2});k=prev.get(k)}
   path.reverse();path.push({x:gx*cell+cell/2,y:gy*cell+cell/2});return path}
  for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
   const nx=x+dx,ny=y+dy;
   if(nx<0||ny<0||nx>=gw||ny>=gh||prev.has(key(nx,ny))||!free(nx,ny))continue;
   if(dx&&dy&&(!free(x+dx,y)||!free(x,y+dy)))continue;
   prev.set(key(nx,ny),key(x,y));q.push([nx,ny])}}
 return null;
}
function step(dt,time){
 let mx=joy.dx,my=joy.dy;
 if(keys.ArrowLeft||keys.a)mx-=1;if(keys.ArrowRight||keys.d)mx+=1;
 if(keys.ArrowUp||keys.w)my-=1;if(keys.ArrowDown||keys.s)my+=1;
 if(!mx&&!my&&player.dest){
  while(player.path&&player.path.length&&Math.hypot(player.path[0].x-player.x,player.path[0].y-player.y)<26)player.path.shift();
  const goal=(player.path&&player.path[0])||player.dest;
  const dx=goal.x-player.x,dy=goal.y-player.y,d=Math.hypot(dx,dy);
  if(Math.hypot(player.dest.x-player.x,player.dest.y-player.y)<16&&!(player.path&&player.path.length>1)){player.dest=null;player.path=null}
  else if(d>2){mx=dx/d;my=dy/d}
 }else if(mx||my){player.dest=null;player.path=null}
 const len=Math.hypot(mx,my);
 const target=len>0.12?450*Math.min(1,len):0; // v2.3.6 移動速度+50% // 起步漸進加速、停下緩衝
 if(len>0.12){mx/=Math.max(1,len);my/=Math.max(1,len);
  player.vx+=(mx*target-player.vx)*Math.min(1,dt*9);
  player.vy+=(my*target-player.vy)*Math.min(1,dt*9);
  player.face=mx<-0.25?-1:1; // v2.3.7 往右看基準：往左/左斜翻面，上下/右/右斜保持往右
  player.dirTarget=((Math.round(Math.atan2(my,mx)/(Math.PI/4))%8)+8)%8; // 移動方向=面朝方向（搖桿/點地板都一樣）
 }else{player.vx*=Math.pow(0.0001,dt);player.vy*=Math.pow(0.0001,dt);
  if(Math.hypot(player.vx,player.vy)<9){player.vx=0;player.vy=0}}
 const sp=Math.hypot(player.vx,player.vy);
 player.moving=sp>24;
 // 轉身：一步一步經過中間方向轉過去、不瞬間跳
 if(player.dir!==player.dirTarget){
  player.turnT+=dt;
  if(player.turnT>=0.07){player.turnT=0;
   let diff=((player.dirTarget-player.dir)%8+8)%8;
   player.dir=((player.dir+(diff<=4?1:-1))%8+8)%8;}
 }else player.turnT=0;
 if(player.moving)player.dist+=sp*dt;
 if(sp>0){
  const nx=player.x+player.vx*dt,ny=player.y+player.vy*dt;
  if(!collide(nx,player.y))player.x=nx;else player.vx=0;
  if(!collide(player.x,ny))player.y=ny;else player.vy=0;
  player.phase+=dt*(4+sp/34)*1.5; // 步頻跟上新速度不滑步 // 步頻配速度、不滑步
 }else player.phase+=dt*2.1; // 呼吸
 // 走動客人
 npcs.forEach(n=>{
  if(n.seated){n.phase+=dt*2;
   if(n.sitT!==undefined){n.sitT-=dt; // 走動客人坐下玩一陣子再起身換桌（賭場熱鬧、AI積極參加）
    if(n.sitT<=0){n.seated=false;n.sitT=undefined;n.tx=AISLE_X[Math.floor(Math.random()*4)];n.ty=AISLE_Y[Math.floor(Math.random()*7)];n.wait=0.3}}
   return}
  if(n.wait>0){n.wait-=dt;n.moving=false;n.phase+=dt*2;return}
  const dx=n.tx-n.x,dy=n.ty-n.y,d=Math.hypot(dx,dy);
  if(d<24){n.moving=false;
   if(n.goSit){n.goSit=false;n.seated=true;n.sitT=7+Math.random()*11;n.face=n.tx<1300?1:-1;n.dir=n.dirTarget=n.face>0?0:4;
    n.bubble=['🀄','♠️','+2','🃏','🍒','🎰','⭐','💰'][Math.floor(Math.random()*8)];return}
   if(Math.random()<0.72){const t=TABLES[Math.floor(Math.random()*TABLES.length)];
    n.tx=t.x+(Math.random()<0.5?-t.w/2+46:t.w/2-30);n.ty=t.y-118+Math.random()*30;n.goSit=true}
   else{n.tx=AISLE_X[Math.floor(Math.random()*4)];n.ty=AISLE_Y[Math.floor(Math.random()*7)];n.wait=0.4+Math.random()*1.4}
   return}
  n.moving=true;n.face=dx<-24?-1:1;n.phase+=dt*8.4;n.dist=(n.dist||0)+128*dt;
  n.dirTarget=((Math.round(Math.atan2(dy,dx)/(Math.PI/4))%8)+8)%8; // 八方向朝移動方向
  if(n.dir!==n.dirTarget){n.turnT=(n.turnT||0)+dt;
   if(n.turnT>=0.09){n.turnT=0;const df=((n.dirTarget-n.dir)%8+8)%8;n.dir=((n.dir+(df<=4?1:-1))%8+8)%8}}
  const vx=dx/d*128*dt,vy=dy/d*128*dt;
  if(!collide(n.x+vx,n.y))n.x+=vx;else n.tx=n.x+(Math.random()*400-200);
  if(!collide(n.x,n.y+vy))n.y+=vy;else n.ty=n.y+(Math.random()*400-200);
 });
 // 相機跟隨
 const cv=$('casinoCanvas');
 const vw=cv.width/(window.devicePixelRatio||1),vh=cv.height/(window.devicePixelRatio||1);
 const scale=effScale(vw);
 const viewW=vw/scale,viewH=vh/scale;
 // v2.9.20 相機/玩家/平移防呆：任一變 NaN 就回正，場景永遠看得到
 if(!isFinite(player.x)||!isFinite(player.y)){player.x=1300;player.y=3720;player.vx=0;player.vy=0;player.dest=null;player.path=null}
 if(!isFinite(panOff.x)||!isFinite(panOff.y))panOff={x:0,y:0};
 if(!isFinite(cam.x)||!isFinite(cam.y)){cam.x=player.x-viewW/2;cam.y=player.y-viewH/2}
 cam.x+=((player.x+player.vx*0.16-viewW/2+panOff.x)-cam.x)*Math.min(1,dt*8);
 cam.y+=((player.y+player.vy*0.16-viewH/2+panOff.y)-cam.y)*Math.min(1,dt*8);
 cam.x=viewW>=W?(W-viewW)/2:Math.max(0,Math.min(W-viewW,cam.x));
 cam.y=viewH>=H?(H-viewH)/2:Math.max(0,Math.min(H-viewH,cam.y));
 if(!isFinite(cam.x))cam.x=Math.max(0,Math.min(W-viewW,player.x-viewW/2));
 if(!isFinite(cam.y))cam.y=Math.max(0,Math.min(H-viewH,player.y-viewH/2));
 // 最近的桌
 let best=null,bd=1e9;
 ALL.forEach(t=>{if((t.kind==='cctv'||t.kind==='manager')&&!inOffice(player.x,player.y))return;
  if(t.kind==='stock'&&!inStock(player.x,player.y))return;
  const d=Math.hypot(player.x-t.x,player.y-t.y);
  const range=Math.max(t.w,t.h)/2+175;
  if(d<range&&d<bd){bd=d;best=t}});
 if(best!==nearTable){nearTable=best;renderPrompt()}
}
const pixCanvas=document.createElement('canvas');
function drawCrispOverlay(ctx,vw,vh,time,scale){
 // 招牌/名字在像素畫面上方以清晰文字繪製（不被像素化）
 ctx.textAlign='center';
 ALL.forEach(t=>{
  if((t.kind==='cctv'||t.kind==='manager')&&!inOffice(player.x,player.y))return;
  if(t.kind==='stock'&&!inStock(player.x,player.y))return;
  const sx=(t.x-cam.x)*scale,sy=(t.y-t.h/2-196-cam.y)*scale;
  if(sx<-180||sx>vw+180||sy<-90||sy>vh+90)return;
  const mob=vw<=640,showSub=!mob&&scale>0.45; // v2.9.21 手機標籤單行小字、不重疊
  const fs=mob?13:Math.max(16,Math.min(26,30*scale));
  ctx.font='900 '+fs+'px sans-serif';
  const lab=t.icon+' '+t.name;
  const w=Math.min(mob?150:260,ctx.measureText(lab).width+18),h=showSub?46:(mob?24:32);
  const pulse=nearTable===t?1+Math.sin(time*6)*0.035:1;
  ctx.save();ctx.translate(sx,sy);ctx.scale(pulse,pulse);
  ctx.fillStyle=nearTable===t?'#ffd76a':'rgba(46,29,14,.88)';
  roundRect(ctx,-w/2,-h/2,w,h,9);ctx.fill();
  ctx.strokeStyle='#ffd76a';ctx.lineWidth=2;roundRect(ctx,-w/2,-h/2,w,h,9);ctx.stroke();
  ctx.fillStyle=nearTable===t?'#4a2a08':'#ffe9b8';
  ctx.font='900 '+fs+'px sans-serif';
  ctx.fillText(lab,0,showSub?-3:fs*0.36);
  if(showSub){ctx.font='700 13px sans-serif';
   ctx.fillStyle=nearTable===t?'#7a4a12':'#d8c39a';
   ctx.fillText(t.sub,0,h/2-7)}
  ctx.restore();
 });
 Object.values(remotePlayers).forEach(rp=>{
  const rx=(rp.dx-cam.x)*scale,ry=(rp.dy-256-cam.y)*scale;
  if(rx<-160||rx>vw+160||ry<-80||ry>vh+80)return;
  ctx.font='900 '+(vw<=640?12:17)+'px sans-serif';
  const lab='👤 '+rp.name+(rp.at?'・🪑'+rp.at:''),tw2=ctx.measureText(lab).width+26;
  ctx.fillStyle='rgba(20,40,90,.72)';roundRect(ctx,rx-tw2/2,ry-17,tw2,34,10);ctx.fill();
  ctx.strokeStyle='#7be0a3';ctx.lineWidth=2;roundRect(ctx,rx-tw2/2,ry-17,tw2,34,10);ctx.stroke();
  ctx.fillStyle='#d6ffe6';ctx.fillText(lab,rx,ry+6);});
 const px=(player.x-cam.x)*scale,py=(player.y-256-cam.y)*scale;
 ctx.font='900 '+(vw<=640?12:17)+'px sans-serif';
 const label='👤 '+curName,tw=ctx.measureText(label).width+26;
 ctx.fillStyle='rgba(0,0,0,.58)';roundRect(ctx,px-tw/2,py-17,tw,34,10);ctx.fill();
 ctx.fillStyle='#ffe27a';ctx.fillText(label,px,py+6);
}
function loop(ts){
 if(!running)return;
 try{loopFrame(ts)}catch(err){/* v2.9.20 一幀畫壞不停止迴圈，下一幀繼續 */ }
 if(running)requestAnimationFrame(loop);
}
function loopFrame(ts){
 const dt=Math.min(0.05,(ts-lastT)/1000||0.016);lastT=ts;
 const cv=$('casinoCanvas'),ctx=cv.getContext('2d');
 const dpr=Math.min(2,window.devicePixelRatio||1);
 const vw=cv.clientWidth,vh=cv.clientHeight;
 if(cv.width!==Math.round(vw*dpr)||cv.height!==Math.round(vh*dpr)){
  cv.width=Math.round(vw*dpr);cv.height=Math.round(vh*dpr)}
 step(dt,ts/1000);
 const scale=effScale(vw);
 // 低解析度離屏繪製再放大 = 像素邊緣（Q版像素風），效能也更好
 const PIX=1,pw=Math.max(180,Math.round(vw*PIX)),ph=Math.max(240,Math.round(vh*PIX));
 if(pixCanvas.width!==pw||pixCanvas.height!==ph){pixCanvas.width=pw;pixCanvas.height=ph}
 const pctx=pixCanvas.getContext('2d');
 pctx.setTransform(scale*PIX,0,0,scale*PIX,0,0);
 drawScene(pctx,vw/scale,vh/scale,ts/1000);
 ctx.setTransform(1,0,0,1,0,0);
 ctx.imageSmoothingEnabled=false;
 ctx.drawImage(pixCanvas,0,0,cv.width,cv.height);
 ctx.setTransform(dpr,0,0,dpr,0,0);
 drawCrispOverlay(ctx,vw,vh,ts/1000,scale);
}
function showCasino(atTableId){
 ['lobby','gameScreen','mahjongScreen','pokerScreen','campaignScreen','cupScreen','recordsScreen','slotScreen','mariScreen','arenaScreen','bjScreen','diceScreen','beyScreen']
  .forEach(id=>{const el=$(id);if(el)el.classList.add('hidden')});
 const cs=$('casinoScreen');if(cs)cs.classList.remove('hidden');
 if(atTableId){const t=ALL.find(x=>x.id===atTableId);
  if(t){player.x=t.x;player.y=Math.min(H-70,t.y+t.h/2+130);player.dest=null;
   if(collide(player.x,player.y))player.y=t.y-120;}}
 panOff={x:0,y:0};if(!isFinite(viewZoom))viewZoom=1;cam.x=player.x-600;cam.y=player.y-700; // v2.9.20 進賭城相機回正到玩家
 updateWalletHUD();renderPrompt();checkWeeklyPrizeNotice();
 if(!running){running=true;lastT=performance.now();requestAnimationFrame(loop)}
 if(!wallet.welcomed){wallet.welcomed=true;saveWallet();
  setTimeout(()=>toast('<div class="settleAmt win">'+fmt(50000)+'</div>'
   +'<div class="settleLabel">🎰 歡迎進 JJ 賭城！每人先給 '+fmt(50000)+' 籌碼</div>'
   +'<div class="settleFormula">左半面按住拖曳搖桿走路，走到桌邊坐下玩。籌碼是遊戲點數、不是真錢</div>',5200),450);}
}
function hideCasino(){const cs=$('casinoScreen');if(cs)cs.classList.add('hidden');running=false}
window.__showCasino=showCasino;window.__hideCasino=hideCasino;
window.__casinoLastTable=function(id){lastTableId=id};
window.__casinoReturnTable=function(){return lastTableId};


/* ---------- 多人 presence：大家進賭城看得到彼此（主機通道同步位置/名字/角色） ---------- */
const presenceId=(()=>{try{return localStorage.getItem('boardPid')||('p'+Math.random().toString(36).slice(2,10))}catch(e){return 'p'+Math.random().toString(36).slice(2,10)}})();
let remotePlayers={}; // id -> {name,skin,x,y,dx,dy,face,dir,moving,at,ts}
function mergePresence(records,selfId,now){
 const out={};
 (records||[]).forEach(e=>{
  if(!e||e.gameId!=='casino-presence'||!e.presenceId||e.presenceId===selfId||e.gone)return;
  if(now-(e.ts||0)>9000)return; // 離開/斷線自動消失
  if(!out[e.presenceId]||(e.ts||0)>(out[e.presenceId].ts||0))out[e.presenceId]=e;
 });
 return out;
}
window.__mergePresence=mergePresence;
function currentAt(){
 const vis=id=>{const e=$(id);return e&&!e.classList.contains('hidden')};
 if(vis('beyScreen'))return'戰鬥陀螺X'; if(vis('diceScreen'))return'骰子桌'; if(vis('bjScreen'))return'21點桌'; if(vis('arenaScreen'))return'練功房'; if(vis('mariScreen'))return'小瑪莉台'; if(vis('slotScreen'))return'拉霸機';
 if(vis('pokerScreen'))return'撲克桌'; if(vis('mahjongScreen'))return'麻將桌';
 if(vis('gameScreen'))return'棋桌'; if(vis('casinoScreen'))return'';
 return'';
}
let lastPresenceSend=0,lastPresenceKey='';
function sendPresence(force,gone){
 const now=Date.now();
 const key=[Math.round(player.x/8),Math.round(player.y/8),player.face,player.dir,player.moving?1:0,curName,curSkin().id,currentAt()].join('|');
 if(!gone&&!force&&key===lastPresenceKey&&now-lastPresenceSend<1800)return;
 if(!gone&&now-lastPresenceSend<420)return; // 節流，不拖主機移動
 lastPresenceSend=now;lastPresenceKey=key;
 const entry={id:'casino-presence-'+presenceId+'-'+Math.floor(now/4000),ts:now,gameId:'casino-presence',
  gameName:'賭城位置',mode:'presence',players:[curName],presenceId,
  name:curName,skin:curSkin().id,x:Math.round(player.x),y:Math.round(player.y),
  face:player.face,dir:player.dir,moving:!!player.moving,at:currentAt(),balance:wallet?wallet.balance:undefined,gone:!!gone,
  winner:-1,result:'draw',score:'',durationSec:0,moves:0};
 try{fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({entry}),keepalive:!!gone}).catch(()=>{})}catch(e){}
}
async function pollPresence(){
 try{
  const r=await(await fetch('/api/records')).json();
  if(!r||!r.ok)return;
  try{mpDispatch(r.records)}catch(e){}
  try{checkLocalBroadcast(r.records)}catch(e){} // v2.9.11 本機主機通道廣播（J爸手機發、iPad收到）
  const fresh=mergePresence(r.records,presenceId,Date.now());
  Object.keys(fresh).forEach(id=>{
   const e=fresh[id],old=remotePlayers[id];
   remotePlayers[id]=Object.assign({},e,{dx:old?old.dx:e.x,dy:old?old.dy:e.y,phase:old?old.phase:0,dist:old?old.dist||0:0});
  });
  Object.keys(remotePlayers).forEach(id=>{if(remotePlayers[id].source!=='cloud'&&!fresh[id])delete remotePlayers[id]});
  updateOnlinePanel();
 }catch(e){}
}
setInterval(()=>{sendPresence(false,false)},450);
setInterval(pollPresence,650);
window.addEventListener('pagehide',()=>sendPresence(true,true));

/* v2.9.10 左邊在線真人名單：自己＋主機連線真人（remotePlayers）＋雲端真人（/api/presence），
   AI 不算；同名字去重（自己優先），有人進/離即時更新。左上小面板半透明可收合，不擋搖桿。 */
let cloudOnlinePlayers=[];
let onlineExpanded=false;
function onlineHumans(){
 const map={};
 const add=(name,skin,at,me,balance)=>{if(!name)return;const k=normName(name);
  if(!map[k])map[k]={name,skin:skin||'jj',at:at||'',me:!!me,balance};
  else{if(at&&!map[k].at)map[k].at=at;if(balance!=null&&map[k].balance==null)map[k].balance=balance}};
 if(nameConfirmed)add(curName,curSkin().id,currentAt(),true,wallet?wallet.balance:undefined);
 Object.values(remotePlayers).forEach(rp=>add(rp.name,rp.skin,rp.at,false,rp.balance));
 cloudOnlinePlayers.forEach(e=>{if(e.presenceId!==presenceId)add(e.name,e.skin,e.at,false,e.balance)});
 return Object.values(map).sort((a,b)=>(b.me-a.me)||a.name.localeCompare(b.name,'zh-Hant'))}
window.__onlineHumans=onlineHumans;
function updateOnlinePanel(){
 const el=$('onlinePanel2');if(!el)return;
 const list=onlineHumans();
 const sig=(onlineExpanded?'x':'o')+'|'+list.map(p=>p.name+':'+p.skin+':'+p.at+':'+(p.me?1:0)+':'+(p.balance==null?'':p.balance)).join('|');
 if(sig===updateOnlinePanel._sig)return;updateOnlinePanel._sig=sig;
 el.classList.toggle('expanded',onlineExpanded);
 const head='<button class="onHead" id="onlineToggle">🟢 '+(onlineExpanded?'在線真人 '+list.length+' ▾ 收合':'在線 '+list.length+' ▸')+'</button>'; // v2.9.21 預設收合小條
 const rows=onlineExpanded?list:[]; // v2.9.21 收合時不顯示名單、不擋畫面
 el.innerHTML=head+rows.map(p=>
  '<div class="onRow"><span class="onDot"></span><img src="sprites/'+skinSprite(p.skin)+'.webp?v=305" alt="">'
  +'<span class="onInfo"><span class="onName'+(p.me?' onMe':'')+'">'+escHtml(p.name)+(p.me?'（你）':'')+'</span>'
  +(p.at?'<span class="onAt">🪑 '+escHtml(p.at)+'</span>':'<span class="onAt">賭城大廳</span>')
  +(onlineExpanded&&p.balance!=null?'<span class="onBal">'+fmt(p.balance)+'</span>':'')
  +'</span></div>').join('')
  '';
 const tg=$('onlineToggle');
 if(tg)tg.onclick=()=>{onlineExpanded=!onlineExpanded;updateOnlinePanel._sig='';updateOnlinePanel()}}
/* v2.9.12 雲端真人存在感：位置/朝向/走路/金額進心跳，角色出現在賭城場景平滑走動 */
function mergeCloudRemotes(online){
 const seen={};const lanNames={};
 Object.values(remotePlayers).forEach(rp=>{if(rp.source!=='cloud')lanNames[normName(rp.name)]=1});
 (online||[]).filter(e=>e&&e.presenceId&&e.presenceId!==presenceId
   &&normName(e.name)!==normName(curName)&&!lanNames[normName(e.name)]
   &&typeof e.x==='number'&&typeof e.y==='number')
  .sort((a,b)=>Math.hypot(a.x-player.x,a.y-player.y)-Math.hypot(b.x-player.x,b.y-player.y))
  .slice(0,30) // 人多上限 30 位最近的，效能優先
  .forEach(e=>{const id='cloud:'+e.presenceId;seen[id]=1;const old=remotePlayers[id];
   remotePlayers[id]=Object.assign({},e,{source:'cloud',
    dx:old?old.dx:e.x,dy:old?old.dy:e.y,phase:old?old.phase:Math.random()*6,dist:old?old.dist||0:0})});
 Object.keys(remotePlayers).forEach(id=>{
  if(remotePlayers[id].source==='cloud'&&!seen[id])delete remotePlayers[id]})}
window.__mergeCloudRemotes=mergeCloudRemotes;
let lastCloudPresenceSend=0,lastCloudPresenceKey='';
async function cloudPresenceTick(gone){
 let base='';try{base=cloudBase()}catch(e){}
 if(!base||!nameConfirmed)return;
 const now=Date.now();
 const key=[Math.round(player.x/10),Math.round(player.y/10),player.face,player.dir,player.moving?1:0,currentAt(),wallet?wallet.balance:''].join('|');
 if(!gone&&key===lastCloudPresenceKey&&now-lastCloudPresenceSend<3000)return; // 沒動 3 秒心跳
 if(!gone&&now-lastCloudPresenceSend<650)return; // 移動中約 0.65 秒同步一次，節流不拖慢
 lastCloudPresenceSend=now;lastCloudPresenceKey=key;
 try{
  const r=await fetch(base+'/api/presence',{method:'POST',headers:{'Content-Type':'application/json'},
   keepalive:!!gone,body:JSON.stringify({presenceId,name:curName,skin:curSkin().id,
    x:Math.round(player.x),y:Math.round(player.y),face:player.face,dir:player.dir,
    moving:!!player.moving,balance:wallet?wallet.balance:undefined,
    at:currentAt(),gone:!!gone,authToken:authToken||undefined})});
  const j=await r.json().catch(()=>null);
  if(j&&j.ok&&Array.isArray(j.online)){cloudOnlinePlayers=j.online;mergeCloudRemotes(j.online)}
  if(j&&j.autoBroadcast)applyAutoBcSettings(j.autoBroadcast);
  if(j&&j.promo)applyPromo(j.promo);
  if(j&&j.announcement)showBroadcast(j.announcement);
 }catch(e){}
 updateOnlinePanel()}
setInterval(()=>cloudPresenceTick(false),650);
setTimeout(()=>cloudPresenceTick(false),800);
setInterval(updateOnlinePanel,1500);
window.addEventListener('pagehide',()=>cloudPresenceTick(true));

/* v2.9.11 賭場廣播：只有 J爸 能在辦公室打字發，全部在線真人即時看到。
   通道：雲端 SSE 推播＋心跳回傳（網址版/APK）；本機主機紀錄通道（iPad 掃 QR）。
   離線後來的人：10 分鐘內最近一則，進來就看到；看過的不重複跳。 */
let lastBroadcastSeen='';try{lastBroadcastSeen=localStorage.getItem('casinoBroadcastSeen')||''}catch(e){}
// v2.9.25 已看廣播清單持久化（不只最後一則）：重新整理也不重播，新聞另記標題
let bcSeenList=[];try{bcSeenList=JSON.parse(localStorage.getItem('casinoBroadcastSeenIds')||'[]');
 if(!Array.isArray(bcSeenList))bcSeenList=[]}catch(e){bcSeenList=[]}
if(lastBroadcastSeen&&!bcSeenList.includes(lastBroadcastSeen))bcSeenList.push(lastBroadcastSeen);
function bcRemember(id){if(!id||bcSeenList.includes(id))return;bcSeenList.push(id);
 if(bcSeenList.length>300)bcSeenList=bcSeenList.slice(-300);
 try{localStorage.setItem('casinoBroadcastSeenIds',JSON.stringify(bcSeenList))}catch(e){}}
let broadcastHideTimer=null,broadcastDraft='';
/* v2.9.14 自動廣播：贏超過門檻（預設$5,000）真人+AI都廣播，辦公室可開關/調門檻
   （$2,000/$5,000/$10,000/$15,000），設定雲端同步全部在線照新門檻。
   防洗版：自動廣播排隊、至少間隔8秒一則、同批挑金額最大；真人優先；
   J爸手動廣播優先權最高、馬上播並清掉自動排隊。 */
let autoBcSettings={on:true,threshold:5000,randomOn:true,newsOn:true};
try{const _ab=JSON.parse(localStorage.getItem('casinoAutoBc')||'null');
 if(_ab&&typeof _ab.on==='boolean')autoBcSettings={on:_ab.on,threshold:[2000,5000,10000,15000].includes(_ab.threshold)?_ab.threshold:5000,randomOn:_ab.randomOn!==false,newsOn:_ab.newsOn!==false}}catch(e){}
function applyAutoBcSettings(ab){
 if(!ab||typeof ab.on!=='boolean')return;
 const th=[2000,5000,10000,15000].includes(ab.threshold)?ab.threshold:5000;
 const ron=ab.randomOn!==false,non=ab.newsOn!==false;
 if(ab.on===autoBcSettings.on&&th===autoBcSettings.threshold&&ron===autoBcSettings.randomOn&&non===autoBcSettings.newsOn)return;
 autoBcSettings={on:ab.on,threshold:th,randomOn:ron,newsOn:non};
 try{localStorage.setItem('casinoAutoBc',JSON.stringify(autoBcSettings))}catch(e){}
 if(!autoBcSettings.on)autoBcQueue.length=0;
}
window.__autoBcSettings=()=>Object.assign({},autoBcSettings);
async function saveAutoBcSettings(on,threshold,randomOn,newsOn){
 if(normName(curName)!=='j爸')return{ok:false,error:'只有 J爸 能調整'};
 applyAutoBcSettings({on:!!on,threshold,randomOn:randomOn===undefined?autoBcSettings.randomOn:!!randomOn,newsOn:newsOn===undefined?autoBcSettings.newsOn:!!newsOn});
 let cloudErr='';
 const base=cloudBase();
 if(base){try{const r=await fetch(base+'/api/auto-broadcast-settings',{method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name:curName,authToken:authToken||undefined,on:autoBcSettings.on,threshold:autoBcSettings.threshold,randomOn:autoBcSettings.randomOn,newsOn:autoBcSettings.newsOn})});
  const j=await r.json().catch(()=>null);
  if(j&&j.ok&&j.autoBroadcast)applyAutoBcSettings(j.autoBroadcast);
  else if(r.status===403)return{ok:false,error:'伺服器拒絕：只有 J爸 本人登入才能調整'};
  else cloudErr='雲端沒回應';
 }catch(e){cloudErr='雲端連不上'}}
 // 本機主機通道：iPad 掃 QR 也照新門檻
 try{fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({entry:{id:'casino-auto-settings-'+Date.now(),ts:Date.now(),gameId:'casino-auto-settings',
   gameName:'自動廣播設定',mode:'settings',players:[curName],from:curName,
   autoBroadcast:Object.assign({},autoBcSettings),authToken:authToken||undefined,
   winner:-1,result:'draw',score:'',durationSec:0,moves:0}})}).catch(()=>{})}catch(e){}
 return{ok:true,cloudErr}}
window.__saveAutoBcSettings=saveAutoBcSettings;
const FEMALE_SKINS=['mage','hero-priest','fox-girl','ghost-girl','mushroom-lady','red-ponytail','berry-goddess','monkey-girl'];
const MALE_SKINS=['jj','swordsman','hero-knight','hero-mage','hero-ninja','hero-berserker','hero-alchemist','hero-paladin','robot-boy','frog-prince','vampire-boy','armor-soldier','shark-man','hero-spike','hero-horns','hero-vfin','hero-crest','hero-flame','hero-dark'];
function honorific(skin){return FEMALE_SKINS.includes(skin)?'美女':MALE_SKINS.includes(skin)?'帥哥':'大俠'}
window.__honorific=honorific;
const bcSeenIds=new Set(bcSeenList);
const autoBcQueue=[];let bcShowingUntil=0,bcNextAutoAt=0,bcQueueTimer=null;
let bcRepeatLeft=0;
function displayBroadcast(b,ms,repeats){ // 贏錢/手動連播3次；隨機宣導連播1次停留較久
 let el=$('broadcastBanner');
 if(!el){el=document.createElement('div');el.id='broadcastBanner'}
 document.body.appendChild(el); // 永遠掛 body 最後＝最上層，各桌/機台都看得到
 el.innerHTML='';
 const txt=document.createElement('div');txt.className='bcText';
 txt.textContent='📢 賭場廣播：'+String(b.text).slice(0,160);
 const x=document.createElement('button');x.className='bcClose';x.textContent='✕';
 x.onclick=()=>{el.classList.remove('on');clearTimeout(broadcastHideTimer);bcRepeatLeft=0;bcShowingUntil=0;scheduleAutoBc()};
 el.appendChild(txt);el.appendChild(x);
 clearTimeout(broadcastHideTimer);
 bcRepeatLeft=repeats||3;
 bcShowingUntil=Date.now()+bcRepeatLeft*(ms+800);
 const showOnce=()=>{
  el.classList.remove('on');void el.offsetWidth;el.classList.add('on');
  sfx('broadcast'); // 靜音時 sfx 自動不出聲
  broadcastHideTimer=setTimeout(()=>{
   el.classList.remove('on');bcRepeatLeft--;
   if(bcRepeatLeft>0)broadcastHideTimer=setTimeout(showOnce,800);
   else{bcShowingUntil=0;scheduleAutoBc()}
  },ms)};
 showOnce();
}
function scheduleAutoBc(){
 clearTimeout(bcQueueTimer);
 if(!autoBcQueue.length)return;
 const wait=Math.max(bcShowingUntil-Date.now(),bcNextAutoAt-Date.now(),0);
 bcQueueTimer=setTimeout(pumpAutoBc,wait+30);
}
function pumpAutoBc(){
 const now=Date.now();
 for(let i=autoBcQueue.length-1;i>=0;i--)if(now-autoBcQueue[i].queuedAt>90000)autoBcQueue.splice(i,1);
 if(!autoBcQueue.length)return;
 if(now<bcShowingUntil||now<bcNextAutoAt){scheduleAutoBc();return}
 // 真人優先；同類挑金額最大
 const pri=k=>k==='news'?4:k==='auto-real'?3:k==='auto-ai'?2:1; // 新聞插播優先，隨機宣導殿後
 autoBcQueue.sort((a,b)=>(pri(b.kind)-pri(a.kind))||((b.amount||0)-(a.amount||0)));
 const b=autoBcQueue.shift();
 if(b.kind==='random'){bcNextAutoAt=now+9000+2000;displayBroadcast(b,9000,1)}
 else if(b.kind==='news'){bcNextAutoAt=now+3*(6000+800)+2000;displayBroadcast(b,6000,3)} // 新聞插播連播三次
 else{bcNextAutoAt=now+3*(5000+800)+2000;displayBroadcast(b,5000,3)}
 scheduleAutoBc();
}
function showBroadcast(b){
 if(!b||!b.text||!b.id)return false;
 if(b.promo)applyPromo(b.promo); // 福利buff先生效，橫幅排隊不影響加碼
 if(Date.now()-(b.ts||0)>10*60*1000)return false; // 超過10分鐘不跳
 // v2.9.25 新聞放過就不要重複：同ID或同標題看過不播；不是剛插播的舊新聞不補播
 const newsKey=b.kind==='news'?('news-title:'+String(b.title||b.text||'').replace(/\s+/g,'')):null;
 if(bcSeenIds.has(b.id)||(newsKey&&bcSeenIds.has(newsKey)))return false;
 bcSeenIds.add(b.id);bcRemember(b.id);
 if(newsKey){bcSeenIds.add(newsKey);bcRemember(newsKey)}
 if(bcSeenIds.size>600)bcSeenIds.delete(bcSeenIds.values().next().value);
 lastBroadcastSeen=b.id;
 try{localStorage.setItem('casinoBroadcastSeen',b.id)}catch(e){}
 if(b.kind==='news'&&Date.now()-(b.ts||0)>2*60*1000)return false; // 舊新聞不補播（已登記）
 if(b.kind==='random'){
  if(!autoBcSettings.randomOn)return false;
  if(Date.now()-(b.ts||0)>3*60*1000)return false; // 隨機宣導過期不補播
  autoBcQueue.push(Object.assign({},b,{queuedAt:Date.now()}));
  if(autoBcQueue.length>20)autoBcQueue.splice(0,autoBcQueue.length-20);
  pumpAutoBc();return true;
 }
 if(b.kind==='news'){
  if(!autoBcSettings.newsOn)return false;
  autoBcQueue.push(Object.assign({},b,{queuedAt:Date.now()}));
  if(autoBcQueue.length>20)autoBcQueue.splice(0,autoBcQueue.length-20);
  pumpAutoBc();return true;
 }
 if(b.kind==='auto-real'||b.kind==='auto-ai'){
  if(!autoBcSettings.on)return false;
  autoBcQueue.push(Object.assign({},b,{queuedAt:Date.now()}));
  if(autoBcQueue.length>20)autoBcQueue.splice(0,autoBcQueue.length-20);
  pumpAutoBc();return true;
 }
 // J爸手動廣播：優先權最高，馬上播、清掉自動排隊
 autoBcQueue.length=0;clearTimeout(bcQueueTimer);
 displayBroadcast(b,6000); // 手動廣播也連播3次
 return true}
window.__showBroadcast=showBroadcast;
function checkLocalBroadcast(records){
 const list=(records||[]).filter(e=>e&&e.ts&&Date.now()-e.ts<=10*60*1000).sort((a,b)=>(b.ts||0)-(a.ts||0));
 const st=list.find(e=>e.gameId==='casino-auto-settings'&&normName(e.from||'')==='j爸'&&e.autoBroadcast);
 if(st)applyAutoBcSettings(st.autoBroadcast);
 list.filter(e=>e.gameId==='casino-broadcast'&&e.text
  &&(e.kind==='auto-real'||e.kind==='auto-ai'||e.kind==='random'||e.kind==='news'||normName(e.from||'')==='j爸'))
  .slice(0,5).reverse().forEach(e=>showBroadcast({id:e.broadcastId||e.id,text:e.text,ts:e.ts,
   kind:e.kind||'manual',amount:e.amount||0,promo:e.promo||null}))}
async function sendBroadcast(text){
 text=String(text||'').trim().slice(0,100);
 if(!text)return{ok:false,error:'先打字再送出'};
 if(normName(curName)!=='j爸')return{ok:false,error:'只有 J爸 能發廣播'};
 let ann=null,cloudErr='';
 const base=cloudBase();
 if(base){ // 雲端伺服器驗名字+token，非 J爸/假 token 直接拒絕
  try{const r=await fetch(base+'/api/broadcast',{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:curName,text,authToken:authToken||undefined})});
   const j=await r.json().catch(()=>null);
   if(j&&j.ok&&j.announcement)ann=j.announcement;
   else if(r.status===403)return{ok:false,error:'伺服器拒絕：只有 J爸 本人登入才能發廣播'};
   else cloudErr='雲端沒回應';
  }catch(e){cloudErr='雲端連不上'}}
 if(!ann)ann={id:'bc-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),
  from:curName,text,ts:Date.now(),kind:'manual'};
 // 本機主機通道也送一份：iPad 掃 QR 連爸爸手機時照樣收到（不帶 token，免外露）
 try{fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({entry:{id:'casino-broadcast-'+ann.id,ts:ann.ts,gameId:'casino-broadcast',
   gameName:'賭場廣播',mode:'broadcast',players:[curName],broadcastId:ann.id,
   from:curName,text:ann.text,kind:'manual',winner:-1,result:'draw',score:'',durationSec:0,moves:0}})}).catch(()=>{})}catch(e){}
 showBroadcast(ann);
 return{ok:true,announcement:ann,cloudErr}}
window.__sendBroadcast=sendBroadcast;
/* v2.9.14 自動廣播觸發：真人結算淨贏>門檻馬上排隊優先播並送雲端給全部在線；
   AI 模擬每台裝置算出同一批事件，用固定 id 送雲端去重，只播伺服器接受的那則防洗版 */
const autoBcSentIds=new Set();
function autoWinBroadcast(name,skin,game,delta,isAI,eventTs){
 delta=Math.round(delta||0);
 if(!autoBcSettings.on||delta<=autoBcSettings.threshold||!name||!game)return false;
 const kind=isAI?'auto-ai':'auto-real';
 const id=isAI?('auto-ai-'+eventTs+'-'+name+'-'+game+'-'+delta)
              :('auto-real-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7));
 if(autoBcSentIds.has(id)||bcSeenIds.has(id))return false;
 autoBcSentIds.add(id);
 const text=(name+honorific(skin)+'在'+game+'贏得 '+fmt(delta)+'！').slice(0,100);
 const ann={id,from:name,text,ts:Date.now(),kind,amount:delta,game};
 const base=cloudBase();
 if(!isAI||!base)showBroadcast(ann); // 真人優先本機先播；無雲端時 AI 本機播
 if(base){fetch(base+'/api/auto-broadcast',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name:curName,authToken:authToken||undefined,id,text,kind,amount:delta,game,winner:name})})
  .then(r=>r.json()).then(j=>{if(j&&j.autoBroadcast)applyAutoBcSettings(j.autoBroadcast);
   if(j&&j.ok&&j.announcement)showBroadcast(j.announcement)}).catch(()=>{})}
 // 本機主機通道：iPad 掃 QR 也收到（雲端會以 id 去重）
 try{fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({entry:{id:'casino-broadcast-'+id,ts:ann.ts,gameId:'casino-broadcast',
   gameName:'賭場廣播',mode:'broadcast',players:[name],broadcastId:id,
   from:name,text,kind,amount:delta,game,authToken:authToken||undefined,
   winner:-1,result:'draw',score:'',durationSec:0,moves:0}})}).catch(()=>{})}catch(e){}
 return true}
window.__autoWinBroadcast=autoWinBroadcast;
function autoAiBroadcastTick(){
 if(!autoBcSettings.on||!nameConfirmed)return;
 try{
  const now=Date.now(),sim=aiSimAt(now,true);
  const cand=(sim.winEvents||[]).filter(e=>e.delta>autoBcSettings.threshold
   &&now-e.t<150000&&e.t<=now
   &&!autoBcSentIds.has('auto-ai-'+e.t+'-'+e.name+'-'+e.game+'-'+e.delta)
   &&!bcSeenIds.has('auto-ai-'+e.t+'-'+e.name+'-'+e.game+'-'+e.delta))
   .sort((a,b)=>b.delta-a.delta);
  if(cand.length){const e=cand[0]; // 同批挑金額最大一則
   autoWinBroadcast(e.name,e.skin,e.game,e.delta,true,e.t)}
 }catch(e){}}
setInterval(autoAiBroadcastTick,15000);setTimeout(autoAiBroadcastTick,12000);

/* v2.9.14 隨機真實賭場廣播：每5分鐘一則，宣導＋好笑碎唸混合，短時間不重複。
   有雲端時由雲端伺服器統一播（全部在線同一則）；無雲端區網由主機播、紀錄通道給iPad。
   隨機宣導連播1次停留9秒，優先權低於贏錢/手動廣播。台詞全原創。 */
const RANDOM_BC_LINES=[
 '請{name}到停車場移車，您的車擋到財神爺的路了',
 '宣導：和氣生財，請勿打架，吵架請改比誰的籌碼疊得高',
 '喝酒不開車，開車不喝酒，贏錢請搭計程車回家',
 '請保管好隨身物品，錢包跟好運一樣，要自己顧好',
 '籌碼兌換請到櫃檯，排隊時請勿插隊，插隊者罰看別人贏錢',
 '未滿18歲不得進入賭場，小朋友請到練功房打怪',
 '場內請勿吸菸，想抽的請到門口跟機器貓雕像作伴',
 '遺失物品請到服務台，遺失好運的請到拉霸機前重新排隊',
 '幸運抽獎即將開始，請各位賓客把笑容準備好',
 '祝各位賓客好運連連，贏錢記得請主管喝珍奶',
 '請{name}注意，您的朋友在門口等您，說要一起去吃宵夜',
 '提醒：手機請調靜音，贏錢的歡呼聲可以不用靜音',
 '本賭場冷氣很強，輸到心寒的賓客請多穿一件',
 '請勿在機台上睡覺，拉霸機不是按摩椅',
 '主管碎唸：今天帳本很漂亮，大家繼續保持，別讓我加班',
 '機器貓雕像提醒：點我可以開 QR，摸我不會變有錢',
 '拉霸機今天心情很好，剛剛還對我眨了三個7',
 '小瑪莉表示：燈跑得快不代表我跑得快，請耐心等我',
 '麻將桌宣導：摸牌請輕放，桌子是無辜的',
 '德州撲克提醒：臉部表情管理，也是一種籌碼',
 '大老二宣導：牌可以大，脾氣不要大',
 '接龍區公告：卡關不是輸，是在培養耐心',
 '練功房公告：怪物今天有上班，請勇者準時打卡',
 '排行榜公告：第一名的位置有點擠，請大家輪流坐',
 '主管碎唸：倍率不是我說了算，是老闆說了算，我只是打工的',
 '貓雕像碎唸：我站這麼久，怎麼還沒人請我吃銅鑼燒',
 '賭場諧音時間：籌碼籌碼，籌著籌著就贏碼',
 '今天的幸運色是金色，穿金色衣服的賓客請低調炫耀',
 '請{name}到服務台，您的好運包裹到了，請親自簽收',
 '提醒各位：輸贏乃兵家常事，回家記得跟家人說晚安',
 '本場禁止使用外掛，運氣外掛不在此限，請多多使用',
 '櫃檯公告：兌換籌碼免手續費，兌換好心情免費加贈',
 '停車場公告：車牌尾數是7的賓客，今天跟拉霸很有緣',
 '主管碎唸：監視器都看著呢，贏錢的笑容請保持三秒',
 '機器貓雕像提醒：拍照打卡可以，抱走我不行',
 '拉霸機碎唸：我轉的不是輪盤，是各位的希望',
 '小瑪莉碎唸：蘋果橘子檸檬，今天水果都很新鮮',
 '宣導：理性娛樂，量力而為，開心最重要',
 '請各位賓客離場時檢查隨身物品，別把好運落在椅子上',
 '幸運廣播：剛剛有位賓客連贏三把，掌聲鼓勵鼓勵',
];
let randomBcRecent=[];
/* v2.9.14 福利buff：隨機廣播抽到福利時，哪台/哪桌10分鐘贏錢+10%真的生效，
   可刷新（換台或延長時間）但倍率不疊加；客人被誘導走過去坐。 */
const PROMO_GAMES=['拉霸機','小瑪莉','麻將','德州撲克','大老二','撿紅點','UNO','排七','抽鬼牌','接龍','練功房','挑戰盃','21點','骰子猜大小','骰子猜點數','骰子豹子','戰鬥陀螺X'];
const PROMO_TABLE={拉霸機:()=>slots[1],小瑪莉:()=>mariTable,麻將:()=>TABLES.find(t=>t.id==='mahjong'),
 德州撲克:()=>TABLES.find(t=>t.id==='texas'),大老二:()=>TABLES.find(t=>t.id==='big2'),
 撿紅點:()=>TABLES.find(t=>t.id==='red'),UNO:()=>TABLES.find(t=>t.id==='uno'),
 排七:()=>TABLES.find(t=>t.id==='seven'),抽鬼牌:()=>TABLES.find(t=>t.id==='oldmaid'),
 接龍:()=>TABLES.find(t=>t.id==='sol'),練功房:()=>arenaDoor,挑戰盃:()=>TABLES.find(t=>t.id==='cup'),
 '21點':()=>TABLES.find(t=>t.id==='blackjack'),骰子猜大小:()=>TABLES.find(t=>t.id==='dice-big'),
 骰子猜點數:()=>TABLES.find(t=>t.id==='dice-sum'),骰子豹子:()=>TABLES.find(t=>t.id==='dice-triple'),戰鬥陀螺X:()=>beyTable};
let activePromo=null;
try{const _p=JSON.parse(localStorage.getItem('casinoPromo')||'null');
 if(_p&&PROMO_GAMES.includes(_p.game)&&Date.now()<_p.until)activePromo=_p}catch(e){}
function applyPromo(p){
 if(!p||!PROMO_GAMES.includes(p.game)||!(p.until>Date.now()))return false;
 const isNew=!activePromo||activePromo.id!==p.id;
 activePromo={id:p.id||('promo-'+p.until),game:p.game,pct:10,until:p.until};
 try{localStorage.setItem('casinoPromo',JSON.stringify(activePromo))}catch(e){}
 if(isNew){ // 誘導走動客人去福利桌坐下
  try{const t=PROMO_TABLE[p.game]&&PROMO_TABLE[p.game]();
   if(t){let moved=0;
    npcs.forEach(n=>{if(moved>=5||n.seated||!n.walk)return;
     n.tx=t.x+(Math.random()<0.5?-t.w/2+46:t.w/2-30);n.ty=t.y-118+Math.random()*30;
     n.goSit=true;n.wait=0;n.bubble='🔥';moved++})}}catch(e){}}
 return true;
}
window.__applyPromo=applyPromo;
window.__activePromo=()=>activePromo&&Date.now()<activePromo.until?Object.assign({},activePromo):null;
function makePromo(){
 const game=PROMO_GAMES[Math.floor(Math.random()*PROMO_GAMES.length)];
 const until=Date.now()+10*60*1000;
 const hh=String(new Date(until).getHours()).padStart(2,'0');
 const mm=String(new Date(until).getMinutes()).padStart(2,'0');
 const lines=[
  '🔥 '+game+'熱機放福利！10分鐘內贏錢額外加碼10%（到 '+hh+':'+mm+'），快來坐！',
  '🔥 福利時間：'+game+'現在進去，贏錢加碼10%，持續10分鐘（到 '+hh+':'+mm+'）！',
  '🔥 '+game+'缺人放福利，10分鐘內贏錢多拿10%（到 '+hh+':'+mm+'），手腳要快！'];
 return {text:lines[Math.floor(Math.random()*lines.length)],
  promo:{id:'promo-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,6),
   game,pct:10,until}};
}
function pickRandomBcLine(){
 let idx,tries=0;
 do{idx=Math.floor(Math.random()*RANDOM_BC_LINES.length);tries++}
 while(randomBcRecent.includes(idx)&&tries<30);
 randomBcRecent.push(idx);if(randomBcRecent.length>8)randomBcRecent.shift();
 let text=RANDOM_BC_LINES[idx];
 if(text.includes('{name}')){
  const names=[...new Set([...(cloudOnlinePlayers||[]).map(e=>e.name),curName,
   ...(typeof AI_NAMES!=='undefined'?AI_NAMES:[])].filter(Boolean))];
  text=text.replace('{name}',names[Math.floor(Math.random()*names.length)]||'各位賓客');
 }
 return text.slice(0,100);
}
function randomBroadcastNow(){ // 區網主機產生一則並送紀錄通道給 iPad
 const isPromo=Math.random()<0.3; // 宣導/碎唸/笑話/福利輪流隨機，福利約三成
 const made=isPromo?makePromo():{text:pickRandomBcLine(),promo:null};
 const ann={id:'rand-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),
  from:'賭場',text:made.text,ts:Date.now(),kind:'random',promo:made.promo};
 showBroadcast(ann);
 try{fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({entry:{id:'casino-broadcast-'+ann.id,ts:ann.ts,gameId:'casino-broadcast',
   gameName:'賭場廣播',mode:'broadcast',players:[curName],broadcastId:ann.id,
   from:'賭場',text:ann.text,kind:'random',promo:ann.promo,winner:-1,result:'draw',score:'',durationSec:0,moves:0}})}).catch(()=>{})}catch(e){}
 return ann;
}
window.__randomBroadcastNow=randomBroadcastNow;
window.__randomBcLines=()=>RANDOM_BC_LINES.slice();
function scheduleRandomBc(){
 const wait=5*60*1000; // 定案：5 分鐘喊一次，不要更密
 setTimeout(()=>{
  try{
   if(autoBcSettings.randomOn&&nameConfirmed&&!cloudBase()&&!IS_GUEST)randomBroadcastNow();
  }catch(e){}
  scheduleRandomBc();
 },wait);
}
scheduleRandomBc();
/* 雲端 SSE 即時推播（在各桌也收得到）；連不上就靠 3 秒心跳 */
let bcSse=null,bcSseBase='';
function broadcastSseTick(){
 const base=cloudBase();
 if(!base||base===bcSseBase)return;
 try{if(bcSse)bcSse.close()}catch(e){}
 bcSseBase=base;
 try{bcSse=new EventSource(base+'/api/events');
  bcSse.onmessage=ev=>{try{const j=JSON.parse(ev.data);
   if(j&&j.autoBroadcast)applyAutoBcSettings(j.autoBroadcast);
   if(j&&j.promo)applyPromo(j.promo);
   if(j&&j.announcement)showBroadcast(j.announcement)}catch(e){}};
  bcSse.onerror=()=>{try{bcSse.close()}catch(e){} bcSse=null;bcSseBase=''};
 }catch(e){bcSse=null;bcSseBase=''}}
setInterval(broadcastSseTick,4000);setTimeout(broadcastSseTick,1500);
/* 進來先抓最近一則（10分鐘內）＋自動廣播設定 */
setTimeout(async()=>{const base=cloudBase();if(!base)return;
 try{const j=await(await fetch(base+'/api/broadcast')).json();
  if(j&&j.autoBroadcast)applyAutoBcSettings(j.autoBroadcast);
  if(j&&j.promo)applyPromo(j.promo);
  if(j&&j.announcement)showBroadcast(j.announcement)}catch(e){}},1800);
function drawRemotePlayer(ctx,rp,time){
 const k=CHARACTERS.find(c=>c.id===rp.skin&&c.ready)||CHARACTERS[0];
 if(k.id==='jj'){
  const d=DIR8[rp.dir||2],cyc=walkCycle(rp.dist||0);
  let name='jj-idle-'+d,slice=false;
  if(rp.moving){if(d==='s'||d==='e'||d==='n'||d==='w')name='jj-walk-'+d+'-'+cyc.f;else slice=true}
  if(rp.moving&&sprReady(name)){drawWalkSpriteH(ctx,name,rp.dx,rp.dy,176,false,cyc,d,slice);return}
  spriteShadow(ctx,rp.dx,rp.dy,96);
  drawSprite(ctx,name,rp.dx,rp.dy-Math.sin(time*2+rp.phase)*2.5,132,false);return;
 }
 drawPerson(ctx,rp.dx,rp.dy,176/163,null,rp.phase,rp.moving,rp.face||1,false,false,
  {sprite:k.sprite,dir:rp.dir||2,dist:rp.dist||0});
}

/* ---------- 坐下提示（下注選擇） ---------- */
function betRowHTML(tiers,cur,attr){
 return '<div class="betRow">'+tiers.map(b=>
  '<button class="btn betBtn'+(b===cur?' on':'')+'" data-'+attr+'="'+b+'" '+(wallet.balance<b?'disabled':'')+'>'+fmt(b)+'</button>').join('')+'</div>';
}
function renderPrompt(){
 const el=$('casinoPrompt');if(!el)return;
 const t=nearTable;
 if(!t){el.classList.add('hidden');el.innerHTML='';return}
 el.classList.remove('hidden');
 let h='<div class="promptTitle">'+t.icon+' '+t.name+'<small>'+t.sub+'</small></div>';
 if(t.kind==='train'){
  h+='<div class="betRow">'+TRAIN_GAMES.map(g=>
   '<button class="btn betBtn'+(g[0]===trainSel?' on':'')+'" data-train="'+g[0]+'">'+g[1]+'</button>').join('')+'</div>'
   +'<div class="promptNote">第一段～第九段＋大師，段位進度都在這裡練，不算錢</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🏯 開始練功</button>';
 }else if(t.kind==='chess'){
  h+='<div class="promptNote">休閒桌不算錢（段位去練功桌、盃賽才有輸贏）</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🪑 坐下玩'+t.name+'</button>';
 }else if(t.kind==='texas'){
  h+='<div class="promptNote">買入籌碼・盲注跟著買入放大（離桌時剩多少退回錢包）</div>'
   +'<div class="betRow">'+[5000,20000,50000].map(b=>'<button class="btn betBtn'+(b===wallet.buyin?' on':'')+'" data-buyin="'+b+'" '+(wallet.balance<b?'disabled':'')+'>'+fmt(b)+'<small style="display:block;font-size:11px;opacity:.85">盲注 '+(b/200)+'/'+(b/100)+'</small></button>').join('')+'</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🪑 坐下玩德州撲克</button>';
 }else if(t.kind==='slot'){
  h+='<div class="promptNote">中兩個賠1倍・三個7賠250倍・三鑽石120倍</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🎰 坐下拉霸</button>';
 }else if(t.kind==='blackjack'){
  h+='<div class="promptNote">21點賠1.5倍・莊家17停・可雙倍・莊家明牌A可買保險</div>'
   +betRowHTML([100,500,1000],wallet.bet,'bet')
   +'<button class="btn primary sitBtn" id="sitBtn">🪑 坐下玩21點</button>';
 }else if(t.kind==='dice'){
  h+='<div class="promptNote">'+(t.act==='big'?'三顆骰子：大11-17・小4-10賠1倍，豹子莊家通吃':t.act==='sum'?'押總點數4-17，越難中賠越高（最高65倍）':'任意豹子賠32倍・指定豹子賠200倍')+'</div>'
   +betRowHTML([100,500,1000],wallet.bet,'bet')
   +'<button class="btn primary sitBtn" id="sitBtn">🪑 坐下玩'+t.name+'</button>';
 }else if(t.kind==='bey'){
  h+='<div class="promptNote">玩家vs玩家排隊對戰・沒人可跟排行榜AI打・固定下注 '+fmt(50000)+'<br>先到4分贏整場：停轉1分・擊飛/爆裂2分・極限3分<br>贏 +'+fmt(50000)+'・輸 −'+fmt(50000)+'</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🌀 進競技場對戰</button>';
 }else if(t.kind==='mari'){
  h+='<div class="promptNote">蘋果5倍・橘子10・檸檬15・鈴鐺20・西瓜20・星星30・77 40・BAR 50</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🍎 坐下玩小瑪莉</button>';
 }else if(t.kind==='arena'){
  h+='<div class="promptNote">隨機怪物一直來，打倒一隻 +$100 直接進錢包<br>目前角色：'+curSkin().name+'・'+skillOf(curSkin().id).icon+' '+skillOf(curSkin().id).name+'</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">⚔️ 進練功房打怪</button>';
 }else if(t.kind==='board'){
  h+='<div class="promptNote">錢最多前 10 名・每週一結算<br>🥇$50,000 🥈$30,000 🥉$10,000・最後一名安慰獎 $88,888</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🏆 看排行榜</button>';
 }else if(t.kind==='jukebox'){
  h+='<div class="promptNote">播你手機的音樂、線上廣播 FM<br>邊玩邊聽，離開點唱機音樂繼續播</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🎵 開點唱機</button>';
 }else if(t.kind==='statue'){
  h+='<div class="promptNote">摸摸機器貓雕像，開 QR 讓 iPad 掃碼連進來一起玩</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">📷 開連線（掃 QR）</button>';
 }else if(t.kind==='cctv'){
  h+='<div class="promptNote">6 個監視鏡頭：門口街道／拉霸區／麻將區／撲克區／棋類區／入口大廳</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🖥️ 看監視器</button>';
 }else if(t.id==='stock-npc'){
  h+='<div class="promptNote">'+(hasStockPhone()?'股票行動購已開通，右下手機隨時看股票':'一次性 '+fmt(STOCK_PHONE_PRICE)+'，買完右下出現手機隨時看股票')+'</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🧑‍💼 跟營業員講話</button>';
 }else if(t.kind==='stock'){
  h+='<div class="promptNote">台灣加權指數・成交量前10名・查現在股價・我的最愛</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">📈 看行情</button>';
 }else if(t.kind==='manager'){
  h+='<div class="promptNote">主管會告訴你哪一台機台賠最多錢、建議怎麼調整倍率</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">🧑‍💼 跟主管講話</button>';
 }else if(t.kind==='portal'){
  h+='<div class="promptNote">'+(t.url?'走進傳送門直接玩'+t.name+'，遊戲裡有回賭城按鈕<br>回賭城錢包不變，贏錢帶回之後再接':'突擊還沒有公開網頁版，先把門做好<br>即將開放，敬請期待')+'</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">'+(t.url?'🌀 進傳送門玩'+t.name:'🔫 即將開放')+'</button>';
 }else if(t.kind==='wardrobe'){
  h+='<div class="promptNote">目前角色：'+curSkin().name+'・新角色＋怪物都可換</div>'
   +'<button class="btn primary sitBtn" id="sitBtn">👕 換角色</button>';
 }else if(t.act==='online'){
  h+='<button class="btn primary sitBtn" id="sitBtn">📷 開連線（掃 QR）</button>';
 }else{ // money / cup
  const note=t.kind==='counter'?'挑戰盃每場結算：贏 +下注、輸 −下注、和局 0'
   :t.act==='mahjong'?'底=下注・每台=下注/10・單局上限10倍'
   :t.act==='big2'?'每分=下注/10・依剩牌分結算・上限20倍'
   :t.act==='red'?'每分=下注/10・(你的分−70)結算・上限20倍'
   :t.act==='oldmaid'?'第一個出局 +2倍・出局 +1倍・剩鬼牌 −2倍'
   :t.act==='seven'?'先出完 +2倍・剩牌/蓋牌扣分（每分=下注/10）'
   :t.act==='uno'?'你贏 +2倍・AI贏依你剩牌分賠（每分=下注/100，上限2倍）'
   :'完成 +2倍・5分鐘內再 +1倍・放棄 −0.5倍';
  h+='<div class="promptNote">下注（贏了有錢、輸了賠錢）・'+note+'</div>'
   +betRowHTML([100,500,1000],wallet.bet,'bet')
   +'<button class="btn primary sitBtn" id="sitBtn">🪑 坐下玩'+t.name+'</button>';
 }
 if(wallet.balance<100||(t.kind==='texas'&&wallet.balance<5000))h+='<button class="btn sitBtn" id="refillBtn">💝 免費補滿 '+fmt(50000)+'</button>';
 el.innerHTML=h;
 el.querySelectorAll('[data-bet]').forEach(b=>b.onclick=()=>{wallet.bet=+b.dataset.bet;saveWallet();renderPrompt()});
 el.querySelectorAll('[data-buyin]').forEach(b=>b.onclick=()=>{wallet.buyin=+b.dataset.buyin;saveWallet();renderPrompt()});
 el.querySelectorAll('[data-train]').forEach(b=>b.onclick=()=>{trainSel=b.dataset.train;renderPrompt()});
 const rb=$('refillBtn');if(rb)rb.onclick=()=>{window.__walletRefill();renderPrompt()};
 const sb=$('sitBtn');if(sb)sb.onclick=()=>sitDown(t);
}
function openWardrobe(){
 let el=$('wardrobePanel');
 if(!el){el=document.createElement('div');el.id='wardrobePanel';document.body.appendChild(el)}
 const cur=curSkin().id;
 el.innerHTML='<div class="wardCard"><div class="wardHead"><div class="promptTitle">👕 換角色<small>更衣室・往下滑選一個角色</small></div>'
  +'<button class="wardCloseX" id="wardCloseX" aria-label="關閉">✕</button></div>'
  +'<div class="wardScroll"><div class="wardGrid">'+CHARACTERS.map(k=>
   '<button class="wardItem'+(k.id===cur?' on':'')+(k.ready?'':' locked')+'" data-skin="'+k.id+'">'
   +(k.ready&&k.sprite?'<img src="sprites/'+k.sprite+'.webp?v=305" alt="">':'<span class="wardSil">👤</span>')
   +'<b>'+k.name+'</b><small>'+(k.ready?k.note:'等圖片')+'</small>'
   +(k.id===cur?'<span class="wardOnTag">使用中</span>':'')+'</button>').join('')+'</div>'
  +'<div class="promptNote">全部角色八方向＋走路圖，高度跟 JJ 一樣；原創怪物也可選</div></div>'
  +'<div class="wardFoot"><button class="btn primary sitBtn" id="wardClose">關閉</button></div></div>';
 el.classList.add('on');
 el.querySelectorAll('[data-skin]').forEach(b=>b.onclick=()=>{
  const k=CHARACTERS.find(x=>x.id===b.dataset.skin);
  if(!k.ready){toast('<div class="settleLabel">🖼 '+k.name+'還在等圖片</div><div class="settleFormula">'+k.note+'</div>',2600);return}
  wallet.skin=k.id;saveWallet();updateAvatar();const sc=el.querySelector('.wardScroll');const st=sc?sc.scrollTop:0;
  openWardrobe();const sc2=el.querySelector('.wardScroll');if(sc2)sc2.scrollTop=st;renderPrompt();
  toast('<div class="settleLabel">👕 已換成 '+k.name+'</div>',1800);});
 $('wardClose').onclick=()=>el.classList.remove('on');$('wardCloseX').onclick=()=>el.classList.remove('on');
}
function updateAvatar(){
 const av=document.querySelector('#casinoAvatar img');const k=curSkin();
 if(av&&k.sprite)av.src='sprites/'+k.sprite+'.webp?v=305';
}

/* ===== v2.5.6 排行榜：真人（手機＋iPad登錄名字）＋150位AI帳號混排，前10名 =====
   AI 真的在玩：用時間種子模擬各桌/拉霸/麻將輸贏（手機與iPad算出同一結果），
   開著App金額會隨時間變、隔天回來自動補算這段時間的輸贏。
   每週一00:00結算：🥇$50,000 🥈$30,000 🥉$10,000、最後一名安慰獎$88,888（AI也領）。 */
const AI_NAMES=[
 '暗黑破壞神','蒼藍猛獸','夜之帝王','麻將魔王','拉霸修羅',
 '影之賭聖','深淵凝視者','緋紅騎士','絕對零度','雷霆戰神',
 '闇夜獵手','龍之傳人','不死鳥','幻影刺客','星辰守護者',
 '血色薔薇','孤獨的狼','命運之子','虛空行者','聖光審判者',
 '魔劍士','夜叉丸','九尾妖狐','冰封王座','烈焰魔女',
 '暗影君主','天選之人','破滅之刃','蒼穹之翼','冥界使者',
 '黑炎龍','白銀聖騎士','紫電狂刀','修羅場之王','賭場死神',
 '牌桌霸主','連莊魔人','天胡傳說','鬼牌獵人','大老二之神',
 '德州狂徒','小瑪莉女王','練功房霸王','挑戰盃之巔','接龍賢者',
 '排七戰神','撿紅點魔導師','UNO破壞者','蒼藍賭徒','最終兵器',
 '蒼穹霸主','幽冥使者','櫻花劍客','雷霆女神','深海巨獸',
 '火焰領主','冰霜女王','暗影獵手','光明騎士','混沌魔王',
 '星塵旅人','月光女巫','太陽神子','風暴之眼','大地守護者',
 '天空之城主','海洋之心','森林精靈王','沙漠之狐','雪山飛狐',
 '夜行者','破曉者','黃昏騎士','午夜魔術師','黎明戰士',
 '鋼鐵俠客','翡翠龍','紅寶石公主','藍寶石王子','鑽石獵人',
 '黃金賭徒','白銀槍手','青銅武士','黑鐵將軍','紫金法師',
 '天行者','地行者','海行者','空行者','夢行者',
 '幻影女王','魅影刺客','鬼影忍者','神影戰士','魔影法師',
 '龍騎士','鳳凰女','麒麟兒','玄武將','白虎君',
 '青龍使','朱雀姬','騰蛇君','勾陳將','太歲星君',
 '賭神傳人','牌王之王','麻將天后','拉霸皇帝','德州女王',
 '大老二王子','撿紅點公主','排七騎士','抽鬼牌獵人','接龍大師',
 '練功狂人','挑戰者聯盟','幸運女神','財神爺','福星高照',
 '招財貓王','進寶童子','金元寶','銀元寶','銅錢串',
 '夜市霸主','珍奶女王','鹽酥雞王子','雞排俠客','臭豆腐魔王',
 '滷肉飯之神','牛肉麵大師','小籠包公主','鳳梨酥王子','太陽餅騎士',
 '黑糖珍珠姬','冬瓜茶俠','愛玉仙子','仙草魔王','豆花女王',
 '機車騎士','捷運俠客','高鐵王子','台鐵公主','公車司機王',
 '便利商店之神','夜市女王','廟口霸主','漁港之子','山林獵人'];  // v2.5.8 中二名＋v2.9.0 再加100位共150位
const AI_SEED_NAMES=['小玲','阿哲','美惠','建宏','淑芬','志豪','雅婷','俊傑','怡君','家豪',
 '欣怡','冠宇','佳玲','柏翰','詩涵','承恩','雨桐','子睿','心怡','明軒',
 '夜市阿伯','珍奶小姐','麻將阿嬤','拉霸王','紅心皇后','夜貓子','小籠包','鳳梨酥','黑糖珍珠','鹽酥雞',
 '阿凱','小芬','大雄','靜香','小夫','胖虎','阿寶','小玉','阿蘭','小強',
 'Momo','Ken','Yuki','Luna','Leo','Mia','Ryan','Emma','Kevin','Sophie',
 'ai-extra-51','ai-extra-52','ai-extra-53','ai-extra-54','ai-extra-55','ai-extra-56','ai-extra-57','ai-extra-58','ai-extra-59','ai-extra-60','ai-extra-61','ai-extra-62','ai-extra-63','ai-extra-64','ai-extra-65','ai-extra-66','ai-extra-67','ai-extra-68','ai-extra-69','ai-extra-70','ai-extra-71','ai-extra-72','ai-extra-73','ai-extra-74','ai-extra-75','ai-extra-76','ai-extra-77','ai-extra-78','ai-extra-79','ai-extra-80','ai-extra-81','ai-extra-82','ai-extra-83','ai-extra-84','ai-extra-85','ai-extra-86','ai-extra-87','ai-extra-88','ai-extra-89','ai-extra-90','ai-extra-91','ai-extra-92','ai-extra-93','ai-extra-94','ai-extra-95','ai-extra-96','ai-extra-97','ai-extra-98','ai-extra-99','ai-extra-100','ai-extra-101','ai-extra-102','ai-extra-103','ai-extra-104','ai-extra-105','ai-extra-106','ai-extra-107','ai-extra-108','ai-extra-109','ai-extra-110','ai-extra-111','ai-extra-112','ai-extra-113','ai-extra-114','ai-extra-115','ai-extra-116','ai-extra-117','ai-extra-118','ai-extra-119','ai-extra-120','ai-extra-121','ai-extra-122','ai-extra-123','ai-extra-124','ai-extra-125','ai-extra-126','ai-extra-127','ai-extra-128','ai-extra-129','ai-extra-130','ai-extra-131','ai-extra-132','ai-extra-133','ai-extra-134','ai-extra-135','ai-extra-136','ai-extra-137','ai-extra-138','ai-extra-139','ai-extra-140','ai-extra-141','ai-extra-142','ai-extra-143','ai-extra-144','ai-extra-145','ai-extra-146','ai-extra-147','ai-extra-148','ai-extra-149','ai-extra-150']; // 種子照舊名字，改名金額不跳；v2.9.0 新增100位
const AI_GAMES=[['🎰','拉霸機'],['🍎','小瑪莉'],['🀄','麻將'],['♠️','德州撲克'],['🂡','大老二'],
 ['🔴','撿紅點'],['🌈','UNO'],['7️⃣','排七'],['⚔️','練功房'],['🏆','挑戰盃'],['👻','抽鬼牌'],['🃏','接龍'],['🃏','21點'],
 ['🎲','骰子猜大小'],['🎲','骰子猜點數'],['🎲','骰子豹子'],['🌀','戰鬥陀螺X']];
function lbHash(str){let h=1779033703^str.length;for(let i=0;i<str.length;i++){h=Math.imul(h^str.charCodeAt(i),3432918353);h=h<<13|h>>>19}
 return ()=>{h=Math.imul(h^h>>>16,2246822507);h=Math.imul(h^h>>>13,3266489909);return (h^=h>>>16)>>>0}}
function lbRng(seed){let a=lbHash(seed)();return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}}
const AI_ACCOUNTS=(()=>{ // 150位：跟真人完全同規則——起始金額同樣$50,000，不多給
 const skins=CHARACTERS.filter(k=>k.ready&&k.sprite).map(k=>k.id);
 const r=lbRng('jj-casino-ai-v1');
 return AI_NAMES.map((name,i)=>({name,skin:skins[Math.floor(r()*skins.length)],base:50000,ai:true,seedName:AI_SEED_NAMES[i],seed:lbHash('ai-'+AI_SEED_NAMES[i])()}));
})();
const LB_BUCKET=30; // v2.9.17 每30秒一輪，AI賭局無上限、全天候一直玩（公平模擬）
const AI_UNLIMITED_FROM=Math.floor(Date.UTC(2026,11,24,5,40,0)/1000/LB_BUCKET); // 無上限開跑時間點，之前照舊金額不跳
function aiFairDelta(r,game,stake){ // 照各桌真實規則/賠率算輸贏，跟真人玩同一套，不作弊、不加勝率
 const name=game[1];
 if(name==='拉霸機'){ // 真實轉輪權重＋賠率表（對子1倍、三7=250倍…）
  const draw=()=>{let t=0;SLOT_SYMS.forEach(x=>t+=x[1]);let v=r()*t;
   for(const x of SLOT_SYMS){v-=x[1];if(v<0)return x[0]}return '🍒'};
  return stake*(slotPayout([draw(),draw(),draw()])-1);}
 if(name==='小瑪莉'){ // 真實停燈機率＋賠率（押一個水果）
  const pick=['apple','orange','lemon','bell','melon','star','seven','bar'][Math.floor(r()*8)];
  const sym=MARI_SYMS.find(x=>x.id===pick);
  let v=r(),cell='miss';
  for(const id in MARI_PROB){v-=MARI_PROB[id];if(v<=0){cell=id;break}}
  if(cell==='mari')return 0; // 免費連莊，不輸不贏再來
  return cell===pick?stake*(Math.round(sym.odds*payoutRates.mari*10)/10-1):-stake;}
 if(name==='練功房'){ // 一隻+$100、上限50隻、被打倒-$500（跟真人一樣）
  const kills=Math.min(50,Math.floor(Math.pow(r(),1.7)*22));
  return kills*100-(r()<0.22?500:0);}
 if(name==='21點'){ // v2.9.35 真實21點分布（基本策略）：黑傑克4.8%賠1.5倍、贏39.5%、平8.5%、輸47.2%
  const v=r();
  if(v<0.048)return Math.round(stake*1.5);
  if(v<0.443)return stake;
  if(v<0.528)return 0;
  return -stake;}
 if(name==='戰鬥陀螺X'){ // v2.9.45 固定下注5萬、贏+5萬輸-5萬；雙方同配置池隨機抽、發射力道同分布，勝負約各半（真實模擬分布）
  return r()<0.5?50000:-50000;}
 if(name.startsWith('骰子')){ // v2.9.39 真實三顆骰子機率，跟真人同賠率
  const d=[1+Math.floor(r()*6),1+Math.floor(r()*6),1+Math.floor(r()*6)];
  const pick=name==='骰子猜大小'?(r()<0.5?'big':'small')
   :name==='骰子猜點數'?4+Math.floor(r()*14)
   :(r()<0.5?'any':1+Math.floor(r()*6));
  return Math.round(stake*diceNetMult(name==='骰子猜大小'?'big':name==='骰子猜點數'?'sum':'triple',pick,d));}
 if(name==='德州撲克'){ // 零和對局，平均不贏不輸，輸贏照買入規模
  const v=(r()+r()+r()-1.5)/1.5; // -1..1 對稱
  return Math.round(v*stake*3/10)*10;}
 if(name==='麻將'){ // 四家同水準：胡牌機率1/4，贏的總額=其他三家付的（零和）
  return r()<0.25?Math.round(stake*(0.8+r()*1.4)/10)*10
                 :-Math.round(stake*(0.27+r()*0.46)/10)*10;}
 // 大老二/撿紅點/UNO/排七/抽鬼牌/接龍/挑戰盃：四人同水準，贏家機率1/4得+2倍注，
 // 輸家依剩牌/分數賠（平均2/3倍注），整桌零和，跟真人結算同一套
 return r()<0.25?stake*2:-Math.round(stake*(0.2+r()*0.94)/10)*10;
}
function aiDayPlan(acc,day){ // 基礎場次照舊（金額連貫），無上限加開場次在 aiExtraPlan
 const r=lbRng('ai-day-v283-'+(acc.seedName||acc.name)+'-'+day);
 const count=Math.min(500,240+Math.floor(261*Math.pow(r(),1.15)));
 const perDay=86400/LB_BUCKET,buckets=new Set();
 while(buckets.size<count)buckets.add(Math.floor(r()*perDay));
 const arr=[...buckets].sort((a,b)=>a-b);
 const slotCount=Math.max(100,Math.round(count*0.42)); // 至少100局拉霸
 const idx=arr.map((_,i)=>i);
 for(let i=idx.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]]}
 const slotSet=new Set(idx.slice(0,slotCount));
 return arr.map((off,i)=>({b:day*perDay+off,slot:slotSet.has(i)}));
}
function aiExtraPlan(acc,day){ // v2.9.17 無上限：加開場次數量無硬上限（指數分布，平均約750局/天，偶爾更多），可同30秒多局
 const r=lbRng('ai-unlimited-v2917-'+(acc.seedName||acc.name)+'-'+day);
 const count=300+Math.floor(-Math.log(1-r())*450);
 const perDay=86400/LB_BUCKET,arr=[];
 for(let i=0;i<count;i++)arr.push({b:day*perDay+Math.floor(r()*perDay),slot:r()<0.42,salt:i+1});
 return arr;
}
let _aiSimCache=null;
function aiSimAt(ts,wantEvents){ // 算出 ts 當下150位AI金額＋最近動態（公平模擬，AI賭局無上限）
 const endB=Math.floor(ts/1000/LB_BUCKET);
 if(_aiSimCache&&_aiSimCache.endB===endB&&_aiSimCache.we===!!wantEvents&&Date.now()-_aiSimCache.t<12000){
  try{return structuredClone(_aiSimCache.v)}catch(e){return JSON.parse(JSON.stringify(_aiSimCache.v))}}
 const win=7*86400/LB_BUCKET; // 往回模擬7天補算（結算快照與現在金額連貫）
 const perDay=86400/LB_BUCKET,startB=Math.max(endB-win,Math.floor(LB_RESET_TS/1000/LB_BUCKET)),startDay=Math.floor(startB/perDay),endDay=Math.floor(endB/perDay); // 重置後才開始算，全部從$50,000起跑
 const today0=new Date(ts);today0.setHours(0,0,0,0);
 const mon0=mondayOf(new Date(ts)).getTime();const month0=new Date(ts);month0.setDate(1);month0.setHours(0,0,0,0); // 明細用：今日/本週/本月
 const events=[],winEvents=[];
 const out=AI_ACCOUNTS.map(acc=>{
  let bal=acc.base; // 起點跟真人一樣$50,000，沒有偷偷回血、沒有勝率調整
  const games={},recent=[],todayGames={},weekGames={},monthGames={};let todayN=0,weekN=0,monthN=0; // v2.5.8 明細帳本：每遊戲局數/勝敗/淨輸贏
  for(let day=startDay;day<=endDay;day++){
   const _plans=aiDayPlan(acc,day);
   if((day+1)*(86400/LB_BUCKET)>AI_UNLIMITED_FROM) // 無上限加開（開跑前不補算，金額不跳）
    for(const ep of aiExtraPlan(acc,day))if(ep.b>=AI_UNLIMITED_FROM)_plans.push(ep);
   _plans.sort((x,y)=>x.b-y.b||(x.salt||0)-(y.salt||0));
   for(const plan of _plans){const b=plan.b;
    if(b<startB||b>endB)continue;
    let _a=(acc.seed^Math.imul(b,2654435761)^Math.imul(plan.salt||0,97531))|0; // 快速種子：同一時間兩台裝置結果一樣，同桶多局不重複
    const r=()=>{_a=_a+0x6D2B79F5|0;let t=Math.imul(_a^_a>>>15,1|_a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
    const off=Math.floor(r()*LB_BUCKET);
    if(b===endB&&off>(ts/1000-b*LB_BUCKET))continue; // 這局還沒打完
    const _bjFrom=Math.floor(Date.UTC(2026,11,24,12,10,0)/1000); // v2.9.35 21點上線後AI才玩，之前金額不跳
    const _diceFrom=Math.floor(Date.UTC(2026,11,24,13,40,0)/1000); // v2.9.39 骰子上線後AI才玩
    const _beyFrom=Math.floor(Date.UTC(2026,11,24,16,16,0)/1000); // v2.9.45 陀螺上線後AI才玩
    const _gn=b*LB_BUCKET>=_beyFrom?AI_GAMES.length:b*LB_BUCKET>=_diceFrom?AI_GAMES.length-1:b*LB_BUCKET>=_bjFrom?AI_GAMES.length-4:AI_GAMES.length-5;
    const g=plan.slot?AI_GAMES[0]:AI_GAMES[1+Math.floor(r()*(_gn-1))]; // 拉霸至少100局，其餘隨機各桌
    const stake=[100,100,100,500,1000][Math.floor(r()*5)]; // 下注檔位跟真人一樣
    if(bal<=0){const delta=50000-bal;bal=50000; // 沒錢免費補滿，跟真人同一條規則
     if(wantEvents&&ts-(b*LB_BUCKET+off)*1000<3*3600*1000)events.push({t:(b*LB_BUCKET+off)*1000,name:acc.name,txt:'💝 '+acc.name+' 沒錢了，賭城免費補滿',delta});
     continue;}
    let delta=aiFairDelta(r,g,Math.min(stake,bal)); // 真實賠率/結算，不作弊
    if(delta>0&&g[1]!=='拉霸機'&&g[1]!=='小瑪莉')delta=Math.round(delta*rateForGame(g[1])); // v2.9.33 主管倍率，AI同套
    if(delta<0&&-delta>bal)delta=-bal; // 錢包不會變負數，跟真人一樣
    bal+=delta;
    const gt=(b*LB_BUCKET+off)*1000,gg=games[g[1]]||(games[g[1]]={n:0,w:0,l:0,d:0,net:0});
    gg.n++;if(delta>0)gg.w++;else if(delta<0)gg.l++;else gg.d++;gg.net+=delta;
    if(gt>=today0.getTime()){todayN++;const te=todayGames[g[1]]||(todayGames[g[1]]={n:0,net:0});te.n++;te.net+=delta}
    if(gt>=mon0){weekN++;const we=weekGames[g[1]]||(weekGames[g[1]]={n:0,net:0});we.n++;we.net+=delta}
    if(gt>=month0.getTime()){monthN++;const me2=monthGames[g[1]]||(monthGames[g[1]]={n:0,net:0});me2.n++;me2.net+=delta}
    recent.push({t:gt,game:g[1],delta});if(recent.length>6)recent.shift();
    if(wantEvents&&Math.abs(delta)>=300&&ts-(b*LB_BUCKET+off)*1000<2*3600*1000)
     events.push({t:(b*LB_BUCKET+off)*1000,name:acc.name,skin:acc.skin,game:g[1],delta,
      txt:g[0]+' '+acc.name+' 在'+g[1]+(delta>0?'贏了 ':'輸了 ')+fmt(Math.abs(delta))});
    if(wantEvents&&delta>100&&ts-(b*LB_BUCKET+off)*1000<2*3600*1000)
     winEvents.push({t:(b*LB_BUCKET+off)*1000,name:acc.name,skin:acc.skin,game:g[1],delta});
   }
  }
  return {name:acc.name,skin:acc.skin,balance:Math.max(0,Math.round(bal)),ai:true,
   stats:{games,today:todayN,week:weekN,month:monthN,todayGames,weekGames,monthGames,recent:recent.slice().reverse(),since:startB*LB_BUCKET*1000}};
 });
 events.sort((a,b)=>b.t-a.t);
 winEvents.sort((a,b)=>b.t-a.t);
 const result={accounts:out,events:events.slice(0,8),winEvents:winEvents.slice(0,80)};
 try{_aiSimCache={endB,we:!!wantEvents,t:Date.now(),v:structuredClone(result)}}catch(e){}
 return result;
}
function mondayOf(d){const x=new Date(d);x.setHours(0,0,0,0);const day=(x.getDay()+6)%7;x.setDate(x.getDate()-day);return x}
const WEEK_PRIZES=[50000,30000,10000],LAST_PRIZE=88888;
let hostProfilesCache=[];
async function fetchHostProfiles(){
 try{const r=await(await fetch('/api/records')).json();
  if(r&&r.ok&&Array.isArray(r.records)){
   const byId={};
   r.records.filter(e=>e&&e.gameId==='casino-profile'&&typeof e.balance==='number'&&(e.ts||0)>=LB_RESET_TS) // 重置前的舊金額不算
    .forEach(e=>{const k=normName(e.profileName||(e.players&&e.players[0])||'');if(!byId[k]||(e.ts||0)>(byId[k].ts||0))byId[k]=e});
   const _next=Object.values(byId).filter(e=>!e.deleted); // v2.9.4 改名舊名字墓碑不進排行榜
   const _sig=_next.map(e=>(e.profileName||'')+':'+e.balance+':'+(e.ts||0)).sort().join('|');
   if(_sig!==fetchHostProfiles._sig){fetchHostProfiles._sig=_sig;
    if(typeof drawBoardSign==='function')drawBoardSign._cache=null;} // v2.9.3 真人有變，看板預覽馬上重算
   hostProfilesCache=_next;
  }}catch(e){}
 return hostProfilesCache;
}

/* v2.9.0 雲端排行榜同步：固定網址(Render)當主機，App/iPad/朋友網址同一張榜。
   網址可在排行榜下方設定，存本機；用雲端網址開遊戲時自動用該網址。離線就照本機玩，連上自動補傳。 */
let cloudProfilesCache=[],cloudOnline=false,cloudTimer=null;
let cloudTimeOffset=0; // v2.9.30 雲端時間為準算AI，裝置時鐘不同排行榜也一致
function cloudNow(){return Date.now()+cloudTimeOffset}
let cloudAiVsEvents=[];const _repairTried={};
function cloudBase(){
 try{const u=(localStorage.getItem('casinoCloudUrl')||'').trim().replace(/\/+$/,'');
  if(u)return u;}catch(e){}
 if(/^https?:$/.test(location.protocol)&&!/^(127\.|localhost)/.test(location.hostname))return location.origin;
 return '';
}
function setCloudUrl(u){try{localStorage.setItem('casinoCloudUrl',String(u||'').trim().replace(/\/+$/,''))}catch(e){}
 cloudOnline=false;cloudSyncNow(true)}
let _cloudSyncing=false;
async function cloudSyncNow(force){
 if(window.__beyPvpLock)return; // v2.9.46 PvP進行中暫停錢包同步，結算後才恢復
 const base=cloudBase();if(!base||_cloudSyncing)return;
 _cloudSyncing=true;
 try{
  const r=await(await fetch(base+'/api/leaderboard')).json();
  if(!r||!r.ok||!Array.isArray(r.players))throw new Error('bad');
  cloudProfilesCache=r.players.filter(e=>e&&!isBannedName(e.name));cloudOnline=true;
  if(r.serverTime)cloudTimeOffset=r.serverTime-Date.now(); // v2.9.30 AI同一桶
  if(r.payoutRates&&RATE_DEFS.some(d=>r.payoutRates[d[0]]!=null&&normRates(r.payoutRates)[d[0]]!==payoutRates[d[0]])){
   payoutRates=normRates(r.payoutRates);rateDraft=null;savePayoutRates();
   _aiSimCache=null;if(typeof drawBoardSign==='function')drawBoardSign._cache=null} // 主管倍率雲端為準
  if(Array.isArray(r.aiVsEvents))cloudAiVsEvents=r.aiVsEvents;
  repairKnownRealsToCloud(base,r.players); // v2.9.30 本機有別人真紀錄、雲端缺/佔位就補傳修復
  if(typeof sgAutoRestoreAll==='function')sgAutoRestoreAll(); // v2.9.50 全部真人J幣庫存自動恢復
  uploadAiVsEvents(base);
  if(nameConfirmed||force){
   let mine=r.players.find(e=>normName(e.name||'')===normName(curName))||null;
   // v2.9.10 雲端已發充值、本機還沒領：本機真錢包補加；新錢包採雲端金額只記已領
   if(mine&&Array.isArray(mine.credits)&&mine.credits.length){
    const unclaimed=mine.credits.filter(g=>g&&g.id&&!walletCreditIds(wallet).includes(g.id));
    if(unclaimed.length){
     if(hasRealWallet(wallet))applyCreditGrants(unclaimed,true);
     else{wallet.balance=mine.balance;if(mine.skin)wallet.skin=mine.skin;
      if(mine.stats)wallet.stats=mine.stats;wallet.welcomed=true;
      applyCreditGrants(unclaimed,false);markWalletSynced()}}}
   // v2.9.10 已登入 session 重新整理也要領得到：用本場密碼向伺服器核對充值（30秒節流）
   let _pw='';try{_pw=sessionStorage.getItem('casinoPw')||''}catch(e){}
   if(_pw&&Date.now()-(cloudSyncNow._creditCheckAt||0)>30000){
    cloudSyncNow._creditCheckAt=Date.now();
    const ca=await cloudAuth(curName,_pw,{balance:Math.round(wallet.balance),
     skin:wallet.skin||'jj',stats:wallet.stats||null,welcomed:!!wallet.welcomed,
     credits:walletCreditIds(wallet),stockFavs:stockFavs(),stockFavsAt:wallet.stockFavsAt||0,stockPhone:!!wallet.stockPhone,stockPhoneAt:wallet.stockPhoneAt||0});
    if(ca&&ca.ok){
     if(ca.token)markAuthed(curName,ca.token);
     const grants=[...(ca.creditsGranted||[]),...(ca.creditsAlready||[])];
     if(grants.length&&applyCreditGrants(grants,hasRealWallet(wallet))){
      mine=ca.player||mine;
      const e2=cloudProfilesCache.find(x=>normName(x.name||'')===normName(curName));
      if(e2&&ca.player){e2.balance=ca.player.balance;e2.credits=ca.player.credits;e2.ts=ca.player.ts}
      else if(ca.player)cloudProfilesCache.push(ca.player);}}}
   // v2.9.30 雲端已補回到目標、自己還沒領：採雲端金額，不准用佔位金額上傳蓋掉
   const _targetGrant=mine&&Array.isArray(mine.credits)?mine.credits.find(g=>g&&g.target&&!g.admin
     &&!walletCreditIds(wallet).includes(g.id)&&wallet.balance<g.target&&mine.balance>=g.target):null;
   const decision=_targetGrant?'adopt'
     :force&&hasRealWallet(wallet)&&(!mine||isPlaceholderWallet(mine.balance,mine.stats))
     ?'upload':mergeWalletDecision(wallet,mine);
   if(mine&&mine.stockPhone&&!wallet.stockPhone){wallet.stockPhone=true;wallet.stockPhoneAt=mine.stockPhoneAt||Date.now();
    try{localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles))}catch(e){} updateStockPhoneBtn()}
   if(mine&&Array.isArray(mine.stockFavs)&&(mine.stockFavsAt||0)>(wallet.stockFavsAt||0)){
    wallet.stockFavs=mine.stockFavs;wallet.stockFavsAt=mine.stockFavsAt; // 最愛跟著帳號走
    try{localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles))}catch(e){}}
   if(decision==='adopt'&&mine){ // 別台真的較新才帶回來
    wallet.balance=mine.balance;if(mine.skin)wallet.skin=mine.skin;
    if(mine.stats)wallet.stats=mine.stats;
    if(Array.isArray(mine.credits))wallet.credits=[...new Set([...walletCreditIds(wallet),
     ...mine.credits.map(g=>g&&g.id).filter(Boolean)])];
    wallet.welcomed=true;wallet.updatedAt=mine.ts||Date.now();
    markWalletSynced();updateWalletHUD();
   }else if(decision==='upload'){
    const snapAt=wallet.updatedAt||0,snapBal=Math.round(wallet.balance); // v2.9.44 上傳快照
    const upload=async()=>{
     const ts=Math.max(Date.now(),(mine&&mine.ts||0)+1,snapAt);
     const resp=await fetch(base+'/api/profile',{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({name:curName,skin:wallet.skin||'jj',balance:snapBal,
       stats:wallet.stats||null,credits:walletCreditIds(wallet),stockFavs:stockFavs(),stockFavsAt:wallet.stockFavsAt||0,stockPhone:!!wallet.stockPhone,stockPhoneAt:wallet.stockPhoneAt||0,ts,authToken:authToken||undefined})});
     return {resp,ts}};
    let {resp,ts}=await upload();
    if(resp.status===401){ // v2.9.9 token失效/雲端清空重建：用本場密碼重新登入再上傳本機
     let pw='';try{pw=sessionStorage.getItem('casinoPw')||''}catch(e){}
     if(pw){const ca=await cloudAuth(curName,pw,
       {balance:Math.round(wallet.balance),skin:wallet.skin||'jj',stats:wallet.stats||null,welcomed:!!wallet.welcomed,credits:walletCreditIds(wallet),stockFavs:stockFavs(),stockFavsAt:wallet.stockFavsAt||0,stockPhone:!!wallet.stockPhone,stockPhoneAt:wallet.stockPhoneAt||0});
      if(ca&&ca.ok&&ca.token){markAuthed(curName,ca.token);
       applyCreditGrants([...(ca.creditsGranted||[]),...(ca.creditsAlready||[])],hasRealWallet(wallet));
       ({resp,ts}=await upload())}}}
    if(resp.ok){ // v2.9.44 上傳途中又有新結算：不准清待同步、不准把時間倒退，下一輪再傳新金額
     if((wallet.updatedAt||0)<=snapAt){wallet.updatedAt=ts;markWalletSynced()}
     else setTimeout(()=>cloudSyncNow(false),600);
     const e=cloudProfilesCache.find(x=>normName(x.name||'')===normName(curName));
     if(e){e.balance=snapBal;e.skin=wallet.skin||'jj';e.stats=wallet.stats||null;e.credits=(mine&&mine.credits)||e.credits;e.ts=ts}
     else cloudProfilesCache.push({name:curName,skin:wallet.skin||'jj',
       balance:snapBal,stats:wallet.stats||null,credits:(mine&&mine.credits)||[],ts});
    }else{try{const ej=await resp.clone().json().catch(()=>null);
     if(ej&&ej.error==='bey-locked'&&ej.player){ // v2.9.46 陀螺已結算：採雲端金額，不用舊快照蓋
      wallet.balance=ej.player.balance;wallet.updatedAt=ej.player.ts||Date.now();
      markWalletSynced();updateWalletHUD()}}catch(e){}}
    // 上傳失敗：pendingSync 保留，下個5秒週期自動重試，不被排行榜蓋掉
   }
  }
  const _cs=cloudProfilesCache.map(e=>(e.name||'')+':'+e.balance+':'+(e.ts||0)).sort().join('|');
  if(_cs!==cloudSyncNow._sig){cloudSyncNow._sig=_cs;
   if(typeof drawBoardSign==='function')drawBoardSign._cache=null}
 }catch(e){cloudOnline=false}
 _cloudSyncing=false;
}
/* v2.9.30 真人紀錄補傳修復：任一裝置快取(knownReals/主機紀錄/本機profiles)有真紀錄，
   雲端缺人或只剩$50,000佔位，就自動補傳；雲端已有真紀錄伺服器不覆蓋。 */
async function repairKnownRealsToCloud(base,cloudPlayers){
 try{
  if(!nameConfirmed)return;
  const cloudBy={};(cloudPlayers||[]).forEach(e=>cloudBy[normName(e.name||'')]=e);
  const cand={};
  const consider=(name,skin,balance,stats,ts,credits)=>{
   if(!name||typeof balance!=='number'||normName(name)===normName(curName)||isBannedName(name))return;
   if(isPlaceholderWallet(balance,stats))return; // 佔位不修復別人
   const k=normName(name),old=cand[k];
   if(!old||(ts||0)>=(old.ts||0))cand[k]={name,skin:skin||'jj',balance:Math.round(balance),
    stats:stats||null,ts:ts||0,credits:credits||[]}};
  Object.values(knownReals||{}).forEach(e=>e&&consider(e.name,e.skin,e.balance,e.stats,e.ts));
  (hostProfilesCache||[]).forEach(e=>consider(e.profileName||(e.players&&e.players[0]),
   e.skin,e.balance,e.stats,e.ts,e.credits));
  Object.keys(profiles||{}).forEach(k=>{const p=profiles[k];
   if(p)consider(p.name||k,p.skin,p.balance,p.stats,p.updatedAt,walletCreditIds(p))});
  for(const k of Object.keys(cand)){
   const c=cand[k],cloud=cloudBy[k];
   if(cloud&&!isPlaceholderWallet(cloud.balance,cloud.stats))continue; // 雲端真紀錄不動
   if(Date.now()-(_repairTried[k]||0)<30000)continue;_repairTried[k]=Date.now();
   const resp=await fetch(base+'/api/repair-real',{method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:c.name,skin:c.skin,balance:c.balance,stats:c.stats,ts:c.ts,
     credits:c.credits,requester:curName,authToken:authToken||undefined})});
   const j=await resp.json().catch(()=>null);
   if(j&&j.ok&&j.player){const i=cloudProfilesCache.findIndex(e=>normName(e.name||'')===k);
    if(i>=0)cloudProfilesCache[i]=j.player;else cloudProfilesCache.push(j.player);
    if(typeof drawBoardSign==='function')drawBoardSign._cache=null}
  }
 }catch(e){}
}
let _aiVsUploadAt=0;
async function uploadAiVsEvents(base){ // v2.9.30 本機AI對戰事件上傳雲端合併(id去重)
 try{
  if(!nameConfirmed||Date.now()-_aiVsUploadAt<15000)return;_aiVsUploadAt=Date.now();
  const evs=aiVsEventsLoad();if(!evs.length)return;
  const cloudIds=new Set((cloudAiVsEvents||[]).map(e=>e.id));
  const fresh=evs.filter(e=>!cloudIds.has(e.id));if(!fresh.length)return;
  const resp=await fetch(base+'/api/ai-vs',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name:curName,authToken:authToken||undefined,events:fresh.slice(0,500)})});
  const j=await resp.json().catch(()=>null);
  if(j&&j.ok&&Array.isArray(j.aiVsEvents))cloudAiVsEvents=j.aiVsEvents;
 }catch(e){}
}
function cloudStart(){if(cloudTimer)return;cloudSyncNow(false);fetchHostProfiles();
 cloudTimer=setInterval(()=>{cloudSyncNow(false);fetchHostProfiles()},5000)} // 每5秒即時同步排行榜＋iPad真人（看板預覽也要看到玩家2）
setTimeout(cloudStart,800);
window.__cloud={base:cloudBase,set:setCloudUrl,sync:()=>cloudSyncNow(true),get online(){return cloudOnline}};
/* v2.9.14 真人離線不掉榜：本機快取已知真人（最後金額/外觀/紀錄），
   雲端清空或久未同步也合併顯示標「離線」，重新上線自動更新金額 */
let knownReals={};
try{knownReals=JSON.parse(localStorage.getItem('casinoKnownRealsV1')||'{}')||{}}catch(e){knownReals={}}
BANNED_NAMES.forEach(k=>delete knownReals[k]); // v2.9.34 本機快取假帳號清掉
try{localStorage.setItem('casinoKnownRealsV1',JSON.stringify(knownReals))}catch(e){}
let _knownSaveAt=0;
function saveKnownReals(map){
 const now=Date.now();if(now-_knownSaveAt<4000)return;_knownSaveAt=now;
 try{const out={};
  Object.values(map).forEach(p=>{if(p&&p.name)out[normName(p.name)]=
   {name:p.name,skin:p.skin,balance:p.balance,stats:p.stats||null,ts:p.ts||0,
    lastOnline:p.online?now:(knownReals[normName(p.name)]||{}).lastOnline||0}});
  knownReals=out;localStorage.setItem('casinoKnownRealsV1',JSON.stringify(out))}catch(e){}}
function realPlayers(){ // 手機本機名字＋主機上iPad登錄名字，合併去重
 const map={};
 Object.values(knownReals).forEach(e=>{if(!e||!e.name||typeof e.balance!=='number'||isBannedName(e.name))return;
  map[normName(e.name)]={name:e.name,skin:e.skin||'jj',balance:Math.round(e.balance),
   ai:false,ts:e.ts||0,stats:e.stats||null,online:false}});
 hostProfilesCache.forEach(e=>{const n=e.profileName||(e.players&&e.players[0])||'玩家';if(isBannedName(n))return;
  map[normName(n)]={name:n,skin:e.skin||'jj',balance:Math.round(e.balance),ai:false,ts:e.ts||0,stats:e.stats||null}});
 cloudProfilesCache.forEach(e=>{const n=e.name||'玩家';if(isBannedName(n))return;const old=map[normName(n)];
  // v2.9.9 雲端50000佔位不蓋本機/主機真紀錄
  if(old&&isPlaceholderWallet(e.balance,e.stats)&&!isPlaceholderWallet(old.balance,old.stats))return;
  if(!old||(e.ts||0)>=(old.ts||0))map[normName(n)]={name:n,skin:e.skin||'jj',balance:Math.round(e.balance),ai:false,ts:e.ts||0,stats:e.stats||null}});
 Object.keys(profiles).forEach(k=>{const p=profiles[k];if(!p||typeof p.balance!=='number'||isBannedName(p.name||k))return;
  const n=p.name||k,old=map[k];
  if(!old||p.pendingSync||(p.updatedAt||0)>=(old.ts||0)
     ||(isPlaceholderWallet(old.balance,old.stats)&&hasRealWallet(p)))
   map[k]={name:n,skin:p.skin||'jj',balance:Math.round(p.balance),ai:false,ts:p.updatedAt||0,stats:p.stats||null}});
 map[normName(curName)]={name:curName,skin:wallet.skin||'jj',balance:Math.round(wallet.balance),ai:false,ts:Date.now(),me:true,stats:wallet.stats||null,online:true};
 // 在線判定：雲端 presence 心跳名單（自己永遠在線）；不在名單＝離線但保留在榜上
 const onlineNames=new Set((cloudOnlinePlayers||[]).map(e=>normName(e.name||'')));
 Object.values(map).forEach(p=>{p.online=!!p.me||onlineNames.has(normName(p.name))});
 saveKnownReals(map);
 return Object.values(map);
}
let _winCache=null;
function weeklyWinners(){ // 上週結算（本週一00:00當下排名）：前3＋最後一名
 const mon=mondayOf(new Date()),ts=mon.getTime();
 const ck=ts+'|'+wallet.balance+'|'+hostProfilesCache.length+'|'+Object.keys(profiles).length;
 if(_winCache&&_winCache.ck===ck&&Date.now()-_winCache.t<60000)return _winCache.v;
 const ai=aiSimAt(ts-1,false).accounts;
 const all=ai.concat(realPlayers()).sort((a,b)=>b.balance-a.balance);
 if(ts<LB_RESET_TS){ // 重置後第一週：上週不結算，下週一照常
  const v={weekId:mon.toISOString().slice(0,10),monday:mon,top:[],last:null,total:all.length,
   myRank:all.findIndex(p=>p.me)+1,resetWeek:true};
  _winCache={ck,t:Date.now(),v};return v;}
 const top=all.slice(0,3).map((p,i)=>Object.assign({},p,{prize:WEEK_PRIZES[i],rank:i+1}));
 const last=Object.assign({},all[all.length-1],{prize:LAST_PRIZE,rank:all.length,last:true});
 const ranks=all.map((p,i)=>({name:p.name,ai:!!p.ai,rank:i+1,
  prize:i<3?WEEK_PRIZES[i]:(i===all.length-1?LAST_PRIZE:0)}));
 const v={weekId:mon.toISOString().slice(0,10),monday:mon,top,last,total:all.length,ranks,
  myRank:all.findIndex(p=>p.me)+1};
 recordWeeklySnapshot(v); // v2.5.9 名片：週排名/獎金歷史帳本（結算當週記一次）
 _winCache={ck,t:Date.now(),v};return v;
}
/* v2.5.9 名片週排名歷史：每週結算記一次快照（名次+獎金），累積最佳週排名 */
function weeklyHistoryLoad(){try{return JSON.parse(localStorage.getItem('casinoWeeklyHistoryV1')||'{}')||{}}catch(e){return{}}}
function recordWeeklySnapshot(win){
 if(!win||win.resetWeek||!win.ranks)return;
 try{const h=weeklyHistoryLoad();
  if(h[win.weekId])return; // 已記過不重記
  const ranks={};
  win.ranks.forEach(r=>{ranks[r.name+'|'+(r.ai?1:0)]={rank:r.rank,prize:r.prize||0}});
  h[win.weekId]={weekId:win.weekId,total:win.total,ranks};
  const keys=Object.keys(h).sort(); // 只留最近52週
  while(keys.length>52)delete h[keys.shift()];
  localStorage.setItem('casinoWeeklyHistoryV1',JSON.stringify(h));
 }catch(e){}
}
function playerWeeklyInfo(p){ // 最佳週排名＋週獎金歷史（沒有已結算紀錄就用本週目前名次）
 const key=p.name+'|'+(p.ai?1:0),h=weeklyHistoryLoad();
 const rows=Object.values(h).filter(w=>w.ranks&&w.ranks[key])
  .map(w=>({weekId:w.weekId,total:w.total,rank:w.ranks[key].rank,prize:w.ranks[key].prize||0}))
  .sort((a,b)=>b.weekId.localeCompare(a.weekId));
 const settledBest=rows.length?Math.min.apply(null,rows.map(r=>r.rank)):null;
 const prizeTotal=rows.reduce((a,r)=>a+r.prize,0);
 // v2.8.3 週冠軍獎品：結算名次決定框（金/銀/銅，連續兩週冠軍彩色）＋皇冠次數
 const champCount=rows.filter(r=>r.rank===1).length;
 const latestRank=rows.length?rows[0].rank:null;
 const consecChamp=rows.length>=2&&rows[0].rank===1&&rows[1].rank===1
  &&(new Date(rows[0].weekId)-new Date(rows[1].weekId))<=8*86400000;
 // 還沒結算過就先照本週目前前三亮框（週一結算後以結算名次為準）
 const frameRank=latestRank!=null?latestRank:(p.rank<=3?p.rank:null);
 const frameClass=consecChamp?'frame-rainbow':frameRank===1?'frame-gold'
  :frameRank===2?'frame-silver':frameRank===3?'frame-bronze':'';
 return {rows,settledBest,prizeTotal,champCount,latestRank,consecChamp,frameClass,
  best:Math.min(settledBest==null?1e9:settledBest,p.rank||1e9),
  bestIsCurrent:settledBest==null||(p.rank||1e9)<settledBest};
}
/* v2.7.0 真人對戰帳本：進棋/牌桌隨機抓150位AI進來，勝負金額記進他們名片＋排行榜 */
function aiVsLoad(){try{return JSON.parse(localStorage.getItem('casinoAiVsV1')||'{}')||{}}catch(e){return{}}}
function drawAiOpponents(n){const pool=AI_ACCOUNTS.slice();
 for(let i=pool.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
 return pool.slice(0,n).map(a=>({name:a.name,skin:a.skin}))}
window.__drawAiOpponents=drawAiOpponents;
function aiVsEventsLoad(){try{return JSON.parse(localStorage.getItem('casinoAiVsEventsV1')||'[]')||[]}catch(e){return[]}}
function aiVsEventsSave(evs){try{localStorage.setItem('casinoAiVsEventsV1',
 JSON.stringify(evs.slice(-2000)))}catch(e){}}
(function migrateAiVsLegacy(){ // 舊本機聚合帳本轉事件上傳雲端，只做一次，各裝置才一致
 try{if(localStorage.getItem('casinoAiVsMigrated2930')==='1')return;
  const led=aiVsLoad(),evs=aiVsEventsLoad();let dev='';
  try{dev=localStorage.getItem('boardPid')||'dev'}catch(e){dev='dev'}
  Object.keys(led).forEach(name=>{const e=led[name];if(!e||!e.games)return;
   Object.keys(e.games).forEach(game=>{const g=e.games[game];
    if(g&&g.net)evs.push({id:'legacy-'+dev+'-'+name+'-'+game,aiName:name,game,
     delta:Math.round(g.net),won:null,t:Date.now(),n:g.n||0,w:g.w||0,l:g.l||0,d:g.d||0})})});
  aiVsEventsSave(evs);localStorage.setItem('casinoAiVsMigrated2930','1')}catch(e){}})();
function recordAiResults(list){ // [{name,game,delta,won:true/false/null和}]
 if(!list||!list.length)return;
 try{const evs=aiVsEventsLoad();
  list.forEach(r=>{if(!r||!r.name||!AI_NAMES.includes(r.name))return;
   evs.push({id:'aivs-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10),
    aiName:r.name,game:r.game,delta:Math.round(r.delta||0),
    won:r.won===true?true:(r.won===false?false:null),t:Date.now()})});
  aiVsEventsSave(evs);_aiVsUploadAt=0;
  const base=cloudBase();if(base)uploadAiVsEvents(base);}catch(e){}
 try{const led=aiVsLoad(),dk=dayKey(Date.now());
  list.forEach(r=>{if(!r||!r.name||!AI_NAMES.includes(r.name))return;
   const e=led[r.name]||(led[r.name]={delta:0,games:{},days:{},recent:[]});
   const d=Math.round(r.delta||0);e.delta+=d;
   const g=e.games[r.game]||(e.games[r.game]={n:0,w:0,l:0,d:0,net:0});
   g.n++;if(r.won===true)g.w++;else if(r.won===false)g.l++;else g.d++;g.net+=d;
   e.days[dk]=(e.days[dk]||0)+1;
   e.dayGames=e.dayGames||{};const dg=(e.dayGames[dk]=e.dayGames[dk]||{});
   const de=dg[r.game]||(dg[r.game]={n:0,net:0});de.n++;de.net+=d;
   e.recent.unshift({t:Date.now(),game:r.game,delta:d});e.recent=e.recent.slice(0,6)});
  localStorage.setItem('casinoAiVsV1',JSON.stringify(led));
 }catch(e){}}
window.__recordAiResults=recordAiResults;
function mergeAiVs(accounts){ // v2.9.30 照事件合併(本機+雲端去重)，所有裝置AI金額一致
 const mon=dayKey(mondayOf(new Date()).getTime()),today=dayKey(Date.now());
 const byId={};[...aiVsEventsLoad(),...(cloudAiVsEvents||[])].forEach(e=>{
  if(e&&e.id&&e.aiName)byId[e.id]=e});
 const led={};
 Object.values(byId).forEach(e=>{const a=led[e.aiName]||(led[e.aiName]=
   {delta:0,games:{},days:{},dayGames:{},recent:[]});
  const d=Math.round(e.delta||0);a.delta+=d;
  const dk=dayKey(e.t||Date.now());
  const g=a.games[e.game]||(a.games[e.game]={n:0,w:0,l:0,d:0,net:0});
  const n=e.n||1;g.n+=n;g.net+=d;
  if(e.w!=null||e.l!=null||e.d!=null){g.w+=e.w||0;g.l+=e.l||0;g.d+=e.d||0}
  else if(e.won===true)g.w++;else if(e.won===false)g.l++;else g.d++;
  a.days[dk]=(a.days[dk]||0)+n;
  const dg=a.dayGames[dk]||(a.dayGames[dk]={});
  const de=dg[e.game]||(dg[e.game]={n:0,net:0});de.n+=n;de.net+=d;
  a.recent.push({t:e.t||0,game:e.game,delta:d})});
 Object.values(led).forEach(a=>{a.recent.sort((x,y)=>y.t-x.t);a.recent=a.recent.slice(0,6)});
 accounts.forEach(a=>{const e=led[a.name];if(!e)return;
  a.balance=Math.max(0,a.balance+(e.delta||0));
  const st=a.stats;st.games=st.games||{};
  Object.keys(e.games||{}).forEach(g=>{const x=st.games[g]||(st.games[g]={n:0,w:0,l:0,d:0,net:0}),y=e.games[g];
   x.n+=y.n;x.w+=y.w;x.l+=y.l;x.d+=y.d;x.net+=y.net});
  st.todayGames=st.todayGames||{};st.weekGames=st.weekGames||{};
  Object.keys(e.dayGames||{}).forEach(k=>Object.keys(e.dayGames[k]||{}).forEach(g=>{
   const y=e.dayGames[k][g];
   if(k===today){const x=st.todayGames[g]||(st.todayGames[g]={n:0,net:0});x.n+=y.n;x.net+=y.net}
   if(k>=mon){const x=st.weekGames[g]||(st.weekGames[g]={n:0,net:0});x.n+=y.n;x.net+=y.net}}));
  st.today=(st.today||0)+((e.days||{})[today]||0);
  st.week=(st.week||0)+Object.keys(e.days||{}).filter(k=>k>=mon).reduce((s,k)=>s+e.days[k],0);
  st.recent=(e.recent||[]).concat(st.recent||[]).sort((x,y)=>y.t-x.t).slice(0,6)});
 return accounts}
function leaderboardData(){ // 現在排名：AI金額＋上週獎金（已入帳顯示）、真人即時金額
 const now=cloudNow(),sim=aiSimAt(now,true),win=weeklyWinners(); // v2.9.30 雲端時間算AI
 mergeAiVs(sim.accounts); // 真人對戰勝負金額疊進AI帳本
 const prizeByName={};
 win.top.concat(win.last?[win.last]:[]).forEach(p=>{if(p.ai)prizeByName[p.name]=(prizeByName[p.name]||0)+p.prize});
 sim.accounts.forEach(a=>{if(prizeByName[a.name])a.balance+=prizeByName[a.name]});
 const all=sim.accounts.concat(realPlayers()).sort((a,b)=>b.balance-a.balance);
 all.forEach((p,i)=>p.rank=i+1);
 return {all,top10:all.slice(0,10),me:all.find(p=>p.me),events:sim.events,win,
  nextMonday:new Date(win.monday.getTime()+7*24*3600*1000)};
}
function myWeeklyPrize(win){ // 我上週得獎嗎（前3或最後一名）
 const hit=win.top.concat(win.last?[win.last]:[]).find(p=>p.me);
 return hit?hit.prize:0;
}
function weeklyClaimed(weekId){try{return JSON.parse(localStorage.getItem('casinoWeeklyClaimed')||'{}')[weekId+'|'+normName(curName)]||0}catch(e){return 0}}
function claimWeeklyPrize(){
 const win=weeklyWinners(),prize=myWeeklyPrize(win);
 if(!prize||weeklyClaimed(win.weekId))return 0;
 try{const m=JSON.parse(localStorage.getItem('casinoWeeklyClaimed')||'{}');
  m[win.weekId+'|'+normName(curName)]=prize;
  localStorage.setItem('casinoWeeklyClaimed',JSON.stringify(m))}catch(e){}
 wallet.balance+=prize;saveWallet();updateWalletHUD();
 toast('<div class="settleAmt win">+'+fmt(prize)+'</div><div class="settleLabel">🏆 每週結算獎金入帳！</div>'
  +'<div class="settleBal">錢包餘額 '+fmt(wallet.balance)+'</div>',5200);
 if(typeof sfx==='function')sfx('win');
 return prize;
}
let weeklyNoticeShown='';
function checkWeeklyPrizeNotice(){
 try{const win=weeklyWinners(),prize=myWeeklyPrize(win);
  if(prize&&!weeklyClaimed(win.weekId)&&weeklyNoticeShown!==win.weekId+curName){
   weeklyNoticeShown=win.weekId+curName;
   setTimeout(()=>toast('<div class="settleAmt win">🏆 '+fmt(prize)+'</div>'
    +'<div class="settleLabel">每週結算你得獎了！</div>'
    +'<div class="settleFormula">點右上「🏆 排行榜」領獎金</div>',5600),900);
  }}catch(e){}
}
function escHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function skinSprite(id){const k=CHARACTERS.find(c=>c.id===id&&c.ready)||CHARACTERS[0];return k.sprite}
window.__skinSprite=skinSprite;

/* v2.9.4 名片改名：自己名片可改名，別人只能看；錢包/紀錄跟著走，
   舊名字在主機留墓碑、雲端刪舊名，排行榜/看板馬上換新名字不重複 */
function renameSelf(raw){
 const name=String(raw||'').trim().slice(0,12);
 if(!name){toast('<div class="settleLabel">名字不能空白</div>',2200);return false}
 const oldName=curName,oldKey=normName(oldName),newKey=normName(name);
 if(newKey===oldKey){ // 只改大小寫/寫法
  curName=name;wallet.name=name;
  try{localStorage.setItem('casinoLastName',name)}catch(e){}
  const pn0=$('playerName');if(pn0)pn0.value=name;
  saveWallet();updateWalletHUD();
  if(typeof drawBoardSign==='function')drawBoardSign._cache=null;
  return true}
 if(typeof AI_NAMES!=='undefined'&&AI_NAMES.includes(name)){
  toast('<div class="settleLabel">這個名字有 AI 在用了，換一個</div>',2600);return false}
 const taken=profiles[newKey]
  ||hostProfilesCache.some(e=>normName(e.profileName||(e.players&&e.players[0])||'')===newKey)
  ||cloudProfilesCache.some(e=>normName(e.name||'')===newKey);
 if(taken){toast('<div class="settleLabel">「'+escHtml(name)+'」已經有人用了，換一個名字</div>',2800);return false}
 // 錢包搬家：同一份 wallet 換 key，金額/紀錄/角色全跟著
 profiles[newKey]=wallet;delete profiles[oldKey];
 wallet.name=name;curName=name;wallet.updatedAt=Date.now();authedName=name;
 try{sessionStorage.setItem('casinoAuthedName',name)}catch(e){} // 改名密碼跟著走（同一份錢包）
 nameConfirmed=true;walletReady=true;
 try{localStorage.setItem('casinoLastName',name);
     localStorage.setItem('casinoNameConfirmed','1');
     localStorage.setItem('casinoProfilesV1',JSON.stringify(profiles));
     localStorage.setItem('casinoWalletV1',JSON.stringify(wallet));
     // 週獎金領取紀錄跟著改名，不重領
     const cm=JSON.parse(localStorage.getItem('casinoWeeklyClaimed')||'{}');
     Object.keys(cm).forEach(k=>{if(k.endsWith('|'+oldKey)){cm[k.slice(0,-oldKey.length)+newKey]=cm[k];delete cm[k]}});
     localStorage.setItem('casinoWeeklyClaimed',JSON.stringify(cm));
 }catch(e){}
 const pn=$('playerName');if(pn)pn.value=name;
 // 本機快取先清舊名字，排行榜立刻只剩新名字
 hostProfilesCache=hostProfilesCache.filter(e=>normName(e.profileName||(e.players&&e.players[0])||'')!==oldKey);
 cloudProfilesCache=cloudProfilesCache.filter(e=>normName(e.name||'')!==oldKey);
 delete knownReals[oldKey];try{localStorage.setItem('casinoKnownRealsV1',JSON.stringify(knownReals))}catch(e){}
 if(typeof drawBoardSign==='function')drawBoardSign._cache=null;
 // 主機墓碑：舊名字標 deleted，之後抓紀錄不會再冒出來
 try{fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
  body:JSON.stringify({entry:{id:'casino-profile-'+oldKey+'-'+Date.now(),ts:Date.now(),
   gameId:'casino-profile',gameName:'賭城錢包',mode:'改名',players:[oldName],
   profileName:oldName,renamedTo:name,deleted:true,balance:wallet.balance,
   winner:-1,result:'draw',score:'',durationSec:0,moves:0}})}).catch(()=>{})}catch(e){}
 // 雲端：刪舊名＋寫新名
 try{const base=cloudBase();
  if(base)fetch(base+'/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({name,renamedFrom:oldName,skin:wallet.skin||'jj',
    balance:Math.round(wallet.balance),stats:wallet.stats||null,credits:walletCreditIds(wallet),stockFavs:stockFavs(),stockFavsAt:wallet.stockFavsAt||0,stockPhone:!!wallet.stockPhone,stockPhoneAt:wallet.stockPhoneAt||0,ts:wallet.updatedAt,authToken:authToken||undefined})})
   .then(r=>r.json()).then(j=>{if(j&&j.token)markAuthed(name,j.token);cloudSyncNow(false)}).catch(()=>{})}catch(e){}
 saveWallet();updateWalletHUD(); // 新名字快照同步主機＋雲端
 toast('<div class="settleLabel">✏️ 改名成功：'+escHtml(name)+'</div>'
  +'<div class="settleFormula">錢包 '+fmt(wallet.balance)+' 跟著你，排行榜已更新</div>',3600);
 return true;
}
window.__renameSelf=renameSelf;
let boardTimer=null,boardDetailKey=null,boardLastData=null;
/* v2.8.2 名片/排行榜自動刷新保留捲動位置：重繪前存、重繪後還原（依畫面分開記，
   回排行榜也回到剛才位置）；手指按著捲動時先不刷新，不打斷閱讀 */
let boardViewKey=null;const boardScrollMap={};let boardTouching=false;
function boardSaveScroll(el){const sc=el&&el.querySelector('.boardScroll');
 if(sc&&boardViewKey)boardScrollMap[boardViewKey]=sc.scrollTop}
function boardRestoreScroll(el,key){boardViewKey=key;const sc=el.querySelector('.boardScroll');
 if(!sc)return;const top=boardScrollMap[key]||0;sc.scrollTop=top;
 requestAnimationFrame(()=>{if(boardViewKey===key&&sc.isConnected)sc.scrollTop=top})}
async function openLeaderboard(tab){boardTab=tab==='stock'?'stock':'casino';
 boardViewKey=null;for(const k in boardScrollMap)delete boardScrollMap[k];boardDetailKey=null;
 let el=$('boardPanel');
 if(!el){el=document.createElement('div');el.id='boardPanel';document.body.appendChild(el)}
 el.classList.add('on');
 el.innerHTML='<div class="boardCard">'+ledFrameHTML()+'<div class="boardHead"><div class="promptTitle">🏆 排行榜<small>載入中…</small></div>'
  +'<button class="wardCloseX" id="boardCloseX" aria-label="關閉">✕</button></div></div>';
 $('boardCloseX').onclick=closeLeaderboard;
 await fetchHostProfiles(); // iPad登錄名字在主機，開榜先抓最新
 if(boardTab==='stock')renderStockRank(el,true);else renderLeaderboard(el);
 clearInterval(boardTimer);
 if(!el._boardTouchBound){el._boardTouchBound=true;
  el.addEventListener('touchstart',()=>{boardTouching=true},{passive:true});
  el.addEventListener('touchend',()=>{boardTouching=false},{passive:true});
  el.addEventListener('touchcancel',()=>{boardTouching=false},{passive:true})}
 boardTimer=setInterval(()=>{if(!el.classList.contains('on')){clearInterval(boardTimer);return}
  if(boardTouching)return; // 正在捲動看名片，這次先不刷新
  if(document.activeElement&&document.activeElement.id==='renameIn')return; // v2.9.4 打改名時不刷新洗掉
  if(boardTab==='stock')renderStockRank(el);else if(boardDetailKey)renderBoardDetail(el);else renderLeaderboard(el)},5000); // 即時更新（明細開著就更新明細）
}
function closeLeaderboard(){const el=$('boardPanel');if(el)el.classList.remove('on');clearInterval(boardTimer);boardDetailKey=null}
function renderLeaderboard(el){
 boardSaveScroll(el);
 const d=leaderboardData(),win=d.win;
 const ms=d.nextMonday-Date.now(),days=Math.floor(ms/86400000),hrs=Math.floor(ms%86400000/3600000),mins=Math.floor(ms%3600000/60000);
 const medals=['🥇','🥈','🥉'];
 boardLastData=d;
 const crownsOf=p=>{const n=playerWeeklyInfo(p).champCount;
  return n?'<span class="boardCrowns" title="週冠軍 '+n+' 次">'+'👑'.repeat(Math.min(n,8))+(n>8?'×'+n:'')+'</span>':''};
 const rowOf=p=>'<div class="boardRow tap'+(p.me?' me':'')+(p.rank<=3?' top'+p.rank:'')+'" data-board-name="'+escHtml(p.name)+'" data-board-ai="'+(p.ai?1:0)+'">'
  +'<span class="boardRank">'+(medals[p.rank-1]||p.rank)+'</span>'
  +'<span class="boardAvaWrap"><img class="boardAva" src="sprites/'+skinSprite(p.skin)+'.webp?v=305" alt="">'+crownsOf(p)+'</span>'
  +'<span class="boardName">'+escHtml(p.name)+(p.me?'<em class="boardMeTag">你</em>'
   :!p.ai?(p.online?'<em class="boardRealTag">🟢 在線</em>':'<em class="boardRealTag" style="opacity:.55">離線</em>'):'')+'</span>'
  +'<span class="boardAmt">'+fmt(p.balance)+'</span><span class="boardGo">›</span></div>';
 const rows=d.top10.map(rowOf).join('');
 const reals=d.all.filter(p=>!p.ai); // v2.9.2 真人清單：全部真人照總排名列出，前10外也看得到
 const realRows=reals.length?reals.map(rowOf).join('')
  :'<div class="boardFeedRow"><span>還沒有真人玩家</span></div>';
 const realSection='<div class="boardFeed"><b>👥 真人玩家（共 '+reals.length+' 位）</b>'
  +'<div class="boardList" style="margin-top:8px">'+realRows+'</div></div>';
 const meRow='';
 const prize=myWeeklyPrize(win),claimed=weeklyClaimed(win.weekId);
 const winRows=win.resetWeek?'金額已全部重置，本週重新開始，下週一第一次結算'
  :win.top.map((p,i)=>medals[i]+' '+escHtml(p.name)+' '+fmt(p.prize)).join('・')
  +'<br>🐢 最後一名安慰獎：'+escHtml(win.last.name)+' '+fmt(LAST_PRIZE);
 const feed=d.events.length?d.events.map(e=>'<div class="boardFeedRow"><span>'+escHtml(e.txt)+'</span><small>'
  +new Date(e.t).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'})+'</small></div>').join('')
  :'<div class="boardFeedRow"><span>大家正在各桌拚輸贏…</span></div>';
 el.innerHTML='<div class="boardCard">'+ledFrameHTML()+'<div class="boardHead"><div class="promptTitle">🏆 排行榜'
  +'<small>錢最多前 10 名・共 '+d.all.length+' 位玩家（真人＋AI）・點名字看明細</small></div>'
  +'<button class="wardCloseX" id="boardCloseX" aria-label="關閉">✕</button></div>'
  +boardTabsHTML()
  +'<div class="boardScroll"><div class="boardList">'+rows+'</div>'+realSection
  +(prize&&!claimed?'<button class="btn primary sitBtn" id="boardClaim">🎁 領每週結算獎金 '+fmt(prize)+'</button>':'')
  +(prize&&claimed?'<div class="promptNote">✅ 上週結算獎金 '+fmt(claimed)+' 已領取入帳</div>':'')
  +'<div class="boardWeek"><b>📅 每週一 00:00 結算</b>・下次結算倒數 '+(days?days+'天':'')+hrs+'小時'+mins+'分<br>'
  +'🥇$50,000 🥈$30,000 🥉$10,000・🐢最後一名安慰獎 $88,888<br>'
  +(win.resetWeek?winRows:'<b>上週得獎：</b>'+winRows)+'</div>'
  +'<div class="boardFeed"><b>🔥 賭城動態</b>'+feed+'</div>'
  +'<div class="promptNote">AI 跟你同規則：起始同樣 $50,000、全天候一直玩、賭局無上限、同下注檔位、同賠率同結算，不作弊、不加勝率；真人金額照錢包即時排名</div>'
  +'<div class="boardWeek"><b>☁️ 雲端排行榜同步</b> '+(cloudBase()?(cloudOnline?'🟢 已連線':'🟡 連線中/離線（照本機玩，連上自動補傳）'):'未設定（只看本機）')+'<br>'
  +'<input id="cloudUrlIn" placeholder="貼上雲端網址 https://…onrender.com" value="'+escHtml(cloudBase())+'" style="width:100%;min-height:48px;font-size:16px;border-radius:12px;margin:8px 0">'
  +'<button class="btn primary sitBtn" id="cloudUrlSave">儲存雲端網址並同步</button></div>'
  +'</div><div class="wardFoot"><button class="btn primary sitBtn" id="boardClose">關閉</button></div></div>';
 $('boardClose').onclick=closeLeaderboard;$('boardCloseX').onclick=closeLeaderboard;
 bindBoardTabs(el);
 const cb=$('boardClaim');if(cb)cb.onclick=()=>{claimWeeklyPrize();renderLeaderboard(el)};
 const cs=$('cloudUrlSave');if(cs)cs.onclick=()=>{setCloudUrl($('cloudUrlIn').value);setTimeout(()=>renderLeaderboard(el),900)};
 el.querySelectorAll('[data-board-name]').forEach(r=>r.onclick=()=>{
  boardDetailKey=r.dataset.boardName+'|'+r.dataset.boardAi;renderBoardDetail(el)});
 boardRestoreScroll(el,'list');
}

function statsSummary(p){ // 統一 AI 帳本 / 真人記錄成明細資料
 const st=p.stats||{},games=st.games||{};
 let n=0,w=0,l=0,dd=0,net=0;
 Object.values(games).forEach(g=>{n+=g.n||0;w+=g.w||0;l+=g.l||0;dd+=g.d||0;net+=g.net||0});
 let today=st.today,week=st.week;
 if(today==null){ // 真人：照每日局數算
  const days=st.days||{},mon=dayKey(mondayOf(new Date()).getTime());
  today=days[dayKey(Date.now())]||0;
  week=Object.keys(days).filter(k=>k>=mon).reduce((a,k)=>a+days[k],0);
 }
 return {games,n,w,l,d:dd,net,today:today||0,week:week||0,recent:st.recent||[],since:st.since||0};
}
const CROWN_POS={'jj':[49,8],'mage':[45.2,9],'bird':[55.0,18],'swordsman':[50.0,12],'hero-knight':[50.4,10],'hero-mage':[51.2,12],'hero-elf':[49.7,9],'hero-ninja':[54.6,10],'hero-priest':[45.0,11],'hero-berserker':[64.2,10],'hero-alchemist':[41.6,14],'hero-paladin':[58.9,10],'panda-chef':[38.2,8],'fox-girl':[39.7,8],'robot-boy':[51.3,16],'pirate-cat':[58.6,9],'frog-prince':[54.1,8],'bunny-magician':[44.5,10],'penguin-waiter':[38.8,9],'baby-dragon':[54.7,9],'slime-king':[50.2,8],'one-eye':[48.0,10],'skeleton-kid':[48.2,9],'pumpkin-mon':[39.9,12],'ghost-girl':[50.9,9],'mushroom-mon':[48.9,8],'vampire-boy':[50.2,9],'stone-baby':[54.1,9],'pig-nose':[43.6,24],'eye-bat':[50.0,26],'goggles':[53.5,11],'green-lizard':[38.9,22],'mushroom-lady':[50.0,12],'red-ponytail':[61.0,16],'black-mummy':[50.0,9],'armor-soldier':[47.3,14],'giant-frog':[47.2,10],'pelican-pilot':[48.1,11],'shark-man':[50.0,10],'berry-goddess':[61.5,10],'monkey-girl':[49.0,9],'hero-spike':[50.0,8],'hero-horns':[50.0,9],'hero-vfin':[50.0,9],'hero-crest':[51.9,10],'hero-flame':[50.0,11],'hero-dark':[47.1,9],'yellow-mon':[50.0,9],'green-kaiju':[44.2,9],'rock-kaiju':[46.2,9]};
function crownPos(id){return CROWN_POS[id]||[50,2]}
function renderBoardDetail(el){
 boardSaveScroll(el);
 const d=leaderboardData();boardLastData=d;
 const p=d.all.find(x=>(x.name+'|'+(x.ai?1:0))===boardDetailKey)||d.me;
 if(!p){boardDetailKey=null;renderLeaderboard(el);return}
 const sm=statsSummary(p),medals=['🥇','🥈','🥉'];
 const iconOf=g=>(AI_GAMES.find(x=>x[1]===g)||['🎲'])[0];
 const rows=Object.keys(sm.games).filter(g=>sm.games[g].n>0)
  .sort((a,b)=>sm.games[b].n-sm.games[a].n).map(g=>{
   const x=sm.games[g],wr=x.n?Math.round(x.w/x.n*100):0;
   return '<div class="bdRow"><span class="bdGame">'+iconOf(g)+' '+g+'</span>'
    +'<span>'+x.n+'局</span><span>'+x.w+'勝'+x.l+'敗'+(x.d?' '+x.d+'和':'')+'</span>'
    +'<span>勝率'+wr+'%</span>'
    +'<span class="'+(x.net>0?'bdWin':x.net<0?'bdLose':'')+'">'+(x.net>0?'+':x.net<0?'−':'±')+fmt(Math.abs(x.net))+'</span></div>';
  }).join('');
 const recent=sm.recent.length?sm.recent.map(e=>'<div class="boardFeedRow"><span>'+iconOf(e.game)+' '+escHtml(e.game)+' '
   +(e.delta>0?'贏 ':'輸 ')+fmt(Math.abs(e.delta))+'</span><small>'
   +new Date(e.t).toLocaleString('zh-TW',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})+'</small></div>').join('')
  :'<div class="boardFeedRow"><span>還沒有最近紀錄</span></div>';
 const wrAll=sm.n?Math.round(sm.w/sm.n*100):0;
 const wk=playerWeeklyInfo(p); // v2.5.9 名片：最佳週排名＋獎金歷史
 const charName=(CHARACTERS.find(c=>c.id===p.skin)||{}).name||'';
 const wkRows=wk.rows.length?wk.rows.map(r=>'<div class="boardFeedRow"><span>'+r.weekId+' 結算・第 '+r.rank+' 名／共 '+r.total+' 位'
   +(r.prize?'・🏆 獎金 '+fmt(r.prize):'')+'</span><small>'+(r.rank<=3?medals[r.rank-1]:r.rank===r.total?'🐢':'')+'</small></div>').join('')
  :'<div class="boardFeedRow"><span>還沒有已結算的週紀錄，下週一第一次結算後會記在這裡</span></div>';
 el.innerHTML='<div class="boardCard">'+ledFrameHTML()+'<div class="boardHead"><div class="promptTitle">🪪 玩家名片'
  +'<small>'+(p.ai?'AI 帳號・近7天公平模擬帳本':'真人玩家・逐局記錄（本週起，之前的沒記錄）')+'</small></div>'
  +'<button class="wardCloseX" id="boardCloseX" aria-label="關閉">✕</button></div>'
  +'<div class="boardScroll">'
  +'<div class="bdHead"><div class="bdStage '+wk.frameClass+(((wk.frameClass==='frame-gold'||wk.frameClass==='frame-rainbow'))?' hasCrown':'')+'">'
  +'<span class="bdFigure">'
  +((wk.frameClass==='frame-gold'||wk.frameClass==='frame-rainbow')?'<div class="bdCrown" style="left:'+crownPos(p.skin)[0]+'%;top:'+crownPos(p.skin)[1]+'%">👑</div>':'')
  +'<img class="bdFull" src="sprites/'+skinSprite(p.skin)+'.webp?v=305" alt=""></span>'
  +'<div class="bdCharName">'+escHtml(charName)+'</div></div>'
  +'<div class="bdWho"><div class="bdName">'+escHtml(p.name)
  +(p.me?'<em class="boardMeTag">你</em>':!p.ai?'<em class="boardRealTag">真人</em>':'<em class="bdAiTag">AI</em>')+'</div>'
  +'<div class="bdRank">第 '+p.rank+' 名 '+(medals[p.rank-1]||'')+'・共 '+d.all.length+' 位</div>'
  +'<div class="bdBal">'+fmt(p.balance)+'</div></div></div>'
  +(p.me?'<div class="boardWeek"><b>✏️ 改我的名字</b><br>'
    +'<input id="renameIn" maxlength="12" value="'+escHtml(p.name)+'" style="width:100%;min-height:52px;font-size:20px;text-align:center;border-radius:12px;margin:8px 0">'
    +'<button class="btn primary sitBtn" id="renameBtn">改名字（排行榜馬上更新）</button></div>'
    :'<div class="promptNote">👀 這是別人的名片，只能看，不能改</div>')
  +'<div class="bdChips"><span>今日 '+sm.today+' 局</span><span>本週 '+sm.week+' 局</span>'
  +'<span>總 '+sm.n+' 局</span><span>總勝率 '+wrAll+'%</span>'
  +'<span class="'+(sm.net>0?'bdWin':sm.net<0?'bdLose':'')+'">淨 '+(sm.net>0?'+':sm.net<0?'−':'±')+fmt(Math.abs(sm.net))+'</span>'
  +'<span>🏅 最佳週排名 第 '+wk.best+' 名'+(wk.bestIsCurrent?'（本週進行中）':'')+'</span>'
  +'<span>🏆 週獎金累計 '+fmt(wk.prizeTotal)+'</span>'
  +(wk.champCount?'<span>👑 週冠軍 '+wk.champCount+' 次'+(wk.consecChamp?'・連續冠軍彩色框🌈':'')+'</span>':'')
  +'</div>'
  +'<div class="boardFeed"><b>📅 週排名紀錄</b>'+wkRows+'</div>'
  +'<div class="bdTable"><div class="bdRow bdTh"><span class="bdGame">遊戲</span><span>局數</span><span>勝敗</span><span>勝率</span><span>賺賠</span></div>'
  +(rows||'<div class="bdEmpty">還沒有對局紀錄，玩一局就會記在這裡</div>')+'</div>'
  +'<div class="boardFeed"><b>🕐 最近對局</b>'+recent+'</div>'
  +'</div><div class="wardFoot"><button class="btn primary sitBtn" id="boardBack">← 回排行榜</button></div></div>';
 $('boardCloseX').onclick=closeLeaderboard;
 $('boardBack').onclick=()=>{boardDetailKey=null;renderLeaderboard(el)};
 const rnBtn=$('renameBtn');
 if(rnBtn)rnBtn.onclick=()=>{const v=($('renameIn')||{}).value;
  if(renameSelf(v)){boardDetailKey=curName+'|0';renderBoardDetail(el)}}; // v2.9.4 改完名片/排行榜馬上是新名字
 boardRestoreScroll(el,'detail:'+boardDetailKey);
}
function drawBoardSign(ctx,t,time){ // 入口排行榜看板：金框大看板＋前三名即時秀在板上
 const x=t.x-t.w/2,y=t.y-t.h/2;
 spriteShadow(ctx,t.x,t.y+t.h/2+30,t.w+50);
 pxR(ctx,t.x-120,y+t.h-6,26,64,'#5a3a1a');pxR(ctx,t.x+94,y+t.h-6,26,64,'#5a3a1a');
 pxR(ctx,x,y-190,t.w,t.h+196,'#241505');
 ctx.strokeStyle='#ffd76a';ctx.lineWidth=7;ctx.strokeRect(x+4,y-186,t.w-8,t.h+188);
 pxR(ctx,x+12,y-178,t.w-24,52,'#8a5a10');
 ctx.fillStyle='#ffe27a';ctx.font='900 34px sans-serif';ctx.textAlign='center';
 ctx.fillText('🏆 排行榜',t.x,y-140);
 // v2.9.3 看板預覽跟完整排行榜同一份資料：含本機/iPad主機/雲端真人，簽名有變立刻重算
 const _bsig=wallet.balance+'|'+hostProfilesCache.map(e=>(e.profileName||'')+e.balance).join(',')+'|'
  +cloudProfilesCache.map(e=>(e.name||'')+e.balance).join(',')+'|'
  +Object.keys(profiles).map(k=>k+profiles[k].balance).join(',');
 if(!drawBoardSign._cache||drawBoardSign._cache.sig!==_bsig||Date.now()-drawBoardSign._cache.t>4000){
  try{drawBoardSign._cache={t:Date.now(),sig:_bsig,top:leaderboardData().top10.slice(0,3)}}catch(e){drawBoardSign._cache={t:Date.now(),sig:_bsig,top:[]}}}
 const medals=['🥇','🥈','🥉'];
 (drawBoardSign._cache.top||[]).forEach((p,i)=>{
  ctx.fillStyle=i===0?'#ffe27a':'#ffe9b8';ctx.font='900 27px sans-serif';
  ctx.fillText(medals[i]+' '+String(p.name).slice(0,6)+' '+fmt(p.balance),t.x,y-84+i*46);});
 ctx.fillStyle='#d8c39a';ctx.font='700 20px sans-serif';
 ctx.fillText('每週一結算・前10名',t.x,y+62);
 drawLedRect(ctx,x-6,y-196,t.w+12,t.h+208,time); // v2.6.0 LED燈繞圈
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(x-8,y-198,t.w+16,t.h+212)}
}
window.__openLeaderboard=openLeaderboard;
window.__leaderboardData=leaderboardData;

function sitDown(t){
 if(IS_GUEST&&mpHostTable&&mpHostTable.phase!=='idle'&&t.act&&mpHostTable.game===t.act
   &&!mpAmSeated(mpHostTable)){ // 爸爸正在玩這桌：坐下=排隊加入，不自己開一桌
  window.__MP.queueFor(t.act);
  toast('<div class="settleLabel">⏳ 排隊中</div><div class="settleFormula">爸爸這局打完，你就進去一起玩，剩下的位子 AI 補</div>',4200);
  return}
 if(t.kind==='board'){openLeaderboard();return}
 if(t.kind==='wardrobe'){openWardrobe();return}
 if(t.kind==='arena'){openArena();return}
 if(t.kind==='jukebox'){openJukebox();return}
 if(t.kind==='statue'){hideCasino();$('lobby').classList.remove('hidden');
  const b=$('modeOnline');if(b)b.click();return}
 if(t.kind==='cctv'){openOfficeCctv();return}
 if(t.kind==='manager'){openManager();return}
 if(t.id==='stock-npc'){openStockNpc();return}
 if(t.kind==='stock'){openStockPanel();return}
 if(t.kind==='portal'){
  if(t.url){const u=t.url;location.href=u; // v2.9.27 遊戲包進APK本機+雲端同路徑，同一畫面直接進（window.open在WebView會黑屏/not found），左上回賭城
   toast('<div class="settleLabel">🌀 傳送門</div><div class="settleFormula">去玩'+t.name+'了，回賭城錢包不變</div>',3600)}
  else toast('<div class="settleLabel">🔫 JJ雙人突擊</div><div class="settleFormula">即將開放，先把門做好，敬請期待</div>',3600);
  return}
 lastTableId=t.id;
 if(typeof beep==='function')beep(760,.07);
 if(t.kind==='slot'){openSlot();return}
 if(t.kind==='mari'){openMari();return}
 if(t.kind==='blackjack'){openBlackjack();return}
 if(t.kind==='dice'){openDice(t.act);return}
 if(t.kind==='bey'){openBey();return}
 hideCasino();
 if(t.kind==='train'){
  const g=GAMES.find(x=>x.id===trainSel);selectedGame=g;mode='ai';cupMatch=false;
  if(typeof setCasual==='function')setCasual(false);
  openCampaign();return;
 }
 if(t.kind==='chess'){
  const g=GAMES.find(x=>x.id===t.id);selectedGame=g;game=g;mode='ai';cupMatch=false;
  if(typeof setCasual==='function')setCasual(true);
  const st=7; // v2.9.14 休閒桌 AI 約七段水準（挑戰盃/練功段位階梯保留不變）
  startAIGame(st);return;
 }
 if(t.act==='cup'){openCup();return}
 if(t.act==='online'){
  $('lobby').classList.remove('hidden');
  const b=$('modeOnline');if(b)b.click();return;
 }
 if(t.act==='mahjong'){window.__openMahjong();return}
 window.__openPoker(t.act);
}


/* ---------- 音效（合成）＋靜音 ---------- */
function sfx(type){
 try{if(localStorage.getItem('casinoMute')==='1')return}catch(e){}
 const notes={click:[660,.05],lever:[220,.12],reelStop:[180,.09],tease:[880,.2],
  coin:[1320,.09],win:[1046,.14],broadcast:[988,.14],card:[520,.05],tile:[340,.06],piece:[260,.07],chip:[1560,.05]}[type]||[660,.06];
 if(type==='register'){registerSfx();return}
 if(typeof beep==='function'){beep(notes[0],notes[1]);
  if(type==='win'){setTimeout(()=>beep(1318,.14),120);setTimeout(()=>beep(1568,.22),240)}
  if(type==='coin')setTimeout(()=>beep(1760,.09),80);
  if(type==='broadcast'){setTimeout(()=>beep(1318,.16),150);setTimeout(()=>beep(988,.14),330)}}
}
window.__sfx=sfx;
/* v2.8.3 收銀機＋錢幣掉落音效（合成）：叮！抽屜彈開＋錢幣嘩啦啦 */
function registerSfx(){
 try{
  const ctx=beep.ctx||(beep.ctx=new(window.AudioContext||window.webkitAudioContext)());
  if(ctx.state==='suspended')ctx.resume();
  const t0=ctx.currentTime;
  const tone=(f,at,dur,type,vol)=>{const o=ctx.createOscillator(),g=ctx.createGain();
   o.type=type||'sine';o.frequency.value=f;
   g.gain.setValueAtTime(vol||.16,t0+at);
   g.gain.exponentialRampToValueAtTime(.001,t0+at+dur);
   o.connect(g);g.connect(ctx.destination);o.start(t0+at);o.stop(t0+at+dur+.02)};
  // 收銀機鈴聲 cha-ching
  tone(2093,0,.34,'triangle',.20);tone(2637,.02,.30,'triangle',.15);tone(1568,.05,.22,'square',.05);
  // 抽屜彈開 thock（噪音低通）
  const nb=ctx.createBuffer(1,ctx.sampleRate*.14,ctx.sampleRate),nd=nb.getChannelData(0);
  for(let i=0;i<nd.length;i++)nd[i]=(Math.random()*2-1)*(1-i/nd.length);
  const ns=ctx.createBufferSource();ns.buffer=nb;
  const nf=ctx.createBiquadFilter();nf.type='lowpass';nf.frequency.value=900;
  const ng=ctx.createGain();ng.gain.setValueAtTime(.30,t0+.10);
  ng.gain.exponentialRampToValueAtTime(.001,t0+.26);
  ns.connect(nf);nf.connect(ng);ng.connect(ctx.destination);ns.start(t0+.10);
  tone(320,.12,.10,'sine',.18);
  // 錢幣一直掉：高頻金屬小鈴連續灑下
  for(let i=0;i<26;i++){
   const at=.22+i*.055+Math.random()*.05;
   tone(1900+Math.random()*1700,at,.09+Math.random()*.07,'triangle',.075);
   if(i%3===0)tone(2600+Math.random()*1200,at+.018,.06,'sine',.05);
  }
  tone(1318,1.75,.30,'triangle',.13);tone(1760,1.88,.36,'triangle',.11);
 }catch(e){}
}
window.__registerSfx=registerSfx;
(function(){
 const b=document.createElement('button');b.id='muteBtn';
 const upd=()=>{try{b.textContent=localStorage.getItem('casinoMute')==='1'?'🔇':'🔊'}catch(e){b.textContent='🔊'}};
 b.onclick=()=>{try{localStorage.setItem('casinoMute',localStorage.getItem('casinoMute')==='1'?'0':'1')}catch(e){}upd();sfx('click')};
 document.body.appendChild(b);upd();
 let lastSfx=0;
 document.addEventListener('pointerdown',e=>{
  const now=Date.now();if(now-lastSfx<70)return;
  const t=e.target;
  if(t.closest('.pcard,.ucard')){lastSfx=now;sfx('card')}
  else if(t.closest('.mjTile')){lastSfx=now;sfx('tile')}
  else if(t.closest('.cell,.piece')){lastSfx=now;sfx('piece')}
  else if(t.closest('.mariBetBtn,.betBtn')){lastSfx=now;sfx('chip')}
 },true);
})();

/* ---------- 拉霸機 ---------- */
const SLOT_SYMS=[['🍒',29],['🍋',23],['🔔',18],['⭐',14],['BAR',9],['💎',4],['7',3]]; // v2.5.4 倍率提高：對子1倍、三個加碼
function slotDraw(){let total=0;SLOT_SYMS.forEach(s=>total+=s[1]);
 let r=Math.random()*total;
 for(const s of SLOT_SYMS){r-=s[1];if(r<0)return s[0]}return '🍒'}
function slotPayout(reels){ // 回傳倍率（賠付總額 = 下注 × 倍率）v2.5.4：中兩個賠1倍、三7=250倍
 const [a,b,c]=reels;
 let base=0;
 if(a===b&&b===c)base={'7':250,'💎':120,'BAR':80,'⭐':50,'🔔':40,'🍋':25,'🍒':20}[a]||0;
 else if(a===b||b===c||a===c)base=1; // v2.8.0 任意對子（中兩個）改賠1倍（退回下注）
 return Math.round(base*payoutRates.slot*10)/10; // v2.8.5 主管倍率
 return 0;
}
window.__slotPayout=slotPayout;
let slotSpinning=false,slotBet=100,slotTenHTML='';
function openSlot(){
 hideCasino();
 const s=$('slotScreen');s.classList.remove('hidden');
 slotBet=wallet.bet;slotTenHTML='';renderSlot(['🍒','⭐','7'],'拉下把手試手氣！');
}
let slotWinAmt=0;
function renderSlot(reels,msgText){
 const s=$('slotScreen');if(!s)return;
 s.innerHTML='<button class="btn exitBtn" id="slotBack">🚪 回大廳</button><div class="slotCab"><div class="slotMarquee"><span class="mqLights">'+'●'.repeat(11)+'</span>'
  +'<div class="slotTitle">🎰 JJ 拉霸機</div><span class="mqLights">'+'●'.repeat(11)+'</span></div>'
  +'<div class="slotLedRow"><div><small>CREDIT 錢包</small><b>'+wallet.balance+'</b></div>'
  +'<div><small>BET 下注</small><b>'+slotBet+'</b></div>'
  +'<div><small>WIN 贏得</small><b>'+slotWinAmt+'</b></div></div>'
  +'<div class="slotBody"><div class="slotWindow"><div class="slotWinLine"></div><div class="slotReels">'
  +reels.map((r,i)=>'<div class="slotReel" id="reel'+i+'">'
   +(r==='BAR'?'<span class="slotBar">BAR</span>':r==='7'?'<span class="slotSeven">7</span>':r)+'</div>').join('')
  +'</div></div>'
  +'<div class="slotLeverWrap"><div class="slotLever" id="slotLever" title="拉我"><div class="leverTrack"></div><div class="leverArm" id="leverArm"><div class="leverStick"></div><div class="leverBall"></div></div><div class="leverBase"></div></div>'
  +'<small>拉桿</small></div></div>'
  +'<div class="slotMsg" id="slotMsg">'+msgText+'</div>'
  +'<div class="slotPay">'+[['三個7',250],['三鑽石',120],['三BAR',80],['三星',50],['三鈴鐺',40],['三檸檬',25],['三櫻桃',20],['中兩個',1]]
   .map(x=>x[0]+' <b>'+(Math.round(x[1]*payoutRates.slot*10)/10)+'倍</b>').join('・')
   +(payoutRates.slot!==1?'（主管倍率 '+payoutPct('slot')+'）':'')+'</div>'
  +'<div class="betRow" style="max-width:560px;margin:10px auto">'
  +[100,500,1000].map(b=>'<button class="btn betBtn slotBetBtn'+(b===slotBet?' on':'')+'" data-slotbet="'+b+'" '+(wallet.balance<b||slotSpinning?'disabled':'')+'>下注 '+fmt(b)+'</button>').join('')
  +'</div>'
  +'<div class="slotBtnRow"><button class="btn primary slotPullBtn" id="slotPull" '+(slotSpinning?'disabled':'')+'>🕹 拉桿！</button>'
  +'<button class="slotTenBtn" id="slotTen" '+(slotSpinning||wallet.balance<slotBet*10?'disabled':'')+'>🎰 十連抽<br><small>'+fmt(slotBet*10)+'</small></button></div>'
  +slotTenHTML
  +'<div class="coinTray" id="coinTray">🪙 出幣口 🪙</div></div>';
 s.querySelectorAll('[data-slotbet]').forEach(b=>b.onclick=()=>{
  slotBet=+b.dataset.slotbet;wallet.bet=slotBet;saveWallet();sfx('click');renderSlot(reels,msgText)});
 const pull=$('slotPull');if(pull)pull.onclick=()=>{spinSlot()};
 const ten=$('slotTen');if(ten)ten.onclick=()=>{spinSlotTen()};
 const back=$('slotBack');if(back)back.onclick=()=>{if(slotSpinning){toast('<div class="settleLabel">🎰 轉完這一把就回大廳</div>');return}showCasino('slot0')};
 const lev=$('slotLever');
 if(lev){let startY=null,pullPx=0,suppressClick=false;
  // v2.5.4 拉桿修復：球＋桿是同一支 leverArm，繞底部軸心轉動縮短（往下拉的透視），永遠不分離、不飛走
  const arm=lev.querySelector('.leverArm');
  const setPull=(dy,anim)=>{
   arm.style.transition=anim?'transform .55s cubic-bezier(.2,1.9,.35,1)':'none';
   const k=Math.min(1,dy/92);
   arm.style.transform='rotate('+(k*5)+'deg) scaleY('+(1-k*0.42)+')';};
  lev.addEventListener('pointerdown',e=>{if(slotSpinning)return;startY=e.clientY;pullPx=0;
   try{lev.setPointerCapture(e.pointerId)}catch(err){} setPull(0,false);e.preventDefault()});
  lev.addEventListener('pointermove',e=>{if(startY===null)return;
   const raw=Math.max(0,e.clientY-startY);
   pullPx=Math.min(92,raw*0.72); // 阻力感：拉越深越重
   setPull(pullPx,false)});
  const end=e=>{if(startY===null)return;const dy=pullPx;startY=null;pullPx=0;
   setPull(0,true); // 放開整支彈回上方（bounce），不卡住
   if(dy>=52&&!slotSpinning){suppressClick=true;spinSlot()}
   else if(dy>8)suppressClick=true;};
  lev.addEventListener('pointerup',end);lev.addEventListener('pointercancel',end);
  lev.addEventListener('click',()=>{if(suppressClick){suppressClick=false;return}
   if(!slotSpinning)spinSlot()});} // 輕點也拉桿動畫＋轉動
 updateWalletHUD();
}
function pullLever(){const arm=$('leverArm');if(!arm)return;sfx('lever');
 arm.style.transition='transform .16s ease-in';
 arm.style.transform='rotate(5deg) scaleY(.58)'; // 整支繞底部軸心往下拉，球桿不分離
 setTimeout(()=>{if(!document.body.contains(arm))return;
  arm.style.transition='transform .55s cubic-bezier(.2,1.9,.35,1)';
  arm.style.transform='rotate(0deg) scaleY(1)'},210);} // 彈回上方不卡住
function spinSlot(){
 if(slotSpinning)return;
 if(!window.__walletDebit(slotBet)){
  toast('<div class="settleLabel">錢不夠下注 '+fmt(slotBet)+'</div>'
   +'<div class="settleFormula">換小一點的注，或回賭城免費補滿</div>');
  if(wallet.balance<100)window.__walletRefill();
  renderSlot(['🍒','⭐','7'],'錢不夠，換小注或補滿再拉');return;
 }
 slotSpinning=true;slotWinAmt=0;slotTenHTML='';
 const final=[slotDraw(),slotDraw(),slotDraw()];
 const nearMiss=final[0]==='7'&&final[1]==='7'&&final[2]!=='7';
 const spinId='slot-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);
 renderSlot(['❔','❔','❔'],'轉轉轉…');pullLever();
 if(typeof beep==='function'){beep(520,.09);setTimeout(()=>beep(660,.09),160);setTimeout(()=>beep(880,.12),320)}
 const ivs=[0,1,2].map(i=>setInterval(()=>{
  const el=$('reel'+i);if(!el)return;
  const sym=SLOT_SYMS[Math.floor(Math.random()*SLOT_SYMS.length)][0];
  el.innerHTML=sym==='BAR'?'<span class="slotBar">BAR</span>':sym==='7'?'<span class="slotSeven">7</span>':sym;
  el.classList.add('spinning');
 },70));
 [650,1150,nearMiss?2900:1700].forEach((ms,i)=>setTimeout(()=>{
  clearInterval(ivs[i]);
  const el=$('reel'+i);
  if(el){el.classList.remove('spinning');
   el.innerHTML=final[i]==='BAR'?'<span class="slotBar">BAR</span>':final[i]==='7'?'<span class="slotSeven">7</span>':final[i];}
  sfx('reelStop');const rel=$('reel'+i);if(rel){rel.classList.add('reelBounce');setTimeout(()=>rel.classList.remove('reelBounce'),420)}
  if(i===1&&nearMiss){const m=$('slotMsg');if(m)m.textContent='😱 兩個 7！最後一輪慢慢來…';sfx('tease')}
  if(i===2)setTimeout(()=>{
   slotSpinning=false;
   const mult=slotPayout(final),pay=Math.round(slotBet*mult),net=pay-slotBet;slotWinAmt=pay;
   if(final[0]===final[1]&&final[1]===final[2])sfx('register'); // 三個一樣：收銀機＋錢幣掉落
   else if(pay>slotBet)sfx('win');else if(pay>0)sfx('coin');
   // 下注已扣，這裡只入帳賠付，淨額顯示一次（不重複結算）
   if(pay>0){wallet.balance+=pay;saveWallet()}
   if(wallet.balance<=0){wallet.balance=50000;saveWallet();
    toast('<div class="settleAmt lose">−'+fmt(slotBet)+'</div>'
     +'<div class="settleLabel">'+final.join(' ')+' 沒中</div>'
     +'<div class="settleFormula">💝 沒錢了，賭城免費補你 '+fmt(50000)+'</div>');}
   else toast('<div class="settleAmt '+(net>0?'win':net<0?'lose':'draw')+'">'
     +(net>0?'+':net<0?'−':'±')+fmt(Math.abs(net))+'</div>'
     +'<div class="settleLabel">'+final.join(' ')+(mult>0?' 中了 '+mult+' 倍！':' 沒中')+'</div>'
     +'<div class="settleFormula">下注 '+fmt(slotBet)+' × '+mult+' 倍 = 賠付 '+fmt(pay)+'・錢包 '+fmt(wallet.balance)+'</div>');
   if(net>0)coinBurst();
   settledKeys.add(spinId);recordStat('拉霸機',net);
   updateWalletHUD();
   renderSlot(final,mult>0?('🎉 中了 '+mult+' 倍，賠付 '+fmt(pay)+'！'):'沒中，再拉一次？');
  },260);
 },ms));
}

/* v2.8.3 拉霸十連抽：一次扣10注，快速連抽10把，逐把列出結果 */
function spinSlotTen(){
 if(slotSpinning)return;
 const totalBet=slotBet*10;
 if(!window.__walletDebit(totalBet)){
  toast('<div class="settleLabel">錢不夠十連抽 '+fmt(totalBet)+'</div>'
   +'<div class="settleFormula">換小一點的注，或回賭城免費補滿</div>');
  return;
 }
 slotSpinning=true;slotWinAmt=0;
 slotTenHTML='<div class="slotTenList">'+Array.from({length:10},(_,j)=>'<div class="wait">第'+(j+1)+'抽 …</div>').join('')+'</div>';
 const results=[];let totalPay=0;
 renderSlot(['❔','❔','❔'],'🎰 十連抽開始！');pullLever();
 const stepFn=i=>{
  if(i>=10){ // 結算
   slotSpinning=false;slotWinAmt=totalPay;
   if(totalPay>0){wallet.balance+=totalPay;saveWallet()}
   const net=totalPay-totalBet;
   if(wallet.balance<=0){wallet.balance=50000;saveWallet();
    toast('<div class="settleAmt lose">−'+fmt(totalBet)+'</div>'
     +'<div class="settleLabel">十連抽沒中大獎</div>'
     +'<div class="settleFormula">💝 沒錢了，賭城免費補你 '+fmt(50000)+'</div>');}
   else toast('<div class="settleAmt '+(net>0?'win':net<0?'lose':'draw')+'">'
     +(net>0?'+':net<0?'−':'±')+fmt(Math.abs(net))+'</div>'
     +'<div class="settleLabel">🎰 十連抽結算</div>'
     +'<div class="settleFormula">下注 '+fmt(totalBet)+'・賠付 '+fmt(totalPay)+'・錢包 '+fmt(wallet.balance)+'</div>');
   if(net>0)coinBurst();
   updateWalletHUD();
   renderSlot(results[9].reels,'🎰 十連抽完成！賠付 '+fmt(totalPay)+'（淨 '+(net>=0?'+':'−')+fmt(Math.abs(net))+'）');
   return;
  }
  const final=[slotDraw(),slotDraw(),slotDraw()];
  const mult=slotPayout(final),pay=Math.round(slotBet*mult);
  totalPay+=pay;results.push({reels:final,mult,pay});
  recordStat('拉霸機',pay-slotBet);
  const triple=final[0]===final[1]&&final[1]===final[2];
  // v2.8.8 一開始就預留10格（未抽的先放虛線空格），清單高度固定，畫面不再每抽縮小一次
  slotTenHTML='<div class="slotTenList">'+Array.from({length:10},(_,j)=>{
   const r=results[j];
   return r?'<div class="'+(r.mult>=20?'big':'')+'">第'+(j+1)+'抽 '+r.reels.join(' ')
    +(r.mult>0?'・'+r.mult+'倍 +'+fmt(r.pay):'・沒中')+'</div>'
    :'<div class="wait">第'+(j+1)+'抽 …</div>'}).join('')+'</div>';
  renderSlot(final,'🎰 十連抽 第 '+(i+1)+' / 10 抽…目前賠付 '+fmt(totalPay));
  if(triple){sfx('register');coinBurst()}else sfx('reelStop');
  setTimeout(()=>stepFn(i+1),triple?950:520);
 };
 setTimeout(()=>stepFn(0),420);
}
window.__spinSlotTen=spinSlotTen;

/* ---------- 挑戰盃結算（棋類只有盃賽算錢） ---------- */
setInterval(()=>{
 try{
  if(typeof cupMatch==='undefined'||!cupMatch)return;
  if(!game||!state||state.winner===null||state.winner===undefined)return;
  const gs=$('gameScreen');if(!gs||gs.classList.contains('hidden'))return;
  const key='cup-'+((state.meta&&state.meta.id)||(game.id+'-'+Date.now()));
  const B=wallet.bet;
  const amt=state.winner===-1?0:state.winner===0?B:-B;
  settleOnce(key,amt,'挑戰盃下注 '+fmt(B)+'・'+(amt>0?'贏了 +':amt<0?'輸了 −':'和局 ')+fmt(Math.abs(amt)),
   '🏆 挑戰盃結算');
 }catch(e){}
},600);


/* ---------- v2.9.35 21點（Blackjack）：vs莊家AI，照賭城既有原則 ----------
   下注100/500/1000先扣錢包、結算一次入帳；要牌/停牌/雙倍/保險；
   莊家17停（含軟17）、21點賠1.5倍、爆牌判輸、平手退注；
   贏錢照倍率面板（21點 0%–200%）、福利buff與自動廣播走 recordStat 同一套。 */
const BJ_SUITS=['♠','♥','♣','♦'],BJ_RANKS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
let bjShoe=[],bj=null,bjBet=100;
function bjNewShoe(){bjShoe=[];for(let d=0;d<6;d++)for(const su of BJ_SUITS)for(const r of BJ_RANKS)bjShoe.push({r,su});
 for(let i=bjShoe.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bjShoe[i],bjShoe[j]]=[bjShoe[j],bjShoe[i]]}}
function bjDraw(){if(bjShoe.length<52)bjNewShoe();return bjShoe.pop()}
function bjValue(hand){let v=0,aces=0;
 hand.forEach(c=>{if(c.r==='A'){v+=11;aces++}else if('JQK'.includes(c.r))v+=10;else v+=+c.r});
 while(v>21&&aces>0){v-=10;aces--}
 return v}
function bjIsBJ(hand){return hand.length===2&&bjValue(hand)===21}
/* 純結算：回傳淨輸贏（未乘主管倍率）。stake=主注（雙倍後加倍），ins=保險注 */
function bjNetCalc(player,dealer,stake,ins){
 const pBJ=bjIsBJ(player),dBJ=bjIsBJ(dealer),pv=bjValue(player),dv=bjValue(dealer);
 let net=0;
 if(ins>0)net+=dBJ?ins*2:-ins; // 保險賠2倍（淨贏2倍保險注），沒中賠掉保險注
 if(pBJ&&dBJ)net+=0;
 else if(pBJ)net+=stake*1.5;
 else if(dBJ)net-=stake;
 else if(pv>21)net-=stake;
 else if(dv>21)net+=stake;
 else if(pv>dv)net+=stake;
 else if(pv<dv)net-=stake;
 return net}
window.__bjValue=bjValue;window.__bjNetCalc=bjNetCalc;
function bjCardHTML(c,hidden){
 if(hidden)return '<div class="bjCard bjBack">🃏</div>';
 const red=(c.su==='♥'||c.su==='♦');
 return '<div class="bjCard'+(red?' red':'')+'"><b>'+c.r+'</b><span>'+c.su+'</span></div>'}
function openBlackjack(){
 hideCasino();
 const s=$('bjScreen');s.classList.remove('hidden');
 bjBet=[100,500,1000].includes(wallet.bet)?wallet.bet:100;
 bj={phase:'bet',player:[],dealer:[],stake:0,ins:0,msg:'選下注，按發牌！',id:null};
 renderBj();
}
function bjBusy(){return bj&&['insurance','player','dealer'].includes(bj.phase)}
function renderBj(){
 const s=$('bjScreen');if(!s||!bj)return;
 const hideHole=bj.phase==='insurance'||bj.phase==='player';
 const pv=bj.player.length?bjValue(bj.player):0;
 const dv=bj.dealer.length?(hideHole?bjValue([bj.dealer[0]]):bjValue(bj.dealer)):0;
 let btns='';
 if(bj.phase==='bet'||bj.phase==='done'){
  btns='<div class="betRow bjBetRow">'+[100,500,1000].map(b=>
   '<button class="btn betBtn'+(b===bjBet?' on':'')+'" data-bjbet="'+b+'" '+(wallet.balance<b?'disabled':'')+'>下注 '+fmt(b)+'</button>').join('')+'</div>'
   +'<button class="btn primary bjBigBtn" id="bjDeal" '+(wallet.balance<bjBet?'disabled':'')+'>🃏 發牌（'+fmt(bjBet)+'）</button>'
   +(wallet.balance<100?'<button class="btn bjBigBtn" id="bjRefill">💝 免費補滿 '+fmt(50000)+'</button>':'');
 }else if(bj.phase==='insurance'){
  btns='<div class="bjBtnRow"><button class="btn primary bjBigBtn" id="bjInsYes" '+(wallet.balance<bj.stake/2?'disabled':'')+'>🛡 買保險 '+fmt(bj.stake/2)+'</button>'
   +'<button class="btn bjBigBtn" id="bjInsNo">不買保險</button></div>';
 }else if(bj.phase==='player'){
  const canDouble=bj.player.length===2&&wallet.balance>=bj.stake;
  btns='<div class="bjBtnRow"><button class="btn primary bjBigBtn" id="bjHit">➕ 要牌</button>'
   +'<button class="btn bjBigBtn" id="bjStand">✋ 停牌</button>'
   +'<button class="btn bjBigBtn" id="bjDouble" '+(canDouble?'':'disabled')+'>✌️ 雙倍</button></div>';
 }else{
  btns='<div class="bjBtnRow"><button class="btn bjBigBtn" disabled>莊家補牌中…</button></div>';
 }
 s.innerHTML='<button class="btn exitBtn" id="bjBack">🚪 回大廳</button>'
  +'<div class="bjCab"><div class="bjTitle">🃏 21點<small>莊家17停・21點賠1.5倍・倍率 '+payoutPct('blackjack')+'</small></div>'
  +'<div class="bjLed"><div><small>錢包</small><b>'+fmt(wallet.balance)+'</b></div>'
  +'<div><small>本局下注</small><b>'+(bj.stake?fmt(bj.stake+(bj.ins||0)):'—')+'</b></div></div>'
  +'<div class="bjSeat"><div class="bjSeatName">🧑‍💼 莊家'+(bj.dealer.length?'・'+dv+'點'+(hideHole?'（暗牌）':''):'')+'</div>'
  +'<div class="bjHand">'+(bj.dealer.length?bj.dealer.map((c,i)=>bjCardHTML(c,hideHole&&i===1)).join(''):'<div class="bjCard bjEmpty">?</div><div class="bjCard bjEmpty">?</div>')+'</div></div>'
  +'<div class="bjMsg">'+bj.msg+'</div>'
  +'<div class="bjSeat"><div class="bjSeatName">👤 '+escHtml(curName)+(bj.player.length?'・'+pv+'點':'')+(bj.ins?'・保險 '+fmt(bj.ins):'')+'</div>'
  +'<div class="bjHand">'+(bj.player.length?bj.player.map(c=>bjCardHTML(c,false)).join(''):'<div class="bjCard bjEmpty">?</div><div class="bjCard bjEmpty">?</div>')+'</div></div>'
  +btns+'</div>';
 s.querySelectorAll('[data-bjbet]').forEach(b=>b.onclick=()=>{bjBet=+b.dataset.bjbet;wallet.bet=bjBet;saveWallet();sfx('chip');renderBj()});
 const on=(id,fn)=>{const e=$(id);if(e)e.onclick=fn};
 on('bjBack',()=>{if(bjBusy()){toast('<div class="settleLabel">🃏 這局打完再回大廳</div>');return}
  $('bjScreen').classList.add('hidden');showCasino('blackjack')});
 on('bjDeal',bjDeal);on('bjRefill',()=>{window.__walletRefill();renderBj()});
 on('bjInsYes',()=>bjInsurance(true));on('bjInsNo',()=>bjInsurance(false));
 on('bjHit',bjHit);on('bjStand',()=>bjDealerPlay());on('bjDouble',bjDouble);
 updateWalletHUD();
}
function bjDeal(){
 if(bjBusy())return;
 if(!window.__walletDebit(bjBet)){toast('<div class="settleLabel">錢不夠下注 '+fmt(bjBet)+'</div>');renderBj();return}
 sfx('chip');
 bj={phase:'player',player:[bjDraw(),bjDraw()],dealer:[bjDraw(),bjDraw()],
     stake:bjBet,ins:0,msg:'',id:'bj-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)};
 if(bj.dealer[0].r==='A'&&wallet.balance>=bj.stake/2){
  bj.phase='insurance';bj.msg='莊家明牌是 A，要買保險嗎？（莊家21點賠2倍）';renderBj();sfx('card');return}
 bjAfterInsurance();
}
function bjInsurance(buy){
 if(!bj||bj.phase!=='insurance')return;
 if(buy){if(!window.__walletDebit(bj.stake/2)){toast('<div class="settleLabel">錢不夠買保險</div>');return}
  bj.ins=bj.stake/2;sfx('chip')}
 bjAfterInsurance();
}
function bjAfterInsurance(){
 if(bjIsBJ(bj.dealer)||bjIsBJ(bj.player)){bjSettle();return}
 bj.phase='player';bj.msg='你的回合：要牌、停牌，或雙倍只補一張';
 renderBj();sfx('card');
}
function bjHit(){
 if(!bj||bj.phase!=='player')return;
 bj.player.push(bjDraw());sfx('card');
 const v=bjValue(bj.player);
 if(v>21){bjSettle();return}
 if(v===21){bjDealerPlay();return}
 bj.msg=v+'點，再要一張還是停牌？';renderBj();
}
function bjDouble(){
 if(!bj||bj.phase!=='player'||bj.player.length!==2)return;
 if(!window.__walletDebit(bj.stake)){toast('<div class="settleLabel">錢不夠雙倍</div>');return}
 bj.stake*=2;bj.player.push(bjDraw());sfx('chip');
 if(bjValue(bj.player)>21){bjSettle();return}
 bjDealerPlay();
}
function bjDealerPlay(){
 if(!bj||bj.phase==='done')return;
 bj.phase='dealer';bj.msg='莊家翻牌…';renderBj();sfx('card');
 const step=()=>{
  if(!bj||bj.phase!=='dealer')return;
  if(bjValue(bj.dealer)<17){bj.dealer.push(bjDraw());sfx('card');renderBj();setTimeout(step,650)}
  else bjSettle();
 };
 setTimeout(step,650);
}
function bjSettle(){
 if(!bj||bj.phase==='done')return;
 bj.phase='done';
 const pv=bjValue(bj.player),dv=bjValue(bj.dealer);
 const pBJ=bjIsBJ(bj.player),dBJ=bjIsBJ(bj.dealer);
 const netBase=bjNetCalc(bj.player,bj.dealer,bj.stake,bj.ins);
 const rate=payoutRates.blackjack==null?1:payoutRates.blackjack;
 const net=netBase>0?Math.round(netBase*rate):netBase; // 贏錢照倍率面板，輸照舊
 const staked=bj.stake+bj.ins;
 const payout=Math.max(0,staked+net);
 if(payout>0){wallet.balance+=payout;saveWallet()}
 let title;
 if(pBJ&&dBJ)title='雙方21點，平手退注';
 else if(pBJ)title='🎉 21點！賠1.5倍';
 else if(dBJ)title='莊家21點';
 else if(pv>21)title='爆牌了（'+pv+'點）';
 else if(dv>21)title='莊家爆牌（'+dv+'點），你贏了！';
 else if(pv>dv)title='你贏了（'+pv+' > '+dv+'）';
 else if(pv<dv)title='莊家贏（'+dv+' > '+pv+'）';
 else title='平手退注（'+pv+'點）';
 if(bj.ins>0)title+=(dBJ?'・保險賠2倍':'・保險沒中');
 bj.msg=title+'・淨'+(net>0?'贏 +':net<0?'輸 −':'±')+fmt(Math.abs(net));
 if(wallet.balance<=0){wallet.balance=50000;saveWallet();
  bj.msg+='・💝 沒錢了免費補滿 '+fmt(50000)}
 settledKeys.add(bj.id);recordStat('21點',net); // 福利buff＋自動廣播同套，只結算一次
 if(net>0){coinBurst();sfx(pBJ?'register':'win')}else if(net===0)sfx('coin');
 toast('<div class="settleAmt '+(net>0?'win':net<0?'lose':'draw')+'">'
  +(net>0?'+':net<0?'−':'±')+fmt(Math.abs(net))+'</div>'
  +'<div class="settleLabel">🃏 21點・'+title+'</div>'
  +'<div class="settleFormula">下注 '+fmt(staked)+(netBase>0&&rate!==1?'・主管倍率 '+Math.round(rate*100)+'%':'')
  +'・錢包 '+fmt(wallet.balance)+'</div>');
 renderBj();
}
window.__openBlackjack=openBlackjack;

/* ---------- v2.9.39 骰子三台：猜大小／猜點數／豹子，照賭城既有原則 ----------
   三顆骰子真實機率；下注100/500/1000先扣、結算一次；
   贏錢照倍率面板（各台0%–200%）、福利buff與自動廣播走 recordStat 同一套。 */
const DICE_SUM_ODDS={4:65,5:32,6:18,7:12,8:8,9:6,10:6,11:6,12:7,13:8,14:12,15:18,16:32,17:65};
const DICE_META={big:{game:'骰子猜大小',rate:'dicebig',title:'🎲 骰子猜大小',sub:'大11-17・小4-10賠1倍・豹子莊家通吃'},
 sum:{game:'骰子猜點數',rate:'dicesum',title:'🎲 骰子猜點數',sub:'押總點數4-17・越難中賠越高'},
 triple:{game:'骰子豹子',rate:'dicetriple',title:'🎲 骰子豹子',sub:'任意豹子賠32倍・指定豹子賠200倍'}};
/* 純結算倍數：淨贏=下注×倍數，輸=-1 */
function diceNetMult(mode,pick,d){
 const sum=d[0]+d[1]+d[2],triple=d[0]===d[1]&&d[1]===d[2];
 if(mode==='big'){if(triple)return -1;return (pick==='big')===(sum>=11)?1:-1}
 if(mode==='sum')return sum===pick?DICE_SUM_ODDS[pick]:-1;
 if(pick==='any')return triple?32:-1;
 return triple&&d[0]===pick?200:-1}
window.__diceNetMult=diceNetMult;window.__DICE_SUM_ODDS=DICE_SUM_ODDS;
let dice=null,diceBet=100;
function diceFaceHTML(f,rolling){
 const P={1:[[1,1]],2:[[0,0],[2,2]],3:[[0,0],[1,1],[2,2]],4:[[0,0],[2,0],[0,2],[2,2]],
  5:[[0,0],[2,0],[1,1],[0,2],[2,2]],6:[[0,0],[2,0],[0,1],[2,1],[0,2],[2,2]]}[f]||[];
 let cells=P.map(p=>'<i class="on'+(f===1?' red':'')+'" style="left:'+(22+p[0]*28)+'%;top:'+(22+p[1]*28)+'%"></i>').join('');
 return '<div class="diceFace'+(rolling?' rolling':'')+'">'+cells+'</div>'}
function openDice(mode){
 hideCasino();
 $('diceScreen').classList.remove('hidden');
 diceBet=[100,500,1000].includes(wallet.bet)?wallet.bet:100;
 dice={mode,phase:'bet',dice:[6,6,6],pick:mode==='big'?'big':mode==='sum'?10:'any',
  stake:0,msg:'選好押什麼，按擲骰！',id:null};
 renderDice();
}
function dicePickHTML(){
 if(dice.mode==='big')return '<div class="dicePickRow">'
  +[['big','🔴 大','11-17點・賠1倍'],['small','🔵 小','4-10點・賠1倍']].map(o=>
   '<button class="btn dicePick big'+(dice.pick===o[0]?' on':'')+'" data-dicepick="'+o[0]+'">'+o[1]+'<small>'+o[2]+'</small></button>').join('')+'</div>';
 if(dice.mode==='sum'){let h='<div class="dicePickGrid">';
  for(let n=4;n<=17;n++)h+='<button class="btn dicePick'+(dice.pick===n?' on':'')+'" data-dicepick="'+n+'">'+n+'點<small>賠'+DICE_SUM_ODDS[n]+'倍</small></button>';
  return h+'</div>'}
 let h='<div class="dicePickGrid triple">';
 h+='<button class="btn dicePick wide'+(dice.pick==='any'?' on':'')+'" data-dicepick="any">任意豹子<small>三顆一樣・賠32倍</small></button>';
 for(let n=1;n<=6;n++)h+='<button class="btn dicePick'+(dice.pick===n?' on':'')+'" data-dicepick="'+n+'">'+n+n+n+'<small>賠200倍</small></button>';
 return h+'</div>'}
function renderDice(){
 const s=$('diceScreen');if(!s||!dice)return;
 const meta=DICE_META[dice.mode],busy=dice.phase==='rolling';
 const sum=dice.dice[0]+dice.dice[1]+dice.dice[2];
 s.innerHTML='<button class="btn exitBtn" id="diceBack">🚪 回大廳</button>'
  +'<div class="diceCab"><div class="bjTitle">'+meta.title+'<small>'+meta.sub+'・倍率 '+payoutPct(meta.rate)+'</small></div>'
  +'<div class="bjLed"><div><small>錢包</small><b>'+fmt(wallet.balance)+'</b></div>'
  +'<div><small>本局下注</small><b>'+(dice.stake?fmt(dice.stake):'—')+'</b></div></div>'
  +'<div class="diceTray">'+dice.dice.map(f=>diceFaceHTML(f,busy)).join('')+'</div>'
  +'<div class="bjMsg">'+dice.msg+(dice.phase==='done'?'（'+dice.dice.join('+')+'='+sum+'點）':'')+'</div>'
  +dicePickHTML()
  +'<div class="betRow bjBetRow">'+[100,500,1000].map(b=>
   '<button class="btn betBtn'+(b===diceBet?' on':'')+'" data-dicebet="'+b+'" '+(busy||wallet.balance<b?'disabled':'')+'>下注 '+fmt(b)+'</button>').join('')+'</div>'
  +'<button class="btn primary bjBigBtn diceRollBtn" id="diceRoll" '+(busy||wallet.balance<diceBet?'disabled':'')+'>🎲 '+(busy?'擲骰中…':'擲骰（'+fmt(diceBet)+'）')+'</button>'
  +(wallet.balance<100&&!busy?'<button class="btn bjBigBtn" id="diceRefill">💝 免費補滿 '+fmt(50000)+'</button>':'')
  +'</div>';
 s.querySelectorAll('[data-dicebet]').forEach(b=>b.onclick=()=>{diceBet=+b.dataset.dicebet;wallet.bet=diceBet;saveWallet();sfx('chip');renderDice()});
 s.querySelectorAll('[data-dicepick]').forEach(b=>b.onclick=()=>{if(busy)return;
  const v=b.dataset.dicepick;dice.pick=/^\d+$/.test(v)?+v:v;sfx('chip');renderDice()});
 const on=(id,fn)=>{const e=$(id);if(e)e.onclick=fn};
 on('diceBack',()=>{if(dice.phase==='rolling'){toast('<div class="settleLabel">🎲 這局擲完再回大廳</div>');return}
  $('diceScreen').classList.add('hidden');showCasino('dice-'+dice.mode)});
 on('diceRoll',diceRoll);on('diceRefill',()=>{window.__walletRefill();renderDice()});
 updateWalletHUD();
}
function diceRoll(){
 if(!dice||dice.phase==='rolling')return;
 if(!window.__walletDebit(diceBet)){toast('<div class="settleLabel">錢不夠下注 '+fmt(diceBet)+'</div>');renderDice();return}
 sfx('chip');
 dice.phase='rolling';dice.stake=diceBet;
 dice.id='dice-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);
 dice.msg='骰子滾動中…';renderDice();
 const final=[1+Math.floor(Math.random()*6),1+Math.floor(Math.random()*6),1+Math.floor(Math.random()*6)];
 let ticks=0;
 const iv=setInterval(()=>{
  if(!dice||dice.phase!=='rolling'){clearInterval(iv);return}
  dice.dice=[1+Math.floor(Math.random()*6),1+Math.floor(Math.random()*6),1+Math.floor(Math.random()*6)];
  sfx('card');renderDice();
  if(++ticks>=7){clearInterval(iv);dice.dice=final;diceSettle()}
 },110);
}
function diceSettle(){
 if(!dice||dice.phase!=='rolling')return;
 dice.phase='done';
 const meta=DICE_META[dice.mode],d=dice.dice,sum=d[0]+d[1]+d[2];
 const triple=d[0]===d[1]&&d[1]===d[2];
 const mult=diceNetMult(dice.mode,dice.pick,d);
 const netBase=Math.round(dice.stake*mult);
 const rate=payoutRates[meta.rate]==null?1:payoutRates[meta.rate];
 const net=netBase>0?Math.round(netBase*rate):netBase;
 const payout=Math.max(0,dice.stake+net);
 if(payout>0){wallet.balance+=payout;saveWallet()}
 let title;
 if(dice.mode==='big')title=triple?'豹子 '+d[0]+d[0]+d[0]+'，莊家通吃':(sum>=11?'開大（'+sum+'點）':'開小（'+sum+'點）')+(mult>0?'，你贏了！':'');
 else if(dice.mode==='sum')title=mult>0?'🎉 猜中 '+sum+' 點，賠'+DICE_SUM_ODDS[sum]+'倍！':'開 '+sum+' 點，沒猜中';
 else title=triple?'🎉 豹子 '+d[0]+d[0]+d[0]+(mult>0?'，賠'+mult+'倍！':'，不是你押的'):'不是豹子';
 dice.msg=title+'・淨'+(net>0?'贏 +':net<0?'輸 −':'±')+fmt(Math.abs(net));
 if(wallet.balance<=0){wallet.balance=50000;saveWallet();
  dice.msg+='・💝 沒錢了免費補滿 '+fmt(50000)}
 settledKeys.add(dice.id);recordStat(meta.game,net);
 if(net>0){coinBurst();sfx(mult>=32?'register':'win')}
 toast('<div class="settleAmt '+(net>0?'win':net<0?'lose':'draw')+'">'
  +(net>0?'+':net<0?'−':'±')+fmt(Math.abs(net))+'</div>'
  +'<div class="settleLabel">🎲 '+meta.game+'・'+title+'</div>'
  +'<div class="settleFormula">下注 '+fmt(dice.stake)+(netBase>0&&rate!==1?'・主管倍率 '+Math.round(rate*100)+'%':'')
  +'・錢包 '+fmt(wallet.balance)+'</div>');
 renderDice();
}
window.__openDice=openDice;

/* ---------- v2.9.45 戰鬥陀螺X下注對戰 ----------
   真實BX系列名稱與類型配置（刃/棘輪/軸心照真實規格，圖形原創繪製不抄官方圖）：
   攻擊型爆發高持久低、防禦型穩、持久型轉最久、平衡型平均。
   固定下注5萬：贏+5萬、輸-5萬，擊飛/爆裂/停轉都一樣，不加倍。
   倍率面板陀螺0%–200%照舊套贏錢；福利buff與自動廣播走 recordStat 同一套。 */
/*BEYSIM START*/
/* 真實名稱清單：[名稱,編號,系列,版本,類型,棘輪,軸心,顏色,刃齒]
   日版=BX/UX/CX原名（台版中文名），美版=Hasbro英文名，亞版=亞洲限定/聯名。
   屬性照類型真實特性＋個體差異（名稱雜湊微調），軸心照真實規格。 */
const BEY_RAW=[
 // BX 日版
 ['蒼龍神劍','BX-01','BX','日版','攻擊型','3-60','平頭軸 F','#e23b3b',3],
 ['惡魔紅鐮','BX-02','BX','日版','平衡型','4-60','錐形軸 T','#3a3a4a',4],
 ['魔導幻箭','BX-03','BX','日版','持久型','4-80','圓球軸 B','#7a4ae2',4],
 ['騎士重盾','BX-04','BX','日版','防禦型','3-80','針軸 N','#2e9be6',6],
 ['騎士長槍','BX-13','BX','日版','防禦型','4-80','高針軸 HN','#5a7ac8',5],
 ['雄獅獵爪','BX-15','BX','日版','防禦型','5-60','尖點軸 P','#f2b705',5],
 ['王蛇鞭尾','BX-16','BX','日版','持久型','5-70','圓珠軸 O','#37a85a',4],
 ['戰犀號角','BX-19','BX','日版','防禦型','3-80','尖刺軸 S','#8a8a9a',4],
 ['蒼龍利刃','BX-20','BX','日版','攻擊型','4-60','突進軸 R','#e86a2a',4],
 ['惡魔鎖鏈','BX-21','BX','日版','平衡型','5-60','高錐軸 HT','#5a2a6e',5],
 ['鳳凰飛翼','BX-23','BX','日版','攻擊型','9-60','齒輪平頭軸 GF','#e23b3b',9],
 ['獨角刺心','BX-26','BX','日版','平衡型','5-60','齒輪尖點軸 GP','#b8c8e8',5],
 ['鮫鯊鋒鰭','BX-14','BX','日版','攻擊型','3-60','低平頭軸 LF','#2e6ea8',3],
 ['翼龍神翼','BX-24','BX','日版','持久型','5-80','齒輪圓球軸 GB','#37c8a8',5],
 ['暴龍咆哮','BX-27','BX','日版','攻擊型','4-60','平頭軸 F','#a83a22',4],
 ['蒼穹龍神','BX-28','BX','日版','攻擊型','2-60','旋風軸 C','#2456d6',2],
 ['蒼穹龍騎士','BX-34','BX','日版','攻擊型','9-60','突進軸 R','#1a2a6e',9],
 ['黑殼堅甲','BX-35','BX','日版','防禦型','4-60','圓點軸 D','#2a2a32',6],
 ['巨鯨怒濤','BX-36','BX','日版','平衡型','5-80','圓珠軸 O','#2e9be6',5],
 ['武士魂斬','BX-45','BX','日版','攻擊型','2-70','左旋軸 L','#c0272d',2],
 ['三角強襲','BX-44','BX','日版','攻擊型','9-60','平頭軸 F','#e8a020',3],
 ['蒼龍突擊','BX-49','BX','日版','攻擊型','4-50','自由平頭軸 FF','#e23b3b',4],
 ['輝耀龍騎士','BX-52','BX','日版','攻擊型','6-60','左旋風軸 LC','#ffd76a',6],
 ['凱旋極神','BX-54','BX','日版','平衡型','0-70','低尖點軸 LP','#e8e8f4',8],
 ['猛虎利爪','BX-30','BX','日版','攻擊型','3-60','平頭軸 F','#e88a2a',3],
 ['巨熊撕抓','BX-31','BX','日版','防禦型','5-60','針軸 N','#7a4a2a',5],
 ['天馬九尾','BX-39','BX','日版','持久型','3-85','楔形軸 W','#f4f4ff',4],
 ['緋紅迦樓羅','BX-38','BX','日版','平衡型','4-70','變換尖點軸 TP','#c0274a',4],
 // UX 日版
 ['蒼龍爆刃','UX-01','UX','日版','攻擊型','1-60','加速軸 A','#e23b3b',3],
 ['惡魔戰鎚','UX-02','UX','日版','平衡型','3-70','六角軸 H','#4a2a3a',4],
 ['魔導神杖','UX-03','UX','日版','持久型','5-70','圓盤圓球軸 DB','#6e3ae2',5],
 ['忍者闇影','UX-05','UX','日版','攻擊型','1-80','金屬針軸 MN','#2a3a2a',3],
 ['雄獅巔峰','UX-06','UX','日版','防禦型','5-60','齒輪針軸 GN','#f2b705',6],
 ['霜輝銀狼','UX-08','UX','日版','持久型','3-80','自由圓球軸 FB','#b8d8f4',4],
 ['武士星劍','UX-09','UX','日版','攻擊型','5-60','踢擊軸 K','#8a2a4a',5],
 ['衝擊龍神','UX-11','UX','日版','攻擊型','9-60','左突進軸 LR','#2456d6',9],
 ['魔像奇岩','UX-13','UX','日版','防禦型','1-60','下針軸 UN','#6e6e7a',6],
 ['天蠍長矛','UX-14','UX','日版','平衡型','0-70','Zap軸 Z','#7a3ae2',4],
 ['鮫鯊狂鱗','UX-15','UX','日版','攻擊型','4-50','上平頭軸 UF','#2e6ea8',2],
 ['時鐘幻象','UX-16','UX','日版','持久型','4-55','尖刺軸 S','#c8a83a',4],
 ['隕星龍騎士','UX-17','UX','日版','攻擊型','3-70','跳躍軸 J','#3a2a8a',3],
 ['子彈獅鷲','UX-19','UX','日版','平衡型','-','渦輪軸 Tr','#e8a020',4],
 ['榮耀武神','UX-20','UX','日版','攻擊型','9-60','低平頭軸 LF','#ffd76a',5],
 ['惡魔幽冥','UX-21','UX','日版','平衡型','-','Zap軸 Z','#2a1a3a',4],
 ['消逝路西法','UX-22','UX','日版','平衡型','-','變換軸 T','#1a1a2a',6],
 ['鬼圈幻影','UX-12','UX','日版','持久型','4-60','六角軸 H','#9ad8c8',6],
 ['忍者刺刀','UX-10','UX','日版','攻擊型','4-60','低平頭軸 LF','#3a6e4a',3],
 // CX 日版
 ['蒼龍勇氣','CX-01','CX','日版','攻擊型','S6-60','加速軸 V','#e23b3b',3],
 ['魔導至尊','CX-02','CX','日版','持久型','R4-55','低圓珠軸 LO','#6e3ae2',4],
 ['英仙幽冥','CX-03','CX','日版','防禦型','B6-80','楔形軸 W','#3a3a5a',6],
 ['地獄死神','CX-05','CX','日版','平衡型','T4-70','踢擊軸 K','#2a2a32',4],
 ['天馬爆發','CX-07','CX','日版','攻擊型','A-','變換突進軸 ATr','#f4f4ff',4],
 ['太陽勇氣','CX-09','CX','日版','平衡型','C9-70','變換尖點軸 TP','#ffd76a',5],
 ['月蝕幻影','CX-09','CX','日版','平衡型','D5-70','變換踢擊軸 TK','#5a5a8a',5],
 ['帝王威能','CX-11','CX','日版','平衡型','H-','操作軸 Op','#c8a83a',8],
 ['夜幕堡壘','CX-12','CX','日版','防禦型','GV8-70','下針軸 UN','#2a2a4a',8],
 ['鳳凰武力','CX-20','CX','日版','平衡型','M-65','金屬錐軸 MT','#c0272d',5],
 ['腕龍鞭打','CX-18','CX','日版','持久型','W-','NR軸','#37a85a',4],
 ['鱷魚裂甲','CX-19','CX','日版','攻擊型','-','Q軸','#3a7a3a',4],
 ['海妖纏繞','CX-06','CX','日版','持久型','-','圓珠軸 O','#2e8aa8',5],
 ['地獄犬烈焰','CX-08','CX','日版','攻擊型','-','平頭軸 F','#a83a22',3],
 ['狐狸毛刷','CX-10','CX','日版','持久型','M3-85','楔形軸 W','#e88a4a',4],
 // 美版 Hasbro
 ['Sword Dran 蒼龍神劍','BX-01','BX','美版','攻擊型','3-60','Flat F','#e23b3b',3],
 ['Scythe Incendio 惡魔紅鐮','BX-02','BX','美版','平衡型','4-60','Taper T','#3a3a4a',4],
 ['Arrow Wizard 魔導幻箭','BX-03','BX','美版','持久型','4-80','Ball B','#7a4ae2',4],
 ['Shield Knight 騎士重盾','BX-04','BX','美版','防禦型','3-80','Needle N','#2e9be6',6],
 ['Soar Phoenix 鳳凰飛翼','BX-23','BX','美版','攻擊型','9-60','Gear Flat GF','#e23b3b',9],
 ['Keel Shark 鮫鯊鋒鰭','BX-14','BX','美版','攻擊型','3-60','Low Flat LF','#2e6ea8',3],
 ['Buster Dran 蒼龍爆刃','UX-01','UX','美版','攻擊型','1-60','Accel A','#e23b3b',3],
 ['Wand Wizard 魔導神杖','UX-03','UX','美版','持久型','5-70','Disc Ball DB','#6e3ae2',5],
 ['Hammer Incendio 惡魔戰鎚','UX-02','UX','美版','平衡型','3-70','Hexa H','#4a2a3a',4],
 ['Lance Knight 騎士長槍','BX-13','BX','美版','防禦型','4-80','High Needle HN','#5a7ac8',5],
 ['Sting Unicorn 獨角刺心','BX-26','BX','美版','平衡型','5-60','Gear Point GP','#b8c8e8',5],
 ['Gale Wyvern 翼龍神翼','BX-24','BX','美版','持久型','5-80','Gear Ball GB','#37c8a8',5],
 ['Beat Tyranno 暴龍咆哮','BX-27','BX','美版','攻擊型','4-60','Flat F','#a83a22',4],
 ['Dagger Dran 蒼龍利刃','BX-20','BX','美版','攻擊型','4-60','Rush R','#e86a2a',4],
 ['Tail Viper 王蛇鞭尾','BX-16','BX','美版','持久型','5-70','Orb O','#37a85a',4],
 ['Obsidian Shell 黑殼堅甲','BX-35','BX','美版','防禦型','4-60','Dot D','#2a2a32',6],
 ['Savage Bear 巨熊撕抓','BX-31','BX','美版','防禦型','5-60','Needle N','#7a4a2a',5],
 ['Tide Whale 巨鯨怒濤','BX-36','BX','美版','平衡型','5-80','Orb O','#2e9be6',5],
 ['Rock Golem 魔像奇岩','UX-13','UX','美版','防禦型','1-60','Under Needle UN','#6e6e7a',6],
 ['Spear Scorpio 天蠍長矛','UX-14','UX','美版','平衡型','0-70','Zap Z','#7a3ae2',4],
 ['Circle Ghost 鬼圈幻影','UX-12','UX','美版','持久型','4-60','Hexa H','#9ad8c8',6],
 ['Claw Leon 雄獅獵爪','BX-15','BX','美版','防禦型','5-60','Point P','#f2b705',5],
 ['美國隊長 Captain America','BXA-03','BX','美版','防禦型','-','針軸 N','#2456d6',5],
 ['鋼鐵人 Iron Man','BXG-29','BX','美版','平衡型','-','錐形軸 T','#c0272d',4],
 ['終極蜘蛛人 Spider-Man','BXA-04','BX','美版','平衡型','-','尖點軸 P','#e23b3b',4],
 ['綠惡魔 Green Goblin','BXA-04','BX','美版','攻擊型','-','平頭軸 F','#37a85a',3],
 ['紅浩克 Red Hulk','BXA-03','BX','美版','攻擊型','-','平頭軸 F','#a81a1a',4],
 ['薩諾斯 Thanos','BXG-29','BX','美版','平衡型','-','錐形軸 T','#7a3ae2',5],
 ['侏羅紀暴龍 T-Rex','BXG-40','BX','美版','攻擊型','-','平頭軸 F','#7a5a2a',3],
 ['滄龍 Mosasaurus','BXG-40','BX','美版','持久型','-','圓球軸 B','#2e6ea8',4],
 // 亞版限定/聯名
 ['暴風天馬','BX-00','BX','亞版','攻擊型','3-70','RA軸','#f4f4ff',4],
 ['猛獁獠牙','BX-00','BX','亞版','平衡型','-','尖點軸 P','#c8b89a',4],
 ['巨鱷碾碎','BX-00','BX','亞版','攻擊型','-','平頭軸 F','#3a7a3a',4],
 ['神力聖劍','BXG-13','BX','亞版','攻擊型','3-60','齒輪平頭軸 GF','#ffd76a',3],
 ['巨岩雄獅','BXG-20','BX','亞版','防禦型','6-80','齒輪針軸 GN','#a87a3a',6],
 ['暴風巨神','BXG-21','BX','亞版','平衡型','2-70','融合軸 M','#8a8a9a',4],
 ['暴風龍騎士','BXG-22','BX','亞版','攻擊型','4-60','RA軸','#2456d6',4],
 ['雷霆天龍','BXG-07','BX','亞版','攻擊型','1-60','平頭軸 F','#e8d83a',3],
 ['堅甲戰龜','BX-00','BX','亞版','防禦型','7-60','圓點軸 D','#37a86e',7],
 ['金剛王','BXG-37','BX','亞版','平衡型','-','錐形軸 T','#5a4a3a',4],
 ['天王星','BXG-37','BX','亞版','持久型','-','圓球軸 B','#2e8aa8',4],
 ['歐比王肯諾比','BXA-05','BX','亞版','平衡型','-','錐形軸 T','#c8b89a',4],
 ['葛里維斯將軍','BXA-05','BX','亞版','攻擊型','-','平頭軸 F','#9a9aa8',4],
];
const BEY_TYPE_STATS={'攻擊型':[94,54,46],'防禦型':[54,94,64],'持久型':[48,66,96],'平衡型':[76,74,74]};
const BEY_CONFIGS=BEY_RAW.map((r,i)=>{
 let h=0;for(const ch of r[0])h=(h*31+ch.charCodeAt(0))%997;
 const base=BEY_TYPE_STATS[r[4]],v=n=>Math.max(35,Math.min(99,n+((h>>((n%3)*3))%9)-4));
 return {id:'bey-'+i,name:r[0],code:r[1],series:r[2],region:r[3],type:r[4],
  blade:r[0]+'刃',ratchet:r[5],bit:r[6],atk:v(base[0]),def:v(base[1]),sta:v(base[2]),
  color:r[7],color2:'#ffd76a',teeth:r[8],
  desc:r[4]==='攻擊型'?'爆發高、持久低':r[4]==='防禦型'?'守中央最穩':r[4]==='持久型'?'轉最久':'攻防持久平均'};});
/* v2.9.47 自由組裝：固鎖(棘輪 Ratchet)＋軸心(Bit)真實型號，可拆開分裝。
   固鎖：突起數=爆裂抗性/重量，高度50/55低=攻擊、60標準、70/80/85高=持久防禦。
   軸心照真實特性：F平頭攻擊移動/N針防禦/O圓珠持久/B圓球持久/DB圓盤圓球持久/GF齒輪平頭極限加速。 */
const BEY_RATCHET_CODES=['0-70','0-80','1-60','1-70','1-80','2-60','2-70','2-80','3-50','3-60','3-70','3-80','3-85','4-50','4-55','4-60','4-70','4-80','5-60','5-70','5-80','6-60','6-80','7-60','7-70','7-80','9-60','9-70','9-80','M-65','M-85','S6-60','R4-55','B6-80','T4-70','C9-70','D5-70','GV8-70','M3-85'];
function beyRatchetInfo(code){
 if(code==='M-65')return{code,atk:6,def:8,sta:2,burst:10,weight:9,desc:'金屬固鎖・重・爆裂抗性高'};
 if(code==='M-85')return{code,atk:2,def:10,sta:8,burst:12,weight:10,desc:'金屬固鎖・高・防禦持久'};
 const m=String(code||'').match(/(\d+)-(\d+)$/);
 if(!m)return{code:'4-60',atk:0,def:0,sta:0,burst:0,weight:5,desc:'標準固鎖'};
 const n=+m[1],h=+m[2];
 const burstByN={0:4,1:-12,2:-7,3:-3,4:0,5:3,6:6,7:8,8:10,9:13};
 return{code,atk:Math.round((60-h)*0.28+(n<=3?4:n>=7?-3:0)),
  def:Math.round((h-60)*0.16+(n>=5?4:n<=2?-3:0)),
  sta:Math.round((h-60)*0.30+(n>=5?2:0)),
  burst:burstByN[n]!=null?burstByN[n]:0,
  weight:Math.max(2,Math.min(10,Math.round(n*0.7+(h-50)/12))),
  desc:(h<=55?'低重心・攻擊':h>=80?'高・持久防禦':h===70?'中高・平衡':'標準高度')+'・突起'+n+(n>=7?'・爆裂抗性高':n<=2?'・爆裂抗性低':'')};
}
const BEY_RATCHETS=BEY_RATCHET_CODES.map(beyRatchetInfo);
/* 軸心：[代號,中文名,攻,防,持,爆裂抗性,走位,說明] */
const BEY_BITS=[
 ['F','平頭軸',14,-6,-10,-4,'flat','全速移動攻擊'],['LF','低平頭軸',15,-5,-9,-2,'flat','低重心攻擊'],
 ['UF','上平頭軸',13,-4,-8,-2,'flat','高位平頭攻擊'],['FF','自由平頭軸',13,-3,-6,0,'flat','自由旋轉平頭'],
 ['GF','齒輪平頭軸',16,-6,-11,-3,'gear','齒輪軌道極限加速'],['R','突進軸',12,-4,-7,-2,'flat','連續突進'],
 ['LR','左突進軸',12,-4,-7,0,'flat','左旋突進'],['A','加速軸',13,-5,-8,-3,'flat','加速衝刺'],
 ['V','加速軸',13,-5,-8,-2,'flat','CX加速'],['C','旋風軸',11,-3,-6,-2,'flat','旋風移動'],
 ['LC','左旋風軸',11,-3,-6,0,'flat','左旋風'],['L','左旋軸',10,-2,-5,2,'flat','左旋專用'],
 ['RA','RA軸',12,-4,-7,-2,'flat','攻擊移動'],['Q','Q軸',12,-2,-6,0,'flat','四方平頭攻擊'],
 ['Y','Y軸',6,4,4,4,'point','Y形平衡'],['E','E軸',4,6,6,4,'point','持久平衡'],
 ['N','針軸',-8,14,2,6,'needle','守中央防禦'],['HN','高針軸',-7,13,5,6,'needle','高位守中'],
 ['UN','下針軸',-6,12,6,8,'needle','低重心防禦'],['GN','齒輪針軸',-4,13,3,6,'gear','齒輪防禦反擊'],
 ['MN','金屬針軸',-5,15,4,8,'needle','金屬針・重防禦'],['NR','NR軸',-6,12,7,7,'needle','針+圓環持久防禦'],
 ['O','圓珠軸',-7,2,15,4,'orb','外圈持久'],['LO','低圓珠軸',-6,3,14,5,'orb','低重心持久'],
 ['B','圓球軸',-6,4,13,5,'orb','圓球持久'],['GB','齒輪圓球軸',-3,5,12,5,'gear','齒輪持久加速'],
 ['DB','圓盤圓球軸',-5,6,16,7,'orb','圓盤持久最強'],['FB','自由圓球軸',-5,5,15,6,'orb','自由旋轉持久'],
 ['P','尖點軸',4,5,5,4,'point','平衡尖點'],['GP','齒輪尖點軸',7,5,4,4,'gear','齒輪平衡加速'],
 ['LP','低尖點軸',5,6,5,5,'point','低重心平衡'],['TP','變換尖點軸',6,6,6,5,'point','可變換平衡'],
 ['H','六角軸',2,8,4,6,'point','六角防禦平衡'],['HT','高錐軸',3,7,6,5,'point','高錐平衡'],
 ['T','錐形軸',5,4,3,3,'point','錐形平衡'],['MT','金屬錐軸',6,8,3,7,'point','金屬錐・重'],
 ['D','圓點軸',0,9,5,6,'point','圓點防禦'],['S','尖刺軸',1,8,7,5,'needle','尖刺守中'],
 ['W','楔形軸',-2,10,8,7,'needle','楔形防禦持久'],['K','踢擊軸',10,2,-4,0,'flat','踢擊攻擊'],
 ['TK','變換踢擊軸',10,3,-3,1,'flat','變換踢擊'],['J','跳躍軸',11,-4,-7,-4,'flat','跳躍攻擊'],
 ['Z','Zap軸',8,4,0,2,'point','Zap平衡攻擊'],['Tr','渦輪軸',9,3,-2,2,'flat','渦輪加速'],
 ['ATr','變換突進軸',12,-2,-5,0,'flat','變換突進'],['Op','操作軸',6,6,6,6,'point','操作平衡'],
 ['M','融合軸',5,6,5,5,'point','融合平衡'],
].map(a=>({code:a[0],name:a[1],atk:a[2],def:a[3],sta:a[4],burst:a[5],move:a[6],desc:a[7]}));
function beyBitInfo(code){return BEY_BITS.find(b=>b.code===code)||BEY_BITS.find(b=>b.code==='F')}
function beyStockParts(cfg){
 const defR={'攻擊型':'3-60','防禦型':'5-60','持久型':'5-70','平衡型':'4-60'}[cfg.type]||'4-60';
 const r=BEY_RATCHET_CODES.includes(cfg.ratchet)?cfg.ratchet:defR;
 let bit=String(cfg.bit||'').trim().split(/\s+/).pop().replace(/軸$/,'');
 if(!BEY_BITS.some(b=>b.code===bit))bit={'攻擊型':'F','防禦型':'N','持久型':'O','平衡型':'P'}[cfg.type]||'F';
 return{ratchet:r,bit};
}
function beyBuild(cfg,ratchetCode,bitCode){
 const stock=beyStockParts(cfg);
 const r=beyRatchetInfo(BEY_RATCHET_CODES.includes(ratchetCode)?ratchetCode:stock.ratchet);
 const b=beyBitInfo(bitCode||stock.bit);
 const cl=v=>Math.max(20,Math.min(115,Math.round(v)));
 const burstBase={'攻擊型':52,'防禦型':80,'持久型':70,'平衡型':66}[cfg.type]||66;
 const sr=beyRatchetInfo(stock.ratchet),sb=beyBitInfo(stock.bit); // 刃數值含原廠件，改裝只算差值
 const d=(a,b2)=>Math.round((a-b2)*0.8);
 return Object.assign({},cfg,{
  ratchet:r.code,bit:b.name+' '+b.code,bitCode:b.code,bitName:b.name,move:b.move,
  combo:cfg.name+' '+r.code+b.code,
  atk:cl(cfg.atk+d(r.atk+b.atk,sr.atk+sb.atk)),
  def:cl(cfg.def+d(r.def+b.def,sr.def+sb.def)),
  sta:cl(cfg.sta+d(r.sta+b.sta,sr.sta+sb.sta)),
  burstRes:cl(burstBase+d(r.burst+b.burst,sr.burst+sb.burst)),weight:r.weight,
  stockRatchet:stock.ratchet,stockBit:stock.bit,
  isStock:r.code===stock.ratchet&&b.code===stock.bit});
}
function beyBuildById(id,ratchet,bit){const c=BEY_CONFIGS.find(x=>x.id===id)||BEY_CONFIGS[0];
 return beyBuild(c,ratchet,bit)}
function beyAiBuild(rng){
 rng=rng||Math.random;
 const cfg=BEY_CONFIGS[Math.floor(rng()*BEY_CONFIGS.length)];
 const pool={'攻擊型':[['3-60','F'],['3-60','LF'],['9-60','GF'],['4-50','R'],['1-60','A'],['2-60','C'],['7-60','GF'],['3-70','LF']],
  '防禦型':[['5-60','N'],['9-60','UN'],['5-80','HN'],['M-85','W'],['6-80','GN'],['3-80','N'],['7-80','UN']],
  '持久型':[['5-70','O'],['9-60','DB'],['5-80','B'],['3-85','FB'],['7-70','LO'],['9-70','DB']],
  '平衡型':[['4-60','P'],['5-60','GP'],['4-70','H'],['9-60','TP'],['6-60','T'],['4-60','Y']]}[cfg.type];
 const pick=rng()<0.45?null:pool[Math.floor(rng()*pool.length)];
 return pick?beyBuild(cfg,pick[0],pick[1]):beyBuild(cfg);
}

const BEY_STAKE=50000;
/* v2.9.51 官方3on3：3顆出戰順序，零件不可重複（同名刃/同固鎖/同軸心都不行） */
function beyBladeKey(cfg){return String(cfg.name||'').replace(/[^\u4e00-\u9fff]/g,'')||cfg.id}
function beyDeckDup(deck){const seen={};
 for(let i=0;i<deck.length;i++){const b=deck[i];
  for(const [k,label] of [[beyBladeKey(b),'刃 '+b.name],[b.ratchet,'固鎖 '+b.ratchet],[b.bitCode,'軸心 '+b.bitCode]]){
   if(seen[k]!=null)return{slot:i,other:seen[k],label};seen[k]=i}}
 return null}
function beyDeckUsedBy(deck,editSlot,kind,value){for(let i=0;i<deck.length;i++){if(i===editSlot)continue;
  const b=deck[i];if(kind==='blade'&&beyBladeKey(b)===value)return i;
  if(kind==='ratchet'&&b.ratchet===value)return i;
  if(kind==='bit'&&b.bitCode===value)return i}return -1}
function beyMakeDeck(first){const deck=first?[first]:[];let guard=0;
 while(deck.length<3&&guard++<500){const c=beyAiBuild();
  if(!beyDeckDup(deck.concat([c])))deck.push(c)}
 while(deck.length<3)deck.push(beyBuild(BEY_CONFIGS[deck.length*7+3]));
 return deck}
function beyAiDeck(){return beyMakeDeck(null)}
function beyNewTop(cfg,side,power,rng){
 const a=(side===0?Math.PI:0)+(rng()-0.5)*0.35; // 左邊玩家、右邊AI，發射角度有誤差
 const rr=0.58+rng()*0.12;
 return {cfg,x:Math.cos(a)*rr,y:Math.sin(a)*rr,
  vx:-Math.cos(a)*0.5*(0.8+power*0.5)*(0.9+rng()*0.2),vy:(side===0?-1:1)*0.8*(0.7+power*0.6)*(0.9+rng()*0.2), // 雙方同為右旋
  spin:84+16*power,burst:0,burstLimit:65+(cfg.burstRes||66)*0.75+rng()*95,stun:0,angle:rng()*6.28,dead:false,out:false,burstDone:false};}
function beyStep(st,dt,rng){ // st:{tops:[a,b],t,done,winner,finish,events:[]}
 if(st.done){ // v2.9.51 掉進洞動畫：往袋/洞中心滑入、縮小下沉，看得到掉進去
  if(st.fall&&!st.fallDone){const f=st.fall,tp=st.tops[f.who];f.t+=dt;
   const tx=Math.cos(f.ang)*1.17,ty=Math.sin(f.ang)*1.17,k=Math.min(1,dt*5.5);
   tp.x+=(tx-tp.x)*k;tp.y+=(ty-tp.y)*k;tp.spin=Math.max(0,tp.spin-dt*70);
   tp.angle+=dt*(4+tp.spin*0.4);tp.sink=Math.min(1,f.t/0.72);
   if(f.t>=0.8)st.fallDone=true;}
  return st}
 st.t+=dt;
 const R=1,TR=0.135;
 st.tops.forEach((tp,i)=>{
  if(tp.dead||st.done)return;
  const c=tp.cfg,foe=st.tops[1-i];
  // 轉速衰減：持久越高掉越慢（攻擊型掉最快、持久型最慢）
  tp.spin-=dt*Math.max(1.4,7.9-c.sta*0.048)*(0.55+tp.spin/130)*(c.move==='flat'||c.move==='gear'?1.12:c.move==='orb'?0.88:1);
  tp.angle+=dt*(6+tp.spin*0.55)*(i===0?1:-1);
  const d=Math.hypot(tp.x,tp.y)||0.001,ux=tp.x/d,uy=tp.y/d;
  const tx=-uy,ty=ux; // 右旋繞場方向（雙方相同）
  // 走位：照類型真實打法（攻擊追打、防禦守中央、持久中圈繞、平衡看距離切換）
  const fx=foe.x-tp.x,fy=foe.y-tp.y,fd=Math.hypot(fx,fy)||1;
  let dvx=0,dvy=0,steer=2.0;
  const maxV=0.8+c.atk*0.008;
  if(c.type==='攻擊型'){ // 全速追打對手，繞外圈時齒輪加速
   dvx=fx/fd*maxV+tx*0.35;dvy=fy/fd*maxV+ty*0.35;steer=2.6;
  }else if(c.type==='防禦型'){ // 守中央，被推開慢慢回來
   dvx=-tp.x*1.5+tx*0.22;dvy=-tp.y*1.5+ty*0.22;steer=2.4;
  }else if(c.type==='持久型'){ // 中圈穩定繞行，避開中央省轉速
   const want=0.52;
   dvx=tx*0.62+ux*(want-d)*1.6;dvy=ty*0.62+uy*(want-d)*1.6;steer=1.9;
  }else{ // 平衡型：遠了繞圈接近，近了壓上去打
   if(fd<0.85){dvx=fx/fd*maxV*0.85+tx*0.25;dvy=fy/fd*maxV*0.85+ty*0.25}
   else{dvx=tx*0.7-ux*Math.max(0,d-0.62)*1.4;dvy=ty*0.7-uy*Math.max(0,d-0.62)*1.4}
   steer=2.2;
  }
  { // 軸心走位真的影響軌跡：F追打/N守中/O外圈持久/GF齒輪外圈加速/P平衡
   let bvx=dvx,bvy=dvy;
   if(c.move==='flat'){bvx=fx/fd*maxV*1.08+tx*0.35;bvy=fy/fd*maxV*1.08+ty*0.35;steer=Math.max(steer,3.6)}
   else if(c.move==='gear'){const want=0.82-0.5*Math.max(0,Math.sin(st.t*1.1+i*2.4));bvx=tx*maxV*0.95+ux*(want-d)*2.0+fx/fd*maxV*0.45;bvy=ty*maxV*0.95+uy*(want-d)*2.0+fy/fd*maxV*0.45;steer=Math.max(steer,3.2)}
   else if(c.move==='needle'){bvx=-tp.x*1.7+tx*0.18;bvy=-tp.y*1.7+ty*0.18;steer=Math.max(steer,2.5)}
   else if(c.move==='orb'){const want=0.6;bvx=tx*0.58+ux*(want-d)*1.7;bvy=ty*0.58+uy*(want-d)*1.7}
   else{bvx=dvx*0.7+tx*0.2;bvy=dvy*0.7+ty*0.2}
   dvx=dvx*0.45+bvx*0.55;dvy=dvy*0.45+bvy*0.55;}
  if(tp.stun>0){tp.stun-=dt;steer*=0.12} // 被重擊硬直：擊退飛得出去，才有擊飛/極限
  tp.vx+=(dvx-tp.vx)*Math.min(1,steer*dt)+(rng()-0.5)*0.012;
  tp.vy+=(dvy-tp.vy)*Math.min(1,steer*dt)+(rng()-0.5)*0.012;
  const v2=Math.hypot(tp.vx,tp.vy),cap=maxV*1.45;
  if(v2>cap){tp.vx*=cap/v2;tp.vy*=cap/v2}
  tp.x+=tp.vx*dt;tp.y+=tp.vy*dt;
  // 競技盤外牆：左右是擊飛口（Over口），其他地方彈回，攻擊型撞牆齒輪加速
  const dd=Math.hypot(tp.x,tp.y);
  if(dd>R-TR){
   const ang=Math.atan2(tp.y,tp.x);
   const overAng=[Math.PI/2-0.62,Math.PI/2+0.62]; // v2.9.51 官方極限盤：擊飛區在極限區兩旁角落袋狀
   const overPocket=overAng.some(o=>Math.abs(ang-o)<0.30);
   const xtremePocket=Math.abs(ang-Math.PI/2)<0.16; // 下方金色極限口（Xtreme Zone）
   const outSpeed=(tp.vx*tp.x+tp.vy*tp.y)/(dd||1);
   if(xtremePocket&&outSpeed>0.68+(c.def-60)*0.0012+(c.weight||5)*0.006&&tp.spin<98){
    tp.out=true;tp.dead=true;st.done=true;st.winner=1-i;st.finish='極限';st.points=3;
    st.fall={who:i,kind:'xtreme',ang:Math.PI/2,t:0}; // v2.9.51 真的掉進中央極限洞
    st.events.push({kind:'xtreme',who:i});return;
   }
   if(overPocket&&outSpeed>0.66+(c.def-60)*0.0012+(c.weight||5)*0.006&&tp.spin<96){ // 被打進擊飛袋（Over Zone，極限口兩旁角落）
    tp.out=true;tp.dead=true;st.done=true;st.winner=1-i;st.finish='擊飛';st.points=2;
    st.fall={who:i,kind:'over',ang:overAng[0]<ang&&Math.abs(ang-overAng[1])<Math.abs(ang-overAng[0])?overAng[1]:overAng[0],t:0};
    st.events.push({kind:'over',who:i});return;
   }
   const nx=tp.x/dd,ny=tp.y/dd;
   tp.x=nx*(R-TR);tp.y=ny*(R-TR);
   const vn=tp.vx*nx+tp.vy*ny;
   if(vn>0){tp.vx-=1.72*vn*nx;tp.vy-=1.72*vn*ny;
    tp.spin-=1.1;
    if(c.move==='gear'||c.move==='flat'||c.type==='攻擊型'){ // X齒輪軌道：齒輪/平頭軸撞牆加速衝刺
     const dash=c.move==='gear'?0.8:0.55;tp.vx+=tx*dash;tp.vy+=ty*dash;st.events.push({kind:'dash',who:i});}
   }
  }
  if(tp.spin<=0){tp.spin=0;tp.dead=true;st.done=true;
   if(foe.spin<=0){st.draw=true;st.winner=-1;st.finish='平手';st.points=0; // v2.9.51 官方：同時成立平手，同編號重打
    st.events.push({kind:'draw',who:i});}
   else{st.finish='停轉';st.points=1;st.winner=1-i;
    st.events.push({kind:'spinout',who:i});}}
 });
 if(st.done)return st;
 // 碰撞
 const A=st.tops[0],B=st.tops[1];
 const dx=B.x-A.x,dy=B.y-A.y,dist=Math.hypot(dx,dy);
 if(dist<TR*2&&dist>0.0001){
  const nx=dx/dist,ny=dy/dist,overlap=TR*2-dist;
  A.x-=nx*overlap/2;A.y-=ny*overlap/2;B.x+=nx*overlap/2;B.y+=ny*overlap/2;
  const rvx=B.vx-A.vx,rvy=B.vy-A.vy,impact=-(rvx*nx+rvy*ny);
  if(impact>0.02){
   const hit=(tp,foe,dir)=>{
    const power=impact*(0.5+foe.cfg.atk/105);
    const kb=power*Math.max(0.55,1.25-tp.cfg.def/220-(tp.cfg.weight||5)*0.02);
    tp.vx+=dir*nx*kb;tp.vy+=dir*ny*kb;
    const dmg=Math.max(0.3,impact*10*(foe.cfg.atk/(tp.cfg.def*0.5+42))-1.0);
    tp.spin-=dmg;tp.stun=Math.max(tp.stun,impact*0.55);
    tp.burst+=Math.max(0,impact-0.12)*17*(foe.cfg.atk/(tp.cfg.def*0.45+30))*(72/Math.max(48,tp.cfg.burstRes||66));
   };
   hit(A,B,-1);hit(B,A,1);
   st.events.push({kind:'hit',x:(A.x+B.x)/2,y:(A.y+B.y)/2,power:impact});
   // 爆裂判定：棘輪被打鬆，累積超過上限就爆開（兩邊同時超，超比較多的輸，不偏袒先後）
   const over=[0,1].filter(i=>st.tops[i].burst>st.tops[i].burstLimit);
   if(over.length===2&&Math.abs(st.tops[0].burst/st.tops[0].burstLimit-st.tops[1].burst/st.tops[1].burstLimit)<0.04){
    st.done=true;st.draw=true;st.winner=-1;st.finish='平手';st.points=0;st.events.push({kind:'draw',who:0});return st}
   if(over.length){const loser=over.length===1?over[0]:
     (st.tops[0].burst/st.tops[0].burstLimit>st.tops[1].burst/st.tops[1].burstLimit?0:1);
    const tp=st.tops[loser];tp.burstDone=true;tp.dead=true;st.done=true;
    st.winner=1-loser;st.finish='爆裂';st.points=2;st.events.push({kind:'burst',who:loser})}
  }
 }
 if(!st.done&&st.t>22){ // 時間到比剩餘轉速，幾乎一樣=平手同編號重打
  st.done=true;
  if(Math.abs(A.spin-B.spin)<1.5){st.draw=true;st.winner=-1;st.finish='平手';st.points=0}
  else{st.finish='判定';st.points=1;st.winner=A.spin>B.spin?0:1}}
 return st;
}
function beySimulate(cfgA,cfgB,powerA,powerB,rng){
 const st={tops:[beyNewTop(cfgA,0,powerA,rng),beyNewTop(cfgB,1,powerB,rng)],
  t:0,done:false,winner:-1,finish:'',events:[]};
 let guard=0;
 while((!st.done||(st.fall&&!st.fallDone))&&guard++<3000)beyStep(st,1/60,rng);
 return st;
}
/*BEYSIM END*/
window.__BEY_CONFIGS=BEY_CONFIGS;window.__beySimulate=beySimulate;window.__BEY_STAKE=BEY_STAKE;
window.__beyBuild=beyBuild;window.__beyBuildById=beyBuildById;window.__BEY_RATCHETS=BEY_RATCHETS;window.__BEY_BITS=BEY_BITS;window.__beyAiBuild=beyAiBuild;
let bey=null,beyRaf=0,beyPowerTimer=0,beyPollTimer=0;
const BEY_FILTERS=['全部','BX','UX','CX','美版','亞版'];
function beyRandomCfg(){return beyAiBuild()} // v2.9.47 AI自由組裝（合理搭配）
function beySeedRng(seed){let a=seed>>>0;return ()=>{a|=0;a=a+0x6D2B79F5|0;
 let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;
 return ((t^t>>>14)>>>0)/4294967296}} // 與雲端 beyRng 同算法，兩邊重播同一局
function beyFinishName(f){return {'停轉':'停轉','擊飛':'擊飛 Over Finish','極限':'極限 Xtreme Finish','爆裂':'爆裂 Burst Finish','判定':'判定'}[f]||f}
function openBey(){
 hideCasino();
 $('beyScreen').classList.remove('hidden');
 const _deck=beyMakeDeck(beyBuild(BEY_CONFIGS[0])),_aiDeck=beyAiDeck();
 bey={mode:'pvp',phase:'waiting',mine:_deck[0],ai:_aiDeck[0],deck:_deck,aiDeck:_aiDeck,
  slot:0,editSlot:0,cycle:0,deckLocked:false,reorder:false,pickerOpen:false,
  partTab:'blade',battleDone:false,ackRound:0,lastSeq:-1,launchRound:0,
  aiOpp:drawAiOpponents(1)[0],power:0.85,powerDir:1,st:null,fouls:[0,0],countTxt:'',countKind:'',shootAt:0,myReady:false,oppReady:false,aiReady:false,countId:'',charge:40,lastTapAt:0,
  score:[0,0],round:1,betPlaced:false,filter:'全部',fx:[],id:null,
  pvp:{state:'idle',roomId:null,myIndex:0,players:[],escrow:false,submitted:false,
   deadline:0,lastBattleRound:0,appliedSettle:false,pendingView:null,sig:''},
  msg:'👥 3on3排隊中…先排3顆出戰順序（零件不能重複），固定下注 '+fmt(BEY_STAKE)};
 renderBey();
 beyStartQueue();
}
function beySyncMine(){if(!bey)return;bey.mine=bey.deck[bey.slot];bey.ai=bey.aiDeck[bey.slot]}
function beyDeckHTML(sides,canEdit){
 const nums=['①','②','③'];
 return '<div class="beyDeckBoard">'+sides.map((side,si)=>
  '<div class="beyDeckRow '+side.team+'"><span class="beyDeckWho">'+(si===0?'🔵 你':'🔴 對手')+'出戰順序</span>'
  +side.deck.map((cfg,i)=>{
   const inner='<b>'+nums[i]+' '+escHtml(cfg.combo||cfg.name)+'</b><small>固鎖 '+cfg.ratchet+'・軸心 '+cfg.bit+'</small>';
   const cls='beyDeckSlot'+(i===bey.slot?' cur':'')+(si===0&&i===bey.editSlot?' editing':'');
   return si===0?'<button class="btn '+cls+'" data-beyslot="'+i+'" '+(canEdit?'':'disabled')+'>'+inner+'</button>'
                 :'<div class="'+cls+'">'+inner+'</div>'}).join('')
  +'</div>').join('')+'</div>'}
function beyPickerHTML(list,canEdit){
 if(!bey.pickerOpen)return '';
 const cur=bey.deck[bey.editSlot],nums=['①','②','③'];
 const dupNote=i=>i>=0?'<small class="beyDup">⛔ 已用於第'+(i+1)+'顆，不能重複</small>':'';
 let grid='';
 if(bey.partTab==='blade')grid='<div class="beyFilters">'+BEY_FILTERS.map(f=>
   '<button class="btn beyFilter'+(bey.filter===f?' on':'')+'" data-beyfilter="'+f+'">'+f+'</button>').join('')+'</div>'
  +'<div class="beyGrid beyPickerGrid">'+list.map(c=>{const st=beyBuild(c);
   const dup=beyDeckUsedBy(bey.deck,bey.editSlot,'blade',beyBladeKey(st));
   return '<button class="btn beyPick beyPickBig'+(cur.id===c.id?' on':'')+'" data-beypick="'+c.id+'" '+(canEdit&&dup<0?'':'disabled')+'>'
   +'<b style="color:'+c.color+'">●</b> '+c.name+'<small>'+c.code+' '+c.series+'・'+c.region+'・'+c.type+'</small>'
   +'<small>原廠 '+st.ratchet+st.bitCode+'・攻'+st.atk+' 防'+st.def+' 持'+st.sta+' 爆'+st.burstRes+'</small>'+dupNote(dup)+'</button>'}).join('')+'</div>';
 else if(bey.partTab==='ratchet')grid='<div class="beyGrid beyPickerGrid beyPartGrid">'+BEY_RATCHETS.map(r=>{
   const dup=beyDeckUsedBy(bey.deck,bey.editSlot,'ratchet',r.code);
   return '<button class="btn beyPick beyPickBig'+(cur.ratchet===r.code?' on':'')+'" data-beyratchet="'+r.code+'" '+(canEdit&&dup<0?'':'disabled')+'>'
   +r.code+(r.code===cur.stockRatchet?'（原廠）':'')+dupNote(dup)+'</button>'}).join('')+'</div>'; // v2.9.52 固鎖只顯示型號如1-60，無說明文字
 else grid='<div class="beyGrid beyPickerGrid beyPartGrid">'+BEY_BITS.map(b=>{
   const dup=beyDeckUsedBy(bey.deck,bey.editSlot,'bit',b.code);
   return '<button class="btn beyPick beyPickBig'+(cur.bitCode===b.code?' on':'')+'" data-beybit="'+b.code+'" '+(canEdit&&dup<0?'':'disabled')+'>'
   +b.code+' '+b.name+(b.code===cur.stockBit?'（原廠）':'')+'<small>'+b.desc+'</small>'
   +'<small>攻'+(b.atk>=0?'+':'')+b.atk+' 防'+(b.def>=0?'+':'')+b.def+' 持'+(b.sta>=0?'+':'')+b.sta+' 爆'+(b.burst>=0?'+':'')+b.burst+'</small>'+dupNote(dup)+'</button>'}).join('')+'</div>';
 return '<div class="beyPickerOverlay" id="beyPickerOverlay"><div class="beyPickerBox">'
  +'<div class="beyPickerHead"><b>🔧 選部件：第'+(bey.editSlot+1)+'顆 '+nums[bey.editSlot]+' '+escHtml(cur.combo)+'</b>'
  +'<button class="btn beyPickerClose" id="beyPickerClose">✕ 關閉</button></div>'
  +'<div class="beyPickerSub">3顆零件不能重複（同名刃／同固鎖／同軸心都不行）・點順序格換顆・可移前移後排順序</div>'
  +'<div class="beyPartTabs beyPickerTabs">'+[['blade','1️⃣ 刃'],['ratchet','2️⃣ 固鎖'],['bit','3️⃣ 軸心']].map(t=>
   '<button class="btn beyPartTab'+(bey.partTab===t[0]?' on':'')+'" data-beypart="'+t[0]+'">'+t[1]+'</button>').join('')
  +'<button class="btn beyPartTab" id="beyMovePrev" '+(canEdit&&bey.editSlot>0?'':'disabled')+'>⬅ 移前</button>'
  +'<button class="btn beyPartTab" id="beyMoveNext" '+(canEdit&&bey.editSlot<2?'':'disabled')+'>移後 ➡</button></div>'
  +grid+'</div></div>'}
function beySides(){ // 自己永遠藍色、對手紅色（PvP/AI都一樣），名字標籤分得清
 if(bey.mode==='pvp'&&bey.pvp.state==='room'&&bey.pvp.players.length===2){
  return bey.pvp.players.map((pl,i)=>{const deck=(pl.deck&&pl.deck.length===3?pl.deck:[pl,pl,pl])
   .map(d=>beyBuildById(d.cfgId,d.ratchet,d.bit));
   return {cfg:deck[bey.slot]||deck[0],deck,
   playerName:pl.name,isMe:i===bey.pvp.myIndex,team:i===bey.pvp.myIndex?'blue':'red',
   submitted:!!pl.submitted,score:bey.score[i]||0,
   label:pl.name+(i===bey.pvp.myIndex?'（你）':'')+(pl.submitted?'・已發射 ✅':pl.ready?'・已確定 ✅':'・未確定'),
   skin:pl.skin}})}
 if(bey.mode==='pvp')return [{cfg:bey.mine,deck:bey.deck,playerName:curName,isMe:true,team:'blue',submitted:!!bey.pvp.submitted,score:bey.score[0]||0,label:curName+'（你）',skin:wallet.skin||'jj'},
  {cfg:Object.assign({},bey.mine,{color:'#5a6478',name:'等待玩家加入…',combo:'等待玩家加入…'}),
   deck:[0,1,2].map(()=>Object.assign({},bey.mine,{name:'等待玩家',combo:'等待玩家加入…'})),
   playerName:'等待玩家',isMe:false,team:'red',submitted:false,score:bey.score[1]||0,label:'⏳ 等待玩家',skin:'jj'}];
 return [{cfg:bey.mine,deck:bey.deck,playerName:curName,isMe:true,team:'blue',submitted:false,score:bey.score[0]||0,label:curName+'（你）',skin:wallet.skin||'jj'},
  {cfg:bey.ai,deck:bey.aiDeck,playerName:bey.aiOpp.name,isMe:false,team:'red',submitted:false,score:bey.score[1]||0,label:bey.aiOpp.name+'（AI）',skin:bey.aiOpp.skin}];
}
function beyStatBars(cfg,mini){
 const rows=[['攻擊',cfg.atk,'#ff5a4a'],['防禦',cfg.def,'#2e9be6'],['持久',cfg.sta,'#37e08a'],['爆裂抗性',cfg.burstRes,'#ffd76a']];
 return '<div class="beyStats'+(mini?' mini':'')+'">'+rows.map(r=>
  '<div class="beyStat"><span>'+r[0]+'</span><i><b style="width:'+Math.min(100,r[1]/1.2)+'%;background:'+r[2]+'"></b></i><em>'+r[1]+'</em></div>').join('')+'</div>';
}
function beyTopHTML(side){
 const cfg=side.cfg;
 return '<div class="beySide '+side.team+'"><img class="beySideAva" src="sprites/'+skinSprite(side.skin)+'.webp?v=305" alt="">'
  +'<div class="beySideTxt"><div class="beySideName"><span class="beyDot '+side.team+'"></span>'+escHtml(side.label)+'</div>'
  +'<div class="beyCombo">'+escHtml(cfg.combo||cfg.name)+(cfg.isStock?'（原廠）':'（改裝）')+'</div>'
  +'<div class="beySideSub">'+cfg.code+' '+cfg.series+'・'+cfg.region+'・'+cfg.type+'・固鎖 '+cfg.ratchet+'・軸心 '+cfg.bit+'</div>'
  +beyStatBars(cfg,true)+'</div></div>';
}
function renderBey(){
 const s=$('beyScreen');if(!s||!bey)return;
 const busy=bey.phase==='battle'||bey.phase==='count';
 const pvp=bey.mode==='pvp';
 const submitted=pvp&&bey.pvp.submitted;
 const canEdit=!busy&&!submitted&&!bey.myReady&&!bey.deckLocked&&bey.phase!=='done'&&bey.phase!=='aborted'; // 確定後3顆順序鎖定
 const gridLock=!canEdit;
 const list=BEY_CONFIGS.filter(c=>bey.filter==='全部'||c.series===bey.filter||c.region===bey.filter);
 const sides=beySides();
 const dispBal=pvp&&bey.pvp.escrow&&!bey.pvp.appliedSettle?wallet.balance-BEY_STAKE:wallet.balance;
 const modeLock=busy||bey.betPlaced||(pvp&&bey.pvp.escrow&&bey.phase!=='done'&&bey.phase!=='aborted');
 let mainBtn='',subBtns='';
 if(pvp){
  if(bey.phase==='waiting')mainBtn='<button class="btn primary bjBigBtn beyLaunch" disabled>⏳ 等待玩家加入…（可先選陀螺）</button>';
  else if(bey.phase==='count')mainBtn='<button class="btn primary bjBigBtn beyLaunch" id="beyLaunch">🌀 連點集氣！Shoot時發射</button>';
  else if(bey.phase==='battle')mainBtn='<button class="btn primary bjBigBtn beyLaunch" disabled>🌀 對戰中…</button>';
  else if(bey.phase==='done')mainBtn='<button class="btn primary bjBigBtn beyLaunch" id="beyRequeue">👥 再排一場（下注 '+fmt(BEY_STAKE)+'）</button>';
  else if(bey.phase==='aborted')mainBtn='<button class="btn primary bjBigBtn beyLaunch" id="beyRequeue">👥 重新排隊</button>';
  else if(submitted)mainBtn='<button class="btn primary bjBigBtn beyLaunch" disabled>⏳ 已發射，等對手發射…</button>';
  else if(bey.myReady)mainBtn='<button class="btn primary bjBigBtn beyLaunch" disabled>✅ 已確定上場，等對手確定…</button>';
  else mainBtn='<button class="btn primary bjBigBtn beyLaunch" id="beyLaunch">✅ 確定上場陀螺（鎖定3顆順序）'+(bey.oppReady?'・對手已確定！':'')+'</button>';
  if(bey.phase==='waiting'||bey.phase==='done'||bey.phase==='aborted')
   subBtns='<button class="btn beySubBtn" id="beyToAi">🤖 沒人，先跟AI打（'+escHtml(bey.aiOpp.name)+'）</button>';
  else if(bey.phase==='pick')
   subBtns='<button class="btn beySubBtn" id="beyLeave">'+(bey.pvp.escrow?'🏳️ 認輸離開':'🚪 離開房間（不扣錢）')+'</button>';
 }else{
  if(wallet.balance<BEY_STAKE&&!busy&&!bey.betPlaced)
   mainBtn='<button class="btn primary bjBigBtn beyLaunch" id="beyRefill">💝 免費補滿 '+fmt(BEY_STAKE)+' 再戰</button>';
  else if(bey.phase==='pick'&&bey.myReady)mainBtn='<button class="btn primary bjBigBtn beyLaunch" disabled>✅ 已確定上場，等AI確定…</button>';
  else mainBtn='<button class="btn primary bjBigBtn beyLaunch" id="beyLaunch">'
   +(bey.phase==='count'?'🌀 連點集氣！Shoot時發射':bey.phase==='battle'?'🌀 對戰中…'
     :bey.phase==='done'?'🚀 再來一場（下注 '+fmt(BEY_STAKE)+'）'
     :'✅ 確定上場陀螺（鎖定3顆順序）')+'</button>';
 }
 const oldGrid=s.querySelector('.beyPickerGrid'),oldScroll=oldGrid?oldGrid.scrollTop:0;
 s.innerHTML='<button class="btn exitBtn" id="beyBack">🚪 回大廳</button>'
  +'<div class="beyCab"><div class="bjTitle">🌀 戰鬥陀螺X<small>固定下注 '+fmt(BEY_STAKE)+'・贏 +'+fmt(BEY_STAKE)+'・輸 −'+fmt(BEY_STAKE)
  +'・3on3官方規則・先到4分・倍率 '+payoutPct('bey')+'</small></div>'
  +'<div class="beyModes">'
  +'<button class="btn beyModeBtn'+(pvp?' on':'')+'" data-beymode="pvp" '+(modeLock?'disabled':'')+'>👥 玩家vs玩家</button>'
  +'<button class="btn beyModeBtn'+(!pvp?' on':'')+'" data-beymode="ai" '+(modeLock?'disabled':'')+'>🤖 跟AI打</button></div>'
  +'<div class="bjLed"><div><small>錢包</small><b>'+fmt(dispBal)+'</b></div>'
  +'<div><small>第'+bey.round+'局比分（藍=你 紅=對手）</small><b class="beyScore"><span class="'+sides[0].team+'">'+sides[0].score+'</span> : <span class="'+sides[1].team+'">'+sides[1].score+'</span></b></div>'
  +'<div><small>本場下注</small><b>'+fmt(BEY_STAKE)+'</b></div></div>'
  +'<div class="beyVersus">'+beyTopHTML(sides[0])+'<div class="beyVs">VS</div>'+beyTopHTML(sides[1])+'</div>'
  +beyDeckHTML(sides,canEdit)
  +'<div class="beyArenaWrap"><canvas id="beyCanvas" width="720" height="720"></canvas></div>'
  +'<div class="bjMsg beyMsg">'+bey.msg+'</div>'
  +'<div class="beyPoints">第'+(bey.slot+1)+'顆出戰・停轉1分・擊飛Over2分（極限口兩旁角落袋）・爆裂2分・極限3分（中央洞）・平手同編號重打・3回合未分重新排順序・發射失誤兩次對手+1分</div>'
  +'<div class="beyPoints">⚠️ 發射失誤 '+((bey.fouls&&bey.fouls[bey.mode==='pvp'?(bey.pvp.myIndex||0):0])||0)+'/2・連點集氣越多越強・Shoot前後1秒內要有點擊，太早停手/太晚沒點=失誤・兩次對手+1分</div>'
  +(bey.phase==='count'?'<div class="beyPower"><i style="width:'+Math.round(Math.min(100,bey.charge))+'%"></i><span>集氣力道 '+Math.round(bey.charge)+'%・快速連點發射鈕！</span></div>':'')
  +'<div class="beyBuild"><div class="beyBuildName">🔧 我的第'+(bey.editSlot+1)+'顆：<b>'+escHtml(bey.deck[bey.editSlot].combo)+'</b>'
  +(bey.deck[bey.editSlot].isStock?'（原廠配置）':'（改裝）')
  +(bey.deckLocked?'・🔒 比賽中不能換（3回合後可重新排）':'・點上方順序格選顆')
  +' <button class="btn beyStockBtn" id="beyStock" '+(gridLock?'disabled':'')+'>↩ 回原廠</button></div>'
  +'<button class="btn primary beyPickerBtn" id="beyOpenPicker" '+(gridLock?'disabled':'')+'>🪟 選部件（浮動視窗・大格好選）</button></div>'
  +beyPickerHTML(list,canEdit)
  +mainBtn+(subBtns?'<div class="beySubBtns">'+subBtns+'</div>':'')
  +'</div>'
  +(bey.countTxt?'<div class="beyCountOverlay"><div class="beyCountTxt '+bey.countKind+'">'+bey.countTxt+'</div></div>':'');
 const ng=s.querySelector('.beyPickerGrid');if(ng)ng.scrollTop=oldScroll;
 const beySyncPick=()=>{if(bey.mode==='pvp'&&(bey.phase==='waiting'||bey.phase==='pick')&&!bey.pvp.submitted)
   beyApi('pick').then(j=>beyApplyView(j))};
 const beySetPart=nb=>{const trial=bey.deck.slice();trial[bey.editSlot]=nb;
  const dup=beyDeckDup(trial);
  if(dup){toast('<div class="settleLabel">⛔ 零件不能重複：'+dup.label+' 已用於第'+(dup.other+1)+'顆</div>');return}
  bey.deck[bey.editSlot]=nb;beySyncMine();sfx('chip');beySyncPick();renderBey()};
 s.querySelectorAll('[data-beypick]').forEach(b=>b.onclick=()=>beySetPart(beyBuildById(b.dataset.beypick)));
 s.querySelectorAll('[data-beyratchet]').forEach(b=>b.onclick=()=>{
  const cur=bey.deck[bey.editSlot];beySetPart(beyBuild(cur,b.dataset.beyratchet,cur.bitCode))});
 s.querySelectorAll('[data-beybit]').forEach(b=>b.onclick=()=>{
  const cur=bey.deck[bey.editSlot];beySetPart(beyBuild(cur,cur.ratchet,b.dataset.beybit))});
 s.querySelectorAll('[data-beyslot]').forEach(b=>b.onclick=()=>{
  bey.editSlot=+b.dataset.beyslot;sfx('chip');renderBey()});
 const _op=$('beyOpenPicker');if(_op)_op.onclick=()=>{bey.pickerOpen=true;sfx('chip');renderBey()};
 const _pc=$('beyPickerClose');if(_pc)_pc.onclick=()=>{bey.pickerOpen=false;renderBey()};
 const _ov=$('beyPickerOverlay');if(_ov)_ov.onclick=e=>{if(e.target===_ov){bey.pickerOpen=false;renderBey()}};
 const beySwap=dir=>{const j=bey.editSlot+dir;if(j<0||j>2)return;
  [bey.deck[bey.editSlot],bey.deck[j]]=[bey.deck[j],bey.deck[bey.editSlot]];
  bey.editSlot=j;beySyncMine();sfx('chip');beySyncPick();renderBey()};
 const _mp=$('beyMovePrev');if(_mp)_mp.onclick=()=>beySwap(-1);
 const _mn=$('beyMoveNext');if(_mn)_mn.onclick=()=>beySwap(1);
 s.querySelectorAll('[data-beypart]').forEach(b=>b.onclick=()=>{
  bey.partTab=b.dataset.beypart;sfx('chip');renderBey()});
 const stockBtn=$('beyStock');if(stockBtn)stockBtn.onclick=()=>{
  beySetPart(beyBuildById(bey.deck[bey.editSlot].id))};
 s.querySelectorAll('[data-beyfilter]').forEach(b=>b.onclick=()=>{
  bey.filter=b.dataset.beyfilter;sfx('chip');renderBey()});
 s.querySelectorAll('[data-beymode]').forEach(b=>b.onclick=()=>beySwitchMode(b.dataset.beymode));
 const on=(id,fn)=>{const e=$(id);if(e)e.onclick=fn};
 on('beyBack',beyBack);
 on('beyLaunch',beyLaunchBtn);
 const _cv=$('beyCanvas');if(_cv)_cv.onclick=()=>{if(bey&&bey.phase==='count')beyChargeTap()};
 on('beyRefill',()=>{wallet.balance=BEY_STAKE;saveWallet();updateWalletHUD();renderBey()});
 on('beyToAi',()=>beySwitchMode('ai'));
 on('beyRequeue',()=>{bey.score=[0,0];bey.round=1;bey.st=null;bey.slot=0;bey.cycle=0;bey.deckLocked=false;bey.reorder=false;bey.fouls=[0,0];bey.countTxt='';bey.myReady=false;bey.aiReady=false;bey.oppReady=false;beySyncMine();
  bey.pvp={state:'idle',roomId:null,myIndex:0,players:[],escrow:false,submitted:false,
   deadline:0,lastBattleRound:0,appliedSettle:false,pendingView:null,sig:''};
  bey.phase='waiting';bey.msg='👥 重新排隊中…';renderBey();beyStartQueue()});
 on('beyLeave',async()=>{const j=await beyApi('leave');beyApplyView(j,true);
  if(bey.phase!=='done')beySwitchMode('ai')});
 drawBeyArena();
 updateWalletHUD();
}
function beyBack(){
 if(!bey)return;
 if(bey.phase==='battle'||bey.phase==='count'||bey.betPlaced){
  toast('<div class="settleLabel">🌀 這場先到4分，打完再回大廳</div>');return}
 if(bey.mode==='pvp'&&bey.pvp.escrow&&bey.phase!=='done'&&bey.phase!=='aborted'){
  toast('<div class="settleLabel">🌀 已扣注，先打完或按認輸離開</div>');return}
 beyStopPoll();clearInterval(beyPowerTimer);cancelAnimationFrame(beyRaf);
 if(bey.mode==='pvp'&&(bey.phase==='waiting'||bey.phase==='pick'))beyApi('leave');
 window.__beyPvpLock=false;
 $('beyScreen').classList.add('hidden');showCasino('bey');
}
function beySwitchMode(mode){
 if(!bey||bey.mode===mode)return;
 if(bey.phase==='battle'||bey.phase==='count'||bey.betPlaced)return;
 if(mode==='ai'){
  if(bey.mode==='pvp'&&bey.pvp.escrow&&bey.phase!=='done'&&bey.phase!=='aborted')return;
  if(bey.mode==='pvp'&&(bey.phase==='waiting'||bey.phase==='pick'))beyApi('leave');
  beyStopPoll();window.__beyPvpLock=false;
  bey.mode='ai';bey.phase='pick';bey.score=[0,0];bey.round=1;bey.st=null;bey.betPlaced=false;bey.fouls=[0,0];bey.countTxt='';bey.myReady=false;bey.aiReady=false;bey.oppReady=false;clearInterval(beyPowerTimer);
  bey.slot=0;bey.cycle=0;bey.deckLocked=false;bey.reorder=false;bey.aiDeck=beyAiDeck();beySyncMine();
  bey.msg='🤖 '+bey.aiOpp.name+' 進來了！3on3排好3顆順序，先到4分贏整場，固定下注 '+fmt(BEY_STAKE);
  renderBey();return;
 }
 bey.mode='pvp';bey.phase='waiting';bey.score=[0,0];bey.round=1;bey.st=null;bey.fouls=[0,0];bey.countTxt='';bey.myReady=false;bey.aiReady=false;bey.oppReady=false;clearInterval(beyPowerTimer);
 bey.slot=0;bey.cycle=0;bey.deckLocked=false;bey.reorder=false;beySyncMine();
 bey.pvp={state:'idle',roomId:null,myIndex:0,players:[],escrow:false,submitted:false,
  deadline:0,lastBattleRound:0,appliedSettle:false,pendingView:null,sig:''};
 bey.msg='👥 3on3排隊中…先排3顆出戰順序（零件不能重複）';
 renderBey();beyStartQueue();
}
/* ---- PvP 雲端配對 ---- */
function beyApi(act,extra){
 const base=cloudBase()||'https://jj-casino.onrender.com';
 return fetch(base+'/api/bey/'+act,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify(Object.assign({name:curName,authToken:authToken||undefined,
   skin:wallet.skin||'jj',cfgId:bey?bey.mine.id:undefined,
   ratchet:bey?bey.mine.ratchet:undefined,bit:bey?bey.mine.bitCode:undefined,
   deck:bey?bey.deck.map(b=>({cfgId:b.id,ratchet:b.ratchet,bit:b.bitCode})):undefined},extra||{}))})
  .then(r=>r.json()).catch(()=>null);
}
function beyStopPoll(){clearInterval(beyPollTimer);beyPollTimer=0}
function beyStartPoll(){
 beyStopPoll();
 beyPollTimer=setInterval(async()=>{
  if(!bey||bey.mode!=='pvp'){beyStopPoll();return}
  const j=await beyApi(bey.phase==='battle'&&bey.battleDone?'ack':'poll'); // 動畫播完用ack推進，遺失也由輪詢補上
  if(!j)return;
  if(j.state==='none'&&bey.phase==='waiting'){beyStartQueue();return}
  beyApplyView(j);
 },700);
}
async function beyStartQueue(){
 if(!bey||bey.mode!=='pvp')return;
 if(wallet.balance<BEY_STAKE){
  bey.phase='aborted';bey.msg='錢不夠下注 '+fmt(BEY_STAKE)+'，先跟AI打免費補滿再來排隊';
  renderBey();return}
 try{await cloudSyncNow(true);
  let guard=0;while(_cloudSyncing&&guard++<20)await new Promise(r=>setTimeout(r,150));
 }catch(e){}
 if(!bey||bey.mode!=='pvp')return;
 const j=await beyApi('queue');
 if(!bey||bey.mode!=='pvp')return;
 if(!j||!j.ok){
  bey.phase='aborted';
  bey.msg='👥 '+(j&&j.msg?j.msg:'連不上雲端，先跟AI打吧');
  renderBey();return}
 beyApplyView(j);
 beyStartPoll();
}
function beyApplyView(j,force){
 if(!bey||bey.mode!=='pvp'||!j||!j.ok)return;
 if(j.state==='waiting'){
  if(bey.phase!=='waiting'){bey.phase='waiting'}
  bey.pvp.state='waiting';
  const m='👥 排隊等待玩家加入…先排3顆出戰順序（沒人可先跟AI打）';
  if(bey.msg!==m){bey.msg=m;renderBey()}
  return;
 }
 if(j.state!=='room'||!j.room)return;
 const room=j.room;
 if(room.id!==bey.pvp.roomId){bey.lastSeq=-1;bey.launchRound=0;bey.battleDone=false}
 if(room.seq!=null&&room.seq<bey.lastSeq)return; // 舊輪詢回應不蓋新狀態（誤報對方沒發射主因）
 if(room.seq!=null)bey.lastSeq=room.seq;
 if(bey.phase==='battle'&&room.phase!=='battle'&&!force&&!bey.battleDone){
  bey.pvp.pendingView=j;return; // 動畫播完再套用下一階段，不劇透比分
 }
 bey.pvp.state='room';bey.pvp.roomId=room.id;bey.pvp.myIndex=room.myIndex;
 bey.pvp.players=room.players;bey.pvp.escrow=room.escrow;bey.pvp.deadline=room.deadline;
 bey.pvp.submitted=!!(room.players[room.myIndex]&&room.players[room.myIndex].submitted)
  ||(bey.launchRound===room.round&&bey.pvp.submitted&&room.phase==='pick'); // 本局已上報發射不被舊狀態打回
 if(room.escrow&&!bey.pvp.appliedSettle)window.__beyPvpLock=true;
 if(room.phase==='battle'&&room.result){
  if(room.result.round!==bey.pvp.lastBattleRound){
   bey.pvp.lastBattleRound=room.result.round;
   bey.round=room.result.round;
   beyStartPvpBattle(room);
  }
  return;
 }
 if(room.phase==='done'){beyApplyDone(room);return}
 if(room.phase==='aborted'){beyApplyAbort(room);return}
 // pick
 bey.myReady=!!(room.players[room.myIndex]&&room.players[room.myIndex].ready);
 bey.oppReady=!!(room.players[1-room.myIndex]&&room.players[1-room.myIndex].ready);
 if(bey.phase==='count'){bey.round=room.round;return} // 倒數中不被poll打斷
 const _me=room.players[room.myIndex];
 if(_me&&_me.shootAt&&_me.countId&&_me.countId!==bey.countId&&!bey.pvp.submitted){
  // 雙方都確定：伺服器同步Shoot時刻，兩邊一起3,2,1 Go Shoot
  bey.round=room.round;bey.score=room.score.slice();bey.fouls=(room.fouls||[0,0]).slice();
  bey.slot=room.slot||0;beySyncMine();
  beyStartCountdown(performance.now()+(_me.shootAt-room.serverTime),_me.countId);
  return;
 }
 bey.phase='pick';bey.round=room.round;bey.score=room.score.slice();bey.st=null;bey.fouls=(room.fouls||[0,0]).slice();
 bey.slot=room.slot||0;bey.reorder=!!room.reorder;
 bey.deckLocked=!!room.escrow&&!room.reorder;if(room.reorder)bey.editSlot=bey.slot;
 beySyncMine();
 const opp=room.players[1-room.myIndex];
 const secs=Math.max(0,Math.ceil((room.deadline-Date.now())/1000));
 bey.msg=bey.pvp.submitted?(opp.submitted?'✅ 雙方都已發射，開打！':'⏳ 你已發射 ✅，等 '+opp.name+' 發射…')
  :(opp.submitted?'⚡ '+opp.name+' 已發射 ✅，按確定後倒數發射！'
   :bey.myReady&&!bey.oppReady?'✅ 你已確定上場（3顆順序鎖定），等 '+opp.name+' 確定，兩邊都確定才倒數'
   :bey.oppReady&&!bey.myReady?'⚡ '+opp.name+' 已確定上場，排好3顆順序按「確定上場陀螺」'
   :bey.myReady&&bey.oppReady?'✅ 雙方都確定，倒數開始！'
   :room.reorder?'🔀 3回合未分勝負，重新排3顆順序再發射！對手 '+opp.name
   :room.escrow?'🌀 第'+room.round+'局・第'+((room.slot||0)+1)+'顆出戰，發射！對手 '+opp.name+' 等待發射'
               :'👥 配對成功！對手 '+opp.name+'，排好3顆順序，雙方發射才扣注 '+fmt(BEY_STAKE))
  +'（'+secs+'秒）';
 if(room.foulMsg)bey.msg=room.foulMsg+'・'+bey.msg;
 const sig=JSON.stringify([room.seq,room.phase,room.round,room.slot,room.reorder,room.players,room.escrow,room.score,room.fouls,room.foulMsg,Math.ceil(secs/5)]);
 if(sig!==bey.pvp.sig||force){bey.pvp.sig=sig;if(bey.phase!=='count')renderBey()}
}
function beyApplyAbort(room){
 beyStopPoll();window.__beyPvpLock=false;
 if(room.myBalance!=null&&bey.pvp.escrow){wallet.balance=room.myBalance;saveWallet()}
 bey.pvp.escrow=false;bey.phase='aborted';bey.score=room.score.slice();
 bey.msg='🌀 '+(room.abortReason||'這場取消，沒扣錢');
 renderBey();
}
function beyApplyDone(room){
 beyStopPoll();
 bey.phase='done';bey.score=room.score.slice();bey.round=room.round;
 if(!bey.pvp.appliedSettle){
  bey.pvp.appliedSettle=true;
  const win=room.winner===bey.pvp.myIndex;
  const net=win?room.net:-BEY_STAKE;
  window.__beyPvpLock=false;
  if(room.myBalance!=null)wallet.balance=room.myBalance;
  let refill='';
  if(wallet.balance<=0){wallet.balance=50000;refill='・💝 沒錢了免費補滿 '+fmt(50000)}
  saveWallet();settledKeys.add(room.id);
  recordStat('戰鬥陀螺X',net); // 福利buff/自動廣播/名片同套
  const title=(win?'🏆 你贏整場 ':'💥 '+room.winnerName+' 贏整場 ')+room.score[0]+' : '+room.score[1];
  bey.msg=title+(room.settleReason?'・'+room.settleReason:'')
   +'・淨'+(net>0?'贏 +':'輸 −')+fmt(Math.abs(net))+refill;
  if(win){coinBurst();sfx('win')}
  toast('<div class="settleAmt '+(net>0?'win':'lose')+'">'+(net>0?'+':'−')+fmt(Math.abs(net))+'</div>'
   +'<div class="settleLabel">🌀 戰鬥陀螺X PvP・'+title+'</div>'
   +'<div class="settleFormula">固定下注 '+fmt(BEY_STAKE)+'・先到4分・錢包 '+fmt(wallet.balance)+'</div>');
 }
 renderBey();
}
function beyStartPvpBattle(room){
 const r=room.result,rng=beySeedRng(r.seed);
 const builds=r.builds||r.cfgIds.map(id=>({cfgId:id}));
 const cfgA=beyBuildById(builds[0].cfgId,builds[0].ratchet,builds[0].bit);
 const cfgB=beyBuildById(builds[1].cfgId,builds[1].ratchet,builds[1].bit);
 bey.st={tops:[beyNewTop(cfgA,0,r.powers[0],rng),beyNewTop(cfgB,1,r.powers[1],rng)],
  t:0,done:false,winner:-1,finish:'',points:0,events:[]};
 bey.phase='battle';bey.fx=[];bey.battleDone=false;
 bey.msg='Shoot！'+room.players[0].name+' '+cfgA.combo+' VS '+room.players[1].name+' '+cfgB.combo;
 renderBey();
 beyAnimate(rng,()=>{
  const winRound=r.winner===bey.pvp.myIndex;
  bey.score=r.score.slice();bey.slot=r.slot||0;beySyncMine();
  const roundTitle=r.draw?'🤝 平手！同編號第'+((r.slot||0)+1)+'顆重新再戰'
   :(winRound?'🎉 你':'💥 '+room.players[r.winner].name)
   +' '+beyFinishName(r.finish)+' +'+r.points+'分';
  bey.msg=roundTitle+'・比分 '+r.score[0]+' : '+r.score[1];
  drawBeyArena();
  const m=document.querySelector('.beyMsg');if(m)m.textContent=bey.msg;
  bey.battleDone=true; // 動畫播完：之後輪詢可直接套用下一局，不卡在對戰中
  (async()=>{for(let k=0;k<5;k++){const j=await beyApi('ack');
    if(j&&j.ok){beyApplyView(j,true);if(bey.phase!=='battle')return}
    await new Promise(r=>setTimeout(r,700))}
   const pending=bey.pvp.pendingView;bey.pvp.pendingView=null;
   if(pending)beyApplyView(pending,true)})();
 });
}
function beyAnimate(rng,onDone){
 let last=performance.now(),acc=0;
 const frame=now=>{
  if(!bey||bey.phase!=='battle')return;
  acc+=Math.min(0.05,(now-last)/1000);last=now;
  while(acc>=1/60&&(!bey.st.done||(bey.st.fall&&!bey.st.fallDone))){beyStep(bey.st,1/60,rng);acc-=1/60}
  bey.st.events.splice(0).forEach(ev=>{
   if(ev.kind==='hit'){sfx('card');bey.fx.push({x:ev.x,y:ev.y,t:0,power:ev.power})}
   if(ev.kind==='dash'){const sides=beySides();
    bey.msg='⚡ '+sides[ev.who].cfg.name+' 極限衝刺！';
    const m=document.querySelector('.beyMsg');if(m)m.textContent=bey.msg}
   if(ev.kind==='burst'){sfx('register');
    const tp=bey.st.tops[ev.who];bey.fx.push({x:tp.x,y:tp.y,t:0,power:2.2,burst:true})}
   if(ev.kind==='over'||ev.kind==='xtreme')sfx('register');
  });
  drawBeyArena();
  if(bey.st.done&&(!bey.st.fall||bey.st.fallDone)){onDone();return}
  beyRaf=requestAnimationFrame(frame);
 };
 beyRaf=requestAnimationFrame(frame);
}
function beyLaunchBtn(){
 if(!bey||bey.phase==='battle')return;
 if(bey.mode==='ai'&&bey.phase==='done'){
  bey.score=[0,0];bey.round=1;bey.betPlaced=false;bey.phase='pick';bey.st=null;bey.fouls=[0,0];bey.countTxt='';bey.myReady=false;bey.aiReady=false;bey.oppReady=false;
  bey.slot=0;bey.cycle=0;bey.deckLocked=false;bey.reorder=false;
  bey.aiOpp=drawAiOpponents(1)[0];bey.aiDeck=beyAiDeck();beySyncMine();
  bey.msg='🤖 '+bey.aiOpp.name+' 進來了！新的一場3on3，排好3顆順序先到4分';
  renderBey();return}
 if(bey.phase==='pick'){beyConfirmReady();return}
 if(bey.phase==='count'){beyChargeTap();return}
}
/* v2.9.52 官方口令：3,2,1 Go Shoot大字；Shoot前後1秒內按發射，太早/太晚=發射失誤，兩次失誤對手+1分 */
function beyCountShow(txt,kind){
 bey.countTxt=txt;bey.countKind=kind||'';
 const ov=document.querySelector('.beyCountOverlay');
 if(ov){ov.innerHTML='<div><div class="beyCountTxt '+bey.countKind+'">'+txt+'</div>'
  +(bey.phase==='count'?'<div class="beyChargeBig">集氣 '+Math.round(bey.charge)+'%</div>':'')+'</div>'}
 else renderBey();
}
function beyBeep(f,d){if(typeof beep==='function')beep(f,d||.12)}
function beyConfirmReady(){ // 雙方先按確定鎖定3顆順序，兩邊都確定才開始倒數
 if(!bey||bey.phase!=='pick'||bey.myReady)return;
 if(bey.mode==='ai'){
  if(!bey.betPlaced){
   if(wallet.balance<BEY_STAKE){toast('<div class="settleLabel">錢不夠下注 '+fmt(BEY_STAKE)+'</div>');renderBey();return}
   if(!window.__walletDebit(BEY_STAKE)){renderBey();return} // 整場只扣一次注，失誤判分也照算
   bey.betPlaced=true;bey.id='bey-'+Date.now()+'-'+Math.random().toString(36).slice(2,7);
  }
  bey.myReady=true;bey.aiReady=false;bey.deckLocked=true;bey.pickerOpen=false;
  bey.msg='✅ 你已確定上場（3顆順序鎖定），等 '+bey.aiOpp.name+' 確定…';renderBey();sfx('chip');
  setTimeout(()=>{if(!bey||bey.mode!=='ai'||bey.phase!=='pick'||!bey.myReady)return;
   bey.aiReady=true;bey.oppReady=true;
   bey.msg='✅ 雙方都確定上場，倒數開始！';beyStartCountdown()},700);
  return;
 }
 if(bey.pvp.submitted)return;
 bey.myReady=true;bey.deckLocked=true;bey.pickerOpen=false;
 bey.msg='✅ 你已確定上場（3顆順序鎖定），等對手確定，兩邊都確定才倒數…';renderBey();sfx('chip');
 (async()=>{for(let k=0;k<5;k++){const j=await beyApi('ready');
    if(j&&j.ok){beyApplyView(j,true);return}
    if(!bey||bey.mode!=='pvp'||bey.phase==='count')return;
    await new Promise(r=>setTimeout(r,700))}
  if(bey&&bey.mode==='pvp'&&bey.phase==='pick'){bey.myReady=false;
   bey.msg='🌀 連不上雲端，再按一次確定上場';renderBey()}})();
}
function beyStartCountdown(shootAtLocal,countId){
 if(!bey||bey.phase!=='pick')return;
 if(bey.mode==='pvp'&&bey.pvp.submitted)return;
 bey.phase='count';bey.deckLocked=true;bey.reorder=false;bey.pickerOpen=false;bey.shootDelta=null;bey.charge=40;bey.lastTapAt=0;bey.shootShown=false;
 bey.countId=countId||('c'+Date.now()+'-'+Math.random().toString(36).slice(2,7));
 bey.shootAt=shootAtLocal||(performance.now()+3200); // 3,2,1,Go 各0.8秒，Shoot瞬間發射
 bey.msg='📣 雙方都確定鎖定！3・2・1連打集氣→Go→Shoot發射，力道看連打集氣，集越多越強！';
 const _remain=bey.shootAt-performance.now();
 bey.countTxt=_remain>2400?'3':_remain>1600?'2':_remain>800?'1':_remain>0?'Go':'Shoot!';
 bey.countKind=bey.countTxt==='Go'?'go':bey.countTxt==='Shoot!'?'shoot':'';
 renderBey();beyBeep(bey.countTxt==='Shoot!'?1320:660,.14);
 const steps=[[800,'2','',660],[1600,'1','',660],[2400,'Go','go',880],[3200,'Shoot!','shoot',1320]];
 let shown=steps.filter(st=>performance.now()-(bey.shootAt-3200)>=st[0]).length;
 clearInterval(beyPowerTimer);
 let lastTick=performance.now();
 beyPowerTimer=setInterval(()=>{
  if(!bey||bey.phase!=='count'){clearInterval(beyPowerTimer);return}
  const now=performance.now(),el=now-(bey.shootAt-3200);
  bey.charge=Math.max(35,bey.charge-(now-lastTick)/1000*5);lastTick=now; // 集氣慢慢漏，連點才衝得高
  beyChargeUI();
  while(shown<steps.length&&el>=steps[shown][0]){
   beyCountShow(steps[shown][1],steps[shown][2]);beyBeep(steps[shown][3],steps[shown][1]==='Shoot!'?.3:.14);shown++}
  if(now>=bey.shootAt&&!bey.shootShown){ // Shoot瞬間判斷
   bey.shootShown=true;
   if(bey.lastTapAt&&bey.lastTapAt>=bey.shootAt-1000){beyLaunchNow()} // Shoot前1秒內還在連點集氣：Shoot瞬間發射
   else if(bey.lastTapAt){clearInterval(beyPowerTimer);beyFoul('太早')} // 太早停手（最後點擊早於Shoot前1秒）
   // 完全沒點：等Shoot後1秒內補點，逾時太晚失誤
  }
  if(bey.phase==='count'&&now>bey.shootAt+1000){clearInterval(beyPowerTimer);beyFoul('太晚')}
 },40);
}
function beyChargeUI(){
 const bar=document.querySelector('.beyPower i'),lab=document.querySelector('.beyPower span');
 if(bar)bar.style.width=Math.round(Math.min(100,bey.charge))+'%';
 if(lab)lab.textContent='集氣力道 '+Math.round(bey.charge)+'%・快速連點發射鈕！';
 const btn=document.querySelector('.beyLaunch');
 if(btn&&bey.phase==='count')btn.textContent='🌀 連點集氣！力道 '+Math.round(bey.charge)+'%';
 const big=document.querySelector('.beyChargeBig');
 if(big)big.textContent='集氣 '+Math.round(bey.charge)+'%'; // 集氣數值跟著連打增加即時顯示
}
function beyChargeTap(){ // 快速連點發射鈕集氣，Shoot時看力道，集越多越強
 if(!bey||bey.phase!=='count')return;
 const now=performance.now();
 bey.lastTapAt=now;
 bey.charge=Math.min(104,bey.charge+3); // 每點+3%，上限104%
 beyChargeUI();beyBeep(900+bey.charge*4,.04);
 if(now>bey.shootAt&&now<=bey.shootAt+1000)beyLaunchNow(); // Shoot後1秒內補點：馬上發射（力道已漏一些）
}
function beyLaunchNow(){
 if(!bey||bey.phase!=='count')return;
 clearInterval(beyPowerTimer);
 const delta=(performance.now()-bey.shootAt)/1000;
 bey.shootDelta=delta;
 bey.power=Math.max(0.35,Math.min(1.04,bey.charge/100)); // Shoot時集氣量=發射力道
 beyCountShow('Shoot!','shoot');beyBeep(1320,.25);sfx('chip');
 setTimeout(()=>{if(bey){bey.countTxt='';const ov=document.querySelector('.beyCountOverlay');if(ov)ov.remove()}},650);
 if(bey.mode==='pvp'){ // 提交發射，伺服器判定；雙方都提交才扣注開打
  bey.phase='pick';bey.pvp.submitted=true;bey.launchRound=bey.round;
  bey.msg='⏳ Shoot集氣力道'+Math.round(bey.power*100)+'% 已發射 ✅，等對手發射…';renderBey();
  const pw=Math.round(bey.power*1000)/1000,lr=bey.round;
  (async()=>{for(let k=0;k<5;k++){const j=await beyApi('launch',{power:pw});
    if(j&&j.ok){beyApplyView(j,true);return}
    if(!bey||bey.mode!=='pvp'||bey.round!==lr)return;
    bey.msg='⏳ 發射上報中…（自動重試）';const m=document.querySelector('.beyMsg');if(m)m.textContent=bey.msg;
    await new Promise(r=>setTimeout(r,700))}
   if(bey&&bey.mode==='pvp'&&bey.round===lr){bey.pvp.submitted=false;bey.launchRound=0;bey.myReady=false;
    bey.msg='🌀 連不上雲端，再按一次確定上場';renderBey()}})();
  return;
 }
 const aiPower=0.86+Math.random()*0.18; // AI發射力道86%–104%，集氣衝高才有優勢
 bey.st={tops:[beyNewTop(bey.mine,0,bey.power,Math.random),
               beyNewTop(bey.ai,1,aiPower,Math.random)],
  t:0,done:false,winner:-1,finish:'',points:0,events:[]};
 bey.phase='battle';bey.fx=[];bey.fouls=[0,0];
 bey.msg='Shoot！'+curName+' '+bey.mine.combo+' VS '+bey.aiOpp.name+' '+bey.ai.combo
  +'・集氣力道'+Math.round(bey.power*100)+'%';
 renderBey();
 beyAnimate(Math.random,beyRoundDone);
}
function beyFoul(kind){ // 太早/太晚發射失誤；兩次失誤對手+1分（官方）
 if(!bey)return;
 beyBeep(220,.3);sfx('card');
 beyCountShow('⚠️ '+kind+'發射失誤！','foul');
 setTimeout(()=>{if(bey&&bey.phase!=='count'){bey.countTxt='';const ov=document.querySelector('.beyCountOverlay');if(ov)ov.remove()}},1400);
 if(bey.mode==='pvp'){
  bey.phase='pick';bey.myReady=false;
  const cid=bey.countId,lr=bey.round;
  bey.msg='⚠️ '+kind+'發射失誤！上報中…';renderBey();
  (async()=>{for(let k=0;k<5;k++){const j=await beyApi('foul',{kind,countId:cid});
     if(j&&j.ok){beyApplyView(j,true);return}
     if(!bey||bey.mode!=='pvp')return;
     await new Promise(r=>setTimeout(r,700))}
   if(bey&&bey.mode==='pvp'&&bey.round===lr){bey.msg='⚠️ '+kind+'發射失誤（連不上雲端，未計）・再按確定上場';renderBey()}})();
  return;
 }
 bey.fouls[0]=(bey.fouls[0]||0)+1;
 if(bey.fouls[0]<2){
  bey.phase='pick';bey.myReady=false;bey.aiReady=false;bey.oppReady=false;
  bey.msg='⚠️ '+kind+'發射失誤（'+bey.fouls[0]+'/2）・再按「確定上場」，雙方確定後連點集氣到Shoot！';
  renderBey();return;
 }
 // 兩次失誤：對手+1分，這局結束換下一顆
 bey.fouls=[0,0];bey.score[1]+=1;bey.myReady=false;bey.aiReady=false;bey.oppReady=false;
 const title='⚠️ 兩次發射失誤，'+bey.aiOpp.name+' +1分';
 if(bey.score[1]>=4){beySettle(title);return}
 bey.phase='pick';bey.round++;bey.cycle++;
 if(bey.cycle>=3){bey.cycle=0;bey.slot=0;bey.deckLocked=false;bey.reorder=true;
  bey.aiDeck.sort(()=>Math.random()-0.5);beySyncMine();
  bey.msg=title+'・比分 '+bey.score[0]+' : '+bey.score[1]+'・🔀 3回合未分，重新排3顆順序再發射';
 }else{bey.slot=bey.cycle;beySyncMine();
  bey.msg=title+'・比分 '+bey.score[0]+' : '+bey.score[1]+'・第'+(bey.slot+1)+'顆出戰，發射下一局'}
 renderBey();
}
function drawBeyTop(ctx,tp,cx,cy,scale){
 const c=tp.cfg,sink=tp.sink||0,r=0.135*scale*(1-0.55*sink); // 掉進洞縮小下沉
 const x=cx+tp.x*scale,y=cy+tp.y*scale;
 const team=tp.team==='red'?'#e23b3b':'#2470e0'; // 自己藍、對手紅
 const teamDark=tp.team==='red'?'#7a1414':'#123a7a';
 ctx.save();ctx.translate(x,y);if(sink)ctx.globalAlpha=1-0.3*sink;
 ctx.fillStyle='rgba(0,0,0,.45)';ctx.beginPath();ctx.ellipse(4,r*0.5,r*1.02,r*0.46,0,0,7);ctx.fill();
 if(tp.burstDone){ // 爆裂：刃/固鎖/軸心三件散開
  [[-r*1.6,-r*0.8,team],[r*1.5,-r*0.5,'#ffd76a'],[0,r*1.2,'#c0c8d8']].forEach(p=>{
   const mg=ctx.createRadialGradient(p[0]-r*0.2,p[1]-r*0.2,r*0.1,p[0],p[1],r*0.6);
   mg.addColorStop(0,'#ffffff');mg.addColorStop(0.35,p[2]);mg.addColorStop(1,'#22222c');
   ctx.fillStyle=mg;ctx.beginPath();ctx.arc(p[0],p[1],r*0.55,0,7);ctx.fill();
   ctx.strokeStyle='#16161e';ctx.lineWidth=3;ctx.stroke()});
  ctx.restore();
 }else{
 ctx.rotate(tp.angle);
 for(let k=0;k<c.teeth;k++){const a=k/c.teeth*Math.PI*2; // 刃齒=隊伍色，一眼分清
  ctx.save();ctx.rotate(a);
  const mg=ctx.createLinearGradient(0,-r*0.4,r*1.2,r*0.4);
  mg.addColorStop(0,'#f4f7ff');mg.addColorStop(0.3,team);mg.addColorStop(1,teamDark);
  ctx.fillStyle=mg;
  ctx.beginPath();ctx.moveTo(r*0.5,-r*0.36);ctx.lineTo(r*1.22,0);ctx.lineTo(r*0.5,r*0.36);
  ctx.closePath();ctx.fill();ctx.strokeStyle='rgba(10,10,16,.65)';ctx.lineWidth=2;ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=2;
  ctx.beginPath();ctx.moveTo(r*0.55,-r*0.3);ctx.lineTo(r*1.14,-r*0.03);ctx.stroke();
  ctx.restore()}
 let g=ctx.createRadialGradient(-r*0.3,-r*0.3,r*0.1,0,0,r*0.88);
 g.addColorStop(0,'#ffffff');g.addColorStop(0.28,team);g.addColorStop(0.78,teamDark);g.addColorStop(1,'#14141c');
 ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r*0.84,0,7);ctx.fill();
 ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
 // 內圈保留刃本身顏色
 g=ctx.createRadialGradient(-r*0.15,-r*0.15,r*0.05,0,0,r*0.56);
 g.addColorStop(0,'#ffffff');g.addColorStop(0.4,c.color);g.addColorStop(1,'#22222c');
 ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r*0.54,0,7);ctx.fill();ctx.stroke();
 ctx.strokeStyle='rgba(20,20,28,.55)';ctx.lineWidth=3;
 for(let k=0;k<12;k++){const a=k/12*Math.PI*2;
  ctx.beginPath();ctx.moveTo(Math.cos(a)*r*0.44,Math.sin(a)*r*0.44);
  ctx.lineTo(Math.cos(a)*r*0.53,Math.sin(a)*r*0.53);ctx.stroke()}
 g=ctx.createRadialGradient(-r*0.08,-r*0.08,2,0,0,r*0.28);
 g.addColorStop(0,'#ffffff');g.addColorStop(0.55,'#aeb8cc');g.addColorStop(1,'#3a4256');
 ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,r*0.27,0,7);ctx.fill();ctx.stroke();
 ctx.fillStyle='rgba(255,255,255,.9)';ctx.beginPath();ctx.arc(-r*0.09,-r*0.1,r*0.07,0,7);ctx.fill();
 if(tp.spin>8){ctx.strokeStyle='rgba(255,255,255,'+Math.min(0.55,tp.spin/200)+')';
  ctx.lineWidth=r*0.17;ctx.lineCap='round';
  ctx.beginPath();ctx.arc(0,0,r*1.04,tp.angle*0.3,tp.angle*0.3+2.3);ctx.stroke();
  ctx.strokeStyle=team;ctx.globalAlpha=Math.min(0.55,tp.spin/220);
  ctx.beginPath();ctx.arc(0,0,r*1.16,tp.angle*0.3+3.1,tp.angle*0.3+4.6);ctx.stroke();ctx.globalAlpha=1}
 ctx.restore();
 }
 // 名字標籤（隊伍色藥丸＋白字）＋轉速條，位置由 drawBeyArena 防重疊調整
 const label=tp.label||'';
 ctx.font='900 '+Math.max(17,Math.round(scale*0.052))+'px sans-serif';
 const tw=ctx.measureText(label).width+22,lx=Math.max(4,Math.min(cx*2-tw-4,x-tw/2));
 const ly=Math.max(4,(tp.labelY!=null?tp.labelY:y-r*2.35));
 ctx.fillStyle=team;ctx.strokeStyle='#fff';ctx.lineWidth=2.5;
 ctx.beginPath();ctx.roundRect(lx,ly,tw,30,15);ctx.fill();ctx.stroke();
 ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.fillText(label,lx+tw/2,ly+16);
 const w=r*2.1,bx=x-w/2,by=ly+34;
 ctx.fillStyle='rgba(0,0,0,.65)';ctx.fillRect(bx-2,by-2,w+4,12);
 ctx.fillStyle=team;ctx.fillRect(bx,by,w*Math.max(0,Math.min(1,tp.spin/100)),8);
}
function drawBeyArena(){
 const cv=$('beyCanvas');if(!cv||!bey)return;
 const ctx=cv.getContext('2d'),S=cv.width,cx=S/2,cy=S/2,scale=S*0.40;
 ctx.clearRect(0,0,S,S);
 /* v2.9.48 BX-10 極限衝擊戰鬥盤（照截圖）：透明方形外殼＋淺灰藍碗盤
    ＋綠色齒輪軌道＋左右擊飛口＋下方極限口，俯視真實感 */
 const shell=S*0.465,cut=S*0.11;
 const shellPath=(h,c)=>{ctx.beginPath();
  ctx.moveTo(cx-h+c,cy-h);ctx.lineTo(cx+h-c,cy-h);ctx.lineTo(cx+h,cy-h+c);
  ctx.lineTo(cx+h,cy+h-c);ctx.lineTo(cx+h-c,cy+h);ctx.lineTo(cx-h+c,cy+h);
  ctx.lineTo(cx-h,cy+h-c);ctx.lineTo(cx-h,cy-h+c);ctx.closePath()};
 // 地面影子
 ctx.fillStyle='rgba(0,0,0,.45)';shellPath(shell,cut);
 ctx.save();ctx.translate(0,14);ctx.fill();ctx.restore();
 // 透明外殼本體
 let g=ctx.createLinearGradient(cx-shell,cy-shell,cx+shell,cy+shell);
 g.addColorStop(0,'rgba(240,248,255,.96)');g.addColorStop(0.35,'rgba(196,214,232,.92)');
 g.addColorStop(0.72,'rgba(158,178,204,.94)');g.addColorStop(1,'rgba(214,228,242,.96)');
 shellPath(shell,cut);ctx.fillStyle=g;ctx.fill();
 ctx.strokeStyle='rgba(255,255,255,.95)';ctx.lineWidth=6;ctx.stroke();
 ctx.strokeStyle='rgba(90,115,145,.55)';ctx.lineWidth=2.5;ctx.stroke();
 // 外殼內框（透明蓋邊）
 shellPath(shell*0.93,cut*0.9);ctx.strokeStyle='rgba(255,255,255,.65)';ctx.lineWidth=10;ctx.stroke();
 shellPath(shell*0.885,cut*0.85);ctx.strokeStyle='rgba(110,135,165,.35)';ctx.lineWidth=3;ctx.stroke();
 // 四角黑色卡扣
 [[-1,-1],[1,-1],[-1,1],[1,1],[0,-1],[0,1]].forEach(p=>{
  const px=cx+p[0]*(shell*0.88),py=cy+p[1]*(shell*0.92);
  ctx.save();ctx.translate(px,py);ctx.rotate(p[0]&&p[1]?p[0]*p[1]*Math.PI/4:0);
  ctx.fillStyle='#141a24';ctx.beginPath();ctx.roundRect(-17,-11,34,22,5);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.35)';ctx.fillRect(-17,-11,34,5);ctx.restore()});
 // 淺灰藍碗盤（外高內低）
 g=ctx.createRadialGradient(cx-scale*0.25,cy-scale*0.3,scale*0.08,cx,cy,scale*1.02);
 g.addColorStop(0,'#f4f7fc');g.addColorStop(0.45,'#dbe4f2');g.addColorStop(0.78,'#b9c9de');
 g.addColorStop(0.94,'#93a9c4');g.addColorStop(1,'#7d95b4');
 ctx.fillStyle=g;ctx.beginPath();ctx.arc(cx,cy,scale,0,7);ctx.fill();
 ctx.strokeStyle='rgba(90,115,145,.6)';ctx.lineWidth=3;ctx.stroke();
 [0.84,0.66,0.48,0.3].forEach((f,i)=>{
  ctx.strokeStyle=i%2?'rgba(90,115,145,.20)':'rgba(255,255,255,.55)';
  ctx.lineWidth=scale*0.032;ctx.beginPath();ctx.arc(cx,cy,scale*f,0,7);ctx.stroke()});
 // 中央平坦區
 g=ctx.createRadialGradient(cx-18,cy-22,8,cx,cy,scale*0.24);
 g.addColorStop(0,'#ffffff');g.addColorStop(1,'#c9d6e8');
 ctx.fillStyle=g;ctx.beginPath();ctx.arc(cx,cy,scale*0.21,0,7);ctx.fill();
 ctx.strokeStyle='rgba(120,145,175,.45)';ctx.lineWidth=3;ctx.stroke();
 // 綠色齒輪軌道 Xtreme Line（盤緣一圈，上方有真盤的缺口形狀）
 ctx.strokeStyle='#19b83a';ctx.lineWidth=scale*0.075;ctx.lineCap='butt';
 ctx.beginPath();ctx.arc(cx,cy,scale*0.93,-Math.PI/2+0.34,Math.PI*1.5-0.34);ctx.stroke();
 ctx.strokeStyle='#0d8a28';ctx.lineWidth=3;
 ctx.beginPath();ctx.arc(cx,cy,scale*0.895,-Math.PI/2+0.34,Math.PI*1.5-0.34);ctx.stroke();
 ctx.beginPath();ctx.arc(cx,cy,scale*0.965,-Math.PI/2+0.34,Math.PI*1.5-0.34);ctx.stroke();
 for(let k=0;k<72;k++){const a=k/72*Math.PI*2;
  if(Math.abs(((a+Math.PI/2+Math.PI*3)%(Math.PI*2))-Math.PI)<0.34)continue; // 上方缺口
  ctx.save();ctx.translate(cx+Math.cos(a)*scale*0.93,cy+Math.sin(a)*scale*0.93);ctx.rotate(a+Math.PI/2);
  ctx.fillStyle=k%2?'#22c544':'#12a233';
  ctx.beginPath();ctx.moveTo(-scale*0.02,scale*0.032);ctx.lineTo(-scale*0.011,-scale*0.032);
  ctx.lineTo(scale*0.011,-scale*0.032);ctx.lineTo(scale*0.02,scale*0.032);ctx.closePath();ctx.fill();
  ctx.restore()}
 // 上方缺口兩側綠色凸塊（照BX-10）
 [-1,1].forEach(side=>{const a=-Math.PI/2+side*0.34;
  ctx.save();ctx.translate(cx+Math.cos(a)*scale*0.9,cy+Math.sin(a)*scale*0.9);ctx.rotate(a+Math.PI/2);
  ctx.fillStyle='#19b83a';ctx.beginPath();ctx.roundRect(-scale*0.035,-scale*0.07,scale*0.07,scale*0.14,8);ctx.fill();
  ctx.restore()});
 // 口袋：左右擊飛口＋下方極限口（外殼開口，淺灰藍凹槽）
 // v2.9.51 官方極限盤：擊飛區=極限區兩旁角落袋狀，極限區=中央下方洞
 [[Math.PI/2-0.62,'擊飛袋 Over 2分'],[Math.PI/2+0.62,'擊飛袋 Over 2分'],[Math.PI/2,'極限洞 Xtreme 3分']].forEach(p=>{
  const px=cx+Math.cos(p[0])*scale*1.08,py=cy+Math.sin(p[0])*scale*1.08;
  ctx.save();ctx.translate(px,py);ctx.rotate(p[0]+Math.PI/2);
  const pg=ctx.createLinearGradient(0,-scale*0.15,0,scale*0.15);
  pg.addColorStop(0,'#8fa6c0');pg.addColorStop(0.5,'#c7d4e6');pg.addColorStop(1,'#e8eff8');
  ctx.fillStyle=pg;ctx.beginPath();
  ctx.roundRect(-scale*0.26,-scale*0.13,scale*0.52,scale*0.26,scale*0.09);ctx.fill();
  ctx.strokeStyle='rgba(70,95,125,.75)';ctx.lineWidth=5;ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.8)';ctx.lineWidth=2.5;
  ctx.beginPath();ctx.roundRect(-scale*0.22,-scale*0.095,scale*0.44,scale*0.19,scale*0.07);ctx.stroke();
  // 洞口深處（陀螺掉進去的地方）
  const hg=ctx.createRadialGradient(0,0,2,0,0,scale*0.17);
  hg.addColorStop(0,'rgba(18,28,44,.92)');hg.addColorStop(0.7,'rgba(45,65,92,.75)');hg.addColorStop(1,'rgba(45,65,92,0)');
  ctx.fillStyle=hg;ctx.beginPath();ctx.ellipse(0,0,scale*0.2,scale*0.115,0,0,7);ctx.fill();
  ctx.restore();
  ctx.fillStyle='#33506e';ctx.font='900 '+Math.round(S*0.026)+'px sans-serif';ctx.textAlign='center';
  const lx=cx+Math.cos(p[0])*scale*1.08,ly=cy+Math.sin(p[0])*scale*1.08-scale*0.21;
  ctx.fillText(p[1],lx,ly);});
 // 透明蓋反光（斜向白光帶，壓在盤面上但不遮陀螺：陀螺後畫）
 ctx.save();shellPath(shell,cut);ctx.clip();
 const rg=ctx.createLinearGradient(cx-shell,cy-shell,cx+shell*0.4,cy+shell*0.2);
 rg.addColorStop(0,'rgba(255,255,255,.5)');rg.addColorStop(0.28,'rgba(255,255,255,.08)');
 rg.addColorStop(0.45,'rgba(255,255,255,0)');rg.addColorStop(0.72,'rgba(255,255,255,.16)');
 rg.addColorStop(1,'rgba(255,255,255,0)');
 ctx.fillStyle=rg;ctx.fillRect(cx-shell,cy-shell,shell*2,shell*2);
 ctx.restore();
 const _sides=beySides();
 const tops=bey.st?bey.st.tops:[
  {cfg:_sides[0].cfg,x:-0.62,y:0,spin:100,angle:0.6,burstDone:false},
  {cfg:_sides[1].cfg,x:0.62,y:0,spin:100,angle:-0.6,burstDone:false}];
 tops.forEach((tp,i)=>{tp.team=_sides[i].team;tp.label=_sides[i].playerName+(_sides[i].isMe?'（你）':'')});
 // 名字標籤防重疊：太近時一上一下錯開
 tops.forEach(tp=>{tp.labelY=cy+tp.y*scale-0.135*scale*2.35});
 if(Math.abs(tops[0].x-tops[1].x)*scale<190&&Math.abs(tops[0].labelY-tops[1].labelY)<48){
  const hi=tops[0].y<=tops[1].y?0:1;tops[hi].labelY-=52;tops[1-hi].labelY+=6;}
 // 碰撞火花
 (bey.fx||[]).forEach(f=>{f.t+=0.055;
  const fx=cx+f.x*scale,fy=cy+f.y*scale,alpha=Math.max(0,1-f.t*2.2);
  const fg=ctx.createRadialGradient(fx,fy,2,fx,fy,44*(0.5+f.power));
  fg.addColorStop(0,'rgba(255,255,230,'+(0.85*alpha)+')');
  fg.addColorStop(0.4,'rgba(255,190,60,'+(0.55*alpha)+')');
  fg.addColorStop(1,'rgba(255,120,30,0)');
  ctx.fillStyle=fg;ctx.beginPath();ctx.arc(fx,fy,44*(0.5+f.power),0,7);ctx.fill();
  ctx.strokeStyle='rgba(255,224,120,'+alpha+')';ctx.lineWidth=3.5;ctx.lineCap='round';
  for(let k=0;k<(f.burst?14:8);k++){const a=k*0.785+f.t*5,len=(30+f.power*26)*(0.6+f.t);
   ctx.beginPath();ctx.moveTo(fx,fy);
   ctx.lineTo(fx+Math.cos(a)*len,fy+Math.sin(a)*len);ctx.stroke()}});
 bey.fx=(bey.fx||[]).filter(f=>f.t<0.5);
 tops.forEach(tp=>drawBeyTop(ctx,tp,cx,cy,scale));
}
function beyRoundDone(){
 if(!bey||bey.phase!=='battle'||!bey.st.done)return;
 if(bey.st.draw){ // 官方：平手同編號重打，不計分、不換顆
  bey.phase='pick';
  bey.msg='🤝 平手！同編號第'+(bey.slot+1)+'顆重新再戰・比分 '+bey.score[0]+' : '+bey.score[1];
  drawBeyArena();
  setTimeout(()=>{if(bey&&bey.mode==='ai'&&bey.phase==='pick')renderBey()},900);
  const m=document.querySelector('.beyMsg');if(m)m.textContent=bey.msg;return}
 const winRound=bey.st.winner===0,pts=bey.st.points||1;
 bey.score[bey.st.winner]+=pts;
 const finishName={'停轉':'停轉','擊飛':'擊飛 Over Finish','極限':'極限 Xtreme Finish','爆裂':'爆裂 Burst Finish','判定':'判定'}[bey.st.finish]||bey.st.finish;
 const roundTitle=(winRound?'🎉 你':'💥 '+bey.aiOpp.name)+' '+finishName+' +'+pts+'分';
 if(bey.score[0]>=4||bey.score[1]>=4){beySettle(roundTitle);return}
 bey.phase='pick';bey.round++;bey.cycle++;bey.fouls=[0,0];bey.myReady=false;bey.aiReady=false;bey.oppReady=false;
 if(bey.cycle>=3){ // 官方：3回合未分，重新排列順序繼續
  bey.cycle=0;bey.slot=0;bey.deckLocked=false;bey.reorder=true;
  bey.aiDeck.sort(()=>Math.random()-0.5);beySyncMine();
  bey.msg=roundTitle+'・比分 '+bey.score[0]+' : '+bey.score[1]+'・🔀 3回合未分，重新排3顆順序再發射';
 }else{bey.slot=bey.cycle;beySyncMine();
  bey.msg=roundTitle+'・比分 '+bey.score[0]+' : '+bey.score[1]+'・第'+(bey.slot+1)+'顆出戰，發射下一局'}
 drawBeyArena();
 setTimeout(()=>{if(bey&&bey.mode==='ai'&&bey.phase==='pick')renderBey()},900);
 const m=document.querySelector('.beyMsg');if(m)m.textContent=bey.msg;
}
function beySettle(roundTitle){
 bey.phase='done';
 const win=bey.score[0]>=4;
 const rate=payoutRates.bey==null?1:payoutRates.bey;
 const net=win?Math.round(BEY_STAKE*rate):-BEY_STAKE;
 if(win){wallet.balance+=BEY_STAKE+net;saveWallet()} // 下注已先扣，贏退注+贏額
 const title=(win?'🏆 你贏整場 ':'💥 '+bey.aiOpp.name+' 贏整場 ')+bey.score[0]+' : '+bey.score[1];
 bey.msg=roundTitle+'・'+title+'・淨'+(net>0?'贏 +':'輸 −')+fmt(Math.abs(net));
 if(wallet.balance<=0){wallet.balance=50000;saveWallet();
  bey.msg+='・💝 沒錢了免費補滿 '+fmt(50000)}
 bey.betPlaced=false;bey.deckLocked=false;
 settledKeys.add(bey.id);recordStat('戰鬥陀螺X',net);
 // v2.9.46 AI對手是排行榜150位真AI：輸贏±5萬記進他的名片與排行榜（倍率/福利是賭城出，不扣AI）
 recordAiResults([{name:bey.aiOpp.name,game:'戰鬥陀螺X',
  delta:win?-BEY_STAKE:BEY_STAKE,won:!win}]);
 if(win){coinBurst();sfx('win')}
 toast('<div class="settleAmt '+(net>0?'win':'lose')+'">'+(net>0?'+':'−')+fmt(Math.abs(net))+'</div>'
  +'<div class="settleLabel">🌀 戰鬥陀螺X・'+title+'</div>'
  +'<div class="settleFormula">固定下注 '+fmt(BEY_STAKE)+'・先到4分'
  +(win&&rate!==1?'・主管倍率 '+Math.round(rate*100)+'%':'')
  +'・錢包 '+fmt(wallet.balance)+'</div>');
 setTimeout(()=>{if(bey&&bey.phase==='done')renderBey()},1100);
 const m=document.querySelector('.beyMsg');if(m)m.textContent=bey.msg;
 drawBeyArena();
}
window.__openBey=openBey;window.__beyState=()=>bey;

/* ---------- 小瑪莉（台灣經典水果機） ---------- */
const MARI_SYMS=[
 {id:'apple',icon:'🍎',name:'蘋果',odds:5},{id:'orange',icon:'🍊',name:'橘子',odds:10},
 {id:'lemon',icon:'🍋',name:'檸檬',odds:15},{id:'bell',icon:'🔔',name:'鈴鐺',odds:20},
 {id:'melon',icon:'🍉',name:'西瓜',odds:20},{id:'star',icon:'⭐',name:'星星',odds:30},
 {id:'seven',icon:'77',name:'77',odds:40},{id:'bar',icon:'BAR',name:'BAR',odds:50}];
// 外圈 24 格（7x7 周邊）：蘋果多、BAR/77 稀有、2 格小瑪莉送免費連莊
const MARI_CELLS=['apple','orange','miss','lemon','apple','bell','mari',
 'orange','melon','star','lemon','miss',
 'bell','mari','orange','seven','lemon','apple',
 'miss','melon','bell','orange','star','bar'];
// v2.3.8 停燈權重：賠率表不變，權重調到 RTP 約92%（高賠率格停得少、謝謝惠顧格多）
const MARI_PROB={apple:.1766,orange:.0883,lemon:.0589,bell:.0442,melon:.0442,star:.0294,seven:.0221,bar:.0177,mari:.05,miss:.4686};
function mariPickCell(){
 const counts={};MARI_CELLS.forEach(c=>counts[c]=(counts[c]||0)+1);
 let r=Math.random();
 for(let i=0;i<24;i++){const w=MARI_PROB[MARI_CELLS[i]]/counts[MARI_CELLS[i]];r-=w;if(r<=0)return i}
 return 23;
}
window.__mariProb=MARI_PROB;
function mariOdds(sym){return Math.round(sym.odds*payoutRates.mari*10)/10}
window.__mariOdds=mariOdds;
function mariPayout(bets,cellId){
 if(cellId==='mari')return{pay:0,free:true};
 if(cellId==='miss')return{pay:0,free:false,odds:0,bet:0};
 const sym=MARI_SYMS.find(x=>x.id===cellId);
 const bet=bets[cellId]||0;
 const odds=mariOdds(sym);return{pay:Math.round(bet*odds),free:false,odds,bet};
}
window.__mariPayout=mariPayout;window.__mariCells=MARI_CELLS;
let mariBets={},mariSpinning=false,mariLit=-1,mariMsg='點下面水果下注（每按 +100），再按開始！';
function mariTotal(){return Object.values(mariBets).reduce((a,b)=>a+b,0)}
function openMari(){hideCasino();$('mariScreen').classList.remove('hidden');renderMari()}
function cellPos(i){ // 24 格 -> 7x7 周邊座標
 if(i<7)return[i,0]; if(i<12)return[6,i-6]; if(i<19)return[18-i,6]; return[0,24-i];
}
function renderMari(){
 const s=$('mariScreen');if(!s)return;
 const cells=MARI_CELLS.map((id,i)=>{
  const sym=MARI_SYMS.find(x=>x.id===id),pos=cellPos(i);
  const inner=id==='miss'?'<span style="font-size:.58em;font-weight:900;color:#8a6238">謝謝<br>惠顧</span>'
   :id==='mari'?'<span style="font-size:.62em;font-weight:900">小瑪莉</span><small>免費連莊</small>'
   :(id==='bar'?'<span class="slotBar" style="font-size:.5em">BAR</span>':id==='seven'?'<span class="slotSeven">77</span>':sym.icon)
   +'<small>'+mariOdds(sym)+'倍</small>';
  return '<div class="mariCell'+(id==='mari'?' mariSpecial':'')+(i===mariLit?' lit':'')
   +'" style="grid-column:'+(pos[0]+1)+';grid-row:'+(pos[1]+1)+'">'+inner+'</div>'}).join('');
 s.innerHTML='<button class="btn exitBtn" id="mariBack">🚪 回大廳</button><h1 class="mariTitle">🍎 小瑪莉台</h1>'
  +'<div class="mariCab"><div class="mariLed">'
  +'<div><small>💰 錢包 CREDIT</small><b>'+wallet.balance+'</b></div>'
  +'<div><small>🎯 總下注 BET</small><b>'+mariTotal()+'</b></div></div>'
  +'<div class="mariGrid">'+cells
  +'<div class="mariCenter"><div class="big">🍎⭐🍉</div><b>小瑪莉</b>'
  +'<span>'+mariMsg+'</span></div></div>'
  +'<div class="mariBets">'+MARI_SYMS.map(sym=>
    '<button class="btn mariBetBtn" data-mari="'+sym.id+'" '+(mariSpinning?'disabled':'')+'>'
    +'<span>'+(sym.id==='bar'?'<span class="slotBar" style="font-size:15px">BAR</span>':sym.id==='seven'?'<span class="slotSeven">77</span>':sym.icon+' '+sym.name)+'</span>'
    +'<small>'+mariOdds(sym)+' 倍</small><span class="amt">'+(mariBets[sym.id]?fmt(mariBets[sym.id]):'')+'</span></button>').join('')
  +'</div>'
  +'<div class="row" style="margin-top:12px">'
  +'<button class="btn ghost" id="mariClear" '+(mariSpinning?'disabled':'')+'>清除下注</button>'
  +'<button class="btn primary" id="mariStart" style="min-height:68px;font-size:25px" '+(mariSpinning?'disabled':'')+'>▶ 開始跑燈</button></div>'
  +'<div class="slotPay mariPay">燈停哪格賠那格：下注×倍率・停小瑪莉免費連莊</div></div>';
 s.querySelectorAll('[data-mari]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.mari;
  if(mariTotal()+100>wallet.balance){toast('<div class="settleLabel">錢不夠再加注了</div>');return}
  mariBets[id]=(mariBets[id]||0)+100;
  if(typeof beep==='function')beep(880,.05);
  renderMari()});
 const cl=$('mariClear');if(cl)cl.onclick=()=>{mariBets={};renderMari()};
 const st=$('mariStart');if(st)st.onclick=()=>spinMari(false);
 const bk=$('mariBack');if(bk)bk.onclick=()=>{if(mariSpinning){toast('<div class="settleLabel">🍎 跑完這一燈就回大廳</div>');return}mariBets={};showCasino('mari')}; // 未開跑下注未扣款，離開直接清掉
 updateWalletHUD();
}
function spinMari(free){
 if(mariSpinning)return;
 const total=mariTotal();
 if(total<=0){toast('<div class="settleLabel">先點水果下注，再按開始</div>');return}
 if(!free&&!window.__walletDebit(total)){
  toast('<div class="settleLabel">錢不夠下注 '+fmt(total)+'</div>');
  if(wallet.balance<100)window.__walletRefill();
  renderMari();return;
 }
 mariSpinning=true;
 mariMsg=free?'🎁 小瑪莉連莊，免費再跑！':'跑燈中…';
 renderMari();
 const target=mariPickCell();
 const start=mariLit<0?0:mariLit;
 const steps=24*3+((target-start+24)%24);
 let step=0,delay=42;
 function tick(){
  mariLit=(start+step)%24;
  document.querySelectorAll('.mariCell').forEach((el,i)=>el.classList.toggle('lit',i===mariLit));
  if(typeof beep==='function'&&step%2===0)beep(700+step*4,.03);
  step++;
  if(step>steps){
   mariSpinning=false;
   const cellId=MARI_CELLS[target];
   const res=mariPayout(mariBets,cellId);
   if(res.free){
    mariMsg='🎁 燈停小瑪莉！免費連莊再跑一次';
    toast('<div class="settleAmt win">免費連莊</div><div class="settleLabel">🍎 燈停「小瑪莉」格</div>'
     +'<div class="settleFormula">同一組下注 '+fmt(total)+' 免費再跑一次</div>');
    renderMari();
    setTimeout(()=>spinMari(true),1100);
    return;
   }
   const sym=MARI_SYMS.find(x=>x.id===cellId)||{icon:'🙏',name:'謝謝惠顧',odds:0};const symOdds=sym.odds?mariOdds(sym):0;
   if(res.pay>0){wallet.balance+=res.pay;saveWallet();sfx('win')}
   const net=res.pay-total;
   if(wallet.balance<=0){wallet.balance=50000;saveWallet();
    toast('<div class="settleAmt lose">−'+fmt(total)+'</div>'
     +'<div class="settleLabel">燈停 '+sym.icon+' '+sym.name+'，沒押中</div>'
     +'<div class="settleFormula">💝 沒錢了，賭城免費補你 '+fmt(50000)+'</div>');}
   else toast('<div class="settleAmt '+(net>0?'win':net<0?'lose':'draw')+'">'
    +(net>0?'+':net<0?'−':'±')+fmt(Math.abs(net))+'</div>'
    +'<div class="settleLabel">燈停 '+sym.icon+' '+sym.name+'（'+symOdds+'倍）</div>'
    +'<div class="settleFormula">押 '+sym.name+' '+fmt(res.bet)+' × '+res.odds+' = 賠付 '+fmt(res.pay)
    +'・總下注 '+fmt(total)+'・錢包 '+fmt(wallet.balance)+'</div>');
   if(net>0)coinBurst();recordStat('小瑪莉',net);
   mariMsg='燈停 '+sym.icon+' '+sym.name+(res.pay>0?'，賠付 '+fmt(res.pay)+'！':'，沒押中');
   updateWalletHUD();renderMari();
   return;
  }
  delay=42+Math.pow(step/steps,2.4)*330; // 越跑越慢停下
  setTimeout(tick,delay);
 }
 tick();
}

/* ---------- 輸入：搖桿/點地走/鍵盤 ---------- */

function nameEntry(mode){
 // 爸爸主機/iPad 客端進賭城都先輸入名字：金額依名字存、離開存、再進來恢復
 // mode: 'guest'(iPad掃QR) / 'host-first'(主機第一次) / 'switch'(換名字)
 hideCasino();
 const lobby=$('lobby');if(lobby)lobby.classList.add('hidden');
 let ov=$('guestEntry');
 if(!ov){ov=document.createElement('div');ov.id='guestEntry';document.body.appendChild(ov)}
 const desc=mode==='switch'
  ?'換一個名字就是另一個錢包<br>每個名字第一次進來給 '+fmt(50000)+'，金額跟著名字走'
  :mode==='login'
  ?'輸入你的密碼進賭城<br>還沒設定過密碼的話，這次輸入的就是你的密碼'
  :'輸入你的名字進賭城<br>第一次進來給你 '+fmt(50000)+'，金額會依名字存起來';
 ov.innerHTML='<div class="guestBox"><div style="font-size:64px">🎰</div>'
  +'<h1 style="font-size:38px;margin:4px 0">JJ 賭城</h1>'
  +'<div style="font-size:19px;color:#e8d5ae">'+desc+'</div>'
  +'<input type="text" id="guestName" maxlength="12" value="'+String(curName).replace(/"/g,'&quot;')
  +'" style="margin:14px 0 8px;text-align:center;font-size:28px;min-height:68px">'
  +'<input type="password" id="guestPw" maxlength="32" placeholder="🔑 密碼（至少4字）" autocomplete="current-password"'
  +' style="margin:0 0 6px;text-align:center;font-size:24px;min-height:64px;width:100%">'
  +'<div style="font-size:15px;color:#cbb27f;margin-bottom:10px">第一次自己設定密碼，之後要用同一個密碼；別人打你的名字也進不來</div>'
  +'<div id="guestErr" style="color:#ff8a8a;font-size:17px;min-height:24px;margin-bottom:6px"></div>'
  +'<button class="btn primary" id="guestEnter" style="width:100%;min-height:76px;font-size:28px">▶ 進入賭城</button></div>';
 ov.classList.remove('hidden');
 const inp=$('guestName'),btn=$('guestEnter');
 btn.onclick=async()=>{
  const name=(inp.value||'').trim()||(mode==='guest'?'玩家2':'玩家1');
  const pwEl=$('guestPw'),pw=pwEl?pwEl.value:'',errEl=$('guestErr');
  const fail=msg=>{if(errEl)errEl.textContent=msg;btn.disabled=false;btn.textContent='▶ 進入賭城'};
  if(pw.length<4){fail('密碼至少 4 個字');return}
  btn.disabled=true;btn.textContent='驗證中…';
  // v2.9.5 先驗密碼：雲端有帳號照雲端，連不上/沒雲端照本機；舊玩家這次設定
  const _localProf=profiles[normName(name)];
  const ca=await cloudAuth(name,pw,_localProf&&hasRealWallet(_localProf)
   ?{balance:Math.round(_localProf.balance),skin:_localProf.skin||'jj',
     stats:_localProf.stats||null,welcomed:!!_localProf.welcomed,
     credits:walletCreditIds(_localProf),stockFavs:Array.isArray(_localProf.stockFavs)?_localProf.stockFavs:[],stockFavsAt:_localProf.stockFavsAt||0,stockPhone:!!_localProf.stockPhone,stockPhoneAt:_localProf.stockPhoneAt||0}:null);
  if(ca&&!ca.ok){fail(ca.error);return}
  if(!ca){const lc=await localPwCheck(name,pw);
   if(!lc.ok){fail(lc.error);return}}
  btn.disabled=false;btn.textContent='▶ 進入賭城';
  // 主機第一次輸入名字：舊的未命名錢包金額帶到這個名字，不遺失、不重發
  const snap={balance:wallet.balance,bet:wallet.bet,buyin:wallet.buyin,welcomed:wallet.welcomed};
  const existed=!!profiles[normName(name)];
  const _localReal=existed&&hasRealWallet(_localProf); // 採雲端金額前先記本機是否真錢包
  switchProfile(name);
  if(mode==='host-first'&&!existed){Object.assign(wallet,snap);saveWallet();updateWalletHUD()}
  nameConfirmed=true;
  try{localStorage.setItem('casinoNameConfirmed','1')}catch(e){}
  if(!wallet.pwHash)await localPwSet(name,pw); // 本機也存雜湊（離線驗證）
  markAuthed(name,ca&&ca.token?ca.token:'');
  try{sessionStorage.setItem('casinoPw',pw)}catch(e){} // 本場重登用，不存localStorage
  // v2.9.9 雲端剛重建/佔位50000而本機有真錢包：標待同步補傳，絕不採雲端金額
  if(existed&&hasRealWallet(wallet)&&ca&&ca.player
     &&isPlaceholderWallet(ca.player.balance,ca.player.stats))wallet.pendingSync=true;
  if(ca&&ca.player&&ca.player.stockPhone&&!wallet.stockPhone){wallet.stockPhone=true;wallet.stockPhoneAt=ca.player.stockPhoneAt||Date.now()}
  const _creditGrants=ca?[...(ca.creditsGranted||[]),...(ca.creditsAlready||[])]:[];
  if(ca&&ca.player&&typeof ca.player.balance==='number'
     &&(ca.player.ts||0)>(wallet.updatedAt||0)&&!existed&&!ca.isNew
     &&!isPlaceholderWallet(ca.player.balance,ca.player.stats)){
   wallet.balance=ca.player.balance; // 換裝置登入：雲端金額帶回來
   if(ca.player.skin)wallet.skin=ca.player.skin;
   if(ca.player.stats)wallet.stats=ca.player.stats;}
  else if(ca&&ca.player&&!isPlaceholderWallet(ca.player.balance,ca.player.stats)
     &&((_creditGrants.length&&!hasRealWallet(wallet))
      ||(Math.round(wallet.balance)===50000&&!wallet.stats&&ca.player.balance>50000)
      ||_creditGrants.some(g=>g&&g.target&&!g.admin&&ca.player.balance>=g.target&&wallet.balance<g.target))){
   wallet.balance=ca.player.balance; // 本機是新錢包：採雲端已含充值金額，不再加一次
   if(ca.player.skin)wallet.skin=ca.player.skin;
   if(ca.player.stats)wallet.stats=ca.player.stats;}
  // v2.9.10 充值入帳：本機真錢包補加；新錢包上面已採雲端金額只記已領。提示排在歡迎訊息後
  if(_creditGrants.length)
   applyCreditGrants(_creditGrants,_localReal,4900);
  const pn=$('playerName');if(pn)pn.value=name;
  ov.classList.add('hidden');
  const restored=await restoreProfileFromHost(name,mode==='guest');
  walletReady=true;saveWallet();updateWalletHUD();
  maybeCompensate278(4900);
  showCasino();
  toast('<div class="settleAmt win">'+fmt(wallet.balance)+'</div>'
   +'<div class="settleLabel">👤 '+name+'，歡迎進賭城！</div>'
   +'<div class="settleFormula">'+(restored||wallet.welcomed||mode==='host-first'
     ?'金額跟著你的名字，離開也會存下來':'第一次進來，先給你 '+fmt(50000))
   +(mode==='guest'?'・走到雙人連線櫃檯可跟爸爸對戰':'')+'</div>',4600);
  wallet.welcomed=true;saveWallet();
  if(mode==='guest'){ // 背景加入連線房間（名字同步給主機），不擋逛賭城
   try{const b=$('modeOnline');if(b)b.click()}catch(e){}}
 };
}
function guestNameEntry(){nameEntry('guest')}
function bindCasino(){
 const cv=$('casinoCanvas');if(!cv)return;
 const joyEl=$('casinoJoy'),knob=$('casinoKnob');
 /* v2.9.36 左半面浮動搖桿：任意位置按下，搖桿中心就在手指處；鬆開消失。點地板移動已拿掉 */
 let joyOx=0,joyOy=0;
 function joyMove(e){
  let dx=(e.clientX-joyOx)/55,dy=(e.clientY-joyOy)/55;
  const l=Math.hypot(dx,dy);if(l>1){dx/=l;dy/=l}
  if(l<0.12){dx=0;dy=0} // 死區，輕碰不亂走
  joy.dx=dx;joy.dy=dy;
  knob.style.transform='translate('+(dx*34)+'px,'+(dy*34)+'px)';
 }
 function joyStart(e){
  joy.active=true;joy.id=e.pointerId;joyOx=e.clientX;joyOy=e.clientY;
  const scr=$('casinoScreen'),sr=scr?scr.getBoundingClientRect():{left:0,top:0};
  joyEl.style.left=(e.clientX-sr.left)+'px';joyEl.style.top=(e.clientY-sr.top)+'px';
  joyEl.classList.add('on');player.dest=null;player.path=null;joyMove(e);
 }
 function joyStop(){joy.active=false;joy.id=null;joy.dx=0;joy.dy=0;
  knob.style.transform='translate(0,0)';joyEl.classList.remove('on')}
 /* 先手機就好：短邊<600的觸控裝置才浮動搖桿；iPad/電腦固定搖桿照舊 */
 function isPhoneJoy(e){return e.pointerType!=='mouse'&&Math.min(window.innerWidth,window.innerHeight)<600}
 function joyMoveFixed(e){const r=joyEl.getBoundingClientRect();
  joyOx=r.left+r.width/2;joyOy=r.top+r.height/2;joyMove(e)}
 joyEl.addEventListener('pointerdown',e=>{if(isPhoneJoy(e))return;
  joy.active=true;joy.id=e.pointerId;try{joyEl.setPointerCapture(e.pointerId)}catch(err){}
  joyMoveFixed(e);e.preventDefault()});
 joyEl.addEventListener('pointermove',e=>{if(joy.active&&e.pointerId===joy.id&&!joyEl.classList.contains('on'))joyMoveFixed(e)});
 const joyEndFixed=e=>{if(e.pointerId===joy.id&&!joyEl.classList.contains('on'))joyStop()};
 joyEl.addEventListener('pointerup',joyEndFixed);joyEl.addEventListener('pointercancel',joyEndFixed);
 const cvPtrs=new Map();let pinch0=null,lastTap=0;
 cv.addEventListener('pointerdown',e=>{
  cvPtrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(cvPtrs.size===2){const p=[...cvPtrs.values()];joyStop();
   pinch0={d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),z:viewZoom,
    cx:(p[0].x+p[1].x)/2,cy:(p[0].y+p[1].y)/2,px:panOff.x,py:panOff.y};
   player.dest=null;player.path=null;e.preventDefault();return}
  const r=cv.getBoundingClientRect(),scale=effScale(r.width);
  const wx=cam.x+(e.clientX-r.left)/scale,wy=cam.y+(e.clientY-r.top)/scale;
  if(inStock(player.x,player.y)&&Math.hypot(wx-stockNpc.x,wy-(stockNpc.y-90))<150){openStockNpc();return} // 點營業員本人
  if(isPhoneJoy(e)){ /* 手機：只用左半面浮動搖桿，點地板移動拿掉 */
   if(e.clientX<r.left+r.width/2){try{cv.setPointerCapture(e.pointerId)}catch(err){}
    joyStart(e);e.preventDefault()}
   return}
  /* iPad/電腦照舊：點地板走過去 */
  const now=Date.now();
  if(now-lastTap<320){setZoom(1);panOff={x:0,y:0};lastTap=0;
   toast('<div class="settleLabel">🔍 視野還原 100%</div>',900);return}
  lastTap=now;
  player.path=findPath(player.x,player.y,wx,wy);player.dest=player.path?player.path[player.path.length-1]:null;
 });
 cv.addEventListener('pointermove',e=>{
  if(joy.active&&e.pointerId===joy.id){joyMove(e);e.preventDefault()}
  if(!cvPtrs.has(e.pointerId))return;
  cvPtrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(cvPtrs.size===2&&pinch0){const p=[...cvPtrs.values()];
   const d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);
   if(pinch0.d>10)setZoom(pinch0.z*d/pinch0.d);
   const scale=effScale(cv.clientWidth||window.innerWidth);
   panOff.x=pinch0.px-(((p[0].x+p[1].x)/2)-pinch0.cx)/scale;
   panOff.y=pinch0.py-(((p[0].y+p[1].y)/2)-pinch0.cy)/scale;
   e.preventDefault()}
 });
 const cvEnd=e=>{if(e.pointerId===joy.id)joyStop();cvPtrs.delete(e.pointerId);if(cvPtrs.size<2)pinch0=null};
 cv.addEventListener('pointerup',cvEnd);cv.addEventListener('pointercancel',cvEnd);
 cv.addEventListener('wheel',e=>{e.preventDefault();setZoom(viewZoom*(e.deltaY<0?1.1:0.9))},{passive:false});
 const zIn=$('casinoZoomIn'),zOut=$('casinoZoomOut'),zRst=$('casinoZoomVal');
 if(zIn)zIn.onclick=()=>setZoom(viewZoom*1.25);
 if(zOut)zOut.onclick=()=>setZoom(viewZoom/1.25);
 if(zRst)zRst.onclick=()=>{setZoom(1);panOff={x:0,y:0}};
 setZoom(viewZoom);
 window.addEventListener('keydown',e=>{keys[e.key]=true;
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)&&running)e.preventDefault()});
 window.addEventListener('keyup',e=>{keys[e.key]=false});
 const menu=$('casinoMenuBtn');
 if(menu)menu.onclick=()=>{hideCasino();$('lobby').classList.remove('hidden');renderLobby()};
 const nameBtn=$('casinoNameBtn');
 if(nameBtn)nameBtn.onclick=()=>nameEntry('switch');
 const rec=$('casinoRecordsBtn');
 if(rec)rec.onclick=()=>{hideCasino();$('recordsBtn').click()};
 const lbBtn=$('casinoBoardBtn');
 if(lbBtn)lbBtn.onclick=()=>openLeaderboard();
 const jkBtn=$('casinoJukeBtn');
 if(jkBtn)jkBtn.onclick=()=>openJukebox();
 // 舊大廳加回賭城按鈕
 const lobby=$('lobby');
 if(lobby&&!$('backCasinoBtn')){
  const b=document.createElement('button');b.className='btn primary';b.id='backCasinoBtn';
  b.style.cssText='width:100%;min-height:60px;font-size:21px;margin-bottom:10px';
  b.textContent='🎰 回 JJ 賭城（操控人物走桌）';
  b.onclick=()=>showCasino(lastTableId);
  lobby.insertBefore(b,lobby.firstChild);
  const ab=document.createElement('button');ab.className='btn primary';ab.id='arenaLobbyBtn';
  ab.style.cssText='width:100%;min-height:60px;font-size:21px;margin-bottom:10px;background:linear-gradient(180deg,#c0392b,#7a1f1f)';
  ab.textContent='⚔️ 練功房打怪（一隻 +$100）';
  ab.onclick=()=>openArena();
  lobby.insertBefore(ab,b.nextSibling);
  const bb=document.createElement('button');bb.className='btn primary';bb.id='boardLobbyBtn';
  bb.style.cssText='width:100%;min-height:60px;font-size:21px;margin-bottom:10px;background:linear-gradient(180deg,#b8860b,#7a4a12)';
  bb.textContent='🏆 排行榜（錢最多前10名・每週一結算）';
  bb.onclick=()=>openLeaderboard();
  lobby.insertBefore(bb,ab.nextSibling);
 }
 const pn=$('playerName');
 if(pn){pn.value=curName;
  pn.addEventListener('input',updateWalletHUD);
  pn.addEventListener('change',()=>{pn.value=curName;nameEntry('switch')});} // v2.9.5 換名字要驗密碼
 updateWalletHUD();
 // 入口：賭城（掃 QR 加入的 iPad 直接進連線大廳，不擋加入流程）
 const q=new URLSearchParams(location.search);
 if(q.get('join')){guestNameEntry();return}
 if(q.get('game')){hideCasino();return}
 if(!nameConfirmed){nameEntry('host-first');return} // 爸爸第一次進來先輸入名字
 if(!isAuthed(curName)){nameEntry('login');return} // v2.9.5 每次打開先驗密碼（舊玩家這次設定）
 restoreProfileFromHost(curName).then(()=>{walletReady=true;saveWallet()});
 showCasino();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindCasino);
else bindCasino();

/* ===== v2.3.3 滿版：遊戲畫面自動縮放一屏看完，不用拉 ===== */
const FIT_IDS=['gameScreen','mahjongScreen','pokerScreen','campaignScreen','cupScreen','slotScreen','mariScreen','bjScreen','diceScreen','beyScreen'];
/* v2.6.5 棋盤/牌桌雙指縮放：倍率與平移記在元素上，單指操作照舊不擋按鈕 */
function userZoomOf(el){return parseFloat(el.dataset.userZoom||'1')||1}
function fitScreen(el){
 if(!el)return;
 if(el.classList.contains('hidden')){el.dataset.wasHidden='1';return}
 if(el.dataset.wasHidden){delete el.dataset.wasHidden;
  el.dataset.userZoom='1';el.dataset.panX='0';el.dataset.panY='0'} // v2.8.0 每次進畫面重置縮放/平移，不殘留切邊
 const uz=userZoomOf(el),px=parseFloat(el.dataset.panX||'0')||0,py=parseFloat(el.dataset.panY||'0')||0;
 el.style.transform='none';
 const sw=el.scrollWidth,sh=el.scrollHeight;
 const vw=(window.visualViewport&&window.visualViewport.width)||window.innerWidth;
 const vh=(window.visualViewport&&window.visualViewport.height)||window.innerHeight;
 // v2.8.8 拉霸版面本身就滿版固定高度，自動縮放不套用（只留雙指縮放），避免內容變高就越縮越小、底部被切
 const sc=Math.min(1,vw/Math.max(1,sw),vh/Math.max(1,sh)); // v2.9.37 拉霸也納入自動縮放，底部不切
 const total=sc*uz;
 el.style.transformOrigin='top center'; // v2.8.0 以頂端為原點縮小，底部不再被推出畫面切掉
 const tr=(total<0.999||total>1.001||px||py)?('translate('+px+'px,'+py+'px) scale('+total+')'):'none';
 if(el.style.transform!==tr)el.style.transform=tr;
 el.dataset.fitScale=sc.toFixed(3);
}
FIT_IDS.forEach(id=>{const el=$(id);if(!el)return;
 el.style.touchAction='pan-x pan-y';
 const ptrs=new Map();let pinch=null,lastTap2=0;
 el.addEventListener('pointerdown',e=>{
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===2){const p=[...ptrs.values()];
   pinch={d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),z:userZoomOf(el),
    cx:(p[0].x+p[1].x)/2,cy:(p[0].y+p[1].y)/2,
    px:parseFloat(el.dataset.panX||'0')||0,py:parseFloat(el.dataset.panY||'0')||0};
   e.preventDefault()}
  else if(e.pointerType==='touch'){
   const now=Date.now();
   if(now-lastTap2<320&&userZoomOf(el)>1.01){
    el.dataset.userZoom='1';el.dataset.panX='0';el.dataset.panY='0';fitScreen(el);lastTap2=0}
   else lastTap2=now}
 },true);
 el.addEventListener('pointermove',e=>{
  if(!ptrs.has(e.pointerId))return;
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===2&&pinch){const p=[...ptrs.values()];
   const d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);
   if(pinch.d>10)el.dataset.userZoom=String(Math.max(0.6,Math.min(3,pinch.z*d/pinch.d)));
   el.dataset.panX=String(pinch.px+(((p[0].x+p[1].x)/2)-pinch.cx));
   el.dataset.panY=String(pinch.py+(((p[0].y+p[1].y)/2)-pinch.cy));
   fitScreen(el);e.preventDefault()}
 },true);
 const end=e=>{ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null};
 el.addEventListener('pointerup',end,true);el.addEventListener('pointercancel',end,true);
});
function fitAll(){FIT_IDS.forEach(id=>fitScreen($(id)))}
window.__fitAll=fitAll;
FIT_IDS.forEach(id=>{const el=$(id);if(!el)return;
 new MutationObserver(()=>requestAnimationFrame(()=>fitScreen(el)))
  .observe(el,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});});
window.addEventListener('resize',fitAll);
if(window.visualViewport)window.visualViewport.addEventListener('resize',fitAll);
setInterval(fitAll,700);

/* ===== v2.5.1 練功房打怪：角色移動＋隨機怪物＋一隻$100＋每角色專屬技能 =====
   動作分解3-4幀：起手(後仰蓄力)→揮出(前衝)→命中(停頓閃光)→收招(回位) */
const SKILLS={
 jj:{name:'護衛飛踢',icon:'🦶',type:'dash',color:'#ffd76a',cd:5,dmg:46,atk:'punch',atkName:'拳打腳踢'},
 mage:{name:'光球爆散',icon:'🔮',type:'orb',color:'#ffe9a8',cd:7,dmg:40,atk:'orb1',atkName:'波動球'},
 bird:{name:'三連蓄力箭',icon:'🏹',type:'fan',color:'#7be0a3',cd:5,dmg:26,atk:'arrow',atkName:'翅膀拉弓'},
 swordsman:{name:'X斬',icon:'⚔️',type:'xslash',color:'#9fd8ff',cd:5,dmg:52,atk:'slash',atkName:'斜劈'},
 'hero-knight':{name:'聖盾衝擊',icon:'🛡️',type:'dash',color:'#cfe8ff',cd:6,dmg:44,atk:'slash',atkName:'騎士斬'},
 'hero-mage':{name:'爆裂火球',icon:'🔥',type:'fireball',color:'#ff8a3a',cd:6,dmg:55,atk:'fire1',atkName:'小火球'},
 'hero-elf':{name:'箭雨',icon:'🌧️',type:'rain',color:'#a8ffb0',cd:7,dmg:30,atk:'arrow',atkName:'精靈箭'},
 'hero-ninja':{name:'影分身飛鏢',icon:'🥷',type:'fan',color:'#c9b8ff',cd:5,dmg:24,atk:'shuriken',atkName:'手裏劍'},
 'hero-priest':{name:'聖光治療',icon:'✨',type:'holy',color:'#fff3b0',cd:8,dmg:38,heal:35,atk:'holy1',atkName:'聖光彈'},
 'hero-berserker':{name:'旋風斬',icon:'🌀',type:'whirl',color:'#ff9a8a',cd:6,dmg:42,atk:'slash',atkName:'狂戰斬'},
 'hero-alchemist':{name:'煉金大炸彈',icon:'💣',type:'bomb',color:'#ffb03a',cd:7,dmg:60,atk:'bomb1',atkName:'小藥瓶'},
 'hero-paladin':{name:'聖光審判',icon:'⚜️',type:'holy',color:'#ffe27a',cd:8,dmg:48,heal:18,atk:'slash',atkName:'聖劍斬'},
 'panda-chef':{name:'鍋鏟旋風',icon:'🍳',type:'whirl',color:'#ffd76a',cd:6,dmg:40,atk:'slash',atkName:'鍋鏟拍'},
 'fox-girl':{name:'狐火亂舞',icon:'🦊',type:'fan',color:'#ff9ec4',cd:5,dmg:25,atk:'fire1',atkName:'狐火'},
 'robot-boy':{name:'雷射光束',icon:'🤖',type:'beam',color:'#6ee7ff',cd:6,dmg:50,atk:'beam1',atkName:'電擊彈'},
 'pirate-cat':{name:'海盜砲彈',icon:'💥',type:'bomb',color:'#ffb03a',cd:6,dmg:56,atk:'bomb1',atkName:'小砲彈'},
 'frog-prince':{name:'巨舌橫掃',icon:'👅',type:'whirl',color:'#ff8ab0',cd:5,dmg:40,atk:'tongue',atkName:'舌頭彈'},
 'bunny-magician':{name:'魔術帽爆炸',icon:'🎩',type:'bomb',color:'#c9b8ff',cd:6,dmg:54,atk:'orb1',atkName:'魔術球'},
 'penguin-waiter':{name:'冰雪風暴',icon:'❄️',type:'whirl',color:'#bfe8ff',cd:6,dmg:38,slow:true,atk:'ice1',atkName:'冰球'},
 'baby-dragon':{name:'龍息噴射',icon:'🐲',type:'cone',color:'#ff7a3a',cd:6,dmg:46,atk:'fire1',atkName:'小火苗'},
 'slime-king':{name:'黏液大爆發',icon:'🟣',type:'orb',color:'#c99aff',cd:6,dmg:40,atk:'orb1',atkName:'黏液彈'},
 'one-eye':{name:'眼球光束',icon:'👁️',type:'beam',color:'#ff6b9a',cd:6,dmg:50,atk:'beam1',atkName:'小光束'},
 'skeleton-kid':{name:'骨頭亂丟',icon:'🦴',type:'fan',color:'#f2f2f2',cd:5,dmg:25,atk:'bone',atkName:'丟骨頭'},
 'pumpkin-mon':{name:'南瓜大爆炸',icon:'🎃',type:'bomb',color:'#ff9a3a',cd:6,dmg:56,atk:'bomb1',atkName:'小南瓜'},
 'ghost-girl':{name:'幽靈衝擊波',icon:'👻',type:'orb',color:'#cfe8ff',cd:6,dmg:40,atk:'orb1',atkName:'幽靈球'},
 'mushroom-mon':{name:'毒孢子爆發',icon:'🍄',type:'holy',color:'#a8e063',cd:7,dmg:38,atk:'orb1',atkName:'孢子彈'},
 'vampire-boy':{name:'吸血利爪',icon:'🧛',type:'dash',color:'#ff4a6a',cd:5,dmg:44,heal:15,atk:'slash',atkName:'利爪'},
 'stone-baby':{name:'地震波',icon:'🪨',type:'quake',color:'#c9a86a',cd:7,dmg:46,atk:'rock',atkName:'丟石頭'},
 'pig-nose':{name:'豬鼻衝撞',icon:'🐽',type:'dash',color:'#ffb3c8',cd:5,dmg:46,atk:'punch',atkName:'鼻子頂'},
 'eye-bat':{name:'超音波',icon:'🦇',type:'cone',color:'#9fd8ff',cd:5,dmg:42,atk:'orb1',atkName:'音波彈'},
 'goggles':{name:'護目鏡雷射',icon:'🥽',type:'beam',color:'#6ee7ff',cd:6,dmg:50,atk:'beam1',atkName:'小雷射'},
 'green-lizard':{name:'刀角旋風',icon:'🦎',type:'whirl',color:'#7be0a3',cd:6,dmg:42,atk:'slash',atkName:'刀角斬'},
 'mushroom-lady':{name:'蘑菇孢子雨',icon:'🍄',type:'rain',color:'#ffb3d9',cd:7,dmg:30,atk:'orb1',atkName:'孢子彈'},
 'red-ponytail':{name:'火焰迴旋斬',icon:'🔥',type:'whirl',color:'#ff7a3a',cd:6,dmg:44,atk:'slash',atkName:'火焰斬'},
 'black-mummy':{name:'詛咒繃帶',icon:'🧟',type:'fan',color:'#d8c39a',cd:6,dmg:26,slow:true,atk:'bone',atkName:'繃帶彈'},
 'armor-soldier':{name:'重劍大地斬',icon:'⚔️',type:'quake',color:'#cfe8ff',cd:7,dmg:50,atk:'slash',atkName:'重劍斬'},
 'giant-frog':{name:'巨舌橫掃',icon:'🐸',type:'whirl',color:'#a8e063',cd:5,dmg:42,atk:'tongue',atkName:'舌頭彈'},
 'pelican-pilot':{name:'俯衝衝擊',icon:'🛩️',type:'dash',color:'#ffe9b8',cd:5,dmg:46,atk:'punch',atkName:'翅膀拍'},
 'shark-man':{name:'水柱爆發',icon:'🦈',type:'quake',color:'#6ec8ff',cd:7,dmg:48,atk:'orb1',atkName:'水球'},
 'berry-goddess':{name:'莓果大爆炸',icon:'🍓',type:'bomb',color:'#ff6b9a',cd:6,dmg:56,heal:12,atk:'bomb1',atkName:'莓果彈'},
 'monkey-girl':{name:'香蕉連丟',icon:'🍌',type:'fan',color:'#ffd76a',cd:5,dmg:26,atk:'bone',atkName:'丟香蕉'},
 'hero-spike':{name:'銀冠光束',icon:'⚡',type:'beam',color:'#bfe8ff',cd:6,dmg:52,atk:'beam1',atkName:'十字光線'},
 'hero-horns':{name:'雙角衝擊波',icon:'💥',type:'quake',color:'#ff8a6a',cd:7,dmg:50,atk:'rock',atkName:'角擊'},
 'hero-vfin':{name:'V冠冰凍光',icon:'❄️',type:'cone',color:'#8ad8ff',cd:6,dmg:46,atk:'ice1',atkName:'冰凍射線'},
 'hero-crest':{name:'紅冠飛踢',icon:'🦶',type:'dash',color:'#ff6a5a',cd:5,dmg:50,atk:'punch',atkName:'飛踢'},
 'hero-flame':{name:'火焰冠爆燃',icon:'🔥',type:'fireball',color:'#ff9a3a',cd:6,dmg:55,atk:'fire1',atkName:'火焰彈'},
 'hero-dark':{name:'暗黑斬擊',icon:'🌑',type:'xslash',color:'#9a8aff',cd:6,dmg:54,atk:'slash',atkName:'暗影斬'},
 'yellow-mon':{name:'肚皮彈跳',icon:'💛',type:'dash',color:'#ffe27a',cd:5,dmg:44,atk:'punch',atkName:'肚皮頂'},
 'green-kaiju':{name:'傘蜥毒霧',icon:'🦎',type:'cone',color:'#7be07a',cd:7,dmg:46,atk:'orb1',atkName:'毒霧噴射'},
 'rock-kaiju':{name:'巨石投擲',icon:'🪨',type:'bomb',color:'#c9a86a',cd:7,dmg:58,atk:'rock',atkName:'丟石頭'},
};
function skillOf(id){return SKILLS[id]||SKILLS.jj}
const MONSTER_CHARS=CHARACTERS.filter(k=>k.monster);
function drawArenaDoor(ctx,t,time){
 const x=t.x-t.w/2,y=t.y-t.h/2;
 spriteShadow(ctx,t.x,t.y+t.h/2+30,t.w+40);
 pxR(ctx,x,y-170,t.w,t.h+170,'#2a1408');pxR(ctx,x,y-170,t.w,16,'#c0272d');
 pxR(ctx,x+18,y-140,26,t.h+120,'#8a1f1f');pxR(ctx,x+t.w-44,y-140,26,t.h+120,'#8a1f1f');
 pxR(ctx,x-6,y-158,t.w+12,26,'#c0272d');pxR(ctx,x+30,y-116,t.w-60,18,'#8a1f1f');
 const glow=.65+Math.sin(time*3)*.2;
 ctx.fillStyle='rgba(255,150,60,'+(.28*glow)+')';ctx.fillRect(x+52,y-96,t.w-104,t.h+76);
 ctx.fillStyle='#ffe9b8';ctx.font='900 34px sans-serif';ctx.textAlign='center';
 ctx.fillText('⚔️ 練功房',t.x,y-178);
 ctx.font='900 25px sans-serif';ctx.fillStyle='#ffd76a';
 ctx.fillText('打怪・一隻 $100',t.x,y+52);
 const m=MONSTER_CHARS[Math.floor(time*0.7)%MONSTER_CHARS.length];
 drawPerson(ctx,t.x-96,t.y+108,.62,null,time*2,false,1,false,false,{sprite:m.sprite,dir:2,dist:0});
 drawPerson(ctx,t.x+96,t.y+108,.62,null,time*2+2,false,-1,false,false,{sprite:MONSTER_CHARS[(Math.floor(time*0.7)+7)%MONSTER_CHARS.length].sprite,dir:2,dist:0});
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(x-10,y-196,t.w+20,t.h+226)}
}
/* ---- 練功房本體 ---- */
const ARENA_CAP=50,ARENA_PAY=100,ARENA_DEATH_PENALTY=500;
let AR=null;
function arenaBeep(f,d){if(typeof beep==='function')beep(f,d)}
function newAnim(kind,dur){return{kind,t:0,dur,phase:0,fired:false}}
function animPhase(a){if(!a)return -1;const r=a.t/a.dur;return r<.25?0:r<.5?1:r<.75?2:3} // 0起手1揮出2命中3收招
function animTransform(a,faceAng){
 // 回傳 {ox,oy,tilt,squash,flash}：起手後仰、揮出前衝、命中停頓、收招回位
 if(!a)return{ox:0,oy:0,tilt:0,squash:1,flash:0};
 const r=Math.min(1,a.t/a.dur),ph=animPhase(a),u=(r-ph*.25)*4; // 階段內進度0..1
 const fx=Math.cos(faceAng),fy=Math.sin(faceAng);
 if(a.kind==='hurt'){
  if(ph===0)return{ox:-fx*14*u,oy:-fy*8*u-4*u,tilt:-.18*u,squash:1-.08*u,flash:u};
  if(ph===1)return{ox:-fx*22,oy:-fy*12-6,tilt:-.22,squash:.9,flash:1};
  if(ph===2)return{ox:-fx*16*(1-u),oy:-4*(1-u),tilt:-.14*(1-u),squash:.94+.06*u,flash:.6*(1-u)};
  return{ox:0,oy:0,tilt:0,squash:1,flash:0};
 }
 if(a.kind==='die'){
  return{ox:0,oy:10*r,tilt:r*1.35,squash:1-.35*r,flash:ph===0?.8:0,alpha:1-r*.85,spin:r};
 }
 // atk / skill
 const big=a.kind==='skill'?1.5:1;
 if(ph===0)return{ox:-fx*13*big*u,oy:-fy*7*big*u+3*u,tilt:-.16*big*u,squash:1-.07*u,flash:0}; // 起手後仰蓄力
 if(ph===1)return{ox:fx*30*big*u,oy:fy*16*big*u-7*u,tilt:.20*big*u,squash:1+.05*u,flash:0}; // 揮出前衝
 if(ph===2)return{ox:fx*30*big,oy:fy*16*big-7,tilt:.20*big,squash:1.03,flash:.25*(1-u)}; // 命中停頓
 return{ox:fx*30*big*(1-u),oy:(fy*16*big-7)*(1-u),tilt:.20*big*(1-u),squash:1,flash:0}; // 收招回位
}
function openArena(){
 hideCasino();
 ['lobby','gameScreen','mahjongScreen','pokerScreen','campaignScreen','cupScreen','recordsScreen','slotScreen','mariScreen']
  .forEach(id=>{const el=$(id);if(el)el.classList.add('hidden')});
 let s=$('arenaScreen');
 if(!s){s=document.createElement('div');s.id='arenaScreen';document.body.appendChild(s)}
 s.classList.remove('hidden');
 const sk=skillOf(curSkin().id);
 s.innerHTML='<canvas id="arenaCanvas"></canvas>'
  +'<div id="arenaHud"><button class="btn" id="arenaLeave">🚪 回賭城</button>'
  +'<div id="arenaInfo"><div id="arenaHpWrap"><span>❤️</span><div id="arenaHpBar"><div id="arenaHpFill"></div></div><b id="arenaHpTxt">100</b></div>'
  +'<div id="arenaStats">⚔️ 擊殺 0/'+ARENA_CAP+'・💰 本次 +$0・第1波</div></div></div>'
  +'<div id="arenaBanner" class="hidden"></div>'
  +'<div id="arenaJoy"><div id="arenaKnob"></div></div>'
  +'<div id="arenaBtns"><button id="arenaSkillBtn"><span id="arenaSkillIcon">'+sk.icon+'</span><small>'+sk.name+'</small><span id="arenaSkillCd"></span></button>'
  +'<button id="arenaAtkBtn"><span>👊</span><small>'+sk.atkName+'</small></button></div>'
  +'<div id="arenaOver" class="hidden"></div>';
 AR={running:true,last:performance.now(),kills:0,earned:0,wave:1,spawnT:0,over:false,
  px:0,py:0,vx:0,vy:0,face:1,dir:2,dirTarget:2,turnT:0,dist:0,phase:0,moving:false,
  hp:100,maxhp:100,invuln:0,atkCd:0,skillCd:0,anim:null,hurtAnim:null,dest:null,target:null,
  joy:{active:false,dx:0,dy:0,id:null},monsters:[],projs:[],fx:[],floats:[],shake:0,bannerT:0};
 const cv=$('arenaCanvas');
 AR.px=innerWidth/2;AR.py=innerHeight*0.62;
 for(let i=0;i<3;i++)spawnMonster();
 $('arenaLeave').onclick=()=>leaveArena(false);
 bindArenaInput(cv);
 arenaBanner('⚔️ 練功房開始！打倒一隻 +$'+ARENA_PAY+'<br><small>打滿 '+ARENA_CAP+' 隻完成・左下搖桿移動・右下攻擊/技能</small>',2600);
 updateArenaHud();
 requestAnimationFrame(arenaLoop);
}
function leaveArena(done){
 if(!AR)return;AR.running=false;
 if(!AR.recorded&&(AR.kills>0||AR.deathPen)){AR.recorded=true;recordStat('練功房',(AR.earned||0)-(AR.deathPen||0))}
 const s=$('arenaScreen');if(s)s.classList.add('hidden');
 saveWallet();updateWalletHUD();
 showCasino('arena');
 if(!done&&AR.earned>0)toast('<div class="settleAmt win">+$'+AR.earned.toLocaleString()+'</div><div class="settleLabel">⚔️ 練功房打倒 '+AR.kills+' 隻，錢已進錢包</div>');
 AR=null;
}
function arenaBanner(html,ms){
 const b=$('arenaBanner');if(!b)return;b.innerHTML=html;b.classList.remove('hidden');
 clearTimeout(AR&&AR.bannerTimer);
 if(AR)AR.bannerTimer=setTimeout(()=>b.classList.add('hidden'),ms||1800);
}
function updateArenaHud(){
 if(!AR)return;
 const f=$('arenaHpFill'),t=$('arenaHpTxt'),st=$('arenaStats');
 if(f){f.style.width=Math.max(0,AR.hp/AR.maxhp*100)+'%';
  f.style.background=AR.hp>50?'#37e08a':AR.hp>25?'#ffb03a':'#ff4a3a'}
 if(t)t.textContent=Math.ceil(Math.max(0,AR.hp));
 if(st)st.textContent='⚔️ 擊殺 '+AR.kills+'/'+ARENA_CAP+'・💰 本次 +$'+AR.earned.toLocaleString()+'・第'+AR.wave+'波';
 const sk=skillOf(curSkin().id),cd=$('arenaSkillCd'),btn=$('arenaSkillBtn');
 if(cd&&btn){const r=AR.skillCd>0?AR.skillCd/sk.cd:0;
  cd.style.background=r>0?'conic-gradient(rgba(0,0,0,.72) '+(r*360)+'deg, transparent 0deg)':'none';
  cd.textContent=AR.skillCd>0?Math.ceil(AR.skillCd):'';
  btn.classList.toggle('ready',AR.skillCd<=0)}
}
function spawnMonster(){
 if(!AR||AR.kills+AR.monsters.filter(m=>m.hp>0).length>=ARENA_CAP)return;
 const c=MONSTER_CHARS[Math.floor(Math.random()*MONSTER_CHARS.length)];
 const ang=Math.random()*Math.PI*2,rad=Math.max(innerWidth,innerHeight)*0.55+80;
 const hp=Math.round(34+AR.wave*9+Math.random()*16);
 AR.monsters.push({char:c,x:AR.px+Math.cos(ang)*rad,y:AR.py+Math.sin(ang)*rad*0.7,
  vx:0,vy:0,hp,maxhp:hp,face:-1,dir:2,dist:Math.random()*100,phase:Math.random()*6,
  speed:52+Math.random()*30+AR.wave*4,dmg:7+AR.wave*1.5,atkCd:Math.random()*.6,anim:null,hurtAnim:null,slowT:0,dead:false});
 AR.fx.push({type:'spawn',x:AR.monsters[AR.monsters.length-1].x,y:AR.monsters[AR.monsters.length-1].y,t:0,dur:.45,color:'#c99aff'});
}
function arenaFaceAng(){const v=DIRV[DIR8[AR.dir]]||[1,0];return Math.atan2(v[1],v[0])}
function nearestMonster(maxD){
 let best=null,bd=maxD||1e9;
 AR.monsters.forEach(m=>{if(m.dead)return;const d=Math.hypot(m.x-AR.px,m.y-AR.py);if(d<bd){bd=d;best=m}});
 return best?{m:best,d:bd}:null;
}
function faceToward(x,y){
 const dx=x-AR.px,dy=y-AR.py;
 AR.face=dx<0?-1:1;
 AR.dirTarget=((Math.round(Math.atan2(dy,dx)/(Math.PI/4))%8)+8)%8;AR.dir=AR.dirTarget;
}
function damageMonster(m,dmg,ang,kb,color){
 if(m.dead)return;
 m.hp-=dmg;m.hurtAnim=newAnim('hurt',.34);
 m.vx+=Math.cos(ang)*(kb||160);m.vy+=Math.sin(ang)*(kb||160)*0.7;
 AR.floats.push({x:m.x,y:m.y-104,txt:'-'+Math.round(dmg),color:color||'#ffe27a',t:0,big:dmg>=40});
 burst(m.x,m.y-52,color||'#ffd76a',dmg>=40?14:8);
 arenaBeep(dmg>=40?180:300,.07);
 if(m.hp<=0&&!m.dead){
  m.dead=true;m.anim=newAnim('die',.55);m.deathT=0;
  AR.kills++;const _pay=Math.round(ARENA_PAY*(payoutRates.arena||1));AR.earned+=_pay;
  wallet.balance+=_pay;saveWallet();updateWalletHUD();
  AR.floats.push({x:m.x,y:m.y-140,txt:'+$'+_pay,color:'#37e08a',t:0,big:true});
  burst(m.x,m.y-52,'#ffd76a',22);sfx('coin');
  if(AR.kills>=ARENA_CAP){setTimeout(()=>arenaComplete(),650)}
  else if(AR.kills%8===0){AR.wave++;arenaBanner('🌊 第 '+AR.wave+' 波！怪物變強了<br><small>擊殺 '+AR.kills+'/'+ARENA_CAP+'</small>',1900);arenaBeep(880,.16)}
 }
 updateArenaHud();
}
function burst(x,y,color,n){
 for(let i=0;i<n;i++){const a=Math.random()*Math.PI*2,sp=60+Math.random()*190;
  AR.fx.push({type:'p',x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-70,t:0,dur:.45+Math.random()*.3,color,r:3+Math.random()*5})}
}
function arenaComplete(){
 if(!AR||AR.over)return;AR.over=true;
 const ov=$('arenaOver');if(!ov)return;
 ov.classList.remove('hidden');
 ov.innerHTML='<div class="arenaOverBox"><div style="font-size:64px">🏆</div>'
  +'<h2>練功完成！打滿 '+ARENA_CAP+' 隻</h2>'
  +'<div class="arenaEarn">💰 本次賺 +$'+AR.earned.toLocaleString()+'</div>'
  +'<div>錢已進「'+curName+'」的錢包：'+fmt(wallet.balance)+'</div>'
  +'<button class="btn primary sitBtn" id="arenaDoneBtn">🚪 回大廳</button></div>';
 sfx('win');coinBurst();
 $('arenaDoneBtn').onclick=()=>leaveArena(true);
}
function arenaDeath(){
 if(!AR||AR.over)return;AR.over=true;AR.anim=newAnim('die',.9);
 const pen=Math.min(ARENA_DEATH_PENALTY,wallet.balance);AR.deathPen=pen;
 wallet.balance-=pen;saveWallet();updateWalletHUD();
 const ov=$('arenaOver');
 setTimeout(()=>{if(!AR)return;ov.classList.remove('hidden');
  ov.innerHTML='<div class="arenaOverBox"><div style="font-size:64px">💀</div>'
   +'<h2>被怪物打倒了…</h2>'
   +'<div class="arenaEarn" style="color:#ff6b5a">醫藥費 −$'+pen.toLocaleString()+'</div>'
   +'<div>本次打倒 '+AR.kills+' 隻・賺 +$'+AR.earned.toLocaleString()+'・錢包 '+fmt(wallet.balance)+'</div>'
   +'<button class="btn primary sitBtn" id="arenaDoneBtn">🚪 回大廳</button></div>';
  $('arenaDoneBtn').onclick=()=>leaveArena(true);
 },950);
 arenaBeep(140,.4);setTimeout(()=>arenaBeep(90,.5),220);
}
function hurtPlayer(dmg,ang){
 if(!AR||AR.over||AR.invuln>0)return;
 AR.hp-=dmg;AR.invuln=.85;AR.hurtAnim=newAnim('hurt',.4);AR.shake=9;
 AR.vx+=Math.cos(ang)*230;AR.vy+=Math.sin(ang)*160;
 AR.floats.push({x:AR.px,y:AR.py-128,txt:'-'+Math.round(dmg),color:'#ff6b5a',t:0,big:true});
 burst(AR.px,AR.py-56,'#ff6b5a',10);arenaBeep(160,.14);
 updateArenaHud();
 if(AR.hp<=0){AR.hp=0;arenaDeath()}
}
/* 普攻/技能：起手→揮出(命中判定)→命中→收招 */
function doAttack(){
 if(!AR||AR.over||AR.atkCd>0||(AR.anim&&animPhase(AR.anim)<2))return;
 const sk=skillOf(curSkin().id);
 const near=nearestMonster(340);
 if(near)faceToward(near.m.x,near.m.y);
 AR.atkCd=.42;AR.anim=newAnim('atk',.36);AR.anim.skill=sk;AR.anim.ult=false;
 arenaBeep(520,.05);
}
function doSkill(){
 if(!AR||AR.over||AR.skillCd>0||(AR.anim&&animPhase(AR.anim)<2))return;
 const sk=skillOf(curSkin().id);
 const near=nearestMonster(420);
 if(near&&sk.type!=='orb'&&sk.type!=='whirl'&&sk.type!=='holy'&&sk.type!=='quake')faceToward(near.m.x,near.m.y);
 AR.skillCd=sk.cd;AR.anim=newAnim('skill',sk.type==='orb'?.95:.62);AR.anim.skill=sk;AR.anim.ult=true;
 arenaBanner(sk.icon+' '+curSkin().name+'「'+sk.name+'」！',1150);
 arenaBeep(740,.12);setTimeout(()=>arenaBeep(1046,.16),130);
 updateArenaHud();
}
function fireProj(ang,sk,dmg,opts){
 opts=opts||{};
 AR.projs.push({x:AR.px+Math.cos(ang)*34,y:AR.py-56+Math.sin(ang)*20,
  vx:Math.cos(ang)*(opts.speed||560),vy:Math.sin(ang)*(opts.speed||560)*0.82,
  dmg:dmg,ang:ang,color:sk.color,icon:opts.icon||sk.icon,t:0,life:opts.life||.85,
  pierce:!!opts.pierce,aoe:opts.aoe||0,slow:!!sk.slow,hitSet:new Set()});
}
function applyAttackHit(sk,ult){
 const ang=arenaFaceAng();
 if(!ult){
  const kind=sk.atk;
  if(kind==='slash'||kind==='punch'||kind==='tongue'){
   const range=kind==='tongue'?150:118;
   AR.fx.push({type:'arc',x:AR.px,y:AR.py-52,ang:ang,t:0,dur:.26,color:sk.color,r:range});
   AR.monsters.slice().forEach(m=>{if(m.dead)return;
    const d=Math.hypot(m.x-AR.px,m.y-AR.py);
    let da=Math.abs(((Math.atan2(m.y-AR.py,m.x-AR.px)-ang+Math.PI*3)%(Math.PI*2))-Math.PI);
    if(d<range+34&&da<1.25)damageMonster(m,15+Math.random()*6,ang,190,sk.color)});
   arenaBeep(240,.07);
  }else{
   const icon={'orb1':'🔮','arrow':'➹','shuriken':'✦','fire1':'🔥','holy1':'✨','bomb1':'💣','beam1':'⚡','ice1':'❄️','bone':'🦴','rock':'🪨'}[kind]||'✦';
   fireProj(ang,sk,14+Math.random()*6,{icon:icon,speed:kind==='arrow'?760:560,pierce:kind==='arrow'});
   arenaBeep(kind==='arrow'?900:620,.06);
  }
  return;
 }
 const dmg=sk.dmg;
 switch(sk.type){
  case 'orb': // 女法師大招：光球爆滿全身→四面八方散射（命中幀爆開）
   AR.fx.push({type:'ring',x:AR.px,y:AR.py-56,t:0,dur:.55,color:sk.color,r:190});
   for(let i=0;i<16;i++)fireProj(i/16*Math.PI*2,sk,dmg,{icon:'✨',speed:520,life:.62,pierce:true});
   AR.monsters.slice().forEach(m=>{if(!m.dead&&Math.hypot(m.x-AR.px,m.y-AR.py)<165)
    damageMonster(m,dmg*.7,Math.atan2(m.y-AR.py,m.x-AR.px),260,sk.color)});
   AR.shake=Math.max(AR.shake,7);arenaBeep(1200,.25);break;
  case 'whirl':
   AR.fx.push({type:'whirl',x:AR.px,y:AR.py-52,t:0,dur:.5,color:sk.color,r:158});
   AR.monsters.slice().forEach(m=>{if(m.dead)return;const d=Math.hypot(m.x-AR.px,m.y-AR.py);
    if(d<190){if(sk.slow)m.slowT=2.2;damageMonster(m,dmg,Math.atan2(m.y-AR.py,m.x-AR.px),300,sk.color)}});
   arenaBeep(200,.2);break;
  case 'holy':
   AR.fx.push({type:'ring',x:AR.px,y:AR.py-56,t:0,dur:.6,color:sk.color,r:180});
   AR.fx.push({type:'beamUp',x:AR.px,y:AR.py,t:0,dur:.6,color:sk.color});
   AR.monsters.slice().forEach(m=>{if(!m.dead&&Math.hypot(m.x-AR.px,m.y-AR.py)<195)
    damageMonster(m,dmg,Math.atan2(m.y-AR.py,m.x-AR.px),240,sk.color)});
   if(sk.heal){AR.hp=Math.min(AR.maxhp,AR.hp+sk.heal);
    AR.floats.push({x:AR.px,y:AR.py-140,txt:'+'+sk.heal+' ❤️',color:'#37e08a',t:0,big:true});updateArenaHud()}
   arenaBeep(1046,.25);break;
  case 'quake':
   AR.fx.push({type:'ring',x:AR.px,y:AR.py-10,t:0,dur:.55,color:sk.color,r:205});
   AR.shake=13;
   AR.monsters.slice().forEach(m=>{if(!m.dead&&Math.hypot(m.x-AR.px,m.y-AR.py)<215)
    damageMonster(m,dmg,Math.atan2(m.y-AR.py,m.x-AR.px),330,sk.color)});
   arenaBeep(80,.35);break;
  case 'dash':{
   AR.fx.push({type:'arc',x:AR.px,y:AR.py-52,ang:ang,t:0,dur:.34,color:sk.color,r:150});
   AR.vx+=Math.cos(ang)*720;AR.vy+=Math.sin(ang)*500;
   AR.invuln=Math.max(AR.invuln,.45);
   AR.monsters.slice().forEach(m=>{if(m.dead)return;const d=Math.hypot(m.x-AR.px,m.y-AR.py);
    let da=Math.abs(((Math.atan2(m.y-AR.py,m.x-AR.px)-ang+Math.PI*3)%(Math.PI*2))-Math.PI);
    if(d<210&&da<1.0)damageMonster(m,dmg,ang,380,sk.color)});
   if(sk.heal){AR.hp=Math.min(AR.maxhp,AR.hp+sk.heal);updateArenaHud()}
   arenaBeep(300,.14);break}
  case 'xslash':
   AR.fx.push({type:'xslash',x:AR.px+Math.cos(ang)*86,y:AR.py-56+Math.sin(ang)*46,ang:ang,t:0,dur:.4,color:sk.color,r:120});
   AR.monsters.slice().forEach(m=>{if(m.dead)return;const d=Math.hypot(m.x-AR.px,m.y-AR.py);
    let da=Math.abs(((Math.atan2(m.y-AR.py,m.x-AR.px)-ang+Math.PI*3)%(Math.PI*2))-Math.PI);
    if(d<215&&da<1.05)damageMonster(m,dmg,ang,340,sk.color)});
   arenaBeep(190,.16);break;
  case 'fan':
   [-.42,-.21,0,.21,.42].forEach(off=>fireProj(ang+off,sk,dmg,{speed:700,pierce:true,life:.8}));
   arenaBeep(900,.12);break;
  case 'rain':{
   const near=nearestMonster(520),cx=near?near.m.x:AR.px+Math.cos(ang)*220,cy=near?near.m.y:AR.py+Math.sin(ang)*130;
   for(let i=0;i<14;i++)AR.fx.push({type:'rainHit',x:cx+(Math.random()*260-130),y:cy+(Math.random()*150-75),
    t:-i*.045,dur:.5,color:sk.color,dmg:dmg*.55,icon:sk.icon});
   arenaBeep(980,.18);break}
  case 'fireball': case 'bomb':{
   const near=nearestMonster(520);
   const tx=near?near.m.x:AR.px+Math.cos(ang)*260,ty=near?near.m.y-40:AR.py-56+Math.sin(ang)*150;
   const a2=Math.atan2(ty-(AR.py-56),tx-AR.px);
   fireProj(a2,sk,dmg,{speed:520,life:1.1,aoe:118});
   arenaBeep(420,.14);break}
  case 'beam':
   AR.fx.push({type:'beam',x:AR.px,y:AR.py-62,ang:ang,t:0,dur:.34,color:sk.color,len:430});
   AR.monsters.slice().forEach(m=>{if(m.dead)return;
    const dx=m.x-AR.px,dy=(m.y-50)-(AR.py-62),along=dx*Math.cos(ang)+dy*Math.sin(ang);
    const perp=Math.abs(-dx*Math.sin(ang)+dy*Math.cos(ang));
    if(along>0&&along<450&&perp<58)damageMonster(m,dmg,ang,300,sk.color)});
   arenaBeep(1400,.18);break;
  case 'cone':
   AR.fx.push({type:'cone',x:AR.px,y:AR.py-56,ang:ang,t:0,dur:.48,color:sk.color,r:235});
   AR.monsters.slice().forEach(m=>{if(m.dead)return;const d=Math.hypot(m.x-AR.px,m.y-AR.py);
    let da=Math.abs(((Math.atan2(m.y-AR.py,m.x-AR.px)-ang+Math.PI*3)%(Math.PI*2))-Math.PI);
    if(d<255&&da<.62)damageMonster(m,dmg,ang,280,sk.color)});
   arenaBeep(260,.24);break;
  default:fireProj(ang,sk,dmg,{pierce:true});
 }
}
function bindArenaInput(cv){
 const joyEl=$('arenaJoy'),knob=$('arenaKnob');
 function joyMove(e){const r=joyEl.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
  let dx=(e.clientX-cx)/(r.width/2),dy=(e.clientY-cy)/(r.height/2);
  const l=Math.hypot(dx,dy);if(l>1){dx/=l;dy/=l}
  AR.joy.dx=dx;AR.joy.dy=dy;knob.style.transform='translate('+(dx*32)+'px,'+(dy*32)+'px)'}
 joyEl.addEventListener('pointerdown',e=>{AR.joy.active=true;AR.joy.id=e.pointerId;
  try{joyEl.setPointerCapture(e.pointerId)}catch(err){}joyMove(e);e.preventDefault()});
 joyEl.addEventListener('pointermove',e=>{if(AR&&AR.joy.active&&e.pointerId===AR.joy.id)joyMove(e)});
 const joyEnd=e=>{if(!AR||e.pointerId!==AR.joy.id)return;AR.joy.active=false;AR.joy.dx=0;AR.joy.dy=0;
  knob.style.transform='translate(0,0)'};
 joyEl.addEventListener('pointerup',joyEnd);joyEl.addEventListener('pointercancel',joyEnd);
 cv.addEventListener('pointerdown',e=>{
  if(!AR||AR.over)return;
  const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  let best=null,bd=86;
  AR.monsters.forEach(m=>{if(m.dead)return;const d=Math.hypot(m.x-x,m.y-50-y);if(d<bd){bd=d;best=m}});
  if(best){AR.target=best;AR.dest=null;faceToward(best.x,best.y);
   if(Math.hypot(best.x-AR.px,best.y-AR.py)<300)doAttack()}
  else{AR.dest={x:x,y:y};AR.target=null}
 });
 const atk=$('arenaAtkBtn'),skb=$('arenaSkillBtn');
 atk.addEventListener('pointerdown',e=>{e.preventDefault();doAttack()});
 skb.addEventListener('pointerdown',e=>{e.preventDefault();doSkill()});
}
window.addEventListener('keydown',e=>{
 if(!AR||!AR.running)return;
 if(e.key===' '){e.preventDefault();doAttack()}
 if(e.key==='e'||e.key==='E'||e.key==='Shift')doSkill();
});
function arenaStep(dt){
 if(AR.over&&AR.hp>0)return;
 AR.atkCd=Math.max(0,AR.atkCd-dt);AR.skillCd=Math.max(0,AR.skillCd-dt);
 AR.invuln=Math.max(0,AR.invuln-dt);
 [AR.anim,AR.hurtAnim].forEach(a=>{if(a)a.t+=dt});
 if(AR.anim&&!AR.anim.fired&&animPhase(AR.anim)>=1){AR.anim.fired=true;applyAttackHit(AR.anim.skill,AR.anim.ult)}
 if(AR.anim&&AR.anim.t>=AR.anim.dur&&AR.hp>0)AR.anim=null;
 if(AR.hurtAnim&&AR.hurtAnim.t>=AR.hurtAnim.dur)AR.hurtAnim=null;
 // 移動（搖桿/鍵盤/點地/追目標）
 let mx=AR.joy.dx,my=AR.joy.dy;
 if(keys.ArrowLeft||keys.a)mx-=1;if(keys.ArrowRight||keys.d)mx+=1;
 if(keys.ArrowUp||keys.w)my-=1;if(keys.ArrowDown||keys.s)my+=1;
 const animLock=AR.anim&&animPhase(AR.anim)<2;
 if(!mx&&!my&&!animLock){
  let goal=null;
  if(AR.target&&!AR.target.dead){const d=Math.hypot(AR.target.x-AR.px,AR.target.y-AR.py);
   if(d>104)goal=AR.target;else if(AR.atkCd<=0)doAttack()}
  else if(AR.dest){if(Math.hypot(AR.dest.x-AR.px,AR.dest.y-AR.py)>14)goal=AR.dest;else AR.dest=null}
  if(goal){const dx=goal.x-AR.px,dy=goal.y-AR.py,d=Math.hypot(dx,dy)||1;mx=dx/d;my=dy/d}
 }else if(mx||my){AR.dest=null;AR.target=null}
 const len=Math.hypot(mx,my),speed=272;
 if(len>.14&&!animLock){
  mx/=Math.max(1,len);my/=Math.max(1,len);
  AR.vx+=(mx*speed-AR.vx)*Math.min(1,dt*10);AR.vy+=(my*speed-AR.vy)*Math.min(1,dt*10);
  AR.face=mx<-.25?-1:mx>.25?1:AR.face;
  AR.dirTarget=((Math.round(Math.atan2(my,mx)/(Math.PI/4))%8)+8)%8;
 }else{AR.vx*=Math.pow(.0005,dt);AR.vy*=Math.pow(.0005,dt);
  if(Math.hypot(AR.vx,AR.vy)<8){AR.vx=0;AR.vy=0}}
 if(AR.dir!==AR.dirTarget){AR.turnT+=dt;
  if(AR.turnT>=.06){AR.turnT=0;const df=((AR.dirTarget-AR.dir)%8+8)%8;
   AR.dir=((AR.dir+(df<=4?1:-1))%8+8)%8}}
 const sp=Math.hypot(AR.vx,AR.vy);AR.moving=sp>26;
 if(AR.moving){AR.dist+=sp*dt;AR.phase+=dt*(4+sp/34)*1.5}else AR.phase+=dt*2.1;
 AR.px=Math.max(36,Math.min(innerWidth-36,AR.px+AR.vx*dt));
 AR.py=Math.max(150,Math.min(innerHeight-26,AR.py+AR.vy*dt));
 // 自動普攻：怪靠近就打（不用一直按）
 if(!AR.over&&AR.atkCd<=0&&!AR.anim){
  const near=nearestMonster(skillOf(curSkin().id).atk==='slash'||skillOf(curSkin().id).atk==='punch'?128:300);
  if(near)doAttack();
 }
 // 生成怪物（波次越來越多）
 AR.spawnT-=dt;
 const alive=AR.monsters.filter(m=>!m.dead).length;
 const maxAlive=Math.min(4+AR.wave,11);
 if(AR.spawnT<=0&&alive<maxAlive&&AR.kills+alive<ARENA_CAP){
  spawnMonster();AR.spawnT=Math.max(.55,1.7-AR.wave*.16);
 }
 // 怪物AI：追玩家→起手→撲咬命中→收招（真的會打人）
 AR.monsters.forEach(m=>{
  if(m.anim)m.anim.t+=dt;if(m.hurtAnim)m.hurtAnim.t+=dt;
  if(m.dead){m.deathT=(m.deathT||0)+dt;return}
  m.atkCd-=dt;m.slowT=Math.max(0,m.slowT-dt);
  const dx=AR.px-m.x,dy=AR.py-m.y,d=Math.hypot(dx,dy)||1;
  m.face=dx<0?-1:1;
  m.dirTarget=((Math.round(Math.atan2(dy,dx)/(Math.PI/4))%8)+8)%8;
  if(m.dir!==m.dirTarget){m.turnT=(m.turnT||0)+dt;
   if(m.turnT>=.08){m.turnT=0;const df=((m.dirTarget-m.dir)%8+8)%8;m.dir=((m.dir+(df<=4?1:-1))%8+8)%8}}
  const atkLock=m.anim&&animPhase(m.anim)<3;
  if(m.anim&&!m.anim.fired&&animPhase(m.anim)>=1){
   m.anim.fired=true;
   if(d<96&&!AR.over)hurtPlayer(m.dmg,Math.atan2(dy,dx)); // 撲咬命中幀才扣血
  }
  if(m.anim&&m.anim.t>=m.anim.dur)m.anim=null;
  if(m.hurtAnim&&m.hurtAnim.t>=m.hurtAnim.dur)m.hurtAnim=null;
  if(d<74&&m.atkCd<=0&&!AR.over){m.anim=newAnim('atk',.52);m.atkCd=1.05+Math.random()*.5}
  if(!atkLock&&d>56){
   const spd=m.speed*(m.slowT>0?.45:1);
   m.vx+=(dx/d*spd-m.vx)*Math.min(1,dt*4);m.vy+=(dy/d*spd-m.vy)*Math.min(1,dt*4);
  }else{m.vx*=Math.pow(.001,dt);m.vy*=Math.pow(.001,dt)}
  // 怪物互相推開不疊在一起
  AR.monsters.forEach(o=>{if(o!==m&&!o.dead){const ox=m.x-o.x,oy=m.y-o.y,od=Math.hypot(ox,oy);
   if(od>0&&od<54){m.vx+=ox/od*46*dt*8;m.vy+=oy/od*46*dt*8}}});
  m.x+=m.vx*dt;m.y+=m.vy*dt;
  m.dist+=Math.hypot(m.vx,m.vy)*dt;m.phase+=dt*7;
 });
 AR.monsters=AR.monsters.filter(m=>!(m.dead&&(m.deathT||0)>.6));
 // 投射物
 AR.projs.forEach(pr=>{
  pr.t+=dt;pr.x+=pr.vx*dt;pr.y+=pr.vy*dt;
  AR.fx.push({type:'p',x:pr.x,y:pr.y,vx:-pr.vx*.08,vy:20,t:0,dur:.3,color:pr.color,r:4});
  AR.monsters.slice().forEach(m=>{
   if(m.dead||pr.hitSet.has(m))return;
   if(Math.hypot(m.x-pr.x,(m.y-52)-pr.y)<46){
    pr.hitSet.add(m);
    if(pr.aoe>0){AR.fx.push({type:'ring',x:pr.x,y:pr.y,t:0,dur:.42,color:pr.color,r:pr.aoe});
     AR.monsters.slice().forEach(o=>{if(!o.dead&&Math.hypot(o.x-pr.x,(o.y-52)-pr.y)<pr.aoe)
      damageMonster(o,pr.dmg,pr.ang,300,pr.color)});pr.t=pr.life}
    else{damageMonster(m,pr.dmg,pr.ang,210,pr.color);if(pr.slow)m.slowT=2;
     if(!pr.pierce)pr.t=pr.life}
   }});
 });
 AR.projs=AR.projs.filter(pr=>pr.t<pr.life);
 // 特效/浮字
 AR.fx.forEach(f=>{f.t+=dt;
  if(f.type==='p'){f.x+=f.vx*dt;f.y+=f.vy*dt;f.vy+=260*dt}
  if(f.type==='rainHit'&&!f.done&&f.t>=0){f.done=true;
   AR.monsters.slice().forEach(m=>{if(!m.dead&&Math.hypot(m.x-f.x,m.y-f.y)<62)
    damageMonster(m,f.dmg,-Math.PI/2,120,f.color)});burst(f.x,f.y,f.color,6)}});
 AR.fx=AR.fx.filter(f=>f.t<f.dur);
 AR.floats.forEach(f=>f.t+=dt);AR.floats=AR.floats.filter(f=>f.t<1.05);
 AR.shake*=Math.pow(.001,dt);if(AR.shake<.2)AR.shake=0;
 updateArenaHud();
}
function drawArenaPlayer(ctx){
 const saved={x:player.x,y:player.y,dir:player.dir,dist:player.dist,phase:player.phase,moving:player.moving,face:player.face};
 const a=AR.anim||AR.hurtAnim;
 const tr=animTransform(a,arenaFaceAng());
 player.x=AR.px+tr.ox;player.y=AR.py+tr.oy;player.dir=AR.dir;player.dist=AR.dist;
 player.phase=AR.phase;player.moving=AR.moving&&!a;player.face=AR.face;
 ctx.save();
 if(AR.invuln>0&&Math.floor(performance.now()/90)%2===0&&!AR.over)ctx.globalAlpha=.45;
 if(tr.alpha!=null)ctx.globalAlpha=tr.alpha;
 ctx.translate(AR.px,AR.py);ctx.rotate(tr.tilt);ctx.scale(.60,.60*tr.squash);ctx.translate(-AR.px,-AR.py);
 // 女法師大招起手：光球逐漸爆滿全身
 const sk=skillOf(curSkin().id);
 drawPlayer(ctx);
 ctx.restore();
 if(a&&a.ult&&sk.type==='orb'&&animPhase(a)===0){
  const r=14+ (a.t/a.dur)*4*86;
  const g=ctx.createRadialGradient(AR.px,AR.py-56,4,AR.px,AR.py-56,r);
  g.addColorStop(0,'rgba(255,255,230,.95)');g.addColorStop(.55,'rgba(255,226,122,.72)');g.addColorStop(1,'rgba(255,180,60,0)');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(AR.px,AR.py-56,r,0,7);ctx.fill();
 }
 if(tr.flash>0){ctx.fillStyle='rgba(255,60,40,'+(tr.flash*.34)+')';
  ctx.beginPath();ctx.ellipse(AR.px,AR.py-54,44,58,0,0,7);ctx.fill()}
 Object.assign(player,saved);
 // 名字＋技能名
 ctx.textAlign='center';ctx.font='900 15px sans-serif';
 ctx.fillStyle='rgba(0,0,0,.55)';roundRect(ctx,AR.px-58,AR.py-142,116,24,10);ctx.fill();
 ctx.fillStyle='#ffe27a';ctx.fillText(curName+'・'+sk.icon+sk.name,AR.px,AR.py-125);
}
function drawArena(ctx,vw,vh,time){
 // 道場地板
 const g=ctx.createLinearGradient(0,0,0,vh);g.addColorStop(0,'#3a2410');g.addColorStop(1,'#241407');
 ctx.fillStyle=g;ctx.fillRect(0,0,vw,vh);
 for(let y=110;y<vh;y+=46){ctx.fillStyle=(y/46)%2?'rgba(255,220,160,.05)':'rgba(0,0,0,.10)';
  ctx.fillRect(0,y,vw,46);ctx.fillStyle='rgba(0,0,0,.35)';ctx.fillRect(0,y,vw,3)}
 for(let x=0;x<vw;x+=92){ctx.fillStyle='rgba(0,0,0,.16)';ctx.fillRect(x,110,3,vh)}
 // 中央榻榻米圓陣
 ctx.save();ctx.translate(vw/2,vh*0.56);ctx.scale(1,.62);
 ctx.fillStyle='#7a8a4a';ctx.beginPath();ctx.arc(0,0,Math.min(vw,vh)*.40,0,7);ctx.fill();
 ctx.strokeStyle='#c0272d';ctx.lineWidth=10;ctx.beginPath();ctx.arc(0,0,Math.min(vw,vh)*.40,0,7);ctx.stroke();
 ctx.strokeStyle='rgba(255,226,122,.7)';ctx.lineWidth=4;ctx.beginPath();ctx.arc(0,0,Math.min(vw,vh)*.30,0,7);ctx.stroke();
 ctx.fillStyle='rgba(255,255,255,.16)';ctx.font='900 120px sans-serif';ctx.textAlign='center';
 ctx.fillText('練',0,44);ctx.restore();
 // 上方鳥居＋布條
 pxR(ctx,0,0,vw,104,'#2a1408');
 pxR(ctx,vw/2-190,14,380,34,'#c0272d');pxR(ctx,vw/2-150,54,300,20,'#8a1f1f');
 pxR(ctx,vw/2-160,14,24,96,'#8a1f1f');pxR(ctx,vw/2+136,14,24,96,'#8a1f1f');
 ctx.fillStyle='#ffe9b8';ctx.font='900 30px sans-serif';ctx.textAlign='center';
 ctx.fillText('⚔️ 練功房・一隻 $100',vw/2,40);
 [70,vw-70].forEach(lx=>{pxR(ctx,lx-3,0,6,34,'#c99a5b');
  pxR(ctx,lx-24,34,48,44,'#d92c1a');pxR(ctx,lx-16,28,32,8,'#ffd76a');pxR(ctx,lx-16,76,32,8,'#ffd76a')});
 ctx.save();
 if(AR.shake)ctx.translate((Math.random()-.5)*AR.shake,(Math.random()-.5)*AR.shake);
 const ents=[];
 AR.monsters.forEach(m=>ents.push({y:m.y,fn:()=>{
  const a=m.anim||m.hurtAnim;
  const ang=Math.atan2(AR.py-m.y,AR.px-m.x);
  const tr=animTransform(a,ang);
  ctx.save();if(tr.alpha!=null)ctx.globalAlpha=tr.alpha;
  ctx.translate(m.x+tr.ox,m.y+tr.oy);ctx.rotate(tr.tilt);ctx.scale(1,tr.squash);ctx.translate(-m.x,-m.y);
  drawPerson(ctx,m.x,m.y,.64,null,m.phase,!m.dead&&!a,m.face,false,false,
   {sprite:m.char.sprite,dir:m.dir,dist:m.dist});
  ctx.restore();
  if(tr.flash>0&&!m.dead){ctx.fillStyle='rgba(255,255,255,'+(tr.flash*.4)+')';
   ctx.beginPath();ctx.ellipse(m.x,m.y-54,42,56,0,0,7);ctx.fill()}
  if(!m.dead){ // 血條＋名字
   ctx.fillStyle='rgba(0,0,0,.6)';roundRect(ctx,m.x-40,m.y-132,80,11,5);ctx.fill();
   ctx.fillStyle=m.hp/m.maxhp>.4?'#37e08a':'#ff4a3a';
   roundRect(ctx,m.x-38,m.y-130,76*Math.max(0,m.hp/m.maxhp),7,4);ctx.fill();
   ctx.font='800 12px sans-serif';ctx.textAlign='center';ctx.fillStyle='#ffe9b8';
   ctx.fillText(m.char.name,m.x,m.y-138);
  }
 }}));
 ents.push({y:AR.py,fn:()=>drawArenaPlayer(ctx)});
 ents.sort((a,b)=>a.y-b.y).forEach(e=>e.fn());
 // 特效
 AR.fx.forEach(f=>{
  const r=Math.max(0,f.t/f.dur);
  if(f.t<0)return;
  if(f.type==='p'){ctx.globalAlpha=1-r;ctx.fillStyle=f.color;
   ctx.beginPath();ctx.arc(f.x,f.y,f.r*(1-r*.5),0,7);ctx.fill();ctx.globalAlpha=1}
  else if(f.type==='arc'){ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.ang);
   ctx.strokeStyle=f.color;ctx.globalAlpha=1-r;ctx.lineWidth=13*(1-r)+4;ctx.lineCap='round';
   ctx.beginPath();ctx.arc(0,0,f.r,-1.05+r*1.5,-.15+r*1.5);ctx.stroke();ctx.restore();ctx.globalAlpha=1}
  else if(f.type==='xslash'){ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.ang);
   ctx.strokeStyle=f.color;ctx.globalAlpha=1-r;ctx.lineWidth=11;ctx.lineCap='round';
   const L=f.r*(0.4+r*.6);
   ctx.beginPath();ctx.moveTo(-L,-L*.7);ctx.lineTo(L,L*.7);ctx.moveTo(-L,L*.7);ctx.lineTo(L,-L*.7);ctx.stroke();
   ctx.restore();ctx.globalAlpha=1}
  else if(f.type==='ring'||f.type==='spawn'){ctx.strokeStyle=f.color;ctx.globalAlpha=1-r;
   ctx.lineWidth=7;ctx.beginPath();ctx.ellipse(f.x,f.y,f.r*r,f.r*r*.62,0,0,7);ctx.stroke();ctx.globalAlpha=1}
  else if(f.type==='whirl'){ctx.save();ctx.translate(f.x,f.y);ctx.rotate(r*12);
   ctx.strokeStyle=f.color;ctx.globalAlpha=1-r;ctx.lineWidth=10;ctx.lineCap='round';
   for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(0,0,f.r*(0.5+r*.5),i*2.1,i*2.1+1.5);ctx.stroke()}
   ctx.restore();ctx.globalAlpha=1}
  else if(f.type==='beam'){ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.ang);
   ctx.globalAlpha=1-r;ctx.fillStyle=f.color;ctx.fillRect(0,-13,f.len,26);
   ctx.fillStyle='#fff';ctx.fillRect(0,-5,f.len,10);ctx.restore();ctx.globalAlpha=1}
  else if(f.type==='beamUp'){const gg=ctx.createLinearGradient(0,f.y-260,0,f.y);
   gg.addColorStop(0,'rgba(255,243,176,0)');gg.addColorStop(1,f.color);
   ctx.globalAlpha=(1-r)*.8;ctx.fillStyle=gg;ctx.fillRect(f.x-42,f.y-260,84,260);ctx.globalAlpha=1}
  else if(f.type==='cone'){ctx.save();ctx.translate(f.x,f.y);ctx.rotate(f.ang);
   ctx.globalAlpha=(1-r)*.75;ctx.fillStyle=f.color;
   ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,f.r*(0.4+r*.6),-.55,.55);ctx.closePath();ctx.fill();
   ctx.restore();ctx.globalAlpha=1}
  else if(f.type==='rainHit'){ctx.globalAlpha=1-r;ctx.font='26px sans-serif';ctx.textAlign='center';
   ctx.fillText(f.icon,f.x,f.y-70*(1-r));ctx.globalAlpha=1}
 });
 AR.projs.forEach(pr=>{ctx.font='30px sans-serif';ctx.textAlign='center';
  ctx.save();ctx.translate(pr.x,pr.y);ctx.rotate(pr.ang);ctx.fillText(pr.icon,0,10);ctx.restore()});
 AR.floats.forEach(f=>{const r=f.t/1.05;ctx.globalAlpha=1-r*r;
  ctx.font='900 '+(f.big?27:20)+'px sans-serif';ctx.textAlign='center';
  ctx.lineWidth=4;ctx.strokeStyle='rgba(0,0,0,.75)';
  ctx.strokeText(f.txt,f.x,f.y-r*56);ctx.fillStyle=f.color;ctx.fillText(f.txt,f.x,f.y-r*56);
  ctx.globalAlpha=1});
 ctx.restore();
}
function arenaLoop(ts){
 if(!AR||!AR.running)return;
 const dt=Math.min(.05,(ts-AR.last)/1000||.016);AR.last=ts;
 const cv=$('arenaCanvas');if(!cv)return;
 const dpr=Math.min(2,window.devicePixelRatio||1),vw=cv.clientWidth,vh=cv.clientHeight;
 if(cv.width!==Math.round(vw*dpr)||cv.height!==Math.round(vh*dpr)){
  cv.width=Math.round(vw*dpr);cv.height=Math.round(vh*dpr)}
 arenaStep(dt);
 const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
 drawArena(ctx,vw,vh,ts/1000);
 requestAnimationFrame(arenaLoop);
}
window.__openArena=openArena;window.__skillOf=skillOf;


/* ===== v2.6.0 排行榜LED招牌燈 ===== */
const LED_COLORS=['#ff2e88','#ffe27a','#37e08a','#4db2ff','#b388ff','#ff8a3a'];
function ledFrameHTML(){ // 方框四邊各色燈泡繞圈跑（CSS動畫，依序延遲=跑馬燈）
 let h='<div class="ledFrame" aria-hidden="true">';let i=0;
 const bulb=(x,y)=>{h+='<i class="ledBulb" style="left:'+x+'%;top:'+y+'%;--i:'+(i++)+';--c:'+LED_COLORS[i%LED_COLORS.length]+'"></i>'};
 for(let k=0;k<=14;k++)bulb(k/14*100,0);
 for(let k=1;k<=20;k++)bulb(100,k/20*100);
 for(let k=13;k>=0;k--)bulb(k/14*100,100);
 for(let k=19;k>=1;k--)bulb(0,k/20*100);
 return h+'</div>';
}
function drawLedRect(ctx,x,y,w,h,time){ // 入口看板canvas版：燈泡繞圈閃
 const step=34,per=2*(w+h);let idx=0;
 const put=(bx,by)=>{const on=((Math.floor(time*7)-idx)%6+6)%6<2;
  ctx.globalAlpha=on?1:.28;ctx.fillStyle=LED_COLORS[idx%LED_COLORS.length];
  ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=on?16:0;
  ctx.beginPath();ctx.arc(bx,by,on?8:6,0,7);ctx.fill();idx++};
 for(let d=0;d<w;d+=step)put(x+d,y);
 for(let d=step;d<h;d+=step)put(x+w,y+d);
 for(let d=w-step;d>0;d-=step)put(x+d,y+h);
 for(let d=h-step;d>0;d-=step)put(x,y+d);
 ctx.globalAlpha=1;ctx.shadowBlur=0;
}
function drawJukebox(ctx,t,time){ // v2.9.22 復古CD點唱機站在底座台子上：台面貼機身底、台子貼地有影子，不浮空
 const x=t.x-t.w/2,y=t.y-t.h/2,topY=t.y+2,groundY=t.y+76; // 機身圖底(alpha)約 t.y+7，台面 t.y+2 接住；台底 groundY 貼地
 // 地面影子：貼台子底邊
 ctx.fillStyle='rgba(0,0,0,.42)';ctx.beginPath();ctx.ellipse(t.x,groundY+3,168,23,0,0,7);ctx.fill();
 ctx.fillStyle='rgba(0,0,0,.30)';ctx.beginPath();ctx.ellipse(t.x,groundY+1,132,15,0,0,7);ctx.fill();
 // 台子：底座 plinth＋正面＋台面（梯形透視）
 pxR(ctx,t.x-156,groundY-13,312,13,'#2a1608');pxR(ctx,t.x-156,groundY-13,312,4,'#c99a5b'); // 底座貼地
 pxR(ctx,t.x-144,topY+16,288,groundY-13-(topY+16),'#4a2438'); // 正面
 pxR(ctx,t.x-144,topY+16,288,5,'#ffd76a');
 pxR(ctx,t.x-128,topY+27,256,groundY-13-(topY+27)-5,'#5d2d46'); // 正面內板
 ctx.fillStyle='#6e3a56';ctx.beginPath(); // 台面
 ctx.moveTo(t.x-144,topY+16);ctx.lineTo(t.x+144,topY+16);ctx.lineTo(t.x+128,topY-12);ctx.lineTo(t.x-128,topY-12);ctx.closePath();ctx.fill();
 ctx.strokeStyle='#ffd76a';ctx.lineWidth=3;ctx.stroke();
 // 機身在台面上的接觸影
 ctx.fillStyle='rgba(0,0,0,.38)';ctx.beginPath();ctx.ellipse(t.x,topY+7,108,12,0,0,7);ctx.fill();
 if(sprReady('jukebox-retro')){
  const im=SPR['jukebox-retro'],w=270,h=w*im.naturalHeight/im.naturalWidth;
  ctx.save();ctx.imageSmoothingEnabled=false;
  ctx.shadowColor='rgba(255,180,80,.85)';ctx.shadowBlur=JK.playing?30+Math.sin(time*6)*7:18; // 播放時燈光呼吸，機身不上下浮
  ctx.drawImage(im,t.x-w/2,y+78-h,w,h);ctx.restore();
 }else{pxR(ctx,x+30,y-196,t.w-60,topY-(y-196),'#3d2a1e')}
 // 暖燈繞菱形邊追逐閃（固定跟機身，不浮動）
 const cx=t.x,top=y-252,pts=[[cx,top],[cx+118,top+86],[cx+124,top+214],[cx+72,top+302],[cx-72,top+302],[cx-124,top+214],[cx-118,top+86],[cx,top]];
 let idx=0;
 for(let s=0;s<pts.length-1;s++){const[a,b]=[pts[s],pts[s+1]],n=Math.max(2,Math.floor(Math.hypot(b[0]-a[0],b[1]-a[1])/30));
  for(let i=0;i<n;i++){const px=a[0]+(b[0]-a[0])*i/n,py=a[1]+(b[1]-a[1])*i/n;
   const on=((Math.floor(time*8)-idx)%5+5)%5<2;idx++;
   ctx.globalAlpha=on?1:.3;ctx.fillStyle='#ffbe50';ctx.shadowColor='#ffb040';ctx.shadowBlur=on?18:0;
   ctx.beginPath();ctx.arc(px,py,on?8:6,0,7);ctx.fill();}}
 ctx.globalAlpha=1;ctx.shadowBlur=0;
 // 台子正面名牌
 pxR(ctx,t.x-78,topY+24,156,32,'#160404');ctx.strokeStyle='#c99a5b';ctx.lineWidth=2;ctx.strokeRect(t.x-78,topY+24,156,32);
 ctx.fillStyle='#ffd76a';ctx.font='900 23px sans-serif';ctx.textAlign='center';
 ctx.fillText(JK.playing?'♪ 播放中 ♪':'🎵 點唱機',t.x,topY+47);
 if(nearTable===t){ctx.strokeStyle='#ffe27a';ctx.lineWidth=6;ctx.strokeRect(t.x-160,t.y-322,320,groundY+8-(t.y-322))}
}

/* ===== 點唱機：手機音樂＋線上廣播FM＋我的最愛（v2.9.1 移除 YouTube 音樂） =====
   廣播電台清單即時向公開電台目錄 radio-browser 抓台灣台（跟台灣收音機App同樣那些台），
   抓不到時用備援清單；播放用 <audio>，離開點唱機/去玩遊戲音樂繼續播。 */
const JK={mode:'',playing:false,title:'',audio:null,files:[],fileIdx:-1,shuffle:false,repeat:1,
 radio:[],radioLoaded:false,radioLoading:false,vol:0.85,flip:0};
try{JK.vol=Math.min(1,Math.max(0,parseFloat(localStorage.getItem('jukeVol')||'0.85')))}catch(e){}
try{localStorage.removeItem('jukeYtList')}catch(e){} // v2.9.1 清掉舊 YouTube 清單
try{JK.shuffle=localStorage.getItem('jukeShuffle')==='1';JK.repeat=+localStorage.getItem('jukeRepeat')||0}catch(e){}
function saveJukeModes(){try{localStorage.setItem('jukeShuffle',JK.shuffle?'1':'0');localStorage.setItem('jukeRepeat',String(JK.repeat))}catch(e){}}
/* v2.6.3 播放清單：記住歌名/順序；檔案本體瀏覽器限制重開要再選一次，選了自動對回去 */
function saveJukePlaylist(){try{localStorage.setItem('jukePlaylist',JSON.stringify(JK.files.map(f=>({name:f.name,path:f.path||'',uri:f.uri||''}))))}catch(e){}}
function jukeFileReady(f){return !!(f&&(f.url||f.uri))}
try{JK.files=(JSON.parse(localStorage.getItem('jukePlaylist')||'[]')||[]).map(f=>({name:f.name,path:f.path||'',uri:f.uri||'',url:null}))}catch(e){JK.files=[]}
function jukeAddFiles(items){ // items:{name,path,url} 加入清單（同名同路徑已在清單就補上檔案不重複）
 let firstNew=-1,added=0;
 items.forEach(it=>{
  let i=JK.files.findIndex(f=>(it.uri&&f.uri===it.uri)||(f.name===it.name&&((f.path||'')===(it.path||'')||!jukeFileReady(f))));
  if(i>=0){if((it.url&&!JK.files[i].url)||(it.uri&&!JK.files[i].uri)){if(it.url)JK.files[i].url=it.url;if(it.uri)JK.files[i].uri=it.uri;JK.files[i].path=it.path||JK.files[i].path;if(firstNew<0)firstNew=i}}
  else{JK.files.push(it);if(firstNew<0)firstNew=JK.files.length-1;added++}
 });
 saveJukePlaylist();return{firstNew,added};
}
let jukeFavs={radio:[],file:[]};
try{jukeFavs=Object.assign(jukeFavs,JSON.parse(localStorage.getItem('jukeFavs')||'{}'));delete jukeFavs.yt}catch(e){}
function saveJukeFavs(){try{localStorage.setItem('jukeFavs',JSON.stringify(jukeFavs))}catch(e){}}
function isFav(kind,key){return (jukeFavs[kind]||[]).includes(key)}
function toggleFav(kind,key){const a=jukeFavs[kind]||(jukeFavs[kind]=[]);
 const i=a.indexOf(key);if(i>=0)a.splice(i,1);else a.unshift(key);saveJukeFavs();return i<0}
/* 使用者最愛七台（照他截圖原名，預先放進我的最愛） */
const SEED_STATIONS=[
 {name:'Ai Radio Taiwan 智能無人化AI音樂電台',url:'https://n10.rcs.revma.com/h4ta80hbqwuvv.mp3',tags:'AI音樂'},
 {name:'Big B Radio CPop',url:'https://antares.dribbcast.com/proxy/cpop?mp=/s',tags:'華語流行'},
 {name:'Big B Radio APop',url:'https://antares.dribbcast.com/proxy/apop?mp=/s',tags:'亞洲流行'},
 {name:'中廣音樂網 i radio',url:'https://n03.rcs.revma.com/ndk05tyy2tzuv',tags:'音樂放不完'},
 {name:'best港都983電台·高雄 FM98.3',url:'https://n10.rcs.revma.com/q2m07dc59duvv',tags:'高雄 FM98.3'},
 {name:'A·Line Radio網路音樂台',url:'hichannel:A-Line Radio',tags:'舒服好聲音'},
 {name:'Kiss Radio大眾廣播 FM99.9',url:'hichannel:KISS RADIO 大眾廣播電台',tags:'高雄 FM99.9'},
];
JK.radio=SEED_STATIONS.slice();
try{if(localStorage.getItem('jukeSeed260')!=='1'){
 jukeFavs.radio=SEED_STATIONS.map(r=>r.url).concat((jukeFavs.radio||[]).filter(u=>!SEED_STATIONS.some(r=>r.url===u)));
 saveJukeFavs();localStorage.setItem('jukeSeed260','1')}}catch(e){}
/* v2.6.7 廣播修復：舊死連結的最愛換成新串流（Big B 換址、A·Line/Kiss 改 HiChannel 即時取） */
try{const OLD2NEW={'https://n10.rcs.revma.com/h4ta80hbqwuvv':'https://n10.rcs.revma.com/h4ta80hbqwuvv.mp3','https://cpop.bigbradio.net/s':'https://antares.dribbcast.com/proxy/cpop?mp=/s',
 'https://apop.bigbradio.net/s':'https://antares.dribbcast.com/proxy/apop?mp=/s',
 'http://202.39.43.67:1935/live/RA000001/chunklist.m3u8':'hichannel:A-Line Radio',
 'https://kissradiow-hichannel.cdn.hinet.net/live/RA000040/chunklist.m3u8':'hichannel:KISS RADIO 大眾廣播電台'};
 jukeFavs.radio=[...new Set((jukeFavs.radio||[]).map(u=>OLD2NEW[u]||u))];
 SEED_STATIONS.forEach(r=>{if(!jukeFavs.radio.includes(r.url))jukeFavs.radio.push(r.url)});
 saveJukeFavs()}catch(e){}
JK.tab='fav';JK.fileKw='';JK.hls=null;JK.radioRetry=0;
const RADIO_FALLBACK=[
 {name:'SomaFM Groove Salad（輕音樂）',url:'https://ice1.somafm.com/groovesalad-128-mp3',tags:'chill'},
 {name:'SomaFM Drone Zone（放鬆）',url:'https://ice1.somafm.com/dronezone-128-mp3',tags:'ambient'},
 {name:'SomaFM Secret Agent（爵士）',url:'https://ice1.somafm.com/secretagent-128-mp3',tags:'jazz'},
];
function jukeAudio(){if(!JK.audio){JK.audio=new Audio();JK.audio.preload='none';
 JK.audio.addEventListener('ended',()=>{if(JK.mode!=='file')return;
  if(JK.repeat===2){jukePlayFile(JK.fileIdx);return}
  if(!JK.shuffle&&JK.repeat===0&&JK.fileIdx>=JK.files.length-1){JK.playing=false;jukeUi();return}
  jukeNext(1)});
 JK.audio.addEventListener('error',()=>{if(JK.mode==='radio'||JK.mode==='file'){
  JK.playing=false;jukeUi();
  toast('<div class="settleLabel">📻 這個台現在播不出來</div><div class="settleFormula">換一台試試，或檢查網路</div>',3000)}});
 JK.audio.addEventListener('playing',()=>{JK.playing=true;jukeUi()});
 JK.audio.addEventListener('pause',()=>{JK.playing=false;jukeUi()});
 }JK.audio.volume=JK.vol;return JK.audio}
function jukeStopAll(except){
 if(JK.hls){try{JK.hls.destroy()}catch(e){}JK.hls=null}
 if(except!=='audio'&&JK.audio){try{JK.audio.pause();JK.audio.removeAttribute('src');JK.audio.load()}catch(e){}}
 if(except!=='native'&&window.AndroidJuke&&window.AndroidJuke.stopNative){try{AndroidJuke.stopNative()}catch(e){}} JK.native=false;
 if(!except){JK.mode='';JK.title='';JK.playing=false}
 jukeUi();
}
let jukeAutoScanTried=false,jukePendingPlay=-1;
function jukePlayFile(i){
 if(!JK.files.length)return;
 const idx=((i%JK.files.length)+JK.files.length)%JK.files.length;
 const f=JK.files[idx];
 JK.fileIdx=idx;JK.mode='file';JK.title=f.name;
 if(!jukeFileReady(f)){
  JK.playing=false;jukeUi();
  if(window.AndroidJuke&&window.AndroidJuke.scanAllMusic&&!jukeAutoScanTried){
   jukeAutoScanTried=true;jukePendingPlay=idx;
   toast('<div class="settleLabel">🎵 '+escHtml(f.name)+'</div><div class="settleFormula">重新對上手機音樂中，馬上播…</div>',3600);
   try{AndroidJuke.scanAllMusic()}catch(e){}
  }else{
   toast('<div class="settleLabel">📂 這首檔案要再選一次</div><div class="settleFormula">去「我的音樂」按一鍵匯入或選音樂，選回來點 CD 就播</div>',4200);
   JK.tab='files';jukeUi();
  }
  return;
 }
 jukeStopAll('audio');JK.mode='file';JK.title=f.name;JK.fileIdx=idx;
 toast('<div class="settleLabel">🎵 '+escHtml(f.name)+'</div><div class="settleFormula">播放中…</div>',1800);
 if(f.uri&&window.AndroidJuke&&window.AndroidJuke.playUri){
  JK.native=true;JK.playing=false;jukeUi();
  try{AndroidJuke.playUri(f.uri,JK.vol)}catch(e){JK.native=false;
   toast('<div class="settleLabel">🎵 這首播不出來</div><div class="settleFormula">換一首試試</div>',3200);jukeUi()}
  return;
 }
 JK.native=false;
 const a=jukeAudio();a.src=f.url;
 a.play().then(()=>{JK.playing=true;jukeUi()}).catch(()=>{JK.playing=false;jukeUi();
  toast('<div class="settleLabel">🎵 這首播不出來</div><div class="settleFormula">換一首試試</div>',3200)});
 jukeUi();
}
window.__jukeNativeState=function(st){if(st==='playing'&&JK.mode==='file'){JK.playing=true;jukeUi()}};
window.__jukeNativeEnded=function(){if(JK.mode!=='file')return;
 if(JK.repeat===2){jukePlayFile(JK.fileIdx);return}
 if(!JK.shuffle&&JK.repeat===0&&JK.fileIdx>=JK.files.length-1){JK.playing=false;jukeUi();return}
 jukeNext(1)};
window.__jukeNativeError=function(){if(JK.mode!=='file')return;JK.playing=false;jukeUi();
 toast('<div class="settleLabel">🎵 這首播不出來</div><div class="settleFormula">檔案可能被移走，去「我的音樂」一鍵匯入再點一次</div>',3800)};
/* v2.6.7：原生橋抓文字（繞 CORS）；iPad/瀏覽器用 fetch */
let jukeFetchSeq=0;const jukeFetchCbs={};
window.__jukeFetch=function(id,b64){const cb=jukeFetchCbs[id];delete jukeFetchCbs[id];if(!cb)return;
 let txt='';try{txt=b64?decodeURIComponent(escape(atob(b64))):''}catch(e){try{txt=atob(b64||'')}catch(e2){}}
 cb(txt)};
function jukeFetchText(url){return new Promise(res=>{
 if(window.AndroidJuke&&window.AndroidJuke.fetchText){
  const id=++jukeFetchSeq;jukeFetchCbs[id]=res;
  setTimeout(()=>{if(jukeFetchCbs[id]){delete jukeFetchCbs[id];res('')}},12000);
  try{window.AndroidJuke.fetchText(url,id);return}catch(e){delete jukeFetchCbs[id]}}
 fetch(url).then(r=>r.ok?r.text():'').then(res).catch(()=>res(''))})}
/* HiChannel 台（A·Line/Kiss）：即時查頻道 id 再拿帶 token 的 m3u8，不然 403/404 */
async function resolveHichannel(title){
 const kw=encodeURIComponent(title.split(' ')[0]);
 const listTxt=await jukeFetchText('https://hichannel.hinet.net/radio/channelList.do?keyword='+kw);
 let list=[];try{list=(JSON.parse(listTxt)||{}).list||[]}catch(e){}
 const norm=t=>String(t||'').toLowerCase().replace(/[\s·・]/g,'');
 let ch=list.find(c=>norm(c.channel_title)===norm(title))
   ||list.find(c=>norm(c.channel_title).includes(norm(title.split(' ')[0])));
 if(!ch&&list.length)ch=list[0];
 if(!ch)throw new Error('no channel');
 const cpTxt=await jukeFetchText('https://hichannel.hinet.net/radio/cp.do?id='+encodeURIComponent(ch.channel_id));
 let url='';try{url=(JSON.parse(cpTxt)||{})._adc||''}catch(e){}
 if(!url){const m=cpTxt.match(/https?:[^"'\s]+\.m3u8[^"'\s]*/);url=m?m[0]:''}
 if(!url)throw new Error('no stream');
 return url;
}
function jukePlayStream(url){
 const a=jukeAudio();
 if(JK.hls){try{JK.hls.destroy()}catch(e){}JK.hls=null}
 const isHls=/\.m3u8(\?|$)/i.test(url);
 if(isHls&&window.Hls&&Hls.isSupported()&&!a.canPlayType('application/vnd.apple.mpegurl')){
  JK.hls=new Hls({enableWorker:true,liveSyncDurationCount:3});
  JK.hls.loadSource(url);JK.hls.attachMedia(a);
  JK.hls.on(Hls.Events.MANIFEST_PARSED,()=>a.play().catch(()=>{}));
  JK.hls.on(Hls.Events.ERROR,(ev,d)=>{if(d&&d.fatal){
   if(d.type===Hls.ErrorTypes.NETWORK_ERROR){try{JK.hls.startLoad()}catch(e){}}
   else if(d.type===Hls.ErrorTypes.MEDIA_ERROR){try{JK.hls.recoverMediaError()}catch(e){}}
   else{JK.playing=false;jukeUi()}}});
 }else{
  a.src=url;a.play().then(()=>{JK.playing=true;jukeUi()}).catch(()=>{JK.playing=false;jukeUi()});
 }
}
async function jukePlayRadio(st){
 jukeStopAll('audio');JK.mode='radio';JK.title=st.name;JK.radioCur=st.url;JK.radioSt=st;
 toast('<div class="settleLabel">📻 '+escHtml(st.name)+'</div><div class="settleFormula">連線中…</div>',2200);
 jukeUi();
 try{
  const url=st.url.startsWith('hichannel:')?await resolveHichannel(st.url.slice(10)):st.url;
  if(JK.mode!=='radio'||JK.radioCur!==st.url)return; // 已換台/停止
  jukePlayStream(url);
 }catch(e){JK.playing=false;jukeUi();
  toast('<div class="settleLabel">📻 這個台現在播不出來</div><div class="settleFormula">換一台試試，或檢查網路</div>',3200)}
}
function jukeToggle(){
 if(JK.mode==='file'&&JK.native&&window.AndroidJuke){
  if(JK.playing){try{AndroidJuke.pauseNative()}catch(e){}JK.playing=false;jukeUi()}
  else{try{AndroidJuke.resumeNative()}catch(e){}}
  return}
 if(JK.mode&&JK.audio){
  if(JK.playing)JK.audio.pause();
  else if(JK.audio.src)JK.audio.play().then(()=>{JK.playing=true;jukeUi()}).catch(()=>jukeUi());
  else if(JK.mode==='file')jukePlayFile(JK.fileIdx<0?0:JK.fileIdx);
 }
}
function jukeNext(dir){
 if(JK.mode==='file'&&JK.files.length){
  const ready=JK.files.map((f,i)=>jukeFileReady(f)?i:-1).filter(i=>i>=0);
  if(JK.shuffle&&ready.length>1){let n;do{n=ready[Math.floor(Math.random()*ready.length)]}while(n===JK.fileIdx);jukePlayFile(n)}
  else jukePlayFile(JK.fileIdx+dir)}
 else if(JK.mode==='radio'&&JK.radio.length){
  const i=JK.radio.findIndex(r=>r.url===JK.radioCur);
  jukePlayRadio(JK.radio[((i+dir)%JK.radio.length+JK.radio.length)%JK.radio.length])}
}
async function loadRadioStations(){
 if(JK.radioLoaded||JK.radioLoading)return;JK.radioLoading=true;jukeUi();
 const hosts=['https://de1.api.radio-browser.info','https://de2.api.radio-browser.info','https://nl1.api.radio-browser.info'];
 for(const h of hosts){
  try{
   const r=await fetch(h+'/json/stations/bycountry/Taiwan?order=clickcount&reverse=true&hidebroken=true&limit=60');
   if(!r.ok)continue;
   const list=await r.json();
   const seen=new Set(),out=[];
   (list||[]).forEach(st=>{const url=st.url_resolved||st.url;
    if(!url||seen.has(url))return;if(/cpop\.bigbradio|apop\.bigbradio|202\.39\.43\.67/.test(url))return; // 死連結拿掉；http/m3u8 現在有 HLS+混合內容支援
    seen.add(url);
    out.push({name:String(st.name||'電台').trim(),url,
     tags:[st.tags,st.codec,st.bitrate?st.bitrate+'kbps':''].filter(Boolean).join('・')})});
   if(out.length){const merged=SEED_STATIONS.concat(out.filter(r=>!SEED_STATIONS.some(x=>x.url===r.url)));merged.sort((a,b)=>((SEED_STATIONS.some(x=>x.url===a.url)?0:1)-(SEED_STATIONS.some(x=>x.url===b.url)?0:1))||((a.url.includes('.m3u8')?1:0)-(b.url.includes('.m3u8')?1:0)));JK.radio=merged;JK.radioLoaded=true;break}
  }catch(e){}
 }
 if(!JK.radioLoaded){JK.radio=SEED_STATIONS.concat(RADIO_FALLBACK);JK.radioLoaded=true;JK.radioFallback=true}
 JK.radioLoading=false;jukeUi();
}
function favStar(kind,key){return '<button class="jukeDel" data-fav="'+kind+'" data-key="'+escHtml(key)+'" aria-label="最愛">'
 +(isFav(kind,key)?'⭐':'☆')+'</button>'}
function jukeUi(){
 const mini=$('jukeMini');
 if(mini){mini.classList.toggle('on',!!JK.mode);
  const t=mini.querySelector('.t');if(t)t.textContent=(JK.mode==='radio'?'📻 ':'🎵 ')+JK.title;
  const pb=mini.querySelector('[data-mini="toggle"]');if(pb)pb.textContent=JK.playing?'⏸':'▶️'}
 const panel=$('jukePanel');
 if(panel&&panel.classList.contains('on'))renderJukebox(panel);
}
function openJukebox(keep){
 let el=$('jukePanel');
 if(!el){el=document.createElement('div');el.id='jukePanel';document.body.appendChild(el)}
 el.classList.add('on');renderJukebox(el);loadRadioStations();
}
function closeJukebox(){const el=$('jukePanel');if(el)el.classList.remove('on');
 jukeUi()}

function jukeFlipItems(){ // CD翻頁內容：我的音樂優先，其次廣播最愛
 if(JK.files.length)return JK.files.map((f,i)=>({title:f.name,kind:'file',i,sub:'我的音樂'}));
 const fav=(jukeFavs.radio||[]).map(u=>JK.radio.find(r=>r.url===u)).filter(Boolean);
 const list=fav.length?fav:JK.radio.slice(0,24);
 return list.map(r=>({title:r.name,kind:'radio',url:r.url,sub:'廣播'}));
}
function jukeFlipHTML(){
 const items=jukeFlipItems(),per=6,pages=Math.max(1,Math.ceil(items.length/per));
 JK.flip=Math.min(Math.max(0,JK.flip||0),pages-1);
 const page=items.slice(JK.flip*per,JK.flip*per+per);
 const cols=['#c83c46','#4678c8','#f0b43c','#5ab46e','#aa5ac8','#f0783c'];
 let h='<div class="jukeFlip" id="jukeFlip"><img class="jukeFlipImg" src="sprites/jukebox-retro.webp?v=305" alt="">'
  +'<div class="jukeFlipWin">';
 if(!page.length)h+='<div class="jukeFlipEmpty">還沒歌<br>去「我的音樂」匯入<br>CD 就會在這裡翻</div>';
 page.forEach((it,i)=>{const on=(it.kind==='file'&&JK.mode==='file'&&JK.fileIdx===it.i)||(it.kind==='radio'&&JK.mode==='radio'&&JK.radioCur===it.url);
  h+='<button class="jukeCD'+(on?' on':'')+'" style="background:'+cols[i%6]+'" data-flip-kind="'+it.kind+'" data-flip-i="'+(it.i!=null?it.i:'')+'" data-flip-url="'+escHtml(it.url||'')+'"><span class="jukeCDdisc"></span><span class="jukeCDt">'+escHtml(it.title)+'</span><small>'+(on?(JK.playing?'🔊 播放中':'🎵 已選')+'・':'')+it.sub+'</small></button>'});
 h+='</div><div class="jukeFlipBar"><button class="btn" id="jukeFlipPrev">◀ 翻上一頁</button>'
  +'<span>CD '+(JK.flip+1)+' / '+pages+' 頁・點 CD 就播・左右滑也能翻</span>'
  +'<button class="btn" id="jukeFlipNext">翻下一頁 ▶</button></div></div>';
 return h;
}
function jukeFlipGo(d){const pages=Math.max(1,Math.ceil(jukeFlipItems().length/6));
 JK.flip=(JK.flip+d+pages)%pages;jukeUi()}
function renderJukebox(el){
 const prevScroll=(el.querySelector('.jukeScroll')||{}).scrollTop||0;
 const prevList=(el.querySelector('.jukeListScroll')||{}).scrollTop||0;
 const favRadio=(jukeFavs.radio||[]).map(u=>JK.radio.find(r=>r.url===u)).filter(Boolean);
 const favFiles=JK.files.map((f,i)=>({f,i})).filter(o=>isFav('file',o.f.name));
 const radioRow=r=>'<div class="jukeRow'+(JK.mode==='radio'&&JK.radioCur===r.url?' on':'')+'">'
  +'<span class="grow" data-radio="'+escHtml(r.url)+'">📻 '+escHtml(r.name)
  +(r.tags?'<br><small>'+escHtml(r.tags)+'</small>':'')+'</span>'+favStar('radio',r.url)+'</div>';
 const fileRow=(f,i)=>'<div class="jukeRow'+(JK.mode==='file'&&JK.fileIdx===i?' on':'')+(jukeFileReady(f)?'':' jukeMissing')+'">'
  +'<span class="grow" data-file="'+i+'">'+(JK.mode==='file'&&JK.fileIdx===i&&JK.playing?'🔊 ':'🎵 ')+(i+1)+'. '+escHtml(f.name)
  +(jukeFileReady(f)?'':'<br><small>點我會自動對上手機音樂再播</small>')+'</span>'+favStar('file',f.name)
  +'<button class="jukeDel" data-file-del="'+i+'" aria-label="移除">🗑</button></div>';
 el.innerHTML='<div class="jukeCard">'+ledFrameHTML()
  +'<div class="jukeHead"><div class="promptTitle">🎵 點唱機<small>手機音樂・線上廣播 FM・邊玩邊聽</small></div>'
  +'<button class="wardCloseX" id="jukeCloseX" aria-label="關閉">✕</button></div>'
  +jukeFlipHTML()
  +'<div class="jukeScroll">'
  +'<div class="jukeNow"><div class="jukeNowTitle">'+(JK.mode?escHtml(JK.title):'還沒點歌，選一首或一台吧')+'</div>'
  +'<div class="jukeEq'+(JK.playing?' playing':'')+'">'+'<i></i>'.repeat(14)+'</div>'
  +'<div class="jukeCtrls"><button class="btn" id="jukePrev">⏮</button>'
  +'<button class="btn primary" id="jukeToggle">'+(JK.playing?'⏸ 暫停':'▶️ 播放')+'</button>'
  +'<button class="btn" id="jukeNext">⏭</button>'
  +'<button class="btn" id="jukeStop">⏹ 停止</button></div>'
  +'<div class="jukeCtrls jukeModes"><button class="btn'+(JK.shuffle?' primary':'')+'" id="jukeShuffle">🔀 隨機'+(JK.shuffle?'開':'關')+'</button>'
  +'<button class="btn'+(JK.repeat?' primary':'')+'" id="jukeRepeat">🔁 '+(JK.repeat===2?'單曲重複':JK.repeat===1?'全部重複':'不重複')+'</button></div>'
  +'<div class="jukeVol">🔊 音量<input type="range" id="jukeVol" min="0" max="100" value="'+Math.round(JK.vol*100)+'"></div>'
  +'</div>'
  +'<div class="jukeTabs">'
  +[['fav','⭐ 最愛'],['radio','📻 廣播'],['files','📱 我的音樂'+(JK.files.length?'('+JK.files.length+')':'')] ]
    .map(t=>'<button class="btn jukeTab'+(JK.tab===t[0]?' primary':'')+'" data-juke-tab="'+t[0]+'">'+t[1]+'</button>').join('')
  +'</div>'
  +'<div class="jukeTabPage" data-page="fav"'+(JK.tab==='fav'?'':' style="display:none"')+'>'
  +((favRadio.length||favFiles.length)
    ?'<div class="jukeSec">⭐ 我的最愛</div>'
     +favFiles.map(o=>fileRow(o.f,o.i)).join('')
     +favRadio.map(radioRow).join('')
    :'<div class="jukeSec">⭐ 我的最愛</div><div class="jukeHint">按歌曲/電台右邊的 ☆ 就會收進來，之後在這裡最上面。</div>')
  +'</div><div class="jukeTabPage" data-page="files"'+(JK.tab==='files'?'':' style="display:none"')+'>'
  +'<div class="jukeSec">📱 我的音樂清單'+(JK.files.length?'（'+JK.files.length+' 首）':'')+'</div>'
  +'<div class="jukeHint">一次選很多首、或直接選一個音樂資料夾，整批進清單，點哪首播哪首，播完自動下一首。清單歌名和順序會記住；歌只在這台裝置播、不上傳，重開 App 檔案要再選一次（選回來自動對上清單）。</div>'
  +'<div class="jukePickRow"><button class="btn primary" id="jukeScanAll">📥 一鍵匯入手機所有音樂</button></div>'
  +'<div class="jukePickRow"><button class="btn primary" id="jukePick">📂 選音樂（可多選）</button>'
  +'<button class="btn primary" id="jukePickFolder">🗂 選音樂資料夾</button></div>'
  +'<div class="jukeInputRow"><input id="jukeFileKw" type="search" placeholder="🔍 找音檔，打歌名篩選…" value="'+escHtml(JK.fileKw)+'">'
  +(JK.fileKw?'<button class="btn" id="jukeFileKwClear">清除</button>':'')+'</div>'
  +'<input type="file" id="jukeFile" accept="audio/*" multiple style="display:none">'
  +'<input type="file" id="jukeFolder" accept="audio/*" multiple webkitdirectory style="display:none">'
  +(JK.files.length?'<div class="jukeListScroll">'+JK.files.map((f,i)=>({f,i})).filter(o=>!JK.fileKw||o.f.name.toLowerCase().includes(JK.fileKw.toLowerCase())).map(o=>fileRow(o.f,o.i)).join('')+'</div>'
    +'<button class="btn sitBtn" id="jukeClearFiles">🧹 清空清單</button>'
    :'<div class="jukeHint">清單還是空的，選音樂或資料夾加進來吧。</div>')
  +'</div><div class="jukeTabPage" data-page="radio"'+(JK.tab==='radio'?'':' style="display:none"')+'>'
  +'<div class="jukeSec">📻 線上廣播 FM（台灣電台）</div>'
  +(JK.radioLoading?'<div class="jukeHint">電台清單載入中…（需要網路）</div>'
    :JK.radioFallback?'<div class="jukeHint">台灣電台清單抓不到（沒網路？），先給你備援音樂台；有網路後重開點唱機再試。</div>':'')
  +'<div class="jukeListScroll">'+JK.radio.map(radioRow).join('')+'</div>'
  +'</div></div><div class="wardFoot"><button class="btn primary sitBtn" id="jukeClose">關閉（音樂繼續播）</button></div></div>';
 $('jukeClose').onclick=closeJukebox;$('jukeCloseX').onclick=closeJukebox;
 const fp=$('jukeFlipPrev'),fn=$('jukeFlipNext');
 if(fp)fp.onclick=()=>jukeFlipGo(-1);if(fn)fn.onclick=()=>jukeFlipGo(1);
 el.querySelectorAll('[data-flip-kind]').forEach(b=>b.onclick=()=>{
  const k=b.dataset.flipKind;
  if(k==='file')jukePlayFile(+b.dataset.flipI);
  else if(k==='radio'){const r=JK.radio.find(x=>x.url===b.dataset.flipUrl);if(r)jukePlayRadio(r)}});
 const fw=$('jukeFlip');
 if(fw){let sx=null;fw.ontouchstart=e=>{sx=e.touches[0].clientX};
  fw.ontouchend=e=>{if(sx==null)return;const dx=e.changedTouches[0].clientX-sx;sx=null;
   if(Math.abs(dx)>46)jukeFlipGo(dx<0?1:-1)}}

 el.querySelectorAll('[data-juke-tab]').forEach(n=>n.onclick=()=>{JK.tab=n.dataset.jukeTab;jukeUi();
  const sc=el.querySelector('.jukeScroll');if(sc)sc.scrollTop=0});
 {const sc=el.querySelector('.jukeScroll');if(sc&&prevScroll)sc.scrollTop=prevScroll;
  const ls=el.querySelector('.jukeListScroll');if(ls&&prevList)ls.scrollTop=prevList}
 $('jukeToggle').onclick=jukeToggle;
 $('jukePrev').onclick=()=>jukeNext(-1);
 $('jukeNext').onclick=()=>jukeNext(1);
 $('jukeStop').onclick=()=>jukeStopAll();
 const vol=$('jukeVol');
 vol.oninput=()=>{JK.vol=vol.value/100;
  try{localStorage.setItem('jukeVol',String(JK.vol))}catch(e){}
  if(JK.audio)JK.audio.volume=JK.vol;
  if(window.AndroidJuke&&window.AndroidJuke.setNativeVolume){try{AndroidJuke.setNativeVolume(JK.vol)}catch(e){}}
};
 $('jukeShuffle').onclick=()=>{JK.shuffle=!JK.shuffle;saveJukeModes();jukeUi()};
 $('jukeRepeat').onclick=()=>{JK.repeat=(JK.repeat+1)%3;saveJukeModes();jukeUi()};
 const audioExt=/\.(mp3|m4a|aac|wav|ogg|oga|flac|opus|wma)$/i;
 const addPicked=(fs,playFirst)=>{
   const audio=fs.filter(f=>(f.type&&f.type.startsWith('audio/'))||audioExt.test(f.name))
     .sort((a,b)=>String(a.webkitRelativePath||a.name).localeCompare(String(b.webkitRelativePath||b.name),'zh-Hant'));
   if(!audio.length){toast('<div class="settleLabel">🎵 沒找到音樂檔</div><div class="settleFormula">換個資料夾或選 mp3/m4a 等音樂檔</div>',3200);return}
   const r=jukeAddFiles(audio.map(f=>({name:f.name.replace(/\.[^.]+$/,''),
     path:f.webkitRelativePath||'',url:URL.createObjectURL(f)})));
   toast('<div class="settleLabel">🎵 清單現在 '+JK.files.length+' 首</div><div class="settleFormula">點清單裡任何一首就能播</div>',2600);
   if(playFirst&&r.firstNew>=0)jukePlayFile(r.firstNew);else jukeUi();
 };
 const pick=$('jukePick'),fin=$('jukeFile'),fold=$('jukeFolder');
 pick.onclick=()=>fin.click();
 fin.onchange=()=>{const fs=[...fin.files];fin.value='';if(fs.length)addPicked(fs,true)};
 $('jukePickFolder').onclick=()=>{
   if(window.AndroidJuke&&window.AndroidJuke.pickFolder){window.AndroidJuke.pickFolder();return}
   fold.click()};
 fold.onchange=()=>{const fs=[...fold.files];fold.value='';if(fs.length)addPicked(fs,true)};
 const scanBtn=$('jukeScanAll');
 if(scanBtn)scanBtn.onclick=()=>{
   if(window.AndroidJuke&&window.AndroidJuke.scanAllMusic){
     toast('<div class="settleLabel">📥 掃描手機音樂中…</div><div class="settleFormula">第一次會跳權限，按允許</div>',3000);
     window.AndroidJuke.scanAllMusic();
   }else toast('<div class="settleLabel">📥 iPad 用「選音樂」多選</div><div class="settleFormula">一鍵匯入是安卓手機功能</div>',3200)};
 const kwF=$('jukeFileKw');
 if(kwF){kwF.oninput=()=>{JK.fileKw=kwF.value;
   const pos=kwF.selectionStart;jukeUi();
   const n=$('jukeFileKw');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}}}
 const kwC=$('jukeFileKwClear');if(kwC)kwC.onclick=()=>{JK.fileKw='';jukeUi()};
 const clr=$('jukeClearFiles');
 if(clr)clr.onclick=()=>{JK.files.forEach(f=>{if(f.url)try{URL.revokeObjectURL(f.url)}catch(e){}});
   JK.files=[];JK.fileIdx=-1;if(JK.mode==='file')jukeStopAll();saveJukePlaylist();jukeUi()};
 el.querySelectorAll('[data-file-del]').forEach(n=>n.onclick=()=>{
   const i=+n.dataset.fileDel,f=JK.files[i];
   if(f&&f.url)try{URL.revokeObjectURL(f.url)}catch(e){}
   JK.files.splice(i,1);
   if(JK.mode==='file'&&JK.fileIdx===i){jukeStopAll();JK.fileIdx=-1}
   else if(JK.fileIdx>i)JK.fileIdx--;
   saveJukePlaylist();jukeUi()});
 el.querySelectorAll('[data-file]').forEach(n=>n.onclick=()=>jukePlayFile(+n.dataset.file));
 el.querySelectorAll('[data-radio]').forEach(n=>n.onclick=()=>{
  const st=JK.radio.find(r=>r.url===n.dataset.radio);if(st)jukePlayRadio(st)});
 el.querySelectorAll('[data-fav]').forEach(n=>n.onclick=()=>{
  const on=toggleFav(n.dataset.fav,n.dataset.key);
  toast('<div class="settleLabel">'+(on?'⭐ 已加入我的最愛':'☆ 已移出我的最愛')+'</div>',1500);jukeUi()});
}
/* 手機選資料夾（原生橋）：逐首讀進來變清單，不卡畫面 */
window.__jukeFolderReady=function(count){
 if(!count){toast('<div class="settleLabel">🎵 資料夾裡沒找到音樂</div>',3000);return}
 const items=[];
 for(let i=0;i<count;i++){try{
  const name=String(window.AndroidJuke.folderName(i)||('歌曲'+(i+1))).replace(/\.[^.]+$/,'');
  const uri=window.AndroidJuke.folderUri?window.AndroidJuke.folderUri(i):'';
  if(uri)items.push({name,path:'',uri,url:null});
 }catch(e){}}
 const r=jukeAddFiles(items);saveJukePlaylist();JK.tab='files';
 toast('<div class="settleLabel">🎵 清單現在 '+JK.files.length+' 首</div><div class="settleFormula">點 CD 或清單任何一首就播，重開也記得</div>',3400);
 if(r.firstNew>=0)jukePlayFile(r.firstNew);else jukeUi();
};
/* 一鍵匯入：原生掃完逐首讀進清單 */
window.__jukeMusicReady=function(count){
 if(count<0){jukePendingPlay=-1;toast('<div class="settleLabel">📥 沒給音樂權限</div><div class="settleFormula">再按一次一鍵匯入，跳出來按允許</div>',3600);return}
 if(!count){jukePendingPlay=-1;toast('<div class="settleLabel">📥 手機裡沒找到音樂</div>',3200);return}
 const items=[];
 for(let i=0;i<count;i++){try{
  const name=String(window.AndroidJuke.musicName(i)||('歌曲'+(i+1))).replace(/\.[^.]+$/,'');
  const uri=window.AndroidJuke.musicUri?window.AndroidJuke.musicUri(i):'';
  if(uri)items.push({name,path:'',uri,url:null});
 }catch(e){}}
 jukeAddFiles(items);saveJukePlaylist();
 const pending=jukePendingPlay;jukePendingPlay=-1;
 if(pending>=0&&JK.files[pending]&&jukeFileReady(JK.files[pending])){jukePlayFile(pending);return}
 JK.tab='files';
 toast('<div class="settleLabel">🎵 清單現在 '+JK.files.length+' 首</div><div class="settleFormula">點 CD 或清單任何一首就播，重開也記得</div>',3400);
 jukeUi();
};
/* 左上迷你播放條：去玩遊戲也看得到、按得到 */
(function(){
 const m=document.createElement('div');m.id='jukeMini';
 m.innerHTML='<span class="grip" title="拖我移動">⠿</span><span class="t"></span><button data-mini="toggle">⏸</button><button data-mini="next">⏭</button><button data-mini="stop">⏹</button>';
 document.body.appendChild(m);
 m.querySelector('[data-mini="toggle"]').onclick=e=>{e.stopPropagation();jukeToggle()};
 m.querySelector('[data-mini="next"]').onclick=e=>{e.stopPropagation();jukeNext(1)};
 m.querySelector('[data-mini="stop"]').onclick=e=>{e.stopPropagation();jukeStopAll()};
 /* v2.7.0 懸浮音樂可拖動：拖到哪放哪、記住位置，擋到畫面就拉開；輕點(沒拖)開點唱機 */
 function miniPlace(x,y){const w=m.offsetWidth||200,h=m.offsetHeight||56;
  x=Math.max(4,Math.min(innerWidth-w-4,x));y=Math.max(4,Math.min(innerHeight-h-4,y));
  m.style.left=x+'px';m.style.top=y+'px';return{x,y}}
 try{const p=JSON.parse(localStorage.getItem('jukeMiniPos')||'null');
  if(p&&typeof p.x==='number')requestAnimationFrame(()=>miniPlace(p.x*innerWidth,p.y*innerHeight))}catch(e){}
 let drag=null;
 m.addEventListener('pointerdown',e=>{
  if(e.target.closest('button'))return;
  const r=m.getBoundingClientRect();
  drag={id:e.pointerId,dx:e.clientX-r.left,dy:e.clientY-r.top,sx:e.clientX,sy:e.clientY,moved:false};
  try{m.setPointerCapture(e.pointerId)}catch(err){}});
 m.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(Math.abs(e.clientX-drag.sx)+Math.abs(e.clientY-drag.sy)>8)drag.moved=true;
  if(drag.moved){miniPlace(e.clientX-drag.dx,e.clientY-drag.dy);e.preventDefault()}});
 const dragEnd=e=>{if(!drag||e.pointerId!==drag.id)return;
  const wasMoved=drag.moved;drag=null;
  if(wasMoved){const r=m.getBoundingClientRect();
   try{localStorage.setItem('jukeMiniPos',JSON.stringify({x:r.left/innerWidth,y:r.top/innerHeight}))}catch(err){}
   m._justDragged=Date.now()}};
 m.addEventListener('pointerup',dragEnd);m.addEventListener('pointercancel',dragEnd);
 addEventListener('resize',()=>{const r=m.getBoundingClientRect();if(r.width)miniPlace(r.left,r.top)});
 m.onclick=()=>{if(Date.now()-(m._justDragged||0)<350)return;openJukebox()};
})();
window.__openJukebox=openJukebox;window.__jukeState=()=>({mode:JK.mode,playing:JK.playing,title:JK.title,
 files:JK.files.length,filesReady:JK.files.filter(f=>f.url).length,shuffle:JK.shuffle,repeat:JK.repeat,radio:JK.radio.length,favs:jukeFavs});


/* ===== v2.6.2 父子同桌排隊：主機權威快照＋客端意圖（借 records 通道，id 唯一不被去重擋） =====
   爸爸在玩某桌 -> 發布桌面狀態；iPad 按「排隊加入」-> 排隊中，這局結束自動入座，剩餘 AI 補。
   客端出牌只送意圖，主機驗證後套用再發布新快照；客端只看得到自己的牌。 */
const MP_GAME_NAMES={big2:'大老二',red:'撿紅點',seven:'排七',uno:'UNO',oldmaid:'抽鬼牌',texas:'德州撲克',mahjong:'麻將16張'};
let mpSeq=0,mpLastPubHash='',mpPubTimer=null,mpPendingPub=null;
let mpHostTable=null;           // 客端看到的爸爸桌面（最新一筆）
let mpSeenIntentSeq=0;          // 主機已處理的意圖序號（以 ts+seq 判斷）
const mpSeenIntents=new Set();
let mpQueueWanted=null;         // 客端想排隊的遊戲 id
let mpPingTimer=null;
function mpPost(entry){
 try{fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({entry})}).catch(()=>{})}catch(e){}
}
function mpPublish(payload){ // 主機：發布桌面快照（內容沒變不重發，200ms 節流合併）
 if(IS_GUEST)return;
 payload.hostId=presenceId;payload.hostName=curName;payload.ts=Date.now();
 const hash=JSON.stringify(payload,(k,v)=>k==='ts'?0:v);
 if(hash===mpLastPubHash)return;
 mpPendingPub={payload,hash};
 if(mpPubTimer)return;
 mpPubTimer=setTimeout(()=>{
  mpPubTimer=null;if(!mpPendingPub)return;
  const {payload:pl,hash:h}=mpPendingPub;mpPendingPub=null;mpLastPubHash=h;
  pl.seq=++mpSeq;pl.ts=Date.now();
  mpPost({id:'casino-table-'+presenceId+'-'+pl.ts+'-'+pl.seq,ts:pl.ts,gameId:'casino-table',
   gameName:'父子同桌',mode:'table',players:[curName],table:pl,
   winner:-1,result:'draw',score:'',durationSec:0,moves:0});
 },200);
}
function mpIntent(intent){ // 客端：送出牌/排隊/離開意圖
 intent.fromId=presenceId;intent.fromName=curName;try{intent.fromSkin=curSkin().id}catch(e){intent.fromSkin=wallet.skin||'jj'}intent.ts=Date.now();intent.seq=++mpSeq;
 mpPost({id:'casino-intent-'+presenceId+'-'+intent.ts+'-'+intent.seq,ts:intent.ts,gameId:'casino-intent',
  gameName:'父子同桌',mode:'intent',players:[curName],intent,
  winner:-1,result:'draw',score:'',durationSec:0,moves:0});
}
function mpDispatch(records){
 const now=Date.now();
 // 主機：處理客端意圖（排隊/出牌/離開/ping）
 if(!IS_GUEST){
  (records||[]).filter(e=>e&&e.gameId==='casino-intent'&&e.intent&&e.intent.fromId!==presenceId
    &&now-(e.ts||0)<120000&&!mpSeenIntents.has(e.id))
   .sort((a,b)=>(a.ts-b.ts)||((a.intent.seq||0)-(b.intent.seq||0)))
   .forEach(e=>{mpSeenIntents.add(e.id);
     if(e.intent.type==='queue')toast('<div class="settleLabel">🪑 '+escHtml(e.intent.fromName||'兒子')+' 想加入你這桌</div><div class="settleFormula">這局打完他就進來，剩下的位子 AI 補</div>',4200);
     try{if(window.__mpIntentHandler)window.__mpIntentHandler(e.intent)}catch(err){}});
  if(mpSeenIntents.size>600){const arr=[...mpSeenIntents];arr.slice(0,300).forEach(x=>mpSeenIntents.delete(x))}
  return;
 }
 // 客端：取爸爸最新桌面
 const tables=(records||[]).filter(e=>e&&e.gameId==='casino-table'&&e.table&&e.table.hostId!==presenceId
   &&now-(e.ts||0)<30000).sort((a,b)=>(b.ts-a.ts)||((b.table.seq||0)-(a.table.seq||0)));
 const latest=tables[0]?tables[0].table:null;
 if(latest&&( !mpHostTable||latest.ts!==mpHostTable.ts||latest.seq!==mpHostTable.seq)){
  mpHostTable=latest;
  try{if(window.__mpTableHandler)window.__mpTableHandler(latest)}catch(err){}
  mpRenderJoinUI();
 }else if(!latest&&mpHostTable&&now-mpHostTable.ts>30000){
  const prev=mpHostTable;mpHostTable=null;
  try{if(window.__mpTableHandler)window.__mpTableHandler({game:prev.game,phase:'idle',seats:[],queue:[],snap:null})}catch(err){}
  mpRenderJoinUI();
 }
}
function mpAmSeated(t){return !!(t&&t.seats&&t.seats.some(x=>x&&x.id===presenceId))}
function mpAmQueued(t){return !!(t&&t.queue&&t.queue.some(x=>x&&x.id===presenceId))}
function mpRenderJoinUI(){ // 客端：浮動「排隊加入爸爸那桌」按鈕＋排隊中面板
 let btn=$('mpJoinBtn'),panel=$('mpQueuePanel');
 const t=mpHostTable;
 const inCasino=(()=>{const e=$('casinoScreen');return e&&!e.classList.contains('hidden')})();
 const showBtn=!!(IS_GUEST&&t&&t.phase!=='idle'&&!mpAmSeated(t)&&!mpAmQueued(t)&&inCasino);
 if(showBtn){
  if(!btn){btn=document.createElement('button');btn.id='mpJoinBtn';document.body.appendChild(btn);
   btn.onclick=()=>{const tt=mpHostTable;if(!tt)return;mpQueueWanted=tt.game;
     mpIntent({type:'queue',game:tt.game});mpStartPing();
     toast('<div class="settleLabel">⏳ 排隊中</div><div class="settleFormula">爸爸這局打完，你就進去一起玩</div>',4200);
     mpRenderJoinUI();};}
  btn.textContent='🪑 爸爸在玩'+(MP_GAME_NAMES[t.game]||t.game)+'，點我排隊加入';
  btn.classList.add('on');
 }else if(btn)btn.classList.remove('on');
 const showPanel=!!(IS_GUEST&&t&&mpAmQueued(t)&&!mpAmSeated(t));
 if(showPanel){
  if(!panel){panel=document.createElement('div');panel.id='mpQueuePanel';document.body.appendChild(panel)}
  panel.innerHTML='<div class="mpQueueBox"><div style="font-size:52px">⏳</div>'
   +'<h2>排隊中</h2><p>爸爸正在玩'+(MP_GAME_NAMES[t.game]||t.game)+'<br>這局結束，你就進去一起玩<br>剩下的位子 AI 補</p>'
   +(t.log?'<p class="mpQueueLog">'+escHtml(t.log)+'</p>':'')
   +'<button class="btn" id="mpQueueCancel">取消排隊</button></div>';
  panel.classList.add('on');
  const c=$('mpQueueCancel');if(c)c.onclick=()=>{mpIntent({type:'leave',game:t.game});mpQueueWanted=null;
   panel.classList.remove('on');toast('<div class="settleLabel">已取消排隊</div>',2000)};
 }else if(panel)panel.classList.remove('on');
 if(IS_GUEST&&t&&(mpAmQueued(t)||mpAmSeated(t)))mpStartPing();
}
function mpStartPing(){ // 排隊/入座期間心跳，主機知道人還在
 if(mpPingTimer||!IS_GUEST)return;
 mpPingTimer=setInterval(()=>{
  const t=mpHostTable;
  if(!t||(!mpAmQueued(t)&&!mpAmSeated(t))){clearInterval(mpPingTimer);mpPingTimer=null;return}
  mpIntent({type:'ping',game:t.game});
 },4000);
}
setInterval(()=>{if(IS_GUEST)mpRenderJoinUI()},1200);
window.__MP={publish:mpPublish,intent:mpIntent,isGuest:!!IS_GUEST,myId:presenceId,
 myName:()=>curName,hostTable:()=>mpHostTable,gameNames:MP_GAME_NAMES,
 queueFor:(game)=>{mpQueueWanted=game;mpIntent({type:'queue',game});mpStartPing();mpRenderJoinUI()}};

})();
