// Leaderboard for the Lokomotiv player quiz. No dependencies.
// GET  /scores        -> top entries, best first
// POST /scores        -> body {"name": "...", "score": 0..50}
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'scores.json');
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://kstnkr-rgb.github.io').split(',').map(s => s.trim());
const MAX_SCORE = 50, MAX_KEEP = 1000, TOP = 50, GAP_MS = 20000;

fs.mkdirSync(DATA_DIR, { recursive: true });
let scores = [];
try { scores = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (!Array.isArray(scores)) scores = []; } catch (e) { scores = []; }

const sortScores = () => scores.sort((a, b) => b.score - a.score || a.t.localeCompare(b.t));
const save = () => { const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(scores)); fs.renameSync(tmp, FILE); };
const lastByIp = new Map();

function send(res, code, obj, origin) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (origin && ORIGINS.includes(origin)) { h['Access-Control-Allow-Origin'] = origin; h['Vary'] = 'Origin'; }
  res.writeHead(code, h); res.end(JSON.stringify(obj));
}

http.createServer((req, res) => {
  const origin = req.headers.origin;
  const url = req.url.split('?')[0];
  if (req.method === 'OPTIONS') {
    const h = { 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
    if (origin && ORIGINS.includes(origin)) { h['Access-Control-Allow-Origin'] = origin; h['Vary'] = 'Origin'; }
    res.writeHead(204, h); return res.end();
  }
  if (url === '/' && req.method === 'GET') return send(res, 200, { ok: true }, origin);
  if (url === '/scores' && req.method === 'GET') return send(res, 200, scores.slice(0, TOP), origin);
  if (url === '/scores' && req.method === 'POST') {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const now = Date.now();
    if (now - (lastByIp.get(ip) || 0) < GAP_MS) return send(res, 429, { error: 'too_often' }, origin);
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2000) req.destroy(); });
    req.on('end', () => {
      let d; try { d = JSON.parse(body); } catch (e) { return send(res, 400, { error: 'bad_json' }, origin); }
      const name = String(d.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24);
      const score = Number(d.score);
      if (!name) return send(res, 400, { error: 'no_name' }, origin);
      if (!Number.isInteger(score) || score < 0 || score > MAX_SCORE) return send(res, 400, { error: 'bad_score' }, origin);
      lastByIp.set(ip, now);
      const entry = { name, score, t: new Date().toISOString() };
      scores.push(entry); sortScores(); scores = scores.slice(0, MAX_KEEP);
      try { save(); } catch (e) { return send(res, 500, { error: 'save_failed' }, origin); }
      send(res, 201, { ok: true, rank: scores.indexOf(entry) + 1, top: scores.slice(0, TOP) }, origin);
    });
    return;
  }
  send(res, 404, { error: 'not_found' }, origin);
}).listen(PORT, () => console.log('leaderboard on ' + PORT + ', data in ' + FILE));
