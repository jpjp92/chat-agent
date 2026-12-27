# Guide Index

> 최종 점검: 2026-12-27

현재 동작을 설명하는 레퍼런스와 기능별 테스트 프롬프트의 진입점이다. 전체 프로젝트 현황은 [docs/README](../README.md), 구현 이력은 [DEV_HISTORY](../DEV_HISTORY.md), 실행 순서는 [PLAN_INDEX](../plans/PLAN_INDEX.md)를 따른다.

## 핵심 아키텍처

| 문서 | 범위 | 상태 |
|---|---|---|
| [Architecture](REF_Architecture.md) | LangGraph, 모델·intent 라우팅, URL Fetch, 오류·스트리밍 정책 + **도구 정의가 두 벌인 구조** · 턴 ID·`[turn]` 로그·떠돌이 rejection·메시지 저장 | 2026-12-27 현행화 |
| [TTS](REF_TTS.md) | 소리 내어 읽기 — **모델 정책(3.8 Lite → 3.8 Flash 폴백)·가격·흐름·인증/한도·오류 처리** | 2026-12-27 현행화 |
| [한 줄 요약](REF_OneLineSummary.md) | 응답 맨 위 `한 줄 요약` — **경로별로 나오는지·안 나오는지·구조**, 알려진 불일치(YouTube 자막 경로) | 2026-10-10 신규 |
| [Auth](REF_Auth.md) | **회원 전용** — Google(ID 토큰)·카카오, 로그인 창·왕복 뒤 복귀·하루 한도 규칙 + **Google Cloud·Supabase·Kakao Developers 콘솔 설정** | 2026-12-27 현행화 |
| [Security](REF_Security.md) | **보안 아키텍처·방어 경계** — 라우트 인증·`no-store`, SSRF·`undici` DNS 재바인딩(TOCTOU), 본문 크기/시간 제한·이미지 스니핑, 로그/캐시/LangSmith 마스킹, 의존성 현황(`Next.js 16.5.2`)·회귀 하니스 · **공개 저장소 점검(§8 — 이력 포함 키 0건·`.gitignore`·배포 보호)** | 2026-12-16 신규 · 12-20 §8 |
| [DB](REF_DB.md) | Supabase Auth, RLS, 채팅 테이블(`chat_messages.trace_id`), Storage, URL 캐시, MFDS, 회원 등급·하루 한도, 모델 사용량, 관리용 뷰 | 2026-12-27 현행화 |
| [ErrorCodes](REF_ErrorCodes.md) | 에러·결과 코드 한곳 — 사용자 분류·`[turn]` errCode·outcome·재시도 사유·OpenAI 내부 코드·`[trace]` 상태, 원인별 대응표, 로그인·한도 응답, 끊긴 답, 표기 규칙(값 snake_case) | 2026-12-27 현행화 |
| [Document](REF_Document.md) | 업로드, HWP 파싱, PDF(GPT 직접 `input_file`)·영상 대체 모델, 대화 삭제 때 첨부 삭제 | 2026-12-27 현행화 |
| [Search Routing](REF_SearchRouting.md) | 검색 on/off tier 정책(공급자별 400), 이미지+검색 탈출구, 논문↔소프트웨어 산출물 3층 방어, 최신 연구 동향 + **테스트 질의 카탈로그** | 2026-12-27 현행화 |
| [라우터 정답 기준](REF_ROUTER_LABELS.md) | 라우터 의도 **정답 라벨 정의** — 사람과 LLM judge 가 같은 기준을 본다. "사용자가 무엇을 받고 싶은가" 원칙, 렌더러·조회 의도 경계, `alt` 로 둘 다 인정하는 경우 | 2026-12-27 `math` 범위 |
| [CI/CD](REF_CICD.md) | GitHub Actions `verify`, **dev push → Preview · dev → main PR(필수 체크 `verify`) → 운영**, Vercel `chat-agent`·`chat-agent-legacy`, main 보호 규칙, Preview env 기준 | 2026-12-19 운영 전환·배포 흐름 |
| [하위 주소 붙이기](REF_Subdomain.md) | `이름.axvi.app` 을 Vercel 프로젝트·외부 서비스에 붙이는 순서 — DNS 레코드 넣는 법, 공개 범위 확인, 안 될 때, 뗄 때 | 2026-12-27 신규 |
| [Brand](REF_Brand.md) | **AXVI Agent 이름·색·로고** — 공식 표기, 옛 이름을 유지하는 식별자, 브랜드 색(장식용)·글자색(대비), 로고 쓰는 법·제작 상태 | 2026-12-13 신규 |

## 도구·렌더러

| 영역 | 문서 |
|---|---|
| 날씨 | [Weather](REF_Weather.md) |
| 영화 | [Movie](REF_Movie.md) |
| 의약품·약국·병원·동물병원 | [Drug](REF_Drug.md), [이미지 약 식별](REF_PillIdentify.md), [Pharmacy](REF_Pharmacy.md), [Hospital](REF_Hospital.md), [Vet](REF_Vet.md) |
| 법령 | [Law](REF_Law.md) |
| 논문·근거 (PubMed·arXiv) | [Paper](REF_Paper.md) — **arXiv 검색어 3계약**(AND 조립 · 범용어 금지 · 제목 구절 폴백)과 로컬 확인 체크리스트 A~K · 실측 기록 |
| 차트·과학 시각화 | [Chart](REF_Chart.md), [Math](REF_Math.md)(수학 의도·함수 그래프·구간 넓이·표 안 수식), [Biology](REF_Biology.md)(3D·활동전위·하디-바인베르크·자연선택), [Chemistry](REF_Chemistry.md), [Physics](REF_Physics.md), [Constellation](REF_Constellation.md) |

## 설계 참고자료

- [External Agents](REF_ExternalAgents.md)는 외부 에이전트에서 가져올 설계 원칙을 기록한 분석 문서다(`app2` 검토본 `REF_App2_Agent` 는 내부 참고라 12-20 저장소에서 뺐다 — 채택한 결정은 DEV_260731·DEV_260801 에 남아 있다). 현재 런타임의 최종 계약은 `REF_Architecture.md`가 우선한다.
- [Gemini Prompt Guide](REF_Gemini_Prompt_Guide.md)는 공급자 원문 성격의 참고자료다. 프로젝트의 멀티 공급자 정책을 설명하는 문서가 아니다.
- 추적되는 DB DDL과 실행 순서의 유일한 출처는 [db/README](db/README.md)다.

## 유지 규칙

- 현재 동작을 바꾼 코드 변경은 관련 `REF_*.md`와 수정일을 함께 갱신한다.
- 외부 검토·과거 설계 문서는 역사적 판단을 보존하고, 현재 계약과 다르면 상단에 현행 상태 안내를 둔다.
- `scripts/`의 로컬 프로브는 Git에서 추적되지 않으므로 링크하지 않는다. 재현 가능한 회귀 하니스는 `tests/`, 네트워크 프로브는 `tests/manual/`에 둔다.
