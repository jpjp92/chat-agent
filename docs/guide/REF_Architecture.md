# REF: Architecture

> 작성일: 2026-06-26 · 최종 수정: 2026-12-27
> 관련: [README — How it works](../../README.md#how-it-works)

상세 다이어그램과 런타임 정책을 모아둔 레퍼런스. README는 개요 다이어그램만 유지하고 상세는 여기에 기록한다.

---

## 요청 흐름 단계별 지도

README 는 큰 그림(4단계)만 둔다. 각 단계의 상세는 아래 섹션에 있다.

| 단계 | 하는 일 | 상세 |
|---|---|---|
| 1. 클라이언트 | 첨부 업로드(서명 URL), 링크 프리페치, 히스토리·`activeCards` 조립 | [URL Prefetch](#url-prefetch--fallback-flow) · [Database & Storage](#database--storage-flow) |
| 2. 라우터 | intent·검색 여부·후속 판정, 결정적 가드 | [LangGraph Agent Flow](#langgraph-agent-flow) · [Intent Routing](#intent-routing) · [Card Follow-up](#card-follow-up-state) |
| 3. 생성 | 공급자별 경로, 도구 루프, 알약 식별 | [Agent Runtime Branches](#agent-runtime-branches) · [Tool Inventory](#tool-inventory) · [Pill ID](#pill-image-identification-flow) · [Model Policy](#model-policy) |
| 4. 스트리밍·렌더 | SSE, 출처 칩·출처 바, 카드 렌더, 저장 | [Streaming & Source Handling](#streaming--source-handling) · [Client Rendering](#client-rendering-pipeline) |
| 부가 | 읽어주기 | [TTS Flow](#tts-read-aloud-flow) |

### 전체 구성도

```mermaid
flowchart TB
    In([User Input])

    subgraph Frontend ["Frontend (React 19 + Next.js App Router)"]
        UI[Main UI]
        Stream[useChatStream]
        Renderers["Renderers (16)"]
    end

    subgraph FetchAPI ["/api/fetch-url"]
        URLCache["url_cache (14-day TTL)"]
        Direct["Direct fetch (HTML / PDF 판별)"]
        ScrapingBee["ScrapingBee static/render"]
        Browserless["browserless /unblock"]
    end

    subgraph ChatAPI ["/api/chat"]
        Router["Semantic Router"]
        Vision["Vision Node (pill)"]
        Generator["Generator Node"]
        ToolNode["ToolNode"]
    end

    subgraph ShowtimesAPI ["/api/showtimes"]
        SWR["SWR cache 120s/30min"]
        ChainFetch["Lotte/Megabox direct + CGV 서명 direct (browserless 폴백)"]
    end

    subgraph External ["External"]
        Gemini[["Google Gemini"]]
        OpenAI[["OpenAI"]]
        Supabase[("Supabase")]
        APIs[["Public APIs (MFDS / HIRA / Law / Vet / KMA + OpenWeather / PubMed + CrossRef / OpenAlex + arXiv)"]]
        Multiplex[["CGV / Lotte / Megabox"]]
    end

    Out([Rendered Answer + source chips])

    In --> UI --> Stream
    Stream -->|URL prefetch| URLCache -->|miss| Direct
    Direct -->|blocked/boilerplate| ScrapingBee
    ScrapingBee -->|fail| Browserless
    URLCache <--> Supabase
    Stream -->|POST /api/chat| Router
    Router -->|drug_id + image| Vision --> Generator
    Router -->|other intents| Generator
    Generator -->|tool_calls| ToolNode --> APIs
    ToolNode -.->|ToolMessage| Generator
    Renderers -->|movie card| SWR --> ChainFetch <--> Multiplex
    Generator <--> Gemini
    Generator <--> OpenAI
    Generator -.->|SSE stream| Stream -.-> UI -.-> Renderers -.-> Out
    Stream <--> Supabase

    classDef io fill:#16a34a,stroke:#15803d,color:#fff;
    class In,Out io;
```

---

## 코드 컨벤션

> 2026-09-24 에 **새로 만든 규칙이 아니라, 레포가 이미 따르고 있던 것을 적은 것**이다.
> 파일명 176개를 분류해 보니 케밥 139 · Pascal 28 · camel 9 였고, Pascal 28개는 예외가 하나도 없었다.
> 규칙이 코드에만 암묵적으로 있으면 새 파일마다 다시 판단하게 되고, 그때 갈린다.

### 파일명

| 대상 | 형태 | 예 |
|---|---|---|
| React 컴포넌트 | `PascalCase.tsx` | `ChatMessage.tsx` · `PaperRenderer.tsx` |
| React 훅 | `useXxx.ts` | `useChatStream.ts` |
| **그 외 전부** | `kebab-case.ts` | `card-followup.ts` · `prompt-assembly.ts` |

🔴 `utils/`(3개) · `services/`(1개) 는 디렉터리 전체가 camelCase 다. **디렉터리 안에서는 일관**하므로
건드리지 않는다 — 케밥으로 바꿔도 레포 전체 일관성은 안 생기고, 그건 이름 정리가 아니라 구조 개편이다.
그 파일을 어차피 수정하게 될 때 함께 옮긴다.

2026-09-24 에 **한 디렉터리 안에서 섞인 2건만** 고쳤다:
`server/agent/intentRules.ts` -> `intent-rules.ts`(33개 중 혼자 camel),
`lib/movieContext.ts` -> `movie-context.ts`. 원인은 시기가 아니라 **한 커밋**이었다 —
`2240f21`(2026-05-26)이 `intentRules.ts` 와 `drug-info-tool.ts` 를 같이 넣었다.

### 프롬프트 조각 export

| 의존 | 형태 | 예 |
|---|---|---|
| 인자 없음 (고정 문자열) | `UPPER_SNAKE` 상수 | `NEVER_FABRICATE_SOURCES` · `RESPONSE_SHAPE` |
| 언어·문맥 의존 | `buildXxx(...)` 함수 | `buildSourceAdherence(lbl)` · `buildDisplayedCardRules(args)` |

조각 파일은 **import 0개인 리프**로 유지한다(`prompt-integrity` · `prompt-response` ·
`intent-policy-paper` · `movie-followup` 모두 현재 import 없음. `prompt-video` 는
`import type` 하나뿐 — 타입은 컴파일에서 지워지므로 리프다). 하니스가 시크릿·네트워크 없이
문구를 직접 검사할 수 있어야 하고([tests/README](../../tests/README.md) ①②③), 그게 안 되면
하니스가 문구를 **흉내 내기 시작한다**.

### 순서는 조각이 아니라 조립부가 선언한다

조각이 스스로 위치를 주장하면 조립 지점이 둘로 갈린다. 순서를 아는 곳은
`getSystemInstruction`(base 내부)과 `assemblePrompt`(전체) **둘뿐**이다.

---

## LangGraph Agent Flow

```mermaid
flowchart TB
    User([User Prompt])

    subgraph StateGraph ["LangGraph.js StateGraph"]
        State[("AgentState")]
        Router{{"🧭 Semantic Router\n(19 Intents + needs_search + follow_up)"}}
        Vision["👁️ Vision Node\n(Pill image → imprint/color/shape)"]
        Generator["📝 Generator Node\n(SDK path or LangChain path)"]
        Tools["🛠️ ToolNode\nMFDS / Pharmacy / Hospital / Vet\nLaw / Movie / Weather / Paper / DDG"]
    end

    Output([SSE Stream → Client])

    User --> State --> Router
    Router -- "drug_id + image" --> Vision --> Generator
    Router -- "all other intents" --> Generator
    Generator -- "tool_calls" --> Tools --> Generator
    Generator --> Output
```

---

## Agent Runtime Branches

**Gemini 키 등급 (2026-10-04, [PLAN_GEMINI_PAID_FIRST](../plans/models/PLAN_GEMINI_PAID_FIRST_261004.md)):** 채팅은 회원 전용(12-22)이라 스트림 생성을 항상 [`runWithKeyTier`](../../server/key-tier.ts)`('paid-first')` 로 감싼다. `GEMINI_PAID_FIRST=true` 면 `getNextApiKey()` 가 `API_KEY_TIER1` 을 먼저 주고, 쿨다운이면 무료 로테이션으로 내려간다. 감싸지 않은 라우트는 무료 키다. 검색 모델은 **시도마다 그 키로** 정한다(`searchModelFor`) — 유료 키면 고른 모델, 무료 키면 `gemini-2.5-flash-lite`(무료 키로 검색이 되는 유일한 모델, 12-24). 무료 키로 아예 내려가지 않게 하는 `GEMINI_PAID_ONLY` 스위치가 있으나 꺼 둔다. 이미지·PDF·영상·약/법률 요약의 `ROLE_MODEL` 고정은 유지하되 유료 키부터(`getRoleApiKey`, 3.5 Flash-Lite 는 무료 키 검색이 429 — PLAN_GEMINI_25_SHUTDOWN §9).

**LangSmith 추적 (2026-11-07, [PLAN_LANGSMITH_TRACING](../plans/platform/PLAN_LANGSMITH_TRACING_261107.md)):** `CHAT_TRACING=true` 이면 [`tracing.ts`](../../server/agent/tracing.ts) 의 정리 Client 로 그래프 노드와 SDK 직접 호출(router 1·generator 7·OpenAI `request`)을 llm span 으로 보낸다. 숨김 모드는 입출력을 비우고 모델·검색 여부·토큰·출처 개수만, 원문 모드(`CHAT_TRACING_RAW`)는 별도 프로젝트에 모델 입력까지 보내되 식별자·민감정보는 가린다. 전송은 응답 뒤 `after(flushTraces)`. `LANGSMITH_TRACING` 은 항상 false. 429·네트워크 오류 때는 전송을 잠시 멈추고(`[trace] send:paused`) 응답에는 영향을 주지 않는다.

**턴 ID (2026-11-08~09, [PLAN_TRACE_ID](../plans/platform/PLAN_TRACE_ID_261108.md)):** route 가 POST 시작에 `traceId`(무작위 UUID)를 만든다 — 클라이언트 값은 받지 않는다. 같은 값이 ① LangSmith 루트 run ID ② `[turn].traceId` ③ `chat_messages.trace_id` 다. 루트 run 메타데이터에는 `[turn]` 과 같은 값(`turnFields()` 한 곳에서 만든다)과 배포 커밋이 실린다 — 숨김 모드는 루트의 마지막 전송만 붙잡아 두었다가 턴 값이 오면 합쳐 보낸다. `session_id` 는 LangSmith·로그 어디에도 나가지 않는다(원문까지의 길은 DB 안에서만).

`generator.ts`는 선택 모델과 입력 capability에 따라 OpenAI Responses, Gemini SDK, Gemini LangChain 경로를 고른다. 초기 intent router는 아직 Gemini 우선이지만, GPT 일반 생성과 로컬 도구 실행은 Gemini 키와 분리돼 있다.

```mermaid
flowchart TB
    Selected["Selected chat model"]
    Capability{"Unsupported media\nfor selected GPT?"}
    OpenAI["OpenAI Responses\ntext / URL / image / web search\n+ strict local functions"]
    SDK["Gemini SDK\ngeneral / renderer / multimodal"]
    LC["Gemini LangChain\nlocal tool intents"]
    Gemini25["ROLE_MODEL(3.5 Flash-Lite) capability fallback\nvideo / audio / fileData"]
    ToolCall{"AIMessage.tool_calls?"}
    Tools["ToolNode executes tool"]
    Final["Final response"]

    Selected --> Capability
    Capability -- "GPT + supported input" --> OpenAI --> Final
    Capability -- "GPT + video/audio/fileData" --> Gemini25 --> Final
    Capability -- "Gemini SDK intent" --> SDK --> Final
    Capability -- "Gemini local tool intent" --> LC
    Capability -- "GPT local tool intent" --> OpenAI
    LC --> ToolCall
    ToolCall -- "yes" --> Tools --> LC
    ToolCall -- "no" --> Final
```

**Branch rules:**

| Path | Intents | Model |
|------|---------|-------|
| OpenAI Responses | GPT 선택 시 일반 텍스트, URL 본문, 이미지, 웹 검색, 로컬 도구 **10종**(`local-tool-registry.ts` 의 `tools` 실제 개수 — 같은 문서 §Model Policy 와 맞춰 둔다) | 선택한 GPT 모델 유지 |
| Gemini SDK | `general`, `medical_qa`, `astronomy`, `biology`, `chemistry`, `physics`, `data_viz`, `math` | 선택한 Gemini 모델; capability/search 정책에 따라 `ROLE_MODEL` 사용 |
| LangChain | `drug_id`, `drug_info`, `pharmacy_search`, `hospital_search`, `vet_search`, `law_search`, `law_qa`, `movie_search`, `paper_search`, `arxiv_search`, `weather` | `gemini-3.5-flash-lite`(`ROLE_MODEL`) (fast-pass: 그 모델의 최저 thinking, 합성: `low`) |
| Vision (pill pre-process) | `drug_id` + image | `gemini-3.5-flash-lite`(`ROLE_MODEL`), 최저 thinking |

추가 규칙:
- **GPT 로컬 도구**: strict 함수 1개를 intent별로 강제하고 병렬 호출은 끈다. 날씨·영화·약국·병원·동물병원·법령은 카드 블록 fast-pass, 약품·스포츠는 함수 결과를 같은 GPT가 종합한다
- **GPT 약품 검색**: MFDS 로컬 조회 뒤 OpenAI `web_search`를 사용하며 내부 Gemini 검색으로 전환하지 않는다
- **GPT + YouTube 원본/업로드 영상·오디오/fileData**: `gemini-3.5-flash-lite`(`ROLE_MODEL`) capability fallback
- **YouTube 자막이 텍스트로 확보된 경우**: 선택 모델 유지
- **Multimodal + Search**: 동시 불가 → Google Search 강제 OFF
- **URL 컨텐츠 있을 때**: `[URL_CONTENT]` 주입 시 별도 Google Search는 OFF하고 페이지 본문을 선택 모델이 처리. Gemini 3.x는 모델별 long-input capability 정책 적용
- **문서 첨부 시**: `[EXTRACTED_CONTENT:]` 있으면 grounding 기본 OFF, 사용자 명시 요청 시만 ON
- **Renderer intents**: Google Search 기본 OFF; 사용자가 "검색/최신/출처" 명시 시 ON
- ~~`sports` intent~~ — **2026-10-04 제거.** 월드컵(7월 종료) 전용 도구가 리그 질문까지 가로채 거절하거나(Gemini) 학습 지식으로 출처 없는 표를 냈다(GPT). 스포츠는 `general` + 검색. 월드컵 도구 기록은 [DEV_260621](../logs/2026/06/DEV_260621.md)

---

## URL Prefetch & Fallback Flow

URL이 포함된 프롬프트는 `/api/chat` 전에 `/api/fetch-url`에서 프리페치.  
캐시 히트 시 browserless/ScrapingBee 유닛 절약.

**다운로드형 PDF**(2026-10-14, [DEV_261014](../logs/2026/10/DEV_261014.md)): 경로가 `.pdf` 로 끝나는 링크는 클라가 바로 PDF 첨부로 보낸다.
그 밖의 URL 은 fetch-url 이 응답으로 판별한다 — Content-Type · `Content-Disposition` 파일명 · `%PDF-` 첫 바이트([server/pdf-sniff.ts](../../server/pdf-sniff.ts)).
PDF 면 본문 대신 `{ isPdf: true }` 를 돌려주고 클라가 그 URL 을 PDF 링크(`[URL_PDF_LINK_QUEUED]`)로 붙인다. 대체 스크래퍼가 PDF 바이너리를 글자로 돌려준 경우도 같은 응답(캐시 안 함).
직접 받은 PDF 는 텍스트층도 추출해 `pdfText` 로 함께 준다([server/pdf-text-node.ts](../../server/pdf-text-node.ts)) — 클라가 세션 메시지·`lastActiveDoc` 에 기록해 후속 턴 근거로 쓴다(업로드 PDF 와 같은 경로).

```mermaid
flowchart TB
    Prompt["URL 포함 프롬프트"]
    Cache["url_cache 조회\n(14-day TTL, Supabase)"]
    Direct["Direct HTML fetch (10s)"]
    ScrapingBeeStatic["ScrapingBee static\nno render_js (15s)"]
    ScrapingBee["ScrapingBee\nrender_js + premium_proxy (40s)"]
    Browserless["browserless /unblock (30s)"]
    OpenAI["OpenAI Web Search\nfeature flag, default OFF"]
    Content["[URL_CONTENT] → chat 전달\n→ Generator에서 Google Search OFF"]
    Failed["[URL_FETCH_FAILED]\n접근 제한 안내 메시지"]

    Prompt --> Cache
    Cache -- hit --> Content
    Cache -- miss --> Direct
    Direct -- "ok + readable body" --> Content
    Direct -- "blocked/boilerplate\nnon-wikidocs" --> ScrapingBeeStatic
    Cache -- "miss\nwikidocs (direct 생략)" --> ScrapingBee
    ScrapingBeeStatic -- ok --> Content
    ScrapingBeeStatic -- fail, SPA --> ScrapingBee
    ScrapingBee -- ok --> Content
    ScrapingBee -- fail --> Browserless
    Browserless -- ok --> Content
    Browserless -- "fail, flag OFF 또는 비허용 호스트" --> Failed
    Browserless -. "OPENAI_URL_FALLBACK_ENABLED=true\n허용 호스트만" .-> OpenAI
    OpenAI -- ok --> Content
    OpenAI -- fail --> Failed
```

**폴백 요약:**
- 일반 URL: Direct → ScrapingBee static(15s) → ScrapingBee render_js/premium/KR(40s) → browserless(30s) → FAILED
- Wikidocs(Cloudflare): Direct 생략 → ScrapingBee render_js/premium/KR → browserless → FAILED
- OpenAI Web Search는 기본 OFF. `OPENAI_URL_FALLBACK_ENABLED=true`일 때 허용 호스트에서만 최후단 보조 폴백
- ScraperAPI는 2026-08-22 실측 500/55.8s 후 체인에서 제외
- 성공 응답은 `url_cache`에 upsert (14-day TTL) — 단 토큰·서명·계정 URL(쿼리의 token·sig·key 류 등)은 공유 캐시에 넣지 않고(`lib/url-cache-policy.ts`), 만료 행은 정리(12-13, [PLAN_SECURITY_CACHE §4](../plans/security/PLAN_SECURITY_CACHE_261204.md))

**2026-08-23 실측:** GeekNews는 Chrome/141 direct 200·169ms·7,604자로 유료 호출 없이 끝난다. Brunch 실주소는 direct redirect loop 후 ScrapingBee static 200·8.89s·4,507자, Wikidocs 신규 글은 ScrapingBee render/premium/KR 200·5.66s·12,460자로 확인했다. 세부 표는 [DEV_260823](../logs/2026/08/DEV_260823.md)을 따른다.

---

## Pill Image Identification Flow

```mermaid
flowchart TB
    Input["사용자 이미지 + 식별 요청"]
    Router["Router fast-path → drug_id"]
    Vision["Vision node\nROLE_MODEL: imprint/color/shape 추출"]
    State["state.pillData (내부 전용)"]
    Lookup["Generator direct DB lookup\nidentifyPillTool.invoke()"]
    Match{"match_type"}
    Card["json:drug 카드 (exact only)"]
    Table["후보 테이블 (imprint_only / similar)"]
    Fail["고정 실패 메시지"]

    Input --> Router --> Vision --> State --> Lookup --> Match
    Match -- "exact" --> Card
    Match -- "imprint_only / similar" --> Table
    Match -- "none / error" --> Fail
```

---

## Database & Storage Flow

```mermaid
flowchart TB
    User([User])
    SessionsAPI["/api/sessions"]
    ChatAPI["/api/chat"]
    UploadAPI["/api/create-signed-url"]
    SyncAPI["/api/sync-drug-image"]

    subgraph Tables ["PostgreSQL Tables"]
        Profiles[("profiles<br/>이름·등급")]
        Sessions[("chat_sessions")]
        Messages[("chat_messages")]
        URLCache[("url_cache")]
        TtsUsage[("tts_usage")]
        Quota[("plan_limits · chat_usage · aux_usage")]
        ModelUsage[("model_usage_daily")]
    end

    subgraph Storage ["Storage Buckets"]
        Imgs[("chat-imgs")]
        Videos[("chat-videos")]
        Docs[("chat-docs")]
    end

    User --> SessionsAPI <--> Sessions & Messages
    User --> UploadAPI -. "signed URL" .-> Imgs & Videos & Docs
    User --> ChatAPI --> Messages & Sessions
    ChatAPI -->|"하루 한도 차감"| Quota
    ChatAPI -->|"답이 끝난 뒤 합계"| ModelUsage
    Profiles -.-> Quota
    SyncAPI --> Imgs
```

> **업로드는 파일이 함수를 거치지 않는다** — `/api/create-signed-url` 은 서명만 발급하고,
> 브라우저가 Storage 로 직접 PUT 한다(점선). 서버 경유 방식(`/api/upload`)은 본문 4.5MB 한도·
> 함수 타임아웃·메모리 때문에 2026-03-09 에 대체됐고, **2026-08-17 에 라우트를 삭제**했다.
> `/api/auth` 도 인증 MVP 때 소멸했다(IDOR-1). 경로 규약: `${auth.uid()}/{timestamp}_{name}`.

DB 스키마 상세: [REF_DB.md](REF_DB.md) · 로그인(회원 전용 — Google·카카오)·콘솔 설정: [REF_Auth.md](REF_Auth.md)

---

## Intent Routing

| Intent | Path | Model |
|--------|------|-------|
| `drug_id` (image) | Router fast-path → Vision → direct DB lookup → exact card / candidate table | Vision: `ROLE_MODEL` |
| `drug_info` | Gemini: LangChain+Google/DDG · GPT: strict function→MFDS→OpenAI web search→GPT 합성 | 선택 공급자 |
| `pharmacy_search` | 공급자별 function calling + pharmacy public API fast-pass(무응답이면 카카오 로컬 검색, 3분 차단기 — [REF_Pharmacy](REF_Pharmacy.md)) | 선택 공급자 |
| `hospital_search` | 공급자별 function calling + HIRA hospital API fast-pass(무응답이면 카카오 로컬 검색, 3분 차단기 — [REF_Hospital](REF_Hospital.md)) | 선택 공급자 |
| `vet_search` | 공급자별 function calling + animal hospital API fast-pass | 선택 공급자 |
| `law_search` | 공급자별 function calling + 국가법령 Open API fast-pass | 선택 공급자 |
| `law_*` **문서 후속** | 첨부 문서 본문이 실린 턴(`[EXTRACTED_CONTENT:`/`[PREVIOUSLY_UPLOADED_DOCUMENT_CONTENT:`)에서 LLM 이 `law_*` 를 골라도, 규칙 law_search(법령 직접 언급)도 법령 카드도 없으면 라우터 Doc guard 가 `general` 로 되돌린다 — 문서 대신 법령 카드가 나가던 회귀(DEV_261014 §9) | — |
| `movie_search` | 공급자별 function calling → card가 `/api/showtimes` 클라이언트 fetch | 선택 공급자 |
| `weather` | 공급자별 function calling + KMA/OpenWeather → `json:weather` fast-pass | 선택 공급자 |
| `weather` **후속** | 라우터가 `general` 로 강등(`weatherFollowup`) → SDK 경로 + 검색 OFF → **히스토리 카드로 산문 답변**. fast-pass를 타지 않는다 | — |
| `paper_search` | 공급자별 function calling + PubMed E-utilities/CrossRef → `json:paper` (카드는 도구 출력으로 고정, 산문은 모델) | 선택 공급자 |
| `arxiv_search` | 같은 카드·다른 출처. 라우터가 고르지 않고 `paper_source` 에서 파생된다 | 선택 공급자 |
| `medical_qa` | 선택 공급자 일반 생성 + 필요 시 검색 | 선택 모델; Gemini는 모델별 search capability 적용 |
| `biology` / `chemistry` / `physics` / `astronomy` / `data_viz` | 선택 공급자 renderer 경로 | 선택 모델; Search 기본 OFF — 단 `data_viz` 는 라우터 `needs_search` 를 따른다(실제 통계는 검색, 11-05) |
| `math` | 선택 공급자 renderer 경로(`mathplot` 조각만, 단계 풀이·검산 정책) — [REF_Math](REF_Math.md) | 선택 모델; Search OFF |
| `general` | 선택 공급자 생성 + `needsSearch` 3-gate classifier | 선택 모델 |

### 🔴 도구 정의는 **두 벌**이다 — 한쪽만 고치면 조용히 반쪽이 된다

같은 도구가 공급자마다 다른 파일에 정의돼 있다:

| 경로 | 어디 | 무엇 |
|---|---|---|
| Gemini (LangChain) | `server/agent/*-tool.ts` 의 zod `.describe()` | ToolNode 가 바인딩 |
| OpenAI (Responses) | `server/agent/local-tool-registry.ts` 의 `parameters` | strict function calling 스키마 |

**둘은 문자열을 공유하지 않는다.** 2026-09-03 에 arXiv 검색어 지침을 zod 스키마에만 넣었더니
OpenAI 경로가 안 고쳐졌고, `gpt-5.6-luna` 만 잘못된 카드를 냈다 — Gemini 로 확인했으면
"고쳐졌다"로 넘어갔을 회귀다([DEV_260902 §12](../logs/2026/09/DEV_260902.md)).
arXiv 는 `ARXIV_QUERY_DESCRIPTION` 상수로 합쳤지만 **나머지 도구는 여전히 두 벌이다.**

⚠️ **실재하는 드리프트**(2026-09-03 확인, 미수정): `lawTool` 의 zod 쪽엔
*"통칭 소방법은 소방기본법 또는 소방으로 검색"* · *"항/호가 있어도 조 번호만 입력"* ·
*"조번호가 있으면 article 을 사용"* 이 있는데 레지스트리는 *"법령명 후보"·"특정 조문 번호"·
*"조회 모드"* 로 줄어 있다. 날씨·영화도 지역 예시가 빠졌다. **GPT 사용자는 더 얇은 지침을 받는다.**

**규칙: 도구의 파라미터 설명·스키마를 만지면 두 파일을 함께 보고, e2e 는 두 공급자 모두에서 돌린다.**

**Router:**
- LLM: 현재 `gemini-3.5-flash-lite`(`ROUTER_MODEL` = `ROLE_MODEL`, 2.5 Flash 종료 대응 2026-11-24 — [PLAN_GEMINI_25_SHUTDOWN_261122](../plans/models/PLAN_GEMINI_25_SHUTDOWN_261122.md)), `roleGenConfig` 로 그 모델의 최저 thinking(3.5 Flash-Lite 는 `thinkingBudget: 0` 을 400 으로 거부). 이전 기록: ⚖️ **2.5 flash-lite 에서 2.5 flash 로 올렸었다**(2026-09-02) — `강아지 사료 추천해줘` 류의 오분류가 79% → 100% 로 개선되고 지연은 783 → 1,214ms 늘었다. GPT가 선택돼도 이 선행 의존성이 남아 있으며 공급자별 router 분리는 [멀티 공급자 라우팅 계획](../plans/models/PLAN_MULTI_PROVIDER_ROUTING_260823.md)의 P0이다
- 규칙 기반 폴백: `server/agent/intent-rules.ts` (KO/EN/ES/FR 키워드)
  - **폴백은 확신할 때만 잡는다 — 재현율보다 정밀도가 우선.** 놓친 것은 `general`이 받아주지만(검색 붙고 산문으로 답함), 잘못 잡은 것은 받아줄 곳이 없다(렌더러 스펙 주입 + 검색 OFF). 한국어는 공백 없이 결합해 `\b`가 안 먹으므로 **단독 명사는 대개 문맥 동반을 요구해야 한다** — `힘`·`속도`·`날씨`·`병원`·`달`이 전부 이 이유로 좁혀졌다(PLAN_INTENT_RULES_PRECISION_260816).
  - `FALLBACK_RULES` **배열 순서 = 우선순위**(first-match-wins). 특히 `vet_search`가 `hospital_search`보다 **앞이어야 한다** — `동물병원`의 `병원`이 먼저 걸리면 수의 경로가 죽는다. `data_viz`는 맨 끝(`차트`·`그래프`는 모든 분야와 결합).
  - 검증: `npx tsx tests/test-intent-rules.mts` — 양방향(잡아야 할 것 / 잡으면 안 될 것) 채점. **정규식을 복사하지 않고 프로덕션을 import한다.**
- **단일 JSON 호출로 세 가지를 한 번에 판정**한다 — `intent` · `needs_search` · `follow_up`. `/api/chat`의 현재 `maxDuration=300`과 무관하게 선행 호출을 쪼개면 TTFT와 공급자 실패 지점이 늘어난다.
- 판정 구조는 **3단**이다: ① 강한 규칙(확실한 것만) → ② 회색지대만 LLM → ③ 결정론적 폴백. `follow_up` LLM 판정은 `DISABLE_LLM_FOLLOWUP=1` 로 끄고 A/B 비교할 수 있다.
  - 영화 후속 판정에서 **물음표는 약한 신호**로 낮췄다. 강한 신호로 두면 `신촌은 어때?`(새 지역 요청)까지 후속으로 삼켜 카드가 안 뜬다(DEV_260801).
  - 🔴 **3단 구조는 1단이 넓으면 무너진다.** 날씨 후속에서 `날씨 + 알려/줘`가 1단(새 조회)에 있어 날씨를 묻는 **모든** 자연스러운 발화가 거기서 끝났고, 2·3단은 **사실상 죽은 코드**였다. 사용자가 같은 걸 세 번 물어도 카드만 세 번 뜨고 한 번도 답하지 않았다. → 판정 축을 *"날씨를 물었나"* 에서 **"화면에 없는 도시가 나왔나"** 로 교체(2026-08-17, DEV_260815_DEPLOY_CHECK §5차).
- 날씨 후속 판정은 `server/agent/weather-followup.ts` 의 **순수 함수**다(하니스가 임포트해야 해서 라우터 인라인에서 분리).
  - 검증: `npx tsx tests/test-weather-followup.mts`.
  - **닫힌 부류만 거부목록으로 다룬다**(지시어·담화표지·시간어). 도시명은 열린 부류라 사전(`isKnownCityName`, `server/lib/weather`의 `CITY_ALIASES` 재사용)으로 판정한다. 거부목록에 `아니`가 없어서 `아니 날씨 추세 알려줘`의 `아니`가 도시로 잡히던 결함이 이 구분을 만들었다.

---

## Prompt Composition & Language

### 의도별 렌더러 스펙 주입

시스템 인스트럭션은 **base + 턴 규칙 + 렌더러 스펙 + 의도 정책**으로 조립된다.
base 는 [route.ts](../../app/api/chat/route.ts) 가 `getSystemInstruction(langName)` 으로 만들어 그래프 상태에 싣고,
나머지는 의도가 확정된 뒤 [prompt-assembly.ts](../../server/agent/prompt-assembly.ts) 의 `assemblePrompt()` 가 붙인다.

🔴 **실제 순서는 `base -> 렌더러 -> 의도` 가 아니다.** 턴 규칙이 렌더러·의도보다 **먼저** 들어간다:

```
[의도별 답 형식(math 만)]  ->  [CURRENT_SYSTEM_TIME]  ->  base  ->  제공 본문/문맥  ->  턴 규칙(영화·날씨·카드·논문·재구성)
                       ->  렌더러 스펙  ->  의도 정책  ->  [ACTIVE_WEB_SEARCH]
```

**맨 앞의 답 형식**(`INTENT_LEADS`, 12-27)은 카드로 시작해야 하는 답의 모양을 준다. 의도 정책(맨 뒤)에 두면 base 의
"답 먼저·짧게"에 밀려 GPT-6 luna 가 카드를 뺐고, 같은 글을 앞으로 옮기자 나왔다([PLAN_MATHPLOT §9-13](../plans/viz/PLAN_MATHPLOT_261213.md)).

2026-09-23 이전 이 문서는 턴 규칙을 아예 빠뜨리고 순서를 `base -> 렌더러 -> 의도` 로 적었다.
설계 의도(정적 먼저)와 실제가 반대였고, 그 사실이 [계층화 계획 §5](../plans/models/PLAN_PROMPT_LAYERING_260923.md) 에서 드러났다.

🔴 **2026-09-28 에 또 하나 빠져 있던 것을 찾았다 — `assemblePrompt` 의 반환값은 최종 프롬프트가 아니다.**
위 순서도의 맨 끝 `[ACTIVE_WEB_SEARCH]` 는 **호출부가** 붙인다
([search-provider.ts](../../server/agent/search-provider.ts) 의 `withSearchProviderInstruction()`).
그래서 **`assemblePrompt` 골든은 최종 프롬프트의 골든이 아니고**, 아래 표의
*"순서를 선언하는 곳은 둘뿐"* 도 엄밀히는 **셋**이다.

**그리고 경로마다 다르다:**

| 경로 | 의도 | 맨 끝 |
|---|---|---|
| SDK(Gemini 직접) · OpenAI | `general` 등 비도구 | `+ [ACTIVE_WEB_SEARCH]` |
| **LangChain** | **도구 의도 11개**(약품·약국·병원·동물병원·법령 2종·영화·논문 2종·날씨) | 🔴 **안 붙는다** — `new SystemMessage(finalInstruction)` 그대로. `drug_id` 는 여기서 `[IDENTIFY_PILL_DATABASE_RESULT]` 등을 **더 덧붙인다** |

🔴 base 는 `[ACTIVE_WEB_SEARCH]` 를 **5곳에서 참조한다** — 최상위 절대 규칙
(`NEVER_FABRICATE_SOURCES`)과 `[TOOL AVAILABILITY]`·`[ANTI-HALLUCINATION]` 을 포함해서다.
즉 도구 의도 12개에서는 **없는 블록을 가리키는 규칙이 5개 실린다.**
영향은 **측정된 바 없다** → [TODO §5-b](../TODO.md).

같은 종류의 누락이 두 번 반복된 이유는 하나다 — **조립이 한 함수에서 끝나지 않는데
문서가 그 함수만 봤다.** 순서를 적을 때는 `assemblePrompt` 의 `return` **다음에** 무엇이
붙는지, 그리고 **경로마다 다른지**까지 따라가야 한다.

조각의 소재지(2026-09-24 분리 이후):

| 계층 | 파일 |
|---|---|
| 무결성(출처·날조·누설) | [prompt-integrity.ts](../../server/agent/prompt-integrity.ts) |
| 응답 형태(길이·서식·코드·언어) | [prompt-response.ts](../../server/agent/prompt-response.ts) |
| **조건부**(영상 턴만) | [prompt-video.ts](../../server/agent/prompt-video.ts) — 판정은 [video-turn.ts](../../server/agent/video-turn.ts) `hasVideoPart()` + `isYoutubeRequest` |
| **조건부**(본문 턴만, **줄 단위**) | `prompt-integrity.ts` 의 `buildSourceAdherence(lbl, { sourceTurn, videoTurn })` — 전역과 조건부가 한 줄씩 교차해 블록이 아니라 **줄**로 갈렸다. 판정은 `!!state.webContent`(조립이 `[PROVIDED_SOURCE_TEXT]` 를 붙이는 바로 그 조건) |
| 턴 규칙 | `card-followup.ts` · `movie-followup.ts` · `weather-followup.ts` · `reformat-rules.ts` · `cut-off-rules.ts`(끊긴 답 이어 쓰기) · `grounded-history-rules.ts`(직전 답이 검색으로 확인된 것임을 알림) |
| 렌더러 스펙 · 의도 정책 | [prompt.ts](../../server/agent/prompt.ts) (`INTENT_RENDERERS` · `INTENT_POLICIES` · 맨 앞 `INTENT_LEADS`), 논문 2종은 [intent-policy-paper.ts](../../server/agent/intent-policy-paper.ts) |
| **순서 선언** | base 는 `getSystemInstruction`, 조립은 `assemblePrompt`, **맨 끝 검색 블록은 호출부**(`withSearchProviderInstruction`, 경로마다 다름) — 위 🔴 참조 |

🔴 **조건부 조각은 자리를 옮기지 않는다.** 영상 지시는 `getSystemInstruction` 의 **같은 슬롯**에서
켜지고 꺼진다 — 뒤(턴 층)로 보내면 위치가 바뀌어 응답이 바뀐다. 그래서 영상 턴은 조건부화
전후로 **4개 언어 바이트가 동일하다**. 프롬프트에서 **제거와 이동은 다른 변경**이고, 한 번에
하면 원인을 가를 수 없다(PLAN_PROMPT_LAYERING §10-9).

⚠️ **코드에 불리언이 있다는 것만으로 조건부화해도 된다는 뜻은 아니다.** 그 불리언의 범위가
블록의 적용 범위보다 좁으면, 조건부화는 좁아진 만큼을 **들어내는** 일이다. `[REFORMAT REQUESTS]`
가 그래서 무조건으로 남아 있다 — `reformatTurn` 이 카드·영화·날씨 후속을 배제하는데 블록은
그렇지 않아, 게이트로 쓰면 카드 후속의 "표로 정리해줘"에서 날조 금지 규칙이 사라진다.

조립 결과는 `tests/test-prompt-assembly.mts` 가 **의도 19개 × 턴 8종 × base 4조합 × 언어 4개**
골든으로 고정한다(2026-12-27 현재 검사 154개, 의도 19개에 `math` 포함). 턴 골든에 `urlSummary`·`youtubeVideo` 가 있는 이유는
그전까지 **모든 턴 골든이 `webContent: ''`** 여서 본문 조항이 실린 프롬프트를 sha 로 보는 검사가
하나도 없었기 때문이다 — 줄 하나를 옮긴 돌연변이가 그 구멍으로 전부 통과했다(DEV_260925 §11-3).

🔴 **시각 블록이 맨 앞인 것은 취향이 아니라 실측 결과다.** 2026-09-28 에 맨 끝으로 옮겨 재보니
`gemini-2.5-flash` 가 자정 직후 *"오늘"* 을 **검색 기사 날짜에서** 가져오는 실패가 2/7 → 6/7 로 늘었다
(OpenAI·평문 턴은 무변화) → **현 위치 유지**로 판정했다([DEV_260928](../logs/2026/09/DEV_260928.md)).
`assemblePrompt` 의 `timeBlockAt` 옵션은 **그 실험 전용**이고 프로덕션(`route.ts`)은 넘기지 않는다 —
항상 `'start'` 이며 골든이 바이트 동일을 지킨다.

🔴 **그런데 현 위치에서도 결함은 산다**(엄격 기준 1/7). 같은 날 문구 후보를 두 개 더 태웠고 **둘 다
기각**됐다 — 끝에 한 줄 재진술(`both`)은 F1 을 5/14→1/14 로 줄였지만 F2 를 0→3/14 로 **옮겨** 순효과
p=1.000, 날짜 렌더 `iso24` 는 n=14 에서 p=0.678 로 **판정 불가**였다. 그리고 §13-3 실측이 원인을
좁혔다: 날짜를 **직접 물으면** 검색이 붙어도(`src=10`) 주입값을 정확히 쓴다. **시각 블록은 먹고 있다** —
실패는 기사 날짜를 읽다가 "오늘" 을 재추론할 때만 난다. 금지 규칙(`Never infer it from search results,
article publication dates`)은 **이미 블록 2번째 줄에 있다.**

→ 그래서 프롬프트를 더 밀지 않고 **출력 쪽에 방어를 하나 세웠다**:
[today-guard.ts](../../server/agent/today-guard.ts) 가 완성된 답변에서 틀린 `오늘 N월 M일` 단정을
찾아 **정정 한 줄을 덧붙인다**(치환하지 않는다 — 기사 날짜로는 맞는 값이라 바꿔치우면 거짓이 늘어난다).
배선은 [stream-dispatch.ts](../../server/agent/stream-dispatch.ts) 의 `on_chain_end generator` **한 곳** —
Gemini SDK·OpenAI·LangChain 세 경로가 모두 지나는 유일한 지점이고, LangChain 은 토큰을 이미 흘린
뒤이므로 **덧붙이기만 가능하다**. 모델 호출 0회·지연 0. 발생을 줄이지는 않는다(DEV_260928 §14).

- 예전엔 렌더러 스펙 전부가 base 에 상주해 모든 턴에 주입됐다. **비용 문제가 아니라 문맥 오염 문제**였다 — base 의 `[WEATHER FORMATTING]`("날씨 정보엔 ALWAYS 5일 표")이 날씨와 무관한 `general` 턴까지 오염시켜 후속 대화에서 표가 재출력됐다(DEV_260731 §3-3). 암묵 캐싱 할인(78~98%)이 있어 길이 자체는 문제가 아니었다.
- `INTENT_RENDERERS` 가 의도 → 조각 목록을 결정한다. 예: `physics` → `diagram`(SVG 카드 — LLM 은 물리량만, [REF_Physics](REF_Physics.md)) + `chart`, `biology` → `bio`(분자 3D·서열) + `biosim`(과정 시뮬레이션 — 활동전위·하디-바인베르크·자연선택·포식자–먹이, LLM 은 `type`·매개변수만, [REF_Biology](REF_Biology.md)) + `smiles`, `math` → `mathplot`(함수 그래프 — LLM 은 식·매개변수만, 좌표는 `lib/mathplot`, [REF_Math](REF_Math.md)), `chemistry` → `smiles`(분자 2D) + `crystal`(입방정 결정 5유형 — LLM 은 유형·원소만, 좌표는 `lib/crystal`, [REF_Chemistry](REF_Chemistry.md)) + `chart`, `astronomy` → `constellation`, 약국·병원·법령 → **없음**(fast-pass 라 모델이 렌더러 블록을 쓸 일이 없다).
- `[TOOL AVAILABILITY]` — "ALWAYS use google_search" 류 지시가 도구를 바인딩하지 않는 렌더러 의도에까지 걸려 2.5가 `finishReason: UNEXPECTED_TOOL_CALL` 로 **빈 응답**을 냈다. 사용 가능한 도구를 의도별로 명시해 해결(DEV_260801 §8-3).

### 언어 표현 단일화

`server/agent/lang.ts` 가 서버 언어 표현의 단일 소스다.

| 계층 | 표현 | 예 |
|------|------|-----|
| 클라이언트 → API | `LangCode` | `'ko'`, `'en'`, `'es'`, `'fr'` |
| 프롬프트·렌더러 스펙 키 | `LangName` | `'Korean'`, `'English'`, … |

- `toLangName()` 은 **클라 입력을 신뢰하지 않는다** — 모르는 값이면 `Korean` 폴백.
- `langName` 이 `route.ts` → `compileAgentGraph` → 각 노드로 전달된다. 예전엔 `langchain-path` 가 **시스템 프롬프트 본문을 정규식으로 역추출**했는데, 프롬프트 첫 문장을 손대면 언어가 조용히 영어로 폴백되는 구조였다. 그 역추출은 제거됐다.
- 클라이언트 i18n(컴포넌트 문자열)은 별개 계층이다 — [PLAN_I18N_CLEANUP_260602](../plans/ui/PLAN_I18N_CLEANUP_260602.md).

---

## Card Follow-up State

카드(날씨·영화)를 띄운 뒤의 후속 질문은 **카드를 다시 그리면 안 된다**. 관련 상태는 `server/agent/state.ts`.

| 필드 | 설정 주체 | 용도 |
|------|-----------|------|
| `activeCards` | **클라이언트** | 화면에 떠 있는 카드 종류 (`{ weather?: boolean }`) |
| `weatherFollowup` / `movieFollowup` | 라우터 | 이번 턴이 그 카드에 대한 후속인지 |
| `movieContext` | 클라이언트 | 화면의 상영표 요약(후속 답변 근거) |

**`activeCards` 가 클라이언트 판정인 이유**: 서버가 받는 히스토리는 최근 10개로 잘려 있다. 카드가 그 창 밖으로 밀리면 서버 스캔으로는 카드를 못 찾아 후속 판정이 통째로 꺼진다. 전체 히스토리를 가진 클라이언트가 20메시지 창으로 판정해 알려준다(`src/hooks/useChatStream.ts`). 구버전 클라(미전송)면 라우터의 창 내 스캔으로 폴백한다.

> 이 버그는 **로그에 `weatherCardShown` 을 찍기 전까지 오진했다.** "한국어 전용 규칙 때문에 영어가 실패한다"고 결론냈지만, 실제로는 규칙 도달 전에 카드 자체가 창 밖이었다. 영어 날씨 멀티턴 8/11 → 11/11 (DEV_260801 §9).

**카드가 떠 있다(boolean)로는 부족하다 — 어느 도시인지도 있어야 한다.** 라우터가 히스토리의 `json:weather` 에서 `location.name` 을 모아(`shownWeatherCities`) 후속 판정에 넘긴다. 이게 없으면 서울 카드가 떠 있는 상태에서 `내일 부산 비와?` 에 **서울 데이터로 답한다** — 카드가 하나 더 뜨는 것보다 나쁜 실패다(2026-08-17).

날씨·영화가 거의 같은 구조를 두 벌 갖고 있다. **세 번째 카드에 후속 판정이 필요해지면** 일반화한다 — 그 전까지는 쓰지 않는 추상화만 늘어난다([PLAN_BACKLOG_260801](../plans/roadmap/PLAN_BACKLOG_260801.md) D1).

---

## Tool Inventory

| Tool | File | Purpose |
|------|------|---------|
| `identify_pill` | `server/agent/tools.ts` | MFDS `mfds_pills` 3-stage match (imprint/color/shape) + legacy fallback |
| `search_web` | `server/agent/tools.ts` | DuckDuckGo HTML fallback 검색 + 소스 추출 |
| `search_drug_info` | `server/agent/drug-info-tool.ts` | MFDS 약품 조회, 공식 이미지/상세, 비알약 fallback |
| `pharmacyTool` | `server/agent/pharmacy-tool.ts` | 전국 약국 검색 |
| `hospitalTool` | `server/agent/hospital-tool.ts` | HIRA 병원·의원 검색 |
| `vetTool` | `server/agent/vet-tool.ts` | 행정안전부 동물병원 검색 |
| `lawTool` | `server/agent/law-tool.ts` | 국가법령정보센터 법령 목록/본문/조항 조회 |
| `movieTool` | `server/agent/movie-tool.ts` | 지역 → 3-chain 기본 지점 (`json:movie`); 상영시간 클라이언트 fetch |
| `weatherTool` | `server/agent/weather-tool.ts` | 날씨 카드 (`json:weather`); KMA API Hub(국내, `dfsXyConv` 격자) + OpenWeather(해외·폴백), 다중 도시 |

**지점 매칭 (`lib/theaters.ts`)** — 서버 툴과 클라 렌더러가 공유한다. `resolveBranch()` 는 매칭 성공 여부를 `matched` 로 같이 돌려주고, 지역을 말했는데 그 체인에 지점이 없으면 `defaultsForRegion()` 이 **`null`** 을 넣어 카드가 "지점이 없습니다"로 표시한다. 예전엔 조용히 기본 지점(가산디지털)으로 폴백해, `강남 상영표` 질문에 다른 동네 회차가 카드와 `movieContext` 에 섞여 들어갔다(DEV_260801 §3-3).

> 별칭은 **손으로 적는 맵**이다. 정규식으로 시·군·구 접미사를 깎는 방식은 `강남→강동`, `서면→매칭실패` 를 만들어 폐기했다(끝 글자 `동`·`면` 오인).

---

## Model Policy

| 용도 | 모델 |
|------|------|
| 기본 채팅 | `gpt-6-luna`(12-23~) |
| 선택 가능 모델 | **현행(화면, 12-23)** — Gemini Helium / 3.8 Flash, **GPT-6 luna(기본)** / GPT-5.6 luna 4종. 3.6 은 12-23 목록에서 내림(저장된 3.6 → Helium, [PLAN_GEMINI_HELIUM_261223](../plans/models/PLAN_GEMINI_HELIUM_261223.md)). (3.7 은 2027-01-28 퇴역 예정이라 2026-10-18 부터 요청을 3.8 로 바꿔 보낸다 — `resolveChatModel`). **숨김(2026-11-13)** — Gemini 3.5 / 2.5 Flash, GPT-5.4 mini. `src/lib/models.ts` 옵션의 `hiddenFallback` 이 있으면 목록에서 빠지고, 로컬에 저장된 선택값은 그 대체 모델로 옮긴다(3.5·2.5·3.6 → Helium, 5.4 mini → 5.6 luna — 12-23). 되살리려면 그 줄만 지운다. ⚠️ **서버 허용 목록에서는 빼지 않는다** — 2.5 는 라우터·capability 강등이 내부에서 쓰고, 옛 클라이언트가 보내는 값도 받아야 한다 |
| `gpt-6-luna` 주의 | 🔴 caps 가 **모델 카드 기재값이고 실호출로 재지 않았다**. `chatReasoningEffort: 'none'` 은 취향이 아니다 — 카드가 *"function calling only with reasoning_effort set to none"* 이라 못 박았고, 올리면 **도구 호출이 조용히 사라진다**. 예외는 함수 도구가 없는 수학 답(`mathReasoningEffort: 'low'`, 12-27). 실측 하니스는 `tests/manual/live-openai-chat-models.mts` |
| GPT 일반 텍스트·URL 본문·이미지·웹 검색 | 선택한 GPT 유지. GPT 쿼터/API 오류를 Gemini 답변으로 숨겨 전환하지 않음 |
| GPT + PDF (업로드·링크·arXiv·인라인) | **선택한 GPT 가 직접** — Responses `input_file`(`file_url`/`file_data`, [server/openai/media.ts](../../server/openai/media.ts)). OpenAI 가 링크를 못 받으면(400 download) **그 턴만** `ROLE_MODEL`(당시 2.5 Flash, 2026-10-11, [DEV_261011 §1~3](../logs/2026/10/DEV_261011.md)) |
| GPT + YouTube 원본·업로드 영상/오디오 | `gemini-3.5-flash-lite`(`ROLE_MODEL`) capability fallback. 텍스트 자막이면 GPT 유지. 2단계(Gemini 분석 → GPT 정제)는 [PLAN_MEDIA_ROUTING](../plans/models/PLAN_MEDIA_ROUTING_261010.md) |
| Gemini 일반·URL·검색·멀티모달 | 선택한 Gemini를 우선하고 `MODEL_CAPS`의 search/long-input/multimodal/fileData 축에 따라 `ROLE_MODEL` fallback |
| 외부 API 도구 인텐트 (LangChain) | `gemini-3.5-flash-lite`(`ROLE_MODEL`) (약·약국·병원·동물병원·법령·영화·논문·날씨; fast-pass = 최저 thinking, 합성 = `low`). 히스토리의 공개 URL 이미지는 `fileData` 로 넘긴다 — LangChain 변환기가 https `image_url` 을 거부(DEV_261208 §4) |
| 알약 Vision 전처리 | `gemini-3.5-flash-lite`(`ROLE_MODEL`), 최저 thinking |
| TTS | `gemini-3.8-flash-lite-tts` (1순위) → `gemini-3.8-flash-tts` (폴백, 2026-10-20 OpenAI `gpt-4o-mini-tts` 에서 교체 — 2027-01-06 제거). 500자 분할 + PCM 스트리밍, 회원 전용·일일 20,000자 — **[REF_TTS](REF_TTS.md)** |
| 세션 제목 생성 | `SUMMARY_MODELS` — `gemini-2.5-flash-lite` → `gemini-3.5-flash-lite`(`ROLE_MODEL`), 유료 키 하나로 모델마다 한 번. 둘 다 실패하거나 하루 한도(`title`)를 넘으면 질문 앞부분이 제목([server/chat-title.ts](../../server/chat-title.ts)) |
| 초기 라우터 (현재) | `gemini-3.5-flash-lite`(`ROLE_MODEL`), 최저 thinking(`roleGenConfig`, 2026-11-24 2.5 Flash 종료 대응). GPT 선택 시에도 Gemini 키를 먼저 요구하는 충돌은 미해결 |

**정책 원칙:** 일반 입력은 선택 모델을 유지하고, 공급자 간 자동 전환은 unsupported modality에만 허용한다. 쿼터·결제·인증·일시 장애는 다른 공급자로 넘기지 않으며 사용자에게 정제된 안내만 보여준다. ⚖️ **예외 — TTS**: 읽을 내용이 같고 목소리만 바뀌므로 Lite 실패 시 다른 모델(3.8 Flash)로 폴백한다(첫 바이트 전 실패만, [REF_TTS §1](REF_TTS.md#1-모델-정책)). 채팅에 같은 논리를 적용하지 않는다 — 다른 모델의 답을 선택 모델의 답처럼 보이게 된다. ⚖️ **GPT 로컬 도구 호출은 구현됐다**(`server/agent/local-tool-registry.ts`, 의도 10종의 strict function calling). 남은 것은 Gemini 선행 router 의존성이고 [PLAN_MULTI_PROVIDER_ROUTING_260823](../plans/models/PLAN_MULTI_PROVIDER_ROUTING_260823.md)에 추적한다.

### 🔴 타임아웃 예산 — **60 을 베껴 오지 말 것**

| 층 | 값 | 근거 |
|---|---|---|
| `/api/chat` `maxDuration` | **300s** | Hobby(무료)도 fluid 기본·최대 300s. **60 은 우리가 건 값이었다** |
| Gemini SDK 호출 1회 | 25s | 행 감지 UX 가드. *캡 회피가 아니다* — 근거가 바뀐 값이다 |
| Gemini 무거운 미디어 1회 | 90s | 실측 최대 54.9s(6.5MB PDF)의 1.6배. 강등 재시도까지 90×2=180 < 300 |
| OpenAI Responses **호출당** | 120s | 실측 정상 6~20s(상한의 17%). 아직 추정값 — TODO §5-e |
| `/api/fetch-url` | 120s | 🔴 그런데 클라이언트가 **65s** 에 끊는다 — 래더 합이 이미 초과(TODO §5-d) |

**이 정정이 세 번 필요했다.** `maxDuration 60→300` 은 2026-08-09 에 밝혀졌는데, **2주 뒤** 새로 만든
OpenAI 경로가 `60_000` 을 그대로 물려받았고(2026-09-28 에야 사용자 신고로 발견), 같은 시기 heavy
미디어 분기 하나도 옛 근거("또 시도하면 60s 초과")로 남아 재시도 가능한 실패를 버리고 있었다.

→ ⚖️ **정정은 값이 아니라 전제에 대고 해야 한다.** 리터럴 하나를 고쳐도, 폐기된 전제가 문서에
없으면 다음에 만드는 경로가 그 값을 다시 베껴 온다. [DEV_260808 §9](../logs/2026/08/DEV_260808.md) ·
[DEV_260928 §11](../logs/2026/09/DEV_260928.md)

⚠️ 상한은 **호출당**이어야 한다. OpenAI 경로는 `AbortController` 를 함수 바깥에 한 번 만들어
initial·followup 이 같은 signal 을 공유했다 — 즉 상한이 "턴 전체 예산" 이었고 **카드 턴은 둘이
나눠 썼다**. 두 원인(호출이 느림 / 예산을 나눠 씀)이 **똑같은 `AbortError`** 를 내므로 예외로는
구분되지 않는다. `test-chat-models.mts` 가 followup 이 온전한 상한을 새로 받는지 회귀로 잡는다.

---

## TTS (Read Aloud) Flow

상세·근거·가격은 **[REF_TTS](REF_TTS.md)** 가 단일 소스다. 여기는 다른 흐름과의 접점만 적는다.

```mermaid
flowchart LR
    Btn["ChatMessage 음성 버튼"] -->|authedFetch| Speech["/api/speech"]
    Speech --> Q["RPC consume_tts_quota<br/>(tts_usage)"]
    Speech --> S["server/tts/synth.ts<br/>500자 분할 · 선행 2 · 폴백"]
    S --> G["Gemini 3.8 Flash Lite TTS"]
    S -.첫 바이트 전 실패.-> O["Gemini 3.8 Flash TTS"]
    S -->|"raw PCM stream"| P["playSpeechStream<br/>(services/geminiService.ts)"]
```

- **입력은 마크다운 원문**이고 서버가 `toSpeakableText` 로 정리한다 — 시각화 카드(`json:weather` 코드 펜스 등)는 본문이 JSON 이라, 그대로 보내면 **철자로 읽는다**(2026-10-03 실사용 결함).
- 회원 전용이고 하루 한도를 **글자 수**로 센다(유료 키). 채팅의 하루 한도(턴 수)와는 별개다.
- 오류는 `TtsError(kind)` 5종 → 4개 언어 토스트. 공급자 원문은 서버 로그에만.

## Security Boundaries

| 경계 | 방어 | 위치 |
|---|---|---|
| 서버가 대신 가져오는 URL(`fetch-url`, `proxy-image`) | SSRF — IP 리터럴 바이트 판정(대괄호 IPv6·IPv4-mapped·NAT64 포함), DNS 응답 전부 검사, 리다이렉트 hop 마다 재검사. 남은 구멍: 검사↔연결 사이 DNS 재바인딩 | [server/ssrf.ts](../../server/ssrf.ts) · [DEV_261010](../logs/2026/10/DEV_261010.md) |
| 이미지 프록시 `proxy-image` | 약 이미지 호스트 허용 목록(리다이렉트 **최종** 호스트도 검사, `server/drug-image-hosts.ts`), 상류 Content-Type 을 버리고 **바이트 시그니처로 판별**(JPEG·PNG·GIF·WebP 만, SVG·HTML 422), 10MB 상한(413), 본문 읽기까지 10초 | [proxy-image](../../app/api/proxy-image/route.ts) · [lib/image-bytes.ts](../../lib/image-bytes.ts) |
| API 응답 캐시 | `/api/*` 전부 `Cache-Control: private, no-store`(`next.config.ts` headers — `proxy-image`·`map-key` 제외), 채팅 SSE·음성도 같음 | [next.config.ts](../../next.config.ts) |
| 지도 키 | 카카오 JS 키는 서버 env `KAKAO_JS_API_KEY` → `/api/map-key` 가 로그인 확인 뒤 내려줌. 브라우저 SDK 주소엔 보이는 값이라 실제 방어는 콘솔의 JS SDK 도메인 제한 | [map-key](../../app/api/map-key/route.ts) |
| 모델이 낸 수식(`json:mathplot`) | eval·new Function 없는 파서, 허용 이름만·길이·깊이·노드 상한, 좌표 ±1e6·눈금 100개 상한(브라우저 멈춤 방지) | [REF_Math](REF_Math.md) |
| 업로드 | 서명 URL + Bearer 필수, `${uid}/` prefix, `storage.objects` RLS | [REF_DB](REF_DB.md) |
| 모델·도구 오류 | 클라에는 현지화 안내 문구만. 채팅 라우트 로그는 원문 대신 코드·고정 표지·길이·`traceId`(11-13) — 그 밖 서버 로그는 아직 원문 일부가 남는다(TODO) | [chat-error-policy.ts](../../server/chat-error-policy.ts) |
| 브라우저 쪽 오류(업로드 PUT·로그인) | 콘솔에는 `[scope] failed` 만, 원본은 `sendBeacon` → `/api/client-log` → Vercel 로그 `[client-error]`. 수신은 scope 허용 목록·2KB 상한·줄바꿈 제거 | [client-error.ts](../../src/lib/client-error.ts) · [client-log](../../app/api/client-log/route.ts) |
| 콘솔 로그 | 프로덕션 빌드는 `console.log/info/debug/warn` 제거(서버·클라 공통). 진단 시 `KEEP_LOGS=1` | [next.config.ts](../../next.config.ts) |
| 떠돌이 rejection | 프로세스 리스너 **1개**가 `[process] unhandled rejection {name, code, status}` 로그만 남긴다 — 요청별 리스너는 없다(`process` 는 동시 요청이 공유해 한 건에 열린 요청 전부가 오류 문구를 받았다). 근원이던 `@google/generative-ai` 스트림의 버려진 `response` Promise 는 같은 모듈이 빈 catch 로 받는다(오류는 `stream` 쪽으로도 온다) | [process-guard.ts](../../server/process-guard.ts) · [DEV_261113](../logs/2026/11/DEV_261113.md) |
| 메시지 저장 | 턴마다 `createMessageSaver` — 같은 턴 저장은 시작 순서대로(user → assistant), 앞이 실패해도 뒤는 진행, 응답을 막지 않고 스트림이 닫힌 뒤 `after()` 에서 마무리(상한 5s). 실패 로그는 `[save] {event, role, traceId, code}` 뿐 — DB 오류 문구에는 입력값이 섞일 수 있다 | [chat-message-save.ts](../../server/chat-message-save.ts) · [PLAN_STABILITY_261112](../plans/platform/PLAN_STABILITY_261112.md) |
| 오류·결과 코드 | 화면 분류·`errCode`·`outcome`·재시도 사유 등 코드 전부와 원인별 대응표 | [REF_ErrorCodes](REF_ErrorCodes.md) |
| 요청당 결과 로그 `[turn]` | 요청마다 JSON 한 줄(턴 ID·의도·판정 출처·검색 필요 판정과 실제 실행·모델·출처 수·블록 n/ok·전체·라우터·저장 소요·재시도 사유·결과). 필드는 허용 목록·열거값만, 질문·답·URL·세션 ID 없음, 오류는 코드만. `removeConsole` 을 피해 stdout 직접 기록. 내부 이벤트 `turnMeta` 는 디스패치가 끊어 클라이언트로 안 나감 | [turn-log.ts](../../server/agent/turn-log.ts) · [PLAN_TURN_LOG_261105](../plans/platform/PLAN_TURN_LOG_261105.md) |

## Streaming & Source Handling

[stream-dispatch.ts](../../server/agent/stream-dispatch.ts) 가 LangGraph 스트림 이벤트를 소비해 SSE 프레임으로 바꾼다.
`route.ts` 는 그 순수 함수를 부를 뿐이다.

🔴 **이 루프가 route.ts 안에 인라인이던 시절엔 import 가 불가능**해서 하니스 3종이 각자 루프를
재구현했고, 재구현본에는 **else-if 분기 순서가 없어서** 실제 결함을 재현하지 못했다 — 이름 필터
없는 `on_tool_end` 분기 하나가 뒤의 카드 분기 6종을 통째로 삼킨 채 배포됐다(DEV_260830 §6.14).
지금은 `test-stream-dispatch.mts` 가 **실물을 태운다**.

- SDK 응답: `sendEvent`로 텍스트 직접 전달
- LangChain `on_chat_model_stream` 청크: Vision 노드 청크(내부 JSON 추출 데이터) 필터링 후 전달
- URL fetch 실패: 지역화된 접근 제한 안내로 short-circuit; 대체 검색 결과 요약 금지
- 툴 소스 URL: `[WEB_SOURCE_URLS]` 파싱 → 소스 칩으로 emit
- 출처 표시(`components/SourceBar.tsx`, 2026-10-19): 1~2개는 칩, **3개 이상은 접힌 바 하나**(favicon 3개 + "출처 N개") → 누르면 전체 목록 시트(모바일 하단 · 데스크톱 가운데). 번호는 원래 `citationNumber` 를 쓰고 새로 매기지 않는다. 출처는 스트림이 끝난 뒤에만 붙어 숫자가 중간에 바뀌지 않는다
- 번호 칩(12-24~26): 웹은 보라, 논문은 청록. 붙어 있는 출처는 묶음 칩 하나로 합치고, 범위 표기 `[2–4]` 도 번호마다 칩으로 푼다([lib/marker-group.ts](../../lib/marker-group.ts))
- Gemini 웹 출처는 경유 주소로 와서 약 30일이면 끊긴다 → 답이 끝난 뒤 실제 주소·페이지 제목을 채워 저장한다([source-page-meta.ts](../../server/source-page-meta.ts), 12-24)
- 답 복사는 본문 + 번호별 출처 목록이다. 카드 데이터와 경유 주소는 빼고, 카드뿐인 답은 글로 바꾼다([lib/copy-text.ts](../../lib/copy-text.ts))
- 중간에 끊긴 답(길이 한도·안전 정책·연결 끊김·■)은 화면에 표시하고 `end_state` 로 저장한다. 다음 턴에 "이어서"를 받으면 끊긴 자리부터 잇는다([cut-off.ts](../../server/agent/cut-off.ts))
- 최신 연구 동향 답은 웹을 먼저 찾아 서버가 번호를 매긴다 — [REF_SearchRouting §1-3-1](REF_SearchRouting.md)
- 모델 호출은 용도·모델별로 세어 응답 뒤 `model_usage_daily` 에 더한다([model-usage.ts](../../server/model-usage.ts)) — 실패해도 답에는 영향이 없다
- 출처 미리보기 안정화(2026-12-16): `SourcePreviewSheet`는 진입/드래그 transform 분리·60px 스와이프·퇴장 완료 후 닫기. `useSourceDialog`로 미니/전체 목록의 실제 채팅 main 스크롤 잠금·자동 스크롤 억제·포커스 가두기·최초 트리거 복원을 공유한다. 폭 768px 미만 하단, 큰 터치 환경 중앙. PC는 비모달 dialog·아래 방향키 진입·ESC 복원·외부 클릭/resize 닫기. `getValidSources`로 개수와 URL 허용 기준을 통일하고 기존 인용 번호를 보존한다. 저장 대화의 `grounding_sources=null`은 세션 매핑에서 미정의로 정규화하며, 출처 필터도 배열이 아닌 입력을 빈 목록으로 처리한다.
- 모바일 입력창은 `ChatInput`에서 높이를 페인트 전에 조정하고, 한 줄 높이로 충분하면 재측정을 건너뛴다. 모바일 글자 크기는 16px이며 폼 전환 효과는 그림자·테두리·배경색에만 적용한다.
- Fast-pass 렌더러: `json:pharmacy` / `json:hospital` / `json:vet` / `json:law` / `json:movie` / `json:weather` 블록을 추가 LLM 합성 없이 직접 스트림
- 오늘 날짜 사후 검증: `on_chain_end generator` 에서 [today-guard.ts](../../server/agent/today-guard.ts) 가
  틀린 `오늘 N월 M일` 단정에 정정을 덧붙인다. **세 경로(SDK·OpenAI·LangChain)가 모두 지나는 유일한
  지점**이고, LangChain 은 토큰을 이미 흘린 뒤라 **치환이 아니라 덧붙이기만 가능**하다
- 스트리밍 완료 후 assistant 컨텐츠 Supabase 저장
- `utils/streamingMarkdown.ts` — `gateStreamingTables()`: 스트리밍 중 미완성 표 영역 숨김 (완성 시 통째 출현, 깜빡임 방지)

---

## Client Rendering Pipeline

`components/ChatMessage.tsx` 가 스트림 텍스트를 마크다운으로 렌더한다. 두 단계로 나뉜다.

| 단계 | 위치 | 하는 일 |
|------|------|------|
| 블록 목록 | [lib/chat-blocks.ts](../../lib/chat-blocks.ts) `BLOCK_TYPES` | 블록 이름 17개 → 파트 종류·형식 판정·말풍선 고정 폭. 블록 추출·미완성 판정·고정 폭 정규식을 모두 여기서 만든다 — **새 블록은 여기 한 줄** |
| 파트 나누기 | [lib/message-parts.ts](../../lib/message-parts.ts) `splitMessageParts(content, isStreaming)` — 순수 함수 | ` ```json:<type> ` 펜스를 찾아 카드 파트로(JSON 끝 쉼표 보정 → `JSON.parse`, 실패 시 블록 폐기, `smiles`·`crystal` 은 형식 판정 통과만), 사이 글은 전처리해 글 파트로. 스트리밍 중 덜 온 카드·닫히지 않은 `$$` 는 감추고 로딩 자리(`chart_loading`), 작성 중 표는 `gateStreamingTables` 로 숨김. 날씨 카드 바로 뒤 글은 카드 위로 |
| 그리기 | `ChatMessage.tsx` `renderContent` → 카드는 [components/chat-message/CardPart.tsx](../../components/chat-message/CardPart.tsx) `CARD_VIEWS` | 글은 `react-markdown`(슬롯 렌더러 `chat-message/markdown.tsx`), 카드는 렌더 표 한 줄(렌더러 지연 로드·`ErrorBoundary`·`Suspense`·biosim 상한). 표는 `Record<CardPartType, …>` 라 블록 목록과 어긋나면 tsc 오류 |
| 말풍선 주변 | `components/chat-message/` | 첨부(`attachments.tsx`), 출처 미리보기 상태·인용 링크 이벤트(`useSourcePreview.ts`), TTS·복사·길게 누르기(`useMessageActions.ts`) |

파트 나누기 결과는 골든 하니스 [tests/test-message-parts.mts](../../tests/test-message-parts.mts) 가 고정한다 — 바꾸면 의도된 변경인지 확인하고 골든을 갱신한다. 리팩토링 진행 상황은 [PLAN_CHATMESSAGE_REFACTOR_261217](../plans/platform/PLAN_CHATMESSAGE_REFACTOR_261217.md).

```
remarkGfm({ singleTilde: false }) → remarkMath({ singleDollarTextMath: false }) → remarkCjkFriendly   →  rehypeKatex
```
플러그인 목록은 [utils/chatMarkdown.ts](../../utils/chatMarkdown.ts) `CHAT_REMARK_PLUGINS` 한 곳에 있다(하니스 `test-chat-markdown` 이 같은 목록을 쓴다).

**순서와 옵션에 각각 이유가 있다:**

| 요소 | 이유 |
|------|------|
| `singleTilde: false` | 기본값이면 물결표 하나도 취소선이라 "3~5도, 40~60%" 사이가 그어진다. 예전엔 `~` 를 `&#126;` 로 바꿔 피했는데 코드 표기 안에선 엔티티가 안 풀려 `0.01&#126;0.99` 가 보였다(DEV_261217 §5) |
| `singleDollarTextMath: false` | 단일 `$` 를 수식으로 보면 `$100 ~ $200` 같은 금액이 수식으로 먹힌다. 대신 프롬프트가 `$$` 를 **의무**로 규정한다(DEV_260801 §3-1) |
| `remarkCjkFriendly` | CommonMark 우측 플랭킹 규칙상 닫는 `**` 가 **구두점 뒤 + 한글 조사 앞**이면 닫히지 않는다. `**1.40%**를` 가 원문 그대로 노출됐다(`**3.10%**,` 는 정상). "수치+단위+조사"는 한국어에서 흔해 재발 위험이 크다(DEV_260801 §3-4) |
| 순서 (gfm → cjk-friendly) | 플러그인 README 권장 순서 |

- 회귀 고정: `scripts/docs-render/test-markdown-emphasis.mjs` — 강조가 **생겨야 하는** 케이스와 **생기면 안 되는** 케이스(`5 * 3 * 2`, `a_b_c`), `$$` 계약을 함께 잠근다. 이 조합을 바꾸면 돌린다.
  > `scripts/test-*` 는 `.gitignore` 대상이라 **레포에 올라가지 않는다**(로컬 검증용). 클론한 환경엔 없다.
- **카드 폭은 말풍선이 정한다.** 렌더러는 모두 `w-full` 이고 답 말풍선은 내용 폭으로 줄어들므로, 카드 밑 본문이 짧거나 없으면 같은 카드도 좁아진다. 그래서 시각화·목록 카드 블록이 있는 답은 말풍선을 고정 폭으로 연다(`ChatMessage.tsx` `hasFixedCard` = `FIXED_CARD_RE` — 데스크톱 92%·모바일 98%, 영화·날씨는 따로). **새 `json:<type>` 블록은 `BLOCK_TYPES` 에 `fixedWidth` 와 함께 넣는다** — 예전엔 차트·약국·법률만 있었고 `treemap` 은 판별식이 `chart` 만 찾아 빠져 있었다(DEV_261211 §5). 렌더러 바깥 틀에 `w-full` 이 없으면 고정 말풍선 안에서도 좁다(별자리 카드가 그랬다).
- 차트 렌더러(`ChartRenderer.tsx`)는 결측값을 **`null` 로 보존**한다(ApexCharts 는 `null` 을 선 끊김으로 그린다). 예전엔 `0` 으로 채워 "없는 데이터"가 "값이 0"으로 보였다(DEV_260801 §3-2).

**텍스트 전처리는 최소로 유지한다.** `lib/message-parts.ts` 안에 있다 — 수식 보정(`utils/mathNormalize.ts`), `<br>` → `·` 치환, 스트리밍 중 닫히지 않은 코드 펜스·`**` 닫기. 물결표 치환(`1~10` → `1&#126;10`)은 12-17 제거(위 `singleTilde`).

- 예전엔 한글 볼드 보정용 정규식이 세 군데 있었는데, **앞 강조의 닫는 `**` 와 뒤 강조의 여는 `**` 를 한 쌍으로 오인**해 뒤쪽 강조를 깨뜨렸다(DEV_260801 §3-4-1). 파서 규칙 문제를 정규식으로 우회하려던 시도였고, `remarkCjkFriendly` 도입으로 불필요해져 제거했다.
- 전처리를 추가·수정하면 `scripts/docs-render/test-markdown-emphasis.mjs` 의 `preprocess()` 도 같이 맞춰야 한다. 그 스크립트 초판은 **파서만** 검사해 전처리 버그를 통과시켰다.

> 프롬프트와 렌더러는 **한 쌍으로 봐야 한다.** 프롬프트가 지시하는 형식을 렌더러가 실제로 처리하는지 확인하지 않으면, 모델 품질과 무관하게 100% 깨진다.
