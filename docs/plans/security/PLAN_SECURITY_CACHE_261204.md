# PLAN_SECURITY_CACHE_261204 — CDN·캐싱 보안 점검(외부 리뷰) 확인

> 작성: 2026-12-04 · 원본: 외부 리뷰 "보안 중심 CDN·캐싱 전략 종합 점검"(2026-12-03, dev `12b26f0` 정적 분석) · 경위: [DEV_261204](../../logs/2026/12/DEV_261204.md) §5
> 상태: **A~C 구현(12-13)** · 첨부 공개 버킷은 보류 유지(AWS 이전 때)

## 1. 판정 요약

| # | 원본 주장 | 원본 등급 | 확인 결과 | 우리 등급 |
|---|---|---|---|---|
| 1 | 사용자 첨부(`chat-imgs`·`chat-videos`·`chat-docs`)가 공개 버킷 — RLS 있어도 공개 URL 로 받기 가능 | P0 | ✅ 맞음. **이미 알려진·보류 항목**(TODO IDOR-3, 10-10 결정: AWS 이전 때 함께) | 보류 유지 |
| 2 | `/api/fetch-url` 이 URL 만 키로 14일 공유 캐시 — 토큰 붙은 URL 의 개인 본문도 저장 | P1 | ✅ 맞음. 키는 `#` 만 뗀 URL(`fetch-url/route.ts` `normalizeKey`). 10-23 검토에서 "포이즈닝은 불성립, 남는 건 캐시 정책 문제"로 정리했던 그 틈. 만료 행 자동 삭제 없음도 맞음 | **P1** |
| 3-1 | 이미지 프록시 응답 크기 상한 없음 | P1 | ✅ 맞음, 원본보다 조금 더 나쁨 — 10초 타이머를 `safeFetch` 가 헤더를 받자마자 `clearTimeout` 해서 `arrayBuffer()` 읽기엔 시간 상한도 없다(`proxy-image/route.ts`) | **P1** |
| 3-2 | `image/*`·`application/octet-stream` 그대로 통과, SVG 위험 | P1 | ✅ 맞음. 상류 Content-Type 을 **우리 도메인에서 그대로** 내보낸다 — `image/svg+xml` 이면 같은 출처 SVG(스크립트 가능). `X-Content-Type-Options: nosniff` 없음. `sync-drug-image` 엔 `sniffImageType`(JPEG·PNG·GIF·WebP)·10MB 상한이 이미 있다 | **P1** |
| 3-3 | 리다이렉트 뒤 최종 호스트가 약품 허용 목록인지 검사 안 함 | P1 | ✅ 맞음. 프록시는 `safeFetch`(SSRF 만 hop 검사), `sync-drug-image` 는 `drugFetch`(허용 호스트 밖 리다이렉트 거부). 허용 호스트에 열린 리다이렉트가 있어야 악용되므로 실제 위험은 낮음 | P1(3-1·3-2 와 같이) |
| 3-4 | 캐시 헤더를 브라우저 1h / CDN 24h 로 | — | 선택 사항. 3-1~3-3 고친 뒤 결정 | P2 |
| 4 | `/api/chat` SSE `no-cache` → `private, no-store` | P0(표) | ⚠️ 방향은 맞지만 등급 과장. Vercel CDN 은 `s-maxage`/`public` 이 없으면 함수 응답을 저장하지 않는다. 헤더 한 줄이라 같이 고칠 만함 | P2(같이 처리) |
| 5 | `/api/sessions`·인증 POST 들에 `private, no-store` 명시 | P0(표) | ⚠️ 위와 같음 — 지금 저장되는 경로 없음. 명시 헤더는 방어선 추가로 의미 있음 | P2 |
| 6 | KMA `revalidate: 600` 세분화 | — | 신선도 문제(보안 아님). 날씨 카드 '오늘' 값 작업(11-27·28)과 함께 볼 것 | 범위 밖 |
| 7 | 상영시간 메모리 SWR | — | 공개 데이터라 유지 — 원본도 같은 결론 | 유지 |
| 8 | 보안 회귀 테스트 표 | — | 3·2 를 고칠 때 하니스로(아래 §3) | — |

원본의 "운영 DB·CDN 에서 유출이 확인된 것은 아님" 단서도 맞다 — 이 확인도 코드 기준이고 실환경 헤더·버킷 설정은 보지 않았다.

## 2. 이미 알려진·보류(1번)
- 근거: 메모리 `storage-security-deferred-aws`, `docs/TODO.md` IDOR-3. 비공개 전환·서명 URL·`attachment_url` 이관을 Supabase 에서 하면 AWS 이전 때 이중 작업.
- 원본이 제안한 순서(새 비공개 버킷 → 신규 업로드 전환 → `bucket`+`objectPath` 저장 → 과거 이관 → 공개 링크 차단 → CDN 무효화)는 **AWS 이전 설계 때 그대로 참고**한다.
- 보류 중 바뀐 점: 11-29 약 식별 평가 사진·처방전 성격 자료가 생겼다 → 이전 전까지라도 **처방전·민감 문서 업로드 경로(`chat-docs`)만 먼저 비공개로 뺄지**는 사용자 판단 필요(원본 §3 "처방전 공개 캐싱 금지").
- 참고: `bio-icons` 버킷(11-29)은 우리가 정리한 공개 아이콘만 있어 이 문제와 무관.

## 3. 처리 계획(제안, 지연 증가 없음)

**A. 이미지 프록시 (`app/api/proxy-image/route.ts`) — 한 번에**
1. `safeFetch` → `sync-drug-image` 의 `drugFetch` 를 공용으로 빼서 사용(리다이렉트 최종 호스트도 허용 목록).
2. 본문 읽기: `Content-Length` 사전 거부 + 스트림 바이트 상한(10MB, sync 와 같은 값) + 읽기까지 10초 상한.
3. `sniffImageType` 공용화 → 시그니처가 JPEG·PNG·GIF·WebP 일 때만, **Content-Type 은 시그니처로 다시 쓴다**(상류 값 안 씀, SVG 거부).
4. `X-Content-Type-Options: nosniff` 추가. 캐시 기간은 그대로(3-4 는 나중).
5. 하니스: 큰 응답·SVG·HTML 위장·허용 밖 리다이렉트 → 거부, 정상 JPEG → 통과.

**B. URL 본문 캐시 (`app/api/fetch-url/route.ts`)**
1. 공유 캐시 적격성 검사: 쿼리에 접근 권한 매개변수(`token`·`access_token`·`signature`·`sig`·`X-Amz-Signature`·`X-Goog-Signature`·`Expires`+`Signature` 등)나 URL 에 사용자 정보(`user:pass@`)가 있으면 **캐시 안 함**(읽기·쓰기 둘 다). 매개변수를 지워서 키를 만들지는 않는다.
2. 만료 행 정리: 쓰기 때 가끔 `fetched_at < now() − 14일` 삭제, 또는 SQL 예약 작업(`docs/guide/db/` 에 SQL).
3. 하니스: 서명 URL·토큰 URL 은 캐시 키를 만들지 않음, 일반 URL 은 기존처럼.

**C. 응답 헤더(P2, A·B 와 같은 커밋 가능)**
- `/api/chat` SSE `Cache-Control: no-cache` → `private, no-store`. 인증 JSON 라우트(`sessions` 등)에 `private, no-store` 공통 헤더.
- 하니스로 라우트 파일이 헤더를 갖는지 정적 검사(기존 `test-route-auth` 방식).

순서: A → B → C. 각각 실제 호출 없이 하니스로 확인 가능(비용 0).

## 4. 결과(2026-12-13)
- **A 이미지 프록시**: `drugFetch` 를 `server/drug-image-hosts.ts` 로 옮겨 프록시도 사용(리다이렉트 최종 호스트 검사). 바이트 판별·상한 읽기는 `lib/image-bytes.ts`(`sniffImageType`·`readCapped`, 10MB) 공용 — 프록시는 **상류 Content-Type 을 버리고 시그니처로 다시 씀**(JPEG·PNG·GIF·WebP 만, SVG·HTML 422), 10초 타이머가 본문 읽기까지 덮음, 크기 초과 413, `nosniff` 명시(전역 헤더에도 이미 있음). `sync-drug-image` 도 `arrayBuffer()` 통째 읽기 → `readCapped`.
- **B URL 본문 캐시**: `lib/url-cache-policy.ts` `isShareableCacheUrl` — 계정(`user:pass@`)·토큰·서명·세션·OAuth `code` 매개변수가 있으면 키를 만들지 않음(읽기·쓰기 둘 다). 쓰기 50번에 한 번 꼴로 14일 지난 행 삭제(실패는 로그만).
- **C 응답 헤더**: `next.config.ts` 에 `/api/*`(프록시·지도 키 제외) `Cache-Control: private, no-store`, chat SSE·speech 도 같은 값.
- 하니스 `tests/test-security-cache.mts` 28/28(네트워크 없음).
- 보류: 의존성 `kordoc`(안의 markdown-it DoS·zod 3) 업데이트는 사용자 결정으로 보류(4.13→4.24 큰 폭).

## 5. 네트워크 탭 점검(2026-12-13, 사용자 요청 "누출되는 부분 없는지")
비밀값 노출은 없음 — 응답에 env 를 내보내는 곳은 공개용 지도 키뿐, `Authorization` 은 본인 토큰(HTTPS·1시간), Supabase anon 키는 공개용(RLS), 세션 조회는 로그인 + RLS, 외부로는 `strict-origin-when-cross-origin` 이라 도메인만.

| # | 항목 | 처리 |
|---|---|---|
| D | 오류 원문을 응답에 싣는 라우트 — `showtimes`(예외 메시지: "BROWSERLESS_KEY 미설정" 같은 설정 이름·상류 응답 조각이 영화 카드에 "조회 실패: …" 로 보임), `parse-document`(저장소 오류·예외 원문) | ✅ 12-13 — 원문은 로그에만, 응답은 짧은 문구. 파서가 알려 주는 실패 이유(`buildResponse`)는 사용자 본인 파일 안내라 유지. chat SSE 는 이미 정해진 문구(4개 언어)뿐 |
| E | 제3자로 가는 정보(개인정보 쪽) — 출처 파비콘을 구글 파비콘 서비스에서 받음(답에 인용된 **출처 도메인**이 구글로), 프로필 사진 없을 때 `ui-avatars.com` 에 이름 첫 글자 | 대기 — 흔한 방식이라 급하지 않음. 없애려면 파비콘은 우리 서버 경유(허용 도메인·캐시), 아바타는 글자 원을 직접 그림. **개인정보 처리방침의 "외부 서비스" 항목을 정할 때 같이** |

- 하니스 `test-security-cache` 에 D 검사 2개 추가(30/30).
