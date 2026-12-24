# ChatMessage.tsx 리팩토링

- 작성일: 2026-12-17 KST
- 상태: 완료 — 0~4단계(12-17~18), 동작 변경은 1단계 미완성 `paper` 감춤 하나
- 관련: [DEV_261217 §5·§8](../../logs/2026/12/DEV_261217.md)(물결표 치환 3곳 복사 → 버그) · [REF_Architecture](../../guide/REF_Architecture.md)(카드 폭) · [카드 미리보기](../viz/PLAN_CARD_PREVIEW_SHOTS_261211.md) · skill `viz-block`

## 1. 왜

[components/ChatMessage.tsx](../../../components/ChatMessage.tsx) 1,216줄. 길이보다 **같은 목록·같은 처리가 여러 곳에 복사돼 한 곳만 고치면 어긋나는 것**이 문제다.

- 12-17 물결표 버그: 같은 `~` → `&#126;` 치환이 세 곳에 있었다(c065cdd).
- 블록 type 목록이 정규식 네 곳에 따로 적혀 있고 이미 어긋나 있다.

| 위치 | 용도 | 목록 |
| --- | --- | --- |
| `blockRegex` | 완성 블록 찾기 | 17종 전부 |
| `hasIncompleteViz`·`split` | 스트리밍 중 미완성 블록 감추기 | **`paper` 없음** |
| `hasFixedCard` | 카드 폭 고정 | `movie`·`weather` 없음 — 각자 폭 규칙(`hasMovieBlock`·`hasWeatherBlock`)이 있어 의도된 것 |

`paper` 누락 영향: 논문 블록이 스트리밍 중 덜 온 상태면 감춰지지 않고 JSON 원문이 코드 블록처럼 보일 수 있다. 서버가 카드를 한 덩어리로 보내면 드러나지 않는다 — 1단계에서 확인.

- 새 블록을 넣을 때마다 "정규식 3곳 + part 타입 + 렌더 분기 + `hasFixedCard`" 다섯 군데를 고쳐야 한다(skill `viz-block` 5단계). 하니스 `test-crystal`·`test-mathplot` 은 이 복사를 **소스 정규식 개수로** 지키고 있다.

## 2. 지금 구조

| 줄(대략) | 덩어리 |
| --- | --- |
| 1–55 | import, 렌더러·안내 지연 로드 21개 |
| 56–160 | 클립보드 복사, `CodeBlock`, `AttachmentImage` |
| 162–214 | props, TTS 오류 문구 |
| 215–417 | 컴포넌트 상태: 출처 미리보기(호버·포커스 복원), 복사, TTS, 길게 누르기 |
| 418–525 | 마크다운 컴포넌트 설정(`MarkdownComponents`) |
| 526–641 | 첨부 표시 |
| 643–791 | 본문 → 파트 나누기(블록 파싱·정규화·스트리밍 미완성 처리·전처리 3벌·날씨 순서 바꾸기) |
| 793–990 | 파트 → 화면(`if (part.type === …)` 17개, 대부분 `ErrorBoundary`+`Suspense`+렌더러) |
| 993–1216 | 말풍선 폭 판정, 겉 레이아웃, 출처 줄·버튼 |

## 3. 단계 — 단계마다 커밋 하나, 동작 불변

| 단계 | 내용 | 확인 |
| --- | --- | --- |
| **0. 안전망** | 파트 나누기 결과를 고정하는 하니스 `tests/test-message-parts.mts`: 실제 답 원문 표본(카드 17종 각 1, 카드 2개, 스트리밍 중 잘린 블록·닫히지 않은 `$$`·코드 펜스·굵게, 날씨 카드 뒤 글, 깨진 JSON) → 지금 함수의 출력을 골든으로. 0단계에서는 643–791줄을 **그대로 옮긴** 순수 함수로 만들어야 하니스가 돌 수 있다 — 옮기기만, 한 줄도 바꾸지 않는다 | 골든 생성, `card-preview` 화면 그대로 |
| **1. 블록 목록 한 곳** | `lib/chat-blocks.ts`: `BLOCK_TYPES`(type → part 종류·정규화 함수·고정 폭 여부). `blockRegex`·미완성 판정·`split`·`hasFixedCard` 를 이 목록으로 만든다(완료). `crystal`(`normalizeCrystal`)·`smiles`(`hasDrawableSmiles`)·`chart`/`treemap`→`chart` 매핑도 표로 | 골든 불변. **예외 하나**: 미완성 판정에 `paper` 가 들어가 스트리밍 중 논문 블록이 감춰진다 — 의도된 변경, 골든 갱신 사유를 커밋에 |
| **2. 파트 나누기 정리** | `splitMessageParts(content, isStreaming)` 안에서 전처리 3벌(수식 보정·`<br>`·닫히지 않은 코드 펜스·굵게 닫기)을 `prepareText()` 하나로 | 골든 불변 |
| **3. 렌더 표** | type → 렌더러·props 매핑 표 + 공통 틀(`ErrorBoundary`·`Suspense`·`LoadingFallback`). 특수 분기(biosim 상한 안내·mathplot 미지원 안내·diagram 옛 형식 안내·chart_loading)는 표의 함수로 | `card-preview` 전 카드·테마 스크린샷 전후 비교 |
| **4. 나머지 분리** | `MarkdownComponents`+`CodeBlock` → `components/chat-message/markdown.tsx`, 첨부 → `attachments.tsx`, 출처 미리보기 상태 → `useSourcePreview` 훅, TTS·복사·길게 누르기 → `useMessageActions` | 화면 동작 수동 확인(출처 호버·키보드, TTS, 길게 누르기 메뉴) |

목표: `ChatMessage.tsx` 500줄 안팎(조립만), 새 블록 추가는 `BLOCK_TYPES` 한 줄 + 렌더 표 한 줄.

### 0단계 결과 (12-17)
- 643–791줄을 [lib/message-parts.ts](../../../lib/message-parts.ts) `splitMessageParts(content, isStreaming)` 로 옮김 — 원본과 diff 하면 `parts` 타입 선언(→ `MessagePart`)과 빈 줄 하나만 다르다. `ChatMessage.tsx` 1,216 → 1,066줄.
- 골든 [tests/test-message-parts.mts](../../../tests/test-message-parts.mts) 표본 39개 + 계약 4개. 표본은 합성문(사용자 대화 원문을 저장소에 두지 않음). 변조(날씨 순서 끔·`<br>` 치환 문자) → 각각 4건·1건 실패로 잡힘.
- 소스 배선 검사 5개 하니스(`test-crystal`·`test-mathplot`·`test-paper-card`·`test-pubchem-badge`·`test-weather-summary`)는 두 파일을 함께 읽게 바꿨다 — 1단계에서 `BLOCK_TYPES` 검사로 대체.
- 확인된 현행 동작(골든에 그대로 고정): 스트리밍 중 덜 온 `paper` 블록은 코드 블록으로 보인다(1단계에서 고침) · 스트리밍 중 닫히지 않은 `$$` 도 로딩 자리(`chart_loading`)를 띄운다.

### 1단계 결과 (12-17)
- [lib/chat-blocks.ts](../../../lib/chat-blocks.ts) `BLOCK_TYPES` — 블록 이름 → `part`(treemap→chart, smiles→chemical)·`normalize`(smiles 빈 값·crystal 형식)·`fixedWidth`(movie·weather 만 false). 여기서 `blockFenceRegex()`·`INCOMPLETE_BLOCK_RE`·`FIXED_CARD_RE` 를 만든다.
- `message-parts.ts`: 정규식 3개 → 위 셋, `if (blockType === …)` 17갈래 → 목록 조회 6줄. `MessagePart` 타입도 목록에서 파생. `ChatMessage.tsx` `hasFixedCard` → `FIXED_CARD_RE`.
- 골든 변화는 **의도한 하나뿐**: "스트리밍 미완성 paper" `text` → `text,chart_loading`(덜 온 논문 JSON 이 코드 블록으로 보이던 것 → 감추고 로딩 자리). 나머지 38개 그대로.
- 하니스: `test-message-parts` 계약 +3(목록의 모든 블록이 미완성일 때 감춰짐·표본이 목록을 전부 덮음·고정 폭 예외는 movie·weather 만) → 47. 배선 검사 4곳(`test-crystal`·`test-mathplot`·`test-paper-card`·`test-pubchem-badge`)을 소스 문자열 찾기에서 **목록·파트 나누기 결과 검사**로. 변조(weather 고정 폭·미완성 판정 끔) → 각각 1건·5건 실패.
- 새 블록 추가 = `BLOCK_TYPES` 한 줄 + 렌더 분기(3단계 뒤엔 `CardPart` `CARD_VIEWS` 한 줄) + 골든 표본.

### 2단계 결과 (12-17)
- 세 벌이던 글 전처리를 `prepareText(text, closeFence)` 하나로, JSON 끝 쉼표 보정을 `parseBlockJson` 으로. `message-parts.ts` 160(0단계) → 130(1단계) → 84줄, 들여쓰기를 4칸으로.
- 세 벌의 차이 두 가지를 먼저 골든에 고정한 뒤 합쳤다(표본 +3 → 42): ① `<br>` 치환이 블록 앞 글만 표 안 수식 파이프 처리 **전** — 파이프 처리는 표 줄 `$$…$$` 안 `|` 만 바꾸고 `<br>`·`·` 엔 `|`·`$` 가 없어 순서 무관(골든 그대로로 확인) ② 블록 앞 글은 닫히지 않은 코드 펜스를 닫지 않음 — `closeFence` 로 유지(스트리밍이 잘리는 건 끝 글뿐). 변조(블록 앞 글도 닫기) → 표본 1건 실패.
- 골든 42개 변화 없음.

### 3·4단계 결과 (12-18)
- 3단계 렌더 표: [components/chat-message/CardPart.tsx](../../../components/chat-message/CardPart.tsx) `CARD_VIEWS: Record<CardPartType, …>` + 공통 틀(`ErrorBoundary`·`Suspense`·로딩 자리)과 biosim 상한. 렌더러 지연 로드 21개도 여기로. 블록 목록에 type 을 넣고 렌더 표를 빠뜨리면 tsc 가 잡는다. `ChatMessage.tsx` 파트 루프는 로딩 자리·글·카드 세 갈래.
- 4단계 분리(`components/chat-message/`): `markdown.tsx`(`useMarkdownComponents`·`CodeBlock`·`copyTextToClipboard`), `attachments.tsx`(`MessageAttachments`), `useSourcePreview.ts`(출처 미리보기 상태 + 인용 링크 이벤트 `citationHandlers`), `useMessageActions.ts`(TTS·복사·길게 누르기 메뉴, TTS 오류 문구). 코드는 그대로 옮김.
- `ChatMessage.tsx` 1,216 → **328줄**(목표 500 안팎).
- 검증: C단계 4개 통과(`npm test` 75). 화면은 브라우저 촬영 대신 **서버 렌더 HTML 비교** — 기준본 `ce65d34` 와 101가지(카드 17종·biosim 5장·마크다운·첨부·사용자·빈 답·잘린 답·약 칩 × ko/en × 스트리밍, 덜 온 카드) 모두 같음(React 개발용 `<template>` 진단 정보 제외). 변조(문단 클래스·biosim 상한) → 93건 다름으로 잡힘. 브라우저 촬영은 webpack dev 서버 1.5GB + Chromium 이 3.7GB 머신에서 스왑을 채워 중단 — 이벤트(인용 미리보기·TTS·복사·길게 누르기·이미지 확대)는 배포 뒤 실기기 확인.
- 하니스 배선 검사 3곳(`test-mathplot`·`test-pubchem-badge`·`test-paper-card`)이 `CardPart.tsx`·`markdown.tsx` 를 본다.

## 4. 같이 바꿀 것

- 하니스: `test-crystal`·`test-mathplot` 의 "블록 정규식 N곳" 소스 검사 → `BLOCK_TYPES` 에 type 이 있는지로. `test-chat-markdown` 의 소스 검사(`remarkPlugins={CHAT_REMARK_PLUGINS}`)는 마크다운 파일로 옮길 때 경로 갱신.
- skill `viz-block` 5단계, `.claude/CLAUDE.md` 구조 표의 "`hasFixedCard` — 새 블록은 여기에도", REF_Architecture 카드 폭 절, REF_Math 연결 표.
- `app/dev/card-preview` 는 `ChatMessage` 를 그대로 쓰므로 그대로 둔다 — 3단계 전후 비교 도구.

## 5. 원칙

- 단계마다 동작 불변(1단계 `paper` 예외만, 명시). 기능 추가·스타일 변경을 섞지 않는다.
- 렌더러 지연 로드(`lazy`) 구조 유지 — 초기 번들을 키우지 않는다.
- 검증은 skill `verify-commit` C단계(파일 추가·이동·export 변경) — 4단계 전부.
- 스트리밍 경로(`isStreaming`) 동작은 골든에 표본을 꼭 넣는다 — 화면에서 가장 자주 보이는 상태다.

## 6. 하지 않는 것

- 렌더러 16종 내부 수정.
- 서버의 블록 생성·프롬프트 변경.
- 출처 미리보기 UI 변경(상태를 훅으로 옮기기만).
