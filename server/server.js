'use strict';
// 탐구로그 로컬 프록시(노트북 시연용). API 키는 server/.env에만 둔다.
// 코치 로직은 server/core.mjs 를 Cloudflare Worker와 같이 쓴다. 의존 패키지 없음(Node 18 이상).
// 실행: node server/server.js  →  http://localhost:8787
const http = require('http');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data', 'question-pairs');
const CUR_DIR = path.join(ROOT, 'data', 'curriculum');
const CACHE_DIR = path.join(__dirname, '.cache');
const LOG_DIR = path.join(__dirname, 'logs');

function loadEnv() {
  try {
    for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
      if (line.trim().startsWith('#')) continue;
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  } catch (e) { /* .env 없음: 규칙 기반 모드로만 동작 */ }
}
loadEnv();

const CFG = {
  key: process.env.OPENAI_API_KEY || '',
  base: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
  model: process.env.OPENAI_MODEL || 'gpt-5.4-mini',
  embedModel: process.env.OPENAI_EMBED_MODEL || 'text-embedding-3-small',
  maxTurns: Number(process.env.MAX_TURNS || 6),
  maxHints: Number(process.env.MAX_HINTS || 3),
  maxTokens: Number(process.env.OPENAI_MAX_TOKENS || 1200),
  effort: process.env.OPENAI_REASONING_EFFORT || ''
};
const PORT = Number(process.env.PORT || 8787);
const RATE = Number(process.env.RATE_LIMIT_PER_MIN || 30);

function readExamples(core) {
  let files = [];
  try { files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.md')); } catch (e) { return []; }
  return core.parseExamples(files.map(f => fs.readFileSync(path.join(DATA_DIR, f), 'utf8')));
}

function readCurriculum(core) {
  let files = [];
  try { files = fs.readdirSync(CUR_DIR).filter(f => f.endsWith('.md')); } catch (e) { return []; }
  return core.parseCurriculum(files.map(f => fs.readFileSync(path.join(CUR_DIR, f), 'utf8')));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => { size += c.length; if (size > 20000) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

(async function main() {
  const core = await import(pathToFileURL(path.join(__dirname, 'core.mjs')).href);
  const EX = readExamples(core);
  const CUR = readCurriculum(core);
  console.log(`질문쌍 ${EX.length}개, 성취기준 ${CUR.length}개 불러옴`);

  const cacheFile = path.join(CACHE_DIR, 'embeddings.json');
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch (e) { /* 캐시 없음 */ }

  const coach = core.createCoach(CFG, EX, {
    cache,
    saveCache() { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(cache)); },
    log(o) { console.log(JSON.stringify(o)); }
  }, CUR);
  const limited = core.makeLimiter(RATE);

  const server = http.createServer(async (req, res) => {
    const url = req.url.split('?')[0];
    try {
      if (req.method === 'GET' && (url === '/' || url === '/index.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(fs.readFileSync(path.join(ROOT, 'index.html')));
      }
      if (req.method === 'GET' && url === '/api/health') return send(res, 200, coach.health());
      if (req.method === 'POST' && url === '/api/coach') {
        if (limited(req.socket.remoteAddress)) return send(res, 429, { error: 'rate_limited' });
        const [code, out] = await coach.coach(await readBody(req));
        return send(res, code, out);
      }
      if (req.method === 'POST' && url === '/api/feedback') {
        const row = coach.feedback(await readBody(req));
        try {
          fs.mkdirSync(LOG_DIR, { recursive: true });
          fs.appendFileSync(path.join(LOG_DIR, 'feedback.jsonl'), JSON.stringify(row) + '\n');
        } catch (e) { /* 로그 실패는 무시 */ }
        return send(res, 200, { ok: true });
      }
      send(res, 404, { error: 'not_found' });
    } catch (e) {
      console.warn('요청 처리 오류:', e.message);
      send(res, 502, { error: 'upstream_error' });
    }
  });

  if (!CFG.key) {
    console.warn('OPENAI_API_KEY가 없습니다. server/.env를 확인하세요. 화면은 규칙 기반 코치로 동작합니다.');
  } else {
    await coach.init();
    const h = coach.health();
    console.log(h.embed === 'openai' ? `임베딩 준비 완료 (${CFG.embedModel}), 대화 모델: ${CFG.model}` : '임베딩 준비 실패: 문자 유사도로 대체합니다. 키와 네트워크를 확인하세요.');
  }
  server.listen(PORT, '127.0.0.1', () => console.log(`열기: http://localhost:${PORT}`));
})();
