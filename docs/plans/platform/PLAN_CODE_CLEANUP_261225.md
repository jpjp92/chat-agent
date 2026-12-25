# PLAN_CODE_CLEANUP_261225 — 중복 로직·죽은 코드 정리

> 작성: 2026-12-25 · 상태: **1·2단계 구현**(12-25, DEV_261225 §10·§12) · 3단계는 그 카드를 고칠 때 · 계기: 사용자 요청 전체 점검
> 관련: [DEV_261225](../../logs/2026/12/DEV_261225.md) · 다음 작업인 모델 비용 집계가 1단계의 "사용량 제한 판정"을 같이 쓴다

## 1. 점검 결과
| 본 것 | 결과 |
|---|---|
| 복사해 붙인 코드(jscpd, 8줄·70토큰 이상) | 12곳 178줄 — 전체의 0.42% |
| 안 쓰는 파일·export(knip) | 0 |
| 테스트만 쓰고 앱은 안 쓰는 코드(knip, 테스트를 빼고) | 대부분 하니스용으로 연 내부 함수 — 정상 |
| 안 부르는 API 라우트·`public` 파일 | 0 |
| 글자는 달라도 같은 일을 하는 로직 | 아래 §2·§3 |

크게 손볼 곳은 없다. 한 곳만 고치면 어긋나는 중복과 남은 조각을 정리한다.

## 2. 1단계 — 어긋나면 문제가 되는 중복 (먼저)
| # | 지금 | 바꿀 것 | 확인 |
|---|---|---|---|
| D1 | `app/api/showtimes/route.ts` 가 특수문자 변환을 따로 갖고 있다. 범위를 벗어난 숫자 엔티티(`&#9999999999;`)에서 **예외**가 난다(재현함). 공용 `lib/html-entities.ts` 는 원문을 그대로 둔다 | 공용 함수로 | 상영표 이름 `2D&#40;더빙&#41;` 이 전과 같고, 잘못된 값에서 예외 없음 |
| D2 | "사용량 제한(429)" 판정 — `router`·`generator`·`vision`·`law-tool`·`tts/synth` 가 같은 식을 각자, `drug-info-tool` 은 `quota` 까지 넓게, `chat-error-policy` 는 화면 분류용 | 공용 `isRateLimitError` 하나(순수 함수). `drug-info-tool` 의 넓은 판정과 `tts/retry` 의 재시도 판정은 **뜻이 달라** 공용 위에 얹는다 | 입력 표(상태 429·문구 429·RESOURCE_EXHAUSTED·503·문자열 없음)로 전후 같은 결과 |
| D3 | Google 경유 주소(`vertexaisearch…/grounding-api-redirect/`)를 6개 파일이 각자 적는다 — `source-meta`·`copy-text`·`source-page-meta`·`gemini-citations`·`pill-web-search`·`tracing` | 주소 조각을 `lib/` 상수 하나로. 정규식은 쓰임이 달라(전체 일치·본문 속·마크다운 링크) 각자 만든다 | 기존 하니스 6개 그대로 통과 |

구현하며 정한 것: `tts/retry` 는 공용 판정을 얹지 않았다 — 429 는 상태로 이미 가르고, 나머지는 모두 재시도라 결과가 같다. LangChain 경로는 `statusText` 를 봐서 따로 둔다(`nodes/retry.ts` 주석).

## 3. 2단계 — 지우기
| # | 대상 |
|---|---|
| R1 | 안 쓰는 화면 문구 5개(언어마다): `ChatInput` `dropSubtitle` · `DrugRenderer` `syncing` · `ChatSidebar` `doubleClick` · `ChatMessage` `pdf`·`attachment` |
| R2 | `app/globals.css` 의 `.glass-effect`, `--motion-fast`·`--motion-normal`·`--motion-panel` |
| R3 | `streamChatResponse` 의 쓰지 않는 인자(`_contentType`)와 호출부의 자리 채우기 |
| R4 | npm 명령 `audit:wikidocs-openai` — `audit:url-openai` 와 같은 명령 |
| R5 | `app/layout.tsx` 가 CDN 에서 받는 KaTeX 0.16.8 스타일 — 앱이 0.16.47 을 이미 싣는다. 외부 요청도 하나 준다. **지우기 전후 수식 화면 비교**(라이트·다크, 분수·행렬·근호·긴 수식) |

## 4. 3단계 — 그 카드를 고칠 때 같이
| # | 중복 | 지금 안 하는 까닭 |
|---|---|---|
| M1 | 다크 모드 감지 훅 4벌(차트·분자·결정·단백질) | 첫 값 정하는 방식이 달라 깜빡임을 카드마다 다시 봐야 한다 |
| M2 | 쪽 넘김 버튼 3벌(병원·약국·동물병원) — 색만 다름 | 화면 확인 3장, 얻는 것은 정리뿐 |
| M3 | `paper-tool.ts` 가 PubMed 응답을 같은 반복문으로 4번 읽는다(초록·정정·두 판·초록 전체) | 결과는 맞다. 논문 쪽을 다음에 고칠 때 한 번 읽기로 |

## 5. 그대로 두는 것
- `is_guest` 확인 — 익명 계정 데이터가 남아 있는 동안의 안전장치. 개인정보 처리방침의 게스트 문구도 그 데이터를 정리할 때 함께.
- 퇴역 모델 이름(3.7·2.5 등) — 저장된 선택값을 새 모델로 바꾸는 표.
- `proxy-image`·`sync-drug-image` 의 비슷한 코드 — 내부 주소 차단(SSRF)이라 각 라우트에서 보이는 편이 안전하다.
- Dependabot `glob`·`minimatch`·`katex`(0.18) — 상위 패키지가 받아들일 때.

## 6. 순서와 커밋
1. D1 → `fix(showtimes)` (실제 예외를 막는 것이라 따로)
2. D2·D3 → `refactor(server)` — 동작이 바뀌지 않아야 한다
3. R1~R4 → `chore` · R5 → `fix(ui)`(수식 비교 뒤)
4. 다음 작업: 모델 비용 집계(D2 를 써서 유료 키가 막힌 횟수도 센다)

검증은 넓은 변경 기준 4단계. 유료 호출 없음.

## 7. 위험
- D2: 판정이 넓어지거나 좁아지면 키 교체·재시도가 달라진다 → 합치기 전에 지금 동작을 입력 표로 고정한 뒤 바꾼다.
- R3: 위치 인자라 한 칸 밀리면 조용히 틀린다 → 타입 검사와 `test-source-page-meta`(실제 함수를 위치 인자로 부름)로 확인.
