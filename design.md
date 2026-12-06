# 탐구로그 (TamguLog) 디자인 시스템 및 UI 명세서 (`design.md`)

> 본 문서는 Stitch 1·2차 초안(`tamgulog_design_system.md`, `dark_mode_palette`, `_5` 다크모드 대시보드 등)을 **Impeccable**(`critique` · `audit` · `polish` · `extract`)과 **Taste Skill**(`design-taste-frontend` Pre-Code Brief · 3 Dials · Anti-Slop Gate) 관점에서 전면 재정비하고, [AGENTS.md](file:///c:/Github/tamgulog/AGENTS.md) 및 [prd.md](file:///c:/Github/tamgulog/prd.md)와 정합성을 맞춘 **최종 디자인 명세서(2차 개선본)**다.

---

## 1. Pre-Code Brief & Design Dials (디자인 방향 정의)

### 1.1 제품 맥락과 모드 (Product Mode & POV)
- **서비스 성격:** 중·고등학생이 매 수업 3분 안에 탐구 과정(`관찰` · `질문` · `근거·생각` · `다음 계획`)을 기록하고, 교사가 학급 기록(25명 내외)을 빠르게 검토·피드백하며 차시별 질문 성장을 확인하는 **실무형 교무·학습 워크스페이스**.
- **목표 모드 (Impeccable Mode):** **Operate + Read** 하이브리드
  - 학생 화면(`#student`): 불필요한 진행 막대나 장식 없이 4단계에만 집중하는 **단정한 연구 노트(Quiet Notebook)**
  - 교사 화면(`#teacher`) 및 타임라인(`#timeline`): KPI 박스·배지 도배를 걷어내고 학생 문장과 전·후 변화가 바로 읽히는 **편집형 검토 표(Editorial Review Desk)**
- **구현 범위 구분:**
  - **[프로토타입 — `index.html` 단일 파일]:** `#student`(학생 기록), `#teacher`(교사 학급 보기), `#timeline`(내 타임라인) **핵심 3화면**만 구현한다. [data/question-pairs](file:///c:/Github/tamgulog/data/question-pairs/science.md)의 교사 작성 질문 예시 쌍을 규칙 기반 힌트 로직에 내장 동기화해 서버·CORS 없이 동작한다.
  - **[MVP 확장 참고 — 향후 구현]:** Stitch 초안의 확장 화면(`생기부 기초 자료`, `질문 루브릭·템플릿`, `AI 코치 관리`)은 본 명세서의 토큰·레이아웃 규격을 승계하되 프로토타입에는 넣지 않는다.

### 1.2 Taste Skill 3대 다이얼 설정 (Calibrated Dials)
| 다이얼 | 설정값 | 설정 근거 |
|---|---|---|
| `DESIGN_VARIANCE` | **3 / 10** (정돈된 비대칭 2단) | 학생 3분 루틴과 교사 25명 검토는 예측 가능한 2단 구조(`8:4`, `7:5`)가 최적이다. |
| `MOTION_INTENSITY` | **2 / 10** (절제된 상태 전환) | `120ms ease-out` 색상·테두리 전환만 허용하고 등장·바운스·블러·글로우 효과를 배제한다. |
| `VISUAL_DENSITY` | **4 / 10** (실무-여백 균형) | 3단 KPI 카드나 반복 알약 배지를 없애고 표와 입력창 자체의 호흡을 넓힌다. |

---

## 2. 디자인 토큰 및 다크 모드 재설계 (AI 디자인 빼기)

> **2차 개선 핵심:** Stitch `dark_mode_palette`의 순흑/무채도 숯검정(`#0C0F0E`/`#111414`) + 파스텔 3색 조합(`#93D2CC` 민트 · `#FDB698` 피치 · `#FFB4AB` 핑크)과, 기존 다크 모드의 형광 하늘색 버튼(`#8AB4F8`)·노란 포커스 링(`#E0A82E`)을 모두 걷어냈다. **낮은 채도의 슬레이트 그라파이트 바탕 위에 묵직한 코발트 버튼과 저눈부심 텍스트를 얹은 실무형 다크 모드**로 재정의한다.

### 2.1 컬러 시스템 (Single Accent + 1 Semantic Amber + Max 3 Neutrals)

| CSS 변수 | 역할 | Light Mode | Dark Mode | WCAG 대비 (검증값) |
|---|---|---|---|---|
| `--bg` | 페이지 바탕 | `#F7F8FA` (옅은 종이색) | `#13161B` (저채도 그라파이트) | 기본 캔버스 |
| `--surface` | 작업 시트·카드·헤더·표 면 | `#FFFFFF` (순백 시트) | `#191D24` (+3.5% 명도 분리) | 1px `--border`로 구획 |
| `--ink` | 기본 본문·제목 글자 | `#1A1D24` | `#E6EAF0` (저눈부심 오프화이트) | Light `16.87:1` / Dark `14.00:1` |
| `--surface-subtle` | **뉴트럴 1:** 입력창·표 헤더·비교 면 | `#F0F3F7` | `#212630` | 미세 쿨 슬레이트 |
| `--border` | **뉴트럴 2:** 1px 테두리·구분선 | `#D6DDE7` | `#2C323F` | 저대비 헤어라인 |
| `--ink-muted` | **뉴트럴 3:** 보조 설명·메타·미제출 | `#525C6E` | `#9AA3B2` | Light `6.74:1` / Dark `6.64:1` |
| `--accent` | **포인트 텍스트·선:** 링크·활성 탭 밑줄·타임라인 | `#174EA6` | `#7BA8EA` (채도 낮춘 파랑) | Light `7.85:1` / Dark `6.95:1` |
| `--accent-btn` | **포인트 채움 버튼:** 제출·다음·선택 칩 | `#174EA6` | `#2459B8` (묵직한 코발트) | 파스텔 스티커 느낌 제거 |
| `--accent-btn-hover` | 포인트 버튼 호버 | `#123D84` | `#2E67CC` | 동일 색상군 명도 조절 |
| `--accent-btn-ink` | 포인트 버튼 위 글자 | `#FFFFFF` | `#FFFFFF` | Light `7.85:1` / Dark `6.57:1` |
| `--accent-tint` | 선택 행·안내 배지 배경 | `#EEF4FC` | `#1E2838` | 저채도 파랑 워시 |
| `--accent-tint-ink` | `--accent-tint` 위 강조 글자 | `#174EA6` | `#9AC0F5` | Light `7.09:1` / Dark `7.93:1` |
| `--warn-ink` | **경고·강조 1:** 신고 배지·힌트 제목 | `#7A4200` | `#D9AE5A` (차분한 황토) | Light `7.41:1` / Dark `7.94:1` |
| `--warn-border` | AI 힌트 좌측 띠·신고 구분선 | `#C98A1D` | `#B8862D` | 눈부심 없는 황동 톤 |
| `--warn-bg` | AI 힌트 박스·신고 배지·`<mark>` | `#FBF5E8` | `#231F16` | 따뜻한 어두운 종이 틴트 |

> **테마 전환 원칙:** 기본값은 OS `prefers-color-scheme`를 따르며(`auto`), 사업계획서 시연 및 화면 캡처를 위해 상단 바 우측에 `자동 / 밝게 / 어둡게` 전환 버튼(`min-height: 44px`, `:root[data-theme="light"|"dark"]`)을 제공한다.

---

### 2.2 타이포그래피 시스템 (Single Font, >= 13px Floor)

- **폰트:** `'Noto Sans KR', system-ui, sans-serif` (`400`, `500`, `700` 웨이트만 로드). Stitch의 `Crimson Pro`, `Lato`, `Source Code Pro`, `Material Symbols Outlined`는 모두 제거한다.
- **크기 하한선:** **`13px` 미만 사용 금지** (`AGENTS.md`). 입력(`input`/`textarea`/`select`)과 기본 버튼은 **`16px`**으로 고정한다.
- **숫자 정렬:** 타이머·제출 수·중앙값·힌트 횟수·번호는 `font-variant-numeric: tabular-nums;`를 적용하고 표 수치 열은 우측 정렬한다.

| 역할 | 크기 | 굵기 | 행간 | 용도 |
|---|---|---|---|---|
| 페이지 제목(`h1`) | `clamp(24px, 2.4vw, 30px)` | `700` | `1.25` | 각 화면 최상단 제목 (`text-wrap: balance`) |
| 섹션·질문 제목 | `18px` ~ `20px` | `700` | `1.35` | 시트 제목, 보조 카드 제목, 타임라인 질문 |
| 본문·입력 | `16px` | `400` | `1.55` | 본문, `<textarea>`, `<input>`, `<select>`, 기본 버튼 |
| 보조·표·메타 | `14px` | `400` / `500` | `1.50` | 안내 문구, 표 본문, 타임라인 `<dl>`, 상단 안내 줄 |
| 배지·열 헤더 | `13px` | `500` / `700` | `1.40` | 상태 배지, 표 `<th>`, 모바일 카드 라벨 (**하한선**) |
| 타이머 숫자 | `34px` | `700` | `1.10` | 3분 기록 카운트다운 (`tabular-nums`) |

---

### 2.3 "AI 디자인 빼기" 구조 규율 (Anti-Slop Structural Rules)

1. **Triadic KPI 박스 제거 → 단일 통합 지표 띠(Unified Metric Strip):**
   - 교사 화면 상단의 '동일 크기 3단 카드 + 장식 진행 막대'를 폐기하고, `1px solid var(--border)`로 둘러싼 **단일 수평 지표 바** 내부를 세로선(`border-left`)으로 3등분해 텍스트와 수치만 정갈하게 보여 준다.
2. **반복 알약 배지(Pill Spam) 제거:**
   - 교사 학급 표에서 19개 제출 행마다 반복되던 파란 `제출` 배지를 없앤다. 제출된 행은 질문 문장만 깔끔히 보여 주고, **예외 상태(`미제출`, `신고`)만 배지로 구분**해 시선이 진짜 필요한 곳에 모이게 한다.
   - 타임라인과 상단 차트에서도 `스스로 작성`은 회색 알약 대신 일반 보조 문구(`14px` `--ink-muted`)로 표기하고, `AI 힌트 N회`만 앰버 배지로 구분한다.
3. **중복 진행 표시 제거 (`#student`):**
   - 상단 4단계 탭(`1. 관찰`..`4. 다음 계획`)과 하단 4항목 요약 줄이 이미 진행 상태를 보여 주므로, 중복된 `<progress>` 막대와 `1 / 4 · 관찰` 반복 제목을 제거한다.
4. **Card-ception(카드 중첩) 및 장식 요소 전면 금지:**
   - 카드 안에 둥근 테두리 카드를 또 넣지 않고 `border-top: 1px solid var(--border)` 또는 테두리 없는 `--surface-subtle` 면으로 평탄하게 나눈다.
   - 포커스 링은 이질적인 노란 테두리 대신 `outline: 2px solid var(--accent); outline-offset: 2px;`로 통일한다.
   - 엠대시(`—`), 이모지, 그라데이션, 글로우, `blur`, `box-shadow` 남용, 제목 위 `[배지][코드]` 줄을 금지한다.

---

### 2.4 CSS Custom Properties 레퍼런스 코드

```css
:root {
  color-scheme: light dark;

  --bg: #f7f8fa;
  --surface: #ffffff;
  --ink: #1a1d24;

  --surface-subtle: #f0f3f7;
  --border: #d6dde7;
  --ink-muted: #525c6e;

  --accent: #174ea6;
  --accent-btn: #174ea6;
  --accent-btn-hover: #123d84;
  --accent-btn-ink: #ffffff;
  --accent-tint: #eef4fc;
  --accent-tint-ink: #174ea6;

  --warn-ink: #7a4200;
  --warn-border: #c98a1d;
  --warn-bg: #fbf5e8;

  --radius-md: 6px;
  --radius-lg: 8px;
  --header-h: 64px;
  --max-w: 1200px;
  --t-fast: 120ms ease-out;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #13161b;
    --surface: #191d24;
    --ink: #e6eaf0;

    --surface-subtle: #212630;
    --border: #2c323f;
    --ink-muted: #9aa3b2;

    --accent: #7ba8ea;
    --accent-btn: #2459b8;
    --accent-btn-hover: #2e67cc;
    --accent-btn-ink: #ffffff;
    --accent-tint: #1e2838;
    --accent-tint-ink: #9ac0f5;

    --warn-ink: #d9ae5a;
    --warn-border: #b8862d;
    --warn-bg: #231f16;
  }
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --bg: #13161b;
  --surface: #191d24;
  --ink: #e6eaf0;
  --surface-subtle: #212630;
  --border: #2c323f;
  --ink-muted: #9aa3b2;
  --accent: #7ba8ea;
  --accent-btn: #2459b8;
  --accent-btn-hover: #2e67cc;
  --accent-btn-ink: #ffffff;
  --accent-tint: #1e2838;
  --accent-tint-ink: #9ac0f5;
  --warn-ink: #d9ae5a;
  --warn-border: #b8862d;
  --warn-bg: #231f16;
}
```

---

## 3. 공통 셸 및 핵심 3화면 규격

### 3.1 상단 고정 내비게이션 (`64px`)
- **좌측:** 브랜드명 `탐구로그` (`20px`, `700`) + 최소 선형 책 아이콘(`18px` SVG).
- **중앙:** 3개 해시 링크(`학생 기록`, `교사 학급 보기`, `내 타임라인`). 데스크톱에서는 헤더 바닥에 맞닿는 `border-bottom: 2px solid var(--accent)`로 현재 화면을 표시한다(배경 박스+그림자 이중 장식 제거).
- **우측:** 시연용 화면 모드 전환 버튼(`화면: 자동` / `밝게` / `어둡게`, `min-height: 44px`, `14px`).
- **모바일(`<= 600px`):** 브랜드+테마 버튼이 상단 줄, 3개 탭이 하단 균등 3열(`repeat(3, minmax(0, 1fr))`)로 배치되어 `360px`에서도 가로 스크롤이 없다.

### 3.2 `#student` — 학생 3분 탐구 기록
- **8:4 분할:** 좌측 작성 시트 + 우측 타이머·AI 질문 코치.
- **작성 시트:** 상단 4단계 탭(`1. 관찰`, `2. 질문`, `3. 근거·생각`, `4. 다음 계획` — 입력된 항목은 `14px` SVG 체크 표시) → 안내 문구 + `직접 작성` → `<textarea>`(`16px`, `min-height: 164px`) → 하단 `내 기록 요약` 평탄 리스트 → `이전` / `다음` / `기록 제출`.
- **AI 질문 코치:** [data/question-pairs](file:///c:/Github/tamgulog/data/question-pairs/science.md)의 교과별 예시 패턴(`sci-01~08`, `soc-01~08`, `tech-01~08`)을 규칙 기반으로 매칭해 질문형 힌트 1개와 근거 기준을 제시한다. 4항목 모두 입력해야 활성화되며 최대 2회 제한, `고쳐 쓸게요` / `도움 안 됨 / 이상함` 신고, 힌트 전 원본(`before`) 저장을 유지한다.

### 3.3 `#teacher` — 교사 학급 기록 보기
- **통합 지표 바(`.stats-strip`):** 3개의 분리된 카드 대신 `1px solid var(--border)` 단일 박스 내부를 3열로 분할해 `기록 제출`, `기록 시간 중앙값`, `AI 힌트 · 신고`를 표시한다.
- **필터·검색:** `전체` / `피드백 대기` / `신고` / `미제출` 버튼(`min-height: 44px`) + 검색창(`16px`).
- **7:5 표·상세:** 표에서는 불필요한 `제출` 알약 배지를 제거하고 `미제출`과 `신고`만 배지로 띄운다. `<= 600px`에서는 `thead`를 숨기고 세로 카드형 행으로 전환한다. 우측 상세 패널은 힌트 전·후 비교(`--surface-subtle`), `관찰·근거·다음 계획` 요약, 교사 피드백 저장을 제공한다.

### 3.4 `#timeline` — 내 탐구 타임라인
- **질문 단계 변화 차트:** 4차시 3단 막대 그래프. `스스로 작성`은 일반 텍스트로, `힌트 N회`만 앰버 배지로 표기한다.
- **8:4 타임라인·루브릭:** 시간순 기록 목록(`3단계` 노드는 `--accent` 채움, 1~2단계는 빈 원)과 우측 `질문이 자라는 과정` 3단계 루브릭 기준표를 배치한다.
