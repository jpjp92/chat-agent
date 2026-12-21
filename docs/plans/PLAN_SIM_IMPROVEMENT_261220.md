# 기존 시뮬레이터 개선(물리·생물·수학·결정·별자리)

> 작성일: 2026-12-20 · **상태: A1~A4 구현 — 사용자 TC(§5) 대기** · 계기: 사용자 "게스트 제거는 일단 두고 그전에 다른 시뮬레이터들 먼저 개선안 정리" · 순서 상위: [PLAN_IMPROVEMENT_ORDER_261218](PLAN_IMPROVEMENT_ORDER_261218.md) §1-1 C · TC: [PLAN_IMPROVEMENT_TC_261218](PLAN_IMPROVEMENT_TC_261218.md) §8

## 1. 결론
- 새 type 보다 **있는 카드의 결함·공통 부품부터**. TC 없이 할 수 있는 A1~A4 를 먼저 묶고, 기능 확장(B)은 §8 TC 결과 뒤.
- 물리는 사용 1위인 **경사면 재생을 충돌보다 먼저**(사용자 12-20 승인, [PLAN_PHYSICS_SIM_261205](PLAN_PHYSICS_SIM_261205.md) §4 순서 바꿈).

## 2. 사용 현황(운영 DB = dev Supabase, assistant 답 1,806개, 12-20 집계 — 대부분 테스트 대화라 참고용)

| 카드 | 답 | type |
|---|---|---|
| 물리 `diagram` | 63 | 경사면 26 · 포물선 16 · 자유물체도 12 · 충돌 9 |
| 생물 `biosim` | 51(전부 12월) | HH 45 · HW 2 · 선택 1(+ 12-05 구현 전 지어낸 type 3건 — 해결됨) |
| 분자 `smiles` | 42 | |
| 생물 3D `bio` | 16 | |
| 결정 `crystal` | 14 | 페로브스카이트 5 · 암염 4 · fcc 3 · CsCl 1 · bcc 1 |
| 수학 `mathplot` | 9 | |
| 별자리 | 7 | |

- 12-13 이후 답 140개: 수학 `\(…\)`·`\[…\]` 0건 → [PLAN_MATHPLOT_261213](PLAN_MATHPLOT_261213.md) §7 보정 후보에서 뺀다. 물리 본문 "45.00°" 되풀이 0건 → 닫음.
- HW·선택 카드가 드문 건 계산형 질문이 `math`·`general` 로 가서(12-13 실측 1/12) — C2.

## 3. 개선안

### A. TC 없이 지금(작고 위험 낮음)
| # | 항목 | 내용 | 근거 |
|---|---|---|---|
| A1 | 3D 뷰어 높이 | 결정·생물 3D: 데스크톱 `aspect-video` → `h-[clamp(260px,45dvh,400px)]`(모바일 그대로). 별자리: `height = max(260, min(폭×0.6, innerHeight×0.45))`(모바일 그대로) | [PLAN_SHORT_VIEWPORT_261211](PLAN_SHORT_VIEWPORT_261211.md) §3-1(②) 미착수 |
| A2 | 별자리 휠 | 그냥 휠은 페이지 스크롤(가로채지 않음), Ctrl/⌘+휠(트랙패드 핀치 포함)만 확대. 그냥 휠이면 카드 위에 한 줄 안내 잠깐 | TODO 보류 「사소」 |
| A3 | 화살표 포커스 사각형 | 물리 도해 화살표(`Arrow`·자유물체도)를 누를 때 사각형 없이, 키보드 이동 때만 테두리(`focus:outline-none` + `focus-visible:`) | DEV_261206 §4 사소 |
| A5 | 자유물체도 초기화 없앰 | 조절할 값이 없어 초기화가 하는 일이 강조·알짜힘 해제뿐(둘 다 같은 버튼으로 풀림) → `Card` `onReset` 선택, 자유물체도는 안 넘김 | 사용자 12-20 "자유물체도는 초기화가 왜 있는거임" |
| A6 | 별자리 별 좌표 보정 | 이름이 표에 있으면 RA·Dec·등급을 표 값으로(`lib/constellation/catalog.ts`, `data/bright-stars.json` d3-celestial BSD-3 493개) | 사용자 오리온 화면 12-20 — 운영 답 이름 있는 별 58개 중 17개 1° 넘게 틀림 |
| A7 | 자유물체도 계산 칸 `?` | 크기 없는 힘이 `mg = ? @ 270°` 로 나와 빠진 값처럼 읽힘(사용자 12-20) → `mg — 방향 270°`(4개 언어 `dir`), 크기 있으면 그대로 | SIM-A5 화면 |
| A8 | 자유물체도 수직항력을 코드가 계산 | 모델이 N 을 직접 써서 틀림(12-20 운영: 30° 위로 20N 에서 N 2.54, 실제 9.62 → ΣF 가 바닥 속). 프롬프트는 N 크기만 비우게, `solveNormal` 이 다른 힘의 법선 성분으로 풀고(0 이하면 면에서 떨어짐 — 수직항력·마찰 뺌), 카드에 "다른 힘과 균형으로 계산". 엘리베이터처럼 면에 수직으로 가속하면 모델이 N 을 준다 | 사용자 TC 화면 3장 |
| A4 | 공통 재생 떼어 내기 | `lib/simclock.ts`(`clockAt` — `playFrac` 를 이것으로) + `components/sim/useSimClock.ts`(rAF·이어 재생·동작 줄이기) + `PlaybackButton`. 포물선이 이걸 쓰게 — **동작 불변**(배속·반복·화면 밖 멈춤은 쓰는 카드가 생길 때) | [PLAN_BIOSIM_ORGAN_261213](PLAN_BIOSIM_ORGAN_261213.md) §5-0 |

### B. TC 결과 뒤(기능 확장)
| # | 항목 | 막는 TC |
|---|---|---|
| B1 | 경사면 미끄러짐 재생(½at², 경사 끝, 정지 판정이면 안 움직임) | 포물선 끊김 |
| B2 | 충돌 재생(화면 속도 = 계산된 충돌 후 속도, 완전비탄성은 합체) | 포물선 끊김 |
| B3 | HH 두 조건 한 카드 비교 | BIO-05 |
| B4 | MathPlot 확대·이동·교점·꼭짓점 | MT-1·폰 폭 |

### C. 구조
- C1 biosim 프롬프트를 type 별로 나눠 싣기 — 검토 12-20(§7). **지금은 안 함**: type 하나 더(~500자)는 상한 안(~3,900/4,200), **두 번째 새 type 을 넣을 때** 착수.
- C2 HW·선택 카드 드묾 — 키워드 규칙 없이 라우터 문맥, 운영 표본이 쌓인 뒤.

### D. 수요 보고
- 결정 2단계(팔면체 면·형석·다이아몬드·hcp·COD) — [PLAN_CRYSTAL_VIZ_261211](PLAN_CRYSTAL_VIZ_261211.md) §5.

## 4. 검증
- 하니스: `test-physics-diagram`(재생 6건 그대로 + `clockAt` 경계) · tsc · 문서 검사.
- 사용자 TC(§5).

## 5. 사용자 TC(A)
| TC | 확인 | 기대 | 결과 |
|---|---|---|---|
| SIM-A1 | 노트북(세로 ~635px)에서 결정("NaCl 결정구조")·단백질("헤모글로빈 3D")·별자리("오리온자리") 카드 | 뷰어가 화면 절반 안쪽(~285px), 1080p 는 400px 상한, 폰은 그대로 | 큰 창 NaCl·오리온 ✅(이전과 같은 크기, 상한 안 걸림) · 짧은 세로 남음 |
| SIM-A1b | 위 카드에서 창 크기 바꾸기 | 3D 가 새 크기에 맞게 다시 그려짐(잘림·늘어남 없음) | |
| SIM-A2 | 별자리 카드 위에서 휠 | 페이지가 스크롤되고 "Ctrl+스크롤로 확대" 안내가 잠깐, Ctrl/⌘+휠·트랙패드 핀치는 확대 | |
| SIM-A3 | 자유물체도·포물선 화살표를 마우스/손가락으로 누름 | 사각형 없이 강조만, Tab 으로 오면 주황 테두리 | |
| SIM-A4 | 포물선 PHY-02·04·05·06·09 다시(§8 과 같은 조작) | 12-06 과 같은 동작 | |
| SIM-A5 | "자유물체도 시각화 해줘" | ↺ 초기화 없음, 다른 물리 카드엔 그대로 | ✅ 12-20 PC(A3 도 — mg 눌러 사각형 없음) |
| SIM-A8 | "마찰 없는 바닥 위 2kg 상자를 수평에서 30° 위로 20N으로 당길 때 자유물체도" | N 9.62 N(다른 힘과 균형으로 계산), ΣF 17.32 N · 0°, 본문에 다른 N 값 없음 | |
| SIM-A6 | "오리온자리 시각화"·"사자자리 보여줘"(새 답이든 예전 답 다시 열기든) | 오리온 두 어깨(Betelgeuse·Bellatrix)가 같은 높이, 허리띠 세 별이 한 줄, Rigel·Saiph 아래 / 사자 낫 모양 | |

## 6. 결과(A, 12-20)
- A1 `CrystalRenderer`·`BioRenderer` 데스크톱 뷰어 `h-[clamp(260px,45dvh,400px)]`(폰 220px·4:3 그대로), 둘 다 `ResizeObserver` → NGL `handleResize` 가 이미 있어 크기 변화에 다시 그림. `ConstellationRenderer` 데스크톱 높이 `max(260, min(폭×0.6, innerHeight×0.45))`(창 resize 에 이미 반응).
- A2 별자리: 그냥 휠은 `preventDefault` 없이 통과(페이지 스크롤) + 1.2 s 안내(4개 언어 `wheelHint`), Ctrl/⌘+휠만 확대.
- A3 `Arrow`·자유물체도 화살표: `focus:outline-none` + `focus-visible:` 주황 테두리, iOS 누름 회색 상자(`-webkit-tap-highlight-color`) 투명.
- A4 `lib/simclock.ts` `clockAt`(배속·반복 인자 — 화면엔 아직 안 냄), `lib/physics/play.ts` `playFrac` 가 이걸로, `components/sim/useSimClock.ts`(재생·이어 재생·`seek`·`reset`·동작 줄이기)·`PlaybackButton.tsx`. 포물선 카드가 이 훅으로 — 조작 규칙은 그대로 옮김.
- 검증: knip·strict tsc·`lint:split`·`npm test` 76개(재생 6건 그대로 + 시계 3건). 화면 촬영은 못 함(dev 서버 메모리) → SIM-A1~A4 사용자 TC.
- A5·A6(12-20 이어서): `Card` `onReset` 선택. 별 좌표표 `docs/guide/db/sync-bright-stars.mjs` → `data/bright-stars.json`(24 KB, 렌더러 lazy 청크에만), `ConstellationRenderer` 가 `withCatalogStars` 로 바꾼 뒤 그림 — 예전 답도 다시 열면 바로잡힘. 하니스 `test-constellation-catalog` 13건(12-20 실제 오리온 답). 4단계 통과(하니스 77).

## 7. C1 검토(12-20)
- 지금 조각 3,403자 = 공통 1,465(SUPPORTED·BLOCKS·TEXT 머리·OTHER PROCESSES) + HH 926 + HW 487 + 선택 526. biology 의도 전체 6,095자. type 하나 평균 ~650자(스키마·예시·TEXT 규칙).
- 조각을 고르려면 **어느 type 인지 프롬프트 조립 전에** 알아야 한다. 후보:

| 안 | 방법 | 지연 | 위험 |
|---|---|---|---|
| ① 키워드로 type 고르기 | 사용자 글에서 "활동전위"·"하디" 등 | 0 | 의도 판정 키워드 덧대기와 같은 꼴 — 하지 않음(메모리 intent-context-over-keywords) |
| ② 라우터에 `biosim_type` 필드 | `research_goal` 처럼 같은 라우터 호출에 한 필드 | 0(같은 호출) | 라우터 프롬프트가 모든 턴에 ~300자 늘고, 잘못 고르면 스키마가 빠져 카드 없음 |
| ③ 도구로 스펙 받기 | 모델이 type 을 골라 도구로 스키마를 받음 | +1 왕복(수 초) | 지연 늘리지 않기 원칙에 어긋남 — 하지 않음 |
| ④ 목록 + 고른 type 상세 | 모든 type 의 한 줄 목록(이름·매개변수 키, ~120자/type)은 늘 싣고, 상세(TEXT 규칙·예시)는 ② 의 판정 type 만. **판정이 `none`/불확실이면 지금처럼 전부** | 0 | ② 의 오판을 "전부 싣기"로 받음 — 최악이 지금과 같음 |

- 추천 ④(② 위에). 착수 조건: 두 번째 새 type(심장 주기 + 생물 3단계 중 하나)을 넣을 때 — 그 전엔 상한 안이라 라우터를 건드릴 이유가 없다. 착수하면 라우터 A/B(biology 문장 + 다른 의도 회귀)와 `probe-biosim-generation` 수정 전후를 같이 잰다.


## 8. 후속 — A2 휠 안내가 안 닫힘(12-21 외부 검토, 코드 확인)
- `ConstellationRenderer` 휠 effect 가 `[zoom]` 에 걸려 있어, 그냥 휠로 안내가 뜬 뒤 1.2 s 안에 Ctrl/⌘+휠로 확대하면 zoom 이 바뀌며 정리 함수가 **닫기 타이머를 지운다** → 안내가 계속 떠 있다.
- 고칠 것: Ctrl/⌘+휠이면 안내를 바로 닫고, 타이머 정리는 언마운트 때만(별도 effect). TC SIM-A2 에 "일반 휠 직후 확대 → 안내 닫힘" 추가. 상태: 대기([PLAN_IMPROVEMENT_ORDER §1-0](PLAN_IMPROVEMENT_ORDER_261218.md) 2번).
