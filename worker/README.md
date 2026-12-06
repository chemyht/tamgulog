# 공개 링크(GitHub Pages)에서 AI 코치 쓰기 — Cloudflare Worker

GitHub에 올린 `index.html`에는 API 키를 넣을 수 없다(저장소가 공개되면 키가 새고, OpenAI가 키를 막는다). 대신 키를 넣은 작은 중계 서버(Worker)를 하나 두고, `index.html`은 그 주소만 부른다. 키는 Cloudflare에만 있다.

## 1. 한 번만 하는 설정 (약 15분)
1. 이 폴더에서 `node worker/build.mjs`를 실행하면 `worker/dist/worker.js`가 만들어진다. 질문쌍(`data/question-pairs`)이 안에 들어 있으므로, 질문쌍을 고치면 다시 실행해 새로 붙여 넣는다.
2. cloudflare.com에서 무료 계정을 만든다.
3. 대시보드의 Workers & Pages에서 Worker를 새로 만든다(이름 예: tamgulog-coach``). 처음 만들 때 나오는 기본 코드는 지우고, `worker/dist/worker.js` 내용 전체를 붙여 넣어 배포한다.
4. 그 Worker의 Settings > Variables and Secrets에서 아래를 추가한다.
   - `OPENAI_API_KEY` — 종류는 **Secret**(암호화). 키를 여기에만 붙여 넣는다. 채팅·메신저에 보내지 않는다.
   - `ALLOWED_ORIGIN` — GitHub Pages 주소의 앞부분만. 예: `https://계정이름.github.io` (경로 `/tamgulog`는 빼고, 끝에 `/`도 없이)
   - `OPENAI_MODEL` — 본인 계정에서 쓸 수 있는 모델 이름(선택, 기본 `gpt-5.4-mini`)
5. Worker 주소(`https://tamgulog-coach.내계정.workers.dev`)를 복사해 `index.html`의 `const COACH_API_URL = '';` 안에 붙여 넣고 GitHub에 올린다.
6. 공개 링크를 열어 코치 카드 아래에 "AI 코치가 연결되어 있어요"가 나오는지 본다.

(Cloudflare 화면의 메뉴 이름은 바뀔 수 있다. 위 단계가 다르게 보이면 Cloudflare 문서의 Workers 시작 안내를 따른다. [확인 필요])

## 2. 꼭 걸어 둘 것: OpenAI 사용 한도
Worker 주소는 공개 링크 속에 들어 있어서 누구나 알아낼 수 있다. `ALLOWED_ORIGIN`과 IP별 호출 제한(분당 20회)은 막는 장치일 뿐 완전하지 않다(브라우저 밖에서 부르는 것은 막지 못한다). 그래서 OpenAI 쪽에서 이 키의 프로젝트에 월 사용 한도를 낮게(예: 5달러) 걸어 둔다. 키는 발표 전용으로 새로 만들고, 발표가 끝나면 키를 삭제하거나 Worker를 지운다.

## 3. 개인정보
공개 링크로 학생이 쓴 기록이 Cloudflare를 거쳐 OpenAI로 전송된다. 이번 시연에는 예시 데이터만 쓰고, 실제 학생에게 쓰게 할 때는 학교 승인·동의 절차(국외 이전 안내 포함)를 먼저 거친다. Worker는 학생이 쓴 글을 저장하지 않고 교과·모드·예시 번호만 로그에 남긴다.

## 4. 점검
- 공개 링크에서 4칸 입력 → 힌트 2회 → 이야기하기 → 제출.
- Worker 주소를 틀리게 두거나 Worker를 멈추면 규칙 기반 힌트로 자동 전환되어야 한다.
- 힌트 3번째 이상, 이야기하기 7번째는 서버가 거절한다.
