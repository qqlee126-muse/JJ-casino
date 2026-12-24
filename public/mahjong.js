// ===== 麻將16張（台灣規則）你 vs 3 AI =====
(function(){
'use strict';
const NUM='一二三四五六七八九',WINDS='東南西北',DRAG='中發白',FLOW='春夏秋冬梅蘭竹菊';
const isSuit=t=>t<27,isHonor=t=>t>=27&&t<34,isFlower=t=>t>=34;
function tName(t){if(t<9)return NUM[t]+'萬';if(t<18)return NUM[t-9]+'筒';if(t<27)return NUM[t-18]+'條';
 if(t<31)return WINDS[t-27]+'風';if(t<34)return DRAG[t-31];return FLOW[t-34]}
function counts(hand){const c=new Array(34).fill(0);hand.forEach(t=>{if(t<34)c[t]++});return c}
// 胡牌判定：melds=已亮面子數，手牌需湊 (5-melds) 面子+1 將
function canWinC(c,need){ // need 面子數
 for(let i=0;i<34;i++)if(c[i]>=2){c[i]-=2;if(sets(c,need)){c[i]+=2;return true}c[i]+=2}
 return false}
function sets(c,need){if(need===0)return c.every(x=>x===0);
 let i=0;while(i<34&&c[i]===0)i++;if(i>=34)return false;
 if(c[i]>=3){c[i]-=3;if(sets(c,need-1)){c[i]+=3;return true}c[i]+=3}
 if(isSuit(i)&&i%9<=6&&c[i+1]>0&&c[i+2]>0){c[i]--;c[i+1]--;c[i+2]--;
  if(sets(c,need-1)){c[i]++;c[i+1]++;c[i+2]++;return true}c[i]++;c[i+1]++;c[i+2]++}
 return false}
function isWin(hand,melds){return canWinC(counts(hand),5-melds)}
// 向聽數（16張：-1胡 0聽牌）
const _shantenCache=new Map();
function shanten(hand,melds){
 const _ck=melds+'|'+hand.slice().sort((a,b)=>a-b).join(',');
 if(_shantenCache.has(_ck))return _shantenCache.get(_ck);
 const c=counts(hand),need=5-melds;let best=99,calls=0;const memo=new Map();
 function dfs(i,st,tt,pair){
  if(++calls>200000)return need*2-(2*st+Math.min(tt,need-st))-pair;
  const key=i+'|'+st+'|'+tt+'|'+pair+'|'+c.slice(i).join(',');
  if(memo.has(key))return memo.get(key);
  while(i<34&&c[i]===0)i++;
  let res;
  if(i>=34){const t=Math.min(tt,need-st);res=need*2-(2*st+t)-pair}
  else{res=99;
   const upd=v=>{if(v<res)res=v};
   if(c[i]>=3){c[i]-=3;upd(dfs(i,st+1,tt,pair));c[i]+=3}
   if(isSuit(i)&&i%9<=6&&c[i+1]>0&&c[i+2]>0){c[i]--;c[i+1]--;c[i+2]--;upd(dfs(i,st+1,tt,pair));c[i]++;c[i+1]++;c[i+2]++}
   if(!pair&&c[i]>=2){c[i]-=2;upd(dfs(i,st,tt,1));c[i]+=2}
   if(c[i]>=2){c[i]-=2;upd(dfs(i,st,tt+1,pair));c[i]+=2}
   if(isSuit(i)&&i%9<=7&&c[i+1]>0){c[i]--;c[i+1]--;upd(dfs(i,st,tt+1,pair));c[i]++;c[i+1]++}
   if(isSuit(i)&&i%9<=6&&c[i+2]>0){c[i]--;c[i+2]--;upd(dfs(i,st,tt+1,pair));c[i]++;c[i+2]++}
   c[i]--;upd(dfs(i,st,tt,pair));c[i]++}
  memo.set(key,res);return res}
 const _r=dfs(0,0,0,0);
 if(_shantenCache.size>4000)_shantenCache.clear();
 _shantenCache.set(_ck,_r);return _r}
function waits(hand,melds){const out=[],c=counts(hand);
 for(let t=0;t<34;t++)if(c[t]<4&&isWin(hand.concat(t),melds))out.push(t);return out}
// 台數計算
function taiCalc(p,winTile,zimo){
 const P=M.players[p],hand=P.hand.slice(),melds=P.melds;
 const list=[];let tai=0;const add=(n,v)=>{list.push([n,v]);tai+=v};
 const all=hand.concat([].concat.apply([],melds.map(m=>m.tiles)));
 const suits=new Set(all.filter(isSuit).map(t=>Math.floor(t/9)));
 const honors=all.some(isHonor);
 if(suits.size===1&&!honors)add('清一色',8);
 else if(suits.size===1&&honors)add('混一色',4);
 const concealed=melds.every(m=>m.type==='ankong');
 if(concealed&&zimo)add('門清自摸',3);
 else{if(concealed)add('門清',1);if(zimo)add('自摸',1)}
 if(!concealed&&!zimo&&hand.length===2)add('全求人',2);
 // 面子型態：找一種拆法判碰碰胡/平胡
 const decomp=decompose(counts(hand),5-melds);
 const meldTypes=melds.map(m=>m.type==='chow'?'seq':'trip');
 let allTrip=false,allSeq=false;
 decomp.forEach(d=>{const types=meldTypes.concat(d.sets);
  if(types.every(x=>x==='trip'))allTrip=true;
  if(types.every(x=>x==='seq')&&d.pair<27)allSeq=true});
 if(allTrip)add('碰碰胡',4);else if(allSeq)add('平胡',2);
 // 三元/風台（刻子或槓）
 const tripTiles=melds.filter(m=>m.type!=='chow').map(m=>m.tiles[0]);
 decomp.forEach(d=>d.trips.forEach(t=>{if(!tripTiles.includes(t))tripTiles.push(t)}));
 [31,32,33].forEach(t=>{if(tripTiles.includes(t))add(DRAG[t-31]+'台',1)});
 if(tripTiles.includes(27+M.roundWind))add('圈風台',1);
 const seat=(p-M.dealer+4)%4;
 if(tripTiles.includes(27+seat)&&seat!==M.roundWind)add('門風台',1);
 // 正花
 P.flowers.forEach(f=>{const pos=f<38?f-34:f-38;if(pos===seat)add('正花・'+FLOW[f-34],1)});
 if(p===M.dealer)add('莊家'+(M.lian?'連'+M.lian:''),1+M.lian*2);
 return{tai,list}}
function decompose(c,need){const out=[];
 for(let i=0;i<34;i++)if(c[i]>=2){c[i]-=2;decSets(c,need,[],[],i,out);c[i]+=2}
 return out}
function decSets(c,need,acc,trips,pair,out){
 if(out.length>24)return;
 if(need===0){if(c.every(x=>x===0))out.push({sets:acc.slice(),trips:trips.slice(),pair});return}
 let i=0;while(i<34&&c[i]===0)i++;if(i>=34)return;
 if(c[i]>=3){c[i]-=3;acc.push('trip');trips.push(i);decSets(c,need-1,acc,trips,pair,out);acc.pop();trips.pop();c[i]+=3}
 if(isSuit(i)&&i%9<=6&&c[i+1]>0&&c[i+2]>0){c[i]--;c[i+1]--;c[i+2]--;acc.push('seq');
  decSets(c,need-1,acc,trips,pair,out);acc.pop();c[i]++;c[i+1]++;c[i+2]++}}

// ===== 對局狀態 =====
let M=null,gen=0,selTile=-1;
let NAMES=['你','AI 阿明','AI 阿華','AI 阿珍'];
/* v2.6.2 父子同桌：兒子排隊，下一局入座（對家座位2），AI 補其餘；主機權威 */
const MJMP={guestId:null,guestName:'',guestSkin:'',guestSeat:-1,queue:null,lastSeen:0,guestSettle:null,autoTimer:null,promptSeq:0,remoteActs:null};
const MJGUEST={active:false,seat:-1,settledKey:''};
function mjIsHuman(p){return p===0||p===MJMP.guestSeat}
let MJ_AI_SEATS=[];
/* v2.7.4 一輪（4局）固定同三位AI，下一輪（sessionId換）才重抽；兒子中途入座只換他那位 */
let MJ_SESSION_ID=null,MJ_SEAT_AI=[null,null,null,null];
function mjSetNames(){ /* v2.7.0 隨機抓50位AI進桌 */
 const sid=M?M.sessionId:null;
 if(sid!==MJ_SESSION_ID){MJ_SESSION_ID=sid;MJ_SEAT_AI=[null,null,null,null];
  const drawn=window.__drawAiOpponents?window.__drawAiOpponents(3):[];
  for(let i=1;i<4;i++)MJ_SEAT_AI[i]=drawn[i-1]||null}
 NAMES=[MJMP.guestSeat>0?((window.__wallet&&window.__wallet.name)||'爸爸'):'你','','',''];
 MJ_AI_SEATS=[{name:NAMES[0],skin:(window.__wallet&&window.__wallet.skin)||'jj'},null,null,null];
 for(let i=1;i<4;i++){if(i===MJMP.guestSeat){NAMES[i]=MJMP.guestName;MJ_AI_SEATS[i]={name:MJMP.guestName,skin:MJMP.guestSkin||'jj'}}
  else{const a=MJ_SEAT_AI[i];MJ_AI_SEATS[i]=a||null;NAMES[i]=a?a.name:'AI 阿明'}}
}
function mjSeatGuest(){
 MJMP.guestSeat=2;
 if(MJMP.queue){MJMP.guestId=MJMP.queue.id;MJMP.guestName=MJMP.queue.name;MJMP.guestSkin=MJMP.queue.skin||'';MJMP.queue=null}
 MJMP.lastSeen=Date.now();mjSetNames();
}
function mjPublish(){
 if(MJGUEST.active||!window.__MP||window.__MP.isGuest||!M)return;
 const snap={players:M.players.map((P,i)=>({hand:i===MJMP.guestSeat?P.hand:{n:P.hand.length},
   melds:P.melds,discards:P.discards,flowers:P.flowers})),
  wallN:M.wall.length,turn:M.turn,dealer:M.dealer,roundWind:M.roundWind,lian:M.lian,
  scores:M.scores,over:M.over,msg:M.msg,banner:M.banner,lastDiscard:M.lastDiscard,
  canDiscardFor:M.canDiscard?0:(M._canDiscardFor!=null?M._canDiscardFor:-1),
  promptLabels:MJMP.remoteActs?MJMP.remoteActs.map(a=>a.label):null,promptSeq:MJMP.promptSeq,
  handsDone:M.handsDone,sessionDone:M.sessionDone,resultInfo:M.resultInfo||null,round:M.round,
  drawn:(M.drawnFor===MJMP.guestSeat?M.drawnTile:null),claimInfo:M.claimInfo||null};
 window.__MP.publish({game:'mahjong',phase:M.over?'over':'playing',
  bet:(window.__wallet&&window.__wallet.bet)||100,
  seats:[0,1,2,3].map(i=>({id:i===0?window.__MP.myId:i===MJMP.guestSeat?MJMP.guestId:null,name:NAMES[i],skin:MJ_AI_SEATS[i]?MJ_AI_SEATS[i].skin:'jj'})),
  queue:MJMP.queue?[{id:MJMP.queue.id,name:MJMP.queue.name,skin:MJMP.queue.skin||''}]:[],
  log:M.msg||'',snap,settle:M.over?MJMP.guestSettle:null});
}
function mjPublishIdle(){
 if(MJGUEST.active||!window.__MP||window.__MP.isGuest)return;
 window.__MP.publish({game:'mahjong',phase:'idle',bet:100,seats:[],queue:[],log:'',snap:null,settle:null});
}
function mjPromptFor(p,acts){ // 真人提示：爸爸本機跳按鈕，兒子送到 iPad 跳按鈕
 if(p===0){promptHuman(acts);return}
 MJMP.remoteActs=acts;MJMP.promptSeq++;M.prompt=null;M.canDiscard=false;M._canDiscardFor=-1;
 M.msg='等 '+NAMES[p]+' 決定…';render();
}
function mjClaimPrompt(p,from,t,acts){M.claimInfo={from,tile:t};return mjPromptFor(p,acts)}
function mjHumanDiscardPhase(p){
 const opts=kongOptions(p);
 const acts=opts.map(o=>({label:(o.type==='ankong'?'暗槓 ':'加槓 ')+tName(o.tile),
  fn:()=>doKong(p,o)}));
 if(p===0){M.prompt=acts.length?acts:null;M.canDiscard=true;M._canDiscardFor=0;render()}
 else{MJMP.remoteActs=acts.length?acts:null;if(acts.length)MJMP.promptSeq++;
  M.prompt=null;M.canDiscard=false;M._canDiscardFor=p;render()}
}
function newMatch(){M={scores:[0,0,0,0],dealer:0,roundWind:0,lian:0,round:1,handsDone:0,sessionDone:false,penaltyPaid:false,sessionId:Date.now()};startRound()}
function buildWall(){const w=[];
 for(let t=0;t<34;t++)for(let k=0;k<4;k++)w.push(t);
 for(let f=34;f<42;f++)w.push(f);
 for(let i=w.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[w[i],w[j]]=[w[j],w[i]]}
 return w}
function startRound(){
 if(MJMP.queue&&!MJGUEST.active)mjSeatGuest();mjSetNames();MJMP.remoteActs=null;
 gen++;selTile=-1;
 M.wall=buildWall();M.players=[0,1,2,3].map(()=>({hand:[],melds:[],discards:[],flowers:[]}));
 M.turn=M.dealer;M.lastDiscard=null;M.drawnTile=null;M.drawnFor=-1;M.claimInfo=null;M.over=false;M.settled=false;M.msg='';M.prompt=null;M.banner=null;M.canDiscard=false;
 for(let k=0;k<16;k++)for(let p=0;p<4;p++)M.players[p].hand.push(M.wall.pop());
 for(let p=0;p<4;p++){replaceFlowers(p);sortHand(p)}
 M.msg=WINDS[M.roundWind]+'圈・莊家 '+NAMES[M.dealer]+'，莊家摸牌';
 render();later(()=>drawPhase(M.dealer),600)}
function sortHand(p){M.players[p].hand.sort((a,b)=>a-b)}
function replaceFlowers(p){const P=M.players[p];let again=true,guard=0;
 while(again&&guard++<40){again=false;
  for(let i=P.hand.length-1;i>=0;i--)if(isFlower(P.hand[i])){
   P.flowers.push(P.hand[i]);P.hand.splice(i,1);
   if(M.wall.length)P.hand.push(M.wall.shift());again=true}}}
function later(fn,ms){const g=gen;setTimeout(()=>{if(g===gen&&M&&!M.over)fn()},ms)}
// v2.4.9 提示停頓：AI打牌/吃碰槓胡先跳大提示停1.2秒再繼續
function announce(text,tile,fn){M.banner={text,tile};M.canDiscard=false;render();
 const g=gen;setTimeout(()=>{if(g!==gen||!M)return;M.banner=null;fn()},1200)}
function drawTile(p){ // 回傳摸到的牌（花自動補）
 let t=M.wall.pop(),guard=0;
 while(t!==undefined&&isFlower(t)&&guard++<16){M.players[p].flowers.push(t);
  M.msg=NAMES[p]+' 補花 '+FLOW[t-34];t=M.wall.shift()}
 if(t!==undefined)M.players[p].hand.push(t);
 return t}
function drawPhase(p){
 if(M.wall.length<=16){return endRound(-1,null,false)} // 留16張流局
 M.turn=p;M.claimInfo=null;const t=drawTile(p);M.drawn=t;M.drawnTile=t;M.drawnFor=p;sortHand(p);
 M.msg=NAMES[p]+' 摸牌'+(p===0?'，點牌再點一次打出':'');
 render();
 if(isWin(M.players[p].hand,M.players[p].melds.length)){
  if(mjIsHuman(p)){M.msg='🀄 摸到 '+tName(t)+' 可以自摸，要不要胡？';render();
   return mjPromptFor(p,[{label:'要，胡！（自摸）',fn:()=>endRound(p,t,true)},
   {label:'不要，繼續打',fn:()=>mjHumanDiscardPhase(p)}])}
  return announce(NAMES[p]+' 自摸！',t,()=>endRound(p,t,true))}
 if(mjIsHuman(p))mjHumanDiscardPhase(p);else later(()=>aiDiscard(p),750)}
function kongOptions(p){const P=M.players[p],c=counts(P.hand),opts=[];
 for(let t=0;t<34;t++)if(c[t]===4)opts.push({type:'ankong',tile:t});
 P.melds.forEach(m=>{if(m.type==='pong'&&c[m.tiles[0]]>0)opts.push({type:'addkong',tile:m.tiles[0]})});
 return opts}
function doKong(p,opt){
 const P=M.players[p];
 if(opt.type==='ankong'){P.hand=P.hand.filter(t=>t!==opt.tile);
  P.melds.push({type:'ankong',tiles:[opt.tile,opt.tile,opt.tile,opt.tile]})}
 else{P.hand.splice(P.hand.indexOf(opt.tile),1);
  const m=P.melds.find(m=>m.type==='pong'&&m.tiles[0]===opt.tile);
  m.type='kong';m.tiles.push(opt.tile)}
 M.msg=NAMES[p]+(opt.type==='ankong'?' 暗槓 ':' 加槓 ')+tName(opt.tile);
 announce(NAMES[p]+(opt.type==='ankong'?' 暗槓！':' 加槓！'),opt.tile,()=>{ // 槓後補牌
  if(M.wall.length<=16)return endRound(-1,null,false);
  const t=drawTile(p);M.drawn=t;M.drawnTile=t;M.drawnFor=p;sortHand(p);render();
  if(isWin(P.hand,P.melds.length)){
   if(mjIsHuman(p)){M.msg='🀄 槓上摸到 '+tName(t)+' 可以自摸，要不要胡？';render();
    return mjPromptFor(p,[{label:'要，胡！（槓上自摸）',fn:()=>endRound(p,t,true)},
    {label:'不要，繼續打',fn:()=>mjHumanDiscardPhase(p)}])}
   return announce(NAMES[p]+' 槓上自摸！',t,()=>endRound(p,t,true))}
  if(mjIsHuman(p))mjHumanDiscardPhase(p);else later(()=>aiDiscard(p),700)})}
function humanDiscardPhase(){mjHumanDiscardPhase(0)}
function aiDiscard(p){
 if(!M||M.over||M.turn!==p||mjIsHuman(p))return; /* 舊計時器不替別人打牌 */
 const P=M.players[p],ko=kongOptions(p);
 if(ko.length&&Math.random()<0.9)return doKong(p,ko[0]);
 const t=chooseDiscard(p);
 discard(p,t)}
/* v2.9.14 麻將AI加強（約七段）：向聽＋進張效率（ukeire，扣掉看得到的牌）＋
   防守（對手副露多/後盤時，沒打過的牌較危險、現物安全）＋牌價值。
   只用自己手牌與公開資訊（牌河/副露），不看別人手牌、不作弊。 */
function visibleCounts(p){ // 公開看得到的牌：自己的手牌＋四家牌河＋副露
 const c=counts(M.players[p].hand);
 M.players.forEach(pl=>{pl.discards.forEach(t=>{if(t<34)c[t]++});
  pl.melds.forEach(m=>m.tiles.forEach(t=>{if(t<34)c[t]++}))});
 return c}
function ukeire(hand,melds,vis){ // 進張種類與剩餘張數（摸到能降向聽）
 const cur=shanten(hand,melds),hc=counts(hand);let kinds=0,tiles=0;
 for(let t=0;t<34;t++){const left=4-(vis?vis[t]:0);if(left<=0)continue;
  // 只算有關聯的牌（手上有、或同花色距離2內），無關孤張不可能降向聽，省時間
  const rel=hc[t]>0||(isSuit(t)&&[t-2,t-1,t+1,t+2].some(x=>x>=0&&x<27
    &&Math.floor(x/9)===Math.floor(t/9)&&hc[x]>0));
  if(!rel)continue;
  if(shanten(hand.concat(t),melds)<cur){kinds++;tiles+=left}}
 return{kinds,tiles}}
function dangerOf(p,t){ // 防守危險度：對手副露越多/牌河越長越可能聽牌；現物安全
 let danger=0;
 for(let q=0;q<4;q++){if(q===p)continue;const Q=M.players[q];
  const threat=Q.melds.length*2+(Q.discards.length>=10?1:0)+(Q.discards.length>=14?1:0);
  if(threat<3)continue;
  if(Q.discards.includes(t))continue; // 現物：他打過的牌他不會胡這張
  danger+=threat;
  if(isSuit(t)){const r=t%9; // 筋牌略安全：對手打過同花色 r±3
   if(Q.discards.some(d=>isSuit(d)&&Math.floor(d/9)===Math.floor(t/9)&&Math.abs(d%9-r)===3))danger-=1}}
 return Math.max(0,danger)}
function chooseDiscard(p){
 const P=M.players[p],hand=P.hand,melds=P.melds.length,vis=visibleCounts(p);
 const cand=[...new Set(hand)].map(t=>{
  const rest=hand.slice();rest.splice(rest.indexOf(t),1);
  return{t,rest,sh:shanten(rest,melds)}});
 const minSh=Math.min.apply(null,cand.map(c=>c.sh));
 let best=null,bestScore=1e9;
 cand.forEach(({t,rest,sh})=>{
  let s=sh*100;
  if(sh<=minSh){const u=ukeire(rest,melds,vis); // 進張效率：種類與張數越多越好
   s-=u.kinds*2.2+u.tiles*0.55;
   if(sh===0)s-=waits(rest,melds).length*6} // 聽牌時聽的種類多加分
  const c=counts(hand);
  if(isHonor(t)&&c[t]===1)s-=6;                 // 孤張字先打
  if(isSuit(t)&&(t%9===0||t%9===8)&&c[t]===1)s-=3; // 孤張邊張
  if(c[t]>=3)s+=10;                              // 不拆刻子
  if(c[t]===2)s+=4;                              // 保留對子（將/碰的機會）
  if(isHonor(t)&&t>=31&&c[t]>=2)s+=6;           // 三元牌對子有台數價值
  // 防守：自己向聽越遠越該守，聽牌/一向聽以進攻為主
  const defW=sh>=3?2.4:sh===2?1.4:sh===1?0.6:0.15;
  s+=dangerOf(p,t)*defW;
  s+=Math.random()*0.6; // 高手不亂打，微隨機避免每局一模一樣
  if(s<bestScore){bestScore=s;best=t}});
 return best}
function discard(p,t){
 const P=M.players[p];P.hand.splice(P.hand.indexOf(t),1);sortHand(p);
 P.discards.push(t);M.lastDiscard={p,tile:t};M.drawnTile=null;M.drawnFor=-1;M.claimInfo=null;M.canDiscard=false;M.prompt=null;selTile=-1;
 M.msg=NAMES[p]+' 打 '+tName(t);
 if(!mjIsHuman(p))announce(NAMES[p]+' 打了 '+tName(t),t,()=>claims(p,t));
 else{render();later(()=>claims(p,t),500)}}
function claimOptions(p,from,t){
 const P=M.players[p],c=counts(P.hand),opts={};
 if(isWin(P.hand.concat(t),P.melds.length))opts.win=true;
 if(c[t]>=3)opts.kong=true;
 if(c[t]>=2)opts.pong=true;
 if(p===(from+1)%4&&isSuit(t)){opts.chow=[];
  [[-2,-1],[-1,1],[1,2]].forEach(([a,b])=>{
   const x=t+a,y=t+b;
   if(x>=0&&y<27&&Math.floor(x/9)===Math.floor(t/9)&&Math.floor(y/9)===Math.floor(t/9)
    &&c[x]>0&&c[y]>0)opts.chow.push([x,y])});
  if(!opts.chow.length)delete opts.chow}
 return opts}
function claims(from,t,skipWin){
 // 胡優先；真人過胡後，其他家能胡的照樣要問（不能直接跳到碰/吃）
 skipWin=skipWin||[];
 for(let k=1;k<4;k++){const p=(from+k)%4;if(skipWin.includes(p))continue;
  const o=claimOptions(p,from,t);
  if(o.win){if(mjIsHuman(p)){M.msg='🀄 '+NAMES[from]+' 打 '+tName(t)+'，你可以胡，要不要胡？';
    return mjClaimPrompt(p,from,t,[
    {label:'要，胡！'+tName(t),fn:()=>{M.players[p].hand.push(t);endRound(p,t,false,from)}},
    {label:'不要，繼續打',fn:()=>claims(from,t,skipWin.concat(p))}])}
   M.players[p].hand.push(t);return announce(NAMES[p]+' 胡！',t,()=>endRound(p,t,false,from))}}
 claimsNoWin(from,t)}
function claimsNoWin(from,t,passed,stage){
 // v2.9.40 詢問優先順序：胡（claims）> 槓 > 碰 > 吃，依序詢問、不要同時跳
 passed=passed||[];stage=stage||'kong';
 if(stage==='kong'){
  for(let k=1;k<4;k++){const p=(from+k)%4;if(passed.includes(p))continue;
   const o=claimOptions(p,from,t);
   if(o.kong){
    if(mjIsHuman(p))return mjClaimPrompt(p,from,t,[
     {label:'槓 '+tName(t),fn:()=>takeMeld(p,from,t,'kong')},
     {label:'過（不槓）',fn:()=>claimsNoWin(from,t,passed.concat(p),'kong')}]);
    if(aiWantsPong(p,t))return takeMeld(p,from,t,'kong')}}
  return claimsNoWin(from,t,[],'pong')}
 if(stage==='pong'){
  for(let k=1;k<4;k++){const p=(from+k)%4;if(passed.includes(p))continue;
   const o=claimOptions(p,from,t);
   if(o.pong){
    if(mjIsHuman(p))return mjClaimPrompt(p,from,t,[
     {label:'碰 '+tName(t),fn:()=>takeMeld(p,from,t,'pong')},
     {label:'過（不碰）',fn:()=>claimsNoWin(from,t,passed.concat(p),'pong')}]);
    if(aiWantsPong(p,t))return takeMeld(p,from,t,'pong')}}
  return claimsNoWin(from,t,[],'chow')}
 const p=(from+1)%4,o=claimOptions(p,from,t);
 if(o.chow){
  if(mjIsHuman(p)){const acts=o.chow.map(([x,y])=>(
   {label:'吃 '+tName(x)+tName(y),fn:()=>takeMeld(p,from,t,'chow',[x,y])}));
   acts.push({label:'過（不吃）',fn:()=>nextTurn(from)});return mjClaimPrompt(p,from,t,acts)}
  const chowCombo=aiWantsChow(p,t,o.chow);if(chowCombo)return takeMeld(p,from,t,'chow',chowCombo)}
 nextTurn(from)}
function aiWantsPong(p,t){
 const P=M.players[p],before=shanten(P.hand,P.melds.length);
 const rest=P.hand.slice();rest.splice(rest.indexOf(t),1);rest.splice(rest.indexOf(t),1);
 let best=99,bestU=-1;
 [...new Set(rest)].forEach(d=>{const r=rest.slice();r.splice(r.indexOf(d),1);
  const sh=shanten(r,P.melds.length+1);
  if(sh<best){best=sh;bestU=ukeire(r,P.melds.length+1,visibleCounts(p)).tiles}
  else if(sh===best)bestU=Math.max(bestU,ukeire(r,P.melds.length+1,visibleCounts(p)).tiles)});
 if(best<before||best<=0)return true;
 if(best===before&&isHonor(t))return true; // 字牌碰了有台數且不退向聽
 return best===before&&before<=1&&bestU>=8} // 一向聽內進張夠寬才碰
function aiWantsChow(p,t,combos){ // 回傳最佳吃法或 null：向聽進步優先，其次進張
 const P=M.players[p],before=shanten(P.hand,P.melds.length);
 let bestCombo=null,bestKey=null;
 combos.forEach(([x,y])=>{const rest=P.hand.slice();
  rest.splice(rest.indexOf(x),1);rest.splice(rest.indexOf(y),1);
  let best=99,bestU=-1;
  [...new Set(rest)].forEach(d=>{const r=rest.slice();r.splice(r.indexOf(d),1);
   const sh=shanten(r,P.melds.length+1);
   if(sh<best){best=sh;bestU=ukeire(r,P.melds.length+1,visibleCounts(p)).tiles}
   else if(sh===best)bestU=Math.max(bestU,ukeire(r,P.melds.length+1,visibleCounts(p)).tiles)});
  const key=[-best,bestU];
  if(!bestKey||key[0]>bestKey[0]||(key[0]===bestKey[0]&&key[1]>bestKey[1])){
   bestKey=key;bestCombo={combo:[x,y],sh:best,uke:bestU}}});
 if(!bestCombo)return null;
 if(bestCombo.sh<before||bestCombo.sh<=0)return bestCombo.combo;
 return null} // 吃了沒進步就不吃，保留門清與防守彈性
function takeMeld(p,from,t,type,combo){
 const P=M.players[p];
 M.players[from].discards.pop();M.lastDiscard=null;M.claimInfo=null;M.drawnTile=null;M.drawnFor=-1;M.prompt=null;M.turn=p;
 if(type==='pong'||type==='kong'){
  const n=type==='pong'?2:3;
  for(let i=0;i<n;i++)P.hand.splice(P.hand.indexOf(t),1);
  P.melds.push({type,tiles:Array(n+1).fill(t)});
  M.msg=NAMES[p]+(type==='pong'?' 碰 ':' 槓 ')+tName(t);
  if(type==='kong')return announce(NAMES[p]+' 槓！',t,()=>{ // 明槓補牌
   if(M.wall.length<=16)return endRound(-1,null,false);
   const d=drawTile(p);M.drawn=d;M.drawnTile=d;M.drawnFor=p;sortHand(p);render();
   if(isWin(P.hand,P.melds.length)){
    if(mjIsHuman(p)){M.msg='🀄 槓上摸到 '+tName(d)+' 可以自摸，要不要胡？';render();
     return mjPromptFor(p,[{label:'要，胡！（槓上自摸）',fn:()=>endRound(p,d,true)},
     {label:'不要，繼續打',fn:()=>mjHumanDiscardPhase(p)}])}
    return announce(NAMES[p]+' 槓上自摸！',d,()=>endRound(p,d,true))}
   if(mjIsHuman(p))mjHumanDiscardPhase(p);else later(()=>aiDiscard(p),700)});
  return announce(NAMES[p]+' 碰！',t,()=>{if(mjIsHuman(p))mjHumanDiscardPhase(p);else aiDiscard(p)});
 }else{
  combo.forEach(x=>P.hand.splice(P.hand.indexOf(x),1));
  P.melds.push({type:'chow',tiles:[combo[0],t,combo[1]].sort((a,b)=>a-b)});
  M.msg=NAMES[p]+' 吃 '+tName(t);
  return announce(NAMES[p]+' 吃！',t,()=>{if(mjIsHuman(p))mjHumanDiscardPhase(p);else aiDiscard(p)})}}
function nextTurn(from){M.claimInfo=null;drawPhase((from+1)%4)}
function promptHuman(acts){M.prompt=acts;M.canDiscard=false;render()}
function endRound(winner,winTile,zimo,from){
 M.over=true;M.prompt=null;M.canDiscard=false;M.banner=null;M.claimInfo=null;
 let html='';
 if(winner<0){html='<h2>流局</h2><p>牌牆摸完，莊家連莊。</p>';
  M.lian++}
 else{
  const {tai,list}=taiCalc(winner,winTile,zimo);M._tai=tai;
  const base=100,per=20,amt=base+tai*per;
  const delta=[0,0,0,0];
  if(zimo){for(let p=0;p<4;p++)if(p!==winner){
    let pay=amt;if(p===M.dealer||winner===M.dealer)pay+=per*(1+M.lian*2);
    delta[p]-=pay;delta[winner]+=pay}}
  else{let pay=amt;if(from===M.dealer||winner===M.dealer)pay+=per*(1+M.lian*2);
   delta[from]-=pay;delta[winner]+=pay}
  delta.forEach((d,p)=>M.scores[p]+=d);
  html='<h2>'+(winner===0?'🎉 你胡了！':'🀄 '+NAMES[winner]+' 胡牌')+(zimo?'（自摸）':'（放槍：'+NAMES[from]+'）')+'</h2>'
   +'<div class="mjWinHand">'+tileRow(M.players[winner].hand,true)
   +M.players[winner].melds.map(m=>'<span class="mjMeld">'+tileRow(m.tiles,false,true)+'</span>').join('')+'</div>'
   +'<p>'+list.map(([n,v])=>n+' '+v+'台').join('・')+(list.length?'':'無台')
   +'<br><b>共 '+tai+' 台</b>（底100・台20）</p>'
   +'<p>'+delta.map((d,p)=>NAMES[p]+' '+(d>=0?'+':'')+d).join('　')+'</p>';
  if(winner===M.dealer)M.lian++;
  else{M.lian=0;M.dealer=(M.dealer+1)%4;
   if(M.dealer===0)M.roundWind=(M.roundWind+1)%4}}
 // v2.3.0 錢包結算：底=B、每台=B/10、單局上限10B（分數 M.scores 照舊）
 const mjAmtFor=(seat)=>{
  const B=(window.__wallet&&window.__wallet.bet)||100;
  let amt=0,formula='流局，不結算';
  if(winner>=0){
   const tai2=M._tai||0;const unit=B+tai2*B/10;
   if(winner===seat&&zimo){amt=3*unit;formula='自摸 3×(底'+B+'+'+tai2+'台×'+(B/10)+')'}
   else if(winner===seat){amt=unit;formula='胡牌 底'+B+'+'+tai2+'台×'+(B/10)}
   else if(zimo){amt=-unit;formula='對方自摸 −(底'+B+'+'+tai2+'台×'+(B/10)+')'}
   else if(from===seat){amt=-unit;formula='放槍 −(底'+B+'+'+tai2+'台×'+(B/10)+')'}
   else formula='別人胡牌，你沒放槍，不結算';
   amt=Math.max(-10*B,Math.min(10*B,Math.round(amt)));
   formula+='（下注 '+B+'，上限10倍）';
  }
  return{amt,formula};
 };
 if(!M.settled){M.settled=true;
  const mine=mjAmtFor(0);
  if(window.__settleOnce)window.__settleOnce('mj-'+M.sessionId+'-'+M.round,mine.amt,mine.formula,'🀄 麻將結算');
  if(MJMP.guestSeat>0){const g=mjAmtFor(MJMP.guestSeat);
   MJMP.guestSettle={key:'mj-'+M.sessionId+'-'+M.round+'-guest',amt:g.amt,formula:g.formula,label:'🀄 麻將結算'}}
  if(!MJGUEST.active&&window.__recordAiResults)window.__recordAiResults(
   [0,1,2,3].filter(i=>MJ_AI_SEATS[i]).map(i=>({name:MJ_AI_SEATS[i].name,game:'麻將',
    delta:mjAmtFor(i).amt,won:winner<0?null:i===winner})));
 }
 M.resultInfo={winner,zimo,from:(from==null?-1:from),tai:M._tai||0,
  winHand:winner>=0?M.players[winner].hand.slice():[],
  winMelds:winner>=0?M.players[winner].melds:[],html};
 M.handsDone=(M.handsDone||0)+1;
 if(M.handsDone>=4){M.sessionDone=true;
  html+='<p><b>✅ 一輪打完了（4/4局）</b>，現在離開不扣錢；按「下一局」開始新的一輪。</p>'}
 else html+='<p>一輪進度：已打完 '+M.handsDone+'/4 局，還差 '+(4-M.handsDone)+' 局；提早離開扣 5 倍下注。</p>';
 M.resultHtml=html;M.round++;render();
 if(MJMP.queue&&!MJMP.autoTimer){ // 有人排隊：這局結束自動開下一局讓他進來
  MJMP.autoTimer=setTimeout(()=>{MJMP.autoTimer=null;
   if(!M||!MJMP.queue)return;
   if(M.sessionDone){M.handsDone=0;M.sessionDone=false;M.penaltyPaid=false;M.sessionId=Date.now()}
   startRound();
   if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">🪑 '+MJMP.guestName+' 入座麻將桌</div><div class="settleFormula">父子同桌，剩下的位子 AI 補</div>',4200);
  },4000);
 }}

// ===== 畫面 =====
// v2.4.7 真實麻將牌面 SVG：象牙白面、綠竹背厚度、筒/條正確數量、一條鳥
const MJ_SERIF="'MjSerif','KaiTi','DFKai-SB','BiauKai','Noto Serif TC','PMingLiU',serif";
function mjText(txt,x,y,size,color){return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+color
 +'" font-family="'+MJ_SERIF+'" font-weight="700" stroke="'+color+'" stroke-width="0.7" paint-order="stroke" text-anchor="middle">'+txt+'</text>'}
const MJ_POS={1:[[30,42]],2:[[30,23],[30,61]],3:[[18,20],[30,42],[42,64]],
 4:[[19,24],[41,24],[19,60],[41,60]],5:[[18,22],[42,22],[30,42],[18,62],[42,62]],
 6:[[19,20],[41,20],[19,42],[41,42],[19,64],[41,64]],
 7:[[15,16],[30,24],[45,32],[19,52],[41,52],[19,70],[41,70]],
 8:[[19,16],[41,16],[19,34],[41,34],[19,52],[41,52],[19,70],[41,70]],
 9:[[16,20],[30,20],[44,20],[16,42],[30,42],[44,42],[16,64],[30,64],[44,64]]};
const MJ_COLS=['#1456c0','#12805a','#c02718'];
function mjPin(n){
 const r=n===1?21:n===2?13.5:n===3?11.5:n<=5?10.5:n<=7?8.6:7.6;
 return MJ_POS[n].map(function(pt,i){const c=n===1?'#12805a':MJ_COLS[i%3],c2=MJ_COLS[(i+1)%3];
  return '<circle cx="'+pt[0]+'" cy="'+pt[1]+'" r="'+r+'" fill="none" stroke="'+c+'" stroke-width="'+(r*.34)+'"/>'
  +'<circle cx="'+pt[0]+'" cy="'+pt[1]+'" r="'+(r*.52)+'" fill="none" stroke="'+c2+'" stroke-width="'+(r*.22)+'"/>'
  +'<circle cx="'+pt[0]+'" cy="'+pt[1]+'" r="'+(r*.2)+'" fill="#c02718"/>'}).join('')}
function mjBamboo(x,y,h,color){ // v2.9.39 竹節條：窄身＋竹節＋葉尖，一眼數得出來
 const w=Math.max(5,h*.34);
 return '<g><path d="M'+x+' '+(y-h/2-2)+' Q'+(x+w*.62)+' '+(y-h/2+2)+' '+(x+w/2)+' '+(y-h/2+6)
 +' L'+(x+w/2)+' '+(y+h/2-3)+' Q'+x+' '+(y+h/2+1)+' '+(x-w/2)+' '+(y+h/2-3)
 +' L'+(x-w/2)+' '+(y-h/2+6)+' Q'+(x-w*.62)+' '+(y-h/2+2)+' '+x+' '+(y-h/2-2)+' Z" fill="'+color+'"/>'
 +'<rect x="'+(x-w/2-1)+'" y="'+(y-h*.18-1.4)+'" width="'+(w+2)+'" height="2.8" rx="1.2" fill="#fff8e6"/>'
 +'<rect x="'+(x-w/2-1)+'" y="'+(y+h*.18-1.4)+'" width="'+(w+2)+'" height="2.8" rx="1.2" fill="#fff8e6"/>'
 +'<rect x="'+(x-1.1)+'" y="'+(y-h/2+4)+'" width="2.2" height="'+(h-8)+'" fill="#ffffff" opacity=".35"/></g>'}
function mjSou(n){
 if(n===1)return '<g><path d="M14 66 Q8 44 22 30 Q16 52 24 62 Z" fill="#1456c0"/>'
  +'<path d="M20 70 Q14 50 28 36 Q24 58 30 66 Z" fill="#12805a"/>'
  +'<ellipse cx="34" cy="48" rx="14" ry="17" fill="#1d9e63" transform="rotate(-18 34 48)"/>'
  +'<ellipse cx="31" cy="50" rx="8" ry="12" fill="#1456c0" transform="rotate(-24 31 50)"/>'
  +'<circle cx="42" cy="28" r="9" fill="#f4f0dc" stroke="#12805a" stroke-width="2"/>'
  +'<path d="M42 19 Q38 8 30 6 Q40 4 44 12 Q48 4 54 6 Q47 10 46 18 Z" fill="#c02718"/>'
  +'<path d="M50 28 L59 31 L50 35 Z" fill="#e8a020"/><circle cx="44" cy="27" r="2.2" fill="#222"/>'
  +'<path d="M34 64 L32 74 M40 63 L41 74" stroke="#c02718" stroke-width="2.4" stroke-linecap="round"/>'
  +'<path d="M26 76 Q38 71 50 76" stroke="#12805a" stroke-width="3" fill="none" stroke-linecap="round"/></g>';
 // v2.9.39 條子標準排法明顯區分：四條四角大、六條三橫兩排、八條兩直四排、九條三三
 const L={
  2:{p:[[30,22,'#1456c0'],[30,62,'#12805a']],h:34},
  3:{p:[[30,18,'#c02718'],[18,58,'#1456c0'],[42,58,'#12805a']],h:30},
  4:{p:[[17,22,'#12805a'],[43,22,'#1456c0'],[17,62,'#1456c0'],[43,62,'#12805a']],h:32},
  5:{p:[[16,20,'#12805a'],[44,20,'#1456c0'],[30,42,'#c02718'],[16,64,'#1456c0'],[44,64,'#12805a']],h:28},
  6:{p:[[14,26,'#12805a'],[30,26,'#12805a'],[46,26,'#12805a'],[14,60,'#1456c0'],[30,60,'#c02718'],[46,60,'#1456c0']],h:30},
  7:{p:[[30,13,'#c02718'],[14,40,'#12805a'],[30,40,'#12805a'],[46,40,'#12805a'],[14,68,'#1456c0'],[30,68,'#1456c0'],[46,68,'#1456c0']],h:24},
  8:{p:[[18,13,'#12805a'],[42,13,'#12805a'],[18,33,'#1456c0'],[42,33,'#1456c0'],[18,53,'#12805a'],[42,53,'#12805a'],[18,72,'#c02718'],[42,72,'#c02718']],h:18},
  9:{p:[[14,18,'#12805a'],[30,18,'#12805a'],[46,18,'#12805a'],[14,42,'#c02718'],[30,42,'#c02718'],[46,42,'#c02718'],[14,66,'#1456c0'],[30,66,'#1456c0'],[46,66,'#1456c0']],h:22}}[n];
 return L.p.map(function(pt){return mjBamboo(pt[0],pt[1],L.h,pt[2])}).join('')}
function mjFace(t){
 let inner='';
 if(t<9)inner=mjText(NUM[t],30,35,34,'#173a8f')+mjText('萬',30,71,32,'#c02718');
 else if(t<18)inner=mjPin(t-8);
 else if(t<27)inner=mjSou(t-17);
 else if(t<31)inner=mjText(WINDS[t-27],30,60,42,'#1a1a2e');
 else if(t===31)inner=mjText('中',30,60,42,'#c02718');
 else if(t===32)inner=mjText('發',30,60,40,'#12805a');
 else if(t===33)inner='<rect x="13" y="16" width="34" height="52" rx="4" fill="none" stroke="#1456c0" stroke-width="4"/>'
  +'<rect x="20" y="23" width="20" height="38" rx="3" fill="none" stroke="#1456c0" stroke-width="2.4"/>';
 else{const fc=t<38?'#c2187a':'#12805a';
  inner='<g fill="'+fc+'"><circle cx="30" cy="18" r="6"/><circle cx="21" cy="25" r="6"/>'
  +'<circle cx="39" cy="25" r="6"/><circle cx="24" cy="33" r="6"/><circle cx="36" cy="33" r="6"/></g>'
  +'<circle cx="30" cy="26" r="4.5" fill="#ffc93c"/>'
  +mjText(FLOW[t-34],30,68,30,fc)}
 return '<svg class="mjSvg" viewBox="0 0 60 84" preserveAspectRatio="xMidYMid meet" aria-label="'+tName(t)+'">'+inner+'</svg>'}
function tileHTML(t,cls){
 return '<span class="mjTile '+(cls||'')+'" data-t="'+t+'" title="'+tName(t)+'">'+mjFace(t)+'</span>'}
function tileRow(tiles,big,small){return tiles.map(t=>tileHTML(t,(big?'big ':'')+(small?'small':''))).join('')}
function backs(n){return '<span class="mjBacks">'+'<span class="mjTile back mini"></span>'.repeat(Math.min(n,17))+'</span>'}
function meldsHTML(P){return P.melds.map(m=>'<span class="mjMeld">'
 +m.tiles.map((t,i)=>m.type==='ankong'&&(i===0||i===3)
   ?'<span class="mjTile small back"></span>':tileHTML(t,'small')).join('')+'</span>').join(' ')
 +(P.flowers.length?' <span class="mjFlowers">'+P.flowers.map(f=>tileHTML(f,'small')).join('')+'</span>':'')}
function discardsHTML(p){return M.players[p].discards.map((t,i)=>
 tileHTML(t,'small'+(M.lastDiscard&&M.lastDiscard.p===p&&i===M.players[p].discards.length-1?' lastDisc':''))).join('')}
function mjEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function mjAvaHTML(p,cls){const a=MJ_AI_SEATS[p];
 const skin=(a&&a.skin)||(p===0&&window.__wallet&&window.__wallet.skin)||'jj';
 const spr=window.__skinSprite?window.__skinSprite(skin):(skin==='jj'?'jj-idle-s':skin);
 return '<img class="'+(cls||'mjAva')+'" src="sprites/'+spr+'.webp?v=298" alt="" onerror="this.onerror=null;this.src=\'sprites/jj-idle-s.webp?v=298\'">'}
function seatLabel(p){const seat=(p-M.dealer+4)%4;
 return mjAvaHTML(p)
  +'<span class="mjSeatWind">'+WINDS[seat]+(p===M.dealer?'・莊':'')+'</span>'
  +'<span class="mjSeatName">'+mjEsc(NAMES[p])+'</span>'
  +'<span class="mjSeatScore">'+M.scores[p]+'分</span>'}
function meldsFrontHTML(p,extra){const inner=meldsHTML(M.players[p]);
 return '<div class="mjMeldsFront '+(extra||'')+(inner?' has':' empty')+'">'
  +(inner?'<span class="mjMelds">'+inner+'</span>':'')+'</div>'}
function riverGroupHTML(p){const seat=(p-M.dealer+4)%4;
 const rel=p===0?'你':p===1?'下家':p===2?'對家':'上家';
 const n=M.players[p].discards.length;
 const isLast=M.lastDiscard&&M.lastDiscard.p===p;
 return '<div class="mjRiverGroup'+(isLast?' mjRiverLast':'')+'">'
  +'<div class="mjRiverLabel">'+mjAvaHTML(p,'mjAva mjAvaRiver')
  +'<span class="mjRiverWind">'+WINDS[seat]+'</span><span class="mjRiverRel">'+rel+'</span>'
  +'<span class="mjRiverName">'+mjEsc(NAMES[p])+'</span>'
  +'<span class="mjRiverCount">'+n+'張</span></div>'
  +'<div class="mjRiverTiles">'+(n?discardsHTML(p):'<span class="mjRiverEmpty">尚未打牌</span>')+'</div></div>'}
function riverHTML(){return '<div class="mjRiver">'+[2,3,1,0].map(riverGroupHTML).join('')+'</div>'}
function mjHandHTML(){
 const hand=M.players[0].hand;
 let drawnIdx=-1;
 if(M.drawnFor===0&&M.drawnTile!==null&&M.drawnTile!==undefined&&!M.over)
  drawnIdx=hand.lastIndexOf(M.drawnTile);
 const cells=[];
 hand.forEach((t,i)=>{if(i!==drawnIdx)cells.push({t,i,drawn:false})});
 let html=cells.map(c=>'<span class="mjHandCell">'+tileHTML(c.t,'big hand'+(c.i===selTile?' sel':'')
   +(M.canDiscard?' clickable':'')).replace('data-t=','data-i="'+c.i+'" data-t=')+'</span>').join('');
 if(drawnIdx>=0){
  html+='<span class="mjHandCell mjDrawnCell"><span class="mjDrawnTag">摸到</span>'
   +tileHTML(hand[drawnIdx],'big hand drawnTile'+(drawnIdx===selTile?' sel':'')
   +(M.canDiscard?' clickable':'')).replace('data-t=','data-i="'+drawnIdx+'" data-t=')+'</span>';
 }
 return html;
}
function render(){
 const el=document.getElementById('mjTable');if(!el||!M)return;
 if(window.__turnCue)window.__turnCue('mjTable',!M.over&&(M.canDiscard||!!M.prompt),'mahjong');
 const P=M.players;
 let waitHtml='';
 if(!M.over&&P[0].hand.length%3===1){const w=waits(P[0].hand,P[0].melds.length);
  if(w.length){const sig=P[0].hand.join(',')+'|'+P[0].melds.length;
   // v2.9.39 聽牌先詢問，點了才顯示；手牌變了重新問
   if(M._waitShownSig===sig)waitHtml='<div class="mjWait">🎯 聽牌：'+w.map(tName).join('、')+'</div>';
   else waitHtml='<button class="btn mjWaitAsk" id="mjWaitAsk">🎯 你聽牌了，要看聽什麼嗎？</button>'}}
 const claim=M.claimInfo;
 const last=M.lastDiscard;
 const relName=p=>p===0?'你':(p===3?'上家':p===1?'下家':'對家');
 const claimHtml=(M.prompt&&claim)?'<div class="mjClaimBox"><div class="mjClaimTxt">'
  +relName(claim.from)+' <b>'+NAMES[claim.from]+'</b> 打出</div>'
  +tileHTML(claim.tile,'big mjClaimTile')
  + '<div class="mjClaimTxt"><b>'+tName(claim.tile)+'</b><small>'+(M.prompt.some(a=>/胡/.test(a.label))?'你可以胡，要不要胡？':'要吃／碰嗎？')+'</small></div></div>':'';
 const lastHtml=(!claimHtml&&last&&!M.over)?'<div class="mjLastBox"><span>'+relName(last.p)+'打出</span>'
  +tileHTML(last.tile,'small mjLastTile')+'<b>'+tName(last.tile)+'</b></div>':'';
 const maxDisc=Math.max.apply(null,P.map(x=>x.discards.length));
 el.classList.toggle('mjRiverDense',maxDisc>8);
 el.classList.toggle('mjRiverDense2',maxDisc>16);
 el.innerHTML=
  '<div class="mjTop"><div class="mjSeat">'+seatLabel(2)+'</div>'
  +'<div class="mjOppRow">'+backs(P[2].hand.length)+'</div>'
  +meldsFrontHTML(2,'mjMeldsTop')+'</div>'
  +'<div class="mjMid">'
  +'<div class="mjSide mjSideL"><div class="mjSeat">'+seatLabel(3)+'</div><div class="mjOppCol">'+backs(P[3].hand.length)
  +'</div>'+meldsFrontHTML(3,'mjMeldsLeft')+'</div>'
  +'<div class="mjCenter"><div class="mjCenterTop"><span class="mjWind">'+WINDS[M.roundWind]+'圈</span>'
  +'<span class="mjRemain">剩 '+Math.max(0,M.wall.length-16)+' 張</span></div>'
  +'<div class="mjMsg">'+M.msg+'</div>'+lastHtml+waitHtml+riverHTML()+'</div>'
  +'<div class="mjSide mjSideR"><div class="mjSeat">'+seatLabel(1)+'</div><div class="mjOppCol">'+backs(P[1].hand.length)
  +'</div>'+meldsFrontHTML(1,'mjMeldsRight')+'</div></div>'
  +'<div class="mjBottom">'
  +'<div class="mjSeat mjSeatBottom">'+seatLabel(0)+'</div>'
  +meldsFrontHTML(0,'mjMeldsBottom')
  +claimHtml
  +'<div class="mjHand">'+mjHandHTML()+'</div>'
  +(M.canDiscard?'<div class="mjHint">點一張牌選取，再點一次打出'+(M.drawnFor===0?'（右下角是這輪摸到的）':'')+'</div>':'')
  +'<div class="mjActs">'+(M.prompt?M.prompt.map((a,i)=>
     '<button class="btn primary mjAct" data-i="'+i+'">'+a.label+'</button>').join(''):'')
  +(M.over?'<button class="btn primary mjAct" id="mjNext">下一局 ▶</button>':'')
  +'</div></div>'
  +(M.over?'<div class="mjResult">'+M.resultHtml+'</div>':'')
  +(M.banner?'<div class="mjBanner"><div class="mjBannerTxt">'+M.banner.text+'</div>'
    +(M.banner.tile!==undefined&&M.banner.tile!==null?tileHTML(M.banner.tile,'big mjBannerTile'):'')+'</div>':'');
 el.querySelectorAll('.mjTile.hand').forEach(tileEl=>{
  const i=+tileEl.dataset.i;
  tileEl.onclick=()=>{if(!M.canDiscard)return;
   if(selTile===i){const t=M.players[0].hand[i];selTile=-1;
    if(MJGUEST.active){M.canDiscard=false;window.__MP.intent({type:'discard',game:'mahjong',tile:t});render()}
    else discard(0,t)}
   else{selTile=i;render()}}});
 el.querySelectorAll('.mjAct[data-i]').forEach(b=>b.onclick=()=>{
  if(!M.prompt)return;const a=M.prompt[+b.dataset.i];M.prompt=null;
  if(MJGUEST.active){window.__MP.intent({type:'prompt',game:'mahjong',idx:+b.dataset.i,promptSeq:M._promptSeq});render();return}
  if(a)a.fn()});
 const wa=document.getElementById('mjWaitAsk');
 if(wa)wa.onclick=()=>{M._waitShownSig=M.players[0].hand.join(',')+'|'+M.players[0].melds.length;render()};
 const nx=document.getElementById('mjNext');
 if(nx)nx.onclick=()=>{
  if(MJGUEST.active){window.__MP.intent({type:'again',game:'mahjong'});return}
  if(M.sessionDone){M.handsDone=0;M.sessionDone=false;M.penaltyPaid=false;M.sessionId=Date.now()}startRound()};
 mjPublish()}
function openMahjong(){
 if(MJGUEST.active)return; // 客端由主機快照開啟
 try{
  if(window.__hideCasino)window.__hideCasino();
  document.getElementById('lobby').classList.add('hidden');
  document.getElementById('mahjongScreen').classList.remove('hidden');
  if(!M)newMatch();else render();
 }catch(e){ // 麻將出錯也不能讓整個 App 當掉：退回大廳並重置
  M=null;gen++;
  try{document.getElementById('mahjongScreen').classList.add('hidden');
   document.getElementById('lobby').classList.remove('hidden')}catch(e2){}
  alert('麻將開局失敗，已回大廳，再點一次麻將試試')}}
function mjPenalty(){const B=(window.__wallet&&window.__wallet.bet)||100;return 5*B}
function mjLeaveNow(){
 if(MJGUEST.active){window.__MP.intent({type:'leave',game:'mahjong'});MJGUEST.active=false;gen++;M=null;
  document.getElementById('mahjongScreen').classList.add('hidden');
  if(window.__showCasino)window.__showCasino(null);return}
 mjPublishIdle();MJMP.queue=null;MJMP.guestSeat=-1;MJMP.guestId=null;mjSetNames();
 if(MJMP.autoTimer){clearTimeout(MJMP.autoTimer);MJMP.autoTimer=null}
 gen++;M=null;
 try{document.getElementById('mahjongScreen').classList.add('hidden');
  if(window.__showCasino)window.__showCasino(window.__casinoReturnTable?window.__casinoReturnTable():null);
  else document.getElementById('lobby').classList.remove('hidden')}catch(e){}}
async function mjLeaveRequest(){ // 一輪制：未打滿4局提早離開扣5倍下注
 if(MJGUEST.active){mjLeaveNow();return} // 兒子離桌 AI 接手，不扣款
 if(!M||M.sessionDone||(M.handsDone||0)>=4){mjLeaveNow();return}
 const pen=mjPenalty(),done=M.handsDone||0;
 const ask=(typeof modal==='function')?modal:null;
 let ok=true;
 if(ask)ok=await ask('<b style="font-size:25px">⚠️ 一輪還沒打完</b><br><br>麻將規定一次要打一輪（打滿 4 局）。<br>目前進度：第 '+Math.min(4,done+1)+'/4 局（已打完 '+done+' 局）。<br><br><b style="color:#c02718">現在提早離開，會扣錢 $'+pen.toLocaleString()+'（5 倍下注）</b>','扣錢離開','繼續打完');
 if(!ok)return;
 if(!M.penaltyPaid){M.penaltyPaid=true;
  if(window.__settleOnce)window.__settleOnce('mj-leave-'+M.sessionId,-pen,'提早離開扣 5 倍下注（進度 '+done+'/4 局）','🀄 麻將提早離開扣款')}
 mjLeaveNow()}
window.__mjLeaveRequest=mjLeaveRequest;
function closeMahjong(){gen++;
 try{document.getElementById('mahjongScreen').classList.add('hidden');
 document.getElementById('lobby').classList.remove('hidden')}catch(e){}}
function bindMahjong(){
 const open=document.getElementById('mahjongCard');
 if(open&&!open.__mjBound){open.__mjBound=true;open.addEventListener('click',openMahjong)}
 const back=document.getElementById('mjBack');
 if(back&&!back.__mjBound){back.__mjBound=true;back.addEventListener('click',()=>mjLeaveRequest())} // v2.1.8 麻將回大廳也先確認
 const re=document.getElementById('mjRestart');
 if(re&&!re.__mjBound){re.__mjBound=true;re.addEventListener('click',async()=>{try{
   if(M&&!M.sessionDone&&(M.handsDone||0)<4&&typeof modal==='function'){
    const pen=mjPenalty();
    const ok=await modal('<b style="font-size:25px">⚠️ 一輪還沒打完</b><br><br>重新開局等於提早離開這一輪（進度 '+(M.handsDone||0)+'/4 局），<br><b style="color:#c02718">會扣錢 $'+pen.toLocaleString()+'（5 倍下注）</b>','扣錢重開','繼續打');
    if(!ok)return;
    if(!M.penaltyPaid&&window.__settleOnce)window.__settleOnce('mj-leave-'+M.sessionId,-pen,'提早離開扣 5 倍下注（重新開局）','🀄 麻將提早離開扣款')}
   newMatch()}catch(e){closeMahjong()}})}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindMahjong);
else bindMahjong();

/* ---------- 客端套用快照 / 主機處理意圖 ---------- */
function mjRot(a,seat){return a.map((_,i)=>a[(i+seat)%a.length])}
function mjRotIdx(idx,seat){return idx<0?idx:((idx-seat)%4+4)%4}
function mjApplyTable(pl){
 if(!window.__MP||!window.__MP.isGuest)return;
 const myId=window.__MP.myId;
 const seat=pl.seats?pl.seats.findIndex(x=>x&&x.id===myId):-1;
 if(pl.phase==='idle'||seat<0){
  if(MJGUEST.active){MJGUEST.active=false;NAMES=['你','AI 阿明','AI 阿華','AI 阿珍'];gen++;M=null;
   document.getElementById('mahjongScreen').classList.add('hidden');
   if(window.__showCasino)window.__showCasino(null);
   if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">爸爸離開麻將桌了，回賭城</div>',3600);}
  return;
 }
 const first=!MJGUEST.active;
 MJGUEST.active=true;MJGUEST.seat=seat;
 if(first){if(window.__hideCasino)window.__hideCasino();
  document.getElementById('lobby').classList.add('hidden');
  document.getElementById('mahjongScreen').classList.remove('hidden');}
 const snap=pl.snap||{};
 NAMES=mjRot(pl.seats.map(x=>x.name),seat);NAMES[0]='你';
 MJ_AI_SEATS=mjRot(pl.seats.map(x=>({name:x.name,skin:x.skin||'jj'})),seat);MJ_AI_SEATS[0]={name:'你',skin:(window.__wallet&&window.__wallet.skin)||MJ_AI_SEATS[0].skin||'jj'};
 const fix=t=>String(t||'').split(window.__MP.myName()).join('你');
 const keepSel=selTile;
 M={scores:mjRot(snap.scores,seat),dealer:mjRotIdx(snap.dealer,seat),roundWind:snap.roundWind,
  lian:snap.lian,round:snap.round,handsDone:snap.handsDone,sessionDone:snap.sessionDone,
  penaltyPaid:false,sessionId:0,wall:Array(snap.wallN||0).fill(0),
  players:mjRot(snap.players,seat).map(P=>({hand:Array.isArray(P.hand)?P.hand:Array(P.hand.n||0).fill(0),
   melds:P.melds,discards:P.discards,flowers:P.flowers})),
  turn:mjRotIdx(snap.turn,seat),lastDiscard:snap.lastDiscard?{p:mjRotIdx(snap.lastDiscard.p,seat),tile:snap.lastDiscard.tile}:null,
  over:snap.over,settled:true,msg:fix(snap.msg),
  prompt:snap.promptLabels?snap.promptLabels.map(label=>({label,fn:null})):null,
  _promptSeq:snap.promptSeq,banner:snap.banner?{text:fix(snap.banner.text),tile:snap.banner.tile}:null,
  canDiscard:snap.canDiscardFor===seat,_canDiscardFor:-1,resultHtml:'',
  drawnTile:(snap.drawn===undefined?null:snap.drawn),drawnFor:(snap.drawn===null||snap.drawn===undefined?-1:0),
  claimInfo:snap.claimInfo?{from:mjRotIdx(snap.claimInfo.from,seat),tile:snap.claimInfo.tile}:null};
 if(snap.over&&snap.resultInfo){
  const ri=snap.resultInfo,w=mjRotIdx(ri.winner,seat);
  M.resultHtml=ri.winner<0?'<h2>流局</h2><p>牌牆摸完，莊家連莊。</p>'
   :'<h2>'+(w===0?'🎉 你胡了！':'🀄 '+NAMES[w]+' 胡牌')+(ri.zimo?'（自摸）':'')+'</h2>'
    +'<div class="mjWinHand">'+tileRow(ri.winHand,true)
    +ri.winMelds.map(m=>'<span class="mjMeld">'+tileRow(m.tiles,false,true)+'</span>').join('')+'</div>'
    +'<p><b>共 '+ri.tai+' 台</b>（底100・台20）</p>';
  M.resultHtml+='<p>一輪進度：已打完 '+snap.handsDone+'/4 局</p>';
 }
 selTile=M.canDiscard?keepSel:-1;
 render();
 if(pl.settle&&pl.settle.key&&MJGUEST.settledKey!==pl.settle.key){
  MJGUEST.settledKey=pl.settle.key;
  if(window.__settleOnce)window.__settleOnce(pl.settle.key,pl.settle.amt,pl.settle.formula,pl.settle.label);
 }
}
function mjHandleIntent(it){
 if(!it||it.game!=='mahjong')return;
 if(it.type==='queue'){
  if(!M)return;
  MJMP.lastSeen=Date.now();
  if(MJMP.guestSeat>0&&MJMP.guestId===it.fromId){mjPublish();return}
  MJMP.queue={id:it.fromId,name:it.fromName,skin:it.fromSkin||''};
  if(M.over){ // 這局已結束：直接入座下一局
   if(M.sessionDone){M.handsDone=0;M.sessionDone=false;M.penaltyPaid=false;M.sessionId=Date.now()}
   startRound();
  }else mjPublish();
  return;
 }
 if(it.fromId!==MJMP.guestId&&!(MJMP.queue&&it.fromId===MJMP.queue.id))return;
 MJMP.lastSeen=Date.now();
 if(it.type==='ping')return;
 if(it.type==='leave'){
  if(MJMP.queue&&MJMP.queue.id===it.fromId)MJMP.queue=null;
  if(MJMP.guestId===it.fromId&&MJMP.guestSeat>0){
   const seat=MJMP.guestSeat;MJMP.guestSeat=-1;MJMP.guestId=null;mjSetNames();MJMP.remoteActs=null;
   if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">👋 '+it.fromName+' 離桌了</div><div class="settleFormula">AI 接手他那手，繼續打</div>',3600);
   if(M&&!M.over){
    if(M._canDiscardFor===seat){M._canDiscardFor=-1;later(()=>aiDiscard(seat),700)}
    else if(M.turn===seat&&!M.prompt)later(()=>aiDiscard(seat),700);
   }
  }
  mjPublish();return;
 }
 if(!M||MJMP.guestSeat<0)return;
 const g=MJMP.guestSeat;
 if(it.type==='again'){
  if(!M.over)return;
  if(M.sessionDone){M.handsDone=0;M.sessionDone=false;M.penaltyPaid=false;M.sessionId=Date.now()}
  startRound();return;
 }
 if(it.type==='discard'){
  if(M._canDiscardFor!==g||M.turn!==g)return;
  if(M.players[g].hand.indexOf(it.tile)<0)return;
  MJMP.remoteActs=null;M._canDiscardFor=-1;
  discard(g,it.tile);return;
 }
 if(it.type==='prompt'){
  if(!MJMP.remoteActs||it.promptSeq!==MJMP.promptSeq)return;
  const a=MJMP.remoteActs[it.idx];MJMP.remoteActs=null;
  if(a)a.fn();return;
 }
}
setInterval(()=>{ // 兒子斷線超過45秒：AI 接手
 if(MJGUEST.active||MJMP.guestSeat<0||!MJMP.lastSeen||!M||M.over)return;
 if(Date.now()-MJMP.lastSeen>45000){
  const seat=MJMP.guestSeat;MJMP.guestSeat=-1;MJMP.guestId=null;mjSetNames();MJMP.remoteActs=null;
  if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">📡 兒子連線中斷</div><div class="settleFormula">AI 接手他那手，繼續打</div>',3600);
  if(M._canDiscardFor===seat){M._canDiscardFor=-1;later(()=>aiDiscard(seat),700)}
  mjPublish();
 }
},5000);
window.__mpMjTable=mjApplyTable;
window.__mpMjIntent=mjHandleIntent;
window.__closeMahjong=closeMahjong;window.__openMahjong=openMahjong;
window.__mjTest={isWin,shanten,waits,taiCalc:()=>taiCalc,MJMP,MJGUEST,
 get M(){return M},get NAMES(){return NAMES},openMahjong,startRound,discard,
 handleIntent:mjHandleIntent,applyTable:mjApplyTable,claimOptions,claims,claimsNoWin,tName};
})();
