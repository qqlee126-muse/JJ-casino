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
function broadcast() {
  const msg = 'data: ' + JSON.stringify({ players: publicPlayers() }) + '\n\n';
  sseClients.forEach(res => { try { res.write(msg); } catch (e) {} });
}
const norm = n => String(n || '').trim().toLowerCase() || '玩家1';
function upsertPlayer(p, authToken) {
  if (!p || !p.name || typeof p.balance !== 'number' || !isFinite(p.balance)) return false;
  const k = norm(p.name), old = db.players[k];
  if (old && old.pwHash && !tokenOk(p.name, authToken)) return false; // v2.9.5 有密碼就要 token
  const ts = p.ts || Date.now();
  if (old && (old.ts || 0) > ts) return false; // 舊資料不蓋新資料
  db.players[k] = { name: String(p.name).slice(0, 24), skin: p.skin || 'jj',
    balance: Math.max(0, Math.round(p.balance)), stats: p.stats || null, ts,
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
    if (!rec) { // 新玩家：建帳號＋設密碼，起始 50000
      const h = hashPw(pw);
      rec = db.players[k] = { name, skin:'jj', balance:50000, stats:null,
        ts:Date.now(), pwHash:h.hash, pwSalt:h.salt };
      isNew = true; saveDb(); broadcast();
    } else if (!rec.pwHash) { // 舊玩家還沒密碼：這次登入設定
      const h = hashPw(pw); rec.pwHash = h.hash; rec.pwSalt = h.salt;
      justSet = true; saveDb();
    } else if (!verifyPw(pw, rec)) {
      return sendJson(res, { ok:false, error:'wrong-password' }, 401);
    }
    return sendJson(res, { ok:true, token:makeToken(name, rec),
      player:publicPlayer(rec), isNew, justSet });
  }
  if (p === '/api/profile' && req.method === 'POST') {
    const body = await readBody(req);
    // v2.9.4 名片改名：刪舊名再寫新名，排行榜馬上換、不重複
    if (body.renamedFrom && norm(body.renamedFrom) !== norm(body.name)) {
      const oldRec = db.players[norm(body.renamedFrom)];
      if (oldRec && oldRec.pwHash && !tokenOk(body.renamedFrom, body.authToken))
        return sendJson(res, { ok:false, error:'unauthorized' }, 401);
      const carry = oldRec ? { pwHash:oldRec.pwHash, pwSalt:oldRec.pwSalt } : {};
      delete db.players[norm(body.renamedFrom)];
      const ok = upsertPlayer(body, body.authToken);
      if (ok && carry.pwHash) { const nr=db.players[norm(body.name)];
        nr.pwHash=carry.pwHash; nr.pwSalt=carry.pwSalt; saveDb(); } // 改名密碼跟著走
      broadcast();
      return sendJson(res, { ok, token: ok && db.players[norm(body.name)] && db.players[norm(body.name)].pwHash
        ? makeToken(body.name, db.players[norm(body.name)]) : undefined });
    }
    const ok2 = upsertPlayer(body, body.authToken);
    return sendJson(res, { ok: ok2 }, ok2 ? 200 : 401);
  }
  if (p === '/api/events') { // 即時推播（SSE）
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*', Connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify({ players: publicPlayers() }) + '\n\n');
    sseClients.add(res);
    const hb = setInterval(() => { try { res.write(':hb\n\n'); } catch (e) {} }, 25000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(res); });
    return;
  }
  if (p === '/api/info') return sendJson(res, { ok: true, isLocal: false, cloud: true, version: '2.9.5' });
  if (p === '/api/records' && req.method === 'GET')
    return sendJson(res, { ok: true, records: db.records.slice(-500).map(r=>{const c=Object.assign({},r);delete c.authToken;return c}) });
  if (p === '/api/records' && req.method === 'POST') {
    const body = await readBody(req), e = body.entry;
    if (e) {
      db.records.push(e); if (db.records.length > 1000) db.records = db.records.slice(-1000);
      const eName = e.profileName || (e.players || [])[0];
      if (e.gameId === 'casino-profile' && e.deleted) { // v2.9.4 改名墓碑（有密碼要 token）
        if (tokenOk(eName, e.authToken)) { delete db.players[norm(eName)]; broadcast(); }
      } else if (e.gameId === 'casino-profile')
        upsertPlayer({ name: eName, skin: e.skin,
          balance: e.balance, stats: e.stats, ts: e.ts }, e.authToken);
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
