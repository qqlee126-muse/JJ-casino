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
function latestBroadcast(){const b=db.broadcast;
  return b&&b.text&&Date.now()-(b.ts||0)<=BROADCAST_TTL?b:null}
function sseSend(obj){const msg='data: '+JSON.stringify(obj)+'\n\n';
  sseClients.forEach(res=>{try{res.write(msg)}catch(e){}})}
function autoBcSettings(){const a=db.autoBroadcast;
  return {on:!a||a.on!==false,threshold:a&&[2000,5000,10000,15000].includes(a.threshold)?a.threshold:5000}}
function broadcast() { sseSend({ players: publicPlayers(), announcement: latestBroadcast(), autoBroadcast: autoBcSettings() }); }
const norm = n => String(n || '').trim().toLowerCase() || '玩家1';
/* v2.9.10 一次性充值憑證：固定 credit id，登入/同步時套用，只加一次。
   客端已領清單（local.credits / profile credits）送回核對：雲端部署清空後
   帶已領清單登入只登記不重加；換裝置第一次登入照樣領得到。 */
const CREDIT_DEFS=[{id:'credit-fengjia-20261224-1m',name:'逢甲夜市',amount:1016500,
  label:'🎁 主管感謝測試，充值 $1,000,000 並補回差額 $16,500'}];
const creditsFor=name=>CREDIT_DEFS.filter(c=>norm(c.name)===norm(name));
const creditIds=list=>Array.isArray(list)?list.map(x=>typeof x==='string'?x:(x&&x.id)).filter(Boolean):[];
function grantRecord(c){return {id:c.id,amount:c.amount,label:c.label,ts:Date.now()}}
const isPlaceholder = pl => pl && Math.round(pl.balance) === 50000 && !pl.stats;
function upsertPlayer(p, authToken) { // 回 true 或拒絕原因字串
  if (!p || !p.name || typeof p.balance !== 'number' || !isFinite(p.balance)) return 'bad';
  const k = norm(p.name), old = db.players[k];
  if (old && old.pwHash && !tokenOk(p.name, authToken)) return 'unauthorized'; // v2.9.5 有密碼就要 token
  const ts = p.ts || Date.now();
  // v2.9.10 充值憑證：保留已領紀錄；雲端已加過、但上傳的本機還沒領（舊版/未套用）
  // → 上傳金額是未含充值的本機金額，伺服器補上充值再存，不能被蓋回未充值金額
  const incomingCredits=creditIds(p.credits);
  let balance=p.balance;
  const credits=Array.isArray(old&&old.credits)?old.credits.slice():[];
  creditsFor(p.name).forEach(c=>{
    const serverClaimed=credits.some(g=>g.id===c.id);
    if(serverClaimed&&!incomingCredits.includes(c.id))balance+=c.amount;
    if(incomingCredits.includes(c.id)&&!serverClaimed)credits.push(grantRecord(c));
  });
  // v2.9.9 $50,000無紀錄佔位不准蓋掉已有真紀錄的錢包（雲端清空重建的佔位最常見）
  if (old && !isPlaceholder(old) && isPlaceholder(p)) return 'placeholder';
  if (old && (old.ts || 0) > ts && !isPlaceholder(old)) return 'stale'; // 舊資料不蓋新資料；佔位可被本機補傳取代
  db.players[k] = { name: String(p.name).slice(0, 24), skin: p.skin || 'jj',
    balance: Math.max(0, Math.round(balance)), stats: p.stats || null, ts, credits,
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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' });
    return res.end();
  }
  // ---- API ----
  if (p === '/api/leaderboard') {
    const players = publicPlayers().sort((a, b) => b.balance - a.balance);
    return sendJson(res, { ok: true, players, updatedAt: Date.now() });
  }
  if (p === '/api/auth' && req.method === 'POST') { // v2.9.5 登入/第一次設密碼
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const pw = String(body.password || '');
    if (!name) return sendJson(res, { ok:false, error:'no-name' }, 400);
    if (pw.length < 4) return sendJson(res, { ok:false, error:'password-too-short' }, 400);
    const k = norm(name); let rec = db.players[k]; let isNew = false, justSet = false;
    // v2.9.9 本機真錢包快照：雲端被部署清空時用本機金額/外觀/紀錄重建，不先建50000佔位
    const loc = body.local && typeof body.local.balance === 'number' && isFinite(body.local.balance)
      && (body.local.stats || Math.round(body.local.balance) !== 50000 || body.local.welcomed)
      ? body.local : null;
    if (!rec) { // 新玩家：建帳號＋設密碼；有本機快照就照本機，否則起始 50000
      const h = hashPw(pw);
      rec = db.players[k] = { name, skin:(loc && loc.skin) || 'jj',
        balance: loc ? Math.max(0, Math.round(loc.balance)) : 50000,
        stats: loc ? (loc.stats || null) : null,
        ts:Date.now(), pwHash:h.hash, pwSalt:h.salt };
      isNew = true; saveDb(); broadcast();
    } else if (!rec.pwHash) { // 舊玩家還沒密碼：這次登入設定
      const h = hashPw(pw); rec.pwHash = h.hash; rec.pwSalt = h.salt;
      justSet = true; saveDb();
    } else if (!verifyPw(pw, rec)) {
      return sendJson(res, { ok:false, error:'wrong-password' }, 401);
    }
    if (loc && isPlaceholder(rec)) { // 佔位帳號已先建好：密碼驗過後用本機真錢包修復
      rec.balance = Math.max(0, Math.round(loc.balance));
      rec.stats = loc.stats || null; if (loc.skin) rec.skin = loc.skin;
      rec.ts = Date.now(); saveDb(); broadcast();
    }
    // v2.9.10 一次性充值：本機已領→只登記不重加；雲端已加、本機未領→回報讓客端本機補加；
    // 都沒領→雲端先加（佔位修復後的真金額＋充值），客端本機同步加，絕不重複
    const clientCredits=creditIds(body.local&&body.local.credits);
    if(!Array.isArray(rec.credits))rec.credits=[];
    const creditsGranted=[],creditsAlready=[];
    creditsFor(name).forEach(c=>{
      const serverClaimed=rec.credits.some(g=>g.id===c.id);
      if(clientCredits.includes(c.id)){
        if(!serverClaimed){rec.credits.push(grantRecord(c));saveDb()}
      }else if(serverClaimed){
        creditsAlready.push(grantRecord(c));
      }else{
        rec.balance=Math.max(0,Math.round(rec.balance))+c.amount;
        rec.credits.push(grantRecord(c));rec.ts=Date.now();
        creditsGranted.push(grantRecord(c));saveDb();broadcast();
      }});
    return sendJson(res, { ok:true, token:makeToken(name, rec),
      player:publicPlayer(rec), isNew, justSet, creditsGranted, creditsAlready });
  }
  if (p === '/api/profile' && req.method === 'POST') {
    const body = await readBody(req);
    // v2.9.4 名片改名：刪舊名再寫新名，排行榜馬上換、不重複
    if (body.renamedFrom && norm(body.renamedFrom) !== norm(body.name)) {
      const oldRec = db.players[norm(body.renamedFrom)];
      if (oldRec && oldRec.pwHash && !tokenOk(body.renamedFrom, body.authToken))
        return sendJson(res, { ok:false, error:'unauthorized' }, 401);
      const carry = oldRec ? { pwHash:oldRec.pwHash, pwSalt:oldRec.pwSalt, credits:oldRec.credits } : {};
      delete db.players[norm(body.renamedFrom)];
      const ok = upsertPlayer(body, body.authToken) === true;
      if (ok && carry.pwHash) { const nr=db.players[norm(body.name)];
        nr.pwHash=carry.pwHash; nr.pwSalt=carry.pwSalt;
        if(carry.credits&&!(nr.credits&&nr.credits.length))nr.credits=carry.credits;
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
  if (p === '/api/broadcast') return sendJson(res, { ok:true, announcement: latestBroadcast(), autoBroadcast: autoBcSettings() });
  if (p === '/api/auto-broadcast-settings' && req.method === 'POST') { // v2.9.13 只有 J爸 能調
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 24);
    const rec = db.players[norm(name)];
    if (norm(name) !== 'j爸' || !rec || !rec.pwHash || !tokenOk(name, body.authToken))
      return sendJson(res, { ok:false, error:'forbidden' }, 403);
    db.autoBroadcast = { on: body.on !== false,
      threshold: [2000,5000,10000,15000].includes(body.threshold) ? body.threshold : 5000 };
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
    if(!tokenOk(name,body.authToken))return sendJson(res,{ok:false,error:'unauthorized'},401);
    if(body.gone)presenceMap.delete(pid);
    else{const num=(v,lo,hi)=>{v=Number(v);return isFinite(v)?Math.max(lo,Math.min(hi,Math.round(v))):undefined};
      presenceMap.set(pid,{presenceId:pid,name,skin:String(body.skin||'jj').slice(0,40),
      at:String(body.at||'').slice(0,24),x:num(body.x,0,4000),y:num(body.y,0,6000),
      face:body.face===-1?-1:1,dir:num(body.dir,0,7),moving:!!body.moving,
      balance:num(body.balance,0,999999999),ts:Date.now()})}
    return sendJson(res,{ok:true,online:freshPresence(),announcement:latestBroadcast(),autoBroadcast:autoBcSettings()});
  }
  if (p === '/api/presence') return sendJson(res,{ok:true,online:freshPresence(),announcement:latestBroadcast(),autoBroadcast:autoBcSettings()});
  if (p === '/api/events') { // 即時推播（SSE）
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*', Connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify({ players: publicPlayers(), announcement: latestBroadcast(), autoBroadcast: autoBcSettings() }) + '\n\n');
    sseClients.add(res);
    const hb = setInterval(() => { try { res.write(':hb\n\n'); } catch (e) {} }, 25000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(res); });
    return;
  }
  if (p === '/api/info') return sendJson(res, { ok: true, isLocal: false, cloud: true, version: '2.9.13' });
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
        threshold: [2000,5000,10000,15000].includes(a.threshold) ? a.threshold : 5000 };
      saveDb(); sseSend({ autoBroadcast: autoBcSettings() });
      return sendJson(res, { ok:true, autoBroadcast: autoBcSettings() });
    }
    if (e && e.gameId === 'casino-broadcast') { // 本機主機通道：手動驗J爸，自動驗登入+門檻+去重
      const text = String(e.text || '').trim().slice(0, 100);
      if (!text) return sendJson(res, { ok:false, error:'empty' }, 400);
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
          balance: e.balance, stats: e.stats, ts: e.ts, credits: e.credits }, e.authToken);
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
  const full = path.normalize(path.join(PUB, file));
  if (!full.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { // SPA fallback
      return fs.readFile(path.join(PUB, 'index.html'), (e2, d2) => {
        if (e2) { res.writeHead(404); return res.end('not found'); }
        res.writeHead(200, { 'Content-Type': MIME['.html'] }); res.end(d2);
      });
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream',
      'Cache-Control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=86400' });
    res.end(data);
  });
});
loadDb().then(() => server.listen(PORT, () => console.log('JJ casino cloud on :' + PORT)));
