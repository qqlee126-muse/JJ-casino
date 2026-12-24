/* ===== v2.2.0 撲克牌：大老二/撿紅點/接龍/抽鬼牌/德州撲克（單機 vs AI） =====
   預設一般標準牌面；檯面與牌背可插入圖片自訂（記住設定，五款共用） */
(function(){
'use strict';
var SUITS=['♠','♥','♦','♣'], RANKS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
var NAMES=['你','AI 阿明','AI 小華','AI 大偉','AI 小玲','AI 阿強','AI 小芬','AI 阿凱'];
var AI_POOL=['AI 阿明','AI 小華','AI 大偉','AI 小玲','AI 阿強','AI 小芬','AI 阿凱'];
/* v2.6.2 父子同桌：主機跑牌局，兒子排隊入座（座位2/德州座位4），AI 補其餘位子。
   客端只送意圖、只看自己的牌；主機驗證套用後發布快照。 */
var PKMP={guestId:null,guestName:'',guestSkin:'',guestSeat:-1,queue:null,lastSeen:0,guestSettle:null,autoTimer:null,guestBuyin:0};
var PKGUEST={active:false,game:null,seat:-1,hostName:'',settledKey:'',txSessionId:null};
function mpIsHuman(p){return p===0||p===PKMP.guestSeat}
function mpHostName(){return (window.__wallet&&window.__wallet.name)||'爸爸'}
var PK_AI_SEATS=[]; /* v2.7.0 每座位抓到的50位AI帳號（真人座位null） */
function pkSetNames(n){
 n=n||8;
 var drawn=window.__drawAiOpponents?window.__drawAiOpponents(n):[];
 var di=0;PK_AI_SEATS=[];
 for(var i=0;i<n;i++){
  if(i===0){NAMES[i]=PKMP.guestSeat>0?mpHostName():'你';
   PK_AI_SEATS[i]={name:NAMES[i],skin:(window.__wallet&&window.__wallet.skin)||'jj',human:true}}
  else if(i===PKMP.guestSeat){NAMES[i]=PKMP.guestName;
   PK_AI_SEATS[i]={name:PKMP.guestName,skin:PKMP.guestSkin||'jj',human:true}}
  else{var a=drawn[di++];PK_AI_SEATS[i]=a||null;
   NAMES[i]=a?a.name:AI_POOL[(i-1)%AI_POOL.length]}
 }
}
function pkAva(i){var a=PK_AI_SEATS[i];if(!a||!a.skin)return '';
 /* skin 是角色 id，要經 __skinSprite 換成圖檔名（v2.7.4 修：以前直接當檔名，多數頭像破圖） */
 var spr=window.__skinSprite?window.__skinSprite(a.skin):a.skin;
 return '<img class="pkAva" src="sprites/'+spr+'.webp?v=298" alt="" onerror="this.onerror=null;this.src=\'sprites/jj-idle-s.webp?v=298\'">'}
function pkRecordAi(game,deltas,wonFn){ /* 勝負金額記進AI名片（只主機記，客端不重複） */
 if(PKGUEST.active||!window.__recordAiResults)return;
 var list=[];
 deltas.forEach(function(d,i){var a=PK_AI_SEATS[i];if(!a||a.human)return;
  list.push({name:a.name,game:game,delta:Math.round(d||0),won:wonFn?wonFn(i):(d>0?true:d<0?false:null)})});
 window.__recordAiResults(list)}
function mpSeatGuest(game){
 PKMP.guestSeat=game==='texas'?4:2;
 if(PKMP.queue){PKMP.guestId=PKMP.queue.id;PKMP.guestName=PKMP.queue.name;PKMP.guestSkin=PKMP.queue.skin||'';PKMP.queue=null}
 PKMP.lastSeen=Date.now();pkSetNames(game==='texas'?8:4);if(game==='texas')PKMP._justSeated=true;
}
function mpGuestIntent(obj){obj.game=PKGUEST.game;if(window.__MP)window.__MP.intent(obj);return true}
function mpAgain(game){ // 再來一局：客端送意圖，主機開局（排隊的人這時入座）
 if(PKGUEST.active)return mpGuestIntent({type:'again'});
 if(PKMP.queue&&PKMP.queue.game===game)mpSeatGuest(game);
 if(game==='texas'){if(PKMP.guestSeat>0&&TX.players[PKMP.guestSeat].chips<=0)TX.players[PKMP.guestSeat].chips=txTier();txNewHand()}
 else STARTERS[game]();
}
function mpOnGameOver(game){ // 這局結束：有人排隊就自動開下一局讓他進來
 mpPublish(game);
 if(PKMP.queue&&PKMP.queue.game===game&&!PKMP.autoTimer){
  PKMP.autoTimer=setTimeout(function(){PKMP.autoTimer=null;
   if(curGame!==game||!PKMP.queue)return;
   mpSeatGuest(game);
   if(game==='texas'){TX.players[PKMP.guestSeat].chips=txTier();txNewHand()}else STARTERS[game]();
   if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">🪑 '+esc(PKMP.guestName)+' 入座了</div><div class="settleFormula">父子同桌，剩下的位子 AI 補</div>',4200);
  },4000);
 }
}
function mpSeats(game,n){
 var seats=[];
 for(var i=0;i<n;i++)seats.push({id:i===0?(window.__MP?window.__MP.myId:'host'):i===PKMP.guestSeat?PKMP.guestId:null,name:NAMES[i],skin:PK_AI_SEATS[i]?PK_AI_SEATS[i].skin:null});
 return seats;
}
function mpHandsSnap(hands){ // 客端只拿得到自己的手牌，其他人只有張數
 return hands.map(function(h,i){return i===PKMP.guestSeat?h:{n:h.length}});
}
function mpPublish(game){
 if(PKGUEST.active||!window.__MP||window.__MP.isGuest)return;
 var st=game==='big2'?B2:game==='red'?RD:game==='oldmaid'?OM:game==='seven'?SV:game==='uno'?UN:game==='texas'?TX:null;
 if(!st||curGame!==game)return;
 var n=game==='texas'?8:4,snap=null;
 if(game==='big2')snap={hands:mpHandsSnap(st.hands),turn:st.turn,last:st.last,lastBy:st.lastBy,passes:st.passes,
   over:st.over,firstPlay:st.firstPlay,log:st.log,scores:st.scores,roundId:st.roundId,
   lastAlerted:st.lastAlerted};
 else if(game==='red')snap={hands:mpHandsSnap(st.hands),table:st.table,stockN:st.stock.length,taken:st.taken,
   turn:st.turn,phase:st.phase,flipCard:st.flipCard,flipWho:st.flipWho,over:st.over,busy:st.busy,
   drawPause:!!st.drawPause,log:st.log,scores:st.scores,roundId:st.roundId,
   selCard:(st.turn===PKMP.guestSeat?st.selCard:null)};
 else if(game==='oldmaid')snap={hands:mpHandsSnap(st.hands),turn:st.turn,out:st.out,over:st.over,log:st.log,roundId:st.roundId};
 else if(game==='seven')snap={hands:mpHandsSnap(st.hands),board:st.board,covered:st.covered,turn:st.turn,
   over:st.over,started:st.started,log:st.log,roundId:st.roundId};
 else if(game==='uno')snap={hands:mpHandsSnap(st.hands),drawN:st.draw.length,discard:[unoTop(st)],
   curColor:st.curColor,turn:st.turn,dir:st.dir,over:st.over,winner:st.winner,
   pendingUno:st.pendingUno,hasDrawn:st.turn===PKMP.guestSeat?st.hasDrawn:false,
   drawnId:st.turn===PKMP.guestSeat?st.drawnId:null,log:st.log,scores:st.scores,roundId:st.roundId};
 else if(game==='texas')snap={players:st.players.map(function(pl,i){return{chips:pl.chips,bet:pl.bet,total:pl.total,
     folded:pl.folded,allin:pl.allin,acted:pl.acted,
     cards:i===PKMP.guestSeat||(st.showdown&&!pl.folded)?pl.cards:pl.cards.map(function(){return null})}}),
   dealer:st.dealer,board:st.board,stage:st.stage,pot:st.pot,curBet:st.curBet,minRaise:st.minRaise,
   turn:st.turn,log:st.log,over:st.over,showdown:st.showdown,winnerText:st.winnerText,tier:txTier(),sessionSeq:st.sessionSeq||0};
 window.__MP.publish({game:game,phase:st.over||(game==='texas'&&st.stage==='idle')?'over':'playing',
  bet:pkBet(),seats:mpSeats(game,n),
  queue:PKMP.queue?[{id:PKMP.queue.id,name:PKMP.queue.name}]:[],
  log:st.log||'',snap:snap,settle:st.over?PKMP.guestSettle:null});
}
function mpPublishIdle(game){
 if(PKGUEST.active||!window.__MP||window.__MP.isGuest)return;
 window.__MP.publish({game:game,phase:'idle',bet:pkBet(),seats:[],queue:[],log:'',snap:null,settle:null});
}
/* ---------- 客端：套用主機快照（座位轉到自己視角，自己永遠在下方） ---------- */
function rotArr(a,seat){return a.map(function(_,i){return a[(i+seat)%a.length]})}
function rotIdx(idx,seat,n){return idx<0?idx:((idx-seat)%n+n)%n}
function expandHands(hands){return hands.map(function(h){return Array.isArray(h)?h:Array(h.n||0).fill(null)})}
function mpGuestOpen(game){
 gen++;pkCleanup();curGame=game;
 if(window.__hideCasino)window.__hideCasino();
 $('lobby').classList.add('hidden');
 $('pokerScreen').classList.remove('hidden');document.body.classList.add('pkOpen');
 $('pkTitle').textContent=TITLES[game]+'（父子同桌）';
 applyCustom();
}
function mpGuestClose(msgText){
 if(PKGUEST.game==='texas'&&txSession){ // 德州離桌退籌碼（照最後快照）
  var back=TX&&TX.players?TX.players[0].chips+((TX.stage&&TX.stage!=='idle'&&!TX.over)?TX.players[0].bet:0):0;
  var net=back-txSession.buyin;var _adj=txRateAdjust(back,net);back=_adj[0];net=_adj[1];txSession=null;
  if(window.__walletCredit)window.__walletCredit(back,'德州離桌退回籌碼 '+txFmt(back),'♠️ 德州撲克結算');
  if(window.__recordStat)window.__recordStat('德州撲克',net);
  txClearSaved();
 }
 PKGUEST.active=false;PKGUEST.game=null;PKGUEST.seat=-1;
 NAMES=['你'].concat(AI_POOL);
 closePoker();
 if(window.__showCasino)window.__showCasino(null);
 if(msgText&&window.__casinoToast)window.__casinoToast('<div class="settleLabel">'+msgText+'</div>',3600);
}
function mpApplyTable(pl){
 if(!window.__MP||!window.__MP.isGuest)return;
 if(pl.game==='mahjong'){if(window.__mpMjTable)window.__mpMjTable(pl);return}
 if(!TITLES[pl.game]||pl.game==='sol')return;
 var myId=window.__MP.myId;
 var seat=pl.seats?pl.seats.findIndex(function(x){return x&&x.id===myId}):-1;
 if(pl.phase==='idle'||seat<0){
  if(PKGUEST.active&&PKGUEST.game===pl.game)mpGuestClose('爸爸離開這桌了，回賭城');
  return;
 }
 var firstSeat=!PKGUEST.active||PKGUEST.game!==pl.game;
 PKGUEST.active=true;PKGUEST.game=pl.game;PKGUEST.seat=seat;PKGUEST.hostName=pl.hostName;
 if(firstSeat)mpGuestOpen(pl.game);
 var n=pl.seats.length,snap=pl.snap||{};
 NAMES=rotArr(pl.seats.map(function(x){return x.name}),seat);NAMES[0]='你';
 PK_AI_SEATS=rotArr(pl.seats.map(function(x){return x.skin?{name:x.name,skin:x.skin}:null}),seat);PK_AI_SEATS[0]={name:'你',skin:(window.__wallet&&window.__wallet.skin)||(PK_AI_SEATS[0]&&PK_AI_SEATS[0].skin)||'jj',human:true};
 var fixLog=function(t){return String(t||'').split(window.__MP.myName()).join('你')};
 if(pl.game==='big2'){
  var keepSel=B2&&B2.turn===0?B2.sel:[],keepMsg=B2?B2.suggestMsg:'';
  B2={roundId:snap.roundId,hands:expandHands(rotArr(snap.hands,seat)),turn:rotIdx(snap.turn,seat,n),
   last:snap.last,lastBy:rotIdx(snap.lastBy,seat,n),passes:snap.passes,sel:keepSel,over:snap.over,
   firstPlay:snap.firstPlay,log:fixLog(snap.log),lastAlerted:rotArr(snap.lastAlerted||[0,0,0,0],seat),
   hintIdx:0,suggestIdx:0,suggestMsg:keepMsg,scores:rotArr(snap.scores,seat)};
  if(B2.turn===0&&!B2.over&&!B2.sel.length)b2prepareSuggestion();
  renderBig2();
 }else if(pl.game==='red'){
  var keepSel2=RD&&RD.turn===0?RD.sel:-1,keepCard=RD&&RD.turn===0&&RD.phase==='hand'?RD.selCard:null;
  RD={roundId:snap.roundId,hands:expandHands(rotArr(snap.hands,seat)),table:snap.table,
   stock:Array(snap.stockN||0).fill(null),taken:rotArr(snap.taken,seat),
   turn:rotIdx(snap.turn,seat,n),phase:snap.phase,sel:keepSel2,selCard:snap.selCard||keepCard,
   flipCard:snap.flipCard,flipWho:snap.flipWho==null?null:rotIdx(snap.flipWho,seat,n),
   over:snap.over,busy:snap.busy,drawPause:snap.drawPause,log:fixLog(snap.log),
   scores:rotArr(snap.scores,seat),turnSeq:0};
  renderRed();
 }else if(pl.game==='oldmaid'){
  OM={roundId:snap.roundId,hands:expandHands(rotArr(snap.hands,seat)),turn:rotIdx(snap.turn,seat,n),
   out:(snap.out||[]).map(function(i){return rotIdx(i,seat,n)}),over:snap.over,log:fixLog(snap.log),lastDraw:null};
  renderOldMaid();
 }else if(pl.game==='seven'){
  var keepSel3=SV&&SV.turn===0?SV.sel:-1;
  SV={roundId:snap.roundId,hands:expandHands(rotArr(snap.hands,seat)),board:snap.board,
   covered:rotArr(snap.covered,seat),turn:rotIdx(snap.turn,seat,n),over:snap.over,
   started:snap.started,sel:keepSel3,log:fixLog(snap.log)};
  renderSeven();
 }else if(pl.game==='uno'){
  var keepWild=UN?UN.pendingWild:null;
  UN={roundId:snap.roundId,hands:expandHands(rotArr(snap.hands,seat)),
   draw:Array(snap.drawN||0).fill(null),discard:snap.discard,curColor:snap.curColor,
   turn:rotIdx(snap.turn,seat,n),dir:snap.dir,over:snap.over,winner:rotIdx(snap.winner,seat,n),
   pendingUno:snap.pendingUno?{player:rotIdx(snap.pendingUno.player,seat,n),called:snap.pendingUno.called}:null,
   pendingWild:keepWild,hasDrawn:snap.hasDrawn,drawnId:snap.drawnId,log:fixLog(snap.log),
   scores:rotArr(snap.scores,seat)};
  renderUno();
 }else if(pl.game==='texas'){
  if(firstSeat||(snap.sessionSeq&&PKGUEST.txSessionSeq!==snap.sessionSeq)){ // 入座買入（跟爸爸同檔），離桌退回
   PKGUEST.txSessionSeq=snap.sessionSeq;
   var buyin=snap.tier||5000;
   if(window.__walletDebit&&!window.__walletDebit(buyin)){
    if(window.__walletRefill)window.__walletRefill();
    if(window.__walletDebit)window.__walletDebit(buyin);}
   txSession={buyin:buyin,tier:buyin};txSavePending(buyin,buyin);
   if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">🪑 入座德州撲克（8 人桌）</div><div class="settleFormula">買入 '+txFmt(buyin)+' 籌碼，離桌退回</div>',4200);
  }
  TX={players:rotArr(snap.players,seat),dealer:rotIdx(snap.dealer,seat,n),board:snap.board,deck:[],
   stage:snap.stage,pot:snap.pot,curBet:snap.curBet,minRaise:snap.minRaise,
   turn:rotIdx(snap.turn,seat,n),log:fixLog(snap.log),over:snap.over,showdown:snap.showdown,
   winnerText:fixLog(snap.winnerText)};
  renderTexas();
 }
 if(pl.settle&&pl.settle.key&&PKGUEST.settledKey!==pl.settle.key){
  PKGUEST.settledKey=pl.settle.key;
  pkSettle(pl.settle.key,pl.settle.amt,pl.settle.formula,pl.settle.label);
 }
}
/* ---------- 主機：處理客端意圖 ---------- */
function mpHandleIntent(it){
 if(!it||!it.game)return;
 if(it.game==='mahjong'){if(window.__mpMjIntent)window.__mpMjIntent(it);return}
 if(!TITLES[it.game]||it.game==='sol')return;
 var st=it.game==='big2'?B2:it.game==='red'?RD:it.game==='oldmaid'?OM:it.game==='seven'?SV:it.game==='uno'?UN:TX;
 if(it.type==='queue'){
  if(curGame!==it.game||!st)return;
  PKMP.lastSeen=Date.now();
  var over=st.over||(it.game==='texas'&&st.stage==='idle');
  if(PKMP.guestSeat>0&&PKMP.guestId===it.fromId){mpPublish(it.game);return}
  if(over){PKMP.queue={id:it.fromId,name:it.fromName,skin:it.fromSkin||'',game:it.game};mpSeatGuest(it.game);
   if(it.game==='texas'){TX.players[PKMP.guestSeat].chips=txTier();txNewHand()}
   else STARTERS[it.game]();
  }else{PKMP.queue={id:it.fromId,name:it.fromName,skin:it.fromSkin||'',game:it.game};mpPublish(it.game)}
  return;
 }
 if(it.fromId!==PKMP.guestId&&!(PKMP.queue&&it.fromId===PKMP.queue.id))return;
 PKMP.lastSeen=Date.now();
 if(it.type==='ping')return;
 if(it.type==='leave'){
  if(PKMP.queue&&PKMP.queue.id===it.fromId)PKMP.queue=null;
  if(PKMP.guestId===it.fromId&&PKMP.guestSeat>0){ // 中途離開：AI 接手他那手，不卡局
   PKMP.guestSeat=-1;PKMP.guestId=null;pkSetNames(it.game==='texas'?8:4);
   if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">👋 '+esc(it.fromName||'兒子')+' 離桌了</div><div class="settleFormula">AI 接手他那手，繼續打</div>',3600);
   mpResumeAI(it.game);
  }
  mpPublish(it.game);return;
 }
 if(curGame!==it.game||!st||PKMP.guestSeat<0)return;
 var g=PKMP.guestSeat;
 if(it.type==='again'){
  var over2=st.over||(it.game==='texas'&&st.stage==='idle');
  if(!over2)return;
  if(it.game==='texas'){if(TX.players[g].chips<=0)TX.players[g].chips=txTier();txNewHand()}
  else STARTERS[it.game]();
  return;
 }
 if(it.game==='big2'){
  if(it.type==='pass')b2pass(g);
  else if(it.type==='play'){
   var cards=(it.cardIds||[]).map(function(id){return B2.hands[g].find(function(c){return c.id===id})}).filter(Boolean);
   var ev=b2eval(cards);
   if(ev&&cards.length===(it.cardIds||[]).length&&(!B2.firstPlay||cards.some(function(c){return c.s===3&&c.r===3}))
     &&(!B2.last||b2beats(ev,B2.last.ev)))b2play(g,{cards:cards,ev:ev});
  }
 }else if(it.game==='red'){
  if(it.type==='capture'){
   var card=RD.selCard&&RD.selCard.id===it.cardId?RD.selCard:RD.hands[g].find(function(c){return c.id===it.cardId});
   var target=RD.table.find(function(c){return c.id===it.targetId});
   if(card&&target&&redMatch(card,target))redCapture(g,card,target);
  }else if(it.type==='place'){
   var card2=RD.selCard&&RD.selCard.id===it.cardId?RD.selCard:RD.hands[g].find(function(c){return c.id===it.cardId});
   if(card2)redPlace(g,card2);
  }else if(it.type==='redAuto')mpRedAuto(g);
 }else if(it.game==='oldmaid'){
  if(it.type==='draw'){var from=omNextAlive(g);
   if(from>=0&&it.idx>=0&&it.idx<OM.hands[from].length)omDraw(g,from,it.idx)}
 }else if(it.game==='seven'){
  var c7=SV.hands[g].find(function(c){return c.id===it.cardId});
  if(c7){if(sevenMoves(g).length){if(sevenMoves(g).indexOf(c7)>=0)sevenPlay(g,c7)}
   else sevenCover(g,c7)}
 }else if(it.game==='uno'){
  if(it.type==='play'){
   var cu=UN.hands[g].find(function(c){return c.id===it.cardId});
   if(cu&&UN.turn===g&&unoCanPlay(cu,UN,UN.hands[g])&&(!UN.hasDrawn||cu.id===UN.drawnId)){
    unoPenaltyNote(g);
    var willUno=UN.hands[g].length===2;
    UN.log=unoResolvePlay(UN,g,cu,it.color||null,false);
    if(UN.over){unoEnd();return}
    if(willUno)UN.log+='　快按 📣 UNO！';
    renderUno();unoMaybeAI();
   }
  }else if(it.type==='draw'&&UN.turn===g&&!UN.hasDrawn){
   unoPenaltyNote(g);
   var got=unoDrawCards(UN,g,1);
   UN.hasDrawn=true;UN.drawnId=got.length?got[0].id:null;
   UN.log=PKMP.guestName+' 抽了 1 張';renderUno();
  }else if(it.type==='pass'&&UN.turn===g&&UN.hasDrawn){
   unoPenaltyNote(g);UN.hasDrawn=false;UN.drawnId=null;
   UN.turn=unoNextIdx(UN,g,1);UN.log=PKMP.guestName+' 不出，換 '+NAMES[UN.turn];
   renderUno();unoMaybeAI();
  }else if(it.type==='unoCall'){
   if(UN.pendingUno&&UN.pendingUno.player===g){UN.pendingUno.called=true;
    UN.log='📣 '+PKMP.guestName+' 喊 UNO！剩最後 1 張';renderUno()}
  }
 }else if(it.game==='texas'){
  if(it.type==='act')txAct(g,it.action,it.raiseTo);
  else if(it.type==='rebuy'){TX.players[g].chips+=txTier();TX.log=PKMP.guestName+' 再買入 '+txFmt(txTier())+' 籌碼';renderTexas()}
 }
}
function mpResumeAI(game){
 if(game==='big2')maybeB2AI();else if(game==='red'){if(RD&&RD.turn!==0)pkScheduleAI(function(){return RD&&!RD.over?RD.turn:null},function(){redAI()},750)}
 else if(game==='oldmaid')omMaybeAI();else if(game==='seven')sevenMaybeAI();
 else if(game==='uno')unoMaybeAI();else if(game==='texas')txMaybeAI();
}
function mpRedAuto(p){ // 客端手牌出完/翻牌吃不到：主機自動推進，不卡局
 if(!RD||RD.over||RD.turn!==p||RD.busy||RD.drawPause)return;
 if(RD.phase==='hand'&&!RD.hands[p].length)redNextPhase(p);
 else if(RD.phase==='flip'&&RD.selCard&&!RD.table.some(function(c){return redMatch(RD.selCard,c)}))redPlace(p,RD.selCard);
}
setInterval(function(){ // 兒子斷線超過45秒：AI 接手，不卡局
 if(PKGUEST.active||PKMP.guestSeat<0||!PKMP.lastSeen)return;
 if(Date.now()-PKMP.lastSeen>45000&&curGame){
  var g=curGame;PKMP.guestSeat=-1;PKMP.guestId=null;pkSetNames(g==='texas'?8:4);
  if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">📡 兒子連線中斷</div><div class="settleFormula">AI 接手他那手，繼續打</div>',3600);
  mpResumeAI(g);mpPublish(g);
 }
},5000);
if(typeof window!=='undefined'){
 window.__mpTableHandler=mpApplyTable;
 window.__mpIntentHandler=mpHandleIntent;
 window.__pkGuestActive=function(){return PKGUEST.active};
}

function C(s,r){return{s:s,r:r,id:s*13+r}}
function deck(joker){var d=[];for(var s=0;s<4;s++)for(var r=1;r<=13;r++)d.push(C(s,r));if(joker)d.push({s:-1,r:0,id:99,joker:true});return d}
function shuffle(a){for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1));var t=a[i];a[i]=a[j];a[j]=t}return a}
function isRed(c){return c.s===1||c.s===2}
function cardName(c){return c.joker?'鬼牌':SUITS[c.s]+RANKS[c.r-1]}
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;')}

/* ---------- 自訂檯面 / 牌背圖片 ---------- */
var store=(typeof localStorage!=='undefined')?localStorage:{getItem:function(){return null},setItem:function(){},removeItem:function(){}};
function getImg(k){try{return store.getItem(k)}catch(e){return null}}
function setImg(k,v){try{if(v)store.setItem(k,v);else store.removeItem(k);return true}catch(e){return false}}
function applyCustom(){
 if(typeof document==='undefined')return;
 var t=document.getElementById('pkTable');if(!t)return;
 var ti=getImg('pkTableImg');
 t.style.backgroundImage=ti?('linear-gradient(rgba(0,40,20,.25),rgba(0,40,20,.25)),url("'+ti+'")'):'';
 t.style.backgroundSize='cover';t.style.backgroundPosition='center';
 var bi=getImg('pkBackImg');
 document.documentElement.style.setProperty('--pkBackImg',bi?('url("'+bi+'")'):'none');
 var tb=document.getElementById('pkTableBtn'),bb=document.getElementById('pkBackBtn');
 if(tb)tb.textContent=ti?'🖼 檯面圖片（更換）':'🖼 插入檯面圖片';
 if(bb)bb.textContent=bi?'🂠 牌背圖片（更換）':'🂠 插入牌背圖片';
 var tr=document.getElementById('pkTableReset'),br=document.getElementById('pkBackReset');
 if(tr)tr.classList.toggle('hidden',!ti);if(br)br.classList.toggle('hidden',!bi);
}
function pickImage(key,maxPx,done){
 var inp=document.createElement('input');inp.type='file';inp.accept='image/*';inp.style.display='none';
 document.body.appendChild(inp);
 inp.onchange=function(){
  var f=inp.files&&inp.files[0];inp.remove();if(!f)return;
  var rd=new FileReader();
  rd.onload=function(){var img=new Image();
   img.onload=function(){
    var sc=Math.min(1,maxPx/Math.max(img.width,img.height));
    var cv=document.createElement('canvas');cv.width=Math.round(img.width*sc);cv.height=Math.round(img.height*sc);
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
    var url=cv.toDataURL('image/jpeg',0.82);
    if(!setImg(key,url)){try{store.setItem(key,url)}catch(e){}}
    applyCustom();msg('圖片已套用並記住 ✅');if(done)done();
   };img.src=rd.result;};
  rd.readAsDataURL(f);};
 inp.click();
}

/* ---------- 一般標準牌面渲染 ---------- */
var PIPS={2:[[30,16],[30,68]],3:[[30,16],[30,42],[30,68]],
4:[[20,16],[40,16],[20,68],[40,68]],5:[[20,16],[40,16],[30,42],[20,68],[40,68]],
6:[[20,16],[40,16],[20,42],[40,42],[20,68],[40,68]],
7:[[20,16],[40,16],[30,29],[20,42],[40,42],[20,68],[40,68]],
8:[[20,16],[40,16],[30,29],[20,42],[40,42],[30,55],[20,68],[40,68]],
9:[[20,14],[40,14],[20,33],[40,33],[30,42],[20,51],[40,51],[20,70],[40,70]],
10:[[20,14],[40,14],[30,24],[20,33],[40,33],[20,51],[40,51],[30,60],[20,70],[40,70]]};
function cornerSVG(rk,su){return '<g text-anchor="middle" fill="currentColor"><text x="8" y="14" font-size="'+(rk==='10'?10:13)+'" font-weight="700">'+rk+'</text><text x="8" y="26" font-size="11">'+su+'</text></g>'
 +'<g text-anchor="middle" fill="currentColor" transform="rotate(180 30 42)"><text x="8" y="14" font-size="'+(rk==='10'?10:13)+'" font-weight="700">'+rk+'</text><text x="8" y="26" font-size="11">'+su+'</text></g>'}
function cardSVG(c){
 var rk=RANKS[c.r-1],su=SUITS[c.s],inner='';
 if(c.r===1){inner='<text x="30" y="42" text-anchor="middle" dominant-baseline="central" font-size="36" fill="currentColor">'+su+'</text>'}
 else if(c.r>=11){
  var accent=c.r===11?'#2563eb':c.r===12?'#c026d3':'#b8860b';
  var crown='<polygon points="20,24 24,15 28,21 30,13 32,21 36,15 40,24" fill="#f6c945" stroke="#9a6b00" stroke-width="1"/>';
  inner='<rect x="15" y="9" width="30" height="66" rx="4" fill="'+accent+'18" stroke="'+accent+'" stroke-width="1.6"/>'
   +crown+'<text x="30" y="44" text-anchor="middle" font-size="26" font-weight="900" fill="'+accent+'">'+rk+'</text>'
   +'<text x="30" y="58" text-anchor="middle" font-size="15" fill="currentColor">'+su+'</text>'
   +'<g transform="rotate(180 30 42)">'+crown+'</g>';
 }else{
  var fs=c.r>=9?15:17;
  inner=PIPS[c.r].map(function(pt){var flip=pt[1]>42?' transform="rotate(180 '+pt[0]+' '+pt[1]+')"':'';
   return '<text x="'+pt[0]+'" y="'+pt[1]+'" text-anchor="middle" dominant-baseline="central" font-size="'+fs+'" fill="currentColor"'+flip+'>'+su+'</text>'}).join('');
 }
 return '<svg class="pcardSvg" viewBox="0 0 60 84" aria-label="'+rk+su+'">'+cornerSVG(rk,su)+inner+'</svg>';
}
function cardHTML(c,cls,attrs){
 cls=cls||'';attrs=attrs||'';
 if(!c)return '<div class="pcard pempty '+cls+'" '+attrs+'></div>';
 if(c.back)return '<div class="pcard pback '+cls+'" '+attrs+'><div class="pbackIn"></div></div>';
 if(c.joker)return '<div class="pcard pjoker '+cls+'" '+attrs+'><svg class="pcardSvg" viewBox="0 0 60 84"><g text-anchor="middle" fill="currentColor"><text x="8" y="14" font-size="12" font-weight="700">鬼</text><text x="8" y="27" font-size="11">★</text></g><g text-anchor="middle" fill="currentColor" transform="rotate(180 30 42)"><text x="8" y="14" font-size="12" font-weight="700">鬼</text><text x="8" y="27" font-size="11">★</text></g><text x="30" y="42" text-anchor="middle" dominant-baseline="central" font-size="30">🃏</text></svg></div>';
 return '<div class="pcard '+(isRed(c)?'pred':'pblack')+' '+cls+'" '+attrs+'>'+cardSVG(c)+'</div>';
}
function backsHTML(n,cls){var h='';for(var i=0;i<n;i++)h+=cardHTML({back:true},cls||'psmall');return h}

/* ---------- 共用畫面 ---------- */
var gen=0,curGame=null,timers=[];
function later(fn,ms){var g=gen;var t=setTimeout(function(){if(g===gen)fn()},ms);timers.push(t);return t}
/* v2.5.2 輪次守衛：AI 計時器綁定排程當下的玩家＋序號。
   舊版 callback 讀「觸發當下」的 turn，重複排程/舊計時器晚到會替下一個人
   甚至玩家行動，造成 AI 連打兩三輪、玩家被跳過、手牌耗盡不同步。 */
var pkAiSeq=0;
function pkScheduleAI(getTurn,fn,ms){
 var p=getTurn();if(p===0||p===null||p===undefined)return;
 var seq=++pkAiSeq,game=curGame;
 later(function(){
  if(seq!==pkAiSeq||curGame!==game)return;      /* 已有更新的排程，舊的作廢 */
  if(getTurn()!==p)return;                       /* 輪次已換人，不替別人行動 */
  fn(p);
 },ms);
}
function pkCancelAI(){pkAiSeq++}
function $(id){return document.getElementById(id)}
function msg(t){var e=$('pkMsg');if(e)e.innerHTML=t}
function body(html){$('pkBody').innerHTML=html}
function actions(html){$('pkActions').innerHTML=html}
function bind(sel,fn){document.querySelectorAll(sel).forEach(function(el){el.onclick=function(ev){fn(el,ev)}})}
var RULES={
 big2:'<b>🂡 大老二</b><br>4 人各 13 張，拿到♣3 的人先出（第一手必須含♣3）。<br>可出：單張、對子、三條、五張（順子＜葫蘆＜鐵支＜同花順；同花不算牌型，不能出）。<br>點數 3 最小、2 最大；同點比花色 ♠＞♥＞♦＞♣。順子 3-4-5-6-7 最小、J-Q-K-A-2 最大。<br>下方橫排牌型按鈕（單張/對子/三條/順子/兩對/葫蘆/鐵支/同花順）按下去自動選最適當牌組，再按一次換下一組；兩對不能直接出、是幫你湊葫蘆用的。有人剩最後一張會跳「📣 最後一張！」提醒。跟不上就按「不要」；其他三家都不要，上一手的人重新領出。<br>先出完獲勝；輸家依剩牌張數扣分，剩 10 張以上加倍，贏家得三家總分。<br>💰 結算：每分=下注/10，依你的得分正負結算，上限 20 倍下注。',
 red:'<b>🔴 撿紅點</b><br>4 人各 6 張，桌面 4 張（海底），其餘當牌堆。<br>輪到你：先出一張手牌，再翻一張牌堆牌；兩次都有機會吃牌。<br>吃法：A~9 兩張湊 10（A配9、2配8、3配7、4配6、5配5）；10、J、Q、K 只能吃同點數。花色不管，有得吃一定要吃（多張可選吃哪張）。<br>計分只算吃到的牌：紅A 每張 20 分、紅9/10/J/Q/K 每張 10 分、紅2~8 照點數、♠A 30 分、♣A 40 分、其他黑牌 0 分。<br>總分 280，標準分 70；超過 70 算贏。<br>💰 結算：每分=下注/10，(你的分−70)×每分，上限 20 倍下注。',
 sol:'<b>🃏 接龍（Klondike）</b><br>點牌堆翻 1 張。牌可疊到比它大 1 點、顏色相反的牌下面；K 可放空欄。<br>右上四個花色堆從 A 開始依序疊到 K，全部疊完獲勝。<br>點一下選牌、再點目的地移動；點兩下（或按「自動上堆」）把牌送上花色堆。可悔棋、提示。<br>💰 結算：完成 +2 倍下注，5 分鐘內完成再 +1 倍；放棄/重開 −0.5 倍。',
 oldmaid:'<b>👻 抽鬼牌</b><br>4 人，53 張含 1 張鬼牌。手上有同點數一對就自動丟掉。<br>輪到你：點下一家扇形牌背抽一張；湊成對自動丟掉。手牌抽完就安全出局。<br>最後手上剩鬼牌的人輸！<br>💰 結算：第一個出局 +2 倍下注、安全出局 +1 倍、剩鬼牌 −2 倍。',
 uno:'<b>🌈 UNO</b><br>你 vs 3 AI，每人 7 張。打出跟桌面同顏色、同數字或同符號的牌；沒牌可出就抽 1 張，抽到能出的可馬上出或不出。<br>⊘ 跳過：下一家停一回合。⇄ 迴轉：方向反過來。+2：下一家抽 2 張並停一回合。🌈 萬用牌：自己選顏色。+4：下一家抽 4 張並停一回合，只能在手上沒有目前顏色牌時出。<br>不能疊 +2/+4。剩最後 1 張要馬上按「UNO！」，下一家出牌前沒喊要罰抽 2 張。<br>先出完獲勝。數字牌照點數、功能牌 20 分、萬用牌 50 分。<br>💰 結算：你贏 +2 倍下注；AI 贏，你依手上剩牌分數賠（每分=下注/100，上限 2 倍下注）。',
 seven:'<b>7️⃣ 排七（由 7 開始打）</b><br>4 人各 13 張，拿到 ♠7 的人先出 ♠7。<br>之後輪流出牌：可以出任何花色的 7 開新列，或接在同花色已出牌的兩邊（往上 8→K、往下 6→A），要連著接、不能跳號。<br>沒牌可出就要蓋一張（自己選），蓋牌扣分比較重，所以盡量不要蓋。<br>第一個把手牌出完的人獲勝。<br>💰 結算：你先出完 +2 倍下注；AI 先出完，你剩 1 張扣 1 分、蓋 1 張扣 2 分，每分=下注/10，上限扣 2 倍。',
 texas:'<b>♠️ 德州撲克</b><br>8 人桌（你＋兒子可排隊加入＋AI 補滿），坐下時從錢包買入 5,000/20,000/50,000 籌碼（盲注 25/50、100/200、250/500），每局莊家輪替，一局結束隨機1~3位AI離桌、新的人從50位AI補進來（兒子座位不換）。離桌時剩餘籌碼退回錢包，贏多少錢包就多多少、輸多少就少多少。<br>每人 2 張底牌，公共牌分翻牌 3 張、轉牌 1 張、河牌 1 張，每輪下注：棄牌/過牌/跟注/加注/全下。<br>用 7 張選最好的 5 張比大小：同花順＞鐵支＞葫蘆＞同花＞順子＞三條＞兩對＞一對＞高牌。<br>籌碼保留在桌上打下一局；籌碼輸光可從錢包再買入，錢包沒錢賭城免費補滿 50000。'
};
function pkBet(){return (window.__wallet&&window.__wallet.bet)||100}
function pkSettle(key,amt,formula,label){
 if(window.__settleOnce)window.__settleOnce(key,amt,formula,label)}
function pkCap(amt,mult){var cap=pkBet()*mult;return Math.max(-cap,Math.min(cap,Math.round(amt)))}
var pkRoundSeq=0;
var TITLES={big2:'🂡 大老二',red:'🔴 撿紅點',sol:'🃏 接龍',oldmaid:'👻 抽鬼牌',texas:'♠️ 德州撲克',uno:'🌈 UNO',seven:'7️⃣ 排七'};
function pkCleanup(){ pkCancelAI(); /* 離開/切換遊戲：清掉上一款的提示、標籤、拖曳殘影、計時器 */
 msg('');body('');actions('');
 document.querySelectorAll('.solGhost,.coinFx,.confetti,.turnBadge').forEach(function(e){e.remove()});
 var st=$('settleToast');if(st)st.classList.remove('on');
 timers.forEach(clearTimeout);timers=[];if(window.__turnCueReset)window.__turnCueReset();}
function openPoker(game){
 gen++;pkCleanup();curGame=game;
 if(window.__hideCasino)window.__hideCasino();
 $('lobby').classList.add('hidden');
 $('pokerScreen').classList.remove('hidden');document.body.classList.add('pkOpen');
 $('pkTitle').textContent=TITLES[game];
 applyCustom();
 try{STARTERS[game]()}catch(e){msg('開局失敗，請回大廳再試一次');}
}
function solGiveUp(){
 if(curGame==='sol'&&SL&&!SL.over&&SL.moves>0&&!SL.settled){
  SL.settled=true;var B=pkBet();
  pkSettle('sol-'+SL.roundId,-B/2,'接龍放棄 −下注/2 = −'+(B/2),'🃏 接龍結算');}}
function closePoker(){
 if(PKGUEST.active){var gg=PKGUEST.game;mpGuestIntent({type:'leave'});mpGuestClose();return}
 if(curGame&&curGame!=='sol'){mpPublishIdle(curGame);
  PKMP.queue=null;PKMP.guestSeat=-1;PKMP.guestId=null;pkSetNames(8);
  if(PKMP.autoTimer){clearTimeout(PKMP.autoTimer);PKMP.autoTimer=null}}
 gen++;pkCleanup();solGiveUp();txCashOut();
 curGame=null;
 var s=$('pokerScreen');if(s)s.classList.add('hidden');document.body.classList.remove('pkOpen');}
function restart(){
 if(PKGUEST.active){mpGuestIntent({type:'again'});
  if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">⏳ 等這局打完</div><div class="settleFormula">下一局自動開始</div>',2600);return}
 solGiveUp();if(curGame==='texas')txCashOut();if(curGame)openPoker(curGame)}

/* ================= 大老二 ================= */
function b2v(c){return c.r===1?14:c.r===2?15:c.r}           /* 3..13, A14, 2=15 */
function b2suit(c){return 3-c.s}                              /* ♠3 ♥2 ♦1 ♣0 */
function b2key(c){return b2v(c)*4+b2suit(c)}
function b2eval(cards){
 if(!cards||![1,2,3,5].includes(cards.length))return null;
 var cs=cards.slice().sort(function(a,b){return b2key(a)-b2key(b)});
 var vs=cs.map(b2v);
 if(cs.length===1)return{n:1,type:0,key:b2key(cs[0]),name:cardName(cs[0])};
 if(cs.length===2){if(vs[0]!==vs[1])return null;return{n:2,type:0,key:vs[0]*4+Math.max(b2suit(cs[0]),b2suit(cs[1])),name:'對子 '+RANKS[cs[0].r-1]}}
 if(cs.length===3){if(!(vs[0]===vs[1]&&vs[1]===vs[2]))return null;return{n:3,type:0,key:vs[0],name:'三條 '+RANKS[cs[0].r-1]}}
 var cnt={};vs.forEach(function(v){cnt[v]=(cnt[v]||0)+1});
 var groups=Object.keys(cnt).map(function(v){return{v:+v,c:cnt[v]}}).sort(function(a,b){return b.c-a.c||b.v-a.v});
 var flush=cs.every(function(c){return c.s===cs[0].s});
 var uniq=Object.keys(cnt).length;
 var straight=uniq===5&&vs[4]-vs[0]===4;
 if(straight&&flush)return{n:5,type:5,key:vs[4]*4+b2suit(cs[4]),name:'同花順'};
 if(groups[0].c===4)return{n:5,type:4,key:groups[0].v,name:'鐵支'};
 if(groups[0].c===3&&groups[1].c===2)return{n:5,type:3,key:groups[0].v,name:'葫蘆'};
 /* 同花（非順子）不算牌型 */
 if(straight)return{n:5,type:1,key:vs[4]*4+b2suit(cs[4]),name:'順子'};
 return null;
}
function b2beats(a,b){ /* a 能否壓 b */
 if(!a)return false;if(!b)return true;
 if(a.n!==b.n)return false;
 if(a.n===5&&a.type!==b.type)return a.type>b.type;
 return a.key>b.key;
}
function b2combos(hand){
 var out=[],i,j;
 hand.forEach(function(c){out.push([c])});
 var byV={};hand.forEach(function(c){(byV[b2v(c)]=byV[b2v(c)]||[]).push(c)});
 Object.keys(byV).forEach(function(v){var g=byV[v];
  for(i=0;i<g.length;i++)for(j=i+1;j<g.length;j++)out.push([g[i],g[j]]);
  if(g.length>=3)out.push(g.slice(0,3));
  if(g.length===4){hand.forEach(function(c){if(b2v(c)!==+v)out.push(g.concat([c]))})}
 });
 /* 葫蘆 */
 var trips=Object.keys(byV).filter(function(v){return byV[v].length>=3});
 var pairs=Object.keys(byV).filter(function(v){return byV[v].length>=2});
 trips.forEach(function(t){pairs.forEach(function(p){if(p!==t)out.push(byV[t].slice(0,3).concat(byV[p].slice(0,2)))})});
 /* 順子/同花順：每種點數取一張（同花不算牌型，不產生） */
 for(var lo=3;lo<=11;lo++){
  var opts=[];var ok=true;
  for(var v=lo;v<lo+5;v++){if(!byV[v]){ok=false;break}opts.push(byV[v])}
  if(!ok)continue;
  /* 順子/同花順：列出所有花色組合，方便找最小能壓的 */
  var rec=function(idx,acc){if(idx===5){out.push(acc.slice());return}
   opts[idx].forEach(function(c){acc.push(c);rec(idx+1,acc);acc.pop()})};
  rec(0,[]);
 }
 var seen={},res=[];
 out.forEach(function(cs){var k=cs.map(function(c){return c.id}).sort(function(a,b){return a-b}).join(',');
  if(seen[k])return;seen[k]=1;var ev=b2eval(cs);if(ev)res.push({cards:cs,ev:ev})});
 return res;
}
function b2ai(hand,last,mustClub3){
 var cs=b2combos(hand);
 if(mustClub3)cs=cs.filter(function(x){return x.cards.some(function(c){return c.s===3&&c.r===3})});
 if(last)cs=cs.filter(function(x){return b2beats(x.ev,last.ev)});
 if(!cs.length)return null;
 cs.sort(function(a,b){
  if(!last){ /* 領出：優先出多張小牌，保留大牌 */
   var score=function(x){return x.ev.key-(x.cards.length-1)*18-(x.ev.type>=4?60:0)};
   return score(a)-score(b);}
  return (a.ev.type-b.ev.type)||(a.ev.key-b.ev.key);});
 /* 跟牌時若只剩小牌可出且對手剩1張，照出；一般不浪費鐵支壓小牌 */
 if(last&&cs[0].ev.type>=4&&last.ev.type<4&&hand.length>5)return null;
 return cs[0];
}
function b2suggestions(hand,last,mustClub3){
 var cs=b2combos(hand);
 if(mustClub3)cs=cs.filter(function(x){return x.cards.some(function(c){return c.s===3&&c.r===3})});
 if(last){cs=cs.filter(function(x){return b2beats(x.ev,last.ev)});
  cs.sort(function(a,b){return (a.ev.type-b.ev.type)||(a.ev.key-b.ev.key)||(a.cards.length-b.cards.length)});}
 else{ /* 領出建議：優先多張小牌型，再小單張；鐵支/同花順放最後保留 */
  var score=function(x){return x.ev.key-(x.cards.length-1)*22+(x.ev.type>=4?500:0)};
  cs.sort(function(a,b){return score(a)-score(b)||a.ev.key-b.ev.key});}
 return cs;
}
var B2=null;
function startBig2(){
 if(PKMP.queue&&PKMP.queue.game==='big2'&&!PKGUEST.active)mpSeatGuest('big2');pkSetNames(4);
 var d=shuffle(deck(false)),hands=[[],[],[],[]];
 d.forEach(function(c,i){hands[i%4].push(c)});
 hands.forEach(function(h){h.sort(function(a,b){return b2key(a)-b2key(b)})});
 var first=hands.findIndex(function(h){return h.some(function(c){return c.s===3&&c.r===3})});
 B2={roundId:++pkRoundSeq,hands:hands,turn:first,last:null,lastBy:-1,passes:0,sel:[],over:false,firstPlay:true,
     log:NAMES[first]+' 拿到♣3 先出',lastAlerted:[false,false,false,false],hintIdx:0,suggestIdx:0,suggestMsg:'',scores:(B2&&B2.scores)||[0,0,0,0]};
 if(B2.turn===0)b2prepareSuggestion();
 renderBig2();maybeB2AI();
}
function b2prepareSuggestion(){
 var cs=b2suggestions(B2.hands[0],B2.last,B2.firstPlay);
 B2.suggestIdx=0;
 if(!cs.length){B2.sel=[];B2.suggestMsg='🤖 電腦看過了：沒有能壓過的牌，建議按「不要」';return}
 var pick=cs[0];
 B2.sel=pick.cards.map(function(c){return B2.hands[0].indexOf(c)});
 B2.suggestMsg='🤖 電腦先幫你選好：'+pick.ev.name+' '+pick.cards.map(cardName).join(' ')+'，你可以改選或按「換一組」';
}

/* ===== v2.4.6 牌型按鈕：自動選最適當牌組 ===== */
var B2TYPES=[
 {id:'single',label:'單張'},{id:'pair',label:'對子'},{id:'triple',label:'三條'},
 {id:'straight',label:'順子'},{id:'twopair',label:'兩對'},{id:'full',label:'葫蘆'},
 {id:'four',label:'鐵支'},{id:'sf',label:'同花順'}];
function b2typeCombos(hand,type){
 if(type==='twopair'){
  var byV={};hand.forEach(function(c){(byV[b2v(c)]=byV[b2v(c)]||[]).push(c)});
  var ranks=Object.keys(byV).map(Number).filter(function(v){return byV[v].length>=2}).sort(function(a,b){return a-b});
  var out=[];
  for(var i=0;i<ranks.length;i++)for(var j=i+1;j<ranks.length;j++){
   var cards=byV[ranks[i]].slice(0,2).concat(byV[ranks[j]].slice(0,2));
   out.push({cards:cards,ev:{n:4,type:0,key:ranks[j]*20+ranks[i],name:'兩對 '+RANKS[byV[ranks[j]][0].r-1]+' + '+RANKS[byV[ranks[i]][0].r-1]}});}
  return out.sort(function(a,b){return a.ev.key-b.ev.key});
 }
 var cs=b2combos(hand).filter(function(x){
  if(type==='single')return x.ev.n===1;
  if(type==='pair')return x.ev.n===2;
  if(type==='triple')return x.ev.n===3;
  if(type==='straight')return x.ev.n===5&&x.ev.type===1;
  if(type==='full')return x.ev.n===5&&x.ev.type===3;
  if(type==='four')return x.ev.n===5&&x.ev.type===4;
  if(type==='sf')return x.ev.n===5&&x.ev.type===5;
  return false;});
 /* 去掉同點數同大小的重複組合（順子花色變體只留 key 不同者） */
 var seen={},res=[];
 cs.sort(function(a,b){return a.ev.key-b.ev.key});
 cs.forEach(function(x){
  var rk=x.cards.map(b2v).sort(function(a,b){return a-b}).join('-');
  var k=(type==='pair'||type==='single')?x.ev.key:rk+'|'+x.ev.key;
  if(seen[k])return;seen[k]=1;res.push(x);});
 return res;
}
function b2pickType(type,label,btn){
 if(!B2||B2.turn!==0||B2.over)return;
 var all=b2typeCombos(B2.hands[0],type);
 function fail(text){
  B2.suggestMsg='⚠️ '+text;renderBig2();
  var b=document.querySelector('.b2TypeBtn[data-t="'+type+'"]');
  if(b){b.classList.add('b2Shake');setTimeout(function(){b.classList.remove('b2Shake')},450);}
  msg('⚠️ '+text);}
 if(!all.length)return fail('手上沒有'+label);
 var pool=all;
 if(B2.firstPlay){
  pool=all.filter(function(x){return x.cards.some(function(c){return c.s===3&&c.r===3})});
  if(!pool.length)return fail('第一手必須含 ♣3，這組'+label+'不能先出');}
 if(type!=='twopair'&&B2.last){
  var beat=pool.filter(function(x){return b2beats(x.ev,B2.last.ev)});
  if(!beat.length)return fail(label+'壓不過桌面上的 '+B2.last.ev.name+'，換別的牌型或按「不要」');
  pool=beat;}
 /* 再按一次同一按鈕：換下一組 */
 var curIds=B2.sel.map(function(i){return B2.hands[0][i].id}).sort(function(a,b){return a-b}).join(',');
 var idx=0;
 for(var i=0;i<pool.length;i++){
  var ids=pool[i].cards.map(function(c){return c.id}).sort(function(a,b){return a-b}).join(',');
  if(ids===curIds){idx=(i+1)%pool.length;break;}}
 var pick=pool[idx];
 B2.sel=pick.cards.map(function(c){return B2.hands[0].indexOf(c)});
 B2.suggestMsg='🃏 已幫你選好'+label+'（'+(idx+1)+'/'+pool.length+'）：'+pick.cards.map(cardName).join(' ')
  +(pool.length>1?'，再按一次「'+label+'」換下一組':'')
  +(type==='twopair'?'。⚠️ 兩對不能直接出，可再選一張湊葫蘆':'，選好按「出牌」');
 renderBig2();
}
function b2lastCardAlert(){
 if(!B2||B2.over)return;
 B2.hands.forEach(function(h,i){
  if(h.length===1&&!B2.lastAlerted[i]){
   B2.lastAlerted[i]=true;
   if(typeof beep==='function'){beep(1318,.16);setTimeout(function(){beep(1318,.16)},200);setTimeout(function(){beep(1760,.3)},400);}
  }});
}
function renderBig2(){
 if(window.__turnCue)window.__turnCue('pkTable',B2.turn===0&&!B2.over,'big2');
 var h='<div class="pkOpps">';
 [1,2,3].forEach(function(i){
  h+='<div class="pkOpp'+(B2.turn===i&&!B2.over?' pkTurn':'')+'">'+pkAva(i)+'<b>'+NAMES[i]+'</b><div class="pkBacks">'+backsHTML(Math.min(B2.hands[i].length,13),'ptiny')+'</div><span>剩 '+B2.hands[i].length+' 張・'+B2.scores[i]+' 分</span>'+(B2.hands[i].length===1&&!B2.over?'<div class="b2LastBadge">📣 最後一張！</div>':'')+'</div>';});
 h+='</div>';
 h+='<div class="pkCenter"><div class="pkLog">'+esc(B2.log)+'</div>';
 if(B2.last)h+='<div class="pkPlayed">'+B2.last.cards.map(function(c){return cardHTML(c,'pmid')}).join('')+'</div><div class="pkLog">'+NAMES[B2.lastBy]+' 出了 '+B2.last.ev.name+'</div>';
 else h+='<div class="pkLog">桌面空著，領出的一家可出任意牌型</div>';
 h+='</div>';
 h+='<div class="b2Hint"><b>你的牌（'+B2.hands[0].length+' 張・'+B2.scores[0]+' 分）'+(B2.turn===0&&!B2.over?'　👉 輪到你':'')+'</b>'+(B2.hands[0].length===1&&!B2.over?' <span class="b2LastBadge">📣 最後一張！</span>':'')+(B2.turn===0&&!B2.over&&B2.suggestMsg?'<span class="b2Suggest">'+esc(B2.suggestMsg)+'</span>':'')+'</div>';
 h+='<div class="b2Types">'+B2TYPES.map(function(t){
   var has=b2typeCombos(B2.hands[0],t.id).length>0;
   return '<button class="btn b2TypeBtn'+(has?'':' b2TypeNone')+'" data-t="'+t.id+'" data-label="'+t.label+'"'+((B2.turn!==0||B2.over)?' disabled':'')+'>'+t.label+'</button>';}).join('')+'</div>';
 h+='<div class="pkHand b2Hand">'+B2.hands[0].map(function(c,i){
   return cardHTML(c,'phand'+(B2.sel.includes(i)?' psel':''),'data-i="'+i+'"')}).join('')+'</div>';
 body(h);
 bind('.b2TypeBtn',function(el){b2pickType(el.dataset.t,el.dataset.label,el)});
 if(B2.over)actions('<button class="btn primary" id="pkAgain">🔄 再來一局</button>');
 else if(B2.turn===0)actions('<button class="btn primary" id="b2Play">▶ 出牌</button><button class="btn" id="b2Pass" '+(B2.last?'':'disabled')+'>不要</button><button class="btn ghost" id="b2Hint">🔁 換一組</button><button class="btn ghost" id="b2Clear">清除重選</button>');
 else actions('<div class="pkWait">等待 '+NAMES[B2.turn]+' 出牌…</div>');
 bind('.pkHand .pcard',function(el){if(B2.turn!==0||B2.over)return;var i=+el.dataset.i;
  var k=B2.sel.indexOf(i);if(k>=0)B2.sel.splice(k,1);else B2.sel.push(i);B2.suggestMsg='✋ 你自己選牌中，選好按「出牌」';renderBig2()});
 var p=$('b2Play');if(p)p.onclick=function(){
  var cards=B2.sel.map(function(i){return B2.hands[0][i]});
  var ev=b2eval(cards);
  if(!ev){msg('⚠️ 這樣不能出：只能出單張、對子、三條或五張牌型（順子/葫蘆/鐵支/同花順；同花不算牌型）');return}
  if(B2.firstPlay&&!cards.some(function(c){return c.s===3&&c.r===3})){msg('⚠️ 第一手必須包含 ♣3');return}
  if(B2.last&&!b2beats(ev,B2.last.ev)){msg('⚠️ 壓不過桌面上的 '+B2.last.ev.name+'，要出同張數且更大的牌，或按「不要」');return}
  b2play(0,{cards:cards,ev:ev});};
 var ps=$('b2Pass');if(ps)ps.onclick=function(){b2pass(0)};
 var ht=$('b2Hint');if(ht)ht.onclick=function(){
  var cs=b2suggestions(B2.hands[0],B2.last,B2.firstPlay);
  if(!cs.length){B2.sel=[];B2.suggestMsg='🤖 沒有能出的牌，建議按「不要」';renderBig2();return}
  B2.suggestIdx=(B2.suggestIdx+1)%cs.length;
  var pick=cs[B2.suggestIdx];
  B2.sel=pick.cards.map(function(c){return B2.hands[0].indexOf(c)});
  B2.suggestMsg='🤖 換一組（'+(B2.suggestIdx+1)+'/'+cs.length+'）：'+pick.ev.name+' '+pick.cards.map(cardName).join(' ')+'，選好按「出牌」';
  renderBig2();};
 var cl=$('b2Clear');if(cl)cl.onclick=function(){B2.sel=[];B2.suggestMsg='✋ 已清除，自己點牌選，選好按「出牌」';renderBig2()};
 var ag=$('pkAgain');if(ag)ag.onclick=function(){mpAgain('big2')};
 mpPublish('big2');
}
function b2play(p,play){
 if(PKGUEST.active&&p===0)return mpGuestIntent({type:'play',cardIds:play.cards.map(function(c){return c.id})});
 if(!B2||B2.over||B2.turn!==p)return;
 B2.hands[p]=B2.hands[p].filter(function(c){return !play.cards.includes(c)});
 B2.last=play;B2.lastBy=p;B2.passes=0;B2.firstPlay=false;B2.sel=[];B2.suggestMsg='';
 B2.log=NAMES[p]+' 出 '+play.cards.map(cardName).join(' ');
 b2lastCardAlert();
 if(B2.hands[p].length===0){b2end(p);return}
 B2.turn=(p+1)%4;if(B2.turn===0)b2prepareSuggestion();renderBig2();maybeB2AI();
}
function b2pass(p){
 if(PKGUEST.active&&p===0)return mpGuestIntent({type:'pass'});
 if(!B2||B2.over||B2.turn!==p)return;
 B2.passes++;B2.log=NAMES[p]+' 不要';B2.sel=[];B2.suggestMsg='';
 if(B2.passes>=3){B2.turn=B2.lastBy;B2.last=null;B2.passes=0;B2.log+='，三家都不要，'+NAMES[B2.turn]+' 重新領出';}
 else B2.turn=(p+1)%4;
 if(B2.turn===0)b2prepareSuggestion();
 renderBig2();maybeB2AI();
}
function b2end(winner){
 B2.over=true;var total=0,lines=[];
 for(var i=0;i<4;i++){if(i===winner)continue;var n=B2.hands[i].length;var pts=n>=10?n*2:n;total+=pts;
  B2.scores[i]-=pts;lines.push(NAMES[i]+' 剩 '+n+' 張扣 '+pts+' 分');}
 B2.scores[winner]+=total;
 var myPts=winner===0?total:-(B2.hands[0].length>=10?B2.hands[0].length*2:B2.hands[0].length);
 var amt2=pkCap(myPts*pkBet()/10,20);
 pkSettle('big2-'+B2.roundId,amt2,'大老二 '+(myPts>=0?'+':'')+myPts+' 分 × 每分 '+(pkBet()/10)+'（下注 '+pkBet()+'，上限20倍）','🂡 大老二結算');
 if(PKMP.guestSeat>0){var g=PKMP.guestSeat,gPts=winner===g?total:-(B2.hands[g].length>=10?B2.hands[g].length*2:B2.hands[g].length);
  PKMP.guestSettle={key:'big2-'+B2.roundId+'-guest',amt:pkCap(gPts*pkBet()/10,20),
   formula:'大老二 '+(gPts>=0?'+':'')+gPts+' 分 × 每分 '+(pkBet()/10)+'（下注 '+pkBet()+'，上限20倍）',label:'🂡 大老二結算'}}
 pkRecordAi('大老二',[0,1,2,3].map(function(i){var pp=i===winner?total:-(B2.hands[i].length>=10?B2.hands[i].length*2:B2.hands[i].length);
  return pkCap(pp*pkBet()/10,20)}),function(i){return i===winner});
 B2.log=(winner===0?'🎉 你贏了！':NAMES[winner]+' 贏了')+' '+lines.join('；')+'；贏家得 '+total+' 分';
 renderBig2();mpOnGameOver('big2');
}
function maybeB2AI(){
 if(!B2||B2.over||mpIsHuman(B2.turn))return;
 pkScheduleAI(function(){return B2&&!B2.over?B2.turn:null},function(p){
  var play=b2ai(B2.hands[p],B2.last,B2.firstPlay);
  if(play)b2play(p,play);else b2pass(p);
 },750);
}

/* ================= 撿紅點 ================= */
function redScore(c){
 if(c.s===0&&c.r===1)return 30;          /* ♠A */
 if(c.s===3&&c.r===1)return 40;          /* ♣A */
 if(!isRed(c))return 0;
 if(c.r===1)return 20;
 if(c.r>=9)return 10;
 return c.r;
}
function redMatch(a,b){
 if(a.r<=9&&b.r<=9)return a.r+b.r===10;
 return a.r===b.r&&a.r>=10;
}
var RD=null;
function startRed(){
 if(PKMP.queue&&PKMP.queue.game==='red'&&!PKGUEST.active)mpSeatGuest('red');pkSetNames(4);
 var d,table;
 do{d=shuffle(deck(false));table=d.slice(24,28);}
 while([5,10,11,12,13].some(function(r){return table.filter(function(c){return c.r===r}).length>=3}));
 RD={roundId:++pkRoundSeq,hands:[d.slice(0,6),d.slice(6,12),d.slice(12,18),d.slice(18,24)],
     table:table,stock:d.slice(28),taken:[[],[],[],[]],turn:0,phase:'hand',
     sel:-1,flipCard:null,over:false,busy:false,turnSeq:0,log:'你先出：點一張手牌，有得吃就點桌上要吃的牌',
     scores:(RD&&RD.scores)||[0,0,0,0]};
 RD.hands[0].sort(function(a,b){return a.r-b.r||a.s-b.s});
 renderRed();
}
function redPoints(p){return RD.taken[p].reduce(function(s,c){return s+redScore(c)},0)}
function renderRed(){
 if(window.__turnCue)window.__turnCue('pkTable',RD.turn===0&&!RD.over,'red');
 var h='<div class="pkOpps">';
 [1,2,3].forEach(function(i){
  h+='<div class="pkOpp'+(RD.turn===i&&!RD.over?' pkTurn':'')+'">'+pkAva(i)+'<b>'+NAMES[i]+'</b><div class="pkBacks">'+backsHTML(RD.hands[i].length,'ptiny')+'</div><span>已吃 '+redPoints(i)+' 分</span></div>';});
 h+='</div>';
 h+='<div class="pkCenter"><div class="pkLog">'+esc(RD.log)+'</div>';
 if(RD.flipCard)h+='<div class="rdDrawBox"><div class="rdDrawLabel">'+(RD.flipWho===0?'🂠 你抽到':'🂠 '+NAMES[RD.flipWho]+' 翻出')+'<span>'+cardName(RD.flipCard)+'</span></div>'+cardHTML(RD.flipCard,'pdraw')+'</div>';
 h+='<div class="pkTableCards">'+(RD.table.length?RD.table.map(function(c,i){
   var can=RD.turn===0&&!RD.over&&RD.selCard&&redMatch(RD.selCard,c);
   return cardHTML(c,'pmid'+(can?' pcan':''),'data-t="'+i+'"')}).join(''):'<span class="pkLog">桌面空了</span>')+'</div>';
 h+='<div class="pkLog">牌堆剩 '+RD.stock.length+' 張</div></div>';
 h+='<div class="pkHandLabel">你的牌・已吃 '+redPoints(0)+' 分（標準分 70）'+(RD.turn===0&&!RD.over?'　👉 輪到你':'')+'</div>';
 h+='<div class="pkHand rdHand">'+RD.hands[0].map(function(c,i){
   var canEat=RD.turn===0&&!RD.over&&RD.table.some(function(t){return redMatch(c,t)});
   return cardHTML(c,'phand'+(RD.sel===i?' psel':(canEat?' pcan':'')),'data-i="'+i+'"')}).join('')+'</div>';
 body(h);
 if(RD.over)actions('<button class="btn primary" id="pkAgain">🔄 再來一局</button>');
 else if(RD.drawPause)actions('<div class="pkWait">🂠 看抽到的牌…</div>');
 else if(RD.turn===0&&RD.selCard&&RD.table.some(function(c){return redMatch(RD.selCard,c)}))
  actions(RD.table.map(function(c,i){return redMatch(RD.selCard,c)?'<button class="btn primary" data-rdeat="'+i+'">✅ 用 '+cardName(RD.selCard)+' 吃 '+cardName(c)+'</button>':''}).join(''));
 else if(RD.turn===0&&RD.selCard)
  actions('<button class="btn primary" id="rdPlace">放到桌面（吃不到）</button>');
 else actions('<div class="pkWait">'+(RD.turn===0?'點手牌出牌':'等待 '+NAMES[RD.turn]+'…')+'</div>');
 bind('.pkHand .pcard',function(el){
  if(RD.turn!==0||RD.over||RD.busy||RD.phase!=='hand')return;
  var i=+el.dataset.i;RD.sel=i;RD.selCard=RD.hands[0][i];
  var ms=RD.table.filter(function(c){return redMatch(RD.selCard,c)});
  RD.log=ms.length?('用 '+cardName(RD.selCard)+' 吃哪一張？點桌上發亮的牌'):(''+cardName(RD.selCard)+' 吃不到任何牌，按「放到桌面」');
  renderRed();});
 bind('.pkTableCards .pcard',function(el){
  if(RD.turn!==0||RD.over||RD.busy||!RD.selCard)return;
  var t=RD.table[+el.dataset.t];
  if(!redMatch(RD.selCard,t)){msg('⚠️ 這兩張湊不起來：A~9 湊 10，10/J/Q/K 吃同點數');return}
  redCapture(0,RD.selCard,t);});
 var pl=$('rdPlace');if(pl)pl.onclick=function(){if(!RD.busy&&RD.selCard)redPlace(0,RD.selCard)};
 document.querySelectorAll('[data-rdeat]').forEach(function(el){el.onclick=function(){
  if(RD.turn!==0||RD.over||RD.busy||!RD.selCard)return;var t=RD.table[+el.dataset.rdeat];
  if(t&&redMatch(RD.selCard,t))redCapture(0,RD.selCard,t);}});
 redWatchdog();
 var ag=$('pkAgain');if(ag)ag.onclick=function(){mpAgain('red')};
 mpPublish('red');
}
function redWatchdog(){ /* 防卡住：玩家無合法動作時自動推進，永遠不等不可能的點擊 */
 if(!RD||RD.over||RD._wd||RD.drawPause||RD.busy)return;
 if(PKGUEST.active){ // 客端：手牌出完/翻牌吃不到，送意圖請主機自動推進
  if(RD.turn===0&&((RD.phase==='hand'&&!RD.hands[0].length)
    ||(RD.phase==='flip'&&RD.selCard&&!RD.table.some(function(c){return redMatch(RD.selCard,c)})))){
   RD._wd=1;mpGuestIntent({type:'redAuto'});
   later(function(){RD._wd=0},1500);}
  return}
 if(PKMP.guestSeat>0&&RD.turn===PKMP.guestSeat){ // 主機幫客端防卡
  var gp=PKMP.guestSeat;
  if((RD.phase==='hand'&&!RD.hands[gp].length)
    ||(RD.phase==='flip'&&RD.selCard&&!RD.table.some(function(c){return redMatch(RD.selCard,c)}))){
   RD._wd=1;later(function(){RD._wd=0;mpRedAuto(gp)},900);}
  return}
 if(RD.turn!==0)return;
 if(RD.phase==='hand'&&!RD.hands[0].length){
  RD._wd=1;RD.log=RD.stock.length?'你的手牌出完了，自動翻牌':'你的手牌出完了，換下一家';renderRed();
  later(function(){RD._wd=0;if(RD&&!RD.over&&RD.turn===0&&RD.phase==='hand'&&!RD.hands[0].length)redNextPhase(0)},700);return}
 if(RD.phase==='flip'&&RD.selCard&&!RD.table.some(function(c){return redMatch(RD.selCard,c)})){
  RD._wd=1;var c=RD.selCard;RD.log='翻出 '+cardName(c)+' 吃不到，自動放桌面';renderRed();
  later(function(){RD._wd=0;if(RD&&!RD.over&&RD.turn===0&&RD.selCard===c)redPlace(0,c)},700);return}
 /* flip 且無 selCard 是過渡狀態（吃/放後等下一階段），不可在此另排 endTurn，否則重複推進跳過玩家 */}
function redRemoveHand(p,c){var i=RD.hands[p].indexOf(c);if(i>=0)RD.hands[p].splice(i,1)}
function redCapture(p,card,target){
 if(PKGUEST.active&&p===0)return mpGuestIntent({type:'capture',cardId:card.id,targetId:target.id});
 if(!RD||RD.over||RD.busy||RD.turn!==p)return;
 RD.busy=true;
 RD.table.splice(RD.table.indexOf(target),1);
 if(RD.phase==='hand')redRemoveHand(p,card);
 RD.taken[p].push(card,target);
 RD.log=NAMES[p]+' 用 '+cardName(card)+' 吃了 '+cardName(target)+'（+'+(redScore(card)+redScore(target))+' 分）';
 RD.sel=-1;RD.selCard=null;renderRed();
 later(function(){redNextPhase(p)},650);
}
function redPlace(p,card){
 if(PKGUEST.active&&p===0&&card)return mpGuestIntent({type:'place',cardId:card.id});
 if(!RD||RD.over||RD.busy||RD.turn!==p||!card)return;
 RD.busy=true;
 if(RD.phase==='hand')redRemoveHand(p,card);
 RD.table.push(card);
 RD.log=NAMES[p]+' 把 '+cardName(card)+' 放到桌面';
 RD.sel=-1;RD.selCard=null;renderRed();
 later(function(){redNextPhase(p)},650);
}
function redNextPhase(p){
 if(!RD||RD.over||RD.turn!==p)return;
 RD.busy=false;
 if(RD.phase==='hand'){
  RD.phase='flip';
  if(RD.stock.length){
   var c=RD.stock.pop();RD.flipCard=c;RD.flipWho=p;RD.drawPause=true;
   RD.log=(p===0?'你抽到 ':'')+NAMES[p]+' 翻出一張牌';renderRed();
   later(function(){if(!RD||RD.over||RD.turn!==p)return;RD.drawPause=false;
    var ms=RD.table.filter(function(t){return redMatch(c,t)});
    if(mpIsHuman(p)&&ms.length){RD.selCard=c;RD.log=NAMES[p]+' 抽到 '+cardName(c)+'，點桌上要吃的牌，或按下面按鈕';renderRed();return}
    if(mpIsHuman(p)&&!ms.length){RD.selCard=c;RD.log=NAMES[p]+' 抽到 '+cardName(c)+'，吃不到，按「放到桌面」';renderRed();return}
    if(ms.length){ms.sort(function(a,b){return redScore(b)-redScore(a)});redCapture(p,c,ms[0]);return}
    RD.busy=true;RD.log=NAMES[p]+' 翻出 '+cardName(c)+'，吃不到放桌面';RD.table.push(c);renderRed();
    later(function(){redEndTurn(p)},700);
   },1150);return;
  }
  redEndTurn(p);return;
 }
 redEndTurn(p);
}
function redEndTurn(p){
 if(!RD||RD.over||RD.turn!==p)return;   /* 同一回合只能結束一次，不跳人 */
 RD.turnSeq++;RD.busy=false;
 RD.flipCard=null;RD.flipWho=null;RD.drawPause=false;RD.phase='hand';RD.sel=-1;RD.selCard=null;
 if(RD.hands.every(function(h){return h.length===0})&&RD.stock.length===0){redEnd();return}
 RD.turn=(p+1)%4;renderRed();           /* 嚴格 0→1→2→3→0，每人一手牌＋一翻牌 */
 if(!mpIsHuman(RD.turn))pkScheduleAI(function(){return RD&&!RD.over?RD.turn:null},function(){redAI()},750);
}
function redAI(){
 if(!RD||RD.over||mpIsHuman(RD.turn)||RD.busy)return;RD._wd=0;
 var p=RD.turn,hand=RD.hands[p];
 if(!hand.length){ /* 尾局手牌已空：有牌堆只翻牌，沒牌堆直接過，輪次照走不卡死 */
  if(RD.stock.length)redNextPhase(p);else redEndTurn(p);return}
 var best=null;
 hand.forEach(function(c){RD.table.forEach(function(t){
  if(redMatch(c,t)){var v=redScore(c)+redScore(t);if(!best||v>best.v)best={c:c,t:t,v:v}}})});
 if(best){redCapture(p,best.c,best.t);return}
 /* 吃不到：丟分數最低、又不容易被吃的牌 */
 var sorted=hand.slice().sort(function(a,b){return redScore(a)-redScore(b)});
 redPlace(p,sorted[0]);
}
function redEnd(){
 RD.over=true;
 var pts=[0,1,2,3].map(redPoints);
 pts.forEach(function(v,i){RD.scores[i]+=v-70});
 var rank=[0,1,2,3].sort(function(a,b){return pts[b]-pts[a]});
 var amtR=pkCap((pts[0]-70)*pkBet()/10,20);
 pkSettle('red-'+RD.roundId,amtR,'撿紅點 ('+pts[0]+'−70) 分 × 每分 '+(pkBet()/10)+'（下注 '+pkBet()+'，上限20倍）','🔴 撿紅點結算');
 if(PKMP.guestSeat>0)PKMP.guestSettle={key:'red-'+RD.roundId+'-guest',amt:pkCap((pts[PKMP.guestSeat]-70)*pkBet()/10,20),
  formula:'撿紅點 ('+pts[PKMP.guestSeat]+'−70) 分 × 每分 '+(pkBet()/10)+'（下注 '+pkBet()+'，上限20倍）',label:'🔴 撿紅點結算'};
 pkRecordAi('撿紅點',pts.map(function(v){return pkCap((v-70)*pkBet()/10,20)}),
  function(i){return pts[i]>70?true:pts[i]<70?false:null});
 RD.log='🏁 結算：'+rank.map(function(i){return NAMES[i]+' '+pts[i]+' 分（'+(pts[i]-70>=0?'+':'')+(pts[i]-70)+'）'}).join('、')
  +(pts[0]>70?'　🎉 你超過標準分 70，贏了！':pts[0]===70?'　剛好 70 分，平手':'　你低於標準分 70，這局輸了');
 renderRed();mpOnGameOver('red');
}

/* ================= 接龍 ================= */
var SL=null;
function startSol(){
 var d=shuffle(deck(false)),cols=[],i,j;
 for(i=0;i<7;i++){var col=[];for(j=0;j<=i;j++){var c=d.pop();c.face=(j===i);col.push(c)}cols.push(col)}
 SL={roundId:++pkRoundSeq,cols:cols,stock:d,waste:[],found:[[],[],[],[]],sel:null,undo:[],moves:0,time:0,over:false,drawN:1,startAt:Date.now(),settled:false};
 renderSol();
}
function solSnap(){SL.undo.push(JSON.stringify({cols:SL.cols,stock:SL.stock,waste:SL.waste,found:SL.found,moves:SL.moves}));
 if(SL.undo.length>80)SL.undo.shift()}
function solCanStack(c,top){return top&&top.face&&isRed(c)!==isRed(top)&&c.r===top.r-1}
function solCanFound(c){var f=SL.found[c.s];return f.length===c.r-1}
function renderSol(){
 var h='<div class="solTop">';
 h+='<div class="solSlot" id="solStock">'+(SL.stock.length?cardHTML({back:true},'pmid'):'<div class="pcard pempty pmid">↻</div>')+'<span>牌堆 '+SL.stock.length+'</span></div>';
 var w=SL.waste[SL.waste.length-1];
 h+='<div class="solSlot" data-src="waste">'+(w?cardHTML(w,'pmid'+(SL.sel&&SL.sel.src==='waste'?' psel':'')):'<div class="pcard pempty pmid"></div>')+'<span>翻牌</span></div>';
 h+='<div class="solSpacer"></div>';
 for(var s=0;s<4;s++){var f=SL.found[s],top=f[f.length-1];
  h+='<div class="solSlot" data-found="'+s+'">'+(top?cardHTML(top,'pmid'):'<div class="pcard pempty pmid '+(s===1||s===2?'pred':'pblack')+'"><div class="pcenter">'+SUITS[s]+'</div></div>')+'<span>'+SUITS[s]+' '+f.length+'/13</span></div>';}
 h+='</div>';
 h+='<div class="solCols">';
 SL.cols.forEach(function(col,ci){
  h+='<div class="solCol" data-col="'+ci+'">';
  if(!col.length)h+='<div class="pcard pempty psol"></div>';
  col.forEach(function(c,ri){
   var sel=SL.sel&&SL.sel.src==='col'&&SL.sel.col===ci&&ri>=SL.sel.row;
   h+='<div class="solCard" style="top:'+(ri*26)+'px" data-col="'+ci+'" data-row="'+ri+'">'
     +(c.face?cardHTML(c,'psol'+(sel?' psel':'')):cardHTML({back:true},'psol'))+'</div>';});
  h+='</div>';});
 h+='</div>';
 h+='<div class="pkLog">步數 '+SL.moves+(SL.over?'　🎉 全部疊完了，你贏了！':'　點牌選取，再點目的地；點兩下自動上花色堆')+'</div>';
 body(h);
 actions('<button class="btn" id="solAuto">⬆ 自動上堆</button><button class="btn ghost" id="solHint">💡 提示</button>'
  +'<button class="btn ghost" id="solUndo" '+(SL.undo.length?'':'disabled')+'>↩ 悔棋</button>'
  +'<button class="btn ghost" id="solDraw">翻 '+(SL.drawN===1?'1':'3')+' 張（切換）</button>');
 $('solStock').onclick=function(){
  solSnap();
  if(!SL.stock.length){SL.stock=SL.waste.reverse();SL.stock.forEach(function(c){c.face=false});SL.waste=[]}
  else for(var i=0;i<SL.drawN&&SL.stock.length;i++){var c=SL.stock.pop();c.face=true;SL.waste.push(c)}
  SL.moves++;SL.sel=null;renderSol();};
 bind('[data-src="waste"]',function(el,ev){if(ev)ev.stopPropagation();if(!solSuppressTap())solTap({src:'waste'})});
 bind('[data-found]',function(el,ev){if(ev)ev.stopPropagation();if(!solSuppressTap())solTap({src:'found',s:+el.dataset.found})});
 bind('.solCol',function(el){if(!solSuppressTap())solTap({src:'col',col:+el.dataset.col,row:null})});
 bind('.solCard',function(el,ev){if(ev)ev.stopPropagation();if(!solSuppressTap())solTap({src:'col',col:+el.dataset.col,row:+el.dataset.row})});
 solBindDrag();
 $('solAuto').onclick=function(){solSnap();var moved=0,again=true;
  while(again){again=false;
   var w2=SL.waste[SL.waste.length-1];
   if(w2&&solCanFound(w2)){SL.found[w2.s].push(SL.waste.pop());moved++;again=true;continue}
   for(var ci=0;ci<7;ci++){var col=SL.cols[ci],top=col[col.length-1];
    if(top&&top.face&&solCanFound(top)){SL.found[top.s].push(col.pop());solFlip(ci);moved++;again=true;break}}}
  if(!moved){SL.undo.pop();msg('沒有可以上花色堆的牌')}
  else SL.moves+=moved;
  SL.sel=null;solCheckWin();renderSol();};
 $('solHint').onclick=function(){msg('💡 '+solHint())};
 $('solUndo').onclick=function(){if(!SL.undo.length)return;var s=JSON.parse(SL.undo.pop());
  SL.cols=s.cols;SL.stock=s.stock;SL.waste=s.waste;SL.found=s.found;SL.moves=s.moves;SL.sel=null;SL.over=false;renderSol();};
 $('solDraw').onclick=function(){SL.drawN=SL.drawN===1?3:1;msg('改為一次翻 '+SL.drawN+' 張');renderSol()};
}
function solFlip(ci){var col=SL.cols[ci],top=col[col.length-1];if(top&&!top.face)top.face=true}
function solSelCards(){
 if(!SL.sel)return null;
 if(SL.sel.src==='waste'){var w=SL.waste[SL.waste.length-1];return w?[w]:null}
 if(SL.sel.src==='col')return SL.cols[SL.sel.col].slice(SL.sel.row);
 return null;
}

var solDragSuppressUntil=0;
function solSuppressTap(){return Date.now()<solDragSuppressUntil}
function solShakeEl(el){if(!el)return;el.classList.remove('solShake');void el.offsetWidth;el.classList.add('solShake');
 setTimeout(function(){el.classList.remove('solShake')},450)}
function solValidSel(sel){
 if(!sel)return null;
 if(sel.src==='waste'){var w=SL.waste[SL.waste.length-1];return w?[w]:null}
 if(sel.src==='col'){var col=SL.cols[sel.col];if(!col[sel.row]||!col[sel.row].face)return null;
  for(var i=sel.row;i<col.length-1;i++)if(!solCanStack(col[i+1],col[i]))return null;
  return col.slice(sel.row)}
 return null}
/* 把 SL.sel 移到 target；成功 true，失敗搖晃+訊息、保留選取 */
function solMoveTo(target,destEl){
 var moving=solSelCards();if(!moving)return false;
 if(target.src==='found'){
  if(moving.length===1&&moving[0].s===target.s&&solCanFound(moving[0])){
   solSnap();SL.found[target.s].push(moving[0]);
   if(SL.sel.src==='waste')SL.waste.pop();else{SL.cols[SL.sel.col].pop();solFlip(SL.sel.col)}
   SL.moves++;SL.sel=null;solCheckWin();renderSol();return true}
  msg('⚠️ 花色堆要從 A 開始同花色依序疊');solShakeEl(destEl);return false}
 if(target.src==='col'){
  if(SL.sel.src==='col'&&SL.sel.col===target.col)return false;
  var dest=SL.cols[target.col],top=dest[dest.length-1];
  var okDest=top?solCanStack(moving[0],top):moving[0].r===13;
  if(okDest){
   solSnap();
   if(SL.sel.src==='waste')SL.waste.pop();else{SL.cols[SL.sel.col].splice(SL.sel.row);solFlip(SL.sel.col)}
   moving.forEach(function(c){dest.push(c)});
   SL.moves++;SL.sel=null;solCheckWin();renderSol();return true}
  msg(top?'⚠️ 要疊在比它大 1 點、顏色相反的牌下面':'⚠️ 空欄只能放 K');
  solShakeEl(destEl);return false}
 return false}
/* 拖曳：pointer 事件（觸控+滑鼠），拖翻牌/整疊到欄位或花色堆 */
function solBindDrag(){
 var starts=[];
 var wasteEl=document.querySelector('[data-src="waste"]');
 if(wasteEl&&SL.waste.length)starts.push({el:wasteEl,sel:{src:'waste'}});
 document.querySelectorAll('.solCard').forEach(function(el){
  var sel={src:'col',col:+el.dataset.col,row:+el.dataset.row};
  if(solValidSel(sel))starts.push({el:el,sel:sel})});
 starts.forEach(function(st){
  st.el.addEventListener('pointerdown',function(ev){
   if(SL.over||ev.button>0)return;
   var cards=solValidSel(st.sel);if(!cards)return;
   var sx=ev.clientX,sy=ev.clientY,dragging=false,ghost=null,pid=ev.pointerId;
   function makeGhost(){
    ghost=document.createElement('div');ghost.className='solGhost';
    var r=st.el.getBoundingClientRect();
    ghost.style.left=r.left+'px';ghost.style.top=r.top+'px';ghost.style.width=r.width+'px';
    ghost.innerHTML=cards.map(function(c,i){
     return '<div class="solGhostCard" style="top:'+(i*26)+'px">'+cardHTML(c,'psol psel')+'</div>'}).join('');
    document.body.appendChild(ghost);return r}
   var startRect=null;
   function onMove(e2){
    if(e2.pointerId!==pid)return;
    if(!dragging){
     if(Math.hypot(e2.clientX-sx,e2.clientY-sy)<9)return;
     dragging=true;startRect=makeGhost();SL.sel=st.sel}
    ghost.style.transform='translate('+(e2.clientX-sx)+'px,'+(e2.clientY-sy)+'px) scale(1.05)';
    e2.preventDefault()}
   function onUp(e2){
    if(e2.pointerId!==pid)return;
    document.removeEventListener('pointermove',onMove);
    document.removeEventListener('pointerup',onUp);
    document.removeEventListener('pointercancel',onUp);
    if(!dragging)return;
    solDragSuppressUntil=Date.now()+350;
    ghost.style.display='none';
    var hit=document.elementFromPoint(e2.clientX,e2.clientY);
    var target=null,destEl=null;
    if(hit){
     var f=hit.closest?hit.closest('[data-found]'):null;
     var colEl=hit.closest?hit.closest('.solCol'):null;
     if(f){target={src:'found',s:+f.dataset.found};destEl=f}
     else if(colEl){target={src:'col',col:+colEl.dataset.col,row:null};destEl=colEl}}
    ghost.remove();
    if(target&&solMoveTo(target,destEl))return;
    /* 放錯位置：搖晃原牌、保留選取可再點目的地 */
    SL.sel=st.sel;renderSol();
    var back=st.sel.src==='waste'?document.querySelector('[data-src="waste"]')
     :document.querySelector('.solCard[data-col="'+st.sel.col+'"][data-row="'+st.sel.row+'"]');
    solShakeEl(back);
    if(target)msg('⚠️ 不能放在那裡，牌已選取，點正確目的地或再拖一次')}
   document.addEventListener('pointermove',onMove,{passive:false});
   document.addEventListener('pointerup',onUp);
   document.addEventListener('pointercancel',onUp);
  })});
}
function solTap(target){
 if(SL.over)return;
 /* 點兩下同一張：自動上花色堆 */
 var now=Date.now();
 if(SL.lastTap&&now-SL.lastTap<350&&JSON.stringify(SL.lastTarget)===JSON.stringify(target)){
  var cards=solSelCards();
  if(cards&&cards.length===1&&solCanFound(cards[0])){
   solSnap();SL.found[cards[0].s].push(cards[0]);
   if(SL.sel.src==='waste')SL.waste.pop();else{SL.cols[SL.sel.col].pop();solFlip(SL.sel.col)}
   SL.moves++;SL.sel=null;solCheckWin();renderSol();return}
 }
 SL.lastTap=now;SL.lastTarget=target;
 if(!SL.sel){
  if(target.src==='waste'){if(SL.waste.length)SL.sel={src:'waste'}}
  else if(target.src==='col'){
   var col=SL.cols[target.col];
   var row=(target.row===null||target.row===undefined)?col.length-1:target.row;
   if(col[row]&&col[row].face){
    var ok=true;for(var i=row;i<col.length-1;i++)if(!solCanStack(col[i+1],col[i]))ok=false;
    if(ok)SL.sel={src:'col',col:target.col,row:row};
    else msg('⚠️ 這一疊順序不對，不能整疊搬');}
  }
  renderSol();return;
 }
 /* 已選牌，點目的地 */
 var moving=solSelCards();if(!moving){SL.sel=null;renderSol();return}
 if(target.src==='waste'){SL.sel=null;renderSol();return}
 if(target.src==='col'&&SL.sel.src==='col'&&SL.sel.col===target.col){SL.sel=null;renderSol();return}
 var destEl=target.src==='found'?document.querySelector('[data-found="'+target.s+'"]')
  :document.querySelector('.solCol[data-col="'+target.col+'"]');
 solMoveTo(target,destEl);
}
function solHint(){
 var w=SL.waste[SL.waste.length-1];
 if(w&&solCanFound(w))return cardName(w)+' 可以上花色堆';
 for(var ci=0;ci<7;ci++){var col=SL.cols[ci],top=col[col.length-1];
  if(top&&top.face&&solCanFound(top))return cardName(top)+' 可以上花色堆';}
 for(var a=0;a<7;a++)for(var b=0;b<7;b++){if(a===b)continue;
  var ca=SL.cols[a],cb=SL.cols[b];if(!ca.length)continue;
  for(var r=0;r<ca.length;r++){if(!ca[r].face)continue;
   var ok=true;for(var i=r;i<ca.length-1;i++)if(!solCanStack(ca[i+1],ca[i]))ok=false;
   if(!ok)continue;
   var t=cb[cb.length-1];
   if(t&&solCanStack(ca[r],t)&&!(r===0&&ca[r].r===13))return '把 '+cardName(ca[r])+' 移到 '+cardName(t)+' 下面';
   if(!t&&ca[r].r===13&&r>0)return '把 '+cardName(ca[r])+' 移到空欄';}}
 if(w)for(var b2=0;b2<7;b2++){var t2=SL.cols[b2][SL.cols[b2].length-1];
  if(t2&&solCanStack(w,t2))return '翻牌 '+cardName(w)+' 可疊到 '+cardName(t2)+' 下面';}
 if(SL.stock.length)return '翻牌堆看看下一張';
 return '好像沒步了，試試悔棋或重新開始';
}
function solCheckWin(){if(SL.found.every(function(f){return f.length===13})){SL.over=true;
 if(!SL.settled){SL.settled=true;var B=pkBet(),mins=(Date.now()-SL.startAt)/60000;
  var bonus=mins<5?B:0;
  pkSettle('sol-'+SL.roundId,2*B+bonus,
   '接龍完成 +2倍 '+(2*B)+(bonus?'・5分鐘內完成再 +1倍 '+B:'・用時 '+Math.ceil(mins)+' 分鐘無時間獎金')
   +'（下注 '+B+'）','🃏 接龍結算');}}}

/* ================= 抽鬼牌 ================= */
var OM=null;
function omDiscardPairs(hand){
 var byR={},out=[];
 hand.forEach(function(c){var k=c.joker?'J':c.r;(byR[k]=byR[k]||[]).push(c)});
 Object.keys(byR).forEach(function(k){var g=byR[k];
  var keep=g.length%2;for(var i=0;i<keep;i++)out.push(g[g.length-1-i]);});
 return shuffle(out);
}
function startOldMaid(){
 if(PKMP.queue&&PKMP.queue.game==='oldmaid'&&!PKGUEST.active)mpSeatGuest('oldmaid');pkSetNames(4);
 var d=shuffle(deck(true)),hands=[[],[],[],[]];
 d.forEach(function(c,i){hands[i%4].push(c)});
 hands=hands.map(omDiscardPairs);
 OM={roundId:++pkRoundSeq,hands:hands,turn:0,out:hands.map(function(h,i){return h.length?null:i}).filter(function(v){return v!==null}),over:false,log:'對子已自動丟掉。輪到你：點下一家（AI 阿明）的牌背抽一張！',lastDraw:null};
 renderOldMaid();omMaybeAI();
}
function omNextAlive(p){for(var i=1;i<=4;i++){var n=(p+i)%4;if(OM.hands[n].length)return n}return -1}
function omAlive(){return[0,1,2,3].filter(function(i){return OM.hands[i].length})}
function renderOldMaid(){
 if(window.__turnCue)window.__turnCue('pkTable',OM.turn===0&&!OM.over,'oldmaid');
 var target=omNextAlive(OM.turn);
 var h='<div class="pkOpps">';
 [1,2,3].forEach(function(i){
  h+='<div class="pkOpp'+(OM.turn===i&&!OM.over?' pkTurn':'')+'">'+pkAva(i)+'<b>'+NAMES[i]+'</b><span>'
   +(OM.hands[i].length?('剩 '+OM.hands[i].length+' 張'):'✅ 已出局')+'</span></div>';});
 h+='</div>';
 h+='<div class="pkCenter"><div class="pkLog">'+esc(OM.log)+'</div>';
 if(!OM.over&&OM.turn===0&&target>0){
  h+='<div class="pkLog">👇 點一張抽（'+NAMES[target]+' 的牌）</div><div class="pkFan">'
   +OM.hands[target].map(function(c,i){return cardHTML({back:true},'pfan pcan','data-i="'+i+'"')}).join('')+'</div>';
 }else if(!OM.over){
  h+='<div class="pkFan">'+backsHTML(OM.hands[OM.turn].length,'pfan')+'</div>';
 }
 h+='</div>';
 h+='<div class="pkHandLabel">你的牌（'+OM.hands[0].length+' 張）'+(OM.hands[0].some(function(c){return c.joker})?'　😱 鬼牌在你手上，快被抽走吧！':'')+'</div>';
 h+='<div class="pkHand">'+OM.hands[0].map(function(c){return cardHTML(c,'phand')}).join('')+'</div>';
 body(h);
 actions(OM.over?'<button class="btn primary" id="pkAgain">🔄 再來一局</button>'
  :'<div class="pkWait">'+(OM.turn===0?'輪到你抽牌':'等待 '+NAMES[OM.turn]+' 抽牌…')+'</div>');
 bind('.pkFan .pcard',function(el){
  if(OM.turn!==0||OM.over)return;
  omDraw(0,target,+el.dataset.i);});
 var ag=$('pkAgain');if(ag)ag.onclick=function(){mpAgain('oldmaid')};
 mpPublish('oldmaid');
}
function omDraw(p,from,idx){
 if(PKGUEST.active&&p===0)return mpGuestIntent({type:'draw',idx:idx});
 if(!OM||OM.over||OM.turn!==p)return;
 var card=OM.hands[from].splice(idx,1)[0];
 var before=OM.hands[p].length;
 OM.hands[p].push(card);
 OM.hands[p]=omDiscardPairs(OM.hands[p]);
 var paired=OM.hands[p].length<before+1;
 OM.log=NAMES[p]+' 從 '+NAMES[from]+' 抽了 '+(p===0?cardName(card):'一張牌')
  +(paired?'，湊成對丟掉！':'')
  +(OM.hands[from].length===0?'　'+NAMES[from]+' 手牌抽完，安全出局！':'')
  +(OM.hands[p].length===0?'　'+NAMES[p]+' 也出局了！':'');
 [from,p].forEach(function(q){if(OM.hands[q].length===0&&!OM.out.includes(q))OM.out.push(q)});
 var alive=omAlive();
 if(alive.length<=1){
  OM.over=true;
  var loser=alive[0];
  OM.log='🏁 結束！'+(loser===0?'😱 鬼牌在你手上，你輸了！':'🎉 '+NAMES[loser]+' 拿到鬼牌，你贏了！');
  var B=pkBet(),amtO,whyO;
  if(loser===0){amtO=-2*B;whyO='剩鬼牌 −2倍'}
  else if(OM.out[0]===0){amtO=2*B;whyO='第一個出局 +2倍'}
  else{amtO=B;whyO='安全出局 +1倍'}
  pkSettle('oldmaid-'+OM.roundId,amtO,'抽鬼牌 '+whyO+'（下注 '+B+'）','👻 抽鬼牌結算');
  if(PKMP.guestSeat>0){var gg=PKMP.guestSeat,gAmt,gWhy;
   if(loser===gg){gAmt=-2*B;gWhy='剩鬼牌 −2倍'}else if(OM.out[0]===gg){gAmt=2*B;gWhy='第一個出局 +2倍'}else{gAmt=B;gWhy='安全出局 +1倍'}
   PKMP.guestSettle={key:'oldmaid-'+OM.roundId+'-guest',amt:gAmt,formula:'抽鬼牌 '+gWhy+'（下注 '+B+'）',label:'👻 抽鬼牌結算'}}
  pkRecordAi('抽鬼牌',[0,1,2,3].map(function(i){return i===loser?-2*B:OM.out[0]===i?2*B:B}),
   function(i){return i!==loser});
  renderOldMaid();mpOnGameOver('oldmaid');return;
 }
 OM.turn=omNextAlive(p);
 renderOldMaid();omMaybeAI();
}
function omMaybeAI(){
 if(!OM||OM.over||mpIsHuman(OM.turn))return;
 pkScheduleAI(function(){return OM&&!OM.over?OM.turn:null},function(p){
  var from=omNextAlive(p);
  omDraw(p,from,Math.floor(Math.random()*OM.hands[from].length));
 },900);
}

/* ================= 排七（由 7 開始打） ================= */
var SV=null;
function sevenPlayable(c,board){
 var row=board[c.s];
 if(!row)return c.r===7;
 return c.r===row.lo-1||c.r===row.hi+1;
}
function startSeven(){
 if(PKMP.queue&&PKMP.queue.game==='seven'&&!PKGUEST.active)mpSeatGuest('seven');pkSetNames(4);
 var d=shuffle(deck(false)),hands=[[],[],[],[]];
 d.forEach(function(c,i){hands[i%4].push(c)});
 hands.forEach(function(h){h.sort(function(a,b){return a.s-b.s||a.r-b.r})});
 var first=hands.findIndex(function(h){return h.some(function(c){return c.s===0&&c.r===7})});
 SV={roundId:++pkRoundSeq,hands:hands,board:[null,null,null,null],
  covered:[0,0,0,0],turn:first,over:false,started:false,sel:-1,
  log:'♠7 在 '+NAMES[first]+' 手上，由他先出 ♠7！'};
 renderSeven();sevenMaybeAI();
}
function sevenMoves(p){return SV.hands[p].filter(function(c){
 return SV.started?sevenPlayable(c,SV.board):(c.s===0&&c.r===7)})}
function sevenPlay(p,card){
 if(PKGUEST.active&&p===0)return mpGuestIntent({type:'play',cardId:card.id});
 if(!SV||SV.over||SV.turn!==p)return;
 var i=SV.hands[p].indexOf(card);if(i<0)return;
 SV.hands[p].splice(i,1);
 var row=SV.board[card.s];
 if(!row)SV.board[card.s]={lo:7,hi:7};
 else if(card.r<row.lo)row.lo=card.r;else row.hi=card.r;
 SV.started=true;
 SV.log=NAMES[p]+' 出了 '+cardName(card);
 sevenAfter(p);
}
function sevenCover(p,card){
 if(PKGUEST.active&&p===0)return mpGuestIntent({type:'play',cardId:card.id});
 if(!SV||SV.over||SV.turn!==p)return;
 var i=SV.hands[p].indexOf(card);if(i<0)return;
 SV.hands[p].splice(i,1);SV.covered[p]++;
 SV.log=NAMES[p]+' 沒牌可出，蓋了一張（已蓋 '+SV.covered[p]+' 張）';
 sevenAfter(p);
}
function sevenAfter(p){SV.sel=-1;
 if(SV.hands[p].length===0){sevenEnd(p);return}
 SV.turn=(p+1)%4;
 renderSeven();sevenMaybeAI();
}
function sevenEnd(winner){
 SV.over=true;
 var B=pkBet(),amt,why;
 if(winner===0){amt=2*B;why='你第一個出完 +2倍'}
 else{
  var pen=SV.hands[0].length+SV.covered[0]*2;
  amt=-Math.min(2*B,Math.round(pen*B/10));
  why=NAMES[winner]+' 先出完，你剩 '+SV.hands[0].length+' 張＋蓋 '+SV.covered[0]+' 張，扣 '+pen+' 分（每分=下注/10）';
 }
 pkRecordAi('排七',[0,1,2,3].map(function(i){return i===winner?2*B:
   -Math.min(2*B,Math.round((SV.hands[i].length+SV.covered[i]*2)*B/10))}),
  function(i){return i===winner});
 SV.log='🏁 '+NAMES[winner]+' 第一個出完，獲勝！'+why;
 pkSettle('seven-'+SV.roundId,amt,'排七 '+why+'（下注 '+B+'）','7️⃣ 排七結算');
 if(PKMP.guestSeat>0){var g7=PKMP.guestSeat,gAmt7,gWhy7;
  if(winner===g7){gAmt7=2*B;gWhy7='你第一個出完 +2倍'}
  else{var pen7=SV.hands[g7].length+SV.covered[g7]*2;gAmt7=-Math.min(2*B,Math.round(pen7*B/10));
   gWhy7=NAMES[winner]+' 先出完，你剩 '+SV.hands[g7].length+' 張＋蓋 '+SV.covered[g7]+' 張，扣 '+pen7+' 分'}
  PKMP.guestSettle={key:'seven-'+SV.roundId+'-guest',amt:gAmt7,formula:'排七 '+gWhy7+'（下注 '+B+'）',label:'7️⃣ 排七結算'}}
 renderSeven();mpOnGameOver('seven');
}
function sevenMaybeAI(){
 if(!SV||SV.over||mpIsHuman(SV.turn))return;
 pkScheduleAI(function(){return SV&&!SV.over?SV.turn:null},function(p){
  var moves=sevenMoves(p);
  if(moves.length){
   /* AI：優先出 7 開新列，其次出離 7 近的，偶爾留牌卡人 */
   moves.sort(function(a,b){
    var sa=(a.r===7?0:1)+Math.abs(a.r-7)*0.1+Math.random()*0.6;
    var sb=(b.r===7?0:1)+Math.abs(b.r-7)*0.1+Math.random()*0.6;
    return sa-sb});
   sevenPlay(p,moves[0]);
  }else{
   var hand=SV.hands[p].slice().sort(function(a,b){
    return Math.abs(b.r-7)-Math.abs(a.r-7)});
   sevenCover(p,hand[0]);
  }
 },800);
}
function renderSeven(){
 var h='<div class="pkOpps">';
 [1,2,3].forEach(function(i){
  h+='<div class="pkOpp'+(SV.turn===i&&!SV.over?' pkTurn':'')+'">'+pkAva(i)+'<b>'+NAMES[i]+'</b><span>剩 '
   +SV.hands[i].length+' 張・蓋 '+SV.covered[i]+'</span></div>';});
 h+='</div><div class="sevenBoard">';
 for(var s=0;s<4;s++){
  h+='<div class="sevenRow"><span class="sevenSuit '+(s===1||s===2?'pred':'pblack')+'">'+SUITS[s]+'</span>';
  for(var r=1;r<=13;r++){
   var row=SV.board[s],on=row&&r>=row.lo&&r<=row.hi;
   var next=row&&(r===row.lo-1||r===row.hi+1);
   h+='<div class="sevenCell'+(on?' on':'')+(r===7?' sevenMid':'')+(next?' next':'')+'">'
    +(on?RANKS[r-1]:(r===7?'7':''))+'</div>';
  }
  h+='</div>';
 }
 h+='</div><div class="pkLog">'+esc(SV.log)+'</div>';
 var myTurn=SV.turn===0&&!SV.over;
 if(window.__turnCue)window.__turnCue('pkTable',myTurn,'seven');
 var moves=myTurn?sevenMoves(0):[];
 var mustCover=myTurn&&moves.length===0;
 var selCard=(myTurn&&SV.sel>=0)?SV.hands[0][SV.sel]:null;
 h+='<div class="pkHandLabel">你的牌（'+SV.hands[0].length+' 張・蓋 '+SV.covered[0]+'）'
  +(myTurn?(selCard?'　✅ 已選 '+cardName(selCard)+'，再點它一次或按下面按鈕'+(mustCover?'蓋掉':'出牌')
    :(mustCover?'　⚠️ 沒牌可出，點一張凸起來再蓋掉':'　👆 凸起發亮的牌可以出，點它選牌')):'')+'</div>';
 h+='<div class="pkHand sevenHand">'+SV.hands[0].map(function(c,i){
  var can=moves.indexOf(c)>=0;
  return cardHTML(c,'phand'+(can?' pcan':(mustCover?' sevenCoverable':''))
   +(myTurn&&SV.sel===i?' psel':''),'data-i="'+i+'"');
 }).join('')+'</div>';
 body(h);
 actions(SV.over?'<button class="btn primary" id="pkAgain">🔄 再來一局</button>'
  :(selCard?'<button class="btn primary" id="sevenGo">'+(mustCover?'🂠 蓋這張 ':'✅ 出這張 ')+cardName(selCard)+'</button>'
     +'<button class="btn" id="sevenCancel">取消選牌</button>'
    :'<div class="pkWait">'+(myTurn?(mustCover?'沒牌可出，蓋一張':'輪到你出牌'):'等待 '+NAMES[SV.turn]+' 出牌…')+'</div>'));
 bind('.sevenHand .pcard',function(el){
  if(SV.turn!==0||SV.over)return;
  var i=+el.dataset.i,c=SV.hands[0][i];if(!c)return;
  var mv=sevenMoves(0);
  if(mv.length&&mv.indexOf(c)<0){
   msg('⚠️ 這張還不能出，要接在同花色 7 的兩邊');solShakeEl(el);return}
  if(SV.sel===i){SV.sel=-1;if(mv.length)sevenPlay(0,c);else sevenCover(0,c)}
  else{SV.sel=i;renderSeven()}
 });
 var sg=$('sevenGo');if(sg)sg.onclick=function(){
  if(SV.turn!==0||SV.over||SV.sel<0)return;
  var c=SV.hands[0][SV.sel];SV.sel=-1;
  if(sevenMoves(0).length)sevenPlay(0,c);else sevenCover(0,c)};
 var sc=$('sevenCancel');if(sc)sc.onclick=function(){SV.sel=-1;renderSeven()};
 var ag=$('pkAgain');if(ag)ag.onclick=function(){mpAgain('seven')};
 mpPublish('seven');
}
function simSeven(){
 var d=shuffle(deck(false)),hands=[[],[],[],[]];
 d.forEach(function(c,i){hands[i%4].push(c)});
 var board=[null,null,null,null],started=false;
 var turn=hands.findIndex(function(h){return h.some(function(c){return c.s===0&&c.r===7})});
 var guard=0,covered=[0,0,0,0];
 while(guard++<500){
  var mv=hands[turn].filter(function(c){return started?sevenPlayable(c,board):(c.s===0&&c.r===7)});
  if(mv.length){var c=mv[0];hands[turn].splice(hands[turn].indexOf(c),1);
   if(!board[c.s])board[c.s]={lo:7,hi:7};
   else if(c.r<board[c.s].lo)board[c.s].lo=c.r;else board[c.s].hi=c.r;
   started=true;
  }else{hands[turn].pop();covered[turn]++}
  if(hands[turn].length===0)return{ok:true,winner:turn,turns:guard,covered:covered};
  turn=(turn+1)%4;
 }
 return{ok:false,why:'guard'};
}

/* ================= 德州撲克 ================= */
function eval5(cs){
 var vs=cs.map(function(c){return c.r===1?14:c.r}).sort(function(a,b){return b-a});
 var flush=cs.every(function(c){return c.s===cs[0].s});
 var cnt={};vs.forEach(function(v){cnt[v]=(cnt[v]||0)+1});
 var groups=Object.keys(cnt).map(function(v){return{v:+v,c:cnt[v]}})
  .sort(function(a,b){return b.c-a.c||b.v-a.v});
 var uniq=Object.keys(cnt).length;
 var straightTop=0;
 if(uniq===5){if(vs[0]-vs[4]===4)straightTop=vs[0];
  else if(vs.join()=== '14,5,4,3,2')straightTop=5;}
 var cat,name;
 if(straightTop&&flush){cat=8;name=straightTop===14?'皇家同花順':'同花順'}
 else if(groups[0].c===4){cat=7;name='鐵支'}
 else if(groups[0].c===3&&groups[1].c===2){cat=6;name='葫蘆'}
 else if(flush){cat=5;name='同花'}
 else if(straightTop){cat=4;name='順子'}
 else if(groups[0].c===3){cat=3;name='三條'}
 else if(groups[0].c===2&&groups[1].c===2){cat=2;name='兩對'}
 else if(groups[0].c===2){cat=1;name='一對'}
 else{cat=0;name='高牌'}
 var tie=straightTop?[straightTop]:groups.map(function(g){return g.v});
 return{cat:cat,name:name,score:cat*100000000+tie.reduce(function(s,v,i){return s+v*Math.pow(15,5-i)},0)};
}
function eval7(cs){
 var best=null;
 for(var a=0;a<cs.length;a++)for(var b=a+1;b<cs.length;b++){
  var five=cs.filter(function(_,i){return i!==a&&i!==b});
  if(five.length!==5)continue;
  var e=eval5(five);if(!best||e.score>best.score)best=e;}
 return best||eval5(cs.slice(0,5));
}
function holeStrength(cards,board){
 if(board.length>=3)return Math.min(1,eval7(cards.concat(board)).cat/8+0.15);
 var v=cards.map(function(c){return c.r===1?14:c.r});
 var pair=v[0]===v[1],hi=Math.max(v[0],v[1]),suited=cards[0].s===cards[1].s;
 var s=(hi-2)/12*0.45+(pair?0.35+(hi-2)/12*0.2:0)+(suited?0.06:0)
  +(Math.abs(v[0]-v[1])===1?0.04:0);
 return Math.min(1,s);
}
var TX=null,txSession=null;
/* v2.7.8 德州籌碼防遺失：桌上籌碼隨時存檔（依名字），更新/關閉/當機後下次開自動退回錢包 */
function txNormName(n){return String(n||'').trim().toLowerCase()||'玩家1'}
function txSaveKey(name){return 'casinoTexasSessionV1:'+txNormName(name)}
function txWalletName(){return (window.__wallet&&window.__wallet.name)||''}
function txSaveSession(){
 if(!txSession||!TX||!TX.players||!TX.players[0])return;
 var me=TX.players[0];
 try{localStorage.setItem(txSaveKey(txWalletName()),JSON.stringify({
  name:txWalletName(),buyin:txSession.buyin,tier:txSession.tier,
  chips:me.chips,bet:me.bet||0,total:me.total||0,folded:!!me.folded,
  stage:TX.stage,over:!!TX.over,ts:Date.now()}))}catch(e){}
}
function txSavePending(buyin,tier){ /* 買入扣款後、牌桌建好前先存，免得這瞬間更新又不見 */
 try{localStorage.setItem(txSaveKey(txWalletName()),JSON.stringify({
  name:txWalletName(),buyin:buyin,tier:tier,chips:buyin,bet:0,total:0,
  folded:false,stage:'idle',over:false,ts:Date.now()}))}catch(e){}
}
function txClearSaved(){
 try{localStorage.removeItem(txSaveKey(txWalletName()))}catch(e){}
}
function txRecoverSaved(){
 if(txSession||!window.__walletCredit||!window.__wallet)return;
 var raw=null;
 try{raw=localStorage.getItem(txSaveKey(txWalletName()))}catch(e){}
 if(!raw)return;
 var sv=null;try{sv=JSON.parse(raw)}catch(e){}
 txClearSaved(); /* 先清再退，防重開重複退 */
 if(!sv||typeof sv.chips!=='number')return;
 var back=sv.chips+((!sv.folded&&!sv.over&&sv.stage&&sv.stage!=='idle')?(sv.total||0):0);
 back=Math.max(0,Math.round(back));
 var net=back-(sv.buyin||0);var _a2=txRateAdjust(back,net);back=_a2[0];net=_a2[1];
 window.__walletCredit(back,'德州未結算籌碼退回 '+txFmt(back)+'（買入 '+txFmt(sv.buyin||0)+'，淨 '+(net>=0?'+':'−')+Math.abs(net)+'）','♠️ 德州撲克結算');
 if(window.__recordStat)window.__recordStat('德州撲克',net);
}
if(typeof window!=='undefined'){
 setTimeout(txRecoverSaved,4200);
 setInterval(txRecoverSaved,3000); /* 換到該名字時也退得回來 */
 window.addEventListener('pagehide',txSaveSession);
 document.addEventListener('visibilitychange',function(){
  if(document.visibilityState==='hidden')txSaveSession()});
}
function txTier(){var b=txSession?txSession.tier:((window.__wallet&&window.__wallet.buyin)||5000);return [5000,20000,50000].includes(b)?b:5000}
function txBlind(){return txTier()/100} /* 大盲：5000→50、20000→200、50000→500 */
function txRateAdjust(back,net){ /* v2.9.33 德州倍率：贏錢照倍率，退回籌碼跟著加減 */
 var rate=window.__payoutRateFor?window.__payoutRateFor('德州撲克'):1;
 if(net>0&&rate!==1){var adj=Math.round(net*rate)-net;back+=adj;net+=adj}
 return [back,net]}
function txFmt(n){return Math.round(n).toLocaleString('en-US')}
function txCashOut(){ /* 離桌：剩餘籌碼退回錢包，只退一次 */
 if(!txSession)return;
 var back=TX&&TX.players?TX.players[0].chips+((TX.stage&&TX.stage!=='idle'&&!TX.over)?TX.players[0].bet:0):0;
 var net=back-txSession.buyin;var _a3=txRateAdjust(back,net);back=_a3[0];net=_a3[1];
 txSession=null;
 if(window.__walletCredit)window.__walletCredit(back,
  '德州離桌退回籌碼 '+txFmt(back)+'（買入 '+txFmt(back-net)+'，淨 '+(net>=0?'+':'−')+Math.abs(net)+'）','♠️ 德州撲克結算');
 if(window.__recordStat)window.__recordStat('德州撲克',net); // v2.5.8 明細：記淨輸贏不是退回額
 txClearSaved();
 if(TX&&TX.players)pkRecordAi('德州撲克',TX.players.map(function(pl){return pl.chips-txTier()}),null);
}
function startTexas(){
 if(PKMP.queue&&PKMP.queue.game==='texas'&&!PKGUEST.active)mpSeatGuest('texas');pkSetNames(8);
 var buyin=txTier();
 if(window.__walletDebit&&!window.__walletDebit(buyin)){
  if(window.__walletRefill)window.__walletRefill();
  if(window.__walletDebit)window.__walletDebit(buyin);
 }
 txSession={buyin:buyin,tier:buyin};txSavePending(buyin,buyin);
 TX={sessionSeq:(TX&&TX.sessionSeq||0)+1,players:[0,1,2,3,4,5,6,7].map(function(i){return{
   chips:buyin,cards:[],bet:0,total:0,folded:false,allin:false,acted:false}}),
  dealer:Math.floor(Math.random()*8),board:[],deck:[],stage:'idle',pot:0,curBet:0,minRaise:txBlind(),
  turn:-1,log:'買入 '+txFmt(buyin)+' 籌碼。按「開始這一局」發牌（盲注 '+(txBlind()/2)+'/'+txBlind()+'）',over:false,showdown:false,winnerText:''};
 renderTexas();
}
function txRebuy(){
 var buyin=txTier(); /* 再買入同檔金額，盲注不跟著總買入變大 */
 if(window.__walletDebit&&!window.__walletDebit(buyin)){
  if(window.__walletRefill)window.__walletRefill();
  if(window.__walletDebit)window.__walletDebit(buyin);}
 if(txSession)txSession.buyin+=buyin;
 TX.players[0].chips+=buyin;txSaveSession();
 TX.log='從錢包再買入 '+txFmt(buyin)+' 籌碼';
 renderTexas();
}
function txAlive(){return TX.players.map(function(p,i){return i}).filter(function(i){return !TX.players[i].folded})}
function txCanAct(){return txAlive().filter(function(i){return !TX.players[i].allin&&TX.players[i].chips>0})}
function txPost(i,amt){
 var p=TX.players[i],pay=Math.min(amt,p.chips);
 p.chips-=pay;p.bet+=pay;p.total+=pay;TX.pot+=pay;
 if(p.chips===0)p.allin=true;
 return pay;
}

/* v2.7.7 德州人來來去去：一局結束隨機1~3位AI離桌、新AI從50位補進來坐滿8人；兒子座位不動 */
function txChurn(){
 TX._newSeats={};
 if(PKGUEST.active)return '';
 if(PKMP._justSeated){PKMP._justSeated=false;TX._newSeats[PKMP.guestSeat]=1;
  return '🪑'+PKMP.guestName+'入座'} /* 兒子剛入座這局已全桌重抽，不再換人免得記錯帳 */
 var aiSeats=[];
 for(var i=1;i<8;i++)if(i!==PKMP.guestSeat&&PK_AI_SEATS[i]&&!PK_AI_SEATS[i].human)aiSeats.push(i);
 if(!aiSeats.length)return '';
 /* 籌碼輸光的優先離桌，其餘隨機；每局至少1位、最多3位換人 */
 aiSeats.sort(function(a,b){
  var ba=TX.players[a].chips<=0?0:1,bb=TX.players[b].chips<=0?0:1;
  return ba-bb||Math.random()-0.5});
 var leaveN=1+Math.floor(Math.random()*3); /* 1~3 */
 if(Math.random()<0.25)leaveN=1;
 leaveN=Math.min(leaveN,aiSeats.length);
 var leaving=aiSeats.slice(0,leaveN);
 var seated={};NAMES.forEach(function(n){seated[n]=1});
 /* 離桌的人不馬上抽回來：seated 保留他們名字，pool 會把他們濾掉 */
 var pool=(window.__drawAiOpponents?window.__drawAiOpponents(50):[])
  .filter(function(a){return a&&!seated[a.name]});
 var msgs=[];
 leaving.forEach(function(i,idx){
  var old=PK_AI_SEATS[i],delta=TX.players[i].chips-txTier();
  /* 離桌AI先結算記進名片/排行榜，之後離桌結算只記還在桌上的，不重複 */
  if(window.__recordAiResults)window.__recordAiResults([{name:old.name,game:'德州撲克',
   delta:Math.round(delta),won:delta>0?true:delta<0?false:null}]);
  var nw=pool[idx];
  if(nw){PK_AI_SEATS[i]=nw;NAMES[i]=nw.name;TX.players[i].chips=txTier();TX._newSeats[i]=1;
   msgs.push('🚪'+old.name+'離桌・🪑'+nw.name+'入座')}
  else{TX.players[i].chips=txTier();msgs.push('🚪'+old.name+'離桌又坐回來')}
 });
 return msgs.join('；');
}
function txNewHand(){
 var churnMsg=TX.over?txChurn():'';
 TX.players.forEach(function(p,i){
  if(i>0&&i!==PKMP.guestSeat&&p.chips<=0)p.chips=txTier(); /* AI 破產補回買入額（真人要自己再買入） */
  p.cards=[];p.bet=0;p.total=0;p.folded=false;p.allin=false;p.acted=false;});
 TX.board=[];TX.pot=0;TX.curBet=0;TX.minRaise=txBlind();TX.showdown=false;TX.winnerText='';TX.over=false;
 TX.deck=shuffle(deck(false));
 for(var r=0;r<2;r++)TX.players.forEach(function(p){p.cards.push(TX.deck.pop())});
 TX.dealer=(TX.dealer+1)%TX.players.length;
 var sb=(TX.dealer+1)%TX.players.length,bb=(TX.dealer+2)%TX.players.length;
 txPost(sb,txBlind()/2);txPost(bb,txBlind());TX.curBet=txBlind();
 TX.stage='preflop';TX._seq=(TX._seq||0)+1;TX._actedSeq=-1;
 TX.turn=(bb+1)%TX.players.length;
 TX.log='莊家 '+NAMES[TX.dealer]+'，小盲 '+NAMES[sb]+' '+(txBlind()/2)+'，大盲 '+NAMES[bb]+' '+txBlind();
 if(churnMsg){TX.log=churnMsg+'｜'+TX.log;
  if(window.__casinoToast)window.__casinoToast('<div class="settleLabel">🔄 換人了</div><div class="settleFormula">'+esc(churnMsg)+'</div>',4200)}
 renderTexas();txMaybeAI();
}
function txNextStage(){
 TX._seq=(TX._seq||0)+1;TX._actedSeq=-1;
 TX.players.forEach(function(p){p.bet=0;p.acted=false});
 TX.curBet=0;TX.minRaise=txBlind();
 if(TX.stage==='preflop'){TX.stage='flop';TX.board.push(TX.deck.pop(),TX.deck.pop(),TX.deck.pop());TX.log='翻牌圈'}
 else if(TX.stage==='flop'){TX.stage='turn';TX.board.push(TX.deck.pop());TX.log='轉牌圈'}
 else if(TX.stage==='turn'){TX.stage='river';TX.board.push(TX.deck.pop());TX.log='河牌圈'}
 else{txShowdown();return}
 /* 從莊家下一位還在局內的人開始 */
 TX.turn=(TX.dealer+1)%TX.players.length;
 var guard=0;
 while((TX.players[TX.turn].folded||TX.players[TX.turn].allin)&&guard++<TX.players.length)TX.turn=(TX.turn+1)%TX.players.length;
 if(txCanAct().length<=1){ /* 都全下了，直接發完 */
  while(TX.board.length<5)TX.board.push(TX.deck.pop());
  txShowdown();return}
 renderTexas();txMaybeAI();
}
function txRoundDone(){
 var alive=txAlive();
 if(alive.length<=1)return true;
 return txCanAct().every(function(i){
  return TX.players[i].acted&&TX.players[i].bet===TX.curBet});
}
function txAdvance(){
 TX._seq=(TX._seq||0)+1;
 if(txAlive().length<=1){txAwardUncontested();return}
 if(txRoundDone()){var sq=TX._seq;later(function(){if(TX&&TX._seq===sq)txNextStage()},700);renderTexas();return}
 var n=TX.turn,guard=0;
 do{n=(n+1)%TX.players.length;guard++}while(guard<TX.players.length+1&&(TX.players[n].folded||TX.players[n].allin
   ||(TX.players[n].acted&&TX.players[n].bet===TX.curBet)));
 TX.turn=n;renderTexas();txMaybeAI();
}
function txAct(i,action,raiseTo){
 if(PKGUEST.active&&i===0)return mpGuestIntent({type:'act',action:action,raiseTo:raiseTo});
 if(!TX||TX.over||TX.turn!==i||TX._actedSeq===TX._seq)return;TX._actedSeq=TX._seq;
 var p=TX.players[i];
 if(action==='fold'){p.folded=true;TX.log=NAMES[i]+' 棄牌'}
 else if(action==='check'){TX.log=NAMES[i]+' 過牌'}
 else if(action==='call'){
  var pay=txPost(i,TX.curBet-p.bet);
  TX.log=NAMES[i]+' 跟注 '+txFmt(p.bet)+(p.allin?'（全下）':'');}
 else if(action==='raise'||action==='allin'){
  var target=action==='allin'?p.bet+p.chips:raiseTo;
  target=Math.min(target,p.bet+p.chips);
  var raiseAmt=target-TX.curBet;
  txPost(i,target-p.bet);
  if(target>TX.curBet){
   if(raiseAmt>=TX.minRaise)TX.minRaise=raiseAmt;
   TX.curBet=target;
   TX.players.forEach(function(q,j){if(j!==i&&!q.folded&&!q.allin)q.acted=false});
  }
  TX.log=NAMES[i]+(p.allin?' 全下 ':' 加注到 ')+txFmt(p.bet);}
 p.acted=true;
 renderTexas();
 var sq2=TX._seq;later(function(){if(TX&&TX._seq===sq2)txAdvance()},450);
}
function txAI(i){
 var p=TX.players[i],toCall=TX.curBet-p.bet;
 var str=holeStrength(p.cards,TX.board)+(Math.random()-0.5)*0.16;
 var potOdds=toCall>0?toCall/(TX.pot+toCall):0;
 if(toCall===0){
  if(str>0.62&&p.chips>TX.minRaise){
   var amt=Math.min(p.bet+p.chips,TX.curBet+Math.max(TX.minRaise,Math.round(TX.pot*0.5/(txBlind()/2))*(txBlind()/2)));
   txAct(i,'raise',amt);}
  else txAct(i,'check');
  return;
 }
 if(str<0.28+potOdds*0.5){txAct(i,'fold');return}
 if(str>0.78&&p.chips>toCall+TX.minRaise){
  txAct(i,'raise',Math.min(p.bet+p.chips,TX.curBet+Math.max(TX.minRaise,Math.round(TX.pot*0.6/(txBlind()/2))*(txBlind()/2))));return}
 txAct(i,'call');
}
function txMaybeAI(){
 if(!TX||TX.over||TX.stage==='idle'||mpIsHuman(TX.turn))return;
 if(TX.players[TX.turn].folded||TX.players[TX.turn].allin)return;
 pkScheduleAI(function(){return TX&&!TX.over&&TX.stage!=='idle'?TX.turn:null},function(p){
  if(TX.players[p].folded||TX.players[p].allin)return;txAI(p)},850);
}
function txAwardUncontested(){
 var w=txAlive()[0];
 TX.players[w].chips+=TX.pot;
 TX.winnerText='🏆 '+NAMES[w]+' 贏得底池 '+txFmt(TX.pot)+'（其他人棄牌）';
 TX.log=TX.winnerText;TX.over=true;TX.pot=0;
 renderTexas();mpOnGameOver('texas');
}
function txShowdown(){
 TX.showdown=true;TX.over=true;
 /* 邊池：依 total 分層 */
 var alive=txAlive();
 var levels=Array.from(new Set(TX.players.map(function(p){return p.total}).filter(function(v){return v>0}))).sort(function(a,b){return a-b});
 var prev=0,results={};
 levels.forEach(function(lv){
  var layer=0;
  TX.players.forEach(function(p){layer+=Math.max(0,Math.min(p.total,lv)-prev)});
  var eligible=alive.filter(function(i){return TX.players[i].total>=lv});
  if(!eligible.length)eligible=alive;
  var best=Math.max.apply(null,eligible.map(function(i){return eval7(TX.players[i].cards.concat(TX.board)).score}));
  var winners=eligible.filter(function(i){return eval7(TX.players[i].cards.concat(TX.board)).score===best});
  winners.forEach(function(i){var share=Math.floor(layer/winners.length);
   TX.players[i].chips+=share;results[i]=(results[i]||0)+share;});
  prev=lv;});
 TX.winnerText='🏆 '+Object.keys(results).map(function(i){
  return NAMES[i]+' 以「'+eval7(TX.players[i].cards.concat(TX.board)).name+'」贏 '+results[i]}).join('；');
 TX.log=TX.winnerText;TX.pot=0;
 renderTexas();mpOnGameOver('texas');
}
function renderTexas(){
 txSaveSession();
 if(window.__turnCue)window.__turnCue('pkTable',TX.turn===0&&!TX.over&&TX.stage!=='idle','texas');
 var me=TX.players[0];
 /* v2.7.6 橢圓桌圍坐：自己在正下方大底牌，7位對手沿桌邊坐（座位4在正上方，兒子入座就坐對面） */
 function seatHTML(p,i){
  var cards=p.cards.length
   ?(TX.showdown&&!p.folded?p.cards.map(function(c){return cardHTML(c,'psmall')}).join(''):backsHTML(2,'psmall')):'';
  var state=p.folded?'棄牌':p.allin?'🔥全下':'';
  return '<div class="txSeat txSeat'+i+(TX.turn===i&&!TX.over&&TX.stage!=='idle'?' txTurn':'')+(p.folded?' txFolded':'')+(TX._newSeats&&TX._newSeats[i]?' txNewSeat':'')+'">'
   +'<div class="txSeatCards">'+cards+'</div>'
   +'<div class="txSeatPlate">'+pkAva(i)
   +'<span class="txSeatTxt"><b>'+esc(NAMES[i])+(TX._newSeats&&TX._newSeats[i]?' 🆕':'')+'</b><small>💰'+txFmt(p.chips)+(state?'・'+state:'')+'</small></span>'
   +(TX.dealer===i&&TX.stage!=='idle'?'<i class="txDealer">D</i>':'')
   +'</div>'
   +(p.bet?'<div class="txBetChip"><i></i>'+txFmt(p.bet)+'</div>':'')
   +'</div>';
 }
 var h='<div class="txOvalWrap"><div class="txFelt"></div>';
 TX.players.forEach(function(p,i){if(i!==0)h+=seatHTML(p,i)});
 h+='<div class="txCenter2">'
  +'<div class="txPotPill">底池 💰'+txFmt(TX.pot)+'</div>'
  +'<div class="txBoard">'+[0,1,2,3,4].map(function(i){
     return TX.board[i]?cardHTML(TX.board[i],'pmid'):'<div class="pcard pempty pmid"></div>'}).join('')+'</div>'
  +'<div class="txStagePill">'+({idle:'未開始',preflop:'翻牌前',flop:'翻牌',turn:'轉牌',river:'河牌'}[TX.stage])
  +'・盲注 '+(txBlind()/2)+'/'+txBlind()+(TX.curBet?'・目前下注 '+txFmt(TX.curBet):'')+'</div>'
  +'<div class="txLog2">'+esc(TX.log)+'</div></div>';
 /* 自己：正下方，底牌放大壓在桌邊，下注籌碼放牌前方 */
 h+='<div class="txHero'+(TX.turn===0&&!TX.over&&TX.stage!=='idle'?' txTurn':'')+(me.folded?' txFolded':'')+'">'
  +(me.bet?'<div class="txBetChip txHeroBet"><i></i>'+txFmt(me.bet)+'</div>':'')
  +'<div class="txHeroCards">'+me.cards.map(function(c){
     return cardHTML(c,'phand'+(TX.turn===0&&!TX.over?' pcan':''))}).join('')+'</div>'
  +'<div class="txSeatPlate txHeroPlate">'+pkAva(0)
  +'<span class="txSeatTxt"><b>'+esc(NAMES[0])+(TX.turn===0&&!TX.over&&TX.stage!=='idle'?' 👉輪到你':'')+'</b>'
  +'<small>💰'+txFmt(me.chips)+(me.folded?'・棄牌':me.allin?'・🔥全下':'')+'</small></span>'
  +(TX.dealer===0&&TX.stage!=='idle'?'<i class="txDealer">D</i>':'')
  +'</div></div>';
 h+='</div>';
 var myHand='';
 if(me.cards.length&&TX.board.length>=3)myHand='牌型 '+eval7(me.cards.concat(TX.board)).name;
 h+='<div class="txHeroInfo">'+(myHand?'<span>'+myHand+'</span>':'<span>你的底牌</span>')+'</div>';
 body(h);
 if(TX.stage==='idle'||TX.over){
  actions((me.chips<=0?'<button class="btn primary" id="txRebuy">💰 從錢包再買入 '+txFmt(txTier())+'</button>':'')
   +'<button class="btn primary" id="txStart">▶ '+(TX.stage==='idle'?'開始這一局':'下一局')+'</button>');
  var st=$('txStart');if(st)st.onclick=function(){
   if(PKGUEST.active){if(me.chips<=0){txRebuy();mpGuestIntent({type:'rebuy'})}else mpGuestIntent({type:'again'})}
   else if(me.chips<=0){txRebuy()}else mpAgain('texas')};
  var rb=$('txRebuy');if(rb)rb.onclick=function(){txRebuy();if(PKGUEST.active)mpGuestIntent({type:'rebuy'})};
  mpPublish('texas');return;
 }
 if(TX.turn===0&&!me.folded&&!me.allin){
  var toCall=TX.curBet-me.bet;
  var minTo=Math.min(me.bet+me.chips,TX.curBet+TX.minRaise);
  actions('<button class="btn txBtn" id="txFold"><span>🏳 棄牌</span></button>'
   +(toCall===0?'<button class="btn primary txBtn" id="txCheck"><span>✋ 過牌</span></button>'
     :'<button class="btn primary txBtn" id="txCall"><span>跟注</span><small>'+txFmt(Math.min(toCall,me.chips))+'</small></button>')
   +(me.chips>toCall?'<button class="btn txBtn" id="txRaise"><span>⬆ 加注到</span><small>'+txFmt(minTo)+'</small></button>'
     +'<button class="btn txBtn" id="txRaise2"><span>⬆⬆ 加注到</span><small>'+txFmt(Math.min(me.bet+me.chips,TX.curBet+TX.minRaise*3))+'</small></button>':'')
   +'<button class="btn primary txBtn" id="txAllin"><span>🔥 全下</span><small>'+txFmt(me.chips)+'</small></button>');
  $('txFold').onclick=function(){txAct(0,'fold')};
  var ck=$('txCheck');if(ck)ck.onclick=function(){txAct(0,'check')};
  var cl=$('txCall');if(cl)cl.onclick=function(){txAct(0,'call')};
  var r1=$('txRaise');if(r1)r1.onclick=function(){txAct(0,'raise',minTo)};
  var r2=$('txRaise2');if(r2)r2.onclick=function(){txAct(0,'raise',Math.min(me.bet+me.chips,TX.curBet+TX.minRaise*3))};
  $('txAllin').onclick=function(){txAct(0,'allin')};
 }else{
  actions('<div class="pkWait">'+(me.folded?'你已棄牌，看其他人打完這一局':'等待 '+NAMES[TX.turn]+' 行動…')+'</div>');
 }
 mpPublish('texas');
}


/* ================= UNO（自製彩色牌面） ================= */
var UNO_COLORS=['red','yellow','green','blue'];
var UNO_CN={red:'紅',yellow:'黃',green:'綠',blue:'藍'};
var UNO_HEX={red:'#d92c1a',yellow:'#f2b705',green:'#1e9e4a',blue:'#2456d6'};
function unoDeck(){
 var d=[],id=0;
 UNO_COLORS.forEach(function(col){
  d.push({id:id++,color:col,type:'num',val:0});
  for(var v=1;v<=9;v++){d.push({id:id++,color:col,type:'num',val:v});d.push({id:id++,color:col,type:'num',val:v})}
  ['skip','reverse','draw2'].forEach(function(t){
   d.push({id:id++,color:col,type:t});d.push({id:id++,color:col,type:t})});
 });
 for(var i=0;i<4;i++){d.push({id:id++,color:'wild',type:'wild'});d.push({id:id++,color:'wild',type:'wild4'})}
 return d;
}
function unoPoints(c){return c.type==='num'?c.val:(c.color==='wild'?50:20)}
function unoHandPoints(hand){return hand.reduce(function(s,c){return s+unoPoints(c)},0)}
function unoTop(st){return st.discard[st.discard.length-1]}
function unoCanPlay(card,st,hand){
 if(card.type==='wild')return true;
 if(card.type==='wild4')return !hand.some(function(c){return c.color===st.curColor});
 if(card.color===st.curColor)return true;
 var top=unoTop(st);
 if(card.type==='num'&&top.type==='num')return card.val===top.val;
 return card.type===top.type&&card.type!=='num';
}
function unoLabel(c){
 if(c.type==='wild')return '萬用牌';
 if(c.type==='wild4')return '+4 萬用牌';
 var n=c.type==='num'?String(c.val):c.type==='skip'?'跳過':c.type==='reverse'?'迴轉':'+2';
 return UNO_CN[c.color]+n;
}
function unoCardHTML(c,cls,attrs){
 cls=cls||'';attrs=attrs||'';
 if(c.back)return '<div class="ucard uback '+cls+'" '+attrs+'><div class="ubackIn">UNO</div></div>';
 var sym=c.type==='num'?String(c.val):c.type==='skip'?'⊘':c.type==='reverse'?'⇄':c.type==='draw2'?'+2':c.type==='wild4'?'+4':'🌈';
 var corner=c.type==='num'?String(c.val):sym;
 if(c.color==='wild'){
  return '<div class="ucard uwild '+cls+'" '+attrs+'><span class="ucorner">'+corner+'</span>'
   +'<div class="uwildQuad"><i style="background:#d92c1a"></i><i style="background:#f2b705"></i>'
   +'<i style="background:#1e9e4a"></i><i style="background:#2456d6"></i></div>'
   +'<div class="ucenter">'+sym+'</div><span class="ucorner uflip">'+corner+'</span></div>';
 }
 return '<div class="ucard u'+c.color+' '+cls+'" '+attrs+'><span class="ucorner">'+corner+'</span>'
  +'<div class="uoval"></div><div class="ucenter">'+sym+'</div>'
  +'<span class="ucorner uflip">'+corner+'</span></div>';
}
function unoSort(hand){
 var order={red:0,yellow:1,green:2,blue:3,wild:4};
 hand.sort(function(a,b){return order[a.color]-order[b.color]||unoPoints(a)-unoPoints(b)});
}
function unoDrawCards(st,p,n){
 var got=[];
 for(var i=0;i<n;i++){
  if(!st.draw.length){
   if(st.discard.length<=1)break;
   var top=st.discard.pop();st.draw=shuffle(st.discard);st.discard=[top];
  }
  var c=st.draw.pop();st.hands[p].push(c);got.push(c);
 }
 unoSort(st.hands[p]);
 return got;
}
function unoNextIdx(st,from,steps){
 return ((from+st.dir*steps)%4+4)%4;
}
/* 檢查忘喊 UNO：acting 玩家一行動，上一位剩1張沒喊就罰抽2 */
function unoCheckPenalty(st,acting){
 if(!st.pendingUno||st.pendingUno.player===acting)return null;
 var p=st.pendingUno.player,called=st.pendingUno.called;
 st.pendingUno=null;
 if(called||st.hands[p].length!==1)return null;
 unoDrawCards(st,p,2);
 return p;
}
/* 出一張牌並結算效果；回傳事件文字。colorChoice 只給萬用牌 */
function unoResolvePlay(st,p,card,colorChoice,unoCalled){
 var idx=st.hands[p].indexOf(card);
 if(idx<0)return null;
 st.hands[p].splice(idx,1);
 st.discard.push(card);
 st.curColor=card.color==='wild'?(colorChoice||'red'):card.color;
 st.pendingUno=st.hands[p].length===1?{player:p,called:!!unoCalled}:null;
 var ev=NAMES[p]+' 出 '+unoLabel(card);
 if(card.color==='wild')ev+='，選'+UNO_CN[st.curColor]+'色';
 if(st.pendingUno)ev+=unoCalled?'，喊 UNO！':'（剩 1 張）';
 var steps=1;
 if(card.type==='skip'){ev+='，'+NAMES[unoNextIdx(st,p,1)]+' 被跳過';steps=2}
 else if(card.type==='reverse'){st.dir*=-1;ev+='，方向迴轉 '+(st.dir>0?'↻':'↺')}
 else if(card.type==='draw2'||card.type==='wild4'){
  var victim=unoNextIdx(st,p,1),n=card.type==='draw2'?2:4;
  unoDrawCards(st,victim,n);
  ev+='，'+NAMES[victim]+' 抽 '+n+' 張並停一回合';steps=2;
 }
 if(st.hands[p].length===0){st.over=true;st.winner=p;st.turn=p}
 else st.turn=unoNextIdx(st,p,steps);
 st.hasDrawn=false;st.drawnId=null;
 return ev;
}
function unoChooseAI(hand,st){
 var playable=hand.filter(function(c){return unoCanPlay(c,st,hand)});
 if(!playable.length)return null;
 function score(c){
  var s=unoPoints(c);
  if(c.type==='draw2'||c.type==='skip')s+=18;
  if(c.type==='reverse')s+=8;
  if(c.type==='wild')s-=25;       /* 萬用牌留著 */
  if(c.type==='wild4')s+=30;      /* 能出+4時優先打掉高分牌 */
  /* 出掉手上最多的顏色 */
  s+=hand.filter(function(x){return x.color===c.color}).length*3;
  return s;
 }
 playable.sort(function(a,b){return score(b)-score(a)});
 return playable[0];
}
function unoChooseColor(hand){
 var best='red',bestN=-1;
 UNO_COLORS.forEach(function(col){
  var n=hand.filter(function(c){return c.color===col}).length;
  if(n>bestN){bestN=n;best=col}});
 return best;
}
var UN=null;
function startUno(){
 if(PKMP.queue&&PKMP.queue.game==='uno'&&!PKGUEST.active)mpSeatGuest('uno');pkSetNames(4);
 var d=shuffle(unoDeck()),hands=[[],[],[],[]],i;
 for(i=0;i<7;i++)for(var p=0;p<4;p++)hands[p].push(d.pop());
 var top;
 do{top=d.pop();if(top.type!=='num')d.unshift(top)}while(top.type!=='num');
 hands.forEach(unoSort);
 UN={roundId:++pkRoundSeq,hands:hands,draw:d,discard:[top],curColor:top.color,
  turn:0,dir:1,over:false,winner:-1,pendingUno:null,pendingWild:null,
  hasDrawn:false,drawnId:null,log:'你先出：點一張同顏色、同數字或同符號的牌',
  scores:(UN&&UN.scores)||[0,0,0,0]};
 renderUno();
}
function unoPenaltyNote(acting){
 var pen=unoCheckPenalty(UN,acting);
 if(pen!==null)UN.log='⚠️ '+NAMES[pen]+' 忘記喊 UNO，罰抽 2 張！';
 return pen;
}
function renderUno(){
 if(window.__turnCue)window.__turnCue('pkTable',(UN.turn===0||!!UN.pendingWild)&&!UN.over,'uno');
 var top=unoTop(UN);
 var h='<div class="pkOpps">';
 [1,2,3].forEach(function(i){
  h+='<div class="pkOpp'+(UN.turn===i&&!UN.over?' pkTurn':'')+'">'+pkAva(i)+'<b>'+NAMES[i]+'</b>'
   +'<div class="pkBacks">'+backsHTML(Math.min(UN.hands[i].length,10),'ptiny')+'</div>'
   +'<span>剩 '+UN.hands[i].length+' 張'+(UN.hands[i].length===1?'・UNO!':'')+'</span></div>';});
 h+='</div>';
 h+='<div class="pkCenter"><div class="pkLog">'+esc(UN.log)+'</div>';
 h+='<div class="unoMid">'
  +'<div class="unoPile" id="unoDrawPile">'+unoCardHTML({back:true},'umid')
  +'<span>抽牌堆 '+UN.draw.length+'</span></div>'
  +'<div class="unoDir" title="方向">'+(UN.dir>0?'↻':'↺')+'</div>'
  +'<div class="unoPile">'+unoCardHTML(top,'umid upop')+'<span>桌面</span></div>'
  +'<div class="unoCurColor" style="background:'+UNO_HEX[UN.curColor]+'">目前<br>'+UNO_CN[UN.curColor]+'色</div>'
  +'</div></div>';
 h+='<div class="pkHandLabel">你的牌（'+UN.hands[0].length+' 張）'
  +(UN.turn===0&&!UN.over?'　👉 輪到你，點發亮的牌出':'')+'</div>';
 h+='<div class="pkHand unoHand">'+UN.hands[0].map(function(c,i){
   var can=UN.turn===0&&!UN.over&&!UN.pendingWild&&unoCanPlay(c,UN,UN.hands[0])
     &&(!UN.hasDrawn||c.id===UN.drawnId);
   return unoCardHTML(c,'uhand'+(can?' ucan':' udim'),'data-i="'+i+'"')}).join('')+'</div>';
 body(h);
 var act='';
 if(UN.over)act='<button class="btn primary" id="pkAgain">🔄 再來一局</button>';
 else if(UN.pendingWild){
  act='<div class="pkWait">選一個顏色：</div>'+UNO_COLORS.map(function(col){
   return '<button class="btn unoColorBtn" data-color="'+col+'" style="background:'+UNO_HEX[col]+';color:#fff">'+UNO_CN[col]+'色</button>'}).join('')
   +'<button class="btn ghost" id="unoCancelWild">取消</button>';
 }else{
  if(UN.pendingUno&&UN.pendingUno.player===0&&!UN.pendingUno.called)
   act+='<button class="btn primary unoCallBtn" id="unoCall">📣 UNO！</button>';
  if(UN.turn===0&&!UN.hasDrawn)act+='<button class="btn" id="unoDraw">🂠 抽 1 張</button>';
  if(UN.turn===0&&UN.hasDrawn)act+='<button class="btn" id="unoPass">不出，結束回合</button>';
  if(!act)act='<div class="pkWait">'+(UN.turn===0?'點發亮的牌出':'等待 '+NAMES[UN.turn]+' 出牌…')+'</div>';
 }
 actions(act);
 bind('.unoHand .ucard',function(el){unoHumanPlay(+el.dataset.i)});
 bind('.unoColorBtn',function(el){
  var card=UN.pendingWild;UN.pendingWild=null;
  unoFinishHumanPlay(card,el.dataset.color);});
 var cw=$('unoCancelWild');if(cw)cw.onclick=function(){UN.pendingWild=null;renderUno()};
 var call=$('unoCall');if(call)call.onclick=function(){
  if(PKGUEST.active)return mpGuestIntent({type:'unoCall'});
  if(UN.pendingUno&&UN.pendingUno.player===0){UN.pendingUno.called=true;
   UN.log='📣 你喊 UNO！剩最後 1 張';msg('📣 UNO！');renderUno()}};
 var dr=$('unoDraw');if(dr)dr.onclick=unoHumanDraw;
 var dp=$('unoDrawPile');if(dp)dp.onclick=function(){
  if(UN.turn===0&&!UN.over&&!UN.hasDrawn&&!UN.pendingWild)unoHumanDraw();};
 var ps=$('unoPass');if(ps)ps.onclick=function(){
  if(PKGUEST.active)return mpGuestIntent({type:'pass'});
  unoPenaltyNote(0);
  UN.hasDrawn=false;UN.drawnId=null;UN.turn=unoNextIdx(UN,0,1);
  UN.log='你不出，換 '+NAMES[UN.turn];renderUno();unoMaybeAI();};
 var ag=$('pkAgain');if(ag)ag.onclick=function(){mpAgain('uno')};
 mpPublish('uno');
}
function unoHumanPlay(i){
 if(UN.turn!==0||UN.over||UN.pendingWild)return;
 var card=UN.hands[0][i];if(!card)return;
 if(UN.hasDrawn&&card.id!==UN.drawnId){msg('⚠️ 抽牌後只能出剛抽到的那張，或按「不出」');return}
 if(!unoCanPlay(card,UN,UN.hands[0])){
  msg(card.type==='wild4'?'⚠️ +4 只能在手上沒有'+UNO_CN[UN.curColor]+'色牌時出'
   :'⚠️ 要出同顏色（'+UNO_CN[UN.curColor]+'）、同數字或同符號的牌，沒牌就抽 1 張');return}
 if(card.color==='wild'){UN.pendingWild=card;renderUno();return}
 unoFinishHumanPlay(card,null);
}
function unoFinishHumanPlay(card,colorChoice){
 if(PKGUEST.active)return mpGuestIntent({type:'play',cardId:card.id,color:colorChoice});
 unoPenaltyNote(0);
 var willUno=UN.hands[0].length===2;
 UN.log=unoResolvePlay(UN,0,card,colorChoice,false);
 if(UN.over){unoEnd();return}
 if(willUno)UN.log+='　快按 📣 UNO！';
 renderUno();unoMaybeAI();
}
function unoHumanDraw(){
 if(PKGUEST.active)return mpGuestIntent({type:'draw'});
 if(UN.turn!==0||UN.over||UN.hasDrawn)return;
 unoPenaltyNote(0);
 var got=unoDrawCards(UN,0,1);
 UN.hasDrawn=true;UN.drawnId=got.length?got[0].id:null;
 if(got.length&&unoCanPlay(got[0],UN,UN.hands[0]))
  UN.log='你抽到 '+unoLabel(got[0])+'，可以馬上出，或按「不出」';
 else UN.log='你抽了 1 張'+(got.length?'（'+unoLabel(got[0])+'）':'')+'，不能出就按「不出，結束回合」';
 renderUno();
}
function unoMaybeAI(){
 if(!UN||UN.over||mpIsHuman(UN.turn))return;
 var wait=(UN.pendingUno&&mpIsHuman(UN.pendingUno.player)&&!UN.pendingUno.called)?2600:900;
 pkScheduleAI(function(){return UN&&!UN.over?UN.turn:null},function(p){
  var pen=unoPenaltyNote(p);
  var card=unoChooseAI(UN.hands[p],UN);
  if(!card){
   var got=unoDrawCards(UN,p,1);
   if(got.length&&unoCanPlay(got[0],UN,UN.hands[p]))card=got[0];
   else{
    UN.log=(pen!==null?UN.log+'　':'')+NAMES[p]+' 沒牌可出，抽 1 張換下一家';
    UN.turn=unoNextIdx(UN,p,1);renderUno();unoMaybeAI();return;
   }
  }
  var called=UN.hands[p].length===2&&Math.random()<0.85;
  var ev=unoResolvePlay(UN,p,card,card.color==='wild'?unoChooseColor(UN.hands[p]):null,called);
  UN.log=(pen!==null?UN.log+'　':'')+ev;
  if(UN.over){unoEnd();return}
  renderUno();unoMaybeAI();
 },wait);
}
function unoEnd(){
 var w=UN.winner,pts=UN.hands.map(unoHandPoints);
 var total=pts.reduce(function(a,b){return a+b},0);
 UN.scores[w]+=total;
 var B=pkBet(),amt,formula;
 if(w===0){amt=2*B;formula='UNO 你贏 +2倍下注（對手剩牌共 '+total+' 分，下注 '+B+'）'}
 else{amt=-Math.min(2*B,Math.round(pts[0]*B/100));
  formula='UNO '+NAMES[w]+' 贏，你剩牌 '+pts[0]+' 分 × 每分 '+(B/100)+'（下注 '+B+'，上限2倍）'}
 pkSettle('uno-'+UN.roundId,amt,formula,'🌈 UNO 結算');
 if(PKMP.guestSeat>0){var gu=PKMP.guestSeat,gAmtU,gF;
  if(w===gu){gAmtU=2*B;gF='UNO 你贏 +2倍下注（下注 '+B+'）'}
  else{gAmtU=-Math.min(2*B,Math.round(pts[gu]*B/100));gF='UNO '+NAMES[w]+' 贏，你剩牌 '+pts[gu]+' 分 × 每分 '+(B/100)+'（下注 '+B+'，上限2倍）'}
  PKMP.guestSettle={key:'uno-'+UN.roundId+'-guest',amt:gAmtU,formula:gF,label:'🌈 UNO 結算'}}
 pkRecordAi('UNO',[0,1,2,3].map(function(i){return i===w?2*B:-Math.min(2*B,Math.round(pts[i]*B/100))}),
  function(i){return i===w});
 UN.log=(w===0?'🎉 你出完了，UNO 獲勝！':'🏁 '+NAMES[w]+' 出完了')+'　剩牌分數：'
  +[0,1,2,3].map(function(i){return NAMES[i]+' '+pts[i]+'分'}).join('、');
 renderUno();mpOnGameOver('uno');
}
function simUno(){
 var d=shuffle(unoDeck()),hands=[[],[],[],[]],i,p;
 for(i=0;i<7;i++)for(p=0;p<4;p++)hands[p].push(d.pop());
 var top;do{top=d.pop();if(top.type!=='num')d.unshift(top)}while(top.type!=='num');
 var st={hands:hands,draw:d,discard:[top],curColor:top.color,turn:0,dir:1,
  over:false,winner:-1,pendingUno:null,hasDrawn:false,drawnId:null};
 var guard=0,penalties=0;
 while(!st.over&&guard++<3000){
  p=st.turn;
  if(unoCheckPenalty(st,p)!==null)penalties++;
  var card=unoChooseAI(st.hands[p],st);
  if(!card){
   var got=unoDrawCards(st,p,1);
   if(got.length&&unoCanPlay(got[0],st,st.hands[p]))card=got[0];
   else{st.turn=unoNextIdx(st,p,1);continue}
  }
  unoResolvePlay(st,p,card,card.color==='wild'?unoChooseColor(st.hands[p]):null,true);
 }
 var totalCards=st.hands.reduce(function(a,h){return a+h.length},0)+st.draw.length+st.discard.length;
 return{ok:st.over&&totalCards===108,winner:st.winner,turns:guard,totalCards:totalCards,penalties:penalties};
}

var STARTERS={big2:startBig2,red:startRed,sol:startSol,oldmaid:startOldMaid,texas:startTexas,uno:startUno,seven:startSeven};
function bindPoker(){
 document.querySelectorAll('[data-poker]').forEach(function(el){
  if(el.__pkBound)return;el.__pkBound=true;
  el.addEventListener('click',function(){openPoker(el.dataset.poker)});});
 var back=$('pkBack');
 if(back&&!back.__pkBound){back.__pkBound=true;
  back.addEventListener('click',function(){
   if(window.__askBackToLobby)window.__askBackToLobby();else{closePoker();$('lobby').classList.remove('hidden')}});}
 var re=$('pkRestart');
 if(re&&!re.__pkBound){re.__pkBound=true;re.addEventListener('click',restart)}
 var ru=$('pkRules');
 if(ru&&!ru.__pkBound){ru.__pkBound=true;ru.addEventListener('click',function(){
  if(window.__showModal)window.__showModal(RULES[curGame]||'');else alert((RULES[curGame]||'').replace(/<[^>]+>/g,'\n'));});}
 var tb=$('pkTableBtn');
 if(tb&&!tb.__pkBound){tb.__pkBound=true;tb.addEventListener('click',function(){pickImage('pkTableImg',1024)})}
 var bb=$('pkBackBtn');
 if(bb&&!bb.__pkBound){bb.__pkBound=true;bb.addEventListener('click',function(){pickImage('pkBackImg',512)})}
 var tr=$('pkTableReset');
 if(tr&&!tr.__pkBound){tr.__pkBound=true;tr.addEventListener('click',function(){setImg('pkTableImg',null);applyCustom();msg('檯面回到預設綠檯面')})}
 var br=$('pkBackReset');
 if(br&&!br.__pkBound){br.__pkBound=true;br.addEventListener('click',function(){setImg('pkBackImg',null);applyCustom();msg('牌背回到預設');if(curGame)restart();})}
 applyCustom();
}
if(typeof document!=='undefined'){
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindPoker);
 else bindPoker();
}
if(typeof window!=='undefined'){window.__closePoker=closePoker;window.__openPoker=openPoker}

/* ---------- 純邏輯測試（node 可跑） ---------- */
function simBig2(){
 var d=shuffle(deck(false)),hands=[[],[],[],[]];
 d.forEach(function(c,i){hands[i%4].push(c)});
 var turn=hands.findIndex(function(h){return h.some(function(c){return c.s===3&&c.r===3})});
 var last=null,lastBy=-1,passes=0,first=true,guard=0;
 while(guard++<500){
  var play=b2ai(hands[turn],last,first);
  if(play){
   if(first&&!play.cards.some(function(c){return c.s===3&&c.r===3}))return{ok:false,why:'first'};
   if(last&&!b2beats(play.ev,last.ev))return{ok:false,why:'beat'};
   hands[turn]=hands[turn].filter(function(c){return !play.cards.includes(c)});
   last=play;lastBy=turn;passes=0;first=false;
   if(!hands[turn].length)return{ok:true,winner:turn,turns:guard};
  }else{
   if(!last)return{ok:false,why:'pass-lead'};
   passes++;if(passes>=3){turn=lastBy;last=null;passes=0;continue}
  }
  turn=(turn+1)%4;
 }
 return{ok:false,why:'guard'};
}
function simRed(){
 var d=shuffle(deck(false));
 var hands=[d.slice(0,6),d.slice(6,12),d.slice(12,18),d.slice(18,24)];
 var table=d.slice(24,28),stock=d.slice(28),taken=[[],[],[],[]],turn=0,guard=0;
 function capture(p,card){
  var ms=table.filter(function(t){return redMatch(card,t)});
  if(ms.length){ms.sort(function(a,b){return redScore(b)-redScore(a)});
   table.splice(table.indexOf(ms[0]),1);taken[p].push(card,ms[0]);}
  else table.push(card);
 }
 while(guard++<200){
  if(hands.every(function(h){return !h.length})&&!stock.length)break;
  if(hands[turn].length)capture(turn,hands[turn].pop());
  if(stock.length)capture(turn,stock.pop());
  turn=(turn+1)%4;
 }
 var pts=taken.map(function(t){return t.reduce(function(s,c){return s+redScore(c)},0)});
 var total=pts.reduce(function(a,b){return a+b},0);
 return{ok:total===280&&table.length===0,pts:pts,total:total,tableLeft:table.length};
}
function simOldMaid(){
 var d=shuffle(deck(true)),hands=[[],[],[],[]];
 d.forEach(function(c,i){hands[i%4].push(c)});
 hands=hands.map(omDiscardPairs);
 var turn=0,guard=0;
 function next(p){for(var i=1;i<=4;i++){var n=(p+i)%4;if(hands[n].length)return n}return -1}
 while(guard++<1000){
  var alive=[0,1,2,3].filter(function(i){return hands[i].length});
  if(alive.length<=1){
   var loser=alive[0];
   return{ok:hands[loser].length===1&&hands[loser][0].joker,loser:loser,turns:guard};}
  if(!hands[turn].length){turn=next(turn);continue}
  var from=next(turn);
  var card=hands[from].splice(Math.floor(Math.random()*hands[from].length),1)[0];
  hands[turn].push(card);hands[turn]=omDiscardPairs(hands[turn]);
  turn=next(turn);
 }
 return{ok:false,why:'guard'};
}
var TESTS={
 b2eval:b2eval,b2beats:b2beats,redScore:redScore,redMatch:redMatch,
 eval7:eval7,eval5:eval5,C:C,simBig2:simBig2,simRed:simRed,simOldMaid:simOldMaid,
 unoDeck:unoDeck,unoCanPlay:unoCanPlay,unoPoints:unoPoints,unoResolvePlay:unoResolvePlay,unoCheckPenalty:unoCheckPenalty,simUno:simUno,
 solCanStack:solCanStack,sevenPlayable:sevenPlayable,simSeven:simSeven,solTap:solTap,solMoveTo:solMoveTo,setSL:function(v){SL=v},getSL:function(){return SL}
};
if(typeof window!=='undefined'){window.__pkTest=TESTS;
 window.__pkMPTest={PKMP:PKMP,PKGUEST:PKGUEST,starters:STARTERS,openPoker:openPoker,closePoker:closePoker,
  get curGame(){return curGame},get B2(){return B2},get RD(){return RD},get OM(){return OM},
  get SV(){return SV},get UN(){return UN},get TX(){return TX},get NAMES(){return NAMES},
  b2ai:b2ai,b2play:b2play,b2pass:b2pass,redCapture:redCapture,redPlace:redPlace,redMatch:redMatch,
  sevenMoves:sevenMoves,sevenPlay:sevenPlay,sevenCover:sevenCover,unoChooseAI:unoChooseAI,
  unoCanPlay:unoCanPlay,txAct:txAct,txNewHand:txNewHand,omDraw:omDraw,omNextAlive:omNextAlive,
  handleIntent:mpHandleIntent,applyTable:mpApplyTable,unoFinishHumanPlay:unoFinishHumanPlay,unoHumanDraw:unoHumanDraw,unoMaybeAI:unoMaybeAI};}
if(typeof module!=='undefined'&&module.exports)module.exports=TESTS;
})();
