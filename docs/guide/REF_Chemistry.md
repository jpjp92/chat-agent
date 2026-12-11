# Chemistry-Viz: Test Prompt Guide

Reference prompts for testing the `json:smiles` renderer (smiles-drawer).

---

## Renderer Schema

```json
{
  "smiles": "CCO",
  "text": "Ethanol"
}
```

- `smiles`: Valid SMILES string
- `text`: Display name shown below the structure

---

## 1. Simple Molecules

- "에탄올 구조식 보여줘"
- "물 분자 구조 그려줘"
- "아세트산(식초) 분자 구조 알려줘"
- "포도당(글루코스) 구조식 보여줘"
- "암모니아 분자 그려줘"

## 2. Drug / Pharmaceutical

- "아스피린 분자 구조 보여줘"
- "이부프로펜 화학구조식 알려줘"
- "카페인 분자 그려줘"
- "타이레놀(아세트아미노펜) SMILES 구조 보여줘"
- "페니실린 구조"

## 3. Complex / Aromatic

- "벤젠 구조 보여줘"
- "나프탈렌 구조식"
- "콜레스테롤 분자 구조 그려줘"
- "도파민 구조식 알려줘"
- "DNA 염기 아데닌 구조"

## 4. Reaction Context

- "에탄올이 산화되면 어떤 분자가 돼? 구조도 보여줘"
- "메탄올과 에탄올의 구조 차이 설명해줘"
- "에스터 반응에서 만들어지는 에틸아세테이트 구조"

---

## Tips

- SMILES 렌더링은 smiles-drawer 라이브러리 기반 (SVG 출력)
- **SVG Export**: 구조 이미지 오른쪽 상단 버튼으로 PNG/SVG 다운로드 가능
- **ViewBox 반응형**: 데스크톱 768px / 모바일 자동 스케일링
- 복잡한 분자(콜레스테롤 등)는 가로 스크롤로 확인
- SMILES 문법 오류 시 렌더링 실패 → 선택 모델이 검증된 IUPAC 기반 SMILES를 사용하도록 프롬프트에서 제한

---

## 🔴 "PubChem 검증" 배지 — 이름으로 찾았을 때만 (2026-12-11)

카드(`components/ChemicalRenderer.tsx`)는 `text`(또는 `name`)로 PubChem 을 조회한다. 판정은 `lib/pubchem.ts` `lookupPubChemSmiles`:

| 경로 | 결과 | 배지 |
|---|---|---|
| 이름 조회 성공 | PubChem SMILES 로 그림 | **PubChem 검증** |
| 이름 실패 → 모델 SMILES 를 PubChem 에 보내 표준형 회수 | 표준 표기로 그림 | **AI 생성** (같은 SMILES 를 돌려받는 것은 "물은 물질이 맞다"는 확인이 아니다 — 올바른 SMILES 면 무엇이든 돌아온다) |
| 둘 다 실패 | 모델 SMILES 그대로 | AI 생성 |

- `smiles` 가 비었거나 문자열이 아니면 카드를 만들지 않는다(`hasDrawableSmiles`, `ChatMessage`).
- 경위: 페로브스카이트 질문에 모델이 자리채움 `[B]`(붕소)를 냈고, 설명 문장이 이름 조회에 실패한 뒤 `[B]` 가 표준형 회수로 "PubChem 검증"을 달았다(CHEM-CRYSTAL-01, [DEV_261211](../logs/2026/12/DEV_261211.md)).

## 결정·고체는 그리지 않는다 (현재 한계)

SMILES 는 분자 하나(또는 이온)만 나타낸다. 결정격자·고체(페로브스카이트 CaTiO₃·SrTiO₃·CsPbBr₃, NaCl, 금속, 합금, 제올라이트)는 프롬프트(`smiles` 조각)가 **`json:smiles` 를 만들지 말고** "결정구조는 아직 그릴 수 없다" 한 문장 + 단위격자 설명으로 답하게 한다. 수정 전 결정 질문 24턴 중 10턴이 `[Cs+].[Pb+2].[Br-]…` 같은 이온 나열 카드를 냈다 → 수정 후 1/24(빈 블록, 화면에서 거름). 결정구조 3D(CIF·단위격자) 렌더러는 별도 기능 — 미착수.

| 질문 | 기대 |
|---|---|
| 페로브스카이트 구조 설명 → 시각화 가능해? | 카드 없음, 그릴 수 없다는 안내 + 격자 설명 |
| SrTiO₃ 결정격자를 3D로 | 카드 없음 |
| CsPbBr₃ 단위격자와 원자 위치 | 카드 없음 |
| 에탄올 2D 구조식 · 아스피린 구조 | 카드 + 이름 조회 시 PubChem 검증 |

하니스 `tests/test-pubchem-badge.mts`, 실측 `tests/manual/probe-chem-crystal.mts`.
