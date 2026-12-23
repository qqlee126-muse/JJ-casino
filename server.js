// JJ 賭城雲端主機（Render 免費版）：固定網址玩遊戲＋排行榜即時同步。
// 無外部套件，Node 18+ 直接跑。資料保存：
//  - 有設 UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN（Upstash 免費）→ 永久保存（推薦）
//  - 沒設 → 存本機 data.json；Render 免費版重啟/睡醒後檔案會不見，排行榜會重置（先試玩可以）
const http = require('http');
const fs = require('fs');
const path = require('path');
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

const sseClients = new Set();
function broadcast() {
  const msg = 'data: ' + JSON.stringify({ players: Object.values(db.players) }) + '\n\n';
  sseClients.forEach(res => { try { res.write(msg); } catch (e) {} });
}
const norm = n => String(n || '').trim().toLowerCase() || '玩家1';
function upsertPlayer(p) {
  if (!p || !p.name || typeof p.balance !== 'number' || !isFinite(p.balance)) return false;
  const k = norm(p.name), old = db.players[k];
  const ts = p.ts || Date.now();
  if (old && (old.ts || 0) > ts) return false; // 舊資料不蓋新資料
  db.players[k] = { name: String(p.name).slice(0, 24), skin: p.skin || 'jj',
    balance: Math.max(0, Math.round(p.balance)), stats: p.stats || null, ts };
  saveDb(); broadcast();
  return true;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function sendJson(res, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8',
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
    const players = Object.values(db.players).sort((a, b) => b.balance - a.balance);
    return sendJson(res, { ok: true, players, updatedAt: Date.now() });
  }
  if (p === '/api/profile' && req.method === 'POST') {
    const body = await readBody(req);
    // v2.9.4 名片改名：刪舊名再寫新名，排行榜馬上換、不重複
    if (body.renamedFrom && norm(body.renamedFrom) !== norm(body.name)) {
      delete db.players[norm(body.renamedFrom)]; saveDb(); broadcast();
    }
    return sendJson(res, { ok: upsertPlayer(body) });
  }
  if (p === '/api/events') { // 即時推播（SSE）
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*', Connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify({ players: Object.values(db.players) }) + '\n\n');
    sseClients.add(res);
    const hb = setInterval(() => { try { res.write(':hb\n\n'); } catch (e) {} }, 25000);
    req.on('close', () => { clearInterval(hb); sseClients.delete(res); });
    return;
  }
  if (p === '/api/info') return sendJson(res, { ok: true, isLocal: false, cloud: true, version: '2.9.4' });
  if (p === '/api/records' && req.method === 'GET')
    return sendJson(res, { ok: true, records: db.records.slice(-500) });
  if (p === '/api/records' && req.method === 'POST') {
    const body = await readBody(req), e = body.entry;
    if (e) {
      db.records.push(e); if (db.records.length > 1000) db.records = db.records.slice(-1000);
      if (e.gameId === 'casino-profile' && e.deleted) { // v2.9.4 改名墓碑
        delete db.players[norm(e.profileName || (e.players || [])[0])]; broadcast();
      } else if (e.gameId === 'casino-profile')
        upsertPlayer({ name: e.profileName || (e.players || [])[0], skin: e.skin,
          balance: e.balance, stats: e.stats, ts: e.ts });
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
