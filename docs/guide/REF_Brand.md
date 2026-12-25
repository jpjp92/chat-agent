# REF: Brand — AXVI Agent 이름·색·로고

> 작성: 2026-12-13 · 근거: [DEV_261213](../logs/2026/12/DEV_261213.md)

서비스 이름·색·로고를 쓸 때의 기준. 코드에 반영된 것과 아직 시안인 것을 구분해 적는다.

## 1. 이름
| 구분 | 표기 |
|---|---|
| 공식 영문명 | **AXVI Agent** |
| 공식 국문명 | **액스비 에이전트** |
| 축약 | AXVI |
| 패키지 | `axvi-agent` (버전 0.1.0) |
| 의미 | Axiom × Visual Intelligence |
| 슬로건 | *Reasoning Beyond Conversation.* |
| 옛 개발명 | Chat-Agent |

**코드에서 이 이름이 나오는 곳**: `package.json` 이름, `app/layout.tsx`(탭 제목·설명·`applicationName`·Open Graph), 개인정보처리방침·이용약관·고지 페이지, README.

**옛 이름을 그대로 두는 것**(바꾸면 호환이 깨지거나 외부 등록 이름이라서): GitHub 저장소 `chat-agent`, Vercel 프로젝트(운영 `chat-agent` — 12-19 `chat-agent-dev` 에서 이름 변경, 옛 운영 `chat-agent-legacy`), Supabase 프로젝트·스키마, 환경변수, localStorage `chatagent.oauthProvider`, `Symbol.for('chat-agent.*')`, LangSmith 프로젝트명, NCBI `tool: 'chat-agent'`, 날씨 API User-Agent, Google OAuth 클라이언트 이름 `chat-agent-web`(사용자에게 안 보임). DEV 로그·PLAN 의 옛 이름은 당시 기록이라 고치지 않는다.

**화면에 이름이 없는 곳**: 헤더·사이드바·환영 문구·로그인 창·시스템 프롬프트에는 서비스 이름 자체가 없다. 넣으려면 화면 배치 변경(헤더·사이드바)이나 답변 실측(프롬프트)이 따르므로 별도로 정한다.

## 2. 색
**브랜드 색 — 로고·아이콘·강조 장식용(글자색으로 쓰지 않는다)**
| 이름 | 값 | Tailwind | 앱에서 | 흰 배경 대비 |
|---|---|---|---|---|
| Indigo | `#6366F1` | indigo-500 | 이미 씀 | 4.47 |
| Purple | `#A855F7` | purple-500 | 이미 씀 | 3.96 |
| Cyan | `#22D3EE` | cyan-400 | **새 강조색**(앱에 없던 색) | 1.81 — 밝은 배경에 얇은 선·글자 금지 |
| Slate | `#94A3B8` | slate-400 | 이미 씀 | 2.56 |

**글자색 — 대비 4.5:1 이상**
| 배경 | 주요 글자 | 보조 글자 |
|---|---|---|
| 밝은 배경 | Indigo 700 `#4338CA` (흰 배경 7.90) | Slate 600 `#475569` (7.58) |
| 어두운 배경(남색) | Indigo 300 `#A5B4FC` (남색 `#0F1029` 대비 9.35) | Slate 300 `#CBD5E1` (12.56) |

## 3. 로고
**구성**(2026-12-13 기획 확정, 시안 이미지)
- 정사각형 심볼: A 와 X 가 리본으로 겹친 모양, 둥근 남색 타일 위 청록 → 인디고 → 보라 그라데이션.
- 리본 가로 로고 "AXVI": 밝은 배경용·어두운 배경용, 1도(흑백) 버전.

**쓰는 법**
- **대표 조합 = 정사각형 심볼 + "AXVI Agent" 글자.** 앱 머리글·README·문서·콘솔 아이콘.
- 리본 "AXVI" + "AXVI Agent" 조합은 큰 홍보 이미지에만(이름이 두 번 반복되므로).
- 부제 "Axiom × Visual Intelligence" 는 큰 크기에서만 — 작은 화면·아이콘 옆에서는 읽히지 않는다.

**제작 상태**
| 항목 | 상태 |
|---|---|
| 기획 시안 | ✅ 확정(이미지) |
| 벡터(SVG) 원본 | ⬜ 없음 — 12-20 사용자가 GPT 로 SVG 코드(path·linearGradient, `<image>`·글자 `<text>` 없이) 4종(심볼·타일 없는 심볼·가로형 밝은/어두운)을 받기로. 받으면 `<image>` 숨김·16~512px 렌더·크기 검증 |
| 글꼴 | ⬜ "AXVI Agent"·부제를 실제 OFL 글꼴(Montserrat·Inter 등)로 조판 |
| 실제 크기 시험 | ⬜ SVG 를 16·32·64·128px 로 줄여 흰 배경·남색 배경·브라우저 탭에서 확인(시안의 크기 표는 그림이다). 16px 이 뭉개지면 단순화 버전 |
| 카카오 앱 아이콘 | ✅ 정사각형 심볼(시안 이미지를 잘라 512px PNG 213KB, 상한 250KB) |
| Google 동의 화면 로고 | ⬜ 비워 둠 — 올리면 Google 인증 검토가 따른다(홈페이지·개인정보처리방침·약관 링크, 도메인 확인 필요) |
| 앱 파비콘·아이콘 | 🟡 **임시 적용 12-20** — 사용자가 준 정사각형 심볼 PNG(256, 투명 모서리)로 `app/icon.png`(탭 파비콘) · `app/apple-icon.png`(180, 모서리까지 타일색 `#060738` 로 채움 — iOS 가 스스로 둥글게 자르므로 투명 모서리는 검게 보인다). 크기 시험: 32·48px 또렷, 16px 은 알아볼 정도, 남색 탭에선 타일 가장자리가 묻힘. 안드로이드 "홈 화면에 추가"용 `app/manifest.ts`(이름 AXVI Agent·짧은 이름 AXVI, `display: browser` — standalone 은 카카오 리다이렉트 로그인·iOS 키보드 보정 때문에 따로 시험 뒤) + `public/icon-192.png`·`icon-192-maskable.png`(타일째 86% 로 줄여 같은 색 바탕 — 원형으로 잘라도 심볼 온전). SVG 확정 뒤 `app/icon.svg`·512px 아이콘으로 바꾸고 `app/opengraph-image.png`(가로형 1200×630) 추가 |
| 공유 이미지 | ✅ 12-24 — `app/opengraph-image.jpg`(1200×630, 남색 바탕 + 심볼·흰 글자, 57KB)·`opengraph-image.alt.txt`, 기준 주소 `metadataBase` = `https://axvi.app` |
| 안드로이드 maskable | ✅ 12-24 — 192·512px, 심볼 폭 65%. 전 것은 타일 테두리 선이 비쳤다 |
| 가로형(심볼 + 글자) PNG | 🟡 밝은·어두운 배경용 투명 PNG(`reference/now/brand/logos/edited/`, git 제외) — 락업 시안에서 글자를 분리해 만듦. 리본 워드마크 "AXVI" 는 어두운 배경에서 V·I 가 묻혀 밝은 배경에만 |
| 로그인 창 로고 | ✅ 12-25 — 가로형, 부제 없이(`public/axvi-agent-{light,dark}.webp`, 660px 을 220px 로) |
| README 로고 | ✅ 12-24 — 가로형(심볼 + 글자)을 가운데, `<picture>` 로 밝은·어두운 화면 전환(`docs/assets/axvi-agent-{light,dark}.png`, 840px). 12-21 에 뺀 정사각형 심볼은 제목 글자와 나란히 놓여 어울리지 않았다 |

이미지 파일(시안·카카오 아이콘)은 `reference/now/brand/AXVI_Brand/`(git 제외)에 둔다.

## 4. 권리 메모
- 이미지 생성 도구로 만든 그림 그대로는 저작권 보호를 받기 어려울 수 있다 — 사람이 벡터로 다시 그려 확정한다.
- 이름·로고에 더 투자하기 전에 KIPRIS 에서 "AXVI"(9류·42류) 상표 검색.
- 로고 이미지는 프로그램 소스가 아니라 컴퓨터프로그램저작물 등록 복제물 범위 밖이다. 보호가 필요하면 상표 등록(또는 사람이 그린 경우 미술저작물 등록)을 따로.
