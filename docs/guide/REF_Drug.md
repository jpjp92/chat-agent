# Drug-Viz: Test Prompt Guide

Reference prompts for testing the `json:drug` renderer and the drug identification pipeline. Gemini uses MFDS + Google/DDG fallback; GPT uses strict `search_drug_info` function calling, MFDS lookup, and OpenAI `web_search` synthesis.

---

## Renderer Schema

```json
{
  "name": "슈다페드정",
  "engName": "Sudafed Tab.",
  "ingredient": "슈도에페드린염산염 60mg",
  "category": "비충혈제거제 (코막힘 완화)",
  "dosage": "1회 1정, 1일 3~4회 식후 복용",
  "image_url": "https://nedrug.mfds.go.kr/...",
  "pharm_url": "https://www.pharm.or.kr/search/drugidfy/show.asp?idx=...",
  "pill_visual": {
    "shape": "round | oval | capsule | other",
    "color": "white | yellow | pink | blue | green | other",
    "imprint_front": "앞면 각인",
    "imprint_back": "뒷면 각인"
  },
  "efficacy": [
    { "label": "코막힘 완화", "icon": "fa-wind" }
  ]
}
```

---

## 1. Basic Drug Lookup (MFDS hit)

- "타이레놀 500 성분이랑 복용법 알려줘"
- "판콜에이 어떤 약이야?"
- "아목시실린 250mg 용법은?"
- "이부프로펜 400mg 효능 알려줘"

## 2. Pill Identification by Imprint (pharm.or.kr)

- "각인 ER 512 흰색 타원형 알약이 뭐야?"
- "앞면에 DL 뒷면에 50 찍힌 노란 원형 약 이름 알려줘"
- "하얀색 원형 알약인데 한쪽에 TYLENOL 500 써있어"

## 3. MFDS Fallback → Provider Search

Drugs not in MFDS DB — should trigger `search_web` tool call:

- Gemini 선택: Google grounding 후 DDG 보조
- GPT 선택: 로컬 함수 결과를 Responses에 되돌리고 OpenAI `web_search`로 공식 표기·효능·안전성을 검증
- 내부 DB/키/쿼터/fallback 상태는 사용자 답변에 노출하지 않는다

- "제놀 푸로탑 성분 알려줘"
- "게로비탈 효능이 뭐야?"
- "오쏘몰 이뮨 성분표 알려줘"

## 4. Image-based Identification (Vision Node)

Attach a pill photo and ask:

- "이 알약이 뭔지 알려줘"
- "사진 속 약 이름이랑 용법 알려줘"
- "이 캡슐이 무슨 약이야?"

### MFDS Local Pill DB (`mfds_pills`)

`mfds_pills` is the local Supabase copy of MFDS pill identification data. The current production flow uses it primarily for image-based pill identification:

1. Router detects image + medical/pill keyword.
2. Vision node extracts `imprint_front`, `imprint_back`, `color`, `shape`.
3. `identify_pill` calls `searchMfdsPills()` first.
4. If local MFDS lookup fails, it falls back to `pharm.or.kr` scraping.

Current runtime usage:

- Strongly used: image-based visual identification.
- Underused: text-based drug info lookup (`search_drug_info`) still calls the MFDS Open API directly.
- `/api/pill-search` was removed on 2026-08-29 (no caller). `searchPill()` remains, reached only through the agent tool in `server/agent/tools.ts`.

DB audit snapshot (2026-06-04):

- Total rows: `22,555`
- `item_name`, `entp_name`, `chart`, `drug_shape`, `color_class1`, `item_image`, `etc_otc_name`: 100% populated
- `class_name`: 22,553 rows
- size fields (`leng_long`, `leng_short`, `thick`): about 99.8% populated
- rows with actual `mark_codes`: 2,117 rows (9.4%)
- rows without mark codes but with color/shape/image: 20,438 rows (90.6%)

Implications:

- The table is valuable beyond imprint search because name, class, OTC/Rx type, form, image, shape, color, and size are highly complete.
- Imprint-based identification is strong when `mark_codes` exist, but most pills require candidate ranking based on visual metadata rather than imprint alone.
- For text drug cards, `mfds_pills` can serve as a fast local source for visual/classification fields before or instead of a live MFDS API call.

## 5. Multi-Drug Comparison

- "타이레놀이랑 애드빌 차이 알려줘" — should return two `json:drug` blocks or a comparison
- "이부프로펜 vs 나프록센 어떤 게 더 강해?"

---

## Tips

- **pharm.or.kr 딥링크**: `pharm_url` 필드가 있으면 약품 카드 하단에 "약학정보원" 버튼 표시
- **ConnectDI 이미지**: `image_url`은 MFDS nedrug 이미지 URL 또는 ConnectDI에서 파싱한 URL
- **소스 칩**: DDG fallback 시 하단 소스 칩으로 출처 URL 표시됨
- **식약처 칩**(10-25): 약 카드 답은 카드 `mfds_url`(nedrug 상세)이 "식약처 의약품안전나라 · 약 이름" 칩으로 붙는다. 웹 출처에 이미 `mfds.go.kr` 가 있으면 생략. `connectdi.com` 칩은 화면이 따로 붙인다(`ChatMessage.tsx`, 이름은 카드와 같은 파서 `lib/message-parts.ts` `extractDrugChips` — 12-18) → [DEV_261025 §2](../logs/2026/10/DEV_261025.md)
- **카드 URL**: GPT 카드의 `image_url`·`mfds_url`·`connectdi_url` 은 도구 값으로 덮어쓴다(모델이 인코딩을 깨뜨림) → [DEV_261024 §7](../logs/2026/10/DEV_261024.md)
- **각인 검색 팁**: 각인은 대소문자 구분 없이 입력, 뒷면 생략 가능
