// JJ 賭城雲端主機（Render 免費版）：固定網址玩遊戲＋排行榜即時同步。
// 無外部套件，Node 18+ 直接跑。資料保存：
//  - 有設 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN（Upstash 免費）→ 永久保存（推薦）
//  - 沒設 → 存本機 data.json；Render 免費版重啟/睡醒後檔案會不見，排行榜會重置（先試玩可以）
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib'); // v2.9.53 存檔gzip壓縮，避免DB長大超過Upstash REST請求上限
const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data.json');
/* v2.9.54 Render環境變數貼錯自動清洗：兩筆被貼成一整段
   UPSTASH_REDIS_REST_URL="https://...upstash.io"\nUPSTASH_REDIS_REST_TOKEN="..."
   黏在同一個值裡。從兩個env值合併文字中抓URL與TOKEN，去引號去換行。 */
function cleanUpstashEnv(){
  const raw=[process.env.UPSTASH_REDIS_REST_URL||'',process.env.UPSTASH_REDIS_REST_TOKEN||''].join('\n');
  const urlM=raw.match(/https:\/\/[A-Za-z0-9.-]+\.upstash\.io/);
  let tok='';
  const tokM=raw.match(/UPSTASH_REDIS_REST_TOKEN\s*=\s*"([^"\s]{20,})"/)
    ||raw.match(/UPSTASH_REDIS_REST_TOKEN\s*=\s*([A-Za-z0-9._\-+/=]{20,})/); // v2.9.55 引號內整串抓，不受字元集限制
  if(tokM) tok=tokM[1];
  if(!tok){ // TOKEN值本身乾淨（長token字串）或黏了URL時，抓最長token片段
    const cands=(raw.replace(/https:\/\/[A-Za-z0-9.-]+\.upstash\.io/g,'')
      .match(/[A-Za-z0-9._\-+/=]{30,}/g)||[])
      .filter(s=>!/UPSTASH|REDIS|REST|TOKEN|URL/.test(s));
    cands.sort((a,b)=>b.length-a.length); tok=cands[0]||'';
  }
  return { url:urlM?urlM[0]:'', tok:tok.replace(/["'\s]/g,'') };
}
const _up=cleanUpstashEnv();
const UP_URL=_up.url, UP_TOK=_up.tok;
function safeErr(e){ // 錯誤訊息不准露token/URL原文
  let s=String(e&&e.message||e);
  if(UP_TOK) s=s.split(UP_TOK).join('<redacted>');
  s=s.replace(/Bearer\s+\S+/g,'Bearer <redacted>')
     .replace(/[A-Za-z0-9._\-+/=]{40,}/g,'<redacted>');
  return s.slice(0,120);
}

let db = { players: {}, records: [] };
let dbLoadOk=false; // v2.9.49 載入失敗不准存檔，空DB/佔位不准蓋真庫存
/* v2.9.53 永久保存修復（2026-12-26 真人資料補傳後重啟又變0）根源：
   1) Upstash 回空結果(key不存在/資料庫被清)被當載入失敗，dbLoadOk永遠false，
      之後所有存檔被擋且錯誤被吞，資料只活在記憶體，重啟就變0，補傳也存不進去。
   2) 開機載入網路失敗只重試5次就永久擋存檔，不再重試。
   3) SET只看HTTP狀態不驗回應內容，存檔失敗沒人知道。
   修法：空結果=全新資料庫，允許存檔並立刻寫入建立key；載入失敗背景每20秒重試，
   成功時與記憶體中已補傳資料合併(較新者勝)；存檔gzip壓縮+驗證result=OK+
   失敗10秒自動重存；/api/health顯示保存狀態(不露token)。 */
let dbLoadState='init', dbLastLoadErr='', dbLastSaveOkAt=0, dbLastSaveErr='', dbPayloadBytes=0, dbLoadRetryTimer=null;
function dbCounts(){ return { players:Object.keys(db.players||{}).length,
  stockAccounts:Object.keys((db.stockGame&&db.stockGame.accounts)||{}).length }; }
function mergeLoadedDb(loaded){ // 載入晚成功：雲端為底，記憶體補傳的較新資料保留
  const mem=db; db=loaded;
  if(!db.players)db.players={}; if(!Array.isArray(db.records))db.records=[];
  for(const [k,v] of Object.entries(mem.players||{})){
    if(!db.players[k]||(v&&v.ts||0)>(db.players[k].ts||0)) db.players[k]=v; }
  const mg=mem.stockGame, lg=db.stockGame;
  if(mg&&mg.accounts){ if(!lg||typeof lg!=='object')db.stockGame={accounts:{},ai:{}};
    if(!db.stockGame.accounts)db.stockGame.accounts={};
    for(const [k,v] of Object.entries(mg.accounts)){
      const cur=db.stockGame.accounts[k];
      if(!cur||(v.seq||0)>(cur.seq||0)||((v.seq||0)===(cur.seq||0)&&(v.updatedAt||0)>(cur.updatedAt||0)))
        db.stockGame.accounts[k]=v; } }
  if(mem.sgBackup&&mem.sgBackup.accounts){
    if(!db.sgBackup||typeof db.sgBackup!=='object')db.sgBackup={accounts:{}};
    if(!db.sgBackup.accounts)db.sgBackup.accounts={};
    for(const [k,v] of Object.entries(mem.sgBackup.accounts))
      if(!db.sgBackup.accounts[k])db.sgBackup.accounts[k]=v; }
  if(!db.secret&&mem.secret)db.secret=mem.secret;
}
/* v2.9.55 載入修復：舊存檔 body 用 JSON.stringify(packed)，Upstash 把 body 原樣
   當 value 存，存進去的是帶引號的 "\"gz1:...\""。舊版載入先看 gz1: 前綴（被引號擋住），
   JSON.parse 後得到字串不是物件 → db parse bad。Render 上靠記憶體沒重載所以沒爆，
   Railway 首次冷載入才爆。修法：解碼迴圈逐層拆（引號字串→gz1→JSON），
   新存檔改送 raw body 不再包引號。錯誤只報型別/長度/http狀態，不露內容與token。 */
function decodeDbResult(result){
  if(result==null||result==='') return null; // key不存在=全新庫
  if(typeof result==='object'&&!Array.isArray(result)) return result; // 已是物件
  if(typeof result!=='string')
    throw new Error('db-result-type-'+(Array.isArray(result)?'array':typeof result));
  let text=result;
  for(let depth=0;depth<4;depth++){
    text=text.trim();
    if(text.startsWith('gz1:')){
      try{ text=zlib.gunzipSync(Buffer.from(text.slice(4),'base64')).toString('utf8'); }
      catch(e){ throw new Error('db-gunzip-fail-len-'+text.length); }
      continue;
    }
    let parsed;
    try{ parsed=JSON.parse(text); }
    catch(e){ throw new Error('db-json-fail-len-'+text.length); }
    if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)) return parsed;
    if(typeof parsed==='string'){ text=parsed; continue; } // 帶引號的舊存檔，拆一層再解
    throw new Error('db-parse-bad-type-'+(parsed===null?'null':typeof parsed)+'-len-'+text.length);
  }
  throw new Error('db-parse-too-deep-len-'+String(result).length);
}
async function tryLoadOnce(){
  const _c=new AbortController(); const _t=setTimeout(()=>_c.abort(),20000);
  let r; try{ r=await fetch(UP_URL+'/get/jj-casino-db',
    {headers:{Authorization:'Bearer '+UP_TOK},signal:_c.signal}); }finally{ clearTimeout(_t); }
  const j=await r.json().catch(()=>null);
  if(!r.ok) throw new Error('upstash-http-'+r.status+((j&&j.error)?'-error':''));
  if(!j||typeof j!=='object') throw new Error('upstash-nonjson-http-'+r.status);
  if(j.error) throw new Error('upstash-error-http-'+r.status);
  if(!('result' in j)) throw new Error('upstash-no-result-field');
  const loaded=decodeDbResult(j.result);
  if(loaded===null) return 'empty'; // key不存在=全新庫，不是失敗
  mergeLoadedDb(loaded);
  return 'loaded';
}
async function loadDb() {
  if (UP_URL && UP_TOK) {
    for(let i=0;i<5;i++){
      try { const st=await tryLoadOnce();
        dbLoadOk=true; dbLoadState=st; dbLastLoadErr='';
        console.log('Upstash',st,'players:',dbCounts().players);
        if(st==='empty') saveDb(); // 立刻建立key，把記憶體已補傳資料存進去
        return;
      } catch (e) { dbLastLoadErr=safeErr(e);
        console.log('Upstash load fail', i, dbLastLoadErr);
        await new Promise(r=>setTimeout(r,1000*(i+1))); }
    }
    dbLoadState='load-failed-retrying';
    console.log('Upstash load FAILED: saves blocked, background retry every 20s');
    const retry=async()=>{ if(dbLoadOk)return;
      try{ const st=await tryLoadOnce(); dbLoadOk=true; dbLoadState=st; dbLastLoadErr='';
        console.log('Upstash late',st,'players:',dbCounts().players); saveDb();
      }catch(e){ dbLastLoadErr=safeErr(e);
        dbLoadRetryTimer=setTimeout(retry,20000); } };
    dbLoadRetryTimer=setTimeout(retry,20000);
    return;
  }
  dbLoadState='file-mode-no-upstash-env';
  console.log('WARNING: UPSTASH env not set, file mode (ephemeral on Render)');
  try { db = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) {}
  dbLoadOk=true;
  console.log('loaded from file, players:', Object.keys(db.players || {}).length);
}
let saveTimer = null, saveRetryTimer=null;
/* v2.9.44 存檔排隊＋序號：舊存檔不准後到蓋掉新存檔（股票買完被覆蓋的根源）。
   每次存檔帶遞增序號，寫入嚴格排隊；saveDbNow 等真的寫進 Upstash 才回。 */
let dbGen=0, savedGen=0, saveRunning=false; const saveWaiters=[];
function trimDbForSave(){ // 只砍本來就只服務尾段的帳本，避免payload無限長大
  if(Array.isArray(db.aiVsEvents)&&db.aiVsEvents.length>2000)db.aiVsEvents=db.aiVsEvents.slice(-2000);
  if(Array.isArray(db.records)&&db.records.length>1000)db.records=db.records.slice(-1000);
  if(Array.isArray(db.newsSeenIds)&&db.newsSeenIds.length>400)db.newsSeenIds=db.newsSeenIds.slice(-400);
}
async function writeDbOnce(){
  if(!dbLoadOk) throw new Error('db-not-loaded'); // v2.9.49
  trimDbForSave();
  const payload=JSON.stringify(db);
  if (UP_URL && UP_TOK) {
    const packed='gz1:'+zlib.gzipSync(Buffer.from(payload,'utf8')).toString('base64');
    dbPayloadBytes=packed.length;
    const _c=new AbortController(); const _t=setTimeout(()=>_c.abort(),15000);
    let r; try{ r=await fetch(UP_URL + '/set/jj-casino-db', {
      method: 'POST', headers: { Authorization: 'Bearer ' + UP_TOK, 'Content-Type': 'text/plain' },
      body: packed, signal:_c.signal }); }finally{ clearTimeout(_t); } // v2.9.55 raw body，勿再JSON.stringify包引號
    const j=await r.json().catch(()=>null);
    if(!r.ok||!j||j.error||j.result!=='OK')
      throw new Error('upstash set '+(r.status||'')+((j&&j.error)?' error':' bad-result'));
  } else {
    dbPayloadBytes=payload.length;
    fs.writeFileSync(DATA, payload);
  }
  dbLastSaveOkAt=Date.now(); dbLastSaveErr='';
}
function queueSave(){ // v2.9.48 合併排隊：塞車時只寫最新一份，不排一串舊存檔卡成交
  const gen=++dbGen;
  const done=new Promise((resolve,reject)=>saveWaiters.push({gen,resolve,reject}));
  if(!saveRunning){ saveRunning=true;
    (async()=>{ try{
      while(savedGen<dbGen){ const target=dbGen; let err=null;
        for(let i=0;i<3;i++){ try{ await writeDbOnce(); err=null; break; }
          catch(e){ err=e; await new Promise(r=>setTimeout(r,500*(i+1))); } }
        if(err){ dbLastSaveErr=safeErr(err);
          console.log('saveDb fail gen',target,dbLastSaveErr);
          for(let i=saveWaiters.length-1;i>=0;i--) if(saveWaiters[i].gen<=target)
            saveWaiters.splice(i,1)[0].reject(err);
          // v2.9.53 存檔失敗自動重存，不等下一次異動才存
          clearTimeout(saveRetryTimer);
          saveRetryTimer=setTimeout(()=>{ if(savedGen<dbGen)queueSave().catch(()=>{}); },10000);
          break; }
        savedGen=target;
        for(let i=saveWaiters.length-1;i>=0;i--) if(saveWaiters[i].gen<=savedGen)
          saveWaiters.splice(i,1)[0].resolve();
      }
    } finally { saveRunning=false;
      if(saveWaiters.length&&savedGen<dbGen) queueSave().catch(()=>{}); } })();
  }
  return done;
}
function saveDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(()=>{ queueSave().catch(()=>{}); }, 300);
}
async function saveDbNow(){ // 成交/結算當下立刻存，等回應才算數
  clearTimeout(saveTimer);
  await queueSave();
}
process.on('SIGTERM',()=>{ // Render重啟前盡量把最新狀態存進Upstash
  const t=setTimeout(()=>process.exit(0),4000);
  saveDbNow().catch(()=>{}).finally(()=>{clearTimeout(t);process.exit(0);});
});
// v2.9.5 帳號密碼：密碼只存 scrypt 雜湊＋鹽，永不外露；token 用主機密鑰簽
function ensureSecret(){ if(!db.secret){ db.secret=crypto.randomBytes(32).toString('hex'); saveDb(); } return db.secret; }
function hashPw(pw){ const salt=crypto.randomBytes(16).toString('hex');
  return { salt, hash: crypto.scryptSync(String(pw), salt, 32).toString('hex') }; }
function verifyPw(pw, rec){ if(!rec||!rec.pwHash||!rec.pwSalt) return false;
  const h=crypto.scryptSync(String(pw), rec.pwSalt, 32);
  const old=Buffer.from(rec.pwHash,'hex');
  return h.length===old.length && crypto.timingSafeEqual(h, old); }
function makeToken(name, rec){ return crypto.createHmac('sha256', ensureSecret())
  .update(norm(name)+'.'+(rec.pwHash||'')).digest('hex'); }
function tokenOk(name, token){ const rec=db.players[norm(name)];
  if(!rec||!rec.pwHash) return true; // 還沒設密碼的舊玩家（遷移期）
  if(!token) return false;
  const want=Buffer.from(makeToken(name,rec)), got=Buffer.from(String(token));
  return want.length===got.length && crypto.timingSafeEqual(want, got); }
function publicPlayer(pl){ if(!pl) return pl; const {pwHash,pwSalt,beyLock,...rest}=pl;
  return Object.assign(rest,{hasPassword:!!pwHash}); }
function publicPlayers(){ return Object.values(db.players).map(publicPlayer); }
const sseClients = new Set();
/* v2.9.10 在線真人：記憶體 presence（不存檔），12秒沒心跳自動離線 */
const presenceMap=new Map();
function freshPresence(){const now=Date.now();
  for(const [id,e] of presenceMap)if(now-e.ts>12000)presenceMap.delete(id);
  return [...presenceMap.values()]}
/* v2.9.11 賭場廣播：只有 J爸（名字+token 伺服器驗證）能發；最近一則存 db，
   SSE 即時推播＋心跳回傳，離線後來的人 10 分鐘內看得到最近一則 */
const BROADCAST_TTL=10*60*1000;
function latestBroadcast(){const now=Date.now();
  // v2.9.25 新聞放過就不要重複：新聞只在插播當下即時推給在線的人，
  // 不放進 latestBroadcast，重新整理/新玩家進來/心跳都不補播舊新聞
  const cands=[db.broadcast].filter(b=>b&&b.text&&b.kind!=='news'&&now-(b.ts||0)<=BROADCAST_TTL)
    .sort((a,b)=>(b.ts||0)-(a.ts||0));
  if(cands.length)return cands[0];
  const r=db.randomBroadcast; // 隨機宣導只給剛進來的人看新鮮的，不蓋手動/贏錢/新聞廣播
  return r&&r.text&&now-(r.ts||0)<=3*60*1000?r:null}
/* v2.9.14 隨機真實賭場廣播：伺服器統一每5分鐘一則，宣導＋好笑碎唸混合，
   短時間不重複；有人在線才播。台詞全原創。 */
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
let randomBcRecent=[],nextRandomBcAt=Date.now()+(Number(process.env.RANDOM_BC_FIRST_MS)||5*60*1000);
function pickRandomBcLine(){
  let idx,tries=0;
  do{idx=Math.floor(Math.random()*RANDOM_BC_LINES.length);tries++}
  while(randomBcRecent.includes(idx)&&tries<30);
  randomBcRecent.push(idx);if(randomBcRecent.length>8)randomBcRecent.shift();
  let text=RANDOM_BC_LINES[idx];
  if(text.includes('{name}')){
    const names=[...new Set([...freshPresence().map(e=>e.name),
      ...Object.values(db.players||{}).map(e=>e.name)].filter(Boolean))];
    text=text.replace('{name}',names.length?names[Math.floor(Math.random()*names.length)]:'各位賓客');
  }
  return text.slice(0,100);
}
/* v2.9.14 福利buff：抽到福利時該台/桌10分鐘贏錢+10%真的生效，刷新不疊加倍率 */
const PROMO_GAMES=['拉霸機','小瑪莉','麻將','德州撲克','大老二','撿紅點','UNO','排七','抽鬼牌','接龍','練功房','挑戰盃','21點','骰子猜大小','骰子猜點數','骰子豹子','戰鬥陀螺X']; // v2.9.46 福利台含骰子/陀螺
function currentPromo(){const p=db.promo;
  return p&&PROMO_GAMES.includes(p.game)&&Date.now()<p.until?p:null}
function makePromo(){
  const game=PROMO_GAMES[Math.floor(Math.random()*PROMO_GAMES.length)];
  const until=Date.now()+10*60*1000;
  const hm=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(until));
  const hh=hm.slice(0,2),mm=hm.slice(3,5);
  const lines=[
    '🔥 '+game+'熱機放福利！10分鐘內贏錢額外加碼10%（到 '+hh+':'+mm+'），快來坐！',
    '🔥 福利時間：'+game+'現在進去，贏錢加碼10%，持續10分鐘（到 '+hh+':'+mm+'）！',
    '🔥 '+game+'缺人放福利，10分鐘內贏錢多拿10%（到 '+hh+':'+mm+'），手腳要快！'];
  return {text:lines[Math.floor(Math.random()*lines.length)],
    promo:{id:'promo-'+Date.now().toString(36)+'-'+crypto.randomBytes(3).toString('hex'),
      game,pct:10,until}};
}
function randomBroadcastNow(){
  const isPromo=Math.random()<0.3; // 宣導/碎唸/笑話/福利輪流隨機
  const made=isPromo?makePromo():{text:pickRandomBcLine(),promo:null};
  if(made.promo)db.promo=made.promo; // 刷新覆蓋舊buff，倍率不疊加
  db.randomBroadcast={id:'rand-'+Date.now().toString(36)+'-'+crypto.randomBytes(3).toString('hex'),
    from:'賭場',text:made.text,ts:Date.now(),kind:'random',promo:made.promo};
  saveDb();sseSend({announcement:db.randomBroadcast,autoBroadcast:autoBcSettings(),promo:currentPromo()});
  return db.randomBroadcast;
}
setInterval(()=>{ // 有人在線、開關開、時間到才播；沒人就順延不浪費
  if(!autoBcSettings().randomOn){nextRandomBcAt=Date.now()+60000;return}
  if(Date.now()<nextRandomBcAt)return;
  if(!freshPresence().length){nextRandomBcAt=Date.now()+60000;return}
  randomBroadcastNow();
  nextRandomBcAt=Date.now()+5*60*1000; // 定案5分鐘喊一次
},20000);
/* v2.9.15 重大新聞插播：每30分鐘抓一次公開 RSS（中央社/公視，實測可抓），
   有新標題才插播一則（LED閃框、連播三次，客端處理），同一則不重複。
   照標題播＋來源，不編造、不評論；抓不到就跳過。 */
const NEWS_SOURCES=[
 {name:'中央社',url:'https://feeds.feedburner.com/rsscna/politics'},
 {name:'公視',url:'https://news.pts.org.tw/xml/newsfeed.xml'}];
const NEWS_INTERVAL_MS=Number(process.env.NEWS_INTERVAL_MS)||30*60*1000; // 定案30分鐘一次
let nextNewsAt=Date.now()+(Number(process.env.NEWS_FIRST_MS)||20000),newsFetching=false;
function decodeXml(t){return String(t||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1')
  .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"')
  .replace(/&#39;|&apos;/g,"'").replace(/&amp;/g,'&').replace(/<[^>]+>/g,'').trim()}
function parseRss(xml,source){
  const items=[];
  const blocks=String(xml).match(/<(?:item|entry)[\s>][\s\S]*?<\/(?:item|entry)>/g)||[];
  for(const b of blocks){
    const pick=tag=>{const m=b.match(new RegExp('<'+tag+'[^>]*>([\\s\\S]*?)</'+tag+'>'));return m?decodeXml(m[1]):''};
    const title=pick('title');
    const id=pick('guid')||pick('id')||pick('link')||title;
    const dateStr=pick('pubDate')||pick('updated')||pick('published');
    const ts=dateStr?Date.parse(dateStr):NaN;
    if(title&&id)items.push({id:source+':'+id,title:title.slice(0,120),source,
      ts:isFinite(ts)?ts:Date.now()});
    if(items.length>=10)break;
  }
  return items;
}
async function fetchNewsItems(){
  const all=[];
  for(const src of NEWS_SOURCES){
    try{
      const ctl=new AbortController();const timer=setTimeout(()=>ctl.abort(),8000);
      const r=await fetch(src.url,{signal:ctl.signal,headers:{'User-Agent':'Mozilla/5.0 JJ-Casino-News'}});
      clearTimeout(timer);
      if(!r.ok)continue;
      all.push(...parseRss(await r.text(),src.name));
    }catch(e){console.log('news fetch fail',src.name,e.message)}
  }
  return all.sort((a,b)=>b.ts-a.ts);
}
async function newsTick(){
  if(newsFetching||Date.now()<nextNewsAt)return;
  if(!autoBcSettings().newsOn){nextNewsAt=Date.now()+60000;return}
  if(!freshPresence().length){nextNewsAt=Date.now()+60000;return} // 沒人就順延，不浪費插播
  newsFetching=true;
  try{
    const items=await fetchNewsItems();
    nextNewsAt=Date.now()+NEWS_INTERVAL_MS;
    if(!items.length)return; // 抓不到跳過，不播假新聞
    db.newsCache={items:items.slice(0,10),fetchedAt:Date.now()};
    // v2.9.25 去重鍵＝來源ID＋標題雜湊（同標題換來源/guid 也不重播）
    const titleKey=it=>'t:'+crypto.createHash('sha256')
      .update(String(it.title||'').replace(/\s+/g,'')).digest('hex').slice(0,20);
    const seen=new Set(Array.isArray(db.newsSeenIds)?db.newsSeenIds:[]);
    const firstRun=seen.size===0; // 雲端重啟/部署清空後第一次抓：現有新聞全登記不播，避免重播舊聞
    const fresh=firstRun?[]:items.filter(it=>!seen.has(it.id)&&!seen.has(titleKey(it))
      &&Date.now()-it.ts<12*3600*1000);
    items.forEach(it=>{seen.add(it.id);seen.add(titleKey(it))}); // 本批都登記，下次只播真正新的
    db.newsSeenIds=[...seen].slice(-400);
    if(firstRun)console.log('news seed only (no replay):',items.length);
    if(fresh.length){
      const it=fresh[0]; // 一次只插播最新一則
      const text=('📰 重大新聞：'+it.title+'（'+it.source+'）').slice(0,160);
      db.newsBroadcast={id:'news-'+crypto.createHash('sha256').update(it.id).digest('hex').slice(0,16),
        from:'新聞',text,ts:Date.now(),kind:'news',source:it.source,title:it.title};
      sseSend({announcement:db.newsBroadcast,autoBroadcast:autoBcSettings(),promo:currentPromo()});
      console.log('news broadcast:',text);
    }
    saveDb();
  }finally{newsFetching=false}
}
setInterval(()=>{newsTick().catch(()=>{})},20000);
function sseSend(obj){const msg='data: '+JSON.stringify(obj)+'\n\n';
  sseClients.forEach(res=>{try{res.write(msg)}catch(e){}})}
function autoBcSettings(){const a=db.autoBroadcast;
  return {on:!a||a.on!==false,threshold:a&&[2000,5000,10000,15000].includes(a.threshold)?a.threshold:5000,
    randomOn:!a||a.randomOn!==false,newsOn:!a||a.newsOn!==false}}
function broadcast() { sseSend({ players: publicPlayers(), announcement: latestBroadcast(), autoBroadcast: autoBcSettings(), promo: currentPromo() }); }
const norm = n => String(n || '').trim().toLowerCase() || '玩家1';
/* v2.9.10 一次性充值憑證：固定 credit id，登入/同步時套用，只加一次。
   客端已領清單（local.credits / profile credits）送回核對：雲端部署清空後
   帶已領清單登入只登記不重加；換裝置第一次登入照樣領得到。 */
const CREDIT_DEFS=[{id:'credit-fengjia-20261224-1m',name:'逢甲夜市',amount:1016500,
  label:'🎁 主管感謝測試，充值 $1,000,000 並補回差額 $16,500'},
 // v2.9.30 玩家2錢不見補回：雲端清空佔位$50,000蓋掉真紀錄，補到$850,000。
 // target=補到這個金額為止：已被其他裝置修復到$850,000就不再加，避免重複補兩次。
 {id:'credit-player2-20261224-restore',name:'玩家2',amount:800000,target:850000,
  label:'🎁 主管補回：你的錢包恢復成 $850,000'},
 // v2.9.31 上一筆用712,800當基準只補137,200，iPad本機50,000加上去變187,200又蓋回雲端。
 // 新id再補差額到$850,000為止；已到目標加0不重複，登入跳提示。
 {id:'credit-player2-20261224-restore2',name:'玩家2',amount:800000,target:850000,
  label:'🎁 主管補回：你的錢包恢復成 $850,000'}];
const creditsFor=name=>CREDIT_DEFS.filter(c=>norm(c.name)===norm(name));
const creditIds=list=>Array.isArray(list)?list.map(x=>typeof x==='string'?x:(x&&x.id)).filter(Boolean):[];
function grantRecord(c,amount){return {id:c.id,amount:amount==null?c.amount:amount,
  target:c.target||undefined,label:c.label,ts:Date.now()}}
// target 型補回只補到目標金額；一般充值照金額加
function creditAdd(c,balance){return c.target?Math.max(0,Math.min(c.amount,c.target-Math.round(balance))):c.amount}
const isPlaceholder = pl => pl && Math.round(pl.balance) === 50000 && !pl.stats;
/* v2.9.34 防作弊：假帳號清除名單，雲端/本機快取合併都擋掉，不准復活 */
const BANNED_NAMES=new Set(['proof-9f3a','proof-repair-1']);
const isBanned=name=>BANNED_NAMES.has(norm(name));
function purgeBanned(){let changed=false;
  Object.keys(db.players||{}).forEach(k=>{if(BANNED_NAMES.has(k)){delete db.players[k];changed=true}});
  if(Array.isArray(db.records)){const n=db.records.length;
    db.records=db.records.filter(e=>{const nm=e&&(e.profileName||(e.players||[])[0]);
      return !(e&&e.gameId==='casino-profile'&&nm&&isBanned(nm))});
    if(db.records.length!==n)changed=true}
  for(const [id,e] of presenceMap)if(isBanned(e.name))presenceMap.delete(id);
  if(changed)saveDb(); return changed}
/* v2.9.34 金額合理上限：起始$50,000＋結算紀錄淨贏＋一次性充值/管理員調整＋$200,000寬限
   （週獎金/免費補滿等無結算紀錄的入帳）。單次上傳跳升超過上限且無結算紀錄支持→夾住。
   只有 J爸 管理員改金幣能直接設金額（/api/admin-coins 已驗 token）。 */
const BALANCE_SLACK=200000;
function statsNet(stats){const g=stats&&stats.games;if(!g||typeof g!=='object')return 0;
  return Object.values(g).reduce((a,x)=>a+(Number(x&&x.net)||0),0)}
function plausibleCap(name,stats,credits){
  let cap=50000+Math.max(0,statsNet(stats))+BALANCE_SLACK;
  creditsFor(name).forEach(c=>cap+=c.amount);
  (credits||[]).forEach(g=>{if(g&&g.admin&&g.amount>0)cap+=Math.round(g.amount)});
  return cap}
function clampBalance(name,balance,stats,old,opts){
  balance=Math.max(0,Math.round(balance));
  const baseline=opts&&typeof opts.baseline==='number'?opts.baseline:null;
  if(!old||isPlaceholder(old)){
    if(baseline!=null)return Math.min(balance,Math.max(plausibleCap(name,stats,old&&old.credits),baseline+BALANCE_SLACK));
    return Math.min(balance,plausibleCap(name,stats,old&&old.credits));}
  const netDelta=statsNet(stats)-statsNet(old.stats);
  const unclaimedAdmin=(old.credits||[]).filter(g=>g&&g.admin&&g.amount>0&&!(opts&&opts.incomingCredits||[]).includes(g.id))
    .reduce((a,g)=>a+Math.round(g.amount),0);
  const allow=Math.max(BALANCE_SLACK,netDelta+BALANCE_SLACK)+unclaimedAdmin;
  return Math.min(balance,Math.max(0,Math.round(old.balance))+allow)}
// v2.9.32 管理員調整過的帳號，舊 target 補回憑證作廢，不准把調低的錢又補回目標
const adminSupersedes=(credits,c)=>!!(c.target&&(credits||[]).some(g=>g&&g.admin));
function upsertPlayer(p, authToken, opts) { // 回 true 或拒絕原因字串
  if (!p || !p.name || typeof p.balance !== 'number' || !isFinite(p.balance)) return 'bad';
  const k = norm(p.name), old = db.players[k];
  if (isBanned(p.name)) return 'banned'; // v2.9.34 假帳號不准復活
  if (old && old.pwHash && !tokenOk(p.name, authToken)) return 'unauthorized'; // v2.9.5 有密碼就要 token
  // v2.9.46 陀螺PvP託管/結算鎖：舊快照不准蓋掉已扣注/已結算金額
  if (old && old.beyLock && Date.now() < old.beyLock.until
      && (p.ts || 0) < old.beyLock.ts && Math.round(p.balance) !== old.beyLock.balanceAfter)
    return 'bey-locked';
  const ts = p.ts || Date.now();
  // v2.9.10 充值憑證：保留已領紀錄；雲端已加過、但上傳的本機還沒領（舊版/未套用）
  // → 上傳金額是未含充值的本機金額，伺服器補上充值再存，不能被蓋回未充值金額
  const incomingCredits=creditIds(p.credits);
  let balance=clampBalance(p.name,p.balance,p.stats,old,Object.assign({},opts,{incomingCredits:creditIds(p.credits)})); // v2.9.34 異常跳升夾住
  const credits=Array.isArray(old&&old.credits)?old.credits.slice():[];
  credits.filter(g=>g&&g.admin&&!incomingCredits.includes(g.id))
    .forEach(g=>{balance+=Math.round(g.amount||0)}); // v2.9.32 管理員調整未領：舊金額上傳補上差額，不蓋掉調整
  creditsFor(p.name).filter(c=>!adminSupersedes(credits,c)).forEach(c=>{
    const serverClaimed=credits.some(g=>g.id===c.id);
    if(serverClaimed&&!incomingCredits.includes(c.id))balance+=creditAdd(c,balance); // v2.9.30 target型只補到目標，舊裝置上傳不重複加
    if(serverClaimed&&incomingCredits.includes(c.id)&&c.target&&balance<c.target){ // v2.9.31 舊版把部分補額加到低本機錢包又上傳，不准蓋掉已補到目標的雲端
      const g=credits.find(x=>x.id===c.id);
      if(g&&Date.now()-(g.ts||0)<15*60*1000)balance=c.target;}
    if(incomingCredits.includes(c.id)&&!serverClaimed)credits.push(grantRecord(c));
  });
  // v2.9.9 $50,000無紀錄佔位不准蓋掉已有真紀錄的錢包（雲端清空重建的佔位最常見）
  if (old && !isPlaceholder(old) && isPlaceholder(p)) return 'placeholder';
  if (old && (old.ts || 0) > ts && !isPlaceholder(old)) return 'stale'; // 舊資料不蓋新資料；佔位可被本機補傳取代
  const favsIn=Array.isArray(p.stockFavs)?p.stockFavs.filter(f=>f&&f.code).slice(0,30)
    .map(f=>({code:String(f.code).slice(0,10),name:String(f.name||'').slice(0,24)})):null;
  const favs=(favsIn&&(p.stockFavsAt||0)>=(old&&old.stockFavsAt||0))?favsIn:(old&&old.stockFavs)||favsIn||[];
  db.players[k] = { name: String(p.name).slice(0, 24), skin: p.skin || 'jj',
    balance: Math.max(0, Math.round(balance)), stats: p.stats || null, ts, credits,
    stockFavs:favs, stockFavsAt:Math.max(p.stockFavsAt||0,old&&old.stockFavsAt||0),
    stockPhone:!!(p.stockPhone||(old&&old.stockPhone)), stockPhoneAt:Math.max(p.stockPhoneAt||0,old&&old.stockPhoneAt||0),
    pwHash: old ? old.pwHash : undefined, pwSalt: old ? old.pwSalt : undefined, beyLock: old ? old.beyLock : undefined };
  saveDb(); broadcast();
  return true;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function sendJson(res, obj, status) {
  const b = JSON.stringify(obj);
  res.writeHead(status || 200, { 'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  res.end(b);
}
function readBody(req) {
  return new Promise(resolve => {
    let s = ''; req.on('data', c => { s += c; if (s.length > 2e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch (e) { resolve({}); } });
  });
}


/* v2.9.18 股票觀看室：證交所即時報價代理（快取20秒節流，抓不到回最後一份＋時間，不編假數字） */
const stockCache=new Map(); let stockListCache={at:0,list:[]};
async function fetchT(url,opts,ms){ const c=new AbortController(); const t=setTimeout(()=>c.abort(),ms||6000);
 try{ return await fetch(url,Object.assign({},opts||{},{signal:c.signal})); }finally{ clearTimeout(t); } } // v2.9.47 外部抓價逾時，不無限轉
const num=v=>{const n=parseFloat(String(v==null?'':v).replace(/,/g,''));return isFinite(n)?n:null};
async function twseQuotes(codes){ // codes: ['t00','2330',...] 上市 tse_、上櫃 otc_ 都試
  const key=codes.join(','); const hit=stockCache.get(key);
  if(hit&&Date.now()-hit.at<20000)return hit.data;
  const ex=codes.flatMap(c=>c==='t00'?['tse_t00.tw']:['tse_'+c+'.tw','otc_'+c+'.tw']).join('|');
  try{
    const r=await fetchT('https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch='+encodeURIComponent(ex)+'&json=1&delay=0',
      {headers:{'User-Agent':'Mozilla/5.0','Referer':'https://mis.twse.com.tw/stock/fibest.jsp'}},6000);
    const j=await r.json(); const byCode={};
    (j.msgArray||[]).forEach(m=>{ if(!m.c||byCode[m.c])return;
      const prev=num(m.y); const price=num(m.z)!==null?num(m.z):(num(m.pz)!==null?num(m.pz):prev); // 盤後/無成交用昨收當最後價，不編假價
      byCode[m.c]={code:m.c,name:m.n||m.c,price,prev,
        change:(price!==null&&prev!==null)?+(price-prev).toFixed(2):null,
        changePct:(price!==null&&prev)?+((price-prev)/prev*100).toFixed(2):null,
        open:num(m.o),high:num(m.h),low:num(m.l),
        volume:num(m.v),amount:num(m.m), // 張 / 指數成交金額(百萬)
        time:(m.d||'')+' '+(m.t||''),ex:m.ex};});
    const data={quotes:codes.map(c=>byCode[c]).filter(Boolean),fetchedAt:Date.now(),source:'臺灣證券交易所即時資訊'};
    stockCache.set(key,{at:Date.now(),data}); return data;
  }catch(e){ if(hit)return Object.assign({},hit.data,{stale:true});
    return {quotes:[],fetchedAt:0,error:'fetch-fail',source:'臺灣證券交易所即時資訊'}; }
}
async function stockTopVolume(){ // 成交量前10：證交所排行名單＋今日即時量重排
  const hit=stockCache.get('__top10');
  if(hit&&Date.now()-hit.at<60000)return hit.data;
  try{
    const r=await fetchT('https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX20?response=json',
      {headers:{'User-Agent':'Mozilla/5.0'}},6000);
    const j=await r.json();
    const codes=(j.data||[]).map(row=>String(row[1])).filter(Boolean).slice(0,20);
    const q=await twseQuotes(codes);
    const top=q.quotes.filter(x=>x.volume!==null).sort((a,b)=>b.volume-a.volume).slice(0,10);
    const data={top,rankDate:j.date||'',fetchedAt:Date.now(),source:'臺灣證券交易所'};
    stockCache.set('__top10',{at:Date.now(),data}); return data;
  }catch(e){ if(hit)return Object.assign({},hit.data,{stale:true});
    return {top:[],fetchedAt:0,error:'fetch-fail'}; }
}
async function stockSearch(q){ q=String(q||'').trim(); if(!q)return [];
  if(/^[0-9A-Za-z]{4,6}$/.test(q)){ const d=await twseQuotes([q.toUpperCase()]);
    if(d.quotes.length)return d.quotes; }
  if(Date.now()-stockListCache.at>12*3600*1000||!stockListCache.list.length){
    try{ const r=await fetchT('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL',
        {headers:{'User-Agent':'Mozilla/5.0'}},8000);
      const j=await r.json();
      stockListCache={at:Date.now(),list:(j||[]).map(x=>({code:x.Code,name:x.Name}))};
    }catch(e){} }
  const hits=stockListCache.list.filter(x=>x.code.includes(q)||x.name.includes(q)).slice(0,8);
  if(!hits.length)return [];
  const d=await twseQuotes(hits.map(h=>h.code)); return d.quotes;
}
async function stockChart(code){ // Yahoo 日內走勢（指數 ^TWII、個股 code.TW/.TWO）
  const key='chart:'+code, hit=stockCache.get(key);
  if(hit&&Date.now()-hit.at<60000)return hit.data;
  const syms=code==='t00'?['%5ETWII']:[code+'.TW',code+'.TWO'];
  for(const sym of syms){ try{
    const r=await fetchT('https://query1.finance.yahoo.com/v8/finance/chart/'+sym+'?range=1d&interval=5m',
      {headers:{'User-Agent':'Mozilla/5.0'}},6000);
    const j=await r.json(), res=j&&j.chart&&j.chart.result&&j.chart.result[0];
    if(!res||!res.timestamp)continue;
    const closes=(res.indicators.quote[0]||{}).close||[];
    const pts=res.timestamp.map((t,i)=>({t,price:closes[i]})).filter(x=>x.price!=null);
    if(!pts.length)continue;
    const data={points:pts,prevClose:res.meta.chartPreviousClose||null,fetchedAt:Date.now()};
    stockCache.set(key,{at:Date.now(),data}); return data;
  }catch(e){} }
  if(hit)return Object.assign({},hit.data,{stale:true});
  return {points:[],fetchedAt:0,error:'fetch-fail'};
}


/* v2.9.43 J幣股票比賽：獨立J幣（每人初始100萬，與賭城錢包分開，依名字存雲端/Upstash）。
   真股價買賣（TWSE即時），伺服器驗餘額/持股，J幣只能靠買賣股票變動，不能灌錢。
   2026-12-28 週一正式計績：之前可先買佈局；比賽開始後第一次結算總資產當基準算報酬率。
   AI 150位也參賽：同樣100萬、真股價買進（建立當下市價），不作弊。 */
const SG_START=Date.parse('2026-12-28T00:00:00+08:00');
const SG_INIT=1000000, SG_FEE=0.001425, SG_TAX=0.003;
const SG_AI_POOL=['2330','2317','2454','2308','2382','2412','2881','2882','2891','1301','1303','2002','2303','3711','2357','3008','1216','2912','2207','2603','2615','2886','2892','2884','5871','3231','2379','3034','2408','2609'];
const SG_AI_NAMES=['暗黑破壞神','蒼藍猛獸','夜之帝王','麻將魔王','拉霸修羅','影之賭聖','深淵凝視者','緋紅騎士','絕對零度','雷霆戰神','闇夜獵手','龍之傳人','不死鳥','幻影刺客','星辰守護者','血色薔薇','孤獨的狼','命運之子','虛空行者','聖光審判者','魔劍士','夜叉丸','九尾妖狐','冰封王座','烈焰魔女','暗影君主','天選之人','破滅之刃','蒼穹之翼','冥界使者','黑炎龍','白銀聖騎士','紫電狂刀','修羅場之王','賭場死神','牌桌霸主','連莊魔人','天胡傳說','鬼牌獵人','大老二之神','德州狂徒','小瑪莉女王','練功房霸王','挑戰盃之巔','接龍賢者','排七戰神','撿紅點魔導師','UNO破壞者','蒼藍賭徒','最終兵器','蒼穹霸主','幽冥使者','櫻花劍客','雷霆女神','深海巨獸','火焰領主','冰霜女王','暗影獵手','光明騎士','混沌魔王','星塵旅人','月光女巫','太陽神子','風暴之眼','大地守護者','天空之城主','海洋之心','森林精靈王','沙漠之狐','雪山飛狐','夜行者','破曉者','黃昏騎士','午夜魔術師','黎明戰士','鋼鐵俠客','翡翠龍','紅寶石公主','藍寶石王子','鑽石獵人','黃金賭徒','白銀槍手','青銅武士','黑鐵將軍','紫金法師','天行者','地行者','海行者','空行者','夢行者','幻影女王','魅影刺客','鬼影忍者','神影戰士','魔影法師','龍騎士','鳳凰女','麒麟兒','玄武將','白虎君','青龍使','朱雀姬','騰蛇君','勾陳將','太歲星君','賭神傳人','牌王之王','麻將天后','拉霸皇帝','德州女王','大老二王子','撿紅點公主','排七騎士','抽鬼牌獵人','接龍大師','練功狂人','挑戰者聯盟','幸運女神','財神爺','福星高照','招財貓王','進寶童子','金元寶','銀元寶','銅錢串','夜市霸主','珍奶女王','鹽酥雞王子','雞排俠客','臭豆腐魔王','滷肉飯之神','牛肉麵大師','小籠包公主','鳳梨酥王子','太陽餅騎士','黑糖珍珠姬','冬瓜茶俠','愛玉仙子','仙草魔王','豆花女王','機車騎士','捷運俠客','高鐵王子','台鐵公主','公車司機王','便利商店之神','夜市女王','廟口霸主','漁港之子','山林獵人'];
function sgIsPlaceholder(a){ return !!a && Math.round(a.cash||0)===SG_INIT &&
  !Object.keys(a.holdings||{}).length && !(a.trades||[]).length && !(a.seq||0); }
function sgRestoreKnown(g){ // v2.9.49 J爸庫存被佔位重置：恢復台積電400股+現金150792，只補佔位不動真帳
  const k=norm('J爸'), a=g.accounts[k];
  if(a && !sgIsPlaceholder(a)) return false;
  if(!a && !db.players[k]) return false; // 還沒這位玩家不先建
  g.accounts[k]={name:'J爸',cash:150792,holdings:{'2330':{code:'2330',name:'台積電',shares:400,avgCost:2120}},
    trades:[{id:'restore-20261225-jdad',ts:Date.now(),side:'buy',code:'2330',name:'台積電',shares:400,price:2120,fee:1208}],
    createdAt:(a&&a.createdAt)||Date.now(),seq:Math.max(1,(a&&a.seq)||0),updatedAt:Date.now(),
    restored:'20261225-jdad-2330x400-cash150792'};
  saveDb(); return true; }
function sgDb(){ if(!db.stockGame||typeof db.stockGame!=='object')db.stockGame={accounts:{},ai:{}};
  if(!db.stockGame.accounts||typeof db.stockGame.accounts!=='object')db.stockGame.accounts={};
  if(!db.stockGame.ai||typeof db.stockGame.ai!=='object')db.stockGame.ai={};
  // v2.9.50 全部真人J幣備份：帳戶被清/只剩100萬佔位時，用備份恢復所有人，不只J爸；佔位不蓋真庫存
  if(!db.sgBackup||typeof db.sgBackup!=='object')db.sgBackup={accounts:{}};
  if(!db.sgBackup.accounts||typeof db.sgBackup.accounts!=='object')db.sgBackup.accounts={};
  let changed=false;
  for(const [k,b] of Object.entries(db.sgBackup.accounts)){
    if(b&&!sgIsPlaceholder(b)&&(!db.stockGame.accounts[k]||sgIsPlaceholder(db.stockGame.accounts[k]))){
      db.stockGame.accounts[k]=JSON.parse(JSON.stringify(b)); changed=true; } }
  sgRestoreKnown(db.stockGame);
  for(const [k,a] of Object.entries(db.stockGame.accounts)){
    if(a&&!sgIsPlaceholder(a)&&JSON.stringify(db.sgBackup.accounts[k])!==JSON.stringify(a)){
      db.sgBackup.accounts[k]=JSON.parse(JSON.stringify(a)); changed=true; } }
  if(changed)saveDb();
  return db.stockGame; }
function sgRestoreFromLocal(name,local){ // v2.9.49 雲端只剩佔位/本機有真庫存：用本機快照恢復，不重置
  if(!local||typeof local!=='object')return false;
  const g=sgDb(),k=norm(name),cur=g.accounts[k];
  if(cur&&!sgIsPlaceholder(cur))return false;
  const holds=Array.isArray(local.holdings)?local.holdings:[];
  const cash=Math.round(Number(local.cash));
  if(!(local.seq>0)||!isFinite(cash)||cash<0||cash>SG_INIT*3)return false;
  if(!holds.length&&!(local.trades||[]).length)return false;
  const holdings={}; let mv=0;
  for(const h of holds){ const code=String(h.code||'').toUpperCase(),sh=Math.floor(Number(h.shares));
    if(!/^[0-9A-Z]{4,6}$/.test(code)||!(sh>0)||sh>1000000)return false;
    holdings[code]={code,name:String(h.name||code).slice(0,24),shares:sh,avgCost:Math.max(0,Number(h.avgCost)||0)};
    mv+=sh*(Number(h.price)||Number(h.avgCost)||0); }
  if(cash+mv>SG_INIT*3)return false;
  g.accounts[k]={name:String(name).slice(0,24),cash,holdings,
    trades:Array.isArray(local.trades)?local.trades.slice(-50):[],
    createdAt:(cur&&cur.createdAt)||Date.now(),seq:local.seq,updatedAt:Date.now(),restored:'local-snapshot'};
  saveDb(); return true; }
function sgAccount(name){ const g=sgDb(),k=norm(name);
  if(!g.accounts[k]){ g.accounts[k]={name:String(name).slice(0,24),cash:SG_INIT,holdings:{},trades:[],createdAt:Date.now()}; saveDb(); }
  sgRestoreKnown(g);
  return g.accounts[k]; }
function sgSeedRand(seed){ let a=0; for(const c of seed)a=(Math.imul(a,31)+c.charCodeAt(0))|0;
  return ()=>{ a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296; }; }
let sgAiTryAt=0;
async function sgEnsureAi(){ const g=sgDb(); if(Object.keys(g.ai).length>=SG_AI_NAMES.length)return;
  if(Date.now()-sgAiTryAt<60000)return; sgAiTryAt=Date.now(); // 抓不到價60秒後再試，不卡排行榜
  const q=await twseQuotes(SG_AI_POOL); const byCode={}; q.quotes.forEach(x=>{if(x.price>0)byCode[x.code]=x});
  const codes=Object.keys(byCode); if(codes.length<5)return; // 抓不到真股價就不建，不編假價
  SG_AI_NAMES.forEach(nm=>{ const k=norm(nm); if(g.ai[k])return;
    const r=sgSeedRand('sg-ai-'+nm); const acc={name:nm,ai:true,cash:SG_INIT,holdings:{},trades:[],createdAt:Date.now()};
    const nPick=2+Math.floor(r()*3), picked=new Set();
    while(picked.size<nPick)picked.add(codes[Math.floor(r()*codes.length)]);
    const alloc=0.5+r()*0.45; // 投入50%~95%資金，其餘留現金
    [...picked].forEach(code=>{ const quote=byCode[code];
      const budget=SG_INIT*alloc/nPick, shares=Math.max(1,Math.floor(budget/quote.price));
      const amt=shares*quote.price, fee=Math.max(20,Math.round(amt*SG_FEE));
      if(acc.cash<amt+fee)return;
      acc.cash-=Math.round(amt+fee);
      acc.holdings[code]={code,name:quote.name,shares,avgCost:+(amt/shares).toFixed(2)};
      acc.trades.push({ts:Date.now(),side:'buy',code,name:quote.name,shares,price:quote.price,fee}); });
    g.ai[k]=acc; });
  saveDb(); }
async function sgQuotesFor(accs){ const codes=new Set();
  accs.forEach(a=>Object.keys(a.holdings||{}).forEach(c=>codes.add(c)));
  const list=[...codes], byCode={}, batches=[];
  for(let i=0;i<list.length;i+=25)batches.push(list.slice(i,i+25));
  (await Promise.all(batches.map(b=>twseQuotes(b).catch(()=>({quotes:[]})))) )
    .forEach(q=>q.quotes.forEach(x=>byCode[x.code]=x));
  return byCode; }
function sgCachedQuotes(acc){ // v2.9.48 成交回應用快取價，不再多抓一次TWSE卡回應
  const byCode={};
  Object.keys(acc.holdings||{}).forEach(code=>{
    for(const hit of stockCache.values()){ if(!hit||!hit.data||!hit.data.quotes)continue;
      const q=hit.data.quotes.find(x=>x.code===code); if(q){byCode[code]=q;break} } });
  return byCode; }
function sgView(acc,byCode){ let mv=0; const holdings=Object.values(acc.holdings||{}).map(h=>{
    const q=byCode[h.code], price=q&&q.price!=null?q.price:h.avgCost;
    const value=Math.round(price*h.shares); mv+=value;
    const cost=Math.round(h.avgCost*h.shares);
    return {code:h.code,name:h.name,shares:h.shares,avgCost:h.avgCost,price:+price,
      changePct:q?q.changePct:null,value,cost,pl:value-cost,
      plPct:cost?+((value-cost)/cost*100).toFixed(2):0}; }).sort((a,b)=>b.value-a.value);
  const total=Math.round(acc.cash)+mv;
  const base=acc.contestBase||SG_INIT;
  return {name:acc.name,ai:!!acc.ai,cash:Math.round(acc.cash),holdings,marketValue:mv,total,seq:acc.seq||0,updatedAt:acc.updatedAt||acc.createdAt||0,
    base,retPct:+((total-base)/base*100).toFixed(2),ret:total-base,
    trades:(acc.trades||[]).slice(-20).reverse()}; }
function sgSnapshot(acc,total){ if(Date.now()>=SG_START&&!acc.contestBase){ acc.contestBase=total; saveDb(); } }
async function sgRank(){ await sgEnsureAi(); const g=sgDb();
  const accs=[...Object.values(g.accounts),...Object.values(g.ai)];
  const byCode=await sgQuotesFor(accs);
  const rows=accs.map(a=>{ const v=sgView(a,byCode); sgSnapshot(a,v.total);
    return sgView(a,byCode); }).sort((a,b)=>b.total-a.total);
  rows.forEach((r,i)=>r.rank=i+1);
  return {rows,started:Date.now()>=SG_START,startAt:SG_START,init:SG_INIT,fetchedAt:Date.now()}; }


/* ===== v2.9.46 戰鬥陀螺X 玩家vs玩家（雲端配對/房間，伺服器判定） =====
   固定下注5萬：雙方確認發射時雲端各扣5萬託管（整場只扣一次），先到4分
   （停轉1/擊飛2/爆裂2/極限3），贏家拿回注+贏額（倍率照主管面板，預設+5萬）。
   每局伺服器用種子模擬判定，兩邊客端用同種子重播動畫，畫面比分一致。
   離線/逾時：未扣注直接取消不扣錢；已扣注逾時/離開=認輸，對手贏整場；
   雙方都沒發射逾時=全額退款。房間只放記憶體，錢一律走 db 排隊存檔。 */
/*BEYSIM-SERVER START (與 casino.js BEYSIM 同步，改配置兩邊一起改)*/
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
/*BEYSIM-SERVER END*/
function beyRng(seed){let a=seed>>>0;return ()=>{a|=0;a=a+0x6D2B79F5|0;
  let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;
  return ((t^t>>>14)>>>0)/4294967296}}
const beyQueue=[]; // 等待配對 [{name,skin,cfgId,ts,lastSeen}]
const beyRooms=new Map(); // roomId -> room
function beyCfg(id){return BEY_CONFIGS.find(c=>c.id===id)||BEY_CONFIGS[0]}
function beyNormBuild(cfgId,ratchet,bit){const b=beyBuildById(cfgId,ratchet,bit);
 return{cfgId:b.id,ratchet:b.ratchet,bit:b.bitCode}}
/* v2.9.51 官方3on3：3顆順序，零件不可重複，伺服器驗證 */
function beyBladeKey(cfg){return String(cfg.name||'').replace(/[^\u4e00-\u9fff]/g,'')||cfg.id}
function beyNormDeck(deck,fallback){let list=Array.isArray(deck)?deck.slice(0,3):[];
 while(list.length<3)list.push(fallback||{});
 list=list.map(d=>beyNormBuild(String((d&&d.cfgId)||''),d&&d.ratchet,d&&d.bit));
 const builds=list.map(d=>beyBuildById(d.cfgId,d.ratchet,d.bit));const seen=new Set();let dup=false;
 for(const b of builds)for(const k of [beyBladeKey(b),b.ratchet,b.bitCode]){
  if(seen.has(k))dup=true;seen.add(k)}
 if(dup){ // 重複就用不重複的原廠組合補齊，不讓違規進場
  const used=new Set();list=list.map((d,i)=>{let b=builds[i];
   if([beyBladeKey(b),b.ratchet,b.bitCode].some(k=>used.has(k))){
    for(const c of BEY_CONFIGS){const nb=beyBuild(c);
     if(![beyBladeKey(nb),nb.ratchet,nb.bitCode].some(k=>used.has(k))){b=nb;break}}}
   [beyBladeKey(b),b.ratchet,b.bitCode].forEach(k=>used.add(k));
   return beyNormBuild(b.id,b.ratchet,b.bitCode)})}
 return list}
function beyBump(room){room.seq=(room.seq||0)+1}
function beyRate(){const r=db.payoutRates&&db.payoutRates.bey;
  return r==null||isNaN(Number(r))?1:Math.max(0,Math.min(2,Number(r)))}
function beyLockBalance(name){const rec=db.players[norm(name)];if(!rec)return;
  rec.ts=Date.now();rec.beyLock={ts:rec.ts,until:Date.now()+10*60*1000,
    balanceAfter:Math.round(rec.balance)}}
async function beySettleRoom(room,winnerIdx,reason){
  if(room.settled)return;room.settled=true;room.winner=winnerIdx;room.settleReason=reason||'';
  if(room.escrow){const win=room.players[winnerIdx];
    const rec=db.players[norm(win.name)];
    const net=Math.round(BEY_STAKE*beyRate());room.net=net;
    if(rec){rec.balance=Math.round(rec.balance)+BEY_STAKE+net;beyLockBalance(win.name)}
    room.players.forEach(pl=>beyLockBalance(pl.name));
    await saveDbNow().catch(()=>{});broadcast();}
}
async function beyRefundRoom(room,reason){
  if(room.settled)return;room.settled=true;room.winner=-1;room.settleReason=reason||'';
  if(room.escrow){room.escrow=false;
    room.players.forEach(pl=>{const rec=db.players[norm(pl.name)];
      if(rec){rec.balance=Math.round(rec.balance)+BEY_STAKE;beyLockBalance(pl.name)}});
    await saveDbNow().catch(()=>{});broadcast();}
}
async function beyTick(){ // 逾時處理：每個陀螺請求與定時器都跑
  const now=Date.now();
  for(let i=beyQueue.length-1;i>=0;i--)
    if(now-beyQueue[i].lastSeen>20000)beyQueue.splice(i,1);
  for(const room of [...beyRooms.values()]){
    if(room.phase==='pick'&&now>room.deadline){
      const sub=room.players.map((p,i)=>p.power!=null?i:-1).filter(i=>i>=0);
      if(!room.escrow){room.phase='aborted';room.abortReason='對手逾時，這場取消，沒扣錢';room.doneAt=now}
      else if(sub.length===1){room.phase='done';room.doneAt=now;
        beyBump(room);await beySettleRoom(room,sub[0],'對手逾時認輸')}
      else{room.phase='aborted';room.abortReason='雙方都沒發射，注金全額退回';room.doneAt=now;
        beyBump(room);await beyRefundRoom(room,'雙方逾時退款')}
    }else if(room.phase==='battle'&&now>room.deadline){
      if(room.final){room.phase='done';room.doneAt=now}
      else beyNextRound(room);
    }else if((room.phase==='done'||room.phase==='aborted')&&now-(room.doneAt||now)>10*60*1000){
      beyRooms.delete(room.id);
    }
  }
}
function beyNextRound(room){ // v2.9.51 3on3：依序1/2/3，平手同編號，3回合未分重新排
  const draw=room.result&&room.result.draw;
  room.round++;room.phase='pick';room.result=null;
  if(!draw){room.cycle=(room.cycle||0)+1;
   if(room.cycle>=3){room.cycle=0;room.slot=0;room.reorder=true}
   else{room.slot=room.cycle;room.reorder=false}}
  room.players.forEach(p=>{p.power=null;p.ack=false;p.fouls=0;p.lastFoulId=null;p.ready=false;p.shootAt=null;p.countId=null});room.foulMsg='';
  room.deadline=Date.now()+90000;beyBump(room);
}
function beyRoomOf(name){const k=norm(name);
  for(const room of beyRooms.values())
    if(room.players.some(p=>norm(p.name)===k))return room;
  return null}
function beyView(room,name){
  const myIndex=room.players.findIndex(p=>norm(p.name)===norm(name));
  const rec=db.players[norm(name)];
  return {state:'room',room:{id:room.id,phase:room.phase,round:room.round,slot:room.slot||0,reorder:!!room.reorder,
    score:room.score.slice(),fouls:room.players.map(pl=>pl.fouls||0),foulMsg:room.foulMsg||'',myIndex,escrow:!!room.escrow,final:!!room.final,
    winner:room.phase==='done'?room.winner:-1,
    winnerName:room.phase==='done'&&room.winner>=0?room.players[room.winner].name:'',
    net:room.net!=null?room.net:Math.round(BEY_STAKE*beyRate()),
    abortReason:room.abortReason||'',settleReason:room.settleReason||'',
    deadline:room.deadline,serverTime:Date.now(),seq:room.seq||0,
    myBalance:rec?Math.round(rec.balance):null,
    players:room.players.map(p=>({name:p.name,skin:p.skin,cfgId:p.cfgId,
      ratchet:p.ratchet,bit:p.bit,deck:p.deck,submitted:p.power!=null,
      ready:!!p.ready,shootAt:p.shootAt||null,countId:p.countId||null})) ,
    result:room.result?{round:room.result.round,seed:room.result.seed,slot:room.result.slot||0,
      draw:!!room.result.draw,
      winner:room.result.winner,finish:room.result.finish,points:room.result.points,
      powers:room.result.powers,cfgIds:room.result.cfgIds,builds:room.result.builds,
      score:room.result.score.slice(),final:!!room.final}:null}};
}
async function beyEnsureEscrow(room){ // 扣注只一次（發射開打或失誤判分前都要先託管）
  if(room.escrow)return true;
  for(const pl of room.players){const rec=db.players[norm(pl.name)];
    if(!rec||Math.round(rec.balance)<BEY_STAKE){
      room.phase='aborted';room.doneAt=Date.now();
      room.abortReason=pl.name+' 錢不夠下注，這場取消，沒扣錢';
      room.players.forEach(p=>p.power=null);beyBump(room);return false}}
  room.players.forEach(pl=>{const rec=db.players[norm(pl.name)];
    rec.balance=Math.round(rec.balance)-BEY_STAKE;beyLockBalance(pl.name)});
  room.escrow=true;await saveDbNow().catch(()=>{});broadcast();return true;
}
async function beyStartRound(room){ // 雙方都提交發射：扣注(只一次)+伺服器模擬判定
  if(!await beyEnsureEscrow(room))return;
  const seed=crypto.randomBytes(4).readUInt32LE(0);
  room.reorder=false;
  const slot=room.slot||0;
  const dA=room.players[0].deck[slot],dB=room.players[1].deck[slot];
  const cfgA=beyBuildById(dA.cfgId,dA.ratchet,dA.bit);
  const cfgB=beyBuildById(dB.cfgId,dB.ratchet,dB.bit);
  const st=beySimulate(cfgA,cfgB,room.players[0].power,room.players[1].power,beyRng(seed));
  if(!st.draw)room.score[st.winner]+=st.points||1;
  room.final=room.score[0]>=4||room.score[1]>=4;
  room.result={round:room.round,seed,slot,draw:!!st.draw,winner:st.winner,finish:st.finish,
    points:st.draw?0:(st.points||1),powers:[room.players[0].power,room.players[1].power],
    cfgIds:[cfgA.id,cfgB.id],builds:[beyNormBuild(cfgA.id,cfgA.ratchet,cfgA.bitCode),
    beyNormBuild(cfgB.id,cfgB.ratchet,cfgB.bitCode)],score:room.score.slice()};beyBump(room);
  room.phase='battle';room.deadline=Date.now()+45000;
  room.players.forEach(p=>p.ack=false);
  if(room.final)await beySettleRoom(room,room.score[0]>=4?0:1,'先到4分');
}
setInterval(()=>{beyTick().catch(()=>{})},5000);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.end();
  }
  // ---- API ----
  if (p === '/api/leaderboard') { purgeBanned();
    const players = publicPlayers().sort((a, b) => b.balance - a.balance);
    // v2.9.30 所有裝置同一份排行榜：雲端時間(算AI同一桶)+主管倍率+AI對戰帳本都以雲端為準
    return sendJson(res, { ok: true, players, updatedAt: Date.now(), serverTime: Date.now(),
      payoutRates: db.payoutRates||null, aiVsEvents: (db.aiVsEvents||[]).slice(-2000) });
  }
  if (p === '/api/repair-real' && req.method === 'POST') { // v2.9.30 本機真紀錄補傳修復雲端
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const requester = String(body.requester || '').trim().slice(0, 24);
    if (!name || typeof body.balance !== 'number' || !isFinite(body.balance))
      return sendJson(res, { ok:false, error:'bad' }, 400);
    if (isBanned(name)) return sendJson(res, { ok:false, error:'banned' }, 403); // v2.9.34
    // 要有登入身分（自己或任何已登入真人，爸爸手機可幫兒子/朋友補傳）
    const reqRec = db.players[norm(requester)];
    if (!requester || !reqRec || isBanned(requester) || (reqRec.pwHash && !tokenOk(requester, body.authToken)))
      return sendJson(res, { ok:false, error:'unauthorized' }, 401); // v2.9.34 補傳者必須是已登入真人
    if (isPlaceholder({balance:body.balance, stats:body.stats||null}))
      return sendJson(res, { ok:false, error:'placeholder-incoming' }, 400); // 佔位不准修復別人
    const k = norm(name), old = db.players[k];
    if (old && !isPlaceholder(old)) // 雲端已有真紀錄：不覆蓋（防舊快取蓋掉別人新金額）
      return sendJson(res, { ok:true, repaired:false, reason:'cloud-real', player:publicPlayer(old) });
    const incomingCredits = creditIds(body.credits);
    let balance = clampBalance(name, body.balance, body.stats, old); // v2.9.34 補傳金額也要合理
    const credits = Array.isArray(old && old.credits) ? old.credits.slice() : [];
    creditsFor(name).filter(c=>!adminSupersedes(credits,c)).forEach(c=>{
      const serverClaimed = credits.some(g=>g.id===c.id);
      if (serverClaimed && !incomingCredits.includes(c.id)) balance += creditAdd(c, balance);
      if (serverClaimed && incomingCredits.includes(c.id) && c.target && balance < c.target) {
        const g = credits.find(x=>x.id===c.id);
        if (g && Date.now()-(g.ts||0) < 15*60*1000) balance = c.target; }
      if (incomingCredits.includes(c.id) && !serverClaimed) credits.push(grantRecord(c));
    });
    db.players[k] = { name, skin: body.skin || (old && old.skin) || 'jj',
      balance, stats: body.stats || null, ts: Math.max(Date.now(), body.ts || 0), credits,
      stockFavs:(old&&old.stockFavs)||[], stockFavsAt:(old&&old.stockFavsAt)||0,
      stockPhone:!!(old&&old.stockPhone), stockPhoneAt:(old&&old.stockPhoneAt)||0,
      pwHash: old ? old.pwHash : undefined, pwSalt: old ? old.pwSalt : undefined, beyLock: old ? old.beyLock : undefined };
    saveDb(); broadcast();
    return sendJson(res, { ok:true, repaired:true, player:publicPlayer(db.players[k]) });
  }
  if (p === '/api/payout-rates' && req.method === 'POST') { // v2.9.30 主管倍率雲端同步，AI金額各裝置一致
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const rec = db.players[norm(name)];
    if (norm(name) !== 'j爸' || !rec || !rec.pwHash || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'forbidden' }, 403);
    const clamp=v=>Math.max(0,Math.min(2,v==null||isNaN(Number(v))?1:Number(v)));
    const keys=['slot','mari','mahjong','texas','big2','red','uno','seven','arena','cup','ghost','solitaire','blackjack','dicebig','dicesum','dicetriple','bey']; // v2.9.46 陀螺倍率也同步雲端
    db.payoutRates = { ts:Date.now() };
    keys.forEach(k=>db.payoutRates[k]=clamp(body[k])); // v2.9.33 所有機台倍率 0%–200%
    saveDb(); broadcast();
    return sendJson(res, { ok:true, payoutRates:db.payoutRates });
  }
  if (p === '/api/ai-vs' && req.method === 'POST') { // v2.9.30 真人對AI帳本雲端合併(id去重)，AI金額各裝置一致
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const rec = db.players[norm(name)];
    if (!name || (rec && rec.pwHash && !tokenOk(name, body.authToken)))
      return sendJson(res, { ok:false, error:'unauthorized' }, 401);
    if (!Array.isArray(db.aiVsEvents)) db.aiVsEvents = [];
    const seen = new Set(db.aiVsEvents.map(e=>e.id));
    let added = 0;
    (Array.isArray(body.events) ? body.events : []).slice(0, 500).forEach(e=>{
      if (!e || !e.id || seen.has(String(e.id)) || !e.aiName) return;
      db.aiVsEvents.push({ id:String(e.id).slice(0,120), aiName:String(e.aiName).slice(0,24),
        game:String(e.game||'').slice(0,24), delta:Math.round(Number(e.delta)||0),
        won:e.won===true?true:(e.won===false?false:null), t:Number(e.t)||Date.now() });
      seen.add(String(e.id)); added++;
    });
    if (db.aiVsEvents.length > 5000) db.aiVsEvents = db.aiVsEvents.slice(-5000);
    if (added) { saveDb(); broadcast(); }
    return sendJson(res, { ok:true, added, aiVsEvents: db.aiVsEvents.slice(-2000) });
  }
  if (p === '/api/auth' && req.method === 'POST') { // v2.9.5 登入/第一次設密碼
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const pw = String(body.password || '');
    if (!name) return sendJson(res, { ok:false, error:'no-name' }, 400);
    if (isBanned(name)) return sendJson(res, { ok:false, error:'banned' }, 403); // v2.9.34
    if (pw.length < 4) return sendJson(res, { ok:false, error:'password-too-short' }, 400);
    const k = norm(name); let rec = db.players[k]; let isNew = false, justSet = false;
    // v2.9.9 本機真錢包快照：雲端被部署清空時用本機金額/外觀/紀錄重建，不先建50000佔位
    const loc = body.local && typeof body.local.balance === 'number' && isFinite(body.local.balance)
      && (body.local.stats || Math.round(body.local.balance) !== 50000 || body.local.welcomed)
      ? body.local : null;
    if (!rec) { // 新玩家：建帳號＋設密碼；有本機快照就照本機，否則起始 50000
      const h = hashPw(pw);
      rec = db.players[k] = { name, skin:(loc && loc.skin) || 'jj',
        balance: 50000, // v2.9.34 新帳號起始只能$50,000，本機快照不准自帶金額
        stats: null, stockFavs:(loc&&loc.stockFavs)||[], stockFavsAt:(loc&&loc.stockFavsAt)||0, stockPhone:!!(loc&&loc.stockPhone), stockPhoneAt:(loc&&loc.stockPhoneAt)||0,
        ts:Date.now(), pwHash:h.hash, pwSalt:h.salt };
      isNew = true; saveDb(); broadcast();
    } else if (!rec.pwHash) { // 舊玩家還沒密碼：這次登入設定
      const h = hashPw(pw); rec.pwHash = h.hash; rec.pwSalt = h.salt;
      justSet = true; saveDb();
    } else if (!verifyPw(pw, rec)) {
      return sendJson(res, { ok:false, error:'wrong-password' }, 401);
    }
    if (loc && isPlaceholder(rec) && !isNew) { // 佔位帳號已先建好：密碼驗過後用本機真錢包修復（金額夾合理上限）
      rec.balance = clampBalance(name, loc.balance, loc.stats, rec);
      rec.stats = loc.stats || null; if (loc.skin) rec.skin = loc.skin;
      if (loc.stockPhone) { rec.stockPhone = true; rec.stockPhoneAt = Math.max(loc.stockPhoneAt||0, rec.stockPhoneAt||0); }
      if (Array.isArray(loc.stockFavs) && loc.stockFavs.length && (loc.stockFavsAt||0) >= (rec.stockFavsAt||0)) { rec.stockFavs = loc.stockFavs; rec.stockFavsAt = loc.stockFavsAt||0; }
      rec.ts = Date.now(); saveDb(); broadcast();
    }
    // v2.9.10 一次性充值：本機已領→只登記不重加；雲端已加、本機未領→回報讓客端本機補加；
    // 都沒領→雲端先加（佔位修復後的真金額＋充值），客端本機同步加，絕不重複
    if (body.local && body.local.stockPhone && !rec.stockPhone) { rec.stockPhone = true; rec.stockPhoneAt = Math.max(body.local.stockPhoneAt||0, rec.stockPhoneAt||0); saveDb(); }
    const clientCredits=creditIds(body.local&&body.local.credits);
    if(!Array.isArray(rec.credits))rec.credits=[];
    const creditsGranted=[],creditsAlready=[];
    creditsFor(name).filter(c=>!adminSupersedes(rec.credits,c)).forEach(c=>{
      const serverClaimed=rec.credits.some(g=>g.id===c.id);
      if(clientCredits.includes(c.id)){
        if(!serverClaimed){rec.credits.push(grantRecord(c));saveDb()}
      }else if(serverClaimed&&c.target&&Math.round(rec.balance)<c.target){
        const add=creditAdd(c,rec.balance); // v2.9.31 已發過但被蓋回低金額：登入再補到目標
        rec.balance=Math.max(0,Math.round(rec.balance))+add;rec.ts=Date.now();
        creditsGranted.push(grantRecord(c,add));saveDb();broadcast();
      }else if(serverClaimed){
        creditsAlready.push(rec.credits.find(g=>g.id===c.id)||grantRecord(c));
      }else{
        const add=creditAdd(c,rec.balance); // v2.9.30 已修復到目標就加0，不重複補
        rec.balance=Math.max(0,Math.round(rec.balance))+add;
        rec.credits.push(grantRecord(c,add));rec.ts=Date.now();
        creditsGranted.push(grantRecord(c,add));saveDb();broadcast();
      }});
    (rec.credits||[]).filter(g=>g&&g.admin&&!clientCredits.includes(g.id))
      .forEach(g=>creditsGranted.push(g)); // v2.9.32 離線被主管調整：下次登入跳提示套差額
    return sendJson(res, { ok:true, token:makeToken(name, rec),
      player:publicPlayer(rec), isNew, justSet, creditsGranted, creditsAlready });
  }
  if (p === '/api/profile' && req.method === 'POST') {
    const body = await readBody(req);
    // v2.9.4 名片改名：刪舊名再寫新名，排行榜馬上換、不重複
    if (body.renamedFrom && norm(body.renamedFrom) !== norm(body.name)) {
      if (isBanned(body.name)) return sendJson(res, { ok:false, error:'banned' }, 403);
      const oldRec = db.players[norm(body.renamedFrom)];
      if (oldRec && oldRec.pwHash && !tokenOk(body.renamedFrom, body.authToken))
        return sendJson(res, { ok:false, error:'unauthorized' }, 401);
      const carry = oldRec ? { pwHash:oldRec.pwHash, pwSalt:oldRec.pwSalt, credits:oldRec.credits, stockFavs:oldRec.stockFavs, stockFavsAt:oldRec.stockFavsAt, stockPhone:oldRec.stockPhone, stockPhoneAt:oldRec.stockPhoneAt } : {};
      delete db.players[norm(body.renamedFrom)];
      { const g=sgDb(),ok2=norm(body.renamedFrom),nk=norm(body.name); if(g.accounts[ok2]&&(!g.accounts[nk]||sgIsPlaceholder(g.accounts[nk]))){g.accounts[nk]=g.accounts[ok2];g.accounts[nk].name=String(body.name).slice(0,24);delete g.accounts[ok2];saveDb();} } // v2.9.43 J幣帳戶改名跟著走
      const ok = upsertPlayer(body, body.authToken, {baseline: oldRec ? oldRec.balance : undefined}) === true;
      if (ok && carry.pwHash) { const nr=db.players[norm(body.name)];
        nr.pwHash=carry.pwHash; nr.pwSalt=carry.pwSalt;
        if(carry.credits&&!(nr.credits&&nr.credits.length))nr.credits=carry.credits;
        if(carry.stockFavs&&!(nr.stockFavs&&nr.stockFavs.length)){nr.stockFavs=carry.stockFavs;nr.stockFavsAt=carry.stockFavsAt||0}
        if(carry.stockPhone&&!nr.stockPhone){nr.stockPhone=true;nr.stockPhoneAt=carry.stockPhoneAt||0}
        saveDb(); } // 改名密碼跟著走
      broadcast();
      return sendJson(res, { ok, token: ok && db.players[norm(body.name)] && db.players[norm(body.name)].pwHash
        ? makeToken(body.name, db.players[norm(body.name)]) : undefined });
    }
    const r2 = upsertPlayer(body, body.authToken);
    if (r2 === true) { await saveDbNow().catch(()=>{}); return sendJson(res, { ok: true }); } // v2.9.44 錢包結算等存好才回
    return sendJson(res, { ok: false, error: r2,
      player: db.players[norm(body.name)] ? publicPlayer(db.players[norm(body.name)]) : null },
      r2 === 'unauthorized' ? 401 : 409);
  }
  if (p === '/api/admin-coins' && req.method === 'POST') { // v2.9.32 管理員改金幣：只有 J爸、只有真人帳號
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const rec = db.players[norm(name)];
    if (norm(name) !== 'j爸' || !rec || !rec.pwHash || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'forbidden' }, 403);
    const target = String(body.target || '').trim().slice(0, 24);
    const trec = db.players[norm(target)]; // AI 不在 db.players，查不到就不是真人帳號
    if (!target || !trec) return sendJson(res, { ok:false, error:'no-real-player' }, 404);
    const mode = body.mode === 'add' ? 'add' : 'set';
    const amount = Math.round(Number(body.amount));
    if (!isFinite(amount) || (mode === 'set' && amount < 0) || Math.abs(amount) > 999999999)
      return sendJson(res, { ok:false, error:'bad-amount' }, 400);
    const before = Math.max(0, Math.round(trec.balance || 0));
    const after = Math.max(0, Math.min(999999999, mode === 'set' ? amount : before + amount));
    const delta = after - before;
    const grant = { id:'adm-'+Date.now().toString(36)+'-'+crypto.randomBytes(3).toString('hex'),
      amount:delta, target:after, admin:true, ts:Date.now(),
      label:'👑 主管調整：你的金幣'+(delta>=0?'增加 ':'減少 ')+'$'+Math.abs(delta).toLocaleString('en-US')
        +'，現在 $'+after.toLocaleString('en-US') };
    if (!Array.isArray(trec.credits)) trec.credits = [];
    trec.credits.push(grant); trec.balance = after; trec.ts = Date.now();
    if (!Array.isArray(db.adminLog)) db.adminLog = [];
    const log = { id:grant.id, by:name, target:trec.name, mode, amount, before, after, delta, ts:grant.ts };
    db.adminLog.push(log); if (db.adminLog.length > 500) db.adminLog = db.adminLog.slice(-500);
    db.records.push({ id:'casino-admin-'+grant.id, ts:grant.ts, gameId:'casino-admin-coins',
      gameName:'管理員改金幣', mode, players:[trec.name], profileName:trec.name,
      balance:after, winner:-1, result:'draw', score:'', durationSec:0, moves:0, adminLog:log });
    if (db.records.length > 1000) db.records = db.records.slice(-1000);
    broadcast(); await saveDbNow().catch(()=>{}); // v2.9.44 管理員改金幣立刻存
    return sendJson(res, { ok:true, player:publicPlayer(trec), grant, log,
      adminLog:db.adminLog.slice(-20).reverse() });
  }
  if (p === '/api/admin-log' && req.method === 'POST') { // v2.9.32 改金幣帳本，只有 J爸 查
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const rec = db.players[norm(name)];
    if (norm(name) !== 'j爸' || !rec || !rec.pwHash || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'forbidden' }, 403);
    return sendJson(res, { ok:true, adminLog:(db.adminLog||[]).slice(-20).reverse() });
  }
  if (p === '/api/broadcast' && req.method === 'POST') { // v2.9.11 只有 J爸 能發廣播
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const text = String(body.text || '').trim().slice(0, 100);
    if (!text) return sendJson(res, { ok:false, error:'empty' }, 400);
    const rec = db.players[norm(name)];
    // 名字必須是 J爸，且帳號已設密碼、token 正確（不能只靠前端藏按鈕）
    if (norm(name) !== 'j爸' || !rec || !rec.pwHash || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'forbidden' }, 403);
    db.broadcast = { id:'bc-'+Date.now().toString(36)+'-'+crypto.randomBytes(3).toString('hex'),
      from:name, text, ts:Date.now(), kind:'manual' };
    saveDb(); sseSend({ announcement: db.broadcast });
    return sendJson(res, { ok:true, announcement: db.broadcast });
  }
  if (p === '/api/broadcast') return sendJson(res, { ok:true, announcement: latestBroadcast(), autoBroadcast: autoBcSettings(), promo: currentPromo() });
  if (p === '/api/auto-broadcast-settings' && req.method === 'POST') { // v2.9.13 只有 J爸 能調
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const rec = db.players[norm(name)];
    if (norm(name) !== 'j爸' || !rec || !rec.pwHash || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'forbidden' }, 403);
    db.autoBroadcast = { on: body.on !== false,
      threshold: [2000,5000,10000,15000].includes(body.threshold) ? body.threshold : 5000,
      randomOn: body.randomOn===undefined ? autoBcSettings().randomOn : body.randomOn!==false,
      newsOn: body.newsOn===undefined ? autoBcSettings().newsOn : body.newsOn!==false };
    saveDb(); sseSend({ autoBroadcast: autoBcSettings() });
    return sendJson(res, { ok:true, autoBroadcast: autoBcSettings() });
  }
  if (p === '/api/auto-broadcast' && req.method === 'POST') { // v2.9.13 贏超過門檻自動廣播
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const text = String(body.text || '').trim().slice(0, 100);
    const kind = body.kind === 'auto-ai' ? 'auto-ai' : 'auto-real';
    const amount = Math.round(Number(body.amount) || 0);
    const id = String(body.id || '').slice(0, 120);
    const set = autoBcSettings();
    if (!text || !id) return sendJson(res, { ok:false, error:'bad', autoBroadcast:set }, 400);
    if (!set.on || amount <= set.threshold)
      return sendJson(res, { ok:false, error:'below-threshold', autoBroadcast:set });
    const rec = db.players[norm(name)];
    if (!rec || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'forbidden', autoBroadcast:set }, 403);
    if (!Array.isArray(db.autoBroadcastIds)) db.autoBroadcastIds = [];
    if (db.autoBroadcastIds.includes(id))
      return sendJson(res, { ok:false, error:'duplicate', autoBroadcast:set });
    const now = Date.now();
    // AI 防洗版：8秒內只接受更大金額；真人優先不擋
    if (kind === 'auto-ai' && now - (db.lastAutoAiAt || 0) < 8000 && amount <= (db.lastAutoAiAmount || 0))
      return sendJson(res, { ok:false, error:'throttled', autoBroadcast:set });
    db.autoBroadcastIds.push(id);
    if (db.autoBroadcastIds.length > 300) db.autoBroadcastIds = db.autoBroadcastIds.slice(-300);
    if (kind === 'auto-ai') { db.lastAutoAiAt = now; db.lastAutoAiAmount = amount; }
    db.broadcast = { id, from: String(body.winner || name).slice(0,24), text, ts: now,
      kind, amount, game: String(body.game || '').slice(0,24) };
    saveDb(); sseSend({ announcement: db.broadcast, autoBroadcast: set });
    return sendJson(res, { ok:true, announcement: db.broadcast, autoBroadcast: set });
  }
  if (p === '/api/presence' && req.method === 'POST') { // v2.9.10 在線真人心跳
    const body = await readBody(req);
    const pid=String(body.presenceId||'').slice(0,64);
    const name=String(body.name||'').trim().slice(0,24);
    if(!pid||!name)return sendJson(res,{ok:false,error:'bad'},400);
    if(isBanned(name))return sendJson(res,{ok:false,error:'banned'},403);
    if(!tokenOk(name,body.authToken))return sendJson(res,{ok:false,error:'unauthorized'},401);
    if(body.gone)presenceMap.delete(pid);
    else{const num=(v,lo,hi)=>{v=Number(v);return isFinite(v)?Math.max(lo,Math.min(hi,Math.round(v))):undefined};
      presenceMap.set(pid,{presenceId:pid,name,skin:String(body.skin||'jj').slice(0,40),
      at:String(body.at||'').slice(0,24),x:num(body.x,0,4000),y:num(body.y,0,7000),
      face:body.face===-1?-1:1,dir:num(body.dir,0,7),moving:!!body.moving,
      balance:num(body.balance,0,999999999),ts:Date.now()})}
    return sendJson(res,{ok:true,online:freshPresence(),announcement:latestBroadcast(),autoBroadcast:autoBcSettings(),promo:currentPromo()});
  }
  if (p === '/api/presence') return sendJson(res,{ok:true,online:freshPresence(),announcement:latestBroadcast(),autoBroadcast:autoBcSettings(),promo:currentPromo()});
  if (p === '/api/events') { // 即時推播（SSE）
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*', Connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify({ players: publicPlayers(), announcement: latestBroadcast(), autoBroadcast: autoBcSettings(), promo: currentPromo() }) + '\n\n');
    sseClients.add(res);
    const hb = setInterval(() => { try { res.write(':hb\n\n'); } catch (e) {} }, 25000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(res); });
    return;
  }

  if (p === '/api/stock/restore-real' && req.method === 'POST') { // v2.9.50 幫全部真人恢復J幣庫存（同裝置快取）
    const body = await readBody(req);
    const requester = String(body.name || '').trim().slice(0, 24);
    const target = String(body.targetName || '').trim().slice(0, 24);
    if (!requester || !target || isBanned(requester) || isBanned(target))
      return sendJson(res, { ok:false, error:'bad' }, 400);
    const reqRec = db.players[norm(requester)];
    if (!reqRec || (reqRec.pwHash && !tokenOk(requester, body.authToken)))
      return sendJson(res, { ok:false, error:'unauthorized' }, 401);
    const cur = sgDb().accounts[norm(target)];
    if (cur && !sgIsPlaceholder(cur)) return sendJson(res, { ok:true, restored:false, reason:'cloud-real' });
    const restored = sgRestoreFromLocal(target, body.localAccount); // 只補缺失/佔位，真帳不覆蓋
    if (restored) await saveDbNow().catch(()=>{});
    return sendJson(res, { ok:true, restored:!!restored });
  }
  if (p === '/api/stock/account' && req.method === 'POST') { // v2.9.43 J幣帳戶（初始100萬）
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    if (!name) return sendJson(res, { ok:false, error:'no-name' }, 400);
    if (isBanned(name)) return sendJson(res, { ok:false, error:'banned' }, 403);
    if (!tokenOk(name, body.authToken)) return sendJson(res, { ok:false, error:'unauthorized' }, 401);
    const existed = !!sgDb().accounts[norm(name)];
    const restoredLocal = sgRestoreFromLocal(name, body.localAccount); // v2.9.49 佔位不蓋本機真庫存
    const acc = sgAccount(name);
    if(!existed||restoredLocal||acc.restored) await saveDbNow().catch(()=>{});
    const byCode = await sgQuotesFor([acc]);
    const v = sgView(acc, byCode); sgSnapshot(acc, v.total);
    return sendJson(res, { ok:true, account: sgView(acc, byCode),
      started: Date.now()>=SG_START, startAt: SG_START, init: SG_INIT });
  }
  if (p === '/api/stock/trade' && req.method === 'POST') { // v2.9.43 買賣：伺服器用真股價成交、驗餘額/持股
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const code = String(body.code || '').trim().toUpperCase();
    const side = body.side === 'sell' ? 'sell' : 'buy';
    const shares = Math.floor(Number(body.shares));
    if (!name || !/^[0-9A-Z]{4,6}$/.test(code) || !(shares > 0) || shares > 10000000)
      return sendJson(res, { ok:false, error:'bad' }, 400);
    if (isBanned(name)) return sendJson(res, { ok:false, error:'banned' }, 403);
    if (!tokenOk(name, body.authToken)) return sendJson(res, { ok:false, error:'unauthorized' }, 401);
    sgRestoreFromLocal(name, body.localAccount); // v2.9.50 成交前先恢復真庫存，佔位買了不准擋恢復
    const acc = sgAccount(name);
    const tradeId = String(body.tradeId || '').slice(0, 80);
    if (tradeId && (acc.trades||[]).some(t=>t.id===tradeId)) { // v2.9.44 同一筆重送不重複成交
      try{ await saveDbNow(); }catch(e){ return sendJson(res,{ok:false,error:'save-fail',msg:'雲端存檔中，再按一次確認（同一筆不會重複成交）'},503); }
      const dupTrade=(acc.trades||[]).find(t=>t.id===tradeId);
      return sendJson(res, { ok:true, duplicate:true, price:dupTrade&&dupTrade.price,
        account: sgView(acc, sgCachedQuotes(acc)) });
    }
    if(Date.now()>=SG_START&&!acc.contestBase){ // 只有比賽開始後第一次才需要成交前基準
      const byCode0 = await sgQuotesFor([acc]); sgSnapshot(acc, sgView(acc, byCode0).total); }
    const q = await twseQuotes([code]);
    const quote = q.quotes.find(x => x.code === code);
    if (!quote || !(quote.price > 0))
      return sendJson(res, { ok:false, error:'no-price', msg:'抓不到即時股價，先不成交' }, 409);
    const price = quote.price, amt = price * shares;
    const fee = Math.max(20, Math.round(amt * SG_FEE));
    if (side === 'buy') {
      const cost = Math.round(amt) + fee;
      if (acc.cash < cost) return sendJson(res, { ok:false, error:'no-cash',
        msg:'J幣不夠：需要 '+cost.toLocaleString('en-US')+'，你有 '+Math.round(acc.cash).toLocaleString('en-US') }, 409);
      acc.cash -= cost;
      const h = acc.holdings[code] || { code, name: quote.name, shares: 0, avgCost: 0 };
      h.avgCost = +(((h.avgCost * h.shares) + amt) / (h.shares + shares)).toFixed(2);
      h.shares += shares; h.name = quote.name; acc.holdings[code] = h;
      acc.seq=(acc.seq||0)+1; acc.updatedAt=Date.now();
      acc.trades.push({ id:tradeId||undefined, seq:acc.seq, ts:acc.updatedAt, side, code, name:quote.name, shares, price, fee });
    } else {
      const h = acc.holdings[code];
      if (!h || h.shares < shares) return sendJson(res, { ok:false, error:'no-shares',
        msg:'持股不夠：你有 '+(h?h.shares:0)+' 股' }, 409);
      const tax = Math.round(amt * SG_TAX);
      const gain = Math.round(amt) - fee - tax;
      acc.cash += gain; h.shares -= shares;
      if (h.shares <= 0) delete acc.holdings[code];
      acc.seq=(acc.seq||0)+1; acc.updatedAt=Date.now();
      acc.trades.push({ id:tradeId||undefined, seq:acc.seq, ts:acc.updatedAt, side, code, name:quote.name, shares, price, fee, tax });
      acc.trades = acc.trades.slice(-200);
      try{ await saveDbNow(); }catch(e){ return sendJson(res,{ok:false,error:'save-fail',msg:'雲端存檔中，再按一次確認（同一筆不會重複成交）'},503); } // v2.9.44 等存好才回成交
      const byCode = sgCachedQuotes(acc); byCode[code]=quote;
      return sendJson(res, { ok:true, price, fee, tax, gain, account: sgView(acc, byCode) });
    }
    acc.trades = acc.trades.slice(-200);
    try{ await saveDbNow(); }catch(e){ return sendJson(res,{ok:false,error:'save-fail',msg:'雲端存檔中，再按一次確認（同一筆不會重複成交）'},503); } // v2.9.44 等存好才回成交
    const byCode = sgCachedQuotes(acc); byCode[code]=quote;
    return sendJson(res, { ok:true, price, fee, account: sgView(acc, byCode) });
  }
  if (p === '/api/stock/rank') { // v2.9.43 股王排行榜（真人+AI，總資產排名）
    const r = await sgRank();
    return sendJson(res, Object.assign({ ok:true }, r));
  }
  if (p === '/api/stock') { const codes=String(url.searchParams.get('codes')||'t00').split(',')
      .map(c=>c.trim()).filter(c=>/^[0-9A-Za-z]{3,6}$/.test(c)).slice(0,35);
    return sendJson(res, Object.assign({ok:true}, await twseQuotes(codes.length?codes:['t00']))); }
  if (p === '/api/stock/top') return sendJson(res, Object.assign({ok:true}, await stockTopVolume()));
  if (p === '/api/stock/search') return sendJson(res, {ok:true, quotes: await stockSearch(url.searchParams.get('q')||'')});
  if (p === '/api/stock/chart') { const code=String(url.searchParams.get('code')||'t00').trim();
    return sendJson(res, Object.assign({ok:true}, await stockChart(/^[0-9A-Za-z]{3,6}$/.test(code)?code:'t00'))); }
  if (p === '/api/news') return sendJson(res, { ok:true, newsOn:autoBcSettings().newsOn,
    items:(db.newsCache&&db.newsCache.items)||[], fetchedAt:(db.newsCache&&db.newsCache.fetchedAt)||0,
    announcement:null }); // v2.9.25 不補播舊新聞
  if (p === '/api/health') return sendJson(res, { ok: dbLoadOk, version: '2.9.55',
    upstashConfigured: !!(UP_URL&&UP_TOK), dbLoadOk, loadState: dbLoadState,
    lastLoadError: dbLastLoadErr||null, lastSaveOkAt: dbLastSaveOkAt||null,
    lastSaveError: dbLastSaveErr||null, payloadBytes: dbPayloadBytes,
    players: dbCounts().players, stockAccounts: dbCounts().stockAccounts,
    uptimeSec: Math.round(process.uptime()) }); // v2.9.53 保存狀態，不露token
  if (p === '/api/info') return sendJson(res, { ok: true, isLocal: false, cloud: true, version: '2.9.55', dbLoadOk });
  if (p === '/api/records' && req.method === 'GET')
    return sendJson(res, { ok: true, records: db.records.slice(-500).map(r=>{const c=Object.assign({},r);delete c.authToken;return c}) });
  if (p === '/api/records' && req.method === 'POST') {
    const body = await readBody(req), e = body.entry;
    if (e && e.gameId === 'casino-auto-settings') { // v2.9.13 本機通道設定也要驗 J爸+token
      const rec = db.players[norm(e.from || '')];
      if (norm(e.from || '') !== 'j爸' || !rec || !rec.pwHash || !tokenOk(e.from, e.authToken))
        return sendJson(res, { ok:false, error:'forbidden' }, 403);
      const a = e.autoBroadcast || {};
      db.autoBroadcast = { on: a.on !== false,
        threshold: [2000,5000,10000,15000].includes(a.threshold) ? a.threshold : 5000,
        randomOn: a.randomOn===undefined ? autoBcSettings().randomOn : a.randomOn!==false,
        newsOn: a.newsOn===undefined ? autoBcSettings().newsOn : a.newsOn!==false };
      saveDb(); sseSend({ autoBroadcast: autoBcSettings() });
      return sendJson(res, { ok:true, autoBroadcast: autoBcSettings() });
    }
    if (e && e.gameId === 'casino-broadcast') { // 本機主機通道：手動驗J爸，自動驗登入+門檻+去重
      const text = String(e.text || '').trim().slice(0, 100);
      if (!text) return sendJson(res, { ok:false, error:'empty' }, 400);
      if (e.kind === 'random' || e.kind === 'news') // 隨機/新聞廣播由伺服器產生，客端不接受冒充
        return sendJson(res, { ok:true, ignored:'server-only', autoBroadcast:autoBcSettings() });
      const kind = e.kind === 'auto-real' || e.kind === 'auto-ai' ? e.kind : 'manual';
      const id = String(e.broadcastId || ('bc-'+Date.now().toString(36))).slice(0,120);
      if (kind === 'manual') {
        const rec = db.players[norm(e.from || '')];
        if (norm(e.from || '') !== 'j爸' || !rec || !rec.pwHash || !tokenOk(e.from, e.authToken))
          return sendJson(res, { ok:false, error:'forbidden' }, 403);
      } else {
        const set = autoBcSettings(), amount = Math.round(Number(e.amount) || 0);
        if (!set.on || amount <= set.threshold)
          return sendJson(res, { ok:false, error:'below-threshold', autoBroadcast:set });
        if (!Array.isArray(db.autoBroadcastIds)) db.autoBroadcastIds = [];
        if (db.autoBroadcastIds.includes(id))
          return sendJson(res, { ok:false, error:'duplicate', autoBroadcast:set });
        db.autoBroadcastIds.push(id);
        if (db.autoBroadcastIds.length > 300) db.autoBroadcastIds = db.autoBroadcastIds.slice(-300);
      }
      if (!db.broadcast || db.broadcast.id !== id) {
        db.broadcast = { id, from: e.from, text, ts: e.ts || Date.now(), kind,
          amount: Math.round(Number(e.amount) || 0), game: String(e.game || '').slice(0,24) };
        saveDb(); sseSend({ announcement: db.broadcast, autoBroadcast: autoBcSettings() });
      }
      return sendJson(res, { ok:true, announcement: db.broadcast, autoBroadcast: autoBcSettings() });
    }
    if (e) {
      db.records.push(e); if (db.records.length > 1000) db.records = db.records.slice(-1000);
      const eName = e.profileName || (e.players || [])[0];
      if (e.gameId === 'casino-profile' && e.deleted) { // v2.9.4 改名墓碑（有密碼要 token）
        if (tokenOk(eName, e.authToken)) { delete db.players[norm(eName)]; broadcast(); }
      } else if (e.gameId === 'casino-profile') {
        // v2.9.9 被拒的快照（舊token/佔位/過期）不存進紀錄，免得之後 restore 蓋回舊金額
        const rr = upsertPlayer({ name: eName, skin: e.skin,
          balance: e.balance, stats: e.stats, ts: e.ts, credits: e.credits, stockFavs: e.stockFavs, stockFavsAt: e.stockFavsAt, stockPhone: e.stockPhone, stockPhoneAt: e.stockPhoneAt }, e.authToken);
        if (rr !== true) db.records.pop();
      }
      delete e.authToken; // token 不存進紀錄
      await saveDbNow().catch(()=>{}); // v2.9.44 錢包快照等存好
    }
    return sendJson(res, { ok: true });
  }

  if (p.startsWith('/api/bey/') && req.method === 'POST') { // v2.9.46 陀螺PvP配對/房間
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const rec = db.players[norm(name)];
    if (!name || isBanned(name) || !rec || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'unauthorized',
        msg:'先登入賭城帳號才能玩家對戰' }, 401);
    await beyTick();
    const act = p.slice('/api/bey/'.length);
    const build = beyNormBuild(String(body.cfgId || ''), body.ratchet, body.bit);
    const deck = beyNormDeck(body.deck, build);
    const cfgId = build.cfgId;
    const skin = String(body.skin || rec.skin || 'jj').slice(0, 40);
    if (act === 'queue') {
      let room = beyRoomOf(name);
      if (room && (room.phase === 'done' || room.phase === 'aborted')) {
        beyRooms.delete(room.id); room = null; // 上一場結束，重新排隊
      }
      if (room) { const me = room.players.find(pl=>norm(pl.name)===norm(name));
        me.lastSeen = Date.now(); if (room.phase==='pick' && me.power==null && !me.ready && (!room.escrow||room.reorder)) { Object.assign(me,build); me.deck=deck; } beyBump(room);
        return sendJson(res, Object.assign({ ok:true }, beyView(room, name))); }
      if (Math.round(rec.balance) < BEY_STAKE)
        return sendJson(res, { ok:false, error:'no-money',
          msg:'錢不夠下注 $50,000，先補滿或跟AI打' }, 409);
      const qi = beyQueue.findIndex(q=>norm(q.name)===norm(name));
      if (qi >= 0) { beyQueue[qi].lastSeen = Date.now(); Object.assign(beyQueue[qi],build); beyQueue[qi].deck=deck;
        beyQueue[qi].skin = skin;
        return sendJson(res, { ok:true, state:'waiting', waiting:beyQueue.length }); }
      const other = beyQueue.shift();
      if (!other) { beyQueue.push(Object.assign({ name, skin, deck, ts:Date.now(), lastSeen:Date.now() },build));
        return sendJson(res, { ok:true, state:'waiting', waiting:1 }); }
      room = { id:'bey-'+Date.now().toString(36)+'-'+crypto.randomBytes(3).toString('hex'),
        phase:'pick', round:1, slot:0, cycle:0, reorder:false, score:[0,0], escrow:false, settled:false, final:false,
        result:null, winner:-1, deadline:Date.now()+90000, createdAt:Date.now(),
        seq:1,players:[{ name:other.name, skin:other.skin, cfgId:other.cfgId,
                   ratchet:other.ratchet,bit:other.bit,deck:other.deck||beyNormDeck(null,other),power:null,
                   ack:false, lastSeen:other.lastSeen },
                 Object.assign({ name, skin, deck, power:null, ack:false, lastSeen:Date.now() },build)] };
      beyRooms.set(room.id, room);
      return sendJson(res, Object.assign({ ok:true }, beyView(room, name)));
    }
    if (act === 'poll') {
      const room = beyRoomOf(name);
      if (room) { room.players.find(pl=>norm(pl.name)===norm(name)).lastSeen = Date.now();
        return sendJson(res, Object.assign({ ok:true }, beyView(room, name))); }
      const q = beyQueue.find(q2=>norm(q2.name)===norm(name));
      if (q) { q.lastSeen = Date.now();
        return sendJson(res, { ok:true, state:'waiting', waiting:beyQueue.length }); }
      return sendJson(res, { ok:true, state:'none' });
    }
    if (act === 'pick') {
      const room = beyRoomOf(name);
      if (room && room.phase === 'pick') {
        const me = room.players.find(pl=>norm(pl.name)===norm(name));
        me.lastSeen = Date.now(); if (me.power == null && !me.ready && (!room.escrow||room.reorder)) { Object.assign(me,build); me.deck=deck; beyBump(room); }
        return sendJson(res, Object.assign({ ok:true }, beyView(room, name))); }
      const q = beyQueue.find(q2=>norm(q2.name)===norm(name));
      if (q) { Object.assign(q,build); q.deck=deck; q.lastSeen = Date.now();
        return sendJson(res, { ok:true, state:'waiting', waiting:beyQueue.length }); }
      return sendJson(res, { ok:true, state:'none' });
    }
    if (act === 'ready') { // v2.9.52 雙方先按確定鎖定3顆順序，兩邊都確定才同步倒數
      const room = beyRoomOf(name);
      if (!room) return sendJson(res, { ok:false, error:'no-room', msg:'房間已結束，重新排隊' }, 409);
      const me = room.players.find(pl=>norm(pl.name)===norm(name));
      me.lastSeen = Date.now();
      if (room.phase === 'pick' && me.power == null && !me.ready) {
        if (!room.escrow || room.reorder) { Object.assign(me, build); me.deck = deck; }
        me.ready = true; room.foulMsg = '';
        room.deadline = Math.max(room.deadline, Date.now() + 60000);
        if (room.players.every(pl=>pl.ready)) { // 兩邊都確定：同一Shoot時刻一起倒數
          const shootAt = Date.now() + 4500;
          room.players.forEach(pl=>{ if (pl.power == null && !pl.shootAt) {
            pl.shootAt = shootAt;
            pl.countId = 'r' + room.round + '-' + shootAt + '-' + norm(pl.name); } });
        }
        beyBump(room);
      }
      return sendJson(res, Object.assign({ ok:true }, beyView(room, name)));
    }
    if (act === 'launch') {
      const room = beyRoomOf(name);
      if (!room)
        return sendJson(res, { ok:false, error:'no-room', msg:'房間已結束，重新排隊' }, 409);
      const me = room.players.find(pl=>norm(pl.name)===norm(name));
      me.lastSeen = Date.now();
      if (room.phase === 'pick' && me.power == null && me.ready) { // 確定後才可發射；同一局重送不重複判定
        if (!room.escrow||room.reorder) { Object.assign(me,build); me.deck=deck; }
        me.power = Math.max(0.35, Math.min(1.04, Number(body.power) || 0.85)); me.shootAt = null; // v2.9.52 Shoot抓準力道最高104%
        beyBump(room);
        if (room.players.every(pl=>pl.power != null)) await beyStartRound(room);
        else room.deadline = Math.max(room.deadline, Date.now()+60000); // 先發射者不害對手被逾時誤判
      } // battle/done 重送發射：回目前狀態，不報錯不重置
      return sendJson(res, Object.assign({ ok:true }, beyView(room, name)));
    }
    if (act === 'foul') { // v2.9.52 官方：Shoot前後1秒外發射=失誤，兩次失誤對手+1分
      const room = beyRoomOf(name);
      if (!room) return sendJson(res, { ok:false, error:'no-room', msg:'房間已結束，重新排隊' }, 409);
      const myIdx = room.players.findIndex(pl=>norm(pl.name)===norm(name));
      const me = room.players[myIdx]; me.lastSeen = Date.now();
      const cid = String(body.countId || '').slice(0, 60);
      if (room.phase === 'pick' && me.power == null && cid && me.lastFoulId !== cid) {
        me.lastFoulId = cid; me.fouls = (me.fouls || 0) + 1; me.ready = false; me.shootAt = null; me.countId = null;
        const kind = body.kind === '太早' ? '太早' : '太晚';
        room.deadline = Math.max(room.deadline, Date.now() + 60000);
        if (me.fouls < 2) {
          room.foulMsg = '⚠️ ' + name + ' ' + kind + '發射失誤（' + me.fouls + '/2）';
          beyBump(room);
        } else { // 兩次失誤：對手+1分，這局結束
          if (!await beyEnsureEscrow(room))
            return sendJson(res, Object.assign({ ok:true }, beyView(room, name)));
          const opp = 1 - myIdx;
          room.score[opp] += 1;
          room.foulMsg = '⚠️ ' + name + ' 兩次發射失誤，' + room.players[opp].name + ' +1分';
          room.final = room.score[0] >= 4 || room.score[1] >= 4;
          room.players.forEach(pl=>{ pl.power = null; pl.fouls = 0; pl.lastFoulId = null; pl.ready = false; pl.shootAt = null; pl.countId = null; });
          if (room.final) { room.phase = 'done'; room.doneAt = Date.now(); beyBump(room);
            await beySettleRoom(room, room.score[0] >= 4 ? 0 : 1, '發射失誤判分，先到4分'); }
          else { const keepMsg = room.foulMsg; beyNextRound(room); room.foulMsg = keepMsg; }
        }
      }
      return sendJson(res, Object.assign({ ok:true }, beyView(room, name)));
    }
    if (act === 'ack') {
      const room = beyRoomOf(name);
      if (!room) return sendJson(res, { ok:true, state:'none' });
      const me = room.players.find(pl=>norm(pl.name)===norm(name));
      me.lastSeen = Date.now();
      if (room.phase === 'battle') { me.ack = true; beyBump(room);
        if (room.players.every(pl=>pl.ack)) {
          if (room.final) { room.phase='done'; room.doneAt=Date.now(); }
          else beyNextRound(room); } }
      return sendJson(res, Object.assign({ ok:true }, beyView(room, name)));
    }
    if (act === 'leave') {
      const qi = beyQueue.findIndex(q=>norm(q.name)===norm(name));
      if (qi >= 0) beyQueue.splice(qi, 1);
      const room = beyRoomOf(name);
      if (!room) return sendJson(res, { ok:true, state:'none' });
      const myIdx = room.players.findIndex(pl=>norm(pl.name)===norm(name));
      beyBump(room);
      if (room.phase === 'pick' && !room.escrow) {
        room.phase='aborted'; room.doneAt=Date.now();
        room.abortReason=name+' 離開了，這場取消，沒扣錢';
      } else if (room.phase === 'pick' && room.escrow) {
        room.phase='done'; room.doneAt=Date.now();
        await beySettleRoom(room, 1-myIdx, name+' 認輸離開');
      } // battle/done/aborted：結果已定，離開不影響結算
      return sendJson(res, Object.assign({ ok:true }, beyView(room, name)));
    }
    return sendJson(res, { ok:false, error:'bad-act' }, 400);
  }
  if (p === '/api/cup' && req.method === 'GET') return sendJson(res, { ok: true, cup: null, updatedAt: 0 });
  if (p.startsWith('/api/')) return sendJson(res, { ok: false, cloud: true, error: 'cloud-no-room' });
  // ---- 靜態遊戲檔 ----
  let file = p === '/' ? '/index.html' : decodeURIComponent(p);
  if (file.endsWith('/')) file += 'index.html'; // v2.9.26 傳送門遊戲子路徑
  const full = path.normalize(path.join(PUB, file));
  if (!full.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { // SPA fallback
      return fs.readFile(path.join(PUB, 'index.html'), (e2, d2) => {
        if (e2) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache, no-store, must-revalidate' }); res.end(d2);
      });
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream',
      'Cache-Control': /\.(html|js|css)$/.test(file) ? 'no-cache, no-store, must-revalidate' : 'public, max-age=86400' });
    res.end(data);
  });
});
loadDb().then(() => { purgeBanned(); server.listen(PORT, () => console.log('JJ casino cloud on :' + PORT)); });
