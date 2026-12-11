// 탐구로그 AI 코치 핵심 로직. 노트북 프록시(server.js)와 Cloudflare Worker가 함께 쓴다.
// 파일·process 같은 Node 전용 기능을 쓰지 않는다. Worker 빌드 때 export 키워드를 지우고 한 파일로 합친다.

export const SUBJ = { '과학': 'sci', '사회': 'soc', '기술': 'tech' };
export const ITEM = { '관찰': 'obs', '질문': 'q', '근거': 'ev', '다음 계획': 'nx' };
export const KEYS = ['obs', 'q', 'ev', 'nx'];
export const LABEL = { obs: '관찰', q: '질문', ev: '근거·생각', nx: '다음 계획' };

/* ---------- 질문쌍 md 읽기 (files: 파일 내용 문자열 배열) ---------- */
export function parseExamples(files) {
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
export function parseCurriculum(files) {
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
export const mask = s => MASK_RE.reduce((t, [re, to]) => t.replace(re, to), String(s || '')).slice(0, 500);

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

export function check(raw, examples, mode) {
  const t = clean(raw, mode === 'chat' ? 450 : 320);
  if (!t) return { ok: false, reason: 'empty' };
  for (const e of examples) {
    if (e.better && containment(t, e.better) >= 0.6) return { ok: false, reason: 'leak:' + e.id };
  }
  return { ok: true, text: t };
}

/* ---------- 호출 제한 (식별자별 분당) ---------- */
export function makeLimiter(perMin) {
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
export function createCoach(cfg, examples, hooks = {}, curriculum = []) {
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
