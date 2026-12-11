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

/* ---------- 성취기준 md 읽기 (data/curriculum) ---------- */
function parseCurriculum(files) {
  const out = [];
  for (const text of files) {
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const subj = SUBJ[(fm && (fm[1].match(/교과:\s*(\S+)/) || [])[1]) || ''];
    if (!subj) continue;
    for (const part of text.split(/^##\s+(?!#)/m).slice(1)) {
      const unit = part.split(/\r?\n/)[0].trim();
      const act = (part.match(/^-\s*탐구 활동[:：]\s*(.+)$/m) || [])[1] || '';
      for (const blk of part.split(/^###\s+/m).slice(1)) {
        const code = (blk.match(/^\[([^\]]+)\]/) || [])[1];
        const std = (blk.match(/^-\s*성취기준[:：]\s*(.+)$/m) || [])[1];
        if (!code || !std) continue;
        out.push({ subj, unit, code, text: std.trim(), note: ((blk.match(/^-\s*해설[:：]\s*(.+)$/m) || [])[1] || '').trim(), act: act.trim() });
      }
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
  '8. 끝에는 학생이 다음에 생각하거나 해 볼 것 한 가지를 질문이나 제안으로 남깁니다.',
  "9. '교육과정 성취기준'이 있으면 다룰 개념의 범위와 수준을 정하는 기준으로 씁니다. 개념 설명은 성취기준과 해설 범위 안에서 하고, 해설에서 다루지 않는다고 한 내용은 깊게 설명하지 않습니다. 성취기준 코드나 문장을 학생에게 그대로 읽어 주지 말고, 학생의 질문이 성취기준의 핵심 개념과 이어지도록 방향을 잡아 줍니다.",
  "10. 학생이 쓰지 않은 칸('이번 수업에서 쓰지 않음')은 채우라고 요구하지 않습니다."
].join('\n');

function recordBlock(record, prev, focus, examples, given, stds) {
  const lines = ['[학생 기록]'];
  for (const k of KEYS) lines.push(`${LABEL[k]}: ${record[k] || '(이번 수업에서 쓰지 않음)'}`);
  if (stds && stds.length) {
    lines.push('', `[교육과정 성취기준${stds[0].auto ? ' (학생 기록과 가까운 것을 자동 검색)' : ' (교사가 선택)'}]`);
    for (const std of stds) {
      lines.push(`단원: ${std.unit}`, `[${std.code}] ${std.text}`);
      if (std.note) lines.push(`해설: ${std.note}`);
      if (std.act) lines.push(`교육과정 탐구 활동 예: ${std.act}`);
    }
  }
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
function createCoach(cfg, examples, hooks = {}, curriculum = []) {
  const CUR = curriculum;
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
          const v = await embed(EX.map(e => e.weak).concat(CUR.map(c => c.text)));
          EX.forEach((e, i) => { e.vec = v[i]; });
          CUR.forEach((c, i) => { c.vec = v[EX.length + i]; });
          embedMode = 'openai';
        } catch (e) {
          log({ warn: '임베딩 준비 실패, 문자 유사도로 대체: ' + e.message });
        }
      })();
    }
    return initP;
  }

  /* 성취기준: 교사가 고른 코드를 찾고, 없으면 학생 질문과 가장 가까운 성취기준을 자동 검색한다 */
  async function findStandards(subj, codes, record) {
    const hits = codes.map(code => CUR.find(c => c.code === code && c.subj === subj)).filter(Boolean);
    if (hits.length) return hits;
    const one = await autoStandard(subj, record);
    return one ? [one] : [];
  }

  async function autoStandard(subj, record) {
    const pool = CUR.filter(c => c.subj === subj);
    const q = [record.q, record.obs].filter(Boolean).join(' ');
    if (!pool.length || !q) return null;
    let best = null, bs = -1, useVec = embedMode === 'openai' && !authFailed && pool.every(c => c.vec);
    let qv = null;
    if (useVec) { try { qv = (await embed([q]))[0]; } catch (e) { useVec = false; } }
    for (const c of pool) {
      const sc = useVec ? cos(qv, c.vec) : jaccard(q, c.text);
      if (sc > bs) { bs = sc; best = c; }
    }
    return bs >= (useVec ? 0.3 : 0.08) ? Object.assign({ auto: true }, best) : null;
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
    return { ok: true, ai: Boolean(cfg.key) && !authFailed, model: cfg.model, embed: embedMode, examples: EX.length, standards: CUR.length, maxTurns: cfg.maxTurns, maxHints: cfg.maxHints };
  }

  // body: { mode: 'hint'|'chat', subject, record, prev, focus, hintsGiven: [], history: [{role, text}] }
  async function coach(body) {
    const mode = body && body.mode === 'chat' ? 'chat' : 'hint';
    const subj = body && body.subject;
    if (!['sci', 'soc', 'tech'].includes(subj)) return [400, { error: 'bad_subject' }];
    const record = {};
    for (const k of KEYS) record[k] = mask(body.record && body.record[k]);
    if (!record.q.trim()) return [400, { error: 'record_incomplete' }];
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
    const codes = (Array.isArray(body.standard) ? body.standard : [body.standard]).filter(c => typeof c === 'string' && c).slice(0, 5).map(c => c.slice(0, 40));
    const stds = await findStandards(subj, codes, record);
    const block = recordBlock(record, prev, focus, exs, given, stds);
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
    log({ t: new Date().toISOString(), mode, subj, focus, std: stds.map(x => (x.auto ? 'auto:' : '') + x.code).join(','), turn: mode === 'chat' ? coachCount + 1 : given.length + 1, how, rejected: reasons, ex: exs.map(e => e.id) });
    return [200, {
      text, focus, mode, how, ex: exs.map(e => e.id), std: stds.map(x => x.code),
      remaining: mode === 'chat' ? cfg.maxTurns - coachCount - 1 : cfg.maxHints - given.length - 1
    }];
  }

  function feedback(b) {
    return { t: new Date().toISOString(), rating: b && b.rating === 'bad' ? 'bad' : 'good', ex: b && Array.isArray(b.ex) ? b.ex.slice(0, 5).map(String) : [] };
  }

  return { init, health, coach, feedback };
}

const EXAMPLES = [{"id":"sci-01","subj":"sci","item":"q","weak":"습도는 왜 생길까?","hint":"'왜'를 어떤 기준으로 확인하고 싶나요? 비교할 조건 하나를 골라 질문을 다시 써 볼까요?","better":"비 오는 날 자동차 유리창이 뿌얘지는 이유는 무엇일까?","crit":"구체성"},{"id":"sci-02","subj":"sci","item":"q","weak":"이 음식에는 영양소가 많을까?","hint":"어떤 영양소가 궁금한가요? 그 영양소가 있는지 알려 주는 반응을 무엇으로 확인할 수 있을까요?","better":"급식 반찬 중 어느 것이 아이오딘 반응에서 더 진한 색을 보일까?","crit":"구체성"},{"id":"sci-03","subj":"sci","item":"obs","weak":"물이 생각보다 빨리 끓었다.","hint":"무엇과 비교해서 빨랐나요? 시간이나 온도처럼 숫자로 적을 수 있는 것이 있을까요?","better":"같은 양의 물이 3분 40초 만에 끓었다. 어제는 5분 정도 걸렸다.","crit":"구체성"},{"id":"sci-04","subj":"sci","item":"obs","weak":"용액 색이 변했다.","hint":"처음 색과 나중 색을 각각 어떤 말로 적을 수 있나요? 같은 조건으로 비교한 다른 용액이 있었나요?","better":"갈색 용액이 청남색으로 바뀌었다. 증류수를 넣은 시험관은 갈색 그대로였다.","crit":"구체성"},{"id":"sci-05","subj":"sci","item":"ev","weak":"인터넷에서 봤다.","hint":"그 자료는 누가, 언제 만들었나요? 같은 내용을 말하는 다른 자료가 있는지 확인해 볼까요?","better":"기상청 관측 자료(○월 ○일)에서 같은 시각 습도가 78%로 나와 있었다.","crit":"근거 연결"},{"id":"sci-06","subj":"sci","item":"ev","weak":"실험해 보니 내 생각이 맞았다.","hint":"몇 번 해 봤나요? 다른 결과가 나올 수 있는 경우는 없을까요?","better":"세 번 측정해서 모두 비 오는 날이 더 높았다. 다만 측정 시각이 달랐던 점은 확인이 더 필요하다.","crit":"근거 연결"},{"id":"sci-07","subj":"sci","item":"nx","weak":"더 조사하기","hint":"다음 수업 10분 안에 확인할 수 있는 것 하나를 정한다면 무엇인가요?","better":"다음 수업 시작 때 같은 시각에 교실 습도를 한 번 더 재 본다.","crit":"후속 질문"},{"id":"sci-08","subj":"sci","item":"nx","weak":"같은 실험을 다시 한다.","hint":"지난 기록에서 아쉬웠던 점은 무엇이었나요? 이번에는 그중 바꿀 조건 하나를 고른다면 무엇인가요?","better":"지난번에 측정 시각이 달랐으니, 이번에는 시각을 맞추고 같은 위치에서 잰다.","crit":"후속 질문"},{"id":"soc-01","subj":"soc","item":"q","weak":"우리 지역은 왜 인구가 줄까?","hint":"어느 시기, 어떤 연령대의 인구를 보고 싶나요? 비교할 지역이나 연도를 정해 볼까요?","better":"최근 10년 동안 우리 지역 20대 인구는 이웃 지역보다 더 줄었을까?","crit":"구체성"},{"id":"soc-02","subj":"soc","item":"q","weak":"도시 개발은 좋을까, 나쁠까?","hint":"'좋다'와 '나쁘다'를 누구의 입장에서 볼 건가요? 비용, 환경, 이동 편의 중 하나를 기준으로 골라 볼까요?","better":"새 도로 건설은 인근 주민의 이동 시간과 소음에 각각 어떤 변화를 줄까?","crit":"구체성"},{"id":"soc-03","subj":"soc","item":"obs","weak":"자료를 보니 지하철 승객이 줄었다.","hint":"어느 기간끼리 비교한 것인가요? 줄어든 정도를 숫자로 적을 수 있을까요?","better":"2019년 대비 2023년 ○○역 하루 승객이 약 ○% 줄었다고 표에 나와 있다.","crit":"구체성"},{"id":"soc-04","subj":"soc","item":"obs","weak":"뉴스에서 갈등이 심하다고 한다.","hint":"누가 무엇을 두고 의견이 다른가요? 자료에서 직접 확인한 부분과 들은 이야기를 나눠서 적어 볼까요?","better":"주민 측은 소음을, 시청 측은 교통 혼잡 해소를 이유로 들고 있다. 두 주장의 근거 자료는 아직 못 봤다.","crit":"구체성"},{"id":"soc-05","subj":"soc","item":"ev","weak":"블로그에서 봤다.","hint":"그 글은 누가, 언제 썼나요? 같은 내용을 통계나 공공 자료로도 확인할 수 있을까요?","better":"블로그 내용(2021년 작성)을 공공 통계의 2021년 수치와 비교해 보니 비슷했다.","crit":"근거 연결"},{"id":"soc-06","subj":"soc","item":"ev","weak":"내 생각에 맞는 자료만 찾았다.","hint":"내 생각과 다른 결론을 낼 수 있는 자료는 없을까요? 그 자료는 누가 왜 만들었을까요?","better":"반대 입장 단체의 자료도 찾았다. 같은 수치를 다르게 해석한 부분이 있었다.","crit":"근거 연결"},{"id":"soc-07","subj":"soc","item":"nx","weak":"더 알아보기","hint":"어떤 자료(지도, 통계표, 인터뷰 등)로 무엇을 확인하고 싶나요? 다음 수업 10분 안에 해 볼 수 있는 한 가지는 무엇인가요?","better":"다음 수업에 지역 인구 통계표에서 연령별 수치 한 가지만 찾아 적는다.","crit":"후속 질문"},{"id":"soc-08","subj":"soc","item":"nx","weak":"처음 생각과 다르게 나왔다.","hint":"생각이 바뀐 이유는 어떤 자료의 어떤 부분 때문인가요? 바뀐 생각을 확인할 질문을 하나 만든다면 무엇인가요?","better":"표에서 유출 인구보다 출생 감소가 더 컸다. 그렇다면 연령별 출생 수를 다음에 확인한다.","crit":"후속 질문"},{"id":"tech-01","subj":"tech","item":"q","weak":"책상이 불편하다. 개선하고 싶다.","hint":"누가, 언제, 어떤 상황에서 불편한가요? 가장 불편한 순간 하나를 골라 문제를 다시 써 볼까요?","better":"수업 중 가방을 둘 곳이 없어 통로로 삐져나온다. 책상 옆에 가방을 걸 방법은 없을까?","crit":"구체성"},{"id":"tech-02","subj":"tech","item":"q","weak":"더 편하게 만들자.","hint":"'편하다'를 어떻게 확인할 수 있을까요? 시간, 횟수, 힘 중 하나로 말해 볼까요?","better":"가방을 거는 데 걸리는 시간이 5초 이내가 되게 하려면 어떤 구조가 좋을까?","crit":"구체성"},{"id":"tech-03","subj":"tech","item":"obs","weak":"사람들이 불편해한다.","hint":"몇 명을 어떤 상황에서 보았나요? 불편함을 어떤 행동이나 말로 알게 되었나요?","better":"우리 반 학생 5명이 수업 중 가방을 바닥에 두다가 두 번 걸려 넘어질 뻔했다.","crit":"구체성"},{"id":"tech-04","subj":"tech","item":"obs","weak":"시제품이 잘 안 됐다.","hint":"어떤 부분이 어떤 조건에서 안 됐나요? 몇 번 해 봤나요?","better":"고리가 가방 무게 3kg에서 휘었다. 세 번 모두 같은 위치였다.","crit":"구체성"},{"id":"tech-05","subj":"tech","item":"ev","weak":"친구들이 좋다고 했다.","hint":"몇 명에게 물었나요? 무엇을 보고 좋다고 한 것일까요? 기준을 정해서 확인해 볼 방법이 있을까요?","better":"4명 중 3명이 \"걸기 쉽다\"고 했다. 걸기 쉬움을 시간으로도 재 볼 계획이다.","crit":"근거 연결"},{"id":"tech-06","subj":"tech","item":"ev","weak":"시험 결과가 좋았다.","hint":"무엇과 비교해서 좋았나요? 시험 조건은 같았나요?","better":"기존 고리는 평균 8초, 새 고리는 평균 4초였다. 같은 가방, 같은 책상으로 5번씩 쟀다.","crit":"근거 연결"},{"id":"tech-07","subj":"tech","item":"nx","weak":"더 개선하기","hint":"가장 먼저 고치고 싶은 부분 하나는 무엇인가요? 고친 뒤에 좋아졌는지 어떻게 확인할까요?","better":"고리 두께를 2mm로 늘리고, 같은 3kg 가방으로 휘는지 다시 시험한다.","crit":"후속 질문"},{"id":"tech-08","subj":"tech","item":"nx","weak":"지난번 것을 고친다.","hint":"지난 시험에서 가장 문제였던 점은 무엇이었나요? 이번 설계의 어디에 그 점을 반영할 건가요?","better":"지난번 휘는 문제가 있었으니, 고리 모양을 바꿔 하중이 분산되는지 확인한다.","crit":"후속 질문"}];
const CURRICULUM = [{"subj":"sci","unit":"과학과 인류의 지속가능한 삶","code":"9과01-01","text":"과학적 탐구 방법을 이해하고, 일상생활의 문제에 대한 과학적 해결 방안을 제안할 수 있다.","note":"간단한 탐구 실험을 제시하여 탐구 절차 및 방법을 익히도록 하며, 학생이 스스로 발견한 문제를 일정 기간 동안 지속적으로 탐구하여 해결해 보는 기회를 제공할 수 있다.","act":"주변에서 탐구할 문제를 발견하고 탐구 계획서 작성하기"},{"subj":"sci","unit":"과학과 인류의 지속가능한 삶","code":"9과01-02","text":"과학의 발전이 인류 문명에 미친 영향을 이해하고, 인공지능 등 첨단 과학기술이 가져올 미래 사회의 변화를 조사하여 발표할 수 있다.","note":"과학적 탐구 방법을 통해 얻은 과학 지식과 방법이 인류 문명과 문화 발달에 미친 영향을 중심으로 학습하고, 원리보다는 활용 측면에서 첨단 과학기술 사례를 함께 다룬다.","act":"주변에서 탐구할 문제를 발견하고 탐구 계획서 작성하기"},{"subj":"sci","unit":"과학과 인류의 지속가능한 삶","code":"9과01-03","text":"인류의 지속가능한 삶을 위한 과학기술의 중요성과 역할에 대해 토의하고, 개인과 사회 차원의 활동 방안을 찾아 실천할 수 있다.","note":"","act":"주변에서 탐구할 문제를 발견하고 탐구 계획서 작성하기"},{"subj":"sci","unit":"생물의 구성과 다양성","code":"9과02-01","text":"세포는 생명 활동이 일어나는 기본 단위임을 이해하고, 세포의 구조와 기능의 관계를 추론할 수 있다.","note":"세포의 구조는 세포벽, 세포막, 핵, 엽록체, 미토콘드리아를, 세포의 특징으로는 생명 활동을 유추할 수 있는 세포(적혈구, 신경세포, 상피세포 등)를 다룬다.","act":"세포 관찰하기 / 생물다양성 보전 놀이 활동하기"},{"subj":"sci","unit":"생물의 구성과 다양성","code":"9과02-02","text":"생물의 유기적 구성 단계를 이해하고, 동물과 식물을 비교하여 분석할 수 있다.","note":"","act":"세포 관찰하기 / 생물다양성 보전 놀이 활동하기"},{"subj":"sci","unit":"생물의 구성과 다양성","code":"9과02-03","text":"생물다양성을 이해하고, 변이와 생물다양성의 관계를 추론할 수 있다.","note":"","act":"세포 관찰하기 / 생물다양성 보전 놀이 활동하기"},{"subj":"sci","unit":"생물의 구성과 다양성","code":"9과02-04","text":"종의 개념과 분류 체계를 이해하고, 생물을 계 수준에서 분류할 수 있다.","note":"종은 생물학적 종 개념만을, 생물 분류 체계는 5계만을 다루도록 한다.","act":"세포 관찰하기 / 생물다양성 보전 놀이 활동하기"},{"subj":"sci","unit":"생물의 구성과 다양성","code":"9과02-05","text":"생물다양성 보전의 필요성을 이해하고, 생물다양성 유지를 위한 방안을 조사하고 실천할 수 있다.","note":"","act":"세포 관찰하기 / 생물다양성 보전 놀이 활동하기"},{"subj":"sci","unit":"날씨와 기후변화","code":"9과17-01","text":"지구 대기권을 4개 권역으로 구분하며, 온실효과와 지구온난화를 복사 평형의 관점으로 설명할 수 있다.","note":"","act":"기후변화 관련 자료 검색 및 분석하기 / 디지털 탐구 도구를 이용하여 구름 생성 과정 실험하기 / 일기도, 레이더 및 위성 영상 등 실시간 데이터를 활용하여 날씨 해석하기"},{"subj":"sci","unit":"날씨와 기후변화","code":"9과17-02","text":"대기 대순환에서 위도별 바람의 특성을 파악하고, 대기 대순환의 역할을 설명할 수 있다.","note":"위도별로 지상에서 부는 바람은 북반구를 기준으로 설명하고, 대기 대순환 설명 시 전향력이나 지구가 자전하지 않을 경우는 다루지 않는다.","act":"기후변화 관련 자료 검색 및 분석하기 / 디지털 탐구 도구를 이용하여 구름 생성 과정 실험하기 / 일기도, 레이더 및 위성 영상 등 실시간 데이터를 활용하여 날씨 해석하기"},{"subj":"sci","unit":"날씨와 기후변화","code":"9과17-03","text":"상대습도, 단열 팽창 및 응결 현상의 관계를 이해하고, 구름의 생성과 강수 과정을 설명할 수 있다.","note":"대기 중의 수증기량과 이슬점, 포화 수증기압, 상대습도 등의 관계를 파악하고, 구름의 생성은 모형실험으로 다룬다. 강수 과정은 빙정설과 병합설에 대해 정성적으로 간단하게 설명한다.","act":"기후변화 관련 자료 검색 및 분석하기 / 디지털 탐구 도구를 이용하여 구름 생성 과정 실험하기 / 일기도, 레이더 및 위성 영상 등 실시간 데이터를 활용하여 날씨 해석하기"},{"subj":"sci","unit":"날씨와 기후변화","code":"9과17-04","text":"기압, 기단, 전선의 개념을 이해하고, 일기도에서 저기압과 고기압의 분포에 따른 날씨를 해석할 수 있다.","note":"기압의 개념과 크기 및 지표면의 차등 가열에 따른 온도 차이로 인해 기압의 변화가 생겨서 바람이 분다는 것을 다룬다. 등압선 그리기, 일기 예보의 과정, 일기도 작성은 다루지 않는다.","act":"기후변화 관련 자료 검색 및 분석하기 / 디지털 탐구 도구를 이용하여 구름 생성 과정 실험하기 / 일기도, 레이더 및 위성 영상 등 실시간 데이터를 활용하여 날씨 해석하기"},{"subj":"soc","unit":"세계화 시대, 지리의 힘","code":"9사(지리)01-01","text":"세계 여러 지역의 특성을 해당 지역의 위치와 자연⋅인문환경을 고려하여 추론한다.","note":"이 성취기준은 세계 대지형이나 기후 지역 등 대표적인 사례 지역들을 통해 절대적, 상대적 위치에 따라 나타나는 자연환경적 특성 및 이로 인한 인문환경적 특성을 고려하여 세계 여러 지역의 특성을 추론할 수 있도록 설정된 것이다. 이를 통해 ‘모자이크로서의 세계’에 대한 이해를 바탕으로 세계 여러 지역의 차이와 다양성을 인식하는 데 중점을 둔다. 다양한 지역의 사례를 통해 세계시민으로서 지역의 다양성에 대한 인식과 열린 태도의 중요성을 파악한다.","act":""},{"subj":"soc","unit":"세계화 시대, 지리의 힘","code":"9사(지리)01-02","text":"다양한 스케일에서 지역이 서로 연계되어 있음을 공간적 상호 작용의 사례를 통해 파악한다.","note":"이 성취기준은 국지적 수준에서부터 전 지구적 수준에 이르기까지 다양한 공간 스케일에서 지역이 서로 연결되어 있음을 공간적 상호 작용의 사례를 통하여 파악할 수 있도록 설정된 것이다. 이를 통해 ‘네트워크로서의 세계’에 대한 이해를 바탕으로 세계 여러 지역의 상호연계성과 상호의존성을 인식하는 데 중점을 둔다. 한 지역을 이해하기 위해서는 다른 지역과의 접근성과 관계성, 네트워크상의 위치성이나 연결성, 기능에 대한 이해가 필요하며, 세계화 시대에 지역에 대한 이러한 지리 인식이 왜 중요한지 다양한 사례를 통해 파악하도록 한다.","act":""},{"subj":"soc","unit":"세계화 시대, 지리의 힘","code":"9사(지리)01-03","text":"세계의 변화가 지역에 영향을 미치고 지역의 변화가 세계에 영향을 미치는 사례를 조사한다.","note":"이 성취기준은 문화 및 경제의 세계화로 인해 세계가 등질화된 모습을 보이며 통합적으로 바뀌는 한편, 지역의 자율성이 강화되고 지역의 변화가 세계에 미치는 영향도 커지고 있음을 사례 조사를 통해 파악할 수 있도록 설정된 것이다. 이를 통해 세계 여러 지역의 역동성을 인식하는 데 중점을 둔다.","act":""},{"subj":"soc","unit":"아시아","code":"9사(지리)02-01","text":"다양한 지리 정보와 매체를 활용하여 아시아의 국가와 주요 도시의 위치를 파악하고 자연환경의 특성을 지도로 표현한다.","note":"이 성취기준은 다양한 지리 정보 및 매체에 표현된 아시아(동아시아⋅동남아시아⋅남부아시아⋅서남아시아⋅중앙아시아)의 국가와 주요 도시의 위치를 파악하고, 자연환경의 특성을 지도화하면서 공간적 인식 능력과 지리적 표현력을 기르고 지리적 산출물을 만드는 기회를 제공하는 데 중점을 둔다.","act":""},{"subj":"soc","unit":"아시아","code":"9사(지리)02-02","text":"종교와 관련된 아시아의 다양한 문화경관과 생활양식을 파악하고, 세계시민으로서 문화 다양성에 대한 이해와 수용성을 높인다.","note":"이 성취기준에서는 종교(불교, 힌두교, 이슬람교, 크리스트교 등)와 관련된 아시아의 다양한 문화경관 및 생활양식을 구체적인 사례를 통해 파악한다. 또한 다양한 종교의 공존과 갈등을 이해함으로써 문화 다양성의 중요성을 인식하고 다양한 문화를 존중하고 수용할 줄 아는 세계시민의 자질을 기르는 데 중점을 둔다.","act":""},{"subj":"soc","unit":"아시아","code":"9사(지리)02-03","text":"아시아의 인구 특징을 파악하고 지역별 인구 구조 변화를 비교하여 지역 발전의 가능성 및 변화 모습을 추론한다.","note":"이 성취기준은 인구 지표(총 인구수, 연령별 인구수, 이민자 수 등)를 통하여 아시아 지역의 인구 특징(저출산⋅고령화, 인구 증가 등)을 파악할 수 있는 기회를 제공한다. 또한 각 지역의 인구 구조를 비교해 봄으로써 지역의 성장 잠재력을 인식하고 앞으로의 변화 모습을 추론해 보는 기회를 제공한다.","act":""},{"subj":"soc","unit":"아시아","code":"9사(지리)02-04","text":"글로컬 관점에서 아시아의 산업 특징과 변화를 파악하고, 이것이 우리나라 산업에 미치는 영향을 탐색한다.","note":"이 성취기준은 지역적, 국가적, 세계적 스케일의 상호 작용 측면에서 아시아의 산업 특징(천연자원 생산, 노동 집약적인 제조업, 고부가가치의 첨단⋅문화 산업 등) 및 변화를 파악하고, 이러한 변화가 우리나라의 산업에 미치는 영향을 다각도로 탐색할 수 있도록 초점을 둔다.","act":""},{"subj":"soc","unit":"인간과 사회생활","code":"9사(일사)01-01","text":"사회화의 의미를 일상생활의 사례를 들어 설명하고, 사회화 과정에서 형성되는 자아 정체성에 대해 성찰한다.","note":"이 성취기준에서는 자신의 경험과 일상생활의 사례를 바탕으로 사회화의 의미에 대해 학습한다. 사회화 과정에서 자신의 정체성이 어떻게 형성되는지 살펴보고, 다른 사람들이나 미디어 속 콘텐츠 등이 자신의 정체성에 어떤 영향을 주었는지에 대해 반성적으로 인식한다.","act":""},{"subj":"soc","unit":"인간과 사회생활","code":"9사(일사)01-02","text":"사회적 지위와 역할의 의미를 설명하고, 일상생활에서 나타나는 역할 갈등 사례와 대응 방안을 탐색한다.","note":"이 성취기준에서는 사회적 지위와 역할에 대한 이해를 바탕으로 일상생활에서 나타나는 역할 갈등 사례를 살펴보고, 일상생활에서 직면하는 구체적인 역할 갈등에 대응하는 실천 능력을 기른다.","act":""},{"subj":"soc","unit":"인간과 사회생활","code":"9사(일사)01-03","text":"우리 사회에 나타나는 다양한 갈등과 차별의 사례를 조사하고, 이에 대처하는 시민의 자질에 대해 토의한다.","note":"이 성취기준에서는 성별, 지역, 계층 등의 다양한 기준에 따라 구분되는 집단들의 내⋅외부에서 발생하는 갈등과 편견 및 차별 사례들을 조사한다. 갈등은 이익과 가치의 차이에 따라 발생할 수 있는 자연스러운 현상이지만 편견 및 차별은 적극적으로 개선해야 할 문제임을 인식한다.","act":""},{"subj":"soc","unit":"다양한 문화의 이해","code":"9사(일사)02-01","text":"일상생활에서 접하는 문화의 사례를 탐색하고, 이를 바탕으로 문화의 의미와 특징을 도출한다.","note":"이 성취기준에서는 우리 주변에서 익숙하게 접할 수 있는 의식주 등의 문화 사례들을 찾아보고 문화의 의미와 특징을 귀납적으로 도출한다. 이를 통해 문화가 우리의 일상과 밀접하게 관련된다는 사실을 인식한다.","act":""},{"subj":"soc","unit":"다양한 문화의 이해","code":"9사(일사)02-02","text":"우리 주변에서 활용되는 미디어들을 탐색하고, 미디어를 통해 경험하는 다양한 문화와 정보들을 비판적으로 검토한다.","note":"이 성취기준에서는 자신이 활용하고 있는 다양한 미디어들을 찾아보고, 그러한 미디어를 통해 경험하는 다양한 문화 사례와 정보들을 비판적으로 살펴본다. 이를 통해 구체적인 맥락에서 미디어의 사례들을 확인하고, 미디어를 통해 접하는 정보를 분석⋅평가하는 미디어 리터러시를 기른다.","act":""},{"subj":"soc","unit":"다양한 문화의 이해","code":"9사(일사)02-03","text":"여러 집단에서 나타나는 다양한 문화 사례들을 조사하고, 문화를 이해하는 바람직한 태도에 대하여 토의한다.","note":"이 성취기준에서는 우리나라의 다문화적 상황, 여러 민족과 국가의 다양한 문화 사례들에 대한 경험을 토대로 구체적인 맥락에서 자문화 중심주의, 문화 사대주의, 문화 상대주의 등의 문화 이해 태도를 학습한다. 특히 다양한 문화 사례 중 자신에게 익숙하지 않은 문화 사례들을 조사하고, 실천적인 맥락에서 이를 어떻게 이해할 것인가에 대해 토의한다.","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-01","text":"기술의 의미와 특성을 이해하고 기술의 발달에 따른 사회의 변화를 파악하며, 미래의 기술과 사회의 변화를 평가하고 예측함으로써 기술에 대한 가치를 인식한다.","note":"","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-02","text":"기술의 표준화, 적정 기술과 같은 기술 활용 사례를 탐구하고, 기술이 사회에 미치는 영향을 바르게 인식하여 기술 혁신과 사회 발전에 참여하는 태도를 갖는다.","note":"","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-03","text":"기술적 문제 해결 과정의 이해를 바탕으로 문제를 확인하고, 정보를 수집하며, 확산적 사고와 수렴적 사고를 통해 해결방안을 탐색하고 대안을 선정한다.","note":"이 성취기준은 기술적 문제 해결 과정의 각 단계를 학생들이 이해하고, 각 단계에 맞는 실제적인 활동을 수행하여 기술적 문제해결 역량을 기르는데 주안점이 있다.","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-04","text":"기술적 문제 해결 방안을 시각화하고 도면을 작성하며, 올바른 도구를 선택하여 시제품 또는 모형을 제작 및 평가하는 과정에서 협업 능력, 공감 능력과 의사소통 능력을 기른다.","note":"이 성취기준은 아이디어의 시각화는 기술적 문제 해결 과정에서 문제를 해결하는 주요 수단이라는 것을 인지하고, 아이디어의 산출 및 기록, 소통 등의 중요성을 이해하는데 주안점을 둔다. 또한 도면 작성 시 투상법, 도면의 크기, 척도, 선의 종류와 용도, 치수 기재 등 제도의 기본 통칙(KS)을 이해하고 도면 작성을 체험하도록 한다. 공통 교육과정 – 실과(기술⋅가정) -","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-05","text":"발명의 개념을 이해하고, 발명 문제 해결 과정을 바탕으로 발명 활동을 체험하여 창조에 대한 자신감을 갖고 발명이 사회에 미친 영향과 가치를 인식한다.","note":"","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-06","text":"지식재산권의 종류와 특징을 이해하고, 지식재산과 관련한 다양한 사례 조사 및 체험을 통해 지식재산권의 창출, 보호, 활용을 이해하고 실천한다.","note":"","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-07","text":"재료의 종류와 특성을 이해하며, 목적에 맞는 재료를 선택하고, 안전한 가공 방법을 실천한다.","note":"이 성취기준은 기술적 활동에 사용되는 주요 재료인 목재, 금속, 플라스틱 등의 종류, 특성, 용도에 대해 이해하고 안전하고 바른 방법으로 재료를 가공 및 활용하는 능력을 기르는데 주안점이 있다.","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-08","text":"설계의 가치와 필요성을 인식하고, 제도의 기본 통칙에 따라 도면을 작성한다.","note":"이 성취기준은 기술적 산출물을 제작하거나 아이디어를 표현하고자 할 때 스케치, 도면, 디지털 기반 설계 등 다양한 아이디어 시각화 방법들이 사용되므로 목적에 따른 도면의 작성 방법, 도면의 기능과 필요성을 인식하는데 있다. 또한 도면 작성 시 투상법, 도면의 크기, 척도, 선의 종류와 용도, 치수 기재 등 제도의 기본 통칙(KS)을 이해하고 도면 작성을 체험하도록 하는데 주안점을 둔다.","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-09","text":"제품의 제작 순서를 이해하고 올바른 도구를 선택하여 제품을 안전하게 제작하고 평가한다.","note":"이 성취기준은 학생이 기술적 문제 해결 능력을 함양하기 위해 제품을 직접 제작하는 것은 중요한 학습 활동이므로 설정하였다. 따라서 문제 해결에 필요한 제품 가공 방법을 이해할 수 있도록 하는데 주안점을 둔다.","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-10","text":"친환경 에너지 자원의 특성을 이해하고, 종류와 활용 사례를 조사하여 친환경 에너지 개발의 중요성을 인식한다.","note":"이 성취기준은 기후변화, 환경오염 및 에너지 자원 고갈 문제는 기술의 발달과 함께 지속적으로 제기되고 있는 문제이며, 친환경 에너지 자원은 지속가능한 기술의 발전을 위해 중요하기 때문에 친환경 에너지의 다양한 활용과 개발 사례를 조사함으로써 우리의 생활에서 친환경 에너지의 필요성을 인식하도록 하는데 주안점을 둔다.","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-11","text":"에너지와 관련된 문제를 발견하고 창의적인 해결방안을 탐색하여 실현하고 평가한다.","note":"","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-12","text":"다양한 수송 수단과 물류 체제를 이해하고 발달과정 및 특징과 혁신적인 활용 사례를 조사하여 수송 분야의 발달을 전망한다.","note":"이 성취기준은 현대 사회가 내연기관뿐 아니라 다양한 형태의 동력 발생 장치를 이용한 수송 수단을 활용하고 있으며, 자율주행 기술로 인해 물류가 자동화되면서 수송기술의 중요성이 더욱 강조되고 있으므로 육상, 해상, 항공우주 분야의 혁신적인 수송 장치와 물류 시스템을 이해하고 이를 활용하는 방안을 종합적으로 살펴봄으로써 미래 수송 분야의 발달을 예측할 수 있도록 하는데 주안점을 둔다.","act":""},{"subj":"tech","unit":"기술적 문제해결과 혁신","code":"9기가03-13","text":"수송 수단 및 물류 체제와 관련된 문제를 이해하고 해결방안을 탐색하여 실현하고 평가한다.","note":"","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-01","text":"건설기술의 개념 및 발달과정, 건설 구조물의 종류와 특성을 이해하고, 건설 구조물의 혁신사례를 탐구함으로써 건설기술의 중요성을 인식한다.","note":"","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-02","text":"건설 구조물의 종류에 따른 계획, 설계, 시공, 유지관리 방법을 탐구하고 건설과정의 중요성을 이해하며 건설 구조물의 가치를 인식한다.","note":"","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-03","text":"사용자 요구 및 주어진 환경과 조건을 충족하는 지속가능한 건설 구조물의 모형을 설계⋅제작 및 평가한다.","note":"이 성취기준은 주어진 환경과 조건에 따른 건설 구조물의 종류와 형태, 설계 및 시공 방법의 이해를 바탕으로 건설 구조물의 설계와 시공 방법을 기술적 문제 해결 과정을 통해 학습하기 위해 설정하였다.","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-04","text":"전기⋅전자 부품의 종류와 기능을 이해하고 기능에 맞는 부품을 선택하여 문제를 해결하기 위한 간단한 회로를 구성하고 제작 및 평가한다.","note":"이 성취기준은 제어 및 자동화를 위해서는 전기⋅전자 부품을 이용한 회로 구성이 필수적인 요소이므로 주어진 문제를 해결할 수 있는 반도체를 포함한 전기⋅전자 부품들을 선택하고 이들의 회로 구성을 통해 액추에이터를 제어할 수 있는 학습이 되도록 하는 데 초점을 둔다.","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-05","text":"정보통신과 인공지능 기술의 활용 사례를 탐구하고, 정보통신과 인공지능 기술이 우리 삶에 미치는 영향을 다양한 관점에서 평가한다.","note":"이 성취기준은 현대 사회에서 정보통신 기술이 다른 기술 영역과 융합하여 기술적 문제 해결 능력을 기를 기회를 제공하기 때문에 설정한 것이다. 또한, 인공지능 기술 발달에 따른 사회 문화적 영향을 이해하고, 이와 관련된 윤리적인 이슈를 다양한 관점에서 바라볼 수 있도록 하는 데 초점을 둔다.","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-06","text":"정보통신과 인공지능 기술 관련 문제를 이해하고 해결 방안을 탐색, 실현, 평가함으로써 긍정적인 문제 해결 태도를 갖는다.","note":"이 성취기준은 빅데이터, 사물인터넷, 인공지능 기술을 비롯한 정보통신 관련 프로젝트 활동을 기반으로 관련 분야의 문제를 탐색하고 이를 해결할 수 있는 최적의 방안을 도출하며, 제품을 제작 및 평가, 피드백 하는 과정을 통해 정보통신과 인공지능 기술을 활용하는 역량을 키우는 데 초점을 둔다.","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-07","text":"기계의 구성 요소 및 동력 전달 장치의 종류와 특징을 이해하고, 작동 원리에 맞는 기계요소를 선택하여 평가한다.","note":"이 성취기준은 기계요소와 동력 전달 장치가 다양한 영역의 기술에 기초가 되므로 기계요소와 동력 전달장치의 종류와 특징을 이해하도록 설정하였다. 특히 다양한 체험활동을 통해 기계요소 및 동력 전달 장치의 종류와 특징을 이해하고, 자동화 및 로봇 등에 활용되는 기계요소와 동력 전달 장치를 바르게 선택하여 활용할 수 있는 역량을 신장할 수 있는 학습이 이루어지도록 한다.","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-08","text":"다양한 기계요소와 동력 전달 방법을 활용하여 주어진 문제를 해결할 수 있는 운동 물체를 안전하게 제작하고 평가한다.","note":"","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-09","text":"로봇에 활용되고 있는 제어 및 자동화 기술 등을 탐구하여 간단한 로봇을 제작하고 평가함으로써 창조에 대한 자신감을 갖는다.","note":"이 성취기준은 우리 생활 주변에는 다양한 형태의 로봇이 있으며, 로봇은 인간의 삶을 보다 편리하게 영위할 수 있도록 도와주므로 학습자가 기술적 체험을 통해 로봇에 대한 이해가 필요하기 때문에 설정하였다. 다양한 전기⋅전자 부품, 기계요소와 동력전달 장치 등을 활용하여 제한된 조건을 해결할 수 있는 간단한 로봇(자동화 장치)을 설계, 제작, 평가할 수 있는 문제 해결 기반 프로젝트 학습이 이루어지도록 한다.","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-10","text":"인간의 건강과 생명 연장을 위해 의료 분야에서 활용되는 생명기술 사례를 조사하고, 생명기술이 개인과 사회에 미친 영향을 평가한다.","note":"이 성취기준은 생명기술이 인간의 건강과 생명 연장을 위해 의공학의 발전과 신약 개발에 힘써왔다는 것에 대한 이해를 바탕으로 생명기술과 생명 윤리의 중요성을 인식할 수 있도록 설정한 것이다. 여기서는 생명기술의 발달과 생명기술 사례를 다양한 관점에서 탐구하며 그 영향에 대한 평가가 이루어질 수 있도록 한다.","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-11","text":"생명기술을 이해하며, 이와 관련된 문제의 해결 방안을 탐색, 실현, 평가하고, 생명 존중 및 윤리적 태도를 갖는다.","note":"","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-12","text":"기술적 문제에 대한 도전적 태도로 다양한 분야에 활용되고 있는 융합 기술의 사례를 탐구하고 미래의 기술 변화를 전망한다.","note":"","act":""},{"subj":"tech","unit":"지속가능한 기술과 융합","code":"9기가04-13","text":"긍정적이고 공감하는 문제 해결 태도를 바탕으로 지속가능한 발전과 혁신을 위해 융합 기술 문제를 해결하고 과정과 결과를 평가한다.","note":"이 성취기준은 우리 생활에 실제 이용되고 있는 기술 대부분은 다양한 지식이 융합되어 이용되며, 기술의 발전이 가속화됨에 따라 기술의 융합도 더욱 가속화되고 있음을 이해하고, 융합적 사고와 사용자 중심의 공감 및 긍정적 문제 해결 태도를 바탕으로 융합 프로젝트를 수행하도록 한다.","act":""}];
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
