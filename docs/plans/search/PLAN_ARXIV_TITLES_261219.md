# arXiv 제목 검색 — 요청한 논문·못 찾은 제목(PubMed 와 같게)

- 작성일: 2026-12-19 KST
- 상태: 구현·실측 완료 — [DEV_261219 §7](../../logs/2026/12/DEV_261219.md)(A 4/4·C 4/4·D 4/4, B 는 라우터 `general`)
- 관련: [PLAN_IMPROVEMENT_ORDER_261218](../roadmap/PLAN_IMPROVEMENT_ORDER_261218.md) 3-1 · PubMed 쪽 [DEV_261219 §3·§5](../../logs/2026/12/DEV_261219.md) · [REF_Paper](../../guide/REF_Paper.md)

## 1. 지금
- arXiv 도구(`search_arxiv`)는 `query` 하나뿐 — 제목으로 원본을 찾고 확인하는 단계가 없다. 카드에 `requested`·`notFound` 가 안 실린다.
- 실측(12-19, arXiv 공개 API 로 도구 직접): 모델이 제목을 그대로 넣으면 원본이 1번(`Attention Is All You Need` → 1706.03762, 뒤에 이름 비슷한 4편), 개념으로 줄이면 원본이 빠진다(`transformer attention mechanism`·`residual learning image recognition`). 빠져도 "못 찾음" 신호가 없어 다른 논문을 그 논문처럼 설명할 수 있다. 사진 속 여러 편은 검색어 하나로 한 편만.

## 2. 설계
- 제목 판정 공통부를 `server/agent/paper-title.ts` 로 — `titleMatches`(단어 겹침 ≥ 0.8)·`promoteTopicMatches`·`PAPER_TITLES_DESCRIPTION`·`MAX_TITLES`. PubMed·arXiv 가 같은 기준을 쓴다.
- arXiv `titles`(최대 3): 제목마다 `ti:"<제목>"` → 0건·불일치면 `ti:단어 AND …`(불용어 제외) → `titleMatches` 로 확인. 맞으면 `requested: true` 로 앞 번호, 아니면 `notFound`. 주제 검색(`query`)에 같은 논문이 있으면 건져 올린다(안전망). arXiv 간격 3 s 라 제목당 3~6 s 더 — `titles` 가 있을 때만.
- 두 공급자 경로(LangChain 스키마·OpenAI 레지스트리)에 같은 `titles` 설명.
- 정책 프롬프트(arXiv): PubMed 와 같은 `titles` 규칙·`notFound` 는 1문단에서 밝히고 다른 논문으로 대체 금지. 골든(`test-prompt-assembly` arXiv 사례) 갱신.
- 화면: 이미 `requested`·`notFound` 를 그린다 — 못 찾음 상자 문구만 출처별("PubMed 에서"/"arXiv 에서").

## 3. 완료 조건
- 하니스: 제목 검색어 모양·안전망·배선(두 경로)·화면 출처별 문구·프롬프트 골든.
- 도구 직접(공개 API, 무비용): 유명 논문 2~3편 `requested` 1번, 지어낸 제목 `notFound`.
- 🙋 실측(유료, 승인 뒤): 모델이 arXiv 논문 제목을 `titles` 에 넣는지 — 제목 직접 입력·개념만 물음 대조, 4모델.
