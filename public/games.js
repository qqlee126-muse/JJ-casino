// 棋類遊戲邏輯（原創實作）v2.0.4 精簡版只保留4款：象棋明/暗棋/五子棋/黑白棋
function CL(o){return JSON.parse(JSON.stringify(o))}
function IB(r,c,R,C){return r>=0&&r<R&&c>=0&&c<C}
function RC(i,C){return [Math.floor(i/C),i%C]}
function emptyB(n){return Array(n).fill(null)}
function matScore(st,p){let s=0;for(const c of st.b){if(c&&c.p!==undefined)s+=(c.p===p?1:-1)*(c.v||10)}return s}
function slideMoves(st,i,R,C,dirs){const [r,c]=RC(i,C),me=st.b[i],out=[];for(const[dr,dc]of dirs){let nr=r+dr,nc=c+dc;while(IB(nr,nc,R,C)){const j=nr*C+nc,t=st.b[j];if(!t)out.push({from:i,to:j});else{if(t.p!==me.p)out.push({from:i,to:j});break}nr+=dr;nc+=dc}}return out}
function stepMoves(st,i,R,C,dirs){const [r,c]=RC(i,C),me=st.b[i],out=[];for(const[dr,dc]of dirs){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,R,C))continue;const j=nr*C+nc,t=st.b[j];if(!t||t.p!==me.p)out.push({from:i,to:j})}return out}
const D8=[[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]],D4=[[-1,0],[1,0],[0,-1],[0,1]],DIAG=[[-1,-1],[-1,1],[1,-1],[1,1]];
// 通用移動套用：吃掉目標棋子
function applyMove(st,m){const s=CL(st),cap=[];if(m.from!==undefined&&m.from!==null){if(s.b[m.to])cap.push({idx:m.to,piece:s.b[m.to]});s.b[m.to]=s.b[m.from];s.b[m.from]=null}else{if(s.b[m.to])cap.push({idx:m.to,piece:s.b[m.to]});s.b[m.to]=m.place}
 s.last=[m.from,m.to].filter(x=>x!==undefined&&x!==null);s.turn=1-s.turn;return{state:s,captured:cap}}
function placeMoves(st,p,filter){const out=[];st.b.forEach((c,i)=>{if(!c&&(!filter||filter(i)))out.push({to:i,place:{p:p,t:'stone',v:10}})});return out}
function lineWin(b,R,C,i,n){const me=b[i];if(!me)return false;const[r,c]=RC(i,C);for(const[dr,dc]of[[0,1],[1,0],[1,1],[1,-1]]){let cnt=1;for(const sgn of[1,-1]){let nr=r+dr*sgn,nc=c+dc*sgn;while(IB(nr,nc,R,C)&&b[nr*C+nc]&&b[nr*C+nc].p===me.p){cnt++;nr+=dr*sgn;nc+=dc*sgn}}if(cnt>=n)return true}return false}
function glyph(c){return c?c.g||'●':''}
// 3D 木質圓棋（象棋/暗棋/韓國將棋）：厚圓柱木棋，木紋+斜面+高光+投影，字刻棋面超大粗體；無人物圖
function figSVG(t,p,glyph){
 return `<span class="piece wood3d disc ${p===0?'rp':'bp'}"><span class="pchar">${glyph||t}</span></span>`;
}
function advScore(cols,rows){return function(st,p){let s=matScore(st,p);st.b.forEach((c,i)=>{if(!c||c.p===undefined||c.p<0)return;const r=Math.floor(i/cols),cc=i%cols;const adv=c.p===0?(rows-1-r):r;
 // 位置價值：推進、中央控制、兵卒過河/接近升變加權；大子中央機動性
 let pos=adv*0.8+(cols/2-Math.abs(cc-(cols-1)/2))*0.7;
 if(c.v<=10)pos+=adv*adv*0.35; // 兵卒越深入越值錢
 if(c.v>=45)pos+=(cols/2-Math.abs(cc-(cols-1)/2))*1.2;
 s+=(c.p===p?1:-1)*pos});return s}}
// 連線型態評估（五子棋/六子棋/連四子）：五連>活四>沖四>活三>眠三>活二，防守權重略高
function lineScore(st,p,R,C,n){
 const T={5:1000000,4:0,3:0,2:0,1:0};
 function runVal(cnt,open){
  if(cnt>=n)return 1000000;
  if(n===5){if(cnt===4)return open===2?220000:open===1?60000:0;
   if(cnt===3)return open===2?9000:open===1?900:0;
   if(cnt===2)return open===2?500:open===1?60:0;
   return open===2?30:5}
  if(n===4){if(cnt===3)return open===2?60000:open===1?9000:0;
   if(cnt===2)return open===2?700:open===1?90:0;return open===2?25:4}
  // 六子棋
  if(cnt===5)return open===2?220000:open===1?60000:0;
  if(cnt===4)return open===2?9000:open===1?900:0;
  if(cnt===3)return open===2?600:open===1?70:0;
  if(cnt===2)return open===2?60:8;return 4}
 let s=0;
 for(let i=0;i<st.b.length;i++){const c=st.b[i];if(!c)continue;const[r,cc]=RC(i,C);
  for(const[dr,dc]of[[0,1],[1,0],[1,1],[1,-1]]){
   const pr=r-dr,pc=cc-dc;
   if(IB(pr,pc,R,C)&&st.b[pr*C+pc]&&st.b[pr*C+pc].p===c.p)continue; // 只算連段起點，避免重複計分
   let cnt=0,nr=r,nc=cc;
   while(IB(nr,nc,R,C)&&st.b[nr*C+nc]&&st.b[nr*C+nc].p===c.p){cnt++;nr+=dr;nc+=dc}
   let open=0;
   if(IB(pr,pc,R,C)&&!st.b[pr*C+pc])open++;
   if(IB(nr,nc,R,C)&&!st.b[nr*C+nc])open++;
   // 跳空型態（如 XX_X）補計：連段後隔一空再有同色，威脅接近多一子
   let bonus=0;
   if(open&&IB(nr+dr,nc+dc,R,C)&&st.b[(nr+dr)*C+nc+dc]&&st.b[(nr+dr)*C+nc+dc].p===c.p)bonus=runVal(cnt+1,1)*0.55;
   const v=runVal(cnt,open)+bonus;
   s+=(c.p===p?1:-1.18)*v; // 防守略重於進攻：對手威脅計 1.18 倍
  }}
 return s}
const GAMES=[];
// ---------- 1 象棋 ----------
// v2.0.1：判將軍/絕殺（被將軍只能走解將步、送將步不可走）、重複局面三次判和
function xqHash(b,turn){const code={'車':'R','馬':'N','象':'B','士':'A','將':'K','炮':'C','兵':'P'};
 return b.map(c=>c?(c.p?code[c.t].toLowerCase():code[c.t]):'.').join('')+turn}
function xqGeneralIdx(b,p){for(let i=0;i<90;i++)if(b[i]&&b[i].t==='將'&&b[i].p===p)return i;return -1}
// p 方的將/帥是否被對方攻擊（下一步能被吃掉=被將軍）；直接查攻擊者，不產生全部著法
function xqInCheckB(b,p){const gi=xqGeneralIdx(b,p);if(gi<0)return false;
 const[gr,gc]=RC(gi,9),foe=1-p;
 for(const[dr,dc]of D4){let nr=gr+dr,nc=gc+dc,screen=0;
  while(IB(nr,nc,10,9)){const t=b[nr*9+nc];
   if(t){if(!screen){if(t.p===foe&&(t.t==='車'))return true;
     if(t.p===foe&&t.t==='將'&&dc===0)return true; // 將帥照面飛將
     screen=1}
    else{if(t.p===foe&&t.t==='炮')return true;break}}
   nr+=dr;nc+=dc}}
 for(const[dr,dc]of[[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]]){
  const nr=gr+dr,nc=gc+dc;if(!IB(nr,nc,10,9))continue;const t=b[nr*9+nc];
  if(!t||t.p!==foe||t.t!=='馬')continue;
  const lr=nr+(Math.abs(dr)===2?-dr/2:0),lc=nc+(Math.abs(dc)===2?-dc/2:0);
  if(!b[lr*9+lc])return true} // 馬腿沒被蹩
 const fd=foe===0?-1:1; // 敵兵前進方向
 const front=IB(gr-fd,gc,10,9)?b[(gr-fd)*9+gc]:null;
 if(front&&front.p===foe&&front.t==='兵')return true;
 for(const dc of[-1,1]){if(!IB(gr,gc+dc,10,9))continue;const t=b[gr*9+gc+dc];
  if(t&&t.p===foe&&t.t==='兵'&&(foe===0?gr<=4:gr>=5))return true} // 過河兵橫吃
 return false}
function xqPseudo(st,p){const out=[];st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,9);
 const add=(nr,nc)=>{if(!IB(nr,nc,10,9))return;const t=st.b[nr*9+nc];if(!t||t.p!==p)out.push({from:i,to:nr*9+nc})};
 if(pc.t==='車')out.push(...slideMoves(st,i,10,9,D4));
 else if(pc.t==='炮'){for(const[dr,dc]of D4){let nr=r+dr,nc=c+dc,screen=0;while(IB(nr,nc,10,9)){const t=st.b[nr*9+nc];if(!t){if(!screen)out.push({from:i,to:nr*9+nc})}else{if(!screen)screen=1;else{if(t.p!==p)out.push({from:i,to:nr*9+nc});break}}nr+=dr;nc+=dc}}}
 else if(pc.t==='馬'){for(const[dr,dc]of[[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]]){const lr=r+(Math.abs(dr)===2?dr/2:0),lc=c+(Math.abs(dc)===2?dc/2:0);if(IB(lr,lc,10,9)&&!st.b[lr*9+lc])add(r+dr,c+dc)}}
 else if(pc.t==='象'){for(const[dr,dc]of DIAG){const nr=r+dr*2,nc=c+dc*2;if(p===0&&nr<5)continue;if(p===1&&nr>4)continue;if(IB(nr,nc,10,9)&&!st.b[(r+dr)*9+c+dc])add(nr,nc)}}
 else if(pc.t==='士'){for(const[dr,dc]of DIAG){const nr=r+dr,nc=c+dc;if(nc>=3&&nc<=5&&(p===0?nr>=7:nr<=2))add(nr,nc)}}
 else if(pc.t==='將'){for(const[dr,dc]of D4){const nr=r+dr,nc=c+dc;if(nc>=3&&nc<=5&&(p===0?nr>=7:nr<=2))add(nr,nc)}
  // 將帥照面：同列無子相隔可飛將
  const dir=p===0?-1:1;let nr=r+dir;while(IB(nr,c,10,9)){const t=st.b[nr*9+c];if(t){if(t.t==='將'&&t.p!==p)out.push({from:i,to:nr*9+c});break}nr+=dir}}
 else if(pc.t==='兵'){add(r+(p===0?-1:1),c);if(p===0?r<=4:r>=5){add(r,c-1);add(r,c+1)}}
 });return out}
// 合法步：走完後自己將/帥不能被攻擊（被將軍只能解將、不能送將、不能造成照面）
function xqLegal(st,p){return xqPseudo(st,p).filter(m=>{
 const b=st.b.slice();b[m.to]=b[m.from];b[m.from]=null;return !xqInCheckB(b,p)})}
GAMES.push({id:'xiangqi',name:'象棋（明棋）',icon:'帥',cols:9,rows:10,theme:'wood',lineBoard:true,river:true,desc:'楚河漢界，將軍提示・絕殺獲勝',
rules:'車直行、馬走日（蹩馬腿）、象走田（塞象眼）不過河、士斜走九宮、將直走九宮、炮隔一子吃、兵過河可橫走。將帥不可照面。被將軍時畫面會提示，且只能走能解將的步；無步可解（絕殺/困斃）判負。同一局面重複出現三次判和，避免來回走棋。',
init(){const b=emptyB(90);const back=['車','馬','象','士','將','士','象','馬','車'],val={'車':90,'馬':45,'炮':45,'象':20,'士':20,'將':1000,'兵':10};
 back.forEach((t,c)=>{b[c]={p:1,t,g:t,v:val[t]};b[81+c]={p:0,t,g:{'將':'帥','象':'相','士':'仕','車':'俥','馬':'傌'}[t]||t,v:val[t]}});
 [1,7].forEach(c=>{b[18+c]={p:1,t:'炮',g:'炮',v:45};b[63+c]={p:0,t:'炮',g:'炮',v:45}});
 [0,2,4,6,8].forEach(c=>{b[27+c]={p:1,t:'兵',g:'卒',v:10};b[54+c]={p:0,t:'兵',g:'兵',v:10}});
 const repHist={};repHist[xqHash(b,0)]=1;
 return{b,turn:0,last:[],winner:null,check:null,repHist,repCount:1}},
moves(st,p){return xqLegal(st,p)},
inCheck(st,p){return xqInCheckB(st.b,p)},
apply(st,m){const r=applyMove(st,m);const s=r.state;
 if(r.captured.some(c=>c.piece.t==='將')){s.winner=st.turn;s.check=null;return r}
 const opp=1-st.turn;
 s.check=xqInCheckB(s.b,opp)?opp:null;
 // 重複局面計數（同局面+同輪次）
 s.repHist=s.repHist||{};const h=xqHash(s.b,s.turn);
 s.repHist[h]=(s.repHist[h]||0)+1;s.repCount=s.repHist[h];
 if(!xqLegal(s,opp).length){s.winner=st.turn;
  s.msg=s.check===opp?'絕殺！對方無步可解將':'困斃！對方無路可走';return r}
 if(s.repCount>=3){s.winner=-1;s.msg='同一局面重複三次，判和（避免來回走棋）'}
 else if(s.repCount===2)s.msg='⚠ 局面已重複，再重複一次判和';
 return r},
score:advScore(9,10),cell:(c)=>c?figSVG(c.t,c.p,c.g):''});
// ---------- 2 西洋棋 ----------
GAMES.push({id:'chess',name:'西洋棋',icon:'♟',cols:8,rows:8,theme:'check',desc:'吃掉對方國王獲勝（簡化：無王車易位/吃過路兵，兵升變皇后）',
rules:'兵前進斜吃（首步可走兩格）、馬L形、象斜行、車直行、后八方、王一格，兵到底線升變皇后。簡化：無王車易位、無吃過路兵、不判將軍/逼和，吃掉國王獲勝。',
init(){const b=emptyB(64),back=['R','N','B','Q','K','B','N','R'],g={K:'♚',Q:'♛',R:'♜',B:'♝',N:'♞',P:'♟'},v={K:1000,Q:90,R:50,B:32,N:30,P:10};
 back.forEach((t,c)=>{b[c]={p:1,t,g:g[t],v:v[t]};b[56+c]={p:0,t,g:g[t],v:v[t]};b[8+c]={p:1,t:'P',g:g.P,v:10};b[48+c]={p:0,t:'P',g:g.P,v:10}});
 return{b,turn:0,last:[],winner:null}},
moves(st,p){const out=[];st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,8);
 if(pc.t==='P'){const d=p===0?-1:1,start=p===0?6:1;const one=(r+d)*8+c;if(IB(r+d,c,8,8)&&!st.b[one]){out.push({from:i,to:one});const two=(r+2*d)*8+c;if(r===start&&!st.b[two])out.push({from:i,to:two})}
  for(const dc of[-1,1]){const nr=r+d,nc=c+dc;if(IB(nr,nc,8,8)){const t=st.b[nr*8+nc];if(t&&t.p!==p)out.push({from:i,to:nr*8+nc})}}}
 else if(pc.t==='N')out.push(...stepMoves(st,i,8,8,[[-2,-1],[-2,1],[2,-1],[2,1],[-1,-2],[-1,2],[1,-2],[1,2]]));
 else if(pc.t==='B')out.push(...slideMoves(st,i,8,8,DIAG));
 else if(pc.t==='R')out.push(...slideMoves(st,i,8,8,D4));
 else if(pc.t==='Q')out.push(...slideMoves(st,i,8,8,D8));
 else if(pc.t==='K')out.push(...stepMoves(st,i,8,8,D8));
 });return out},
apply(st,m){const r=applyMove(st,m);const pc=r.state.b[m.to];if(pc&&pc.t==='P'&&(Math.floor(m.to/8)===0||Math.floor(m.to/8)===7)){pc.t='Q';pc.g='♛';pc.v=90}
 if(r.captured.some(c=>c.piece.t==='K'))r.state.winner=st.turn;return r},
score:advScore(8,8),cell:(c)=>c?`<span class="piece chess ${c.p?'bp':'wp'}">${c.g}</span>`:''});
// ---------- 3 圍棋 9路 ----------
function goGroup(b,i){const me=b[i],seen=new Set([i]),stack=[i],libs=new Set();while(stack.length){const j=stack.pop(),[r,c]=RC(j,9);for(const[dr,dc]of D4){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,9,9))continue;const k=nr*9+nc;if(!b[k])libs.add(k);else if(b[k].p===me.p&&!seen.has(k)){seen.add(k);stack.push(k)}}}return{stones:[...seen],libs:libs.size}}
GAMES.push({id:'go',name:'圍棋（9路）',icon:'⚫',cols:9,rows:9,theme:'wood',lineBoard:true,desc:'圍地吃子，雙方停一手結算（簡化計分）',
rules:'輪流落子，無氣的棋被提掉；禁下無氣自殺點與劫爭回提點。按「停一手」，雙方連續停手結算。簡化計分：棋子數+提子數多者勝（無貼目、領地僅比數面板估計）。',
init(){return{b:emptyB(81),turn:0,last:[],winner:null,extra:{caps:[0,0],passes:0,prevHash:''}}},
moves(st,p){const out=placeMoves(st,p);out.forEach(m=>m.place={p,t:'stone',g:p?'○':'●',v:10});out.push({pass:true});return out},
apply(st,m){const s=CL(st);const hash=b=>b.map(c=>c?c.p:'.').join('');
 if(m.pass){s.extra.prevHash=hash(s.b);s.extra.passes++;s.turn=1-s.turn;s.last=[];if(s.extra.passes>=2){const cnt=[0,0];s.b.forEach(c=>{if(c)cnt[c.p]++});const sc=[cnt[0]+s.extra.caps[0],cnt[1]+s.extra.caps[1]];s.winner=sc[0]===sc[1]?-1:(sc[0]>sc[1]?0:1);s.msg=`結算 ${sc[0]} : ${sc[1]}`}return{state:s,captured:[]}}
 s.extra.passes=0;s.b[m.to]={p:st.turn,t:'stone',g:st.turn?'○':'●',v:10};const cap=[];const[r,c]=RC(m.to,9);
 for(const[dr,dc]of D4){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,9,9))continue;const j=nr*9+nc;if(s.b[j]&&s.b[j].p!==st.turn){const g=goGroup(s.b,j);if(g.libs===0)g.stones.forEach(k=>{cap.push({idx:k,piece:s.b[k]});s.b[k]=null})}}
 if(goGroup(s.b,m.to).libs===0){s.b[m.to]=null;s.msg='禁著點：不能下在無氣處';return{state:s,captured:[],invalid:true}}
 if(st.extra&&st.extra.prevHash&&hash(s.b)===st.extra.prevHash){s.msg='劫爭禁著：不能立即回提';return{state:s,captured:[],invalid:true}}
 s.extra.prevHash=hash(st.b);
 s.extra.caps[st.turn]+=cap.length;s.last=[m.to];s.turn=1-s.turn;return{state:s,captured:cap}},
score(st,p){let s=(st.extra.caps[p]-st.extra.caps[1-p])*30;const seen=new Set();
 st.b.forEach((c,i)=>{if(!c){ // 空點被單方包圍=眼/地
   const[r0,c0]=RC(i,9);const nbAll=D4.map(([dr,dc])=>{const nr=r0+dr,nc=c0+dc;return IB(nr,nc,9,9)?st.b[nr*9+nc]:undefined});
   const nb=nbAll.filter(Boolean);
   if(nb.length>=3&&nb.length===nbAll.filter(x=>x!==undefined).length&&nb.every(x=>x.p===nb[0].p))s+=(nb[0].p===p?8:-8);return}
  s+=(c.p===p?10:-10);
  if(seen.has(i))return;const g=goGroup(st.b,i);g.stones.forEach(k=>seen.add(k));
  const lib=g.libs,sign=c.p===p?1:-1;
  s+=sign*(lib===1?-60*g.stones.length:lib===2?-8*g.stones.length:Math.min(lib,6)*2); // 打吃危機/救子
 });return s},
cell:(c,i)=>c?`<span class="stone ${c.p?'white':'black'}"></span>`:([20,24,40,56,60].includes(i)?'<span class="starPt"></span>':'')});
// ---------- 4 五子棋 / 14 六子棋 ----------
function connectGame(id,name,n,size,note){return{id,name,icon:'●',cols:size,rows:size,theme:'wood',lineBoard:true,desc:`先連成${n}子獲勝${note?'（'+note+'）':''}`,
rules:`輪流落子，先在直/橫/斜連成${n}子者勝。${note||''}`,
init(){return{b:emptyB(size*size),turn:0,last:[],winner:null}},
moves(st,p){const near=new Set();let any=false;st.b.forEach((c,i)=>{if(c){any=true;const[r,cc]=RC(i,size);for(let dr=-2;dr<=2;dr++)for(let dc=-2;dc<=2;dc++)if(IB(r+dr,cc+dc,size,size)&&!st.b[(r+dr)*size+cc+dc])near.add((r+dr)*size+cc+dc)}});
 const cells=any?[...near]:[Math.floor(size*size/2)];return cells.map(i=>({to:i,place:{p,t:'stone',g:p?'○':'●',v:10}}))},
apply(st,m){const r=applyMove(st,m);if(lineWin(r.state.b,size,size,m.to,n))r.state.winner=st.turn;else if(r.state.b.every(c=>c))r.state.winner=-1;return r},
score(st,p){return lineScore(st,p,size,size,n)},
cell:(c,i)=>c?`<span class="stone ${c.p?'white':'black'}"></span>`:((size===13&&[42,48,84,120,126].includes(i))?'<span class="starPt"></span>':'')}}
GAMES.push(connectGame('gomoku','五子棋',5,13,'13路自由式，長連也勝、無禁手'));GAMES[GAMES.length-1].icon='五';
// ---------- 5 黑白棋 ----------
function reversiFlips(b,i,p){const[r,c]=RC(i,8),out=[];for(const[dr,dc]of D8){const line=[];let nr=r+dr,nc=c+dc;while(IB(nr,nc,8,8)){const t=b[nr*8+nc];if(!t)break;if(t.p!==p)line.push(nr*8+nc);else{out.push(...line);break}nr+=dr;nc+=dc}}return out}
GAMES.push({id:'reversi',name:'黑白棋',icon:'◐',cols:8,rows:8,theme:'green',desc:'夾住翻轉對方棋子，子多者勝',
rules:'下在能夾住對方棋子的位置，被夾的棋翻成你的顏色。無處可下自動跳過，盤滿子多者勝。',
init(){const b=emptyB(64);b[27]={p:1,t:'s',v:10};b[28]={p:0,t:'s',v:10};b[35]={p:0,t:'s',v:10};b[36]={p:1,t:'s',v:10};return{b,turn:0,last:[],winner:null}},
moves(st,p){const out=[];st.b.forEach((c,i)=>{if(!c&&reversiFlips(st.b,i,p).length)out.push({to:i,place:{p,t:'s',v:10}})});return out.length?out:[{pass:true}]},
apply(st,m){const s=CL(st);if(m.pass){s.turn=1-s.turn;if(!this.moves(s,s.turn).length||this.moves(s,s.turn)[0].pass){const cnt=[0,0];s.b.forEach(c=>{if(c)cnt[c.p]++});s.winner=cnt[0]===cnt[1]?-1:(cnt[0]>cnt[1]?0:1);s.msg=`黑 ${cnt[0]} : 白 ${cnt[1]}`}return{state:s,captured:[]}}
 const flips=reversiFlips(s.b,m.to,st.turn);s.b[m.to]={p:st.turn,t:'s',v:10};const cap=flips.map(i=>({idx:i,piece:{p:1-st.turn,t:'s'}}));flips.forEach(i=>s.b[i].p=st.turn);
 s.last=[m.to];s.turn=1-s.turn;if(s.b.every(c=>c)){const cnt=[0,0];s.b.forEach(c=>cnt[c.p]++);s.winner=cnt[0]===cnt[1]?-1:(cnt[0]>cnt[1]?0:1);s.msg=`黑 ${cnt[0]} : 白 ${cnt[1]}`}return{state:s,captured:cap}},
score(st,p){const W=[500,-60,40,25,25,40,-60,500,-60,-120,5,5,5,5,-120,-60,40,5,25,10,10,25,5,40,25,5,10,2,2,10,5,25,25,5,10,2,2,10,5,25,40,5,25,10,10,25,5,40,-60,-120,5,5,5,5,-120,-60,500,-60,40,25,25,40,-60,500];
 let s=0,discs=0;st.b.forEach((c,i)=>{if(!c)return;discs++;s+=(c.p===p?1:-1)*(W[i]+ (discs>52?10:1))});
 // 角被佔後鄰格不再是壞位
 [[0,1,8,9],[7,6,14,15],[56,48,49,57],[63,54,55,62]].forEach(([corner,...adj])=>{if(st.b[corner])adj.forEach(i=>{if(st.b[i])s+=(st.b[i].p===p?1:-1)*70})});
 // 行動力：可下點多者優（近似，不遞迴呼叫 moves 以免搜尋爆炸時重算 flips 太多次仍可接受 64格）
 try{const my=this.moves(st,p),op=this.moves(st,1-p);
  const myN=my[0]&&my[0].pass?0:my.length,opN=op[0]&&op[0].pass?0:op.length;
  s+=(myN-opN)*14;if(opN===0&&myN>0)s+=180;if(myN===0&&opN>0)s-=180}catch(e){}
 return s},
cell:(c)=>c?`<span class="stone ${c.p?'white':'black'}"></span>`:''});
// ---------- 6 西洋跳棋 ----------
GAMES.push({id:'checkers',name:'西洋跳棋',icon:'⛀',cols:8,rows:8,theme:'check',desc:'跳吃對方棋子，吃光或困死對方獲勝',
rules:'美式跳棋：兵向前斜走一格、向前跳過相鄰敵棋吃掉它，可連跳；走到對面底線「升王線」（棋盤上下兩端標示）升王，王可四向斜走/跳吃，升王當回合結束。簡化：不強制吃子。',
init(){const b=emptyB(64);for(let r=0;r<3;r++)for(let c=0;c<8;c++)if((r+c)%2)b[r*8+c]={p:1,t:'m',g:'⛂',v:10};
 for(let r=5;r<8;r++)for(let c=0;c<8;c++)if((r+c)%2)b[r*8+c]={p:0,t:'m',g:'⛀',v:10};return{b,turn:0,last:[],winner:null}},
moves(st,p){const out=[];st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,8);const dirs=pc.king?DIAG:(p===0?[[-1,-1],[-1,1]]:[[1,-1],[1,1]]);
 for(const[dr,dc]of dirs){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,8,8))continue;const j=nr*8+nc;
  if(!st.b[j])out.push({from:i,to:j});
  else if(st.b[j].p!==p){const lr=r+2*dr,lc=c+2*dc;if(IB(lr,lc,8,8)&&!st.b[lr*8+lc])out.push({from:i,to:lr*8+lc,capture:j})}}});return out},
apply(st,m){const s=CL(st),cap=[];if(m.capture!==undefined){cap.push({idx:m.capture,piece:s.b[m.capture]});s.b[m.capture]=null}
 s.b[m.to]=s.b[m.from];s.b[m.from]=null;const r=Math.floor(m.to/8);
 const promoted=(r===0||r===7)&&!s.b[m.to].king;
 if(r===0||r===7){s.b[m.to].king=true;s.b[m.to].v=25}
 // 連跳：同一棋還能吃則不換手（升王當回合結束，不連跳）
 let again=false;if(cap.length&&!promoted){const[rr,cc]=RC(m.to,8);const dirs=s.b[m.to].king?DIAG:(st.turn===0?[[-1,-1],[-1,1]]:[[1,-1],[1,1]]);
  for(const[dr,dc]of dirs){const nr=rr+dr,nc=cc+dc,lr=rr+2*dr,lc=cc+2*dc;if(IB(lr,lc,8,8)&&s.b[nr*8+nc]&&s.b[nr*8+nc].p!==st.turn&&!s.b[lr*8+lc])again=true}}
 s.last=[m.from,m.to];s.turn=again?st.turn:1-st.turn;
 if(!s.b.some(c=>c&&c.p===1-st.turn))s.winner=st.turn;
 else if(!again&&!this.moves(s,s.turn).length)s.winner=st.turn;
 return{state:s,captured:cap}},
score(st,p){let s=0;st.b.forEach((c,i)=>{if(!c)return;const r=Math.floor(i/8),cc=i%8;
  const adv=c.p===0?(7-r):r;let v=c.king?32:12+adv*1.6+(cc>1&&cc<6?1.5:0);
  if(!c.king&&(r===0||r===7))v+=2; // 守底線防對方升王
  s+=(c.p===p?1:-1)*v});return s},
cell:(c,i)=>{const r=Math.floor(i/8);const tag=(r===0||r===7)?'<span class="destTag">升王線</span>':'';
 return tag+(c?`<span class="stone ${c.p?'white':'black'}">${c.king?'♛':''}</span>`:'')},
cellClass:(c,i)=>{const r=Math.floor(i/8);return (r===0||r===7)?'promoRow':''}});
// ---------- 7 中國跳棋（簡化） ----------
GAMES.push({id:'halma',name:'中國跳棋（簡化）',icon:'✦',cols:9,rows:9,theme:'wood',desc:'把6子跳進左上紅色🏁終點營地（簡化方形棋盤）',
rules:'簡化方形棋盤：八方向走一格，或跳過相鄰棋子落入其後空格（一次一跳、換手）。你的終點是左上角紅色🏁營地，對方終點是右下角營地（棋盤已標示）。先把6子全進自己終點營地者勝。',
init(){const b=emptyB(81);const camp=[[0,0],[0,1],[0,2],[1,0],[1,1],[2,0]];
 camp.forEach(([r,c])=>{b[r*9+c]={p:1,t:'m',v:10};b[(8-r)*9+(8-c)]={p:0,t:'m',v:10}});return{b,turn:0,last:[],winner:null}},
moves(st,p){const out=[];st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,9);
 for(const[dr,dc]of D8){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,9,9))continue;
  if(!st.b[nr*9+nc])out.push({from:i,to:nr*9+nc});
  else{const lr=r+2*dr,lc=c+2*dc;if(IB(lr,lc,9,9)&&!st.b[lr*9+lc])out.push({from:i,to:lr*9+lc,jump:true})}}});return out},
apply(st,m){const r=applyMove(st,m);const camp0=[[0,0],[0,1],[0,2],[1,0],[1,1],[2,0]],camp1=camp0.map(([a,b])=>[8-a,8-b]);
 const done=(camp,p)=>camp.every(([a,b])=>r.state.b[a*9+b]&&r.state.b[a*9+b].p===p);
 if(done(camp0,0))r.state.winner=0;else if(done(camp1,1))r.state.winner=1;return r},
score(st,p){let s=0;st.b.forEach((c,i)=>{if(!c)return;const[r,cc]=RC(i,9);const d=c.p===0?(r+cc):(16-r-cc);s+=(c.p===p?1:-1)*(30-d)});return s},
cell:(c,i)=>{const[r,cc]=RC(i,9);const target=r+cc<=2,home=r+cc>=14;
 const tag=target?'<span class="destTag red">🏁終點</span>':home?'<span class="destTag">出發營</span>':'';
 return tag+(c?`<span class="stone ${c.p?'white':'black'}"></span>`:((target||home)?'<span class="camp"></span>':''))},
cellClass:(c,i)=>{const[r,cc]=RC(i,9);return r+cc<=2?'halmaTarget':r+cc>=14?'halmaHome':''}});
// ---------- 8 軍棋（陸軍棋正式規則重做 v1.1.0） ----------
// 棋盤 5列x12行，雙方各6行30點：23兵站+5行營+2大本營；前線三條鐵路通道（左/中/右），山界不可越
function junqiTerrain(i){const r=Math.floor(i/5),c=i%5;const half=r<6?1:0;const f=half===1?5-r:r-6;
 const camp=[[1,1],[1,3],[2,2],[3,1],[3,3]].some(([a,b])=>a===f&&b===c);
 const hq=f===5&&(c===1||c===3);
 const rail=f===0||f===4||c===0||c===4;
 return{r,c,half,f,camp,hq,rail}}
function junqiStepOK(a,b){const A=junqiTerrain(a),B=junqiTerrain(b);
 if(Math.abs(A.r-B.r)+Math.abs(A.c-B.c)!==1)return false;
 if((A.r===5&&B.r===6)||(A.r===6&&B.r===5))return A.c===0||A.c===2||A.c===4; // 山界：僅左中右鐵路可越
 return true}
function junqiDeploy(b,p){const pts=[];for(let i=0;i<60;i++){const t=junqiTerrain(i);
  if(t.half===p&&!t.camp)pts.push(i)}
 const sh=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
 const take=pred=>{const cand=sh(pts.filter(i=>!b[i]&&pred(junqiTerrain(i))));return cand[0]};
 const put=(t,v,pred)=>{const i=take(pred);b[i]={p,t,g:t,v}};
 put('軍旗',0,t=>t.hq);
 put('地雷',5,t=>t.f===5&&t.c===2);                          // 護旗雷守大本營之間
 for(let k=0;k<2;k++)put('地雷',5,t=>t.f>=4&&!t.hq);       // 地雷只在最後兩排
 for(let k=0;k<2;k++)put('炸彈',5,t=>t.f>=1&&!t.hq);       // 炸彈不在第一排（鋒線）
 const ranks=[['司令',90],['軍長',80],['師長',70],['師長',70],['旅長',60],['旅長',60],
  ['團長',50],['團長',50],['營長',40],['營長',40],['連長',30],['連長',30],['連長',30],
  ['排長',20],['排長',20],['排長',20],['工兵',10],['工兵',10],['工兵',10]];
 sh(ranks).forEach(([t,v])=>put(t,v,t=>!t.hq||true));
 // 上面 put 可能佔用另一大本營（合法：護旗子可進大本營但凍結）；確保25子全放下
 return b}
GAMES.push({id:'junqi',name:'軍棋（陸軍棋）',icon:'🎖',cols:5,rows:12,theme:'junqi',desc:'25子暗置布陣，鐵路行營大本營，奪軍旗獲勝',
rules:'正式陸軍棋：每方25子（司令1軍長1師長2旅長2團長2營長2連長3排長3工兵3炸彈2地雷3軍旗1），暗置布陣（自動合法布陣，開戰前可按「重新布陣」）。布陣限制：軍旗在大本營、地雷在最後兩排、炸彈不在鋒線、行營（圓圈）留空。公路一格（行營四周可斜走）；鐵路（粗線）直線任意格、不可轉彎，工兵可沿鐵路任意轉彎；前線只有左/中/右三條鐵路可越山界。行營內棋子不可被攻擊；進入大本營的棋子凍結不可再動；地雷軍旗不可移動。軍銜大吃小、同級同歸於盡；炸彈與任何敵棋同歸於盡；地雷只有工兵能挖（工兵存活）、炸彈可炸雷同歸、其他棋碰雷陣亡地雷保留。司令陣亡亮出軍旗位置。奪軍旗或對方無棋可走獲勝，連續70步無吃子判和。',
init(){const b=emptyB(60);junqiDeploy(b,1);junqiDeploy(b,0);
 return{b,turn:0,last:[],winner:null,extra:{noCap:0,flagSeen:[false,false],started:false}}},
redeploy(st,p){const s=CL(st);for(let i=0;i<60;i++)if(s.b[i]&&s.b[i].p===p)s.b[i]=null;
 junqiDeploy(s.b,p);s.last=[];return s},
moves(st,p){const out=[];const seen=new Set();
 const add=(from,to)=>{const k=from+'>'+to;if(!seen.has(k)){seen.add(k);out.push({from,to})}};
 const canLand=(i,to)=>{const t=st.b[to];if(!t)return true;
  if(t.p===p)return false;
  if(junqiTerrain(to).camp)return false; // 行營保護
  return true};
 st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;
  if(pc.t==='地雷'||pc.t==='軍旗')return;
  if(junqiTerrain(i).hq)return; // 大本營凍結
  const{r,c}=junqiTerrain(i);
  // 公路一格（正交；行營相關斜線）
  for(const[dr,dc]of D8){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,12,5))continue;const to=nr*5+nc;
   if(dr!==0&&dc!==0&&!junqiTerrain(i).camp&&!junqiTerrain(to).camp)continue;
   if((r===5&&nr===6)||(r===6&&nr===5)){if(dr!==0&&dc!==0)continue;if(!junqiStepOK(i,to))continue}
   if(canLand(i,to))add(i,to)}
  // 鐵路直線任意格
  if(junqiTerrain(i).rail){
   for(const[dr,dc]of D4){let nr=r+dr,nc=c+dc,prev=i;
    while(IB(nr,nc,12,5)){const to=nr*5+nc;
     if(!junqiTerrain(to).rail)break;
     if(!junqiStepOK(prev,to))break;
     if(st.b[to]){if(canLand(i,to))add(i,to);break}
     add(i,to);prev=to;nr+=dr;nc+=dc}}
   // 工兵沿鐵路任意轉彎（BFS，不可穿子）
   if(pc.t==='工兵'){const vis=new Set([i]),q=[i];
    while(q.length){const cur=q.shift(),cr=Math.floor(cur/5),cc=cur%5;
     for(const[dr,dc]of D4){const nr=cr+dr,nc=cc+dc;if(!IB(nr,nc,12,5))continue;const to=nr*5+nc;
      if(vis.has(to)||!junqiTerrain(to).rail||!junqiStepOK(cur,to))continue;
      vis.add(to);
      if(st.b[to]){if(canLand(i,to))add(i,to)}
      else{add(i,to);q.push(to)}}}}
  }});
 return out},
apply(st,m){const s=CL(st);if(!s.extra)s.extra={noCap:0,flagSeen:[false,false]};
 const atk=s.b[m.from],def=s.b[m.to],cap=[];
 s.extra.started=true;
 const killAtk=()=>cap.push({idx:m.from,piece:CL(atk)});
 const killDef=()=>cap.push({idx:m.to,piece:CL(def)});
 const commanderCheck=pc=>{if(pc&&pc.t==='司令'){s.extra.flagSeen[pc.p]=true;
   s.msg=(pc.p===0?'🔴':'🔵')+'司令陣亡，軍旗位置亮出！'}};
 if(def){
  if(def.t==='軍旗'){killDef();commanderCheck(def);s.b[m.to]=atk;s.b[m.from]=null;s.winner=st.turn;s.msg='🚩 奪下軍旗！'}
  else if(atk.t==='炸彈'||def.t==='炸彈'){killDef();killAtk();commanderCheck(def);commanderCheck(atk);s.b[m.to]=null;s.b[m.from]=null}
  else if(def.t==='地雷'){
   if(atk.t==='工兵'){killDef();s.b[m.to]=atk;s.b[m.from]=null;s.msg='⛏ 工兵挖掉地雷'}
   else{killAtk();commanderCheck(atk);s.b[m.from]=null;s.msg='💣 踩到地雷陣亡，地雷保留'}}
  else if(atk.v>def.v){killDef();commanderCheck(def);s.b[m.to]=atk;s.b[m.from]=null}
  else if(atk.v===def.v){killDef();killAtk();commanderCheck(def);commanderCheck(atk);s.b[m.to]=null;s.b[m.from]=null}
  else{killAtk();commanderCheck(atk);s.b[m.from]=null}
 }else{s.b[m.to]=atk;s.b[m.from]=null}
 s.extra.noCap=cap.length?0:(s.extra.noCap||0)+1;
 s.last=[m.from,m.to];s.turn=1-st.turn;
 if(s.winner===null||s.winner===undefined){
  if(s.extra.noCap>=70){s.winner=-1;s.msg='連續70步無吃子，和局'}
  else if(!this.moves(s,s.turn).length){s.winner=st.turn;s.msg='對方無棋可走'}}
 return{state:s,captured:cap}},
score(st,p){let s=0;st.b.forEach((c,i)=>{if(!c)return;const t=junqiTerrain(i);
  // 敵棋暗置：以期望值計，不透視；己棋實際值
  const v=c.p===p?(c.t==='軍旗'?0:c.v):34;
  let pos=0;
  if(c.p===p&&c.t!=='地雷'&&c.t!=='軍旗'){
   const prog=p===0?(11-t.r):t.r; // 向對方大本營推進
   pos=prog*0.9+(t.camp?4:0)+(c.t==='工兵'?6:0)}
  s+=(c.p===p?1:-1)*(v+pos)});return s},
cellClass:(c,i)=>{const t=junqiTerrain(i);
 return [t.camp?'jqCamp':'',t.hq?'jqHQ':'',t.rail?'jqRail':'',
  (t.r===5||t.r===6)?'jqFront':''].filter(Boolean).join(' ')},
cell:(c,i,st,viewer)=>{const t=junqiTerrain(i);
 const terr=t.camp?'<span class="terrLabel campL">行營</span>':t.hq?'<span class="terrLabel hqL">大本營</span>'
  :t.rail?'<span class="terrLabel railL">鐵路</span>':'';
 if(!c)return terr;
 if(c.p!==viewer){const seen=c.t==='軍旗'&&st&&st.extra&&st.extra.flagSeen&&st.extra.flagSeen[c.p];
  return terr+`<span class="tile stand3d back junqiTile">${seen?'🚩':'軍'}</span>`}
 const badge=c.t==='軍旗'?'🚩':c.t==='地雷'?'💣':c.t==='炸彈'?'🧨':'★'.repeat(Math.max(1,Math.round(c.v/30)));
 return terr+`<span class="tile stand3d junqiTile ${c.p?'bp':'rp'}"><span class="picon badge">${badge}</span><span class="pchar">${c.g}</span></span>`}});

// ---------- 9 暗棋 ----------
GAMES.push({id:'banqi',name:'暗棋',icon:'暗',cols:8,rows:4,theme:'wood',desc:'台灣暗棋：先翻定色、炮隔一子跳吃、兵卒可吃將帥',
rules:'開局不分紅黑：先手翻開第一顆棋，翻到的顏色就是先手的顏色，對方為另一色（先翻定色）。之後點暗棋翻開，或走一格。大小：將>士>象>車>馬>炮>兵，同級可吃；兵可吃將，將不可吃兵。一般棋只能吃相鄰已翻開的敵棋。炮平時走一格到空格、不能直接吃相鄰棋；吃子須與目標同行或同列、中間恰好隔一子（炮架可為任一棋，含未翻開）跳吃已翻開的敵棋，不受階級限制，隔零子或兩子以上不可，未翻開的棋不可作炮擊目標。吃光對方或對方無路可走獲勝；連續50手未翻棋未吃子判和。',
init(){const set=[['將',7],['士',6],['士',6],['象',5],['象',5],['車',4],['車',4],['馬',3],['馬',3],['炮',2],['炮',2],['兵',1],['兵',1],['兵',1],['兵',1],['兵',1]];
 const redG={'將':'帥','士':'仕','象':'相','車':'俥','馬':'傌','炮':'炮','兵':'兵'};
 const blkG={'將':'將','士':'士','象':'象','車':'車','馬':'馬','炮':'包','兵':'卒'};
 const all=[];set.forEach(([t,v])=>{all.push({p:1,t,g:blkG[t],v:v*10,hidden:true});all.push({p:0,t,g:redG[t],v:v*10,hidden:true})});
 for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
 return{b:all,turn:0,last:[],winner:null,extra:{started:false,noProgress:0,colors:[null,null]}}},
moves(st,p){const out=[];
 const colors=(st.extra&&st.extra.colors)||[null,null];
 const color=colors[p];
 if(color===null||color===undefined){ // 先翻定色：未定色前只能翻棋
  st.b.forEach((pc,i)=>{if(pc&&pc.hidden)out.push({flip:i})});return out}
 // 一般吃子階級：同級或較大可吃；兵(1)可吃將(7)，將不可吃兵
 const canEat=(av,tv)=>(av===1&&tv===7)||(av>=tv&&!(av===7&&tv===1));
 st.b.forEach((pc,i)=>{if(!pc)return;if(pc.hidden){out.push({flip:i});return}
 if(pc.p!==color)return;const[r,c]=RC(i,8);
 if(pc.t==='炮'){
  // 炮：平時上下左右走一格到空格，不能直接吃相鄰棋
  for(const[dr,dc]of D4){const nr=r+dr,nc=c+dc;if(IB(nr,nc,4,8)&&!st.b[nr*8+nc])out.push({from:i,to:nr*8+nc})}
  // 炮跳吃：同行/同列恰好隔一子（炮架任意棋，含未翻開），吃已翻開敵棋，不受階級限制
  for(const[dr,dc]of D4){let nr=r+dr,nc=c+dc,screens=0;
   while(IB(nr,nc,4,8)){const t=st.b[nr*8+nc];
    if(t){screens++;
     if(screens===2){if(!t.hidden&&t.p!==color)out.push({from:i,to:nr*8+nc});break}}
    nr+=dr;nc+=dc}}
  return}
 for(const[dr,dc]of D4){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,4,8))continue;const t=st.b[nr*8+nc];
  if(!t)out.push({from:i,to:nr*8+nc});
  else if(!t.hidden&&t.p!==color&&canEat(pc.v/10,t.v/10))out.push({from:i,to:nr*8+nc})}});return out},
apply(st,m){const s=CL(st);if(!s.extra)s.extra={noProgress:0,colors:[null,null]};
 if(!s.extra.colors)s.extra.colors=[null,null];
 if(m.flip!==undefined){s.b[m.flip].hidden=false;s.last=[m.flip];s.extra.noProgress=0;
  if(s.extra.colors[st.turn]===null){ // 先翻定色
   const col=s.b[m.flip].p;s.extra.colors[st.turn]=col;s.extra.colors[1-st.turn]=1-col;
   s.msg='先翻定色：先手翻到'+(col===0?'🔴紅方':'🟢黑方')+'，先手就是'+(col===0?'紅方':'黑方')+'、後手是'+(col===0?'黑方':'紅方')+'！點自己顏色的棋子可移動/吃子。'}
  s.turn=1-s.turn;return{state:s,captured:[]}}
 const r=applyMove(s,m);
 r.state.extra=r.state.extra||{noProgress:0,colors:[null,null]};
 r.state.extra.noProgress=r.captured.length?0:(r.state.extra.noProgress||0)+1;
 const oppColor=r.state.extra.colors?r.state.extra.colors[1-st.turn]:1-st.turn;
 if(!r.state.b.some(c=>c&&c.p===oppColor))r.state.winner=st.turn;
 else if(r.state.extra.noProgress>=50){r.state.winner=-1;r.state.msg='連續50手未翻棋未吃子，和局'}
 return r},
score(st,p){const colors=(st.extra&&st.extra.colors)||[null,null];const color=colors[p];
 if(color===null||color===undefined)return 0;
 let s=0;st.b.forEach(c=>{if(!c)return;const v=c.hidden?34:c.v;s+=(c.p===color?1:-1)*v});return s},
cell:(c)=>{if(!c)return'';if(c.hidden)return'<span class="piece wood3d disc back"><span class="pchar">?</span></span>';
 return figSVG(c.t,c.p,c.g)}});
// ---------- 10 鬥獸棋 ----------
GAMES.push({id:'jungle',name:'鬥獸棋',icon:'🦁',cols:7,rows:9,theme:'jungle',desc:'7×9獸級大吃小，鼠吃象、獅虎跳河，進對方獸穴獲勝',
rules:'象>獅>虎>豹>狼>狗>貓>鼠；鼠可吃象，象不可吃鼠。走一格吃同級或較小獸。河道（藍格）只有鼠可入，獅/虎可跳河（河中有鼠擋路不可跳）；陷阱（陷）上的敵獸無階級，任一獸可吃；水陸之間鼠不可互吃、河中鼠不可吃象。進對方獸穴（洞）或吃光對方獲勝，不可進自己獸穴。',
init(){const b=emptyB(63);const set=[[0,0,'獅',7],[0,6,'虎',6],[1,1,'狗',3],[1,5,'貓',2],[2,0,'鼠',1],[2,2,'豹',4],[2,4,'狼',5],[2,6,'象',8]];
 set.forEach(([r,c,t,v])=>{b[r*7+c]={p:1,t,g:t,v:v*10};b[(8-r)*7+(6-c)]={p:0,t,g:t,v:v*10}});
 return{b,turn:0,last:[],winner:null}},
moves(st,p){const out=[];
 const isRiver=(r,c)=>r>=3&&r<=5&&(c===1||c===2||c===4||c===5);
 const trapsOf=q=>q===1?[[0,2],[0,4],[1,3]]:[[8,2],[8,4],[7,3]]; // q方獸穴旁陷阱
 const canEat=(pc,t,tr,tc,fr,fc)=>{
  if(trapsOf(p).some(([a,b])=>a===tr&&b===tc))return true; // 敵獸在我方陷阱上無階級，任一可吃
  if(trapsOf(1-p).some(([a,b])=>a===fr&&b===fc))return false; // 自己在敵陷阱中階級歸零，吃不了任何獸
  if(isRiver(fr,fc)!==isRiver(tr,tc)&&!(pc.t==='鼠'&&t.t==='鼠'))return false; // 水陸互不能吃（鼠鼠例外）
  if(pc.t==='鼠'&&t.t==='象')return !isRiver(fr,fc);
  if(pc.t==='象'&&t.t==='鼠')return false;
  return pc.v>=t.v};
 st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,7);
 for(const[dr,dc]of D4){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,9,7))continue;
  if((p===0&&nr===8&&nc===3)||(p===1&&nr===0&&nc===3))continue; // 自己獸穴
  if(isRiver(nr,nc)&&pc.t!=='鼠'){
   // 獅/虎跳河：直線跳到對岸，河中有鼠擋路不可
   if(pc.t==='獅'||pc.t==='虎'){
    let lr=nr,lc=nc,blocked=false;
    while(IB(lr,lc,9,7)&&isRiver(lr,lc)){if(st.b[lr*7+lc])blocked=true;lr+=dr;lc+=dc}
    if(!blocked&&IB(lr,lc,9,7)){const t=st.b[lr*7+lc];
     if(!t)out.push({from:i,to:lr*7+lc});
     else if(t.p!==p&&canEat(pc,t,lr,lc,r,c))out.push({from:i,to:lr*7+lc})}}
   continue}
  const t=st.b[nr*7+nc];
  if(!t)out.push({from:i,to:nr*7+nc});
  else if(t.p!==p&&canEat(pc,t,nr,nc,r,c))out.push({from:i,to:nr*7+nc})}});return out},
apply(st,m){const r=applyMove(st,m);if(m.to===3&&st.turn===0){r.state.winner=0;r.state.msg='🏠 進入對方獸穴！'}
 if(m.to===59&&st.turn===1){r.state.winner=1;r.state.msg='🏠 進入對方獸穴！'}
 if(!r.state.b.some(c=>c&&c.p===1-st.turn))r.state.winner=st.turn;
 else if((r.state.winner===null||r.state.winner===undefined)&&!this.moves(r.state,r.state.turn).length){
  r.state.winner=st.turn;r.state.msg='對方無路可走'}
 return r},
score(st,p){let s=matScore(st,p);st.b.forEach((c,i)=>{if(!c)return;const[r,cc]=RC(i,7);
  const den=c.p===0?[0,3]:[8,3];const dist=Math.abs(r-den[0])+Math.abs(cc-den[1]);
  s+=(c.p===p?1:-1)*((12-dist)*3+(dist<=2?25:0))});return s},
cellClass:(c,i)=>{const[r,cc]=RC(i,7);
 if(i===3||i===59)return'jungleDen';
 if(r>=3&&r<=5&&(cc===1||cc===2||cc===4||cc===5))return'jungleRiver';
 if([[0,2],[0,4],[1,3],[8,2],[8,4],[7,3]].some(([a,b])=>a===r&&b===cc))return'jungleTrap';
 return''},
cell:(c,i)=>{const ic={'象':'🐘','獅':'🦁','虎':'🐯','豹':'🐆','狼':'🐺','狗':'🐶','貓':'🐱','鼠':'🐭'};
 const[r,cc]=RC(i,7);
 const terr=(i===3||i===59)?'<span class="terrLabel denL">獸穴</span>'
  :(r>=3&&r<=5&&(cc===1||cc===2||cc===4||cc===5))?'<span class="terrLabel riverL">河</span>'
  :([[0,2],[0,4],[1,3],[8,2],[8,4],[7,3]].some(([a,b])=>a===r&&b===cc)?'<span class="terrLabel trapL">陷阱</span>':'');
 const html=c?`<span class="tile stand3d jungleTile ${c.p?'bp':'rp'}"><span class="picon">${ic[c.t]||''}</span><span class="pchar">${c.g}<small class="rankNum">${c.v/10}</small></span></span>`:'';
 return terr+html}});
// ---------- 11 飛行棋（簡化） / 12 蛇梯棋 ----------
function raceGame(id,name,icon,track,desc,rules,special){return{id,name,icon,cols:10,rows:Math.ceil(track/10),theme:'race',desc,rules,
init(){return{b:emptyB(10*Math.ceil(track/10)),turn:0,last:[],winner:null,extra:{pos:[-1,-1],dice:0}}},
moves(st,p){return[{dice:true}]},
apply(st,m){const s=CL(st);const d=1+Math.floor(Math.random()*6);s.extra.dice=d;let pos=s.extra.pos[st.turn];
 pos=pos<0?d-1:pos+d;const cap=[];
 if(pos>track-1)pos=s.extra.pos[st.turn]; // 超過終點停留原地，須剛好到達
 if(pos===track-1)s.winner=st.turn;
 if(special&&special[pos]!==undefined){s.msg=`${pos+1} → ${special[pos]+1}`;pos=special[pos]}
 const opp=1-st.turn;
 if(pos>=0&&s.extra.pos[opp]===pos&&pos<track-1){cap.push({idx:pos,piece:{p:opp,t:'pawn'}});s.extra.pos[opp]=-1;s.msg='撞飛對方回起點！'}
 s.extra.pos[st.turn]=pos;s.b=emptyB(s.b.length);
 s.extra.pos.forEach((pp,pi)=>{if(pp>=0){if(s.b[pp])s.b[pp].both=true;else s.b[pp]={p:pi,t:'pawn',g:pi?'🔵':'🔴',v:10}}});
 s.last=pos>=0?[pos]:[];s.turn=d===6&&s.winner===null?st.turn:1-st.turn;
 return{state:s,captured:cap,dice:d}},
score(st,p){return (st.extra.pos[p]-st.extra.pos[1-p])*10},
cell:(c,i)=>{const sp=special&&special[i]!==undefined?(special[i]>i?'🪜':'🐍'):'';
 return `<span class="tracknum">${i+1}${sp}</span>`+(c?`<span class="pawn">${c.both?'🔴🔵':c.g}</span>`:'')}}}
// 飛行棋正式棋盤重做 v1.1.0：15x15十字盤、52格航線、雙人對角（紅/藍）、跳格/飛棋捷徑/終點跑道
const LUDO_TRACK=[[6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],
 [1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
 [8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],
 [13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]];
const LUDO_START=[0,26]; // 紅/藍起飛格在航線上的位置
const LUDO_BASE=[[[10,1],[10,4],[13,1],[13,4]],[[1,10],[1,13],[4,10],[4,13]]];
const LUDO_HOME=[[[7,1],[7,2],[7,3],[7,4],[7,5]],[[7,13],[7,12],[7,11],[7,10],[7,9]]];
function ludoIdx(p,prog,pawn){
 if(prog<0){const[r,c]=LUDO_BASE[p][pawn||0];return r*15+c}
 if(prog>=56)return 7*15+7;
 if(prog>=51){const[r,c]=LUDO_HOME[p][prog-51];return r*15+c}
 const[r,c]=LUDO_TRACK[(LUDO_START[p]+prog)%52];return r*15+c}
function ludoDest(p,prog,d){
 if(prog<0)return{prog:0,note:'起飛'};
 let np=prog+d,note='';
 if(np>56){np=112-np;note='超過終點反彈'} // 剛好到達，超過往回走
 if(np===56)note='抵達終點';
 if(np<=50&&np>0){
  if(np===16){np=32;note='✈ 飛棋捷徑！飛越對岸再跳4格'}
  else if(((LUDO_START[p]+np)%52)%4===(p===0?0:2)&&np+4<=50){np+=4;note='跳格！同色格前跳4格'}}
 return{prog:np,note}}
GAMES.push({id:'ludo',name:'飛行棋',icon:'✈',cols:15,rows:15,theme:'ludo',desc:'十字棋盤擲6起飛，跳格飛棋捷徑，4機全進終點勝',
rules:'正式飛行棋（雙人對角紅/藍）：每人4架飛機在基地，擲6起飛到起飛格並再擲一次；沿52格航線順時針前進，停在自己顏色格前跳4格（跳格）；停在✈捷徑格飛越棋盤到對岸再跳4格；停在對方飛機格把對方撞回基地（起飛格安全不撞）；繞一圈後進入自己顏色終點跑道，須剛好抵達中央終點，超過往回反彈。連續三次擲6該回合結束。4架全進終點獲勝。',
init(){const st={b:emptyB(225),turn:0,last:[],winner:null,
 extra:{pos:[[-1,-1,-1,-1],[-1,-1,-1,-1]],dice:0,pending:0,sixStreak:0}};
 this._rebuild(st);return st},
_rebuild(s){s.b=emptyB(225);s.extra.pos.forEach((arr,pi)=>arr.forEach((pos,k)=>{
  const idx=ludoIdx(pi,pos,k);
  if(!s.b[idx])s.b[idx]={p:pi,t:'pawn',g:pi?'🔵':'🔴',v:10,n:1};
  else if(s.b[idx].p===pi)s.b[idx].n++;else s.b[idx].both=true}))},
moves(st,p){const d=st.extra.pending;if(!d)return[{dice:true}];
 const out=[];st.extra.pos[p].forEach((pos,k)=>{if(pos>=56)return;
  if(pos<0){if(d!==6)return}
  const dest=ludoDest(p,pos,d);
  out.push({pawn:k,from:ludoIdx(p,pos,k),to:ludoIdx(p,dest.prog,k),
   fromProg:pos,toProg:dest.prog,note:dest.note,
   label:'飛機'+(k+1)+'：'+(pos<0?'🛫 起飛':dest.prog>=56?'🏁 進終點':(dest.note||'前進 '+d+' 格'))})});
 return out},
apply(st,m){const s=CL(st);
 if(m.dice){const d=1+Math.floor(Math.random()*6);s.extra.dice=d;
  s.extra.sixStreak=d===6?(s.extra.sixStreak||0)+1:0;
  if(s.extra.sixStreak>=3){s.extra.pending=0;s.extra.sixStreak=0;
   s.msg='連續三次擲6，本回合結束';s.turn=1-st.turn;this._rebuild(s);
   return{state:s,captured:[],dice:d}}
  s.extra.pending=d;
  const mv=this.moves(s,st.turn);
  if(!mv.length){s.extra.pending=0;s.msg=`擲出 ${d}，無飛機可走（擲6才能起飛）`;
   s.turn=d===6?st.turn:1-st.turn;if(d!==6)s.extra.sixStreak=0}
  else s.msg=`擲出 ${d}，選一架飛機走`;
  this._rebuild(s);return{state:s,captured:[],dice:d}}
 const d=s.extra.pending;s.extra.pending=0;
 const dest=ludoDest(st.turn,s.extra.pos[st.turn][m.pawn],d);
 s.extra.pos[st.turn][m.pawn]=dest.prog;
 const cap=[];let again=d===6;
 if(dest.note)s.msg=dest.note+(again?'，再擲一次':'');
 if(dest.prog>=56){again=true;s.msg='🏁 一架飛機進終點，再擲一次！'}
 else if(dest.prog<=50&&dest.prog>0){
  const myTrack=(LUDO_START[st.turn]+dest.prog)%52;
  const safe=myTrack===LUDO_START[0]||myTrack===LUDO_START[1];
  if(!safe)s.extra.pos[1-st.turn].forEach((pos,k)=>{
   if(pos>=0&&pos<=50&&(LUDO_START[1-st.turn]+pos)%52===myTrack){
    cap.push({idx:ludoIdx(1-st.turn,pos,k),piece:{p:1-st.turn,t:'pawn',g:st.turn?'🔴':'🔵'}});
    s.extra.pos[1-st.turn][k]=-1;again=true}});
  if(cap.length)s.msg='💥 撞飛對方回基地，再擲一次！'}
 if(s.extra.pos[st.turn].every(x=>x>=56))s.winner=st.turn;
 s.last=[ludoIdx(st.turn,dest.prog,m.pawn)];
 s.turn=again&&s.winner===null?st.turn:1-st.turn;
 if(s.turn!==st.turn)s.extra.sixStreak=0;
 this._rebuild(s);return{state:s,captured:cap}},
score(st,p){const prog=pl=>st.extra.pos[pl].reduce((a,pos)=>
  a+(pos<0?0:pos>=56?90:12+pos+(pos>=51?14:0)),0);
 return prog(p)-prog(1-p)},
cellClass:(c,i)=>{const r=Math.floor(i/15),cc=i%15;
 const ti=LUDO_TRACK.findIndex(([a,b])=>a*15+b===i);
 if(ti>=0)return'ludoTrack ludoC'+(ti%4);
 if(LUDO_HOME[0].some(([a,b])=>a===r&&b===cc)||(r===7&&cc===6))return'ludoHome0';
 if(LUDO_HOME[1].some(([a,b])=>a===r&&b===cc)||(r===7&&cc===8))return'ludoHome1';
 if(r===7&&cc===7)return'ludoCenter';
 if(r>=9&&cc<=5)return'ludoBase0';
 if(r<=5&&cc>=9)return'ludoBase1';
 if(r<=5&&cc<=5)return'ludoBaseY';
 if(r>=9&&cc>=9)return'ludoBaseG';
 return'ludoVoid'},
cell:(c,i)=>{const r=Math.floor(i/15),cc=i%15;let tag='';
 if(i===ludoIdx(0,0))tag='<span class="ludoTag">紅起飛</span>';
 else if(i===ludoIdx(1,0))tag='<span class="ludoTag">藍起飛</span>';
 else if(i===ludoIdx(0,16)||i===ludoIdx(1,16))tag='<span class="ludoTag">✈捷徑</span>';
 else if(r===7&&cc===7)tag='<span class="ludoTag big">🏁終點</span>';
 else if(r===7&&cc===3)tag='<span class="ludoTag">紅跑道→</span>';
 else if(r===7&&cc===11)tag='<span class="ludoTag">←藍跑道</span>';
 else if(r===11&&cc===2)tag='<span class="ludoTag big">🔴紅基地</span>';
 else if(r===3&&cc===11)tag='<span class="ludoTag big">🔵藍基地</span>';
 return tag+(c?`<span class="pawn ludoPawn">${c.both?'🔴🔵':c.g+(c.n>1?'×'+c.n:'')}</span>`:'')}});
const snakesGame=raceGame('snakes','蛇梯棋','🐍',100,'爬梯子、躲蛇頭，先到100獲勝','擲骰前進（不需擲6出發），梯子上升、蛇頭滑落，落在對方格子撞回起點（本遊戲規則），擲6再擲一次。須剛好到100，超過停留原地。',
 {3:21,8:30,19:37,27:83,39:58,50:66,62:80,70:90,16:6,46:25,48:10,55:52,63:59,86:23,92:72,94:74,98:77});
snakesGame.displayOrder=(()=>{const order=[];
 for(let b=9;b>=0;b--){const nums=[];for(let c=1;c<=10;c++)nums.push(b*10+c);
  if(b%2===1)nums.reverse();nums.forEach(n=>order.push(n-1))}return order})();
GAMES.push(snakesGame);
// ---------- 13 連四子 ----------
GAMES.push({id:'connect4',name:'連四子',icon:'🔴',cols:7,rows:6,theme:'blue',desc:'直落棋子，先連四獲勝',
rules:'點欄位落子，棋子掉到最底。直/橫/斜先連四者勝。',
init(){return{b:emptyB(42),turn:0,last:[],winner:null}},
moves(st,p){const out=[];for(let c=0;c<7;c++){for(let r=5;r>=0;r--){if(!st.b[r*7+c]){out.push({to:r*7+c,place:{p,t:'s',v:10}});break}}}return out},
apply(st,m){const r=applyMove(st,m);if(lineWin(r.state.b,6,7,m.to,4))r.state.winner=st.turn;else if(r.state.b.every(c=>c))r.state.winner=-1;return r},
score(st,p){return lineScore(st,p,6,7,4)},
cell:(c,i)=>{const arrow=i<7?'<span class="destTag">▼落子</span>':'';
 return arrow+(c?`<span class="stone ${c.p?'yellow':'red'}"></span>`:'<span class="hole"></span>')}});
GAMES.push(connectGame('connect6','六子棋（簡化）',6,13,'簡化：每回合下一子，正式六子棋每回合兩子'));
// ---------- 15 九子棋（磨坊） ----------
const MORRIS_PTS=[[0,0],[0,3],[0,6],[1,1],[1,3],[1,5],[2,2],[2,3],[2,4],[3,0],[3,1],[3,2],[3,4],[3,5],[3,6],[4,2],[4,3],[4,4],[5,1],[5,3],[5,5],[6,0],[6,3],[6,6]];
const MORRIS_ADJ={0:[1,9],1:[0,2,4],2:[1,14],3:[4,10],4:[1,3,5,7],5:[4,13],6:[7,11],7:[4,6,8],8:[7,12],9:[0,10,21],10:[3,9,11,18],11:[6,10,15],12:[8,13,17],13:[5,12,14,20],14:[2,13,23],15:[11,16],16:[15,17,19],17:[12,16],18:[10,19],19:[16,18,20,22],20:[13,19],21:[9,22],22:[19,21,23],23:[14,22]};
const MORRIS_MILLS=[[0,1,2],[3,4,5],[6,7,8],[9,10,11],[12,13,14],[15,16,17],[18,19,20],[21,22,23],[0,9,21],[3,10,18],[6,11,15],[1,4,7],[16,19,22],[8,12,17],[5,13,20],[2,14,23]];
function morrisMill(b,i){const me=b[i];if(!me)return false;const pt=MORRIS_PTS.findIndex(([r,c])=>r*7+c===i);if(pt<0)return false;
 return MORRIS_MILLS.some(m=>m.includes(pt)&&m.every(j=>{const k=MORRIS_PTS[j][0]*7+MORRIS_PTS[j][1];return b[k]&&b[k].p===me.p}))}
GAMES.push({id:'morris',name:'九子棋（磨坊）',icon:'◎',cols:7,rows:7,theme:'wood',desc:'連三成磨坊吃子，先下9子再移動',
rules:'先輪流下9子，再沿線移動一格；剩3子時可飛到任一空點。連成三子（磨坊）可吃對方一子（不可吃磨坊中棋，除非對方全在磨坊）。對方剩2子或無路可走獲勝。',
init(){const b=emptyB(49);return{b,turn:0,last:[],winner:null,extra:{placed:[0,0],remove:false}}},
moves(st,p){const idxOf=pt=>MORRIS_PTS[pt][0]*7+MORRIS_PTS[pt][1];
 if(st.extra.remove){const out=[];MORRIS_PTS.forEach((_,pt)=>{const c=st.b[idxOf(pt)];if(c&&c.p!==p&&!morrisMill(st.b,idxOf(pt)))out.push({remove:idxOf(pt)})});
  if(!out.length)MORRIS_PTS.forEach((_,pt)=>{const c=st.b[idxOf(pt)];if(c&&c.p!==p)out.push({remove:idxOf(pt)})});return out}
 if(st.extra.placed[p]<9){const out=[];MORRIS_PTS.forEach((_,pt)=>{if(!st.b[idxOf(pt)])out.push({to:idxOf(pt),place:{p,t:'m',v:10}})});return out}
 const out=[];const myCount=MORRIS_PTS.filter((_,pt)=>{const c=st.b[idxOf(pt)];return c&&c.p===p}).length;
 MORRIS_PTS.forEach((_,pt)=>{const c=st.b[idxOf(pt)];if(c&&c.p===p){
  if(myCount===3)MORRIS_PTS.forEach((_,q)=>{if(!st.b[idxOf(q)])out.push({from:idxOf(pt),to:idxOf(q)})}); // 飛行
  else MORRIS_ADJ[pt].forEach(q=>{if(!st.b[idxOf(q)])out.push({from:idxOf(pt),to:idxOf(q)})})}});return out},
apply(st,m){const s=CL(st),cap=[];
 if(m.remove!==undefined){cap.push({idx:m.remove,piece:s.b[m.remove]});s.b[m.remove]=null;s.extra.remove=false;s.last=[m.remove];s.turn=1-s.turn;
  const cnt=s.b.filter(c=>c&&c.p===s.turn).length;
  if(s.extra.placed[s.turn]>=9&&(cnt<3||!this.moves(s,s.turn).length))s.winner=st.turn;
  return{state:s,captured:cap}}
 const r=applyMove(s,m);const ns=r.state;
 if(m.place)ns.extra.placed[st.turn]++;
 ns.turn=st.turn; // 先檢查磨坊
 if(morrisMill(ns.b,m.to)){ns.extra.remove=true;ns.msg='磨坊！點對方一子吃掉'}
 else ns.turn=1-st.turn;
 if(ns.extra.placed[ns.turn]>=9&&!this.moves(ns,ns.turn).length&&!ns.extra.remove)ns.winner=st.turn;
 return{state:ns,captured:cap}},
score(st,p){let s=matScore(st,p)*3;
 MORRIS_MILLS.forEach(m=>{const cells=m.map(pt=>st.b[MORRIS_PTS[pt][0]*7+MORRIS_PTS[pt][1]]);
  const mine=cells.filter(c=>c&&c.p===p).length,opp=cells.filter(c=>c&&c.p===1-p).length,empty=cells.filter(c=>!c).length;
  if(mine===3)s+=90;else if(mine===2&&empty===1)s+=38; // 成磨坊/準磨坊
  if(opp===3)s-=90;else if(opp===2&&empty===1)s-=44}); // 擋對方磨坊略重
 if(st.extra.remove)s+=(st.turn===p?120:-120);
 return s},
cell:(c,i)=>{const isPt=MORRIS_PTS.some(([r,cc])=>r*7+cc===i);if(!isPt)return'';
 return c?`<span class="stone ${c.p?'white':'black'}"></span>`:'<span class="dot"></span>'}});
// ---------- 16 狐狸與鵝 ----------
GAMES.push({id:'fox',name:'狐狸與鵝',icon:'🦊',cols:7,rows:7,theme:'green',desc:'1隻狐狸跳吃13隻鵝，鵝圍困狐狸獲勝',
rules:'玩家1操控狐狸（先手），八方向走一格或跳過相鄰鵝吃掉（一次一吃）；玩家2操控13隻鵝八方向走一格圍堵。狐狸吃掉8隻鵝獲勝，鵝困死狐狸（狐狸無路可走）獲勝。十字棋盤外角不可走。',
init(){const b=emptyB(49);const valid=(r,c)=>!( (r<2||r>4)&&(c<2||c>4) );
 for(let r=0;r<7;r++)for(let c=0;c<7;c++){if(!valid(r,c)){b[r*7+c]={p:-1,t:'x',v:0}}}
 b[3*7+3]={p:0,t:'fox',g:'🦊',v:100};
 for(let r=4;r<7;r++)for(let c=0;c<7;c++)if(valid(r,c)&&b[r*7+c]===null)b[r*7+c]={p:1,t:'goose',g:'🪿',v:10};
 return{b,turn:0,last:[],winner:null,extra:{eaten:0}}},
moves(st,p){const out=[];st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,7);
 for(const[dr,dc]of D8){const nr=r+dr,nc=c+dc;if(!IB(nr,nc,7,7))continue;const t=st.b[nr*7+nc];
  if(!t)out.push({from:i,to:nr*7+nc});
  else if(p===0&&t.p===1){const lr=r+2*dr,lc=c+2*dc;if(IB(lr,lc,7,7)&&!st.b[lr*7+lc])out.push({from:i,to:lr*7+lc,capture:nr*7+nc})}}});return out},
apply(st,m){const s=CL(st),cap=[];if(m.capture!==undefined){cap.push({idx:m.capture,piece:s.b[m.capture]});s.b[m.capture]=null;s.extra.eaten++}
 s.b[m.to]=s.b[m.from];s.b[m.from]=null;s.last=[m.from,m.to];s.turn=1-s.turn;
 if(s.extra.eaten>=8)s.winner=0;
 else if(!this.moves(s,s.turn).length)s.winner=1-s.turn;
 return{state:s,captured:cap}},
score(st,p){let foxMob=0,gooseAdv=0;try{foxMob=this.moves(st,0).length}catch(e){}
 st.b.forEach((c,i)=>{if(c&&c.t==='goose')gooseAdv+=Math.floor(i/7)});
 const base=st.extra.eaten*90+foxMob*7-gooseAdv*1.2;
 return p===0?base:-base},
cell:(c)=>{if(!c)return'<span class="dot"></span>';if(c.t==='x')return'<span class="void"></span>';return `<span class="emoji">${c.g}</span>`}});
// ---------- 17 亞馬遜棋 ----------
GAMES.push({id:'amazons',name:'亞馬遜棋',icon:'♕',cols:8,rows:8,theme:'check',desc:'后走法移動後射箭封路，困死對方獲勝（8×8簡化）',
rules:'8×8簡化（正式10×10）：亞馬遜如皇后移動，移動後向任意方向射一箭封住一格（點選移動後再點箭格，箭不可越子）。無路可走者輸。',
init(){const b=emptyB(64);[[0,2],[0,5],[2,0],[2,7]].forEach(([r,c])=>b[r*8+c]={p:1,t:'A',g:'♕',v:50});
 [[7,2],[7,5],[5,0],[5,7]].forEach(([r,c])=>b[r*8+c]={p:0,t:'A',g:'♕',v:50});
 return{b,turn:0,last:[],winner:null,extra:{arrowFrom:null}}},
moves(st,p){if(st.extra.arrowFrom!==null&&st.extra.arrowFrom!==undefined){
   return slideMoves({b:st.b.map(c=>c&&c.t==='arrow'?{p:9}:c)},st.extra.arrowFrom,8,8,D8).filter(m=>!st.b[m.to]).map(m=>({arrow:m.to}))}
 const out=[];st.b.forEach((pc,i)=>{if(pc&&pc.p===p&&pc.t==='A')out.push(...slideMoves({b:st.b.map(c=>c&&c.t==='arrow'?{p:9}:c)},i,8,8,D8).filter(m=>!st.b[m.to]))});return out},
apply(st,m){const s=CL(st);
 if(m.arrow!==undefined){s.b[m.arrow]={p:-1,t:'arrow',g:'✕',v:0};s.extra.arrowFrom=null;s.last=[m.arrow];s.turn=1-s.turn;
  if(!this.moves(s,s.turn).length)s.winner=st.turn;return{state:s,captured:[]}}
 s.b[m.to]=s.b[m.from];s.b[m.from]=null;s.extra.arrowFrom=m.to;s.last=[m.from,m.to];s.msg='再點一格射箭封路';
 return{state:s,captured:[]}},
score(st,p){const my=this.moves({...st,extra:{arrowFrom:null}},p).length,op=this.moves({...st,extra:{arrowFrom:null}},1-p).length;
 return (my-op)*4+(op===0?500:0)-(my===0?500:0)},
cell:(c)=>{if(!c)return'';if(c.t==='arrow')return'<span class="arrowcell">✕</span>';
 return `<span class="piece chess ${c.p?'bp':'wp'}">${c.g}</span>`}});
// ---------- 18 將棋 5x5 簡化 ----------
GAMES.push({id:'shogi',name:'將棋（5×5簡化）',icon:'☖',cols:5,rows:5,theme:'wood',desc:'吃子變成己方手牌可打入，吃玉將獲勝',
rules:'5x5簡化將棋（無升變、無桂香）：王一格、金將六方、銀將五方、飛車直行、角行斜行、步前進一格。吃到的子成為手牌，按手牌按鈕選子再點空格打入（步不可打入同列已有己步處、不可打入底線死步）。吃玉/王獲勝。',
init(){const b=emptyB(25);const back=[['飛',50],['角',45],['銀',30],['金',35],['玉',1000]];
 back.forEach(([t,v],c)=>{b[c]={p:1,t,g:t,v};b[20+(4-c)]={p:0,t,g:t==='玉'?'王':t,v}});
 for(let c=0;c<5;c++){b[5+c]={p:1,t:'步',g:'步',v:10};b[15+c]={p:0,t:'步',g:'步',v:10}}
 return{b,turn:0,last:[],winner:null,extra:{hand:[[],[]]}}},
moves(st,p){const out=[];const f=p===0?-1:1;
 st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,5);
  if(pc.t==='玉')out.push(...stepMoves(st,i,5,5,D8));
  else if(pc.t==='金')out.push(...stepMoves(st,i,5,5,[[f,-1],[f,0],[f,1],[0,-1],[0,1],[-f,0]]));
  else if(pc.t==='銀')out.push(...stepMoves(st,i,5,5,[[f,-1],[f,0],[f,1],[-f,-1],[-f,1]]));
  else if(pc.t==='飛')out.push(...slideMoves(st,i,5,5,D4));
  else if(pc.t==='角')out.push(...slideMoves(st,i,5,5,DIAG));
  else if(pc.t==='步')out.push(...stepMoves(st,i,5,5,[[f,0]]));});
 // 打入：任一手牌種類（二步/死步禁打）
 const hand=[...new Set(st.extra.hand[p])];
 hand.forEach(t=>{const vv={'飛':50,'角':45,'金':35,'銀':30,'步':10}[t]||10;
  st.b.forEach((c,i)=>{if(c)return;const[r,cc]=RC(i,5);
   if(t==='步'){if(r===(p===0?0:4))return; // 死步
    for(let rr=0;rr<5;rr++){const q=st.b[rr*5+cc];if(q&&q.p===p&&q.t==='步')return}} // 二步
   out.push({to:i,place:{p,t,g:t,v:vv},drop:true,dropType:t})})});
 return out},
apply(st,m){const s=CL(st),cap=[];
 if(m.drop){const hi=s.extra.hand[st.turn].indexOf(m.dropType||m.place.t);if(hi>=0)s.extra.hand[st.turn].splice(hi,1);s.b[m.to]=m.place;s.last=[m.to];s.turn=1-s.turn;return{state:s,captured:cap}}
 if(s.b[m.to]){cap.push({idx:m.to,piece:CL(s.b[m.to])});if(s.b[m.to].t!=='玉')s.extra.hand[st.turn].push(s.b[m.to].t)}
 const r=applyMove(s,m);r.state.extra=s.extra;
 if(cap.some(c=>c.piece.t==='玉'))r.state.winner=st.turn;return{state:r.state,captured:cap}},
score(st,p){const hv={'飛':55,'角':50,'金':38,'銀':33,'步':12};
 const hand=pl=>st.extra.hand[pl].reduce((a,t)=>a+(hv[t]||10),0);
 let s=matScore(st,p)+hand(p)-hand(1-p);
 st.b.forEach((c,i)=>{if(c&&c.t!=='玉')s+=(c.p===p?1:-1)*(c.p===0?(4-Math.floor(i/5)):Math.floor(i/5))*1.5});
 return s},
cell:(c)=>c?`<span class="tile shogi ${c.p?'bp oppTile':'rp'}">${c.g}</span>`:''});
// ---------- 19 韓國將棋（簡化） ----------
GAMES.push({id:'janggi',name:'韓國將棋（簡化）',icon:'楚',cols:9,rows:10,theme:'wood',lineBoard:true,river:true,desc:'漢楚對決，吃掉對方將帥獲勝',
rules:'車直行（九宮內可斜行）；包必須隔一子跳躍移動/吃子，包不可跳包、不可吃包；馬先直一格再斜一格（蹩腳不可）；象先直一格再斜兩格（塞路不可）；士/將在九宮沿線走（含斜線）；兵前進/橫走一格（入對方九宮可斜進）。吃將帥獲勝。',
init(){const b=emptyB(90);const back=[['車',90],['馬',45],['象',30],['士',20],['將',1000],['士',20],['象',30],['馬',45],['車',90]];
 back.forEach(([t,v],c)=>{b[c]={p:1,t,g:t==='將'?'楚':t,v};b[81+c]={p:0,t,g:t==='將'?'漢':t,v}});
 [1,7].forEach(c=>{b[18+c]={p:1,t:'炮',g:'包',v:45};b[63+c]={p:0,t:'炮',g:'包',v:45}});
 [0,2,4,6,8].forEach(c=>{b[27+c]={p:1,t:'兵',g:'卒',v:10};b[54+c]={p:0,t:'兵',g:'兵',v:10}});
 return{b,turn:0,last:[],winner:null}},
moves(st,p){const out=[];
 const palace=(q,r,c)=>c>=3&&c<=5&&(q===0?r>=7:r<=2);
 const diagStep=(r,c)=>{ // 九宮斜線相鄰點（角-中心，依所在九宮）
  const pr=r<=2?1:8,pc=4;const res=[];
  if(r===pr&&c===pc)[[-1,-1],[-1,1],[1,-1],[1,1]].forEach(([dr,dc])=>res.push([r+dr,c+dc]));
  else if(Math.abs(r-pr)===1&&Math.abs(c-pc)===1)res.push([pr,pc]);
  return res};
 st.b.forEach((pc,i)=>{if(!pc||pc.p!==p)return;const[r,c]=RC(i,9);
 const add=(nr,nc)=>{if(!IB(nr,nc,10,9))return;const t=st.b[nr*9+nc];if(!t||t.p!==p)out.push({from:i,to:nr*9+nc})};
 if(pc.t==='車'){out.push(...slideMoves(st,i,10,9,D4));
  // 九宮斜線滑行（角-中心-對角）
  if(palace(0,r,c)||palace(1,r,c))for(const[nr,nc]of diagStep(r,c)){const t=st.b[nr*9+nc];
   if(!t){out.push({from:i,to:nr*9+nc});
    const pr=r<=2?1:8;if(r!==pr||c!==4){const or2=2*pr-r,oc2=8-c;const t2=st.b[or2*9+oc2];
     if(!t2||t2.p!==p)out.push({from:i,to:or2*9+oc2})}}
   else if(t.p!==p)out.push({from:i,to:nr*9+nc})}}
 else if(pc.t==='炮'){ // 包：必須恰隔一子（非包）跳躍，目標不可為包
  const scan=(cells)=>{let screen=false;
   for(const[nr,nc]of cells){const t=st.b[nr*9+nc];
    if(!screen){if(t){if(t.t==='炮')return;screen=true}}
    else{if(!t)out.push({from:i,to:nr*9+nc});
     else{if(t.p!==p&&t.t!=='炮')out.push({from:i,to:nr*9+nc});return}}}};
  for(const[dr,dc]of D4){const cells=[];let nr=r+dr,nc=c+dc;
   while(IB(nr,nc,10,9)){cells.push([nr,nc]);nr+=dr;nc+=dc}scan(cells)}
  if(palace(0,r,c)||palace(1,r,c)){const pr=r<=2?1:8;
   if(r===pr&&c===4)[[-1,-1],[-1,1],[1,-1],[1,1]].forEach(([dr,dc])=>scan([[r+dr,c+dc]]));
   else if(Math.abs(r-pr)===1&&Math.abs(c-4)===1)scan([[pr,4],[2*pr-r,8-c]])}}
 else if(pc.t==='馬'||pc.t==='象'){
  const diagN=pc.t==='馬'?1:2;
  for(const[dr,dc]of D4){const lr=r+dr,lc=c+dc;if(!IB(lr,lc,10,9)||st.b[lr*9+lc])continue;
   const perp=dr===0?[[ -1,0],[1,0]]:[[0,-1],[0,1]];
   for(const[pr2,pc2]of perp){
    if(diagN===2){const mr=lr+dr+pr2,mc=lc+dc+pc2;if(!IB(mr,mc,10,9)||st.b[mr*9+mc])continue}
    add(lr+diagN*dr+diagN*pr2,lc+diagN*dc+diagN*pc2)}}}
 else if(pc.t==='士'||pc.t==='將'){
  for(const[dr,dc]of D4){const nr=r+dr,nc=c+dc;if(palace(p,nr,nc))add(nr,nc)}
  diagStep(r,c).forEach(([nr,nc])=>add(nr,nc))}
 else if(pc.t==='兵'){const f=p===0?-1:1;add(r+f,c);add(r,c-1);add(r,c+1);
  if(palace(1-p,r,c))diagStep(r,c).forEach(([nr,nc])=>{if((nr-r)===f)add(nr,nc)})}
 });return out},
apply(st,m){const r=applyMove(st,m);if(r.captured.some(c=>c.piece.t==='將'))r.state.winner=st.turn;return r},
score:advScore(9,10),cell:(c)=>c?figSVG(c.t,c.p,c.g):''});
// ---------- 20 播棋 Mancala ----------
GAMES.push({id:'mancala',name:'播棋',icon:'🫘',cols:8,rows:2,theme:'wood',desc:'播撒石子，最後落入空坑吃對面石子',
rules:'Kalah 播棋（每方7坑）：點自己一坑（玩家1上排/玩家2下排）順時針播撒，經過自己倉庫、跳過對方倉庫；最後一子落入自己倉庫再走一次；落入自己空坑且對面有子，吃掉對面石子連同該子入倉。一方坑全空時對方剩子入其倉，倉庫石多者勝。',
init(){const b=emptyB(16);for(let i=0;i<16;i++){if(i===7)b[i]={p:0,t:'store',g:'0',v:0,n:0};
 else if(i===15)b[i]={p:1,t:'store',g:'0',v:0,n:0};
 else b[i]={p:i<7?0:1,t:'pit',g:'4',v:0,n:4}}
 return{b,turn:0,last:[],winner:null}},
moves(st,p){const out=[];const start=p===0?0:8;for(let i=start;i<start+7;i++)if(st.b[i].n>0)out.push({pit:i});return out},
apply(st,m){const s=CL(st);let stones=s.b[m.pit].n;s.b[m.pit].n=0;let idx=m.pit;const cap=[];
 const order=[0,1,2,3,4,5,6,7,14,13,12,11,10,9,8,15]; // 順時針路徑（含雙倉）
 let pos=order.indexOf(m.pit);
 while(stones>0){pos=(pos+1)%16;idx=order[pos];
  if((st.turn===0&&idx===15)||(st.turn===1&&idx===7))continue;
  s.b[idx].n++;stones--}
 const store=st.turn===0?7:15;
 if(idx!==store&&s.b[idx].t==='pit'&&s.b[idx].p===st.turn&&s.b[idx].n===1){
  const opp=14-idx; // 對面坑
  if(s.b[opp]&&s.b[opp].n>0){cap.push({idx:opp,piece:{p:1-st.turn,t:'stones',n:s.b[opp].n}});
   s.b[store].n+=s.b[opp].n+1;s.b[opp].n=0;s.b[idx].n=0;s.msg='吃掉對面石子入倉！'}}
 s.b.forEach(c=>c.g=String(c.n));
 const sideEmpty=p=>{const st0=p===0?0:8;for(let i=st0;i<st0+7;i++)if(s.b[i].n>0)return false;return true};
 if(sideEmpty(0)||sideEmpty(1)){for(let i=0;i<7;i++){s.b[7].n+=s.b[i].n;s.b[i].n=0;s.b[15].n+=s.b[8+i].n;s.b[8+i].n=0}
  s.b.forEach(c=>c.g=String(c.n));
  s.winner=s.b[7].n===s.b[15].n?-1:(s.b[7].n>s.b[15].n?0:1);s.msg=`倉庫 ${s.b[7].n} : ${s.b[15].n}`}
 s.last=[m.pit,idx];s.turn=idx===store&&s.winner===null?st.turn:1-st.turn;
 return{state:s,captured:cap}},
score(st,p){const store=p===0?7:15,opp=p===0?15:7;
 let s=(st.b[store].n-st.b[opp].n)*14;
 const start=p===0?0:8,ostart=p===0?8:0;
 for(let i=0;i<7;i++){s+=st.b[start+i].n*1.2-st.b[ostart+i].n*1.2;
  if(st.b[start+i].n===7-i)s+=16; // 播到倉庫再走一次的坑
  if(st.b[start+i].n===0&&st.b[14-(start+i)]&&st.b[14-(start+i)].n>=3)s+=st.b[14-(start+i)].n*2} // 空坑吃大坑機會
 return s},
cell:(c)=>{if(!c)return'';const lab=c.t==='store'?'<small>倉庫</small>':'';
 return `<span class="${c.t==='store'?'store':'pit'}">${lab}${'🫘'.repeat(Math.min(c.n,6))}<b>${c.n}</b></span>`}});

// ---------- v2.0.0 精簡版：只保留象棋（明棋）/暗棋/五子棋/黑白棋 ----------
// 其他16款全部移除：大廳/闖關/挑戰盃/紀錄都只看得到這4款；舊紀錄保留但隱藏不報錯
const KEEP_GAMES=['xiangqi','banqi','gomoku','reversi'];
for(let i=GAMES.length-1;i>=0;i--)if(!KEEP_GAMES.includes(GAMES[i].id))GAMES.splice(i,1);
GAMES.sort((a,b)=>KEEP_GAMES.indexOf(a.id)-KEEP_GAMES.indexOf(b.id));

// ---------- 比數面板計算（v1.0.3） ----------
const SIDE_LABELS={
 xiangqi:['🔴 紅方','🟢 黑方'],janggi:['🔴 漢方','🟢 楚方'],chess:['⚪ 白方','⚫ 黑方'],
 go:['⚫ 黑棋','⚪ 白棋'],gomoku:['⚫ 黑棋','⚪ 白棋'],connect6:['⚫ 黑棋','⚪ 白棋'],
 reversi:['⚫ 黑棋','⚪ 白棋'],checkers:['⚫ 黑方','⚪ 白方'],halma:['🔴 紅方','⚪ 白方'],
 junqi:['🔴 紅方','🔵 藍方'],banqi:['🔴 紅方','🟢 黑方'],jungle:['🔴 紅方','🔵 藍方'],
 ludo:['🔴 紅方','🔵 藍方'],snakes:['🔴 紅方','🔵 藍方'],connect4:['🔴 紅方','🟡 黃方'],
 morris:['⚫ 黑方','⚪ 白方'],fox:['🦊 狐狸','🪿 鵝群'],amazons:['⚪ 白方','⚫ 黑方'],
 shogi:['☗ 先手','☖ 後手'],mancala:['🫘 上排','🫘 下排']};
function countPieces(st,p){return st.b.filter(c=>c&&c.p===p).length}
function materialOf(st,p){let s=0;st.b.forEach(c=>{if(c&&c.p===p&&c.v&&c.v<1000)s+=c.v});return s}
function capturedText(st,p){const list=(st.capturedBy&&st.capturedBy[p])||[];return list.length?('已吃：'+list.map(x=>(x&&typeof x==='object')?x.g:x).join(' ')):'尚未吃子'}
function longestRun(st,p,R,C){let best=0,threats=0;
 for(let i=0;i<st.b.length;i++){const c=st.b[i];if(!c||c.p!==p)continue;const[r,cc]=RC(i,C);
  for(const[dr,dc]of[[0,1],[1,0],[1,1],[1,-1]]){
   const pr=r-dr,pc=cc-dc;if(IB(pr,pc,R,C)&&st.b[pr*C+pc]&&st.b[pr*C+pc].p===p)continue;
   let cnt=0,nr=r,nc=cc;while(IB(nr,nc,R,C)&&st.b[nr*C+nc]&&st.b[nr*C+nc].p===p){cnt++;nr+=dr;nc+=dc}
   let open=0;if(IB(pr,pc,R,C)&&!st.b[pr*C+pc])open++;if(IB(nr,nc,R,C)&&!st.b[nr*C+nc])open++;
   if(cnt>best)best=cnt;if(cnt>=3&&open>0)threats++}}
 return{best,threats}}
function goTerritory(st){const seen=new Set(),terr=[0,0];
 st.b.forEach((c,i)=>{if(c||seen.has(i))return;const region=[],stack=[i],borders=new Set();seen.add(i);
  while(stack.length){const j=stack.pop();region.push(j);const[r,cc]=RC(j,9);
   for(const[dr,dc]of D4){const nr=r+dr,nc=cc+dc;if(!IB(nr,nc,9,9))continue;const k=nr*9+nc;
    if(st.b[k])borders.add(st.b[k].p);else if(!seen.has(k)){seen.add(k);stack.push(k)}}}
  if(borders.size===1)terr[[...borders][0]]+=region.length});
 return terr}
function scoreInfo(g,st){
 const labels=SIDE_LABELS[g.id]||['玩家1','玩家2'];
 const sides=[0,1].map(p=>({label:labels[p],main:0,unit:'',sub:'',detail:''}));
 const set=(p,main,unit,sub,detail)=>{sides[p].main=main;sides[p].unit=unit||'';sides[p].sub=sub||'';sides[p].detail=detail||''};
 const id=g.id;
 if(id==='reversi'){[0,1].forEach(p=>set(p,countPieces(st,p),'子','黑白子數','空位 '+(64-countPieces(st,0)-countPieces(st,1))))}
 else if(id==='go'){const terr=goTerritory(st);[0,1].forEach(p=>{const stones=countPieces(st,p),caps=(st.extra&&st.extra.caps[p])||0;
   set(p,stones+caps+terr[p],'分',`棋子 ${stones}・提子 ${caps}`,`估計領地 ${terr[p]}`)})}
 else if(['xiangqi','chess','janggi','shogi'].includes(id)){
  [0,1].forEach(p=>{let hand='';if(id==='shogi'&&st.extra&&st.extra.hand)hand='手牌：'+(st.extra.hand[p].join(' ')||'無');
   set(p,materialOf(st,p),'子力',`剩餘 ${countPieces(st,p)} 子`,hand)})}
 else if(id==='banqi'){
  // 先翻定色：比數依玩家顏色計；未翻開以期望值計，不洩漏實際子力
  const colors=(st.extra&&st.extra.colors)||[null,null];
  [0,1].forEach(p=>{const color=colors[p];
   sides[p].label=color===null||color===undefined?'⚪ 尚未定色':(color===0?'🔴 紅方':'🟢 黑方');
   if(color===null||color===undefined){set(p,0,'','先翻第一顆棋定色','');return}
   let mat=0,hidden=0,cnt=0;st.b.forEach(c=>{if(c&&c.p===color){cnt++;if(c.hidden){mat+=34;hidden++}else mat+=c.v}});
   set(p,mat,'子力',`剩餘 ${cnt} 子・未翻 ${hidden}`,'')})}
 else if(id==='junqi'){
  [0,1].forEach(p=>{let mat=0;st.b.forEach(c=>{if(c&&c.p===p)mat+=c.t==='軍旗'?0:c.v});
   set(p,countPieces(st,p),'子',`剩餘棋子・子力約 ${mat}`,'')})}
 else if(id==='jungle'){
  [0,1].forEach(p=>set(p,materialOf(st,p),'子力',`剩餘 ${countPieces(st,p)} 子`,''))}
 else if(['gomoku','connect6','connect4'].includes(id)){
  const n=id==='gomoku'?5:id==='connect6'?6:4;
  [0,1].forEach(p=>{const lr=longestRun(st,p,g.rows,g.cols);
   set(p,lr.best,'連',`最長連線（目標 ${n}）`,`威脅線 ${lr.threats} 條・已下 ${countPieces(st,p)} 子`)})}
 else if(id==='checkers'){[0,1].forEach(p=>{const kings=st.b.filter(c=>c&&c.p===p&&c.king).length;
   set(p,countPieces(st,p),'子',`剩餘棋子・王 ${kings}`,'')})}
 else if(id==='halma'){const camp0=[[0,0],[0,1],[0,2],[1,0],[1,1],[2,0]];
  [0,1].forEach(p=>{const camp=p===0?camp0:camp0.map(([a,b])=>[8-a,8-b]);
   const inside=camp.filter(([a,b])=>st.b[a*9+b]&&st.b[a*9+b].p===p).length;
   set(p,inside,'/ 6','已進對面營地',`剩餘 ${countPieces(st,p)} 子`)})}
 else if(id==='morris'){[0,1].forEach(p=>set(p,countPieces(st,p),'子',
   `已下 ${(st.extra&&st.extra.placed[p])||0}/9`,''))}
 else if(id==='fox'){const eaten=(st.extra&&st.extra.eaten)||0;
  set(0,eaten,'/ 8','狐狸已吃鵝','吃滿 8 隻獲勝');
  set(1,countPieces(st,1),'隻','鵝群剩餘','圍困狐狸獲勝')}
 else if(id==='amazons'){const arrows=st.b.filter(c=>c&&c.t==='arrow').length;
  [0,1].forEach(p=>{let mob=0;try{mob=g.moves({...st,extra:{arrowFrom:null}},p).length}catch(e){}
   set(p,countPieces(st,p),'子',`可走步數 ${mob}`,`場上箭 ${arrows} 支`)})}
 else if(id==='ludo'){[0,1].forEach(p=>{const pos=(st.extra&&st.extra.pos[p])||[];
   const done=pos.filter(x=>x>=56).length,prog=pos.reduce((a,x)=>a+(x<0?0:Math.min(x,56)),0);
   set(p,done,'/ 4','已進終點',`進度 ${prog}/224・${pos.map(x=>x<0?'基地':x>=56?'終點':x>=51?'跑道':'航線'+x).join('/')}`)})}
 else if(id==='snakes'){[0,1].forEach(p=>{const pos=(st.extra&&st.extra.pos[p])||-1;
   set(p,pos<0?0:pos+1,'/ 100','目前位置',pos<0?'尚未出發':'距離終點 '+(100-(pos+1))+' 格')})}
 else if(id==='mancala'){[0,1].forEach(p=>{const store=p===0?7:15;const start=p===0?0:8;
   let pits=0;for(let i=start;i<start+7;i++)pits+=st.b[i].n;
   set(p,st.b[store].n,'顆','倉庫種子',`坑內共 ${pits} 顆`)})}
 else{[0,1].forEach(p=>set(p,countPieces(st,p),'子','剩餘棋子',''))}
 let leader=-1;
 if(st.winner!==null&&st.winner!==undefined&&st.winner>=0)leader=st.winner;
 else if(sides[0].main>sides[1].main)leader=0;else if(sides[1].main>sides[0].main)leader=1;
 return{sides,leader,text:`${sides[0].main} : ${sides[1].main}`};
}
// ---------- 紀錄統計（v1.0.3） ----------
function summarizeRecords(records,gameId){
 const list=(records||[]).filter(r=>!gameId||r.gameId===gameId); // v2.0.4 對方投降勝正式計入勝敗與勝率
 let wins=0,losses=0,draws=0;
 list.forEach(r=>{if(r.result==='win')wins++;else if(r.result==='loss')losses++;else draws++});
 let streak=0,streakType=null;
 const sorted=[...list].sort((a,b)=>(b.ts||0)-(a.ts||0));
 for(const r of sorted){if(streakType===null){streakType=r.result;streak=1}
  else if(r.result===streakType)streak++;else break}
 const total=list.length;
 return{total,wins,losses,draws,winRate:total?Math.round(wins/total*1000)/10:0,
  streak:streakType==='win'?streak:0,recent:sorted.slice(0,10)};
}

// ---------- 闖關段位（第一段~第九段+大師）v1.0.3 ----------
const STAGE_NAMES=['第一段','第二段','第三段','第四段','第五段','第六段','第七段','第八段','第九段','大師級'];
const STAGE_TITLES=['初學者','新手','入門','進階','普通高手','強手','高手','名手','九段魔王','大師'];
function stageName(stage){return STAGE_NAMES[Math.max(1,Math.min(10,stage))-1]}
function stageParams(stage){
 // mistake=失誤率, depthBonus=搜尋深度加成, timeMs=思考上限, tactical=必擋威脅, branch=分支寬度倍率
 const table=[
  null,
  {mistake:.85,depth:1,timeMs:250,tactical:false,branch:.7,tie:8},
  {mistake:.65,depth:1,timeMs:350,tactical:false,branch:.8,tie:6},
  {mistake:.45,depth:1,timeMs:500,tactical:false,branch:.9,tie:4},
  {mistake:.22,depth:2,timeMs:650,tactical:true,branch:1,tie:2},
  {mistake:0,depth:2,timeMs:800,tactical:true,branch:1,tie:.6},   // 第五段約普通
  {mistake:0,depth:3,timeMs:1200,tactical:true,branch:1.1,tie:.3},
  {mistake:0,depth:4,timeMs:1800,tactical:true,branch:1.25,tie:.1},   // 第七段約高手
  {mistake:0,depth:4,timeMs:2400,tactical:true,branch:1.35,tie:.05}, // 約困難
  {mistake:0,depth:5,timeMs:3000,tactical:true,branch:1.45,tie:.02},
  {mistake:0,depth:6,timeMs:4500,tactical:true,branch:1.7,tie:0}    // 大師最難
 ];
 return table[Math.max(1,Math.min(10,stage))];
}
function defaultCampaign(){return{unlocked:1,stars:{},masterCleared:false}}
function campaignOf(progress,gameId){
 const p=(progress&&progress[gameId])||defaultCampaign();
 return{unlocked:Math.max(1,Math.min(10,p.unlocked||1)),stars:p.stars||{},masterCleared:!!p.masterCleared}}
function applyCampaignWin(progress,gameId,stage,stars){
 const next=JSON.parse(JSON.stringify(progress||{}));
 const cur=campaignOf(next,gameId);
 cur.stars[stage]=Math.max(cur.stars[stage]||0,stars||1);
 if(stage>=cur.unlocked&&stage<10)cur.unlocked=stage+1;
 if(stage===10)cur.masterCleared=true;
 next[gameId]=cur;return next}
function starRating(opts){
 if(!opts||!opts.won)return 0;
 let stars=1;
 if((opts.margin||0)>0||(opts.moves||999)<=60)stars++;
 if(((opts.margin||0)>=3&&(opts.moves||999)<=80)||(opts.durationSec||9999)<=180)stars++;
 return Math.min(3,stars)}
function totalStars(progress,gameId){
 const c=campaignOf(progress,gameId);
 return Object.values(c.stars).reduce((a,b)=>a+b,0)}
// ---------- 挑戰盃 16強樹枝圖（v1.1.0） ----------
const CUP_ROUNDS=['16強','8強','4強','決賽'];
const CUP_OPPONENTS=['阿棋','小黑','老王','阿珍','大雄','小美','阿國','小芬','阿龍','小玉','阿虎','小蘭','阿豹','小雪','大師'];
function cupStageForRound(round){return[4,6,8,10][Math.max(0,Math.min(3,round))]} // 16強四段→決賽大師
function createCup(type,gameId,rng){
 const rand=rng||Math.random;
 /* v2.7.0 挑戰盃15位參賽者從50位AI隨機抓，勝負記進名片 */
 const drawn=(typeof window!=='undefined'&&window.__drawAiOpponents)?window.__drawAiOpponents(15):[];
 const names=drawn.length===15?drawn.map(a=>a.name):[...CUP_OPPONENTS];
 const entrants=[{name:'你',me:true,stage:0},
  ...names.map((name,i)=>({name,skin:drawn[i]?drawn[i].skin:null,stage:i===14?10:3+Math.floor(i/4)}))];
 // 16強配對：你打第1場，大師在最後一場（對面半區，決賽才相遇）
 const order=[entrants[0],entrants[1],entrants[2],entrants[3],entrants[4],entrants[5],
  entrants[6],entrants[7],entrants[8],entrants[9],entrants[10],entrants[11],
  entrants[12],entrants[13],entrants[14],entrants[15]];
 const r16=[];for(let i=0;i<8;i++)r16.push({a:order[i*2],b:order[i*2+1],winner:null});
 return{id:Date.now()+'-'+Math.floor(rand()*1e6),type:type||'single',gameId:gameId||null,
  round:0,bracket:[r16,[],[],[]],results:[],champion:false,eliminated:false,
  bestRound:0,revives:1,attempts:1,startedAt:Date.now()}}
function cupMyMatch(cup){if(!cup||!cup.bracket)return null;
 return (cup.bracket[cup.round]||[]).find(m=>m.a.me||m.b.me)||null}
function cupOpponent(cup){const m=cupMyMatch(cup);if(!m)return null;
 return m.a.me?m.b:m.a}
// v2.0.2：同輪其他 AI 對 AI 場次一併模擬公布（依段位強弱定勝負與比數），
// 不管玩家贏或輸都填入樹枝圖，狀態全面同步。
function simulateOtherMatches(cup,round,rand){
 const matches=cup.bracket[round]||[];
 matches.forEach(m=>{if(m.winner)return;
  if(m.a.pending||m.b.pending)return;
  let winner;
  if(m.a.stage>=10)winner=m.a;
  else if(m.b.stage>=10)winner=m.b;
  else{const pa=0.5+((m.a.stage||3)-(m.b.stage||3))*0.09;
   winner=rand()<Math.max(.15,Math.min(.85,pa))?m.a:m.b}
  m.winner=winner;m.simulated=true;
  const loser=winner===m.a?m.b:m.a;
  const gap=Math.abs((winner.stage||3)-(loser.stage||3));
  const loseScore=gap>=3?0:(rand()<.5?0:1);
  m.score=winner===m.a?('2:'+loseScore):(loseScore+':2')});
 return matches}
function buildNextRound(cup,round){
 const matches=cup.bracket[round]||[];
 if(round>=3||!matches.length||matches.some(m=>!m.winner))return false;
 const winners=matches.map(m=>m.winner),nextMatches=[];
 for(let i=0;i+1<winners.length;i+=2)
  nextMatches.push({a:winners[i],b:winners[i+1],winner:null,score:null});
 cup.bracket[round+1]=nextMatches;return true}
function advanceCup(cup,won,rng,revived,opts){
 const rand=rng||Math.random;
 const next=JSON.parse(JSON.stringify(cup));
 // 冪等：同一場對局（matchId）只晉級一次，悔棋重贏/重複觸發不會跳輪或漏更新
 if(opts&&opts.matchId){
  next.processed=next.processed||{};
  if(next.processed[opts.matchId])return next;
  next.processed[opts.matchId]=true}
 if(opts&&opts.testWin)next.testUsed=true;
 const opp=cupOpponent(next);
 next.results.push({round:next.round,roundName:CUP_ROUNDS[next.round],
  opponent:opp?opp.name:'—',opponentStage:cupStageForRound(next.round),
  won:!!won,revived:!!revived,testWin:!!(opts&&opts.testWin)});
 next.bestRound=Math.max(next.bestRound,next.round);
 const myMatch=cupMyMatch(next);
 if(myMatch){myMatch.winner=won?(myMatch.a.me?myMatch.a:myMatch.b):(myMatch.a.me?myMatch.b:myMatch.a);
  myMatch.score=(opts&&opts.scoreText)||(won?'勝':'敗');
  myMatch.testWin=!!(opts&&opts.testWin)}
 const finishedRound=next.round;
 simulateOtherMatches(next,finishedRound,rand); // 其他局同步公布
 buildNextRound(next,finishedRound); // 晉級名單/下一輪對手填入（輸了也填）
 if(!won){next.eliminated=true;return next} // 進度保留，可再挑戰/復活
 if(next.round===3){next.champion=true;next.bestRound=4;return next}
 next.round++;
 return next}
function retryCupRound(cup){ // 輸了再挑戰同一輪同一對手，進度保留
 if(!cup||!cup.eliminated)return cup;
 const next=JSON.parse(JSON.stringify(cup));
 next.results.pop();next.eliminated=false;next.attempts=(next.attempts||1)+1;
 const m=cupMyMatch(next);
 if(m){const prevWinner=m.winner;m.winner=null;m.score=null;m.testWin=false;
  // 下一輪原本由擊敗你的對手佔的席位改「待定」，其他場次結果保留；重贏後 advanceCup 重建
  const nextRound=next.bracket[next.round+1]||[];
  nextRound.forEach(nm=>{['a','b'].forEach(side=>{
   if(prevWinner&&nm[side]&&nm[side].name===prevWinner.name&&!nm[side].me)
    nm[side]={name:'待定（你這場勝者）',pending:true,stage:0}})});
  for(let r=next.round+2;r<4;r++)next.bracket[r]=[]}
 return next}
function reviveCup(cup,rng){ // 復活晉級（每盃1次）
 if(!cup||!cup.eliminated||!(cup.revives>0))return cup;
 let next=retryCupRound(cup);next.revives--;
 return advanceCup(next,true,rng,true)}
function cupBestLabel(bestRound,champion){
 if(champion)return'🏆 冠軍';
 return['16強','8強','4強','決賽'][Math.max(0,Math.min(3,bestRound||0))]}
// v2.0.1：盃賽進度驗證/修復。舊版或中斷造成的賽程異常（當前輪找不到自己的對戰、
// 對手缺失）不再卡住無法繼續：能由上一輪勝者重建就重建，否則回傳 null 作廢重開。
function validateCup(cup){
 if(!cup||!Array.isArray(cup.bracket)||cup.bracket.length!==4)return null;
 if(typeof cup.round!=='number'||cup.round<0||cup.round>3)return null;
 if(cup.champion||cup.eliminated)return cup;
 const okMatch=m=>m&&m.a&&m.b&&m.a.name&&m.b.name;
 let m=cupMyMatch(cup);
 if(okMatch(m))return cup;
 // 當前輪對戰缺失：用上一輪全部勝者重建這一輪
 if(cup.round>0){const prev=cup.bracket[cup.round-1]||[];
  if(prev.length&&prev.every(x=>okMatch(x)&&x.winner)){
   const winners=prev.map(x=>x.winner),nextMatches=[];
   for(let i=0;i+1<winners.length;i+=2)nextMatches.push({a:winners[i],b:winners[i+1],winner:null});
   if(nextMatches.some(x=>x.a.me||x.b.me)){
    const fixed=JSON.parse(JSON.stringify(cup));
    fixed.bracket[fixed.round]=nextMatches;return fixed}}}
 return null}
