# PLAN_SMILES_LOOP_GUARD_261212 — 긴 SMILES 생성 루프 막기

> 작성: 2026-12-12 · 상태: **A·B' 구현·실측 완료(루프 9/14 → 1/15), 커밋 전** · 계기: 고분자 카드 실측에서 gpt-6-luna 반코마이신 카드 빠짐 → 본문을 보니 SMILES 생성 루프([PLAN_POLYMER_REPEAT_UNIT_261212](PLAN_POLYMER_REPEAT_UNIT_261212.md) §8·§9)
> 관련: [DEV_261211](../../logs/2026/12/DEV_261211.md) (12-12 줄) · [PLAN_PUBCHEM_ENGLISH_NAME_261211](PLAN_PUBCHEM_ENGLISH_NAME_261211.md)

## 1. 증상과 원인
- gpt-6-luna 가 펩타이드형 큰 약물의 SMILES 를 쓰다 `NC(C(=O)NC(C(=O)…` 를 끝없이 되풀이 — 블록이 닫히지 않은 채 1만~1만2천 자.
- **지금 프롬프트(고분자 줄 없음)에서도 생긴다**: gpt-6 반코마이신 2/8 · 답토마이신 2/3 · 사이클로스포린 0/3 = 4/14. 고분자 줄(B)이 있으면 9/14 로 악화.
- 정상 SMILES 실측 최대 607자(반코마이신), 루프 최소 9,817자.
- 사용자에게: GPT·Gemini SDK 경로는 **비스트리밍**이라 서버가 출력 상한까지 다 만든 뒤 한 번에 보낸다 — 그동안 로딩, 화면은 미완성 블록을 조용히 버려(`ChatMessage.tsx` 미완성 블록 처리) 카드도 블록 뒤 설명도 없는 답. **DB 에는 1만 자짜리 블록이 저장돼 다음 턴마다 대화 기록으로 모델 입력에 다시 들어간다.**

## 2. 방안
| 안 | 내용 | 판단 |
|---|---|---|
| **A. 큰 분자는 SMILES 를 쓰지 않는다** | 프롬프트: "비수소 원자 ~60 이상이면 `"smiles": ""` + 정확한 영어 `name`" → 카드가 PubChem 이름 조회로 구조를 받는다. PubChem 에서 못 찾으면 카드를 숨김 | **근본** — 긴 SMILES 생성 자체가 없어진다. 이름 조회는 이미 하고 있어 지연 0, 구조는 PubChem 것이라 더 정확 |
| B. 스트림 중에 끊기 | 시각화 블록 안 반복·길이 초과 감지 → 생성 중단 | GPT·Gemini SDK 가 비스트리밍이라 지금은 못 붙임 — OpenAI Responses 스트리밍 전환이 먼저(별도, §5) |
| **B'. 완성본에서 걷어내기** | 보내기·저장 직전 닫히지 않은·1,500자 넘는 `json:smiles` 블록 제거(`server/agent/smiles-guard.ts`) | 시간·출력 토큰은 못 아끼지만 **DB·다음 턴 입력 오염**을 막는다. 모든 경로 공통 |
| C. 고분자 줄을 라우터가 고분자라고 볼 때만 | | A 로 루프가 없어지면 불필요 — A 결과를 보고 판단 |

- 반복 패턴 감지(짧은 주기 반복)는 버림: 루프 13건 중 7건만 잡고 정상 SMILES 4건 오탐(사이클로스포린처럼 `C(C(=O)N(C(` 가 실제로 되풀이되는 분자). 길이 상한은 데이터상 깔끔히 갈린다.

## 3. 구현
- 프롬프트 `smiles` 조각 한 줄(약 이름 예시 없음 — 이름을 들면 GPT 가 그 약을 특별 취급해 회귀했다, 고분자 PLAN §8): "For a large molecule (more than about 60 non-hydrogen atoms), write "smiles": "" and give its exact English "name" — the app draws PubChem's structure. Do not attempt a long SMILES." 골든 +184.
- `hasDrawableSmiles`: SMILES 또는 영어 `name` 이 있으면 카드. `ChemicalRenderer`: SMILES 가 비면 대체 없이 이름 조회만, 못 찾으면 `null`(카드 숨김). 고분자 표에 있으면 표 구조.
- `smiles-guard.ts` → `stream-dispatch` 두 곳(generator 최종 메시지 — OpenAI·LangChain, SDK 완성본 콜백 `trackingEvent`). 제거하면 `[smiles-guard]` 경고 로그(모델·intent).
- 하니스: `test-smiles-guard` 8, `test-pubchem-badge` +3.

## 4. 확인
- 실측(B 만, gpt-6): 반코마이신·답토마이신·사이클로스포린 × 5 — 루프 0·이름만 블록·PubChem 검증. 회귀: 4모델 × 카페인·파클리탁셀.

## 5. 남은 일
- OpenAI Responses 스트리밍 전환(B 의 전제) — 사용자 체감(첫 글자까지 시간)도 좋아지지만 route 의 완성본 처리·카드 고정·인용 교정이 모두 걸려 범위가 크다. 루프가 A 뒤에도 운영 로그(`[smiles-guard]`)에 보이면 착수.

## 6. 결과 (12-12, `probe-chem-polymer.mts` B 만)
| gpt-6-luna | 고분자 줄만(앞) 루프 | A 적용 뒤 루프 | 이름만 블록 |
|---|---|---|---|
| 반코마이신 | 6/8 | **0/5** | 5/5 |
| 답토마이신 | 2/3 | **0/5** | 5/5 |
| 사이클로스포린 | 1/3 | **1/5** | 2/5 |
| 합계 | 9/14 | **1/15** | 12/15 |
- 남은 1건: 사이클로스포린(비수소 원자 85)에서 SMILES 를 직접 쓰다 루프 — B' 가 완성본에서 걷어낸다(카드 없음, 앞 글 유지, DB 오염 없음).
- 회귀(4모델): 카페인 4/4 SMILES 그대로, 파클리탁셀(62) 3/4 이름만·1/4 SMILES — 둘 다 카드.
- 이름 조회: Vancomycin·Daptomycin·Cyclosporine·Ciclosporin·Cyclosporin A·Paclitaxel 모두 PubChem 검증.
- 호출: 15턴 + 8턴. (앞선 원인 확인 28턴: A/B 각 반코마이신 8·답토마이신 3·사이클로스포린 3)
