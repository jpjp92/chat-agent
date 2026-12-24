# PLAN_CARD_PREVIEW_SHOTS_261211 — 카드 미리보기 페이지·스크린샷 (화면 확인 자동화)

> 작성: 2026-12-11 · 상태: **§8 결정 12-11, 1단계 진행** · 계기: 결정 카드 화면 검토를 사용자 스크린샷으로만 할 수 있었다 — 상자 색·아래첨자·첫 시점·카드 폭(본문 길이에 따라 크기가 바뀜)·모바일 높이를 다섯 번 주고받았다([DEV_261211 §5](../../logs/2026/12/DEV_261211.md))
> 본보기: dev 전용 미리보기 4종(`app/dev/{drug,loading,source-bar,weather}-preview`) · 브라우저 실측 [PLAN_UI_MEASURE_261115](../ui/PLAN_UI_MEASURE_261115.md) §3·§5

## 1. 결론
- **다섯 번째 미리보기 `app/dev/card-preview`.** 기존 4종과 같은 가드(`NODE_ENV === 'production'` 이면 `notFound()`). 렌더러를 직접 띄우지 않고 **`ChatMessage` 에 json 블록이 든 `content` 를 넣는다** — 블록 파싱·형식 판정(`normalizeCrystal`)·말풍선 고정 폭(`hasFixedCard`)까지 실제 경로 그대로 보인다.
- **찍는 조합: 본문 없음 / 짧음 / 김 × 데스크톱·모바일 × 라이트·다크.** 이번에 놓친 문제(본문 길이에 따라 카드 폭이 바뀜, 모바일에서 화면을 덮음)가 바로 이 축들이다.
- **데이터는 새로 만들지 않는다**: `test-crystal` 의 대표 입력 6개 + 실제로 저장된 `json:crystal` 블록. `lib/crystal/samples.ts` 한 곳에 두고 하니스와 미리보기가 함께 쓴다(경계값 검사는 `test-crystal` 안에 그대로).
- **Playwright 는 이미 쓰는 Python Playwright(C안, §5)** — `tests/manual/shoot-card-preview.py`. 레포 의존성·knip 예외 없음, CI 는 이 도구를 돌리지 않는다.
- **dev 서버 + Chromium 실행 중에는 verify·probe 와 동시에 돌리지 않는다**(§6).

## 2. 미리보기 페이지 — `app/dev/card-preview`
| 파일 | 내용 |
|---|---|
| `page.tsx` | 기존 4종과 같은 8줄: 프로덕션 404 → `<CardPreview />` |
| `CardPreview.tsx` | `'use client'`. 표본 선택·본문 길이·테마·언어 → `<ChatMessage message={…} language={…} />` |

- **실제 채팅 열과 같은 래퍼**: `App.tsx` 의 `main`(`px-4 sm:px-10 lg:px-20`) → `max-w-3xl w-full mx-auto` → `ChatArea`(`flex-col pt-4`). 이 클래스가 다르면 스크린샷 폭이 실제와 어긋난다 — 미리보기에 "App.tsx·ChatArea 와 같게" 주석, 바뀌면 같이 고친다.
- **상태는 URL 로**: `?sample=srtio3&body=none|short|long&theme=light|dark&lang=ko`. 스크립트는 URL 만 바꿔 찍는다(클릭 순서에 기대지 않음). 화면 위 선택 UI 는 사람이 볼 때용.
- 테마는 `source-bar-preview` 처럼 `<html>` 의 `dark` 클래스를 켜고, 떠날 때 원래대로.
- `message.content` 조립: `{앞 한 줄}\n\n```json:crystal\n{블록}\n```\n\n{뒤 본문}`.
  - **none**: 블록만(Cu·에탄올 답이 이랬다)
  - **short**: 앞 한 줄 + 뒤 한 문장
  - **long**: 앞 한 줄 + 뒤 3문단(말풍선이 최대 폭까지 열리는 경우)
  - 본문은 고정 중립 문장. 사용자 대화 원문은 쓰지 않는다.

## 3. 데이터 — `lib/crystal/samples.ts`
- **왜 `lib/`**: `tests/` 는 나중에 로컬 전용으로 뺄 예정(메모리 `tests-folder-local-only-later`). 앱 코드(미리보기)가 `tests/` 를 import 하면 그때 깨진다. 순수 데이터라 프로덕션 번들에는 미리보기가 import 할 때만 들어간다(미리보기는 프로덕션에서 404, 번들 포함 여부는 구현 때 `next build` 출력으로 확인).
- **입력 표본 — 대표 6개만**: SrTiO₃·CsPbBr₃(perovskite)·NaCl(rocksalt)·CsCl·Cu(fcc)·Fe(bcc) — 5유형 전부. `test-crystal` 은 이 6개를 import 해 쓴다. **경계값 입력**(모델 값 범위 자르기·기본값·지어낸 type·잘못된 원소 기호·역할 누락)은 표본이 아니라 검사이므로 `test-crystal` 안에 그대로 둔다(43건 유지).
- **저장 블록**: 모델이 실제로 낸 `json:crystal` 블록 원문 2~3개(제목 형식 `구리(Cu)`, 모델 `a` 값 포함 등 — 형식 판정 경로를 그대로 탄다). 출처: 12-11 사용자 본인 테스트 대화의 DB 저장분에서 **블록 JSON 만** 추출(사용자 승인 12-11) — 쿼리가 블록 부분만 잘라 내고 질문·본문은 읽지 않는다.
- 다른 카드 표본(분자·별자리·물리 도해)은 2단계(§7). 같은 페이지에 `sample` 만 늘린다.

## 4. 스크린샷 — `tests/manual/shoot-card-preview.mts`
- **Python**(`tests/manual/shoot-card-preview.py`, `check-chart-axis-pixels.py` 와 같은 방식) — 동사 접두 규칙(`test-` 금지) `shoot-`. `tests/README.md` `manual/` 절에 등록.
- **조합**: 본문 3 × 뷰포트 3(데스크톱 1280×900, **노트북 1280×640**, 모바일 390×844) × 테마 2 = **18장**/표본. 기본 표본 SrTiO₃·Cu(결합 없음)·NaCl 3개 → 54장. 노트북은 12-11 그램(배율 200%, 세로 ~635) 문제 — 폭은 데스크톱인데 세로가 짧다([PLAN_SHORT_VIEWPORT_261211](../ui/PLAN_SHORT_VIEWPORT_261211.md)). `--sample=`·`--vp=` 로 좁히기·늘리기. **360px 은 2단계(별자리) 기본에** — 별자리 캔버스 최소 280px 경계.
- **안정화**: NGL 은 자동 회전이 켜진 채 뜬다 → 스크립트가 카드 안의 `button[aria-pressed="true"]` 중 회전 버튼을 눌러 끈 뒤 찍는다 — 글자로 찾지 않아 언어 무관(렌더러는 고치지 않음). 1×1×1 버튼도 `aria-pressed="true"` 라, 조작 줄의 **마지막** 눌림 버튼(회전)을 고른다. 캔버스가 그려질 때까지 대기(캔버스 픽셀이 배경색만이 아닐 때) + 고정 300 ms.
- **자동 판정(JSON 으로 함께 저장)** — 사진은 사람이 보고, 숫자는 스크립트가 본다:
  | 항목 | 기준 |
  |---|---|
  | 카드 폭 | 같은 뷰포트·테마에서 본문 none/short/long 의 카드 폭 차이 ≤ 1 px(`hasFixedCard`) |
  | 가로 넘침 | `scrollWidth ≤ clientWidth`(페이지·카드) |
  | 모바일 카드 높이 | ≤ 뷰포트 높이 × 0.9 |
  | 노트북 카드 높이 | ≤ 뷰포트 높이 − 하단 영역(입력창 실측 ~130px) — 조작 버튼이 입력창에 가려지지 않음 |
  | 조작 버튼 | 모바일에서 4개가 한 줄(같은 `top`) |
  | 형식 판정 | 카드가 실제로 그려짐(블록이 글로 새지 않음) |
- **출력**: 스크래치 폴더(`PNG` + `result.json`). 레포에 넣지 않는다. 대화에서는 실패 항목 + 필요한 사진 몇 장만 본다.
- **한글 글꼴**: headless Chromium 에 한글 글꼴이 없어 11-15 스크린샷의 한글이 깨졌다. WSL 에서 Windows 맑은 고딕(`/mnt/c/Windows/Fonts/malgun*.ttf`)을 `~/.local/share/fonts` 로 링크 + `fc-cache` (sudo 없음, 레포 밖). 스크립트 시작 때 `fc-list :lang=ko` 가 비면 이 안내를 출력하고 멈춘다.

## 5. Playwright 를 어떻게 들이나
| | A. devDependency | B. `tests/manual` 전용 + knip 예외 | **C. Python Playwright (결정)** |
|---|---|---|---|
| 설치 | `package.json`·lock 에 고정 버전 | 쓸 때만 `npm i --no-save playwright@<버전>` — 다음 `npm ci` 가 지우면 다시 | **이미 설치됨** — 사용자 Python(`~/.local`, playwright 1.55). `check-chart-axis-pixels.py` 가 쓰는 것 |
| CI | `npm ci` 마다 받는다(쓰지 않는 패키지) | 영향 없음 | 영향 없음 |
| knip | 깨끗 | `ignoreDependencies: ["playwright"]` 한 줄 필요 | **불필요** — knip 은 `.py` 를 보지 않는다 |
| tsc | — | 영향 없음(`include` 에 `tests/` 없음) | 영향 없음 |
| 브라우저 | 버전 맞춤 필요 | 캐시 1248 과 맞는 버전 찾기 | **캐시된 `chromium_headless_shell-1187` 사용**(아래 확인) |

- **12-11 확인**: 캐시의 `chromium_headless_shell-1248` 은 Python Playwright 것이 **아니다**(Node 쪽 다른 버전이 받은 것). Python playwright 1.55 의 `driver/package/browsers.json` 은 chromium·headless-shell **1187** — 이것도 캐시에 있고, headless 실행·한글 문자열 페이지 열기까지 확인(Chromium 140.0.7339.16). → **C 로 결정**, 새로 받는 것 없음.
- C 의 비용: Python 이라 운영 코드(TS)를 import 하지 못한다 — 이 도구는 브라우저로 페이지만 열고 DOM 을 재므로 문제없다(판정 대상은 화면). 실행 환경은 머리 주석에 `python3 + playwright 1.55(~/.local)`.
- A 로 바꿀 때: 판정을 CI 하니스로 올릴 때(CI 에 브라우저 설치가 붙는다 — PLAN_UI_MEASURE §4-2). 이 결정이 PLAN_UI_MEASURE §4-1(devDependency vs npx)의 답도 된다 — 브라우저 실측은 Python Playwright 로.

## 6. 실행 규칙 (메모리)
- 머신 3.7 GB. dev 서버(~600 MB+) + Chromium(탭당 수백 MB)이 함께 뜬다.
- **dev 서버 + Chromium 실행 중에는 verify(skill `verify-commit`)·probe(skill `model-probe`)를 동시에 돌리지 않는다.** 순서대로: 찍기 → 브라우저 종료 → (dev 서버 끄고) verify.
- 시작 전 `free -m` 가용 1.5 GB 이상. 브라우저는 스크립트 `finally` 에서 반드시 닫는다. 뷰포트별로 페이지를 닫아 탭을 쌓지 않는다.
- dev 서버를 내가 켰으면 끝나고 내가 끈다. 사용자가 켠 것은 그대로 둔다.
- 이 규칙은 `.claude` 스킬(`viz-block` 화면 확인 단계, `verify-commit` 0단계)에도 한 줄씩.

## 7. 단계
1. ✅ `lib/crystal/samples.ts`(대표 6 + 저장 블록 원문 3 — 12-11 저장분 9개 중 중복 뺌, 모델 `a` 값 낸 블록은 없었음) + `test-crystal` 이 import(43 → 45건: 표본 6개 5유형·표 값, 저장 블록 형식 판정 통과).
2. ✅(코드) `app/dev/card-preview` 두 파일 — tsc·eslint 통과. 화면 확인은 메모리 부족(가용 1.0 GB < 1.5 GB)으로 대기. 프로덕션 404(가드).
3. ✅ 한글 글꼴 링크(로컬, 레포 밖) — `fc-list :lang=ko` 에 맑은 고딕.
4. `tests/manual/shoot-card-preview.py` + `tests/README` 등록(knip 예외 없음).
5. 첫 실측: 결정 3표본 × 12장 — 판정 표를 DEV 로그에, 12-11 사용자 스크린샷과 같은지 대조(같아야 이 도구를 믿는다).
6. 2단계: (분자 7개는 12-11 먼저 넣음 — 아세톤~파클리탁셀, 측정은 PLAN_SHORT_VIEWPORT §2-1) 별자리·물리 도해·생물 표본을 같은 페이지에 — 카드 폭 통일(c41a9b8) 뒤 남은 모바일 확인(TODO "결정 카드 남은 화면 확인")을 이걸로.

## 8. 결정 (12-11, 사용자)
1. Playwright: Python Playwright 가 캐시 브라우저를 쓰면 C — **확인 결과 1187 로 C**(§5).
2. 저장 블록: 12-11 본인 테스트 대화 DB 저장분에서 `json:crystal` 블록 JSON 만 추출(질문·본문은 읽지 않음).
3. 뷰포트: 1단계는 모바일 390 하나. 360 은 2단계(별자리) 기본에.
- 추가: 회전 버튼은 `button[aria-pressed="true"]` 로(언어 무관). `samples.ts` 엔 대표 6개만, 경계값 검사는 `test-crystal` 안에.

## 하지 않는 것
- CI 브라우저 테스트(판정은 수동 도구에서만).
- 렌더러 수정(회전은 버튼 클릭으로 끈다) — 찍다 찾은 문제는 목록만, 수정은 별도 요청.
- 스크린샷·결과 JSON 커밋.
