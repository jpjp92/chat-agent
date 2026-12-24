# 모션 UX 정비 · 추천 문구 재구성

> 작성일: 2026-10-05 · 상태: 계획 — 추천 칩(§4) 구현(10-05), Thinking Orb(§3-1) 구현(10-09), 모션 0단계·나머지 1단계 미구현 · **11-21 재검토(§7·§7-1·§7-2 외부 검토 보완) — 1차 범위·구현 규칙 확정 — 기획 종료 · **M0·M1·M2 완료(§7-3~§7-5)**, M3 대기**
> 출발점: Codex 기획안 `reference/past/reviews/모션그래픽참고.md`(로컬 전용·gitignore) — 코드와 대조해 **채택/보류/기각**을 가렸다
> 원칙: 새 모션 시스템보다 **이미 넣었는데 안 도는 것**부터. 1차는 CSS 만, 메인 번들에 Framer 추가 없음

---

## 1. 코드가 보여준 출발점

| 사실 | 근거 | 의미 |
|---|---|---|
| 🔴 `animate-in` · `fade-in` · `slide-in-from-*` **49곳이 무효** | `tailwind.config.js` `plugins: []` — `tailwindcss-animate` 미설치. [globals.css:176](../../../app/globals.css) 에 이미 기록(그때 Dialog 하나만 고침) | 메시지 등장, 차트·약·화학 카드, 토스트, 사이드바, 출처 칩 등장이 전부 정지. "화면이 정적"의 주원인 |
| 배경 오브 **이미 있음** | [App.tsx:280-286](../../../App.tsx) — 4개, 20s, blur 80px, opacity **0.25~0.45**, reduced-motion 대응 | Codex P5 "오브 추가"는 불필요. 오히려 권장치(5~10%)보다 진함 |
| 생성 중 표시 = 점 3개 bounce | [ChatMessage.tsx:893](../../../components/ChatMessage.tsx) | 교체 대상 |
| 서버 SSE 는 `text` · `sources` · `done` 뿐 | 10-05 실측 스트림 ([DEV_261005](../../logs/2026/10/DEV_261005.md)) | "검색 중 → 분석 중" 단계 UI 는 **서버 작업**이 먼저 |
| 완료 후 액션 = 음성 듣기 · 복사 | ChatMessage | Codex 의 다시 생성·좋아요·공유는 존재하지 않는 기능 |
| 추천 칩은 데스크톱 전용 | [SuggestChips.tsx:44](../../../components/SuggestChips.tsx) `hidden sm:grid` — **의도된 설계**(사용자 확인 10-05). 단 위 주석은 "모바일 가로 스크롤"로 남아 있어 코드와 불일치 | 칩 모션·문구는 데스크톱 기준. 주석만 고친다 |
| Framer Motion 사용처 = Drug · Bio 렌더러 2곳 | import 검색 | lazy 렌더러 안에만 있다. 메시지·입력창에 쓰면 메인 번들로 올라온다 |

## 2. Codex 기획안 판정

| 항목 | 판정 | 이유 |
|---|---|---|
| 원칙(Subtle·Functional·reduced-motion·문자 단위 애니 금지) | ✅ 채택 | 그대로 |
| 메시지 등장 fade-up, **새 메시지만** | ✅ 채택 + 보강 | 0단계로 클래스를 살리면 대화 전환·기록 로드 때 수십 개가 동시에 뜬다 → "방금 추가됨" 판정이 필요(§3-0) |
| 입력창 focus glow | ✅ 채택 | 저비용 |
| 추천 칩 stagger + hover/tap | ✅ 채택 | 칩 재구성(§4)과 함께 |
| Thinking: 점 3개 → 펄스 1개 + 고정 문구 | ✅ 채택 | 서버 변경 없이 가능한 범위 |
| Thinking 단계형(검색 중/분석 중) | ⏸ 별도 계획 | SSE 상태 이벤트 신설이 선행 — 모션이 아니라 프로토콜 변경 |
| Hero 3단 entrance | 🟡 축소 채택 | Hero 1회 fade-up 만. 80ms 시차 연출은 체감 대비 복잡 |
| Hero 그라데이션 **무한** 애니 | ❌ 기각 | 오브가 이미 계속 움직인다. 스스로 정한 "지속 모션 최소화"와 충돌 |
| 배경 오브 추가 | ❌ 기각 | 이미 있음. 대신 **opacity 하향 검토**(§3-2) |
| Submit 시 입력창 scale 0.995 · 아이콘 이동 | ❌ 기각 | 0.5% 축소는 체감 불가, 비용만 |
| Generating 중 입력창 halo | ❌ 기각 | 생성 중 표시는 메시지 쪽 하나로 충분. 두 곳이 동시에 움직이면 시선 분산 |
| 스트리밍 커서 ▌ | ⏸ 보류 | 본문이 마크다운이라 "마지막 글자 뒤"는 표·코드블록에서 깨진다. 넣는다면 컨테이너 하단 고정 |
| 완료 후 액션(다시 생성·좋아요·공유) | ❌ 범위 밖 | 모션이 아니라 신기능 |
| 사이드바 spring · `layoutId` 인디케이터 | ⏸ 보류 | Framer 가 필요. 현재 문제 아님 |
| 모델 선택 드롭다운 transition · crossfade | 🟡 0단계에 흡수 | 드롭다운이 무효 클래스를 쓰면 0단계로 살아난다. crossfade 는 기각 |
| 렌더러별 순차 reveal(축→시리즈→범례) | ❌ 기각 | 차트 라이브러리 자체 애니와 겹친다. 0단계로 컨테이너 등장만 살리면 충분 |
| Motion 토큰 `lib/motion.ts` | 🟡 CSS 변수로 | JS 토큰은 Framer 를 쓸 때나 필요. 1차는 `--motion-fast` 등 CSS 변수 |
| Three.js·파티클·영상 배경 금지 | ✅ 동의 | 원래 계획 없음 |

## 3. 계획

### 3-0. 0단계 — 죽은 애니메이션 살리기 (우선)

1. `globals.css` 에 프로젝트가 실제로 쓰는 조합만 키프레임 정의: `animate-in` + `fade-in` / `slide-in-from-{bottom,top,left}-{2,3}` / `zoom-in-95`.
   - 플러그인 설치 대신 직접 정의 — 쓰는 클래스가 한정적이고, 의존성 1개 + 의도치 않은 클래스 활성화를 피한다. Dialog 때와 같은 방식
2. **duration 정리**: 현재 700ms 8곳 · 1000ms 1곳 — 카드 등장으로는 길다. 등장은 200~300ms 로 맞춘다(기존 클래스 수정).
3. **새 메시지만 등장**: 메시지 목록 로드(세션 전환·기록 복원) 시점 이후에 추가된 id 만 애니 클래스를 받는다. 스트리밍 중 리렌더에서 재실행되지 않는지 확인.
4. reduced-motion 일괄: `@media (prefers-reduced-motion: reduce)` 에서 이 키프레임 전부 `animation: none`.
5. **49곳 육안 확인 목록**을 만들어 하나씩 본다 — 한꺼번에 살아나므로 어색한 곳(겹침, 레이아웃 점프)이 생길 수 있다.

### 3-1. 1차 — 체감 개선 (CSS 만)

- **Thinking**: 점 3개 → 펄스 아이콘 1개 + "답변을 준비하고 있어요"(4개 언어). 첫 텍스트가 오면 사라짐
  - ✅ **10-09 구현 — Thinking Orb** (지시서 `reference/past/reviews/CHAT_AGENT_THINKING_ORBS_IMPLEMENTATION.md`(로컬 전용) 검토 후 LLM 대기만 채택). `thinking-orbs@0.3.2`(MIT, 0.x 라 정확 버전 고정) `state="working" size={20}`, 인디고 틴트. [ChatArea.tsx](../../../components/ChatArea.tsx) 점 3개 자리만 교체(높이 40px 동일 → 레이아웃 이동 없음). reduced-motion·화면 밖·숨은 탭 정지는 라이브러리 내장.
  - 고정 문구 대신 **이미 계산되지만 렌더되지 않던 `loadingStatus`**("이미지 분석 중…" 등)를 Orb 옆에 표시 — 4개 언어 문구 신설 불필요. 상태 없으면 Orb 만.
  - 🔴 덤 수정: `loadingStatus` 가 스트림 **끝까지** 남아 답변 아래에서 대기 표시가 계속 돌던 결함 → 첫 조각에서 내림([useChatStream.ts](../../../src/hooks/useChatStream.ts)).
  - ❌ STT Orb 기각: 지시서는 "녹음 → 서버 전사" 를 가정했으나 실제는 **Web Speech API**(말하는 동안 입력창에 실시간 반영) — `working`(전사 대기) 단계가 없고 녹음 패널도 없다. 마이크 버튼 빨간 pulse 로 충분.
  - 명명: 배경 장식 오브(App.tsx)와 구분해 "Thinking Orb" 로 부른다.
- **입력창**: hover 시 border 소폭 강조, focus 시 violet 계열 은은한 glow
- **추천 칩**: 등장 stagger(0/60/120/180ms, 1회), hover `translateY(-2px)` + border 강조, tap `scale(0.98)`(이미 있음)
- **Hero**: 진입 1회 fade-up(300ms)

### 3-2. 확인 항목 (결정 필요)

- 오브 opacity 0.25~0.45 → 낮출지. 다크 배경에서 실제 화면으로 비교 후 결정

### 3-3. 별도 계획으로 분리

- **SSE 상태 이벤트** (`{ status: 'searching' | 'reading' | 'composing' }`) → 단계형 Thinking UI. 라우터 의도 확정·도구 호출 시점에서 보낸다. 모션보다 서버 변경이 크다

## 4. 추천 문구 재구성

> ✅ **10-05 구현** — 확정: 오늘 날씨 · 오늘 볼 영화(상영시간) · 최신 뉴스 · 이미지 분석(칩이 파일 선택 창을 연다, `prefill.attach`). 영화는 평점 데이터가 없고(`rating`=관람등급) "추천·요즘"이 상영표 규칙에서 제외되므로 **상영시간 조회**로 바꿨다. 규칙 판정: 날씨→weather, 영화→movie_search(ko·en), 뉴스→general+검색 on. 아래 §4-3 표는 초안이다.

### 4-1. 기준

추천 칩은 **"이 앱에서 처음 해볼 만한 것"** 이다. 고르는 기준:

1. **매일 쓸 이유가 있다** — 한 번 보고 마는 데모가 아니라 내일도 물어볼 질문
2. **이 앱이 더 잘하는 것을 보여준다** — 다른 챗봇과 같은 텍스트 답이면 칩으로 쓸 가치가 낮다. 카드·차트·출처가 붙는 질문
3. **실패하지 않는다** — 위치 권한, 로그인, 파일 첨부가 필요하면 첫 경험이 막힌다
4. **책임 부담이 없다** — 의료·법률은 기능은 있되 첫 화면 추천으로는 부적절

### 4-2. 현재 칩 평가

| 칩 | 판정 | 이유 |
|---|---|---|
| 최신 AI 뉴스 | 🟡 교체 | 출처 칩은 보여주지만 관심층이 좁다. 뉴스는 "오늘 주요 뉴스"가 더 보편적 |
| 오늘 볼 영화 | ✅ 유지 | 영화 카드 + 실시간 상영 — 이 앱만의 것. 다만 "강남 CGV" 고정은 지역 편향 |
| 약 복용 확인 | ❌ 제외 | 첫 화면에서 의료 조언 유도. 약 기능은 묻는 사람이 알아서 쓴다 |
| Python 자동화 | ❌ 제외 | 어느 챗봇이나 하는 것. 이 앱의 강점(카드·검색·시각화)을 하나도 안 보여준다 |

### 4-3. 제안 (ko)

| 아이콘 | 라벨 | 샘플 | 보여주는 것 |
|---|---|---|---|
| `fa-cloud-sun` | 오늘 날씨 | 오늘 서울 날씨 어때? 우산 챙겨야 할까? | 날씨 카드 · 매일 쓸 이유 |
| `fa-film` | 오늘 볼 영화 | 요즘 상영 중인 영화 중에 평점 좋은 거 추천해줘 | 영화 카드 · 지역 고정 제거 |
| `fa-chart-line` | 차트로 보기 | 최근 10년 한국 출생아 수 변화를 차트로 보여줘 | 차트 렌더러 — 다른 챗봇과 가장 다른 지점 |
| `fa-newspaper` | 오늘의 뉴스 | 오늘 주요 뉴스 5개를 출처와 함께 요약해줘 | 검색 + 출처 칩 |

**대안 후보** (위 하나와 교체 가능):
- `fa-brands fa-youtube` **영상 요약** — "이 유튜브 영상 핵심만 요약해줘: " (칩은 입력창만 채우므로 사용자가 링크를 붙인다). 강점이 분명하지만 링크가 없으면 바로 못 보낸다(기준 3)
- `fa-diagram-project` **그림으로 설명** — "HTTPS 연결 과정을 다이어그램으로 그려줘" (다이어그램 렌더러)

> ⚠️ 샘플 문구는 확정 전에 **실제로 보내서** 카드/차트가 뜨는지 확인한다 — 의도 분류가 다른 쪽으로 가면 칩이 오히려 앱을 못나 보이게 한다. 차트 샘플은 데이터 출처가 검색되는지도 함께 본다.

### 4-4. 모바일

- 모바일 숨김은 **의도된 설계**라 유지한다. 칩 문구·모션은 데스크톱 기준
- [SuggestChips.tsx](../../../components/SuggestChips.tsx) 의 "모바일: 가로 스크롤 1줄" 주석만 실제 동작("모바일 숨김")으로 고친다

### 4-5. 다국어

라벨·샘플은 en/es/fr 도 같은 구성으로 번역한다. 날씨 샘플의 도시는 언어별로 바꾸지 않는다(서울 고정이 오히려 앱 정체성과 맞음 — 확인 필요).

## 5. 검증

- 0단계: 49곳 육안 목록 전부 확인 · 세션 전환 시 메시지 일괄 페이드 없음 · 스트리밍 중 재실행 없음
- reduced-motion: OS 설정 켜고 등장·펄스·오브 모두 정지
- 성능: 메인 번들 크기 변화 0(Framer 미추가 확인) · CLS 변화 없음 · 저사양 모바일 스크롤
- 추천 칩: 4개 샘플 실제 전송 → 의도한 카드/차트가 뜨는지 (Gemini 3.6 · GPT 각 1회) — 미확인(칩은 데스크톱 전용이라 10-09 모바일 테스트에는 해당 없음)

## 6. 순서

1. 추천 칩 문구 결정 → 구현 (작고 독립적)
2. 0단계
3. 1차
4. 오브 opacity 결정
5. (별도) SSE 상태 이벤트 계획

## 7. 재검토 (2026-11-21) — 외부 UI·Motion 개선안 대조

**출발점** — 외부 개선안 두 건(11-21, `dev` `2c4e1c0` 기준): ① 답변 상단 상태 영역에서 "분석 중 → 생성 중 → 완료(체크)" 전환 ② "UI·Motion 개선 계획"(Phase 1 기존 모션 정상화 → 2 응답 상태 전환 → 3 컴포넌트 인터랙션 → 4 회귀 검증, 공통 모션 토큰). 대부분 이 계획 §2·§3 과 겹친다 — **새 계획을 세우지 않고 이 문서를 이어서 실행**한다.

**코드 대조(11-21)**

| 개선안 주장 | 확인 |
|---|---|
| `animate-in` 등 49곳 무효 | ✅ 여전히 무효(플러그인·키프레임 없음, Dialog 만 별도 수정). 수는 줄었다 — `animate-in` 19곳, 관련 클래스 약 46개 · 10개 파일(Toast·ChatMessage·ChatInput·ChatSidebar·LoadingScreen·YoutubeEmbed·Chart·Chemical·Bio·DrugRenderer) |
| 모션 토큰은 CSS 변수 | ✅ §2 결론과 같음 |
| 새 메시지만 등장, 기록·세션 전환 때 재실행 금지 | ✅ §3-0 의 3 과 같음 |
| 상태 문구 Shimmer·Fade-in 유지 | ✅ 이미 구현(`status-shimmer`·`statusFadeIn`, [WaitingIndicator](../../../components/WaitingIndicator.tsx)) |
| 렌더러 내부 애니와 중복 금지 | ✅ §2 "순차 reveal 기각·컨테이너 등장만" 과 같음 |
| 복사 버튼 Copy → Check | 코드 블록 복사는 이미 `Copy → Copied`(2초). 없는 곳만 더한다 |

**판정**

| 항목 | 판정 | 이유 |
|---|---|---|
| Phase 1 기존 모션 정상화 | ✅ **1순위** = §3-0 | 이미 있는데 안 도는 것부터. 얹을 모션의 기준이 된다 |
| 공통 토큰(`--motion-fast` 120 · `--motion-normal` 180 · `--motion-enter` 200 · `--motion-panel` 260, ease-out `cubic-bezier(0.16,1,0.3,1)`, offset 4px) | ✅ 채택 | 값은 개선안 그대로 시작, 육안 확인에서 조정 |
| Orb → 아바타 Crossfade 180ms | ✅ 채택 | 지금은 즉시 교체 — 같은 자리라 이음매만 부드럽게 |
| 상태 문구 교체 전환(Slide Y 3px · 150ms) | ✅ 채택 | "분석 중 → 웹 검색 중" 이 딱 끊긴다 |
| 하단 액션(듣기·복사) Fade-in 180ms | ✅ 채택 | **완료 신호를 이것으로 대신한다** — ⚠️ 지금은 스트리밍 중에도 보여 조건 변경이 필요(§7-1 의 4) |
| "답변 생성 중" 문구 | ❌ 기각 | 본문 스트리밍 자체가 진행 표시 — 같은 말을 두 번 |
| 완료 체크 + 완료 문구(전 응답 또는 "작업성 높은 요청만") | ❌ 기각 | 매 답변에 쌓이는 반복 노출. "작업성" 판정 기준이 하나 더 생긴다. 주요 채팅 UI 도 쓰지 않는다. 이에 딸린 `useChatStream` 정상 완료·실패 구분도 불필요 |
| 카드 확장·축소, 사이드바·SourceBar 시트·모델 드롭다운 전환(Phase 3) | ⏸ 2차 | 0단계로 무효 클래스가 살아나면 드롭다운 등은 일부 해결된다. 남는 것만 |
| 제한적 Stagger(논문·검색 결과 30~50ms) | ⏸ 2차 | §2 의 추천 칩 stagger 와 같은 규칙으로 |
| 신규 확인 — **응답 중간 멈춤 구간** | 🔎 실측 후 | 첫 조각 뒤 차트·도해 JSON 생성·도구 호출 중 화면이 멈춰 보일 수 있다. "생성 중" 표시가 필요하다면 여기 — 몇 초 멈추는지 먼저 잰다 |

**1차 범위(확정안)**
1. **0단계(§3-0)** — 쓰는 조합만 `globals.css` 키프레임(`animate-in` + `fade-in` / `slide-in-from-{bottom,top,left,right}-*` / `zoom-in-95`) · 모션 토큰 · `prefers-reduced-motion` 일괄 해제 · 700·1000ms → 200~300ms · 새 메시지만 · 10개 파일 육안 확인 목록.
2. Orb → 아바타 Crossfade · 상태 문구 교체 전환.
3. 하단 액션 Fade-in(완료 신호).
4. 검증 — `/dev/loading-preview` 확장, 375·390·430·1280px, 라이트·다크, 4개 언어, 세션 전환·기록 로드 때 재실행 없음, 스트리밍 중 반복 없음, 오류·부분 응답 화면.

**하지 않는 것** — Orb·SSE 스트리밍·카드 레이아웃·SourceBar 44px 규격 변경, 모션 라이브러리 추가.

**참고** — DesignBookmark Motion(인터랙션 사례) · hankimui "UI·Motion 용어 48"(용어) · dimensional-drawing(치수 실측, [PLAN_UI_MEASURE_261115](PLAN_UI_MEASURE_261115.md)).

### 7-1. §7 보완 — 외부(GPT) 검토 반영 (11-21)

**코드 확인으로 바뀐 전제**
- 🔴 **하단 액션(듣기·복사)은 지금 스트리밍 중에도 보인다** — [ChatMessage.tsx](../../../components/ChatMessage.tsx) 액션 줄 조건이 `!isUser && message.content` 뿐이라 첫 조각이 오면 바로 뜬다. §7 의 "하단 액션 Fade-in 으로 완료 신호를 대신한다" 는 이대로면 성립하지 않는다(첫 조각 때 페이드되고 끝).
- 자동 스크롤은 `scrollIntoView({ behavior: 'smooth' })`([ChatArea.tsx](../../../components/ChatArea.tsx)) — 등장 모션과 겹쳐 흔들릴 수 있다.
- Bio·Drug 렌더러는 이미 Framer Motion 을 쓴다 — 그 컨테이너의 `animate-in` 과 겹치는지 본다.
- 덤: 본문이 빈 모델 메시지에는 옛 점 3개 bounce 가 아직 남아 있다(Orb 와 별개 경로) — 0단계 확인 목록에 넣는다.

**채택한 보완**

| # | 보완 | 내용 |
|---|---|---|
| 1 | 무효 클래스는 **컴포넌트별 순차 활성화** | 46개를 한 번에 켜지 않는다. 순서: Toast → ChatMessage(새 메시지만) → ChatInput(첨부) → ChatSidebar → ChartRenderer(컨테이너 1회) → Bio·Drug·Chemical(Framer 중복 확인) → YoutubeEmbed(재마운트 없음) → LoadingScreen |
| 2 | **조합형 공통 키프레임** | `animate-in`·`fade-in`·`slide-in-from-*`·`zoom-in-95` 를 각각 `animation` 으로 선언하면 서로 덮어쓴다 → 키프레임 하나(`ui-enter`)에 CSS 변수(`--enter-opacity`·`--enter-x/y`·`--enter-scale`)로 조합. `animate-in` 만 `animation` 을 갖는다. 기존 `duration-*` 클래스와의 우선순위 확인 |
| 3 | Orb → 아바타는 **종료 오버레이(Exit Overlay)** 부터 | `WaitingIndicator` 는 언마운트, `ChatMessage` 는 새로 마운트라 CSS transition 만으로는 교차가 안 된다. 1차는 Orb 자리에 180ms 짜리 사라짐 오버레이를 남기는 방식(변경 범위 최소). 공통 Avatar Slot 은 구조 변경이라 하지 않는다. **본문 표시는 기다리지 않는다** |
| 4 | 하단 액션 = **"읽기·복사 가능" 신호** | 성공 표시가 아니다. 조건을 `content 있음 && !isStreaming` 으로 바꿔 스트리밍이 끝나면 페이드인. 부분 응답도 내용이 있으면 표시(복사·듣기는 쓸 수 있어야 한다), 내용 없는 오류는 숨김. → 정상 완료·실패 구분 상태는 여전히 불필요 |
| 5 | 중간 멈춤 실측은 **두 간격을 나눠** 잰다 | SSE 조각 간격 · 화면에 새 내용이 보이기까지 간격 · 카드 JSON 블록 생성 시간 · JSON 수신 뒤 카드 마운트 시간. JSON 이 완성될 때까지 숨기므로 네트워크 간격만으로는 원인을 못 찾는다. 1차 범위 밖 |
| 6 | 자동 스크롤과 모션 충돌 검증 | smooth 스크롤 중 등장 모션이 겹칠 때 위치 점프·흔들림 |

**검증 목록 추가**(§7 의 4 에 더함) — 빠른 일반 질문에서 Orb 가 남지 않음 · 상태 문구 두 개가 겹치지 않음 · 첫 토큰 표시가 모션 때문에 늦지 않음 · 부분 응답이 성공처럼 보이지 않음 · 재시도 때 Orb 중복 없음 · 세션 전환 뒤 모션 잔존 없음 · 모바일 스크롤 중 위치 점프 없음 · SourceBar 44px 유지.

**순서·공수(개략, 외부 검토안)** — M0 대상 확정 0.5 · M1 토큰·키프레임 0.5 · M2 새 메시지·카드 등장 범위 0.5 · M3 Orb→아바타·문구 전환 1 · M4 하단 액션 0.5 · M5 모바일·다국어·회귀 1 = 약 4일.

### 7-2. 착수 전 구현 규칙 — 외부(GPT) 2차 검토 (11-21)

§7-1 의 6개 보완은 모두 반영 확인. 남은 세 가지는 **구현 규칙**으로 고정한다.

1. **켠 곳만 돈다(opt-in)** — `.animate-in` 에 `animation` 을 걸면 기존 19곳이 한꺼번에 살아나 순차 활성화가 불가능하다 → `.motion-enabled.animate-in` 에만 `animation: ui-enter var(--motion-enter) var(--motion-ease-out) both`. 검증한 컴포넌트부터 `motion-enabled` 를 붙인다. 전부 켜진 뒤 이 한정자를 걷을지는 마지막에 정한다.
   - CSS 변수 상속: `.animate-in` 에서 `--enter-opacity:1; --enter-x:0; --enter-y:0; --enter-scale:1` 로 **먼저 초기화**하고, `.fade-in`·`.slide-in-from-*`·`.zoom-in-95` 는 그 뒤에 선언해 덮는다(같은 특이도 → 선언 순서). 부모 값이 자식 애니에 새지 않게.
   - `prefers-reduced-motion: reduce` 에서 `.motion-enabled.animate-in { animation: none }`.
2. **종료 오버레이 수명**

   | 조건 | 처리 |
   |---|---|
   | 첫 응답 조각 | 오버레이 전환 시작(본문은 즉시 표시) |
   | 180ms 경과 | 제거 |
   | 세션 전환 · 새 요청 시작 · 오류 | 즉시 제거 |
   | reduced-motion | 생략 |

   - `pointer-events: none` · `aria-hidden="true"`, 메시지 레이아웃에 영향 없음(절대 위치).
   - 위치 동기화가 복잡해지면 **아바타 짧은 fade-in 만**으로 물러선다.
3. **표시와 애니메이션 조건 분리**(하단 액션)
   - `showActions = !isUser && !!message.content && !isStreaming`
   - `animateActions = showActions && justFinishedStreaming` — `ChatMessage` 가 `isStreaming` true → false 전환을 ref 로 기억. 기록 복원·세션 전환으로 처음부터 false 인 메시지는 애니 없음. 서버 SSE·성공/실패 상태 추가 없음.
   - **같은 메시지의 종료만** 센다(외부 3차 검토, 11-21) — `isTyping` 은 세션 전환에서도 풀린다. 메시지는 `key={msg.id}` 로 그려져 세션이 바뀌면 컴포넌트가 새로 마운트되므로, **마운트된 같은 컴포넌트 안에서** true → false 를 본 경우만 `justFinishedStreaming`. 마운트 직후 첫 렌더의 false 는 무시.

**상태 흐름(확정)** — Waiting(Orb + 분석·검색 문구) →(첫 조각 · 180ms 전환)→ Streaming(본문 즉시, 추가 문구 없음) →(스트림 종료 · 액션 fade-in 180ms)→ Readable(완료 체크·문구 없음).

**커밋 단위(안)** — 되돌리기·비교가 쉽게 단계별로: M0·M1 토큰·한정 키프레임 → M2 새 메시지·카드 등장 → M3 대기 표시 종료 전환 → M4 하단 액션 → M5 미리보기·회귀. 메시지는 레포 관례(짧게 + 문서 링크).

**판정** — **기획 확정(11-21, 외부 3차 검토 승인)**. 추가 기획 없이 M0·M1 부터 착수. 첫 확인은 `/dev/loading-preview`. 카드 확장·스프링·stagger 는 이번 작업 뒤 실제 모바일 화면을 보고.

### 7-3. M0 — 적용 대상 확정 (11-21, 코드 변경 없음)

**전수(18곳 · 10파일, `grep animate-in components`)**

| # | 위치 | 요소 | 현재 클래스 | 범위 | 순서 | 메모 |
|---|---|---|---|---|---|---|
| 1 | Toast.tsx:32 | 알림 | `slide-in-from-right-8 fade-in duration-500` | 요소 | 1 | 매번 새로 뜨는 요소라 위험 낮음. 첫 검증 대상 |
| 2 | ChatSidebar.tsx:203 | 모바일 사이드바 오버레이 | `fade-in duration-300` | 요소 | 4 | 열 때마다 |
| 3 | ChatSidebar.tsx:247 | 새 채팅·검색 영역 | `fade-in slide-in-from-left-2 duration-300` | 요소 | 4 | 접기/펼치기마다 다시 실행 — 의도대로인지 확인 |
| 4 | ChatSidebar.tsx:442 | 언어 메뉴(위로 열림) | `fade-in slide-in-from-bottom-2 duration-200` | 요소 | 4 | 드롭다운 |
| 5 | ChatInput.tsx:543 | 첨부 미리보기 줄 | `slide-in-from-bottom-2 duration-300` | 요소 | 3 | 첫 첨부 때만(줄이 마운트될 때) |
| 6 | ChatInput.tsx:607 | 드래그 오버레이 | `fade-in duration-200` | 요소 | 3 | |
| 7 | LoadingScreen.tsx:13 | 첫 로딩 화면 | `fade-in duration-700` | 요소 | 8 | 앱 진입 1회. 길이만 줄인다 |
| 8 | ChatMessage.tsx:854 | **메시지 루트** | `fade-in duration-500` | **새 메시지** | 2 | 지금 켜면 기록 로드·세션 전환 때 전부 페이드 → 새 메시지에만 |
| 9 | ChatMessage.tsx:944 | 출처·약 칩 줄(SourceBar 감쌈) | `fade-in duration-700` | 새 메시지 | 2 | 스트리밍 끝에 붙는다. 44px 규격 영향 없음(opacity 만) |
| 10 | ChatMessage.tsx:975 | "응답이 불완전할 수 있습니다" | `fade-in duration-500` | 새 메시지 | 2 | |
| 11 | ChatMessage.tsx:986 | 컨텍스트 메뉴(포털) | `zoom-in-95 duration-200` | 요소 | 2 | body 포털이라 메시지 범위 밖 — 요소로 켠다 |
| 12 | ChartRenderer.tsx:459 | 차트 카드 | `fade-in slide-in-from-bottom-3 duration-700 ease-out` | 새 메시지 | 5 | 스트리밍 중 카드가 **재마운트되지 않는지** 확인(재생 반복) |
| 13 | ChemicalRenderer.tsx:225 | 분자 카드 | `fade-in slide-in-from-bottom-2 duration-700` | 새 메시지 | 6 | |
| 14 | ChemicalRenderer.tsx:319 | SMILES 펼침 | `slide-in-from-top-2 duration-300` | 요소 | 6 | 사용자 펼침 동작 — 기록 메시지에서도 돌아야 한다 |
| 15 | DrugRenderer.tsx:276 | 약 카드 | `fade-in slide-in-from-bottom-3 duration-700 ease-out` | 새 메시지 | 6 | Framer 는 카드 안쪽(:316)만 — 컨테이너와 안 겹침 |
| 16 | BioRenderer.tsx:337 | 생물 카드 | `fade-in zoom-in-95 duration-1000 ease-out` | 새 메시지 | 6 | Framer 는 안쪽 팝업(:83·:393)만. 1000ms → 토큰 |
| 17 | YoutubeEmbed.tsx:20 | 영상 카드 | `fade-in slide-in-from-bottom-2 duration-700` | 새 메시지 | 7 | iframe 재마운트(재로드) 없는지 |
| — | ChatMessage.tsx:898 | 본문 빈 모델 메시지의 점 3개 `animate-bounce` | (Tailwind 기본, 동작 중) | — | — | Orb 와 겹치는지 M3 에서 확인 |

**M0 에서 찾은 함정 → 구현 규칙에 추가**
1. **`duration-*`·`ease-out` 은 animation 에 안 먹는다** — Tailwind 의 이 클래스는 `transition-*` 만 정한다. 지금 적힌 500·700·1000ms 는 처음부터 의미가 없었다. 길이는 토큰(`--motion-enter` 200ms)으로 통일하고, 이 클래스들은 해당 줄을 켤 때 지운다(다른 transition 에 쓰이는지 확인 후).
2. **애니가 끝난 뒤 `transform` 이 남으면 안 된다** — ChatMessage:983 주석: 메시지 루트의 `animate-in` 이 쌓임 맥락을 만들어 다음 턴 메시지가 메뉴 위에 그려졌다(그래서 메뉴를 body 포털로 뺐다). 끝 프레임을 유지하는 `both`·`forwards` 대신 **`backwards`**(시작 전에만 첫 프레임 적용, 끝나면 원래 스타일) — 끝난 요소에 transform·쌓임 맥락이 남지 않는다.
3. **"새 메시지" 범위는 부모에서 켠다** — 카드 렌더러는 자기가 새 메시지 안에 있는지 모른다. 새 메시지 루트에 `data-motion="new"` 를 붙이고 CSS 는 `[data-motion="new"].animate-in, [data-motion="new"] .animate-in` 로 그 안의 등장만 켠다. 메시지 밖 요소(Toast·사이드바·입력창·컨텍스트 메뉴·LoadingScreen)는 요소에 `motion-enabled`. 사용자 동작으로 열리는 #14 는 메시지 안이지만 `motion-enabled` 로 따로 켠다.
4. **"새 메시지" 판정** — 대화 목록을 불러온(세션 전환·기록 복원) 뒤에 추가된 메시지 id 만. 스트리밍 중 리렌더·카드 재파싱으로 재실행되지 않는지 M2 에서 확인.

**켜는 순서** — 1 Toast → 2 메시지(루트·출처 줄·잘림 경고·메뉴) → 3 입력창 → 4 사이드바 → 5 차트 → 6 분자·약·생물 → 7 영상 → 8 로딩 화면. 단계마다 `/dev/loading-preview` 와 실화면 확인 후 다음.

### 7-4. M1 — 토큰·한정 키프레임 (11-22)

- [globals.css](../../../app/globals.css) 에 토큰 · `ui-enter` 키프레임 · 조합 클래스(쓰는 7개) · opt-in 선택자(`.motion-enabled.animate-in`, `[data-motion="new"]` 안) · `backwards` · reduced-motion 해제.
- 켠 요소 0 → 화면 변화 없음. 빌드 CSS 에 규칙 보존 확인. 하니스 48개·tsc·knip 통과.
- 같은 CSS 로 만든 As-is / To-be 비교 페이지로 체감 확인 → [DEV_261122](../../logs/2026/11/DEV_261122.md).
- 다음 M2: 토스트(`motion-enabled`)부터.

### 7-5. M2 — 등장 모션 켜기 (11-22)

- **요소 단위(`motion-enabled`)** — 토스트 · 입력창 첨부 줄·드래그 덮개 · 사이드바 오버레이·새 채팅 영역·언어 메뉴 · 컨텍스트 메뉴 · SMILES 펼침 · 로딩 화면.
- **새 메시지 범위** — 메시지 루트에 `data-motion="new"`(`isNew` prop), 그 안의 출처 줄·잘림 경고·카드 5종(차트·분자·약·생물·영상)이 함께 돈다. 루트는 `fade-in slide-in-from-bottom-1`(4px).
- **"새 메시지" 판정** — [src/lib/new-messages.ts](../../../src/lib/new-messages.ts)(순수, [test-new-messages](../../../tests/test-new-messages.mts) 12건): 첫 마운트는 5초 안에 만든 메시지만(새 대화는 첫 메시지가 생겨야 ChatArea 가 마운트), 이후는 새로 나타난 id — 단 세션 전환(null → id 제외)·기록 로딩 중·한 번에 3개 이상 늘면 기록으로 본다. ChatArea 에서 렌더 중 ref 를 읽지 않게 `useState` 로 만든 추적기를 쓴다(react-hooks 린트).
- 죽은 `duration-*`·`ease-out` 16곳 제거(해당 줄에 transition 없음 확인).
- 덤: ChatInput `i18n` 을 모듈 상수로 — 마이크 문구를 옮기며 생긴 이펙트 의존성 경고 1건 해소.
- 검증: 하니스 49개 · tsc · knip 통과, 린트 경고 수 변화 0. **실화면 확인 남음**: 스트리밍 중 카드가 재마운트돼 등장이 반복되지 않는지 · 세션 전환·새로고침 때 움직임 없음 · 스크롤 흔들림 · 컨텍스트 메뉴 깔림 재발 없음 · reduced-motion.
