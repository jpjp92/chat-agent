# Gemini Helium 도입 — 앱 경로 실측 → 선택지 추가 또는 기본 모델 교체

> 작성: 2026-12-23 · **상태: 기획 — 앱 경로 실측(§4) 대기** · 계기: 12-18 출시, 사용자 "helium 측정해볼래?" → 직접 API 실측에서 Hydrogen 과 달리 기본 모델 후보([DEV_261222 §7](../logs/2026/12/DEV_261222.md))
> 이어받는 문서: [PLAN_GEMINI_4_HYDROGEN_261113](PLAN_GEMINI_4_HYDROGEN_261113.md)(가격·thinking 실측, 도입 보류) · [PLAN_GEMINI_4_HYDROGEN_ADOPT_261122](PLAN_GEMINI_4_HYDROGEN_ADOPT_261122.md)(손댈 곳·결정 틀 — 여기서 재사용) · 한도 [PLAN_MEMBERS_ONLY_261222](PLAN_MEMBERS_ONLY_261222.md)

## 1. 결론(지금까지)
- 1월 이후 Gemini Flash(3.6·3.8) 와 **토큰 단가가 같고**, Hydrogen 에 없던 `minimal` 생각 단계가 있어 턴당 비용이 Flash 와 거의 같다(앱 턴 어림 +3% 안팎). 직접 API 12문항에선 **더 빠르고(p90 전체 2.7 s vs 4.6 s) 정답은 같거나 낫다.**
- 외부 분석의 `minimal` 환각률(59%)은 12문항에선 재현 안 됨 — 표본이 작고 앱 경로(라우터·도구·검색·긴 프롬프트)를 안 거쳤다 → **앱 경로 실측 뒤 결정.**

## 2. 사실

**가격·출시**(Google 발표 12-18 — [블로그](https://blog.google/innovation-and-ai/models-and-research/gemini-models/introducing-gemini-helium/)): 입력 $1.50 · 출력 $7.50 / 100만 토큰, 입력 100만 토큰. Hydrogen 과 같고 Neon($3/$15)의 절반. 3.6·3.8 Flash 도 2027-01-01 부터 같은 값. 발표는 "지연에 민감한 라우팅·대량 작업을 예전 Flash 모델에서 Helium 으로" 옮기라고 한다.

**모델 목록**(12-22, 유료 키, 과금 없음): `gemini-helium`·`gemini-4-helium` 둘 다 — 입력 1,048,576 · 출력 65,536(3.8 과 같음), 명시적 캐싱 없음(암시적만 — 우리는 명시적 캐싱을 안 쓴다).

**스모크**(12-22): `minimal` 정상(생각 0) · 검색 grounding 정상(출처) · 함수 호출 정상.

**직접 API A/B**(12-22, `probe-hydrogen-ab.mts`, 한국어 12문항 × 3구성 — 표는 DEV_261222 §7):

| | 3.8 `low` | Helium `minimal` | Helium `low` |
|---|---|---|---|
| 첫 글자 p50 / p90 | 2.4 / 4.0 s | 2.2 / 2.8 s | 1.9 / 2.4 s |
| 생각 토큰 평균 | 0 | 76(3문항에서 180~427) | 90 |
| 1월 이후 비용(12문항 합) | $0.0165 | $0.0212 | $0.0213 |
| 틀린 곳 | 속력 문항 덧붙인 분수 오류 · 함정 질문에 세부 지어냄 | 없음 | "JSON 만" 지시에 코드 울타리 |

**외부 분석**(제3자, Artificial Analysis 인용 — 검증 안 됨): 생각 단계별 첫 토큰 minimal 2.2 s · low 2.7 s · high 12.9 s, 환각률 minimal 59% · low 30% · xhigh 18%(Hydrogen xhigh 8%). `temperature`·`top_p` 무시.

**모르는 것**: 무료 키로 되는지(회원 전용 뒤엔 덜 중요 — 회원은 유료 키 먼저) · 이미지·PDF·URL·YouTube 입력 · 약·날씨·논문 도구 턴 · 검색 턴 지연과 출처 수 · 긴 프롬프트(~10k)에서 생각 토큰 · 503·혼잡 때 강등 경로 · 언어 가드(`mixedScript`) 빈도.

## 3. 결정할 것
| # | 질문 | 제안 |
|---|---|---|
| D1 | 넣는 방식 | **A 선택지 추가(gemini 섹션)** 먼저 → 운영 1~2주 로그 → B 기본 교체 판단. 실측이 압도적이면 바로 B. 어느 쪽이든 D3(3.6 빼기)와 한 배포로 |
| D2 | 생각 단계 | `minimal` 기본(지연·비용). 정확도가 걸리는 의도(약·논문·검색)에서 `low` 가 낫다면 의도별로 |
| D3 | Gemini 목록 | 🙋 사용자(12-23): 문제없으면 **3.6 을 빼고 3.8 + Helium 둘만**. 3.6 은 선택 목록에서 숨김(`hiddenFallback`), 서버 허용·`MODEL_CAPS`·thinking 표엔 남김(옛 대화·강등용). 기본 모델은 Helium 또는 3.8 — T1 결과로. 🔴 3.6 만 `fastLongInput`(무료 키 긴 입력) true 라 기본을 바꾸면 무료 키 URL 턴 강등이 생긴다 — 회원 전용·유료 키 먼저(`paid-first`)라 영향은 작지만 `generator.ts` `pinUrl` 확인 |
| D4 | 하루 한도 | gemini 계열로 같이 센다(1월 이후 턴당 비용 ≈ Flash). 생각 토큰이 앱 경로에서 크게 나오면 다시 |
| D5 | 라벨·설명 | `Gemini Helium` — 설명은 특징으로("빠른 최신 Gemini" 같은 시기 표현은 피함, 12-22 메뉴 설명 논의) |

## 4. 앱 경로 실측(유료 — 실행 전 호출 수·비용 확인)
모델을 코드에 등록(§5, 화면 노출 없이 서버 허용만)한 뒤 실제 그래프(`compileAgentGraph`)로:

| 단계 | 내용 | 호출(턴) | 비용 어림 |
|---|---|---|---|
| T1 | 일반 5 · 검색 5 × 3.6 / 3.8 / Helium `minimal` — 첫 글자·전체·생각 토큰·출처 수(`probe-chart-app-path` 방식) | 30턴(라우터 + 생성) | ~$0.4 |
| T2 | 도구·입력: 약 2 · 날씨 1 · 논문 1 · 이미지 1 · PDF 1 · URL 1 × Helium | 7턴 | ~$0.1 |
| T3 | 환각·최신성: 최신성 E3(`probe-recency-app-path`) + 약 사실 3 × 3.6 / Helium | ~12턴 | ~$0.2 |

중단 조건: T2 에서 도구·입력 400 → 그 경로는 3.6/3.8 로 강등 분기 뒤 진행. T1 검색 턴 p50 이 3.6 보다 30% 넘게 느리면 B(기본 교체) 보류.

## 5. 손댈 곳(구현 단계)
- `server/model-thinking.ts` — Helium `{ levels: ['minimal','low','medium','high','xhigh'] }`, 최저 `minimal`(budget 경로로 새지 않게 표에 등록).
- `server/models.ts` — `SERVER_MODELS.HELIUM`, `ChatModelId`·`isChatModelId`, `MODEL_CAPS`(실측값), 503 강등·sampling(`temperature` 무시) 정책에서 빠지지 않는지.
- `src/lib/models.ts` — 옵션 추가(A) / `DEFAULT_CHAT_MODEL`·`hiddenFallback`(B).
- `server/chat-quota.ts` `chatFamilyOf` — gemini 로(지금 규칙 그대로면 자동).
- 하니스: `test-chat-models`·`test-model-labels`·`test-thinking-config`·`test-key-tier`·`test-retry-reasons`.
- 처리방침·약관에 모델 이름이 있으면 같이.

## 5-1. 실측 결과
(T1~T3 뒤)

## 6. 위험
| 위험 | 대응 |
|---|---|
| `minimal` 환각(외부 분석) | T3 약·최신성 · 운영 뒤 `[turn]`·LangSmith 로 의도별 비교 · 필요하면 D2 의도별 `low` |
| 생각 토큰이 긴 프롬프트에서 늘어 비용 증가 | T1 에서 생각 토큰을 따로 잰다 · D4 |
| 출시 직후 모델 — 이름·동작 변경 | 별칭 둘 중 `gemini-helium` 하나로 고정, 목록 API 로 배포 전 확인 |
| `temperature` 무시 — 반복·형식 흔들림 | 형식 블록(`json:<type>`) 하니스·카드 실측을 T2 에 포함 |
