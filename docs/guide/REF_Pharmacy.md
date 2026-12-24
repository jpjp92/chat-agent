# Pharmacy-Viz: Test Prompt Guide

Reference prompts for testing the `json:pharmacy` renderer and the pharmacy search pipeline (공공데이터포털 전국 약국 API).

> ⚠️ API 키 만료일: **2028-05-06** (PHARM_KEY — 재신청 필요)

---

## Renderer Schema

```json
{
  "query": "강남구 약국",
  "pharmacies": [
    {
      "name": "강남약국",
      "address": "서울특별시 강남구 테헤란로 123",
      "phone": "02-1234-5678",
      "lat": 37.5012,
      "lon": 127.0396,
      "hours_today": "09:00~18:00",
      "is_open_now": true,
      "hours": {
        "mon": "09:00~18:00",
        "tue": "09:00~18:00",
        "wed": "09:00~18:00",
        "thu": "09:00~18:00",
        "fri": "09:00~18:00",
        "sat": "09:00~13:00",
        "sun": "휴무",
        "holiday": "휴무"
      }
    }
  ],
  "summary": "강남구 약국 5개를 찾았습니다."
}
```

> `hours_today`는 `"09:00~18:00"` 형식. `is_open_now`는 현재 KST 기준 영업 여부.

---

## 1. 구/동 단위 검색

- "강남구 약국 찾아줘"
- "마포구 근처 약국 알려줘"
- "홍대 근처 약국"
- "서초구 반포동 약국 목록"
- "종로구 약국 영업시간 알려줘"

## 2. 지금 영업 중인 약국

- "지금 영업하는 강남구 약국 찾아줘"
- "야간 약국 어디 있어?" — 영업중 필터 + 결과 없을 시 전체 재조회
- "일요일에 여는 마포구 약국"
- "공휴일 영업 약국 서울 알려줘"

## 3. 특정 약국명 검색

- "강남 세브란스 약국 위치"
- "올리브영 약국 위치 알려줘"

## 4. 지역 + 추가 조건

- "강남구 압구정동 24시 약국"
- "용산구 이태원 약국"
- "송파구 잠실 약국 영업시간"

---

## Tips

- **영업중 우선 정렬**: 영업중(+100점) > 일/공휴일 영업(+20점) > 토요일 영업(+10점) 가중치 정렬
- **전화번호**: 모바일에서는 `tel:` 링크, 데스크톱에서는 클립보드 복사 + Toast
- **카카오맵 링크**: 위도/경도 기반 핀 링크
- **인라인 지도**(12-13, [PLAN_INLINE_MAP_261213](../plans/tools/PLAN_INLINE_MAP_261213.md)): 카드 안 카카오맵에 현재 페이지 항목을 목록과 같은 번호 핀으로(`components/PlaceMap.tsx`). 고른 핀(목록 hover·핀/항목 누름)은 색 뒤집기 + 나머지 흐리게, 누르면 그 핀으로 이동. 좌표 없는 항목은 핀·번호 없이 목록에만. 키는 서버 env `KAKAO_JS_API_KEY` 를 `/api/map-key` 가 내려주고, 없으면 지도 없이 링크만. SDK 는 카드가 화면에 들어올 때만
- **공공 API 장애 대체**(12-13, [PLAN_PLACE_FALLBACK_261213](../plans/tools/PLAN_PLACE_FALLBACK_261213.md)): 약국 API 가 응답하지 않으면(본문에 `<totalCount>` 없음·예외) 카카오 로컬 키워드 검색(PM9, 2쪽 30건, `server/kakao-local.ts`)으로 같은 카드 — `source: 'kakao'` + 안내 문구, 영업시간이 없어 영업중/종료 배지·"영업중 N개" 를 감추고 후속 사실 블록도 "닫음" 으로 세지 않는다. 한 번 실패하면 3분 동안 공공 API 를 건너뜀(`server/upstream-breaker.ts`). 키 `KAKAO_REST_API_KEY` 가 없으면 대체 없음
- **0건 시 fallback**: 공공데이터 API 0건이면 `search_web` DuckDuckGo 폴백
- **sigungu 띄어쓰기**: API는 `강남구` 형태 — "강남 구" 같이 입력해도 sanitize 처리됨
- **전국 1000건 조회**: 시군구 필터 후 클라이언트에서 동/약국명 필터링
