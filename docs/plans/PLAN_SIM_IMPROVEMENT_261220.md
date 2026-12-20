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
| A4 | 공통 재생 떼어 내기 | `lib/simclock.ts`(`clockAt` — `playFrac` 를 이것으로) + `components/sim/useSimClock.ts`(rAF·이어 재생·동작 줄이기) + `PlaybackButton`. 포물선이 이걸 쓰게 — **동작 불변**(배속·반복·화면 밖 멈춤은 쓰는 카드가 생길 때) | [PLAN_BIOSIM_ORGAN_261213](PLAN_BIOSIM_ORGAN_261213.md) §5-0 |

### B. TC 결과 뒤(기능 확장)
| # | 항목 | 막는 TC |
|---|---|---|
| B1 | 경사면 미끄러짐 재생(½at², 경사 끝, 정지 판정이면 안 움직임) | 포물선 끊김 |
| B2 | 충돌 재생(화면 속도 = 계산된 충돌 후 속도, 완전비탄성은 합체) | 포물선 끊김 |
| B3 | HH 두 조건 한 카드 비교 | BIO-05 |
| B4 | MathPlot 확대·이동·교점·꼭짓점 | MT-1·폰 폭 |

### C. 구조
- C1 biosim 프롬프트를 type 별로 나눠 싣기 — 3,403/4,200자, type 하나 더면 상한. 생물 3단계·심장 주기 전에.
- C2 HW·선택 카드 드묾 — 키워드 규칙 없이 라우터 문맥, 운영 표본이 쌓인 뒤.

### D. 수요 보고
- 결정 2단계(팔면체 면·형석·다이아몬드·hcp·COD) — [PLAN_CRYSTAL_VIZ_261211](PLAN_CRYSTAL_VIZ_261211.md) §5.

## 4. 검증
- 하니스: `test-physics-diagram`(재생 6건 그대로 + `clockAt` 경계) · tsc · 문서 검사.
- 사용자 TC(§5).

## 5. 사용자 TC(A)
| TC | 확인 | 기대 | 결과 |
|---|---|---|---|
| SIM-A1 | 노트북(세로 ~635px)에서 결정("NaCl 결정구조")·단백질("헤모글로빈 3D")·별자리("오리온자리") 카드 | 뷰어가 화면 절반 안쪽(~285px), 1080p 는 400px 상한, 폰은 그대로 | |
| SIM-A1b | 위 카드에서 창 크기 바꾸기 | 3D 가 새 크기에 맞게 다시 그려짐(잘림·늘어남 없음) | |
| SIM-A2 | 별자리 카드 위에서 휠 | 페이지가 스크롤되고 "Ctrl+스크롤로 확대" 안내가 잠깐, Ctrl/⌘+휠·트랙패드 핀치는 확대 | |
| SIM-A3 | 자유물체도·포물선 화살표를 마우스/손가락으로 누름 | 사각형 없이 강조만, Tab 으로 오면 주황 테두리 | |
| SIM-A4 | 포물선 PHY-02·04·05·06·09 다시(§8 과 같은 조작) | 12-06 과 같은 동작 | |

## 6. 결과(A, 12-20)
- A1 `CrystalRenderer`·`BioRenderer` 데스크톱 뷰어 `h-[clamp(260px,45dvh,400px)]`(폰 220px·4:3 그대로), 둘 다 `ResizeObserver` → NGL `handleResize` 가 이미 있어 크기 변화에 다시 그림. `ConstellationRenderer` 데스크톱 높이 `max(260, min(폭×0.6, innerHeight×0.45))`(창 resize 에 이미 반응).
- A2 별자리: 그냥 휠은 `preventDefault` 없이 통과(페이지 스크롤) + 1.2 s 안내(4개 언어 `wheelHint`), Ctrl/⌘+휠만 확대.
- A3 `Arrow`·자유물체도 화살표: `focus:outline-none` + `focus-visible:` 주황 테두리, iOS 누름 회색 상자(`-webkit-tap-highlight-color`) 투명.
- A4 `lib/simclock.ts` `clockAt`(배속·반복 인자 — 화면엔 아직 안 냄), `lib/physics/play.ts` `playFrac` 가 이걸로, `components/sim/useSimClock.ts`(재생·이어 재생·`seek`·`reset`·동작 줄이기)·`PlaybackButton.tsx`. 포물선 카드가 이 훅으로 — 조작 규칙은 그대로 옮김.
- 검증: knip·strict tsc·`lint:split`·`npm test` 76개(재생 6건 그대로 + 시계 3건). 화면 촬영은 못 함(dev 서버 메모리) → SIM-A1~A4 사용자 TC.
