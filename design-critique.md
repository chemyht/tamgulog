# 탐구로그 Stitch 1·2차 초안 비판적 개선 리포트 (`design-critique.md`)

> 본 문서는 1차 Stitch 초안(`stitch__(1).zip`)과 2차 Stitch 다크모드 추가분(`stitch__(2).zip` — `dark_mode_palette/code.html`, `_5/code.html`)을 **Impeccable** 및 **Taste Skill** 기준으로 비판적 감사한 결과와, "AI 디자인 빼기" 및 다크 모드 재설계를 [AGENTS.md](file:///c:/Github/tamgulog/AGENTS.md)·[design.md](file:///c:/Github/tamgulog/design.md)·[index.html](file:///c:/Github/tamgulog/index.html)에 반영한 근거를 정리한다.

---

## 1. Stitch 2차 다크모드(`dark_mode_palette` · `_5`) 비판적 진단

Stitch가 새로 생성한 `dark_mode_palette/code.html`과 `_5/code.html`(교사 다크모드 대시보드)을 검토한 결과, 다음과 같은 치명적 결함과 AI 디자인 클리셰가 발견되었다.

### 1.1 다크 모드 색상·대비 결함 (Dark Mode Failures)
1. **파스텔 3색 + 무채도 숯검정("AI 다크모드" 전형):**
   - `#0C0F0E` / `#111414` / `#191C1C` / `#1D2020` / `#272B2A`로 채도가 거의 없는 5단계 숯검정 상자를 겹쳐 놓고, 그 위에 파스텔 민트(`#93D2CC`) · 파스텔 피치(`#FDB698`) · 파스텔 핑크(`#FFB4AB`)를 동시에 올려 시선이 분산된다.
   - 이는 [AGENTS.md](file:///c:/Github/tamgulog/AGENTS.md)의 "진한 파랑 1색 + 경고·강조 1색 + 회색 3단계 이내" 원칙과 Taste Skill의 "Max 1 Accent" 규칙에 정면으로 위배된다.
2. **WCAG AA 대비 미달 배지:**
   - `_5/code.html`의 `3단계 심화` 배지(`#96D5CF` on `#1B5E5A`, 대비 약 `4.1:1`)와 `신고 1건` 배지(`#FFB99C` on `#7B4730`, 대비 약 `4.3:1`)는 `12px` 작은 글자에서 WCAG AA(`4.5:1`) 기준을 통과하지 못한다.
3. **반투명 행 선택(`bg-dark-secondary-container/50`) 및 클래스 의존 버그:**
   - `darkMode: 'class'` 설정이면서 `_5/code.html`의 `<html>` 태그에 `class="dark"`가 빠져 있어 실제로 열면 라이트 모드로 렌더링되는 결함이 있고, 나머지 5개 화면(`3`, `_1`, `_2`, `_3`, `_4`, `ai`)에는 `dark:` 클래스조차 없다.

### 1.2 2차 개정 다크 모드 해결안 (`#13161B` 슬레이트 그라파이트 + `#2459B8` 코발트)
- **바탕·면 계층:** 순흑(`#000000`)이나 푸른빛이 과한 네이비 SaaS(`#111622`) 대신 눈부심이 적은 저채도 그라파이트(`--bg: #13161B`, `--surface: #191D24`, `--surface-subtle: #212630`)로 분리했다.
- **버튼·강조:** 형광 하늘색(`#8AB4F8`)이나 파스텔 민트(`#93D2CC`) 채움 버튼 대신, 어두운 화면에서 단단히 중심을 잡아 주는 **딥 코발트 버튼(`#2459B8` + `#FFFFFF`, 대비 `6.57:1`)**을 쓰고, 텍스트 링크·선에는 채도를 낮춘 파랑(`#7BA8EA`, 대비 `6.95:1`)만 쓴다.
- **경고·강조:** 형광 노랑(`#F5C451`) 대신 차분한 황토·앰버(`#D9AE5A` on `#231F16`, 대비 `7.94:1`)를 사용하고, 포커스 링은 노란색 대신 `--accent` 파랑 2px 선으로 통일했다.

---

## 2. "AI 디자인 빼기" 2차 감사 및 반영 내역

1차 프로토타입(`index.html`)과 Stitch `_5/code.html`에 남아 있던 AI 생성물 특유의 패턴을 아래처럼 제거했다.

| AI 디자인 흔적 (Before) | 문제 진단 (Impeccable · Taste Skill) | 개선 결과 (After) |
|---|---|---|
| 교사 화면 3열 KPI 카드 + 장식 진행 막대 | 대시보드마다 기계적으로 들어가는 Triadic KPI 카드 템플릿 | **단일 통합 지표 바(`.stats-strip`)** 내부를 세로선 1px로 3등분해 간결하게 배치 |
| 학급 표 19개 행마다 `제출` 파란 알약 배지 | 모든 정상 행에 동일한 알약 배지를 도배해 실제 주의 대상이 묻힘 | 정상 제출 행의 `제출` 배지 제거. **`미제출`과 `신고` 예외 상태만 배지로 표시** |
| 학생 화면 4단계 탭 + `<progress>` + `1 / 4 · 관찰` 중복 | 같은 진행 정보를 세 가지 UI로 중복 출력해 시선 분산 | 상단 4단계 탭(완료 시 SVG 체크)과 하단 요약 줄만 남기고 `<progress>`·반복 제목 제거 |
| 상단 탭 활성 시 배경 틴트 + 하단 inset 그림자 이중 장식 | 과한 상태 꾸밈으로 편집 도구다운 절제미 저하 | 데스크톱 상단 탭은 **바닥 `2px solid var(--accent)` 밑줄**만 남김 |
| Stitch의 4폰트(`Crimson Pro`, `Lato`, `Source Code Pro`, `Material Symbols`), `cdn.tailwindcss.com`, `min-h-[1024px]`, 엠대시(`—`) | 한글 웹앱과 무관한 영문 폰트 스택·비고정 CDN·고정 뷰포트·AI 특유 구두점 | `Noto Sans KR` 단일 폰트, 순수 CSS 변수, `min-height: 100dvh`, `·` 연결 통일 |
| 규칙 힌트가 코드 내 하드코딩 4개 문장에만 의존 | [data/question-pairs](file:///c:/Github/tamgulog/data/question-pairs/science.md)의 교과별 실제 예시 미반영 | `science.md`·`social.md`·`tech.md`의 핵심 힌트 규칙을 `pickHint()`에 동기화 |

---

## 3. `AGENTS.md` 개정 사유 요약

사용자 위임에 따라 [AGENTS.md](file:///c:/Github/tamgulog/AGENTS.md)의 충돌·모호 지점을 현실적 설계 기준으로 수정했다.
- **라이트/다크 색 규율 구체화:** 라이트 모드의 종이 바탕(`#F7F8FA`) + 순백 시트(`#FFFFFF`) 분리와 다크 모드의 저채도 그라파이트(`#13161B`/`#191D24`) + 채도 낮춘 파랑(`#7BA8EA`·`#2459B8`) 규정을 명시하고, 시연용 `자동/밝게/어둡게` 모드 전환을 허용했다.
- **AI 디자인 금지 항목 추가:** Card-ception, 제목 위 장식 배지, 3열 KPI 박스 남발, 반복 알약 배지 도배, 엠대시(`—`) 금지를 명확히 추가했고, 포커스 링을 노란색에서 포인트 파랑 `2px`로 교정했다.
- **`data/` 폴더 연계 기준 명시:** 교사 작성 `data/question-pairs/*.md`를 규칙 기반 힌트의 원본으로 삼되 `index.html` 단독(`file://`) 실행 시 CORS 오류가 없도록 내장 동기화함을 명시했다.
