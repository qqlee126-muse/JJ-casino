// JJ 賭城雲端主機（Render 免費版）：固定網址玩遊戲＋排行榜即時同步。
// 無外部套件，Node 18+ 直接跑。資料保存：
//  - 有設 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN（Upstash 免費）→ 永久保存（推薦）
//  - 沒設 → 存本機 data.json；Render 免費版重啟/睡醒後檔案會不見，排行榜會重置（先試玩可以）
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const DATA = path.join(__dirname, 'data.json');
const UP_URL = process.env.UPSTASH_REDIS_REST_URL || '';
const UP_TOK = process.env.UPSTASH_REDIS_REST_TOKEN || '';

let db = { players: {}, records: [] };
async function loadDb() {
  if (UP_URL && UP_TOK) {
    try {
      const r = await fetch(UP_URL + '/get/jj-casino-db', { headers: { Authorization: 'Bearer ' + UP_TOK } });
      const j = await r.json();
      if (j && j.result) db = JSON.parse(j.result);
      console.log('loaded from Upstash, players:', Object.keys(db.players).length);
      return;
    } catch (e) { console.log('Upstash load fail', e.message); }
  }
  try { db = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) {}
  console.log('loaded from file, players:', Object.keys(db.players || {}).length);
}
let saveTimer = null;
function saveDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if (UP_URL && UP_TOK) {
      try {
        await fetch(UP_URL + '/set/jj-casino-db', {
          method: 'POST', headers: { Authorization: 'Bearer ' + UP_TOK, 'Content-Type': 'application/json' },
          body: JSON.stringify(JSON.stringify(db)) });
        return;
      } catch (e) { console.log('Upstash save fail', e.message); }
    }
    try { fs.writeFileSync(DATA, JSON.stringify(db)); } catch (e) {}
  }, 300);
}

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
function publicPlayer(pl){ if(!pl) return pl; const {pwHash,pwSalt,...rest}=pl;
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
const PROMO_GAMES=['拉霸機','小瑪莉','麻將','德州撲克','大老二','撿紅點','UNO','排七','抽鬼牌','接龍','練功房','挑戰盃','21點']; // v2.9.35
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
    pwHash: old ? old.pwHash : undefined, pwSalt: old ? old.pwSalt : undefined };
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
const num=v=>{const n=parseFloat(String(v==null?'':v).replace(/,/g,''));return isFinite(n)?n:null};
async function twseQuotes(codes){ // codes: ['t00','2330',...] 上市 tse_、上櫃 otc_ 都試
  const key=codes.join(','); const hit=stockCache.get(key);
  if(hit&&Date.now()-hit.at<20000)return hit.data;
  const ex=codes.flatMap(c=>c==='t00'?['tse_t00.tw']:['tse_'+c+'.tw','otc_'+c+'.tw']).join('|');
  try{
    const r=await fetch('https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch='+encodeURIComponent(ex)+'&json=1&delay=0',
      {headers:{'User-Agent':'Mozilla/5.0','Referer':'https://mis.twse.com.tw/stock/fibest.jsp'}});
    const j=await r.json(); const byCode={};
    (j.msgArray||[]).forEach(m=>{ if(!m.c||byCode[m.c])return;
      const price=num(m.z)!==null?num(m.z):num(m.pz), prev=num(m.y);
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
    const r=await fetch('https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX20?response=json',
      {headers:{'User-Agent':'Mozilla/5.0'}});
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
    try{ const r=await fetch('https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL',
        {headers:{'User-Agent':'Mozilla/5.0'}});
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
    const r=await fetch('https://query1.finance.yahoo.com/v8/finance/chart/'+sym+'?range=1d&interval=5m',
      {headers:{'User-Agent':'Mozilla/5.0'}});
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
function sgDb(){ if(!db.stockGame||typeof db.stockGame!=='object')db.stockGame={accounts:{},ai:{}};
  if(!db.stockGame.accounts)db.stockGame.accounts={}; if(!db.stockGame.ai)db.stockGame.ai={}; return db.stockGame; }
function sgAccount(name){ const g=sgDb(),k=norm(name);
  if(!g.accounts[k]){ g.accounts[k]={name:String(name).slice(0,24),cash:SG_INIT,holdings:{},trades:[],createdAt:Date.now()}; saveDb(); }
  return g.accounts[k]; }
function sgSeedRand(seed){ let a=0; for(const c of seed)a=(Math.imul(a,31)+c.charCodeAt(0))|0;
  return ()=>{ a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296; }; }
async function sgEnsureAi(){ const g=sgDb(); if(Object.keys(g.ai).length>=SG_AI_NAMES.length)return;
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
  const list=[...codes], byCode={};
  for(let i=0;i<list.length;i+=25){ const q=await twseQuotes(list.slice(i,i+25));
    q.quotes.forEach(x=>byCode[x.code]=x); }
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
  return {name:acc.name,ai:!!acc.ai,cash:Math.round(acc.cash),holdings,marketValue:mv,total,
    base,retPct:+((total-base)/base*100).toFixed(2),ret:total-base,
    trades:(acc.trades||[]).slice(-20).reverse()}; }
function sgSnapshot(acc,total){ if(Date.now()>=SG_START&&!acc.contestBase){ acc.contestBase=total; saveDb(); } }
async function sgRank(){ await sgEnsureAi(); const g=sgDb();
  const accs=[...Object.values(g.accounts),...Object.values(g.ai)];
  const byCode=await sgQuotesFor(accs);
  const rows=accs.map(a=>{ const v=sgView(a,byCode); sgSnapshot(a,v.total);
    return sgView(a,byCode); }).sort((a,b)=>b.total-a.total);
  rows.forEach((r,i)=>r.rank=i+1);
  return {rows,started:Date.now()>=SG_START,startAt:SG_START,init:SG_INIT}; }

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
      pwHash: old ? old.pwHash : undefined, pwSalt: old ? old.pwSalt : undefined };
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
    const keys=['slot','mari','mahjong','texas','big2','red','uno','seven','arena','cup','ghost','solitaire','blackjack','dicebig','dicesum','dicetriple']; // v2.9.38 骰子三台倍率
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
      { const g=sgDb(),ok2=norm(body.renamedFrom),nk=norm(body.name); if(g.accounts[ok2]&&!g.accounts[nk]){g.accounts[nk]=g.accounts[ok2];g.accounts[nk].name=String(body.name).slice(0,24);delete g.accounts[ok2];saveDb();} } // v2.9.43 J幣帳戶改名跟著走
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
    if (r2 === true) return sendJson(res, { ok: true });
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
    saveDb(); broadcast();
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
      at:String(body.at||'').slice(0,24),x:num(body.x,0,4000),y:num(body.y,0,6000),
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

  if (p === '/api/stock/account' && req.method === 'POST') { // v2.9.43 J幣帳戶（初始100萬）
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    if (!name) return sendJson(res, { ok:false, error:'no-name' }, 400);
    if (isBanned(name)) return sendJson(res, { ok:false, error:'banned' }, 403);
    if (!tokenOk(name, body.authToken)) return sendJson(res, { ok:false, error:'unauthorized' }, 401);
    const acc = sgAccount(name);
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
    const acc = sgAccount(name);
    const byCode0 = await sgQuotesFor([acc]); sgSnapshot(acc, sgView(acc, byCode0).total);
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
      acc.trades.push({ ts:Date.now(), side, code, name:quote.name, shares, price, fee });
    } else {
      const h = acc.holdings[code];
      if (!h || h.shares < shares) return sendJson(res, { ok:false, error:'no-shares',
        msg:'持股不夠：你有 '+(h?h.shares:0)+' 股' }, 409);
      const tax = Math.round(amt * SG_TAX);
      const gain = Math.round(amt) - fee - tax;
      acc.cash += gain; h.shares -= shares;
      if (h.shares <= 0) delete acc.holdings[code];
      acc.trades.push({ ts:Date.now(), side, code, name:quote.name, shares, price, fee, tax });
      acc.trades = acc.trades.slice(-200); saveDb();
      const byCode = await sgQuotesFor([acc]);
      return sendJson(res, { ok:true, price, fee, tax, gain, account: sgView(acc, byCode) });
    }
    acc.trades = acc.trades.slice(-200); saveDb();
    const byCode = await sgQuotesFor([acc]);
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
  if (p === '/api/info') return sendJson(res, { ok: true, isLocal: false, cloud: true, version: '2.9.43' });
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
      saveDb();
    }
    return sendJson(res, { ok: true });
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
