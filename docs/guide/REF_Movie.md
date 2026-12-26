# Movie-Viz: Test Prompt Guide

Reference prompts for testing the `json:movie` renderer and the multiplex showtimes pipeline (CGV · 롯데시네마 · 메가박스).

> 최종 수정: 2026-12-27

> 기술 상세(스파이크·엔드포인트 발견·캐시·CGV 콜드 최적화): [`../logs/DEV_260610.md`](../logs/2026/06/DEV_260610.md), [`../logs/DEV_260611.md`](../logs/2026/06/DEV_260611.md) §6
> CGV 상영표는 HMAC 서명 **직접 호출**이 기본(10-24~), 막히면 browserless 폴백 — `BROWSERLESS_KEY` 는 폴백용으로 유지. 롯데·메가박스는 direct JSON.

---

## 2단 데이터 구조 (클라이언트 페치)

다른 렌더러와 달리 영화 카드는 **상영시간표를 도구가 직접 가져오지 않는다.** `movieTool`은 지역에 맞는 3사 기본 지점만 담은 가벼운 `json:movie`를 반환하고(즉시 챗 응답 종료), 실제 상영표는 `MovieRenderer`가 마운트·지점변경 시 `/api/showtimes`를 호출해 채운다(스켈레톤 → 카드). 상영표 조회 지연(CGV 폴백 시 browserless ~2.5s)이 챗 함수 밖에 머물러 응답이 빠르고, 지점 드롭다운 재조회와 동일 엔드포인트를 재사용한다.

```
영화 질의 → router(movie_search) → generator(movieTool) → json:movie{region,defaults}
   → fast-pass(LLM 우회) → 파트 나누기(`lib/message-parts.ts`) → MovieRenderer
   → 체인별 GET /api/showtimes (마운트·드롭다운 변경 시) → 스켈레톤 → 카드
```

---

## Renderer Schema

### 1) `json:movie` — movieTool 반환 (가벼움)

```json
{
  "region": "강남",
  "defaults": {
    "cgv":   { "code": "0056", "nm": "강남" },
    "lotte": { "code": "1|1|1013", "nm": "가산디지털" },
    "mega":  { "code": "1372", "nm": "강남" }
  }
}
```

> `region`은 사용자가 말한 지역(미지정 시 `"강남"`). `defaults`는 `lib/theaters.defaultsForRegion()`이 지역 키워드로 고른 3사 지점(해당 지역에 지점이 없는 체인은 `null`). CGV `code`=siteNo, 롯데 `code`=cinemaID(`Division|int(Detail)|CinemaID`), 메가박스 `code`=brchNo.

### 2) `GET /api/showtimes?chain=&code=&nm=` 응답 (실 상영표)

```json
{
  "chain": "cgv",
  "code": "0056",
  "cinema": "CGV 강남",
  "movies": 6,
  "total": 22,
  "ms": 2480,
  "date": "20260612",
  "cached": false,
  "age": 0,
  "list": [
    {
      "chain": "CGV",
      "cinema": "CGV 강남",
      "movie": "군체",
      "date": "20260612",
      "poster": "https://cdn.cgv.co.kr/...",
      "rating": "15세",
      "format": "2D",
      "showtimes": [
        { "start": "11:45", "end": "13:50", "screen": "1관", "screenFull": "1관 (Laser)", "left": 131, "total": 144 }
      ]
    }
  ]
}
```

> `screen`은 정제된 상영관명(CGV `cleanCgvScreen`: `4관[SCREENX] (리클라이너,Laser)` → `4관 SCREENX`, 메가박스 `megaScreenName`: `9층 르 리클라이너 2관[Laser]` → `2관 르 리클라이너` — 폰에서 뒤가 잘려도 관 번호가 보이게, 12-25), `screenFull`은 원본(데스크톱 호버 `title`). `left/total`=잔여/총석. `date`가 오늘과 다르면 카드에 `내일` 배지. `cached`=`fresh`(120s 내)/`stale`(30분 내, 백그라운드 갱신)/`false`. `nocache=1`로 강제 신선.

---

## 1. 지역 기반 상영표 조회

- "강남 영화 상영시간표 알려줘"
- "홍대 오늘 무슨 영화 해?"
- "노원 영화관 상영시간"
- "부산 서면 영화 정보 알려줘"
- "영화 상영표 보여줘" — 지역 미지정 → 강남 기본

## 2. 영화 정보 / 일정형 질의

- "오늘 영화 정보 알려줘"
- "지금 상영 중인 영화 뭐 있어?"
- "볼만한 영화 있어?"
- "개봉 영화 알려줘"
- "상영작 보여줘"

> ⚠️ 이 부류가 프로덕션에서 일반 검색으로 새던 케이스(DEV_260612). 라우터 LLM 실패 시 정규식 폴백이 받도록 `intent-rules.ts` 패턴을 보강함.
>
> ⚠️ **단, `영화관` 단독은 2026-08-16에 다시 뺐다** — `영화관 데이트 코스 글 써줘`(작문 소재)에 상영시간 카드가 떴다. 이 규칙은 **구제 경로**라 라우터 LLM이 성공해도 발동하므로 오탐 비용이 크다. 지금은 위치·상영 질의어를 동반할 때만 잡는다(`근처 영화관`·`영화관 어디`·`영화관 예매`…). 재현율을 넓히는 방향으로 다시 손대기 전에 `tests/test-intent-rules.mts`의 오탐 케이스를 볼 것 — **이 파일의 위 문장이 넓히는 쪽 근거로 읽혀 실제로 과확장이 일어났다.**

## 3. 체인 직접 지정

- "CGV 강남 상영시간표"
- "메가박스 코엑스 일정"
- "롯데시네마 건대입구 영화 뭐 해?"

## 4. 지점 변경 (카드 내 인터랙션)

- 카드의 체인별 드롭다운에서 지점 검색·선택 → 해당 지점 `/api/showtimes` 재조회
- ↗ 아이콘 → 지점 공식 페이지(롯데·메가박스는 지점 딥링크, CGV는 극장별 예매 공통 페이지)

## 5. 멀티턴 후속 질문 (카드 데이터 요약)

카드가 화면에 떠 있을 때, 표시된 상영표에 대한 후속 질문은 **카드를 다시 그리지 않고 텍스트로 요약 답변**한다. (DEV_260612 §5)

- "메가박스에만 상영하는 영화 있어?" — 체인 간 영화 비교
- "제일 빠른 시간대는?" / "가장 늦은 회차는?"
- "좌석 많이 남은 영화 추천해줘"
- "CGV랑 롯데 비교해줘"

> **동작 원리**: `MovieRenderer`가 가져온 상영표를 클라 스토어(`lib/movie-context.ts`)에 적재 → 다음 메시지에 `movieContext`로 동봉 → 라우터가 "카드 존재 + 질문형"이면 `movie_search`가 아니라 `general`로 보내 화면 데이터로 답하게 함(검색 off로 일반 표 폴백 차단). 데이터에 없는 정보(줄거리·평점·예매율·다른 지역)는 지어내지 않고 검색/재조회로 안내.
> **새 카드 vs 후속**: "홍대 영화 상영시간표"처럼 새 지역·표시 요청은 질문형이 아니라 그대로 새 카드를 그린다.

### 5-1. 상영표에 없는 정보 → 웹 검색 전환

상영표에 없는 정보(줄거리·평점·예매율·관객수·장르)를 물으면 모델이 **"상영표엔 없어요" + "웹에서 검색해 드릴까요?"** 로 물어보고, 동의하면 그 턴에 Google 검색으로 답한다.

- "군체 평점 어때?" → "상영표엔 평점이 없어요. 웹에서 검색해 드릴까요?"
- "응" / "ㅇㅇ" / "네 부탁해요" / "그래 찾아줘" → **웹 검색으로 답변** (그 턴만 검색 ON)
- "군체 평점 검색해줘" (직접 검색 요청) → 곧바로 웹 검색

> 라우터가 ① 명시적 검색요청(검색·찾아봐·구글…) ② 직전 봇이 검색 제안 + 사용자 동의(`AFFIRM`) 를 감지해 `forceSearch`로 전환. 그 외 후속 질문은 검색 off(화면 데이터로 답).

---

## 지점 데이터 갱신 (`data/theater-branches.json`)

3사 기본 지점·드롭다운 목록은 `data/theater-branches.json`(416지점, 2026-10-18 갱신)에서 온다. **런타임 fetch가 아니라 [lib/theaters.ts](../../lib/theaters.ts)가 빌드 타임에 번들로 import** — 0ms·네트워크 없음. DB로 옮기지 않는 이유와 정책: [PLAN_THEATER_BRANCHES_DATA_260627.md](../plans/tools/PLAN_THEATER_BRANCHES_DATA_260627.md).

데이터는 커밋되어 있고, 갱신은 **로컬 전용 스크립트**(gitignore `scripts/test-*`, 레포 미포함)로 수동 실행:

```bash
node scripts/test-branch-list.mjs   # 로컬 전용 — data/theater-branches.json 갱신
```

- **언제**: 분기 1회, 또는 카드 드롭다운에서 지점이 빠졌다는 신고 시.
- **요구**: 없음(3사 direct). CGV 지점 목록도 서명 직접 호출(10-24 확인, 173곳 동일) — 막히면 `BROWSERLESS_KEY` 로 폴백하고 실행 로그에 `[CGV] path:` 가 남는다.
- **안전장치**: 스크랩 결과가 임계치 미만(`CGV<150`/`롯데<115`/`메가<100`)이면 **기존 파일을 덮지 않고 exit 1**(붕괴 방지). 통과 시 tmp→rename 원자적 교체.
- **정규화(생성 시)**: HTML 엔티티 디코드 + 쓰레기(`href`·빈 값)·영구 폐점(`영업종료`) 제거. `휴관`은 라벨 유지. 롯데 DivisionCode 2(중복) 제거.

---

## Tips

- **3사 색상**: CGV 빨강(`#e6002d`) · 롯데시네마 블루(`#2563eb`) · 메가박스 보라(`#6b3fa0`). 롯데는 흰 배지 아웃라인(적색 중복 회피).
- **fetch 방식**: 3사 모두 direct(~0.1s). 롯데(`GetPlaySequence`)·메가박스(`schedulePage.do`)는 direct JSON, CGV 는 서버에서 HMAC 서명을 붙여 `cgv.co.kr/api/v1/…/searchMovScnInfo` 직접 호출(`fetchCgvDirect`, Vercel 실측 79ms). 06-10 엔 옛 주소 `api.cgv.co.kr` 직접 호출이 Cloudflare 403 이라 browserless 를 썼다 — 403·JSON 아님이면 지금도 browserless 로 폴백하고 `[showtimes] cgv path` 로그에 경로가 남는다 → [DEV_261024 §5](../logs/2026/10/DEV_261024.md)
- **CGV API 주소(2026-10-18 이전)**: `api.cgv.co.kr/cnm/atkt/*` → **`cgv.co.kr/api/v1/*`**(같은 오리진). 상영시간 `GET /api/v1/cnm/atkt/searchMovScnInfo`(HMAC 서명, 서명 대상은 `/api/v1` 포함 전체 경로), 지점 `GET /api/v1/booking/searchRegnList`(서명 불필요, `regnGrpNm`·`bzplcOperStusNm` 운영 상태 포함). 예전 주소는 페이지 안 fetch 가 "Failed to fetch" 로 막혀 **오류 없이 0편**이 됐다 → [DEV_261018 §8](../logs/2026/10/DEV_261018.md#8-cgv-api-이전--지점-목록-갱신)
- **SWR 캐시 + 스켈레톤**: fresh 120s / stale 30분(즉시 반환 + 백그라운드 갱신). CGV 콜드 7.3s → 웜 0.003s. 빠른 2사도 최소 320ms 스켈레톤 표시로 "번쩍" 방지, 3사 로딩 상태 일관.
- **CGV browserless 폴백 콜드 ~2.5s**: `domcontentloaded` + 이미지/폰트/CSS 리소스 차단 + `cgv.co.kr/robots.txt` 직접 goto(10-18 API 이전 후 같은 오리진). 남은 floor=browserless 기동(실 Chrome spin-up).
- **채팅 변형 카드**: 칩 모바일 1열 / 데스크톱 2열, 패널 경량화(체인색 상단 액센트), 영화 `MOVIE_CAP=3` + 더보기, 회차 `CHIP_CAP=8` + 더보기.
- **좌석 부족 강조**: 잔여/총석 15% 미만이면 칩 테두리·좌석수 적색.
- **오늘 0건 시 내일 폴백**: 오늘 상영 회차 없으면 자동으로 내일 조회 후 `내일` 배지 표시.
- **지점 데이터**: `data/theater-branches.json`(CGV 173 · 롯데 132 · 메가박스 111 = **416지점**, 2026-10-18) 빌드 타임 번들 → 드롭다운 즉시 표시(추가 요청 없음). 갱신은 로컬 전용 `scripts/test-branch-list.mjs` 재스크랩 후 복사.
- **인라인 지도**(12-13, [PLAN_INLINE_MAP_261213](../plans/tools/PLAN_INLINE_MAP_261213.md)): 세 체인에서 고른 지점을 체인 색 핀으로, 드롭다운을 바꾸면 핀·범위가 따라간다. 좌표는 `data/theater-coords.json`(**399/416곳**, 네이버 지역 검색으로 만든 표 — 생성 스크립트 `docs/guide/db/sync-theater-coords.mjs`, 앱은 파일만 읽음) · `lib/theater-coords.ts`. 표에 없는 지점은 지도에서만 빠진다
- **서울 리전**: `/api/showtimes`는 `preferredRegion='icn1'` — 한국 극장 API 접근(law-tool과 동일 이유).
