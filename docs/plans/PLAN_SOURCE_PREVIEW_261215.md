# 출처 미리보기 UI 개선 (모바일 미니 바텀시트 · PC 팝오버)

- 작성일: 2026-12-15 KST
- 기준 브랜치: `dev` (`1906ecc`)
- 상태: **Phase 1·2 완료, 12-16 인터랙션 안정화 `baf7142`·이전 대화 크래시 수정 `5f6e762` 완료, 실기기 확인 대기**
- 참고: 모두의 AI 모바일 출처 미리보기 · 기존 `components/SourceBar.tsx` / `components/SidebarAccount.tsx`

---

## 1. 목적

현재 본문의 보라색 숫자 인용 칩(`[1]`)을 탭하면 즉시 외부 페이지가 새 탭으로 열린다. 모바일에서 여러 출처를 확인할 때 대화 흐름이 끊기고 브라우저 탭이 누적되는 문제를 줄인다.

- **모바일·터치**: 숫자 인용 칩 탭 → 해당 출처의 **미니 바텀시트** 표시 → 사용자가 원할 때만「원문 보기」로 새 탭 이동.
- **PC**: 기존 클릭 시 새 탭 이동 유지 (Phase 2에서 Hover/포커스 팝오버 추가).
- **하단 Compact Source Bar**: 기존 1~2개 칩 / 3개 이상 접힌 바·전체 출처 목록 정책 유지.

---

## 2. 현재 코드·공급자 데이터 대조 결과

1. **인라인 인용 분기**: `components/ChatMessage.tsx`의 `a` 렌더러가 이미 `isCitation = /^\d+$/.test(label) && source?.citationNumber === Number(label)`로 인용 칩과 일반 Markdown 링크를 정확히 구분한다. 일반 링크는 영향 없다.
2. **기존 `SourceBar.tsx` 재사용 자산**:
   - Gemini `vertexaisearch.cloud.google.com` 리다이렉트 도메인 보정(`faviconDomain`), 제목=도메인 중복 숨김(`SourceRow`), Portal 바텀시트, `env(safe-area-inset-bottom)`, ESC·포커스 복원, 4개 언어(`ko`/`en`/`es`/`fr`) `i18n`.
   - 공통화 시 함께 보완할 점: `isValidUri`를 **`http:`/`https:` 전용**으로 강화, 파비콘 `onError` 지구본 폴백 추가, 하드코딩된 `id="source-sheet-title"`을 `useId()`로 변경.
3. **공급자별 `snippet`(발췌문) 현실**:
   - **Gemini**(`server/agent/gemini-citations.ts`): `groundingChunks`는 `uri`와 `title`(대부분 도메인 문자열)만 제공. `groundingSupports[].segment.text`는 모델 답변 문장이므로 원문 발췌문으로 쓰지 않는다.
   - **OpenAI**(`server/openai/chat.ts`): `url_citation` annotation은 `url`·`title`·`start_index`·`end_index`만 제공(실제 페이지 제목은 옴, 원문 발췌문 없음).
   - **결론**: 실시간 외부 URL 재수집 금지 원칙상 두 공급자 모두 기본 상태에서는 `snippet`이 비어 있다. **Phase 1은 발췌문 없는 컴팩트 시트(파비콘·도메인·제목·출처 성격 배지·원문 보기, 높이 150~180px) 자체가 완성형**으로 보이게 설계하고, 선택적 `snippet`이 있을 때만 최대 3줄로 자연스럽게 확장한다.

---

## 3. 단계별 범위

### Phase 1 — 프론트엔드 전용 모바일 미니 바텀시트 (1차 구현 대상)
API·DB·LLM 프롬프트·검색 라우팅 변경 없음. 추가 호출 0.

1. **타입·순수 유틸**
   - `types.ts`: `GroundingSource`에 선택 필드 `snippet?: string; siteName?: string; publishedAt?: string;` 추가(기존 저장 대화 100% 호환).
   - `lib/source-meta.ts` 신설:
     - `isSafeHttpUrl(uri)`: `http:`/`https:`만 허용.
     - `faviconDomain(source)` / `faviconUrl(domain)`: Gemini 리다이렉트 도메인 보정 포함.
     - `resolveSourceDisplay(source)`: 제목·도메인 중복 제거(`chosun.com` 2줄 반복 방지), 선택 `snippet` 정제(HTML 태그·과도한 공백 제거, 200자 상한).
2. **`components/SourceBar.tsx` 공통화**
   - `lib/source-meta.ts` 사용, 파비콘 로딩 실패 시 지구본 아이콘(`fa-globe`) 폴백, `useId()` 적용.
   - 외부에서 전체 출처 목록 시트를 열 수 있도록(선택 props 또는 공통 시트 컴포넌트) 정리.
3. **`components/SourcePreviewSheet.tsx` 신설**
   - **레이아웃**: 상단 드래그 핸들(`36×4px`) · 헤더(`출처 N` + 닫기 `X`, 44px 터치 영역) · 파비콘(18px·실패 시 지구본) + 도메인 + 제목(최대 2줄) + 선택 `snippet`(있을 때만 최대 3줄) + 「원문 보기 ↗」버튼(안전한 `http(s)` URL일 때만 활성).
   - 출처가 2개 이상인 메시지면 하단에 작은 보조 링크「전체 출처 N개 보기」를 두어 바로 전체 목록으로 전환 가능(선택).
   - **닫기·스크롤·접근성**: 바깥 딤 클릭 · X 버튼 · ESC · 헤더/핸들 영역 아래로 60px 이상 스와이프 시 닫기. 열리는 동안 `body` 스크롤 잠금, 닫을 때 기존 스크롤 위치·포커스 복원. `padding-bottom: max(1rem, env(safe-area-inset-bottom))`.
   - **테마·다국어**: 라이트(`#ffffff`) / 다크(`#1c2238`, `SidebarAccount`·`SourceBar` 통일), `ko`/`en`/`es`/`fr` 4개 언어 지원.
4. **`components/ChatMessage.tsx` 인라인 칩 연결**
   - `isCitation` 링크 클릭 시 모바일/터치 환경(`window.matchMedia('(max-width: 767px), (hover: none) and (pointer: coarse)')`)이면 `e.preventDefault()` 후 `activeSource`를 열어 `SourcePreviewSheet` 표시.
   - PC 마우스 클릭은 기존 `target="_blank"` 새 탭 이동 유지.
   - 스트리밍 완료 시 자동 노출 금지, 일반 Markdown 링크 무변경.
5. **dev 미리보기 확장 (`app/dev/source-bar-preview/SourceBarPreview.tsx`)**
   - 새 라우트를 늘리지 않고 기존 `/dev/source-bar-preview`(로그인 불필요 · 프로덕션 404 · 라이트/다크 · 4개 언어 전환 내장)에 **인라인 숫자 인용 칩 미리보기 섹션** 추가.
   - 표본 5종: ① OpenAI 스타일(제목+도메인, `snippet` 없음) ② `snippet` 포함(3줄 자름) ③ Gemini 리다이렉트 도메인 보정(제목=도메인 중복 숨김) ④ 긴 제목·파비콘 실패(지구본 폴백) ⑤ 복수 출처(`[1][2]` + 「전체 출처 보기」 전환) + 일반 Markdown 링크 대조.
   - PC 브라우저에서도 393px 리사이즈 없이 바로 확인할 수 있도록「모바일 시트 강제」토글 제공(모델 호출 0).
6. **단위 하니스**: `tests/test-source-meta.mts` 신설 (`isSafeHttpUrl`, `faviconDomain`, 제목=도메인 중복 제거, `snippet` 정제 검증) 및 `tests/README.md` 등록.

### Phase 2 — PC Hover 팝오버 및 발췌문 연동 검토 (후속)
- PC에서 숫자 칩 Hover(200ms 지연)·키보드 포커스 시 팝오버 표시(화면 상하 경계 자동 배치, 팝오버로 마우스 이동 시 유지, ESC·외부 클릭 닫기, 클릭 시 원문 이동 유지).
- 발췌문(`snippet`): 실시간 재수집 없이 기존 `url_cache` 또는 검색 메타데이터에서 안전하게 얻을 수 있는 경로가 있는지 별도 검토 후 연동.

### Phase 3 — 복수 인용 그룹화·메타데이터 (보류)
- 연속 인용(`[1][2]`) 묶음 시트(2개 45dvh / 3개 이상 55dvh 내부 스크롤).
- 논문 저자·발행일 메타데이터 표시.

---

## 4. 성능·보안·안정성 원칙

- 출처 탭·미리보기 시 **추가 LLM 호출 0**, **외부 URL 실시간 재수집 0**.
- 기존 `citationNumber` 유지·임의 재정렬 금지, 인용/참고 출처 구분 유지.
- `http:`/`https:` 외 스킴(`javascript:` 등) 링크 차단.
- 바텀시트 Portal은 열린 출처가 있을 때만 마운트(메시지 수만큼 DOM 증가 방지).

---

## 5. 검증 및 사용자 TC 계획

### 자동 검증
- `tests/test-source-meta.mts` 통과.
- 4단계 저메모리 verify (`npm run lint:dead` → `strict tsc` → `npm run lint:split` → `CI=true TEST_JOBS=2 npm test`).
- 로컬 dev 서버 `/dev/source-bar-preview`에서 393px 모바일·1280px PC · 라이트/다크 · 4개 언어 · 스와이프/닫기 동작 확인(모델 호출 0).

### 사용자 수동 TC (Phase 1 중심)

| TC | 항목 | 기대 결과 | 대상 Phase |
|---|---|---|---|
| SRC-01 | 모바일 숫자 칩 탭 | 외부 이동 없이 미니 바텀시트 표시 | Phase 1 |
| SRC-02 | 원문 보기 선택 | 정확한 URL 새 탭 열기 | Phase 1 |
| SRC-03 | 바깥 영역 터치 | 시트 닫기 | Phase 1 |
| SRC-04 | 아래로 스와이프 | 시트 닫기 | Phase 1 |
| SRC-05 | 긴 답변 중간에서 출처 확인 | 닫은 뒤 기존 스크롤 위치 유지 | Phase 1 |
| SRC-06 | `snippet` 없는 출처 | 빈 영역 없이 컴팩트 표시 | Phase 1 |
| SRC-07 | 긴 제목·발췌문 | 줄 수 제한 정상 적용 | Phase 1 |
| SRC-08 | 기존 저장 대화 재진입 | 인용 번호·출처 정상 연결 | Phase 1 |
| SRC-09 | GPT 검색 응답 | 제목·도메인·원문 URL 정확 표시 | Phase 1 |
| SRC-10 | Gemini 검색 응답 | 리다이렉트 URL 도메인 보정·파비콘 정상 | Phase 1 |
| SRC-11 | PC 클릭 / Hover | 클릭 원문 이동 유지 (Hover 팝오버는 Phase 2) | Phase 1/2 |
| SRC-12 | 전체 출처 목록 | 기존 `SourceBar` 동작 유지 | Phase 1 |
| SRC-13 | 라이트·다크 전환 | 색상·가독성 정상 | Phase 1 |
| SRC-14 | 일반 Markdown 링크 | 미리보기 없이 기존 링크 동작 유지 | Phase 1 |
| SRC-15 | 스트리밍 중 미확정 출처 | 잘못된 출처 연결 없음 | Phase 1 |
| SRC-16 | iOS 하단 안전 영역 | 하단 바와 겹침 없음 | Phase 1 |
| SRC-17 | 4개 언어 전환 | 출처 미리보기 문구 번역 정상 | Phase 1 |
| SRC-18 | 미리보기 반복 열기/닫기 | 추가 LLM·외부 수집 요청 0 | Phase 1 |


## 추가 안정화 2026-12-16 — 커밋 완료

사용자 피드백 01~10 적용. 시트 진입/드래그 transform 분리, ref 기반 거리·touchcancel·닫기 상태·모션 감소·종료 폴백. 미니/전체 목록 공통 모달 훅으로 실제 main 스크롤 잠금·자동 스크롤 억제·포커스 가두기·전환 후 최종 복원. 768px 기준 통일. ChatMessage 콜백/Markdown 렌더러 안정화, 유효 출처 배열 공통화. PC 비모달 dialog·키보드 진입·ESC 복원·외부 클릭/화면 변경 닫기. 실제 ChatMessage fixture를 기존 미리보기에 추가.

검증 결과는 DEV_261216에 기록한다. 실제 snippet 수집·API/DB/라우터 변경은 제외.
