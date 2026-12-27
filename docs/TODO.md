# TODO

> **옛 목록(2026-08~11월) — 참고용.** 12-19 운영 전환과 12-22 회원 전용 전환 뒤로는 새 항목을 여기에 더하지 않는다. 게스트·2.5 Flash·옛 운영 DB 를 말하는 항목은 그때 기준이다.
> 지금 남은 것은 [PLAN_INDEX 「지금 볼 것」](plans/PLAN_INDEX.md), 사용자 확인은 [TC_PENDING](tc/TC_PENDING.md). (12-27 정리 — 끝난 것이 확실한 항목만 표시)

- [x] **Gemini 유료 키 우선 (회원만)** — **10-05 운영 배포·스위치 on**(`GEMINI_PAID_FIRST=true`, b182ec4). 회원 4개 모델 환율 질문 출처 정상 → [DEV_261005](logs/2026/10/DEV_261005.md)
  - [ ] 🟡 런타임 로그 `key: paid`(회원)·`key: free`(게스트) 확인 · GCP 예산 알림 · 개인정보처리방침 회원 문구 수정 → [PLAN_GEMINI_PAID_FIRST_261004](plans/models/PLAN_GEMINI_PAID_FIRST_261004.md)
- [x] ~~**검색 경로만 Gemini 3.8 로 — 프로브 선행**~~ → **10-04 측정: 보류.** 어려운 문항에서 3.6·3.7·3.8 정답 21/21 동률, 3.8 이 ~2.2s 느림 ([PLAN_GEMINI_PAID_FIRST §7-2](plans/models/PLAN_GEMINI_PAID_FIRST_261004.md)). 원문: (2026-10-04 검토): 2.5 폴백은 유지하기로 결정. 검색 grounding 만 3.8 후보 — 난이도 올린 grounding 문항(검색 끄면 틀리는가)으로 `tests/manual/gemini-3-8/` `TIER1=1` 측정 후 판단 → [3.8 계획 §8](plans/models/PLAN_MODEL_3_8_MIGRATION_260906.md)
- [x] ✅ **Gemini 3.8 Flash 선택 옵션 도입** (2026-10-18) — 3.7 퇴역 공지(2027-01-28)로 3.7 자리를 3.8 로 대체, 3.7 저장값은 3.8 로 보낸다 → [DEV_261018 §7](logs/2026/10/DEV_261018.md#7-gemini-37--38) · [계획](plans/models/PLAN_MODEL_3_8_MIGRATION_260906.md)
  - [x] 기본 모델 승격 평가(3.6 vs 3.8, 계획 §3 D) — 현재 기본은 3.6 — ✅ 12-23 기본은 GPT-6 luna, 3.6 은 목록에서 내림([DEV_261223 §3](logs/2026/12/DEV_261223.md))
- [ ] 🔴 **공개 준비(소규모 프로덕션) — 공개 전 필수 A1~A6** → [PLAN_PRODUCTION_READINESS_261115](plans/platform/PLAN_PRODUCTION_READINESS_261115.md). A1 운영 DB `trace_id` SQL(아래 항목) · A2 운영 이관 점검 · A3 회원 호출 한도(지금 무제한 — 기획 11-18: 하루 100턴 추천, 결정 대기) · A4 비용 상한·알림 · A5 개인정보 문구 · A6 재시도 편차·`Retry-After`. 공개 직후 B·규모별 C·D 도 같은 문서
- [x] ✅ **Next.js 16.4.2 보안 취약점** — 11-22 16.4.6 업그레이드(moderate 권고 7건 해소, 빌드 보안 오류 사라짐) → [DEV_261122 §8](logs/2026/11/DEV_261122.md)
- [ ] 🟡 **모션 1차(11-21 재검토)** — 0단계 무효 `animate-in` 클래스 정상화(약 46개·10파일)·모션 토큰·reduced-motion·새 메시지만 → Orb→아바타 crossfade·상태 문구 전환 → 하단 액션 fade-in(지금은 스트리밍 중에도 보임 → `!isStreaming` 조건). 순차 활성화(`motion-enabled` opt-in)·조합형 키프레임·Orb 종료 오버레이·액션 표시/애니 분리(§7-1·§7-2). **M0 완료(11-21, §7-3)** — 18곳·10파일 전수, 함정 4(`duration-*` 는 animation 에 무효 · 끝난 뒤 transform 잔존 금지 → `backwards` · 새 메시지는 루트 `data-motion="new"` 로 범위 · id 기반 판정). **M1 완료(11-22, §7-4)** — 토큰·한정 키프레임, 화면 변화 0. **M2 완료(11-22, §7-5)** — 18곳 켬·새 메시지 판정(하니스 12). 배포 후 실화면 확인(카드 재마운트·세션 전환·스크롤·메뉴 깔림) → M3. 완료 체크·"생성 중" 문구는 기각 → [PLAN_MOTION_UX_261005 §7](plans/ui/PLAN_MOTION_UX_261005.md)
- [ ] 출처 칩 44px 배포 확인 — 출처 1~2개 답변에서 칩·접힌 바 높이 동일한지(11-15 배포 화면은 5개라 접힌 바만 확인) · 모바일 출처 시트 닫기 버튼 포커스 테두리가 터치로 열어도 보임 → 키보드일 때만(`focus-visible`) 검토 — [PLAN_UI_MEASURE_261115](plans/ui/PLAN_UI_MEASURE_261115.md)
- [x] 🔴 **main 반영(또는 운영 DB 새로 세팅) 때 운영 Supabase 에 `chat-messages-trace-id.sql` 먼저** — T3 코드가 `chat_messages.trace_id` 를 넣으므로 열이 없으면 운영 메시지 저장이 실패한다. dev 는 11-09 적용·확인. 새로 세우면 `auth-mvp-schema.sql` 에 포함 → [PLAN_TRACE_ID_261108 T3](plans/platform/PLAN_TRACE_ID_261108.md) · [DB 실행 순서 10](guide/db/README.md) — ✅ 12-19 운영이 dev Supabase 를 쓰게 되어 끝([DEV_261219 §11](logs/2026/12/DEV_261219.md))

> 현재 남은 일과 선행 완료 상태를 함께 보여준다. 상세 완료 이력과 실측 근거는 [DEV_HISTORY.md](DEV_HISTORY.md)에 기록한다.

---

<a id="보안"></a>

## 🔴 P0 — 서버 경계·보안

> **2026-09-13 위치 정정:** 이 절은 `## ⚪ 백로그` 아래 `### 보안` 으로 있었다. 그런데 같은 항목을
> [docs/README](README.md) 는 🔴 최우선으로, [PLAN_INDEX](plans/PLAN_INDEX.md)·[PLAN_HARDENING §6](plans/security/PLAN_HARDENING_260822.md#6-작업-순서) 은
> **1순위 작업**으로 가리킨다 — **제목 계층과 실제 우선순위가 반대였다.** 내용은 그대로 두고 위치만 올렸다.

> **2026-09-05 우선순위 재정렬:** [PLAN_HARDENING §6](plans/security/PLAN_HARDENING_260822.md#6-작업-순서)이
> 아래 과거 기록의 작업 순서보다 우선한다. 실제 토큰 검증과 기능별 호출 제한을 함께 적용하고,
> 게스트 저장 실패 시 생성 중단 → SSRF 공통 판정/이미지 정책 → 안전한 연결/남은 비용 라우트 → 원자적 쿼터로 진행한다.
> `session_id` 필수화만으로 우회가 막히지 않으며, 대괄호 수정만으로 SSRF 대응이 완료되지 않는다. **아직 미구현.**

> 인증 전환 완료(2026-07-14, [DEV_260714](logs/2026/07/DEV_260714.md)). DB 테이블과 사용자 업로드
> Storage는 Bearer 토큰 + user-scoped client + RLS로 전환됐다. 공유 캐시와 `drug-cache/` 쓰기만
> service role을 사용하며, 버킷 공개 읽기는 Phase 2 미완료다.

- [x] **IDOR-1** `app/api/auth/route.ts` — **라우트 자체를 삭제**. 닉네임 upsert가 Supabase Auth로 대체되며 소멸.
- [x] **IDOR-2** `app/api/sessions/route.ts` — `user_id` 파라미터 폐기. RLS가 스코프를 강제하므로 라우트가 소유권을 검사할 필요가 없다(`lib/supabase/route.ts` `createRouteClient`).
- [x] ✅ **`LAW_OC` 재발급** (2026-08-18 발견 · **2026-10-10 완료** — 새 키 로컬 API 정상, 옛 키 "사용자 정보 검증 실패"로 거부 확인. ⚠️ 공개 `main` 의 DEV_260609 에는 옛 값이 평문으로 남아 있었다 — 마스킹은 dev 에만 있었음) — 국가법령정보센터 OC 실값이 `DEV_HISTORY.md` 와 `DEV_260609.md` 에 **평문으로** 있었다(2026-06-09 커밋, **레포 공개**). 문서는 마스킹했지만 **git 이력에는 그대로 남는다** → law.go.kr 에서 **재발급받아야 실질 조치**다. 조회 전용 공공 API 라 과금은 없으나 **쿼터를 남이 소진**시킬 수 있다.
  - **교훈**: 진단 기록에 **값을 적지 말고 판정만 적는다**("정상"·"불일치"). 그때도 값이 있어야 재현되는 게 아니었다
  - 재발급 후: Vercel Production/Preview 의 `LAW_OC` 교체 → 법률 질의 1건으로 검증

- [x] **`scripts/` 정리 — 예외 26줄을 폴더 분리로 대체** (2026-08-18) — `tests/`(현재 하니스 10종) · `docs/guide/db/`(SQL + 적재 + README) · `scripts/`는 통째로 gitignore. `.gitignore` 96 → 67줄. → [tests/README.md](../tests/README.md) · [db/README.md](guide/db/README.md)
  - **교훈**: 예외 목록이 길어지면 규칙이 아니라 **배치**가 틀린 것이다. 위치가 곧 정책이 되게 한다

- [x] **알약 식별 결함 5건 수정** (2026-08-18) — 각인 `OG37`(무코스타서방정150mg) 테스트에서 연달아 나왔다. → [DEV_HISTORY](DEV_HISTORY.md)
  - [x] `similar` 을 각인 기반인 것처럼 표시하던 문구 — **91% 경로의 S등급 결함**(각인 텍스트 보유 8.7%)
  - [x] 빈 각인이 다음 줄을 삼켜 `식별표시: - Color: 하양` 이 찍히던 파싱 버그(`\s` 가 개행을 먹음)
  - [x] `DB 등록 각인` 으로 칸 이름 명확화 + 빈 값 `정보 없음` — **"각인 없음"과 "정보 없음"은 다른 주장**이고 우리는 전자를 모른다(23,121행이 텍스트·이미지 둘 다 없음)
  - [x] 라우터 지름길이 후속 턴을 가로채 같은 답을 반복하던 문제 — `hasImage` → 신규 첨부 기준. **DEV_260808 함정의 네 번째 사례**
  - [x] 🔴 **웹 검색 전체가 출처 없이 답하고 있었다** — DDG 가 속성 순서를 바꾸고 `uddg=` 를 폐지해 URL 추출이 0건. `server/agent/ddg-parse.ts` 로 분리 + 하니스 11건
  - [x] 웹 폴백 — 각인을 읽었는데 식약처에 없으면 웹 검색(결정론적 1회, 출처 필수). 종단 실측으로 정답 확인
  - [ ] ⬜ **`[LangGraph] Pill web fallback gate/search` 계측 로그 유지 여부 판단** — 지금은 남겨뒀다. 이 경로가 조용히 안 도는 걸 한 번 겪었으므로 당분간 유지 권장
  - [ ] ⬜ **각인 이미지(`mark_code_front_img`) 활용 검토** — dev 에 10건뿐이라 지금은 무의미하지만, 상류가 채우기 시작하면 vision 으로 읽을 여지
  - [x] ~~웹 폴백을 `drug_info` 에도 적용~~ — **이미 있다**(2026-08-18 확인). `drug-info-tool.ts` 가 `[MFDS_NOT_FOUND]` 일 때 ①Google Search grounding ②DuckDuckGo ③"검색 못 함"과 "결과 없음"을 구분한 안내 순으로 탄다. 오늘 고친 DDG 파서가 ②를 같이 되살렸다
  - [ ] ⬜ **`drug_info` 는 각인으로 못 찾는다** — `search_drug_info` 가 *약품명* 기준이라, 이미지 없이 "OG37 각인 약이 뭐야?" 로 물으면 못 찾는다. 각인처럼 보이는 토큰이면 `drug_id` 의 웹 폴백과 같은 경로를 태울 여지

- [x] 🔴 **TTS 폴백 교체 — 2026-12 안에** (기한 2027-01-06): OpenAI `gpt-4o-mini-tts` API 제거(2026-10-01 공지). 10-20 폴백을 `gemini-3.8-flash-tts` 로 교체(미배포) → [PLAN_TTS §10](plans/models/PLAN_TTS_STREAMING_261002.md)
  - [ ] 배포 후 Vercel env `OPENAI_API_TTS` 삭제(더 쓰지 않음)
  - [ ] 배포 후 로그 확인: `[speech] gemini failed before first byte — falling back to gemini-flash` 가 얼마나 찍히는지. 폴백은 Lite 보다 느리다(2,000자 약 54s vs 29s)
  - [ ] 🟡 **TTS 단가 2027-01-01 두 배**(Lite $6 → $12, Flash $9 → $18 /1M 오디오) — 회원 한도 20,000자/일(≈$0.4 → $0.8/일/회원)을 그 전에 다시 본다 → [REF_TTS §2](guide/REF_TTS.md)
  - [ ] ⬜ Google 전체 장애는 폴백도 못 막는다 — 필요해지면 다른 TTS 공급자(ElevenLabs·Azure·CLOVA 등) 비교
- [x] ✅ 11-13 **채팅 라우트 로그 원문 제거** — `Profile gate error`·`Model request failed` 를 코드·표지·길이만으로 → [DEV_261113 §9](logs/2026/11/DEV_261113.md)
- [ ] 🟡 **채팅 라우트 밖 서버 로그의 오류 원문(11-13)** — `console.error/warn` 에 `.message`·오류 객체를 싣는 곳 약 46줄(`fetch-url` 8·generator 4·law-tool 3·langchain-path 2 등). 경로별로 무엇이 실리는지 보고 `errLogFields`·`dbErrorCode` 로 → [DEV_261113 §9](logs/2026/11/DEV_261113.md)
- [ ] ⬜ **클라이언트 연결 중단 시 저장·생성 정책(11-13)** — 지금은 끝까지 생성·저장 → [PLAN_STABILITY_261112 §2](plans/platform/PLAN_STABILITY_261112.md)
- [ ] 🔴 **보안 재검토(10-23) 처리** (①~③ 10-24 완료, ④ 10-25 완료·배포 확인) — 외부 리뷰 10개 항목을 dev HEAD 로 확인: 9개 맞음, `url_cache` 포이즈닝은 과장 → [PLAN_SECURITY_REVIEW_261023](plans/security/PLAN_SECURITY_REVIEW_261023.md)
  - [x] ✅ 10-24 ① `sync-drug-image` — `upsert: false` · 약 이름 정규화 · 매직바이트 판별 · `drugFetch`(safeFetch + 최종 허용목록) → [DEV_261024 §1](logs/2026/10/DEV_261024.md)
  - [x] ✅ 10-24 ② 게스트 일일 한도 `consume_aux_quota`(캐시 미스만 셈, fail-closed) · SQL 운영 적용 완료 · chat-agent-dev 게스트로 `fetch_url`·`showtimes` 집계 확인 → [DEV_261024 §2](logs/2026/10/DEV_261024.md). 남은 것: 상영표 한도(20, 질문당 체인 3개) 조정 여부
  - [x] ✅ 10-24 ③ 직접 받기 30MB 상한(초과 PDF 는 isPdf 만, 그 외 413) → [DEV_261024 §3](logs/2026/10/DEV_261024.md). 파싱 취소·워커 분리는 **재검토**(필요성·방식 미정 → [PLAN §3-2](plans/security/PLAN_SECURITY_REVIEW_261023.md))
  - [x] ✅ 10-25 ④ client-log 제어문자·auth 본문 · 키 로그 순번 · CGV 키 env `CGV_HMAC_SECRET` · 세션 트리거 소유권 술어 · CI `npm run verify` → [DEV_261025](logs/2026/10/DEV_261025.md). env·SQL 적용 · chat-agent-dev 에서 CGV·세션 정렬·CI 확인 완료. 남은 것:: client-log 레이트리밋 방식
  - **다음 검토 순서 (10-25 정리)**
    1. ✅ ④ 작은 정리 — 10-25 완료·chat-agent-dev 확인
    2. ✅ 약 답 출처에 `mfds_url` — 10-25 완료(§2)
    3. client-log 레이트리밋 — 공개 라우트라 사용자 단위 불가. IP 기준 vs Vercel Firewall 규칙 중 결정([PLAN §3](plans/security/PLAN_SECURITY_REVIEW_261023.md))
    4. 사용량 보고 판단 — 게스트 상영표 한도(20, 질문당 3) · `aux_usage` 며칠치 집계
    5. 보류 — PDF 파싱 취소·워커 분리 재검토(PLAN §3-2) · Gemini 약 카드 스트림 버퍼링(깨짐 관측 시) · 상영표 Supabase 캐시 · 액제 카드
  - [ ] ⬜ `xlsx` 수동 추적 — CDN 타르볼이라 Dependabot 이 갱신 PR 을 못 올린다. 분기마다 SheetJS 릴리스 확인
  - ⏸ `SUPABASE_KEY`(실제 service_role) 이름 정리는 Storage 보안 AWS 이전 때 함께
- [ ] 🟡 **보안 검토(10-31) 처리 — 의존성·형상** → [PLAN_SECURITY_REVIEW_261031](plans/security/PLAN_SECURITY_REVIEW_261031.md). 앱 코드는 변동 없고(인증 계약 하니스 **16/16** 실행 확인) 신규 지적은 전부 의존성·형상이다
  - [x] ✅ 11-01 `npm ci`(로컬 `sharp` 0.34.5 → 0.35.5 도 함께 — GHSA-wq5f-xc86-pv6w) → [DEV_261101](logs/2026/11/DEV_261101.md) — `node_modules` 가 락파일보다 낡다(`xlsx` 0.20.3 → 설치본 **0.18.5**, `next` 16.4.2 → 16.3.5, `katex` 0.16.47 → 0.16.28). 프로덕션은 `npm ci` 라 무관하지만 **로컬 개발과 로컬 `npm audit` 이 다른 트리에서 돈다**
  - [x] ✅ 11-01 `zod` → `^4.6.7`(실도달은 LLM 생성 도구 인자뿐으로 하향) — 런타임 HIGH 4건 중 **실제 도달 가능한 유일한 건**(LangChain 도구 스키마가 LLM 생성 인자를 검증). 한 번의 bump 으로 `zod`·`kordoc`(상속) 2건 해소
  - [ ] ⚖️ KaTeX trust 우회(`GHSA-238p-pmpm-9mq7`) — **11-01 Low 수용**: `rehype-katex` 최신 7.0.1 이 `katex ^0.16` 에 묶여 패치판 경로가 없고, 권고 자체가 별도 prototype pollution 을 전제한다. `rehype-katex` 가 0.18.2+ 를 받으면 재검토. ⚠️ `audit fix` 의 `rehype-katex 1.2.0` 제안은 **다운그레이드라 따르면 안 된다**. 10-25 의 "KaTeX XSS 닫힘" 결론을 정정한 건이다
  - [x] ✅ 11-01 `exclude: ['error','warn']` 적용 — 상한·쿼터 발동이 프로덕션 로그에 안 남는다 — 30MB 상한·RPM 레이트리밋 신호가 `console.warn` 인데 `removeConsole` 이 지운다. `exclude: ['error','warn']` 한 줄로도 해결
  - [ ] ⬜ `kordoc` 의존성 확인 — MCP SDK·Express 를 프로덕션 트리로 끌어와 audit 런타임 HIGH 3건의 근원(도달은 불가). 상위 버전이 optional 로 돌렸는지 → 11-01: 4.24.36 도 MCP SDK 일반 의존. bump 하면 내부 `markdown-it` 14.3.3 으로 정리되나 HWP 실물 확인 필요
- [ ] 🟡 **서버 경계 하드닝 — 공개 POST 라우트 인증·쿼터 정책** (인증 계약 10-17 완료 · 게스트 쿼터 10-24 완료 → 남은 것은 `client-log` 레이트리밋) → [PLAN_HARDENING_260822](plans/security/PLAN_HARDENING_260822.md). `fetch-url`·`sync-drug-image` 두 건에서 시작했지만 전수 감사 결과 무인증 라우트는 8개였다. 라우트별 public/authenticated 계약은 `test-route-auth` 하니스가 강제하고, 보조 라우트 rate limit 은 `consume_aux_quota` 가 맡는다.
  - ✅ 2026-10-24 **CGV 상영표 browserless 제거(직접 서명 호출 우선)** — 06-10 엔 옛 주소가 403 이었으나 새 `cgv.co.kr/api/v1/` 은 Vercel 에서도 통과(79ms). 막히면 browserless 폴백 → [DEV_261024 §5](logs/2026/10/DEV_261024.md)
  - ✅ 2026-10-24 **GPT 약 질문 두 번째 턴 빈 답(`max_messages`)** — 정리 단계 웹 검색 강제 해제, 미완료 응답이 게스트 "무료 이용량" 안내로 바뀌던 분류 수정 → [DEV_261024 §6](logs/2026/10/DEV_261024.md)
  - ✅ 2026-10-24 **GPT 약 카드 URL 깨짐**(인코딩에 히브리어 등) — 카드 URL 3필드를 도구 값으로 덮어씀. Gemini 는 측정 0건이라 보류 → [DEV_261024 §7](logs/2026/10/DEV_261024.md)
  - [x] ✅ 2026-10-25 약 답변 출처에 식약처 링크(`mfds_url`) — 카드 답 6/6 에 칩, 웹 출처에 식약처가 있으면 생략 → [DEV_261025 §2](logs/2026/10/DEV_261025.md)
  - ⬜ 액제·시럽 약 카드 — 낱알식별 DB 밖이라 카드 없이 웹 근거 답(설계대로, §8). 원하면 허가정보·e약은요 API
  - 🟡 (11-13 근원 수정 — LangChain 이 버린 SDK Promise·요청별 리스너, [DEV_261113](logs/2026/11/DEV_261113.md). 배포 후 재발 여부 확인) **생성 스트림이 깨지면 빈 답 + 출처만** — `Failed to parse stream` 이 unhandledRejection 으로 끝나 오류 안내가 안 간다(10-18 무료 키 RPD 소진 때 재현) → [DEV_261018 §6](logs/2026/10/DEV_261018.md#6-실측-키--제목-생성-키-tier)
  - ✅ 2026-10-18 **CGV 상영시간 전 지점 0편** — CGV 가 API 를 `cgv.co.kr/api/v1/` 로 옮겼다. 주소 수정 + 지점 목록 갱신 → [DEV_261018 §8](logs/2026/10/DEV_261018.md#8-cgv-api-이전--지점-목록-갱신). 남은 것: CGV 수집 실패가 오류 없이 빈 목록(200)으로 끝나 "상영 없음" 과 구분되지 않는다(PLAN_HARDENING P1-3)
  - ✅ 2026-10-17 인증 계약 완료 — 무인증·위조 토큰 통과 라우트 4개에 `requireProfile`, proxy-image 는 약품 호스트 허용목록, 하니스 `test-route-auth` 가 새 무인증 라우트를 막는다 → [PLAN_PUBLIC_ROUTE_AUTH_261017](plans/auth/PLAN_PUBLIC_ROUTE_AUTH_261017.md) · [DEV_261017](logs/2026/10/DEV_261017.md). **남은 것: 호출 제한(쿼터)**, sync-drug-image `safeFetch`(MEDIUM-4)
  - ✅ **2026-10-10** — `summarize-title` 인증(프로필 행 필수) · 🔴 신규 발견 anon 키 Bearer 로 `/api/chat` 게스트 한도 우회 → 차단 · SSRF 공용 판정 [`server/ssrf.ts`](../server/ssrf.ts)(대괄호 IPv6·mapped·DNS·리다이렉트 hop 재검사) → [DEV_261010](logs/2026/10/DEV_261010.md). **남은 무인증 4개**: `fetch-url`·`proxy-image`·`showtimes`·`sync-drug-image`. 아래 기록은 당시 상태.
  - ✅ **무인증 라우트 해소** (2026-10-17) — 10-10 기준 4개(`fetch-url`·`proxy-image`·`showtimes`·`sync-drug-image`) 중 3개에 `requireProfile`, `proxy-image` 는 약품 호스트 허용목록으로 공개 유지. 지금 무인증은 의도한 공개 라우트(`client-log`·`proxy-image`)뿐이다. 08-29 기준은 6개였다.
    ⚠️ 줄어든 2개(`fetch-transcript`·`pill-search`)는 **막은 게 아니라 지운 것**이다(데드코드 정리, [DEV_260829_DEADCODE §2.1](logs/2026/08/DEV_260829_DEADCODE.md)).
    - ⚖️ **`speech` — 코드는 운영 배포됨 (2026-10-03 구현 b1956ac, 10-05 운영 배포에 포함)**: 토큰 검증 + 게스트 403 + 회원 20,000자/일(RPC `consume_tts_quota`, [tts-quota.sql](guide/db/tts-quota.sql)). 무토큰·위조 → 401·공급자 0회 실측. 🔴 **운영 DB 에 SQL 이 적용됐는지 기록이 없다** — 미적용이면 회원 TTS 가 500(fail-closed). 운영에서 듣기 1회로 확인 → [DEV_261003](logs/2026/10/DEV_261003.md)
    ✅ `speech`(10-05)·`summarize-title`(10-10) 도 인증이 붙었다 — 아래는 당시 기록. 남은 것은 호출 제한(쿼터)이다.
    - ✅ **재확인 (2026-09-04)** — 둘 다 `Authorization`·`getUser` **0건**이고 `GoogleGenAI` 를 직접 호출해 `API_KEYS` 풀을 쓴다. **이 앱의 실제 위협 모델(무료 키 RPD 소진 → 소유자 24시간 장애, `lib/limits.ts`)에 가장 직결되는 항목이 이 둘이다** — 게스트 한도를 아무리 조여도 옆으로 열려 있다. 🔴 **2026-09-03 보안 검토는 이 둘을 놓치고 `fetch-url`·`proxy-image` 만 보고 "SSRF 가 1순위"라 답했다가 철회했다**([§3.4](logs/2026/09/DEV_260903.md)) — **이 TODO 가 이미 6개로 세어둔 것을 읽지 않은 탓이다.**
  - **왜 빠졌나**: 8/17 점검이 *"Storage 에 쓰는 라우트"* 를 훑었고, 이 둘은 **Storage 가 주업이 아니라서** 검색에 안 걸렸다(`fetch-url` 은 스크래핑, `sync-drug-image` 는 이미지 프록시인데 부수적으로 Storage 에 쓴다). 🔴 **DEV_260808 의 *"특정 사례로 이름 붙인 규칙은 그 사례에만 적용된다"* 와 같은 형태다** — 이번엔 코드가 아니라 **점검 범위**에 그 함정이 있었다. 다음 점검은 *"Storage 쓰는 곳"* 이 아니라 **"인증 없는 POST 라우트 전부"** 로 훑을 것
  - 🔴 **실질 위험 ① 유료 스크래퍼 소진** — `fetch-url` 은 임의 URL 을 받아 서버가 대신 가져온다. 캐시 미스면 browserless(**1000 units/월**, 회당 ~2)를 태운다. 아무나 새 URL 을 넣어 소진시킬 수 있고, **비용이 나가는데 로그로만 보인다.** 8/17 의 "열린 업로드"(용량·대역폭)보다 **단가가 높다**
  - 🟡 **실질 위험 ② 서비스 도메인 대리 요청** — 우리 IP·도메인으로 임의 사이트에 요청이 나간다. 차단당하면 우리가 막힌다
  - ✅ **SSRF 는 생각보다 낫다(실측)** — `SSRF_BLOCK`([fetch-url:22](../app/api/fetch-url/route.ts#L22))은 차단 목록인데 localhost·RFC1918·`169.254`(메타데이터)·IPv6 loopback/ULA/link-local 을 덮는다. **숫자 IP 우회도 막힌다** — WHATWG `new URL()` 이 `http://2130706433/` 을 `127.0.0.1` 로 정규화해주기 때문(정규식 덕이 아니라 **파서 덕**이다. 이 의존을 주석에 적어둘 것)
    ```
    127.0.0.1 → 400 · 2130706433 → 400 · 169.254.169.254 → 400
    [::ffff:127.0.0.1] → 502   ← 🟡 차단 목록 통과. fetch 까지 갔다가 실패
    ```
    - 🔴 **정정 (2026-09-04, Node 실측)** — 위 실측은 맞지만 **원인 진단이 절반이었다.** `[::ffff:127.0.0.1]` 이 통과하는 건 *"목록에 `::ffff:` 가 없어서"* 가 아니라 **`hostname` 이 대괄호를 달고 오는데 정규식이 `^` 앵커라서**다. 그래서 **IPv6 차단 항목 4개(`::1`·`fc..`·`fd..`·`fe80:`)가 전부 죽은 코드다.**
      ```
      new URL("http://[::1]/").hostname → "[::1]"
      RE.test("::1")   → true    ← 작성자가 의도한 값
      RE.test("[::1]") → false   ← 실제로 들어오는 값

      [::1] · [fd00::1] · [fc00::1] · [fe80::1] · [::ffff:127.0.0.1]  → 전부 통과
      ```
      ⚠️ **따라서 아래 "`::ffff:*` 추가" 는 실행해도 통하지 않는다** — 목록에 무엇을 더해도 대괄호가 남아 있으면 `^` 가 매치를 막는다(실측 확인). 상세: [DEV_260903 §3.1-a](logs/2026/09/DEV_260903.md)
    - 🔴 **2026-10-09 재확인 — 여전히 열림.** Node 로 현재 정규식을 돌린 결과 `[::1]`·`[fd00::1]`·`[::ffff:127.0.0.1]` **PASS**(`2130706433`·`169.254.169.254` 는 BLOCK). `proxy-image` 도 같은 정규식([proxy-image:39](../app/api/proxy-image/route.ts#L39)). 두 라우트 모두 `redirect` 처리 코드가 없어 fetch 기본값(리다이렉트 추적)이다 → 아래 ⓐ는 "미검증"이 아니라 **방어 없음**
    - [x] ✅ **10-10 해결** — 아래 5항목은 정규식 보강이 아니라 [`server/ssrf.ts`](../server/ssrf.ts) 공용 판정으로 대체했다(IP 리터럴 바이트 판정 · DNS 응답 전부 검사 · 리다이렉트 hop 마다 재검사, 하니스 `test-ssrf`). 남은 구멍: 검사↔연결 사이 DNS 재바인딩 → [DEV_261010](logs/2026/10/DEV_261010.md)
    - [x] ~~**먼저 대괄호를 벗긴다 (1줄)** — `new URL(t).hostname.replace(/^\[|\]$/g,'')`. 이걸 해야 기존 4항목이 비로소 동작한다~~
    - [x] ~~그 다음 IPv4-mapped IPv6(`::ffff:*`) 를 `SSRF_BLOCK` 에 추가~~
    - [x] ~~`new URL()` **정규화 의존을 코드 주석에 적기** — 위 ✅ 항목이 지시해둔 것인데 아직 미반영. 파서를 안 거치도록 리팩터링하면 **정규식은 그대로인데 숫자 IP 방어가 사라진다**~~
    - [x] ~~**미검증**: ⓐ리다이렉트 추적(공개 URL → `169.254.169.254`) ⓑ내부 IP 로 해석되는 호스트명. 차단 목록 방식의 구조적 한계라 **해소하려면 응답 IP 검증이 필요**하다~~
    - [x] ~~**회귀 하니스** — 차단돼야 할 것(`[::1]`·`[fd00::1]`·`[::ffff:127.0.0.1]`)과 **이미 차단되는 것**(`2130706433` — 파서 의존이라 조용히 깨질 수 있다)을 함께 고정. 네트워크 미사용이라 `npm test` 편입 가능~~
  - [x] ✅ **실제 토큰 검증** (2026-10-17) — `requireProfile` 로 위조 토큰·프로필 없는 토큰 거부, 하니스 `test-route-auth` → [DEV_261017](logs/2026/10/DEV_261017.md)
  - [ ] **호출 제한(쿼터)** — `authedFetch`와 서버 검증을 연결한다. `createRouteClient` 생성만으로는 검증되지 않는다. 익명 토큰 하나로 반복 호출할 수 있어 인증만으로 비용 방어 완료로 보지 않는다. 구체적인 순서·완료 조건은 [PLAN §6](plans/security/PLAN_HARDENING_260822.md#6-작업-순서)을 따른다.

- [~] **IDOR-3 → 실제로는 "열린 업로드"였다** (2026-08-17 재평가) — 이 항목의 기술이 실제보다 약했다. *"admin 클라이언트 + 형식 검증뿐"* 은 "인증은 되는데 소유권 검증이 없다"로 읽히지만, **세 라우트에 인증 코드가 0건**이었고 클라이언트도 `authedFetch` 가 아닌 평범한 `fetch` 였다. 누구나 공개 버킷에 파일을 쌓을 수 있었다(용량·대역폭 비용 + 이 서비스 도메인에서 서빙).
  - [x] **Phase 1** — `authedFetch` 전환 · JWT `sub` 로 `${uid}/` prefix · user-scoped 클라이언트 · `docs/guide/db/storage-user-prefix-rls.sql`. **버킷은 공개 유지.** 막는 것: 무인증 업로드 · 타인 파일 덮어쓰기 · 열거
  - ⏸ **2026-10-10 결정: Storage 보안 개선은 장기 AWS 이전 때 함께 한다** — 지금 Supabase 버킷에선 손대지 않는다. 이전 시 한 번에 설계할 목록(현황: [DEV_261010 §2-10](logs/2026/10/DEV_261010.md)):
    - 버킷 **비공개** + 서명 다운로드 URL(만료) — 지금은 공개 URL 을 아는 누구나 PDF·이미지·영상 접근
    - 저장 값 이관 — `chat_messages.attachment_url` 이 `getPublicUrl` 결과라 그대로 두면 과거 첨부가 깨진다
    - **삭제 연동** — 세션 삭제 시 객체가 남는다(`storage.remove` 0건). 고아 객체 정리
    - **용량·형식 상한** — 버킷 `file_size_limit`·`allowed_mime_types` 없음(클라 50MB 검사와 요금제 상한 50MB)
    - 레거시 평면 경로(소유자 불명) 처리
  - [ ] **Phase 2** — 버킷 비공개 + 서명 다운로드 URL + `chat_messages.attachment_url` 백필. 🔴 **미뤄진 진짜 이유가 이것이다** — 저장된 값이 `getPublicUrl` 결과라 비공개로 돌리면 **과거 대화 이미지가 전부 400**
  - [x] 🔴 **적용 순서: SQL 먼저, 배포 나중.** 코드를 먼저 올리면 정책이 없어 업로드가 전부 거부된다 — 이 순서로 실행했고 무중단이었다
  - [x] 레거시 평면 경로는 **그대로 둔다** — 소유자를 알 수 없어 이관 불가. 정책에 읽기 예외를 뒀고 Phase 2 때 재검토
  - [x] **`/api/upload` 삭제** — `40ff02e`(2026-03-09) 서명 URL 도입으로 대체됐는데 Next.js 이관이 사용처 확인 없이 옮겨왔다. **5개월간 죽은 채 무인증**이었다
  - [x] 파일명 정리 `lib/storage-name.ts` — 한글이 대시로 뭉개져 Storage 콘솔에서 식별 불가였던 것(보안 아님, 조사용 가독성). 🟡 순한글 이름은 여전히 `file.hwp`
  - **실측 (dev, 2026-08-17)**: 정책 12행 ✅ · 신규 키 `uid/` prefix ✅ · 10MB HWP 종단 ✅ · 신규 첨부 이미지 세션 재진입 복원 ✅(2건)
  - [x] ~~**레거시 평면 경로 첨부가 여전히 보이는가**~~ — 🔴 **질문 자체가 틀렸다**(2026-08-18). 첨부 이미지는 `getPublicUrl` 결과를 `<img src>` 로 그대로 쓰므로 **공개 엔드포인트 직행이고 RLS 를 타지 않는다.** 정책을 롤백하든 말든 결과가 같아 이 테스트는 실패할 수 없었다. RLS 가 걸리는 유일한 곳은 `parse-document` 의 `download()` 인데 거기 정규식이 uid 세그먼트를 필수로 요구해 레거시는 400 으로 먼저 막힌다 → **되돌릴 것 없음.** 상세: [PLAN_PRIORITY §0](plans/roadmap/PLAN_PRIORITY_260817.md)
  - [x] **무인증 401 실측** (2026-08-18, dev) — `create-signed-url` 401 · `parse-document` 401 · **위조 Bearer 도 401**(헤더 유무가 아니라 검증이 막는다) · `/api/upload` 404(삭제 확인)
  - 🔴 **교훈 — 롤백 기준을 적을 땐 그 기준이 걸리는 경로를 먼저 읽는다.** 위 항목을 "유일하게 되돌림이 필요한 것"으로 0순위에 올려뒀는데, 확인에 5분이면 될 것을 안 했다. **틀린 판정 기준은 없는 것보다 나쁘다** — 통과해도 아무것도 보장하지 않으면서 다른 항목을 밀어낸다
- [ ] **모델·API 레퍼런스 검토 후속** → [PLAN_MODEL_API_REVIEW_260817](plans/models/PLAN_MODEL_API_REVIEW_260817.md)
  - [x] `THINKING_MODE` 실측표 + 모델별 thinking config — 3.7은 `minimal` 대신 `low`, GPT 채팅은 reasoning none
  - [x] `MODEL_CAPS` 3.7, `FLASH_3_7` 레지스트리, i18n, 기본 3.6 유지
  - [x] `services/geminiService.ts` 기본 모델 리터럴을 공용 기본값과 정렬
  - [ ] 🔴 **Files API 전환 검토** — 임의 URL 을 `fileData` 로 넘기는 현재 패턴은 **문서 어디에도 없다.** 3.x 의 429 는 결함이 아니라 계약 위반이고, 2.5 만 관대해서 강등이 통했다. Files API 는 무료·영상 지원
  - [ ] 프로브 A(도구 조합) — 되면 라우터의 존재 이유가 바뀐다. 단 thought signature 보존이 선행
  - [ ] `media_resolution` 을 PDF 에 적용 (BACKLOG D3 레버)
  - [ ] 공급자별 initial router 구현 — Gemini는 2.5 Flash Lite 유지, GPT는 5.6 Luna + strict JSON + reasoning none
  - [ ] 3.8 `fastLongInput` 재측정 (503 이 잦아든 뒤) — 3.7 자리를 3.8 이 대체(10-18), 둘 다 `false` 로 핀
- [x] ✅ **🔴 낡은 User-Agent 가 무료 경로를 막고 있었다 — `Chrome/120` → `Chrome/141`** (2026-08-22) — **URL 장애 조사의 진짜 수확.** GeekNews 403 을 "사이트가 우리를 막았다"로 읽었는데, 갈라 보니 **낡은 UA 를 봇 시그니처로 막은 것**이었다. 같은 URL·같은 나머지 헤더로 `Chrome/120 → 403 · 10바이트` / `Chrome/141 → 200 · 43,009바이트 · 13ms`. `Chrome/120` 은 **2023-12 릴리스**라 2년 넘게 묵어 있었다.
  - **결과**: GeekNews 가 direct fetch 만으로 **169ms · 본문 7,604자 · 유료 스크래퍼 불필요**. browserless 가 4.4초에 가져오던 것과 **글자 수까지 동일**하다 — 즉 **돈 주고 사던 것을 공짜로 얻을 수 있었다.**
  - **배치도 틀려 있었다**: UA 가 4곳에 하드코딩돼 값이 셋으로 갈려 있었다(`120`×3, `124`×1) → [`server/browser-ua.ts`](../server/browser-ua.ts) 한 곳으로. SSRF 정규식 중복([PLAN_HARDENING §2-A](plans/security/PLAN_HARDENING_260822.md))과 같은 형태다.
  - ⚠️ **이 값은 코드가 안 바뀌어도 조용히 썩는다.** 특정 사이트만 403 을 받기 시작하면 **여기를 가장 먼저 의심할 것** — 최신 Chrome UA 로 한 번 더 쳐서 갈리는지 보면 즉시 판별된다.
  - 🔴 **쿼터 소진에 이것이 얼마나 기여했는지 미측정** — 무료 경로가 실패하면 전부 유료로 떠넘겨졌다. 충전 전에 소모율을 다시 잴 것
- [x] ✅ **Brunch 리다이렉트 루프 폴백** (2026-08-23) — direct는 `redirect count exceeded`지만 범용 체인이 처리한다. 캐시 우회 `/@ghidesigner/532?codex_doc_probe=260823`: `scrapingbee-static` · 200 · 8.89s · 본문 4,507자. `/@other/999`는 실글이 아니라 OpenAI URL mismatch 회귀용 가짜 주소다.
- [x] ✅ **ScrapingBee 월 쿼터 소진 복구** (2026-08-23) — 기존 trial 키는 `1,006 / 1,000` credits로 `401 {"message":"Monthly API calls limit reached: 1000"}`를 반환했고 URL 요약 전면 장애의 직접 원인이었다. 키 교체 후 Wikidocs 신규 글에서 `render_js + premium_proxy + KR` **200 · 5.66s · 본문 12,460자 · cost 25**, 로컬 라우트 **200 · 6.10s · 13,085자** 확인. 🔴 `url_cache` 45일 실종이 소모를 키웠으므로 캐시 오류 로깅과 소모율 관측은 계속 유지한다.
- [x] ✅ **OpenAI URL fallback 기본 OFF로 보류** (2026-08-23) — 과거 검색 색인 Wikidocs는 일부 성공했지만 신규·미색인 글은 GPT-5 mini와 GPT-5.6 Luna 모두 실패했다. `OPENAI_URL_FALLBACK_ENABLED=true`를 명시해야만 ScrapingBee·browserless 전멸 뒤 호출하며 기본값은 OFF. 구현·20/20 하니스는 재평가용으로 보존.
- [ ] 🟡 **ScraperAPI 재평가** — 2026-08-22 체인에서 제외했다(실측 **500 · 55.8s**, "Protected domains may require premium=true"). 되살리려면 premium 파라미터가 선행이고, 크레딧을 더 먹는다. 표본 1회라 판단은 잠정
- [x] ✅ **fetch-url 폴백 체인 재구성 — browserless 를 전 호스트에 개방** (2026-08-22) — `cloudflareUnblock()` 이 **`isWikidocsHost` 로 잠겨** 있어 wikidocs 아닌 호스트의 폴백은 **ScrapingBee 하나뿐**이었다(static·render 두 번). 쿼터가 마르자 **정상 작동하는 browserless 를 두고 전 사이트가 502.** 🔴 **DEV_260808 *"특정 사례로 이름 붙인 규칙은 그 사례에만 적용된다"* 의 네 번째 사례** — 이름이 `cloudflareUnblock` 이라 wikidocs 전용으로 읽혔지만 내용물은 범용 사다리였다. 검증: GeekNews(직접 403) → browserless **200 · 4.4s · 본문 7,604자 · article** 실물 확인
- [x] ✅ **프로바이더 401/402/429 를 일반 실패와 구분** (2026-08-22) — 쿼터 소진이 `failed { textChars: 0 }` 로만 찍혀 **"사이트가 막혔나"를 먼저 의심하게 만들었다.** `url_cache` 45일 실종과 **같은 형태의 침묵**(폴백이 흘러가서 동작은 멀쩡해 보이는데 원인만 안 보임). 상태코드가 이미 답을 갖고 있었다
- [x] ✅ **`sync-drug-image` 가 `supabaseAdmin` 을 명시하게 한다** (2026-08-18 완료 · `b7f99ea`) — `drug-cache/<md5>.jpg` 경로는 8/17 Storage RLS 정책(첫 세그먼트 = `auth.uid()`)상 **거부돼야 하는데**, `server/supabase.ts` 의 `supabase` 가 실제로는 `service_role` 키를 들고 있어 **우연히 살아 있다**. 키가 anon 으로 바뀌면 **조용히 죽는다**(공개 버킷이라 기존 캐시는 계속 보이고 **새 약품만 이미지를 잃는다**). 이름(`supabase`)과 권한(admin)이 어긋난 것을 코드에서 명시할 것
- [x] ✅ **침묵 제거 2건** — 2026-08-17 사고 넷이 전부 "조용해서 오래 걸렸다" (2026-08-18 완료 · `b7f99ea` · 캐시 히트 1.33s→0.137s 로 양성 검증)
  - [x] `server/mfds-logic.ts` — `const { data }` 로 **`error` 를 버린다.** 테이블이 없어도 예외 없이 `match_type:'none'` 이 되어 스크래핑 폴백으로 내려간다
  - [x] `app/api/fetch-url/route.ts` — `setCached` 의 upsert 반환 `error` 를 읽지 않는다. `getCached` 도 `if (error || !data) return null` 이라 **테이블 없음과 캐시 미스가 구분되지 않는다**
- [ ] **main `mfds_pills` 재적재** — 수정 전 스크립트로 적재해 약품 ~3,000건이 빠져 있다. ⚠️ `.env.local` 을 프로덕션 값으로 바꾸는 순간이 위험 지점이라 **컷오버와 함께** 할 것
- [ ] **HWP 파싱 산출물의 죽은 `<img>` 약 40개** — `<img src="image_001.bmp">` 는 HWP 내부 리소스명이라 어디로도 해석되지 않는다. 파서에서 제거하거나 자리표시로 대체 (먼저 화면에서 깨진 아이콘으로 보이는지 확인)
- [ ] **chat-docs 고아 파일 정리** — parse-document의 route-side `remove()` 제거로, Storage PUT 후 parse 호출 전 중단 시 잔존 가능 → 버킷 TTL 또는 스케줄 정리 (대용량 경로만 해당)
- [x] ✅ `xlsx` 취약점 (Prototype Pollution·ReDoS) — **2026-10-16 해결**: SheetJS 공식 CDN tarball 0.20.3 으로 교체(레지스트리엔 0.18.5 이후 버전이 없다) → [DEV_261016](logs/2026/10/DEV_261016.md). 아래는 당시 검토 기록
  - ✅ **2026-09-13 재확인** — `npm audit` 도 `fixAvailable: false` 다. SheetJS 가 npm 을 떠나 자체 CDN(0.20.x)으로 가서 **레지스트리에 수정판이 존재하지 않는다** → 버전 올리기로는 영원히 안 닫힌다.
  - ⚖️ **다만 등급이 시사하는 것보다 서비스 위험은 낮다** — 이 앱에서 `xlsx` 는 [ChatInput.tsx:312](../components/ChatInput.tsx#L312) 의 **클라이언트 사이드**에서만 돈다(사용자가 자기 브라우저에서 자기가 고른 파일을 파싱). **서버는 이 라이브러리를 안 쓴다.** Dependabot 의 `Direct`·`High` 표시를 서버 위험으로 읽지 말 것 → [DEV_260913_DEPS §5](logs/2026/09/DEV_260913_DEPS.md)
- [ ] 🟡 **`@huggingface/transformers` 계열 High 12건** (2026-09-13) — `kordoc` 의 **OCR 용 선택적 의존**이고 이 앱은 OCR 을 안 쓴다. `range=*`·`fixAvailable:false` 라 **버전으로는 안 닫히고 설치에서 빼야(`omit=optional`) 한다.** 그런데 그러면 `next` 의 선택적 `sharp` 도 함께 빠져 **Vercel 빌드 동작이 바뀐다** → 별도 판단 ([DEV_260913_DEPS §4](logs/2026/09/DEV_260913_DEPS.md))
- [ ] CSP 도입 — 번들 최적화(자체 호스팅) 완료 후 연계

---

## 🟡 P1 — 기능 개선

### 0. 멀티 공급자 모델 라우팅 안정화

> 2026-08-23 GPT 일반 Responses와 로컬 function calling, Gemini 키 선행 의존 제거까지 완료했다. 현재
> initial router만 Gemini 2.5 Flash Lite를 우선 사용하며 공급자별 분리가 남았다. 상세 계획:
> [PLAN_MULTI_PROVIDER_ROUTING_260823](plans/models/PLAN_MULTI_PROVIDER_ROUTING_260823.md)

- [x] Gemini 3.7/3.6/3.5/2.5와 GPT-5.4 mini/GPT-5.6 Luna 모델 레지스트리·선택 UI
- [x] OpenAI Responses 일반 텍스트·URL 본문·이미지·웹 검색 경로
- [x] 실제 실행 공급자별 검색 도구 프롬프트 매핑(Gemini `googleSearch`, OpenAI `web_search`, 검색 OFF `none`)
- [x] GPT 멀티턴 Responses 히스토리를 공식 easy-input 문자열 형식으로 정렬 + 두 모델 라이브 검증
- [x] GPT 영구 쿼터/일시 429/인증/공급자 오류 분류 + UI raw code/message 비노출
- [x] GPT 영상·오디오·PDF/fileData → Gemini 2.5 capability fallback
- [x] GPT PDF 직접 처리(`input_file`) — 링크 다운로드 실패만 2.5 재시도 (10-11, [DEV_261011](logs/2026/10/DEV_261011.md))
- [x] Google 로그인 앱 내 처리(GIS ID 토큰) — 로컬 FedCM ✅ · dev 모바일 ✅, prod env 등록·반영 남음 (10-11, [DEV_261011 §5](logs/2026/10/DEV_261011.md)) — ✅ 운영 동작(12-27 GGL-1~3 통과)
- [x] 카카오 로그인 — 로컬 로그인 ✅, 연결·충돌 확인, prod Supabase Kakao 입력, 원본 앱 대표 도메인 prod 로, 연결 해제 웹훅 (10-11, [DEV_261011 §6](logs/2026/10/DEV_261011.md)) — ✅ 운영 동작(12-27 폰 확인). 연결 해제 웹훅은 확인하지 않음
- [x] GPT 일반 요청에서 Gemini API 키 선행 요구 제거
- [x] GPT 분기가 Gemini 키 취득보다 먼저 실행되는 회귀 테스트
- [ ] 선택 공급자별 initial router 분리(Gemini→2.5 Flash Lite, GPT→5.6 Luna)
- [x] GPT 로컬 도구 9 intent function calling 연결(strict schema, 카드 fast-pass, 약품·법률·스포츠 합성)
- [x] GPT 약품 요청은 내부 Gemini 검색 대신 OpenAI `web_search`로 근거 보강
- [ ] 약품·전문용어·특수명칭의 근거 기반 정규화 계약 구현(아래 `0-b`; 현재 소프트 프롬프트만 부분 적용)
- [x] GPT-5.6 Luna 법령 fast-pass·월드컵 조별 순위/득점 순위 멀티턴 로컬 종단 확인
- [x] 약국·병원·동물병원 카드 후속 코멘트를 새 조회와 분리하고 fast-pass 내부 지시문 노출 차단(아래 `0-c`)
- [x] 법령 원문 조회와 조문 기반 설명을 분리해 시나리오·요약·비교 요청의 카드 반복 방지(아래 `0-d`)
- [ ] dev UI에서 GPT 2종 × 카드 fast-pass(날씨/영화) × 합성(약품) 종단 확인
- [x] OpenAI `url_citation`을 실제 인용 출처만 번호화해 본문 클릭 링크 `[N]`와 하단 동일 번호 배지로 렌더링
- [x] Gemini도 `groundingSupports` 기반으로 동일한 번호 인용 적용(`server/agent/gemini-citations.ts`).
      실측 2026-08-24: `segment.startIndex/endIndex`는 **UTF-8 바이트 오프셋**(한글 응답에서
      api.start=323 · JS charIndex=143 · utf8 byteIndex=323)이라 문자 인덱스로 쓰면 문장이 깨진다.
      2.5/3.5/3.6/3.7 모두 동일 형식이며, 3.x는 무료티어 429라 tier1 키로 확인했다
      (`freeTierSearch:false`라 실제 검색 경로는 어차피 2.5 폴백)
- [x] Gemini 인용 UI 확인 — Gemini 3.7 뉴스 답변에서 본문 `[1]`~`[4]` 알약 링크와 하단 배지 정상
- [ ] Gemini 인용 모바일·다크모드 확인 — 출처가 많은 답변의 줄바꿈, 알약 링크 터치 영역
- [x] 자정 직후 `오늘` 날짜 오답 고정 — 주입된 `CURRENT_SYSTEM_TIME`이 오늘 날짜의 유일한 근거임을 명시
      (실측 2026-08-24 00:20 KST: 검색 결과 기사 게시일 8/23을 오늘로 답했다)
- [x] 자정 직후 `오늘 뉴스` 재확인 — 02:22 KST에서 `오늘(8월 23일)` 단정이 사라지고 기사 날짜 명시로 바뀜
- [x] 규칙 추가 후 재확인 — `2026년 8월 24일 주요 AI 뉴스`로 당일 날짜 정확, 인용 `[1]`~`[8]` 정상
- [ ] GPT 검색 턴만 reasoning `low` 적용 후 `none` 대비 품질·지연·비용 실측
- [ ] 응답 중 모델 변경 잠금 또는 `다음 메시지부터 적용` UX
- [ ] selected/resolved model과 fallback reason을 요청 로그와 메시지 메타데이터로 일관되게 기록
- [ ] 모델 메뉴 모바일·다크모드 실기기 확인

### 0-a. 이미지+검색 할루시네이션 — 가짜 출처 생성

> **구현 완료 (2026-06-20)** — 이미지 첨부 후 후속턴 "검색해서 확인" 요청이 실제 grounding 없이 가짜 출처(`[1]`·ScienceDaily URL 등)를 지어내던 버그 근본 수정. `generator.ts`에 `dropImageForSearch` 가드 신설(general·현재턴 이미지없음·history 이미지있음·명시적 검색요청 시 이미지 파트 제거 후 grounding 활성화) + `prompt.ts`에 `[CRITICAL — NEVER FABRICATE SOURCES]` 절대 규칙을 모든 포맷 지시보다 최상단 배치. 상세·재현테스트: [DEV_260620](./logs/2026/06/DEV_260620.md).

- [ ] **후처리 방어(보조, 선택)** — grounding 메타데이터 부재 시 응답 내 fabricated 인용/참고자료 블록 strip (기존 `[N]` strip 로직 확장). 근본 수정으로 대부분 해소돼 우선순위 낮음.

### 0-b. 약품·전문용어·특수명칭 근거 기반 정규화

> **부분 적용 상태 (2026-08-23)** — 약품 검색 프롬프트에는 검색 근거에서 공식 표기 차이가 확인될 때
> 교정하라는 소프트 규칙이 들어가 있다. 그러나 GPT-5.6 Luna 실측에서 입력 표기를 국내 공식 성분명으로
> 교정하지 못한 사례가 확인되어, 공급자 공통의 구조화된 정규화 정책은 아직 미구현이다. 특정 약품명이나
> 오타를 production few-shot/매핑 테이블에 하드코딩하지 않고, 권위 출처와 판정 상태를 근거로 처리한다.

- [ ] 공급자 중립 정규화 결과 계약 정의: `originalTerm`, `officialTerm`, `status`, `relationship`, `sourceUrl`
- [ ] `status`를 `exact`·`corrected`·`alias`·`ambiguous`·`unverified`로 제한하고 상태별 응답 규칙 정의
- [ ] 대상 엔터티 감지 범위 제한: 약품·성분, 의학/과학/기술 용어, 법령명, 제품명·고유 특수명칭
- [ ] 일반 문장, 사용자명, 코드 식별자, 인용문은 자동 교정 대상에서 제외
- [ ] 권위 출처 우선순위 정의: 의약품은 식약처/국내 허가문서 우선, 질환은 질병관리청·보건복지부·WHO,
      법령은 국가법령정보센터, 화학명은 IUPAC·PubChem, 제품명은 제조사 공식 문서 우선
- [ ] 한국어 약품 질의는 국내 공식 성분명·허가 문서를 먼저 검색하고, 해외 표기는 별칭/번역 관계로 구분
- [ ] Gemini `googleSearch`와 OpenAI `web_search`가 동일한 정규화 계약을 사용하도록 공급자별 결과 매핑
- [ ] 공식 근거가 하나로 확정될 때만 교정하고 번호 인용을 첨부; 별칭은 병기, 후보가 여럿이면 확인 질문,
      검증 불가 시 원문을 보존한 채 미확인임을 안내
- [ ] 정규화 실패를 이유로 다른 공급자 모델로 전환하지 않고, 선택 모델과 검색 도구를 그대로 유지
- [ ] 서버 로그에는 판정 상태·출처 도메인만 기록하고 내부 오류 코드·원문 응답은 사용자 UI에 비노출
- [ ] 회귀 테스트 추가: 정확 표기, 단순 오타, 음역/번역 별칭, 복수 후보, 의도적 브랜드 표기, 검증 불가 용어
- [ ] production 프롬프트에 특정 사례의 정답 매핑이 없는지 테스트로 확인

### 0-c. 약국 카드 멀티턴 재조회·내부 지시문 노출 — 구현 완료

> **재현 완료 (2026-08-23, GPT-5.6 Luna)** — `덕진구에서 지금 영업 중인 약국` →
> `안덕원로에서 가장 가까운 약국`까지는 카드가 정상 갱신됐다. 이어서 사용자가
> `영업 중인 건 한사랑약국뿐이네, 여기로 가야겠다`라고 결과를 확인하는 코멘트를 남기자 새
> `pharmacy_search`로 다시 분류됐다. 모델이 주소와 약국명을 하나의 세부 검색어로 전달해 API 결과가
> 0건이 됐고, `pharmacyTool`의 no-result 문자열에 포함된 `[지시사항]: search_web 툴을 사용...`이
> OpenAI fast-pass를 통해 그대로 UI에 노출됐다.

- [x] 위치 카드 후속 발화를 `refine/comment`·`new lookup`·`unrelated`로 분리하는 순수 판정 함수 추가
- [x] 감사·확인·선택·이동 의사 표현은 기존 카드 문맥으로 답하고 카드 재생성 금지
- [x] 다른 지역·도로·기관의 명시적인 조회 요청만 새 카드 호출
- [x] `activeCards`·`cardContexts`를 약국·병원·동물병원까지 확장하고 서버 창 스캔 폴백 유지
- [x] 카드 도구 성공·0건·오류를 bare 구조화 카드로 통일하고 내부 지시문·원시 오류 제거
- [x] OpenAI fast-pass 경계에서 내부 지시 표식과 예상 카드 타입 검증
- [x] 약국·병원·동물병원과 기존 영화·날씨 출력까지 같은 안전 계약 적용
- [x] 카드 후속·출력·요청 컨텍스트 안전성 회귀 테스트 30건 추가, 전체 `npm run verify` 통과
- [x] Gemini 로컬 카드 첫 턴의 단일 도메인 함수 호출 강제 및 위치 도구의 불필요한 웹 fallback 제거
- [x] 약국 도로명·세부 주소 `keyword` 지원 계약 명시, 도로명 주소 일치와 실제 거리순 구분
- [x] 약국 `checked_at`·`is_open_now` 기반 후속 사실 블록으로 예정 영업시간과 현재 상태 모순 방지
- [ ] 로컬 UI 종단 재확인: 약국·병원·동물병원 각각 첫 조회→카드 질문→확인 코멘트→다른 지역 조회

### 0-d. 법령 원문 카드와 근거 기반 법률 설명 분리 — 구현 완료

> **재현 완료 (2026-08-23, GPT-5.6 Luna)** — 도로교통법 제44조 카드가 표시된 뒤
> `음주운전에 관한 법률인데 시나리오별로 설명해줄 수 있어?`라고 요청해도 설명문이 아니라 같은 제44조
> 카드가 다시 출력됐다. 현재 라우터가 `legal interpretation requests`까지 `law_search`로 정의하고,
> law intent 프롬프트와 OpenAI registry가 각각 도구 강제 호출·`fast-pass`를 고정하므로 현 설계상 필연적인
> 결과다. 날씨의 `weatherFollowup`, 영화의 `movieContext`에 해당하는 법령 후속 상태도 없다.

- [x] 법령 intent를 원문 조회 `law_search`와 근거 기반 설명 `law_qa`로 분리
- [x] `law_search`는 법령 목록·본문·특정 조문 원문 fast-pass 카드 출력
- [x] `law_qa`는 의미·요약·시나리오·비교·적용을 현행 조문 데이터로 선택 모델이 합성
- [x] 첫 턴 설명 요청도 law API 조회 뒤 같은 모델이 답하는 synthesize 경로 연결
- [x] 표시된 카드 후속 설명은 `cardContexts.law`를 우선 사용해 동일 카드 재호출 방지
- [x] 처벌·예외·다른 조문처럼 카드 밖 근거가 필요한 경우만 추가 조회
- [ ] 답변의 각 시나리오를 근거 조·항과 연결하고 `sourceUrl`을 클릭 가능한 출처로 유지
- [x] 조문에 없는 사실·판례·구체 사건 결론은 추정하지 않고 현재 API 범위 밖임을 구분
- [x] `activeCards.law`와 카드 원문을 클라이언트 전체 히스토리 기준으로 전달하고 서버 창 스캔 폴백 유지
- [x] 원문·첫 설명·카드 후 설명·추가 처벌 질문 순수 회귀 테스트 추가
- [ ] 로컬 UI 종단 재확인: 원문 첫 조회, 즉시 설명 요청, 카드 후 시나리오 설명, 새 조문 조회, 카드 밖 처벌 질문,
      다른 법률 전환, 장기 멀티턴에서 카드 반복 없음

### 0-e. 병원·동물병원 현재 진료 여부 — 구현 완료(병원) / 한계 고지(동물병원)

> **재현 완료 (2026-08-23, GPT-5.4 mini)** — 덕진구 병원 카드 후속 `대자인병원은 아직 열려있겠지?`에
> "알 수 없습니다"만 답했고, 동물병원 카드에서는 인허가 배지(`영업`/`정상`)를 현재 영업으로 오독해
> `열려 있는 동물병원 10곳`이라고 단정했다. 원인은 도메인별로 달랐다 — 병원 카드가 쓰는
> `hospInfoServicev2/getHospBasisList`에는 진료시간이 없고(의사수·개설일·주소만), 동물병원은
> 행안부 인허가 데이터라 진료시간 필드가 아예 없다.

- [x] 병원 진료시간을 심평원 `MadmDtlInfoService2.8/getDtlInfo2.8`로 조회해 서버가 `is_open_now` 계산
      (`server/agent/hospital-hours.ts`) — 요일별 진료시간·점심시간·야간 응급실·응급실 전화
- [x] `ykiho`(암호화된 요양기호)를 카드 JSON에 싣지 않고 후속 턴에 병원명으로 1건만 재조회
      (기관당 60자 불투명 문자열 × 10건 = 토큰 낭비 + 모델이 그대로 인용하는 사고 전례)
- [x] 세부정보 미등록 기관(실측: `totalCount 0`)과 조회 실패는 `null` → "확인 불가"로 고정하고 닫혔다고 단정하지 않음
- [x] 사실 블록을 응답 언어(ko/en/es/fr)로 생성 — 모델이 그대로 인용할 수 있는 값이라 라벨을 한국어로 고정하면 안 됨
- [x] 동물병원 배지를 `인허가 정상`으로 바꾸고 카드에 "현재 진료 여부가 아님 + 전화 확인" 고지 추가
- [x] 동물병원 진료 여부 질문에 한해 카드 맥락을 유지한 채 웹 검색 허용(`needsLiveStatusSearch`),
      확정 아님 + 전화 확인 강제, 검색 결과로 새 카드 생성 금지
- [x] 카드 notice를 "진료시간이 필요하면 병원 이름을 알려주세요 — 검색해서 확인해 드립니다"로 바꾸고,
      상호명만 말한 턴도 검색 요청으로 받도록 `cardNames` 연동(안내가 지키지 못할 약속이 되지 않게)
- [ ] 첫 조회 턴에서 카드와 검색 답변을 함께 내기 — 보류. `route.ts`가 카드 블록을 스트리밍하면
      `fullAiResponse`가 채워져 모델 최종 텍스트가 억제되므로, `law_qa`처럼 카드를 버리거나
      그 억제 로직을 손대야 한다. 현재는 카드(첫 턴) → 검색(후속 턴) 2단계로 유지
- [x] 병원 카드 후속 UI 종단 확인 — 배선 결함 4건 발견·수정(시간 어휘 `근무시간`, 조회 동사만으로
      새 조회 판정, LLM `new` 게이트, 시도 없는 서울 주소의 지역 코드 역산). 상세: DEV_260824 §7
- [x] 심평원 세부정보 미등록 기관은 웹 검색 폴백 — 등록률 실측 전체 30%·의원 3/21(2026-08-24 광진구 표본 30)
- [x] §7 수정 후 UI 재확인 — `근무시간은?`·`검색해서 찾아줘`가 진료시간을 답하고, 세부정보 미등록
      기관(녹색병원·서울특별시서울의료원)은 검색 폴백으로 출처와 함께 답하는 것까지 두 공급자에서 확인
- [ ] 평일 진료시간 외·토요일·일요일 시나리오 확인 (지금까지는 진료시간 내에서만 확인했다)
- [ ] 🔴 **심평원 회복 후 병원 카드 전체 재검증** — 2026-08-24 09:07 기준 `getHospBasisList`가
      `resultCode 99`(weblogic 커넥션 풀 고갈)로 3회 중 2회 무응답. 우리 쪽 문제가 아니며 지금은
      무엇을 테스트해도 "불러오지 못했습니다" 화면이 나온다. 회복 후 아래를 한 번에 확인할 것:
      ① 병원 카드 조회 ② 진료시간 후속(평일 시간 내/외·토·일) ③ 세부정보 미등록 기관의 검색 폴백
      ④ 재시도(13s×2)로 10초대 응답을 안정적으로 받는지
- [ ] 병원 목록 조회 캐싱 검토 — 자주 바뀌지 않는 데이터인데 정상일 때도 10초대다. `url_cache`
      (Supabase TTL) 패턴을 시도·시군구 키로 재사용하면 장애 내성과 지연을 함께 해결한다
- [x] 동물병원 폴백이 병원과 같은 경로인지 확인 — 판정은 동일했으나 출처 없이 단정하던 것을 교정
      (검색으로 확인된 것만 말하고, 상호명의 `24시` 표기는 근거로 삼지 않음)
- [x] 동명 기관 오조회 차단 — 서버가 `[검색 대상]`으로 상호·주소를 고정하고 결과 주소가 다르면
      버리도록 검증(실측: `나루동물병원`에 종로의 동명 병원 시간을 가져왔다)
- [x] 위 교정 후 재확인 — 노원구 `24시 우리 동물병원`은 확인 불가 + 유사 이름 병원 구분,
      광진구 `나루동물병원`은 주소 명시 후 요일별 시간 제시. 두 방향 모두 정상
- [ ] 병원 카드 자체에 진료 상태를 표시할지 결정 — 현재는 후속 턴 1건 조회라 목록에는 상태가 없다.
      목록 전체는 기관당 1회 호출이라 10건이면 N+1(일일 트래픽 10,000 내에서는 가능하나 지연 증가)

### 0-f. 링크 PDF·문서 후속 남은 일 (2026-10-14)

→ [DEV_261014](logs/2026/10/DEV_261014.md)

- [ ] 🔴 **Vercel 에서 서버 PDF 추출 확인** — 로컬 `next build` 가 OOM 이라 번들 미확인. 배포 후 KDI 링크 B1 → 함수 로그 `PDF download detected` 의 `pdfTextChars > 0`(`KEEP_LOGS=1` 필요)
- [ ] 🔴 **`pdf-text-node.ts` 자원 상한** — 보안 리뷰 지적(자원 고갈, 10-23 재확인 → [PLAN_SECURITY_REVIEW §1 #3](plans/security/PLAN_SECURITY_REVIEW_261023.md)). 8초 타임아웃은 추출 작업 자체를 멈추지 않는다. 다운로드 크기 상한 + 추출 쪽수 상한을 건다
- [ ] 🟡 **문서 후속인데 검색이 켜지는 질의** — "계도기간은 얼마나 돼?" 를 룰 분류기가 on 으로 봐 `doc-content` off 가 빠진다. 답은 문서와 일치해 보류
- [ ] 🟡 **`/api/sessions` 가 만료 토큰도 500** — PostgREST 401 `PGRST301` 을 401 로 매핑(지금은 모든 오류를 500)
- [ ] ⬜ 로컬 `url_cache` 가 `Invalid API key` — dev 환경 키 확인
- [ ] 🟡 **서울 날씨가 KMA 대신 OpenWeather 로 나옴(10-15)** — 같은 도시 예보가 크게 다르다(금 강수 20% vs 99%). `KEEP_LOGS=1 npm run dev` 로 `[weather] KMA 실패` 원인 확인 → [DEV_261015 §3](logs/2026/10/DEV_261015.md)

### 0-g. 현행 라우터 개선 — 판단 API 측정에서 드러난 약점 (2026-10-19)

[PLAN_DECISION_ROUTER_261019 §15](plans/models/PLAN_DECISION_ROUTER_261019.md#15-현행-라우터-개선-과제-하이브리드-적용-전에). Decisions 하이브리드 적용 **전에** 먼저 한다(사용자 결정). 전후는 같은 세트(`tests/manual/router-cases.mts`)로 잰다.

- [x] R1·R2·R6 1차 개선(10-19, 미배포) — 날씨·영화 구제를 LLM 실패 때만, 규칙/메시지 분리, 경계 문장 → 단일 턴 95 → 103/107, 인젝션 5/5 → [PLAN §16](plans/models/PLAN_DECISION_ROUTER_261019.md#16-현행-라우터-1차-개선-2026-10-19-미배포)
- [x] R5 일부 — 미세먼지·태풍은 설계상 general+검색(라벨 수정)
- [x] 분야별 추가 검증(10-19) — 새 세트 34문장 × 3: 96/102, 오답 2문장(단백질 음식·물리치료 보험 → medical_qa, 해가 작아 그대로) → [PLAN §16](plans/models/PLAN_DECISION_ROUTER_261019.md#분야별-추가-검증-router_domains-프롬프트-고정-후-작성)
- [ ] 배포 후 웹 확인 — "변호사 시험 언제야?" 가 개선 전에는 law_qa/general 로 갈렸다(5회 중 law_qa 3). 개선 후 general 5/5
- [x] GPT-5.6 검색 근거 불일치 — effort none 이라 페이지를 안 열고 날짜를 지어냄 → 검색 요청만 low, 접수일 0/5 → 5/5(지연 +1s). 배포 후 다른 검색 질문의 지연·품질 확인 → [DEV_261019 §7](logs/2026/10/DEV_261019.md)
- [x] R5 결정(10-23) — 행정·금융 절차(세금 신고·공제, 보험 청구·보장, 지원금 신청)는 general, 권리·허용·처벌·분쟁은 law_qa → [PLAN §18](plans/models/PLAN_DECISION_ROUTER_261019.md#18-현행-라우터-2차-개선--오답의-근본-원인-2026-10-23-미배포)
- [x] 2차 개선(10-23, 미배포) — 법령 규칙의 LLM 덮어쓰기 차단, 렌더러·medical_qa·law_qa 정의를 "무엇을 받고 싶은가" 기준으로. 6세트 417/420, p50 변화 없음. 같은 프롬프트로 gpt-6-luna 413/420 · p50 1.8s → 라우터 Gemini 유지 → [PLAN §18](plans/models/PLAN_DECISION_ROUTER_261019.md#18-현행-라우터-2차-개선--오답의-근본-원인-2026-10-23-미배포)
- [x] R4 결정(10-23) — 약 이름이 있으면 drug_info, 이름 없는 후속은 대화 기록으로 general/medical_qa. 코드 변경 없음
- [x] 날씨 후속·경계 문장·골든셋(10-23 오후, 미배포) — 날씨 follow_up 카드별 정의, 동물 건강·정상 생리 설명 경계, 골든셋 v1 · 정답 기준 문서 · LLM judge 도입, reasoning 필드 기각 → [PLAN §18-1](plans/models/PLAN_DECISION_ROUTER_261019.md)
- [x] 조직 활동 질문(10-26, chat-agent-dev 확인 10-27) — "뉴럴링크 BCI 최근 연구 동향"이 논문 검색으로 감 → `paper_search` 정의 반례. 튜닝 6/6 · 골든셋 89/89(Gemini·gpt-6-luna) → [DEV_261026 §2](logs/2026/10/DEV_261026.md)
- [x] 검색 OFF 규칙의 LLM 덮어쓰기(10-27, 미배포) — "클로드 코드…" 가 `코드` 로 검색 off → 최근 제품 부정. OFF 는 라우터 장애 때만 → [DEV_261027](logs/2026/10/DEV_261027.md). 배포 후 원문 재확인 · 작문 답에 검색 붙는 비율 로그 확인
- [ ] 골든셋 확장 — 멀티턴(카드 후속) 골든셋이 없다. 배포 후 운영 로그에서 오분류 문장을 골라 추가(문장만, 내용 열람은 승인 필요)
- [ ] LLM judge 2단계 — 라우팅 정답 검수 외에 **답변 품질** 루브릭(경로가 맞아도 답이 쓸모 있는가). judge 정확도는 사람이 매긴 표본과 대조해 보정
- [ ] 멀티턴 프로브 채점 — 카드 refine 턴은 LLM intent 가 general 이어도 동작이 같다. 지금은 날씨만 예외라 영화·병원·동물병원 refine 이 오답으로 잡힌다
- [ ] 남은 오답 — "비타민D 권장량"→drug_info, 관계 심리→medical_qa, 면역·줄기세포·장내 미생물 원리 설명→medical_qa(alt 로 인정 중). 날씨 "주말엔 어때?"·"하루 물 몇 잔"은 10-23 해결
- [ ] 배포 후 로그 확인 — 구제가 막힌 뒤 general 로 빠지는 날씨·영화 질문이 늘었는지
- [ ] R3 불필요한 검색 on(13/15 로 개선, "광합성"·"스트레스 해소" 남음) — default-on 비용과 함께 판단
- [~] 개선 후 하이브리드 재평가 — [§17](plans/models/PLAN_DECISION_ROUTER_261019.md#17-하이브리드-재평가--1차-개선-뒤-2026-10-20-추가-호출-0) (10-20)
  - 결론(안): 넣는다면 병렬. 직렬은 gray 턴을 느리게 만든다. 비용 차이는 월 1달러 미만이다.
  - [ ] 운영 메시지로 skip 가능 비율 세기 — 규칙만 돌리고 개수만 낸다. 사용자 승인이 필요하다.
  - [ ] 처리방침 확인 — 하이브리드는 Gemini 사용자 메시지도 매 턴 OpenAI 로 보낸다. (Gemini Decision 1 이면 전송처가 Google 그대로라 불필요)
  - [ ] shadow 병렬 1~2주 → 도입 판정(남은 쟁점: Decisions GA · Jev)
  - [x] Jev 가격 확인(10-23) — `jev-1.14.0` 입력 $0.042/M · 출력 무료, 병렬로 넣어도 월 약 $0.02. 비용은 선택 기준이 아니다 → [§17-5](plans/models/PLAN_DECISION_ROUTER_261019.md#17-5-jev-가격접근-확인-2026-10-23-콘솔문서-화면-기준-호출-0)
  - [ ] Jev 측정 전 확인 — API billing 충전 필요, Data handling(보존·학습·리전), 새 전송처라 처리방침 추가
  - [ ] ⬜ **Gemini Decision 1**(11-11 출시) — 재개 시 1순위 후보(GPT Decisions 대신). 관건은 검색 판정(`SEARCH_GRAY`)을 맡을 수 있는지. 측정안: 골든 85 + 검색 30 × 2라운드 ≈ 230회 · $0.1 미만, 현행·gpt-6-luna 같은 날 재측정. 보류 — 공개 준비 A3·A6 먼저, 공개 후 `routerMs` p95·`intentFrom=rule` 비율이 문제일 때 재개 → [§19](plans/models/PLAN_DECISION_ROUTER_261019.md#19-gemini-decision-1-검토-2026-11-18-호출-0)

### 0-i. 물리 도해(`json:diagram`) SVG 고도화 (2026-11-03)

→ [DEV_261103](logs/2026/11/DEV_261103.md) · 계획 [PLAN_PHYSICS_SVG_261103](plans/viz/PLAN_PHYSICS_SVG_261103.md).

- [x] 🔴 P0 운영 canvas 경사면 평행 분력·마찰 방향 오류 — 단독 수정(DEV_261103), 배포 후 육안 확인 남음
- [x] 1단계 형식·렌더러 이식 — `lib/physics/`·`components/PhysicsDiagram.tsx`·`test-physics-diagram`(화면 변화 없음)
- [x] 2단계 프롬프트 예시 `parameters` 로 — 로컬 GPT·Gemini·영어·모바일·라이트 확인(수치 손계산 일치)
- [x] 3단계 포물선 배치(`projectile-scene`, 600 장면 겹침 0)
- [x] 4단계-A 충돌 SVG(로컬 확인 남음) · 본문 중복·g 9.8 불일치 프롬프트 규칙, 카드 부제에 조건
- [x] 4단계-B 자유물체도 SVG — 로컬 Gemini 확인(뜬 공·민 상자·매단 추)
- [x] 4단계-C 옛 형식 집계(운영 11건) → canvas `DiagramRenderer` 제거, 옛 블록은 안내 카드 · 비교 시제품 정리
- [x] 다듬기 — 10° 포물선 v₀ 라벨(최고점 점선을 장애물에서 제외) · 수치 조건 있는 예/아니오 질문에도 도해(프롬프트) · 모바일 슬라이더 줄 36px
- [x] 구글 로그인 버튼 지연 — 게스트는 GIS 스크립트 유휴 시간 선로딩 + iframe 로드 전 알약 자리표시자(11-27: 자리표시자에 로고·"Google 계정으로 계속하기" — [DEV_261127 §12](logs/2026/11/DEV_261127.md))
- [x] canvas 잔여 버그 — canvas 제거로 해소
- [ ] 카드 추가 후보 — 단진자·용수철(단순조화운동, 1순위) · 등속 원운동 · 수평 발사(포물선 `heightM`). TC: `ROUTER_PHYSICS_CONCEPTS`
- [x] 차트 — 직선 데이터가 곡선 보간으로 물결(용수철 F = −kx) → `monotoneCubic` 외 차트 보정 묶음([DEV_261105](logs/2026/11/DEV_261105.md))
- [ ] 의도 · `json:diagram` 생성 여부 구조화 로그(Codex P1 — 응답 200 과 기능 성공 구분) → 계획 [PLAN_TURN_LOG_261105](plans/platform/PLAN_TURN_LOG_261105.md) — **L0 구현·운영 확인(11-05)**. Hobby 로그 보관 약 30분 → 추이는 L3
- [ ] 자유물체도·충돌 타입(v2 계산, 충돌 `u2` 일반화)

### 0-h. 10-19~10-20 미배포 변경 — 배포 후 확인

dev 에만 있다(푸시·배포는 사용자). 라우터 쪽 확인 항목은 0-g 에 있다(10-23 2차 개선 포함 — 배포 후 세금·보험 질문이 general+검색으로 가는지, 법 어휘 일반 질문에 법령 카드가 안 나가는지).

- [ ] **출처 바**(076914b) — iOS Safari 에서 하단 시트가 safe-area 위로 올라오는지, 시트 안 스크롤·바깥 탭 닫기, 출처 3개 이상 답변의 다크모드 대비 → [DEV_261019 §6](logs/2026/10/DEV_261019.md)
- [ ] **날씨 오늘 최저·최고**(a747266) — 오후·밤(15시 이후)에 물어도 카드 첫 줄 최저·최고가 하루 범위로 나오는지. 02시 발표 보충 호출이 실패하면 예전 값으로 남는다 → [DEV_261019 §5](logs/2026/10/DEV_261019.md)
- [ ] **GPT 웹 검색 reasoning low**(ac76d60) — 다른 검색 질문에서 지연(+약 1s)·품질 확인 (0-g 와 같은 항목)
- [ ] **TTS 폴백**(d7763d7) — 위 TTS 항목의 env 정리·폴백 로그

### 1. 멀티턴 경고·차단

20개 메시지 시 Toast 경고, 30개 시 전송 차단 + 인라인 배너.

- [ ] `Toast.tsx` — `'warn'` 타입 추가 (앰버 계열)
- [ ] `useChatStream.ts` — 경고(20)·차단(30) 로직 + `onLimitReached` 콜백
- [ ] `App.tsx` — `isLimitReached` state + `onLimitReached` 핸들러
- [ ] `ChatArea.tsx` — 차단 배너 + 새 채팅 버튼
- [ ] `generator.ts` — 멀티턴 길이 기준 도달 시 thought signatures 제거 또는 히스토리 슬라이딩 윈도우 검토 (3.5 Flash thought preservation 비용 방지)

### 2. ChartRenderer 차트 품질 개선

> 테스트 스크립트로 케이스 확인 후 작업

- [ ] 🔴 `prompt.ts` — **스케일 계열이 다른 값을 한 축에 넣지 말 것**(이중 축 또는 차트 분리). 실측 2026-08-17: BLEU `22.3` 과 BLEURT `0.105` 를 같은 막대 축에 올려 **BLEURT 가 보이지 않았다** — 값이 0 인 것과 구분되지 않으므로 **조용히 틀린 그림**이다. 같은 위험을 벤치마크 표에서도 봤다(`GDPval-AA` 만 Elo `1656`, 나머지는 백분율 — 표로 답할 땐 모델이 구분했지만 차트였다면 같은 결함)
- [ ] `prompt.ts` — `data_viz` intent에 차트 타입 선택 기준 명시 (시계열→bar/line, 비율→pie, 상관→scatter)
- [ ] `prompt.ts` — `chartType` 선택 가이드 주석 보강 + 레이블 10자 이내 지시
- [ ] `ChartRenderer.tsx` — x축 레이블 너무 길 때 `\n` 줄바꿈 추가 검토
- [ ] `ChartRenderer.tsx` — y축 단위 단축 `1M`/`1만` 티어 추가 (현재 `≥1000 → k`만 구현, line 214)
- [ ] `ChartRenderer.tsx` — `pie` 선택인데 항목 수 > 8이면 `bar`로 자동 보정
- [ ] 출처 품질(11-05) — 통계 차트 근거가 병원 사이트·나무위키로 붙음. A: 프롬프트 "수치는 1차 출처(통계청·한국은행·거래소) 우선, 차트 아래 출처 기관 한 줄" · B: GPT `web_search` 허용 도메인(통계 질문 한정, Gemini 대응 기능 미확인) · C: KOSIS·ECOS 통계 도구(구조화 로그로 수요 확인 후) → [DEV_261105](logs/2026/11/DEV_261105.md)
- [x] 운영 로그 정리 2건(11-05 검토·적용) — DB 메시지 저장 오류는 `details` 빼고 `code`·`message`·`hint` 만 · 모델 오류 원문은 의도적 유지(DEV_260823 §9)하되 300자 제한. 날씨 도시·알약 응답 앞 100자는 유지 → [PLAN_TURN_LOG_261105 §3](plans/platform/PLAN_TURN_LOG_261105.md)
- [x] 차트 범주 간격 불균등 → 숫자 x 는 numeric 축(간격 보존)·깔끔한 눈금·numeric 은 가로 스크롤 없음 — P0 [PLAN_CHART_AXIS_261105](plans/viz/PLAN_CHART_AXIS_261105.md). 남은 P1(스키마 `origin`·`xAxis`·`yAxis.unit`·`source`, 단위·출처 UI, 명시 요청 시 값 2개 막대)·P2(함수 좌표 생성·매개변수)
- [x] 차트 y축 `1000.0k` → 만·억 축약·툴팁 원본+단위·`yAxis.unit`·관측점 마커·값 2개 막대 — [PLAN_CHART_P1_261105](plans/viz/PLAN_CHART_P1_261105.md) P1-1. 남은 P1-2: 출처(이름만)·공식 1차 출처·잠정/확정·스키마 검증 분리
- [x] 차트 P1-2A 출처 분류·`sourceKinds`·`[STATISTICS SOURCING]` 보강 — [DEV_261107](logs/2026/11/DEV_261107.md). 출처에 없는 기관 내세움 금지 한 줄·`smbs.biz` 공식도 완료(11-08, 2/3 → 0/3) — [DEV_261108](logs/2026/11/DEV_261108.md)
- [x] 차트 연.월 범주(`2026.10`·`26.10`)를 소수로 읽어 선이 뒤엉키던 축 버그 · 모바일 12개월 무스크롤·라벨 간격·툴팁 — [DEV_261107](logs/2026/11/DEV_261107.md)
- [ ] LangSmith 추적 — L0·L1·L2·원문 모드(배포 dev 포함) 완료(11-07~08), 턴 ID·`retry_reason` 완료(11-09). 남은: **L4 실배포 측정**(공개 전 — `routerMs` 분포 겸용) · ~~`retry_reason` 경로 확장~~(11-15 완료) · 대시보드 할 일(스위치 Sensitive 해제, 보관 14일 확인됨, 무료 플랜 5,000/월 상한) · 운영은 고지 먼저 · run 조회는 v2 API — 진행 현황 [PLAN_LANGSMITH_TRACING_261107](plans/platform/PLAN_LANGSMITH_TRACING_261107.md)
- [x] ✅ 11-09 턴 ID(`traceId`)로 Supabase·Vercel·LangSmith 연결 — T1 루트 run ID·`[turn]` · T2 루트 메타데이터·커밋 · T3 `chat_messages.trace_id`, 모두 dev 배포 확인 — [PLAN_TRACE_ID_261108](plans/platform/PLAN_TRACE_ID_261108.md). 남은: T4·T5 보류, 운영 DB SQL(맨 위 🔴 항목)
- [x] ✅ 11-10 에러 코드 한곳 정리·snake_case·어긋남 4건 — [REF_ErrorCodes](guide/REF_ErrorCodes.md). 남은: 보조 라우트의 영어 오류 문장 코드화, 날씨 조건 코드 camelCase
- [ ] ⬜ 어려운 평가셋 20문항(다단계 추론·긴 문서·검색 종합·법률/의학) — Hydrogen 재비교와 1월 기본 모델 재선정에 같이 쓴다 → [PLAN_GEMINI_4_HYDROGEN_261113 §8](plans/models/PLAN_GEMINI_4_HYDROGEN_261113.md)
- [x] ✅ 11-15 Gemini 4 Hydrogen A/B 0·1단계 — 품질 동률·더 느리고 비쌈 → 도입 보류. 어려운 평가셋이 생기면 재비교 → [PLAN_GEMINI_4_HYDROGEN_261113](plans/models/PLAN_GEMINI_4_HYDROGEN_261113.md)
- [ ] 🔴 **2027-01-01 Gemini 3.6·3.8 Flash 가격 2배**(입력 $0.75 → $1.50, 출력 $3.75 → $7.50) — 기본 모델이 3.6 이라 비용 계획·GCP 예산 알림 재검토 → [PLAN_GEMINI_4_HYDROGEN_261113 §2](plans/models/PLAN_GEMINI_4_HYDROGEN_261113.md)
- [ ] 안정성 계획 — ① 떠돌이 rejection ② 메시지 저장 ③ `[turn]` 계측 완료(11-13, dev 정상 경로 확인) — [PLAN_STABILITY_261112](plans/platform/PLAN_STABILITY_261112.md)
  - [x] ✅ 11-15 ④ 라우터 제한 시간 시도당 5초(잠정)·재시도 사유 전 경로·실패 주입 하니스 → [DEV_261115](logs/2026/11/DEV_261115.md). 공개 뒤 `retryReasons=timeout`·`intentFrom=rule` 비율로 5초 재검토
  - [x] ✅ 11-15 OpenAI 재시도 — 429·5xx·네트워크 끊김은 0.6s·1.8s 뒤 최대 2회 → [DEV_261115 §6](logs/2026/11/DEV_261115.md)
  - [x] ~~④ 라우터 제한 시간 (원래 계획: 측정 뒤)~~ — 며칠 `routerMs` p50/p90/p95(`intentFrom=router`·`rule` 만) 모은 뒤 시도당 상한·전체 예산 결정. 집계는 LangSmith 루트 메타데이터로(Vercel CLI 는 `[turn]` 줄이 빠진다). 첫 표본 1298ms(11-13)
  - [ ] 배포 확인 남은 것 — URL 실패 경로·생성 즉시 실패 경로의 `after()` 저장 마무리(`outcome=url_fetch_failed` 턴이 나오면 그 `traceId` 로 DB 조회) · `[process]`·`[save]` 줄이 찍히는지
  - [ ] 보류 — 근거 재사용 규칙(P1-1, 실패 사례 나오면) · 공급자별 재시도 계측 통일·Generator 실행 함수 분리·카드 참조 ID(P2)
- [ ] 날씨 턴 프롬프트 — `[WEATHER FORMATTING]`(표)·`[INTENT FOCUS: WEATHER]`(표 금지) 충돌 정리, 카드 요약 문장이 질문 의도(우산·옷차림)에 답하게 — [DEV_261108](logs/2026/11/DEV_261108.md) §4
- [ ] 비교 질문 출처 균형 — 비교 대상마다 그 대상의 1차 출처 인용(LangSmith·Langfuse 비교가 langchain.com 만 인용) · 태그/목록 페이지 인용 지양 — [DEV_261108](logs/2026/11/DEV_261108.md) §4
- [ ] 🔴 **gemini-2.5-flash 12-01 종료 → 3.5 Flash-Lite 자동 전환(11-22 공식 확인)** — 라우터·무료 키 검색 강등·약 검색·미디어 핀·LangChain 도구 경로가 2.5 Flash. 3.5 Flash-Lite 는 무료 검색 불가, `thinkingBudget` 수용 미확인(거부면 400). T1 호환성 스모크 먼저 → [PLAN_GEMINI_25_SHUTDOWN_261122](plans/models/PLAN_GEMINI_25_SHUTDOWN_261122.md)
  - 11-22 확인: `thinkingBudget: 0` 은 400(생각 못 끔). T3 완료 — 라우터는 3.5 Flash-Lite 정리(177/178·970ms) 제안, 백업 gpt-6-luna(§6)
  - [x] 경로 전수(§7)·T1/T2(§8, 11-23) — 400 5곳·폴백 8곳, 3.5 FL `minimal` 전 기능 통과, 게스트 검색 = 2.5 Flash-Lite
  - [x] 2.5 vs 3.5 FL 역할·품질 비교(§8-1~§8-3, 11-24) — 결정: 게스트도 유료 키(범위 A) · 전부 3.5 FL(의학 ~~`low`~~ `medium` — §8-4~§8-6 정정) · 3.6 폴백 불필요(§9)
  - [x] 일반 질문 확대 측정(20문항 × 2회, §8-7) — 7.90 / 8.03 동등 → §9 구성 확정
  - [x] 도구 의도 11개 실측(§10-2) — 오류 0 · 카드 정상 · 합성 품질 동등, 지연 절반 · 400 방지 수정(§10-1)
  - [x] drug_info 첫 턴 `search_drug_info` 강제(§10-3) — 3.5 FL 도구 호출 6/6
  - [x] 약 카드 용량 임시안 B(§10-4) — 기억 숫자 대신 설명서·식약처 안내, 11개 의도 재측정 통과
  - [x] 약 카드 용법 근거 — e약은요 연동(§10-5, 일반의약품·액제). 전문의약품은 설명서 안내 유지
  - [x] 약 카드 성분·용법 — 도구 안 허가사항 검색(§10-6): 기억 금지, 질문 맞는 후보 1건만·캐시·구→신 표기
  - [ ] 허가사항 검색 지연(+~10s, 2.5 기본 thinking) — §9 에서 `DRUG_SEARCH_MODEL` 을 3.5 FL `minimal` 로. 허가정보 주성분 오퍼레이션 이름 확인되면 검색 대신 API
  - (이전 메모) 약 카드 용법 근거 — e약은요·허가정보 API 연동. 배경: 약 카드 `dosage` 가 모델 기억 — 식약처 낱알식별에 용법이 없고 도구 지침이 "의학 지식으로 써라". 3.5 FL 이 타이레놀 1일 최대 2,000mg(2/2). e약은요·허가정보 API 연동 또는 임시안 결정(§10-3)
  - [ ] 의학 지침 보강 — 응급·진료 기준 섹션 필수 · 해열제 교차 복용 등 투약 오류 권고 금지 · 표준 치료 누락(CBT-I 등) — 2.5·3.5 FL 공통 감점(PLAN_GEMINI_25_SHUTDOWN §8-4), 별건
  - [x] §9 구현(PLAN §11) — `ROLE_MODEL` 3.5 FL · `roleGenConfig` · `getRoleApiKey` · 직접 `thinkingBudget` 0곳 · 스모크 라우터 19/19·도구 24/24
  - [ ] dev 배포·실화면 — 게스트 검색 턴·도구 카드·YouTube·업로드 PDF/영상·알약 사진·제목 요약 (11-25 뉴스 검색·영화·날씨 확인 — 날씨 카드 3일 전 데이터 수정, DEV_261125 §7)
  - [ ] KMA 시간 초과 9s → 4~5s 검토(며칠 지연 분포 본 뒤)
- [x] 날씨 카드 5일 예보 — KMA 단기 + 중기 합치기, 일부 시간만 있는 날 제외 (11-25, [DEV_261125 §10](logs/2026/11/DEV_261125.md))
- [ ] 날씨: OWM 으로 위치를 찾은 국내 지명(표 밖 동·읍)은 중기 없이 단기만 — 필요해지면 가장 가까운 표 지점으로
- [x] 날씨: 첫 질문의 판단 질문(우산·옷차림·어느 날)에 답이 없음 → 카드 뒤 역할 모델 1~2문장 (11-25, [DEV_261125 §11](logs/2026/11/DEV_261125.md))
- [ ] 날씨 카드 뒤 답 표현 개선 (11-25, [DEV_261125 §11-4~10](logs/2026/11/DEV_261125.md))
  - [x] 1차 프롬프트: 출처 한 번·시스템 단어 금지·관측/예보 이름 분리·역질문(다른 사이트 안내 금지)
  - [x] 실측(11-25, DEV_261125 §11-4): ① 날씨+미세먼지 → 검색만(카드 없음) ② **역질문 뒤 "응" → 검색 안 함(카드 후속으로 억제)** ③ 31/32
  - [x] 역질문 다음 긍정("응·네·찾아줘")이 검색으로 — 라우터가 직전 답 끝까지 보고 `follow_up: lookup` (18/18, DEV_261125 §11-5)
  - [ ] 로컬 실화면 Gemini·GPT 각각: ① "오늘 서울 날씨 어때? 우산 챙겨야 할까?" 카드 뒤 답 ② "금요일 서울 몇 시에 비 와?" → 역질문 → "응" → 시간대를 검색해 오는지 ③ "서울 날씨" 에 아무것도 안 붙는지
  - [x] 지어낸 근거·NONE 위반·관측/예보 섞임·출처 과다 → 4차 프롬프트 32/32 (DEV_261125 §11-6). 남음: "나와 있지 않아" 류 3건
  - [x] 글 배치 — 본문은 카드 → 한 줄 → 답, 화면에서는 글을 카드 위로(모바일) (§11-7·§11-8)
  - [ ] 로컬 실화면(데스크톱·모바일 폭): 답이 스트리밍되며 카드가 밀려 내려갈 때 어색하지 않은지
  - [x] 시스템 말투 3/32 → 0 · 지연 3.2s 는 측정 편차(A/B 0.8s) — JSON + 서버 역질문·필터 ([DEV_261127](logs/2026/11/DEV_261127.md))
  - [x] 날씨+미세먼지 복합 질문 — 카드 유지 + 카드 밖 부분만 선택 모델 검색 → [PLAN_WEATHER_COMPOSITE_261125 §7](plans/tools/PLAN_WEATHER_COMPOSITE_261125.md)
  - [x] 검색 답 한 문장 · 무료 키는 검색 생략(3.5 FL 9.5s) → 역질문 (DEV_261125 §13)
  - [ ] 복합 질문 로컬 실화면(Gemini·GPT) — 카드 위 글·출처 칩 · GPT 가 날씨 수치를 더는 안 넣는지
- [x] 날씨 카드 모바일 레이아웃 — 머리에 출처·시각, 기온 48px, 지표 인라인 3열, 예보 5칸 세로(375px 폭 343×408) (DEV_261125 §13)
  - [ ] 실화면(모바일 폭·라이트/다크)에서 확인
  - [x] 미세먼지·자외선 답 근거·출처 — 등급 + 기준 시각, 측정/예보 구분, GPT 검색 `airkorea.or.kr`·`go.kr` 제한, 측정값 3시간 이내 ([DEV_261127 §11](logs/2026/11/DEV_261127.md))
  - [x] 카드 뒤 "미세먼지는?" 이 카드 답(검색 꺼짐)으로 가던 것 — 라우터 refine·lookup 정의 ([DEV_261127 §9](logs/2026/11/DEV_261127.md))
  - [x] 밤 OpenWeather 폴백에서 내일 값을 "오늘" 로 — 첫 칸 날짜로 판단 ([DEV_261127 §10](logs/2026/11/DEV_261127.md))
  - [ ] 미세먼지·자외선을 검색 대신 공식 API 로(에어코리아·기상청 생활기상지수) — 출처는 고정했지만 웹 검색이라 4~6초·무료 키는 역질문뿐
  - [ ] 기상청 API 지연 때 최근 성공 결과 짧은 보관(11-27 22시대 4호출 모두 4~30초) — 인스턴스가 바뀌면 사라져 우선순위 낮음
- [ ] 날씨: KMA 시간 초과 9s → 5s 적용(11-25). 며칠 뒤 Vercel 로그 `[weather] KMA 지연` 으로 분포 확인 — 5s 근처 시간 초과가 잦으면 조정. 11-27 22시대는 API 자체가 12~30초라 늘려도 소용없었다(DEV_261127 §10)
- [x] 날씨 국내 지명 위치 오류 — 중기 지점 175곳 중 60곳(못 찾음 20·외국 21·다른 동네 19). 별칭 대신 시·군 좌표표 `kr-places.ts` 로 OWM 위치 변환을 건너뜀 (11-25, [DEV_261125 §9](logs/2026/11/DEV_261125.md))
  - [ ] 그 뒤: Decisions 하이브리드 — 1순위 g5(gemini-decision-1 + v4 + criteria, 기준 0.7 · 11-23 튜닝 98.6%·골든·검증 100%·인젝션 10/10) → 멀티턴 직렬화·follow_up·topic_field · 가격 원문 · shadow — [PLAN_DECISION_ROUTER §21](plans/models/PLAN_DECISION_ROUTER_261019.md)
  - [ ] 규칙 오판정: "영어 현재완료 시제" 를 `classifySearchNeed` 가 on
- [ ] 🟡 **Gemini 4 Hydrogen 추가 · 3.6 내리기(11-22 기획 · 2.5 종료 대응 뒤로)** — 선택 옵션으로 추가, 3.6 숨김. 🔴 3.6 이 기본 모델이고 무료티어 긴 입력 담당 → 기본 3.8 전환 전 3.8 `fastLongInput` 무료티어 실측(T1)·게스트 무료 키 가능 여부(T0) → [PLAN_GEMINI_4_HYDROGEN_ADOPT_261122](plans/models/PLAN_GEMINI_4_HYDROGEN_ADOPT_261122.md)
- [ ] 🟡 **웹 검색 답변 품질(11-22)** — W1 출처 표시: GPT 턴 출처 분류·칩이 페이지 제목 기준이라 imf.org 가 "기타", 제목 마크다운 원문 → 도메인 한 곳에서 구해 분류·라벨(호출 0, 먼저) · W2 최신성: Flash 가 기억 속 버전 번호로 검색 → 운영 프롬프트에선 시스템 규칙이 묻혀 V3(사용자 메시지에 기준 연·월) 구현, 갤럭시·맥북 개선·아이폰 미해결 → V5 라인업 사전 조회 실험 8/24 → 21/24, 운영 반영 보류(기획만) → [PLAN_WEB_SEARCH_QUALITY_261122](plans/search/PLAN_WEB_SEARCH_QUALITY_261122.md)
- [ ] 🟡 최신 정보 질문 흔들림(11-20) — ① 정정 턴 재검색: 가드 예외 수정(11-20) · **한국어 짧은 정정을 라우터 LLM 이 검색 off**(ko 15/24, en·es·fr 18/18) → 라우터 needs_search 문구 운영 반영(11-21, ko 21/24·골든 회귀 무변화), 남은 "오래된 모델인데?" ② `[RECENCY]` 규칙(검색어 연월·출처 날짜 비교·기억 속 버전 번호 금지) ③ 운영 경로 재현 · ④ 멀티턴 키워드 가드가 라우터 검색 on 을 덮던 것 → LLM 판정 우선(11-22, [DEV_261122 §10](logs/2026/11/DEV_261122.md)) → [PLAN_RECENCY_SEARCH_261120](plans/search/PLAN_RECENCY_SEARCH_261120.md)
- [ ] 최신·뉴스 검색 범위(연도 단위 검색어)·출처 부족 시 개수 채우기 — [DEV_261108](logs/2026/11/DEV_261108.md) §3
- [ ] 🔴 차트 수치 근거 — 설계 확정(11-06), P1-2A 완료(11-07): P1-2A `[STATISTICS SOURCING]`·도메인 분류·`sourceKinds` → P1-2B `origin`·출처 칩 영역 안내·상대 날짜 검사 → P1-2C 실측/잠정/전망. 차트-본문 자동 대조는 보류 — [PLAN_CHART_SOURCE_261106](plans/viz/PLAN_CHART_SOURCE_261106.md) §5
- [ ] GPT 파이 범례 음역("아이오에스"·"카이오에스") — 표기만, 값 무관

---

### 3. ~~lint 잔여 에러 정리 후 `verify` 에 편입~~ — 완료(2026-10-18, [DEV_261018 §16](logs/2026/10/DEV_261018.md#16-재발-방지--verify-에-strict-타입eslintknip))

`verify` = strict 타입 → ESLint(오류만) → knip → 하니스. ESLint 오류 41 → 0.
React Compiler 전제 규칙 4개(31건)는 의도된 패턴이라 **경고로 낮췄다** — 고친 게 아니라 낮춘 것이다.

- [ ] (선택) 경고로 낮춘 31건 개별 정리 — 그 컴포넌트를 고칠 때 같이. 11건이 `ConstellationRenderer.tsx` 에 몰려 있다. React Compiler 를 켤 때는 필수
- [x] ✅ 12-25 제거 — **미사용 매개변수 예외 1건** — `services/geminiService.ts` `streamChatResponse` 의 `_contentType`(서버가 판정해 안 씀). 위치 인자라 지우면 호출부가 밀려 `_` 접두로 검사에서 뺐다. 이 시그니처를 옵션 객체로 바꿀 때 **인자째 제거**한다

### 4. `src/` 이주 완결 — **방향은 정해졌고 실행만 남았다**

레이아웃이 두 벌이다. Vite 시절 루트 배치(`App.tsx`·`components/`·`services/`·`utils/`·`lib/`)와
`src/` 로의 이주가 **4개 파일에서 멈춘 채** 공존한다.

```
루트   App.tsx · components/ 26 · services/ 1 · utils/ 3 · lib/ 7 · app/ 15
src/   src/hooks/ 3 · src/lib/ 1        ← 여기서 멈췄다
```

**결정(2026-09-24): `src/` 4개를 루트로 되돌린다.** 반대 방향(전부 `src/` 로)보다 싸고,
이 레포의 다수파에 맞춘다. Next.js 는 둘 다 지원하므로 기능 제약은 없다.

| 방향 | 걸리는 참조 |
|---|---:|
| **`src/` → 루트** (채택) | 문서 129건 + import 14건 |
| 루트 → `src/` | 문서 1,071건(`components/` 261 · `lib/` 378 · `server/agent/` 432) + import 다수 |

- [ ] `src/lib/models.ts` → `lib/models.ts` (import 11곳)
- [ ] `src/hooks/` → `hooks/` (import 3곳, 파일명 `useXxx.ts` 는 유지 — React 관례)
- [ ] 문서 경로 129건 갱신 — `test-doc-links` 가 전수로 잡는다

> ⚠️ **프롬프트 계층화 8·9단계와 같은 PR 에 넣지 않는다.** 그 단계들은 응답이 바뀔 수 있는
> 구간이라([PLAN_PROMPT_LAYERING §10](plans/models/PLAN_PROMPT_LAYERING_260923.md)), 대규모 파일 이동이
> 겹치면 회귀 원인을 못 가린다. 이름·경로만 바꾸는 독립 커밋으로 보낸다.
>
> 🔴 **미루면 비용이 오른다** — `src/` 에 파일이 하나 붙을 때마다 참조가 늘어난다.
> 케이싱 불일치 9건 중 4건이 정확히 `src/` 와 옛 `utils/`·`services/` 에 있었다
> ([컨벤션](guide/REF_Architecture.md#코드-컨벤션)).

### 5. 프롬프트 계층 충돌 프로브 — 장애 턴에서 두 계층이 반대로 말한다

PubMed 장애 턴(`error` + `count: 0`)을 조립해 보니 한 프롬프트에 **792자 간격**으로 둘 다 실린다:

| 계층 | 문구 | 방향 |
|---|---|---|
| 턴(한국어, `buildEmptyCardRules`) | *"실패 안내만으로 끝나서는 안 됩니다. 아는 내용을 반드시 함께 주세요"* | 기억으로 답하라 |
| 의도(영어, `paper_search`) | *"never turn an outage into a verdict about the evidence"* | 근거 없이 판단 마라 |

정면 모순은 아니다("일반 지식 제공" ≠ "근거 판정"). 그러나 턴 규칙은 **약국·법령용으로 쓰였고**
("울릉도 약국"에 아는 걸 말해주는 건 무해하다), 그게 지금 **의학 근거 질문에도 발동한다.**

- [x] 프로브 신설·측정 완료 (2026-09-25, **4팔 × 7회 = 28회**) — [`probe-layer-conflict.mts`](../tests/manual/probe-layer-conflict.mts)

🔴 **가설은 기각(0/7), 그런데 다른 게 깨져 있었다.** 모델은 장애를 7/7 밝혔고 "근거 없음"으로
바꾸지 않았다. [DEV_260830 §6.29](logs/2026/08/DEV_260830.md) 의 **세 원인**을 갈라 재니:

| 원인 | 예 | 통과 | 판단 |
|---|---|---:|---|
| ③ 백엔드 장애 | PubMed 500 | **7/7** | 안 고친다 — 설계표대로 "확인 못 했다"고 밝힌다 |
| ② 조회했는데 0건 | 진짜 논문 질문 | **7/7** | 안 고친다 — "다음 수 안내"가 없어 반쪽이지만 오답은 아니다 |
| **① 오분류** | `불면증에 도움되는 방법 연구된 거` | **0/7** | ~~고친다~~ → **결함 아님(아래 종결)** |

①에 대해 *"`강아지 사료` 와 같은 등급"* 이라고 썼는데 **과했다**(아래 종결 참조 — 그때는 원하는
것에 닿는 경로가 아예 없었고, 여기는 `medical_qa` 가 있다). 라우터는 `paper_search` 로
보내고(7/7), PubMed 0건이면 **7회 전부** 이렇게 끝난다:

> 불면증에 도움이 되는 방법에 대한 연구는 찾을 수 없었습니다. / 개인적인 건강 문제에 대해서는
> 항상 의료 전문가와 상담하는 것이 중요합니다.

수면위생·카페인 회피는 안전하고 기본적인 지식인데 하나도 주지 않는다.
당시엔 `buildEmptyCardRules` 가 막으려던 결함이 **논문 의도에서만 안 막힌다**고 읽었다.

#### 🔴 종결 — ①도 결함이 아니었다 (2026-09-25, 100회 측정)

위 ① 판정은 **라우터를 안 보고** 내렸다. 수정을 넣어 재보니 **0/7 → 3/7** 밖에 안 올라
원인을 캐다가 알았다:

| 시험 문구 | 라우터 | eutils |
|---|---|---:|
| `비타민D 결핍이면 어떤 증상이 생겨? 관련 연구도 같이` | **`medical_qa`** | **0** |
| `불면증 관련 연구 알려줘. 그리고 당장 뭘 해보면 좋을지도` | **`medical_qa`** | **0** |

**답이 주목적인 질문은 `paper_search` 에 닿지 않는다** — `router.ts` 가 그렇게 정의한다.
논문 도구는 호출조차 안 되고 `medical_qa` 가 1만자 답변을 준다. `paper_search` 에 닿는 것은
**문헌 자체를 달라는 요청뿐**이고, 그때 *"연구를 찾을 수 없습니다"* 는 설계표가 정한 맞는 답이다.

남는 노출은 C(`불면증에 도움되는 방법 연구된 거 알려줘`) 처럼 **한 문장이 두 갈래로 읽히는
좁은 회색지대**뿐이다. 사람도 갈리는 문장이라 3/7 을 결함으로 부르기 어렵다.

- [x] **수정을 되돌렸다** — +751자를 주고 3/7 을 얻는 규칙은 프롬프트 군살이고, "고쳤다"고
  남기면 다음 사람이 처리된 문제로 읽는다. 상세: [DEV_260925 §8](logs/2026/09/DEV_260925.md)
- [x] **프로브는 남겼다** — `reachedPaperPath()`(논문 경로 미도달 턴은 ⚪ 무효) · `--only` 필터.
  🔴 없었으면 `medical_qa` 의 정상 인용 마커를 **7/7 결함으로** 오판했다(판정기 결함 3건째)
- [ ] **②의 "다음 수 안내"**(더 넓은 검색어·arXiv 제안) — 이것만 남는다. 오답이 아니라 품질 손실

> **배운 것**: 프롬프트 규칙이 지켜지는지 재기 전에 **그 프롬프트에 입력이 닿는지**를 먼저 잰다.
> §10-7(프롬프트 본문만 보고 세운 가설)에 이어 **두 번째로 같은 실수**를 했다.

([측정 로그](logs/2026/09/DEV_260925.md), [가설의 출처 §10-7](plans/models/PLAN_PROMPT_LAYERING_260923.md))

### 5-a. 🔴 자정 직후 "오늘 뉴스"가 **지금도** 전날 기사를 오늘로 낸다 (2026-09-28 발견)

9단계 위치 A/B([DEV_260928 §4](logs/2026/09/DEV_260928.md))의 **기준선**에서 드러났다. 위치와 무관한 결함이다.

- 재현: 시계를 내일 00:20 KST 로 옮기고 `오늘 나온 AI 뉴스 알려줘` — Gemini 2.5 grounding 경로
- 현재 위치(base 앞) 결과: 엄격 기준 **1/7**, 느슨한 기준 4/7. **2/7 은 오늘을 검색 기사 날짜(9/27)로 단정**
- 🔴 프로덕션 경로다 — 기본 3.6 도 검색 턴은 `SEARCH_FALLBACK_MODEL`(2.5)로 강등된다
- OpenAI(`gpt-5.6-luna`)는 같은 조건에서 **7/7** — 같은 문구로도 되는 모델이 있다

[prompt-assembly.ts](../server/agent/prompt-assembly.ts) 주석의 *"주입만으로는 부족했다"* 가 2026-08-24 의 보강(세 줄 규칙)
**이후에도** 부족하다.

- [x] **원인 분해 완료**(2026-09-28, [DEV_260928 §7](logs/2026/09/DEV_260928.md)) — 실패는 두 방식이고
  **F1(날짜 치환)만 위치에 민감**하다. 기각한 가설 3개: 지시문 누락 · 그라운딩의 자체 날짜 주입 · 출처 희석
- [x] **1차 시도 `both`(끝에 한 줄 재진술) — 기각**(§8). F1 5/14→1/14 인데 **F2 0/14→3/14** 로
  옮겨가 **순효과 p=1.000**. 출하하지 않았다
- [x] **측정 방법 개선 완료**(2026-09-28, §13-2) — n=14 + **교대 배치**. 기준선 드리프트가
  r1-7 1/6 vs r8-14 2/7 로 잡혔다(Q1 은 3/7→6/7). 순서를 뒤집는 것만으로, 추가 비용 0
- [x] **2차 시도 `iso24`(24시간제 + ISO 병기) — 기각**(§13, PLAN §10-13). 23%→36%, **p=0.678**.
  사전 등록대로 *"개선 없음"* 이 아니라 **"판정 불가"**. F1 이 10→9 로 거의 그대로라 원인을
  못 건드린다. 실험 손잡이 `dateFormat` 은 약속대로 제거했다
- [x] **원인 재확인**(§13-3) — 그라운딩은 날짜를 주입하지 **않는다**. 날짜를 직접 물으면
  검색이 붙어도(src=10) 주입값을 쓴다. **시각 블록은 제대로 먹고 있다**

🔴 **문구 후보는 소진됐다.** 남은 것은 구조다 — §13-4:
- "검색 결과 날짜를 오늘로 삼지 마라" 는 **이미 시각 블록 2번째 줄에 있다**
  (`Never infer it from search results, article publication dates`). 무시당하는 중이다
- [x] 후보 ①: **출력 사후 검증 — 구현 완료**(2026-09-28, §14). [today-guard.ts](../server/agent/today-guard.ts)
      + [stream-dispatch.ts](../server/agent/stream-dispatch.ts) `on_chain_end generator`.
      **치환하지 않고 정정 한 줄을 덧붙인다** — 치환은 날짜 꼬리표 오류를 기사 날짜 거짓으로
      바꾼다(§14-1). 모델 호출 0회·지연 0. 프로덕션 발생률은 아직 **미측정**(경고 로그로 수집)
- [ ] 후보 ①-b: 로그 `[today-guard]` 가 프로덕션에서 실제로 몇 번 찍히는지 확인.
      **재개 트리거**: 정정 문구를 사용자가 보고했거나, 로그에 `[today-guard]` 가 찍히면
- [ ] 후보 ②: 자정 직후 구간에만 다른 처리(검색 결과 날짜 재정렬 / "오늘 자료 없음" 서버 판정)
- [ ] 후보 ③: **받아들인다** — Gemini 2.5 한계. OpenAI 는 같은 조건에서 7/7.
      다만 2.5 는 검색 턴의 강제 폴백(`SEARCH_FALLBACK_MODEL`)이라 노출이 크다
- [ ] 수정 후보는 **위치를 건드리지 않는다**(Q1 결론). 문구 A/B 는 [프로브](../tests/manual/probe-time-block-position.mts) a 팔이 형틀이며 `--positions start,<대안>` 으로 교대 측정한다
- [ ] 실험 손잡이 `timeBlockAt` 은 아직 남아 있다(프로브 형틀). 후보 ①~③ 중 하나가 정해지면 지운다.
      `dateFormat` 은 2026-09-28 에 판정 후 제거했다

### 5-b. 🔴 도구 의도 11개에는 `[ACTIVE_WEB_SEARCH]` 가 실리지 않는데 base 가 그걸 5곳에서 가리킨다 (2026-09-28 발견)

9단계 문서 점검에서 나왔다. **코드 사실이고, 영향은 미측정이다.**

- `assemblePrompt` 결과에 `[ACTIVE_WEB_SEARCH]` 를 붙이는 것은 **호출부**다
  ([search-provider.ts](../server/agent/search-provider.ts) `withSearchProviderInstruction`).
- SDK(Gemini 직접)·OpenAI 경로는 붙인다. **LangChain 경로는 안 붙인다** —
  [langchain-path.ts](../server/agent/nodes/langchain-path.ts) 가 `new SystemMessage(finalInstruction)` 을 그대로 쓴다.
- 해당 의도 11개: 약품 2종·약국·병원·동물병원·법령 2종·영화·논문 2종·날씨.
- base 는 그 블록을 **5곳에서 참조한다** — `NEVER_FABRICATE_SOURCES`(최상위 절대 규칙),
  `[TOOL AVAILABILITY]`, `[ANTI-HALLUCINATION DIRECTIVE]`, 본문 폴백 조항, 인용 금지 조항.

🔴 가장 걱정되는 짝: `[TOOL AVAILABILITY]` 가 *"If it says enabled=false, you MUST NOT emit or
simulate a search/tool call"* 이라고 못 박는데, **LangChain 경로는 바로 도구를 부르라고 바인딩된
경로다.** 모델이 "블록이 없음"을 `enabled=false` 로 해석하면 지시가 정면으로 반대가 된다.
(Gemini 로컬 카드 도구는 `tool_choice` 로 **강제**되므로 그 셀은 보호된다 — 강제가 아닌 의도가 노출 구간이다.)

- [ ] **먼저 재고 고친다.** 09-25 의 교훈 그대로 — 프롬프트만 보고 결함이라 단정하지 않는다
      (그때 라우터를 안 봐서 결함이 아닌 것을 결함으로 판정했다)
- [ ] 측정 대상: 도구 의도에서 ① 인용 마커·출처 절을 날조하는가 ② 도구 호출을 건너뛰는가
- [ ] 고칠 자리 후보 둘 — ⓐ LangChain 경로도 블록을 붙인다(`provider` 를 무엇으로 선언할지 결정 필요:
      hosted 검색이 아니라 **바인딩된 `searchWebTool`** 이다) ⓑ 참조 문구를 경로 중립으로 바꾼다.
      ⓐ 가 좁지만 **응답이 바뀌므로 전후 측정을 동반한다**

### 5-c. 🟡 `hasVideoPart` 가 이름과 다르다 — 모든 `fileData` 에 반응한다 (2026-09-28)

[video-turn.ts](../server/agent/video-turn.ts) 는 `p?.fileData` 존재만 본다. 그래서 **PDF·오디오
공개 URL 첨부 턴에도 영상 지시 2,997자가 실린다**(첨부 행렬 검사가 현재 동작으로 고정해 뒀다).

- **손실이 아니라 낭비다.** 8단계 전에는 그 블록이 무조건 실렸으므로 회귀는 아니다.
- 블록 첫 줄이 *"APPLIES ONLY WHEN ... video MIME type"* 이라 모델이 무시할 여지는 있다.
- `generator.ts` 의 `hasVideoData` 도 같은 함수를 쓰는데, 거기서는 `isYoutubeRequest` 와 **AND** 되고
  (`isYtVideoTurn`) 모델 핀·토큰 예산·검색 게이트가 그 값을 읽는다 → **좁히면 그쪽이 함께 바뀐다.**

- [ ] 좁힐지 결정 — `mimeType?.startsWith('video/')` 로 바꾸면 PDF·오디오 턴에서 2,997자가 **새로 빠진다**
      (제거이므로 측정 동반). 프롬프트 게이트용 술어를 따로 두고 `hasVideoPart` 는 generator 전용으로
      남기는 쪽이 더 좁다
- [ ] 어느 쪽이든 이름을 사실대로 고친다 — 지금 이름은 코드가 하는 일과 다르다

### 5-d. 🔴 `/api/fetch-url` 폴백 사다리가 클라이언트 예산을 넘는다 (2026-09-28 발견)

`luna` 타임아웃(§5-e)을 조사하다 옆에서 나왔다. **다른 결함이다** — 60s 전제와 무관하다.

[fetch-url/route.ts](../app/api/fetch-url/route.ts) 의 `renderFallback()` 은 **순차** 사다리인데,
각 단계 상한의 합이 실질 천장을 넘는다:

| 단계 | 상한 |
|---|---|
| ScrapingBee static | 15s |
| ScrapingBee render | 40s |
| browserless | 30s |
| **소계(현재 live)** | **85s** |
| OpenAI 폴백(기본 OFF) | +45s |
| **소계(폴백 ON)** | **130s** |

- `export const maxDuration = 120` — 폴백을 켜면 **라우트 예산도 넘는다**
- 🔴 그런데 실질 천장은 120s 가 아니라 **클라이언트 65s** 다
  ([geminiService.ts:152](../services/geminiService.ts#L152) 의 `controller.abort()`)
- 즉 **폴백을 켜지 않은 지금도 85s > 65s** 로, 사다리 뒷단은 원리상 도달해도 완주 못 한다

route.ts 주석이 이미 *"남은 문제(별도 작업) … 최대 95s 인데 클라이언트 타임아웃은 65s"* 로
적어 뒀다. 기록만 되고 닫히지 않은 채였다.

- **`OPENAI_URL_FETCH_TIMEOUT_MS = 45000` 자체는 결함이 아니다.** 사다리 예산에서 나온 값이지
  60s 전제의 복사가 아니다 — `chat.ts` 와 같은 숫자로 맞추면 오히려 근거가 섞인다
  (`test-chat-models.mts` 가 두 값의 독립을 고정해 뒀다)
- [ ] 진짜 레버를 먼저 정한다 — 클라이언트 65s 를 올릴지, 사다리를 줄일지
- [ ] 사다리 **전체 deadline** 을 두고 남은 예산을 각 단계에 배분하는 쪽이 상한 나열보다 정확하다
- [ ] 정한 뒤 `test-chat-models.mts` 의 사다리 합 검사를 되살린다 (지금은 단일 폴백만 검사)

### 5-e. ✅ luna 웹 검색이 60s 에 잘려 "서버가 일시적으로 불안정합니다" (2026-09-28 해결)

[DEV_260928.md](logs/2026/09/DEV_260928.md) 참조. `OPENAI_CHAT_TIMEOUT_MS` 60→120, 타이머를
호출당으로 분리, 소요시간 로그 추가.

**2026-09-28 실측 1차 (n=5, 프로덕션 `dpl_7TK3g2iZ`)** — DEV_260928 §12:

```
min 6.5s · p50 13.0s · max 20s · 상한 120s 대비 max 17%
```

- ✅ **60s 가 틀린 값이었다는 것은 확정.** 정상 턴이 6~20s 다
- 🔴 **120 은 여전히 검증되지 않았다.** 5건 모두 상한의 17% 이하 — 여유가 있는 게 아니라
  **다른 구간을 재고 있다**. 60s 를 넘겼던 조건(history 가 쌓인 뒤의 **조사형 후속**)을
  재현하지 못했다
- 🔴 원 실패는 외부 호출이 **4건뿐인데 61.6s** 였다. 이번 표본(5~7건)보다 **적은 호출이 더 오래
  걸렸다** — hosted `web_search` 내부 루프다. **호출 수는 지연의 대리지표가 아니다**

- [ ] **재개 조건: "서버가 일시적으로 불안정합니다" 가 다시 뜨면** 그 요청 ID 로 재개한다.
      관측점은 이미 심어 뒀다(`[OpenAI] … ms` per-call 로그)
- [ ] 의도적으로 재현하려면: luna 로 5~6턴 대화를 쌓은 뒤 **앞 내용을 지칭하는 조사형 후속**.
      `history: []` 면 잘못된 시도다(DevTools 페이로드에서 바로 보인다)
- [ ] 🔴 **로그는 소급되지 않는다** — 무료티어는 `logs: []` 로 console 본문도 duration 도 안 준다.
      라이브 테일을 **먼저** 띄우고 **첫 1건으로 배선을 확인한 뒤** 본 수집에 들어간다
      (`tests/manual/probe-openai-latency.mts --tail --deployment dpl_…`)


## 🟢 P2 — 성능

현재 Lighthouse: Performance 91 / Accessibility 63 / Best Practices 100 / SEO 91 (2026-06-02 재측정, 4/4과 동일)

### DB 쿼리 최적화 및 캐싱

> 쿼리 효율화(select 컬럼 축소·`hasMore` 패턴·`updated_at` trigger), 인덱스 3종 확인, 싱글톤 연결 확인 완료 (DEV_HISTORY 참조). 남은 항목:

- [ ] 요청량 증가 대비 Supabase connection pool 설정 점검 (현재 direct client, pgBouncer 전환 검토)

### LCP 개선 (~3,300ms — `isAuthLoading` 블로킹)

> `isAuthLoading` 전체 차단 제거 + 백그라운드 인증, 세션/메시지 스켈레톤 UI 완료 (DEV_HISTORY 참조). 남은 항목:

- [ ] `handleNewSession` Optimistic UI (tempId 패턴)

### 번들 최적화

- [ ] FontAwesome — npm 패키지 4종 제거 완료(DEV_260613), 현재 CDN(`fa-solid` 클래스) 단일 사용. 자체 호스팅 전환 검토 (CSP 전제조건, ~18KB + 100ms)
- [ ] KaTeX / Google Fonts 자체 호스팅 (CDN 의존성 제거 + CSP 전제조건)
- [ ] `fonts.gstatic.com` preconnect `crossorigin="anonymous"` 추가

> CSP 도입은 KaTeX·FontAwesome 자체 호스팅 + inline style 의존성 제거 완료 후 가능

---

## 🔵 P3 — 기능 확장

### 긴 문서 RAG — 검토만(2026-10-19)

외부 설계안(RAG + Jev) 검토 결과 → [DEV_261019 §1](logs/2026/10/DEV_261019.md#1-rag--jev-설계안-검토-외부-작성안). 원안은 로컬 `reference/`(gitignore).

- [ ] 범위를 **10만 자에서 잘리는 긴 문서**로 좁혀 계획 문서화(전문 주입 경로 유지, 요약·번역 제외)
- [ ] 하이브리드(임베딩 + FTS + RRF) 우선, **Jev 는 오프라인 평가용**(공개 벤치마크에서 P95 약 18s)
- [ ] 선행 결정: 저장 정책(세션 임시 vs 영구 라이브러리 — Storage 보안 AWS 이전과 겹침), 게스트 인덱싱 여부, 한국어 FTS(`pg_trgm`·PGroonga), 개인정보처리방침(임베딩·외부 전송)
- [ ] `autoeval` 의 Gemini Embedding + pgvector 파이프라인 재사용 검토

### 외부 API 신규 연동

공통 구현 패턴: `tools.ts` → `router.ts` → `generator.ts` → `prompt.ts` → `ChatMessage.tsx` → `Renderer.tsx`

**⓪ 날씨 전용 툴 — KMA + OpenWeather** — ✅ **구현 완료 (2026-07-06, [DEV_260706](logs/2026/07/DEV_260706.md))** · 📋 기획서 [PLAN_WEATHER_TOOL_260706](plans/tools/PLAN_WEATHER_TOOL_260706.md)

> 검토 2026-07-05. **현재 문제**: 전용 툴 없이 "날씨"가 [intent-rules.ts:108](../server/agent/intent-rules.ts#L108) domain 태깅 → [router.ts:106](../server/agent/nodes/router.ts#L106) `search:true` → **Google Search grounding + LLM 마크다운 표 생성**([prompt.ts:10-35](../server/agent/prompt.ts#L10)). 느림(15s+ grounding 왕복)·부정확(숫자 할루시네이션)·비구조적(카드 아님). 전용 툴로 전환 시 **~1s 결정론적 카드**.
> **레퍼런스에 KMA+OpenWeather 하이브리드 완성** (2026-07-05 git pull, 커밋 `f1f2867`·`d462167`). `reference/past/code/news/app/api/weather/route.ts`(768줄) — `buildWeatherData`(`reference/past/code/news/app/api/weather/route.ts:722`) 디스패처(한국 도시&KMA키 → KMA, 실패 try/catch → OpenWeather 폴백), **통합 `WeatherData` 타입**(`source:'KMA'|'OpenWeather'`, 렌더러는 출처 무관). KMA 3종 병렬: `getUltraSrtNcst`(초단기실황 T1H·REH·WSD·RN1·PTY) + `getVilageFcst`(단기예보 TMP·POP·PCP·SKY·TMN·TMX) + `getLandFcst`(육상예보 `wf` 텍스트). base_time 슬롯팅·KST(+9h)·PTY/SKY 라벨맵·`numericValue`("강수없음"→0)·KMA→OpenWeather 아이콘코드 변환 포함. 엔드포인트 = **API Hub `apihub.kma.go.kr` + `authKey`**(구 data.go.kr serviceKey 아님).
> 설계: **KMA 우선(한국 정확도) + OpenWeather 보완(해외·geocoding·KMA 폴백)** 하이브리드. 레퍼런스가 KMA까지 다 풀어서 **처음부터 통째 이식 현실적**(단계 분리 불필요).
> **격자좌표는 하드코딩 대신 공식으로** — 레퍼런스는 24개 도시 `nx/ny`를 `KMA_CITIES` 표(`reference/past/code/news/app/api/weather/route.ts:199`)에 박았으나(24개 도시 제약), **`dfsXyConv(lat,lon)` LCC 공식(~30줄, 오프라인)** 채택 시 표 폐기 + 전국 커버. 파이프라인: 도시명 → OpenWeather geocoding(이미 있음, lat/lon) → `dfsXyConv` → nx/ny → KMA. **단 `shortRegId`(육상예보)·`stnId`는 공식 없음(코드표 파일만)** → **육상예보(`getLandFcst`) 생략 권장**(카드 본체 무관, notes는 규칙기반 `weatherNotes`로 충분 + KMA 호출 3→2종 33%↓).
> **KMA API Hub 쿼터**: 20,000회/일(00시 KST 리셋)·5GB. 조회당 2종(육상 생략) → ~10,000 KR조회/일로 넉넉. **캐싱이 쿼터 방어선** — 레퍼런스 `revalidate:600`(10분)은 Fluid Compute 인스턴스별이라 불확실 → [url_cache 패턴](#L161)(Supabase TTL) 차용 검토. geocoding(OpenWeather 60call/min)도 캐시로 흡수.
> **✅ 실험 검증 완료** (2026-07-05, `scripts/public-apis/test-weather-hybrid.ts`, 실행 `npx tsx scripts/public-apis/test-weather-hybrid.ts [도시]`): ① **`KMA_API_KEY`가 API Hub authKey 확인**(apihub 정상 응답 — 최대 리스크 해소) ② **`dfsXyConv` 공식이 레퍼런스 격자와 정확히 일치**(서울 60,127·부산 98,76 — 하드코딩표 폐기 확정) ③ 해외(Tokyo) KMA 스킵 정상 ④ 레이턴시 **전체 1초 이내**(geocode ~350ms + OWM ~400ms + KMA 2콜 병렬 ~580ms, 현 grounding 15s+ 대비 압도) ⑤ KMA vs OWM 기온차 0.9~1.9°. **주의**: 수원은 공식 61,120 vs 하드코딩 60,121(1셀 차) — geocode 중심점 vs KMA 대표셀 차이, 무해.

- [x] `server/lib/weather/index.ts` — `buildWeatherData` 코어(툴에서 분리, 렌더러와 타입 공유). geocoding 1회 → `dfsXyConv` 격자(하드코딩 X, 전국) → KMA 2콜(육상 생략)/OWM 폴백. `numericValue` 범위·미만 파싱(전주 실측 40.5mm 검증). 출력 **언어 중립**(condition/note 코드)
- [x] `server/agent/weather-tool.ts` — `cities[]` 멀티 도시 병렬 → 도시별 `json:weather` 블록
- [x] `components/WeatherRenderer.tsx` — 프리뷰 카드 이식. 강수 "현재 우선 + 예보 fallback"(state=now/expected/none). KMA 가변 예보일·결측 조건부. 에러카드. 모바일 380 / 웹 540 + 가운데 정렬. 예보 스트립 모바일 반응형 축소·최고/최저 한줄·셀 호버(오늘/타요일 차별). **팔레트=웜 앰버(레퍼런스 정렬)**: 웜 차콜/크림 표면 + 앰버/테라코타 액센트(DEV_260706 §6-2). 위치 아이콘 `fa-location-dot`
- [x] `router.ts` + `intent-rules.ts` — `weather` intent 분리(grounding 우회) + **멀티턴 후속 가드**(직전 assistant의 json:weather로 카드표시 판정 → 코멘트/해석은 general+카드데이터로 답·`needsSearch=false` / 새 조회는 weather 재조회, 스팟 10/10) + **폴백 규칙·구제**(라우터 LLM 실패 시 `classifyIntentByRules`가 weather 분류, 카드 있을 땐 구제 억제로 코멘트 승격 방지, 스팟 14/14) + **계절/현상 강등**(장마·폭염·미세먼지·태풍 등은 카드 범위 밖 → general+search, 2겹 가드 스팟 8/8)
- [x] `prompt.ts` — `weather` focus hint(툴 강제 호출·표 금지). WEATHER_FORMATTING은 general 폴백 존치
- [x] `state.ts`·`generator.ts`·`langchain-path.ts`·`graph.ts`·`ChatMessage.tsx`·`app/api/chat/route.ts` 배선 (LANGCHAIN/FAST_PASS 인텐트, on_tool_end 멀티블록 스트리밍)
- [x] 다국어(ko/en/es/fr) — UI 라벨·상태·강수문구 딕셔너리 + 요일 `Intl` + 로컬 tz 시각. **렌더러 클라이언트 처리**(OWM lang 불필요)
- [x] 예외/에러 — per-fetch 타임아웃(OWM 8s·KMA 9s, 60s 캡 방어) + KMA 빈데이터→OWM 폴백 + 렌더러 결측 가드
- [ ] (선택) 캐시 레이어 — Supabase TTL 도시별 10분. **보류**(KMA `revalidate:600` + 쿼터 여유 2콜/조회)
- [x] **키 종류 검증 완료** (2026-07-05) — `.env` `KMA_API_KEY` = API Hub authKey 확인 (`scripts/public-apis/test-weather-hybrid.ts`)

**⓪-a 예보 범위 밖 처리 — 중기예보(6~10일) · 과거 기록** (백로그, 2026-07-06 제기)

> **현재 커버리지**: KMA 실황+단기(오늘~+3일)·OWM 5일. **미지원**: ⓐ 6~10일(중기예보) ⓑ 과거/이전 기록("어제/지난주/작년 이맘때 날씨"). 사용자가 범위 밖을 물으면 현재는 라우터가 weather로 보내 **가진 범위(≤5일) 카드만** 나오거나, 시점 감지 실패 시 grounding 표로 샐 수 있음. 아래로 정리.

- [ ] **라우터: 시점 범위 감지** — 발화에서 목표 시점을 파싱해 3분기. 현 후속 가드(`router.ts`)의 시간 정규식 확장.
  - 단기(오늘~+5일: 오늘/내일/모레/이번주/주말) → **현 툴**(그대로)
  - 중기(+6~+10일: "다음주 중반", "10일 뒤", "다음주 목요일" 등 D+6 이상) → **ⓐ 경로**
  - 과거(어제/그저께/지난주/지난달/작년/특정 과거일자) → **ⓑ 경로**
  - 애매/범위초과(+11일 이상·먼 미래) → 안내("예보는 최대 10일까지" 등) + (선택) grounding 폴백
- [ ] **ⓐ 중기예보(6~10일)** — 후보 2개:
  - **KMA 중기예보**: `getMidLandFcst`(육상 3~10일 날씨/강수확률) + `getMidTa`(기온 3~10일). ⚠️ **중기예보구역코드 `regId` 필요**(육상생략 때 피한 그 코드표 문제 재등장 — `dfsXyConv` 같은 공식 없음). 격자→중기구역 매핑표를 별도 확보해야(광역시/도 단위라 표는 작음 ~40여 개). 실황·단기와 시점 이어붙여 카드에 "중기" 섹션 or 별도 카드.
  - **OWM One Call 3.0**: 8일 daily 한 콜. 단 **별도 구독 가입**(무료 1,000call/day 한도, 현 `OPENWEATHER_API_KEY`와 다른 상품일 수 있음 — 키 확인 필요). 국내외 통일 장점.
  - 결정 포인트: 국내 정확도(KMA regId) vs 배선 단순성(OWM One Call). 실험 후 택1.
- [ ] **ⓑ 과거/이전 기록** — 후보:
  - **KMA 지상관측(ASOS/AWS) 과거자료**(API Hub): 관측소 `stnId` 기반 일/시간별 실측. ⚠️ `stnId`도 코드표(공식 없음) — geocode→최근접 관측소 매핑 필요. "정확한 실측"이 강점(예보 아닌 관측).
  - **OWM History/Time Machine**: 대부분 **유료**(무료티어 미포함) → 비용 이슈로 후순위.
  - UX: 과거는 예보 카드와 성격이 달라 **별도 렌더**(단일 관측 요약 or 기간 미니 차트) 검토. `data_viz` 차트 재사용 가능.
- [ ] **임시 처리(구현 전 안전판)** — ⓐ/ⓑ 구현 전까지: 범위 밖 감지 시 **현재 카드 강행 대신** ① "현재 단기예보는 최대 N일까지 제공돼요" 안내 후 ② (과거/실시간성 질의면) grounding 폴백 or 학습지식 답. 즉, weather intent에서 **범위 초과 플래그**를 세워 툴 대신 general로 우회. 사용자에게 빈 카드/오해 없게.
- [ ] **캐싱·쿼터** — 중기예보는 하루 2회(06:00/18:00 발표)라 캐시 수명 길게(수 시간). 과거자료는 불변이라 영구 캐시 가능.

**① arXiv + PubMed 논문 검색** (★★★) — ✅ **구현 완료** (`paper_search`·`arxiv_search` 의도) → [REF_Paper](guide/REF_Paper.md)
- [x] `server/agent/paper-tool.ts`·`server/agent/arxiv-tool.ts` — PubMed·arXiv 파이프라인
- [x] `components/PaperRenderer.tsx`
- [x] `state.ts`, `router.ts`, `generator.ts`, `prompt.ts`, `ChatMessage.tsx` 공통 패턴 적용

**② 서울 문화행사** (★★) — 키: `CULTURE_API_KEY`
- [ ] `server/agent/culture-tool.ts` — 구 필터 + 오늘 이후 정렬 + 썸네일
- [ ] `components/CultureRenderer.tsx`
- [ ] `state.ts`, `router.ts`, `generator.ts`, `prompt.ts`, `ChatMessage.tsx` 공통 패턴 적용

**③ NEIS 학교기본정보** (★★) — 키: `EDU_KEY`
- [ ] `server/agent/school-tool.ts` — `SCHUL_NM`/`LCTN_SC_NM`/`SCHUL_KND_SC_NM` 파라미터
- [ ] `components/SchoolRenderer.tsx`
- [ ] `state.ts`, `router.ts`, `generator.ts`, `prompt.ts`, `ChatMessage.tsx` 공통 패턴 적용

> **④ 영화 상영정보 / 박스오피스 — 구현 완료** (`server/agent/movie-tool.ts`, `components/MovieRenderer.tsx`, `app/api/showtimes`, 멀티턴 후속질문 `lib/movie-context.ts`). 상세: DEV_260610~613.

> **⑤ 스포츠(월드컵)** — 2026-10-04 의도 제거 · 10-18 코드 삭제. 스포츠는 `general` + 검색. 기록: [DEV_260621](logs/2026/06/DEV_260621.md)

> 주의사항: arXiv timeout → `AbortSignal.timeout(6000)` 필수 / PubMed `NCBI_KEY` 없으면 10 req/s / NEIS `schoolInfo[0].head[1].RESULT.CODE` 에러 체크 필수

### 심평원 의료기관별상세정보 — 미사용 상세기능 활용 검토

> 2026-08-23 `건강보험심사평가원_의료기관별상세정보서비스` 활용신청 승인(만료 2028-08-23, 상세기능당
> 일일 트래픽 10,000). 엔드포인트 `https://apis.data.go.kr/B551182/MadmDtlInfoService2.8`, 모든 기능이
> `ykiho`(암호화된 요양기호) 단건 조회다 — 목록 API가 아니라서 **후속 턴에 지목된 1곳**을 조회하는
> 패턴이 기본이 된다(`hospital-hours.ts`가 그 첫 사례).
> 승인된 11개 중 `getDtlInfo2.8`(세부정보)만 사용 중이다. 나머지 중 값어치가 있는 순서:

- [ ] **진료과목정보 `getDgsbjtInfo2.8`** — 우선순위 1. 지금 병원 카드에는 진료과가 없어서
      "카드에 없는 진료과를 추측하지 마세요" 규칙으로 막아 두고 있다(`generator.ts` 카드 후속 규칙).
      이걸 붙이면 `소아과 진료 되나?`·`정형외과 있는 곳은?` 같은 실제로 자주 나올 질문에 답할 수 있다
- [ ] **전문병원지정분야 `getSpclHospAsgFldList2.8`** — 우선순위 2. 카드에 `전문병원(관절)` 배지.
      `clCdNm`(종합병원·의원)만으로는 안 보이는 정보라 목록 변별력이 올라간다
- [ ] **전문과목별 전문의 수 `getSpcSbjtSdrInfo2.8`** — 우선순위 3. 현재 카드 정렬 기준인
      `drTotCnt`(총 의사수)를 과목별로 쪼갠다. "의사 411명"보다 "정형외과 전문의 8명"이 판단에 쓸모 있다
- [ ] **특수진료정보 `getSpclDiagInfo2.8`** — 분만·인공신장실 등 진료가능분야. 응급 상황 질의에서 유용
- [ ] **교통정보 `getTrnsprtInfo2.8`** — 대중교통 접근 안내. 카카오맵 링크가 이미 있어 중복 가능성 검토 필요
- [ ] 낮은 우선순위(카드 정보량 대비 사용자 가치 낮음): 시설정보 `getEqpInfo2.8`,
      의료장비정보 `getMedOftInfo2.8`, 간호등급정보 `getNursigGrdInfo2.8`,
      식대가산정보 `getFoepAddcInfo2.8`, 기타인력수 `getEtcHstInfo2.8`
- [ ] 공통 선결 과제 — 위 기능들은 모두 `ykiho` 단건 조회다. 목록 카드에 얹으려면 기관당 1회 호출이라
      10건이면 N+1이 된다. 카드 생성 시점에 붙일지, 후속 턴 조회로 유지할지 먼저 정할 것(`0-e` 마지막 항목과 동일 결정)

### 국가법령정보 후속 확장

현행 법령 MVP 완료. 아래는 `law_search` 확장 또는 별도 intent.

- [ ] 판례/헌재결정례/행정심판례 검색 (`case_search` intent 분리 검토)
- [ ] 행정규칙·자치법규·고시 조회 지원
- [ ] 법령해석례·중앙부처 해석 조회
- [ ] 법령 연혁·신구법·3단 비교·변경이력 카드
- [ ] 법령용어/관련법령 지식베이스 검색 보강
- [ ] 별표·서식 목록 조회 및 원문 링크 카드

### 이미지 생성 (OpenAI Image2) — 키: `OPENAI_API_KEY`

> 1차 테스트 기준: `gpt-image-2-2026-04-21`, 기본 `low + 1536x1024`, 상세 계획: `plans/viz/PLAN_OPENAI_IMAGE2_INFOGRAPHIC_TEST_260602.md`

**검증 선행**
- [ ] 기존 `scripts/images/image-gen-output/openai-image2-pipeline/report-*.json` 집계 스크립트 추가 — quality/layout별 latency, output image tokens, 실패 원인 요약
- [ ] `scripts/images/openai-image2-pipeline-test.mjs` — `--case-set korean` 추가
- [ ] 한국어 QA 테스트 — 짧은 3카드, 4카드, 긴 문장, comic UI panel, whiteboard, mixed 생물 도식, CS architecture
- [ ] layout smoke test — `pipeline`, `timeline`, `decision_tree`를 cards/diagram과 분리해 검증
- [ ] `medium normal` 최소 1장 테스트 — dense가 아닌 medium 비용/latency baseline 확인

**구현**
- [ ] `server/agent/state.ts` — `image_gen` intent 및 image job 상태 필드 설계
- [ ] `server/agent/nodes/router.ts` — 이미지 생성 감지 + intent/domain/layout/language 라우팅
- [ ] 신규 prompt builder — rule-based guardrail 먼저 적용, Gemini는 구조화 JSON만 담당
- [ ] 이미지 생성 API/worker — queue 기반 처리, user active job 1개, global concurrency 2
- [ ] 사용량 제한 — free 3 images/day, medium은 premium/regenerate 전용
- [ ] `components/ImageGenRenderer.tsx` — queued/running/succeeded/failed 상태 카드, 다운로드, 프롬프트 보기
- [ ] `components/ChatMessage.tsx` — `image-gen` 블록 파서 + lazy import 연결

---

## ⚪ 백로그

### 모바일 초기 세션 공백 (재현 빈도 낮음)
- [ ] `useChatSessions.ts` — `currentSessionId` 있지만 `sessions`에서 찾지 못할 때 자동 복구
- [ ] `ChatArea.tsx` — `Suspense fallback={null}` → 메시지 skeleton 표시 검토
- [ ] `ChatArea.tsx` — lazy chunk 로드 실패 재시도
- [ ] `useChatStream.ts` — 스트림 완료 후처리 미도달 시 제목 생성 누락 보정
- [ ] `useChatSessions.ts` — 응답은 있으나 제목이 기본값인 세션의 제목 재생성 fallback
- [ ] `ChatInput.tsx` — `onSend` 완료 전 입력값·첨부 상태 보존

### 프롬프트 언어 혼합 (한국어 메인, 실체감 낮음)
- [ ] `prompt.ts` — URL summary placeholder / YouTube fallback 언어별 분리 (`getPillWarnFallback` 은 2026-08-29 데드코드 정리에서 제거 — 호출자가 없었다)
- [ ] `router.ts` — intent 수 주석과 `in Seoul` stale 설명 정리
- [ ] `generator.ts` — current time 주입 포맷 중립화 또는 언어별 locale 적용
- [x] `prompt.ts` — renderer schema 전역 주입을 intent별 주입으로 분리 (완료: `generator.ts` 의 `getRendererSections(state.intent, langName)`)

### 알약 식별 후속 (각인 DB 구조적 한계로 보류)
- [ ] `generator.ts` — non-exact 후보 안내 문구 정밀화
- [ ] `pill-logic.ts` — 추출 shape 기준 후보 정렬 보강 (타원형·장방형 상단 배치)
- [ ] `drug-info-tool.ts` — 약품명 기반 `mfds_pills` 로컬 1차 조회/fallback 구조
- [ ] `server/agent/tools.ts` (`identify_pill`) — `searchMfdsPills()` 우선 + `searchPill()` 폴백. 🔴 대상이 바뀌었다: `app/api/pill-search/route.ts` 는 호출자가 없어 2026-08-29 에 제거됐고, 알약 식별은 에이전트 도구 경로만 남았다
- [ ] `mfds-logic.ts` — 무각인/복수 후보 랭킹에 크기·제형·양면 색상 활용
- [ ] `mfds_pills` — 약품명 검색 랭킹 설계 (mg 정규화, 오탐 방지)

### 동물병원 상세정보 선택형 보강 (복잡도 대비 사용 빈도 낮음)
- [ ] `VetRenderer.tsx` — 병원별 `상세 정보 찾기` 액션 UX
- [ ] `vet_search` 후속 — 선택 병원 1곳 웹검색으로 영업시간/홈페이지/연락처 보강
- [ ] 자동 보강 시 상위 1~3개 제한, 실패 시 기본 카드 유지

### 캐싱 (트래픽 증가 시 재검토)

> 참조: `url_cache` 테이블(14일 TTL, `fetch-url`)로 Supabase TTL 캐시 패턴이 이미 구축됨 — 아래 구현 시 레퍼런스로 차용.

- [ ] `sessions/route.ts` — Next.js `unstable_cache` / `revalidateTag` (유저별 캐시 키 + 메시지 전송 시 invalidate)
- [ ] 약국/병원/동물병원 툴 — 동일 지역 재검색 캐시 (`url_cache` 패턴 차용, Fluid Compute 메모리 비지속 대응)
- [ ] `drug-info-tool.ts` — 동일 약품명 Google Search 결과 캐싱

### URL fetch 견고화 (DEV_260707 후속)

> 2026-08-23 현재: Wikidocs는 cache → ScrapingBee render/premium/KR → browserless, 일반 URL은
> cache → direct → ScrapingBee static/render → browserless 순서다. OpenAI URL fallback은 검색
> 색인 의존 때문에 기본 OFF다. 실측은 [DEV_260823](logs/2026/08/DEV_260823.md)을 따른다.

- [x] **Wikidocs 운영 경로 복구** — 교체한 ScrapingBee 키와 `render_js + premium_proxy + KR` 조합으로 신규 글 종단 성공. OpenAI Web Search는 구현을 보존하되 운영 기본값은 OFF
- [x] **GeekNews 무료 direct 복구** — Chrome/141 UA로 200·본문 7,604자 확인
- [x] **Brunch 범용 폴백 확인** — 실주소가 `scrapingbee-static`으로 성공. `/@other/999`는 장애 표본이 아닌 URL mismatch 테스트용 가짜 주소
- [ ] 🟡 공급자별 남은 deadline을 공유하는 fetch-url 전체 타임아웃 예산 설계(현재 최악 체인이 클라이언트 65초보다 김)
- [ ] ScrapingBee credit 소모량·cache hit·provider별 성공률 관측 지표
- [ ] **`isSecurityBlock` substring 매칭의 콘텐츠 오판 소지** — 추출 본문에 특정 단어 포함만으로 CF 챌린지 판정 → 정상 기사가 그 단어를 언급하면 오판(이번 `cloudflare` 케이스). 챌린지 판정은 가능하면 HTTP status·응답 크기·`<title>` 등 **구조 신호 우선**으로 리팩토링 검토.

### 응답 산문 가독성 규칙 (DEV_260707 §6 후속, 보류)

- [ ] **`[PROSE READABILITY]` 프롬프트 규칙** — 일반 대화(표·카드 아님) 산문 응답의 문단 분할·공백 줄·"직답 먼저 후 부연" 가이드를 `prompt.ts` [FORMATTING & QUALITY]에 추가 검토. 선행: DEV_260707 §6 메타코멘트 오프너 억제만으로 가독성 개선 폭을 배포 후 관찰한 뒤 필요성 재평가.

### 핵심 UX
- [ ] **메시지 재생성** — 같은 프롬프트 재실행
- [ ] **메시지 편집** — 입력창 프리필은 구현됨(`editingMessageContent`/`editValue`, `ChatInput.tsx:100`); 남은 건 편집 시점 이후 히스토리 truncate 후 재실행
- [ ] **세션 문서 컨텍스트 영구 저장** — `lastActiveDoc` Supabase 저장

### 아키텍처 리팩토링
- [ ] **`generator.ts` 경로 분리 (진행 중)** — 1·2·4-A·3-A 완료(1148→685줄, -40%). 남은 3-B(SDK 경로 → `sdk-path.ts`)·4-B(에러 술어 수렴)는 [PLAN_GENERATOR_REFACTOR_260621](plans/platform/PLAN_GENERATOR_REFACTOR_260621.md) 참조 (dev E2E 필수)
- [ ] **DTO 레이어** — Route Handlers 경계에서 Zod 스키마 기반 요청·응답 DTO 정의
- [ ] `app/api/chat/route.ts` — normalizer / stream-events / persistence 분리
- [ ] `geminiService.ts` — 에러 계약 통일 (Result 패턴)
- [ ] `attachment` + `attachments` 필드 단일화
- [ ] `ChatInput.tsx` — `useSpeechInput` / `useAttachmentProcessor` 훅 분리
- [ ] i18n 중앙화 (`src/i18n/messages.ts`)

### 다크모드 웜 차콜 테마 (검토·보류)

> reference `reference/past/code/news`(웜 종이+테라코타/틸 어시 팔레트) UI 이식 검토(2026-07-05). 결론: **다크 배경만** 안전, 라이트/오브 이식은 비추천. 프리뷰: `preview/dark-warm-charcoal.html` (현재 `#131314` ↔ 웜 차콜 나란히 비교 + 오브 토글).

- [ ] `app/layout.tsx:54` — 다크 `bg-[#131314]` → 웜 차콜 그라디언트(`#111316→#1b1a17` + 올리브/러스트 radial) 이동 검토. 명도 거의 동일해 저리스크.
- [ ] 오브는 **바이올렛 톤 유지**(우리 아이덴티티) — 레퍼런스 어시(올리브/러스트) 오브는 바이올렛 액센트와 탁하게 충돌(프리뷰에서 확인). `globals.css` `.orb` 색만 조정.
- ❌ **라이트 베이지 배경(`#f2f0ea`) 이식 비추천** — 액센트(바이올렛→테라코타/틸)까지 통째 리브랜딩 각오 아니면 웜 배경+쿨 보라가 muddy. `.warm-bg` radial 워시도 어시 전용이라 부적합.

### 시각화 카드 전체화면 팝업
- [ ] `expandedViz` state + `VisualizationModal` Portal (`App.tsx`)
- [ ] ESC 키 닫기, `onExpand` prop (렌더러 전체)
- [ ] `isExpanded` prop (BioRenderer), `isPaused` prop (DiagramRenderer)

### 데이터 & 시각화
- [ ] CSV/XLSX 파싱 고도화 (대용량 행 제한·샘플링, 다중 시트)
- [ ] Chem-Viz 대형 분자 동적 스케일링

### 코드 품질
- [x] ESLint 설정 — `eslint.config.mjs` (2026-08-17 복구, Next 16 flat config). 잔여 에러(10-14 기준 38건) 정리는 §P1-3
- [ ] Prettier 설정 — 아직 없다
- [ ] 단위 테스트 (Vitest) — 현재는 `tests/` 회귀 하니스 36종(`npm test`)이 대신한다. 프레임워크 도입 여부는 별건

> `attachment`/`attachments` 단일화 · `ChatInput` 훅 분리는 §아키텍처 리팩토링 항목 참조 (중복 제거).

### 낮은 우선순위
- [ ] ARC (Agent RAG Cache) — 트래픽 증가 시 재검토
- [ ] 3D Astro-Viz, 3D Physics-Viz, Plotly/D3 벡터장
- [ ] Service Worker (PWA)
- [ ] 카카오 지도 모달 팝업 — 약국/병원 카드 마커 + 커스텀 오버레이

---

## 📋 장기 계획 (검토 중)

### 인증 시스템 전환 — ✅ 스테이징 완료 (2026-07-14)

nickname localStorage → **Supabase Auth + RLS**. 아래 L1~L4 로드맵 중 **L3+L4 직행**했다 — L1(자체 `auth_tokens` 테이블)은 Supabase Auth를 도입하는 순간 폐기될 코드라 만들지 않았고, L2(IDOR-1/2)는 라우트 삭제와 RLS로 **소멸**했다.

| 단계 | 결과 |
|---|---|
| ~~L1 서버 토큰 발급~~ | **생략** — Supabase Auth의 JWT가 대체 |
| ~~L2 IDOR 수정~~ | **소멸** — IDOR-1은 라우트 삭제, IDOR-2는 RLS가 강제 |
| **L3** Supabase Auth 전환 | ✅ Anonymous Sign-in(게스트) + Google `linkIdentity`(같은 uuid 유지 → 대화 승계) |
| **L4** RLS 활성화 | ✅ 전 테이블 정책 + Bearer 토큰 user-scoped 클라이언트. 사용자 업로드도 UID prefix RLS 적용; 공유 캐시·drug-cache 쓰기만 service role |

- 구현·검증: [DEV_260714](logs/2026/07/DEV_260714.md) · 설계 [PLAN_AUTH_MVP_260709](plans/auth/PLAN_AUTH_MVP_260709.md) · 검증 [PLAN_AUTH_MVP_TEST_260709](plans/auth/PLAN_AUTH_MVP_TEST_260709.md)
- [~] **로그인 경로 정비** — [PLAN_AUTH_SIGNIN_PATHS_260715](plans/auth/PLAN_AUTH_SIGNIN_PATHS_260715.md). **구현 완료·tsc 0**(3파일, SQL 무변경). 계정 선택창(`prompt=select_account`) · 대화 0개 게스트는 `signInWithOAuth` 직행(= 캐시 지운 사용자가 실패 없이 로그인) · 설정에 "다른 계정으로 로그인". **남음: 브라우저 3건**(선택창 뜨는지 / 0개 게스트 충돌 없이 로그인 / 계정 전환 시 사이드바 완전 교체)
- [ ] **프로덕션 이관** — SQL 3종 적용(`docs/guide/db/auth-mvp-*.sql`) · 대시보드 3종(Anonymous Sign-ins / **Allow manual linking** / Google provider) · Google Cloud에 운영 콜백 URI + JS 원본 · Supabase Redirect URLs
- [ ] 크로스 디바이스 승계 실기기 확인 (구조는 스테이징 §5-2와 동일, 미검증)
- [x] ✅ Kakao 로그인 (2026-10-11 구현, prod 반영은 P1 §0) → [DEV_261011 §6](logs/2026/10/DEV_261011.md)
- [ ] (post-MVP) 이메일+비밀번호 — Google 연결 후엔 이메일이 검증된 상태라 `updateUser({ password })`가 깔끔하게 동작
- [ ] (보류) Google 동의 화면에 앱 이름 대신 `*.supabase.co` 노출 — Supabase Custom Domain(유료) 외 방법 없음

### Trial / Playground

로그인 없이 서비스 체험 가능한 게스트 플레이그라운드.

- 세션 미저장 — in-memory only, 탭 닫으면 소멸 (Supabase write 없음)
- 메시지 횟수 제한 — 세션당 N회 (미정), 초과 시 회원가입 유도
- 일부 기능 비활성 — 파일 업로드, 세션 히스토리, 세션 이름 변경 등
- 모델 제한 — 기본 모델만 허용, Flash 고급 옵션 잠금
- 회원가입 유도 배너 — 제한 도달 시 / 일정 메시지 수 초과 시

> 현재 Supabase anonymous JWT와 `profiles.message_count`가 이미 있다. 별도 Playground를 만들 경우
> L1 자체 토큰을 새로 만들지 말고 이 인증·카운터를 재사용하면서 저장·모델·업로드 제한 정책만 결정한다.

---

### Agentic AI 업그레이드

현재: `router → (vision?) → generator ↔ tools` 단순 ReAct 루프

| 방향 | 항목 | 복잡도 |
|---|---|---|
| **A. 더 똑똑하게** | A1 Supervisor, A2 도메인 서브에이전트, A3 Planning Node, A4 Reflection Node | 중~높음 |
| **B. 더 많이** | B1 병렬 툴 호출, B2 코드 실행, B3 계산기, B4 Wikipedia/PubMed, B5 차트 생성, B6 파일 분석 | 낮~높음 |
| **C. 더 기억하게** | C1 세션 요약, C2 유저 프로필 메모리, C3 벡터 RAG, C4 크로스세션 컨텍스트 | 낮~높음 |

추천 순서: B3/B4/C1(단기) → B1/A4/C2(중기) → A1~A3/B2/C3(장기)

### 모델 확장 (멀티 프로바이더)

> 2026-08-23 현행 상태. 상세 구현 순서와 완료 기준은
> [PLAN_MULTI_PROVIDER_ROUTING_260823](plans/models/PLAN_MULTI_PROVIDER_ROUTING_260823.md)을 따른다.

| 단계 | 내용 |
|---|---|
| 모델 레지스트리·UI | ✅ Gemini 3.8/3.6/3.5/2.5 + GPT-5.4 mini/5.6 Luna, 공급자 그룹 UI (3.7 저장값은 3.8 로) |
| OpenAI 일반 생성 | ✅ Responses API 텍스트·URL·이미지·웹 검색, `store:false`, reasoning none |
| 오류 계약 | ✅ 영구 쿼터/일시 429/인증 분리, raw code/message UI 비노출 |
| 공급자 독립 router | 🔴 미구현 — Gemini 키 선행 의존 제거와 함께 P0 |
| GPT 로컬 도구 | 🟡 미구현 — OpenAI function calling 필요 |
| 모델 메타데이터 | 🟡 미구현 — selected/resolved/fallback reason 저장 정책 결정 |

#### 과거 Gemini 3.5/2.5 전환 기록 — 현재 정책이 아님

아래 항목은 2026-06~07의 성능 판단 근거를 보존한 기록이다. 현재 기본 모델은 Gemini 3.6이며 GPT
선택과 capability fallback이 추가됐다. 현재 할 일 판정에는 위 표와 멀티 공급자 계획을 우선한다.

<details>
<summary>과거 모델 전환·지연 최적화 기록 보기</summary>

- [x] **Gemini 3.5 당시 모델 정책 정리** (2026-06-22, [DEV_260622 §3](./logs/2026/06/DEV_260622.md)) — 당시 외부 API 도구 인텐트를 2.5 Flash로 고정했다.
- [x] `drug-info-tool.ts` — 본문 `temperature: 0.1` **유지 결정** (2026-06-20, 약품 정보 일관성). 단 `extractImprintViaVision`(각인 OCR)은 2026-06-22 OCR 버그픽스로 `temperature: 0` + 2.5-flash + `thinkingBudget:0`으로 변경(각인 1자 판독 결정성·속도).
- [ ] LangChain path `maxOutputTokens: 8192` → 상향 검토 — 경로는 3-A로 [`langchain-path.ts`](../server/agent/nodes/langchain-path.ts)로 이동(generator.ts 아님). 도구 인텐트가 2.5로 내려간 지금은 우선순위 낮음.
- [x] **YouTube 영상 턴 2.5 고정** (2026-06-22, [DEV_260622 §7](./logs/2026/06/DEV_260622.md)) — 배포 실측 YouTube 요약 59.20s/60s(천장 0.8s)로 무응답 위험. `generator.ts:81`에서 `isYoutubeRequest && hasVideoData`(영상 실제 전송 턴)일 때만 `resolvedModel`을 2.5로 고정 → 16.4s. 멀티턴 후속 텍스트 Q&A는 영상 미재전송(hasVideoData=false)이라 3.5 일반 정책 복귀.
- [x] **위치·법령 도구 인텐트 후속 가드** — 2026-08-23 실제 약국·법령 멀티턴 결함으로 승격되어 `card-followup.ts`, `activeCards`, `cardContexts`, `law_qa`로 구현. 약품·축구는 각 도메인 후속 실측을 계속 관찰한다. [DEV_260823 §23–24](./logs/2026/08/DEV_260823.md)

> 의학·YouTube(영상 턴 2.5)·law 경로 및 Search two-track, PDF 토큰 증가는 3.5/2.5 정책으로 이미 운영 중 — 별도 검증 항목 제거.

**라우터 레이턴시 검토 후속** ([DEV_260622 §9](./logs/2026/06/DEV_260622.md), 라우터는 START 직후 serial-blocking LLM 1회):
- [x] **[A] 라우터 LLM `thinkingConfig:{thinkingBudget:0}` 추가** (2026-06-22, 저위험) — [`router.ts:112`](../server/agent/nodes/router.ts#L112) `config`에 thinking off 명시. 같은 flash-lite인 [`summarize-title/route.ts:44`](../app/api/summarize-title/route.ts)와 동일 패턴. 순수 JSON 분류(15개 택1+boolean)는 얕은 작업이라 thinking 불필요 + 매 턴 blocking이라 영향 직접적. flash-lite 기본 off라도 API 기본값 변동 면역용 핀. tsc 0.
- [ ] **[B] 고신뢰 인텐트 휴리스틱 short-circuit** (중위험·중효과) — 명백·고정밀 패턴(예: "CGV 상영시간표", "약국 찾아줘")은 LLM 호출 스킵해 round-trip 통째 제거. 최대 절감이나 regex 오발=오라우팅 위험 → 고정밀 소수 패턴만 opt-in + 회귀 테스트 필요.
- 실패 재시도 2회(키 로테이션, [C])·전체 카테고리 프롬프트(~1.5KB, [D])는 현행 유지 결론(정확도/안정성 우선, 효과 작음).

**지연 단축 후속** ([DEV_260624](./logs/2026/06/DEV_260624.md), 기획·재점검 [PLAN_STREAMING_PARTIAL_260623](plans/models/PLAN_STREAMING_PARTIAL_260623.md) §9·§10):
- [x] **general `low → minimal`** (2026-06-24) — 비검색 general 3.5의 thinking을 minimal로. 코드·수학·추론 5케이스 실측 평균 −25%(코드 −58%)·품질 저하 0(`scripts/models/test-low-vs-minimal-reasoning.ts`). [`generation-config.ts`](../server/agent/nodes/generation-config.ts) 3.5 분기 minimal 통합. 롤백=한 줄(`low` 복귀).
- [x] **Stage2 503/429 분리** (2026-06-24) — 503(모델 폭주)에 키 로테이션 12회 헛돌던(~24s) 것을 백오프 최대 2회 후 2.5 폴백으로. 429/timeout만 로테이션 유지. [`generator.ts`](../server/agent/nodes/generator.ts) Stage2 catch.
- [ ] **폭주 정상화 후 재측정** — minimal·Stage2 fix 효과는 Google 503 "high demand" 이벤트 중 측정돼 오염됨(비검색 minimal인데 18.8s). 정상 시 minimal ~5s·Stage2 28s→6s 확인 + §8 체크리스트 A~D prod 실측.
- [ ] **503 처리 확장 점검** — Stage1·단일패스·라우터의 503 거동(Stage2만 수정). (후속/보류) 서킷 브레이커: 3.5 503 직후 ~30s 요청 2.5 우회.
- [ ] **Phase 1 스트리밍 전환** (미착수) — general 산문 토큰 스트리밍(TTFT·모바일 셀룰러). 렌더러 JSON·LangChain 카드는 제외. PLAN §3~5 + 회귀 체크리스트.
- [ ] **제목 미생성(모바일 간헐)** — summarize-title fetch가 스트림 완료 후 실행 → 모바일 백그라운딩 suspend, 또는 `updateSessionTitle` DB write 실패(삼킴). 로그로 갈래 판별 후 방어.

**URL 요약·이미지/영상 모델 정책 + 503 거동** (2026-06-26):
- [x] **URL 요약 = 2.5-flash + thinking off 고정** — URL 본문 주입 턴(`[URL_CONTENT:`)은 Search OFF + 본문이 답을 결정하는 추출성 작업. 3.5 무료티어 throughput 한계(20~30s)로 지연 → 외부 도구 인텐트와 같은 논리로 2.5 고정. [`generator.ts`](../server/agent/nodes/generator.ts) `hasUrlContentForModel` 분기 + [`generation-config.ts`](../server/agent/nodes/generation-config.ts) `hasUrlContent → thinkingBudget:0`. 실측 근거: 2.5 OFF가 5~15s·60s안전·품질 동등(일반/뉴스/기술 3유형), 3.5 무료는 86~97s 또는 전키 503. 스크립트 `scripts/test-url-summary-*.ts`.
- [x] **이미지·영상 미디어 턴 = 2.5 + thinking off 고정** — 멀티모달(이미지/업로드 영상)도 무료 3.5에서 throughput 한계로 60s 캡 초과(이미지 56s vs 2.5 5s, Tier1 3.5는 3.5s). `isMediaTurn = hasMultimodalContent && !hasDocumentContent`(PDF/문서 제외)로 [`generator.ts`](../server/agent/nodes/generator.ts) effectiveModel 2.5 핀 + [`generation-config.ts`](../server/agent/nodes/generation-config.ts) thinkingBudget0. YouTube 핀이 못 잡는 업로드 영상까지 커버. 멀티턴: chat route `isRecent`(최근 3턴) 윈도우 동안 미디어 재전송 → 2.5 유지, 윈도우 밖 → 3.5 복귀. PDF/문서는 별도 측정 후 결정(보류).
- [x] **SDK 경로 503 다운그레이드** — 3.5 첫 503에서 키 로테이션 대신 2.5로 강등(`unavailableDowngrade`). 같은 혼잡 모델에 12키 헛도는 것 방지. [`generator.ts`](../server/agent/nodes/generator.ts). (line 287 "서킷 브레이커: 3.5 503 직후 2.5 우회"의 SDK 경로분 해당)
- [ ] **하이브리드 Tier1 폴백 (검토)** — Tier1(유료) 키 실측 시 3.5가 **빠르고 안정**(URL 6~9s, 이미지 3.5s) + 품질 미세 우위(무료 86~97s/ERROR·이미지 56s는 3.5 탓이 아니라 무료티어 throughput/503 혼잡 탓으로 판명, 2026-06-26). **URL 요약·이미지·영상**을 무료 2.5 우선 → 503·전키 소진 시 Tier1 3.5 폴백하면 비용 최소화 + 혼잡 내성 + 고품질. 전제: `config.ts`가 현재 `API_KEY_TIER1` 미사용 → 별도 배선(Tier1 전용 getter 또는 경로별 키 오버라이드) 필요. 결정: 기본값은 무료 2.5 유지, 하이브리드는 추후.
  - **(2026-07-03 실측·기록)** 유튜브 요약 실패 건에서 이 Tier1 라우팅을 실제 배선해봄(`process.env.API_KEY_TIER1` 별도 로드 → 유튜브 턴만 라우팅). Tier1이 무료보다 ~10s 빠르나(raw 29.6 vs 39.9s), **§아래 mediaResolution LOW로 무료도 22.9s면 충분**해 불필요 → 코드 전부 제거. **재사용 가능한 지렛대로 기억**: 무거운 경로에서 무료 throughput이 부족하면 `API_KEY_TIER1`을 `process.env`로 별도 로드해 그 경로만 유료로 라우팅(정규식 `/^API_KEY\d*$/`엔 안 걸림).
- [x] **유튜브 요약 60s 캡 초과 근본 해결 — `mediaResolution: LOW`** (2026-07-03, [DEV_260703 §7](./logs/2026/07/DEV_260703.md)) — 긴 영상 요약이 타임아웃(93.7s). `usageMetadata` 실측 결과 병목은 **영상 입력 토큰**(기본 해상도 315,695 토큰, 출력은 1,943뿐 → maxOutputTokens 축소 무효). `generator.ts`가 `isYtVideoTurn`일 때 config에 `mediaResolution: 'MEDIA_RESOLUTION_LOW'` 주입 → 입력 110,243 토큰(-65%)·앱 무료 22.9s/Tier1 17.7s. 요약 화질 무관이라 품질 손실 없음. 타임아웃 상향(48→57s)은 미봉책이었고 이게 근본. (업로드 영상 등 다른 무거운 멀티모달에도 확장 검토 여지 — 현재는 유튜브 턴만.)

</details>
