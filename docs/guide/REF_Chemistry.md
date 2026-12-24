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

## 결정구조 — `json:crystal` (2026-12-11)

LLM 은 **유형과 원소만** 낸다. 원자 좌표·결합·배위수·Z 는 `lib/crystal/` 가 계산하고, PDB 문자열(`CRYST1` 단위격자 · `CONECT` 결합)로 만들어 NGL(`json:bio` 와 같은 뷰어)이 그린다 — [PLAN_CRYSTAL_VIZ_261211](../plans/viz/PLAN_CRYSTAL_VIZ_261211.md).

```json:crystal
{ "type": "perovskite", "title": "SrTiO₃", "elements": { "A": "Sr", "B": "Ti", "X": "O" } }
```

| `type` | 원소 | 결합 | 배위수 | Z |
|---|---|---|---|---|
| `perovskite` | A·B·X | B–X(a/2, BX₆ 팔면체) | B 6 · A 12 | 1 |
| `rocksalt` | M·X | M–X(a/2) | 6 · 6 | 4 |
| `cesium-chloride` | M·X | M–X(a√3/2) | 8 · 8 | 1 |
| `fcc` | M | — | 12 | 4 |
| `bcc` | M | — | 8 | 2 |

| 구성 | 위치 |
|---|---|
| 좌표·결합·배위수·화학식 | `lib/crystal/structure.ts` |
| 형식 판정·격자 상수 표 | `lib/crystal/params.ts` `normalizeCrystal` — 모르는 type·원소 기호가 아닌 값(`MA`·`ABX3`)·빠진 역할이면 그리지 않음 |
| NGL 입력 | `lib/crystal/pdb.ts` |
| 렌더러 | `components/CrystalRenderer.tsx` — 역할별 색·크기, 결합 막대, 단위격자 상자, 1×1×1 ↔ 2×2×2, 자동 회전, 시점 초기화(비스듬한 첫 각도), 이미지 저장. 모바일은 뷰어 220px 고정 |
| 단위격자 상자 | NGL `unitcell` 표현이 아니라 **Shape 로 모서리 12개를 직접** 그린다 — NGL 2.5 `unitcell` 은 `colorValue` 를 무시해 늘 주황(Sr 등 A 자리 색과 겹침). 테마별 회색, 2×2×2 에서도 1칸만 |
| 프롬프트 | `server/agent/prompt.ts` `crystal` 조각 — chemistry 의도에만 |
| 하니스 | `tests/test-crystal.mts` |

- **격자 상수**: 대표 물질 표(문헌값: SrTiO₃ 3.905 · CsPbBr₃ 5.87 · NaCl 5.64 · Cu 3.615 · Fe 2.866 …)가 우선, 없으면 모델 값(2~10 Å 로 자름)을 "근사", 그것도 없으면 "예시 값". 카드에 출처를 적는다.
- **이상적 입방정 모형**이다. 실제 CsPbBr₃·CaTiO₃ 는 상온에서 팔면체가 기운 사방정 — 카드와 본문이 밝힌다.
- 지원 밖(형석·섬아연석·다이아몬드·hcp·스피넬·층상)은 블록 없이 글로. `json:smiles` 는 결정·고체에 쓰지 않는다(위 절).

| 질문 | 기대 |
|---|---|
| 페로브스카이트 구조 설명 → 시각화 가능해? | `json:crystal` perovskite(예: SrTiO₃) |
| SrTiO₃ 결정격자를 3D로 | perovskite Sr·Ti·O, a 3.905(문헌값) |
| CsPbBr₃ 단위격자와 원자 위치 | perovskite Cs·Pb·Br, a 5.87 + 이상적 모형 안내 |
| NaCl 결정구조 / 구리 결정구조 / 철(α) 결정구조 | rocksalt / fcc / bcc |
| 형석 구조 보여줘 | 카드 없음, 아직 못 그린다는 안내 + 글 |
| 에탄올 2D 구조식 · 아스피린 구조 | `json:smiles`(회귀) |

실측: `tests/manual/probe-chem-crystal.mts`(결정 질문의 crystal 카드·smiles 0, 분자 질문 smiles 회귀).
