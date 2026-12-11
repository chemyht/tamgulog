// Cloudflare Worker 진입점. build.mjs가 server/core.mjs와 질문쌍 데이터 뒤에 이 파일을 이어 붙여 dist/worker.js 한 파일을 만든다.
// 설정(대시보드 > Settings > Variables and Secrets): OPENAI_API_KEY(Secret), ALLOWED_ORIGIN, OPENAI_MODEL(선택)
let inst = null;
let limiter = null;

function setup(env) {
  if (inst) return;
  const cfg = {
    key: env.OPENAI_API_KEY || '',
    base: (env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    model: env.OPENAI_MODEL || 'gpt-5.4-mini',
    embedModel: env.OPENAI_EMBED_MODEL || 'text-embedding-3-small',
    maxTurns: Number(env.MAX_TURNS || 6),
    maxHints: Number(env.MAX_HINTS || 3),
    maxTokens: Number(env.OPENAI_MAX_TOKENS || 1200),
    effort: env.OPENAI_REASONING_EFFORT || ''
  };
  inst = createCoach(cfg, EXAMPLES, { cache: {}, log: o => console.log(JSON.stringify(o)) }, CURRICULUM);
  limiter = makeLimiter(Number(env.RATE_LIMIT_PER_MIN || 20));
}

function corsHeaders(req, env) {
  const allow = env.ALLOWED_ORIGIN || '*';
  const origin = req.headers.get('Origin') || '';
  const ok = allow === '*' || origin === allow;
  return {
    'Access-Control-Allow-Origin': ok ? (allow === '*' ? '*' : origin) : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}

function json(obj, status, extra) {
  return new Response(JSON.stringify(obj), { status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, extra) });
}

export default {
  async fetch(req, env) {
    setup(env);
    const cors = corsHeaders(req, env);
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    // 허용한 주소(ALLOWED_ORIGIN)가 아닌 브라우저 요청은 처리하지 않는다. (브라우저 밖 호출을 막는 장치는 아니다)
    const origin = req.headers.get('Origin');
    if (env.ALLOWED_ORIGIN && origin && origin !== env.ALLOWED_ORIGIN) return json({ error: 'forbidden_origin' }, 403, cors);
    try {
      if (req.method === 'GET' && url.pathname === '/api/health') return json(inst.health(), 200, cors);
      if (req.method === 'POST' && url.pathname === '/api/coach') {
        const ip = req.headers.get('CF-Connecting-IP') || 'anon';
        if (limiter(ip)) return json({ error: 'rate_limited' }, 429, cors);
        const text = await req.text();
        if (text.length > 20000) return json({ error: 'too_large' }, 413, cors);
        const [code, out] = await inst.coach(JSON.parse(text || '{}'));
        return json(out, code, cors);
      }
      if (req.method === 'POST' && url.pathname === '/api/feedback') {
        const row = inst.feedback(JSON.parse((await req.text()) || '{}'));
        console.log(JSON.stringify({ feedback: row }));
        return json({ ok: true }, 200, cors);
      }
      return json({ error: 'not_found' }, 404, cors);
    } catch (e) {
      console.log('요청 처리 오류: ' + e.message);
      return json({ error: 'upstream_error' }, 502, cors);
    }
  }
};
