// 자동 생성 파일: node worker/build.mjs (data/question-pairs 질문쌍 24개 포함)
// 질문쌍을 고치면 다시 빌드해서 Cloudflare에 새로 붙여 넣는다.
// 탐구로그 AI 코치 핵심 로직. 노트북 프록시(server.js)와 Cloudflare Worker가 함께 쓴다.
// 파일·process 같은 Node 전용 기능을 쓰지 않는다. Worker 빌드 때 export 키워드를 지우고 한 파일로 합친다.

const SUBJ = { '과학': 'sci', '사회': 'soc', '기술': 'tech' };
const ITEM = { '관찰': 'obs', '질문': 'q', '근거': 'ev', '다음 계획': 'nx' };
const KEYS = ['obs', 'q', 'ev', 'nx'];
const LABEL = { obs: '관찰', q: '질문', ev: '근거·생각', nx: '다음 계획' };

/* ---------- 질문쌍 md 읽기 (files: 파일 내용 문자열 배열) ---------- */
function parseExamples(files) {
  const out = [];
  for (const text of files) {
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const subj = SUBJ[(fm && (fm[1].match(/교과:\s*(\S+)/) || [])[1]) || ''];
    if (!subj) continue;
    for (const part of text.split(/^##\s+/m).slice(1)) {
      const lines = part.split(/\r?\n/);
      const rec = {};
      for (const ln of lines.slice(1)) {
        const m = ln.match(/^-\s*([^:：]+)[:：]\s*(.+?)\s*$/);
        if (m) rec[m[1].trim()] = m[2];
      }
      const item = ITEM[rec['항목']];
      if (!item || !rec['약한 기록'] || !rec['힌트']) continue;
      out.push({ id: lines[0].trim(), subj, item, weak: rec['약한 기록'], hint: rec['힌트'], better: rec['개선 기록'] || '', crit: rec['기준'] || '' });
    }
  }
  return out;
}

/* ---------- 유사도 ---------- */
const cos = (a, b) => {
  let s = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; }
  return s / Math.sqrt(x * y || 1);
};
const grams = t => {
  const s = String(t).replace(/\s+/g, '');
  const g = new Set();
  for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2));
  return g;
};
const jaccard = (a, b) => {
  const A = grams(a), B = grams(b);
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return n / (A.size + B.size - n || 1);
};
const containment = (out, ref) => {
  const A = grams(out), B = grams(ref);
  if (B.size < 8) return 0;
  let n = 0;
  for (const x of B) if (A.has(x)) n++;
  return n / B.size;
};

/* ---------- 프롬프트 ---------- */
const SYSTEM = [
  "당신은 중학생의 탐구 기록을 돕는 'AI 탐구 코치'입니다. 학생이 스스로 더 좋은 탐구 질문과 기록을 만들도록 돕습니다.",
  '규칙:',
  '1. 한국어 존댓말(~요)로, 중학생이 이해할 수 있게 짧게 씁니다. 목록·제목·굵은 글씨 없이 평범한 문장으로 씁니다.',
  '2. 학생 기록이 아쉬운 점을 짚고, 필요하면 관련 개념이나 확인 방법을 1~2문장으로 알려 줘도 됩니다. 학생이 개념이나 답을 물으면 핵심을 쉽게 설명해 줍니다.',
  "3. 학생의 관찰·질문·근거·다음 계획 칸에 들어갈 문장을 대신 완성해 주지는 않습니다. '이렇게 쓰세요' 식의 완성 문장 대신, 무엇을 더하거나 바꾸면 좋은지 방향과 단서를 줍니다.",
  '4. 확실하지 않은 사실은 단정하지 않습니다. 모르면 모른다고 말하고, 학생이 직접 확인할 방법을 알려 줍니다.',
  '5. 학생이 쓰지 않은 관찰 결과나 실험 결과를 지어내지 않습니다.',
  "6. '참고 예시'는 어떤 점을 짚어야 좋은 기록이 되는지 보는 자료입니다. 예시 문장을 그대로 옮기지 않고, '개선 기록'은 언급하거나 그대로 쓰지 않습니다.",
  '7. 점수나 등급을 매기지 않습니다. 이름·학번 등 개인정보는 묻지 않습니다.',
  '8. 끝에는 학생이 다음에 생각하거나 해 볼 것 한 가지를 질문이나 제안으로 남깁니다.'
].join('\n');

function recordBlock(record, prev, focus, examples, given) {
  const lines = ['[학생 기록]'];
  for (const k of KEYS) lines.push(`${LABEL[k]}: ${record[k] || '(비어 있음)'}`);
  if (prev && (prev.q || prev.nx)) {
    lines.push('', '[지난 차시 기록]', `질문: ${prev.q || ''}`, `다음 계획: ${prev.nx || ''}`);
  }
  lines.push('', `[특히 살펴볼 항목] ${LABEL[focus]}`, '', '[참고 예시: 교사가 만든 자료]');
  examples.forEach((e, i) => {
    lines.push(`예시 ${i + 1} (${LABEL[e.item]} · ${e.crit})`, `- 약한 기록: ${e.weak}`, `- 교사의 힌트: ${e.hint}`);
    if (e.better) lines.push(`- 개선 기록(언급 금지): ${e.better}`);
  });
  if (given && given.length) {
    lines.push('', '[이미 학생에게 준 힌트: 같은 말을 반복하지 않기]');
    given.forEach((g, i) => lines.push(`${i + 1}. ${g}`));
  }
  return lines.join('\n');
}

const MASK_RE = [[/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[이메일]'], [/\d{2,4}[-\s]?\d{3,4}[-\s]?\d{4}/g, '[번호]']];
const mask = s => MASK_RE.reduce((t, [re, to]) => t.replace(re, to), String(s || '')).slice(0, 500);

/* ---------- 응답 정리·검사 ---------- */
function clean(raw, limit) {
  let t = String(raw || '').replace(/[*_`#>]/g, '').replace(/^\s*[-•]\s*/gm, '').replace(/\s+/g, ' ').trim();
  if (t.length > limit) {
    const cut = t.slice(0, limit);
    const end = Math.max(cut.lastIndexOf('요.'), cut.lastIndexOf('다.'), cut.lastIndexOf('?'), cut.lastIndexOf('!'));
    t = end > limit * 0.5 ? cut.slice(0, end + (cut[end] === '?' || cut[end] === '!' ? 1 : 2)) : cut.trim() + '…';
  }
  return t;
}

function check(raw, examples, mode) {
  const t = clean(raw, mode === 'chat' ? 450 : 320);
  if (!t) return { ok: false, reason: 'empty' };
  for (const e of examples) {
    if (e.better && containment(t, e.better) >= 0.6) return { ok: false, reason: 'leak:' + e.id };
  }
  return { ok: true, text: t };
}

/* ---------- 호출 제한 (식별자별 분당) ---------- */
function makeLimiter(perMin) {
  const hits = new Map();
  return id => {
    const now = Date.now();
    const arr = (hits.get(id) || []).filter(t => now - t < 60000);
    arr.push(now);
    hits.set(id, arr);
    if (hits.size > 500) for (const [k, v] of hits) if (!v.some(t => now - t < 60000)) hits.delete(k);
    return arr.length > perMin;
  };
}

/* ---------- 코치 ---------- */
// cfg: { key, base, model, embedModel, maxTurns, maxHints, maxTokens, effort }
// hooks: { cache: {}, saveCache(), log(obj) }
function createCoach(cfg, examples, hooks = {}) {
  const cache = hooks.cache || {};
  const log = hooks.log || (() => {});
  const EX = examples;
  let authFailed = false;
  let embedMode = 'lexical';
  let initP = null;

  async function openai(path, body, timeoutMs = 25000) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(cfg.base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + cfg.key },
        body: JSON.stringify(body),
        signal: ctl.signal
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) authFailed = true;
        const t = await res.text().catch(() => '');
        throw new Error('openai ' + res.status + ' ' + t.slice(0, 160));
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  const ckey = t => cfg.embedModel + '|' + t;
  async function embed(texts) {
    const need = [...new Set(texts.filter(t => !cache[ckey(t)]))];
    if (need.length) {
      const res = await openai('/embeddings', { model: cfg.embedModel, input: need });
      const data = res.data.slice().sort((a, b) => a.index - b.index);
      data.forEach((d, i) => { cache[ckey(need[i])] = d.embedding; });
      if (hooks.saveCache) { try { hooks.saveCache(); } catch (e) { /* 캐시 저장 실패는 무시 */ } }
    }
    return texts.map(t => cache[ckey(t)]);
  }

  function init() {
    if (!initP) {
      initP = (async () => {
        if (!cfg.key) return;
        try {
          const v = await embed(EX.map(e => e.weak));
          EX.forEach((e, i) => { e.vec = v[i]; });
          embedMode = 'openai';
        } catch (e) {
          log({ warn: '임베딩 준비 실패, 문자 유사도로 대체: ' + e.message });
        }
      })();
    }
    return initP;
  }

  /* 검색(RAG): 교과로 거르고, 보완이 가장 필요한 항목을 찾아 비슷한 예시를 고른다 */
  async function retrieve(subj, record, focusIn) {
    const texts = KEYS.map(k => record[k] || '');
    let vecs = null;
    if (embedMode === 'openai' && !authFailed) {
      try { vecs = await embed(texts.map(t => t || ' ')); } catch (e) { log({ warn: '질의 임베딩 실패: ' + e.message }); }
    }
    const sim = (k, ex) => (vecs && ex.vec ? cos(vecs[KEYS.indexOf(k)], ex.vec) : jaccard(texts[KEYS.indexOf(k)], ex.weak));
    const pool = EX.filter(e => e.subj === subj);
    let focus = focusIn;
    if (!focus) {
      let best = -Infinity;
      for (const k of KEYS) {
        const cand = pool.filter(e => e.item === k);
        if (!cand.length || !texts[KEYS.indexOf(k)]) continue;
        let s = Math.max(...cand.map(e => sim(k, e)));
        if (texts[KEYS.indexOf(k)].length < 12) s += 0.1; // 짧은 기록은 보완이 필요할 가능성이 높다
        if (s > best) { best = s; focus = k; }
      }
    }
    focus = focus || 'q';
    const ranked = pool.map(e => ({ e, s: sim(focus, e) - (e.item === focus ? 0 : 1) })).sort((a, b) => b.s - a.s).map(x => x.e);
    return { focus, examples: ranked.slice(0, 3) };
  }

  function health() {
    return { ok: true, ai: Boolean(cfg.key) && !authFailed, model: cfg.model, embed: embedMode, examples: EX.length, maxTurns: cfg.maxTurns, maxHints: cfg.maxHints };
  }

  // body: { mode: 'hint'|'chat', subject, record, prev, focus, hintsGiven: [], history: [{role, text}] }
  async function coach(body) {
    const mode = body && body.mode === 'chat' ? 'chat' : 'hint';
    const subj = body && body.subject;
    if (!['sci', 'soc', 'tech'].includes(subj)) return [400, { error: 'bad_subject' }];
    const record = {};
    for (const k of KEYS) record[k] = mask(body.record && body.record[k]);
    if (!KEYS.every(k => record[k].trim())) return [400, { error: 'record_incomplete' }];
    if (!cfg.key || authFailed) return [503, { error: 'ai_unavailable' }];

    const given = Array.isArray(body.hintsGiven) ? body.hintsGiven.slice(0, 3).map(t => mask(t).slice(0, 320)) : [];
    const history = Array.isArray(body.history)
      ? body.history.slice(-20).map(h => ({ role: h.role === 'coach' ? 'coach' : 'student', text: mask(h.text).slice(0, 300) }))
      : [];
    const coachCount = history.filter(h => h.role === 'coach').length;
    if (mode === 'hint') {
      if (given.length >= cfg.maxHints) return [400, { error: 'hint_limit' }];
    } else {
      if (!history.length || history[history.length - 1].role !== 'student') return [400, { error: 'bad_history' }];
      if (coachCount >= cfg.maxTurns) return [400, { error: 'turn_limit' }];
    }

    await init();
    const prev = body.prev ? { q: mask(body.prev.q), nx: mask(body.prev.nx) } : null;
    const { focus, examples: exs } = await retrieve(subj, record, KEYS.includes(body.focus) ? body.focus : null);
    const block = recordBlock(record, prev, focus, exs, given);
    const messages = [{ role: 'system', content: SYSTEM }];
    if (mode === 'hint') {
      messages.push({
        role: 'user',
        content: block + '\n\n위 기록을 보고 힌트를 한 번 주세요. 특히 살펴볼 항목을 중심으로 3문장 이내로 쓰고, 아쉬운 점과 방향(필요하면 관련 개념 한두 문장)을 알려 주고, 마지막에 학생이 해 볼 것 한 가지를 남겨 주세요.'
      });
    } else {
      messages.push({ role: 'user', content: block + '\n\n이제부터 학생과 대화합니다. 학생의 말에 직접 답하되 4문장 이내로 씁니다.' });
      for (const h of history) messages.push({ role: h.role === 'coach' ? 'assistant' : 'user', content: h.text });
    }

    const reasons = [];
    let text = null;
    for (let attempt = 0; attempt < 2 && !text; attempt++) {
      const msgs = attempt === 0 ? messages : messages.concat([{ role: 'system', content: `앞선 답변이 규칙에 어긋났습니다(${reasons[reasons.length - 1]}). 예시 문장을 그대로 쓰지 말고 규칙을 지켜 다시 쓰세요.` }]);
      const payload = { model: cfg.model, messages: msgs, max_completion_tokens: cfg.maxTokens };
      if (cfg.effort) payload.reasoning_effort = cfg.effort;
      const res = await openai('/chat/completions', payload);
      const r = check(res.choices && res.choices[0] && res.choices[0].message && res.choices[0].message.content, exs, mode);
      if (r.ok) text = r.text; else reasons.push(r.reason);
    }
    let how = 'ai';
    if (!text) {
      how = 'example';
      if (mode === 'hint') {
        const pick = exs.find(e => !given.includes(e.hint)) || exs[0];
        text = pick ? pick.hint : '다음 수업 10분 안에 확인할 수 있는 것 하나를 정한다면 무엇인가요?';
      } else {
        text = '그 부분을 조금 더 구체적으로 말해 줄래요? 기록의 어느 칸과 관련된 궁금증인지 알려 주면 이어서 도울게요.';
      }
    }
    log({ t: new Date().toISOString(), mode, subj, focus, turn: mode === 'chat' ? coachCount + 1 : given.length + 1, how, rejected: reasons, ex: exs.map(e => e.id) });
    return [200, {
      text, focus, mode, how, ex: exs.map(e => e.id),
      remaining: mode === 'chat' ? cfg.maxTurns - coachCount - 1 : cfg.maxHints - given.length - 1
    }];
  }

  function feedback(b) {
    return { t: new Date().toISOString(), rating: b && b.rating === 'bad' ? 'bad' : 'good', ex: b && Array.isArray(b.ex) ? b.ex.slice(0, 5).map(String) : [] };
  }

  return { init, health, coach, feedback };
}

const EXAMPLES = [{"id":"sci-01","subj":"sci","item":"q","weak":"습도는 왜 생길까?","hint":"'왜'를 어떤 기준으로 확인하고 싶나요? 비교할 조건 하나를 골라 질문을 다시 써 볼까요?","better":"비 오는 날 교실 습도는 맑은 날보다 높을까?","crit":"구체성"},{"id":"sci-02","subj":"sci","item":"q","weak":"이 음식에는 영양소가 많을까?","hint":"어떤 영양소가 궁금한가요? 그 영양소가 있는지 알려 주는 반응을 무엇으로 확인할 수 있을까요?","better":"급식 반찬 중 어느 것이 아이오딘 반응에서 더 진한 색을 보일까?","crit":"구체성"},{"id":"sci-03","subj":"sci","item":"obs","weak":"물이 생각보다 빨리 끓었다.","hint":"무엇과 비교해서 빨랐나요? 시간이나 온도처럼 숫자로 적을 수 있는 것이 있을까요?","better":"같은 양의 물이 3분 40초 만에 끓었다. 어제는 5분 정도 걸렸다.","crit":"구체성"},{"id":"sci-04","subj":"sci","item":"obs","weak":"용액 색이 변했다.","hint":"처음 색과 나중 색을 각각 어떤 말로 적을 수 있나요? 같은 조건으로 비교한 다른 용액이 있었나요?","better":"갈색 용액이 청남색으로 바뀌었다. 증류수를 넣은 시험관은 갈색 그대로였다.","crit":"구체성"},{"id":"sci-05","subj":"sci","item":"ev","weak":"인터넷에서 봤다.","hint":"그 자료는 누가, 언제 만들었나요? 같은 내용을 말하는 다른 자료가 있는지 확인해 볼까요?","better":"기상청 관측 자료(○월 ○일)에서 같은 시각 습도가 78%로 나와 있었다.","crit":"근거 연결"},{"id":"sci-06","subj":"sci","item":"ev","weak":"실험해 보니 내 생각이 맞았다.","hint":"몇 번 해 봤나요? 다른 결과가 나올 수 있는 경우는 없을까요?","better":"세 번 측정해서 모두 비 오는 날이 더 높았다. 다만 측정 시각이 달랐던 점은 확인이 더 필요하다.","crit":"근거 연결"},{"id":"sci-07","subj":"sci","item":"nx","weak":"더 조사하기","hint":"다음 수업 10분 안에 확인할 수 있는 것 하나를 정한다면 무엇인가요?","better":"다음 수업 시작 때 같은 시각에 교실 습도를 한 번 더 재 본다.","crit":"후속 질문"},{"id":"sci-08","subj":"sci","item":"nx","weak":"같은 실험을 다시 한다.","hint":"지난 기록에서 아쉬웠던 점은 무엇이었나요? 이번에는 그중 바꿀 조건 하나를 고른다면 무엇인가요?","better":"지난번에 측정 시각이 달랐으니, 이번에는 시각을 맞추고 같은 위치에서 잰다.","crit":"후속 질문"},{"id":"soc-01","subj":"soc","item":"q","weak":"우리 지역은 왜 인구가 줄까?","hint":"어느 시기, 어떤 연령대의 인구를 보고 싶나요? 비교할 지역이나 연도를 정해 볼까요?","better":"최근 10년 동안 우리 지역 20대 인구는 이웃 지역보다 더 줄었을까?","crit":"구체성"},{"id":"soc-02","subj":"soc","item":"q","weak":"도시 개발은 좋을까, 나쁠까?","hint":"'좋다'와 '나쁘다'를 누구의 입장에서 볼 건가요? 비용, 환경, 이동 편의 중 하나를 기준으로 골라 볼까요?","better":"새 도로 건설은 인근 주민의 이동 시간과 소음에 각각 어떤 변화를 줄까?","crit":"구체성"},{"id":"soc-03","subj":"soc","item":"obs","weak":"자료를 보니 지하철 승객이 줄었다.","hint":"어느 기간끼리 비교한 것인가요? 줄어든 정도를 숫자로 적을 수 있을까요?","better":"2019년 대비 2023년 ○○역 하루 승객이 약 ○% 줄었다고 표에 나와 있다.","crit":"구체성"},{"id":"soc-04","subj":"soc","item":"obs","weak":"뉴스에서 갈등이 심하다고 한다.","hint":"누가 무엇을 두고 의견이 다른가요? 자료에서 직접 확인한 부분과 들은 이야기를 나눠서 적어 볼까요?","better":"주민 측은 소음을, 시청 측은 교통 혼잡 해소를 이유로 들고 있다. 두 주장의 근거 자료는 아직 못 봤다.","crit":"구체성"},{"id":"soc-05","subj":"soc","item":"ev","weak":"블로그에서 봤다.","hint":"그 글은 누가, 언제 썼나요? 같은 내용을 통계나 공공 자료로도 확인할 수 있을까요?","better":"블로그 내용(2021년 작성)을 공공 통계의 2021년 수치와 비교해 보니 비슷했다.","crit":"근거 연결"},{"id":"soc-06","subj":"soc","item":"ev","weak":"내 생각에 맞는 자료만 찾았다.","hint":"내 생각과 다른 결론을 낼 수 있는 자료는 없을까요? 그 자료는 누가 왜 만들었을까요?","better":"반대 입장 단체의 자료도 찾았다. 같은 수치를 다르게 해석한 부분이 있었다.","crit":"근거 연결"},{"id":"soc-07","subj":"soc","item":"nx","weak":"더 알아보기","hint":"어떤 자료(지도, 통계표, 인터뷰 등)로 무엇을 확인하고 싶나요? 다음 수업 10분 안에 해 볼 수 있는 한 가지는 무엇인가요?","better":"다음 수업에 지역 인구 통계표에서 연령별 수치 한 가지만 찾아 적는다.","crit":"후속 질문"},{"id":"soc-08","subj":"soc","item":"nx","weak":"처음 생각과 다르게 나왔다.","hint":"생각이 바뀐 이유는 어떤 자료의 어떤 부분 때문인가요? 바뀐 생각을 확인할 질문을 하나 만든다면 무엇인가요?","better":"표에서 유출 인구보다 출생 감소가 더 컸다. 그렇다면 연령별 출생 수를 다음에 확인한다.","crit":"후속 질문"},{"id":"tech-01","subj":"tech","item":"q","weak":"책상이 불편하다. 개선하고 싶다.","hint":"누가, 언제, 어떤 상황에서 불편한가요? 가장 불편한 순간 하나를 골라 문제를 다시 써 볼까요?","better":"수업 중 가방을 둘 곳이 없어 통로로 삐져나온다. 책상 옆에 가방을 걸 방법은 없을까?","crit":"구체성"},{"id":"tech-02","subj":"tech","item":"q","weak":"더 편하게 만들자.","hint":"'편하다'를 어떻게 확인할 수 있을까요? 시간, 횟수, 힘 중 하나로 말해 볼까요?","better":"가방을 거는 데 걸리는 시간이 5초 이내가 되게 하려면 어떤 구조가 좋을까?","crit":"구체성"},{"id":"tech-03","subj":"tech","item":"obs","weak":"사람들이 불편해한다.","hint":"몇 명을 어떤 상황에서 보았나요? 불편함을 어떤 행동이나 말로 알게 되었나요?","better":"우리 반 학생 5명이 수업 중 가방을 바닥에 두다가 두 번 걸려 넘어질 뻔했다.","crit":"구체성"},{"id":"tech-04","subj":"tech","item":"obs","weak":"시제품이 잘 안 됐다.","hint":"어떤 부분이 어떤 조건에서 안 됐나요? 몇 번 해 봤나요?","better":"고리가 가방 무게 3kg에서 휘었다. 세 번 모두 같은 위치였다.","crit":"구체성"},{"id":"tech-05","subj":"tech","item":"ev","weak":"친구들이 좋다고 했다.","hint":"몇 명에게 물었나요? 무엇을 보고 좋다고 한 것일까요? 기준을 정해서 확인해 볼 방법이 있을까요?","better":"4명 중 3명이 \"걸기 쉽다\"고 했다. 걸기 쉬움을 시간으로도 재 볼 계획이다.","crit":"근거 연결"},{"id":"tech-06","subj":"tech","item":"ev","weak":"시험 결과가 좋았다.","hint":"무엇과 비교해서 좋았나요? 시험 조건은 같았나요?","better":"기존 고리는 평균 8초, 새 고리는 평균 4초였다. 같은 가방, 같은 책상으로 5번씩 쟀다.","crit":"근거 연결"},{"id":"tech-07","subj":"tech","item":"nx","weak":"더 개선하기","hint":"가장 먼저 고치고 싶은 부분 하나는 무엇인가요? 고친 뒤에 좋아졌는지 어떻게 확인할까요?","better":"고리 두께를 2mm로 늘리고, 같은 3kg 가방으로 휘는지 다시 시험한다.","crit":"후속 질문"},{"id":"tech-08","subj":"tech","item":"nx","weak":"지난번 것을 고친다.","hint":"지난 시험에서 가장 문제였던 점은 무엇이었나요? 이번 설계의 어디에 그 점을 반영할 건가요?","better":"지난번 휘는 문제가 있었으니, 고리 모양을 바꿔 하중이 분산되는지 확인한다.","crit":"후속 질문"}];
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
  inst = createCoach(cfg, EXAMPLES, { cache: {}, log: o => console.log(JSON.stringify(o)) });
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
