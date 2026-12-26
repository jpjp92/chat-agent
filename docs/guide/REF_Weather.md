# Weather: Test Prompt Guide

`weather` intent와 `weatherTool`(KMA + OpenWeather 하이브리드) 레퍼런스. 특정 지역의 현재 날씨·기온·강수·단기예보를 실시간 조회해 **결정론적 카드**로 렌더한다.

> 최종 수정: 2026-12-27

> 기술 상세(검토·검증·강수 파싱·라우터 실험): [`../logs/2026/07/DEV_260705.md`](../logs/2026/07/DEV_260705.md) · 구현: [`../logs/2026/07/DEV_260706.md`](../logs/2026/07/DEV_260706.md)
> 설계/계획: [`../plans/tools/PLAN_WEATHER_TOOL_260706.md`](../plans/tools/PLAN_WEATHER_TOOL_260706.md)
> ⚠️ `KMA_API_KEY`(기상청 **API Hub** `apihub.kma.go.kr` authKey, 20,000회/일)·`OPENWEATHER_API_KEY`(geocoding + 해외/폴백) 필요.

---

## 왜 전용 API인가 (grounding 우회)

"날씨"를 general+`search:true`로 흘리면 Google Search grounding 왕복 + LLM이 grounding 텍스트에서 숫자를 뽑아 마크다운 표를 생성한다 → **느림(15s+)·부정확(할루시네이션·stale)·비구조(카드 아님)**. 전용 툴이 KMA/OWM를 서버에서 직접 호출하면 **~1s 결정론 카드**.

```
날씨 질의 → router(weather, search:false) → generator/langchain-path(weatherTool)
  → server/lib/weather (geocoding 1회 → dfsXyConv 격자 → KMA 2콜 or OWM)
  → ```json:weather 블록 → route.ts on_tool_end 스트리밍 → fast-pass(LLM 우회, 카드 위 한 줄 설명)
  → ChatMessage 파서 → WeatherRenderer 카드
```

한국(geocoding country=KR) → **KMA**(실황 `getUltraSrtNcst` + 단기 `getVilageFcst` 병렬, 육상예보 생략), 실패 시 **OpenWeather 폴백**. 해외 → OpenWeather(current + 5day forecast). 출력은 **언어 중립 구조**(condition/note 코드 + 숫자) — i18n(라벨·상태·요일)은 `WeatherRenderer`가 `language` prop으로 매핑(OWM `lang` 파라미터 불필요).

**격자는 하드코딩 표가 아니라 `dfsXyConv(lat,lon)` LCC 공식**(오프라인, 전국 커버) — geocoding이 준 lat/lon을 KMA 격자 nx/ny로 변환. 서울 60,127·부산 98,76 등 검증 완료.

---

## 카드 위 한 줄 설명 (2026-10-15)

fast-pass 라 모델 산문이 없다. 대신 [stream-dispatch](../../server/agent/stream-dispatch.ts) 가 각 카드 **바로 위**에 카드와 같은 데이터로 만든 한 줄을 둔다([weather-summary.ts](../../server/agent/weather-summary.ts), 모델 호출 없음).
- 예: "서울은 현재 맑고 16°입니다. 오늘 기온은 10~21°, 강수확률은 30%입니다." — 사실만, 조언(우산 등) 없음
- 상태 표기는 카드와 같은 표([lib/weather-labels.ts](../../lib/weather-labels.ts)). 한국어는 연결형(맑고·흐리고), 4개 언어
- 오류 카드에는 붙이지 않는다. 하니스 `test-weather-summary`

## 카드 팔레트 (2026-10-15)

네이비/슬레이트 바탕 + 인디고 강조(앱 테마와 같은 계열). 상단 그라데이션은 상태별 — 맑은 낮 하늘색 · 밤(현지 18~6시) 인디고 · 흐림·안개 회색 · 강수 짙은 파랑(`skyClass`). 이전 웜 차콜·앰버 팔레트는 DEV_260706 §6-2. 상태별 모습은 dev 미리보기 `/dev/weather-preview` → [DEV_261015 §4](../logs/2026/10/DEV_261015.md)

## Tool Schema — `weatherTool`

| 인자 | 값 | 설명 |
|---|---|---|
| `cities` | `string[]` (선택) | 조회 지역명 배열. 한 곳이면 `["서울"]`, 여러 곳이면 `["전주","부산"]`. 미언급 시 생략(기본 서울). 최대 4개. |

반환: 도시별 `` ```json:weather `` 블록(멀티 도시는 이어붙임) + 지시문(그대로 출력·수치 변형 금지). 도시별 try/catch로 부분 실패 격리(`{error:true, code}` → 에러카드).

**WeatherData 구조**(언어 중립): `source`(KMA|OpenWeather) · `current`(temp·feelsLike·humidity·windSpeed·clouds·`condition` 코드·`precip{state:now|expected|none, mm, pop}`) · `daily[]`(date·condition·min/maxTemp·pop·rainMm·snowMm) · `notes[]` 코드.

**강수 표시**: `현재>0 ? now : 예보(daily[0])>0 ? expected : none`. KMA `RN1`은 비 안 오면 0이라 예보 fallback 필수. PCP 범위문자열(`30~50mm`)은 `numericValue`가 중앙값 파싱(폭우 강수량 소실 방지).

---

## 테스트 프롬프트

### 1. 단일 도시
```
서울 날씨
오늘 날씨 어때?
```
→ `intent=weather`, KMA 카드(현재 온도·상태·강수 히어로·습도/풍속/구름·단기예보 스트립).

### 2. 멀티 도시
```
전주, 서울 날씨 알려줘
```
→ `cities=["전주","서울"]`, 카드 **2개** 생성(각 도시별 json:weather 블록).

### 3. 해외 (OpenWeather)
```
도쿄 날씨
weather in Madrid
```
→ geocoding country≠KR → OpenWeather, 5일 예보 카드.

### 4. 멀티턴 후속 — 코멘트/해석 (카드 재생성 X)
```
(카드 표시 후) 전주가 서울보다 기온이 높네?
우산 챙겨야 할까?   /   습도가 높은 편이야?
```
→ 라우터가 직전 assistant의 `json:weather`로 카드 표시 판정 → **general**(히스토리 카드 데이터로 답, 재조회·검색 안 함). 카드 다시 안 뜸.

### 5. 멀티턴 후속 — 새 조회 (카드 재생성 O)
```
(카드 표시 후) 부산은?   /   제주도 날씨도   /   내일 부산 비와?
```
→ **화면에 없는 도시**가 지목됨 → **weather** 재조회, 새 카드.

> ⚠️ **2026-08-17 동작 변경**: 시점 이동(`내일은?`·`이번 주말 날씨 어때?`)은 더 이상 재조회가 아니라
> **§4의 설명 경로**로 간다. 카드가 이미 +5일 예보를 담고 있어 재조회해도 **같은 데이터**가 오고,
> 그동안은 새 카드만 뜨고 질문에 답하지 않았다("내일 비와?"에 카드만 세 번 뜬 실측).
> 판정 축이 *"날씨를 물었나"* 에서 **"화면에 없는 도시가 나왔나"** 로 바뀌었다.

---

## Tips

- **KMA vs OWM 예보일**: KMA 단기는 실제 +3일, OWM은 5일 → 렌더러가 가변 처리(`forecastDays` — 실제 받은 날 수).
- **결측 필드**: KMA는 `feelsLike`=기온 동일·`pressure`/`visibility`/`windGust`=null → 카드 조건부 렌더.
- **소스 불일치**: KMA(관측)와 OWM(모델)이 국지 강수에서 갈릴 수 있음. KMA primary 유지.
- **라우터 폴백**: LLM 실패(무료티어 503/timeout) 시 `classifyIntentByRules`의 weather 규칙이 결정론 분류(grounding 표로 새는 것 방지).
- ⚠️ **weather 규칙은 `날씨`·`기온` 단독으로는 안 잡는다** (2026-08-16). 이 규칙은 폴백이자 **구제 경로**라 라우터 LLM이 성공해도 검사되는데, `날씨 좋은 날 뭐하지`·`분위기가 기온처럼 오르내려`처럼 배경·비유로 쓰인 발화에까지 카드가 떴다. → 질의어 동반(`어때`·`알려`·`예보`·`몇 도`…) 또는 **문장 끝**(`부산 날씨`)일 때만. 토큰을 추가할 땐 `npx tsx tests/test-intent-rules.mts`를 함께 돌릴 것 — 좁히기 과잉으로 정당한 질의를 놓치는 반대 방향 회귀가 이 규칙에서 가장 나기 쉽다.
- ⚠️ **후속 판정은 `server/agent/weather-followup.ts`의 순수 함수**다(2026-08-17에 라우터 인라인에서 분리).
  하니스가 임포트해야 해서 뺐다 — `npx tsx tests/test-weather-followup.mts`.
  판정 축은 **"화면에 없는 도시가 나왔나"** 하나다. 예전 `날씨 + 알려/줘 → 새 조회` 규칙은 삭제했다:
  날씨를 묻는 **모든** 자연스러운 발화에 걸려 `부산 날씨 알려줘`와 `날씨 추세 알려줘`를 구분하지 못했고,
  그 결과 카드만 반복 생성되고 질문에는 한 번도 답하지 않았다.
  · 도시 사전은 `server/lib/weather`의 `isKnownCityName`(= `CITY_ALIASES` 재사용, **복사 금지**).
  · `날씨` 앞 토큰의 거부목록은 **닫힌 부류만**(지시어·담화표지·시간어). 도시명은 열린 부류라
    거부목록으로 못 다룬다 — `아니`가 없어서 "아니 날씨 추세 알려줘"의 `아니`가 도시로 판정됐었다.
  · **"X은?" 단독 재질의는 사전 도시만 지명**으로 본다(2026-10-18). 모르는 단어까지 지명으로 쳐서 "부작용은?" 에 날씨 카드가 다시 떴다. `X 날씨` 처럼 날씨를 명시하면 모르는 지명도 새 조회 → [DEV_261018 §10](../logs/2026/10/DEV_261018.md#10-부작용은-에-날씨-카드가-다시-뜸)
  · **남은 한계**: 사전에 없는 지명을 `날씨` 없이 말하면(`순천 비와?`) 새 조회로 안 잡혀 **떠 있는 카드로 답한다.**
    사전에 도시를 추가하는 것이 정공법이다.
- ⚠️ **후속 턴에는 날짜 대응표를 서버가 만들어 준다**(`buildDateLadder`, 2026-08-17). `[CURRENT_SYSTEM_TIME]`이
  이미 있어도 `daily[].date`와 "내일"의 대응은 **별개의 계산**이라 모델이 틀린다 — 실측에서 `내일 서울 비와?`에
  **오늘** 강수(`19mm·60%`)를 답하고 같은 답변에서 18일을 "모레"라 불렀다(하루씩 밀림).
  · 표는 `오늘/내일/모레/글피 = YYYY-MM-DD(요일)` 4줄 + "`current`·히어로 블록은 오늘 값이니 미래 날짜엔 쓰지 말 것".
  · 표 자체는 결정론이라 하니스가 검증한다(월말·연말·**KST 자정 경계**).
  · 🔴 **표가 맞다고 답변이 맞는다는 보장은 없다** — 산문 정확도는 실사용 확인이 유일한 판정이다.
- **카드 범위 밖 = 검색으로**: weatherTool은 **특정 지역 현재날씨 + 단기예보(≤5일)**만 답한다. **장마 일정·폭염 전망·미세먼지 농도·태풍 경로** 같은 계절/현상/시기 질의는 데이터가 없어 `general`+grounding으로 라우팅(라우터 2겹 가드: 폴백 규칙에서 계절어 제외 + intent=weather여도 계절/현상어 매칭 시 general 강등). 예) "장마일정 조사해줘" → 검색 답변.
- **팔레트**: 웜 앰버(레퍼런스 `news` 정렬) — 웜 차콜/크림 + 앰버/테라코타 액센트. 하늘 그라디언트는 날씨 의미라 유지.
- **범위 밖(백로그)**: 6~10일 중기예보·과거 기록은 미지원 — 처리 방안은 [`../TODO.md`](../TODO.md) §P3 ⓪-a.
